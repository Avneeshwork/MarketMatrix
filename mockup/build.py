#!/usr/bin/env python3
"""Pack the Market Pulse mockup into one static HTML file.

    python3 mockup/build.py [--fragment OUT_DIR]

src/shell.html + src/{app,blocks,learn}.css + src/{blocks,learn,legal,app}.js  ->  mockup/index.html
The page has a Content Security Policy that only allows its own hashed
script and stylesheet, plus Google Fonts (self-hosted in production).
--fragment also writes a head-less copy used for the hosted preview.
"""
import base64, gzip, hashlib, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
TITLE = "InsideMarket Pulse"


def sha(s: str) -> str:
    return "sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()


def main() -> None:
    # blocks.js and learn.js define LB and LEARN, which app.js (a strict IIFE) uses.
    css = "\n".join((SRC / f).read_text() for f in ("app.css", "blocks.css", "learn.css"))
    js = "\n".join((SRC / f).read_text() for f in ("blocks.js", "learn.js", "legal.js", "app.js"))
    shell = (SRC / "shell.html").read_text()
    fonts = (f'<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
             f'<link rel="stylesheet" href="{FONTS}">')

    def full(body: str) -> str:
        csp = (f"default-src 'none'; script-src '{sha(js)}'; connect-src 'self'; style-src '{sha(css)}' https://fonts.googleapis.com; "
               "style-src-attr 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src data: 'self' https://i.ytimg.com; media-src 'self'; "
               "frame-src https://www.youtube-nocookie.com https://player.vimeo.com; base-uri 'none'; form-action 'none'")
        return ('<!doctype html><html lang="en-IN"><head><meta charset="utf-8">'
                '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
                f'<title>{TITLE}</title><meta name="description" content="End-of-day Indian market dashboard, stock screener and company pages. Educational, not investment advice.">'
                '<meta name="robots" content="index,follow,noai,noimageai">'
                f'<meta http-equiv="Content-Security-Policy" content="{csp}">{fonts}<style>{css}</style></head>'
                f'<body>{body}<script>{js}</script></body></html>')

    page = full(shell.replace("PERF", ""))
    gz = len(gzip.compress(page.encode(), 9)) / 1024
    perf = (f"<span>This app: {gz:.0f} KB compressed</span><span>No frameworks</span>"
            f"<span>Charts drawn as SVG</span><span>Search, filters and charts run instantly in your browser</span>")
    body = shell.replace("PERF", perf)
    (HERE / "index.html").write_text(full(body))
    if "--fragment" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--fragment") + 1]); out.mkdir(parents=True, exist_ok=True)
        (out / "pulse-fragment.html").write_text(
            f'<title>{TITLE}</title><meta name="claude:viewport-fit-sides" content="cover">{fonts}<style>{css}</style>{body}<script>{js}</script>')
    print(f"index.html {len(full(body))/1024:.1f} KB raw, {gz:.1f} KB gzip")


if __name__ == "__main__":
    main()
