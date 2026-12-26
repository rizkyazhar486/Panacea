import { useState, type ReactNode } from 'react'
import { COMMUNICATION_CHANNELS, MAX_NOTE } from '../../domains/lab-results'

// Isian per hasil lab. Setiap baris memegang isiannya sendiri: catatan untuk satu pasien tidak pernah tampil di baris pasien lain,
// dan cara menghubungi pasien tidak diandaikan.
const KOTAK = 'pmd-surface-grouped mt-1.5 block min-h-[44px] w-full px-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40'
const CHANNEL_LABEL: Record<string, string> = { 'in-person': 'In person', phone: 'Phone', 'portal-message': 'Portal message', letter: 'Letter' }

function Bingkai({ children }: { children: ReactNode }) {
  return <div className="mt-4 space-y-3 pt-4" style={{ borderTop: '1px solid var(--separator)' }}>{children}</div>
}
function Catatan({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>{label}<input value={value} maxLength={MAX_NOTE} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={KOTAK} /></label>
}
function Tombol({ disabled, onClick, children }: { disabled: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" data-pmd-native="true" disabled={disabled} onClick={onClick} className="pmd-btn-primary inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-full px-5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 lg:w-auto">{children}</button>
}

export function CommunicationForm({ disabled, label, onSubmit }: { disabled: boolean; label: string; onSubmit: (c: { channel: string; note: string }) => void }) {
  const [channel, setChannel] = useState('')
  const [note, setNote] = useState('')
  return (
    <Bingkai>
      <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
        <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>How the patient was told
          <select value={channel} onChange={(e) => setChannel(e.target.value)} className={KOTAK}><option value="">Choose</option>{COMMUNICATION_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}</select>
        </label>
        <Catatan label="What was communicated" value={note} onChange={setNote} />
      </div>
      <Tombol disabled={disabled || !channel || !note.trim()} onClick={() => onSubmit({ channel, note })}>{label}</Tombol>
    </Bingkai>
  )
}

/** Diisi saat tindakan dilakukan, di status mana pun; sekali tersimpan tidak bisa diubah. */
export function CriticalActionForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (action: string) => void }) {
  const [action, setAction] = useState('')
  return (
    <Bingkai>
      <Catatan label="What was done about this critical result" value={action} onChange={setAction} />
      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Record it as soon as it is done, because it is saved with the current time and cannot be edited.</p>
      <Tombol disabled={disabled || !action.trim()} onClick={() => onSubmit(action)}>Record action</Tombol>
    </Bingkai>
  )
}

/** Tanda kritis tidak bisa dihapus, jadi alasannya wajib dan akibatnya disebut sebelum disimpan. */
export function FlagCriticalForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (basis: string) => void }) {
  const [buka, setBuka] = useState(false)
  const [basis, setBasis] = useState('')
  if (!buka) return <button type="button" data-pmd-native="true" disabled={disabled} onClick={() => setBuka(true)} className="pmd-btn-secondary mt-3 inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold disabled:opacity-45">Flag as critical</button>
  return (
    <Bingkai>
      <Catatan label="Why this result is critical" value={basis} onChange={setBasis} />
      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>This flag cannot be removed; a clinician closes it by recording what was done.</p>
      <Tombol disabled={disabled || !basis.trim()} onClick={() => onSubmit(basis)}>Save critical flag</Tombol>
      <button type="button" data-pmd-native="true" onClick={() => { setBuka(false); setBasis('') }} className="pmd-btn-secondary inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-4 text-xs font-semibold">Cancel</button>
    </Bingkai>
  )
}
