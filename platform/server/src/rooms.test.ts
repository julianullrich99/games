import { describe, expect, it } from 'vitest';
import { GameError, defineGame, type AnyGamePlugin } from '@games/shared';
import { RoomManager, type Clock, type Outbox } from './rooms';

/** Fake clock: timers fire only when advance() passes them */
function fakeClock() {
  let now = 1_000_000;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: Clock = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: id => { timers.delete(id as number); },
  };
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = until;
  };
  return { clock, advance };
}

/** Counter game: players add to a total; a timer adds 100; secret per-player notes */
type S = { total: number; notes: Record<string, string>; done: boolean; offline: string[] };
type A = { type: 'add'; n: number } | { type: 'tick' } | { type: 'note'; text: string } | { type: 'finish' };
const counter = defineGame<S, A, { start: number }, unknown>({
  id: 'counter',
  meta: { minPlayers: 1, maxPlayers: 4, tv: false },
  defaultConfig: { start: 0 },
  validateConfig: raw => {
    const start = (raw as { start?: unknown })?.start;
    return typeof start === 'number' ? { config: { start } } : { error: 'bad_config' };
  },
  setup: (_players, config) => ({ total: config.start, notes: {}, done: false, offline: [] }),
  start: (state, ctx) => { ctx.schedule('tick', 1000, { type: 'tick' }); return state; },
  onAction(state, by, action) {
    if (action.type === 'add') { if (action.n < 0) throw new GameError('counter.negative'); state.total += action.n; }
    if (action.type === 'tick') state.total += 100;
    if (action.type === 'note' && by !== 'system') state.notes[by] = action.text;
    if (action.type === 'finish') state.done = true;
    return state;
  },
  onPlayerChange(state, player, change) {
    state.offline = state.offline.filter(p => p !== player);
    if (change === 'offline') state.offline.push(player);
    return state;
  },
  settingsRequest: async (config, request, ctx) => {
    const q = (request as { q: string }).q;
    if (!q) throw new GameError('counter.empty');
    return { echo: q, admin: ctx.admin, start: config.start };
  },
  viewFor: (state, viewer) => ({ total: state.total, myNote: typeof viewer === 'string' ? state.notes[viewer] ?? null : null }),
  result: state => (state.done ? { ranking: [] } : null),
});

function setup() {
  const { clock, advance } = fakeClock();
  const logs: string[] = [];
  const deleted: string[] = [];
  const outbox: Outbox = { changed: () => {}, cue: () => {}, deleted: c => deleted.push(c), log: (c, a, m) => logs.push(`${c} ${a}: ${m}`) };
  const rooms = new RoomManager({ games: new Map<string, AnyGamePlugin>([['counter', counter]]), outbox, clock, emptyRoomTtlMs: 60_000 });
  return { rooms, advance, deleted, logs };
}

const ok = <T,>(res: T & { ok: boolean }) => { expect(res).toMatchObject({ ok: true }); return res as T & { ok: true }; };

/** Anna opens a room and picks the counter game */
function lobby(rooms: RoomManager) {
  const res = ok(rooms.create('aaaaaaaa', 'Anna'));
  ok(rooms.selectGame(res.code, 'aaaaaaaa', 'counter'));
  return res;
}

