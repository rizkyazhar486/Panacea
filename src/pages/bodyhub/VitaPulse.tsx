import { Fold } from '../../shared/ui/Fold'
import { useStore } from '../../lib/store'
import { PusatKesehatanRealtime } from '../social/Feed'
import { VideoGallery } from '../../components/VideoGallery'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// VitaPulse — pusat pemantauan kesehatan realtime: kalkulator (BMI, kalori,
// cairan, tensi, VO2Max/Cooper), monitor vital, tidur, pengingat obat, berita,
// edukasi, kuis, asisten AI & deteksi anomali, target, dan ringkasan.
export function VitaPulse() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { account } = useStore()
  if (!account) return null
  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-50 text-2xl">💓</span>
        <div>
          <h1 className="text-lg font-black text-ink">VitaPulse</h1>
          <p className="text-xs text-neutral-500">Monitor & calculate your health in real time</p>
          <BatasKlaimKesehatan permukaan="wellness.vitapulse" className="mt-1 text-[11px] leading-snug text-neutral-500" />
        </div>
      </div>
      <Fold label="Video" className="mb-4">
        <VideoGallery
          icon={<span className="text-lg">🩺</span>}
          title="Educational Videos"
          subtitle={tr('How to measure vital signs correctly')}
          videos={[
            { label: 'Measuring Blood Pressure', cue: 'Sit calmly for 5 min · arm resting on table at heart height · feet flat on floor · don\'t talk', url: 'https://d8j0ntlcm91z4.cloudfront.net/user_3FaS56ACS5VALa5WTIecT6KKkQf/hf_20260702_073025_ac2d37c3-a20e-45c4-ae71-ce92a0be4bc8.mp4' },
          ]}
        />
      </Fold>
      <PusatKesehatanRealtime viewerEmail={account.email} />
    </div>
  )
}
