import { useEffect, useRef, useState, type FormEvent } from 'react'
import { checkSmiles, propsFromDescriptors, ruleOfFive, type CompoundProps } from '../../../lib/discovery/compound'
import { bersihkanSvg } from '../../../lib/discovery/svgSanitize'

// Analyse any compound the user pastes as SMILES, in the browser, with RDKit
// MinimalLib (BSD-3, vendored by scripts/bangun/ambil-rdkit.mjs). Nothing is
// sent anywhere: the WebAssembly module runs locally, so no structure the user
// is working on leaves the device.

type RDMol = {
  is_valid: () => boolean
  get_svg: (w: number, h: number) => string
  get_descriptors: () => string
  get_inchi?: () => string
  delete: () => void
}
type RDKit = { version: () => string; get_mol: (smiles: string) => RDMol | null }
type RDKitFactory = (opts: { locateFile: (f: string) => string }) => Promise<RDKit>

const BASE = `${import.meta.env.BASE_URL ?? '/'}vendor/rdkit/`
let rdkitReady: Promise<RDKit> | null = null

function loadRdkit(): Promise<RDKit> {
  if (rdkitReady) return rdkitReady
  rdkitReady = new Promise<RDKit>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${BASE}RDKit_minimal.js`
    script.async = true
    script.onload = () => {
      const factory = (window as unknown as { initRDKitModule?: RDKitFactory }).initRDKitModule
      if (!factory) { reject(new Error('RDKit loaded but did not register')); return }
      factory({ locateFile: (f: string) => `${BASE}${f}` }).then(resolve, reject)
    }
    script.onerror = () => { rdkitReady = null; reject(new Error('Could not download the chemistry engine. Check your connection and try again.')) }
    document.head.appendChild(script)
  })
  return rdkitReady
}

const EXAMPLES = [
  { label: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O' },
  { label: 'Paracetamol', smiles: 'CC(=O)Nc1ccc(O)cc1' },
  { label: 'Caffeine', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' },
  { label: 'Atorvastatin', smiles: 'CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O' },
]

const ROWS: { key: keyof CompoundProps; label: string; unit?: string; digits: number }[] = [
  { key: 'mw', label: 'Molecular weight', unit: 'g/mol', digits: 2 },
  { key: 'logP', label: 'cLogP (computed)', digits: 2 },
  { key: 'tpsa', label: 'Polar surface area', unit: 'Å²', digits: 1 },
  { key: 'hbd', label: 'H-bond donors', digits: 0 },
  { key: 'hba', label: 'H-bond acceptors', digits: 0 },
  { key: 'rotatable', label: 'Rotatable bonds', digits: 0 },
  { key: 'rings', label: 'Rings', digits: 0 },
  { key: 'heavyAtoms', label: 'Heavy atoms', digits: 0 },
]

type Result = { smiles: string; svg: string; props: CompoundProps; version: string }

export function CompoundAnalysisPanel() {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const alive = useRef(true)
  const drawing = useRef<HTMLDivElement | null>(null)
  useEffect(() => () => { alive.current = false }, [])

  // RDKit's drawing is markup, and markup from a string the user typed does not
  // go into the page as HTML. It is parsed and rebuilt node by node against an
  // allow-list (src/lib/discovery/svgSanitize.ts), so a script, a foreignObject
  // or an event handler cannot survive the trip even if RDKit ever emitted one.
  useEffect(() => {
    const host = drawing.current
    if (!host) return
    host.replaceChildren()
    if (!result) return
    const clean = bersihkanSvg(result.svg, document, (markup) => {
      const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml')
      if (parsed.querySelector('parsererror')) return null
      return parsed.documentElement as unknown as import('../../../lib/discovery/svgSanitize').SimpulDom
    })
    if (clean) host.appendChild(clean)
  }, [result])

  async function analyse(raw: string) {
    const checked = checkSmiles(raw)
    if (!checked.ok) { setError(checked.reason); setResult(null); return }
    setBusy(true); setError(null)
    try {
      const rdkit = await loadRdkit()
      const mol = rdkit.get_mol(checked.smiles)
      if (!mol || !mol.is_valid()) {
        mol?.delete()
        setResult(null)
        setError('RDKit could not read that as a molecule. Check the brackets, ring numbers and atom symbols.')
        return
      }
      try {
        const next: Result = { smiles: checked.smiles, svg: mol.get_svg(340, 240), props: propsFromDescriptors(mol.get_descriptors()), version: rdkit.version() }
        if (alive.current) setResult(next)
      } finally {
        mol.delete()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) { e.preventDefault(); void analyse(text) }
  const lipinski = result ? ruleOfFive(result.props) : null

  return (
    <section aria-labelledby="compound-title" className="mt-6 rounded-2xl border border-white/10 bg-slate-950/60 p-4">
      <h3 id="compound-title" className="text-base font-semibold text-slate-100">Analyse any compound</h3>
      <p className="mt-1 text-sm text-slate-300">
        Paste a SMILES string. The structure is drawn and its properties computed by RDKit in your browser; nothing is uploaded.
      </p>
      <form onSubmit={onSubmit} className="mt-3 flex flex-wrap gap-2">
        <label htmlFor="compound-smiles" className="sr-only">SMILES</label>
        <input id="compound-smiles" value={text} onChange={(e) => setText(e.target.value)} placeholder="CC(=O)Oc1ccccc1C(=O)O"
          autoComplete="off" spellCheck={false} maxLength={500}
          className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 font-mono text-sm text-slate-100 placeholder:text-slate-500" />
        <button type="submit" disabled={busy} className="min-h-[44px] rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-500 disabled:opacity-60">
          {busy ? 'Reading…' : 'Analyse'}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-2" aria-label="Examples">
        {EXAMPLES.map((x) => (
          <button key={x.label} type="button" onClick={() => { setText(x.smiles); void analyse(x.smiles) }}
            className="min-h-[44px] rounded-full border border-white/15 px-3 text-sm text-slate-200 hover:bg-white/10">{x.label}</button>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-amber-300">{error}</p>}
      {result && (
        <div data-compound-result="v1" className="mt-4 grid gap-4 md:grid-cols-2">
          <div ref={drawing} className="rounded-xl bg-white p-2" aria-label="Structure drawing" />
          <div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              {ROWS.map((r) => {
                const v = result.props[r.key]
                return (
                  <div key={r.key} className="contents">
                    <dt className="text-slate-400">{r.label}</dt>
                    <dd className="font-mono text-slate-100">{v === null ? '—' : `${v.toFixed(r.digits)}${r.unit ? ` ${r.unit}` : ''}`}</dd>
                  </div>
                )
              })}
            </dl>
            {lipinski && lipinski.checked > 0 && (
              <p className="mt-3 text-sm text-slate-200">
                Lipinski rule of five: <strong>{lipinski.violations}</strong> of {lipinski.checked} criteria exceeded
                {lipinski.failed.length > 0 && <span className="text-amber-300"> ({lipinski.failed.join(', ')})</span>}.
              </p>
            )}
            <p className="mt-2 text-xs text-slate-400">
              Computed by RDKit {result.version} (BSD-3, https://www.rdkit.org) from the SMILES you typed. These are computed descriptors, not measured values,
              and the rule of five is a guide to oral absorption, not a safety or efficacy judgement. No dosing or clinical advice is given here.
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
