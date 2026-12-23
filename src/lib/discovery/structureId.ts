// Turn what a user types into a structure request Mol* can load:
// an RCSB PDB entry ("4HHB", or the extended "pdb_00004hhb" form) or an
// AlphaFold DB prediction looked up by UniProt accession ("P04637").
// Pure function: no network, no DOM, so it can be tested without a browser.
//
// UniProt accession pattern (UniProt "accession numbers" help page):
//   [OPQ][0-9][A-Z0-9]{3}[0-9] | [A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}
// A 4-character PDB ID is a digit 1-9 followed by three letters or digits.

export type StructureRequest =
  | { kind: 'pdb'; id: string; sourceUrl: string; licence: string }
  | { kind: 'alphafold'; accession: string; sourceUrl: string; licence: string }

export type StructureIdResult = { ok: true; request: StructureRequest } | { ok: false; reason: string }

const PDB_CLASSIC = /^[1-9][A-Z0-9]{3}$/
const PDB_EXTENDED = /^PDB_0000([1-9][A-Z0-9]{3})$/
const UNIPROT = /^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})$/
const ALPHAFOLD_ENTRY = /^AF-([A-Z0-9]+)-F1(?:-MODEL_V\d+)?$/

export const PDB_LICENCE = 'RCSB PDB data: CC0 1.0 (wwPDB policy)'
export const ALPHAFOLD_LICENCE = 'AlphaFold DB prediction: CC BY 4.0 (EMBL-EBI / Google DeepMind); cite Jumper et al. 2021 and Varadi et al. 2024'

export function parseStructureId(raw: string): StructureIdResult {
  const text = (raw ?? '').trim().toUpperCase()
  if (!text) return { ok: false, reason: 'Type a PDB ID (for example 4HHB) or a UniProt accession (for example P04637).' }
  if (text.length > 40) return { ok: false, reason: 'That is too long to be a PDB ID or a UniProt accession.' }

  const extended = PDB_EXTENDED.exec(text)
  const pdb = extended ? extended[1] : PDB_CLASSIC.test(text) ? text : null
  if (pdb) {
    return {
      ok: true,
      request: { kind: 'pdb', id: pdb, sourceUrl: `https://www.rcsb.org/structure/${pdb}`, licence: PDB_LICENCE },
    }
  }

  const af = ALPHAFOLD_ENTRY.exec(text)
  const accession = af ? af[1] : text
  if (UNIPROT.test(accession)) {
    return {
      ok: true,
      request: {
        kind: 'alphafold',
        accession,
        sourceUrl: `https://alphafold.ebi.ac.uk/entry/${accession}`,
        licence: ALPHAFOLD_LICENCE,
      },
    }
  }

  return {
    ok: false,
    reason: `"${raw.trim()}" is neither a PDB ID (4 characters, starting with a digit) nor a UniProt accession. Gene names such as TP53 are not accepted here; use the accession (TP53 is P04637).`,
  }
}
