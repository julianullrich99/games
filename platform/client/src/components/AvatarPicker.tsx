import { AVATARS } from '@games/shared';

/** Grid of avatars to pick from */
export function AvatarPicker({ value, onPick, label }: { value: string | null; onPick: (avatar: string) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
      {AVATARS.map(a => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={a === value}
          className={`flex h-11 items-center justify-center rounded-xl text-2xl transition ${a === value ? 'bg-accent/30 ring-2 ring-accent' : 'bg-night-600 hover:bg-night-500'}`}
          onClick={() => onPick(a)}
        >
          {a}
        </button>
      ))}
    </div>
  );
}
