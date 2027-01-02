// Layar Sederhana: SEMUA tindakan di sini memakai rute yang sudah ada. Tidak ada
// kemampuan baru, tidak ada angka klinis, tidak ada status buatan.
// Aturan keras (diuji): ≤ 4 tombol per layar, label ≤ 3 kata, petunjuk ≤ 8 kata, tanpa istilah teknis.
export type SimpleIcon = 'alert' | 'pill' | 'heart' | 'family' | 'place' | 'list' | 'chart' | 'wind' | 'moon' | 'bowl' | 'wallet'

export interface SimpleAction {
  id: string
  to: string
  icon: SimpleIcon
  /** Kalimat Inggris sumber; diterjemahkan lewat tr() saat dirender. */
  label: string
  hint: string
  /** Latar solid; putih di atasnya ≥ 4,5:1 (diuji). */
  background: string
}

const RED = '#b91c1c', GREEN = '#15803d', BLUE = '#1d4ed8', PURPLE = '#7e22ce'

/** Beranda: pertolongan selalu paling atas. */
export const SIMPLE_ACTIONS: readonly SimpleAction[] = [
  { id: 'help', to: '/emergency', icon: 'alert', label: 'I need help', hint: 'Call for help, show my emergency card', background: RED },
  { id: 'medicine', to: '/med-reminders', icon: 'pill', label: 'My medicines', hint: 'See what to take and when', background: GREEN },
  { id: 'body', to: '/tubuh', icon: 'heart', label: 'My body', hint: 'Touch the part you want to know about', background: PURPLE },
  { id: 'family', to: '/family-health', icon: 'family', label: 'My family', hint: 'Look after parents and children', background: BLUE },
]

export const CARE_ACTIONS: readonly SimpleAction[] = [
  { id: 'place', to: '/hospitals', icon: 'place', label: 'Find a clinic', hint: 'Hospitals, clinics and pharmacies near me', background: BLUE },
  { id: 'visit', to: '/catatan?t=kunjungan', icon: 'list', label: 'See a doctor', hint: 'What to bring and what to ask', background: GREEN },
  { id: 'numbers', to: '/health-data', icon: 'chart', label: 'My records', hint: 'Blood pressure, blood sugar, weight', background: PURPLE },
  { id: 'card', to: '/emergency', icon: 'alert', label: 'Emergency card', hint: 'Allergies, blood type, who to call', background: RED },
]

export const CALM_ACTIONS: readonly SimpleAction[] = [
  { id: 'breathe', to: '/tubuh?t=napas', icon: 'wind', label: 'Calm down', hint: 'Breathe slowly, follow the guide', background: BLUE },
  { id: 'sleep', to: '/tubuh?t=tidur', icon: 'moon', label: 'My sleep', hint: 'How long and how well I sleep', background: PURPLE },
  { id: 'food', to: '/gizi?t=makan', icon: 'bowl', label: 'My food', hint: 'Write down what I eat', background: GREEN },
  { id: 'money', to: '/keuangan', icon: 'wallet', label: 'My money', hint: 'Spending and emergency savings', background: '#9a3412' },
]

/** Kebiasaan gratis menurut jam. Ajakan umum: tidak pernah menyimpulkan keadaan kesehatan seseorang. */
export function stepForHour(hour: number): string {
  if (hour >= 5 && hour < 11) return 'Get some morning sun for 10 minutes.'
  if (hour >= 11 && hour < 16) return 'Take a short, easy walk after lunch.'
  if (hour >= 16 && hour < 20) return 'Drink water and stretch for a few minutes.'
  return 'Put the phone away early and sleep on time.'
}

/** Jalan keluar ke aplikasi penuh; tetap bisa dicapai dari layar ini. */
export const SEE_EVERYTHING_ROUTE = '/cari'
export const SIMPLE_ROUTE = '/simple'
