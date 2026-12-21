import { DoneChips, EndScreen, RoundLine, Scoreboard, Timer, lastPoints, useNow, type Props } from './parts';
import { ShowStage, useShowBody } from './show';
import { Host } from '@games/ui';
import { useShowAudio, useTalk } from './useShowAudio';

/** The big screen: the show itself. Music and jingles play here (screen mode). */
export default function Tv(props: Props) {
  const { view, players, t, serverTime } = props;
  const sound = useShowAudio(props, 'tv');
  const talk = useTalk(sound);
  const now = useNow(serverTime);
  const moderator = <Moderator text={talk} />;
  useShowBody(view);

  if (view.phase === 'over') {
    return (
      <div className="sr sr-on-dark flex flex-col gap-6">
        <EndScreen view={view} players={players} t={t} big />
        {moderator}
      </div>
    );
  }

  return (
    <div className="sr sr-on-dark flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-6">
        <RoundLine view={view} t={t} big />
        <Timer view={view} now={now} t={t} big />
      </div>
      {view.paused?.reason === 'players' && <div className="sr-card px-6 py-4 text-2xl" style={{ background: 'rgba(239,91,76,0.18)' }}>{t('paused_players')}</div>}
      <ShowStage view={view} players={players} t={t} now={now} big />
      {['input', 'vote', 'whoWroteIt'].includes(view.phase) && <DoneChips view={view} players={players} t={t} big />}
      {/* Scores between rounds only: the reveals keep the whole stage */}
      {((view.phase === 'result' && view.step === view.steps - 1 && roundIsNotDuel(view)) || (view.phase === 'authors' && view.players.length <= 12)) && <Scoreboard view={view} players={players} t={t} big delta={lastPoints(view)} />}
      {moderator}
    </div>
  );
}

/** The host in the corner: moves the mouth and shows what the voice says as a subtitle */
function Moderator({ text }: { text: string | null }) {
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-30 flex items-end gap-3" aria-live="polite">
      {/* Only on screen while talking, so it never sits on top of lists */}
      <div className={`shrink-0 transition-all duration-500 ${text ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'}`}>
        <Host talking={!!text} className="h-40 w-36 drop-shadow-[0_6px_0_rgba(0,0,0,0.35)]" />
      </div>
      {text && <div key={text} className="sr-bubble sr-pop mb-20 max-w-[46vw] text-3xl">{text}</div>}
    </div>
  );
}

/** A duel round ends with the authors overview (with its own scoreboard) */
function roundIsNotDuel(view: Props['view']): boolean {
  return view.rounds[view.round]?.type !== 'duel';
}
