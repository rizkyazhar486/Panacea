import { Link } from 'react-router-dom'
import { PRIVACY_DISCLOSURE } from '../../../domains/privacy'
import { AdaptiveDialog } from '../../../shared/adaptive'

const POLICY_ITEMS = [
  {
    title: 'Clinical authority',
    body: `${PRIVACY_DISCLOSURE.draftReview} ${PRIVACY_DISCLOSURE.clinicalAuthority}`,
  },
  {
    title: 'Data requests',
    body: `${PRIVACY_DISCLOSURE.requests} ${PRIVACY_DISCLOSURE.localReset}`,
  },
  {
    title: 'Sharing',
    body: PRIVACY_DISCLOSURE.sharing,
  },
  {
    title: 'Deployment',
    body: PRIVACY_DISCLOSURE.deployment,
  },
  {
    title: 'Retention',
    body: PRIVACY_DISCLOSURE.retention,
  },
] as const

export function LegalModal({ onClose }: { onClose: () => void }) {
  return (
    <AdaptiveDialog
      isOpen
      onClose={onClose}
      maxWidth="lg"
      title="Clinical Consent, Privacy & Terms"
      subtitle={`Informational control disclosures · Last updated ${PRIVACY_DISCLOSURE.reviewedAt}`}
      ariaLabel="Clinical Consent, Privacy & Terms"
      footer={
        <div className="flex w-full flex-col-reverse items-stretch justify-between gap-2.5 sm:flex-row sm:items-center">
          <Link
            to="/legal"
            onClick={onClose}
            className="inline-flex min-h-[42px] items-center justify-center text-xs font-semibold underline underline-offset-2 sm:justify-start"
            style={{ color: 'var(--accent-brand)' }}
          >
            Read full policy and control details →
          </Link>
          <button
            type="button"
            data-pmd-native="true"
            onClick={onClose}
            className="pmd-btn-primary inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full px-5 text-xs font-semibold"
          >
            Close policy summary
          </button>
        </div>
      }
    >
      <div className="divide-y" style={{ borderColor: 'var(--separator)' }}>
        {POLICY_ITEMS.map((item, idx) => (
          <div
            key={item.title}
            className={idx === 0 ? 'pb-3.5' : 'py-3.5 last:pb-0'}
            style={idx > 0 ? { borderTop: '1px solid var(--separator)' } : undefined}
          >
            <h4 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              {item.title}
            </h4>
            <p className="mt-1 text-xs leading-[1.65] sm:text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              {item.body}
            </p>
          </div>
        ))}
      </div>
    </AdaptiveDialog>
  )
}
