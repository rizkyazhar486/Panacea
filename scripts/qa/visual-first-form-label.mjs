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
      await page.locator('#pmd-context-dialog').evaluate(el => el.close())

      // Instrument native DOM reads only for this controlled subtree. Container
      // div/span nodes and excluded branches cannot be interpretation targets;
      // repeatedly reading their descendant text or walking the entire excluded
      // branch is wasted main-thread work. Keep a positive native action so a
      // disabled enhancer cannot pass the work-count assertions.
      await page.evaluate(() => {
        const counts = window.__visualFirstWork = { containerTextReads: 0, excludedScans: 0 }
        const text = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')
        Object.defineProperty(Node.prototype, 'textContent', {
          ...text,
          get() {
            if (this instanceof HTMLElement && this.hasAttribute('data-count-vf-container')) counts.containerTextReads++
            return text.get.call(this)
          },
        })
        const query = Element.prototype.querySelectorAll
        Element.prototype.querySelectorAll = function(selector, ...args) {
          if (this.hasAttribute('data-count-vf-excluded') && selector === 'p,li,dd,figcaption,span,div') counts.excludedScans++
          return query.call(this, selector, ...args)
        }
        const main = document.querySelector('main')
        const section = document.createElement('section')
        section.innerHTML = '<div data-count-vf-container><span data-count-vf-container><span id="vf-new-prose">A newly rendered explanatory sentence remains a contextual action after the widget updates.</span></span></div>'
        main.append(section)
        const exclusion = document.createElement('section')
        exclusion.setAttribute('data-pmd-unclamped', 'true')
        exclusion.setAttribute('data-count-vf-excluded', '')
        exclusion.innerHTML = '<div><p id="vf-excluded-prose">This lengthy paragraph deliberately opts out of the interpretation enhancement.</p></div>'
        main.append(exclusion)
      })
      await page.locator('#vf-new-prose[data-pmd-has-context="true"]').waitFor({ state: 'attached' })
      const work = await page.evaluate(() => ({ ...window.__visualFirstWork }))
      if (work.containerTextReads !== 0) problems.push('ineligible container text reads: ' + work.containerTextReads)
      if (work.excludedScans !== 0) problems.push('excluded subtree scans: ' + work.excludedScans)
      if (await page.locator('#vf-excluded-prose[data-pmd-has-context]').count()) problems.push('opt-out prose acquired a context action')
      // Reparenting from an excluded control branch into ordinary prose
      // must trigger the existing mutation-based enhancement, exactly once.
      await page.evaluate(() => {
        const control = document.createElement('div')
        control.setAttribute('role', 'button')
        control.innerHTML = '<span id="vf-moved">This explanatory text starts inside an excluded control.</span>'
        document.querySelector('main').append(control)
      })
      if (await page.locator('#vf-moved[data-pmd-has-context]').count()) problems.push('excluded control acquired a nested action')
      await page.locator('#vf-moved').evaluate(el => document.querySelector('main').append(el))
      await page.locator('#vf-moved[data-pmd-has-context="true"]').waitFor({ state: 'attached' })
      if (await page.locator('#vf-moved').getAttribute('tabindex') !== '0') problems.push('reparented context action missing keyboard target')

      await page.locator('#vf-new-prose').evaluate(el => { el.textContent = 'Fresh, current explanatory text remains the source of the context dialog.' })
      await page.locator('#vf-new-prose').focus()
      await page.keyboard.press('Enter')
      if (await page.locator('#pmd-context-dialog .pmd-context-copy').textContent() !== 'Fresh, current explanatory text remains the source of the context dialog.') problems.push('context did not use updated text')
    } catch (error) {
      problems.push(`not measured: ${String(error?.message ?? error).split('\n')[0]}`)
    } finally { await page.close() }
    results.push({ screen, dialog: 'Visual-first control labels', problems })
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${screen} Visual-first control labels${problems.map(p => `\n       ${p}`).join('')}`)
  }
  return results
}
