import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Portal } from '../Portal'
import { useModalFocus } from '../../shared/hooks/useModalFocus'
import { NAV_UNTUK_PENGATURAN } from '../../data/navPengaturan'
import { ambilTersembunyi } from '../../lib/fiturTersembunyi'
import { buildFeatureIndex } from '../../lib/navigation/searchIndex'
import { api, backendEnabled } from '../../lib/api'
import type { Role } from '../../lib/types'
import { siapkanIndeks, cari as cariIsi, NAMA_JENIS, type Hasil, type JenisHasil } from '../../lib/mesinCari'
import {
  IconActivity,
  IconChat,
  IconGauge,
  IconLogout,
  IconPill,
  IconSettings,
  IconStethoscope,
} from '../ui/icons'

// ─────────────────────────────────────────────────────────────────────────────
// Pencarian global — satu kotak untuk fitur, orang dan tagar.
//
// Aplikasi ini sudah melewati 200 fitur. Menemukan sesuatu lewat menu menuntut
// pengguna menebak lebih dulu ada di grup mana — "Peregangan" itu Fitness atau
// Longevity? "Kalkulator Klinis" itu Calculators atau Clinical & AI? Tebakan
// yang salah berarti membuka dan menutup beberapa grup sebelum menyerah. Kotak
// pencarian menghapus seluruh tebakan itu.
//
// Tiga hal dicari sekaligus karena ketiganya adalah cara orang benar-benar
// mencari di aplikasi seperti ini: nama fitur, nama orang, dan tagar.
//
// Dua keputusan yang menentukan mutunya:
//
//   1. KATALOG FITUR DIMUAT SAAT DIBUKA, bukan saat aplikasi dimuat. Katalog
//      hub berisi ratusan entri; menariknya ke bundel awal akan memperlambat
//      pembukaan pertama demi fitur yang belum tentu dipakai.
//   2. FITUR YANG DISEMBUNYIKAN PENGGUNA TIDAK MUNCUL. Kalau tidak, "sembunyikan"
//      hanya berarti pindah tempat — dan hasil pencarian adalah tempat paling
//      mudah untuk membocorkannya kembali.
// ─────────────────────────────────────────────────────────────────────────────

interface HasilFeatures { to: string; label: string; grup: string; kw?: string; desc?: string }

interface HasilOrang { id: string; name: string; role: Role; picture?: string }

type FilterKategori = 'all' | JenisHasil

const FILTER_CHIPS: readonly { id: FilterKategori; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'fitur', label: 'Features' },
  { id: 'obat', label: 'Drugs' },
  { id: 'penyakit', label: 'Diseases' },
  { id: 'kalkulator', label: 'Calculators' },
  { id: 'stasiun', label: 'OSCE' },
]

const KIND_PILL_LABEL: Record<JenisHasil, string> = {
  fitur: 'Feature',
  obat: 'Drug',
  penyakit: 'Disease',
  kalkulator: 'Calculator',
  stasiun: 'OSCE',
}

/** Skor kecocokan: awalan kata lebih tinggi daripada sekadar mengandung. */
function skor(teks: string, q: string): number {
  const t = teks.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)) return 60
  if (t.includes(q)) return 30
  return 0
}

