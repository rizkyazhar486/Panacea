// Your Body (/tubuh): jalur ginjal dari seluruh tubuh sampai molekul dan kembali, direkam di browser nyata.
//
// Dua build dari SHA yang berbeda dilayani bersamaan: BEFORE_URL (main) dan AFTER_URL (cabang ini). Untuk
// perbandingan yang adil keduanya menjalani adegan yang SAMA dengan perangkat, ukuran layar dan kamera yang sama:
// cari "Kidney", pilih ginjal kiri, lalu turun lewat pemilih tingkat (Tissue, Cell, Organelle, Molecule).
// Build AFTER juga menjalani jalur lengkap lewat tombol langkahnya, lalu kembali ke seluruh tubuh, dan sekali
// lagi tanpa WebGL (fallback).
//
// Yang diukur, per perangkat:
//   firstAssetMs  — dari navigasi sampai kanvas atlas ada dan status "Loading anatomy…" hilang
//   frame p95     — selang requestAnimationFrame selama 3 s pada seluruh tubuh dan pada organel (perangkat lunak
//                   SwiftShader di runner CI; bukan angka GPU ponsel)
// Gagal bila: langkah ginjal menampilkan spesimen organ lain, langkah kosong tidak menjelaskan alasannya,
// label langkah terpotong pada 390 px, kembali tidak memulihkan seluruh tubuh, atau halaman melempar galat.
import assert from 'node:assert/strict'
import { mkdir, rename, writeFile } from 'node:fs/promises'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test')
const OUT = process.env.KIDNEY_QA_OUTPUT || '/tmp/panacea-kidney-path'
const BEFORE_URL = process.env.BEFORE_URL || ''
const AFTER_URL = process.env.AFTER_URL || 'http://127.0.0.1:5180'
await mkdir(OUT, { recursive: true })

const ARGS = process.env.QA_SWIFTSHADER === '1'
  ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']
  : ['--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, isMobile: false, deviceScaleFactor: 1 },
  { name: 'mobile-390x844', width: 390, height: 844, isMobile: true, deviceScaleFactor: 3 },
]

const session = () => {
  const account = { email: 'body-kidney-qa@localhost.test', name: 'Body Kidney QA', role: 'pasien', isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01' }
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
  const today = new Date()
  localStorage.setItem('pmd-quote-seen-date', `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`)
}

async function frameP95(page, ms = 3000) {
  return page.evaluate((duration) => new Promise((resolve) => {
    const gaps = []
    let last = performance.now()
    const start = last
    const tick = (t) => {
      gaps.push(t - last); last = t
      if (t - start < duration) requestAnimationFrame(tick)
      else { gaps.sort((a, b) => a - b); resolve({ frames: gaps.length, p50: gaps[Math.floor(gaps.length * 0.5)], p95: gaps[Math.floor(gaps.length * 0.95)] }) }
    }
    requestAnimationFrame(tick)
  }), ms)
}

async function openInspector(page, vp) {
  if (!vp.isMobile) return
  const sheet = page.locator('[data-atlas-sheet]')
  for (let i = 0; i < 3 && (await sheet.getAttribute('data-atlas-sheet')) !== 'full'; i += 1) {
    await press(page, sheet.locator('button[aria-expanded]'), vp, 'sheet handle')
    await page.waitForTimeout(400)
  }
}

async function waitAtlas(page) {
  await page.waitForFunction(() => {
    const stage = document.querySelector('[data-atlas-stage]')
    return Boolean(stage && (stage.querySelector('canvas') || /could not start 3D|could not be prepared/.test(stage.textContent ?? '')))
  }, null, { timeout: 90_000 })
  await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((n) => /Loading anatomy/.test(n.textContent ?? '')), null, { timeout: 120_000 })
}

async function shot(page, file) { await page.screenshot({ path: `${OUT}/${file}.png`, animations: 'disabled' }) }

// Genuine input only: a real touch (Input.dispatchTouchEvent) on the phone and a real mouse click on desktop,
// at the centre of the element, and only after a hit test shows that this element, not an overlay, is what the
// finger or pointer lands on. No element.click(), no dispatchEvent, no forced clicks.
const presses = []
async function press(page, locator, vp, label) {
  const target = locator.first()
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }))
  // Wait until the element stops moving (smooth scroll, an opening sheet), so the press lands where it was measured.
  let box = await target.boundingBox()
  for (let i = 0; i < 40; i += 1) {
    await page.waitForTimeout(150)
    const next = await target.boundingBox()
    if (box && next && Math.abs(next.x - box.x) < 0.5 && Math.abs(next.y - box.y) < 0.5) break
    box = next
  }
  if (!box) throw new Error(`press ${label}: not on screen`)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const hit = await target.evaluate((el, [px, py]) => {
    const top = document.elementFromPoint(px, py)
    return { ok: Boolean(top && (top === el || el.contains(top))), top: top ? top.outerHTML.slice(0, 140) : null }
  }, [x, y])
  if (!hit.ok) throw new Error(`press ${label}: covered at ${Math.round(x)},${Math.round(y)} by ${hit.top}`)
  if (vp.isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  presses.push({ viewport: vp.name, label, input: vp.isMobile ? 'touch' : 'mouse', x: Math.round(x), y: Math.round(y), hit: hit.top?.slice(0, 90) })
}

