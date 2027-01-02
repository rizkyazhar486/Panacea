/**
 * GENESIS FEASIBILITAS ABSOLUTE — System-specific representations for:
 *   - Modality D: sequence-driven nucleic-acid / transcription-factor metadata (paired with wwPDB CC0 1.0 JSONs)
 *   - Modality E: parameterized atomic & ionic contexts (backed by public/scale/elements.json, PubChem PD)
 *   - Modality F: computational biophysical & quantum-mechanical models using SI 2019 exact constants
 *
 * Scientific boundaries:
 *   - Never labels classical Nernst or Gibbs thermodynamics as quantum simulation (`modelClass` stays explicit).
 *   - Never represents reference data as patient-specific measured values or clinical decisions.
 *   - Proposed under `v2-feasibilitas-proposed`; legacy `v1-mesh-only` counts remain reported separately.
 */
import type { BodySystemId } from '../data/bodySystems.ts'

/** Exact 2019 SI physical constants (NIST CODATA). */
export const SI_CONSTANTS = {
  h: 6.626_070_15e-34, // J·s (Planck constant, exact)
  c: 299_792_458, // m/s (speed of light, exact)
  e: 1.602_176_634e-19, // C (elementary charge, exact)
  N_A: 6.022_140_76e23, // mol^-1 (Avogadro constant, exact)
  R: 8.314_462_618, // J/(mol·K) (molar gas constant, R = N_A * k_B)
  F: 96_485.332_12, // C/mol (Faraday constant, F = N_A * e)
  T_BODY_K: 310.15, // 37.0 °C nominal human body temperature
} as const

export interface SequenceDnaContext {
  readonly system: BodySystemId
  readonly geneSymbol: string
  readonly proteinLabel: string
  readonly pdbId: string
  readonly assetPath: string
  readonly organism: string
  readonly biologicalRole: string
  readonly pmid: string
  readonly citationLabel: string
  readonly limitation: string
}

export interface AtomicIonSpec {
  readonly symbol: string
  readonly ionLabel: string
  readonly atomicNumber: number
  readonly formalCharge: number
  readonly context: string
}

export interface SystemAtomicContext {
  readonly system: BodySystemId
  readonly primaryIons: readonly AtomicIonSpec[]
  readonly sourceId: string
  readonly pmid: string
  readonly citationLabel: string
  readonly limitation: string
}

export type PhysicalModelClass = 'quantum-mechanical' | 'biophysical-thermodynamic'

export interface SystemPhysicalModel {
  readonly system: BodySystemId
  readonly modelClass: PhysicalModelClass
  readonly title: string
  readonly equation: string
  readonly paramLabel: string
  readonly paramUnit: string
  readonly defaultParam: number
  readonly minParam: number
  readonly maxParam: number
  readonly stepParam: number
  readonly resultLabel: string
  readonly resultUnit: string
  readonly compute: (param: number) => number
  readonly assumptions: string
  readonly limitation: string
  readonly pmid: string
  readonly citationLabel: string
}

