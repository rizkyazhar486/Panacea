// Metrik kaki untuk klip WALK/RUN (blocker D7): asimetri kiri-kanan dan penilaian selip kaki terhadap kriteria eksplisit.
// Murni & deterministik. Tidak ada ambang klinis di sini: kriteria selalu diberikan pemanggil, dan satu-satunya bawaan
// (RESEARCH_FOOT_SLIDE_CRITERIA) adalah penanda teknik untuk penelitian, BUKAN nilai dari literatur dan BUKAN tervalidasi klinis.

export type AsymmetryResult =
  | { ok: true; absoluteDifference: number; relativeDifferencePercent: number | null; meanMagnitude: number }
  | { ok: false; reason: 'missing' | 'not_finite' | 'unit_mismatch' | 'frame_mismatch' }

export interface SidedValue {
  value: number | null | undefined
  unit: string
  /** Kerangka koordinat/pengukuran (mis. "pelvis-relative"); kiri dan kanan harus sama. */
  frame: string
}

/**
 * absolute_difference = |kiri − kanan|
 * relative_difference_percent = 100 · |kiri − kanan| / mean(|kiri|, |kanan|)
 * Penyebut nol (kedua sisi 0) → relatif `null` (tidak terdefinisi), bukan 0 tebakan. Data hilang, NaN/Infinity,
 * unit atau kerangka koordinat berbeda → ditolak.
 */
export function footAsymmetry(left: SidedValue | null | undefined, right: SidedValue | null | undefined): AsymmetryResult {
  if (!left || !right || left.value == null || right.value == null) return { ok: false, reason: 'missing' }
  if (typeof left.value !== 'number' || typeof right.value !== 'number' || !Number.isFinite(left.value) || !Number.isFinite(right.value)) {
    return { ok: false, reason: 'not_finite' }
  }
  if (left.unit !== right.unit) return { ok: false, reason: 'unit_mismatch' }
  if (left.frame !== right.frame) return { ok: false, reason: 'frame_mismatch' }
  const absoluteDifference = Math.abs(left.value - right.value)
  const meanMagnitude = (Math.abs(left.value) + Math.abs(right.value)) / 2
  return { ok: true, absoluteDifference, meanMagnitude, relativeDifferencePercent: meanMagnitude === 0 ? null : (100 * absoluteDifference) / meanMagnitude }
}

export interface FootSlideCriteria {
  maxRmsMm: number
  maxPeakMm: number
  minStancePhases: number
  /** Asal kriteria; wajib agar angka tidak tampak seperti standar klinis. */
  provenance: string
}

/** Penanda penelitian yang bisa diatur; dipilih agen sebagai batas kerja teknik, tidak bersumber literatur. */
export const RESEARCH_FOOT_SLIDE_CRITERIA: FootSlideCriteria = {
  maxRmsMm: 15,
  maxPeakMm: 30,
  // Satu siklus WALK/RUN tertutup memuat tepat satu fase tumpu per kaki (fase yang melintasi jahitan loop dihitung SATU kali), jadi 2 adalah
  // jumlah terbanyak yang mungkin dari satu siklus; 3 tidak pernah tercapai. Nilai 2 = kedua kaki terwakili.
  minStancePhases: 2,
  provenance: 'engineering research placeholder; not from literature; not clinically validated',
}

export interface FootSlideMeasure {
  stance_phases?: number
  stance_frames?: number
  slide_rms_mm?: number
  slide_max_mm?: number
}

export type FootSlideVerdict =
  | { status: 'within'; criteria: FootSlideCriteria }
  | { status: 'exceeds'; criteria: FootSlideCriteria; failed: Array<'rms' | 'peak'> }
  | { status: 'unmeasurable'; criteria: FootSlideCriteria; reason: 'invalid_criteria' | 'no_stance' | 'too_few_phases' | 'insufficient_frames' | 'missing_values' }

const nonNeg = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

/** Menilai satu ukuran selip. Statistik tipis atau data hilang = "unmeasurable", tidak pernah lulus/gagal tebakan. */
export function evaluateFootSlide(m: FootSlideMeasure | null | undefined, criteria: FootSlideCriteria): FootSlideVerdict {
  if (!nonNeg(criteria?.maxRmsMm) || !nonNeg(criteria.maxPeakMm) || !Number.isInteger(criteria.minStancePhases) || criteria.minStancePhases < 1 || typeof criteria.provenance !== 'string' || !criteria.provenance.trim()) {
    return { status: 'unmeasurable', criteria, reason: 'invalid_criteria' }
  }
  const phases = m?.stance_phases
  if (!nonNeg(phases) || phases === 0) return { status: 'unmeasurable', criteria, reason: 'no_stance' }
  if (!Number.isInteger(phases)) return { status: 'unmeasurable', criteria, reason: 'too_few_phases' }
  if (phases < criteria.minStancePhases) return { status: 'unmeasurable', criteria, reason: 'too_few_phases' }
  // Preserve the established error classification when slide values themselves are invalid.
  if (!nonNeg(m?.slide_rms_mm) || !nonNeg(m?.slide_max_mm) || m.slide_rms_mm > m.slide_max_mm) return { status: 'unmeasurable', criteria, reason: 'missing_values' }
  // Only award an assessment when sample counts are sufficient; never invent a stance.
  if (!Number.isInteger(m?.stance_frames) || (m?.stance_frames ?? 0) < 3 * phases) {
    return { status: 'unmeasurable', criteria, reason: 'insufficient_frames' }
  }
  const failed: Array<'rms' | 'peak'> = []
  if (m.slide_rms_mm > criteria.maxRmsMm) failed.push('rms')
  if (m.slide_max_mm > criteria.maxPeakMm) failed.push('peak')
  return failed.length ? { status: 'exceeds', criteria, failed } : { status: 'within', criteria }
}

