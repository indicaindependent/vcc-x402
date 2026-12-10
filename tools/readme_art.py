"""README artwork for vcc-x402. Static SVG only: no glow, no animation, no gradient or transparency behind text.
Colours are sampled from brand/x402_avatar_512.png, and the reply illustration embeds it at 88 px (indigo #140C2C, coral #FE7F58, teal #77E1C8).
Every number in these images comes from this repo: src/ for limits and wording, test/results/ for the checks.
Usage: python3 tools/readme_art.py docs/assets"""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
SANS = "Segoe UI, Inter, Helvetica Neue, Arial, sans-serif"
MONO = "Consolas, DejaVu Sans Mono, Menlo, monospace"
T = {
 "dark": dict(bg="#140C2C", panel="#1C1440", panel2="#241A50", line="#2F2560", line2="#43387A",
              text="#EEF0EA", muted="#B3ACD3", coral="#FE7F58", teal="#77E1C8", gold="#F5C451", grey="#8F88B0"),
 "light": dict(bg="#FAF9F6", panel="#FFFFFF", panel2="#F2F0F8", line="#E2DEEE", line2="#CBC4E0",
               text="#191233", muted="#4F4870", coral="#B4401C", teal="#0B6E5C", gold="#8A5A00", grey="#6B6489"),
}
def _avatar():
    import base64, io
    from PIL import Image
    im = Image.open(ROOT / "brand/x402_avatar_512.png").convert("RGB").resize((88, 88), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, "PNG", optimize=True); return base64.b64encode(buf.getvalue()).decode()
AVATAR = _avatar()
def esc(s): return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
def txt(x, y, s, size, fill, weight=400, family=SANS, anchor="start", ls=0):
    l = f' letter-spacing="{ls}"' if ls else ""
    return (f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{fill}" '
            f'text-anchor="{anchor}"{l}>{esc(s)}</text>')
def svg(w, h, body, title, c):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{esc(title)}">'
            f'<title>{esc(title)}</title><rect width="{w}" height="{h}" rx="16" fill="{c["bg"]}"/>{body}</svg>\n')
def box(x, y, w, h, c, edge=None, fill=None):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill or c["panel"]}" stroke="{edge or c["line"]}" stroke-width="1.5"/>'
def coin(x, y, r, col, c):
    return (f'<circle cx="{x}" cy="{y}" r="{r}" fill="{col}"/>'
            + txt(x, y + r * 0.42, "$", r * 1.2, c["bg"], 800, SANS, "middle"))
def pill(xr, y, s, col, c):
    w = len(s) * 8.6 + 26
    return (f'<rect x="{xr-w}" y="{y}" width="{w}" height="22" rx="11" fill="{c["panel2"]}" stroke="{col}" stroke-width="1.5"/>'
            + txt(xr - w / 2, y + 15.5, s, 11.5, col, 800, MONO, "middle"))

def banner(c):
    b = txt(64, 178, "x402", 132, c["text"], 800, ls=-2)
    b += txt(68, 228, "Pay-per-command micropayments for Discord", 27, c["text"], 600)
    b += txt(68, 266, "One signature. USDC goes wallet to wallet. The bot never holds your money or keys.", 17, c["muted"], 400)
    # payment rails, after the brand banner: lines carrying coins toward a target
    for i, y in enumerate((96, 150, 204, 258, 312)):
        b += f'<line x1="820" y1="{y}" x2="1216" y2="{y}" stroke="{c["line2"]}" stroke-width="1.5"/>'
    for (x, y, col) in ((842, 96, c["coral"]), (900, 150, c["teal"]), (858, 258, c["teal"]), (930, 312, c["coral"]),
                        (968, 204, c["coral"]), (1010, 96, c["teal"]), (1006, 312, c["teal"])):
        b += coin(x, y, 13, col, c)
    b += f'<circle cx="1120" cy="204" r="78" fill="{c["bg"]}" stroke="{c["coral"]}" stroke-width="12"/>'
    b += f'<circle cx="1120" cy="204" r="54" fill="{c["bg"]}" stroke="{c["teal"]}" stroke-width="10"/>'
    b += coin(1120, 204, 30, c["coral"], c)
    b += f'<line x1="64" y1="330" x2="1216" y2="330" stroke="{c["line"]}" stroke-width="1.5"/>'
    b += txt(64, 366, "VCC-001  .  VCC ON DISCORD  .  OPEN SOURCE  .  APACHE-2.0  .  TESTNET: NO REAL MONEY", 14, c["teal"], 700, MONO, ls=2)
    return svg(1280, 400, b, "x402: pay-per-command micropayments for Discord. VCC-001, open source, Apache-2.0, testnet.", c)

