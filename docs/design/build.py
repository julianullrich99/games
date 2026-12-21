#!/usr/bin/env python3
"""Builds the style-direction mockups (A/B/C) as self-contained HTML files next to this script.

Same layout and content for every direction; only the theme CSS, the avatar drawing and the
host character differ. Run: python3 docs/design/build.py
"""
from pathlib import Path

HERE = Path(__file__).parent

LAYOUT = r"""
*{box-sizing:border-box;margin:0;padding:0}
.sheet{display:flex;flex-direction:column;gap:14px}
.cap{font:600 13px/1.3 var(--font-sans,system-ui);opacity:.75}
.tv{position:relative;width:100%;aspect-ratio:16/9;container-type:inline-size;overflow:hidden;border-radius:14px}
.tv>*{position:absolute}
.brand{left:3cqw;top:2.2cqw;font-size:2.7cqw;z-index:3}
.badge{right:3cqw;top:2.2cqw;font-size:1.7cqw;padding:.6cqw 1.6cqw;z-index:3}
.join{left:3.5cqw;top:8.5cqw;width:29cqw;padding:1.8cqw;text-align:center;z-index:2}
.join .k{font-size:1.5cqw}.join .u{font-size:1.45cqw;margin:.3cqw 0 1cqw}
.qr{width:12.5cqw;height:12.5cqw;margin:0 auto;padding:.7cqw;display:block}
.code{font-size:6.2cqw;letter-spacing:.5cqw;margin-top:.6cqw;line-height:1}
.code+.k{margin-top:.4cqw}
.roster{left:36cqw;top:8.5cqw;width:60.5cqw;padding:1.8cqw 2cqw;z-index:2}
.roster h2{font-size:2.3cqw;display:flex;justify-content:space-between;align-items:baseline;margin-bottom:1.2cqw}
.roster h2 small{font-size:1.6cqw}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1.2cqw .8cqw}
.p{display:flex;flex-direction:column;align-items:center;gap:.5cqw;animation:pop .7s cubic-bezier(.3,1.6,.5,1) both}
.p svg{width:8.6cqw;height:8.6cqw;overflow:visible}
.p svg .bob{animation:bob 2.6s ease-in-out infinite;transform-origin:50% 90%}
.p:nth-child(2) svg .bob{animation-delay:-.7s}.p:nth-child(3) svg .bob{animation-delay:-1.3s}.p:nth-child(4) svg .bob{animation-delay:-.4s}.p:nth-child(5) svg .bob{animation-delay:-1.9s}
.p .n{font-size:1.55cqw;padding:.25cqw 1cqw;white-space:nowrap}
.p.free .slot{width:8.6cqw;height:8.6cqw;display:grid;place-items:center;font-size:3cqw}
.p.free .n{opacity:.6}
.host{left:2cqw;bottom:.5cqw;width:13.5cqw;height:15cqw;z-index:4}
.host svg{width:100%;height:100%;overflow:visible}
.bubble{left:15.5cqw;bottom:4cqw;width:31cqw;padding:1.3cqw 1.7cqw;font-size:1.75cqw;line-height:1.3;z-index:4;animation:pop .6s 1.4s cubic-bezier(.3,1.6,.5,1) both}
.start{right:3.5cqw;bottom:3.2cqw;font-size:1.9cqw;padding:1.1cqw 2.4cqw;z-index:4}
.mouth{animation:talk .28s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 0}
.blink{animation:blink 4s infinite;transform-box:fill-box;transform-origin:50% 50%}
@keyframes pop{from{transform:scale(.2) translateY(2cqw);opacity:0}to{transform:none;opacity:1}}
@keyframes bob{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4%) rotate(-2deg)}}
@keyframes talk{from{transform:scaleY(.25)}to{transform:scaleY(1)}}
@keyframes blink{0%,46%,50%,100%{transform:scaleY(1)}48%{transform:scaleY(.1)}}

.phones{display:flex;gap:12px;justify-content:space-between}
.phone{flex:1;max-width:232px;aspect-ratio:9/17;border-radius:30px;padding:7px;position:relative}
.screen{position:relative;height:100%;border-radius:24px;overflow:hidden;padding:30px 14px 14px;display:flex;flex-direction:column;gap:10px;container-type:inline-size}
.screen .top{display:flex;justify-content:space-between;align-items:center;font-size:12px}
.screen h3{font-size:20px;line-height:1.15}
.me{display:flex;align-items:center;gap:10px;padding:10px}
.me svg{width:52px;height:52px;flex:none;overflow:visible}
.me b{font-size:17px;display:block}.me span{font-size:11px;opacity:.75}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.tile{padding:9px 8px;font-size:12px;display:flex;flex-direction:column;gap:4px;min-height:62px}
.tile i{display:block;width:22px;height:22px}.tile i svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.tile.sel{transform:rotate(-2deg) scale(1.04)}
.btn{margin-top:auto;text-align:center;font-size:17px;padding:13px}
.ring{width:74px;height:74px;margin:0 auto;position:relative}
.ring svg{width:100%;height:100%;transform:rotate(-90deg)}
.ring .arc{stroke-dasharray:100;animation:sweep 12s linear infinite}
.ring b{position:absolute;inset:0;display:grid;place-items:center;font-size:24px}
@keyframes sweep{from{stroke-dashoffset:0}to{stroke-dashoffset:100}}
.q{font-size:15px;line-height:1.3;text-align:center;padding:10px}
.num{display:flex;align-items:center;justify-content:space-between;gap:6px}
.num b{flex:1;text-align:center;font-size:28px;padding:6px 0}
.num span{width:38px;height:38px;display:grid;place-items:center;font-size:22px;flex:none}
.big{text-align:center;font-size:30px;line-height:1;margin-top:8px;animation:pop .7s .3s cubic-bezier(.3,1.6,.5,1) both}
.pts{text-align:center;font-size:44px;line-height:1;animation:pop .7s .6s cubic-bezier(.3,1.6,.5,1) both}
.rank{display:flex;flex-direction:column;gap:5px;font-size:13px}
.rank div{display:flex;justify-content:space-between;padding:6px 10px}
.confetti{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.confetti i{position:absolute;top:-10px;width:7px;height:11px;animation:fall 2.8s linear infinite}
@keyframes fall{to{transform:translateY(420px) rotate(540deg)}}
"""

