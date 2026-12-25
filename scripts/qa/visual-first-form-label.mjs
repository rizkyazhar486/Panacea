// F2: browser regression for the real visual-first DOM enhancer. Native labels
// and custom control text must keep their own accessible name and activation;
// standalone explanatory prose must retain its interpretation action.
import { fileURLToPath } from 'node:url'
const runtime = fileURLToPath(new URL('../../public/ui-iterations/panacea-visual-first-v43.js', import.meta.url))
const label = 'I declare that I hold distribution rights for this manuscript'
const switchLabel = 'Enable the synthetic accessibility preference for this device only'
const html = `<main><button id="before">Before</button>
<label><input type="checkbox" id="rights"><span id="rights-text">${label}</span></label>
<button id="after">After</button>
<div id="switch" role="switch" tabindex="0" aria-checked="false"><span id="switch-text">${switchLabel}</span></div>
<p id="prose">This explanatory paragraph is intentionally long enough to remain available for context interpretation.</p></main>`

export async function formLabelAudit(browser) {
  const results = []
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const screen = viewport.width === 390 ? 'mobile-390x844' : 'desktop-1440x900'
    const problems = []
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    try {
      await page.setContent('<style>label{display:flex;align-items:center}#rights-text,#switch-text{display:inline-block;width:min(260px,70vw);min-height:44px}#prose{min-height:44px}button,input{min-height:44px}</style><div id="root"></div>')
      await page.addScriptTag({ path: runtime })
      await page.locator('#root').evaluate((root, markup) => { root.innerHTML = markup }, html)
      // Positive control: the real enhancer must have run.
      await page.locator('#prose[data-pmd-has-context="true"]').waitFor({ state: 'attached', timeout: 5000 })
      if (await page.getByRole('checkbox', { name: label, exact: true }).count() !== 1) problems.push('native consent accessible name changed')
      if (await page.getByRole('switch', { name: switchLabel, exact: true }).count() !== 1) problems.push('custom control accessible name changed')
      if (await page.locator('#rights-text[data-pmd-has-context],#switch-text[data-pmd-has-context]').count()) problems.push('control text became a nested context action')
      await page.locator('#before').focus()
      await page.keyboard.press('Tab')
      if (await page.evaluate(() => document.activeElement?.id) !== 'rights') problems.push('Tab missed checkbox')
      await page.keyboard.press('Space')
      if (!(await page.locator('#rights').isChecked())) problems.push('Space did not activate checkbox')
      await page.keyboard.press('Tab')
      if (await page.evaluate(() => document.activeElement?.id) !== 'after') problems.push('label introduced extra tab stop')
      const hit = async id => {
        const point = await page.locator('#' + id).evaluate(el => {
          for (const rect of el.getClientRects()) {
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
            if (rect.width > 0 && rect.height > 0 && el.contains(document.elementFromPoint(x, y))) return { x, y, visible: true }
          }
          return { visible: false }
        })
        if (!point.visible) throw Error(id + ' is not a visible pointer target')
        await page.mouse.click(point.x, point.y)
      }
      await hit('rights-text')
      if (await page.locator('#rights').isChecked()) problems.push('label click did not toggle checkbox')
      if (await page.locator('#pmd-context-dialog[open]').count()) {
        problems.push('label click opened unrelated interpretation dialog')
        await page.locator('#pmd-context-dialog').evaluate(el => el.close())
      }
      await hit('prose')
      if (!(await page.getByRole('dialog', { name: 'Interpretation' }).isVisible())) problems.push('standalone interpretation no longer works')
    } catch (error) {
      problems.push(`not measured: ${String(error?.message ?? error).split('\n')[0]}`)
    } finally { await page.close() }
    results.push({ screen, dialog: 'Visual-first control labels', problems })
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${screen} Visual-first control labels${problems.map(p => `\n       ${p}`).join('')}`)
  }
  return results
}
