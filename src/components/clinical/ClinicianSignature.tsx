import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api, backendEnabled, type ClinicalAttestations } from '../../lib/api'
import { useOptionalStore } from '../../lib/store'
import { GAIT_CHECKLIST, GAIT_RESULTS, GAIT_REVIEW, GAIT_TERMS, gaitStatement, type GaitBody, type GaitClipName } from '../../domains/human-review/gaitReview'

const GaitClipPlayer = lazy(() => import('../bodyhub/GaitClipPlayer'))

const BODIES: readonly [GaitBody, string][] = [['adult_male', 'Laki-laki'], ['vhf_denver_ct_adult_female', 'Perempuan']]
const CLIPS: readonly [GaitClipName, string][] = [['WALK', 'Jalan'], ['RUN', 'Lari']]
const CARD = { backgroundColor: 'var(--surface-primary)', border: '1px solid var(--separator)' }
const FIELD = 'mt-1.5 block min-h-[44px] w-full rounded-xl px-3 text-base'
const FIELD_STYLE = { backgroundColor: 'var(--surface-primary)', border: '1px solid var(--separator-strong)', color: 'var(--text-primary)' }
const SUBTLE = { color: 'var(--text-secondary)' }

const ERRORS: Record<string, string> = {
  'sign-in-required': 'Masuk dulu ke akun Anda.',
  'ai-author-forbidden': 'Hanya manusia yang boleh menandatangani.',
  'invalid-credential': 'Periksa lagi nomor izin Anda.',
  'attribution-incomplete': 'Isi nama dan peran Anda.',
  'checklist-incomplete': 'Untuk menyetujui, centang ketiga pemeriksaan.',
  'possible-patient-data': 'Jangan tulis data pasien, email, atau nomor telepon.',
}

const number = (value: number) => value.toLocaleString('id-ID')
const day = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" data-pmd-native="true" aria-pressed={active} onClick={onClick}
      className="min-h-[44px] flex-1 cursor-pointer rounded-xl px-4 text-sm font-semibold"
      style={active ? { backgroundColor: 'var(--text-primary)', color: 'var(--surface-primary)' } : { ...CARD, color: 'var(--text-primary)' }}>
      {children}
    </button>
  )
}

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm" style={{ color: 'var(--text-primary)' }}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-5 w-5 shrink-0" />
      <span>{children}</span>
    </label>
  )
}

