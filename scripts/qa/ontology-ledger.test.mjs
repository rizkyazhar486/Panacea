// Uji gerbang ledger ontologi: fungsi murni, regresi untuk salah-pasang yang pernah ada di main, lalu repo nyata.
import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseObo, render, termsFor } from '../bangun/ambil-istilah-ontologi.mjs'
import { auditTerms, mentions, readLedger, readSources, termsOnLine, validateLedger } from './ontology-ledger.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const term = (id, name, synonyms = [], extra = {}) => ({ id, name, synonyms, ...extra })
const source = { sourceId: 'x', repository: 'https://github.com/x/x', path: 'x.obo', license: 'CC-BY-4.0', commit: 'a'.repeat(40), sha256: 'b'.repeat(64) }
const ledgerOf = (terms, accepted = []) => ({ schemaVersion: 1, sources: { CL: source, GO: source, UBERON: source }, accepted, terms })
const audit = (text, terms, accepted) => auditTerms({ sources: [{ path: 'src/a.ts', text }], ledger: ledgerOf(terms, accepted) }).violations.map((v) => v.rule)

test('id terbaca tunggal, tersingkat, dan dengan label; bentuk yang bukan id diabaikan', () => {
  assert.deepEqual(termsOnLine("ontologyId: 'CL:0000653'"), [{ id: 'CL:0000653', label: null }])
  assert.deepEqual(termsOnLine("'CL:0000100/0000188'").map((t) => t.id), ['CL:0000100', 'CL:0000188'])
  assert.deepEqual(termsOnLine('CL:0000653 (Podocyte) · CL:1000850 (Macula Densa Cell)'), [{ id: 'CL:0000653', label: 'Podocyte' }, { id: 'CL:1000850', label: 'Macula Densa Cell' }])
  assert.deepEqual(termsOnLine('GO:12345 CL:00006531 FMA:7203 HP:0000001'), [])
  assert.deepEqual(termsOnLine(undefined), [])
})

test('mentions: nama atau sinonim utuh lolos, sebagian kata tidak', () => {
  const proximal = term('CL:0002306', 'epithelial cell of proximal tubule')
  assert.equal(mentions(proximal, 'Proximal tubule epithelial cell'), true)
  assert.equal(mentions(proximal, 'distal tubule epithelial cell'), false)
  assert.equal(mentions(term('CL:0000746', 'cardiac muscle cell', ['cardiomyocyte']), 'Ventricular Cardiomyocyte'), true)
  assert.equal(mentions(term('CL:0000000', 'cell'), 'a tissue'), false)
  assert.equal(mentions(term('CL:0000000', 'cell'), ''), false)
})

// Setiap pasangan ini pernah ada di main: bentuk id sah, arti resminya hal lain.
const PAST_MISTAKES = [
  ["label: 'Slit diaphragm', ontologyId: 'GO:0032301', definition: 'Junction spanning adjacent podocyte filtration slits'", term('GO:0032301', 'MutSalpha complex')],
  ["label: 'Glomerular filtration barrier', ontologyId: 'UBERON:0005740'", term('UBERON:0005740', 'tunica intima of artery')],
  ["label: 'Alpha motor neuron', ontologyId: 'CL:0000095', definition: 'Large lower motor neuron'", term('CL:0000095', 'neuron associated cell')],
  ["label: 'Anterior chamber', ontology: 'UBERON:0001774'", term('UBERON:0001774', 'skeletal muscle of trunk')],
  ["label: 'Posterior chamber', term: 'posterior chamber of eye', ontology: 'UBERON:0001802'", term('UBERON:0001802', 'posterior segment of eyeball')],
  ["chipLabel: 'External abdominal oblique', uberonId: 'UBERON:0001116'", term('UBERON:0001116', 'quadrate lobe of liver')],
  ['CL:0000653 (Kidney podocyte) · CL:1000692 (Macula Densa)', term('CL:1000692', 'kidney interstitial fibroblast')],
]
for (const [text, wrong] of PAST_MISTAKES) {
  test(`salah-pasang lama tertangkap: ${wrong.id} "${wrong.name}"`, () => {
    const found = auditTerms({ sources: [{ path: 'src/a.ts', text }], ledger: ledgerOf([wrong]) }).violations.filter((v) => v.id === wrong.id)
    assert.deepEqual(found.map((v) => v.rule), ['istilah-tidak-cocok'])
  })
}

