/**
 * Reads EEG band power out of a CSV the user exported from their own headset app and summarises it.
 *
 * Nothing is assumed: every number in the result comes from the file. Columns are matched by name
 * (`Delta…`, `Theta…`, `Alpha…`, `Beta…`, `Gamma…`). Muse exports written by Mind Monitor carry
 * electrode suffixes (`_TP9`, `_AF7`, `_AF8`, `_TP10`) and store absolute band power as log10 values,
 * so those are converted back to linear power before averaging; any other file is read as linear power.
 */

export type EegBand = 'delta' | 'theta' | 'alpha' | 'beta' | 'gamma'

export const EEG_BANDS: readonly EegBand[] = ['delta', 'theta', 'alpha', 'beta', 'gamma']

/** Conventional frequency limits, shown beside each band so the user knows what it measures. */
export const EEG_BAND_HZ: Readonly<Record<EegBand, string>> = {
  delta: '1–4 Hz',
  theta: '4–8 Hz',
  alpha: '8–13 Hz',
  beta: '13–30 Hz',
  gamma: '30–44 Hz',
}

export type EegCsvSummary =
  | {
      readonly ok: true
      readonly rows: number
      readonly columnsUsed: Readonly<Record<EegBand, readonly string[]>>
      readonly scale: 'log10_mind_monitor' | 'linear'
      readonly relativePct: Readonly<Record<EegBand, number>>
      readonly thetaBetaRatio: number
      readonly alphaThetaRatio: number
    }
  | { readonly ok: false; readonly error: string }

const MIND_MONITOR_ELECTRODE = /_(tp9|af7|af8|tp10)$/i

function splitCsvLine(line: string): string[] {
  return line.split(/[,;\t]/).map((cell) => cell.trim().replace(/^"|"$/g, ''))
}

export function summarizeEegBandCsv(text: string): EegCsvSummary {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return { ok: false, error: 'The file has no data rows.' }

  const header = splitCsvLine(lines[0])
  const bandColumns = Object.fromEntries(EEG_BANDS.map((b) => [b, [] as number[]])) as Record<EegBand, number[]>
  header.forEach((name, idx) => {
    const band = EEG_BANDS.find((b) => new RegExp(`^${b}(\\b|_|$)`, 'i').test(name))
    if (band && !/relative/i.test(name)) bandColumns[band].push(idx)
  })
  const missing = EEG_BANDS.filter((b) => bandColumns[b].length === 0)
  if (missing.length > 0) {
    return { ok: false, error: `No column found for: ${missing.join(', ')}. Expected headers such as Delta_TP9 or Alpha.` }
  }

  const scale = header.some((h) => MIND_MONITOR_ELECTRODE.test(h)) ? 'log10_mind_monitor' : 'linear'
  const sums = Object.fromEntries(EEG_BANDS.map((b) => [b, 0])) as Record<EegBand, number>
  let rows = 0
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line)
    const rowPower: Partial<Record<EegBand, number>> = {}
    for (const band of EEG_BANDS) {
      const values = bandColumns[band].filter((i) => (cells[i] ?? '') !== '').map((i) => Number(cells[i])).filter(Number.isFinite)
      if (values.length === 0) break
      const linear = values.map((v) => (scale === 'log10_mind_monitor' ? 10 ** v : v))
      if (linear.some((v) => v < 0)) break
      rowPower[band] = linear.reduce((a, v) => a + v, 0) / linear.length
    }
    // A row counts only when every band has a reading; Mind Monitor interleaves marker rows with empty cells.
    if (EEG_BANDS.every((b) => rowPower[b] !== undefined)) {
      for (const band of EEG_BANDS) sums[band] += rowPower[band] as number
      rows += 1
    }
  }
  if (rows === 0) return { ok: false, error: 'No row had a numeric value for all five bands.' }

  const total = EEG_BANDS.reduce((a, b) => a + sums[b], 0)
  if (!(total > 0)) return { ok: false, error: 'Band power sums to zero.' }
  const round1 = (v: number) => Math.round(v * 10) / 10
  const relativePct = Object.fromEntries(EEG_BANDS.map((b) => [b, round1((sums[b] / total) * 100)])) as Record<EegBand, number>
  const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) / 100 : 0)

  return {
    ok: true,
    rows,
    columnsUsed: Object.fromEntries(EEG_BANDS.map((b) => [b, bandColumns[b].map((i) => header[i])])) as Record<EegBand, string[]>,
    scale,
    relativePct,
    thetaBetaRatio: ratio(sums.theta, sums.beta),
    alphaThetaRatio: ratio(sums.alpha, sums.theta),
  }
}
