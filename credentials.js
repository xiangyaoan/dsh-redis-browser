/**
 * Credential storage for the Redis browser.
 *
 * Connection passwords never live in `connections.json` or the page's
 * localStorage. Each shared connection that has a password is stored as one
 * DSH credential record keyed `<scope>/<connection-id>`; the catalog file
 * keeps everything else.
 */

/** Credential record scope: a lowercase hyphenated identifier. */
const SCOPE = 'dsh-redis-browser'

/** A credential key segment must match this pattern to be addressable. */
const SEGMENT = /^[a-z][a-z0-9-]*$/

/** Whether a connection id can address a credential record. */
export function keySegment(id) {
  return typeof id === 'string' && SEGMENT.test(id)
}

/** Build the raw `<scope>/<id>` key for one connection. */
export function recordKey(id) {
  return `${SCOPE}/${id}`
}

/**
 * Read the stored password for one connection.
 * @returns {Promise<string>} the password, or '' when none is stored.
 */
export async function readPassword(credentials, id) {
  if (credentials === undefined || !keySegment(id)) return ''
  try {
    const record = await credentials.readRecord(recordKey(id))
    if (record === undefined || record.kind !== 'grant') return ''
    const payload = /** @type {any} */ (record.payload)
    return typeof payload?.password === 'string' ? payload.password : ''
  } catch {
    return ''
  }
}

/**
 * Store, replace, or remove the password for one connection. An empty
 * password deletes the record so no stale secret survives an edit.
 */
export async function writePassword(credentials, id, password) {
  if (credentials === undefined || !keySegment(id)) return
  const key = recordKey(id)
  if (typeof password !== 'string' || password === '') {
    await credentials.deleteRecord(key).catch(() => {})
    return
  }
  await credentials.modifyRecord(key, async () => ({ kind: 'grant', payload: { password } }))
}

/**
 * Merge stored passwords into catalog entries. Entries are matched by id.
 */
export async function withPasswords(credentials, entries) {
  if (credentials === undefined) return entries.map((entry) => ({ ...entry, password: '' }))
  return Promise.all(entries.map(async (entry) => ({ ...entry, password: await readPassword(credentials, entry.id) })))
}

/**
 * Persist every password in the entries and remove records for connections
 * that no longer exist.
 */
export async function syncPasswords(credentials, entries) {
  if (credentials === undefined) return
  const passwords = new Map()
  for (const entry of entries) {
    if (typeof entry.password === 'string' && entry.password !== '') passwords.set(entry.id, entry.password)
  }
  for (const [id, password] of passwords) await writePassword(credentials, id, password)
  try {
    const existing = await credentials.listRecords()
    for (const record of existing) {
      if (!String(record.key).startsWith(`${SCOPE}/`)) continue
      const id = String(record.key).slice(SCOPE.length + 1)
      if (!passwords.has(id)) await credentials.deleteRecord(record.key).catch(() => {})
    }
  } catch {
    // Enumeration is optional; a store without it keeps orphan records.
  }
}
