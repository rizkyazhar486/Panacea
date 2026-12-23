// Universal Multiscale Reality Foundation — Analytical Physics, Biochemistry & Coverage Proof (Sections III, VI, XVI)
import assert from 'node:assert/strict'
import {
  computeAlveolarGasAndFickDiffusion,
  computeCardiacHemodynamicsAndPciFlow,
  computeCoupledOrganCascade,
  computeEndocrineMetabolicHomeostasis,
  computeEnzymeInhibitionKinetics,
  computeGibbsFreeEnergyKjPerMol,
  computeGoldmanHodgkinKatzMv,
  computeNernstPotentialMv,
  computeReceptorLigandBinding,
  computeRenalGlomerularAndClearance,
  VERIFIED_COMPUTATIONAL_SOLVER_COUNT,
} from '../../src/domains/body-exposure/multiscale/biophysicsBiochemistrySolvers.ts'
import {
  computeMultiscaleCoverageLedger,
  SCIENTIFIC_SCALE_LEVELS,
  UNIVERSAL_MULTISCALE_PATHWAYS,
} from '../../src/domains/body-exposure/multiscale/universalMultiscaleVerticals.ts'
import { ORGAN_FOCUS } from '../../src/lib/organFocus.ts'

const near = (a: number, b: number, tol: number, label: string) => {
  assert.ok(Math.abs(a - b) <= tol, `${label}: got ${a}, expected ${b} ± ${tol}`)
}

// 1. Nernst & Goldman–Hodgkin–Katz Electrophysiology at 37 °C (310.15 K)
const eK = computeNernstPotentialMv({ extracellularMm: 4, intracellularMm: 140, valenceZ: 1 })
assert.equal(eK.ok, true)
if (eK.ok) {
  near(eK.equilibriumPotentialMv, -95.03, 0.2, 'Nernst E_K')
  assert.equal(eK.provenance.clinicallyReviewed, false)
}
const eNa = computeNernstPotentialMv({ extracellularMm: 145, intracellularMm: 12, valenceZ: 1 })
assert.equal(eNa.ok, true)
if (eNa.ok) near(eNa.equilibriumPotentialMv, 66.62, 0.2, 'Nernst E_Na')
assert.equal(computeNernstPotentialMv({ extracellularMm: 0, intracellularMm: 140, valenceZ: 1 }).ok, false, 'zero concentration must fail closed')

const ghk = computeGoldmanHodgkinKatzMv({
  pK: 1, kOutMm: 4, kInMm: 140, pNa: 0.04, naOutMm: 145, naInMm: 12, pCl: 0.45, clOutMm: 110, clInMm: 4,
})
assert.equal(ghk.ok, true)
if (ghk.ok) assert.ok(ghk.membranePotentialMv > -95 && ghk.membranePotentialMv < -65, `physiological resting Vm expected, got ${ghk.membranePotentialMv}`)

// 2. Gibbs Free Energy (ATP hydrolysis & 10^6 parietal H+ concentration work)
const atp = computeGibbsFreeEnergyKjPerMol({ mode: 'reaction_quotient', deltaG0PrimeKjPerMol: -30.5, reactionQuotientQ: 0.001 })
assert.equal(atp.ok, true)
if (atp.ok) {
  near(atp.deltaGKjPerMol, -48.31, 0.2, 'ATP hydrolysis ΔG')
  assert.equal(atp.spontaneous, true)
}
const parietalH = computeGibbsFreeEnergyKjPerMol({ mode: 'reaction_quotient', deltaG0PrimeKjPerMol: 0, reactionQuotientQ: 1e6 })
assert.equal(parietalH.ok, true)
if (parietalH.ok) {
  near(parietalH.deltaGKjPerMol, 35.62, 0.2, 'Parietal 10^6 H+ gradient ΔG')
  assert.equal(parietalH.spontaneous, false)
}

// 3. Enzyme & Drug Target Inhibition Kinetics (Michaelis–Menten + Competitive + Noncompetitive + Irreversible Covalent PPI)
const baseMm = computeEnzymeInhibitionKinetics({ substrateUm: 10, vmaxUmPerMin: 100, kmUm: 10, mode: 'none' })
assert.equal(baseMm.ok, true)
if (baseMm.ok) near(baseMm.velocity, 50, 0.01, 'v(Km)=Vmax/2')

