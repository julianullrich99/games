import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  CueMessage,
  ErrorMessage,
  GameViewMessage,
  RoomInfo,
  ServerToClientEvents,
} from '@games/shared';

/*
 * Everything this device knows about its room, as one store for React (useSyncExternalStore).
 *
 * Each player on this device (the main one plus shared-phone players) has its own socket, so
 * the server needs no special case for hot-seat play. The room state comes from the main seat;
 * each seat gets its own game view. A TV has a single socket that observes.
 */

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type Res<T = object> = ({ ok: true } & T) | ({ ok: false } & ErrorMessage);

export interface Seat {
  id: string;
  name: string;
  view: GameViewMessage | null;
}

export interface RoomSnapshot {
  mode: 'none' | 'player' | 'tv';
  room: RoomInfo | null;
  seats: Seat[];
  /** TV mode: the observer view */
  tvView: GameViewMessage | null;
  connected: boolean;
  /** Why we were thrown out (message key), shown on the entry page */
  exitReason: 'kicked' | 'room_closed' | 'room_not_found' | null;
}

interface SavedRoom {
  code: string;
  seats: Array<{ id: string; name: string }>;
}

const LAST_ROOM_KEY = 'games_last_room';
const NAME_KEY = 'games_name';

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Plain http on a LAN IP has no randomUUID
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('-');
}

function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage blocked */ }
}

export const savedName = (): string => load<string>(NAME_KEY) ?? '';
export const saveName = (name: string) => save(NAME_KEY, name);
const AVATAR_KEY = 'games_avatar';
export const savedAvatar = (): string | null => load<string>(AVATAR_KEY);
export const saveAvatar = (avatar: string) => save(AVATAR_KEY, avatar);
export const lastRoom = (): SavedRoom | null => {
  const r = load<SavedRoom>(LAST_ROOM_KEY);
  return r && typeof r.code === 'string' && Array.isArray(r.seats) && r.seats.length > 0 ? r : null;
};

interface SeatConn {
  id: string;
  name: string;
  socket: GameSocket;
  /** Joined at least once: rejoin on every reconnect */
  joined: boolean;
}

class RoomClient {
  private conns: SeatConn[] = [];
  private tvSocket: GameSocket | null = null;
  private views = new Map<string, GameViewMessage>();
  private snapshot: RoomSnapshot = { mode: 'none', room: null, seats: [], tvView: null, connected: true, exitReason: null };
  private listeners = new Set<() => void>();
  private cueListeners = new Set<(cue: CueMessage, delayMs: number) => void>();
  private clockOffset = 0;
  /** Room this device's players are in (set once the main seat joined) */
  private code: string | null = null;

  // ── Store ────────────────────────────────────────────────────────────────

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  private update(patch: Partial<RoomSnapshot>): void {
    const seats = this.conns.map(c => ({ id: c.id, name: c.name, view: this.views.get(c.id) ?? null }));
    const main = this.conns[0]?.socket ?? this.tvSocket;
    this.snapshot = { ...this.snapshot, seats, tvView: this.views.get('tv') ?? null, connected: main ? main.connected : true, ...patch };
    for (const fn of this.listeners) fn();
  }

  serverTime = () => Date.now() + this.clockOffset;

  onCue = (handler: (cue: CueMessage, delayMs: number) => void) => {
    this.cueListeners.add(handler);
    return () => { this.cueListeners.delete(handler); };
  };

  // ── Player mode ──────────────────────────────────────────────────────────

  async create(name: string): Promise<Res> {
    this.reset();
    const conn = this.connect(newId(), name);
    const res = await emitAck<{ code: string; sessionId: string }>(conn.socket, 'room:create', { name, avatar: savedAvatar() ?? undefined });
    if (!res.ok) {
      this.reset();
      return res;
    }
    conn.joined = true;
    this.code = res.code;
    this.persist(res.code);
    this.update({ mode: 'player', exitReason: null });
    return res;
  }

  async join(code: string, name: string): Promise<Res> {
    const saved = lastRoom();
    const sameRoom = saved?.code === code.toUpperCase();
    this.reset();
    // Same room as last time: keep our seat ids so we land in our seats again
    const seats = sameRoom ? saved!.seats : [{ id: newId(), name }];
    if (sameRoom) seats[0] = { ...seats[0], name };
    const main = this.connect(seats[0].id, seats[0].name);
    const res = await this.joinSeat(main, code);
    if (!res.ok) {
      this.reset();
      return res;
    }
    this.code = res.code;
    this.update({ mode: 'player', exitReason: null });
    // Back into the seats of everyone else on this device. Their join is answered before the
    // room state arrives, so this must not depend on snapshot.room.
    const others = await Promise.all(seats.slice(1).map(s => this.addLocal(s.name, s.id, false)));
    others.forEach((r, i) => { if (!r.ok) this.log('room', `could not restore ${seats[i + 1].name}: ${r.code}`); });
    this.persist(res.code);
    return res;
  }

