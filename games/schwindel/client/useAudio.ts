import { useEffect, useRef, useState } from 'react';
import type { GameAudio } from '@games/shared';
import { ACTIVE_PHASES, type SwView } from '../shared/types';
import type { Props } from './parts';
import { NoirSound, type Mood, type Sfx } from './sound';

/*
 * Phase → music mood and effects. One device plays the show: the TV, or (without a TV) the
 * chosen phone. Every phone has its own small sounds.
 */

let shared: { audio: GameAudio; sound: NoirSound } | null = null;
function soundFor(audio: GameAudio): NoirSound {
  if (shared?.audio !== audio) shared = { audio, sound: new NoirSound(audio) };
  return shared!.sound;
}

function moodOf(v: SwView): Mood {
  switch (v.phase) {
    case 'speak': case 'talk': return 'low';
    case 'secret': case 'write': case 'prep': return 'sneak';
    case 'vote': case 'hotseat': case 'guess': return 'tension';
    case 'reveal': return v.data?.kind === 'clueless' && v.beat === 2 ? 'lounge' : v.data?.kind === 'lies' && v.beat === 2 ? 'lounge' : v.data?.kind === 'expert' && v.beat > 0 ? 'lounge' : 'hold';
    case 'awards': case 'podium': case 'over': return 'swing';
    case 'explain': return 'calm';
    default: return 'lounge';
  }
}

/** Effects when a moment starts: [effect, delay in ms] */
function effectsOf(v: SwView, beforePhase: string): Array<[Sfx, number]> {
  const d = v.data;
  switch (v.phase) {
    case 'opening': return [['title', 300]];
    case 'roundIntro': return [['wipe', 0], ['case', 250]];
    case 'explain': return v.beat === 0 ? [['wipe', 0], ['step', 450]] : [['step', 0]];
    case 'secret': return [['wipe', 0]];
    case 'speak': return [['spot', 0]];
    case 'vote': return [['wipe', 0]];
    case 'write': return [['wipe', 0], ['typewriter', 500]];
    case 'hotseat': return [['wipe', 0], ['card', 900], ['card', 2000], ['card', 3100]];
    case 'prep': return [['wipe', 0], ['hit', 900]];
    case 'talk': return beforePhase === 'talk' ? [['gong', 0], ['spot', 700]] : [['wipe', 0], ['spot', 500]];
    case 'guess': return [['wipe', 0]];
    case 'verdict': {
      const right = d?.kind === 'clueless' && d.guesses && d.word && Object.values(d.guesses).includes(d.word);
      return [['wipe', 0], ['bigStamp', 900], ...(d?.kind === 'clueless' && d.caught?.length ? [[right ? 'right' : 'wrong', 1600] as [Sfx, number]] : [])];
    }
    case 'reveal':
      if (d?.kind === 'clueless') {
        if (v.beat === 0) return [['wipe', 0], ['drumroll', 1800]];
        if (v.beat === 1) return [['spot', 0], ['stamp', 700]];
        return [['hit', 0], [d.caught?.length ? 'caught' : 'escaped', 500]];
      }
      if (d?.kind === 'lies') return v.beat === 0 ? [['drumroll', 600]] : v.beat === 1 ? [['stamp', 0]] : v.beat === 2 ? [['bigStamp', 0], ['points', 1500]] : [];
      if (d?.kind === 'expert') {
        if (v.beat === 0) return [['wipe', 0], ['drumroll', 1200]];
        if (v.beat === 1) return [['bigStamp', 300]];
        const words = d.desks[v.beat - 2]?.words ?? [];
        return [['wipe', 0], ...words.flatMap((w, i): Array<[Sfx, number]> => [['flip', 1000 + i * 1100], [w.said && !w.by.length ? 'right' : 'stamp', 1300 + i * 1100]])];
      }
      return [];
    case 'standings': return [['wipe', 0], ['points', 1300], ['card', 2300]];
    case 'awards': return [['wipe', 0], ['card', 700], ['card', 1300], ['card', 1900], ['card', 2500]];
    case 'podium': return v.beat === 2 ? [['champion', 100]] : [['place', 100]];
    default: return [];
  }
}

