/**
 * Fetal biometry -> estimated fetal weight engine (BX-5).
 *
 * Computes estimated fetal weight (EFW) from fetal biometry with the Hadlock
 * four-parameter regression. It deliberately does NOT place that weight against a
 * growth reference. The WHO chart's EFW distribution is asymmetric by its authors'
 * own finding, so a mean with a single standard deviation cannot represent it; the
 * published percentile tables read by `fetalBiometry.ts` do that comparison instead.
 *
 * Units: gestational age in weeks, BPD/HC/AC/FL in centimetres, EFW in grams.
 *
 * Citations:
 * 1. Hadlock FP, Harrist RB, Sharman RS, Deter RL, Park SK. Estimation of fetal
 *    weight with the use of head, body, and femur measurements - a prospective
 *    study. Am J Obstet Gynecol. 1985;151(3):333-337. PMID 3881966,
 *    doi:10.1016/0002-9378(85)90298-4. Its abstract reports 1 SD = 7.5% for the
 *    head + body + femur models.
 * 2. Kiserud T, et al. The World Health Organization Fetal Growth Charts. PLoS Med.
 *    2017;14(1):e1002220. PMID 28118360, doi:10.1371/journal.pmed.1002220. Its
 *    methods state that WHO calculated EFW "by including HC, AC, and FL in Hadlock
 *    et al.'s third formula", so a four-parameter EFW carries a formula mismatch
 *    against that chart and the mismatch has to travel with the number.
 */

export const FETAL_GROWTH_DISCLAIMER =
  'Biometric weight estimate - not a growth-percentile verdict, an obstetric intervention or a delivery decision' as const;

export const FETAL_GROWTH_SOURCE = Object.freeze({
  citation:
    'Hadlock FP et al. Am J Obstet Gynecol. 1985;151(3):333-337 (PMID: 3881966) for the estimated-fetal-weight regression; Kiserud T, et al. WHO Fetal Growth Charts. PLoS Med. 2017;14(1):e1002220 (PMID: 28118360) for the percentile reference applied downstream.',
  pmids: Object.freeze(['3881966', '28118360']),
  verifiedFrom: 'abstract' as const,
  tableVerified: false as const,
});

/** Hadlock 1985 reports 1 SD = 7.5% for the head + body + femur weight models. */
export const HADLOCK_ONE_SD_PERCENT = 7.5 as const;

/**
 * WHO built its EFW chart on Hadlock's third formula (HC, AC, FL). This engine
 * computes the four-parameter formula, which includes BPD, so the two differ.
 */
export const WHO_REFERENCE_FORMULA_NOTE =
  'The WHO fetal growth chart was built on Hadlock formula 3 (HC, AC, FL); this estimate uses the four-parameter formula including BPD, so comparing it with that chart carries a formula mismatch.' as const;

export interface HadlockBiometryInput {
  readonly gestationalAgeWeeks: number;
  readonly bpdCm: number;
  readonly hcCm: number;
  readonly acCm: number;
  readonly flCm: number;
}

export type FetalGrowthFailureReason =
  | 'invalid-input'
  | 'gestational-age-out-of-range'
  | 'non-chronological-scans';

export interface FetalGrowthPointSuccess {
  readonly ok: true;
  readonly gestationalAgeWeeks: number;
  readonly efwGrams: number;
  readonly oneSdPercent: typeof HADLOCK_ONE_SD_PERCENT;
  readonly oneSdGrams: number;
  readonly formula: string;
  readonly referenceFormulaNote: typeof WHO_REFERENCE_FORMULA_NOTE;
  readonly truthClass: 'derived';
  readonly label: typeof FETAL_GROWTH_DISCLAIMER;
  readonly source: typeof FETAL_GROWTH_SOURCE;
}

export interface FetalGrowthFailure {
  readonly ok: false;
  readonly reason: FetalGrowthFailureReason;
  readonly detail: string;
  readonly truthClass: 'derived';
  readonly label: typeof FETAL_GROWTH_DISCLAIMER;
}

export type FetalGrowthResult = FetalGrowthPointSuccess | FetalGrowthFailure;

