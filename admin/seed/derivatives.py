#!/usr/bin/env python3
"""Publish the three starter lessons on derivatives (with their images).

    .venv/bin/python admin/seed/derivatives.py            # publish to Backblaze
    MM_LEARN_DIR=/tmp/x .venv/bin/python admin/seed/...   # try it on a local folder

Uses the same key as the admin: the site's B2 key (MM_LEARN_* only if set). Running it again updates the same three lessons instead of adding copies.
"""

from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "engine" / "src"))
sys.path.insert(0, str(ROOT / "admin"))

from admin import load_env  # noqa: E402
from mmengine.learn.store import LessonStore  # noqa: E402

SEBI = ("SEBI's study of individual traders in equity F&amp;O found that about <b>9 in 10 lost money</b> "
        "between FY22 and FY24, and the losses grew with how much they traded.")


def lessons(img: dict[str, str]) -> list[dict]:
    return [
        {
            "slug": "what-are-derivatives",
            "title": "What are derivatives?",
            "summary": "Futures, options, forwards and swaps in plain words: contracts whose value comes from something else.",
            "topic": "options", "level": "beginner", "order": 1, "featured": True,
            "tags": ["derivatives", "options", "futures"], "cover": img["family"],
            "blocks": [
                {"type": "text", "html": "A <b>derivative</b> is a contract whose value depends on the price of something else. "
                 "That something is called the <b>underlying</b>. It can be an index like the Nifty 50, a single stock, gold, crude oil or a currency pair such as USD/INR."},
                {"type": "text", "html": "If you hold a Nifty futures contract, you don't own any of the 50 shares. You own a promise whose value rises and falls with the index."},
                {"type": "image", "src": img["family"], "alt": "The underlying in the centre with four kinds of derivative contracts: forward, future, option and swap.",
                 "caption": "The four main kinds of derivative. In India, retail traders mostly meet futures and options on NSE.", "wide": True},
                {"type": "heading", "level": 2, "text": "Why do derivatives exist?"},
                {"type": "list", "style": "bullet", "items": [
                    "<b>Hedging:</b> a farmer can lock in a price for a crop before harvest, and a fund can protect a portfolio against a fall.",
                    "<b>Price discovery:</b> futures prices show what the market expects the underlying to be worth later.",
                    "<b>Speculation:</b> traders take a view on prices with a smaller amount of money than buying the underlying outright.",
                ]},
                {"type": "heading", "level": 2, "text": "The four kinds"},
                {"type": "table", "header": True, "rows": [
                    ["Contract", "What it is", "Where it trades"],
                    ["Forward", "A private deal to buy or sell later at a price fixed today", "Between two parties (over the counter)"],
                    ["Future", "A standard forward with a fixed lot size and expiry date, settled every day", "Exchanges such as NSE and BSE"],
                    ["Option", "The right, but not the duty, to buy (call) or sell (put) at a set price", "Exchanges such as NSE and BSE"],
                    ["Swap", "Two sides exchange cash flows, for example fixed interest for floating", "Mostly between banks and companies"],
                ]},
                {"type": "heading", "level": 2, "text": "Leverage cuts both ways"},
                {"type": "text", "html": "To trade a derivative you usually put up only a <b>margin</b>, a fraction of the contract's full value. "
                 "A small move in the underlying becomes a large move in your money, in either direction."},
                {"type": "callout", "tone": "warning", "title": "Most individual traders lose money", "html": SEBI},
                {"type": "quiz", "question": "What gives a derivative its value?", "options": [
                    "The company that issues it", "The price of an underlying asset such as an index, stock or commodity", "The RBI's interest rate alone"],
                 "answer": 1, "explain": "A derivative is a contract whose value is derived from the price of its underlying."},
                {"type": "callout", "tone": "key", "title": "Key points", "html": "A derivative tracks an underlying. Futures are obligations, options are rights, and both use margin, which magnifies gains and losses."},
            ],
        },
        {
            "slug": "how-futures-work",
            "title": "How futures work: lots, margin and daily settlement",
            "summary": "What happens to your money each day you hold a Nifty or stock future, with a worked example.",
            "topic": "options", "level": "beginner", "order": 2,
            "tags": ["derivatives", "futures", "margin"], "cover": img["mtm"],
            "blocks": [
                {"type": "text", "html": "A <b>futures contract</b> is an agreement to buy or sell the underlying at a fixed price on a set date, the <b>expiry</b>. "
                 "On NSE every contract has a standard size, called the <b>lot size</b>, and both the buyer and the seller must honour it."},
                {"type": "heading", "level": 2, "text": "Contract value and margin"},
                {"type": "formula", "text": "Contract value = Futures price × Lot size", "caption": "At 24,000 with an example lot of 75, one Nifty lot is worth ₹18,00,000."},
                {"type": "text", "html": "You don't pay the full ₹18 lakh. The exchange asks for an <b>initial margin</b>, a deposit that covers a bad day's loss. "
                 "It is set by the clearing corporation and changes with volatility, but it is typically a small fraction of the contract value."},
                {"type": "callout", "tone": "note", "title": "Lot sizes change", "html": "NSE revises lot sizes from time to time. The 75 here is an example; check the current lot size on nseindia.com before you work out a real position."},
                {"type": "heading", "level": 2, "text": "Mark-to-market: settled every day"},
                {"type": "text", "html": "Unlike a forward, a future doesn't wait until expiry to settle. At the end of every trading day your position is valued at that day's "
                 "<b>settlement price</b>. Gains are added to your margin account and losses are taken out the same day. This is called <b>mark-to-market</b> (MTM)."},
                {"type": "image", "src": img["mtm"], "alt": "Bar chart of daily mark-to-market profit and loss over four days for one lot of Nifty futures bought at 24,000.",
                 "caption": "Bought at 24,000: +₹9,000, −₹10,500, +₹5,250 and +₹11,250 over four days, a total of +₹15,000.", "wide": True},
                {"type": "table", "header": True, "rows": [
                    ["Day", "Settlement price", "Change", "Profit or loss (× 75)"],
                    ["1", "24,120", "+120", "+₹9,000"], ["2", "23,980", "−140", "−₹10,500"],
                    ["3", "24,050", "+70", "+₹5,250"], ["4", "24,200", "+150", "+₹11,250"],
                ], "caption": "The total, ₹15,000, equals (24,200 − 24,000) × 75. MTM only changes when the money moves, not how much."},
                {"type": "heading", "level": 2, "text": "Margin calls"},
                {"type": "text", "html": "If losses take your margin account below the required level, your broker asks you to add money: a <b>margin call</b>. "
                 "If you don't, the broker can close your position at the market price, locking in the loss."},
                {"type": "heading", "level": 2, "text": "Expiry"},
                {"type": "text", "html": "Index and stock futures on NSE are <b>cash-settled</b> or <b>physically settled</b> depending on the contract: index futures settle in cash, "
                 "while stock futures held to expiry lead to delivery of the shares. Most traders close or roll their position before expiry."},
                {"type": "quiz", "question": "You buy one lot of 75 at 24,000 and the next day's settlement price is 23,900. What happens that evening?", "options": [
                    "Nothing until expiry", "₹7,500 is taken from your margin account", "₹7,500 is added to your margin account"],
                 "answer": 1, "explain": "The price fell 100 points; 100 × 75 = ₹7,500 is debited the same day under mark-to-market."},
                {"type": "callout", "tone": "warning", "title": "Losses can exceed your margin", "html": "A future has no built-in limit on losses. A large gap move can wipe out the margin and more."},
                {"type": "callout", "tone": "warning", "title": "Most individual traders lose money", "html": SEBI},
            ],
        },
        {
            "slug": "options-calls-and-puts",
            "title": "Options basics: calls, puts and payoff",
            "summary": "What a call and a put give you, what the premium buys, and how to read a payoff chart.",
            "topic": "options", "level": "beginner", "order": 3,
            "tags": ["derivatives", "options", "payoff"], "cover": img["payoff"],
            "blocks": [
                {"type": "text", "html": "An <b>option</b> gives its buyer a <b>right</b> without a duty. The buyer pays a price for that right, called the <b>premium</b>, to the seller (the <b>writer</b>)."},
                {"type": "list", "style": "bullet", "items": [
                    "A <b>call</b> is the right to buy the underlying at a set price, the <b>strike</b>. It gains when the price rises above the strike.",
                    "A <b>put</b> is the right to sell at the strike. It gains when the price falls below the strike.",
                ]},
                {"type": "image", "src": img["payoff"], "alt": "Two payoff charts at expiry: a long call with strike 24,000 and premium 150, and a long put with strike 24,000 and premium 140.",
                 "caption": "At expiry the buyer's loss is capped at the premium, and the gain grows the further the index moves past the break-even.", "wide": True},
                {"type": "heading", "level": 2, "text": "Reading the payoff chart"},
                {"type": "text", "html": "The flat part is the premium you lose if the option expires worthless. The sloped part shows the gain once the index passes the strike. "
                 "The point where the line crosses zero is the <b>break-even</b>."},
                {"type": "formula", "text": "Call break-even = Strike + Premium      Put break-even = Strike − Premium",
                 "caption": "24,000 + 150 = 24,150 for the call; 24,000 − 140 = 23,860 for the put."},
                {"type": "heading", "level": 2, "text": "In, at or out of the money"},
                {"type": "table", "header": True, "rows": [
                    ["", "Call (strike 24,000)", "Put (strike 24,000)"],
                    ["Nifty at 24,300", "In the money", "Out of the money"],
                    ["Nifty at 24,000", "At the money", "At the money"],
                    ["Nifty at 23,700", "Out of the money", "In the money"],
                ]},
                {"type": "heading", "level": 2, "text": "Buyer versus seller"},
                {"type": "text", "html": "The option seller collects the premium up front but takes on the duty: if the buyer exercises, the seller pays the difference. "
                 "That is why sellers must post margin, and why a sold option can lose much more than the premium received."},
                {"type": "callout", "tone": "tip", "title": "Time works against the buyer", "html": "An option loses value as expiry gets closer if the index doesn't move. This decay is called <b>theta</b>. Try the practice payoff builder on the Options page (it uses made-up numbers, not today's prices) to see it."},
                {"type": "quiz", "question": "You buy a 24,000 call for a premium of 150. Where must Nifty be at expiry for you to break even?", "options": ["23,850", "24,000", "24,150"],
                 "answer": 2, "explain": "Strike plus premium: 24,000 + 150 = 24,150. Below that, the call doesn't earn back what you paid."},
                {"type": "callout", "tone": "warning", "title": "Most option buyers lose the premium", "html": SEBI},
            ],
        },
    ]


def main() -> int:
    load_env(ROOT / ".env")
    store = LessonStore()
    img = {name: store.put_media((HERE / "derivatives" / f"{name}.png").read_bytes())["src"] for name in ("family", "mtm", "payoff")}
    existing = {x["slug"]: x for x in store.all()}
    for lesson in lessons(img):
        if lesson["slug"] in existing:
            lesson["id"] = existing[lesson["slug"]]["id"]
        saved = store.save(lesson | {"status": "published", "author": "InsideMarket"})
        print(f"published #learn/{saved['slug']}  ({len(saved['blocks'])} blocks, {saved['minutes']} min)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
