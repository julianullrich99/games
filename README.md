<img src="assets/icon.svg" width="64" height="64" alt="">

# Spieleabend

Party games for the living room: everyone plays on their own phone, one phone can be shared by several people, and a TV can show the big picture. A room code (or QR code) brings people into the room, and the host picks a game.

Architecture and plugin contract: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Development

```bash
npm install
npm run dev          # server on :3000 (tsx watch) + client on :5173 (Vite, proxies /socket.io)
npm test             # vitest: platform + games
npm run typecheck
npm run build        # platform/server/dist/index.js (bundled) + platform/client/dist
npm start            # serves the built client on :3000
node scripts/smoke.mjs http://localhost:3000   # full game over sockets
node scripts/smoke-hitster.mjs http://localhost:3000   # Hitster round (test songs without Spotify credentials)
node scripts/smoke-spruchreif.mjs http://localhost:3000   # Spruchreif: two whole shows, leaks, host controls
```

Several players: open more browser tabs, or use **Add a player on this device** in the lobby. TV view: `/?tv=CODE`.

## Adding a game

1. Copy the structure of `games/schwindel` to `games/<id>` (without its voice, music and art) and name the package `@games/<id>`.
2. Write the rules in `server/index.ts` (`defineGame`), the screens in `client/`, and tests next to the rules.
3. Register it in `platform/server/src/games.ts` and `platform/client/src/games.ts`, and add `"@games/<id>": "*"` to both packages' dependencies.
4. `npm install && npm test`.

## Deployment

`docker build .` gives one image: the server runs `node server.js` on port 8080 and serves the client. Set `HANDOFF_FILE` to a mounted path so rooms and running games survive restarts and crashes. See `deploy/compose.example.yaml` and `.env.example`.
