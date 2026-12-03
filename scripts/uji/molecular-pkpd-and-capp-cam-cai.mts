import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  solveMichaelisMenten,
  solveReceptorOccupancy,
  simulatePharmacokineticsRk4,
  simulateCoupledPhysiologyStateSpace,
} from '../../src/domains/body-exposure/molecularPharmacologySolvers.ts'
import {
  createCappProcessPlan,
  generateCamResearchArtifacts,
  runCaiInspectionGate,
} from '../../src/domains/body-exposure/cappCamCaiEngine.ts'

// ── 1. Michaelis-Menten Kinetics ─────────────────────────────────────────────
{
  const halfSat = solveMichaelisMenten({ substrateConcentrationUm: 25, vmaxUmPerMin: 100, kmUm: 25 })
  assert.equal(halfSat.status, 'COMPUTED')
  if (halfSat.status === 'COMPUTED') {
    assert.equal(halfSat.clinicallyReviewed, false)
    assert.equal(halfSat.truthClass, 'mechanistic_model_estimate')
    assert.ok(Math.abs(halfSat.velocityUmPerMin - 50) < 1e-9)
  }
  const inhibited = solveMichaelisMenten({
    substrateConcentrationUm: 25, vmaxUmPerMin: 100, kmUm: 25, competitiveInhibitorUm: 10, kiUm: 10,
  })
  assert.equal(inhibited.status, 'COMPUTED')
  if (inhibited.status === 'COMPUTED') {
    assert.ok(Math.abs(inhibited.apparentKmUm - 50) < 1e-9)
    assert.ok(inhibited.velocityUmPerMin < 50)
  }
  const abstained = solveMichaelisMenten({ substrateConcentrationUm: -1, vmaxUmPerMin: 100, kmUm: 25 })
  assert.equal(abstained.status, 'ABSTAINED')
}

// ── 2. Hill-Langmuir Receptor Occupancy ──────────────────────────────────────
{
  const ec50 = solveReceptorOccupancy({ ligandConcentrationNm: 15, kdNm: 15, hillCoefficient: 1, emaxPercent: 80, baselinePercent: 5 })
  assert.equal(ec50.status, 'COMPUTED')
  if (ec50.status === 'COMPUTED') {
    assert.ok(Math.abs(ec50.occupancyFraction - 0.5) < 1e-9)
    assert.ok(Math.abs(ec50.effectPercent - 45) < 1e-9)
  }
  const steep = solveReceptorOccupancy({ ligandConcentrationNm: 30, kdNm: 15, hillCoefficient: 2, emaxPercent: 80 })
  assert.equal(steep.status, 'COMPUTED')
  if (steep.status === 'COMPUTED') {
    assert.ok(Math.abs(steep.occupancyFraction - 0.8) < 1e-9)
  }
  assert.equal(solveReceptorOccupancy({ ligandConcentrationNm: 10, kdNm: 0, hillCoefficient: 1, emaxPercent: 100 }).status, 'ABSTAINED')
}

