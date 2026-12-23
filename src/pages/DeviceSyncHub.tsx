import { DeviceQuickSyncCard } from '../components/sync/DeviceQuickSyncCard'
import { BatasKlaimKesehatan } from '../components/BatasKlaimKesehatan'

export function DeviceSyncHub() {
  return (
    <div className="mx-auto w-full max-w-[1580px] space-y-4 pb-10">
      <DeviceQuickSyncCard headerBadge={<BatasKlaimKesehatan permukaan="wellness.health-profile" className="inline-block" />} />
    </div>
  )
}

export default DeviceSyncHub
