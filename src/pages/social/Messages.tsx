import { useEffect, useState } from 'react'
import { useStore } from '../../lib/store'
import { useSearchParams } from 'react-router-dom'
import { ConsultChat } from '../../components/ConsultChat'
import { backendEnabled } from '../../lib/api'
import { IconSend, IconX } from '../../components/icons'
import { AdaptiveSplitView } from '../../shared/adaptive/AdaptiveSplitView'
import { dmRoom, loadThreads, removeThread, saveThreads, upsertThread, type DmThread } from '../../domains/messaging'

// Direct messages between users — realtime text + video over the same WebSocket
// rooms used for consultations. Two people open a chat using the SAME room code
// (e.g. each other's name/handle) and connect instantly.
//
// Dual-projection (DOCS/product/design-system/APPLE_ECOSYSTEM_UI_UX_STANDARD.md §5):
// one shared AdaptiveSplitView gives mobile its drill-down list→chat navigation and
// desktop a Mail.app-style dual pane (list left, chat right) from the same data.
export function Messages() {
  const { account } = useStore()
  const [params] = useSearchParams()
  const [threads, setThreads] = useState<readonly DmThread[]>(() => loadThreads())
  const [open, setOpen] = useState<DmThread | null>(null)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const peer = params.get('peer')?.trim()
    if (!peer || !account) return
    const result = upsertThread(loadThreads(), peer)
    if (!result.ok) return
    if (result.created) { setThreads(result.threads); saveThreads(result.threads) }
    setOpen(result.thread)
  }, [params, account])

  if (!account) return null
  const me = account.name

  const start = () => {
    const result = upsertThread(threads, draft)
    if (!result.ok) return
    if (result.created) { setThreads(result.threads); saveThreads(result.threads) }
    setDraft('')
    setOpen(result.thread)
  }
  const remove = (id: string) => {
    const next = removeThread(threads, id)
    setThreads(next); saveThreads(next)
    if (open?.id === id) setOpen(null)
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-4 flex items-center gap-3 px-1">
        <span
          className="grid h-11 w-11 place-items-center rounded-2xl text-2xl"
          style={{ backgroundColor: 'var(--accent-brand-soft)' }}
          aria-hidden="true"
        >
          💬
        </span>
        <div>
          <h1 className="pmd-type-title text-lg font-black">Messages</h1>
          <p className="pmd-type-body text-xs">Send messages &amp; video calls between users</p>
        </div>
      </div>

      {!backendEnabled && (
        <div className="pmd-surface-grouped mb-3 mx-1 px-3 py-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          Realtime messaging is active when the server is connected. Without a server, conversations only appear on this device.
        </div>
      )}

      {/* Start a conversation */}
      <div className="mb-4 flex items-center gap-2 px-1">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && start()}
          placeholder="Friend's name/code to start chat…"
          data-pmd-native="true"
          className="pmd-surface-card flex-1 px-3 py-2.5 text-sm outline-none"
          style={{ borderRadius: 'var(--radius-inner)' }}
        />
        <button
          type="button"
          onClick={start}
          disabled={!draft.trim()}
          aria-label="Start conversation"
          data-pmd-native="true"
          className="pmd-btn-primary grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:opacity-40"
        >
          <IconSend size={18} />
        </button>
      </div>

      {threads.length === 0 ? (
        <div
          className="mx-1 rounded-[var(--radius-card)] border border-dashed p-8 text-center text-xs"
          style={{ borderColor: 'var(--separator-strong)', color: 'var(--text-tertiary)' }}
        >
          No conversations yet. Enter a friend's name/code above to get started.
        </div>
      ) : (
        <AdaptiveSplitView<DmThread>
          items={threads as DmThread[]}
          selectedItem={open}
          onSelectItem={setOpen}
          keyExtractor={(t) => t.id}
          masterTitle="Conversations"
          masterWidth="w-72 lg:w-80"
          renderMasterItem={(t) => (
            <div className="flex items-center gap-3 px-3 py-2.5">
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold"
                style={{ backgroundColor: 'var(--accent-brand-soft)', color: 'var(--accent-brand-ink)' }}
                aria-hidden="true"
              >
                {t.peer.slice(0, 2).toUpperCase()}
              </span>
              <span className="pmd-type-body flex-1 truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {t.peer}
              </span>
            </div>
          )}
          renderEmptyDetail={() => (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
              <span className="text-2xl" aria-hidden="true">💬</span>
              <p className="pmd-type-body text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Pick a conversation
              </p>
              <p className="pmd-type-body text-xs">Select someone on the left to open the chat.</p>
            </div>
          )}
          renderDetail={(t) => (
            <div className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="pmd-type-title text-base font-bold">💬 {t.peer}</h2>
                <button
                  type="button"
                  onClick={() => remove(t.id)}
                  data-pmd-native="true"
                  className="pmd-btn-secondary inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
                >
                  <IconX size={14} />
                  Delete conversation
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <ConsultChat room={dmRoom(me, t.peer)} name={me} title={`💬 ${t.peer}`} />
              </div>
              <p className="pmd-type-body text-center text-[10px]">
                Ask your friend to open a chat with the code/name <b>{me}</b> to connect to the same room.
              </p>
            </div>
          )}
        />
      )}
    </div>
  )
}
