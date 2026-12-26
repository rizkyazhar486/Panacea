// Memindahkan catatan yang melewati batas set panas ke arsip append-only TANPA pernah memegang nol salinan.
//
// Catatan baru dibuang dari set panas hanya setelah penulisan arsip diakui. Sebelum ini, penulisan ke MongoDB hanya
// dijadwalkan lalu catatannya langsung dibuang, dan pada berkas catatan lab dibuang sebelum ditulis: arsip yang gagal
// berarti jejak audit klinis hilang permanen. Bila arsip gagal, catatan tetap di set panas dan dicoba lagi pada
// penambahan berikutnya. Proses yang mati di antara "arsip diakui" dan "set panas disimpan" menghasilkan salinan ganda
// di arsip, bukan kehilangan.
export interface Pemindah { pindahkan(nama: string, lebih: readonly unknown[]): void }

export function buatPemindah(alat: {
  daftar: (nama: string) => unknown[] | undefined
  /** Selesai (atau mengembalikan janji yang selesai) hanya bila arsip benar-benar tertulis; selain itu melempar. */
  tulis: (nama: string, baris: { c: unknown; diarsipkan: string }[]) => void | Promise<unknown>
  /** Dipanggil setelah pemindahan yang selesai belakangan, supaya set panas yang sudah dipangkas ikut tersimpan. */
  simpan: () => void
  gagal: (nama: string, galat: unknown) => void
}): Pemindah {
  const berjalan = new Set<string>()
  const buang = (nama: string, lebih: readonly unknown[]) => {
    const l = alat.daftar(nama)
    if (!l) return
    const selesai = new Set(lebih)
    let j = 0
    for (const c of l) if (!selesai.has(c)) l[j++] = c
    l.length = j
  }
  return {
    pindahkan(nama, lebih) {
      if (!lebih.length || berjalan.has(nama)) return
      const salinan = [...lebih]
      const diarsipkan = new Date().toISOString()
      try {
        const janji = alat.tulis(nama, salinan.map((c) => ({ c, diarsipkan })))
        if (!janji) return buang(nama, salinan)
        berjalan.add(nama)
        janji.then(
          () => { berjalan.delete(nama); buang(nama, salinan); alat.simpan() },
          (e: unknown) => { berjalan.delete(nama); alat.gagal(nama, e) },
        )
      } catch (e) { alat.gagal(nama, e) }
    },
  }
}
