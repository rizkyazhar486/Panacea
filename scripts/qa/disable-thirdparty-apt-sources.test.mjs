// Uji scripts/ops/disable-thirdparty-apt-sources.sh pada direktori fixture (bukan /etc/apt).
// Regresi: run 48824619274 gagal karena packages.microsoft.com membalas 403 saat apt-get update.
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SCRIPT = new URL('../ops/disable-thirdparty-apt-sources.sh', import.meta.url).pathname

function jalankan(berkas) {
  const dir = mkdtempSync(join(tmpdir(), 'apt-src-'))
  try {
    for (const [nama, isi] of Object.entries(berkas)) writeFileSync(join(dir, nama), isi)
    const out = execFileSync('bash', [SCRIPT], { env: { ...process.env, APT_SOURCES_DIR: dir, SUDO: '' }, encoding: 'utf8' })
    return { out, sisa: readdirSync(dir).sort() }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

const UBUNTU_DEB822 = `Types: deb
URIs: mirror+file:/etc/apt/apt-mirrors.txt
Suites: noble noble-updates noble-backports
Components: main universe restricted multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: http://security.ubuntu.com/ubuntu
Suites: noble-security
Components: main universe restricted multiverse
`

test('menonaktifkan_microsoft_dan_chrome_tetapi_mempertahankan_arsip_ubuntu', () => {
  const { sisa, out } = jalankan({
    'ubuntu.sources': UBUNTU_DEB822,
    'microsoft-prod.list': 'deb [arch=amd64,arm64,armhf] https://packages.microsoft.com/ubuntu/24.04/prod noble main\n',
    'google-chrome.list': 'deb [arch=amd64] https://dl.google.com/linux/chrome-stable/deb/ stable main\n',
    'ubuntu-extra.list': 'deb http://archive.ubuntu.com/ubuntu noble main\n# deb https://packages.microsoft.com/repos/x noble main\n',
  })
  assert.deepEqual(sisa, [
    'google-chrome.list.panacea-disabled',
    'microsoft-prod.list.panacea-disabled',
    'ubuntu-extra.list',
    'ubuntu.sources',
  ])
  assert.match(out, /microsoft-prod\.list/)
})

test('berkas_campuran_ubuntu_dan_pihak_ketiga_ikut_dinonaktifkan', () => {
  const { sisa } = jalankan({
    'campur.sources': 'Types: deb\nURIs: http://archive.ubuntu.com/ubuntu https://download.docker.com/linux/ubuntu\nSuites: noble\nComponents: main\n',
  })
  assert.deepEqual(sisa, ['campur.sources.panacea-disabled'])
})

test('host_mirip_ubuntu_tetapi_bukan_subdomain_ubuntu_ditolak', () => {
  const { sisa } = jalankan({ 'tiruan.list': 'deb https://evilubuntu.com/ubuntu noble main\n' })
  assert.deepEqual(sisa, ['tiruan.list.panacea-disabled'])
})

test('berkas_tanpa_uri_aktif_dan_direktori_kosong_tidak_disentuh', () => {
  assert.deepEqual(jalankan({ 'komentar.list': '# deb https://packages.microsoft.com/x noble main\n' }).sisa, ['komentar.list'])
  assert.deepEqual(jalankan({}).sisa, [])
})

test('ports_dan_mirror_azure_ubuntu_tetap_aktif', () => {
  const { sisa } = jalankan({
    'ports.list': 'deb http://ports.ubuntu.com/ubuntu-ports noble main\n',
    'azure.list': 'deb http://azure.archive.ubuntu.com/ubuntu/ noble main\n',
  })
  assert.deepEqual(sisa, ['azure.list', 'ports.list'])
})

// Kontrak workflow: setiap `--with-deps` didahului skrip ini lewat path absolut. Path relatif pernah
// gagal (exit 127) di production-browser-check karena langkahnya sudah `cd "$RUNNER_TEMP/pw"`.
test('setiap_install_with_deps_di_workflow_didahului_skrip_dengan_path_absolut', async () => {
  const { readdirSync: ls, readFileSync: baca } = await import('node:fs')
  const dir = new URL('../../.github/workflows/', import.meta.url).pathname
  const kurang = []
  let jumlah = 0
  for (const f of ls(dir).filter((n) => n.endsWith('.yml'))) {
    const baris = baca(join(dir, f), 'utf8').split('\n')
    baris.forEach((l, i) => {
      if (l.includes('disable-thirdparty-apt-sources.sh') && !l.includes('"$GITHUB_WORKSPACE/scripts/ops/disable-thirdparty-apt-sources.sh"')) {
        kurang.push(`${f}:${i + 1} relative path`)
      }
      if (!/install --with-deps/.test(l)) return
      jumlah++
      if (!baris[i - 1]?.includes('"$GITHUB_WORKSPACE/scripts/ops/disable-thirdparty-apt-sources.sh"')) kurang.push(`${f}:${i + 1} not preceded by the apt allow-list script`)
    })
  }
  assert.ok(jumlah >= 9, `expected at least 9 --with-deps installs, found ${jumlah}`)
  assert.deepEqual(kurang, [])
})
