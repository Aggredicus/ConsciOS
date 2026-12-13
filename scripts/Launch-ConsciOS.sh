#!/usr/bin/env bash
set -eu
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Install Node.js 22 or newer and npm first: https://nodejs.org/'
  exit 1
fi
printf '%s\n' 'ConsciOS launcher' '1) Browser model on this computer (local only)' '2) Start exo + phone access on trusted LAN' '3) Connect existing exo + phone access on trusted LAN'
printf 'Choose [1]: '
read -r choice
case "${choice:-1}" in
  1) printf '%s\n' 'Open the loopback URL printed below. No LAN access.'; exec node scripts/run-isolated-model-host.mjs ;;
  2|3)
    printf '%s\n' 'LAN access uses HTTP, not encryption or authentication. Only use a trusted private network; never port-forward these services.'
    printf 'Enable LAN access? [y/N] '
    read -r allow
    case "$allow" in y|Y|yes|YES) ;; *) exit 0;; esac
    if [ "$choice" = 3 ]; then exec node scripts/run-exo-local.mjs --connect-only --lan --qr; fi
    exec node scripts/run-exo-local.mjs --lan --qr ;;
  *) printf '%s\n' 'Invalid choice'; exit 2 ;;
esac
