import { useState, type ReactNode } from 'react'
import {
  CARE_TYPES, CLAIM_DOCUMENTS, REFERRAL_DOCUMENTS, checkNote, consultMessage, dischargeFields, drugNames, emptyNote, fieldsToText, handoverMessage, practiceNote, referralLetter, soapFields,
  type CareType, type CaseNote, type Finding, type NoteKey, type OutputField, type StepId,
} from '../engine/caseNote'
import './hospitalDesk.css'

type Field = { key: NoteKey; label: string; hint?: string; rows?: number; type?: 'date'; numeric?: boolean; only?: readonly CareType[] }
const WARD: readonly CareType[] = ['inap', 'bedah', 'ponek', 'intensif']

const STEPS: readonly { id: StepId; label: string; fields: readonly Field[] }[] = [
  { id: 'datang', label: 'Datang', fields: [
    { key: 'pasien', label: 'Inisial pasien', hint: 'Ny. X' }, { key: 'usia', label: 'Usia (tahun)', numeric: true }, { key: 'kamar', label: 'Kamar / bed' },
    { key: 'keluhan', label: 'Keluhan', hint: 'Sesak sejak 2 hari, demam', rows: 2 }, { key: 'riwayat', label: 'Riwayat penyakit', rows: 2 }, { key: 'alergi', label: 'Alergi', hint: 'Tulis "tidak ada" bila sudah ditanya' },
  ] },
  { id: 'periksa', label: 'Periksa', fields: [
    { key: 'tensi', label: 'Tekanan darah', hint: '120/80' }, { key: 'nadi', label: 'Nadi', numeric: true }, { key: 'napas', label: 'Napas', numeric: true }, { key: 'suhu', label: 'Suhu', numeric: true }, { key: 'spo2', label: 'SpO2', numeric: true },
    { key: 'fisik', label: 'Pemeriksaan fisik', rows: 2 }, { key: 'lab', label: 'Hasil lab', rows: 2 }, { key: 'radiologi', label: 'Radiologi / EKG', rows: 2 },
    { key: 'diagnosis', label: 'Diagnosis utama' }, { key: 'sekunder', label: 'Diagnosis lain', hint: 'Satu baris satu diagnosis', rows: 2 }, { key: 'rencana', label: 'Rencana', hint: 'Satu baris satu rencana', rows: 3 },
    { key: 'dpjp', label: 'Dokter yang dikonsul' }, { key: 'pengirim', label: 'Nama Anda' }, { key: 'rumahSakit', label: 'Rumah sakit' },
  ] },
  { id: 'obat', label: 'Obat', fields: [
    { key: 'obat', label: 'Obat sekarang', hint: 'Satu baris satu obat, nama persis di kardeks', rows: 5 }, { key: 'tindakan', label: 'Tindakan', hint: 'Satu baris satu tindakan', rows: 2 },
    { key: 'jamVentilator', label: 'Lama ventilator (jam)', numeric: true, only: ['intensif', 'inap', 'bedah'] },
  ] },
  { id: 'pulang', label: 'Pulang', fields: [
    { key: 'tanggalMasuk', label: 'Tanggal masuk', type: 'date' }, { key: 'tanggalKeluar', label: 'Tanggal keluar', type: 'date' },
    { key: 'perjalanan', label: 'Perjalanan selama dirawat', rows: 3, only: WARD }, { key: 'keadaanPulang', label: 'Keadaan pulang', hint: 'Membaik' }, { key: 'kontrol', label: 'Kontrol kembali' },
    { key: 'obatPulang', label: 'Obat pulang', hint: 'Satu baris satu obat', rows: 3 }, { key: 'edukasi', label: 'Pesan untuk pasien', rows: 2 },
  ] },
  { id: 'rujuk', label: 'Rujuk', fields: [{ key: 'tujuanRujuk', label: 'RS tujuan' }, { key: 'alasanRujuk', label: 'Alasan dirujuk', rows: 2 }] },
  { id: 'klaim', label: 'Klaim', fields: [
    { key: 'kodeDiagnosis', label: 'Kode ICD-10', hint: 'Urutan sama dengan diagnosis', rows: 3 }, { key: 'kodeTindakan', label: 'Kode ICD-9-CM', hint: 'Urutan sama dengan tindakan', rows: 2 },
  ] },
]
const SEXES = ['Perempuan', 'Laki-laki']
const LEVEL: Record<Finding['level'], string> = { bahaya: 'Bahaya', cek: 'Cek lagi', kurang: 'Belum ada' }