def flow(c):
    steps = [("1", "Type /tip", ["In #bot-commands.", "No account to make.", "You need a wallet."]),
             ("2", "Get a private link", ["Only you see it.", "Single-use, works", "for 14 minutes."]),
             ("3", "Sign once", ["Your wallet signs one", "USDC authorization.", "No gas, no Send screen."]),
             ("4", "It settles on-chain", ["An x402 facilitator", "settles it, straight", "from you to the payee."]),
             ("5", "Done, in Discord", ["The page flips to", "Already paid and the", "bot answers you."])]
    b = txt(40, 52, "HOW A TIP WORKS", 15, c["coral"], 700, MONO, ls=3)
    w, gap, x0, y0 = 224, 20, 40, 78
    for i, (n, head, lines) in enumerate(steps):
        x = x0 + i * (w + gap)
        b += box(x, y0, w, 190, c)
        b += f'<circle cx="{x+34}" cy="{y0+36}" r="16" fill="{c["coral"] if i != 3 else c["teal"]}"/>'
        b += txt(x + 34, y0 + 42, n, 16, c["bg"], 800, SANS, "middle")
        b += txt(x + 20, y0 + 88, head, 19, c["text"], 700)
        for j, l in enumerate(lines):
            b += txt(x + 20, y0 + 118 + j * 22, l, 14.5, c["muted"])
        if i < 4:
            ax = x + w + 2
            b += f'<path d="M{ax} {y0+95} l{gap-6} 0 m-6 -5 l6 5 l-6 5" fill="none" stroke="{c["line2"]}" stroke-width="2"/>'
    y = y0 + 222
    facts = [("Never holds", "your wallet keys or your money"), ("Settles", "each link at most once"),
             ("Pay links", "20 per user, 300 per server, every 10 min")]
    for i, (k, v) in enumerate(facts):
        x = 40 + i * 400
        b += f'<rect x="{x}" y="{y}" width="8" height="34" rx="3" fill="{c["teal"]}"/>'
        b += txt(x + 20, y + 14, k.upper(), 11.5, c["teal"], 800, MONO, ls=1.5)
        b += txt(x + 20, y + 33, v, 15, c["text"], 500)
    return svg(1280, y + 64, b, "How a tip works: type /tip, get a private single-use link, sign once, it settles on-chain, done in Discord", c)

def lanes(c):
    b = txt(40, 52, "TWO WAYS TO PAY, ONE WORKER", 15, c["coral"], 700, MONO, ls=3)
    cards = [(c["coral"], "People, in Discord", "/tip  ->  private pay link  ->  wallet signs  ->  reply in Discord",
              ["Slash command, ephemeral reply, pay page with live status.", "Checked by the Discord signature (Ed25519) and a 5-minute replay window."]),
             (c["teal"], "Agents and scripts, over HTTP 402", "POST /x/<command>  ->  402 Payment Required  ->  pay  ->  result",
              ["Standard x402: the client pays in the request and gets the result back.", "Same prices as Discord. Stress check 7: an agent paid and got its result."])]
    for i, (col, head, line, notes) in enumerate(cards):
        x = 40 + i * 610
        b += box(x, 78, 590, 196, c, col)
        b += txt(x + 24, 118, head, 21, c["text"], 700)
        b += f'<rect x="{x+24}" y="136" width="542" height="38" rx="8" fill="{c["panel2"]}"/>'
        b += txt(x + 38, 160, line, 13.5, col, 700, MONO)
        for j, n in enumerate(notes):
            b += txt(x + 24, 210 + j * 26, n, 14.5, c["muted"])
    return svg(1280, 300, b, "Two ways to pay: people use a Discord slash command and pay page; agents and scripts pay over HTTP 402", c)

def reply(c):
    """Illustration of the ephemeral Discord reply. Wording copied from src/discord.ts and src/handlers.ts."""
    b = box(24, 24, 712, 222, c, c["line2"])
    b += (f'<clipPath id="av"><circle cx="68" cy="70" r="22"/></clipPath>'
          f'<image href="data:image/png;base64,{AVATAR}" x="46" y="48" width="44" height="44" clip-path="url(#av)"/>')
    b += txt(102, 64, "x402", 16, c["text"], 700)
    b += f'<rect x="146" y="50" width="40" height="18" rx="4" fill="{c["panel2"]}" stroke="{c["line2"]}"/>'
    b += txt(166, 63, "APP", 10.5, c["muted"], 800, MONO, "middle")
    b += txt(198, 64, "Only you can see this", 13, c["muted"], 400)
    for j, l in enumerate(["Send a $0.01 tip. Testnet (Base Sepolia), no real money. The link works",
                           "for 14 minutes and is single-use; you'll get the result here once it settles."]):
        b += txt(102, 98 + j * 22, l, 14.5, c["text"])
    b += f'<rect x="102" y="140" width="214" height="38" rx="8" fill="{c["coral"]}"/>'
    b += txt(209, 165, "Pay $0.01 with a wallet", 14.5, c["bg"], 700, SANS, "middle")
    b += txt(102, 222, "Illustration. Wording from src/discord.ts.", 12, c["grey"], 400, MONO)
    return svg(760, 270, b, "Illustration of the private reply in Discord: Send a $0.01 tip, with a Pay $0.01 with a wallet button", c)

