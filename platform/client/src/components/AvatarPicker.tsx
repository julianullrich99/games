import { Suspense, lazy, useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, avatarArt } from '@games/shared';
import { Avatar } from '@games/ui';
import { useI18n } from '../i18n';
import { Icon } from './icons';

const SelfieCam = lazy(() => import('./SelfieCam'));

/** Grid of characters to pick from, or a selfie with a filter (handed over as a data URL) */
export function AvatarPicker({ value, onPick, onSelfie, label }: {
  value: string | null; onPick: (avatar: string) => void; onSelfie: (dataUrl: string) => void; label: string;
}) {
  const { t } = useI18n();
  const [camera, setCamera] = useState(false);
  const own = !!value && !AVATARS.includes(value) && !!avatarArt(value);
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={`flex items-center gap-3 rounded-2xl p-3 text-left text-ink shadow-hard-sm transition active:translate-y-[2px] ${own ? 'bg-accent' : 'bg-[#ffe9a8]'}`} onClick={() => setCamera(true)}>
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-coral text-white">
          {own ? <Avatar name="" avatar={value} size={48} /> : <Icon name="camera" size={26} />}
        </span>
        <span>
          <span className="block font-display text-lg leading-tight">{t(own ? 'selfie_new' : 'selfie_offer')}</span>
          <span className="block text-sm font-semibold text-ink/75">{t('selfie_offer_hint')}</span>
        </span>
      </button>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-2 sm:grid-cols-9">
        {AVATARS.map(a => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={a === value}
            className={`flex aspect-square items-center justify-center rounded-2xl p-0.5 transition ${a === value ? 'scale-110 bg-accent ring-[3px] ring-ink' : 'hover:scale-105'}`}
            onClick={() => onPick(a)}
          >
            <Avatar name="" avatar={a} size={44} />
          </button>
        ))}
      </div>
      {/* Outside of the torn paper: a clip-path would cut the full screen */}
      {camera && createPortal(
        <Suspense fallback={<div className="fixed inset-0 z-[60] bg-[#2c0c1c]" />}>
          <SelfieCam onClose={() => setCamera(false)} onDone={url => { setCamera(false); onSelfie(url); }} />
        </Suspense>, document.body)}
    </div>
  );
}
