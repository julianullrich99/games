// Bauchgefühl over sockets: node scripts/smoke-bauchgefuehl.mjs [url]
// Five players and a TV play a whole match with all four round types, then start another one.
// Checked on the way: nothing a seat must not know yet is in any view it gets (target, answers, votes,
// orders, points, final scores), points add up, a player dropping out mid-round, host controls,
// late and foreign actions, voice clips and music files are served, no question comes twice.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const URL = process.argv[2] ?? 'http://localhost:3000';
const API = `${URL}/api/games/bauchgefuehl`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('FAIL:', msg); process.exit(1); };
const log = (...a) => console.log(...a);

const voice = new Set();
const questions = [];
let views = 0;

/** Every view every seat gets goes through here */
function inspect(c, v) {
  views += 1;
  const d = v.data;
  const say = what => fail(`${c.label} sees ${what} in ${v.phase} beat ${v.beat} (${d?.kind})`);
  if (v.finale && v.phase !== 'over' && JSON.stringify(v.scores) !== JSON.stringify(v.before)) say('the final scores');
  if (v.phase === 'ceremony' && v.podium?.some(p => p.place === 1)) say('the winner');
  if (!d) return;
  const reveal = v.phase === 'reveal', last = reveal && v.beat === v.beats - 1;
  if (d.points && !last) say('points');
  if (d.kind === 'scale') {
    if (d.target !== null && c.id !== d.giver && !(reveal && v.beat >= 1)) say('the target');
    if (d.guesses && !reveal) say('the guesses');
  }
  if (d.kind === 'who') {
    if (d.answer !== null && !(reveal && v.beat >= 1)) say('the answer');
    if (d.guesses && !reveal) say('the guesses');
    if (reveal && v.beat === 0 && d.guesses?.[d.subject] !== undefined) say("the subject's pick");
  }
  if (d.kind === 'blitz' && (d.votes || d.winner) && !reveal) say('the votes');
  if (d.kind === 'rank' && d.solution) {
    if (!reveal) say('the order');
    if (d.solution.filter(x => x !== null).length > v.beat + 1) say('places not called yet');
  }
}

function client(label, sessionId = randomUUID()) {
  const s = io(URL, { auth: { sessionId }, transports: ['websocket'], forceNew: true });
  const c = { id: null, token: sessionId, label, s, room: null, view: null };
  s.on('room:state', r => { c.room = r; });
  s.on('game:view', m => { c.view = m.view; if (m.view) inspect(c, m.view); });
  s.on('game:cue', cue => { if (cue.kind === 'say' && cue.data?.file) voice.add(cue.data.file); });
  c.ask = async (ev, payload) => {
    const res = await new Promise(done => (payload === undefined ? s.emit(ev, done) : s.emit(ev, payload, done)));
    if ((ev === 'room:create' || ev === 'room:join') && res?.ok) c.id = res.playerId;
    return res;
  };
  c.act = action => c.ask('game:action', { action });
  return c;
}
const ok = (res, what) => { if (!res?.ok) fail(`${what}: ${JSON.stringify(res)}`); return res; };
const bad = (res, code, what) => { if (res?.ok || (code && res.code !== code)) fail(`${what} should fail with ${code}: ${JSON.stringify(res)}`); };
async function until(pred, what, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (pred()) return; await sleep(25); }
  fail(`timeout: ${what} (tv: ${tv.view?.phase} beat ${tv.view?.beat})`);
}

const anna = client('Anna');
const { code } = ok(await anna.ask('room:create', { name: 'Anna' }), 'create');
ok(await anna.ask('game:select', { gameId: 'bauchgefuehl' }), 'select');
const ben = client('Ben'), cleo = client('Cleo'), emil = client('Emil');
let dana = client('Dana');
const tv = client('TV');
ok(await ben.ask('room:join', { code, name: 'Ben' }), 'join Ben');
bad(await anna.ask('game:start'), null, 'start with two players');
for (const c of [cleo, dana, emil]) ok(await c.ask('room:join', { code, name: c.label }), `join ${c.label}`);
ok(await tv.ask('room:observe', { code }), 'observe');
const players = () => [anna, ben, cleo, dana, emil];
const byId = id => players().find(c => c.id === id);