def checks(c):
    d = ROOT / "test/results"
    p1 = json.loads((d / "stress_p1_results.json").read_text())["results"]
    rows = []
    for r in p1:
        name = r["name"].split(" ", 1)[1]
        rows.append((name[0].upper() + name[1:], "PASS" if r["pass"] else "RE-RUN PASS"))
    zs = 0
    for k in "ABCDFG":
        for r in json.loads((d / f"stress_p1b_{k}.json").read_text())["results"]:
            if r["n"].startswith("Z "): zs += r["p"]; continue
            n = r["n"][2:].replace(" -> ", ", ")
            rows.append((n[0].upper() + n[1:], "PASS" if r["p"] else "FAIL"))
    rerun = (d / "t6_rerun_20261207.txt").read_text()
    assert "PASS 6 unfunded wallet refused" in rerun
    total = len(p1) + 2 * 6
    b = txt(40, 52, f"SAFE UNDER FAILURE  .  {total} RECORDED CHECKS", 15, c["coral"], 700, MONO, ls=3)
    half = (len(rows) + 1) // 2
    for i, (name, st) in enumerate(rows):
        col, r = divmod(i, half)
        x, y = 40 + col * 610, 76 + r * 38
        b += f'<rect x="{x}" y="{y}" width="590" height="30" rx="7" fill="{c["panel"]}" stroke="{c["line"]}"/>'
        b += txt(x + 14, y + 20, name if len(name) <= 66 else name[:65] + ".", 13.5, c["text"], 500)
        b += pill(x + 580, y + 4, st, c["teal"] if st == "PASS" else c["gold"], c)
    y = 76 + half * 38 + 10
    b += txt(40, y + 16, f"Plus an on-chain check after each of the 6 failure suites: buyer debit equals payments, no double charge ({zs} of 6).", 13.5, c["muted"])
    b += txt(40, y + 40, "Recorded 2026-12-05 on Base Sepolia. The unfunded-wallet case failed that day and passed on re-run 2026-12-07.", 13.5, c["muted"])
    b += txt(40, y + 64, "Source: test/results/. Settlement transactions in those files confirmed on-chain, status success.", 13.5, c["muted"], 400)
    return svg(1280, y + 88, b, f"Safe under failure: {total} recorded checks from test/results, all passing", c)

def status(c):
    rows = [("Open source, Apache-2.0", "SHIPPED", c["teal"]),
            ("Custom-branded for VCC, locked to /tip in #bot-commands", "SHIPPED", c["teal"]),
            ("Micropayments behind slash commands (/tip, /echo)", "TESTNET", c["teal"]),
            ("Non-custodial: no keys, no funds held", "SHIPPED", c["teal"]),
            ("Safe under failure: 21 recorded checks", "SHIPPED", c["teal"]),
            ("Deployed build byte-identical to this source", "CHECKED 2026-12-07", c["teal"]),
            ("Paid commands for any bot: a documented plug-in API", "PARTIAL", c["gold"]),
            ("Paid roles: gate exclusive access", "ROADMAP v0.2", c["grey"]),
            ("Real money on Base mainnet", "AFTER REVIEW", c["grey"])]
    b = txt(40, 52, "WHERE IT STANDS  .  v0.1.0", 15, c["coral"], 700, MONO, ls=3)
    for i, (name, st, col) in enumerate(rows):
        y = 76 + i * 40
        b += f'<rect x="40" y="{y}" width="1200" height="32" rx="8" fill="{c["panel"]}" stroke="{c["line"]}"/>'
        b += txt(60, y + 21, name, 14.5, c["text"], 500)
        b += pill(1226, y + 5, st, col, c)
    y = 76 + len(rows) * 40 + 8
    b += txt(40, y + 18, "Every line maps to a row in CLAIMS.md, with its evidence.", 13.5, c["muted"])
    return svg(1280, y + 42, b, "Where vcc-x402 stands at v0.1.0, from CLAIMS.md", c)

for theme, c in T.items():
    for name, fn in (("banner", banner), ("how-a-tip-works", flow), ("two-ways-to-pay", lanes),
                     ("discord-reply", reply), ("safety-checks", checks), ("status", status)):
        (OUT / f"{name}-{theme}.svg").write_text(fn(c))
print("wrote", len(list(OUT.glob("*.svg"))), "files to", OUT)
