// Apakah ada lapisan mengambang yang menimpa bilah atas?
//
// Spanduk kutipan harian dipasang `fixed top-4 z-[60]`, sementara bilah atas
// hanya z-10 dan tingginya 66px di layar 390px. Hasilnya: SELURUH baris
// navigasi -- menu, kembali, judul halaman, pencarian, notifikasi, profil dan
// keluar -- tertutup pengingat harian, dan karena spanduknya menerima
// penunjuk, tombol di bawahnya juga tidak bisa ditekan sampai spanduk ditutup.
//
// Tidak ada uji unit yang bisa menangkap ini: markupnya benar, komponennya
// benar, dan keduanya lolos tsc. Yang salah hanya letaknya di layar, dan itu
// hanya terlihat kalau benar-benar dilihat.
import { chromium } from '@playwright/test'

// Spanduk harian kini hanya dipasang di Beranda, jadi tumpang-tindihnya diuji
// di sana; hierarki judul (langkah 4) tetap diuji di halaman Latihan.
const url = process.env.BILAH_QA_URL || 'http://127.0.0.1:4173/#/'
const urlLatihan = process.env.BILAH_QA_URL_LATIHAN || 'http://127.0.0.1:4173/#/latihan?t=pelatih'

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
  isMobile: true, hasTouch: true, reducedMotion: 'reduce',
})
await context.addInitScript(() => {
  const account = {
    email: 'bilah-qa@localhost.test', name: 'Top bar QA', role: 'pasien',
    isSubscriber: false, loggedAt: new Date().toISOString(), sex: 'L', dob: '1990-01-01',
  }
  localStorage.setItem('panacea.simpleStart.v1', '0')
  localStorage.setItem('panaceamed.session.v1', JSON.stringify({ account, loginAt: Date.now() }))
  localStorage.setItem('panacea_onboarded_v1', '1')
  localStorage.setItem('panacea_assessment_prompt_v1', '1')
})

const page = await context.newPage()
page.setDefaultTimeout(45_000)
const galat = []
page.on('pageerror', (e) => galat.push(e.message))

