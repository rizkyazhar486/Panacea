import { useState } from 'react'
import registerJson from '../../../governance/SECURITY_CONTROL_REGISTER.json' with { type: 'json' }
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { LiveAttack } from '../../components/trust/LiveAttack'
import { DATA_PATH, LAWS, NEXT_STEPS, SOURCES, controlsByStatus, plainControl, type Control, type ControlStatus, type Say } from '../../domains/trust'
import { getLang } from '../../lib/i18n'
import { useStore } from '../../lib/store'
import { useBahasa } from '../../lib/useBahasa'

const GROUPS = controlsByStatus(registerJson.controls as Control[])
/** What a patient asks first; everything else is for the hospital view. */
const FOR_EVERYONE = ['SEC-AC-02', 'SEC-AC-03', 'SEC-AUD-01', 'SEC-AI-02']

const STATUS: Record<ControlStatus, { mark: string; color: string; name: Say }> = {
  enforced: { mark: '✓', color: '#15803d', name: { id: 'Sudah jalan', en: 'Working' } },
  partial: { mark: '◐', color: '#b45309', name: { id: 'Sebagian', en: 'Partly' } },
  missing: { mark: '✕', color: '#b91c1c', name: { id: 'Belum ada', en: 'Not yet' } },
}
const ORDER: readonly ControlStatus[] = ['enforced', 'partial', 'missing']

const ICON: Record<(typeof DATA_PATH)[number]['icon'], string> = {
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM11 18h2',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3ZM9 12l2 2 4-4',
  store: 'M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0V6ZM4 6c0 2 16 2 16 0M4 12c0 2 16 2 16 0',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Z',
}

/** The shared letterhead is fixed and covers the top of every page after the first. */
const PRINT = '@media print{.print-letterhead{position:static!important}body{padding-top:0!important}[data-pmd-assistive]{display:none!important}li{break-inside:avoid}}'

const box = { border: '1px solid var(--border-subtle, rgba(120,130,140,.3))', borderRadius: 16, padding: 16 } as const
const heading = { margin: '0 0 12px', color: 'var(--text-primary)' } as const
const body = { margin: 0, color: 'var(--text-secondary)' } as const

