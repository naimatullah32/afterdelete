// npm run demo            the app before the fix
// npm run demo -- --fixed the app after the fix
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MongoClient } from 'mongodb'
import { checkDeletion } from '../../src/index.js'
import { createApp } from './app.js'

const url = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017'
const client = await new MongoClient(url, { serverSelectionTimeoutMS: 4000 }).connect().catch((e) => {
  console.error(`Can't reach MongoDB at ${url}. Start one with: docker run --rm -p 27017:27017 mongo\n${e.message}`)
  process.exit(2)
})
const db = client.db(`afterdelete_demo_${process.pid}`)
const uploads = await mkdtemp(join(tmpdir(), 'afterdelete-'))
const server = createApp({ db, uploads, fixed: process.argv.includes('--fixed') }).listen(0)
await new Promise((r) => server.once('listening', r))
const call = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
  method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body),
}).then((r) => r.json())
try {
  const email = 'ayesha.demo@example.com'
  const { id } = await call('POST', '/signup', { name: 'Ayesha Demo', email, phone: '+923001234567' })
  await call('POST', `/users/${id}/orders`, { item: 'Blue mug' })
  await call('POST', `/users/${id}/avatar`)
  const result = await checkDeletion({
    db, email, dirs: [uploads],
    remove: async () => console.log(`The app says: "${(await call('DELETE', `/users/${id}`)).message}"\n`),
  })
  console.log(result.text)
  process.exitCode = result.ok ? 0 : 1
} finally {
  await db.dropDatabase(); await client.close(); server.close(); await rm(uploads, { recursive: true, force: true })
}
