import { DoneChips, EndScreen, RoundLine, Scoreboard, Stage, Timer, lastPoints, useNow, type Props } from './parts';
import { useShowAudio } from './useShowAudio';

/** The big screen: the show itself. Music and jingles play here (screen mode). */
export default function Tv(props: Props) {
  const { view, players, t, serverTime } = props;
  useShowAudio(props, 'tv');
  const now = useNow(serverTime);

  if (view.phase === 'over') {
    return (
      <div className="sr flex flex-col gap-6">
        <EndScreen view={view} players={players} t={t} big />
      </div>
    );
  }

  return (
    <div className="sr flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-6">
        <RoundLine view={view} t={t} big />
        <Timer view={view} now={now} t={t} big />
      </div>
      {view.paused?.reason === 'players' && <div className="sr-card px-6 py-4 text-2xl" style={{ background: 'rgba(239,91,76,0.18)' }}>{t('paused_players')}</div>}
      <Stage view={view} players={players} t={t} now={now} big />
      {['input', 'vote', 'whoWroteIt'].includes(view.phase) && <DoneChips view={view} players={players} t={t} big />}
      {(view.phase === 'result' || view.phase === 'authors') && <Scoreboard view={view} players={players} t={t} big delta={lastPoints(view)} />}
    </div>
  );
}