/** How the OS keeps data safe: one picture for everyone, and the proof and open work for a hospital. */
export function Architecture() {
  useBahasa()
  const lang = getLang() === 'id' ? 'id' : 'en'
  const t = (say: Say) => say[lang]
  const { account } = useStore()
  const mayShowHospital = Boolean(account?.isOwner || account?.role === 'owner' || account?.role === 'admin')
  const [hospital, setHospital] = useState(false)
  const [step, setStep] = useState(2)
  const all = ORDER.flatMap((status) => GROUPS[status].map((control) => ({ control, status })))
  const shown = hospital ? all : all.filter(({ control }) => FOR_EVERYONE.includes(control.id))
  const total = all.length

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 pb-28" data-pmd-unclamped="true" data-pmd-liquid="off">
      <style>{PRINT}</style>
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ ...heading, marginBottom: 4 }}>{t({ id: 'Bagaimana data Anda dijaga', en: 'How your data is kept safe' })}</h1>
        <BatasKlaimKesehatan permukaan="care.cdss-architecture" />
      </div>

      {mayShowHospital && (
        <div className="flex flex-wrap gap-2 print:hidden">
          {[false, true].map((value) => (
            <button key={String(value)} type="button" data-pmd-native="true" aria-pressed={hospital === value} onClick={() => setHospital(value)} className="min-h-[48px] rounded-xl px-4 text-base font-bold"
              style={hospital === value ? { background: '#15803d', color: '#fff' } : { background: 'transparent', color: 'var(--text-primary)', border: '1px solid currentColor' }}>
              {value ? t({ id: 'Untuk rumah sakit', en: 'For hospitals' }) : t({ id: 'Untuk semua orang', en: 'For everyone' })}
            </button>
          ))}
          <button type="button" data-pmd-native="true" onClick={() => window.print()} className="min-h-[48px] px-3 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{t({ id: 'Cetak atau simpan PDF', en: 'Print or save PDF' })}</button>
        </div>
      )}

      {mayShowHospital && <LiveAttack lang={lang} owner={Boolean(account?.isOwner)} />}

      <section style={box} aria-labelledby="path-title">
        <h2 id="path-title" className="text-lg font-bold" style={heading}>{t({ id: 'Perjalanan data', en: 'Where data goes' })}</h2>
        <div className="flex items-start" style={{ gap: 2 }}>
          {DATA_PATH.map((place, index) => (
            <button key={place.icon} type="button" data-pmd-native="true" aria-pressed={step === index} onClick={() => setStep(index)} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center" style={{ background: 'transparent', color: 'var(--text-primary)', padding: '4px 0' }}>
              <span className="grid place-items-center" style={{ width: 52, height: 52, borderRadius: 16, background: step === index ? '#15803d' : 'transparent', color: step === index ? '#fff' : 'inherit', border: `2px ${place.icon === 'spark' ? 'dashed' : 'solid'} ${step === index ? '#15803d' : 'currentColor'}` }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[place.icon]} /></svg>
              </span>
              <span className="text-xs font-bold" style={{ overflowWrap: 'anywhere' }}>{t(place.name)}</span>
            </button>
          ))}
        </div>
        <div aria-live="polite" className="mt-3">
          <p className="text-base font-bold" style={{ ...body, color: 'var(--text-primary)' }}>{t(DATA_PATH[step].name)} · {t(DATA_PATH[step].host)}</p>
          <p className="text-base" style={body}>{t(DATA_PATH[step].text)}</p>
        </div>
      </section>

      <section style={box} aria-labelledby="guard-title">
        <h2 id="guard-title" className="text-lg font-bold" style={heading}>{hospital ? t({ id: `${total} penjaga keamanan`, en: `${total} safety controls` }) : t({ id: 'Yang sudah kami pasang', en: 'What is in place' })}</h2>
        {hospital && (
          <>
            <div className="flex overflow-hidden" style={{ height: 14, borderRadius: 7, gap: 2 }} aria-hidden="true">
              {ORDER.map((status) => <span key={status} style={{ flex: GROUPS[status].length, background: STATUS[status].color }} />)}
            </div>
            <div className="text-sm font-semibold" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: 8, color: 'var(--text-primary)' }}>
              {ORDER.map((status) => <span key={status}><span aria-hidden="true">{STATUS[status].mark}</span> {t(STATUS[status].name)} {GROUPS[status].length}</span>)}
            </div>
          </>
        )}
        <ul className="mt-2 space-y-3" style={{ listStyle: 'none', padding: 0, marginBottom: 0 }}>
          {shown.map(({ control, status }) => (
            <li key={control.id} style={{ marginTop: 12 }}><div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <span role="img" aria-label={t(STATUS[status].name)} className="grid shrink-0 place-items-center text-sm font-bold" style={{ width: 26, height: 26, borderRadius: 13, background: STATUS[status].color, color: '#fff' }}>{STATUS[status].mark}</span>
              <span className="min-w-0 text-base" style={{ color: 'var(--text-primary)' }}>
                {t(plainControl(control))}
                {hospital && <span className="block text-xs" style={{ color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>{control.id} · {control.tests?.[0] ?? control.evidence?.[0] ?? t({ id: 'belum ada bukti uji', en: 'no test evidence yet' })}</span>}
              </span>
            </div></li>
          ))}
        </ul>
        {!hospital && <p className="text-base" style={{ ...body, marginTop: 16 }}>{t({ id: 'Yang belum: pemilik platform masih bisa membuka rekam medis, dan setiap pembukaan tercatat.', en: 'Not yet: the platform owner can still open medical records, and each access is logged.' })}</p>}
        {hospital && <p className="text-xs" style={{ ...body, marginTop: 16 }}>{t({ id: `Penilaian sendiri per ${registerJson.asOf}, bukan sertifikat.`, en: `Self-assessment as of ${registerJson.asOf}, not a certificate.` })}</p>}
      </section>

      {hospital && (
        <>
          <section style={box} aria-labelledby="next-title">
            <h2 id="next-title" className="text-lg font-bold" style={heading}>{t({ id: 'Harus beres sebelum memakai data pasien rumah sakit', en: 'To finish before using a hospital’s patient data' })}</h2>
            <ol className="space-y-3" style={{ margin: 0, paddingLeft: 24, color: 'var(--text-primary)', listStyle: 'decimal' }}>
              {NEXT_STEPS.map((item) => <li key={item.title.en} className="text-base">{t(item.title)}<span className="block text-sm" style={{ color: 'var(--text-secondary)' }}>{t(item.who)}</span></li>)}
            </ol>
          </section>
          <section style={box} aria-labelledby="law-title">
            <h2 id="law-title" className="text-lg font-bold" style={heading}>{t({ id: 'Aturan yang berlaku', en: 'Rules that apply' })}</h2>
            <ul className="space-y-3" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {LAWS.map((law) => <li key={law.name} className="text-base" style={{ ...body, marginTop: 12 }}><a href={law.url} target="_blank" rel="noreferrer" className="font-bold underline" style={{ color: 'var(--text-primary)' }}>{law.name}</a><span className="block">{t(law.text)}</span></li>)}
            </ul>
            <p className="text-xs" style={{ ...body, marginTop: 12 }}>{t({ id: 'Ringkasan, bukan nasihat hukum. Pastikan dengan pengacara.', en: 'A summary, not legal advice. Confirm with a lawyer.' })}</p>
          </section>
        </>
      )}

      <section style={box} aria-labelledby="source-title">
        <h2 id="source-title" className="text-lg font-bold" style={heading}>{t({ id: 'Dari mana gambar tubuhnya', en: 'Where the body images come from' })}</h2>
        <ul className="space-y-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {SOURCES.map((source) => <li key={source.name} className="text-base" style={body}>{t(source.text)}: <a href={source.url} target="_blank" rel="noreferrer" className="font-semibold underline" style={{ color: 'var(--text-primary)' }}>{source.name}</a> ({source.licence})</li>)}
        </ul>
      </section>
    </div>
  )
}
