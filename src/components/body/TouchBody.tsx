import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { ONSET, PAIN, WELL, clearDiary, daysOf, detectiveDays, readDiary, readNotes, samePlace, saveEntry, storyForDoctor, toggleNote, type Onset, type Pain, type PainEntry } from '../../domains/pain-diary'
import { BODY_REGIONS } from '../../domains/voice/engine/heardBody'
import { placeAt, placeName, type TouchedPlace } from '../../domains/voice/engine/touchBody'
import { getLang, tr } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { hariIni } from '../../lib/tanggal'
import { useBahasa } from '../../lib/useBahasa'
import { askDraftScope } from '../../shared/hooks/askPanaceaDraft'
import { useAskPanacea } from '../../shared/hooks/useAskPanacea'
import { QrCode } from '../QrCode'
import { BodyDetective } from './BodyDetective'

const keyOf = ({ region, side }: TouchedPlace) => `${region}:${side ?? ''}`
const LIST: readonly TouchedPlace[] = BODY_REGIONS.flatMap(({ id, spots }) =>
  spots.length > 1 ? spots.map(({ side }) => ({ region: id, side })) : [{ region: id }])
const PAIN_WORD: Record<Pain, string> = { mild: 'Mild', medium: 'Medium', bad: 'Hurts badly' }
const ONSET_WORD: Record<Onset, string> = { sudden: 'All of a sudden', slow: 'Slowly' }
/** How wide and bright a place glows. */
const GLOW: Record<Pain, { size: number; light: number }> = { mild: { size: 1.4, light: 0.8 }, medium: { size: 1.8, light: 0.9 }, bad: { size: 2.3, light: 1 } }
const DAY_MS = 900
const MONTH_DAY_MS = 220
const LEVELS = [null, 'mild', 'medium', 'bad'] as const

const wide: CSSProperties = { display: 'block', width: '100%', minHeight: 48, borderRadius: 12, padding: '12px 16px', fontSize: 16, fontWeight: 700, textAlign: 'center', color: '#fff' }
const question: CSSProperties = { margin: '14px 0 6px', color: '#cbd5e1' }

function Choice<T extends string>({ options, words, value, onPick }: { options: readonly T[]; words: Record<T, string>; value?: T; onPick: (next: T) => void }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      {options.map((option) => (
        <button key={option} type="button" data-pmd-native="true" aria-pressed={value === option} onClick={() => onPick(option)}
          style={{ flex: 1, minHeight: 48, borderRadius: 12, fontSize: 15, fontWeight: 700, color: '#fff', background: value === option ? '#c2410c' : '#1e293b' }}>{tr(words[option])}</button>
      ))}
    </div>
  )
}

/**
 * Touch where it hurts. The body remembers each day, plays the days back,
 * and turns them into one code that any phone camera can read.
 */
