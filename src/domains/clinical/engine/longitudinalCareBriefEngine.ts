/**
 * PanaceaMed OS — Longitudinal Clinical & Family Care Brief Engine (ARTICLE VII).
 *
 * Reusable disease-agnostic care-summary workflow integrated directly inside AI-EMR
 * (oncology, chronic cardiopulmonary, diabetes, autoimmune, infectious, neurological, post-op).
 *
 * Non-negotiable Clinical Provenance & Boundary Rules:
 * - Every statement carries sourceDocument, recordedAt, author, verificationStatus, and uncertaintyNote.
 * - Never fabricates cancer stage, TNM grade, survival percentage, or unverified treatment orders.
 * - Strictly separates clinician-only notes from patient/family-facing explanations (ID & EN).
 * - Family-facing export requires explicit patient/guardian authorization flag.
 */

export type BriefAudience = 'clinician' | 'patient_family'
export type BriefLocale = 'id' | 'en'
export type StatementVerification = 'clinician_verified' | 'unverified_draft'

export interface ProvenancedStatement {
  readonly category: 'diagnosis' | 'staging' | 'medication' | 'procedure' | 'vital_trend' | 'follow_up' | 'clinician_note'
  readonly text: string
  readonly sourceDocument: string
  readonly recordedAt: string
  readonly author: string
  readonly verificationStatus: StatementVerification
  readonly uncertaintyNote: string
  readonly clinicianOnly: boolean
}

export interface CareBriefProblemInput {
  readonly title?: string
  readonly icd10?: string
  readonly assessment?: string
  readonly verified?: boolean
  readonly stageDocumented?: string
}

export interface CareBriefPlanInput {
  readonly category?: string
  readonly text?: string
}

export interface CareBriefVitalInput {
  readonly label?: string
  readonly value?: string | number
  readonly unit?: string
  readonly at?: string
}

export interface CareBriefInput {
  readonly patientLabel: string
  readonly recordId: string
  readonly updatedAt: string
  readonly clinicianName: string
  readonly signedBy?: string | null
  readonly signedAt?: string | null
  readonly chiefComplaint?: string
  readonly clinicianInternalNotes?: string
  readonly problems: readonly CareBriefProblemInput[]
  readonly plans: readonly CareBriefPlanInput[]
  readonly vitals: readonly CareBriefVitalInput[]
  readonly followUpInstruction?: string
  readonly familySharingAuthorized: boolean
  readonly nowIso?: string
}

export interface LongitudinalCareBrief {
  readonly audience: BriefAudience
  readonly locale: BriefLocale
  readonly recordId: string
  readonly generatedAt: string
  readonly clinicianVerifiedRecord: boolean
  readonly familyExportPermitted: boolean
  readonly stagingStatus: string
  readonly survivalEstimateStatus: 'omitted_no_verified_prognostic_evidence'
  readonly statements: readonly ProvenancedStatement[]
  readonly warningSigns: readonly string[]
  readonly visitQuestions: readonly string[]
  readonly boundaryNotice: string
}

