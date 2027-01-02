import { useMemo, useState, type CSSProperties } from 'react'
import { DAY_TAGS, exampleDays, investigate, playAhead, usualDaysAWeek, type DayTag, type DetectiveDay } from '../../domains/pain-diary'
import { getLang, tr } from '../../lib/i18n'

const TAG_WORD: Record<DayTag, string> = {
  'short-sleep': 'Too little sleep', 'long-sitting': 'Sat for long', 'heavy-lifting': 'Lifted heavy things',
  stress: 'A lot on my mind', cold: 'Cold or rain', 'oily-food': 'Oily or spicy food',
}
const WHEN = ['The same day hurts more often', 'The next day hurts more often', 'Two days later it hurts more often']
const WHEN_LESS = ['The same day hurts less often', 'The next day hurts less often', 'Two days later it hurts less often']

const card: CSSProperties = { marginTop: 16, padding: 16, borderRadius: 16, background: '#0b1016', color: '#fff' }
const quiet: CSSProperties = { margin: '6px 0 0', color: '#cbd5e1', fontSize: 15 }
const plainButton: CSSProperties = { minHeight: 48, borderRadius: 12, padding: '0 16px', fontSize: 15, fontWeight: 700, color: '#fff', background: '#1e293b' }

function Bar({ label, hurt, total, color }: { label: string; hurt: number; total: number; color: string }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}><span>{label}</span><strong>{tr('{a} of {b} days').replace('{a}', String(hurt)).replace('{b}', String(total))}</strong></div>
      <div style={{ height: 14, marginTop: 4, borderRadius: 7, background: '#1e293b', overflow: 'hidden' }}><div style={{ width: `${(hurt / total) * 100}%`, height: '100%', background: color }} /></div>
    </div>
  )
}

