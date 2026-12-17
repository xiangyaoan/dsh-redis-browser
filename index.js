/**
 * Host half of the Redis browser.
 *
 * The page owns the saved connection profiles and mirrors the ticked ones to
 * `$DSH_HOME/redis-browser/connections.json`. The same JSON endpoint serves the
 * page (browse and edit keys), and four model tools act on the shared set:
 * redis_connections, redis_scan, redis_get and redis_command.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  withClient, serverInfo, listDatabases, scanKeys, readKey, createKey, toJsonValue, keyText,
} from './redis.js'
import { readPassword, syncPasswords, withPasswords } from './credentials.js'

/** Path the page posts its one JSON operation to. */
const ROUTE_PATH = '/dsh-plugin-redis-browser/api'

/** Largest accepted request body; the shared catalog travels with each request. */
const BODY_LIMIT = 128 * 1024

const DSH_HOME = process.env.DSH_HOME ?? path.join(os.homedir(), '.dsh')

/** Shared connections, mirrored from the page. */
const CONNECTIONS_PATH = path.join(DSH_HOME, 'redis-browser', 'connections.json')

/** Commands that change the connection's own state or the server itself; the data tools refuse them. */
const BLOCKED_COMMANDS = new Set([
  'subscribe', 'psubscribe', 'ssubscribe', 'unsubscribe', 'punsubscribe', 'sunsubscribe',
  'monitor', 'quit', 'reset', 'hello', 'auth', 'select', 'client', 'sync', 'psync',
  'shutdown', 'debug', 'slaveof', 'replicaof', 'failover', 'migrate', 'cluster', 'sentinel',
  'multi', 'exec', 'discard', 'watch', 'unwatch', 'save', 'bgsave', 'bgrewriteaof', 'config', 'acl', 'module',
])

/** Signature of the last catalog written, so an unchanged set is not rewritten. */
let catalogSignature = null

/**
 * The endpoint requires the page's authenticated Peer; the tools need the
 * registry. `credentials` is a hard dependency: without a store there is
 * nowhere to keep passwords, and this plugin must not run in that mode.
 */
export const inject = ['webServer', 'tools', 'credentials']

