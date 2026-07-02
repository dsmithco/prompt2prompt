#!/usr/bin/env bash
# Build the web UI and copy it into the CLI so `cargo build --release`
# embeds it into the binary.
set -euo pipefail
cd "$(dirname "$0")/.."

(cd web && npm run build)
rm -rf cli/web-dist
mkdir -p cli/web-dist
cp -R web/dist/. cli/web-dist/
# The CNAME file is only for GitHub Pages.
rm -f cli/web-dist/CNAME
echo "Copied web/dist -> cli/web-dist"
