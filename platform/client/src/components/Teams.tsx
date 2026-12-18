import { useState, type FormEvent } from 'react';
import type { RoomInfo } from '@games/shared';
import { Avatar } from '@games/ui';
import { useI18n } from '../i18n';
import { roomClient, type Seat } from '../socket/roomClient';

type Check = (res: { ok: boolean; code?: string; params?: Record<string, string | number> }) => boolean;

/** Team building in the lobby: everyone on this device picks or opens a team */
export function Teams({ room, seats, check }: { room: RoomInfo; seats: Seat[]; check: Check }) {
  const { t } = useI18n();
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const name = (id: string) => room.players.find(p => p.id === id)?.name ?? '?';
  const teamOf = (id: string) => room.teams.find(team => team.playerIds.includes(id))?.id ?? null;
  const withoutTeam = room.players.filter(p => !teamOf(p.id));

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!creatingFor || !teamName.trim()) return;
    if (check(await roomClient.teamCreate(creatingFor, teamName.trim()))) {
      setCreatingFor(null);
      setTeamName('');
    }
  };

  return (
    <section className="card">
      <h2 className="font-bold">{t('teams')}</h2>
      <p className="mb-3 text-sm text-white/50">{t('teams_hint')}</p>

      {room.teams.length > 0 && (
        <ul className="mb-3 grid gap-2 sm:grid-cols-2">
          {room.teams.map(team => (
            <li key={team.id} className="rounded-xl bg-night-700 p-3">
              <div className="mb-2 font-bold">{team.name}</div>
              <div className="flex flex-wrap gap-1.5">
                {team.playerIds.map(id => (
                  <span key={id} className="flex items-center gap-1.5 rounded-full bg-night-600 py-0.5 pl-0.5 pr-2.5 text-sm">
                    <Avatar name={name(id)} avatar={room.players.find(p => p.id === id)?.avatar} size={22} /> {name(id)}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {room.teams.length > 0 && withoutTeam.length > 0 && (
        <p className="mb-3 text-sm text-white/50">{t('without_team', { names: withoutTeam.map(p => p.name).join(', ') })}</p>
      )}

      <div className="space-y-3 border-t border-night-600 pt-3">
        {seats.map(seat => {
          const mine = teamOf(seat.id);
          return (
            <div key={seat.id}>
              <div className="mb-1.5 text-sm text-white/60">{seats.length > 1 ? t('team_for', { name: seat.name }) : t('your_team')}</div>
              <div className="flex flex-wrap gap-2">
                {room.teams.map(team => (
                  <button
                    key={team.id}
                    className={`btn-small btn ${mine === team.id ? 'bg-accent text-night-950' : 'bg-night-700'}`}
                    onClick={() => void roomClient.teamJoin(seat.id, team.id).then(check)}
                  >
                    {team.name}
                  </button>
                ))}
                <button className="btn-small btn bg-night-700" onClick={() => { setCreatingFor(seat.id); setTeamName(''); }}>
                  ＋ {t('new_team')}
                </button>
                {mine && (
                  <button className="btn-small btn bg-night-800 text-white/60" onClick={() => void roomClient.teamLeave(seat.id).then(check)}>
                    {t('leave_team')}
                  </button>
                )}
              </div>
              {creatingFor === seat.id && (
                <form className="mt-2 flex gap-2" onSubmit={e => void create(e)}>
                  <input
                    className="input py-2 text-base"
                    autoFocus
                    maxLength={20}
                    value={teamName}
                    placeholder={t('team_name')}
                    onChange={e => setTeamName(e.target.value)}
                  />
                  <button className="btn-primary shrink-0" disabled={!teamName.trim()}>{t('add')}</button>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
