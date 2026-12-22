import express from 'express';
import { createServer } from 'http';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Server, type Socket } from 'socket.io';
import type { Ack, ClientToServerEvents, GameHttpResponse, GameServerApi, PlayerId, ServerToClientEvents } from '@games/shared';
import { games, gameListings } from './games';
import { readHandoff, throttledWriter, writeHandoff } from './handoff';
import { RateLimiter, TokenBucket, clientIp } from './limits';
import { RoomManager, type Result } from './rooms';

const PORT = Number(process.env.PORT ?? 3000);
const HANDOFF_FILE = process.env.HANDOFF_FILE ?? '';
const EMPTY_ROOM_TTL_MS = Number(process.env.EMPTY_ROOM_TTL_MS ?? 30 * 60 * 1000);
const CLIENT_DIST = process.env.CLIENT_DIST ?? join(dirname(fileURLToPath(import.meta.url)), '../../client/dist');

interface SocketData {
  /** The device's secret session token (one per seat). Only its hash is kept in rooms. */
  token: string;
  ip: string;
  code: string | null;
  /** Player id this socket acts for, or 'tv' for an observer screen */
  seat: PlayerId | 'tv' | null;
  name: string;
}

type GameServerSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const log = (code: string, area: string, message: string) => console.log(`[${code}] ${area}: ${message}`);

const app = express();
const http = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(http, {
  cors: process.env.CLIENT_URL ? { origin: process.env.CLIENT_URL } : undefined,
  pingInterval: 10_000,
  pingTimeout: 8_000,
  // Our messages are small; this caps what one packet can make us parse
  maxHttpBufferSize: 64 * 1024,
});

// Limits against floods from the open internet; generous for a family behind one router
const MAX_SOCKETS_PER_IP = 80;
const socketsPerIp = new Map<string, number>();
const roomCreations = new RateLimiter(15, 10 * 60 * 1000);

const pendingChanges = new Set<string>();

const rooms = new RoomManager({
  games,
  emptyRoomTtlMs: EMPTY_ROOM_TTL_MS,
  outbox: {
    changed: code => {
      broadcastSoon(code);
      state.soon();
    },
    cue: (code, cue) => io.to(code).emit('game:cue', { ...cue, serverNow: Date.now() }),
    deleted: code => {
      state.soon();
      for (const socket of roomSockets(code)) {
        socket.emit('room:closed');
        detach(socket);
      }
    },
    log,
  },
});

function roomSockets(code: string): GameServerSocket[] {
  const ids = io.sockets.adapter.rooms.get(code);
  if (!ids) return [];
  return [...ids].map(id => io.sockets.sockets.get(id)).filter((s): s is GameServerSocket => !!s);
}

/** Send room info and each socket's own game view */
function broadcast(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  const sockets = roomSockets(code);
  const info = rooms.info(code, sockets.filter(s => s.data.seat === 'tv').length);
  if (!info) return;
  for (const socket of sockets) {
    const seat = socket.data.seat;
    if (seat !== 'tv' && !room.players.some(p => p.id === seat)) {
      // Kicked, or left from another tab
      socket.emit('room:kicked');
      detach(socket);
      continue;
    }
    socket.emit('room:state', info);
    if (seat) {
      const view = rooms.view(code, seat);
      if (view) socket.emit('game:view', { ...view, serverNow: Date.now() });
    }
  }
}

/** Recount who is connected after a socket came or went */
function refreshPresence(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  const sockets = roomSockets(code);
  for (const player of room.players) {
    rooms.presence(code, player.id, sockets.some(s => s.data.seat === player.id));
  }
  rooms.devicesChanged(code, sockets.length > 0);
  broadcastSoon(code); // observer count may have changed
}

/** Several changes in one tick are sent once */
function broadcastSoon(code: string): void {
  if (pendingChanges.has(code)) return;
  pendingChanges.add(code);
  queueMicrotask(() => {
    pendingChanges.delete(code);
    broadcast(code);
  });
}

