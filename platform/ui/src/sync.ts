import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/*
 * A screen that opens (or reloads) in the middle of a scene must not play it from the start.
 * `at` is the server time the current moment began. Only on the first mount, and only when that is
 * a while ago: the CSS animations on screen jump ahead by that time, and steps made with
 * useStep() come that much earlier. Afterwards everything runs normally.
 */
const LATE_MS = 700;
let lateMs = 0;

export function useLateSync(root: RefObject<HTMLElement | null>, at: number | undefined, serverTime: () => number): void {
  // Before the children render, so that their first timers see it
  const [late] = useState(() => {
    const ms = at ? serverTime() - at : 0;
    lateMs = ms > LATE_MS ? ms : 0;
    return lateMs;
  });
  const done = useRef(false);
  useLayoutEffect(() => {
    if (done.current || !late) return;
    done.current = true;
    for (const a of root.current?.getAnimations?.({ subtree: true }) ?? []) {
      try { a.currentTime = Number(a.currentTime ?? 0) + late; } catch { /* a scroll timeline or a detached element */ }
    }
  }, [root, late]);
  // Children's effects run before this one: their timers are set
  useEffect(() => { lateMs = 0; }, []);
}

/** Turns true `ms` after `key` changed (earlier on a screen that joined late): the steps inside one scene */
export function useStep(ms: number, key: unknown): boolean {
  const [done, setDone] = useState<unknown>(() => (lateMs >= ms ? key : undefined));
  useEffect(() => {
    const id = setTimeout(() => setDone(key), Math.max(0, ms - lateMs));
    return () => clearTimeout(id);
  }, [ms, key]);
  return done === key;
}
