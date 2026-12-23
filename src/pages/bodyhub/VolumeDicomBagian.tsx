import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlaneViewer } from '../../components/PlaneViewerMpr'
import { IrisMiringViewer, type SlabIris } from '../../components/digital-twin/IrisMiringViewer'
import { POSE_AWAL, bidangPotongDariPose, type PoseIris } from '../../lib/pencitraan/bidangIris'
import { buatRuangPasien, diagonalMm, indeksKePasien } from '../../lib/pencitraan/ruangPasien'
import { bacaNifti4D, gunzipInBrowser, isGzipBuffer, type SumberKoordinatNifti } from '../../lib/pencitraan/bacaNifti'
import {
  SCHEMA_SESI_VOLUMETRIK,
  hapusSesiVolumetrik,
  kunciVolumeDariSha,
  muatSesiVolumetrik,
  simpanSesiVolumetrik,
  type PengukuranIrisan,
  type SesiVolumetrikTersimpan,
  type StorageLike,
} from '../../lib/pencitraan/sesiIrisan'
import { ambilMaskerIrisanMpr, catatSegmentasi, eksporStlDariMasker, hexKeRgb, RIWAYAT_SEGMENTASI_AWAL, tumbuhWilayah3D, ulangiSegmentasi, urungkanSegmentasi, type RiwayatSegmentasi } from '../../lib/pencitraan/segmentasiVolume'
import { deteksiPerangkatSpasial, petakanSumbuSpaceMouse, SPACEMOUSE_DEFAULT_CONFIG, type SpaceMouseConfig } from '../../lib/pencitraan/spatialDevices'
import { publishSpatialImagingFinding, type SpatialImagingAnnotationItem, type SpatialImagingClinicalFinding, type SpatialImagingMeasurementItem } from '../../domains/body-exposure/engine/bodyDigitalTwinEmrBus'
import { useOptionalStore } from '../../lib/store'
import { fetchSpatialFindingById, saveSpatialFindingToServer, updateSpatialFindingOnServer } from '../../shared/api/spatialFindingsClient'
import { bacaFindingIdDariQuery, buatTautanKembaliEmr, hapusKonteksKlinisSpasial, muatKonteksKlinisSpasial, SCHEMA_KONTEKS_KLINIS_SPASIAL, simpanKonteksKlinisSpasial, type KonteksKlinisSpasial } from '../../lib/pencitraan/konteksKlinisSpasial'
import { konversiPengukuranIrisanKeSpasial, type PengukuranSpasialKalibrasi } from '../../lib/pencitraan/ukurSpasial3d'
import { skalaBidang } from '../../lib/ukurMpr'
import { kursorKeKotak, type KursorVoksel } from '../../lib/sinkronMpr3d'
import { lapisanAwalCt, lapisanAwalRelatif, type LapisanVolume } from '../../lib/lapisanVolume'
import { BIDANG_AWAL, type BidangMiring } from '../../lib/bidangPotong'
import { buatResep, bacaResep, cocokkanResep, sha256Hex, BATAS_RESEP } from '../../lib/resepRender'
import { Prosa } from '../../components/ui/Prosa'
import { bacaDicom, urutkanSeri, JENDELA_CT, type Citra } from '../../lib/dicom'
import { buatVolumeMpr, ambilIrisanMpr, labelBidangMpr, type VolumeMpr } from '../../lib/dicomMpr'
import {
  susunVolumeTekstur, jendelaAwalVolume, BATAS_VOLUME,
  type VolumeTekstur,
} from '../../lib/volumeTekstur'
import {
  VolumeDicom3D, MODE_RENDER, type ModeRender, type PotongVolume,
} from '../../components/VolumeDicom3D'
import {
  queryDicomWebStudy,
  validateDicomUid,
  validatePacsEndpointUrl,
} from '../../domains/clinical-operations'

type SumberKoordinatStudi = 'dicom_lps' | SumberKoordinatNifti

function safeLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

function safeSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

function readFindingIdFromHash(): string | null {
  try {
    if (typeof window === 'undefined') return null
    const hash = window.location.hash || ''
    const qIdx = hash.indexOf('?')
    if (qIdx >= 0) return bacaFindingIdDariQuery(hash.slice(qIdx + 1))
    return bacaFindingIdDariQuery(window.location.search || '')
  } catch {
    return null
  }
}

type Keadaan =
  | { tahap: 'kosong' }
  | { tahap: 'membaca'; jumlah: number }
  | { tahap: 'gagal'; alasan: string }
  | { tahap: 'siap'; tekstur: VolumeTekstur; volume: VolumeMpr; bingkaiWaktu?: readonly VolumeMpr[]; selangWaktuDetik?: number | null; jumlah: number; modalitas: string; ditolak: string[]; sha256: string[]; seriesUid?: string; sumberKoordinat?: SumberKoordinatStudi }

function GeserHu({ label, nilai, min, maks, onUbah }: {
  label: string; nilai: number; min: number; maks: number; onUbah: (n: number) => void
}) {
  return (
    <label className="mt-2 block">
      <span className="flex items-baseline justify-between text-[11px] font-bold text-ink dark:text-white">
        <span>{label}</span>
        <span className="tabular-nums text-neutral-500">{Math.round(nilai)}</span>
      </span>
      <input
        type="range" min={Math.floor(min)} max={Math.ceil(maks)} step={1} value={nilai}
        onChange={(e) => onUbah(Number(e.target.value))}
        aria-label={label}
        className="mt-1.5 h-11 w-full accent-brand"
      />
    </label>
  )
}

function GeserPotong({ label, nilai, onUbah }: { label: string; nilai: number; onUbah: (n: number) => void }) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[.08em] text-neutral-500 dark:text-neutral-300">
        <span>{label}</span><span className="tabular-nums">{Math.round(nilai * 100)}%</span>
      </span>
      <input
        type="range" min={0.05} max={1} step={0.01} value={nilai}
        onChange={(e) => onUbah(Number(e.target.value))}
        aria-label={`${label} clipping plane`}
        className="h-11 w-full accent-brand"
      />
    </label>
  )
}

