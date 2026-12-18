import type { OfflineEncounter } from '../model/types.ts'
import { encounterToRecord } from '../engine/soapToRecord.ts'
import { canonicalJson } from '../engine/canonical.ts'
import { fieldLabel, type Strings } from './strings.ts'

/** Tampilkan nilai kolom (JSON kanonik) sebagai teks yang bisa dibaca petugas. */
function readable(raw: string | undefined): string {
  if (raw === undefined) return '—'
  try {
    const v = JSON.parse(raw)
    if (typeof v === 'string') return v || '—'
    if (Array.isArray(v)) return v.map((x: any) => x?.title ?? x?.text ?? '').filter(Boolean).join(' · ') || '—'
    return raw
  } catch { return raw }
}

function localValue(e: OfflineEncounter, path: string): string {
  const r = encounterToRecord(e) as Record<string, any>
  const [head, tail] = path.split('.')
  return canonicalJson(tail ? r[head!]?.[tail] : r[head!])
}

export function ConflictView({ s, encounter, onResolve, busy }: { s: Strings; encounter: OfflineEncounter; onResolve(c: 'keep-mine' | 'take-server' | 'save-as-new'): void; busy: boolean }) {
  const c = encounter.conflict
  if (!c) return null
  const locked = c.reason === 'signed_record_locked'
  const serverFields = c.server ?? (c.serverBase ? c.serverBase.fields : null)
  const fields = c.fields.length ? c.fields : Object.keys(serverFields ?? {})
  return (
    <section className="nu-card nu-conflict" role="alert" aria-live="polite">
      <h3>{locked ? s.lockedTitle : s.conflictTitle}</h3>
      <p>{locked ? s.lockedBody : s.conflictBody}</p>
      {serverFields && (
        <div className="nu-diff">
          {fields.map((f) => (
            <div key={f} className="nu-diff__row">
              <p className="nu-label">{fieldLabel(s, f)}</p>
              <div className="nu-diff__cols">
                <div className="nu-diff__mine"><small>{s.thisDevice}</small><p>{readable(localValue(encounter, f))}</p></div>
                <div className="nu-diff__theirs"><small>{s.server}</small><p>{readable(serverFields[f])}</p></div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="nu-actions">
        {!locked && <button type="button" className="nu-btn nu-btn--primary" disabled={busy} onClick={() => onResolve('keep-mine')}>{s.keepMine}</button>}
        {c.serverBase && <button type="button" className="nu-btn nu-btn--soft" disabled={busy} onClick={() => onResolve('take-server')}>{s.takeServer}</button>}
        <button type="button" className="nu-btn nu-btn--ghost" disabled={busy} onClick={() => onResolve('save-as-new')}>{s.saveAsNew}</button>
      </div>
    </section>
  )
}
