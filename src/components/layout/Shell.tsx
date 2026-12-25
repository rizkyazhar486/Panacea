import { bolehKeluar } from '../clinical/konfirmasiKeluar'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { isSignedOutPatientLinkPath } from '../../lib/clinical/visualConsultRoute'
import { useGestur } from '../../lib/useGestur'
import { pasangKilau } from '../../lib/kilau'
import { buatAlurKembali } from '../../lib/alurHalaman'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LogoMark } from '../Logo'
import { kirimRingkasan } from '../../lib/ringkasan'
import {
  IconDashboard,
  IconChat,
  IconEMR,
  IconPlan,
  IconSettings,
  IconStore,
  IconWallet,
  IconShield,
  IconToken,
  IconBook,
  IconArchitecture,
  IconFood,
  IconStethoscope,
  IconChartUp,
  IconLogout,
  IconHeart,
  IconTimer,
  IconPill,
  IconHospital,
  IconMoon,
  IconSun,
  IconRun,
  IconUsers,
  IconFlame,
  IconSparkle,
  IconHome,
  IconActivity,
  IconUser,
  IconLeaf,
  IconSearch,
  IconBell,
  IconPhone,
  IconCheck,
} from '../icons'
import { useStore } from '../../lib/store'
import { getTheme, toggleTheme, type Theme } from '../../lib/theme'
import { ageFromDob } from '../../lib/anthro'
import { patientAvatarPalette } from './patientAvatarPalette'
import { Badge, SearchableSelect } from '../ui'
const Landing = lazy(() => import('../../pages/Landing').then((m) => ({ default: m.Landing })))
const Login = lazy(() => import('../../pages/Login').then((m) => ({ default: m.Login })))
const MenuPeran = lazy(() => import('../MenuPeran').then((m) => ({ default: m.MenuPeran })))
const PencarianGlobal = lazy(() => import('../PencarianGlobal').then((m) => ({ default: m.PencarianGlobal })))
const FabNavigasi = lazy(() => import('../FabNavigasi').then((m) => ({ default: m.FabNavigasi })))
const ContactService = lazy(() => import('../ContactService').then((m) => ({ default: m.ContactService })))
const NotificationBell = lazy(() => import('../NotificationBell').then((m) => ({ default: m.NotificationBell })))
const EdenPanel = lazy(() => import('../EdenPanel').then((m) => ({ default: m.EdenPanel })))
const InstallBanner = lazy(() => import('../InstallApp').then((m) => ({ default: m.InstallBanner })))
const PeringatanPenyimpanan = lazy(() => import('../PeringatanPenyimpanan').then((m) => ({ default: m.PeringatanPenyimpanan })))
const DailyQuoteBanner = lazy(() => import('../DailyQuoteBanner').then((m) => ({ default: m.DailyQuoteBanner })))
const OnboardingTour = lazy(() => import('../OnboardingTour').then((m) => ({ default: m.OnboardingTour })))
const AssessmentPrompt = lazy(() => import('../OnboardingTour').then((m) => ({ default: m.AssessmentPrompt })))
import { api, backendEnabled } from '../../lib/api'
import { trackVisit, rankByUsage } from '../../lib/usage'
import { promptInstall } from '../../lib/pwa'
import type { Role } from '../../lib/types'
import { NAV_UNTUK_PENGATURAN } from '../../data/navPengaturan'
import { ambilTersembunyi, saring, langgananFitur } from '../../lib/fiturTersembunyi'
import { autoIsiDariPerangkat } from '../../lib/autoIsi'
import { useCommandBar } from '../useCommandBar'
import { SUPER_PAGES, activeSuperPageForLocation, isSpatialSurface, navigationHierarchyForRoute, type SuperPageId } from '../../lib/superPages'
import { edenAvailableOn } from '../../domains/one-os/engine/edenAvailability'
import { judulRute } from '../../lib/judulRute'
import '../../styles/command-bar.css'
import '../../styles/superpage-convergence.css'

const QrHealthPassModal = lazy(() =>
  import('../QrHealthPassModal').then((m) => ({ default: m.QrHealthPassModal })),
)

// Public entry: marketing landing first, then the login screen on demand.
function PublicEntry() {
  const [showLogin, setShowLogin] = useState(false)
  return (
    <Suspense fallback={null}>
      {showLogin ? <Login onBack={() => setShowLogin(false)} /> : <Landing onMasuk={() => setShowLogin(true)} />}
    </Suspense>
  )
}

type Nav = { to: string; label: string; icon: typeof IconDashboard; roles: Role[]; end?: boolean; group?: string }

// Path-boundary match: '/nutrition' should match '/nutrition' and
// '/nutrition/x', but never '/nutrition-toolkit' — a plain startsWith
// silently matched these route-prefix collisions.
function navMatches(n: Nav, pathname: string): boolean {
  if (n.end) return pathname === n.to
  return pathname === n.to || pathname.startsWith(n.to + '/')
}

const ALL: Role[] = ['pasien', 'dokter', 'kontributor', 'verifikator', 'perawat', 'lab', 'admin', 'owner']


/**
 * MENU HARIAN — hanya yang dibuka berulang kali.
 *
 * Sebelumnya menu ini memuat 69 tujuan dalam 9 grup. Menu sepanjang itu tidak
 * dipindai, ia diabaikan: begitu daftarnya melewati satu layar, orang berhenti
 * membaca dan kembali memakai dua-tiga jalan yang sudah dihafalnya, sehingga 60
 * tujuan lain praktis tidak pernah ditemukan.
 *
 * Yang dikeluarkan dari sini TIDAK dihapus. Seluruh 69 tujuan tetap ada di
 * KATALOG di bawah, yang menyuplai pencarian global dan layar Atur Fitur --
 * jadi semuanya masih bisa dicari dan dijangkau, hanya tidak lagi berebut
 * tempat di menu.
 */
