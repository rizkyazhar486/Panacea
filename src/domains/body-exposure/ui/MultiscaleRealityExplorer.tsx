import { useMemo, useState } from 'react'
import {
  computeCardiacHemodynamicsAndPciFlow,
  computeCoupledOrganCascade,
  computeEnzymeInhibitionKinetics,
  computeGibbsFreeEnergyKjPerMol,
  computeGoldmanHodgkinKatzMv,
  computeNernstPotentialMv,
  computeReceptorLigandBinding,
} from '../multiscale/biophysicsBiochemistrySolvers'
import {
  computeMultiscaleCoverageLedger,
  SCIENTIFIC_SCALE_LEVELS,
  UNIVERSAL_MULTISCALE_PATHWAYS,
  type ScientificScaleLevelId,
  type VerticalPathwayId,
} from '../multiscale/universalMultiscaleVerticals'
import { CoupledPhysiologyScenarioLab } from './CoupledPhysiologyScenarioLab'
import { NeuroAndPulmonaryScienceLab } from './NeuroAndPulmonaryScienceLab'

export interface MultiscaleRealityExplorerProps {
  onBukaOrgan?: (organKey: string) => void
}

const AUTOREG_LABELS: Record<'hypoperfusion_below_autoregulation' | 'autoregulatory_plateau' | 'hypertensive_breakthrough', string> = {
  hypoperfusion_below_autoregulation: 'Below autoregulation (<80 mmHg · prerenal drop)',
  autoregulatory_plateau: 'Autoregulatory plateau (80–160 mmHg)',
  hypertensive_breakthrough: 'Above plateau (>160 mmHg · hyperfiltration)',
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
  const [edvMl, setEdvMl] = useState(120)
  const [svrDyn, setSvrDyn] = useState(1280)
  const [antibodyNm, setAntibodyNm] = useState(10)
  const [variantFoldShift, setVariantFoldShift] = useState(5)
  const [fastingGlucose, setFastingGlucose] = useState(100)
  const [fastingInsulin, setFastingInsulin] = useState(10)
  const [sglt2BlockPct, setSglt2BlockPct] = useState(0)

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
      heartRateBpm: 72, edvMl, esvMl: 50, systolicMmHg: 120, diastolicMmHg: 80, cvpMmHg: 4,
      coronaryDiameterStenosis01: stenosisPct / 100,
    }),
    [edvMl, stenosisPct],
  )
  const nernstK = useMemo(
    () => computeNernstPotentialMv({ extracellularMm: kOutMm, intracellularMm: 140, valenceZ: 1 }),
    [kOutMm],
  )
  const ghkOut = useMemo(
    () => computeGoldmanHodgkinKatzMv({ pK: 1, kOutMm, kInMm: 140, pNa: 0.04, naOutMm: 145, naInMm: 12, pCl: 0.45, clOutMm: 110, clInMm: 4 }),
    [kOutMm],
  )
  const coupledOut = useMemo(
    () => computeCoupledOrganCascade({
      fio2Fraction: fio2Pct / 100,
      barrierThicknessUm: barrierUm,
      edvMl,
      esvMl: 50,
      svrDynSecPerCm5: svrDyn,
      coronaryDiameterStenosis01: stenosisPct / 100,
      fastingGlucoseMgPerDl: fastingGlucose,
      fastingInsulinUuPerMl: fastingInsulin,
      sglt2InhibitionFraction01: sglt2BlockPct / 100,
    }),
    [fio2Pct, barrierUm, edvMl, svrDyn, stenosisPct, fastingGlucose, fastingInsulin, sglt2BlockPct],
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
  const immunoOut = useMemo(
    () => computeReceptorLigandBinding({
      ligandConcNm: antibodyNm,
      kdNm: 2.0,
      variantKdFoldShift: variantFoldShift,
    }),
    [antibodyNm, variantFoldShift],
  )
  // Share the cascade result, including its failure state. Never substitute a reference GFR.
  const endoOut = coupledOut.ok ? coupledOut.metabolic : coupledOut
  const showCascade = pathway.solverDomain === 'resp_fick' || pathway.solverDomain === 'renal_gfr' || pathway.solverDomain === 'coupled_cascade'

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

      {/* Foundational Causal Multiscale Verticals across 6/7 Z-Anatomy bundles */}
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

        {!coupledOut.ok && (showCascade || pathway.solverDomain === 'endo_metabolic') && (
          <div role="status" className="space-y-1 rounded-lg border border-amber-300/40 p-3 text-amber-100">
            <strong>Educational simulation unavailable</strong>
            <div>{coupledOut.reason}</div>
            {pathway.solverDomain === 'endo_metabolic' && (
              <button
                type="button"
                className="min-h-11 rounded-lg border border-current px-3"
                onClick={() => setPathwayId('renal-nephron-raas')}
              >
                Review renal inputs
              </button>
            )}
          </div>
        )}

        {showCascade && (
          <div data-coupled-cascade-lab="v1" className="space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Alveolar Barrier Δx (Fick → PaO2)</span>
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
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Ventricular Preload EDV (CO → MAP → GFR)</span>
                  <b>{edvMl} mL</b>
                </span>
                <input type="range" min={70} max={160} step={5} value={edvMl} onChange={(e) => setEdvMl(Number(e.target.value))} aria-label="End-diastolic volume mL" className="h-11 w-full accent-cyan-400" />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Systemic Vascular Resistance SVR</span>
                  <b>{svrDyn} dyn·s/cm⁵</b>
                </span>
                <input type="range" min={600} max={2400} step={40} value={svrDyn} onChange={(e) => setSvrDyn(Number(e.target.value))} aria-label="Systemic vascular resistance" className="h-11 w-full accent-emerald-400" />
              </label>
            </div>
            {coupledOut.ok && (
              <div className="space-y-1 rounded-lg border border-white/15 bg-black/50 p-2.5 font-mono text-[10.5px]">
                <div style={{ color: '#67e8f9' }}>
                  <b>Resp → Blood:</b> PAO2={coupledOut.respiratory.alveolarPO2MmHg} → PaO2={coupledOut.respiratory.capillaryPaO2MmHg} mmHg (A–a {coupledOut.respiratory.aaGradientMmHg}) · SaO2={coupledOut.respiratory.hemoglobinSaO2Pct}% · CaO2={coupledOut.respiratory.arterialCaO2MlPerDl} mL/dL (Bohr P50={coupledOut.respiratory.bohrEffectiveP50MmHg})
                </div>
                <div style={{ color: '#6ee7b7' }}>
                  <b>Cardio → O2 Delivery:</b> CO={coupledOut.cardiovascular.cardiacOutputLPerMin} L/min · MAP={coupledOut.cardiovascular.meanArterialPressureMmHg} mmHg · DO2={coupledOut.cardiovascular.oxygenDeliveryDo2MlPerMin} mL/min · O2ER={coupledOut.cardiovascular.oxygenExtractionRatioPct}%
                </div>
                <div style={{ color: '#fcd34d' }}>
                  <b>MAP → Renal → Metabolic:</b> {AUTOREG_LABELS[coupledOut.renal.autoregulationZone]} · Pgc={coupledOut.renal.coupledPGcMmHg} mmHg · Coupled GFR={coupledOut.renal.coupledGfrMlPerMin} mL/min · Filtered glucose={coupledOut.metabolic.filteredGlucoseLoadMgPerMin} mg/min
                </div>
                <div className="text-[10px]" style={{ color: '#cbd5e1' }}>
                  {coupledOut.provenance.source} · {coupledOut.provenance.uncertaintyNote}
                </div>
              </div>
            )}
          </div>
        )}

        {pathway.solverDomain === 'gi_ppi' && (
          <div className="space-y-1">
            <label className="block space-y-1">
              <span className="flex justify-between font-mono text-[10.5px]">
                <span>Irreversible Covalent H⁺/K⁺-ATPase Inactivation (PPI MOA)</span>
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

        {pathway.solverDomain === 'immuno_binding' && (
          <div data-immuno-binding-lab="v1" className="space-y-2">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Neutralizing Antibody [Ab] (Kd_wt = 2.0 nM)</span>
                  <b>{antibodyNm} nM</b>
                </span>
                <input type="range" min={0} max={50} step={1} value={antibodyNm} onChange={(e) => setAntibodyNm(Number(e.target.value))} aria-label="Neutralizing antibody concentration nM" className="h-11 w-full accent-cyan-400" />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Escape Variant Kd Fold-Shift</span>
                  <b>{variantFoldShift}×</b>
                </span>
                <input type="range" min={1} max={25} step={1} value={variantFoldShift} onChange={(e) => setVariantFoldShift(Number(e.target.value))} aria-label="Variant Kd fold shift" className="h-11 w-full accent-emerald-400" />
              </label>
            </div>
            {immunoOut.ok && (
              <div className="space-y-1 rounded-lg border border-white/15 bg-black/50 p-2 font-mono text-[10.5px]">
                <div style={{ color: '#6ee7b7' }}>
                  WT Occupancy θ={immunoOut.wildTypeOccupancyPct}% · Variant Kd={immunoOut.variantKdNm} nM → θ_var={immunoOut.variantOccupancyPct}% (Δ={immunoOut.occupancyDropPctPoints} pp) · ΔG°={immunoOut.standardDeltaGKjPerMol} kJ/mol (ΔΔG°=+{immunoOut.variantDeltaDeltaGKjPerMol} kJ/mol)
                </div>
                <div className="text-[10px]" style={{ color: '#cbd5e1' }}>{immunoOut.provenance.source} · {immunoOut.provenance.uncertaintyNote}</div>
              </div>
            )}
          </div>
        )}

        {pathway.solverDomain === 'endo_metabolic' && (
          <div data-endo-metabolic-lab="v1" className="space-y-2">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Fasting Glucose</span>
                  <b>{fastingGlucose} mg/dL</b>
                </span>
                <input type="range" min={55} max={420} step={5} value={fastingGlucose} onChange={(e) => setFastingGlucose(Number(e.target.value))} aria-label="Fasting plasma glucose mg/dL" className="h-11 w-full accent-cyan-400" />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>Fasting Insulin</span>
                  <b>{fastingInsulin} µU/mL</b>
                </span>
                <input type="range" min={2} max={40} step={1} value={fastingInsulin} onChange={(e) => setFastingInsulin(Number(e.target.value))} aria-label="Fasting insulin uU/mL" className="h-11 w-full accent-emerald-400" />
              </label>
              <label className="block space-y-1">
                <span className="flex justify-between font-mono text-[10.5px]">
                  <span>SGLT2 Blockade</span>
                  <b>{sglt2BlockPct}%</b>
                </span>
                <input type="range" min={0} max={90} step={5} value={sglt2BlockPct} onChange={(e) => setSglt2BlockPct(Number(e.target.value))} aria-label="SGLT2 inhibition percent" className="h-11 w-full accent-amber-400" />
              </label>
            </div>
            {endoOut.ok && (
              <div className="space-y-1 rounded-lg border border-white/15 bg-black/50 p-2 font-mono text-[10.5px]">
                <div style={{ color: '#67e8f9' }}>
                  Glucose={endoOut.fastingGlucoseMmolPerL} mmol/L · HOMA-IR={endoOut.homaIr} · HOMA-%B={endoOut.homaBetaPct !== null ? `${endoOut.homaBetaPct}%` : 'withheld (<=63 mg/dL)'}
                </div>
                <div style={{ color: '#6ee7b7' }}>
                  Renal Filtered={endoOut.filteredGlucoseLoadMgPerMin} mg/min · Effective TmG={endoOut.effectiveTmGMgPerMin} mg/min (threshold {endoOut.impliedRenalThresholdMgPerDl ?? '—'} mg/dL) · Glycosuria={endoOut.glycosuriaMgPerMin} mg/min
                </div>
                {endoOut.homaBetaNote && <div className="text-[10px]" style={{ color: '#fcd34d' }}>{endoOut.homaBetaNote}</div>}
                <div className="text-[10px]" style={{ color: '#cbd5e1' }}>{endoOut.provenance.source} · {endoOut.provenance.uncertaintyNote}</div>
              </div>
            )}
          </div>
        )}
      </div>

      <CoupledPhysiologyScenarioLab onBukaOrgan={onBukaOrgan} />
      <NeuroAndPulmonaryScienceLab onBukaOrgan={onBukaOrgan} />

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
