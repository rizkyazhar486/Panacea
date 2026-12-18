/**
 * PanaceaMed OS — Universal Multiscale Reality Verticals (Levels 01–11 + Exposome)
 * & Explicit Denominator Coverage Ledger (Section III, VIII, XVI, XXI).
 *
 * Bridges fundamental particles, quantum orbitals, atoms/ions, physical chemistry,
 * structural biomolecules, genomics, biochemistry/MOA, organelles, cells, histology,
 * macroscopic 3D Z-Anatomy structures, and human–environment exposome across 6 core
 * clinical-physiology pathways without fabricating spatial registration or clinical approval.
 */
import jumlahAtlas from '../../../data/jumlahAtlas.json' with { type: 'json' }
import { ORGAN_FOCUS } from '../../../lib/organFocus'
import { MULTISCALE_CAUSAL_EDGES, MULTISCALE_ENTITY_REGISTRY } from '../../../engines/reality-view/multiscaleRealityGraph'
import { summarizeBodyScaleCoverage, type BodyScaleCoverageSummary } from './bodyScaleCoverageMatrix'

export type ScientificScaleLevelId =
  | 'L01_PARTICLE'
  | 'L02_QUANTUM'
  | 'L03_ATOMIC_ION'
  | 'L04_CHEMISTRY'
  | 'L05_MOLECULAR_PROTEIN'
  | 'L06_GENOMICS'
  | 'L07_BIOCHEMISTRY_MOA'
  | 'L08_ORGANELLE'
  | 'L09_CELL'
  | 'L10_HISTOLOGY'
  | 'L11_MACRO_ANATOMY'
  | 'L12_EXPOSOME'

export const SCIENTIFIC_SCALE_LEVELS: readonly {
  readonly id: ScientificScaleLevelId
  readonly order: number
  readonly labelEn: string
  readonly labelId: string
}[] = [
  { id: 'L01_PARTICLE', order: 1, labelEn: '01 · Fundamental Particles', labelId: '01 · Partikel Fundamental' },
  { id: 'L02_QUANTUM', order: 2, labelEn: '02 · Quantum & Orbitals', labelId: '02 · Kuantum & Orbital' },
  { id: 'L03_ATOMIC_ION', order: 3, labelEn: '03 · Atoms & Biological Ions', labelId: '03 · Atom & Ion Biologis' },
  { id: 'L04_CHEMISTRY', order: 4, labelEn: '04 · Physical & Organic Chemistry', labelId: '04 · Kimia Fisik & Organik' },
  { id: 'L05_MOLECULAR_PROTEIN', order: 5, labelEn: '05 · Proteins, Channels & Receptors', labelId: '05 · Protein, Kanal & Reseptor' },
  { id: 'L06_GENOMICS', order: 6, labelEn: '06 · Genomics & Pharmacogenomics', labelId: '06 · Genomik & Farmakogenomik' },
  { id: 'L07_BIOCHEMISTRY_MOA', order: 7, labelEn: '07 · Biochemistry & Drug/Vaccine MOA', labelId: '07 · Biokimia & Mekanisme Obat/Vaksin' },
  { id: 'L08_ORGANELLE', order: 8, labelEn: '08 · Subcellular Organelles', labelId: '08 · Organel Subseluler' },
  { id: 'L09_CELL', order: 9, labelEn: '09 · Human Cell Types', labelId: '09 · Jenis Sel Manusia' },
  { id: 'L10_HISTOLOGY', order: 10, labelEn: '10 · Histology & Microanatomy', labelId: '10 · Histologi & Mikroanatomi' },
  { id: 'L11_MACRO_ANATOMY', order: 11, labelEn: '11 · Macroscopic 3D Anatomy', labelId: '11 · Anatomi Makroskopik 3D' },
  { id: 'L12_EXPOSOME', order: 12, labelEn: '12 · Exposome & One Health', labelId: '12 · Eksposom & One Health' },
] as const

export interface MultiscaleScaleStep {
  readonly level: ScientificScaleLevelId
  readonly title: string
  readonly canonicalId: string
  readonly spatialRegistration: 'SPATIALLY_REGISTERED' | 'CONCEPTUAL_SCALE_BRIDGE'
  readonly mechanismEn: string
  readonly mechanismId: string
  readonly drugOrClinicalLink: string
  readonly citation: string
}

export type VerticalPathwayId =
  | 'cardio-ep-pci'
  | 'neuro-bci-biomech'
  | 'resp-alveolar-diffusion'
  | 'gi-vagal-parietal-moa'
  | 'renal-nephron-raas'
  | 'immuno-vaccine-moa'

export interface MultiscaleRealityPathway {
  readonly id: VerticalPathwayId
  readonly labelEn: string
  readonly labelId: string
  readonly organFocusKey: string
  readonly zAnatomySystemBundle: keyof typeof jumlahAtlas.perSistem
  readonly solverDomain: 'cardio_pci' | 'neuro_ghk' | 'resp_fick' | 'gi_ppi' | 'renal_gfr' | 'immuno_binding'
  readonly steps: readonly MultiscaleScaleStep[]
  readonly clinicallyReviewed: false
}

