#!/usr/bin/env bash
# Matikan sumber apt pihak ketiga sebelum `playwright install --with-deps`.
#
# Kenapa: dependensi sistem Chromium Playwright hanya butuh arsip Ubuntu. Runner GitHub juga
# membawa sumber lain (Google Chrome, packages.microsoft.com, Docker, ...). Bila salah satunya
# gagal sesaat (checksum mismatch, atau 403 "no longer signed" pada run 48824619274), `apt-get
# update` keluar 100 dan job browser gagal walau aplikasinya sehat. Dulu tiap workflow mematikan
# satu host (Chrome) secara manual; daftar tolak seperti itu selalu tertinggal satu host.
#
# Daftar izin: berkas sumber dibiarkan aktif hanya bila SEMUA URI-nya mengarah ke host *.ubuntu.com
# atau ke mirrorlist lokal runner (file:/mirror+file:). Selain itu dipindah ke *.panacea-disabled.
# Tidak ada yang dihapus; tidak ada uji, browser, atau gerbang yang dimatikan.
#
#   APT_SOURCES_DIR=<dir>  (default /etc/apt/sources.list.d; diganti hanya untuk uji)
#   SUDO=<cmd>             (default "sudo" bila bukan root; kosong untuk uji)
set -euo pipefail

dir="${APT_SOURCES_DIR:-/etc/apt/sources.list.d}"
if [ -z "${SUDO+x}" ]; then
  if [ "$(id -u)" = "0" ]; then SUDO=""; else SUDO="sudo"; fi
fi

uri_allowed() {
  case "$1" in
    file:*|mirror+file:*) return 0 ;;
  esac
  local host
  host="$(printf '%s' "$1" | sed -E 's#^[a-z+]+://([^/:]+).*#\1#')"
  case "$host" in
    ubuntu.com|*.ubuntu.com) return 0 ;;
  esac
  return 1
}

[ -d "$dir" ] || exit 0
shopt -s nullglob
for source in "$dir"/*.list "$dir"/*.sources; do
  [ -f "$source" ] || continue
  # One-line format: "deb [opts] URI suite comp". Deb822 format: "URIs: a b".
  uris="$(
    {
      grep -E '^[[:space:]]*deb(-src)?[[:space:]]' "$source" \
        | sed -E 's/^[[:space:]]*deb(-src)?[[:space:]]+(\[[^]]*\][[:space:]]+)?([^[:space:]]+).*/\3/' || true
      grep -E '^[[:space:]]*URIs:' "$source" | sed -E 's/^[[:space:]]*URIs:[[:space:]]*//' | tr ' ' '\n' || true
    } | sed '/^$/d'
  )"
  [ -n "$uris" ] || continue
  keep=1
  while IFS= read -r uri; do
    if ! uri_allowed "$uri"; then keep=0; break; fi
  done <<< "$uris"
  if [ "$keep" = 0 ]; then
    echo "Disabling third-party apt source not needed for Playwright system deps: $source"
    $SUDO mv "$source" "$source.panacea-disabled"
  fi
done