export function TouchBody() {
  useBahasa()
  const lang = getLang() === 'id' ? 'id' : 'en'
  const { account, activePatient } = useStore()
  const scope = askDraftScope(account, activePatient?.id)
  const owner = `${account?.id ?? 'guest'}:${activePatient?.id ?? ''}`
  const ask = useAskPanacea(scope)
  const today = hariIni()
  const [diary, setDiary] = useState<PainEntry[]>(() => readDiary(owner))
  const [place, setPlace] = useState<TouchedPlace | null>(null)
  const [day, setDay] = useState(today)
  const [playing, setPlaying] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [refused, setRefused] = useState(false)
  const [erasing, setErasing] = useState(false)
  const [notes, setNotes] = useState(() => readNotes(owner))
  const [ahead, setAhead] = useState<{ month: readonly number[]; at: number } | null>(null)

  const days = daysOf(diary)
  const entry = place ? diary.find((e) => e.day === today && samePlace(e, place)) : undefined
  const well = diary.some((e) => e.day === today && e.region === WELL)
  /** The month ahead lights the place noted last. */
  const usualPlace = [...diary].reverse().find((e) => e.region !== WELL) ?? { region: 'lower-abdomen' }
  const dayAhead = ahead && LEVELS[ahead.month[ahead.at]]
  const lit: readonly { at: TouchedPlace; pain: Pain }[] = ahead ? (dayAhead ? [{ at: usualPlace, pain: dayAhead }] : []) : [
    ...diary.flatMap((e) => (e.day === day && e.pain !== 'none' ? [{ at: e, pain: e.pain }] : [])),
    ...(place && day === today && !entry ? [{ at: place, pain: 'medium' as const }] : []),
  ]

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => {
      const next = days[days.indexOf(day) + 1]
      if (next) setDay(next)
      else setPlaying(false)
    }, DAY_MS)
    return () => clearTimeout(timer)
  }, [playing, day, days])

  useEffect(() => {
    if (!ahead) return
    const last = ahead.at >= ahead.month.length - 1
    const timer = setTimeout(() => setAhead(last ? null : { ...ahead, at: ahead.at + 1 }), last ? 1200 : MONTH_DAY_MS)
    return () => clearTimeout(timer)
  }, [ahead])

  function choose(next: TouchedPlace | null) {
    setPlace(next); setDay(today); setPlaying(false); setSharing(false); setAhead(null)
    ask.change(next ? tr('{place} hurts.').replace('{place}', placeName(next, lang)) : '')
  }
  function touch(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    choose(placeAt(((event.clientX - box.left) / box.width) * 100, ((event.clientY - box.top) / box.height) * 100))
  }
  function remember(pain: Pain, onset = entry?.onset) {
    if (!place) return
    const saved = saveEntry(owner, { day: today, region: place.region, side: place.side, pain, onset })
    setRefused(!saved)
    if (!saved) return
    setDiary(saved)
    const words = [placeName(place, lang), tr(PAIN_WORD[pain]).toLowerCase(), onset && tr(ONSET_WORD[onset]).toLowerCase()]
    ask.change(tr('It hurts: {what}.').replace('{what}', words.filter(Boolean).join(', ')))
  }
  function nothingHurts() {
    const saved = saveEntry(owner, { day: today, region: WELL, pain: 'none' })
    setRefused(!saved)
    if (saved) { setDiary(saved); setPlace(null); ask.change('') }
  }
  function playMonth(month: readonly number[]) {
    setPlaying(false); setAhead({ month, at: 0 })
    document.querySelector('[data-touch-body]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  function erase() {
    if (!erasing) { setErasing(true); return }
    if (clearDiary(owner)) { setDiary([]); setNotes({}); setSharing(false); setDay(today) }
    setErasing(false)
  }

  const story = sharing ? storyForDoctor(diary, {
    title: tr('WHERE IT HURTS'), place: (e) => (e.region === WELL ? '' : placeName(e, lang)),
    pain: { none: tr('Nothing hurts'), mild: tr('Mild'), medium: tr('Medium'), bad: tr('Hurts badly') },
    onset: { sudden: tr('All of a sudden'), slow: tr('Slowly') },
    end: tr('Noted by the person, not a diagnosis.'),
  }) : ''
  const urgent = entry?.pain === 'bad' && entry.onset === 'sudden'
  const call = <a href="tel:119" style={{ ...wide, background: '#b91c1c', marginTop: 12, ...(urgent ? { fontSize: 20, padding: '18px 16px' } : {}) }}>{tr('Sudden or very bad? Call 119')}</a>

  return (
    <main aria-labelledby="touch-title" className="mx-auto w-full max-w-3xl px-4 py-4 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <h2 id="touch-title" className="text-2xl font-bold tracking-tight" style={{ margin: '0 0 16px', color: 'var(--text-primary)' }}>{tr('Where does it hurt?')}</h2>
      <div className="flex flex-wrap gap-4 rounded-2xl p-4 text-white" style={{ background: '#0b1016' }}>
        <div style={{ flex: '0 1 250px', margin: '0 auto', width: '100%', maxWidth: 250 }}>
          {/* The list beside it offers every place to people who cannot use the picture. */}
          <div data-touch-body onClick={touch} className="relative w-full cursor-pointer" style={{ aspectRatio: '640 / 1251', touchAction: 'manipulation' }}>
            <img src="/landing/body-muscles.webp" alt="" width={640} height={1251} decoding="async" className="absolute inset-0 h-full w-full object-contain" />
            {lit.flatMap(({ at, pain }) => BODY_REGIONS.find((r) => r.id === at.region)!.spots
              .filter((spot) => !at.side || spot.side === at.side)
              .map((spot) => {
                const radius = spot.r * GLOW[pain].size
                return <div key={`${keyOf(at)}:${spot.x}`} data-glow={pain} aria-hidden="true" className="absolute" style={{
                  left: `${spot.x - radius}%`, top: `${spot.y - (radius * 640) / 1251}%`, width: `${radius * 2}%`, aspectRatio: '1', borderRadius: 9999, mixBlendMode: 'screen', pointerEvents: 'none',
                  opacity: GLOW[pain].light, transition: 'all .5s ease-out',
                  background: 'radial-gradient(circle, rgba(255,236,210,1) 0%, rgba(255,120,60,.85) 30%, rgba(255,70,30,.35) 55%, transparent 72%)',
                }} />
              }))}
          </div>
          {ahead && <p role="status" style={{ margin: '8px 0 0', fontWeight: 700 }}>{tr('Day {n} of 30, imagined').replace('{n}', String(ahead.at + 1))}</p>}
          {!ahead && days.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <button type="button" data-pmd-native="true" aria-label={tr('Play the days')} onClick={() => { setDay(days[0]); setPlaying(true) }} style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 24, background: '#15803d', color: '#fff', fontSize: 18 }}>▶</button>
              <label className="min-w-0 flex-1 text-sm font-bold">
                {new Date(`${day}T12:00:00`).toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
                <input type="range" min={0} max={days.length - 1} value={Math.max(0, days.includes(day) ? days.indexOf(day) : days.length - 1)} onChange={(event) => { setPlaying(false); setDay(days[Number(event.target.value)]) }} style={{ width: '100%', accentColor: '#4ade80' }} />
              </label>
            </div>
          )}
        </div>

        <form onSubmit={ask.submit} className="min-w-0" style={{ flex: '1 1 240px' }}>
          <p aria-live="polite" className="text-xl font-bold" style={{ margin: 0 }}>{place ? placeName(place, lang) : tr('Touch the picture.')}</p>
          {place && (
            <>
              <p style={question}>{tr('How bad is it?')}</p>
              <Choice options={PAIN} words={PAIN_WORD} value={entry && entry.pain !== 'none' ? entry.pain : undefined} onPick={(pain) => remember(pain)} />
              {entry && (
                <>
                  <p style={question}>{tr('How did it start?')}</p>
                  <Choice options={ONSET} words={ONSET_WORD} value={entry.onset} onPick={(onset) => { if (entry.pain !== 'none') remember(entry.pain, onset) }} />
                </>
              )}
              {refused && <p role="alert" style={{ ...question, color: '#fbbf24' }}>{tr('This device could not save it.')}</p>}
              {urgent && call}
              <button type="submit" data-pmd-native="true" style={{ ...wide, background: '#15803d', marginTop: 12 }}>{tr('Ask about this')}</button>
            </>
          )}
          {diary.length > 0 && <button type="button" data-pmd-native="true" aria-expanded={sharing} onClick={() => setSharing(!sharing)} style={{ ...wide, background: '#1d4ed8', marginTop: 12 }}>{tr('Show the doctor')}</button>}
          {sharing && (
            <div data-doctor-story style={{ marginTop: 12 }}>
              <QrCode text={story} label={tr('Show the doctor')} />
              <p style={question}>{tr('The doctor points a phone camera here. No app, no internet. Anyone who scans it can read it.')}</p>
              <div style={{ whiteSpace: 'pre-line', fontSize: 14 }}>{story}</div>
              <button type="button" data-pmd-native="true" onClick={erase} style={{ minHeight: 48, background: 'transparent', color: '#fca5a5', fontWeight: 700 }}>{erasing ? tr('Tap again to erase all days') : tr('Erase my diary')}</button>
            </div>
          )}
          {!urgent && call}
          <label className="block text-sm" style={{ ...question, marginBottom: 0 }}>
            {tr('Or pick from the list')}
            <select value={place ? keyOf(place) : ''} onChange={(event) => choose(LIST.find((p) => keyOf(p) === event.target.value) ?? null)}
              className="mt-1 min-h-[48px] w-full rounded-xl px-3 text-base" style={{ background: '#1e293b', color: '#fff' }}>
              <option value="">{tr('Choose')}</option>
              {LIST.map((p) => <option key={keyOf(p)} value={keyOf(p)}>{placeName(p, lang)}</option>)}
            </select>
          </label>
          <p className="text-xs" style={{ margin: '12px 0 0', color: '#a3b1c2' }}>{tr('Example body, not yours. Z-Anatomy, CC BY-SA 4.0.')}</p>
        </form>
      </div>
      <BodyDetective days={detectiveDays(diary, notes)} today={today} todayTags={notes[today] ?? []} well={well} onWell={nothingHurts} onPlay={playMonth}
        onToggle={(tag) => { const saved = toggleNote(owner, today, tag); setRefused(!saved); if (saved) setNotes(saved) }} />
      <Link to="/tubuh?t=lengan" style={{ ...wide, marginTop: 16, background: '#15803d' }}>{tr('Measure how high your arms go')}</Link>
      <Link to="/body-exposure" className="mt-4 flex min-h-[48px] items-center justify-center text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{tr('Look inside in 3D')}</Link>
    </main>
  )
}
