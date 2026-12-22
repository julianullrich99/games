# Spruchreif show music

The background music of Spruchreif is written as [Strudel](https://strudel.cc) patterns in
`patterns.mjs` and rendered to MP3 loops in `games/spruchreif/music/`. The app only ships
those MP3 files and `manifest.json`. No Strudel code goes into the client or server bundle.

```sh
cd scripts/music
npm install                      # standalone package, not part of the npm workspaces
node render.mjs                  # all tracks
node render.mjs herd duel        # only these
node render.mjs --preview /tmp/music-preview   # also write a ~20 s preview mix per track
```

Rendering runs superdough (Strudel's audio engine) in headless Chromium
(`playwright-core`). It looks for a Playwright `chromium_headless_shell` in
`~/.cache/ms-playwright`; set `CHROME=/path/to/chrome` to use another browser. Each track
takes one to three minutes.

## Tracks and stems

One theme (the hook "da-da-DAA da-DAA", F–F–A–C–E♭–D in F major), varied per track:

| Track   | Mood                                     | BPM | Bars | Stems                   |
|---------|------------------------------------------|-----|------|-------------------------|
| herd    | bouncy, silly oom-pah funk, whistle/kazoo | 116 | 16   | base, rhythm, urgency   |
| duel    | competitive funk, call and answer L/R     | 112 | 16   | base, rhythm, urgency   |
| bluff   | sneaky spy swing, muted trumpet, pizzicato | 100 | 16   | base, rhythm, urgency   |
| finale  | big show band, brass and four-on-the-floor | 126 | 16   | base, rhythm, urgency   |
| reveal  | tension bed, timpani, swelling roll       | 96  | 8    | base, rhythm            |
| results | celebration funk                          | 120 | 16   | base, rhythm            |

- **base**: bass, chords and tune. Always plays.
- **rhythm**: drums. Plays while players answer or vote.
- **urgency**: faster hats, ticking, stabs and a riser. Plays in the last 10 seconds.

`reveal` and `results` have no layers in the game, so both of their stems always play.

## How the loops stay seamless

Each stem is rendered for two loop lengths. The second loop already contains the reverb
and note tails of the first one, so it joins its own start without a click. Loop lengths
are whole samples at 44.1 kHz, and every stem of a track has the same length.

MP3 adds a short delay at the start, so each file holds the loop plus 0.25 s of wrap-around
audio before and after it. `render.mjs` decodes every file in Chromium and measures where
the loop really starts. It writes that point to `manifest.json` as `start`.
`games/spruchreif/client/sound.ts` plays all stems of a track as looping
`AudioBufferSourceNode`s, using `loopStart = start` and `loopEnd = start + loop`. All stems
start at the same moment.

The stems are encoded with LAME:

- base: stereo, 96 kbit/s
- rhythm: mono, 80 kbit/s
- urgency: mono, 64 kbit/s

All stems of a track share one gain. It brings the full mix to about −18 dBFS RMS, or lower
if the peaks would clip.

## Sources and licences

| What | Licence | Use |
|------|---------|-----|
| `@strudel/core`, `@strudel/mini` 1.3.0 (pattern language) | AGPL-3.0-or-later | dev-time only, in this folder |
| `superdough` 1.4.0 (Strudel's synth engine) | AGPL-3.0-or-later | dev-time only, renders in headless Chromium |
| `esbuild` | MIT | bundles the patterns for the browser |
| `playwright-core` | Apache-2.0 | drives headless Chromium |
| `@breezystack/lamejs` 1.2.7 | LGPL-3.0 | MP3 encoding |

- **Sounds**: only superdough's built-in synthesizers. That means `sine`, `triangle`,
  `square`, `sawtooth`, `pulse`, `supersaw` (with FM, filters and envelopes), the `sbd`
  synth kick, and `white`/`pink` noise for snare, hats, claps and risers. No sample packs and
  no recorded audio.
- **Music**: the melodies, bass lines and arrangements in `patterns.mjs` are original and
  were written for this project. They do not quote any existing show or song.
- **What ships**: the rendered MP3s are audio output, not Strudel code. The AGPL packages
  stay in `scripts/music/node_modules` and are never imported by `games/` or `platform/`.

## Changing the music

1. Edit `patterns.mjs`. One cycle is one bar.
2. Run `node render.mjs <track> --preview <dir>`.
3. Listen to the previews.
4. Commit the changed MP3s and `manifest.json`.

Each stem URL carries a content hash (`?v=`), so browsers fetch the new files.

## Bauchgefühl

The same renderer makes the music of Bauchgefühl from `patterns-bauchgefuehl.mjs`:

```sh
node render.mjs --game bauchgefuehl [track ...]    # writes games/bauchgefuehl/music/
node check.mjs --game bauchgefuehl                 # measures loudness, peaks, clipping and loop seams
```

| Track  | Where                                        | BPM | Bars | Stems                 |
|--------|----------------------------------------------|-----|------|-----------------------|
| calm   | explanations (base only), guessing (+ rhythm) | 104 | 16   | base, rhythm, urgency |
| blitz  | Mehrheits-Blitz                              | 132 | 16   | base, rhythm, urgency |
| reveal | reveals before the points, awards            | 100 | 8    | base, rhythm          |
| finale | questions of the last round                  | 122 | 16   | base, rhythm, urgency |
| party  | opening, points, standings, winner           | 116 | 16   | base, rhythm          |

All tracks are in C, like the game's effects, and share the hook C–A–E ("BAUCH-ge-FÜHL": long,
short, long). The urgency stem fades in gradually while the timer runs out. If a file can't be
loaded, the client plays a small WebAudio groove instead (`playStep` in
`games/bauchgefuehl/client/sound.ts`).
