import { bolehKeluar } from '../../components/clinical/konfirmasiKeluar'
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore, uid, OWNER_EMAIL } from '../../lib/store'
import { PostCard } from '../social/Feed'
import { compressImage, readAsDataUrl } from '../../lib/upload'
import { IconX, IconLogout } from '../../components/icons'
import { api, backendEnabled } from '../../lib/api'
import { Portal } from '../../components/Portal'
import { PersonalBodyUnifiedSurface } from '../../components/PersonalBodyUnifiedSurface'
import { SurfaceGuide } from '../../components/SurfaceGuide'
import {
  initialsOf,
  sanitizeDisplayName,
  sanitizeUsername,
  validateAvatarUrl,
  validateProfileTextField,
  validateSexSelection,
  validateWebsiteLink,
} from '../../domains/identity/profileEdit'
import type { ProfileEdit } from '../../lib/types'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { buildNeonOutboxEvent } from '../../domains/character/index.ts'
import { tr } from '../../lib/i18n'
import { useBahasa } from '../../lib/useBahasa'
import { SearchableSelect } from '../../components/ui/SearchableSelect'
import { AdaptiveDialog } from '../../shared/adaptive/AdaptiveDialog'

const GtaCharacterPersonaCard = lazy(() =>
  import('../../components/GtaCharacterPersonaCard').then((m) => ({ default: m.GtaCharacterPersonaCard })),
)
const QrHealthPassModal = lazy(() =>
  import('../../components/QrHealthPassModal').then((m) => ({ default: m.QrHealthPassModal })),
)

const NEON_OUTBOX_KEY = 'pmd_neon_sync_outbox_v1'

type Tab = 'posts' | 'locked' | 'reposts' | 'saved' | 'liked' | 'archive'

const TABS: { id: Tab; label: string }[] = [
  { id: 'posts', label: 'Posts' },
  { id: 'locked', label: 'Locked' },
  { id: 'reposts', label: 'Reposts' },
  { id: 'saved', label: 'Saved' },
  { id: 'liked', label: 'Liked' },
  { id: 'archive', label: 'Archive' },
]

function ProfileTabIcon({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'posts':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      )
    case 'locked':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      )
    case 'reposts':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17 2l4 4-4 4" />
          <path d="M3 11V9a4 4 0 0 1 4-4h14" />
          <path d="M7 22l-4-4 4-4" />
          <path d="M21 13v2a4 4 0 0 1-4 4H3" />
        </svg>
      )
    case 'saved':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      )
    case 'liked':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
      )
    case 'archive':
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="21 8 21 21 3 21 3 8" />
          <rect x="1" y="3" width="22" height="5" rx="1" />
          <line x1="10" y1="12" x2="14" y2="12" />
        </svg>
      )
  }
}

// User profile — TikTok/Instagram-style: counts, bio, and tabbed collections
// (posts, locked, reposts, bookmarks, liked, archive). Locked/archived/saved are
// private to the owner; others never see them.
const SEX_LABEL: Record<string, string> = { L: '♂ Male', P: '♀ Female', '-': 'Not specified' }

// Pemeriksa akun terpisah: hook di badan hanya berjalan bila akun ada, sehingga
// urutan hook tidak berubah saat akun berpindah null <-> ada (React crash).
export function Profile() {
  useBahasa() // menggambar ulang saat bahasanya berganti
  const { account } = useStore()
  if (!account) return null
  return <ProfileIsi account={account} />
}

type EditFieldKey = 'name' | 'username' | 'avatar' | 'sex' | 'profession' | 'location' | 'bio' | 'link'