/** Explicit teaching-animation duration criterion, separate from slip and clinical validity. */
export interface BilateralStanceCriteria {
  minDurationPercent: number
  minSamplesPerPhase: number
  provenance: string
}
export interface StanceDurationSamples {
  frames: number
  fps: number
  /** Consecutive, loop-unwrapped timestamps per single-side contact phase. */
  phases: readonly unknown[]
}
export interface StanceDurationEvidence {
  longestPhaseSamples: number
  /** Fraction of the cycle represented by sampled contact frames. */
  sampleOccupancyPercent: number
  /** First-to-last observed contact-frame span; excludes the unobserved boundary intervals. */
  observedSpanPercent: number
}
export type BilateralStanceDurationVerdict =
  | { status: 'observed-threshold-met' | 'sampling-dependent' | 'below-sampled-threshold'; criteria: BilateralStanceCriteria; sides: Record<'L' | 'R', StanceDurationEvidence> }
  | { status: 'unmeasurable'; criteria: BilateralStanceCriteria; reason: 'invalid_criteria' | 'invalid_samples' | 'missing_bilateral_contact' }

/**
 * Distinguish sampled frame occupancy from observed first-to-last contact span.
 * This is a discrete animation diagnostic, not an estimate of unsampled contact
 * onset/offset, a force-plate measurement, or a substitute for foot-slide acceptance.
 * No default duration threshold: the caller supplies its documented provenance.
 */
export function evaluateBilateralStanceDuration(input: StanceDurationSamples | null | undefined, criteria: BilateralStanceCriteria): BilateralStanceDurationVerdict {
  const fail = (reason: 'invalid_criteria' | 'invalid_samples' | 'missing_bilateral_contact'): BilateralStanceDurationVerdict => ({ status: 'unmeasurable', criteria, reason })
  if (!nonNeg(criteria?.minDurationPercent) || criteria.minDurationPercent <= 0 || criteria.minDurationPercent > 100 ||
      !Number.isSafeInteger(criteria.minSamplesPerPhase) || criteria.minSamplesPerPhase < 2 ||
      typeof criteria.provenance !== 'string' || !criteria.provenance.trim()) return fail('invalid_criteria')
  if (!input || !Number.isSafeInteger(input.frames) || input.frames < criteria.minSamplesPerPhase ||
      !nonNeg(input.fps) || input.fps <= 0 || !Array.isArray(input.phases) || input.phases.length > 2 * input.frames) return fail('invalid_samples')
  const longest = { L: 0, R: 0 }
  const seen = { L: new Map<number, number>(), R: new Map<number, number>() }
  for (const [phaseIndex, raw] of input.phases.entries()) {
    if (!raw || typeof raw !== 'object') return fail('invalid_samples')
    const phase = raw as { side?: unknown; t?: unknown }
    if (phase.side !== 'L' && phase.side !== 'R') return fail('invalid_samples')
    if (!Array.isArray(phase.t) || phase.t.length < criteria.minSamplesPerPhase || phase.t.length > input.frames) return fail('invalid_samples')
    let previous: number | null = null
    for (const time of phase.t) {
      if (!nonNeg(time)) return fail('invalid_samples')
      const rawFrame = time * input.fps
      const frame = Math.round(rawFrame)
      if (!Number.isSafeInteger(frame) || Math.abs(rawFrame - frame) > 1e-6 || frame < 0 || frame >= 2 * input.frames ||
          (previous !== null && frame !== previous + 1)) return fail('invalid_samples')
      const cycleFrame = frame % input.frames
      if (seen[phase.side].has(cycleFrame)) return fail('invalid_samples') // no double-counted overlap / seam
      seen[phase.side].set(cycleFrame, phaseIndex)
      previous = frame
    }
    longest[phase.side] = Math.max(longest[phase.side], phase.t.length)
  }
  // The extractor must provide maximal contiguous runs, not split adjacent
  // contact samples into artificial short phases (including at the loop seam).
  for (const side of ['L', 'R'] as const) for (const [frame, phaseIndex] of seen[side]) {
    const successor = seen[side].get((frame + 1) % input.frames)
    if (successor !== undefined && successor !== phaseIndex) return fail('invalid_samples')
  }
  if (!longest.L || !longest.R) return fail('missing_bilateral_contact')
  const side = (count: number): StanceDurationEvidence => ({
    longestPhaseSamples: count,
    sampleOccupancyPercent: 100 * count / input.frames,
    observedSpanPercent: 100 * (count - 1) / input.frames,
  })
  const sides = { L: side(longest.L), R: side(longest.R) }
  const minimum = criteria.minDurationPercent
  const status = Object.values(sides).every(x => x.observedSpanPercent >= minimum) ? 'observed-threshold-met'
    : Object.values(sides).some(x => x.sampleOccupancyPercent < minimum) ? 'below-sampled-threshold' : 'sampling-dependent'
  return { status, criteria, sides }
}
