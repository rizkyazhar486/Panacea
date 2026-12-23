/**
 * Centralized frontend form sanitization and validation utilities.
 * Enforces strict input hygiene (no letters in numeric/OTP/phone fields,
 * strict email domain format, valid STR credential pattern, and clean inline errors).
 */

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/

export function sanitizeEmail(raw: string): string {
  return raw.replace(/\s+/g, '').slice(0, 254)
}

export function isValidEmail(raw: string): boolean {
  const clean = raw.trim()
  if (clean.length < 5 || clean.length > 254) return false
  if (clean.includes('..')) return false
  const parts = clean.split('@')
  if (parts.length !== 2) return false
  const tld = parts[1].split('.').pop() ?? ''
  if (tld.length < 2) return false
  return EMAIL_RE.test(clean)
}

export function getEmailError(raw: string): string | null {
  const clean = raw.trim()
  if (!clean) return 'Alamat email wajib diisi.'
  if (!isValidEmail(clean)) return 'Format email tidak valid (contoh: nama@domain.com).'
  return null
}

/** Strips all non-digit characters so letters/symbols can never enter numeric fields. */
export function sanitizeDigits(raw: string, maxLength?: number): string {
  const digits = raw.replace(/\D/g, '')
  return typeof maxLength === 'number' ? digits.slice(0, maxLength) : digits
}

/** Sanitizes phone input: optional leading '+' followed strictly by digits (max 15 digits). */
export function sanitizePhone(raw: string): string {
  const trimmed = raw.trimStart()
  const hasPlus = trimmed.startsWith('+')
  const digits = trimmed.replace(/\D/g, '').slice(0, 15)
  return hasPlus ? `+${digits}` : digits
}

export function isValidPhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15
}

export function getPhoneError(raw: string, required = false): string | null {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return required ? 'Nomor telepon wajib diisi.' : null
  if (digits.length < 8 || digits.length > 15) return 'Nomor telepon harus terdiri dari 8–15 angka.'
  return null
}

export function sanitizeOtpCode(raw: string): string {
  return sanitizeDigits(raw, 6)
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(raw.trim())
}

/** Sanitizes full name while supporting medical titles like "dr. Siti Aminah, Sp.PD". */
export function sanitizeFullName(raw: string): string {
  return raw.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\s.,'-]/g, '').slice(0, 100)
}

export function isValidFullName(raw: string): boolean {
  const letters = raw.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '')
  return letters.length >= 2
}

export function getFullNameError(raw: string): string | null {
  if (!raw.trim()) return 'Nama lengkap wajib diisi.'
  if (!isValidFullName(raw)) return 'Nama lengkap minimal 2 huruf dan tidak boleh berupa angka.'
  return null
}

/** Sanitizes Indonesian medical STR numbers (digits, dots, hyphens, optional uppercase letters). */
export function sanitizeStrNumber(raw: string): string {
  return raw.replace(/[^0-9A-Za-z.\-/]/g, '').slice(0, 32)
}

export function isValidStrNumber(raw: string): boolean {
  const clean = raw.trim()
  const digitCount = clean.replace(/\D/g, '').length
  return clean.length >= 4 && digitCount >= 4
}

export function getStrError(raw: string): string | null {
  const clean = raw.trim()
  if (!clean) return 'Nomor STR wajib diisi untuk peran tenaga medis.'
  if (!isValidStrNumber(clean)) return 'Nomor STR minimal 4 angka (contoh: 31.1.1.100.1.23.123456).'
  return null
}

export function isValidGraduationYear(raw: string): boolean {
  if (!raw.trim()) return true
  if (!/^\d{4}$/.test(raw)) return false
  const year = Number(raw)
  const maxYear = new Date().getFullYear() + 1
  return year >= 1950 && year <= maxYear
}

export function isValidQrPayload(raw: string): boolean {
  return raw.trim().length >= 4
}
