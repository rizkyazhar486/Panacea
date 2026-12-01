import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  IconActivity,
  IconBook,
  IconEMR,
  IconHeart,
  IconSparkle,
  IconStethoscope,
  IconUser,
} from '../icons'
import { SUPER_PAGES, type SuperPageId } from '../../lib/superPages'
import { WhenNear } from '../../shared/ui/WhenNear'

const FeatureMapOrbit = lazy(() => import('./FeatureMapOrbit'))

const ICONS = {
  human: IconActivity,
  health: IconHeart,
  clinical: IconStethoscope,
  explore: IconBook,
  simulate: IconSparkle,
  records: IconEMR,
  'for-you': IconUser,
} satisfies Record<SuperPageId, typeof IconHeart>

function CategoryGrid() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {SUPER_PAGES.map((space) => {
        const Icon = ICONS[space.id]
        return (
          <Link
            key={space.id}
            to={space.to}
            title={`${space.label} — ${space.cue}`}
            className="pmd-surface-card group flex min-h-[52px] items-center gap-2.5 px-3 py-2 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
            data-superpage={space.id}
            data-human-state-source={space.stateSource}
            aria-label={'Open ' + space.label}
            style={{ borderRadius: '14px' }}
          >
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                color: 'var(--accent-brand)',
                border: '1px solid var(--separator)',
              }}
              aria-hidden
            >
              <Icon size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-[13px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                {space.label}
              </strong>
              <small className="block truncate text-[10.5px] leading-tight" style={{ color: 'var(--text-tertiary)' }}>
                {space.cue}
              </small>
            </span>
          </Link>
        )
      })}
    </div>
  )
}

export function SuperPageLauncher() {
  // Default to crisp macOS/iOS Grid so Home shows scannable lenses without a giant empty orbit box;
  // interactive 3D/SVG orbit Map stays 1 tap away.
  const [view, setView] = useState<'map' | 'grid'>('grid')

  return (
    <section
      className="pmd-superpage-launcher pmd-scroll-section"
      aria-label="Panacea category pages"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="pmd-type-eyebrow">Spaces</span>
          <strong className="pmd-type-title text-sm font-semibold sm:text-[15px]">
            One human state, seven connected lenses
          </strong>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-full p-1"
          style={{ backgroundColor: 'var(--surface-secondary)', border: '1px solid var(--separator)' }}
          role="group"
          aria-label="Feature map view"
        >
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setView('grid')}
            aria-pressed={view === 'grid'}
            className="min-h-[44px] min-w-[64px] cursor-pointer rounded-full px-3.5 text-xs font-semibold transition-colors"
            style={
              view === 'grid'
                ? {
                    backgroundColor: 'var(--surface-primary)',
                    color: 'var(--text-primary)',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                    border: '1px solid var(--separator)',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-tertiary)',
                    border: '1px solid transparent',
                  }
            }
          >
            Grid
          </button>
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => setView('map')}
            aria-pressed={view === 'map'}
            className="min-h-[44px] min-w-[64px] cursor-pointer rounded-full px-3.5 text-xs font-semibold transition-colors"
            style={
              view === 'map'
                ? {
                    backgroundColor: 'var(--surface-primary)',
                    color: 'var(--text-primary)',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                    border: '1px solid var(--separator)',
                  }
                : {
                    backgroundColor: 'transparent',
                    color: 'var(--text-tertiary)',
                    border: '1px solid transparent',
                  }
            }
          >
            Map
          </button>
        </div>
      </div>

      {view === 'map' ? (
        // Cohesive 2-column Split View: Orbit Map on the left + 7 Space directory on the right (no empty white void).
        <div className="grid grid-cols-1 items-center gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <WhenNear minHeight={420}>
              <Suspense fallback={<CategoryGrid />}>
                <FeatureMapOrbit icons={ICONS} />
              </Suspense>
            </WhenNear>
          </div>

          <div className="min-w-0 lg:col-span-6">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SUPER_PAGES.map((space) => {
                const Icon = ICONS[space.id]
                return (
                  <Link
                    key={`map-list-${space.id}`}
                    to={space.to}
                    className="pmd-surface-card group flex min-h-[56px] items-center gap-3 px-3.5 py-2.5 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
                    style={{ borderRadius: '14px' }}
                  >
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                      style={{
                        backgroundColor: 'var(--surface-secondary)',
                        color: 'var(--accent-brand)',
                        border: '1px solid var(--separator)',
                      }}
                      aria-hidden
                    >
                      <Icon size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[13px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                        {space.label}
                      </strong>
                      <small className="block truncate text-[11px] leading-tight" style={{ color: 'var(--text-tertiary)' }}>
                        {space.cue}
                      </small>
                    </span>
                    <span
                      className="shrink-0 text-xs transition-transform duration-150 group-hover:translate-x-0.5"
                      style={{ color: 'var(--text-tertiary)' }}
                      aria-hidden
                    >
                      ↗
                    </span>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        <CategoryGrid />
      )}
    </section>
  )
}

export default SuperPageLauncher
