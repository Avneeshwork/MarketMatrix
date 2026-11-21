#!/usr/bin/env python3
"""Build the Market Pulse mockup as one static HTML file.

This is the production architecture in miniature: read the nightly export
(here, sample JSON), render every number and chart to HTML and inline SVG at
build time, and ship a single file with no API calls, no web fonts and almost
no JavaScript. Run:  python3 mockup/build.py
Outputs:
  mockup/index.html        full page with a hash-based Content Security Policy
  <out>/pulse-fragment.html  same page without <html>/<head> (for previews), if --fragment <out> is given
"""
from __future__ import annotations

import base64
import gzip
import hashlib
import json
import random
import sys
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = json.loads((HERE / "data" / "sample-pulse.json").read_text())


# ---------- formatting ----------
def inr(x: float, dp: int = 2) -> str:
    """Indian digit grouping: 12,34,567.89"""
    neg = x < 0
    s = f"{abs(x):.{dp}f}"
    whole, _, frac = s.partition(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join(groups + [tail])
    out = whole + ("." + frac if frac else "")
    return ("−" if neg else "") + out


def signed(x: float, dp: int = 2, suffix: str = "") -> str:
    sign = "+" if x > 0 else ("−" if x < 0 else "")
    return f"{sign}{inr(abs(x), dp)}{suffix}"


def tone(x: float, invert: bool = False) -> str:
    if x == 0:
        return "flat"
    up = x > 0
    if invert:
        up = not up
    return "up" if up else "down"


# ---------- charts (inline SVG, drawn once at build time) ----------
def sparkline(seed: int, pct: float, w: int = 132, h: int = 40) -> str:
    rnd = random.Random(seed)
    v, pts = 100.0, []
    drift = pct / 30
    for i in range(30):
        v += rnd.gauss(drift * 0.6, 0.45)
        pts.append(v)
    pts[-1] = pts[-2] * (1 + pct / 100)  # last step matches the day's move
    lo, hi = min(pts), max(pts)
    rng = (hi - lo) or 1
    xy = [(i * (w - 4) / 29 + 2, h - 4 - (p - lo) / rng * (h - 8)) for i, p in enumerate(pts)]
    line = " ".join(f"{x:.1f},{y:.1f}" for x, y in xy)
    area = f"M2,{h} L" + " L".join(f"{x:.1f},{y:.1f}" for x, y in xy) + f" L{w-2},{h} Z"
    lx, ly = xy[-1]
    return (
        f'<svg class="spark" viewBox="0 0 {w} {h}" preserveAspectRatio="none" aria-hidden="true">'
        f'<path class="spark-area" d="{area}"/>'
        f'<polyline class="spark-line" vector-effect="non-scaling-stroke" points="{line}"/></svg>'
    )


def flows_chart(rows: list[dict]) -> str:
    W, H, L, R, T, B = 640, 236, 52, 12, 14, 30
    pw, ph = W - L - R, H - T - B
    vmax = max(max(abs(r["fii"]), abs(r["dii"])) for r in rows)
    step = 1000
    top = (int(vmax / step) + 1) * step
    y = lambda v: T + (top - v) / (2 * top) * ph
    gw = pw / len(rows)
    bw = gw * 0.30
    out = [f'<svg class="chart" viewBox="0 0 {W} {H}" role="img" '
           f'aria-label="FII and DII net cash flows, last {len(rows)} sessions, in rupees crore">']
    for t in range(-top, top + 1, step):
        cls = "zero" if t == 0 else "grid"
        out.append(f'<line class="{cls}" x1="{L}" x2="{W-R}" y1="{y(t):.1f}" y2="{y(t):.1f}"/>')
        out.append(f'<text class="tick" x="{L-8}" y="{y(t)+4:.1f}" text-anchor="end">{signed(t, 0) if t else "0"}</text>')
    for i, r in enumerate(rows):
        gx = L + i * gw + gw / 2
        for j, key in enumerate(("fii", "dii")):
            v = r[key]
            x = gx - bw - 1 if j == 0 else gx + 1
            y0, y1 = sorted((y(0), y(v)))
            last = " last" if i == len(rows) - 1 else ""
            out.append(f'<rect class="bar {key}{last}" x="{x:.1f}" y="{y0:.1f}" width="{bw:.1f}" '
                       f'height="{max(y1-y0, 1):.1f}" rx="2"><title>{key.upper()} {signed(v, 0)} cr</title></rect>')
        day = int(r["d"][8:])
        label = f"{day} Nov" if i == 0 else str(day)
        out.append(f'<text class="tick" x="{gx:.1f}" y="{H-10}" text-anchor="middle">{label}</text>')
    out.append("</svg>")
    return "".join(out)


def breadth_bar(a: int, d: int, u: int) -> str:
    tot = a + d + u
    W = 400
    wa, wu = a / tot * W, u / tot * W
    wd = W - wa - wu
    return (
        f'<svg class="bbar" viewBox="0 0 {W} 14" preserveAspectRatio="none" role="img" '
        f'aria-label="{a} advances, {d} declines, {u} unchanged">'
        f'<rect class="b-up" x="0" y="0" width="{wa:.1f}" height="14"/>'
        f'<rect class="b-flat" x="{wa:.1f}" y="0" width="{wu:.1f}" height="14"/>'
        f'<rect class="b-down" x="{wa+wu:.1f}" y="0" width="{wd:.1f}" height="14"/></svg>'
    )


def delivery_rows(rows: list[dict]) -> str:
    out = []
    for r in rows:
        diff = r["pct"] - r["avg20"]
        out.append(
            f'<li><span class="dl-name">{escape(r["name"])}</span>'
            f'<svg class="dl-bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">'
            f'<rect class="dl-track" x="0" y="2" width="100" height="6" rx="3"/>'
            f'<rect class="dl-fill" x="0" y="2" width="{r["pct"]:.1f}" height="6" rx="3"/>'
            f'<rect class="dl-avg" x="{r["avg20"]-0.4:.1f}" y="0" width="0.8" height="10"/></svg>'
            f'<span class="num dl-val">{r["pct"]:.1f}%</span>'
            f'<span class="num dl-diff {tone(diff)}">{signed(diff, 1)}</span></li>'
        )
    return "".join(out)


def heat_class(p: float, scale: float) -> str:
    t = min(abs(p) / scale, 1)
    lvl = 1 + min(int(t * 5), 4)
    return f"h-{'u' if p >= 0 else 'd'}{lvl}"


SCALES = {"1D": 3, "1W": 5, "1M": 8, "1Y": 20}


def heatmaps(sectors: list[dict]) -> str:
    out = []
    for per, scale in SCALES.items():
        rows = sorted(sectors, key=lambda s: s["p"][per], reverse=True)
        cells = "".join(
            f'<li class="cell {heat_class(s["p"][per], scale)}"><span class="cell-name">{escape(s["name"])}</span>'
            f'<span class="num cell-val">{signed(s["p"][per], 2, "%")}</span></li>'
            for s in rows
        )
        out.append(f'<ol class="heat heat-{per}" aria-label="Sector returns, {per}">{cells}</ol>')
    return "".join(out)


# ---------- page ----------
CSS = r"""
/* Layout: one column of answer-first cards; a 12-col grid from 900px. Phone first. */
:root{
  --bg:#F4F6F8; --surface:#FFFFFF; --sunk:#EEF1F4; --ink:#0F1720; --muted:#5A6676; --line:#E1E5EA;
  --accent:#0A6C8C; --accent-soft:#DCEEF4; --dii:#B7791F;
  --up:#0E8A4E; --down:#C9372C; --flat:#8A94A3;
  --hu1:#E3F4EA; --hu2:#C6E8D3; --hu3:#9ED6B4; --hu4:#6FC293; --hu5:#3FA672;
  --hd1:#FBE7E5; --hd2:#F5CBC6; --hd3:#EEA59D; --hd4:#E27A70; --hd5:#CE5045;
  --font:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,"SF Mono","Cascadia Mono","Roboto Mono",Menlo,Consolas,monospace;
  --r:12px;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#0A0E13; --surface:#11171E; --sunk:#0D1218; --ink:#E6EBF1; --muted:#8D99A8; --line:#1F2833;
  --accent:#4CB8D8; --accent-soft:#12303B; --dii:#E0A84A;
  --up:#31C27A; --down:#F2665B; --flat:#6B7685;
  --hu1:#10261C; --hu2:#123A27; --hu3:#145233; --hu4:#176B41; --hu5:#1B8A53;
  --hd1:#2A1513; --hd2:#3D1916; --hd3:#561E1A; --hd4:#72241E; --hd5:#922B23;
  color-scheme:dark}}
:root[data-theme="dark"]{
  --bg:#0A0E13; --surface:#11171E; --sunk:#0D1218; --ink:#E6EBF1; --muted:#8D99A8; --line:#1F2833;
  --accent:#4CB8D8; --accent-soft:#12303B; --dii:#E0A84A;
  --up:#31C27A; --down:#F2665B; --flat:#6B7685;
  --hu1:#10261C; --hu2:#123A27; --hu3:#145233; --hu4:#176B41; --hu5:#1B8A53;
  --hd1:#2A1513; --hd2:#3D1916; --hd3:#561E1A; --hd4:#72241E; --hd5:#922B23;
  color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 var(--font);-webkit-font-smoothing:antialiased}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);z-index:10;background:var(--surface)}
.num{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}
a{color:var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
.gutter{padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
.inner{max-width:1200px;margin:0 auto}

/* header */
.top{position:sticky;top:env(safe-area-inset-top,0px);z-index:5;background:var(--surface);border-bottom:1px solid var(--line)}
.top .inner{display:flex;align-items:center;gap:20px;height:56px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.01em;color:var(--ink);text-decoration:none;white-space:nowrap}
.brand svg{width:26px;height:26px}
.brand small{font-weight:600;color:var(--accent);font-size:13px;padding:2px 8px;border-radius:999px;background:var(--accent-soft)}
.nav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;flex:1;min-width:0}
.nav::-webkit-scrollbar{display:none}
.nav a{color:var(--muted);text-decoration:none;font-weight:500;font-size:14px;padding:8px 12px;border-radius:8px;white-space:nowrap}
.nav a:hover{color:var(--ink);background:var(--sunk)}
.nav a[aria-current]{color:var(--ink);background:var(--sunk)}
.nav .soon{opacity:.55}
.theme{flex:none;width:36px;height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink);cursor:pointer;display:grid;place-items:center}
.theme svg{width:18px;height:18px}
.strip{background:var(--sunk);border-bottom:1px solid var(--line);font-size:12.5px;color:var(--muted)}
.strip .inner{display:flex;gap:6px 18px;flex-wrap:wrap;padding-block:7px}
.strip b{color:var(--ink);font-weight:600}
.sample{color:var(--dii);font-weight:600}

/* hero */
main{padding-block:24px 48px}
.hero{display:grid;gap:6px;margin-bottom:20px}
.eyebrow{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.hero h1{margin:0;font-size:clamp(20px,2.6vw,28px);line-height:1.25;letter-spacing:-.015em;font-weight:650;max-width:62ch;text-wrap:balance}

/* index tiles */
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:16px}
.tile{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:14px 16px 12px;display:grid;min-width:0}
.tile .name{font-size:13px;color:var(--muted);font-weight:600}
.tile .close{font-size:24px;font-weight:650;letter-spacing:-.02em;line-height:1.2;margin-top:2px}
.tile .chg{font-size:13px;font-weight:600;white-space:nowrap}
.tile .spark{width:100%;height:34px;margin-top:8px;display:block}
.up{color:var(--up)} .down{color:var(--down)} .flat{color:var(--flat)}
.spark-line{fill:none;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.spark-area{opacity:.14;stroke:none}
.tile.up .spark-line,.tile.up .spark-dot{stroke:var(--up);fill:var(--up)} .tile.up .spark-line{fill:none} .tile.up .spark-area{fill:var(--up)}
.tile.down .spark-line,.tile.down .spark-dot{stroke:var(--down);fill:var(--down)} .tile.down .spark-line{fill:none} .tile.down .spark-area{fill:var(--down)}
.tile .chg.up,.tile .chg.down{color:inherit}
.tile.flat .spark-line{stroke:var(--flat)} .tile.flat .spark-dot{fill:var(--flat)} .tile.flat .spark-area{fill:var(--flat)} .tile.flat .chg{color:var(--muted)}
.tile.up .chg{color:var(--up)} .tile.down .chg{color:var(--down)}
.tile .close{color:var(--ink)}

/* cards grid */
.grid{display:grid;gap:16px}
@media (min-width:900px){.grid{grid-template-columns:repeat(12,1fr)}.s8{grid-column:span 8}.s4{grid-column:span 4}.s7{grid-column:span 7}.s5{grid-column:span 5}.s6{grid-column:span 6}}
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:18px;min-width:0;scroll-margin-top:72px}
.card-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.card h2{margin:0;font-size:16px;font-weight:650;letter-spacing:-.01em}
.card .sub{font-size:13px;color:var(--muted)}
.kpi{display:flex;gap:20px;flex-wrap:wrap;margin-bottom:14px}
.kpi div{display:grid}
.kpi dt{font-size:12px;color:var(--muted);font-weight:600}
.kpi dd{margin:0;font-size:20px;font-weight:650;letter-spacing:-.01em}

/* term tooltips: CSS only */
.term{all:unset;cursor:help;border-bottom:1px dotted var(--muted);position:relative}
.term::after{content:attr(data-tip);position:absolute;left:0;top:calc(100% + 8px);width:min(260px,70vw);padding:8px 10px;border-radius:8px;background:var(--ink);color:var(--bg);font-size:12.5px;font-weight:450;line-height:1.4;letter-spacing:0;text-transform:none;opacity:0;pointer-events:none;transform:translateY(-2px);transition:opacity .12s,transform .12s;z-index:4}
.term:hover::after,.term:focus-visible::after{opacity:1;transform:none}

/* segmented period switch: radios + CSS, no JS */
.seg{display:inline-flex;background:var(--sunk);border:1px solid var(--line);border-radius:9px;padding:2px}
.seg input{position:absolute;opacity:0;pointer-events:none}
.seg label{font-size:12.5px;font-weight:600;color:var(--muted);padding:4px 10px;border-radius:7px;cursor:pointer}
.seg input:checked+label{background:var(--surface);color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.seg input:focus-visible+label{outline:2px solid var(--accent)}
.heat{display:none;list-style:none;margin:0;padding:0;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px}
#sectors:has(#p1D:checked) .heat-1D,#sectors:has(#p1W:checked) .heat-1W,#sectors:has(#p1M:checked) .heat-1M,#sectors:has(#p1Y:checked) .heat-1Y{display:grid}
.cell{border-radius:8px;padding:10px 12px;display:grid;gap:2px;min-height:64px;align-content:center}
.cell-name{font-size:13px;font-weight:600;line-height:1.25}
.cell-val{font-size:17px;font-weight:650}
.h-u1{background:var(--hu1)}.h-u2{background:var(--hu2)}.h-u3{background:var(--hu3)}.h-u4{background:var(--hu4)}.h-u5{background:var(--hu5)}
.h-d1{background:var(--hd1)}.h-d2{background:var(--hd2)}.h-d3{background:var(--hd3)}.h-d4{background:var(--hd4)}.h-d5{background:var(--hd5)}
.legend{display:flex;gap:14px;flex-wrap:wrap;margin-top:12px;font-size:12px;color:var(--muted)}
.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}

/* breadth */
.bbar{width:100%;height:14px;border-radius:7px;display:block;margin:4px 0 8px}
.b-up{fill:var(--up)}.b-down{fill:var(--down)}.b-flat{fill:var(--flat)}
.brow{display:flex;justify-content:space-between;font-size:13px;font-weight:600}
.stats{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:0}
.stats li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line);font-size:14px}
.stats li span:first-child{color:var(--muted)}
.stats b{font-weight:650}

/* flows chart */
.chart-wrap{overflow-x:auto;direction:rtl}
.chart{width:100%;min-width:520px;height:auto;display:block;direction:ltr}
.chart .grid{stroke:var(--line);stroke-width:1}
.chart .zero{stroke:var(--muted);stroke-width:1}
.chart .tick{fill:var(--muted);font-size:11px;font-family:var(--font)}
.bar.fii{fill:var(--accent)} .bar.dii{fill:var(--dii)}
.bar{opacity:.55} .bar.last{opacity:1}
.keys{display:flex;gap:12px}.vs{font-size:14px}
.key{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);font-weight:600}
.key i{width:10px;height:10px;border-radius:3px;display:inline-block}
.k-fii{background:var(--accent)}.k-dii{background:var(--dii)}

/* delivery */
.dl{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.dl li{display:grid;grid-template-columns:minmax(76px,1fr) 2fr auto auto;gap:10px;align-items:center;font-size:13.5px}
.dl-bar{width:100%;height:10px}
.dl-track{fill:var(--sunk)} .dl-fill{fill:var(--accent)} .dl-avg{fill:var(--ink)}
.dl-val{font-weight:650;min-width:46px;text-align:right}
.dl-diff{font-size:12.5px;font-weight:600;min-width:40px;text-align:right}

/* results */
.cal{list-style:none;margin:0;padding:0;display:grid;gap:0}
.cal li{display:grid;grid-template-columns:92px 1fr auto;gap:12px;align-items:center;padding:11px 0;border-top:1px solid var(--line)}
.cal li:first-child{border-top:0;padding-top:0}
.cal .day{font-weight:650;font-size:14px}
.cal .co{font-size:13.5px;color:var(--muted);min-width:0}
.cal .count{font-size:12.5px;font-weight:600;color:var(--accent);background:var(--accent-soft);border-radius:999px;padding:2px 9px;white-space:nowrap}

/* derivatives */
.ctx{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px}
.ctx div{background:var(--sunk);border-radius:10px;padding:12px}
.ctx dt{font-size:12px;color:var(--muted);font-weight:600}
.ctx dd{margin:2px 0 0;font-size:20px;font-weight:650}
.note{font-size:12.5px;color:var(--muted);margin:12px 0 0}

/* footer */
footer{border-top:1px solid var(--line);background:var(--surface);font-size:13px;color:var(--muted)}
footer .inner{padding-block:24px;display:grid;gap:10px;max-width:1200px}
footer p{margin:0;max-width:90ch}
.perf{display:inline-flex;gap:8px;flex-wrap:wrap}
.perf span{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600;color:var(--ink)}
@media (max-width:520px){.tiles{grid-template-columns:1fr 1fr;gap:8px}.tile:first-child{grid-column:1/-1}.tile{padding:12px}.tile .close{font-size:19px}.tile .chg{font-size:12px}.top .inner{gap:10px}.brand small{display:none}.cal li{grid-template-columns:96px 1fr;row-gap:4px}.cal .day{white-space:nowrap}.cal .count{grid-column:2;justify-self:start}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
"""

JS = r"""(function(){var r=document.documentElement,b=document.getElementById('theme');function cur(){return r.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}try{var s=localStorage.getItem('mm-theme');if(s)r.dataset.theme=s}catch(e){}b.addEventListener('click',function(){var n=cur()==='dark'?'light':'dark';r.dataset.theme=n;try{localStorage.setItem('mm-theme',n)}catch(e){}});})();"""

LOGO = ('<svg viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="7" fill="var(--accent)"/>'
        '<g fill="var(--surface)"><rect x="6" y="14" width="3" height="6" rx="1"/><rect x="11.5" y="10" width="3" height="10" rx="1"/>'
        '<rect x="17" y="6" width="3" height="14" rx="1"/></g></svg>')
SUN = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'
       '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>')