export const SYSTEM_DNA_CONTEXTS: readonly SequenceDnaContext[] = [
  { system: 'cardiovascular', geneSymbol: 'NKX2-5', proteinLabel: 'NKX2.5 homeodomain dimer', pdbId: '3RKQ', assetPath: 'public/scale/dna-nkx25-3rkq.json', organism: 'Homo sapiens', biologicalRole: 'Cardiac morphogenesis & ANF-242 promoter binding', pmid: '22849347', citationLabel: 'Pradhan et al., Biochemistry 2012', limitation: 'Reference crystal structure of DNA-binding domain, not patient genotype.' },
  { system: 'nervous', geneSymbol: 'FOXP2', proteinLabel: 'FOXP2 forkhead domain', pdbId: '2A07', assetPath: 'public/scale/dna-foxp2-2a07.json', organism: 'Homo sapiens', biologicalRole: 'Human neural/speech development DNA-binding forkhead factor', pmid: '16407075', citationLabel: 'Stroud et al., Structure 2006', limitation: 'Human forkhead domain (chains A, B, F, G; engineered D502I mutation), not patient genotype; mouse 2QL2 retained archived.' },
  { system: 'respiratory', geneSymbol: 'NKX2-1', proteinLabel: 'NKX2-1 (TTF-1) homeodomain', pdbId: '36NB', assetPath: 'public/scale/dna-nkx21-36nb.json', organism: 'Homo sapiens', biologicalRole: 'Lung epithelial surfactant regulation (also thyroid)', pmid: '42565819', citationLabel: 'Mohandas and Nam, Acta Crystallogr F 2026', limitation: 'Reference palindromic DNA complex (3.26 Å), not patient genome.' },
  { system: 'digestive', geneSymbol: 'HNF4A', proteinLabel: 'HNF4α nuclear receptor DBD', pdbId: '3CBB', assetPath: 'public/scale/dna-hnf4a-3cbb.json', organism: 'Homo sapiens', biologicalRole: 'Hepatocyte, intestinal & pancreatic promoter regulation', pmid: '18829458', citationLabel: 'Lu et al., J Biol Chem 2008', limitation: 'Isolated DNA-binding domain crystal, not whole-gene sequence.' },
  { system: 'urinary', geneSymbol: 'WT1', proteinLabel: 'WT1 (-KTS) zinc-finger domain', pdbId: '6B0O', assetPath: 'public/scale/dna-wt1-6b0o.json', organism: 'Homo sapiens', biologicalRole: 'Nephron & podocyte lineage transcriptional regulation', pmid: '29294058', citationLabel: 'Wang et al., Nucleic Acids Res 2018', limitation: 'Reference 13-mer DNA oligo complex (1.55 Å), not patient sequence.' },
  { system: 'endocrine', geneSymbol: 'HNF1A', proteinLabel: 'HNF-1A DNA-binding domain', pdbId: '8PI8', assetPath: 'public/scale/dna-hnf1a-8pi8.json', organism: 'Homo sapiens', biologicalRole: 'Pancreatic β-cell / MODY transcriptional regulation at P2-HNF4A promoter', pmid: '38855865', citationLabel: 'Kind et al., JCI Insight 2024', limitation: 'Human DBD crystal (E. coli BL21(DE3), Gly82 tag), not patient variant; hamster PDX1 2H1K retained archived.' },
  { system: 'reproductive', geneSymbol: 'ESR1', proteinLabel: 'Estrogen receptor α DBD', pdbId: '1HCQ', assetPath: 'public/scale/dna-esr1-1hcq.json', organism: 'Homo sapiens', biologicalRole: 'Estrogen response element (ERE) palindromic DNA recognition', pmid: '8221895', citationLabel: 'Schwabe et al., Cell 1993', limitation: 'Isolated DBD on synthetic ERE duplex; excludes ligand-binding domain.' },
  { system: 'lymphatic-immune', geneSymbol: 'NFKB1', proteinLabel: 'NF-κB p50 subunit', pdbId: '1SVC', assetPath: 'public/scale/dna-nfkb-1svc.json', organism: 'Homo sapiens', biologicalRole: 'Human κB immune-signaling enhancer DNA recognition', pmid: '7830764', citationLabel: 'Müller et al., Nature 1995', limitation: 'Asymmetric-unit monomer + DNA half-site (engineered C62A; physiological homodimer by crystallographic symmetry), not individual immune repertoire.' },
  { system: 'musculoskeletal', geneSymbol: 'MEF2A', proteinLabel: 'MEF2A core homodimer', pdbId: '1EGW', assetPath: 'public/scale/dna-mef2a-1egw.json', organism: 'Homo sapiens', biologicalRole: 'Human WT myocyte enhancer factor driving skeletal-muscle transcription', pmid: '10715212', citationLabel: 'Santelli and Richmond, J Mol Biol 2000', limitation: 'Core domain homodimer crystal (1.50 Å, 0 SEQADV), not human muscle biopsy DNA; mouse MyoD 1MDY retained archived.' },
  { system: 'sensory-ent', geneSymbol: 'PAX6', proteinLabel: 'PAX6 paired domain', pdbId: '6PAX', assetPath: 'public/scale/dna-pax6-6pax.json', organism: 'Homo sapiens', biologicalRole: 'Ocular lens & sensory neuroectoderm transcriptional control', pmid: '10346815', citationLabel: 'Xu et al., Genes Dev 1999', limitation: 'Reference paired-domain crystal, not full transcript or genotype.' },
  { system: 'integumentary-surface', geneSymbol: 'TP63', proteinLabel: 'p63 DNA-binding domain', pdbId: '3QYN', assetPath: 'public/scale/dna-p63-3qyn.json', organism: 'Homo sapiens', biologicalRole: 'Epidermal stratification & epithelial maintenance', pmid: '21464285', citationLabel: 'Chen et al., Proc Natl Acad Sci U S A 2011', limitation: 'Reference 22 bp A/T-rich response element complex, not patient DNA.' },
]

