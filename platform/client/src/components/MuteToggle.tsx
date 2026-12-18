import { useEffect, useState } from 'react';
import { isMuted, onMutedChange, setMuted } from '../audio';
import { useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';

/** Sound on/off for this device only (e.g. phones stay quiet while the TV plays) */
export function MuteToggle({ big = false }: { big?: boolean }) {
  const { t } = useI18n();
  const [muted, setState] = useState(isMuted);
  useEffect(() => onMutedChange(setState), []);
  return (
    <button
      type="button"
      className={`btn-ghost ${big ? 'px-4 py-2 text-2xl' : 'btn-small'}`}
      aria-pressed={muted}
      title={muted ? t('sound_on') : t('sound_off')}
      onClick={() => {
        roomClient.log('audio', `device sound ${muted ? 'on' : 'off'}`);
        setMuted(!muted);
      }}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}