function attach(socket: GameServerSocket, code: string, seat: PlayerId | 'tv', name: string): void {
  if (socket.data.code && socket.data.code !== code) detach(socket);
  socket.data.code = code;
  socket.data.seat = seat;
  socket.data.name = name;
  void socket.join(code);
  refreshPresence(code);
}

function detach(socket: GameServerSocket): void {
  const code = socket.data.code;
  socket.data.code = null;
  socket.data.seat = null;
  if (!code) return;
  void socket.leave(code);
  refreshPresence(code);
}

/** The room and player this socket acts for, or null (not in a room, or a TV) */
function seated(socket: GameServerSocket): { code: string; player: PlayerId } | null {
  const { code, seat } = socket.data;
  return code && seat && seat !== 'tv' ? { code, player: seat } : null;
}

const notInRoom = { ok: false as const, code: 'not_in_room' };
const reply = (ack: unknown, res: Result) => { if (typeof ack === 'function') (ack as Ack)(res); };

// The token is secret: random, from the device, never shown to anyone else
const TOKEN_RE = /^[A-Za-z0-9-]{16,64}$/;

io.use((socket, next) => {
  const token = (socket.handshake.auth as { sessionId?: unknown }).sessionId;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return next(new Error('invalid_session'));
  const ip = clientIp(socket.handshake.headers['x-forwarded-for'], socket.handshake.address);
  const count = socketsPerIp.get(ip) ?? 0;
  if (count >= MAX_SOCKETS_PER_IP) return next(new Error('too_many_connections'));
  socketsPerIp.set(ip, count + 1);
  socket.once('disconnect', () => {
    const left = (socketsPerIp.get(ip) ?? 1) - 1;
    if (left > 0) socketsPerIp.set(ip, left);
    else socketsPerIp.delete(ip);
  });
  socket.data = { token, ip, code: null, seat: null, name: '' };
  next();
});

