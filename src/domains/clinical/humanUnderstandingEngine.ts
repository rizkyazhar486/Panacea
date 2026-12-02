// Canonical Human Understanding Engine:
// - Pre-consultation ICE (Ideas, Concerns, Expectations) preserving exact patientVerbatim
// - 6-level disease explainability from ONE canonical versioned knowledge object
// - Shared Decision-Making (SDM) with absolute risk framing (per 100, ARR, NNT) + supportive Teach-Back
//
// Zero fabricated prevalence claims, zero silent rewriting of patient verbatim,
// zero relative-risk-only framing, zero payment/subscription gating of emergency red flags.

export type ExplanationLevel =
  | 'level1_child_plain'
  | 'level2_patient_actionable'
  | 'level3_family_caregiver'
  | 'level4_medical_student'
  | 'level5_physician_clinical'
  | 'level6_subspecialist_research'

export const EXPLANATION_LEVEL_META: ReadonlyArray<{
  readonly id: ExplanationLevel
  readonly rank: 1 | 2 | 3 | 4 | 5 | 6
  readonly label: string
  readonly audience: string
}> = [
  { id: 'level1_child_plain', rank: 1, label: 'Level 1 · Plain Everyday', audience: 'Child / layperson (zero jargon)' },
  { id: 'level2_patient_actionable', rank: 2, label: 'Level 2 · Patient Action Guide', audience: 'Adult patient daily management & red flags' },
  { id: 'level3_family_caregiver', rank: 3, label: 'Level 3 · Family & Caregiver', audience: 'Household support, monitoring & safety' },
  { id: 'level4_medical_student', rank: 4, label: 'Level 4 · Medical Student', audience: 'Pathophysiology, criteria & differential' },
  { id: 'level5_physician_clinical', rank: 5, label: 'Level 5 · Physician Clinical', audience: 'Guideline workup, stratification & escalation' },
  { id: 'level6_subspecialist_research', rank: 6, label: 'Level 6 · Subspecialist & Research', audience: 'Mechanistic pathways, trial endpoints & evidence gaps' },
]

export interface IcePreConsultationInput {
  readonly patientVerbatim: string
  readonly ideas: string
  readonly concerns: string
  readonly expectations: string
  readonly functionalImpact: string
  readonly dailyLifeGoals: readonly string[]
  readonly barriers: readonly string[]
  readonly redFlagSymptoms: readonly string[]
}

export interface IcePreConsultationOutput {
  readonly patientVerbatim: string
  readonly verbatimPreservedExact: true
  readonly ideas: string
  readonly concerns: string
  readonly expectations: string
  readonly functionalImpact: string
  readonly dailyLifeGoals: readonly string[]
  readonly barriers: readonly string[]
  readonly redFlagSymptoms: readonly string[]
  readonly requiresUrgentTriage: boolean
  readonly urgentTriageNotice: string | null
  readonly completenessScore0100: number
  readonly clinicianBrief: string
  readonly patientSummary: string
  readonly truthClass: 'PATIENT_REPORTED_STRUCTURED'
}

