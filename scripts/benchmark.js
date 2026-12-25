// Measures how long a scan takes. Usage: node scripts/benchmark.js [documents ...]
import { MongoClient, ObjectId } from 'mongodb'
import { scan } from '../src/index.js'

const sizes = process.argv.slice(2).map(Number)
const client = await new MongoClient(process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017').connect()
const db = client.db(`afterdelete_bench_${process.pid}`)
const user = new ObjectId()
const identifiers = [
  { kind: 'account id', value: String(user) }, { kind: 'email', value: 'ayesha.demo@example.com' },
  { kind: 'name', value: 'Ayesha Demo' }, { kind: 'phone', value: '+923001234567' },
]
const doc = (owner) => ({
  owner, status: 'paid', total: 1200, createdAt: new Date(), note: 'Please leave the parcel with the neighbour. '.repeat(6),
  deliverTo: { name: 'Someone Else', city: 'Karachi', phone: '+923009999999' },
  items: [1, 2, 3].map((n) => ({ sku: `SKU-${n}`, title: 'Blue mug', price: 400 })),
})
try {
  for (const size of sizes.length ? sizes : [10_000, 100_000]) {
    await db.dropDatabase()
    for (let i = 0; i < size; i += 5000) await db.collection('orders').insertMany(Array.from({ length: Math.min(5000, size - i) }, () => doc(new ObjectId())))
    await db.collection('orders').insertOne(doc(user))
    const runs = []
    let found
    for (let i = 0; i < 3; i++) {
      const t = performance.now()
      found = (await scan({ db, identifiers })).found[0]?.documents
      runs.push(performance.now() - t)
    }
    const { avgObjSize } = await db.command({ collStats: 'orders' })
    console.log(`${size + 1} documents, ${Math.round(avgObjSize)} bytes each: ${(runs.sort((a, b) => a - b)[1] / 1000).toFixed(2)} s (median of 3), found ${found}, peak memory ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`)
  }
} finally { await db.dropDatabase(); await client.close() }
