// Restart handoff check against a running server: node scripts/handoff-check.mjs before|after <statefile> [url]
// "before" starts a game; restart the server (SIGTERM); "after" rejoins and waits for the restored timer.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';

const [phase, file, URL = 'http://localhost:3000'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NAMES = ['Anna', 'Ben', 'Cleo'];
function client(id) {
  const s = io(URL, { auth: { sessionId: id }, transports: ['websocket'], forceNew: true });
  const c = { s, view: null, room: null };
  s.on('game:view', v => { c.view = v; });
  s.on('room:state', r => { c.room = r; });
  c.ask = (ev, p) => new Promise(res => (p === undefined ? s.emit(ev, res) : s.emit(ev, p, res)));
  return c;
}
const at = c => c.view && `${c.view.view.round}:${c.view.view.step}:${c.view.view.phase}:${c.view.view.beat}`;
if (phase === 'before') {
  const ids = NAMES.map(() => randomUUID());
  const all = ids.map(client);
  const { code } = await all[0].ask('room:create', { name: NAMES[0] });
  for (const i of [1, 2]) await all[i].ask('room:join', { code, name: NAMES[i] });
  await all[0].ask('game:select', { gameId: 'bauchgefuehl' });
  await all[0].ask('game:config', { config: { packs: ['standard'], rounds: 3, types: ['who'], tempo: 'normal', narrator: false } });
  await all[0].ask('game:start');
  for (let i = 0; i < 600 && all[0].view?.view.phase !== 'answer'; i++) await sleep(100);
  writeFileSync(file, JSON.stringify({ ids, code, at: at(all[0]) }));
  console.log('before:', code, at(all[0]));
} else {
  const { ids, code, at: was } = JSON.parse(readFileSync(file, 'utf8'));
  const all = ids.map(client);
  const joined = [];
  for (const [i, c] of all.entries()) joined.push((await c.ask('room:join', { code, name: NAMES[i] })).ok);
  await sleep(100);
  const same = at(all[0]) === was;
  console.log('after: join', joined.join(), all[0].room?.status, 'same moment', same);
  for (let i = 0; i < 900 && at(all[0]) === was; i++) await sleep(100);
  const moved = at(all[0]) !== was;
  console.log('restored timer:', moved ? `went on to ${at(all[0])}` : 'did not fire');
  if (!same || !moved || joined.includes(false)) process.exit(1);
}
process.exit(0);
