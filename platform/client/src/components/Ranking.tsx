import type { GameResult, PlayerInfo } from '@games/shared';
import { Avatar, Confetti } from '@games/ui';
import { useI18n } from '../i18n';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Ranking({ result, players, big = false }: { result: GameResult; players: PlayerInfo[]; big?: boolean }) {
  const { t } = useI18n();
  const name = (id: string) => players.find(p => p.id === id)?.name ?? '?';
  return (
    <div className="card">
      <Confetti />
      <h2 className={`mb-3 font-bold ${big ? 'text-4xl' : 'text-xl'}`}>{t('final_ranking')}</h2>
      <ol className="space-y-2">
        {result.ranking.map(r => (
          <li key={r.id} className={`flex items-center gap-3 rounded-xl bg-night-700 px-3 py-2 sm:px-4 ${big ? 'text-3xl' : 'text-lg'}`}>
            <span className="w-10 shrink-0 text-center">{MEDALS[r.place - 1] ?? t('place', { place: r.place })}</span>
            <Avatar name={name(r.id)} avatar={players.find(p => p.id === r.id)?.avatar} size={big ? 48 : 30} />
            <span className="min-w-0 flex-1 truncate font-semibold">{name(r.id)}</span>
            {r.score !== undefined && <span className="shrink-0 whitespace-nowrap text-ink/70">{t('points', { count: r.score })}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
