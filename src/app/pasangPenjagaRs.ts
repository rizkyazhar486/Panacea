// Harus menjadi impor PERTAMA tiap entri aplikasi: modul lain membaca penyimpanan saat dimuat.
import { modeRumahSakit, padaModeRumahSakit } from '../lib/governance/transkripKlinisBrowser'
import { pasangPenjagaPenyimpananRs } from '../lib/governance/penjagaPenyimpananRs'
import { pasangKebijakanKeluarRs } from './pasangKebijakanKeluarRs'

if (modeRumahSakit()) pasangPenjagaPenyimpananRs()
padaModeRumahSakit(() => pasangKebijakanKeluarRs())
