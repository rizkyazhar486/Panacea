import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Prosa } from '../../components/Prosa'
import type { CanonicalWorkout } from '../../domains/personal-health/engine/workout/canonicalWorkout'
import { runReview, trace, timing, type CheckIn } from '../../domains/personal-health/engine/workout/runReview'

export function RunReview({workouts, last}: {workouts: CanonicalWorkout[]; last?: CanonicalWorkout}) {
  const [now,setNow] = useState(() => Date.now())
  const [entry,setEntry] = useState<{at:number; value:CheckIn}>()
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh,30000)
    window.addEventListener('focus',refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus',refresh) }
  },[])
  const check = entry && (entry.value === 'symptoms' || (now >= entry.at && now-entry.at < 30*60000)) ? entry.value : 'unknown'
  const plan = runReview(workouts,now,check)
  const signal = last && trace(last)
  const clock = last && timing(last)
  return (
    <section className="space-y-3 rounded-3xl bg-slate-950 p-4 text-sm leading-relaxed text-slate-100">
      <h3 className="text-lg font-bold">Next easy session</h3>
      <p>{plan.count} of {plan.recent} outdoor runs qualified in 28 days.</p>
      {last && <div>
        <p>Latest run · {Number.isFinite(new Date(last.endMs).getTime()) ? new Date(last.endMs).toLocaleString(undefined,{timeZoneName:'short'}) : 'Time unknown'} · GPS {last.quality.gps}</p>
        <p>{last.source.label} · Local records only. Server delivery unverified.</p>
        {clock && <details>
          <summary className="cursor-pointer py-2">Pace basis · {clock.basis} ÷ distance</summary>
          <p>Elapsed · {clock.elapsed}</p>
          <p>Moving · {clock.moving}</p>
          {clock.imported && <p>Imported duration · {clock.imported}</p>}
          <p>Last server sync · Unknown. A local import has no verified receipt.</p>
          {last.limitations.map((limit,i) => <p key={i}>{limit}</p>)}
        </details>}
        {signal ? <>
          {signal.observation ? <p>
            Last recorded HR · {signal.observation.bpm} bpm · {new Date(signal.observation.atMs).toLocaleString(undefined,{timeZoneName:'short'})}
            <br />Observed range · {signal.observation.low}–{signal.observation.high} bpm · HR quality flag · {last.quality.hr}
          </p> : <p>No valid heart-rate samples during this run.</p>}
          <div aria-hidden="true" className="my-2 flex h-8 items-end gap-px">
            {signal.bins.map(({count,width},index) => <span key={index} className="flex h-full flex-1 items-end border-b border-slate-400 bg-slate-800">
              <span className="block w-full bg-teal-300" style={{height:(100*count/width)+'%'}} />
            </span>)}
          </div>
          <p>Heart rate recorded in {signal.covered}/{signal.total} minutes · {signal.samples} samples · {signal.excluded} excluded locally.</p>
          <details><summary className="cursor-pointer py-2">Coverage from start to finish</summary>
            <p>Each minute counts once if it has a valid sample. The last minute can be partial.</p>
            <p className="max-h-32 overflow-auto" tabIndex={0}>Missing minutes from start · {signal.gaps.length
              ? signal.gaps.map(g => g.first === g.last ? String(g.first) : g.first+'–'+g.last).join(', ')
              : 'None at this resolution'}</p>
            <ol>{signal.bins.map(({count,width},i) => <li key={i}>Block {i+1} · {count}/{width} minutes recorded</li>)}</ol>
          </details>
        </> : <p>Recording duration unavailable. Check timestamps.</p>}
        {last.quality.issues.map((issue,i) => <p key={i}>{issue}</p>)}
      </div>}
      <fieldset>
        <legend>How do you feel now?</legend>
        {([['symptoms','Chest pressure, fainting or unusual breathlessness'],['tired','Fatigued, poor sleep or unsure'],['rested','Rested, no symptoms or exercise restrictions']] as const).map(([value,label]) =>
          <label key={value} className="flex min-h-12 items-center gap-3 border-b border-slate-700">
            <input type="radio" name="pace-recovery" checked={check===value} onChange={() => {
              const at = Date.now()
              setNow(at)
              setEntry({at,value})
            }} />{label}
          </label>)}
      </fieldset>
      <p role="alert" className="font-bold text-teal-200">{plan.minutes && 'Up to '+plan.minutes+' easy minutes. '}{plan.reason}</p>
      {check !== 'symptoms' && check !== 'tired' && <Link className="inline-block rounded-xl bg-teal-200 px-4 py-3 font-bold text-slate-950" to="/latihan?t=gps">Open GPS recorder</Link>}
      <details><summary className="cursor-pointer py-2">How this suggestion works</summary>
        <Prosa baris={2} kelas="pr-12 lg:pr-8">Three recent good GPS runs, each with at least 10 moving minutes, 20 heart rate samples and 80% minute coverage. We use the shortest of 30 minutes, the shortest run and 80% of the median moving time. Rounded down.</Prosa>
        <p>Experimental planning aid. Check-in stays on this screen. No medical clearance. Heat, hills and other sports are unmeasured.</p>
        <a className="underline" href="https://www.cdc.gov/physicalactivity/basics/measuring/index.html" rel="noreferrer" target="_blank">CDC talk test</a>
      </details>
    </section>
  )
}
