import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { hariIni } from '../../lib/tanggal'
import { useStore, uid, OWNER_EMAIL } from '../../lib/store'
import { Wordmark } from '../../components/Logo'
import { inputClass, SearchableSelect } from '../../components/ui'
import { IconSun, IconMoon } from '../../components/icons'
import { api, backendEnabled, renderGoogleButton, type Health } from '../../lib/api'
import { getTheme, toggleTheme, type Theme } from '../../lib/theme'
import { ageFromDob } from '../../lib/anthro'
import type { Account, Role } from '../../lib/types'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { listRememberedAccounts } from '../../domains/identity/bootVitals'
import { DEVICE_GUEST_STORAGE_KEY, deviceGuestProfile } from '../../domains/identity/deviceGuest'
import { getGoogleClientIdStorage, readCachedGoogleClientId, rememberGoogleClientId, resolveGoogleClientId } from '../../domains/identity/googleClientId'
import { STR_ROLES, ROLES, LOGIN_PILLS } from './loginData'
import './login.css'
import { EmailOtpLogin } from './components/EmailOtpLogin'
import {
  getEmailError,
  getFullNameError,
  getStrError,
  isValidEmail,
  isValidFullName,
  isValidGraduationYear,
  isValidStrNumber,
  sanitizeDigits,
  sanitizeEmail,
  sanitizeFullName,
  sanitizeStrNumber,
} from '../../shared/validation/formValidation'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'

// Modal legal & QR/Passkey dimuat saat dibuka agar tidak membebani bundel awal.
const LegalModal = lazy(() => import('./components/LegalModal').then((m) => ({ default: m.LegalModal })))
const QrHealthPassModal = lazy(() => import('../../components/QrHealthPassModal').then((m) => ({ default: m.QrHealthPassModal })))

/* ── Form Field Helper ────────────────────────────────────────── */

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string
  required?: boolean
  error?: string | null
  children: React.ReactNode
}) {
  return (
    <div className="w-full">
      <label
        className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em]"
        style={{ color: 'var(--text-secondary)' }}
      >
        {label}{' '}
        {required && (
          <span aria-hidden="true" style={{ color: 'var(--accent-brand)' }}>
            *
          </span>
        )}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  )
}