// ── 3. Pharmacokinetics RK4 V&V40 Analytical Benchmarks & O(dt^4) Convergence ─
{
  const ivCoarse = simulatePharmacokineticsRk4({
    mode: 'one_compartment_iv_bolus', doseMg: 500, clearanceLPerH: 5, volumeL: 25, horizonHours: 12, stepHours: 1.0,
  })
  const ivHalf = simulatePharmacokineticsRk4({
    mode: 'one_compartment_iv_bolus', doseMg: 500, clearanceLPerH: 5, volumeL: 25, horizonHours: 12, stepHours: 0.5,
  })
  const ivFine = simulatePharmacokineticsRk4({
    mode: 'one_compartment_iv_bolus', doseMg: 500, clearanceLPerH: 5, volumeL: 25, horizonHours: 12, stepHours: 0.25,
  })
  assert.equal(ivCoarse.status, 'COMPUTED')
  assert.equal(ivHalf.status, 'COMPUTED')
  assert.equal(ivFine.status, 'COMPUTED')
  if (ivCoarse.status === 'COMPUTED' && ivHalf.status === 'COMPUTED' && ivFine.status === 'COMPUTED') {
    const err1 = ivCoarse.maxAnalyticalAbsError ?? 0
    const err2 = ivHalf.maxAnalyticalAbsError ?? 0
    const err3 = ivFine.maxAnalyticalAbsError ?? 0
    assert.ok(err1 / err2 > 12, `Expected ~16x RK4 O(dt^4) error drop, got ${(err1 / err2).toFixed(2)}`)
    assert.ok(err2 / err3 > 12, `Expected ~16x RK4 O(dt^4) error drop, got ${(err2 / err3).toFixed(2)}`)
    assert.ok(err3 < 1e-6, `Expected fine RK4 IV error < 1e-6, got ${err3}`)
    assert.ok(ivFine.maxMassBalanceRelError < 1e-12)
  }

  // Oral Bateman benchmark including exact ka === ke singular limit
  const oral = simulatePharmacokineticsRk4({
    mode: 'one_compartment_oral', doseMg: 400, bioavailabilityF: 0.85, absorptionRateKaPerH: 1.2, clearanceLPerH: 6, volumeL: 30, horizonHours: 12, stepHours: 0.05,
  })
  assert.equal(oral.status, 'COMPUTED')
  if (oral.status === 'COMPUTED') {
    assert.ok((oral.maxAnalyticalAbsError ?? 1) < 1e-5)
    assert.ok(oral.maxMassBalanceRelError < 1e-12)
    assert.ok(oral.tMaxHours > 0 && oral.cMaxMgPerL > 0)
  }
  const oralLimit = simulatePharmacokineticsRk4({
    mode: 'one_compartment_oral', doseMg: 200, bioavailabilityF: 1.0, absorptionRateKaPerH: 0.5, clearanceLPerH: 10, volumeL: 20, horizonHours: 8, stepHours: 0.05,
  })
  assert.equal(oralLimit.status, 'COMPUTED')
  if (oralLimit.status === 'COMPUTED') {
    assert.ok((oralLimit.maxAnalyticalAbsError ?? 1) < 1e-5)
  }

  // Two-compartment IV distribution + mass conservation
  const twoComp = simulatePharmacokineticsRk4({
    mode: 'two_compartment_iv', doseMg: 600, clearanceLPerH: 4, volumeCentralL: 20, intercompartmentClearanceQ: 8, volumePeripheralL: 40, horizonHours: 24, stepHours: 0.05,
  })
  assert.equal(twoComp.status, 'COMPUTED')
  if (twoComp.status === 'COMPUTED') {
    assert.ok(twoComp.maxMassBalanceRelError < 1e-10)
    assert.ok(Math.abs(twoComp.samples[0].concentrationMgPerL - 30) < 1e-9)
  }

  assert.equal(simulatePharmacokineticsRk4({
    mode: 'one_compartment_oral', doseMg: 100, bioavailabilityF: 1.2, absorptionRateKaPerH: 1, clearanceLPerH: 5, volumeL: 20, horizonHours: 8, stepHours: 0.1,
  }).status, 'ABSTAINED')
}

// ── 4. Coupled Physiology State-Space (Poiseuille + DO2 + Bergman) ───────────
{
  const steady = simulateCoupledPhysiologyStateSpace({
    heartRateBpm: 70, strokeVolumeMl: 70, cvpMmHg: 4, baselineSvrMmHgMinPerL: 18,
    baselineRadiusMm: 2.0, actualRadiusMm: 1.0, // 50% radius -> 16x resistance
    hemoglobinGPerDl: 14, saO2Fraction: 0.98, paO2MmHg: 95, svO2Fraction: 0.72,
    basalGlucoseMgDl: 92, glucoseLoadMgDl: 0, horizonMin: 60, stepMin: 1,
  })
  assert.equal(steady.status, 'COMPUTED')
  if (steady.status === 'COMPUTED') {
    assert.equal(steady.oxygenContentConventionId, 'panacea-clinical-effective-v1')
    assert.ok(Math.abs(steady.poiseuilleResistanceMultiplier - 16) < 1e-9)
    assert.ok(Math.abs(steady.cardiacOutputLPerMin - 4.9) < 1e-9)
    assert.ok(steady.oxygenDeliveryDo2MlPerMin > 800 && steady.oxygenDeliveryDo2MlPerMin < 1100)
    assert.ok(Math.abs(steady.finalGlucoseMgDl - 92) < 1e-6, 'basal steady-state fixed point preserved')
  }

  const ogtt = simulateCoupledPhysiologyStateSpace({
    heartRateBpm: 75, strokeVolumeMl: 72, cvpMmHg: 4, baselineSvrMmHgMinPerL: 16,
    baselineRadiusMm: 2.0, actualRadiusMm: 2.0,
    hemoglobinGPerDl: 14, saO2Fraction: 0.98, paO2MmHg: 95, svO2Fraction: 0.72,
    basalGlucoseMgDl: 90, glucoseLoadMgDl: 75, insulinBolusUUmL: 35, horizonMin: 120, stepMin: 1,
  })
  assert.equal(ogtt.status, 'COMPUTED')
  if (ogtt.status === 'COMPUTED') {
    assert.ok(ogtt.peakGlucoseMgDl > 90)
    assert.ok(ogtt.finalGlucoseMgDl < ogtt.peakGlucoseMgDl)
  }

  assert.equal(simulateCoupledPhysiologyStateSpace({
    heartRateBpm: 10, strokeVolumeMl: 70, cvpMmHg: 4, baselineSvrMmHgMinPerL: 16,
    baselineRadiusMm: 2, actualRadiusMm: 2, hemoglobinGPerDl: 14, saO2Fraction: 0.98, paO2MmHg: 95, svO2Fraction: 0.72,
  }).status, 'ABSTAINED')
}

