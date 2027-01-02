// Keyboard behaviour of modal dialogs in the real app (F2): the part keyboard-audit.mjs does not cover.
// For each dialog, on a phone and a desktop screen, using the keyboard only:
//   1. Enter on its button opens it and focus moves inside;
//   2. 8 × Shift+Tab (backwards past its first control) and 40 × Tab never leave it;
//   3. Escape closes it and focus is back on the button that opened it.
//   3b. For a dialog marked `dropdown`, Escape inside an open dropdown closes the dropdown ONLY
//       and leaves the dialog open, so nothing typed in the dialog is lost.
// Not a screen-reader test and not a replacement for manual review.
//   node scripts/qa/dialog-focus-audit.mjs        (same env as keyboard-audit.mjs)
//   QA_SABOTASE=1 swallows the Tab key before the app sees it, so the run has to fail: proof that step 2 can fail.
import { writeFileSync } from 'node:fs'
import { fieldsetFocusAudit } from './dialog-focus-fieldset.mjs'
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const SABOTAGE = process.env.QA_SABOTASE === '1'

const DIALOGS = [
  { route: '#/harian', button: /^Notifications/, dialog: 'Notifications' },
  { route: '#/harian', button: 'Search features, people, or hashtags', dialog: 'Search' },
  // The header button for Eden is desktop and tablet only by design (Shell.tsx); a phone reaches the same panel from the menu.
  { route: '#/harian', button: 'Open Eden AI assistant', dialog: 'Eden AI assistant', only: 'desktop-1440x900' },
  { route: '#/clubs', button: /HOST$/, dialog: 'Host a meet', dropdown: true },
]
const SCREENS = [{ name: 'mobile-390x844', width: 390, height: 844 }, { name: 'desktop-1440x900', width: 1440, height: 900 }]

const email = 'dialog-focus-audit@example.com'
const login = await (await fetch(API + '/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, role: 'pasien', name: 'Dialog Audit' }) })).json()
const session = JSON.stringify({ loginAt: Date.now(), account: { email, name: 'Dialog Audit', role: 'pasien', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } })

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
const results = []
try {
  if (!SABOTAGE) results.push(...await fieldsetFocusAudit(browser))
  for (const screen of SABOTAGE ? SCREENS.slice(1) : SCREENS) {
    const ctx = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, colorScheme: 'light', reducedMotion: 'reduce' })
    await ctx.addInitScript(([s, t, sabotage]) => {
      localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t)
      localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1'); localStorage.setItem('pmd-theme', 'light')
      if (sabotage) window.addEventListener('keydown', (e) => { if (e.key === 'Tab') e.stopImmediatePropagation() }, true)
    }, [session, login.token, SABOTAGE])
    const page = await ctx.newPage()
    for (const item of DIALOGS.filter((d) => !d.only || d.only === screen.name)) {
      const problems = []
      try {
        await page.goto(APP + item.route, { waitUntil: 'domcontentloaded', timeout: 120000 })
        const button = page.getByRole('button', { name: item.button }).first()
        await button.waitFor({ timeout: 60000 })
        await page.waitForTimeout(1200)
        const opener = await button.elementHandle()
        await opener.focus()
        await page.keyboard.press('Enter')
        const dialog = await page.getByRole('dialog', { name: item.dialog, exact: true }).elementHandle({ timeout: 30000 })
        const inside = () => dialog.evaluate((d) => d.contains(document.activeElement))
        const where = () => page.evaluate(() => { const a = document.activeElement; return `${a?.tagName} "${(a?.getAttribute('aria-label') || a?.textContent || '').trim().slice(0, 40)}"` })
        await page.waitForTimeout(300)
        if (!(await inside())) problems.push(`focus did not move into the dialog: ${await where()}`)
        for (const [key, times] of [['Shift+Tab', 8], ['Tab', 40]]) {
          for (let i = 1; i <= times; i++) {
            await page.keyboard.press(key)
            if (!(await inside())) { problems.push(`${key} #${i} left the dialog: ${await where()}`); break }
          }
        }
        if (item.dropdown && !SABOTAGE) {
          const combo = page.getByRole('dialog', { name: item.dialog, exact: true }).getByRole('combobox').first()
          await combo.waitFor({ timeout: 30000 })
          await combo.focus()
          await page.keyboard.press('Enter')
          await page.waitForTimeout(300)
          if ((await combo.getAttribute('aria-expanded')) !== 'true') problems.push('the dropdown did not open on Enter')
          else {
            await page.keyboard.press('Escape')
            await page.waitForTimeout(300)
            if ((await combo.getAttribute('aria-expanded')) === 'true') problems.push('Escape did not close the dropdown')
            if (!(await dialog.evaluate((d) => d.isConnected))) problems.push('Escape in the dropdown closed the whole dialog')
          }
        }
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
        if (await dialog.evaluate((d) => d.isConnected)) problems.push('Escape did not close the dialog')
        else if (!(await opener.evaluate((b) => b === document.activeElement))) problems.push(`focus did not return to the button that opened it: ${await where()}`)
      } catch (e) {
        problems.push(`not measured: ${String(e?.message ?? e).split('\n')[0]}`)
      }
      results.push({ screen: screen.name, dialog: item.dialog, problems })
      console.log(`${problems.length ? 'FAIL' : 'ok  '} ${screen.name} ${item.dialog}${problems.map((p) => `\n       ${p}`).join('')}`)
    }
    await ctx.close()
  }
} finally { await browser.close() }

if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify({ measuredAt: new Date().toISOString(), sabotage: SABOTAGE, results }, null, 1))
const failed = results.filter((r) => r.problems.length)
if (SABOTAGE) {
  // Every dialog has to be caught by step 2 itself; a run that broke for another reason proves nothing.
  const caught = results.filter((r) => r.problems.some((p) => /^(Shift\+)?Tab #\d+ left the dialog/.test(p)))
  if (caught.length !== results.length) { console.error(`dialog-focus-audit negative control FAILED: only ${caught.length} of ${results.length} dialogs were caught`); process.exitCode = 1 }
} else if (failed.length) { console.error(`dialog-focus-audit FAILED: ${failed.length} of ${results.length}`); process.exitCode = 1 }
