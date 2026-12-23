import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { jendelakanMpr, type VolumeMpr } from '../../lib/dicomMpr'
import type { KursorVoksel } from '../../lib/sinkronMpr3d'
import {
  balikanRuang, buatRuangPasien, diagonalMm, indeksKePasien, langkahTerkecilMm, pasienKeVoksel, pusatVolume, sisiTerpanjangMm,
} from '../../lib/pencitraan/ruangPasien'
import { bidangDariPose, jepitPose, proyeksiKeBidang, type BidangDasar, type PoseIris } from '../../lib/pencitraan/bidangIris'
import { irisMiring, jarakPadaIris, pikselKePasien, type ModeSlab } from '../../lib/pencitraan/irisMiring'
import { sampelMaskerIrisMiring } from '../../lib/pencitraan/segmentasiVolume'
import { buatPengukuranIrisan, type PengukuranIrisan } from '../../lib/pencitraan/sesiIrisan'
import { buatPengukuranDariPikselIrisan, type PengukuranSpasialKalibrasi } from '../../lib/pencitraan/ukurSpasial3d'

// Irisan miring 6-DoF: setiap piksel dihitung dari voksel Float32 asli pada
// koordinat bidang saat ini (trilinear), bukan dari tekstur 8-bit atau gambar
// jadi. Ketuk = pindahkan kursor bersama (MPR + penanda 3D); seret = geser
// bingkai; panah atas/bawah = dorong bidang sepanjang normalnya.

export interface SlabIris { mode: ModeSlab; tebalMm: number }

const DASAR: { id: BidangDasar; label: string }[] = [
  { id: 'aksial', label: 'Axial' }, { id: 'koronal', label: 'Coronal' }, { id: 'sagital', label: 'Sagittal' },
]
const SLAB: { id: ModeSlab; label: string }[] = [
  { id: 'tunggal', label: 'Thin' }, { id: 'mip', label: 'MIP' }, { id: 'minip', label: 'MinIP' }, { id: 'rata', label: 'Mean' },
]
const SKALA_MM = [5, 10, 20, 50, 100, 200]

interface Props {
  volume: VolumeMpr
  pusat: number
  lebar: number
  terbalik: boolean
  pose: PoseIris
  onPose: (p: PoseIris) => void
  slab: SlabIris
  onSlab: (s: SlabIris) => void
  kursor: KursorVoksel
  onKursor: (k: KursorVoksel) => void
  ukur: boolean
  mask3d?: Uint8Array
  maskRgb?: readonly [number, number, number]
  maskOpacity?: number
  pengukuran?: readonly PengukuranIrisan[]
  onSimpanPengukuran?: (m: PengukuranIrisan) => void
  onFokusPengukuran?: (m: PengukuranIrisan) => void
  onHapusPengukuran?: (id: string) => void
  onSimpanPengukuranKalibrasi?: (m: PengukuranSpasialKalibrasi) => void
  sourceVolumeKey?: string | null
}

type ModeUkurOblique = 'linear' | 'angle' | 'orthogonal_diameter' | 'polyline' | 'polygon_area'
const MODE_UKUR_OBLIQUE: ReadonlyArray<{ id: ModeUkurOblique; label: string; minPts: number; fixedPts?: number }> = [
  { id: 'linear', label: 'Linear (2)', minPts: 2, fixedPts: 2 },
  { id: 'angle', label: 'Angle (3)', minPts: 3, fixedPts: 3 },
  { id: 'orthogonal_diameter', label: 'Ortho (4)', minPts: 4, fixedPts: 4 },
  { id: 'polyline', label: 'Polyline (N)', minPts: 2 },
  { id: 'polygon_area', label: 'Area (N)', minPts: 3 },
]