ICON = {
    "ruler": '<svg viewBox="0 0 24 24"><rect x="2" y="8" width="20" height="8" rx="2"/><path d="M6 8v3M10 8v4M14 8v3M18 8v4"/></svg>',
    "note": '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
    "talk": '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M8 10h8M8 13h5"/></svg>',
    "plus": '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
}

PLAYERS = [("Anna", 0), ("Ben", 1), ("Opa Klaus", 2), ("Mia", 3), ("Julian", 4)]

SCRIPT = r"""
<script>
(() => {
  // Fake but QR-looking code: finder patterns plus seeded noise
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = 25, cells = [];
  const finder = (x, y) => { for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { const e = i === 0 || i === 6 || j === 0 || j === 6, c = i >= 2 && i <= 4 && j >= 2 && j <= 4; if (e || c) cells.push([x + i, y + j]); } };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  const inFinder = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (!inFinder(x, y) && rnd() < .48) cells.push([x, y]);
  const svg = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">${cells.map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`).join('')}</svg>`;
  document.querySelectorAll('.qr').forEach(el => { el.innerHTML = svg; el.querySelector('svg').style.cssText = 'width:100%;height:100%;fill:var(--qr-ink,#111)'; });
  // Confetti
  const colors = getComputedStyle(document.documentElement).getPropertyValue('--confetti').split(',');
  document.querySelectorAll('.confetti').forEach(box => {
    for (let i = 0; i < 26; i++) {
      const c = document.createElement('i');
      c.style.left = (rnd() * 100) + '%';
      c.style.background = colors[i % colors.length].trim();
      c.style.animationDelay = (-rnd() * 2.8) + 's';
      c.style.animationDuration = (2.2 + rnd() * 1.6) + 's';
      if (i % 3 === 0) c.style.borderRadius = '50%';
      box.appendChild(c);
    }
  });
})();
</script>
"""


def page(theme):
    t = theme
    avatars = "".join(
        f'<div class="p" style="animation-delay:{0.15 + i * 0.22:.2f}s">{t["avatar"](i)}<span class="n">{name}</span></div>'
        for name, i in PLAYERS
    )
    free = "".join('<div class="p free" style="animation-delay:1.3s"><div class="slot">+</div><span class="n">frei</span></div>' for _ in range(3))
    return f"""<!doctype html><html><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="{t['fonts']}" rel="stylesheet">
<style>{LAYOUT}{t['css']}</style></head><body>
<div class="sheet">
<div class="cap">{t['caption']}</div>
<div class="tv">
  {t.get('decor', '')}
  <div class="brand">Spieleabend</div>
  <div class="badge">Schätzfrage</div>
  <div class="join card"><div class="k">Mitspielen auf</div><div class="u">games.julianullrich.de</div><div class="qr"></div><div class="code">KXRT</div><div class="k">Raumcode</div></div>
  <div class="roster card"><h2>Wer spielt mit? <small>5 von 8</small></h2><div class="grid">{avatars}{free}</div></div>
  <div class="host">{t['host']}</div>
  <div class="bubble">Willkommen, Opa Klaus! Noch drei Plätze frei, dann geht's los.</div>
  <div class="start">Anna startet gleich …</div>
</div>
<div class="phones">
  <div class="phone"><div class="screen s1">
    <div class="top"><span>Raum KXRT</span><span>5 Spieler</span></div>
    <div class="me card">{t['avatar'](4)}<div><b>Julian</b><span>Spielleitung · tippen zum Ändern</span></div></div>
    <h3>Was spielen wir?</h3>
    <div class="tiles"><div class="tile card sel"><i>{ICON["ruler"]}</i>Schätzfrage</div><div class="tile card"><i>{ICON["note"]}</i>Hitster</div><div class="tile card"><i>{ICON["talk"]}</i>Spruchreif</div><div class="tile card dim"><i>{ICON["plus"]}</i>Bald mehr</div></div>
    <div class="btn">Los geht's!</div>
  </div></div>
  <div class="phone"><div class="screen s2">
    <div class="top"><span>Runde 2 / 5</span><span>Julian</span></div>
    <div class="ring"><svg viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15.9" fill="none" stroke-width="3.2"/><circle class="arc" cx="18" cy="18" r="15.9" fill="none" stroke-width="3.2" pathLength="100" stroke-linecap="round"/></svg><b>12</b></div>
    <div class="q card">Wie hoch ist der Mount Everest? <br><small>in Metern</small></div>
    <div class="num"><span class="card">−</span><b class="card">8 000</b><span class="card">+</span></div>
    <div class="btn">Tipp abgeben</div>
  </div></div>
  <div class="phone"><div class="screen s3">
    <div class="confetti"></div>
    <div class="top"><span>Auflösung</span><span>8 849 m</span></div>
    <div class="big">Fast!</div>
    <div class="pts">+2</div>
    <div class="rank"><div class="card"><span>1. Mia</span><b>9</b></div><div class="card me-row"><span>2. Julian</span><b>7</b></div><div class="card"><span>3. Opa Klaus</span><b>5</b></div></div>
    <div class="btn">Weiter</div>
  </div></div>
</div>
</div>
{SCRIPT}
</body></html>"""


