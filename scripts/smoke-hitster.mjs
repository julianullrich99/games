// Hitster over sockets: node scripts/smoke-hitster.mjs [url]
// Works with mock tracks (no Spotify) and with the real deck.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const URL = process.argv[2] ?? 'http://localhost:3000';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('FAIL:', msg); process.exit(1); };

function client(label) {
  const id = randomUUID();
  const s = io(URL, { auth: { sessionId: id }, transports: ['websocket'], forceNew: true });
  const c = { id: null, token: id, label, s, room: null, view: null, cues: [] };
  s.on('room:state', r => { c.room = r; });
  s.on('game:view', v => { c.view = v; });
  s.on('game:cue', cue => c.cues.push(cue.kind));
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
const until = async (pred, what, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (pred()) return; await sleep(50); }
  fail(`timeout: ${what}`);
};

const anna = client('anna');
const { code } = ok(await anna.ask('room:create', { name: 'Anna' }), 'create');
ok(await anna.ask('game:select', { gameId: 'hitster' }), 'select hitster');
const ben = client('ben');
ok(await ben.ask('room:join', { code, name: 'Ben' }), 'join ben');
const tv = client('tv');
ok(await tv.ask('room:observe', { code }), 'observe');
const status = ok(await anna.ask('game:settings-request', { request: { type: 'status' } }), 'status');
console.log('spotify', status.data.mock ? 'MOCK' : 'real');
const bad = await ben.ask('game:settings-request', { request: { type: 'preview', source: '80s' } });
if (bad.ok) fail('preview must be admin-only');
ok(await anna.ask('game:config', { config: { source: '80s', mode: 'original', cardsToWin: 3, turnSeconds: 30, tokensEnabled: true } }), 'config');
const t0 = Date.now();
ok(await anna.ask('game:start'), 'start');
console.log(`deck ready in ${Date.now() - t0}ms`);
await until(() => tv.view?.view.turn?.phase === 'place', 'first turn');

const players = { [anna.id]: anna, [ben.id]: ben };
for (let turnNo = 1; turnNo <= 12 && !tv.view.view.over; turnNo++) {
  await until(() => tv.view.view.over || tv.view.view.turn?.phase === 'place', `turn ${turnNo} place`);
  if (tv.view.view.over) break;
  const v = tv.view.view;
  const active = players[v.turn.activeId];
  const other = active === anna ? ben : anna;
  if (v.turn.card) fail('card visible before the flip (tv)');
  if (other.view.view.turn.albumArt) fail('album art leaked to the other player');
  if (JSON.stringify(other.view).includes('"releaseYear"') && other.view.view.entities.every(e => e.cards.every(c => !JSON.stringify(other.view.view.turn).includes(c.trackId)))) {
    // timelines are public; the turn object must not carry the hidden card
  }
  if (JSON.stringify(other.view.view.turn).includes('title')) fail('song title leaked');
  if (!active.view.needsAction) fail('active needsAction');
  const own = v.entities.find(e => e.id === active.id).cards;
  ok(await active.ask('game:action', { action: { type: 'place', position: own.length } }), `place ${turnNo}`);
  await until(() => ['challenge', 'flip'].includes(tv.view.view.turn.phase), 'challenge window');
  if (turnNo % 2 === 0) {
    const ch = await other.ask('game:action', { action: { type: 'challenge' } });
    if (!ch.ok) console.log('  challenge refused:', ch.code);
  }
  await until(() => tv.view.view.turn.phase === 'flip', 'flip', 12000); // challenge window is 8 s
  const r = tv.view.view.turn;
  console.log(`turn ${turnNo}: ${active.label} "${r.card.title}" (${r.card.releaseYear}) → ${r.result.kept ? 'KEPT' : 'lost'}${r.result.stole.length ? ' stolen' : ''}${r.result.lostCoin.length ? ' challenger -1' : ''} | audio ${r.streamUrl === undefined ? '(hidden at flip)' : ''}`);
  if (tv.view.view.over) break;
  await until(() => tv.view.view.over || (tv.view.view.turn.phase === 'place' && tv.view.view.turn.seq !== r.seq), 'next turn', 9000);
}
await sleep(200);
console.log('cues:', [...new Set(tv.cues)].join(','));
if (!tv.view.view.over) fail('game should end within 12 turns');
if (!tv.view.result) fail('result missing');
console.log('winner', tv.view.view.winner === anna.id ? 'Anna' : 'Ben', 'ranking', tv.view.result.ranking.map(r => `${r.place}:${r.score}`).join(' '));
anna.s.emit('game:end');
await sleep(200);
if (anna.room.status !== 'lobby') fail('back to lobby');
console.log('HITSTER SMOKE OK');
process.exit(0);
