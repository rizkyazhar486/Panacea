import { useState, type ReactNode } from 'react'
import { PRIVACY_DISCLOSURE } from '../../domains/privacy'
import { IconShield, IconLock, IconCheck } from '../../components/icons'
import { ASSET_CREDIT_FILES, ATTRIBUTION_GAPS, PROVENANCE_PAGE, UNVERIFIED_PERMISSIONS } from '../../domains/governance/assetAttribution'

// Describe implemented controls without asserting unverified deployment or legal approval.
// Styled in Apple Legal editorial hierarchy: clean solid surfaces, hairline dividers,
// sticky desktop TOC / mobile jump pills (HashRouter-safe scrollIntoView), zero rainbow borders.

type SectionId = 'legal-privacy' | 'legal-security' | 'legal-terms' | 'legal-consent' | 'legal-attribution'

const SECTIONS: { id: SectionId; shortLabel: string; label: string }[] = [
  { id: 'legal-privacy', shortLabel: 'Privacy', label: 'Privacy & Data Protection' },
  { id: 'legal-security', shortLabel: 'Security', label: 'Deployment Security' },
  { id: 'legal-terms', shortLabel: 'Terms', label: 'Terms & Conditions' },
  { id: 'legal-consent', shortLabel: 'Consent', label: 'Informed Consent' },
  { id: 'legal-attribution', shortLabel: 'Sumber', label: 'Sumber dan Lisensi Aset' },
]

const ASSET_BASE = import.meta.env.BASE_URL