describe('RoomManager', () => {
  it('opens a room without a game; the owner picks one before starting', async () => {
    const { rooms } = setup();
    const { code } = ok(rooms.create('aaaaaaaa', 'Anna'));
    expect(rooms.info(code, 0)).toMatchObject({ gameId: null, status: 'lobby' });
    expect(await rooms.start(code, 'aaaaaaaa')).toMatchObject({ ok: false, code: 'no_game_selected' });
    expect(rooms.setConfig(code, 'aaaaaaaa', { start: 1 })).toMatchObject({ ok: false, code: 'no_game_selected' });
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(rooms.selectGame(code, 'bbbbbbbb', 'counter')).toMatchObject({ ok: false, code: 'not_admin' });
    expect(rooms.selectGame(code, 'aaaaaaaa', 'nope')).toMatchObject({ ok: false, code: 'unknown_game' });
    ok(rooms.selectGame(code, 'aaaaaaaa', 'counter'));
    expect(rooms.get(code)!.config).toEqual({ start: 0 });
    ok(await rooms.start(code, 'aaaaaaaa'));
  });

  it('creates and joins; namesake takes over an offline seat', () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(rooms.join('cccccccc', code, 'ben')).toMatchObject({ ok: false, code: 'name_taken' });
    rooms.presence(code, 'bbbbbbbb', false);
    expect(rooms.join('cccccccc', code, 'Ben')).toMatchObject({ ok: true, sessionId: 'bbbbbbbb' });
    expect(rooms.get(code)!.players).toHaveLength(2);
  });

  it('runs a game: actions, errors roll back, timers fire, hidden views', async () => {
    const { rooms, advance } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(rooms.action(code, 'aaaaaaaa', { type: 'add', n: 1 })).toMatchObject({ ok: false, code: 'no_game_running' });
    expect(await rooms.start(code, 'bbbbbbbb')).toMatchObject({ ok: false, code: 'not_admin' });
    ok(await rooms.start(code, 'aaaaaaaa'));
    ok(rooms.action(code, 'aaaaaaaa', { type: 'add', n: 5 }));
    expect(rooms.action(code, 'aaaaaaaa', { type: 'add', n: -1 })).toMatchObject({ ok: false, code: 'counter.negative' });
    ok(rooms.action(code, 'bbbbbbbb', { type: 'note', text: 'secret' }));
    expect(rooms.view(code, 'aaaaaaaa')!.view).toEqual({ total: 5, myNote: null });
    expect(rooms.view(code, 'bbbbbbbb')!.view).toEqual({ total: 5, myNote: 'secret' });
    advance(1000);
    expect(rooms.view(code, 'tv')!.view).toEqual({ total: 105, myNote: null });
  });

  it('late joiners spectate until the next game', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    ok(await rooms.start(code, 'aaaaaaaa'));
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(rooms.action(code, 'bbbbbbbb', { type: 'add', n: 1 })).toMatchObject({ ok: false, code: 'spectator_only' });
    ok(rooms.action(code, 'aaaaaaaa', { type: 'finish' }));
    expect(rooms.get(code)!.status).toBe('ended');
    ok(rooms.endGame(code, 'aaaaaaaa'));
    ok(await rooms.start(code, 'aaaaaaaa'));
    ok(rooms.action(code, 'bbbbbbbb', { type: 'add', n: 1 }));
  });

  it('tells the game about presence and hands admin on when the last admin leaves', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    ok(await rooms.start(code, 'aaaaaaaa'));
    rooms.presence(code, 'bbbbbbbb', false);
    expect((rooms.get(code)!.game!.state as S).offline).toEqual(['bbbbbbbb']);
    rooms.leave(code, 'aaaaaaaa');
    expect(rooms.get(code)!.admins).toEqual(['bbbbbbbb']);
  });

  it('deletes a room after the TTL once nobody is connected', () => {
    const { rooms, advance, deleted } = setup();
    const { code } = lobby(rooms);
    rooms.presence(code, 'aaaaaaaa', false);
    rooms.devicesChanged(code, false);
    advance(30_000);
    ok(rooms.join('aaaaaaaa', code, 'Anna')); // back in time
    rooms.devicesChanged(code, true);
    advance(60_000);
    expect(deleted).toEqual([]);
    rooms.presence(code, 'aaaaaaaa', false);
    rooms.devicesChanged(code, false);
    advance(60_000);
    expect(deleted).toEqual([code]);
  });

  it('survives a restart: snapshot + restore keeps state and pending timers', async () => {
    const a = setup();
    const { code } = lobby(a.rooms);
    ok(await a.rooms.start(code, 'aaaaaaaa'));
    ok(a.rooms.action(code, 'aaaaaaaa', { type: 'add', n: 7 }));
    const snapshot = JSON.parse(JSON.stringify(a.rooms.snapshot()));
    a.rooms.stopAll();

    const b = setup();
    b.rooms.restore(snapshot);
    expect(b.rooms.get(code)!.players[0].online).toBe(false);
    ok(b.rooms.join('aaaaaaaa', code, 'Anna'));
    b.advance(1000);
    expect(b.rooms.view(code, 'aaaaaaaa')!.view).toMatchObject({ total: 107 });
  });

  it('admins name other admins; the last one cannot step down', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    ok(rooms.join('cccccccc', code, 'Cem'));
    expect(rooms.setAdmin(code, 'bbbbbbbb', 'cccccccc', true)).toMatchObject({ ok: false, code: 'not_admin' });
    ok(rooms.setAdmin(code, 'aaaaaaaa', 'bbbbbbbb', true));
    ok(await rooms.start(code, 'bbbbbbbb'));
    ok(rooms.endGame(code, 'bbbbbbbb'));
    ok(rooms.setAdmin(code, 'bbbbbbbb', 'aaaaaaaa', false));
    expect(rooms.setAdmin(code, 'bbbbbbbb', 'bbbbbbbb', false)).toMatchObject({ ok: false, code: 'last_admin' });
    expect(rooms.kick(code, 'aaaaaaaa', 'cccccccc')).toMatchObject({ ok: false, code: 'not_admin' });
    expect(rooms.info(code, 0)!.admins).toEqual(['bbbbbbbb']);
  });

  it('passes settings requests to the game', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(await rooms.settingsRequest(code, 'bbbbbbbb', { q: 'x' })).toEqual({ ok: true, data: { echo: 'x', admin: false, start: 0 } });
    expect(await rooms.settingsRequest(code, 'aaaaaaaa', { q: '' })).toMatchObject({ ok: false, code: 'counter.empty' });
  });

  it('cleans config through the game', () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    expect(rooms.setConfig(code, 'aaaaaaaa', { start: 'x' })).toMatchObject({ ok: false, code: 'bad_config' });
    ok(rooms.setConfig(code, 'aaaaaaaa', { start: 3 }));
    expect(rooms.get(code)!.config).toEqual({ start: 3 });
  });
});