function CopyButton({ text, label = 'Salin' }: { text: string; label?: string }) {
  const [state, setState] = useState<'siap' | 'tersalin' | 'gagal'>('siap')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('tersalin') } catch { setState('gagal') }
    setTimeout(() => setState('siap'), 1800)
  }
  const words = { siap: label, tersalin: 'Tersalin', gagal: 'Gagal, pilih teksnya' }
  return <button type="button" data-pmd-native="true" className="hd-button hd-primary" disabled={!text} onClick={() => void copy()} aria-live="polite">{words[state]}</button>
}

function TextOutput({ title, text }: { title: string; text: string }) {
  return (
    <section className="hd-card" aria-label={title}>
      <header className="hd-row"><h2>{title}</h2><CopyButton text={text} /></header>
      <pre className="hd-text" tabIndex={0}>{text || 'Isi datanya dulu.'}</pre>
    </section>
  )
}

function FieldOutput({ title, note, fields }: { title: string; note: string; fields: readonly OutputField[] }) {
  return (
    <section className="hd-card" aria-label={title}>
      <header className="hd-row"><h2>{title}</h2><CopyButton text={fieldsToText(fields)} label="Salin semua" /></header>
      <p className="hd-note">{note}</p>
      <ul className="hd-list">
        {fields.map((f) => (
          <li key={f.label}><div className="hd-row">
            <div><b>{f.label}</b><span className={f.text ? 'hd-value' : 'hd-note'}>{f.text || 'kosong'}</span></div>
            {f.text && <CopyButton text={f.text} />}
          </div></li>
        ))}
      </ul>
    </section>
  )
}

function Checklist({ title, note, items, done, onToggle }: { title: string; note?: string; items: readonly string[]; done: ReadonlySet<string>; onToggle: (item: string) => void }) {
  const count = items.filter((i) => done.has(i)).length
  return (
    <section className="hd-card" aria-label={title}>
      <header className="hd-row"><h2>{title}</h2><b>{count} dari {items.length}</b></header>
      {note && <p className="hd-note">{note}</p>}
      {items.map((item) => <label key={item} className="hd-tick"><input type="checkbox" checked={done.has(item)} onChange={() => onToggle(item)} /><span>{item}</span></label>)}
    </section>
  )
}

function Findings({ items, onOpen }: { items: readonly Finding[]; onOpen: (step: StepId) => void }) {
  return (
    <section className="hd-card" aria-label="Pemeriksaan">
      <h2>{items.length ? `${items.length} hal perlu dilihat` : 'Tidak ada yang janggal'}</h2>
      <p className="hd-note">Hanya mengecek kelengkapan dan kecocokan. Keputusan tetap di tangan dokter.</p>
      <ul className="hd-list">
        {items.map((f) => <li key={f.text}><button type="button" data-pmd-native="true" className="hd-finding" data-level={f.level} onClick={() => onOpen(f.step)}><b>{LEVEL[f.level]}</b><span>{f.text}</span></button></li>)}
      </ul>
    </section>
  )
}

