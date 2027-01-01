// Entri terpisah Klinik Lapangan (Project Nusantara). Tidak memuat shell, CSS iterasi, atau rute aplikasi utama,
// supaya bundel kecil dan bisa dibuka tanpa internet di ponsel murah. Service worker-nya hanya mengatur /nusantara/.
import './pasangPenjagaRs'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { resolveApiOrigin } from '../domains/identity/apiOrigin'
import { NusantaraApp } from '../domains/offline-care/ui/NusantaraApp'

const apiBase = resolveApiOrigin(import.meta.env.VITE_API_URL as string | undefined, window.location.hostname)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Lingkup ./ = /nusantara/. Lingkup lebih panjang menang, jadi sw.js utama (yang sengaja tidak mencegat fetch)
    // tetap mengatur sisa aplikasi tanpa berubah.
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {})
  })
}

createRoot(document.getElementById('nusantara-root')!).render(
  <StrictMode>
    <NusantaraApp apiBase={apiBase} />
  </StrictMode>,
)
