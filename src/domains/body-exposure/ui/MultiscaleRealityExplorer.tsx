import { useMemo, useState } from 'react'
import {
  computeAlveolarGasAndFickDiffusion,
  computeCardiacHemodynamicsAndPciFlow,
  computeEnzymeInhibitionKinetics,
  computeGibbsFreeEnergyKjPerMol,
  computeGoldmanHodgkinKatzMv,
  computeNernstPotentialMv,
  computeRenalGlomerularAndClearance,
} from '../multiscale/biophysicsBiochemistrySolvers'
import {
  computeMultiscaleCoverageLedger,
  SCIENTIFIC_SCALE_LEVELS,
  UNIVERSAL_MULTISCALE_PATHWAYS,
  type ScientificScaleLevelId,
  type VerticalPathwayId,
} from '../multiscale/universalMultiscaleVerticals'

export interface MultiscaleRealityExplorerProps {
  onBukaOrgan?: (organKey: string) => void
}

export function MultiscaleRealityExplorer({ onBukaOrgan }: MultiscaleRealityExplorerProps) {
  const [pathwayId, setPathwayId] = useState<VerticalPathwayId>('cardio-ep-pci')
  const [activeLevel, setActiveLevel] = useState<ScientificScaleLevelId>('L11_MACRO_ANATOMY')

  // Interactive reference physics parameters (strictly mechanistic educational solvers)
  const [stenosisPct, setStenosisPct] = useState(65)
  const [kOutMm, setKOutMm] = useState(4.2)
  const [barrierUm, setBarrierUm] = useState(0.5)
  const [fio2Pct, setFio2Pct] = useState(21)
  const [ppiBlockedPct, setPpiBlockedPct] = useState(80)
  const [pGcMmHg, setPGcMmHg] = useState(55)

  const pathway = useMemo(
    () => UNIVERSAL_MULTISCALE_PATHWAYS.find((p) => p.id === pathwayId) ?? UNIVERSAL_MULTISCALE_PATHWAYS[0]!,
    [pathwayId],
  )
  const step = useMemo(
    () => pathway.steps.find((s) => s.level === activeLevel) ?? pathway.steps[pathway.steps.length - 1]!,
    [pathway, activeLevel],
  )
  const ledger = useMemo(() => computeMultiscaleCoverageLedger(), [])

  const cardioOut = useMemo(
    () => computeCardiacHemodynamicsAndPciFlow({
      heartRateBpm: 72, edvMl: 120, esvMl: 50, systolicMmHg: 120, diastolicMmHg: 80, cvpMmHg: 4,
      coronaryDiameterStenosis01: stenosisPct / 100,
    }),
    [stenosisPct],
  )
  const nernstK = useMemo(
    () => computeNernstPotentialMv({ extracellularMm: kOutMm, intracellularMm: 140, valenceZ: 1 }),
    [kOutMm],
  )
  const ghkOut = useMemo(
    () => computeGoldmanHodgkinKatzMv({ pK: 1, kOutMm, kInMm: 140, pNa: 0.04, naOutMm: 145, naInMm: 12, pCl: 0.45, clOutMm: 110, clInMm: 4 }),
    [kOutMm],
  )
  const respOut = useMemo(
    () => computeAlveolarGasAndFickDiffusion({
      fio2Fraction: fio2Pct / 100, patmMmHg: 760, paCO2MmHg: 40, paO2MmHg: 92, respiratoryQuotient: 0.8,
      barrierThicknessUm: barrierUm, surfaceAreaM2: 70, hco3MeqPerL: 24,
    }),
    [fio2Pct, barrierUm],
  )
  const ppiOut = useMemo(
    () => computeEnzymeInhibitionKinetics({
      substrateUm: 50, vmaxUmPerMin: 100, kmUm: 10, mode: 'irreversible_covalent',
      covalentlyInactivatedFraction01: ppiBlockedPct / 100,
    }),
    [ppiBlockedPct],
  )
  const gibbsProton = useMemo(
    () => computeGibbsFreeEnergyKjPerMol({ mode: 'reaction_quotient', deltaG0PrimeKjPerMol: 0, reactionQuotientQ: 1e6 }),
    [],
  )
  const renalOut = useMemo(
    () => computeRenalGlomerularAndClearance({
      kfMlPerMinPerMmHg: 12.5, pGcMmHg, pBsMmHg: 15, piGcMmHg: 30, piBsMmHg: 0,
      urineConcX: 125, plasmaConcX: 1, urineFlowMlPerMin: 1,
      urineNaMeqPerL: 20, plasmaNaMeqPerL: 140, urineCrMgPerDl: 140, plasmaCrMgPerDl: 1.0,
    }),
    [pGcMmHg],
  )

  return (
    <section
      data-universal-multiscale-reality="v1"
      className="space-y-3 rounded-2xl border border-cyan-500/30 bg-neutral-950 p-3.5 text-slate-100"
      aria-label="Universal Multiscale Reality Foundation (Levels 01 to 12)"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-black uppercase tracking-wider text-cyan-300">
            Universal Multiscale Reality · Levels 01–12 · Mechanistic Reference (C6 Deferred)
          </div>
          <h3 className="mt-0.5 text-sm font-black text-white">
            Particles → Quantum → Atoms → Biochemistry/MOA → Cells → Histology → 3D Anatomy → Exposome
          </h3>
        </div>
        {onBukaOrgan && (
          <button
            type="button"
            data-multiscale-reverse-nav={pathway.organFocusKey}
            onClick={() => onBukaOrgan(pathway.organFocusKey)}
            className="min-h-11 rounded-xl bg-brand px-3 text-xs font-black text-white"
          >
            Highlight {pathway.organFocusKey} in 3D Body →
          </button>
        )}
      </div>

      {/* 6 Foundational USMLE-Grade Causal Multiscale Verticals */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Causal physiological verticals">
        {UNIVERSAL_MULTISCALE_PATHWAYS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={pathway.id === p.id}
            onClick={() => setPathwayId(p.id)}
            className={`min-h-11 rounded-xl border px-2.5 text-[11px] font-bold transition ${
              pathway.id === p.id
                ? 'border-cyan-400 bg-cyan-500/20 text-white'
                : 'border-white/15 bg-white/5 text-slate-300'
            }`}
          >
            {p.labelEn}
          </button>
        ))}
      </div>

      {/* 12-Level Clickable Scale Ladder */}
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Scientific scale levels 01 to 12">
        {SCIENTIFIC_SCALE_LEVELS.map((lvl) => (
          <button
            key={lvl.id}
            type="button"
            aria-pressed={activeLevel === lvl.id}
            onClick={() => setActiveLevel(lvl.id)}
            className={`min-h-11 shrink-0 rounded-full border px-3 text-[10.5px] font-bold ${
              activeLevel === lvl.id
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                : 'border-white/15 bg-white/5 text-slate-300'
            }`}
          >
            {lvl.labelEn}
          </button>
        ))}
      </div>

      {/* Active Scale Step Inspection Card */}
      <div data-multiscale-active-step={step.level} className="space-y-1.5 rounded-xl border border-white/15 bg-white/[0.04] p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-black text-white">{step.title}</div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
            <span className="rounded bg-white/10 px-2 py-0.5 text-cyan-200">{step.canonicalId}</span>
            <span className={`rounded px-2 py-0.5 font-bold ${step.spatialRegistration === 'SPATIALLY_REGISTERED' ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'}`}>
              {step.spatialRegistration}
            </span>
          </div>
        </div>
        <div className="text-slate-200"><b>EN:</b> {step.mechanismEn}</div>
        <div className="text-slate-300"><b>ID:</b> {step.mechanismId}</div>
        <div className="font-mono text-[10.5px] text-emerald-300"><b>Clinical / MOA Link:</b> {step.drugOrClinicalLink}</div>
        <div className="font-mono text-[10px] text-slate-400">Source: {step.citation} · Reference ontology (not patient-specific diagnosis)</div>
      </div>

      {/* Live Deterministic Biophysics & Biochemistry Lab (Section VI) */}
      <div data-multiscale-biophysics-lab="v1" className="space-y-2 rounded-xl border border-emerald-400/25 bg-emerald-950/20 p-3 text-xs">
        <div className="font-mono text-[10px] font-black uppercase tracking-wider text-emerald-300">
          Live Deterministic Biophysics &amp; Biochemistry Solver (SI / Clinical Units · C6 Deferred)
        </div>

        {(pathway.solverDomain === 'cardio_pci' || pathway.solverDomain === 'neuro_ghk') && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Coronary Diameter Stenosis (Poiseuille r⁴)</span>
                <b>{stenosisPct}%</b>
              </span>
              <input type="range" min={0} max={90} step={5} value={stenosisPct} onChange={(e) => setStenosisPct(Number(e.target.value))} aria-label="Coronary diameter stenosis percent" className="h-11 w-full accent-cyan-400" />
              {cardioOut.ok && (
                <div className="font-mono text-[10.5px] text-cyan-200">
                  Flow Q/Q0={(cardioOut.poiseuilleRelativeFlow01 * 100).toFixed(1)}% · R/R0={cardioOut.poiseuilleResistanceMultiplier}× · CO={cardioOut.cardiacOutputLPerMin} L/min · EF={cardioOut.ejectionFractionPct}%
                </div>
              )}
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Extracellular [K⁺] (Nernst / GHK at 37 °C)</span>
                <b>{kOutMm.toFixed(1)} mM</b>
              </span>
              <input type="range" min={2.5} max={7.5} step={0.1} value={kOutMm} onChange={(e) => setKOutMm(Number(e.target.value))} aria-label="Extracellular potassium mM" className="h-11 w-full accent-emerald-400" />
              {nernstK.ok && ghkOut.ok && (
                <div className="font-mono text-[10.5px] text-emerald-200">
                  E_K={nernstK.equilibriumPotentialMv} mV · Resting Vm (GHK)={ghkOut.membranePotentialMv} mV
                </div>
              )}
            </label>
          </div>
        )}

        {pathway.solverDomain === 'resp_fick' && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Alveolar Barrier Thickness Δx (Fick Law)</span>
                <b>{barrierUm.toFixed(2)} µm</b>
              </span>
              <input type="range" min={0.4} max={2.5} step={0.1} value={barrierUm} onChange={(e) => setBarrierUm(Number(e.target.value))} aria-label="Alveolar membrane thickness um" className="h-11 w-full accent-cyan-400" />
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Inspired Oxygen FiO2</span>
                <b>{fio2Pct}%</b>
              </span>
              <input type="range" min={21} max={100} step={1} value={fio2Pct} onChange={(e) => setFio2Pct(Number(e.target.value))} aria-label="Inspired oxygen fraction percent" className="h-11 w-full accent-emerald-400" />
            </label>
            {respOut.ok && (
              <div className="sm:col-span-2 font-mono text-[10.5px] text-cyan-200">
                PAO2={respOut.alveolarPO2MmHg} mmHg · A–a={respOut.aaGradientMmHg} mmHg · Fick Flux={respOut.fickRelativeFlux}× · Hill SaO2={respOut.hemoglobinSaO2Pct}% · pH={respOut.arterialPh}
              </div>
            )}
          </div>
        )}

        {(pathway.solverDomain === 'gi_ppi' || pathway.solverDomain === 'immuno_binding') && (
          <div className="space-y-1">
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Irreversible Covalent Target Inactivation (PPI / Antiplatelet MOA)</span>
                <b>{ppiBlockedPct}%</b>
              </span>
              <input type="range" min={0} max={95} step={5} value={ppiBlockedPct} onChange={(e) => setPpiBlockedPct(Number(e.target.value))} aria-label="Covalent target inactivation percent" className="h-11 w-full accent-emerald-400" />
            </label>
            {ppiOut.ok && gibbsProton.ok && (
              <div className="font-mono text-[10.5px] text-emerald-200">
                Effective Vmax={ppiOut.effectiveVmax} µM/min · Rate v={ppiOut.velocity} µM/min ({ppiOut.fractionalInhibitionPct}% blocked) · Parietal H⁺ 10⁶ gradient work ΔG=+{gibbsProton.deltaGKjPerMol} kJ/mol
              </div>
            )}
          </div>
        )}

        {pathway.solverDomain === 'renal_gfr' && (
          <div className="space-y-1">
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Glomerular Capillary Hydrostatic Pressure (Pgc)</span>
                <b>{pGcMmHg} mmHg</b>
              </span>
              <input type="range" min={45} max={70} step={1} value={pGcMmHg} onChange={(e) => setPGcMmHg(Number(e.target.value))} aria-label="Glomerular hydrostatic pressure mmHg" className="h-11 w-full accent-cyan-400" />
            </label>
            {renalOut.ok && (
              <div className="font-mono text-[10.5px] text-cyan-200">
                Starling NFP={renalOut.netFiltrationPressureMmHg} mmHg · GFR={renalOut.gfrMlPerMin} mL/min · Clearance={renalOut.clearanceMlPerMin} mL/min · FENa={renalOut.feNaPct}%
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section XVI Explicit Denominator Coverage Ledger */}
      <div data-multiscale-coverage-ledger="v1" className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 font-mono text-[10px] text-slate-300">
        <div className="font-bold text-slate-100">Explicit Coverage Denominators (Section XVI · No Arbitrary Scores)</div>
        <div className="mt-1 grid gap-1 sm:grid-cols-3">
          <div>Z-Anatomy 3D Meshes: <b className="text-white">{ledger.zAnatomyShippedMeshes.toLocaleString()}</b> ({ledger.zAnatomyBundlesCovered}/{ledger.zAnatomyBundlesTotal} bundles linked)</div>
          <div>Causal Verticals: <b className="text-white">{ledger.universalVerticalsImplemented}</b> × {ledger.scientificScaleLevelsPerVertical} scales · Graph {ledger.realityGraphEntities} nodes / {ledger.realityGraphEdges} edges</div>
          <div>Verified Solvers: <b className="text-emerald-300">{ledger.verifiedComputationalSolvers}</b> · Provenance {ledger.provenanceCoveragePct}% · {ledger.clinicalValidationStatus}</div>
        </div>
      </div>
    </section>
  )
}