def term(word: str, tip: str) -> str:
    return f'<button type="button" class="term" data-tip="{escape(tip)}">{escape(word)}</button>'


def body() -> str:
    d = DATA
    tiles = []
    for ix in d["indices"]:
        t = "flat" if ix.get("invert") else tone(ix["pct"])
        arrow = "▲" if ix["pct"] > 0 else "▼"
        tiles.append(
            f'<article class="tile {t}" aria-label="{escape(ix["name"])}">'
            f'<span class="name">{escape(ix["name"])}</span>'
            f'<span class="num close">{inr(ix["close"])}</span>'
            f'<span class="num chg">{arrow} {signed(ix["chg"])} ({signed(ix["pct"], 2, "%")})</span>'
            f'{sparkline(ix["seed"], ix["pct"])}</article>'
        )
    b = d["breadth"]
    adr = b["advances"] / b["declines"]
    f_today = d["flows"][-1]
    mtd = d["flows_mtd"]
    dv = d["delivery"]
    dx = d["derivatives"]
    seg = "".join(
        f'<input type="radio" name="per" id="p{p}"{" checked" if p == "1D" else ""}><label for="p{p}">{p}</label>'
        for p in SCALES
    )
    cal = "".join(
        f'<li><span class="day">{escape(r["day"])}</span><span class="co">{escape(", ".join(r["names"]))}'
        f'{" and others" if r["count"] > len(r["names"]) else ""}</span>'
        f'<span class="count num">{r["count"]} companies</span></li>'
        for r in d["results"]
    )
    return f"""
<header class="top gutter"><div class="inner">
  <a class="brand" href="#" aria-label="MarketMatrix home">{LOGO}<span>MarketMatrix</span><small>Pulse</small></a>
  <nav class="nav" aria-label="Sections">
    <a href="#" aria-current="page">Today</a><a href="#sectors">Sectors</a><a href="#flows">FII / DII</a>
    <a href="#breadth">Breadth</a><a href="#results">Results</a><a class="soon" href="#" aria-disabled="true">Learn (soon)</a>
  </nav>
  <button class="theme" id="theme" type="button" aria-label="Switch light or dark theme">{SUN}</button>
</div></header>
<div class="strip gutter"><div class="inner">
  <span><b>End of day</b> {escape(d["trading_day_label"])}, NSE close</span>
  <span>Educational. Not investment advice.</span>
  <span class="sample">Mockup: all numbers are sample data</span>
</div></div>

<main class="gutter"><div class="inner">
  <section class="hero" aria-labelledby="verdict">
    <span class="eyebrow">Market pulse · {escape(d["trading_day_label"])}</span>
    <h1 id="verdict">{escape(d["verdict"])}</h1>
  </section>

  <section class="tiles" aria-label="Headline indices">{''.join(tiles)}</section>

  <div class="grid">
    <section class="card s8" id="sectors" aria-labelledby="h-sec">
      <div class="card-h"><div><h2 id="h-sec">Sector moves</h2><span class="sub">NSE sectoral indices, sorted by return</span></div>
        <div class="seg" role="radiogroup" aria-label="Period">{seg}</div></div>
      {heatmaps(d["sectors"])}
      <div class="legend"><span><i class="h-d5"></i>Falling</span><span><i class="h-u5"></i>Rising</span><span>Deeper colour means a bigger move for the period</span></div>
    </section>

    <section class="card s4" id="breadth" aria-labelledby="h-br">
      <div class="card-h"><div><h2 id="h-br">{term("Breadth", "How many stocks rose versus fell. A rally with strong breadth is broad, not carried by a few heavyweights.")}</h2><span class="sub">All NSE stocks</span></div></div>
      <div class="brow num"><span class="up">{inr(b["advances"],0)} up</span><span class="flat">{b["unchanged"]}</span><span class="down">{inr(b["declines"],0)} down</span></div>
      {breadth_bar(b["advances"], b["declines"], b["unchanged"])}
      <ul class="stats">
        <li><span>Advance / decline ratio</span><b class="num">{adr:.2f}</b></li>
        <li><span>52-week highs / lows</span><b class="num"><span class="up">{b["highs_52w"]}</span> / <span class="down">{b["lows_52w"]}</span></b></li>
        <li><span>{term("Above 200-day average", "Share of Nifty 500 stocks trading above their 200-day moving average, a common gauge of the longer trend.")}</span><b class="num">{b["above_200dma_pct"]:.1f}% <span class="up">{signed(b["above_200dma_pct"]-b["above_200dma_prev"],1)}</span></b></li>
      </ul>
    </section>

    <section class="card s7" id="flows" aria-labelledby="h-fl">
      <div class="card-h"><div><h2 id="h-fl">{term("FII / DII", "Net cash-market buying by foreign institutional investors (FII) and domestic institutions such as mutual funds (DII), in rupees crore.")} net flows</h2><span class="sub">Cash market, last 10 sessions, ₹ crore</span></div>
        <div class="keys"><span class="key"><i class="k-fii"></i>FII</span><span class="key"><i class="k-dii"></i>DII</span></div></div>
      <dl class="kpi">
        <div><dt>FII today</dt><dd class="num {tone(f_today["fii"])}">{signed(f_today["fii"],0)} cr</dd></div>
        <div><dt>DII today</dt><dd class="num {tone(f_today["dii"])}">{signed(f_today["dii"],0)} cr</dd></div>
        <div><dt>FII month to date</dt><dd class="num {tone(mtd["fii"])}">{signed(mtd["fii"],0)} cr</dd></div>
        <div><dt>DII month to date</dt><dd class="num {tone(mtd["dii"])}">{signed(mtd["dii"],0)} cr</dd></div>
      </dl>
      <div class="chart-wrap">{flows_chart(d["flows"])}</div>
    </section>

    <section class="card s5" id="delivery" aria-labelledby="h-dl">
      <div class="card-h"><div><h2 id="h-dl">{term("Delivery", "Share of traded volume taken as delivery rather than squared off the same day. Higher delivery suggests longer-term buying.")} by sector</h2><span class="sub">Today, with a tick at the 20-day average</span></div></div>
      <dl class="kpi"><div><dt>Market-wide delivery</dt><dd class="num">{dv["market_pct"]:.1f}% <span class="up vs">{signed(dv["market_pct"]-dv["avg20_pct"],1)} vs avg</span></dd></div></dl>
      <ul class="dl">{delivery_rows(dv["sectors"])}</ul>
    </section>

    <section class="card s6" id="results" aria-labelledby="h-rs">
      <div class="card-h"><div><h2 id="h-rs">Results calendar</h2><span class="sub">Quarterly results due next week</span></div></div>
      <ul class="cal">{cal}</ul>
    </section>

    <section class="card s6" id="context" aria-labelledby="h-cx">
      <div class="card-h"><div><h2 id="h-cx">Derivatives context</h2><span class="sub">Index options only, shown as context</span></div></div>
      <dl class="ctx">
        <div><dt>{term("Nifty put-call ratio", "Open interest in puts divided by calls on Nifty options. Read it as a mood gauge, not a signal.")}</dt><dd class="num">{dx["nifty_pcr"]:.2f}</dd></div>
        <div><dt>Previous session</dt><dd class="num">{dx["nifty_pcr_prev"]:.2f}</dd></div>
        <div><dt>Index open interest</dt><dd class="num up">{signed(dx["index_oi_chg_pct"],1,"%")}</dd></div>
      </dl>
      <p class="note">Shown to explain the day, never as a trade idea. Market Pulse names no stock to buy or sell.</p>
    </section>
  </div>
</div></main>

<footer class="gutter"><div class="inner">
  <p><b>Educational content only.</b> MarketMatrix is not a SEBI-registered research analyst or investment adviser. Nothing here is a recommendation to buy, sell or hold any security. Data is end of day and derived from exchange closing figures.</p>
  <div class="perf">PERF_BADGES</div>
</div></footer>
"""


