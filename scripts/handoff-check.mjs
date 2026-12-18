// Restart handoff check against a running server: node scripts/handoff-check.mjs before|after <statefile> [url]
// "before" starts a game and guesses; restart the server (SIGTERM); "after" rejoins and waits for the restored timer.
import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';

const [phase, file, URL = 'http://localhost:3000'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client(id) {
  const s = io(URL, { auth: { sessionId: id }, transports: ['websocket'], forceNew: true });
  const c = { s, view: null, room: null };
  s.on('game:view', v => { c.view = v; });
  s.on('room:state', r => { c.room = r; });
  c.ask = (ev, p) => new Promise(res => (p === undefined ? s.emit(ev, res) : s.emit(ev, p, res)));
  return c;
}
if (phase === 'before') {
  const id = randomUUID();
  const a = client(id);
  const { code } = await a.ask('room:create', { name: 'Anna' });
  await a.ask('game:select', { gameId: 'estimate' });
  await a.ask('game:config', { config: { rounds: 3, answerSeconds: 15 } });
  await a.ask('game:start');
  await a.ask('game:action', { action: { type: 'guess', value: 42 } });
  await sleep(100);
  writeFileSync(file, JSON.stringify({ id, code, q: a.view.view.question.text.de, deadline: a.view.view.deadline }));
  console.log('before:', code, a.view.view.phase, 'myGuess', a.view.view.myGuess);
} else {
  const { id, code, q, deadline } = JSON.parse(readFileSync(file, 'utf8'));
  const a = client(id);
  const res = await a.ask('room:join', { code, name: 'Anna' });
  await sleep(100);
  console.log('after: join', res.ok, a.room?.status, 'same question', a.view?.view.question.text.de === q, 'myGuess', a.view?.view.myGuess);
  const wait = deadline - Date.now() + 500;
  console.log(`waiting ${Math.round(wait / 1000)}s for the restored timer …`);
  await sleep(Math.max(0, wait));
  console.log('after timer: phase', a.view?.view.phase, 'answer', a.view?.view.answer);
}
process.exit(0);
