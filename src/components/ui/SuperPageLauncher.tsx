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
import { AdaptiveDialog } from '../../shared/adaptive/AdaptiveDialog'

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
    <div className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-12">
      {SUPER_PAGES.map((space, index) => {
        const Icon = ICONS[space.id]
        // 4 top cards (3 cols each) + 3 bottom cards (4 cols each) for a tight 2-row zero-scroll cockpit fit.
        const colSpanClass = index < 4 ? 'sm:col-span-3' : 'sm:col-span-4'

        return (
          <Link
            key={space.id}
            to={space.to}
            title={`${space.label} — ${space.cue}`}
            className={`group flex h-full min-h-[46px] items-center gap-2.5 rounded-xl border px-3 py-2 transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-500/40 active:scale-[0.99] ${colSpanClass}`}
            data-superpage={space.id}
            data-human-state-source={space.stateSource}
            aria-label={'Open ' + space.label}
            style={{
              backgroundColor: 'var(--surface-secondary)',
              borderColor: 'var(--separator)',
            }}
          >
            <span
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg"
              style={{
                backgroundColor: 'var(--surface-primary)',
                color: 'var(--accent-brand)',
                border: '1px solid var(--separator)',
              }}
              aria-hidden
            >
              <Icon size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-[12.5px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                {space.label}
              </strong>
              <small className="mt-0.5 block truncate text-[10.5px] leading-tight sm:hidden" style={{ color: 'var(--text-tertiary)' }}>
                {space.cue}
              </small>
            </span>
            <span
              className="shrink-0 text-[11px] transition-transform duration-150 group-hover:translate-x-0.5"
              style={{ color: 'var(--text-tertiary)' }}
              aria-hidden
            >
              →
            </span>
          </Link>
        )
      })}
    </div>
  )
}

export function SuperPageLauncher() {
  const [mapOpen, setMapOpen] = useState(false)

  return (
    <section
      className="pmd-superpage-launcher pmd-surface-card p-3 sm:p-3.5"
      style={{ borderRadius: '20px' }}
      aria-label="Panacea category pages"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="pmd-type-eyebrow">Spaces</span>
          <strong className="pmd-type-title text-[13px] font-semibold">
            Seven connected lenses
          </strong>
        </div>

        <button
          type="button"
          data-pmd-native="true"
          onClick={() => setMapOpen(true)}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition hover:brightness-95 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 sm:min-h-[34px]"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            color: 'var(--text-primary)',
            border: '1px solid var(--separator)',
          }}
        >
          <IconSparkle size={13} className="text-[#00a857]" />
          <span>Orbit Map</span>
        </button>
      </div>

      <CategoryGrid />

      {mapOpen && (
        <AdaptiveDialog
          isOpen={mapOpen}
          onClose={() => setMapOpen(false)}
          title="Orbit Map"
          subtitle="Seven connected lenses of one canonical human state"
          maxWidth="4xl"
          footer={(
            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setMapOpen(false)}
              className="pmd-btn-secondary w-full rounded-xl px-4 py-2 text-sm font-semibold sm:w-auto"
            >
              Done
            </button>
          )}
        >
          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7">
              <Suspense
                fallback={(
                  <div
                    className="grid min-h-[360px] place-items-center rounded-2xl border text-xs font-semibold"
                    style={{ borderColor: 'var(--separator)', color: 'var(--text-tertiary)' }}
                  >
                    Loading orbit map…
                  </div>
                )}
              >
                <FeatureMapOrbit icons={ICONS} />
              </Suspense>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-2 lg:col-span-5">
              {SUPER_PAGES.map((space) => {
                const Icon = ICONS[space.id]
                return (
                  <Link
                    key={`map-list-${space.id}`}
                    to={space.to}
                    onClick={() => setMapOpen(false)}
                    className="pmd-surface-card group flex min-h-[44px] flex-1 items-center gap-3 px-3.5 py-2 transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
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
                      <strong className="block text-[13px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>
                        {space.label}
                      </strong>
                      <small className="block text-[11px] leading-tight" style={{ color: 'var(--text-tertiary)' }}>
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
        </AdaptiveDialog>
      )}
    </section>
  )
}

export default SuperPageLauncher
