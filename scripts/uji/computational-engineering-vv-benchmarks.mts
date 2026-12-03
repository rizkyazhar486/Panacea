import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  computeBrierScore,
  computeChainMaturity,
  computeDiceSimilarity,
  computeMae,
  computeMassBalanceError,
  computeRelativeError,
  computeRequirementCoveragePct,
  computeRmse,
  evaluateCappCamCaiGate,
  simulateHodgkinHuxleyRk4,
  simulateRoboticsPidSil,
  solveLinearElasticFea1D,
  solvePlanarTwoLinkInverseDynamics,
  solveVascularStenosisCfd1D,
  validateSurfaceMeshGeometry,
} from '../../src/domains/body-exposure/computationalEngineeringSolvers.ts'

// Benchmark 1 (CAD): 10mm cube exact volume=1000 mm^3, area=600 mm^2, watertight=true
{
  const s = 10
  const vertices = [
    [0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0],
    [0, 0, s], [s, 0, s], [s, s, s], [0, s, s],
  ] as const
  const faces = [
    [0, 2, 1], [0, 3, 2], // bottom (-z)
    [4, 5, 6], [4, 6, 7], // top (+z)
    [0, 1, 5], [0, 5, 4], // front (-y)
    [2, 3, 7], [2, 7, 6], // back (+y)
    [1, 2, 6], [1, 6, 5], // right (+x)
    [3, 0, 4], [3, 4, 7], // left (-x)
  ] as const
  const res = validateSurfaceMeshGeometry({
    assetId: 'ref-cube-10mm',
    unit: 'mm',
    geometryProvenance: 'generic_anatomical',
    vertices,
    faces,
  })
  assert.equal(res.convergenceStatus, 'converged')
  assert.ok(res.data)
  assert.equal(res.data.watertight, true)
  assert.equal(res.data.patientSpecificInternalClaimAllowed, false)
  assert.ok((computeRelativeError(res.data.signedVolume, 1000) ?? 1) < 1e-12)
  assert.ok((computeRelativeError(res.data.surfaceArea, 600) ?? 1) < 1e-12)

  // Open mesh (missing 1 face) MUST report watertight=false
  const openRes = validateSurfaceMeshGeometry({
    assetId: 'open-cube',
    unit: 'mm',
    geometryProvenance: 'surface_scan',
    vertices,
    faces: faces.slice(0, -1),
  })
  assert.equal(openRes.data?.watertight, false)
  assert.ok((openRes.data?.boundaryEdgesCount ?? 0) > 0)
}

// Benchmark 2 (FEA): Analytical axial bar u(L) = P*L/(E*A), sigma = P/A + tapered mesh convergence
{
  const L = 0.4, E = 18e9, A = 4e-4, P = 2000
  const exactU = (P * L) / (E * A)
  const exactSigma = P / A
  const res = solveLinearElasticFea1D({
    lengthM: L,
    youngsModulusPa: E,
    areaStartM2: A,
    areaEndM2: A,
    axialTipLoadN: P,
    elementCount: 16,
  })
  assert.equal(res.convergenceStatus, 'converged')
  assert.equal(res.clinicalAuthorizationStatus, 'NOT_AUTHORIZED_FOR_CLINICAL_USE')
  assert.ok((res.residualNorm ?? 1) < 1e-12)
  assert.ok((computeRelativeError(res.data!.tipDisplacementM, exactU) ?? 1) < 1e-12)
  assert.ok((computeRelativeError(res.data!.maxStressPa, exactSigma) ?? 1) < 1e-12)

  // Tapered bone shaft analytical solution: u(L) = (P*L / (E*(A1-A0))) * ln(A1/A0)
  const A0 = 5e-4, A1 = 2.5e-4
  const exactTaperU = ((P * L) / (E * (A1 - A0))) * Math.log(A1 / A0)
  const coarse = solveLinearElasticFea1D({ lengthM: L, youngsModulusPa: E, areaStartM2: A0, areaEndM2: A1, axialTipLoadN: P, elementCount: 8 })
  const fine = solveLinearElasticFea1D({ lengthM: L, youngsModulusPa: E, areaStartM2: A0, areaEndM2: A1, axialTipLoadN: P, elementCount: 32 })
  const errCoarse = Math.abs(coarse.data!.tipDisplacementM - exactTaperU)
  const errFine = Math.abs(fine.data!.tipDisplacementM - exactTaperU)
  assert.ok(errFine < errCoarse, `expected mesh refinement convergence (${errFine} < ${errCoarse})`)
}

