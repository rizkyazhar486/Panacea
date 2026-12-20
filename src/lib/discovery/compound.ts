// Pure helpers for the compound panel (RDKit MinimalLib runs in the browser;
// this file only shapes its output, so it is testable without WebAssembly).

export type CompoundProps = {
  mw: number | null // average molecular weight, g/mol
  logP: number | null // Crippen cLogP (computed, not measured)
  tpsa: number | null // topological polar surface area, Å²
  hbd: number | null // Lipinski H-bond donors
  hba: number | null // Lipinski H-bond acceptors
  rotatable: number | null
  rings: number | null
  heavyAtoms: number | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Map RDKit MinimalLib `get_descriptors()` JSON to the properties we show. Missing keys stay null. */
export function propsFromDescriptors(json: string): CompoundProps {
  let d: Record<string, unknown> = {}
  try { d = JSON.parse(json) as Record<string, unknown> } catch { d = {} }
  return {
    mw: num(d.amw),
    logP: num(d.CrippenClogP),
    tpsa: num(d.tpsa),
    hbd: num(d.lipinskiHBD ?? d.NumHBD),
    hba: num(d.lipinskiHBA ?? d.NumHBA),
    rotatable: num(d.NumRotatableBonds),
    rings: num(d.NumRings),
    heavyAtoms: num(d.NumHeavyAtoms),
  }
}

export type RuleOfFive = { violations: number; checked: number; failed: string[] }

/** Lipinski rule of five (Lipinski et al., Adv Drug Deliv Rev 1997): MW ≤ 500, cLogP ≤ 5, HBD ≤ 5, HBA ≤ 10. Unknown values are not counted. */
export function ruleOfFive(p: CompoundProps): RuleOfFive {
  const rules: [string, number | null, number][] = [
    ['molecular weight > 500', p.mw, 500],
    ['cLogP > 5', p.logP, 5],
    ['H-bond donors > 5', p.hbd, 5],
    ['H-bond acceptors > 10', p.hba, 10],
  ]
  const failed: string[] = []
  let checked = 0
  for (const [label, v, max] of rules) {
    if (v === null) continue
    checked++
    if (v > max) failed.push(label)
  }
  return { violations: failed.length, checked, failed }
}

/** Reject input that cannot be a single SMILES string before it reaches RDKit. */
export function checkSmiles(raw: string): { ok: true; smiles: string } | { ok: false; reason: string } {
  const s = (raw ?? '').trim()
  if (!s) return { ok: false, reason: 'Paste a SMILES string, for example CC(=O)Oc1ccccc1C(=O)O (aspirin).' }
  if (s.length > 500) return { ok: false, reason: 'SMILES longer than 500 characters is not analysed here.' }
  if (/\s/.test(s)) return { ok: false, reason: 'A SMILES string has no spaces. Paste one molecule at a time.' }
  if (!/^[A-Za-z0-9@+\-[\]()=#$/\\%.*:~>]+$/.test(s)) return { ok: false, reason: 'That contains characters SMILES does not use.' }
  return { ok: true, smiles: s }
}