export function buildIcePreConsultationSummary(input: IcePreConsultationInput): IcePreConsultationOutput {
  // CRITICAL INVARIANT: preserve exact patientVerbatim byte-for-byte without sanitizing away meaning.
  const exactVerbatim = input.patientVerbatim
  const ideas = input.ideas.trim()
  const concerns = input.concerns.trim()
  const expectations = input.expectations.trim()
  const functionalImpact = input.functionalImpact.trim()
  const dailyLifeGoals = input.dailyLifeGoals.map((g) => g.trim()).filter(Boolean)
  const barriers = input.barriers.map((b) => b.trim()).filter(Boolean)
  const redFlagSymptoms = input.redFlagSymptoms.map((r) => r.trim()).filter(Boolean)

  let filled = 0
  if (exactVerbatim.trim().length > 0) filled += 1
  if (ideas.length > 0) filled += 1
  if (concerns.length > 0) filled += 1
  if (expectations.length > 0) filled += 1
  if (functionalImpact.length > 0) filled += 1
  if (dailyLifeGoals.length > 0) filled += 1
  const completenessScore0100 = Math.round((filled / 6) * 100)

  const requiresUrgentTriage = redFlagSymptoms.length > 0
  const urgentTriageNotice = requiresUrgentTriage
    ? `Red-flag symptoms reported (${redFlagSymptoms.join(', ')}). Immediate ESI triage evaluation is recommended regardless of payment or subscription status.`
    : null

  const clinicianBriefParts: string[] = []
  clinicianBriefParts.push(`Patient verbatim: "${exactVerbatim}"`)
  if (ideas) clinicianBriefParts.push(`Ideas (patient hypothesis): ${ideas}`)
  if (concerns) clinicianBriefParts.push(`Concerns (fears/worries): ${concerns}`)
  if (expectations) clinicianBriefParts.push(`Expectations (visit goals): ${expectations}`)
  if (functionalImpact) clinicianBriefParts.push(`Functional impact: ${functionalImpact}`)
  if (dailyLifeGoals.length > 0) clinicianBriefParts.push(`Daily life goals: ${dailyLifeGoals.join('; ')}`)
  if (barriers.length > 0) clinicianBriefParts.push(`Care barriers to accommodate: ${barriers.join('; ')}`)
  if (requiresUrgentTriage) clinicianBriefParts.push(`URGENT RED FLAGS: ${redFlagSymptoms.join('; ')}`)

  const patientSummary = requiresUrgentTriage
    ? 'Your exact words and urgent warning symptoms have been recorded for immediate clinical triage.'
    : 'Your exact words, worries, goals, and practical needs have been saved so your clinician understands what matters most to you.'

  return {
    patientVerbatim: exactVerbatim,
    verbatimPreservedExact: true,
    ideas,
    concerns,
    expectations,
    functionalImpact,
    dailyLifeGoals,
    barriers,
    redFlagSymptoms,
    requiresUrgentTriage,
    urgentTriageNotice,
    completenessScore0100,
    clinicianBrief: clinicianBriefParts.join('\n'),
    patientSummary,
    truthClass: 'PATIENT_REPORTED_STRUCTURED',
  }
}

export interface CanonicalConditionKnowledge {
  readonly id: string
  readonly version: string
  readonly canonicalTitle: string
  readonly icd10: string
  readonly icd11: string
  readonly lastEvidenceReviewIso: string
  readonly guidelineCitations: readonly string[]
  readonly levels: Readonly<Record<ExplanationLevel, {
    readonly headline: string
    readonly explanation: string
    readonly keyPoints: readonly string[]
    readonly redFlags: readonly string[]
  }>>
}

