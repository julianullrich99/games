// Spruchreif over sockets: node scripts/smoke-spruchreif.mjs [url]
// Four players and a TV play a whole show (all four round types) twice and check on the way:
// nothing leaks before its reveal, own answers can't be voted, early end, host controls,
// a player dropping out mid-input, and no prompt repeats on "play again".
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const URL = process.argv[2] ?? 'http://localhost:3000';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error('FAIL:', msg); process.exit(1); };
const log = (...a) => console.log(...a);

function client(label, sessionId = randomUUID()) {
  const s = io(URL, { auth: { sessionId }, transports: ['websocket'], forceNew: true });
  const c = { id: null, token: sessionId, label, s, room: null, msg: null, cues: [] };
  s.on('room:state', r => { c.room = r; });
  s.on('game:view', m => { c.msg = m; });
  s.on('game:cue', cue => c.cues.push(cue.kind));
  const send = (ev, payload) => new Promise(res => (payload === undefined ? s.emit(ev, res) : s.emit(ev, payload, res)));
  // The server answers create/join with our public player id (the token stays secret)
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
async function until(pred, what, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (pred()) return; await sleep(40); }
  fail(`timeout: ${what} (tv phase ${tv.view?.phase})`);
}

const anna = client('Anna');
const { code } = ok(await anna.ask('room:create', { name: 'Anna' }), 'create');
ok(await anna.ask('game:select', { gameId: 'spruchreif' }), 'select');
const ben = client('Ben');
const cleo = client('Cleo');
let dana = client('Dana');
for (const c of [ben, cleo, dana]) ok(await c.ask('room:join', { code, name: c.label }), `join ${c.label}`);
const tv = client('TV');
ok(await tv.ask('room:observe', { code }), 'observe');

const packs = ok(await anna.ask('game:settings-request', { request: { type: 'packs' } }), 'packs').data;
log('packs:', packs.map(p => `${p.id}(${p.ageRating}+)`).join(' '));
bad(await anna.ask('game:config', { config: { packs: ['nsfw'], rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] } }), 'spruchreif.adult_needed', '18+ without confirmation');
bad(await ben.ask('game:config', { config: { packs: ['standard'] } }), 'not_admin', 'config by non-admin');
const config = {
  packs: ['standard', 'buero'],
  rounds: [
    { type: 'herd', prompts: 2, multiplier: 1 },
    { type: 'duel', prompts: 1, multiplier: 1 },
    { type: 'bluff', prompts: 1, multiplier: 1.5 },
    { type: 'mostLikely', prompts: 2, multiplier: 2 },
  ],
  timerScale: 1,
  screenMode: 'screen',
  adult: false,
  herdOddOneOut: true,
  duelWhoWroteIt: true,
};
ok(await anna.ask('game:config', { config }), 'config');

const all = [anna, ben, cleo];
const players = () => [anna, ben, cleo, dana];
const byId = id => players().find(c => c.id === id);
const phase = () => tv.view?.phase;
const at = c => `${c.view?.round}:${c.view?.step}:${c.view?.phase}:${c.view?.data?.current?.duelId ?? ''}:${c.view?.data?.who?.index ?? ''}`;
const key = () => `${tv.view?.round}:${tv.view?.step}:${tv.view?.phase}:${tv.view?.data?.current?.duelId ?? ''}:${tv.view?.data?.who?.index ?? ''}:${tv.view?.data?.revealed ?? ''}`;
/** Host presses "next" and we wait until the phase moved on */
async function hostNext(what) {
  const before = key();
  ok(await anna.act({ type: 'host_next' }), `host next (${what})`);
  await until(() => key() !== before, `after host next (${what})`);
}
const noLeak = (c, needle, what) => { if (JSON.stringify(c.msg).includes(needle)) fail(`${what}: "${needle}" visible to ${c.label}`); };