const comp = computeEnzymeInhibitionKinetics({ substrateUm: 10, vmaxUmPerMin: 100, kmUm: 10, mode: 'competitive', inhibitorUm: 5, kiUm: 5 })
assert.equal(comp.ok, true)
if (comp.ok) {
  near(comp.effectiveKm, 20, 0.01, 'competitive Km doubles at [I]=Ki')
  near(comp.effectiveVmax, 100, 0.01, 'competitive preserves Vmax')
}

const nonComp = computeEnzymeInhibitionKinetics({ substrateUm: 10, vmaxUmPerMin: 100, kmUm: 10, mode: 'noncompetitive', inhibitorUm: 5, kiUm: 5 })
assert.equal(nonComp.ok, true)
if (nonComp.ok) {
  near(nonComp.effectiveVmax, 50, 0.01, 'noncompetitive Vmax halves at [I]=Ki')
  near(nonComp.effectiveKm, 10, 0.01, 'noncompetitive preserves Km')
}

const ppi = computeEnzymeInhibitionKinetics({ substrateUm: 50, vmaxUmPerMin: 100, kmUm: 10, mode: 'irreversible_covalent', covalentlyInactivatedFraction01: 0.8 })
assert.equal(ppi.ok, true)
if (ppi.ok) {
  near(ppi.effectiveVmax, 20, 0.01, 'covalent 80% PPI block cuts Vmax to 20%')
  near(ppi.fractionalInhibitionPct, 80, 0.1, 'fractional inhibition 80%')
}

// 4. Cardiac Hemodynamics & Hagen–Poiseuille PCI Coronary Stenosis (4th-power law)
const pci50 = computeCardiacHemodynamicsAndPciFlow({
  heartRateBpm: 70, edvMl: 120, esvMl: 50, systolicMmHg: 120, diastolicMmHg: 80, cvpMmHg: 4, coronaryDiameterStenosis01: 0.5,
})
assert.equal(pci50.ok, true)
if (pci50.ok) {
  near(pci50.strokeVolumeMl, 70, 0.01, 'SV')
  near(pci50.cardiacOutputLPerMin, 4.9, 0.01, 'CO')
  near(pci50.ejectionFractionPct, 58.33, 0.05, 'EF')
  near(pci50.poiseuilleRelativeFlow01, 0.0625, 1e-4, '50% radius -> 1/16 laminar flow')
  near(pci50.poiseuilleResistanceMultiplier, 16, 0.05, '50% radius -> 16x resistance')
}
assert.equal(
  computeCardiacHemodynamicsAndPciFlow({ heartRateBpm: 70, edvMl: 120, esvMl: 50, systolicMmHg: 120, diastolicMmHg: 80, cvpMmHg: 4, coronaryDiameterStenosis01: 1.0 }).ok,
  false,
  '100% occlusion singularity must fail closed',
)

// 5. Alveolar Gas Equation, Fick Diffusion, Hill SaO2 & Henderson–Hasselbalch
const respNormal = computeAlveolarGasAndFickDiffusion({
  fio2Fraction: 0.21, patmMmHg: 760, paCO2MmHg: 40, paO2MmHg: 26.8, respiratoryQuotient: 0.8,
  barrierThicknessUm: 0.5, surfaceAreaM2: 70, hco3MeqPerL: 24,
})
const respFibrosis = computeAlveolarGasAndFickDiffusion({
  fio2Fraction: 0.21, patmMmHg: 760, paCO2MmHg: 40, paO2MmHg: 95, respiratoryQuotient: 0.8,
  barrierThicknessUm: 1.0, surfaceAreaM2: 70, hco3MeqPerL: 24,
})
assert.equal(respNormal.ok && respFibrosis.ok, true)
if (respNormal.ok && respFibrosis.ok) {
  near(respNormal.alveolarPO2MmHg, 99.73, 0.05, 'Alveolar Gas PAO2 at sea level')
  near(respNormal.hemoglobinSaO2Pct, 50.0, 0.05, 'Hill SaO2 at P50 = 50%')
  near(respNormal.arterialPh, 7.401, 0.01, 'Henderson–Hasselbalch normal pH 7.40')
  near(respFibrosis.fickRelativeFlux, respNormal.fickRelativeFlux / 2, 0.01, 'doubling barrier thickness halves Fick flux')
}

