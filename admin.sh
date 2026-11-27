#!/usr/bin/env bash
# Open the lessons admin on this computer only: http://127.0.0.1:8081
#   ./admin.sh                 start it (asks you to set a password the first time)
#   ./admin.sh --set-password  change the admin password
# Needs MM_LEARN_KEY_ID / MM_LEARN_APP_KEY in .env: a Backblaze key for bucket
# eulerdata limited to the prefix insidemarket/learn/ (read and write).
set -euo pipefail
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || { echo "Run ./run.sh once first to set up .venv."; exit 1; }
.venv/bin/python -m pip install -q "pypdf>=5" >/dev/null
if [ "${1:-}" = "--set-password" ] || ! grep -q '^MM_ADMIN_PASSWORD_HASH=' .env 2>/dev/null; then
  .venv/bin/python admin/admin.py --set-password
  [ "${1:-}" = "--set-password" ] && exit 0
fi
( sleep 1; command -v open >/dev/null && open http://127.0.0.1:8081 ) &
exec .venv/bin/python admin/admin.py "$@"
