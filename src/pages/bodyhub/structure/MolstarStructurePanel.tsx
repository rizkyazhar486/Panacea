import { useEffect, useRef, useState, type FormEvent } from 'react'
import { parseStructureId, type StructureRequest } from '../../../lib/discovery/structureId'

// "Open any structure": loads an RCSB PDB entry or an AlphaFold DB prediction
// into the Mol* viewer (MIT, vendored by scripts/bangun/ambil-molstar.mjs).
// The 5 MB viewer script is fetched only when the user opens a structure, and
// only the typed public ID leaves the browser (to files.rcsb.org or
// alphafold.ebi.ac.uk). No patient data is involved here.

type MolstarViewer = {
  plugin: { clear: () => unknown; dispose?: () => void }
  loadPdb: (id: string) => Promise<unknown>
  loadAlphaFoldDb: (accession: string) => Promise<unknown>
  dispose?: () => void
}
type MolstarGlobal = { Viewer: { create: (el: HTMLElement, options: Record<string, unknown>) => Promise<MolstarViewer> } }

const BASE = `${import.meta.env.BASE_URL ?? '/'}vendor/molstar/`
let molstarReady: Promise<MolstarGlobal> | null = null

function loadMolstar(): Promise<MolstarGlobal> {
  const existing = (window as unknown as { molstar?: MolstarGlobal }).molstar
  if (existing?.Viewer) return Promise.resolve(existing)
  if (molstarReady) return molstarReady
  molstarReady = new Promise<MolstarGlobal>((resolve, reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = `${BASE}molstar.css`
    document.head.appendChild(css)
    const script = document.createElement('script')
    script.src = `${BASE}molstar.js`
    script.async = true
    script.onload = () => {
      const g = (window as unknown as { molstar?: MolstarGlobal }).molstar
      if (g?.Viewer) resolve(g)
      else reject(new Error('Mol* loaded but did not register its viewer'))
    }
    script.onerror = () => {
      molstarReady = null
      reject(new Error('Could not download the Mol* viewer. Check your connection and try again.'))
    }
    document.head.appendChild(script)
  })
  return molstarReady
}

const EXAMPLES: { id: string; label: string }[] = [
  { id: '4HHB', label: 'Haemoglobin (PDB)' },
  { id: '1CRN', label: 'Crambin (PDB)' },
  { id: 'P04637', label: 'p53 (AlphaFold)' },
  { id: 'P69905', label: 'Haemoglobin α (AlphaFold)' },
]

type Status =
  | { state: 'idle' }
  | { state: 'loading'; request: StructureRequest }
  | { state: 'ready'; request: StructureRequest }
  | { state: 'error'; message: string; request?: StructureRequest }

export function MolstarStructurePanel() {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewerRef = useRef<MolstarViewer | null>(null)
  const [text, setText] = useState('')
  const [status, setStatus] = useState<Status>({ state: 'idle' })

  useEffect(() => () => {
    const v = viewerRef.current
    viewerRef.current = null
    try { if (v?.dispose) v.dispose(); else v?.plugin.dispose?.() } catch { /* viewer already gone */ }
  }, [])

  async function open(raw: string) {
    const parsed = parseStructureId(raw)
    if (!parsed.ok) { setStatus({ state: 'error', message: parsed.reason }); return }
    const request = parsed.request
    setStatus({ state: 'loading', request })
    try {
      const molstar = await loadMolstar()
      if (!hostRef.current) return
      if (!viewerRef.current) {
        viewerRef.current = await molstar.Viewer.create(hostRef.current, {
          layoutIsExpanded: false,
          layoutShowControls: false,
          layoutShowRemoteState: false,
          layoutShowSequence: true,
          layoutShowLog: false,
          layoutShowLeftPanel: false,
          collapseLeftPanel: true,
          viewportShowExpand: true,
          viewportShowSelectionMode: false,
          viewportShowAnimation: false,
          pdbProvider: 'rcsb',
        })
      }
      const viewer = viewerRef.current
      await viewer.plugin.clear()
      if (request.kind === 'pdb') await viewer.loadPdb(request.id)
      else await viewer.loadAlphaFoldDb(request.accession)
      setStatus({ state: 'ready', request })
    } catch (e) {
      const what = request.kind === 'pdb' ? `PDB entry ${request.id}` : `AlphaFold prediction for ${request.accession}`
      setStatus({
        state: 'error',
        request,
        message: `${what} could not be opened. It may not exist, or the source could not be reached. (${e instanceof Error ? e.message : String(e)})`,
      })
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void open(text)
  }

  const shown = status.state === 'ready' || status.state === 'loading' ? status.request : status.state === 'error' ? status.request : undefined

  return (
    <section aria-labelledby="molstar-open-title" className="mt-6 rounded-2xl border border-white/10 bg-slate-950/60 p-4">
      <h3 id="molstar-open-title" className="text-base font-semibold text-slate-100">Open any structure</h3>
      <p className="mt-1 text-sm text-slate-300">
        Any experimental structure from RCSB PDB by its ID, or any AlphaFold DB prediction by UniProt accession, in the Mol* viewer.
      </p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap gap-2">
        <label htmlFor="molstar-id" className="sr-only">PDB ID or UniProt accession</label>
        <input
          id="molstar-id"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="4HHB or P04637"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 text-slate-100 placeholder:text-slate-500"
        />
        <button type="submit" className="min-h-[44px] rounded-xl bg-sky-600 px-4 font-medium text-white hover:bg-sky-500 disabled:opacity-60" disabled={status.state === 'loading'}>
          {status.state === 'loading' ? 'Opening…' : 'Open'}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-2" aria-label="Examples">
        {EXAMPLES.map((x) => (
          <button key={x.id} type="button" onClick={() => { setText(x.id); void open(x.id) }}
            className="min-h-[44px] rounded-full border border-white/15 px-3 text-sm text-slate-200 hover:bg-white/10">
            {x.label}
          </button>
        ))}
      </div>
      {status.state === 'error' && <p role="alert" className="mt-3 text-sm text-amber-300">{status.message}</p>}
      <div
        ref={hostRef}
        className="relative mt-3 w-full overflow-hidden rounded-xl bg-black"
        style={{ height: status.state === 'idle' ? 0 : 'min(70vh, 560px)' }}
        aria-label="Mol* 3D structure viewer"
      />
      {shown && (
        <p className="mt-2 text-xs text-slate-400">
          Source: <a className="underline" href={shown.sourceUrl} target="_blank" rel="noopener noreferrer">{shown.sourceUrl}</a> · {shown.licence}.
          Viewer: Mol* (MIT), Sehnal et al., Nucleic Acids Res 2021.
          {shown.kind === 'alphafold' && ' A prediction, not an experimental structure: colour shows per-residue confidence (pLDDT).'}
        </p>
      )}
    </section>
  )
}
