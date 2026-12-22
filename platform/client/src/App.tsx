import { useEffect, useState } from 'react';
import { EntryPage } from './components/EntryPage';
import { RoomScreen } from './components/RoomScreen';
import { TvScreen } from './components/TvScreen';
import { useI18n } from './i18n';
import { lastRoom, roomClient, savedName } from './socket/roomClient';
import { useRoom } from './socket/useRoom';
import { useWakeLock } from './useWakeLock';

const params = new URLSearchParams(window.location.search);
const tvCode = params.get('tv')?.toUpperCase() ?? null;
const joinCode = params.get('join')?.toUpperCase() ?? null;

// The big screen always moves, whatever the device says about reduced motion (index.css)
if (tvCode) document.documentElement.classList.add('is-tv');

/** Drop ?tv= / ?join= from the address bar once used, so a reload does not repeat it */
function clearParams() {
  if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
}

export default function App() {
  const snap = useRoom();
  const { t } = useI18n();
  // Keep the screen on: the TV always, phones while in a room
  useWakeLock(snap.mode === 'tv' || (snap.mode === 'player' && !!snap.room));
  // A scanned QR code (?join=) goes straight into the room when we know the player's name
  const quickJoin = !!joinCode && !!savedName().trim() && joinCode !== lastRoom()?.code;
  const [booting, setBooting] = useState(() => !!tvCode || quickJoin || (!!lastRoom() && (!joinCode || joinCode === lastRoom()!.code)));

  useEffect(() => {
    if (tvCode) {
      void roomClient.observe(tvCode).finally(() => setBooting(false));
      return;
    }
    if (quickJoin) {
      void roomClient.join(joinCode!, savedName().trim()).then(res => {
        setBooting(false);
        // Didn't work (room gone, full): the entry page shows the code to try again
        if (res.ok) clearParams();
      });
      return;
    }
    const saved = lastRoom();
    if (saved && (!joinCode || joinCode === saved.code)) {
      // Reload / came back: straight back into our seats
      void roomClient.join(saved.code, saved.seats[0].name).finally(() => {
        setBooting(false);
        clearParams();
      });
    }
  }, []);

  if (snap.mode === 'tv') return <TvScreen code={tvCode ?? ''} />;
  if (snap.mode === 'player' && snap.room) return <RoomScreen />;
  if (booting || snap.mode === 'player') {
    return <div className="flex h-full items-center justify-center text-ink/60">{t('connecting')}</div>;
  }
  return <EntryPage initialCode={joinCode ?? ''} onEntered={clearParams} />;
}