export const SYSTEM_ATOMIC_CONTEXTS: readonly SystemAtomicContext[] = [
  { system: 'cardiovascular', primaryIons: [{ symbol: 'Fe', ionLabel: 'Fe²⁺ (4HHB) / Fe³⁺ (3RGK)', atomicNumber: 26, formalCharge: 2, context: 'Porphyrin centre: physiological Fe²⁺ in deoxy-haemoglobin (4HHB); crystal 3RGK is aquometmyoglobin (Fe³⁺, non-O₂-binding)' }, { symbol: 'Mg', ionLabel: 'Mg²⁺', atomicNumber: 12, formalCharge: 2, context: 'Crystallization buffer counter-ion in 3RKQ (3.15 Å from Arg142 NE; no DNA O < 4.5 Å, not DNA-coordinated)' }], sourceId: 'PubChem PUG REST + wwPDB 4HHB/3RGK/3RKQ', pmid: '30855920', citationLabel: 'Rhodes, Denault and Varacallo, StatPearls: Oxygen Transport', limitation: 'Reference atomic/ionic properties; not a measured blood or myocardial iron level.' },
  { system: 'nervous', primaryIons: [{ symbol: 'Na', ionLabel: 'Na⁺', atomicNumber: 11, formalCharge: 1, context: 'Depolarizing inward current (~145 mM out / ~12 mM in)' }, { symbol: 'K', ionLabel: 'K⁺', atomicNumber: 19, formalCharge: 1, context: 'Resting membrane potential (~4 mM out / ~140 mM in)' }], sourceId: 'PubChem PUG REST (public/scale/elements.json)', pmid: '12991237', citationLabel: 'Hodgkin and Huxley, J Physiol 1952', limitation: 'Neutral van der Waals radii in elements.json (not ionic radii) & textbook reference concentrations; not patient serum electrolytes.' },
  { system: 'respiratory', primaryIons: [{ symbol: 'O', ionLabel: 'O (O₂)', atomicNumber: 8, formalCharge: 0, context: 'Alveolar–capillary gas diffusion bound to haemoglobin haem' }, { symbol: 'Cl', ionLabel: 'Cl⁻', atomicNumber: 17, formalCharge: -1, context: 'Airway epithelial CFTR anion transport & chloride shift' }], sourceId: 'PubChem PUG REST (public/scale/elements.json)', pmid: '25063240', citationLabel: 'Petersson and Glenny, Eur Respir J 2014', limitation: 'Reference elemental properties; not patient SpO₂, PaO₂, or sweat chloride.' },
  { system: 'digestive', primaryIons: [{ symbol: 'Ca', ionLabel: 'Ca²⁺', atomicNumber: 20, formalCharge: 2, context: 'Structural cofactor stabilizing pancreatic α-amylase (1HNY)' }, { symbol: 'Cl', ionLabel: 'Cl⁻', atomicNumber: 17, formalCharge: -1, context: 'Allosteric activator in pancreatic α-amylase active cleft' }], sourceId: 'PubChem PUG REST + wwPDB 1HNY', pmid: '8528071', citationLabel: 'Brayer, Luo and Withers, Protein Sci 1995', limitation: 'Reference enzymatic ion context; not a measured patient lab value.' },
  { system: 'urinary', primaryIons: [{ symbol: 'Zn', ionLabel: 'Zn²⁺', atomicNumber: 30, formalCharge: 2, context: 'Zinc-finger structural ion in renal WT1–DNA (6B0O)' }, { symbol: 'K', ionLabel: 'K⁺', atomicNumber: 19, formalCharge: 1, context: 'Renal tubular secretion/reabsorption electrolyte homeostasis' }], sourceId: 'PubChem PUG REST + wwPDB 6B0O', pmid: '30855923', citationLabel: 'Ogobuiro and Tuma, StatPearls: Physiology, Renal', limitation: 'Reference atomic/ionic data; not measured patient urine or serum K⁺.' },
  { system: 'endocrine', primaryIons: [{ symbol: 'I', ionLabel: 'I⁻ (free) / –C–I (0, aryl)', atomicNumber: 53, formalCharge: -1, context: 'Free iodide I⁻ (formal charge −1) organified into neutral aryl C–I bonds (formal charge 0) in T₃/T₄' }, { symbol: 'Zn', ionLabel: 'Zn²⁺', atomicNumber: 30, formalCharge: 2, context: 'Hexamer coordination centre in 2Zn pig insulin (4INS, Sus scrofa asymmetric-unit dimer)' }], sourceId: 'PubChem PUG REST + wwPDB 4INS (Sus scrofa)', pmid: '41979536', citationLabel: 'Young and Arvan, FASEB J 2026', limitation: 'Reference elemental properties; not measured patient iodine or TSH.' },
  { system: 'reproductive', primaryIons: [{ symbol: 'Zn', ionLabel: 'Zn²⁺', atomicNumber: 30, formalCharge: 2, context: 'Tetrahedral Cys₄ zinc-finger ion in human ERα DBD (1HCQ)' }], sourceId: 'PubChem PUG REST + wwPDB 1HCQ', pmid: '8221895', citationLabel: 'Schwabe et al., Cell 1993', limitation: 'Reference structural ion; does not indicate patient hormone or mineral status.' },
  { system: 'lymphatic-immune', primaryIons: [{ symbol: 'S', ionLabel: 'S (–S–S–)', atomicNumber: 16, formalCharge: 0, context: 'Four stabilizing disulfide crosslinks in human lysozyme (1REX)' }, { symbol: 'Zn', ionLabel: 'Zn²⁺', atomicNumber: 30, formalCharge: 2, context: 'Structural zinc coordination in immune signalling enzymes' }], sourceId: 'PubChem PUG REST + wwPDB 1REX', pmid: '1896432', citationLabel: 'Tenovuo et al., Proc Finn Dent Soc 1991', limitation: 'Reference atomic context; not a patient micronutrient assay.' },
  { system: 'musculoskeletal', primaryIons: [{ symbol: 'Ca', ionLabel: 'Ca²⁺', atomicNumber: 20, formalCharge: 2, context: 'Bone hydroxyapatite mineral & skeletal-muscle contraction trigger' }, { symbol: 'P', ionLabel: 'PO₄³⁻ (HPO₄²⁻/H₂PO₄⁻ at pH 7.4)', atomicNumber: 15, formalCharge: -3, context: 'Hydroxyapatite lattice phosphate (P oxidation state +5; physiological pH 7.4 buffer mixture HPO₄²⁻/H₂PO₄⁻) & ATP carrier' }], sourceId: 'PubChem PUG REST (public/scale/elements.json)', pmid: '29368538', citationLabel: 'Kenkre and Bassett, Ann Clin Biochem 2018', limitation: 'Reference element properties; not patient DXA bone mineral density.' },
  { system: 'sensory-ent', primaryIons: [{ symbol: 'K', ionLabel: 'K⁺', atomicNumber: 19, formalCharge: 1, context: 'High-K⁺ cochlear endolymph driving hair-cell mechanotransduction' }, { symbol: 'Ca', ionLabel: 'Ca²⁺', atomicNumber: 20, formalCharge: 2, context: 'Photoreceptor dark-current adaptation & tip-link gating' }], sourceId: 'PubChem PUG REST (public/scale/elements.json)', pmid: '16269359', citationLabel: 'LeMasurier and Gillespie, Neuron 2005', limitation: 'Reference ionic context; not measured perilymph/endolymph or audiometry.' },
  { system: 'integumentary-surface', primaryIons: [{ symbol: 'S', ionLabel: 'S (–S–S–)', atomicNumber: 16, formalCharge: 0, context: 'Cystine disulfide crosslinks conferring epidermal keratin strength' }, { symbol: 'Zn', ionLabel: 'Zn²⁺', atomicNumber: 30, formalCharge: 2, context: 'Structural zinc ion in epidermal p63 DBD (3QYN)' }], sourceId: 'PubChem PUG REST + wwPDB 3QYN', pmid: '19043850', citationLabel: 'Proksch, Brandner and Jensen, Exp Dermatol 2008', limitation: 'Reference atomic data; not a dermatological mineral biopsy.' },
]