# ── A · Showbühne ─────────────────────────────────────────────────────────────

A_COLORS = ["#ffcf33", "#19c3b1", "#ff5a5f", "#ff7ac6", "#7c8cff"]


def a_avatar(i):
    c = A_COLORS[i % 5]
    bodies = [
        "M50 8 C78 8 92 30 92 56 C92 82 74 96 50 96 C26 96 8 82 8 56 C8 30 22 8 50 8Z",
        "M22 18 Q50 0 78 18 Q96 30 92 62 Q88 96 50 96 Q12 96 8 62 Q4 30 22 18Z",
        "M50 6 L60 20 Q90 24 90 56 Q90 96 50 96 Q10 96 10 56 Q10 24 40 20Z",
        "M50 10 C70 4 96 18 92 48 C96 78 76 98 50 96 C24 98 4 78 8 48 C4 18 30 4 50 10Z",
        "M30 14 Q50 2 70 14 L84 10 Q92 40 90 60 Q88 96 50 96 Q12 96 10 60 Q8 40 16 10Z",
    ]
    return f"""<svg viewBox="0 0 100 100"><g class="bob">
<ellipse cx="50" cy="99" rx="30" ry="4" fill="#000" opacity=".25"/>
<path d="{bodies[i % 5]}" fill="{c}" stroke="#1a1033" stroke-width="5" stroke-linejoin="round"/>
<path d="M24 40 Q30 30 40 34" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55"/>
<g class="blink"><circle cx="38" cy="52" r="9" fill="#fff" stroke="#1a1033" stroke-width="3.5"/><circle cx="62" cy="52" r="9" fill="#fff" stroke="#1a1033" stroke-width="3.5"/>
<circle cx="40" cy="54" r="4" fill="#1a1033"/><circle cx="64" cy="54" r="4" fill="#1a1033"/></g>
<path d="M40 70 Q50 80 60 70" fill="none" stroke="#1a1033" stroke-width="4" stroke-linecap="round"/>
</g></svg>"""


A_HOST = """<svg viewBox="0 0 100 112">
<ellipse cx="50" cy="109" rx="34" ry="4" fill="#000" opacity=".3"/>
<path d="M20 60 Q18 30 50 26 Q82 30 80 60 L84 100 Q50 112 16 100Z" fill="#7c3aed" stroke="#1a1033" stroke-width="4.5" stroke-linejoin="round"/>
<path d="M38 72 L50 80 L62 72 L62 88 L50 80 L38 88Z" fill="#ffcf33" stroke="#1a1033" stroke-width="3.5" stroke-linejoin="round"/>
<circle cx="50" cy="40" r="22" fill="#ffd8b0" stroke="#1a1033" stroke-width="4.5"/>
<path d="M28 34 Q34 12 56 16 Q74 18 72 36 Q60 26 44 30 Q34 32 28 34Z" fill="#1a1033"/>
<g class="blink"><circle cx="42" cy="40" r="3.2" fill="#1a1033"/><circle cx="58" cy="40" r="3.2" fill="#1a1033"/></g>
<ellipse class="mouth" cx="50" cy="51" rx="6" ry="4.5" fill="#1a1033"/>
<path d="M84 60 L92 44" stroke="#1a1033" stroke-width="4.5" stroke-linecap="round"/>
<circle cx="93" cy="40" r="7" fill="#444" stroke="#1a1033" stroke-width="3.5"/>
</svg>"""

A_BULBS = "".join(f'<i style="left:{x}%;top:-.45cqw"></i><i style="left:{x}%;bottom:-.45cqw;animation-delay:.5s"></i>' for x in range(4, 100, 8))

