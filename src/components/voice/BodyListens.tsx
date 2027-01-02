import { useEffect, useMemo, useState } from 'react'
import { BODY_REGIONS, bodyNow, hearBody, type Heard, type Spot } from '../../domains/voice/engine/heardBody.ts'

const SIDE = { id: { right: 'kanan', left: 'kiri' }, en: { right: 'right', left: 'left' } } as const
/** The render is 640 × 1251, so a percentage of its width is about half as much of its height. */
const WIDTH_TO_HEIGHT = 640 / 1251
const FADE = 'radial-gradient(ellipse 62% 56% at 50% 50%, #000 70%, transparent 100%)'
const keyOf = (h: Heard) => `${h.region}:${h.side ?? ''}`
const regionOf = (h: Heard) => BODY_REGIONS.find((r) => r.id === h.region)!

function spotsOf(h: Heard): Spot[] {
  const { spots } = regionOf(h)
  return h.side ? spots.filter((s) => s.side === h.side) : spots
}

/** One calm brightening when a place is first heard. Nothing keeps moving. */
function arrive(glow: HTMLElement | null): void {
  if (!glow || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  glow.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.25)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' })
}

/**
 * The reference body lights up where the conversation is, while it is being spoken. Each light keeps the words that
 * caused it. It shows what was said, never what it might mean.
 */
export function BodyListens({ transcript, lang }: { transcript: string; lang: 'id' | 'en' }) {
  const id = lang === 'id'
  const places = useMemo(() => bodyNow(hearBody(transcript)), [transcript])
  const said = places.filter((h) => h.state === 'said')
  const denied = places.filter((h) => h.state === 'denied')
  const newest = said[said.length - 1]
  const [picked, setPicked] = useState<string | null>(null)
  // A new complaint takes the focus, as a listener's eyes would.
  const newestKey = newest && keyOf(newest)
  useEffect(() => setPicked(null), [newestKey])

  const shown = said.find((h) => keyOf(h) === picked) ?? newest
  const name = (h: Heard) => regionOf(h).name[lang] + (h.side ? ` ${SIDE[lang][h.side]}` : '')
  const wholeBody = said.some((h) => h.region === 'whole')

  return (
    <div data-body-listens className="dark mt-3 flex flex-wrap gap-4 rounded-2xl p-4 text-white" style={{ background: '#0b1016' }}>
      <div className="relative mx-auto w-full" style={{ flex: '0 1 220px', maxWidth: 220, aspectRatio: '640 / 1251' }}>
        {wholeBody && <div aria-hidden="true" ref={arrive} className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 46% 50% at 50% 46%, rgba(255,150,90,.34), transparent 100%)' }} />}
        <img src="/landing/body-skeleton.webp" alt="" width={640} height={1251} decoding="async" className="absolute inset-0 h-full w-full object-contain"
          style={{ opacity: 0.85, mixBlendMode: 'screen', WebkitMaskImage: FADE, maskImage: FADE }} />
        {/* The chips are the real controls; tapping the body is a shortcut to the same choice. */}
        {said.flatMap((h) => spotsOf(h).map((spot) => {
          const active = shown === h
          return (
            <div
              key={`${keyOf(h)}:${spot.x}`}
              ref={arrive}
              aria-hidden="true"
              data-heard-spot={keyOf(h)}
              onClick={() => setPicked(keyOf(h))}
              className="absolute cursor-pointer"
              style={{
                left: `${spot.x - spot.r * 1.5}%`, top: `${spot.y - spot.r * 1.5 * WIDTH_TO_HEIGHT}%`, width: `${spot.r * 3}%`, aspectRatio: '1', borderRadius: 9999, mixBlendMode: 'screen', zIndex: active ? 2 : 1,
                background: `radial-gradient(circle, rgba(255,214,170,${active ? 1 : 0.55}) 0%, rgba(255,120,60,${active ? 0.75 : 0.4}) 28%, rgba(255,90,40,${active ? 0.25 : 0.12}) 52%, transparent 70%)`,
              }}
            />
          )
        }))}
      </div>
      <div className="min-w-0" style={{ flex: '1 1 240px' }}>
        <div aria-live="polite">
          {shown ? (
            <>
              <p className="text-xl font-bold">{name(shown)}</p>
              <blockquote className="mt-1 text-base leading-relaxed" style={{ color: '#e5d3bd' }}>“{shown.quote}”</blockquote>
            </>
          ) : (
            <p className="text-base" style={{ color: '#cbd5e1' }}>{id ? 'Tubuh ini mendengarkan. Saat keluhan disebut, tempatnya menyala.' : 'This body is listening. When a complaint is spoken, its place lights up.'}</p>
          )}
        </div>
        {said.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {said.map((h) => (
              <li key={keyOf(h)}>
                <button type="button" aria-current={shown === h ? 'true' : undefined} onClick={() => setPicked(keyOf(h))} className="min-h-11 px-4 text-sm font-semibold"
                  style={{ borderRadius: 9999, border: '1px solid rgba(255,196,120,.45)', background: shown === h ? 'rgba(255,196,120,.22)' : 'transparent', color: '#fde7cf' }}>{name(h)}</button>
              </li>
            ))}
          </ul>
        )}
        {denied.length > 0 && <p className="mt-4 text-sm" style={{ color: '#a3b1c2' }}>{id ? 'Disangkal: ' : 'Denied: '}{denied.map(name).join(', ')}</p>}
        <p className="mt-4 text-sm" style={{ color: '#a3b1c2' }}>{id ? 'Hanya yang diucapkan, bukan diagnosis. Tubuh acuan: Z-Anatomy, CC BY-SA 4.0.' : 'Only what was said, not a diagnosis. Reference body: Z-Anatomy, CC BY-SA 4.0.'}</p>
      </div>
    </div>
  )
}
