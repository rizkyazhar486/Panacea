import { cpSync, existsSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

// Keep the age catalogue, but never publish ICRP 156 geometry until redistribution is cleared.
const withheld = file => /^pediatric_.*\.glb$/i.test(basename(file))

export function publicBodyAssets() {
  let source
  return {
    name: 'panacea-public-body-assets',
    apply: 'build',
    config: () => ({ build: { copyPublicDir: false } }),
    configResolved(config) { source = config.publicDir },
    generateBundle(options, bundle) {
      if (!source || !options.dir) throw new Error('Public asset directories required')
      const out = resolve(options.dir)
      if (out === resolve(source)) throw new Error('Output must not overwrite public assets')
      if (Object.keys(bundle).some(withheld)) throw new Error('Restricted pediatric mesh in bundle')
      cpSync(source, out, { recursive: true, filter: path => !withheld(path) })
    },
    writeBundle({ dir }) {
      if (!dir || !existsSync(join(dir, 'bodyexposure'))) throw new Error('Missing Body output')
      if (readdirSync(dir, { recursive: true }).some(withheld)) {
        throw new Error('Restricted pediatric mesh in output')
      }
    },
  }
}
