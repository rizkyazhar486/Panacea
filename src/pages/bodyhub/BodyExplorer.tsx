import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, SectionTitle } from '../../components/ui'
import { Fold } from '../../shared/ui/Fold'
import { foldsOpenForSession } from '../../shared/ui/foldsPreference'
import { openFoldsAround } from '../../shared/ui/openFolds'
import { IconActivity, IconSearch, IconStethoscope } from '../../components/icons'
import { api, type OntologyTerm, type DrugLabelInfo, type AnatomyImage, type ImageKind } from '../../lib/api'
import { explainBodyRegion, explainDrug } from '../../lib/ai'
import { useStore } from '../../lib/store'
import jumlahAtlas from '../../data/jumlahAtlas.json'
import { CariStrukturCepat } from '../../components/CariStrukturCepat'
import { Body3D, ANATOMY_LAYERS, RENDER_MODES, CT_WINDOWS, MOTION_OFF, MOTION_REST, MOTION_EXERCISE, type AnatomyLayer, type RenderMode, type SlicePlane, type MotionState } from '../../components/Body3D'
import { FeatureErrorBoundary } from '../../components/FeatureErrorBoundary'
import { WORKOUT_MUSCLE_GROUPS } from '../../lib/workoutMuscles'
import { TISSUE_TYPES, TISSUE_SUBTYPES, ORGAN_SYSTEMS, BODY_REGIONS, IMAGE_ONLY_STRUCTURES, type AnatomyEntry } from '../../lib/anatomyHierarchy'
import { ORGAN_FOCUS } from '../../lib/organFocus'
import { kalimatPertama, penjelasanTertulis } from '../../lib/explainFallback'
import { daftarModelRujukan, modelRujukan, barisAsal, type OrganModel } from '../../lib/organModels'
import { factForReferenceOrgan, factForSelectedPart } from '../../domains/body-exposure/data/referenceOrganFacts'
import type { SelectedOrganPartInfo } from '../../components/OrganModel3D'
import { jenisDariNamaStruktur } from '../../domains/body-exposure/engine/jenisStruktur'
import { kunciMilikOrgan } from '../../domains/body-exposure/engine/faktaMilikOrgan'
import { IconChevronRight } from '../../components/icons'
import { lazy, Suspense } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// Bagian berat dimuat saat dibuka saja — pengguna yang cuma memutar model 3D
// tidak perlu ikut mengunduh tabel fisiologi dan pencarian obat.
const HemodinamikPanel = lazy(() => import('./HemodinamikPanel').then((m) => ({ default: m.HemodinamikPanel })))
const NefronPanel = lazy(() => import('./NefronPanel').then((m) => ({ default: m.NefronPanel })))
const AsamBasaPanel = lazy(() => import('./AsamBasaPanel').then((m) => ({ default: m.AsamBasaPanel })))
const FarmakodinamikPanel = lazy(() => import('./FarmakodinamikPanel').then((m) => ({ default: m.FarmakodinamikPanel })))
const DialisisPanel = lazy(() => import('./DialisisPanel').then((m) => ({ default: m.DialisisPanel })))
const GasAlveolarPanel = lazy(() => import('./GasAlveolarPanel').then((m) => ({ default: m.GasAlveolarPanel })))
const DifusiPanel = lazy(() => import('./DifusiPanel').then((m) => ({ default: m.DifusiPanel })))
const InderaPanel = lazy(() => import('./InderaPanel').then((m) => ({ default: m.InderaPanel })))
const TermoregulasiPanel = lazy(() => import('./TermoregulasiPanel').then((m) => ({ default: m.TermoregulasiPanel })))
const WilayahAbdomenPanel = lazy(() => import('./WilayahAbdomenPanel').then((m) => ({ default: m.WilayahAbdomenPanel })))
const KerangkaPanel = lazy(() => import('./KerangkaPanel').then((m) => ({ default: m.KerangkaPanel })))
const ArteriPanel = lazy(() => import('./ArteriPanel').then((m) => ({ default: m.ArteriPanel })))
const LimfePanel = lazy(() => import('./LimfePanel').then((m) => ({ default: m.LimfePanel })))
const VentilasiMembranPanel = lazy(() => import('./VentilasiMembranPanel').then((m) => ({ default: m.VentilasiMembranPanel })))
const VentilasiSegmenPanel = lazy(() => import('./VentilasiSegmenPanel').then((m) => ({ default: m.VentilasiSegmenPanel })))
const KelenjarSaluranPanel = lazy(() => import('./KelenjarSaluranPanel').then((m) => ({ default: m.KelenjarSaluranPanel })))
const HumanSexualReproductivePhysiologyLab = lazy(() => import('./HumanSexualReproductivePhysiologyLab'))
const TuasSendiPanel = lazy(() => import('./TuasSendiPanel').then((m) => ({ default: m.TuasSendiPanel })))
const LokalisasiLesiPanel = lazy(() => import('./LokalisasiLesiPanel').then((m) => ({ default: m.LokalisasiLesiPanel })))
const PhysiologySection = lazy(() => import('./PhysiologySection'))
const DrugSection = lazy(() => import('./DrugSection'))
const DiseaseSection = lazy(() => import('./DiseaseSection'))
const OrganDossier = lazy(() => import('./OrganDossier'))
const OrganModel3D = lazy(() => import('../../components/OrganModel3D'))
const WholeBodyCoveragePanel = lazy(() =>
  import('../../domains/body-exposure/ui/WholeBodyCoveragePanel').then((m) => ({ default: m.WholeBodyCoveragePanel })),
)

function OrganDekat({ organ, onPartChange }: { organ: OrganModel; onPartChange?: (part: SelectedOrganPartInfo | null) => void }) {
  return (
    <div className="absolute inset-0">
      <Suspense fallback={<p className="px-3 py-2 text-xs text-neutral-300">Opening the reference organ…</p>}>
        <OrganModel3D guidedStudy={organ.id === 'nefrologi' || organ.id === 'paru'} organ={organ} onPartChange={onPartChange} tinggiClass="h-full" />
      </Suspense>
    </div>
  )
}
const SimulatorSection = lazy(() => import('./SimulatorSection'))
// Ruang kardiovaskular: figur pembuluh tersendiri dengan aliran dan lesi, jadi
// dimuat hanya ketika tabnya dibuka — GLB-nya 3,6 MB.
const CardioLab = lazy(() => import('./CardioLab'))
// Ruang spesialisasi: dua belas modul anatomi bernama, dimuat per modul.
const SpecialtyLab = lazy(() => import('./SpecialtyLab'))
// Ruang molekul: geometri 3D obat, dibangkitkan RDKit dan diperiksa rumusnya.
const MolecularLab = lazy(() => import('./MolecularLab'))
// Ruang genomika: varian klinis, alat urutan, perancang CRISPR, dan jalur sinyal.
const GenomicsLab = lazy(() => import('./GenomicsLab'))
const AlphaGenomeAtlas = lazy(() => import('./AlphaGenomeAtlas'))
const VertikalMolekulerPanel = lazy(() => import('./VertikalMolekulerPanel').then((m) => ({ default: m.VertikalMolekulerPanel })))
const PencitraanVolumetrikPanel = lazy(() => import('./PencitraanVolumetrikPanel').then((m) => ({ default: m.PencitraanVolumetrikPanel })))
// Ruang sel: organel dalam 3D dan biokimia yang berjalan di tiap kompartemen.
const CellLab = lazy(() => import('./CellLab'))
// Pencari struktur: 2.587 nama yang benar-benar ada di berkas geometrinya.
const StructureFinder = lazy(() => import('./StructureFinder'))
// Dua ruang ini sudah rampung tetapi tidak pernah dipasang ke tab mana pun,
// sehingga tidak ada satu pun cara membukanya dari dalam aplikasi.
const WholeBodyPrecisionLab = lazy(() => import('./WholeBodyPrecisionLab'))
const BiomedicalEngineLab = lazy(() => import('./BiomedicalEngineLab'))
// Ruang bedah: interactive simulation runtime + source-grounded surgical layers.
const SurgicalLab = lazy(() => import('./SurgicalLab'))
const WorkoutSimSection = lazy(() => import('./WorkoutSimSection'))
const BiomechanicsMotionLab = lazy(() => import('./BiomechanicsMotionLab'))

// ─────────────────────────────────────────────────────────────────────────────
// Body Explorer — model 3D anatomi NYATA (lihat Body3D.tsx untuk sumber data
// dan lisensinya). Tap satu struktur (tulang/otot/pembuluh/saraf/organ) atau
// pilih target latihan otot untuk mendapat istilah NYATA dari dua ontologi
// kedokteran gratis (Human Disease Ontology + Human Phenotype Ontology, lewat
// EBI OLS4 di server) beserta penjelasan bahasa awam yang WAJIB mengutip
// istilah itu (lihat groundingBlock di lib/ai.ts). Tidak ada lagi tampilan
// siluet 2D — itu gambar skematik, bukan anatomi nyata.
// ─────────────────────────────────────────────────────────────────────────────

/** "Rectus femoris muscle.l" -> "rectus femoris muscle" (buang penanda sisi
 *  kiri/kanan supaya query ke ontologi tidak kebanyakan kata). */
function toSearchTerm(rawName: string): string {
  return rawName.replace(/\.[lr]$/, '').replace(/^\(|\)$/g, '').toLowerCase()
}

// Satu "pil" pilihan. Semua tombol pilihan di halaman ini bentuknya sama —
// dulu tiap deret menulis ulang kelasnya sendiri, dan itu yang membuat
// halaman terasa ramai: bentuk yang sama tampil sedikit berbeda-beda.
function Chip({
  active, onClick, children, ariaLabel,
}: { active: boolean; onClick: () => void; children: React.ReactNode; ariaLabel?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={ariaLabel}
      className={`min-h-[34px] rounded-full border px-3 text-xs font-bold transition ${
        active
          ? 'border-brand bg-brand text-white'
          : 'border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300'
      }`}
    >
      {children}
    </button>
  )
}

// Empat deret pilihan (lapisan, otot, organ, referensi) dulu ditumpuk semua
// sekaligus, jadi viewer terdorong jauh ke atas layar dan halaman terasa
// panjang tanpa ujung. Sekarang keempatnya berbagi satu panel bertab: isinya
// tetap lengkap, yang terlihat sekaligus hanya satu.
// Satu model 3D, banyak cara memakainya. Semua tab di bawah berbagi viewer
// yang SAMA di atas layar: memilih otot latihan, organ, sistem faal, atau obat
// sama-sama menyorot struktur pada figur yang itu-itu juga. Itulah maksud
// "satu simulasi tubuh yang utuh" — bukan enam halaman yang saling menyebut,
// melainkan satu tubuh yang ditanyai dari enam sudut.
type PanelTab = 'hemodinamik' | 'nefron' | 'asam-basa' | 'farmakodinamik' | 'dialisis' | 'gas-alveolar' | 'indera' | 'termoregulasi' | 'difusi' | 'wilayah-abdomen' | 'kerangka' | 'arteri' | 'limfe' | 'kelenjar-saluran' | 'ventilasi' | 'ventilasi-membran' | 'lokalisasi' | 'tuas-sendi' | 'layers' | 'muscles' | 'workout-sim' | 'biomekanika' | 'organs' | 'physiology' | 'simulator' | 'cardio' | 'spesialisasi' | 'molekul' | 'genomik' | 'genom-alfa' | 'vertikal-molekuler' | 'pencitraan-volumetrik' | 'sel' | 'bedah' | 'cari' | 'presisi' | 'mesin' | 'drugs' | 'diseases' | 'reference'

