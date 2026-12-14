import { useEffect, useMemo, useState } from 'react'
import { StatusSinkronKlinis } from '../../components/StatusSinkronKlinis'
import { Prosa } from '../../components/Prosa'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore, uid } from '../../lib/store'
import { Card, SectionTitle, Badge, Button } from '../../components/ui'
import { lazy, Suspense } from 'react'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'

// Papan alur otonom dimuat saat halaman dibuka saja — ia membawa tabel rentang
// rujukan dan aturan pemesanan yang tidak diperlukan sebelum rekamnya dibuka.
const AutonomousFlow = lazy(() => import('../emr/AutonomousFlow'))
const CodeMaxDoctorSdkConsole = lazy(() => import('../../components/clinical/CodeMaxDoctorSdkConsole'))
const LongitudinalCareBriefPanel = lazy(() => import('../emr/LongitudinalCareBriefPanel'))
const MedGemma2ClinicalAssistPanel = lazy(() => import('../../components/clinical/MedGemma2ClinicalAssistPanel'))
import { IconEMR, IconCheck, IconSparkle, IconShield, IconBook } from '../../components/icons'
import { BodyDiagram, type SystemFinding } from '../../components/BodyDiagram'
import { ClinicalBodyTwin } from '../../components/ClinicalBodyTwin'
import { EmrTimelineLens } from '../../components/EmrTimelineLens'
import { VisitCommandCenter } from '../../components/VisitCommandCenter'
import { GrowthChart } from '../../components/GrowthChart'
import { ageFromDob } from '../../lib/anthro'
import { generateEducation } from '../../lib/ai'
import { api, backendEnabled } from '../../lib/api'
import { searchICD, matchICD, icd11, type ICDCode } from '../../lib/icd'
import { evaluateVitals, overallStatus, STATUS_COLOR, STATUS_LABEL } from '../../lib/chronic'
import { projectEmrToBodyClinicalBridge } from '../../lib/bodyClinicalBridge'
import { clearBodyToEmrHandoff, formatBodyHandoffForEmrDraft, readBodyToEmrHandoff, subscribeBodyToEmrHandoff, type BodyTwinClinicalHandoff, clearSpatialImagingFindings, readSpatialImagingFindings, subscribeSpatialImagingFindings, type SpatialImagingClinicalFinding } from '../../domains/body-exposure/engine/bodyDigitalTwinEmrBus'
import { fetchSpatialFindingsFromServer, reviewSpatialFindingOnServer } from '../../shared/api/spatialFindingsClient'
import { buatTautanBodySliceAr, SCHEMA_KONTEKS_KLINIS_SPASIAL, simpanKonteksKlinisSpasial } from '../../lib/pencitraan/konteksKlinisSpasial'
import { bandingkanPengukuranLongitudinal, type HasilBandingLongitudinal } from '../../lib/pencitraan/ukurSpasial3d'
import { KunjunganEmr } from '../../components/KunjunganEmr'
import { FollowUpVisitComparison } from '../../components/clinical/FollowUpVisitComparison'
import { mergeFollowUpSummaryIntoNote, type FollowUpAccessContext } from '../../domains/clinical-operations/model/followUpVisitComparison'
import type { VitalTercatat } from '../../lib/emrLongitudinalBridge'
import { statusSistemFisik } from '../../lib/bodyClinicalFindings'
import { statusTinjauRekam } from '../../lib/statusTandaTangan'
import { clinicalClaimDisclosure, clinicalClaimLabel, clinicalClaimMaturity } from '../../lib/clinicalClaimMaturity'
import { TerbitkanKodeTaut } from '../../components/TautanRekamPraktik'
import { labelAsalIsian, labelAsalMasalah, labelAsalRencana } from '../../lib/asalButirEmr'
import type { Anamnesis, EMRRecord, PhysicalExam, PlanItem, StatusSistemFisik, VitalSign } from '../../lib/types'
import { supportiveDefaults } from '../../domains/clinical-operations/model/supportiveDefaults.ts'

