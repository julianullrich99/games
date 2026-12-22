// Schwindel over sockets: node scripts/smoke-schwindel.mjs [url] [players=5]
// Bots and a TV play a whole match (all three round types) and check on the way: no secret leaves
// the server before its reveal, wrong inputs are refused, a player drops out and comes back, the
// scores add up, and nothing repeats on "play again". The host skips the talking.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const URL = process.argv[2] ?? 'http://localhost:3000';
const N = Number(process.argv[3] ?? 5);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('FAIL:', msg); process.exit(1); };
const log = (...a) => console.log(...a);

function client(label, sessionId = randomUUID()) {
  const s = io(URL, { auth: { sessionId }, transports: ['websocket'], forceNew: true });
  const c = { id: null, token: sessionId, label, s, msg: null, cues: [] };
  s.on('game:view', m => { c.msg = m; });
  s.on('game:cue', cue => c.cues.push(cue.kind));
  const send = (ev, payload) => new Promise(res => (payload === undefined ? s.emit(ev, res) : s.emit(ev, payload, res)));
  c.ask = async (ev, payload) => {
    const res = await send(ev, payload);
    if ((ev === 'room:create' || ev === 'room:join') && res?.ok) c.id = res.playerId;
    return res;
  };
  c.act = action => c.ask('game:action', { action });
  Object.defineProperty(c, 'view', { get: () => c.msg?.view });
  return c;
}
const ok = (res, what) => { if (!res?.ok) fail(`${what}: ${JSON.stringify(res)}`); return res; };
const bad = (res, code, what) => { if (res?.ok || (code && res.code !== code)) fail(`${what} should fail with ${code}: ${JSON.stringify(res)}`); };
async function until(pred, what, ms = 40_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (pred()) return; await sleep(30); }
  fail(`timeout: ${what} (tv ${key()})`);
}

const NAMES = ['Anna', 'Ben', 'Cleo', 'Dana', 'Emil', 'Frieda', 'Gustav', 'Hanna', 'Ilse', 'Jonas', 'Karla', 'Lena', 'Max', 'Nora', 'Oskar', 'Paula', 'Quentin', 'Rosa', 'Sven', 'Tina'].slice(0, N);
const bots = NAMES.map(n => client(n));
const host = bots[0];
const { code } = ok(await host.ask('room:create', { name: NAMES[0] }), 'create');
ok(await host.ask('game:select', { gameId: 'schwindel' }), 'select');
for (const c of bots.slice(1)) ok(await c.ask('room:join', { code, name: c.label }), `join ${c.label}`);
const tv = client('TV');
ok(await tv.ask('room:observe', { code }), 'observe');
const key = () => `${tv.view?.round}:${tv.view?.phase}:${tv.view?.beat}`;
const byId = id => bots.find(c => c.id === id);

const packs = ok(await host.ask('game:settings-request', { request: { type: 'packs' } }), 'packs').data;
log('packs:', packs.map(p => `${p.id} (${p.words}/${p.topics}/${p.terms})`).join(', '));
bad(await host.ask('game:config', { config: { packs: [] } }), 'schwindel.no_packs', 'no packs');
bad(await host.ask('game:config', { config: { packs: ['standard'], types: [] } }), 'schwindel.no_types', 'no types');
ok(await host.ask('game:config', { config: { packs: ['standard'], rounds: 3, types: ['clueless', 'lies', 'expert'], screenMode: 'screen', narrator: true } }), 'config');

const seesNot = (c, needle, what) => { if (JSON.stringify(c.msg).includes(needle)) fail(`${what}: "${needle}" visible to ${c.label}`); };
/** Wait until everyone's view arrived at the TV's moment */
const synced = () => until(() => bots.every(c => !c.s.connected || (c.view?.phase === tv.view.phase && c.view.beat === tv.view.beat && c.view.round === tv.view.round)), 'views in sync');
async function next(what) {
  const before = key();
  ok(await host.act({ type: 'host_next' }), `next (${what})`);
  await until(() => key() !== before, `after next (${what})`);
}
/** The phase must end by itself soon after the last one is done */
const endsEarly = (before, what) => until(() => key() !== before, `${what} ends early`, 25_000);

