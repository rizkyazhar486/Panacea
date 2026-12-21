// Whole-body anatomical coverage registry: 13 systems, 10 multiscale rungs, sex/age cohorts,
// and cited scientific quantum schematics. Never substitutes adult male geometry for female,
// pediatric, pregnant, or older-adult cohorts; explicitly marks gaps and schematics.

export type CoverageStatus = '3d-terverifikasi' | 'skema' | 'kosong' | 'izin-belum-jelas'
export type MultiscaleRungId = 'tubuh' | 'sistem' | 'organ' | 'suborgan' | 'jaringan' | 'sel' | 'organel' | 'molekul-dna' | 'unsur-ion' | 'skema-kuantum'
export type SystemId = 'skeletal' | 'muscular' | 'nervous' | 'cardiovascular' | 'respiratory' | 'digestive-hepatobiliary' | 'urinary' | 'endocrine' | 'hematological' | 'immune-lymphatic' | 'integumentary' | 'reproductive' | 'sensory'

export interface MultiscalePathRung {
  readonly id: MultiscaleRungId; readonly order: number; readonly label: string; readonly typicalSize: string
  readonly status: CoverageStatus; readonly assetSummary: string
  readonly truthClass: '3d-reference' | 'em-specimen' | 'crystal-structure' | 'scientific-schematic'
  readonly targetRoute: '/body-explorer' | '/body-exposure'
  readonly targetTab?: 'layers' | 'organs' | 'sel' | 'molekul' | 'genomik' | 'vertikal-molekuler'
}

export interface WholeBodySystemRecord {
  readonly id: SystemId; readonly label: string
  readonly macroStatus: CoverageStatus; readonly suborganStatus: CoverageStatus
  readonly microStatus: CoverageStatus; readonly molecularQuantumStatus: CoverageStatus
  readonly verified3dAssets: readonly string[]; readonly defaultCloseUpId: string | null
  readonly fullBodyLayer: 'surface' | 'skeletal' | 'muscular' | 'cardiovascular' | 'nervous' | 'visceral' | 'lymphoid'
  readonly crossScaleBridge: string; readonly openGaps: string
}

export interface SexAgeCohortRecord {
  readonly id: string; readonly label: string; readonly status: CoverageStatus
  readonly structures: number; readonly source: string; readonly gapNote: string
}

export interface QuantumRepresentation {
  readonly id: 'heme-fe-o2' | 'dna-hbond' | 'hormone-disulfide' | 'atp-hydrolysis'
  readonly title: string; readonly systemIds: readonly SystemId[]
  readonly linkedSpecimenId: 'hemoglobin' | 'dna' | 'insulin' | 'actin'
  readonly mechanism: string; readonly physicalScale: string; readonly truthClass: 'scientific-schematic'
  readonly boundaryNote: string; readonly citationLabel: string; readonly citationPmid: string
}

