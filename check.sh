#!/bin/sh
set -eu
export __NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia
if [ -z "${CHROME:-}" ]; then
 for file in "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux*/chrome-headless-shell; do
  if [ -x "$file" ]; then export CHROME="$file"; fi
 done
fi
node check.mjs "$@"
