import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WIDGETS } from '../../src/lib/homeWidgets.ts'
import { WIDGET_ROUTE_GROUPS } from '../../src/domains/dashboard/widgetRouteGroups.gen.ts'
import { rupa } from '../../src/lib/kategoriRupa.ts'
import { NAV_UNTUK_PENGATURAN } from '../../src/data/navPengaturan.ts'
const runtime = readFileSync(new URL('../../src/lib/warnaRute.ts', import.meta.url), 'utf8')
assert.doesNotMatch(runtime, /from\s+['"]\.\/homeWidgets['"]/, 'route colours must not load full widget cards into the initial shell')
const { rupaRute } = await import('../../src/lib/warnaRute.ts')
const projected = [...new Map(WIDGETS.map(w => [w.ke.split('?')[0], w.kategori]))]
assert.deepEqual(WIDGET_ROUTE_GROUPS, projected, 'Regenerate the widget route groups projection from its canonical source')
// The real menu is registered by Shell at module startup. Populate a synthetic menu before the first lookup.
const overlap = projected.find(([, group]) => group !== 'Home')!
NAV_UNTUK_PENGATURAN.push({ to: overlap[0], group: 'Home', label: 'Synthetic overlap', roles: ['pasien'] }, { to: '/synthetic-menu-only', group: 'Training', label: 'Synthetic menu', roles: ['pasien'] })
for (const [route, group] of projected) {
  assert.deepEqual(rupaRute(route), rupa(group), `Widget group precedence for ${route}`)
  if (route !== '/') assert.deepEqual(rupaRute(`${route}/synthetic-child`), rupa(group), `Nested route inherits ${route}`)
}
const menu = new Map(NAV_UNTUK_PENGATURAN.map(n => [n.to, n.group]))
const widgets = new Map(projected)
for (const [route, group] of menu) assert.deepEqual(rupaRute(route), rupa(widgets.get(route) ?? group), `Widget then menu precedence for ${route}`)
assert.deepEqual(rupaRute('/synthetic-unknown-route'), rupa('Home'), 'Unknown route fallback remains Home until catalogue loads')
console.log(`Widget route group parity: ${projected.length} canonical routes, ${menu.size} menu routes, nested fallback, no full catalogue import`)