export const CANONICAL_CONDITION_EXPLANATIONS: readonly CanonicalConditionKnowledge[] = [
  {
    id: 'type2_diabetes_mellitus',
    version: '2026.1.0',
    canonicalTitle: 'Type 2 Diabetes Mellitus',
    icd10: 'E11',
    icd11: '5A11',
    lastEvidenceReviewIso: '2026-01-15',
    guidelineCitations: ['ADA Standards of Care in Diabetes 2025', 'PERKENI Konsensus DM Tipe 2 Indonesia'],
    levels: {
      level1_child_plain: {
        headline: 'Sugar stays in the blood instead of entering body cells',
        explanation: 'Your body uses sugar from food like fuel. Insulin is the key that opens cell doors for fuel. In type 2 diabetes, the locks get stiff, so sugar builds up in the blood until we help the keys work better.',
        keyPoints: ['Walking after meals helps cells open their doors', 'Balanced meals prevent sudden sugar spikes', 'Regular checks keep eyes, kidneys, and feet safe'],
        redFlags: ['Extreme thirst with fast breathing or confusion', 'Sudden shaking, cold sweat, or fainting (low sugar)'],
      },
      level2_patient_actionable: {
        headline: 'Managing blood glucose to protect vessels, nerves, and kidneys',
        explanation: 'Type 2 diabetes means your body resists insulin or produces too little of it, causing elevated blood glucose. Sustained control through nutrition, resistance + aerobic activity, and prescribed medicines lowers eye, kidney, nerve, and heart complications.',
        keyPoints: ['Track fasting glucose and periodic HbA1c with your clinician', 'Check feet daily for cuts or numbness', 'Never stop prescribed glucose-lowering medicine without medical guidance'],
        redFlags: ['Blood glucose < 70 mg/dL with sweating/tremor', 'Glucose > 300 mg/dL with vomiting, abdominal pain, or drowsiness'],
      },
      level3_family_caregiver: {
        headline: 'How family and caregivers support safe daily diabetes care',
        explanation: 'Shared household meal planning, reminding without blaming, and recognizing low-blood-sugar emergencies make long-term control dramatically safer and less stressful.',
        keyPoints: ['Keep 15g fast-acting carbohydrates accessible if on insulin/sulfonylureas', 'Join clinic visits to clarify dose adjustments and sick-day rules', 'Support daily walking and routine annual eye/kidney screening'],
        redFlags: ['Confusion, slurred speech, or inability to swallow during suspected hypoglycemia (call emergency care immediately)'],
      },
      level4_medical_student: {
        headline: 'Progressive insulin resistance with beta-cell compensation failure',
        explanation: 'Peripheral insulin resistance in skeletal muscle, adipose tissue, and liver coupled with progressive pancreatic beta-cell dysfunction yields fasting/postprandial hyperglycemia and microvascular/macrovascular endothelial injury.',
        keyPoints: ['Diagnostic thresholds: HbA1c >= 6.5%, FPG >= 126 mg/dL, 2h OGTT >= 200 mg/dL, or random >= 200 mg/dL with symptoms', 'Screen UACR, eGFR, fundoscopy, and monofilament neuropathy', 'Distinguish DKA vs HHS by ketosis, anion gap, and osmolarity'],
        redFlags: ['Kussmaul respiration, high anion-gap metabolic acidosis, or hyperosmolar altered mental status'],
      },
      level5_physician_clinical: {
        headline: 'Cardiorenal-metabolic risk stratification and individualized HbA1c targets',
        explanation: 'Individualize glycemic targets (typically HbA1c < 7.0% for non-pregnant adults without high hypoglycemia risk). Prioritize SGLT2i or GLP-1 RA independent of baseline HbA1c in established ASCVD, HF, or CKD per guideline criteria.',
        keyPoints: ['Baseline & serial eGFR + UACR, lipid panel, BP target < 130/80 mmHg when safe', 'Verify sick-day hold protocol for SGLT2i/metformin during acute volume depletion or hypoxia', 'Document structured DSMES referral and ophthalmology/podiatry schedule'],
        redFlags: ['Euglycemic DKA on SGLT2i during acute illness/fasting', 'Severe recurrent level-3 hypoglycemia requiring third-party assistance'],
      },
      level6_subspecialist_research: {
        headline: 'Incretin co-agonism, ectopic lipid toxicity, and beta-cell dedifferentiation',
        explanation: 'Twin-cycle hepatic/pancreatic triacylglycerol accumulation drives ER stress and FOXO1-mediated beta-cell dedifferentiation. Dual/triple incretin agonists (GIP/GLP-1/glucagon) and SGLT2 tubuloglomerular feedback restoration alter hard MACE and kidney composite endpoints.',
        keyPoints: ['Primary RCT endpoints: 3-point MACE, >= 40% eGFR decline/ESKD, HF hospitalization', 'Key evidence gap: long-term durability of remission post-pharmacologic de-escalation across Asian lean-visceral phenotypes'],
        redFlags: ['Rapid unexplained weight loss or pancreatic ductal pathology in new-onset late-life hyperglycemia'],
      },
    },
  },
  {
    id: 'essential_hypertension',
    version: '2026.1.0',
    canonicalTitle: 'Primary (Essential) Hypertension',
    icd10: 'I10',
    icd11: 'BA00',
    lastEvidenceReviewIso: '2026-01-15',
    guidelineCitations: ['ESC 2024 Elevated BP & Hypertension Guidelines', 'ACC/AHA Hypertension Guideline'],
    levels: {
      level1_child_plain: {
        headline: 'Blood pushes too hard against the pipes inside your body',
        explanation: 'Think of blood vessels like garden hoses. When pressure stays too high day after day, the heart works harder and the hose walls wear down faster, even when you feel completely fine.',
        keyPoints: ['High blood pressure usually causes no symptoms at first', 'Less salty food and daily movement help relax the pipes', 'Checking pressure calmly at home helps your doctor tune care'],
        redFlags: ['Sudden severe chest pain, face droop, arm weakness, or trouble speaking'],
      },
      level2_patient_actionable: {
        headline: 'Silent arterial pressure load that responds well to steady control',
        explanation: 'Persistently elevated blood pressure increases stroke, heart attack, and kidney disease risk. Correct home cuff measurement, lower sodium, potassium-rich whole foods (if kidney function allows), exercise, and daily antihypertensives strongly cut risk.',
        keyPoints: ['Rest seated 5 minutes with back supported and cuff at heart level before measuring', 'Limit sodium intake and avoid missed medication days', 'Bring a 7-day home BP log to appointments'],
        redFlags: ['BP >= 180/120 mmHg with chest pain, shortness of breath, vision change, or neurological deficit (emergency)'],
      },
      level3_family_caregiver: {
        headline: 'Creating a low-sodium home rhythm and spotting stroke warning signs',
        explanation: 'Gradual seasoning shifts at home, supporting validated upper-arm cuff checks, and knowing FAST stroke signs protect loved ones without turning meals into conflict.',
        keyPoints: ['Use validated upper-arm automatic cuffs rather than uncalibrated wrist devices', 'Watch for dizziness on standing after dose increases', 'Know FAST: Face drooping, Arm weakness, Speech difficulty, Time to call emergency'],
        redFlags: ['Any sudden focal neurological sign, severe tearing chest/back pain, or acute dyspnea'],
      },
      level4_medical_student: {
        headline: 'Elevated systemic vascular resistance and RAAS/sympathetic dysregulation',
        explanation: 'Chronic arterial stiffness, endothelial nitric oxide attenuation, renal sodium retention, and RAAS activation drive left ventricular hypertrophy, arteriolar nephrosclerosis, and cerebrovascular remodeling.',
        keyPoints: ['Confirm out-of-office via ABPM or 7-day HBPM to exclude white-coat/masked phenotypes', 'Screen secondary causes in resistant, young-onset (<30y), hypokalemic, or flash-pulmonary-edema presentations', 'First-line classes: ACEi/ARB, DHP-CCB, thiazide-like diuretic'],
        redFlags: ['Hypertensive emergency with acute target-organ damage (encephalopathy, ICH, ACS, aortic dissection, AKI)'],
      },
      level5_physician_clinical: {
        headline: 'Out-of-office confirmation, target-organ assessment, and single-pill combination therapy',
        explanation: 'Initiate low-dose dual combination therapy (RAS blocker + CCB or thiazide-like diuretic) for most confirmed hypertension to accelerate control and adherence; evaluate ECG, serum creatinine/eGFR, electrolytes, UACR, fasting glucose/lipids.',
        keyPoints: ['Avoid ACEi + ARB dual blockade; screen pregnancy potential before RAS blockade', 'Reassess electrolytes & creatinine 2–4 weeks after starting/titrating RASi or diuretic', 'Distinguish severe asymptomatic BP elevation from true hypertensive emergency requiring IV titration'],
        redFlags: ['Acute target-organ ischemia/hemorrhage requiring controlled IV reduction (avoid precipitous >25% drop in first hour except dissection)'],
      },
      level6_subspecialist_research: {
        headline: 'Aldosterone autonomy spectrum, renal denervation trials, and nocturnal dipping',
        explanation: 'Subclinical primary aldosteronism accounts for a substantial fraction of stage 2/resistant hypertension. Sham-controlled renal denervation (SPYRAL/RADIANCE) and aldosterone synthase inhibitors expand resistant-HTN options.',
        keyPoints: ['Evaluate nocturnal non-dipping on 24h ABPM as an independent cardiovascular predictor', 'Evidence gap: optimal SBP target in frail older adults with orthostatic hypotension or severe carotid stenosis'],
        redFlags: ['Sympathetic paraganglioma/pheochromocytoma crisis triggered by unopposed beta-blockade'],
      },
    },
  },
  {
    id: 'acute_coronary_syndrome',
    version: '2026.1.0',
    canonicalTitle: 'Acute Coronary Syndrome (Suspected / Confirmed)',
    icd10: 'I24.9',
    icd11: 'BA41',
    lastEvidenceReviewIso: '2026-01-15',
    guidelineCitations: ['ESC 2023 Acute Coronary Syndromes Guidelines', 'ACC/AHA Chest Pain Guideline'],
    levels: {
      level1_child_plain: {
        headline: 'Heart muscle is not getting enough oxygen right now — act fast',
        explanation: 'A blood vessel feeding the heart has suddenly narrowed or blocked. Getting emergency medical help immediately opens the vessel and saves heart muscle.',
        keyPoints: ['Call emergency services immediately — do not drive yourself', 'Rest quietly while waiting for emergency care', 'Minutes matter for protecting the heart'],
        redFlags: ['Chest pressure/squeezing spreading to arm, jaw, or back, cold sweat, shortness of breath, fainting'],
      },
      level2_patient_actionable: {
        headline: 'Time-critical emergency requiring immediate ECG and troponin evaluation',
        explanation: 'Chest heaviness, unexplained breathlessness, jaw/epigastric discomfort, or diaphoresis can signal reduced coronary blood flow. Emergency triage bypasses standard queues and payment steps.',
        keyPoints: ['Seek emergency room care immediately for ECG within 10 minutes', 'Do not wait to see if crushing chest pain fades overnight', 'Bring your current medication list if immediately reachable'],
        redFlags: ['Ongoing chest pressure > 5 minutes, syncope, severe dyspnea, or diaphoresis — ESI Level 1–2 emergency'],
      },
      level3_family_caregiver: {
        headline: 'How family members act decisively during suspected heart attack',
        explanation: 'Call emergency medical services immediately, keep the person seated/resting calmly, note exact symptom onset time, and prepare medication/allergy details for triage.',
        keyPoints: ['Record exact time symptoms started (critical for reperfusion decisions)', 'Never delay emergency transport for administrative paperwork', 'Learn hands-only CPR if the person collapses and is unresponsive'],
        redFlags: ['Loss of consciousness or absent normal breathing — begin CPR and call emergency immediately'],
      },
      level4_medical_student: {
        headline: 'Plaque rupture/erosion with acute myocardial ischemia spectrum',
        explanation: 'Encompasses STEMI, NSTEMI, and unstable angina driven by coronary atherothrombosis or supply-demand mismatch. Rapid 12-lead ECG (<=10 min) and high-sensitivity cardiac troponin (0h/1h or 0h/2h) guide immediate reperfusion vs invasive stratification.',
        keyPoints: ['STEMI criteria: contiguous ST elevation or acute occlusion MI equivalents -> immediate reperfusion', 'Apply GRACE/HEART scoring alongside serial hs-cTn and hemodynamic assessment', 'Screen contraindications before antiplatelet/anticoagulant loading'],
        redFlags: ['Cardiogenic shock (Killip IV), malignant ventricular arrhythmia, mechanical rupture'],
      },
      level5_physician_clinical: {
        headline: 'Immediate 10-minute ECG, hs-cTn algorithm, antithrombotic & reperfusion pathway',
        explanation: 'Activate primary PCI pathway immediately for STEMI (door-to-wire <= 60–90 min; fibrinolysis if PCI delay > 120 min). In NSTE-ACS, stratify very-high-risk features for immediate (<2h) vs early (<24h) invasive strategy.',
        keyPoints: ['Verify active bleeding, recent surgery, and allergy status before DAPT + parenteral anticoagulation', 'Perform bedside echo if shock or mechanical complication suspected', 'Initiate secondary prevention (high-intensity statin, cardiac rehab, smoking cessation) pre-discharge'],
        redFlags: ['Refractory ischemic pain, recurrent VT/VF, acute pulmonary edema, hypotension requiring vasopressor/MCS'],
      },
      level6_subspecialist_research: {
        headline: 'OCT-defined plaque erosion vs rupture, MINOCA endotyping, and anti-inflammatory modulation',
        explanation: 'Intracoronary imaging (OCT/IVUS) differentiates fibrous-cap rupture, intact-cap erosion, and calcified nodule; microvascular dysfunction and epicardial vasospasm require invasive physiological endotyping in MINOCA.',
        keyPoints: ['Endpoints: cardiovascular mortality, recurrent MI, stent thrombosis, BARC 3/5 bleeding balance', 'Evidence gap: optimal abbreviated DAPT duration in high-bleeding-risk complex bifurcation PCI'],
        redFlags: ['Left main stem occlusion with diffuse ST depression + aVR elevation and hemodynamic collapse'],
      },
    },
  },
]