test('istilah ditarik, tak terdaftar, dan yatim ditolak; penggantinya disebut', () => {
  const nerve = term('UBERON:0002003', 'obsolete peripheral nerve', [], { obsolete: true, replacedBy: 'UBERON:0001021' })
  const { violations } = auditTerms({ sources: [{ path: 'src/a.ts', text: "label: 'Peripheral nerve', id: 'UBERON:0002003'" }], ledger: ledgerOf([nerve]) })
  assert.deepEqual(violations.map((v) => v.rule), ['istilah-ditarik'])
  assert.match(violations[0].message, /UBERON:0001021/)
  assert.deepEqual(audit("'GO:0000001'", []), ['istilah-tidak-terdaftar'])
  assert.deepEqual(audit('nothing here', [term('GO:0000001', 'thing')]), ['istilah-yatim'])
})

test('satu label salah gagal walaupun id yang sama disebut benar di tempat lain dalam berkas itu', () => {
  const heart = term('UBERON:0000948', 'heart')
  assert.deepEqual(audit('UBERON:0000948 (Heart)\nUBERON:0000948 (Kidney)', [heart]), ['istilah-tidak-cocok'])
  assert.deepEqual(audit('UBERON:0000948 (Heart)\nUBERON:0000948 (Heart wall)', [heart]), [])
})

test('pengecualian meloloskan pemakaiannya, dan yang basi ditolak', () => {
  const heart = term('UBERON:0000948', 'heart')
  const row = { id: heart.id, path: 'src/a.ts', usedFor: 'ACS case', match: 'exact', reason: 'chosen by case' }
  assert.deepEqual(audit("ACS ? 'UBERON:0000948' : ''", [heart], [row]), [])
  assert.deepEqual(audit("heart 'UBERON:0000948'", [heart], [row]), ['pengecualian-basi'])
})

test('validateLedger: sumber tak terkunci, urutan, dan pengecualian tanpa alasan ditolak', () => {
  const rules = (ledger) => validateLedger(ledger).map((v) => v.rule)
  const heart = term('UBERON:0000948', 'heart')
  assert.deepEqual(rules(ledgerOf([heart])), [])
  assert.deepEqual(rules({ ...ledgerOf([heart]), sources: { CL: source, GO: source, UBERON: { ...source, commit: 'main' } } }), ['sumber-tidak-terkunci'])
  assert.deepEqual(rules(ledgerOf([heart, heart])), ['istilah-urutan'])
  assert.deepEqual(rules(ledgerOf([heart], [{ id: heart.id, path: 'a', usedFor: 'x', match: 'exact' }])), ['pengecualian-tidak-lengkap'])
  assert.deepEqual(rules({}), ['ledger-skema'])
})

const OBO = `format-version: 1.2

[Term]
id: CL:0000001
name: first cell
synonym: "one \\"quoted\\"" EXACT []
synonym: "wider" BROAD []

[Term]
id: CL:0000002
name: obsolete second cell
is_obsolete: true
replaced_by: CL:0000001

[Term]
id: GO:0000001
name: imported

[Typedef]
id: part_of
name: part of
`
test('generator: sinonim EXACT saja, status ditarik, awalan lain dilewati, id tak dikenal menghentikan', () => {
  const terms = parseObo(OBO, 'CL')
  assert.deepEqual([...terms.keys()], ['CL:0000001', 'CL:0000002'])
  assert.deepEqual(terms.get('CL:0000001').synonyms, ['one "quoted"'])
  assert.deepEqual(terms.get('CL:0000002'), { id: 'CL:0000002', name: 'obsolete second cell', synonyms: [], obsolete: true, replacedBy: 'CL:0000001' })
  const texts = { CL: OBO, GO: OBO, UBERON: OBO }
  assert.equal(termsFor(['CL:0000001'], texts)[0].name, 'first cell')
  assert.throws(() => termsFor(['CL:0000009'], texts), /CL:0000009/)
  const ledger = ledgerOf([terms.get('CL:0000001')])
  assert.deepEqual(JSON.parse(render(ledger)), ledger)
})

test('repo nyata: ledger sah dan setiap id UBERON, CL dan GO berarti seperti yang ditulis kode', () => {
  const ledger = readLedger(root)
  assert.deepEqual(validateLedger(ledger).map((v) => v.message), [])
  const result = auditTerms({ sources: readSources(root), ledger })
  assert.deepEqual(result.violations.map((v) => v.message), [])
  assert.ok(ledger.terms.length >= 140, `ledger shrank to ${ledger.terms.length} terms`)
})