function tolak(reason: FetalGrowthFailureReason, detail: string): FetalGrowthFailure {
  return Object.freeze({
    ok: false,
    reason,
    detail,
    truthClass: 'derived',
    label: FETAL_GROWTH_DISCLAIMER,
  });
}

export function evaluateHadlockFetalGrowth(input: HadlockBiometryInput): FetalGrowthResult {
  if (!input || typeof input !== 'object') {
    return tolak('invalid-input', 'HadlockBiometryInput object is required.');
  }

  const { gestationalAgeWeeks: ga, bpdCm, hcCm, acCm, flCm } = input;
  if (![ga, bpdCm, hcCm, acCm, flCm].every(v => typeof v === 'number' && Number.isFinite(v))) {
    return tolak(
      'invalid-input',
      'All biometric parameters and gestational age must be finite numbers.',
    );
  }

  if (ga < 14 || ga > 40) {
    return tolak(
      'gestational-age-out-of-range',
      `Gestational age (${ga} weeks) is outside the supported domain [14, 40] weeks.`,
    );
  }

  if (bpdCm <= 1 || bpdCm > 13 || hcCm <= 5 || hcCm > 45 || acCm <= 5 || acCm > 48 || flCm <= 0.5 || flCm > 11) {
    return tolak(
      'invalid-input',
      'Biometric measurements (BPD, HC, AC, FL in cm) are outside physiological fetal bounds.',
    );
  }

  const log10Efw =
    1.3596 -
    0.00386 * acCm * flCm +
    0.0064 * hcCm +
    0.00061 * bpdCm * acCm +
    0.0424 * acCm +
    0.174 * flCm;
  const efwGrams = Number(Math.pow(10, log10Efw).toFixed(2));

  return Object.freeze({
    ok: true,
    gestationalAgeWeeks: ga,
    efwGrams,
    oneSdPercent: HADLOCK_ONE_SD_PERCENT,
    oneSdGrams: Number(((efwGrams * HADLOCK_ONE_SD_PERCENT) / 100).toFixed(2)),
    formula:
      'log10(EFW) = 1.3596 - 0.00386*AC*FL + 0.0064*HC + 0.00061*BPD*AC + 0.0424*AC + 0.174*FL (Hadlock 1985, four parameters, lengths in cm, EFW in g)',
    referenceFormulaNote: WHO_REFERENCE_FORMULA_NOTE,
    truthClass: 'derived',
    label: FETAL_GROWTH_DISCLAIMER,
    source: FETAL_GROWTH_SOURCE,
  });
}

export interface FetalGrowthVelocitySuccess {
  readonly ok: true;
  readonly firstScan: FetalGrowthPointSuccess;
  readonly secondScan: FetalGrowthPointSuccess;
  readonly intervalWeeks: number;
  readonly gramsPerDay: number;
  readonly truthClass: 'derived';
  readonly label: typeof FETAL_GROWTH_DISCLAIMER;
}

export type FetalGrowthVelocityResult = FetalGrowthVelocitySuccess | FetalGrowthFailure;

export function evaluateSerialFetalGrowthVelocity(
  earlier: HadlockBiometryInput,
  later: HadlockBiometryInput,
): FetalGrowthVelocityResult {
  const first = evaluateHadlockFetalGrowth(earlier);
  if (!first.ok) return first;
  const second = evaluateHadlockFetalGrowth(later);
  if (!second.ok) return second;

  const intervalWeeks = Number((second.gestationalAgeWeeks - first.gestationalAgeWeeks).toFixed(4));
  if (intervalWeeks <= 0) {
    return tolak(
      'non-chronological-scans',
      `Second scan GA (${second.gestationalAgeWeeks}w) must be strictly greater than first scan GA (${first.gestationalAgeWeeks}w).`,
    );
  }

  const gramsPerDay = Number(((second.efwGrams - first.efwGrams) / (intervalWeeks * 7)).toFixed(2));

  return Object.freeze({
    ok: true,
    firstScan: first,
    secondScan: second,
    intervalWeeks,
    gramsPerDay,
    truthClass: 'derived',
    label: FETAL_GROWTH_DISCLAIMER,
  });
}