// 6. Renal Starling GFR, Clearance & FENa
const renal = computeRenalGlomerularAndClearance({
  kfMlPerMinPerMmHg: 12.5, pGcMmHg: 55, pBsMmHg: 15, piGcMmHg: 30, piBsMmHg: 0,
  urineConcX: 125, plasmaConcX: 1, urineFlowMlPerMin: 1,
  urineNaMeqPerL: 10, plasmaNaMeqPerL: 140, urineCrMgPerDl: 140, plasmaCrMgPerDl: 1.0,
})
assert.equal(renal.ok, true)
if (renal.ok) {
  near(renal.netFiltrationPressureMmHg, 10, 0.01, 'Starling NFP')
  near(renal.gfrMlPerMin, 125, 0.01, 'Starling GFR')
  near(renal.clearanceMlPerMin, 125, 0.01, 'Inulin-like clearance')
  // Analytic: (UNa·PCr)/(PNa·UCr)·100 = (10·1.0)/(140·140)·100 = 0.0510 %. Pre-renal pattern: < 1 %.
  near(renal.feNaPct, 0.05, 0.005, 'FENa analytic value (10·1.0)/(140·140)·100')
  assert.ok(renal.feNaPct < 1, 'pre-renal pattern: FENa < 1%')
}
// Paired case differing only in urine Na (intrinsic-renal pattern): FENa = (60·1.0)/(140·140)·100 ≈ 0.31 would still
// be < 1, so raise UNa to 400 mEq/L -> (400·1.0)/(140·140)·100 = 2.04 % (> 2 %).
const renalIntrinsic = computeRenalGlomerularAndClearance({
  kfMlPerMinPerMmHg: 12.5, pGcMmHg: 55, pBsMmHg: 15, piGcMmHg: 30, piBsMmHg: 0,
  urineConcX: 125, plasmaConcX: 1, urineFlowMlPerMin: 1,
  urineNaMeqPerL: 400, plasmaNaMeqPerL: 140, urineCrMgPerDl: 140, plasmaCrMgPerDl: 1.0,
})
assert.equal(renalIntrinsic.ok, true)
if (renalIntrinsic.ok) near(renalIntrinsic.feNaPct, 2.04, 0.01, 'FENa analytic value with UNa=400')
// Negative: non-positive urine creatinine is refused, not divided by.
const renalBad = computeRenalGlomerularAndClearance({
  kfMlPerMinPerMmHg: 12.5, pGcMmHg: 55, pBsMmHg: 15, piGcMmHg: 30, piBsMmHg: 0,
  urineConcX: 125, plasmaConcX: 1, urineFlowMlPerMin: 1,
  urineNaMeqPerL: 10, plasmaNaMeqPerL: 140, urineCrMgPerDl: 0, plasmaCrMgPerDl: 1.0,
})
assert.equal(renalBad.ok, false)

// 7. Receptor–Ligand Hill–Langmuir Binding & Immune-Escape Variant Affinity Shift
{
  const halfSat = computeReceptorLigandBinding({ ligandConcNm: 2.0, kdNm: 2.0, variantKdFoldShift: 10 })
  assert.equal(halfSat.ok, true)
  if (halfSat.ok) {
    near(halfSat.wildTypeOccupancyPct, 50.0, 0.05, '[L]=Kd must give 50% WT occupancy')
    near(halfSat.variantKdNm, 20.0, 0.01, '10x escape shift raises Kd 2 -> 20 nM')
    near(halfSat.variantOccupancyPct, 9.09, 0.05, 'variant occupancy at [L]=2, Kd=20 nM')
    assert.ok(halfSat.standardDeltaGKjPerMol < -45, 'nanomolar binding must be strongly exergonic')
    near(halfSat.variantDeltaDeltaGKjPerMol, 5.94, 0.05, '10x Kd shift at 37 C costs +5.94 kJ/mol')
    assert.equal(halfSat.provenance.clinicallyReviewed, false)
  }
  assert.equal(computeReceptorLigandBinding({ ligandConcNm: 5, kdNm: 0 }).ok, false, 'Kd=0 must fail closed')
  assert.equal(computeReceptorLigandBinding({ ligandConcNm: -1, kdNm: 2 }).ok, false, 'negative [L] must fail closed')
}

