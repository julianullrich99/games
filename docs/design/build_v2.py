#!/usr/bin/env python3
"""Builds two more mockups as self-contained HTML (fonts and images inlined):

  d-papier-lobby.html   lobby (TV + phones) in a light paper cut-out look
  e-hitster-musik.html  Hitster in a retro music-poster look

Images come from docs/design/img (generated with the own FLUX server). Run from the repo root:
python3 docs/design/build_v2.py
"""
import base64
import random
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
FONTS = ROOT / 'node_modules'


def data(path: Path, mime: str) -> str:
    return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"


def img(name: str) -> str:
    return data(HERE / 'img' / f'{name}.webp', 'image/webp')


def font(family: str, rel: str, weight: str = '400') -> str:
    return f"@font-face{{font-family:'{family}';font-weight:{weight};src:url({data(FONTS / rel, 'font/woff2')}) format('woff2')}}"


def torn(seed: int, n: int = 46, depth: float = 1.4) -> str:
    """clip-path polygon with deckled (torn paper) edges, in %"""
    rnd = random.Random(seed)
    pts = []
    for i in range(n + 1):
        pts.append((i * 100 / n, rnd.uniform(0, depth)))
    for i in range(n // 2 + 1):
        pts.append((100 - rnd.uniform(0, depth), i * 100 / (n // 2)))
    for i in range(n + 1):
        pts.append((100 - i * 100 / n, 100 - rnd.uniform(0, depth)))
    for i in range(n // 2 + 1):
        pts.append((rnd.uniform(0, depth), 100 - i * 100 / (n // 2)))
    return 'polygon(' + ','.join(f'{x:.2f}% {y:.2f}%' for x, y in pts) + ')'


QR = ''.join(
    f'<rect x="{x}" y="{y}" width="1" height="1"/>'
    for y in range(21) for x in range(21)
    if (x < 7 and y < 7) or (x > 13 and y < 7) or (x < 7 and y > 13)
    or random.Random(x * 31 + y).random() < .45
)
QR_SVG = f'<svg viewBox="-1 -1 23 23" class="qr" fill="#3b2b4f" shape-rendering="crispEdges">{QR}</svg>'

PAPER_NOISE = ("url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>"
               "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/>"
               "<feColorMatrix values='0 0 0 0 .45 0 0 0 0 .38 0 0 0 0 .3 0 0 0 .09 0'/></filter>"
               "<rect width='100%' height='100%' filter='url(%23n)'/></svg>\")")

HOST_PAPER = """<svg viewBox="0 0 100 112" class="hostsvg">
 <g class="bob">
  <path d="M20 60 Q18 30 50 26 Q82 30 80 60 L84 100 Q50 112 16 100Z" fill="#8f7ae6"/>
  <path d="M24 64 Q24 38 50 34 Q76 38 76 64 L79 98 Q50 106 21 98Z" fill="#a693f0"/>
  <path d="M38 72 L50 80 L62 72 L62 88 L50 80 L38 88Z" fill="#ffc94d"/>
  <circle cx="50" cy="40" r="22" fill="#ffe0c2"/>
  <path d="M28 34 Q34 12 56 16 Q74 18 72 36 Q60 26 44 30 Q34 32 28 34Z" fill="#5b4a72"/>
  <g class="blink"><circle cx="42" cy="40" r="3" fill="#3b2b4f"/><circle cx="58" cy="40" r="3" fill="#3b2b4f"/></g>
  <circle cx="35" cy="47" r="3.5" fill="#ff9fb4" opacity=".7"/><circle cx="65" cy="47" r="3.5" fill="#ff9fb4" opacity=".7"/>
  <ellipse class="mouth" cx="50" cy="51" rx="5.5" ry="4" fill="#3b2b4f"/>
  <path d="M84 60 L92 44" stroke="#8a7f99" stroke-width="5" stroke-linecap="round"/>
  <circle cx="93" cy="40" r="7" fill="#5b4a72"/>
 </g></svg>"""


def letters(word: str, colors: list[str], cls: str = 'cut') -> str:
    out = []
    for i, ch in enumerate(word):
        rot = ((i * 37) % 9) - 4
        c = colors[i % len(colors)]
        out.append(f'<span class="{cls}" style="--r:{rot}deg;--c:{c}">{ch}</span>')
    return ''.join(out)


# ─────────────────────────── D: Papier-Lobby ───────────────────────────

PLAYERS = [('Julian', 'paper-fox', True), ('Anna', 'paper-panda', False), ('Opa Klaus', 'paper-owl', False), ('Mia', 'paper-unicorn', False)]
PASTELS = ['#ff8a7a', '#ffc94d', '#7fd6c2', '#8fb8ff', '#c7a3ff', '#ff9fd0']


def roster(n_free: int = 4) -> str:
    cells = []
    for i, (name, art, admin) in enumerate(PLAYERS):
        crown = '<i class="crown">&#9733;</i>' if admin else ''
        cells.append(f'<div class="pl" style="--d:{i * .15}s;--r:{(i % 2) * 4 - 2}deg"><img src="{img(art)}" alt=""><span class="tag">{crown}{name}</span></div>')
    for i in range(n_free):
        cells.append('<div class="pl free"><div class="slot">+</div><span class="tag">frei</span></div>')
    return ''.join(cells)


D_CSS = f"""
{font('Lilita One', '@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2')}
{font('Nunito', '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2', '200 1000')}
*{{box-sizing:border-box;margin:0;padding:0}}
:root{{--ink:#3b2b4f;--paper:#fffaf0;--kraft:#e9d8bd;--coral:#ff8a7a;--sun:#ffc94d;--mint:#7fd6c2;--sky:#8fb8ff;--lilac:#c7a3ff}}
body{{font-family:Nunito,system-ui,sans-serif;color:var(--ink);background:#f6efe2 {PAPER_NOISE};padding:28px;display:flex;flex-direction:column;gap:22px;max-width:1280px;margin:auto}}
h1{{font:400 30px 'Lilita One';letter-spacing:.02em}}
.lead{{font-size:15px;max-width:820px;line-height:1.45}}
.cap{{font-weight:800;font-size:13px;text-transform:uppercase;letter-spacing:.08em;opacity:.6}}
/* paper basics */
.sheet{{background:var(--paper) {PAPER_NOISE};filter:drop-shadow(0 .35cqw .35cqw rgba(80,60,40,.25)) drop-shadow(0 .1cqw .1cqw rgba(80,60,40,.2))}}
.tape{{position:absolute;width:9cqw;height:2.2cqw;background:rgba(255,201,77,.75);transform:rotate(var(--r,-6deg));mix-blend-mode:multiply;clip-path:polygon(3% 0,97% 4%,100% 50%,97% 96%,3% 100%,0 50%)}}
.cut{{display:inline-block;padding:0 .12em;margin:0 .02em;background:var(--c);color:#fff;transform:rotate(var(--r));border-radius:.08em;filter:drop-shadow(0 .06em .05em rgba(80,60,40,.3));text-shadow:0 .03em 0 rgba(0,0,0,.12)}}
/* TV */
.tv{{position:relative;width:100%;aspect-ratio:16/9;container-type:inline-size;overflow:hidden;border-radius:14px;background:url({img('paper-stage')}) center/cover;box-shadow:0 10px 40px rgba(80,60,40,.25)}}
.tv>*{{position:absolute}}
.title{{left:3cqw;top:2cqw;font:400 3.6cqw 'Lilita One';z-index:3}}
.gamebadge{{right:3cqw;top:2.4cqw;font:400 1.8cqw 'Lilita One';padding:.9cqw 2.2cqw .9cqw 3.2cqw;background:var(--mint);color:#fff;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,2.4cqw 50%);filter:drop-shadow(0 .3cqw .2cqw rgba(80,60,40,.3));z-index:3}}
.join{{left:4cqw;top:9.5cqw;width:27cqw;padding:2.2cqw 2cqw 2.4cqw;text-align:center;transform:rotate(-2deg);z-index:2}}
.join .inner{{clip-path:{torn(7)};background:var(--paper) {PAPER_NOISE};padding:2cqw 1.6cqw 2.2cqw}}
.join .k{{font-weight:800;font-size:1.45cqw}}
.qr{{width:12cqw;height:12cqw;margin:1cqw auto;display:block;background:#fff;padding:.4cqw}}
.code{{font:400 4.6cqw/1.1 'Lilita One';margin-top:.6cqw;white-space:nowrap}}
.join .tape{{top:-.6cqw;left:9cqw}}
.roster{{left:35cqw;top:9.5cqw;width:61cqw;padding:2cqw 2.4cqw 2.4cqw;transform:rotate(.8deg);z-index:2}}
.roster .inner{{position:absolute;inset:0;clip-path:{torn(11, 60, 1)};background:var(--paper) {PAPER_NOISE};z-index:-1}}
.roster .tape{{top:-.8cqw;right:6cqw;--r:5deg;background:rgba(143,184,255,.75)}}
.roster .tape.l{{left:5cqw;right:auto;--r:-4deg;background:rgba(255,138,122,.7)}}
.roster h2{{font:400 2.6cqw 'Lilita One';display:flex;justify-content:space-between;align-items:baseline;margin-bottom:1.4cqw}}
.roster h2 small{{font:800 1.5cqw Nunito;opacity:.6}}
.grid{{display:grid;grid-template-columns:repeat(4,1fr);gap:1.6cqw 1cqw}}
.pl{{display:flex;flex-direction:column;align-items:center;gap:.6cqw;animation:in .7s var(--d,0s) cubic-bezier(.3,1.5,.5,1) both}}
.pl img{{width:9cqw;height:9cqw;border-radius:50%;object-fit:cover;object-position:center;transform:rotate(var(--r));filter:drop-shadow(0 .3cqw .25cqw rgba(80,60,40,.35));animation:sway 3s ease-in-out infinite}}
.pl:nth-child(2) img{{animation-delay:-.8s}}.pl:nth-child(3) img{{animation-delay:-1.6s}}.pl:nth-child(4) img{{animation-delay:-2.2s}}
.tag{{font:800 1.5cqw Nunito;background:#fff {PAPER_NOISE};padding:.3cqw 1.2cqw;clip-path:polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%);filter:drop-shadow(0 .15cqw .1cqw rgba(80,60,40,.3));white-space:nowrap}}
.crown{{font-style:normal;color:#e8a800;margin-right:.4cqw}}
.free .slot{{width:9cqw;height:9cqw;border-radius:50%;border:.3cqw dashed rgba(59,43,79,.3);display:grid;place-items:center;font:400 3.4cqw 'Lilita One';color:rgba(59,43,79,.3)}}
.free .tag{{opacity:.55}}
.host{{left:2.5cqw;bottom:.6cqw;width:12cqw;height:13.5cqw;z-index:4}}
.hostsvg{{width:100%;height:100%;overflow:visible;filter:drop-shadow(0 .4cqw .3cqw rgba(80,60,40,.35))}}
.bubble{{left:14.5cqw;bottom:4.2cqw;width:31cqw;padding:1.4cqw 1.8cqw;font:700 1.75cqw/1.3 Nunito;background:#fff {PAPER_NOISE};border-radius:2cqw;z-index:4;filter:drop-shadow(0 .3cqw .25cqw rgba(80,60,40,.3));animation:in .6s 1.2s cubic-bezier(.3,1.5,.5,1) both}}
.bubble:before{{content:'';position:absolute;left:-1.4cqw;bottom:1.6cqw;border:.8cqw solid transparent;border-right:1.4cqw solid #fff}}
.start{{right:3.5cqw;bottom:3cqw;font:400 2.1cqw 'Lilita One';color:#fff;padding:1.2cqw 3.4cqw;background:var(--coral);clip-path:polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%);filter:drop-shadow(0 .35cqw .2cqw rgba(80,60,40,.35));animation:wig 1.6s ease-in-out infinite;z-index:4}}
.mouth{{animation:talk .28s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 0}}
.blink{{animation:blink 4s infinite;transform-box:fill-box;transform-origin:50% 50%}}
.bob{{animation:bobk 2.6s ease-in-out infinite;transform-origin:50% 90%}}
@keyframes in{{from{{transform:translateY(2cqw) rotate(-8deg) scale(.4);opacity:0}}to{{transform:none;opacity:1}}}}
@keyframes sway{{0%,100%{{transform:rotate(var(--r)) translateY(0)}}50%{{transform:rotate(calc(var(--r) * -1)) translateY(-3%)}}}}
@keyframes wig{{0%,100%{{transform:rotate(-1.5deg)}}50%{{transform:rotate(1.5deg) scale(1.03)}}}}
@keyframes talk{{from{{transform:scaleY(.25)}}to{{transform:scaleY(1)}}}}
@keyframes blink{{0%,46%,50%,100%{{transform:scaleY(1)}}48%{{transform:scaleY(.1)}}}}
@keyframes bobk{{0%,100%{{transform:translateY(0)}}50%{{transform:translateY(-3%)}}}}
/* phones */
.phones{{display:flex;gap:18px;flex-wrap:wrap}}
.phone{{width:260px;aspect-ratio:9/18;border-radius:34px;padding:8px;background:#3b2b4f}}
.screen{{height:100%;border-radius:27px;overflow:hidden;padding:26px 14px 14px;display:flex;flex-direction:column;gap:12px;background:#f6efe2 {PAPER_NOISE};position:relative;container-type:inline-size}}
.screen .bar{{display:flex;justify-content:space-between;align-items:center;font:400 15px 'Lilita One'}}
.screen .bar small{{font:800 11px Nunito;opacity:.55}}
.card{{position:relative;background:var(--paper) {PAPER_NOISE};padding:12px;border-radius:3px;filter:drop-shadow(0 2px 2px rgba(80,60,40,.25))}}
.card.r1{{transform:rotate(-1deg)}}.card.r2{{transform:rotate(.8deg)}}
.card .tape{{width:54px;height:14px;top:-6px;left:40%}}
.card h3{{font:400 16px 'Lilita One';margin-bottom:6px}}
.lined{{background:var(--paper) {PAPER_NOISE},repeating-linear-gradient(transparent 0 23px,rgba(143,184,255,.35) 23px 24px)}}
.me{{display:flex;align-items:center;gap:10px}}
.me img{{width:56px;height:56px;border-radius:50%;filter:drop-shadow(0 2px 2px rgba(80,60,40,.3))}}
.me b{{font:400 19px 'Lilita One';display:block}}.me span{{font-size:11px;font-weight:700;opacity:.6}}
.codebig{{font:400 30px 'Lilita One';text-align:center;letter-spacing:.06em}}
.tiles{{display:grid;grid-template-columns:1fr 1fr;gap:9px}}
.tile{{padding:9px;font-weight:800;font-size:12px;color:#fff;min-height:64px;display:flex;flex-direction:column;justify-content:space-between;filter:drop-shadow(0 2px 2px rgba(80,60,40,.3));clip-path:{torn(3, 24, 2.5)}}}
.tile b{{font:400 15px 'Lilita One'}}
.tile.sel{{transform:rotate(-2.5deg) scale(1.05);outline:none}}
.btnp{{margin-top:auto;text-align:center;font:400 18px 'Lilita One';color:#fff;padding:13px;background:var(--coral);clip-path:polygon(0 0,100% 0,97% 50%,100% 100%,0 100%,3% 50%);filter:drop-shadow(0 3px 2px rgba(80,60,40,.35))}}
.chips{{display:flex;gap:6px;flex-wrap:wrap}}
.chips span{{display:flex;align-items:center;gap:4px;font-weight:800;font-size:11px;background:#fff;padding:3px 8px 3px 3px;border-radius:99px;filter:drop-shadow(0 1px 1px rgba(80,60,40,.3))}}
.chips img{{width:20px;height:20px;border-radius:50%}}
.input{{background:#fff;border-radius:6px;padding:9px 10px;font-weight:700;font-size:14px;box-shadow:inset 0 1px 3px rgba(80,60,40,.25)}}
.input.ph{{opacity:.5;letter-spacing:.3em}}
.row{{display:flex;gap:8px}}.row .input{{flex:1}}
.btns{{font:400 14px 'Lilita One';padding:9px 14px;background:var(--sun);color:var(--ink);clip-path:polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%)}}
.pros{{display:grid;grid-template-columns:1fr 1fr;gap:16px;font-size:14px;line-height:1.5}}
.pros ul{{padding-left:18px}}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
"""


def build_d() -> str:
    tiles = [('Schätzmeister', 'Schätzen, wer am nächsten liegt', 'var(--sky)', False),
             ('Hitster', 'Songs nach Jahr ordnen', 'var(--coral)', False),
             ('Spruchreif', 'Die Show-Runde', 'var(--sun)', True),
             ('Werwolf', 'Wer ist der Wolf?', 'var(--lilac)', False)]
    tile_html = ''.join(
        f'<div class="tile{" sel" if sel else ""}" style="background:{c};{"color:var(--ink)" if c == "var(--sun)" else ""}"><b>{n}</b>{t}</div>'
        for n, t, c, sel in tiles)
    chips = ''.join(f'<span><img src="{img(a)}" alt="">{n}</span>' for n, a, _ in PLAYERS)
    return f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Entwurf D · Papier-Lobby</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>{D_CSS}</style></head><body>
<div><h1>Entwurf D · Papier-Lobby</h1>
<p class="lead">Helle Bastel-Optik: Kraftpapier und Pastellkarton, ausgerissene Kanten, Klebeband, Buchstaben aus Papierschnipseln.
Die Kulisse und die Figuren sind mit unserem FLUX erzeugt. Weiche Schatten statt dicker Konturen, alles leicht schief wie aufgeklebt.
Passt zu RADAUs Pop-up-Buch, ist aber heller und ruhiger.</p></div>
<div class="cap">Fernseher · Lobby</div>
<div class="tv">
 <div class="title">{letters('Spieleabend', PASTELS)}</div>
 <div class="gamebadge">Spruchreif</div>
 <div class="join sheet"><div class="tape"></div><div class="inner">
   <div class="k">Mitspielen auf games.julianullrich.de</div>{QR_SVG}
   <div class="k">Raumcode</div><div class="code">{letters('QXQW', ['#ff8a7a', '#7fd6c2', '#8fb8ff', '#c7a3ff'])}</div></div></div>
 <div class="roster"><div class="inner"></div><div class="tape"></div><div class="tape l"></div>
   <h2>Wer spielt mit? <small>4 von 8</small></h2><div class="grid">{roster()}</div></div>
 <div class="host">{HOST_PAPER}</div>
 <div class="bubble">Willkommen, Mia! Julian kann Spruchreif jetzt starten.</div>
 <div class="start">Julian startet gleich …</div>
</div>
<div class="cap">Handy · Start, Lobby, im Spiel</div>
<div class="phones">
 <div class="phone"><div class="screen">
  <div class="bar"><span>{letters('Spieleabend', PASTELS)}</span></div>
  <div class="card r1"><div class="tape"></div><h3>Dein Name</h3>
   <div class="me"><img src="{img('paper-fox')}" alt=""><div class="input" style="flex:1">Julian</div></div></div>
  <div class="card r2 lined"><h3>Raum beitreten</h3><div class="row"><div class="input ph">ABCD</div><div class="btns">Los</div></div></div>
  <div class="btnp">Neue Lobby erstellen</div>
 </div></div>
 <div class="phone"><div class="screen">
  <div class="bar"><span>Lobby</span><small>Raum QXQW</small></div>
  <div class="card r1"><div class="tape"></div><div class="me"><img src="{img('paper-fox')}" alt=""><div><b>Julian</b><span>Spielleitung · auf diesem Gerät</span></div></div></div>
  <div class="chips">{chips}</div>
  <div class="tiles">{tile_html}</div>
  <div class="btnp">Spiel starten</div>
 </div></div>
 <div class="phone"><div class="screen">
  <div class="bar"><span>Spruchreif</span><small>Runde 2 von 4</small></div>
  <div class="card r2 lined" style="padding:16px 14px"><div class="tape"></div>
   <h3 style="font-size:19px;line-height:1.25">Was sagt ein Pinguin beim Vorstellungsgespräch?</h3></div>
  <div class="input" style="min-height:70px">„Ich bin flexibel, solange es kalt ist.“</div>
  <div class="chips">{chips}</div>
  <div class="btnp">Abschicken</div>
 </div></div>
</div>
<div class="pros"><div><b>Stark</b><ul><li>Hell, freundlich, auch tagsüber am Fernseher gut lesbar</li><li>Passt zu RADAUs Papierwelt, die Spiele wirken wie aus einem Guss</li><li>FLUX kann Papierfiguren sehr gut</li></ul></div>
<div><b>Schwächer</b><ul><li>Weniger „Show“-Energie als die Bühne</li><li>Schatten und Texturen kosten auf schwachen TVs etwas Leistung</li><li>Alle Avatare und Spielbilder müssten neu erzeugt werden (rund 45 Bilder, etwa 10 Minuten)</li></ul></div></div>
</body></html>"""


# ─────────────────────────── E: Hitster im Musikstil ───────────────────────────

def bric(w: str) -> str:
    return font('Bricolage', f'@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-{w}-normal.woff2', w)


E_CSS = f"""
{bric('500')}{bric('800')}
{font('Nunito', '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2', '200 1000')}
*{{box-sizing:border-box;margin:0;padding:0}}
:root{{--cream:#fff3df;--ink:#2a1830;--orange:#ff7a2e;--magenta:#e83e8c;--sun:#ffc53d;--teal:#1fb5a8;--plum:#5a2a6e}}
body{{font-family:Nunito,system-ui,sans-serif;color:var(--ink);background:var(--cream) {PAPER_NOISE};padding:28px;display:flex;flex-direction:column;gap:22px;max-width:1280px;margin:auto}}
h1{{font:800 32px Bricolage;letter-spacing:-.01em}}
.lead{{font-size:15px;max-width:820px;line-height:1.45}}
.cap{{font-weight:800;font-size:13px;text-transform:uppercase;letter-spacing:.08em;opacity:.6}}
.tv{{position:relative;width:100%;aspect-ratio:16/9;container-type:inline-size;overflow:hidden;border-radius:14px;background:url({img('hitster-bg')}) 30% 50%/115%;box-shadow:0 10px 40px rgba(90,42,110,.3)}}
.tv:after{{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 60% 50%,transparent 30%,rgba(90,42,110,.35));pointer-events:none}}
.tv>*{{position:absolute;z-index:2}}
.logo{{left:3cqw;top:2.4cqw;font:800 3.4cqw/1 Bricolage;color:var(--cream);letter-spacing:-.02em;text-shadow:.25cqw .25cqw 0 var(--plum)}}
.logo small{{display:block;font:500 1.3cqw Bricolage;letter-spacing:.3em;text-transform:uppercase;margin-top:.4cqw;text-shadow:none}}
.who{{right:3cqw;top:2.4cqw;display:flex;gap:.8cqw;align-items:center;background:rgba(255,243,223,.92);padding:.6cqw 1.6cqw .6cqw .6cqw;border-radius:99px;font:800 1.6cqw Bricolage}}
.who img{{width:3.6cqw;height:3.6cqw;border-radius:50%}}
/* spinning record with equalizer */
.deck{{left:66%;top:8cqw;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:1.4cqw}}
.vinyl{{width:15cqw;height:15cqw;border-radius:50%;background:url({img('hitster-record')}) center/118%;animation:spin 3s linear infinite;box-shadow:0 1cqw 2cqw rgba(42,24,48,.45)}}
.eq{{display:flex;gap:.45cqw;align-items:flex-end;height:4cqw}}
.eq i{{width:1cqw;background:var(--cream);border-radius:.3cqw;animation:eq .9s ease-in-out infinite alternate}}
.mystery{{font:800 2.4cqw Bricolage;color:var(--cream);background:var(--plum);padding:.8cqw 2.4cqw;border-radius:99px;letter-spacing:.02em}}
.timer{{font:800 1.5cqw Bricolage;color:var(--cream)}}
/* timeline: cassette-label cards on a shelf */
.shelf{{left:3cqw;right:3cqw;bottom:3cqw;display:flex;align-items:flex-end;gap:1cqw;padding:1.4cqw 1.6cqw;background:rgba(255,243,223,.95);border-radius:1.6cqw;box-shadow:0 .6cqw 0 rgba(90,42,110,.5)}}
.shelf .lbl{{position:absolute;top:-1.6cqw;left:2cqw;font:800 1.3cqw Bricolage;background:var(--ink);color:var(--cream);padding:.3cqw 1.2cqw;border-radius:99px}}
.card{{flex:1;border-radius:1cqw;padding:1cqw 1cqw .8cqw;color:var(--ink);background:var(--c);position:relative;min-height:8.5cqw;display:flex;flex-direction:column;justify-content:space-between}}
.card .y{{font:800 3cqw/1 Bricolage;letter-spacing:-.03em}}
.card .t{{font-weight:800;font-size:1.05cqw;line-height:1.2}}
.card:before{{content:'';position:absolute;left:50%;top:.6cqw;width:4cqw;height:1.4cqw;transform:translateX(-50%);border-radius:.7cqw;background:rgba(42,24,48,.18)}}
.gap{{width:4.2cqw;min-height:8.5cqw;border:.25cqw dashed rgba(42,24,48,.3);border-radius:1cqw;display:grid;place-items:center;font:800 2cqw Bricolage;color:rgba(42,24,48,.35)}}
.gap.on{{border-color:var(--magenta);background:rgba(232,62,140,.12);color:var(--magenta);width:7cqw;animation:pulse 1s ease-in-out infinite alternate}}
@keyframes spin{{to{{transform:rotate(360deg)}}}}
@keyframes eq{{from{{height:15%}}to{{height:100%}}}}
@keyframes pulse{{to{{transform:scale(1.06)}}}}
/* phones */
.phones{{display:flex;gap:18px;flex-wrap:wrap}}
.phone{{width:260px;aspect-ratio:9/18;border-radius:34px;padding:8px;background:var(--ink)}}
.screen{{height:100%;border-radius:27px;overflow:hidden;padding:26px 14px 14px;display:flex;flex-direction:column;gap:12px;position:relative;background:linear-gradient(170deg,#ff9a4d,#e83e8c 70%,#a8327a)}}
.screen .bar{{display:flex;justify-content:space-between;align-items:center;font:800 16px Bricolage;color:var(--cream)}}
.screen .bar small{{font:800 11px Nunito;opacity:.85}}
.panel{{background:var(--cream);border-radius:18px;padding:12px;box-shadow:0 4px 0 rgba(90,42,110,.45)}}
.panel h3{{font:800 15px Bricolage;margin-bottom:8px}}
.slots{{display:flex;flex-direction:column;gap:6px}}
.slot{{display:flex;align-items:center;gap:8px;font-weight:800;font-size:13px;border-radius:10px;padding:7px 9px;background:var(--c)}}
.slot b{{font:800 18px Bricolage;width:46px}}
.drop{{border:2px dashed var(--magenta);color:var(--magenta);background:rgba(232,62,140,.08);justify-content:center;padding:9px;border-radius:10px;font-weight:800;font-size:13px;display:flex}}
.drop.on{{background:var(--magenta);color:#fff;border-style:solid}}
.btn{{margin-top:auto;text-align:center;font:800 18px Bricolage;padding:14px;border-radius:99px;background:var(--sun);color:var(--ink);box-shadow:0 4px 0 rgba(90,42,110,.5)}}
.btn2{{text-align:center;font:800 14px Bricolage;padding:10px;border-radius:99px;background:rgba(255,243,223,.25);color:var(--cream);border:2px solid rgba(255,243,223,.6)}}
.mini{{display:flex;align-items:center;gap:10px}}
.mini .v{{width:56px;height:56px;border-radius:50%;background:url({img('hitster-record')}) center/118%;animation:spin 3s linear infinite;flex:none}}
.mini b{{font:800 16px Bricolage;display:block}}.mini span{{font-size:12px;font-weight:700;opacity:.7}}
.reveal{{text-align:center}}
.reveal .y{{font:800 54px/1 Bricolage;color:var(--magenta);letter-spacing:-.03em}}
.reveal b{{font:800 16px Bricolage;display:block;margin-top:6px}}
.ok{{display:inline-block;margin-top:8px;background:var(--teal);color:#fff;font-weight:800;font-size:12px;padding:4px 10px;border-radius:99px}}
.pros{{display:grid;grid-template-columns:1fr 1fr;gap:16px;font-size:14px;line-height:1.5}}
.pros ul{{padding-left:18px}}
@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
"""


def build_e() -> str:
    cols = ['#ffc53d', '#7fd6c2', '#ff9fb4', '#8fb8ff', '#ffb27a']
    timeline = [('1971', 'Klavierballade'), ('1984', 'Synthpop-Hymne'), (None, None), ('1999', 'Eurodance-Klassiker'), ('2012', 'Sommerhit mit Pfeifen')]
    shelf, ci = [], 0
    for i, (y, t) in enumerate(timeline):
        if y is None:
            shelf.append('<div class="gap on">?</div>')
            continue
        shelf.append('<div class="gap">+</div>' if i == 0 else '')
        shelf.append(f'<div class="card" style="--c:{cols[ci % len(cols)]}"><span class="y">{y}</span><span class="t">{t}</span></div>')
        ci += 1
    shelf.append('<div class="gap">+</div>')
    eq = ''.join(f'<i style="animation-delay:-{(i * 0.17) % .9:.2f}s"></i>' for i in range(14))
    return f"""<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Entwurf E · Hitster im Musikstil</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>{E_CSS}</style></head><body>
<div><h1>Entwurf E · Hitster im Musikstil</h1>
<p class="lead">Retro-Plakat wie aus den 70ern: Sonnenuntergang von Orange nach Magenta, Rasterpunkte, eine sich drehende Platte und ein Equalizer zur Musik.
Die Zeitleiste sieht aus wie Kassettenetiketten auf einem Regal. Schrift: Bricolage Grotesque (fett und eng, schon im Projekt).
Hell und warm, eigener Charakter neben Spruchreif. Hintergrund und Platte mit unserem FLUX erzeugt; Songtitel sind Platzhalter.</p></div>
<div class="cap">Fernseher · Song läuft, Anna legt ihre Karte</div>
<div class="tv">
 <div class="logo">Hitster<small>Song 7 von 20</small></div>
 <div class="who"><img src="{img('paper-panda')}" alt="">Anna ist dran</div>
 <div class="deck"><div class="vinyl"></div><div class="eq">{eq}</div><div class="mystery">Welches Jahr?</div><div class="timer">noch 18 s</div></div>
 <div class="shelf"><span class="lbl">Annas Zeitleiste · 4 Karten</span>{''.join(shelf)}</div>
</div>
<div class="cap">Handy · Einordnen, Warten, Auflösung</div>
<div class="phones">
 <div class="phone"><div class="screen">
  <div class="bar"><span>Hitster</span><small>Du bist dran</small></div>
  <div class="panel"><div class="mini"><div class="v"></div><div><b>Song läuft …</b><span>Wohin gehört er?</span></div></div></div>
  <div class="panel"><h3>Deine Zeitleiste</h3><div class="slots">
   <div class="drop">hier: vor 1971</div>
   <div class="slot" style="--c:#ffc53d"><b>1971</b>Klavierballade</div>
   <div class="slot" style="--c:#7fd6c2"><b>1984</b>Synthpop-Hymne</div>
   <div class="drop on">hier: 1984 – 1999</div>
   <div class="slot" style="--c:#ff9fb4"><b>1999</b>Eurodance</div>
  </div></div>
  <div class="btn">Karte legen</div>
 </div></div>
 <div class="phone"><div class="screen">
  <div class="bar"><span>Hitster</span><small>Anna ist dran</small></div>
  <div class="panel"><div class="mini"><div class="v"></div><div><b>Anna überlegt …</b><span>Liegt sie falsch, kannst du sie herausfordern.</span></div></div></div>
  <div class="btn2">Herausfordern (1 Token)</div>
  <div class="panel"><h3>Punktestand</h3><div class="slots">
   <div class="slot" style="--c:#ffe3a3"><b>6</b>Julian</div><div class="slot" style="--c:#c8efe6"><b>5</b>Anna</div><div class="slot" style="--c:#ffd6e0"><b>3</b>Mia</div></div></div>
 </div></div>
 <div class="phone"><div class="screen">
  <div class="bar"><span>Hitster</span><small>Auflösung</small></div>
  <div class="panel reveal"><div class="y">1991</div><b>Grunge-Hymne</b><span style="font-size:12px;font-weight:700;opacity:.7">Band XY</span><br><span class="ok">Richtig gelegt! +1 Karte</span></div>
  <div class="panel"><h3>Annas Zeitleiste</h3><div class="slots">
   <div class="slot" style="--c:#7fd6c2"><b>1984</b>Synthpop-Hymne</div><div class="slot" style="--c:#e83e8c;color:#fff"><b>1991</b>Grunge-Hymne</div><div class="slot" style="--c:#ff9fb4"><b>1999</b>Eurodance</div></div></div>
  <div class="btn">Weiter</div>
 </div></div>
</div>
<div class="pros"><div><b>Stark</b><ul><li>Sofort als Musikspiel erkennbar, Platte und Equalizer bewegen sich zur Musik</li><li>Hell und warm, passt zu „heller“</li><li>Zeitleiste als farbige Etiketten ist auf dem TV gut lesbar</li></ul></div>
<div><b>Offen</b><ul><li>Der Equalizer könnte echt auf die Lautstärke reagieren (WebAudio-Analyser)</li><li>Bei Spotify-Wiedergabe auf einem anderen Gerät nur animiert, nicht echt</li></ul></div></div>
</body></html>"""


if __name__ == '__main__':
    (HERE / 'd-papier-lobby.html').write_text(build_d())
    (HERE / 'e-hitster-musik.html').write_text(build_e())
    print('ok')
