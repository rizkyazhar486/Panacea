import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
// Kunjungan AI-EMR: tutup kunjungan bertanda tangan server, mulai draf baru, dan
// lihat kunjungan tertutup. Hanya rekam bertanda tangan server yang dapat ditutup;
// draf baru membawa daftar masalah saja (bukan diagnosis, rencana atau tanda tangan).
import { useEffect, useState } from 'react'
import { api, backendEnabled, GalatApi } from '../../lib/api'
import { buildCloseBody, EMPTY_CLOSE_FORM, SafetyDutiesPanel, SafetyField, SafetySelect, safetyErrorText, useSafetyDuties } from '../../domains/clinical-safety'
import { useStore } from '../../lib/store'
import type { EMRRecord } from '../../lib/types'
import { SinceLastVisitPanel } from './SinceLastVisitPanel'

type Tertutup = EMRRecord & { encounterId: string; closedAt: string; closedBy?: string }

export function bolehTutupKunjungan(r: Pick<EMRRecord, 'signedAt' | 'signedById'>, dirty: boolean, klinisi: boolean) {
  return klinisi && !dirty && Boolean(r.signedAt && r.signedById)
}

export function KunjunganEmr({ record, dirty, klinisi }: { record: EMRRecord; dirty: boolean; klinisi: boolean }) {
  const { state, account, terapkanRekamServer } = useStore()
  const [daftar, setDaftar] = useState<Tertutup[] | null>(null)
  const [status, setStatus] = useState<'idle' | 'busy' | 'error'>('idle')
  const [galat, setGalat] = useState('')
  const pid = record.patientId
  const aman = useSafetyDuties(pid, backendEnabled && klinisi)
  const [isian, setIsian] = useState(EMPTY_CLOSE_FORM)
  useEffect(() => { setIsian(EMPTY_CLOSE_FORM) }, [pid])

  useEffect(() => {
    if (!backendEnabled) return
    let aktif = true
    api.encounters(pid).then((r) => { if (aktif) setDaftar(r.encounters) }).catch(() => { if (aktif) setDaftar(null) })
    return () => { aktif = false }
  }, [pid, record.id])

  if (!backendEnabled) return <p className="text-xs text-neutral-500">Encounters need the server; this record stays a single draft offline.</p>
  // Daftar yang gagal dimuat tidak dianggap kosong: penutupan menunggu daftar yang terbaca.
  const kewajiban = aman.load.state === 'ready' ? aman.load.duties : null
  const penutupan = buildCloseBody(kewajiban ?? [], isian)
  const siapRekam = bolehTutupKunjungan(record, dirty, klinisi)
  const boleh = siapRekam && kewajiban !== null && penutupan.missing.length === 0
  const isiTutup = (k: keyof typeof EMPTY_CLOSE_FORM) => (v: string) => setIsian((x) => ({ ...x, [k]: v }))

  async function tutup() {
    setStatus('busy'); setGalat('')
    try {
      const r = await api.closeEncounter(pid, penutupan.body)
      terapkanRekamServer(r.record)
      setStatus('idle'); setIsian(EMPTY_CLOSE_FORM)
    } catch (e) {
      setStatus('error'); setGalat(e instanceof GalatApi ? safetyErrorText(e.message) : 'Could not reach the server. The encounter was not confirmed closed.')
    }
    await aman.reload()
  }

  return (
    <div className="mt-3 border-t border-neutral-200 pt-3" data-kunjungan-emr>
      <BatasKlaimKesehatan permukaan="care.kunjungan-emr" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Encounters{daftar ? ` · ${daftar.length} closed` : ''}</p>
        {klinisi && (
          <button type="button" onClick={tutup} disabled={!boleh || status === 'busy'}
            className="rounded-lg border border-brand px-3 py-1.5 text-xs font-bold text-brand-dark disabled:opacity-40">
            {status === 'busy' ? 'Closing…' : 'Close encounter & start new'}
          </button>
        )}
      </div>
      {klinisi && <SafetyDutiesPanel key={pid} patientId={pid} userId={account?.id} load={aman.load} reload={aman.reload} />}
      {klinisi && siapRekam && kewajiban !== null && kewajiban.length > 0 && (
        <fieldset className="mt-3 space-y-2 rounded-xl border border-neutral-200 p-3">
          <legend className="px-1 text-xs font-bold">Closing with open items</legend>
          <p className="text-xs text-neutral-500">Closing does not resolve them. They stay on this patient’s record.</p>
          {kewajiban.some((d) => d.blocking) && <>
            <SafetyField label="Why close before the urgent items are resolved" value={isian.rationale} onChange={isiTutup('rationale')} />
            <SafetyField label="What supports this decision" value={isian.evidence} onChange={isiTutup('evidence')} />
            <SafetyField label="How the patient is kept safe meanwhile" value={isian.alternativePlan} onChange={isiTutup('alternativePlan')} />
            <p className="text-xs text-neutral-500">Another clinician is asked to review this decision.</p>
          </>}
          {kewajiban.some((d) => !d.blocking) && <>
            <SafetyField label="Follow-up plan for the other items" value={isian.followUp} onChange={isiTutup('followUp')} />
            <SafetySelect label="Who follows up" value={isian.responsibleId} onChange={isiTutup('responsibleId')}>
              <option value="">Choose</option>
              {aman.load.state === 'ready' && aman.load.clinicians.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SafetySelect>
          </>}
        </fieldset>
      )}
      {klinisi && !siapRekam && <p className="mt-1 text-xs text-neutral-500">Sign and save this record on the server before closing it.</p>}
      {status === 'error' && <p role="alert" className="mt-1 text-xs text-red-600">{galat}</p>}
      {record.previousEncounterId && <p className="mt-1 text-xs text-neutral-500">New encounter — problem list carried from the previous visit; diagnosis and plan start empty.</p>}
      {daftar && daftar.length > 0 && <SinceLastVisitPanel encounters={daftar} current={record} vitals={state.vitals[pid] ?? []} />}
      {daftar && daftar.length > 0 && (
        <ol className="mt-2 space-y-1">
          {daftar.slice().reverse().map((k) => (
            <li key={k.encounterId}>
              <details className="rounded-lg bg-neutral-50 px-3 py-2 text-xs">
                <summary className="cursor-pointer">
                  {new Date(k.closedAt).toLocaleDateString('en-US')} · {k.primaryDiagnosis ? `${k.primaryDiagnosis.code} ${k.primaryDiagnosis.title}` : 'no primary diagnosis'} · signed by {k.signedBy ?? '—'}
                </summary>
                <p className="mt-1">Chief complaint: {k.anamnesis?.keluhanUtama || '—'}</p>
                <p>Problems: {k.problems?.map((p) => p.title).join('; ') || '—'}</p>
                <p>Verified plan: {k.plan?.filter((p) => p.status === 'diverifikasi').map((p) => p.text).join('; ') || '—'}</p>
                <p className="text-neutral-500">Closed by {k.closedBy ?? '—'} · read-only</p>
              </details>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