// Benchmark 3 (CFD): Exact Hagen-Poiseuille Q = pi r^4 dP / (8 mu L) + mass conservation + stenosis throat acceleration
{
  const L = 0.05, r = 0.002, dP = 400, mu = 0.0035, rho = 1060
  const exactQ = (Math.PI * r ** 4 * dP) / (8 * mu * L)
  const uniform = solveVascularStenosisCfd1D({
    lengthM: L,
    inletRadiusM: r,
    stenosisDiameterReductionFrac: 0,
    pressureDropPa: dP,
    dynamicViscosityPaS: mu,
    densityKgM3: rho,
    segments: 40,
  })
  assert.equal(uniform.convergenceStatus, 'converged')
  assert.ok((computeRelativeError(uniform.data!.volumetricFlowM3S, exactQ) ?? 1) < 1e-12)
  assert.ok((uniform.data!.massConservationError) < 1e-12)

  const stenotic = solveVascularStenosisCfd1D({
    lengthM: L,
    inletRadiusM: r,
    stenosisDiameterReductionFrac: 0.5,
    pressureDropPa: dP,
    dynamicViscosityPaS: mu,
    densityKgM3: rho,
    segments: 40,
  })
  assert.ok(stenotic.data!.volumetricFlowM3S < uniform.data!.volumetricFlowM3S, 'stenosis reduces flow at fixed pressure drop')
  assert.ok(stenotic.data!.peakThroatVelocityMS > stenotic.data!.inletVelocityMS, 'continuity accelerates throat velocity')
}

// Benchmark 4 (MBD): Static horizontal 2-link gravity torque exact check
{
  const m1 = 2, m2 = 1.5, l1 = 0.35, l2 = 0.3, lc1 = 0.175, lc2 = 0.15, g = 9.81
  const res = solvePlanarTwoLinkInverseDynamics({
    m1Kg: m1, m2Kg: m2, l1M: l1, l2M: l2, lc1M: lc1, lc2M: lc2,
    i1KgM2: 0.02, i2KgM2: 0.01,
    q1Rad: 0, q2Rad: 0, qd1RadS: 0, qd2RadS: 0, qdd1RadS2: 0, qdd2RadS2: 0,
    gravityMS2: g,
  })
  const exactTau2 = m2 * g * lc2
  const exactTau1 = m1 * g * lc1 + m2 * g * (l1 + lc2)
  assert.ok((computeRelativeError(res.data!.distalTorqueNm, exactTau2) ?? 1) < 1e-12)
  assert.ok((computeRelativeError(res.data!.proximalTorqueNm, exactTau1) ?? 1) < 1e-12)
}

// Benchmark 5 (Neural Hodgkin-Huxley RK4): Resting vs suprathreshold action potential
{
  const rest = simulateHodgkinHuxleyRk4({ externalCurrentUaCm2: 0, durationMs: 20, dtMs: 0.02 })
  assert.equal(rest.convergenceStatus, 'converged')
  assert.equal(rest.data!.spikeCount, 0)
  assert.ok(Math.abs(rest.data!.finalVoltageMv - (-65)) < 1.5)

  const firing = simulateHodgkinHuxleyRk4({ externalCurrentUaCm2: 12, durationMs: 30, dtMs: 0.02 })
  assert.equal(firing.convergenceStatus, 'converged')
  assert.ok(firing.data!.spikeCount >= 1, 'suprathreshold current must evoke action potential(s)')
  assert.ok(firing.data!.peakVoltageMv > 20, 'action potential must overshoot > +20 mV')
}

// Benchmark 6 (Robotics PID SIL & Mandatory Fail-Safe Watchdog)
{
  const nominal = simulateRoboticsPidSil({
    targetAngleRad: 0.6, maxJointAngleRad: 1.5, maxTorqueNm: 15,
    kp: 24, ki: 6, kd: 4, inertiaKgM2: 0.25, dampingNmS: 0.4, dtSec: 0.005, steps: 600,
  })
  assert.equal(nominal.data!.safetyState, 'NOMINAL_TRACKING')
  assert.equal(nominal.data!.hardwareActuationPermitted, false)
  assert.ok(Math.abs(nominal.data!.steadyStateErrorRad) < 0.02)

  const commLoss = simulateRoboticsPidSil({
    targetAngleRad: 0.6, maxJointAngleRad: 1.5, maxTorqueNm: 15,
    kp: 24, ki: 6, kd: 4, inertiaKgM2: 0.25, dampingNmS: 0.4, dtSec: 0.005, steps: 200,
    commLostAtStep: 50,
  })
  assert.equal(commLoss.data!.safetyState, 'FAIL_SAFE_ZERO_TORQUE')
  assert.equal(commLoss.data!.tripReason, 'watchdog_communication_timeout')
}