/** Subtitles on the clock, for a TV that doesn't play the voice (muted before the first tap, phones mode) */
const subtitles = {
  listeners: new Set<(text: string | null) => void>(),
  until: 0,
  timers: [] as ReturnType<typeof setTimeout>[],
  push(text: string, delayMs: number, ms: number) {
    const start = Math.max(Date.now() + delayMs, this.until);
    this.until = start + ms + 200;
    const end = this.until;
    const emit = (v: string | null) => { for (const fn of this.listeners) fn(v); };
    this.timers.push(setTimeout(() => emit(text), start - Date.now()), setTimeout(() => { if (this.until === end) emit(null); }, end - Date.now()));
  },
  clear() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.until = 0;
    for (const fn of this.listeners) fn(null);
  },
};

/** What Ronny says right now (null: silent) */
export function useTalk(sound: NoirSound): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const off = sound.onTalk(setText);
    subtitles.listeners.add(setText);
    return () => { off(); subtitles.listeners.delete(setText); };
  }, [sound]);
  return text;
}

export function useAudio(props: Props, role: 'tv' | 'phone'): NoirSound {
  const { view, audio, serverTime, me, onCue } = props;
  const sound = soundFor(audio);
  const plays = role === 'tv' ? view.screenMode === 'screen' : view.screenMode === 'phones' && !!me && view.musicBy === me;

  // Before the cue subscription, so cues that waited for this view find a device that plays
  useEffect(() => sound.setPlays(plays), [sound, plays]);
  useEffect(() => sound.attach(role === 'phone'), [sound, role]);
  useEffect(() => sound.setPaused(!!view.paused), [sound, view.paused]);

  useEffect(() => onCue((cue, delayMs) => {
    if (cue.kind === 'hush') { sound.hush(); subtitles.clear(); return; }
    if (cue.kind !== 'say') return;
    const { file, text, ms } = (cue.data ?? {}) as { file?: unknown; text?: unknown; ms?: unknown };
    if (typeof file !== 'string' || typeof text !== 'string' || !/^[a-f0-9]{40}(-[a-f0-9]{10})?\.mp3$/.test(file)) return;
    const played = sound.say(`/api/games/schwindel/voice/${file}`, delayMs, text);
    if (!played && role === 'tv') subtitles.push(text, delayMs, typeof ms === 'number' ? ms : 400 + text.length * 60);
  }), [sound, onCue, role]);

  useEffect(() => sound.setMood(moodOf(view)), [sound, view]);

  // Effects on every new moment
  const key = `${view.round}:${view.phase}:${view.beat}`;
  const last = useRef<{ key: string; phase: string } | null>(null);
  useEffect(() => {
    const before = last.current;
    last.current = { key, phase: view.phase };
    if (before?.key === key) return;
    // Joined in the middle: no effect for a moment that started long ago
    if (!before && view.phase !== 'opening') return;
    for (const [id, delay] of effectsOf(view, before?.phase ?? '')) sound.sfx(id, delay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The last seconds tick: on the TV, and on the phones of those who still have something to do
  useEffect(() => {
    sound.setUrgent(false);
    if (!ACTIVE_PHASES.includes(view.phase) || view.paused || view.deadline === null) return;
    const mine = role === 'phone' && !!me && view.expected.includes(me) && !view.done.includes(me);
    if (!mine && !plays) return;
    let lastSecond = 99;
    const id = setInterval(() => {
      const s = Math.ceil((view.deadline! - serverTime()) / 1000);
      if (plays && !['speak', 'talk', 'secret'].includes(view.phase)) sound.setUrgent(s <= 10);
      if (s === lastSecond || s < 1 || s > 5) return;
      lastSecond = s;
      sound.ui(s === 1 ? 'tickLast' : 'tick');
      if (mine) navigator.vibrate?.(12);
    }, 120);
    return () => clearInterval(id);
  }, [sound, view.phase, view.paused, view.deadline, view.expected, view.done, me, role, plays, serverTime]);

  return sound;
}
