import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { API_BASE } from '../../lib/api'
import { Prosa } from '../../components/ui/Prosa'
import { useStore } from '../../lib/store'
import { AuthorityPanel, AuthorizationNote, EMPTY_RESOURCES, READINESS_ITEMS, RESOURCE_ITEMS, TickForm, WHO_STAGES, parseAuthorization, reasonText, resourcePayload, surgeryErrorText, type WhoStage } from '../../domains/surgical-authority'
import { OrderAllergyPanel } from '../../components/clinical/OrderAllergyPanel'
import { EMPTY_ORDER_ALLERGY, orderAllergyFields, orderRefusalText, withRefusal } from '../../domains/clinical/orderAllergy'
import {
  buildIcePreConsultationSummary,
  CANONICAL_CONDITION_EXPLANATIONS,
  evaluateSharedDecisionMaking,
  evaluateTeachBackCheck,
  EXPLANATION_LEVEL_META,
  getExplainabilityCoverage,
  renderDiseaseExplanationAtLevel,
  type ExplanationLevel,
  type TeachBackItem,
} from '../../domains/clinical/humanUnderstandingEngine'

type HubTab = 'understanding' | 'gateway' | 'queue' | 'orders' | 'surgery' | 'publishing' | 'my_services'

/** Exact 11 QueueDepartment slugs exposed by server/src/modules/orchestration/bookingQueueEngine.ts */
const QUEUE_DEPARTMENTS = [
  { id: 'emergency_igd', label: 'Emergency (IGD)' },
  { id: 'registration', label: 'Registration' },
  { id: 'gp_clinic', label: 'GP Polyclinic' },
  { id: 'specialist_clinic', label: 'Specialist Polyclinic' },
  { id: 'laboratory', label: 'Laboratory' },
  { id: 'radiology', label: 'Radiology' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'payment', label: 'Payment / BPJS Cashier' },
  { id: 'procedures', label: 'Procedures' },
  { id: 'rehabilitation', label: 'Rehabilitation' },
  { id: 'discharge', label: 'Discharge' },
] as const

interface VerifiedProvider {
  readonly providerId: string
  readonly organizationId: string
  readonly name: string
  readonly specialty: string
  readonly subspecialty?: string
  readonly verificationStatus: 'str_sip_verified' | 'unverified_directory'
  readonly strVerified: boolean
  readonly sipActiveAtFacility: boolean
  readonly modalities: readonly ('in_person' | 'teleconsultation')[]
  readonly authorizedFeeIdr: number | null
  readonly feeAuthorized: boolean
}

interface ExclusiveSlot {
  readonly slotId: string
  readonly organizationId: string
  readonly providerId: string
  readonly serviceCategory: string
  readonly startsAtIso: string
  readonly endsAtIso: string
  readonly capacity: number
}

interface AppointmentRecord {
  readonly appointmentId: string
  readonly slotId: string
  readonly organizationId: string
  readonly providerId: string
  readonly patientUserId: string
  readonly serviceCategory: string
  readonly state: string
  readonly paymentRequired: boolean
  readonly paymentVerified: boolean
  readonly holdExpiresAtMs: number | null
}

interface PublicQueueBoard {
  readonly organizationId: string
  readonly department: string
  readonly currentServingTicketId?: string | null
  readonly currentServingTicketCode: string | null
  readonly waitingTicketCodes: readonly string[]
  readonly waitingCount: number
  readonly etaStatus: 'measured' | 'insufficient_samples'
  readonly etaMinMinutes: number | null
  readonly etaMaxMinutes: number | null
  readonly measuredSampleCount: number
  readonly lastUpdatedAtIso: string
}

interface InterdepartmentalTask {
  readonly taskId: string
  readonly episodeId: string
  readonly encounterId: string
  readonly patientUserId: string
  readonly orderType: string
  readonly sourceDepartment: string
  readonly destinationDepartment: string
  readonly description: string
  readonly state: string
  readonly priority: string
  readonly proposedByAi: boolean
  readonly resultSummary?: string
  readonly criticalValue?: boolean
  readonly allergyCheck?: { readonly known: readonly string[]; readonly statement: string; readonly note?: string }
}

interface DepartmentHandover {
  readonly handoverId: string
  readonly episodeId: string
  readonly encounterId: string
  readonly patientUserId: string
  readonly fromDepartment: string
  readonly toDepartment: string
  readonly sbarSummary: string
  readonly state: string
  readonly updatedAtMs: number
}

interface SurgicalCase {
  readonly caseId: string
  readonly organizationId: string
  readonly patientUserId: string
  readonly procedureName: string
  readonly operatingRoomId: string
  readonly surgeonUserId: string
  readonly anesthesiologistUserId: string
  readonly startMs: number
  readonly endMs: number
  readonly priority: 'elective' | 'urgent' | 'emergency'
  readonly status: string
  readonly authorization?: unknown
  readonly readiness: {
    readonly preopWorkupComplete: boolean
    readonly anesthesiaCleared: boolean
    readonly informedConsentSigned: boolean
    readonly whoSignInComplete: boolean
  }
  readonly whoChecklist?: {
    readonly signIn: { readonly completed: boolean }
    readonly timeOut: { readonly completed: boolean }
    readonly signOut: { readonly completed: boolean }
    readonly complianceStatus: 'INCOMPLETE' | 'SIGN_IN_COMPLETE' | 'TIME_OUT_COMPLETE' | 'FULL_3STAGE_WHO_COMPLETE'
  }
}

interface EmergencyProposal {
  readonly proposalId: string
  readonly affectedConfirmedCaseIds: readonly string[]
  readonly confirmed: boolean
  readonly emergencyCaseInput: {
    readonly procedureName: string
    readonly operatingRoomId: string
    readonly startMs: number
    readonly endMs: number
  }
}

interface ManuscriptRecord {
  readonly manuscriptId: string
  readonly authorUserId: string
  readonly title: string
  readonly licenseType: 'CC-BY-4.0' | 'CC0-1.0' | 'ALL_RIGHTS_RESERVED_LICENSED' | 'UNLICENSED_THIRD_PARTY'
  readonly distributionRightsAuthorized: boolean
  readonly priceIdr: number
  readonly state: string
  readonly reviews: ReadonlyArray<{
    readonly reviewId: string
    readonly reviewerRole: string
    readonly strSipVerified: boolean
    readonly recommendation: string
  }>
}

interface MyServicesPayload {
  readonly appointments: readonly AppointmentRecord[]
  readonly queueTickets: ReadonlyArray<{
    readonly ticketId: string
    readonly ticketCode: string
    readonly department: string
    readonly status: string
    readonly esiLevel: number
  }>
  readonly careTasks: readonly InterdepartmentalTask[]
  readonly handovers: readonly DepartmentHandover[]
  readonly surgicalCases: readonly SurgicalCase[]
}

function readBearerToken(): string | null {
  try {
    return localStorage.getItem('pmd-token')
  } catch {
    return null
  }
}

async function orchestrationFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = readBearerToken()
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const code = typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : `http_${res.status}`
    throw Object.assign(new Error(code), { authorization: (data as { authorization?: unknown }).authorization, body: data as Record<string, unknown> })
  }
  return data as T
}

/** Alasan penolakan disebut satu per satu, supaya orang tahu apa yang harus diperbaiki. */
function surgeryFailure(err: unknown): string {
  const teks = surgeryErrorText(err instanceof Error ? err.message : 'unknown')
  const sebab = parseAuthorization((err as { authorization?: unknown } | null)?.authorization)?.reasons.map(reasonText) ?? []
  return sebab.length ? `${teks} ${sebab.join('. ')}.` : teks
}

interface PreConsultationIntakeRow {
  id: string
  visitLabel: string
  status: 'open' | 'submitted' | 'revoked'
  createdAt: string
  shareToken: string
  expiresAt: string
  submission?: {
    at: string
    redFlags: string[]
    answeredPrompts: number
    answers: { reason: string; ideas?: string; concerns?: string; expectations?: string; functionalImpact?: string }
  }
}

const DEFAULT_SDM_OPTIONS = [
  {
    optionId: 'lifestyle_plus_firstline',
    label: 'Structured lifestyle + guideline first-line therapy',
    baselineRiskPer100: 18,
    interventionRiskPer100: 11,
    harmRiskPer100: 3,
    horizonYears: 5,
    dailyBurdenSummary: '1 oral tablet daily + 150 min/week moderate activity + routine labs every 3–6 months.',
    costBurdenSummary: 'Covered by national formulary / generic tier; confirm institutional tariff before checkout.',
  },
  {
    optionId: 'lifestyle_monitoring_only',
    label: 'Structured lifestyle & active surveillance only',
    baselineRiskPer100: 18,
    interventionRiskPer100: 15,
    harmRiskPer100: 0.5,
    horizonYears: 5,
    dailyBurdenSummary: 'Daily nutrition & movement tracking + home measurement log; re-evaluate in 3 months.',
    costBurdenSummary: 'No medication cost; follow-up visit and laboratory monitoring still apply.',
  },
] as const

