import { useState, type ReactNode } from 'react'
import { SKIN_POINTS, type Lang } from '../data/skinAndNippleEducation'
import { LangSwitch, PointDetail, PointList } from './EducationLegend'

// A cut-away block of skin: epidermis, dermis and hypodermis with a hair
// follicle, sebaceous gland, arrector pili, sweat gland, vessels and touch
// receptors. Drawn as a labelled teaching illustration (our own drawing, not
// traced from any atlas), with numbers instead of words on the picture so it
// reads in any language. Tap a number or a part to isolate it; the selected
// part animates what it does. Proportions are schematic, not to scale.

const W = 640
const H = 430
const DX = 70 // depth offset of the back edge, for the cut-away block look
const DY = -34
const TOP = 70 // skin surface on the front face
const EPI = 98 // epidermis/dermis boundary (mean)
const DER = 270 // dermis/hypodermis boundary
const BOT = 400

function ridge(y: number, amp: number, x0: number, x1: number, n: number) {
  let d = `M ${x0} ${y}`
  const step = (x1 - x0) / n
  for (let i = 0; i < n; i++) {
    const xa = x0 + i * step
    d += ` Q ${xa + step / 4} ${y + amp} ${xa + step / 2} ${y} T ${xa + step} ${y}`
  }
  return d
}

const CALLOUTS: Record<string, [number, number, number, number]> = {
  // key: label x, label y, target x, target y
  epidermis: [600, 82, 540, 84],
  dermis: [600, 180, 540, 180],
  hypodermis: [600, 340, 540, 340],
  'hair-follicle': [90, 40, 182, 120],
  'sebaceous-gland': [90, 150, 212, 152],
  'arrector-pili': [300, 40, 250, 140],
  'sweat-gland': [470, 300, 420, 290],
  vessels: [90, 250, 140, 246],
  'touch-receptors': [330, 330, 320, 320],
}