A = dict(
    caption="A · Showbühne: Cartoon mit dicken Konturen, Sticker-Karten, Scheinwerfer und Vorhang",
    fonts="https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@600;800&display=swap",
    avatar=a_avatar,
    host=A_HOST,
    decor=f"""<div class="beams"></div><div class="curtain"></div><div class="floor"></div><div class="bulbs">{A_BULBS}</div>""",
    css=r"""
:root{--ink:#1a1033;--cream:#fff4dc;--confetti:#ffcf33,#19c3b1,#ff5a5f,#ff7ac6,#7c8cff}
body{font-family:Nunito,system-ui;color:var(--foreground,#fff)}
.tv{background:radial-gradient(ellipse at 50% 120%,#5b2bb5 0,#2b1b5a 55%,#160d33 100%);font-family:'Lilita One',system-ui;color:var(--ink);border:3px solid #1a1033}
.beams{inset:0;background:conic-gradient(from 160deg at 20% -10%,transparent 0 6deg,#fff2 6deg 14deg,transparent 14deg 40deg),conic-gradient(from 175deg at 80% -10%,transparent 0 8deg,#fff1 8deg 18deg,transparent 18deg 40deg);animation:sway 7s ease-in-out infinite alternate}
@keyframes sway{to{transform:translateX(3cqw)}}
.curtain{left:0;right:0;top:0;height:4.6cqw;z-index:1;background:radial-gradient(circle at 50% 0,#d7263d 2.3cqw,transparent 2.4cqw) 0 0/5cqw 4.6cqw repeat-x,linear-gradient(#d7263d,#b01e33) 0 0/100% 2.3cqw no-repeat;filter:drop-shadow(0 .4cqw 0 #1a1033)}
.floor{left:0;right:0;bottom:0;height:13cqw;background:repeating-linear-gradient(90deg,#3a2470 0 6cqw,#33205f 6cqw 12cqw);border-top:.35cqw solid #1a1033}
.brand{color:#ffcf33;-webkit-text-stroke:.25cqw #1a1033;paint-order:stroke fill;text-shadow:.35cqw .35cqw 0 #1a1033;top:5cqw!important;transform:rotate(-3deg)}
.badge{background:#19c3b1;border:.3cqw solid var(--ink);border-radius:99cqw;box-shadow:.35cqw .35cqw 0 var(--ink);top:5.4cqw!important;transform:rotate(2deg)}
.card{background:var(--cream);border:.32cqw solid var(--ink);border-radius:1.8cqw;box-shadow:.6cqw .6cqw 0 var(--ink)}
.join{transform:rotate(-1.5deg);top:11cqw!important}
.join .u{font-family:Nunito;font-weight:800}
.qr{background:#fff;border:.25cqw solid var(--ink);border-radius:1cqw}
.code{color:#ff5a5f;-webkit-text-stroke:.2cqw var(--ink);paint-order:stroke fill;text-shadow:.3cqw .3cqw 0 var(--ink)}
.bulbs{left:3.5cqw;top:11cqw;width:29cqw;height:29.5cqw;z-index:3;pointer-events:none;transform:rotate(-1.5deg)}
.bulbs i{position:absolute;width:.9cqw;height:.9cqw;border-radius:50%;background:#ffe680;box-shadow:0 0 .8cqw #ffcf33;animation:bulb 1s steps(1) infinite}
@keyframes bulb{50%{background:#8a6d1e;box-shadow:none}}
.roster{top:11cqw!important;transform:rotate(.8deg)}
.roster h2 small{font-family:Nunito;font-weight:800;color:#7c3aed}
.p .n{background:#fff;border:.22cqw solid var(--ink);border-radius:99cqw;font-family:Nunito;font-weight:800}
.p.free .slot{border:.3cqw dashed #1a103366;border-radius:50%;color:#1a103366}
.bubble{background:#fff;border:.32cqw solid var(--ink);border-radius:2cqw;box-shadow:.5cqw .5cqw 0 var(--ink);font-family:Nunito;font-weight:800}
.bubble::before{content:'';position:absolute;left:-1.6cqw;bottom:1.6cqw;border:1cqw solid transparent;border-right:1.4cqw solid var(--ink)}
.start{background:#ff5a5f;color:#fff;border:.32cqw solid var(--ink);border-radius:99cqw;box-shadow:.45cqw .45cqw 0 var(--ink);-webkit-text-stroke:.12cqw var(--ink);animation:wiggle 1.6s ease-in-out infinite}
@keyframes wiggle{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg) scale(1.04)}}
.phone{background:#1a1033;box-shadow:0 0 0 2px #2b1b5a}
.screen{background:radial-gradient(circle at 50% -20%,#7c3aed,#2b1b5a 70%);color:#fff}
.screen .card{color:var(--ink);border-width:2.5px;border-radius:14px;box-shadow:3px 3px 0 var(--ink)}
.screen h3,.big,.pts,.ring b{font-family:'Lilita One';color:#ffcf33;-webkit-text-stroke:1.5px var(--ink);paint-order:stroke fill;text-shadow:2px 2px 0 var(--ink)}
.screen .top{font-weight:800;opacity:.85}
.tile.sel{background:#ffcf33}.tile.dim{opacity:.55}
.btn{font-family:'Lilita One';background:#19c3b1;color:var(--ink);border:2.5px solid var(--ink);border-radius:99px;box-shadow:3px 4px 0 var(--ink)}
.ring .bg{stroke:#ffffff33}.ring .arc{stroke:#ffcf33}
.num b{font-family:'Lilita One'}
.num span{font-family:'Lilita One';border-radius:50%!important;background:#ff7ac6}
.pts{font-size:52px;color:#19c3b1}
.rank .me-row{background:#ffcf33}
""",
)