const packs = ok(await anna.ask('game:settings-request', { request: { type: 'packs' } }), 'packs').data;
log('packs:', packs.map(p => `${p.id} ${Object.values(p.counts).join('/')}`).join(' · '));
bad(await ben.ask('game:config', { config: { rounds: 4 } }), 'not_admin', 'config by a guest');
bad(await anna.ask('game:config', { config: { packs: [] } }), 'bauchgefuehl.no_packs', 'config without packs');
ok(await anna.ask('game:config', { config: { packs: packs.map(p => p.id), rounds: 4, types: ['scale', 'who', 'blitz', 'rank'], tempo: 'fast', narrator: true } }), 'config');

const key = v => (v ? `${v.round}:${v.step}:${v.phase}:${v.beat}` : '');
async function moved(from, what) { await until(() => key(tv.view) !== from, what); }

const BANDS = [[3, 5], [7, 4], [12, 3], [18, 2], [25, 1]];
const scale = (g, t) => BANDS.find(([max]) => Math.abs(g - t) <= max)?.[1] ?? 0;

/** What the round should have paid, computed from the uncovered answers */
function expectedPoints(v) {
  const d = v.data, out = {};
  if (d.kind === 'scale') {
    for (const [id, g] of Object.entries(d.guesses)) out[id] = scale(g, d.target);
    const all = Object.values(out);
    if (d.clue !== null) out[d.giver] = all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : 0;
  } else if (d.kind === 'who') {
    const right = Object.entries(d.guesses).filter(([, g]) => g === d.answer).map(([id]) => id);
    if (d.answer !== null) { for (const id of right) out[id] = 2; out[d.subject] = Math.min(5, right.length); }
  } else if (d.kind === 'blitz') {
    const n = side => Object.values(d.votes).filter(x => x === side).length;
    const a = n('a'), b = n('b');
    const win = a === b ? 'both' : d.minority ? (Math.min(a, b) === 0 ? 'none' : a < b ? 'a' : 'b') : a > b ? 'a' : 'b';
    if (win !== d.winner) fail(`blitz ${a}:${b} minority ${d.minority}: winner ${d.winner}, expected ${win}`);
    for (const [id, x] of Object.entries(d.votes)) if (win === 'both' || win === x) out[id] = 1;
  }
  return out;
}