/** Satu halaman: lihat gerakannya, baca angkanya, lalu tanda tangan. Tidak ada isian yang diisikan untuk penanda tangan. */
export function ClinicianSignature() {
  const signedIn = Boolean(useOptionalStore()?.account)
  const [body, setBody] = useState<GaitBody>('adult_male')
  const [clip, setClip] = useState<GaitClipName>('WALK')
  const [playing, setPlaying] = useState(true)
  const [log, setLog] = useState<ClinicalAttestations | null>(null)
  const [unread, setUnread] = useState(false)
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [credential, setCredential] = useState('')
  const [credentialType, setCredentialType] = useState<'STR' | 'SIP'>('STR')
  const [checked, setChecked] = useState<boolean[]>(() => GAIT_CHECKLIST.map(() => false))
  const [terms, setTerms] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    if (!backendEnabled) { setUnread(true); return }
    try { setLog(await api.clinicalAttestations(GAIT_REVIEW.featureId, GAIT_REVIEW.version)); setUnread(false) } catch { setUnread(true) }
  }, [])
  useEffect(() => { void load() }, [load])

  const identified = Boolean(name.trim() && role.trim() && credential.trim() && terms)
  const canApprove = identified && checked.every(Boolean)
  const current = log?.attestations.filter((a) => a.version === GAIT_REVIEW.version) ?? []

  const sign = async (decision: 'approve' | 'reject') => {
    setBusy(true)
    setMessage(null)
    try {
      await api.signClinicalAttestation({
        featureId: GAIT_REVIEW.featureId, version: GAIT_REVIEW.version, decision, transcript: gaitStatement(decision), termsAccepted: terms,
        reviewer: { name: name.trim(), role: role.trim() }, credential: { type: credentialType, number: credential.trim() },
        checklist: GAIT_CHECKLIST.map((item, i) => ({ item, checked: checked[i] })),
      })
      setMessage({ ok: true, text: decision === 'approve' ? 'Terima kasih. Persetujuan Anda sudah tercatat.' : 'Terima kasih. Penolakan Anda sudah tercatat.' })
      setTerms(false)
      await load()
    } catch (error) {
      const reason = Object.keys(ERRORS).find((key) => String((error as Error).message).includes(key))
      setMessage({ ok: false, text: reason ? ERRORS[reason] : 'Belum tersimpan. Coba lagi.' })
    }
    setBusy(false)
  }
  const submit = (event: FormEvent) => { event.preventDefault(); void sign('approve') }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 py-2" data-testid="clinician-signature">
      <header>
        <h1 className="m-0 text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>Apakah langkah kakinya sudah wajar?</h1>
        <p className="mt-2 text-base" style={SUBTLE}>Untuk dokter dan tenaga kesehatan. Putar gerakannya, lihat kaki yang menapak, lalu tanda tangan.</p>
      </header>

      <section aria-label="Gerakan" className="space-y-3">
        <div className="flex gap-2">{BODIES.map(([id, label]) => <Choice key={id} active={body === id} onClick={() => setBody(id)}>{label}</Choice>)}</div>
        <div className="flex gap-2">{CLIPS.map(([id, label]) => <Choice key={id} active={clip === id} onClick={() => setClip(id)}>{label}</Choice>)}</div>
        <Suspense fallback={<div className="h-72 rounded-2xl sm:h-[340px]" style={{ backgroundColor: 'var(--surface-secondary)' }} />}>
          <GaitClipPlayer body={body} clip={clip} playing={playing} />
        </Suspense>
        <Choice active={false} onClick={() => setPlaying((value) => !value)}>{playing ? 'Jeda' : 'Putar'}</Choice>
        <ul className="m-0 list-none space-y-1 p-0 text-sm" style={{ color: 'var(--text-primary)' }}>
          {GAIT_RESULTS.filter((r) => r.body === body && r.clip === clip).map((r) => (
            <li key={r.part}>Geser {r.part} saat menapak: rata-rata <b>{number(r.rmsMm)} mm</b>, terbesar <b>{number(r.maxMm)} mm</b></li>
          ))}
          <li style={SUBTLE}>Batas yang diusulkan: rata-rata {GAIT_REVIEW.rmsLimitMm} mm, terbesar {GAIT_REVIEW.maxLimitMm} mm.</li>
          {clip === 'RUN' && <li style={SUBTLE}>Lari ini mendarat di kaki depan, jadi tumit tidak menapak.</li>}
        </ul>
      </section>

      <section aria-label="Tanda tangan yang sudah ada" className="rounded-2xl p-4 text-sm" style={{ ...CARD, color: 'var(--text-primary)' }}>
        {unread ? <p className="m-0" role="alert">Daftar tanda tangan belum bisa dimuat.</p>
          : log === null ? <p className="m-0" role="status">Memuat tanda tangan…</p>
            : current.length === 0 ? <p className="m-0">Belum ada klinisi yang menandatangani versi ini.</p>
              : <ul className="m-0 list-none space-y-1 p-0">{current.map((a) => <li key={a.id}><b>{a.reviewer.name}</b> ({a.reviewer.role}) {a.decision === 'approve' ? 'menyetujui' : 'menolak'} pada {day(a.createdAt)}</li>)}</ul>}
      </section>

      {!signedIn ? (
        <p className="rounded-2xl p-4 text-base" style={{ ...CARD, color: 'var(--text-primary)' }}>Masuk ke akun Anda untuk menandatangani.</p>
      ) : (
        <form onSubmit={submit} className="space-y-5 rounded-2xl p-4 sm:p-6" style={CARD}>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1 text-base font-bold" style={{ color: 'var(--text-primary)' }}>Yang saya periksa</legend>
            {GAIT_CHECKLIST.map((item, i) => <Tick key={item} checked={checked[i]} onChange={(value) => setChecked((all) => all.map((old, n) => (n === i ? value : old)))}>{item}</Tick>)}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold" style={SUBTLE}>Nama lengkap<input value={name} maxLength={120} autoComplete="off" onChange={(event) => setName(event.target.value)} className={FIELD} style={FIELD_STYLE} /></label>
            <label className="text-sm font-semibold" style={SUBTLE}>Peran<input value={role} maxLength={120} autoComplete="off" placeholder="Contoh: dokter umum, fisioterapis" onChange={(event) => setRole(event.target.value)} className={FIELD} style={FIELD_STYLE} /></label>
            <label className="text-sm font-semibold" style={SUBTLE}>Jenis izin
              <select value={credentialType} onChange={(event) => setCredentialType(event.target.value as 'STR' | 'SIP')} className={FIELD} style={FIELD_STYLE}>
                <option value="STR">STR (surat tanda registrasi)</option>
                <option value="SIP">SIP (surat izin praktik)</option>
              </select>
            </label>
            <label className="text-sm font-semibold" style={SUBTLE}>Nomor izin<input value={credential} maxLength={64} autoComplete="off" onChange={(event) => setCredential(event.target.value)} className={FIELD} style={FIELD_STYLE} /></label>
          </div>
          <div>
            <h2 className="m-0 text-base font-bold" style={{ color: 'var(--text-primary)' }}>Syarat dan ketentuan</h2>
            <ol className="mb-2 mt-2 space-y-1 pl-5 text-sm" style={SUBTLE}>{GAIT_TERMS.map((term) => <li key={term}>{term}</li>)}</ol>
            <Tick checked={terms} onChange={setTerms}>Saya sudah membaca dan menyetujui ketentuan ini.</Tick>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !canApprove} className="pmd-btn-primary min-h-[48px] flex-1 cursor-pointer rounded-full px-5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-45">Setuju dan tanda tangan</button>
            <button type="button" data-pmd-native="true" disabled={busy || !identified} onClick={() => void sign('reject')} className="pmd-btn-secondary min-h-[48px] cursor-pointer rounded-full px-5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-45">Tolak</button>
          </div>
        </form>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className="m-0 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{message.text}</p>}
    </div>
  )
}
