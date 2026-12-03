import { Reveal } from '../../../components/Reveal'
import { IconCheck } from '../../../components/icons'
import { IconArrowRight } from '../landingSvgs'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'

interface LandingCtaSectionProps {
  onMasuk: () => void
}

export function LandingCtaSection({ onMasuk }: LandingCtaSectionProps) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  return (
    <section className="px-6 pb-20 sm:px-10">
      <Reveal>
        <div className="dark relative mx-auto max-w-5xl overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#065f46] via-[#047857] to-[#064e3b] px-8 py-16 text-center shadow-2xl">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-white/10 via-transparent to-black/25" />
          <div className="relative">
            <h2 className="text-3xl font-extrabold text-white sm:text-5xl tracking-tight">
              {tr('Begin your journey to')} <span className="font-serif-display italic drop-shadow-md" style={{ color: '#fef08a' }}>{tr('health & productive years')}</span>
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-emerald-50 sm:text-base leading-relaxed">
              {tr('Start free — explore structured AI-assisted history taking, verified and supervised by licensed doctors.')}
            </p>
            <button
              type="button"
              data-pmd-native="true"
              onClick={onMasuk}
              className="cta-banner-btn group mt-8 inline-flex min-h-[52px] items-center gap-3 rounded-full py-3.5 pl-8 pr-3 font-extrabold shadow-2xl transition-all duration-300 hover:-translate-y-1 active:scale-[0.98]"
              style={{
                backgroundColor: '#ffffff',
                backgroundImage: 'none',
                color: '#042412',
                boxShadow: '0 20px 40px -10px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.8)',
              }}
            >
              <span className="text-base font-black tracking-tight" style={{ color: '#042412' }}>
                {tr('Start free now')}
              </span>
              <span
                className="cta-arrow-circle grid h-9 w-9 place-items-center rounded-full text-white transition-transform duration-300 group-hover:translate-x-1"
                style={{ backgroundColor: '#047857', color: '#ffffff' }}
              >
                <IconArrowRight size={16} stroke="#ffffff" />
              </span>
            </button>

            {/* Trust & compliance reassurance */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs font-semibold text-emerald-100">
              <span className="flex items-center gap-1.5">
                <IconCheck size={14} className="text-emerald-300" /> {tr('Free self-assessment access')}
              </span>
              <span className="flex items-center gap-1.5">
                <IconCheck size={14} className="text-emerald-300" /> Kepatuhan UU PDP No. 27/2022
              </span>
              <span className="flex items-center gap-1.5">
                <IconCheck size={14} className="text-emerald-300" /> Standar HL7® FHIR Kemenkes
              </span>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  )
}
