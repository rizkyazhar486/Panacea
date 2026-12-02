import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FITUR_DARI_HUB, type Fitur } from '../../lib/katalogFitur'
import { FEATURE_GLYPH_SVG_PATHS, inferFeatureVisual, type FeatureChartKind, type FeatureGlyphId } from '../../lib/navigation/featureMap'

type Domain = 'body' | 'clinical' | 'for-you'
type Bucket = 'all' | 'core' | 'data' | 'action'

const DOMAIN_COPY: Record<Domain, { label: string; accent: string }> = {
  body: { label: 'Your Body', accent: '#34d399' },
  clinical: { label: 'Clinical', accent: '#fb7185' },
  'for-you': { label: 'For You', accent: '#f472b6' },
}

const CLINICAL_PATHS = new Set([
  '/body-explorer', '/radiology', '/frontier-health', '/knowledge-bridge', '/electrophysiology', '/genome-lab',
  '/med-study', '/osce-ukmppd', '/evidence', '/drug-info', '/clinical-calculators', '/clinical-scores', '/translator',
  '/chatbot', '/emr', '/emergency', '/second-opinion', '/consult', '/hospitals', '/pharmacy', '/orders', '/data-lab',
])

const FOR_YOU_PATHS = new Set([
  '/feed', '/community', '/clubs', '/keuangan', '/markets', '/sports-scores', '/messages', '/profile',
  '/scripture', '/hadith', '/prayer-times', '/prophet-stories', '/education', '/life-compass', '/ikigai',
  '/harada', '/gratitude', '/resilience-stories', '/connect', '/my-story', '/planning', '/my-materials',
])

function textOf(feature: Fitur) {
  return `${feature.grup} ${feature.nama} ${feature.apa} ${feature.kw}`.toLowerCase()
}

function matchesDomain(feature: Fitur, domain: Domain) {
  const text = textOf(feature)
  if (domain === 'for-you') {
    return FOR_YOU_PATHS.has(feature.to)
      || /social|community|friend|partner|relationship|family|story|journal|gratitude|resilience|purpose|ikigai|goal|planning|career|finance|money|budget|wallet|market|invest|club|message|profile|account|faith|religion|prayer|hadith|scripture|prophet|mental|habit|attention|motivation/.test(text)
  }
  if (domain === 'clinical') {
    return CLINICAL_PATHS.has(feature.to) || /clinical|medical|disease|drug|pharma|anatom|physiol|radiolog|imaging|genom|gene|dna|evidence|research|trial|diagnos|score|calculator|lab|emr|care|hospital|consult|emergency/.test(text)
  }
  return /fitness|longevity|sleep|recovery|readiness|training|workout|movement|nutrition|hydration|body|composition|health data|wearable|device|heart rate|hrv|spo2|vital|zone 2|vo2|strength|running|cycling|swim|posture|metabolic/.test(text)
}

function bucketOf(feature: Fitur): Exclude<Bucket, 'all'> {
  const text = textOf(feature)
  if (/data|lab|score|metric|track|wearable|monitor|record|emr|genom|gene|imaging|radiolog/.test(text)) return 'data'
  if (/plan|program|workout|consult|care|assistant|chat|emergency|pharmacy|order|reminder|guide|simulator|tool|calculator/.test(text)) return 'action'
  return 'core'
}

function canonical(feature: Fitur, domain: Domain) {
  if (domain === 'body') {
    const body: Record<string, string> = {
      '/body': '/fitness-hub?view=body',
      '/shape-forming': '/fitness-hub?view=character',
      '/latihan': '/fitness-hub?view=training',
      '/training-plan': '/fitness-hub?view=training&t=rencana',
      '/workout': '/fitness-hub?view=workout&t=sesi',
      '/recovery': '/fitness-hub?view=recovery',
      '/tubuh': '/fitness-hub?view=numbers',
      '/nutrition': '/fitness-hub?view=nutrition',
      '/health-data': '/fitness-hub?view=health-data',
      '/data-lab': '/fitness-hub?view=labs',
      '/longevity': '/fitness-hub?view=longevity',
      '/vitapulse': '/fitness-hub?view=vitapulse',
    }
    return body[feature.to] ?? feature.to
  }
  return feature.to
}

function RailGlyph({ glyph }: { glyph: FeatureGlyphId }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={FEATURE_GLYPH_SVG_PATHS[glyph]} />
    </svg>
  )
}

