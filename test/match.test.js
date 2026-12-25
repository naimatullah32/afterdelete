import test from 'node:test'
import assert from 'node:assert/strict'
import { ObjectId, Binary, UUID, Long } from 'mongodb'
import { createMatcher, findInDocument } from '../src/match.js'

const id = new ObjectId()
const m = createMatcher([{ kind: 'account id', value: String(id) }, { kind: 'email', value: 'ali@test.com' }, { kind: 'phone', value: '923001234567' }])
const paths = (doc) => findInDocument(doc, m).map((h) => `${h.path}:${h.kind}`)

test('finds ids stored as ObjectId or text, at any depth', () => {
  assert.deepEqual(paths({ a: { b: [{ user: id }] } }), ['a.b[].user:account id'])
  assert.deepEqual(paths({ key: `avatars/${id}/1.png` }), ['key:account id'])
})
test('finds an email inside free text, in any letter case', () => {
  assert.deepEqual(paths({ log: 'Welcome ALI@Test.com!' }), ['log:email'])
})
test('does not match part of a longer value', () => {
  assert.deepEqual(paths({ e: 'kali@test.com', p: '9230012345678' }), [])
})
test('finds numbers, long numbers and binary text', () => {
  assert.deepEqual(paths({ n: 923001234567 }), ['n:phone'])
  assert.deepEqual(paths({ n: Long.fromString('923001234567') }), ['n:phone'])
  assert.deepEqual(paths({ b: new Binary(Buffer.from('to: ali@test.com')) }), ['b:email'])
})
test('finds UUID account ids', () => {
  const u = new UUID()
  const mu = createMatcher([{ kind: 'account id', value: u.toString() }])
  assert.equal(findInDocument({ owner: u }, mu).length, 1)
})
test('finds ids used as field names, without printing them', () => {
  const r = paths({ readBy: { [String(id)]: true } })
  assert.deepEqual(r, ['readBy.<key>:account id'])
  assert.ok(!JSON.stringify(paths({ readBy: { [String(id)]: { by: 'ali@test.com' } } })).includes(String(id)))
})
