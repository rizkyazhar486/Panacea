import { useState } from 'react'
import { OWNER_EMAIL } from '../../../lib/store'
import { inputClass } from '../../../components/ui'
import { api } from '../../../lib/api'
import type { Account, Role } from '../../../lib/types'
import { STR_ROLES } from '../loginData'
import {
  isValidEmail,
  isValidOtpCode,
  sanitizeEmail,
  sanitizeOtpCode,
} from '../../../shared/validation/formValidation'
import { tr } from '../../../lib/i18n'
import { useBahasa } from '../../../lib/useBahasa'

export function EmailOtpLogin({
  role,
  name,
  str,
  email,
  setEmail,
  consent = true,
  hideEmailInput = false,
  consentOk,
  onLogin,
}: {
  role: Role
  name: string
  str: string
  email: string
  setEmail: (v: string) => void
  consent?: boolean
  hideEmailInput?: boolean
  consentOk: () => boolean
  onLogin: (a: Account) => void
}) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)

  const emailReady = isValidEmail(email)
  const canSend = !busy && emailReady && consent
  const canVerify = !busy && isValidOtpCode(code)

  async function start() {
    if (!consentOk()) return
    if (!emailReady) {
      setMsg({ kind: 'error', text: tr('Enter a valid email address first.') })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      await api.emailOtpStart(email.trim())
      setSent(true)
      setMsg({ kind: 'info', text: tr('A 6-digit code has been sent to your email.') })
    } catch {
      setMsg({ kind: 'error', text: tr('Could not send the verification code. Check your connection and try again.') })
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    if (!isValidOtpCode(code)) {
      setMsg({ kind: 'error', text: tr('Enter the 6-digit verification code from your email.') })
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      const cleanEmail = email.trim().toLowerCase()
      const a = await api.emailOtpVerify(cleanEmail, code.trim(), name.trim() || cleanEmail.split('@')[0], role)
      onLogin({
        ...a,
        id: a.id ?? `local:${encodeURIComponent(cleanEmail)}`,
        isOwner: a.email.toLowerCase() === OWNER_EMAIL,
        isSubscriber: role === 'owner',
        str: STR_ROLES.includes(role) ? str.trim() : undefined,
        strStatus: STR_ROLES.includes(role) ? 'pending' : 'none',
        consentAt: new Date().toISOString(),
      })
    } catch {
      setMsg({ kind: 'error', text: tr('The verification code is wrong or has expired.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="pmd-surface-grouped space-y-2.5 p-3.5"
      data-pmd-unclamped="true"
      data-pmd-liquid="off"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--accent-brand)' }}>
            <rect x="2" y="4" width="20" height="16" rx="3" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
          <span>{tr('Quick sign-in with an email OTP code')}</span>
        </div>
        {sent && (
          <button
            type="button"
            data-pmd-native="true"
            onClick={() => { setSent(false); setCode(''); setMsg(null) }}
            className="cursor-pointer text-[11px] font-semibold underline underline-offset-2"
            style={{ color: 'var(--text-tertiary)' }}
          >
            {tr('Resend')}
          </button>
        )}
      </div>

      {!hideEmailInput && (
        <div className="flex gap-2">
          <input
            className={inputClass}
            value={email}
            onChange={(e) => {
              setEmail(sanitizeEmail(e.target.value))
              if (msg) setMsg(null)
            }}
            type="email"
            placeholder="nama@email.com"
            autoComplete="email"
            disabled={sent}
          />
          {!sent && (
            <button
              onClick={() => void start()}
              disabled={!canSend}
              type="button"
              data-pmd-native="true"
              className="pmd-btn-primary min-h-[42px] shrink-0 cursor-pointer rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? 'Mengirim…' : 'Kirim Kode'}
            </button>
          )}
        </div>
      )}

      {hideEmailInput && !sent && (
        <button
          onClick={() => void start()}
          disabled={!canSend}
          type="button"
          data-pmd-native="true"
          className="pmd-btn-secondary flex min-h-[42px] w-full cursor-pointer items-center justify-center rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy
            ? 'Mengirim kode…'
            : !emailReady
            ? 'Isi Alamat Email Valid untuk Kirim OTP'
            : !consent
            ? 'Centang Persetujuan untuk Kirim OTP'
            : 'Kirim Kode OTP ke Email'}
        </button>
      )}

      {sent && (
        <div className="flex gap-2">
          <input
            className={`${inputClass} pmd-num tracking-[0.2em]`}
            value={code}
            onChange={(e) => {
              setCode(sanitizeOtpCode(e.target.value))
              if (msg) setMsg(null)
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6 digit angka"
            aria-label="Kode OTP 6 digit"
          />
          <button
            onClick={() => void verify()}
            disabled={!canVerify}
            type="button"
            data-pmd-native="true"
            className="pmd-btn-primary min-h-[42px] shrink-0 cursor-pointer rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            {busy ? 'Memverifikasi…' : 'Verifikasi'}
          </button>
        </div>
      )}

      {msg && (
        <p
          role={msg.kind === 'error' ? 'alert' : 'status'}
          className={`text-[11px] font-medium ${
            msg.kind === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {msg.text}
        </p>
      )}
    </div>
  )
}
