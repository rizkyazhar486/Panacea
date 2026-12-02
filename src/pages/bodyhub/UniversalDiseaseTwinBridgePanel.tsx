import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { SimInput } from '../../lib/bodySim'
import { useOptionalStore } from '../../lib/store'
import {
  extractEmrPatientToBodyTwin,
  publishBodyToEmrHandoff,
} from '../../domains/body-exposure/engine/bodyDigitalTwinEmrBus'
import {
  SKDI_ALL_SYSTEMS,
  SKDI_TOTAL_DISEASE_COUNT,
  searchSkdiDiseases,
  simulateSkdiDisease,
} from '../../domains/body-exposure/engine/skdiUniversalDiseaseSimulator'
import { SKDI_DISEASE_LIST, type SkdiDiseaseEntry, type SkdiDiseaseSystem } from '../../lib/skdiDiseaseList'
import { SearchableSelect } from '../../components/ui/SearchableSelect'

export function UniversalDiseaseTwinBridgePanel() {
  const navigate = useNavigate()
  const store = useOptionalStore()

  const [query, setQuery] = useState('')
  const [systemFilter, setSystemFilter] = useState<SkdiDiseaseSystem | 'ALL'>('ALL')
  const [selectedDisease, setSelectedDisease] = useState<SkdiDiseaseEntry>(
    () => SKDI_DISEASE_LIST.find((d) => /asma/i.test(d.disease)) ?? SKDI_DISEASE_LIST[0]!,
  )
  const [severityPct, setSeverityPct] = useState(55)
  const [overrides, setOverrides] = useState<Partial<SimInput>>({})
  const [bodyMassKg, setBodyMassKg] = useState(70)
  const [handheldLoadKg, setHandheldLoadKg] = useState(8)
  const [trunkBendDeg, setTrunkBendDeg] = useState(30)
  const [pm25UgM3, setPm25UgM3] = useState(18)
  const [altitudeM, setAltitudeM] = useState(0)
  const [syncMessage, setSyncMessage] = useState<string | null>(null)

  const matches = useMemo(
    () => searchSkdiDiseases(query, systemFilter, 36),
    [query, systemFilter],
  )

  const result = useMemo(
    () =>
      simulateSkdiDisease({
        disease: selectedDisease,
        severity01: severityPct / 100,
        overrides,
        bodyMassKg,
        handheldLoadKg,
        trunkBendDeg,
        pm25UgM3,
        altitudeM,
      }),
    [selectedDisease, severityPct, overrides, bodyMassKg, handheldLoadKg, trunkBendDeg, pm25UgM3, altitudeM],
  )

  function handlePullFromEmr() {
    if (!store) {
      setSyncMessage('No active patient store mounted.')
      return
    }
    const { activePatient, state } = store
    const vitals = state.vitals[activePatient.id] ?? []
    const record = state.records[activePatient.id]
    const extracted = extractEmrPatientToBodyTwin(activePatient, vitals, record)
    setBodyMassKg(Math.round(extracted.weightKg))
    setOverrides(extracted.suggestedSimPatch)
    if (extracted.primaryDiagnosis) {
      const hit = searchSkdiDiseases(extracted.primaryDiagnosis.split(' ')[0] ?? '', 'ALL', 1)[0]
      if (hit) setSelectedDisease(hit)
    }
    setSyncMessage(
      `Loaded EMR patient ${extracted.patientName} (${Math.round(extracted.weightKg)} kg${extracted.primaryDiagnosis ? ` · ${extracted.primaryDiagnosis}` : ''}) into live 3D Twin & CAD/CAE simulator.`,
    )
  }

  function handlePushToEmr() {
    publishBodyToEmrHandoff({
      id: `twin-${Date.now()}`,
      createdAt: new Date().toISOString(),
      origin: 'body-twin-sandbox',
      clinicallyReviewed: false,
      requiresClinicianVerification: true,
      selectedSystem: selectedDisease.system,
      selectedDiseaseName: selectedDisease.disease,
      skdiCompetencyLevel: selectedDisease.level,
      severityPct,
      multiscaleSummary: `${result.cascade.molecule} → ${result.cascade.cell} → ${result.cascade.tissue} → ${result.cascade.organ}`,
      simInput: result.simInput,
      simOutput: result.simOutput,
      cadCae: result.cadCae,
      environment: { altitudeM, ambientTempC: 22, pm25UgM3 },
    })
    navigate('/emr')
  }

  const out = result.simOutput
  const inp = result.simInput

  return (
    <section
      className="dark mt-4 rounded-3xl border border-white/10 bg-slate-950 p-4 text-white sm:p-5"
      data-universal-skdi-twin-bridge="v1"
      data-skdi-disease-count={SKDI_TOTAL_DISEASE_COUNT}
      aria-label="Universal 732 SKDI Disease Simulator and AI EMR Digital Twin Bridge"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-rose-200">
            Universal Disease &amp; Twin Bridge · {SKDI_TOTAL_DISEASE_COUNT} Official SKDI Diseases
          </div>
          <h3 className="mt-1 text-base font-extrabold text-white sm:text-lg">
            {selectedDisease.disease} <span className="text-xs font-bold text-cyan-200">· SKDI {selectedDisease.level} · {selectedDisease.system}</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-100">
            Search &amp; simulate any of {SKDI_TOTAL_DISEASE_COUNT} diseases across Molecule → Cell → Tissue → Organ → Ecosystem, edit every vital &amp; CAD/CAE parameter live, and sync bi-directionally with AI EMR.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handlePullFromEmr}
            data-pull-emr-to-twin="true"
            className="min-h-11 rounded-xl border border-emerald-400/35 bg-slate-900 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
          >
            ← Pull Active AI EMR Patient
          </button>
          <button
            type="button"
            onClick={handlePushToEmr}
            data-push-twin-to-emr="true"
            className="min-h-11 rounded-xl border border-cyan-400/40 bg-slate-900 px-3 text-xs font-bold text-cyan-100 hover:bg-cyan-500/30"
          >
            Send to AI EMR SOAP Draft →
          </button>
        </div>
      </div>

      {syncMessage && (
        <div role="status" className="mt-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {syncMessage}
        </div>
      )}

      {/* Disease Search + 13 Organ System Filter */}
      <div className="mt-3 grid gap-2 sm:grid-cols-12">
        <input
          type="search"
          aria-label="Search 732 SKDI diseases"
          placeholder={`Search any of ${SKDI_TOTAL_DISEASE_COUNT} diseases (Asma, Infark, Dengue, Malaria, Stroke, Diabetes, CKD…)`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-11 rounded-xl border border-white/15 bg-slate-900 px-3 text-xs text-white placeholder:text-slate-200 sm:col-span-7"
        />
        <SearchableSelect
          aria-label="Filter by organ system"
          value={systemFilter}
          onChange={(e) => setSystemFilter(e.target.value as SkdiDiseaseSystem | 'ALL')}
          className="min-h-11 rounded-xl border border-white/15 bg-slate-900 px-3 text-xs font-bold text-white sm:col-span-5"
        >
          <option value="ALL">All 13 Organ Systems ({SKDI_TOTAL_DISEASE_COUNT} diseases)</option>
          {SKDI_ALL_SYSTEMS.map((sys) => (
            <option key={sys} value={sys}>{sys}</option>
          ))}
        </SearchableSelect>
      </div>

      {/* Matching Disease Picker */}
      <div className="mt-2.5 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900/60 p-2">
        {matches.map((item) => {
          const active = item.disease === selectedDisease.disease && item.system === selectedDisease.system
          return (
            <button
              key={`${item.system}-${item.disease}`}
              type="button"
              aria-pressed={active}
              onClick={() => { setSelectedDisease(item); setOverrides({}) }}
              className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold transition ${
                active
                  ? 'border-rose-400 bg-slate-900 text-white'
                  : 'border-white/10 bg-slate-900 text-slate-100 hover:border-white/25 hover:text-white'
              }`}
            >
              {item.disease} <span className="text-slate-200">({item.level})</span>
            </button>
          )
        })}
        {matches.length === 0 && <span className="p-2 text-xs text-slate-200">No SKDI disease matched "{query}".</span>}
      </div>

      {/* Live Editable Severity + Vitals + CAD/CAE + Environment Grid */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-900 p-3.5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-200">Live Editable Disease, Vital &amp; CAD/CAE Controls</span>
            <button
              type="button"
              onClick={() => { setSeverityPct(55); setOverrides({}); setPm25UgM3(18); setAltitudeM(0) }}
              className="rounded-lg border border-white/15 px-2 py-1 text-xs font-bold text-slate-100 hover:bg-white/10"
            >
              Reset
            </button>
          </div>

          <label className="block text-xs text-slate-200">
            <span className="flex justify-between font-bold">
              <span>Disease Severity</span>
              <span className="text-rose-200">{severityPct}%</span>
            </span>
            <input
              type="range"
              aria-label="Disease severity"
              min={0}
              max={100}
              step={5}
              value={severityPct}
              onChange={(e) => { setSeverityPct(Number(e.target.value)); setOverrides({}) }}
              className="mt-1 w-full accent-rose-400"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            {([
              { label: 'Heart Rate (bpm)', min: 35, max: 195, step: 1, val: inp.heartRate, set: (v: number) => setOverrides((p) => ({ ...p, heartRate: v })) },
              { label: 'Resp Rate (/min)', min: 6, max: 45, step: 1, val: inp.respRate, set: (v: number) => setOverrides((p) => ({ ...p, respRate: v })) },
              { label: 'Hemoglobin (g/dL)', min: 5, max: 20, step: 0.5, val: inp.hemoglobin, set: (v: number) => setOverrides((p) => ({ ...p, hemoglobin: v })) },
              { label: 'FiO₂ (%)', min: 21, max: 100, step: 1, val: Math.round(inp.fio2 * 100), set: (v: number) => setOverrides((p) => ({ ...p, fio2: v / 100 })) },
              { label: 'SVR Tone (×)', min: 0.35, max: 2.2, step: 0.05, val: inp.svr, set: (v: number) => setOverrides((p) => ({ ...p, svr: v })) },
              { label: 'Body Mass (kg · CAD)', min: 35, max: 160, step: 1, val: bodyMassKg, set: (v: number) => setBodyMassKg(v) },
              { label: 'Trunk Bend (° · CAE)', min: 0, max: 75, step: 5, val: trunkBendDeg, set: (v: number) => setTrunkBendDeg(v) },
              { label: 'PM2.5 Air (µg/m³)', min: 0, max: 300, step: 10, val: pm25UgM3, set: (v: number) => setPm25UgM3(v) },
            ]).map((ctrl) => (
              <label key={ctrl.label} className="flex flex-col gap-1 text-xs text-slate-100">
                <span className="flex items-center justify-between gap-1">
                  <span>{ctrl.label}</span>
                  <input
                    type="number"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={ctrl.val}
                    onChange={(e) => {
                      const n = Number(e.target.value)
                      if (Number.isFinite(n)) ctrl.set(Math.min(ctrl.max, Math.max(ctrl.min, n)))
                    }}
                    className="w-16 rounded border border-white/15 bg-slate-950 px-1.5 py-0.5 text-right font-bold text-white"
                  />
                </span>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.val}
                  onChange={(e) => ctrl.set(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Live Physiology + CAD/CAE + 7-Scale Cascade */}
        <div className="space-y-3 lg:col-span-6">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">BP / MAP</div>
              <div className="text-sm font-extrabold text-white">{Math.round(out.systolic)}/{Math.round(out.diastolic)}</div>
              <div className="text-xs text-cyan-200">MAP {Math.round(out.map)} mmHg</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">SaO₂ / PaO₂</div>
              <div className="text-sm font-extrabold text-white">{out.sao2.toFixed(1)}%</div>
              <div className="text-xs text-emerald-200">PaO₂ {Math.round(out.pao2)} mmHg</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">CO / GFR</div>
              <div className="text-sm font-extrabold text-white">{out.cardiacOutput.toFixed(1)} L/m</div>
              <div className="text-xs text-amber-200">GFR {Math.round(out.gfr)} mL/m</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">pH / Lactate</div>
              <div className="text-sm font-extrabold text-white">{out.ph.toFixed(2)}</div>
              <div className="text-xs text-rose-200">Lac {out.lactate.toFixed(1)} mmol/L</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">CAD L4–L5 Disc</div>
              <div className="text-sm font-extrabold text-white">{result.cadCae.lumbarL4L5CompressionN} N</div>
              <div className="text-xs text-slate-200">NIOSH 3400 N</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-900 p-2.5">
              <div className="text-xs text-slate-200">CAE Stroke Work</div>
              <div className="text-sm font-extrabold text-white">{result.cadCae.cardiacStrokeWorkJ} J</div>
              <div className="text-xs text-cyan-200">SVR {result.cadCae.poiseuilleResistanceRatio}×</div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3 text-xs">
            <div className="font-bold uppercase tracking-wider text-emerald-200">
              Multiscale Biological Cascade (Molecule → Ecosystem)
            </div>
            <div className="mt-2 grid gap-1.5">
              <p><strong className="text-cyan-200">Molecule: </strong><span className="text-slate-100">{result.cascade.molecule}</span></p>
              <p><strong className="text-cyan-200">Organelle: </strong><span className="text-slate-100">{result.cascade.organelle}</span></p>
              <p><strong className="text-cyan-200">Cell: </strong><span className="text-slate-100">{result.cascade.cell}</span></p>
              <p><strong className="text-cyan-200">Tissue: </strong><span className="text-slate-100">{result.cascade.tissue}</span></p>
              <p><strong className="text-cyan-200">Organ &amp; System: </strong><span className="text-slate-100">{result.cascade.organ} · {result.cascade.organSystem}</span></p>
              <p><strong className="text-emerald-200">Ecosystem / Exposome: </strong><span className="text-slate-100">{result.cascade.ecosystemDriver}</span></p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
        <span>Educational multiscale simulation (`clinically_reviewed=false`). Clinician must verify all findings in AI EMR before signing.</span>
        <div className="flex gap-2">
          <a href="#/fitness-hub?view=life-continuum" className="font-bold text-cyan-200 underline">Open Life 3D (12 Levels) ↗</a>
          <a href="#/fitness-hub?view=twin-studio" className="font-bold text-emerald-200 underline">CAD/CAE Twin Studio ↗</a>
        </div>
      </div>
    </section>
  )
}

export default UniversalDiseaseTwinBridgePanel