// ── 5. Golden Path D: CAPP Regulatory Gate -> CAM Manifold STL/Slice -> CAI NCR ─
{
  const implantBlocked = createCappProcessPlan({
    partId: 'Ti64-CAGE-01', intendedUse: 'clinical_implant', process: 'cnc_acetal', material: 'pom_acetal', nominalToleranceMm: 0.05,
  })
  assert.equal(implantBlocked.status, 'BLOCKED_REGULATORY_GATE')

  const phantomApproved = createCappProcessPlan({
    partId: 'PHANTOM-AORTA-01', intendedUse: 'surgical_planning_phantom', process: 'sla_resin', material: 'clear_photopolymer_resin', nominalToleranceMm: 0.2,
  })
  assert.equal(phantomApproved.status, 'APPROVED_FOR_RESEARCH_MANUFACTURING')

  const prism = generateCamResearchArtifacts({
    solidName: 'cal_block',
    geometry: { kind: 'calibrated_prism_block', widthMm: 20, depthMm: 15, heightMm: 10 },
    layerThicknessMm: 2.0,
  })
  assert.equal(prism.status, 'COMPUTED')
  if (prism.status === 'COMPUTED') {
    assert.equal(prism.isManifold, true)
    assert.equal(prism.boundaryEdgeCount, 0)
    assert.ok(Math.abs(prism.signedVolumeMm3 - 3000) < 1e-6)
    assert.equal(prism.slices.length, 5)
    for (const s of prism.slices) {
      assert.equal(s.segments.length, 8)
      const perim = s.segments.reduce((acc, seg) => acc + Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1), 0)
      assert.ok(Math.abs(perim - 70) < 1e-6, `Expected prism slice perimeter 70mm, got ${perim}`)
    }
    assert.ok(prism.asciiStl.startsWith('solid cal_block\n') && prism.asciiStl.endsWith('\nendsolid cal_block'))
  }

  const flangePhantom = generateCamResearchArtifacts({
    solidName: 'flange_phantom',
    geometry: { kind: 'stepped_phantom_cylinder', outerRadiusMm: 10, stepRadiusMm: 16, lowerHeightMm: 6, upperHeightMm: 6, radialSegments: 48 },
    layerThicknessMm: 1.5,
    overhangAngleDeg: 45,
  })
  assert.equal(flangePhantom.status, 'COMPUTED')
  if (flangePhantom.status === 'COMPUTED') {
    assert.equal(flangePhantom.isManifold, true)
    assert.equal(flangePhantom.boundaryEdgeCount, 0)
    const analyticVol = Math.PI * (10 * 10 * 6 + 16 * 16 * 6)
    assert.ok(Math.abs(flangePhantom.signedVolumeMm3 - analyticVol) / analyticVol < 0.01)
    assert.ok(flangePhantom.overhangAreaRatio > 0, 'outward flange must register overhang area')
  }

  const nominal = [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 0, y: 10, z: 0 }, { x: 10, y: 10, z: 10 }]
  const passCai = runCaiInspectionGate({
    inspectionId: 'INSP-01', partId: 'PHANTOM-AORTA-01', toleranceMm: 0.2,
    nominalPoints: nominal,
    measuredPoints: nominal.map((p) => ({ x: p.x + 0.05, y: p.y, z: p.z })),
    referenceMaskVoxels: ['v1', 'v2', 'v3', 'v4'],
    measuredMaskVoxels: ['v1', 'v2', 'v3', 'v4'],
  })
  assert.equal(passCai.status, 'PASSED')
  if (passCai.status === 'PASSED') {
    assert.equal(passCai.ncr, null)
    assert.equal(passCai.diceSimilarityCoefficient, 1)
  }

  const failCai = runCaiInspectionGate({
    inspectionId: 'INSP-02', partId: 'PHANTOM-AORTA-01', toleranceMm: 0.2,
    nominalPoints: nominal,
    measuredPoints: nominal.map((p, i) => ({ x: p.x + (i === 0 ? 0.9 : 0.02), y: p.y, z: p.z })),
    referenceMaskVoxels: ['v1', 'v2', 'v3', 'v4'],
    measuredMaskVoxels: ['v1', 'v2', 'v9'],
  })
  assert.equal(failCai.status, 'REJECTED_NCR_OPENED')
  if (failCai.status === 'REJECTED_NCR_OPENED') {
    assert.equal(failCai.ncr?.quarantined, true)
    assert.equal(failCai.ncr?.capaRequired, true)
    assert.ok(failCai.ncr.exceededMetrics.length >= 2)
  }
}

