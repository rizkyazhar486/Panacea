// Body superpage, integumentary system: layered skin model (tissue scale) and
// inverted-nipple patient education (organ scale). Checks the content is
// bilingual, cited without claiming pages, numbered to match the drawing, and
// that the nipple module tells people when to see a doctor.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SKIN_POINTS, NIPPLE_POINTS, NIPPLE_GRADES, NIPPLE_FACTS, EDUCATION_SOURCES } from '../../src/domains/body-exposure/data/skinAndNippleEducation.ts'

const GRAYS = new Set(['Ch. 7 Skin and its appendages', 'Ch. 53 Chest wall and breast'])
for (const set of [SKIN_POINTS, NIPPLE_POINTS]) {
  set.forEach((pt, i) => {
    assert.equal(pt.n, i + 1, `${pt.key}: numbers run 1..n in order`)
    for (const l of ['id', 'en'] as const) {
      assert.ok(pt.label[l].length > 1, `${pt.key}: ${l} label`)
      const w = pt.text[l].split(/\s+/).length
      assert.ok(w >= 20 && w <= 130, `${pt.key}: ${l} paragraph 20-130 words, got ${w}`)
    }
    assert.ok(pt.cites.length >= 1, `${pt.key}: cited`)
    for (const c of pt.cites) {
      const s = EDUCATION_SOURCES[c.sourceId]
      assert.ok(s, `${pt.key}: unknown source ${c.sourceId}`)
      assert.equal(c.page, null)
      assert.equal(c.status, 'needs-verification')
      if (c.sourceId === 'grays42') assert.ok(GRAYS.has(c.section ?? ''), `${pt.key}: unlisted Gray's chapter`)
      if (s.kind !== 'textbook') assert.match(s.pmid ?? '', /^\d{8}$/)
    }
  })
}
assert.deepEqual(SKIN_POINTS.map((p) => p.key), ['epidermis', 'dermis', 'hypodermis', 'hair-follicle', 'sebaceous-gland', 'arrector-pili', 'sweat-gland', 'vessels', 'touch-receptors'])

// Grades follow Han & Hong 1999: I stays out, II slips back, III hardly comes out.
const [g0, g1, g2, g3] = NIPPLE_GRADES
assert.ok(g0!.released > 0 && g1!.released > 0, 'grade I stays out after release')
assert.ok(g2!.pulled > 0 && g2!.released < 0, 'grade II comes out but slips back')
assert.ok(g3!.pulled <= 0, 'grade III can hardly be drawn out')
assert.ok(g1!.bands < g2!.bands && g2!.bands < g3!.bands, 'more tethering with higher grade')
const doctor = NIPPLE_FACTS.find((f) => f.key === 'see-doctor')!
assert.match(doctor.text.en, /lump/); assert.match(doctor.text.en, /discharge/); assert.match(doctor.text.en, /one side/)
assert.match(doctor.text.id, /benjolan/)
assert.equal(doctor.cites[0]!.sourceId, 'pm-39088932')

// Drawings: numbers on the picture, both modules wired into the integumentary stage, nothing fetched.
const skin = readFileSync('src/domains/body-exposure/ui/SkinLayersVisual.tsx', 'utf8')
const nipple = readFileSync('src/domains/body-exposure/ui/InvertedNippleVisual.tsx', 'utf8')
for (const pt of SKIN_POINTS) assert.match(skin, new RegExp(`'?${pt.key}'?: \\[`), `${pt.key}: callout position`)
assert.match(skin, /prefers-reduced-motion/)
assert.match(nipple, /not a diagnostic tool/)
for (const src of [skin, nipple]) assert.doesNotMatch(src, /fetch\(|<img|https?:\/\/(?!pubmed|doi)/, 'self-contained drawing, no remote images')
const stage = readFileSync('src/pages/bodyhub/SemanticMicroscopeStage.tsx', 'utf8')
assert.match(stage, /selectedSystemId === 'integumentary-surface' && \(\s*<Suspense fallback=\{<Loader label="layered skin model" \/>\}>\s*<SkinLayersVisual \/>/)
assert.match(stage, /selectedSystemId === 'integumentary-surface' && \(\s*<Suspense fallback=\{<Loader label="nipple and areola education" \/>\}>\s*<InvertedNippleVisual \/>/)
assert.match(stage, /lazy\(\(\) => import\('..\/..\/domains\/body-exposure\/ui\/SkinLayersVisual'\)\)/)

console.log(`skin-and-nipple-education: ${SKIN_POINTS.length} skin parts, ${NIPPLE_POINTS.length} nipple parts, 4 grades, bilingual, cited, wired into the integumentary stage`)