/** The credential store, set in `apply` from the injected service. */
let credentialStore

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${field} is required`)
  return value.trim()
}

function intField(value, field, min) {
  const number = typeof value === 'number' ? value : Number(String(value ?? '').trim())
  if (!Number.isInteger(number) || number < min) throw new Error(`${field} must be an integer >= ${min}`)
  return number
}

/**
 * Validate one connection profile.
 * @param {unknown} input
 */
function normalizeConnection(input) {
  if (typeof input !== 'object' || input === null) throw new Error('connection is required')
  const source = /** @type {Record<string, unknown>} */ (input)
  const host = requireText(source.host, 'host')
  if (/[\s/]/.test(host)) throw new Error('host is invalid')
  const port = typeof source.port === 'string' ? Number(source.port) : source.port
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('port must be between 1 and 65535')
  const username = typeof source.username === 'string' ? source.username.trim() : ''
  const password = typeof source.password === 'string' ? source.password : ''
  const db = source.db === undefined || source.db === null || String(source.db).trim() === ''
    ? 0
    : intField(source.db, 'db', 0)
  return { host, port, username, password, db }
}

/**
 * Validate one catalog entry and keep the fields the tools need to name it.
 * @param {unknown} input
 */
function normalizeCatalogEntry(input) {
  if (typeof input !== 'object' || input === null) return null
  const source = /** @type {Record<string, unknown>} */ (input)
  try {
    const config = normalizeConnection(source)
    const idText = typeof source.id === 'string' && source.id.trim() !== '' ? source.id.trim() : ''
    const id = idText !== '' ? idText : `redis:${config.host}:${config.port}`
    const nameText = typeof source.name === 'string' ? source.name.trim() : ''
    const name = nameText !== '' ? nameText.slice(0, 100) : `Redis ${config.host}:${config.port}`
    const database = typeof source.database === 'string' ? source.database : String(config.db)
    // Writing through redis_command is opt-in per connection.
    const writable = source.writable === true
    return { ...config, id, name, database, writable }
  } catch {
    return null
  }
}

/**
 * Whether one Redis command may change data. Read commands are a closed set;
 * anything not listed is treated as a write so a new server command fails
 * closed rather than open.
 */
export function isReadOnlyCommand(name) {
  return new Set([
    'get', 'mget', 'strlen', 'getrange', 'exists', 'type', 'keys', 'scan', 'dbsize', 'ttl', 'pttl', 'expiretime', 'pexpiretime',
    'hget', 'hmget', 'hgetall', 'hkeys', 'hvals', 'hlen', 'hexists', 'hstrlen', 'hscan', 'hrandfield',
    'lindex', 'lrange', 'llen', 'lpos',
    'scard', 'sismember', 'smembers', 'srandmember', 'sscan', 'smismember',
    'zcard', 'zscore', 'zcount', 'zrange', 'zrevrange', 'zrangebyscore', 'zrevrangebyscore', 'zrangebylex', 'zrevrangebylex',
    'zrank', 'zrevrank', 'zscan', 'zmscore', 'zrandmember',
    'xlen', 'xrange', 'xrevrange', 'xread', 'xinfo', 'xpending',
    'bitcount', 'bitpos', 'getbit',
    'pfcount',
    'info', 'ping', 'echo', 'time', 'lastsave', 'object', 'memory',
  ]).has(String(name).toLowerCase())
}

/**
 * Normalize the shared catalog the page sent, dropping unusable entries.
 * @param {unknown} input
 */
function normalizeCatalog(input) {
  if (!Array.isArray(input)) return []
  const entries = []
  for (const item of input) {
    const entry = normalizeCatalogEntry(item)
    if (entry !== null) entries.push(entry)
  }
  return entries
}

/**
 * Mirror the shared connections to disk, owner-readable only, replacing the file
 * atomically. An unchanged catalog is not rewritten.
 * @param {Array<object>} entries
 */
function syncCatalog(entries) {
  // Without a credential store there is nowhere to put passwords, so the file
  // keeps them; with one, they live only in the store.
  const safe = credentialStore === undefined
    ? entries
    : entries.map(({ password: _password, ...rest }) => rest)
  const json = JSON.stringify(safe)
  if (json === catalogSignature) return
  catalogSignature = json
  try {
    fs.mkdirSync(path.dirname(CONNECTIONS_PATH), { recursive: true })
    const temporary = `${CONNECTIONS_PATH}.tmp`
    fs.writeFileSync(temporary, json, { encoding: 'utf8', mode: 0o600 })
    fs.renameSync(temporary, CONNECTIONS_PATH)
  } catch {
    // A read-only home keeps the tools working for this process; only the
    // restart case is lost.
  }
}

/**
 * Read the shared connections and merge their stored passwords. A catalog file
 * an earlier version left with plaintext passwords is migrated on first read.
 */
async function readConnections() {
  let fromFile = []
  try {
    const parsed = JSON.parse(fs.readFileSync(CONNECTIONS_PATH, 'utf8'))
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        const entry = normalizeCatalogEntry(item)
        if (entry !== null) fromFile.push(entry)
      }
    }
  } catch {
    // Missing or malformed: no shared connections yet.
  }
  const hasPlaintext = fromFile.some((entry) => typeof entry.password === 'string' && entry.password !== '')
  if (credentialStore === undefined) {
    // No credential store in this composition: keep the file as it is so a
    // later composition that provides one can still migrate it.
    return fromFile
  }
  const entries = await withPasswords(credentialStore, fromFile)
  // Migrate plaintext passwords only once every one of them is confirmed
  // present in the store.
  if (hasPlaintext) {
    const allStored = entries.every((entry, index) =>
      fromFile[index].password === '' || entry.password === fromFile[index].password)
    if (allStored) {
      catalogSignature = null
      syncCatalog(entries)
      await syncPasswords(credentialStore, entries)
    }
  }
  return entries
}

/** One connection shown to the model, without its password. */
function publicConnection(entry) {
  return {
    id: entry.id,
    name: entry.name,
    host: entry.host,
    port: entry.port,
    username: entry.username,
    db: entry.db,
    database: entry.database,
  }
}

/** One connection named in an error message. */
function describeEntry(entry) {
  return `「${entry.name}」(id ${entry.id}，Redis ${entry.host}:${entry.port}，库 ${entry.database})`
}

/** Every shared connection listed in one sentence. */
function describeAll(entries) {
  return entries.map(describeEntry).join('；')
}

/**
 * Resolve which shared connection a tool call acts on.
 * With exactly one shared connection no argument is needed; with several the
 * caller must name one (id, alias, host or logical database number).
 * @param {unknown} query
 */
async function resolveConnection(query) {
  const entries = await readConnections()
  if (entries.length === 0) {
    throw new Error('还没有共享给 AI 的 Redis 连接：请在「Redis 浏览器」页保存连接并勾选「允许 AI 工具使用此连接」。')
  }
  const text = typeof query === 'string' ? query.trim() : ''
  if (text === '') {
    if (entries.length === 1) return entries[0]
    throw new Error(
      `当前有 ${entries.length} 个可用连接：${describeAll(entries)}。请先询问用户要使用哪一个，再把 connection 参数设为对应的 id、别名或 host。`,
    )
  }
  const needle = text.toLowerCase()
  const exact = entries.filter((entry) =>
    entry.id.toLowerCase() === needle
    || entry.name.toLowerCase() === needle
    || entry.host.toLowerCase() === needle
    || entry.database === needle)
  if (exact.length === 1) return exact[0]
  const partial = entries.filter((entry) =>
    entry.id.toLowerCase().includes(needle)
    || entry.name.toLowerCase().includes(needle)
    || entry.host.toLowerCase().includes(needle))
  if (partial.length === 1) return partial[0]
  if (partial.length === 0) {
    throw new Error(`没有与「${text}」匹配的已保存连接。可用连接：${describeAll(entries)}`)
  }
  throw new Error(
    `「${text}」匹配到多个连接：${describeAll(partial)}。请询问用户要使用哪一个，并用完整的别名或 id 重试。`,
  )
}

/** Read and parse the JSON request body. */
async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim().length === 0) throw new Error('request body is empty')
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('request body must be a JSON object')
  }
  return value
}

/** Perform one requested page operation and return the response payload. */
async function runOperation(body) {
  const action = String(body.action ?? '')
  // The page pushes its shared set without needing a live connection; the
  // handler mirrors the catalog and answers OK.
  if (action === 'catalog') return { ok: true }
  const config = normalizeConnection(body.connection)
  // After a page reload the browser no longer holds the password; the
  // credential store does. An explicit password in the request still wins.
  if (config.password === '') {
    const id = typeof body.connection?.id === 'string' ? body.connection.id : ''
    config.password = await readPassword(credentialStore, id)
  }
  return withClient(config, body.database, async (client, db) => {
    switch (action) {
      case 'ping':
        return { ok: true, server: await serverInfo(client, db) }
      case 'databases':
        return { ok: true, databases: await listDatabases(client) }
      case 'scan':
        return { ok: true, ...(await scanKeys(client, { pattern: body.pattern, cursor: body.cursor, count: body.count, type: body.type })) }
      case 'get': {
        const detail = await readKey(client, keyText(body.key))
        return { ok: true, ...detail }
      }
      case 'setString': {
        const key = keyText(body.key)
        const value = String(body.value ?? '')
        const ttl = await client.pttl(key)
        if (ttl > 0) await client.set(key, value, 'PX', ttl)
        else await client.set(key, value)
        return { ok: true }
      }
      case 'hashSet': {
        const key = keyText(body.key)
        const field = requireText(body.field, 'field')
        await client.hset(key, field, String(body.value ?? ''))
        return { ok: true }
      }
      case 'hashDel': {
        const key = keyText(body.key)
        const field = requireText(body.field, 'field')
        return { ok: true, removed: await client.hdel(key, field) }
      }
      case 'listSet': {
        const key = keyText(body.key)
        const index = intField(body.index, 'index', 0)
        await client.lset(key, index, String(body.value ?? ''))
        return { ok: true }
      }
      case 'listPush': {
        const key = keyText(body.key)
        const value = String(body.value ?? '')
        if (body.side === 'left') await client.lpush(key, value)
        else await client.rpush(key, value)
        return { ok: true }
      }
      case 'listRemove': {
        const key = keyText(body.key)
        const index = intField(body.index, 'index', 0)
        const value = await client.lindex(key, index)
        if (value === null) throw new Error('index is out of range')
        return { ok: true, removed: await client.lrem(key, 1, value) }
      }
      case 'setAdd': {
        const key = keyText(body.key)
        return { ok: true, added: await client.sadd(key, requireText(body.member, 'member')) }
      }
      case 'setRemove': {
        const key = keyText(body.key)
        return { ok: true, removed: await client.srem(key, requireText(body.member, 'member')) }
      }
      case 'zsetAdd': {
        const key = keyText(body.key)
        const member = requireText(body.member, 'member')
        const score = Number(body.score)
        if (!Number.isFinite(score)) throw new Error('score must be a number')
        return { ok: true, added: await client.zadd(key, score, member) }
      }
      case 'zsetRemove': {
        const key = keyText(body.key)
        return { ok: true, removed: await client.zrem(key, requireText(body.member, 'member')) }
      }
      case 'expire': {
        const key = keyText(body.key)
        const seconds = intField(body.ttlSeconds, 'ttlSeconds', 1)
        const updated = await client.expire(key, seconds)
        if (updated === 0) throw new Error('key does not exist')
        return { ok: true, ttlSeconds: seconds }
      }
      case 'persist': {
        const key = keyText(body.key)
        return { ok: true, updated: await client.persist(key) }
      }
      case 'del': {
        const key = keyText(body.key)
        return { ok: true, removed: await client.del(key) }
      }
      case 'create': {
        await createKey(client, {
          key: body.key,
          type: body.type,
          field: body.field,
          value: body.value,
          member: body.member,
          score: body.score,
        })
        return { ok: true }
      }
      default:
        throw new Error('unsupported action')
    }
  })
}

/** Write one JSON response. */
function send(response, status, payload) {
  const text = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(text)
}

/** Describe one failure for the page without leaking anything but its reason. */
function describeFailure(error) {
  if (error instanceof Error) {
    const code = /** @type {{ code?: unknown }} */ (error).code
    return { message: error.message, ...(typeof code === 'string' ? { code } : {}) }
  }
  return { message: String(error) }
}

/** Render any tool value as one JSON text block. */
function renderJson(_args, value) {
  return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
}

/** Output declaration shared by the tools: one JSON object, shown as text. */
const TEXT_OUTPUT = { schema: { type: 'object' }, render: renderJson }

/** The connection argument shared by the data tools. */
const CONNECTION_PARAMETER = {
  type: 'string',
  description: 'Saved connection to use: its id, alias or host. Omit it only when exactly one connection is shared; when several exist, ask the user which one and pass their answer here.',
}

/** List the shared connections so the model can choose one. */
const CONNECTIONS_TOOL = {
  name: 'redis_connections',
  description: 'List the Redis connections the user shared with the agent from the Redis browser page: id, alias, host, port, default logical database and last selected database (never the password). Use it when you do not know which connections exist; pass one of them as the connection argument of redis_scan, redis_get or redis_command.',
  parameters: { type: 'object', additionalProperties: false, properties: {} },
  output: TEXT_OUTPUT,
  async execute() {
    return { connections: (await readConnections()).map(publicConnection) }
  },
}

/** Scan keys of a logical database. */
const SCAN_TOOL = {
  name: 'redis_scan',
  description: 'Scan keys of a shared Redis connection with MATCH pattern and optional TYPE filter, returning each key with its type and the next cursor. Use the returned cursor with the same pattern/type to continue. When several connections exist and the user has not named one, list them with redis_connections and ask which to use instead of guessing.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      connection: CONNECTION_PARAMETER,
      database: { type: 'string', description: 'Logical database number; defaults to the database the page last selected.' },
      pattern: { type: 'string', description: 'Redis glob pattern such as user:*; defaults to *.' },
      cursor: { type: 'string', description: 'Cursor returned by the previous call; defaults to 0 (start).' },
      count: { type: 'integer', description: 'COUNT hint per SCAN call, 1-1000; defaults to 200.' },
      type: { type: 'string', description: 'Only keys of this Redis type: string, hash, list, set, zset or stream.' },
    },
  },
  output: TEXT_OUTPUT,
  async execute(args) {
    const connection = await resolveConnection(args.connection)
    const result = await withClient(connection, args.database, (client, db) =>
      scanKeys(client, { pattern: args.pattern, cursor: args.cursor, count: args.count, type: args.type })
        .then((value) => ({ ...value, database: String(db) })))
    return { connection: publicConnection(connection), ...result }
  },
}

/** Read one key. */
const GET_TOOL = {
  name: 'redis_get',
  description: 'Read one Redis key on a shared connection: its type, TTL in milliseconds, size, and its value (string text, hash fields, list items, set members, sorted-set members with scores, or stream entries). Large values are truncated. When several connections exist and the user has not named one, ask which to use.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      connection: CONNECTION_PARAMETER,
      key: { type: 'string', description: 'Key name.' },
      database: { type: 'string', description: 'Logical database number; defaults to the database the page last selected.' },
    },
    required: ['key'],
  },
  output: TEXT_OUTPUT,
  async execute(args) {
    const detail = await withClient(connection, args.database, async (client, db) =>
      ({ ...(await readKey(client, keyText(args.key))), database: String(db) }))
    return { connection: publicConnection(connection), ...detail }
  },
}

/** Run one Redis command (read or write). */
const COMMAND_TOOL = {
  name: 'redis_command',
  description: 'Run one Redis command with arguments on a shared connection and return its reply. By default a connection is read-only and only read commands (GET, HGETALL, LRANGE, SCAN, TTL and similar) run; data-changing commands such as SET, HSET, DEL, EXPIRE or INCR are refused until the user marks the connection writable in the Redis browser page, after which they take effect immediately. Commands that manage the connection or server (SUBSCRIBE, MONITOR, SELECT, CONFIG, MULTI/EXEC, SHUTDOWN and similar) are always refused; use the database argument instead of SELECT.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      connection: CONNECTION_PARAMETER,
      database: { type: 'string', description: 'Logical database number; defaults to the database the page last selected.' },
      command: { type: 'string', description: 'Redis command name without arguments, e.g. SET or HSET.' },
      args: {
        type: 'array',
        description: 'Command arguments in order, each a string or number.',
        items: { type: 'string' },
      },
    },
    required: ['command'],
  },
  output: TEXT_OUTPUT,
  async execute(args) {
    const connection = await resolveConnection(args.connection)
    const command = requireText(args.command, 'command')
    if (/\s/.test(command)) throw new Error('command must be a single Redis command name')
    if (BLOCKED_COMMANDS.has(command.toLowerCase())) {
      throw new Error(`command ${command.toUpperCase()} is not available through redis_command`)
    }
    if (connection.writable !== true && !isReadOnlyCommand(command)) {
      throw new Error(
        `连接「${connection.name}」当前为只读：redis_command 只允许读取类命令。`
        + '如需写入，请在「Redis 浏览器」页把该连接设为允许写入后再试。',
      )
    }
    const rawArgs = Array.isArray(args.args) ? args.args : []
    if (rawArgs.length > 200) throw new Error('too many command arguments')
    const commandArgs = rawArgs.map((arg) => {
      if (typeof arg === 'string') return arg
      if (typeof arg === 'number' && Number.isFinite(arg)) return String(arg)
      throw new Error('command arguments must be strings or numbers')
    })
    const result = await withClient(connection, args.database, async (client, db) => {
      const value = await client.call(command, ...commandArgs)
      return { database: String(db), result: toJsonValue(value) }
    })
    return { connection: publicConnection(connection), command: command.toUpperCase(), ...result }
  },
}

/**
 * Register the package's HTTP endpoint and model tools for the lifetime of this plugin.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx) {
  // `credentials` is declared in `inject`, so the service is present here.
  credentialStore = ctx.credentials
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    auth: 'required',
    handler: async (request, response) => {
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' })
        response.end()
        return
      }
      let body
      try {
        body = await readJson(request)
      } catch (error) {
        send(response, 400, { ok: false, error: describeFailure(error) })
        return
      }
      try {
        const result = await runOperation(body)
        // Every page request carries the shared catalog, so the model tools see
        // exactly what the page currently shares, including deletions.
        if (Array.isArray(body.catalog)) {
          const entries = normalizeCatalog(body.catalog)
          syncCatalog(entries)
          await syncPasswords(credentialStore, entries)
        }
        send(response, 200, result)
      } catch (error) {
        // A refused connection, a server error, or a denied command is a
        // normal answer the page shows; the connection is already released.
        send(response, 200, { ok: false, error: describeFailure(error) })
      }
    },
  }), 'redis-browser: api route')

  ctx.effect(() => ctx.tools.register(CONNECTIONS_TOOL), 'redis-browser: redis_connections tool')
  ctx.effect(() => ctx.tools.register(SCAN_TOOL), 'redis-browser: redis_scan tool')
  ctx.effect(() => ctx.tools.register(GET_TOOL), 'redis-browser: redis_get tool')
  ctx.effect(() => ctx.tools.register(COMMAND_TOOL), 'redis-browser: redis_command tool')
}
