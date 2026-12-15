// Body page: every shipped reference body (women, men, children, infants,
// newborns, older adults) is offered up front and opens directly in 3D.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BODY_VARIANT_CHOICES, canonicalHref } from '../../src/domains/body-exposure/ui/BodyVariantPicker.tsx'

const matrix = JSON.parse(readFileSync('public/bodyexposure/body_matrix.json', 'utf8')) as {
  bodies: { body_id: string; variants?: { body_id: string; coverage?: string }[] }[]; files: string[]
}
const tag = (id: string) => id.replace('HUMAN.', '').replaceAll('.', '_').toLowerCase()
for (const c of BODY_VARIANT_CHOICES) {
  const entry = matrix.bodies.find((b) => b.body_id === c.entry)
  assert.ok(entry, `${c.entry} is a body in the matrix`)
  const v = entry!.variants?.find((x) => x.body_id === c.variant)
  assert.ok(v, `${c.variant} is a variant of ${c.entry}`)
  assert.ok(matrix.files.some((f) => f.startsWith(tag(c.variant) + '.')), `${c.variant} has published files`)
  assert.equal(Boolean(c.partial), /^partial body/.test(v!.coverage ?? ''), `${c.variant}: partial flag matches the matrix coverage`)
  assert.ok(c.label.id && c.label.en)
  assert.match(canonicalHref(c), /^#\/body-exposure\/canonical\?body=[^&]+&variant=/)
}
const sexes = new Set(BODY_VARIANT_CHOICES.map((c) => `${c.sex}:${c.age >= 65 ? 'older' : c.age >= 18 ? 'adult' : c.age >= 2 ? 'child' : 'baby'}`))
for (const k of ['female:adult', 'male:adult', 'female:older', 'male:older', 'female:child', 'male:child', 'female:baby', 'male:baby']) assert.ok(sexes.has(k), `${k} offered`)

const canonical = readFileSync('src/pages/bodyhub/CanonicalBody.tsx', 'utf8')
assert.match(canonical, /useState\(\(\) => params\.get\('body'\) \|\| 'HUMAN\.ADULT\.MALE'\)/, 'deep link opens the chosen body')
assert.match(canonical, /if \(matrix && !matrix\.bodies\.some\(\(b\) => b\.body_id === entryId\)\) \{ setEntryId\('HUMAN\.ADULT\.MALE'\)/, 'an unknown id falls back')
assert.match(readFileSync('src/app/BodyExposureAtlasRoute.tsx', 'utf8'), /<BodyVariantPicker \/>\s*<BodyAtlasStage \/>/, 'picker sits above the main Body stage')
console.log(`body-variant-picker: ${BODY_VARIANT_CHOICES.length} bodies, women/men/children/babies/older adults, all with published files, deep links open them`)

// Sex and age notes: every group a choice falls into has a cited, bilingual note,
// pages stay empty until a doctor checks them, and the picker shows the notes.
const { VARIANT_NOTES, variantGroup } = await import('../../src/domains/body-exposure/data/bodyVariantNotes.ts')
const groups = new Set(VARIANT_NOTES.map((n) => n.group))
for (const c of BODY_VARIANT_CHOICES) assert.ok(groups.has(variantGroup(c.sex, c.age)), `${c.variant} has a note`)
for (const n of VARIANT_NOTES) {
  assert.ok(n.text.id.length > 40 && n.text.en.length > 40, `${n.group}: text in both languages`)
  assert.ok(n.cites.length > 0, `${n.group}: cited`)
  for (const ct of n.cites) {
    assert.match(ct.pmid, /^\d{7,9}$/, `${n.group}: PMID format`)
    assert.equal(ct.page, null, `${n.group}: page waits for a doctor`)
    assert.equal(ct.status, 'needs-verification')
  }
}
assert.match(readFileSync('src/domains/body-exposure/ui/BodyVariantPicker.tsx', 'utf8'), /VARIANT_NOTES\.map/, 'picker shows the notes')
console.log(`body-variant-picker: ${VARIANT_NOTES.length} sex/age notes, all cited`)
