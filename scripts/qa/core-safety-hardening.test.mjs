// Safety & epistemic honesty regression tests for src/core/ hardening.
// Positive + negative + paired + boundary + XSS + CSRF + fail-closed coverage.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as publicProdOs from '../../src/core/panaceamedPublicProductionReadyOs.mjs'
import * as public100Os from '../../src/core/panaceamedUniversalPublic100ReadinessOs.mjs'

// --- panaceamedPublicProductionReadyOs.mjs ---

test('omnibox_cocok_stemi_tetap_terklasifikasi_dengan_kode_icd', () => {
  const res = publicProdOs.evaluateSmartClinicalOmniboxAndCdss({
    omniboxInput: 'Nyeri dada menjalar ke lengan kiri sejak 2 jam | resep: clopidogrel 75mg'
  })
  assert.equal(res.matchedSyndromeId, 'STEMI_ACS')
  assert.equal(res.icd10Code, 'I21.0')
  assert.equal(res.overallDrugTrafficLight, 'RED')
  assert.equal(res.clinicallyReviewed, false)
})

test('omnibox_input_kosong_atau_tidak_cocok_tidak_boleh_memalsukan_stemi', () => {
  for (const input of ['', '   ', 'Kaki keseleo ringan saat joging pagi', null, 123]) {
    const res = publicProdOs.evaluateSmartClinicalOmniboxAndCdss({
      omniboxInput: input,
      patientGenetics: { cyp2c19Phenotype: 'NORMAL_METABOLIZER', hlaB1502Positive: false, hlaB5801Positive: false }
    })
    assert.equal(res.matchedSyndromeId, 'UNCLASSIFIED', `expected UNCLASSIFIED for ${String(input)}`)
    assert.equal(res.icd10Code, null)
    assert.equal(res.icd11Code, null)
    assert.equal(res.snomedCt, null)
    assert.equal(res.truthClass, 'UNKNOWN')
    assert.equal(res.overallDrugTrafficLight, 'YELLOW')
    assert.equal(res.drugAlerts[0].alertCode, 'SYNDROME-UNCLASSIFIED-REVIEW-REQUIRED')
    assert.equal(res.soapDraft.assessment.includes('I21.0'), false)
    assert.equal(res.soapDraft.objective.includes('ST-elevasi'), false)
  }
})

test('z_anatomy_tidak_menunjuk_jantung_saat_input_tidak_terklasifikasi', () => {
  const unclassified = publicProdOs.evaluateSmartClinicalOmniboxAndCdss({ omniboxInput: 'Kaki keseleo' })
  const edu = publicProdOs.resolveOneClickZAnatomyPatientEducation({ omniboxResult: unclassified })
  assert.equal(edu.oneClickFocusReady, false)
  assert.equal(edu.zAnatomyTargetId, null)
  assert.equal(edu.ta2Code, null)
  assert.equal(edu.cameraLookAtXyz, null)
  assert.equal(edu.patientEducationCard, null)
})

test('ringkasan_vital_menolak_input_kosong_nan_dan_di_luar_rentang_dengan_unknown', () => {
  const badCases = [
    { spo2Pct: null },
    { spo2Pct: 120 },
    { sbpMmHg: Number.NaN },
    { sbpMmHg: 100, dbpMmHg: 110 },
    { hrBpm: 0 },
    { bodyTempC: 60 },
    { fastingGlucoseMgDl: -5 }
  ]
  for (const bad of badCases) {
    const res = publicProdOs.summarizeHolisticVitalAndDailyAction(bad)
    assert.equal(res.riskColor, 'UNKNOWN', `expected UNKNOWN for ${JSON.stringify(bad)}`)
    assert.equal(res.dailyHealthScore, null)
    assert.ok(res.invalidFields.length >= 1)
    assert.equal(res.clinicallyReviewed, false)
  }
})

test('ringkasan_vital_batas_denyut_jantung_ekstrem_dan_normal_berpasangan', () => {
  const normalHr = publicProdOs.summarizeHolisticVitalAndDailyAction({ hrBpm: 72 })
  const mildTachy = publicProdOs.summarizeHolisticVitalAndDailyAction({ hrBpm: 115 })
  const severeTachy = publicProdOs.summarizeHolisticVitalAndDailyAction({ hrBpm: 145 })
  const severeBrady = publicProdOs.summarizeHolisticVitalAndDailyAction({ hrBpm: 38 })
  assert.equal(normalHr.riskColor, 'GREEN')
  assert.ok(mildTachy.dailyHealthScore < normalHr.dailyHealthScore)
  assert.equal(severeTachy.riskColor, 'YELLOW')
  assert.equal(severeBrady.riskColor, 'YELLOW')
})

test('ringkasan_cetak_fhir_mengescape_html_dan_tidak_membuat_condition_palsu', () => {
  const unclassified = publicProdOs.evaluateSmartClinicalOmniboxAndCdss({
    omniboxInput: 'Kulit gatal ringan <img src=x onerror=alert(1)>'
  })
  const res = publicProdOs.buildOneClickSatusehatFhirAndPrintSummary({
    omniboxResult: unclassified,
    patientName: '<script>alert("xss")</script>Budi & Ani'
  })
  assert.equal(res.satusehatReady, false)
  assert.equal(res.fhirBundle.entry.some((e) => e.resource.resourceType === 'Condition'), false)
  assert.equal(res.printableClinicalSummaryHtml.includes('<script>'), false)
  assert.equal(res.printableClinicalSummaryHtml.includes('<img'), false)
  assert.ok(res.printableClinicalSummaryHtml.includes('&lt;script&gt;'))
  assert.ok(res.printableClinicalSummaryHtml.includes('Budi &amp; Ani'))
})

