import { useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { BODY_REGIONS } from '../../domains/voice/engine/heardBody'
import { placeAt, placeName, type TouchedPlace } from '../../domains/voice/engine/touchBody'
import { getLang, tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { useBahasa } from '../../lib/useBahasa'
import { askDraftScope } from '../../shared/hooks/askPanaceaDraft'
import { useAskPanacea } from '../../shared/hooks/useAskPanacea'

const keyOf = ({ region, side }: TouchedPlace) => `${region}:${side ?? ''}`
const LIST: readonly TouchedPlace[] = BODY_REGIONS.flatMap(({ id, spots }) =>
  spots.length > 1 ? spots.map(({ side }) => ({ region: id, side })) : [{ region: id }])

/** Touch the picture where it hurts; the place lights up and becomes the start of a question. */
export function TouchBody() {
  useBahasa()
  const lang = getLang() === 'id' ? 'id' : 'en'
  const { account, activePatient } = useStore()
  const ask = useAskPanacea(askDraftScope(account, activePatient?.id))
  const [place, setPlace] = useState<TouchedPlace | null>(null)

  function choose(next: TouchedPlace | null) {
    setPlace(next)
    ask.change(next ? tr('{place} hurts.').replace('{place}', placeName(next, lang)) : '')
  }
  function touch(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    choose(placeAt(((event.clientX - box.left) / box.width) * 100, ((event.clientY - box.top) / box.height) * 100))
  }

  const region = place && BODY_REGIONS.find((r) => r.id === place.region)
  const lights = region ? region.spots.filter((spot) => !place.side || spot.side === place.side) : []

  return (
    <main aria-labelledby="touch-title" className="mx-auto w-full max-w-3xl px-4 py-4 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <h2 id="touch-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 16px', color: 'var(--text-primary)' }}>{tr('Where does it hurt?')}</h2>
      <div className="flex flex-wrap gap-4 rounded-2xl p-4 text-white" style={{ background: '#0b1016' }}>
        {/* The list below offers every place to people who cannot use the picture. */}
        <div data-touch-body onClick={touch} className="relative mx-auto w-full cursor-pointer" style={{ flex: '0 1 250px', maxWidth: 250, aspectRatio: '640 / 1251', touchAction: 'manipulation' }}>
          <img src="/landing/body-muscles.webp" alt="" width={640} height={1251} decoding="async" className="absolute inset-0 h-full w-full object-contain" />
          {lights.map((spot) => (
            <div key={`${spot.x}`} aria-hidden="true" className="absolute" style={{
              left: `${spot.x - spot.r * 1.6}%`, top: `${spot.y - (spot.r * 1.6 * 640) / 1251}%`, width: `${spot.r * 3.2}%`, aspectRatio: '1', borderRadius: 9999, mixBlendMode: 'screen', pointerEvents: 'none',
              background: 'radial-gradient(circle, rgba(255,236,210,1) 0%, rgba(255,120,60,.85) 30%, rgba(255,70,30,.35) 55%, transparent 72%)',
            }} />
          ))}
        </div>
        <form onSubmit={ask.submit} className="min-w-0 space-y-3" style={{ flex: '1 1 240px' }}>
          <p aria-live="polite" className="m-0 text-xl font-bold">{place ? placeName(place, lang) : tr('Touch the picture.')}</p>
          {place && <button type="submit" data-pmd-native="true" className="min-h-[48px] w-full rounded-xl text-base font-bold" style={{ background: '#15803d', color: '#fff' }}>{tr('Ask about this')}</button>}
          <a href="tel:119" className="block min-h-[48px] rounded-xl px-4 py-3 text-base font-bold" style={{ background: '#b91c1c', color: '#fff' }}>{tr('Sudden or very bad? Call 119')}</a>
          <label className="block text-sm" style={{ color: '#cbd5e1' }}>
            {tr('Or pick from the list')}
            <select value={place ? keyOf(place) : ''} onChange={(event) => choose(LIST.find((p) => keyOf(p) === event.target.value) ?? null)}
              className="mt-1 min-h-[48px] w-full rounded-xl px-3 text-base" style={{ background: '#1e293b', color: '#fff' }}>
              <option value="">{tr('Choose')}</option>
              {LIST.map((p) => <option key={keyOf(p)} value={keyOf(p)}>{placeName(p, lang)}</option>)}
            </select>
          </label>
          <p className="m-0 text-xs" style={{ color: '#a3b1c2' }}>{tr('Example body, not yours. Z-Anatomy, CC BY-SA 4.0.')}</p>
        </form>
      </div>
      <Link to="/body-exposure" className="mt-4 flex min-h-[48px] items-center justify-center text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('Look inside in 3D')}</Link>
    </main>
  )
}
