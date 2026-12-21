# Spiel-Schnittstelle v2 (Entwurf)

Stand 21.12.2026 · Entwurf zum Zusammenführen von „games“ und RADAU. Zum Kommentieren, nichts davon ist schon gebaut.

## Ziel

Ein Spiel ist ein Ordner unter `games/<id>`. Die Plattform kümmert sich um Räume, Sitzungen,
Verbindungen, Timer, Speicherung, Audio, Stimme und die App-Hülle. Das Spiel kümmert sich um seine
Regeln und darum, wer was sehen darf. Ein Spiel kennt weder Sockets noch tRPC, Datenbanken oder
Capacitor.

Grundlage ist die heutige Schnittstelle aus `platform/shared/src/plugin.ts` und `client.ts`.
Damit laufen schon drei Spiele, die Wiederaufnahme nach Neustart und die Tests. Aus RADAU kommen
hinzu: zod-Schemas an jeder Grenze, Request-IDs gegen doppelte Aktionen, Raumversionen, der
Display- oder Handy-Modus auf Plattformebene sowie die App mit nativen Fähigkeiten.

## 1 · Ordner

```
games/<id>/
  manifest.ts        statische Angaben, von Server und Client gelesen
  server/index.ts    defineGame({...}): Regeln, Sichten, Timer
  client/index.tsx   defineClientGame({...}): Game, Tv, Settings
  shared/            Typen und zod-Schemas für Aktionen, Konfiguration und Sichten
  i18n/{de,en,es}.ts Texte des Spiels (Namensraum <id>.)
  assets/            Bilder, Klänge, Schriften (Vite importiert sie)
  LICENSE, NOTICE    falls abweichend (z. B. Apache bei hitster)
```

Jedes Spiel ist ein eigenes Workspace-Paket `@games/<id>`. Es darf nur `@games/shared`,
`@games/ui` und eigene Abhängigkeiten importieren, nie andere Spiele oder Plattforminterna.

## 2 · Manifest

```ts
export default defineManifest({
  id: 'spruchreif',
  apiVersion: 2,                 // Version dieser Schnittstelle
  stateVersion: 3,               // steigt, wenn sich der gespeicherte Zustand ändert (siehe 7)
  players: { min: 3, max: 10 },
  spectators: true,
  modes: ['display', 'phones'],  // gemeinsamer Bildschirm und/oder nur Handys
  teams: false,
  requires: [],                  // Fähigkeiten, siehe 5
  ageRating: 12,                 // höchste Stufe; Inhalte darüber nur nach Bestätigung
  art: { icon: './assets/icon.webp', cover: './assets/cover.webp' },
  license: 'MIT',
});
```

Name und Untertitel stehen in den Texten (`<id>.name`, `<id>.tagline`), nicht im Manifest.

## 3 · Server

Ein Spiel ist eine reine Zustandsmaschine: `(Zustand, Aktion) → Zustand`. Alles, was nicht
deterministisch ist, geht über den Kontext: Zeit, Zufall, Timer, asynchrone Aufgaben. Dadurch
übersteht ein Spiel jeden Neustart, und Tests brauchen weder Netz noch Uhr.

```ts
export default defineGame({
  manifest,
  config: { schema: ConfigSchema, default: DEFAULT_CONFIG },
  action: ActionSchema,                    // zod; die Plattform prüft vor onAction
  setup(players, config, ctx) { return initialState },
  start?(state, ctx) { ... },              // z. B. ersten Timer setzen
  onAction(state, by, action, ctx) { ... },
  onPlayerChange?(state, player, change, ctx) { ... },   // 'online' | 'offline' | 'left' | 'joined'
  viewFor(state, viewer) { ... },          // einzige Stelle, an der Verborgenes entfernt wird
  needsAction?(state, player) { ... },     // für das geteilte Handy und Erinnerungen
  result(state) { ... },                   // null, solange das Spiel läuft
  migrate?(state, fromVersion) { ... },    // siehe 7
  settingsRequest?(config, request, ctx) { ... },
  prepare?(config, ctx) { ... },
  server?: { init, saveRuntime, restoreRuntime, roomDeleted },
});
```

`ctx` in `onAction` (wie heute):

