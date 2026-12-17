/**
 * Redis access helpers for the Host half. One ioredis client is opened per
 * request, selected to the requested logical database, used for the operation
 * and closed; nothing is pooled between requests.
 */

import Redis from 'ioredis'

/** Longest string value returned to the page or the model. */
const MAX_TEXT_CHARS = 100000

/** Most elements returned for a hash, list, set or sorted set. */
const MAX_ITEMS = 500

/** Most stream entries returned. */
const MAX_STREAM_ENTRIES = 50

/**
 * @param {{ host: string, port: number, username?: string, password?: string, db?: number }} connection
 * @param {unknown} database - Logical database number requested, or undefined for the connection default.
 * @param {(client: Redis, db: number) => Promise<any>} work
 */
export async function withClient(connection, database, work) {
  const text = database === undefined || database === null ? '' : String(database).trim()
  const db = text === '' ? (connection.db ?? 0) : Number(text)
  if (!Number.isInteger(db) || db < 0) throw new Error('database must be a non-negative integer')
  const options = {
    host: connection.host,
    port: connection.port,
    db,
    lazyConnect: true,
    connectTimeout: 10000,
    commandTimeout: 30000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    enableReadyCheck: false,
    retryStrategy: () => null,
  }
  if (typeof connection.username === 'string' && connection.username !== '') options.username = connection.username
  if (typeof connection.password === 'string' && connection.password !== '') options.password = connection.password
  const client = new Redis(options)
  client.on('error', () => {})
  try {
    await client.connect()
  } catch (error) {
    client.disconnect()
    throw new Error(`Redis: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    return await work(client, db)
  } finally {
    try {
      await client.quit()
    } catch {
      client.disconnect()
    }
  }
}

/** Validate one non-empty key name. */
export function keyText(value) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error('key is required')
  return value
}

/** Read the server version for a connectivity probe. */
export async function serverInfo(client, db) {
  let version = ''
  try {
    const info = await client.info('server')
    const match = /redis_version:([^\r\n]+)/.exec(info)
    if (match !== null) version = match[1].trim()
  } catch {
    // INFO may be renamed or denied; the PING below is the real probe.
  }
  await client.ping()
  return { version: version === '' ? 'Redis' : `Redis ${version}`, user: `db ${db}` }
}

/** List the logical databases this server exposes (CONFIG may be disabled; fall back to 16). */
export async function listDatabases(client) {
  let count = 16
  try {
    const reply = await client.call('CONFIG', 'GET', 'databases')
    if (Array.isArray(reply) && reply.length >= 2) {
      const parsed = Number(reply[1])
      if (Number.isInteger(parsed) && parsed > 0) count = Math.min(parsed, 128)
    }
  } catch {
    // Managed Redis often disables CONFIG; the default is still a useful list.
  }
  const databases = []
  for (let index = 0; index < count; index += 1) databases.push({ name: String(index), system: false })
  return databases
}

/**
 * Scan one page of keys and attach each key's type.
 * @param {Redis} client
 * @param {{ pattern?: unknown, cursor?: unknown, count?: unknown, type?: unknown }} options
 */
export async function scanKeys(client, options = {}) {
  const pattern = typeof options.pattern === 'string' && options.pattern.trim() !== '' ? options.pattern.trim() : '*'
  const cursorText = typeof options.cursor === 'string' && options.cursor.trim() !== '' ? options.cursor.trim() : '0'
  const requested = Number(options.count)
  const count = Number.isInteger(requested) && requested > 0 ? Math.min(requested, 1000) : 200
  const type = typeof options.type === 'string' && options.type.trim() !== '' ? options.type.trim().toLowerCase() : ''
  const args = [cursorText, 'MATCH', pattern, 'COUNT', String(count)]
  if (type !== '') args.push('TYPE', type)
  let reply
  try {
    reply = await client.scan(...args)
  } catch (error) {
    // Redis < 6 has no SCAN ... TYPE; run without it and filter locally.
    if (type === '' || !(error instanceof Error) || !/syntax/i.test(error.message)) throw error
    reply = await client.scan(cursorText, 'MATCH', pattern, 'COUNT', String(count))
  }
  const [next, keys] = reply
  let items = []
  if (keys.length > 0) {
    const pipeline = client.pipeline()
    for (const key of keys) pipeline.type(key)
    const results = await pipeline.exec()
    items = keys
      .map((key, index) => ({ key, type: results !== null && results[index] != null ? String(results[index][1]) : 'none' }))
      .filter((entry) => entry.type !== 'none' && (type === '' || entry.type === type))
  }
  return { cursor: String(next), keys: items, scanned: keys.length }
}

/** Collect up to `limit` items from a cursor-based scan command. */
async function collectScan(fetchPage, limit) {
  const out = []
  let cursor = '0'
  do {
    const [next, items] = await fetchPage(cursor)
    cursor = String(next)
    for (const item of items) {
      out.push(item)
      if (out.length >= limit) break
    }
  } while (cursor !== '0' && out.length < limit)
  return out
}

/**
 * Read one key: type, TTL, size, and a bounded value for each Redis type.
 * @param {Redis} client
 * @param {string} key
 */
export async function readKey(client, key) {
  const type = await client.type(key)
  if (type === 'none') return { key, exists: false, type: 'none', ttlMs: -2, size: 0, value: null }
  const ttlMs = await client.pttl(key)
  if (type === 'string') {
    const length = await client.strlen(key)
    let text = (await client.get(key)) ?? ''
    let truncated = false
    if (text.length > MAX_TEXT_CHARS) {
      text = text.slice(0, MAX_TEXT_CHARS)
      truncated = true
    }
    return { key, exists: true, type, ttlMs, size: length, value: { text, truncated, length } }
  }
  if (type === 'hash') {
    const total = await client.hlen(key)
    let items = []
    if (total <= MAX_ITEMS) {
      const flat = await client.hgetall(key)
      items = Object.entries(flat).map(([field, value]) => ({ field, value }))
    } else {
      let cursor = '0'
      let buffer = []
      do {
        const [next, flat] = await client.hscan(key, cursor, 'COUNT', 200)
        cursor = String(next)
        buffer = buffer.concat(flat)
      } while (cursor !== '0' && buffer.length < MAX_ITEMS * 2)
      items = []
      for (let index = 0; index + 1 < buffer.length && items.length < MAX_ITEMS; index += 2) {
        items.push({ field: buffer[index], value: buffer[index + 1] })
      }
    }
    return { key, exists: true, type, ttlMs, size: total, value: { items, total, truncated: total > items.length } }
  }
  if (type === 'list') {
    const total = await client.llen(key)
    const items = await client.lrange(key, 0, MAX_ITEMS - 1)
    return { key, exists: true, type, ttlMs, size: total, value: { items, total, truncated: total > items.length } }
  }
  if (type === 'set') {
    const total = await client.scard(key)
    const members = await collectScan(async (cursor) => {
      const [next, list] = await client.sscan(key, cursor, 'COUNT', 200)
      return [next, list]
    }, MAX_ITEMS)
    return { key, exists: true, type, ttlMs, size: total, value: { items: members, total, truncated: total > members.length } }
  }
  if (type === 'zset') {
    const total = await client.zcard(key)
    const flat = await client.zrange(key, 0, MAX_ITEMS - 1, 'WITHSCORES')
    const items = []
    for (let index = 0; index + 1 < flat.length; index += 2) {
      items.push({ member: flat[index], score: Number(flat[index + 1]) })
    }
    return { key, exists: true, type, ttlMs, size: total, value: { items, total, truncated: total > items.length } }
  }
  if (type === 'stream') {
    const total = await client.xlen(key)
    const entries = await client.xrange(key, '-', '+', 'COUNT', MAX_STREAM_ENTRIES)
    const items = entries.map(([id, flat]) => {
      const fields = []
      for (let index = 0; index + 1 < flat.length; index += 2) fields.push([flat[index], flat[index + 1]])
      return { id, fields }
    })
    return { key, exists: true, type, ttlMs, size: total, value: { items, total, truncated: total > items.length } }
  }
  return { key, exists: true, type, ttlMs, size: 0, value: null }
}

/**
 * Create a new key of the given type; fails when the key already exists.
 * @param {Redis} client
 * @param {{ key: unknown, type: unknown, field?: unknown, value?: unknown, member?: unknown, score?: unknown }} spec
 */
export async function createKey(client, spec) {
  const key = keyText(spec.key)
  const type = String(spec.type ?? '')
  const exists = await client.exists(key)
  if (exists === 1) throw new Error('key already exists')
  const text = (value) => (value === undefined || value === null ? '' : String(value))
  if (type === 'string') {
    await client.set(key, text(spec.value))
    return
  }
  if (type === 'hash') {
    const field = text(spec.field)
    if (field === '') throw new Error('field is required for a hash')
    await client.hset(key, field, text(spec.value))
    return
  }
  if (type === 'list') {
    await client.rpush(key, text(spec.value))
    return
  }
  if (type === 'set') {
    await client.sadd(key, text(spec.member))
    return
  }
  if (type === 'zset') {
    const score = Number(spec.score)
    if (!Number.isFinite(score)) throw new Error('score must be a number')
    await client.zadd(key, score, text(spec.member))
    return
  }
  throw new Error('unsupported key type')
}

/** Turn a Redis reply into JSON-safe data (Buffers to utf8 strings). */
export function toJsonValue(value) {
  if (value === null || value === undefined) return null
  if (Buffer.isBuffer(value)) return value.toString('utf8')
  if (Array.isArray(value)) return value.map(toJsonValue)
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = toJsonValue(item)
    return out
  }
  return String(value)
}
