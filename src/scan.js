import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createMatcher, findInDocument } from './match.js'

const SKIP_DB = new Set(['admin', 'local', 'config'])

/** Reads every document of every collection. Never writes. */
export async function scanMongo(db, identifiers) {
  if (SKIP_DB.has(db.databaseName)) throw new Error(`Refusing to scan the system database "${db.databaseName}"`)
  const matcher = createMatcher(identifiers)
  const found = []
  let documents = 0
  const collections = (await db.listCollections().toArray())
    .filter((c) => c.type !== 'view' && !c.name.startsWith('system.'))
    .map((c) => c.name)
    .sort()
  for (const name of collections) {
    const fields = new Map()
    let matched = 0
    for await (const doc of db.collection(name).find({}, { promoteValues: true, promoteLongs: false })) {
      documents++
      const hits = findInDocument(doc, matcher)
      if (!hits.length) continue
      matched++
      for (const h of hits) {
        const key = `${h.path}\0${h.kind}`
        fields.set(key, { ...h, documents: (fields.get(key)?.documents ?? 0) + 1 })
      }
    }
    if (matched) found.push({ store: 'mongodb', where: name, documents: matched, fields: [...fields.values()] })
  }
  return { found, collections, documents }
}

async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* files(p)
    else if (e.isFile()) yield p
  }
}

/** Checks file paths and contents. Large files are read in overlapping chunks. */
export async function scanFiles(dir, identifiers) {
  if (!(await stat(dir)).isDirectory()) throw new Error(`Not a folder: ${dir}`)
  const matcher = createMatcher(identifiers)
  const overlap = Math.max(...identifiers.map((i) => Buffer.byteLength(i.value))) + 8
  const groups = new Map()
  let count = 0
  for await (const file of files(dir)) {
    count++
    const kinds = new Map()
    for (const m of matcher(relative(dir, file))) kinds.set(m.kind, 'file path')
    let tail = Buffer.alloc(0)
    for await (const chunk of createReadStream(file)) {
      const buf = Buffer.concat([tail, chunk])
      for (const m of matcher(buf.toString('utf8'))) if (!kinds.has(m.kind)) kinds.set(m.kind, 'file contents')
      tail = buf.subarray(Math.max(0, buf.length - overlap))
    }
    if (!kinds.size) continue
    const g = groups.get(dir) ?? { store: 'files', where: dir, documents: 0, fields: new Map() }
    g.documents++
    for (const [kind, path] of kinds) {
      const key = `${path}\0${kind}`
      g.fields.set(key, { path, kind, documents: (g.fields.get(key)?.documents ?? 0) + 1 })
    }
    groups.set(dir, g)
  }
  return { found: [...groups.values()].map((g) => ({ ...g, fields: [...g.fields.values()] })), files: count }
}