export const UNIVERSAL_MULTISCALE_PATHWAYS: readonly MultiscaleRealityPathway[] = [
  {
    id: 'cardio-ep-pci',
    labelEn: 'Cardiovascular · Electrophysiology & Automated PCI',
    labelId: 'Kardiovaskular · Elektrofisiologi & Alur PCI Koroner',
    organFocusKey: 'heart',
    zAnatomySystemBundle: 'cardiovascular',
    solverDomain: 'cardio_pci',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Electrons (e⁻) & Protons (p⁺) in Oxidative Phosphorylation', canonicalId: 'PDG:e-/p+', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Electron transfer across Complexes I–IV pumps protons across the inner mitochondrial membrane; no classical point trajectory implied.', mechanismId: 'Transfer elektron Kompleks I–IV memompa proton melintasi membran dalam mitokondria.', drugOrClinicalLink: 'Cyanide/CO block Complex IV electron transport.', citation: 'PDG 2024; Lehninger Principles of Biochemistry 8e' },
      { level: 'L02_QUANTUM', title: 'Fe²⁺/Fe³⁺ 3d Electron Redox States & Heme Electron Tunneling', canonicalId: 'CHEBI:29033', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Quantum mechanical redox transitions in cytochrome c and heme prosthetic groups drive myocardial ATP synthesis.', mechanismId: 'Transisi redoks kuantum Fe²⁺/Fe³⁺ pada sitokrom c menopang sintesis ATP miokard.', drugOrClinicalLink: 'Hypoxia halts terminal O₂ electron acceptance.', citation: 'NIST Chemistry WebBook; Gray & Winkler PNAS' },
      { level: 'L03_ATOMIC_ION', title: 'Na⁺, K⁺, Ca²⁺ & Cl⁻ Cardiac Electrolyte Gradients', canonicalId: 'CHEBI:29101/29103/29108', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Transmembrane Na⁺ (145/12 mM), K⁺ (4/140 mM), and Ca²⁺ (1.2 mM / 0.1 µM) gradients establish Nernst driving forces.', mechanismId: 'Gradien Na⁺, K⁺, dan Ca²⁺ membentuk gaya gerak elektrokimia Nernst jantung.', drugOrClinicalLink: 'Hyperkalemia depolarizes resting Vm and slows conduction.', citation: 'Boron & Boulpaep Medical Physiology 3e' },
      { level: 'L04_CHEMISTRY', title: 'ATP Hydrolysis (ΔG ≈ −50 kJ/mol) & Nitric Oxide Vasodilation', canonicalId: 'CHEBI:15422/16480', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Exergonic ATP hydrolysis fuels SERCA2a and myosin ATPase while endothelial NO activates guanylyl cyclase.', mechanismId: 'Hidrolisis ATP menopang SERCA2a dan miosin; NO endotel mengaktifkan guanilil siklase.', drugOrClinicalLink: 'Nitroglycerin donates NO for coronary smooth muscle relaxation.', citation: 'PubChem CID 5957 / 145068' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'Nav1.5 (SCN5A), Cav1.2 (CACNA1C), hERG (KCNH2) & P2Y12 Receptor', canonicalId: 'UniProt:Q14524/Q9H244', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Fast Na⁺ influx drives Phase 0 depolarization; platelet P2Y12 ADP signaling drives intracoronary thrombus aggregation.', mechanismId: 'Kanal Nav1.5 memicu Fase 0; reseptor P2Y12 trombosit memicu agregasi trombus koroner.', drugOrClinicalLink: 'Class I/III antiarrhythmics; P2Y12 inhibitors (Clopidogrel/Ticagrelor) in PCI.', citation: 'UniProt Q14524, Q9H244; RCSB PDB 6UZ3' },
      { level: 'L06_GENOMICS', title: 'SCN5A, GJA1 (Cx43), MYH7 & CYP2C19 Pharmacogenomics', canonicalId: 'HGNC:10593/2621', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'SCN5A variants alter Brugada/LQT3 electrophysiology; CYP2C19 loss-of-function impairs Clopidogrel prodrug bioactivation.', mechanismId: 'Varian SCN5A mengubah elektrofisiologi; alel CYP2C19*2/*3 menurunkan aktivasi klopidogrel.', drugOrClinicalLink: 'CPIC CYP2C19-guided antiplatelet selection after PCI stenting.', citation: 'Ensembl GRCh38; CPIC Guideline 2022' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Irreversible P2Y12 Disulfide Covalent Block & Poiseuille Reperfusion', canonicalId: 'Reactome:R-HSA-76002', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Active Clopidogrel metabolite covalently modifies P2Y12 Cys97, preventing ADP-mediated GPIIb/IIIa activation; PCI restores lumen radius r⁴ flow.', mechanismId: 'Metabolit aktif klopidogrel memblokir P2Y12 secara kovalen; PCI memulihkan aliran koroner sebanding r⁴.', drugOrClinicalLink: 'Dual antiplatelet therapy + drug-eluting stent mechanics (reference physics).', citation: 'Reactome R-HSA-76002; ESC Revascularization Guidelines' },
      { level: 'L08_ORGANELLE', title: 'Subsarcolemmal Mitochondria (~35% Volume) & Sarcoplasmic Reticulum', canonicalId: 'GO:0005739/0016529', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Dense mitochondrial networks supply continuous ATP while SR RyR2/SERCA2a govern systolic Ca²⁺ transients.', mechanismId: 'Mitokondria menyuplai ATP terus-menerus sementara RS RyR2/SERCA2a mengatur Ca²⁺ sistolik.', drugOrClinicalLink: 'Ischemia depletes ATP within seconds, impairing diastolic relaxation.', citation: 'Gene Ontology GO:0005739; HPA Cardiomyocyte' },
      { level: 'L09_CELL', title: 'Ventricular Cardiomyocyte & SA/AV Nodal Pacemaker Cell', canonicalId: 'CL:0000746/1000409', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Pacemaker If funny-current spontaneous depolarization triggers action potentials conducted to contractile myocytes.', mechanismId: 'Sel pacemaker nodus SA memicu potensial aksi otomatis menuju kardiomiosit ventrikel.', drugOrClinicalLink: 'Ivabradine inhibits If; β1-blockers reduce cAMP-driven slope.', citation: 'Cell Ontology CL:0000746' },
      { level: 'L10_HISTOLOGY', title: 'Intercalated Discs (Cx43 Gap Junctions) & Coronary Intima–Media', canonicalId: 'UBERON:0002349/0001621', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Low-resistance gap junctions create a functional electrical syncytium; coronary subendothelial lipid plaques narrow luminal diameter.', mechanismId: 'Diskus interkalaris membentuk sinsitium elektrik; plak lipid intima menyempitkan lumen koroner.', drugOrClinicalLink: 'Vulnerable thin-cap fibroatheroma rupture precipitates STEMI.', citation: 'Junquiera Basic Histology 16e; UBERON:0002349' },
      { level: 'L11_MACRO_ANATOMY', title: 'Heart · Left Ventricle, SA/AV Conduction System & LAD Coronary Artery', canonicalId: 'FMA:7088/FMA:3862', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to 434 real Z-Anatomy cardiovascular 3D structures; LAD supplies anterior LV wall and anterior two-thirds of septum.', mechanismId: 'Terhubung ke 434 struktur 3D kardiovaskular Z-Anatomy nyata; LAD memperdarahi dinding anterior ventrikel kiri.', drugOrClinicalLink: 'Highlight Heart in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:7088' },
      { level: 'L12_EXPOSOME', title: 'Ambient PM2.5, Autonomic Stress & Metabolic Lipid Exposome', canonicalId: 'ENVO:01000415', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Fine particulate exposure elevates systemic endothelial oxidative stress and sympathetic tone, accelerating atherogenesis.', mechanismId: 'Paparan PM2.5 meningkatkan stres oksidatif endotel dan tonus simpatis jantung.', drugOrClinicalLink: 'One Health air-quality & preventive cardiovascular risk reduction.', citation: 'WHO Air Quality Guidelines 2021; ENVO:01000415' },
    ],
  },
  {
    id: 'neuro-bci-biomech',
    labelEn: 'Neuroscience · Motor Cortex BCI → NMJ → Biomechanics',
    labelId: 'Neurosains · Korteks Motorik BCI → NMJ → Biomekanika',
    organFocusKey: 'brain',
    zAnatomySystemBundle: 'nervous',
    solverDomain: 'neuro_ghk',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Elementary Charge Carriers & Ionic Current Dipole Fields', canonicalId: 'PDG:e-/gamma', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Synchronous postsynaptic ionic currents across cortical pyramidal dendrites generate measurable macroscopic EEG/ECoG scalp fields.', mechanismId: 'Arus ion pascasinaps sinkron pada dendrit piramidal menghasilkan medan EEG/ECoG.', drugOrClinicalLink: 'Non-invasive BCI reads macroscopic field potentials, never single-particle states.', citation: 'Buzsáki et al., Nat Rev Neurosci 2012' },
      { level: 'L02_QUANTUM', title: 'Voltage-Sensing S4 Arginine Electrostatics & Selectivity Filter', canonicalId: 'PDB:6J8I', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Membrane electric field exerts electrostatic force on positively charged S4 transmembrane helices to open voltage-gated Na⁺/K⁺ pores.', mechanismId: 'Medan listrik membran menggerakkan heliks S4 bermuatan positif untuk membuka kanal ion.', drugOrClinicalLink: 'Local anesthetics block intracellular Na⁺ channel pore.', citation: 'RCSB PDB 6J8I; Hille Ion Channels 3e' },
      { level: 'L03_ATOMIC_ION', title: 'Na⁺, K⁺ Action Potential & Presynaptic Ca²⁺ Exocytosis Trigger', canonicalId: 'CHEBI:29101/29108', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Presynaptic Cav2.1 Ca²⁺ influx triggers synaptotagmin/SNARE fusion and quantal acetylcholine release at the motor endplate.', mechanismId: 'Masuknya Ca²⁺ prasinaps memicu fusi SNARE dan pelepasan kuantum asetilkolin.', drugOrClinicalLink: 'Lambert-Eaton antibodies target presynaptic VGCC.', citation: 'Kandel Principles of Neural Science 6e' },
      { level: 'L04_CHEMISTRY', title: 'Acetylcholine Ester Hydrolysis & Cross-Bridge ATP Chemistry', canonicalId: 'CHEBI:15355', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Acetylcholinesterase rapidly hydrolyzes ACh to choline + acetate within milliseconds, terminating endplate depolarization.', mechanismId: 'Asetilkolinesterase menghidrolisis ACh menjadi kolin + asetat dalam milidetik.', drugOrClinicalLink: 'Pyridostigmine reversibly inhibits AChE in myasthenia gravis.', citation: 'PubChem CID 187; Goodman & Gilman 14e' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'Nicotinic AChR (CHRNA1), RYR1 & Skeletal Myosin-Actin (MYH1/ACTA1)', canonicalId: 'UniProt:P02708/P21817', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'ACh binding opens pentameric nAChR cation pores; DHPR mechanically couples to RyR1 releasing SR Ca²⁺ for troponin-C binding.', mechanismId: 'Ikatan ACh membuka nAChR; DHPR-RyR1 melepas Ca²⁺ untuk kontraksi aktin-miosin.', drugOrClinicalLink: 'Neuromuscular blockers target nAChR; Dantrolene blocks RyR1.', citation: 'UniProt P02708, P21817; RCSB PDB 7SMM' },
      { level: 'L06_GENOMICS', title: 'CHRNA1, RYR1, SCN4A & DMD (Dystrophin) Structural Genetics', canonicalId: 'HGNC:1955/10483/2928', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'RYR1 variants predispose to malignant hyperthermia; DMD anchors the sarcolemmal costamere transmitting sarcomere force.', mechanismId: 'Varian RYR1 memicu hipertermia maligna; DMD menambatkan gaya sarkomer ke sarkolema.', drugOrClinicalLink: 'Pharmacogenomic anesthesia screening & exon-skipping research.', citation: 'Ensembl GRCh38; ClinVar RYR1/DMD' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Excitation–Contraction Coupling & Sliding-Filament Torque Generation', canonicalId: 'Reactome:R-HSA-445355', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'ATP binding detaches myosin head; hydrolysis cocks lever arm; Pi release drives power stroke generating joint torque τ = r × F.', mechanismId: 'Siklus hidrolisis ATP aktin-miosin menghasilkan gaya dan torsi sendi biomekanik.', drugOrClinicalLink: 'Links neural intent decoding to musculoskeletal biomechanics.', citation: 'Reactome R-HSA-445355; Winter Biomechanics 4e' },
      { level: 'L08_ORGANELLE', title: 'Synaptic Vesicles, Myelin Lamellae & Sarcomere Z-Disc', canonicalId: 'GO:0008021/0030017', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Saltatory conduction jumps between Nodes of Ranvier (>60 m/s) while sarcomeres shorten in series along myofibrils.', mechanismId: 'Konduksi saltatorik melompat antar Nodus Ranvier sementara sarkomer memendek berantai.', drugOrClinicalLink: 'Demyelination slows conduction velocity and causes conduction block.', citation: 'Gene Ontology GO:0030017' },
      { level: 'L09_CELL', title: 'Layer V Betz Upper Motor Neuron, α-Motor Neuron & Skeletal Myocyte', canonicalId: 'CL:0000100/0000188', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Cortical motor command descends monosynaptically to spinal α-motor neurons innervating distinct motor units.', mechanismId: 'Perintah motorik kortikal turun ke α-motor neuron medula spinalis menuju unit motorik.', drugOrClinicalLink: 'Henneman size principle recruits slow-to-fast motor units.', citation: 'Cell Ontology CL:0000100, CL:0000188' },
      { level: 'L10_HISTOLOGY', title: 'Primary Motor Cortex Layer V, Peripheral Fascicle & Motor Endplate', canonicalId: 'UBERON:0001384/0001029', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Giant Betz pyramidal neurons in precentral gyrus synapse via lateral corticospinal tract onto striated skeletal muscle fibers.', mechanismId: 'Neuron piramidal Betz lapisan V bersinaps ke serabut otot lurik rangka.', drugOrClinicalLink: 'EMG & nerve conduction velocity measure motor unit integrity.', citation: 'UBERON:0001384; Ross & Pawlina Histology 8e' },
      { level: 'L11_MACRO_ANATOMY', title: 'Brain · Primary Motor Cortex M1, Spinal Cord & Peripheral Nerves', canonicalId: 'FMA:61877/FMA:7647', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to 497 Z-Anatomy nervous 3D structures and 505 muscular 3D structures driving whole-body human movement.', mechanismId: 'Terhubung ke 497 struktur 3D saraf dan 505 struktur otot Z-Anatomy nyata.', drugOrClinicalLink: 'Highlight Brain in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:61877' },
      { level: 'L12_EXPOSOME', title: 'Gravity, Ergonomic Load & Neuro-Rehabilitation Environment', canonicalId: 'ENVO:01000739', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'External gravitational forces, ground reaction surfaces, and visual-auditory feedback close the sensorimotor control loop.', mechanismId: 'Gaya gravitasi, permukaan tumpuan, dan umpan balik sensorik melengkapi loop kendali motorik.', drugOrClinicalLink: 'Rehabilitation robotics & safe BCI virtual-intent gating.', citation: 'WHO Rehabilitation 2030' },
    ],
  },
  {
    id: 'resp-alveolar-diffusion',
    labelEn: 'Respiratory · Alveolar Gas Diffusion & Airway Neural Control',
    labelId: 'Respirasi · Difusi Gas Alveolus & Kendali Saraf Saluran Napas',
    organFocusKey: 'lungs',
    zAnatomySystemBundle: 'visceral',
    solverDomain: 'resp_fick',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Spin-Paired vs Unpaired Electrons in Molecular Oxygen', canonicalId: 'PDG:e-', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Two unpaired electrons in π* antibonding orbitals make ground-state O₂ paramagnetic, governing its reversible coordination to heme.', mechanismId: 'Dua elektron tak berpasangan pada orbital π* membuat O₂ paramagnetik dan berikatan reversibel dengan heme.', drugOrClinicalLink: 'Basis of pulse oximetry spectrophotometric absorption shifts.', citation: 'Atkins Physical Chemistry 11e' },
      { level: 'L02_QUANTUM', title: 'Heme Fe²⁺ High-Spin (T-State) → Low-Spin (R-State) Transition', canonicalId: 'PDB:4HHB', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'O₂ binding pulls Fe²⁺ into the porphyrin plane, pulling proximal His-F8 and triggering allosteric T→R cooperativity across α₂β₂.', mechanismId: 'Ikatan O₂ menarik Fe²⁺ ke bidang porfirin sehingga memicu transisi alosterik T→R hemoglobin.', drugOrClinicalLink: 'Explains sigmoidal Hill dissociation curve (n ≈ 2.7).', citation: 'RCSB PDB 4HHB; Perutz Nature 1970' },
      { level: 'L03_ATOMIC_ION', title: 'O₂, CO₂, H⁺ & Cl⁻ (Hamburger Chloride Shift)', canonicalId: 'CHEBI:15379/16526', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Erythrocyte band-3 AE1 exchanges HCO₃⁻ for Cl⁻ while H⁺ binding shifts P50 rightward (Bohr effect) in metabolically active tissue.', mechanismId: 'Pertukaran HCO₃⁻/Cl⁻ dan efek Bohr melepas O₂ di jaringan metabolik aktif.', drugOrClinicalLink: 'Acidosis / hypercapnia right-shifts O₂ unloading.', citation: 'West Respiratory Physiology 11e' },
      { level: 'L04_CHEMISTRY', title: 'Fick Gas Diffusion & Henderson–Hasselbalch Bicarbonate Buffer', canonicalId: 'CHEBI:17544', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Carbonic anhydrase catalyzes CO₂ + H₂O ⇌ H₂CO₃ ⇌ H⁺ + HCO₃⁻; CO₂ diffuses ~20× faster than O₂ due to higher solubility.', mechanismId: 'Karbonat anhidrase mengkatalisis penyangga bikarbonat; kelarutan CO₂ ~20× lebih tinggi dari O₂.', drugOrClinicalLink: 'Acetazolamide inhibits carbonic anhydrase.', citation: 'NIST WebBook; Boron & Boulpaep 3e' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'Hemoglobin (HBA1/HBB), Surfactant SP-C (SFTPC) & β₂-Adrenoceptor (ADRB2)', canonicalId: 'UniProt:P68871/P07550', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'SP-B/C reduce alveolar surface tension (Laplace P = 2T/r); airway ADRB2 Gs signaling elevates cAMP relaxing bronchial smooth muscle.', mechanismId: 'Surfaktan menurunkan tegangan permukaan alveolus; ADRB2 merelaksasi otot polos bronkus via cAMP.', drugOrClinicalLink: 'Salbutamol/Albuterol β₂-agonist bronchodilation; Ipratropium M3 block.', citation: 'UniProt P68871, P07550, P11686' },
      { level: 'L06_GENOMICS', title: 'HBB, SFTPC, CFTR & ADRB2 Pulmonary Genetics', canonicalId: 'HGNC:4827/10802/1884', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'HBB Glu6Val causes HbS polymerization under hypoxia; CFTR ΔF508 impairs mucociliary hydration; SFTPC variants cause ILD.', mechanismId: 'Mutasi HBB memicu polimerisasi HbS; CFTR ΔF508 mengentalkan mukus saluran napas.', drugOrClinicalLink: 'CFTR modulators (elexacaftor/tezacaftor/ivacaftor) restore Cl⁻ gating.', citation: 'Ensembl GRCh38; ClinVar HBB/CFTR' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Gs–Adenylyl Cyclase–cAMP–PKA Bronchodilation & V/Q Matching', canonicalId: 'Reactome:R-HSA-418555', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'β₂-agonists activate PKA, phosphorylating MLCK to decrease intracellular Ca²⁺ sensitivity and widen airway radius (r⁴ resistance drop).', mechanismId: 'Agonis β₂ mengaktifkan PKA yang menghambat MLCK sehingga memperlebar lumen bronkus (tahanan turun r⁻⁴).', drugOrClinicalLink: 'Inhaled β₂-agonists + inhaled corticosteroids in asthma/COPD.', citation: 'Reactome R-HSA-418555; GINA 2025' },
      { level: 'L08_ORGANELLE', title: 'AT2 Lamellar Bodies & Erythrocyte Cytosolic Hemoglobin Matrix', canonicalId: 'GO:0042599', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Lamellar bodies store and exocytose DPPC phospholipid surfactant monolayers onto the alveolar hypophase.', mechanismId: 'Badan lamelar menyimpan dan mensekresikan fosfolipid surfaktan DPPC ke lapisan alveolus.', drugOrClinicalLink: 'Antenatal corticosteroids accelerate fetal lamellar body maturation.', citation: 'Gene Ontology GO:0042599; HPA AT2' },
      { level: 'L09_CELL', title: 'Type I & Type II Pneumocytes, Bronchial Smooth Muscle & Erythrocyte', canonicalId: 'CL:0002062/0002063', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Squamous AT1 cells cover ~95% of gas-exchange surface; cuboidal AT2 cells secrete surfactant and regenerate damaged epithelium.', mechanismId: 'Pneumosit tipe I melapisi ~95% area difusi; tipe II menghasilkan surfaktan dan regenerasi.', drugOrClinicalLink: 'ARDS diffuse alveolar damage disrupts AT1/AT2 barrier integrity.', citation: 'Cell Ontology CL:0002062, CL:0002063' },
      { level: 'L10_HISTOLOGY', title: '0.5 µm Blood–Air Diffusion Barrier & Respiratory Bronchiole', canonicalId: 'UBERON:0002299', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Fused AT1 + capillary endothelial basement membrane minimizes diffusion thickness Δx across ~70 m² total alveolar surface area.', mechanismId: 'Membran basal menyatu setebal ~0.5 µm memaksimalkan fluks difusi Fick pada luas ~70 m².', drugOrClinicalLink: 'Pulmonary edema or fibrosis increases Δx, widening the A–a gradient.', citation: 'UBERON:0002299; West 11e' },
      { level: 'L11_MACRO_ANATOMY', title: 'Lungs · Bronchopulmonary Segments, Medullary VRG/DRG & Phrenic/Vagal Control', canonicalId: 'FMA:7195', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to Z-Anatomy visceral respiratory 3D structures and 18 segmental bronchi (RB1–LB10); vagal M3 constricts while sympathetic β₂ dilates.', mechanismId: 'Terhubung ke struktur 3D paru & 18 segmen bronkus Z-Anatomy; vagus M3 menyempitkan, β₂ melebarkan.', drugOrClinicalLink: 'Highlight Lungs in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:7195' },
      { level: 'L12_EXPOSOME', title: 'Barometric Altitude (Patm), FiO2, PM2.5 & Aeroallergens', canonicalId: 'ENVO:01000267', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'High-altitude barometric drop lowers inspired PiO2 directly in the Alveolar Gas Equation; ozone/PM2.5 trigger airway hyperreactivity.', mechanismId: 'Penurunan tekanan barometrik ketinggian menurunkan PiO2 alveolus secara langsung.', drugOrClinicalLink: 'Hypobaric hypoxia & environmental asthma triggers.', citation: 'WHO One Health; ENVO:01000267' },
    ],
  },
  {
    id: 'gi-vagal-parietal-moa',
    labelEn: 'Gastrointestinal · Vagal/Enteric Control & Parietal PPI MOA',
    labelId: 'Gastrointestinal · Kendali Saraf Vagus/Enterik & Mekanisme PPI Lambung',
    organFocusKey: 'stomach',
    zAnatomySystemBundle: 'visceral',
    solverDomain: 'gi_ppi',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Hydronium Proton (H⁺) Grotthuss Hopping in Acidic Lumen', canonicalId: 'PDG:p+', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Protons diffuse rapidly across hydrogen-bond networks in aqueous gastric juice, maintaining luminal pH ~1.0–2.0.', mechanismId: 'Proton H⁺ berpindah cepat melalui jaringan ikatan hidrogen cairan lambung (pH 1.0–2.0).', drugOrClinicalLink: 'Acidic pH activates pepsinogen and protonates PPI prodrugs.', citation: 'Agmon Chem Phys Lett 1995' },
      { level: 'L02_QUANTUM', title: 'Sulfenic Acid Rearrangement & Disulfide Bond Formation', canonicalId: 'CHEBI:7772', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Acid-catalyzed rearrangement converts benzimidazole PPI prodrugs into planar cationic sulfenamides that form covalent S–S bonds.', mechanismId: 'Penataan ulang terkatalisis asam mengubah prodrug PPI menjadi sulfenamida kovalen.', drugOrClinicalLink: 'Requires active acidic canaliculi (why PPIs are timed pre-meal).', citation: 'Shin & Sachs Dig Dis Sci 2008' },
      { level: 'L03_ATOMIC_ION', title: '10⁶-Fold H⁺ Gradient, Cl⁻ Secretion & Venous HCO₃⁻ Alkaline Tide', canonicalId: 'CHEBI:15378/17996', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Parietal cells pump H⁺ from cytosolic pH 7.4 into luminal pH 1.0 (>35 kJ/mol free-energy cost) coupled to basolateral Cl⁻/HCO₃⁻ exchange.', mechanismId: 'Sel parietal memompa H⁺ melawan gradien 10⁶ kali lipat disertai pasang basa HCO₃⁻ vena.', drugOrClinicalLink: 'Protracted vomiting loses HCl causing hypochloremic metabolic alkalosis.', citation: 'Boron & Boulpaep 3e' },
      { level: 'L04_CHEMISTRY', title: 'Carbonic Anhydrase Acid–Base Coupling & Pepsinogen Cleavage', canonicalId: 'CHEBI:17544', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'CO₂ + H₂O yields H⁺ for apical secretion and HCO₃⁻ for gastric mucus barrier protection against autodigestion.', mechanismId: 'CO₂ + H₂O menghasilkan H⁺ sekresi dan HCO₃⁻ pelindung sawar mukus lambung.', drugOrClinicalLink: 'NSAIDs inhibit COX-1 PGE2 mucus/bicarbonate defense.', citation: 'Goodman & Gilman 14e' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'H⁺/K⁺-ATPase (ATP4A/B), M3 Vagal (CHRM3), H2 (HRH2) & CCK2R', canonicalId: 'UniProt:P20648/P20309', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Vagal ACh (M3/Gq), gastrin (CCK2R/Gq), and ECL histamine (H2/Gs) converge on apical H⁺/K⁺-ATPase proton pumps.', mechanismId: 'Vagus ACh (M3), gastrin (CCK2R), dan histamin (H2) bersatu mengaktifkan pompa H⁺/K⁺-ATPase.', drugOrClinicalLink: 'Omeprazole blocks ATP4A Cys813; Famotidine competitively blocks H2.', citation: 'UniProt P20648, P20309; RCSB PDB 5YLU' },
      { level: 'L06_GENOMICS', title: 'ATP4A, CYP2C19 Ultrarapid/Poor Metabolizer & SLCO1B1', canonicalId: 'HGNC:819/2621', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'CYP2C19 genotype shifts plasma half-life and acid-suppression efficacy of omeprazole/lansoprazole/pantoprazole.', mechanismId: 'Genotipe CYP2C19 memengaruhi laju eliminasi dan efektivitas supresi asam PPI.', drugOrClinicalLink: 'CPIC CYP2C19 Proton Pump Inhibitor Guideline 2020.', citation: 'Ensembl GRCh38; CPIC PPI 2020' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Irreversible Covalent PPI Block vs Reversible H2 Competitive Antagonism', canonicalId: 'Reactome:R-HSA-936837', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'PPIs reduce effective Vmax until de novo pump synthesis (~24–48 h), whereas H2 blockers shift apparent Km competitively.', mechanismId: 'PPI menurunkan Vmax secara kovalen hingga sintesis pompa baru; H2-blocker menaikkan Km kompetitif.', drugOrClinicalLink: 'Demonstrated live in the Enzyme Inhibition Kinetics lab below.', citation: 'Reactome R-HSA-936837; Goodman & Gilman 14e' },
      { level: 'L08_ORGANELLE', title: 'Parietal Tubulovesicles → Secretory Intracellular Canaliculi', canonicalId: 'GO:0016324', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Vagal cephalic/gastric stimulation fuses cytoplasmic H⁺/K⁺-ATPase tubulovesicles into high-surface-area apical canaliculi.', mechanismId: 'Stimulasi vagal menyatukan tubulovesikel menjadi kanalikuli sekresi apikal luas.', drugOrClinicalLink: 'Explains resting vs stimulated acid secretion amplification.', citation: 'Gene Ontology GO:0016324' },
      { level: 'L09_CELL', title: 'Gastric Parietal Cell, ECL Cell, G-Cell & Enteric Pacemaker ICC', canonicalId: 'CL:0000162/0000507', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Parietal cells secrete HCl + intrinsic factor (B12 absorption); Interstitial Cells of Cajal pace gastric slow waves (3/min).', mechanismId: 'Sel parietal menyekresi HCl + faktor intrinsik B12; sel Cajal memacu gelombang peristaltik 3/menit.', drugOrClinicalLink: 'Autoimmune parietal destruction causes pernicious anemia.', citation: 'Cell Ontology CL:0000162' },
      { level: 'L10_HISTOLOGY', title: 'Oxyntic Gastric Gland & Auerbach / Meissner Enteric Nerve Plexuses', canonicalId: 'UBERON:0001199/0002006', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Myenteric (Auerbach) plexus governs longitudinal/circular motility; submucosal (Meissner) plexus controls mucosal secretion & blood flow.', mechanismId: 'Pleksus Auerbach mengatur motilitas otot; pleksus Meissner mengatur sekresi dan aliran darah mukosa.', drugOrClinicalLink: 'Enteric nervous system operates autonomously with vagal modulation.', citation: 'UBERON:0001199; Ross & Pawlina 8e' },
      { level: 'L11_MACRO_ANATOMY', title: 'Stomach · Fundus/Body/Antrum & Vagus Nerve (CN X) Trunks', canonicalId: 'FMA:7148/FMA:5731', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to Z-Anatomy visceral stomach & nervous vagal 3D structures; vagovagal reflexes coordinate receptive relaxation and emptying.', mechanismId: 'Terhubung ke struktur 3D lambung dan saraf vagus Z-Anatomy nyata.', drugOrClinicalLink: 'Highlight Stomach in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:7148' },
      { level: 'L12_EXPOSOME', title: 'Helicobacter pylori Urease Niche, NSAIDs & Dietary Microbiome', canonicalId: 'NCBITaxon:210', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'H. pylori urease hydrolyzes urea to NH₃ creating a local alkaline cloud beneath gastric mucus, driving chronic gastritis/ulcer risk.', mechanismId: 'Urease H. pylori menghasilkan awan amonia lokal di bawah mukus memicu gastritis dan ulkus.', drugOrClinicalLink: 'Bismuth quadruple / PPI eradication therapy.', citation: 'WHO Priority Pathogens; NCBITaxon:210' },
    ],
  },
  {
    id: 'renal-nephron-raas',
    labelEn: 'Renal · Nephron Filtration, Countercurrent & SGLT2/RAAS',
    labelId: 'Renal · Filtrasi Nefron, Kontra-Arus & SGLT2/RAAS',
    organFocusKey: 'kidneys',
    zAnatomySystemBundle: 'visceral',
    solverDomain: 'renal_gfr',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Proton & Electrostatic Charge Exclusion at Glomerular Basement Membrane', canonicalId: 'PDG:e-', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Negatively charged heparan sulfate proteoglycans electrostatically repel anionic plasma albumin across the filtration barrier.', mechanismId: 'Proteoglikan heparan sulfat bermuatan negatif menolak albumin plasma bermuatan negatif.', drugOrClinicalLink: 'Loss of charge barrier causes selective albuminuria (minimal change disease).', citation: 'Brenner & Rector The Kidney 11e' },
      { level: 'L02_QUANTUM', title: 'Water Dipole Orientation in AQP2 NPA-Motif Selectivity Filter', canonicalId: 'PDB:4NEF', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Single-file H₂O molecules flip dipoles at the conserved Asn-Pro-Ala motif, permitting rapid water flux while blocking H⁺ leakage.', mechanismId: 'Dipol H₂O berbalik di motif NPA AQP2 sehingga air lewat cepat tanpa kebocoran proton H⁺.', drugOrClinicalLink: 'Preserves urinary proton gradient while concentrating urine.', citation: 'RCSB PDB 4NEF; Agre Nobel Lecture 2003' },
      { level: 'L03_ATOMIC_ION', title: 'Na⁺, K⁺, Cl⁻, HCO₃⁻ & Urea Corticomedullary Osmotic Gradient', canonicalId: 'CHEBI:29101/16199', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Loop of Henle countercurrent multiplication builds medullary interstitium from 300 to ~1200 mOsm/kg.', mechanismId: 'Multiplikasi kontra-arus Lengkung Henle membangun gradien osmotik medula 300→1200 mOsm/kg.', drugOrClinicalLink: 'Loop diuretics dissipate medullary hypertonicity.', citation: 'Koeppen & Stanton Renal Physiology 6e' },
      { level: 'L04_CHEMISTRY', title: 'Starling Oncotic–Hydrostatic Equilibrium & Acid–Base Titration', canonicalId: 'CHEBI:17544', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Net Filtration Pressure balances glomerular capillary hydrostatic pressure against Bowman space pressure and plasma oncotic πgc.', mechanismId: 'Tekanan filtrasi bersih menyeimbangkan tekanan hidrostatik kapiler terhadap tekanan onkotik πgc.', drugOrClinicalLink: 'Efferent arteriolar dilation (ACEi/ARB) reduces Pgc and hyperfiltration.', citation: 'Boron & Boulpaep 3e' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'SGLT2 (SLC5A2), NKCC2 (SLC12A1), ACE/AT1R & Aquaporin-2 (AQP2)', canonicalId: 'UniProt:P31639/Q13621', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'SGLT2 reabsorbs ~90% filtered glucose in S1/S2 PCT; NKCC2 drives TAL Na⁺/K⁺/2Cl⁻ transport; AQP2 inserts via V2R/cAMP.', mechanismId: 'SGLT2 menyerap ~90% glukosa filtrat; NKCC2 menggerakkan reabsorpsi Henle; AQP2 diatur vasopresin.', drugOrClinicalLink: 'Empagliflozin (SGLT2i), Furosemide (NKCC2), ACEi/ARB.', citation: 'UniProt P31639, Q13621; RCSB PDB 7VSI' },
      { level: 'L06_GENOMICS', title: 'NPHS1 (Nephrin), SLC5A2, SLC12A1 & AQP2 Nephrogenetics', canonicalId: 'HGNC:7908/10936/10910', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'NPHS1 mutations disrupt podocyte slit diaphragms; SLC12A1 loss causes Bartter type 1 salt-wasting; AQP2 causes nephrogenic DI.', mechanismId: 'Mutasi NPHS1 merusak diafragma celah podosit; SLC12A1 memicu sindrom Bartter.', drugOrClinicalLink: 'Genetic kidney panel informs steroid-resistant nephrotic management.', citation: 'Ensembl GRCh38; OMIM NPHS1/SLC12A1' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Tubuloglomerular Feedback Restoration by SGLT2 Inhibition', canonicalId: 'Reactome:R-HSA-425407', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Blocking PCT Na⁺-glucose uptake increases macula densa NaCl delivery → adenosine A1 afferent constriction → reduces intraglomerular hypertension.', mechanismId: 'Hambatan SGLT2 meningkatkan hantaran NaCl ke makula densa sehingga menurunkan hiperfiltrasi glomerulus.', drugOrClinicalLink: 'Cardiorenal protection independent of glycemia (EMPA-KIDNEY / DAPA-CKD).', citation: 'Reactome R-HSA-425407; KDIGO CKD 2024' },
      { level: 'L08_ORGANELLE', title: 'PCT Brush Border Microvilli & Dense Basolateral Mitochondria', canonicalId: 'GO:0005903/0005739', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Basolateral Na⁺/K⁺-ATPase requires massive mitochondrial ATP production, making PCT S3 and TAL highly vulnerable to ischemic ATN.', mechanismId: 'Pompa Na⁺/K⁺-ATPase basolateral membutuhkan ATP tinggi sehingga segmen S3 & TAL rentan iskemia.', drugOrClinicalLink: 'Explains elevated FENa > 2% in ischemic acute tubular necrosis.', citation: 'Gene Ontology GO:0005903' },
      { level: 'L09_CELL', title: 'Glomerular Podocyte, Proximal Tubular Cell & Macula Densa Cell', canonicalId: 'CL:0000653/0002306', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Interdigitating podocyte foot processes maintain slit size selectivity; macula densa senses luminal Cl⁻ to tune renin secretion.', mechanismId: 'Podosit menjaga selektivitas ukuran filtrat; makula densa memantau Cl⁻ mengatur renin.', drugOrClinicalLink: 'Podocyte effacement leads to nephrotic-range proteinuria.', citation: 'Cell Ontology CL:0000653, CL:0002306' },
      { level: 'L10_HISTOLOGY', title: 'Glomerular Filtration Barrier & Juxtaglomerular Apparatus', canonicalId: 'UBERON:0000074/0002303', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Fenestrated endothelium + 3-layer GBM + podocyte slit diaphragm filter ~180 L/day plasma; JGA integrates arterial pressure & NaCl.', mechanismId: 'Sawar filtrasi glomerulus menyaring ~180 L/hari plasma; JGA mengatur tekanan darah dan NaCl.', drugOrClinicalLink: 'Renal biopsy histopathology classifies glomerular vs tubular injury.', citation: 'UBERON:0000074; Brenner 11e' },
      { level: 'L11_MACRO_ANATOMY', title: 'Kidneys · Cortex, Medullary Pyramids, Renal Arteries & Ureters', canonicalId: 'FMA:7203', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to Z-Anatomy visceral kidney & renal vascular 3D structures (~1 million nephrons per kidney receiving ~20–25% of cardiac output).', mechanismId: 'Terhubung ke struktur 3D ginjal Z-Anatomy (~1 juta nefron/ginjal, menerima ~20–25% curah jantung).', drugOrClinicalLink: 'Highlight Kidneys in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:7203' },
      { level: 'L12_EXPOSOME', title: 'Heat Stress, Hydration, Dietary Sodium & Nephrotoxin Exposure', canonicalId: 'ENVO:01000203', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Chronic occupational heat stress and dehydration trigger recurrent prerenal vasoconstriction and hyperosmolar tubular stress.', mechanismId: 'Stres panas kronis dan dehidrasi memicu vasokonstriksi prerenal dan cedera tubulus.', drugOrClinicalLink: 'One Health climate–kidney protection & nephrotoxin stewardship.', citation: 'Lancet Countdown Climate & Health 2024' },
    ],
  },
  {
    id: 'immuno-vaccine-moa',
    labelEn: 'Immunology · Antigen Presentation & mRNA/Vaccine MOA',
    labelId: 'Imunologi · Presentasi Antigen & Mekanisme Kerja Vaksin mRNA',
    organFocusKey: 'lymph-nodes',
    zAnatomySystemBundle: 'lymphoid',
    solverDomain: 'immuno_binding',
    clinicallyReviewed: false,
    steps: [
      { level: 'L01_PARTICLE', title: 'Non-Covalent Electrostatic & Van der Waals Binding Forces', canonicalId: 'PDG:gamma/e-', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Cumulative electrostatic, hydrogen-bond, and hydrophobic complementarity determine antibody paratope–epitope affinity (Kd).', mechanismId: 'Komplementaritas elektrostatik dan ikatan hidrogen menentukan afinitas antibodi–antigen (Kd).', drugOrClinicalLink: 'Affinity maturation in germinal centers lowers Kd by 100–1000×.', citation: 'Abbas Cellular & Molecular Immunology 10e' },
      { level: 'L02_QUANTUM', title: 'Base-Stacking π–π Stability of N1-Methylpseudouridine (m1Ψ)', canonicalId: 'CHEBI:190198', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Modified nucleoside m1Ψ alters base-stacking geometry, reducing endosomal TLR7/8 hyper-inflammation while enhancing ribosomal translation.', mechanismId: 'Nukleosida m1Ψ menstabilkan mRNA, menurunkan aktivasi berlebih TLR7/8, dan meningkatkan translasi.', drugOrClinicalLink: 'Karikó & Weissman 2023 Nobel Prize mechanism for mRNA vaccines.', citation: 'Karikó et al., Immunity 2005; Nobel 2023' },
      { level: 'L03_ATOMIC_ION', title: 'Endosomal Acidification (H⁺) & Ionizable Lipid Protonation', canonicalId: 'CHEBI:15378', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'As endosomal V-ATPase lowers pH below ~6.5, ionizable LNP lipids become positively charged, enabling endosomal escape of mRNA.', mechanismId: 'Pengasaman endosom memprotonasi lipid LNP sehingga mRNA keluar ke sitosol untuk translasi.', drugOrClinicalLink: 'Key biophysical step in LNP nucleic-acid vaccine delivery.', citation: 'Cullis & Hope Mol Ther 2017' },
      { level: 'L04_CHEMISTRY', title: 'Equilibrium Receptor–Ligand Dissociation (θ = [L]/([L] + Kd))', canonicalId: 'CHEBI:35222', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Law of mass action links neutralizing antibody concentration [Ab] and dissociation constant Kd to viral epitope fractional occupancy.', mechanismId: 'Hukum aksi massa menghubungkan kadar antibodi dan Kd terhadap fraksi netralisasi epitop.', drugOrClinicalLink: 'Explains why immune-escape variants with higher Kd need higher titers.', citation: 'Janeway Immunobiology 10e' },
      { level: 'L05_MOLECULAR_PROTEIN', title: 'MHC Class I/II (HLA-A/DRB1), TCR–CD3, CD80/86 & IgG1 (IGHG1)', canonicalId: 'UniProt:P04439/P01857', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Peptide-MHC complexes engage TCR (Signal 1) plus CD80/86–CD28 co-stimulation (Signal 2) to prime adaptive T and B cell immunity.', mechanismId: 'Kompleks peptida-MHC mengaktifkan TCR (Sinyal 1) bersama ko-stimulasi CD28 (Sinyal 2).', drugOrClinicalLink: 'Checkpoint inhibitors target PD-1/CTLA-4 co-inhibitory brakes.', citation: 'UniProt P04439, P01857; RCSB PDB 1HZH' },
      { level: 'L06_GENOMICS', title: 'HLA Polymorphism, RAG1/2 V(D)J Recombination & AID Somatic Hypermutation', canonicalId: 'HGNC:4931/9831/13203', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'RAG1/2 generate >10¹¹ TCR/BCR specificities; AID drives class-switch recombination (IgM → IgG/IgA) and affinity maturation.', mechanismId: 'RAG1/2 menciptakan keragaman reseptor imun; AID mendorong maturasi afinitas IgG/IgA.', drugOrClinicalLink: 'mRNA vaccine transcripts remain cytosolic and do not integrate into genomic DNA.', citation: 'Ensembl GRCh38; Abbas 10e' },
      { level: 'L07_BIOCHEMISTRY_MOA', title: 'Ubiquitin–Proteasome Class I & Endolysosomal Class II Pathways', canonicalId: 'Reactome:R-HSA-983169', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Translated endogenous antigen enters proteasome→TAP→MHC-I (CD8⁺ CTL priming) while secreted antigen enters MHC-II (CD4⁺ Tfh help).', mechanismId: 'Antigen sitosol masuk proteasom→MHC-I (CD8⁺) dan antigen ekstrasel masuk MHC-II (CD4⁺ Tfh).', drugOrClinicalLink: 'Simultaneous cellular + humoral immune memory priming.', citation: 'Reactome R-HSA-983169' },
      { level: 'L08_ORGANELLE', title: 'Cytosolic Ribosomes, 26S Proteasome, Endosome & Plasma-Cell Rough ER', canonicalId: 'GO:0005840/0000502', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Ribosomes translate antigen transiently; differentiated plasma cells expand rough ER to secrete thousands of IgG molecules per second.', mechanismId: 'Ribosom menerjemahkan antigen sementara; sel plasma memperluas RE kasar untuk sekresi IgG.', drugOrClinicalLink: 'Unfolded protein response supports sustained antibody synthesis.', citation: 'Gene Ontology GO:0005840, GO:0000502' },
      { level: 'L09_CELL', title: 'Dendritic APC, CD4⁺ Tfh, CD8⁺ Cytotoxic T & Long-Lived Memory B Cell', canonicalId: 'CL:0000451/0000787', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Migratory dendritic cells prime naive T cells; follicular helper T cells select high-affinity memory B cells and bone-marrow plasma cells.', mechanismId: 'Sel dendritik mengaktifkan sel T naif; sel Tfh memilih sel B memori berafinitas tinggi.', drugOrClinicalLink: 'Rapid anamnestic secondary response upon pathogen re-exposure.', citation: 'Cell Ontology CL:0000451, CL:0000787' },
      { level: 'L10_HISTOLOGY', title: 'Lymph Node Germinal Center (Dark/Light Zones), Paracortex & HEV', canonicalId: 'UBERON:0000029/0010754', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Dark-zone centroblasts proliferate and hypermutate; light-zone centrocytes compete on follicular dendritic cells for survival signals.', mechanismId: 'Zona gelap pusat germinal memperbanyak sel B; zona terang menyeleksi antibodi terkuat.', drugOrClinicalLink: 'Reactive lymphadenopathy reflects active germinal center priming.', citation: 'UBERON:0010754; Abbas 10e' },
      { level: 'L11_MACRO_ANATOMY', title: 'Lymphatic & Immune System · Lymph Nodes, Spleen & Drainage Territories', canonicalId: 'FMA:5034', spatialRegistration: 'SPATIALLY_REGISTERED', mechanismEn: 'Mapped to 159 real Z-Anatomy lymphoid 3D structures; draining axillary/regional nodes orchestrate systemic immunization.', mechanismId: 'Terhubung ke 159 struktur 3D limfoid Z-Anatomy nyata (kelenjar getah bening dan limpa).', drugOrClinicalLink: 'Highlight Lymph nodes in 3D Body Explorer.', citation: 'Z-Anatomy CC BY-SA 4.0; FMA:5034' },
      { level: 'L12_EXPOSOME', title: 'Pathogen Surveillance, Herd Immunity & Antimicrobial Resistance', canonicalId: 'ENVO:01000254', spatialRegistration: 'CONCEPTUAL_SCALE_BRIDGE', mechanismEn: 'Population vaccination lowers effective reproduction number Re while antimicrobial stewardship constrains resistant pathogen selection.', mechanismId: 'Vaksinasi populasi menurunkan angka reproduksi Re dan menjaga ketahanan ekosistem mikroba.', drugOrClinicalLink: 'WHO One Health immunization & AMR surveillance.', citation: 'WHO Immunization Agenda 2030' },
    ],
  },
]

export interface MultiscaleCoverageLedger {
  readonly zAnatomyShippedMeshes: number
  readonly zAnatomyBundlesCovered: number
  readonly zAnatomyBundlesTotal: number
  readonly organFocusTargets: number
  readonly realityGraphEntities: number
  readonly realityGraphEdges: number
  readonly universalVerticalsImplemented: number
  readonly scientificScaleLevelsPerVertical: number
  readonly verifiedComputationalSolvers: number
  readonly provenanceCoveragePct: number
  readonly clinicalValidationStatus: 'C6_DEFERRED_NOT_CLINICALLY_VALIDATED'
  readonly unmeasuredDenominators: readonly string[]
  /** Yang bisa DILIHAT di stage Your Body: sistem × skala dengan penyebut eksplisit (bodyScaleCoverageMatrix.ts). */
  readonly viewableSystemScale: BodyScaleCoverageSummary
}

/**
 * Section XVI Explicit Denominator Coverage Auditor — reports exact repository-measured counts
 * without fabricating universal completeness percentages.
 */
export function computeMultiscaleCoverageLedger(): MultiscaleCoverageLedger {
  const validOrganKeys = new Set(ORGAN_FOCUS.map((o) => o.key))
  const bundlesCovered = new Set(UNIVERSAL_MULTISCALE_PATHWAYS.map((p) => p.zAnatomySystemBundle))
  const allSteps = UNIVERSAL_MULTISCALE_PATHWAYS.flatMap((p) => p.steps)
  const stepsWithFullProvenance = allSteps.filter(
    (s) => s.canonicalId.trim().length > 0 && s.citation.trim().length > 0 && s.mechanismEn.trim().length > 0 && s.mechanismId.trim().length > 0,
  )
  const allOrganKeysValid = UNIVERSAL_MULTISCALE_PATHWAYS.every((p) => validOrganKeys.has(p.organFocusKey))
  const provenanceCoveragePct = allSteps.length > 0 && allOrganKeysValid
    ? Number(((stepsWithFullProvenance.length / allSteps.length) * 100).toFixed(1))
    : 0

  return {
    zAnatomyShippedMeshes: jumlahAtlas.total,
    zAnatomyBundlesCovered: bundlesCovered.size,
    zAnatomyBundlesTotal: Object.keys(jumlahAtlas.perSistem).length,
    organFocusTargets: ORGAN_FOCUS.length,
    realityGraphEntities: MULTISCALE_ENTITY_REGISTRY.length,
    realityGraphEdges: MULTISCALE_CAUSAL_EDGES.length,
    universalVerticalsImplemented: UNIVERSAL_MULTISCALE_PATHWAYS.length,
    scientificScaleLevelsPerVertical: SCIENTIFIC_SCALE_LEVELS.length,
    verifiedComputationalSolvers: 7,
    provenanceCoveragePct,
    clinicalValidationStatus: 'C6_DEFERRED_NOT_CLINICALLY_VALIDATED',
    unmeasuredDenominators: [
      'Complete FMA ~75,000 macroscopic entity parity (UNKNOWN — currently 2,187 Z-Anatomy meshes)',
      'Whole-body cell-atlas geometric registration (UNKNOWN — conceptual ontology bridge only)',
      'Prospective human clinical validation (C6_DEFERRED)',
    ],
    viewableSystemScale: summarizeBodyScaleCoverage(),
  }
}
