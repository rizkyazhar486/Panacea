/** Pure, lightweight tile ornaments. Importing a glyph does not construct the full feature catalog. */
export type FeatureGlyphId =
  | 'heart'
  | 'brain'
  | 'lungs'
  | 'dna'
  | 'chart'
  | 'pill'
  | 'shield'
  | 'bolt'
  | 'compass'
  | 'users'
  | 'spark'
  | 'clock'
  | 'flame'
  | 'wave'
  | 'layers'
  | 'target'

export type FeatureChartKind =
  | 'sparkline'
  | 'ring'
  | 'bars'
  | 'ecg'
  | 'radar'
  | 'wave'

export const FEATURE_GLYPH_SVG_PATHS: Readonly<Record<FeatureGlyphId, string>> = {
  heart: 'M19.5 12.6 12 20l-7.5-7.4A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 7.5 6.2Z M7.5 12h2l1.4-2.5 2.1 5 1.4-2.5h2',
  brain: 'M12 5a3 3 0 0 0-5.4-1.3A2.8 2.8 0 0 0 4 9a3 3 0 0 0 .8 5A3 3 0 0 0 12 18.5a3 3 0 0 0 7.2-4.5A2.8 2.8 0 0 0 20 9a3 3 0 0 0-8-4Z M12 5v13.5',
  lungs: 'M12 4v11 M12 9c-3 0-5 2.5-5 6.5S9.5 19 12 16c2.5 3 5 1.5 5-0.5S15 9 12 9Z',
  dna: 'M7 4c0 4 10 4 10 8s-10 4-10 8 M17 4c0 4-10 4-10 8s10 4 10 8 M8.5 7h7 M8.5 17h7',
  chart: 'M4 19h16 M7 17v-6 M12 17V7 M17 17V4.5',
  pill: 'M8.5 15.5 15.5 8.5 M6.4 17.6a4.5 4.5 0 0 1 0-6.4l4.8-4.8a4.5 4.5 0 0 1 6.4 6.4l-4.8 4.8a4.5 4.5 0 0 1-6.4 0Z',
  shield: 'M12 3 19 6v5.4c0 4.5-3 8.2-7 9.6-4-1.4-7-5.1-7-9.6V6l7-3Z M12 8.5v6 M9 11.5h6',
  bolt: 'M13 3 5 13h6l-1 8 9-11h-6l0-7Z',
  compass: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z M15.5 8.5l-2 5-5 2 2-5 5-2Z',
  users: 'M9 5.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5 M16 7a2.3 2.3 0 1 0 0 4.6 M15 19c.5-2 1.8-3.2 3.8-3.2',
  spark: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3Z',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z M12 7.5V12l3.2 2',
  flame: 'M12 3c2 3 5.5 5.2 5.5 9.5a5.5 5.5 0 0 1-11 0c0-2.6 1.5-4.8 3-6.2 0 2 1.2 3.2 2.2 3.2.8 0 1.3-1.2.3-6.5Z',
  wave: 'M2.5 12h3l2-5 3 10 3-8 2 5 2-2h4',
  layers: 'M12 3.5 20 8l-8 4.5L4 8l8-4.5Z M4 12.5l8 4.5 8-4.5 M4 16.5l8 4.5 8-4.5',
  target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
}

const CHART_KINDS: readonly FeatureChartKind[] = ['sparkline', 'ring', 'bars', 'ecg', 'radar', 'wave']

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h >>> 0)
}

/**
 * Logo and ornament for a feature tile. The shape comes from a hash of the route, so it carries no measurement:
 * tiles must never print a number or a fill level from it, or it would read as the person's own data.
 */
export function inferFeatureVisual(to: string, label: string, kw = ''): {
  glyph: FeatureGlyphId
  chartKind: FeatureChartKind
  chartValues: readonly number[]
} {
  const hay = `${to} ${label} ${kw}`.toLowerCase()
  let glyph: FeatureGlyphId = 'chart'
  if (/heart|cardio|pulse|rppg|bpm|ecg|qtc|stroke|timi|grace|framingham|blood/.test(hay)) glyph = 'heart'
  else if (/brain|mind|mental|psych|neuro|cognitive|memory|epworth|chatbot|second/.test(hay)) glyph = 'brain'
  else if (/lung|breath|air|spo2|apnea|aa-gradient|lights-criteria|perc|wells/.test(hay)) glyph = 'lungs'
  else if (/gene|dna|snp|family|phenoage|biological-age|telomere/.test(hay)) glyph = 'dna'
  else if (/pill|drug|med|pharmacy|supplement|vaccine|empiric|therapy|alcohol|caffeine|substance/.test(hay)) glyph = 'pill'
  else if (/emergency|first-aid|allergy|shield|nrp|neonatal|resuscitation|toxin/.test(hay)) glyph = 'shield'
  else if (/connect|community|club|social|feed|message|resilience|story|donor|profile/.test(hay)) glyph = 'users'
  else if (/sleep|chronotype|fasting|clock|nap|alarm|posture-breaks/.test(hay)) glyph = 'clock'
  else if (/workout|training|athlete|lari|run|crossfit|gym|hyrox|endurance|thermal|flame|calorie|macro|nutrition/.test(hay)) glyph = 'flame'
  else if (/vocal|wave|electrophysiology|sound|binaural|fisiologi|battery|readiness/.test(hay)) glyph = 'wave'
  else if (/body|organ|anatomy|radiology|scan|fetal|dermatology|aesthetic|shape/.test(hay)) glyph = 'layers'
  else if (/compass|ikigai|harada|goal|planning|visit-prep|life/.test(hay)) glyph = 'compass'
  else if (/simulator|bio-simulator|frontier|predictive|what-if|ai|game/.test(hay)) glyph = 'spark'
  else if (/test|assessment|screen|check|target|ottawa|braden/.test(hay)) glyph = 'target'
  else if (/bolt|power|speed|energy|hydration|fluid|electrolyte/.test(hay)) glyph = 'bolt'

  const seed = hashSeed(`${to}:${label}`)
  const chartKind = CHART_KINDS[seed % CHART_KINDS.length]
  const chartValues = Array.from({ length: 6 }, (_, idx) => {
    const v = 24 + ((seed >> (idx * 3)) % 68)
    return Math.max(18, Math.min(96, v))
  })
  return { glyph, chartKind, chartValues }
}