export interface ConditionExplanationRender {
  readonly conditionId: string
  readonly version: string
  readonly canonicalTitle: string
  readonly icd10: string
  readonly icd11: string
  readonly level: ExplanationLevel
  readonly levelRank: 1 | 2 | 3 | 4 | 5 | 6
  readonly levelLabel: string
  readonly audience: string
  readonly headline: string
  readonly explanation: string
  readonly keyPoints: readonly string[]
  readonly redFlags: readonly string[]
  readonly guidelineCitations: readonly string[]
  readonly lastEvidenceReviewIso: string
}

export function renderDiseaseExplanationAtLevel(
  conditionId: string,
  level: ExplanationLevel,
): ConditionExplanationRender | null {
  const knowledge = CANONICAL_CONDITION_EXPLANATIONS.find((c) => c.id === conditionId)
  if (!knowledge) return null
  const levelMeta = EXPLANATION_LEVEL_META.find((m) => m.id === level)
  const content = knowledge.levels[level]
  if (!levelMeta || !content) return null
  return {
    conditionId: knowledge.id,
    version: knowledge.version,
    canonicalTitle: knowledge.canonicalTitle,
    icd10: knowledge.icd10,
    icd11: knowledge.icd11,
    level,
    levelRank: levelMeta.rank,
    levelLabel: levelMeta.label,
    audience: levelMeta.audience,
    headline: content.headline,
    explanation: content.explanation,
    keyPoints: content.keyPoints,
    redFlags: content.redFlags,
    guidelineCitations: knowledge.guidelineCitations,
    lastEvidenceReviewIso: knowledge.lastEvidenceReviewIso,
  }
}

