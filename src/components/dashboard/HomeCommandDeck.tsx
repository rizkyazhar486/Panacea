import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { FITUR_DARI_HUB } from '../../lib/katalogFitur'
import { gabungKatalog, saringPeran, rutaKanonik as canonical, type EntriKatalog } from '../../lib/katalogLengkap'
import { NAV_UNTUK_PENGATURAN } from '../../data/navPengaturan'
import { FEATURE_GLYPH_SVG_PATHS, inferFeatureVisual, type FeatureChartKind, type FeatureGlyphId } from '../../lib/navigation/featureMap'
import { useStore } from '../../lib/store'
import { getUsageCounts } from '../../lib/usage'
import { pintasanTerpakai } from '../../lib/pintasanTerpakai'
import '../../styles/home-human-interface.css'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'
import { SearchableSelect } from '../ui/SearchableSelect'

type Domain = 'Your Body' | 'Clinical' | 'For You'

function textOf(feature: EntriKatalog) {
  return `${feature.label} ${feature.apa} ${feature.kw} ${feature.group}`
}

function domainOf(feature: EntriKatalog): Domain {
  const text = textOf(feature).toLowerCase()
  if (/clinical|score|risk|emergency|drug|hospital|diagnos|medical|emr|osce|radiology|calculator|evidence/.test(text)) return 'Clinical'
  if (/social|community|feed|club|message|story|faith|prayer|adzan|quran|relig|finance|money|market|wallet|account|profile/.test(text)) return 'For You'
  return 'Your Body'
}

function DeckGlyph({ glyph }: { glyph: FeatureGlyphId }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={FEATURE_GLYPH_SVG_PATHS[glyph]} />
    </svg>
  )
}

