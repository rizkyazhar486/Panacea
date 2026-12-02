import { DigitalTwinScanFlow } from '../components/scan/DigitalTwinScanFlow'
import { BatasKlaimKesehatan } from '../components/BatasKlaimKesehatan'

export function ScanStudio() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-10">
      <DigitalTwinScanFlow headerBadge={<BatasKlaimKesehatan permukaan="body.workspace" className="inline-block" />} />
    </div>
  )
}

export default ScanStudio
