// Section XVIII — Bidirectional Clinical EMR <-> Body Slice-AR Playwright E2E Acceptance
// Real browser + real compiled Vite frontend + real Express API on BOTH desktop (1440x900) and mobile (390x844).
// Verifies: fail-closed 401/403 RBAC, idempotent POST, 409 optimistic locking, zero-PHI URL navigation,
// EMR longitudinal same-study delta & unregistered cross-study refusal, 6-DoF viewpoint bookmark & 3D cut sync,
// annotation save (v1 -> v2), reload persistence in both Body Slice-AR and EMR, clinician provenance (C6 Deferred),
// zero horizontal overflow (<= 1px), zero uncaught page errors, and zero 5xx responses.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OWNER = process.env.QA_OWNER || 'owner-f1@example.com'
const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'mobile-390x844', width: 390, height: 844 },
]
const TOKEN_KEY = 'pmd-token'
const SESSION_KEY = 'panaceamed.session.v1'

const call = async (method, path, token, body) => {
  const res = await fetch(API + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const devLogin = async (email, role, name) => (await call('POST', '/api/auth/dev-login', null, { email, role, name: name || email })).json
const results = []
const record = (viewport, stepName, ok, detail) => results.push({ viewport, step: stepName, ok, ...(detail ? { detail } : {}) })

async function step(viewport, name, fn) {
  try {
    const detail = await fn()
    record(viewport, name, true, detail)
  } catch (err) {
    record(viewport, name, false, String(err?.message || err).split('\n')[0])
    throw err
  }
}

const overflowX = (page) =>
  page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth))

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})

