import { useEffect, useRef, useState } from 'react'
import { NIPPLE_FACTS, NIPPLE_GRADES, NIPPLE_POINTS, type Lang } from '../data/skinAndNippleEducation'
import { LangSwitch, PointDetail, PointList, Sources } from './EducationLegend'

// Patient education on the inverted nipple: a side cross-section of the
// nipple-areola complex, drawn as a clinical diagram (our own drawing). Pick a
// grade, then press and hold the pull arrow: the nipple comes out, and on
// release it stays out or slips back as that grade does. The tethering bands and
// milk ducts move with it, so the reason for each grade is visible without words.
// Education only; it does not grade anyone's nipple.

const SURFACE = 130
const CX = 320

function useAnimated(target: number, ms = 450) {
  const [v, setV] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) { setV(target); from.current = target; return }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      const e = 1 - (1 - k) ** 3
      const now = a + (target - a) * e
      from.current = now
      setV(now)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

const LOBES: ReadonlyArray<[number, number]> = [[170, 330], [245, 352], [320, 360], [395, 352], [470, 330]]

export function InvertedNippleVisual() {
  const [lang, setLang] = useState<Lang>('id')
  const [grade, setGrade] = useState<0 | 1 | 2 | 3>(2)
  const [pulling, setPulling] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const g = NIPPLE_GRADES.find((x) => x.grade === grade)!
  const rest = grade === 0 ? 1 : grade === 1 ? -0.35 : grade === 2 ? -0.5 : -0.6
  const [released, setReleased] = useState(false)
  const target = pulling ? g.pulled : released ? g.released : rest
  const proj = useAnimated(target)
  useEffect(() => { setReleased(false) }, [grade])

  const tipY = SURFACE - 42 * proj
  const nipple = `M ${CX - 26} ${SURFACE} C ${CX - 22} ${tipY + 12}, ${CX - 14} ${tipY}, ${CX} ${tipY} C ${CX + 14} ${tipY}, ${CX + 22} ${tipY + 12}, ${CX + 26} ${SURFACE}`
  const dim = (k: string) => (sel && sel !== k ? 0.25 : 1)
  const point = NIPPLE_POINTS.find((p) => p.key === sel)
  const startPull = () => { setPulling(true); setReleased(false) }
  const endPull = () => { if (pulling) { setPulling(false); setReleased(true) } }

  return (
    <section aria-label={lang === 'id' ? 'Edukasi puting masuk ke dalam' : 'Inverted nipple education'} data-inverted-nipple className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-ink dark:text-white">{lang === 'id' ? 'Puting masuk ke dalam (inverted nipple)' : 'Inverted nipple'}</h3>
        <LangSwitch lang={lang} onLang={setLang} />
      </div>

      <div role="group" aria-label={lang === 'id' ? 'Derajat' : 'Grade'} className="flex flex-wrap gap-1.5">
        {NIPPLE_GRADES.map((x) => (
          <button key={x.grade} type="button" aria-pressed={grade === x.grade} onClick={() => setGrade(x.grade)} data-grade={x.grade}
            className={`min-h-[36px] rounded-full border px-3 text-[12px] font-bold ${grade === x.grade ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'border-neutral-300 text-neutral-600 dark:border-white/15 dark:text-slate-300'}`}>
            {x.grade === 0 ? '0' : 'I'.repeat(x.grade)} · {x.label[lang]}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950">
        <svg viewBox="0 0 640 420" role="img" className="block h-auto w-full" data-projection={proj.toFixed(2)}
          aria-label={lang === 'id' ? 'Potongan samping puting dan areola' : 'Side cross-section of the nipple and areola'}>
          <defs>
            <linearGradient id="nip-tissue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbe2cf" /><stop offset="1" stopColor="#f6d27f" /></linearGradient>
          </defs>
          {/* Breast tissue below the skin surface (fat), lobes and ducts */}
          <path d={`M 40 ${SURFACE} L 600 ${SURFACE} L 600 410 L 40 410 Z`} fill="url(#nip-tissue)" />
          <g opacity={dim('ducts')} data-nipple-part="ducts" onClick={() => setSel(sel === 'ducts' ? null : 'ducts')} style={{ cursor: 'pointer' }}>
            {LOBES.map(([x, y]) => (
              <g key={x}>
                <path d={`M ${CX + (x - CX) * 0.08} ${tipY + 8} C ${CX + (x - CX) * 0.2} ${SURFACE + 60}, ${x} ${y - 90}, ${x} ${y - 22}`} fill="none" stroke="#d17a6f" strokeWidth="3.5" />
                <ellipse cx={x} cy={y} rx="30" ry="22" fill="#f1a9a0" stroke="#c46b62" strokeWidth="1.5" />
              </g>
            ))}
          </g>
          {/* Fibrous tethering bands: more and thicker with higher grade */}
          <g opacity={dim('fibrous-bands')} data-nipple-part="fibrous-bands" data-bands={g.bands} onClick={() => setSel(sel === 'fibrous-bands' ? null : 'fibrous-bands')} style={{ cursor: 'pointer' }}>
            {Array.from({ length: g.bands }).map((_, i) => {
              const off = (i - (g.bands - 1) / 2) * 14
              return <path key={i} d={`M ${CX + off} ${Math.max(tipY + 14, SURFACE - 6)} Q ${CX + off * 1.6} ${SURFACE + 50} ${CX + off * 2.4} ${SURFACE + 120}`} fill="none" stroke="#7a5c4f" strokeWidth={2 + g.bands} strokeLinecap="round" strokeDasharray="6 4" />
            })}
          </g>
          {/* Skin surface with the areola */}
          <line x1="40" x2="600" y1={SURFACE} y2={SURFACE} stroke="#b9826a" strokeWidth="3" />
          <g opacity={dim('areola')} data-nipple-part="areola" onClick={() => setSel(sel === 'areola' ? null : 'areola')} style={{ cursor: 'pointer' }}>
            <line x1={CX - 110} x2={CX + 110} y1={SURFACE} y2={SURFACE} stroke="#8d5440" strokeWidth="7" strokeLinecap="round" />
            {[-80, -55, 55, 80].map((d) => <circle key={d} cx={CX + d} cy={SURFACE - 4} r="4.5" fill="#8d5440" />)}
          </g>
          {/* Nipple */}
          <g opacity={dim('nipple')} data-nipple-part="nipple" onClick={() => setSel(sel === 'nipple' ? null : 'nipple')} style={{ cursor: 'pointer' }}>
            <path d={`${nipple} Z`} fill={proj >= 0 ? '#9a5b45' : '#f6d6c1'} stroke="#7a4434" strokeWidth="2.5" />
          </g>
          {/* Pull arrow */}
          <g opacity={pulling ? 1 : 0.55}>
            <line x1={CX} x2={CX} y1={Math.min(tipY, SURFACE) - 18} y2={30} stroke="#e11d48" strokeWidth="4" />
            <polygon points={`${CX - 10},40 ${CX + 10},40 ${CX},22`} fill="#e11d48" />
          </g>
          {/* Numbered callouts */}
          {([['nipple', 1, 200, 60, CX - 10, Math.min(tipY, SURFACE) + 4], ['areola', 2, 470, 70, CX + 80, SURFACE - 4], ['ducts', 3, 560, 260, 455, 300], ['fibrous-bands', 4, 120, 230, CX - 18, SURFACE + 60]] as const).map(([k, n, lx, ly, tx, ty]) => (
            <g key={k} onClick={() => setSel(sel === k ? null : k)} style={{ cursor: 'pointer' }} data-callout={n}>
              <line x1={lx} y1={ly} x2={tx} y2={ty} stroke="#0f172a" strokeWidth="1" opacity="0.7" />
              <circle cx={lx} cy={ly} r="13" fill={sel === k ? '#0891b2' : '#0f172a'} stroke="white" strokeWidth="2" />
              <text x={lx} y={ly + 4.5} textAnchor="middle" fontSize="13" fontWeight="900" fill="white">{n}</text>
            </g>
          ))}
        </svg>
      </div>

      <button type="button" data-pull
        onPointerDown={startPull} onPointerUp={endPull} onPointerLeave={endPull}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); startPull() } }}
        onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') endPull() }}
        className="min-h-[44px] w-full rounded-xl border border-rose-500 bg-rose-500/10 text-[13px] font-black text-rose-700 dark:text-rose-300">
        ↑ {lang === 'id' ? 'Tekan dan tahan untuk menarik, lalu lepaskan' : 'Press and hold to draw out, then let go'}
      </button>
      <p className="text-[13px] leading-relaxed text-ink dark:text-white" data-grade-text>{g.text[lang]}</p>
      <Sources cites={[{ sourceId: 'pm-10654681', section: null, page: null, status: 'needs-verification' }]} lang={lang} />

      <PointList points={NIPPLE_POINTS} selected={sel} onSelect={setSel} lang={lang} />
      <PointDetail point={point} lang={lang} />

      <div className="space-y-2">
        {NIPPLE_FACTS.map((f) => (
          <div key={f.key} data-nipple-fact={f.key}
            className={`rounded-xl border p-3 ${f.key === 'see-doctor' ? 'border-amber-500/50 bg-amber-500/[.08]' : 'border-neutral-200 dark:border-white/10'}`}>
            <p className="text-[13px] leading-relaxed text-ink dark:text-white">{f.key === 'see-doctor' ? '⚠ ' : ''}{f.text[lang]}</p>
            <Sources cites={f.cites} lang={lang} />
          </div>
        ))}
      </div>
      <p className="text-[11px] text-neutral-500">
        {lang === 'id'
          ? 'Diagram edukasi pasien, bukan alat diagnosis. Hanya dokter yang dapat menilai derajat setelah memeriksa.'
          : 'Patient-education diagram, not a diagnostic tool. Only a clinician can grade a nipple after examining it.'}
      </p>
    </section>
  )
}

export default InvertedNippleVisual