function RailMiniChart({ kind, values, pct, color }: { kind: FeatureChartKind; values: readonly number[]; pct: number; color: string }) {
  if (kind === 'ring') {
    const r = 8
    const c = 2 * Math.PI * r
    const dash = (pct / 100) * c
    return (
      <svg viewBox="0 0 42 20" width="40" height="18" aria-hidden="true">
        <circle cx="11" cy="10" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2.4" />
        <circle cx="11" cy="10" r={r} fill="none" stroke={color} strokeWidth="2.4" strokeDasharray={`${dash.toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 11 10)" />
        <text x="23" y="13" fill={color} fontSize="8" fontWeight="800" fontFamily="monospace">{pct}%</text>
      </svg>
    )
  }
  if (kind === 'bars') {
    return (
      <svg viewBox="0 0 42 20" width="40" height="18" aria-hidden="true">
        {values.map((v, i) => {
          const h = Math.max(4, Math.round((v / 100) * 16))
          return <rect key={i} x={2 + i * 6.5} y={18 - h} width="4.4" height={h} rx="1.2" fill={i === 5 ? '#fde68a' : color} />
        })}
      </svg>
    )
  }
  const pts = values.map((v, i) => `${(2 + i * 7.4).toFixed(1)},${18 - Math.round((v / 100) * 14)}`).join(' ')
  return (
    <svg viewBox="0 0 42 20" width="40" height="18" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SuperPageCapabilityRail({ domain, initialLimit = 24 }: { domain: Domain; initialLimit?: number }) {
  const [query, setQuery] = useState('')
  const [bucket, setBucket] = useState<Bucket>('all')
  const [expanded, setExpanded] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const config = DOMAIN_COPY[domain]

  const items = useMemo(() => {
    const seen = new Set<string>()
    const needle = query.trim().toLowerCase()
    return FITUR_DARI_HUB.filter((feature) => matchesDomain(feature, domain)).filter((feature) => {
      const key = `${feature.to}|${feature.nama}`
      if (seen.has(key)) return false
      seen.add(key)
      if (bucket !== 'all' && bucketOf(feature) !== bucket) return false
      if (needle && !textOf(feature).includes(needle)) return false
      return true
    })
  }, [bucket, domain, query])

  const previewLimit = Math.min(initialLimit, 10)
  const visible = expanded ? items : items.slice(0, previewLimit)

  return (
    <section
      className="pmd-surface-card overflow-hidden rounded-[16px] p-3.5 sm:p-4"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      aria-label={`${config.label} capabilities`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border"
            style={{
              color: config.accent,
              backgroundColor: 'var(--surface-secondary)',
              borderColor: 'var(--separator)',
            }}
          >
            <RailGlyph glyph={domain === 'body' ? 'flame' : domain === 'clinical' ? 'heart' : 'users'} />
          </span>
          <h2 className="truncate text-base font-bold tracking-tight sm:text-lg" style={{ color: 'var(--text-primary)' }}>{config.label}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setFindOpen((value) => !value)}
            className="min-h-11 cursor-pointer rounded-full border border-black/10 px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-500/40 dark:border-white/15 dark:text-slate-200"
            aria-expanded={findOpen}
          >
            {findOpen ? 'Close find' : 'Find'}
          </button>
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setExpanded((value) => !value)}
            className="min-h-11 cursor-pointer rounded-full border border-black/10 px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-500/40 dark:border-white/15 dark:text-slate-200"
            aria-expanded={expanded}
          >
            {expanded ? 'Compact' : `All ${items.length}`}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {findOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: .14 }}
            className="mt-3 border-t border-black/8 pt-3 dark:border-white/[.08]"
          >
            <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar" aria-label="Capability filters">
              {(['all', 'core', 'data', 'action'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setBucket(item)}
                  aria-pressed={bucket === item}
                  className={`min-h-11 shrink-0 cursor-pointer rounded-full border px-3 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    bucket === item
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-[#00a857]'
                      : 'border-black/8 text-slate-500 hover:border-black/20 dark:border-white/[.08] dark:text-white/60'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            <label className="flex min-h-11 items-center gap-2 border-b border-black/10 px-0.5 focus-within:border-[#00a857] dark:border-white/[.12]">
              <span className="text-slate-400" aria-hidden>⌕</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tools"
                className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
              />
              {query && (
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setQuery('')}
                  className="grid min-h-11 min-w-11 place-items-center text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-white"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </label>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        layout
        transition={{ duration: .18 }}
        className={`mt-3 grid gap-2.5 ${
          expanded
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
            : 'grid-flow-col auto-cols-[156px] overflow-x-auto pb-1 no-scrollbar sm:auto-cols-[176px]'
        }`}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((feature) => {
            const vis = inferFeatureVisual(feature.to, feature.nama, feature.kw)
            return (
              <motion.div
                key={`${feature.to}|${feature.nama}`}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: .12 }}
              >
                <Link
                  to={canonical(feature, domain)}
                  title={`${feature.nama} — ${feature.apa}`}
                  aria-label={`${feature.nama}: ${feature.apa}`}
                  className="group flex min-h-[74px] flex-col justify-between rounded-2xl border border-black/8 bg-slate-50/70 p-2.5 transition-colors hover:border-emerald-500/40 hover:bg-white dark:border-white/[.09] dark:bg-white/[.03] dark:hover:bg-white/[.06]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-black/8 bg-white dark:border-white/15 dark:bg-black/40" style={{ color: config.accent }}>
                      <RailGlyph glyph={vis.glyph} />
                    </span>
                    <RailMiniChart kind={vis.chartKind} values={vis.chartValues} pct={vis.gaugePct} color={config.accent} />
                  </div>
                  <span className="sr-only">{feature.grup}</span>
                  <strong className="mt-1.5 line-clamp-1 text-[11px] font-semibold leading-tight text-slate-800 transition-colors group-hover:text-[#00a857] dark:text-white/90">
                    {feature.nama}
                  </strong>
                </Link>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </motion.div>

      {items.length === 0 && (
        <div className="mt-3 border-t border-black/8 py-4 text-xs font-semibold text-slate-500 dark:border-white/[.08] dark:text-white/42">
          No tools match
        </div>
      )}
    </section>
  )
}

export default SuperPageCapabilityRail