/** E = h·c / λ in kJ/mol. */
export function photonEnergyKjMol(wavelengthNm: number): number {
  const lambdaM = Math.max(1e-9, wavelengthNm * 1e-9)
  return (SI_CONSTANTS.h * SI_CONSTANTS.c / lambdaM) * SI_CONSTANTS.N_A / 1000
}

/** Nernst equilibrium potential E = (RT / zF) ln([out]/[in]) in mV. */
export function nernstPotentialMv(outMm: number, inMm: number, valence = 1, tempK = SI_CONSTANTS.T_BODY_K): number {
  return ((SI_CONSTANTS.R * tempK) / (valence * SI_CONSTANTS.F)) * Math.log(outMm / inMm) * 1000
}

/** Gibbs free energy ΔG = ΔG°′ + RT ln Q in kJ/mol. */
export function gibbsFreeEnergyKjMol(dG0KjMol: number, reactionQuotient: number, tempK = SI_CONSTANTS.T_BODY_K): number {
  return dG0KjMol + (SI_CONSTANTS.R * tempK * Math.log(reactionQuotient)) / 1000
}

/** Electrochemical potential Δμ = 2.303·R·T·ΔpH + z·F·Δψ in kJ/mol. */
export function protonGradientWorkKjMol(deltaPh: number, deltaPsiMv = 0, tempK = SI_CONSTANTS.T_BODY_K): number {
  return (SI_CONSTANTS.R * tempK * Math.LN10 * deltaPh + SI_CONSTANTS.F * (deltaPsiMv / 1000)) / 1000
}

