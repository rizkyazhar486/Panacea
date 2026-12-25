import { useState } from 'react'
import { useStore, uid } from '../../lib/store'
import { Card, SectionTitle, Button, Badge } from '../../components/ui'
import { IconBook, IconSparkle, IconCheck, IconScissors } from '../../components/icons'
import { generateEducation } from '../../lib/ai'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

export function PatientEducation() {
  const { state, account, activePatient, saveEducation, sendEmail } = useStore()
  const pid = account?.patientId ?? activePatient.id
  const patient = state.patients.find((p) => p.id === pid) ?? activePatient
  const record = state.records[pid]
  const sheet = state.education[pid]
  const [busy, setBusy] = useState(false)
  const [genErr, setGenErr] = useState('')
  // Hanya rekam bertanda tangan server yang boleh tampil sebagai diagnosis. Selain itu judulnya sekadar topik edukasi.
  const signed = Boolean(record?.signedById && record.signedAt)
  const signedTitles = signed ? [record?.primaryDiagnosis?.title, ...(record?.problems ?? []).map((p) => p.title)] : []
  const diagnosis = record?.problems[0]?.title ?? patient.chronicConditions[0] ?? 'Health condition'

  async function gen() {
    setBusy(true)
    setGenErr('')
    try {
      const vitals = state.vitals[pid] ?? []
      const s = await generateEducation(
        state.settings,
        { patient, latestVitals: vitals[vitals.length - 1], supportive: state.supportive[pid] ?? [] },
        diagnosis,
      )
      saveEducation(pid, s)
      sendEmail({
        id: uid(),
        to: account?.email ?? '',
        subject: `Health education: ${diagnosis}`,
        body: `An education summary and self-care guidance for ${diagnosis} has been saved in your in-app outbox (no external email was sent).`,
        at: new Date().toISOString(),
      })
    } catch {
      setGenErr('AI education generation is unavailable right now. No generic template was saved — ask your clinician for diagnosis-specific guidance.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        {/* TOMBOL TIDAK LAGI DIPAKSA SEBARIS DENGAN JUDUL.
            Pada 390 px, dua tombol di sebelah kanan menyisakan sekitar 150 px
            untuk judulnya: "My Health Education" pecah menjadi tiga baris dan
            subjudulnya menjadi kolom setipis satu kata. Judul mendapat seluruh
            lebar; tombolnya turun ke barisnya sendiri. */}
        <SectionTitle
          icon={<IconBook size={20} />}
          title="My Health Education"
          subtitle="A brief look at signs and symptoms, the diagnosis, and how to look after your health"
        />
        <BatasKlaimKesehatan permukaan="care.patient-education" />
        <div className="mt-3 flex flex-wrap gap-2">
          {sheet && <Button variant="outline" onClick={() => window.print()}><IconBook size={14} /> Download PDF</Button>}
          <Button onClick={gen} disabled={busy}>
            <IconSparkle size={16} /> {busy ? 'Preparing…' : sheet ? 'Update' : 'Prepare education'}
          </Button>
        </div>
        {genErr && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">{genErr}</p>}
        {!sheet ? (
          <p className="mt-3 text-sm text-neutral-500">
            Press <b>Prepare education</b> to show an explanation of <b>{diagnosis}</b> and how to look after your health.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-br from-[#00BF63] to-[#0b7a4b] p-6 text-white">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">{signedTitles.includes(sheet.diagnosis) ? 'Diagnosis' : 'Topic, not a confirmed diagnosis'}</div>
              <h3 className="mt-1 text-2xl font-extrabold">{sheet.diagnosis}</h3>
              <p className="mt-2 text-sm leading-relaxed text-white/95">{sheet.ringkas}</p>
            </div>
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">How to look after your health</div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sheet.caraMenjaga.map((c, i) => (
                  <div key={i} className="rounded-2xl border border-neutral-100 p-4">
                    <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 font-extrabold text-brand-dark">{i + 1}</div>
                    <p className="mt-2 text-sm font-medium">{c}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl border-2 border-accent/20 bg-red-50/40 p-4">
              <div className="mb-2 text-sm font-bold text-accent">Warning signs — seek help immediately</div>
              <div className="flex flex-wrap gap-2">
                {sheet.tandaBahaya.map((c, i) => (
                  <span key={i} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-accent/20">{c}</span>
                ))}
              </div>
            </div>
            <details className="rounded-2xl border border-neutral-100 p-4">
              <summary className="cursor-pointer text-sm font-bold text-neutral-700">In-depth explanation</summary>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">{sheet.mendalam}</p>
            </details>
          </div>
        )}
      </Card>

      {/* Surgery education + informed consent */}
      {!signed && Boolean(record?.menungguTandaTangan?.length || record?.surgery?.recommended) && (
        <Card>
          <p role="status" className="text-sm text-neutral-600">
            <b>Your doctor is still working on your note.</b> The assessment and plan appear here once your doctor has signed them.
          </p>
        </Card>
      )}
      {signed && record?.surgery?.recommended && <SurgeryEducation pid={pid} />}
    </div>
  )
}

function SurgeryEducation({ pid }: { pid: string }) {
  const { state, saveRecord, account, sendEmail } = useStore()
  const record = state.records[pid]!
  const s = record.surgery!

  function agree(stage: string) {
    const consent = s.consent.map((c) => (c.stage === stage ? { ...c, agreed: true, at: new Date().toISOString() } : c))
    // updatedAt sengaja tidak diubah: persetujuan bukan perubahan klinis dan tidak boleh membatalkan tanda tangan dokter.
    saveRecord({ ...record, surgery: { ...s, consent } })
    sendEmail({
      id: uid(),
      to: account?.email ?? '',
      subject: `Procedure consent: ${stage}`,
      body: `You have consented to the "${stage}" stage for the ${s.procedure} procedure. An administrator will help with scheduling.`,
      at: new Date().toISOString(),
    })
  }

  return (
    <Card className="border-2 border-brand/20">
      <SectionTitle icon={<IconScissors size={18} />} title={`Surgery Education — ${s.procedure}`} subtitle={`Indication: ${s.indication}`} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Phase title="Before surgery" text={s.pre} />
        <Phase title="During surgery" text={s.intra} />
        <Phase title="After surgery" text={s.post} />
      </div>
      <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        <b>Safety & risks:</b> {s.risks}
      </div>

      <div className="mt-4">
        <div className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">Procedure consent — stage by stage</div>
        <div className="space-y-2">
          {s.consent.map((c) => (
            <div key={c.stage} className="flex items-center justify-between rounded-xl border border-neutral-100 px-3 py-2">
              <span className="text-sm font-medium">{c.stage}</span>
              {c.agreed ? (
                <Badge tone="brand"><IconCheck size={12} /> Consented</Badge>
              ) : account?.role !== 'pasien' ? (
                <Badge tone="neutral">Waiting for the patient</Badge>
              ) : (
                <Button variant="outline" onClick={() => agree(c.stage)}>Consent</Button>
              )}
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

function Phase({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-xl border border-neutral-100 p-3">
      <Badge tone="brand">{title}</Badge>
      <p className="mt-1.5 text-sm text-neutral-600">{text}</p>
    </div>
  )
}