export function PencarianGlobal({ buka, tutup }: { buka: boolean; tutup: () => void }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [katalog, setKatalog] = useState<HasilFeatures[] | null>(null)
  const [orang, setOrang] = useState<HasilOrang[]>([])
  const [orangGagal, setOrangGagal] = useState(false)
  const [tagarGagal, setTagarGagal] = useState(false)
  const [tagar, setHashtags] = useState<{ tag: string; jumlah: number }[]>([])
  const [sorot, setSorot] = useState(0)
  const [filterKategori, setFilterKategori] = useState<FilterKategori>('all')
  /* Hasil dari indeks ISI aplikasi: penyakit, obat, kalkulator, stasiun OSCE.
     Sebelum ini isi itu hanya dapat dicari dengan BERPINDAH ke halaman
     pencarian tersendiri — dan berpindah halaman untuk mencari berarti
     kehilangan tempat yang sedang dibaca. Satu kotak, tanpa pindah halaman. */
  const [isi, setIsi] = useState<Hasil[]>([])
  const [jumlahIndeks, setJumlahIndeks] = useState(0)
  // "No matching results" is only true once the index, people and hashtags have all answered for this text.
  const [indeksSelesai, setIndeksSelesai] = useState(false)
  const [dijawab, setDijawab] = useState({ orang: '', tagar: '' })
  const kotak = useRef<HTMLInputElement>(null)

  // Indeks isi dibangun saat kotak DIBUKA, bukan saat aplikasi dimuat: berkas
  // penyakit, tatalaksana, dan arsip OSCE besar, dan menariknya ke bundel awal
  // memperlambat pembukaan pertama bagi semua orang demi satu kotak.
  useEffect(() => {
    if (!buka) return
    let batal = false
    void siapkanIndeks().then((n) => { if (!batal) setJumlahIndeks(n) }).catch(() => {}).finally(() => { if (!batal) setIndeksSelesai(true) })
    return () => { batal = true }
  }, [buka])

  useEffect(() => {
    const t = q.trim()
    if (!buka || t.length < 2) { setIsi([]); return }
    setIsi(cariIsi(t, 40))
  }, [q, buka, jumlahIndeks])

  // Katalog dimuat sekali, saat pertama dibuka.
  useEffect(() => {
    if (!buka || katalog) return
    let batal = false
    void (async () => {
      const tersembunyi = new Set(ambilTersembunyi())
      let indeks = buildFeatureIndex(NAV_UNTUK_PENGATURAN, [], [], tersembunyi)
      try {
        const [k, f, w, c] = await Promise.all([
          import('../../lib/katalogFitur'),
          import('../../pages/fitness/FitnessHub'), import('../../pages/wellness/WellnessHub'), import('../../pages/clinical/ClinicalHub'),
        ])
        indeks = buildFeatureIndex(NAV_UNTUK_PENGATURAN, k.FITUR_DARI_HUB, [
          ...f.GROUPS.map((g) => ({ grup: 'Fitness', tools: g.tools })),
          ...w.GROUPS.map((g) => ({ grup: 'Longevity', tools: g.feats })),
          ...c.GROUPS.map((g) => ({ grup: 'Clinical & AI', tools: g.tools })),
        ], tersembunyi)
      } catch { /* katalog hub gagal dimuat — nav saja sudah berguna */ }
      if (!batal) setKatalog(indeks)
    })()
    return () => { batal = true }
  }, [buka, katalog])

  const dialogRef = useModalFocus<HTMLDivElement>(buka, tutup)
  useEffect(() => { if (buka) setTimeout(() => kotak.current?.focus(), 50) }, [buka])
  useEffect(() => { setSorot(0); setFilterKategori('all') }, [q, buka])

  // People: dari server, ditunda agar tiap ketukan tidak jadi satu permintaan.
  useEffect(() => {
    const t = q.trim()
    setOrangGagal(false)
    if (!buka || !backendEnabled || t.length < 2) { setOrang([]); return }
    let batal = false
    const id = setTimeout(() => {
      void api.cariOrang(t).then((r) => { if (!batal) setOrang(r) }).catch(() => { if (!batal) { setOrang([]); setOrangGagal(true) } })
        .finally(() => { if (!batal) setDijawab((d) => ({ ...d, orang: t })) })
    }, 250)
    return () => { batal = true; clearTimeout(id) }
  }, [q, buka])

  // Hashtags: dihitung dari kiriman yang memang sudah boleh dilihat pengguna ini.
  useEffect(() => {
    const t = q.trim().replace(/^#/, '')
    setTagarGagal(false)
    if (!buka || !backendEnabled || t.length < 1) { setHashtags([]); return }
    let batal = false
    const id = setTimeout(() => {
      void api.posts().then((posts) => {
        if (batal) return
        const hitung = new Map<string, number>()
        for (const p of posts) {
          const teks = `${(p as { caption?: string }).caption ?? ''} ${(p as { activity?: string }).activity ?? ''}`
          for (const m of teks.matchAll(/#([\p{L}\p{N}_]{2,30})/gu)) {
            const tag = m[1].toLowerCase()
            hitung.set(tag, (hitung.get(tag) ?? 0) + 1)
          }
        }
        setHashtags([...hitung.entries()]
          .filter(([tag]) => tag.includes(t.toLowerCase()))
          .sort((a, b) => b[1] - a[1]).slice(0, 6)
          .map(([tag, jumlah]) => ({ tag, jumlah })))
      }).catch(() => { if (!batal) { setHashtags([]); setTagarGagal(true) } })
        .finally(() => { if (!batal) setDijawab((d) => ({ ...d, tagar: t })) })
    }, 300)
    return () => { batal = true; clearTimeout(id) }
  }, [q, buka])

  const fitur = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t || !katalog) return []
    return katalog
      .map((f) => ({ f, s: Math.max(skor(f.label, t), skor(f.grup, t) * 0.4, f.kw ? skor(f.kw, t) * 0.7 : 0) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 8)
      .map((x) => x.f)
  }, [q, katalog])

  const aksi = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const list: { id: string; label: string; desc: string; Icon: typeof IconSettings; eksekusi: () => void }[] = []
    if ('logout'.includes(t) || 'keluar'.includes(t) || 'sign out'.includes(t)) {
      list.push({
        id: 'aksi-logout',
        label: 'Sign Out',
        desc: 'End your active session on this device',
        Icon: IconLogout,
        eksekusi: () => {
          tutup()
          window.dispatchEvent(new Event('panacea:logout'))
        },
      })
    }
    if ('settings'.includes(t) || 'pengaturan'.includes(t) || 'profil'.includes(t) || 'akun'.includes(t)) {
      list.push({
        id: 'aksi-settings',
        label: 'Account & Profile Settings',
        desc: 'Manage account preferences, password, and clinical data',
        Icon: IconSettings,
        eksekusi: () => {
          tutup()
          nav('/settings')
        },
      })
    }
    return list
  }, [q, tutup, nav])

  // Gabung hasil indeks bertipe 'fitur' ke daftar Features & Tools sambil deduplikasi rute tujuan
  const { fiturTerpadu, isiNonFitur, hitunganKategori } = useMemo(() => {
    const fiturIndexByRoute = new Map<string, number>()
    const dilihat = new Set<string>()
    const mergedFitur: HasilFeatures[] = []
    for (const f of fitur) {
      if (dilihat.has(f.to)) continue
      dilihat.add(f.to)
      fiturIndexByRoute.set(f.to, mergedFitur.length)
      mergedFitur.push({ ...f })
    }
    const nonFitur: Hasil[] = []
    const counts: Record<FilterKategori, number> = {
      all: 0,
      fitur: 0,
      obat: 0,
      penyakit: 0,
      kalkulator: 0,
      stasiun: 0,
    }

    for (const h of isi) {
      const existingIdx = fiturIndexByRoute.get(h.ke)
      if (existingIdx !== undefined) {
        if (!mergedFitur[existingIdx].desc && h.ringkas) {
          mergedFitur[existingIdx].desc = h.ringkas
        }
        continue
      }
      if (dilihat.has(h.ke)) continue
      dilihat.add(h.ke)
      if (h.jenis === 'fitur') {
        fiturIndexByRoute.set(h.ke, mergedFitur.length)
        mergedFitur.push({ to: h.ke, label: h.judul, grup: 'Features & Tools', desc: h.ringkas })
      } else {
        nonFitur.push(h)
        counts[h.jenis] += 1
      }
    }

    counts.fitur = mergedFitur.length
    counts.all = aksi.length + mergedFitur.length + orang.length + tagar.length + nonFitur.length
    return { fiturTerpadu: mergedFitur, isiNonFitur: nonFitur, hitunganKategori: counts }
  }, [fitur, isi, aksi.length, orang.length, tagar.length])

  const aksiTampil = filterKategori === 'all' ? aksi : []
  const fiturTampil = filterKategori === 'all'
    ? fiturTerpadu.slice(0, 8)
    : filterKategori === 'fitur'
      ? fiturTerpadu
      : []
  const orangTampil = filterKategori === 'all' ? orang : []
  const tagarTampil = filterKategori === 'all' ? tagar : []
  const isiTampil = useMemo(() => {
    const sumber =
      filterKategori === 'fitur'
        ? []
        : filterKategori === 'all'
          ? isiNonFitur.slice(0, 14)
          : isiNonFitur.filter((h) => h.jenis === filterKategori)
    const perJenis = new Map<JenisHasil, Hasil[]>()
    for (const h of sumber) {
      const a = perJenis.get(h.jenis)
      if (a) a.push(h)
      else perJenis.set(h.jenis, [h])
    }
    return { datar: [...perJenis.values()].flat(), perJenis }
  }, [filterKategori, isiNonFitur])

  const teks = q.trim()
  const teksTagar = teks.replace(/^#/, '')
  const masihMencari = !indeksSelesai || !katalog || (backendEnabled
    && ((teks.length >= 2 && dijawab.orang !== teks) || (teksTagar.length >= 1 && dijawab.tagar !== teksTagar)))

  const semua = useMemo(() => [
    ...aksiTampil.map((a) => ({ jenis: 'aksi' as const, kunci: a.id, ke: '', a })),
    ...fiturTampil.map((f) => ({ jenis: 'fitur' as const, kunci: f.to, ke: f.to, f, a: undefined })),
    ...orangTampil.map((o) => ({ jenis: 'orang' as const, kunci: 'u' + o.id, ke: `/jelajah?orang=${encodeURIComponent(o.name)}`, o, a: undefined })),
    ...tagarTampil.map((h) => ({ jenis: 'tagar' as const, kunci: 't' + h.tag, ke: `/jelajah?tag=${h.tag}`, h, a: undefined })),
    ...isiTampil.datar.map((x, i) => ({ jenis: 'isi' as const, kunci: `i${i}-${x.ke}`, ke: x.ke, x, a: undefined })),
  ], [aksiTampil, fiturTampil, orangTampil, tagarTampil, isiTampil.datar])

  const pergi = useCallback((ke: string) => { tutup(); setQ(''); nav(ke) }, [nav, tutup])

  const padaTombol = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSorot((i) => Math.min(i + 1, semua.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSorot((i) => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && semua[sorot]) {
      e.preventDefault()
      const item = semua[sorot]
      if (item.jenis === 'aksi' && item.a) {
        item.a.eksekusi()
      } else {
        pergi(item.ke)
      }
    }
  }

  if (!buka) return null

  return (
    <Portal>
      <div ref={dialogRef} className="fixed inset-0 z-[90] flex items-start justify-center bg-black/50 p-3 pt-12 backdrop-blur-md sm:pt-20"
        onClick={tutup} role="dialog" aria-modal="true" aria-label="Search">
        <div
          data-pmd-unclamped="true"
          data-pmd-liquid="off"
          className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-black/10 bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-[#0c1017]/95"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 border-b border-black/[0.07] px-4 py-3 dark:border-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00A857" strokeWidth="2.2" strokeLinecap="round" className="shrink-0">
              <circle cx="11" cy="11" r="7" />
              <line x1="16.5" y1="16.5" x2="21" y2="21" />
            </svg>
            <input
              ref={kotak}
              data-pmd-native="true"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] font-normal text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-0 focus-visible:outline-none dark:text-white dark:placeholder:text-slate-500"
              style={{
                border: 0,
                boxShadow: 'none',
                backgroundColor: 'transparent',
                outline: 'none',
              }}
              placeholder="Search Panacea — features, conditions, drugs, or #tags…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={padaTombol}
              aria-label="Search Panacea features, conditions, drugs, people, or tags"
            />
            {q && (
              <button
                type="button"
                data-pmd-native="true"
                data-touch-compact="true"
                onClick={() => {
                  setQ('')
                  kotak.current?.focus()
                }}
                aria-label="Clear search query"
                className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-200/80 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-300/80 hover:text-slate-900 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white"
              >
                ✕
              </button>
            )}
            <button
              type="button"
              data-pmd-native="true"
              data-touch-compact="true"
              onClick={tutup}
              aria-label="Close search"
              className="shrink-0 cursor-pointer rounded-md border border-black/10 bg-slate-100/90 px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 dark:border-white/10 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15 dark:hover:text-white"
            >
              Esc
            </button>
          </div>

          {q.trim() && hitunganKategori.all > 0 && (
            <div
              role="tablist"
              aria-label="Filter search categories"
              className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-black/[0.06] bg-slate-50/70 px-4 py-2 dark:border-white/10 dark:bg-white/[0.02]"
            >
              {FILTER_CHIPS.map(({ id, label }) => {
                const count = hitunganKategori[id]
                if (id !== 'all' && count === 0) return null
                const active = filterKategori === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-pmd-native="true"
                    data-touch-compact="true"
                    onClick={() => {
                      setFilterKategori(id)
                      setSorot(0)
                    }}
                    style={{ height: 28, minHeight: 28 }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'border border-black/[0.08] bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/12 dark:hover:text-white'
                    }`}
                  >
                    <span>{label}</span>
                    <span className={`text-[10px] tabular-nums ${active ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'}`}>
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          <div className="max-h-[55vh] flex-1 overflow-y-auto p-3">
            {!q.trim() && (
              <div className="py-1">
                <div className="mb-2 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Popular
                </div>
                <div className="grid grid-cols-2 gap-1.5 px-0.5">
                  {[
                    { label: 'Clinical & Diagnosis', Icon: IconStethoscope, q: 'diagnosis' },
                    { label: 'Drug Catalog', Icon: IconPill, q: 'drug' },
                    { label: '3D Anatomy', Icon: IconActivity, q: 'anatomy' },
                    { label: 'Medical Calculators', Icon: IconGauge, q: 'calculator' },
                  ].map(({ label, Icon, q: term }) => (
                    <button
                      key={term}
                      type="button"
                      data-pmd-native="true"
                      data-touch-compact="true"
                      onClick={() => setQ(term)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-black/[0.08] bg-slate-50/90 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-emerald-500/35 hover:bg-emerald-50/70 hover:text-emerald-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      <Icon size={14} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>

                <div className="mt-4 border-t border-black/[0.06] pt-3 dark:border-white/10">
                  <div className="mb-1.5 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Quick Access
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {[
                      { to: '/chatbot', label: 'Ask Panacea (AI Co-Physician)', desc: 'AI clinical intake, symptom summary & consultation', Icon: IconChat },
                      { to: '/tubuh', label: 'Body Explorer 3D', desc: 'Interactive 3D anatomy & organ physiology explorer', Icon: IconActivity },
                      { to: '/calculator-hub', label: 'Clinical Calculators & NEWS2', desc: 'Triage scoring, dosing & risk stratification', Icon: IconGauge },
                    ].map(({ to, label, desc, Icon }) => (
                      <button
                        key={to}
                        type="button"
                        data-pmd-native="true"
                        onClick={() => pergi(to)}
                        className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-100/80 dark:hover:bg-white/5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-black/[0.06] bg-slate-50/90 text-emerald-600 transition group-hover:border-emerald-500/25 group-hover:bg-emerald-50/80 dark:border-white/10 dark:bg-white/5 dark:text-emerald-400">
                            <Icon size={15} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{label}</div>
                            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">{desc}</div>
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-slate-400 transition group-hover:text-emerald-600 dark:text-slate-500 dark:group-hover:text-emerald-400">Open →</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {q.trim() && (orangGagal || tagarGagal) && (
              <p role="status" className="px-3 py-2 text-[13px] text-slate-600 dark:text-slate-300">
                {orangGagal && tagarGagal ? 'People and hashtags' : orangGagal ? 'People' : 'Hashtags'} could not be loaded, so they are missing from these results. Try again in a moment.
              </p>
            )}

            {q.trim() && semua.length === 0 && (
              <p role="status" className="px-3 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400">
                {masihMencari ? 'Searching…' : <>No matching results for &ldquo;{q}&rdquo;.</>}
              </p>
            )}

            {aksiTampil.length > 0 && (
              <div className="mb-2">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-rose-500 dark:text-rose-400">Commands</div>
                {aksiTampil.map(({ id, label, desc, Icon, eksekusi }) => (
                  <button
                    key={id}
                    type="button"
                    data-pmd-native="true"
                    onClick={eksekusi}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                      semua[sorot]?.kunci === id
                        ? 'bg-rose-50 ring-1 ring-rose-500/40 dark:bg-rose-500/25 dark:ring-rose-500/50'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-100/70 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
                        <Icon size={15} />
                      </span>
                      <div>
                        <div className="text-[13px] font-bold text-slate-900 dark:text-white">{label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</div>
                      </div>
                    </div>
                    <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">Enter ↵</span>
                  </button>
                ))}
              </div>
            )}

            {fiturTampil.length > 0 && (
              <div className="mb-2">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Features &amp; Tools</div>
                {fiturTampil.map((f) => (
                  <button
                    key={f.to}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => pergi(f.to)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                      semua[sorot]?.kunci === f.to
                        ? 'bg-emerald-50 ring-1 ring-emerald-500/30 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-500/40'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{f.label}</span>
                      {f.desc && (
                        <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">{f.desc}</span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{f.grup}</span>
                  </button>
                ))}
              </div>
            )}

            {orangTampil.length > 0 && (
              <div className="mb-2">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">People</div>
                {orangTampil.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => pergi(`/jelajah?orang=${encodeURIComponent(o.name)}`)}
                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                      semua[sorot]?.kunci === 'u' + o.id
                        ? 'bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-950/40 dark:ring-emerald-500/40'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                    }`}
                  >
                    {o.picture
                      ? <img src={o.picture} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                      : <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-100 text-[11px] font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          {o.name.slice(0, 1).toUpperCase()}
                        </span>}
                    <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-slate-900 dark:text-white">{o.name}</span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{o.role}</span>
                  </button>
                ))}
              </div>
            )}

            {tagarTampil.length > 0 && (
              <div className="mb-2">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Hashtags</div>
                {tagarTampil.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    data-pmd-native="true"
                    onClick={() => pergi(`/jelajah?tag=${h.tag}`)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                      semua[sorot]?.kunci === 't' + h.tag
                        ? 'bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-950/40 dark:ring-emerald-500/40'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-emerald-700 dark:text-emerald-400">#{h.tag}</span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">{h.jumlah} posts</span>
                  </button>
                ))}
              </div>
            )}

            {isiTampil.datar.length > 0 && [...isiTampil.perJenis.entries()].map(([jenis, daftar]) => (
              <div key={jenis} className="mb-2">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {NAMA_JENIS[jenis]}
                </div>
                {daftar.map((h) => {
                  const kunci = `i${isiTampil.datar.indexOf(h)}-${h.ke}`
                  return (
                    <button
                      key={kunci}
                      type="button"
                      data-pmd-native="true"
                      onClick={() => pergi(h.ke)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                        semua[sorot]?.kunci === kunci
                          ? 'bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-950/40 dark:ring-emerald-500/40'
                          : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{h.judul}</span>
                        <span className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{h.ringkas}</span>
                      </div>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                        {KIND_PILL_LABEL[h.jenis]}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          {/* Footer Bar: Keyboard shortcuts & index count */}
          <div className="hidden items-center justify-between border-t border-black/[0.06] bg-slate-50/80 px-4 py-2 text-[11px] font-medium text-slate-500 dark:border-white/5 dark:bg-white/[0.02] dark:text-slate-400 sm:flex">
            <div className="flex items-center gap-3">
              <span><kbd className="rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs dark:border-white/20 dark:bg-white/10 dark:text-slate-300">↑</kbd> <kbd className="rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs dark:border-white/20 dark:bg-white/10 dark:text-slate-300">↓</kbd> Navigate</span>
              <span><kbd className="rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs dark:border-white/20 dark:bg-white/10 dark:text-slate-300">↵</kbd> Open</span>
              <span><kbd className="rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shadow-2xs dark:border-white/20 dark:bg-white/10 dark:text-slate-300">Esc</kbd> Close</span>
            </div>
            {jumlahIndeks > 0 && <span>{jumlahIndeks.toLocaleString('en-US')} entries</span>}
          </div>
        </div>
      </div>
    </Portal>
  )
}

export default PencarianGlobal