async function playShow(game) {
  const t0 = Date.now();
  ok(await anna.ask('game:start'), 'start');
  await until(() => phase() === 'roundIntro', 'round intro');
  const usedPrompts = [];
  let herdDone = 0;
  let standings = 0;
  let before = {};

  while (phase() !== 'over') {
    // The TV hears a moment earlier than the phones: judge only when everybody is there
    await until(() => players().every(c => !c.s.connected || at(c) === at(tv)), 'phones follow the TV');
    const v = tv.view;
    const d = v.data;
    const type = v.rounds[v.round]?.type;
    if (v.phase === 'standings') {
      // The scores before and after the round that just ended; skippable by the host
      if (v.round !== standings) fail(`standings of round ${v.round} instead of ${standings}`);
      if (d !== null || !v.phaseAt) fail('standings: no round data, but its start');
      for (const c of players()) if ((v.before[c.id] ?? 0) !== (before[c.id] ?? 0)) fail(`standings: wrong old score of ${c.label}`);
      before = { ...v.scores };
      standings += 1;
      if (v.round === v.rounds.length - 1) fail('standings after the last round');
      bad(await ben.act({ type: 'host_next' }), 'not_admin', 'skip standings by non-admin');
      await hostNext('standings');
      if (phase() !== 'roundIntro') fail('a new round follows the standings');
      continue;
    }
    if (v.phase === 'roundIntro' || v.phase === 'intro' || v.phase === 'result' || v.phase === 'authors') {
      if (v.phase === 'result' && d?.kind === 'duel' && d.current && d.current.a.author !== null) fail('duel author shown before "who wrote it"');
      await hostNext(`${type} ${v.phase}`);
      continue;
    }

    // ── herd ──
    if (type === 'herd' && v.phase === 'input') {
      usedPrompts.push(d.promptId);
      const marker = `Kaktus${herdDone}`;
      if (herdDone === 0) {
        // Dana drops out mid-input: the others finishing ends the phase early anyway
        dana.s.disconnect();
        await until(() => tv.view.players.find(p => p.id === dana.id)?.offline, 'dana offline');
        for (const c of all) ok(await c.act({ type: 'submit_answer', promptId: d.promptId, text: c === cleo ? marker : 'der Hund' }), 'herd answer');
        noLeak(ben, marker, 'herd answer before reveal');
        noLeak(tv, marker, 'herd answer before reveal');
        await until(() => phase() === 'reveal', 'herd early end without dana', 5000);
        dana = client('Dana', dana.token);
        await dana.ask('room:join', { code, name: 'Dana' });
        await until(() => !tv.view.players.find(p => p.id === dana.id)?.offline, 'dana back');
      } else {
        for (const c of players()) ok(await c.act({ type: 'submit_answer', promptId: d.promptId, text: c === dana ? marker : 'Hunde' }), 'herd answer');
        await until(() => phase() === 'reveal', 'herd reveal');
      }
      // With Claude on the server, a jury first merges answers that mean the same (at most ~8 s)
      if (tv.view.data.judging) {
        if (tv.view.data.groups !== null) fail('herd groups visible while the jury is out');
        await until(() => !tv.view.data.judging, 'herd jury', 12000);
        log(`herd ${herdDone + 1}: jury done`);
      }
      const groups = tv.view.data.groups;
      if (groups.some(g => g.members !== null)) fail('herd members visible in reveal');
      if (groups[groups.length - 1].count < groups[0].count) fail('herd: biggest group must come last');
      const before = { ...tv.view.scores };
      await hostNext('herd reveal');
      const pts = tv.view.data.points;
      log(`herd ${herdDone + 1}: groups ${groups.map(g => `${g.label}×${g.count}`).join(', ')} → ${JSON.stringify(Object.fromEntries(Object.entries(pts).map(([id, n]) => [byId(id).label, n])))}`);
      for (const c of players()) if ((tv.view.scores[c.id] - before[c.id]) !== (pts[c.id] ?? 0)) fail('herd points ≠ score change');
      herdDone += 1;
      continue;
    }

    // ── duel ──
    if (type === 'duel' && v.phase === 'input') {
      for (const c of players()) {
        const mine = c.view.data.mine;
        if (mine.length !== 2) fail(`${c.label} should write 2 duel answers, has ${mine.length}`);
        for (const m of mine) ok(await c.act({ type: 'submit_answer', promptId: m.duelId, text: `Pointe von ${c.label} zu ${m.duelId}` }), 'duel answer');
      }
      noLeak(tv, 'Pointe von', 'duel answers during input');
      await until(() => phase() === 'vote', 'duel vote');
      continue;
    }
    if (type === 'duel' && v.phase === 'vote') {
      const c = d.current;
      if (c.a.author !== null || c.b.author !== null || c.a.votes !== null) fail('duel: authors/votes visible while voting');
      const authors = players().filter(p => p.view.data.current?.mySide);
      if (authors.length !== 2) fail('duel: two authors expected');
      bad(await authors[0].act({ type: 'submit_vote', promptId: c.duelId, optionId: 'a' }), 'spruchreif.own_answer', 'vote in own duel');
      for (const p of players().filter(p => !authors.includes(p))) ok(await p.act({ type: 'submit_vote', promptId: c.duelId, optionId: 'a' }), 'duel vote');
      await until(() => phase() !== 'vote', 'duel early end');
      continue;
    }
    if (v.phase === 'whoWroteIt') {
      const w = d.who;
      for (const p of players()) {
        if (p.view.data.who.mine) {
          bad(await p.act({ type: 'submit_vote', promptId: w.promptId, optionId: anna.id }), 'spruchreif.own_answer', 'guess own answer');
          continue;
        }
        ok(await p.act({ type: 'submit_vote', promptId: w.promptId, optionId: ben.id }), 'who guess');
      }
      const before = key();
      await until(() => key() !== before, 'who early end');
      continue;
    }

    // ── bluff ──
    if (type === 'bluff' && v.phase === 'input') {
      usedPrompts.push(d.promptId);
      const r = await anna.ask('game:settings-request', { request: { type: 'packs' } });
      if (!r.ok) fail('packs request in game');
      // The truth is not in any view before the reveal
      if (JSON.stringify(tv.msg).includes('"truth":"')) fail('bluff truth leaked');
      ok(await anna.act({ type: 'submit_answer', promptId: d.promptId, text: 'Ein erfundener Bluff' }), 'lie anna');
      ok(await ben.act({ type: 'submit_answer', promptId: d.promptId, text: 'ein erfundener bluff!' }), 'lie ben (same)');
      ok(await cleo.act({ type: 'submit_answer', promptId: d.promptId, text: 'Ganz was anderes' }), 'lie cleo');
      // dana writes nothing → a stand-in lie (if the prompt has one); host shortens with "next"
      await hostNext('bluff input');
      if (phase() !== 'vote') fail('bluff: vote expected');
      const opts = tv.view.data.options;
      if (opts.some(o => o.authors !== null || o.truth !== null)) fail('bluff: authors/truth visible while voting');
      const own = anna.view.data.options.find(o => o.mine);
      if (!own || !ben.view.data.options.find(o => o.mine && o.id === own.id)) fail('bluff: shared lie must belong to both');
      bad(await anna.act({ type: 'submit_vote', promptId: d.promptId, optionId: own.id }), 'spruchreif.own_answer', 'vote own lie');
      const others = id => opts.filter(o => o.id !== id);
      ok(await anna.act({ type: 'submit_vote', promptId: d.promptId, optionId: others(own.id)[0].id }), 'vote anna');
      ok(await ben.act({ type: 'submit_vote', promptId: d.promptId, optionId: others(own.id)[1].id }), 'vote ben');
      ok(await cleo.act({ type: 'submit_vote', promptId: d.promptId, optionId: own.id }), 'cleo falls for it');
      ok(await dana.act({ type: 'submit_vote', promptId: d.promptId, optionId: own.id }), 'dana falls for it');
      ok(await dana.act({ type: 'toggle_laugh', promptId: d.promptId, optionId: own.id }), 'laugh');
      await until(() => phase() === 'reveal', 'bluff reveal');
      while (phase() === 'reveal') {
        const shown = tv.view.data.options.filter(o => o.truth !== null).length;
        if (shown !== tv.view.data.revealed) fail('bluff: shown options ≠ revealed');
        await hostNext('bluff reveal step');
      }
      const res = tv.view.data;
      log(`bluff: "${res.truth}" · ${JSON.stringify(Object.fromEntries(Object.entries(res.points).map(([id, n]) => [byId(id).label, n])))}`);
      // anna + ben share a lie that fooled 2: 2 × 250 × 1.5 each, + 1 laugh × 50 × 1.5
      if (res.points[anna.id] - (res.points[anna.id] >= 1500 ? 750 : 0) !== 825) fail(`bluff points anna ${res.points[anna.id]}`);
      continue;
    }

    // ── most likely ──
    if (type === 'mostLikely' && v.phase === 'vote') {
      usedPrompts.push(d.promptId);
      if (d.counts !== null) fail('most likely: counts while voting');
      for (const p of players()) ok(await p.act({ type: 'submit_vote', promptId: d.promptId, optionId: p === cleo ? dana.id : cleo.id }), 'ml vote');
      await until(() => phase() === 'reveal', 'ml reveal');
      await until(() => phase() === 'result', 'ml result (timer)', 12000);
      if (tv.view.data.leaders[0] !== cleo.id) fail('most likely leader');
      if (tv.view.data.points[anna.id] !== 400) fail(`ml points ×2 = 400, got ${tv.view.data.points[anna.id]}`);
      continue;
    }

    if (v.phase === 'reveal') { await hostNext(`${type} reveal`); continue; }
    await sleep(40);
  }

  const v = tv.view;
  if (standings !== v.rounds.length - 1) fail(`standings shown ${standings} times`);
  if (!tv.msg.result?.ranking?.length) fail('no result');
  if (!v.titles[cleo.id]?.length) fail('cleo should hold a title');
  log(`game ${game} over in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, v.players.map(p => `${p.name}=${v.scores[p.id]}`).join(' '), '| titles cleo:', v.titles[cleo.id].length, '| badges', JSON.stringify(v.stats[anna.id]));
  return usedPrompts;
}

// Host controls on the first input
const first = playShow(1);
const used1 = await first;

anna.s.emit('game:end');
await until(() => anna.room?.status === 'lobby', 'back to lobby');
const used2 = await playShow(2);
const again = used2.filter(id => used1.includes(id));
if (again.length) fail(`prompts repeated on "play again": ${again.join(', ')}`);
log('no prompt repeated in game 2');

// Pause / extend on a running phase
anna.s.emit('game:end');
await until(() => anna.room?.status === 'lobby', 'lobby again');
ok(await anna.ask('game:config', { config: { ...config, rounds: [{ type: 'herd', prompts: 1, multiplier: 1 }] } }), 'config 3');
ok(await anna.ask('game:start'), 'start 3');
// The round intro runs on its timer: as long as the moderator welcomes and explains (up to ~40 s)
await until(() => phase() === 'intro', 'intro 3', 60_000);
await hostNext('intro');
const deadline = tv.view.deadline;
ok(await anna.act({ type: 'host_extend', seconds: 30 }), 'extend');
await until(() => tv.view.deadline >= deadline + 29_000, 'deadline extended');
bad(await ben.act({ type: 'host_pause' }), 'not_admin', 'pause by non-admin');
ok(await anna.act({ type: 'host_pause' }), 'pause');
await until(() => tv.view.paused?.reason === 'host' && tv.view.deadline === null, 'paused');
ok(await anna.act({ type: 'host_resume' }), 'resume');
await until(() => tv.view.paused === null && tv.view.deadline !== null, 'resumed');
log('host pause / +30 s ok');

for (const c of [...players(), tv]) c.s.disconnect();
console.log('SPRUCHREIF SMOKE OK');
process.exit(0);
