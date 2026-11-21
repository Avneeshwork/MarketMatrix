#!/usr/bin/env bash
# Deploy the mockup to Cloudflare Pages.
#   CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must be set (never commit them).
#   ./mockup/deploy.sh            -> hidden preview (noindex, preview branch)
#   ./mockup/deploy.sh production -> the production branch
set -euo pipefail
cd "$(dirname "$0")"
: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN in the environment}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID in the environment}"
PROJECT="${MM_PAGES_PROJECT:-marketmatrix}"
TARGET="${1:-preview}"
python3 build.py
rm -rf dist && mkdir dist
cp index.html robots.txt _headers dist/
if [ "$TARGET" != "production" ]; then
  # Keep previews out of search engines and away from crawlers.
  sed -i 's/  X-Robots-Tag: noai, noimageai/  X-Robots-Tag: noindex, nofollow, noai, noimageai/' dist/_headers
  printf 'User-agent: *\nDisallow: /\n' > dist/robots.txt
  BRANCH=preview
else
  BRANCH=main
fi
npx --yes wrangler@4 pages project create "$PROJECT" --production-branch main >/dev/null 2>&1 || true
npx --yes wrangler@4 pages deploy dist --project-name "$PROJECT" --branch "$BRANCH" --commit-dirty=true
