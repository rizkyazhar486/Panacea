// Composition root for /body-exposure: joins the atlas stage (domain) to the shared 3D viewer (components).
//
// The stage states what it needs from a viewer (AtlasViewerProps) and does not import one — a domain may not
// reach into src/components. This file is the one place that knows both sides. It contains no decisions:
// only the mapping from the stage's contract to the viewer's props and camera channel.

import { lazy, Suspense, useCallback, useMemo } from 'react'
import { metricSnapshot } from '../lib/panaceaLongitudinalState'
import { useOptionalLongitudinalState } from '../lib/useLongitudinalState'
import { Body3D, CT_WINDOWS, MOTION_OFF, type AnatomyLayer } from '../components/bodyhub/Body3D'
import { ScaleViewer } from '../components/bodyhub/ScaleViewer'
// The stage component is React (.tsx); the domain index stays importable from plain Node, so it is reached here
// directly, as src/app may (only domain-to-domain imports must go through an index).
import { useNavigationType, useSearchParams } from 'react-router-dom'
import { SearchableSelect } from '../components/ui/SearchableSelect'
import { BodyExposureAtlasHome } from '../domains/body-exposure/ui/BodyExposureAtlasHome.tsx'
import { BodyVariantPicker } from '../domains/body-exposure/ui/BodyVariantPicker'
import type { AtlasCameraCommand, AtlasViewerProps } from '../domains/body-exposure/engine/atlas-stage/viewerContract.ts'
import type { LatestLab } from '../domains/body-exposure/engine/scale/scaleViewerContract.ts'
import type { BodySystemId } from '../domains/body-exposure/data/bodySystems'

const BodyExposureLocalHub = lazy(() =>
  import('../domains/body-exposure/ui/BodyExposureLocalHub.tsx').then((m) => ({ default: m.BodyExposureLocalHub })),
)

/** The stage fills the box the home gives it; these utilities already exist in the compiled CSS. */
const STAGE_CLASS = 'relative h-full w-full overflow-hidden'

export function AtlasViewer({ layers, dissect, senses, highlighted, focusKeywords, homeFrame, onPick, motion, onMotionStall, cameraReader, resumeCamera }: AtlasViewerProps) {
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
      cameraReader={cameraReader}
      resumeCamera={resumeCamera}
    />
  )
}

/** The viewer listens on this window event; BodyExplorer uses the same channel for its own buttons. */
export function sendCamera(command: AtlasCameraCommand) {
  window.dispatchEvent(new CustomEvent('panacea:body3d-camera', { detail: command }))
}

/**
 * The living whole-body stage on its own, with the scale ladder below the body: BODY (/fitness-hub) and Your Body
 * (/tubuh) both open on it, so every route shows the same body down to the same molecules.
 */
export function BodyAtlasStage({ focusSystem = null }: { focusSystem?: BodySystemId | null }) {
  // Lab entries come from the one canonical longitudinal state (labLongitudinalBridge names them `lab.<id>`).
  const state = useOptionalLongitudinalState()?.state ?? null
  const latestLab = useCallback<LatestLab>((labId) => {
    const latest = state ? metricSnapshot(state, `lab.${labId}`)?.latest : undefined
    if (!latest || typeof latest.value !== 'number') return null
    return { value: latest.value, unit: latest.unit, recordedAt: latest.recordedAt, reviewed: latest.review.state === 'accepted' }
  }, [state])
  // The place on show lives in the address (?node=kidney), pushed so the browser's Back walks back through places.
  const [params, setParams] = useSearchParams()
  const node = params.get('node')
  // Back and Forward arrive as POP: the place opens the way it was left, not the way it opens the first time.
  const walkedBack = useNavigationType() === 'POP'
  const goNode = useCallback((id: string | null) => {
    setParams((current) => { const next = new URLSearchParams(current); if (id) next.set('node', id); else next.delete('node'); return next })
  }, [setParams])
  return <BodyExposureAtlasHome Viewer={AtlasViewer} sendCamera={sendCamera} ScaleViewer={ScaleViewer} latestLab={latestLab} focusSystem={focusSystem} ScenarioPicker={SearchableSelect} node={node} onNode={goNode} walkedBack={walkedBack} />
}

export default function BodyExposureAtlasRoute() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <BodyVariantPicker />
      <BodyAtlasStage />
      <Suspense fallback={null}>
        <BodyExposureLocalHub />
      </Suspense>
    </div>
  )
}