export const MULTISCALE_PATH_RUNGS: readonly MultiscalePathRung[] = [
  { id: 'tubuh', order: 1, label: 'Tubuh utuh', typicalSize: '≈1,7 m', status: '3d-terverifikasi', assetSummary: 'Z-Anatomy 7 lapisan (public/anatomy/*.glb) & matriks usia/jenis kelamin (public/bodyexposure/)', truthClass: '3d-reference', targetRoute: '/body-explorer', targetTab: 'layers' },
  { id: 'sistem', order: 2, label: 'Sistem organ', typicalSize: '0,2–1,5 m', status: '3d-terverifikasi', assetSummary: '22 modul atlas sistem (public/atlas/*.glb) + isolasi 7 lapisan sistem tubuh', truthClass: '3d-reference', targetRoute: '/body-explorer', targetTab: 'layers' },
  { id: 'organ', order: 3, label: 'Organ', typicalSize: '3–30 cm', status: '3d-terverifikasi', assetSummary: '20 potongan organ BodyParts3D 4.0 + HuBMAP + Z-Anatomy di public/organs-atlas/ & public/atlas/', truthClass: '3d-reference', targetRoute: '/body-explorer', targetTab: 'organs' },
  { id: 'suborgan', order: 4, label: 'Suborgan', typicalSize: '0,2–5 cm', status: '3d-terverifikasi', assetSummary: 'Duktus pankreas, batang otak-limbik, segmen usus, lobus timus, vesikula seminalis, saraf orbita, gigi', truthClass: '3d-reference', targetRoute: '/body-explorer', targetTab: 'organs' },
  { id: 'jaringan', order: 5, label: 'Jaringan', typicalSize: '≈100 µm', status: '3d-terverifikasi', assetSummary: 'FIB-SEM jaringan hati OpenOrganelle (public/scale/tissue-liver.glb, CC BY 4.0); jaringan lain masih skema/kosong', truthClass: 'em-specimen', targetRoute: '/body-explorer', targetTab: 'vertikal-molekuler' },
  { id: 'sel', order: 6, label: 'Sel', typicalSize: '≈20 µm', status: '3d-terverifikasi', assetSummary: 'Makrofag FIB-SEM 5 organel OpenOrganelle (public/scale/cell-macrophage.glb, CC BY 4.0) + Cell Lab', truthClass: 'em-specimen', targetRoute: '/body-explorer', targetTab: 'sel' },
  { id: 'organel', order: 7, label: 'Organel', typicalSize: '≈1 µm', status: '3d-terverifikasi', assetSummary: 'Jejaring mitokondria FIB-SEM OpenOrganelle (public/scale/mitochondrion.glb, CC BY 4.0) + Cell Lab', truthClass: 'em-specimen', targetRoute: '/body-explorer', targetTab: 'sel' },
  { id: 'molekul-dna', order: 8, label: 'DNA/RNA & molekul', typicalSize: '3–7 nm', status: '3d-terverifikasi', assetSummary: 'Struktur kristal X-ray RCSB PDB (CC0 1.0): 4HHB hemoglobin, 1BNA DNA, 3I40 insulin, 1ATN aktin', truthClass: 'crystal-structure', targetRoute: '/body-explorer', targetTab: 'molekul' },
  { id: 'unsur-ion', order: 9, label: 'Unsur & ion', typicalSize: '≈0,1 nm', status: '3d-terverifikasi', assetSummary: 'Koordinat atom & radius van der Waals CPK (public/scale/elements.json: C, H, N, O, P, S, Fe)', truthClass: 'crystal-structure', targetRoute: '/body-explorer', targetTab: 'molekul' },
  { id: 'skema-kuantum', order: 10, label: 'Skema kuantum', typicalSize: '0,01–0,1 nm', status: 'skema', assetSummary: 'Representasi ilmiah orbital Fe²⁺–O₂, transfer elektron mitokondria, antarmuka hormon, dan hidrolisis ATP (bukan rekaman pasien)', truthClass: 'scientific-schematic', targetRoute: '/body-explorer', targetTab: 'vertikal-molekuler' },
]

