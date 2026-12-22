import { describe, expect, it } from 'vitest';
import { GameError, defineGame, type AnyGamePlugin } from '@games/shared';
import { tokenKey, RoomManager, type Clock, type Outbox } from './rooms';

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
  const rooms = new RoomManager({ games: new Map<string, AnyGamePlugin>([['counter', counter]]), outbox, clock, emptyRoomTtlMs: 60_000, newPlayerId: token => token });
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

  it('tells everyone while a game is starting', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    expect(rooms.info(code, 0)!.starting).toBe(false);
    const started = rooms.start(code, 'aaaaaaaa');
    expect(rooms.info(code, 0)!.starting).toBe(true);
    ok(await started);
    expect(rooms.info(code, 0)).toMatchObject({ starting: false, status: 'playing' });
  });

  it('creates and joins; a namesake takes over a seat only after a minute offline', () => {
    const { rooms, advance } = setup();
    const { code } = lobby(rooms);
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    expect(rooms.join('cccccccc', code, 'ben')).toMatchObject({ ok: false, code: 'name_taken' });
    rooms.presence(code, 'bbbbbbbb', false);
    expect(rooms.join('cccccccc', code, 'Ben')).toMatchObject({ ok: false, code: 'name_just_left', params: { name: 'Ben', seconds: 60 } });
    advance(45_000);
    expect(rooms.join('cccccccc', code, 'Ben')).toMatchObject({ ok: false, code: 'name_just_left', params: { seconds: 15 } });
    advance(15_000);
    expect(rooms.join('cccccccc', code, 'Ben')).toMatchObject({ ok: true, playerId: 'bbbbbbbb' });
    expect(rooms.get(code)!.players).toHaveLength(2);
    // The seat now belongs to the new device: the old one is a stranger named Ben
    rooms.presence(code, 'bbbbbbbb', true);
    expect(rooms.join('bbbbbbbb', code, 'Ben')).toMatchObject({ ok: false, code: 'name_taken' });
    rooms.presence(code, 'bbbbbbbb', false);
    advance(60_000);
    expect(rooms.join('bbbbbbbb', code, 'Ben')).toMatchObject({ ok: true, playerId: 'bbbbbbbb' });
  });

  it('keeps the session token secret: public ids are random, room info has no token or hash', () => {
    const { clock } = fakeClock();
    const outbox: Outbox = { changed: () => {}, cue: () => {}, deleted: () => {}, log: () => {} };
    const rooms = new RoomManager({ games: new Map<string, AnyGamePlugin>([['counter', counter]]), outbox, clock });
    const anna = ok(rooms.create('anna-secret-token', 'Anna'));
    const ben = ok(rooms.join('ben-secret-token', anna.code, 'Ben'));
    expect(anna.playerId).not.toBe('anna-secret-token');
    expect(ben.playerId).not.toBe(anna.playerId);
    const info = JSON.stringify(rooms.info(anna.code, 0));
    expect(info).not.toContain('secret');
    expect(info).not.toContain(tokenKey('ben-secret-token'));
    expect(info).not.toContain('offlineSince');
    // Knowing Ben's public id opens nothing: joining with it as a token is a new player
    expect(rooms.join(ben.playerId, anna.code, 'Mallory')).toMatchObject({ ok: true });
    expect(rooms.get(anna.code)!.players.find(p => p.name === 'Mallory')!.id).not.toBe(ben.playerId);
    // Same token again: back in the same seat
    expect(rooms.join('ben-secret-token', anna.code, 'Ben')).toMatchObject({ ok: true, playerId: ben.playerId });
    // The state file keeps only hashes
    expect(JSON.stringify(rooms.snapshot())).not.toContain('ben-secret-token');
  });

  it('restores rooms saved before tokens were split, and drops rooms that were empty too long', () => {
    const a = setup();
    const { code } = lobby(a.rooms);
    ok(a.rooms.join('bbbbbbbb', code, 'Ben'));
    const old = JSON.parse(JSON.stringify(a.rooms.snapshot()));
    for (const p of old[0].players) { delete p.key; delete p.offlineSince; }
    const gone = { ...structuredClone(old[0]), code: 'GONE', emptySince: -120_000 };
    const b = setup();
    b.rooms.restore([...old, gone]);
    expect(b.rooms.get('GONE')).toBeUndefined();
    // Old devices still have their id as token and get their seats back
    expect(b.rooms.join('bbbbbbbb', code, 'Ben')).toMatchObject({ ok: true, playerId: 'bbbbbbbb' });
    // Anna was online when saved: her seat is protected for a minute after the restart
    expect(b.rooms.join('zzzzzzzz', code, 'Anna')).toMatchObject({ ok: false, code: 'name_just_left' });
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

describe('teams', () => {
  it('builds teams in the lobby and hands them to setup', async () => {
    const { clock } = fakeClock();
    let seen: { seats: unknown; teams: unknown } | null = null;
    const teamGame = defineGame<{ n: number }, unknown, Record<string, never>, unknown>({
      id: 'teamgame',
      meta: { minPlayers: 2, maxPlayers: 8, tv: false, teams: true },
      defaultConfig: {},
      validateConfig: () => ({ config: {} }),
      setup: (seats, _config, ctx) => { seen = { seats, teams: ctx.teams }; return { n: 0 }; },
      onAction: s => s,
      viewFor: s => s,
      result: () => null,
    });
    const outbox: Outbox = { changed: () => {}, cue: () => {}, deleted: () => {}, log: () => {} };
    const rooms = new RoomManager({ games: new Map<string, AnyGamePlugin>([['teamgame', teamGame], ['counter', counter]]), outbox, clock, newPlayerId: token => token });
    const { code } = ok(rooms.create('aaaaaaaa', 'Anna'));
    ok(rooms.selectGame(code, 'aaaaaaaa', 'teamgame'));
    ok(rooms.join('bbbbbbbb', code, 'Ben'));
    ok(rooms.join('cccccccc', code, 'Cem'));
    ok(rooms.createTeam(code, 'aaaaaaaa', 'Rot'));
    expect(rooms.createTeam(code, 'bbbbbbbb', 'rot')).toMatchObject({ ok: false, code: 'team_name_taken' });
    ok(rooms.createTeam(code, 'bbbbbbbb', 'Blau'));
    const [rot, blau] = rooms.info(code, 0)!.teams;
    ok(rooms.joinTeam(code, 'cccccccc', rot.id));
    expect(await rooms.start(code, 'aaaaaaaa')).toMatchObject({ ok: true });
    expect(seen!.teams).toEqual([
      { id: rot.id, name: 'Rot', playerIds: ['aaaaaaaa', 'cccccccc'] },
      { id: blau.id, name: 'Blau', playerIds: ['bbbbbbbb'] },
    ]);
    expect(rooms.createTeam(code, 'aaaaaaaa', 'Grün')).toMatchObject({ ok: false, code: 'game_running' });
    ok(rooms.endGame(code, 'aaaaaaaa'));
    // Ben leaves his team: it disappears, and Ben is now without team
    ok(rooms.leaveTeam(code, 'bbbbbbbb'));
    expect(rooms.info(code, 0)!.teams.map(t => t.name)).toEqual(['Rot']);
    expect(await rooms.start(code, 'aaaaaaaa')).toMatchObject({ ok: false, code: 'not_everyone_in_team' });
    // A game without team support ignores the teams
    ok(rooms.selectGame(code, 'aaaaaaaa', 'counter'));
    expect(await rooms.start(code, 'aaaaaaaa')).toMatchObject({ ok: true });
    // Leaving the room drops you from your team
    rooms.leave(code, 'cccccccc');
    expect(rooms.info(code, 0)!.teams[0].playerIds).toEqual(['aaaaaaaa']);
  });

  it('lets game server code change config and send actions; lists open rooms', async () => {
    const { rooms } = setup();
    const { code } = lobby(rooms);
    expect(rooms.summaries()).toEqual([{ code, gameId: 'counter', status: 'lobby', host: 'Anna', players: 1, online: 1 }]);
    ok(rooms.updateConfig(code, 'counter', c => ({ ...(c as object), start: 40 })));
    expect(rooms.updateConfig(code, 'other', c => c)).toMatchObject({ ok: false, code: 'room_not_found' });
    expect(rooms.systemDispatch(code, 'counter', { type: 'tick' })).toMatchObject({ ok: false, code: 'no_game_running' });
    ok(await rooms.start(code, 'aaaaaaaa'));
    ok(rooms.systemDispatch(code, 'counter', { type: 'tick' }));
    expect(rooms.view(code, 'tv')!.view).toMatchObject({ total: 140 });
    rooms.presence(code, 'aaaaaaaa', false);
    expect(rooms.summaries()).toEqual([]);
  });
});