# ── B · Neon-Nacht ────────────────────────────────────────────────────────────

B_COLORS = ["#ff2bd6", "#22e4ff", "#b6ff3b", "#ffb020", "#a07bff"]


def b_avatar(i):
    c = B_COLORS[i % 5]
    shapes = [
        '<circle cx="50" cy="52" r="38"/>',
        '<rect x="14" y="16" width="72" height="72" rx="18"/>',
        '<path d="M50 10 L90 84 L10 84Z" stroke-linejoin="round"/>',
        '<path d="M50 12 L86 34 L86 72 L50 94 L14 72 L14 34Z" stroke-linejoin="round"/>',
        '<path d="M50 12 L60 38 L88 40 L66 58 L74 86 L50 70 L26 86 L34 58 L12 40 L40 38Z" stroke-linejoin="round"/>',
    ]
    eye_y = 64 if i % 5 == 2 else 50
    return f"""<svg viewBox="0 0 100 100" style="filter:drop-shadow(0 0 .5cqw {c}) drop-shadow(0 0 1.2cqw {c}88)"><g class="bob">
<g fill="#0b0620" stroke="{c}" stroke-width="5">{shapes[i % 5]}</g>
<g class="blink" fill="{c}"><rect x="34" y="{eye_y - 6}" width="8" height="12" rx="4"/><rect x="58" y="{eye_y - 6}" width="8" height="12" rx="4"/></g>
<path d="M40 {eye_y + 16} Q50 {eye_y + 23} 60 {eye_y + 16}" fill="none" stroke="{c}" stroke-width="4" stroke-linecap="round"/>
</g></svg>"""


B_HOST = """<svg viewBox="0 0 100 112" style="filter:drop-shadow(0 0 .6cqw #22e4ff) drop-shadow(0 0 1.4cqw #22e4ff88)">
<path d="M34 18 L24 4 M66 18 L76 4" stroke="#ff2bd6" stroke-width="3.5" stroke-linecap="round"/>
<circle cx="24" cy="4" r="3.5" fill="#ff2bd6"/><circle cx="76" cy="4" r="3.5" fill="#ff2bd6"/>
<rect x="8" y="18" width="84" height="62" rx="14" fill="#0b0620" stroke="#22e4ff" stroke-width="4.5"/>
<rect x="17" y="27" width="66" height="44" rx="8" fill="#22e4ff14" stroke="#22e4ff88" stroke-width="2"/>
<g class="blink" fill="#22e4ff"><rect x="32" y="36" width="9" height="12" rx="4.5"/><rect x="59" y="36" width="9" height="12" rx="4.5"/></g>
<rect class="mouth" x="40" y="55" width="20" height="9" rx="4.5" fill="#ff2bd6"/>
<path d="M30 80 L26 104 M70 80 L74 104" stroke="#22e4ff" stroke-width="4.5" stroke-linecap="round"/>
<path d="M18 104 L36 104 M64 104 L82 104" stroke="#22e4ff" stroke-width="4.5" stroke-linecap="round"/>
</svg>"""

