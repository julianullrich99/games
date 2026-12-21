import { useEffect } from 'react';

/**
 * Keeps the screen on while `on` (the TV always, phones while in a room). Browsers drop the
 * lock when the page is hidden, so it is taken again when the page comes back. Without the
 * Wake Lock API (older browsers) this does nothing.
 */
export function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const take = async () => {
      if (stopped || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch { /* denied (battery saver, not allowed): the screen may sleep */ }
    };
    const onVisible = () => void take();
    void take();
    document.addEventListener('visibilitychange', onVisible);
    // Some browsers only grant it after a tap
    window.addEventListener('pointerdown', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', onVisible);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
