import { useMemo, useState } from 'react'
import {
  buildLongitudinalCareBrief,
  formatCareBriefPlainText,
  type BriefAudience,
  type BriefLocale,
} from '../../domains/clinical/engine/longitudinalCareBriefEngine'

interface EmrRecordLike {
  id?: string
  updatedAt?: string
  signedBy?: string | null
  signedAt?: string | null
  anamnesis?: { keluhanUtama?: string; catatan?: string }
  problems?: ReadonlyArray<{ title?: string; icd10?: string; assessment?: string }>
  plan?: ReadonlyArray<{ category?: string; text?: string }>
}

interface VitalLike {
  label?: string
  value?: string | number
  unit?: string
  at?: string
}

export function LongitudinalCareBriefPanel({
  record,
  vitals,
  patientName,
  clinicianName,
}: {
  record: EmrRecordLike
  vitals: readonly VitalLike[]
  patientName: string
  clinicianName: string
}) {
  const [audience, setAudience] = useState<BriefAudience>('clinician')
  const [locale, setLocale] = useState<BriefLocale>('id')
  const [familyAuthorized, setFamilyAuthorized] = useState(false)
  const [copied, setCopied] = useState(false)

  const brief = useMemo(
    () =>
      buildLongitudinalCareBrief(
        {
          patientLabel: patientName || 'Patient',
          recordId: record.id || 'draft-encounter',
          updatedAt: record.updatedAt || new Date().toISOString(),
          clinicianName: clinicianName || 'Attending Clinician',
          signedBy: record.signedBy,
          signedAt: record.signedAt,
          chiefComplaint: record.anamnesis?.keluhanUtama,
          clinicianInternalNotes: record.anamnesis?.catatan,
          problems: record.problems ?? [],
          plans: record.plan ?? [],
          vitals,
          familySharingAuthorized: familyAuthorized,
        },
        audience,
        locale,
      ),
    [record, vitals, patientName, clinicianName, audience, locale, familyAuthorized],
  )

  const handleCopy = () => {
    if (!brief.familyExportPermitted) return
    void navigator.clipboard?.writeText(formatCareBriefPlainText(brief)).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section
      data-emr-care-brief="v1"
      data-brief-audience={audience}
      className="dark mt-3 rounded-3xl border border-white/10 bg-slate-950 p-4 text-white sm:p-5"
      aria-label="Longitudinal Clinical and Family Care Brief"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
            AI-EMR · Longitudinal Care &amp; Family Brief
          </div>
          <h3 className="mt-1 text-base font-extrabold text-white">
            {locale === 'id' ? 'Ringkasan Perawatan Longitudinal' : 'Longitudinal Care Summary'} · {patientName}
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">
            {brief.clinicianVerifiedRecord
              ? (locale === 'id' ? 'Rekam ditandatangani dokter — sumber & tanggal tercantum.' : 'Clinician-signed record — provenance and timestamps attached.')
              : (locale === 'id' ? 'Status: Draf belum ditandatangani (belum final).' : 'Status: Unverified working draft (not yet signed).')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={audience === 'clinician'}
            onClick={() => setAudience('clinician')}
            className={`min-h-10 rounded-xl border px-3 text-xs font-bold ${audience === 'clinician' ? 'border-cyan-400 bg-cyan-500/20 text-white' : 'border-white/15 text-slate-300'}`}
          >
            Clinician View
          </button>
          <button
            type="button"
            aria-pressed={audience === 'patient_family'}
            onClick={() => setAudience('patient_family')}
            className={`min-h-10 rounded-xl border px-3 text-xs font-bold ${audience === 'patient_family' ? 'border-emerald-400 bg-emerald-500/20 text-white' : 'border-white/15 text-slate-300'}`}
          >
            Patient / Family View
          </button>
          <button
            type="button"
            onClick={() => setLocale((l) => (l === 'id' ? 'en' : 'id'))}
            className="min-h-10 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-bold text-cyan-200"
          >
            {locale === 'id' ? 'Bahasa: ID' : 'Language: EN'}
          </button>
        </div>
      </div>

      {audience === 'patient_family' && (
        <div className="mt-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs">
          <div className="font-bold text-amber-200">
            {locale === 'id' ? 'Batas Privasi Pasien & Keluarga' : 'Patient & Family Authorization Gate'}
          </div>
          <p className="mt-1 text-slate-200">
            {locale === 'id'
              ? 'Catatan internal khusus dokter otomatis disembunyikan pada tampilan ini.'
              : 'Clinician-only internal reasoning notes are automatically omitted from this view.'}
          </p>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-white">
            <input
              type="checkbox"
              checked={familyAuthorized}
              onChange={(e) => setFamilyAuthorized(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
            <span>
              {locale === 'id'
                ? 'Pasien/wali menyetujui penyalinan ringkasan perawatan untuk keluarga.'
                : 'Patient/guardian authorized copying this summary for family care support.'}
            </span>
          </label>
        </div>
      )}

      <div className="mt-3 grid gap-3 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-7">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-xs">
            <div className="font-bold uppercase tracking-wider text-cyan-300">
              {locale === 'id' ? 'Stadium & Bukti Terdokumentasi' : 'Documented Staging & Evidence'}
            </div>
            <p className="mt-1 text-slate-200">{brief.stagingStatus}</p>
          </div>

          <div className="space-y-1.5">
            {brief.statements.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-xs text-slate-400">
                {locale === 'id' ? 'Belum ada butir diagnosis atau rencana terapi tercatat pada kunjungan ini.' : 'No diagnoses or care plan items documented in this encounter yet.'}
              </div>
            ) : (
              brief.statements.map((st, idx) => (
                <div key={idx} className="rounded-2xl border border-white/10 bg-slate-900/90 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase text-cyan-300">{st.category}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.verificationStatus === 'clinician_verified' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'}`}>
                      {st.verificationStatus === 'clinician_verified' ? 'Verified' : 'Unverified Draft'}
                    </span>
                  </div>
                  <div className="mt-1 font-semibold text-white">{st.text}</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {st.sourceDocument} · {st.recordedAt.slice(0, 10)} · {st.author} — {st.uncertaintyNote}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-5">
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs">
            <div className="font-bold uppercase tracking-wider text-rose-200">
              {locale === 'id' ? 'Tanda Bahaya & Eskalasi' : 'Warning Signs & Escalation'}
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-200">
              {brief.warningSigns.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-xs">
            <div className="font-bold uppercase tracking-wider text-emerald-300">
              {locale === 'id' ? 'Pertanyaan untuk Kunjungan Berikutnya' : 'Questions for Next Visit'}
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-200">
              {brief.visitQuestions.map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          </div>

          <button
            type="button"
            disabled={!brief.familyExportPermitted}
            onClick={handleCopy}
            className="min-h-11 w-full rounded-xl bg-emerald-500 px-4 text-xs font-black text-black transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-400"
          >
            {copied
              ? (locale === 'id' ? 'Ringkasan Disalin ✓' : 'Care Brief Copied ✓')
              : (locale === 'id' ? 'Salin Ringkasan Terverifikasi Sumber' : 'Copy Source-Traceable Brief')}
          </button>

          <p className="text-[11px] leading-relaxed text-slate-400">{brief.boundaryNotice}</p>
        </div>
      </div>
    </section>
  )
}

export default LongitudinalCareBriefPanel