import { kelompokUntuk, kelompokTerpakai, urutkanMenurutKelompok } from '../../lib/bodyExplorerTabGroups'
import { resolveLineageOrgan3d } from './lineageOrgan3d'

const PANEL_TABS: Array<{ key: PanelTab; label: string }> = [
  { key: 'layers', label: 'Layers' },
  { key: 'muscles', label: 'Muscles' },
  { key: 'workout-sim', label: 'Workout' },
  { key: 'biomekanika', label: 'Motion biomechanics' },
  { key: 'tuas-sendi', label: 'Joint levers' },
  { key: 'organs', label: 'Organs' },
  { key: 'physiology', label: 'Physiology' },
  { key: 'simulator', label: 'Simulator' },
  { key: 'lokalisasi', label: 'Localise a lesion' },
  { key: 'ventilasi', label: 'Segmental ventilation' },
  { key: 'hemodinamik', label: 'Oxygen delivery' },
  { key: 'nefron', label: 'Glomerular filtration' },
  { key: 'asam-basa', label: 'Acid–base' },
  { key: 'ventilasi-membran', label: 'Ventilation & membrane' },
  { key: 'farmakodinamik', label: 'Dose–response' },
  { key: 'dialisis', label: 'Dialysis kinetics' },
  { key: 'gas-alveolar', label: 'Alveolar gas' },
  { key: 'difusi', label: 'Diffusion limits' },
  { key: 'indera', label: 'Dioptres & decibels' },
  { key: 'termoregulasi', label: 'Heat balance' },
  { key: 'wilayah-abdomen', label: 'Abdominal regions' },
  { key: 'kerangka', label: 'Skeleton' },
  { key: 'arteri', label: 'Arterial territories' },
  { key: 'limfe', label: 'Lymphoid system' },
  { key: 'kelenjar-saluran', label: 'Glands & urinary tract' },
  { key: 'cardio', label: 'Cardio lab' },
  { key: 'spesialisasi', label: 'Specialty labs' },
  { key: 'molekul', label: 'Molecules' },
  { key: 'genomik', label: 'Genomics' },
  { key: 'genom-alfa', label: 'Genome atlas' },
  { key: 'vertikal-molekuler', label: 'Tissue → gene' },
  { key: 'pencitraan-volumetrik', label: 'DICOM → 3D' },
  { key: 'cari', label: 'Find structure' },
  { key: 'presisi', label: 'Whole-body precision' },
  { key: 'mesin', label: 'Biomedical engine' },
  { key: 'sel', label: 'Cell & metabolism' },
  { key: 'bedah', label: 'Surgery sim' },
  { key: 'drugs', label: 'Drugs' },
  { key: 'diseases', label: 'Diseases' },
  { key: 'reference', label: 'Study' },
]

const IMAGE_KINDS: Array<{ key: ImageKind; label: string }> = [
  { key: 'anatomy', label: 'Anatomy' },
  { key: 'xray', label: 'X-ray' },
  { key: 'ct', label: 'CT' },
  { key: 'mri', label: 'MRI' },
  { key: 'histology', label: 'Histology' },
  { key: 'pathology', label: 'Pathology' },
]

/** T1 dan T2 sama-sama mengambil citra MRI nyata — pembobotannya membedakan
 *  tampilan, bukan ada tidaknya arsipnya. */
function imageKindForMode(mode: RenderMode): ImageKind {
  if (mode === 'anatomy') return 'anatomy'
  if (mode === 'mriT1' || mode === 'mriT2') return 'mri'
  return mode
}

/**
 * Menampilkan penjelasan yang memakai penanda **tebal**.
 *
 * Sebelumnya teksnya dicetak mentah di satu <p>, sehingga "**What they do.**"
 * tampil apa adanya dengan bintangnya — penanda yang seharusnya menjadi
 * struktur justru menjadi sampah di layar. Penjelasan tertulis maupun balasan
 * model sama-sama memakai penanda ini, jadi keduanya perlu dirender.
 */
function Penjelasan({ teks }: { teks: string }) {
  return (
    <>
      {teks.split(/\n{2,}/).map((paragraf, i) => (
        <p key={i} className="text-sm leading-relaxed text-ink dark:text-white">
          {paragraf.split(/(\*\*[^*]+\*\*)/g).map((bagian, j) =>
            bagian.startsWith('**') && bagian.endsWith('**') ? (
              <strong key={j} className="font-bold">{bagian.slice(2, -2)}</strong>
            ) : (
              <span key={j}>{bagian}</span>
            ),
          )}
        </p>
      ))}
    </>
  )
}

