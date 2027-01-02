import type { PlotKind } from '../engine/reefPlot.ts'

/** Colours that suggest the real cover types. Every swatch sits beside its name and number, so colour is never the only cue. */
export const PLOT_COLORS: Readonly<Record<PlotKind, string>> = {
  coral: '#d98a4b', macroalgae: '#4f7f3a', turf: '#a7b567', cca: '#c65f8e', other: '#8d9aa3',
}
export const PLOT_NAMES: Readonly<Record<PlotKind, string>> = {
  coral: 'Stony coral', macroalgae: 'Large algae', turf: 'Turf algae', cca: 'Crusting pink algae', other: 'Everything else',
}
