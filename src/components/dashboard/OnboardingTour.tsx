import { useEffect, useState } from 'react'
import { AdaptiveDialog } from '../../shared/adaptive/AdaptiveDialog'
import { IconActivity, IconHeart, IconHome, IconSearch, IconSparkle, IconStethoscope } from '../ui/icons'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

const KEY = 'panacea_onboarded_v1'

// First-run tutorial — monochrome Apple-clean icon list inside AdaptiveDialog
// (centered modal on Mac, swipe-to-dismiss bottom sheet on iPhone). Shown once per device.
export function OnboardingTour() {
  const [show, setShow] = useState(() => {
    try { return localStorage.getItem(KEY) !== '1' } catch { return false }
  })
  if (!show) return null
  const close = () => {
    try {
      localStorage.setItem(KEY, '1')
      localStorage.setItem(PROMPT_KEY, '1')
    } catch { /* ignore */ }
    setShow(false)
  }

  const steps = [
    { icon: IconHome, title: 'Home & Today Brief', desc: '3D anatomical stage alongside daily Steps, Sleep, Rest HR, and VO₂ max.' },
    { icon: IconSparkle, title: 'Ask Panacea', desc: 'AI anamnesis, health Q&A, and daily check-in in one tap.' },
    { icon: IconActivity, title: 'Body Explorer & Scan', desc: 'Interactive 3D organs, Device Sync, and biological twin view.' },
    { icon: IconStethoscope, title: 'Clinical Tools', desc: 'Drug dose lookup, calculators, lab workflows, and records.' },
    { icon: IconHeart, title: 'Spaces & Recovery', desc: 'Switch between Human, Health, Clinical, Simulate, Records, and thermal recovery.' },
    { icon: IconSearch, title: 'Quick Search', desc: 'Find any of 195+ features, conditions, drugs, or scores instantly.' },
  ]

  return (
    <AdaptiveDialog
      isOpen={show}
      onClose={close}
      title="Welcome to Panaceamed"
      ariaLabel="New user guide"
      subtitle="Here is how your workspace is organized"
      maxWidth="md"
      footer={(
        <button
          type="button"
          data-pmd-native="true"
          onClick={close}
          className="pmd-btn-primary w-full rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          Get Started
        </button>
      )}
    >
      <div className="divide-y" style={{ borderColor: 'var(--separator)' }}>
        {steps.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                color: 'var(--accent-brand)',
                border: '1px solid var(--separator)',
              }}
              aria-hidden
            >
              <Icon size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                {title}
              </div>
              <div className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {desc}
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdaptiveDialog>
  )
}

const PROMPT_KEY = 'panacea_assessment_prompt_v1'
const ASSESSMENT_KEY = 'pm_assessment_v1'

// Shown once, right after the onboarding tour is dismissed, if the user
// hasn't completed the Initial Assessment (movement/pain/asymmetry screen).
// Skippable — this is a nudge, not a hard gate.
function shouldPrompt(): boolean {
  try {
    const onboarded = localStorage.getItem('panacea_onboarded_v1') === '1'
    const prompted = localStorage.getItem(PROMPT_KEY) === '1'
    const done = JSON.parse(localStorage.getItem(ASSESSMENT_KEY) || '{}').done === true
    return onboarded && !prompted && !done
  } catch { return false }
}

export function AssessmentPrompt() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const [show, setShow] = useState(shouldPrompt)
  useEffect(() => {
    const onOnboarded = () => setShow(shouldPrompt())
    window.addEventListener('panacea:onboarded', onOnboarded)
    return () => window.removeEventListener('panacea:onboarded', onOnboarded)
  }, [])
  if (!show) return null
  function dismiss() { try { localStorage.setItem(PROMPT_KEY, '1') } catch { /* ignore */ }; setShow(false) }
  return (
    <div
      className="fixed bottom-6 right-6 z-40 max-w-sm rounded-3xl border border-emerald-500/20 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:border-white/10 dark:bg-neutral-900/95"
      role="region"
      aria-label="Initial assessment prompt"
    >
      <div className="flex items-start gap-3">
        <div
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            color: 'var(--accent-brand)',
            border: '1px solid var(--separator)',
          }}
          aria-hidden
        >
          <IconActivity size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Before you start training…</div>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Selesaikan <b>Initial Assessment</b> (2–3 menit) untuk personalisasi program latihan Anda.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <a
              href="#/assessment"
              onClick={dismiss}
              className="pmd-btn-primary inline-flex items-center rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              {tr('Start now')} →
            </a>
            <button
              type="button"
              data-pmd-native="true"
              data-touch-compact="true"
              onClick={dismiss}
              className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              {tr('Later')}
            </button>
          </div>
        </div>
        <button
          type="button"
          data-pmd-native="true"
          data-touch-compact="true"
          onClick={dismiss}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-neutral-400 hover:bg-black/5 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-neutral-200"
          aria-label={tr('Dismiss assessment prompt')}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
