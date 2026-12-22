import { useEffect, useRef, useState } from 'react';
import type { GameAudio } from '@games/shared';
import type { BgView } from '../shared/types';
import type { Props } from './parts';
import { ShowSound, type Mood } from './sound';

/*
 * What the show sounds like: phase → arrangement of the music, Ronny's lines ('say' cues), the last
 * seconds. Effects that belong to a picture are played by the component that shows it.
 * The TV plays all of it; a phone only makes its own small sounds.
 */

let shared: { audio: GameAudio; role: string; sound: ShowSound } | null = null;
function soundFor(audio: GameAudio, role: 'tv' | 'phone'): ShowSound {
  if (!shared || shared.audio !== audio || shared.role !== role) shared = { audio, role, sound: new ShowSound(audio, role) };
  return shared.sound;
}

function moodFor(v: BgView): Mood {
  switch (v.phase) {
    case 'opening': return 'title';
    case 'intro': case 'announce': return 'explain';
    case 'clue': return 'explain';
    case 'answer': return v.finale ? 'finale' : v.data?.kind === 'blitz' ? 'blitz' : 'play';
    case 'reveal': return v.data?.kind === 'blitz' ? 'blitz' : v.beat === v.beats - 1 ? 'party' : 'suspense';
    case 'ceremony': return v.beat === 0 ? 'party' : 'suspense';
    case 'standings': case 'over': return 'party';
  }
}

export const allDone = (v: BgView) => v.expected.length > 0 && v.expected.every(id => v.done.includes(id));
const acting = (v: BgView) => v.phase === 'answer' || v.phase === 'clue';

/** Subtitles on the clock, for a TV that doesn't play the voice (muted, sound not unlocked yet) */
class Subtitles {
  private until = 0;
  private timers: Array<ReturnType<typeof setTimeout>> = [];
  constructor(private emit: (text: string | null) => void) {}
  push(text: string, delayMs: number, ms: number): void {
    const start = Math.max(Date.now() + delayMs, this.until);
    const end = start + ms;
    this.until = end;
    this.timers.push(setTimeout(() => this.emit(text), start - Date.now()));
    this.timers.push(setTimeout(() => { if (this.until === end) this.emit(null); }, end - Date.now() + 300));
  }
  clear(): void {
    for (const id of this.timers) clearTimeout(id);
    this.timers = [];
    this.until = 0;
    this.emit(null);
  }
}

export function useShowAudio(props: Props, role: 'tv' | 'phone'): { sound: ShowSound; talk: string | null } {
  const { view, audio, serverTime, me, onCue } = props;
  const sound = soundFor(audio, role);
  const [talk, setTalk] = useState<string | null>(null);

  useEffect(() => sound.attach(), [sound]);
  useEffect(() => sound.setPaused(!!view.paused), [sound, view.paused]);

  // Ronny: clips the server announces as 'say' cues
  useEffect(() => {
    if (role !== 'tv') return;
    const subtitles = new Subtitles(setTalk);
    const offTalk = sound.onTalk(setTalk);
    const offCue = onCue((cue, delayMs) => {
      if (cue.kind === 'hush') { sound.hush(); subtitles.clear(); return; }
      if (cue.kind !== 'say') return;
      const { file, text, ms } = (cue.data ?? {}) as { file?: unknown; text?: unknown; ms?: unknown };
      const line = typeof text === 'string' ? text : '';
      const plays = typeof file === 'string' && /^[a-f0-9]{40}(-[a-f0-9]{10})?\.(wav|mp3)$/.test(file)
        && sound.say(`/api/games/bauchgefuehl/voice/${file}`, delayMs, line);
      if (!plays && line) subtitles.push(line, delayMs, typeof ms === 'number' ? ms : 400 + line.length * 60);
    });
    return () => { offCue(); offTalk(); subtitles.clear(); };
  }, [sound, onCue, role]);

  const mood = moodFor(view);
  useEffect(() => { if (role === 'tv') sound.setMood(mood); }, [sound, mood, role]);

  // Everyone is in, or somebody ran out of time
  const key = `${view.round}:${view.step}:${view.phase}`;
  const done = allDone(view);
  const prev = useRef({ key, acting: acting(view), done });
  useEffect(() => {
    const p = prev.current;
    if (role === 'tv') {
      if (p.key !== key && p.acting && !p.done && view.phase === 'reveal') sound.sfx('timeUp');
      if (p.key === key && done && !p.done && view.phase === 'answer') sound.sfx('allDone');
    }
    prev.current = { key, acting: acting(view), done };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, done]);

  // The last seconds
  useEffect(() => {
    let last = -1;
    const tick = () => {
      const on = acting(view) && view.deadline !== null && !done;
      const left = on ? (view.deadline! - serverTime()) / 1000 : Infinity;
      // The music tightens over the last third of the time, all the way in the last three seconds
      const from = view.data?.kind === 'blitz' ? 7 : 12;
      sound.setTension(on ? Math.max(0, Math.min(1, (from - left) / (from - 3))) : 0);
      const s = Math.ceil(left);
      if (!on || s === last || s < 1 || s > (view.data?.kind === 'blitz' ? 3 : 5)) return;
      last = s;
      const mine = !!me && view.expected.includes(me) && !view.done.includes(me);
      if (role === 'tv' || mine) sound.sfx(s === 1 ? 'tickLast' : 'tick');
      if (mine) navigator.vibrate?.(20);
    };
    tick();
    const id = setInterval(tick, 100);
    return () => { clearInterval(id); sound.setTension(0); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound, key, view.deadline, done, me, role, serverTime, view.done]);

  return { sound, talk };
}
