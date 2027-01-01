// Composition root for /body-exposure: joins the atlas stage (domain) to the shared 3D viewer (components).
//
// The stage states what it needs from a viewer (AtlasViewerProps) and does not import one — a domain may not
// reach into src/components. This file is the one place that knows both sides. It contains no decisions:
// only the mapping from the stage's contract to the viewer's props and camera channel.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from 'react'
import { metricSnapshot } from '../lib/panaceaLongitudinalState'
import { useOptionalLongitudinalState } from '../lib/useLongitudinalState'
import { Body3D, CT_WINDOWS, MOTION_OFF, type AnatomyLayer } from '../components/bodyhub/Body3D'
import { ScaleViewer } from '../components/bodyhub/ScaleViewer'
// The stage component is React (.tsx); the domain index stays importable from plain Node, so it is reached here
// directly, as src/app may (only domain-to-domain imports must go through an index).
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { BodyExposureAtlasHome } from '../domains/body-exposure/ui/BodyExposureAtlasHome.tsx'
import type { AtlasCameraCommand, AtlasViewerProps } from '../domains/body-exposure/engine/atlas-stage/viewerContract.ts'
import type { LatestLab } from '../domains/body-exposure/engine/scale/scaleViewerContract.ts'

const BodyExposureLocalHub = lazy(() =>
  import('../domains/body-exposure/ui/BodyExposureLocalHub.tsx').then((m) => ({ default: m.BodyExposureLocalHub })),
)

/** The stage fills the box the home gives it; these utilities already exist in the compiled CSS. */
const STAGE_CLASS = 'relative h-full w-full overflow-hidden'

export function AtlasViewer({ layers, dissect, senses, highlighted, focusKeywords, homeFrame, onPick, motion, onMotionStall }: AtlasViewerProps) {
  const mounted = useMemo(() => new Set<AnatomyLayer['key']>(layers), [layers])
  const exact = useMemo(() => [...highlighted], [highlighted])
  const keywords = useMemo(() => [...focusKeywords], [focusKeywords])
  return (
    <Body3D
      spatialInteraction
      layers={mounted}
      highlighted={exact}
      focusKeywords={keywords}
      renderMode="anatomy"
      ctWindow={CT_WINDOWS[0]}
      slicePlane="none"
      slicePos={0.5}
      motion={MOTION_OFF}
      unfold={0}
      dissect={dissect}
      senses={senses}
      onPick={(rawName, _label, layer) => onPick(rawName, layer ?? null)}
      stageClassName={STAGE_CLASS}
      homeFrame={homeFrame}
      bodyMotion={motion ?? null}
      onBodyMotionStall={onMotionStall}
    />
  )
}

/** The viewer listens on this window event; BodyExplorer uses the same channel for its own buttons. */
export function sendCamera(command: AtlasCameraCommand) {
  window.dispatchEvent(new CustomEvent('panacea:body3d-camera', { detail: command }))
}

/** The living whole-body stage on its own: BODY (/fitness-hub) opens on it, so the body is visible without a click. */
export function BodyAtlasStage() {
  // Lab entries come from the one canonical longitudinal state (labLongitudinalBridge names them `lab.<id>`).
  const state = useOptionalLongitudinalState()?.state ?? null
  const latestLab = useCallback<LatestLab>((labId) => {
    const latest = state ? metricSnapshot(state, `lab.${labId}`)?.latest : undefined
    if (!latest || typeof latest.value !== 'number') return null
    return { value: latest.value, unit: latest.unit, recordedAt: latest.recordedAt, reviewed: latest.review.state === 'accepted' }
  }, [state])
  return <BodyExposureAtlasHome Viewer={AtlasViewer} sendCamera={sendCamera} ScaleViewer={ScaleViewer} latestLab={latestLab} ScenarioPicker={SearchableSelect} />
}

export default function BodyExposureAtlasRoute() {
  const foldRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    let wasOpen = false
    const onBeforePrint = () => {
      const el = foldRef.current
      if (!el) return
      wasOpen = el.open
      el.open = true
    }
    const onAfterPrint = () => {
      const el = foldRef.current
      if (el) el.open = wasOpen
    }
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('afterprint', onAfterPrint)
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('afterprint', onAfterPrint)
    }
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <BodyAtlasStage />
      <details
        ref={foldRef}
        id="body-exposure-local-hub-fold"
        className="dark group rounded-2xl border border-[#94c5ff]/20 bg-[#060a12] px-4 py-2 text-[#eef4ff]"
      >
        <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-3 text-xs font-bold text-[#eef4ff]">
          <span>
            Body Exposure Hub <span className="ml-2 font-normal text-[#a9b9cf]">· Vitals, Wearables, ID Pass &amp; 3D Face</span>
          </span>
          <span className="text-[11px] font-semibold text-[#5ff2a7]">Show / Hide ▾</span>
        </summary>
        <div className="pt-2">
          <Suspense fallback={null}>
            <BodyExposureLocalHub compact />
          </Suspense>
        </div>
      </details>
    </div>
  )
}