export function VolumeDicomBagian() {
  const optStore = useOptionalStore()
  const [keadaan, setKeadaan] = useState<Keadaan>({ tahap: 'kosong' })
  const [bawah, setBawah] = useState(0)
  const [atas, setAtas] = useState(1)
  const [kepekatan, setKepekatan] = useState(0.12)
  const [mode, setMode] = useState<ModeRender>('volume')
  const [pajanan, setPajanan] = useState(1)
  const [potong, setPotong] = useState<PotongVolume>([1, 1, 1])
  const [lapisan, setLapisan] = useState<LapisanVolume[]>([])
  const [halus, setHalus] = useState(1.5)
  const [bidang, setBidang] = useState<BidangMiring>(BIDANG_AWAL)
  const [potongPose, setPotongPose] = useState<{ aktif: boolean; balik: boolean }>({ aktif: false, balik: false })
  // MPR sinkron: satu kursor voksel untuk tiga bidang DAN penanda 3D.
  const [kursor, setKursor] = useState<KursorVoksel>({ x: 0, y: 0, z: 0 })
  const [jendela, setJendela] = useState({ pusat: 40, lebar: 400 })
  const [ukur, setUkur] = useState(false)
  const [pose, setPose] = useState<PoseIris>(POSE_AWAL)
  const [slab, setSlab] = useState<SlabIris>({ mode: 'tunggal', tebalMm: 10 })
  const [irisTampil, setIrisTampil] = useState(true)
  const [pengukuran, setPengukuran] = useState<PengukuranIrisan[]>([])
  const [pengukuranKalibrasi, setPengukuranKalibrasi] = useState<SpatialImagingMeasurementItem[]>([])
  const [anotasiSpasial, setAnotasiSpasial] = useState<SpatialImagingAnnotationItem[]>([])
  const [viewpoints, setViewpoints] = useState<Array<{ id: string; label: string; pose: PoseIris; slab: SlabIris; kursor: KursorVoksel; potongPoseAktif: boolean; createdAt: string }>>([])
  const [anotasiLabel, setAnotasiLabel] = useState('')
  const [anotasiNote, setAnotasiNote] = useState('')
  const [aktifTemuan, setAktifTemuan] = useState<SpatialImagingClinicalFinding | null>(null)
  const [konteksKlinis, setKonteksKlinis] = useState<KonteksKlinisSpasial | null>(null)
  const [statusSimpanKlinis, setStatusSimpanKlinis] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'conflict' | 'error'>('idle')
  const [pesanKlinis, setPesanKlinis] = useState<string | null>(null)
  const [konflikTemuan, setKonflikTemuan] = useState<SpatialImagingClinicalFinding | null>(null)
  const [pesanSesi, setPesanSesi] = useState<string | null>(null)
  const [pesanResep, setPesanResep] = useState<{ nada: 'ok' | 'peringatan'; teks: string } | null>(null)
  const resepRef = useRef<HTMLInputElement | null>(null)
  const masukanRef = useRef<HTMLInputElement | null>(null)

  const [pacsUrl, setPacsUrl] = useState('')
  const [studyUid, setStudyUid] = useState('')
  const [pacsStatus, setPacsStatus] = useState<string | null>(null)
  const [pacsLoading, setPacsLoading] = useState(false)
  const [pacsOpen, setPacsOpen] = useState(false)
  const [segRiwayat, setSegRiwayat] = useState<RiwayatSegmentasi>(RIWAYAT_SEGMENTASI_AWAL)
  const [segLabel, setSegLabel] = useState('Target structure')
  const [segPesan, setSegPesan] = useState<string | null>(null)
  const [spaceCfg, setSpaceCfg] = useState<SpaceMouseConfig>(SPACEMOUSE_DEFAULT_CONFIG)
  const [segWarna, setSegWarna] = useState('#06b6d4')
  const [segTampil, setSegTampil] = useState(true)
  const [segOpasitas, setSegOpasitas] = useState(0.45)
  const [waktuIdx, setWaktuIdx] = useState(0)
  const [putar4d, setPutar4d] = useState(false)
  const [pollingGamepad, setPollingGamepad] = useState(false)
  const [namaGamepad, setNamaGamepad] = useState<string | null>(null)
  const perangkatSpasial = useMemo(() => deteksiPerangkatSpasial(), [])
  const activePatientId = optStore?.activePatient?.id && optStore.activePatient.id !== 'none' ? optStore.activePatient.id : null
  const activeEncounterId = activePatientId ? (optStore?.state.records[activePatientId]?.id ?? null) : null
  const [hashFindingId, setHashFindingId] = useState<string | null>(() => readFindingIdFromHash())
  useEffect(() => {
    const syncHash = () => setHashFindingId(readFindingIdFromHash())
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [])

  const terapkanTemuanKlinis = useCallback((finding: SpatialImagingClinicalFinding) => {
    setAktifTemuan(finding)
    setKonflikTemuan(null)
    setStatusSimpanKlinis('saved')
    if (finding.poseIris) {
      setPose({
        dasar: finding.poseIris.dasar,
        sudut: [...finding.poseIris.sudut] as [number, number, number],
        geserMm: [...finding.poseIris.geserMm] as [number, number, number],
      })
    }
    if (finding.slab) setSlab({ mode: finding.slab.mode, tebalMm: finding.slab.tebalMm })
    setKursor({ x: finding.voxelCoord[0], y: finding.voxelCoord[1], z: finding.voxelCoord[2] })
    if (typeof finding.waktuIdx === 'number') setWaktuIdx(finding.waktuIdx)
    if (finding.anatomicalEntity || finding.labelNama) setSegLabel(finding.anatomicalEntity ?? finding.labelNama)
    if (finding.studyUid || finding.seriesUid) setStudyUid(finding.studyUid ?? finding.seriesUid ?? '')
    setPengukuranKalibrasi([...(finding.measurements ?? [])])
    setAnotasiSpasial([...(finding.annotations ?? [])])
  }, [])

  // Restore bidirectional Clinical EMR -> Body Slice-AR context on mount, reload, hash back/forward, or patient switch
  useEffect(() => {
    const storedCtx = muatKonteksKlinisSpasial(safeSessionStorage(), activePatientId)
    setKonteksKlinis(storedCtx)
    const targetFindingId = hashFindingId ?? storedCtx?.findingId ?? null
    if (!targetFindingId) {
      if (aktifTemuan && activePatientId && aktifTemuan.patientId && aktifTemuan.patientId !== activePatientId) {
        setAktifTemuan(null)
        setPengukuranKalibrasi([])
        setAnotasiSpasial([])
        setViewpoints([])
        setPesanKlinis('Cleared prior patient spatial context after patient switch.')
      }
      return
    }
    const ctrl = new AbortController()
    void fetchSpatialFindingById(targetFindingId, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted) return
      if (!res.ok) {
        setPesanKlinis(`Could not restore spatial finding (${res.error}); verify authorization and patient selection.`)
        return
      }
      if (activePatientId && res.data.patientId && res.data.patientId !== activePatientId) {
        hapusKonteksKlinisSpasial(safeSessionStorage())
        setAktifTemuan(null)
        setPesanKlinis('Blocked cross-patient spatial context: finding does not belong to the active patient.')
        return
      }
      terapkanTemuanKlinis(res.data)
      if (res.data.patientId) {
        const nextCtx: KonteksKlinisSpasial = {
          schema: SCHEMA_KONTEKS_KLINIS_SPASIAL,
          findingId: res.data.id,
          patientId: res.data.patientId,
          encounterId: res.data.encounterId ?? activeEncounterId,
          returnPath: '/emr',
          modality: res.data.modality,
          sourceVolumeKey: res.data.volumeKey ?? null,
          studyUid: res.data.studyUid ?? null,
          seriesUid: res.data.seriesUid ?? null,
          frameOfReferenceUid: res.data.frameOfReferenceUid ?? null,
          anatomicalEntity: res.data.anatomicalEntity ?? res.data.labelNama,
          updatedAt: new Date().toISOString(),
        }
        simpanKonteksKlinisSpasial(safeSessionStorage(), nextCtx)
        setKonteksKlinis(nextCtx)
      }
      setPesanKlinis(`Restored spatial finding ${res.data.labelNama} (v${res.data.version ?? 1}) with saved pose, voxel cursor, and ${(res.data.measurements ?? []).length} calibrated measurement(s).`)
    })
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePatientId, hashFindingId])

  const handlePacsQuery = async () => {
    if (!pacsUrl.trim() || !studyUid.trim()) {
      setPacsStatus('Enter both PACS endpoint URL and Study UID')
      return
    }
    const uidCheck = validateDicomUid(studyUid.trim())
    if (!uidCheck.valid) {
      setPacsStatus(`UID Error: ${uidCheck.error}`)
      return
    }
    const urlCheck = validatePacsEndpointUrl(pacsUrl.trim(), { allowLocalDevServer: true })
    if (!urlCheck.valid) {
      setPacsStatus(`URL Error: ${urlCheck.error}`)
      return
    }

    setPacsLoading(true)
    setPacsStatus('Connecting to DICOMweb endpoint…')
    try {
      const res = await queryDicomWebStudy({
        pacsBaseUrl: pacsUrl.trim(),
        studyInstanceUid: studyUid.trim(),
        authenticatedPatientId: 'PT-ACTIVE',
        allowLocalDevServer: true,
      })
      if (res.status === 'SUCCESS') {
        setPacsStatus(`Connected: Found study ${studyUid.slice(0, 16)}… (${res.modality})`)
      } else {
        setPacsStatus(`PACS ${res.status}: ${res.error ?? 'Query returned no matching series'}`)
      }
    } catch (e: unknown) {
      setPacsStatus(`PACS Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPacsLoading(false)
    }
  }

  const ubahPotong = (sumbu: 0 | 1 | 2, nilai: number) => {
    setPotong((lama) => lama.map((v, i) => i === sumbu ? nilai : v) as PotongVolume)
  }

  const terapkanSesi = useCallback((sesi: SesiVolumetrikTersimpan, vol: VolumeMpr, totalWaktu: number) => {
    setMode(sesi.mode)
    setPose(sesi.pose)
    setSlab(sesi.slab)
    setPotongPose(sesi.potongPose)
    setIrisTampil(sesi.irisTampil)
    setKursor({
      x: Math.max(0, Math.min(vol.kolom - 1, sesi.kursor.x)),
      y: Math.max(0, Math.min(vol.baris - 1, sesi.kursor.y)),
      z: Math.max(0, Math.min(vol.kedalaman - 1, sesi.kursor.z)),
    })
    setJendela(sesi.jendela)
    setWaktuIdx(Math.max(0, Math.min(Math.max(0, totalWaktu - 1), sesi.waktuIdx)))
    setPengukuran([...sesi.pengukuran])
    setPesanSesi(`Restored saved Slice-AR session (${sesi.pengukuran.length} measurement(s), ${sesi.pose.dasar} plane).`)
  }, [])

  // Menerima FileList dari pemilih berkas, dan juga File[] untuk seri contoh
  // sintetis, yang dibangkitkan di browser dan tidak pernah lewat pemilih.
  const muat = useCallback(async (berkas: FileList | readonly File[] | null) => {
    if (!berkas || berkas.length === 0) return
    setKeadaan({ tahap: 'membaca', jumlah: berkas.length })

    const berkasArray = Array.from(berkas)
    const niftiFile = berkasArray.find((f) => /\.nii(\.gz)?$/i.test(f.name))
    if (niftiFile) {
      try {
        const rawBuf = await niftiFile.arrayBuffer()
        const sidikHex = await sha256Hex(rawBuf)
        const inflated = isGzipBuffer(rawBuf) ? await gunzipInBrowser(rawBuf) : rawBuf
        const parsed = bacaNifti4D(inflated, { namaBerkas: niftiFile.name })
        if (!parsed.ok) { setKeadaan({ tahap: 'gagal', alasan: parsed.alasan }); return }
        const vol0 = parsed.bingkaiWaktu[0]
        const jendelaNii = jendelaAwalVolume(vol0)
        const teksturNii = susunVolumeTekstur(vol0, jendelaNii)
        if (!teksturNii.ok) { setKeadaan({ tahap: 'gagal', alasan: teksturNii.alasan }); return }
        setBawah(jendelaNii.bawah + (jendelaNii.atas - jendelaNii.bawah) * 0.35)
        setAtas(jendelaNii.atas)
        setPotong([1, 1, 1])
        setSegRiwayat(RIWAYAT_SEGMENTASI_AWAL)
        setSegPesan(null)
        setPutar4d(false)
        setLapisan(lapisanAwalRelatif(jendelaNii))
        const sidik = [sidikHex]
        const tersimpan = muatSesiVolumetrik(safeLocalStorage(), sidik)
        if (aktifTemuan) {
          setMode('volume')
          if (aktifTemuan.poseIris) setPose({ dasar: aktifTemuan.poseIris.dasar, sudut: [...aktifTemuan.poseIris.sudut] as [number, number, number], geserMm: [...aktifTemuan.poseIris.geserMm] as [number, number, number] })
          if (aktifTemuan.slab) setSlab({ mode: aktifTemuan.slab.mode, tebalMm: aktifTemuan.slab.tebalMm })
          setPotongPose({ aktif: false, balik: false })
          setIrisTampil(true)
          setWaktuIdx(typeof aktifTemuan.waktuIdx === 'number' ? Math.max(0, Math.min(parsed.bingkaiWaktu.length - 1, aktifTemuan.waktuIdx)) : 0)
          setKursor({
            x: Math.max(0, Math.min(vol0.kolom - 1, aktifTemuan.voxelCoord[0])),
            y: Math.max(0, Math.min(vol0.baris - 1, aktifTemuan.voxelCoord[1])),
            z: Math.max(0, Math.min(vol0.kedalaman - 1, aktifTemuan.voxelCoord[2])),
          })
          setJendela({ pusat: (jendelaNii.bawah + jendelaNii.atas) / 2, lebar: Math.max(1, jendelaNii.atas - jendelaNii.bawah) })
          setPesanSesi(`Applied active clinical finding (${aktifTemuan.labelNama}) pose and cursor to loaded NIfTI volume.`)
        } else if (tersimpan) {
          terapkanSesi(tersimpan, vol0, parsed.bingkaiWaktu.length)
        } else {
          setMode('volume')
          setPose(POSE_AWAL)
          setPotongPose({ aktif: false, balik: false })
          setIrisTampil(true)
          setWaktuIdx(0)
          setKursor({ x: Math.floor(vol0.kolom / 2), y: Math.floor(vol0.baris / 2), z: Math.floor(vol0.kedalaman / 2) })
          setJendela({ pusat: (jendelaNii.bawah + jendelaNii.atas) / 2, lebar: Math.max(1, jendelaNii.atas - jendelaNii.bawah) })
          setPengukuran([])
          setPesanSesi(null)
        }
        setKeadaan({
          tahap: 'siap', tekstur: teksturNii.tekstur, volume: vol0,
          bingkaiWaktu: parsed.bingkaiWaktu, selangWaktuDetik: parsed.selangWaktuDetik,
          jumlah: vol0.kedalaman, modalitas: vol0.irisan[0]?.modalitas ?? 'MR', ditolak: [], sha256: sidik,
          sumberKoordinat: parsed.sumberKoordinat,
        })
        setPesanResep(null)
      } catch (err: unknown) {
        setKeadaan({ tahap: 'gagal', alasan: err instanceof Error ? err.message : 'Failed to decode NIfTI volume.' })
      }
      return
    }

    const citra: Citra[] = []
    const ditolak: string[] = []
    const sidik: string[] = []
    for (const f of berkasArray) {
      try {
        const buf = await f.arrayBuffer()
        const hasil = bacaDicom(buf)
        if (hasil.ok) { citra.push(hasil.data); sidik.push(await sha256Hex(buf)) }
        else ditolak.push(`${f.name}: ${hasil.alasan}`)
      } catch {
        ditolak.push(`${f.name}: could not be read`)
      }
    }

    if (citra.length === 0) {
      setKeadaan({ tahap: 'gagal', alasan: ditolak.length ? ditolak.join(' · ') : 'No DICOM image was found in that selection.' })
      return
    }

    const volume = buatVolumeMpr(urutkanSeri(citra.map((c) => ({ citra: c }))).map((x) => x.citra))
    if (!volume.ok) {
      setKeadaan({ tahap: 'gagal', alasan: volume.alasan })
      return
    }

    const jendela = jendelaAwalVolume(volume.volume)
    const tekstur = susunVolumeTekstur(volume.volume, jendela)
    if (!tekstur.ok) {
      setKeadaan({ tahap: 'gagal', alasan: tekstur.alasan })
      return
    }

    setBawah(jendela.bawah + (jendela.atas - jendela.bawah) * 0.35)
    setAtas(jendela.atas)
    setPotong([1, 1, 1])
    setSegRiwayat(RIWAYAT_SEGMENTASI_AWAL)
    setSegPesan(null)
    setWaktuIdx(0)
    setPutar4d(false)
    // Lapisan awal: kelas HU bersumber untuk CT; pecahan jendela tanpa nama jaringan untuk MRI.
    setLapisan(citra[0].modalitas === 'CT' ? lapisanAwalCt() : lapisanAwalRelatif(jendela))
    const tersimpan = muatSesiVolumetrik(safeLocalStorage(), sidik)
    if (aktifTemuan) {
      setMode('volume')
      if (aktifTemuan.poseIris) setPose({ dasar: aktifTemuan.poseIris.dasar, sudut: [...aktifTemuan.poseIris.sudut] as [number, number, number], geserMm: [...aktifTemuan.poseIris.geserMm] as [number, number, number] })
      if (aktifTemuan.slab) setSlab({ mode: aktifTemuan.slab.mode, tebalMm: aktifTemuan.slab.tebalMm })
      setPotongPose({ aktif: false, balik: false })
      setIrisTampil(true)
      setKursor({
        x: Math.max(0, Math.min(volume.volume.kolom - 1, aktifTemuan.voxelCoord[0])),
        y: Math.max(0, Math.min(volume.volume.baris - 1, aktifTemuan.voxelCoord[1])),
        z: Math.max(0, Math.min(volume.volume.kedalaman - 1, aktifTemuan.voxelCoord[2])),
      })
      setJendela(citra[0].modalitas === 'CT' ? { pusat: 40, lebar: 400 } : { pusat: (jendela.bawah + jendela.atas) / 2, lebar: Math.max(1, jendela.atas - jendela.bawah) })
      setPesanSesi(`Applied active clinical finding (${aktifTemuan.labelNama}) pose and cursor to loaded DICOM series.`)
    } else if (tersimpan) {
      terapkanSesi(tersimpan, volume.volume, 1)
    } else {
      setMode('volume')
      setPose(POSE_AWAL)
      setPotongPose({ aktif: false, balik: false })
      setIrisTampil(true)
      setKursor({ x: Math.floor(volume.volume.kolom / 2), y: Math.floor(volume.volume.baris / 2), z: Math.floor(volume.volume.kedalaman / 2) })
      setJendela(citra[0].modalitas === 'CT' ? { pusat: 40, lebar: 400 } : { pusat: (jendela.bawah + jendela.atas) / 2, lebar: Math.max(1, jendela.atas - jendela.bawah) })
      setPengukuran([])
      setPesanSesi(null)
    }
    setKeadaan({
      tahap: 'siap', tekstur: tekstur.tekstur, volume: volume.volume, jumlah: citra.length,
      modalitas: citra[0].modalitas, ditolak, sha256: sidik, seriesUid: citra[0].seriesInstanceUid,
      sumberKoordinat: 'dicom_lps',
    })
    setPesanResep(null)
  }, [terapkanSesi, aktifTemuan])

  // Seri contoh: fantom CT sintetis yang dibangkitkan di sini dari rumus
  // (src/lib/pencitraan/fantomCt.ts), lalu dialirkan lewat jalur yang sama
  // dengan berkas unggahan — pengurai, penyusun volume dan ray-cast yang sama.
  // Gunanya satu: siapa pun bisa membuka penampil ini tanpa folder DICOM
  // sendiri. Isinya bukan pasien dan bukan anatomi, jadi tidak boleh dibaca
  // sebagai citra klinis.
  const muatContoh = useCallback(async () => {
    setKeadaan({ tahap: 'membaca', jumlah: 48 })
    try {
      // Dimuat saat ditekan, bukan saat halaman dibuka, supaya pembangkitnya
      // tidak ikut masuk ke berkas JS pertama dan menekan anggaran muat awal.
      const { seriFantomCt, CONTOH_FANTOM } = await import('../../lib/pencitraan/fantomCt')
      const irisan = seriFantomCt(CONTOH_FANTOM)
      const berkas = irisan.map((x) => new File([x.isi], x.nama, { type: 'application/dicom' }))
      await muat(berkas)
    } catch {
      setKeadaan({ tahap: 'gagal', alasan: 'The synthetic sample study could not be built in this browser.' })
    }
  }, [muat])

  const siap = keadaan.tahap === 'siap' ? keadaan : null
  const volumeAktif = useMemo(() => {
    if (!siap) return null
    if (siap.bingkaiWaktu && siap.bingkaiWaktu.length > 1) {
      return siap.bingkaiWaktu[Math.max(0, Math.min(siap.bingkaiWaktu.length - 1, waktuIdx))]
    }
    return siap.volume
  }, [siap, waktuIdx])
  const teksturAktif = useMemo(() => {
    if (!siap) return null
    if (siap.bingkaiWaktu && siap.bingkaiWaktu.length > 1 && volumeAktif && waktuIdx > 0) {
      const frameTex = susunVolumeTekstur(volumeAktif, siap.tekstur.jendela)
      if (frameTex.ok) return frameTex.tekstur
    }
    return siap.tekstur
  }, [siap, volumeAktif, waktuIdx])
  const ruangPasien = useMemo(() => (volumeAktif ? buatRuangPasien(volumeAktif) : null), [volumeAktif])
  const segRgb = useMemo(() => hexKeRgb(segWarna), [segWarna])
  const segMaskAktif = segTampil && segRiwayat.aktif ? segRiwayat.aktif.mask : undefined

  useEffect(() => {
    const total = siap?.bingkaiWaktu?.length ?? 0
    if (!putar4d || total < 2) return
    const ms = Math.max(120, Math.min(1000, Math.round((siap?.selangWaktuDetik ?? 0.25) * 1000)))
    const id = window.setInterval(() => setWaktuIdx((t) => (t + 1) % total), ms)
    return () => window.clearInterval(id)
  }, [putar4d, siap])

  useEffect(() => {
    if (!pollingGamepad || !ruangPasien || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      setNamaGamepad(null)
      return
    }
    const halfDiag = diagonalMm(ruangPasien) / 2
    let raf = 0
    const step = () => {
      const pads = Array.from(navigator.getGamepads()).filter((g): g is Gamepad => Boolean(g && g.connected))
      if (pads.length > 0) {
        const pad = pads[0]
        setNamaGamepad(pad.id)
        const ax = pad.axes
        const vec: [number, number, number, number, number, number] = [
          ax[0] ?? 0, ax[1] ?? 0, ax[2] ?? 0, ax[3] ?? 0, ax[4] ?? 0, ax[5] ?? 0,
        ]
        if (vec.some((v) => Math.abs(v) > spaceCfg.deadZone)) {
          setPose((prev) => petakanSumbuSpaceMouse(prev, vec, spaceCfg, halfDiag))
        }
      } else {
        setNamaGamepad(null)
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [pollingGamepad, ruangPasien, spaceCfg])
  const bidangKotakPose = useMemo(
    () => (ruangPasien && potongPose.aktif ? bidangPotongDariPose(ruangPasien, pose, potongPose.balik) : undefined),
    [ruangPasien, pose, potongPose],
  )
  const bidangMpr = useMemo(() => volumeAktif ? {
    aksial: ambilIrisanMpr(volumeAktif, 'source', kursor),
    koronal: ambilIrisanMpr(volumeAktif, 'cross-row', kursor),
    sagital: ambilIrisanMpr(volumeAktif, 'cross-column', kursor),
    maskAksial: segMaskAktif ? ambilMaskerIrisanMpr(segMaskAktif, volumeAktif, 'source', kursor) : undefined,
    maskKoronal: segMaskAktif ? ambilMaskerIrisanMpr(segMaskAktif, volumeAktif, 'cross-row', kursor) : undefined,
    maskSagital: segMaskAktif ? ambilMaskerIrisanMpr(segMaskAktif, volumeAktif, 'cross-column', kursor) : undefined,
    label: labelBidangMpr(volumeAktif.irisan[0]?.deskripsiSeri, volumeAktif.orientasiPasien),
  } : null, [volumeAktif, kursor, segMaskAktif])

  const loadedVolumeKey = keadaan.tahap === 'siap' ? kunciVolumeDariSha(keadaan.sha256) : null
  const loadedShaPrefix = keadaan.tahap === 'siap' ? (keadaan.sha256[0]?.slice(0, 16) ?? null) : null
  const volumeMatched = Boolean(
    aktifTemuan &&
      ((aktifTemuan.volumeKey && loadedVolumeKey && aktifTemuan.volumeKey === loadedVolumeKey) ||
        (aktifTemuan.volumeSha256Prefix && loadedShaPrefix && aktifTemuan.volumeSha256Prefix === loadedShaPrefix)),
  )

  const simpanPembaruanTemuan = async () => {
    if (!aktifTemuan) return
    setStatusSimpanKlinis('saving')
    const ptMm: [number, number, number] = ruangPasien
      ? indeksKePasien(ruangPasien, kursor.x, kursor.y, kursor.z).map((n) => Number(n.toFixed(2))) as [number, number, number]
      : [...aktifTemuan.patientCoordMm] as [number, number, number]
    const allMeas: SpatialImagingMeasurementItem[] = [
      ...pengukuranKalibrasi,
      ...pengukuran
        .filter((m) => !pengukuranKalibrasi.some((c) => c.id === m.id))
        .map((m) => konversiPengukuranIrisanKeSpasial(m, loadedVolumeKey ?? aktifTemuan.volumeKey ?? null)),
    ]
    const res = await updateSpatialFindingOnServer(aktifTemuan.id, {
      expectedVersion: aktifTemuan.version ?? 1,
      encounterId: aktifTemuan.encounterId ?? activeEncounterId,
      volumeKey: loadedVolumeKey ?? aktifTemuan.volumeKey ?? null,
      anatomicalEntity: segLabel.trim() || aktifTemuan.anatomicalEntity || aktifTemuan.labelNama,
      poseIris: pose,
      slab,
      waktuIdx,
      voxelCoord: [kursor.x, kursor.y, kursor.z],
      patientCoordMm: ptMm,
      slicePlaneSummary: `${pose.dasar} tilt=[${pose.sudut.map((n) => Math.round(n)).join('°,')}°] shift=[${pose.geserMm.map((n) => Math.round(n)).join(',')} mm]`,
      measurements: allMeas,
      annotations: anotasiSpasial,
      changeSummary: 'slice_ar_pose_measurements_and_annotations_saved',
    })
    if (res.ok) {
      terapkanTemuanKlinis(res.data)
      publishSpatialImagingFinding(res.data)
      setPesanKlinis(`Saved v${res.data.version ?? 1} (${(res.data.measurements ?? []).length} measurement(s), ${(res.data.annotations ?? []).length} annotation(s)) to patient clinical record.`)
      return
    }
    if (res.status === 409 && res.currentFinding) {
      setStatusSimpanKlinis('conflict')
      setKonflikTemuan(res.currentFinding)
      setPesanKlinis(`Version conflict (server is at v${res.currentVersion ?? res.currentFinding.version ?? 1}); reload latest server record before saving.`)
      return
    }
    setStatusSimpanKlinis('error')
    setPesanKlinis(`Save failed (${res.error}); unsaved measurements remain in this viewport until retry.`)
  }

  return (
    <div className="rounded-2xl border border-neutral-200/70 bg-white/70 p-2.5 sm:p-3.5 dark:border-white/10 dark:bg-white/[.03]">
      {(aktifTemuan || konteksKlinis || pesanKlinis) && (
        <div className="mb-3 space-y-2 rounded-xl border border-cyan-500/35 bg-neutral-950 p-3 text-xs text-slate-100" data-slice-ar-clinical-context="v1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                Bidirectional Clinical Spatial Encounter · clinicallyReviewed: false (C6 deferred)
              </div>
              <div className="text-sm font-extrabold text-white">
                {aktifTemuan ? `${aktifTemuan.labelNama} (v${aktifTemuan.version ?? 1})` : 'Active Clinical Encounter Spatial Workspace'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {aktifTemuan && (
                <button
                  type="button"
                  data-slice-ar-save-finding="true"
                  disabled={statusSimpanKlinis === 'saving'}
                  onClick={() => void simpanPembaruanTemuan()}
                  className="min-h-11 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white disabled:opacity-50"
                >
                  {statusSimpanKlinis === 'saving' ? 'Saving…' : 'Save Updates to Finding'}
                </button>
              )}
              {konflikTemuan && (
                <button
                  type="button"
                  onClick={() => terapkanTemuanKlinis(konflikTemuan)}
                  className="min-h-11 rounded-lg bg-amber-600 px-3 text-xs font-black text-white"
                >
                  Reload Server v{konflikTemuan.version ?? 1}
                </button>
              )}
              <button
                type="button"
                data-slice-ar-sync-3d-cut="true"
                aria-pressed={potongPose.aktif}
                onClick={() => {
                  setPotongPose((p) => {
                    const nextAktif = !p.aktif
                    if (nextAktif) setBidang((b) => ({ ...b, aktif: false }))
                    return { ...p, aktif: nextAktif }
                  })
                }}
                className={`min-h-11 rounded-lg border px-2.5 text-xs font-bold ${potongPose.aktif ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100' : 'border-white/20 bg-white/10 text-slate-200'}`}
              >
                {potongPose.aktif ? '3D Cut Synced' : 'Sync 3D Cut'}
              </button>
              <button
                type="button"
                data-slice-ar-bookmark-viewpoint="true"
                onClick={() => {
                  setViewpoints((prev) => [
                    {
                      id: `vp_${Date.now()}_${prev.length + 1}`,
                      label: `VP ${prev.length + 1} (${pose.dasar} ${Math.round(pose.sudut[0])}°/${Math.round(pose.sudut[1])}°/${Math.round(pose.sudut[2])}° · ${pose.geserMm[2].toFixed(1)}mm)`,
                      pose: { dasar: pose.dasar, sudut: [...pose.sudut] as [number, number, number], geserMm: [...pose.geserMm] as [number, number, number] },
                      slab: { mode: slab.mode, tebalMm: slab.tebalMm },
                      kursor: { x: kursor.x, y: kursor.y, z: kursor.z },
                      potongPoseAktif: potongPose.aktif,
                      createdAt: new Date().toISOString(),
                    },
                    ...prev,
                  ].slice(0, 12))
                }}
                className="min-h-11 rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-bold text-white"
              >
                + Bookmark Viewpoint
              </button>
              <a
                href={`#${buatTautanKembaliEmr(aktifTemuan?.id ?? konteksKlinis?.findingId ?? null)}`}
                data-slice-ar-return-emr="true"
                className="inline-flex min-h-11 items-center rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-3 text-xs font-black text-cyan-100"
              >
                ← Return to Clinical EMR
              </a>
            </div>
          </div>
          {aktifTemuan && (
            <div className="grid gap-1.5 font-mono text-[10.5px] text-slate-300 sm:grid-cols-3">
              <div>Frame: <b className="text-white">{aktifTemuan.coordinateFrame}</b> · {aktifTemuan.modality}</div>
              <div>Target: <b className="text-cyan-200">[{aktifTemuan.patientCoordMm.join(', ')}] mm</b> · vox [{aktifTemuan.voxelCoord.join(',')}]</div>
              <div>
                Volume: <b className={volumeMatched ? 'text-emerald-300' : 'text-amber-300'}>
                  {volumeMatched ? 'Matched SHA' : `Load study SHA ${aktifTemuan.volumeSha256Prefix ?? 'n/a'}`}
                </b>
              </div>
            </div>
          )}
          {aktifTemuan && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <input
                type="text"
                value={anotasiLabel}
                onChange={(e) => setAnotasiLabel(e.target.value)}
                aria-label="Spatial annotation label"
                placeholder="Annotation label"
                className="min-h-11 w-36 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs text-white placeholder:text-slate-400"
              />
              <input
                type="text"
                value={anotasiNote}
                onChange={(e) => setAnotasiNote(e.target.value)}
                aria-label="Spatial annotation note"
                placeholder="Anatomical observation at current cursor"
                className="min-h-11 min-w-[160px] flex-1 rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs text-white placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => {
                  if (!anotasiLabel.trim() || !anotasiNote.trim()) return
                  const ptMm: [number, number, number] = ruangPasien
                    ? indeksKePasien(ruangPasien, kursor.x, kursor.y, kursor.z).map((n) => Number(n.toFixed(2))) as [number, number, number]
                    : [...aktifTemuan.patientCoordMm] as [number, number, number]
                  setAnotasiSpasial((prev) => [
                    {
                      id: `ann_${Date.now()}`,
                      label: anotasiLabel.trim(),
                      note: anotasiNote.trim(),
                      patientCoordMm: ptMm,
                      voxelCoord: [kursor.x, kursor.y, kursor.z] as const,
                      coordinateFrame: ruangPasien?.orientasi === 'dicom' ? 'dicom_lps' : aktifTemuan.coordinateFrame,
                      createdAt: new Date().toISOString(),
                      clinicallyReviewed: false as const,
                    },
                    ...prev,
                  ].slice(0, 32))
                  setAnotasiLabel('')
                  setAnotasiNote('')
                  setStatusSimpanKlinis('dirty')
                }}
                className="min-h-11 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-bold text-white"
              >
                + Add Annotation
              </button>
            </div>
          )}
          {(pengukuranKalibrasi.length > 0 || anotasiSpasial.length > 0) && (
            <div className="space-y-1 border-t border-white/10 pt-2 font-mono text-[10.5px]">
              {pengukuranKalibrasi.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/5 px-2 py-1">
                  <span>{m.label} ({m.kind}): <b className="text-emerald-300">{m.value.toFixed(m.precisionDigits)} {m.unit}</b> [{m.calibrationStatus}]</span>
                  <div className="flex gap-1.5">
                    {m.pose && (
                      <button type="button" onClick={() => { setPose({ dasar: m.pose!.dasar, sudut: [...m.pose!.sudut] as [number, number, number], geserMm: [...m.pose!.geserMm] as [number, number, number] }); if (m.slab) setSlab({ mode: m.slab.mode, tebalMm: m.slab.tebalMm }) }} className="underline text-cyan-300">
                        Focus
                      </button>
                    )}
                    <button type="button" onClick={() => { setPengukuranKalibrasi((xs) => xs.filter((x) => x.id !== m.id)); setStatusSimpanKlinis('dirty') }} className="underline text-rose-300">
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {anotasiSpasial.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/5 px-2 py-1 text-slate-200">
                  <span><b>{a.label}</b>: {a.note} [{a.patientCoordMm.join(', ')} mm]</span>
                  <button type="button" onClick={() => { setAnotasiSpasial((xs) => xs.filter((x) => x.id !== a.id)); setStatusSimpanKlinis('dirty') }} className="underline text-rose-300">
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          {viewpoints.length > 0 && (
            <div data-slice-ar-viewpoints="v1" className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2 font-mono text-[10.5px]">
              <span className="text-slate-400">Saved Viewpoints:</span>
              {viewpoints.map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => {
                    setPose({ dasar: vp.pose.dasar, sudut: [...vp.pose.sudut] as [number, number, number], geserMm: [...vp.pose.geserMm] as [number, number, number] })
                    setSlab({ mode: vp.slab.mode, tebalMm: vp.slab.tebalMm })
                    setKursor({ x: vp.kursor.x, y: vp.kursor.y, z: vp.kursor.z })
                    setPotongPose((p) => ({ ...p, aktif: vp.potongPoseAktif }))
                  }}
                  className="min-h-11 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 text-cyan-100"
                >
                  {vp.label}
                </button>
              ))}
            </div>
          )}
          {pesanKlinis && <p className="font-mono text-[10.5px] text-amber-200">{pesanKlinis}</p>}
        </div>
      )}
      <div className="text-[10px] font-black uppercase tracking-[.14em] text-neutral-500 dark:text-neutral-400">Render a series in 3D</div>
      <p className="mt-1 text-[11.5px] leading-relaxed text-neutral-700 dark:text-neutral-200">
        Pick the slices of one uncompressed CT or MR series. They are decoded here, stacked into a volume and ray-cast on the GPU.
        Nothing is uploaded, and no anatomical model is loaded — what appears is the contents of those files and nothing else.
      </p>

      <input ref={masukanRef} type="file" multiple accept=".dcm,.nii,.nii.gz,application/dicom" onChange={(e) => void muat(e.target.files)} className="sr-only" aria-label="DICOM slices to render in 3D" />
      <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
        <button type="button" onClick={() => masukanRef.current?.click()} className="min-h-11 flex-1 rounded-xl bg-brand px-4 text-sm font-black text-white">
          Choose DICOM slices
        </button>
        <button
          type="button"
          onClick={() => void muatContoh()}
          disabled={keadaan.tahap === 'membaca'}
          className="min-h-11 rounded-xl border border-neutral-300/70 dark:border-white/15 px-4 text-xs font-bold text-neutral-700 dark:text-neutral-200 disabled:opacity-60"
        >
          {keadaan.tahap === 'membaca' ? 'Building…' : 'Load a synthetic sample study'}
        </button>
        <button
          type="button"
          onClick={() => setPacsOpen((v) => !v)}
          className="min-h-11 rounded-xl border border-neutral-300/70 dark:border-white/15 px-4 text-xs font-bold text-neutral-700 dark:text-neutral-200"
        >
          {pacsOpen ? 'Close PACS Query' : 'Query PACS / DICOMweb'}
        </button>
      </div>
      <Prosa kelas="mt-1.5 text-[10.5px] leading-relaxed text-amber-700 dark:text-amber-200">
        {'The sample study is a synthetic phantom computed from a formula: air, one soft-tissue ellipsoid and one bone cylinder. It is not a patient, not anatomy and not a clinical image. It exists so the viewer can be opened without a DICOM folder.'}
      </Prosa>

      {pacsOpen && (
        <div className="mt-3 rounded-xl border border-neutral-200/70 dark:border-white/10 bg-white/5 p-3 text-[11px] space-y-2.5">
          <div className="font-bold uppercase tracking-wider text-neutral-500" style={{ fontSize: '9px' }}>DICOMweb QIDO-RS Study Retrieval</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="pacs-endpoint-input" className="block text-neutral-500" style={{ fontSize: '10px' }}>PACS Endpoint URL (HTTPS or local dev)</label>
              <input
                id="pacs-endpoint-input"
                type="text"
                placeholder="https://pacs.hospital.org/dicom-web"
                value={pacsUrl}
                onChange={(e) => setPacsUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300/70 dark:border-white/15 bg-transparent px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>
            <div>
              <label htmlFor="pacs-studyuid-input" className="block text-neutral-500" style={{ fontSize: '10px' }}>Study Instance UID (PS3.5 standard)</label>
              <input
                id="pacs-studyuid-input"
                type="text"
                placeholder="1.2.840.113619.2.55.3.60468842"
                value={studyUid}
                onChange={(e) => setStudyUid(e.target.value)}
                className="mt-1 w-full rounded-lg border border-neutral-300/70 dark:border-white/15 bg-transparent px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={pacsLoading}
              onClick={() => void handlePacsQuery()}
              className="min-h-9 rounded-lg bg-brand px-3 font-bold text-white disabled:opacity-50"
              style={{ fontSize: '10px' }}
            >
              {pacsLoading ? 'Querying…' : 'Execute DICOMweb Query'}
            </button>
            <span className="text-neutral-500" style={{ fontSize: '10px' }}>Protected by cross-patient boundary isolation & SSRF defense</span>
          </div>
          {pacsStatus && (
            <div className="rounded-lg bg-white/5 p-2 font-mono text-neutral-700 dark:text-neutral-200" style={{ fontSize: '10px' }}>
              {pacsStatus}
            </div>
          )}
        </div>
      )}

      {keadaan.tahap === 'membaca' && <p className="mt-2.5 text-[11.5px] text-neutral-600 dark:text-neutral-300">Decoding {keadaan.jumlah} files…</p>}
      {keadaan.tahap === 'gagal' && (
        <p className="mt-2.5 rounded-xl border border-rose-500/25 bg-rose-500/[.06] p-2.5 text-[11.5px] leading-relaxed text-rose-800 dark:text-rose-200">{keadaan.alasan}</p>
      )}

      {keadaan.tahap === 'siap' && (
        <div
          className="mt-3"
          data-volume-study="v1"
          data-volume-dims={`${keadaan.volume.kolom}x${keadaan.volume.baris}x${keadaan.volume.kedalaman}`}
        >
          <div className="mb-2.5 flex flex-wrap gap-2">
            {MODE_RENDER.map((m) => (
              <button key={m.id} type="button" onClick={() => setMode(m.id)} aria-pressed={mode === m.id}
                className={`min-h-11 rounded-full border px-4 text-xs font-black ${mode === m.id ? 'border-brand bg-brand text-white' : 'border-neutral-300/70 text-neutral-600 dark:border-white/15 dark:text-neutral-300'}`}>
                {m.label}
              </button>
            ))}
          </div>
          <p className="mb-2.5 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-300">{MODE_RENDER.find((m) => m.id === mode)?.catatan}</p>

          <VolumeDicom3D
            tekstur={teksturAktif ?? keadaan.tekstur}
            mode={mode}
            pajanan={pajanan}
            ambangBawah={bawah}
            ambangAtas={atas}
            kepekatan={kepekatan}
            potong={potong}
            lapisan={lapisan}
            halus={halus}
            bidang={bidang}
            bidangKotak={bidangKotakPose}
            irisJendela={{ pusat: jendela.pusat, lebar: jendela.lebar, terbalik: keadaan.volume.terbalik, tampil: irisTampil }}
            penanda={kursorKeKotak(kursor, keadaan.volume)}
          />

          {bidangMpr && (
            <div className="dark mt-2.5 rounded-2xl border border-white/10 bg-[#07090b] p-1 sm:p-2 text-white" data-mpr-sync>
              {keadaan.bingkaiWaktu && keadaan.bingkaiWaktu.length > 1 && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1.5 text-[11px]" data-4d-cine-timeline>
                  <button type="button" aria-pressed={putar4d} onClick={() => setPutar4d((v) => !v)} className="min-h-9 rounded-lg bg-cyan-600 px-3 text-[10px] font-black text-white">
                    {putar4d ? 'Pause 4D' : 'Play 4D'}
                  </button>
                  <span className="font-mono text-[10.5px] font-bold text-cyan-100">
                    Frame {waktuIdx + 1}/{keadaan.bingkaiWaktu.length}{keadaan.selangWaktuDetik ? ` · dt=${keadaan.selangWaktuDetik.toFixed(2)}s` : ''}
                  </span>
                  <input type="range" min={0} max={keadaan.bingkaiWaktu.length - 1} step={1} value={waktuIdx} aria-label="4D temporal frame"
                    onChange={(e) => setWaktuIdx(Number(e.target.value))} className="min-w-[120px] flex-1 accent-cyan-400" />
                </div>
              )}
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-[.12em] text-white/50">Synchronized planes</span>
                <button type="button" aria-pressed={ukur} onClick={() => setUkur((v) => !v)}
                  className={`ml-auto min-h-9 rounded-lg border px-2.5 text-[10px] font-black ${ukur ? 'border-amber-300/40 bg-amber-400/15 text-amber-100' : 'border-white/10 text-white/60'}`}>Measure {ukur ? 'on' : 'off'}</button>
              </div>
              {keadaan.modalitas === 'CT' && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {JENDELA_CT.slice(0, 6).map((j) => (
                    <button key={j.nama} type="button" onClick={() => setJendela({ pusat: j.pusat, lebar: j.lebar })}
                      aria-pressed={jendela.pusat === j.pusat && jendela.lebar === j.lebar}
                      className={`min-h-9 rounded-full border px-2.5 text-[10px] font-bold ${jendela.pusat === j.pusat && jendela.lebar === j.lebar ? 'border-cyan-300/50 bg-cyan-400/15 text-cyan-100' : 'border-white/10 text-white/60'}`}>{j.nama}</button>
                  ))}
                </div>
              )}
              <div className="grid gap-2">
                <PlaneViewer title={bidangMpr.label.source} subtitle={`Slice ${kursor.z + 1}/${keadaan.volume.kedalaman}`} plane={bidangMpr.aksial}
                  pusat={jendela.pusat} lebar={jendela.lebar} terbalik={keadaan.volume.terbalik} crossX={kursor.x} crossY={kursor.y} showCrosshair
                  onPick={(x, y) => setKursor((k) => ({ ...k, x, y }))} ukur={ukur} skala={skalaBidang(volumeAktif ?? keadaan.volume, 'source')} maskOverlay={bidangMpr.maskAksial} maskRgb={segRgb} maskOpacity={segOpasitas} />
                <div className="grid grid-cols-2 gap-2">
                  <PlaneViewer title={bidangMpr.label['cross-row']} subtitle="Reformatted" plane={bidangMpr.koronal}
                    pusat={jendela.pusat} lebar={jendela.lebar} terbalik={keadaan.volume.terbalik} crossX={kursor.x} crossY={kursor.z} showCrosshair
                    onPick={(x, z) => setKursor((k) => ({ ...k, x, z }))} ukur={ukur} skala={skalaBidang(volumeAktif ?? keadaan.volume, 'cross-row')} maskOverlay={bidangMpr.maskKoronal} maskRgb={segRgb} maskOpacity={segOpasitas} />
                  <PlaneViewer title={bidangMpr.label['cross-column']} subtitle="Reformatted" plane={bidangMpr.sagital}
                    pusat={jendela.pusat} lebar={jendela.lebar} terbalik={keadaan.volume.terbalik} crossX={kursor.y} crossY={kursor.z} showCrosshair
                    onPick={(y, z) => setKursor((k) => ({ ...k, y, z }))} ukur={ukur} skala={skalaBidang(volumeAktif ?? keadaan.volume, 'cross-column')} maskOverlay={bidangMpr.maskSagital} maskRgb={segRgb} maskOpacity={segOpasitas} />
                </div>
                <IrisMiringViewer volume={volumeAktif ?? keadaan.volume} pusat={jendela.pusat} lebar={jendela.lebar} terbalik={keadaan.volume.terbalik}
                  pose={pose} onPose={setPose} slab={slab} onSlab={setSlab} kursor={kursor} onKursor={setKursor} ukur={ukur} mask3d={segMaskAktif} maskRgb={segRgb} maskOpacity={segOpasitas}
                  pengukuran={pengukuran}
                  onSimpanPengukuran={(m) => setPengukuran((xs) => [m, ...xs].slice(0, 24))}
                  onFokusPengukuran={(m) => { setPose(m.pose); setSlab(m.slab) }}
                  onHapusPengukuran={(id) => setPengukuran((xs) => xs.filter((x) => x.id !== id))}
                  sourceVolumeKey={loadedVolumeKey}
                  onSimpanPengukuranKalibrasi={(m: PengukuranSpasialKalibrasi) => {
                    setPengukuranKalibrasi((xs) => [m, ...xs].slice(0, 32))
                    if (aktifTemuan) setStatusSimpanKlinis('dirty')
                  }} />
              </div>
              <p className="mt-1.5 text-[10px] text-white/45">Tap any plane to move the shared cursor; the cyan marker in 3D is the same voxel.</p>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2" data-render-recipe>
            <span className="text-[10px] font-black uppercase tracking-[.12em] text-neutral-500">Reproduce</span>
            <button type="button" className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-[11px] font-black dark:border-white/15"
              onClick={() => {
                const t = keadaan.tekstur
                const resep = buatResep(
                  { jumlahBerkas: keadaan.sha256.length, sha256: keadaan.sha256, modalitas: keadaan.modalitas, voxel: [t.lebar, t.tinggi, t.dalam], fisikMm: t.fisikMm },
                  { mode, ambangBawah: bawah, ambangAtas: atas, kepekatan, pajanan, potong, halus, lapisan, bidang, poseIris: pose, potongPose, slab, kursor, jendela, irisTampil, ...(pengukuran.length > 0 ? { pengukuran } : {}) },
                  new Date(),
                )
                const url = URL.createObjectURL(new Blob([JSON.stringify(resep, null, 2)], { type: 'application/json' }))
                const a = document.createElement('a'); a.href = url; a.download = `panacea-volume-recipe-${resep.dibuat.slice(0, 10)}.json`; a.click()
                setTimeout(() => URL.revokeObjectURL(url), 1000)
                setPesanResep({ nada: 'ok', teks: `Recipe saved: ${resep.data.jumlahBerkas} file fingerprints and every render setting. No pixels or patient tags are included.` })
              }}>Save recipe</button>
            <button type="button" className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-[11px] font-black dark:border-white/15" onClick={() => resepRef.current?.click()}>Load recipe</button>
            <button
              type="button"
              data-save-slice-session
              onClick={() => {
                const ok = simpanSesiVolumetrik(safeLocalStorage(), {
                  schema: SCHEMA_SESI_VOLUMETRIK,
                  volumeKey: kunciVolumeDariSha(keadaan.sha256),
                  jumlahBerkas: keadaan.sha256.length,
                  modalitas: keadaan.modalitas,
                  coordinateFrame: ruangPasien?.orientasi === 'dicom' ? 'dicom_lps' : 'voxel_local',
                  pose,
                  slab,
                  potongPose,
                  irisTampil,
                  kursor,
                  jendela,
                  mode,
                  waktuIdx,
                  pengukuran,
                  disimpanPada: new Date().toISOString(),
                })
                setPesanSesi(ok
                  ? `Saved Slice-AR session (${pengukuran.length} measurement(s)) locally by SHA-256 fingerprint — survives page reload.`
                  : 'Browser storage blocked: Slice-AR session could not be persisted.')
              }}
              className="min-h-11 rounded-lg border border-emerald-600/40 bg-emerald-600/10 px-3 text-[11px] font-black text-emerald-900 dark:border-emerald-400/35 dark:text-emerald-200"
            >
              Save session
            </button>
            {pesanSesi && (
              <button
                type="button"
                data-clear-slice-session
                onClick={() => {
                  hapusSesiVolumetrik(safeLocalStorage(), keadaan.sha256)
                  setPesanSesi(null)
                }}
                className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-[11px] font-bold dark:border-white/15"
              >
                Clear saved session
              </button>
            )}
            <input ref={resepRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Render recipe to load"
              onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = ''
                if (!f) return
                try {
                  const r = bacaResep(JSON.parse(await f.text()))
                  const p = r.parameter
                  setMode(p.mode); setBawah(p.ambangBawah); setAtas(p.ambangAtas); setKepekatan(p.kepekatan)
                  setPajanan(p.pajanan); setPotong(p.potong); setHalus(p.halus); setBidang(p.bidang ?? BIDANG_AWAL); if (p.lapisan.length) setLapisan(p.lapisan)
                  setPose(p.poseIris ?? POSE_AWAL)
                  setPotongPose(p.potongPose ?? { aktif: false, balik: false })
                  if (p.slab) setSlab(p.slab)
                  if (p.kursor) setKursor(p.kursor)
                  if (p.jendela) setJendela(p.jendela)
                  if (typeof p.irisTampil === 'boolean') setIrisTampil(p.irisTampil)
                  if (p.pengukuran) setPengukuran(p.pengukuran)
                  const c = cocokkanResep(r, { sha256: keadaan.sha256, seriesUid: keadaan.seriesUid })
                  setPesanResep(c.status === 'identik'
                    ? { nada: 'ok', teks: 'Same files, same renderer version: this view reproduces the recipe.' }
                    : { nada: 'peringatan', teks: `Settings applied, but this is NOT a reproduction — ${c.alasan.join('; ')}.` })
                } catch (err) {
                  setPesanResep({ nada: 'peringatan', teks: `Recipe not loaded: ${(err as Error).message}.` })
                }
              }} />
          </div>
          {pesanSesi && <p role="status" data-slice-session-status className="mt-1 text-[11px] leading-snug text-emerald-700 dark:text-emerald-300">{pesanSesi}</p>}
          {pesanResep && <p role="status" data-recipe-status={pesanResep.nada} className={`mt-1 text-[11px] leading-snug ${pesanResep.nada === 'ok' ? 'text-emerald-700 dark:text-emerald-300' : 'font-bold text-amber-700 dark:text-amber-300'}`}>{pesanResep.teks}</p>}
          <p className="mt-0.5 text-[10px] text-neutral-500">{BATAS_RESEP}</p>

          <div className="mt-2.5 rounded-xl border border-neutral-200/70 bg-neutral-50/70 p-2.5 dark:border-white/10 dark:bg-white/[.025]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-[.12em] text-neutral-500">3D clipping</div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-neutral-500 dark:text-neutral-400">Trim the loaded voxels along each axis to inspect internal spatial relationships. This is a crop, not segmentation.</p>
              </div>
              <button type="button" onClick={() => { setPotong([1, 1, 1]); setPotongPose({ aktif: false, balik: false }); setBidang({ ...BIDANG_AWAL, aktif: false }) }} className="min-h-11 shrink-0 rounded-lg border border-neutral-300/70 px-3 text-[11px] font-black dark:border-white/15">Reset</button>
            </div>
            <label className="mt-2 flex min-h-11 items-center gap-2 text-[11px] font-bold text-ink dark:text-white" data-patient-space-clip>
              <input
                type="checkbox"
                checked={potongPose.aktif}
                onChange={(e) => {
                  const aktif = e.target.checked
                  setPotongPose((p) => ({ ...p, aktif }))
                  if (aktif) setBidang((b) => ({ ...b, aktif: false }))
                }}
                aria-label="Cut 3D at 6-DoF oblique slice (patient space)"
                className="h-5 w-5"
              />
              Cut 3D at 6-DoF oblique slice (patient space)
            </label>
            {potongPose.aktif && (
              <div className="mb-1.5 space-y-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 text-[10.5px]" data-patient-space-status>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-emerald-800 dark:text-emerald-200">
                    {keadaan.sumberKoordinat === 'nifti_sform_ras_to_lps'
                      ? 'NIfTI sform RAS→LPS'
                      : keadaan.sumberKoordinat === 'nifti_qform_ras_to_lps'
                        ? 'NIfTI qform RAS→LPS'
                        : keadaan.sumberKoordinat === 'nifti_voxel_local'
                          ? 'NIfTI voxel local'
                          : ruangPasien?.orientasi === 'dicom'
                            ? 'DICOM LPS mm'
                            : 'Local voxel mm'}
                    {ruangPasien && ruangPasien.geserIrisDerajat > 0.5 ? ` · Gantry ${ruangPasien.geserIrisDerajat.toFixed(1)}°` : ''}
                    {` · ${pose.dasar} [${pose.sudut.map((s) => `${Math.round(s)}°`).join(', ')}] · ${pose.geserMm[2].toFixed(1)} mm`}
                  </span>
                  <button
                    type="button"
                    aria-pressed={potongPose.balik}
                    onClick={() => setPotongPose((p) => ({ ...p, balik: !p.balik }))}
                    className="ml-auto min-h-11 rounded-lg border border-emerald-600/35 bg-white/80 px-3 text-[11px] font-black text-emerald-900 dark:border-emerald-300/30 dark:bg-emerald-950/60 dark:text-emerald-100"
                  >
                    Flip cut side
                  </button>
                </div>
                <label className="flex min-h-11 items-center gap-2 text-[11px] font-bold text-emerald-950 dark:text-emerald-100">
                  <input
                    type="checkbox"
                    checked={irisTampil}
                    onChange={(e) => setIrisTampil(e.target.checked)}
                    aria-label="Show live cross-section on 3D cut face"
                    className="h-5 w-5"
                  />
                  Show live cross-section on 3D cut face
                </label>
              </div>
            )}
            <label className="mt-1 flex min-h-11 items-center gap-2 text-[11px] font-bold text-ink dark:text-white" data-oblique-plane>
              <input
                type="checkbox"
                checked={bidang.aktif}
                onChange={(e) => {
                  const aktif = e.target.checked
                  setBidang({ ...bidang, aktif })
                  if (aktif) setPotongPose((p) => ({ ...p, aktif: false }))
                }}
                aria-label="Oblique cut plane"
                className="h-5 w-5"
              />
              Oblique cut plane — tilt, rotate and slide freely
            </label>
            {bidang.aktif && (
              <div className="mt-1 grid gap-1">
                {([
                  ['Tilt', 'kemiringanDerajat', 0, 180, 1, '°'],
                  ['Rotate', 'putaranDerajat', 0, 360, 1, '°'],
                  ['Slide', 'posisi', -0.87, 0.87, 0.01, ''],
                ] as const).map(([label, kunci, min, maks, langkah, satuan]) => (
                  <label key={kunci} className="block">
                    <span className="flex justify-between text-[11px] font-bold text-ink dark:text-white"><span>{label}</span><span className="tabular-nums text-neutral-500">{kunci === 'posisi' ? bidang.posisi.toFixed(2) : `${bidang[kunci]}${satuan}`}</span></span>
                    <input type="range" min={min} max={maks} step={langkah} value={bidang[kunci]} aria-label={`Cut plane ${label.toLowerCase()}`}
                      onChange={(e) => setBidang({ ...bidang, [kunci]: Number(e.target.value) })} className="h-11 w-full accent-brand" />
                  </label>
                ))}
              </div>
            )}
            <div className="mt-2 grid grid-cols-3 gap-2">
              <GeserPotong label="X" nilai={potong[0]} onUbah={(n) => ubahPotong(0, n)} />
              <GeserPotong label="Y" nilai={potong[1]} onUbah={(n) => ubahPotong(1, n)} />
              <GeserPotong label="Z" nilai={potong[2]} onUbah={(n) => ubahPotong(2, n)} />
            </div>
          </div>

          {mode === 'radiograf' ? (
            <label className="mt-2 block">
              <span className="flex items-baseline justify-between text-[11px] font-bold text-ink dark:text-white"><span>Exposure</span><span className="tabular-nums text-neutral-500">×{pajanan.toFixed(1)}</span></span>
              <input type="range" min={0.2} max={4} step={0.1} value={pajanan} onChange={(e) => setPajanan(Number(e.target.value))} aria-label="Exposure" className="mt-1.5 h-11 w-full accent-brand" />
              <span className="mt-1 block text-[11px] leading-relaxed text-neutral-500">Scales the integrated attenuation. It stands in for tube output and detector gain together, and is not a dose in milligray — no dose is computed anywhere here.</span>
            </label>
          ) : mode === 'lapisan' ? (
            <div className="mt-2 space-y-2" data-volume-layers>
              {lapisan.map((l, i) => {
                const ubah = (p: Partial<LapisanVolume>) => setLapisan((xs) => xs.map((x, k) => (k === i ? { ...x, ...p } : x)))
                const satuan = keadaan.modalitas === 'CT' ? 'HU' : 'relative'
                return (
                  <div key={i} className="rounded-xl border border-neutral-200/70 p-2 dark:border-white/10" data-volume-layer={i}>
                    <div className="flex items-center gap-2">
                      <input type="checkbox" checked={l.aktif} onChange={(e) => ubah({ aktif: e.target.checked })} aria-label={`Show ${l.nama}`} className="h-5 w-5" />
                      <input type="color" value={l.warna} onChange={(e) => ubah({ warna: e.target.value })} aria-label={`${l.nama} colour`} className="h-7 w-9 rounded border-0 bg-transparent p-0" />
                      <span className="min-w-0 flex-1 truncate text-[11.5px] font-bold text-ink dark:text-white">{l.nama}</span>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-neutral-500">{Math.round(l.bawah)}–{Math.round(l.atas)} {satuan}</span>
                    </div>
                    {l.aktif && (
                      <>
                        <GeserHu label={`${l.nama} lower (${satuan})`} nilai={l.bawah} min={keadaan.tekstur.jendela.bawah} maks={l.atas - 1} onUbah={(n) => ubah({ bawah: Math.min(n, l.atas - 1) })} />
                        <GeserHu label={`${l.nama} upper (${satuan})`} nilai={l.atas} min={l.bawah + 1} maks={keadaan.tekstur.jendela.atas} onUbah={(n) => ubah({ atas: Math.max(n, l.bawah + 1) })} />
                        <label className="mt-1 block">
                          <span className="flex items-baseline justify-between text-[11px] font-bold text-ink dark:text-white"><span>Opacity</span><span className="tabular-nums text-neutral-500">{Math.round(l.opasitas * 100)}%</span></span>
                          <input type="range" min={0.05} max={1} step={0.05} value={l.opasitas} onChange={(e) => ubah({ opasitas: Number(e.target.value) })} aria-label={`${l.nama} opacity`} className="mt-1 h-11 w-full accent-brand" />
                        </label>
                      </>
                    )}
                  </div>
                )
              })}
              <p className="text-[10.5px] leading-snug text-neutral-500">
                {keadaan.modalitas === 'CT'
                  ? 'Starting ranges come from typical CT Hounsfield classes, not from this patient; tune them to the scan. Contrast vessels exist only if contrast was given.'
                  : 'MR intensity has no absolute scale, so layers start as fractions of this series’ range and carry no tissue names.'}
              </p>
            </div>
          ) : (
            <>
              <GeserHu label={`Lower threshold (${keadaan.modalitas === 'CT' ? 'HU' : 'relative value'})`} nilai={bawah} min={keadaan.tekstur.jendela.bawah} maks={atas - 1} onUbah={(n) => setBawah(Math.min(n, atas - 1))} />
              <GeserHu label={`Upper threshold (${keadaan.modalitas === 'CT' ? 'HU' : 'relative value'})`} nilai={atas} min={bawah + 1} maks={keadaan.tekstur.jendela.atas} onUbah={(n) => setAtas(Math.max(n, bawah + 1))} />
            </>
          )}

          {(mode === 'lapisan' || mode === 'permukaan' || mode === 'keduanya') && (
            <label className="mt-2 block">
              <span className="flex items-baseline justify-between text-[11px] font-bold text-ink dark:text-white"><span>Smoothing (surface shading)</span><span className="tabular-nums text-neutral-500">×{halus.toFixed(1)}</span></span>
              <input type="range" min={1} max={4} step={0.5} value={halus} onChange={(e) => setHalus(Number(e.target.value))} aria-label="Surface smoothing" className="mt-1.5 h-11 w-full accent-brand" />
              <span className="mt-1 block text-[11px] leading-relaxed text-neutral-500">Widens the gradient used for lighting. It smooths how the surface is shaded; it does not change which voxels are inside a layer.</span>
            </label>
          )}

          {(mode === 'volume' || mode === 'keduanya') && (
            <label className="mt-2 block">
              <span className="flex items-baseline justify-between text-[11px] font-bold text-ink dark:text-white"><span>Opacity per step</span><span className="tabular-nums text-neutral-500">{kepekatan.toFixed(2)}</span></span>
              <input type="range" min={0.02} max={0.5} step={0.01} value={kepekatan} onChange={(e) => setKepekatan(Number(e.target.value))} aria-label="Opacity per step" className="mt-1.5 h-11 w-full accent-brand" />
            </label>
          )}

          <details className="mt-3 rounded-xl border border-neutral-200/70 bg-white/60 p-2.5 dark:border-white/10 dark:bg-white/[.03]" data-volume-segmentation-panel>
            <summary className="min-h-11 cursor-pointer content-center text-[11px] font-black uppercase tracking-[.1em] text-ink dark:text-white">
              3D Region-Growing Segmentation · Volume &amp; Clinical Finding Handoff
            </summary>
            <div className="mt-2 space-y-2 text-[11px]">
              <p className="text-neutral-600 dark:text-neutral-300">
                Seeds 6-connected 3D region growing directly from Float32 voxels at crosshair ({kursor.x}, {kursor.y}, {kursor.z}) within [{Math.round(bawah)}, {Math.round(atas)}].
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  aria-label="Segmentation label"
                  value={segLabel}
                  onChange={(e) => setSegLabel(e.target.value)}
                  placeholder="Structure label (e.g. Right ventricle, Nodule)"
                  className="min-h-11 flex-1 rounded-lg border border-neutral-300/70 bg-transparent px-2.5 text-xs dark:border-white/15"
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = tumbuhWilayah3D(volumeAktif ?? keadaan.volume, kursor, { bawah, atas, labelNama: segLabel })
                    if (!res.ok) { setSegPesan(res.alasan); return }
                    setSegRiwayat((r) => catatSegmentasi(r, res))
                    setSegPesan(`Segmented ${res.jumlahVoksel.toLocaleString()} voxels${res.terpotongBatas ? ' (capped)' : ''}.`)
                  }}
                  className="min-h-11 rounded-lg bg-brand px-3.5 text-xs font-black text-white"
                >
                  Grow from crosshair
                </button>
                <button
                  type="button"
                  disabled={segRiwayat.masaLalu.length === 0}
                  onClick={() => setSegRiwayat((r) => urungkanSegmentasi(r))}
                  className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-xs font-bold disabled:opacity-40 dark:border-white/15"
                >
                  Undo
                </button>
                <button
                  type="button"
                  disabled={segRiwayat.masaDepan.length === 0}
                  onClick={() => setSegRiwayat((r) => ulangiSegmentasi(r))}
                  className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-xs font-bold disabled:opacity-40 dark:border-white/15"
                >
                  Redo
                </button>
              </div>
              {segPesan && <p className="font-mono text-[10.5px] text-amber-700 dark:text-amber-300">{segPesan}</p>}
              {segRiwayat.aktif && (
                <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-500/[.06] p-2.5">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div><span className="block text-[9.5px] uppercase text-neutral-500">Voxels</span><b className="tabular-nums">{segRiwayat.aktif.jumlahVoksel.toLocaleString()}</b></div>
                    <div><span className="block text-[9.5px] uppercase text-neutral-500">Volume (cm³ / mL)</span><b className="tabular-nums">{segRiwayat.aktif.volumeCm3 !== null ? segRiwayat.aktif.volumeCm3.toFixed(2) : 'Uncalibrated'}</b></div>
                    <div><span className="block text-[9.5px] uppercase text-neutral-500">Seed Cross-Section</span><b className="tabular-nums">{segRiwayat.aktif.luasIrisanSeedMm2 !== null ? `${segRiwayat.aktif.luasIrisanSeedMm2.toFixed(1)} mm²` : 'Uncalibrated'}</b></div>
                    <div><span className="block text-[9.5px] uppercase text-neutral-500">Surface Area</span><b className="tabular-nums">{segRiwayat.aktif.luasPermukaanMm2 !== null ? `${segRiwayat.aktif.luasPermukaanMm2.toFixed(1)} mm²` : 'Uncalibrated'}</b></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const seg = segRiwayat.aktif!
                        const ptMm = ruangPasien ? indeksKePasien(ruangPasien, seg.seed.x, seg.seed.y, seg.seed.z) : [0, 0, 0] as const
                        const activePid = optStore?.activePatient?.id && optStore.activePatient.id !== 'none' ? optStore.activePatient.id : undefined
                        const localFinding = {
                          id: `spatial-${Date.now()}`,
                          patientId: activePid,
                          persistedOnServer: false,
                          createdAt: new Date().toISOString(),
                          origin: 'body-spatial-volume-engine' as const,
                          clinicallyReviewed: false,
                          requiresClinicianVerification: true as const,
                          modality: keadaan.modalitas,
                          encounterId: activeEncounterId,
                          studyUid: studyUid.trim() || null,
                          seriesUid: keadaan.seriesUid ?? null,
                          frameOfReferenceUid: keadaan.volume.frameOfReferenceUid ?? null,
                          volumeKey: loadedVolumeKey,
                          anatomicalEntity: seg.labelNama,
                          poseIris: pose,
                          slab,
                          waktuIdx,
                          volumeSha256Prefix: keadaan.sha256[0]?.slice(0, 16) ?? null,
                          coordinateFrame: (ruangPasien?.orientasi === 'dicom' ? 'dicom_lps' : 'voxel_local') as 'dicom_lps' | 'voxel_local',
                          voxelCoord: [seg.seed.x, seg.seed.y, seg.seed.z] as const,
                          patientCoordMm: [Number(ptMm[0].toFixed(1)), Number(ptMm[1].toFixed(1)), Number(ptMm[2].toFixed(1))] as const,
                          slicePlaneSummary: `${pose.dasar} tilt=[${pose.sudut.map((n) => Math.round(n)).join('°,')}°] shift=[${pose.geserMm.map((n) => Math.round(n)).join(',')} mm]`,
                          labelNama: seg.labelNama,
                          voxelCount: seg.jumlahVoksel,
                          volumeCm3: seg.volumeCm3,
                          crossSectionalAreaMm2: seg.luasIrisanSeedMm2,
                          surfaceAreaMm2: seg.luasPermukaanMm2,
                          meanIntensity: Number(seg.rataIntensitas.toFixed(1)),
                          measurements: pengukuranKalibrasi,
                          annotations: anotasiSpasial,
                        }
                        if (activePid) {
                          setSegPesan('Saving unverified spatial finding to server clinical record…')
                          const idem = `sf_${activePid}_${loadedVolumeKey ?? 'vol'}_${seg.seed.x}_${seg.seed.y}_${seg.seed.z}_${seg.jumlahVoksel}`
                          void saveSpatialFindingToServer(activePid, localFinding, undefined, idem).then((res) => {
                            if (res.ok) {
                              publishSpatialImagingFinding(res.data)
                              terapkanTemuanKlinis(res.data)
                              simpanKonteksKlinisSpasial(safeSessionStorage(), {
                                schema: SCHEMA_KONTEKS_KLINIS_SPASIAL,
                                findingId: res.data.id,
                                patientId: activePid,
                                encounterId: activeEncounterId,
                                returnPath: '/emr',
                                modality: res.data.modality,
                                sourceVolumeKey: res.data.volumeKey ?? null,
                                studyUid: res.data.studyUid ?? null,
                                seriesUid: res.data.seriesUid ?? null,
                                frameOfReferenceUid: res.data.frameOfReferenceUid ?? null,
                                anatomicalEntity: res.data.anatomicalEntity ?? res.data.labelNama,
                                updatedAt: new Date().toISOString(),
                              })
                              setSegPesan(`Persisted unverified spatial finding (${res.data.id}, v${res.data.version ?? 1}) to patient clinical record; survives reload.`)
                            } else {
                              publishSpatialImagingFinding(localFinding)
                              setSegPesan(`Saved to session Body->EMR bus only (server sync unavailable: ${res.error}).`)
                            }
                          })
                        } else {
                          publishSpatialImagingFinding(localFinding)
                          setSegPesan('Saved unverified spatial finding to session Body->EMR handoff bus (select patient & sign in for server persistence).')
                        }
                      }}
                      className="min-h-11 rounded-lg border border-cyan-500/40 bg-neutral-950 px-3 text-xs font-black text-cyan-200"
                    >
                      Save Spatial Finding to AI-EMR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const stl = eksporStlDariMasker(segRiwayat.aktif!, volumeAktif ?? keadaan.volume)
                        const url = URL.createObjectURL(new Blob([stl.stlText], { type: 'model/stl' }))
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `panacea-segment-${segRiwayat.aktif!.labelNama.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'mesh'}.stl`
                        a.click()
                        setTimeout(() => URL.revokeObjectURL(url), 1000)
                        setSegPesan(`Exported STL surface mesh: ${stl.jumlahSegitiga.toLocaleString()} triangles${stl.terpotongSegitiga ? ' (capped)' : ''}.`)
                      }}
                      className="min-h-11 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 text-xs font-black text-emerald-200"
                    >
                      Export Surface STL (mm)
                    </button>
                    <label className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-neutral-300/70 px-2.5 text-xs font-bold dark:border-white/15">
                      <input type="checkbox" checked={segTampil} onChange={(e) => setSegTampil(e.target.checked)} aria-label="Show segmentation overlay" />
                      <span>Overlay</span>
                      <input type="color" value={segWarna} onChange={(e) => setSegWarna(e.target.value)} aria-label="Segmentation overlay colour" className="h-6 w-7 border-0 bg-transparent p-0" />
                    </label>
                    <label className="inline-flex min-h-11 items-center gap-1.5 text-xs">
                      <span>Opacity {Math.round(segOpasitas * 100)}%</span>
                      <input type="range" min={0.1} max={0.9} step={0.05} value={segOpasitas} onChange={(e) => setSegOpasitas(Number(e.target.value))} aria-label="Segmentation overlay opacity" className="w-20 accent-cyan-400" />
                    </label>
                    <a href="#/emr" className="inline-flex min-h-11 items-center rounded-lg border border-neutral-300/70 px-3 text-xs font-bold dark:border-white/15">
                      Review in AI-EMR ↗
                    </a>
                  </div>
                </div>
              )}
            </div>
          </details>

          <details className="mt-2 rounded-xl border border-neutral-200/70 bg-white/60 p-2.5 dark:border-white/10 dark:bg-white/[.03]" data-spatial-devices-panel>
            <summary className="min-h-11 cursor-pointer content-center text-[11px] font-black uppercase tracking-[.1em] text-ink dark:text-white">
              Spatial Devices (Browser · SpaceMouse · ARKit · Illumetry IO)
            </summary>
            <div className="mt-2 space-y-2 text-[11px] text-neutral-600 dark:text-neutral-300">
              <div className="grid gap-1.5 sm:grid-cols-3">
                <div className="rounded-lg border border-neutral-200/70 p-2 dark:border-white/10"><span className="block text-[9.5px] uppercase text-neutral-500">WebHID / SpaceMouse</span><b>{perangkatSpasial.webHidSpaceMouse}</b></div>
                <div className="rounded-lg border border-neutral-200/70 p-2 dark:border-white/10"><span className="block text-[9.5px] uppercase text-neutral-500">ARKit iPad Slice</span><b>{perangkatSpasial.arkitIpadSliceController}</b></div>
                <div className="rounded-lg border border-neutral-200/70 p-2 dark:border-white/10"><span className="block text-[9.5px] uppercase text-neutral-500">Illumetry IO Stereo</span><b>{perangkatSpasial.illumetryIoCompanion}</b></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={spaceCfg.lockTranslation} onClick={() => setSpaceCfg((c) => ({ ...c, lockTranslation: !c.lockTranslation }))} className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-xs font-bold dark:border-white/15">
                  Translation lock: {spaceCfg.lockTranslation ? 'ON' : 'OFF'}
                </button>
                <button type="button" aria-pressed={spaceCfg.lockRotation} onClick={() => setSpaceCfg((c) => ({ ...c, lockRotation: !c.lockRotation }))} className="min-h-11 rounded-lg border border-neutral-300/70 px-3 text-xs font-bold dark:border-white/15">
                  Rotation lock: {spaceCfg.lockRotation ? 'ON' : 'OFF'}
                </button>
                <button type="button" aria-pressed={pollingGamepad} onClick={() => setPollingGamepad((v) => !v)} className="min-h-11 rounded-lg border border-cyan-500/40 bg-neutral-950 px-3 text-xs font-black text-cyan-200">
                  {pollingGamepad ? (namaGamepad ? `Live Controller: ${namaGamepad.slice(0, 24)}` : 'Polling Gamepad (none detected)') : 'Enable Live 6-Axis Controller'}
                </button>
              </div>
              <p className="text-[10.5px] text-neutral-500">{perangkatSpasial.note}</p>
            </div>
          </details>

          <ul className="mt-2.5 space-y-1 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-300">
            <li>· {keadaan.jumlah} slices · {keadaan.tekstur.lebar}×{keadaan.tekstur.tinggi}×{keadaan.tekstur.dalam} voxels{keadaan.tekstur.susut.some((s) => s > 1) && ` (every ${keadaan.tekstur.susut.join('/')}ᵗʰ voxel kept, to stay under ${BATAS_VOLUME.SISI_MAKS} per axis)`}</li>
            <li>· Box {keadaan.tekstur.fisikMm.map((m) => Math.round(m)).join(' × ')} mm, drawn to that proportion — slice spacing is usually far larger than pixel spacing, and ignoring it would flatten the body.</li>
            <li>· {keadaan.modalitas === 'CT' ? 'Thresholds are Hounsfield units, which are defined against water and air.' : `Modality is ${keadaan.modalitas}. Thresholds are raw stored values, NOT Hounsfield units — MRI intensity is not calibrated in HU and cannot be compared between studies.`}</li>
            {keadaan.ditolak.length > 0 && <li className="text-amber-700 dark:text-amber-300">· {keadaan.ditolak.length} file{keadaan.ditolak.length === 1 ? '' : 's'} refused and left out rather than interpolated over: {keadaan.ditolak.slice(0, 3).join(' · ')}</li>}
            <li>· Educational and research use. This is not a diagnostic workstation and nothing here is a clinical finding.</li>
          </ul>
        </div>
      )}
    </div>
  )
}