export function IrisMiringViewer({
  volume, pusat, lebar, terbalik, pose, onPose, slab, onSlab, kursor, onKursor, ukur,
  mask3d, maskRgb = [6, 182, 212], maskOpacity = 0.45,
  pengukuran, onSimpanPengukuran, onFokusPengukuran, onHapusPengukuran, onSimpanPengukuranKalibrasi, sourceVolumeKey = null,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const seret = useRef<{ x: number; y: number; geser: PoseIris['geserMm']; gerak: boolean } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [titik, setTitik] = useState<[number, number][]>([])
  const [modeUkur, setModeUkur] = useState<ModeUkurOblique>('linear')
  const [labelUkur, setLabelUkur] = useState('')
  const [galatUkur, setGalatUkur] = useState<string | null>(null)

  const ruang = useMemo(() => buatRuangPasien(volume), [volume])
  const inv = useMemo(() => balikanRuang(ruang), [ruang])
  const setengahDiagonal = useMemo(() => diagonalMm(ruang) / 2, [ruang])
  const langkahMm = useMemo(() => langkahTerkecilMm(ruang), [ruang])
  const bidang = useMemo(() => bidangDariPose(pose, pusatVolume(ruang)), [pose, ruang])
  const fovMm = useMemo(() => sisiTerpanjangMm(ruang), [ruang]) / zoom
  const tebal = slab.mode === 'tunggal' ? 0 : slab.tebalMm
  const hasil = useMemo(
    () => irisMiring(volume, ruang, bidang, { piksel: tebal > 0 ? 224 : 320, fovMm, slab: tebal > 0 ? { mode: slab.mode, tebalMm: tebal } : undefined }),
    [volume, ruang, bidang, fovMm, slab.mode, tebal],
  )

  useEffect(() => { setTitik([]); setGalatUkur(null) }, [ukur, modeUkur, pose, zoom])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    canvas.width = hasil.lebar
    canvas.height = hasil.tinggi
    const abu = jendelakanMpr(hasil.nilai, pusat, lebar, terbalik)
    const overlay = mask3d && maskOpacity > 0 ? sampelMaskerIrisMiring(mask3d, volume, ruang, bidang, hasil) : null
    const a = overlay ? Math.max(0, Math.min(1, maskOpacity)) : 0
    const invA = 1 - a
    const gambar = context.createImageData(hasil.lebar, hasil.tinggi)
    for (let i = 0; i < abu.length; i++) {
      const o = i * 4
      const kosong = Number.isNaN(hasil.nilai[i])
      if (kosong) {
        gambar.data[o] = 22; gambar.data[o + 1] = 30; gambar.data[o + 2] = 40
      } else if (overlay && overlay[i]) {
        gambar.data[o] = Math.round(abu[i] * invA + maskRgb[0] * a)
        gambar.data[o + 1] = Math.round(abu[i] * invA + maskRgb[1] * a)
        gambar.data[o + 2] = Math.round(abu[i] * invA + maskRgb[2] * a)
      } else {
        gambar.data[o] = abu[i]; gambar.data[o + 1] = abu[i]; gambar.data[o + 2] = abu[i]
      }
      gambar.data[o + 3] = 255
    }
    context.putImageData(gambar, 0, 0)
  }, [hasil, pusat, lebar, terbalik, mask3d, maskRgb, maskOpacity, volume, ruang, bidang])

  const ubahPose = (p: Partial<PoseIris>) => onPose(jepitPose({ ...pose, ...p }, setengahDiagonal))
  const dorong = (mm: number) => ubahPose({ geserMm: [pose.geserMm[0], pose.geserMm[1], pose.geserMm[2] + mm] })

  const kePiksel = (e: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - rect.left) / rect.width) * hasil.lebar - 0.5, ((e.clientY - rect.top) / rect.height) * hasil.tinggi - 0.5]
  }
  const turun = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    seret.current = { x: e.clientX, y: e.clientY, geser: pose.geserMm, gerak: false }
  }
  const gerak = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = seret.current
    if (!s || ukur) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (!s.gerak && Math.hypot(dx, dy) < 5) return
    s.gerak = true
    const mmPerPx = fovMm / e.currentTarget.getBoundingClientRect().width
    // Gambar mengikuti jari: pusat bingkai bergeser berlawanan arah seretan.
    ubahPose({ geserMm: [s.geser[0] - dx * mmPerPx, s.geser[1] - dy * mmPerPx, s.geser[2]] })
  }
  const naik = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const s = seret.current
    seret.current = null
    if (s?.gerak) return
    const [x, y] = kePiksel(e)
    if (ukur) {
      const spec = MODE_UKUR_OBLIQUE.find((m) => m.id === modeUkur)!
      setTitik((t) => (spec.fixedPts && t.length >= spec.fixedPts ? [[x, y]] : [...t, [x, y]]))
      return
    }
    if (!inv) return
    const v = pasienKeVoksel(ruang, inv, pikselKePasien(bidang, hasil, x, y))
    if (v) onKursor(v)
  }
  const tombol = (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const langkah = e.shiftKey ? 10 : Math.max(0.5, langkahMm)
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); dorong(langkah) }
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); dorong(-langkah) }
  }

  // Kursor bersama tampil hanya bila voksel itu memang terletak pada bidang ini (dalam satu voksel / setengah slab).
  const proyeksiKursor = proyeksiKeBidang(bidang, indeksKePasien(ruang, kursor.x, kursor.y, kursor.z))
  const kursorDiBidang = Math.abs(proyeksiKursor.d) <= Math.max(langkahMm, tebal / 2)
  const kePersen = (mm: number) => 50 + (mm / fovMm) * 100
  const skalaMm = SKALA_MM.find((m) => m >= fovMm * 0.18) ?? SKALA_MM[SKALA_MM.length - 1]
  const specUkur = MODE_UKUR_OBLIQUE.find((m) => m.id === modeUkur)!
  const jarakUkur = modeUkur === 'linear' && titik.length === 2 ? jarakPadaIris(ruang, hasil, titik[0], titik[1]) : null
  const pratinjauKalibrasi = useMemo(() => {
    if (!ukur || titik.length < specUkur.minPts) return null
    if (specUkur.fixedPts && titik.length !== specUkur.fixedPts) return null
    return buatPengukuranDariPikselIrisan(modeUkur, ruang, bidang, hasil, titik, pose, slab, {
      id: 'preview',
      label: labelUkur || undefined,
      createdAt: '',
      sourceVolumeKey,
    })
  }, [ukur, titik, specUkur, modeUkur, ruang, bidang, hasil, pose, slab, labelUkur, sourceVolumeKey])
  const gelinciran = ruang.geserIrisDerajat > 0.5

  function teksStatus(): string {
    if (ukur) {
      if (!ruang.mmSah) return 'Calibrated measurement disabled: voxel spacing was not recorded in these files.'
      if (titik.length < specUkur.minPts) return `Measure (${specUkur.label}): tap at least ${specUkur.minPts} calibrated points (${titik.length} placed).`
      if (pratinjauKalibrasi && !pratinjauKalibrasi.ok) return pratinjauKalibrasi.alasan
      if (pratinjauKalibrasi?.ok) {
        const m = pratinjauKalibrasi.pengukuran
        return `Calibrated ${m.kind}: ${m.value.toFixed(m.precisionDigits)} ${m.unit} in patient space.`
      }
      return 'Measure: place points on the oblique plane.'
    }
    const kosong = hasil.cakupan < 1 ? `${Math.round((1 - hasil.cakupan) * 100)}% of this view lies outside the scanned volume (blue-grey, no data). ` : ''
    return `${kosong}Values are trilinearly interpolated between voxels; nothing outside the scan is filled in.`
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-black/70" data-oblique-slice>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-black text-white">Oblique slice</div>
          <div className="text-[10px] text-white/45">Resampled from the loaded voxels at this plane · {hasil.mmPerPiksel.toFixed(2)} mm/px</div>
        </div>
        <div className="grid w-full grid-cols-3 gap-1 sm:w-auto">
          {DASAR.map((d) => (
            <button key={d.id} type="button" aria-pressed={pose.dasar === d.id}
              onClick={() => onPose({ dasar: d.id, sudut: [0, 0, 0], geserMm: [0, 0, 0] })}
              className={`min-h-9 rounded-lg border px-0.5 text-[10px] font-black ${pose.dasar === d.id ? 'border-cyan-300/50 bg-cyan-400/15 text-cyan-100' : 'border-white/10 text-white/60'}`}>{d.label}</button>
          ))}
        </div>
      </div>

      <div className="relative mx-auto aspect-square w-full max-w-[520px] bg-[#16202a]">
        <canvas ref={canvasRef} tabIndex={0} onPointerDown={turun} onPointerMove={gerak} onPointerUp={naik} onPointerCancel={() => { seret.current = null }} onKeyDown={tombol}
          aria-label="Oblique slice. Tap to move the shared cursor, drag to pan, arrow keys to push the plane along its normal."
          className="h-full w-full touch-none select-none outline-none [image-rendering:pixelated] focus-visible:ring-2 focus-visible:ring-cyan-300/60" />
        {hasil.tepi.atas && (
          <>
            <span className="pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 text-[11px] font-black text-amber-200/90">{hasil.tepi.atas}</span>
            <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 text-[11px] font-black text-amber-200/90">{hasil.tepi.bawah}</span>
            <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-amber-200/90">{hasil.tepi.kiri}</span>
            <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-amber-200/90">{hasil.tepi.kanan}</span>
          </>
        )}
        {kursorDiBidang && !ukur && (
          <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-300"
            style={{ left: `${kePersen(proyeksiKursor.s)}%`, top: `${kePersen(proyeksiKursor.t)}%` }} />
        )}
        {titik.length === 2 && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            <line
              x1={((titik[0][0] + 0.5) / hasil.lebar) * 100}
              y1={((titik[0][1] + 0.5) / hasil.tinggi) * 100}
              x2={((titik[1][0] + 0.5) / hasil.lebar) * 100}
              y2={((titik[1][1] + 0.5) / hasil.tinggi) * 100}
              stroke="#fcd34d"
              strokeWidth="0.7"
              strokeDasharray="1.8 1.2"
            />
          </svg>
        )}
        {(pengukuran ?? []).map((m) => {
          const pA = proyeksiKeBidang(bidang, m.titikAMm)
          const pB = proyeksiKeBidang(bidang, m.titikBMm)
          const tol = Math.max(langkahMm, tebal / 2)
          if (Math.abs(pA.d) > tol || Math.abs(pB.d) > tol) return null
          return (
            <svg key={m.id} viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
              <line x1={kePersen(pA.s)} y1={kePersen(pA.t)} x2={kePersen(pB.s)} y2={kePersen(pB.t)} stroke="#34d399" strokeWidth="0.65" />
              <circle cx={kePersen(pA.s)} cy={kePersen(pA.t)} r="1.2" fill="#34d399" />
              <circle cx={kePersen(pB.s)} cy={kePersen(pB.t)} r="1.2" fill="#34d399" />
            </svg>
          )
        })}
        {titik.map(([x, y], i) => (
          <span key={i} className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300"
            style={{ left: `${((x + 0.5) / hasil.lebar) * 100}%`, top: `${((y + 0.5) / hasil.tinggi) * 100}%` }} />
        ))}
        {titik.length >= 2 && (
          <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
            {modeUkur === 'orthogonal_diameter' && titik.length === 4 ? (
              <>
                <line x1={((titik[0]![0] + 0.5) / hasil.lebar) * 100} y1={((titik[0]![1] + 0.5) / hasil.tinggi) * 100} x2={((titik[1]![0] + 0.5) / hasil.lebar) * 100} y2={((titik[1]![1] + 0.5) / hasil.tinggi) * 100} stroke="#fbbf24" strokeWidth="0.7" />
                <line x1={((titik[2]![0] + 0.5) / hasil.lebar) * 100} y1={((titik[2]![1] + 0.5) / hasil.tinggi) * 100} x2={((titik[3]![0] + 0.5) / hasil.lebar) * 100} y2={((titik[3]![1] + 0.5) / hasil.tinggi) * 100} stroke="#38bdf8" strokeWidth="0.7" />
              </>
            ) : modeUkur === 'polygon_area' && titik.length >= 3 ? (
              <polygon
                points={titik.map(([x, y]) => `${((x + 0.5) / hasil.lebar) * 100},${((y + 0.5) / hasil.tinggi) * 100}`).join(' ')}
                fill="rgba(251,191,36,0.16)" stroke="#fbbf24" strokeWidth="0.7"
              />
            ) : (
              <polyline
                points={titik.map(([x, y]) => `${((x + 0.5) / hasil.lebar) * 100},${((y + 0.5) / hasil.tinggi) * 100}`).join(' ')}
                fill="none" stroke="#fbbf24" strokeWidth="0.7"
              />
            )}
          </svg>
        )}
        {pratinjauKalibrasi?.ok && (
          <div className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-black text-amber-200 tabular-nums">
            {pratinjauKalibrasi.pengukuran.value.toFixed(1)} {pratinjauKalibrasi.pengukuran.unit}
          </div>
        )}
        {ruang.mmSah && (
          <>
            <div className="pointer-events-none absolute bottom-6 right-3 h-1 bg-white/80" style={{ width: `${(skalaMm / fovMm) * 100}%` }} />
            <div className="pointer-events-none absolute bottom-1.5 right-3 text-[10px] font-bold text-white/80">{skalaMm} mm</div>
          </>
        )}
      </div>

      <div className="grid gap-1 px-3 py-2.5">
        {([
          ['Tilt', 0, 90], ['Spin', 1, 90], ['Roll', 2, 180],
        ] as const).map(([label, i, batas]) => (
          <label key={label} className="block">
            <span className="flex justify-between text-[11px] font-bold text-white"><span>{label}</span><span className="tabular-nums text-white/55">{pose.sudut[i].toFixed(0)}°</span></span>
            <input type="range" min={-batas} max={batas} step={1} value={pose.sudut[i]} aria-label={`Slice ${label.toLowerCase()} in degrees`}
              onChange={(e) => { const s = [...pose.sudut] as PoseIris['sudut']; s[i] = Number(e.target.value); ubahPose({ sudut: s }) }}
              className="h-9 w-full accent-cyan-400" />
          </label>
        ))}
        <label className="block">
          <span className="flex justify-between text-[11px] font-bold text-white"><span>Push along normal</span><span className="tabular-nums text-white/55">{pose.geserMm[2].toFixed(1)} mm</span></span>
          <input type="range" min={-setengahDiagonal} max={setengahDiagonal} step={Math.max(0.1, langkahMm / 2)} value={pose.geserMm[2]} aria-label="Push slice along its normal in millimetres"
            onChange={(e) => ubahPose({ geserMm: [pose.geserMm[0], pose.geserMm[1], Number(e.target.value)] })} className="h-9 w-full accent-cyan-400" />
        </label>
        <div className="grid grid-cols-4 gap-1 pt-1" role="group" aria-label="Slab projection">
          {SLAB.map((m) => (
            <button key={m.id} type="button" aria-pressed={slab.mode === m.id} onClick={() => onSlab({ ...slab, mode: m.id })}
              className={`min-h-9 rounded-lg border px-0.5 text-[10px] font-black ${slab.mode === m.id ? 'border-cyan-300/50 bg-cyan-400/15 text-cyan-100' : 'border-white/10 text-white/60'}`}>{m.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" onClick={() => setZoom((z) => (z >= 4 ? 1 : z * 2))} className="min-h-9 rounded-lg border border-white/10 px-1 text-[10px] font-black text-white/70">Zoom ×{zoom}</button>
          <button type="button" onClick={() => { onPose({ dasar: pose.dasar, sudut: [0, 0, 0], geserMm: [0, 0, 0] }); setZoom(1) }} className="min-h-9 rounded-lg border border-white/10 px-1 text-[10px] font-black text-white/70">Reset plane</button>
        </div>
        {slab.mode !== 'tunggal' && (
          <label className="block">
            <span className="flex justify-between text-[11px] font-bold text-white"><span>Slab thickness</span><span className="tabular-nums text-white/55">{slab.tebalMm.toFixed(0)} mm · {hasil.sampelPerPiksel} samples/px</span></span>
            <input type="range" min={1} max={40} step={1} value={slab.tebalMm} aria-label="Slab thickness in millimetres"
              onChange={(e) => onSlab({ ...slab, tebalMm: Number(e.target.value) })} className="h-9 w-full accent-cyan-400" />
          </label>
        )}
        <p className="text-[10.5px] leading-snug text-white/55" role="status">
          {teksStatus()}
        </p>
        {ukur && (
          <div className="mt-1 flex flex-wrap items-center gap-1" data-measure-mode-bar>
            {MODE_UKUR_OBLIQUE.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={modeUkur === m.id}
                onClick={() => setModeUkur(m.id)}
                className={`min-h-9 rounded-lg border px-2 text-[10px] font-bold ${modeUkur === m.id ? 'border-amber-300/60 bg-amber-400/20 text-amber-100' : 'border-white/15 text-white/65'}`}
              >
                {m.label}
              </button>
            ))}
            {titik.length > 0 && (
              <button type="button" onClick={() => setTitik([])} className="min-h-9 rounded-lg border border-white/15 px-2 text-[10px] font-bold text-white/70">
                Clear pts
              </button>
            )}
          </div>
        )}
        {ukur && pratinjauKalibrasi?.ok && (onSimpanPengukuran || onSimpanPengukuranKalibrasi) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5" data-measure-save-bar>
            <input
              type="text"
              value={labelUkur}
              onChange={(e) => setLabelUkur(e.target.value)}
              aria-label="Measurement label"
              placeholder="Label (e.g. RUL nodule diameter)"
              className="min-h-11 min-w-[140px] flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 text-xs text-white placeholder:text-white/40"
            />
            <button
              type="button"
              onClick={() => {
                const nowIso = new Date().toISOString()
                const id = `meas_${Date.now()}`
                const resCal = buatPengukuranDariPikselIrisan(modeUkur, ruang, bidang, hasil, titik, pose, slab, {
                  id,
                  label: labelUkur || undefined,
                  createdAt: nowIso,
                  sourceVolumeKey,
                })
                if (!resCal.ok) { setGalatUkur(resCal.alasan); return }
                setGalatUkur(null)
                onSimpanPengukuranKalibrasi?.(resCal.pengukuran)
                if (modeUkur === 'linear' && titik.length === 2 && onSimpanPengukuran) {
                  const resLin = buatPengukuranIrisan(ruang, bidang, hasil, titik[0]!, titik[1]!, pose, slab, { id, label: labelUkur, createdAt: nowIso })
                  if (resLin.ok) onSimpanPengukuran(resLin.pengukuran)
                }
                setTitik([])
                setLabelUkur('')
              }}
              className="min-h-11 rounded-lg bg-emerald-600 px-3 text-xs font-black text-white"
            >
              Save measurement
            </button>
          </div>
        )}
        {galatUkur && <p className="text-[10.5px] font-bold text-amber-200">{galatUkur}</p>}
        {pengukuran && pengukuran.length > 0 && (
          <div className="mt-1 space-y-1 rounded-xl border border-white/10 bg-white/[.03] p-2" data-saved-measurements>
            <div className="text-[10px] font-black uppercase tracking-[.1em] text-white/60">
              Saved measurements ({pengukuran.length})
            </div>
            {pengukuran.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 px-2 py-1.5 text-[11px]">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-white">
                    {m.label} · <span className="text-emerald-300 tabular-nums">{m.jarakMm.toFixed(1)} mm</span>
                  </div>
                  <div className="font-mono text-[9.5px] text-white/50">
                    {m.coordinateFrame === 'dicom_lps' ? 'DICOM LPS' : 'Local mm'} · {m.pose.dasar} [{m.pose.sudut.map((n) => Math.round(n)).join('°,')}°]
                  </div>
                </div>
                {onFokusPengukuran && (
                  <button
                    type="button"
                    onClick={() => onFokusPengukuran(m)}
                    className="min-h-11 rounded-lg border border-white/15 px-2.5 text-[10px] font-bold text-white/85"
                  >
                    Focus plane
                  </button>
                )}
                {onHapusPengukuran && (
                  <button
                    type="button"
                    onClick={() => onHapusPengukuran(m.id)}
                    className="min-h-11 rounded-lg border border-white/15 px-2.5 text-[10px] font-bold text-rose-200"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {ruang.orientasi === 'lokal' && <p className="text-[10.5px] font-bold text-amber-200/90">No patient position/orientation in these files: left/right cannot be labelled, so edge letters are withheld.</p>}
        {gelinciran && <p className="text-[10.5px] font-bold text-amber-200/90">Slices are sheared {ruang.geserIrisDerajat.toFixed(1)}° from the plane normal (gantry tilt); this view keeps the recorded positions instead of straightening them.</p>}
      </div>
    </section>
  )
}