B = dict(
    caption="B · Neon-Nacht: dunkel, Leuchtröhren, Arcade-Schrift, Rastergrund in Bewegung",
    fonts="https://fonts.googleapis.com/css2?family=Bungee&family=Outfit:wght@500;700&display=swap",
    avatar=b_avatar,
    host=B_HOST,
    decor='<div class="sky"></div><div class="sun"></div><div class="gridfloor"></div>',
    css=r"""
:root{--pink:#ff2bd6;--cyan:#22e4ff;--lime:#b6ff3b;--qr-ink:#22e4ff;--confetti:#ff2bd6,#22e4ff,#b6ff3b,#ffb020}
body{font-family:Outfit,system-ui;color:var(--foreground,#fff)}
.tv{background:#0b0620;font-family:Bungee,system-ui;color:#fff;border:2px solid #2a1655}
.sky{inset:0;background:radial-gradient(1px 1px at 12% 20%,#fff,transparent),radial-gradient(1px 1px at 33% 9%,#fff8,transparent),radial-gradient(1.5px 1.5px at 58% 16%,#fff,transparent),radial-gradient(1px 1px at 81% 7%,#fffa,transparent),radial-gradient(1px 1px at 92% 26%,#fff,transparent),linear-gradient(#0b0620 30%,#2a0b4a 70%,#4a0d5e)}
.sun{left:50%;top:22cqw;width:22cqw;height:22cqw;margin-left:-11cqw;border-radius:50%;background:linear-gradient(#ffb020,#ff2bd6 70%);-webkit-mask:repeating-linear-gradient(#000 0 1.6cqw,transparent 1.6cqw 2.2cqw);opacity:.55}
.gridfloor{left:-50%;right:-50%;bottom:-6cqw;height:26cqw;background:linear-gradient(transparent 0,#0b0620 0) ,repeating-linear-gradient(90deg,#ff2bd6aa 0 .15cqw,transparent .15cqw 5cqw),repeating-linear-gradient(#ff2bd6aa 0 .15cqw,transparent .15cqw 5cqw);background-size:auto,auto,100% 5cqw;transform:perspective(20cqw) rotateX(55deg);transform-origin:50% 0;animation:run 1.2s linear infinite;-webkit-mask:linear-gradient(transparent,#000 40%)}
.gridfloor{background:repeating-linear-gradient(90deg,#ff2bd6aa 0 .15cqw,transparent .15cqw 5cqw),repeating-linear-gradient(#ff2bd6aa 0 .15cqw,transparent .15cqw 5cqw)}
@keyframes run{to{background-position:0 0,0 5cqw}}
.brand{color:#fff;text-shadow:0 0 .4cqw #fff,0 0 1.2cqw var(--pink),0 0 2.4cqw var(--pink)}
.badge{border:.2cqw solid var(--lime);color:var(--lime);border-radius:.8cqw;box-shadow:0 0 1cqw #b6ff3b66,inset 0 0 1cqw #b6ff3b44;text-shadow:0 0 .8cqw var(--lime)}
.card{background:#120a2ecc;border:.22cqw solid var(--cyan);border-radius:1.4cqw;box-shadow:0 0 1.2cqw #22e4ff66,inset 0 0 1.4cqw #22e4ff22;backdrop-filter:blur(4px)}
.join .k,.join .u{font-family:Outfit;font-weight:700;color:#cfe9ff}
.qr{background:#0b0620;border-radius:.8cqw;filter:drop-shadow(0 0 .4cqw #22e4ff)}
.code{color:#fff;text-shadow:0 0 .4cqw #fff,0 0 1.2cqw var(--pink),0 0 2.6cqw var(--pink);animation:flicker 5s infinite}
@keyframes flicker{0%,18%,22%,62%,64%,100%{opacity:1}20%,63%{opacity:.35}}
.roster{border-color:var(--pink);box-shadow:0 0 1.2cqw #ff2bd666,inset 0 0 1.4cqw #ff2bd622}
.roster h2{color:#fff;text-shadow:0 0 1cqw var(--pink)}
.roster h2 small{font-family:Outfit;font-weight:700;color:var(--lime)}
.p .n{font-family:Outfit;font-weight:700;color:#fff}
.p.free .slot{border:.2cqw dashed #ffffff44;border-radius:1.4cqw;color:#ffffff55;font-family:Outfit}
.bubble{background:#0b0620ee;color:#fff;border:.22cqw solid var(--cyan);border-radius:1.4cqw;box-shadow:0 0 1.2cqw #22e4ff66;font-family:Outfit;font-weight:500}
.bubble::before{content:'▸';position:absolute;left:-1.6cqw;bottom:1.2cqw;color:var(--cyan);transform:scaleX(-1);font-size:2.4cqw;text-shadow:0 0 .8cqw var(--cyan)}
.start{color:var(--lime);border:.22cqw solid var(--lime);border-radius:1cqw;box-shadow:0 0 1.4cqw #b6ff3b77;text-shadow:0 0 .8cqw var(--lime);animation:pulse 1.4s ease-in-out infinite}
@keyframes pulse{50%{box-shadow:0 0 2.6cqw #b6ff3bcc;transform:scale(1.03)}}
.phone{background:#05030f;box-shadow:0 0 0 2px #2a1655,0 0 18px #ff2bd633}
.screen{background:linear-gradient(#0b0620,#2a0b4a);color:#fff}
.screen .card{border-width:2px;border-radius:12px;box-shadow:0 0 10px #22e4ff55,inset 0 0 10px #22e4ff22}
.screen h3{font-size:16px}.screen h3,.big,.pts,.ring b{font-family:Bungee;text-shadow:0 0 4px #fff,0 0 12px var(--pink)}
.screen .top{color:#cfe9ff}
.tile.sel{border-color:var(--lime);box-shadow:0 0 14px #b6ff3b88,inset 0 0 10px #b6ff3b33}
.tile.dim{opacity:.4}
.btn{font-family:Bungee;font-size:15px;color:var(--lime);border:2px solid var(--lime);border-radius:12px;box-shadow:0 0 14px #b6ff3b77;text-shadow:0 0 8px var(--lime)}
.ring .bg{stroke:#ffffff1a}.ring .arc{stroke:var(--pink);filter:drop-shadow(0 0 2px var(--pink))}
.num b{font-family:Bungee;font-size:24px}
.num span{border-radius:10px!important}
.pts{color:var(--lime);text-shadow:0 0 4px #fff,0 0 14px var(--lime)}
.rank .me-row{border-color:var(--lime)}
""",
)

# ── C · Memphis-Pastell ───────────────────────────────────────────────────────

C_COLORS = ["#ffe680", "#9be3c8", "#ffb3c7", "#c7b6ff", "#7cc4ff"]


