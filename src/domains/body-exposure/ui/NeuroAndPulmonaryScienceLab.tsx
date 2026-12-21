import { useMemo, useState } from 'react'
import {
  LESION_ATLAS_DISCLAIMER,
  LESION_LOCALIZER_SOURCE,
  localizeNeurologicalLesion,
  type CranialNerveFinding,
  type CranialNerveId,
  type LimbMotorFinding,
  type SensoryTractFinding,
} from '../engine/lesionLocalizerEngine'
import {
  VQ_EQUATION_SOURCE,
  VQ_LAB_DISCLAIMER,
  evaluateVqAndAlveolarGradient,
  type VqPhysiologicalRegime,
} from '../engine/vqMismatchEngine'

export interface NeuroAndPulmonaryScienceLabProps {
  onBukaOrgan?: (organKey: string) => void
}

interface NeuroPreset {
  readonly id: string
  readonly label: string
  readonly focusOrganKey: 'brain' | 'spinal-cord'
  readonly motor: readonly LimbMotorFinding[]
  readonly cranial: readonly CranialNerveFinding[]
  readonly sensory: readonly SensoryTractFinding[]
  readonly hornerSide: 'left' | 'right' | null
}

const NEURO_PRESETS: readonly NeuroPreset[] = [
  {
    id: 'weber',
    label: 'Weber (Midbrain)',
    focusOrganKey: 'brain',
    motor: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
    cranial: [{ nerve: 'CN_III', side: 'left' }],
    sensory: [],
    hornerSide: null,
  },
  {
    id: 'millard-gubler',
    label: 'Millard-Gubler (Pons)',
    focusOrganKey: 'brain',
    motor: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
    cranial: [{ nerve: 'CN_VI', side: 'left' }],
    sensory: [],
    hornerSide: null,
  },
  {
    id: 'wallenberg',
    label: 'Wallenberg (Medulla)',
    focusOrganKey: 'brain',
    motor: [],
    cranial: [],
    sensory: [
      { modality: 'pain-temperature', distribution: 'face', side: 'left' },
      { modality: 'pain-temperature', distribution: 'hemicorpus-below-neck', side: 'right' },
    ],
    hornerSide: 'left',
  },
  {
    id: 'brown-sequard',
    label: 'Brown-Séquard (Cord)',
    focusOrganKey: 'spinal-cord',
    motor: [{ region: 'lower-limb', side: 'left', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
    cranial: [],
    sensory: [
      { modality: 'vibration-proprioception', distribution: 'dermatomal-below-level', side: 'left' },
      { modality: 'pain-temperature', distribution: 'dermatomal-below-level', side: 'right' },
    ],
    hornerSide: null,
  },
  {
    id: 'internal-capsule',
    label: 'Internal Capsule (Pure Motor)',
    focusOrganKey: 'brain',
    motor: [{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }],
    cranial: [],
    sensory: [],
    hornerSide: null,
  },
  {
    id: 'cauda-equina',
    label: 'Cauda Equina (LMN)',
    focusOrganKey: 'spinal-cord',
    motor: [{ region: 'lower-limb', side: 'left', tone: 'flaccid', reflexes: 'areflexia', fasciculations: true }],
    cranial: [],
    sensory: [{ modality: 'pain-temperature', distribution: 'saddle-s3-s5', side: 'bilateral' }],
    hornerSide: null,
  },
]

const CN_OPTIONS: readonly { readonly id: CranialNerveId; readonly label: string }[] = [
  { id: 'CN_III', label: 'CN III' },
  { id: 'CN_VI', label: 'CN VI' },
  { id: 'CN_VII_LMN', label: 'CN VII LMN' },
  { id: 'CN_IX_X', label: 'CN IX/X' },
  { id: 'CN_XII', label: 'CN XII' },
]

interface VqPreset {
  readonly id: string
  readonly label: string
  readonly fio2: string
  readonly patm: string
  readonly paco2: string
  readonly pao2: string
  readonly age: string
  readonly va: string
  readonly q: string
}

const VQ_PRESETS: readonly VqPreset[] = [
  { id: 'normal', label: 'Normal Sea Level', fio2: '0.21', patm: '760', paco2: '40', pao2: '95', age: '30', va: '4.2', q: '5.0' },
  { id: 'altitude', label: 'High Altitude', fio2: '0.21', patm: '520', paco2: '30', pao2: '55', age: '30', va: '5.0', q: '5.0' },
  { id: 'low-vq', label: 'Low V/Q (COPD)', fio2: '0.28', patm: '760', paco2: '52', pao2: '62', age: '68', va: '2.2', q: '5.2' },
  { id: 'high-vq', label: 'High V/Q (PE)', fio2: '0.40', patm: '760', paco2: '32', pao2: '88', age: '55', va: '7.5', q: '2.4' },
  { id: 'shunt', label: 'True Shunt', fio2: '1.0', patm: '760', paco2: '38', pao2: '110', age: '45', va: '0', q: '5.0' },
]

const REGIME_LABELS: Readonly<Record<VqPhysiologicalRegime, string>> = {
  'true-shunt': 'True right-to-left shunt (VA/Q = 0)',
  'low-vq-venous-admixture': 'Low V/Q · venous admixture',
  'physiologic-matched': 'Physiologically matched V/Q',
  'high-vq-dead-space': 'High V/Q · dead space',
  'alveolar-dead-space-zone1': 'Alveolar dead space (West Zone 1)',
}

const parseOptionalFinite = (raw: string): number | undefined => {
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : Number.NaN
}

export function NeuroAndPulmonaryScienceLab({ onBukaOrgan }: NeuroAndPulmonaryScienceLabProps) {
  const [tab, setTab] = useState<'neuro' | 'vq'>('neuro')

  // Neuroanatomical Lesion Localizer state
  const [neuroPresetId, setNeuroPresetId] = useState<string>('weber')
  const [motorFindings, setMotorFindings] = useState<readonly LimbMotorFinding[]>(NEURO_PRESETS[0]!.motor)
  const [cranialFindings, setCranialFindings] = useState<readonly CranialNerveFinding[]>(NEURO_PRESETS[0]!.cranial)
  const [sensoryFindings, setSensoryFindings] = useState<readonly SensoryTractFinding[]>(NEURO_PRESETS[0]!.sensory)
  const [hornerSide, setHornerSide] = useState<'left' | 'right' | null>(NEURO_PRESETS[0]!.hornerSide)

  // Pulmonary V/Q & A-a Gradient state
  const [vqPresetId, setVqPresetId] = useState<string>('normal')
  const [fio2, setFio2] = useState(VQ_PRESETS[0]!.fio2)
  const [patm, setPatm] = useState(VQ_PRESETS[0]!.patm)
  const [paco2, setPaco2] = useState(VQ_PRESETS[0]!.paco2)
  const [pao2, setPao2] = useState(VQ_PRESETS[0]!.pao2)
  const [age, setAge] = useState(VQ_PRESETS[0]!.age)
  const [va, setVa] = useState(VQ_PRESETS[0]!.va)
  const [q, setQ] = useState(VQ_PRESETS[0]!.q)

  function applyNeuroPreset(preset: NeuroPreset) {
    setNeuroPresetId(preset.id)
    setMotorFindings(preset.motor)
    setCranialFindings(preset.cranial)
    setSensoryFindings(preset.sensory)
    setHornerSide(preset.hornerSide)
  }

  function clearNeuro() {
    setNeuroPresetId('custom')
    setMotorFindings([])
    setCranialFindings([])
    setSensoryFindings([])
    setHornerSide(null)
  }

  function toggleCranial(nerve: CranialNerveId, side: 'left' | 'right') {
    setNeuroPresetId('custom')
    setCranialFindings((prev) => {
      const exists = prev.some((c) => c.nerve === nerve && c.side === side)
      return exists ? prev.filter((c) => !(c.nerve === nerve && c.side === side)) : [...prev, { nerve, side }]
    })
  }

  function setMotorMode(pattern: 'none' | 'right-umn' | 'left-umn' | 'left-lmn') {
    setNeuroPresetId('custom')
    if (pattern === 'none') setMotorFindings([])
    else if (pattern === 'right-umn') setMotorFindings([{ region: 'hemicorpus', side: 'right', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }])
    else if (pattern === 'left-umn') setMotorFindings([{ region: 'lower-limb', side: 'left', tone: 'spastic', reflexes: 'hyperreflexia', babinski: true }])
    else setMotorFindings([{ region: 'lower-limb', side: 'left', tone: 'flaccid', reflexes: 'areflexia', fasciculations: true }])
  }

  function applyVqPreset(preset: VqPreset) {
    setVqPresetId(preset.id)
    setFio2(preset.fio2)
    setPatm(preset.patm)
    setPaco2(preset.paco2)
    setPao2(preset.pao2)
    setAge(preset.age)
    setVa(preset.va)
    setQ(preset.q)
  }

  const neuroResult = useMemo(
    () =>
      localizeNeurologicalLesion({
        motorFindings,
        cranialNerveFindings: cranialFindings,
        sensoryFindings,
        hornerSyndromeSide: hornerSide,
      }),
    [motorFindings, cranialFindings, sensoryFindings, hornerSide],
  )

  const activeFocusOrgan = useMemo<'brain' | 'spinal-cord'>(() => {
    const syndromeId = neuroResult.ok ? neuroResult.chosenSyndrome?.syndrome.syndromeId : undefined
    if (syndromeId === 'brown-sequard-spinal-hemisection' || syndromeId === 'cauda-equina-lmn-syndrome') {
      return 'spinal-cord'
    }
    const preset = NEURO_PRESETS.find((p) => p.id === neuroPresetId)
    return preset?.focusOrganKey ?? 'brain'
  }, [neuroResult, neuroPresetId])

  const vqResult = useMemo(() => {
    const fio2Num = Number(fio2)
    const paco2Num = Number(paco2)
    const pao2Num = Number(pao2)
    return evaluateVqAndAlveolarGradient({
      fio2: fio2.trim() === '' ? Number.NaN : fio2Num,
      patmMmHg: parseOptionalFinite(patm),
      paco2MmHg: paco2.trim() === '' ? Number.NaN : paco2Num,
      pao2MmHg: pao2.trim() === '' ? Number.NaN : pao2Num,
      ageYears: parseOptionalFinite(age),
      alveolarVentilationLMin: parseOptionalFinite(va),
      pulmonaryPerfusionLMin: parseOptionalFinite(q),
    })
  }, [fio2, patm, paco2, pao2, age, va, q])

  return (
    <div
      data-neuro-vq-science-lab="v1"
      className="space-y-2.5 rounded-xl border border-indigo-400/25 bg-indigo-950/20 p-3 text-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-black uppercase tracking-wider text-indigo-300">
            Neuroanatomy Lesion Localizer &amp; Pulmonary V/Q Lab
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-amber-200">
            {tab === 'neuro' ? LESION_ATLAS_DISCLAIMER : VQ_LAB_DISCLAIMER} · clinically_reviewed=false (C6 Deferred)
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Scientific intelligence lab">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'neuro'}
            onClick={() => setTab('neuro')}
            className={`min-h-[44px] rounded-lg border px-2.5 font-mono text-[10.5px] font-bold ${
              tab === 'neuro'
                ? 'border-indigo-300 bg-indigo-500/25 text-white'
                : 'border-white/15 bg-black/30 text-slate-300'
            }`}
          >
            Lesion Localizer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vq'}
            onClick={() => setTab('vq')}
            className={`min-h-[44px] rounded-lg border px-2.5 font-mono text-[10.5px] font-bold ${
              tab === 'vq'
                ? 'border-cyan-300 bg-cyan-500/25 text-white'
                : 'border-white/15 bg-black/30 text-slate-300'
            }`}
          >
            Pulmonary V/Q &amp; A-a
          </button>
        </div>
      </div>

      {tab === 'neuro' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {NEURO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyNeuroPreset(preset)}
                className={`min-h-[44px] rounded-lg border px-2.5 text-[10.5px] font-semibold ${
                  neuroPresetId === preset.id
                    ? 'border-indigo-300 bg-indigo-500/25 text-white'
                    : 'border-white/15 bg-black/30 text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={clearNeuro}
              className="min-h-[44px] rounded-lg border border-white/15 bg-black/30 px-2.5 text-[10.5px] text-slate-300"
            >
              Clear
            </button>
          </div>

          <div className="grid gap-2 rounded-lg border border-white/10 bg-black/30 p-2 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase text-slate-400">Motor Pattern</div>
              <div className="flex flex-wrap gap-1">
                {([
                  ['none', 'None'],
                  ['right-umn', 'R UMN'],
                  ['left-umn', 'L Leg UMN'],
                  ['left-lmn', 'L Leg LMN'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMotorMode(key)}
                    className="min-h-[44px] rounded border border-white/15 bg-white/5 px-2 text-[10px] text-slate-200"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[10px] uppercase text-slate-400">Left Cranial Nerves</div>
              <div className="flex flex-wrap gap-1">
                {CN_OPTIONS.map((cn) => {
                  const active = cranialFindings.some((c) => c.nerve === cn.id && c.side === 'left')
                  return (
                    <button
                      key={cn.id}
                      type="button"
                      onClick={() => toggleCranial(cn.id, 'left')}
                      className={`min-h-[44px] rounded border px-2 text-[10px] ${
                        active ? 'border-indigo-300 bg-indigo-500/25 text-white' : 'border-white/15 bg-white/5 text-slate-300'
                      }`}
                    >
                      {cn.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {!neuroResult.ok ? (
            <div className="rounded-lg border border-amber-400/35 bg-amber-950/30 p-2 font-mono text-[10.5px] text-amber-200">
              {neuroResult.reason}: {neuroResult.detail}
            </div>
          ) : neuroResult.chosenSyndrome ? (
            <div className="space-y-1.5 rounded-lg border border-emerald-400/25 bg-black/45 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-white">{neuroResult.chosenSyndrome.syndrome.title}</div>
                  <div className="font-mono text-[10px] text-emerald-300">
                    {neuroResult.chosenSyndrome.syndrome.fmaId} · lesion side: {neuroResult.chosenSyndrome.lesionSide}
                  </div>
                </div>
                {onBukaOrgan && (
                  <button
                    type="button"
                    onClick={() => onBukaOrgan(activeFocusOrgan)}
                    className="min-h-[44px] rounded-lg border border-emerald-300/40 bg-emerald-500/20 px-2.5 font-mono text-[10.5px] font-bold text-emerald-100"
                  >
                    Focus {activeFocusOrgan === 'spinal-cord' ? 'Spinal Cord' : 'Brain'} in 3D
                  </button>
                )}
              </div>
              <div className="text-[11px] text-slate-200">
                <b>Structure:</b> {neuroResult.chosenSyndrome.syndrome.anatomicalStructure}
              </div>
              <div className="text-[11px] text-slate-200">
                <b>Vascular supply:</b> {neuroResult.chosenSyndrome.syndrome.vascularSupply}
              </div>
              <div className="font-mono text-[10px] text-slate-300">
                Evidence: {neuroResult.chosenSyndrome.matchedEvidence.join(' · ')}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-400/35 bg-amber-950/30 p-2 font-mono text-[10.5px] text-amber-200">
              {neuroResult.candidateLoci.length === 0
                ? 'No canonical syndrome matches the current combination of deficits.'
                : `Ambiguous localization (${neuroResult.candidateLoci.length} candidates): ${neuroResult.candidateLoci.map((c) => c.syndrome.title).join(', ')}.`}
            </div>
          )}

          <div className="font-mono text-[10px] text-slate-400">
            truthClass: reference · {LESION_LOCALIZER_SOURCE.citation}
          </div>
        </div>
      )}

      {tab === 'vq' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {VQ_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyVqPreset(preset)}
                className={`min-h-[44px] rounded-lg border px-2.5 text-[10.5px] font-semibold ${
                  vqPresetId === preset.id
                    ? 'border-cyan-300 bg-cyan-500/25 text-white'
                    : 'border-white/15 bg-black/30 text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-black/30 p-2 sm:grid-cols-4">
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>FiO2 (0.21–1.0)</span>
              <input type="number" step="0.01" value={fio2} onChange={(e) => { setVqPresetId('custom'); setFio2(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>Patm (mmHg)</span>
              <input type="number" step="5" value={patm} onChange={(e) => { setVqPresetId('custom'); setPatm(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>PaCO2 (mmHg)</span>
              <input type="number" step="1" value={paco2} onChange={(e) => { setVqPresetId('custom'); setPaco2(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>PaO2 (mmHg)</span>
              <input type="number" step="1" value={pao2} onChange={(e) => { setVqPresetId('custom'); setPao2(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>Age (years)</span>
              <input type="number" step="1" value={age} onChange={(e) => { setVqPresetId('custom'); setAge(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>VA (L/min)</span>
              <input type="number" step="0.1" value={va} onChange={(e) => { setVqPresetId('custom'); setVa(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[10px] text-slate-300">
              <span>Q (L/min)</span>
              <input type="number" step="0.1" value={q} onChange={(e) => { setVqPresetId('custom'); setQ(e.target.value) }} className="min-h-[44px] rounded border border-white/20 bg-black/50 px-2 text-xs text-white" />
            </label>
            {onBukaOrgan && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => onBukaOrgan('lungs')}
                  className="min-h-[44px] w-full rounded-lg border border-cyan-300/40 bg-cyan-500/20 px-2 font-mono text-[10.5px] font-bold text-cyan-100"
                >
                  Focus Lungs in 3D
                </button>
              </div>
            )}
          </div>

          {!vqResult.ok ? (
            <div className="rounded-lg border border-amber-400/35 bg-amber-950/30 p-2 font-mono text-[10.5px] text-amber-200">
              {vqResult.reason}: {vqResult.detail}
            </div>
          ) : (
            <div className="space-y-1.5 rounded-lg border border-cyan-400/25 bg-black/45 p-2.5 font-mono text-[10.5px]">
              <div className="flex flex-wrap justify-between gap-2 text-cyan-100">
                <span>PAO2: <b>{vqResult.pao2AlveolarMmHg.toFixed(1)} mmHg</b></span>
                <span>A-a Gradient: <b>{vqResult.aaGradientMmHg.toFixed(1)} mmHg</b></span>
                <span>
                  Age limit: <b>{vqResult.ageExpectedUpperLimitMmHg !== null ? `${vqResult.ageExpectedUpperLimitMmHg.toFixed(1)} mmHg` : '—'}</b>
                  {vqResult.isElevatedForAge === true ? ' (elevated)' : vqResult.isElevatedForAge === false ? ' (within limit)' : ''}
                </span>
                <span>V/Q: <b>{vqResult.vqRatio !== null ? vqResult.vqRatio.toFixed(2) : '∞ / —'}</b></span>
              </div>
              <div className="font-bold text-emerald-300">{REGIME_LABELS[vqResult.regime]}</div>
              <div className="text-[10px] text-slate-300">{vqResult.formula}</div>
            </div>
          )}

          <div className="font-mono text-[10px] text-slate-400">
            truthClass: derived · {VQ_EQUATION_SOURCE.citation} (PMID: {VQ_EQUATION_SOURCE.pmid})
          </div>
        </div>
      )}
    </div>
  )
}
