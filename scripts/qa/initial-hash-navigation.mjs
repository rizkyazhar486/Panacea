// Reproduce a history traversal while the first page commits, before a user
// could interact. The address and the rendered route must converge without reload.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(), loader: 'tsx',
    contents: `
      import { useLayoutEffect } from 'react'
      import { createRoot } from 'react-dom/client'
      import { Route, useLocation } from 'react-router-dom'
      import { AppRoutes, StartupRouter } from './src/app/AppRoutes'
      function Page() {
        const {pathname, search} = useLocation()
        useLayoutEffect(() => {
          if (window.location.hash === '#/') {
            history.pushState({idx: 1}, '', '#/clinical/patients?view=list')
            window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
          }
        }, [])
        return <output>{pathname + search}</output>
      }
      createRoot(document.getElementById('root')).render(
        <StartupRouter><AppRoutes>
          <Route path="/" element={<Page />} />
          <Route path="/clinical/patients" element={<Page />} />
          <Route path="/record/:id" element={<Page />} />
        </AppRoutes></StartupRouter>
      )
    `,
  },
  jsx: 'automatic', bundle: true, write: false, define: { 'process.env.NODE_ENV': '"production"' },
})
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage()
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }))
  await page.goto('http://localhost/#/')
  await page.addScriptTag({ content: outputFiles[0].text })
  const check = async route => {
    await page.waitForFunction(value => document.querySelector('output')?.textContent === value, route, {timeout: 5000})
    assert.equal(new URL(page.url()).hash, '#' + route)
  }
  await check('/clinical/patients?view=list')
  await page.goto('http://localhost/#/record/17')
  await check('/record/17')
  await page.goBack()
  await check('/clinical/patients?view=list')
  console.log('Initial navigation, dynamic fallback and Back passed')
} finally {
  await browser.close()
}