export function getExplainabilityCoverage(): {
  readonly canonicalConditionsCount: number
  readonly levelsPerCondition: 6
  readonly totalVerifiedViews: number
  readonly coverageDisclosure: string
} {
  const count = CANONICAL_CONDITION_EXPLANATIONS.length
  return {
    canonicalConditionsCount: count,
    levelsPerCondition: 6,
    totalVerifiedViews: count * 6,
    coverageDisclosure: `Measured coverage: ${count} canonical versioned condition models × 6 explainability levels (${count * 6} views). Unlisted conditions must be reviewed directly with a licensed clinician.`,
  }
}

export interface SdmOptionInput {
  readonly optionId: string
  readonly label: string
  readonly baselineRiskPer100: number
  readonly interventionRiskPer100: number
  readonly harmRiskPer100: number
  readonly horizonYears: number
  readonly dailyBurdenSummary: string
  readonly costBurdenSummary: string
}

export interface SdmOptionEvaluated {
  readonly optionId: string
  readonly label: string
  readonly baselineRiskPer100: number
  readonly interventionRiskPer100: number
  readonly absoluteRiskReductionPer100: number
  readonly numberNeededToTreat: number | null
  readonly harmRiskPer100: number
  readonly numberNeededToHarm: number | null
  readonly horizonYears: number
  readonly naturalFrequencyStatement: string
  readonly dailyBurdenSummary: string
  readonly costBurdenSummary: string
  readonly relativeRiskOnlyDisallowed: true
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10))
}