// 8. Endocrine–Metabolic Homeostasis (HOMA-IR, safe HOMA-%B guard, SGLT2 Renal Spillover)
{
  const normal = computeEndocrineMetabolicHomeostasis({ fastingGlucoseMgPerDl: 100, fastingInsulinUuPerMl: 10, gfrMlPerMin: 125 })
  assert.equal(normal.ok, true)
  if (normal.ok) {
    near(normal.homaIr, 2.47, 0.02, 'HOMA-IR (100*10/405)')
    near(normal.homaBetaPct ?? -1, 97.3, 0.1, 'HOMA-%B (360*10/37)')
    near(normal.filteredGlucoseLoadMgPerMin, 125, 0.1, 'filtered load at GFR=125, G=100')
    assert.equal(normal.glycosuriaMgPerMin, 0, 'no glycosuria below TmG=375')
  }
  const hypoGuard = computeEndocrineMetabolicHomeostasis({ fastingGlucoseMgPerDl: 60, fastingInsulinUuPerMl: 4, gfrMlPerMin: 125 })
  assert.equal(hypoGuard.ok, true)
  if (hypoGuard.ok) {
    assert.equal(hypoGuard.homaBetaPct, null, 'HOMA-%B must be withheld at glucose <= 63 mg/dL to avoid singularity')
    assert.ok(hypoGuard.homaBetaNote && hypoGuard.homaBetaNote.includes('63 mg/dL'))
  }
  const hyperNoDrug = computeEndocrineMetabolicHomeostasis({ fastingGlucoseMgPerDl: 360, fastingInsulinUuPerMl: 18, gfrMlPerMin: 125, sglt2InhibitionFraction01: 0 })
  const hyperSglt2 = computeEndocrineMetabolicHomeostasis({ fastingGlucoseMgPerDl: 360, fastingInsulinUuPerMl: 18, gfrMlPerMin: 125, sglt2InhibitionFraction01: 0.8 })
  assert.equal(hyperNoDrug.ok && hyperSglt2.ok, true)
  if (hyperNoDrug.ok && hyperSglt2.ok) {
    near(hyperNoDrug.filteredGlucoseLoadMgPerMin, 450, 0.1, 'filtered load 125*3.6=450')
    near(hyperNoDrug.glycosuriaMgPerMin, 75, 0.1, 'glycosuria 450-375=75 mg/min')
    assert.ok(hyperSglt2.effectiveTmGMgPerMin < hyperNoDrug.effectiveTmGMgPerMin, 'SGLT2 inhibition lowers effective TmG')
    assert.ok(hyperSglt2.glycosuriaMgPerMin > hyperNoDrug.glycosuriaMgPerMin, 'SGLT2 inhibition increases glycosuria')
  }
  assert.equal(computeEndocrineMetabolicHomeostasis({ fastingGlucoseMgPerDl: -10, fastingInsulinUuPerMl: 8, gfrMlPerMin: 100 }).ok, false, 'negative glucose must fail closed')
}

