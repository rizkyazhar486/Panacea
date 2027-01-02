import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { foodPhotoOutcome } from '../../src/domains/personal-health/engine/foodEntryInputs.ts'

// Jurnal makan adalah catatan klinis. Dahulu dua jalur FoodPhotoAI memanggil mesin gizi dengan tiga
// kunci hidangan tetap dan menulis hasilnya ke jurnal sebagai makanan "dikenali" padahal tidak ada
// pengenalan gambar sama sekali: jalur luring, dan jalur cadangan ketika pengenalan gagal. Gram pun
// dipatok 150, dan satu-satunya masukan dari fotonya adalah nama berkasnya. Kontrol di bawah ini
// menjaga keempat keluarannya: luring, tidak tersedia, keluaran tidak sah, dan hasil yang sah.

const SAH = JSON.stringify([{ name: 'Nasi merah', grams: 150, kcal: 170, carbs: 36, protein: 4, fat: 1 }])

test('offline_asks_for_manual_entry_and_journals_nothing', () => {
  const h = foodPhotoOutcome({ backendEnabled: false })
  assert.equal(h.kind, 'manual')
  assert.equal(h.reason, 'offline')
})

test('recognition_unavailable_asks_for_manual_entry_and_journals_nothing', () => {
  for (const masukan of [
    { backendEnabled: true, gagal: true },
    { backendEnabled: true, modelText: null },
    { backendEnabled: true },
  ]) {
    const h = foodPhotoOutcome(masukan)
    assert.equal(h.kind, 'manual', JSON.stringify(masukan))
    assert.equal(h.reason, 'unavailable', JSON.stringify(masukan))
  }
})

test('invalid_model_output_asks_for_manual_entry_and_journals_nothing', () => {
  for (const teks of [
    'maaf, saya tidak yakin',                                   // bukan JSON sama sekali
    '[',                                                         // kurung tidak tertutup
    '[{"name":"Nasi"}]',                                         // porsi dan gizi hilang
    '[{"name":"","grams":150,"kcal":170,"carbs":36,"protein":4,"fat":1}]', // nama kosong
    '[{"name":"Nasi","grams":0,"kcal":170,"carbs":36,"protein":4,"fat":1}]', // porsi nol
    '[]',                                                        // tidak ada butir
    '[{"name":"Nasi","grams":"","kcal":"","carbs":"","protein":"","fat":""}]', // kosong, bukan nol
  ]) {
    const h = foodPhotoOutcome({ backendEnabled: true, modelText: teks })
    assert.equal(h.kind, 'manual', teks)
    assert.equal(h.reason, 'invalid', teks)
  }
})

test('valid_recognition_still_reaches_the_journal_unchanged', () => {
  const h = foodPhotoOutcome({ backendEnabled: true, modelText: `ini hasilnya: ${SAH} selesai` })
  assert.equal(h.kind, 'journal')
  assert.deepEqual(h.items, [{ name: 'Nasi merah', grams: 150, kcal: 170, carbs: 36, protein: 4, fat: 1 }])
  assert.equal(h.skipped, 0)
})

test('partly_valid_output_journals_only_the_valid_items_and_counts_the_rest', () => {
  const h = foodPhotoOutcome({ backendEnabled: true, modelText: '[{"name":"Nasi merah","grams":150,"kcal":170,"carbs":36,"protein":4,"fat":1},{"name":"Tahu"}]' })
  assert.equal(h.kind, 'journal')
  assert.equal(h.items.length, 1)
  assert.equal(h.skipped, 1)
})

test('no_sample_dish_ever_reaches_the_journal_from_a_failure_path', () => {
  // Pagar regresi atas sumbernya: ketiga kunci contoh itu tidak boleh muncul lagi di layar gizi.
  const src = readFileSync(new URL('../../src/pages/bodyhub/Nutrition.tsx', import.meta.url), 'utf8')
  for (const kunci of ['TEMPE_BAKAR_100G', 'SAYUR_BENING_BAYAM_JAGUNG_200G', 'CHICKEN_BREAST_GRILLED_200G']) {
    assert.ok(!src.includes(kunci), `${kunci} masih dipakai di Nutrition.tsx`)
  }
  assert.ok(!src.includes('gpsPaceCalorieAndFoodAiEngine'), 'mesin hidangan contoh masih diimpor di layar gizi')
  assert.ok(!/fallback recognized|Engine parsed meal/.test(src), 'pesan yang mengaku mengenali hidangan contoh masih ada')
  // Satu-satunya pemanggilan onDetect ada di cabang journal; tidak ada jalur gagal yang menulis ke jurnal.
  assert.equal(src.split('onDetect(').length - 1, 1, 'onDetect dipanggil di lebih dari satu tempat')
  const journal = src.slice(src.indexOf("if (h.kind === 'journal')"), src.indexOf('setMsg(PESAN_FOTO'))
  assert.ok(journal.includes('onDetect(h.items)'), 'satu-satunya panggilan itu harus ada di cabang journal')
})
