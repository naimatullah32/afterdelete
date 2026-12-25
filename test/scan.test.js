// Needs MongoDB. Set MONGO_URL if it is not on localhost:27017.
import test, { before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, writeFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { MongoClient } from 'mongodb'
import { checkDeletion, identify, scanFiles } from '../src/index.js'

const url = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017'
const name = `afterdelete_test_${process.pid}`
const email = 'ali@test.com'
let client, db, dir, user
const run = (args) => promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/cli.js'), ...args], { cwd: dir })
  .then((r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }))

before(async () => { client = await new MongoClient(url, { serverSelectionTimeoutMS: 4000 }).connect(); db = client.db(name) })
after(async () => { await db?.dropDatabase(); await client?.close() })
beforeEach(async () => {
  await db.dropDatabase()
  dir = await mkdtemp(join(tmpdir(), 'ad-'))
  user = (await db.collection('users').insertOne({ email, name: 'Ali Raza Khan' })).insertedId
  await db.collection('users').insertOne({ email: 'other@test.com', name: 'Someone Else' })
  await db.collection('notes').insertMany([{ owner: user }, { owner: 'other' }])
})
const removeUser = () => db.collection('users').deleteOne({ _id: user })

test('fails when a collection was forgotten', async () => {
  const r = await checkDeletion({ db, email, remove: removeUser })
  assert.equal(r.ok, false)
  assert.deepEqual(r.left.map((f) => [f.where, f.documents]), [['notes', 1]])
  assert.equal(r.accountGone, true)
})
test('passes when everything is removed, and leaves other people alone', async () => {
  const r = await checkDeletion({ db, email, remove: async () => { await removeUser(); await db.collection('notes').deleteMany({ owner: user }) } })
  assert.equal(r.ok, true, r.text)
  assert.equal(await db.collection('notes').countDocuments(), 1)
})
test('reports data that the deletion itself created', async () => {
  const r = await checkDeletion({ db, email, remove: async () => {
    await removeUser(); await db.collection('notes').deleteMany({ owner: user })
    await db.collection('audit').insertOne({ text: `deleted ${email}` })
  } })
  assert.deepEqual(r.left.map((f) => [f.where, f.before]), [['audit', 0]])
})
test('lists collections the test account never used', async () => {
  await db.collection('invoices').insertOne({ owner: 'other' })
  const r = await checkDeletion({ db, email, remove: removeUser })
  assert.deepEqual(r.untested, ['invoices'])
})
test('kept data needs a reason', async () => {
  const r = await checkDeletion({ db, email, remove: removeUser, keep: { notes: 'tax law, 6 years' } })
  assert.equal(r.ok, true)
  assert.equal(r.retained[0].where, 'notes')
  await assert.rejects(checkDeletion({ db, email, remove: removeUser, collection: 'users', keep: { notes: '' } }))
})
test('says so when the account is missing or not unique', async () => {
  await assert.rejects(identify(db, { email: 'nobody@test.com' }), /No account/)
  await db.collection('users').insertOne({ email })
  await assert.rejects(identify(db, { email }), /More than one/)
})
test('finds a value split across two file chunks', async () => {
  await writeFile(join(dir, 'big.log'), 'x'.repeat(65536 - 5) + ` ${email} ` + 'y'.repeat(1000))
  const r = await scanFiles(dir, [{ kind: 'email', value: email }])
  assert.equal(r.found[0].documents, 1)
})
test('finds a profile photo whose name has no link to the account', async () => {
  const file = '7qkbKkjkR45vo7lNZ6HAJjsy.png'
  await db.collection('users').updateOne({ _id: user }, { $set: { avatar: `https://app.test/static/upload/${file}?v=2` } })
  await writeFile(join(dir, file), 'image')
  const r = await checkDeletion({ db, email, dirs: [dir], remove: async () => { await removeUser(); await db.collection('notes').deleteMany({ owner: user }) } })
  assert.deepEqual(r.left.map((f) => [f.where, f.documents, f.fields[0].kind]), [[dir, 1, 'avatar file name']])
})
test('command line: before, delete, after', async () => {
  const mongo = `${url.replace(/\/$/, '')}/${name}`
  const b = await run(['before', '--mongo', mongo, '--email', email])
  assert.equal(b.code, 0, b.stderr)
  assert.ok(!b.stdout.includes(String(user)))
  await removeUser()
  const a = await run(['after', '--mongo', mongo])
  assert.equal(a.code, 1)
  assert.match(a.stdout, /notes: 1 document \(1 before deletion\)/)
  assert.ok(!a.stdout.includes(email) && !a.stdout.includes(String(user)), 'the report must not print personal data')
  await db.collection('notes').deleteMany({ owner: user })
  const done = await run(['after', '--mongo', mongo, '--json'])
  assert.equal(done.code, 0)
  assert.equal(JSON.parse(done.stdout).ok, true)
  await assert.rejects(access(join(dir, '.afterdelete.json')), 'the saved details are removed after a pass')
})
test('command line: clear errors', async () => {
  assert.equal((await run(['after', '--mongo', `${url}/${name}`])).code, 2)
  assert.equal((await run(['before', '--email', email])).code, 2)
  assert.equal((await run(['nonsense'])).code, 2)
})