async function pickKidney(page, vp) {
  // On a phone the stage starts simple; the search appears once "More" is pressed.
  if (vp.isMobile) {
    const more = page.locator('[data-atlas-more]')
    if ((await more.count()) && (await more.getAttribute('aria-pressed')) !== 'true') await press(page, more, vp, 'More')
  }
  const search = page.locator('[data-atlas-search] input[role="searchbox"], button[aria-label="Search a structure"]').first()
  if ((await search.getAttribute('role')) !== 'searchbox') await press(page, search, vp, 'open search')
  const box = page.locator('[data-atlas-search] input[role="searchbox"]')
  await box.waitFor({ state: 'visible' })
  await press(page, box, vp, 'search field')
  // Typed as real key events into the focused field.
  await page.keyboard.type('Kidney', { delay: 30 })
  const hit = page.locator('[role="group"][aria-label="Matching structures"] button').filter({ hasText: /Kidney.*left/i })
  await hit.first().waitFor({ state: 'visible' })
  await press(page, hit, vp, 'Kidney (left)')
  await page.waitForTimeout(1500)
}

// The level picker is a native <select>; selectOption sets it directly. That scene only checks which specimen each
// level shows. The path proof below uses press() alone.
async function level(page, value) {
  await page.locator('select[data-scale-picker]').selectOption(value, { force: true })
  await page.waitForTimeout(1500)
  const viewer = page.locator('[data-scale-viewer]')
  if (await viewer.count()) await page.waitForFunction(() => document.querySelector('[data-scale-viewer]')?.getAttribute('data-scale-status') !== 'loading', null, { timeout: 60_000 })
  return {
    specimen: (await viewer.count()) ? await viewer.getAttribute('data-scale-viewer') : null,
    status: (await viewer.count()) ? await viewer.getAttribute('data-scale-status') : null,
    empty: (await page.locator('[data-renal-empty]').count()) ? await page.locator('[data-renal-empty]').getAttribute('data-renal-empty') : null,
  }
}