export function evaluateSharedDecisionMaking(options: readonly SdmOptionInput[]): readonly SdmOptionEvaluated[] {
  return options.map((o) => {
    const base = clamp100(o.baselineRiskPer100)
    const inter = clamp100(o.interventionRiskPer100)
    const harm = clamp100(o.harmRiskPer100)
    const arr = Math.round((base - inter) * 10) / 10
    const nnt = arr > 0 ? Math.ceil(100 / arr) : null
    const nnh = harm > 0 ? Math.ceil(100 / harm) : null
    const naturalFrequencyStatement =
      arr > 0
        ? `Over ${o.horizonYears} year(s), out of 100 people like you, about ${base} experience the event without this option vs ${inter} with it — roughly ${arr} fewer events per 100 people (NNT ~${nnt}), while ~${harm} per 100 may experience notable side effects.`
        : `Over ${o.horizonYears} year(s), out of 100 people like you, about ${base} experience the event at baseline vs ${inter} with this option, with ~${harm} per 100 experiencing notable side effects.`
    return {
      optionId: o.optionId,
      label: o.label,
      baselineRiskPer100: base,
      interventionRiskPer100: inter,
      absoluteRiskReductionPer100: arr,
      numberNeededToTreat: nnt,
      harmRiskPer100: harm,
      numberNeededToHarm: nnh,
      horizonYears: o.horizonYears,
      naturalFrequencyStatement,
      dailyBurdenSummary: o.dailyBurdenSummary,
      costBurdenSummary: o.costBurdenSummary,
      relativeRiskOnlyDisallowed: true,
    }
  })
}

