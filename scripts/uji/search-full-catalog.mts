// Universal search (blueprint P1): every feature in the catalog that Home's command deck opens must also be
// findable from the Cmd-K search, hub labels must still win, and hidden features stay hidden.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FITUR_DARI_HUB } from '../../src/lib/katalogFitur.ts'
import { NAV_UNTUK_PENGATURAN } from '../../src/data/navPengaturan.ts'
import { buildFeatureIndex } from '../../src/lib/navigation/searchIndex.ts'

const full = buildFeatureIndex(NAV_UNTUK_PENGATURAN, FITUR_DARI_HUB, [], new Set())
const routes = new Set(full.map((h) => h.to))
const missing = FITUR_DARI_HUB.filter((f) => !routes.has(f.to)).map((f) => f.to)
assert.deepEqual(missing, [], `catalog features missing from search: ${missing.join(' ')}`)

const grace = full.find((h) => h.to === '/grace-score')
assert.ok(grace, 'GRACE score must be findable from search')

const nav = [{ to: '/x', label: '🩺 Nav X', group: 'G' }]
const cat = [{ to: '/x', nama: 'Cat X', apa: 'purpose words', kw: 'alpha', grup: 'C' }, { to: '/y', nama: 'Cat Y', apa: 'why', kw: 'beta', grup: 'C' }]
const hubs = [{ grup: 'Hub', tools: [{ to: '/y', name: 'Hub Y', kw: 'gamma' }] }]
const idx = buildFeatureIndex(nav, cat, hubs, new Set())
const by = (to: string) => idx.find((h) => h.to === to)!
assert.equal(by('/x').label, 'Nav X', 'nav label wins over catalog name and loses its emoji prefix')
assert.match(by('/x').kw ?? '', /alpha/, 'catalog keywords make a nav entry findable by purpose')
assert.equal(by('/y').label, 'Hub Y', 'hub label wins over catalog name')
assert.match(by('/y').kw ?? '', /gamma[\s\S]*beta|beta[\s\S]*gamma/, 'hub keeps the catalog keywords too')

assert.equal(buildFeatureIndex(nav, cat, hubs, new Set(['/y'])).some((h) => h.to === '/y'), false, 'hidden features stay out of search')

const search = readFileSync(new URL('../../src/components/layout/PencarianGlobal.tsx', import.meta.url), 'utf8')
assert.match(search, /import\('\.\.\/\.\.\/lib\/katalogFitur'\)/, 'search no longer loads the feature catalog')
console.log(`search-full-catalog: ok (${routes.size} routes indexed without hubs)`)