  /** Another person playing on this device */
  async addLocal(name: string, id = newId(), persist = true): Promise<Res> {
    const code = this.code;
    if (!code) return { ok: false, code: 'not_in_room' };
    const conn = this.connect(id, name);
    const res = await this.joinSeat(conn, code);
    if (!res.ok) {
      this.drop(conn);
      this.update({});
      return res;
    }
    if (persist) this.persist(code);
    this.update({});
    return res;
  }

  /** Remove a local player from the room (not the main one: that is leave()) */
  removeLocal(id: string): void {
    const conn = this.conns.find(c => c.id === id);
    if (!conn || conn === this.conns[0]) return;
    conn.socket.emit('room:leave');
    this.drop(conn);
    this.persist(this.code ?? '');
    this.update({});
  }

  leave(): void {
    for (const c of [...this.conns].reverse()) c.socket.emit('room:leave');
    save(LAST_ROOM_KEY, null);
    this.reset();
    this.update({ mode: 'none', room: null, exitReason: null });
  }

  /** Change a local seat's avatar (the main seat's choice is remembered on this device) */
  async setAvatar(seatId: string, avatar: string): Promise<Res> {
    const conn = this.conns.find(c => c.id === seatId);
    if (!conn) return { ok: false, code: 'not_in_room' };
    if (conn === this.conns[0]) saveAvatar(avatar);
    return emitAck(conn.socket, 'room:avatar', { avatar });
  }

  setTvMusic = (volume: number) => this.main ? emitAck(this.main, 'room:tv-music', { volume }) : notInRoom();

  /** Acting as a specific local seat */
  async action(seatId: string, action: unknown): Promise<Res> {
    const conn = this.conns.find(c => c.id === seatId);
    if (!conn) return { ok: false, code: 'not_in_room' };
    return emitAck(conn.socket, 'game:action', { action });
  }

  private get main(): GameSocket | null {
    return this.conns[0]?.socket ?? null;
  }

  selectGame = (gameId: string) => this.main ? emitAck(this.main, 'game:select', { gameId }) : notInRoom();
  setConfig = (config: unknown) => this.main ? emitAck(this.main, 'game:config', { config }) : notInRoom();
  start = () => this.main ? emitAck0(this.main, 'game:start') : notInRoom();
  endGame = () => this.main?.emit('game:end');
  kick = (playerId: string) => this.main?.emit('room:kick', { playerId });
  teamCreate = (seatId: string, name: string) => this.withSeat(seatId, s => emitAck(s, 'team:create', { name }));
  teamJoin = (seatId: string, teamId: string) => this.withSeat(seatId, s => emitAck(s, 'team:join', { teamId }));
  teamLeave = (seatId: string) => this.withSeat(seatId, s => emitAck0(s, 'team:leave'));

  private withSeat(seatId: string, fn: (socket: GameSocket) => Promise<Res>): Promise<Res> {
    const conn = this.conns.find(c => c.id === seatId);
    return conn ? fn(conn.socket) : notInRoom();
  }

  // ── Diagnostics to the server log ────────────────────────────────────────
  // Playback problems happen on the phones and the TV; sending them to the server puts them
  // next to the server's own log. Kept (up to 20) until we are back in the room.

  private pendingLogs: Array<{ area: string; message: string }> = [];
  private lostAt: { time: number; reason: string } | null = null;

  log = (area: string, message: string): void => {
    const entry = { area: area.slice(0, 20), message: message.slice(0, 400) };
    const socket = this.main ?? this.tvSocket;
    if (socket?.connected && this.snapshot.room) socket.emit('debug:log', entry);
    else if (this.pendingLogs.length < 20) this.pendingLogs.push(entry);
  };

  private flushLogs(socket: GameSocket): void {
    if (this.lostAt) {
      const { time, reason } = this.lostAt;
      this.lostAt = null;
      this.log('socket', `back after ${Math.round((Date.now() - time) / 1000)}s offline (${reason})`);
    }
    while (this.pendingLogs.length > 0 && socket.connected) socket.emit('debug:log', this.pendingLogs.shift()!);
  }

  setAdmin = (playerId: string, admin: boolean) => this.main ? emitAck(this.main, 'room:admin', { playerId, admin }) : notInRoom();
  settingsRequest = (request: unknown) =>
    (this.main ?? this.tvSocket) ? emitAck<{ data: unknown }>((this.main ?? this.tvSocket)!, 'game:settings-request', { request }) : notInRoom() as Promise<Res<{ data: unknown }>>;