// Independent reference: distances [0, 3, 4] mm and two shared voxels among sets of sizes 4 and 3.
{
  const spec = {
    inspectionId: 'INDEPENDENT-CAI', partId: 'REFERENCE', toleranceMm: 4,
    nominalPoints: [{ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, { x: 0, y: 5, z: 0 }],
    measuredPoints: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }],
    referenceMaskVoxels: ['a', 'b', 'c', 'd'],
    measuredMaskVoxels: ['a', 'b', 'e'],
  }
  const result = runCaiInspectionGate(spec)
  assert.equal(result.status, 'REJECTED_NCR_OPENED')
  assert.ok(Math.abs(result.rmseMm - 2.886751345948129) < 1e-12)
  assert.ok(Math.abs(result.maeMm - 2.3333333333333335) < 1e-12)
  assert.equal(result.maxDeviationMm, 4)
  assert.equal(result.withinToleranceRatio, 1)
  assert.equal(result.diceSimilarityCoefficient, 0.5714285714285714)
  assert.ok(result.ncr?.exceededMetrics.some(metric => metric.startsWith('dice_below_threshold')))

  for (const thresholds of [
    { maxAllowedRmseMm: Number.NaN }, { maxAllowedRmseMm: Infinity }, { maxAllowedRmseMm: -1 },
    { minDiceRequired: Number.NaN }, { minDiceRequired: -0.01 }, { minDiceRequired: 1.01 },
  ]) {
    assert.equal(runCaiInspectionGate({ ...spec, ...thresholds }).status, 'ABSTAINED')
  }

  const pointOnly = { ...spec, referenceMaskVoxels: undefined, measuredMaskVoxels: undefined }
  assert.equal(runCaiInspectionGate({ ...pointOnly, minDiceRequired: 0.8 }).status, 'ABSTAINED')
  const noMasks = runCaiInspectionGate(pointOnly)
  assert.equal(noMasks.status, 'PASSED')
  assert.equal(noMasks.diceSimilarityCoefficient, null)
  assert.equal(runCaiInspectionGate({
    ...spec,
    nominalPoints: [{ x: 0, y: 0, z: 0 }],
    measuredPoints: [{ x: 1e200, y: 0, z: 0 }],
  }).status, 'ABSTAINED')
}

// ── 6. Pure Domain Boundary Hygiene ──────────────────────────────────────────
for (const path of [
  'src/domains/body-exposure/molecularPharmacologySolvers.ts',
  'src/domains/body-exposure/cappCamCaiEngine.ts',
]) {
  const src = readFileSync(path, 'utf8')
  for (const forbidden of ['src/components', 'src/pages', 'window.', 'document.', 'localStorage', 'Math.random', 'Date.now']) {
    assert.equal(src.includes(forbidden), false, `${path} must stay pure (found ${forbidden})`)
  }
}

console.log('molecular-pkpd-and-capp-cam-cai.mts: ALL PK/PD RK4, Coupled Physiology & Golden Path D CAPP/CAM/CAI checks PASSED')
