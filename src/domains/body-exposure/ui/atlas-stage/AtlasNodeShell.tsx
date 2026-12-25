// The atlas as places, laid over the one 3D stage the way the Human Atlas reference lays them out: Back and Whole
// body at the top, a list of related places on the left, a Key facts card on the right, and a search dialog on
// Ctrl K or "/". On a phone the list becomes an Explore menu and the facts move into the bottom sheet.
//
// Everything shown comes from the graph (engine/atlas-graph) and the data it reads: a structure's text is its cited
// explanation, a system's text is its first sourced physiology mechanism, a step below the kidney says what is and
// is not drawn. Where nothing sourced exists, the card says so.

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  BODY_NODE_ID, atlasGraph, childrenOf, leadSentences, nextAfter, relatedTo, searchNodes, type AtlasNode,
} from '../../engine/atlas-graph/atlasGraph'
import { sourceOf } from '../../data/anatomyExplanations'
import type { PhysiologyMechanism } from '../../engine/system-physiology/physiologySources'
import { SystemGlyph } from '../SystemGlyph'
import { ATLAS_LAYERS } from '../../engine/atlasHomeConfig'
import { TONE, TOUCH, glass } from './stageTokens'

/** The reference's copper accent and serif title, on the stage's dark glass. */
const COPPER = '#e0a476'
const SERIF = "'Newsreader', ui-serif, Georgia, 'Times New Roman', serif"

const pill: CSSProperties = {
  ...glass, minHeight: 36, borderRadius: 9999, padding: '0 14px', color: TONE.text, fontSize: 13, fontWeight: 700,
  cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
}
const listButton: CSSProperties = {
  width: '100%', minHeight: 40, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', border: 'none',
  borderRadius: 10, background: 'transparent', color: TONE.text, fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer',
}

export interface AtlasNodeNavProps {
  node: AtlasNode
  onGo: (id: string) => void
}

/** Back (to the parent place) and Whole body; hidden at the whole body, where there is nowhere to go back to. */
export function AtlasNodeBar({ node, onGo, onBack }: AtlasNodeNavProps & { onBack: () => void }) {
  if (node.id === BODY_NODE_ID) return null
  return (
    <div data-atlas-node-bar style={{ display: 'flex', gap: 6 }}>
      <button type="button" className="as-focus as-hover as-fade" style={pill} onClick={onBack} aria-label="Back">
        <span aria-hidden>‹</span> Back
      </button>
      <button type="button" className="as-focus as-hover as-fade" style={pill} onClick={() => onGo(BODY_NODE_ID)}>Whole body</button>
    </div>
  )
}

function NodeRow({ node, onGo }: { node: AtlasNode; onGo: (id: string) => void }) {
  return (
    <li>
      <button type="button" data-atlas-node-link={node.id} className="as-focus as-hover as-fade" style={listButton} onClick={() => onGo(node.id)}>
        {node.kind === 'system' && node.systems[0] && <span aria-hidden style={{ color: COPPER, display: 'inline-flex' }}><SystemGlyph system={node.systems[0]} size={20} /></span>}
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.title}</span>
      </button>
    </li>
  )
}

/**
 * The left column. At the whole body it is the systems rail (every system, none hidden); elsewhere it is
 * "Related structures": what lies inside this place, then its neighbours, eight at most, and how many more.
 */
export function AtlasNodeList({ node, onGo }: AtlasNodeNavProps) {
  const graph = atlasGraph()
  const atBody = node.id === BODY_NODE_ID
  const related = useMemo(() => (atBody ? { items: childrenOf(BODY_NODE_ID), more: 0 } : relatedTo(node.id)), [atBody, node.id])
  const parent = node.parent ? graph.nodes.get(node.parent) : null
  const headingId = useId()
  return (
    <nav aria-labelledby={headingId} data-atlas-node-list={node.id} style={{ ...glass, padding: 10, width: 236, maxHeight: '100%', overflowY: 'auto' }} className="as-panel-scroll">
      <div id={headingId} style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.faint, padding: '2px 10px 6px' }}>
        {atBody ? 'Body systems' : 'Related structures'}
      </div>
      {related.items.length === 0 ? (
        <p style={{ margin: '4px 10px 8px', fontSize: 12, lineHeight: 1.5, color: TONE.dim }}>
          No structure in this system has a cited page yet, so none is listed.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {related.items.map((item) => <NodeRow key={item.id} node={item} onGo={onGo} />)}
        </ul>
      )}
      {related.more > 0 && <p style={{ margin: '4px 10px', fontSize: 12, color: TONE.faint }}>{related.more} more · search to find them</p>}
      {parent && (
        <button type="button" className="as-focus as-hover as-fade" style={{ ...listButton, color: COPPER, marginTop: 4 }} onClick={() => onGo(parent.id)}>
          <span aria-hidden>↑</span> {parent.title}
        </button>
      )}
    </nav>
  )
}

