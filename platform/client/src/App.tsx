import { useEffect, useState } from 'react';
import { EntryPage } from './components/EntryPage';
import { RoomScreen } from './components/RoomScreen';
import { TvScreen } from './components/TvScreen';
import { useI18n } from './i18n';
import { lastRoom, roomClient } from './socket/roomClient';
import { useRoom } from './socket/useRoom';

const params = new URLSearchParams(window.location.search);
const tvCode = params.get('tv')?.toUpperCase() ?? null;
const joinCode = params.get('join')?.toUpperCase() ?? null;

/** Drop ?tv= / ?join= from the address bar once used, so a reload does not repeat it */
function clearParams() {
  if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
}

export default function App() {
  const snap = useRoom();
  const { t } = useI18n();
  const [booting, setBooting] = useState(() => !!tvCode || (!!lastRoom() && (!joinCode || joinCode === lastRoom()!.code)));

  useEffect(() => {
    if (tvCode) {
      void roomClient.observe(tvCode).finally(() => setBooting(false));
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
    return <div className="flex h-full items-center justify-center text-white/60">{t('connecting')}</div>;
  }
  return <EntryPage initialCode={joinCode ?? ''} onEntered={clearParams} />;
}