io.on('connection', (socket: GameServerSocket) => {
  // Every event costs a token; a client that floods gets 'rate_limited' instead of work
  const bucket = new TokenBucket(40, 15);
  socket.use((packet, next) => {
    if (bucket.take()) return next();
    const ack = packet[packet.length - 1];
    if (typeof ack === 'function') (ack as Ack)({ ok: false, code: 'rate_limited' });
  });

  socket.on('room:create', (req, ack) => {
    if (!roomCreations.take(socket.data.ip)) return reply(ack, { ok: false, code: 'rate_limited' });
    const res = rooms.create(socket.data.token, req?.name, req?.avatar);
    if (res.ok) attach(socket, res.code, res.playerId, rooms.get(res.code)!.players[0].name);
    reply(ack, res);
  });

  socket.on('room:join', (req, ack) => {
    const res = rooms.join(socket.data.token, req?.code, req?.name, req?.avatar);
    if (res.ok) {
      const player = rooms.get(res.code)!.players.find(p => p.id === res.playerId)!;
      attach(socket, res.code, res.playerId, player.name);
    }
    reply(ack, res);
  });

  socket.on('room:observe', (req, ack) => {
    const room = typeof req?.code === 'string' ? rooms.get(req.code.trim()) : undefined;
    if (!room) return reply(ack, { ok: false, code: 'room_not_found' });
    attach(socket, room.code, 'tv', 'TV');
    log(room.code, 'tv', 'screen connected');
    reply(ack, { ok: true });
  });

  socket.on('room:leave', () => {
    const s = seated(socket);
    if (s) rooms.leave(s.code, s.player);
    else detach(socket);
  });

  socket.on('room:kick', req => {
    const s = seated(socket);
    if (s && typeof req?.playerId === 'string') rooms.kick(s.code, s.player, req.playerId);
  });

  socket.on('team:create', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.createTeam(s.code, s.player, req?.name) : notInRoom);
  });

  socket.on('team:join', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.joinTeam(s.code, s.player, req?.teamId) : notInRoom);
  });

  socket.on('team:leave', ack => {
    const s = seated(socket);
    reply(ack, s ? rooms.leaveTeam(s.code, s.player) : notInRoom);
  });

  socket.on('room:admin', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.setAdmin(s.code, s.player, String(req?.playerId ?? ''), req?.admin === true) : notInRoom);
  });

  socket.on('room:avatar', (req, ack) => {
    const s = seated(socket);
    if (!s) return reply(ack, notInRoom);
    const selfie = (req as { selfie?: unknown } | undefined)?.selfie;
    reply(ack, selfie === undefined
      ? rooms.setAvatar(s.code, s.player, (req as { avatar?: unknown } | undefined)?.avatar)
      : rooms.setSelfie(s.code, s.player, selfie));
  });

  socket.on('room:tv-music', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.setTvMusic(s.code, s.player, req?.volume) : notInRoom);
  });

  socket.on('game:settings-request', async (req, ack) => {
    // Players, and TV screens (e.g. Hitster's in-browser Spotify player asks for a token)
    const { code, seat } = socket.data;
    reply(ack, code && seat ? await rooms.settingsRequest(code, seat, req?.request) : notInRoom);
  });

  socket.on('game:select', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.selectGame(s.code, s.player, String(req?.gameId ?? '')) : notInRoom);
  });

  socket.on('game:config', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.setConfig(s.code, s.player, req?.config) : notInRoom);
  });

  socket.on('game:start', async ack => {
    const s = seated(socket);
    reply(ack, s ? await rooms.start(s.code, s.player) : notInRoom);
  });

  socket.on('game:end', () => {
    const s = seated(socket);
    if (s) rooms.endGame(s.code, s.player);
  });

  socket.on('game:action', (req, ack) => {
    const s = seated(socket);
    reply(ack, s ? rooms.action(s.code, s.player, req?.action) : notInRoom);
  });

  // Diagnostics from the browser: at most 60 lines a minute per socket
  let debugLogTimes: number[] = [];
  socket.on('debug:log', req => {
    if (!socket.data.code || typeof req?.message !== 'string') return;
    const t = Date.now();
    debugLogTimes = debugLogTimes.filter(at => t - at < 60_000);
    if (debugLogTimes.length >= 60) return;
    debugLogTimes.push(t);
    // One line each: no forged log lines from a browser
    const area = String(req.area ?? '').replace(/[^\w-]/g, '').slice(0, 20) || 'client';
    log(socket.data.code, `client ${socket.data.name} ${area}`, req.message.replace(/[\r\n]+/g, ' ').slice(0, 400));
  });

  socket.on('disconnect', () => {
    const code = socket.data.code;
    socket.data.code = null;
    if (code) refreshPresence(code);
  });
});

// ── HTTP ──────────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.all().length });
});

app.get('/api/rooms', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(rooms.summaries());
});

app.get('/api/selfies/:id', (req, res) => {
  const jpeg = rooms.selfie(req.params.id);
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' });
  if (!jpeg) return void res.status(404).set('Cache-Control', 'no-store').end();
  res.set('Cache-Control', 'private, max-age=86400, immutable').type('image/jpeg').send(jpeg);
});

