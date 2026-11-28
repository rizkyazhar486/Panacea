import { NORMAL, simulate, type SimInput, type SimOutput } from '../../../lib/bodySim.ts'

export type LifeOrganizationLevelId =
  | 'quantum'
  | 'atom'
  | 'molecule'
  | 'organelle'
  | 'cell'
  | 'tissue'
  | 'organ'
  | 'organ-system'
  | 'organism'
  | 'population'
  | 'ecosystem'
  | 'biosphere'

export interface LifeSpecimenOption {
  id: string
  label: string
  subtitle: string
  glbPath?: string
}

export interface LifeOrganizationLevelSpec {
  rank: number
  id: LifeOrganizationLevelId
  label: string
  indonesianLabel: string
  scaleLabel: string
  metersOrder: number
  summary: string
  upwardCoupling: string
  downwardCoupling: string
  specimens: readonly LifeSpecimenOption[]
}

export interface LifeContinuumControls {
  heartRate: number
  respRate: number
  fio2Pct: number
  hemoglobin: number
  pm25UgM3: number
  altitudeM: number
  ambientTempC: number
  r0Transmission: number
  vaccinationPct: number
  globalDeltaTempC: number
}

export const DEFAULT_LIFE_CONTROLS: LifeContinuumControls = {
  heartRate: 72,
  respRate: 14,
  fio2Pct: 21,
  hemoglobin: 15,
  pm25UgM3: 12,
  altitudeM: 0,
  ambientTempC: 22,
  r0Transmission: 1.6,
  vaccinationPct: 68,
  globalDeltaTempC: 1.2,
}

export interface LifeContinuumSnapshot {
  simInput: SimInput
  simOutput: SimOutput
  inspiredPo2MmHg: number
  atpProductionIndex: number
  rbcOxygenation01: number
  neuralFiringHz: number
  sarcomereContractionHz: number
  epithelialCiliaHz: number
  effectiveRe: number
  populationFractions: { susceptible: number; exposed: number; infectious: number; recovered: number }
  ecosystemStress01: number
  biosphereHeatStress01: number
  levelMetrics: Record<LifeOrganizationLevelId, { headline: string; detail: string; status: 'optimal' | 'stressed' | 'critical' }>
}

