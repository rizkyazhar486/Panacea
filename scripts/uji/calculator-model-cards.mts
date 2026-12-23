// What-if simulator: every published equation it uses shows where its number
// comes from (population, outcome, variables, performance, limits), and that
// card agrees with the calculator registry and with the inputs the app accepts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MODEL_CARDS, modelCardFor } from '../../src/domains/clinical-calculators/data/modelCards.ts'
import { FRAMINGHAM_RANGE } from '../../src/domains/clinical-calculators/engine/framinghamInputs.ts'

const registry = JSON.parse(readFileSync('governance/CALCULATOR_REVIEW_REGISTRY.json', 'utf8')) as {
  entries: { id: string; clinically_reviewed: boolean; source?: { pmid?: string; doi?: string } }[]
}
const text = (x: { id: string; en: string }) => x.id.trim().length > 0 && x.en.trim().length > 0

function check(cards: typeof MODEL_CARDS) {
  for (const c of cards) {
    const entry = registry.entries.find((e) => e.id === c.registryId)
    assert.ok(entry, `${c.registryId} is in the calculator registry`)
    assert.equal(entry!.source?.pmid, c.pmid, `${c.registryId}: PMID matches the registry`)
    assert.equal(entry!.source?.doi, c.doi, `${c.registryId}: DOI matches the registry`)
    assert.equal(entry!.clinically_reviewed, false, 'no card may imply clinical review the registry does not record')
    assert.match(c.checkedOn, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(c.population.participants > 0 && c.followUpYears > 0)
    assert.ok(c.population.women === null || c.population.women < c.population.participants)
    assert.ok(text(c.name) && text(c.outcome) && text(c.population.setting) && text(c.population.entryCondition))
    assert.ok(c.variables.length > 0 && c.variables.every(text))
    assert.ok(c.discrimination.every((d) => d.cStatistic > 0.5 && d.cStatistic < 1 && text(d.label)))
    assert.ok(c.limits.length >= 2 && c.limits.every(text), `${c.registryId}: limits in both languages`)
  }
}
check(MODEL_CARDS)

// The card's age range is the range the app actually enforces.
const fr = modelCardFor('framinghamInputs')!
assert.deepEqual(fr.population.ageRangeYears, [FRAMINGHAM_RANGE.age.min, FRAMINGHAM_RANGE.age.max])
assert.ok(fr.limits.some((l) => /recalibrated/.test(l.en)), 'says Panacea has not recalibrated the equation')

// Negative control: a card whose PMID disagrees with the registry must fail.
assert.throws(() => check([{ ...fr, pmid: '1' }]), /PMID matches/)

console.log(`calculator-model-cards: ${MODEL_CARDS.length} card(s), registry-consistent, age range = enforced input range, limits bilingual`)