const NEXT_HANDOVER_STATE: Record<string, string | null> = {
  SENT: 'RECEIVED',
  RECEIVED: 'ACKNOWLEDGED',
  ACKNOWLEDGED: 'ACCEPTED',
  ACCEPTED: 'ACTIONED',
  ACTIONED: null,
}

export function ServiceOrchestrationHub() {
  const { account } = useStore()
  const [tab, setTab] = useState<HubTab>('understanding')

  // Role gates strictly mirrored to server/src/modules/orchestration/httpRoutes.ts (admin excluded from clinical staff)
  const accountRole = String(account?.role ?? '')
  const isDoctor = accountRole === 'dokter'
  const isClinicalStaff = accountRole === 'dokter' || accountRole === 'perawat' || accountRole === 'lab'
  const isVerifier = accountRole === 'verifikator' || accountRole === 'dokter'
  const isOwner = accountRole === 'owner'

  // Gateway & Atomic Exclusive Slot Reservation state
  const [providers, setProviders] = useState<readonly VerifiedProvider[]>([])
  const [slots, setSlots] = useState<readonly ExclusiveSlot[]>([])
  const [directoryError, setDirectoryError] = useState<string | null>(null)
  const [slotId, setSlotId] = useState('')
  const [emergencyBypass, setEmergencyBypass] = useState(false)
  const [bookingBusy, setBookingBusy] = useState(false)
  const [bookingNotice, setBookingNotice] = useState<string | null>(null)
  const [activeAppointment, setActiveAppointment] = useState<AppointmentRecord | null>(null)

  // Live Queue state
  const [department, setDepartment] = useState<string>('emergency_igd')
  const [queueBoard, setQueueBoard] = useState<PublicQueueBoard | null>(null)
  const [queueError, setQueueError] = useState<string | null>(null)
  const [queueNotice, setQueueNotice] = useState<string | null>(null)
  const [queueLoading, setQueueLoading] = useState(false)
  const [checkinEsi, setCheckinEsi] = useState<1 | 2 | 3 | 4 | 5>(4)

  // Interdepartmental Orders & SBAR Handovers state
  const [orders, setOrders] = useState<readonly InterdepartmentalTask[]>([])
  const [handovers, setHandovers] = useState<readonly DepartmentHandover[]>([])
  const [orderPatientId, setOrderPatientId] = useState('')
  const [orderEpisodeId, setOrderEpisodeId] = useState('')
  const [orderType, setOrderType] = useState<'lab' | 'radiology' | 'pharmacy' | 'procedure' | 'referral' | 'surgery'>('lab')
  const [orderDestination, setOrderDestination] = useState('laboratory')
  const [orderDescription, setOrderDescription] = useState('')
  const [orderAiProposed, setOrderAiProposed] = useState(false)
  const [orderAllergy, setOrderAllergy] = useState(EMPTY_ORDER_ALLERGY)
  const [sbarSummary, setSbarSummary] = useState('')
  const [orderNotice, setOrderNotice] = useState<string | null>(null)

  // Surgery & OR Readiness state
  const [surgicalCases, setSurgicalCases] = useState<readonly SurgicalCase[]>([])
  const [emergencyProposals, setEmergencyProposals] = useState<readonly EmergencyProposal[]>([])
  const [surgeryError, setSurgeryError] = useState<string | null>(null)
  const [surgeryNotice, setSurgeryNotice] = useState<string | null>(null)
  const [surgPatientId, setSurgPatientId] = useState('')
  const [surgProcedure, setSurgProcedure] = useState('')
  const [surgRoomId, setSurgRoomId] = useState('OR-1')
  const [surgSurgeonId, setSurgSurgeonId] = useState('')
  const [surgAnesthId, setSurgAnesthId] = useState('')
  const [surgPriority, setSurgPriority] = useState<'elective' | 'urgent' | 'emergency'>('elective')
  const [surgResources, setSurgResources] = useState<readonly string[]>(EMPTY_RESOURCES)
  const [surgReason, setSurgReason] = useState('')
  const [surgeryForm, setSurgeryForm] = useState<string | null>(null)

  // Scientific Verifier & Publishing state
  const [manuscripts, setManuscripts] = useState<readonly ManuscriptRecord[]>([])
  const [pubError, setPubError] = useState<string | null>(null)
  const [pubNotice, setPubNotice] = useState<string | null>(null)
  const [msTitle, setMsTitle] = useState('')
  const [msLicense, setMsLicense] = useState<ManuscriptRecord['licenseType']>('CC-BY-4.0')
  const [msRightsAuthorized, setMsRightsAuthorized] = useState(true)
  const [msPriceText, setMsPriceText] = useState('0')
  const [reviewNotes, setReviewNotes] = useState('')

  // My Services state
  const [myServices, setMyServices] = useState<MyServicesPayload | null>(null)
  const [myServicesError, setMyServicesError] = useState<string | null>(null)

  // Human Understanding (ICE + 6-Level + SDM + Teach-Back) state
  const [verbatim, setVerbatim] = useState('')
  const [ideas, setIdeas] = useState('')
  const [concerns, setConcerns] = useState('')
  const [expectations, setExpectations] = useState('')
  const [functionalImpact, setFunctionalImpact] = useState('')
  const [redFlagsText, setRedFlagsText] = useState('')

  // Stage 1 of the four-stage companion: the patient writes this before the
  // visit, from a link with no account (src/pages/clinical/IntakePraKonsultasi).
  // Until now these five fields could only be typed here, by the clinician,
  // from memory of what the patient said — which is the opposite of preserving
  // the patient's own words. Loading an answered intake fills the same fields
  // with what the patient actually wrote. Server: /api/pre-consultation.
  const [intakes, setIntakes] = useState<PreConsultationIntakeRow[]>([])
  const [intakeLabel, setIntakeLabel] = useState('')
  const [intakeNote, setIntakeNote] = useState('')
  const [intakeLink, setIntakeLink] = useState<string | null>(null)
  const [intakeNotice, setIntakeNotice] = useState<string | null>(null)

  const refreshIntakes = useCallback(async () => {
    try {
      const r = await orchestrationFetch<{ intakes: PreConsultationIntakeRow[] }>('/api/pre-consultation/intakes')
      setIntakes(r.intakes ?? [])
    } catch (err) {
      setIntakeNotice(`Daftar intake tidak bisa dimuat: ${err instanceof Error ? err.message : 'gagal'}`)
    }
  }, [])

  const openIntake = useCallback(async () => {
    if (!intakeLabel.trim()) return
    try {
      const r = await orchestrationFetch<{ intake: PreConsultationIntakeRow; sharePath: string }>('/api/pre-consultation/intakes', {
        method: 'POST',
        body: JSON.stringify({ visitLabel: intakeLabel.trim(), ...(intakeNote.trim() ? { clinicianNote: intakeNote.trim() } : {}) }),
      })
      setIntakeLink(`${window.location.origin}${r.sharePath}`)
      setIntakeNotice(null)
      setIntakeLabel(''); setIntakeNote('')
      await refreshIntakes()
    } catch (err) {
      const code = err instanceof Error ? err.message : 'gagal'
      setIntakeNotice(code === 'identifier_in_text'
        ? 'Label kunjungan tidak boleh memuat nomor telepon, email atau nomor identitas. Tautan ini sengaja tidak menyimpan identitas pasien.'
        : `Intake tidak dibuat: ${code}`)
    }
  }, [intakeLabel, intakeNote, refreshIntakes])

  const revokeIntake = useCallback(async (id: string) => {
    try {
      await orchestrationFetch(`/api/pre-consultation/intakes/${id}/revoke`, { method: 'POST' })
      await refreshIntakes()
    } catch (err) {
      setIntakeNotice(`Pencabutan gagal: ${err instanceof Error ? err.message : 'gagal'}`)
    }
  }, [refreshIntakes])

  // The patient's words go into the ICE fields unchanged. Red flags come from
  // the server's match on those same words, so the brief below is built from
  // one list, not a second one kept in the browser.
  const loadIntakeIntoIce = useCallback((row: PreConsultationIntakeRow) => {
    const a = row.submission?.answers
    if (!a) return
    setVerbatim(a.reason)
    setIdeas(a.ideas ?? '')
    setConcerns(a.concerns ?? '')
    setExpectations(a.expectations ?? '')
    setFunctionalImpact(a.functionalImpact ?? '')
    setRedFlagsText((row.submission?.redFlags ?? []).join(', '))
    setIntakeNotice(`Jawaban pasien dari "${row.visitLabel}" dimuat apa adanya ke bagian 1.`)
  }, [])
  const [conditionId, setConditionId] = useState<string>(CANONICAL_CONDITION_EXPLANATIONS[0].id)
  const [explanationLevel, setExplanationLevel] = useState<ExplanationLevel>('level2_patient_actionable')
  const [teachBack, setTeachBack] = useState<TeachBackItem[]>([
    { domain: 'diagnosis_clarity', patientRestatement: '', confirmedClear: false },
    { domain: 'medication_plan', patientRestatement: '', confirmedClear: false },
    { domain: 'red_flag_action', patientRestatement: '', confirmedClear: false },
    { domain: 'followup_plan', patientRestatement: '', confirmedClear: false },
  ])

  const iceSummary = useMemo(
    () =>
      buildIcePreConsultationSummary({
        patientVerbatim: verbatim,
        ideas,
        concerns,
        expectations,
        functionalImpact,
        dailyLifeGoals: expectations.trim() ? [expectations.trim()] : [],
        barriers: [],
        redFlagSymptoms: redFlagsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    [verbatim, ideas, concerns, expectations, functionalImpact, redFlagsText],
  )

  const explanation = useMemo(
    () => renderDiseaseExplanationAtLevel(conditionId, explanationLevel),
    [conditionId, explanationLevel],
  )
  const coverage = useMemo(() => getExplainabilityCoverage(), [])
  const sdmEvaluated = useMemo(() => evaluateSharedDecisionMaking(DEFAULT_SDM_OPTIONS), [])
  const teachBackEval = useMemo(() => evaluateTeachBackCheck(teachBack), [teachBack])

  const loadDirectory = useCallback(async () => {
    setDirectoryError(null)
    try {
      const [provRes, slotRes] = await Promise.all([
        orchestrationFetch<{ providers: VerifiedProvider[] }>('/api/orchestration/providers'),
        orchestrationFetch<{ slots: ExclusiveSlot[] }>('/api/orchestration/slots'),
      ])
      setProviders(provRes.providers ?? [])
      setSlots(slotRes.slots ?? [])
    } catch (err) {
      setDirectoryError(err instanceof Error ? err.message : 'directory_unavailable')
    }
  }, [])

  const loadQueue = useCallback(async (dept: string) => {
    setQueueLoading(true)
    setQueueError(null)
    try {
      const res = await orchestrationFetch<{ board: PublicQueueBoard }>(`/api/orchestration/queues/${encodeURIComponent(dept)}`)
      setQueueBoard(res.board)
    } catch (err) {
      setQueueBoard(null)
      setQueueError(err instanceof Error ? err.message : 'queue_unavailable')
    } finally {
      setQueueLoading(false)
    }
  }, [])

  const loadOrdersAndHandovers = useCallback(async () => {
    try {
      const [ordRes, hoRes] = await Promise.all([
        orchestrationFetch<{ orders: InterdepartmentalTask[] }>('/api/orchestration/orders'),
        orchestrationFetch<{ handovers: DepartmentHandover[] }>('/api/orchestration/handovers'),
      ])
      setOrders(ordRes.orders ?? [])
      setHandovers(hoRes.handovers ?? [])
    } catch {
      // Unauthenticated sessions are handled honestly via inline notice
    }
  }, [])

  const loadSurgeries = useCallback(async () => {
    setSurgeryError(null)
    try {
      const res = await orchestrationFetch<{ cases: SurgicalCase[]; proposals: EmergencyProposal[] }>('/api/orchestration/surgeries')
      setSurgicalCases(res.cases ?? [])
      setEmergencyProposals(res.proposals ?? [])
    } catch (err) {
      setSurgeryError(err instanceof Error ? err.message : 'surgeries_unavailable')
    }
  }, [])

  const loadManuscripts = useCallback(async () => {
    setPubError(null)
    try {
      const res = await orchestrationFetch<{ manuscripts: ManuscriptRecord[] }>('/api/orchestration/manuscripts')
      setManuscripts(res.manuscripts ?? [])
    } catch (err) {
      setPubError(err instanceof Error ? err.message : 'manuscripts_unavailable')
    }
  }, [])

  const loadMyServices = useCallback(async () => {
    setMyServicesError(null)
    try {
      const data = await orchestrationFetch<MyServicesPayload>('/api/orchestration/my-services')
      setMyServices(data)
    } catch (err) {
      setMyServices(null)
      setMyServicesError(err instanceof Error ? err.message : 'services_unavailable')
    }
  }, [])

  useEffect(() => {
    if (tab === 'gateway') void loadDirectory()
    if (tab === 'queue') void loadQueue(department)
    if (tab === 'orders') void loadOrdersAndHandovers()
    if (tab === 'surgery') void loadSurgeries()
    if (tab === 'publishing') void loadManuscripts()
    if (tab === 'my_services') void loadMyServices()
  }, [tab, department, loadDirectory, loadQueue, loadOrdersAndHandovers, loadSurgeries, loadManuscripts, loadMyServices])

  const reserveSlotAtomically = async () => {
    if (!slotId.trim()) {
      setBookingNotice('Select or enter a verified institutional Slot ID before reserving.')
      return
    }
    setBookingBusy(true)
    setBookingNotice(null)
    try {
      const res = await orchestrationFetch<{ appointment: AppointmentRecord; idempotentReplay?: boolean }>(
        '/api/orchestration/slots/reserve',
        {
          method: 'POST',
          body: JSON.stringify({
            slotId: slotId.trim(),
            idempotencyKey: `reserve-${slotId.trim()}-${Date.now()}`,
            isEmergency: emergencyBypass,
          }),
        },
      )
      setActiveAppointment(res.appointment)
      setBookingNotice(
        `Slot reserved (${res.appointment.appointmentId}) · state: ${res.appointment.state}${res.idempotentReplay ? ' (idempotent replay)' : ''}.`,
      )
    } catch (err) {
      setBookingNotice(`Slot reservation declined: ${err instanceof Error ? err.message : 'unavailable'}`)
    } finally {
      setBookingBusy(false)
    }
  }

  const transitionActiveAppointment = async (nextState: 'CONFIRMED' | 'CHECKED_IN' | 'RESCHEDULED' | 'NO_SHOW' | 'CANCELLED') => {
    if (!activeAppointment) return
    setBookingBusy(true)
    setBookingNotice(null)
    try {
      const res = await orchestrationFetch<{ appointment: AppointmentRecord }>(
        `/api/orchestration/appointments/${encodeURIComponent(activeAppointment.appointmentId)}/transition`,
        {
          method: 'POST',
          body: JSON.stringify({ nextState }),
        },
      )
      setActiveAppointment(res.appointment)
      setBookingNotice(`Appointment ${res.appointment.appointmentId} transitioned to ${res.appointment.state}.`)
    } catch (err) {
      setBookingNotice(`Transition blocked: ${err instanceof Error ? err.message : 'transition_denied'}`)
    } finally {
      setBookingBusy(false)
    }
  }

  const checkInToQueue = async () => {
    setQueueNotice(null)
    setQueueError(null)
    try {
      const res = await orchestrationFetch<{ ticket: { ticketCode: string; department: string; esiLevel: number } }>(
        `/api/orchestration/queues/${encodeURIComponent(department)}/checkin`,
        {
          method: 'POST',
          body: JSON.stringify({
            appointmentId: activeAppointment?.appointmentId,
            esiLevel: isClinicalStaff ? checkinEsi : undefined,
          }),
        },
      )
      setQueueNotice(`Checked in · Ticket ${res.ticket.ticketCode} (ESI ${res.ticket.esiLevel}) issued for ${res.ticket.department}.`)
      await loadQueue(department)
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'checkin_denied')
    }
  }

  const runStaffQueueAction = async (action: 'call_next' | 'start_service' | 'complete_service' | 'recall') => {
    setQueueError(null)
    try {
      await orchestrationFetch(`/api/orchestration/queues/${encodeURIComponent(department)}/staff-action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action !== 'call_next' && queueBoard?.currentServingTicketId
            ? { ticketId: queueBoard.currentServingTicketId }
            : {}),
        }),
      })
      await loadQueue(department)
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'staff_action_denied')
    }
  }

  const submitAuthorizedOrder = async () => {
    if (!orderPatientId.trim() || !orderDescription.trim()) {
      setOrderNotice('Provide an authorized Patient ID and clinical order description.')
      return
    }
    setOrderNotice(null)
    try {
      const res = await orchestrationFetch<{ task: InterdepartmentalTask }>('/api/orchestration/orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: `ord-${orderPatientId.trim()}-${Date.now()}`,
          episodeId: orderEpisodeId.trim() || 'episode-active',
          encounterId: 'encounter-active',
          patientUserId: orderPatientId.trim(),
          orderType,
          sourceDepartment: 'outpatient',
          destinationDepartment: orderDestination,
          description: orderDescription.trim(),
          proposedByAi: orderAiProposed,
          ...(orderType === 'pharmacy' ? orderAllergyFields(orderAllergy) : {}),
        }),
      })
      setOrderNotice(`Clinician-authorized care task created (${res.task.taskId}) · state: ${res.task.state}.`)
      setOrderAllergy(EMPTY_ORDER_ALLERGY)
      await loadOrdersAndHandovers()
    } catch (err) {
      const code = err instanceof Error ? err.message : 'clinician_authorization_required'
      const known = (err as { body?: { knownAllergies?: unknown } } | null)?.body?.knownAllergies
      setOrderNotice(orderRefusalText(code))
      setOrderAllergy((cur) => withRefusal(cur, code, Array.isArray(known) ? known.map(String) : cur.refusal?.known ?? []))
    }
  }

  const submitSbarHandover = async () => {
    if (!orderPatientId.trim() || !sbarSummary.trim()) {
      setOrderNotice('Provide Patient ID and structured SBAR summary before dispatching handover.')
      return
    }
    setOrderNotice(null)
    try {
      const res = await orchestrationFetch<{ handover: DepartmentHandover }>('/api/orchestration/handovers', {
        method: 'POST',
        body: JSON.stringify({
          episodeId: orderEpisodeId.trim() || 'episode-active',
          encounterId: 'encounter-active',
          patientUserId: orderPatientId.trim(),
          fromDepartment: 'outpatient',
          toDepartment: orderDestination,
          sbarSummary: sbarSummary.trim(),
        }),
      })
      setOrderNotice(`Closed-loop SBAR handover ${res.handover.handoverId} dispatched (${res.handover.state}).`)
      setSbarSummary('')
      await loadOrdersAndHandovers()
    } catch (err) {
      setOrderNotice(`Handover blocked: ${err instanceof Error ? err.message : 'clinical_staff_required'}`)
    }
  }

  const advanceHandover = async (handoverId: string, nextState: string) => {
    try {
      await orchestrationFetch(`/api/orchestration/handovers/${encodeURIComponent(handoverId)}/transition`, {
        method: 'POST',
        body: JSON.stringify({ nextState }),
      })
      await loadOrdersAndHandovers()
    } catch (err) {
      setOrderNotice(`Handover transition blocked: ${err instanceof Error ? err.message : 'transition_denied'}`)
    }
  }

  const scheduleSurgicalCase = async () => {
    if (!surgPatientId.trim() || !surgProcedure.trim() || !surgSurgeonId.trim() || !surgAnesthId.trim()) {
      setSurgeryNotice('Enter the patient, procedure, surgeon and anaesthetist.')
      return
    }
    setSurgeryNotice(null)
    const startMs = Date.now() + 60 * 60 * 1000
    const endMs = startMs + 90 * 60 * 1000
    try {
      const res = await orchestrationFetch<{ surgicalCase: SurgicalCase }>('/api/orchestration/surgeries', {
        method: 'POST',
        body: JSON.stringify({
          patientUserId: surgPatientId.trim(),
          procedureName: surgProcedure.trim(),
          operatingRoomId: surgRoomId.trim() || 'OR-1',
          surgeonUserId: surgSurgeonId.trim(),
          anesthesiologistUserId: surgAnesthId.trim(),
          nurseUserIds: [],
          startMs,
          endMs,
          priority: surgPriority,
          ...resourcePayload(surgResources),
          ...(surgPriority === 'emergency' ? { emergencyReason: surgReason.trim() } : {}),
        }),
      })
      setSurgeryNotice(`${res.surgicalCase.procedureName} scheduled. Record WHO Sign-In and the readiness check before proceeding.`)
      setSurgResources(EMPTY_RESOURCES)
      setSurgReason('')
      await loadSurgeries()
    } catch (err) {
      setSurgeryNotice(surgeryFailure(err))
    }
  }

  /** Hanya butir yang benar-benar dicentang orangnya yang dikirim. */
  const surgeryAction = async (path: string, body: unknown, done: (c: SurgicalCase) => string) => {
    setSurgeryNotice(null)
    try {
      const res = await orchestrationFetch<{ surgicalCase: SurgicalCase }>(path, { method: 'POST', body: JSON.stringify(body) })
      setSurgeryNotice(done(res.surgicalCase))
      setSurgeryForm(null)
    } catch (err) {
      setSurgeryNotice(surgeryFailure(err))
    }
    await loadSurgeries()
  }
  const casePath = (caseId: string, step: string) => `/api/orchestration/surgeries/${encodeURIComponent(caseId)}/${step}`
  const recordWhoStageAction = (caseId: string, stage: WhoStage, verifiedItems: string[]) =>
    surgeryAction(casePath(caseId, 'who-checklist'), { stage, verifiedItems }, (c) => `${WHO_STAGES[stage].title}: recorded for ${c.procedureName}.`)
  const verifyWhoReadiness = (caseId: string, ticked: string[]) =>
    surgeryAction(casePath(caseId, 'readiness'), Object.fromEntries(READINESS_ITEMS.map((i) => [i.id, ticked.includes(i.id)])), (c) => `${c.procedureName} is ready to proceed.`)
  const confirmEmergencyProposal = (proposalId: string, ticked: string[], reason: string) =>
    surgeryAction(`/api/orchestration/surgeries/emergency-proposals/${encodeURIComponent(proposalId)}/confirm`, { ...resourcePayload(ticked), emergencyReason: reason }, () => 'Emergency case inserted. Affected cases are flagged for rescheduling.')

  const submitManuscript = async () => {
    if (!msTitle.trim()) {
      setPubNotice('Enter a manuscript title before submitting.')
      return
    }
    const rawPrice = msPriceText.trim()
    const parsedPrice = rawPrice === '' ? null : Number(rawPrice)
    if (parsedPrice === null || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setPubNotice('Enter an explicit non-negative price in IDR (0 for open access).')
      return
    }
    setPubNotice(null)
    try {
      const res = await orchestrationFetch<{ manuscript: ManuscriptRecord }>('/api/orchestration/manuscripts', {
        method: 'POST',
        body: JSON.stringify({
          title: msTitle.trim(),
          licenseType: msLicense,
          distributionRightsAuthorized: msRightsAuthorized,
          priceIdr: parsedPrice,
        }),
      })
      setPubNotice(`Manuscript ${res.manuscript.manuscriptId} submitted (${res.manuscript.state}). Independent human verification required before publication.`)
      setMsTitle('')
      await loadManuscripts()
    } catch (err) {
      setPubNotice(`Submission rejected: ${err instanceof Error ? err.message : 'rights_or_policy_blocked'}`)
    }
  }

  const submitIndependentReview = async (manuscriptId: string) => {
    setPubNotice(null)
    try {
      const res = await orchestrationFetch<{ manuscript: ManuscriptRecord }>(
        `/api/orchestration/manuscripts/${encodeURIComponent(manuscriptId)}/reviews`,
        {
          method: 'POST',
          body: JSON.stringify({
            reviewerRole: 'medical_verifier',
            coiDeclared: true,
            authoredBy: 'human_reviewer',
            recommendation: 'accept',
            notes: reviewNotes.trim() || 'Independent clinical & methodological check completed.',
          }),
        },
      )
      setPubNotice(`Independent verification recorded on ${res.manuscript.manuscriptId} (${res.manuscript.reviews.length} review(s)).`)
      await loadManuscripts()
    } catch (err) {
      setPubNotice(`Verification blocked: ${err instanceof Error ? err.message : 'verifier_str_sip_required'}`)
    }
  }

  const submitEditorialDecision = async (manuscriptId: string, decision: 'PUBLISHED' | 'REVISION' | 'REJECTED') => {
    setPubNotice(null)
    try {
      const res = await orchestrationFetch<{ manuscript: ManuscriptRecord }>(
        `/api/orchestration/manuscripts/${encodeURIComponent(manuscriptId)}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        },
      )
      setPubNotice(`Editorial decision recorded: ${res.manuscript.manuscriptId} → ${res.manuscript.state}.`)
      await loadManuscripts()
    } catch (err) {
      setPubNotice(`Editorial decision blocked: ${err instanceof Error ? err.message : 'independent_human_review_required'}`)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-20 pt-4 sm:px-6">
      <header className="pmd-surface-card p-5 text-slate-900 dark:text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              PanaceaMed Unified Service &amp; Human Understanding OS
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Service Orchestration, Triage Queue &amp; Clinical Comprehension
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-slate-700 dark:text-slate-300">
              One connected transactional spine for verified atomic slot reservations, ESI-prioritized hospital queues,
              clinician-authorized orders &amp; SBAR handovers, WHO-gated surgery readiness, STR/SIP-gated scientific review,
              and human understanding (ICE, 6-level explanations, and Shared Decision-Making).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/visit-os"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 no-underline hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Visit OS
            </Link>
            <Link
              to="/clinical-hub"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white no-underline hover:bg-emerald-800"
            >
              Clinical Hub
            </Link>
          </div>
        </div>

        <nav aria-label="Service orchestration modules" className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'understanding', label: 'Human Understanding (ICE · 6-Level · SDM)' },
              { id: 'gateway', label: 'Verified Booking & Atomic Slot Lock' },
              { id: 'queue', label: 'Live Digital Queue (11 Depts)' },
              { id: 'orders', label: 'Orders & SBAR Handover' },
              { id: 'surgery', label: 'Surgery & WHO OR Readiness' },
              { id: 'publishing', label: 'Scientific Verifier & Publishing' },
              { id: 'my_services', label: 'My Services Tracker' },
            ] as const
          ).map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                className={`min-h-[44px] shrink-0 rounded-xl px-3.5 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>
      </header>

      {tab === 'understanding' && (
        <section className="space-y-5" aria-label="Human Understanding Studio">
          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white" aria-labelledby="intake-link-title" data-pre-consultation-intake="v1">
            <h2 id="intake-link-title" className="text-lg font-extrabold">Intake sebelum kunjungan (tahap 1)</h2>
            <Prosa kelas="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {'Buka satu intake untuk kunjungan yang akan datang, lalu berikan tautannya (atau QR-nya) kepada pasien. Pasien mengisinya tanpa akun, sebelum datang, dengan kata-katanya sendiri. Jangan tulis identitas pasien pada label — tautan ini memang tidak menyimpannya.'}
            </Prosa>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Label kunjungan (tanpa identitas pasien)
                <input
                  value={intakeLabel}
                  onChange={(e) => setIntakeLabel(e.target.value)}
                  placeholder="Poli jantung, Senin pagi"
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal dark:border-white/15 dark:bg-white/5"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Catatan untuk pasien (opsional)
                <input
                  value={intakeNote}
                  onChange={(e) => setIntakeNote(e.target.value)}
                  placeholder="Isi sebelum datang, agar waktu konsultasi dipakai untuk memeriksa."
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-normal dark:border-white/15 dark:bg-white/5"
                />
              </label>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" onClick={() => void openIntake()} disabled={!intakeLabel.trim()} className="min-h-11 rounded-lg bg-slate-900 px-4 text-xs font-black text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900">
                Buka intake dan buat tautan
              </button>
              <button type="button" onClick={() => void refreshIntakes()} className="min-h-11 rounded-lg border border-slate-300 px-4 text-xs font-bold text-slate-700 dark:border-white/15 dark:text-slate-200">
                Muat daftar intake
              </button>
            </div>
            {intakeLink && (
              <p className="mt-2.5 break-all rounded-lg border border-emerald-500/30 bg-emerald-500/[.08] p-2.5 font-mono text-[11.5px] text-emerald-900 dark:text-emerald-100" data-intake-link>
                {intakeLink}
              </p>
            )}
            {intakeNotice && <p className="mt-2 text-[11.5px] font-bold text-amber-700 dark:text-amber-200">{intakeNotice}</p>}
            {intakes.length > 0 && (
              <ul className="mt-3 space-y-2">
                {intakes.map((row) => (
                  <li key={row.id} className="rounded-lg border border-slate-200/70 p-2.5 text-[11.5px] dark:border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">{row.visitLabel}</span>
                      <span className="font-mono">{row.status === 'submitted' ? 'sudah diisi' : row.status === 'revoked' ? 'dicabut' : 'menunggu pasien'}</span>
                    </div>
                    {row.submission && (
                      <p className="mt-1 text-slate-600 dark:text-slate-300">
                        {row.submission.answeredPrompts} dari 5 pertanyaan dijawab
                        {row.submission.redFlags.length > 0 && <strong className="text-rose-700 dark:text-rose-300"> · perlu dilihat lebih dulu: {row.submission.redFlags.join(' · ')}</strong>}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {row.submission && (
                        <button type="button" onClick={() => loadIntakeIntoIce(row)} className="min-h-9 rounded-md bg-emerald-700 px-3 text-[11px] font-black text-white">
                          Muat jawaban pasien ke bagian 1
                        </button>
                      )}
                      {row.status === 'open' && (
                        <button type="button" onClick={() => void revokeIntake(row.id)} className="min-h-9 rounded-md border border-slate-300 px-3 text-[11px] font-bold text-slate-700 dark:border-white/15 dark:text-slate-200">
                          Cabut tautan
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">1. Pre-Consultation ICE Intake (Exact Patient Verbatim Preserved)</h2>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                Completeness: {iceSummary.completenessScore0100}%
              </span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Your exact words (never rewritten)
                <textarea
                  rows={3}
                  value={verbatim}
                  onChange={(e) => setVerbatim(e.target.value)}
                  placeholder="Describe what you feel in your own words..."
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Red-flag warning symptoms (comma-separated)
                <textarea
                  rows={3}
                  value={redFlagsText}
                  onChange={(e) => setRedFlagsText(e.target.value)}
                  placeholder="e.g., chest pressure, shortness of breath, fainting"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Ideas (what you think might be happening)
                <input
                  type="text"
                  value={ideas}
                  onChange={(e) => setIdeas(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Concerns (what worries you most)
                <input
                  type="text"
                  value={concerns}
                  onChange={(e) => setConcerns(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Expectations (what you hope from this visit)
                <input
                  type="text"
                  value={expectations}
                  onChange={(e) => setExpectations(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Daily life / functional impact
                <input
                  type="text"
                  value={functionalImpact}
                  onChange={(e) => setFunctionalImpact(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                />
              </label>
            </div>
            {iceSummary.urgentTriageNotice && (
              <div role="alert" className="mt-3 rounded-xl border border-red-600 bg-red-50 p-3 text-xs font-bold text-red-900 dark:bg-red-950/60 dark:text-red-100">
                {iceSummary.urgentTriageNotice}
              </div>
            )}
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
              <p className="font-bold text-slate-800 dark:text-slate-100">Clinician Brief Preview (verbatim preserved intact)</p>
              <pre className="mt-1 whitespace-pre-wrap font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {iceSummary.clinicianBrief}
              </pre>
            </div>
          </div>

          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">2. 6-Level Disease Explainability (Single Canonical Knowledge Object)</h2>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{coverage.coverageDisclosure}</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Canonical Condition
                <select
                  value={conditionId}
                  onChange={(e) => setConditionId(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                >
                  {CANONICAL_CONDITION_EXPLANATIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.canonicalTitle} (ICD-10 {c.icd10} / ICD-11 {c.icd11})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Comprehension Depth (Level 1 → Level 6)
                <select
                  value={explanationLevel}
                  onChange={(e) => setExplanationLevel(e.target.value as ExplanationLevel)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
                >
                  {EXPLANATION_LEVEL_META.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.audience}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {explanation && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold">{explanation.headline}</h3>
                  <span className="font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    v{explanation.version} · ICD-10 {explanation.icd10} · ICD-11 {explanation.icd11}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{explanation.explanation}</p>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">Key Points</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-800 dark:text-slate-200">
                      {explanation.keyPoints.map((kp) => (
                        <li key={kp}>{kp}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-red-700 dark:text-red-300">Urgent Red Flags</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-red-900 dark:text-red-200">
                      {explanation.redFlags.map((rf) => (
                        <li key={rf}>{rf}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Citations: {explanation.guidelineCitations.join(' · ')} · Last review: {explanation.lastEvidenceReviewIso}
                </p>
              </div>
            )}
          </div>

          <div className="pmd-surface-card p-5 text-slate-900 dark:text-white">
            <h2 className="text-lg font-extrabold">3. Shared Decision-Making (Absolute Risk per 100) &amp; Supportive Teach-Back</h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              All benefits and harms are shown in absolute natural frequencies per 100 people (never relative-risk-only framing).
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {sdmEvaluated.map((opt) => (
                <div key={opt.optionId} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="text-sm font-extrabold">{opt.label}</p>
                  <p className="mt-1 text-xs text-slate-800 dark:text-slate-200">{opt.naturalFrequencyStatement}</p>
                  <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] font-bold">
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                      ARR: {opt.absoluteRiskReductionPer100}/100
                    </span>
                    <span className="rounded-md bg-slate-200 px-2 py-0.5 text-slate-900 dark:bg-white/10 dark:text-slate-200">
                      NNT: {opt.numberNeededToTreat ?? '—'}
                    </span>
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                      Harm: {opt.harmRiskPer100}/100
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">Daily burden: {opt.dailyBurdenSummary}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">Cost note: {opt.costBurdenSummary}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wide">Supportive Teach-Back Check</p>
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {teachBackEval.confirmedCount}/{teachBackEval.totalCount} confirmed clear
                </span>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {teachBack.map((item, idx) => (
                  <div key={item.domain} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-white/10 dark:bg-slate-950">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input
                        type="checkbox"
                        checked={item.confirmedClear}
                        onChange={(e) => {
                          const next = [...teachBack]
                          next[idx] = { ...item, confirmedClear: e.target.checked }
                          setTeachBack(next)
                        }}
                      />
                      <span>{item.domain.replace(/_/g, ' ')}</span>
                    </label>
                    <input
                      type="text"
                      value={item.patientRestatement}
                      onChange={(e) => {
                        const next = [...teachBack]
                        next[idx] = { ...item, patientRestatement: e.target.value }
                        setTeachBack(next)
                      }}
                      placeholder="In my own words..."
                      className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>
              {teachBackEval.supportiveClarifications.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                  {teachBackEval.supportiveClarifications.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {tab === 'gateway' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Verified Booking and Atomic Slot Lock">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Atomic Exclusive Slot Reservation &amp; Verified Booking</h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                PanaceaMed never fabricates doctors, fake slots, or tariffs. Live verified providers (<code className="font-mono">/api/orchestration/providers</code>) and institutional schedules (<code className="font-mono">/api/orchestration/slots</code>) reserve atomically via <code className="font-mono">/api/orchestration/slots/reserve</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDirectory()}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh Live Directory
            </button>
          </div>

          {directoryError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Sign in to query verified institutional providers and open schedule slots ({directoryError}).
            </p>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-extrabold uppercase">Verified Providers ({providers.length})</p>
              {providers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  No institutional providers onboarded on this tenant yet. No synthetic doctors are displayed.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {providers.map((p) => (
                    <li key={p.providerId} className="rounded-lg bg-white p-2.5 dark:bg-slate-950">
                      <span className="font-bold">{p.name}</span> · {p.specialty} ·{' '}
                      <span className="font-mono text-[11px] text-emerald-800 dark:text-emerald-300">{p.verificationStatus}</span>
                      {p.feeAuthorized && p.authorizedFeeIdr !== null ? ` · IDR ${p.authorizedFeeIdr.toLocaleString()}` : ' · Tariff unconfirmed'}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-extrabold uppercase">Available Schedule Slots ({slots.length})</p>
              {slots.length === 0 ? (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  No published schedule slots available yet. Enter an institutional Slot ID below if provided by your facility.
                </p>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {slots.map((s) => (
                    <button
                      key={s.slotId}
                      type="button"
                      onClick={() => setSlotId(s.slotId)}
                      className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 text-left text-xs hover:border-emerald-700 dark:border-white/10 dark:bg-slate-950"
                    >
                      <span className="font-mono font-bold">{s.slotId}</span>
                      <span>
                        {s.serviceCategory} · {s.startsAtIso}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold">
              Verified Institutional Slot ID
              <input
                type="text"
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
                placeholder="e.g., slot-hosp-cardio-0900"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="flex min-h-[44px] items-center gap-2 self-end rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
              <input type="checkbox" checked={emergencyBypass} onChange={(e) => setEmergencyBypass(e.target.checked)} />
              <span>Emergency IGD triage pathway (exempt from upfront payment gating)</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => void reserveSlotAtomically()}
              className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              1. Reserve Exclusive Slot Atomically
            </button>
            <button
              type="button"
              disabled={bookingBusy || !activeAppointment}
              onClick={() => void transitionActiveAppointment('CONFIRMED')}
              className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
            >
              2. Confirm Appointment
            </button>
            <button
              type="button"
              disabled={bookingBusy || !activeAppointment}
              onClick={() => void transitionActiveAppointment('CHECKED_IN')}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              3. Mark Checked In
            </button>
            <button
              type="button"
              disabled={bookingBusy || !activeAppointment}
              onClick={() => void transitionActiveAppointment('RESCHEDULED')}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Reschedule
            </button>
            <button
              type="button"
              disabled={bookingBusy || !activeAppointment}
              onClick={() => void transitionActiveAppointment('CANCELLED')}
              className="min-h-[44px] rounded-xl border border-red-300 bg-white px-4 text-xs font-bold text-red-800 disabled:opacity-40 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200"
            >
              Cancel &amp; Release Slot
            </button>
          </div>
          {bookingNotice && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">
              {bookingNotice}
            </p>
          )}
        </section>
      )}

      {tab === 'queue' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Live Hospital Digital Queue">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Live Department Queue &amp; ESI 1–5 Triage Priority</h2>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                Public displays show non-identifying ticket codes only (zero PHI). Emergency acuity sorting is strictly independent of payment or subscription tier.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadQueue(department)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh Queue
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select hospital department queue"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              {QUEUE_DEPARTMENTS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {isClinicalStaff && (
              <select
                aria-label="ESI triage acuity level"
                value={checkinEsi}
                onChange={(e) => setCheckinEsi(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value={1}>ESI 1 — Resuscitation</option>
                <option value={2}>ESI 2 — Emergent</option>
                <option value={3}>ESI 3 — Urgent</option>
                <option value={4}>ESI 4 — Less Urgent</option>
                <option value={5}>ESI 5 — Non-Urgent</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => void checkInToQueue()}
              className="min-h-[44px] rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Check In &amp; Issue Ticket
            </button>
            {isClinicalStaff && (
              <>
                <button type="button" onClick={() => void runStaffQueueAction('call_next')} className="min-h-[44px] rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900">
                  Call Next
                </button>
                <button type="button" onClick={() => void runStaffQueueAction('recall')} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white">
                  Recall
                </button>
                <button type="button" onClick={() => void runStaffQueueAction('start_service')} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white">
                  Start Service
                </button>
                <button type="button" onClick={() => void runStaffQueueAction('complete_service')} className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white">
                  Complete Current
                </button>
              </>
            )}
          </div>

          {queueNotice && (
            <p className="rounded-xl border border-emerald-600/30 bg-emerald-50 p-3 text-xs font-semibold text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100">
              {queueNotice}
            </p>
          )}
          {queueLoading && <p className="text-xs text-slate-600 dark:text-slate-300">Loading live department queue...</p>}
          {queueError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Queue feed requires an authenticated session ({queueError}). No synthetic wait times are shown.
            </p>
          )}
          {queueBoard && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">Now Serving</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-800 dark:text-emerald-300">
                    {queueBoard.currentServingTicketCode ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">Waiting Count</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold">{queueBoard.waitingCount}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                  <p className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">Measured Wait Estimate</p>
                  <p className="mt-1 text-xs font-bold">
                    {queueBoard.etaStatus === 'measured' && queueBoard.etaMinMinutes !== null
                      ? `${queueBoard.etaMinMinutes}–${queueBoard.etaMaxMinutes ?? queueBoard.etaMinMinutes} min (n=${queueBoard.measuredSampleCount})`
                      : `Withheld: insufficient measured samples (n=${queueBoard.measuredSampleCount})`}
                  </p>
                </div>
              </div>
              {queueBoard.waitingTicketCodes.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">
                  No waiting tickets in {queueBoard.department} right now.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {queueBoard.waitingTicketCodes.map((code, idx) => (
                    <span
                      key={code}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-extrabold dark:border-white/10 dark:bg-white/5"
                    >
                      #{idx + 1} · {code}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'orders' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Interdepartmental Clinical Orders and SBAR">
          <div>
            <h2 className="text-lg font-extrabold">Clinician-Authorized Interdepartmental Orders &amp; Closed-Loop SBAR</h2>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              AI suggestions remain non-executable drafts until signed by an authorized physician (<code className="font-mono">dokter</code> role). For medicines, the server checks the name against the patient’s recorded allergies and asks you when nothing is recorded.
            </p>
          </div>
          {!isDoctor && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Signed-in clinician role (<code className="font-mono">dokter</code>) is required to authorize clinical orders; clinical staff (<code className="font-mono">dokter / perawat / lab</code>) may coordinate SBAR handovers.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold">
              Authorized Patient ID
              <input
                type="text"
                value={orderPatientId}
                onChange={(e) => { setOrderPatientId(e.target.value); setOrderAllergy(EMPTY_ORDER_ALLERGY) }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Care Episode ID
              <input
                type="text"
                value={orderEpisodeId}
                onChange={(e) => setOrderEpisodeId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
            <label className="block text-xs font-bold">
              Order Category
              <select
                value={orderType}
                onChange={(e) => {
                  const next = e.target.value as typeof orderType
                  setOrderType(next)
                  setOrderAllergy(EMPTY_ORDER_ALLERGY)
                  // A prescription that stays on the default would land on the laboratory's list.
                  if (next === 'pharmacy') setOrderDestination('pharmacy')
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value="lab">Laboratory Order</option>
                <option value="radiology">Radiology Order</option>
                <option value="pharmacy">Pharmacy Prescription</option>
                <option value="procedure">Procedure Request</option>
                <option value="referral">Internal Referral</option>
                <option value="surgery">Surgical Consult</option>
              </select>
            </label>
            <label className="block text-xs font-bold">
              Destination Department
              <input
                type="text"
                value={orderDestination}
                onChange={(e) => setOrderDestination(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              />
            </label>
          </div>
          {orderType === 'pharmacy' && <OrderAllergyPanel state={orderAllergy} onChange={setOrderAllergy} />}
          <label className="block text-xs font-bold">
            Clinical Order Description
            <input
              type="text"
              value={orderDescription}
              onChange={(e) => setOrderDescription(e.target.value)}
              placeholder="e.g., Complete Blood Count + High-sensitivity Troponin I"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="block text-xs font-bold">
            Structured SBAR Handover Summary (Situation · Background · Assessment · Recommendation)
            <textarea
              rows={2}
              value={sbarSummary}
              onChange={(e) => setSbarSummary(e.target.value)}
              placeholder="S: Acute chest pain · B: HTN · A: Suspected NSTEMI · R: Urgent hs-Troponin & telemetry transfer"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-sm font-normal text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={orderAiProposed} onChange={(e) => setOrderAiProposed(e.target.checked)} />
            <span>Originated from AI clinical draft (explicitly reviewed and countersigned by clinician)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void submitAuthorizedOrder()}
              className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Authorize &amp; Dispatch Order
            </button>
            <button
              type="button"
              onClick={() => void submitSbarHandover()}
              className="min-h-[44px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Send Closed-Loop SBAR Handover
            </button>
          </div>
          {orderNotice && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">
              {orderNotice}
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-extrabold uppercase">Active Orders ({orders.length})</p>
              {orders.length === 0 ? (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No orders in current scope.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {orders.map((o) => (
                    <li key={o.taskId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                      <span className="font-bold">{o.orderType}</span>: {o.description} · <span className="font-mono">{o.state}</span>
                      {o.allergyCheck && (
                        <span className="block font-semibold">
                          {o.allergyCheck.known.length > 0
                            ? `Allergies: ${o.allergyCheck.known.join(', ')}`
                            : o.allergyCheck.statement === 'asked-none-known'
                              ? 'Allergies: the doctor asked, none known'
                              : `Allergies not asked (emergency): ${o.allergyCheck.note ?? ''}`}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
              <p className="text-xs font-extrabold uppercase">Closed-Loop SBAR Handovers ({handovers.length})</p>
              {handovers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No SBAR handovers recorded.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {handovers.map((h) => {
                    const next = NEXT_HANDOVER_STATE[h.state]
                    return (
                      <li key={h.handoverId} className="rounded-lg bg-white p-2.5 dark:bg-slate-950">
                        <p className="font-bold">
                          {h.fromDepartment} → {h.toDepartment} · <span className="font-mono">{h.state}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{h.sbarSummary}</p>
                        {isClinicalStaff && next && (
                          <button
                            type="button"
                            onClick={() => void advanceHandover(h.handoverId, next)}
                            className="mt-2 min-h-[44px] rounded-lg bg-emerald-700 px-3 text-[11px] font-bold text-white"
                          >
                            Mark {next}
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {tab === 'surgery' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Surgery Scheduler and WHO Readiness">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Constraint-Based Operating Theatre Scheduler &amp; WHO Sign-In Readiness</h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                Enforces operating room, surgeon, anesthesiologist, sterile-instrument, and post-op bed conflict checks via <code className="font-mono">/api/orchestration/surgeries</code>. Emergency insertions never overwrite confirmed cases silently.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadSurgeries()}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh OR Schedule
            </button>
          </div>
          {surgeryError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Sign in to view surgical cases ({surgeryError}).
            </p>
          )}
          {(isDoctor || isOwner) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-bold">
                Patient ID
                <input type="text" value={surgPatientId} onChange={(e) => setSurgPatientId(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
              </label>
              <label className="block text-xs font-bold">
                Procedure Name
                <input type="text" value={surgProcedure} onChange={(e) => setSurgProcedure(e.target.value)} placeholder="e.g., Laparoscopic Cholecystectomy" className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
              </label>
              <label className="block text-xs font-bold">
                Operating Room ID
                <input type="text" value={surgRoomId} onChange={(e) => setSurgRoomId(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
              </label>
              <label className="block text-xs font-bold">
                Surgeon account ID
                <input type="text" value={surgSurgeonId} onChange={(e) => setSurgSurgeonId(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
              </label>
              <label className="block text-xs font-bold">
                Anaesthetist account ID
                <input type="text" value={surgAnesthId} onChange={(e) => setSurgAnesthId(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
              </label>
              <label className="block text-xs font-bold">
                Priority
                <select value={surgPriority} onChange={(e) => setSurgPriority(e.target.value as typeof surgPriority)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold dark:border-white/15 dark:bg-slate-950">
                  <option value="elective">Elective</option>
                  <option value="urgent">Urgent</option>
                  <option value="emergency">Emergency</option>
                </select>
              </label>
              <fieldset className="sm:col-span-3">
                <legend className="text-xs font-bold">Confirm before scheduling</legend>
                {RESOURCE_ITEMS.map((i) => (
                  <label key={i.id} className="flex min-h-[44px] items-center gap-2 text-xs">
                    <input type="checkbox" className="h-5 w-5 shrink-0" checked={surgResources.includes(i.id)} onChange={(e) => setSurgResources((x) => (e.target.checked ? [...x, i.id] : x.filter((y) => y !== i.id)))} />
                    {i.label}
                  </label>
                ))}
              </fieldset>
              {surgPriority === 'emergency' && (
                <label className="block text-xs font-bold sm:col-span-3">
                  Why this emergency cannot wait for anything not verified (another doctor reviews this)
                  <textarea rows={2} maxLength={1000} value={surgReason} onChange={(e) => setSurgReason(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
                </label>
              )}
              <div className="sm:col-span-3">
                <button type="button" onClick={() => void scheduleSurgicalCase()} className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800">
                  Schedule Constraint-Checked OR Case
                </button>
              </div>
            </div>
          )}
          {(isDoctor || isOwner) && <AuthorityPanel request={orchestrationFetch} canRecord={isOwner} />}
          {surgeryNotice && (
            <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">{surgeryNotice}</p>
          )}
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase">Scheduled Surgical Cases ({surgicalCases.length})</p>
            {surgicalCases.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">No surgical cases scheduled in current scope.</p>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                {surgicalCases.map((c) => (
                  <div key={c.caseId} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-white/5">
                    <p className="font-extrabold">
                      {c.procedureName} · {c.operatingRoomId} ({c.priority})
                    </p>
                    <p className="mt-1 font-mono text-[11px]">Status: {c.status}</p>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                      Pre-Op Readiness: {c.readiness.anesthesiaCleared && c.readiness.informedConsentSigned ? 'Cleared' : 'Pending'} · WHO 3-Stage Compliance: <strong className="font-mono">{c.whoChecklist?.complianceStatus ?? 'INCOMPLETE'}</strong>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      Stage 1 Sign-In: {c.whoChecklist?.signIn.completed ? 'Done' : 'Pending'} · Stage 2 Time-Out: {c.whoChecklist?.timeOut.completed ? 'Done' : 'Pending'} · Stage 3 Sign-Out: {c.whoChecklist?.signOut.completed ? 'Done' : 'Pending'}
                    </p>
                    <AuthorizationNote value={c.authorization} />
                    {isClinicalStaff && (() => {
                      const w = c.whoChecklist
                      const next: WhoStage | null = !w?.signIn.completed ? 'sign_in' : !w.timeOut.completed ? 'time_out' : !w.signOut.completed ? 'sign_out' : null
                      const canReady = c.status === 'provisional_scheduled' && w?.signIn.completed === true
                      return (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {canReady && surgeryForm !== `${c.caseId}:ready` && (
                            <button type="button" onClick={() => setSurgeryForm(`${c.caseId}:ready`)} className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white">
                              Check pre-operative readiness
                            </button>
                          )}
                          {canReady && surgeryForm === `${c.caseId}:ready` && (
                            <TickForm key="ready" title="Pre-operative readiness" items={READINESS_ITEMS} submitLabel="Confirm readiness" onSubmit={(t) => verifyWhoReadiness(c.caseId, t)} />
                          )}
                          {next && surgeryForm !== `${c.caseId}:${next}` && (
                            <button type="button" onClick={() => setSurgeryForm(`${c.caseId}:${next}`)} className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white">
                              {WHO_STAGES[next].title}
                            </button>
                          )}
                          {next && surgeryForm === `${c.caseId}:${next}` && (
                            <TickForm key={next} title={WHO_STAGES[next].title} items={WHO_STAGES[next].items} submitLabel="Record this step" onSubmit={(t) => recordWhoStageAction(c.caseId, next, t)} />
                          )}
                        </div>
                      )
                    })()}
                  </div>
                ))}
              </div>
            )}
          </div>
          {emergencyProposals.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase text-red-700 dark:text-red-300">
                Pending Emergency Displacement Proposals ({emergencyProposals.length})
              </p>
              {emergencyProposals.map((p) => (
                <div key={p.proposalId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-400/50 bg-red-50 p-3 text-xs dark:bg-red-950/40">
                  <span>
                    <strong>{p.emergencyCaseInput.procedureName}</strong> ({p.emergencyCaseInput.operatingRoomId}) · affects {p.affectedConfirmedCaseIds.length} case(s) · {p.confirmed ? 'Confirmed' : 'Awaiting Coordinator'}
                  </span>
                  {!p.confirmed && (isDoctor || isOwner) && (
                    <TickForm title="Confirm emergency insertion" items={RESOURCE_ITEMS} requireAll={false} reasonLabel="Why this cannot wait for anything not verified (another doctor reviews this)" submitLabel="Confirm emergency insertion" onSubmit={(t, r) => confirmEmergencyProposal(p.proposalId, t, r)} />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'publishing' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="Scientific Verifier and Publishing Marketplace">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold">Independent STR/SIP Scientific Verifier &amp; Rights-Gated Publishing</h2>
              <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                Enforces open-access anti-paywall rules, distribution-rights proof, conflict-of-interest disclosure, and server-derived STR/SIP verifier credentials via <code className="font-mono">/api/orchestration/manuscripts</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadManuscripts()}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Refresh Manuscripts
            </button>
          </div>
          {pubError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Sign in to submit or review manuscripts ({pubError}).
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-bold sm:col-span-2">
              Manuscript Title
              <input type="text" value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="e.g., Prospective Validation of Non-Invasive ECG Triage Protocol" className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
            </label>
            <label className="block text-xs font-bold">
              License Type
              <select value={msLicense} onChange={(e) => setMsLicense(e.target.value as ManuscriptRecord['licenseType'])} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold dark:border-white/15 dark:bg-slate-950">
                <option value="CC-BY-4.0">CC-BY-4.0 (Open Access — Free)</option>
                <option value="CC0-1.0">CC0-1.0 (Public Domain — Free)</option>
                <option value="ALL_RIGHTS_RESERVED_LICENSED">Licensed Publisher Agreement</option>
              </select>
            </label>
            <label className="block text-xs font-bold">
              Authorized Access Price (IDR)
              <input type="text" inputMode="numeric" value={msPriceText} onChange={(e) => setMsPriceText(e.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
            </label>
            <label className="flex min-h-[44px] items-center gap-2 self-end text-xs font-bold sm:col-span-2">
              <input type="checkbox" checked={msRightsAuthorized} onChange={(e) => setMsRightsAuthorized(e.target.checked)} />
              <span>Author / publisher distribution rights verified for this manuscript</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void submitManuscript()} className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800">
              Submit Manuscript for Independent Review
            </button>
          </div>
          {isVerifier && (
            <label className="block text-xs font-bold">
              Independent Verifier Notes (COI declared · server verifies STR/SIP)
              <input type="text" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Clinical & methodological assessment notes..." className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-normal dark:border-white/15 dark:bg-slate-950" />
            </label>
          )}
          {pubNotice && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5">{pubNotice}</p>
          )}
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase">Visible Manuscripts ({manuscripts.length})</p>
            {manuscripts.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-white/5">No manuscripts submitted or published yet.</p>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                {manuscripts.map((m) => (
                  <div key={m.manuscriptId} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-white/5">
                    <p className="font-extrabold">{m.title}</p>
                    <p className="mt-1 font-mono text-[11px]">
                      {m.state} · {m.licenseType} · {m.priceIdr === 0 ? 'Free' : `IDR ${m.priceIdr.toLocaleString()}`} · Reviews: {m.reviews.length}
                    </p>
                    {(isVerifier || isOwner) && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {isVerifier && (
                          <button type="button" onClick={() => void submitIndependentReview(m.manuscriptId)} className="min-h-[44px] rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white">
                            Record Independent Review
                          </button>
                        )}
                        <button type="button" onClick={() => void submitEditorialDecision(m.manuscriptId, 'PUBLISHED')} className="min-h-[44px] rounded-lg bg-slate-900 px-3 text-xs font-bold text-white dark:bg-slate-100 dark:text-slate-900">
                          Publish
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {tab === 'my_services' && (
        <section className="pmd-surface-card space-y-4 p-5 text-slate-900 dark:text-white" aria-label="My Services Activity Tracker">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold">My Services &amp; Longitudinal Activity Tracker</h2>
            <button
              type="button"
              onClick={() => void loadMyServices()}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-white/5 dark:text-white"
            >
              Sync Activity
            </button>
          </div>
          {myServicesError && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Sign in to view your real appointments, queue tickets, care tasks, handovers, and surgical cases ({myServicesError}).
            </p>
          )}
          {myServices && (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Appointments ({myServices.appointments.length})</p>
                {myServices.appointments.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No booked appointments yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.appointments.map((a) => (
                      <li key={a.appointmentId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-bold">{a.serviceCategory}</span> · <span className="font-mono">{a.state}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Queue Tickets ({myServices.queueTickets.length})</p>
                {myServices.queueTickets.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No active queue tickets.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.queueTickets.map((t) => (
                      <li key={t.ticketId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-mono font-bold">{t.ticketCode}</span> · {t.department} ({t.status}, ESI {t.esiLevel})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Care Tasks ({myServices.careTasks.length})</p>
                {myServices.careTasks.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No active interdepartmental care tasks.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.careTasks.map((c) => (
                      <li key={c.taskId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-bold">{c.orderType}</span>: {c.description} (<span className="font-mono">{c.state}</span>)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">SBAR Handovers ({myServices.handovers?.length ?? 0})</p>
                {!myServices.handovers?.length ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No interdepartmental handovers.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.handovers.map((h) => (
                      <li key={h.handoverId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        {h.fromDepartment} → {h.toDepartment} (<span className="font-mono">{h.state}</span>)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 md:col-span-2 dark:border-white/10 dark:bg-white/5">
                <p className="text-xs font-extrabold uppercase">Surgical Cases ({myServices.surgicalCases?.length ?? 0})</p>
                {!myServices.surgicalCases?.length ? (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">No scheduled surgical procedures.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {myServices.surgicalCases.map((s) => (
                      <li key={s.caseId} className="rounded-lg bg-white p-2 dark:bg-slate-950">
                        <span className="font-bold">{s.procedureName}</span> · {s.operatingRoomId} (<span className="font-mono">{s.status}</span>)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
