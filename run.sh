#!/usr/bin/env bash
# Build InsideMarket's data from Backblaze and open it on this machine.
#
#   ./run.sh               rebuild the data, then serve on http://127.0.0.1:8080
#   ./run.sh --serve-only  serve what was built last time
#
# Reads the read-only Backblaze key from .env (see .env.example). The key never
# leaves this machine and is never written into the site's files.
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "No .env yet. Copy .env.example to .env and put the read-only Backblaze key in it."
  exit 1
fi
chmod 600 .env
set -a; . ./.env; set +a

PY=""
for c in python3.13 python3.12 python3; do
  if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then PY="$c"; break; fi
done
[ -n "$PY" ] || { echo "InsideMarket needs Python 3.12 or newer."; exit 1; }

if [ ! -x .venv/bin/python ]; then "$PY" -m venv .venv; fi
.venv/bin/python -m pip install -q --upgrade pip
.venv/bin/python -m pip install -q -e engine

if [ "${1:-}" = "--serve-only" ]; then shift; exec .venv/bin/python serve.py "$@"; fi
# Company results, balance sheets and shareholding: copy EulerLab's latest Screener
# snapshots (read-only; skipped when EulerLab is not on this machine).
EL="${MM_EULERLAB_HOME:-$HOME/EulerLab}"
if [ -x "$EL/.venv/bin/python" ]; then
  "$EL/.venv/bin/python" tools/sync_fundamentals.py || echo "Company fundamentals sync failed; building with the last copy."
  "$EL/.venv/bin/python" tools/first_seen.py || echo "Results-date history failed; the calendar uses the last copy."
fi
exec .venv/bin/python serve.py --build "$@"