function DeckMiniSpark({ kind, values, pct }: { kind: FeatureChartKind; values: readonly number[]; pct: number }) {
  if (kind === 'ring') {
    const r = 7
    const c = 2 * Math.PI * r
    const dash = (pct / 100) * c
    return (
      <svg viewBox="0 0 36 18" width="34" height="16" aria-hidden="true">
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeDasharray={`${dash.toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 9 9)" />
        <text x="19" y="12" fill="currentColor" fontSize="7.5" fontWeight="800" fontFamily="monospace">{pct}</text>
      </svg>
    )
  }
  const pts = values.map((v, i) => `${(2 + i * 6.2).toFixed(1)},${16 - Math.round((v / 100) * 12)}`).join(' ')
  return (
    <svg viewBox="0 0 36 18" width="34" height="16" aria-hidden="true">
      <polyline points={pts} fill="none" stroke="#22d3ee" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function HomeCommandDeck() {
  const { account } = useStore()
  const peran = account?.role ?? 'pasien'
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(true)
  const [openGroup, setOpenGroup] = useState<string | null>(null)

  const uniqueFeatures = useMemo(() => {
    const gabungan = saringPeran(gabungKatalog(FITUR_DARI_HUB, NAV_UNTUK_PENGATURAN), peran)
    const seen = new Set<string>()
    return gabungan.filter((feature) => {
      if (feature.to === '/' || feature.to === '/semua-fitur') return false
      const key = canonical(feature.to)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [peran])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return uniqueFeatures.filter((feature) => !needle || textOf(feature).toLowerCase().includes(needle))
  }, [query, uniqueFeatures])

  const searching = query.trim().length > 0

  const pintasan = useMemo(
    () => pintasanTerpakai(uniqueFeatures, getUsageCounts(), canonical),
    [uniqueFeatures],
  )

  const groups = useMemo(() => {
    const bucket = new Map<string, EntriKatalog[]>()
    for (const feature of filtered) {
      const key = feature.group
      const list = bucket.get(key)
      if (list) list.push(feature)
      else bucket.set(key, [feature])
    }
    const menurutUkuran = [...bucket.entries()]
      .map(([name, items]) => ({ name, items }))
      .sort((a, b) => b.items.length - a.items.length)

    if (!searching && pintasan.length > 0) {
      return [{ name: 'Most used', items: pintasan }, ...menurutUkuran]
    }
    return menurutUkuran
  }, [filtered, pintasan, searching])

  const showIndex = expanded || searching
  const selectedGroup = useMemo(() => {
    if (groups.length === 0) return null
    return (
      groups.find((g) => g.name === openGroup) ??
      groups.find((g) => g.name === 'Longevity') ??
      groups.find((g) => g.name !== 'Most used') ??
      groups[0]
    )
  }, [groups, openGroup])
  const visibleGroups = searching ? groups : selectedGroup ? [selectedGroup] : []

  return (
    <section
      data-panacea-command-surface
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="panacea-command-surface"
      aria-label="Panacea capabilities"
    >
      <div className="panacea-command-topline">
        <div className="flex items-center gap-2.5">
          <h2 className="panacea-command-title">Explore</h2>
          <BatasKlaimKesehatan permukaan="wellness.home-command" className="inline-block" />
        </div>

        <label className="panacea-command-search-wrap">
          <span className="sr-only">Search Panacea capabilities</span>
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 opacity-50"
          >
            <circle cx="11" cy="11" r="7.5" />
            <path d="m20 20-3.8-3.8" />
          </svg>
          <input
            className="panacea-command-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search Panacea…"
            autoComplete="off"
          />
        </label>

        <button
          type="button"
          data-pmd-native="true"
          className="panacea-command-index-toggle"
          aria-expanded={showIndex}
          onClick={() => setExpanded((value) => !value)}
        >
          {showIndex ? 'Hide capabilities' : `All ${uniqueFeatures.length} capabilities`}
        </button>
      </div>

      {!showIndex && pintasan.length > 0 ? (
        <nav className="panacea-command-recents" aria-label="Most used capabilities">
          {pintasan.map((feature) => {
            const vis = inferFeatureVisual(feature.to, feature.label, feature.kw)
            return (
              <Link
                key={`recent-${feature.label}-${canonical(feature.to)}`}
                to={canonical(feature.to)}
                className="panacea-command-recent"
                title={feature.apa || feature.label}
              >
                <DeckGlyph glyph={vis.glyph} />
                <span>{feature.label}</span>
                <DeckMiniSpark kind={vis.chartKind} values={vis.chartValues} pct={vis.gaugePct} />
              </Link>
            )
          })}
        </nav>
      ) : null}

      {showIndex ? (
        <div className="panacea-bento" data-searching={searching} aria-label="Capability index" aria-live={searching ? 'polite' : 'off'}>
          {!searching && groups.length > 0 ? (
            <>
              <div className="md:hidden">
                <SearchableSelect
                  id="home-command-category-mobile"
                  aria-label="Capability category"
                  searchPlaceholder="Search category…"
                  value={selectedGroup?.name ?? ''}
                  onChange={(e) => setOpenGroup(e.target.value)}
                  className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 shadow-2xs dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
                >
                  {groups.map((group) => (
                    <option key={group.name} value={group.name}>
                      {group.name} ({group.items.length})
                    </option>
                  ))}
                </SearchableSelect>
              </div>
              <aside className="panacea-bento-sidebar" aria-label="Capability categories">
                {groups.map((group) => {
                  const active = selectedGroup?.name === group.name
                  const groupVis = inferFeatureVisual(group.items[0]?.to ?? '/', group.name)
                  return (
                    <button
                      key={group.name}
                      type="button"
                      data-pmd-native="true"
                      className="panacea-bento-head"
                      data-active={active}
                      aria-pressed={active}
                      onClick={() => setOpenGroup(group.name)}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <DeckGlyph glyph={groupVis.glyph} />
                        <span className="panacea-bento-name">{group.name}</span>
                      </span>
                      <span className="panacea-bento-count" aria-hidden>{group.items.length}</span>
                    </button>
                  )
                })}
              </aside>
            </>
          ) : null}

          <div className="panacea-bento-detail">
            {visibleGroups.map((group) => {
              const groupVis = inferFeatureVisual(group.items[0]?.to ?? '/', group.name)
              return (
                <section
                  key={group.name}
                  className="panacea-bento-panel"
                  aria-label={`${group.name}, ${group.items.length} capabilities`}
                >
                  <header className="panacea-bento-panel-head">
                    <span className="flex min-w-0 items-center gap-2">
                      <DeckGlyph glyph={groupVis.glyph} />
                      <h3 className="panacea-bento-panel-title">{group.name}</h3>
                    </span>
                    <span className="panacea-bento-count">{group.items.length}</span>
                  </header>

                  <ul className="panacea-bento-items" role="list">
                    {group.items.map((feature) => {
                      const vis = inferFeatureVisual(feature.to, feature.label, feature.kw)
                      return (
                        <li key={`${feature.label}-${canonical(feature.to)}`}>
                          <Link
                            to={canonical(feature.to)}
                            className="panacea-command-result"
                            title={feature.apa || feature.label}
                          >
                            <span className="panacea-command-result-main flex items-center gap-2.5">
                              <DeckGlyph glyph={vis.glyph} />
                              <span className="panacea-command-result-title">{feature.label}</span>
                              <span className="sr-only panacea-command-result-meta">{domainOf(feature)}</span>
                            </span>
                            <DeckMiniSpark kind={vis.chartKind} values={vis.chartValues} pct={vis.gaugePct} />
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
            {groups.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm font-semibold text-slate-500 dark:text-white/50">No matching capabilities</div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  )
}

export default HomeCommandDeck
