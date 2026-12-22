# Architecture: games platform

A self-hosted server for party games. Players get together in a room and play from their phones, with an optional TV screen. One shared phone also works. Hitster (in `~/projects/hitster-online`) is the first game, and more games get added as plugins.

For now it's for me and my family, so keep it simple. It might become open source later, so keep game code and private setup apart (see the "Open source later" section).

## Decisions

| Question | Decision | Why |
|---|---|---|
| Microservices or monolith | **Modular monolith**: one Node process and one container. Each game is a package. | Lobby handoff, WebSocket routing and reconnect logic would have to be built again for each service. That isn't worth it at family scale. |
| Plugin boundary | A typed `GamePlugin` contract. State, actions and views are all serialisable JSON. | A game can move into a worker or its own container later without changing the contract. Restart handoff works for every game without extra code. |
| "Offline" | Players are in the same room, with every device connected to the server: phones, a TV, or one shared phone. | There's no no-internet or single-device mode. Engines run only on the server. |
| Stack | The same as hitster-online: TypeScript, Express, Socket.io v4, React 18, Vite, Tailwind, Vitest, Playwright, npm workspaces. | Hitster code moves over with little rewriting. |
| Persistence | In memory, plus a state file (`HANDOFF_FILE`) written about a second after every change. No database. | Survives deploys and crashes (`kill -9` included) without running a database. Leaderboards or history may come later. |
| Accounts | None. Identity is a secret session token per seat plus a name, unique within a room. | Enough for family play; nothing to sign up for. |

## Repo layout

```
platform/
  server/      Express + Socket.io, rooms, identity, timers, handoff, logging
  client/      Shell: entry page, lobby, game picker, TV mode, i18n, socket
  shared/      Platform types (Room, Player, events) and the GamePlugin contract
  ui/          UI kit for platform and games: Avatar, Countdown, Splash, Confetti
games/
  estimate/    placeholder game (estimation quiz), the reference plugin
    server/    rules (GamePlugin) + server-only data
    client/    Game, Tv, Settings components + messages
    shared/    state / action / view / config types
  hitster/     Hitster (Apache-2.0, see its NOTICE)
  spruchreif/  show game: Herdentrieb, Punchline-Duell, Bluff-Quiz, "Wer würde am ehesten …?"
docs/
```

Games are registered in `platform/server/src/games.ts` and `platform/client/src/games.ts`, one import line per game, so there's no runtime plugin discovery. A game's client bundle is lazy-loaded, so the entry page stays small.

## What the platform owns

These are taken from hitster-online, where they currently live mixed in with Hitster code:

- **Rooms**: room code, admins (whoever opens the room is the first one; admins can name more admins, and the last admin can't step down), the game an admin picks in the lobby (none at first) and its config, status (`lobby → playing → ended`), and deleting a room once everyone is offline (`EMPTY_ROOM_TTL`).
- **Look („Papier“)**: light paper and pastel card with a fibre texture, soft shadows instead of outlines, tape strips, torn edges and letters cut from paper scraps (`CutLetters` in `@games/ui`), Lilita One for headings and Nunito for text (self-hosted via @fontsource). The `night-*` colour names stay from the first look and now mean page → card → inset → kraft. Tokens and component classes (`card`, `sticker`, `btn-*`, `input`, `title-pop`, `cut`) live in `client/tailwind.config.js` and `client/src/index.css`, so games pick the look up through the shared classes. The illustrations under `client/public/art/` (paper avatars, game icons, the paper theatre, Spruchreif's round cards) come from the own FLUX.2 server via `scripts/gen-art.mjs`. They are generated once and committed, never fetched at runtime. The style directions that were considered are in `docs/design/` (D is the one in use). Games may bring their own look over their own background: Hitster uses a retro music poster (mockup E).
- **Identity**: each seat on a device has a secret session token (socket auth `sessionId`, kept in localStorage). The server stores only its sha256 and gives the seat a separate random public player id; that id is what rooms, games and other devices see, and it opens nothing. Joining with the name of a player who has been offline for at least a minute (`TAKEOVER_AFTER_MS`) takes over that seat and binds it to the new token; the old device loses it. The entry page offers a quick rejoin.
- **Flood limits** (`server/limits.ts`): 64 KB per packet, a token bucket per socket (burst 40, 15 events/s), 80 sockets and 15 new rooms per 10 minutes per IP (first `X-Forwarded-For` entry, which Traefik sets), at most 300 rooms.
- **Presence**: connected/offline status. A game is told when a player goes offline, comes back or leaves (`onPlayerChange`) and decides what that means, for example Hitster skipping that player's turn after 15s.
- **Kick, leave and spectators**: someone who joins mid-game watches until the next game.
- **Open rooms** on the start page (`GET /api/rooms`, rooms where someone is online): tap one to join.
- **Teams**: built in the lobby when the chosen game has `meta.teams`. Everyone picks or opens a team for themselves and for the people on their device. `setup` gets `teamId` per seat and `ctx.teams`. Once teams exist, everyone has to be in one.
- **Hot-seat / shared phone**: one socket per local player. The screen follows whoever's turn it is.
- **TV observer**: `/?tv=CODE`, with no seat. It gets the `'tv'` view and the join QR code.
- **Timers**: games ask for them through the context and the platform runs them. That way timers survive the handoff.
- **Synced cues**: `playAt` / `serverNow` scheduling for audio or other cues that every device has to hit at the same moment.
- **State file**: room state, pending timers and game runtime data are written atomically to `HANDOFF_FILE` at most once a second after changes, every minute, and on SIGTERM; the server picks them up on start. Empty rooms keep their expiry clock across restarts. The file holds token hashes and game secrets (mode 600).
- **Audio**: one shared `<audio>` element and AudioContext per device, unlocked on the first tap (iOS), plus a per-device mute (in the room menu and on the TV). Games get `audio.play(url, { delayMs })` (pass a cue's delay to stay in sync) and `audio.effect('chime' | 'success' | 'fail' | 'tick' | 'fanfare')`.
- **Phone screen**: no header. One menu button in the top right corner (`RoomMenu`) holds sound, music, language, back to lobby and leave; line icons live in `components/icons.tsx`. A game that starts at the very top sets `ownTop` and leaves that corner free.
- **TV motion**: the TV ignores "reduced motion" (many TV boxes report it): platform and game styles only calm down phones (`html:not(.is-tv)` or a phone class). Each screen logs size, reduced motion and browser once as `tv:` in the server log.
- **Late screens**: `useLateSync(root, view.phaseAt, serverTime)` from `@games/ui` moves a screen that opens in the middle of a scene ahead to where the others are; `useStep` for steps in code.
- **Selfies** (`client/src/selfie`, `SelfieCam`, `server/src/selfies.ts`): an avatar can be a selfie, always with a filter on the face. Face detection runs on the phone (MediaPipe face landmarker, Apache-2.0, program and model served by us). It is pinned to 0.10.21, because 1.x reports usage to Google; the build fails if that gets in. Only the finished 320 px JPEG goes to the server, is kept in memory with the player (and in the handoff file) under a random id, and is gone with the room. The props come from `scripts/art-masks.mjs`.
- **i18n** (DE by default, plus EN), language switcher, and the `[ROOM] area: message` logging. Games get `log(area, message)`, which goes from the browser into the server log (buffered while offline).

## GamePlugin contract

The source of truth is `platform/shared/src/plugin.ts` (server side) and `platform/shared/src/client.ts` (client side). `games/estimate` is the reference game.

A game package `games/<id>` (npm workspace `@games/<id>`) has:

- `server/index.ts`: `export default defineGame({...})` with `id`, `meta`, `defaultConfig`, `validateConfig`, `setup` (may be async), optional `settingsRequest` (server-side questions from the settings screen, e.g. playlist search), optional `start` (the first timers), optional `server` hooks (`init(api)` for HTTP routes under `/api/games/<id>/`, `api.dispatch` / `api.updateConfig` from outside an action, e.g. an OAuth callback; `saveRuntime` / `restoreRuntime` for data outside game state, such as per-room logins, which goes into the handoff; `roomDeleted`), `onAction`, optional `onPlayerChange` (`online` / `offline` / `left`), `viewFor`, optional `needsAction`, and `result`.
- `client/index.tsx`: `{ id, messages: { de, en }, Game, Tv?, Settings?, SettingsSummary? }`, with lazy components. `Settings` gets its own screen (the platform only adds the title bar with Back/Done) and can be as complex as the game needs: tabs, search, previews, using `request()` → `settingsRequest`. `SettingsSummary` is one line on the lobby card. `messages` must have `icon`, `name` and `tagline`. Components get `t`, which looks in the game's keys first.
- `shared/`: state, action, view and config types.

Rules:

1. **State is plain JSON.** That includes the deck, the card in play, and anything Hitster keeps today in `index.ts` Maps such as `liveDecks`, `pendingCards` and `pendingChallenges`. The platform copies state before every call (`structuredClone`), so `onAction` may mutate what it gets. It saves state, the RNG seed and pending timers in the handoff.
2. **Use the context, not the environment:** `ctx.now` instead of `Date.now()`, `ctx.random()` instead of `Math.random()`, and `ctx.schedule` / `ctx.cancel` instead of `setTimeout`. Timers fire as `by: 'system'`.
3. **Async work goes through `ctx.run`.** The result comes back as a normal action. Examples are starting Spotify playback and looking up a release year. `onAction` stays synchronous and testable.
4. **Reject with `throw new GameError('<gameId>.<key>')`.** The state and effects of that call are thrown away, and the client shows the translated message.
5. **Clients only ever get `viewFor(...)`.** They never get raw state. After every change, each socket gets its own view (a player id, `'tv'` or `'spectator'`). Data the client must not see stays on the server, like the estimate answers in `server/questions.ts`. Moments like "play now" are `ctx.cue(kind, inMs)`, not state.
6. **The client never runs game logic.** A game's client package renders the view and sends actions, and that's all it does.

## Socket events

All of them are typed in `platform/shared/src/protocol.ts`. Requests answer through a Socket.io ack (`{ ok: true, ... }` or `{ ok: false, code, params }`).

```
client → server  room:create  room:join  room:observe  room:leave  room:kick  room:admin
                 game:select  game:config  game:settings-request  game:start  game:end  game:action  debug:log
server → client  room:state   game:view   game:cue   room:kicked   room:closed
```

Games don't define their own Socket.io events. Each game's action union is its protocol.

## Migration plan

hitster-online keeps running at hitster.julianullrich.de until the platform version is as good.

1. **Scaffold** ✅ (2026-12-18): workspaces, platform server and client, and the estimate game. Runs at games.julianullrich.de.
2. **Platform parity with hitster-online** ✅ (2026-12-18): the platform was written fresh in step 1, so this step added what Hitster had at platform level and the platform still lacked: open rooms list, teams, audio unlock + device mute, browser logging, a UI kit (avatars, countdown, splash, confetti), and server hooks for game HTTP routes and runtime handoff. Left in Hitster on purpose (it goes into the Hitster plugin in step 3): bots, timeline/turn UI, Spotify (incl. the TV's Web Playback SDK).
3. ✅ **Hitster as a plugin** (2026-12-18): `games/hitster` (Apache-2.0, see its `NOTICE`). The rules are rewritten on plain JSON state (`server/engine.ts`, turn flow via `ctx.schedule`, preview URL and MusicBrainz year via `ctx.run`). Spotify deck building, embed previews, original years and naming were taken over with their tests. The UI follows design A "Vinyl-Nacht" (record with timer ring, vertical timeline with ▲/▼ placeholder, reveal stage, end screen with fanned cards); the game shows its own end screen (`ownResult`). Open: full songs via Spotify Connect + TV Web Playback SDK (connect login routes via `server.init`, tokens via `saveRuntime`), streak and end statistics (not decided yet).
   Platform: generated background music (`platform/client/src/music.ts`) that steps back while a game plays audio; auto = TV, phones only without TV.
4. **Switch over**: a new compose stack in `~/docker/`, behind the same Traefik `gate`/`fail2ban` middlewares. `hitster.julianullrich.de` either points at the new container or redirects to it.
5. **Next games.**
   - ✅ **Spruchreif** (2026-12-18): `games/spruchreif`, a show game for 3–12 players. Rules in `server/engine.ts` (phases via `ctx.schedule`, early advance, host next / +30 s / pause), anonymous views until the reveal (`server/view.ts`), prompt packs as JSON in `packs/` (no repeats per room, also across "play again"; 18+ packs need a confirmation). Music and sounds are synthesized in WebAudio (`client/sound.ts`), so they can be swapped for produced files later; the game takes over the platform's background music via `GameAudio.ownMusic`. Plays on the TV, or in phones-only mode on one host phone. A moderator (cheeky, over-the-top showmaster) welcomes, explains each round (`shared/explain.ts`, the same steps the TV shows), reads every prompt and reacts to results with fixed lines (`server/lines.ts`). All of it is voiced ahead of time with OpenAI's gpt-4o-mini-tts (`scripts/gen-voice.mjs`, run again after editing packs or lines; ~1 $ for everything) into `games/spruchreif/voice/` (mono MP3 + `manifest.json` keyed by a hash of the text); at show time a line is only looked up (`server/voice.ts`) and served from `/api/games/spruchreif/voice/<file>`, so nothing waits on a speech engine. Names and player answers are never spoken (they can't be voiced ahead); `{player}` in a prompt is read as "Dings". The phase lasts while the moderator talks (`talkUntil`). Claude acts as the herd jury (merges answers that mean the same, the plain grouping counts after 8 s) and writes stand-in lies for the bluff quiz. Everything is optional: without keys the show runs with fixed rules and no voice. `GameHttpResponse.send()` serves raw bytes for this.

## Open source later

- Keep secrets, domains and compose files out of the repo. Use only `.env.example`.
- hitster-online is a fork of dionmeijer/hitster-online under **Apache 2.0**. Code copied from it has to keep the licence and attribution (a NOTICE file).
- "Hitster" is a trademark. Before publishing, rename the game plugin and its visible texts.