async function match(n) {
  ok(await anna.ask('game:start'), 'start');
  await until(() => tv.view?.phase === 'opening', 'opening');
  const plan = tv.view.plan;
  log(`match ${n}: ${plan.join(' → ')}`);
  if (new Set(plan).size !== 4) fail('four rounds with four types should have each once');
  const paid = {};
  const did = { pause: false, drop: false, foreign: false };
  while (tv.view.phase !== 'over') {
    const v = tv.view, d = v.data, k = key(v);
    if (v.phase === 'clue') {
      const giver = byId(d.giver);
      if (giver.view.data.target === null) await until(() => giver.view.data.target !== null, 'the clue giver sees the target');
      const other = players().find(c => c !== giver && c !== dana);
      bad(await other.act({ type: 'clue', id: d.id, text: 'Hallo' }), 'not_allowed', 'a clue by somebody else');
      bad(await giver.act({ type: 'clue', id: d.id, text: '   ' }), null, 'an empty clue');
      ok(await giver.act({ type: 'clue', id: d.id, text: 'Pfannkuchen' }), 'clue');
      await moved(k, 'after the clue');
      continue;
    }
    if (v.phase === 'answer') {
      questions.push(d.id);
      if (!did.pause) {
        did.pause = true;
        bad(await ben.act({ type: 'host_pause' }), 'not_admin', 'pause by a guest');
        ok(await anna.act({ type: 'host_pause' }), 'pause');
        await until(() => tv.view.paused === 'host', 'paused');
        bad(await ben.act({ type: 'vote', id: d.id, side: 'a' }), 'bauchgefuehl.paused', 'an answer while paused');
        ok(await anna.act({ type: 'host_resume' }), 'resume');
        await until(() => !tv.view.paused && tv.view.deadline, 'resumed with a clock');
      }
      if (!did.foreign) {
        did.foreign = true;
        bad(await ben.act({ type: 'vote', id: 'blitz-from-yesterday', side: 'a' }), 'bauchgefuehl.too_late', 'an answer to another question');
      }
      // Somebody drops out in the first round that is not about them; nobody waits for them
      const drop = n === 1 && !did.drop && (d.kind === 'who' ? d.subject : d.kind === 'scale' ? d.giver : null) !== dana.id;
      if (drop) {
        did.drop = true;
        dana.s.disconnect();
        await until(() => tv.view.players.find(p => p.id === dana.id)?.offline && !tv.view.expected.includes(dana.id), 'Dana is not waited for');
      }
      const acting = players().filter(c => tv.view.expected.includes(c.id));
      for (const [i, c] of acting.entries()) {
        if (d.kind === 'scale') { ok(await c.act({ type: 'slide', id: d.id, value: 20 + i * 17, done: false }), 'draft'); ok(await c.act({ type: 'slide', id: d.id, value: 21 + i * 17, done: true }), 'slide'); }
        if (d.kind === 'who') ok(await c.act({ type: 'pick', id: d.id, option: i % 2 }), 'pick');
        if (d.kind === 'blitz') ok(await c.act({ type: 'vote', id: d.id, side: i % 3 ? 'a' : 'b' }), 'vote');
        if (d.kind === 'rank') {
          bad(await c.act({ type: 'order', id: d.id, order: [0, 0, 1, 2, 3], done: true }), 'not_allowed', 'an order with a thing twice');
          ok(await c.act({ type: 'order', id: d.id, order: i % 2 ? [1, 0, 2, 4, 3] : [0, 1, 2, 3, 4], done: true }), 'order');
        }
        if (i === 0) await c.act({ type: 'react', kind: 'clap' });
      }
      await until(() => tv.view.phase === 'reveal', 'reveal soon after the last answer (when Ronny has finished)', 12000);
      if (drop) {
        dana = client('Dana', dana.token);
        ok(await dana.ask('room:join', { code, name: 'Dana' }), 'Dana is back');
        await until(() => !tv.view.players.find(p => p.id === dana.id)?.offline, 'Dana online');
      }
      continue;
    }
    if (v.phase === 'reveal' && v.beat === v.beats - 1 && !paid[`${v.round}:${v.step}`]) {
      paid[`${v.round}:${v.step}`] = true;
      const want = expectedPoints(v);
      const factor = v.finale ? 2 : 1;
      if (d.kind !== 'rank') for (const c of players()) {
        const got = d.points[c.id] ?? 0;
        if (got !== (want[c.id] ?? 0) * factor) fail(`${d.kind}: ${c.label} got ${got}, expected ${(want[c.id] ?? 0) * factor}`);
      }
      if (d.kind === 'rank' && d.solution.some(x => x === null)) fail('rank: a place is missing at the end');
      log(`  ${d.kind}${v.finale ? ' ×2' : ''} ${d.id}: ${players().map(c => `${c.label} ${d.points[c.id] ?? 0}`).join(', ')}`);
    }
    // Everything else runs by itself; the host skips ahead
    ok(await anna.act({ type: 'host_next' }), `next in ${v.phase}`);
    await moved(k, `after ${v.phase}`);
  }
  const v = tv.view;
  const total = Object.values(v.scores).reduce((a, b) => a + b, 0);
  if (!total) fail('nobody has points');
  const order = v.podium.flatMap(p => p.ids.map(id => v.scores[id]));
  if (v.podium.length < 2 || order.some((s, i) => i && s < order[i - 1])) fail(`podium out of order: ${order}`);
  log(`  final: ${players().map(c => `${c.label} ${v.scores[c.id]}`).join(', ')} · awards ${v.awards.map(a => a.id).join(', ')}`);
}

await match(1);
anna.s.emit('game:end');
await until(() => anna.room?.status === 'lobby', 'back in the lobby');
await match(2);

const twice = questions.filter((id, i) => questions.indexOf(id) !== i);
if (twice.length) fail(`asked twice: ${twice.join(', ')}`);

if (!voice.size) fail('Ronny said nothing');
for (const file of voice) {
  const r = await fetch(`${API}/voice/${file}`);
  if (!r.ok || !/audio/.test(r.headers.get('content-type') ?? '')) fail(`voice clip ${file}: ${r.status}`);
}
const manifest = await (await fetch(`${API}/music/manifest.json`)).json().catch(() => fail('no music manifest'));
if (!manifest.tracks) fail('no music manifest');
for (const t of Object.values(manifest.tracks)) for (const s of Object.values(t.stems)) if (!(await fetch(`${API}/music/${s.file}`)).ok) fail(`music ${s.file}`);
if ((await fetch(`${API}/music/..%2fpackage.json`)).ok || (await fetch(`${API}/voice/..%2fpackage.json`)).ok) fail('files outside the folders are served');

log(`OK: ${questions.length} questions, none twice · ${views} views checked · ${voice.size} voice clips · ${Object.keys(manifest.tracks).length} tracks`);
process.exit(0);
