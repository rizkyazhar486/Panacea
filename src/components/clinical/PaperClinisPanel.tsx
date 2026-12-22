// PaperClinis: jalan masuk ke mesin naskah yang sudah ada
// (server/src/modules/orchestration/workflowSurgeryPublishingEngine.ts, dipasang di
// /api/orchestration/manuscripts). Panel ini TIDAK membuat mesin baru dan tidak menyentuh
// jalur pembayaran: hak baca berbayar tetap butuh pembayaran terverifikasi di server.
// Tidak ada klaim DOI atau pengindeksan di mana pun di sini.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { API_BASE } from '../../lib/api'
import { parseNumberField } from '../../domains/clinical-calculators'
import { useStore } from '../../lib/store'
import { Prosa } from '../ui/Prosa'

type ManuscriptState =
  | 'SUBMITTED' | 'EDITORIAL_SCREENING' | 'REVIEWER_ASSIGNMENT' | 'PEER_REVIEW'
  | 'REVISION' | 'EDITORIAL_DECISION' | 'PUBLISHED' | 'REJECTED' | 'WITHDRAWN' | 'RETRACTED'

interface ReviewRow {
  readonly reviewId: string
  readonly reviewerRole: 'medical_verifier' | 'methodological_reviewer'
  readonly strSipVerified: boolean
  readonly coiDeclared: boolean
  readonly authoredBy: 'human_reviewer' | 'ai_assistant'
  readonly recommendation: 'accept' | 'minor_revision' | 'major_revision' | 'reject'
  readonly notes: string
  readonly signedAtMs: number
}

interface ManuscriptRow {
  readonly manuscriptId: string
  readonly authorUserId: string
  readonly title: string
  readonly licenseType: 'CC-BY-4.0' | 'CC0-1.0' | 'ALL_RIGHTS_RESERVED_LICENSED' | 'UNLICENSED_THIRD_PARTY'
  readonly distributionRightsAuthorized: boolean
  readonly priceIdr: number
  readonly state: ManuscriptState
  readonly reviews: readonly ReviewRow[]
  readonly createdAtMs: number
}

const LICENCES: readonly ManuscriptRow['licenseType'][] = ['CC-BY-4.0', 'CC0-1.0', 'ALL_RIGHTS_RESERVED_LICENSED', 'UNLICENSED_THIRD_PARTY']
const RECOMMENDATIONS: readonly ReviewRow['recommendation'][] = ['accept', 'minor_revision', 'major_revision', 'reject']

const STATE_LABEL: Record<ManuscriptState, string> = {
  SUBMITTED: 'Terkirim', EDITORIAL_SCREENING: 'Penyaringan editorial', REVIEWER_ASSIGNMENT: 'Penunjukan penelaah',
  PEER_REVIEW: 'Telaah sejawat', REVISION: 'Revisi', EDITORIAL_DECISION: 'Keputusan editorial',
  PUBLISHED: 'Terbit', REJECTED: 'Ditolak', WITHDRAWN: 'Ditarik penulis', RETRACTED: 'Dicabut',
}

function bearer(): string | null {
  try { return localStorage.getItem('pmd-token') } catch { return null }
}

async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  const token = bearer()
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : `http_${res.status}`)
  return data as T
}