// Games' own HTTP routes (e.g. an OAuth callback) under /api/games/<id>/...
for (const plugin of games.values()) {
  const router = express.Router();
  router.use(express.json({ limit: '100kb' }));
  const api: GameServerApi = {
    route: (method, path, handler) => {
      router[method](path, (req, res) => {
        const wrapped: GameHttpResponse = {
          status: code => { res.status(code); return wrapped; },
          json: data => { res.json(data); },
          html: markup => { res.type('html').send(markup); },
          redirect: url => { res.redirect(url); },
          send: (body, type, maxAge = 0) => {
            if (maxAge > 0) res.set('Cache-Control', `public, max-age=${maxAge}, immutable`);
            res.type(type).send(Buffer.from(body.buffer, body.byteOffset, body.byteLength));
          },
        };
        Promise.resolve(handler({
          params: req.params,
          query: req.query as Record<string, string | undefined>,
          body: req.body,
          origin: `${(req.get('x-forwarded-proto') ?? req.protocol).split(',')[0].trim()}://${req.get('host')}`,
        }, wrapped))
          .catch(err => {
            console.error(`[${plugin.id}] route ${method.toUpperCase()} ${path} failed`, err);
            if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
          });
      });
    },
    dispatch: (code, action) => rooms.systemDispatch(code, plugin.id, action),
    updateConfig: (code, update) => rooms.updateConfig(code, plugin.id, update),
    room: code => {
      const room = rooms.get(code);
      return room?.gameId === plugin.id ? rooms.info(room.code, roomSockets(room.code).filter(s => s.data.seat === 'tv').length) : null;
    },
    log,
  };
  plugin.server?.init?.(api);
  app.use(`/api/games/${plugin.id}`, router);
}

app.get('/api/games', (_req, res) => {
  res.json(gameListings);
});

// Unknown API paths are errors, not the client app
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

if (existsSync(CLIENT_DIST)) {
  // The face detection's program is 9.5 MB; the build puts compressed copies next to it (vite.config.ts)
  app.get('/mediapipe/:file([\\w.]+\\.wasm)', (req, res, next) => {
    const encoding = req.acceptsEncodings('br', 'gzip');
    const file = join(CLIENT_DIST, 'mediapipe', `${req.params.file}.${encoding === 'br' ? 'br' : 'gz'}`);
    if (!encoding || !existsSync(file)) return next();
    res.set({ 'Content-Encoding': encoding, Vary: 'Accept-Encoding', 'Cache-Control': 'public, max-age=604800' });
    res.type('application/wasm').sendFile(file);
  });
  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(CLIENT_DIST, 'index.html'));
  });
}

// ── Start / stop ──────────────────────────────────────────────────────────────

function saveState(): void {
  if (!HANDOFF_FILE) return;
  const runtime: Record<string, unknown> = {};
  for (const plugin of games.values()) {
    try {
      const data = plugin.server?.saveRuntime?.();
      if (data !== undefined) runtime[plugin.id] = data;
    } catch (err) {
      console.error(`[state] ${plugin.id} runtime`, err);
    }
  }
  writeHandoff(HANDOFF_FILE, rooms.snapshot(), runtime);
}

let lastSaveError = 0;
const state = throttledWriter(saveState, 1000, err => {
  // A full disk would log on every change otherwise
  if (Date.now() - lastSaveError > 60_000) console.error('[state] could not save', err);
  lastSaveError = Date.now();
});

if (HANDOFF_FILE) {
  const restored = readHandoff(HANDOFF_FILE);
  if (restored) {
    for (const plugin of games.values()) {
      if (restored.runtime[plugin.id] === undefined || !plugin.server?.restoreRuntime) continue;
      try { plugin.server.restoreRuntime(restored.runtime[plugin.id]); } catch (err) { console.error(`[state] ${plugin.id} runtime`, err); }
    }
    rooms.restore(restored.rooms);
    console.log(`[state] resumed ${rooms.all().length} of ${restored.rooms.length} room(s)`);
  }
  // Games keep some data outside rooms (e.g. Spotify logins): save that now and then too
  setInterval(() => state.soon(), 60_000).unref();
}

http.listen(PORT, () => {
  console.log(`games server on :${PORT} with ${[...games.keys()].join(', ')}`);
});

let stopping = false;
function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  rooms.stopAll();
  if (HANDOFF_FILE) {
    state.flush();
    console.log(`[state] ${signal}: saved ${rooms.all().length} room(s)`);
  }
  io.close();
  http.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