def c_avatar(i):
    c = C_COLORS[i % 5]
    bodies = [
        '<circle cx="50" cy="54" r="38"/>',
        '<rect x="13" y="17" width="74" height="76" rx="10"/>',
        '<path d="M50 8 L94 90 L6 90Z" stroke-linejoin="round"/>',
        '<path d="M12 54 a38 38 0 0 1 76 0 v38 h-76z"/>',
        '<rect x="14" y="20" width="72" height="72" rx="36" transform="rotate(12 50 56)"/>',
    ]
    eye_y = 66 if i % 5 == 2 else 52
    hats = [
        '<path d="M36 18 L50 0 L64 18Z" fill="#ff7a59" stroke="#26223a" stroke-width="4" stroke-linejoin="round"/>',
        '<rect x="34" y="4" width="32" height="10" rx="3" fill="#26223a"/><rect x="26" y="12" width="48" height="6" rx="3" fill="#26223a"/>',
        '',
        '<circle cx="50" cy="12" r="7" fill="#ff7a59" stroke="#26223a" stroke-width="4"/>',
        '<path d="M30 20 q10 -14 20 0 q10 -14 20 0" fill="none" stroke="#26223a" stroke-width="4" stroke-linecap="round"/>',
    ]
    return f"""<svg viewBox="0 0 100 100"><g class="bob">
<g transform="translate(5 5)" fill="#26223a" opacity=".9">{bodies[i % 5]}</g>
<g fill="{c}" stroke="#26223a" stroke-width="4.5">{bodies[i % 5]}</g>
<g fill="none" stroke="#26223a" stroke-width="2.5" opacity=".35"><path d="M30 80 l6 -6 M42 84 l6 -6 M54 84 l6 -6"/></g>
{hats[i % 5]}
<g class="blink" fill="#26223a"><circle cx="39" cy="{eye_y}" r="4.5"/><circle cx="61" cy="{eye_y}" r="4.5"/></g>
<circle cx="31" cy="{eye_y + 10}" r="4" fill="#ff7a59" opacity=".5"/><circle cx="69" cy="{eye_y + 10}" r="4" fill="#ff7a59" opacity=".5"/>
<path d="M44 {eye_y + 11} Q50 {eye_y + 17} 56 {eye_y + 11}" fill="none" stroke="#26223a" stroke-width="3.5" stroke-linecap="round"/>
</g></svg>"""


C_HOST = """<svg viewBox="0 0 100 112">
<g transform="translate(5 5)" fill="#26223a"><path d="M20 70 Q4 70 6 52 Q8 36 26 38 Q28 14 52 14 Q76 14 78 36 Q96 34 94 54 Q92 72 76 70 Z"/></g>
<path d="M20 70 Q4 70 6 52 Q8 36 26 38 Q28 14 52 14 Q76 14 78 36 Q96 34 94 54 Q92 72 76 70 Z" fill="#fff" stroke="#26223a" stroke-width="4.5" stroke-linejoin="round"/>
<g fill="none" stroke="#7cc4ff" stroke-width="3" stroke-linecap="round"><path d="M30 30 q6 -6 12 0"/></g>
<g class="blink" fill="#26223a"><circle cx="40" cy="44" r="4"/><circle cx="62" cy="44" r="4"/></g>
<circle cx="32" cy="54" r="4.5" fill="#ffb3c7"/><circle cx="70" cy="54" r="4.5" fill="#ffb3c7"/>
<ellipse class="mouth" cx="51" cy="56" rx="6" ry="5" fill="#26223a"/>
<path d="M30 70 L26 98 M72 70 L76 98" stroke="#26223a" stroke-width="4.5" stroke-linecap="round"/>
<rect x="14" y="96" width="20" height="8" rx="4" fill="#ff7a59" stroke="#26223a" stroke-width="3.5"/><rect x="68" y="96" width="20" height="8" rx="4" fill="#ff7a59" stroke="#26223a" stroke-width="3.5"/>
</svg>"""

C_SHAPES = """
<svg class="shapes" viewBox="0 0 160 90" preserveAspectRatio="none">
 <g class="drift"><path d="M58 6 q3 -4 6 0 t6 0 t6 0 t6 0" fill="none" stroke="#26223a" stroke-width="1.1" stroke-linecap="round"/></g>
 <g class="drift d2"><path d="M106 86 l5 -8 l5 8z" fill="#ffb3c7" stroke="#26223a" stroke-width=".9"/></g>
 <g class="drift d3"><circle cx="150" cy="12" r="4" fill="#9be3c8" stroke="#26223a" stroke-width=".9"/></g>
 <g class="drift"><rect x="56" y="80" width="10" height="5" rx="1" fill="#ffe680" stroke="#26223a" stroke-width=".9" transform="rotate(-14 61 82)"/></g>
 <g class="drift d2"><path d="M80 84 q3 -5 6 0 t6 0 t6 0" fill="none" stroke="#ff7a59" stroke-width="1.2" stroke-linecap="round"/></g>
 <g class="drift d3"><path d="M30 80 l3 3 m0 -3 l-3 3" stroke="#26223a" stroke-width="1" stroke-linecap="round"/></g>
</svg>
<div class="dots"></div><div class="blob1"></div><div class="blob2"></div>"""