export interface TeachBackItem {
  readonly domain: 'diagnosis_clarity' | 'medication_plan' | 'red_flag_action' | 'followup_plan'
  readonly patientRestatement: string
  readonly confirmedClear: boolean
}

export interface TeachBackEvaluation {
  readonly confirmedCount: number
  readonly totalCount: number
  readonly readyForDischargeOrClosure: boolean
  readonly supportiveClarifications: readonly string[]
}

const SUPPORTIVE_PROMPTS: Readonly<Record<TeachBackItem['domain'], string>> = {
  diagnosis_clarity: 'Let us walk through what is happening inside your body one more time in plain everyday words so nothing feels unclear.',
  medication_plan: 'Let us review when and how to take each medicine together, and write a simple daily checklist.',
  red_flag_action: 'Let us clearly list the warning signs that mean you should seek urgent care right away.',
  followup_plan: 'Let us confirm the exact follow-up date, next lab/check, and how to reach the clinic if questions come up.',
}

export function evaluateTeachBackCheck(items: readonly TeachBackItem[]): TeachBackEvaluation {
  const confirmedCount = items.filter((i) => i.confirmedClear && i.patientRestatement.trim().length >= 6).length
  const totalCount = items.length
  const supportiveClarifications = items
    .filter((i) => !(i.confirmedClear && i.patientRestatement.trim().length >= 6))
    .map((i) => SUPPORTIVE_PROMPTS[i.domain])
  return {
    confirmedCount,
    totalCount,
    readyForDischargeOrClosure: totalCount > 0 && confirmedCount === totalCount,
    supportiveClarifications,
  }
}