  // ── TV mode ──────────────────────────────────────────────────────────────

  async observe(code: string): Promise<Res> {
    this.reset();
    const socket: GameSocket = io({ auth: { sessionId: newId() }, autoConnect: false, transports: ['websocket', 'polling'] });
    this.tvSocket = socket;
    this.listen(socket, null);
    const observe = () => emitAck(socket, 'room:observe', { code });
    socket.on('connect', () => {
      void observe().then(res => {
        if (!res.ok) this.exit('room_not_found');
      });
      this.update({});
    });
    socket.connect();
    this.update({ mode: 'tv', exitReason: null });
    return { ok: true };
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private connect(id: string, name: string): SeatConn {
    const socket: GameSocket = io({ auth: { sessionId: id }, autoConnect: false, transports: ['websocket', 'polling'] });
    const conn: SeatConn = { id, name, socket, joined: false };
    this.conns.push(conn);
    this.listen(socket, conn);
    socket.on('connect', () => {
      if (conn.joined && this.code) void this.joinSeat(conn, this.code);
      this.update({});
    });
    socket.connect();
    return conn;
  }

  private async joinSeat(conn: SeatConn, code: string): Promise<Res<{ code: string; sessionId: string }>> {
    const res = await emitAck<{ code: string; sessionId: string }>(conn.socket, 'room:join', { code, name: conn.name, avatar: conn === this.conns[0] ? savedAvatar() ?? undefined : undefined });
    if (res.ok) {
      conn.joined = true;
      if (res.sessionId !== conn.id) {
        // Took over the seat of an offline namesake: that is our identity now
        conn.id = res.sessionId;
        conn.socket.auth = { sessionId: res.sessionId };
      }
    } else if (conn === this.conns[0] && res.code === 'room_not_found' && conn.joined) {
      this.exit('room_not_found');
    }
    return res;
  }

  private listen(socket: GameSocket, conn: SeatConn | null): void {
    const isMain = () => conn === null || conn === this.conns[0];
    socket.on('disconnect', reason => {
      if (isMain()) this.lostAt = { time: Date.now(), reason };
      this.update({});
    });
    socket.on('room:state', room => {
      if (!isMain()) return;
      if (room.status === 'lobby') this.views.clear();
      this.update({ room });
      this.flushLogs(socket);
    });
    socket.on('game:view', msg => {
      this.clockOffset = msg.serverNow - Date.now();
      this.views.set(conn?.id ?? 'tv', msg);
      this.update({});
    });
    socket.on('game:cue', cue => {
      if (!isMain()) return;
      const delay = Math.max(0, cue.playAt - cue.serverNow);
      for (const fn of this.cueListeners) fn(cue, delay);
    });
    socket.on('room:kicked', () => {
      if (!conn || isMain()) {
        this.exit('kicked');
      } else {
        this.drop(conn);
        this.persist(this.code ?? '');
        this.update({});
      }
    });
    socket.on('room:closed', () => this.exit('room_closed'));
  }

  private exit(reason: RoomSnapshot['exitReason']): void {
    if (this.snapshot.mode === 'player') save(LAST_ROOM_KEY, null);
    this.reset();
    this.update({ mode: 'none', room: null, exitReason: reason });
  }

  private drop(conn: SeatConn): void {
    conn.socket.removeAllListeners();
    conn.socket.disconnect();
    this.conns = this.conns.filter(c => c !== conn);
    this.views.delete(conn.id);
  }

  private reset(): void {
    this.code = null;
    for (const c of [...this.conns]) this.drop(c);
    this.tvSocket?.removeAllListeners();
    this.tvSocket?.disconnect();
    this.tvSocket = null;
    this.views.clear();
  }

  private persist(code: string): void {
    if (!code || this.conns.length === 0) return;
    save(LAST_ROOM_KEY, { code, seats: this.conns.map(c => ({ id: c.id, name: c.name })) } satisfies SavedRoom);
    saveName(this.conns[0].name);
  }
}

function notInRoom(): Promise<Res> {
  return Promise.resolve({ ok: false, code: 'not_in_room' });
}

const ACK_TIMEOUT_MS = 10_000;

/** Emit with an ack; waits for the connection, gives up after a timeout */
function emitAck<T = object>(socket: GameSocket, event: keyof ClientToServerEvents, payload: unknown): Promise<Res<T>> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, code: 'internal_error' } as Res<T>), ACK_TIMEOUT_MS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (socket.emit as any)(event, payload, (res: Res<T>) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function emitAck0(socket: GameSocket, event: 'game:start' | 'team:leave'): Promise<Res> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, code: 'internal_error' }), ACK_TIMEOUT_MS);
    socket.emit(event, res => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

export const roomClient = new RoomClient();
