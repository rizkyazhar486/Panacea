import { chk } from './check.mjs'
// Digital Twin Studio only shows numbers that come from the user's own file or typed values.
const { summarizeEegBandCsv } = await import('../../src/domains/neuro/eegBandCsv.ts')
const { parseAnovaGroupsText, computeOneWayAnova } = await import('../../src/domains/analytics/fullBodyAnovaEngine.ts')

{
  const csv = 'time,Delta,Theta,Alpha,Beta,Gamma\n0,10,20,40,20,10\n1,10,20,40,20,10\n'
  const r = summarizeEegBandCsv(csv)
  chk('linear CSV is read', r.ok && r.rows === 2 && r.scale === 'linear')
  chk('relative power comes from the file', r.ok && r.relativePct.alpha === 40 && r.relativePct.delta === 10)
  chk('theta/beta ratio is computed, not assumed', r.ok && r.thetaBetaRatio === 1 && r.alphaThetaRatio === 2)
}
{
  const head = 'TimeStamp,Delta_TP9,Theta_TP9,Alpha_TP9,Beta_TP9,Gamma_TP9,Elements'
  const csv = `${head}\n0,0,0,1,0,0,\n1,,,,,,/muse/elements/blink\n`
  const r = summarizeEegBandCsv(csv)
  chk('Mind Monitor log10 values are converted to linear power', r.ok && r.scale === 'log10_mind_monitor' && r.rows === 1)
  chk('marker rows without band values are skipped', r.ok && r.relativePct.alpha === Math.round((10 / 14) * 1000) / 10)
}
chk('a file without band columns is refused', !summarizeEegBandCsv('a,b\n1,2').ok)
chk('an empty file is refused', !summarizeEegBandCsv('').ok)

{
  const { groups, rejectedLines } = parseAnovaGroupsText('Jan: 64, 62, 66\nFeb: 60 59 61\nnonsense\nMar:\n')
  chk('typed groups are parsed', groups.length === 2 && groups[1].values.length === 3)
  chk('bad lines are reported, not dropped silently', rejectedLines.length === 2)
  const anova = computeOneWayAnova(groups)
  chk('ANOVA runs on the typed values', anova.ok && anova.table !== null && anova.groups[0].mean === 64)
}
