import { useEffect, useRef, useState } from 'react';
import type { GameAudio } from '@games/shared';
import type { RoundType, SpruchView } from '../shared/types';
import { roundType, type Props } from './parts';
import { STANDINGS_AT, hasOvertaking } from './standings';
import { ShowSound, type JingleId, type TrackId } from './sound';

/*
 * Phase → music, layers and jingles (handover "Musik und Sounds", chapter 6).
 * Music and jingles come from one device only: the TV with a screen, or the chosen phone
 * without. Every phone plays its own small UI sounds (submit, vote, last-seconds ticks).
 */

const TRACK_OF: Record<RoundType, TrackId> = { herd: 'herd', duel: 'duel', bluff: 'bluff', mostLikely: 'finale' };
const ACTIVE = ['input', 'vote', 'whoWroteIt'];

let shared: { audio: GameAudio; sound: ShowSound } | null = null;
function soundFor(audio: GameAudio): ShowSound {
  if (!shared || shared.audio !== audio) shared = { audio, sound: new ShowSound(audio) };
  return shared.sound;
}

function trackFor(view: SpruchView): TrackId | null {
  if (view.phase === 'over') return 'results';
  if (view.phase === 'reveal') return 'reveal';
  const type = roundType(view);
  return type ? TRACK_OF[type] : null;
}

/** Jingle when a phase starts, from what the view shows */
function jingleOnEnter(view: SpruchView): JingleId | null {
  const d = view.data;
  switch (view.phase) {
    case 'roundIntro': return view.round === 0 ? 'title' : 'round_intro';
    case 'reveal': return d?.kind === 'bluff' ? null : 'reveal_whoosh';
    case 'standings': return 'reveal_whoosh';
    case 'authors': return 'reveal_hit';
    case 'over': return 'winner';
    case 'result':
      if (d?.kind === 'herd') {
        if (d.oddOneOut) return 'herd_alone';
        return d.groups && Math.max(0, ...d.groups.map(g => g.count)) > 1 ? 'herd_win' : null;
      }
      if (d?.kind === 'duel' && d.current) {
        if (d.current.sweep) return 'jackpot';
        return d.current.outcome === 'vote' && ((d.current.a.votes ?? 0) + (d.current.b.votes ?? 0)) > 0 ? 'duel_win' : null;
      }
      if (d?.kind === 'mostLikely') return d.leaders?.length ? 'crown' : null;
      return null;
    default:
      return null;
  }
}

/** Soft hits within a scene, [sound, ms after its start]: Ronny may talk at the same time */
function laterHits(view: SpruchView): Array<[JingleId, number]> {
  if (view.phase === 'vote' && view.data?.kind === 'duel') return [['vs', 950]];
  if (view.phase !== 'standings') return [];
  return [
    ['count', STANDINGS_AT.count],
    ...(hasOvertaking(view) ? [['overtake', STANDINGS_AT.move] as [JingleId, number]] : []),
    ['lead', STANDINGS_AT.lead],
  ];
}

const allDone = (view: SpruchView) => view.expected.length > 0 && view.expected.every(id => view.done.includes(id));

/** Subtitles on the clock, for a TV that doesn't play the voice (muted, phones mode) */
const subtitles = {
  listeners: new Set<(text: string | null) => void>(),
  until: 0,
  timers: [] as ReturnType<typeof setTimeout>[],
  push(text: string, delayMs: number, ms: number) {
    const start = Math.max(Date.now() + delayMs, this.until);
    this.until = start + ms + 600;
    const emit = (v: string | null) => { for (const fn of this.listeners) fn(v); };
    this.timers.push(setTimeout(() => emit(text), start - Date.now()));
    const end = this.until;
    this.timers.push(setTimeout(() => { if (this.until === end) emit(null); }, end - Date.now()));
  },
};

/** What the moderator says right now (null: silent), from the voice or the clock */
export function useTalk(sound: ShowSound): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const offVoice = sound.onTalk(setText);
    subtitles.listeners.add(setText);
    return () => { offVoice(); subtitles.listeners.delete(setText); };
  }, [sound]);
  return text;
}

