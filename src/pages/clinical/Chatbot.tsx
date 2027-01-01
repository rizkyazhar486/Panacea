import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { simpanTeks } from '../../lib/unduh'
import { hariIni } from '../../lib/tanggal'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore, uid } from '../../lib/store'
import { ASK_SESSION_KEY, askDraftBuffer, askDraftScope, currentAskDraftSession, removeLegacyAskDraft } from '../../shared/hooks/askPanaceaDraft'
import { Card, Button, Badge } from '../../components/ui'
import { IconSend, IconSparkle, IconChat } from '../../components/icons'
import { LogoMark } from '../../components/Logo'
import { ThinkingOrb } from '../../components/ThinkingOrb'
import { sendChat, draftEMR, aiAvailable, type PatientContext } from '../../lib/ai'
import { api, backendEnabled } from '../../lib/api'
import { compressImage, readAsDataUrl } from '../../lib/upload'
import { Portal } from '../../components/Portal'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { clinicalClaimDisclosure, clinicalClaimLabel, clinicalClaimMaturity } from '../../lib/clinicalClaimMaturity'
import type { ChatMessage, EMRRecord, PlanItem } from '../../lib/types'
import { AI_EDUCATION_LABEL, fileAnalysisMessage, uploadChatLine, uploadVisionPrompt } from '../../lib/governance/aiUploadLabel'
import { bacaRiwayatTranskrip, hitungSalinanLama, modeRumahSakit, pastikanEksporLokalDiizinkan, simpanRiwayatTranskrip, type SesiTranskrip } from '../../lib/governance/transkripKlinisBrowser'

type ChatSession = SesiTranskrip
// Riwayat dan ekspor lewat kebijakan transkrip: di mode RS keduanya tidak menyentuh peramban.
const getHistory = bacaRiwayatTranskrip
const saveHistory = simpanRiwayatTranskrip
function makeTitle(msgs: ChatMessage[]): string { const f = msgs.find(m => m.role === 'user'); return f ? (f.content.length > 50 ? f.content.slice(0, 50) + '…' : f.content) : 'New conversation' }
function groupByDate(sessions: ChatSession[]) {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), yesterday = today - 864e5
  const g: { label: string; items: ChatSession[] }[] = []
  const t = sessions.filter(s => new Date(s.createdAt).getTime() >= today)
  const y = sessions.filter(s => { const d = new Date(s.createdAt).getTime(); return d >= yesterday && d < today })
  const o = sessions.filter(s => new Date(s.createdAt).getTime() < yesterday)
  if (t.length) g.push({ label: 'Today', items: t })
  if (y.length) g.push({ label: 'Yesterday', items: y })
  if (o.length) g.push({ label: 'Older', items: o })
  return g
}

function Inline({ text }: { text: string }) {
  const parts: any[] = []
  const re = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|\[(.+?)\]\((.+?)\))/g
  let last = 0, m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    if (m[2]) parts.push(<strong key={m.index} className="font-bold">{m[2]}</strong>)
    else if (m[3]) parts.push(<em key={m.index}>{m[3]}</em>)
    else if (m[4]) parts.push(<code key={m.index} className="rounded bg-black/[.06] px-1.5 py-0.5 text-[13px] font-mono">{m[4]}</code>)
    else if (m[5]) {
      const url = m[6]
      const safe = /^https?:\/\//i.test(url)
      parts.push(<a key={m.index} href={safe ? url : '#'} target="_blank" rel="noopener noreferrer" className="text-brand underline">{m[5]}</a>)
    }
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}

function isTableBlock(lines: string[]): boolean {
  if (lines.length < 2) return false
  if (!lines[0].includes('|')) return false
  return lines.some(l => /^\|[\s\-:|]+\|$/.test(l.trim()))
}

