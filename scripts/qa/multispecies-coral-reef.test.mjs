import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import * as reef from '../../src/domains/multispecies-research/index.ts'

const { NCRMP_FGB: table, NCRMP_FGB_MANIFEST: manifest } = reef
const timeline = reef.buildTimeline(table)
const year = (y) => timeline.find((t) => t.year === y)
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`)

test('taxa carry the naming authority id found in the source, and a missing id stays empty', () => {
  const franksi = reef.taxonFromLsid('Orbicella franksi', 'urn:lsid:marinespecies.org:taxname:758262', 'species', 'x')
  assert.equal(franksi.id, 'worms:758262')
  assert.equal(franksi.acceptedNameCheckedOn, null)
  assert.deepEqual(reef.taxonFromLsid('Unknown coral', null, null, 'x'), { id: null, scientificName: 'Unknown coral', rank: null, authority: null, lsid: null, idSource: null, acceptedNameCheckedOn: null })
  assert.throws(() => reef.taxonFromLsid('Bad', 'urn:lsid:marinespecies.org:taxname:0', 'species', 'x'), /Unreadable taxon id/)
  const ids = reef.reefSubjects(table)[0].taxa.map((t) => t.id)
  assert.equal(ids.length, 19)
  assert.ok(ids.every(Boolean))
  assert.equal(new Set(ids).size, ids.length)
})

test('subject levels: consistent sets pass, every broken link is named', () => {
  assert.deepEqual(reef.subjectProblems(reef.reefSubjects(table)), [])
  const t = (n) => reef.taxonFromLsid(n, null, 'species', 'x')
  const s = (id, level, taxa, partOf) => ({ id, level, label: id, taxa, partOf, truth: 'hypothetical' })
  const good = [s('e', 'ecosystem', [], null), s('p', 'population', [t('A')], 'e'), s('c', 'colony', [t('A')], 'p'), s('i', 'individual', [t('A')], 'c')]
  assert.deepEqual(reef.subjectProblems(good), [])
  assert.deepEqual(reef.subjectProblems([s('c', 'colony', [t('A')], 'x')]), ['c: parent x is missing'])
  assert.deepEqual(reef.subjectProblems([good[1], s('q', 'population', [t('A')], 'p'), good[0]]), ['q: parent must be a higher level'])
  assert.deepEqual(reef.subjectProblems([good[0], good[1], s('c', 'colony', [t('B')], 'p')]), ['c: parent is another taxon'])
  assert.deepEqual(reef.subjectProblems([s('c', 'colony', [], null)]), ['c: a colony needs exactly one taxon'])
  assert.deepEqual(reef.subjectProblems([good[0], good[0]]), ['duplicate subject id'])
})

test('cover formula: exact values, boundaries and refusals', () => {
  assert.equal(reef.coverPercent(25, 100), 25)
  assert.equal(reef.coverPercent(0, 4), 0)
  assert.equal(reef.coverPercent(4, 4), 100)
  for (const bad of [[1, 0], [-1, 4], [5, 4], [NaN, 4], [1, Infinity]]) assert.throws(() => reef.coverPercent(...bad), RangeError)
})

test('estimate matches a hand calculation and refuses what it cannot support', () => {
  // y = 10, 20, 30 of N = 12: mean 20, s² 100, SE = √(100/3 × 0.75) = 5
  const e = reef.estimateCover([10, 20, 30], 12)
  assert.equal(e.mean, 20)
  near(e.se, 5, 1e-12)
  assert.equal(e.range95, null, 'three sites are too few for a 95% range')
  const thirty = reef.estimateCover(Array.from({ length: 30 }, (_, i) => (i % 2 ? 1 : 0)), 360)
  assert.equal(thirty.range95.length, 2)
  assert.equal(reef.estimateCover(Array.from({ length: 29 }, () => 5), 360).range95, null)
  assert.equal(reef.estimateCover([10, 20, 30], 3).se, 0, 'a full census has no sampling error')
  for (const bad of [[[10], 12], [[10, 20, 30], 2], [[10, 101], 12], [[10, NaN], 12], [[10, 20], 2.5]]) assert.throws(() => reef.estimateCover(...bad), RangeError)
})

test('benchmark: all 54 of NOAA’s published means and standard errors are reproduced', () => {
  const check = reef.compareWithPublished(table, timeline)
  assert.equal(check.compared, 54)
  assert.ok(check.largestMeanGap < 0.01, String(check.largestMeanGap))
  assert.ok(check.largestSeGap < 0.01, String(check.largestSeGap))
  const wrong = { ...table, published: [[2013, 'HARD CORALS', 56.7, 1.8, 68]] }
  assert.throws(() => reef.compareWithPublished(wrong, timeline), /No matching estimate/)
})

test('timeline keeps every year, never fills an empty one, and playback skips it', () => {
  assert.equal(timeline.length, 14)
  assert.deepEqual(timeline.filter((t) => t.kind === 'survey').map((t) => [t.year, t.sites]), [[2013, 69], [2015, 63], [2018, 37], [2022, 49], [2024, 38], [2026, 60]])
  assert.deepEqual(year(2016), { year: 2016, kind: 'no-survey' })
  assert.equal(year(2024).missingDepth, 2)
  const at = (y) => timeline.findIndex((t) => t.year === y)
  assert.equal(reef.stepSurvey(timeline, at(2018), 1), at(2022))
  assert.equal(reef.stepSurvey(timeline, at(2018), -1), at(2015))
  assert.equal(reef.stepSurvey(timeline, at(2026), 1), at(2026))
  assert.equal(reef.stepSurvey(timeline, at(2013), -1), at(2013))
})

test('every site row is complete, dated within its survey year, and carries no position', () => {
  for (const [id, date, bank, lo, hi, , cover] of table.sites) {
    assert.match(id, new RegExp(`^fgb-${date.slice(0, 4)}-\\d{2}$`))
    assert.ok(['EB', 'WB'].includes(bank))
    if (lo !== null && hi !== null) assert.ok(lo <= hi && lo > 0 && hi < 40, id)
    assert.equal(cover.length, table.groups.length)
    near(cover.reduce((a, b) => a + b, 0), 100, 0.05)
  }
  assert.doesNotMatch(readFileSync('src/domains/multispecies-research/data/ncrmpFgb.generated.ts', 'utf8'), /27\.[89]\d{2,}|-93\.[5-9]|latitude|LAT_DEG/i)
})

test('observations use the shared shape and state why a value is missing', () => {
  const blank = table.sites.find((r) => r[3] === null)
  const obs = reef.siteObservations(table, blank[0], manifest.id, reef.REEF_ID)
  assert.equal(obs.length, 9 + 2 + reef.NOT_RECORDED.length)
  const by = (m) => obs.find((o) => o.metric === m)
  assert.deepEqual([by('shallowest depth').value, by('shallowest depth').missing], [null, 'left blank in the source'])
  assert.deepEqual([by('water temperature').value, by('water temperature').missing], [null, 'not recorded by this survey'])
  assert.equal(by('cover of hard corals').value, blank[6][0])
  assert.ok(obs.every((o) => (o.value === null) === (typeof o.missing === 'string') && !('lat' in o) && !('confidence' in o)))
  assert.throws(() => reef.siteObservations(table, 'fgb-1999-01', 'm', 's'), /Unknown site/)
})

test('manifest is complete, pinned to the data, and a gap is caught', () => {
  assert.deepEqual(reef.manifestProblems(manifest), [])
  assert.ok(manifest.version.endsWith(table.commit))
  assert.equal(manifest.independentValidation, 'none')
  assert.deepEqual(reef.manifestProblems({ ...manifest, licence: ' ', limitations: [], sourceUrl: 'http://x' }), ['licence is empty', 'limitations is empty', 'sourceUrl is not an https address'])
  const registry = JSON.parse(readFileSync('data/source-registry/environment/noaa-ncrmp-fgb.json', 'utf8'))
  assert.equal(registry.homepage, manifest.sourceUrl)
  assert.equal(registry.license.verifiedAt, manifest.licenceCheckedOn)
  assert.equal(registry.validation.clinicalDecisionUse, 'NO')
})

test('model plot: cells per type equal the surveyed share, and the drawing is repeatable', () => {
  assert.deepEqual(reef.allocateCells([1, 1, 1], 10), [4, 3, 3])
  assert.deepEqual(reef.allocateCells([0, 5], 7), [0, 7])
  for (const bad of [[0, 0], [-1, 2], [NaN, 1]]) assert.throws(() => reef.allocateCells(bad, 10), RangeError)
  for (const t of timeline) if (t.kind === 'survey') for (const cells of [96, 160]) {
    const shares = reef.plotShares(t.groups)
    near(shares.reduce((a, b) => a + b, 0), 100, 0.05)
    const plot = reef.buildReefPlot(shares, cells)
    const counts = reef.PLOT_KINDS.map((_, k) => plot.kind.reduce((n, v) => n + (v === k), 0))
    assert.deepEqual(counts, reef.allocateCells(shares, cells * cells))
    near((counts[0] / (cells * cells)) * 100, t.groups[0].mean, 0.02)
    assert.ok(plot.height.every((h) => Number.isFinite(h) && h >= 0 && h < 1.5))
  }
  const one = reef.buildReefPlot([50, 20, 10, 10, 10], 64), two = reef.buildReefPlot([50, 20, 10, 10, 10], 64)
  assert.deepEqual(one, two)
  assert.ok(reef.buildReefPlot([0, 1, 0, 0, 0], 16).kind.every((k) => k === 1), 'no coral surveyed, none drawn')
  assert.ok(reef.buildReefPlot([1, 0, 0, 0, 0], 16).height.every(Number.isFinite), 'all coral stays finite')
  for (const cells of [7, 401, 20.5]) assert.throws(() => reef.buildReefPlot([1, 1, 1, 1, 1], cells), RangeError)
})

test('evidence record repeats the figures, and any change alters its digest', () => {
  const a = reef.buildEvidence(table, manifest, timeline, 2024), b = reef.buildEvidence(table, manifest, timeline, 2024)
  assert.equal(a.digest, b.digest)
  assert.equal(a.record.sites.length, 38)
  assert.equal(a.record.claim, 'Mean stony coral cover on the coral cap was 65.0% in 2024.')
  const sites = table.sites.map((r) => (r[0] === 'fgb-2024-01' ? [...r.slice(0, 3), 1, ...r.slice(4)] : r))
  assert.notEqual(reef.buildEvidence({ ...table, sites }, manifest, timeline, 2024).digest, a.digest)
  assert.throws(() => reef.buildEvidence(table, manifest, timeline, 2016), /No survey in 2016/)
  assert.match(reef.REEF_STATUS.fieldValidation, /^Not done/)
})

test('human records are refused, and the lane is read-only', () => {
  for (const bad of [{ species: 'Homo sapiens' }, { a: [{ patientId: '1' }] }, { NIK: '1' }, { subject: { birth_date: 'x' } }, { note: 'human biopsy' }]) assert.throws(() => reef.assertNonhumanRecord(bad), /nonhuman|human data/)
  assert.doesNotThrow(() => reef.assertNonhumanRecord({ species: 'Porites astreoides', cover: null, monikers: ['x'] }))
  assert.deepEqual(['read-summary', 'export-evidence', 'read-site-position', 'write', 'link-clinical-record'].map((a) => reef.researchAccess(a).allowed), [true, true, false, false, false])
})

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))

test('no import path joins this lane to clinical or personal health code, or stores anything', () => {
  for (const file of walk('src/domains/multispecies-research')) {
    const code = readFileSync(file, 'utf8')
    for (const [, from] of code.matchAll(/from '([^']+)'/g)) assert.doesNotMatch(from, /clinical|patient|emr|fhir|store|personal-health|health-record|wallet/i, `${file} imports ${from}`)
    assert.doesNotMatch(code, /\bfetch\(|localStorage|sessionStorage|indexedDB/, file)
    if (/[\\/](model|engine)[\\/]/.test(file)) assert.doesNotMatch(code, /Date\.now|Math\.random|new Date|from 'react'|from 'three'/, file)
  }
  const users = walk('src').filter((f) => /\.tsx?$/.test(f) && !f.includes('multispecies-research') && readFileSync(f, 'utf8').includes('multispecies-research'))
  assert.deepEqual(users, ['src/components/frontier/DiscoveryWorkbench.tsx'])
})

test('acceptance contract lists all 14 items and every file it cites exists', () => {
  const text = readFileSync('governance/RND_BACKLOG.yaml', 'utf8')
  const item = text.slice(text.indexOf('  - id: rnd.genesis_vitae_coral_reef')).split(/\n {2}- id: (?!rnd\.genesis_vitae_coral_reef)/)[0]
  const rows = [...item.matchAll(/^ {6}- \{ n: (\d+), .*status: (\w+), evidence: \[([^\]]*)\] \}$/gm)]
  assert.deepEqual(rows.map((r) => Number(r[1])), Array.from({ length: 14 }, (_, i) => i + 1))
  for (const [, n, status, files] of rows) {
    assert.ok(['built', 'partial', 'open'].includes(status), `item ${n}`)
    for (const f of files.split(',').map((x) => x.trim()).filter(Boolean)) assert.ok(existsSync(f), `item ${n} cites ${f}`)
  }
})