/** Phone: the same list behind one "Explore" button, so the body keeps the screen. */
export function AtlasExploreMenu({ node, onGo }: AtlasNodeNavProps) {
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [node.id])
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" data-atlas-explore aria-expanded={open} className="as-focus as-fade" style={{ ...pill, minHeight: TOUCH }} onClick={() => setOpen((o) => !o)}>
        Explore <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: TOUCH + 6, left: 0, zIndex: 5, maxHeight: 320, display: 'flex' }}>
          <AtlasNodeList node={node} onGo={(id) => { setOpen(false); onGo(id) }} />
        </div>
      )}
    </div>
  )
}

type SystemText = { status: 'loading' } | { status: 'none' } | { status: 'ready'; mechanism: PhysiologyMechanism }

/** A system's first sourced mechanism, loaded with the physiology catalog only when a system place is opened. */
function useSystemText(node: AtlasNode): SystemText | null {
  const [text, setText] = useState<SystemText | null>(null)
  const system = node.kind === 'system' || node.kind === 'organ' ? node.systems[0] : undefined
  useEffect(() => {
    if (!system) { setText(null); return }
    let alive = true
    setText({ status: 'loading' })
    Promise.all([import('../../engine/system-physiology/physiologyCatalog'), import('../../engine/system-physiology/systemPhysiology')])
      .then(([catalog, physiology]) => {
        if (!alive) return
        const plan = physiology.planSystemPhysiology(system, catalog.defaultPhysiologyCatalog())
        const mechanism = plan.ok ? plan.view.mechanisms.find((m) => m.summary.length > 0 && m.citations.length > 0) : undefined
        setText(mechanism ? { status: 'ready', mechanism } : { status: 'none' })
      })
      .catch(() => { if (alive) setText({ status: 'none' }) })
    return () => { alive = false }
  }, [system])
  return text
}

const sourceLink: CSSProperties = { color: TONE.ref, textDecoration: 'none' }

export interface AtlasKeyFactsProps extends AtlasNodeNavProps {
  /** Opens the system's physiology in the inspector. */
  onPhysiology?: (node: AtlasNode) => void
  /** Phone: the card sits in the sheet, so it drops its own glass. */
  inline?: boolean
}

