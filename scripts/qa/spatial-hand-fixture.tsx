import './spatial-hand-fixture.css'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import SpatialHandControls from '../../src/components/bodyhub/SpatialHandControls'
import type { AtlasRepresentation } from '../../src/components/bodyhub/atlasRepresentation'

function Viewer({ name }: { name: string }) {
  const [appearance, setAppearance] = useState<AtlasRepresentation>('surface')
  const [unfold, setUnfold] = useState(0)
  const [spread, setSpread] = useState<number | null>(null)
  return <section className="lifecycle-atlas-stage" aria-label={name}>
    <SpatialHandControls unfold={unfold} onUnfold={setUnfold} representation={appearance} onRepresentation={setAppearance}
      particles={spread} onParticles={setSpread} onCommand={() => {}} />
    <output>{appearance}</output>
  </section>
}
function Fixture() {
  const [mounted, setMounted] = useState(true)
  return <><button onClick={() => setMounted(!mounted)}>Toggle first viewer</button>
    {mounted && <Viewer name="First atlas" />}<Viewer name="Second atlas" /></>
}
const root = createRoot(document.getElementById('root')!)
if (location.search === '?atlas' || location.search === '?phone') {
  const phone = location.search === '?phone'
  const { Body3D, CT_WINDOWS, MOTION_OFF } = await import('../../src/components/bodyhub/Body3D')
  const { PhoneStage } = await import('../../src/domains/body-exposure/ui/atlas-stage/StageFrame')

  function Stage() {
    const [sheet, setSheet] = useState<'peek' | 'half' | 'full'>('peek')
    const [resets, setResets] = useState(0)
    const [focused, setFocused] = useState(false)
    const viewer = <Body3D spatialInteraction layers={new Set(['skeletal'])} highlighted={[]} focusKeywords={null}
      renderMode="anatomy" ctWindow={CT_WINDOWS[0]} slicePlane="none" slicePos={0.5}
      motion={MOTION_OFF} unfold={0} dissect={0} onPick={() => {}} stageClassName={phone ? 'phone-atlas-stage' : 'atlas-stage'} />
    if (!phone) return viewer

    return <PhoneStage plate="focus" depth={0} viewer={viewer}
      search={<input aria-label="Find anatomy" />} rail={null}
      regionChips={null} referenceChip={null} tabs={null} inspectorHeader={null} inspectorBody={null}
      scaleControl={<button type="button" style={{ minHeight: 44 }}>Scale</button>}
      resetButton={<button type="button" style={{ minHeight: 44 }} onClick={() => setResets(resets + 1)}>Reset</button>}
      depthBadge={null} peekTitle={<output>{resets}</output>}
      peekAction={<button type="button" aria-pressed={focused} style={{ minHeight: 44, minWidth: 68 }} onClick={() => setFocused(!focused)}>Focus</button>}
      sheet={sheet} onSheet={setSheet} depthWords={null} />
  }

  root.render(<Stage />)
} else root.render(<StrictMode><Fixture /></StrictMode>)
