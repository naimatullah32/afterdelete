// Finds any of a person's identifiers anywhere inside a document.

const isObjectId = (v) => v?._bsontype === 'ObjectId' || v?._bsontype === 'ObjectID'

/** Lower-cases text so "Ali@Test.com" and "ali@test.com" are the same person. */
const norm = (s) => String(s).toLowerCase()

/**
 * @param {{kind: string, value: string}[]} identifiers
 * @returns {(text: string) => {kind: string}[]}
 */
export function createMatcher(identifiers) {
  const wanted = identifiers.map((i) => {
    const value = norm(i.value)
    // Whole-token match: "ali" must not match "alice", "+9230012" must not match "+92300123".
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { kind: i.kind, value, re: new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u') }
  })
  return (text) => {
    const t = norm(text)
    return wanted.filter((w) => t.includes(w.value) && w.re.test(t))
  }
}

/** Walks a value and calls visit(path, text) for every string, number, id, binary and key. */
export function walk(value, visit, path = '') {
  if (value === null || value === undefined) return
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return visit(path, String(value))
  if (typeof value !== 'object') return
  if (isObjectId(value)) return visit(path, value.toString())
  if (value instanceof Date) return
  if (value._bsontype === 'Binary') {
    if (value.sub_type === 4 && value.length() === 16) return visit(path, value.toUUID().toString())
    return visit(path, Buffer.from(value.buffer).toString('utf8'))
  }
  if (value._bsontype) return visit(path, value.toString())
  // Array positions become [] so the same field is reported once, not once per position.
  if (Array.isArray(value)) return value.forEach((v) => walk(v, visit, `${path}[]`))
  const entries = value instanceof Map ? value.entries() : Object.entries(value)
  for (const [k, v] of entries) {
    const p = path ? `${path}.${k}` : k
    visit(path ? `${path}.<key>` : '<key>', k)
    walk(v, visit, p)
  }
}

/** Hides matched identifiers that appear in a field name, so reports never print them. */
export function maskPath(path, matcher) {
  return path.split('.').map((part) => (matcher(part).length ? '<identifier>' : part)).join('.')
}

/** @returns {{path: string, kind: string}[]} unique field and kind pairs in this document */
export function findInDocument(doc, matcher) {
  const hits = new Map()
  walk(doc, (path, text) => {
    for (const m of matcher(text)) {
      const p = maskPath(path, matcher)
      hits.set(`${p}\0${m.kind}`, { path: p, kind: m.kind })
    }
  })
  return [...hits.values()]
}
