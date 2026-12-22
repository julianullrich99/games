// End-to-end smoke test against a running server: node scripts/smoke.mjs [url]
// Two phones (one shared by two people), a TV, a full game, a kick and a namesake takeover.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const URL = process.argv[2] ?? 'http://localhost:3000';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('FAIL:', msg); process.exit(1); };

function client(label, id = randomUUID()) {
  const s = io(URL, { auth: { sessionId: id }, transports: ['websocket'], forceNew: true });
  const c = { id: null, token: id, label, s, room: null, view: null, cues: [], kicked: false };
  s.on('room:state', r => { c.room = r; });
  s.on('game:view', v => { c.view = v; });
  s.on('game:cue', cue => c.cues.push(cue.kind));
  s.on('room:kicked', () => { c.kicked = true; });
  const send = (ev, payload) => new Promise(res => (payload === undefined ? s.emit(ev, res) : s.emit(ev, payload, res)));
  // The server answers create/join with our public player id (the token stays secret)
  c.ask = async (ev, payload) => {
    const res = await send(ev, payload);
    if ((ev === 'room:create' || ev === 'room:join') && res?.ok) c.id = res.playerId;
    return res;
  };
  return c;
}
const ok = (res, what) => { if (!res?.ok) fail(`${what}: ${JSON.stringify(res)}`); return res; };

const CONFIG = { packs: ['standard'], rounds: 3, types: ['who'], tempo: 'fast', narrator: false };
const anna = client('anna');
const { code } = ok(await anna.ask('room:create', { name: 'Anna' }), 'create');
const noGame = await anna.ask('game:start');
if (noGame.ok || noGame.code !== 'no_game_selected') fail('start without a game must fail');
ok(await anna.ask('game:select', { gameId: 'bauchgefuehl' }), 'select');
const listed = await fetch(`${URL}/api/rooms`).then(r => r.json());
if (!listed.some(r => r.code === code && r.host === 'Anna')) fail('room missing from /api/rooms');
const ben = client('ben');
ok(await ben.ask('room:join', { code, name: 'Ben' }), 'join ben');
const opa = client('opa'); // second person on Ben's phone
ok(await opa.ask('room:join', { code, name: 'Opa' }), 'join opa');
const tv = client('tv');
ok(await tv.ask('room:observe', { code }), 'observe');
const dup = client('dup');
const taken = await dup.ask('room:join', { code, name: 'ben' });
if (taken.ok || taken.code !== 'name_taken') fail('name_taken expected');
dup.s.close();
await sleep(100);
if (anna.room.players.length !== 3 || anna.room.observers !== 1) fail(`room state ${JSON.stringify(anna.room)}`);

const notOwner = await ben.ask('game:start');
if (notOwner.ok || notOwner.code !== 'not_admin') fail('only admins may start');
const packs = ok(await ben.ask('game:settings-request', { request: { type: 'packs' } }), 'settings request');
if (!JSON.stringify(packs.data).includes('standard')) fail('packs');
ok(await anna.ask('room:admin', { playerId: ben.id, admin: true }), 'make ben admin');
await sleep(50);
if (!anna.room.admins.includes(ben.id)) fail('ben should be admin');
ok(await ben.ask('game:config', { config: CONFIG }), 'config by second admin');
ok(await ben.ask('room:admin', { playerId: ben.id, admin: false }), 'ben steps down');
ok(await anna.ask('game:start'), 'start');
await sleep(100);
if (anna.view?.view.phase !== 'opening' || !tv.view) fail('opening');
const notHost = await opa.ask('game:action', { action: { type: 'host_next' } });
if (notHost.ok) fail('only the host may skip');

// The game's own timers carry it on: nobody touches anything (what a round does: smoke-bauchgefuehl.mjs)
console.log('waiting for the timers …');
for (let i = 0; i < 400 && tv.view.view.phase !== 'answer'; i++) await sleep(100);
if (tv.view.view.phase !== 'answer') fail(`timers should reach the first question, still ${tv.view.view.phase}`);
await sleep(100);
if (![anna, ben, opa].some(c => c.view.needsAction)) fail('somebody should have to answer');
console.log('timers → first question ok');

// Kick + namesake takeover
anna.ask('game:end');
await sleep(100);
if (anna.room.status !== 'lobby') fail('back to lobby');
anna.s.emit('room:kick', { playerId: opa.id });
await sleep(100);
if (!opa.kicked || anna.room.players.length !== 2) fail('kick');
ben.s.close();
await sleep(200);
if (anna.room.players.find(p => p.name === 'Ben').online) fail('ben should be offline');
if (ben.id === ben.token) fail('public id must not be the session token');
const ben2 = client('ben2');
const early = await ben2.ask('room:join', { code, name: 'Ben' });
if (early.ok || early.code !== 'name_just_left') fail(`takeover right away must wait a minute: ${JSON.stringify(early)}`);
// Ben's public id is no key to his seat
const spoof = client('spoof', ben.id);
const spoofed = ok(await spoof.ask('room:join', { code, name: 'Mallory' }), 'spoof joins as a new player');
if (spoofed.playerId === ben.id) fail('public id must not open the seat');
spoof.s.emit('room:leave');
// His own token brings him back
const benBack = client('ben', ben.token);
const back = ok(await benBack.ask('room:join', { code, name: 'Ben' }), 'ben back');
if (back.playerId !== ben.id) fail('ben should get his seat back');

console.log('code', code);
for (const c of [anna, ben2, benBack, spoof, opa, tv]) c.s.close();
console.log('SMOKE OK');
process.exit(0);