function TermList({ title, terms }: { title: string; terms: OntologyTerm[] }) {
  if (!terms.length) return null
  return (
    <div>
      <div className="t-mikro font-bold uppercase tracking-wide text-neutral-500">{title}</div>
      <ul className="mt-1.5 space-y-1.5">
        {terms.map((t) => (
          <li key={t.id} className="rounded-xl bg-neutral-50 p-2.5 dark:bg-white/5">
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-bold text-ink dark:text-white">{t.label}</span>
              <span className="t-mikro shrink-0 font-mono text-neutral-400">{t.id}</span>
            </div>
            {t.description && <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">{t.description}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

// Satu kelompok hierarki anatomi (jaringan / sistem organ / region tubuh)
// sebagai <details> yang bisa dibuka-tutup -- native, tanpa JS tambahan untuk
// animasi buka-tutupnya, konsisten dengan gaya ringan aplikasi ini.
function HierarchyGroup({
  title, entries, onPick, onView3d,
}: {
  title: string
  entries: AnatomyEntry[]
  onPick: (entry: AnatomyEntry) => void
  onView3d: (layer: AnatomyLayer['key']) => void
}) {
  return (
    <details className="group rounded-xl border border-neutral-200 dark:border-white/10">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-sm font-bold text-ink dark:text-white">
        {title}
        <IconChevronRight size={16} className="text-neutral-400 transition-transform group-open:rotate-90" />
      </summary>
      <div className="space-y-1.5 border-t border-neutral-100 p-2.5 dark:border-white/5">
        {entries.map((e) => (
          <div key={e.key} className="rounded-lg bg-neutral-50 p-2.5 dark:bg-white/5">
            <div className="flex items-start justify-between gap-2">
              <button onClick={() => onPick(e)} className="min-w-0 flex-1 text-left">
                <div className="text-sm font-bold text-ink dark:text-white">{e.label}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-neutral-500">{e.description}</p>
              </button>
              {e.layer3d && (
                <button
                  onClick={() => onView3d(e.layer3d!)}
                  className="shrink-0 rounded-full border border-brand px-2.5 py-1 text-[10px] font-bold text-brand"
                >
                  View in 3D
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}

// Label kedalaman diseksi, mengikuti urutan KEDALAMAN di lib/dissection.
const DEPTH_LABELS = ['Intact', 'Skin off', 'Muscle open', 'Vessels shown', 'Nerves shown', 'Viscera open', 'Skeleton']

export function BodyExplorer() {
  const { state } = useStore()
  const [loading, setLoading] = useState(false)
  const [diseases, setDiseases] = useState<OntologyTerm[]>([])
  const [phenotypes, setPhenotypes] = useState<OntologyTerm[]>([])
  const [explanation, setExplanation] = useState('')
  const [selectedLabel, setSelectedLabel] = useState('')
  const [namaMentah, setNamaMentah] = useState<string | null>(null)

  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)

  const [layers, setLayers] = useState<Set<AnatomyLayer['key']>>(
    () => new Set(ANATOMY_LAYERS.filter((l) => l.defaultOn).map((l) => l.key)),
  )
  function toggleLayer(key: AnatomyLayer['key']) {
    setLayers((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const [activeWorkout, setActiveWorkout] = useState<string | null>(null)
  const [highlighted, setHighlighted] = useState<string[]>([])
  const [activeOrgan, setActiveOrgan] = useState<string | null>(null)
  const [focusKeywords, setFocusKeywords] = useState<string[] | null>(null)
  const [images, setImages] = useState<AnatomyImage[]>([])
  const [imagesLoading, setImagesLoading] = useState(false)
  const [imageKind, setImageKind] = useState<ImageKind>('anatomy')

  // Modalitas pencitraan untuk model 3D. Mengubahnya juga mengganti citra
  // NYATA yang ditampilkan di bawah kalau ada struktur yang sedang dipilih —
  // memilih "CT" lalu masih melihat foto anatomi berwarna akan membingungkan.
  const [renderMode, setRenderMode] = useState<RenderMode>('anatomy')
  const [searchParams] = useSearchParams()
  const requestedTabParam = searchParams.get('tab')
  const requestedFindingId = searchParams.get('findingId')
  const initialTab: PanelTab =
    requestedFindingId || requestedTabParam === 'pencitraan-volumetrik'
      ? 'pencitraan-volumetrik'
      : PANEL_TABS.some((t) => t.key === requestedTabParam)
        ? (requestedTabParam as PanelTab)
        : 'layers'
  const [panelTab, setPanelTab] = useState<PanelTab>(initialTab)
  useEffect(() => {
    if (requestedFindingId || requestedTabParam === 'pencitraan-volumetrik') {
      setPanelTab('pencitraan-volumetrik')
    } else if (requestedTabParam && PANEL_TABS.some((t) => t.key === requestedTabParam)) {
      setPanelTab(requestedTabParam as PanelTab)
    }
  }, [requestedTabParam, requestedFindingId])
  // Baris tab digulirkan, bukan disaring. Rujukan ini dipakai untuk melompat
  // ke kelompok; lihat komentar di bawah untuk alasannya.
  const barisTab = useRef<HTMLDivElement | null>(null)
  const kelompokAktif = kelompokUntuk(panelTab)
  // Urutan tab mengikuti urutan kelompok supaya tiap kelompok menjadi satu
  // ketetanggaan yang bersambung -- melompat ke sana harus mendaratkan
  // seluruh kelompoknya, bukan satu tab yang tetangganya acak.
  const tabTerurut = useMemo(() => urutkanMenurutKelompok(PANEL_TABS, (t: { key: PanelTab }) => t.key), [])
  const lompatKeKelompok = (k: string) => {
    const pertama = tabTerurut.findIndex((t) => kelompokUntuk(t.key) === k)
    const baris = barisTab.current
    if (pertama < 0 || !baris) return
    const anak = baris.children[pertama] as HTMLElement | undefined
    if (!anak) return
    // getBoundingClientRect, bukan offsetLeft. offsetLeft diukur terhadap
    // offsetParent -- yang belum tentu wadah gulir ini -- sehingga selisihnya
    // benar hanya kalau kebetulan keduanya sama. Diukur begitu, tiga dari lima
    // lompatan tidak bergerak sama sekali. Bentuk di bawah ini tidak bergantung
    // pada posisi ancestor mana pun.
    const geser = anak.getBoundingClientRect().left - baris.getBoundingClientRect().left
    // Hormati prefers-reduced-motion. Guliran mendatar yang panjang adalah
    // persis gerakan yang dimatikan orang karena membuat pusing -- dan sebagai
    // akibat yang menyenangkan, perilakunya menjadi bisa diperiksa dengan
    // pasti, bukan diperlombakan dengan animasi.
    const pelan = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    baris.scrollTo({ left: baris.scrollLeft + geser, behavior: pelan ? 'auto' : 'smooth' })
  }
  // Hasil pencarian atlas bisa menunjuk ke ruang lain. Kedua nilai ini membawa
  // pilihannya menyeberang tab, supaya menekan hasil pencarian benar-benar
  // membuka apa yang ditunjuk dan bukan sekadar berpindah tab kosong.
  const [cardioAwal, setCardioAwal] = useState<string | null>(null)
  const [molekulAwal, setMolekulAwal] = useState<string | null>(null)
  // Kendali radiologi. Window CT dan bidang potong adalah dua hal yang
  // benar-benar diputar radiolog di stasiun kerja — bukan hiasan.
  const [ctWindowKey, setCtWindowKey] = useState(CT_WINDOWS[0].key)
  const [slicePlane, setSlicePlane] = useState<SlicePlane>('none')
  const [slicePos, setSlicePos] = useState(0.5)
  // Membuka tubuh: geser radial tiap struktur, dan kedalaman diseksi 0..6.
  const [unfold, setUnfold] = useState(0)
  const [dissect, setDissect] = useState(0)

  // Keadaan referensi fisiologi. HR, RR, tempo kontraksi, dan peristaltik
  // dipakai sebagai teaching state; source atlas tetap stabil dimensinya dan
  // tidak dideformasi untuk meniru denyut, ekspansi napas, atau kontraksi.
  const [motionMode, setMotionMode] = useState<'off' | 'rest' | 'exercise'>('off')
  // Nilai simulator mengganti physiology reference state, bukan bentuk atlas.
  // Angka boleh berubah mengikuti skenario; geometri sumber tetap tidak berubah.
  const [simVitals, setSimVitals] = useState<{ hr: number; rr: number } | null>(null)
  // Tempo kontraksi dari simulator latihan, repetisi per menit.
  const [repTempo, setRepTempo] = useState(0)
  const dasarMotion: MotionState = simVitals
    ? { heartRate: simVitals.hr, respRate: simVitals.rr, contractionRate: 0 }
    : motionMode === 'rest' ? MOTION_REST
    : motionMode === 'exercise' ? MOTION_EXERCISE
    : MOTION_OFF
  // Simulator latihan menyetir tempo kontraksi otot yang sedang disorot,
  // tanpa mengganggu denyut & napas yang mungkin sedang disetir simulator faal.
  const motion: MotionState = repTempo > 0 ? { ...dasarMotion, contractionRate: repTempo } : dasarMotion
  // Lapisan terkait dinyalakan agar pengguna dapat memeriksa struktur yang
  // relevan dengan reference state. Menyalakan layer bukan animasi deformasi.
  const lapisanGerak: Array<AnatomyLayer['key']> = ['cardiovascular', 'visceral']
  // Organ yang isi klinisnya sedang terbuka. Diisi oleh KETUKAN pada figur 3D
  // maupun oleh tombol organ — keduanya masuk lewat pintu yang sama supaya
  // hasilnya identik, tidak peduli dari mana orang datang.
  const [clinicalOrgan, setClinicalOrgan] = useState<{ key: string; label: string } | null>(null)
  const [paksaDekat, setPaksaDekat] = useState<string | 'tubuh' | null>(null)
  const [bagianDekat, setBagianDekat] = useState<SelectedOrganPartInfo | null>(null)
  const modelDariStruktur = useMemo(() => {
    const kunci = namaMentah
      ? kunciMilikOrgan(
          namaMentah,
          jenisDariNamaStruktur(namaMentah) || 'an anatomical structure in the human body',
          ORGAN_FOCUS.map((o) => ({ key: o.key, keywords: o.keywords })),
        )
      : clinicalOrgan?.key ?? null
    return kunci ? modelRujukan(kunci) ?? null : null
  }, [namaMentah, clinicalOrgan])
  const modelDekat = paksaDekat === 'tubuh'
    ? null
    : (paksaDekat ? modelRujukan(paksaDekat) : null) ?? modelDariStruktur
  const faktaOrganDekat = useMemo(() => factForReferenceOrgan(modelDekat?.id), [modelDekat?.id])
  const faktaBagianDekat = useMemo(
    () => (bagianDekat?.label ? factForSelectedPart(bagianDekat.label, modelDekat?.id) : null),
    [bagianDekat?.label, modelDekat?.id],
  )
  useEffect(() => { setBagianDekat(null) }, [modelDekat?.id])
  const [studioBackdrop, setStudioBackdrop] = useState<'studio-dark' | 'clinical-slate'>('studio-dark')

  const openScalePanel = (tab: PanelTab) => {
    const keepViewer = faktaOrganDekat?.sourceUrl && tab === faktaOrganDekat.scaleDrillTarget.tab
    if (!keepViewer) setPaksaDekat('tubuh')
    setPanelTab(tab)
    const lab = document.getElementById('laboratorium-atlas')
    lab?.setAttribute('open', '')
    lab?.querySelectorAll('details').forEach((d) => {
      if (d.querySelector(':scope > summary')?.textContent?.trim() === 'Explore') d.setAttribute('open', '')
    })
    if (keepViewer) {
      openFoldsAround(barisTab.current)
      requestAnimationFrame(() => document.getElementById('study-return')?.focus())
    } else lab?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function triggerCamera(action: 'zoomIn' | 'zoomOut' | 'reset' | 'front' | 'back') {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('panacea:body3d-camera', { detail: { action } }))
    }
  }

  function toggleBackdrop(theme: 'studio-dark' | 'clinical-slate') {
    setStudioBackdrop(theme)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('panacea:body3d-camera', { detail: { action: 'backdrop', backdrop: theme } }))
    }
  }

  const kelasPanggung = `relative mb-2 h-[calc(100svh-26.5rem)] ${faktaOrganDekat?.sourceUrl ? 'min-h-[600px]' : 'max-h-[580px] min-h-[480px]'} overflow-hidden rounded-2xl transition-colors duration-300 ${
    studioBackdrop === 'clinical-slate'
      ? 'bg-gradient-to-b from-slate-800 to-slate-900'
      : 'bg-gradient-to-b from-neutral-900 to-neutral-950'
  }`

  function pickRenderMode(mode: RenderMode) {
    setRenderMode(mode)
    if (!selectedLabel) return
    const kind = imageKindForMode(mode)
    if (kind !== imageKind) loadImages(selectedLabel, kind)
  }

  async function lookup(label: string, searchTerms: string[], kind?: ImageKind, rawNameUntukPenjelasan?: string) {
    // Kalau pemanggilnya tidak memaksa ragam citra tertentu (entri histologi
    // memaksa 'histology'), ikuti modalitas yang sedang aktif di model 3D —
    // menekan sebuah tulang saat mode CT menyala semestinya memunculkan
    // potongan CT, bukan ilustrasi berwarna.
    const effectiveKind: ImageKind = kind ?? imageKindForMode(renderMode)
    setSelectedLabel(label)
    setNamaMentah(rawNameUntukPenjelasan ?? null)
    setPaksaDekat(null)
    setQuestion('')
    setLoading(true)
    // Penjelasan tertulis dipasang SEKARANG, bukan sesudah menunggu jaringan.
    // Halaman ini dulu menampilkan "No explanation was generated" begitu model
    // bahasa mati — pesan yang tidak memberi tahu apa pun dan tidak bisa
    // diperbaiki pembacanya. Sekarang isinya sudah ada sebelum AI dipanggil.
    setExplanation(penjelasanTertulis(label, rawNameUntukPenjelasan))
    setDiseases([])
    setPhenotypes([])
    setImages([])
    setImageKind(effectiveKind)
    // Gambar diambil paralel dan TIDAK ikut menggagalkan lookup kalau
    // sumbernya sedang tidak bisa dijangkau — istilah ontologinya tetap muncul.
    loadImages(label, effectiveKind)
    try {
      const { diseases: d, phenotypes: p } = await api.anatomyOntology(searchTerms)
      setDiseases(d)
      setPhenotypes(p)
      const text = await explainBodyRegion(state.settings, label, d, p)
      // Teks AI hanya dipakai kalau ia benar-benar menambah sesuatu. Balasan
      // kosong maupun pesan kegagalannya sendiri TIDAK boleh menghapus
      // penjelasan tertulis yang sudah terpasang.
      if (text && !/No explanation was generated|isn't available right now|Too many requests/i.test(text)) {
        setExplanation(text)
      }
    } catch {
      // Ontologi gagal tidak berarti halamannya kosong — penjelasan tertulis
      // tetap berdiri sendiri.
    } finally {
      setLoading(false)
    }
  }

  async function loadImages(term: string, kind: ImageKind) {
    setImagesLoading(true)
    setImageKind(kind)
    try {
      const { images: imgs } = await api.anatomyImages(term, kind)
      setImages(imgs)
    } catch {
      setImages([])
    } finally {
      setImagesLoading(false)
    }
  }

  // Tap langsung pada satu struktur di model 3D (tulang/otot/pembuluh/
  // saraf/organ spesifik, bukan hanya sistemnya). Layer-nya sudah pasti
  // menyala (raycast cuma mengenai apa yang sedang terlihat), jadi tidak
  // perlu memaksa lapisan tertentu di sini.
  function onPickStructure(rawName: string, label: string) {
    setActiveWorkout(null)
    setActiveOrgan(null)
    setFocusKeywords(null)
    setHighlighted([rawName])
    // Struktur yang disentuh dicocokkan balik ke katalog organ lewat kata
    // kuncinya, supaya mengetuk "Inferior lobe of left lung" langsung membuka
    // penyakit dan obat PARU — bukan menyuruh orang mengetik "lung" dulu.
    const n = rawName.toLowerCase()
    const cocok = ORGAN_FOCUS.find((o) => o.keywords.some((k) => n.includes(k.trim().toLowerCase())))
    setClinicalOrgan(cocok ? { key: cocok.key, label: cocok.label } : null)
    lookup(label, [toSearchTerm(rawName)], undefined, rawName)
  }

  function onPickWorkoutMuscle(groupKey: string) {
    const group = WORKOUT_MUSCLE_GROUPS.find((g) => g.key === groupKey)
    if (!group) return
    setActiveWorkout(groupKey)
    setActiveOrgan(null)
    setFocusKeywords(null)
    setHighlighted(group.nodeNames)
    if (!layers.has('muscular')) toggleLayer('muscular')
    lookup(`${group.label} muscles`, group.searchTerms)
  }

  // Satu organ utama dipilih -- menyalakan lapisan 3D yang relevan, menyorot
  // & memperbesar (zoom) ke organ itu lewat kecocokan kata kunci nama nyata
  // (lihat organFocus.ts untuk kenapa substring, bukan nama persis).
  function onPickOrgan(organKey: string) {
    const organ = ORGAN_FOCUS.find((o) => o.key === organKey)
    if (!organ) return
    setActiveWorkout(null)
    setHighlighted([])
    setActiveOrgan(organKey)
    setFocusKeywords(organ.keywords)
    if (!layers.has(organ.layer)) toggleLayer(organ.layer)
    setClinicalOrgan({ key: organ.key, label: organ.label })
    lookup(organ.label, organ.searchTerms)
  }

  // Dari skala mana pun di lineage (sel, protein, DNA): sorot organnya di 3D lalu gulir ke penampil.
  // Tab panel dan langkah lineage tidak diubah, jadi pengguna kembali ke skala yang sama.
  function organ3dDariLineage(organNodeId: string) {
    const organ = resolveLineageOrgan3d(organNodeId)
    if (!organ) return null
    return {
      label: organ.label,
      open: () => {
        onPickOrgan(organ.key)
        const halus = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        document.getElementById('panggung-anatomi')?.scrollIntoView({ behavior: halus ? 'smooth' : 'auto', block: 'start' })
      },
    }
  }

  // Satu entri hierarki anatomi (jaringan/sistem organ/region tubuh) diklik —
  // tidak menyorot satu struktur 3D spesifik (levelnya lebih umum dari itu),
  // tapi tetap mengambil istilah ontologi nyata untuk level tersebut.
  function onPickHierarchyEntry(entry: AnatomyEntry) {
    setActiveWorkout(null)
    setActiveOrgan(null)
    setFocusKeywords(null)
    setHighlighted([])
    lookup(entry.label, entry.searchTerms, entry.imageKind ?? 'anatomy')
  }

  function onViewLayer3d(layer: AnatomyLayer['key']) {
    if (!layers.has(layer)) toggleLayer(layer)
  }

  // Obat memilih struktur lewat KATA KUNCI (tempat kerjanya bisa tersebar di
  // beberapa organ sekaligus), dan lapisan yang memuatnya dinyalakan dulu —
  // menyorot ginjal saat lapisan Organs mati berarti tidak menyorot apa pun.
  function onHighlightSites(keywords: string[], perluLayer: Array<AnatomyLayer['key']>) {
    setActiveWorkout(null)
    setActiveOrgan(null)
    setHighlighted([])
    setFocusKeywords(keywords.length ? keywords : null)
    if (perluLayer.length) {
      setLayers((prev) => {
        const next = new Set(prev)
        for (const l of perluLayer) next.add(l)
        return next
      })
    }
  }

  // Satu sistem faal dibuka — lapisannya dinyalakan dan istilah/gambarnya
  // diambil, sama seperti entri anatomi mana pun.
  function onPickSystem(layer: AnatomyLayer['key'] | undefined, searchTerms: string[], label: string) {
    setActiveWorkout(null)
    setActiveOrgan(null)
    setHighlighted([])
    setFocusKeywords(null)
    if (layer && !layers.has(layer)) toggleLayer(layer)
    lookup(label, searchTerms)
  }

  // "Ask" — pencarian bebas (bahasa natural atau gejala/fungsi). Kalau
  // pertanyaannya cocok dengan salah satu target latihan otot, otot itu ikut
  // disorot di model 3D.
  async function ask() {
    const q = question.trim()
    if (!q) return
    setAsking(true)
    setActiveWorkout(null)
    setActiveOrgan(null)
    setFocusKeywords(null)
    setHighlighted([])
    setSelectedLabel(q)
    setExplanation('')
    setDiseases([])
    setPhenotypes([])
    try {
      const { diseases: d, phenotypes: p } = await api.anatomyOntology([q])
      setDiseases(d)
      setPhenotypes(p)
      const matchedGroup = WORKOUT_MUSCLE_GROUPS.find((g) =>
        q.toLowerCase().includes(g.label.toLowerCase()) || g.searchTerms.some((t) => q.toLowerCase().includes(t)),
      )
      const matchedOrgan = ORGAN_FOCUS.find((o) => q.toLowerCase().includes(o.label.toLowerCase()))
      if (matchedGroup) {
        setActiveWorkout(matchedGroup.key)
        setHighlighted(matchedGroup.nodeNames)
        if (!layers.has('muscular')) toggleLayer('muscular')
      } else if (matchedOrgan) {
        setActiveOrgan(matchedOrgan.key)
        setFocusKeywords(matchedOrgan.keywords)
        if (!layers.has(matchedOrgan.layer)) toggleLayer(matchedOrgan.layer)
      }
      const text = await explainBodyRegion(state.settings, q, d, p)
      setExplanation(text)
    } catch {
      setExplanation('Could not reach the ontology service right now. Please try again in a moment.')
    } finally {
      setAsking(false)
    }
  }

  const [drugQuery, setDrugQuery] = useState('')
  const [drugLoading, setDrugLoading] = useState(false)
  const [drugInfo, setDrugInfoState] = useState<DrugLabelInfo | null>(null)
  const [drugExplanation, setDrugExplanation] = useState('')
  const [drugError, setDrugError] = useState('')

  async function lookupDrug() {
    const name = drugQuery.trim()
    if (!name) return
    setDrugLoading(true)
    setDrugError('')
    setDrugInfoState(null)
    setDrugExplanation('')
    try {
      const info = await api.drugInfo(name)
      setDrugInfoState(info)
      const text = await explainDrug(state.settings, info)
      setDrugExplanation(text)
    } catch {
      setDrugError(`No FDA label found for "${name}" — try the generic or brand name spelled exactly (e.g. "ibuprofen", "metformin").`)
    } finally {
      setDrugLoading(false)
    }
  }

  const isSliceArDeepLink = Boolean(requestedFindingId || requestedTabParam === 'pencitraan-volumetrik')
  const laboratoriumTerbuka = useMemo(() => {
    if (isSliceArDeepLink) return true
    if (typeof window === 'undefined') return false
    try {
      return foldsOpenForSession(window.location.hash, window.sessionStorage)
    } catch {
      return foldsOpenForSession(window.location.hash, null)
    }
  }, [isSliceArDeepLink])

  useEffect(() => {
    if (!isSliceArDeepLink || typeof document === 'undefined') return
    const lab = document.getElementById('laboratorium-atlas') as HTMLDetailsElement | null
    if (lab && !lab.open) lab.open = true
    openFoldsAround(barisTab.current)
  }, [isSliceArDeepLink, panelTab])

  return (
    <div data-pmd-body-exposure="true" data-pmd-unclamped="true" data-pmd-liquid="off" className="space-y-4">
      <SectionTitle
        icon={<IconActivity />}
        title="Body Explorer"
        info="A real 3D anatomy model. Tap any bone, muscle, vessel, nerve, or organ to inspect it, rotate with one finger, and pinch to zoom."
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Link
          to="/body-exposure"
          style={{ display: 'inline-flex', minHeight: '44px', alignItems: 'center', justifyContent: 'center', borderRadius: '0.75rem', border: '1px solid #00BF63', background: '#00BF63', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: 700, color: '#ffffff', textDecoration: 'none' }}
        >
          Open 3D Human Atlas Home (BioDigital Progressive Disclosure) →
        </Link>
        <Link
          to="/body-exposure/canonical"
          style={{ display: 'inline-flex', minHeight: '44px', alignItems: 'center', justifyContent: 'center', borderRadius: '0.75rem', border: '1px solid rgba(0, 191, 99, 0.5)', background: 'rgba(0, 191, 99, 0.1)', padding: '0.5rem 1rem', fontSize: '0.875rem', fontWeight: 600, color: '#00BF63', textDecoration: 'none' }}
        >
          Canonical Variant Matrices (LOD1–LOD4) →
        </Link>
      </div>
      <BatasKlaimKesehatan permukaan="body.explorer" className="mt-2 text-[11px] leading-snug text-white/55" />
      <Card>
        {/* Kotak cari di ATAS modelnya. Struktur yang dicari orang hampir
            selalu berada di sistem yang sedang dimatikan -- itu sebabnya ia
            dicari dan bukan diketuk -- jadi memilih hasil ikut menyalakan
            sistemnya, kalau tidak layarnya tidak berubah dan strukturnya
            terbaca sebagai tidak ada. */}
        <div className="mb-2">
          <CariStrukturCepat
            lapisanAktif={layers}
            onNyalakanLapisan={(kunci) => setLayers((prev) => new Set(prev).add(kunci))}
            onSorot={(nama, label) => {
              setActiveWorkout(null)
              setActiveOrgan(null)
              setFocusKeywords(null)
              setHighlighted(nama)
              lookup(label, [toSearchTerm(nama[0])], undefined, nama[0])
            }}
          />
        </div>
        <div id="organ-dekat" className="mb-2">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">Organ close-up</p>
            <span className="text-[10px] text-neutral-400">Scroll horizontal →</span>
          </div>
          <div className="no-scrollbar -mx-1 mt-1 flex gap-1.5 overflow-x-auto pb-1 scroll-smooth">
            {daftarModelRujukan().map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={modelDekat?.id === o.id}
                onClick={() => setPaksaDekat(o.id)}
                className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition ${
                  modelDekat?.id === o.id
                    ? 'border-brand bg-brand text-white shadow-sm'
                    : 'border-neutral-200 bg-white/50 text-neutral-600 hover:border-neutral-300 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300 dark:hover:border-white/20'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
          {modelDekat && (modelDekat.id === 'dentition' || modelDekat.id === 'orbital-nerves') ? (
            <div lang="id" className="mt-2 text-xs leading-relaxed text-neutral-700 dark:text-neutral-200">
              <p className="font-semibold">{barisAsal(modelDekat)}</p>
              {modelDekat.id === 'orbital-nerves' ? (
                <>
                  <p>Cabang saraf oftalmikus membawa sinyal rasa dari dahi, kelopak mata atas, dan kornea.</p>
                  <p>Saraf troklear (IV) menggerakkan otot oblik superior untuk membantu mengarahkan mata.</p>
                  <p>Model mencakup sebagian saraf rongga mata dan ganglion siliaris.</p>
                  <p>Biru kehijauan menandai sisi kiri tubuh dan krem sisi kanan.</p>
                  <p>Untuk saraf siliaris pendek, sisi diperkirakan dari posisi model karena sumber tidak mencantumkannya.</p>
                  <a className="inline-flex min-h-11 items-center underline" title="Ogino &amp; Tadi — Neuroanatomy, Trigeminal Reflexes" href="https://www.ncbi.nlm.nih.gov/books/NBK551641/" target="_blank" rel="noopener noreferrer">Saraf V1 · StatPearls</a>
                  <a className="ml-3 inline-flex min-h-11 items-center underline" title="Kim, Motlagh &amp; Naqvi — Neuroanatomy, Cranial Nerve 4 (Trochlear)" href="https://www.ncbi.nlm.nih.gov/books/NBK537244/" target="_blank" rel="noopener noreferrer">Saraf IV · StatPearls</a>
                </>
              ) : (
                <>
                  <p>28 gigi permanen tanpa gigi bungsu dan dua bagian gusi.</p>
                  <p>Tulang rahang tidak ditampilkan sehingga akar gigi terlihat.</p>
                  <p>Gigi seri memotong, taring merobek, dan geraham menghaluskan makanan.</p>
                  <a className="inline-flex min-h-11 items-center underline" href="https://my.clevelandclinic.org/health/body/24655-teeth" target="_blank" rel="noopener noreferrer">Fungsi gigi · Cleveland Clinic</a>
                </>
              )}
              <a className="ml-3 inline-flex min-h-11 items-center underline" href="/organs-atlas/CREDITS.txt" target="_blank" rel="noopener noreferrer">Sumber &amp; lisensi</a>
            </div>
          ) : modelDekat && faktaOrganDekat ? (
            <div lang="id" data-organ-usefulness-card="true" className="mt-2 rounded-xl border border-neutral-200 bg-neutral-50/80 p-2.5 text-xs leading-relaxed text-neutral-700 dark:border-white/10 dark:bg-white/5 dark:text-neutral-200">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="font-bold text-ink dark:text-white">
                  {bagianDekat && faktaBagianDekat ? `${bagianDekat.label}${bagianDekat.concept ? ` (${bagianDekat.concept})` : ''}` : faktaOrganDekat.nama}
                </p>
                <span className="text-[10px] font-semibold text-neutral-500">{barisAsal(modelDekat)}</span>
              </div>
              <dl className="mt-1.5 grid gap-1 text-[11px] sm:grid-cols-2">
                <div><dt className="inline font-bold">Lokasi: </dt><dd className="inline">{faktaBagianDekat?.lokasi ?? faktaOrganDekat.lokasi}</dd></div>
                <div><dt className="inline font-bold">Fungsi: </dt><dd className="inline">{faktaBagianDekat?.fungsi ?? faktaOrganDekat.fungsi}</dd></div>
                <div><dt className="inline font-bold">Cara kerja: </dt><dd className="inline">{faktaBagianDekat?.caraKerja ?? faktaOrganDekat.caraKerja}</dd></div>
                <div><dt className="inline font-bold">Hubungan skala: </dt><dd className="inline">{faktaBagianDekat?.skalaAtas ?? faktaOrganDekat.skalaAtas} ↓ {faktaBagianDekat?.skalaBawah ?? faktaOrganDekat.skalaBawah}</dd></div>
              </dl>
              <p className="mt-1 text-[10px] text-neutral-500">{faktaOrganDekat.batasModel}</p>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
                {faktaOrganDekat.scaleDrillTarget.route === '/body-exposure' ? (
                  <Link to="/body-exposure" className="inline-flex min-h-9 items-center font-bold text-brand underline">
                    {faktaOrganDekat.scaleDrillTarget.label} →
                  </Link>
                ) : (
                  <button
                    type="button"
                    aria-label={faktaOrganDekat.scaleDrillTarget.label}
                    onClick={() => {
                      if (faktaOrganDekat.scaleDrillTarget.tab) openScalePanel(faktaOrganDekat.scaleDrillTarget.tab)
                    }}
                    className="inline-flex min-h-9 items-center font-bold text-brand underline"
                  >
                    {faktaOrganDekat.scaleDrillTarget.label} →
                  </button>
                )}
                {faktaOrganDekat.sourceUrl && (
                  <a href={faktaOrganDekat.sourceUrl} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noopener noreferrer">Rujukan fungsi</a>
                )}
                {faktaOrganDekat.sitasi.map((c) => (
                  <a key={c.pmid} className="inline-flex min-h-9 items-center underline" href={c.url} target="_blank" rel="noopener noreferrer">
                    {c.label} (PMID:{c.pmid})
                  </a>
                ))}
                <a className="inline-flex min-h-9 items-center underline" href={faktaOrganDekat.sourceUrl ? '/atlas/CREDITS.txt' : '/organs-atlas/CREDITS.txt'} target="_blank" rel="noopener noreferrer">Sumber &amp; lisensi</a>
              </div>
            </div>
          ) : modelDekat && (
            <p className="mt-1 truncate text-[10px] text-neutral-400">{barisAsal(modelDekat)}</p>
          )}
        </div>
        <div id="panggung-anatomi" role="region" aria-label="Reference anatomy viewer" tabIndex={-1} className={kelasPanggung}>
          {/* Backdrop Studio Switcher */}
          <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full border border-white/15 bg-black/60 p-1 text-[11px] font-medium text-white shadow-lg backdrop-blur-md">
            <button
              type="button"
              onClick={() => toggleBackdrop('studio-dark')}
              aria-pressed={studioBackdrop === 'studio-dark'}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                studioBackdrop === 'studio-dark'
                  ? 'bg-white/25 text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Studio Dark
            </button>
            <button
              type="button"
              onClick={() => toggleBackdrop('clinical-slate')}
              aria-pressed={studioBackdrop === 'clinical-slate'}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                studioBackdrop === 'clinical-slate'
                  ? 'bg-slate-700/80 text-white shadow-sm'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              Clinical Slate
            </button>
          </div>

          {/* Floating Camera HUD Controls */}
          <div
            role="toolbar"
            aria-label="3D Viewport Controls"
            className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full border border-white/15 bg-black/65 p-1 text-white shadow-xl backdrop-blur-md"
          >
            <button
              type="button"
              title="Zoom In"
              aria-label="Zoom In"
              onClick={() => triggerCamera('zoomIn')}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold text-white/90 transition hover:bg-white/20 active:scale-95"
            >
              +
            </button>
            <button
              type="button"
              title="Zoom Out"
              aria-label="Zoom Out"
              onClick={() => triggerCamera('zoomOut')}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base font-bold text-white/90 transition hover:bg-white/20 active:scale-95"
            >
              −
            </button>
            <div className="h-4 w-px bg-white/20" />
            <button
              type="button"
              title="Pandangan Depan (Anterior)"
              aria-label="Pandangan Depan (Anterior)"
              onClick={() => triggerCamera('front')}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/20 hover:text-white active:scale-95"
            >
              Depan
            </button>
            <button
              type="button"
              title="Pandangan Belakang (Posterior)"
              aria-label="Pandangan Belakang (Posterior)"
              onClick={() => triggerCamera('back')}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/20 hover:text-white active:scale-95"
            >
              Belakang
            </button>
            <div className="h-4 w-px bg-white/20" />
            <button
              type="button"
              title="Reset View"
              aria-label="Reset View"
              onClick={() => triggerCamera('reset')}
              className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white/90 transition hover:bg-white/20 active:scale-95"
            >
              ↺
            </button>
          </div>

          {modelDekat ? (
            <>
              <button
                type="button"
                onClick={() => setPaksaDekat('tubuh')}
                className="absolute left-2 top-2 z-10 min-h-11 rounded-full border border-white/20 bg-black/60 px-3 text-xs font-bold text-white"
              >
                Whole body
              </button>
              <OrganDekat key={modelDekat.id} organ={modelDekat} onPartChange={setBagianDekat} />
            </>
          ) : (
            <Body3D
              layers={layers}
              highlighted={highlighted}
              focusKeywords={focusKeywords}
              renderMode={renderMode}
              ctWindow={CT_WINDOWS.find((w) => w.key === ctWindowKey) ?? CT_WINDOWS[0]}
              slicePlane={slicePlane}
              slicePos={slicePos}
              unfold={unfold}
              dissect={dissect}
              motion={motion}
              onPick={onPickStructure}
              stageClassName="absolute inset-0"
            />
          )}
        </div>

        <p className="mt-1 text-center text-[10px] text-neutral-400">
          Drag to rotate · scroll or pinch to zoom · tap any structure to identify it
        </p>
        <p id="fakta-atlas" className="mx-auto mt-2 max-w-md text-center text-[13px] font-semibold leading-snug text-ink dark:text-white">
          {selectedLabel || 'Reference atlas'}
        </p>
        <p className="mx-auto mt-1 max-w-md text-center text-[12px] leading-relaxed text-neutral-500">
          {selectedLabel
            ? (kalimatPertama(explanation) || 'No written fact is available for this name.')
            : 'Search or tap a structure. This is reference geometry, and the upstream cut is not pinned to a source commit.'}
        </p>
        <details id="cakupan-tubuh" className="mt-3 rounded-xl border border-neutral-200 dark:border-white/10">
          <summary aria-label="Cakupan seluruh tubuh & jalur multiskala (13 sistem, 10 skala, usia & jenis kelamin)" className="min-h-11 cursor-pointer list-none px-3 py-2 text-sm font-bold text-neutral-600 dark:text-neutral-300">
            Cakupan
          </summary>
          <div className="border-t border-neutral-100 p-3 dark:border-white/5">
            <Suspense fallback={<p className="text-xs text-neutral-400">Memuat inventaris seluruh tubuh…</p>}>
              <WholeBodyCoveragePanel
                onOpenCloseUp={(id) => {
                  setPaksaDekat(id)
                  document.getElementById('panggung-anatomi')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
                onSelectFullBodyLayer={(layer) => {
                  setPaksaDekat('tubuh')
                  setLayers(new Set(['skeletal', layer]))
                  document.getElementById('panggung-anatomi')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }}
                onOpenScaleTab={(tab) => openScalePanel(tab)}
              />
            </Suspense>
          </div>
        </details>
        <details id="laboratorium-atlas" open={laboratoriumTerbuka || undefined} className="mt-3 rounded-xl border border-neutral-200 dark:border-white/10">
          <summary className="min-h-11 cursor-pointer list-none px-3 py-2 text-xs font-bold text-neutral-500">Laboratory</summary>
        <Fold label="Modality">
        {/* Modalitas pencitraan — deret tunggal tepat di bawah viewer, karena
            inilah yang paling sering diganti saat mengamati satu struktur. */}
        <div className="mt-2.5 flex gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-white/5">
          {RENDER_MODES.map((m) => (
            <button
              key={m.key}
              onClick={() => pickRenderMode(m.key)}
              className={`min-h-[34px] flex-1 rounded-lg text-xs font-bold transition ${
                renderMode === m.key
                  ? 'bg-white text-ink shadow-sm dark:bg-white/15 dark:text-white'
                  : 'text-neutral-500'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-center text-[10.5px] leading-relaxed text-neutral-400">
          {RENDER_MODES.find((m) => m.key === renderMode)?.hint}
        </p>

        {/* Keadaan referensi fisiologi — angka berubah, atlas sumber tetap stabil. */}
        <div className="mt-2">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {([
              { key: 'off', label: 'Anatomy only' },
              { key: 'rest', label: 'Rest refs' },
              { key: 'exercise', label: 'Exercise refs' },
            ] as Array<{ key: 'off' | 'rest' | 'exercise'; label: string }>).map((m) => (
              <button
                key={m.key}
                onClick={() => { setSimVitals(null); setMotionMode(m.key) }}
                className={`min-h-[30px] rounded-full border px-2.5 text-[11px] font-bold transition ${
                  motionMode === m.key
                    ? 'border-brand bg-brand text-white'
                    : 'border-neutral-200 text-neutral-500 dark:border-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {simVitals && (
            <p className="mt-1 text-center text-[10px] leading-relaxed text-brand">
              Simulator reference — heart rate {simVitals.hr}/min and respiratory rate {simVitals.rr}/min. Source anatomy remains dimensionally stable.
            </p>
          )}
          {motionMode !== 'off' && !layers.has('cardiovascular') && !layers.has('visceral') && (
            <button
              onClick={() => setLayers((prev) => { const n = new Set(prev); for (const l of lapisanGerak) n.add(l); return n })}
              className="mt-1 w-full rounded-full border border-brand px-2.5 py-1 text-[11px] font-bold text-brand"
            >
              Turn on Vessels &amp; Organs to inspect the system →
            </button>
          )}
          {motionMode !== 'off' && (layers.has('cardiovascular') || layers.has('visceral')) && (
            <p className="mt-1 text-center text-[10px] leading-relaxed text-neutral-400">
              Reference timing only — the source atlas stays dimensionally stable; it is not scaled or deformed to imitate beating, breathing expansion, muscle shortening, or peristalsis.
            </p>
          )}
          {!simVitals && motionMode !== 'off' && (
            <p className="mt-1 text-center text-[10px] leading-relaxed text-neutral-400">
              Reference: heart {motion.heartRate}/min · breathing {motion.respRate}/min
              {motion.contractionRate > 0 && ` · highlighted muscle tempo ${motion.contractionRate}/min`}
              {(motion.peristalsisRate ?? 0) > 0 && ` · gut peristalsis reference ${motion.peristalsisRate}/min`}
            </p>
          )}
        </div>

        {/* Window CT: mengubahnya mengubah apa yang KELIHATAN dari data yang
            sama, persis seperti di konsol. Itu keterampilan yang dilatih. */}
        {renderMode === 'ct' && (
          <div className="mt-2">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {CT_WINDOWS.map((w) => (
                <button
                  key={w.key}
                  onClick={() => setCtWindowKey(w.key)}
                  className={`min-h-[30px] rounded-full border px-2.5 text-[11px] font-bold transition ${
                    ctWindowKey === w.key
                      ? 'border-brand bg-brand text-white'
                      : 'border-neutral-200 text-neutral-500 dark:border-white/10'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-center text-[10px] text-neutral-400">
              W{CT_WINDOWS.find((w) => w.key === ctWindowKey)?.width} /
              L{CT_WINDOWS.find((w) => w.key === ctWindowKey)?.level} HU — window width and level, as on a CT console
            </p>
          </div>
        )}

        {/* Bidang potong. CT dan MRI dibaca sebagai irisan, bukan sebagai
            permukaan 3D — tanpa ini modenya cuma pewarnaan. */}
        {(renderMode === 'ct' || renderMode === 'mriT1' || renderMode === 'mriT2') && (
          <div className="mt-2">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {([
                { key: 'none', label: 'Whole body' },
                { key: 'axial', label: 'Axial' },
                { key: 'coronal', label: 'Coronal' },
                { key: 'sagittal', label: 'Sagittal' },
              ] as Array<{ key: SlicePlane; label: string }>).map((p) => (
                <button
                  key={p.key}
                  onClick={() => setSlicePlane(p.key)}
                  className={`min-h-[30px] rounded-full border px-2.5 text-[11px] font-bold transition ${
                    slicePlane === p.key
                      ? 'border-brand bg-brand text-white'
                      : 'border-neutral-200 text-neutral-500 dark:border-white/10'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {slicePlane !== 'none' && (
              <div className="mt-1.5 px-1">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={slicePos}
                  onChange={(e) => setSlicePos(Number(e.target.value))}
                  aria-label="Slice level"
                  className="w-full accent-[var(--brand,#00bf63)]"
                />
                <p className="text-center text-[10px] text-neutral-400">
                  Slice level — drag to move through the body, the way a scan is scrolled
                </p>
              </div>
            )}
          </div>
        )}

        <p className="mt-1.5 text-center text-[10px] leading-relaxed text-neutral-400">
          {renderMode !== 'anatomy' &&
            'Greyscale is computed from standard tissue values (Hounsfield units for CT, relative T1/T2 signal for MRI) — a rendering of real geometry, not a scan of a patient. Real radiographs and scan slices are in the image tabs.'}
        </p>
        </Fold>
        <Fold label="Ask">
        <form onSubmit={(e) => { e.preventDefault(); ask() }} className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about anatomy, a symptom, or a disease…"
              className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-brand dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="liquid-glass-btn liquid-glass-btn--primary flex h-11 shrink-0 items-center rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {asking ? 'Asking…' : 'Ask'}
          </button>
        </form>
        <p className="mt-2 text-[11px] leading-relaxed text-neutral-400">
          Ask in your own words — e.g. "where is the median nerve", "symptoms of liver disease", "what does the
          pancreas do". Real anatomical structures light up in green on the model when a match is found.
        </p>

        </Fold>

        {/* Hasil ketukan organ muncul TEPAT DI SINI — di bawah figur, di atas
            deret tab. Kalau ia diletakkan setelah tab, orang harus menggulir
            melewati seluruh panel kendali untuk melihat akibat ketukannya
            sendiri, dan itu terbaca seolah ketukannya tidak melakukan apa-apa. */}
        {clinicalOrgan && (
          <div className="mt-3 rounded-2xl border border-brand/30 bg-brand/[0.03] p-3 dark:bg-brand/[0.07]">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="t-mikro font-bold uppercase tracking-wide text-brand">Full dossier</div>
                <h3 className="text-base font-black text-ink dark:text-white">{clinicalOrgan.label}</h3>
              </div>
              <button
                onClick={() => setClinicalOrgan(null)}
                className="shrink-0 rounded-full border border-neutral-200 px-2.5 py-1 text-[11px] font-bold text-neutral-500 dark:border-white/10"
              >
                Close
              </button>
            </div>
            <Suspense fallback={<p className="text-sm text-neutral-500">Opening clinical notes…</p>}>
              <OrganDossier
                organKey={clinicalOrgan.key}
                organLabel={clinicalOrgan.label}
                onLocate={(keywords, layer) => onHighlightSites(keywords, [layer])}
              />
            </Suspense>
          </div>
        )}

        {/* Satu panel bertab menggantikan empat deret pilihan yang dulu
            ditumpuk sekaligus. Isinya sama persis, cuma tidak semuanya
            berteriak bersamaan. */}
        <Fold label="Explore">
        <div className="mt-4">
          {/* Tujuh tab tidak muat dibagi rata di layar 390px — dipaksa
              flex-1 membuat halamannya menggulir ke samping, dan itu terukur:
              scrollWidth 427 pada clientWidth 390. Jadi barisnya digulirkan
              sendiri secara mendatar dan tiap tab memakai lebar teksnya. */}
          {/* Baris kelompok MELOMPAT, tidak menyaring.
              Versi pertama menyaring baris tab menurut kelompok terpilih, dan
              itu menciptakan cara baru untuk kehilangan permukaan yang sudah
              jadi: apa pun yang menuju sebuah tab tanpa tahu kelompoknya --
              tautan dalam, penekanan organ pada model, gerbang QA yang sudah
              ada -- menemukan tombolnya tidak dirender sama sekali. Gerbang
              body3d-mobile-smoke membuktikannya: kliknya pada "Whole-body
              precision" kehabisan waktu karena tab itu ada di kelompok lain.
              Jadi tidak ada yang disembunyikan. Seluruh tab tetap dirender dan
              tetap terjangkau; kelompok hanya menggulirkan barisnya ke
              ketetanggaan yang dicari, yang memang masalah manusianya --
              menggulir buta melewati dua puluh nama yang tidak dicari. */}
          <div role="group" aria-label="Panel groups"
            className="-mx-1 mb-1 flex gap-1 overflow-x-auto">
            {kelompokTerpakai(PANEL_TABS.map((t) => t.key)).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => lompatKeKelompok(k)}
                // Nama aksesibel yang BERBEDA dari label tab. Keping "Physiology"
                // dan tab "Physiology" sebelumnya bertabrakan, sehingga pencarian
                // tombol menurut nama menjadi mendua -- persis cara sebuah gerbang
                // QA patah tanpa ada yang rusak. Namanya juga lebih jujur: keping
                // ini melompat, bukan memilih.
                aria-label={`Jump to ${k}`}
                aria-pressed={kelompokAktif === k}
                className={`min-h-[30px] shrink-0 rounded-full px-3 text-[11px] font-black uppercase tracking-[0.08em] transition ${
                  kelompokAktif === k
                    ? 'bg-[#00BF63] text-white'
                    : 'bg-neutral-100 text-neutral-500 dark:bg-white/5'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <div ref={barisTab} className="-mx-1 flex gap-1 overflow-x-auto rounded-xl bg-neutral-100 p-1 dark:bg-white/5">
            {tabTerurut.map((t) => (
              <button
                key={t.key}
                onClick={() => setPanelTab(t.key)}
                aria-pressed={panelTab === t.key}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-bold transition ${
                  panelTab === t.key
                    ? 'bg-white text-ink shadow-sm dark:bg-white/15 dark:text-white'
                    : 'text-neutral-500'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {faktaOrganDekat?.sourceUrl && panelTab === faktaOrganDekat.scaleDrillTarget.tab && (
            <button id="study-return" type="button" className="my-2 min-h-11 rounded-lg border px-3 text-sm font-bold"
              onClick={() => {
                const viewer = document.getElementById('panggung-anatomi')
                viewer?.focus({ preventScroll: true })
                viewer?.scrollIntoView({ block: 'center' })
              }}>
              Kembali ke struktur
            </button>
          )}
          <FeatureErrorBoundary
            key={panelTab}
            featureName={`${PANEL_TABS.find((tab) => tab.key === panelTab)?.label ?? 'Body Exposure'} panel`}
            onBack={() => setPanelTab('layers')}
            onLightweight={() => setPanelTab('layers')}
          >
            <div className="mt-3">
              {panelTab === 'layers' && (
              <>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <p className="text-[11px] text-neutral-400">
                    Turn body systems on or off. Only what you can see can be tapped.
                  </p>
                  {/* Jumlah struktur yang SEDANG terlihat, dihitung dari berkas
                      geometrinya sendiri lewat src/data/jumlahAtlas.json. */}
                  <p className="text-[11px] font-bold tabular-nums text-neutral-500 dark:text-neutral-400">
                    {ANATOMY_LAYERS.filter((l) => layers.has(l.key))
                      .reduce((n, l) => n + (jumlahAtlas.perSistem[l.key] ?? 0), 0)
                      .toLocaleString()}
                    {' of '}
                    {jumlahAtlas.total.toLocaleString()} structures visible
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ANATOMY_LAYERS.map((l) => (
                    <Chip
                      key={l.key}
                      active={layers.has(l.key)}
                      onClick={() => toggleLayer(l.key)}
                      /* Angka di pil adalah data, bukan bagian dari nama tombol.
                         Tanpa label ini nama aksesibelnya terbaca "Vessels 434",
                         yang ambigu bagi pembaca layar. */
                      ariaLabel={`${l.label}, ${(jumlahAtlas.perSistem[l.key] ?? 0).toLocaleString()} structures`}
                    >
                      {l.label}
                      <span aria-hidden="true" className={`ml-1.5 tabular-nums ${layers.has(l.key) ? 'text-white/70' : 'text-neutral-400 dark:text-neutral-500'}`}>
                        {jumlahAtlas.perSistem[l.key] ?? 0}
                      </span>
                    </Chip>
                  ))}
                </div>

                {/* Membuka tubuh. Dua kendali terpisah karena keduanya
                    menjawab pertanyaan berbeda: "apa bentuknya sendirian"
                    dan "apa yang ada tepat di bawahnya". */}
                <div className="mt-3 space-y-3 border-t border-neutral-100 pt-3 dark:border-white/10">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                    Unfold {unfold > 0 ? `· ${Math.round((unfold / 0.35) * 100)}%` : ''}
                    <input
                      type="range" min={0} max={0.35} step={0.005} value={unfold}
                      onChange={(e) => setUnfold(Number(e.target.value))}
                      className="mt-1 w-full accent-brand" aria-label="Unfold"
                    />
                    <span className="block text-[10px] font-normal normal-case tracking-normal text-neutral-400">
                      Slides every structure outward from the body axis. Height never changes, so what sits above
                      what stays true — midline structures barely move, because they have no side.
                    </span>
                  </label>
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                    Dissection depth · {DEPTH_LABELS[Math.round(dissect)]}
                    <input
                      type="range" min={0} max={6} step={1} value={dissect}
                      onChange={(e) => setDissect(Number(e.target.value))}
                      className="mt-1 w-full accent-brand" aria-label="Dissection depth"
                    />
                    <span className="block text-[10px] font-normal normal-case tracking-normal text-neutral-400">
                      Fades the layers above that depth in the order a scalpel meets them. They never vanish
                      completely — without a surface to refer to, the deep structures stop being a body.
                    </span>
                  </label>
                </div>
              </>
            )}

            {panelTab === 'muscles' && (
              <>
                <p className="mb-1.5 text-[11px] text-neutral-400">
                  Pick the muscle group a workout targets — every muscle in it lights up on the model.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {WORKOUT_MUSCLE_GROUPS.map((g) => (
                    <Chip key={g.key} active={activeWorkout === g.key} onClick={() => onPickWorkoutMuscle(g.key)}>
                      {g.label}
                    </Chip>
                  ))}
                </div>
              </>
            )}

            {panelTab === 'workout-sim' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading workout simulator…</p>}>
                <WorkoutSimSection
                  onHighlight={(nodes) => {
                    setActiveWorkout(null)
                    setActiveOrgan(null)
                    setFocusKeywords(null)
                    setHighlighted(nodes)
                    if (nodes.length && !layers.has('muscular')) toggleLayer('muscular')
                  }}
                  onTempo={setRepTempo}
                />
              </Suspense>
            )}

            {panelTab === 'biomekanika' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the biomechanics motion lab…</p>}>
                <BiomechanicsMotionLab />
              </Suspense>
            )}

            {panelTab === 'organs' && (
              <>
                <p className="mb-1.5 text-[11px] text-neutral-400">
                  Zooms in on that organ specifically and highlights every part of it.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ORGAN_FOCUS.map((o) => (
                    <Chip key={o.key} active={activeOrgan === o.key} onClick={() => onPickOrgan(o.key)}>
                      {o.label}
                    </Chip>
                  ))}
                </div>
              </>
            )}

            {panelTab === 'physiology' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading physiology…</p>}>
                <PhysiologySection onPickSystem={onPickSystem} />
              </Suspense>
            )}

            {panelTab === 'simulator' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading simulator…</p>}>
                <SimulatorSection
                  onVitals={(hr, rr) => {
                    setSimVitals({ hr, rr })
                    // Nyalakan struktur terkait agar angka referensi dapat
                    // diperiksa terhadap anatominya; geometri tetap stabil.
                    setLayers((prev) => new Set(prev).add('cardiovascular').add('visceral'))
                  }}
                />
              </Suspense>
            )}

            {panelTab === 'tuas-sendi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading joint levers…</p>}>
                <TuasSendiPanel />
              </Suspense>
            )}

            {panelTab === 'hemodinamik' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading oxygen delivery…</p>}>
                <HemodinamikPanel />
              </Suspense>
            )}

            {panelTab === 'nefron' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading glomerular filtration…</p>}>
                <NefronPanel />
              </Suspense>
            )}

            {panelTab === 'farmakodinamik' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading dose–response…</p>}>
                <FarmakodinamikPanel />
              </Suspense>
            )}

            {panelTab === 'dialisis' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading dialysis kinetics…</p>}>
                <DialisisPanel />
              </Suspense>
            )}

            {panelTab === 'gas-alveolar' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the alveolar gas equation…</p>}>
                <GasAlveolarPanel />
              </Suspense>
            )}

            {panelTab === 'difusi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading diffusion limits…</p>}>
                <DifusiPanel />
              </Suspense>
            )}

            {panelTab === 'indera' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading dioptres and decibels…</p>}>
                <InderaPanel />
              </Suspense>
            )}

            {panelTab === 'termoregulasi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the heat balance…</p>}>
                <TermoregulasiPanel />
              </Suspense>
            )}

            {panelTab === 'asam-basa' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the acid–base plane…</p>}>
                <AsamBasaPanel />
              </Suspense>
            )}

            {panelTab === 'wilayah-abdomen' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the abdominal regions…</p>}>
                <WilayahAbdomenPanel />
              </Suspense>
            )}
            {panelTab === 'arteri' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading arterial supply…</p>}>
                <ArteriPanel />
              </Suspense>
            )}

            {panelTab === 'limfe' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading lymph nodes…</p>}>
                <LimfePanel />
              </Suspense>
            )}

            {panelTab === 'kerangka' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the skeleton…</p>}>
                <KerangkaPanel />
              </Suspense>
            )}

            {panelTab === 'kelenjar-saluran' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading glands and the urinary tract…</p>}>
                <KelenjarSaluranPanel />
              </Suspense>
            )}
            {panelTab === 'ventilasi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading segmental ventilation…</p>}>
                <VentilasiSegmenPanel />
              </Suspense>
            )}
            {panelTab === 'ventilasi-membran' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading ventilation and membrane…</p>}>
                <VentilasiMembranPanel />
              </Suspense>
            )}
            {panelTab === 'lokalisasi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading lesion localiser…</p>}>
                <LokalisasiLesiPanel />
              </Suspense>
            )}
            {panelTab === 'cardio' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the cardiovascular lab…</p>}>
                <CardioLab onBukaOrgan={onPickOrgan} awal={cardioAwal} key={cardioAwal ?? 'cardio'} />
              </Suspense>
            )}

            {panelTab === 'spesialisasi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the specialty atlas…</p>}>
                <SpecialtyLab
                  onBukaOrgan={onPickOrgan}
                  onBukaCardio={(id) => { setCardioAwal(id || null); setPanelTab('cardio') }}
                  onBukaObat={(id) => { setMolekulAwal(id); setPanelTab('molekul') }}
                />
              </Suspense>
            )}

            {panelTab === 'molekul' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the molecular lab…</p>}>
                <MolecularLab onBukaOrgan={onPickOrgan} awal={molekulAwal} key={molekulAwal ?? 'molekul'} />
              </Suspense>
            )}

            {panelTab === 'genomik' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the genomics lab…</p>}>
                <GenomicsLab
                  onBukaOrgan={onPickOrgan}
                  onBukaObat={(id) => { setMolekulAwal(id); setPanelTab('molekul') }}
                />
              </Suspense>
            )}

            {panelTab === 'genom-alfa' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the genome atlas…</p>}>
                <AlphaGenomeAtlas />
              </Suspense>
            )}

            {panelTab === 'vertikal-molekuler' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the multiscale vertical…</p>}>
                <VertikalMolekulerPanel organ3d={organ3dDariLineage} onBukaOrgan={onPickOrgan} />
              </Suspense>
            )}

            {panelTab === 'pencitraan-volumetrik' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the volumetric imaging panel…</p>}>
                <PencitraanVolumetrikPanel />
              </Suspense>
            )}

            {panelTab === 'cari' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the structure index…</p>}>
                <StructureFinder
                  onSorot={(nama) => { setActiveWorkout(null); setActiveOrgan(null); setFocusKeywords(null); setHighlighted(nama) }}
                  onLapisan={(l) => setLayers((s) => (s.has(l) ? s : new Set(s).add(l)))}
                />
              </Suspense>
            )}

            {panelTab === 'presisi' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the precision lab…</p>}>
                <WholeBodyPrecisionLab
                  onHighlight={(nodes) => { setActiveWorkout(null); setActiveOrgan(null); setHighlighted(nodes) }}
                  onFocusRegion={(keywords) => { setActiveWorkout(null); setActiveOrgan(null); setFocusKeywords(keywords) }}
                  onEnableLayer={(l) => setLayers((prev) => (prev.has(l) ? prev : new Set(prev).add(l)))}
                  onSetUnfold={setUnfold}
                  onSetDissectionDepth={setDissect}
                  onOpenSurgical={() => setPanelTab('bedah')}
                  onOpenMovement={() => setPanelTab('workout-sim')}
                />
              </Suspense>
            )}

            {panelTab === 'mesin' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the biomedical engine…</p>}>
                <BiomedicalEngineLab />
              </Suspense>
            )}

            {panelTab === 'sel' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading the cell lab…</p>}>
                <CellLab />
              </Suspense>
            )}

            {panelTab === 'bedah' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading surgery simulator…</p>}>
                <SurgicalLab
                  onKedalaman={setDissect}
                  onSorot={(nama) => { setActiveWorkout(null); setActiveOrgan(null); setFocusKeywords(null); setHighlighted(nama) }}
                />
              </Suspense>
            )}

            {panelTab === 'drugs' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading drug bank…</p>}>
                <DrugSection onHighlightSites={onHighlightSites} />
              </Suspense>
            )}

            {panelTab === 'diseases' && (
              <Suspense fallback={<p className="text-sm text-neutral-500">Loading diagnosis search…</p>}>
                <DiseaseSection onPickDiagnosis={(title) => lookup(title, [title])} />
              </Suspense>
            )}

            {panelTab === 'reference' && (
              <div className="space-y-2">
                <HierarchyGroup title="Tissue types (4)" entries={TISSUE_TYPES} onPick={onPickHierarchyEntry} onView3d={onViewLayer3d} />
                <HierarchyGroup title="Tissues under the microscope (23)" entries={TISSUE_SUBTYPES} onPick={onPickHierarchyEntry} onView3d={onViewLayer3d} />
                <HierarchyGroup title="Organ systems (11)" entries={ORGAN_SYSTEMS} onPick={onPickHierarchyEntry} onView3d={onViewLayer3d} />
                <HierarchyGroup title="Body regions (8)" entries={BODY_REGIONS} onPick={onPickHierarchyEntry} onView3d={onViewLayer3d} />
                <HierarchyGroup
                  title="Female reproductive & skin"
                  entries={IMAGE_ONLY_STRUCTURES}
                  onPick={onPickHierarchyEntry}
                  onView3d={onViewLayer3d}
                />
                <details className="rounded-xl border border-brand/20 bg-brand/[.03] p-2.5">
                  <summary className="min-h-11 cursor-pointer text-xs font-black text-brand">Sexual &amp; reproductive physiology (staged, schematic)</summary>
                  <div className="mt-2">
                    <Suspense fallback={<p className="text-sm text-neutral-500" role="status" aria-live="polite">Loading reproductive physiology…</p>}>
                      <HumanSexualReproductivePhysiologyLab />
                    </Suspense>
                  </div>
                </details>
                {/* Catatan & kurikulum kedokteran tetap tinggal di Med Study
                    Hub — isinya ratusan kilobyte dan tidak pantas ikut termuat
                    tiap kali orang memutar model 3D. Yang digabung di sini
                    adalah PINTUNYA, tepat di sebelah anatominya. */}
                <div className="rounded-xl border border-brand/30 bg-brand/5 p-2.5 dark:bg-brand/10">
                  <div className="text-sm font-bold text-ink dark:text-white">Notes &amp; curriculum</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-500">
                    Disease notes, therapy reference, OSCE stations and the preclinical curriculum, opened straight
                    at the section you need.
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { to: '/med-study?bagian=diseases', label: 'Disease notes' },
                      { to: '/med-study?bagian=therapy', label: 'Therapy reference' },
                      { to: '/med-study?bagian=usmle', label: 'Preclinical curriculum' },
                      { to: '/med-study?bagian=osce', label: 'OSCE' },
                      { to: '/med-study?bagian=practice', label: 'Question bank' },
                    ].map((l) => (
                      <Link
                        key={l.to}
                        to={l.to}
                        className="rounded-full border border-brand px-2.5 py-1 text-[11px] font-bold text-brand"
                      >
                        {l.label}
                      </Link>
                    ))}
                  </div>
                </div>
                <p className="px-1 text-[10.5px] leading-relaxed text-neutral-400">
                  These structures have no geometry in the 3D dataset — female reproductive anatomy is absent from
                  BodyParts3D entirely, and skin is deliberately stripped so the anatomy beneath it is visible. They
                  are covered here with real anatomical terms (UBERON/FMA) and freely-licensed images instead.
                </p>
              </div>
            )}
            </div>
          </FeatureErrorBoundary>
        </div>

        <div className="mt-4 min-w-0">
          {!selectedLabel && (
            // Dulu text-sm (14 px) sementara seluruh teks bantuan di panel yang
            // sama memakai 10-11 px. Satu paragraf yang setengah lebih besar
            // daripada tetangganya tidak terbaca sebagai penekanan, melainkan
            // sebagai kelalaian.
            <p className="text-[11px] leading-relaxed text-neutral-500">
              Tap a structure on the model, pick a workout target, browse the anatomy reference above, or ask a
              question — and get a plain-language explanation grounded in real ontology terms, not a diagnosis for
              you personally.
            </p>
          )}
          {selectedLabel && (
            <div className="space-y-3">
              <h3 className="text-base font-black capitalize text-ink dark:text-white">{selectedLabel}</h3>
              {(loading || asking) && <p className="text-sm text-neutral-500">Looking up ontology terms…</p>}
              {!loading && !asking && explanation && (
                <div className="space-y-1.5 rounded-xl bg-brand/5 p-3 dark:bg-brand/10">
                  <Penjelasan teks={explanation} />
                </div>
              )}
              {!loading && !asking && (
                <>
                  <TermList title="Related diseases (DOID)" terms={diseases} />
                  <TermList title="Related symptoms (HPO)" terms={phenotypes} />
                  {!diseases.length && !phenotypes.length && (
                    <p className="text-sm text-neutral-500">No ontology terms were found for this.</p>
                  )}
                </>
              )}

              <div>
                <div className="t-mikro mb-1 font-bold uppercase tracking-wide text-neutral-500">Real images</div>
                {/* Enam ragam citra NYATA untuk struktur yang sedang dipilih.
                    Tiga di antaranya radiologi — inilah pasangan dari mode
                    radiologi pada model 3D: bentuknya dipelajari di model,
                    tampilan asli modalitasnya dipelajari di sini. */}
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                  {IMAGE_KINDS.map((k) => (
                    <button
                      key={k.key}
                      onClick={() => loadImages(selectedLabel, k.key)}
                      className={`min-h-[30px] shrink-0 rounded-full border px-2.5 text-[11px] font-bold transition ${
                        imageKind === k.key
                          ? 'border-brand bg-brand text-white'
                          : 'border-neutral-200 text-neutral-500 dark:border-white/10'
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                {imagesLoading && <p className="mt-1.5 text-sm text-neutral-500">Loading images…</p>}
                {!imagesLoading && images.length === 0 && (
                  <p className="mt-1.5 text-sm text-neutral-500">No freely-licensed images found for this.</p>
                )}
                {!imagesLoading && images.length > 0 && (
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {images.map((img) => (
                      <figure key={img.url} className="overflow-hidden rounded-xl bg-neutral-50 dark:bg-white/5">
                        <img src={img.url} alt={img.title} loading="lazy" className="h-32 w-full bg-white object-contain" />
                        {/* Lisensi & pembuat WAJIB tampil — syarat CC, bukan hiasan. */}
                        <figcaption className="p-1.5">
                          <div className="line-clamp-2 text-[11px] font-semibold text-ink dark:text-white">{img.title}</div>
                          <a
                            href={img.sourcePage}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 block truncate text-[10px] text-neutral-400 underline"
                          >
                            {img.artist} · {img.license}
                          </a>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        </Fold>
        </details>

        {/* Empat paragraf sumber & sangkalan dulu tergelar penuh di kaki
            halaman dan itu bagian paling berisik dari layar ini. Atribusi CC
            tetap WAJIB ada, tapi tidak wajib selalu terbuka — di sini masih
            satu ketukan dari tempat gambarnya muncul, dan lisensi tiap berkas
            tetap tercetak pada gambarnya masing-masing. */}
        <details className="mt-4 rounded-xl border border-neutral-200 dark:border-white/10">
          <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-bold text-neutral-500">
            Sources, licences &amp; medical disclaimer
          </summary>
          <div className="space-y-1.5 border-t border-neutral-100 p-3 dark:border-white/5">
            <p className="text-[11px] leading-relaxed text-neutral-400">
              Disease and symptom terms are retrieved live from the Human Disease Ontology and Human Phenotype
              Ontology via EBI's public Ontology Lookup Service (OLS4) — general medical reference data, not a
              diagnosis. Always consult a licensed clinician about your own symptoms.
            </p>
            <p className="text-[11px] leading-relaxed text-neutral-400">
              3D anatomy model: <a href={`${import.meta.env.BASE_URL}anatomy/CREDITS.txt`} target="_blank" rel="noreferrer" className="underline">Z-Anatomy</a>,
              based on BodyParts3D — licensed under CC BY-SA 4.0. The ambient-occlusion shading is computed from the same model and carries the same licence.
            </p>
            <p className="text-[11px] leading-relaxed text-neutral-400">
              The X-ray, CT and MRI options recolour that same 3D model to match how each modality sees tissue. They
              are renderings, not scans: the shapes are real, the greyscale is an approximation. The X-ray, CT and
              MRI image tabs below a selected structure show genuine radiographs and scan slices.
            </p>
            <p className="text-[11px] leading-relaxed text-neutral-400">
              Anatomy, radiology, histology and pathology images come from <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="underline">Wikimedia Commons</a> —
              public-domain or Creative Commons files, each shown with its own author and licence. They are teaching
              images from a public archive, not photographs of you or of any patient of this clinic.
            </p>
          </div>
        </details>
      </Card>

      <details className="rounded-2xl border border-neutral-200 dark:border-white/10">
        <summary className="min-h-11 cursor-pointer list-none px-3 py-2 text-xs font-bold text-neutral-500">Medicine</summary>
      <Card>
        <SectionTitle
          icon={<IconStethoscope />}
          title="Medicine Lookup"
          subtitle="How a medicine works, which organ it acts on, and its side effects — from the official FDA label"
        />
        <form
          onSubmit={(e) => { e.preventDefault(); lookupDrug() }}
          className="mt-3 flex gap-2"
        >
          <div className="relative min-w-0 flex-1">
            <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              value={drugQuery}
              onChange={(e) => setDrugQuery(e.target.value)}
              placeholder="e.g. ibuprofen, metformin, amlodipine…"
              className="h-11 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-sm text-ink outline-none focus:border-brand dark:border-white/10 dark:bg-white/5 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={drugLoading || !drugQuery.trim()}
            className="liquid-glass-btn liquid-glass-btn--primary flex h-11 shrink-0 items-center rounded-xl px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {drugLoading ? 'Looking up…' : 'Search'}
          </button>
        </form>

        {drugError && <p className="mt-3 text-sm text-neutral-500">{drugError}</p>}

        {drugInfo && (
          <div className="mt-4 space-y-3">
            <h3 className="text-base font-black text-ink dark:text-white">
              {drugInfo.brandName}
              {drugInfo.genericName && drugInfo.genericName.toLowerCase() !== drugInfo.brandName.toLowerCase() && (
                <span className="ml-1.5 text-sm font-semibold text-neutral-500">({drugInfo.genericName})</span>
              )}
            </h3>
            {drugExplanation && (
              <p className="rounded-xl bg-brand/5 p-3 text-sm leading-relaxed text-ink dark:bg-brand/10 dark:text-white">
                {drugExplanation}
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {drugInfo.purpose && (
                <div className="rounded-xl bg-neutral-50 p-2.5 dark:bg-white/5">
                  <div className="t-mikro font-bold uppercase tracking-wide text-neutral-500">Purpose</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">{drugInfo.purpose}</p>
                </div>
              )}
              {drugInfo.mechanismOfAction && (
                <div className="rounded-xl bg-neutral-50 p-2.5 dark:bg-white/5">
                  <div className="t-mikro font-bold uppercase tracking-wide text-neutral-500">Mechanism of action</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">{drugInfo.mechanismOfAction}</p>
                </div>
              )}
              {drugInfo.adverseReactions && (
                <div className="rounded-xl bg-neutral-50 p-2.5 dark:bg-white/5">
                  <div className="t-mikro font-bold uppercase tracking-wide text-neutral-500">Adverse reactions</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">{drugInfo.adverseReactions}</p>
                </div>
              )}
              {drugInfo.warnings && (
                <div className="rounded-xl bg-red-50 p-2.5 dark:bg-red-500/10">
                  <div className="t-mikro font-bold uppercase tracking-wide text-red-500">Warnings</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-red-700 dark:text-red-300">{drugInfo.warnings}</p>
                </div>
              )}
            </div>
          </div>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-neutral-400">
          Drug information is retrieved live from the official FDA drug label via openFDA — general reference
          information, not medical advice. Always follow your prescriber's instructions and the physical package
          insert; ask a doctor or pharmacist about your own medications and doses.
        </p>
      </Card>
      </details>
    </div>
  )
}

export default BodyExplorer