// 9. Coupled Cardiopulmonary–Hematologic–Renal–Metabolic Multiscale Cascade
{
  const normal = computeCoupledOrganCascade({
    fio2Fraction: 0.21, barrierThicknessUm: 0.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280,
  })
  assert.equal(normal.ok, true)
  if (normal.ok) {
    near(normal.respiratory.alveolarPO2MmHg, 99.73, 0.05, 'normal PAO2')
    assert.ok(normal.respiratory.capillaryPaO2MmHg > 94 && normal.respiratory.capillaryPaO2MmHg < 100, `normal capillary PaO2 expected 94–100, got ${normal.respiratory.capillaryPaO2MmHg}`)
    assert.ok(normal.respiratory.hemoglobinSaO2Pct > 95, 'normal SaO2 > 95%')
    assert.ok(normal.respiratory.arterialCaO2MlPerDl > 19 && normal.respiratory.arterialCaO2MlPerDl < 21, 'canonical CaO2 near 19.8 mL/dL')
    near(normal.cardiovascular.cardiacOutputLPerMin, 5.04, 0.02, 'normal CO 72*70/1000=5.04')
    near(normal.cardiovascular.meanArterialPressureMmHg, 84.64, 0.1, 'normal MAP 4 + 5.04*1280/80')
    assert.equal(normal.renal.autoregulationZone, 'autoregulatory_plateau')
    assert.ok(normal.renal.coupledGfrMlPerMin > 115 && normal.renal.coupledGfrMlPerMin < 135, `normal coupled GFR expected 115–135, got ${normal.renal.coupledGfrMlPerMin}`)
    assert.equal(normal.cardiovascular.supplyDependentHypoxiaThresholdCrossed, false)
    assert.equal(normal.provenance.clinicallyReviewed, false)
  }

  // Reachable slider combinations. A failed cascade must withhold every dependent result.
  const settings = {
    fio2Fraction: 0.21, barrierThicknessUm: 0.5, edvMl: 160, esvMl: 50, svrDynSecPerCm5: 2400,
    fastingGlucoseMgPerDl: 100, fastingInsulinUuPerMl: 20,
  }
  const unavailable = computeCoupledOrganCascade(settings)
  assert.equal(unavailable.ok, false)
  assert.equal('metabolic' in unavailable, false)
  const zero = computeCoupledOrganCascade({ ...settings, edvMl: 70 })
  assert.equal(zero.ok, true)
  if (zero.ok) {
    assert.equal(zero.renal.coupledGfrMlPerMin, 0)
    assert.equal(zero.metabolic.filteredGlucoseLoadMgPerMin, 0)
    assert.equal(zero.metabolic.impliedRenalThresholdMgPerDl, null)
  }
  const restored = computeCoupledOrganCascade({ ...settings, edvMl: 120, svrDynSecPerCm5: 1280 })
  assert.equal(restored.ok, true)
  if (restored.ok) {
    assert.equal(restored.metabolic.homaIr, 4.94)
    assert.equal(restored.metabolic.filteredGlucoseLoadMgPerMin, restored.renal.coupledGfrMlPerMin)
    assert.equal(restored.metabolic.provenance.clinicallyReviewed, false)
  }
  assert.equal(computeCoupledOrganCascade({ ...settings, edvMl: 120, svrDynSecPerCm5: 1280, fastingInsulinUuPerMl: NaN }).ok, false)

  // Pathological 1: Alveolar fibrosis/edema (barrier 0.5 -> 2.5 um) lowers PaO2, SaO2, CaO2, and DO2 monotonically
  const edema = computeCoupledOrganCascade({
    fio2Fraction: 0.21, barrierThicknessUm: 2.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280,
  })
  assert.equal(normal.ok && edema.ok, true)
  if (normal.ok && edema.ok) {
    assert.ok(edema.respiratory.capillaryPaO2MmHg < normal.respiratory.capillaryPaO2MmHg - 20, 'alveolar edema must drop capillary PaO2')
    assert.ok(edema.respiratory.hemoglobinSaO2Pct < normal.respiratory.hemoglobinSaO2Pct - 3, 'alveolar edema must drop SaO2 (not frozen)')
    assert.ok(edema.cardiovascular.oxygenDeliveryDo2MlPerMin < normal.cardiovascular.oxygenDeliveryDo2MlPerMin, 'hypoxemia must reduce systemic DO2')
  }

  // Pathological 2: Cardiogenic/hypovolemic shock (EDV 120 -> 70 mL) drops MAP < 80 -> renal hypoperfusion -> GFR drop
  const shock = computeCoupledOrganCascade({
    fio2Fraction: 0.21, barrierThicknessUm: 0.5, edvMl: 70, esvMl: 50, svrDynSecPerCm5: 1280,
  })
  assert.equal(normal.ok && shock.ok, true)
  if (normal.ok && shock.ok) {
    assert.ok(shock.cardiovascular.meanArterialPressureMmHg < 40, 'low EDV shock drops MAP sharply')
    assert.equal(shock.renal.autoregulationZone, 'hypoperfusion_below_autoregulation')
    assert.ok(shock.renal.coupledGfrMlPerMin < normal.renal.coupledGfrMlPerMin * 0.2, 'MAP below autoregulation must crash coupled GFR')
    assert.equal(shock.cardiovascular.supplyDependentHypoxiaThresholdCrossed, true, 'severe shock crosses critical DO2')
  }

  // Pathological 3: Metabolic acidosis (HCO3 24 -> 12) shifts Bohr P50 rightward and reduces SaO2
  const acidosis = computeCoupledOrganCascade({
    fio2Fraction: 0.21, barrierThicknessUm: 1.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280, hco3MeqPerL: 12,
  })
  const normPhSameBarrier = computeCoupledOrganCascade({
    fio2Fraction: 0.21, barrierThicknessUm: 1.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280, hco3MeqPerL: 24,
  })
  assert.equal(acidosis.ok && normPhSameBarrier.ok, true)
  if (acidosis.ok && normPhSameBarrier.ok) {
    assert.ok(acidosis.respiratory.bohrEffectiveP50MmHg > normPhSameBarrier.respiratory.bohrEffectiveP50MmHg + 8, 'metabolic acidosis must right-shift Bohr P50')
    assert.ok(acidosis.respiratory.hemoglobinSaO2Pct < normPhSameBarrier.respiratory.hemoglobinSaO2Pct, 'right-shifted Bohr P50 lowers SaO2 at same PaO2')
  }

  // Negative controls: invalid inputs & non-executable ELSO convention must fail closed
  assert.equal(computeCoupledOrganCascade({ fio2Fraction: 1.5, barrierThicknessUm: 0.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280 }).ok, false)
  assert.equal(computeCoupledOrganCascade({ fio2Fraction: 0.21, barrierThicknessUm: 0.5, edvMl: 50, esvMl: 50, svrDynSecPerCm5: 1280 }).ok, false)
  assert.equal(computeCoupledOrganCascade({ fio2Fraction: 0.21, barrierThicknessUm: 0.5, edvMl: 120, esvMl: 50, svrDynSecPerCm5: 1280, oxygenConventionId: 'elso-vv-2021-verbatim' }).ok, false, 'non-executable ELSO convention must fail closed')
}