// Send the current EMR to SATUSEHAT as a FHIR R4 Bundle (dokter/owner only).
function SatusehatButton({ patient, record, vitals }: { patient: unknown; record: EMRRecord; vitals: unknown[] }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  if (!backendEnabled) return null
  async function send() {
    setBusy(true)
    setMsg('')
    try {
      const r = await api.satusehatSubmit(patient, { ...record, vitals })
      setMsg(
        r.configured
          ? `✅ Sent to SATUSEHAT (${r.summary.resources} FHIR resources).`
          : `📋 FHIR preview ready (${r.summary.resources} resources) — enable SATUSEHAT credentials on the server to send.`,
      )
    } catch {
      setMsg('Failed to prepare the SATUSEHAT bundle.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="outline" onClick={send} disabled={busy}>
        <IconShield size={14} /> {busy ? 'Sending…' : 'Send to SATUSEHAT'}
      </Button>
      {msg && <span className="text-[11px] font-semibold text-brand-dark">{msg}</span>}
    </span>
  )
}

const BODY_SYSTEMS: { key: string; label: string; x: number; y: number; kw: string[] }[] = [
  { key: 'mata', label: 'Eyes', x: 60, y: 9, kw: ['mata', 'pupil', 'konjungtiva', 'sklera', 'visus', 'vod', 'vos'] },
  { key: 'tht', label: 'ENT', x: 38, y: 10, kw: ['telinga', 'hidung', 'tenggorok', 'faring', 'tonsil', 'mukosa', 'nasofaring'] },
  { key: 'kepala', label: 'Head', x: 50, y: 5, kw: ['kepala', 'normosefali', 'wajah', 'facies'] },
  { key: 'leher', label: 'Neck', x: 50, y: 17, kw: ['leher', 'kgb', 'trakea', 'tiroid', 'jvp'] },
  { key: 'paru', label: 'Lungs', x: 37, y: 32, kw: ['paru', 'vesikuler', 'ronki', 'rhonki', 'wheezing', 'fremitus', 'sonor'] },
  { key: 'jantung', label: 'Heart', x: 61, y: 34, kw: ['jantung', 'cardio', 'iktus', 'ictus', 's1s2', 'murmur', 'gallop'] },
  { key: 'abdomen', label: 'Abdomen', x: 50, y: 47, kw: ['abdomen', 'bising usus', 'hepatomegali', 'splenomegali', 'nyeri tekan', 'supel'] },
  { key: 'kulit', label: 'Skin', x: 28, y: 58, kw: ['kulit', 'spider nevi', 'eritema', 'pucat', 'sianosis'] },
  { key: 'ekstremitas', label: 'Extremities', x: 72, y: 82, kw: ['ekstremitas', 'akral', 'crt', 'edema'] },
]


function LabPanel({ results }: { results: import('../../lib/types').SupportiveResult[] }) {
  const labs = results.filter((r) => r.category === 'Lab')
  if (labs.length === 0) return null
  const pos: Record<string, number> = { low: 18, normal: 50, high: 80, critical: 94 }
  const col: Record<string, string> = { low: '#f59e0b', normal: '#00BF63', high: '#FF3131', critical: '#FF3131' }
  return (
    <div className="mb-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Lab Panel — value vs reference range</div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {labs.map((r) => {
          const f = r.flag ?? 'normal'
          return (
            <div key={r.id} className="rounded-xl border border-neutral-100 p-2.5">
              <div className="mb-1 flex items-baseline justify-between text-sm">
                <span className="font-semibold">{r.name}</span>
                <span className="font-bold" style={{ color: col[f] }}>{r.value} {r.unit}</span>
              </div>
              <div className="relative h-2 rounded-full bg-gradient-to-r from-amber-200 via-brand-100 to-red-200">
                <div className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded-full" style={{ left: `${pos[f]}%`, background: col[f] }} />
              </div>
              <div className="mt-1 text-[10px] text-neutral-500">Reference: {r.reference || '—'}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function buildFindings(exam: PhysicalExam): SystemFinding[] {
  const lines = (exam.perSystem ?? '').split('\n').filter(Boolean)
  return BODY_SYSTEMS.map((sys) => {
    const matched = lines.filter((l) => sys.kw.some((k) => l.toLowerCase().includes(k)))
    const note = matched.length ? matched.join(' ') : undefined
    const { status, origin } = statusSistemFisik(sys.key, note, exam)
    return { ...sys, status, ...(note ? { note } : {}), ...(origin ? { origin } : {}) }
  })
}

const ANAMNESIS_FIELDS: { key: keyof Anamnesis; label: string }[] = [
  { key: 'keluhanUtama', label: 'Chief Complaint' },
  { key: 'rps', label: 'History of Present Illness (SOCRATES)' },
  { key: 'rpd', label: 'Past Medical History' },
  { key: 'rpk', label: 'Family History' },
  { key: 'riwayatKehamilan', label: 'Pregnancy & Delivery History' },
  { key: 'riwayatPengobatan', label: 'Medication History' },
  { key: 'riwayatAlergi', label: 'Allergy History' },
  { key: 'riwayatTumbuhKembang', label: 'Growth & Development History' },
  { key: 'riwayatNutrisi', label: 'Nutrition History' },
  { key: 'riwayatImunisasi', label: 'Immunization History' },
  { key: 'riwayatSosialEkonomi', label: 'Socioeconomic & Environmental History' },
]

function StrGate({ str }: { str?: string }) {
  return (
    <div className="mx-auto max-w-lg">
      <Card className="text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-amber-100 text-amber-700"><IconShield size={30} /></span>
        <h2 className="mt-4 text-xl font-extrabold">STR is being verified</h2>
        <p className="mt-2 text-sm text-neutral-600">
          Access to the <b>AI-EMR</b> is limited to clinicians with a <b>verified STR/SIP</b> (in accordance with the Health Law &amp; Telemedicine Regulations).
          Your STR number{str ? <> (<b>{str}</b>)</> : ''} has been received and is under review by our verification team.
        </p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700">
          <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" /> Status: Awaiting verification
        </div>
        <div className="mt-5 rounded-xl bg-neutral-50 p-3 text-left text-[12px] text-neutral-500">
          Verification is carried out by the Panaceamed team (Owner/Admin) against KKI/STR records. Once approved, the AI-EMR opens automatically the next time you visit this page.
        </div>
      </Card>
    </div>
  )
}

export function EMR() {
  const store = useStore()
  const { state, activePatient, saveRecord } = store
  const acc = state.account
  const strBlocked = acc?.role === 'dokter' && acc.strStatus !== 'verified' && !acc.isOwner
  const canEditExam = acc?.role === 'dokter' && acc.strStatus === 'verified' && !acc.isOwner
  const record = state.records[activePatient.id]
  const [draft, setDraft] = useState<EMRRecord | null>(record ?? null)
  const [dirty, setDirty] = useState(false)
  const [encounters, setEncounters] = useState<EMRRecord[]>(record ? [record] : [])
  const [encounterLoading, setEncounterLoading] = useState(false)
  const [encounterError, setEncounterError] = useState('')
  const [showCodeMaxSdk, setShowCodeMaxSdk] = useState(false)
  const [showCareBrief, setShowCareBrief] = useState(false)
  const [showMedGemma2, setShowMedGemma2] = useState(false)
  const [manualProblemTitle, setManualProblemTitle] = useState('')
  const [manualProblemBasis, setManualProblemBasis] = useState('')
  const [manualProblemAssessment, setManualProblemAssessment] = useState('')
  const [manualPlanCategory, setManualPlanCategory] = useState<PlanItem['category']>('Follow-up')
  const [manualPlanText, setManualPlanText] = useState('')
  const [sessionSpatialFindings, setSessionSpatialFindings] = useState<readonly SpatialImagingClinicalFinding[]>(() => readSpatialImagingFindings())
  const [serverSpatialFindings, setServerSpatialFindings] = useState<readonly SpatialImagingClinicalFinding[]>([])
  const [reviewingSpatialId, setReviewingSpatialId] = useState<string | null>(null)
  const navigate = useNavigate()
  const [emrSearchParams] = useSearchParams()
  const returnedFindingId = emrSearchParams.get('findingId')
  const [spatialReviewNote, setSpatialReviewNote] = useState<string>('')
  const openFindingInBodySliceAr = (finding: SpatialImagingClinicalFinding | null) => {
    try {
      if (activePatient.id !== 'none') {
        simpanKonteksKlinisSpasial(window.sessionStorage, {
          schema: SCHEMA_KONTEKS_KLINIS_SPASIAL,
          findingId: finding?.persistedOnServer ? finding.id : null,
          patientId: activePatient.id,
          encounterId: finding?.encounterId ?? draft?.id ?? null,
          returnPath: '/emr',
          modality: finding?.modality ?? null,
          sourceVolumeKey: finding?.volumeKey ?? null,
          studyUid: finding?.studyUid ?? null,
          seriesUid: finding?.seriesUid ?? null,
          frameOfReferenceUid: finding?.frameOfReferenceUid ?? null,
          anatomicalEntity: finding?.anatomicalEntity ?? finding?.labelNama ?? null,
          updatedAt: new Date().toISOString(),
        })
      }
    } catch {
      /* ignore storage restrictions */
    }
    navigate(buatTautanBodySliceAr(finding?.persistedOnServer ? finding.id : null))
  }
  useEffect(() => subscribeSpatialImagingFindings(setSessionSpatialFindings), [])

  useEffect(() => {
    if (!backendEnabled || strBlocked || activePatient.id === 'none') {
      setServerSpatialFindings([])
      return
    }
    const ctrl = new AbortController()
    void fetchSpatialFindingsFromServer(activePatient.id, ctrl.signal).then((res) => {
      if (!ctrl.signal.aborted && res.ok) setServerSpatialFindings(res.data)
    })
    return () => ctrl.abort()
  }, [activePatient.id, strBlocked, returnedFindingId])

  const spatialFindings = useMemo(() => {
    const byId = new Map<string, SpatialImagingClinicalFinding>()
    for (const item of serverSpatialFindings) byId.set(item.id, item)
    for (const item of sessionSpatialFindings) {
      if (!item.patientId || item.patientId === activePatient.id) {
        if (!byId.has(item.id)) byId.set(item.id, item)
      }
    }
    return [...byId.values()]
  }, [serverSpatialFindings, sessionSpatialFindings, activePatient.id])

  const longitudinalSpatialComparisons = useMemo(() => {
    const chronological = [...spatialFindings].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    const perKind = new Map<string, Array<{ findingLabel: string; studyTag: string; createdAt: string; item: NonNullable<SpatialImagingClinicalFinding['measurements']>[number]; volumeKey: string | null }>>()
    for (const sf of chronological) {
      const vKey = sf.volumeKey ?? sf.studyUid ?? sf.volumeSha256Prefix ?? null
      const studyTag = sf.studyUid ?? sf.volumeKey ?? sf.volumeSha256Prefix ?? sf.id
      for (const m of sf.measurements ?? []) {
        const arr = perKind.get(m.kind) ?? []
        arr.push({ findingLabel: sf.labelNama, studyTag, createdAt: sf.createdAt, item: m, volumeKey: m.sourceVolumeKey ?? vKey })
        perKind.set(m.kind, arr)
      }
    }
    const out: Array<{ key: string; label: string; priorLabel: string; currentLabel: string; result: HasilBandingLongitudinal }> = []
    const pushPair = (
      kind: string,
      prev: { findingLabel: string; studyTag: string; createdAt: string; item: NonNullable<SpatialImagingClinicalFinding['measurements']>[number]; volumeKey: string | null },
      curr: { findingLabel: string; studyTag: string; createdAt: string; item: NonNullable<SpatialImagingClinicalFinding['measurements']>[number]; volumeKey: string | null },
    ) => {
      const result = bandingkanPengukuranLongitudinal(
        {
          kind: prev.item.kind,
          unit: prev.item.unit,
          value: prev.item.value,
          calibrationStatus: prev.item.calibrationStatus,
          coordinateFrame: prev.item.coordinateFrame,
          sourceVolumeKey: prev.volumeKey,
        },
        {
          kind: curr.item.kind,
          unit: curr.item.unit,
          value: curr.item.value,
          calibrationStatus: curr.item.calibrationStatus,
          coordinateFrame: curr.item.coordinateFrame,
          sourceVolumeKey: curr.volumeKey,
        },
      )
      out.push({
        key: `${kind}_${prev.item.id}_${curr.item.id}`,
        label: `${curr.item.label} (${kind})`,
        priorLabel: `${prev.findingLabel} [${prev.studyTag}]`,
        currentLabel: `${curr.findingLabel} [${curr.studyTag}]`,
        result,
      })
    }
    for (const [kind, entries] of perKind.entries()) {
      // 1. Compare earliest -> latest within each shared study/volume so interleaved modalities never break same-study tracking
      const byVol = new Map<string, typeof entries>()
      for (const e of entries) {
        const vk = e.volumeKey ?? '__none__'
        const grp = byVol.get(vk) ?? []
        grp.push(e)
        byVol.set(vk, grp)
      }
      for (const grp of byVol.values()) {
        if (grp.length >= 2) pushPair(kind, grp[0]!, grp[grp.length - 1]!)
      }
      // 2. Also surface cross-study boundary honestly when multiple unregistered studies exist
      const volKeys = [...byVol.keys()]
      if (volKeys.length >= 2) {
        const gA = byVol.get(volKeys[0]!)!
        const gB = byVol.get(volKeys[1]!)!
        pushPair(kind, gA[gA.length - 1]!, gB[gB.length - 1]!)
      }
    }
    return out.slice(0, 6)
  }, [spatialFindings])
  const [bodyTwinHandoff, setBodyTwinHandoff] = useState<BodyTwinClinicalHandoff | null>(() => readBodyToEmrHandoff())
  useEffect(() => subscribeBodyToEmrHandoff(setBodyTwinHandoff), [])

  useEffect(() => {
    setDraft(state.records[activePatient.id] ?? null)
    setDirty(false)
  }, [activePatient.id, state.records])

  useEffect(() => {
    let active = true
    const fallback = record ? [record] : []
    if (!backendEnabled || strBlocked || activePatient.id === 'none') {
      setEncounters(fallback)
      setEncounterLoading(false)
      setEncounterError('')
      return () => { active = false }
    }
    setEncounterLoading(true)
    setEncounterError('')
    void api.recordEncounters(activePatient.id)
      .then(async (items) => {
        const closed = await api.encounters(activePatient.id).then((r) => r.encounters).catch(() => [])
        const byId = new Map<string, EMRRecord>()
        for (const item of items) if (item?.id) byId.set(item.id, item)
        for (const item of closed) {
          const eid = item?.id || item?.encounterId
          if (eid && !byId.has(eid)) byId.set(eid, { ...item, id: eid })
        }
        const merged = [...byId.values()].sort(
          (a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt),
        )
        if (active) setEncounters(merged.length ? merged : fallback)
      })
      .catch((error: unknown) => {
        if (!active) return
        setEncounters(fallback)
        setEncounterError(error instanceof Error ? error.message : 'Could not load encounter history.')
      })
      .finally(() => { if (active) setEncounterLoading(false) })
    return () => { active = false }
  }, [activePatient.id, record?.id, record?.updatedAt, strBlocked])

  const followUpAccess = useMemo<FollowUpAccessContext>(
    () => ({
      actorId: acc?.id ?? '',
      actorRole: acc?.isOwner ? 'owner' : (acc?.role ?? ''),
      strVerified: acc?.strStatus === 'verified',
      policy: canEditExam || acc?.isOwner ? 'session-scoped-preview' : 'care-team-strict',
    }),
    [acc?.id, acc?.isOwner, acc?.role, acc?.strStatus, canEditExam],
  )

  function startManualSoapRecord() {
    if (activePatient.id === 'none' || !canEditExam) return
    const nowIso = new Date().toISOString()
    const fresh: EMRRecord = {
      id: `emr-${uid()}`,
      patientId: activePatient.id,
      createdAt: nowIso,
      updatedAt: nowIso,
      anamnesis: {
        keluhanUtama: '',
        rps: '',
        rpd: '',
        rpk: '',
        riwayatKehamilan: '',
        riwayatPengobatan: '',
        riwayatAlergi: '',
        riwayatTumbuhKembang: '',
        riwayatNutrisi: '',
        riwayatImunisasi: '',
        riwayatSosialEkonomi: '',
      },
      physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false },
      problems: [],
      plan: [],
      references: [],
    }
    setDraft(fresh)
    setEncounters((prev) => [fresh, ...prev.filter((e) => e.id !== fresh.id)])
    saveRecord(fresh)
    setDirty(false)
  }

  // STR gate — AI-EMR is restricted to clinicians with a verified STR/SIP.
  // Hooks stay above this return so changing auth state never changes hook order.
  if (strBlocked) return <StrGate str={acc?.str} />
  if (!draft) return <EmptyEMR canStartManual={Boolean(canEditExam && activePatient.id !== 'none')} onStartManual={startManualSoapRecord} />

  const historicalReadOnly = Boolean(record && draft.id !== record.id)
  const systemFindings = buildFindings(draft.physicalExam)
  const bodyClinicalProjection = projectEmrToBodyClinicalBridge(
    draft,
    state.vitals[activePatient.id] ?? [],
    systemFindings,
    draft.updatedAt,
  )

  function patch(fn: (r: EMRRecord) => EMRRecord) {
    if (historicalReadOnly) return
    setDraft((d) => (d ? fn(d) : d))
    setDirty(true)
  }

  function setAnamnesis(key: keyof Anamnesis, value: string) {
    patch((r) => ({ ...r, anamnesis: { ...r.anamnesis, [key]: value }, asalIsian: tanpaDeklarasi(r.asalIsian, `anamnesis.${key}`), updatedAt: new Date().toISOString() }))
  }
  function setExam(key: keyof PhysicalExam, value: string | boolean) {
    if (!canEditExam) return
    patch((r) => ({ ...r, physicalExam: { ...r.physicalExam, [key]: value }, asalIsian: tanpaDeklarasi(r.asalIsian, `physicalExam.${key}`), updatedAt: new Date().toISOString() }))
  }

  function save() {
    if (historicalReadOnly) return
    if (draft) {
      saveRecord({ ...draft, updatedAt: new Date().toISOString() })
      setDirty(false)
    }
  }

  function sign() {
    if (!draft || historicalReadOnly || !canEditExam) return
    const signer = acc?.name || state.settings.doctorName
    const signed = {
      ...draft,
      physicalExam: { ...draft.physicalExam, doctorVerified: true, verifiedBy: signer },
      signedBy: signer,
      signedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    setDraft(signed)
    saveRecord(signed)
    setDirty(false)
  }

  return (
    <div className="space-y-6">
      <StatusSinkronKlinis />
      {/* Header */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle
            icon={<IconEMR size={20} />}
            title="AI-EMR · Electronic Medical Record"
            subtitle={`Patient: ${activePatient.name} · updated ${new Date(draft.updatedAt).toLocaleString('en-US')}`}
          />
          <div className="flex items-center gap-2 print:hidden">
            {historicalReadOnly && <Badge tone="neutral">Historical encounter · read-only</Badge>}
            {draft.signedBy ? (
              <Badge tone="brand">
                <IconCheck size={13} /> Signed by {draft.signedBy}
              </Badge>
            ) : (
              <Badge tone="high">Awaiting doctor verification</Badge>
            )}
            <Button variant="outline" onClick={save} disabled={historicalReadOnly || !dirty}>
              {historicalReadOnly ? 'Read-only history' : dirty ? 'Save Changes' : 'Saved'}
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <IconBook size={14} /> Print / PDF
            </Button>
            <SatusehatButton patient={activePatient} record={draft} vitals={state.vitals[activePatient.id] ?? []} />
          </div>
        </div>
        <BatasKlaimKesehatan permukaan="care.ai-emr" />
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-brand-50/70 px-3 py-2 text-xs text-brand-dark">
          <IconSparkle size={14} />
          Sections marked <b>AI SUGGESTION</b> must be verified & completed by a doctor before
          signing.
        </div>
      </Card>

      <Card>
        <SectionTitle
          title="Encounter history"
          subtitle="Separate visits are preserved by record ID; opening a prior encounter never merges visits."
          right={<Badge tone="neutral">{encounters.length} encounter{encounters.length === 1 ? '' : 's'}</Badge>}
        />
        {encounterError && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">Encounter history unavailable: {encounterError}</p>}
        {encounterLoading ? <p className="text-sm text-neutral-500">Loading encounter history…</p> : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {encounters.map((encounter) => (
              <button
                key={encounter.id}
                type="button"
                disabled={dirty && encounter.id !== draft.id}
                onClick={() => { setDraft(encounter); setDirty(false) }}
                className={`min-w-[190px] rounded-xl border px-3 py-2 text-left text-xs transition ${encounter.id === draft.id ? 'border-brand bg-brand-50' : 'border-neutral-200 bg-white hover:border-brand/50'} disabled:cursor-not-allowed disabled:opacity-50`}
                title={dirty && encounter.id !== draft.id ? 'Save current changes before opening another encounter.' : undefined}
              >
                <div className="font-semibold text-neutral-900">{new Date(encounter.createdAt).toLocaleString('en-US')}</div>
                <div className="mt-1 text-neutral-500">{encounter.signedBy ? `Signed · ${encounter.signedBy}` : 'Unsigned draft'}</div>
                <div className="mt-1 font-mono text-[10px] text-neutral-400">{encounter.id}</div>
              </button>
            ))}
          </div>
        )}
      </Card>

      <FollowUpVisitComparison
        patientId={activePatient.id}
        encounters={encounters}
        vitals={(state.vitals[activePatient.id] ?? []) as VitalTercatat[]}
        supportive={state.supportive[activePatient.id] ?? []}
        access={followUpAccess}
        canInsertIntoSoap={canEditExam}
        historicalReadOnly={historicalReadOnly}
        onInsertIntoSoap={(summaryBlock) => {
          if (!canEditExam || historicalReadOnly) return
          patch((r) => ({
            ...r,
            physicalExam: {
              ...r.physicalExam,
              vitalsNote: mergeFollowUpSummaryIntoNote(r.physicalExam.vitalsNote ?? '', summaryBlock),
            },
            asalIsian: tanpaDeklarasi(r.asalIsian, 'physicalExam.vitalsNote'),
            updatedAt: new Date().toISOString(),
          }))
        }}
      />

      <VisitCommandCenter recordId={draft.id} embedded />

      <EmrTimelineLens
        patientLabel={activePatient.name}
        record={draft}
        vitals={state.vitals[activePatient.id] ?? []}
        supportive={state.supportive[activePatient.id] ?? []}
      />

      {/* Alur otonom: apa yang berjalan sendiri, dan di mana dokter WAJIB
          turun tangan. Diletakkan sebelum bagian S/O/A/P karena ia menjelaskan
          bagaimana bagian-bagian itu terisi. */}
      <Suspense fallback={<Card><p className="text-sm text-neutral-500">Loading clinical flow…</p></Card>}>
        <AutonomousFlow
          anamnesis={draft.anamnesis}
          fisik={draft.physicalExam}
          masalah={draft.problems}
          resep={draft.plan.filter((p) => p.category === 'Definitif').map((p) => p.text)}
          resepDitandatangani={Boolean(draft.signedBy)}
          onSignResep={sign}
        />
      </Suspense>

      {/* Live Body 3D / Digital Twin / CAD-CAE Handoff Receiver (only mounts when pushed from Body) */}
      {bodyTwinHandoff && (
        <Card>
          <div data-emr-body-twin-handoff="v1" className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-cyan-800">
                Body 3D · Digital Twin &amp; CAD/CAE Context Received (Unverified Draft)
              </div>
              <div className="mt-1 text-sm font-bold text-neutral-900">
                {bodyTwinHandoff.selectedDiseaseName ?? 'Custom Physiological Twin'} · {bodyTwinHandoff.selectedSystem} ({bodyTwinHandoff.severityPct}% severity)
              </div>
              <p className="mt-1 text-xs text-neutral-700">
                CO {bodyTwinHandoff.simOutput.cardiacOutput.toFixed(1)} L/min · BP {Math.round(bodyTwinHandoff.simOutput.systolic)}/{Math.round(bodyTwinHandoff.simOutput.diastolic)} · SaO₂ {bodyTwinHandoff.simOutput.sao2.toFixed(1)}% · GFR {Math.round(bodyTwinHandoff.simOutput.gfr)} mL/min · L4–L5 {bodyTwinHandoff.cadCae.lumbarL4L5CompressionN} N · PM2.5 {bodyTwinHandoff.environment.pm25UgM3} µg/m³
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={historicalReadOnly}
                onClick={() => {
                  const formatted = formatBodyHandoffForEmrDraft(bodyTwinHandoff)
                  patch((r) => ({
                    ...r,
                    aiExamDraft: {
                      vitalsNote: [r.aiExamDraft?.vitalsNote, formatted.vitalsNote].filter(Boolean).join('\n'),
                      perSystem: [r.aiExamDraft?.perSystem, formatted.perSystem].filter(Boolean).join('\n'),
                    },
                    updatedAt: new Date().toISOString(),
                  }))
                  clearBodyToEmrHandoff()
                }}
                className="min-h-11 rounded-xl bg-neutral-950 px-3 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                Insert into AI Exam Draft
              </button>
              <button
                type="button"
                onClick={() => clearBodyToEmrHandoff()}
                className="min-h-11 rounded-xl border border-neutral-300 px-3 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Dismiss
              </button>
            </div>
          </div>
        </Card>
      )}

      {activePatient.id !== 'none' && (
        <Card>
          <div data-emr-spatial-imaging-findings="v1" className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-violet-800">
                3D Spatial Volume Findings ({spatialFindings.length} persisted/session · C6 validation deferred)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-emr-open-slice-ar="encounter"
                  onClick={() => openFindingInBodySliceAr(null)}
                  className="min-h-11 rounded-xl border border-cyan-700 bg-neutral-950 px-3 text-xs font-bold text-cyan-200"
                >
                  Open Body Slice-AR →
                </button>
                {sessionSpatialFindings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearSpatialImagingFindings()}
                    className="min-h-11 rounded-xl border border-neutral-300 px-3 text-xs font-semibold text-neutral-700"
                  >
                    Clear Session Items
                  </button>
                )}
              </div>
            </div>
            {spatialReviewNote && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-[11px] text-emerald-900">
                {spatialReviewNote}
              </div>
            )}
            {longitudinalSpatialComparisons.length > 0 && (
              <div data-emr-spatial-longitudinal="v1" className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[10.5px] text-slate-800">
                <div className="font-bold uppercase tracking-wide text-slate-600">
                  Longitudinal Spatial Comparison (Registered / Same-Study Only · C6 Deferred)
                </div>
                {longitudinalSpatialComparisons.map((cmp) => (
                  <div key={cmp.key} data-emr-longitudinal-status={cmp.result.ok ? cmp.result.registrationStatus : 'unregistered_refused'} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-2 py-1 border border-slate-200/80">
                    <span><b>{cmp.label}</b>: {cmp.priorLabel} → {cmp.currentLabel}</span>
                    {cmp.result.ok ? (
                      <span className="font-bold text-emerald-800">
                        {cmp.result.priorValue.toFixed(2)} → {cmp.result.currentValue.toFixed(2)} {cmp.result.unit} ({cmp.result.delta >= 0 ? '+' : ''}{cmp.result.delta.toFixed(2)} {cmp.result.unit}{cmp.result.percentChange !== null ? ` / ${cmp.result.percentChange >= 0 ? '+' : ''}${cmp.result.percentChange.toFixed(1)}%` : ''}) [{cmp.result.registrationStatus}]
                      </span>
                    ) : (
                      <span className="font-bold text-amber-800">
                        Shown separately (unregistered) — {cmp.result.alasan}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {spatialFindings.slice(0, 5).map((sf) => (
              <div
                key={sf.id}
                data-emr-spatial-finding-id={sf.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${returnedFindingId === sf.id ? 'border-cyan-500 bg-cyan-50/70 ring-2 ring-cyan-400/40' : 'border-violet-200 bg-violet-50/50'}`}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b>{sf.labelNama}</b>
                    <span className="rounded-full bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-white">v{sf.version ?? 1}</span>
                    <span>· {sf.modality} · {sf.voxelCount.toLocaleString()} voxels</span>
                    {sf.volumeCm3 !== null ? <span>· {sf.volumeCm3.toFixed(2)} cm³</span> : <span>· spacing uncalibrated</span>}
                    {sf.crossSectionalAreaMm2 !== null ? <span>· slice area {sf.crossSectionalAreaMm2.toFixed(1)} mm²</span> : null}
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                      {sf.review ? `Clinician Provenance (${sf.review.verdict} · C6 Deferred)` : 'Unreviewed (C6 Deferred)'}
                    </span>
                    <span className="rounded-full bg-neutral-200/80 px-2 py-0.5 font-mono text-[10px] text-neutral-700">
                      {sf.persistedOnServer ? 'Server Persisted' : 'Session Only'}
                    </span>
                  </div>
                  <div className="font-mono text-[10.5px] text-neutral-500">
                    {sf.coordinateFrame} ({sf.patientCoordMm.join(', ')} mm) · {sf.slicePlaneSummary} · SHA {sf.volumeSha256Prefix ?? 'n/a'}
                  </div>
                  {sf.measurements && sf.measurements.length > 0 && (
                    <div className="font-mono text-[10.5px] text-violet-900">
                      Calibrated measurements ({sf.measurements.length}): {sf.measurements.slice(0, 3).map((m) => `${m.label} ${m.value.toFixed(m.precisionDigits)} ${m.unit}`).join(' · ')}
                    </div>
                  )}
                  {sf.annotations && sf.annotations.length > 0 && (
                    <div className="font-mono text-[10.5px] text-neutral-700">
                      Annotations ({sf.annotations.length}): {sf.annotations.slice(0, 2).map((a) => `${a.label}: ${a.note}`).join(' · ')}
                    </div>
                  )}
                  {sf.review && (
                    <div className="font-mono text-[10.5px] text-emerald-800">
                      Clinician note by {sf.review.reviewerName} at {new Date(sf.review.reviewedAt).toLocaleString('en-US')}{sf.review.clinicianNote ? ` — ${sf.review.clinicianNote}` : ''}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-emr-open-slice-ar={sf.id}
                    onClick={() => openFindingInBodySliceAr(sf)}
                    className="min-h-11 rounded-xl border border-cyan-700 bg-neutral-950 px-3 text-xs font-bold text-cyan-200"
                  >
                    Open in Body Slice-AR →
                  </button>
                  {canEditExam && sf.persistedOnServer && !sf.review && (
                    <button
                      type="button"
                      disabled={reviewingSpatialId === sf.id}
                      onClick={() => {
                        setReviewingSpatialId(sf.id)
                        setSpatialReviewNote('')
                        void reviewSpatialFindingOnServer(
                          sf.id,
                          'verified',
                          'Clinician authorship and spatial review provenance recorded (C6 clinical validation deferred).',
                        ).then((res) => {
                          setReviewingSpatialId(null)
                          if (res.ok) {
                            setServerSpatialFindings((prev) => prev.map((x) => (x.id === res.data.id ? res.data : x)))
                            setSpatialReviewNote(`Recorded clinician provenance for ${res.data.labelNama} (${res.data.id}; C6 validation deferred).`)
                          } else {
                            setSpatialReviewNote(`Provenance update rejected (${res.error}).`)
                          }
                        })
                      }}
                      className="min-h-11 rounded-xl border border-emerald-700 bg-emerald-800 px-3 text-xs font-bold text-white disabled:opacity-45"
                    >
                      {reviewingSpatialId === sf.id ? 'Recording…' : 'Record Clinician Provenance'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={historicalReadOnly}
                    onClick={() => {
                      const statusTag = sf.clinicallyReviewed ? `Clinically verified by ${sf.review?.reviewerName ?? 'doctor'}` : 'clinician verification required'
                      const note = `[Spatial Volume Finding — ${statusTag}] ${sf.labelNama} (${sf.modality}, ${sf.coordinateFrame} ${sf.patientCoordMm.join(',')} mm, voxels=${sf.voxelCount}, vol=${sf.volumeCm3 !== null ? `${sf.volumeCm3.toFixed(2)} cm3` : 'uncalibrated'}, plane=${sf.slicePlaneSummary}, sha=${sf.volumeSha256Prefix ?? 'n/a'}).`
                      patch((r) => ({
                        ...r,
                        aiExamDraft: {
                          vitalsNote: r.aiExamDraft?.vitalsNote ?? '',
                          perSystem: [r.aiExamDraft?.perSystem, note].filter(Boolean).join('\n'),
                        },
                        updatedAt: new Date().toISOString(),
                      }))
                    }}
                    className="min-h-11 rounded-xl bg-neutral-950 px-3 text-xs font-bold text-white disabled:opacity-45"
                  >
                    Insert into AI Exam Draft
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* CodeMax Doctor AI-EMR Environment Ecosystem SDK Console + Inline 3D Body Twin Bridge */}
      <div className="print:hidden">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCodeMaxSdk((v) => !v)}
            aria-expanded={showCodeMaxSdk}
            data-emr-codemax-toggle
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-cyan-500/35 bg-neutral-950 px-3.5 font-mono text-xs font-black text-cyan-200 transition hover:border-cyan-400"
          >
            <IconSparkle size={14} />
            <span>{showCodeMaxSdk ? 'Hide' : 'Open'} CodeMax Doctor AI-EMR SDK · Environment &amp; Pipeline</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCareBrief((v) => !v)}
            aria-expanded={showCareBrief}
            data-emr-care-brief-toggle
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-500/35 bg-neutral-950 px-3.5 font-mono text-[11px] font-bold text-amber-200 transition hover:bg-neutral-900"
          >
            <span>{showCareBrief ? 'Hide' : 'Open'} Longitudinal Care &amp; Family Brief</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMedGemma2((v) => !v)}
            aria-expanded={showMedGemma2}
            data-emr-medgemma2-toggle
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-violet-500/40 bg-neutral-950 px-3.5 font-mono text-[11px] font-black text-violet-200 transition hover:border-violet-400"
          >
            <span>{showMedGemma2 ? 'Hide' : 'Open'} MedGemma 2 Clinical Assist &amp; Auditor</span>
          </button>
          <a
            href="#/fitness-hub?view=body-exposure&domain=pathophysiology"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-neutral-950 px-3.5 font-mono text-xs font-black text-emerald-200 transition hover:border-emerald-400"
          >
            <span>3D Body Twin &amp; 732 Diseases ↗</span>
          </a>
        </div>
        {showMedGemma2 && (
          <Suspense fallback={<Card><p className="text-sm text-neutral-500">Loading MedGemma 2 Clinical Assist…</p></Card>}>
            <MedGemma2ClinicalAssistPanel
              record={draft}
              vitals={state.vitals[activePatient.id] ?? []}
              clinicianVerified={Boolean(canEditExam || acc?.isOwner)}
              onAcceptDraft={historicalReadOnly ? undefined : (note) => patch((r) => ({
                ...r,
                aiExamDraft: {
                  vitalsNote: r.aiExamDraft?.vitalsNote ?? '',
                  perSystem: [r.aiExamDraft?.perSystem, note].filter(Boolean).join('\n'),
                },
                updatedAt: new Date().toISOString(),
              }))}
            />
          </Suspense>
        )}
        {showCareBrief && (
          <Suspense fallback={<Card><p className="text-sm text-neutral-500">Loading Longitudinal Care Brief…</p></Card>}>
            <LongitudinalCareBriefPanel
              record={draft}
              vitals={(state.vitals[activePatient.id] ?? []).flatMap((v) => [
                { label: 'BP', value: `${v.systolic}/${v.diastolic}`, unit: 'mmHg', at: v.takenAt },
                { label: 'HR', value: v.heartRate, unit: 'bpm', at: v.takenAt },
                { label: 'SpO2', value: v.spo2, unit: '%', at: v.takenAt },
                { label: 'Temp', value: v.tempC, unit: '°C', at: v.takenAt },
              ])}
              patientName={activePatient.name}
              clinicianName={acc?.name || state.settings.doctorName || 'Dokter'}
            />
          </Suspense>
        )}
        {showCodeMaxSdk && (
          <Suspense fallback={<Card><p className="text-sm text-neutral-500">Loading CodeMax Doctor SDK Console…</p></Card>}>
            <CodeMaxDoctorSdkConsole
              record={draft}
              vitals={state.vitals[activePatient.id] ?? []}
              clinicianId={acc?.email || acc?.name || 'doc_active'}
              clinicianName={acc?.name || state.settings.doctorName || 'Dokter'}
              strVerified={Boolean(canEditExam || acc?.isOwner)}
              backendEnabled={backendEnabled}
            />
          </Suspense>
        )}
      </div>

      {/* S — Subjective */}
      <Card>
        <SectionTitle title="S · Subjective — History" subtitle="Drafted by AI, editable by the doctor" />
        <div className="grid gap-4 md:grid-cols-2">
          {ANAMNESIS_FIELDS.map((f) => (
            <div key={f.key} className={f.key === 'rps' ? 'md:col-span-2' : ''}>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
                {f.label}
                {draft.anamnesis[f.key]?.trim() && <LencanaAsal asal={draft.asalIsian?.[`anamnesis.${f.key}`]} />}
              </label>
              <textarea
                value={draft.anamnesis[f.key]}
                onChange={(e) => setAnamnesis(f.key, e.target.value)}
                rows={f.key === 'rps' ? 4 : 2}
                placeholder="—"
                className="w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
          ))}
        </div>
      </Card>

      {/* O — Objective */}
      <Card>
        <SectionTitle
          title="O · Objective — Physical Examination"
          subtitle="Completed and re-checked by the examining doctor"
          right={
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={draft.physicalExam.doctorVerified}
                disabled={!canEditExam}
                onChange={(e) => setExam('doctorVerified', e.target.checked)}
                className="h-4 w-4 accent-[#00BF63]"
              />
              <IconShield size={16} className="text-brand" />
              Physical examination verified
            </label>
          }
        />
        {/* Kurva pertumbuhan CDC/WHO — wajib untuk kasus pediatri (≤19 thn) */}
        {ageFromDob(activePatient.dob) <= 19 && (
          <div className="mb-4 rounded-2xl border border-brand/20 bg-brand-50/40 p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-dark">
              🧒 Pediatric Growth Charts (WHO/CDC) — Weight-for-age · Height-for-age · BMI-for-age
            </div>
            <GrowthChart patient={activePatient} ageYears={ageFromDob(activePatient.dob)} />
          </div>
        )}

        <ClinicalBodyTwin projection={bodyClinicalProjection} patientLabel={activePatient.name} />

        <details className="mb-4 rounded-2xl border border-neutral-100 bg-white p-4">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Detailed system map
          </summary>
          <div className="mt-3">
            <BodyDiagram findings={systemFindings} />
          </div>
        </details>

        {draft.aiExamDraft && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="font-semibold">AI proposals — not examined or clinician-reviewed</p>
            <p className="mt-2 whitespace-pre-wrap">{draft.aiExamDraft.vitalsNote}</p>
            <p className="mt-2 whitespace-pre-wrap">{draft.aiExamDraft.perSystem}</p>
          </div>
        )}

        {!canEditExam && <p className="mb-3 text-sm text-neutral-500">Only a verified clinician can edit examination findings.</p>}
        <fieldset disabled={!canEditExam} className="grid gap-4">
          <ExamField
            label="General Condition & Level of Consciousness"
            asal={draft.physicalExam.general?.trim() ? draft.asalIsian?.['physicalExam.general'] ?? null : undefined}
            value={draft.physicalExam.general}
            onChange={(v) => setExam('general', v)}
            rows={2}
          />
          <ExamField
            label="Vital Signs (clinical notes)"
            asal={draft.physicalExam.vitalsNote?.trim() ? draft.asalIsian?.['physicalExam.vitalsNote'] ?? null : undefined}
            value={draft.physicalExam.vitalsNote}
            onChange={(v) => setExam('vitalsNote', v)}
            rows={2}
          />
          <ExamField
            label="Examination by system (AI workup suggestions below — complete the findings)"
            asal={draft.physicalExam.perSystem?.trim() ? draft.asalIsian?.['physicalExam.perSystem'] ?? null : undefined}
            value={draft.physicalExam.perSystem}
            onChange={(v) => setExam('perSystem', v)}
            rows={6}
          />
          <StatusSistemEditor
            value={draft.physicalExam.statusSistem ?? {}}
            findings={systemFindings}
            onChange={(statusSistem) => patch((r) => ({ ...r, physicalExam: { ...r.physicalExam, statusSistem }, asalIsian: tanpaDeklarasi(r.asalIsian, 'physicalExam.statusSistem'), updatedAt: new Date().toISOString() }))}
          />
        </fieldset>
      </Card>

      {/* Penunjang & Suportif */}
      <Card>
        <SectionTitle
          title="Workup & Supportive Therapy"
          subtitle="Lab/ECG interpretation · resuscitation, fluid balance, caloric needs, urine output"
        />
        <LabPanel results={state.supportive[activePatient.id] ?? []} />
        <div className="mb-4">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Anthropometry — Formula, Standard & Interpretation
          </label>
          <textarea
            value={draft.anthropometry ?? ''}
            onChange={(e) =>
              patch((r) => ({ ...r, anthropometry: e.target.value, updatedAt: new Date().toISOString() }))
            }
            rows={3}
            placeholder="BMI = kg/m²; pediatric WHO/CDC z-score/percentile only when valid age/sex/reference inputs are available."
            className="w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </div>
        <div className="mb-4">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Interpretation of Lab Findings & ECG Results
          </label>
          <textarea
            value={draft.labEkgInterpretation ?? ''}
            onChange={(e) =>
              patch((r) => ({ ...r, labEkgInterpretation: e.target.value, updatedAt: new Date().toISOString() }))
            }
            rows={4}
            placeholder="e.g. HbA1c 8.2% (uncontrolled DM); ECG: LVH, sinus rhythm…"
            className="w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ['resusitasi', 'Resuscitation'],
              ['balansCairan', 'Fluid Balance'],
              ['kebutuhanKalori', 'Caloric Needs'],
              ['urineOutput', 'Target Urine Output'],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</label>
              <input
                value={(draft.supportive ?? supportiveDefaults(activePatient.weightKg))[k]}
                onChange={(e) =>
                  patch((r) => ({
                    ...r,
                    supportive: { ...(r.supportive ?? supportiveDefaults(activePatient.weightKg)), [k]: e.target.value },
                    updatedAt: new Date().toISOString(),
                  }))
                }
                className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-neutral-500">
          Defaults are calculated from body weight (calories 25–30 kcal/kg; urine 0.5 mL/kg/h; maintenance
          fluids per Holliday-Segar) — the doctor may adjust them.
        </p>
      </Card>

      {/* A — Assessment */}
      <Card>
        <SectionTitle
          title="A · Assessment — Problem List & Evaluation"
          subtitle="AI reasoning: basis of findings + “Considered …” narrative"
        />
        <DiagnosisPicker
          value={draft.primaryDiagnosis}
          aiText={draft.problems[0]?.title ?? draft.anamnesis.keluhanUtama}
          onChange={(d) => patch((r) => ({ ...r, primaryDiagnosis: d, updatedAt: new Date().toISOString() }))}
        />
        <div className="space-y-4">
          {draft.problems.length === 0 && <p className="text-sm text-neutral-500">No problems yet.</p>}
          {draft.problems.map((pr, i) => (
            <div key={pr.id} className="rounded-xl border border-neutral-100 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand text-xs font-bold text-white">
                  {i + 1}
                </span>
                <h4 className="font-bold">{pr.title}</h4>
                <span className={`text-[10px] font-semibold ${pr.source === 'Dokter' ? 'text-brand-dark' : 'text-amber-700'}`} data-asal-masalah>{labelAsalMasalah(pr)}</span>
                {typeof pr.probability === 'number' && (
                  <span className="ml-auto flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-neutral-500">Probability</span>
                    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-neutral-100">
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{ width: `${Math.max(0, Math.min(100, pr.probability))}%` }}
                      />
                    </span>
                    <span className="text-xs font-bold text-brand-dark">{pr.probability}%</span>
                  </span>
                )}
              </div>
              <p className="mb-2 text-sm">
                <span className="font-semibold text-neutral-500">Basis: </span>
                {pr.basis}
              </p>
              <p className="rounded-lg bg-neutral-50 p-3 text-sm leading-relaxed text-neutral-700">
                {pr.assessment}
              </p>
              {pr.differentials && pr.differentials.length > 0 && (
                <div className="mt-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                    Differential Diagnoses
                  </div>
                  <ul className="mt-1 space-y-1 text-sm">
                    {pr.differentials.map((d, j) => (
                      <li key={j} className="flex gap-2 text-neutral-600">
                        <span className="text-brand">↔</span>
                        {d}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
          {draft.prognosis && (
            <div className="rounded-xl border-2 border-brand/15 bg-brand-50/40 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-brand-dark">Prognosis</div>
              <p className="text-sm leading-relaxed text-neutral-700">{draft.prognosis}</p>
            </div>
          )}
          {canEditExam && !historicalReadOnly && (
            <div data-manual-problem-form className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wide text-neutral-600">Add problem / assessment (manual · works when AI is off)</div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={manualProblemTitle}
                  onChange={(e) => setManualProblemTitle(e.target.value)}
                  placeholder="Problem title (e.g. Blood pressure follow-up)"
                  aria-label="Manual problem title"
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand"
                />
                <input
                  value={manualProblemBasis}
                  onChange={(e) => setManualProblemBasis(e.target.value)}
                  placeholder="Basis (recorded observations / dates)"
                  aria-label="Manual problem basis"
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={manualProblemAssessment}
                  onChange={(e) => setManualProblemAssessment(e.target.value)}
                  placeholder="Clinician assessment note"
                  aria-label="Manual problem assessment"
                  className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!manualProblemTitle.trim()}
                  onClick={() => {
                    const title = manualProblemTitle.trim()
                    if (!title) return
                    patch((r) => ({
                      ...r,
                      problems: [
                        ...r.problems,
                        {
                          id: uid(),
                          title,
                          source: 'Dokter',
                          basis: manualProblemBasis.trim() || 'Recorded clinical findings',
                          assessment: manualProblemAssessment.trim() || 'Clinician assessment pending completion.',
                        },
                      ],
                      updatedAt: new Date().toISOString(),
                    }))
                    setManualProblemTitle('')
                    setManualProblemBasis('')
                    setManualProblemAssessment('')
                  }}
                >
                  Add manual problem
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Pemantauan Kronis pasien (TTV harian mandiri) */}
      <ChronicSummary vitals={state.vitals[activePatient.id] ?? []} conditions={activePatient.chronicConditions} />

      {/* P — Plan summary */}
      <Card>
        <SectionTitle
          title="P · Plan — Summary"
          subtitle="Details of planned re-examination are in the Planning module"
          right={
            <Link to="/planning">
              <Button variant="outline">Open Planning →</Button>
            </Link>
          }
        />
        <ul className="space-y-1.5 text-sm">
          {draft.plan.map((pi) => (
            <li key={pi.id} className="flex items-center gap-2">
              <Badge tone={pi.status === 'diverifikasi' ? 'brand' : pi.status === 'ditolak' ? 'critical' : 'high'}>
                {pi.category}
              </Badge>
              <span className={pi.status === 'ditolak' ? 'text-neutral-500 line-through' : ''}>{pi.text}</span>
              <span className="ml-auto shrink-0 text-[10px] font-semibold text-neutral-500" data-asal-rencana>{labelAsalRencana(pi)}</span>
            </li>
          ))}
        </ul>
        {canEditExam && !historicalReadOnly && (
          <div data-manual-plan-form className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
            <select
              aria-label="Manual plan category"
              value={manualPlanCategory}
              onChange={(e) => setManualPlanCategory(e.target.value as PlanItem['category'])}
              className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand"
            >
              <option value="Follow-up">Follow-up</option>
              <option value="Monitoring">Monitoring</option>
              <option value="Suportif">Supportive</option>
              <option value="Definitif">Definitive</option>
              <option value="Edukasi">Education</option>
            </select>
            <input
              value={manualPlanText}
              onChange={(e) => setManualPlanText(e.target.value)}
              placeholder="Manual plan entry (verify in Planning before finalizing)"
              aria-label="Manual plan entry"
              className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand"
            />
            <Button
              type="button"
              variant="outline"
              disabled={!manualPlanText.trim()}
              onClick={() => {
                const entry = manualPlanText.trim()
                if (!entry) return
                patch((r) => ({
                  ...r,
                  plan: [...r.plan, { id: uid(), category: manualPlanCategory, text: entry, source: 'Dokter', status: 'usulan' }],
                  updatedAt: new Date().toISOString(),
                }))
                setManualPlanText('')
              }}
            >
              Add manual plan item
            </Button>
          </div>
        )}
        {draft.references.length > 0 && (
          <div className="mt-4 border-t border-neutral-100 pt-3">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
              References (Vancouver)
            </div>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-neutral-500">
              {draft.references.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ol>
          </div>
        )}
      </Card>

      {/* Patient education */}
      <EducationCard diagnosis={draft.problems[0]?.title ?? draft.anamnesis.keluhanUtama} />

      {/* Sign-off */}
      <Card className="border-2 border-brand/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold">Examining Doctor's Signature</h3>
            <p className="text-sm text-neutral-500">
              By signing, the doctor attests review of this record; human review alone does not establish clinical validation of Panacea's underlying capability.
            </p>
          </div>
          <Button onClick={sign} disabled={!canEditExam || (Boolean(draft.signedBy) && !dirty)}>
            <IconCheck size={16} />
            {draft.signedBy ? 'Re-sign' : `Sign as ${acc?.name || state.settings.doctorName}`}
          </Button>
        </div>
        {draft.signedAt && (statusTinjauRekam(draft) === 'signed' ? (() => {
          const maturity = clinicalClaimMaturity({ clinicianReviewed: true })
          return (
            <div className="mt-2 text-xs text-brand-dark" data-status-tanda-tangan="signed" data-clinical-claim-maturity={maturity}>
              <p>✓ Server-confirmed signature by {draft.signedBy} on {new Date(draft.signedAt).toLocaleString('en-US')} · {clinicalClaimLabel(maturity)}</p>
              <p className="mt-1 text-neutral-500">{clinicalClaimDisclosure(maturity)}</p>
            </div>
          )
        })() : (
          <p className="mt-2 text-xs text-amber-700" data-status-tanda-tangan="pending">
            Signature pending — not yet confirmed by the server, so it does not count as signed.
          </p>
        ))}
        <KunjunganEmr record={draft} dirty={dirty} klinisi={canEditExam} />
        {(acc?.role === 'dokter' || acc?.isOwner) && <TerbitkanKodeTaut patientId={activePatient.id} />}
      </Card>
    </div>
  )
}

// Status terstruktur per sistem: klinisi menandai Normal / Finding / Not examined.
// Tanda ini mengalahkan heuristik teks di EMR, Clinical dan Body Exposure.
const PILIHAN_STATUS: { v: StatusSistemFisik; label: string; on: string }[] = [
  { v: 'normal', label: 'Normal', on: 'bg-brand text-white' },
  { v: 'abnormal', label: 'Finding', on: 'bg-red-600 text-white' },
  { v: 'not-examined', label: 'Not examined', on: 'bg-neutral-600 text-white' },
]
function StatusSistemEditor({ value, findings, onChange }: { value: Record<string, StatusSistemFisik>; findings: SystemFinding[]; onChange: (v: Record<string, StatusSistemFisik>) => void }) {
  return (
    <fieldset className="rounded-xl border border-neutral-200 p-3" data-status-sistem-editor>
      <legend className="px-1 text-xs font-semibold text-neutral-600">Mark each system (overrides reading the free text)</legend>
      <ul className="divide-y divide-neutral-100">
        {BODY_SYSTEMS.map((sys) => {
          const kini = value[sys.key]
          const heuristik = !kini ? findings.find((f) => f.key === sys.key) : undefined
          return (
            <li key={sys.key} className="flex flex-wrap items-center justify-between gap-2 py-1.5" data-sistem={sys.key}>
              <span className="min-w-[5.5rem] text-sm font-semibold">{sys.label}
                {heuristik && heuristik.status !== 'unchecked' && <span className="block text-[10px] font-normal text-neutral-500">text suggests: {heuristik.status === 'abnormal' ? 'finding' : heuristik.status}</span>}
              </span>
              <span className="flex gap-1" role="group" aria-label={`${sys.label} status`}>
                {PILIHAN_STATUS.map((o) => (
                  <button key={o.v} type="button" aria-pressed={kini === o.v}
                    onClick={() => { const n = { ...value }; if (kini === o.v) delete n[sys.key]; else n[sys.key] = o.v; onChange(n) }}
                    className={`min-h-9 rounded-lg px-2.5 text-xs font-bold ${kini === o.v ? o.on : 'border border-neutral-200 text-neutral-600'}`}>
                    {o.label}
                  </button>
                ))}
              </span>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

/** Suntingan manual menghapus cap/deklarasi kolom itu: server mencap ulang dari penulis. */
function tanpaDeklarasi(a: EMRRecord['asalIsian'], kunci: string) {
  if (!a?.[kunci]) return a
  const { [kunci]: _hapus, ...sisa } = a
  return sisa
}

function LencanaAsal({ asal }: { asal?: { asal: 'AI' | 'Dokter' | 'Pengguna' } }) {
  const l = labelAsalIsian(asal)
  return <span className={`ml-1.5 text-[10px] font-semibold ${asal?.asal === 'Dokter' ? 'text-brand-dark' : asal ? 'text-amber-700' : 'text-neutral-400'}`} data-asal-isian={asal?.asal ?? 'unknown'}>{l}</span>
}

function ExamField({
  label,
  value,
  onChange,
  rows,
  asal,
}: {
  label: string
  /** undefined = kolom kosong (tanpa lencana); null = terisi tanpa cap asal. */
  asal?: { asal: 'AI' | 'Dokter' | 'Pengguna' } | null
  value: string
  onChange: (v: string) => void
  rows: number
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
        {label}
        {asal !== undefined && <LencanaAsal asal={asal ?? undefined} />}
      </label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder="Enter physical examination findings…"
        className="w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
      />
    </div>
  )
}

// Diagnosis Utama (ICD-10) — searchable picker with one-tap AI auto-match.
function DiagnosisPicker({ value, aiText, onChange }: {
  value?: { code: string; title: string; chapter?: string; source?: 'AI' | 'Dokter' }
  aiText: string
  onChange: (d: { code: string; title: string; chapter?: string; source?: 'AI' | 'Dokter' } | undefined) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const results = searchICD(q, 24)

  function choose(c: ICDCode, source: 'AI' | 'Dokter') {
    onChange({ code: c.code, title: c.id, chapter: c.chapter, source })
    setQ('')
    setOpen(false)
  }
  function autoMatch() {
    const m = matchICD(aiText)
    if (m) choose(m, 'AI')
    else { setQ(aiText.slice(0, 24)); setOpen(true) }
  }

  return (
    <div className="mb-4 rounded-xl border-2 border-brand/20 bg-brand-50/40 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wide text-brand-dark">🩺 Primary Diagnosis (ICD-10)</div>
        <button onClick={autoMatch} className="rounded-full bg-brand px-3 py-1 text-[11px] font-bold text-ink hover:bg-brand-dark">
          ✨ Match AI Suggestion
        </button>
      </div>

      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
          <div className="min-w-0">
            <span className="font-mono text-sm font-extrabold text-brand-dark">ICD-10 {value.code}</span>
            {icd11(value.code) && <span className="ml-2 font-mono text-[11px] font-bold text-neutral-500">· ICD-11 {icd11(value.code)}</span>}
            <span className="ml-2 text-sm font-bold">{value.title}</span>
            {value.chapter && <span className="ml-2 text-[11px] text-neutral-500">· {value.chapter}</span>}
            <span className="ml-2 text-[10px] font-semibold text-neutral-500">({value.source === 'AI' ? 'AI suggestion' : 'doctor selection'})</span>
          </div>
          <button onClick={() => { onChange(undefined); setOpen(true) }} className="shrink-0 text-xs font-semibold text-accent hover:underline">Change</button>
        </div>
      ) : (
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          placeholder="Search diagnosis / ICD-10 code… (e.g. hypertension, J18, diabetes)"
          className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      )}

      {open && !value && (
        <div className="mt-2 max-h-60 overflow-y-auto rounded-lg border border-neutral-200 bg-white">
          {results.length === 0 && <p className="p-3 text-sm text-neutral-500">No matching codes found.</p>}
          {results.map((c) => (
            <button
              key={c.code}
              onClick={() => choose(c, 'Dokter')}
              className="flex w-full items-center gap-2 border-b border-neutral-50 px-3 py-2 text-left text-sm last:border-0 hover:bg-brand-50"
            >
              <span className="w-16 shrink-0 font-mono text-xs font-bold text-brand-dark">{c.code}</span>
              <span className="min-w-0 flex-1 truncate">{c.id}</span>
              {icd11(c.code) && <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-neutral-500">11: {icd11(c.code)}</span>}
              <span className="hidden shrink-0 text-[10px] text-neutral-500 sm:inline">{c.chapter}</span>
            </button>
          ))}
        </div>
      )}
      <Prosa kelas="mt-1.5 text-[10px] text-neutral-500">ICD-10 standard (used by SATUSEHAT/BPJS) with ICD-11 equivalents for common diagnoses. The final principal diagnosis is still set and signed by the doctor.</Prosa>
    </div>
  )
}

// Doctor-side view of the patient's self-logged daily TTV (chronic follow-up).
function ChronicSummary({ vitals, conditions }: { vitals: VitalSign[]; conditions: string[] }) {
  if (vitals.length === 0) return null
  const latest = vitals[vitals.length - 1]
  const evals = evaluateVitals(latest, conditions)
  const status = overallStatus(evals)
  return (
    <Card>
      <SectionTitle
        icon={<IconShield size={18} />}
        title="Chronic Condition Monitoring (Vitals Follow-Up)"
        subtitle="Patient's daily self-logged vitals — evaluated against chronic condition targets"
        right={<Badge tone={status === 'alert' ? 'critical' : status === 'warn' ? 'high' : 'brand'}>{STATUS_LABEL[status]}</Badge>}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {evals.map((e) => (
          <div key={e.label} className="rounded-xl border p-3" style={{ borderColor: STATUS_COLOR[e.status] + '55', background: STATUS_COLOR[e.status] + '0f' }}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{e.label}</div>
            <div className="text-xl font-extrabold" style={{ color: STATUS_COLOR[e.status] }}>{e.value} <span className="text-[11px] font-medium text-neutral-500">{e.unit}</span></div>
            <div className="text-[10px] text-neutral-500">Target {e.target}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-neutral-500">{vitals.length} entries · last logged {new Date(latest.takenAt).toLocaleString('en-US')}</p>
    </Card>
  )
}

function EducationCard({ diagnosis }: { diagnosis: string }) {
  const { state, activePatient, saveEducation } = useStore()
  const sheet = state.education[activePatient.id]
  const [busy, setBusy] = useState(false)
  const [eduError, setEduError] = useState('')
  const subscribed = state.subscription.plan !== 'none'

  async function gen() {
    setBusy(true)
    setEduError('')
    try {
      if (!backendEnabled) {
        throw new Error('AI patient education is unavailable while AI is off. Continue with manual clinical documentation; no fabricated draft was created.')
      }
      const health = await api.health()
      if (health.features?.ai !== true) {
        throw new Error('AI patient education is unavailable while AI is off. Continue with manual clinical documentation; no fabricated draft was created.')
      }
      const vitals = state.vitals[activePatient.id] ?? []
      const s = await generateEducation(
        state.settings,
        {
          patient: activePatient,
          latestVitals: vitals[vitals.length - 1],
          supportive: state.supportive[activePatient.id] ?? [],
        },
        diagnosis,
      )
      saveEducation(activePatient.id, s)
    } catch (err) {
      setEduError(err instanceof Error ? err.message : 'AI education unavailable. Continue with manual clinical documentation.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <SectionTitle
        icon={<IconBook size={18} />}
        title="Patient Education — Brief & In-Depth"
        subtitle="So the patient understands their condition and how to look after their health"
        right={
          <Button onClick={gen} disabled={busy}>
            <IconSparkle size={16} /> {busy ? 'Generating…' : sheet ? 'Regenerate' : 'Create Patient Education'}
          </Button>
        }
      />
      {eduError && (
        <p role="alert" className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          {eduError}
        </p>
      )}
      {!subscribed && (
        <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-700">
          Automatic education generation is included in the subscription. You can still try it here.
        </div>
      )}
      {!sheet ? (
        <p className="text-sm text-neutral-500">
          No education sheet yet. Press the button above to generate patient education about{' '}
          <b>{diagnosis || 'diagnosis'}</b>.
        </p>
      ) : (
        <EducationDeck sheet={sheet} />
      )}
    </Card>
  )
}

// Presentation-style education deck — few words, high impact (international slide feel).
function EducationDeck({ sheet }: { sheet: import('../../lib/types').EducationSheet }) {
  return (
    <div className="space-y-4">
      {/* Hero slide */}
      <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#00BF63] to-[#0b7a4b] p-6 text-white">
        <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/70">Patient Education</div>
        <h3 className="mt-1 text-2xl font-extrabold leading-tight">{sheet.diagnosis}</h3>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/90">{sheet.ringkas}</p>
      </div>

      {/* Key actions — 1·2·3 cards */}
      <div>
        <div className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-500">
          Steps to Stay Healthy
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sheet.caraMenjaga.slice(0, 6).map((c, i) => (
            <div key={i} className="rounded-2xl border border-neutral-100 p-4">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-base font-extrabold text-brand-dark">
                {i + 1}
              </div>
              <p className="mt-2 text-sm font-medium leading-snug">{c}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Red flags strip */}
      <div className="rounded-2xl border-2 border-accent/20 bg-red-50/40 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-bold text-accent">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-accent text-white">!</span>
          Warning Signs — Seek Care Immediately
        </div>
        <div className="flex flex-wrap gap-2">
          {sheet.tandaBahaya.map((c, i) => (
            <span key={i} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 ring-1 ring-accent/20">
              {c}
            </span>
          ))}
        </div>
      </div>

      {/* Deep-dive, collapsed by default */}
      <details className="rounded-2xl border border-neutral-100 p-4">
        <summary className="cursor-pointer text-sm font-bold text-neutral-700">
          In-depth explanation (optional)
        </summary>
        <p className="mt-2 text-sm leading-relaxed text-neutral-600">{sheet.mendalam}</p>
      </details>

      {(() => {
        const maturity = clinicalClaimMaturity()
        return (
          <p className="text-[11px] text-neutral-500" data-clinical-claim-maturity={maturity}>
            Generated {new Date(sheet.generatedAt).toLocaleString('en-US')} · AI-generated draft · {clinicalClaimDisclosure(maturity)}
          </p>
        )
      })()}
    </div>
  )
}

function EmptyEMR({ canStartManual, onStartManual }: { canStartManual: boolean; onStartManual: () => void }) {
  return (
    <Card className="mx-auto max-w-md text-center">
      <IconEMR size={40} className="mx-auto text-brand" />
      <h3 className="mt-3 text-lg font-bold">No medical record yet</h3>
      <p className="mt-1 text-sm text-neutral-500">
        Start a manual SOAP note directly (works even when AI is offline), or open <b>AI Chatbot</b> when authorized AI is available.
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        {canStartManual && (
          <button
            type="button"
            data-start-manual-soap
            onClick={onStartManual}
            className="inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-dark"
          >
            Start manual SOAP note
          </button>
        )}
        <Link to="/chatbot" className="inline-block">
          <Button variant={canStartManual ? 'outline' : 'primary'}>Open AI Chatbot</Button>
        </Link>
      </div>
    </Card>
  )
}
