/** "retained" needs a reason, so that nobody silences a leak without saying why. */
function checkKeep(keep) {
  for (const [name, reason] of Object.entries(keep)) {
    if (typeof reason !== 'string' || reason.trim().length < 5) throw new Error(`"${name}" is in the keep list without a reason`)
  }
}

export function compare(before, after, { keep = {}, accountCollection } = {}) {
  checkKeep(keep)
  const beforeBy = new Map(before.found.map((f) => [f.where, f]))
  const afterBy = new Map(after.found.map((f) => [f.where, f]))
  const left = [], retained = [], cleaned = []
  for (const f of after.found) {
    const row = { ...f, before: beforeBy.get(f.where)?.documents ?? 0 }
    if (keep[f.where]) retained.push({ ...row, reason: keep[f.where] })
    else left.push(row)
  }
  for (const f of before.found) if (!afterBy.has(f.where)) cleaned.push({ where: f.where, before: f.documents })
  const touched = new Set([...beforeBy.keys(), ...afterBy.keys()])
  const untested = after.collections.filter((c) => !touched.has(c))
  const accountGone = accountCollection ? !afterBy.has(accountCollection) : undefined
  const result = { ok: left.length === 0, accountGone, left, retained, cleaned, untested, scanned: { documents: after.documents, files: after.files } }
  result.text = render(result)
  return result
}

const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`

export function render(r) {
  const out = []
  if (r.accountGone === false) out.push('NOTE  The account record itself still has personal data. Did the deletion run?', '')
  if (r.left.length) {
    out.push(`LEFT BEHIND in ${n(r.left.length, 'place')}`)
    for (const f of r.left) {
      const unit = f.store === 'files' ? 'file' : 'document'
      out.push(`  ${f.where}: ${n(f.documents, unit)} (${f.before} before deletion)`)
      for (const h of f.fields) out.push(`    ${h.path} contains the ${h.kind}`)
    }
    out.push('')
  }
  if (r.cleaned.length) {
    out.push('CLEANED')
    for (const f of r.cleaned) out.push(`  ${f.where}: ${f.before} before, 0 now`)
    out.push('')
  }
  if (r.retained.length) {
    out.push('KEPT ON PURPOSE')
    for (const f of r.retained) out.push(`  ${f.where}: ${f.documents}, because: ${f.reason}`)
    out.push('')
  }
  if (r.untested.length) {
    const more = r.untested.length > 12 ? `, and ${r.untested.length - 12} more (use --json for all)` : ''
    out.push(`NOT TESTED  The test account had no data in: ${r.untested.slice(0, 12).join(', ')}${more}`, '  Use those features with the test account before deleting it, or this result says nothing about them.', '')
  }
  out.push(r.ok ? 'PASS  Nothing was found in the places that were tested.' : 'FAIL  Data that identifies this person is still stored.')
  return out.join('\n')
}