function ProfileIsi({ account }: { account: NonNullable<ReturnType<typeof useStore>['account']> }) {
  const { state, activePatient, setActivePatient, addPatient, updateProfile, logout } = useStore()
  const doLogout = () => {
    if (!bolehKeluar()) return
    if (backendEnabled) api.logout().catch(() => {})
    logout()
  }
  const [tab, setTab] = useState<Tab>('posts')
  const [profileTab, setProfileTab] = useState<'overview' | 'body-clinical' | 'posts'>('overview')
  const [editing, setEditing] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [hudOpen, setHudOpen] = useState(false)
  const [shareNote, setShareNote] = useState('')
  const [draft, setDraft] = useState<ProfileEdit>({})
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<EditFieldKey, string>>>({})
  const [touchedFields, setTouchedFields] = useState<Partial<Record<EditFieldKey, boolean>>>({})
  const savingRef = useRef(false)
  const [familyOpen, setFamilyOpen] = useState(false)
  const [famName, setFamName] = useState('')
  const [famSex, setFamSex] = useState<'L' | 'P'>('L')
  const [famDob, setFamDob] = useState('')
  const [famAllergies, setFamAllergies] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const email = account.email
  const profile = state.profiles[email] ?? {}
  const isCanonicalOwner = email.toLowerCase() === OWNER_EMAIL.toLowerCase() || account.isOwner
  const displayName = profile.name?.trim() || (isCanonicalOwner ? 'dr. Rizky Muhammad Azrissal' : account.name)
  const usernameClean = (profile.username?.trim() || (isCanonicalOwner ? 'rizkyazhar486' : email.split('@')[0])).replace(/^@+/, '')
  const handle = '@' + usernameClean
  const verifiedClinician = Boolean(account.role === 'dokter' || account.isOwner || isCanonicalOwner)
  const clinicalCategory = profile.profession?.trim() || (verifiedClinician ? 'Doctor · Digital Twin & Longevity' : '')
  const displayLink = profile.link?.trim() || (isCanonicalOwner ? 'panaceamed.id' : '')
  const initials = initialsOf(displayName)

  const openEdit = () => {
    setDraft({
      name: displayName,
      username: usernameClean,
      bio: profile.bio ?? (isCanonicalOwner ? 'Health, Made Visible — Longitudinal AI-EMR, 3D Body Exposure & Preventive Longevity OS.' : ''),
      sex: profile.sex,
      location: profile.location,
      profession: clinicalCategory,
      link: displayLink,
      avatar: profile.avatar,
    })
    setFieldErrors({})
    setTouchedFields({})
    setEditing(true)
  }

  const editValidation = useMemo(
    () => ({
      name: sanitizeDisplayName(draft.name),
      username: sanitizeUsername(draft.username),
      avatar: validateAvatarUrl(draft.avatar),
      sex: validateSexSelection(draft.sex),
      profession: validateProfileTextField(draft.profession, 'Clinical Title / Profession', 2, 80),
      location: validateProfileTextField(draft.location, 'Location', 2, 80),
      bio: validateProfileTextField(draft.bio, 'Bio', 5, 240),
      link: validateWebsiteLink(draft.link),
    }),
    [draft],
  )
  const isEditFormValid = useMemo(
    () => Object.values(editValidation).every((res) => res.ok),
    [editValidation],
  )
  const visibleErrorFor = (key: EditFieldKey, raw?: string): string | undefined => {
    if (fieldErrors[key]) return fieldErrors[key]
    const res = editValidation[key]
    if (res.ok) return undefined
    if (touchedFields[key] || Boolean(raw && raw.trim().length > 0)) return res.reason
    return undefined
  }
  const touchField = (key: EditFieldKey) =>
    setTouchedFields((prev) => (prev[key] ? prev : { ...prev, [key]: true }))

  const saveProfile = () => {
    if (savingRef.current) return
    if (busy) return
    const name = sanitizeDisplayName(draft.name)
    const username = sanitizeUsername(draft.username)
    if (!name.ok || !username.ok) {
      setFieldErrors({ name: name.ok ? undefined : name.reason, username: username.ok ? undefined : username.reason })
      setTouchedFields((prev) => ({ ...prev, name: true, username: true }))
      return
    }
    const avatar = validateAvatarUrl(draft.avatar)
    const sex = validateSexSelection(draft.sex)
    const profession = validateProfileTextField(draft.profession, 'Clinical Title / Profession', 2, 80)
    const location = validateProfileTextField(draft.location, 'Location', 2, 80)
    const bio = validateProfileTextField(draft.bio, 'Bio', 5, 240)
    const link = validateWebsiteLink(draft.link)
    if (!avatar.ok || !sex.ok || !profession.ok || !location.ok || !bio.ok || !link.ok) {
      setTouchedFields({
        name: true,
        username: true,
        avatar: true,
        sex: true,
        profession: true,
        location: true,
        bio: true,
        link: true,
      })
      setFieldErrors({
        avatar: avatar.ok ? undefined : avatar.reason,
        sex: sex.ok ? undefined : sex.reason,
        profession: profession.ok ? undefined : profession.reason,
        location: location.ok ? undefined : location.reason,
        bio: bio.ok ? undefined : bio.reason,
        link: link.ok ? undefined : link.reason,
      })
      return
    }
    savingRef.current = true
    setFieldErrors({})
    const cleaned: ProfileEdit = {
      ...draft,
      name: name.value,
      username: username.value,
      avatar: avatar.value || undefined,
      sex: sex.value as 'L' | 'P' | '-',
      profession: profession.value,
      location: location.value,
      bio: bio.value,
      link: link.value,
    }
    updateProfile(email, cleaned)
    try {
      const ev = buildNeonOutboxEvent({
        profileKey: cleaned.username || usernameClean,
        entityType: 'panacea_profiles',
        payload: {
          fullName: cleaned.name,
          username: cleaned.username,
          clinicalTitle: cleaned.profession || '',
          bio: cleaned.bio || '',
          website: cleaned.link || '',
        },
        createdAtIso: new Date().toISOString(),
      })
      const existing = JSON.parse(localStorage.getItem(NEON_OUTBOX_KEY) || '[]')
      const next = Array.isArray(existing) ? [ev, ...existing].slice(0, 40) : [ev]
      localStorage.setItem(NEON_OUTBOX_KEY, JSON.stringify(next))
      setShareNote(`Profile saved & queued for Neon sync (${ev.eventId}).`)
    } catch {
      setShareNote('Profile saved locally.')
    }
    savingRef.current = false
    setEditing(false)
  }

  const shareProfile = async () => {
    const shareUrl = `https://panaceamed.id/#/profile?u=${encodeURIComponent(usernameClean)}`
    const shareText = `${displayName} (${handle}) · PanaceaMed.id`
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: displayName, text: shareText, url: shareUrl })
        setShareNote('Profile shared.')
        return
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl)
        setShareNote(`Profile link copied: ${shareUrl}`)
        return
      }
    } catch { /* user cancelled share */ }
    setShareNote(`Share link: ${shareUrl}`)
  }

  const pickAvatar = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const dataUrl = await readAsDataUrl(await compressImage(file, 512, 0.85))
      setDraft((d) => ({ ...d, avatar: dataUrl }))
    } catch { /* ignore */ }
    setBusy(false)
  }
  const normalizeUrl = (u?: string) => (!u ? '' : /^https?:\/\//.test(u) ? u : `https://${u}`)

  const mine = state.posts.filter((p) => p.authorEmail === email)
  const collections = useMemo(() => ({
    posts: mine.filter((p) => !p.archived && !p.locked),
    locked: mine.filter((p) => p.locked && !p.archived),
    archive: mine.filter((p) => p.archived),
    reposts: state.posts.filter((p) => p.repostedByMe),
    saved: state.posts.filter((p) => p.bookmarkedByMe),
    liked: state.posts.filter((p) => p.likedByMe),
  }), [state.posts, email])

  const totalLikes = mine.reduce((s, p) => s + p.likes, 0)
  const list = collections[tab]

  return (
    <div className="mx-auto w-full max-w-[1580px] space-y-4 pb-10">
      {/* Split Menu ala Apple: Profile (1 layar bersih) | Body & Clinical (penuh) | Posts (koleksi) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Profile views"
          className="inline-flex rounded-full bg-slate-900/[0.055] p-1 dark:bg-white/[0.08]"
        >
          {(
            [
              { id: 'overview', label: 'Profile' },
              { id: 'body-clinical', label: 'My Body' },
              { id: 'posts', label: 'Posts' },
            ] as const
          ).map((item) => {
            const active = profileTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-pmd-native="true"
                onClick={() => setProfileTab(item.id)}
                className={`min-h-[44px] lg:min-h-[34px] cursor-pointer whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                    : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {profileTab === 'body-clinical' ? (
        <div className="w-full space-y-4">
          <PersonalBodyUnifiedSurface defaultFocus="anatomy" clinicalAccess="firewalled" shareable cameraCapture />
        </div>
      ) : profileTab === 'posts' ? (
        <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
          <aside aria-label="Collection summary" className="min-w-0 space-y-4 lg:col-span-4">
            <section className="pmd-surface-card p-5 text-slate-900 dark:text-white">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                Posts &amp; Collections
              </div>
              <h2 className="mt-1 truncate text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                {displayName}
              </h2>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">{handle}</div>

              <div className="pmd-surface-grouped mt-4 grid grid-cols-3 gap-2 p-2.5 text-center">
                <div className="rounded-xl bg-white/80 px-2 py-2 dark:bg-white/[0.04]">
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {collections.posts.length}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Posts</div>
                </div>
                <div className="rounded-xl bg-white/80 px-2 py-2 dark:bg-white/[0.04]">
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {totalLikes}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Likes</div>
                </div>
                <div className="rounded-xl bg-white/80 px-2 py-2 dark:bg-white/[0.04]">
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {collections.saved.length}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Saved</div>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-black/[0.08] bg-slate-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                <span className="font-semibold text-slate-800 dark:text-slate-100">Private tabs:</span>{' '}
                Locked, Saved, and Archive are visible only to your account.
              </div>

              <Link
                to="/feed"
                data-pmd-native="true"
                className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800 active:scale-[0.98]"
              >
                Open Social Feed →
              </Link>
            </section>
          </aside>

          <section aria-label="Profile collections" className="pmd-surface-card min-w-0 p-5 lg:col-span-8">
            <div className="sm:hidden">
              <SearchableSelect
                id="profile-collections-mobile"
                aria-label="Collection tab"
                searchPlaceholder="Search collection…"
                value={tab}
                onChange={(e) => setTab(e.target.value as Tab)}
                className="w-full rounded-xl border border-black/[0.08] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-slate-900 shadow-2xs dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
              >
                {TABS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} ({collections[t.id].length})
                  </option>
                ))}
              </SearchableSelect>
            </div>

            <div className="pmd-surface-grouped hidden gap-1 p-1 sm:grid sm:grid-cols-3 xl:grid-cols-6">
              {TABS.map((t) => {
                const active = tab === t.id
                const count = collections[t.id].length
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-pmd-native="true"
                    data-touch-compact="true"
                    onClick={() => setTab(t.id)}
                    aria-label={t.label}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-xs font-bold transition ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                        : 'bg-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <ProfileTabIcon tab={t.id} />
                    <span>{t.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active
                          ? 'bg-slate-100 text-slate-700 dark:bg-white/15 dark:text-slate-200'
                          : 'bg-black/[0.05] text-slate-500 dark:bg-white/10 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="mt-4">
              {list.length === 0 ? (
                <div className="pmd-surface-grouped flex min-h-[260px] flex-col items-center justify-center rounded-2xl p-8 text-center">
                  <div className="grid h-11 w-11 place-items-center rounded-2xl border border-black/10 bg-white text-slate-600 shadow-2xs dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-300">
                    <ProfileTabIcon tab={tab} />
                  </div>
                  <div className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                    {tab === 'posts' && 'No posts yet'}
                    {tab === 'locked' && 'No locked posts yet'}
                    {tab === 'reposts' && 'No reposts yet'}
                    {tab === 'saved' && 'Nothing saved yet'}
                    {tab === 'liked' && 'Nothing liked yet'}
                    {tab === 'archive' && 'Archive is empty'}
                  </div>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {tab === 'posts' && 'Share a workout, daily update, or milestone in Social Feed to display it here.'}
                    {tab === 'locked' && 'Locked posts remain private and are visible only to you.'}
                    {tab === 'reposts' && 'Posts you repost from Social Feed will collect here.'}
                    {tab === 'saved' && 'Bookmark posts in Social Feed to keep a private reference here.'}
                    {tab === 'liked' && 'Posts you appreciate in Social Feed will appear here.'}
                    {tab === 'archive' && 'Archived posts stay hidden from public views.'}
                  </p>
                  <Link
                    to="/feed"
                    data-pmd-native="true"
                    className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-full border border-black/12 bg-white px-4 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/15"
                  >
                    {tab === 'posts' ? 'Create Post in Feed →' : 'Browse Social Feed →'}
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {list.map((p) => <PostCard key={p.id} post={p} viewerEmail={email} viewerName={account.name} />)}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-5">
        <div className="min-w-0 space-y-4 lg:col-span-5 lg:col-start-1 lg:row-start-1">
          {/* Adaptive Profile Identity Card */}
          <section aria-label="Profile identity" className="pmd-surface-card p-5 text-slate-900 dark:text-white sm:p-6">
            <div className="flex items-start gap-4 sm:gap-5">
              <button
                type="button"
                data-pmd-native="true"
                onClick={openEdit}
                style={{ overflow: 'visible' }}
                className="relative h-20 w-20 shrink-0 cursor-pointer overflow-visible rounded-full border-0 bg-white p-[3px] ring-2 ring-emerald-500/40 dark:bg-neutral-900 sm:h-24 sm:w-24"
                aria-label="Change profile photo"
              >
                <span className="block h-full w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                  {profile.avatar
                    ? <img src={profile.avatar} alt="" className="h-full w-full rounded-full object-cover" />
                    : <span className="font-astro grid h-full w-full place-items-center rounded-full bg-emerald-100 text-xl font-black text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200 sm:text-2xl">{initials}</span>}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 right-0 z-10 grid h-7 w-7 place-items-center rounded-full border border-black/15 bg-white text-slate-800 shadow-md dark:border-white/25 dark:bg-neutral-800 dark:text-white"
                >
                  <AvatarCameraIcon />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">{displayName}</h1>
                    {verifiedClinician && (
                      <span className="font-astro-mono inline-flex items-center rounded-full border border-cyan-600/30 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:border-cyan-400/40 dark:bg-cyan-400/15 dark:text-cyan-200">
                        ✓ Verified
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <BatasKlaimKesehatan permukaan="care.profile" className="inline-block" />
                    <SurfaceGuide
                      summary="build your body once → keep it synced → share only when you choose"
                      steps={[
                        'Use My Body to orient your personal visual identity.',
                        'Open anatomy only when you want internal reference context.',
                        'Share exports are user-triggered and never automatic.',
                      ]}
                    />
                  </div>
                </div>
                <div className="font-astro-mono truncate text-xs text-slate-500 dark:text-slate-300">{handle}</div>

                {/* Clean 3-metric counter row */}
                <div className="mt-3 grid max-w-xs grid-cols-3 gap-2 text-left">
                  <div>
                    <div className="font-astro-mono text-sm font-black text-slate-900 dark:text-white">{collections.posts.length}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-300">Posts</div>
                  </div>
                  <div>
                    <div className="font-astro-mono text-sm font-black text-slate-900 dark:text-white">{state.patients.length || 1}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-300">Profiles</div>
                  </div>
                  <div>
                    <div className="font-astro-mono text-sm font-black text-slate-900 dark:text-white">{state.follows.length + totalLikes}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-300">Signals</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Category + Bio + Website Link */}
            <div className="mt-3 space-y-1">
              {clinicalCategory && <div className="text-xs font-bold text-cyan-800 dark:text-cyan-300">{clinicalCategory}</div>}
              {(profile.bio || isCanonicalOwner) && (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-200 sm:text-sm">
                  {profile.bio || 'Health, made visible.'}
                </p>
              )}
              {(profile.sex || profile.location) && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-300">
                  {profile.sex && <span>{SEX_LABEL[profile.sex]}</span>}
                  {profile.location && <span>{profile.location}</span>}
                </div>
              )}
              {displayLink && (
                <a href={normalizeUrl(displayLink)} target="_blank" rel="noopener noreferrer" className="font-astro-mono inline-block text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-300">
                  {displayLink} ↗
                </a>
              )}
            </div>

            {/* Action buttons: 1 primary CTA + 2 subtle secondary actions */}
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <button
                type="button"
                data-pmd-native="true"
                onClick={openEdit}
                className="pmd-btn-secondary flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-bold"
              >
                Edit profile
              </button>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => void shareProfile()}
                className="pmd-btn-secondary flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-bold"
              >
                Share profile
              </button>
              <button
                type="button"
                data-pmd-native="true"
                onClick={() => setQrOpen(true)}
                style={{ backgroundColor: '#047857', color: '#ffffff' }}
                className="col-span-2 flex min-h-[44px] items-center justify-center rounded-xl px-3 text-xs font-bold transition hover:opacity-95 sm:col-span-1"
              >
                One-Scan QR Pass
              </button>
            </div>
            {shareNote && <p className="font-astro-mono mt-2 text-[11px] text-emerald-700 dark:text-emerald-300">{shareNote}</p>}
          </section>

          {/* Apple Inset Grouped List — menggantikan tumpukan 3 kartu penuh tombol */}
          <section aria-label="Health and identity settings" className="pmd-surface-card overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            <Link
              to="/health-data"
              data-pmd-native="true"
              className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-slate-900 dark:text-white">Health Data</div>
                <div className="truncate text-[12px] text-slate-500 dark:text-slate-400">Add baseline vitals &amp; lab measurements</div>
              </div>
              <span aria-hidden className="text-sm font-semibold text-slate-400 dark:text-slate-500">›</span>
            </Link>

            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setFamilyOpen(true)}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-slate-900 dark:text-white">Family Profiles</div>
                <div className="truncate text-[12px] text-slate-500 dark:text-slate-400">
                  {state.patients.length} active · {activePatient.name}
                </div>
              </div>
              <span aria-hidden className="text-sm font-semibold text-slate-400 dark:text-slate-500">›</span>
            </button>

            <button
              type="button"
              data-pmd-native="true"
              onClick={() => setHudOpen(true)}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
            >
              <div className="min-w-0">
                <div className="text-[14px] font-semibold text-slate-900 dark:text-white">Digital Twin HUD</div>
                <div className="truncate text-[12px] text-slate-500 dark:text-slate-400">Morph calibration, 360° layers &amp; check-in token</div>
              </div>
              <span aria-hidden className="text-sm font-semibold text-slate-400 dark:text-slate-500">›</span>
            </button>
          </section>
        </div>

        {/* Mobile: My Body tepat di atas Log out. Desktop: kolom kanan 7-col bersih ~1 layar */}
        <div className="min-w-0 space-y-4 lg:col-span-7 lg:col-start-6 lg:row-start-1 lg:row-span-2">
          <PersonalBodyUnifiedSurface
            compact
            mode="overview"
            defaultFocus="identity"
            clinicalAccess="firewalled"
            onOpenFullBody={() => setProfileTab('body-clinical')}
            shareable
            cameraCapture
          />
        </div>

        {/* Log out: paling bawah di mobile & kolom kiri bawah di desktop */}
        <div className="min-w-0 lg:col-span-5 lg:col-start-1 lg:row-start-2">
          <ProfileLogoutButton onClick={doLogout} />
        </div>
      </div>
      )}

      {/* Modal Family Profiles (switch & tambah anggota keluarga tanpa memanjangkan halaman Overview) */}
      <AdaptiveDialog
        isOpen={familyOpen}
        onClose={() => setFamilyOpen(false)}
        title="Family Profiles"
        subtitle={`${state.patients.length} active ${state.patients.length === 1 ? 'profile' : 'profiles'}`}
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {state.patients.map((p) => {
              const active = p.id === activePatient.id
              return (
                <button
                  key={p.id}
                  type="button"
                  data-pmd-native="true"
                  aria-pressed={active}
                  onClick={() => setActivePatient(p.id)}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                    active
                      ? 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                      : 'border-black/10 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[.04] dark:text-slate-300'
                  }`}
                >
                  <div>{p.name}</div>
                  <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">MRN {p.mrn || p.id.slice(0, 8)} {active ? '· Aktif' : ''}</div>
                </button>
              )
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              const cleanName = famName.trim()
              if (cleanName.length < 2 || !famDob) return
              const newId = uid()
              addPatient({
                id: newId,
                name: cleanName,
                sex: famSex,
                dob: famDob,
                mrn: `FAM-${newId.slice(-6).toUpperCase()}`,
                heightCm: 0,
                weightKg: 0,
                allergies: famAllergies.split(',').map((s) => s.trim()).filter(Boolean),
                chronicConditions: [],
                riskFlags: [],
                avatarColor: '#00BF63',
              })
              setFamName('')
              setFamDob('')
              setFamAllergies('')
            }}
            className="grid grid-cols-1 gap-3 border-t border-black/10 pt-3.5 sm:grid-cols-2 dark:border-white/10"
          >
            <div className="text-xs font-bold text-slate-800 sm:col-span-2 dark:text-slate-100">+ Add Family Profile</div>
            <label className="block space-y-1 sm:col-span-2">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Full name <span aria-hidden className="text-rose-500">*</span>
              </span>
              <input
                value={famName}
                onChange={(e) => setFamName(e.target.value)}
                placeholder="Nama lengkap anggota keluarga"
                required
                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.04] dark:text-white"
              />
            </label>
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">Sex</span>
              <div
                role="radiogroup"
                aria-label="Jenis kelamin anggota keluarga"
                className="grid min-h-[44px] grid-cols-2 rounded-xl border border-black/10 bg-slate-100 p-1 dark:border-white/15 dark:bg-white/[.06]"
              >
                {([
                  { value: 'L', label: tr('Male') },
                  { value: 'P', label: tr('Female') },
                ] as const).map((opt) => {
                  const selected = famSex === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-pmd-native="true"
                      onClick={() => setFamSex(opt.value)}
                      className={`min-h-[34px] cursor-pointer rounded-lg text-xs font-bold transition ${
                        selected
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-neutral-800 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <label className="block space-y-1">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Date of birth <span aria-hidden className="text-rose-500">*</span>
              </span>
              <input
                value={famDob}
                onChange={(e) => setFamDob(e.target.value)}
                type="date"
                required
                aria-label="Tanggal lahir"
                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.04] dark:text-white"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">Allergies (optional)</span>
              <input
                value={famAllergies}
                onChange={(e) => setFamAllergies(e.target.value)}
                placeholder={tr('Recorded allergies (optional, comma-separated)')}
                className="min-h-[44px] w-full rounded-xl border border-black/10 bg-slate-50 px-3 text-xs text-slate-900 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-white/[.04] dark:text-white"
              />
            </label>
            <button
              type="submit"
              data-pmd-native="true"
              disabled={famName.trim().length < 2 || !famDob}
              style={{ backgroundColor: '#047857', color: '#ffffff' }}
              className="min-h-[44px] cursor-pointer rounded-xl px-4 text-xs font-bold transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45 sm:col-span-2"
            >
              {tr('Save profile')}
            </button>
          </form>
        </div>
      </AdaptiveDialog>

      {/* Modal Digital Twin HUD (full studio dark-unified 2-column bento agar rapi dan zero-scroll di desktop) */}
      <AdaptiveDialog
        isOpen={hudOpen}
        onClose={() => setHudOpen(false)}
        title="Digital Twin HUD"
        subtitle="Simulated morph calibration, 360° layers & check-in pass"
        maxWidth="full"
        darkSurface
        contentClassName="flex-1 overflow-y-auto p-3 sm:p-3.5"
      >
        <Suspense fallback={<p role="status" className="py-4 text-center text-xs text-slate-300">Loading Character HUD…</p>}>
          <GtaCharacterPersonaCard />
        </Suspense>
      </AdaptiveDialog>

      {/* Edit modal — portaled to <body> so it can't get trapped behind the
          mobile bottom nav's stacking context (see components/Portal.tsx) */}
      {editing && (
        <Portal>
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={(e) => { if (e.target === e.currentTarget) setEditing(false) }}>
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 text-slate-900 shadow-2xl dark:bg-neutral-900 dark:text-white sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-black">Edit Profile</h3>
              <button type="button" data-pmd-native="true" onClick={() => setEditing(false)} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"><IconX size={18} /></button>
            </div>

            {/* Photo */}
            <div className="mb-4 flex flex-col items-center gap-2">
              <button type="button" data-pmd-native="true" onClick={() => fileRef.current?.click()} disabled={busy} style={{ overflow: 'visible' }} className="relative h-24 w-24 cursor-pointer overflow-visible rounded-full bg-transparent p-0" aria-label="Upload photo">
                {draft.avatar
                  ? <img src={draft.avatar} alt="" className="h-24 w-24 rounded-full object-cover" />
                  : <span className="grid h-24 w-24 place-items-center rounded-full text-2xl font-black" style={{ backgroundColor: '#047857', color: '#ffffff' }}>{account.name.slice(0, 2).toUpperCase()}</span>}
                <span aria-hidden="true" className="absolute bottom-0 right-0 z-10 grid h-7 w-7 place-items-center rounded-full border border-black/15 bg-white text-slate-800 shadow-md dark:border-white/25 dark:bg-neutral-800 dark:text-white">
                  <AvatarCameraIcon />
                </span>
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{busy ? 'Uploading…' : 'Tap to change photo'}</span>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickAvatar(e.target.files?.[0])} />
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Full Name <span aria-hidden className="text-rose-500">*</span>
                </span>
                <input
                  value={draft.name ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, name: e.target.value })); setFieldErrors((x) => ({ ...x, name: undefined })); touchField('name') }}
                  onBlur={() => touchField('name')}
                  placeholder="Your name"
                  maxLength={80}
                  autoComplete="name"
                  required
                  aria-invalid={Boolean(visibleErrorFor('name', draft.name))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('name', draft.name) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('name', draft.name) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('name', draft.name)}</span>}
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Username <span aria-hidden className="text-rose-500">*</span>
                </span>
                <input
                  value={draft.username ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, username: e.target.value })); setFieldErrors((x) => ({ ...x, username: undefined })); touchField('username') }}
                  onBlur={() => touchField('username')}
                  placeholder="username (letters, numbers, . or _)"
                  maxLength={31}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  aria-invalid={Boolean(visibleErrorFor('username', draft.username))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('username', draft.username) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('username', draft.username) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('username', draft.username)}</span>}
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Avatar Photo URL (optional)</span>
                <input
                  type="url"
                  value={draft.avatar?.startsWith('data:') ? '' : (draft.avatar ?? '')}
                  onChange={(e) => { setDraft((d) => ({ ...d, avatar: e.target.value })); setFieldErrors((x) => ({ ...x, avatar: undefined })); touchField('avatar') }}
                  onBlur={() => touchField('avatar')}
                  placeholder="https://… or tap photo above to upload"
                  aria-invalid={Boolean(visibleErrorFor('avatar', draft.avatar?.startsWith('data:') ? '' : draft.avatar))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('avatar', draft.avatar?.startsWith('data:') ? '' : draft.avatar) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('avatar', draft.avatar?.startsWith('data:') ? '' : draft.avatar) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('avatar', draft.avatar?.startsWith('data:') ? '' : draft.avatar)}</span>}
              </label>

              <div className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Sex <span aria-hidden className="text-rose-500">*</span>
                </span>
                <div className="mt-1 flex gap-2" role="radiogroup" aria-label="Sex">
                  {(['L', 'P', '-'] as const).map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={draft.sex === s} data-pmd-native="true" onClick={() => { setDraft((d) => ({ ...d, sex: s })); setFieldErrors((x) => ({ ...x, sex: undefined })); touchField('sex') }}
                      style={draft.sex === s ? { backgroundColor: '#047857', color: '#ffffff' } : undefined}
                      className={`flex-1 cursor-pointer rounded-xl py-2 text-xs font-bold ${draft.sex === s ? '' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`}>{SEX_LABEL[s]}</button>
                  ))}
                </div>
                {visibleErrorFor('sex', draft.sex) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('sex', draft.sex)}</span>}
              </div>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Clinical Title / Profession <span aria-hidden className="text-rose-500">*</span>
                </span>
                <input
                  value={draft.profession ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, profession: e.target.value })); setFieldErrors((x) => ({ ...x, profession: undefined })); touchField('profession') }}
                  onBlur={() => touchField('profession')}
                  placeholder="Doctor · Digital Twin & Longevity"
                  maxLength={80}
                  required
                  aria-invalid={Boolean(visibleErrorFor('profession', draft.profession))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('profession', draft.profession) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('profession', draft.profession) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('profession', draft.profession)}</span>}
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Location <span aria-hidden className="text-rose-500">*</span>
                </span>
                <input
                  value={draft.location ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, location: e.target.value })); setFieldErrors((x) => ({ ...x, location: undefined })); touchField('location') }}
                  onBlur={() => touchField('location')}
                  placeholder="e.g. Jakarta"
                  maxLength={80}
                  required
                  aria-invalid={Boolean(visibleErrorFor('location', draft.location))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('location', draft.location) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('location', draft.location) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('location', draft.location)}</span>}
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Bio <span aria-hidden className="text-rose-500">*</span>
                </span>
                <textarea
                  value={draft.bio ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, bio: e.target.value })); setFieldErrors((x) => ({ ...x, bio: undefined })); touchField('bio') }}
                  onBlur={() => touchField('bio')}
                  placeholder="Tell us about yourself…"
                  maxLength={240}
                  required
                  aria-invalid={Boolean(visibleErrorFor('bio', draft.bio))}
                  className={`mt-1 min-h-[64px] w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('bio', draft.bio) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('bio', draft.bio) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('bio', draft.bio)}</span>}
              </label>

              <label className="block">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Website / Citation Link <span aria-hidden className="text-rose-500">*</span>
                </span>
                <input
                  type="url"
                  value={draft.link ?? ''}
                  onChange={(e) => { setDraft((d) => ({ ...d, link: e.target.value })); setFieldErrors((x) => ({ ...x, link: undefined })); touchField('link') }}
                  onBlur={() => touchField('link')}
                  placeholder="https://panaceamed.id"
                  required
                  aria-invalid={Boolean(visibleErrorFor('link', draft.link))}
                  className={`mt-1 w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none ${visibleErrorFor('link', draft.link) ? 'border-rose-500 focus:border-rose-600' : 'border-black/15 focus:border-emerald-600 dark:border-white/15'}`}
                />
                {visibleErrorFor('link', draft.link) && <span role="alert" className="mt-1 block text-[11px] font-semibold text-rose-600">{visibleErrorFor('link', draft.link)}</span>}
              </label>
            </div>

            {!isEditFormValid && (
              <p className="mt-4 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Complete all required fields (<span className="text-rose-500">*</span>) with valid values to enable Save.
              </p>
            )}
            <button
              type="button"
              data-pmd-native="true"
              onClick={saveProfile}
              disabled={!isEditFormValid || busy}
              style={{ backgroundColor: '#047857', color: '#ffffff' }}
              className="mt-3 w-full cursor-pointer rounded-2xl py-3 text-base font-bold transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy ? 'Uploading photo…' : 'Save Profile'}
            </button>
          </div>
        </div>
        </Portal>
      )}

      {qrOpen && (
        <Suspense fallback={null}>
          <QrHealthPassModal open initialTab="qr" onClose={() => setQrOpen(false)} />
        </Suspense>
      )}
    </div>
  )
}

function AvatarCameraIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}

function ProfileLogoutButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      data-pmd-native="true"
      onClick={onClick}
      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-50 py-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
    >
      <IconLogout size={16} />
      <span>{tr('Log out')}</span>
    </button>
  )
}
