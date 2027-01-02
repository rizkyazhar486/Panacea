// Composition root for /tubuh ("Your Body"): ONE body, then the person's own data by system, then the signals.
//
// The stage is the same BodyExposureAtlasHome that /body-exposure renders, so there is a single 3D body on the
// page. Picking a row in "Your systems" points that same stage at the system (?system=<id>); nothing here
// decides anything about the body itself.
import { lazy, Suspense, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BodyAtlasStage } from './BodyExposureAtlasRoute'
import { YourSystemsBoard } from '../domains/body-exposure/ui/YourSystemsBoard.tsx'
import { BodyTimeline } from '../domains/body-exposure/ui/BodyTimeline.tsx'
import { parseSystemParam } from '../domains/body-exposure/engine/systemBoard.ts'
import type { BodySystemId } from '../domains/body-exposure/data/bodySystems'
import { PusatTubuh } from '../pages/PusatTubuh'
import { CalmBreath } from '../components/body/CalmBreath'
import { TouchBody } from '../components/body/TouchBody'
import { usesSimpleView } from '../domains/simple-mode'
import { useStore } from '../lib/store'
import { WhenOpened } from '../shared/ui/WhenOpened'

const MotionMirror = lazy(() => import('../components/body/MotionMirror').then((m) => ({ default: m.MotionMirror })))
const BodyExposureLocalHub = lazy(() =>
  import('../domains/body-exposure/ui/BodyExposureLocalHub.tsx').then((m) => ({ default: m.BodyExposureLocalHub })),
)

/** Tampilan sederhana: sentuh gambar, atau langsung alat yang diminta alamatnya (?t=napas). */
export default function BodyAnalyzerPage() {
  const [params] = useSearchParams()
  const { account } = useStore()
  if (!usesSimpleView(account)) return <BodyAnalyzer />
  if (params.get('t') === 'napas') return <CalmBreath />
  if (params.get('t') === 'lengan') return <Suspense fallback={null}><MotionMirror /></Suspense>
  return params.has('t') ? <PusatTubuh tanpaTubuh /> : <TouchBody />
}

function BodyAnalyzer() {
  const [params, setParams] = useSearchParams()
  const system = parseSystemParam(params.get('system'))
  const stageRef = useRef<HTMLDivElement | null>(null)

  const selectSystem = useCallback((id: BodySystemId) => {
    const next = new URLSearchParams(params)
    next.set('system', id)
    setParams(next, { replace: true })
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [params, setParams])

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-4">
      <h1 className="sr-only">Your Body: body analyzer</h1>
      <div>
        {/* Offer the full-screen entry before the long atlas so it does not
            require scrolling through the viewer to reach it. */}
        <div className="mb-1 text-right">
          <Link data-body-full-atlas to="/body-exposure" className="inline-flex min-h-[44px] scroll-my-24 items-center px-2 text-[12px] font-bold text-emerald-700 hover:underline dark:text-emerald-300">Open full-screen atlas →</Link>
        </div>
        <div ref={stageRef} className="scroll-mt-16">
          <BodyAtlasStage focusSystem={system} />
        </div>
      </div>
      <YourSystemsBoard selected={system} onSelect={selectSystem} />
      <BodyTimeline />
      <PusatTubuh tanpaTubuh />
      <details id="body-exposure-local-hub-fold" className="rounded-xl border border-neutral-200 px-3 py-2 dark:border-white/10">
        <summary className="min-h-[44px] cursor-pointer text-[13px] font-black text-ink dark:text-white">Device passes &amp; wearable hub</summary>
        <WhenOpened>
          <Suspense fallback={<p role="status" className="py-3 text-[12px] text-neutral-500">Loading…</p>}>
            <BodyExposureLocalHub />
          </Suspense>
        </WhenOpened>
      </details>
    </div>
  )
}