/** Satu pasien, diketik sekali: pesan konsul, SOAP, operan, resume, rujukan, dan cek klaim disusun dari catatan yang sama. */
export function HospitalDesk() {
  const [note, setNote] = useState<CaseNote>(() => emptyNote())
  const [step, setStep] = useState<StepId>('datang')
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const set = (patch: Partial<CaseNote>) => setNote((old) => ({ ...old, ...patch }))
  const replace = (next: CaseNote) => { setNote(next); setDone(new Set()); setStep('datang') }
  const toggle = (item: string) => setDone((old) => { const next = new Set(old); if (!next.delete(item)) next.add(item); return next })

  const findings = checkNote(note)
  const danger = findings.filter((f) => f.level === 'bahaya')
  const current = STEPS.find((s) => s.id === step)!
  const hour = new Date().getHours()

  const outputs: Record<StepId, () => ReactNode> = {
    datang: () => <TextOutput title="Operan jaga (SBAR)" text={handoverMessage(note)} />,
    periksa: () => <><TextOutput title="Pesan konsul" text={note.keluhan || note.diagnosis ? consultMessage(note, hour) : ''} /><FieldOutput title="SOAP untuk SIMRS" note="Salin per kolom. Urutannya sama dengan kolom di SIMRS Khanza." fields={soapFields(note)} /></>,
    obat: () => <DrugNames note={note} />,
    pulang: () => <FieldOutput title="Resume pulang" note="Nama kolom sama dengan layar Resume Pasien Ranap di SIMRS Khanza." fields={dischargeFields(note)} />,
    rujuk: () => <><TextOutput title="Surat rujukan" text={note.tujuanRujuk || note.alasanRujuk ? referralLetter(note) : ''} /><Checklist title="Berkas rujukan" items={REFERRAL_DOCUMENTS} done={done} onToggle={toggle} /></>,
    klaim: () => <><Findings items={findings} onOpen={setStep} /><Checklist title={`Berkas klaim ${CARE_TYPES[note.jenis]}`} note="Daftar awal, bukan daftar resmi BPJS. Sesuaikan dengan aturan rumah sakit." items={CLAIM_DOCUMENTS[note.jenis]} done={done} onToggle={toggle} /></>,
  }

  return (
    <div className="hd" data-testid="hospital-desk" data-pmd-unclamped="true" data-pmd-liquid="off">
      <header>
        <h1>Ketik sekali, semua berkas jadi</h1>
        <p>Dari pasien datang sampai pulang. Salin hasilnya ke SIMRS atau WhatsApp.</p>
        <p className="hd-privacy"><b>Pakai inisial.</b> Catatan ini tidak disimpan dan tidak dikirim ke mana pun. Hilang saat halaman ditutup.</p>
        <div className="hd-actions">
          <button type="button" data-pmd-native="true" className="hd-button" onClick={() => replace(practiceNote())}>Coba contoh latihan</button>
          <button type="button" data-pmd-native="true" className="hd-button" onClick={() => replace(emptyNote(note.jenis))}>Kosongkan</button>
        </div>
      </header>

      <label className="hd-field"><span>Jenis pelayanan</span>
        <select value={note.jenis} onChange={(e) => { set({ jenis: e.target.value as CareType }); setDone(new Set()) }}>{Object.entries(CARE_TYPES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      </label>

      <nav className="hd-steps" aria-label="Langkah">
        {STEPS.map((s, i) => {
          const count = findings.filter((f) => f.step === s.id).length
          return <button key={s.id} type="button" data-pmd-native="true" aria-current={s.id === step ? 'step' : undefined} onClick={() => setStep(s.id)}>{i + 1}. {s.label}{count > 0 && <small aria-label={`${count} hal perlu dilihat`}>{count}</small>}</button>
        })}
      </nav>

      {danger.map((f) => <div key={f.text} role="alert" className="hd-danger">{f.text}</div>)}

      <div className="hd-columns">
        <form className="hd-card hd-form" aria-label={current.label} onSubmit={(e) => e.preventDefault()}>
          {current.fields.filter((f) => !f.only || f.only.includes(note.jenis)).map((f) => (
            <label key={f.key} className="hd-field" data-wide={f.rows ? '' : undefined}><span>{f.label}</span>
              {f.rows
                ? <textarea rows={f.rows} value={note[f.key]} placeholder={f.hint} autoComplete="off" onChange={(e) => set({ [f.key]: e.target.value })} />
                : <input type={f.type ?? 'text'} inputMode={f.numeric ? 'decimal' : undefined} value={note[f.key]} placeholder={f.hint} autoComplete="off" onChange={(e) => set({ [f.key]: e.target.value })} />}
            </label>
          ))}
          {step === 'datang' && (
            <fieldset className="hd-sex"><legend>Jenis kelamin</legend>{SEXES.map((s) => <button key={s} type="button" data-pmd-native="true" className="hd-button" aria-pressed={note.kelamin === s} onClick={() => set({ kelamin: s })}>{s}</button>)}</fieldset>
          )}
        </form>
        <div className="hd-output">{outputs[step]()}</div>
      </div>
    </div>
  )
}

function DrugNames({ note }: { note: CaseNote }) {
  const drugs = drugNames(note)
  return (
    <section className="hd-card" aria-label="Nama obat di SIMRS">
      <h2>Nama obat di SIMRS</h2>
      <p className="hd-note">Cocokkan lagi dengan farmasi sebelum memesan.</p>
      {drugs.length === 0 && <p>Tulis obatnya dulu.</p>}
      <ul className="hd-list">
        {drugs.map((d, i) => (
          <li key={`${i}-${d.line}`}><div className="hd-row">
            <div><span className="hd-note">{d.line}</span><b>{d.simrs || 'Belum ada di kamus, tanya farmasi'}</b>
              {(d.highAlert || d.lasa) && <span className="hd-warn">{[d.highAlert && 'Obat risiko tinggi', d.lasa && 'Namanya mirip obat lain'].filter(Boolean).join('. ')}</span>}
            </div>
            {d.simrs && <CopyButton text={d.simrs} />}
          </div></li>
        ))}
      </ul>
    </section>
  )
}
