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
| Persistence | In memory, plus the restart handoff file. No database. | Same as hitster-online. Leaderboards or history may come later. |
| Accounts | None. Identity is a sessionId plus a name, unique within a room. | Same as hitster-online. |

## Repo layout

```
platform/
  server/      Express + Socket.io, rooms, identity, timers, handoff, logging
  client/      Shell: entry page, lobby, game picker, TV mode, i18n, socket
  shared/      Platform types (Room, Player, events) and the GamePlugin contract
games/
  estimate/    placeholder game (estimation quiz), the reference plugin
    server/    rules (GamePlugin) + server-only data
    client/    Game, Tv, Settings components + messages
    shared/    state / action / view / config types
  hitster/     (step 3)
docs/
```

Games are registered in `platform/server/src/games.ts` and `platform/client/src/games.ts`, one import line per game, so there's no runtime plugin discovery. A game's client bundle is lazy-loaded, so the entry page stays small.

## What the platform owns

These are taken from hitster-online, where they currently live mixed in with Hitster code:

- **Rooms**: room code, admins (whoever opens the room is the first one; admins can name more admins, and the last admin can't step down), the game an admin picks in the lobby (none at first) and its config, status (`lobby → playing → ended`), and deleting a room once everyone is offline (`EMPTY_ROOM_TTL`).
- **Identity**: a sessionId plus a unique name. Joining with an offline player's name takes over that seat, and the entry page offers a quick rejoin.
- **Presence**: connected/offline status. A game is told when a player goes offline, comes back or leaves (`onPlayerChange`) and decides what that means, for example Hitster skipping that player's turn after 15s.
- **Kick, leave and spectators**: someone who joins mid-game watches until the next game.
- **Hot-seat / shared phone**: one socket per local player. The screen follows whoever's turn it is.
- **TV observer**: `/?tv=CODE`, with no seat. It gets the `'tv'` view and the join QR code.
- **Timers**: games ask for them through the context and the platform runs them. That way timers survive the handoff.
- **Synced cues**: `playAt` / `serverNow` scheduling for audio or other cues that every device has to hit at the same moment.
- **Restart handoff**: on SIGTERM, room state and pending timers are written to `HANDOFF_FILE` and picked up again on start.
- **i18n** (DE by default, plus EN), header, language switcher, and the `[ROOM] area: message` logging plus `debug:log` from browsers.

## GamePlugin contract

The source of truth is `platform/shared/src/plugin.ts` (server side) and `platform/shared/src/client.ts` (client side). `games/estimate` is the reference game.

A game package `games/<id>` (npm workspace `@games/<id>`) has:

- `server/index.ts`: `export default defineGame({...})` with `id`, `meta`, `defaultConfig`, `validateConfig`, `setup` (may be async), optional `settingsRequest` (server-side questions from the settings screen, e.g. playlist search), optional `start` (the first timers), `onAction`, optional `onPlayerChange` (`online` / `offline` / `left`), `viewFor`, optional `needsAction`, and `result`.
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
2. **Pull the platform out of hitster-online**: move room/identity/presence/hot-seat/TV/handoff/i18n code from `server/src/index.ts`, `rooms/`, `GameRoom.tsx`, `EntryPage.tsx` and `ObserverScreen.tsx` into `platform/`. The tests come along too (`store.test.ts`, `handoff.test.ts`).
3. **Port Hitster as a plugin**: `engine.ts` (already pure) and its tests move over almost unchanged. Orchestration in `index.ts` (turn start, challenge window, flip delay, Spotify playback with fallback) becomes `onAction` + `ctx.schedule` + `ctx.run`. Spotify (`spotify/`) stays inside `games/hitster/server`, because only Hitster uses it.
4. **Switch over**: a new compose stack in `~/docker/`, behind the same Traefik `gate`/`fail2ban` middlewares. `hitster.julianullrich.de` either points at the new container or redirects to it.
5. **Next games.**

## Open source later

- Keep secrets, domains and compose files out of the repo. Use only `.env.example`.
- hitster-online is a fork of dionmeijer/hitster-online under **Apache 2.0**. Code copied from it has to keep the licence and attribution (a NOTICE file).
- "Hitster" is a trademark. Before publishing, rename the game plugin and its visible texts.