const nav: Nav[] = [
  // Beranda
  { to: '/', label: 'Home', icon: IconHome, roles: ['pasien', 'dokter', 'owner'], end: true, group: 'Home' },
  { to: '/doctor-review/lab-results', label: 'Lab desk', icon: IconShield, roles: ['perawat', 'lab'], group: 'Home' },
  { to: '/semua-fitur', label: 'All Features', icon: IconSearch, roles: ALL, group: 'Home' },
  { to: '/tutorial', label: 'How to Use', icon: IconBook, roles: ALL, group: 'Home' },
  { to: '/profile', label: 'Profile', icon: IconUser, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  // Gerak lebih dahulu, lalu badan.
  { to: '/latihan', label: 'Training', icon: IconRun, roles: ['pasien', 'dokter', 'owner'], group: 'Move' },
  { to: '/workout', label: 'Workouts', icon: IconRun, roles: ['pasien', 'dokter', 'owner'], group: 'Move' },
  { to: '/recovery', label: 'Sleep & Recovery', icon: IconMoon, roles: ['pasien', 'dokter'], group: 'Move' },
  { to: '/tubuh', label: 'Your Numbers', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/nutrition', label: 'Nutrition', icon: IconFood, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/body-explorer', label: 'Body Explorer', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/body-exposure', label: 'Body Exposure 3D Atlas', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/scan', label: 'Scan & Digital Twin', icon: IconSparkle, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/sync', label: 'Device Sync & Export', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/radiology', label: 'Radiology Viewer', icon: IconSearch, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/electrophysiology', label: 'Arrhythmia Lab', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/genome-lab', label: 'Genome Lab', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/knowledge-bridge', label: 'Knowledge Bridge', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/frontier-health', label: 'Frontier Health OS', icon: IconSparkle, roles: ['dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/health-data', label: 'Health Data', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/emergency', label: 'Emergency Card', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Services' },
  // Pengetahuan — dahulu "Klinis". Isinya sama, perkenalannya berbeda.
  { to: '/med-study', label: 'Medical Library', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/med-study?bagian=usmle', label: 'Study Curriculum', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/evidence', label: 'Ask a Health Question', icon: IconSearch, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/osce-ukmppd', label: 'Exam Practice', icon: IconBook, roles: ['dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/clinical-calculators', label: 'Health Calculators', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/drug-info', label: 'Drugs & Herbal', icon: IconPill, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/emr', label: 'Medical Records', icon: IconEMR, roles: ['dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/clinical-hub', label: 'More Tools', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Learn & Look Up' },
  // Sosial
  { to: '/feed', label: "Friends' Feed", icon: IconUsers, roles: ['pasien', 'dokter', 'owner'], group: 'Content' },
  { to: '/community', label: 'Community', icon: IconUsers, roles: ['pasien', 'dokter', 'owner'], group: 'Content' },
  { to: '/messages', label: 'Messages', icon: IconChat, roles: ['pasien', 'dokter', 'owner'], group: 'Content' },
  { to: '/scripture', label: 'Faith', icon: IconBook, roles: ALL, group: 'Content' },
  // Pengelolaan (peran tertentu saja)
  { to: '/admin', label: 'Admin', icon: IconShield, roles: ['admin'], group: 'Manage' },
  { to: '/owner', label: 'Owner', icon: IconShield, roles: ['owner'], group: 'Manage' },
  { to: '/owner-analytics', label: 'Owner Analytics', icon: IconShield, roles: ['owner'], group: 'Manage' },
  { to: '/editor', label: 'Write Content', icon: IconBook, roles: ['kontributor'], group: 'Manage' },
  { to: '/verification', label: 'Verification', icon: IconShield, roles: ['verifikator'], group: 'Manage' },
  // Akun
  { to: '/atur-fitur', label: 'Manage Features', icon: IconSettings, roles: ALL, group: 'Account' },
  { to: '/settings', label: 'Settings', icon: IconSettings, roles: ALL, group: 'Account' },
]

/**
 * KATALOG LENGKAP — sumber tunggal untuk pencarian global dan Atur Fitur.
 *
 * Terpisah dari `nav` dengan sengaja. Kalau keduanya satu daftar, memangkas
 * menu berarti ikut menghapus tujuan itu dari pencarian, dan fitur yang tidak
 * bisa dicari sama saja dengan fitur yang dihapus -- tanpa ada yang menyadari.
 *
 * Pasar saham dan makro ekonomi TIDAK ada di sini maupun di menu: keduanya
 * dikeluarkan dari produk atas keputusan pemilik, karena tidak berkaitan
 * dengan kesehatan.
 */
const KATALOG: Nav[] = [
  { to: '/', label: 'Home', icon: IconHome, roles: ['pasien', 'dokter', 'owner'], end: true, group: 'Home' },
  { to: '/community', label: 'Community', icon: IconUsers, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  { to: '/clubs', label: 'Club Hub', icon: IconUsers, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  { to: '/messages', label: 'Messages', icon: IconChat, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  { to: '/logs', label: 'Log & Stats', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  { to: '/profile', label: 'Profile', icon: IconUser, roles: ['pasien', 'dokter', 'owner'], group: 'Home' },
  { to: '/health-data', label: 'Health Data', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/vitapulse', label: 'VitaPulse', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/keuangan', label: 'Finance', icon: IconToken, roles: ['pasien', 'dokter', 'owner'], group: 'Money' },
  { to: '/owner-analytics', label: 'Owner Analytics', icon: IconShield, roles: ['owner'], group: 'Manage' },
  { to: '/nutrition', label: 'Nutrition', icon: IconFood, roles: ['pasien'], group: 'Health' },
  { to: '/body-explorer', label: 'Body Explorer', icon: IconActivity, roles: ['pasien'], group: 'Health' },
  { to: '/body-exposure', label: 'Body Exposure 3D Atlas', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/body-exposure/canonical', label: 'Canonical Human Bodies', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/body-exposure/fetal-dataset', label: 'Fetal Segmentation Dataset', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/scan', label: 'Scan & Digital Twin', icon: IconSparkle, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/sync', label: 'Device Sync & Export', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/radiology', label: 'Radiology Viewer', icon: IconSearch, roles: ['pasien', 'dokter'], group: 'Health' },
  { to: '/emergency', label: 'Emergency Card & SOS', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/simple', label: 'Simple Screen', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/education', label: 'Education', icon: IconBook, roles: ['pasien'], group: 'Content' },
  { to: '/recovery', label: 'Recovery', icon: IconMoon, roles: ['pasien', 'dokter'], group: 'Health' },
  { to: '/latihan', label: 'Training', icon: IconRun, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/tubuh', label: 'Body Signals', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/wellness-hub', label: '✨ Wellness Hub (all)', icon: IconSparkle, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/health-simulator', label: 'What-If Health Simulator', icon: IconSparkle, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/longevity', label: 'Longevity Center', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/biological-age', label: 'Biological Age', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/family-health', label: 'Family Health History', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/life-compass', label: 'Life Compass (Vision & Purpose)', icon: IconSparkle, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/calculator-hub', label: '🔎 Calculator Hub (search all)', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/lab-decoder', label: 'Lab Result Decoder', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/risk', label: 'Risk Calculators', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/reality-check', label: 'Habit Reality Check', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/data-lab', label: 'Data Lab (upload CSV)', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/fitness-hub', label: '🏃 Fitness Hub (all)', icon: IconRun, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/athlete', label: 'Athlete', icon: IconRun, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/workout', label: 'Workout', icon: IconFlame, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/training-plan', label: 'AI Program', icon: IconTimer, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/readiness', label: 'Recovery & Strain', icon: IconHeart, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/sports-scores', label: 'Live Scores', icon: IconRun, roles: ['pasien', 'dokter', 'owner'], group: 'Fitness' },
  { to: '/evidence', label: 'Clinical Evidence', icon: IconStethoscope, roles: ['pasien', 'dokter', 'owner'], group: 'Clinical & AI' },
  { to: '/chatbot', label: 'AI Chatbot', icon: IconChat, roles: ['pasien', 'dokter'], group: 'Clinical & AI' },
  { to: '/second-opinion', label: 'Second Opinion', icon: IconStethoscope, roles: ['pasien', 'dokter', 'owner'], group: 'Clinical & AI' },
  { to: '/clinical/patients', label: 'Clinical Data', icon: IconHeart, roles: ['dokter'], group: 'Clinical & AI' },
  { to: '/emr', label: 'AI-EMR', icon: IconEMR, roles: ['dokter'], group: 'Clinical & AI' },
  { to: '/poli', label: 'Poli Flow', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Clinical & AI' },
  { to: '/clinical-calculators', label: 'Clinical Calculators', icon: IconStethoscope, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/planning', label: 'Planning', icon: IconPlan, roles: ['dokter'], group: 'Clinical & AI' },
  { to: '/clinical-hub', label: '🩺 More clinical & AI tools', icon: IconStethoscope, roles: ['pasien', 'dokter', 'owner'], group: 'Clinical & AI' },
  { to: '/consult', label: 'Consultation', icon: IconStethoscope, roles: ['pasien', 'dokter'], group: 'Services' },
  { to: '/hospitals', label: 'Health Facilities', icon: IconHospital, roles: ['pasien', 'dokter'], group: 'Services' },
  { to: '/pharmacy', label: 'Pharmacy', icon: IconPill, roles: ['pasien', 'dokter'], group: 'Services' },
  { to: '/drug-info', label: 'Drug Info', icon: IconPill, roles: ['pasien', 'dokter', 'owner'], group: 'Services' },
  { to: '/med-reminders', label: 'Medication Reminders', icon: IconBell, roles: ['pasien', 'dokter', 'owner'], group: 'Services' },
  { to: '/orders', label: 'Transactions', icon: IconWallet, roles: ['pasien'], group: 'Services' },
  { to: '/pricing', label: 'Pricing & Plans', icon: IconWallet, roles: ['pasien', 'dokter', 'owner'], group: 'Services' },
  { to: '/med-study', label: 'Med Study Hub', icon: IconBook, roles: ['pasien', 'dokter', 'kontributor', 'owner'], group: 'Content' },
  { to: '/editor', label: 'Write Material', icon: IconBook, roles: ['kontributor'], group: 'Content' },
  { to: '/marketplace', label: 'Marketplace', icon: IconStore, roles: ['pasien', 'dokter', 'kontributor', 'verifikator', 'owner'], group: 'Content' },
  { to: '/my-materials', label: 'My Materials', icon: IconBook, roles: ['kontributor'], group: 'Content' },
  { to: '/verification', label: 'Verification', icon: IconShield, roles: ['verifikator'], group: 'Content' },
  { to: '/admin', label: 'Admin', icon: IconStethoscope, roles: ['admin'], group: 'Manage' },
  { to: '/owner', label: 'Owner', icon: IconChartUp, roles: ['owner'], group: 'Manage' },
  { to: '/architecture', label: 'Architecture', icon: IconArchitecture, roles: ['admin'], group: 'Manage' },
  { to: '/billing', label: 'Billing', icon: IconWallet, roles: ALL, group: 'Account' },
  { to: '/scripture', label: 'Scripture', icon: IconShield, roles: ALL, group: 'Account' },
  { to: '/hadith', label: 'Hadith', icon: IconShield, roles: ALL, group: 'Account' },
  { to: '/prayer-times', label: 'Prayer times', icon: IconShield, roles: ALL, group: 'Account' },
  { to: '/change', label: 'Change', icon: IconChartUp, roles: ALL, group: 'Account' },
  { to: '/learn', label: 'Learn', icon: IconChartUp, roles: ALL, group: 'Account' },
  { to: '/dek-connect', label: 'Connect', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Account' },
  { to: '/verifikasi-connect', label: 'Connect Verification', icon: IconShield, roles: ['pasien', 'dokter', 'owner'], group: 'Account' },
  { to: '/tinjau-connect', label: 'Connect Review', icon: IconShield, roles: ['owner'], group: 'Manage' },
  { to: '/atur-fitur', label: 'Manage Features', icon: IconSettings, roles: ['pasien', 'dokter', 'owner'], group: 'Account' },
  { to: '/settings', label: 'Settings', icon: IconSettings, roles: ALL, group: 'Account' },
  { to: '/legal', label: 'Legal', icon: IconShield, roles: ALL, group: 'Account' },

  // Ke-21 tujuan berikut sudah terpasang sebagai rute dan berfungsi, tetapi
  // tidak pernah masuk katalog mana pun — sehingga satu-satunya cara membukanya
  // adalah mengetik URL-nya sendiri. Di antaranya ada empat pusat penuh (Gizi,
  // Jiwa, Catatan, Rujukan) dan layar Overview yang merangkum seluruh angka
  // tubuh. Labelnya diambil apa adanya dari judul tiap halaman dan dari
  // katalogFitur, bukan ditulis ulang, agar tidak ada nama yang berubah makna.
  // Penjaganya: scripts/uji/jangkauan-dua-ketukan.mts.
  { to: '/ikhtisar', label: 'Overview', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/harian', label: 'Daily', icon: IconChartUp, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/body', label: 'Body Composition', icon: IconActivity, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/how-numbers-work', label: 'How your numbers work', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Your Body' },
  { to: '/gizi', label: 'Nutrition Centre', icon: IconFood, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/jiwa', label: 'Mind Centre', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/catatan', label: 'Records Centre', icon: IconEMR, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/rujukan', label: 'Reference Centre', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Learn & Look Up' },
  { to: '/assessment', label: 'Initial Assessment', icon: IconActivity, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/athlete-board', label: 'Athlete board', icon: IconRun, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/dive-log', label: 'Dive log', icon: IconActivity, roles: ['pasien', 'dokter'], group: 'Fitness' },
  { to: '/translator', label: 'Medical Translator', icon: IconBook, roles: ALL, group: 'Learn & Look Up' },
  { to: '/clinical-scores', label: 'Clinical Scores', icon: IconStethoscope, roles: ['pasien', 'dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/news2-score', label: 'NEWS2', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/aa-gradient', label: 'A-a Gradient', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/ottawa-ankle', label: 'Ottawa Ankle Rules', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/psychiatric-status-exam', label: 'Psychiatric Status Exam', icon: IconStethoscope, roles: ['dokter', 'owner'], group: 'Calculators & Labs' },
  { to: '/sexual-health', label: 'Sexual Health & OB-GYN', icon: IconHeart, roles: ['pasien', 'dokter', 'owner'], group: 'Health' },
  { to: '/longevity-curriculum', label: 'Longevity Curriculum', icon: IconBook, roles: ['pasien', 'dokter', 'owner'], group: 'Longevity' },
  { to: '/ringkasan-karya', label: 'Reading Summary', icon: IconBook, roles: ALL, group: 'Content' },
  { to: '/prophet-stories', label: 'Stories of the prophets', icon: IconBook, roles: ALL, group: 'Account' },
  { to: '/store', label: 'Store & Vault', icon: IconStore, roles: ALL, group: 'Health' },
  { to: '/notifikasi', label: 'Notification Centre', icon: IconBell, roles: ALL, group: 'Account' },
  { to: '/review', label: 'Human Verification Review', icon: IconShield, roles: ALL, group: 'Manage' },
]

// Diisi dari KATALOG, bukan dari `nav`: menu hanya memuat tujuan harian,
// sedangkan pencarian harus tetap menemukan semuanya. Digabung menurut `to`
// supaya tujuan yang ada di keduanya tidak muncul dua kali.
{
  const perTo = new Map<string, Nav>()
  for (const n of [...KATALOG, ...nav]) perTo.set(n.to, n)
  NAV_UNTUK_PENGATURAN.push(
    ...[...perTo.values()].map((n) => ({ to: n.to, label: n.label, group: n.group ?? 'Account', roles: n.roles })),
  )
}
export const SEMUA_TUJUAN = NAV_UNTUK_PENGATURAN

// Gabungan menu harian + katalog lengkap, dihitung sekali di lingkup modul.
//
// Sebelumnya tiap render Shell membangun ulang `[...nav, ...KATALOG]` tiga kali
// -- sekali untuk judul, sekali untuk rute aktif, sekali lagi di bawahnya --
// padahal kedua sumbernya konstanta modul yang tidak pernah berubah. Shell
// ikut dirender ulang di setiap perpindahan rute, jadi alokasi itu dibayar
// tepat pada saat yang paling sensitif terhadap jank.
const SEMUA_NAV: Nav[] = [...nav, ...KATALOG]

// Pages that show the active-patient context. Patients see only their own data
// (no selector); doctors manage patients via the selector.
const PATIENT_PAGES = ['/clinical/patients', '/chatbot', '/emr', '/planning', '/poli']

const roleLabel: Record<Role, string> = {
  pasien: 'Customer/Patient',
  dokter: 'Doctor',
  kontributor: 'Contributor',
  verifikator: 'Verifier',
  perawat: 'Nurse',
  lab: 'Lab staff',
  admin: 'Admin',
  owner: 'Owner',
}

const riskLabel: Record<string, string> = {
  chronic: 'Chronic Illness',
  elderly: 'Elderly',
  immunocompromised: 'Immunocompromised',
}

// The four superpages are the only primary destinations, on every screen size.
const SUPERPAGE_ICONS = {
  home: IconHome,
  body: IconActivity,
  clinical: IconStethoscope,
  'for-you': IconUser,
} satisfies Record<SuperPageId, typeof IconHome>

export function Shell({ children, edenChat }: { children: ReactNode; edenChat?: ComponentType }) {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { state, activePatient, setActivePatient, logout, setMode } = useStore()
  const loc = useLocation()
  const navigate = useNavigate()
  const [theme, setTheme] = useState<Theme>(getTheme)
  const [spacesOpen, setSpacesOpen] = useState(false)
  const [userMenuBuka, setUserMenuBuka] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState<'qr' | 'authenticator' | 'recovery' | null>(null)
  const userBtnRef = useRef<HTMLButtonElement>(null)
  const userMenuPanelRef = useRef<HTMLDivElement>(null)
  const [userMenuPos, setUserMenuPos] = useState({ top: 64, right: 16 })
  const [cariBuka, setCariBuka] = useState(false)
  /* SATU KOTAK, DIPANGGIL DARI MANA SAJA.
     Kotak pencarian ini menumpang di atas halaman yang sedang dibuka, jadi
     mencari tidak lagi berarti berpindah halaman dan kehilangan tempat yang
     sedang dibaca. Pemanggilnya — tombol Cari di beranda, tombol melayang,
     lambang kaca pembesar — cukup melempar satu peristiwa, tanpa perlu
     dihubungkan satu per satu ke keadaan milik Shell. */
  useEffect(() => {
    const on = () => setCariBuka(true)
    window.addEventListener('panacea:cari', on)
    return () => window.removeEventListener('panacea:cari', on)
  }, [])
  const [bantuanBuka, setBantuanBuka] = useState(false)
  const [masukDariAtlas, setMasukDariAtlas] = useState(false)

  // Kembali mengikuti ALUR HALAMAN, bukan sekadar satu langkah mundur di
  // riwayat. Alasannya ada di lib/alurHalaman.ts: riwayat sering tidak seperti
  // yang dibayangkan — tautan yang dibuka langsung punya riwayat kosong,
  // sehingga history.back() melempar pengguna keluar dari aplikasi.
  const bisaKembali = loc.pathname !== '/'

  const alurKembali = useRef<ReturnType<typeof buatAlurKembali> | null>(null)
  if (!alurKembali.current) alurKembali.current = buatAlurKembali()
  useEffect(() => {
    if (isSignedOutPatientLinkPath(loc.pathname)) return
    const index = window.history.state?.idx
    alurKembali.current!.catat({ ...loc, index: Number.isInteger(index) ? index : undefined })
  }, [loc.pathname, loc.search, loc.hash, loc.key])

  const kembali = useCallback(() => {
    if (loc.pathname === '/') return
    // idx milik React Router, bukan history.length yang mencakup situs luar.
    const idx = window.history.state?.idx
    const target = alurKembali.current!.tujuan(Number.isInteger(idx) && idx > 0)
    if (typeof target === 'number') navigate(target)
    else navigate(target)
  }, [loc.pathname, navigate])

  // Maju: hanya berarti bila ada yang bisa dimajui. Tidak ada cara membaca
  // panjang riwayat ke depan di peramban, jadi navigate(1) dipanggil apa adanya
  // — bila tidak ada, peramban mengabaikannya dan tidak terjadi apa-apa.
  const lanjut = useCallback(() => navigate(1), [navigate])

  // Menyegarkan tanpa memuat ulang seluruh aplikasi: React dipaksa memasang
  // ulang halaman lewat kunci, sehingga setiap useEffect pengambil data
  // berjalan lagi. Memuat ulang peramban akan membuang seluruh bundel dan
  // terasa jauh lebih lambat di ponsel.
  const [nonceSegar, setNonceSegar] = useState(0)
  const [sedangSegar, setSedangSegar] = useState(false)
  const segarkan = useCallback(() => {
    setSedangSegar(true)
    setNonceSegar((n) => n + 1)
    window.setTimeout(() => setSedangSegar(false), 600)
  }, [])

  const { tarikan, geser, menggeser } = useGestur({
    onKembali: kembali, onLanjut: lanjut, onSegarkan: segarkan,
    mati: cariBuka || spacesOpen,
  })

  // Ctrl/Cmd+K membuka pencarian — kebiasaan yang sudah dikenal luas, dan satu-
  // satunya cara membukanya tanpa memindahkan tangan dari papan ketik.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCariBuka(true) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  // Satu pendengar untuk seluruh halaman — lihat catatan di lib/kilau.ts.
  // Tinggi bilah atas, disiarkan supaya lapisan mengambang tidak menimpanya.
  //
  // Spanduk kutipan harian dipasang `fixed top-4 z-[60]`, tepat di atas bilah
  // ini yang hanya z-10. Di layar 390px ia menutupi SELURUH baris navigasi --
  // menu, tombol kembali, judul halaman, pencarian, notifikasi, profil dan
  // keluar -- dan karena spanduknya menerima penunjuk, tombol-tombol di
  // bawahnya juga tidak bisa ditekan sampai spanduknya ditutup. Angka tetap
  // tidak dipakai di sini: tinggi bilah berubah menurut lebar layar dan isi
  // judulnya, dan tebakan yang meleset mengembalikan tumpang-tindih yang sama.
  // State (bukan useRef): bilah baru ada setelah login/onboarding selesai, dan
  // efek ber-deps [] yang jalan sekali saat mount tidak pernah mengukurnya.
  const bilahAtas = useRef<HTMLElement | null>(null)
  const [bilahEl, setBilahEl] = useState<HTMLElement | null>(null)
  const pasangBilah = useCallback((el: HTMLElement | null) => {
    bilahAtas.current = el
    setBilahEl(el)
  }, [])
  useEffect(() => {
    const el = bilahEl
    if (!el) return
    const ukur = () => {
      document.documentElement.style.setProperty('--tinggi-bilah-atas', `${Math.round(el.getBoundingClientRect().height)}px`)
    }
    ukur()
    if (typeof ResizeObserver === 'undefined') return
    const pengamat = new ResizeObserver(ukur)
    pengamat.observe(el)
    return () => pengamat.disconnect()
  }, [bilahEl])

  useEffect(() => pasangKilau(), [])
  const account = state.account

  // The top command bar may hide while reading. Assistive Touch stays mounted
  // independently so global actions never disappear with the chrome.
  const keadaanBilah = useCommandBar(bilahAtas)

  // Route changes close compact command dropdown, user menu, and record local use.
  useEffect(() => {
    setSpacesOpen(false)
    setUserMenuBuka(false)
    // Pencatatan pemakaian ditunda ke saat utas utama senggang.
    //
    // trackVisit membaca localStorage, mem-parse JSON, menulisnya kembali, lalu
    // menyimpannya -- semuanya sinkron. Dijalankan tepat saat rute berganti,
    // kerja itu menumpang di frame yang sedang dipakai memasang halaman baru.
    // Hitungannya tidak dibaca siapa pun sampai Beranda dirender berikutnya,
    // jadi menundanya tidak mengubah apa pun yang dilihat pengguna.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }
    if (isSignedOutPatientLinkPath(loc.pathname)) return
    const jalankan = () => trackVisit(loc.pathname)
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(jalankan, { timeout: 2000 })
      return
    }
    const t = window.setTimeout(jalankan, 300)
    return () => window.clearTimeout(t)
  }, [loc.pathname])

  const placeUserMenu = useCallback(() => {
    const rect = userBtnRef.current?.getBoundingClientRect()
    if (!rect) return
    const viewport = window.innerWidth
    const width = Math.min(290, viewport - 16)
    const wantedRight = viewport - rect.right
    const right = Math.min(Math.max(12, wantedRight), Math.max(12, viewport - width - 12))
    setUserMenuPos({ top: Math.round(rect.bottom + 8), right: Math.round(right) })
  }, [])

  useLayoutEffect(() => {
    if (!userMenuBuka) return
    placeUserMenu()
    window.addEventListener('resize', placeUserMenu)
    window.addEventListener('scroll', placeUserMenu, true)
    return () => {
      window.removeEventListener('resize', placeUserMenu)
      window.removeEventListener('scroll', placeUserMenu, true)
    }
  }, [userMenuBuka, placeUserMenu])

  useEffect(() => {
    if (!userMenuBuka) return
    function onPointer(e: PointerEvent) {
      const target = e.target as Node
      if (userMenuPanelRef.current?.contains(target) || userBtnRef.current?.contains(target)) return
      setUserMenuBuka(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setUserMenuBuka(false) }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', esc)
    }
  }, [userMenuBuka])

  useEffect(() => {
    if (keadaanBilah === 'hidden') setUserMenuBuka(false)
  }, [keadaanBilah])

  useEffect(() => { if (account) void autoIsiDariPerangkat() }, [account])

  /* Ringkasan harian dititipkan ke server supaya aturan notifikasi dapat
     memakai data yang hanya ada di perangkat (gizi, umur hasil lab, puasa,
     kopi). Dikirim saat aplikasi dibuka dan sesudah data berubah; berkasnya
     sendiri menahan pengiriman jadi paling sering sejam sekali. */
  useEffect(() => {
    if (!account) return
    void kirimRingkasan()
    const on = () => void kirimRingkasan()
    window.addEventListener('panacea:lab', on)
    window.addEventListener('panacea:health-updated', on)
    return () => {
      window.removeEventListener('panacea:lab', on)
      window.removeEventListener('panacea:health-updated', on)
    }
  }, [account])

  const [tersembunyi, setTersembunyi] = useState<string[]>(ambilTersembunyi)
  useEffect(() => langgananFitur(setTersembunyi), [])

  // Turunan navigasi dimemoisasi.
  //
  // Ketiganya memindai daftar gabungan ~300 entri dan hanya berubah kalau rute,
  // peran, atau daftar fitur tersembunyi berubah -- bukan setiap kali salah satu
  // dari sembilan state Shell bergerak. Semuanya harus berada di atas return
  // kondisional di bawah; hook yang dipanggil setelahnya membuat React crash
  // saat rute berpindah antara Login dan halaman biasa.
  const peranAktif = state.account?.role
  const itemsNav = useMemo(
    () => (peranAktif ? saring(nav.filter((n) => n.roles.includes(peranAktif)), tersembunyi) : []),
    [peranAktif, tersembunyi],
  )
  const ruteNavAktif = useMemo(
    () => SEMUA_NAV.find((n) => navMatches(n, loc.pathname)),
    [loc.pathname],
  )
  const judulHalaman = useMemo(
    () => judulRute(loc.pathname, itemsNav, SEMUA_NAV, navMatches),
    [loc.pathname, itemsNav],
  )

  // Harus berada SEBELUM return awal di bawah: hook yang dipanggil setelah
  // return kondisional membuat React crash ("rendered more hooks") saat rute
  // berpindah antara /design-demo atau Login dan halaman biasa.
  const doLogout = () => { if (!bolehKeluar()) return; if (backendEnabled) api.logout().catch(() => {}); logout() }
  useEffect(() => {
    const onLogout = () => doLogout()
    window.addEventListener('panacea:logout', onLogout)
    return () => window.removeEventListener('panacea:logout', onLogout)
  }, [])



  // Eden's state lives above every early return so hook order never changes.
  const superPageAktif = activeSuperPageForLocation(loc.pathname, loc.search, ruteNavAktif?.group ?? '')
  const edenBoleh = Boolean(edenChat) && edenAvailableOn(superPageAktif)
  const [edenBuka, setEdenBuka] = useState(false)
  // Moving into For You closes Eden: the firewall keeps the clinical chat out of it.
  useEffect(() => { if (!edenBoleh) setEdenBuka(false) }, [edenBoleh])

  // Halaman demo mandiri: butuh kanvas penuh sendiri (video layar penuh,
  // tanpa header/nav aplikasi), dan harus dapat diakses lewat URL langsung
  // tanpa login. `fixed inset-0` di dalamnya tidak akan menutupi header/nav
  // Shell karena leluhurnya di sini memakai stacking context sendiri —
  // jadi baris ini melewati Shell sepenuhnya untuk rute ini saja.
  if (loc.pathname === '/design-demo') return <>{children}</>

  // The reference atlas is educational geometry, not a patient record.
  // It stays reachable before sign-in so the first screen is the body, not the marketing page.
  if (!account && loc.pathname === '/body-explorer') {
    if (masukDariAtlas) return <Login onBack={() => setMasukDariAtlas(false)} />
    return (
      <div className={`min-h-screen transition-colors ${theme === 'dark' ? 'dark bg-[#070b10] text-white' : 'bg-neutral-50 text-neutral-900'}`}>
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-black/5 bg-white/85 px-4 py-2.5 backdrop-blur-xl dark:border-white/10 dark:bg-[#070b10]/85 sm:px-6">
          <Link to="/" className="flex items-center gap-2 min-h-11 text-ink dark:text-white transition hover:opacity-90">
            <LogoMark size={24} />
            <span className="text-base font-black tracking-tight" style={{ fontFamily: 'var(--font-wordmark)' }}>
              Panaceamed<span className="text-brand">.id</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(toggleTheme())}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-black/10 bg-white text-neutral-600 transition hover:bg-neutral-100 hover:text-brand-dark dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:text-emerald-400"
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
            <button
              type="button"
              onClick={() => setMasukDariAtlas(true)}
              className="min-h-[40px] whitespace-nowrap rounded-full bg-gradient-to-b from-[#00BF63] to-[#0b7a4b] px-4 py-2 text-xs font-extrabold text-white shadow-md shadow-brand/20 transition hover:brightness-105 active:scale-95"
            >
              {tr('Sign in')}
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-3 py-4 sm:px-6 lg:px-8 pb-12">{children}</main>
      </div>
    )
  }

  // A person must be able to read privacy/control details before sign-in or consent.
  if ((!account && loc.pathname === '/legal') || isSignedOutPatientLinkPath(loc.pathname)) return (
    <div className={`pmd-surface-canvas min-h-screen ${theme === 'dark' ? 'dark' : ''}`} data-pmd-unclamped="true" data-pmd-liquid="off">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link
          to="/"
          data-pmd-native="true"
          className="pmd-btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
        >
          <span aria-hidden="true">‹</span>
          <span>Back to Panaceamed</span>
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">{children}</main>
    </div>
  )

  if (!account) return <PublicEntry />
  const items = itemsNav
  const judul = judulHalaman
  const ruteAktif = ruteNavAktif
  const judulBilah = loc.pathname === '/'
    ? judul
    : navigationHierarchyForRoute(loc.pathname, ruteAktif?.group ?? '', judul).join(' › ')
  const hierarkiPonsel = loc.pathname === '/'
    ? [judul]
    : navigationHierarchyForRoute(
        loc.pathname,
        ruteAktif?.group ?? '',
        judul,
        { compactSuperPage: true },
      )
  const konteksPonsel = hierarkiPonsel.length > 1 ? hierarkiPonsel.slice(0, -1).join(' › ') : ''
  const judulUtamaPonsel = hierarkiPonsel[hierarkiPonsel.length - 1] ?? judul
  // Only doctors switch between patients; patients see their own data only.
  const showPatient = PATIENT_PAGES.includes(loc.pathname) && account.role === 'dokter'
  // Beranda ringkas — the user's most-used services (ranked by visit history),
  // shown on the home route only.
  const homeServices = rankByUsage(
    items.filter((n) => !['/', '/settings', '/legal', '/architecture'].includes(n.to)),
  ).slice(0, 8)
  const onHome = loc.pathname === '/'
  const spatialSurface = isSpatialSurface(loc.pathname, loc.search)

  return (
    <div
      style={spacesOpen ? { zIndex: 50 } : undefined}
      className={`pmd-spectral-shell relative flex min-h-screen w-full${spacesOpen ? ' z-50' : ''}`}
    >
      {/* Kop surat untuk cetak/PDF — tampil hanya saat mencetak, di tiap halaman */}
      <div className="print-letterhead">
        <LogoMark size={28} />
        <div className="leading-tight">
          <div className="text-sm font-extrabold tracking-tight" style={{ fontFamily: 'var(--font-wordmark)' }}>Panaceamed<span className="text-brand">.id</span></div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Longevity Medical-AI · Official Document</div>
        </div>
      </div>
      <div className={`relative ${spacesOpen ? 'z-50' : 'z-10'} flex min-w-0 flex-1 flex-col w-full`}>
        {/* Pita tangkap: selalu ada di tepi atas, tidak pernah ikut menyingkir.
            Inilah yang memanggil bilah kembali — mengandalkan hover pada
            bilahnya sendiri mustahil, karena bilah yang tersembunyi sudah tidak
            berada di bawah kursor. Tidak menerima penunjuk supaya tidak pernah
            menelan klik milik isi halaman di bawahnya. */}
        <div className="panacea-command-bar-reveal-zone" aria-hidden />
        <header
          ref={pasangBilah}
          data-panacea-command-bar={keadaanBilah}
          style={spacesOpen ? { zIndex: 50 } : undefined}
          className={`kaca panacea-command-bar sticky top-0 ${spacesOpen ? 'z-50' : 'z-10'} flex items-center justify-between gap-1.5 rounded-none border-x-0 border-t-0 px-3 py-3 sm:gap-2 sm:px-5`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSpacesOpen((value) => !value)}
              className="header-icon-btn grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink"
              aria-label="Open Panacea spaces"
              aria-expanded={spacesOpen}
              aria-haspopup="true"
            >
              <LogoMark size={27} />
            </button>
            {/* Tombol kembali: gestur geser saja tidak cukup — ia tidak ada di
                desktop, tidak terlihat, dan tidak bisa dijangkau papan ketik. */}
            {bisaKembali && (
              <button
                onClick={kembali}
                className="header-icon-btn grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink"
                aria-label="Go back"
                title="Back"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
            )}
            <h1
              className="min-w-0 flex-1 truncate text-[13px] font-bold sm:text-base"
              title={judulBilah}
              data-navigation-hierarchy="v1"
            >
              <span className="flex min-w-0 flex-col leading-tight sm:hidden">
                {konteksPonsel && (
                  <span className="truncate text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                    {konteksPonsel} ›
                  </span>
                )}
                <span className="truncate text-[13px] font-bold text-ink dark:text-white">
                  {judulUtamaPonsel}
                </span>
              </span>
              <span className="hidden sm:inline">{judulBilah}</span>
            </h1>
          </div>

          {/* The four superpages: Home | Body | Clinical | For You */}
          <nav aria-label="Primary destinations" className="hidden items-center gap-1 md:flex">
            {SUPER_PAGES.map((page) => {
              const active = superPageAktif === page.id
              return (
                <Link
                  key={page.id}
                  to={page.to}
                  aria-current={active ? 'page' : undefined}
                  data-superpage-active={active ? 'true' : 'false'}
                  className={`inline-flex min-h-[40px] items-center rounded-full px-3 text-xs font-bold transition ${
                    active
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200'
                      : 'text-neutral-700 hover:bg-black/5 hover:text-ink dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  {page.label}
                </Link>
              )
            })}
          </nav>

          {spacesOpen && (
            <div className="pmd-command-spaces" aria-label="Panacea spaces">
              {SUPER_PAGES.map((space) => {
                const active = superPageAktif === space.id
                return (
                  <Link
                    key={space.id}
                    to={space.to}
                    className="pmd-command-space-link"
                    aria-current={active ? 'location' : undefined}
                    data-superpage-active={active ? 'true' : 'false'}
                    onClick={() => setSpacesOpen(false)}
                  >
                    <span>{space.label}</span><span aria-hidden>↗</span>
                  </Link>
                )
              })}
              <div className="my-1 h-px bg-black/5 dark:bg-white/10" aria-hidden />
              <NavLink to="/profile" className="pmd-command-space-link" onClick={() => setSpacesOpen(false)}>
                <span>Profile</span><IconUser size={15} />
              </NavLink>
              <NavLink to="/settings" className="pmd-command-space-link">
                <span>Settings</span><IconSettings size={15} />
              </NavLink>
              <button type="button" onClick={() => { setSpacesOpen(false); setBantuanBuka(true) }} className="pmd-command-space-link w-full text-left">
                <span>Support</span><IconPhone size={15} />
              </button>
              <button type="button" onClick={doLogout} className="pmd-command-space-link w-full text-left">
                <span>Log out</span><IconLogout size={15} />
              </button>
            </div>
          )}
          {/* Pencarian: fitur sudah lewat 200, dan menu menuntut menebak grupnya
              dulu. Ditaruh di header supaya tersedia dari halaman mana pun. */}
          <button
            onClick={() => setCariBuka(true)}
            className="header-icon-btn grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink"
            aria-label="Search features, people, or hashtags"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" /><line x1="16.5" y1="16.5" x2="21" y2="21" />
            </svg>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {/* Pesan, dukungan, tema, dan QR pass di ponsel sudah tersedia lewat menu akun agar bilah 390px muat tanpa terpotong. */}
            {edenBoleh && (
              <button
                type="button"
                onClick={() => setEdenBuka(true)}
                // Desktop and tablet only: the 390px bar has no room left (its own note above); on a phone Eden stays one tap away in the menu.
                className="header-icon-btn hidden h-10 w-10 shrink-0 place-items-center rounded-full text-ink sm:grid"
                aria-label="Open Eden AI assistant"
                data-testid="header-eden-btn"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
                </svg>
              </button>
            )}
            <Suspense fallback={null}>
              <NotificationBell />
            </Suspense>
            <button
              type="button"
              onClick={() => setQrModalOpen('qr')}
              className="hidden h-9 w-9 place-items-center rounded-full border border-black/10 bg-white text-neutral-600 transition-colors hover:text-brand-dark dark:border-white/15 dark:bg-neutral-900 dark:text-neutral-200 sm:grid"
              title="QR Health Pass, Code-128 Barcode, Passkey & Data Vault"
              aria-label="Open QR Health Pass and Authenticator"
              data-testid="header-qr-pass-btn"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M14 14h3v3h-3zM19 14v7M14 19h5" strokeLinecap="round" />
              </svg>
            </button>
            <button
              onClick={() => setTheme(toggleTheme())}
              className="hidden h-10 w-10 place-items-center rounded-full border border-black/5 bg-white text-neutral-500 transition-colors hover:bg-neutral-50 hover:text-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 sm:grid"
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
            {/* Peran: lambang orang, bukan kotak pilihan. Saldo PNC: pindah ke
                beranda. Keduanya dulu berdiri di sini dan bersama-sama memakan
                sekitar 170 px dari bilah selebar 390 px, sehingga judul halaman
                terpotong menjadi "Ber…" — lihat catatan di MenuPeran.tsx dan
                UbinDompet.tsx. */}
            {account.isOwner && (
              <Suspense fallback={null}>
                <MenuPeran peran={account.role} daftar={ALL} label={roleLabel} ganti={setMode} />
              </Suspense>
            )}
            {showPatient && (
              <div
                className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-2 py-1"
                title="Active patient"
              >
                <span
                  className="grid h-8 w-8 place-items-center rounded-lg text-xs font-bold"
                  style={patientAvatarPalette(activePatient.avatarColor)}
                >
                  {activePatient.name.replace(/^[^ ]+ /, '').slice(0, 2).toUpperCase()}
                </span>
                <SearchableSelect
                  value={state.activePatientId}
                  onChange={(e) => setActivePatient(e.target.value)}
                  className="max-w-[160px] cursor-pointer bg-transparent text-sm font-semibold outline-none"
                >
                  {state.patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {ageFromDob(p.dob)}y
                    </option>
                  ))}
                </SearchableSelect>
              </div>
            )}
            {showPatient && (
              <div className="hidden items-center gap-1.5 xl:flex">
                {activePatient.riskFlags.map((r) => (
                  <Badge key={r} tone="high">{riskLabel[r]}</Badge>
                ))}
              </div>
            )}

            {/* Menu Akun Pengguna & Logout */}
            <div className="relative shrink-0">
              <button
                ref={userBtnRef}
                type="button"
                onClick={() => setUserMenuBuka((prev) => !prev)}
                className={`group flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full border bg-white px-1.5 py-1 text-xs font-bold shadow-xs transition-all duration-200 hover:border-brand/60 hover:shadow-md hover:ring-2 hover:ring-brand/20 dark:bg-neutral-900 md:gap-2 md:pl-1.5 md:pr-3 ${
                  userMenuBuka
                    ? 'border-brand ring-2 ring-brand/30 dark:border-brand/70'
                    : 'border-black/10 hover:border-black/20 dark:border-white/15 dark:hover:border-white/30'
                }`}
                aria-label="Menu akun dan keluar"
                title={tr('Account & settings')}
                aria-expanded={userMenuBuka}
              >
                {/* Avatar dengan titik indikator aktif */}
                <div className="relative">
                  <span
                    className="grid h-7 w-7 place-items-center rounded-full text-[11px] font-black shadow-inner transition-transform group-hover:scale-105"
                    style={{ backgroundColor: '#047857', color: '#ffffff' }}
                  >
                    {account.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-neutral-900" />
                </div>

                <div className="hidden flex-col items-start text-left leading-none md:flex">
                  <span className="max-w-[84px] truncate font-bold text-neutral-800 dark:text-neutral-100 md:max-w-[110px]">
                    {account.name.split(' ')[0]}
                  </span>
                  <span className="text-[9px] font-semibold capitalize text-neutral-400 dark:text-neutral-500">
                    {roleLabel[account.role] ? roleLabel[account.role].split(' ')[0] : account.role}
                  </span>
                </div>

                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`text-neutral-400 transition-transform duration-200 group-hover:text-neutral-600 dark:group-hover:text-neutral-200 ${
                    userMenuBuka ? 'rotate-180 text-brand' : ''
                  }`}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {typeof document !== 'undefined' && userMenuBuka && createPortal(
                <div
                  ref={userMenuPanelRef}
                  role="menu"
                  aria-label={tr('User account menu')}
                  style={{ top: `${userMenuPos.top}px`, right: `${userMenuPos.right}px` }}
                  className="fixed z-[100] w-72 origin-top-right overflow-hidden rounded-3xl border border-black/10 bg-white p-2 shadow-2xl dark:border-white/15 dark:bg-neutral-900 menu-turun"
                >
                  {/* Profil Header */}
                  <div className="flex items-center gap-3 border-b border-black/5 p-3 dark:border-white/10">
                    <div className="relative">
                      <span
                        className="grid h-10 w-10 place-items-center rounded-2xl text-xs font-black shadow-inner"
                        style={{ backgroundColor: '#047857', color: '#ffffff' }}
                      >
                        {account.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-neutral-900" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-extrabold text-ink dark:text-white">{account.name}</div>
                      <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">{account.email}</div>
                      <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                        {roleLabel[account.role] ?? account.role}
                      </div>
                    </div>
                  </div>

                  {/* Navigasi Profil & Pengaturan */}
                  <div className="py-1.5">
                    <NavLink
                      to="/profile"
                      onClick={() => setUserMenuBuka(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <IconUser size={16} className="text-emerald-600 dark:text-emerald-400" />
                      <span>{tr('Profile & medical records')}</span>
                    </NavLink>
                    <NavLink
                      to="/settings"
                      onClick={() => setUserMenuBuka(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <IconSettings size={16} className="text-emerald-600 dark:text-emerald-400" />
                      <span>{tr('Account settings')}</span>
                    </NavLink>
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => {
                        setUserMenuBuka(false)
                        setQrModalOpen('qr')
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl bg-transparent px-3 py-2 text-left text-xs font-semibold text-neutral-700 transition hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <IconShield size={16} className="text-emerald-600 dark:text-emerald-400" />
                      <span>{tr('QR Pass, Passkey & Recovery')}</span>
                    </button>
                  </div>

                  {/* Switch Role / Ganti Peran */}
                  <div className="border-t border-black/5 px-2 py-2 dark:border-white/10">
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                      <span>{tr('Switch active role')}</span>
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold text-neutral-500 dark:bg-neutral-800">{tr('Quick')}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {([
                        { r: 'pasien', label: tr('Patient'), Icon: IconUser },
                        { r: 'dokter', label: tr('Doctor'), Icon: IconStethoscope },
                        { r: 'admin', label: tr('Facility / clinic'), Icon: IconHospital },
                        { r: 'verifikator', label: tr('Verifier'), Icon: IconSearch },
                        { r: 'kontributor', label: tr('Contributor'), Icon: IconBook },
                      ] as const).map(({ r, label, Icon }) => {
                        const isCur = account.role === r
                        return (
                          <button
                            key={r}
                            type="button"
                            data-pmd-native="true"
                            onClick={() => {
                              setMode(r as Role)
                            }}
                            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                              isCur
                                ? 'bg-emerald-50 font-bold text-emerald-800 ring-1 ring-emerald-500/35 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-transparent text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
                            }`}
                          >
                            <Icon size={14} className={isCur ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500 dark:text-neutral-400'} />
                            <span className="truncate">{label}</span>
                            {isCur && <IconCheck size={12} className="ml-auto shrink-0 text-emerald-600 dark:text-emerald-400" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Pasang Aplikasi (PWA) */}
                  <div className="border-t border-black/5 p-1.5 dark:border-white/10">
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => {
                        setUserMenuBuka(false)
                        promptInstall()
                      }}
                      className="flex w-full items-center justify-between rounded-2xl bg-neutral-100/80 px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-200/70 dark:bg-neutral-800/60 dark:text-neutral-200 dark:hover:bg-neutral-800"
                    >
                      <div className="flex items-center gap-2">
                        <IconPhone size={16} className="text-emerald-600 dark:text-emerald-400" />
                        <span>{tr('Install App')}</span>
                      </div>
                      <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-500 dark:bg-white/10 dark:text-neutral-300">PWA</span>
                    </button>
                  </div>

                  {/* Tombol Logout */}
                  <div className="border-t border-black/5 p-1.5 dark:border-white/10">
                    <button
                      type="button"
                      data-pmd-native="true"
                      onClick={() => {
                        setUserMenuBuka(false)
                        doLogout()
                      }}
                      className="flex w-full items-center gap-2 rounded-2xl bg-rose-50/90 px-3 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-950/60"
                      aria-label={tr('Log out')}
                    >
                      <IconLogout size={16} className="text-rose-600 dark:text-rose-400" />
                      <span>{tr('Log out')}</span>
                    </button>
                  </div>
                </div>,
                document.body
              )}
            </div>
          </div>
        </header>
        {cariBuka && (
          <Suspense fallback={null}>
            <PencarianGlobal buka={cariBuka} tutup={() => setCariBuka(false)} />
          </Suspense>
        )}
        {edenBuka && edenBoleh && (
          <Suspense fallback={null}>
            {edenChat && <EdenPanel open onClose={() => setEdenBuka(false)} Chat={edenChat} />}
          </Suspense>
        )}

        {/* Umpan balik tarikan: tanpa ini gestur terasa seperti tidak terjadi
            apa-apa sampai tiba-tiba halaman berkedip. */}
        {(tarikan > 0 || sedangSegar) && (
          <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center" aria-hidden="true">
            <span
              className="grid h-9 w-9 place-items-center rounded-full bg-white text-brand-dark shadow-lg"
              style={{
                opacity: sedangSegar ? 1 : Math.min(1, tarikan * 1.4),
                // Ikut turun bersama tarikan, bukan diam di tempat: penanda yang
                // tidak ikut bergerak terasa terlepas dari gerakan jari.
                transform: `translate3d(0,${sedangSegar ? 44 : 8 + tarikan * 36}px,0) scale(${
                  sedangSegar ? 1 : 0.7 + tarikan * 0.3}) rotate(${tarikan * 300}deg)`,
                transition: sedangSegar
                  ? 'transform 0.5s cubic-bezier(0.32,0.72,0,1), opacity 0.3s ease'
                  : 'none',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
                strokeLinecap="round" className={sedangSegar ? 'animate-spin' : ''}>
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
            </span>
          </div>
        )}

        {onHome && (
          <Suspense fallback={null}>
            <DailyQuoteBanner />
          </Suspense>
        )}

        {/* Isi halaman mengikuti jari saat digeser, lalu memantul pulih. Kelas
            transisi hanya dipasang SETELAH jari diangkat — bila dipasang selagi
            menggeser, gerakannya tertinggal di belakang jari dan justru terasa
            berat. */}
        <main
          data-spatial={spatialSurface ? 'true' : 'false'}
          /* pb-16, bukan pb-28. Ruang 112 px di bawah dulu disediakan untuk
             bilah navigasi selebar layar; bilah itu sudah diganti tombol
             melayang yang tidak menempati aliran halaman, sehingga menyisakan
             ruang sebesar itu berarti setiap halaman berakhir dengan 112 px
             kosong tanpa sebab. Yang disisakan kini hanya cukup agar baris
             terakhir tidak tertutup tombol saat tombolnya berada di bawah.

             pb-20 (80 px), bukan pb-16 (64 px): letak istirahat tombol kini di
             sudut kanan bawah, dan di sana ia menempati 12-68 px dari dasar
             layar. Dengan 64 px, empat piksel terakhir isi halaman berada
             tepat di bawahnya. */
          className={`pmd-page-stage pmd-scroll-orchestrator w-full max-w-none flex-1 px-3 py-3.5 pb-24 sm:px-6 md:pb-6 lg:px-8 lg:pt-2.5 lg:pb-3 xl:px-10 ${
            menggeser ? 'geser-ikut' : 'geser-pulih'}`}
          style={geser ? { transform: `translate3d(${geser}px,0,0)` } : undefined}
        >
          {onHome && account.role === 'owner' && (
            <Suspense fallback={null}>
              <PeringatanPenyimpanan />
            </Suspense>
          )}
          {onHome && (
            <div className="lg:hidden">
              <Suspense fallback={null}>
                <InstallBanner />
              </Suspense>
            </div>
          )}

          <div key={`${loc.pathname}:${nonceSegar}`} className="page-enter w-full">
            {children}
          </div>
        </main>
      </div>

      {/* Navigasi: satu tombol melayang yang dapat dipindah, menggantikan bilah
          selebar layar.

          Bilah lama memakan 68 px tinggi layar SETIAP SAAT pada aplikasi yang
          halaman-halamannya sudah setinggi enam layar. Satu tombol 56 px
          mengembalikan ruang itu kepada isi — dan karena dapat dipindah, ia
          tidak pernah menutupi bagian yang sedang dibaca.

          Tujuh tujuan yang sama tetap ada, kini di dalam menu yang muncul saat
          tombolnya diketuk; tidak ada satu pun yang dihapus. */}
      {/* Navigasi mobile: satu tombol melayang Assistive Touch hanya untuk mobile (< 1024px).
          Di desktop (>= 1024px), navigasi menggunakan Header dan sidebar sesuai standar Dual-Projection. */}
      {['pasien', 'dokter', 'owner'].includes(account.role) && (
        <div className="lg:hidden">
          <Suspense fallback={null}>
            <FabNavigasi
              tersembunyi={keadaanBilah === 'hidden'}
              onKembali={kembali}
              tujuan={[
                { to: '/', label: 'Home', ikon: <IconHome size={19} />, end: true },
                { to: '/community', label: 'Community', ikon: <IconUsers size={19} /> },
                { to: '/vitapulse', label: 'VitaPulse', ikon: <IconActivity size={19} /> },
                { to: '/health-data', label: 'Device', ikon: <IconHeart size={19} /> },
                { to: '/latihan', label: 'Training', ikon: <IconRun size={19} /> },
                { to: '/sports-scores', label: 'Skor Langsung', ikon: <IconFlame size={19} /> },
                { to: '/profile', label: 'Profile', ikon: <IconUser size={19} /> },
              ]}
              onCari={() => setCariBuka(true)}
              onTambah={() => {
                navigate('/feed')
                setTimeout(() => window.dispatchEvent(new Event('panacea:compose')), 60)
              }}
            />
          </Suspense>
        </div>
      )}

      {onHome && ['pasien', 'dokter', 'owner'].includes(account.role) && (
        <Suspense fallback={null}>
          <OnboardingTour />
          <AssessmentPrompt />
        </Suspense>
      )}

      {bantuanBuka && (
        <Suspense fallback={null}>
          <ContactService buka={bantuanBuka} onTutup={() => setBantuanBuka(false)} />
        </Suspense>
      )}
      {qrModalOpen && (
        <Suspense fallback={null}>
          <QrHealthPassModal open initialTab={qrModalOpen} onClose={() => setQrModalOpen(null)} />
        </Suspense>
      )}

      {/* Global Mobile Bottom Navbar (< 768px): cermin langsung dari 4 superpage Desktop (Home · Body · Clinical · For You) */}
      {typeof document !== 'undefined' &&
        !spatialSurface &&
        !spacesOpen &&
        createPortal(
          <nav
            aria-label="Mobile bottom navigation"
            data-pmd-unclamped="true"
            className="pmd-surface-glass fixed inset-x-3 bottom-[max(10px,env(safe-area-inset-bottom))] z-40 grid grid-cols-4 items-center gap-1 rounded-[24px] p-1.5 md:hidden"
            style={{
              border: '1px solid var(--separator)',
              boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
            }}
          >
            {SUPER_PAGES.map((page) => {
              const Icon = SUPERPAGE_ICONS[page.id]
              const active = superPageAktif === page.id
              return (
                <Link
                  key={`mobile-nav-${page.id}`}
                  to={page.to}
                  aria-current={active ? 'page' : undefined}
                  data-superpage-active={active ? 'true' : 'false'}
                  data-pmd-native="true"
                  className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1 text-[10px] font-semibold transition-colors focus:outline-none"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--surface-primary)',
                          color: 'var(--accent-brand)',
                          border: '1px solid var(--separator)',
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-secondary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  <Icon size={17} />
                  <span className="truncate">{page.shortLabel}</span>
                </Link>
              )
            })}
          </nav>,
          document.body,
        )}
    </div>
  )
}
