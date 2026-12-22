import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { spokenExplain } from '../shared/explain';
import { DoneChips, EndScreen, RoundLine, Scoreboard, Timer, lastPoints, roundType, useNow, type Props } from './parts';
import { ShowStage, useShowBody } from './show';
import { LateProvider, useLateStart } from './sync';
import { Host } from '@games/ui';
import { useShowAudio, useTalk } from './useShowAudio';

/** The big screen: the show itself. Music and jingles play here (screen mode). */
export default function Tv(props: Props) {
  const { view, players, t, serverTime } = props;
  const sound = useShowAudio(props, 'tv');
  const talk = useTalk(sound);
  const now = useNow(serverTime);
  const root = useRef<HTMLDivElement>(null);
  const late = useLateStart(view, serverTime, root);
  const type = roundType(view);
  const moderator = (
    <Moderator
      text={talk}
      // No subtitle for what already stands big on the screen: the explanation's cards, the question
      silent={!!talk && (view.phase === 'roundIntro' ? !!type && talk === spokenExplain(type) : questionOnScreen(props) === talk)}
      // Scenes that need the middle: the bubble stands above Ronny, in the left margin
      slim={view.phase === 'over' || view.phase === 'standings' || (type === 'mostLikely' && ['reveal', 'result'].includes(view.phase))}
      up={view.phase === 'over'}
    />
  );
  const show = (scene: ReactNode, className: string) => (
    <LateProvider value={late}>
      <div ref={root} className={`sr sr-tv sr-on-dark flex flex-col ${className}`}>
        {scene}
        {moderator}
        {!late && <Wipe view={view} />}
      </div>
    </LateProvider>
  );
  useShowBody(view);

  if (view.phase === 'over') {
    return show(<EndScreen view={view} players={players} t={t} big />, 'gap-6');
  }

  return show(
    <>
      <div className="flex items-center justify-between gap-6">
        <RoundLine view={view} t={t} big />
        <Timer view={view} now={now} t={t} big />
      </div>
      {view.paused?.reason === 'players' && <div className="sr-card px-6 py-4 text-2xl" style={{ background: 'rgba(239,91,76,0.18)' }}>{t('paused_players')}</div>}
      <ShowStage view={view} players={players} t={t} now={now} big />
      {['input', 'vote', 'whoWroteIt'].includes(view.phase) && <DoneChips view={view} players={players} t={t} big />}
      {/* Scores between two passes only: a round ends with the standings (or the finale) */}
      {view.phase === 'authors' && view.step < view.steps - 1 && view.players.length <= 12 && <Scoreboard view={view} players={players} t={t} big delta={lastPoints(view)} />}
    </>,
    'flex-1 gap-4',
  );
}

/** The question the scene shows in big letters, as Ronny reads it */
function questionOnScreen({ view, t }: Props): string | null {
  const d = view.data;
  if (d?.kind === 'duel') return d.current?.text ?? null;
  if (d?.kind === 'mostLikely') return t('most_likely_q', { text: d.text });
  return d?.kind === 'herd' ? d.text : null;
}

/** The host in the corner: moves the mouth and shows what the voice says as a subtitle */
function Moderator({ text, silent, slim, up }: { text: string | null; silent: boolean; slim: boolean; up: boolean }) {
  // Outside the scene, which the platform may shrink: always in the corner of the screen
  return createPortal(
    <div className={`sr sr-tv sr-host ${slim ? 'slim' : ''} ${up ? 'up' : ''}`} aria-live="polite">
      {/* Only on screen while talking, so it never sits on top of lists */}
      <div className={`sr-host-body ${text ? 'in' : ''}`}>
        <Host talking={!!text} className="h-full w-full drop-shadow-[0_6px_0_rgba(0,0,0,0.35)]" />
      </div>
      {text && !silent && <div key={text} className="sr-bubble sr-pop">{text}</div>}
    </div>,
    document.body,
  );
}

/** Comic panels sweep over the screen when the scenery changes: a new round, the standings, the finale */
function Wipe({ view }: { view: Props['view'] }) {
  if (!['roundIntro', 'standings', 'over'].includes(view.phase)) return null;
  return createPortal(<span key={`${view.round}:${view.phase}`} className="sr-wipe" aria-hidden><i /><i /><i /></span>, document.body);
}