| Feld | Zweck |
|---|---|
| `now` | Serverzeit dieser Aktion. Nie `Date.now()` im Spiel. |
| `random()` | pro Raum geseedet, übersteht Neustarts. Nie `Math.random()`. |
| `schedule(id, ms, action)` / `cancel(id)` | Timer als Aktion (`by: 'system'`), wird gespeichert |
| `cue(kind, ms?, data?)` | gleichzeitiges Signal an alle Geräte (Klang, Countdown), nicht gespeichert |
| `run(task, then)` | asynchrone Arbeit (KI, Stimme, Spotify); das Ergebnis kommt als Aktion zurück |
| `say(text, opts?)` | **neu:** Moderatorsatz über den Stimmdienst der Plattform, siehe 6 |
| `admins`, `room`, `log` | wie heute |

**Neu, aus RADAU übernommen:**

- **Aktionen werden geprüft, bevor das Spiel sie sieht.** `action` und `config.schema` sind
  zod-Schemas. Fehlerhafte Eingaben lehnt die Plattform mit `invalid_action` ab. Das Spiel prüft
  nur noch Regeln (ist das gerade erlaubt?) und wirft dafür `GameError(code)`.
- **Request-IDs:** Jede Aktion vom Client trägt eine `requestId`. Wiederholt ein Gerät nach einem
  Verbindungsabbruch dieselbe Aktion, bekommt es dieselbe Antwort, ohne dass sie zweimal
  wirkt. Das macht die Plattform, nicht das Spiel.
- **Raumversion:** Jede Zustandsänderung erhöht `version`. Admin-Aktionen in der Lobby (Spiel
  wechseln, starten, Spieler entfernen) schicken die Version mit, auf die sie sich beziehen.
  Veraltete Klicks lehnt die Plattform mit `stale` ab.
- **Modus auf Plattformebene:** `display` (ein gemeinsamer Bildschirm zeigt die Show) oder
  `phones` (alles auf den Handys, ein Gerät spielt Musik und Stimme). Heute hat jedes Spiel dafür
  ein eigenes `screenMode`. Künftig steht der Modus in `SetupContext.mode` und `GameUiProps.mode`.

Für einfache Spiele gibt es Bausteine in `@games/kit` (sein `game-kit`), die auf `defineGame`
aufsetzen, z. B. `privateRound` (alle antworten geheim bis zur Frist, dann Auswertung),
`votingRound` und `turnOrder`. Sie sind optional: Größere Spiele wie Spruchreif bleiben eigene
Zustandsmaschinen.

## 4 · Client

```ts
export default defineClientGame({
  manifest,
  messages: { de, en, es },
  Game,             // Handy eines Spielers
  Tv?,              // gemeinsamer Bildschirm (Standard: Game ohne Sitz)
  Settings?,        // Einstellungen in der Lobby, ganzer Bildschirm
  SettingsSummary?, // eine Zeile auf der Lobbykarte
  ownResult?,       // eigener Endbildschirm statt der Rangliste der Plattform
  theme?,           // CSS-Datei des Spiels, nur geladen, solange es läuft
});
```

`GameUiProps` bleibt wie heute (`view`, `send`, `me`, `players`, `t`, `serverTime`, `audio`,
`onCue`, `request`, `otherSeats`, `sendAs` …). Neu sind:

- `mode: 'display' | 'phones'`
- `device`: Fähigkeiten dieses Geräts, siehe 5
- `voice`: aktuelle Moderatorzeile `{ text, speaking }` für Untertitel und Figur

Gemeinsame Bausteine wie Avatar, Countdown, Konfetti und Moderatorfigur liegen in `@games/ui`.
Spiele dürfen eigenes Aussehen haben. Für Rahmen und Lobby gilt das Aussehen der Plattform.

## 5 · Native Fähigkeiten (Capacitor)

Das Manifest nennt, was ein Spiel braucht oder nutzen kann:

```ts
requires: ['haptics'],            // ohne geht es nicht
uses: ['camera', 'motion'],       // wenn vorhanden, sonst Ersatz im Spiel
```

Fähigkeiten: `haptics`, `camera`, `motion` (Neigung, Schütteln), `microphone`, `nfc`,
`bluetooth`, `background-audio`, `wake-lock`, `share`.

- Der Client meldet beim Beitreten, was sein Gerät kann (`platform: 'web' | 'ios' | 'android'`
  und die Liste der Fähigkeiten).
- Die Lobby zeigt jedes Spiel. Fehlt einem Gerät im Raum etwas aus `requires`, ist das Spiel
  gesperrt, mit dem Hinweis, wer die App braucht.
- Spiele greifen nie direkt auf Capacitor zu, sondern über `props.device`, z. B.
  `device.haptics?.impact('heavy')`. Im Browser ist der Eintrag `undefined` oder hat einen
  Web-Ersatz (Vibration API, getUserMedia).
