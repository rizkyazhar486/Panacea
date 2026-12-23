import { IconActivity, IconHeart, IconHome, IconStethoscope, IconUser } from '../icons'
import type { SuperPageId } from '../../lib/superPages'
import FeatureMapOrbit from './FeatureMapOrbit'

const ASSISTED_MAP_ICONS = {
  home: IconHome,
  body: IconActivity,
  clinical: IconStethoscope,
  'for-you': IconUser,
} satisfies Record<SuperPageId, typeof IconHeart>

export default function AssistedMapDrawer() {
  return <FeatureMapOrbit icons={ASSISTED_MAP_ICONS} />
}
