// The two projections of the atlas stage. Same state, same pieces, two arrangements:
//   wide  — the stage beside an inspector panel;
//   phone — the stage with the inspector as a bottom sheet that never covers the whole body.
// These shells arrange what they are given. They own only what is purely about layout: the sheet's drag
// gesture and the measured height it snaps within.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { nextSnap, sheetHeight, snapAfterDrag, type SheetSnap } from '../../engine/atlas-stage/sheetSnap'
import type { AtlasPlateMode } from '../../engine/atlas-stage/stageLayers'
import { AtlasSpatialControlsHost } from '../../../../lib/interaction/atlasSpatialControlsHost'
import { useReportAtlasStageInView } from '../../../../lib/interaction/atlasStageInView'
import { STAGE_CSS, STAGE_ROOT_CLASS, TONE, eyebrow, glass, rootFrame, stageGlow, subtleButton } from './stageTokens'

/** Height of the phone sheet when only its header shows (px). */
export const SHEET_PEEK = 148
/** Height of the strip under the wide canvas that carries the region chips (px). */
const WIDE_STRIP = 66
/** Room kept at the canvas's right edge for the viewer's own Spatial button, so the Key facts card never covers it (px). */
const SPATIAL_GUTTER = 96
/** What the wide stage's place list (left) and facts card with its gutter (right) cover of the canvas, with a small margin. */
export const WIDE_CLEARANCE = { left: 14 + 236 + 12, right: SPATIAL_GUTTER + 300 + 12 }
/** The same when no facts card is shown. */
export const WIDE_CLEARANCE_NO_CARD = { ...WIDE_CLEARANCE, right: SPATIAL_GUTTER + 12 }
/** The viewer's overview map in the lower left corner of the canvas (ScaleViewer: 104 px, 12 px in), plus a small gap. */
export const OVERVIEW_MAP = 116
/** A press that travels less than this is a tap on the handle, not a drag (px). */
const TAP_SLOP = 6

// These wide-stage shortcuts are real controls, including on touch laptops.
const moduleTarget: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  minWidth: 44, minHeight: 44, boxSizing: 'border-box', flexShrink: 0,
  padding: '2px 8px', borderRadius: 6,
}

export interface StageSlots {
  plate: AtlasPlateMode
  depth: number
  viewer: ReactNode
  search: ReactNode
  rail: ReactNode
  regionChips: ReactNode
  referenceChip: ReactNode
  tabs: ReactNode
  inspectorHeader: ReactNode
  inspectorBody: ReactNode
  /** Whole-body simulation dial; absent = no simulation control on the stage. */
  simulation?: ReactNode
  /** The level-of-organisation picker (Body … Atom); absent = the body only. */
  scaleControl?: ReactNode
  /** Back and Whole body for the place on show (engine/atlas-graph); absent at the whole body. */
  nodeBar?: ReactNode
  /** Wide: the systems rail or Related structures. Phone: the Explore menu. */
  nodeNav?: ReactNode
  /** Pixels the specimen's overview map takes in the lower left corner: on a wide stage the place list ends above it, on a phone the choices start beside it. */
  overviewMap?: number
  /** The Key facts card: over the canvas on a wide stage, at the top of the sheet on a phone. */
  nodeFacts?: ReactNode
  /** Laid over the whole stage (the search dialog). */
  overlay?: ReactNode
}

export interface WideStageProps extends StageSlots {
  title: string
  caption: string
  cameraButtons: ReactNode
  panelOpen: boolean
  onTogglePanel: () => void
}