// 10. Universal Multiscale Pathway Integrity & Section XVI Explicit Denominator Ledger
assert.equal(UNIVERSAL_MULTISCALE_PATHWAYS.length, 9)
assert.equal(SCIENTIFIC_SCALE_LEVELS.length, 12)
const validOrganKeys = new Set(ORGAN_FOCUS.map((o) => o.key))
for (const pathway of UNIVERSAL_MULTISCALE_PATHWAYS) {
  assert.equal(pathway.clinicallyReviewed, false)
  assert.ok(validOrganKeys.has(pathway.organFocusKey), `invalid organFocusKey ${pathway.organFocusKey}`)
  assert.equal(pathway.steps.length, 12, `${pathway.id} must span all 12 scientific levels`)
  const macro = pathway.steps.find((s) => s.level === 'L11_MACRO_ANATOMY')
  const particle = pathway.steps.find((s) => s.level === 'L01_PARTICLE')
  assert.equal(macro?.spatialRegistration, 'SPATIALLY_REGISTERED')
  assert.equal(particle?.spatialRegistration, 'CONCEPTUAL_SCALE_BRIDGE')
}

const ledger = computeMultiscaleCoverageLedger()
assert.equal(ledger.zAnatomyShippedMeshes, 2187)
assert.equal(ledger.zAnatomyBundlesCovered, 6)
assert.equal(ledger.universalVerticalsImplemented, 9)
assert.equal(ledger.verifiedComputationalSolvers, VERIFIED_COMPUTATIONAL_SOLVER_COUNT)
assert.equal(ledger.verifiedComputationalSolvers, 10)
assert.equal(ledger.provenanceCoveragePct, 100)
assert.equal(ledger.clinicalValidationStatus, 'C6_DEFERRED_NOT_CLINICALLY_VALIDATED')
assert.ok(ledger.unmeasuredDenominators.length >= 3)

console.log('multiscale-reality-biophysics: 10 analytical solvers (incl. coupled cross-system cascade), 9x12 multiscale verticals (6/7 Z-Anatomy bundles) & Section XVI denominator ledger PASSED')
