// Derive the tiny route-colour projection from the canonical Home widget catalogue.
// Run with Node 24: node --experimental-transform-types scripts/bangun/gen-widget-route-groups.mts
import { readFileSync, writeFileSync } from 'node:fs'
import { WIDGETS } from '../../src/lib/homeWidgets.ts'
const output = new URL('../../src/domains/dashboard/widgetRouteGroups.gen.ts', import.meta.url)
const entries = [...new Map(WIDGETS.map(w => [w.ke.split('?')[0], w.kategori]))]
const source = [
  '// GENERATED from homeWidgets.ts — never edit by hand.',
  '// Regenerate: node --experimental-transform-types scripts/bangun/gen-widget-route-groups.mts',
  'export const WIDGET_ROUTE_GROUPS: ReadonlyArray<readonly [string, string]> = [',
  ...entries.map(([route, group]) => `  [${JSON.stringify(route)}, ${JSON.stringify(group)}],`),
  ']', '',
].join('\n')
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== source) throw new Error('Widget route groups are stale: regenerate from homeWidgets.ts')
} else writeFileSync(output, source)