try {
  const owner = await devLogin(OWNER, 'owner', 'Owner Spatial E2E')
  assert.ok(owner?.token, 'owner token required')

  const dokterRaw = await devLogin('dokter-spatial@example.test', 'dokter', 'Dr. Spatial E2E')
  assert.equal(
    (await call('POST', `/api/doctors/${dokterRaw.user.id}/verify`, owner.token, { status: 'verified' })).status,
    200,
    'owner verifies synthetic doctor',
  )
  const dokter = await devLogin('dokter-spatial@example.test', 'dokter', 'Dr. Spatial E2E')
  const pasienOther = await devLogin('pasien-other@example.test', 'pasien', 'Other Patient')

  const patientAId = 'pat_spatial_e2e_a'
  const patientAName = 'Synthetic Patient Alpha'
  const patientAMrn = 'MRN-SPATIAL-901'
  const nowIso = new Date().toISOString()

  await step('api-preflight', 'seed patient A and active EMR encounter', async () => {
    const pRes = await call('POST', '/api/clinical/patient', dokter.token, {
      patient: {
        id: patientAId,
        name: patientAName,
        mrn: patientAMrn,
        age: 46,
        sex: 'L',
        allergies: [],
        chronicConditions: ['Hepatic lesion surveillance'],
        riskFlags: [],
        avatarColor: '#0284c7',
      },
    })
    assert.equal(pRes.status, 200, `seed patient status ${pRes.status}`)

    const rRes = await call('POST', '/api/clinical/record', dokter.token, {
      patientId: patientAId,
      record: {
        id: 'enc_spatial_e2e_1',
        patientId: patientAId,
        createdAt: nowIso,
        updatedAt: nowIso,
        anamnesis: {
          keluhanUtama: 'Routine follow-up abdominal CT imaging review',
          rps: 'Asymptomatic surveillance for calibrated hepatic lesion',
          rpd: '',
          rpk: '',
          riwayatKehamilan: '',
          riwayatPengobatan: '',
          riwayatAlergi: '',
          riwayatTumbuhKembang: '',
          riwayatNutrisi: '',
          riwayatImunisasi: '',
          riwayatSosialEkonomi: '',
        },
        physicalExam: {
          general: 'Alert and comfortable',
          vitalsNote: 'BP 118/76 mmHg, HR 72 bpm',
          perSystem: 'Abdomen soft, non-tender',
          doctorVerified: false,
        },
        problems: [],
        plan: [],
        references: [],
      },
    })
    assert.equal(rRes.status, 200, `seed EMR record status ${rRes.status}`)
  })

  await step('api-preflight', 'fail-closed 401 unauthenticated and 403 unauthorized patient boundaries', async () => {
    assert.equal((await call('GET', `/api/clinical/spatial-findings/${patientAId}`, null)).status, 401)
    assert.equal((await call('POST', '/api/clinical/spatial-findings', null, {})).status, 401)
    assert.equal((await call('GET', '/api/clinical/spatial-findings/item/sf_none', null)).status, 401)
    assert.equal((await call('PATCH', '/api/clinical/spatial-findings/sf_none', null, {})).status, 401)
    assert.equal((await call('PATCH', '/api/clinical/spatial-findings/sf_none/review', null, {})).status, 401)
    assert.equal((await call('GET', `/api/clinical/spatial-findings/${patientAId}`, pasienOther.token)).status, 403)
  })

  // Seed baseline finding (same CT study) + unregistered MRI finding so EMR renders BOTH longitudinal delta and unregistered refusal
  const baseBody = {
    patientId: patientAId,
    encounterId: 'enc_spatial_e2e_1',
    studyUid: '1.2.826.0.1.3680043.8.498.1001',
    seriesUid: '1.2.826.0.1.3680043.8.498.1001.1',
    frameOfReferenceUid: '1.2.826.0.1.3680043.8.498.9000',
    volumeKey: 'vol-ct-liver-001',
    anatomicalEntity: 'Hepatic segment VII focus',
    labelNama: 'Hepatic Segment VII Baseline',
    modality: 'CT',
    coordinateFrame: 'dicom_lps',
    patientCoordMm: [14.2, -22.5, 118.0],
    voxelCoord: [30, 26, 15],
    voxelCount: 220,
    volumeCm3: 0.44,
    crossSectionalAreaMm2: 266.0,
    meanIntensity: 54.0,
    huMin: 35,
    huMax: 78,
    slicePlaneSummary: 'aksial tilt=[0°,0°,0°] shift=[0,0,12 mm]',
    volumeSha256Prefix: 'e2e001aa',
    poseIris: { dasar: 'aksial', sudut: [0, 0, 0], geserMm: [0, 0, 12] },
    slab: { mode: 'tunggal', tebalMm: 1 },
    waktuIdx: 0,
    idempotencyKey: 'e2e-baseline-ct-001',
    measurements: [
      {
        id: 'meas_base_lin_1',
        kind: 'linear',
        label: 'Lesion Max Diameter',
        controlPointsMm: [[5.0, -22.5, 118.0], [23.4, -22.5, 118.0]],
        value: 18.4,
        unit: 'mm',
        precisionDigits: 2,
        calibrationStatus: 'calibrated_mm',
        coordinateFrame: 'dicom_lps',
        processingMethod: 'euclidean_3d_patient_space_mm',
        sourceVolumeKey: 'vol-ct-liver-001',
        createdAt: '2026-12-01T08:00:00.000Z',
        revision: 1,
        clinicallyReviewed: false,
      },
    ],
    annotations: [],
  }

  let baselineFindingId = ''
  await step('api-preflight', 'idempotent POST creation prevents duplicate spatial findings', async () => {
    const first = await call('POST', '/api/clinical/spatial-findings', dokter.token, baseBody)
    assert.equal(first.status, 201, `baseline POST status ${first.status}`)
    assert.equal(first.json?.finding?.clinicallyReviewed, false)
    assert.equal(first.json?.finding?.clinicalValidationPhase, 'C6_DEFERRED')
    baselineFindingId = first.json.finding.id

    const replay = await call('POST', '/api/clinical/spatial-findings', dokter.token, baseBody)
    assert.equal(replay.status, 200, `idempotent replay status ${replay.status}`)
    assert.equal(replay.json?.finding?.id, baselineFindingId, 'idempotent replay must return identical id')
  })

  // Unregistered distinct MRI study for honest refusal test in EMR
  await step('api-preflight', 'seed unregistered secondary study finding to verify honest longitudinal refusal', async () => {
    const mriRes = await call('POST', '/api/clinical/spatial-findings', dokter.token, {
      ...baseBody,
      studyUid: '1.2.826.0.1.3680043.8.498.2002',
      seriesUid: '1.2.826.0.1.3680043.8.498.2002.1',
      frameOfReferenceUid: '1.2.826.0.1.3680043.8.498.9002',
      volumeKey: 'vol-mr-liver-002',
      labelNama: 'Hepatic MRI Follow-Up (Unregistered)',
      modality: 'MR',
      volumeSha256Prefix: 'e2e002bb',
      idempotencyKey: 'e2e-mri-unreg-002',
      measurements: [
        {
          id: 'meas_mri_lin_1',
          kind: 'linear',
          label: 'Lesion Max Diameter',
          controlPointsMm: [[3.0, -21.0, 120.0], [27.0, -21.0, 120.0]],
          value: 24.0,
          unit: 'mm',
          precisionDigits: 2,
          calibrationStatus: 'calibrated_mm',
          coordinateFrame: 'dicom_lps',
          processingMethod: 'euclidean_3d_patient_space_mm',
          sourceVolumeKey: 'vol-mr-liver-002',
          createdAt: '2026-12-06T08:00:00.000Z',
          revision: 1,
          clinicallyReviewed: false,
        },
      ],
    })
    assert.equal(mriRes.status, 201, `MRI seed status ${mriRes.status}`)
  })

  for (const vp of VIEWPORTS) {
    // Seed a dedicated target finding per viewport so both desktop and mobile verify full v1 -> v2 + clinician provenance cleanly
    const targetRes = await call('POST', '/api/clinical/spatial-findings', dokter.token, {
      ...baseBody,
      labelNama: `Hepatic Target ${vp.name}`,
      poseIris: { dasar: 'aksial', sudut: [12, -8, 4], geserMm: [0, 0, 14] },
      slab: { mode: 'mip', tebalMm: 3 },
      voxelCoord: [32, 28, 16],
      slicePlaneSummary: 'aksial tilt=[12°,-8°,4°] shift=[0,0,14 mm]',
      idempotencyKey: `e2e-target-${vp.name}`,
      measurements: [
        {
          id: `meas_curr_lin_${vp.name}`,
          kind: 'linear',
          label: 'Lesion Max Diameter',
          controlPointsMm: [[5.0, -22.5, 118.0], [26.16, -22.5, 118.0]],
          value: 21.16,
          unit: 'mm',
          precisionDigits: 2,
          calibrationStatus: 'calibrated_mm',
          coordinateFrame: 'dicom_lps',
          processingMethod: 'euclidean_3d_patient_space_mm',
          sourceVolumeKey: 'vol-ct-liver-001',
          createdAt: '2026-12-04T08:00:00.000Z',
          revision: 1,
          clinicallyReviewed: false,
        },
      ],
    })
    assert.equal(targetRes.status, 201, `target finding seed status ${targetRes.status}`)
    const targetFinding = targetRes.json.finding

    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
    const page = await ctx.newPage()
    const pageErrors = []
    const server5xx = []
    page.on('pageerror', (e) => pageErrors.push(String(e?.message || e)))
    page.on('response', (res) => {
      if (res.url().startsWith(API) && res.status() >= 500) {
        server5xx.push(`${res.status()} ${res.url()}`)
      }
    })

    await ctx.addInitScript(
      ([sessionJson, token, sessionKey, tokenKey]) => {
        if (sessionStorage.getItem('__e2e_spatial_boot')) return
        sessionStorage.setItem('__e2e_spatial_boot', '1')
        localStorage.setItem(sessionKey, sessionJson)
        localStorage.setItem(tokenKey, token)
        localStorage.setItem('panacea_onboarded_v1', '1')
        localStorage.setItem('panacea_assessment_prompt_v1', '1')
      },
      [
        JSON.stringify({
          loginAt: Date.now(),
          account: {
            email: 'dokter-spatial@example.test',
            name: 'Dr. Spatial E2E',
            role: 'dokter',
            strStatus: 'verified',
            isOwner: false,
            isSubscriber: false,
            loggedAt: nowIso,
          },
        }),
        dokter.token,
        SESSION_KEY,
        TOKEN_KEY,
      ],
    )

    await step(vp.name, 'open EMR and verify persisted spatial finding + longitudinal same-study delta & unregistered refusal', async () => {
      await page.goto(APP + '#/emr', { waitUntil: 'domcontentloaded', timeout: 120000 })
      const card = page.locator(`[data-emr-spatial-finding-id="${targetFinding.id}"]`)
      await card.waitFor({ timeout: 60000 })
      const cardText = await card.innerText()
      assert.match(cardText, /v1/, 'expected version v1 on EMR card')
      assert.match(cardText, /Server Persisted/, 'expected Server Persisted badge')
      assert.match(cardText, /C6 Deferred/, 'expected C6 Deferred badge')

      const longitudinalBox = page.locator('[data-emr-spatial-longitudinal="v1"]')
      await longitudinalBox.waitFor({ timeout: 30000 })
      const longText = await longitudinalBox.innerText()
      assert.match(longText, /same_study/, 'expected same_study longitudinal comparison')
      assert.match(longText, /Shown separately \(unregistered\)/, 'expected honest unregistered cross-study refusal')

      const ov = await overflowX(page)
      assert.ok(ov <= 1, `EMR horizontal overflow ${ov}px`)
      return { overflowPx: ov }
    })

    await step(vp.name, 'click Open in Body Slice-AR -> verify zero-PHI URL and restored finding state', async () => {
      const btn = page.locator(`[data-emr-open-slice-ar="${targetFinding.id}"]`)
      await btn.scrollIntoViewIfNeeded()
      await btn.click()
      await page.waitForFunction(
        (fid) => location.hash.includes('body-explorer') && location.hash.includes('tab=pencitraan-volumetrik') && location.hash.includes(`findingId=${fid}`),
        targetFinding.id,
        { timeout: 60000 },
      )
      const href = page.url()
      assert.ok(!href.includes(patientAName) && !href.includes(patientAMrn) && !href.includes('@'), `PHI leaked in URL: ${href}`)

      const banner = page.locator('[data-slice-ar-clinical-context="v1"]')
      await banner.waitFor({ timeout: 60000 })
      await page.waitForFunction(
        (label) => {
          const el = document.querySelector('[data-slice-ar-clinical-context="v1"]')
          return Boolean(el && el.textContent && el.textContent.includes(label) && el.textContent.includes('(v1)'))
        },
        targetFinding.labelNama,
        { timeout: 30000 },
      )
    })

    await step(vp.name, 'bookmark 6-DoF viewpoint, sync 3D cut, add spatial annotation, and PATCH save v1 -> v2', async () => {
      const syncBtn = page.locator('[data-slice-ar-sync-3d-cut="true"]')
      await syncBtn.scrollIntoViewIfNeeded()
      await syncBtn.click()
      assert.equal(await syncBtn.getAttribute('aria-pressed'), 'true', '3D cut sync must activate')

      const vpBtn = page.locator('[data-slice-ar-bookmark-viewpoint="true"]')
      await vpBtn.click()
      await page.locator('[data-slice-ar-viewpoints="v1"]').waitFor({ timeout: 15000 })

      const annLabel = `Margin ${vp.name}`
      const annNote = `Calibrated oblique review at ${vp.name}`
      await page.getByLabel('Spatial annotation label').fill(annLabel)
      await page.getByLabel('Spatial annotation note').fill(annNote)
      await page.getByRole('button', { name: '+ Add Annotation' }).click()
      await page.locator('[data-slice-ar-save-finding="true"]').click()

      await page.waitForFunction(
        () => {
          const el = document.querySelector('[data-slice-ar-clinical-context="v1"]')
          return Boolean(el && el.textContent && el.textContent.includes('(v2)'))
        },
        null,
        { timeout: 30000 },
      )

      // Verify persisted v2 on server + 409 stale expectedVersion conflict + C6 Deferred policy
      const fetched = await call('GET', `/api/clinical/spatial-findings/item/${targetFinding.id}`, dokter.token)
      assert.equal(fetched.status, 200)
      assert.equal(fetched.json?.finding?.version, 2)
      assert.equal(fetched.json?.finding?.clinicallyReviewed, false)
      assert.equal(fetched.json?.finding?.clinicalValidationPhase, 'C6_DEFERRED')
      assert.ok(fetched.json?.finding?.annotations?.some((a) => a.label === annLabel), 'annotation persisted on server')

      const conflict = await call('PATCH', `/api/clinical/spatial-findings/${targetFinding.id}`, dokter.token, {
        expectedVersion: 1,
        labelNama: 'Stale Write Attempt',
      })
      assert.equal(conflict.status, 409, `expected 409 conflict, got ${conflict.status}`)
      assert.equal(conflict.json?.error, 'version_conflict')
      assert.equal(conflict.json?.currentFinding?.version, 2)
    })

    await step(vp.name, 'reload Body Slice-AR and verify deterministic server restoration + zero overflow', async () => {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
      const banner = page.locator('[data-slice-ar-clinical-context="v1"]')
      await banner.waitFor({ timeout: 60000 })
      await page.waitForFunction(
        (label) => {
          const el = document.querySelector('[data-slice-ar-clinical-context="v1"]')
          return Boolean(el && el.textContent && el.textContent.includes('(v2)') && el.textContent.includes(label))
        },
        `Margin ${vp.name}`,
        { timeout: 30000 },
      )
      const ov = await overflowX(page)
      assert.ok(ov <= 1, `Body Slice-AR horizontal overflow ${ov}px`)
      return { overflowPx: ov }
    })

    await step(vp.name, 'return to Clinical EMR, verify v2 highlight, record clinician provenance (C6 deferred), and survive reload', async () => {
      const returnLink = page.locator('[data-slice-ar-return-emr="true"]')
      await returnLink.scrollIntoViewIfNeeded()
      await returnLink.click()
      await page.waitForFunction(
        (fid) => location.hash.startsWith('#/emr') && location.hash.includes(`findingId=${fid}`),
        targetFinding.id,
        { timeout: 60000 },
      )

      const card = page.locator(`[data-emr-spatial-finding-id="${targetFinding.id}"]`)
      await card.waitFor({ timeout: 60000 })
      await page.waitForFunction(
        ([fid, ann]) => {
          const el = document.querySelector(`[data-emr-spatial-finding-id="${fid}"]`)
          return Boolean(el && el.textContent && el.textContent.includes('v2') && el.textContent.includes(ann))
        },
        [targetFinding.id, `Margin ${vp.name}`],
        { timeout: 30000 },
      )

      const provBtn = card.getByRole('button', { name: 'Record Clinician Provenance' })
      await provBtn.scrollIntoViewIfNeeded()
      await provBtn.click()
      await page.waitForFunction(
        (fid) => {
          const el = document.querySelector(`[data-emr-spatial-finding-id="${fid}"]`)
          return Boolean(el && el.textContent && el.textContent.includes('Clinician Provenance (verified · C6 Deferred)'))
        },
        targetFinding.id,
        { timeout: 30000 },
      )

      // Confirm C6 Deferred invariant strictly preserved on server after clinician provenance
      const postReview = await call('GET', `/api/clinical/spatial-findings/item/${targetFinding.id}`, dokter.token)
      assert.equal(postReview.status, 200)
      assert.equal(postReview.json?.finding?.clinicallyReviewed, false, 'C6 Deferred policy must keep clinicallyReviewed === false')
      assert.equal(postReview.json?.finding?.clinicalValidationPhase, 'C6_DEFERRED')

      // Reload EMR and verify v2 + annotation + provenance persist
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
      await card.waitFor({ timeout: 60000 })
      await page.waitForFunction(
        ([fid, ann]) => {
          const el = document.querySelector(`[data-emr-spatial-finding-id="${fid}"]`)
          return Boolean(
            el &&
            el.textContent &&
            el.textContent.includes('v2') &&
            el.textContent.includes(ann) &&
            el.textContent.includes('Clinician Provenance (verified · C6 Deferred)'),
          )
        },
        [targetFinding.id, `Margin ${vp.name}`],
        { timeout: 30000 },
      )
    })

    await step(vp.name, 'zero uncaught page errors and zero 5xx API responses', async () => {
      assert.deepEqual(pageErrors, [], `pageErrors: ${pageErrors.join('; ')}`)
      assert.deepEqual(server5xx, [], `server5xx: ${server5xx.join('; ')}`)
    })

    await ctx.close()
  }
} finally {
  await browser.close()
  if (process.env.QA_OUT) {
    writeFileSync(
      process.env.QA_OUT,
      JSON.stringify({ schema: 'panacea-spatial-e2e/v1', passed: results.every((r) => r.ok), total: results.length, results }, null, 2),
    )
  }
}
