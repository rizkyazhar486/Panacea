import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfigFromFile } from 'vite'

for (const mode of ['server', 'preview']) {
  test(mode + ' sends consultation and subscription requests to the same backend', async () => {
    const { config } = await loadConfigFromFile({ command: 'serve', mode: 'development', isPreview: mode === 'preview' })
    const proxy = config[mode].proxy
    const target = path => Object.entries(proxy).find(([key]) =>
      key.startsWith('^') ? new RegExp(key).test(path) : path.startsWith(key))?.[1].target
    for (const route of ['catalog', 'sessions', 'shared/example/teach-back']) {
      assert.equal(target('/api/visual-consult/' + route), 'http://127.0.0.1:8787')
    }
    assert.equal(target('/api/v1/demo'), 'http://127.0.0.1:4040')
    assert.equal(target('/api/subscriptions/me'), 'http://127.0.0.1:8787')
  })
}