function Mini({
  label,
  value,
  onChange,
  placeholder,
  numeric,
  maxLength,
  error,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  numeric?: boolean
  maxLength?: number
  error?: string | null
}) {
  return (
    <div className="w-full">
      <label className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </label>
      <input
        className={`${inputClass} ${numeric ? 'pmd-num' : ''}`}
        value={value}
        onChange={(e) => onChange(numeric ? sanitizeDigits(e.target.value, maxLength) : e.target.value)}
        placeholder={placeholder}
        inputMode={numeric ? 'numeric' : undefined}
        maxLength={maxLength}
      />
      {error && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  )
}

/* ── Main Login ──────────────────────────────────────────────── */

export function Login({ onBack }: { onBack?: () => void }) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { login, sendEmail, state } = useStore()
  const [authMode, setAuthMode] = useState<'masuk' | 'daftar'>('masuk')
  const [role, setRole] = useState<Role>('pasien')
  const [pilihPeran, setPilihPeran] = useState(false)
  const [f, setF] = useState({
    email: '', name: '', sex: 'L' as 'L' | 'P', dob: '',
    occupation: '', background: '',
    str: '', gelar: '', keahlian: '', universitas: '',
    tahunLulus: '', spesialis: '', subspesialis: '', pdfName: '',
  })
  const [touched, setTouched] = useState<{ email?: boolean; name?: boolean; str?: boolean; tahunLulus?: boolean }>({})
  const [error, setError] = useState('')
  const [consent, setConsent] = useState(false)
  const [showLegal, setShowLegal] = useState(false)
  const [accessModal, setAccessModal] = useState<'authenticator' | 'qr' | null>(null)
  const [theme, setTheme] = useState<Theme>(getTheme)
  const [health, setHealth] = useState<Health | null>(null)
  // The button no longer waits for the backend: built-in ID or the last confirmed one render it at once.
  const [cachedGoogleId] = useState(() => readCachedGoogleClientId(getGoogleClientIdStorage()))
  const googleClient = resolveGoogleClientId({ server: health?.googleClientId, build: import.meta.env.VITE_GOOGLE_CLIENT_ID, cache: cachedGoogleId })
  const googleClientId = googleClient?.id ?? null
  const [googleStatus, setGoogleStatus] = useState<'idle' | 'connecting' | 'ready' | 'unavailable'>(
    backendEnabled ? 'connecting' : 'idle',
  )
  const [healthRetrySeed, setHealthRetrySeed] = useState(0)
  const [emailVerificationVersion, setEmailVerificationVersion] = useState(0)

  const rememberedAccounts = listRememberedAccounts({
    profiles: state.profiles,
    patients: state.patients,
    ownerEmail: OWNER_EMAIL,
  })

  const completeQuickSignIn = (profile: { email: string; name?: string; role?: Role; patientId?: string }) => {
    const cleanEmail = profile.email.trim().toLowerCase()
    const targetRole = profile.role ?? role
    const isOwner = cleanEmail === OWNER_EMAIL.toLowerCase()
    setConsent(true)
    consentRef.current = true
    setError('')
    void finish({
      id: `local:${encodeURIComponent(cleanEmail)}`,
      email: cleanEmail,
      name: profile.name?.trim() || cleanEmail.split('@')[0],
      role: targetRole,
      patientId: profile.patientId,
      isOwner,
      isSubscriber: targetRole === 'owner' || isOwner,
      loggedAt: new Date().toISOString(),
      str: STR_ROLES.includes(targetRole) ? f.str.trim() || undefined : undefined,
      strStatus: STR_ROLES.includes(targetRole) ? 'pending' : 'none',
      consentAt: new Date().toISOString(),
    })
  }

  // Sesi tamu: works when Google or the server is unavailable. Always a plain patient session with a
  // device-scoped identity (never the owner, an admin or a named clinician), and it needs the same privacy consent.
  const continueOnThisDevice = () => {
    if (!consentOk()) return
    let deviceId = ''
    try {
      deviceId = localStorage.getItem(DEVICE_GUEST_STORAGE_KEY) || ''
      if (deviceId.length < 8) {
        deviceId = `${uid()}${Date.now().toString(36)}`
        localStorage.setItem(DEVICE_GUEST_STORAGE_KEY, deviceId)
      }
    } catch {
      deviceId = `${uid()}${Date.now().toString(36)}`
    }
    const guest = deviceGuestProfile(deviceId)
    if (!guest) {
      setError('Tidak dapat membuat sesi di perangkat ini. Masuk dengan email di bawah.')
      return
    }
    completeQuickSignIn(guest)
  }

  const roleRef = useRef<Role>('pasien')
  const consentRef = useRef(false)
  const gbtn = useRef<HTMLDivElement>(null)

  // Derived flags
  const clinical = STR_ROLES.includes(role)
  const simple = role === 'admin' || role === 'owner'
  const cur = ROLES.find(r => r.id === role)!
  const hasOptionalFields = authMode === 'daftar' && !simple && (clinical || role === 'pasien')

  // Strict form validation
  const isEmailValid = isValidEmail(f.email)
  const isNameValid = isValidFullName(f.name)
  const isStrValid = !clinical || isValidStrNumber(f.str)
  const isYearValid = isValidGraduationYear(f.tahunLulus)
  const isFormValid = authMode === 'masuk'
    ? isEmailValid && consent
    : isEmailValid && isNameValid && isStrValid && isYearValid && consent

  const emailInlineError = touched.email ? getEmailError(f.email) : null
  const nameInlineError = touched.name && authMode === 'daftar' ? getFullNameError(f.name) : null
  const strInlineError = touched.str && authMode === 'daftar' && clinical ? getStrError(f.str) : null
  const yearInlineError =
    touched.tahunLulus && f.tahunLulus && !isYearValid
      ? `Masukkan tahun kelulusan 4 digit yang valid (1950–${new Date().getFullYear() + 1}).`
      : null

  useEffect(() => { roleRef.current = role }, [role])
  useEffect(() => { consentRef.current = consent }, [consent])

  useEffect(() => {
    if (!backendEnabled) {
      setGoogleStatus('idle')
      return
    }
    let batal = false
    setGoogleStatus('connecting')
    const delaysMs = [0, 2500, 5000, 8000]
    const coba = async () => {
      for (let i = 0; i < delaysMs.length; i++) {
        if (delaysMs[i] > 0) await new Promise((r) => setTimeout(r, delaysMs[i]))
        if (batal) return
        try {
          const h = await api.health()
          if (batal) return
          setHealth(h)
          if (h?.features?.google) rememberGoogleClientId(getGoogleClientIdStorage(), h?.googleClientId)
          setGoogleStatus(h?.features?.google && h?.googleClientId ? 'ready' : 'unavailable')
          return
        } catch {
          if (batal) return
        }
      }
      if (!batal) setGoogleStatus('unavailable')
    }
    void coba()
    return () => { batal = true }
  }, [healthRetrySeed])

  useEffect(() => {
    if (!googleClientId || !gbtn.current) return
    renderGoogleButton(
      gbtn.current,
      googleClientId,
      cred => {
        if (!consentRef.current) {
          setError('Harap setujui Syarat Layanan & Kebijakan Privasi terlebih dahulu.')
          return
        }
        setError('')
        api.googleLogin(cred, roleRef.current)
          .then(a => login({
            ...a,
            isOwner: a.email.toLowerCase() === OWNER_EMAIL,
            isSubscriber: a.role === 'owner',
            consentAt: new Date().toISOString(),
            strStatus: STR_ROLES.includes(a.role) ? 'pending' : 'none',
          }))
          .catch(() => setError(health
            ? 'Verifikasi Google OAuth gagal atau origin belum terdaftar. Masuk dengan email di bawah.'
            : 'Server sedang bangun. Coba tombol Google lagi dalam beberapa detik.'))
      },
      { theme: theme === 'dark' ? 'filled_black' : 'outline' },
    ).catch(() => setError('Tombol Google Sign-In tidak dapat dimuat (periksa origin/koneksi). Masuk dengan email di bawah.'))
  }, [googleClientId, health, login, theme])

  function consentOk() {
    if (!consent) {
      setError('Harap setujui Syarat Layanan & Kebijakan Privasi.')
      return false
    }
    if (authMode === 'daftar' && clinical && !isValidStrNumber(f.str)) {
      setTouched((t) => ({ ...t, str: true }))
      setError('Nomor STR yang valid wajib diisi untuk peran tenaga medis ini.')
      return false
    }
    setError('')
    return true
  }

  async function finish(acc: Account) {
    if (backendEnabled && clinical && acc.str) {
      try {
        await api.saveSettings({ str: acc.str })
        await api.submitApplication({
          str: acc.str, gelar: f.gelar.trim(), keahlian: f.keahlian.trim(),
          universitas: f.universitas.trim(), tahunLulus: f.tahunLulus.trim(),
          spesialis: f.spesialis.trim(), subspesialis: f.subspesialis.trim(), pdfName: f.pdfName,
        })
      } catch {
        setError('Gagal menyimpan data STR atau mengirim permohonan verifikasi ke server. Periksa koneksi lalu coba lagi.')
        return
      }
    }
    login(acc)
    sendEmail({
      id: uid(), to: acc.email,
      subject: 'Selamat Datang di Panaceamed.id',
      body: clinical
        ? `Halo ${acc.name}, permohonan akun Anda (${acc.role}) telah diterima dan sedang menunggu verifikasi STR sebelum akses klinis aktif.`
        : `Halo ${acc.name}, akun Anda (${acc.role}) telah aktif dan siap digunakan.`,
      at: new Date().toISOString(),
    })
  }

  const verificationOptions = useRef<HTMLDivElement>(null)

  function showVerification() {
    setError('Verifikasi akun melalui Google atau kode email yang tersedia untuk menyinkronkan perangkat.')
    verificationOptions.current?.scrollIntoView({ block: 'center' })
  }

  function doLogin() {
    setTouched({ email: true, name: true, str: true, tahunLulus: true })
    if (!consentOk()) return
    const email = f.email.trim().toLowerCase()
    if (!isValidEmail(email)) {
      setError('Masukkan alamat email aktif dengan format yang benar (contoh: nama@domain.com).')
      return
    }
    if (authMode === 'daftar' && !isValidFullName(f.name)) {
      setError('Nama lengkap minimal 2 huruf dan tidak boleh berupa angka.')
      return
    }
    if (authMode === 'daftar' && !isValidGraduationYear(f.tahunLulus)) {
      setError('Periksa kembali tahun kelulusan (4 digit angka).')
      return
    }
    const isOwner = email === OWNER_EMAIL.toLowerCase()
    if (role === 'admin' && !isOwner && !state.adminEmails.includes(email)) {
      setError('Email ini belum terdaftar dengan otorisasi Faskes / Admin.')
      return
    }
    setError('')
    const displayName = f.name.trim() || email.split('@')[0]
    const accountId = `local:${encodeURIComponent(email)}`
    const acc: Account = {
      id: accountId,
      email, name: displayName, role,
      isSubscriber: role === 'owner', loggedAt: new Date().toISOString(),
      sex: simple ? undefined : f.sex,
      dob: simple || !f.dob ? undefined : f.dob,
      age: simple || !f.dob ? undefined : ageFromDob(f.dob),
      occupation: f.occupation.trim() || undefined,
      background: f.background.trim() || undefined,
      str: clinical ? f.str.trim() : undefined,
      keahlian: f.keahlian.trim() || undefined, universitas: f.universitas.trim() || undefined,
      tahunLulus: f.tahunLulus.trim() || undefined,
      spesialis: role === 'kontributor' ? f.spesialis.trim() || undefined : undefined,
      gelar: role === 'kontributor' ? f.gelar.trim() || undefined : undefined,
      subspesialis: role === 'verifikator' ? f.subspesialis.trim() || undefined : undefined,
      strStatus: clinical ? 'pending' : 'none', consentAt: new Date().toISOString(), isOwner,
    }
    if (backendEnabled) {
      api.devLogin(acc.email, acc.name, role)
        .then(a => void finish({ ...a, isOwner, isSubscriber: acc.isSubscriber }))
        .catch(showVerification)
      return
    }
    void finish(acc)
  }

  return (
    <div
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
      className="login-page-root grid h-screen overflow-hidden lg:grid-cols-2"
    >
      {/* ── Brand panel (calm Apple-inspired deep emerald forest, zero graph-paper grid, no Prosa i-button) ── */}
      <div className="dark relative hidden h-full flex-col justify-between overflow-hidden border-r border-white/10 bg-gradient-to-br from-[#063623] via-[#042317] to-[#02120b] p-10 text-white lg:flex lg:p-12">
        <div className="relative">
          <Wordmark size={38} onDark />
        </div>
        <div className="relative max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-emerald-300/90">
            Panacea Longitudinal Health OS
          </p>
          <h1 className="mt-3 text-4xl font-bold leading-[1.1] tracking-[-0.03em] text-white">
            AI-EMR &amp; Longevity Medis{' '}
            <span className="text-emerald-300">Ditinjau oleh Klinisi</span>
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-white/80">
            AI mendukung anamnesis dan edukasi kesehatan dengan peninjauan klinisi berizin. Rekam medis terstruktur serta pemantauan vitalitas berkelanjutan dalam satu identitas kesehatan.
          </p>
          <div className="mt-4">
            <BatasKlaimKesehatan
              permukaan="care.login"
              className="mt-0 inline-block text-left text-[12px] leading-snug text-emerald-200/80"
            />
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {LOGIN_PILLS.map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-emerald-100"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
        <p className="relative text-xs leading-relaxed text-white/65">
          AI mendukung analisis data medis dan tidak menggantikan keputusan klinisi berizin.
        </p>
      </div>

      {/* ── Form panel (Clean, calm, vertically centered without top clipping) ──── */}
      <div className="login-form-panel relative flex h-full flex-col items-center overflow-y-auto px-6 sm:px-10">
        <div className="my-auto w-full max-w-[440px] py-8">
          {/* Top bar controls */}
          <div className="mb-5 flex items-center justify-between">
            {onBack ? (
              <button
                type="button"
                data-pmd-native="true"
                onClick={onBack}
                className="pmd-btn-secondary inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
              >
                <span aria-hidden="true">‹</span>
                <span>{tr('Back to home')}</span>
              </button>
            ) : (
              <div />
            )}

            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setTheme(toggleTheme())}
              className="pmd-btn-secondary grid h-9 w-9 cursor-pointer place-items-center rounded-full"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
            >
              {theme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
            </button>
          </div>

          <div className="space-y-4">
            <div className="lg:hidden">
              <Wordmark size={32} />
            </div>

            {/* ── Mode Auth: Apple Segmented Switch (distinct active vs inactive, immune to v46) ── */}
            <div className="login-auth-switch" role="tablist" aria-label="Mode autentikasi">
              <button
                type="button"
                role="tab"
                data-pmd-native="true"
                aria-selected={authMode === 'masuk'}
                data-active={authMode === 'masuk' ? 'true' : 'false'}
                onClick={() => { setAuthMode('masuk'); setError('') }}
                className="login-auth-tab"
              >
                Masuk ke Akun
              </button>
              <button
                type="button"
                role="tab"
                data-pmd-native="true"
                aria-selected={authMode === 'daftar'}
                data-active={authMode === 'daftar' ? 'true' : 'false'}
                onClick={() => { setAuthMode('daftar'); setError('') }}
                className="login-auth-tab"
              >
                Daftar Baru
              </button>
            </div>

            <div>
              <h2 className="pmd-type-title text-2xl font-bold">
                {authMode === 'masuk' ? tr('Sign in to your account') : tr('Create a Panaceamed account')}
              </h2>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-tertiary)' }}>
                {authMode === 'masuk'
                  ? tr('Your gateway to medical records and precision longevity health.')
                  : tr('Choose a role and register for digital medical-record access.')}
              </p>
            </div>

            {/* ── Peran: Segmented switch (Hanya di mode Daftar Baru) ── */}
            {authMode === 'daftar' && (
              <div className="space-y-2.5">
                <div className="login-role-switch" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    data-pmd-native="true"
                    aria-selected={role === 'pasien' && !pilihPeran}
                    data-active={role === 'pasien' && !pilihPeran ? 'true' : 'false'}
                    onClick={() => { setRole('pasien'); setPilihPeran(false) }}
                    className="login-role-tab"
                  >
                    <span>Pasien &amp; Publik</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-pmd-native="true"
                    aria-selected={pilihPeran || role !== 'pasien'}
                    data-active={pilihPeran || role !== 'pasien' ? 'true' : 'false'}
                    onClick={() => {
                      if (role === 'pasien') setRole('dokter')
                      setPilihPeran(true)
                    }}
                    className="login-role-tab"
                  >
                    <span>Klinisi (STR) &amp; Faskes</span>
                  </button>
                </div>

                {/* Sub-role pills */}
                {(pilihPeran || role !== 'pasien') && (
                  <div className="pmd-surface-grouped space-y-2 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--text-tertiary)' }}>
                        {tr('Selected role')}
                      </span>
                      <span className="font-semibold" style={{ color: 'var(--accent-brand)' }}>
                        {clinical ? tr('STR credential required') : tr('Facility / admin authorisation')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {ROLES.filter(r => r.id !== 'pasien' && r.id !== 'owner').map(r => {
                        const isSelected = role === r.id
                        return (
                          <button
                            key={r.id}
                            type="button"
                            data-pmd-native="true"
                            onClick={() => setRole(r.id)}
                            data-selected={isSelected ? 'true' : 'false'}
                            className="login-subrole-btn"
                          >
                            {isSelected && <span className="text-[11px] font-bold">✓</span>}
                            <span>{r.title}</span>
                          </button>
                        )
                      })}
                    </div>
                    <p className="text-[11px] leading-snug" style={{ color: 'var(--text-tertiary)' }}>
                      {cur.desc}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ── 1-Click Google Sign-In, Authenticator & QR Access ── */}
            <div ref={verificationOptions} className="space-y-2.5">
              {rememberedAccounts.length > 0 && (
                <div className="space-y-1.5">
                  {rememberedAccounts.slice(0, 2).map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      data-pmd-native="true"
                      onClick={() => {
                        if (!backendEnabled) return completeQuickSignIn(acc)
                        if (acc.email !== f.email || (acc.role ?? role) !== role) setEmailVerificationVersion(version => version + 1)
                        setF(prev => ({ ...prev, email: acc.email, name: acc.name ?? '' }))
                        setRole(acc.role ?? role)
                        showVerification()
                      }}
                      data-testid="remembered-account-btn"
                      className="login-submit-btn flex w-full items-center justify-between rounded-full px-4 py-2.5 text-xs"
                    >
                      <span className="truncate font-semibold">Lanjutkan sebagai {acc.name}</span>
                      <span className="shrink-0 opacity-85">{backendEnabled ? 'Verifikasi →' : '1-Tap →'}</span>
                    </button>
                  ))}
                </div>
              )}

              {googleClientId ? (
                <div className="space-y-1.5" data-testid="google-signin-slot">
                  {/* Clipped rounded wrapper prevents white GSI iframe corner artifacts in dark mode */}
                  <div className="mx-auto flex min-h-[44px] w-full max-w-[320px] items-center justify-center overflow-hidden rounded-xl">
                    <div ref={gbtn} className="flex min-h-[44px] w-full justify-center overflow-hidden rounded-lg" />
                  </div>
                  {!consent && (
                    <p className="text-center text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      Centang persetujuan privasi di bawah sebelum masuk dengan Google.
                    </p>
                  )}
                </div>
              ) : backendEnabled && googleStatus === 'connecting' ? (
                <div
                  data-testid="google-signin-connecting"
                  className="pmd-surface-grouped flex min-h-[44px] items-center justify-center px-3 text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                  role="status"
                  aria-live="polite"
                >
                  Menghubungkan Google Sign-In…
                </div>
              ) : backendEnabled && googleStatus === 'unavailable' ? (
                <button
                  type="button"
                  data-pmd-native="true"
                  data-testid="google-signin-retry"
                  onClick={() => setHealthRetrySeed((n) => n + 1)}
                  className="pmd-btn-secondary flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-xl px-3 text-xs font-semibold"
                >
                  Muat ulang Google Sign-In
                </button>
              ) : null}

              {authMode === 'masuk' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setAccessModal('authenticator')}
                  data-testid="open-passkey-modal-btn"
                  className="pmd-btn-secondary flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold"
                  title="Authenticator / Passkey (TouchID / FaceID / Kode 6 Digit)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>Passkey / 6-Digit</span>
                </button>
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setAccessModal('qr')}
                  data-testid="open-qr-modal-btn"
                  className="pmd-btn-secondary flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold"
                  title="Pindai QR / Barcode Health Pass"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <path d="M14 14h3v3h-3zM20 14v7h-6" />
                  </svg>
                  <span>QR &amp; Barcode</span>
                </button>
              </div>
              )}
            </div>

            <div className="flex items-center gap-3 text-[11px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
              <span className="h-px flex-1" style={{ backgroundColor: 'var(--separator)' }} />
              <span>atau {authMode === 'masuk' ? 'masuk dengan email' : 'daftar dengan email'}</span>
              <span className="h-px flex-1" style={{ backgroundColor: 'var(--separator)' }} />
            </div>

            {/* ── Single Unified Core Inputs with Real-Time Inline Validation ── */}
            <div className="space-y-3">
              <Field label="Alamat Email" required error={emailInlineError}>
                <input
                  className={`${inputClass} ${emailInlineError ? 'border-rose-500 focus:border-rose-500' : ''}`}
                  value={f.email}
                  onChange={(e) => {
                    setF(p => ({ ...p, email: sanitizeEmail(e.target.value) }))
                    if (error) setError('')
                  }}
                  onBlur={() => setTouched(t => ({ ...t, email: true }))}
                  type="email"
                  placeholder="nama@email.com"
                  autoComplete="email"
                  aria-invalid={Boolean(emailInlineError)}
                />
              </Field>

              {authMode === 'daftar' && (
                <Field label={tr('Full name')} required error={nameInlineError}>
                  <input
                    className={`${inputClass} ${nameInlineError ? 'border-rose-500 focus:border-rose-500' : ''}`}
                    value={f.name}
                    onChange={(e) => {
                      setF(p => ({ ...p, name: sanitizeFullName(e.target.value) }))
                      if (error) setError('')
                    }}
                    onBlur={() => setTouched(t => ({ ...t, name: true }))}
                    placeholder={
                      role === 'pasien'
                        ? 'Nama lengkap Anda'
                        : role === 'admin'
                        ? 'Nama Penanggung Jawab / Nama Faskes'
                        : 'dr. Nama Lengkap, Sp.X'
                    }
                    autoComplete="name"
                    aria-invalid={Boolean(nameInlineError)}
                  />
                </Field>
              )}

              {/* STR — Only shown in register mode for clinical roles */}
              {authMode === 'daftar' && clinical && (
                <Field label="Nomor STR / Kredensial Medis" required error={strInlineError}>
                  <input
                    className={`${inputClass} pmd-num ${strInlineError ? 'border-rose-500 focus:border-rose-500' : ''}`}
                    value={f.str}
                    onChange={(e) => {
                      setF(p => ({ ...p, str: sanitizeStrNumber(e.target.value) }))
                      if (error) setError('')
                    }}
                    onBlur={() => setTouched(t => ({ ...t, str: true }))}
                    placeholder="Contoh: 31.1.1.100.1.23.123456"
                    aria-invalid={Boolean(strInlineError)}
                  />
                </Field>
              )}
            </div>

            {/* ── Optional OTP Login sharing the SAME single email field (zero duplicate input) ── */}
            {health?.features.otpEmail && (
              <EmailOtpLogin
                key={emailVerificationVersion}
                role={role}
                consent={consent}
                hideEmailInput
                consentOk={consentOk}
                name={f.name}
                str={f.str}
                email={f.email}
                setEmail={v => setF(p => ({ ...p, email: v }))}
                onLogin={finish}
              />
            )}

            {/* ── Progressive Disclosure: Optional Extra Details ── */}
            {hasOptionalFields && (
              <details className="pmd-surface-grouped group p-3 text-xs">
                <summary className="flex cursor-pointer select-none list-none items-center justify-between font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  <span>Profil Opsional</span>
                  <span className="text-[10px] transition-transform group-open:rotate-180" style={{ color: 'var(--text-tertiary)' }}>▼</span>
                </summary>
                <div className="mt-3 space-y-3 pt-3" style={{ borderTop: '1px solid var(--separator)' }}>
                  {!simple && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Jenis Kelamin
                        </label>
                        <SearchableSelect
                          className={`${inputClass} h-[42px]`}
                          value={f.sex}
                          onChange={e => setF(p => ({ ...p, sex: e.target.value as 'L' | 'P' }))}
                        >
                          <option value="L">Laki-laki</option>
                          <option value="P">Perempuan</option>
                        </SearchableSelect>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Tanggal Lahir
                        </label>
                        <input
                          className={`${inputClass} pmd-num h-[42px]`}
                          value={f.dob}
                          onChange={e => setF(p => ({ ...p, dob: e.target.value }))}
                          type="date"
                          max={hariIni()}
                        />
                        {f.dob && (
                          <p className="pmd-num mt-0.5 text-[10px]" style={{ color: 'var(--accent-brand)' }}>
                            Usia: {ageFromDob(f.dob)} tahun
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {clinical && (
                    <div className="space-y-2.5 pt-2.5" style={{ borderTop: '1px solid var(--separator)' }}>
                      <p className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Riwayat Akademik &amp; Kredensial Medis
                      </p>
                      {role === 'kontributor' && (
                        <div className="grid grid-cols-2 gap-2">
                          <Mini label="Gelar Akademik" value={f.gelar} onChange={v => setF(p => ({ ...p, gelar: v }))} placeholder="dr., Sp.PD" />
                          <Mini label="Spesialisasi" value={f.spesialis} onChange={v => setF(p => ({ ...p, spesialis: v }))} placeholder="Penyakit Dalam" />
                        </div>
                      )}
                      {role === 'verifikator' && (
                        <Mini label="Subspesialisasi" value={f.subspesialis} onChange={v => setF(p => ({ ...p, subspesialis: v }))} placeholder="Gastroenterohepatologi" />
                      )}
                      <Mini label="Bidang Keahlian" value={f.keahlian} onChange={v => setF(p => ({ ...p, keahlian: v }))} placeholder="Kardiologi, longevity" />
                      <div className="grid grid-cols-2 gap-2">
                        <Mini label="Universitas / Almamater" value={f.universitas} onChange={v => setF(p => ({ ...p, universitas: v }))} placeholder="Universitas Indonesia" />
                        <Mini
                          label="Tahun Kelulusan"
                          value={f.tahunLulus}
                          onChange={(v) => {
                            setF(p => ({ ...p, tahunLulus: v }))
                            setTouched(t => ({ ...t, tahunLulus: true }))
                          }}
                          placeholder="2018"
                          numeric
                          maxLength={4}
                          error={yearInlineError}
                        />
                      </div>
                      <div>
                        <span className="mb-1.5 block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Unggah Berkas Kredensial (PDF)
                        </span>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            id="login-str-pdf"
                            type="file"
                            accept="application/pdf"
                            onChange={e => setF(p => ({ ...p, pdfName: e.target.files?.[0]?.name ?? '' }))}
                            className="sr-only"
                          />
                          <label
                            htmlFor="login-str-pdf"
                            className="pmd-btn-secondary inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold"
                          >
                            Pilih Berkas PDF
                          </label>
                          <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: f.pdfName ? 'var(--accent-brand)' : 'var(--text-tertiary)' }}>
                            {f.pdfName ? `✓ ${f.pdfName}` : 'Belum ada berkas dipilih'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {role === 'pasien' && (
                    <div className="space-y-2 pt-2.5" style={{ borderTop: '1px solid var(--separator)' }}>
                      <Mini label="Profesi / Pekerjaan" value={f.occupation} onChange={v => setF(p => ({ ...p, occupation: v }))} placeholder="Karyawan, Wiraswasta, dll." />
                      <Mini label="Riwayat Kesehatan Singkat" value={f.background} onChange={v => setF(p => ({ ...p, background: v }))} placeholder="Riwayat alergi, hipertensi keluarga, dll." />
                    </div>
                  )}
                </div>
              </details>
            )}

            {/* ── Checkbox Persetujuan ── */}
            <div className="space-y-1.5">
              <div
                className="pmd-surface-grouped flex items-start gap-3 p-3.5 text-xs leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                <input
                  id="login-consent-checkbox"
                  type="checkbox"
                  checked={consent}
                  onChange={e => {
                    setConsent(e.target.checked)
                    if (e.target.checked && error.includes('setujui')) setError('')
                  }}
                  className="mt-[2px] h-4 w-4 shrink-0 cursor-pointer rounded accent-[#00a857]"
                />
                <div className="min-w-0 flex-1">
                  <label htmlFor="login-consent-checkbox" className="cursor-pointer select-none">
                    Saya menyetujui{' '}
                  </label>
                  <button
                    type="button"
                    data-pmd-native="true"
                    data-touch-compact="true"
                    onClick={() => setShowLegal(true)}
                    className="login-inline-link"
                  >
                    Syarat Layanan &amp; Kebijakan Privasi
                  </button>
                  <label htmlFor="login-consent-checkbox" className="cursor-pointer select-none">
                    . AI adalah asisten analitis suportif, bukan pengganti konsultasi langsung dengan dokter.
                  </label>
                </div>
              </div>

              {error && (
                <div role="alert" className="px-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}
            </div>

            {/* ── Primary Submit Button (strictly disabled until all required fields & consent are valid) ── */}
            <button
              type="button"
              data-pmd-native="true"
              onClick={doLogin}
              disabled={!isFormValid}
              className="login-submit-btn flex w-full items-center justify-center gap-2 rounded-full py-3"
            >
              {!isEmailValid
                ? 'Lengkapi Alamat Email yang Valid'
                : authMode === 'daftar' && !isNameValid
                ? 'Lengkapi Nama Lengkap Anda'
                : authMode === 'daftar' && clinical && !isStrValid
                ? 'Masukkan Nomor STR yang Valid'
                : authMode === 'daftar' && !isYearValid
                ? 'Perbaiki Tahun Kelulusan'
                : !consent
                ? 'Centang Persetujuan untuk Lanjut'
                : authMode === 'masuk'
                ? 'Masuk ke Akun Sekarang →'
                : `Daftar sebagai ${cur.title} →`}
            </button>

            {/* Opsi sekunder disembunyikan: sesi tamu tetap tersedia bila Google/server tidak aktif. */}
            <details className="pt-1 text-center">
              <summary className="cursor-pointer text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                Opsi lain
              </summary>
              <button
                type="button"
                data-pmd-native="true"
                onClick={continueOnThisDevice}
                disabled={!consent}
                data-testid="device-session-btn"
                className="pmd-btn-secondary mt-2 flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-full px-4 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {consent ? 'Lanjut sebagai tamu' : 'Centang persetujuan untuk lanjut sebagai tamu'}
              </button>
            </details>
          </div>
        </div>

        {showLegal && <Suspense fallback={null}><LegalModal onClose={() => setShowLegal(false)} /></Suspense>}
        {accessModal && (
          <Suspense fallback={null}>
            <QrHealthPassModal
              open
              initialTab={accessModal}
              onClose={() => setAccessModal(null)}
              onAuthenticate={completeQuickSignIn}
            />
          </Suspense>
        )}
      </div>
    </div>
  )
}