async function match() {
  const used = [];
  let secret = null;
  let dropped = false;
  ok(await host.ask('game:start'), 'start');
  await until(() => tv.view?.phase === 'opening', 'opening');
  bad(await host.act({ type: 'ready' }), 'schwindel.too_late', 'ready in the opening');
  bad(await bots[1].act({ type: 'host_next' }), 'not_admin', 'next by somebody');
  while (tv.view.phase !== 'over') {
    await synced();
    const v = tv.view;
    const d = v.data;
    const before = key();
    if (v.phase === 'secret') {
      const clueless = bots.filter(c => c.view.data.mine.clueless);
      const word = bots.find(c => !c.view.data.mine.clueless).view.data.mine.word;
      secret = { word, clueless };
      used.push(word);
      if (clueless.length !== (N >= 9 ? 2 : 1)) fail(`${clueless.length} clueless`);
      for (const c of [tv, ...clueless]) seesNot(c, `"${word}"`, 'secret word');
      for (const c of bots) ok(await c.act({ type: 'ready' }), 'ready');
      await endsEarly(before, 'secret');
    } else if (v.phase === 'speak') {
      const speaker = byId(d.speaker);
      if (v.beat === 0) bad(await bots.find(c => c !== speaker).act({ type: 'spoken', turn: d.turn }), null, 'spoken by somebody else');
      ok(await speaker.act({ type: 'spoken', turn: d.turn }), 'spoken');
      await until(() => key() !== before, 'next speaker');
    } else if (v.phase === 'vote' && d.kind === 'clueless') {
      bad(await bots[0].act({ type: 'suspect', players: [bots[0].id] }), 'schwindel.not_yourself', 'suspect myself');
      seesNot(tv, `"${secret.word}"`, 'secret word in the vote');
      for (const [i, c] of bots.entries()) {
        const targets = [...secret.clueless, ...bots].filter(x => x !== c).map(x => x.id);
        ok(await c.act({ type: 'suspect', players: [...new Set(i % 4 === 3 ? targets.reverse() : targets)].slice(0, d.count) }), 'suspect');
      }
      await endsEarly(before, 'vote');
    } else if (v.phase === 'guess') {
      const who = d.caught.map(byId);
      seesNot(who[0], '"word":"', 'word while guessing');
      for (const c of who) { ok(await c.act({ type: 'guess_word', word: secret.word }), 'guess'); bad(await c.act({ type: 'guess_word', word: secret.word }), 'schwindel.too_late', 'second guess'); }
      await endsEarly(before, 'guess');
    } else if (v.phase === 'write') {
      if (!dropped) {
        dropped = true;
        const c = bots[N - 1];
        c.s.disconnect();
        await until(() => tv.view.players.find(p => p.id === c.id)?.offline, 'offline');
        const back = client(c.label, c.token);
        ok(await back.ask('room:join', { code, name: c.label }), 'rejoin');
        bots[N - 1] = back;
        await until(() => !tv.view.players.find(p => p.id === back.id)?.offline && back.view?.phase === 'write', 'back');
      }
      bad(await bots[0].act({ type: 'submit_lies', texts: ['a1', '', ''] }), 'schwindel.incomplete', 'half a file');
      for (const c of bots) ok(await c.act({ type: 'submit_lies', texts: [`${c.label} war in Rom`, `${c.label} mag Käse`, `${c.label} kann fliegen`] }), 'lies');
      seesNot(tv, 'kann fliegen', 'statements while writing');
      await endsEarly(before, 'write');
    } else if (v.phase === 'hotseat') {
      for (const c of bots) if (c.id !== d.seat.author && c.view.data.myLie !== null) fail(`the lie is visible to ${c.label}`);
      if (tv.view.data.myLie !== null) fail('the lie is visible on the TV');
      const lie = d.seat.texts.findIndex(t => t.includes('fliegen'));
      bad(await byId(d.seat.author).act({ type: 'pick_lie', index: 0 }), null, 'author votes');
      for (const [i, c] of bots.entries()) if (c.id !== d.seat.author) ok(await c.act({ type: 'pick_lie', index: i % 2 ? lie : (lie + 1) % 3 }), 'pick');
      await endsEarly(before, 'hotseat');
    } else if (v.phase === 'prep') {
      used.push(d.term);
      const experts = d.desks.map(x => byId(x.id));
      for (const c of [tv, ...bots.filter(b => !experts.includes(b))]) for (const e of experts) for (const w of e.view.data.desks.find(x => x.id === e.id).mine) seesNot(c, `"${w.word}"`, 'smuggled word');
      for (const e of experts) ok(await e.act({ type: 'ready' }), 'ready');
      await endsEarly(before, 'prep');
    } else if (v.phase === 'talk') {
      const e = byId(d.desks[d.current].id);
      const words = e.view.data.desks.find(x => x.id === e.id).mine;
      for (const w of words.slice(0, 2)) ok(await e.act({ type: 'tick_word', word: w.word, on: true }), 'tick');
      await until(() => tv.view.startsAt === null || Date.now() > tv.view.startsAt + 300, 'clock starts');
      ok(await e.act({ type: 'talk_done' }), 'talk done');
      await until(() => key() !== before, 'talk ends');
    } else if (v.phase === 'vote') {
      for (const [i, c] of bots.entries()) {
        if (d.desks.some(x => x.id === c.id)) { bad(await c.act({ type: 'judge', best: c.id, words: {} }), null, 'an expert judges'); continue; }
        const words = Object.fromEntries(c.view.data.desks.map(x => [x.id, i % 3 ? x.options[i % 8] : '-']));
        ok(await c.act({ type: 'judge', best: d.desks[i % 2].id, words }), 'judge');
      }
      await endsEarly(before, 'judging');
    } else {
      await next(v.phase);
    }
  }
  const total = Object.values(tv.view.scores).reduce((a, b) => a + b, 0);
  if (!total) fail('nobody scored');
  if (!tv.msg.result?.ranking?.length) fail('no result');
  log(`match over: ${tv.view.players.map(p => `${p.name} ${tv.view.scores[p.id]}`).join(', ')}`);
  return used;
}

const first = await match();
host.s.emit('game:end');
await sleep(500);
const second = await match();
const twice = second.filter(x => first.includes(x));
if (twice.length) fail(`repeated on "play again": ${twice.join(', ')}`);
const said = tv.cues.filter(k => k === 'say').length;
log(`moderator lines cued: ${said}`);
log('OK');
process.exit(0);