export const WHOLE_BODY_SYSTEM_COVERAGE: readonly WholeBodySystemRecord[] = [
  { id: 'skeletal', label: 'Rangka & sendi', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['anatomy/skeletal.glb', 'atlas/ortopedi.glb', 'atlas/lutut.glb', 'organs-atlas/dentition.glb'], defaultCloseUpId: 'dentition', fullBodyLayer: 'skeletal', crossScaleBridge: 'Tulang & sendi → osteosit/matriks hidroksiapatit (skema) → kolagen & Ca²⁺/PO₄³⁻', openGaps: 'Histologi 3D kanal Havers & lempeng pertumbuhan pediatrik belum berupa mesh EM; ICRP pediatrik masih makro.' },
  { id: 'muscular', label: 'Otot & biomekanika', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['anatomy/muscular.glb', 'scale/actin-1atn.json'], defaultCloseUpId: null, fullBodyLayer: 'muscular', crossScaleBridge: 'Otot rangka → sarkomer (skema) → mitokondria EM → aktin PDB 1ATN → hidrolisis ATP (skema kuantum)', openGaps: 'Otot tubuh utuh perempuan (Visible Human Female) masih parsial (4 otot di HuBMAP, otot pelvis-kaki di VHF Denver CT).' },
  { id: 'nervous', label: 'Saraf pusat & tepi', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['anatomy/nervous.glb', 'atlas/neurologi.glb', 'atlas/medula-spinalis.glb', 'organs-atlas/brainstem-limbic.glb', 'organs-atlas/orbital-nerves.glb', 'organs-atlas/optic-pathway.glb'], defaultCloseUpId: 'brainstem-limbic', fullBodyLayer: 'nervous', crossScaleBridge: 'Otak & batang otak → hipotalamus–hipofisis → neuron/sinapsis (skema) → kanal ion Na⁺/K⁺/Ca²⁺', openGaps: 'Korteks serebri terpisah per girus sebagai GLB khusus & mesh EM neuron manusia belum terpasang.' },
  { id: 'cardiovascular', label: 'Kardiovaskular', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['anatomy/cardiovascular.glb', 'atlas/jantung-ruang.glb', 'cardio/cardio.glb', 'scale/hemoglobin-4hhb.json'], defaultCloseUpId: 'jantung-ruang', fullBodyLayer: 'cardiovascular', crossScaleBridge: 'Jantung & arteri → kardiomiosit/endotel (skema) → mitokondria EM → aktin 1ATN & hemoglobin 4HHB → orbital Fe²⁺–O₂', openGaps: 'Katup jantung beranimasi klinis tervalidasi & mikrokapiler 3D belum terverifikasi.' },
  { id: 'respiratory', label: 'Pernapasan', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['anatomy/visceral.glb', 'atlas/paru.glb', 'atlas/respirasi.glb', 'organs-atlas/larynx.glb', 'organs-atlas/pharynx.glb', 'organs-atlas/nasal-septum.glb'], defaultCloseUpId: 'paru', fullBodyLayer: 'visceral', crossScaleBridge: 'Paru & bronkus → membran alveolus-kapiler (skema) → difusi O₂/CO₂ → hemoglobin 4HHB → orbital Fe²⁺–O₂', openGaps: 'Mesh EM epitel alveolar manusia belum ada; usia dan jenis kelamin model paru Z-Anatomy belum terverifikasi.' },
  { id: 'digestive-hepatobiliary', label: 'Pencernaan & hepatobilier', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: '3d-terverifikasi', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['anatomy/visceral.glb', 'atlas/bilier.glb', 'atlas/gastro.glb', 'organs-atlas/stomach.glb', 'organs-atlas/gallbladder.glb', 'organs-atlas/pancreas-ducts.glb', 'organs-atlas/intestinal-tract.glb'], defaultCloseUpId: 'intestinal-tract', fullBodyLayer: 'visceral', crossScaleBridge: 'Saluran cerna & pankreas–bilier → jaringan hati EM (tissue-liver.glb) → mitokondria EM → insulin 3I40 & DNA 1BNA', openGaps: 'Sekum & kolon sigmoid terpisah tidak tersedia di is_a BodyParts3D 4.0; jaringan EM masih berasal dari hati mencit.' },
  { id: 'urinary', label: 'Kemih & ginjal', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['anatomy/visceral.glb', 'atlas/nefrologi.glb', 'atlas/urogenital.glb', 'organs-atlas/bladder.glb'], defaultCloseUpId: 'nefrologi', fullBodyLayer: 'visceral', crossScaleBridge: 'Ginjal & ureter → nefron/glomerulus (skema) → transporter Na⁺/K⁺/HCO₃⁻ & regulasi RAAS', openGaps: 'Mesh 3D nefron/podosit dari mikroskopi belum tersedia.' },
  { id: 'endocrine', label: 'Endokrin & hormon lintas skala', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['atlas/tiroid.glb', 'atlas/endokrin.glb', 'organs-atlas/pancreas-ducts.glb', 'organs-atlas/brainstem-limbic.glb', 'organs-atlas/pituitary.glb', 'organs-atlas/adrenal.glb', 'scale/insulin-3i40.json'], defaultCloseUpId: 'pancreas-ducts', fullBodyLayer: 'visceral', crossScaleBridge: 'Poros hipotalamus–hipofisis–tiroid/adrenal & pankreas → pulau Langerhans (skema) → sel beta → insulin 3I40 → ikatan disulfida & reseptor (skema kuantum)', openGaps: 'Struktur kristal hormon T3/T4 & kortisol-reseptor belum dibundel ke public/scale/ (hanya insulin 3I40 yang 3D kristal).' },
  { id: 'hematological', label: 'Darah & hematologi', macroStatus: 'skema', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['organs-atlas/spleen.glb', 'scale/hemoglobin-4hhb.json'], defaultCloseUpId: 'spleen', fullBodyLayer: 'cardiovascular', crossScaleBridge: 'Sirkulasi & limpa → sumsum tulang & eritrosit (skema) → hemoglobin PDB 4HHB (CC0 1.0) → koordinasi Fe²⁺–O₂ (skema kuantum)', openGaps: 'Mesh 3D eritrosit/trombosit/sumsum tulang dari mikroskopi belum dibundel; komponen seluler darah masih skema.' },
  { id: 'immune-lymphatic', label: 'Imun & limfatik lintas skala', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: '3d-terverifikasi', molecularQuantumStatus: '3d-terverifikasi', verified3dAssets: ['anatomy/lymphoid.glb', 'atlas/imunologi.glb', 'organs-atlas/thymus.glb', 'organs-atlas/spleen.glb', 'scale/cell-macrophage.glb', 'scale/dna-1bna.json'], defaultCloseUpId: 'thymus', fullBodyLayer: 'lymphoid', crossScaleBridge: 'Timus, limpa & jejaring limfe → kelenjar getah bening (bodyexposure module) → makrofag FIB-SEM 5 organel (cell-macrophage.glb) → mitokondria EM → DNA 1BNA', openGaps: 'Duktus torasikus & tonsil terpisah tidak hadir di paket is_a BodyParts3D 4.0; antibodi/MHC PDB belum dibundel ke public/scale/.' },
  { id: 'integumentary', label: 'Kulit & integumen', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['anatomy/surface.glb', 'atlas/kulit.glb'], defaultCloseUpId: 'kulit', fullBodyLayer: 'surface', crossScaleBridge: 'Permukaan kulit & lapisan dermis–hipodermis → keratinosit & barier lipid (skema, lanjutan di PR #3336) → keratin & seramida', openGaps: 'PR #3336 (visual lapisan kulit & puting) masih draft terpisah; mikroskopi 3D folikel rambut belum ada.' },
  { id: 'reproductive', label: 'Reproduksi (perempuan & laki-laki)', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['atlas/obgin.glb', 'atlas/payudara.glb', 'organs-atlas/male-reproductive.glb', 'organs-atlas/prostate.glb', 'organs-atlas/testis.glb'], defaultCloseUpId: 'obgin', fullBodyLayer: 'visceral', crossScaleBridge: 'Pelvis perempuan (HuBMAP VH_Female) & traktus reproduksi laki-laki (BodyParts3D 4.0) → poros HPG → gamet (skema) → DNA 1BNA', openGaps: 'Model anatomi kehamilan (HUMAN.PREGNANT) masih KOSONG (ICRP pregnant phantom belum rilis); jangan memakai model pria atau non-hamil sebagai pengganti.' },
  { id: 'sensory', label: 'Indera (mata, telinga, hidung, lidah)', macroStatus: '3d-terverifikasi', suborganStatus: '3d-terverifikasi', microStatus: 'skema', molecularQuantumStatus: 'skema', verified3dAssets: ['anatomy/sensory.glb', 'atlas/telinga.glb', 'atlas/mata.glb', 'organs-atlas/eye.glb', 'organs-atlas/optic-pathway.glb', 'organs-atlas/orbital-nerves.glb', 'organs-atlas/nasal-septum.glb'], defaultCloseUpId: 'telinga', fullBodyLayer: 'nervous', crossScaleBridge: 'Bola mata, saraf optik/orbita & telinga tengah–dalam → fotoreseptor retina & sel rambut koklea (skema) → transduksi foton/mekanik', openGaps: 'Reseptor olfaktorius & papila pengecap 3D mikroskopis masih skema.' },
]