/** Finds what comes before the bad days in this person's own notes, and plays a month ahead on the body above. */
export function BodyDetective({ days, today, todayTags, well, onToggle, onWell, onPlay }: {
  days: readonly DetectiveDay[]
  today: string
  todayTags: readonly DayTag[]
  well: boolean
  onToggle: (tag: DayTag) => void
  onWell: () => void
  onPlay: (month: readonly number[]) => void
}) {
  const [example, setExample] = useState(false)
  const [chosen, setChosen] = useState<number | null>(null)
  const [wage, setWage] = useState('')
  const lang = getLang() === 'id' ? 'id-ID' : 'en-GB'
  const source = useMemo(() => (example ? exampleDays(today) : days), [example, today, days])
  const finding = useMemo(() => investigate(source), [source])
  const pattern = finding.kind === 'pattern' ? finding : null
  const usual = pattern ? usualDaysAWeek(source, pattern.tag) : 0
  const perWeek = chosen ?? usual
  const ahead = useMemo(() => (pattern ? playAhead(source, pattern, perWeek) : null), [source, pattern, perWeek])
  const now = useMemo(() => (pattern ? playAhead(source, pattern, usual) : null), [source, pattern, usual])
  // Nothing is said about money until the person fills in an amount.
  const saved = now && ahead && wage !== '' ? (now.middle - ahead.middle) * Number(wage) : null

  return (
    <section aria-labelledby="detective-title" style={card} data-body-detective>
      <h3 id="detective-title" style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff' }}>{tr('Body detective')}</h3>
      <p style={quiet}>{tr('What was different today?')}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {DAY_TAGS.map((tag) => {
          const on = todayTags.includes(tag)
          return <button key={tag} type="button" data-pmd-native="true" aria-pressed={on} onClick={() => onToggle(tag)} style={{ ...plainButton, background: on ? '#1d4ed8' : '#1e293b' }}>{tr(TAG_WORD[tag])}</button>
        })}
        <button type="button" data-pmd-native="true" aria-pressed={well} onClick={onWell} style={{ ...plainButton, background: well ? '#15803d' : '#1e293b' }}>{tr('Nothing hurts today')}</button>
      </div>

      <div aria-live="polite" style={{ marginTop: 16, borderTop: '1px solid #1e293b', paddingTop: 12 }}>
        {example && <p style={{ margin: '0 0 6px', color: '#fbbf24', fontWeight: 700 }}>{tr('Example. This is not your data.')}</p>}
        {finding.kind === 'need-days' && (
          <>
            <div role="img" aria-label={tr('{a} of {b} days').replace('{a}', String(finding.have)).replace('{b}', String(finding.need))} style={{ height: 14, borderRadius: 7, background: '#1e293b', overflow: 'hidden' }}><div style={{ width: `${(finding.have / finding.need) * 100}%`, height: '100%', background: '#15803d' }} /></div>
            <p style={quiet}>{tr('{a} of {b} days').replace('{a}', String(finding.have)).replace('{b}', String(finding.need))}. {tr('It waits so that it does not blame the wrong thing.')}</p>
          </>
        )}
        {finding.kind === 'chance' && <p style={quiet}>{tr('No clear pattern yet. What you see may be chance.')}</p>}
        {pattern && ahead && now && (
          <>
            <p style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{tr(TAG_WORD[pattern.tag])}?</p>
            <p style={{ margin: '2px 0 0', fontSize: 17 }}>{tr((pattern.more ? WHEN : WHEN_LESS)[pattern.lag])}.</p>
            <Bar label={tr('With it')} {...pattern.withTag} color="#ea580c" />
            <Bar label={tr('Without it')} {...pattern.withoutTag} color="#15803d" />
            <p style={quiet}>{tr('They come together. That does not prove a cause.')}</p>
            {pattern.oddDay && <p style={{ ...quiet, color: '#fde68a' }}>{tr('Strange: on {day} it hurt badly without it. What happened that day?').replace('{day}', new Date(`${pattern.oddDay}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'long' }))}</p>}

            <label style={{ display: 'block', marginTop: 18, fontSize: 17, fontWeight: 700 }}>
              {tr('And if it happens {n} days a week?').replace('{n}', String(perWeek))}
              <input type="range" min={0} max={7} value={perWeek} onChange={(event) => setChosen(Number(event.target.value))} style={{ width: '100%', height: 48, accentColor: '#4ade80' }} />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button type="button" data-pmd-native="true" aria-label={tr('Play a month ahead')} onClick={() => onPlay(ahead.month)} style={{ width: 56, height: 56, flexShrink: 0, borderRadius: 28, background: '#15803d', color: '#fff', fontSize: 20 }}>▶</button>
              <div>
                <strong data-hurt-days style={{ fontSize: 28 }}>{tr('{n} painful days').replace('{n}', String(ahead.middle))}</strong>
                <div style={{ color: '#cbd5e1', fontSize: 14 }}>{tr('in the next 30, likely {a} to {b}. Now: {c}.').replace('{a}', String(ahead.low)).replace('{b}', String(ahead.high)).replace('{c}', String(now.middle))}</div>
              </div>
            </div>
            <label style={{ display: 'block', marginTop: 14, fontSize: 15, color: '#cbd5e1' }}>
              {tr('What does one painful day cost you? (Rp, optional)')}
              <input inputMode="numeric" value={wage} maxLength={9} onChange={(event) => setWage(event.target.value.replace(/\D/g, ''))} style={{ display: 'block', width: '100%', minHeight: 48, marginTop: 4, borderRadius: 12, padding: '0 12px', fontSize: 16, color: '#fff', background: '#1e293b' }} />
            </label>
            {saved !== null && saved > 0 && <p style={{ margin: '8px 0 0', fontSize: 20, fontWeight: 700, color: '#4ade80' }}>{tr('About Rp{n} a month kept').replace('{n}', saved.toLocaleString('id-ID'))}</p>}
            <p style={quiet}>{tr('Played from your own past days, only true if this really is the cause. Show it to a doctor if the pain stays.')}</p>
          </>
        )}
        {(finding.kind !== 'pattern' || example) && <button type="button" data-pmd-native="true" onClick={() => { setExample(!example); setChosen(null) }} style={{ ...plainButton, marginTop: 12 }}>{example ? tr('Back to my days') : tr('See an example')}</button>}
      </div>
    </section>
  )
}