export function buildLongitudinalCareBrief(
  input: CareBriefInput,
  audience: BriefAudience,
  locale: BriefLocale,
): LongitudinalCareBrief {
  const isVerified = Boolean(input.signedBy)
  const verification: StatementVerification = isVerified ? 'clinician_verified' : 'unverified_draft'
  const author = input.signedBy || input.clinicianName || 'Attending Clinician'
  const recordedAt = input.signedAt || input.updatedAt || input.nowIso || new Date().toISOString()
  const generatedAt = input.nowIso || input.signedAt || input.updatedAt || new Date().toISOString()
  const sourceDoc = `AI-EMR Encounter #${input.recordId}`
  const statements: ProvenancedStatement[] = []

  const documentedStages: string[] = []

  for (const p of input.problems) {
    const title = (p.title ?? '').trim()
    if (!title) continue
    if (p.stageDocumented?.trim()) documentedStages.push(p.stageDocumented.trim())
    const icd = p.icd10?.trim() ? ` (${p.icd10.trim()})` : ''
    const vStatus: StatementVerification = isVerified || p.verified ? 'clinician_verified' : 'unverified_draft'
    statements.push({
      category: 'diagnosis',
      text: `${title}${icd}`,
      sourceDocument: sourceDoc,
      recordedAt,
      author,
      verificationStatus: vStatus,
      uncertaintyNote: vStatus === 'clinician_verified'
        ? (locale === 'id' ? 'Diverifikasi dokter penanggung jawab.' : 'Verified by responsible clinician.')
        : (locale === 'id' ? 'Draf kerja — belum ditandatangani final.' : 'Working draft — awaiting clinician signature.'),
      clinicianOnly: false,
    })
    if (p.assessment?.trim()) {
      statements.push({
        category: 'clinician_note',
        text: p.assessment.trim(),
        sourceDocument: sourceDoc,
        recordedAt,
        author,
        verificationStatus: vStatus,
        uncertaintyNote: locale === 'id' ? 'Catatan klinis internal dokter.' : 'Clinician-only clinical reasoning note.',
        clinicianOnly: true,
      })
    }
  }

  for (const plan of input.plans) {
    const text = (plan.text ?? '').trim()
    if (!text) continue
    const cat = (plan.category ?? '').toLowerCase()
    const isMed = cat.includes('definitif') || cat.includes('med') || cat.includes('obat') || cat.includes('resep')
    statements.push({
      category: isMed ? 'medication' : 'procedure',
      text: plan.category ? `${plan.category}: ${text}` : text,
      sourceDocument: sourceDoc,
      recordedAt,
      author,
      verificationStatus: verification,
      uncertaintyNote: isVerified
        ? (locale === 'id' ? 'Rencana terapi terverifikasi.' : 'Clinician-verified care plan item.')
        : (locale === 'id' ? 'Usulan draf — bukan instruksi terapi final sebelum ditandatangani dokter.' : 'Draft proposal — not an active order until signed by clinician.'),
      clinicianOnly: false,
    })
  }

  for (const v of input.vitals.slice(0, 6)) {
    if (v.value === undefined || v.value === null) continue
    if (typeof v.value === 'number' && !Number.isFinite(v.value)) continue
    if (String(v.value).trim() === '') continue
    statements.push({
      category: 'vital_trend',
      text: `${v.label || 'Observation'}: ${v.value}${v.unit ? ` ${v.unit}` : ''}`,
      sourceDocument: 'Longitudinal Vital Log',
      recordedAt: v.at || recordedAt,
      author,
      verificationStatus: verification,
      uncertaintyNote: locale === 'id' ? 'Pengamatan tercatat pada tanggal terkait.' : 'Recorded observation at listed timestamp.',
      clinicianOnly: false,
    })
  }

  if (input.clinicianInternalNotes?.trim()) {
    statements.push({
      category: 'clinician_note',
      text: input.clinicianInternalNotes.trim(),
      sourceDocument: sourceDoc,
      recordedAt,
      author,
      verificationStatus: verification,
      uncertaintyNote: locale === 'id' ? 'Hanya untuk tenaga medis.' : 'Clinician-only documentation.',
      clinicianOnly: true,
    })
  }

  if (input.followUpInstruction?.trim()) {
    statements.push({
      category: 'follow_up',
      text: input.followUpInstruction.trim(),
      sourceDocument: sourceDoc,
      recordedAt,
      author,
      verificationStatus: verification,
      uncertaintyNote: locale === 'id' ? 'Konfirmasi jadwal kontrol bersama fasilitas kesehatan.' : 'Confirm follow-up appointment with care team.',
      clinicianOnly: false,
    })
  }

  // Strictly filter out clinician-only statements AND unverified clinician-only speculation for patient/family audience
  const visibleStatements = audience === 'patient_family'
    ? statements.filter((s) => !s.clinicianOnly)
    : statements

  const stagingStatus = documentedStages.length > 0
    ? documentedStages.join('; ')
    : (locale === 'id' ? 'Stadium tidak terdokumentasi pada rekam ini (tidak diestimasi otomatis).' : 'Stage not documented in this record (never inferred automatically).')

  const warningSigns = locale === 'id'
    ? [
        'Sesak napas berat mendadak, nyeri dada, atau penurunan kesadaran → segera ke IGD.',
        'Demam tinggi ≥ 38.5 °C (terutama saat terapi imunosupresif/kemoterapi) → hubungi dokter segera.',
        'Perdarahan tidak berhenti, muntah terus-menerus, atau kelemahan anggota gerak mendadak → evaluasi darurat.',
      ]
    : [
        'Sudden severe shortness of breath, chest pain, or confusion/fainting → seek emergency care immediately.',
        'Fever ≥ 38.5 °C (especially during immunosuppressive or oncology treatment) → contact your care team urgently.',
        'Uncontrolled bleeding, persistent vomiting, or sudden limb weakness → urgent medical evaluation.',
      ]

  const visitQuestions = locale === 'id'
    ? [
        'Hasil pemeriksaan penunjang atau patologi mana yang masih menunggu konfirmasi?',
        'Obat apa yang wajib dilanjutkan dan efek samping apa yang perlu segera dilaporkan?',
        'Kapan jadwal kontrol berikutnya dan pemeriksaan apa yang perlu disiapkan?',
      ]
    : [
        'Which pathology, lab, or imaging results are still pending final review?',
        'Which medications must continue daily, and which side effects require an urgent call?',
        'When is our next follow-up visit and what tests should be completed beforehand?',
      ]

  const boundaryNotice = locale === 'id'
    ? 'Ringkasan perawatan berbasis sumber AI-EMR. Tidak membuat estimasi stadium atau angka harapan hidup otomatis. Keputusan medis tetap menjadi tanggung jawab dokter penanggung jawab.'
    : 'Source-traceable AI-EMR care brief. Never invents disease staging, survival statistics, or autonomous orders. Clinical decisions remain the responsibility of the attending physician.'

  return {
    audience,
    locale,
    recordId: input.recordId,
    generatedAt,
    clinicianVerifiedRecord: isVerified,
    familyExportPermitted: audience === 'patient_family' ? Boolean(input.familySharingAuthorized) : true,
    stagingStatus,
    survivalEstimateStatus: 'omitted_no_verified_prognostic_evidence',
    statements: visibleStatements,
    warningSigns,
    visitQuestions,
    boundaryNotice,
  }
}

export function formatCareBriefPlainText(brief: LongitudinalCareBrief): string {
  if (brief.audience === 'patient_family' && !brief.familyExportPermitted) {
    throw new Error('longitudinal-care-brief: family export is not authorized')
  }
  const lines: string[] = [
    `PanaceaMed Longitudinal Care Brief (${brief.audience} · ${brief.locale.toUpperCase()})`,
    `Record: ${brief.recordId} · Verified: ${brief.clinicianVerifiedRecord ? 'Clinician Signed' : 'Unverified Draft'}`,
    `Staging: ${brief.stagingStatus}`,
    '',
    ...brief.statements.map((s) => `- [${s.category} | ${s.verificationStatus} | ${s.sourceDocument} @ ${s.recordedAt.slice(0, 10)}] ${s.text}`),
    '',
    brief.locale === 'id' ? 'Tanda Bahaya:' : 'Warning Signs:',
    ...brief.warningSigns.map((w) => `  * ${w}`),
    '',
    brief.boundaryNotice,
  ]
  return lines.join('\n')
}
