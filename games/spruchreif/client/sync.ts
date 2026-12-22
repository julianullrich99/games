import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { SpruchView } from '../shared/types';

/*
 * A screen that opens (or reloads) in the middle of a phase joins the running show instead of
 * playing its animations from the start: once, when it mounts, everything that moves is put
 * forward by the time the phase already runs. Later phases start together with everyone else.
 */

/** Less than this is just the way over the network */
const NOTICEABLE_MS = 350;

const beatOf = (view: SpruchView) => `${view.round}:${view.step}:${view.phase}:${view.phaseAt ?? ''}`;

/** How long the phase already ran when this screen opened, for the phase it opened in (else 0) */
export const Late = createContext(0);
export const LateProvider = Late.Provider;

export function useLateStart(view: SpruchView, serverTime: () => number, root: RefObject<HTMLElement | null>): number {
  const [first] = useState(() => {
    const ms = view.phaseAt === null || view.phaseAt === undefined ? 0 : serverTime() - view.phaseAt;
    return { beat: beatOf(view), ms: ms > NOTICEABLE_MS ? ms : 0 };
  });
  const done = useRef(false);
  useLayoutEffect(() => {
    if (done.current) return;
    done.current = true;
    if (!first.ms) return;
    // (delays count into currentTime, so staggered entrances keep their order)
    for (const a of root.current?.getAnimations?.({ subtree: true }) ?? []) a.currentTime = Number(a.currentTime ?? 0) + first.ms;
  }, [first, root]);
  return beatOf(view) === first.beat ? first.ms : 0;
}

/**
 * How many of the moments `at` (ms after the scene began, ascending) have passed. A screen that
 * came late starts at the right one.
 */
export function useMoments(at: readonly number[]): number {
  const late = useContext(Late);
  const [begin] = useState(() => Date.now() - late);
  const passed = () => at.filter(ms => Date.now() - begin >= ms).length;
  const [n, setN] = useState(passed);
  useEffect(() => {
    const ids = at.map((ms, i) => ({ ms, i })).filter(x => Date.now() - begin < x.ms)
      .map(x => setTimeout(() => setN(x.i + 1), x.ms - (Date.now() - begin)));
    return () => ids.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [begin]);
  return n;
}
