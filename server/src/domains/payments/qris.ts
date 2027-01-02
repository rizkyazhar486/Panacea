// The owner's merchant QR (QRIS), shown exactly as the bank issued it.
//
// No payment gateway is called and the code is never edited, so the payer types
// the invoice total in their banking app. This module only checks that the
// configured text is a complete, undamaged rupiah merchant code: a mistyped
// character must stop billing, not send a customer's money to a broken code.

const KIND = '01', CURRENCY = '53', AMOUNT = '54', COUNTRY = '58', MERCHANT_NAME = '59', CHECKSUM = '63'
const ONE_TIME = '12'
const RUPIAH = '360'

export interface MerchantQr {
  method: 'qris'
  payload: string
  merchantName: string
}

/** CRC-16/CCITT-FALSE over the UTF-8 bytes, as EMV merchant codes use it. */
export function emvChecksum(text: string): string {
  let crc = 0xffff
  for (const byte of Buffer.from(text, 'utf8')) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Top-level fields of an EMV code (2-digit id, 2-digit length, value), or null if the structure is broken. */
function parseFields(text: string): Map<string, string> | null {
  const fields = new Map<string, string>()
  const chars = [...text]
  let at = 0
  while (at < chars.length) {
    const head = chars.slice(at, at + 4).join('')
    if (!/^\d{4}$/.test(head)) return null
    const end = at + 4 + Number(head.slice(2))
    if (end > chars.length || fields.has(head.slice(0, 2))) return null
    fields.set(head.slice(0, 2), chars.slice(at + 4, end).join(''))
    at = end
  }
  return fields
}

export function readMerchantQr(configured: string): MerchantQr | null {
  const payload = configured.trim()
  const fields = parseFields(payload)
  if (!fields || !payload.startsWith('000201')) return null
  const checksum = fields.get(CHECKSUM)
  if (!checksum || !payload.endsWith(checksum) || emvChecksum(payload.slice(0, -4)) !== checksum.toUpperCase()) return null
  // A one-time code belongs to a single past bill; only the merchant's reusable code can serve every invoice.
  if (fields.get(KIND) === ONE_TIME || fields.has(AMOUNT)) return null
  const merchantName = fields.get(MERCHANT_NAME)?.trim()
  if (fields.get(COUNTRY) !== 'ID' || fields.get(CURRENCY) !== RUPIAH || !merchantName) return null
  return { method: 'qris', payload, merchantName }
}