export function WideStage({ plate, depth, viewer, search, rail, regionChips, referenceChip, tabs, inspectorHeader, inspectorBody, simulation, scaleControl, nodeBar, nodeNav, overviewMap, nodeFacts, overlay, title, caption, cameraButtons, panelOpen, onTogglePanel }: WideStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null)
  useReportAtlasStageInView(sectionRef)
  return (
    <section data-atlas-stage="v2" ref={sectionRef} data-atlas-projection="wide" data-atlas-plate={plate} data-atlas-depth={depth} data-pmd-body-exposure="true" data-pmd-unclamped="true" data-pmd-liquid="off" aria-label="Body Exposure 3D atlas" style={{ color: TONE.text }}>
      <style>{STAGE_CSS}</style>
      <div className={STAGE_ROOT_CLASS}>
        <div style={{ ...rootFrame, height: 'clamp(560px, calc(100dvh - 210px), 760px)', minHeight: 560, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 16px', borderBottom: `1px solid ${TONE.line}`, background: TONE.panelSolid }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ ...eyebrow, fontSize: 12, color: TONE.liveText }}>{title}</span>
                <span style={{ fontSize: 12, color: TONE.faint }}>{caption}</span>
              </div>
              <nav aria-label="Atlas modules" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 11, maxWidth: '100%' }}>
                <a href="#/body-exposure/canonical" style={{ color: TONE.dim, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.line}`, background: 'rgba(255,255,255,0.02)' }}>
                  3D
                </a>
                <a href="#/body-exposure/fetal-dataset" style={{ color: TONE.dim, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.line}`, background: 'rgba(255,255,255,0.02)' }}>
                  Fetal
                </a>
                <a href="#/radiology" style={{ color: TONE.dim, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.line}`, background: 'rgba(255,255,255,0.02)' }}>
                  MPR
                </a>
                <a href="#/fitness-hub?view=life-continuum" style={{ color: TONE.liveText, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.live}`, background: 'rgba(0, 191, 99, 0.08)', fontWeight: 700 }}>
                  Life3D
                </a>
                <a href="#/fitness-hub?view=twin-studio" style={{ color: TONE.dim, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.line}`, background: 'rgba(255,255,255,0.02)' }}>
                  Twin
                </a>
                <a href="#/clinical-hub" style={{ color: TONE.dim, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.line}`, background: 'rgba(255,255,255,0.02)' }}>
                  Clinical
                </a>
                <a href="#/emr" style={{ color: TONE.ref, textDecoration: 'none', ...moduleTarget, border: `1px solid ${TONE.ref}`, background: 'rgba(56, 189, 248, 0.08)', fontWeight: 700 }}>
                  EMR
                </a>
                <button
                  type="button"
                  onClick={() => {
                    // On the Body Analyzer page the hub sits in a closed fold; opening it mounts the hub.
                    const fold = document.getElementById('body-exposure-local-hub-fold')
                    if (fold instanceof HTMLDetailsElement) fold.open = true
                    ;(fold ?? document.getElementById('body-exposure-local-hub'))?.scrollIntoView({ behavior: 'smooth' })
                  }}
                  style={{ color: TONE.liveText, ...moduleTarget, border: `1px solid ${TONE.live}`, background: 'rgba(0, 191, 99, 0.12)', fontWeight: 700, cursor: 'pointer' }}
                >
                  Hub
                </button>
              </nav>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {tabs}
              <button
                type="button"
                onClick={onTogglePanel}
                aria-expanded={panelOpen}
                aria-label={panelOpen ? 'Collapse side panel' : 'Open side panel'}
                className="as-focus as-hover as-fade"
                style={{ ...subtleButton, minHeight: 36, color: panelOpen ? TONE.ref : TONE.dim }}
              >
                {panelOpen ? 'Deck ⇥' : 'Deck ⇤'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: panelOpen ? 'minmax(0, 1fr) clamp(360px, 30vw, 460px)' : 'minmax(0, 1fr)', minHeight: 0 }}>
            <div style={{ position: 'relative', minWidth: 0, minHeight: 0, background: TONE.bg }}>
              {/* The canvas ends above the bottom strip, so the feet are never underneath a control. */}
              <div data-atlas-viewer-layer style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: WIDE_STRIP, zIndex: 0, isolation: 'isolate', overflow: 'hidden' }}>{viewer}</div>
              <div aria-hidden style={{ ...stageGlow, zIndex: 1 }} />
              <div data-atlas-topbar style={{ position: 'absolute', top: 14, left: 14, right: 14, zIndex: 15, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, pointerEvents: 'none' }}>
                <div style={{ pointerEvents: 'auto', maxWidth: '60%', display: 'flex', alignItems: 'center', gap: 8 }}>{nodeBar}{search}</div>
                <div style={{ pointerEvents: 'auto', display: 'flex', gap: 6 }}>{scaleControl}{cameraButtons}</div>
              </div>
              {/* The place list and the depth rail sit side by side, so neither squeezes the other to a sliver. */}
              <div data-atlas-left-rail style={{ position: 'absolute', left: 14, top: 72, bottom: WIDE_STRIP + 8 + (overviewMap ?? 0), zIndex: 10, display: 'flex', alignItems: nodeNav ? 'flex-start' : 'center', gap: 10, pointerEvents: 'none' }}>
                {nodeNav && <div style={{ pointerEvents: 'auto', maxHeight: '100%', display: 'flex' }}>{nodeNav}</div>}
                <div style={{ pointerEvents: 'auto', alignSelf: 'center' }}>{rail}</div>
              </div>
              {nodeFacts && (
                <div className="as-panel-scroll" style={{ position: 'absolute', right: SPATIAL_GUTTER, top: 72, zIndex: 12, maxHeight: `calc(100% - ${72 + WIDE_STRIP + 16}px)`, overflowY: 'auto', pointerEvents: 'auto' }}>{nodeFacts}</div>
              )}
              {overlay}
              <div style={{ position: 'absolute', left: 14, right: 14, bottom: 14, zIndex: 8, display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, pointerEvents: 'none' }}>
                <div style={{ ...glass, borderRadius: 12, padding: '6px 10px', pointerEvents: 'auto' }}>{referenceChip}</div>
                <div style={{ pointerEvents: 'auto', minWidth: 0 }}>{regionChips}</div>
              </div>
            </div>

            {panelOpen && (
              <aside aria-label="Atlas inspector" data-testid="atlas-side-panel" className="as-panel-scroll" style={{ minHeight: 0, overflowY: 'auto', padding: 18, borderLeft: `1px solid ${TONE.line}`, background: TONE.panelSolid, display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ paddingBottom: 14, borderBottom: `1px solid ${TONE.line}` }}>{inspectorHeader}</div>
                {inspectorBody}
              </aside>
            )}
          </div>
        </div>
        {simulation && (
          <div data-docked-simulation-deck="true" style={{ marginTop: 8 }}>
            {simulation}
          </div>
        )}
      </div>
    </section>
  )
}

