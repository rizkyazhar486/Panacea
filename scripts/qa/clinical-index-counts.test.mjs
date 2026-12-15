// Home "Clinical Index" tile: the three catalogue counts come from a generated module, so Home never downloads
// the disease notes (3.6 MB raw), therapy reference or OSCE history just to count them. This gate fails when
// the generated counts drift from the data (regenerate with node scripts/bangun/gen-clinical-index-counts.mjs)
// and when the Home widget file imports any of the three catalogues again.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hitungIndeksKlinis, tulisBerkas } from '../bangun/gen-clinical-index-counts.mjs'

const root = new URL('../../', import.meta.url)
const baca = (rel) => readFileSync(new URL(rel, root), 'utf8')
const GEN = 'src/domains/medstudyhub/data/clinicalIndexCounts.gen.ts'

test('generated counts match the catalogue data', async () => {
  const n = await hitungIndeksKlinis()
  for (const v of Object.values(n)) assert.ok(Number.isInteger(v) && v > 0, 'every catalogue has entries')
  assert.equal(baca(GEN), tulisBerkas(n), `${GEN} is stale: run node scripts/bangun/gen-clinical-index-counts.mjs`)
})

test('staleness check notices a changed count (negative control)', async () => {
  const n = await hitungIndeksKlinis()
  assert.notEqual(baca(GEN), tulisBerkas({ ...n, penyakit: n.penyakit + 1 }))
})

const BERAT = /skdiDiseaseNotes|skdiTherapyReference|osceUkmppdRiwayat/

test('the Home widget board does not load the clinical catalogues', () => {
  const src = baca('src/components/dashboard/PapanWidget.tsx')
  const impor = src.match(/(?:import\s*\(|from\s+)['"][^'"]+['"]/g) ?? []
  assert.deepEqual(impor.filter((i) => BERAT.test(i)), [])
  assert.match(src, /CLINICAL_INDEX_COUNTS/)
  // Negative control: the detector sees a dynamic import of a catalogue.
  const contoh = "import('../../lib/skdiDiseaseNotes')"
  assert.ok((contoh.match(/(?:import\s*\(|from\s+)['"][^'"]+['"]/g) ?? []).some((i) => BERAT.test(i)))
})
