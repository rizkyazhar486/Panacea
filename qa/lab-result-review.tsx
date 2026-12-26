import React from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { StoreProvider } from '../src/lib/store'
import { LabResultReview } from '../src/pages/clinical/LabResultReview'
import { MonitoringPanel } from '../src/domains/clinical-monitoring'
import { ReferralPanel } from '../src/domains/referrals'
import '../src/index.css'

// Halaman uji: sesi dan token dibaca dari localStorage (diisi oleh qa/lab-result-review-check.mjs terhadap server nyata)
// ?panels=<id pasien> menampilkan panel pemantauan dan rujukan seperti di halaman Pasien.
const pasien = new URLSearchParams(location.search).get('panels')
const layar = pasien ? <main className="space-y-4 bg-white p-4 text-black"><MonitoringPanel patientId={pasien} clinician /><ReferralPanel patientId={pasien} side="clinician" /></main> : <LabResultReview />
if (import.meta.env.DEV) createRoot(document.getElementById('root')!).render(<React.StrictMode><MemoryRouter><StoreProvider>{layar}</StoreProvider></MemoryRouter></React.StrictMode>)