// Benchmark 7 (CAPP / CAM / CAI Gate): Blocks missing inspection & clinical implants
{
  const noInspect = evaluateCappCamCaiGate({
    artifactRevisionId: 'rev-1',
    artifactCategory: 'anatomical_teaching_model',
    materialSpec: 'PLA-Reference',
    minWallThicknessMm: 2.0,
    requiredMinWallMm: 1.2,
    dimensionalToleranceMm: 0.25,
    inspectionDeviationsMm: null,
  })
  assert.equal(noInspect.acceptedForResearchUse, false)

  const implantBlocked = evaluateCappCamCaiGate({
    artifactRevisionId: 'rev-implant',
    artifactCategory: 'patient_implant_attempt',
    materialSpec: 'Ti-6Al-4V',
    minWallThicknessMm: 3.0,
    requiredMinWallMm: 1.5,
    dimensionalToleranceMm: 0.2,
    inspectionDeviationsMm: [0.02, -0.01, 0.03],
  })
  assert.equal(implantBlocked.acceptedForResearchUse, false)
  assert.equal(implantBlocked.clinicalImplantReleaseAllowed, false)

  const teachingOk = evaluateCappCamCaiGate({
    artifactRevisionId: 'rev-teach-ok',
    artifactCategory: 'anatomical_teaching_model',
    materialSpec: 'PLA-Teaching-Grade',
    minWallThicknessMm: 2.0,
    requiredMinWallMm: 1.2,
    dimensionalToleranceMm: 0.25,
    inspectionDeviationsMm: [0.05, -0.08, 0.04],
  })
  assert.equal(teachingOk.acceptedForResearchUse, true)
  assert.equal(teachingOk.clinicalImplantReleaseAllowed, false)
}

// Benchmark 8 (Formal V&V metrics + Machine-Readable 26-Category Capability Inventory)
{
  assert.ok(Math.abs((computeRmse([1, 2, 3], [1, 2, 3]) ?? 1)) < 1e-12)
  assert.ok(Math.abs((computeMae([2, 4], [1, 2]) ?? 0) - 1.5) < 1e-12)
  assert.equal(computeRelativeError(1, 0), null)
  assert.equal(computeDiceSimilarity(new Set(['a', 'b']), new Set(['b', 'c'])), 0.5)
  assert.equal(computeDiceSimilarity(new Set(), new Set()), 1)
  assert.ok(Math.abs((computeMassBalanceError(10, 8, 2, 10) ?? 1)) < 1e-12)
  assert.ok(Math.abs((computeBrierScore([0.9, 0.1], [1, 0]) ?? 1) - 0.01) < 1e-12)
  assert.equal(computeChainMaturity(['M4', 'M2', 'M3']), 'M2')
  assert.equal(computeRequirementCoveragePct(20, 25), 80)

  const inv = JSON.parse(readFileSync('governance/SCIENTIFIC_CAPABILITY_INVENTORY.json', 'utf8'))
  assert.equal(inv.capabilities.length, 26)
  for (const cap of inv.capabilities) {
    assert.ok(!['M5', 'M6'].includes(cap.maturity), `capability ${cap.id} must not falsely claim M5/M6 without clinical validation`)
  }
}


// Benchmark 9 (Wave 2 Reality Digital Twin UI Integration & DEFERRED_EXTERNAL_AGREEMENT Policy)
{
  const panelSrc = readFileSync('src/components/scan/ComputationalSolversLabPanel.tsx', 'utf8')
  assert.ok(panelSrc.includes('simulatePharmacokineticsRk4'), 'Digital Twin workbench must wire RK4 PK-PD solver')
  assert.ok(panelSrc.includes('simulateCoupledPhysiologyStateSpace'), 'Digital Twin workbench must wire coupled physiology ODE solver')
  assert.ok(panelSrc.includes('createCappProcessPlan') && panelSrc.includes('generateCamResearchArtifacts') && panelSrc.includes('runCaiInspectionGate'), 'Digital Twin workbench must wire CAPP/CAM/CAI pipeline')
  assert.doesNotMatch(panelSrc, /bg-\[#00a857\]/, 'Digital Twin workbench must preserve WCAG AA contrast')
  const invRaw = readFileSync('governance/SCIENTIFIC_CAPABILITY_INVENTORY.json', 'utf8')
  assert.ok(invRaw.includes('DEFERRED_EXTERNAL_AGREEMENT'), 'Capability inventory must record DEFERRED_EXTERNAL_AGREEMENT status')
}

console.log('computational-engineering-vv-benchmarks: PASS (CAD/FEA/CFD/MBD/HH-RK4/Robotics-SIL/CAPP-CAM-CAI/V&V-Metrics & 26-category M0-M6 inventory verified).')