C = dict(
    caption="C · Memphis-Pastell: hell und verspielt, geometrische Figuren, Muster und farbige Versatz-Schatten",
    fonts="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap",
    avatar=c_avatar,
    host=C_HOST,
    decor=C_SHAPES,
    css=r"""
:root{--ink:#26223a;--paper:#fdf6ec;--qr-ink:#26223a;--confetti:#ffe680,#9be3c8,#ffb3c7,#c7b6ff,#7cc4ff,#ff7a59}
body{font-family:Fredoka,system-ui;color:var(--foreground,#fff)}
.tv{background:var(--paper);font-family:Fredoka,system-ui;font-weight:600;color:var(--ink);border:3px solid var(--ink)}
.shapes{inset:0;width:100%;height:100%;z-index:1}
.drift{animation:drift 6s ease-in-out infinite alternate}.d2{animation-duration:7.5s;animation-delay:-2s}.d3{animation-duration:5s;animation-delay:-1s}
@keyframes drift{to{transform:translate(2px,-2px) rotate(4deg)}}
.dots{right:-2cqw;top:30cqw;width:16cqw;height:16cqw;border-radius:50%;background:radial-gradient(#26223a 22%,transparent 24%) 0 0/1.4cqw 1.4cqw;opacity:.35}
.blob1{left:-6cqw;bottom:-8cqw;width:30cqw;height:22cqw;border-radius:50%;background:#c7b6ff;opacity:.55}
.blob2{right:22cqw;top:-7cqw;width:20cqw;height:14cqw;border-radius:50%;background:#9be3c8;opacity:.5}
.brand{font-weight:700;font-size:3cqw;color:var(--ink);background:#ffe680;padding:.2cqw 1.4cqw;border:.28cqw solid var(--ink);border-radius:1cqw;box-shadow:.5cqw .5cqw 0 #ff7a59;transform:rotate(-2deg)}
.badge{background:#fff;border:.28cqw solid var(--ink);border-radius:99cqw;box-shadow:.4cqw .4cqw 0 #7cc4ff}
.card{background:#fff;border:.28cqw solid var(--ink);border-radius:1.6cqw}
.join{box-shadow:.8cqw .8cqw 0 #ffb3c7}
.roster{box-shadow:.8cqw .8cqw 0 #9be3c8}
.join .u{font-weight:700}
.qr{background:#fff;border-radius:.8cqw}
.code{font-weight:700;color:var(--ink);background:linear-gradient(transparent 55%,#ffe680 55% 92%,transparent 92%);display:inline-block;padding:0 1cqw}
.roster h2 small{color:#ff7a59}
.p .n{font-weight:600}
.p.free .slot{border:.28cqw dashed #26223a55;border-radius:1.6cqw;color:#26223a66}
.bubble{background:#fff;border:.28cqw solid var(--ink);border-radius:2cqw;box-shadow:.5cqw .5cqw 0 #c7b6ff;font-weight:500}
.bubble::before{content:'';position:absolute;left:-1.5cqw;bottom:1.6cqw;width:1.6cqw;height:1.6cqw;background:#fff;border-left:.28cqw solid var(--ink);border-bottom:.28cqw solid var(--ink);transform:rotate(45deg) translate(.6cqw,-.1cqw)}
.start{background:#ff7a59;color:#fff;font-weight:700;border:.28cqw solid var(--ink);border-radius:1.2cqw;box-shadow:.45cqw .45cqw 0 var(--ink);animation:nudge 1.8s ease-in-out infinite}
@keyframes nudge{50%{transform:translate(-.2cqw,-.3cqw);box-shadow:.75cqw .75cqw 0 var(--ink)}}
.phone{background:var(--ink);box-shadow:0 0 0 2px #26223a}
.screen{background:var(--paper) radial-gradient(#26223a22 1.2px,transparent 1.5px) 0 0/14px 14px;color:var(--ink)}
.screen .card{border-width:2.5px;border-radius:12px;box-shadow:3px 3px 0 #c7b6ff}
.screen h3,.big,.pts{font-weight:700}
.screen .top{font-weight:600;opacity:.7}
.tile.sel{background:#ffe680;box-shadow:3px 3px 0 #ff7a59}.tile.dim{opacity:.5}
.btn{font-weight:700;background:#ff7a59;color:#fff;border:2.5px solid var(--ink);border-radius:12px;box-shadow:3px 3px 0 var(--ink)}
.ring .bg{stroke:#26223a1a}.ring .arc{stroke:#7cc4ff}
.ring b{font-weight:700}
.num b{font-weight:700}
.num span{background:#9be3c8;border-radius:50%!important}
.big{color:var(--ink)}
.pts{font-size:52px;color:#ff7a59;text-shadow:3px 3px 0 var(--ink)}
.rank .me-row{background:#9be3c8}
""",
)

for key, theme in (("a-showbuehne", A), ("b-neon", B), ("c-memphis", C)):
    (HERE / f"{key}.html").write_text(page(theme), encoding="utf-8")
    print("wrote", key)
