import { AVATARS } from '@games/shared';
import { Avatar } from '@games/ui';

/** Grid of characters to pick from */
export function AvatarPicker({ value, onPick, label }: { value: string | null; onPick: (avatar: string) => void; label: string }) {
  return (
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
  );
}
