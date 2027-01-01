// A person who may not do a doctor-only step is told why and who can, in words that fit their account. Renders the real
// component; only the store and the API are replaced.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'esbuild'

const root = fileURLToPath(new URL('../../', import.meta.url))
const stubs: Plugin = {
  name: 'stubs',
  setup(b) {
    b.onResolve({ filter: /lib\/(api|store)$/ }, (a) => ({ path: a.path.endsWith('api') ? 'api' : 'store', namespace: 'stub' }))
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ loader: 'js', contents: a.path === 'api'
      ? 'export const backendEnabled = true; export const api = {}'
      : 'export const useStore = () => ({ account: globalThis.__account })' }))
  },
}
const out = await build({
  absWorkingDir: root, bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', plugins: [stubs], logLevel: 'silent',
  stdin: { resolveDir: root, loader: 'tsx', contents: `import { renderToStaticMarkup } from 'react-dom/server'
    import { VerifiedDoctorNote } from './src/components/clinical/VerifiedDoctorOnly'
    globalThis.__render = () => renderToStaticMarkup(<VerifiedDoctorNote step="send a second opinion" />)` },
})
const { createRequire } = await import('node:module')
new Function('require', 'module', 'exports', out.outputFiles[0].text)(createRequire(import.meta.url), { exports: {} }, {})
const g = globalThis as unknown as { __account: unknown; __render: () => string }
const note = (account: unknown) => { g.__account = account; return g.__render() }

for (const account of [{ role: 'owner' }, { role: 'dokter' }, { role: 'perawat' }, undefined]) {
  assert.match(note(account), /Only a doctor with a verified licence \(STR\) can send a second opinion\./)
}
assert.match(note({ role: 'owner' }), /owner account is not registered as a verified doctor/)
assert.match(note({ role: 'dokter', isOwner: true }), /owner account is not registered/, 'an owner who switched the view to doctor is still told about the owner account')
assert.match(note({ role: 'dokter' }), /still waiting for verification/)
assert.match(note({ role: 'perawat' }), /Ask a doctor on the care team/)
console.log('verified-doctor-note OK')