export const LIFE_ORGANIZATION_LEVELS: readonly LifeOrganizationLevelSpec[] = [
  {
    rank: 1,
    id: 'quantum',
    label: 'Quantum',
    indonesianLabel: 'Subatomik & Kuantum',
    scaleLabel: '10⁻¹² m',
    metersOrder: -12,
    summary: 'Exact hydrogenic |ψₙ,ₗ,ₘ(r,θ,φ)|² electron probability density governing covalent bonds & heme Fe²⁺ O₂ coordination.',
    upwardCoupling: 'Orbital geometry determines atomic bonding angles & redox electron transfer.',
    downwardCoupling: 'Cellular PO₂ & thermal energy govern axial ligand binding occupancy on Fe²⁺ 3dz².',
    specimens: [
      { id: '3dz2', label: '3dz² (Heme Fe²⁺)', subtitle: 'Axial O₂ binding orbital in hemoglobin & cytochromes' },
      { id: '2pz', label: '2pz (π Bond)', subtitle: 'Conjugated peptide & nucleotide double-bond orbital' },
      { id: '3dx2y2', label: '3dx²-y² (Porphyrin)', subtitle: 'Equatorial nitrogen coordination in heme ring' },
    ],
  },
  {
    rank: 2,
    id: 'atom',
    label: 'Atom & Element',
    indonesianLabel: 'Atom & Unsur Kimia',
    scaleLabel: '10⁻¹⁰ m',
    metersOrder: -10,
    summary: 'Core human bio-elements (C, H, O, N, P, Fe, Ca, Na, K) assembling biomolecules and action potentials.',
    upwardCoupling: 'Valence electrons form DNA, proteins, ATP, phospholipids, and electrolytes.',
    downwardCoupling: 'Quantum shell filling fixes ionic charge & electronegativity.',
    specimens: [
      { id: 'O', label: 'Oxygen (Z=8)', subtitle: 'Terminal electron acceptor in oxidative phosphorylation' },
      { id: 'C', label: 'Carbon (Z=6)', subtitle: 'Tetravalent backbone of DNA, proteins & lipids' },
      { id: 'Fe', label: 'Iron (Z=26)', subtitle: 'Reversible O₂ carrier in Hb & mitochondrial cytochromes' },
      { id: 'Ca', label: 'Calcium (Z=20)', subtitle: 'Troponin sarcomere trigger & synaptic vesicle exocytosis' },
    ],
  },
  {
    rank: 3,
    id: 'molecule',
    label: 'Molecule',
    indonesianLabel: 'Molekul Kehidupan',
    scaleLabel: '10⁻⁹ m',
    metersOrder: -9,
    summary: 'DNA double helix, folded proteins, ATP energy currency, and the fluid-mosaic phospholipid bilayer.',
    upwardCoupling: 'Macromolecules self-assemble into membranes, enzymes, chromatin, and organelles.',
    downwardCoupling: 'Atomic valence & H-bonding stabilize base pairs, helices, and amphipathic bilayers.',
    specimens: [
      { id: 'dna', label: 'DNA (PDB 1BNA)', subtitle: 'Real RCSB PDB 1BNA B-DNA crystal double helix' },
      { id: 'protein', label: 'Hemoglobin (PDB 4HHB)', subtitle: 'Real RCSB PDB 4HHB tetramer + 4 heme Fe²⁺ ligands' },
      { id: 'atp', label: 'ATP (PubChem 5957)', subtitle: 'Real NIH PubChem 3D SDF conformer (C10H16N5O13P3)' },
      { id: 'lipid-bilayer', label: 'Phospholipid Bilayer', subtitle: 'Hydrophilic heads, fatty tails & transmembrane ion channel' },
    ],
  },
  {
    rank: 4,
    id: 'organelle',
    label: 'Organelle',
    indonesianLabel: 'Organel Sel',
    scaleLabel: '10⁻⁶ m',
    metersOrder: -6,
    summary: 'Specialized intracellular machines converting O₂ into ATP (mitochondrion) and storing genetic programs (nucleus).',
    upwardCoupling: 'Organelle energetics & protein synthesis sustain every living cell.',
    downwardCoupling: 'Phospholipid membranes & respiratory-chain proteins drive cristae ATP synthase.',
    specimens: [
      { id: 'mitochondrion', label: 'Mitochondrion', subtitle: 'Cutaway cristae folds, electron transport & ATP synthase' },
      { id: 'nucleus', label: 'Cell Nucleus', subtitle: 'Nuclear envelope pores, chromatin fibers & nucleolus' },
    ],
  },
  {
    rank: 5,
    id: 'cell',
    label: 'Cell',
    indonesianLabel: 'Sel',
    scaleLabel: '10⁻⁵ m',
    metersOrder: -5,
    summary: 'Smallest living functional unit: biconcave red blood cells, firing multipolar neurons, and contracting myocytes.',
    upwardCoupling: 'Specialized cells organize with extracellular matrix into functional tissues.',
    downwardCoupling: 'Organelles, ion channels & Hb molecules power gas transport, impulses, and contraction.',
    specimens: [
      { id: 'rbc', label: 'Red Blood Cell', subtitle: 'Evans-Fung biconcave erythrocyte shifting hue with SaO₂' },
      { id: 'neuron', label: 'Multipolar Neuron', subtitle: 'Dendrites, myelinated axon & live saltatory action potential' },
      { id: 'myocyte', label: 'Muscle Cell', subtitle: 'Striated sarcomere fiber contracting at live HR frequency' },
    ],
  },
  {
    rank: 6,
    id: 'tissue',
    label: 'Tissue',
    indonesianLabel: 'Jaringan',
    scaleLabel: '10⁻³ m',
    metersOrder: -3,
    summary: 'Coordinated 3D tissue architectures: striated muscle fascicles, columnar epithelium with cilia, and neural networks.',
    upwardCoupling: 'Multiple tissues layer together to form pumping, ventilating, and filtering organs.',
    downwardCoupling: 'Cell-to-cell junctions, sarcomeres, and synapses synchronize macro-tissue output.',
    specimens: [
      { id: 'muscle-tissue', label: 'Muscle Fascicle', subtitle: 'Bundled striated muscle fibers & endomysial microvasculature' },
      { id: 'epithelium', label: 'Columnar Epithelium', subtitle: 'Basement membrane, polarized nuclei & waving apical cilia' },
      { id: 'neural-tissue', label: 'Neural Network', subtitle: '3D interconnected multipolar neurons & synaptic firing pulses' },
    ],
  },
  {
    rank: 7,
    id: 'organ',
    label: 'Organ',
    indonesianLabel: 'Organ (Z-Anatomy 3D)',
    scaleLabel: '10⁻¹ m',
    metersOrder: -1,
    summary: 'Source-backed Z-Anatomy 3D organs executing pumping, gas exchange, filtration, metabolism, and cognition.',
    upwardCoupling: 'Organs cooperate across ducts, vessels, and nerves as integrated organ systems.',
    downwardCoupling: 'Cardiac muscle, alveolar epithelium, and nephron tissues set organ-level performance.',
    specimens: [
      { id: 'heart', label: 'Heart (Jantung)', subtitle: 'Real Z-Anatomy chambered heart pulsing at live HR', glbPath: 'atlas/jantung-ruang.glb' },
      { id: 'lungs', label: 'Lungs (Paru-paru)', subtitle: 'Real Z-Anatomy lungs inflating at live RR', glbPath: 'atlas/paru.glb' },
      { id: 'kidneys', label: 'Kidneys (Ginjal)', subtitle: 'Real Z-Anatomy renal parenchyma & ureteral tract', glbPath: 'atlas/nefrologi.glb' },
      { id: 'liver', label: 'Liver (Hati)', subtitle: 'Real Z-Anatomy hepatobiliary parenchyma & gallbladder', glbPath: 'atlas/bilier.glb' },
      { id: 'brain', label: 'Brain (Otak)', subtitle: 'Real Z-Anatomy cerebral cortex, cerebellum & brainstem', glbPath: 'atlas/neurologi.glb' },
    ],
  },
  {
    rank: 8,
    id: 'organ-system',
    label: 'Organ System',
    indonesianLabel: 'Sistem Organ (Z-Anatomy 3D)',
    scaleLabel: '1 m',
    metersOrder: 0,
    summary: 'Complete Z-Anatomy 3D physiological systems integrating distributed organs into coherent whole-body loops.',
    upwardCoupling: 'All 11 organ systems converge into one living human organism.',
    downwardCoupling: 'Each organ contributes specialized pressure, flow, absorption, or neural control.',
    specimens: [
      { id: 'digestive', label: 'Digestive System', subtitle: 'Stomach, liver & intestinal tract', glbPath: 'atlas/gastro.glb' },
      { id: 'nervous', label: 'Nervous System', subtitle: 'Brain, spinal cord & peripheral nerve plexuses', glbPath: 'anatomy/nervous.glb' },
      { id: 'reproductive', label: 'Reproductive System', subtitle: 'Pelvic reproductive anatomy', glbPath: 'atlas/obgin.glb' },
      { id: 'cardiovascular', label: 'Cardiovascular', subtitle: 'Heart, aorta, arterial & venous network', glbPath: 'anatomy/cardiovascular.glb' },
      { id: 'respiratory', label: 'Respiratory', subtitle: 'Airways, bronchi & pulmonary parenchyma', glbPath: 'atlas/respirasi.glb' },
      { id: 'muscular', label: 'Muscular', subtitle: 'Whole-body skeletal musculature', glbPath: 'anatomy/muscular.glb' },
    ],
  },
  {
    rank: 9,
    id: 'organism',
    label: 'Organism / Twin',
    indonesianLabel: 'Organisme Manusia',
    scaleLabel: '1.7 m',
    metersOrder: 0.23,
    summary: 'Integrated living human digital twin uniting structure, live hemodynamics, gas exchange, and biomechanical load.',
    upwardCoupling: 'Individuals interact within families, communities, and epidemiological cohorts.',
    downwardCoupling: 'Systemic homeostasis links heart, lungs, kidneys, vessels, and metabolism.',
    specimens: [
      { id: 'whole-human', label: 'Whole-Body Z-Anatomy', subtitle: 'Layered human frame + live hemodynamic rings', glbPath: 'anatomy/visceral.glb' },
      { id: 'skeletal-twin', label: 'Skeletal & CAD Frame', subtitle: 'Biomechanical skeletal load bearing axis', glbPath: 'anatomy/skeletal.glb' },
    ],
  },
  {
    rank: 10,
    id: 'population',
    label: 'Population',
    indonesianLabel: 'Populasi & Epidemiologi',
    scaleLabel: '10² m',
    metersOrder: 2,
    summary: '3D spatial human cohort modeling SEIR pathogen transmission, herd immunity, and shared environmental risk.',
    upwardCoupling: 'Human populations reshape urban/natural ecosystems and pathogen reservoirs.',
    downwardCoupling: 'Population exposure & immunity determine individual infection probability.',
    specimens: [
      { id: 'seir-cohort', label: '100-Person SEIR Field', subtitle: 'Live Susceptible / Exposed / Infectious / Recovered cohort' },
    ],
  },
  {
    rank: 11,
    id: 'ecosystem',
    label: 'Ecosystem',
    indonesianLabel: 'Ekosistem & Lingkungan',
    scaleLabel: '10⁴ m',
    metersOrder: 4,
    summary: '3D human-forest-water-urban exposome diorama coupling PM2.5 air quality, altitude & thermal microclimate straight into the body.',
    upwardCoupling: 'Regional ecosystems aggregate into planetary atmospheric and carbon cycles.',
    downwardCoupling: 'PM2.5 aerosols, ambient heat & altitude directly perturb alveolar shunt, SVR & HR.',
    specimens: [
      { id: 'exposome-basin', label: 'Urban–Forest Exposome', subtitle: 'Live PM2.5 haze, water basin, green canopy & thermal load' },
    ],
  },
  {
    rank: 12,
    id: 'biosphere',
    label: 'Biosphere',
    indonesianLabel: 'Biosfer Global',
    scaleLabel: '10⁷ m',
    metersOrder: 7,
    summary: 'Planetary health Earth system linking global warming ΔT, atmosphere, biomes & One-Health determinants to every human cell.',
    upwardCoupling: 'Closed planetary biosphere sustaining all terrestrial and marine life.',
    downwardCoupling: 'Global ΔT & atmospheric composition amplify regional heatwaves, air quality & vector ranges.',
    specimens: [
      { id: 'earth-biosphere', label: 'Planetary Health Globe', subtitle: 'Atmosphere, biomes & live thermal anomaly bands' },
    ],
  },
]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))

