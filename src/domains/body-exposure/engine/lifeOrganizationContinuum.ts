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
  assetPath?: string
  tintHex?: number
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

export interface LifeEducationalScenario {
  id: string
  label: string
  summary: string
  controls: Partial<LifeContinuumControls>
}

export interface LifeEducationQuiz {
  levelId: LifeOrganizationLevelId
  question: string
  choices: readonly string[]
  correctIndex: number
  explanation: string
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

export const LIFE_EDUCATIONAL_SCENARIOS: readonly LifeEducationalScenario[] = [
  { id: 'rest', label: 'Resting Homeostasis', summary: 'Sea-level baseline balance across all 12 scales.', controls: { ...DEFAULT_LIFE_CONTROLS } },
  { id: 'altitude', label: 'High Altitude 4500 m', summary: 'Low barometric PIO₂ triggers hyperventilation & reduced HbO₂ saturation.', controls: { altitudeM: 4500, heartRate: 96, respRate: 24, pm25UgM3: 5, ambientTempC: 6 } },
  { id: 'pm25-haze', label: 'Urban PM2.5 Haze', summary: 'PM2.5 220 µg/m³ slows mucociliary beat frequency & increases alveolar shunt.', controls: { pm25UgM3: 220, ambientTempC: 34, respRate: 20, heartRate: 88, altitudeM: 0 } },
  { id: 'exercise', label: 'Endurance Run', summary: 'High metabolic demand drives HR 162 bpm, RR 32/min & surging mitochondrial ATP flux.', controls: { heartRate: 162, respRate: 32, fio2Pct: 21, pm25UgM3: 15, ambientTempC: 26 } },
  { id: 'heat-pandemic', label: 'Heatwave + Outbreak', summary: 'Global +3.0 °C heat load combined with high R₀ 4.2 & low vaccination 25%.', controls: { globalDeltaTempC: 3.0, ambientTempC: 39, r0Transmission: 4.2, vaccinationPct: 25, heartRate: 102 } },
]

export const LIFE_EDUCATION_QUIZZES: readonly LifeEducationQuiz[] = [
  { levelId: 'quantum', question: 'Which heme Fe²⁺ d-orbital directly coordinates axial O₂ binding in hemoglobin?', choices: ['1s spherical core', '3dz² axial orbital', '2px isolated orbital'], correctIndex: 1, explanation: 'Fe²⁺ 3dz² aligns along the axial axis perpendicular to the porphyrin plane to reversibly bind O₂.' },
  { levelId: 'atom', question: 'Which divalent ion directly binds troponin C to trigger sarcomere contraction?', choices: ['Calcium (Ca²⁺)', 'Nitrogen (N)', 'Carbon (C)'], correctIndex: 0, explanation: 'Ca²⁺ released from the sarcoplasmic reticulum binds troponin C, exposing actin binding sites for myosin.' },
  { levelId: 'molecule', question: 'What happens to mitochondrial ATP flux when inspired O₂ delivery drops sharply?', choices: ['ATP flux rises indefinitely', 'Oxidative phosphorylation slows & lactate rises', 'DNA stops having phosphates'], correctIndex: 1, explanation: 'O₂ is the terminal electron acceptor in Complex IV; hypoxia stalls OxPhos and shifts pyruvate to lactate.' },
  { levelId: 'organelle', question: 'Which organelle folds inner cristae membranes to maximize proton-gradient ATP synthesis?', choices: ['Lysosome', 'Mitochondrion', 'Golgi apparatus'], correctIndex: 1, explanation: 'Mitochondrial cristae expand surface area for Complexes I–IV and F₀F₁ ATP synthase rotors.' },
  { levelId: 'cell', question: 'Why does the erythrocyte have a biconcave disc shape without a nucleus?', choices: ['Maximizes surface-area-to-volume ratio & deformability', 'Generates electrical action potentials', 'Secretes digestive mucus'], correctIndex: 0, explanation: 'The Evans-Fung biconcave shape optimizes O₂ diffusion distance and allows squeezing through 4 µm capillaries.' },
  { levelId: 'tissue', question: 'How does severe PM2.5 air pollution directly impair respiratory columnar epithelium?', choices: ['Accelerates mucociliary clearance', 'Slows apical cilia beat frequency & raises shunt', 'Converts epithelium to bone osteons'], correctIndex: 1, explanation: 'Fine particulate injury reduces ciliary beat frequency and damages alveolar-capillary gas exchange.' },
  { levelId: 'organ', question: 'How is Cardiac Output (CO) determined at the organ level of the heart?', choices: ['Heart Rate × Stroke Volume', 'Respiratory Rate ÷ GFR', 'Altitude × Temperature'], correctIndex: 0, explanation: 'CO = HR × SV (~72 bpm × 70 mL ≈ 5.0 L/min at rest), scaling directly with metabolic demand.' },
  { levelId: 'organ-system', question: 'Which two organ systems cooperate tightly to regulate arterial acid-base pH?', choices: ['Respiratory (PaCO₂) & Urinary/Renal (HCO₃⁻)', 'Skeletal & Integumentary only', 'Reproductive & Auditory'], correctIndex: 0, explanation: 'Lungs rapidly adjust PaCO₂ via alveolar ventilation while kidneys regulate HCO₃⁻ reabsorption and H⁺ excretion.' },
  { levelId: 'organism', question: 'Why must pediatric and older-adult digital twins use age-specific anatomical cohorts?', choices: ['Body proportions, lung compliance & organ reserves evolve across the lifespan', 'Only skin color changes with age', 'All organs stay identical from fetus to age 80'], correctIndex: 0, explanation: 'Neonates, children, adults, pregnant patients, and older adults differ markedly in airway caliber, compliance, and GFR.' },
  { levelId: 'population', question: 'In an SEIR cohort, what condition drives an epidemic outbreak downward (Re < 1)?', choices: ['Increasing R₀ above 4', 'Vaccination/immunity reducing effective reproduction Re below 1.0', 'Removing all recovered individuals'], correctIndex: 1, explanation: 'When herd immunity pushes effective Re = R₀(1 − p_immune) below 1, each case infects fewer than one person.' },
  { levelId: 'ecosystem', question: 'How does ambient heat stress (38–42 °C) couple downward from ecosystem into human hemodynamics?', choices: ['Cutaneous vasodilation lowers SVR and reflexly elevates heart rate', 'Raises systemic vascular resistance to infinity', 'Stops all sweating'], correctIndex: 0, explanation: 'Thermoregulatory skin vasodilation reduces SVR, prompting baroreceptor-mediated tachycardia to defend MAP.' },
  { levelId: 'biosphere', question: 'How does planetary warming (+ΔT °C) cascade down into cellular physiology?', choices: ['Amplifies regional heatwaves, ozone/PM2.5 load & vector ranges affecting cardiopulmonary strain', 'Has zero physical interaction with regional temperature', 'Directly doubles barometric O₂ at sea level'], correctIndex: 0, explanation: 'Global thermal anomalies intensify regional heat & air-quality stress, raising cardiovascular and renal workload.' },
]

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
      { id: '1s', label: '1s (Hydrogen Core)', subtitle: 'Ground-state spherical orbital powering H-bonds & water polarity' },
      { id: '3dxz', label: '3dxz (Cytochrome d-π)', subtitle: 'Back-bonding electron transfer orbital in mitochondrial Complex IV' },
    ],
  },
  {
    rank: 2,
    id: 'atom',
    label: 'Atom & Element',
    indonesianLabel: 'Atom & Unsur Kimia',
    scaleLabel: '10⁻¹⁰ m',
    metersOrder: -10,
    summary: 'Core human bio-elements (C, H, O, N, P, Fe, Ca, K) assembling biomolecules and action potentials.',
    upwardCoupling: 'Valence electrons form DNA, proteins, ATP, phospholipids, and electrolytes.',
    downwardCoupling: 'Quantum shell filling fixes ionic charge & electronegativity.',
    specimens: [
      { id: 'O', label: 'Oxygen (Z=8)', subtitle: 'Terminal electron acceptor in oxidative phosphorylation (2, 6)' },
      { id: 'C', label: 'Carbon (Z=6)', subtitle: 'Tetravalent organic backbone of DNA, proteins & lipids (2, 4)' },
      { id: 'N', label: 'Nitrogen (Z=7)', subtitle: 'Amine & nucleobase core in amino acids & DNA/RNA (2, 5)' },
      { id: 'H', label: 'Hydrogen (Z=1)', subtitle: 'Proton gradient (pH) & hydrogen-bond donor across water & DNA (1)' },
      { id: 'P', label: 'Phosphorus (Z=15)', subtitle: 'High-energy ATP phosphoanhydride & DNA sugar-phosphate backbone (2, 8, 5)' },
      { id: 'Fe', label: 'Iron (Z=26)', subtitle: 'Reversible O₂ carrier in Hb & mitochondrial cytochromes (2, 8, 14, 2)' },
      { id: 'Ca', label: 'Calcium (Z=20)', subtitle: 'Troponin sarcomere trigger, bone mineral & synaptic exocytosis (2, 8, 8, 2)' },
      { id: 'K', label: 'Potassium (Z=19)', subtitle: 'Intracellular resting membrane potential (−70 mV) electrolyte (2, 8, 8, 1)' },
    ],
  },
  {
    rank: 3,
    id: 'molecule',
    label: 'Molecule',
    indonesianLabel: 'Molekul Kehidupan',
    scaleLabel: '10⁻⁹ m',
    metersOrder: -9,
    summary: 'Real RCSB PDB macromolecules (DNA, tRNA, Nucleosome, Hemoglobin, Insulin), NIH PubChem 3D metabolites, and fluid-mosaic bilayers.',
    upwardCoupling: 'Macromolecules self-assemble into membranes, enzymes, chromatin, and organelles.',
    downwardCoupling: 'Atomic valence & H-bonding stabilize base pairs, helices, and amphipathic bilayers.',
    specimens: [
      { id: 'dna', label: 'DNA (PDB 1BNA)', subtitle: 'Real RCSB PDB 1bna B-DNA double helix with Watson-Crick base slabs', assetPath: 'struktur/1bna.pdb' },
      { id: 'trna', label: 'tRNA (PDB 1EHZ)', subtitle: 'Real RCSB PDB 1ehz L-shaped transfer RNA translating codons to amino acids', assetPath: 'struktur/1ehz.pdb' },
      { id: 'nucleosome', label: 'Chromatin (PDB 1KX5)', subtitle: 'Real RCSB PDB 1kx5 DNA wrapped around core histone octamer', assetPath: 'struktur/1kx5.pdb' },
      { id: 'protein', label: 'Hemoglobin (PDB 4HHB)', subtitle: 'Real RCSB PDB 4hhb α₂β₂ tetramer + 4 heme Fe²⁺ ligands', assetPath: 'struktur/4hhb.pdb' },
      { id: 'insulin', label: 'Insulin (PDB 4INS)', subtitle: 'Real RCSB PDB 4ins pancreatic hormone regulating cellular glucose uptake', assetPath: 'struktur/4ins.pdb' },
      { id: 'scn5a', label: 'SCN5A / Nav1.5 (AlphaFold Q14524)', subtitle: 'Predicted AlphaFold DB v6 cardiac Na⁺ channel (CC BY 4.0 · mean pLDDT 67.25)', assetPath: 'struktur/scn5a.pdb' },
      { id: 'cftr', label: 'CFTR (AlphaFold P13569)', subtitle: 'Predicted AlphaFold DB v6 airway Cl⁻ channel (CC BY 4.0 · mean pLDDT 75.62)', assetPath: 'struktur/cftr.pdb' },
      { id: 'apoe', label: 'APOE (AlphaFold P02649)', subtitle: 'Predicted AlphaFold DB v6 CNS/lipid apolipoprotein E (CC BY 4.0 · mean pLDDT 75.5)', assetPath: 'struktur/apoe.pdb' },
      { id: 'htt', label: 'Huntingtin (PDB 6EZ8)', subtitle: 'Real wwPDB cryo-EM 4.0 Å human HTT-HAP40 complex (CC0 1.0)', assetPath: 'struktur/htt.pdb' },
      { id: 'brca1', label: 'BRCA1 (AlphaFold P38398)', subtitle: 'Predicted AlphaFold DB v6 tumor suppressor (CC BY 4.0 · low mean pLDDT 41.59)', assetPath: 'struktur/brca1.pdb' },
      { id: 'atp', label: 'ATP (PubChem 5957)', subtitle: 'Real NIH PubChem 3D SDF conformer (C₁₀H₁₆N₅O₁₃P₃)', assetPath: 'molecules/atp.sdf' },
      { id: 'glucose', label: 'Glucose (PubChem 5793)', subtitle: 'Real NIH PubChem 3D SDF primary cellular glycolysis substrate (C₆H₁₂O₆)', assetPath: 'molecules/glucose.sdf' },
      { id: 'dopamine', label: 'Dopamine (PubChem 681)', subtitle: 'Real NIH PubChem 3D SDF catecholamine neurotransmitter (C₈H₁₁NO₂)', assetPath: 'molecules/dopamine.sdf' },
      { id: 'lipid-bilayer', label: 'Phospholipid Bilayer', subtitle: '3D hydrophilic heads, fatty tails & transmembrane ion channel' },
    ],
  },
  {
    rank: 4,
    id: 'organelle',
    label: 'Organelle',
    indonesianLabel: 'Organel Sel',
    scaleLabel: '10⁻⁶ m',
    metersOrder: -6,
    summary: 'Complete eukaryotic organelle machinery: ATP bioenergetics, nuclear genome storage, protein translation, sorting & digestion.',
    upwardCoupling: 'Organelle energetics, synthesis & quality control sustain every living cell.',
    downwardCoupling: 'Phospholipid membranes & enzyme complexes drive cristae ATP synthase, ribosomes & vesicles.',
    specimens: [
      { id: 'mitochondrion', label: 'Mitochondrion', subtitle: 'Cutaway cristae folds, electron transport & spinning ATP synthase' },
      { id: 'nucleus', label: 'Cell Nucleus', subtitle: 'Nuclear envelope, chromatin fibers & ribosomal nucleolus' },
      { id: 'rough-er', label: 'Rough ER & Ribosomes', subtitle: 'Stacked membrane cisternae studded with translating 80S ribosomes' },
      { id: 'golgi', label: 'Golgi Apparatus', subtitle: 'Cis-to-trans curved saccules sorting & budding secretory vesicles' },
      { id: 'lysosome', label: 'Lysosome', subtitle: 'Cutaway acidic (pH 4.8) hydrolytic vesicle recycling cellular waste' },
    ],
  },
  {
    rank: 5,
    id: 'cell',
    label: 'Cell',
    indonesianLabel: 'Sel',
    scaleLabel: '10⁻⁵ m',
    metersOrder: -5,
    summary: 'Specialized human cells across hematology, neuroscience, cardiology, immunology, and hepatology.',
    upwardCoupling: 'Specialized cells organize with extracellular matrix into functional tissues.',
    downwardCoupling: 'Organelles, ion channels & Hb molecules power gas transport, impulses, contraction & immunity.',
    specimens: [
      { id: 'rbc', label: 'Red Blood Cell', subtitle: 'Evans-Fung biconcave erythrocyte shifting hue with live SaO₂' },
      { id: 'neuron', label: 'Multipolar Neuron', subtitle: 'Dendrites, myelinated axon & live saltatory action potential' },
      { id: 'myocyte', label: 'Muscle Cell', subtitle: 'Striated sarcomere fiber contracting at live HR frequency' },
      { id: 'macrophage', label: 'Immune Macrophage', subtitle: 'Innate phagocyte extending animated pseudopodia toward pathogens' },
      { id: 'hepatocyte', label: 'Hepatocyte (Liver)', subtitle: 'Polyhedral metabolic cell with dual nuclei & bile canaliculi' },
    ],
  },
  {
    rank: 6,
    id: 'tissue',
    label: 'Tissue',
    indonesianLabel: 'Jaringan (4 Tipe Histologi)',
    scaleLabel: '10⁻³ m',
    metersOrder: -3,
    summary: 'All 4 fundamental human histology tissues in real 3D PBR: Muscular, Epithelial, Nervous, Connective (Bone Osteon) & Microvascular Bed.',
    upwardCoupling: 'Multiple tissues layer together to form pumping, ventilating, and filtering organs.',
    downwardCoupling: 'Cell-to-cell junctions, osteocytes, sarcomeres, and synapses synchronize macro-tissue output.',
    specimens: [
      { id: 'muscle-tissue', label: 'Muscle Fascicle', subtitle: 'Muscular tissue — bundled striated muscle fibers & endomysium' },
      { id: 'epithelium', label: 'Columnar Epithelium', subtitle: 'Epithelial tissue — basement membrane, polarized nuclei & waving cilia' },
      { id: 'neural-tissue', label: 'Neural Network', subtitle: 'Nervous tissue — 3D interconnected multipolar neurons & firing pulses' },
      { id: 'bone-osteon', label: 'Bone Osteon (Haversian)', subtitle: 'Connective/Skeletal tissue — concentric calcified lamellae & central vessel' },
      { id: 'capillary-bed', label: 'Capillary Microvessel', subtitle: 'Endothelial capillary wall with live flowing 3D biconcave RBCs' },
    ],
  },
  {
    rank: 7,
    id: 'organ',
    label: 'Organ',
    indonesianLabel: 'Organ (Z-Anatomy 3D)',
    scaleLabel: '10⁻¹ m',
    metersOrder: -1,
    summary: '10 source-backed Z-Anatomy 3D human organs covering cardiopulmonary, renal, hepatobiliary, neuro, sensory, endocrine & musculoskeletal medicine.',
    upwardCoupling: 'Organs cooperate across ducts, vessels, and nerves as integrated organ systems.',
    downwardCoupling: 'Cardiac muscle, alveolar epithelium, and nephron tissues set organ-level performance.',
    specimens: [
      { id: 'heart', label: 'Heart (Jantung)', subtitle: 'Real Z-Anatomy chambered heart pulsing at live HR', glbPath: 'atlas/jantung-ruang.glb', tintHex: 0xb91c1c },
      { id: 'lungs', label: 'Lungs (Paru-paru)', subtitle: 'Real Z-Anatomy lungs inflating at live RR', glbPath: 'atlas/paru.glb', tintHex: 0xd9777d },
      { id: 'kidneys', label: 'Kidneys (Ginjal)', subtitle: 'Real Z-Anatomy renal parenchyma & ureteral tract', glbPath: 'atlas/nefrologi.glb', tintHex: 0x8f2d38 },
      { id: 'liver', label: 'Liver (Hati)', subtitle: 'Real Z-Anatomy hepatobiliary parenchyma & gallbladder', glbPath: 'atlas/bilier.glb', tintHex: 0x7c2d12 },
      { id: 'brain', label: 'Brain (Otak)', subtitle: 'Real Z-Anatomy cerebral cortex, cerebellum & brainstem', glbPath: 'atlas/neurologi.glb', tintHex: 0xe3b8aa },
      { id: 'eye', label: 'Eye (Mata)', subtitle: 'Real Z-Anatomy globe, optic nerve & extraocular muscles', glbPath: 'atlas/mata.glb' },
      { id: 'ear', label: 'Ear (Telinga)', subtitle: 'Real Z-Anatomy auditory canal, ossicles & semicircular cochlea', glbPath: 'atlas/telinga.glb' },
      { id: 'thyroid', label: 'Thyroid (Tiroid)', subtitle: 'Real Z-Anatomy endocrine butterfly gland & tracheal cartilage', glbPath: 'atlas/tiroid.glb', tintHex: 0xc25967 },
      { id: 'skin', label: 'Skin (Kulit)', subtitle: 'Real Z-Anatomy integumentary epidermis, dermis & sensory barrier', glbPath: 'atlas/kulit.glb' },
      { id: 'knee', label: 'Knee Joint (Lutut)', subtitle: 'Real Z-Anatomy femur-tibia articulation, meniscus & cruciate ligaments', glbPath: 'atlas/lutut.glb' },
    ],
  },
  {
    rank: 8,
    id: 'organ-system',
    label: 'Organ System',
    indonesianLabel: 'Sistem Organ (Lengkap)',
    scaleLabel: '1 m',
    metersOrder: 0,
    summary: 'All 10 major Z-Anatomy 3D human organ systems integrating distributed organs into coherent whole-body loops.',
    upwardCoupling: 'All organ systems converge into one living human organism.',
    downwardCoupling: 'Each organ contributes specialized pressure, flow, absorption, immunity, or neural control.',
    specimens: [
      { id: 'cardiovascular', label: 'Cardiovascular', subtitle: 'Heart, aorta, arterial & venous network', glbPath: 'anatomy/cardiovascular.glb' },
      { id: 'respiratory', label: 'Respiratory', subtitle: 'Airways, bronchi & pulmonary parenchyma', glbPath: 'atlas/respirasi.glb' },
      { id: 'nervous', label: 'Nervous', subtitle: 'Brain, spinal cord & peripheral nerve plexuses', glbPath: 'anatomy/nervous.glb' },
      { id: 'muscular', label: 'Muscular', subtitle: 'Whole-body skeletal musculature', glbPath: 'anatomy/muscular.glb' },
      { id: 'skeletal', label: 'Skeletal', subtitle: '206-bone axial & appendicular load-bearing skeleton', glbPath: 'anatomy/skeletal.glb' },
      { id: 'digestive', label: 'Digestive', subtitle: 'Stomach, hepatobiliary & intestinal tract', glbPath: 'atlas/gastro.glb' },
      { id: 'endocrine', label: 'Endocrine', subtitle: 'Pituitary, thyroid, adrenal & pancreatic hormone network', glbPath: 'atlas/endokrin.glb' },
      { id: 'urinary', label: 'Urinary & Renal', subtitle: 'Kidneys, ureters, bladder & acid-base clearance', glbPath: 'atlas/urogenital.glb' },
      { id: 'immune', label: 'Immune & Lymphoid', subtitle: 'Thymus, spleen, lymph nodes & thoracic lymphatic vessels', glbPath: 'anatomy/lymphoid.glb' },
      { id: 'reproductive', label: 'Reproductive', subtitle: 'Pelvic reproductive anatomy', glbPath: 'atlas/obgin.glb' },
    ],
  },
  {
    rank: 9,
    id: 'organism',
    label: 'Organism / Twin',
    indonesianLabel: 'Organisme & Demografi Usia',
    scaleLabel: '1.7 m',
    metersOrder: 0.23,
    summary: 'Full human lifespan demographic 3D cohorts: adult male/female, pregnancy/fetus, infant, 5-year child, and older adult digital twins.',
    upwardCoupling: 'Individuals across every age group form families, communities, and epidemiological cohorts.',
    downwardCoupling: 'Systemic homeostasis links heart, lungs, kidneys, vessels, and metabolism across lifespan anatomy.',
    specimens: [
      { id: 'whole-human', label: 'Whole-Body Visceral', subtitle: 'Layered adult Z-Anatomy frame + live hemodynamic rings', glbPath: 'anatomy/visceral.glb' },
      { id: 'adult-male', label: 'Adult Male', subtitle: 'Reference adult male 3D external body twin', glbPath: 'bodyexposure/adult_male.surface.LOD2.glb' },
      { id: 'adult-female', label: 'Adult Female', subtitle: 'Reference adult female 3D external body twin', glbPath: 'bodyexposure/adult_female.surface.LOD2.glb' },
      { id: 'pregnancy-fetus', label: 'Pregnancy & Fetus', subtitle: 'Obstetric maternal-fetal 3D anatomy', glbPath: 'atlas/obstetri.glb' },
      { id: 'infant', label: 'Infant (Bayi)', subtitle: 'Pediatric infant 3D anatomical proportions', glbPath: 'bodyexposure/pediatric_infant_male.surface.LOD2.glb' },
      { id: 'child-5y', label: 'Child 5y (Anak)', subtitle: 'Pediatric 5-year-old female 3D cohort', glbPath: 'bodyexposure/pediatric_child_5y_female.surface.LOD2.glb' },
      { id: 'older-adult', label: 'Older Adult (Lansia)', subtitle: 'Geriatric older-adult skeletal & posture cohort', glbPath: 'bodyexposure/tsd_s0196_older_adult_female.skeletal.LOD2.glb' },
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
      { id: 'earth-biosphere', label: 'Planetary Health Globe', subtitle: 'Fractal continent coastlines, bathymetry, cloud deck & live thermal anomaly' },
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
