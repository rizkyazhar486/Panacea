/**
 * Galat API yang membawa status HTTP dan ID korelasi server. Pesannya sama dengan
 * sebelumnya (kode galat server atau `HTTP <status>`), jadi pemanggil lama tetap
 * berfungsi; ID permintaan memungkinkan laporan pengguna dicocokkan dengan log server.
 */
export class GalatApi extends Error {
  readonly status: number
  readonly requestId: string | null

  constructor(message: string, status: number, requestId: string | null) {
    super(message)
    this.name = 'GalatApi'
    this.status = status
    this.requestId = requestId
  }
}
/** Sesi di peramban ini berganti sebelum atau saat permintaan berjalan. Server belum memutuskan apa pun tentang isinya. */
export class SesiBerubah extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SesiBerubah'
  }
}
const POLA_ID_PERMINTAAN = /^[A-Za-z0-9._-]{8,64}$/
export function galatDariRespons(status: number, body: unknown, idHeader: string | null): GalatApi {
  const b = (body && typeof body === 'object' ? body : {}) as { error?: unknown; requestId?: unknown }
  const pesan = typeof b.error === 'string' && b.error ? b.error : `HTTP ${status}`
  const kandidat = idHeader ?? (typeof b.requestId === 'string' ? b.requestId : null)
  return new GalatApi(pesan, status, kandidat && POLA_ID_PERMINTAAN.test(kandidat) ? kandidat : null)
}

const STATUS_SEMENTARA: readonly number[] = [401, 408, 425, 429]
/** fetch() melempar TypeError bila jaringan gagal. */
export const galatJaringan = (e: unknown) => e instanceof TypeError
export const galatServer = (e: unknown) => e instanceof GalatApi && e.status >= 500
/**
 * Server belum memutuskan apa pun tentang ISI permintaan: jaringan putus, sesi habis atau berganti, server sibuk atau mati.
 * SyntaxError = balasan 200 berupa HTML, mis. portal WiFi. Antrean mempertahankan tulisannya untuk galat ini, dan hanya
 * membuangnya pada penolakan yang tidak akan berubah bila dikirim ulang.
 */
export const galatSementara = (e: unknown) =>
  galatJaringan(e) || galatServer(e) || e instanceof SesiBerubah || e instanceof SyntaxError
  || (e instanceof GalatApi && STATUS_SEMENTARA.includes(e.status))