test('sanitasi_xss_dan_csrf_timing_safe_menolak_token_salah_dan_tag_tidak_tertutup', () => {
  const attack = publicProdOs.sanitizeInputMaskPiiAndVerifyConsent({
    rawUserInput: 'Sakit kepala <script src="evil.js">alert(1)',
    csrfTokenProvided: 'csrf_hmac_valid_2027',
    csrfTokenExpected: 'csrf_hmac_valid_2026',
    informedConsentAccepted: true
  })
  assert.equal(attack.xssDetectedAndNeutralized, true)
  assert.equal(attack.sanitizedInput.includes('script'), false)
  assert.equal(attack.csrfVerified, false)
  assert.equal(attack.authorizedToProceed, false)

  const ok = publicProdOs.sanitizeInputMaskPiiAndVerifyConsent({
    rawUserInput: 'Sakit kepala ringan',
    csrfTokenProvided: 'csrf_hmac_valid_2026',
    csrfTokenExpected: 'csrf_hmac_valid_2026',
    informedConsentAccepted: true
  })
  assert.equal(ok.xssDetectedAndNeutralized, false)
  assert.equal(ok.csrfVerified, true)
  assert.equal(ok.authorizedToProceed, true)
})

// --- panaceamedUniversalPublic100ReadinessOs.mjs ---

test('triase_publik_tidak_memalsukan_peringatan_duplikasi_parasetamol', () => {
  const empty = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({ currentHouseholdMedications: [] })
  const single = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({ currentHouseholdMedications: ['Vitamin C'] })
  const duplicateBrandPair = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({ currentHouseholdMedications: ['Panadol', 'Decolgen'] })
  const sameGenericPair = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({ currentHouseholdMedications: ['Panadol', 'Sanmol'] })
  assert.equal(empty.householdMedicationSafety.hasDuplicateParacetamolRisk, false)
  assert.equal(single.householdMedicationSafety.hasDuplicateParacetamolRisk, false)
  assert.equal(duplicateBrandPair.householdMedicationSafety.hasDuplicateParacetamolRisk, true)
  assert.equal(sameGenericPair.householdMedicationSafety.hasDuplicateParacetamolRisk, true)
})

test('triase_publik_memperhitungkan_denyut_jantung_dan_menolak_vital_tidak_valid', () => {
  const normal = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({
    complaintText: 'Pegal ringan',
    heartRateBpm: 72
  })
  const yellowHr = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({
    complaintText: 'Pegal ringan',
    heartRateBpm: 118
  })
  const redHr = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({
    complaintText: 'Pegal ringan',
    heartRateBpm: 145
  })
  const badVital = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({
    complaintText: 'Pegal ringan',
    spo2Pct: 120
  })
  const chestPainWithBadVital = public100Os.evaluateUniversalPublicEverydayTriageAndGuide({
    complaintText: 'Nyeri dada hebat',
    spo2Pct: Number.NaN
  })
  assert.equal(normal.triageColor, 'GREEN')
  assert.equal(yellowHr.triageColor, 'YELLOW')
  assert.equal(redHr.triageColor, 'RED')
  assert.equal(badVital.triageColor, 'UNKNOWN')
  assert.deepEqual(badVital.invalidVitals, ['spo2Pct'])
  assert.equal(badVital.truthClass, 'UNKNOWN')
  // Emergency complaint always escalates to RED even if sensor reading is invalid.
  assert.equal(chestPainWithBadVital.triageColor, 'RED')
})

test('kamus_bahasa_sunda_tanpa_typo_dan_readiness_jujur_bukan_validasi_klinis', () => {
  assert.equal(
    public100Os.PUBLIC_MULTILINGUAL_AND_NUSANTARA_DICTIONARY.SU_SUNDA.reassuranceNote.startsWith('Pituduh ieu'),
    true
  )
  const r = public100Os.evaluateFiveDimension100PercentPublicReadiness()
  assert.equal(r.verificationBasis, 'ENGINEERING_SIMULATION_SELF_CHECK_NOT_CLINICAL_VALIDATION')
  assert.equal(r.externalClinicalValidation, false)
  assert.equal(r.clinicallyReviewed, false)
})

// --- coreBridge.ts ---

test('core_bridge_tidak_memalsukan_emv_baterai_atau_jarak_rs', async () => {
  const bridge = await import('../../src/core/coreBridge.ts')
  const emptyEmv = bridge.generateEmvHealthPass('')
  assert.equal(emptyEmv.available, false)
  assert.equal(emptyEmv.dPan16Digit, null)

  const catalog = bridge.getTwentyFiveWearablesCatalog()
  assert.equal(catalog.length, 25)
  assert.equal(catalog[0].status, 'UNKNOWN')
  assert.equal(catalog[0].batteryPct, null)

  const readiness = bridge.getPublicGeneralReadinessData()
  assert.equal(readiness.available, true)
  assert.equal(readiness.readinessPercentage, 100)
  assert.equal(readiness.emergencyAccess.nearestHospitalRadiusKm, null)
  assert.equal(readiness.clinicallyReviewed, false)
})