export default function PaperClinisPanel() {
  const { account } = useStore()
  // Cerminan jujur dari gerbang server (VERIFIER_ROLES): hanya dokter dan verifikator
  // yang boleh menelaah. Kalau server tetap menolak, pesannya ditampilkan apa adanya.
  const canReview = account?.role === 'dokter' || account?.role === 'verifikator'
  const [rows, setRows] = useState<readonly ManuscriptRow[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, setTitle] = useState('')
  const [licence, setLicence] = useState<ManuscriptRow['licenseType']>('CC-BY-4.0')
  const [rightsOk, setRightsOk] = useState(false)
  const [priceIdr, setPriceIdr] = useState('0')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reviewRole, setReviewRole] = useState<ReviewRow['reviewerRole']>('medical_verifier')
  const [coi, setCoi] = useState(false)
  const [recommendation, setRecommendation] = useState<ReviewRow['recommendation']>('minor_revision')
  const [reviewNotes, setReviewNotes] = useState('')

  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      const d = await ask<{ manuscripts: ManuscriptRow[] }>('/api/orchestration/manuscripts')
      setRows(d.manuscripts ?? [])
      setNote('')
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'gagal memuat')
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const submit = useCallback(async () => {
    if (!title.trim()) { setNote('judul masih kosong'); return }
    // Kolom kosong bukan 0: harga dibaca dari teks mentah lewat parseNumberField dan
    // ditolak dengan alasan eksplisit, supaya "belum diisi" tidak pernah terkirim sebagai gratis.
    const harga = parseNumberField(priceIdr)
    if (!Number.isInteger(harga) || harga < 0) {
      setNote('harga baca harus bilangan bulat 0 atau lebih; kolom kosong tidak dibaca sebagai 0')
      return
    }
    setBusy(true)
    try {
      await ask('/api/orchestration/manuscripts', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(), licenseType: licence, distributionRightsAuthorized: rightsOk,
          priceIdr: harga,
        }),
      })
      setTitle(''); setRightsOk(false); setPriceIdr('0')
      await refresh()
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'gagal mengirim')
      setBusy(false)
    }
  }, [title, licence, rightsOk, priceIdr, refresh])

  const sendReview = useCallback(async (id: string) => {
    // Gerbangnya tetap di server (conflict_of_interest_declaration_required); penjagaan di sini
    // hanya menyebut alasannya sebelum permintaan dikirim, bukan menggantikan gerbang itu.
    if (!coi) { setNote('pernyataan konflik kepentingan belum dicentang; server menolak telaah tanpa pernyataan itu'); return }
    setBusy(true)
    try {
      await ask(`/api/orchestration/manuscripts/${encodeURIComponent(id)}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ reviewerRole: reviewRole, coiDeclared: coi, recommendation, notes: reviewNotes.trim() }),
      })
      setReviewNotes(''); setCoi(false)
      await refresh()
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'gagal menyimpan telaah')
      setBusy(false)
    }
  }, [reviewRole, coi, recommendation, reviewNotes, refresh])

  const decide = useCallback(async (id: string, decision: 'PUBLISHED' | 'REVISION' | 'REJECTED') => {
    setBusy(true)
    try {
      await ask(`/api/orchestration/manuscripts/${encodeURIComponent(id)}/decision`, {
        method: 'POST', body: JSON.stringify({ decision }),
      })
      await refresh()
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'gagal menyimpan keputusan')
      setBusy(false)
    }
  }, [refresh])

  const sorted = useMemo(() => [...rows].sort((a, b) => b.createdAtMs - a.createdAtMs), [rows])

  return (
    <div data-paperclinis="v1" className="space-y-4 text-sm">
      <Prosa kelas="text-[13px] leading-relaxed text-white/60">
        PaperClinis memakai mesin naskah yang sudah ada di server: penulis mengirim, penelaah independen menelaah, editor memutuskan. Servernya menolak telaah yang ditulis AI, menolak penulis yang menelaah naskahnya sendiri, dan menolak penelaah yang STR/SIP-nya belum diverifikasi; status STR/SIP diambil dari verifikasi server, bukan dari isian penelaah. Daftar di bawah menampilkan naskah yang sudah terbit, naskah Anda sendiri, dan — bagi dokter dan verifikator — antrean telaah milik orang lain; akun pasien tidak melihat naskah yang belum terbit. Tidak ada DOI dan tidak ada pengindeksan di sini.
      </Prosa>

      <form
        className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3"
        onSubmit={(e) => { e.preventDefault(); void submit() }}
      >
        <label className="block text-xs text-white/70" htmlFor="pc-title">Judul naskah</label>
        <input
          id="pc-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy}
          className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm"
          placeholder="Laporan kasus: ..."
        />
        <div className="flex flex-wrap items-end gap-3">
          <span className="min-w-[10rem]">
            <label className="block text-xs text-white/70" htmlFor="pc-licence">Lisensi</label>
            <select
              id="pc-licence" value={licence} disabled={busy}
              onChange={(e) => setLicence(e.target.value as ManuscriptRow['licenseType'])}
              className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-2 text-sm"
            >
              {LICENCES.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </span>
          <span className="min-w-[8rem]">
            <label className="block text-xs text-white/70" htmlFor="pc-price">Harga baca (IDR)</label>
            <input
              id="pc-price" inputMode="numeric" value={priceIdr} disabled={busy}
              onChange={(e) => setPriceIdr(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm"
            />
          </span>
          <label className="flex items-center gap-2 text-xs text-white/70">
            <input type="checkbox" checked={rightsOk} disabled={busy} onChange={(e) => setRightsOk(e.target.checked)} />
            Saya berhak mendistribusikan seluruh isinya
          </label>
        </div>
        <button
          type="submit" disabled={busy}
          className="rounded-lg bg-brand px-3 py-2 text-sm font-medium text-black disabled:opacity-50"
        >
          Kirim naskah
        </button>
      </form>

      {note ? <p data-paperclinis-note className="text-xs text-amber-300">{note}</p> : null}

      <ul data-paperclinis-list className="space-y-2">
        {sorted.length === 0 ? <li className="text-xs text-white/50">Belum ada naskah Anda di sini.</li> : null}
        {sorted.map((m) => (
          <li key={m.manuscriptId} data-manuscript={m.manuscriptId} className="rounded-xl border border-white/10 bg-white/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{m.title}</span>
              <span data-manuscript-state className="rounded-full border border-white/20 px-2 py-0.5 text-xs">{STATE_LABEL[m.state]}</span>
            </div>
            <div className="mt-1 text-xs text-white/50">
              {m.licenseType} · {m.distributionRightsAuthorized ? 'hak distribusi dinyatakan' : 'hak distribusi belum dinyatakan'} · {m.reviews.length} telaah
            </div>

            {m.reviews.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {m.reviews.map((r) => (
                  <li key={r.reviewId} data-review className="rounded-lg bg-black/20 px-2 py-1 text-xs">
                    <span className="font-medium">{r.recommendation}</span>
                    <span className="text-white/50"> · {r.reviewerRole === 'medical_verifier' ? 'verifikator medis' : 'penelaah metodologi'}</span>
                    <span className="text-white/50"> · {r.strSipVerified ? 'STR/SIP terverifikasi server' : 'STR/SIP belum terverifikasi'}</span>
                    <span className="text-white/50"> · {r.coiDeclared ? 'konflik kepentingan dinyatakan' : 'tanpa pernyataan konflik'}</span>
                    {r.authoredBy === 'ai_assistant'
                      ? <span data-review-ai className="ml-1 rounded bg-amber-500/20 px-1 text-amber-200">ditulis AI, bukan telaah manusia</span>
                      : null}
                    {r.notes ? <span className="block text-white/60">{r.notes}</span> : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {canReview && m.authorUserId !== account?.id ? (
              <div className="mt-2">
                <button
                  type="button" disabled={busy}
                  onClick={() => setOpenId(openId === m.manuscriptId ? null : m.manuscriptId)}
                  className="rounded-lg border border-white/20 px-2 py-1 text-xs"
                >
                  {openId === m.manuscriptId ? 'Tutup telaah' : 'Telaah naskah ini'}
                </button>
                {openId === m.manuscriptId ? (
                  <div data-paperclinis-review-form className="mt-2 space-y-2 rounded-lg border border-white/10 p-2">
                    <span className="block">
                      <label className="block text-xs text-white/70" htmlFor={`pc-role-${m.manuscriptId}`}>Peran penelaah</label>
                      <select
                        id={`pc-role-${m.manuscriptId}`} value={reviewRole} disabled={busy}
                        onChange={(e) => setReviewRole(e.target.value as ReviewRow['reviewerRole'])}
                        className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-2 text-sm"
                      >
                        <option value="medical_verifier">Verifikator medis</option>
                        <option value="methodological_reviewer">Penelaah metodologi</option>
                      </select>
                    </span>
                    <span className="block">
                      <label className="block text-xs text-white/70" htmlFor={`pc-rec-${m.manuscriptId}`}>Rekomendasi</label>
                      <select
                        id={`pc-rec-${m.manuscriptId}`} value={recommendation} disabled={busy}
                        onChange={(e) => setRecommendation(e.target.value as ReviewRow['recommendation'])}
                        className="w-full rounded-lg border border-white/15 bg-black/30 px-2 py-2 text-sm"
                      >
                        {RECOMMENDATIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </span>
                    <label className="flex items-center gap-2 text-xs text-white/70" htmlFor={`pc-coi-${m.manuscriptId}`}>
                      <input
                        id={`pc-coi-${m.manuscriptId}`} type="checkbox" checked={coi} disabled={busy}
                        onChange={(e) => setCoi(e.target.checked)}
                      />
                      Saya menyatakan konflik kepentingan
                    </label>
                    <span className="block">
                      <label className="block text-xs text-white/70" htmlFor={`pc-notes-${m.manuscriptId}`}>Catatan telaah</label>
                      <textarea
                        id={`pc-notes-${m.manuscriptId}`} value={reviewNotes} rows={3} disabled={busy}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm"
                      />
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button" disabled={busy} onClick={() => void sendReview(m.manuscriptId)}
                        className="rounded-lg bg-brand px-3 py-2 text-xs font-medium text-black disabled:opacity-50"
                      >
                        Simpan telaah
                      </button>
                      <button type="button" disabled={busy} onClick={() => void decide(m.manuscriptId, 'REVISION')} className="rounded-lg border border-white/20 px-3 py-2 text-xs">Minta revisi</button>
                      <button type="button" disabled={busy} onClick={() => void decide(m.manuscriptId, 'PUBLISHED')} className="rounded-lg border border-white/20 px-3 py-2 text-xs">Terbitkan</button>
                      <button type="button" disabled={busy} onClick={() => void decide(m.manuscriptId, 'REJECTED')} className="rounded-lg border border-white/20 px-3 py-2 text-xs">Tolak</button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