export function useShowAudio(props: Props, role: 'tv' | 'phone'): ShowSound {
  const { view, audio, serverTime, me } = props;
  const sound = soundFor(audio);

  useEffect(() => sound.attach(role === 'phone'), [sound, role]);

  const plays = role === 'tv'
    ? view.screenMode === 'screen'
    : view.screenMode === 'phones' && !!me && view.musicBy === me;
  useEffect(() => sound.setMusic(plays), [sound, plays]);
  useEffect(() => sound.setPaused(!!view.paused), [sound, view.paused]);

  // The moderator: clips the server announces as 'say' cues
  useEffect(() => props.onCue((cue, delayMs) => {
    // The host skipped ahead: the moderator stops mid-sentence
    if (cue.kind === 'hush') { sound.hush(); return; }
    if (cue.kind !== 'say') return;
    const { file, text, ms } = (cue.data ?? {}) as { file?: unknown; text?: unknown; ms?: unknown };
    const line = typeof text === 'string' ? text : '';
    const played = typeof file === 'string' && /^[a-f0-9]{40}(-[a-f0-9]{10})?\.(wav|mp3)$/.test(file)
      && sound.say(`/api/games/spruchreif/voice/${file}`, delayMs, line);
    // No sound on this device: the subtitles still run on the clock
    if (!played && role === 'tv' && line) subtitles.push(line, delayMs, typeof ms === 'number' ? ms : 400 + line.length * 60);
  }), [sound, props.onCue, role]);

  const track = trackFor(view);
  useEffect(() => sound.setTrack(track), [sound, track]);

  // Jingles on phase changes
  const key = `${view.round}:${view.step}:${view.phase}:${view.data?.kind === 'duel' ? `${view.data.current?.duelId}:${view.data.who?.index}` : ''}`;
  const prev = useRef<{ key: string; phase: string; allDone: boolean } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = { key, phase: view.phase, allDone: allDone(view) };
    if (!before || before.key === key) return;
    // Time ran out on someone (not everyone was done)
    if (ACTIVE.includes(before.phase) && !before.allDone && !view.paused) sound.jingle('time_up');
    const j = jingleOnEnter(view);
    if (j) sound.jingle(j);
    const ids = laterHits(view).map(([id, ms]) => setTimeout(() => sound.jingle(id), ms));
    return () => ids.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Everyone's in early
  const done = allDone(view);
  useEffect(() => {
    if (done && ACTIVE.includes(view.phase) && prev.current?.key === key) {
      prev.current.allDone = true;
      sound.jingle('all_in');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  // Bluff reveal: one jingle per uncovered option
  const revealed = view.data?.kind === 'bluff' && view.phase === 'reveal' ? view.data.revealed : 0;
  useEffect(() => {
    if (!revealed || view.data?.kind !== 'bluff' || !view.data.options) return;
    const shown = view.data.options.filter(o => o.truth !== null);
    const last = shown[shown.length - 1];
    sound.jingle('reveal_whoosh');
    if (!last) return;
    const next: JingleId = last.truth ? 'truth' : (last.voters?.length ?? 0) > 0 && !last.decoy ? 'fooled' : 'reveal_hit';
    const id = setTimeout(() => sound.jingle(next), 550);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed]);

  // Layers and the last seconds
  useEffect(() => {
    let lastSecond = -1;
    const tick = () => {
      const active = ACTIVE.includes(view.phase) && !view.paused && view.deadline !== null;
      const left = view.deadline !== null ? (view.deadline - serverTime()) / 1000 : Infinity;
      sound.setLayers(active, active && left <= 10);
      if (!active) return;
      const s = Math.ceil(left);
      if (s !== lastSecond && s >= 1 && s <= 5) {
        lastSecond = s;
        const mine = role === 'phone' && !!me && view.expected.includes(me) && !view.done.includes(me);
        if (mine || (role === 'tv' && plays)) {
          sound.ui(s === 1 ? 'tick_last' : 'tick');
          if (mine) navigator.vibrate?.(15);
        }
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [sound, view.phase, view.paused, view.deadline, view.expected, view.done, me, role, plays, serverTime]);

  return sound;
}
