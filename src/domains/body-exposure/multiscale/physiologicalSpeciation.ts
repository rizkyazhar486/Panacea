/**
 * Physiological pH 7.4 aqueous microspecies & Henderson-Hasselbalch speciation reference
 * for all 25 NIH/NCBI PubChem computed 3D vacuum SDF conformers shipped in public/molecules/.
 *
 * Scientific honesty:
 * - Shipped PubChem SDF files are neutral low-energy MMFF94 vacuum conformers (except
 *   permanently charged quaternary ammonium / pyridinium records where applicable).
 * - Dominant physiological charge & fraction at pH 7.4 (T = 37 C / 310.15 K nominal reference)
 *   are calculated directly from standard textbook/literature pKa values via Henderson-Hasselbalch.
 * - This module provides biochemical reference context ONLY — never patient blood-gas or pH data.
 */

export interface MoleculeSpeciation {
  readonly id: string
  readonly pubchemCid: number
  readonly sdfNetCharge: number
  readonly physiologicalPh: 7.4
  readonly dominantSpeciesLabel: string
  readonly dominantFormulaPh74: string
  readonly dominantChargePh74: number
  /** Acid dissociation constants (pKa) governing the major ionizable group(s) near pH 7.4. */
  readonly pKaValues: readonly { readonly group: string; readonly pKa: number; readonly kind: 'acid' | 'base' }[]
  readonly matchesSdfCharge: boolean
  readonly note: string
}

/** Exact Henderson-Hasselbalch single-site ionized fraction at the specified pH. */
export function hendersonHasselbalchFraction(pH: number, pKa: number, kind: 'acid' | 'base'): number {
  const ratio = Math.pow(10, pH - pKa)
  // acid (HA <=> H+ + A-): deprotonated fraction A- = ratio / (1 + ratio)
  // base (BH+ <=> H+ + B): protonated fraction BH+ = 1 / (1 + ratio)
  return kind === 'acid' ? ratio / (1 + ratio) : 1 / (1 + ratio)
}

/** Exact coupled macroscopic polyprotic dominant charge fraction (α_k) at the specified physiological pH. */
export function dominantFractionPercent(spec: MoleculeSpeciation): number {
  if (spec.pKaValues.length === 0) return 100
  const pKaSorted = spec.pKaValues.map((s) => s.pKa).sort((a, b) => a - b)
  const terms = [1]
  for (let i = 0; i < pKaSorted.length; i += 1) {
    terms.push(terms[i]! * Math.pow(10, spec.physiologicalPh - pKaSorted[i]!))
  }
  const total = terms.reduce((sum, t) => sum + t, 0)
  return Math.round((Math.max(...terms) / total) * 1000) / 10
}

