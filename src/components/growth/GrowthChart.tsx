import { useState } from 'react'
import {
  growthSet,
  lmsAt,
  valueAtZ,
  classifyZ,
  METRIC_LABEL,
  GROWTH_REFERENCE_SOURCE,
  type GrowthMetric,
} from '../../lib/growthData'
import { computeBmi } from '../../lib/anthro'
import { Badge } from '../ui'
import type { Patient } from '../../lib/types'
import { BatasKlaimKesehatan } from '../BatasKlaimKesehatan'

const METRICS: GrowthMetric[] = ['weightForAge', 'heightForAge', 'bmiForAge']
// Hanya garis tengah yang digambar. Garis -2 SD dan -3 SD dicabut dari bagan karena
// meleset sampai 2,91 cm dan 7,03 cm dari tabel terbit WHO 2007; menggambarnya sebagai
// garis acuan akan menyesatkan justru di tempat vonis gizi biasanya dibaca.
const SD_LINES = [0]
const SD_STYLE: Record<number, { color: string; dash: string; label: string }> = {
  [0]: { color: '#00BF63', dash: '', label: 'Garis tengah' },
}

function PediatricChart({ patient, ageYears }: { patient: Patient; ageYears: number }) {
  const [metric, setMetric] = useState<GrowthMetric>('bmiForAge')
  const set = growthSet(patient.sex)
  const rows = set[metric]
  const label = METRIC_LABEL[metric]

  const W = 560
  const H = 320
  const padL = 44
  const padB = 34
  const padT = 14
  const padR = 40

  const xMin = 2
  const xMax = 19

  // Build each SD curve from the per-age LMS fit.
  const curves = SD_LINES.map((z) => ({
    z,
    pts: rows.map((r) => {
      const lms = lmsAt(set, metric, r[0], patient.sex)
      return { age: r[0], v: valueAtZ(z, lms) }
    }),
  }))
  const allV = curves.flatMap((c) => c.pts.map((p) => p.v))
  const yMin = Math.min(...allV) * 0.96
  const yMax = Math.max(...allV) * 1.04

  const px = (age: number) => padL + ((age - xMin) / (xMax - xMin)) * (W - padL - padR)
  const py = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB)
  const poly = (pts: { age: number; v: number }[]) =>
    pts.map((p) => `${px(p.age).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ')

  const patientValue =
    metric === 'weightForAge'
      ? patient.weightKg
      : metric === 'heightForAge'
        ? patient.heightCm
        : computeBmi(patient.weightKg, patient.heightCm).bmi

  // Not recorded is not zero: a missing measurement gets no z-score (it would read as "severely low").
  if (!(patientValue > 0)) {
    return (
      <div>
        <BatasKlaimKesehatan permukaan="pediatrics.growth-chart" />
        <p className="text-sm text-neutral-500">Height and weight are not recorded for this patient yet.</p>
      </div>
    )
  }
  const inRange = ageYears >= xMin && ageYears <= xMax
  const lms = lmsAt(set, metric, ageYears, patient.sex)
  // z-score dan persentil tidak ditampilkan: keduanya lahir dari kurva yang sama dengan
  // garis vonis, dan anak yang tepat di garis -2 SD WHO terbaca z -1,71 di sini.
  const cls = classifyZ()

  const yTicks = 5
  const xTicks = [2, 5, 8, 11, 14, 17, 19]

  return (
    <div>
      <BatasKlaimKesehatan permukaan="pediatrics.growth-chart" />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {METRICS.map((m) => (
          <button
            key={m}
            onClick={() => setMetric(m)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              metric === m ? 'bg-brand text-white' : 'bg-neutral-100 text-neutral-500 hover:bg-neutral-200'
            }`}
          >
            {METRIC_LABEL[m].short}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[480px]">
          {Array.from({ length: yTicks + 1 }).map((_, i) => {
            const v = yMin + ((yMax - yMin) / yTicks) * i
            const y = py(v)
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#eef2ef" />
                <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#9aa5a0">
                  {v.toFixed(0)}
                </text>
              </g>
            )
          })}
          {xTicks.map((t) => (
            <text key={t} x={px(t)} y={H - padB + 14} textAnchor="middle" fontSize="9" fill="#9aa5a0">
              {t}
            </text>
          ))}
          <text x={W / 2} y={H - 2} textAnchor="middle" fontSize="9" fill="#9aa5a0">
            Age (years)
          </text>

          {curves.map((c) => {
            const st = SD_STYLE[c.z]
            return (
              <g key={c.z}>
                <polyline
                  points={poly(c.pts)}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={c.z === 0 ? 2.2 : 1.2}
                  strokeDasharray={st.dash}
                />
                <text x={W - padR + 2} y={py(c.pts[c.pts.length - 1].v) + 3} fontSize="8" fill={st.color}>
                  {st.label}
                </text>
              </g>
            )
          })}

          {inRange && (
            <g>
              <line x1={px(ageYears)} y1={padT} x2={px(ageYears)} y2={H - padB} stroke="#0c1410" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
              <circle cx={px(ageYears)} cy={py(patientValue)} r="5.5" fill="#0c1410" stroke="#fff" strokeWidth="2" />
            </g>
          )}
        </svg>
      </div>

      <div className="mt-3 rounded-xl bg-neutral-50 p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label.short}</div>
        <div className="text-xl font-extrabold">
          {patientValue} <span className="text-xs font-medium text-neutral-500">{label.unit}</span>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-sm text-neutral-500">Status gizi ({label.short})</span>
        <Badge tone={cls.tone}>{cls.kesan}</Badge>
      </div>
      <p className="mt-2 text-sm text-neutral-600">
        Status pertumbuhan anak ini belum dinilai di sini, jadi mohon diperiksakan ke posyandu atau
        dokter untuk penilaian yang sebenarnya.
      </p>
      <div className="mt-2 space-y-1 rounded-xl bg-amber-50 p-3 text-[11px] leading-relaxed text-neutral-600">
        <p className="font-semibold text-amber-700">Kurva acuan di aplikasi ini belum cocok dengan tabel terbit WHO.</p>
        <p>
          Titik P3, P50 dan P97 yang membentuknya ditulis tangan dan dihaluskan, bukan tabel L, M dan S
          terbit WHO atau CDC.
        </p>
        <p>
          Dibandingkan dengan tabel WHO 2007, garis tengahnya masih dekat, meleset paling jauh {GROWTH_REFERENCE_SOURCE.whoComparison.medianWorstCm} cm.
        </p>
        <p>
          Garis vonisnya tidak: garis -2 SD tinggi badan meleset sampai {GROWTH_REFERENCE_SOURCE.whoComparison.heightMinusTwoSdWorstCm} cm dan
          garis -3 SD sampai {GROWTH_REFERENCE_SOURCE.whoComparison.heightMinusThreeSdWorstCm} cm.
        </p>
        <p>
          Karena itu garis -2 SD dan -3 SD dicabut dari bagan, dan z-score, persentil serta vonis gizi
          ditahan sampai tabel terbitnya dimuat.
        </p>
      </div>
    </div>
  )
}

