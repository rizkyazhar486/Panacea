// node scripts/qa/canonical-body-inventory.mjs > body-inventory.json
// --manifest-only works on sparse checkouts. A layer name never proves coverage.
import { readFileSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = new URL('../../public/bodyexposure/', import.meta.url)
const matrix = JSON.parse(readFileSync(new URL('body_matrix.json', root), 'utf8'))
const sparse = process.argv.includes('--manifest-only')
const layers = {
  integumentary: 'surface', skeletal: 'skeletal', muscular: 'muscular',
  nervous: 'nervous', cardiovascular: 'cardiovascular', respiratory: 'respiratory',
  digestive: 'digestive', urinary: 'urinary', endocrine: 'endocrine',
  lymphatic_immune: 'lymphatic', reproductive: 'reproductive',
}
const unmatched = new Set(matrix.files)
assert.equal(unmatched.size, matrix.files.length, 'Duplicate layer')
const missingFiles = []
const records = []
for (const body of matrix.bodies) {
  for (const variant of body.variants.length ? body.variants : [body]) {
    const id = variant.body_id
    const tag = id.replace('HUMAN.', '').replaceAll('.', '_').toLowerCase()
    const keys = matrix.files.filter(key => key.startsWith(tag + '.'))
    const assets = keys.map(key => {
      assert.ok(unmatched.delete(key), 'Ambiguous asset ' + key)
      const levels = new Set(['LOD2', matrix.light_lod?.[tag] ?? 'LOD3'])
      const files = [...levels].map(level => {
        const file = key + '.' + level + '.glb'
        const info = sparse ? null : statSync(new URL(file, root), { throwIfNoEntry: false })
        const bytes = sparse ? null : info?.isFile() ? info.size : 0
        if (bytes === 0) missingFiles.push(file)
        return { file, bytes }
      })
      return { key, files }
    })
    const systems = Object.fromEntries(Object.entries(layers).map(([system, suffix]) => {
      const key = tag + '.' + suffix
      return [system, keys.includes(key) ? key : null]
    }))
    records.push({
      id, cohort: body.body_id, status: variant.status ?? body.status,
      source: variant.source ?? body.source, coverage: variant.coverage ?? null,
      cohortRedistributionNote: body.redistribution ?? null,
      systems, assets,
      gaps: Object.keys(systems).filter(system => !systems[system]),
      exteriorTask: systems.integumentary ? 'Verify registration, coverage and rights'
        : 'Review intended scope before sourcing a matching exterior. Never borrow another body.',
    })
  }
}
const unassigned = [...unmatched]
const surfaceIds = records.filter(row => row.systems.integumentary).map(row => row.id)
console.log(JSON.stringify({
  version: 1, matrixDate: matrix.generated, master: matrix.master,
  evidence: sparse ? 'matrix only' : 'matrix and local viewer file sizes',
  limits: 'Null means no dedicated layer listed. Decode, registration, scale, clinical review, rights and microscopic coverage remain unverified.',
  surfaceIds, missingFiles, unassigned, records,
}, null, 2))
if (missingFiles.length) process.exitCode = 1
