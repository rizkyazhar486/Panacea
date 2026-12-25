// Harus menjadi impor PERTAMA tiap entri aplikasi: modul lain membaca penyimpanan saat dimuat.
import { modeRumahSakit } from '../lib/governance/transkripKlinisBrowser'
import { pasangPenjagaPenyimpananRs } from '../lib/governance/penjagaPenyimpananRs'

if (modeRumahSakit()) pasangPenjagaPenyimpananRs()