async function run(build, base, vp, { webgl = true, fullPath = false } = {}) {
  const tag = `${build}-${vp.name}${webgl ? '' : '-nowebgl'}`
  const browser = await chromium.launch({ headless: true, args: ARGS, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) })
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.isMobile,
    recordVideo: { dir: `${OUT}/video-tmp`, size: { width: vp.width, height: vp.height } }, reducedMotion: 'no-preference',
  })
  // The CI runner renders WebGL in software; under load a frame can take seconds, which starves Playwright's
  // rAF-based actionability and screenshot waits. Long timeouts, and presses at measured coordinates (see press),
  // keep the journey about the app without falling back to programmatic clicks.
  context.setDefaultTimeout(120_000)
  await context.addInitScript(session)
  if (!webgl) await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(String(type)) ? null : original.call(this, type, ...rest) }
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const result = { build, viewport: vp.name, webgl, steps: [] }
  try {
    const t0 = Date.now()
    await page.goto(`${base}/#/tubuh`, { waitUntil: 'domcontentloaded' })
    await waitAtlas(page)
    result.firstAssetMs = Date.now() - t0
    if (webgl) result.frameBody = await frameP95(page)
    await shot(page, `${tag}-01-body`)

    // Adegan yang sama untuk sebelum dan sesudah: pilih ginjal kiri, lalu turun tingkat.
    await pickKidney(page, vp)
    await shot(page, `${tag}-02-kidney`)
    for (const [value, n] of [['tissue', '03'], ['cell', '04'], ['organelle', '05'], ['molecule', '06']]) {
      const seen = await level(page, value)
      result.steps.push({ scene: 'picker', level: value, ...seen })
      if (webgl && value === 'organelle' && seen.status === 'ready') result.frameOrganelle = await frameP95(page)
      await shot(page, `${tag}-${n}-${value}`)
    }
    await level(page, 'body')

    if (fullPath) {
      // Ginjal masih terpilih dari adegan sebelumnya, jadi panel jalur sudah tampil; langkah 1 adalah titik mulai.
      await openInspector(page, vp)
      // The path belongs to Anatomy. A mobile inspector can reopen on Physiology
      // after returning from the scale picker (including the no-WebGL fallback).
      const anatomy = page.getByRole('tablist', { name: 'Atlas stage' }).getByRole('tab', { name: '1. Anatomy', exact: true })
      if (await anatomy.getAttribute('aria-selected') !== 'true') {
        await press(page, anatomy, vp, 'open anatomy for kidney path')
      }
      await page.locator('[data-renal-path-begin], [data-renal-step="tubuh"]').first().waitFor({ state: 'visible' })
      assert.equal(await anatomy.getAttribute('aria-selected'), 'true', 'expected Anatomy before the kidney path')
      if (await page.locator('[data-renal-path-begin]').count()) await press(page, page.locator('[data-renal-path-begin]'), vp, 'begin path')
      else await press(page, page.locator('[data-renal-step="tubuh"]'), vp, 'step tubuh')
      await openInspector(page, vp)
      const ids = await page.locator('[data-renal-step]').evaluateAll((ns) => ns.map((n) => n.getAttribute('data-renal-step')))
      assert.deepEqual(ids, ['tubuh', 'sistem-urinaria', 'ginjal', 'korteks', 'nefron', 'jaringan', 'sel', 'organel', 'molekul'])
      // Label langkah tidak terpotong.
      const clipped = await page.locator('[data-renal-step] span span').evaluateAll((ns) => ns.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent))
      result.clippedLabels = clipped
      let i = 10
      for (const id of ids) {
        await openInspector(page, vp)
        await press(page, page.locator(`[data-renal-step="${id}"]`), vp, `step ${id}`)
        await page.waitForTimeout(1800)
        const viewer = page.locator('[data-scale-viewer]')
        if (await viewer.count()) await page.waitForFunction(() => document.querySelector('[data-scale-viewer]')?.getAttribute('data-scale-status') !== 'loading', null, { timeout: 60_000 })
        const step = {
          scene: 'path', id,
          active: await page.locator('[data-renal-step][aria-current="step"]').getAttribute('data-renal-step'),
          specimen: (await viewer.count()) ? await viewer.getAttribute('data-scale-viewer') : null,
          status: (await viewer.count()) ? await viewer.getAttribute('data-scale-status') : null,
          empty: (await page.locator('[data-renal-empty]').count()) ? await page.locator('[data-renal-empty]').getAttribute('data-renal-empty') : null,
          note: await page.locator('[data-renal-step-note]').getAttribute('data-renal-step-note'),
        }
        result.steps.push(step)
        await shot(page, `${tag}-${i}-path-${id}`); i += 1
      }
      await openInspector(page, vp)
      await press(page, page.locator('[data-renal-back]'), vp, 'back')
      await page.waitForTimeout(1500)
      result.backToBody = {
        level: await page.locator('select[data-scale-picker]').inputValue(),
        pathPanel: await page.locator('[data-renal-path]').count(),
      }
      await shot(page, `${tag}-${i}-back`)
    }
  } catch (error) {
    // Rekam apa yang benar-benar tampil, supaya kegagalan bisa dibaca dari log tanpa mengunduh artefak.
    result.failure = String(error?.message ?? error).split('\n').slice(0, 3).join(' | ')
    result.failurePage = await page.evaluate(() => ({
      url: location.href,
      atlas: [...document.querySelectorAll('[data-atlas-stage],[data-atlas-search],[data-atlas-sheet],[data-scale-picker],[data-renal-path]')].map((n) => n.tagName + ' ' + [...n.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join(' ')),
      buttons: [...document.querySelectorAll('button[aria-label]')].slice(0, 40).map((n) => n.getAttribute('aria-label')),
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 1200),
      renal: [...document.querySelectorAll('[data-renal-path],[data-renal-step],[data-renal-path-begin]')].map((n) => n.tagName + ' ' + [...n.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `${a.name}=${a.value}`).join(' ')),
      tabs: [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((n) => n.textContent),
    })).catch((e) => ({ unavailable: String(e) }))
    result.lastPresses = presses.filter((p) => p.viewport === vp.name).slice(-6)
    await shot(page, `${tag}-99-failure`).catch(() => {})
  } finally {
    result.pageErrors = errors
    const video = page.video()
    await context.close()
    await browser.close()
    if (video) await rename(await video.path(), `${OUT}/${tag}.webm`).catch(() => {})
  }
  return result
}