export function solveLifeContinuum(controls: LifeContinuumControls): LifeContinuumSnapshot {
  const altitudeM = clamp(controls.altitudeM, 0, 5500)
  const pm25 = clamp(controls.pm25UgM3, 0, 300)
  const tempC = clamp(controls.ambientTempC, 0, 45)
  const globalDelta = clamp(controls.globalDeltaTempC, 0, 4.5)
  const effectiveTempC = tempC + Math.max(0, globalDelta - 1.2) * 1.4

  const patm = 760 * Math.exp(-altitudeM / 8400)
  const altRatio = Math.max(0.35, (patm - 47) / (760 - 47))
  const effectiveFio2 = clamp((clamp(controls.fio2Pct, 15, 100) / 100) * altRatio, 0.09, 1)
  const pmShunt = clamp(0.03 + Math.max(0, pm25 - 15) * 0.0005, 0.02, 0.22)
  const pmDead = clamp(0.3 + Math.max(0, pm25 - 15) * 0.0006, 0.25, 0.55)
  const heatSvr = effectiveTempC > 28 ? Math.max(0.7, 1 - (effectiveTempC - 28) * 0.015) : effectiveTempC < 14 ? Math.min(1.3, 1 + (14 - effectiveTempC) * 0.015) : 1
  const heatHr = effectiveTempC > 28 ? (effectiveTempC - 28) * 1.2 : 0

  const simInput: SimInput = {
    ...NORMAL,
    heartRate: Math.round(clamp(controls.heartRate + heatHr, 35, 195)),
    respRate: Math.round(clamp(controls.respRate + (altitudeM > 1800 ? (altitudeM - 1800) / 700 : 0), 6, 44)),
    fio2: Number(effectiveFio2.toFixed(3)),
    hemoglobin: clamp(controls.hemoglobin, 5, 20),
    svr: Number(heatSvr.toFixed(3)),
    shuntFraction: Number(pmShunt.toFixed(3)),
    deadSpaceFraction: Number(pmDead.toFixed(3)),
  }

  const simOutput = simulate(simInput)
  const inspiredPo2MmHg = Math.round((clamp(controls.fio2Pct, 15, 100) / 100) * Math.max(180, patm - 47))
  const atpProductionIndex = Number(clamp(simOutput.do2 / 950, 0.25, 1.8).toFixed(2))
  const rbcOxygenation01 = clamp((simOutput.sao2 - 60) / 40, 0, 1)
  const neuralFiringHz = Number(clamp(12 + (simInput.heartRate - 60) * 0.25 + (1 - rbcOxygenation01) * 18, 6, 65).toFixed(1))
  const sarcomereContractionHz = Number((simInput.heartRate / 60).toFixed(2))
  const epithelialCiliaHz = Number(clamp(14 - pm25 * 0.032, 3, 15).toFixed(1))

  const r0 = clamp(controls.r0Transmission, 0.4, 6.0)
  const vax = clamp(controls.vaccinationPct, 0, 95) / 100
  const effectiveRe = Number((r0 * (1 - vax * 0.88)).toFixed(2))
  const infectious = effectiveRe <= 1 ? clamp(0.02 * effectiveRe, 0.01, 0.03) : clamp((1 - 1 / effectiveRe) * 0.32, 0.03, 0.34)
  const exposed = clamp(infectious * 0.55, 0.01, 0.2)
  const recovered = clamp(vax * 0.85 + infectious * 0.4, 0.05, 0.92)
  const susceptible = Math.max(0.02, 1 - Math.min(0.98, infectious + exposed + recovered))
  const norm = susceptible + exposed + infectious + recovered

  const ecosystemStress01 = clamp((pm25 / 220) * 0.55 + (Math.max(0, effectiveTempC - 24) / 20) * 0.45, 0, 1)
  const biosphereHeatStress01 = clamp((globalDelta - 0.8) / 3.2, 0, 1)

  const oxyStatus = simOutput.sao2 >= 94 ? 'optimal' : simOutput.sao2 >= 88 ? 'stressed' : 'critical'
  const hemoStatus = simOutput.map >= 70 && simOutput.map <= 110 ? 'optimal' : simOutput.map >= 60 ? 'stressed' : 'critical'

  return {
    simInput,
    simOutput,
    inspiredPo2MmHg,
    atpProductionIndex,
    rbcOxygenation01,
    neuralFiringHz,
    sarcomereContractionHz,
    epithelialCiliaHz,
    effectiveRe,
    populationFractions: {
      susceptible: susceptible / norm,
      exposed: exposed / norm,
      infectious: infectious / norm,
      recovered: recovered / norm,
    },
    ecosystemStress01,
    biosphereHeatStress01,
    levelMetrics: {
      quantum: { headline: `PIO₂ ${inspiredPo2MmHg} mmHg · 3dz² Fe²⁺`, detail: `Axial O₂ spin-pairing occupancy ${(rbcOxygenation01 * 100).toFixed(0)}%`, status: oxyStatus },
      atom: { headline: `O₂ / Fe²⁺ / Ca²⁺ Balance`, detail: `Hb ${simInput.hemoglobin.toFixed(1)} g/dL · pH ${simOutput.ph.toFixed(2)}`, status: oxyStatus },
      molecule: { headline: `ATP Flux ${atpProductionIndex.toFixed(2)}× · HbO₂ ${simOutput.sao2.toFixed(0)}%`, detail: `Lactate ${simOutput.lactate.toFixed(1)} mmol/L · PaCO₂ ${simOutput.paco2.toFixed(0)} mmHg`, status: oxyStatus },
      organelle: { headline: `Cristae OxPhos ${Math.round(atpProductionIndex * 100)}%`, detail: `Mitochondrial O₂ delivery ${Math.round(simOutput.do2)} mL/min`, status: oxyStatus },
      cell: { headline: `RBC SaO₂ ${simOutput.sao2.toFixed(0)}% · Neuron ${neuralFiringHz} Hz`, detail: `Myocyte cycle ${sarcomereContractionHz} Hz (${simInput.heartRate} bpm)`, status: oxyStatus },
      tissue: { headline: `Cilia ${epithelialCiliaHz} Hz · Muscle ${simInput.heartRate} bpm`, detail: `Airway PM2.5 shunt ${(simInput.shuntFraction * 100).toFixed(1)}%`, status: pm25 > 120 ? 'critical' : pm25 > 45 ? 'stressed' : 'optimal' },
      organ: { headline: `CO ${simOutput.cardiacOutput.toFixed(1)} L/m · GFR ${Math.round(simOutput.gfr)} mL/m`, detail: `PaO₂ ${Math.round(simOutput.pao2)} mmHg · SV ${Math.round(simOutput.strokeVolume)} mL`, status: hemoStatus },
      'organ-system': { headline: `BP ${Math.round(simOutput.systolic)}/${Math.round(simOutput.diastolic)} · RR ${simInput.respRate}/m`, detail: `MAP ${Math.round(simOutput.map)} mmHg · Urine ${Math.round(simOutput.urineOutput)} mL/h`, status: hemoStatus },
      organism: { headline: `Whole-Body Digital Twin`, detail: `DO₂ ${Math.round(simOutput.do2)} mL/m · Temp env ${effectiveTempC.toFixed(1)} °C`, status: hemoStatus === 'optimal' && oxyStatus === 'optimal' ? 'optimal' : 'stressed' },
      population: { headline: `Re ${effectiveRe} · Vax ${Math.round(vax * 100)}%`, detail: `Active infectious cohort ${Math.round((infectious / norm) * 100)}%`, status: effectiveRe > 1.5 ? 'critical' : effectiveRe > 1 ? 'stressed' : 'optimal' },
      ecosystem: { headline: `PM2.5 ${Math.round(pm25)} µg/m³ · Alt ${Math.round(altitudeM)} m`, detail: `Exposome load ${Math.round(ecosystemStress01 * 100)}% · Env ${effectiveTempC.toFixed(1)} °C`, status: ecosystemStress01 > 0.65 ? 'critical' : ecosystemStress01 > 0.3 ? 'stressed' : 'optimal' },
      biosphere: { headline: `Global ΔT +${globalDelta.toFixed(1)} °C`, detail: `Thermal anomaly amplifies regional heat by +${(Math.max(0, globalDelta - 1.2) * 1.4).toFixed(1)} °C`, status: globalDelta > 2.4 ? 'critical' : globalDelta > 1.5 ? 'stressed' : 'optimal' },
    },
  }
}
