import { useMemo, useState } from 'react'
import {
  simulateHodgkinHuxleyRk4,
  simulateRoboticsPidSil,
  solveLinearElasticFea1D,
  solveVascularStenosisCfd1D,
} from '../../domains/body-exposure/computationalEngineeringSolvers'
import {
  simulateCoupledPhysiologyStateSpace,
  simulatePharmacokineticsRk4,
  solveMichaelisMenten,
  solveReceptorOccupancy,
} from '../../domains/body-exposure/molecularPharmacologySolvers'
import {
  createCappProcessPlan,
  generateCamResearchArtifacts,
  runCaiInspectionGate,
  type CappProcessPlanInput,
} from '../../domains/body-exposure/cappCamCaiEngine'
// Lewat pintu domain (src/domains/physiology/index.ts), bukan impor dalam: itu aturan domain ini sendiri.
import { transpulmonaryPressure } from '../../domains/physiology'

type SolverTab = 'fea' | 'cfd' | 'neural' | 'robotics' | 'pkpd' | 'physiology' | 'transpulmonary' | 'capp_cam_cai'

function buildSvgPolyline(points: ReadonlyArray<{ x: number; y: number }>, width = 320, height = 96): string {
  if (points.length < 2) return ''
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const dx = maxX - minX || 1
  const dy = maxY - minY || 1
  const pad = 8
  return points
    .map((p) => {
      const px = pad + ((p.x - minX) / dx) * (width - pad * 2)
      const py = height - pad - ((p.y - minY) / dy) * (height - pad * 2)
      return `${px.toFixed(1)},${py.toFixed(1)}`
    })
    .join(' ')
}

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

  // Molecular Pharmacology PK-PD RK4 state
  const [pkMode, setPkMode] = useState<'one_compartment_iv_bolus' | 'one_compartment_oral' | 'two_compartment_iv'>('one_compartment_oral')
  const [pkDoseMg, setPkDoseMg] = useState(400)
  const [pkClearance, setPkClearance] = useState(6)
  const [pkInhibitorUm, setPkInhibitorUm] = useState(10)

  // Coupled Physiology (Poiseuille + DO2/VO2 + Bergman Minimal Model) state
  const [physHr, setPhysHr] = useState(74)
  const [physRadiusPct, setPhysRadiusPct] = useState(85)
  const [physGlucoseLoad, setPhysGlucoseLoad] = useState(75)
  const [physInsulinBolus, setPhysInsulinBolus] = useState(35)

  // Virtual CAPP / CAM / CAI state
  const [cappUse, setCappUse] = useState<CappProcessPlanInput['intendedUse']>('surgical_planning_phantom')
  const [camLayerMm, setCamLayerMm] = useState(1.5)
  const [caiInjectDefect, setCaiInjectDefect] = useState(false)

  // Elastance-derived transpulmonary pressure (PMID 28828360)
  const [tppLungEl, setTppLungEl] = useState(20)
  const [tppCwEl, setTppCwEl] = useState(10)
  const [tppPplat, setTppPplat] = useState(24)
  const [tppPeep, setTppPeep] = useState(8)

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

  const pkResult = useMemo(() => {
    if (pkMode === 'one_compartment_iv_bolus') {
      return simulatePharmacokineticsRk4({
        mode: 'one_compartment_iv_bolus',
        doseMg: pkDoseMg,
        clearanceLPerH: pkClearance,
        volumeL: 25,
        horizonHours: 16,
        stepHours: 0.1,
      })
    }
    if (pkMode === 'one_compartment_oral') {
      return simulatePharmacokineticsRk4({
        mode: 'one_compartment_oral',
        doseMg: pkDoseMg,
        bioavailabilityF: 0.85,
        absorptionRateKaPerH: 1.2,
        clearanceLPerH: pkClearance,
        volumeL: 30,
        horizonHours: 16,
        stepHours: 0.1,
      })
    }
    return simulatePharmacokineticsRk4({
      mode: 'two_compartment_iv',
      doseMg: pkDoseMg,
      clearanceLPerH: pkClearance,
      volumeCentralL: 20,
      intercompartmentClearanceQ: 8,
      volumePeripheralL: 40,
      horizonHours: 16,
      stepHours: 0.1,
    })
  }, [pkMode, pkDoseMg, pkClearance])

  const receptorPd = useMemo(
    () =>
      solveReceptorOccupancy({
        ligandConcentrationNm: pkResult.status === 'COMPUTED' ? pkResult.cMaxMgPerL * 2.5 : 0,
        kdNm: 15,
        hillCoefficient: 1.4,
        emaxPercent: 85,
        baselinePercent: 5,
      }),
    [pkResult],
  )

  const mmClearance = useMemo(
    () =>
      solveMichaelisMenten({
        substrateConcentrationUm: 25,
        vmaxUmPerMin: 100,
        kmUm: 25,
        competitiveInhibitorUm: pkInhibitorUm,
        kiUm: 10,
      }),
    [pkInhibitorUm],
  )

  const coupledPhys = useMemo(
    () =>
      simulateCoupledPhysiologyStateSpace({
        heartRateBpm: physHr,
        strokeVolumeMl: 72,
        cvpMmHg: 4,
        baselineSvrMmHgMinPerL: 16,
        baselineRadiusMm: 2.0,
        actualRadiusMm: Math.max(0.8, (2.0 * physRadiusPct) / 100),
        hemoglobinGPerDl: 14,
        saO2Fraction: 0.98,
        paO2MmHg: 95,
        svO2Fraction: 0.72,
        basalGlucoseMgDl: 90,
        basalInsulinUUmL: 10,
        glucoseLoadMgDl: physGlucoseLoad,
        insulinBolusUUmL: physInsulinBolus,
        horizonMin: 120,
        stepMin: 2,
      }),
    [physHr, physRadiusPct, physGlucoseLoad, physInsulinBolus],
  )

  const cappPlan = useMemo(
    () =>
      createCappProcessPlan({
        partId: cappUse === 'clinical_implant' ? 'IMPLANT-BLOCKED-DEMO' : 'PHANTOM-VASC-01',
        intendedUse: cappUse,
        process: 'sla_resin',
        material: 'clear_photopolymer_resin',
        nominalToleranceMm: 0.2,
      }),
    [cappUse],
  )

  const camArtifact = useMemo(
    () =>
      generateCamResearchArtifacts({
        solidName: 'stepped_phantom',
        geometry: {
          kind: 'stepped_phantom_cylinder',
          outerRadiusMm: 10,
          stepRadiusMm: 15,
          lowerHeightMm: 6,
          upperHeightMm: 6,
          radialSegments: 36,
        },
        layerThicknessMm: camLayerMm,
        overhangAngleDeg: 45,
      }),
    [camLayerMm],
  )

  const caiInspection = useMemo(() => {
    const nominal = [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      { x: 0, y: 10, z: 0 },
      { x: 10, y: 10, z: 10 },
    ]
    return runCaiInspectionGate({
      inspectionId: caiInjectDefect ? 'CAI-NCR-DEMO' : 'CAI-PASS-DEMO',
      partId: 'PHANTOM-VASC-01',
      toleranceMm: 0.2,
      nominalPoints: nominal,
      measuredPoints: nominal.map((p, i) => ({
        x: p.x + (caiInjectDefect && i === 0 ? 0.65 : 0.04),
        y: p.y,
        z: p.z,
      })),
      referenceMaskVoxels: ['v1', 'v2', 'v3', 'v4'],
      measuredMaskVoxels: caiInjectDefect ? ['v1', 'v2', 'v9'] : ['v1', 'v2', 'v3', 'v4'],
    })
  }, [caiInjectDefect])

  const tppResult = useMemo(
    () =>
      transpulmonaryPressure({
        lungElastanceCmH2OPerL: tppLungEl,
        chestWallElastanceCmH2OPerL: tppCwEl,
        plateauAirwayPressureCmH2O: tppPplat,
        peepCmH2O: tppPeep,
      }),
    [tppLungEl, tppCwEl, tppPplat, tppPeep],
  )

  return (
    <section
      aria-label="Computational Engineering Solvers Lab"
      className="pmd-surface-card space-y-4 p-4 text-slate-900 dark:text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-3 dark:border-white/10">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Numerical simulations · Educational / Research Only
          </p>
          <h3 className="text-base font-extrabold">
            Live FEA · CFD · Neural RK4 · Robotics SIL · PK-PD · Coupled Physiology · Transpulmonary P_L · CAPP/CAM/CAI
          </h3>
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
            { id: 'robotics', label: 'Robotics SIL' },
            { id: 'pkpd', label: 'PK-PD (RK4)' },
            { id: 'physiology', label: 'Coupled Physiology' },
            { id: 'transpulmonary', label: 'Transpulmonary P_L' },
            { id: 'capp_cam_cai', label: 'CAPP / CAM / CAI' },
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

      {tab === 'pkpd' && pkResult.status === 'COMPUTED' && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs font-bold">
              PK Compartment Model
              <select
                value={pkMode}
                onChange={(e) => setPkMode(e.target.value as typeof pkMode)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value="one_compartment_oral">1-Comp Oral (Bateman RK4)</option>
                <option value="one_compartment_iv_bolus">1-Comp IV Bolus (RK4)</option>
                <option value="two_compartment_iv">2-Comp IV Distribution (RK4)</option>
              </select>
            </label>
            <label className="text-xs font-bold">
              Dose: {pkDoseMg} mg
              <input type="range" min={50} max={1000} step={50} value={pkDoseMg} onChange={(e) => setPkDoseMg(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Clearance CL: {pkClearance} L/h
              <input type="range" min={1} max={15} step={1} value={pkClearance} onChange={(e) => setPkClearance(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Competitive Inhibitor [I]: {pkInhibitorUm} µM
              <input type="range" min={0} max={40} step={2} value={pkInhibitorUm} onChange={(e) => setPkInhibitorUm(Number(e.target.value))} className="mt-1 w-full" />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Cmax / Tmax</div><div className="mt-1 text-sm font-black">{pkResult.cMaxMgPerL.toFixed(2)} mg/L @ {pkResult.tMaxHours.toFixed(1)}h</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">AUC (0–16h)</div><div className="mt-1 text-sm font-black">{pkResult.aucTrapMgHPerL.toFixed(1)} mg·h/L</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Hill Occupancy / E</div><div className="mt-1 text-sm font-black">{receptorPd.status === 'COMPUTED' ? `${(receptorPd.occupancyFraction * 100).toFixed(0)}% · ${receptorPd.effectPercent.toFixed(1)}%` : '—'}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Mass Err / MM v</div><div className="mt-1 text-sm font-black">{pkResult.maxMassBalanceRelError.toExponential(1)} · {mmClearance.status === 'COMPUTED' ? `${mmClearance.velocityUmPerMin.toFixed(1)} µM/m` : '—'}</div></div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
            <p className="text-[11px] font-bold">RK4 Plasma Concentration Trajectory (0–16 h) · Analytical max abs err: {pkResult.maxAnalyticalAbsError !== null ? pkResult.maxAnalyticalAbsError.toExponential(2) : '2-comp numerical'}</p>
            <svg viewBox="0 0 320 96" className="mt-2 h-24 w-full" role="img" aria-label="PK-PD RK4 concentration-time curve">
              <polyline
                fill="none"
                stroke="#047857"
                strokeWidth="2.5"
                points={buildSvgPolyline(pkResult.samples.map((s) => ({ x: s.tHours, y: s.concentrationMgPerL })))}
              />
            </svg>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Mechanistic research-only PK-PD simulation (`clinicallyReviewed=false`). Never convert exploratory dose–exposure curves directly into patient prescriptions.
          </p>
        </div>
      )}

      {tab === 'physiology' && coupledPhys.status === 'COMPUTED' && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs font-bold">
              Heart Rate: {physHr} bpm
              <input type="range" min={45} max={160} step={2} value={physHr} onChange={(e) => setPhysHr(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Arteriolar Radius: {physRadiusPct}%
              <input type="range" min={55} max={125} step={5} value={physRadiusPct} onChange={(e) => setPhysRadiusPct(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Glucose Load: {physGlucoseLoad} mg/dL
              <input type="range" min={0} max={120} step={5} value={physGlucoseLoad} onChange={(e) => setPhysGlucoseLoad(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              Insulin Response: {physInsulinBolus} µU/mL
              <input type="range" min={0} max={80} step={5} value={physInsulinBolus} onChange={(e) => setPhysInsulinBolus(Number(e.target.value))} className="mt-1 w-full" />
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">CO / MAP</div><div className="mt-1 text-sm font-black">{coupledPhys.cardiacOutputLPerMin.toFixed(2)} L/m · {coupledPhys.meanArterialPressureMmHg.toFixed(0)} mmHg</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Poiseuille (r₀/r)⁴</div><div className="mt-1 text-sm font-black">{coupledPhys.poiseuilleResistanceMultiplier.toFixed(2)}× SVR</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">DO₂ / Fick VO₂</div><div className="mt-1 text-sm font-black">{coupledPhys.oxygenDeliveryDo2MlPerMin.toFixed(0)} / {coupledPhys.fickVo2MlPerMin.toFixed(0)} mL/m</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Peak / Final Glucose</div><div className="mt-1 text-sm font-black">{coupledPhys.peakGlucoseMgDl.toFixed(0)} → {coupledPhys.finalGlucoseMgDl.toFixed(0)} mg/dL</div></div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
            <p className="text-[11px] font-bold">Coupled Bergman Glucose–Insulin RK4 Trajectory (0–120 min) · O₂ convention: {coupledPhys.oxygenContentConventionId}</p>
            <svg viewBox="0 0 320 96" className="mt-2 h-24 w-full" role="img" aria-label="Coupled glucose trajectory">
              <polyline
                fill="none"
                stroke="#047857"
                strokeWidth="2.5"
                points={buildSvgPolyline(coupledPhys.glucoseTrajectory.map((p) => ({ x: p.tMin, y: p.glucoseMgDl })))}
              />
            </svg>
          </div>
        </div>
      )}

      {tab === 'transpulmonary' && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs font-bold">
              E_L (lung elastance): {tppLungEl} cmH₂O/L
              <input type="range" min={2} max={60} step={1} value={tppLungEl} onChange={(e) => setTppLungEl(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              E_cw (chest wall): {tppCwEl} cmH₂O/L
              <input type="range" min={2} max={40} step={1} value={tppCwEl} onChange={(e) => setTppCwEl(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              P_plat (plateau): {tppPplat} cmH₂O
              <input type="range" min={0} max={50} step={1} value={tppPplat} onChange={(e) => setTppPplat(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="text-xs font-bold">
              PEEP (end-expiratory): {tppPeep} cmH₂O
              <input type="range" min={0} max={25} step={1} value={tppPeep} onChange={(e) => setTppPeep(Number(e.target.value))} className="mt-1 w-full" />
            </label>
          </div>
          {tppResult.ok ? (
            <div className="space-y-2">
              <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
                <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">E_rs · E_L / E_rs</div><div className="mt-1 text-sm font-black">{tppResult.respiratoryElastanceCmH2OPerL.toFixed(0)} · {(tppResult.lungFraction * 100).toFixed(0)}%</div></div>
                <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">P_L End-Insp</div><div className="mt-1 text-sm font-black">{tppResult.endInspiratoryTranspulmonaryCmH2O.toFixed(1)} cmH₂O</div></div>
                <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">P_L End-Exp</div><div className="mt-1 text-sm font-black">{tppResult.endExpiratoryTranspulmonaryCmH2O.toFixed(1)} cmH₂O</div></div>
                <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">ΔP_L · P_pl</div><div className="mt-1 text-sm font-black">{tppResult.lungDrivingPressureCmH2O.toFixed(1)} · {tppResult.endInspiratoryPleuralCmH2O.toFixed(1)} cmH₂O</div></div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-[11px] font-bold">Linear Series Elastance Partition of P_plat = {tppPplat} cmH₂O (Lung P_L vs Pleural P_pl)</p>
                <svg viewBox="0 0 320 40" className="mt-2 h-10 w-full" role="img" aria-label="Transpulmonary vs pleural pressure partition bar">
                  <rect x="0" y="6" width={(tppResult.lungFraction * 320).toFixed(1)} height="22" rx="4" fill="#047857" />
                  <rect x={(tppResult.lungFraction * 320).toFixed(1)} y="6" width={((1 - tppResult.lungFraction) * 320).toFixed(1)} height="22" rx="4" fill="#0284c7" />
                  <text x="8" y="21" fill="#ffffff" fontSize="10" fontWeight="700">P_L {tppResult.endInspiratoryTranspulmonaryCmH2O.toFixed(1)}</text>
                  <text x={Math.min(265, tppResult.lungFraction * 320 + 6).toFixed(1)} y="21" fill="#ffffff" fontSize="10" fontWeight="700">P_pl {tppResult.endInspiratoryPleuralCmH2O.toFixed(1)}</text>
                </svg>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{tppResult.boundary}</p>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Source: Grieco, Chen &amp; Brochard, Ann Transl Med 2017 (PMID {tppResult.source.pmid}, clinically_reviewed=false).</p>
              </div>
            </div>
          ) : (
            <p role="alert" className="rounded-lg border border-red-500/40 bg-red-50 p-2 text-xs font-semibold text-red-900 dark:bg-red-950/50 dark:text-red-100">
              Transpulmonary solver abstained ({tppResult.reason}): {tppResult.detail}
            </p>
          )}
        </div>
      )}

      {tab === 'capp_cam_cai' && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-bold">
              CAPP Intended Use Gate
              <select
                value={cappUse}
                onChange={(e) => setCappUse(e.target.value as typeof cappUse)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
              >
                <option value="surgical_planning_phantom">Surgical Planning Phantom (Research)</option>
                <option value="anatomical_education_model">Anatomical Teaching Model (Research)</option>
                <option value="clinical_implant">Clinical Implant Attempt (Must Block)</option>
              </select>
            </label>
            <label className="text-xs font-bold">
              CAM Slice Layer Thickness: {camLayerMm.toFixed(1)} mm
              <input type="range" min={0.5} max={3.0} step={0.5} value={camLayerMm} onChange={(e) => setCamLayerMm(Number(e.target.value))} className="mt-1 w-full" />
            </label>
            <label className="flex min-h-[44px] items-center gap-2 self-end text-xs font-bold">
              <input type="checkbox" checked={caiInjectDefect} onChange={(e) => setCaiInjectDefect(e.target.checked)} />
              <span>Inject 0.65 mm CAI defect (triggers NCR/CAPA quarantine)</span>
            </label>
          </div>
          <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">CAPP Gate Status</div><div className="mt-1 text-xs font-black">{cappPlan.status}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">CAM Manifold / Slices</div><div className="mt-1 text-xs font-black">{camArtifact.status === 'COMPUTED' ? `${camArtifact.isManifold ? 'Watertight' : 'Open'} · ${camArtifact.slices.length} Z-slices` : 'Abstained'}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">Signed Vol / Overhang</div><div className="mt-1 text-xs font-black">{camArtifact.status === 'COMPUTED' ? `${camArtifact.signedVolumeMm3.toFixed(0)} mm³ · ${(camArtifact.overhangAreaRatio * 100).toFixed(1)}%` : '—'}</div></div>
            <div className="pmd-surface-grouped p-3"><div className="text-[10px] uppercase">CAI Gate / Dice</div><div className="mt-1 text-xs font-black">{caiInspection.status}{caiInspection.status !== 'ABSTAINED' && caiInspection.diceSimilarityCoefficient !== null ? ` · DSC=${caiInspection.diceSimilarityCoefficient.toFixed(2)}` : ' · DSC unavailable'}</div></div>
          </div>
          {cappPlan.status === 'BLOCKED_REGULATORY_GATE' && (
            <p className="rounded-lg border border-red-500/40 bg-red-50 p-2 text-xs font-semibold text-red-900 dark:bg-red-950/50 dark:text-red-100">
              CAPP Regulatory Gate Blocked: physical clinical implant manufacturing &amp; release remain strictly prohibited without ISO 13485 QMS &amp; regulatory clearance.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default ComputationalSolversLabPanel
