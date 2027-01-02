// Dipasang lewat NODE_OPTIONS SEBELUM server menyala: setiap fetch ke luar dicatat (host + isi sintetis) dan dijawab
// tiruan. Tidak ada satu byte pun yang benar-benar keluar, jadi uji ini aman dijalankan pada kode yang masih bocor.
import { appendFileSync } from 'node:fs'

globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.href ?? input.url)
  appendFileSync(process.env.CATATAN_FETCH, `${JSON.stringify({ host: url.host, body: String(init?.body ?? '') })}\n`)
  const balasan = url.host === 'openrouter.ai'
    ? { choices: [{ message: { content: 'BALASAN-TIRUAN-LUAR' } }] }
    : { content: [{ type: 'text', text: 'BALASAN-TIRUAN-LUAR' }] }
  return new Response(JSON.stringify(balasan), { status: 200, headers: { 'content-type': 'application/json' } })
}
