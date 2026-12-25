#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { MongoClient } from 'mongodb'
import { identify, scan, compare } from './index.js'

const HELP = `afterdelete: see what your app forgot when a user deletes their account

  afterdelete before --mongo <url> --email <test account email>
  ... now delete that account in your own app ...
  afterdelete after

Options
  --mongo <url>          MongoDB connection string, including the database name.
                         You can set AFTERDELETE_MONGO instead.
  --email <address>      The test account to follow
  --dir <folder>         Also check an upload folder. Repeatable
  --collection <name>    Where accounts are stored, if it is not found automatically
  --email-field <name>   Field that holds the email. Default: email
  --also <value>         Another value that identifies this person. Repeatable
  --keep <name=reason>   Data you keep on purpose, such as invoices=tax law. Repeatable
  --json                 Print the result as JSON
  --state <file>         Default: .afterdelete.json

afterdelete only reads your database. Use a test account and a test database.
Exit codes: 0 nothing left, 1 data left behind, 2 could not run`

const fail = (m) => { console.error(`afterdelete: ${m}`); process.exitCode = 2 }

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mongo: { type: 'string' }, email: { type: 'string' }, dir: { type: 'string', multiple: true, default: [] },
      collection: { type: 'string' }, 'email-field': { type: 'string', default: 'email' }, also: { type: 'string', multiple: true, default: [] },
      keep: { type: 'string', multiple: true, default: [] }, json: { type: 'boolean', default: false },
      state: { type: 'string', default: '.afterdelete.json' }, help: { type: 'boolean', short: 'h', default: false },
    },
  })
  const [command] = positionals
  if (o.help || !command) return console.log(HELP)
  if (!['before', 'after'].includes(command)) return fail(`unknown command "${command}". Use "before" or "after".`)
  const url = o.mongo ?? process.env.AFTERDELETE_MONGO
  if (!url) return fail('give a MongoDB URL with --mongo or AFTERDELETE_MONGO')
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 5000 })
  try {
    await client.connect()
    const db = client.db()
    if (command === 'before') {
      if (!o.email) return fail('give the test account with --email')
      const who = await identify(db, { email: o.email, collection: o.collection, emailField: o['email-field'], extra: o.also })
      const result = await scan({ db, dirs: o.dir, identifiers: who.identifiers })
      const state = { database: db.databaseName, dirs: o.dir, accountCollection: who.collection, identifiers: who.identifiers, result }
      await writeFile(o.state, JSON.stringify(state), { mode: 0o600 })
      console.log(`Found the account in "${who.collection}". Looking for: ${who.identifiers.map((i) => i.kind).join(', ')}.`)
      if (who.skipped.length) console.log(`Not searched because the value is too short: ${who.skipped.join(', ')}.`)
      console.log(`This person's data is in ${result.found.length} places:`)
      for (const f of result.found) console.log(`  ${f.where}: ${f.documents}`)
      console.log(`\nNow delete the account in your app, then run: afterdelete after\n${o.state} holds the test account's details. Don't commit it.`)
      return
    }
    let state
    try { state = JSON.parse(await readFile(o.state, 'utf8')) } catch { return fail(`can't read ${o.state}. Run "afterdelete before" first.`) }
    if (state.database !== db.databaseName) return fail(`"before" used the database "${state.database}" but this is "${db.databaseName}"`)
    const keep = {}
    for (const k of o.keep) {
      const i = k.indexOf('=')
      if (i < 1) return fail(`--keep needs a reason, such as --keep "${k}=tax law"`)
      keep[k.slice(0, i)] = k.slice(i + 1)
    }
    const after = await scan({ db, dirs: state.dirs, identifiers: state.identifiers })
    const r = compare(state.result, after, { keep, accountCollection: state.accountCollection })
    if (o.json) { const { text, ...rest } = r; console.log(JSON.stringify(rest, null, 2)) } else console.log(r.text)
    process.exitCode = r.ok ? 0 : 1
    if (r.ok) await rm(o.state, { force: true })
  } finally {
    await client.close()
  }
}

main().catch((e) => fail(e.message))