/** Redox free energy ΔG°′ = −n·F·ΔE°′ in kJ/mol. */
export function redoxFreeEnergyKjMol(deltaEV: number, nElectrons = 2): number {
  return -(nElectrons * SI_CONSTANTS.F * deltaEV) / 1000
}

export const SYSTEM_PHYSICAL_MODELS: readonly SystemPhysicalModel[] = [
  {
    system: 'cardiovascular',
    modelClass: 'quantum-mechanical',
    title: 'Haemoglobin Fe²⁺ electronic absorption band (deoxy 555 nm; oxy 415/542/577 nm)',
    equation: 'E = hν = hc/λ  (molar energy = E·N_A)',
    paramLabel: 'Wavelength λ (default: deoxy-Hb Q-band 555 nm)',
    paramUnit: 'nm',
    defaultParam: 555, minParam: 400, maxParam: 600, stepParam: 5,
    resultLabel: 'Photon transition energy', resultUnit: 'kJ/mol',
    compute: (lambdaNm) => photonEnergyKjMol(lambdaNm),
    assumptions: 'Single-photon absorption energy from exact 2019 SI constants (h, c, N_A). Default 555 nm is high-spin deoxy-Hb (no O₂); oxy-Hb (Fe²⁺–O₂) peaks sit at 415 nm (Soret), 542 nm (β) and 577 nm (α).',
    limitation: 'Not a DFT/multireference spin-state simulation of Fe²⁺ heme nor a patient pulse-oximetry reading.',
    pmid: '30855920', citationLabel: 'Rhodes, Denault and Varacallo, StatPearls: Oxygen Transport',
  },
  {
    system: 'nervous',
    modelClass: 'biophysical-thermodynamic',
    title: 'Neuronal K⁺ Nernst electrochemical potential',
    equation: 'E_K = (RT / zF) ln([K⁺]_out / [K⁺]_in)  (z = +1, T = 310.15 K)',
    paramLabel: 'Extracellular [K⁺]_out ([K⁺]_in = 140 mM)',
    paramUnit: 'mM',
    defaultParam: 4.0, minParam: 2.0, maxParam: 10.0, stepParam: 0.2,
    resultLabel: 'Equilibrium potential E_K', resultUnit: 'mV',
    compute: (kOut) => nernstPotentialMv(kOut, 140, 1),
    assumptions: 'Ideal dilute activity (a ≈ c), single-ion permeability at 37 °C; classical thermodynamics (not quantum mechanics).',
    limitation: 'Excludes Na⁺/Cl⁻ permeability (GHK) and is not a patient lab potassium value.',
    pmid: '12991237', citationLabel: 'Hodgkin and Huxley, J Physiol 1952',
  },
  {
    system: 'respiratory',
    modelClass: 'biophysical-thermodynamic',
    title: 'Alveolar–capillary O₂ chemical potential driving gradient',
    equation: 'Δμ = RT ln(P_vO₂ / P_AO₂)  (P_vO₂ = 40 mmHg, T = 310.15 K)',
    paramLabel: 'Alveolar PO₂',
    paramUnit: 'mmHg',
    defaultParam: 100, minParam: 45, maxParam: 150, stepParam: 5,
    resultLabel: 'Molar driving potential Δμ', resultUnit: 'kJ/mol',
    compute: (pA) => (SI_CONSTANTS.R * SI_CONSTANTS.T_BODY_K * Math.log(40 / pA)) / 1000,
    assumptions: 'Ideal gas chemical potential difference at 37 °C (negative = spontaneous inward diffusion); classical thermodynamics.',
    limitation: 'Does not model V/Q mismatch, shunt fraction, or membrane diffusion thickness.',
    pmid: '27065169', citationLabel: 'Hsia, Hyde and Weibel, Compr Physiol 2016',
  },
  {
    system: 'digestive',
    modelClass: 'biophysical-thermodynamic',
    title: 'Gastric parietal H⁺/K⁺-ATPase proton gradient work',
    equation: 'Δμ_H⁺ = 2.303·RT·ΔpH  (cytosol pH = 7.2, T = 310.15 K)',
    paramLabel: 'Lumen pH',
    paramUnit: 'pH',
    defaultParam: 1.5, minParam: 1.0, maxParam: 5.0, stepParam: 0.1,
    resultLabel: 'Minimum molar work against gradient', resultUnit: 'kJ/mol',
    compute: (lumenPh) => protonGradientWorkKjMol(7.2 - lumenPh, 0),
    assumptions: 'Electroneutral H⁺/K⁺ exchange (Δψ term ≈ 0) at 37 °C; computes H⁺ gradient work only and omits opposing K⁺ gradient work (~5–7 kJ/mol). Classical electrochemical thermodynamics.',
    limitation: 'Excludes pump efficiency losses and mucus-bicarbonate buffering; not gastric pH telemetry.',
    pmid: '31670611', citationLabel: 'Engevik, Kaji and Goldenring, Physiol Rev 2020',
  },
  {
    system: 'urinary',
    modelClass: 'biophysical-thermodynamic',
    title: 'Renal tubular ATP hydrolysis free energy (ΔG)',
    equation: 'ΔG = ΔG°′ + RT ln Q  (ΔG°′ = −30.5 kJ/mol, T = 310.15 K)',
    paramLabel: 'Mass-action ratio log₁₀(Q) = log₁₀([ADP][Pᵢ]/[ATP])',
    paramUnit: 'dec',
    defaultParam: -3.5, minParam: -5.0, maxParam: -1.0, stepParam: 0.1,
    resultLabel: 'Free energy ΔG', resultUnit: 'kJ/mol',
    compute: (logQ) => gibbsFreeEnergyKjMol(-30.5, 10 ** logQ),
    assumptions: 'Reference biochemical ΔG°′ = −30.5 kJ/mol (298.15 K, pH 7, c° = 1 M, pMg/I unadjusted) combined with RT ln Q at 310.15 K; classical thermodynamics.',
    limitation: 'Does not measure intracellular kidney ATP or nephron transport rate in any person.',
    pmid: '28804120', citationLabel: 'Bhargava and Schnellmann, Nat Rev Nephrol 2017',
  },
  {
    system: 'endocrine',
    modelClass: 'biophysical-thermodynamic',
    title: 'Peptide hormone–receptor binding free energy (ΔG°)',
    equation: 'ΔG° = RT ln(K_d / c°)  (c° = 1 M, T = 310.15 K)',
    paramLabel: 'Dissociation constant log₁₀(K_d / M)',
    paramUnit: 'dec',
    defaultParam: -9.0, minParam: -11.0, maxParam: -5.0, stepParam: 0.2,
    resultLabel: 'Standard binding ΔG°', resultUnit: 'kJ/mol',
    compute: (logKd) => (SI_CONSTANTS.R * SI_CONSTANTS.T_BODY_K * Math.log(10 ** logKd)) / 1000,
    assumptions: 'Ideal 1:1 reversible equilibrium at 37 °C; classical binding thermodynamics.',
    limitation: 'Does not simulate insulin dosing, blood glucose, or receptor internalization.',
    pmid: '8701079', citationLabel: 'Melmed et al., Recent Prog Horm Res 1996',
  },
  {
    system: 'reproductive',
    modelClass: 'biophysical-thermodynamic',
    title: 'Mitochondrial chemiosmotic electron-transfer energetics',
    equation: 'ΔG°′ = −n·F·ΔE°′  (n = 2 e⁻)',
    paramLabel: 'Redox potential gap ΔE°′ (donor→acceptor)',
    paramUnit: 'V',
    defaultParam: 1.14, minParam: 0.1, maxParam: 1.3, stepParam: 0.02,
    resultLabel: 'Standard redox ΔG°′', resultUnit: 'kJ/mol',
    compute: (dE) => redoxFreeEnergyKjMol(dE, 2),
    assumptions: 'Two-electron transfer across respiratory chain reference midpoint potentials (NADH→½O₂ ≈ 1.14 V); classical electrochemical thermodynamics (NOT quantum tunneling simulation).',
    limitation: 'Macroscopic redox relation — not a quantum tunneling simulation of individual proteins or gametogenesis.',
    pmid: '13771349', citationLabel: 'Mitchell, Nature 1961',
  },
  {
    system: 'lymphatic-immune',
    modelClass: 'biophysical-thermodynamic',
    title: 'One-electron redox energetics (O₂/O₂•⁻ ROS context)',
    equation: 'ΔG°′ = −n·F·ΔE°′  (n = 1 e⁻; positive ΔG°′ = endergonic)',
    paramLabel: 'One-electron couple ΔE°′ (acceptor − donor)',
    paramUnit: 'V',
    defaultParam: -0.16, minParam: -0.5, maxParam: 1.35, stepParam: 0.01,
    resultLabel: 'One-electron ΔG°′', resultUnit: 'kJ/mol',
    compute: (dE) => redoxFreeEnergyKjMol(dE, 1),
    assumptions: 'Sign-preserved one-electron redox energetics: O₂/O₂•⁻ midpoint E°′ ≈ −0.16 V at 1 M O₂ (ΔG°′ = +15.44 kJ/mol, endergonic; −0.33 V at 1 atm O₂). Distinct from two-electron/couple gap ΔE°′ (e.g. HOCl/Cl⁻ at pH 7 ≈ +1.28 V). Classical electrochemical thermodynamics (NOT quantum simulation).',
    limitation: 'Does not measure macrophage ROS flux or patient inflammation.',
    pmid: '19061483', citationLabel: 'Murphy, Biochem J 2009',
  },
  {
    system: 'musculoskeletal',
    modelClass: 'biophysical-thermodynamic',
    title: 'Skeletal-muscle cross-bridge γ-ATP hydrolysis ΔG',
    equation: 'ΔG = ΔG°′ + RT ln Q  (ΔG°′ = −30.5 kJ/mol, T = 310.15 K)',
    paramLabel: 'Cellular quotient log₁₀([ADP][Pᵢ]/[ATP])',
    paramUnit: 'dec',
    defaultParam: -3.3, minParam: -5.0, maxParam: -1.0, stepParam: 0.1,
    resultLabel: 'Available hydrolysis ΔG', resultUnit: 'kJ/mol',
    compute: (logQ) => gibbsFreeEnergyKjMol(-30.5, 10 ** logQ),
    assumptions: 'Reference biochemical ΔG°′ = −30.5 kJ/mol (298.15 K, pH 7, c° = 1 M, pMg/I unadjusted) combined with RT ln Q at 310.15 K; classical thermodynamics.',
    limitation: 'Simplified scalar energy balance; not a full sarcomere force-velocity or patient fatigue model.',
    pmid: '36117698', citationLabel: 'Bolaños and Calderón, Front Physiol 2022',
  },
  {
    system: 'sensory-ent',
    modelClass: 'quantum-mechanical',
    title: 'Rhodopsin retinal photoisomerization photon energy',
    equation: 'E = hν = hc/λ  (rhodopsin peak ≈ 498 nm)',
    paramLabel: 'Incident photon wavelength λ',
    paramUnit: 'nm',
    defaultParam: 498, minParam: 380, maxParam: 700, stepParam: 2,
    resultLabel: 'Molar photon energy', resultUnit: 'kJ/mol',
    compute: (lambdaNm) => photonEnergyKjMol(lambdaNm),
    assumptions: 'Exact SI 2019 Planck–Einstein relation triggering 11-cis → all-trans retinal isomerization.',
    limitation: 'Computes incident photon energy only; not a conical-intersection wavepacket simulation or visual acuity test.',
    pmid: '25274585', citationLabel: 'Mannu, Neurosciences (Riyadh) 2014',
  },
  {
    system: 'integumentary-surface',
    modelClass: 'quantum-mechanical',
    title: 'UV-B epidermal photon energy (Vitamin D₃ photobiology)',
    equation: 'E = hν = hc/λ  (previtamin D₃ action peak ≈ 295–305 nm)',
    paramLabel: 'UV wavelength λ',
    paramUnit: 'nm',
    defaultParam: 300, minParam: 280, maxParam: 360, stepParam: 2,
    resultLabel: 'Molar photon energy', resultUnit: 'kJ/mol',
    compute: (lambdaNm) => photonEnergyKjMol(lambdaNm),
    assumptions: 'Exact SI 2019 Planck–Einstein relation for 7-dehydrocholesterol photolysis band.',
    limitation: 'Does not estimate safe UV exposure time, skin phototype, or serum 25(OH)D level.',
    pmid: '32918212', citationLabel: 'Holick, Adv Exp Med Biol 2020',
  },
]