export interface PhoneStageProps extends StageSlots {
  resetButton: ReactNode
  depthBadge: ReactNode
  /** One line naming what is selected (or the invitation to tap). */
  peekTitle: ReactNode
  /** The one action offered while the sheet is only peeking. */
  peekAction: ReactNode
  sheet: SheetSnap
  onSheet: (next: SheetSnap) => void
  /** The seven depths as a row of words under the body: the one control the simple stage keeps. */
  depthWords: ReactNode
  /** Changes with the place and level on show; the sheet then starts at its top again. */
  sheetTopic: string
}

export function PhoneStage({ plate, depth, viewer, search, rail, regionChips, referenceChip, tabs, inspectorHeader, inspectorBody, simulation, scaleControl, nodeBar, nodeNav, overviewMap, nodeFacts, overlay, resetButton, depthBadge, peekTitle, peekAction, sheet, onSheet, depthWords, sheetTopic }: PhoneStageProps) {
  const sheetBodyRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => { if (sheetBodyRef.current) sheetBodyRef.current.scrollTop = 0 }, [sheetTopic])
  // Simple by default: the body, its name when tapped, and the depth words. Everything else waits behind "More".
  const [more, setMore] = useState(false)
  const [spatialHost, setSpatialHost] = useState<HTMLDivElement | null>(null)
  const moreButton = (
    <button type="button" onClick={() => setMore((m) => !m)} aria-pressed={more} data-atlas-more className="as-focus as-fade"
      style={{ ...glass, minHeight: 44, borderRadius: 9999, padding: '0 16px', color: TONE.text, fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>
      {more ? 'Simple' : 'More'}
    </button>
  )
  const stageRef = useRef<HTMLDivElement | null>(null)
  // The floating Assistive Touch button would sit on the stage's own controls; it steps aside while the stage shows.
  useReportAtlasStageInView(stageRef)
  const [stageHeight, setStageHeight] = useState(640)
  const drag = useRef<{ startY: number; from: SheetSnap; moved: number } | null>(null)

  useEffect(() => {
    const node = stageRef.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const measure = () => { if (node.clientHeight > 0) setStageHeight(node.clientHeight) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const onHandleDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    drag.current = { startY: event.clientY, from: sheet, moved: 0 }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onHandleMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (drag.current) drag.current.moved = drag.current.startY - event.clientY
  }
  const onHandleUp = () => {
    const gesture = drag.current
    drag.current = null
    if (!gesture) return
    onSheet(Math.abs(gesture.moved) < TAP_SLOP ? nextSnap(gesture.from) : snapAfterDrag(gesture.from, gesture.moved, stageHeight, SHEET_PEEK))
  }

  const rawHeight = sheetHeight(sheet, stageHeight, SHEET_PEEK) ?? SHEET_PEEK
  // Keep top control pills (10px top + 44px touch target + 6px gap) accessible even on short landscape viewports.
  const height = sheet === 'full' ? Math.max(SHEET_PEEK, Math.min(rawHeight, stageHeight - 60)) : rawHeight
  // The canvas takes the room above the sheet (peek or half), in one step, so whatever was framed stays in
  // view when the inspector opens. At 'full' it keeps the half size: it is covered anyway.
  const canvasInset = sheet === 'peek' ? SHEET_PEEK : sheetHeight('half', stageHeight, SHEET_PEEK) ?? SHEET_PEEK

  return (
    <section data-atlas-stage="v2" data-atlas-projection="phone" data-atlas-plate={plate} data-atlas-depth={depth} data-pmd-body-exposure="true" data-pmd-unclamped="true" data-pmd-liquid="off" aria-label="Body Exposure 3D atlas" style={{ color: TONE.text }}>
      <style>{STAGE_CSS}</style>
      <div className={STAGE_ROOT_CLASS}>
        <div ref={stageRef} style={{ ...rootFrame, height: 'clamp(540px, calc(100dvh - 160px), 720px)', minHeight: 540, position: 'relative', background: TONE.bg }}>
          {/* Isolated stacking context keeps viewer overlays (.sv-map, spatial toolbar) strictly beneath the inspector sheet. */}
          <div data-atlas-viewer-layer style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: canvasInset, zIndex: 0, isolation: 'isolate', overflow: 'hidden' }}><AtlasSpatialControlsHost.Provider value={spatialHost}>{viewer}</AtlasSpatialControlsHost.Provider></div>
          {/* The HUD layer lies over the canvas; only its controls take pointer events, so taps and drags reach the body. */}
          <div data-atlas-hud-layer style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: SHEET_PEEK, zIndex: 10, pointerEvents: 'none' }}>
            <div aria-hidden style={stageGlow} />
            {more && (
              <>
              {/* The search has a full row of its own under the controls: in one row with them it was either
                  covered by the level picker or squeezed to no width, both found by a real tap on a 390 px phone. */}
              <div data-atlas-phone-search style={{ position: 'absolute', top: 62, left: 10, right: 10, zIndex: 15, display: 'flex', pointerEvents: 'none' }}>
                <div style={{ pointerEvents: 'auto', flex: 1, minWidth: 0, display: 'flex' }}>{search}</div>
              </div>
              <div style={{ position: 'absolute', left: 10, top: 116, bottom: 62, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
                <div style={{ pointerEvents: 'auto' }}>{rail}</div>
              </div>
              <div style={{ position: 'absolute', right: 10, top: 116, pointerEvents: 'none' }}>{depthBadge}</div>
              <div style={{ position: 'absolute', left: overviewMap ? overviewMap + 8 : 10, right: 10, bottom: 8, pointerEvents: 'auto' }}>{regionChips}</div>
              </>
            )}
            {!more && (nodeNav || nodeBar) && (
              <div data-atlas-phone-nav style={{ position: 'absolute', top: 62, left: 10, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6, pointerEvents: 'auto' }}>
                {nodeNav}
                {nodeBar}
              </div>
            )}
            <div data-atlas-phone-controls style={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 8, pointerEvents: 'auto' }}>
              {scaleControl}
              {moreButton}
              {resetButton}
            </div>
          </div>

          <div
            role="region"
            aria-label="Atlas inspector"
            data-testid="atlas-side-panel"
            data-atlas-sheet={sheet}
            className="as-move"
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, zIndex: 20, isolation: 'isolate', display: 'flex', flexDirection: 'column', background: TONE.panelSolid, borderTop: `1px solid ${TONE.lineStrong}`, borderRadius: '20px 20px 0 0', boxShadow: '0 -18px 40px rgba(0, 0, 0, 0.5)' }}
          >
            <button
              type="button"
              aria-label={sheet === 'peek' ? 'Open the inspector' : sheet === 'half' ? 'Expand the inspector' : 'Collapse the inspector'}
              aria-expanded={sheet !== 'peek'}
              onPointerDown={onHandleDown}
              onPointerMove={onHandleMove}
              onPointerUp={onHandleUp}
              onPointerCancel={() => { drag.current = null }}
              // The sheet resizes on pointerup, before the browser sends the click a tap ends with; that click
              // then lands on whatever moved under the finger (a real tap switched the inspector to Physiology).
              // The handle acts on pointer events alone, so the tap's click is cancelled here.
              onTouchEnd={(event) => event.preventDefault()}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSheet(nextSnap(sheet)) } }}
              className="as-focus"
              style={{ flex: 'none', height: 28, width: '100%', display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', cursor: 'grab', touchAction: 'none' }}
            >
              <span aria-hidden style={{ width: 44, height: 5, borderRadius: 3, background: TONE.lineStrong }} />
            </button>
            <div style={{ position: 'relative', flex: 'none', padding: '0 14px 10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 40 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: TONE.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{peekTitle}</div>
                  <div style={{ marginTop: 2 }}>{referenceChip}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <div ref={setSpatialHost} data-atlas-spatial-dock={sheet === 'full' ? 'down' : 'up'} style={{
                    '--atlas-spatial-room': `${sheet === 'full' ? height - 140 : stageHeight - height - 55}px`,
                  } as CSSProperties} />
                  {peekAction}
                </div>
              </div>
              <div style={{ marginTop: 8 }}>{more ? tabs : depthWords}</div>
            </div>
            {/* A peeking sheet is only its header; its content is not rendered, so nothing invisible is focusable. */}
            {sheet !== 'peek' && (
              <div ref={sheetBodyRef} className="as-panel-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowAnchor: 'none', padding: '4px 14px 20px', display: 'flex', flexDirection: 'column', gap: 14, borderTop: `1px solid ${TONE.line}` }}>
                {nodeFacts && <div style={{ paddingTop: 12 }}>{nodeFacts}</div>}
                <div style={{ paddingTop: 12 }}>{inspectorHeader}</div>
                {inspectorBody}
              </div>
            )}
          </div>
          {overlay}
        </div>
        {simulation && (
          <div data-docked-simulation-deck="true" style={{ marginTop: 8 }}>
            {simulation}
          </div>
        )}
      </div>
    </section>
  )
}
