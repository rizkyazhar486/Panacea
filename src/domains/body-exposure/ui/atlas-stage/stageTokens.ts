// Visual tokens of the atlas stage. Inline styles only: nothing here reaches the render-blocking CSS budget.
//
// One committed dark look: an anatomical stage is read like an instrument, and the shared viewer paints a
// dark studio in both app themes. Colour carries meaning, the same meaning everywhere on the stage:
//   ref  = reference atlas (not a person) · live = selected / active · sim = simulated · gate = clinical boundary.
// Text colours are chosen for contrast on the panel colour (dim 9.6:1, faint 5.9:1, onLive 7.9:1 on live).
// `active` / `onActive` are the app's own pressed-and-selected grading (white on #0b7a4b, 5.4:1). The global
// control skin paints exactly that on aria-pressed / aria-selected buttons; stating the same pair here keeps
// the stage identical on surfaces where that skin is switched off.

import type { CSSProperties } from 'react'

export const TONE = {
  bg: '#060a12',
  panel: 'rgba(9, 14, 24, 0.76)',
  panelSolid: '#0a1019',
  raised: 'rgba(148, 197, 255, 0.07)',
  line: 'rgba(148, 197, 255, 0.16)',
  lineStrong: 'rgba(148, 197, 255, 0.34)',
  text: '#eef4ff',
  dim: '#a9b9cf',
  faint: '#7f91a8',
  live: '#00bf63',
  onLive: '#04130b',
  active: '#0b7a4b',
  onActive: '#ffffff',
  liveText: '#5ff2a7',
  ref: '#5cd6ff',
  sim: '#ffb547',
  gate: '#ff8f9b',
} as const

/** Smallest touch target on the stage (px). */
export const TOUCH = 44

export const glass: CSSProperties = {
  background: TONE.panel,
  border: `1px solid ${TONE.line}`,
  backdropFilter: 'blur(14px) saturate(1.25)',
  WebkitBackdropFilter: 'blur(14px) saturate(1.25)',
  borderRadius: 16,
}

export const eyebrow: CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  letterSpacing: '0.16em',
  textTransform: 'uppercase',
}

export const iconButton: CSSProperties = {
  ...glass,
  width: TOUCH,
  height: TOUCH,
  display: 'grid',
  placeItems: 'center',
  color: TONE.text,
  cursor: 'pointer',
  padding: 0,
  flex: 'none',
}

/**
 * Class of the stage root. The stage is a dark surface in BOTH app themes, so it declares the dark scope itself
 * (`dark:` utilities resolve against the nearest `.dark` ancestor). Without it, a theme-aware panel projected
 * here while the app is in light theme renders its light-theme text on this dark ground — measured at 2.44:1.
 */
export const STAGE_ROOT_CLASS = 'as-root dark'

export const rootFrame: CSSProperties = {
  width: '100%',
  borderRadius: 24,
  overflow: 'hidden',
  border: `1px solid ${TONE.line}`,
  background: TONE.bg,
}

/** A soft light from above the head, over the canvas; it never takes a pointer event. */
export const stageGlow: CSSProperties = {
  position: 'absolute',
  inset: 0,
  pointerEvents: 'none',
  background: 'radial-gradient(90% 55% at 50% 0%, rgba(92, 214, 255, 0.09), rgba(92, 214, 255, 0) 70%)',
}

export const paragraph: CSSProperties = { margin: '6px 0 0', fontSize: 13, lineHeight: 1.5, color: TONE.dim }

export const primaryButton: CSSProperties = {
  width: '100%',
  minHeight: TOUCH,
  padding: '0 16px',
  border: 'none',
  borderRadius: 14,
  background: TONE.live,
  color: TONE.onLive,
  fontSize: 14,
  fontWeight: 800,
  cursor: 'pointer',
}

export const subtleButton: CSSProperties = {
  minHeight: TOUCH,
  padding: '0 12px',
  border: `1px solid ${TONE.line}`,
  borderRadius: 14,
  background: TONE.raised,
  color: TONE.text,
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
}

/**
 * The few rules inline styles cannot express: keyboard focus, hover, hidden scrollbars, and motion that is
 * opt-in — transitions exist only when neither the system nor the app's own setting asks for reduced motion.
 * Static text, scoped to the stage root; no user data is ever interpolated into it.
 */
export const STAGE_CSS = `
[data-atlas-stage] .as-root { min-height: 0; height: auto; }
[data-atlas-stage] button, [data-atlas-stage] input { font: inherit; }
[data-atlas-stage] .as-focus:focus-visible { outline: 2px solid ${TONE.ref}; outline-offset: 2px; }
[data-atlas-stage] .as-root input.as-search-input { background-color: transparent !important; border-color: transparent !important; }
[data-atlas-stage] .as-field:focus-within { border-color: ${TONE.ref}; box-shadow: 0 0 0 2px rgba(92, 214, 255, 0.3); }
[data-atlas-stage] .as-hover:hover { border-color: ${TONE.lineStrong}; background: rgba(148, 197, 255, 0.12); }
[data-atlas-spatial-dock]:empty { display: none; }
[data-atlas-spatial-dock] [data-spatial-panel] {
  position: absolute;
  z-index: 20;
  right: 14px;
  bottom: calc(100% + 8px);
  width: min(14rem, calc(100vw - 2rem));
  max-height: min(26rem, var(--atlas-spatial-room));
}
[data-atlas-spatial-dock="down"] [data-spatial-panel] {
  top: calc(100% + 8px);
  bottom: auto;
}
[data-atlas-stage] .as-scroll { scrollbar-width: none; }
[data-atlas-stage] .as-scroll::-webkit-scrollbar { display: none; }
[data-atlas-stage] .as-panel-scroll { scrollbar-width: thin; scrollbar-color: rgba(148, 197, 255, 0.3) transparent; }
[data-atlas-stage] [data-atlas-viewer-slot="wide"] div.absolute.inset-0 { left: 178px; right: 24px; top: 72px; }
[data-atlas-stage] [data-atlas-viewer-slot="phone-more"] div.absolute.inset-0 { left: 74px; right: 16px; top: 66px; bottom: 58px; }
[data-atlas-stage] [data-atlas-viewer-slot] div.absolute.inset-0 > p { max-width: min(44ch, 100%); min-width: 0; }
[data-atlas-stage] [data-atlas-phone-top-actions="more"] > :first-child > * { max-width: 100%; min-width: 0; }
[data-atlas-stage] [data-atlas-phone-top-actions="more"] > :first-child button { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-atlas-stage] [data-atlas-phone-search] { left: 10px; right: calc(100% - 58px); z-index: 4; }
[data-atlas-stage] [data-atlas-phone-search] > div { overflow: hidden; }
[data-atlas-stage] [data-atlas-phone-search]:has([data-atlas-search="v1"]) { right: 10px; z-index: 6; }
[data-atlas-stage] [data-atlas-phone-search] > div:has([data-atlas-search="v1"]) { flex: 1 1 auto; width: 100%; overflow: visible; }
[data-atlas-stage] [data-atlas-phone-search]:has([data-atlas-search="v1"]) ~ [data-atlas-phone-top-actions="more"] { opacity: 0; pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) [data-atlas-stage] .as-move { transition: height 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
  html:not(.reduce-motion) [data-atlas-stage] .as-fade { transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
}
`
