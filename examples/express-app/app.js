// A small shop with the kind of delete button most apps ship first.
import express from 'express'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'

export function createApp({ db, uploads, fixed = false }) {
  const app = express()
  app.use(express.json())

  app.post('/signup', async (req, res) => {
    const { name, email, phone } = req.body
    const { insertedId: id } = await db.collection('users').insertOne({ name, email, phone })
    await db.collection('sessions').insertOne({ userId: id, token: 'demo' })
    await db.collection('activity').insertOne({ message: `${email} signed up`, at: new Date() })
    res.json({ id })
  })
  app.post('/users/:id/orders', async (req, res) => {
    const { ObjectId } = await import('mongodb')
    const user = await db.collection('users').findOne({ _id: new ObjectId(req.params.id) })
    await db.collection('orders').insertOne({ item: req.body.item, deliverTo: { name: user.name, phone: user.phone } })
    res.json({ ok: true })
  })
  app.post('/users/:id/avatar', async (req, res) => {
    await mkdir(join(uploads, req.params.id), { recursive: true })
    await writeFile(join(uploads, req.params.id, 'avatar.txt'), 'image bytes')
    res.json({ ok: true })
  })
  app.delete('/users/:id', async (req, res) => {
    const { ObjectId } = await import('mongodb')
    const _id = new ObjectId(req.params.id)
    const user = await db.collection('users').findOne({ _id })
    await db.collection('sessions').deleteMany({ userId: _id })
    await db.collection('users').deleteOne({ _id })
    if (fixed) {
      await db.collection('activity').deleteMany({ message: { $regex: user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') } })
      await db.collection('orders').updateMany({ 'deliverTo.phone': user.phone }, { $unset: { deliverTo: '' } })
      await rm(join(uploads, req.params.id), { recursive: true, force: true })
    }
    res.json({ message: 'Your account and data were deleted.' })
  })
  return app
}
