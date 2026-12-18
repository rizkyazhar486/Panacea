// Universal search (blueprint P1): one index for the floating Cmd-K search that
// covers the shell nav, the full feature catalog and the hub tool lists, so a
// feature that Home's command deck can open is also findable from search.
// Order of precedence for a route's label: hub tool name > nav label > catalog name.
import type { Fitur } from '../katalogFitur'

export interface FeatureHit { to: string; label: string; grup: string; kw?: string; desc?: string }
export interface NavItem { to: string; label: string; group: string }
export interface HubTool { to: string; name: string; kw?: string }
export interface HubGroupSource { grup: string; tools: readonly HubTool[] }

export function buildFeatureIndex(
  nav: readonly NavItem[],
  catalog: readonly Fitur[],
  hubs: readonly HubGroupSource[],
  hidden: ReadonlySet<string>,
): FeatureHit[] {
  const map = new Map<string, FeatureHit>()
  for (const n of nav) {
    if (hidden.has(n.to)) continue
    map.set(n.to, { to: n.to, label: n.label.replace(/^[^\p{L}\p{N}]+/u, '').trim(), grup: n.group })
  }
  for (const f of catalog) {
    if (hidden.has(f.to)) continue
    const known = map.get(f.to)
    if (known) {
      // Nav keeps its label, but the catalog's words make it findable by purpose.
      known.kw = [known.kw, f.kw, f.apa].filter(Boolean).join(' ')
      known.desc ??= f.apa
      continue
    }
    map.set(f.to, { to: f.to, label: f.nama, grup: f.grup, kw: `${f.kw} ${f.apa}`, desc: f.apa })
  }
  for (const hub of hubs) {
    for (const t of hub.tools) {
      if (hidden.has(t.to)) continue
      const prev = map.get(t.to)
      // Hub labels are more descriptive than menu labels, so they win.
      map.set(t.to, { to: t.to, label: t.name, grup: hub.grup, kw: [t.kw, prev?.kw].filter(Boolean).join(' ') || undefined, desc: prev?.desc })
    }
  }
  return [...map.values()]
}