let gagal = null
try {
  // Jangan menunggu networkidle di sini. DailyQuoteBanner memang sengaja
  // auto-hide setelah waktu baca (minimum 9 detik), sementara halaman ini
  // memuat modul lazy/3D yang dapat membuat networkidle datang setelah banner
  // sudah menghilang. Itu membuat gerbang gagal bukan karena overlap, tetapi
  // karena observasinya dimulai terlalu terlambat. Tangkap kedua elemen segera
  // setelah DOM siap, lalu uji stacking saat banner benar-benar masih tampil.
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('header.kaca', { state: 'visible' })
  // Layar boot #pmd-splash (fixed, z 9999) menutupi SELURUH aplikasi sampai >= 500 ms setelah aplikasi melukis, lalu
  // memudar dan dilepas (src/main.tsx). Yang dijaga di sini adalah aplikasi yang sudah siap, jadi tunggu splash terlepas;
  // dulu jeda 500 ms DailyQuoteBanner kebetulan menutupi masa ini. Aplikasi yang gagal boot tidak pernah melepas splash,
  // jadi gerbang tetap gagal di baris ini.
  await page.waitForSelector('#pmd-splash', { state: 'detached', timeout: 15_000 })
  await page.waitForSelector('[data-daily-reminder]', { state: 'visible', timeout: 8_000 })

  // 1. Spanduk harian harus benar-benar TAMPIL -- kalau tidak, pemeriksaan ini
  //    lulus tanpa menguji apa pun, persis cara gerbang kehilangan artinya.
  //    Dikenali lewat penanda stabil, bukan teks labelnya: label "Today's
  //    reminder" dihapus demi keringkasan dan gerbang ini ikut buta karenanya.
  const adaSpanduk = await page.evaluate(() => [...document.querySelectorAll('[data-daily-reminder]')]
    .some((d) => d.getBoundingClientRect().height > 0 && (d.textContent || '').trim().length > 0))
  if (!adaSpanduk) throw new Error('spanduk harian tidak tampil, jadi tumpang-tindihnya tidak teruji sama sekali')

  const quoteLayout = await page.evaluate(() => {
    const banner = document.querySelector('[data-daily-reminder]').getBoundingClientRect()
    const close = document.querySelector('[data-daily-reminder] button[aria-label="Dismiss"]').getBoundingClientRect()
    const overlapsHeading = [...document.querySelectorAll('main h1')].some((node) => {
      const heading = node.getBoundingClientRect()
      return Math.min(banner.right, heading.right) > Math.max(banner.left, heading.left)
        && Math.min(banner.bottom, heading.bottom) > Math.max(banner.top, heading.top)
    })
    return { overlapsHeading, dismissTarget: close.width >= 44 && close.height >= 44 }
  })
  if (quoteLayout.overlapsHeading) throw new Error('daily quote covers the Home heading')
  if (!quoteLayout.dismissTarget) throw new Error('daily quote dismiss target is smaller than 44px')

  // 2. Tidak boleh ada apa pun yang MENUTUPI bilah atas.
  //
  // Diuji dengan menembak titik, bukan dengan membandingkan persegi panjang.
  // Versi pertama membandingkan perpotongan kotak dan langsung menuduh lapisan
  // latar dekoratif `fixed inset-0 z-0` -- yang memang memotong bilah, tetapi
  // berada DI BAWAHNYA. Menebak urutan tumpukan dari z-index tidak dapat
  // diandalkan begitu ada konteks penumpukan baru; menanyakan "apa yang
  // teratas di titik ini" menjawab pertanyaan yang sebenarnya.
  //
  // Batas yang diakui: lapisan yang menutupi secara VISUAL tetapi memakai
  // pointer-events:none tidak akan terlihat oleh elementFromPoint. Yang
  // dijaga di sini adalah tertutupnya navigasi, dan itu selalu melibatkan
  // lapisan yang menerima penunjuk.
  const titikTertutup = await page.evaluate(() => {
    const bilah = document.querySelector('header.kaca')
    const b = bilah.getBoundingClientRect()
    const keluar = []
    for (let fx = 0.05; fx <= 0.95; fx += 0.1) {
      for (let fy = 0.25; fy <= 0.75; fy += 0.25) {
        const x = b.left + b.width * fx
        const y = b.top + b.height * fy
        const e = document.elementFromPoint(x, y)
        if (!e) continue
        if (e.closest('header.kaca')) continue
        keluar.push(`(${Math.round(x)},${Math.round(y)}) tertutup ${e.tagName}.${String(e.className).slice(0, 50)}`)
      }
    }
    return keluar
  })
  if (titikTertutup.length) {
    throw new Error(`bilah atas tertutup lapisan lain di ${titikTertutup.length} titik: ${titikTertutup.slice(0, 3).join(' | ')}`)
  }

  // 3. Tombol bilah atas harus benar-benar bisa ditekan, bukan sekadar terlihat.
  //    Terlihat tetapi tertutup lapisan transparan adalah kegagalan yang sama.
  const nama = ['Search', 'Notifications', 'Open menu']
  const tertutup = []
  for (const n of nama) {
    const tombol = page.getByRole('button', { name: new RegExp(n, 'i') }).first()
    if (!(await tombol.count())) continue
    const kotak = await tombol.boundingBox()
    if (!kotak) { tertutup.push(`${n}: tidak punya kotak`); continue }
    const atas = await page.evaluate(([x, y]) => {
      const e = document.elementFromPoint(x, y)
      return e && e.closest('header.kaca') ? 'bilah' : `${e?.tagName}.${String(e?.className).slice(0, 40)}`
    }, [kotak.x + kotak.width / 2, kotak.y + kotak.height / 2])
    if (atas !== 'bilah') tertutup.push(`${n}: yang teratas di titik itu adalah ${atas}`)
  }
  if (tertutup.length) throw new Error(`tombol bilah atas tertutup: ${tertutup.join(' | ')}`)

  // 4. Konteks lokasi harus terbaca utuh pada 390px. Category page tetap
  // hadir sebagai level pertama; ponsel boleh memakai short label yang sama
  // maknanya, tanpa membuat taxonomy baru atau membuang level konteks.
  await page.goto(urlLatihan, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('header.kaca h1[data-navigation-hierarchy="v1"]', { state: 'visible' })
  const hierarki = page.locator('header.kaca h1[data-navigation-hierarchy="v1"]').first()
  await hierarki.waitFor({ state: 'visible' })
  const infoHierarki = await hierarki.evaluate((node) => ({
    text: (node.innerText || '').replace(/\s+/g, ' ').trim(),
    scrollWidth: node.scrollWidth,
    clientWidth: node.clientWidth,
  }))
  if (!/^For You\s*›\s*Move\s*›\s*Training$/i.test(infoHierarki.text)) {
    throw new Error(`hierarki mobile salah: "${infoHierarki.text}"`)
  }
  if (infoHierarki.scrollWidth > infoHierarki.clientWidth + 1) {
    throw new Error(
      `hierarki mobile terpotong: ${infoHierarki.scrollWidth}px > ${infoHierarki.clientWidth}px`,
    )
  }

  const lebar = await page.evaluate(() => document.documentElement.scrollWidth)
  if (lebar > 390) throw new Error(`Halaman meluber mendatar: ${lebar}px`)
  if (galat.length) throw new Error(`Galat halaman: ${galat.join(' | ')}`)

  console.log(
    `Bilah atas lulus: spanduk harian tampil dan TIDAK menimpa bilah, ${nama.length} tombol navigasi ` +
    'benar-benar teratas di titiknya, hierarki For You › Move › Training terbaca utuh, lebar halaman 390px, nol galat halaman.',
  )
} catch (e) {
  gagal = e
} finally {
  await browser.close()
}
if (gagal) {
  console.error(`Bilah atas GAGAL: ${gagal.message}`)
  process.exit(1)
}
