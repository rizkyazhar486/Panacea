import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseStructureId } from '../../src/lib/discovery/structureId.ts'

// Gate for "open any structure" (Mol*): every structure the app already ships
// must parse to the right request, and anything else must be refused with a
// reason instead of being sent to RCSB or AlphaFold DB as a guess.

type Entry = { uniprot?: string; pdbId?: string }
const manifest = JSON.parse(readFileSync(new URL('../../public/struktur/manifest.json', import.meta.url), 'utf8')) as { entries: Entry[] }

let n = 0
for (const e of manifest.entries) {
  if (e.pdbId) {
    const r = parseStructureId(e.pdbId.toLowerCase())
    assert.ok(r.ok && r.request.kind === 'pdb' && r.request.id === e.pdbId.toUpperCase(), `PDB ${e.pdbId}`)
    n++
  }
  if (e.uniprot && !e.pdbId) {
    const r = parseStructureId(` ${e.uniprot} `)
    assert.ok(r.ok && r.request.kind === 'alphafold' && r.request.accession === e.uniprot, `UniProt ${e.uniprot}`)
    n++
  }
}
assert.ok(n >= 10, `manifest should give at least 10 known IDs, got ${n}`)

// Extended PDB IDs and AlphaFold entry names resolve to the same request.
const ext = parseStructureId('pdb_00004hhb')
assert.ok(ext.ok && ext.request.kind === 'pdb' && ext.request.id === '4HHB')
const af = parseStructureId('AF-P04637-F1-model_v4')
assert.ok(af.ok && af.request.kind === 'alphafold' && af.request.accession === 'P04637')
assert.ok(af.ok && af.request.sourceUrl === 'https://alphafold.ebi.ac.uk/entry/P04637')

// Ten-character UniProt accession.
const long = parseStructureId('A0A023GPI8')
assert.ok(long.ok && long.request.kind === 'alphafold')

// Refusals: empty, gene symbols, a PDB-looking ID starting with 0, injection text, overlong input.
for (const bad of ['', '   ', 'TP53', 'BRCA1', '0ABC', '4HH', '4HHBX', '../etc/passwd', '<script>', 'x'.repeat(41)]) {
  const r = parseStructureId(bad)
  assert.equal(r.ok, false, `should refuse ${JSON.stringify(bad)}`)
  assert.ok(!r.ok && r.reason.length > 10)
}

// Every accepted request points only at the two public sources and names a licence.
for (const id of ['1CRN', 'P69905']) {
  const r = parseStructureId(id)
  assert.ok(r.ok)
  if (r.ok) {
    assert.match(r.request.sourceUrl, /^https:\/\/(www\.rcsb\.org\/structure|alphafold\.ebi\.ac\.uk\/entry)\//)
    assert.ok(r.request.licence.length > 10)
  }
}
console.log(`discovery-structure-id: ${n} shipped IDs + extended forms + 10 refusals OK`)
