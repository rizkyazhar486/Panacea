import { useMemo, useState } from 'react'
import {
  simulateHodgkinHuxleyRk4,
  simulateRoboticsPidSil,
  solveLinearElasticFea1D,
  solveVascularStenosisCfd1D,
} from '../../domains/body-exposure/computationalEngineeringSolvers'

type SolverTab = 'fea' | 'cfd' | 'neural' | 'robotics'

export function ComputationalSolversLabPanel() {
  const [tab, setTab] = useState<SolverTab>('fea')

  // FEA state
  const [feaLoadN, setFeaLoadN] = useState(1800)
  const [feaModulusGpa, setFeaModulusGpa] = useState(18)
  const [feaElements, setFeaElements] = useState(16)

  // CFD state
  const [stenosisPct, setStenosisPct] = useState(40)
  const [pressureDropMmHg, setPressureDropMmHg] = useState(12)

  // Neural Hodgkin-Huxley RK4 state
  const [hhCurrent, setHhCurrent] = useState(12)

  // Robotics SIL Watchdog state
  const [targetDeg, setTargetDeg] = useState(45)
  const [simulateCommLoss, setSimulateCommLoss] = useState(false)

  const fea = useMemo(
    () =>
      solveLinearElasticFea1D({
        lengthM: 0.4,
        youngsModulusPa: feaModulusGpa * 1e9,
        areaStartM2: 4.5e-4,
        areaEndM2: 3.0e-4,
        axialTipLoadN: feaLoadN,
        elementCount: feaElements,
      }),
    [feaLoadN, feaModulusGpa, feaElements],
  )

  const cfd = useMemo(
    () =>
      solveVascularStenosisCfd1D({
        lengthM: 0.05,
        inletRadiusM: 0.002,
        stenosisDiameterReductionFrac: stenosisPct / 100,
        pressureDropPa: pressureDropMmHg * 133.322,
        dynamicViscosityPaS: 0.0035,
        densityKgM3: 1060,
        segments: 40,
      }),
    [stenosisPct, pressureDropMmHg],
  )

  const hh = useMemo(
    () =>
      simulateHodgkinHuxleyRk4({
        externalCurrentUaCm2: hhCurrent,
        durationMs: 30,
        dtMs: 0.02,
      }),
    [hhCurrent],
  )

  const sil = useMemo(
    () =>
      simulateRoboticsPidSil({
        targetAngleRad: (targetDeg * Math.PI) / 180,
        maxJointAngleRad: 1.5,
        maxTorqueNm: 15,
        kp: 24,
        ki: 6,
        kd: 4,
        inertiaKgM2: 0.25,
        dampingNmS: 0.4,
        dtSec: 0.005,
        steps: 400,
        commLostAtStep: simulateCommLoss ? 80 : undefined,
      }),
    [targetDeg, simulateCommLoss],
  )

  return (
    <section
      aria-label="Verified Computational Engineering Solvers Lab"
      className="pmd-surface-card space-y-4 p-4 text-slate-900 dark:text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            M3 Software-Verified Numerical Solvers · Educational / Research Only
          </p>
          <h3 className="text-base font-extrabold">Live FEA · CFD · Neural RK4 · Robotics SIL Workbench</h3>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
          SIMULATED · NOT FOR CLINICAL USE
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Numerical solver modules">
        {(
          [
            { id: 'fea', label: 'FEA (K u = f)' },
            { id: 'cfd', label: 'CFD (1D Vessel)' },
            { id: 'neural', label: 'Neural (HH RK4)' },
            { id: 'robotics', label: 'Robotics SIL Watchdog' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] rounded-xl px-3.5 text-xs font-bold transition ${
              tab === t.id
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-300 bg-white text-slate-800 dark:border-white/15 dark:bg-white/5 dark:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'fea' && fea.data && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-bold">
              Axial Load: {feaLoadN} N
              <input type="range" min={200} max={5000} step={100} value={feaLoadN} onChange={(e) => setFeaLoadN(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Cortical Modulus E: {feaModulusGpa} GPa
              <input type="range" min={5} max={25} step={1} value={feaModulusGpa} onChange={(e) => setFeaModulusGpa(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Finite Elements N: {feaElements}
              <input type="range" min={4} max={40} step={4} value={feaElements} onChange={(e) => setFeaElements(Number(e.target.value))} className="mt-1 w-full" />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Tip Displacement</div><div className="mt-1 text-base font-black">{(fea.data.tipDisplacementM * 1e3).toFixed(4)} mm</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Peak Axial Stress</div><div className="mt-1 text-base font-black">{(fea.data.maxStressPa / 1e6).toFixed(2)} MPa</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Residual ||Ku-f||</div><div className="mt-1 text-base font-black">{fea.residualNorm?.toExponential(2)}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">2× Mesh Diff</div><div className="mt-1 text-base font-black">{(fea.data.meshRefinementRelativeDiff * 100).toFixed(3)}%</div></div>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">{fea.uncertaintySummary}</p>
        </div>
      )}

      {tab === 'cfd' && cfd.data && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">
              Diameter Stenosis: {stenosisPct}%
              <input type="range" min={0} max={75} step={5} value={stenosisPct} onChange={(e) => setStenosisPct(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Pressure Drop ΔP: {pressureDropMmHg} mmHg
              <input type="range" min={2} max={40} step={1} value={pressureDropMmHg} onChange={(e) => setPressureDropMmHg(Number(e.target.value))} className="mt-1 w-full" />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Flow Q</div><div className="mt-1 text-base font-black">{cfd.data.volumetricFlowMlMin.toFixed(1)} mL/min</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Throat Velocity</div><div className="mt-1 text-base font-black">{cfd.data.peakThroatVelocityMS.toFixed(2)} m/s</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Peak Reynolds</div><div className="mt-1 text-base font-black">{cfd.data.peakReynoldsNumber.toFixed(0)}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Mass Err</div><div className="mt-1 text-base font-black">{cfd.data.massConservationError.toExponential(1)}</div></div>
          </div>
          {cfd.warnings.length > 0 && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-50 p-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              {cfd.warnings.join(' ')}
            </p>
          )}
          <p className="text-[11px] text-slate-600 dark:text-slate-300">{cfd.uncertaintySummary}</p>
        </div>
      )}

      {tab === 'neural' && hh.data && (
        <div className="space-y-3">
          <label className="block text-xs font-bold">
            Injected Membrane Current I_ext: {hhCurrent} µA/cm²
            <input type="range" min={0} max={25} step={1} value={hhCurrent} onChange={(e) => setHhCurrent(Number(e.target.value))} className="mt-1 w-full" />
          </label>
          <div className="grid gap-2 sm:grid-cols-3 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Action Potentials (30ms)</div><div className="mt-1 text-base font-black">{hh.data.spikeCount}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Peak Voltage</div><div className="mt-1 text-base font-black">{hh.data.peakVoltageMv.toFixed(1)} mV</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">RK4 Steps (dt=0.02ms)</div><div className="mt-1 text-base font-black">{hh.data.stepsComputed}</div></div>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">{hh.provenance}</p>
        </div>
      )}

      {tab === 'robotics' && sil.data && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold">
              Target Joint Angle: {targetDeg}°
              <input type="range" min={-60} max={60} step={5} value={targetDeg} onChange={(e) => setTargetDeg(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="flex items-center gap-2 text-xs font-bold">
              <input type="checkbox" checked={simulateCommLoss} onChange={(e) => setSimulateCommLoss(e.target.checked)} />
              <span>Inject communication timeout at step 80 (test fail-safe watchdog)</span>
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-3 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Safety State</div><div className="mt-1 text-sm font-black">{sil.data.safetyState}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Final Angle</div><div className="mt-1 text-base font-black">{((sil.data.finalAngleRad * 180) / Math.PI).toFixed(1)}°</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Hardware Actuation</div><div className="mt-1 text-sm font-black">PROHIBITED (SIL ONLY)</div></div>
          </div>
          {sil.warnings.length > 0 && (
            <p className="rounded-lg border border-red-500/40 bg-red-50 p-2 text-xs font-semibold text-red-900 dark:bg-red-950/50 dark:text-red-100">
              {sil.warnings.join(' ')}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default ComputationalSolversLabPanel
