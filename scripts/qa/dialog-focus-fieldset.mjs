// Real browser component fixture: a disabled fieldset must not mask the last
// enabled tab stop. Uses the actual shared hook, no app data or API requests.
import { build } from 'esbuild'
import { formLabelAudit } from './visual-first-form-label.mjs'

const entry = `
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useModalFocus, tabStops } from './src/shared/hooks/useModalFocus'
function App() {
  const [open, setOpen] = useState(false)
  const ref = useModalFocus(open, () => setOpen(false))
  return <><button id="opener" onClick={() => setOpen(true)}>Open</button>
    {open && <div id="dialog" role="dialog" aria-label="Synthetic modal" ref={ref}>
      <button id="first">First</button>
      <fieldset disabled>
        <legend><button id="legend">Legend remains enabled</button></legend>
        <button id="disabled">Disabled descendant</button>
      </fieldset>
    </div>}
    <button id="outside">Outside</button></>
}
createRoot(document.getElementById('root')).render(<App/>)
window.fixtureTabStops = () => tabStops(document.getElementById('dialog')).map(element => element.id)
`

export async function fieldsetFocusAudit(browser) {
  const bundled = await build({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true, format: 'iife', platform: 'browser', write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const results = []
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    const screen = viewport.width === 390 ? 'mobile-390x844' : 'desktop-1440x900'
    const problems = []
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
    try {
      await page.setContent('<div id="root"></div>')
      await page.addScriptTag({ content: bundled.outputFiles[0].text })
      await page.locator('#opener').focus()
      await page.keyboard.press('Enter')
      await page.locator('#dialog').waitFor()
      const focused = () => page.evaluate(() => document.activeElement?.id)
      const expectFocus = async (expected, step) => {
        const actual = await focused()
        if (actual !== expected) problems.push(`${step}: expected ${expected}, got ${actual || '(none)'}`)
      }
      await expectFocus('dialog', 'opening focus')
      const stops = await page.evaluate(() => window.fixtureTabStops())
      if (stops.join(',') !== 'first,legend') problems.push('fieldset tab stops must be first and legend only')
      for (const [key, expected, step] of [
        ['Tab', 'first', 'first Tab'],
        ['Tab', 'legend', 'first-legend exception'],
        ['Tab', 'first', 'forward wrap'],
        ['Shift+Tab', 'legend', 'reverse wrap'],
      ]) {
        await page.keyboard.press(key)
        await expectFocus(expected, step)
      }
      // Focus the enabled control before checking Esc, even if a prior step failed.
      await page.locator('#legend').focus()
      await page.keyboard.press('Escape')
      await page.locator('#dialog').waitFor({ state: 'detached' })
      await expectFocus('opener', 'restore focus')
    } catch {
      problems.push('fieldset fixture could not complete')
    } finally {
      await page.close()
    }
    results.push({ screen, dialog: 'Disabled fieldset fixture', problems })
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${screen} Disabled fieldset fixture`)
  }
  // Keep both real control fixtures under the existing non-sabotage gate.
  return [...results, ...await formLabelAudit(browser)]
}