def sha(s: str) -> str:
    return "sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()


def build() -> None:
    page_body = body()
    title = "MarketMatrix Pulse"
    head_meta = (
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        f'<title>{title}</title>'
        '<meta name="description" content="End-of-day Indian market dashboard: indices, sectors, FII/DII flows, breadth, delivery and results calendar.">'
        '<meta name="robots" content="index,follow,noai,noimageai">'
        '<meta name="color-scheme" content="light dark">'
    )

    def assemble(perf: str) -> tuple[str, str]:
        b = page_body.replace("PERF_BADGES", perf)
        css = CSS
        csp = (f"default-src 'none'; style-src '{sha(css)}'; script-src '{sha(JS)}'; img-src data:; base-uri 'none'; form-action 'none'")
        full = (f'<!doctype html><html lang="en-IN"><head>{head_meta}'
                f'<meta http-equiv="Content-Security-Policy" content="{csp}">'
                f'<style>{css}</style></head><body>{b}<script>{JS}</script></body></html>')
        frag = (f'<title>{title}</title><meta name="claude:viewport-fit-sides" content="cover">'
                f'<style>{css}</style>{b}<script>{JS}</script>')
        return full, frag

    full, _ = assemble("")
    gz = len(gzip.compress(full.encode(), 9))
    badges = (f'<span>This page: {gz/1024:.0f} KB compressed</span><span>1 request</span>'
              f'<span>0 web fonts</span><span>{len(JS)/1024:.1f} KB JavaScript</span><span>Works with JavaScript off</span>')
    full, frag = assemble(badges)
    (HERE / "index.html").write_text(full)
    if "--fragment" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--fragment") + 1])
        out.mkdir(parents=True, exist_ok=True)
        (out / "pulse-fragment.html").write_text(frag)
    print(f"index.html: {len(full)/1024:.1f} KB raw, {len(gzip.compress(full.encode(), 9))/1024:.1f} KB gzip")


if __name__ == "__main__":
    build()