- Die Plattform kapselt die Capacitor-Plugins in `@games/native`. Neue Fähigkeiten kommen dort
  hinzu, nicht im Spiel.

## 6 · Stimme und Audio

- `ctx.say(text, { at?: Phase[], fit?: boolean })` reiht einen Moderatorsatz ein. Die Plattform
  erzeugt die Stimme (eigener GPU-Server, Piper als Ersatz, später sein Voice Studio mit
  freigegebenen Clips), legt sie zwischen und schickt allen einen `say`-Cue mit `{ file, text, ms }`.
  Gespielt wird auf genau einem Gerät: dem Display oder dem Musikgerät im Handy-Modus. Alle
  anderen zeigen den Text.
- Heute steckt das in Spruchreif. Es wandert in die Plattform, damit jedes Spiel einen Moderator
  haben kann.
- Musik, Klänge und Lautstärken laufen wie heute über `GameAudio`.

## 7 · Speicherung und Versionen

- Zustand, Aktionen, Sichten und Konfiguration sind reines JSON.
- Die Plattform speichert Räume über eine `StateStore`-Schnittstelle: eine Datei als Standard (wie
  heute), Postgres optional (wie RADAU). Spiele merken davon nichts.
- Erhöht ein Deploy die `stateVersion`, ruft die Plattform beim Wiederherstellen
  `migrate(state, alteVersion)` auf. Fehlt `migrate` oder wirft es, wird der Raum in die Lobby
  zurückgesetzt, statt abzustürzen.
- Sitzungen: geheimes Token pro Sitz, auf dem Server nur als SHA-256-Hash. Öffentlich ist allein
  die Spieler-ID. Das machen schon beide Projekte so.

## 8 · Spiele pro Server

```
GAMES=spruchreif,hitster,werwolf   # leer = alle installierten
```

- Der Server lädt nur die genannten Spiele. `/api/catalog` liefert genau diese, mit Manifest.
- Der Client lädt den Code eines Spiels erst, wenn es gewählt wird (`lazy()`), daher macht ein
  installiertes, aber abgeschaltetes Spiel die App nicht größer.
- Spiele mit eigenen Schlüsseln (Spotify, Claude) melden fehlende Umgebungsvariablen beim Start
  im Log und schalten sich ab, statt im Spiel zu scheitern.

## 9 · Testen

- `@games/kit/test`: `createTestRoom(game, { players: 4 })` mit gesteuerter Uhr
  (`advance(ms)`), festem Seed, `act(player, action)`, `view(viewer)` und gesammelten Cues.
  Die heutigen Spieltests bauen sich so einen Kontext jeweils selbst; das wird ein gemeinsamer Helfer.
- Pflicht für jedes Spiel: ein Test, dass `viewFor` vor der Auflösung nichts Verborgenes
  verrät, und ein Durchlauf bis `result()`.
- Ein Smoke-Skript pro Spiel spielt über echte Verbindungen gegen einen laufenden Server
  (`scripts/smoke-<id>.mjs`).
- Die Playwright-Fälle aus RADAU decken Web und App ab.

## 10 · Stack nach dem Zusammenführen

| Bereich | Wahl | Herkunft |
|---|---|---|
| Repo | pnpm, turbo, oxlint, oxfmt, Node 24 | RADAU |
| Server | Node, socket.io (Hono möglich), zod an den Grenzen | games + RADAU |
| Client | React, Vite, Tailwind, ein Build für Web und App | games |
| App | Capacitor-Hülle um denselben Client, Deep Links, Serverwahl | RADAU |
| Speicherung | `StateStore`: Datei, optional Postgres | beide |
| Texte | eigene `t()` mit Namensraum je Spiel, DE/EN, ES vorbereitet | games |
| Tests | vitest, Smoke-Skripte, Playwright | beide |

## Offene Fragen

1. socket.io oder tRPC über WebSocket? Mein Vorschlag ist socket.io, Typen kommen aus
   `@games/shared`. Mit tRPC müsste die Wiederaufnahme der Verbindungen neu gebaut werden.
2. Look des Rahmens: Showbühne oder Papier (zwei Entwürfe in `docs/design`).
3. Dürfen Spiele eigene HTTP-Routen haben (heute: Spotify-Login, Stimmdateien) oder nur über
   Plattformdienste?
4. Werwolf braucht geheime Nachtphasen mit Rollen. Reicht `viewFor` pro Sitz, oder soll es
   „Kanäle“ geben (z. B. nur die Wölfe sehen einander)? Ich denke, `viewFor` reicht.
5. Name, Domain, Lizenz und wem das gemeinsame Repo gehört.