export const SEX_AGE_COHORT_COVERAGE: readonly SexAgeCohortRecord[] = [
  { id: 'adult-male', label: 'Laki-laki dewasa', status: '3d-terverifikasi', structures: 3877, source: 'Z-Anatomy / BodyParts3D 4.0 (CC BY-SA 4.0 / 2.1 JP) + ICRP 145 (93)', gapNote: 'Tidak mewakili anatomi reproduksi perempuan, anak, atau lansia.' },
  { id: 'adult-female', label: 'Perempuan dewasa', status: '3d-terverifikasi', structures: 841, source: 'HuBMAP VH_Female (CC BY 4.0) + ICRP 145 (93) + VHF Denver CT (190) + atlas/obgin.glb & payudara.glb', gapNote: 'Cakupan parsial: otot tubuh atas & wajah belum selengkap Z-Anatomy pria; tidak diganti diam-diam dengan model pria.' },
  { id: 'pregnant', label: 'Ibu hamil', status: 'kosong', structures: 0, source: 'Belum ada sumber terbuka rilis (ICRP pregnant phantom masih konsultasi publik)', gapNote: 'GAP TERBUKA: dilarang mengganti dengan model dewasa non-hamil.' },
  { id: 'fetus', label: 'Janin (25–28 minggu)', status: '3d-terverifikasi', structures: 14, source: 'SVRTK Fetal MRI Atlas (CC0 1.0 / CC BY 4.0)', gapNote: 'Parsial: hanya 14 organ viseral (tanpa rangka, otak, jantung, usus).' },
  { id: 'pediatric-neonate-infant', label: 'Neonatus & bayi (0–1 th)', status: 'izin-belum-jelas', structures: 424, source: 'ICRP 156 pediatric phantoms M/F', gapNote: 'Model 3D ditahan sampai izin distribusi terverifikasi. Cakupan makro organ; skala mikro & fontanel rinci belum tersedia.' },
  { id: 'pediatric-toddler', label: 'Batita (2–3 th)', status: 'kosong', structures: 0, source: 'Tidak ada dataset terbuka tervalidasi; penskalaan dari dewasa dilarang', gapNote: 'GAP TERBUKA: interpolasi geometri antar-usia dilarang.' },
  { id: 'pediatric-child-adolescent', label: 'Anak (5 & 10 th) & remaja (15 th)', status: 'izin-belum-jelas', structures: 776, source: 'ICRP 156 pediatric phantoms M/F (5y, 10y, 15y)', gapNote: 'Model 3D ditahan sampai izin distribusi terverifikasi. Cakupan makro organ/tulang; detail lempeng epifisis suborgan belum dimodelkan.' },
  { id: 'older-adult', label: 'Lansia (perempuan & laki-laki)', status: '3d-terverifikasi', structures: 2, source: 'TotalSegmentator TSD older adult cohorts (public/bodyexposure/tsd_*)', gapNote: 'Cakupan parsial (dua individu referensi CT, bukan atlas lengkap seluruh sistem).' },
]