function AdultBmiChart({ patient }: { patient: Patient }) {
  const { bmi, kesan, tone, valid } = computeBmi(patient.weightKg, patient.heightCm)
  const bands = [
    { from: 12, to: 18.5, label: 'Underweight', color: '#fbbf24' },
    { from: 18.5, to: 23, label: 'Normal', color: '#00BF63' },
    { from: 23, to: 25, label: 'At risk', color: '#f59e0b' },
    { from: 25, to: 30, label: 'Obese I', color: '#fb7185' },
    { from: 30, to: 40, label: 'Obese II', color: '#FF3131' },
  ]
  const min = 12
  const max = 40
  const pct = (v: number) => ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * 100

  return (
    <div role="img" aria-label={valid ? `Adult BMI ${bmi} kg/m²` : 'Adult BMI calculation unavailable'}>
      <div className="mb-2 flex items-end justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Adult BMI</div>
          <div className="text-3xl font-extrabold">
            {valid ? bmi : '—'} {valid && <span className="text-base font-medium text-neutral-500">kg/m²</span>}
          </div>
        </div>
        <Badge tone={tone}>{kesan}</Badge>
      </div>
      <div className="relative mt-4 h-8 w-full overflow-hidden rounded-full">
        <div className="flex h-full w-full">
          {bands.map((b) => (
            <div key={b.label} style={{ width: `${((b.to - b.from) / (max - min)) * 100}%`, background: b.color }} className="h-full" />
          ))}
        </div>
        {valid && (
          <div className="absolute top-0 h-8" style={{ left: `calc(${pct(bmi)}% - 1px)` }}>
            <div className="h-8 w-0.5 bg-ink" />
            <div className="absolute -top-1 -translate-x-1/2 rounded-full border-2 border-ink bg-white px-1 text-[10px] font-bold">▲</div>
          </div>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-500">
        <span>18.5</span>
        <span>23</span>
        <span>25</span>
        <span>30</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {bands.map((b) => (
          <span key={b.label} className="flex items-center gap-1 text-[11px] text-neutral-500">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} /> {b.label}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-neutral-500">Asia-Pacific adult BMI classification (WHO).</p>
    </div>
  )
}

export function GrowthChart({ patient, ageYears }: { patient: Patient; ageYears: number }) {
  if (ageYears >= 2 && ageYears <= 19) return <PediatricChart patient={patient} ageYears={ageYears} />
  return <AdultBmiChart patient={patient} />
}
