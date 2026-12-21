// JSON kanonik + SHA-256 untuk integritas sinkron offline.
// HARUS identik dengan server/src/modules/offlineSync/domain/sinkronOffline.ts (jsonKanonik);
// uji scripts/uji/offline-care-protocol.mts membandingkan keduanya pada fixture yang sama.

export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
}

export interface Sha256 { (text: string): Promise<string> }

/** SHA-256 hex memakai WebCrypto (tersedia di peramban modern dan Node ≥ 20). */
export const webCryptoSha256: Sha256 = async (text) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