const evidence = []
for (const vp of VIEWPORTS) {
  if (BEFORE_URL) evidence.push(await run('before', BEFORE_URL, vp))
  evidence.push(await run('after', AFTER_URL, vp, { fullPath: true }))
  evidence.push(await run('after', AFTER_URL, vp, { fullPath: true, webgl: false }))
}
await writeFile(`${OUT}/kidney-path-evidence.json`, JSON.stringify({ evidence, presses }, null, 2))

// Penilaian setelah semua rekaman tersimpan, agar bukti tetap ada walau gagal.
for (const r of evidence) {
  if (r.failure) console.log(`kidney-path FAILURE ${r.build} ${r.viewport} webgl=${r.webgl}: ${JSON.stringify({ failure: r.failure, lastPresses: r.lastPresses, page: r.failurePage })}`)
}
for (const r of evidence) {
  console.log(`kidney-path: ${r.build} ${r.viewport} webgl=${r.webgl} firstAssetMs=${r.firstAssetMs} p95Body=${r.frameBody?.p95?.toFixed?.(1)} p95Organelle=${r.frameOrganelle?.p95?.toFixed?.(1)} errors=${r.pageErrors.length}`)
  if (r.build !== 'after') continue
  assert.equal(r.failure, undefined, `${r.viewport} webgl=${r.webgl}: ${r.failure}`)
  assert.deepEqual(r.pageErrors, [], `${r.viewport}: galat halaman`)
  const picker = Object.fromEntries(r.steps.filter((s) => s.scene === 'picker').map((s) => [s.level, s]))
  assert.equal(picker.tissue.empty, null, `${r.viewport}: jaringan ginjal punya spesimen sendiri, bukan langkah kosong`)
  assert.equal(picker.cell.empty, null, `${r.viewport}: sel ginjal punya model podosit HRA, bukan langkah kosong`)
  if (r.webgl) {
    assert.equal(picker.tissue.specimen, 'tissue-kidney')
    assert.equal(picker.cell.specimen, 'cell-podocyte-hra')
    assert.equal(picker.organelle.specimen, 'organelle-kidney-cortex')
    assert.equal(picker.molecule.specimen, 'atp')
  }
  const path = r.steps.filter((s) => s.scene === 'path')
  for (const s of path) assert.equal(s.active, s.id === 'tubuh' ? 'tubuh' : s.id, `${r.viewport}: langkah aktif ${s.id}`)
  for (const s of path) assert.equal(s.empty, null, `${r.viewport}: semua 9 langkah kini punya aset (${s.id})`)
  // Korteks: model acuan HRA yang benar-benar dimuat; tanpa WebGL viewer menyatakannya, bukan menampilkan tubuh.
  const cortex = path.find((s) => s.id === 'korteks')
  assert.deepEqual([cortex?.specimen, cortex?.status, cortex?.empty], ['region-kidney-cortex', r.webgl ? 'ready' : 'no-webgl', null], `${r.viewport}: korteks`)
  // Nefron: ilustrasi acuan 2D FTU HuBMAP HRA v1.3 (tampil dengan atau tanpa WebGL).
  const nephron = path.find((s) => s.id === 'nefron')
  assert.deepEqual([nephron?.specimen, nephron?.status, nephron?.empty], ['ftu-kidney-nephron', 'ready', null], `${r.viewport}: nefron`)
  // Sel ginjal: model acuan 3D podosit HuBMAP HRA v1.0; tanpa WebGL viewer menyatakannya.
  const cell = path.find((s) => s.id === 'sel')
  assert.deepEqual([cell?.specimen, cell?.status, cell?.empty], ['cell-podocyte-hra', r.webgl ? 'ready' : 'no-webgl', null], `${r.viewport}: sel`)
  // Jaringan ginjal: spesimen OpenOrganelle jrc_mus-kidney-3; tanpa WebGL viewer menyatakannya.
  const tissue = path.find((s) => s.id === 'jaringan')
  assert.deepEqual([tissue?.specimen, tissue?.status, tissue?.empty], ['tissue-kidney', r.webgl ? 'ready' : 'no-webgl', null], `${r.viewport}: jaringan`)
  assert.deepEqual(r.clippedLabels, [], `${r.viewport}: label terpotong`)
  assert.deepEqual(r.backToBody, { level: 'body', pathPanel: 0 }, `${r.viewport}: kembali ke seluruh tubuh`)
}
const byInput = presses.reduce((acc, p) => ({ ...acc, [p.input]: (acc[p.input] ?? 0) + 1 }), {})
assert.ok(byInput.touch > 0 && byInput.mouse > 0, 'the path is pressed by touch on the phone and by mouse on desktop')
console.log(JSON.stringify({ runs: evidence.length, output: OUT, presses: byInput }))
