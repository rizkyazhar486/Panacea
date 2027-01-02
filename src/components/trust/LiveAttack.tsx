import { useState } from 'react'
import { ATTACKS, attempt, type Say, type Verdict } from '../../domains/trust'
import { API_BASE, api, backendEnabled } from '../../lib/api'

type Result = Awaited<ReturnType<typeof attempt>>
const VERDICT: Record<Verdict, { mark: string; color: string; name: Say }> = {
  blocked: { mark: '✓', color: '#4ade80', name: { id: 'DITOLAK', en: 'REFUSED' } },
  leaked: { mark: '!', color: '#f87171', name: { id: 'BOCOR', en: 'LEAKED' } },
  unanswered: { mark: '?', color: '#fbbf24', name: { id: 'TIDAK TERJAWAB', en: 'NO ANSWER' } },
}

/** The app attacks its own server in front of the client and shows the server's real answers. */
export function LiveAttack({ lang, owner }: { lang: 'id' | 'en'; owner: boolean }) {
  const t = (say: Say) => say[lang]
  const [results, setResults] = useState<Record<string, Result>>({})
  const [running, setRunning] = useState<string | null>(null)
  const [chain, setChain] = useState<{ ok: boolean; diperiksa: number } | 'failed' | null>(null)
  const done = Object.values(results)
  const blocked = done.filter((result) => result.verdict === 'blocked').length

  async function attack() {
    setResults({}); setChain(null)
    for (const one of ATTACKS) {
      setRunning(one.id)
      const result = await attempt(one, API_BASE)
      setResults((before) => ({ ...before, [one.id]: result }))
    }
    if (owner) { setRunning('chain'); await api.verifyAudit().then(setChain, () => setChain('failed')) }
    setRunning(null)
  }

  const finished = !running && done.length === ATTACKS.length
  return (
    <section aria-labelledby="attack-title" style={{ borderRadius: 16, padding: 20, background: '#0b1016', color: '#fff' }}>
      <h2 id="attack-title" className="text-xl font-bold" style={{ margin: 0, color: '#fff' }}>
        {finished ? t({ id: `${blocked} dari ${ATTACKS.length} serangan ditolak`, en: `${blocked} of ${ATTACKS.length} attacks refused` }) : t({ id: 'Coba bobol aplikasi ini', en: 'Try to break in' })}
      </h2>
      <p className="text-base" style={{ margin: '4px 0 16px', color: '#cbd5e1' }}>{t({ id: 'Serangan sungguhan ke server kami sendiri, sekarang juga.', en: 'Real attacks on our own server, right now.' })}</p>
      <button type="button" data-pmd-native="true" disabled={!backendEnabled || running !== null} onClick={() => void attack()} className="w-full text-lg font-bold" style={{ minHeight: 56, borderRadius: 12, background: running ? '#334155' : '#b91c1c', color: '#fff' }}>
        {!backendEnabled ? t({ id: 'Server tidak tersambung', en: 'No server connected' }) : running ? t({ id: 'Menyerang…', en: 'Attacking…' }) : finished ? t({ id: 'Serang lagi', en: 'Attack again' }) : t({ id: 'Serang sekarang', en: 'Attack now' })}
      </button>
      <ul aria-live="polite" style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
        {ATTACKS.map((one) => {
          const result = results[one.id]
          const look = result && VERDICT[result.verdict]
          return (
            <li key={one.id} style={{ padding: '10px 0', borderTop: '1px solid #1e293b' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="min-w-0 flex-1 text-base">{t(one.title)}</span>
                <span className="text-right text-sm font-bold" style={{ color: look?.color ?? '#94a3b8', whiteSpace: 'nowrap' }}>
                  {look ? `${look.mark} ${t(look.name)}` : running === one.id ? '…' : ''}
                  {result && <span className="block text-xs font-normal" style={{ color: '#94a3b8' }}>{result.status ?? '–'} · {result.ms} ms</span>}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      {chain && (
        <p role="status" className="text-base font-bold" style={{ margin: '12px 0 0', color: chain !== 'failed' && chain.ok ? '#4ade80' : '#fbbf24' }}>
          {chain === 'failed'
            ? t({ id: 'Catatan akses tidak bisa diperiksa sekarang', en: 'The access log cannot be checked right now' })
            : chain.ok
              ? t({ id: `${chain.diperiksa} catatan akses diperiksa, tidak ada yang diubah`, en: `${chain.diperiksa} access entries checked, none altered` })
              : t({ id: 'Catatan akses pernah diubah. Periksa sekarang.', en: 'The access log was altered. Investigate now.' })}
        </p>
      )}
    </section>
  )
}