/** The right-hand card: eyebrow, serif title, two sentences, Read more, Sources, and one place to go next. */
export function AtlasKeyFacts({ node, onGo, onPhysiology, inline = false }: AtlasKeyFactsProps) {
  const [expanded, setExpanded] = useState(false)
  const [showSources, setShowSources] = useState(false)
  useEffect(() => { setExpanded(false); setShowSources(false) }, [node.id])
  const systemText = useSystemText(node)
  const next = nextAfter(node.id)
  const graph = atlasGraph()
  const structureCount = node.kind === 'body' ? graph.order.filter((id) => graph.nodes.get(id)!.kind === 'structure').length : 0
  const systemCount = node.kind === 'body' ? childrenOf(BODY_NODE_ID).length : 0

  let body: string
  let full: string | null = null
  let sources: { key: string; label: string; href?: string }[] = []
  let status: string | null = null
  if (node.explanation) {
    body = leadSentences(node.explanation.paragraph)
    full = node.explanation.paragraph !== body ? node.explanation.paragraph : null
    sources = node.explanation.cites.map((cite, i) => {
      const src = sourceOf(cite)
      return { key: `${src.id}-${i}`, label: `${src.title}${cite.section ? `, ${cite.section}` : ''} (${src.year})`, href: src.url }
    })
    status = 'Reference knowledge. Citations are not yet page-checked by a doctor.'
  } else if (node.step) {
    body = node.step.note
    sources = node.step.ontology.map((o) => ({ key: o.id, label: `${o.id} · ${o.label}` }))
    status = node.step.status === 'tersedia' ? 'Shown on the stage from an open, licensed source.' : 'Empty on purpose: no licensed geometry for this level yet.'
  } else if (node.organ) {
    const layer = ATLAS_LAYERS.find((l) => l.id === node.organ!.layer)
    body = node.action.kind === 'structure'
      ? `${node.organ.parts} named ${node.organ.parts === 1 ? 'part' : 'parts'} in the ${layer?.short ?? node.organ.layer} layer of the atlas model (Z-Anatomy, CC BY-SA 4.0). The highlighted mesh is “${node.action.mesh}”.`
      : 'The shipped atlas model has no mesh for this organ (its reproductive organs are male), so nothing is drawn for it. The stage opens the system’s depth instead.'
    status = 'No cited page for this structure yet; the system physiology below is cited.'
  } else if (node.kind === 'system') {
    if (systemText?.status === 'ready') {
      body = systemText.mechanism.summary.slice(0, 2).join(' ')
      sources = systemText.mechanism.citations.map((c) => ({ key: c.id, label: `${c.kind === 'pubmed' ? 'PMID' : 'NCBI Bookshelf'} ${c.id}${c.note ? ` · ${c.note}` : ''}`, href: c.url }))
      status = systemText.mechanism.label
    } else body = systemText?.status === 'none' ? 'No sourced physiology summary for this system yet.' : 'Loading this system’s sourced physiology…'
  } else {
    body = `${systemCount} body systems and ${structureCount} structures with cited pages. Click a part to explore, zoom in for a closer look, or press / to search.`
  }

  return (
    <article data-atlas-key-facts={node.id} aria-label="Key facts" style={inline ? { padding: '4px 0' } : { ...glass, padding: 16, width: 300 }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: COPPER }}>{node.eyebrow}</div>
      <h3 style={{ margin: '4px 0 0', fontFamily: SERIF, fontSize: 26, lineHeight: 1.15, fontWeight: 500, color: TONE.text }}>{node.title}</h3>
      <p data-atlas-facts-text style={{ margin: '10px 0 0', fontSize: 14, lineHeight: 1.55, color: TONE.dim }}>{expanded && full ? full : body}</p>
      {status && <p style={{ margin: '8px 0 0', fontSize: 11, lineHeight: 1.45, color: TONE.faint }}>{status}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 10, fontSize: 12, fontWeight: 700 }}>
        {full && <button type="button" className="as-focus" style={{ ...sourceLink, background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => setExpanded((e) => !e)}>{expanded ? 'Read less' : 'Read more'}</button>}
        {sources.length > 0 && <button type="button" aria-expanded={showSources} className="as-focus" style={{ ...sourceLink, background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => setShowSources((s) => !s)}>Sources ({sources.length})</button>}
        {node.kind === 'system' && onPhysiology && <button type="button" className="as-focus" style={{ ...sourceLink, background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => onPhysiology(node)}>Open physiology</button>}
      </div>
      {showSources && (
        <ol data-atlas-sources style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.5, color: TONE.dim }}>
          {sources.map((s) => <li key={s.key}>{s.href ? <a href={s.href} target="_blank" rel="noreferrer noopener" style={sourceLink}>{s.label}</a> : s.label}</li>)}
        </ol>
      )}
      {node.kind === 'organ' && systemText?.status === 'ready' && (
        <section aria-label="How the system works" style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${TONE.line}` }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.faint }}>{systemText.mechanism.label}</div>
          <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.5, color: TONE.dim }}>{systemText.mechanism.summary.slice(0, 2).join(' ')}</p>
          <ol style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.5 }}>
            {systemText.mechanism.citations.map((c) => <li key={c.id}><a href={c.url} target="_blank" rel="noreferrer noopener" style={sourceLink}>{c.kind === 'pubmed' ? 'PMID' : 'NCBI Bookshelf'} {c.id}</a></li>)}
          </ol>
        </section>
      )}
      {next && (
        <button type="button" data-atlas-next={next.id} className="as-focus as-hover as-fade" style={{ ...listButton, marginTop: 12, border: `1px solid ${TONE.line}`, justifyContent: 'space-between' }} onClick={() => onGo(next.id)}>
          <span>{next.title}</span><span aria-hidden style={{ color: COPPER }}>→</span>
        </button>
      )}
    </article>
  )
}

export interface AtlasSearchDialogProps {
  open: boolean
  onClose: () => void
  onGo: (id: string) => void
}

/** "Explore anatomy": every place across scales, by name. Opened with Ctrl K, ⌘K or "/". */
export function AtlasSearchDialog({ open, onClose, onGo }: AtlasSearchDialogProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listId = useId()
  useEffect(() => { if (open) { setQuery(''); setActive(0); requestAnimationFrame(() => inputRef.current?.focus()) } }, [open])
  const hits = useMemo(() => (query.trim() ? searchNodes(query, 8) : relatedTo(BODY_NODE_ID).items.slice(0, 4).concat(['kidney', 'kidney-organelle'].map((id) => atlasGraph().nodes.get(id)!))), [query])
  if (!open) return null
  const choose = (node: AtlasNode | undefined) => { if (!node) return; onClose(); onGo(node.id) }
  return (
    <div role="dialog" aria-modal="true" aria-label="Explore anatomy" data-atlas-search-dialog onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'grid', placeItems: 'start center', paddingTop: '10%', background: 'rgba(2, 6, 12, 0.55)' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...glass, background: TONE.panelSolid, width: 'min(520px, calc(100% - 24px))', padding: 12 }}>
        <input
          ref={inputRef}
          value={query}
          aria-label="Search anatomy"
          aria-controls={listId}
          placeholder="Search anatomy"
          onChange={(e) => { setQuery(e.target.value); setActive(0) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.preventDefault(); onClose() }
            else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
            else if (e.key === 'Enter') { e.preventDefault(); choose(hits[active]) }
          }}
          className="as-focus"
          style={{ width: '100%', minHeight: TOUCH, padding: '0 12px', borderRadius: 10, border: `1px solid ${TONE.lineStrong}`, background: TONE.raised, color: TONE.text, fontSize: 15 }}
        />
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: TONE.faint, margin: '10px 4px 4px' }}>{query.trim() ? 'Results' : 'Explore anatomy'}</div>
        <ul id={listId} role="listbox" aria-label="Places" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {hits.length === 0 && <li style={{ padding: '8px 10px', fontSize: 13, color: TONE.dim }}>No place with that name. The stage’s own search finds every named mesh.</li>}
          {/* Only a pointer that really moves takes the selection: results that appear under a resting one leave Enter on the first. */}
          {hits.map((hit, i) => (
            <li key={hit.id} role="option" aria-selected={i === active}>
              <button type="button" data-atlas-search-hit={hit.id} className="as-focus as-hover" style={{ ...listButton, background: i === active ? TONE.raised : 'transparent', justifyContent: 'space-between' }} onMouseMove={(e) => { if (e.movementX || e.movementY) setActive(i) }} onClick={() => choose(hit)}>
                <span>{hit.title}</span><span style={{ fontSize: 11, color: TONE.faint }}>{hit.eyebrow}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

const typing = (target: EventTarget | null) => {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/**
 * The reference's keys: Ctrl K, ⌘K or "/" open search; Backspace goes back one place. They act only while the
 * pointer is over the stage or focus is inside it, so the app's own Ctrl K search keeps working everywhere else,
 * and never while typing. `anchor` is any element inside the stage.
 */
export function useAtlasKeys(anchor: { current: HTMLElement | null }, onSearch: () => void, onBack: () => void) {
  useEffect(() => {
    const stage = anchor.current?.closest<HTMLElement>('[data-atlas-stage]')
    if (!stage) return
    let over = false
    const enter = () => { over = true }
    const leave = () => { over = false }
    stage.addEventListener('pointerenter', enter)
    stage.addEventListener('pointerleave', leave)
    const onKey = (event: KeyboardEvent) => {
      if (!over && !stage.contains(document.activeElement)) return
      if (typing(event.target)) return
      const own = () => { event.preventDefault(); event.stopImmediatePropagation() }
      if ((event.key === 'k' || event.key === 'K') && (event.ctrlKey || event.metaKey)) { own(); onSearch(); return }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === '/') { own(); onSearch() }
      else if (event.key === 'Backspace') { own(); onBack() }
    }
    // Capture phase, so the app shell's window listener for Ctrl K does not also open its own search here.
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      stage.removeEventListener('pointerenter', enter)
      stage.removeEventListener('pointerleave', leave)
    }
  }, [anchor, onSearch, onBack])
}

/** Mount inside the stage's overlay: it remounts with the stage, so the keys always bind to the stage on screen. */
export function AtlasKeys({ onSearch, onBack }: { onSearch: () => void; onBack: () => void }) {
  const anchor = useRef<HTMLSpanElement | null>(null)
  useAtlasKeys(anchor, onSearch, onBack)
  return <span ref={anchor} hidden />
}