export function SkinLayersVisual() {
  const [lang, setLang] = useState<Lang>('id')
  const [sel, setSel] = useState<string | null>(null)
  const dim = (k: string) => (sel && sel !== k ? 0.22 : 1)
  const point = SKIN_POINTS.find((p) => p.key === sel)
  const Part = ({ k, children }: { k: string; children: ReactNode }) => (
    <g data-skin-part={k} opacity={dim(k)} onClick={() => setSel(sel === k ? null : k)} style={{ cursor: 'pointer', transition: 'opacity .25s' }}>
      {children}
    </g>
  )
  return (
    <section aria-label={lang === 'id' ? 'Model lapisan kulit' : 'Layered skin model'} data-skin-layers className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-ink dark:text-white">{lang === 'id' ? 'Lapisan kulit' : 'Layers of the skin'}</h3>
        <LangSwitch lang={lang} onLang={setLang} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-slate-950">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={lang === 'id' ? 'Potongan blok kulit dengan bagian bernomor' : 'Cut-away block of skin with numbered parts'} className="block h-auto w-full" data-selected={sel ?? ''}>
          <style>{`
            @keyframes pmd-sweat { 0% { transform: translateY(0); opacity: 0 } 20% { opacity: 1 } 100% { transform: translateY(-26px); opacity: 0 } }
            @keyframes pmd-pulse { 0%,100% { stroke-width: 4 } 50% { stroke-width: 7 } }
            @keyframes pmd-shed { 0% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(-14px); opacity: 0 } }
            .pmd-anim-sweat { animation: pmd-sweat 1.6s ease-in infinite }
            .pmd-anim-pulse { animation: pmd-pulse 1s ease-in-out infinite }
            .pmd-anim-shed { animation: pmd-shed 2.2s ease-out infinite }
            @media (prefers-reduced-motion: reduce) { .pmd-anim-sweat, .pmd-anim-pulse, .pmd-anim-shed { animation: none } }
          `}</style>
          <defs>
            <linearGradient id="skin-epi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3d6c2" /><stop offset="1" stopColor="#d9a689" /></linearGradient>
            <linearGradient id="skin-der" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f2b8b0" /><stop offset="1" stopColor="#e39a92" /></linearGradient>
            <linearGradient id="skin-hyp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbe7a6" /><stop offset="1" stopColor="#f1d27b" /></linearGradient>
          </defs>

          {/* Back faces: top surface and right side of the block */}
          <polygon points={`120,${TOP} ${540},${TOP} ${540 + DX},${TOP + DY} ${120 + DX},${TOP + DY}`} fill="#f6dccb" stroke="#c89276" strokeWidth="1" />
          <polygon points={`540,${TOP} ${540 + DX},${TOP + DY} ${540 + DX},${BOT + DY} 540,${BOT}`} fill="#e7b7a1" stroke="#b9826a" strokeWidth="1" opacity="0.9" />

          {/* 3 Hypodermis */}
          <Part k="hypodermis">
            <rect x="120" y={DER} width="420" height={BOT - DER} fill="url(#skin-hyp)" />
            {Array.from({ length: 14 }).map((_, i) => {
              const cx = 140 + (i % 7) * 58 + (i > 6 ? 28 : 0)
              const cy = DER + 40 + (i > 6 ? 70 : 0)
              return <ellipse key={i} cx={cx} cy={cy} rx="26" ry="30" fill="#fff3c4" stroke="#d6b45a" strokeWidth="1.5" />
            })}
          </Part>

          {/* 2 Dermis, with papillae along its top */}
          <Part k="dermis">
            <path d={`${ridge(EPI, 14, 120, 540, 10)} L 540 ${DER} L 120 ${DER} Z`} fill="url(#skin-der)" />
            {Array.from({ length: 22 }).map((_, i) => (
              <path key={i} d={`M ${130 + i * 19} ${EPI + 40 + (i % 3) * 30} q 10 -6 20 0 t 20 0`} fill="none" stroke="#c97a72" strokeWidth="1" opacity="0.55" />
            ))}
          </Part>

          {/* 1 Epidermis, with flaking surface cells when selected */}
          <Part k="epidermis">
            <path d={`M 120 ${TOP} L 540 ${TOP} L 540 ${EPI} ${ridge(EPI, 14, 540, 120, 10).replace(/^M [\d.]+ [\d.]+/, '')} Z`} fill="url(#skin-epi)" />
            {[0, 1, 2].map((r) => <line key={r} x1="120" x2="540" y1={TOP + 6 + r * 7} y2={TOP + 6 + r * 7} stroke="#b97f62" strokeWidth="0.7" opacity="0.6" />)}
            {sel === 'epidermis' && [150, 230, 310, 390, 470].map((x) => <rect key={x} className="pmd-anim-shed" x={x} y={TOP - 4} width="18" height="3" rx="1.5" fill="#caa08a" />)}
          </Part>

          {/* 8 Vessels: deep and superficial plexus with connecting vessels */}
          <Part k="vessels">
            <path className={sel === 'vessels' ? 'pmd-anim-pulse' : undefined} d={ridge(246, 6, 120, 540, 7)} fill="none" stroke="#c0262d" strokeWidth="4" />
            <path d={ridge(254, 6, 120, 540, 7)} fill="none" stroke="#2f5fb3" strokeWidth="4" />
            <path className={sel === 'vessels' ? 'pmd-anim-pulse' : undefined} d={ridge(118, 4, 120, 540, 12)} fill="none" stroke="#c0262d" strokeWidth="2.5" />
            {[170, 300, 470].map((x) => <line key={x} x1={x} x2={x} y1="120" y2="246" stroke="#c0262d" strokeWidth="2.5" />)}
          </Part>

          {/* 4 Hair follicle and shaft */}
          <Part k="hair-follicle">
            <path d={`M 175 ${TOP} L 172 262 Q 182 284 196 262 L 193 ${TOP} Z`} fill="#e9c3a8" stroke="#a86f52" strokeWidth="1.5" />
            <circle cx="184" cy="270" r="9" fill="#b5413f" />
            <g style={{ transformOrigin: `184px ${TOP}px`, transform: sel === 'arrector-pili' ? 'rotate(-24deg)' : 'rotate(-55deg)', transition: 'transform .6s' }}>
              <line x1="184" y1="262" x2="184" y2={TOP - 70} stroke="#3b2a22" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          </Part>

          {/* 5 Sebaceous gland */}
          <Part k="sebaceous-gland">
            <path d="M 196 140 q 34 -14 38 12 q 4 26 -38 22 z" fill="#f7e39a" stroke="#c7a83f" strokeWidth="1.5" />
          </Part>

          {/* 6 Arrector pili */}
          <Part k="arrector-pili">
            <path d={`M 192 ${sel === 'arrector-pili' ? 200 : 210} Q 230 160 ${sel === 'arrector-pili' ? 250 : 262} 112`} fill="none" stroke="#8c3f6b" strokeWidth={sel === 'arrector-pili' ? 6 : 4} strokeLinecap="round" style={{ transition: 'all .6s' }} />
          </Part>

          {/* 7 Eccrine sweat gland: coil and spiral duct to a pore */}
          <Part k="sweat-gland">
            <path d="M 420 290 c -20 -10 -20 20 0 12 c 22 -8 20 22 0 14 c -22 -8 -18 -40 6 -36 c 18 3 14 26 -4 22" fill="none" stroke="#2d8a8a" strokeWidth="4" />
            <path d={`M 418 286 C 430 240 404 210 420 170 C 434 136 406 120 418 ${TOP}`} fill="none" stroke="#2d8a8a" strokeWidth="2.5" />
            {sel === 'sweat-gland' && [0, 0.5, 1].map((d) => <circle key={d} className="pmd-anim-sweat" style={{ animationDelay: `${d}s` }} cx="418" cy={TOP - 4} r="4" fill="#57b9e8" />)}
          </Part>

          {/* 9 Touch receptors: small capsule in a papilla, onion corpuscle deep */}
          <Part k="touch-receptors">
            <ellipse cx="330" cy="104" rx="5" ry="9" fill="#d9d2f2" stroke="#6b5bb4" strokeWidth="1.5" />
            {[14, 10, 6].map((r) => <ellipse key={r} cx="320" cy="320" rx={r} ry={r * 1.6} fill="none" stroke="#6b5bb4" strokeWidth="1.5" />)}
            <path d="M 330 113 Q 326 200 320 300" fill="none" stroke="#e5b52b" strokeWidth="2" />
          </Part>

          {/* Numbered callouts */}
          {SKIN_POINTS.map((pt) => {
            const [lx, ly, tx, ty] = CALLOUTS[pt.key]!
            const on = sel === pt.key
            return (
              <g key={pt.key} onClick={() => setSel(on ? null : pt.key)} style={{ cursor: 'pointer' }} data-callout={pt.n}>
                <line x1={lx} y1={ly} x2={tx} y2={ty} stroke="#0f172a" strokeWidth="1" opacity={sel && !on ? 0.25 : 0.7} />
                <circle cx={lx} cy={ly} r="13" fill={on ? '#0891b2' : '#0f172a'} stroke="white" strokeWidth="2" />
                <text x={lx} y={ly + 4.5} textAnchor="middle" fontSize="13" fontWeight="900" fill="white">{pt.n}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className="text-[11px] text-neutral-500">
        {lang === 'id'
          ? 'Ilustrasi pendidikan, proporsi tidak sesuai skala. Ketuk nomor atau bagian untuk menyorot dan melihat cara kerjanya.'
          : 'Teaching illustration; proportions are not to scale. Tap a number or a part to highlight it and see how it works.'}
      </p>
      <PointList points={SKIN_POINTS} selected={sel} onSelect={setSel} lang={lang} />
      <PointDetail point={point} lang={lang} />
    </section>
  )
}

export default SkinLayersVisual