export const QUANTUM_REPRESENTATIONS: readonly QuantumRepresentation[] = [
  { id: 'heme-fe-o2', title: 'Koordinasi Orbital-d Fe²⁺–O₂ pada Gugus Heme', systemIds: ['cardiovascular', 'respiratory', 'hematological'], linkedSpecimenId: 'hemoglobin', mechanism: 'Ion besi fero (Fe²⁺) di pusat cincin porfirin berikatan reversibel dengan O₂ melalui transfer muatan parsial orbital d–π*; perubahan spin Fe²⁺ menarik histidin proksimal dan memicu transisi kooperatif T↔R antar-subunit hemoglobin.', physicalScale: '≈0,18 nm (panjang ikatan Fe–O)', truthClass: 'scientific-schematic', boundaryNote: 'Representasi ilmiah mekanika kuantum buku rujukan — bukan pengukuran atau rekaman dari pasien.', citationLabel: 'Rhodes, Denault & Varacallo — Physiology, Oxygen Transport', citationPmid: '30855920' },
  { id: 'dna-hbond', title: 'Transfer Elektron & Gradien Proton Kemiosmotik Mitokondria', systemIds: ['immune-lymphatic', 'reproductive', 'endocrine'], linkedSpecimenId: 'dna', mechanism: 'Transfer elektron sepanjang rantai respirasi mendorong pemompaan proton lintas membran dalam mitokondria, menciptakan gradien elektrokimia yang menggerakkan fosforilasi ADP menjadi ATP serta sintesis asam nukleat seluler.', physicalScale: '≈0,2–0,3 nm (jarak transfer elektron & ikatan H)', truthClass: 'scientific-schematic', boundaryNote: 'Representasi ilmiah biofisika kuantum & kemiosmosis — bukan pengukuran pasien.', citationLabel: 'Mitchell P — Coupling of phosphorylation to electron and hydrogen transfer', citationPmid: '13771349' },
  { id: 'hormone-disulfide', title: 'Pelipatan Disulfida & Sinyal Reseptor Hormon Peptida', systemIds: ['endocrine', 'digestive-hepatobiliary'], linkedSpecimenId: 'insulin', mechanism: 'Jembatan disulfida kovalen (S–S) dan permukaan elektrostatik hormon peptida (seperti insulin/IGF-I) memungkinkan pengikatan spesifik pada domain ekstraseluler reseptor tirosin kinase untuk memicu kaskade sinyal intraseluler.', physicalScale: '≈0,205 nm (panjang ikatan kovalen S–S)', truthClass: 'scientific-schematic', boundaryNote: 'Representasi ilmiah struktur hormon — bukan simulasi dosis klinis atau kadar hormon pasien.', citationLabel: 'Melmed et al. — IGF-I receptor signalling', citationPmid: '8701079' },
  { id: 'atp-hydrolysis', title: 'Hidrolisis Ikatan Fosfoanhidrida γ-ATP & Jembatan Silang Aktin', systemIds: ['muscular', 'cardiovascular', 'nervous'], linkedSpecimenId: 'actin', mechanism: 'Pemutusan nukleofilik gugus γ-fosfat pada kompleks Mg²⁺–ATP menurunkan tolakan elektrostatik antar-fosfat dan melepaskan energi bebas yang mendorong konformasi kepala miosin pada filamen aktin selama kopling eksitasi–kontraksi.', physicalScale: '≈0,16 nm (ikatan P–O terminal)', truthClass: 'scientific-schematic', boundaryNote: 'Representasi ilmiah bioenergetika sel — bukan pengukuran metabolisme pasien.', citationLabel: 'Bolaños & Calderón — Excitation-contraction coupling in mammalian skeletal muscle', citationPmid: '36117698' },
]

export function summarizeWholeBodyCoverage() {
  const countBy = (items: readonly { status: CoverageStatus }[]) => ({
    verified3d: items.filter((i) => i.status === '3d-terverifikasi').length,
    schematic: items.filter((i) => i.status === 'skema').length,
    empty: items.filter((i) => i.status === 'kosong').length,
    licenseUnclear: items.filter((i) => i.status === 'izin-belum-jelas').length,
  })
  return {
    systemsTotal: WHOLE_BODY_SYSTEM_COVERAGE.length,
    systemsMacro: countBy(WHOLE_BODY_SYSTEM_COVERAGE.map((s) => ({ status: s.macroStatus }))),
    systemsSuborgan: countBy(WHOLE_BODY_SYSTEM_COVERAGE.map((s) => ({ status: s.suborganStatus }))),
    rungsTotal: MULTISCALE_PATH_RUNGS.length, rungs: countBy(MULTISCALE_PATH_RUNGS),
    cohortsTotal: SEX_AGE_COHORT_COVERAGE.length, cohorts: countBy(SEX_AGE_COHORT_COVERAGE),
    quantumRepresentations: QUANTUM_REPRESENTATIONS.length,
  }
}
