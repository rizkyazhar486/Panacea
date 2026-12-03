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
  readonly mechanisticProgression?: string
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
  {
    id: 'hiv_infection',
    version: '2026.2.0',
    canonicalTitle: 'HIV Infection & Antiretroviral Care',
    icd10: 'B20',
    icd11: '1C62',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['WHO Consolidated Guidelines on HIV Prevention, Testing & Treatment', 'Kemenkes RI PNPK Tata Laksana HIV'],
    mechanisticProgression: 'Retroviral gp120-CD4/CCR5 entry -> reverse transcription & proviral integration -> progressive CD4+ T-cell depletion & chronic immune activation -> opportunistic susceptibility if untreated -> viral suppression (U=U) under daily ART.',
    levels: {
      level1_child_plain: {
        headline: 'A tiny germ weakens body defense soldiers, and daily medicine puts it to sleep',
        explanation: 'HIV hides inside the white blood cells that fight germs. Taking daily antiretroviral medicine stops the virus from making copies so your defense cells stay strong and healthy.',
        keyPoints: ['HIV does not spread through hugging, sharing plates, or shaking hands', 'Daily medicine keeps people living with HIV healthy for a full life', 'Regular viral load checks confirm the medicine is working'],
        redFlags: ['Persistent high fever, severe shortness of breath, stiff neck, or sudden vision changes'],
      },
      level2_patient_actionable: {
        headline: 'Daily antiretroviral therapy suppresses HIV to undetectable levels (U=U)',
        explanation: 'Consistent daily ART blocks viral replication, restores CD4 immune counts, prevents AIDS-related infections, and maintains Undetectable = Untransmittable (U=U) for sexual transmission when viral load stays durably suppressed.',
        keyPoints: ['Take ART at a consistent daily time and never pause without medical supervision', 'Attend scheduled HIV RNA viral load and CD4/metabolic monitoring', 'Discuss TB preventive therapy, vaccines, and partner testing/PrEP openly'],
        redFlags: ['New neurological weakness, severe headache with fever, severe oral/esophageal pain, or hypoxemia'],
      },
      level3_family_caregiver: {
        headline: 'Stigma-free household support dramatically improves lifelong ART adherence',
        explanation: 'Supportive privacy, non-judgmental medication reminders, and understanding that casual household contact carries zero transmission risk protect both physical and mental health.',
        keyPoints: ['Normal household sharing of utensils, laundry, and hugs is completely safe', 'Support confidential refill planning and clinic follow-ups', 'Encourage prompt evaluation for persistent cough or unexplained weight loss'],
        redFlags: ['Acute confusion, seizures, persistent fever > 2 weeks, or progressive breathlessness'],
      },
      level4_medical_student: {
        headline: 'Lentiviral CD4+ depletion, immune activation, and stage-based prophylaxis',
        explanation: 'HIV-1 infects CD4+ T-lymphocytes and macrophages via CCR5/CXCR4 coreceptors, driving gut-associated lymphoid depletion, microbial translocation, and opportunistic infection risk when CD4 falls below 200 cells/uL.',
        keyPoints: ['Screen baseline HIV RNA, CD4, HBsAg, anti-HCV, syphilis, CrCl, and active TB before starting ART', 'First-line WHO regimen: TDF + 3TC/FTC + DTG unless contraindicated', 'Distinguish opportunistic infection vs IRIS after ART initiation'],
        redFlags: ['Cryptococcal meningitis signs (headache, photophobia, raised ICP) before immediate ART start'],
      },
      level5_physician_clinical: {
        headline: 'Rapid ART initiation, OI exclusion, and long-term cardiometabolic stewardship',
        explanation: 'Initiate integrase-inhibitor-based ART rapidly once cryptococcal and TB meningitis are excluded. Monitor viral suppression at 3–6 months, check renal/bone safety on TDF, and manage drug–drug interactions (e.g., rifampicin doubling DTG dose).',
        keyPoints: ['Verify rifampicin + DTG 50 mg BID adjustment when co-treating TB', 'Provide cotrimoxazole prophylaxis per CD4/WHO clinical stage criteria', 'Monitor weight, lipids, glucose, and hepatitis B co-infection flares'],
        redFlags: ['Virologic failure (>1000 copies/mL after adherence support) requiring resistance workup or CNS OI deterioration'],
      },
      level6_subspecialist_research: {
        headline: 'Latent proviral reservoirs, long-acting injectables, and immune reconstitution dynamics',
        explanation: 'Replication-competent proviral DNA persists in long-lived resting memory CD4+ T cells despite suppressive ART; research focuses on long-acting cabotegravir/rilpivirine, broadly neutralizing antibodies, and reservoir decay biomarkers.',
        keyPoints: ['Endpoints: durable HIV-1 RNA < 50 copies/mL, integrase resistance barrier, low-level viremia trajectories', 'Evidence gap: scalable curative reservoir clearance without host toxicity'],
        redFlags: ['Multiclass drug-resistant HIV with declining CD4 despite optimized background regimen'],
      },
    },
  },
  {
    id: 'pulmonary_tuberculosis',
    version: '2026.2.0',
    canonicalTitle: 'Pulmonary Tuberculosis (TB)',
    icd10: 'A15.0',
    icd11: '1B10',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['WHO Consolidated Guidelines on Tuberculosis 2024', 'Kemenkes RI PNPK Tuberkulosis'],
    mechanisticProgression: 'Aerosol droplet inhalation -> alveolar macrophage phagocytosis -> caseating granuloma formation -> cavitary reactivation & airway shedding -> bactericidal sterilization with multi-drug therapy.',
    levels: {
      level1_child_plain: {
        headline: 'Slow lung bacteria need a full multi-month course of special medicines to clear',
        explanation: 'TB bacteria grow slowly inside the lungs and cause a long cough. Taking all prescribed TB medicines every day until the doctor finishes the course clears the bacteria completely.',
        keyPoints: ['Wear a mask and keep windows open while contagious early in treatment', 'Keep taking medicine even after you feel much better', 'Family members living together should get a simple TB check'],
        redFlags: ['Coughing up large amounts of blood, severe trouble breathing, or yellow eyes/skin'],
      },
      level2_patient_actionable: {
        headline: 'Curable bacterial lung infection requiring uninterrupted multi-drug therapy',
        explanation: 'Drug-susceptible pulmonary TB is curable when combination antibiotics are taken completely without skipped doses. Stopping early lets surviving bacteria become drug-resistant.',
        keyPoints: ['Complete both intensive and continuation phases with adherence support', 'Expect harmless orange-red urine/tears from rifampicin', 'Report persistent nausea, vomiting, dark urine, blurred vision, or tingling immediately'],
        redFlags: ['Massive hemoptysis, jaundice/right-upper-quadrant pain (drug-induced liver injury), or acute dyspnea'],
      },
      level3_family_caregiver: {
        headline: 'Ventilation, cough hygiene, and household contact screening protect the family',
        explanation: 'Opening windows for airflow, supporting daily medication tracking (PMO), and screening children and adults in the same home prevent household spread and catch latent infection early.',
        keyPoints: ['Sunlight and cross-ventilation rapidly reduce airborne droplet density', 'Ensure young children (<5 years) in contact are evaluated for TB preventive therapy', 'Watch for side effects like yellowing eyes or rash and call the clinic promptly'],
        redFlags: ['Worsening confusion, persistent high fever, severe vomiting, or coughing frank blood'],
      },
      level4_medical_student: {
        headline: 'Delayed-type hypersensitivity granuloma, Xpert MTB/RIF molecular diagnosis, and RHZE',
        explanation: 'Acid-fast M. tuberculosis resists phagolysosomal killing, triggering Th1 IFN-gamma granulomas. Rapid molecular NAAT (TCM / Xpert MTB/RIF) simultaneously confirms MTB and rpoB rifampicin resistance.',
        keyPoints: ['Standard DS-TB regimen: 2HRZE / 4HR with weight-banded dosing and pyridoxine for neuropathy risk', 'Monitor sputum smear conversion at month 2 and end of treatment', 'Always screen for HIV co-infection and diabetes mellitus'],
        redFlags: ['ALT/AST > 3× ULN with symptoms or > 5× ULN asymptomatic (hepatotoxicity hold protocol)'],
      },
      level5_physician_clinical: {
        headline: 'Molecular DST-guided regimen selection, DILI surveillance, and MDR/RR-TB referral',
        explanation: 'Confirm bacteriologic diagnosis and rifampicin susceptibility before or at initiation. Manage drug-induced hepatotoxicity via structured hold and sequential reintroduction; refer RR/MDR-TB promptly to programmatic BPaLM/all-oral regimens.',
        keyPoints: ['Document baseline LFTs, renal function, HIV test, HbA1c/glucose, and visual acuity if ethambutol prolonged', 'Verify rifampicin CYP450 induction interactions (warfarin, DOACs, OCPs, DTG, calcineurin inhibitors)', 'Ensure mandatory public-health notification and household contact tracing'],
        redFlags: ['Rifampicin resistance on NAAT, severe hemoptysis, spontaneous pneumothorax, or TB meningitis'],
      },
      level6_subspecialist_research: {
        headline: 'Subpopulation persistence kinetics, shortened 4-month regimens, and host-directed therapy',
        explanation: 'Metabolically heterogeneous persister bacilli within necrotic caseum drive prolonged therapy requirements; clinical trials evaluate rifapentine-moxifloxacin 4-month DS-TB regimens and bedaquiline/pretomanid/linezolid pharmacokinetics.',
        keyPoints: ['Endpoints: 12-month relapse-free cure, culture conversion time, QTc and myelosuppression safety', 'Evidence gap: reliable blood transcriptomic biomarkers predicting sterile cure early'],
        redFlags: ['Pre-XDR/XDR-TB with emerging bedaquiline Rv0678 resistance mutations'],
      },
    },
  },
  {
    id: 'ischemic_stroke',
    version: '2026.2.0',
    canonicalTitle: 'Acute Ischemic Stroke & Neuro-Rehabilitation',
    icd10: 'I63.9',
    icd11: '8B11',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['AHA/ASA Acute Ischemic Stroke Guidelines', 'PERDOSNI Pedoman Nasional Stroke'],
    mechanisticProgression: 'Thromboembolic arterial occlusion -> regional cerebral blood flow drop -> salvageable ischemic penumbra vs necrotic core -> excitotoxicity & cytotoxic edema -> time-critical reperfusion & neuroplastic recovery.',
    levels: {
      level1_child_plain: {
        headline: 'A blocked brain blood pipe stops oxygen — fast hospital care saves brain cells',
        explanation: 'Every minute a blood vessel in the brain is blocked, brain cells lose oxygen. Spotting a droopy face, weak arm, or slurred speech and rushing to the ER immediately gives doctors time to open the vessel.',
        keyPoints: ['Remember FAST: Face droop, Arm weakness, Speech slurred, Time to call ER', 'Note the exact clock time the person was last seen completely normal', 'Early physical therapy helps the brain rewire new movement pathways'],
        redFlags: ['Sudden one-sided weakness, facial droop, speech loss, double vision, or sudden inability to walk'],
      },
      level2_patient_actionable: {
        headline: 'Time-critical emergency reperfusion followed by structured secondary prevention',
        explanation: 'Ischemic stroke occurs when a clot blocks blood flow to part of the brain. Emergency brain CT distinguishes clot from bleed so eligible patients receive clot-busting medicine or catheter removal, followed by blood pressure, lipid, and rehab care.',
        keyPoints: ['Go directly to a stroke-ready ER — do not wait to see if symptoms pass', 'Never give aspirin, food, or water before brain CT and swallow screening', 'Engage in early multidisciplinary stroke rehabilitation'],
        redFlags: ['Any sudden focal neurological deficit or sudden worsening drowsiness/headache'],
      },
      level3_family_caregiver: {
        headline: 'Record last-known-well time immediately and prevent post-stroke aspiration & falls',
        explanation: 'Knowing the exact time symptoms started determines eligibility for urgent thrombolysis. After discharge, safe swallowing techniques, daily rehab exercises, and strict medication adherence prevent recurrent stroke.',
        keyPoints: ['Bring the patient medication list (especially blood thinners) to the ER', 'Follow speech-therapist diet textures to prevent silent aspiration pneumonia', 'Watch for post-stroke depression and caregiver burnout'],
        redFlags: ['New weakness, choking/coughing with liquids, fever with rapid breathing, or acute confusion'],
      },
      level4_medical_student: {
        headline: 'Vascular territory localization, NIHSS scoring, and penumbral reperfusion windows',
        explanation: 'Non-contrast CT rapidly excludes hemorrhage while CTA/perfusion identifies large-vessel occlusion and salvageable mismatch penumbra. Classify etiology via TOAST (large-artery, cardioembolic, lacunar, other, cryptogenic).',
        keyPoints: ['Check capillary glucose immediately to exclude stroke mimic hypoglycemia', 'IV thrombolysis window <= 4.5h (extended only with perfusion imaging criteria); EVT up to 24h for LVO mismatch', 'Mandatory dysphagia screen prior to any oral intake'],
        redFlags: ['Malignant MCA edema with declining GCS or hemorrhagic transformation after thrombolysis'],
      },
      level5_physician_clinical: {
        headline: 'Code-Stroke door-to-needle execution, permissive BP targets, and TOAST secondary prevention',
        explanation: 'Target door-to-CT < 25 min and door-to-needle < 60 min in eligible patients. Maintain BP < 185/110 pre-tPA (< 180/105 post-tPA); otherwise allow permissive hypertension up to 220/120 in first 24–48h unless end-organ emergency.',
        keyPoints: ['Initiate short-course DAPT (21 days) for minor non-cardioembolic stroke (NIHSS <= 3) / high-risk TIA', 'Screen paroxysmal AFib for anticoagulation timing (1-3-6-12 / ELAN-informed risk balance)', 'High-intensity statin, carotid duplex/CTA, HbA1c, and early neuro-rehab referral'],
        redFlags: ['Post-thrombolysis acute neurological deterioration (>=4 NIHSS rise): stop infusion, STAT CT, reverse protocol'],
      },
      level6_subspecialist_research: {
        headline: 'Tenecteplase vs alteplase, large-core thrombectomy trials, and neuroplasticity modulation',
        explanation: 'Recent RCTs support tenecteplase non-inferiority/workflow superiority and endovascular benefit even in large ischemic cores (ASPECTS 3–5), while translational trials test closed-loop vagus-nerve paired motor rehabilitation.',
        keyPoints: ['Endpoints: 90-day mRS 0–2 shift analysis, sICH rate, first-pass eTICI 2c/3 recanalization', 'Evidence gap: neuroprotective adjuncts during ischemia–reperfusion before recanalization'],
        redFlags: ['Basilar artery occlusion presenting with fluctuating coma or locked-in syndrome'],
      },
    },
  },
  {
    id: 'major_depressive_disorder',
    version: '2026.2.0',
    canonicalTitle: 'Major Depressive Disorder',
    icd10: 'F32.9',
    icd11: '6A70',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['WHO mhGAP Intervention Guide', 'NICE Depression in Adults Guideline NG222'],
    mechanisticProgression: 'Biopsychosocial stressor + neuroendocrine HPA dysregulation + prefrontal-limbic circuit & synaptic plasticity alteration -> persistent anhedonia, mood & neurovegetative symptoms -> recovery via evidence-based psychotherapy, lifestyle, and pharmacotherapy.',
    levels: {
      level1_child_plain: {
        headline: 'A heavy mood illness in the brain that makes joy feel far away — and it is treatable',
        explanation: 'Depression is not laziness or weakness. It is a real health condition where brain mood signals slow down, making sleep, energy, and hope feel heavy. Talking therapy, support, and medical care help recovery.',
        keyPoints: ['You never have to carry heavy feelings alone', 'Small daily routines (sunlight, movement, sleep) help alongside care', 'Reach out to a trusted adult or clinician immediately if thoughts of self-harm appear'],
        redFlags: ['Any thoughts of hurting yourself, wanting to disappear, or feeling unsafe right now'],
      },
      level2_patient_actionable: {
        headline: 'Evidence-based psychological therapy, structured routines, and shared medication choices',
        explanation: 'Major depression affects mood, energy, sleep, appetite, and concentration for at least two weeks. Cognitive behavioral therapy (CBT), behavioral activation, structured exercise, and when indicated antidepressant therapy significantly improve remission rates.',
        keyPoints: ['Rule out medical contributors like thyroid dysfunction, anemia, or sleep apnea', 'Antidepressants typically require 2–6 weeks for full benefit — never stop abruptly', 'Create a written safety plan with emergency contacts'],
        redFlags: ['Active suicidal thoughts or plan, psychotic symptoms, or severe inability to eat/drink'],
      },
      level3_family_caregiver: {
        headline: 'Compassionate listening, safety vigilance, and reducing isolation accelerate recovery',
        explanation: 'Listening without minimizing feelings, helping with practical daily tasks, and supporting consistent therapy/follow-up visits protect recovery far more effectively than telling someone to "just cheer up."',
        keyPoints: ['Ask directly and calmly about safety if you notice hopelessness or withdrawal', 'Remove immediate lethal means during acute crisis while seeking urgent clinical care', 'Accompany follow-up appointments during early medication adjustments'],
        redFlags: ['Verbalized hopelessness with intent/plan, sudden calm after severe despair, or self-injury'],
      },
      level4_medical_student: {
        headline: 'DSM-5/ICD-11 criteria, bipolar exclusion, PHQ-9 tracking, and neurobiological correlates',
        explanation: 'Requires >= 5 symptoms for >= 2 weeks including depressed mood or anhedonia with functional impairment. Mandatory screening for prior hypomania/mania (MDQ) prevents antidepressant-induced bipolar switching.',
        keyPoints: ['Quantify baseline & serial severity with PHQ-9 (and item 9 suicide risk protocol)', 'Order targeted labs (TSH, CBC, B12/folate) to exclude reversible mimics', 'Match mild vs moderate-severe illness to psychotherapy alone vs combined CBT + SSRI'],
        redFlags: ['Suicidal intent/plan, catatonia, psychotic features, or postpartum severe mood shift'],
      },
      level5_physician_clinical: {
        headline: 'Stepped-care treatment, suicide risk stratification, and measurement-based follow-up',
        explanation: 'Establish immediate safety triage, screen bipolar spectrum and substance use, initiate stepped-care CBT/behavioral activation and first-line SSRI/SNRI when moderate-to-severe, and reassess tolerability & activation risk within 1–2 weeks.',
        keyPoints: ['Monitor adolescents/young adults closely during initial 4 weeks of SSRI initiation', 'Continue effective antidepressant therapy 6–9+ months post-remission to reduce relapse', 'Document crisis hotline, inpatient transfer criteria, and shared decision-making'],
        redFlags: ['Imminent self-harm risk, serotonin syndrome, or emerging manic switch requiring urgent psychiatric care'],
      },
      level6_subspecialist_research: {
        headline: 'Circuit-level neuroplasticity, inflammatory endophenotypes, and treatment-resistant depression',
        explanation: 'Treatment-resistant depression (TRD) research stratifies HPA-axis, CRP-elevated inflammatory, and default-mode/salience-network connectivity phenotypes, evaluating augmentation, TMS, ECT, and rapid-acting glutamatergic agents under strict protocols.',
        keyPoints: ['Endpoints: >= 50% MADRS/HAM-D response, full functional remission, sustained relapse prevention', 'Evidence gap: validated biological predictors guiding first-line monotherapy selection'],
        redFlags: ['Severe psychotic depression or catatonia requiring urgent inpatient ECT consideration'],
      },
    },
  },
  {
    id: 'chronic_kidney_disease',
    version: '2026.2.0',
    canonicalTitle: 'Chronic Kidney Disease (CKD)',
    icd10: 'N18.9',
    icd11: 'GB61',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['KDIGO 2024 Clinical Practice Guideline for CKD', 'PERNEFRI Konsensus PGK'],
    mechanisticProgression: 'Nephron injury (diabetes/HTN/glomerulonephritis) -> compensatory glomerular hyperfiltration & podocyte stress -> albuminuria & tubulointerstitial fibrosis -> declining eGFR, anemia, mineral-bone & cardiovascular risk.',
    levels: {
      level1_child_plain: {
        headline: 'Kidneys are gentle filters — protecting blood pressure and sugar keeps them working longer',
        explanation: 'Your two kidneys clean waste and extra water from your blood every minute. In chronic kidney disease, the filters tire slowly, often without pain, so protecting blood pressure, sugar, and avoiding harmful painkillers keeps them strong.',
        keyPoints: ['Kidney disease is often silent early — urine and blood checks find it early', 'Avoid frequent over-the-counter NSAID painkillers unless a doctor approves', 'Healthy salt levels and blood pressure protect kidney filters'],
        redFlags: ['Severe leg/face swelling, very little urine, trouble breathing lying flat, or severe weakness'],
      },
      level2_patient_actionable: {
        headline: 'Slowing kidney progression with BP control, SGLT2i/RAAS protection, and nephrotoxin avoidance',
        explanation: 'CKD means reduced kidney filtration (eGFR) or kidney damage markers (urine albumin) lasting over 3 months. Modern kidney-protective medicines, sodium moderation, diabetes/BP control, and avoiding NSAIDs dramatically slow progression.',
        keyPoints: ['Know both your eGFR and urine albumin-to-creatinine ratio (UACR)', 'Review every prescription, herb, and supplement for kidney safety', 'Report swelling, nausea, metallic taste, or shortness of breath promptly'],
        redFlags: ['Acute oliguria/anuria, chest pain, severe hyperkalemia weakness/palpitations, or uremic confusion'],
      },
      level3_family_caregiver: {
        headline: 'Meal sodium balance, safe medicine checks, and early specialist planning ease CKD care',
        explanation: 'Supporting lower-sodium home cooking, checking painkillers before taking them, and attending nephrology visits together reduce hospital admissions and prepare smoothly if advanced kidney care is ever needed.',
        keyPoints: ['Limit ultra-processed salty foods; adjust potassium/phosphorus only per lab results and dietitian advice', 'Keep an updated kidney-safe medication list for every clinic or ER visit', 'Discuss home blood pressure tracking and vaccination status'],
        redFlags: ['Sudden weight gain from fluid overload, persistent vomiting, confusion, or severe breathlessness'],
      },
      level4_medical_student: {
        headline: 'KDIGO CGA staging (Cause, G1–G5 eGFR, A1–A3 UACR) and secondary complications',
        explanation: 'Diagnose CKD by >= 3 months of eGFR < 60 mL/min/1.73m² (CKD-EPI 2021) or structural/albuminuria markers (UACR >= 30 mg/g). Screen for renal anemia, metabolic acidosis, secondary hyperparathyroidism, and elevated CVD risk.',
        keyPoints: ['ACEi/ARB reduces efferent arteriolar pressure; SGLT2i restores tubuloglomerular feedback', 'Expect benign <= 30% creatinine rise after RAAS/SGLT2i start without AKI', 'Renally dose antimicrobials, anticoagulants, and contrast protocols'],
        redFlags: ['Uremic pericarditis, refractory hyperkalemia (>6.0 mEq/L with ECG changes), or pulmonary edema'],
      },
      level5_physician_clinical: {
        headline: 'Four-pillar cardiorenal risk reduction and timely KFRE-guided nephrology referral',
        explanation: 'Stratify 2- and 5-year kidney failure risk (KFRE). Optimize BP (<120 mmHg systolic when tolerated per KDIGO), maximize tolerated ACEi/ARB in albuminuric CKD, initiate SGLT2i (eGFR >= 20), and evaluate non-steroidal MRA/statin therapy.',
        keyPoints: ['Monitor K+ and creatinine 2–4 weeks after RAAS/MRA titration', 'Refer to nephrology when eGFR < 30, UACR >= 300 mg/g, >5 mL/min/yr decline, or 5-yr KFRE > 3–5%', 'Manage CKD-MBD, iron-replete ESA thresholds, and sick-day drug rules'],
        redFlags: ['AEIOU emergent dialysis indications: Acidosis, Electrolytes (K+), Intoxications, Overload, Uremia'],
      },
      level6_subspecialist_research: {
        headline: 'Podocyte bioenergetics, spatial transcriptomics, and multi-agent glomerular protection',
        explanation: 'Current translational nephrology investigates combination SGLT2i + finerenone + GLP-1 RA additive slope preservation, APOL1-targeted small molecules, and biopsy single-cell spatial profiling to personalize immunomodulation.',
        keyPoints: ['Endpoints: chronic eGFR slope (mL/min/1.73m²/yr), >= 40% eGFR decline, ESKD/CV death composite', 'Evidence gap: optimal sequencing of non-steroidal MRAs in non-diabetic proteinuric CKD'],
        redFlags: ['Rapidly progressive glomerulonephritis (>50% eGFR loss over weeks) demanding urgent biopsy'],
      },
    },
  },
  {
    id: 'breast_malignancy_pathobiology',
    version: '2026.2.0',
    canonicalTitle: 'Breast Malignancy Screening & Molecular Pathobiology',
    icd10: 'C50.9',
    icd11: '2C6Z',
    lastEvidenceReviewIso: '2026-02-01',
    guidelineCitations: ['WHO Global Breast Cancer Initiative Framework', 'NCCN Breast Cancer Clinical Guidelines'],
    mechanisticProgression: 'Somatic driver alterations (e.g., PIK3CA/TP53/ERBB2 amplification) -> clonal ductal/lobular proliferation -> basement membrane invasion -> receptor-defined molecular subtypes (HR+/HER2-, HER2+, TNBC) -> multidisciplinary biomarker-guided care.',
    levels: {
      level1_child_plain: {
        headline: 'Some breast cells grow too fast into a lump — early checkups find it when treatment works best',
        explanation: 'Normally cells grow and stop neatly. In breast cancer, some cells forget to stop and form a lump. Checking early with a doctor and breast scans finds changes while treatments are gentler and much more effective.',
        keyPoints: ['Most breast lumps are NOT cancer, but every new lump deserves a calm checkup', 'Never rely on unproven herbal cures instead of a verified biopsy diagnosis', 'Early detection dramatically improves long-term recovery'],
        redFlags: ['A new hard painless lump, skin dimpling like orange peel, nipple retraction, or bloody discharge'],
      },
      level2_patient_actionable: {
        headline: 'Triple assessment (exam, imaging, core biopsy) guides personalized receptor-based care',
        explanation: 'Definitive diagnosis always requires tissue pathology (core needle biopsy), never an app or simulation. Biopsy tests hormone receptors (ER/PR) and HER2 status so oncology teams tailor surgery, targeted therapy, or radiation precisely.',
        keyPoints: ['Seek prompt clinical breast exam and diagnostic mammography/ultrasound for any new change', 'Ask your oncologist for your pathology subtype (ER, PR, HER2, grade, stage)', 'Bring a trusted family member to oncology planning visits'],
        redFlags: ['Rapidly swollen warm red breast skin (inflammatory sign), ulceration, or unexplained bone/neuro symptoms'],
      },
      level3_family_caregiver: {
        headline: 'Supporting timely diagnostic biopsy without delay or fear saves lives',
        explanation: 'Helping overcome fear of screening, accompanying diagnostic biopsy appointments, and supporting nutrition and emotional wellbeing throughout multidisciplinary therapy strongly improve outcomes.',
        keyPoints: ['Avoid delaying standard biopsy for unproven alternative remedies', 'Help track appointments, side effects, and fever precautions during chemotherapy', 'Connect with verified patient support groups and oncology nurses'],
        redFlags: ['Fever >= 38.0°C during active chemotherapy (neutropenic emergency — immediate ER evaluation)'],
      },
      level4_medical_student: {
        headline: 'BI-RADS imaging triage, core biopsy immunohistochemistry, and TNM staging',
        explanation: 'Evaluate palpable masses with triple assessment (clinical exam, targeted ultrasound/mammography with BI-RADS 0–6, core needle biopsy). Molecular subtype (Luminal A/B, HER2-enriched, Triple-Negative) drives systemic strategy.',
        keyPoints: ['Core needle biopsy preserves architecture and ER/PR/HER2/Ki-67 IHC (superior to FNA alone)', 'Screen hereditary risk (BRCA1/2, PALB2) when early-onset, bilateral, male, or strong family history', 'Distinguish DCIS non-invasive lesions from invasive ductal/lobular carcinoma'],
        redFlags: ['Febrile neutropenia, malignant spinal cord compression, or hypercalcemia of malignancy'],
      },
      level5_physician_clinical: {
        headline: 'Multidisciplinary tumor-board staging, neoadjuvant selection, and survivorship surveillance',
        explanation: 'Coordinate surgical, medical, and radiation oncology via tumor board once core pathology and clinical staging are confirmed. Prioritize neoadjuvant systemic therapy in locally advanced, HER2+, or stage II–III TNBC to guide post-op escalation.',
        keyPoints: ['Ensure baseline cardiac LVEF before anthracycline or anti-HER2 therapy', 'Offer genetic counseling/testing per NCCN criteria and fertility preservation before systemic therapy', 'Monitor endocrine adherence, bone density (AIs), and lymphedema prevention'],
        redFlags: ['Rapid erythematous peau d-orange presentation (rule out inflammatory breast cancer urgently)'],
      },
      level6_subspecialist_research: {
        headline: 'ctDNA minimal residual disease, ADC targeting (HER2-low), and CDK4/6 resistance pathways',
        explanation: 'Precision breast oncology integrates genomic recurrence assays (Oncotype DX/MammaPrint), antibody-drug conjugates across HER2-low expression, ESR1/PIK3CA liquid biopsy tracking, and ctDNA molecular relapse interception trials.',
        keyPoints: ['Endpoints: pathological complete response (pCR), invasive disease-free survival (iDFS), overall survival', 'Evidence gap: prospective clinical utility of ctDNA-triggered early therapy switching'],
        redFlags: ['Leptomeningeal carcinomatosis or visceral crisis demanding immediate multidisciplinary escalation'],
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
  readonly mechanisticProgression?: string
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
    mechanisticProgression: knowledge.mechanisticProgression,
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