// Isinya dibaca dari berkas kreditnya sendiri saat dibuka, bukan disalin ke sini,
// supaya teks atribusi tidak pernah basi dan tidak ada transkripsi yang salah.
function BerkasKredit({ path, label, covers }: { path: string; label: string; covers: string }) {
  const [isi, setIsi] = useState<string | null>(null)
  const [gagal, setGagal] = useState(false)
  const buka = () => {
    if (isi !== null || gagal) return
    fetch(`${ASSET_BASE}${path}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => setIsi(t))
      .catch(() => setGagal(true))
  }
  return (
    <details className="rounded-xl p-3" style={{ backgroundColor: 'var(--surface-secondary)' }} onToggle={buka}>
      <summary className="cursor-pointer text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
        {label}
      </summary>
      <p className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>{covers}</p>
      <p className="mt-1 font-mono text-[11px]" style={{ color: 'var(--text-tertiary)' }}>public/{path}</p>
      {gagal && <p className="mt-2 text-xs">Berkas kreditnya tidak dapat dibaca sekarang, jadi silakan buka jalurnya langsung.</p>}
      {isi !== null && (
        <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{isi}</pre>
      )}
    </details>
  )
}

function LegalSectionCard({
  id,
  icon,
  title,
  subtitle,
  children,
}: {
  id: SectionId
  icon: ReactNode
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="pmd-surface-card scroll-mt-24 p-6 sm:p-8"
    >
      <div className="flex items-start gap-3.5">
        <div
          aria-hidden="true"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            color: 'var(--text-primary)',
            border: '1px solid var(--separator)',
          }}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="pmd-type-title text-lg font-semibold sm:text-xl">{title}</h2>
          {subtitle && (
            <p className="mt-1 text-xs sm:text-[13px]" style={{ color: 'var(--text-tertiary)' }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <hr className="my-5 border-0" style={{ height: '1px', backgroundColor: 'var(--separator)' }} />

      <div className="space-y-4 text-sm leading-[1.7] sm:text-[15px]" style={{ color: 'var(--text-secondary)' }}>
        {children}
      </div>
    </section>
  )
}

function BulletRow({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <li className="list-none">
      {/* Inner flex div keeps bullet and text aligned even under legacy v43 li rules */}
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: 'var(--accent-brand)' }}
        />
        <div className="min-w-0 flex-1">
          {label && (
            <strong className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {label}{' '}
            </strong>
          )}
          <span>{children}</span>
        </div>
      </div>
    </li>
  )
}

export function Legal() {
  const [activeId, setActiveId] = useState<SectionId>('legal-privacy')

  const scrollToSection = (id: SectionId) => {
    setActiveId(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="mx-auto w-full max-w-5xl space-y-8 py-2"
    >
      {/* Editorial Document Header */}
      <header className="pb-6" style={{ borderBottom: '1px solid var(--separator)' }}>
        <p className="pmd-type-eyebrow">Legal &amp; Trust</p>
        <h1 className="pmd-type-display mt-2.5 text-3xl font-bold sm:text-5xl">
          Privacy, Security &amp; Terms
        </h1>
        <p className="pmd-num mt-3 text-xs font-medium sm:text-sm" style={{ color: 'var(--text-tertiary)' }}>
          Informational control disclosures · Last updated {PRIVACY_DISCLOSURE.reviewedAt}
        </p>

        {/* Mobile jump pills (< 1024px) */}
        <nav
          aria-label="Legal sections"
          className="no-scrollbar mt-5 flex items-center gap-2 overflow-x-auto pb-1 lg:hidden"
        >
          {SECTIONS.map((s) => {
            const isActive = activeId === s.id
            return (
              <button
                key={s.id}
                type="button"
                data-pmd-native="true"
                onClick={() => scrollToSection(s.id)}
                className={`min-h-[44px] shrink-0 cursor-pointer rounded-full px-4 text-xs font-semibold ${
                  isActive ? 'pmd-btn-primary' : 'pmd-btn-secondary'
                }`}
              >
                {s.shortLabel}
              </button>
            )
          })}
        </nav>
      </header>

      {/* Dual-Projection Editorial Body: Sticky TOC on Desktop + Optimal Reading Column */}
      <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-10">
        {/* Desktop Sticky Table of Contents */}
        <aside className="hidden lg:sticky lg:top-8 lg:block">
          <p
            className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            On this page
          </p>
          <nav aria-label="On this page" className="space-y-1">
            {SECTIONS.map((s) => {
              const isActive = activeId === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  data-pmd-native="true"
                  onClick={() => scrollToSection(s.id)}
                  aria-current={isActive ? 'location' : undefined}
                  className="flex min-h-[38px] w-full cursor-pointer items-center rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--surface-primary)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--separator)',
                          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-tertiary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  {s.label}
                </button>
              )
            })}
          </nav>
        </aside>

        {/* Main Reading Column */}
        <div className="max-w-2xl space-y-6">
          <LegalSectionCard
            id="legal-privacy"
            icon={<IconShield size={18} />}
            title="Privacy & Data Protection Policy"
            subtitle="Current data controls and their scope"
          >
            <p>
              This page describes data handling controls and their current limits. Health information requires careful access and sharing decisions.
            </p>
            <ul className="m-0 space-y-3 p-0">
              <BulletRow label="Data collected:">
                identity, demographic data, health history, vital signs, diagnostic results, and usage activity.
              </BulletRow>
              <BulletRow label="Purpose:">
                AI-assisted documentation, education and health monitoring. {PRIVACY_DISCLOSURE.draftReview}
              </BulletRow>
              <BulletRow label="Data requests:">
                {PRIVACY_DISCLOSURE.requests} {PRIVACY_DISCLOSURE.localReset}
              </BulletRow>
              <BulletRow label="Sharing controls:">
                {PRIVACY_DISCLOSURE.sharing}
              </BulletRow>
              <BulletRow label="Retention:">
                {PRIVACY_DISCLOSURE.aiProvider} {PRIVACY_DISCLOSURE.retention}
              </BulletRow>
            </ul>
          </LegalSectionCard>

          <LegalSectionCard
            id="legal-security"
            icon={<IconLock size={18} />}
            title="Deployment Security"
            subtitle="Hosting and encryption require deployment evidence"
          >
            <div
              className="flex items-start gap-3 rounded-2xl p-4 text-xs leading-relaxed sm:text-sm"
              style={{
                backgroundColor: 'var(--accent-brand-soft)',
                border: '1px solid var(--separator)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="mt-0.5 shrink-0" style={{ color: 'var(--accent-brand)' }}>
                <IconLock size={16} />
              </span>
              <div>
                <strong className="font-semibold">Deployment settings.</strong>{' '}
                <span style={{ color: 'var(--text-secondary)' }}>{PRIVACY_DISCLOSURE.deployment}</span>
              </div>
            </div>
            <p>{PRIVACY_DISCLOSURE.integration}</p>
          </LegalSectionCard>

          <LegalSectionCard
            id="legal-terms"
            icon={<IconCheck size={18} />}
            title="Terms & Conditions of Service"
            subtitle="Scope of clinical support and user responsibilities"
          >
            <ol className="m-0 space-y-3.5 p-0">
              {[
                <>
                  Panaceamed.id is a clinical support tool.{' '}
                  <strong className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    AI assists, but does not replace, licensed clinicians.
                  </strong>{' '}
                  Final medical decisions rest with the physician.
                </>,
                <>{PRIVACY_DISCLOSURE.clinicalAuthority}</>,
                <>
                  Medication information does not authorize prescribing or dispensing. Treatment decisions remain with authorized healthcare professionals.
                </>,
                <>Users are responsible for the accuracy of the data they enter.</>,
                <>Misuse, including giving medical advice without authority, is prohibited.</>,
              ].map((item, idx) => (
                <li key={idx} className="list-none">
                  <div className="flex items-start gap-3.5">
                    <span
                      className="pmd-num mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--surface-secondary)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--separator)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">{item}</div>
                  </div>
                </li>
              ))}
            </ol>
          </LegalSectionCard>

          <LegalSectionCard
            id="legal-consent"
            icon={<IconShield size={18} />}
            title="Informed Consent"
            subtitle="Key clinical and safety acknowledgments"
          >
            <p>By using Panaceamed.id, you understand and agree that:</p>
            <ul className="m-0 space-y-3 p-0">
              <BulletRow>
                Interactions with the AI are{' '}
                <strong className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  educational &amp; supportive
                </strong>{' '}
                in nature; not a final diagnosis.
              </BulletRow>
              <BulletRow>Diagnosis &amp; treatment still require re-examination by a doctor.</BulletRow>
              <BulletRow>Your health data is processed for service purposes as described in the Privacy Policy.</BulletRow>
              <BulletRow>In an emergency, immediately contact the nearest healthcare facility (Emergency SOS feature).</BulletRow>
            </ul>
          </LegalSectionCard>

          <LegalSectionCard
            id="legal-attribution"
            icon={<IconCheck size={18} />}
            title="Sumber dan Lisensi Aset"
            subtitle="Asal-usul setiap aset yang diterbitkan aplikasi ini"
          >
            <p>
              Setiap kelompok aset di bawah membawa berkas kreditnya sendiri, dan isinya dibaca langsung
              dari berkas itu.
            </p>
            <p>
              Halaman tubuh komputasional punya halaman asal-usulnya sendiri yang lebih rinci.
            </p>
            <p>
              <a className="underline" href={`${ASSET_BASE}${PROVENANCE_PAGE}`} target="_blank" rel="noopener">
                Buka halaman asal-usul tubuh komputasional
              </a>
            </p>
            <div className="space-y-2">
              {ASSET_CREDIT_FILES.map((f) => (
                <BerkasKredit key={f.path} path={f.path} label={f.label} covers={f.covers} />
              ))}
            </div>

            <h3 className="pmd-type-title mt-5 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Izin yang belum terbukti
            </h3>
            {UNVERIFIED_PERMISSIONS.map((izin) => (
              <div key={izin.subject} className="rounded-xl p-3" style={{ backgroundColor: 'var(--surface-secondary)' }}>
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{izin.subject}</p>
                <p className="mt-1 text-xs">{izin.state}</p>
                <p className="mt-1 text-xs">{izin.recorded}</p>
                <p className="mt-1 text-xs">
                  <a className="underline" href={izin.policy} target="_blank" rel="noopener noreferrer">
                    Kebijakan pemakaian ulang resmi ICRP
                  </a>
                </p>
              </div>
            ))}

            <h3 className="pmd-type-title mt-5 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Aset yang asal-usulnya belum lengkap
            </h3>
            <p>
              Kedua aset berikut tetap dipakai aplikasi, dan catatannya tidak diisi dengan tebakan.
            </p>
            {ATTRIBUTION_GAPS.map((celah) => (
              <div key={celah.asset} className="rounded-xl p-3" style={{ backgroundColor: 'var(--surface-secondary)' }}>
                <p className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>public/{celah.asset}</p>
                <p className="mt-1 text-xs">{celah.known}</p>
                <p className="mt-1 text-xs">{celah.needed}</p>
              </div>
            ))}
          </LegalSectionCard>

          {/* Calm Informational Disclosure Footer */}
          <footer className="pmd-surface-grouped p-5 text-center text-xs leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
            These control descriptions are informational, not a certification of legal compliance. Deployment and retention details require operator confirmation. Last updated:{' '}
            <span className="pmd-num font-medium" style={{ color: 'var(--text-secondary)' }}>
              {PRIVACY_DISCLOSURE.reviewedAt}
            </span>.
          </footer>
        </div>
      </div>
    </div>
  )
}