export function systemForSpecimenId(specimenId: string): BodySystemId | null {
  const dna = SYSTEM_DNA_CONTEXTS.find((d) => specimenId === `dna-${d.geneSymbol.toLowerCase().replace(/[^a-z0-9]/g, '')}` || d.assetPath.includes(specimenId))
  if (dna) return dna.system
  const map: Record<string, BodySystemId> = {
    hemoglobin: 'cardiovascular', 'cell-ventricular-315': 'cardiovascular', 'tissue-heart': 'cardiovascular', 'organelle-heart-crop423': 'cardiovascular', 'dna-nkx25': 'cardiovascular',
    'tissue-hippocampus': 'nervous', 'organelle-human-pyramidal-mito': 'nervous', 'organelle-cortex-mito': 'nervous', 'cell-pyramidal-neuron-human': 'nervous', 'cell-neuron-h01-human': 'nervous', 'cell-choroid-plexus': 'nervous', 'dna-foxp2': 'nervous', 'dna-neurod1': 'nervous',
    ace2: 'respiratory', 'cell-at2-pneumocyte-human': 'respiratory', 'tissue-alveolar-human-hpcls': 'respiratory', 'tissue-airway': 'respiratory', 'organelle-airway-nuclei': 'respiratory', 'dna-nkx21': 'respiratory',
    'tissue-liver': 'digestive', 'cell-hepatocyte-lean-6461': 'digestive', 'cell-hepatocyte': 'digestive', 'organelle-liver-crop267': 'digestive', amylase: 'digestive', 'dna-hnf4a': 'digestive',
    'ftu-kidney-nephron': 'urinary', 'cell-podocyte-hra': 'urinary', 'tissue-kidney': 'urinary', 'organelle-kidney-cortex': 'urinary', renin: 'urinary', atp: 'urinary', 'dna-wt1': 'urinary',
    'tissue-pancreas': 'endocrine', 'cell-beta-pancreas': 'endocrine', 'organelle-beta-granules': 'endocrine', insulin: 'endocrine', 'dna-hnf1a': 'endocrine', 'dna-pdx1': 'endocrine',
    'tissue-epididymis': 'reproductive', 'organelle-epididymis-nuclei': 'reproductive', 'cell-cytotrophoblast-human': 'reproductive', 'cell-hela': 'reproductive', 'organelle-hela': 'reproductive', 'dna-esr1': 'reproductive',
    'tissue-thymus': 'lymphatic-immune', 'cell-ctl-mouse': 'lymphatic-immune', 'cell-macrophage': 'lymphatic-immune', 'organelle-macrophage-human': 'lymphatic-immune', mitochondrion: 'lymphatic-immune', lysozyme: 'lymphatic-immune', 'dna-nfkb-human': 'lymphatic-immune', 'dna-nfkb': 'lymphatic-immune',
    actin: 'musculoskeletal', myoglobin: 'musculoskeletal', 'tissue-trabecular-bone': 'musculoskeletal', 'tissue-skeletal-muscle': 'musculoskeletal', 'cell-chondrocyte-sibole': 'musculoskeletal', 'organelle-muscle-human': 'musculoskeletal', 'dna-mef2a': 'musculoskeletal', 'dna-myod': 'musculoskeletal',
    crystallin: 'sensory-ent', 'tissue-cochlea-ihc-sgn-mouse': 'sensory-ent', 'tissue-meissner': 'sensory-ent', 'cell-cochlear-ihc-mouse': 'sensory-ent', 'cell-lamellar': 'sensory-ent', 'organelle-meissner-nuclei': 'sensory-ent', 'dna-pax6': 'sensory-ent',
    'tissue-skin': 'integumentary-surface', 'cell-csc': 'integumentary-surface', 'organelle-skin-nuclei': 'integumentary-surface', 'dna-p63': 'integumentary-surface',
  }
  return map[specimenId] ?? null
}