export const PHYSIOLOGICAL_SPECIATION: Readonly<Record<string, MoleculeSpeciation>> = {
  glucose: {
    id: 'glucose', pubchemCid: 5793, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'β/α-D-glucopyranose (neutral)', dominantFormulaPh74: 'C₆H₁₂O₆', dominantChargePh74: 0,
    pKaValues: [{ group: 'anomeric -OH', pKa: 12.28, kind: 'acid' }], matchesSdfCharge: true,
    note: 'Neutral across physiological pH (anomeric pKa ≈ 12.3).',
  },
  oxygen: {
    id: 'oxygen', pubchemCid: 977, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Dioxygen (neutral, dissolved O₂)', dominantFormulaPh74: 'O₂', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Non-ionizable diatomic gas (triplet ground state ³Σg⁻).',
  },
  co2: {
    id: 'co2', pubchemCid: 280, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'HCO₃⁻ (blood equilibrium, pKa₁,eff ≈ 6.1) / CO₂(aq)', dominantFormulaPh74: 'HCO₃⁻ (95.2%) ⇌ CO₂(aq) (4.8%)', dominantChargePh74: -1,
    pKaValues: [{ group: 'CO₂(aq) + H₂O ⇌ H⁺ + HCO₃⁻ (pKa₁,eff)', pKa: 6.1, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 280 is neutral molecular CO₂ (q=0); in blood at pH 7.4 (pKa₁,eff ≈ 6.1), ~95.2% of dissolved inorganic carbon equilibrates as HCO₃⁻ (q=−1) via carbonic anhydrase.',
  },
  cortisol: {
    id: 'cortisol', pubchemCid: 5754, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Cortisol (neutral steroid)', dominantFormulaPh74: 'C₂₁H₃₀O₅', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Non-ionizable corticosteroid at pH 7.4.',
  },
  estradiol: {
    id: 'estradiol', pubchemCid: 5757, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: '17β-Estradiol (neutral)', dominantFormulaPh74: 'C₁₈H₂₄O₂', dominantChargePh74: 0,
    pKaValues: [{ group: 'phenolic C3-OH', pKa: 10.71, kind: 'acid' }], matchesSdfCharge: true,
    note: 'Phenolic OH remains >99.9% protonated (neutral) at pH 7.4.',
  },
  melatonin: {
    id: 'melatonin', pubchemCid: 896, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Melatonin (neutral indoleamine)', dominantFormulaPh74: 'C₁₃H₁₆N₂O₂', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'N-acetylated amide is non-basic at pH 7.4.',
  },
  cholesterol: {
    id: 'cholesterol', pubchemCid: 5997, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Cholesterol (neutral sterol)', dominantFormulaPh74: 'C₂₇H₄₆O', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Hydrophobic membrane sterol; non-ionizable at pH 7.4.',
  },
  'retinal-11-cis': {
    id: 'retinal-11-cis', pubchemCid: 5280490, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: '11-cis-Retinal (free neutral aldehyde)', dominantFormulaPh74: 'C₂₀H₂₈O', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Free aldehyde is neutral; inside dark-state opsin it forms a protonated Lys296 Schiff base (+1).',
  },
  retinal: {
    id: 'retinal', pubchemCid: 638015, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'all-trans-Retinal (free neutral aldehyde)', dominantFormulaPh74: 'C₂₀H₂₈O', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Photoproduct released from Meta II rhodopsin as neutral aldehyde.',
  },
  cholecalciferol: {
    id: 'cholecalciferol', pubchemCid: 5280795, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Cholecalciferol / Vitamin D₃ (neutral)', dominantFormulaPh74: 'C₂₇H₄₄O', dominantChargePh74: 0,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Lipophilic secosteroid; neutral at pH 7.4.',
  },
  acetylcholine: {
    id: 'acetylcholine', pubchemCid: 187, sdfNetCharge: 1, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Acetylcholine⁺ (quaternary ammonium)', dominantFormulaPh74: 'C₇H₁₆NO₂⁺', dominantChargePh74: 1,
    pKaValues: [], matchesSdfCharge: true,
    note: 'Permanent +1 quaternary trimethylammonium charge across all physiological pH.',
  },
  atp: {
    id: 'atp', pubchemCid: 5957, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'ATP⁴⁻ / Mg·ATP²⁻ equilibrium', dominantFormulaPh74: 'C₁₀H₁₂N₅O₁₃P₃⁴⁻ (Mg·ATP²⁻ in cytosol)', dominantChargePh74: -4,
    pKaValues: [{ group: 'γ-phosphate', pKa: 6.51, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF is neutral acid H₄ATP (charge 0); at pH 7.4 >88% is ATP⁴⁻ and cytosol chelates it mainly as Mg·ATP²⁻.',
  },
  adp: {
    id: 'adp', pubchemCid: 6022, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'ADP³⁻ / Mg·ADP⁻ equilibrium', dominantFormulaPh74: 'C₁₀H₁₂N₅O₁₀P₂³⁻ (Mg·ADP⁻ in cytosol)', dominantChargePh74: -3,
    pKaValues: [{ group: 'β-phosphate', pKa: 6.4, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF is neutral acid H₃ADP; at pH 7.4 ~91% is ADP³⁻ (largely complexed with Mg²⁺ in vivo).',
  },
  pyruvate: {
    id: 'pyruvate', pubchemCid: 107735, sdfNetCharge: -1, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Pyruvate⁻ (carboxylate anion)', dominantFormulaPh74: 'C₃H₃O₃⁻', dominantChargePh74: -1,
    pKaValues: [{ group: 'carboxyl -COOH', pKa: 2.5, kind: 'acid' }], matchesSdfCharge: true,
    note: 'Deprotonated carboxylate (>99.9% at pH 7.4); CID 107735 represents pyruvate anion.',
  },
  lactate: {
    id: 'lactate', pubchemCid: 107689, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'L-Lactate⁻ (carboxylate anion)', dominantFormulaPh74: 'C₃H₅O₃⁻', dominantChargePh74: -1,
    pKaValues: [{ group: 'carboxyl -COOH', pKa: 3.86, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 107689 is neutral L-lactic acid; at pH 7.4 >99.9% exists as L-lactate⁻.',
  },
  citrate: {
    id: 'citrate', pubchemCid: 311, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Citrate³⁻ (tricarboxylate anion)', dominantFormulaPh74: 'C₆H₅O₇³⁻', dominantChargePh74: -3,
    pKaValues: [{ group: 'carboxyl pKa₁', pKa: 3.13, kind: 'acid' }, { group: 'carboxyl pKa₂', pKa: 4.76, kind: 'acid' }, { group: 'carboxyl pKa₃', pKa: 6.4, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 311 is neutral citric acid; at pH 7.4 ~91% is fully ionized citrate³⁻ (remainder Hcitrate²⁻).',
  },
  'nad-plus': {
    id: 'nad-plus', pubchemCid: 5893, sdfNetCharge: 1, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'NAD⁺ (pyridinium +1, pyrophosphate −2)', dominantFormulaPh74: 'C₂₁H₂₆N₇O₁₄P₂⁻', dominantChargePh74: -1,
    pKaValues: [{ group: 'pyrophosphate', pKa: 1.8, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Formal net charge at pH 7.4 is −1 (nicotinamide +1 plus two ionized phosphates −2); biochemical shorthand writes NAD⁺.',
  },
  nadh: {
    id: 'nadh', pubchemCid: 439153, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'NADH (pyrophosphate dianion −2)', dominantFormulaPh74: 'C₂₁H₂₇N₇O₁₄P₂²⁻', dominantChargePh74: -2,
    pKaValues: [{ group: 'pyrophosphate', pKa: 1.8, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 439153 is neutral acid; at pH 7.4 both pyrophosphate groups are deprotonated (net −2).',
  },
  dopamine: {
    id: 'dopamine', pubchemCid: 681, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Dopamine⁺ (protonated catecholamine)', dominantFormulaPh74: 'C₈H₁₂NO₂⁺', dominantChargePh74: 1,
    pKaValues: [{ group: 'primary amine -NH₂', pKa: 10.6, kind: 'base' }, { group: 'catechol -OH', pKa: 8.9, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 681 is neutral free base; at pH 7.4 the primary amine is protonated (+1).',
  },
  serotonin: {
    id: 'serotonin', pubchemCid: 5202, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Serotonin⁺ (protonated indoleamine)', dominantFormulaPh74: 'C₁₀H₁₃N₂O⁺', dominantChargePh74: 1,
    pKaValues: [{ group: 'primary amine -NH₂', pKa: 9.97, kind: 'base' }, { group: '5-OH indole', pKa: 10.73, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 5202 is neutral free base; at pH 7.4 >99% is the protonated ammonium cation (+1).',
  },
  epinephrine: {
    id: 'epinephrine', pubchemCid: 5816, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Epinephrine⁺ (protonated secondary amine)', dominantFormulaPh74: 'C₉H₁₄NO₃⁺', dominantChargePh74: 1,
    pKaValues: [{ group: 'secondary amine -NH-', pKa: 9.9, kind: 'base' }, { group: 'catechol -OH', pKa: 8.6, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 5816 is neutral free base; at pH 7.4 predominantly protonated (+1).',
  },
  norepinephrine: {
    id: 'norepinephrine', pubchemCid: 439260, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Norepinephrine⁺ (protonated primary amine)', dominantFormulaPh74: 'C₈H₁₂NO₃⁺', dominantChargePh74: 1,
    pKaValues: [{ group: 'primary amine -NH₂', pKa: 9.7, kind: 'base' }, { group: 'catechol -OH', pKa: 8.6, kind: 'acid' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 439260 is neutral free base; at pH 7.4 predominantly protonated (+1).',
  },
  gaba: {
    id: 'gaba', pubchemCid: 119, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'GABA zwitterion (⁺H₃N–(CH₂)₃–COO⁻)', dominantFormulaPh74: 'C₄H₉NO₂ (±)', dominantChargePh74: 0,
    pKaValues: [{ group: 'carboxyl -COOH', pKa: 4.03, kind: 'acid' }, { group: 'amine -NH₂', pKa: 10.56, kind: 'base' }], matchesSdfCharge: true,
    note: 'Net charge 0 at pH 7.4, but exists >99.9% as the dipolar zwitterion (not the uncharged vacuum tautomer).',
  },
  glutamate: {
    id: 'glutamate', pubchemCid: 33032, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'L-Glutamate⁻ (monoanion)', dominantFormulaPh74: 'C₅H₈NO₄⁻', dominantChargePh74: -1,
    pKaValues: [{ group: 'α-carboxyl', pKa: 2.19, kind: 'acid' }, { group: 'γ-carboxyl', pKa: 4.25, kind: 'acid' }, { group: 'α-amine', pKa: 9.67, kind: 'base' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 33032 is neutral L-glutamic acid; at pH 7.4 >99% is monoanionic L-glutamate⁻ (+1 amine, −2 carboxylates).',
  },
  histamine: {
    id: 'histamine', pubchemCid: 774, sdfNetCharge: 0, physiologicalPh: 7.4,
    dominantSpeciesLabel: 'Histamine⁺ (aliphatic NH₃⁺ monocation)', dominantFormulaPh74: 'C₅H₁₀N₃⁺', dominantChargePh74: 1,
    pKaValues: [{ group: 'aliphatic amine', pKa: 9.75, kind: 'base' }, { group: 'imidazole ring', pKa: 6.04, kind: 'base' }], matchesSdfCharge: false,
    note: 'Shipped SDF CID 774 is neutral free base; at pH 7.4 ~95% is the aliphatic monocation (+1), ~4% dication (+2).',
  },
}
