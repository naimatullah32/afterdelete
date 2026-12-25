import { scanMongo, scanFiles } from './scan.js'
import { compare } from './report.js'

export { scanMongo, scanFiles, compare }

const get = (doc, path) => path.split('.').reduce((v, k) => v?.[k], doc)
const PROFILE_FIELDS = ['name', 'fullName', 'firstName', 'lastName', 'username', 'phone', 'phoneNumber', 'mobile', 'whatsapp', 'address']
const FILE_FIELDS = ['avatar', 'avatarUrl', 'photo', 'photoUrl', 'picture', 'profilePicture', 'profileImage', 'image']

/** The file name at the end of a path or URL, when it is distinctive enough to search for. */
function uploadedFileName(value) {
  if (typeof value !== 'string') return
  const name = value.split(/[?#]/)[0].split(/[\\/]/).pop()
  if (/\.[a-z0-9]{2,5}$/i.test(name) && name.length >= 12 && /\d/.test(name)) return name
}

/**
 * Finds the account by email and collects the values that identify this person.
 * Short values are skipped because they match unrelated text.
 */
export async function identify(db, { email, collection, emailField = 'email', extra = [] }) {
  if (!email) throw new Error('An email address is required')
  const re = new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
  const names = collection ? [collection] : (await db.listCollections().toArray()).filter((c) => c.type !== 'view' && !c.name.startsWith('system.')).map((c) => c.name)
  const candidates = []
  for (const name of names) {
    const docs = await db.collection(name).find({ [emailField]: re }).limit(2).toArray()
    if (docs.length) candidates.push({ name, docs })
  }
  if (!candidates.length) throw new Error(`No account found with that ${emailField}. Use --collection and --email-field if your users are stored differently.`)
  // Prefer a collection that is named like an account store.
  const pick = candidates.find((c) => /^(users?|accounts?|members?|customers?|profiles?)$/i.test(c.name)) ?? (candidates.length === 1 ? candidates[0] : null)
  if (!pick) throw new Error(`That email is in several collections (${candidates.map((c) => c.name).join(', ')}). Choose the account one with --collection.`)
  if (pick.docs.length > 1) throw new Error(`More than one document in "${pick.name}" has that email. Use a unique test account.`)
  const user = pick.docs[0]
  const identifiers = [{ kind: 'account id', value: String(user._id) }, { kind: 'email', value: email }]
  const skipped = []
  for (const f of PROFILE_FIELDS) {
    const v = get(user, f)
    if (typeof v !== 'string' && typeof v !== 'number') continue
    if (String(v).trim().length >= 6) identifiers.push({ kind: f, value: String(v).trim() })
    else if (String(v).trim()) skipped.push(f)
  }
  for (const f of FILE_FIELDS) {
    const name = uploadedFileName(get(user, f))
    if (name) identifiers.push({ kind: `${f} file name`, value: name })
  }
  for (const v of extra) identifiers.push({ kind: 'extra value', value: v })
  const seen = new Set()
  return {
    collection: pick.name,
    skipped,
    identifiers: identifiers.filter((i) => !seen.has(i.value.toLowerCase()) && seen.add(i.value.toLowerCase())),
  }
}

/** Scans MongoDB and any upload folders for one person. */
export async function scan({ db, dirs = [], identifiers }) {
  const mongo = await scanMongo(db, identifiers)
  const found = [...mongo.found]
  let files = 0
  for (const d of dirs) {
    const r = await scanFiles(d, identifiers)
    found.push(...r.found)
    files += r.files
  }
  return { found, collections: mongo.collections, documents: mongo.documents, files }
}

/**
 * For test suites: checks that your own delete function leaves nothing behind.
 *
 *   const result = await checkDeletion({ db, email, remove: () => api.delete('/me') })
 *   assert.equal(result.ok, true, result.text)
 */
export async function checkDeletion({ db, email, remove, dirs, collection, emailField, extra, keep, waitMs = 0 }) {
  const who = await identify(db, { email, collection, emailField, extra })
  const before = await scan({ db, dirs, identifiers: who.identifiers })
  await remove()
  if (waitMs) await new Promise((r) => setTimeout(r, waitMs))
  const after = await scan({ db, dirs, identifiers: who.identifiers })
  return compare(before, after, { keep, accountCollection: who.collection })
}
