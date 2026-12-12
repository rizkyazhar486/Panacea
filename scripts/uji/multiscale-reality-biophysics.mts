// Universal Multiscale Reality Foundation — Analytical Physics, Biochemistry & Coverage Proof (Sections III, VI, XVI)
import assert from 'node:assert/strict'
import {
  computeAlveolarGasAndFickDiffusion,
  computeCardiacHemodynamicsAndPciFlow,
  computeEnzymeInhibitionKinetics,
  computeGibbsFreeEnergyKjPerMol,
  computeGoldmanHodgkinKatzMv,
  computeNernstPotentialMv,
  computeRenalGlomerularAndClearance,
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

// 7. Universal Multiscale Pathway Integrity & Section XVI Explicit Denominator Ledger
assert.equal(UNIVERSAL_MULTISCALE_PATHWAYS.length, 6)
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
assert.equal(ledger.universalVerticalsImplemented, 6)
assert.equal(ledger.verifiedComputationalSolvers, 7)
assert.equal(ledger.provenanceCoveragePct, 100)
assert.equal(ledger.clinicalValidationStatus, 'C6_DEFERRED_NOT_CLINICALLY_VALIDATED')
assert.ok(ledger.unmeasuredDenominators.length >= 3)

console.log('multiscale-reality-biophysics: 7 analytical solvers, 6x12 multiscale verticals & explicit Section XVI denominator ledger PASSED')
