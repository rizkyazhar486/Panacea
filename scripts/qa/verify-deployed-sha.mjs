// E7: bandingkan SHA yang berjalan (frontend build.json, backend /api/health) dengan main. Hanya membaca; keluar 1 bila ada yang gagal.
// Kriteria ('sama' atau 'setara' = lulus) ada di deploy-equivalence.mjs. Pakai: node scripts/qa/verify-deployed-sha.mjs [shaMain]
import { execFileSync } from 'node:child_process'
import { klasifikasiDeploy, galatHttp, STATUS_LULUS, JALUR_FRONTEND, JALUR_BACKEND } from './deploy-equivalence.mjs'
import { origins, readMarker, readHealth, edgeChallenged } from './production-origins.mjs'
import { storageVerdict } from './storage-verdict.mjs'
const FRONT = process.env.FRONT_URL || 'https://www.panaceamed.id'
const BACK = process.env.BACK_URL || 'https://panaceamed-backend.onrender.com'
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const main = (process.argv[2] || git('rev-parse', 'origin/main')).trim()
const ambil = async (url) => {
  try {
    const r = await fetch(url, { cache:'no-store', signal:AbortSignal.timeout(60000) })
    if (!r.ok) return { galat: galatHttp(r.status, r.headers.get('x-render-routing')) }
    const body = await r.json()
    return { ...body, galat: undefined }
  } catch { return { galat: 'request or JSON failed' } }
}
const leluhur = (sha) => { try { git('merge-base', '--is-ancestor', sha, main); return true } catch { return false } }
const berubah = (sha, jalur) => { try { return git('diff', '--name-only', `${sha}..${main}`, '--', ...jalur).split('\n').filter(Boolean) } catch { return ['(git diff gagal: SHA terdeploy tidak ada di klon ini)'] } }

const publicCheck = origins.includes(FRONT.replace(/\/$/, ''))
const fronts = publicCheck ? await Promise.all(origins.map(origin => readMarker(origin))) : [await ambil(`${FRONT}/build.json`)]
if (publicCheck) for (const f of fronts) console.log('Routing ' + JSON.stringify(f.chain))
if (publicCheck) for (const [i, f] of fronts.entries()) {
  if (edgeChallenged(f)) console.log('Penanda rilis ' + origins[i] + ' tidak terbaca: tepi produksi menantang runner CI, bukan revisi yang berbeda')
}
const back = await readHealth(BACK)
console.log('Backend probe ' + JSON.stringify({code:back.code,elapsedMs:back.elapsedMs}))
const storage = storageVerdict(back)
const strict = process.env.PANACEA_REQUIRE_STORAGE === '1'
console.log('Observed UTC ' + new Date().toISOString())
console.log('Storage ' + storage + (strict ? ' (required)' : ' (informational)'))
const hasil = [...fronts.map((front,i) => [publicCheck ? origins[i] : 'frontend', front.commit ?? null, front.galat, JALUR_FRONTEND]), ['backend', back.build?.commit ?? null, back.galat, JALUR_BACKEND]]
let gagal = strict && storage !== 'healthy'
if (publicCheck && fronts[0].commit && fronts[1].commit && fronts[0].commit !== fronts[1].commit) {
  console.log('Production aliases serve different revisions')
  gagal = true
}
for (const [nama, sha, galat, jalur] of hasil) {
  const ada = typeof sha === 'string' && /^[0-9a-f]{40}$/.test(sha)
  const r = klasifikasiDeploy({ deployedSha: sha, mainSha: main, adalahLeluhur: ada && leluhur(sha), jalurBerubah: ada && leluhur(sha) ? berubah(sha, jalur) : [] })
  if (!STATUS_LULUS.has(r.status)) gagal = true
  console.log(`${nama}: ${ada ? sha : '-'} ${r.status.toUpperCase()} — ${r.alasan}${galat ? ` (${galat})` : ''}`)
}
console.log(`main: ${/^[0-9a-f]{40}$/.test(main) ? main : '-'}`)
process.exit(gagal ? 1 : 0)
