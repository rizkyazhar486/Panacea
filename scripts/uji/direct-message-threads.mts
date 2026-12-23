// Logika murni daftar percakapan Messages: dmRoom stabil & simetris, upsert menolak
// peer kosong tanpa efek samping, load/save gagal tertutup pada data atau storage rusak.
import assert from 'node:assert/strict'
import {
  dmRoom,
  findThread,
  loadThreads,
  removeThread,
  saveThreads,
  upsertThread,
  type DmThread,
} from '../../src/domains/messaging/engine/directMessageThreads.ts'

const gagal = (nama: string, fn: () => void) => {
  try { fn() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) }
}

class FakeStorage {
  private data = new Map<string, string>()
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null }
  setItem(key: string, value: string) { this.data.set(key, value) }
}

// 1. POSITIF — dmRoom simetris dan stabil lintas urutan/huruf besar-kecil
gagal('dmRoom-simetris-tanpa-peduli-urutan-dan-huruf', () => {
  assert.equal(dmRoom('Budi', 'Siti'), dmRoom('siti', 'BUDI'))
  assert.equal(dmRoom('Budi', 'Siti'), 'dm-budi--siti')
})

// 2. BATAS — peer yang berbeda, atau hanya beda karakter non-alfanumerik, tetap dibedakan/disamakan dengan benar
gagal('dmRoom-karakter-non-alfanumerik-dilucuti-konsisten', () => {
  assert.equal(dmRoom('Budi K.', 'Siti'), dmRoom('Budi-K', 'Siti'))
  assert.notEqual(dmRoom('Budi', 'Siti'), dmRoom('Budi', 'Siti2'))
})

// 3. POSITIF — upsertThread membuat thread baru dengan id dari generator yang disuntik
gagal('upsert-thread-baru-memakai-id-suntikan', () => {
  const result = upsertThread([], 'Budi', () => 'id-1')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.thread, { id: 'id-1', peer: 'Budi' })
  assert.equal(result.created, true)
  assert.deepEqual(result.threads, [{ id: 'id-1', peer: 'Budi' }])
})

// 4. POSITIF (berpasangan dengan #3) — peer yang sudah ada (beda huruf besar/kecil) tidak diduplikasi
gagal('upsert-thread-mencocokkan-peer-tanpa-peduli-huruf', () => {
  const existing: DmThread[] = [{ id: 'id-1', peer: 'Budi' }]
  const result = upsertThread(existing, 'BUDI', () => 'id-2')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.created, false)
  assert.equal(result.thread.id, 'id-1', 'thread lama dipakai ulang, bukan dibuat baru dengan id-2')
  assert.equal(result.threads, existing, 'daftar tidak diubah sama sekali saat tidak ada yang baru')
})

// 5. NEGATIF — peer kosong/hanya spasi ditolak eksplisit, tanpa efek samping
gagal('upsert-thread-menolak-peer-kosong-tanpa-efek-samping', () => {
  const before: readonly DmThread[] = [{ id: 'id-1', peer: 'Budi' }]
  for (const blank of ['', '   ', '\t']) {
    const result = upsertThread(before, blank, () => 'id-should-not-be-used')
    assert.equal(result.ok, false)
    if (result.ok) continue
    assert.equal(result.reason, 'blank_peer')
  }
  assert.deepEqual(before, [{ id: 'id-1', peer: 'Budi' }], 'daftar asli tidak boleh bermutasi')
})

// 6. POSITIF/NEGATIF berpasangan — removeThread menghapus id yang ada, mengabaikan id yang tidak ada
gagal('remove-thread-menghapus-tepat-satu-id-mengabaikan-yang-tak-dikenal', () => {
  const threads: DmThread[] = [{ id: 'a', peer: 'Budi' }, { id: 'b', peer: 'Siti' }]
  assert.deepEqual(removeThread(threads, 'a'), [{ id: 'b', peer: 'Siti' }])
  assert.deepEqual(removeThread(threads, 'tidak-ada'), threads, 'id tak dikenal tidak mengubah apa pun')
})

// 7. POSITIF — findThread mencocokkan tanpa peduli huruf besar/kecil atau spasi tepi
gagal('find-thread-mencocokkan-case-insensitive', () => {
  const threads: DmThread[] = [{ id: 'a', peer: 'Budi Santoso' }]
  assert.equal(findThread(threads, '  BUDI santoso  ')?.id, 'a')
  assert.equal(findThread(threads, 'Orang Lain'), undefined)
})

// 8. NEGATIF — storage kosong/JSON rusak tidak pernah ditebak menjadi data karangan
gagal('load-threads-gagal-tertutup-saat-storage-kosong-atau-rusak', () => {
  assert.deepEqual(loadThreads(null), [], 'tanpa storage -> daftar kosong, bukan error')
  const rusak = new FakeStorage()
  rusak.setItem('panacea_dm_threads_v1', '{ bukan json larik valid')
  assert.deepEqual(loadThreads(rusak), [], 'JSON rusak -> kosong, tidak melempar')
  const bukanLarik = new FakeStorage()
  bukanLarik.setItem('panacea_dm_threads_v1', JSON.stringify({ not: 'an array' }))
  assert.deepEqual(loadThreads(bukanLarik), [], 'nilai bukan larik -> kosong')
})

// 9. NEGATIF/BATAS — entri tanpa id/peer yang sah disaring, entri sah tetap lolos
gagal('load-threads-menyaring-entri-tak-sah-mempertahankan-yang-sah', () => {
  const storage = new FakeStorage()
  storage.setItem('panacea_dm_threads_v1', JSON.stringify([
    { id: 'a', peer: 'Budi' },
    { id: '', peer: 'Kosong Id' },
    { id: 'b', peer: '   ' },
    { peer: 'Tanpa Id' },
    { id: 'c' },
    null,
    'string-saja',
    { id: 'd', peer: 'Sah Juga' },
  ]))
  assert.deepEqual(loadThreads(storage), [
    { id: 'a', peer: 'Budi' },
    { id: 'd', peer: 'Sah Juga' },
  ])
})

// 10. POSITIF — round-trip save lalu load mengembalikan daftar yang sama persis
gagal('save-lalu-load-round-trip-identik', () => {
  const storage = new FakeStorage()
  const threads: DmThread[] = [{ id: 'a', peer: 'Budi' }, { id: 'b', peer: 'Siti' }]
  saveThreads(threads, storage)
  assert.deepEqual(loadThreads(storage), threads)
})

// 11. NEGATIF — storage yang melempar saat menulis (kuota penuh) tidak pernah melempar ke pemanggil
gagal('save-threads-tidak-melempar-saat-storage-penuh', () => {
  const meledak: import('../../src/domains/messaging/engine/directMessageThreads.ts').ThreadStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError') },
  }
  assert.doesNotThrow(() => saveThreads([{ id: 'a', peer: 'Budi' }], meledak))
})

console.log('direct-message-threads: 11/11 unit assertions PASS.')