function TableBlock({ lines }: { lines: string[] }) {
  const rows = lines.filter(l => l.trim()).map(l => l.split('|').map(c => c.trim()).filter((_: any, i: number, arr: any[]) => i > 0 && i < arr.length - 1))
  const sepIdx = lines.findIndex(l => /^\|[\s\-:|]+\|$/.test(l.trim()))
  if (sepIdx < 1) return null
  const headers = rows[sepIdx - 1]
  const body = rows.filter((_: any, i: number) => i !== sepIdx - 1 && i !== sepIdx)
  return (
    <div className="my-3 overflow-x-auto rounded-xl border border-black/5">
      <table className="w-full text-xs">
        <thead className="bg-brand/10">
          <tr>{headers.map((h: string, i: number) => <th key={i} className="whitespace-nowrap px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-brand-dark"><Inline text={h} /></th>)}</tr>
        </thead>
        <tbody>
          {body.map((row: string[], ri: number) => (
            <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-neutral-50/50'}>
              {row.map((cell: string, ci: number) => <td key={ci} className="border-t border-neutral-100 px-3 py-2 text-xs"><Inline text={cell} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function isCodeBlock(lines: string[]): { is: boolean; lang?: string } {
  const first = lines[0]?.trim()
  if (first?.startsWith('```')) return { is: true, lang: first.slice(3).trim() || undefined }
  return { is: false }
}

function RenderContent({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/)
  const elements: any[] = []

  for (let bi = 0; bi < blocks.length; bi++) {
    const block = blocks[bi]
    const lines = block.split('\n')

    const cb = isCodeBlock(lines)
    if (cb.is) {
      const endIdx = lines.findIndex((l: string, i: number) => i > 0 && l.trim() === '```')
      const codeLines = endIdx === -1 ? lines.slice(1) : lines.slice(1, endIdx)
      elements.push(
        <pre key={bi} className="my-2 overflow-x-auto rounded-xl bg-ink p-3 text-xs leading-relaxed text-white">
          <code>{codeLines.join('\n')}</code>
        </pre>
      )
      continue
    }

    if (isTableBlock(lines)) {
      elements.push(<TableBlock key={bi} lines={lines} />)
      continue
    }

    const listItems: string[] = []
    const listType = lines[0]?.match(/^[\s]*[-*]\s/) ? 'ul' : lines[0]?.match(/^[\s]*\d+\.\s/) ? 'ol' : null
    if (listType) {
      for (const l of lines) {
        const m = l.match(/^[\s]*[-*]\s(.*)$/) || l.match(/^[\s]*\d+\.\s(.*)$/)
        if (m) listItems.push(m[1])
      }
      if (listType === 'ul') {
        elements.push(<ul key={bi} className="my-1.5 ml-4 list-disc space-y-0.5 text-sm">{listItems.map((li: string, i: number) => <li key={i}><Inline text={li} /></li>)}</ul>)
      } else {
        elements.push(<ol key={bi} className="my-1.5 ml-4 list-decimal space-y-0.5 text-sm">{listItems.map((li: string, i: number) => <li key={i}><Inline text={li} /></li>)}</ol>)
      }
      continue
    }

    const hMatch = lines[0]?.match(/^(#{1,3})\s+(.+)/)
    if (hMatch && lines.length <= 2) {
      const lvl = hMatch[1].length
      const cls = lvl === 1 ? 'my-2 text-base font-bold' : lvl === 2 ? 'my-2 text-[15px] font-bold' : 'my-1.5 text-sm font-bold'
      elements.push(<h3 key={bi} className={cls}><Inline text={hMatch[2]} /></h3>)
      continue
    }

    if (lines.every(l => /^>\s?/.test(l))) {
      elements.push(
        <blockquote key={bi} className="my-2 border-l-[3px] border-brand/30 pl-3 italic text-neutral-600">
          {lines.map((l: string, i: number) => <p key={i} className="text-sm"><Inline text={l.replace(/^>\s?/, '')} /></p>)}
        </blockquote>
      )
      continue
    }

    elements.push(
      <p key={bi} className="my-1.5 text-sm leading-relaxed">
        {block.split('\n').map((line: string, li: number) => (
          <span key={li}>{li > 0 && <br />}<Inline text={line} /></span>
        ))}
      </p>
    )
  }

  return <>{elements}</>
}

function ctxOf(store: ReturnType<typeof useStore>): PatientContext {
  const p = store.activePatient
  const vitals = store.state.vitals[p.id] ?? []
  return { patient: p, latestVitals: vitals[vitals.length - 1], supportive: store.state.supportive[p.id] ?? [] }
}

function autoObjective(messages: ChatMessage[], latest?: PatientContext['latestVitals']): string {
  const lines: string[] = []
  if (latest) { lines.push(`[Auto-vital] BP ${latest.systolic}/${latest.diastolic} mmHg · Pulse ${latest.heartRate}/min · RR ${latest.respRate}/min · Temp ${latest.tempC}°C · SpO₂ ${latest.spo2}%` + (latest.glucose ? ` · Blood glucose ${latest.glucose} mg/dL` : '')) }
  const re = /[^.!?\n]*\b(\d{2,3}\/\d{2,3}|\d+(?:[.,]\d+)?\s?(?:mmhg|mg\/dl|°c|celsius|kg|cm|%|x\/menit|bpm|mmol))\b[^.!?\n]*/gi
  const seen = new Set<string>()
  for (const m of messages) { if (m.role !== 'user') continue; const found = m.content.match(re); if (found) found.forEach((f) => seen.add(f.trim())) }
  seen.forEach((l) => lines.push(`[Auto-Objective] ${l}`))
  return lines.join('\n')
}

const EMPTY_CHAT: ChatMessage[] = []

const QUICK_REPLIES = ['Explain in more detail', 'Provide alternative management options', 'What supporting tests are recommended?', 'What red flags should I watch for?']

/** `embedded`: rendered inside the floating Eden panel, so it fills the panel instead of the page. */
export function Chatbot({ embedded = false }: { embedded?: boolean } = {}) {
  const store = useStore()
  const { state, activePatient, setChat, saveRecord } = store
  const nav = useNavigate()
  const messages = state.chats[activePatient.id] ?? EMPTY_CHAT
  const [input, setInput] = useState('')
  const location = useLocation()
  const askScope = askDraftScope(store.account, activePatient.id)
  const [history, setHistory] = useState<ChatSession[] | null>(null)
  const priorAskScope = useRef(askScope)
  useLayoutEffect(() => {
    if (priorAskScope.current !== askScope) {
      priorAskScope.current = askScope
      setInput('')
    }
    removeLegacyAskDraft()
    // The embedded Eden panel is not the routed destination.
    if (embedded || location.pathname !== '/chatbot') return
    if (!currentAskDraftSession(askScope)) { askDraftBuffer.clear(); setInput(''); return }
    askDraftBuffer.discardForScope(askScope)
    const nonce = location.state?.askDraftId
    if (typeof nonce !== 'string') return
    const pending = askDraftBuffer.take(askScope, nonce)
    // StrictMode may run this effect again; an empty buffer never erases the draft.
    if (pending !== null) setInput(pending)
  }, [askScope, embedded, location.key, location.pathname, location.state])
  useLayoutEffect(() => {
    const onSessionChange = (event: StorageEvent) => {
      if (event.key !== ASK_SESSION_KEY && event.key !== null) return
      if (!currentAskDraftSession(askScope)) { askDraftBuffer.clear(); setInput(''); setHistory(null) }
    }
    window.addEventListener('storage', onSessionChange)
    return () => window.removeEventListener('storage', onSessionChange)
  }, [askScope])
  const [busy, setBusy] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [error, setError] = useState('')
  const [consulting, setConsulting] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceOut, setVoiceOut] = useState(false)
  const [showAttach, setShowAttach] = useState(false)
  const recogRef = useRef<any>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const attachRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [showScrollBtn, setShowScrollBtn] = useState(false)
  const [feedbackMap, setFeedbackMap] = useState<Record<string, 'up' | 'down'>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [price, setPrice] = useState(5)
  const [topup, setTopup] = useState(false)
  const rs = modeRumahSakit()
  const [salinanLama] = useState(() => (rs ? hitungSalinanLama() : 0))

  // Do not parse the transcript archive on startup. Drop any open archive
  // before painting a different patient or account.
  useLayoutEffect(() => { setHistory(null) }, [askScope, activePatient.id, rs])
  function openHistory() {
    if (!rs && currentAskDraftSession(askScope)) setHistory(getHistory(activePatient.id))
  }
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    // An empty or newly reset chat introduces the user at the top. Only
    // ongoing work or a conversation should follow the latest content.
    if (messages.length === 0 && !busy && !consulting) {
      el.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [activePatient.id, messages, busy, consulting])
  useEffect(() => { if (backendEnabled) api.health().then((h) => h.aiConsultPnc && setPrice(h.aiConsultPnc)).catch(() => {}) }, [])
  useEffect(() => { return () => { window.speechSynthesis?.cancel() } }, [])
  useEffect(() => {
    function clickOutside(e: MouseEvent) { if (showAttach && attachRef.current && !attachRef.current.contains(e.target as Node)) setShowAttach(false) }
    document.addEventListener('mousedown', clickOutside)
    return () => document.removeEventListener('mousedown', clickOutside)
  }, [showAttach])

  function handleScroll() { const el = scrollRef.current; if (!el) return; setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 120) }

  function speak(text: string) {
    if (!voiceOut || typeof window === 'undefined' || !window.speechSynthesis) return
    const clean = text.replace(/[*_#>`~]/g, '')
    const u = new SpeechSynthesisUtterance(clean); u.lang = 'en-US'; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u)
  }

  function toggleMic() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) { setError('Your browser does not support voice input. Try Chrome or Edge.'); return }
    if (listening) { recogRef.current?.stop(); return }
    setError('')
    const r = new SR(); r.lang = 'en-US'; r.interimResults = false; r.continuous = false
    r.onresult = (e: any) => setInput((p) => (p ? p + ' ' : '') + e.results[0][0].transcript)
    r.onend = () => setListening(false)
    r.onerror = (e: any) => {
      setListening(false)
      const msgs: Record<string, string> = {
        'not-allowed': 'Microphone access was denied. Allow mic permission in your browser settings and try again.',
        'permission-denied': 'Microphone access was denied. Allow mic permission in your browser settings and try again.',
        'no-speech': 'No speech detected. Try again and speak right after tapping the mic.',
        'audio-capture': 'No microphone was found on this device.',
        network: 'A network error interrupted voice recognition. Check your connection and try again.',
        aborted: '',
      }
      const text = msgs[e?.error] ?? 'Voice recording failed. Please try again.'
      if (text) setError(text)
    }
    recogRef.current = r; setListening(true)
    try { r.start() } catch { setListening(false); setError('Voice recording failed to start. Please try again.') }
  }

  async function analyzeImage(file?: File) {
    if (!file) return; setShowAttach(false); setAnalyzing(true); setError('')
    try {
      const dataUrl = await readAsDataUrl(await compressImage(file, 1280, 0.85))
      setChat(activePatient.id, [...messages, { id: uid(), role: 'user', content: uploadChatLine('image', file.type), at: new Date().toISOString() }])
      const r = await api.aiVision(dataUrl, 'Describe visible structures in this medical teaching image for education only. Describe only visible/objective features. Do not diagnose, stage, measure lesions, give a differential, or give treatment advice. Do not invent palpation findings, vital signs, laboratory values, lymph-node findings, or other unseen data. If the image is unclear, say so.')
      setChat(activePatient.id, (state.chats[activePatient.id] ?? messages).concat({ id: uid(), role: 'assistant', content: `🖼️ **Image description (educational draft)**\n\n${r.text}\n\n_Technical output — not clinician-reviewed or clinically validated._`, at: new Date().toISOString() }))
    } catch { setError('Failed to analyze the image.') } finally { setAnalyzing(false) }
  }

  async function uploadFile(file?: File) {
    if (!file) return; setShowAttach(false); setAnalyzing(true); setError('')
    try {
      const dataUrl = await readAsDataUrl(file)
      setChat(activePatient.id, [...messages, { id: uid(), role: 'user', content: uploadChatLine('file', file.type), at: new Date().toISOString() }])
      const r = await api.aiVision(dataUrl, uploadVisionPrompt(file.type))
      setChat(activePatient.id, (state.chats[activePatient.id] ?? messages).concat({ id: uid(), role: 'assistant', content: fileAnalysisMessage(r.text), at: new Date().toISOString() }))
    } catch { setError('Failed to analyze the file.') } finally { setAnalyzing(false) }
  }

  const consultKeyRef = useRef<{ sig: string; key: string } | null>(null)
  async function deepConsult() {
    if (consulting || messages.length === 0) return
    setConsulting(true); setError(''); setTopup(false)
    const payload = messages.map((m) => ({ role: m.role, content: m.content }))
    const sig = JSON.stringify(payload)
    let idemKey = consultKeyRef.current?.sig === sig ? consultKeyRef.current.key : ''
    if (!idemKey) {
      const bytes = new Uint8Array(12)
      crypto.getRandomValues(bytes)
      idemKey = `aic_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
      consultKeyRef.current = { sig, key: idemKey }
    }
    try {
      const r = await api.aiConsult(payload, idemKey)
      consultKeyRef.current = null
      store.syncWalletBalance(r.balance)
      setChat(activePatient.id, [...messages, { id: uid(), role: 'assistant', content: `🩺 **In-Depth Consultation** _(−${r.charged} PNC · ${r.balance} remaining)_\n\n${r.text}`, at: new Date().toISOString() }])
    } catch (e) {
      const m = String(e instanceof Error ? e.message : e)
      if (m.includes('insufficient_balance')) { consultKeyRef.current = null; setTopup(true) }
      else if (m.includes('consult_in_progress')) setError('An in-depth consultation is already in progress. Please wait a moment.')
      else if (m.includes('ai_consult_storage_unavailable')) setError('Consultation billing storage is temporarily unavailable. No PNC was charged.')
      else setError('Failed to run the in-depth consultation.')
    } finally { setConsulting(false) }
  }

  async function send() {
    const text = input.trim(); if (!text || busy) return; setError('')
    const userMsg: ChatMessage = { id: uid(), role: 'user', content: text, at: new Date().toISOString() }
    const next = [...messages, userMsg]; setChat(activePatient.id, next); setInput(''); setBusy(true)
    try { const reply = await sendChat(state.settings, next, ctxOf(store)); setChat(activePatient.id, [...next, { id: uid(), role: 'assistant', content: reply, at: new Date().toISOString() }]); speak(reply) }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to reach the AI.') } finally { setBusy(false) }
  }

  async function regenerate() {
    if (busy) return
    const lastAiIdx = [...messages].reverse().findIndex(m => m.role === 'assistant')
    if (lastAiIdx === -1) return
    const cutAt = messages.length - 1 - lastAiIdx; const context = messages.slice(0, cutAt)
    setChat(activePatient.id, context); setBusy(true); setError('')
    try { const reply = await sendChat(state.settings, context, ctxOf(store)); setChat(activePatient.id, [...context, { id: uid(), role: 'assistant', content: reply, at: new Date().toISOString() }]); speak(reply) }
    catch (e) { setError(e instanceof Error ? e.message : 'Failed to reach the AI.') } finally { setBusy(false) }
  }

  async function makeDraft() {
    if (drafting) return; setError(''); setDrafting(true)
    try {
      const d = await draftEMR(state.settings, messages, ctxOf(store)); const now = new Date().toISOString()
      const plan: PlanItem[] = d.draftPlan.map((pi) => ({ id: uid(), category: pi.category as PlanItem['category'], text: pi.text, source: 'AI', status: 'usulan' }))
      const existing = state.records[activePatient.id]
      const record: EMRRecord = {
        id: existing?.id ?? uid(), patientId: activePatient.id, createdAt: existing?.createdAt ?? now, updatedAt: now,
        anamnesis: {
          keluhanUtama: d.keluhanUtama,
          rps: d.rps,
          rpd: d.rpd,
          rpk: d.rpk,
          riwayatKehamilan: d.riwayatKehamilan,
          riwayatPengobatan: d.riwayatPengobatan,
          riwayatAlergi: d.riwayatAlergi,
          riwayatTumbuhKembang: d.riwayatTumbuhKembang,
          riwayatNutrisi: d.riwayatNutrisi,
          riwayatImunisasi: d.riwayatImunisasi,
          riwayatSosialEkonomi: d.riwayatSosialEkonomi,
        },
        physicalExam: existing?.physicalExam ?? {
          general: '', vitalsNote: '', perSystem: '', doctorVerified: false,
        },
        aiExamDraft: {
          vitalsNote: autoObjective(messages, ctxOf(store).latestVitals),
          perSystem: d.suggestedExams.map((exam) => `• [AI SUGGESTION — NOT EXAMINED] ${exam.replace(/^AI SUGGESTION\s*[—:-]?\s*NOT EXAMINED\s*[—:-]?\s*/i, '')}`).join('\n'),
        },
        // Every AI-written field stays provenance-tagged as AI until a clinician
        // edits/verifies it; missing history is explicit rather than silently blank.
        asalIsian: { ...(existing?.asalIsian ?? {}),
          ...Object.fromEntries([
            'keluhanUtama', 'rps', 'rpd', 'rpk', 'riwayatKehamilan',
            'riwayatPengobatan', 'riwayatAlergi', 'riwayatTumbuhKembang',
            'riwayatNutrisi', 'riwayatImunisasi', 'riwayatSosialEkonomi',
          ].map((k) => [`anamnesis.${k}`, { asal: 'AI' as const }])),
        },
        anthropometry: d.anthropometry,
        labEkgInterpretation: d.labEkgInterpretation,
        supportive: d.supportive,
        problems: d.problems.map((pr) => ({ id: uid(), source: 'AI' as const, ...pr })),
        plan,
        prognosis: d.prognosis,
        references: d.references,
      }
      saveRecord(record); nav('/emr')
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to compose the draft.') } finally { setDrafting(false) }
  }

  function copyText(text: string, msgId: string) {
    const clean = text.replace(/[*_#>`~]/g, '')
    if (navigator.clipboard) navigator.clipboard.writeText(clean)
    else { const ta = document.createElement('textarea'); ta.value = clean; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta) }
    setCopiedId(msgId); setTimeout(() => setCopiedId(null), 2000)
  }

  function toggleFeedback(msgId: string, type: 'up' | 'down') {
    setFeedbackMap(prev => {
      const next = { ...prev }
      if (prev[msgId] === type) { delete next[msgId] } else { next[msgId] = type }
      return next
    })
  }

  function exportChat() {
    if (messages.length === 0) return
    try { pastikanEksporLokalDiizinkan() } catch (e) { setError((e as Error).message); return }
    let text = `Anamnesis Chat — ${activePatient.name}\nDate: ${new Date().toLocaleDateString('en-US')}\n${'═'.repeat(50)}\n\n`
    for (const m of messages) { const t = m.at ? new Date(m.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''; text += `[${t}] ${m.role === 'user' ? '👤 Patient' : '🤖 AI'}:\n${m.content.replace(/[*_#>`~]/g, '')}\n\n` }
    void simpanTeks(text, `chat-${activePatient.name}-${hariIni()}.txt`, 'text/plain;charset=utf-8', 'Chat transcript')
  }

  function startNewChat() {
    if (messages.length === 0) return
    const session: ChatSession = { id: uid(), title: makeTitle(messages), messages, createdAt: new Date().toISOString() }
    const updated = [session, ...getHistory(activePatient.id)]; saveHistory(activePatient.id, updated)
    setChat(activePatient.id, []); setHistory(null)
  }

  function loadSession(session: ChatSession) {
    if (!rs && currentAskDraftSession(askScope)) setChat(activePatient.id, session.messages)
    setHistory(null)
  }
  function deleteSession(sid: string, e: React.MouseEvent) {
    e.stopPropagation()
    if (rs || !currentAskDraftSession(askScope)) { setHistory(null); return }
    const updated = getHistory(activePatient.id).filter(s => s.id !== sid)
    saveHistory(activePatient.id, updated)
    setHistory(updated)
  }

  const keyed = aiAvailable()
  const lastMsgIsAi = messages.length > 0 && messages[messages.length - 1].role === 'assistant'

  return (
    <div className={embedded ? 'flex h-full min-h-0 flex-col' : 'flex h-[calc(100vh-140px)] min-h-[500px] flex-col'}>
      <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-snug text-amber-800">
        <span className="mt-0.5 shrink-0">⚕️</span>
        <span><b>Important:</b> This AI is <b>educational &amp; supportive</b>, not a replacement for a doctor. In an emergency, use <b>Emergency SOS</b> immediately.</span>
      </div>
      <BatasKlaimKesehatan permukaan="care.ai-chat" />
      {topup && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3 text-sm">
          <span className="text-accent">Insufficient PNC balance ({price} PNC).</span>
          <Button onClick={() => nav('/billing')} className="!px-4 !py-1.5 text-xs">Top up</Button>
        </div>
      )}

      <Card pad={false} className="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-black/5 px-5 py-3">
          <div className="flex items-center gap-2.5">
            {!rs && <button onClick={openHistory} title="Chat history" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-neutral-200 text-neutral-500 transition hover:border-brand hover:text-brand-dark">📜</button>}
            <IconChat className="text-brand" size={20} />
            <div>
              <div className="font-bold">Anamnesis Assistant</div>
              <div className="text-xs text-neutral-500">Educational interview draft — not a clinically validated Panacea decision</div>
              {rs && (
                <div className="text-xs text-neutral-600" data-testid="hospital-transcript-notice">
                  Hospital mode: this conversation is not saved in this browser and cannot be exported. Document in SOAP/EMR.
                  {salinanLama > 0 && ` Older copies for ${salinanLama} patient(s) remain on this browser; ask your administrator.`}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={keyed ? 'brand' : 'high'}>{keyed ? 'AI Active' : 'AI Limited'}</Badge>
            <Button variant="outline" onClick={startNewChat} disabled={messages.length === 0}>➕ New Chat</Button>
            {!rs && <Button variant="outline" onClick={exportChat} disabled={messages.length === 0}>📥 Export</Button>}
            {backendEnabled && (
              <Button variant="outline" onClick={deepConsult} disabled={consulting || messages.length === 0}>
                <IconSparkle size={16} />{consulting ? 'Analyzing…' : `${price} PNC`}
              </Button>
            )}
            {store.account?.role === 'dokter' ? (
              <Button onClick={makeDraft} disabled={drafting || messages.length === 0}>
                <IconSparkle size={16} />{drafting ? 'Composing…' : 'Compose AI-EMR Draft'}
              </Button>
            ) : (
              <Badge tone="neutral">Forwarded to physician</Badge>
            )}
          </div>
        </div>

        {/* Chat Area */}
        <div className="relative min-h-0 flex-1">
          <div ref={scrollRef} onScroll={handleScroll} className="h-full space-y-5 overflow-y-auto px-5 py-6">
            {messages.length === 0 && <Welcome name={activePatient.name} keyed={keyed} onPick={(s) => setInput(s)} />}
            {messages.map((m, idx) => {
              const isLastAi = m.role === 'assistant' && !messages.slice(idx + 1).some(mm => mm.role === 'assistant')
              return (<Bubble key={m.id} msg={m} isLastAi={isLastAi} copiedId={copiedId} feedback={feedbackMap[m.id]} onCopy={copyText} onFeedback={toggleFeedback} onRegenerate={regenerate} />)
            })}
            {busy && (
              <div className="flex items-center gap-2.5 text-sm text-neutral-500">
                <LogoMark size={22} />
                {/* Yang ditunggu di sini adalah jawaban yang panjang dan
                    bentuknya belum diketahui, jadi rangka tidak bisa menirunya;
                    inilah tempat orb, bukan pengganti rangka di tempat lain. */}
                <ThinkingOrb label="Reading your question" size={18} />
              </div>
            )}
          </div>
          {showScrollBtn && (
            <button
              onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })}
              className="absolute bottom-3 right-5 z-10 grid h-9 w-9 place-items-center rounded-full border border-neutral-200 bg-white text-neutral-500 shadow-lg transition hover:bg-brand hover:text-white"
              title="Scroll down"
            >
              ↓
            </button>
          )}
        </div>

        {/* Quick Replies */}
        {lastMsgIsAi && !busy && (
          <div className="shrink-0 flex flex-wrap gap-2 border-t border-black/5 px-5 py-2.5">
            {QUICK_REPLIES.map(q => (
              <button key={q} onClick={() => setInput(q)} className="rounded-full border border-black/5 bg-neutral-50 px-3 py-1.5 text-[11px] text-neutral-500 transition hover:border-brand hover:text-brand-dark">{q}</button>
            ))}
          </div>
        )}
        {error && (
          <div className="shrink-0 mx-5 mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-accent">{error}</div>
        )}

        {/* Input Bar */}
        <div className="shrink-0 border-t border-black/5 bg-white p-3">
          <div className="mx-auto flex max-w-3xl items-end gap-1.5 rounded-2xl border border-neutral-200 bg-neutral-50 px-3 py-2 shadow-sm focus-within:border-brand/40 focus-within:ring-2 focus-within:ring-brand/10 transition">
            {/* Tombol + */}
            <div className="relative" ref={attachRef}>
              <button
                onClick={() => setShowAttach(v => !v)}
                title="Attachment"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-lg font-bold text-neutral-500 transition hover:bg-neutral-200 hover:text-neutral-600"
              >
                +
              </button>
              {showAttach && (
                <div className="absolute bottom-12 left-0 z-20 w-56 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl">
                  <button
                    onClick={() => { setShowAttach(false); imageRef.current?.click() }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-neutral-700 transition hover:bg-neutral-50"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-50 text-base">🖼️</span>
                    <div>
                      <div className="font-medium">Upload Image</div>
                      <div className="text-[11px] text-neutral-500">JPG, PNG, etc.</div>
                    </div>
                  </button>
                  <button
                    onClick={() => { setShowAttach(false); fileRef.current?.click() }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-neutral-700 transition hover:bg-neutral-50"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-purple-50 text-base">📎</span>
                    <div>
                      <div className="font-medium">Upload File</div>
                      <div className="text-[11px] text-neutral-500">PDF, DOCX, etc.</div>
                    </div>
                  </button>
                </div>
              )}
              <input ref={imageRef} type="file" accept="image/*" className="hidden" disabled={analyzing} onChange={(e) => analyzeImage(e.target.files?.[0])} />
              <input ref={fileRef} type="file" className="hidden" disabled={analyzing} onChange={(e) => uploadFile(e.target.files?.[0])} />
            </div>

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
              rows={1}
              placeholder="Describe your symptoms or medical question…"
              className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm outline-none placeholder:text-neutral-500"
            />

            <button
              onClick={toggleMic}
              title="Voice input"
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base transition ${listening ? 'animate-pulse text-accent' : 'text-neutral-500 hover:bg-neutral-200 hover:text-neutral-600'}`}
            >
              🎤
            </button>

            <button
              onClick={() => { setVoiceOut(v => { if (v) window.speechSynthesis?.cancel(); return !v }) }}
              title={voiceOut ? 'Turn off voice' : 'Turn on voice'}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base transition ${voiceOut ? 'text-brand' : 'text-neutral-500 hover:bg-neutral-200 hover:text-neutral-600'}`}
            >
              {voiceOut ? '🔊' : '🔈'}
            </button>

            <button
              onClick={send}
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand text-white transition hover:brightness-110 disabled:opacity-30 disabled:hover:brightness-100"
            >
              <IconSend size={16} />
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-neutral-500">⚕️ AI supports, but does not replace, a licensed clinician.</p>
        </div>
      </Card>

      {!rs && history && (
        <Portal>
        <div className="fixed inset-0 z-50 flex">
          <div className="w-80 max-w-[85vw] flex flex-col border-r border-neutral-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
              <h3 className="font-bold text-sm">📜 Chat History</h3>
              <button onClick={() => setHistory(null)} className="text-neutral-500 hover:text-neutral-700 text-lg leading-none">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              <button onClick={startNewChat} disabled={messages.length === 0} className="w-full rounded-xl border-2 border-dashed border-brand/30 px-4 py-3 text-left text-sm font-bold text-brand-dark transition hover:border-brand hover:bg-brand-50 disabled:opacity-40">➕ Save &amp; start new chat</button>
              {groupByDate(history).map(group => (
                <div key={group.label} className="mt-3">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500">{group.label}</div>
                  {group.items.map(session => (
                    <div key={session.id} onClick={() => loadSession(session)} className="group/s flex items-center gap-2 rounded-xl px-3 py-2.5 cursor-pointer transition hover:bg-neutral-50">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-ink">{session.title}</div>
                        <div className="text-[11px] text-neutral-500">{new Date(session.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })} · {session.messages.length} message(s)</div>
                      </div>
                      <button onClick={(e) => deleteSession(session.id, e)} className="shrink-0 text-neutral-300 opacity-0 transition group-hover/s:opacity-100 hover:text-red-500">🗑️</button>
                    </div>
                  ))}
                </div>
              ))}
              {history.length === 0 && <p className="py-10 text-center text-xs text-neutral-500">No history yet.</p>}
            </div>
          </div>
          <div className="flex-1 bg-black/25 backdrop-blur-[2px]" onClick={() => setHistory(null)} />
        </div>
        </Portal>
      )}
    </div>
  )
}

function Welcome({ name, keyed, onPick }: { name: string; keyed: boolean; onPick: (suggestion: string) => void }) {
  const suggestions = ['I have had chest pain for 2 days', 'I have been feeling dizzy and weak lately', 'Shortness of breath during light activity']
  return (
    <div className="mx-auto max-w-xl py-12 text-center">
      <LogoMark size={52} className="mx-auto" />
      <h3 className="mt-5 text-xl font-bold">Welcome, {name}</h3>
      <p className="mt-2 text-sm text-neutral-500 max-w-md mx-auto">Start the anamnesis by writing the chief complaint below, or pick one of the suggestions.</p>
      {!keyed && <p className="mt-2 text-xs text-accent">AI limited — connect a server or add an API key in Settings.</p>}
      <div className="mt-8 grid gap-2.5 max-w-md mx-auto">
        {suggestions.map((s) => (
          <button key={s} type="button" onClick={() => onPick(s)} className="min-h-[44px] rounded-xl border border-black/5 bg-neutral-50/50 px-4 py-3 text-left text-xs text-neutral-600 transition hover:border-brand/30 hover:bg-brand-50/40 hover:text-brand-dark">
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

interface BubbleProps {
  msg: ChatMessage
  isLastAi: boolean
  copiedId: string | null
  feedback: 'up' | 'down' | undefined
  onCopy: (text: string, id: string) => void
  onFeedback: (id: string, type: 'up' | 'down') => void
  onRegenerate: () => void
}

function Bubble({ msg, isLastAi, copiedId, feedback, onCopy, onFeedback, onRegenerate }: BubbleProps) {
  const isUser = msg.role === 'user'
  const time = msg.at ? new Date(msg.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''
  const maturity = clinicalClaimMaturity()

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[75%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-sm leading-relaxed text-white shadow-sm">
          {msg.content}
        </div>
      </div>
    )
  }

  return (
    <div className="group/b flex gap-3">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/10">
        <LogoMark size={16} />
      </span>
      <div className="flex-1 min-w-0 max-w-[85%]">
        <div className="rounded-2xl rounded-tl-sm bg-neutral-50 px-4 py-3 text-sm leading-relaxed text-ink">
          <RenderContent text={msg.content} />
        </div>
        <p className="mt-1.5 pl-1 text-xs font-semibold text-neutral-600" data-ai-education-label="v1">{AI_EDUCATION_LABEL}</p>
        <p className="mt-1 pl-1 text-[10px] text-neutral-500" data-clinical-claim-maturity={maturity}>
          {clinicalClaimLabel(maturity)} · {clinicalClaimDisclosure(maturity)}
        </p>
        <div className="mt-1 flex items-center gap-0.5 pl-1 opacity-0 transition-opacity group-hover/b:opacity-100">
          <span className="mr-1 text-[10px] text-neutral-500">{time}</span>
          <button onClick={() => onCopy(msg.content, msg.id)} className="rounded-md p-1 text-[10px] text-neutral-500 transition hover:bg-neutral-100 hover:text-ink">{copiedId === msg.id ? '✅' : '📋'}</button>
          <button onClick={() => onFeedback(msg.id, 'up')} className={`rounded-md p-1 text-xs transition ${feedback === 'up' ? 'text-brand' : 'text-neutral-500 hover:bg-neutral-100 hover:text-ink'}`}>👍</button>
          <button onClick={() => onFeedback(msg.id, 'down')} className={`rounded-md p-1 text-xs transition ${feedback === 'down' ? 'text-accent' : 'text-neutral-500 hover:bg-neutral-100 hover:text-ink'}`}>👎</button>
          {isLastAi && <button onClick={onRegenerate} className="rounded-md p-1 text-[10px] text-neutral-500 transition hover:bg-neutral-100 hover:text-ink">🔄</button>}
        </div>
      </div>
    </div>
  )
}
