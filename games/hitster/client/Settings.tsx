import { useEffect, useRef, useState } from 'react';
import type { GameSettingsProps, GameSettingsSummaryProps } from '@games/shared';
import { CARDS_TO_WIN, TURN_SECONDS_OPTIONS, type GameMode, type HitsterConfig, type PlaylistHit, type PreviewTrack } from '../shared/types';
import { PLAYLIST_SUGGESTIONS } from './playlistSuggestions';
import { IconExternal, YearPill } from './parts';
import { AudioPanel, useStable } from './spotify';
import './theme.css';

const MODES: GameMode[] = ['original', 'pro', 'expert', 'cooperative'];

export default function Settings({ config, onChange, readOnly, request: requestProp, t, lang }: GameSettingsProps<HitsterConfig>) {
  const request = useStable(requestProp);
  const [source, setSource] = useState(config.source);
  const [mock, setMock] = useState(false);
  const [preview, setPreview] = useState<PreviewTrack[] | 'loading' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setSource(config.source), [config.source]);
  useEffect(() => {
    void request<{ mock: boolean }>({ type: 'status' }).then(res => { if (res.ok) setMock(res.data.mock); });
  }, [request]);

  const save = async (next: HitsterConfig) => setError(await onChange(next));
  const saveSource = (value: string) => {
    if (value.trim() === config.source) return;
    setPreview(null);
    void save({ ...config, source: value.trim() });
  };
  const loadPreview = async () => {
    setPreview('loading');
    const res = await request<PreviewTrack[]>({ type: 'preview', source });
    if (res.ok) { setPreview(res.data); setError(null); } else { setPreview(null); setError(res.error); }
  };

  const section = 'flex flex-col gap-3 rounded-2xl p-4 hx-surface';
  const choice = (on: boolean) => ({ background: on ? 'rgba(255,79,163,0.14)' : 'var(--surface-2)', boxShadow: on ? 'inset 0 0 0 2px var(--pink)' : undefined });

  return (
    <div className="hx flex flex-col gap-4">
      {error && <div className="rounded-xl px-4 py-3 text-sm" style={{ background: 'rgba(255,107,107,0.15)', color: '#ff9b9b' }}>{error}</div>}
      {mock && <div className="rounded-xl px-4 py-3 text-sm hx-surface-2 hx-muted">{t('mock_hint')}</div>}

      <section className={section}>
        <h3 className="hx-display text-lg">{t('mode')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {MODES.map(m => (
            <button key={m} type="button" disabled={readOnly} aria-pressed={config.mode === m}
              className="flex min-h-[72px] flex-col items-start gap-1 rounded-xl p-3 text-left disabled:cursor-default" style={choice(config.mode === m)}
              onClick={() => void save({ ...config, mode: m })}>
              <span className="font-semibold">{t(`mode_${m}`)}</span>
              <span className="text-xs leading-snug hx-muted">{t(`mode_${m}_desc`)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={section}>
        <h3 className="hx-display text-lg">{t('source')}</h3>
        <p className="text-sm hx-muted">{t('source_hint')}</p>
        <SourcePicker
          value={source}
          readOnly={readOnly}
          search={!mock}
          request={request}
          t={t}
          onInput={setSource}
          onCommit={v => { setSource(v); saveSource(v); }}
        />
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            {['', '60s', '70s', '80s', '90s', '2000s', '2010s', 'Schlager', 'Neue Deutsche Welle'].map(s => (
              <button key={s || 'mixed'} type="button" className="hx-chip" style={{ ...choice(config.source === s), minHeight: 36 }}
                onClick={() => { setSource(s); saveSource(s); }}>
                {s || t('source_mixed')}
              </button>
            ))}
          </div>
        )}
        {!readOnly && (
          <button type="button" className="hx-btn hx-btn-secondary self-start" disabled={preview === 'loading'} onClick={() => void loadPreview()}>
            {preview === 'loading' ? t('preview_loading') : t('preview')}
          </button>
        )}
        {Array.isArray(preview) && (
          <div className="flex flex-col gap-2">
            <p className="text-sm hx-muted">{t('preview_count', { n: preview.length })} · {t('preview_spoiler')}</p>
            <ul className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
              {preview.map((p, i) => (
                <li key={i} className="flex items-center gap-3 rounded-xl px-3 py-2 hx-surface-2">
                  <YearPill year={p.year} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{p.title}</span>
                    <span className="block truncate text-xs hx-muted">{p.artist}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className={section}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="hx-display text-lg">{t('cards_to_win')}</h3>
          <div className="flex items-center gap-2">
            {!readOnly && <button type="button" className="hx-icon-btn text-xl" aria-label="−" disabled={config.cardsToWin <= CARDS_TO_WIN.min} onClick={() => void save({ ...config, cardsToWin: config.cardsToWin - 1 })}>−</button>}
            <span className="hx-display w-10 text-center text-2xl tabular-nums">{config.cardsToWin}</span>
            {!readOnly && <button type="button" className="hx-icon-btn text-xl" aria-label="+" disabled={config.cardsToWin >= CARDS_TO_WIN.max} onClick={() => void save({ ...config, cardsToWin: config.cardsToWin + 1 })}>+</button>}
          </div>
        </div>
        <h3 className="hx-display text-lg">{t('turn_seconds')}</h3>
        <div className="flex flex-wrap gap-2">
          {TURN_SECONDS_OPTIONS.map(s => (
            <button key={String(s)} type="button" disabled={readOnly} className="hx-chip" style={{ ...choice(config.turnSeconds === s), minHeight: 40, minWidth: 56, justifyContent: 'center' }}
              onClick={() => void save({ ...config, turnSeconds: s })}>
              {s === null ? t('no_limit') : `${s} s`}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <h3 className="hx-display text-lg">{t('tokens')}</h3>
          <div className="flex gap-2">
            {[true, false].map(on => (
              <button key={String(on)} type="button" disabled={readOnly} className="hx-chip" style={{ ...choice(config.tokensEnabled === on), minHeight: 40, minWidth: 56, justifyContent: 'center' }}
                onClick={() => void save({ ...config, tokensEnabled: on })}>
                {t(on ? 'tokens_on' : 'tokens_off')}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className={section}>
        <h3 className="hx-display text-lg">{t('audio')}</h3>
        <AudioPanel request={request} t={t} lang={lang} />
      </section>
    </div>
  );
}

export function SettingsSummary({ config, t }: GameSettingsSummaryProps<HitsterConfig>) {
  const source = /playlist\/[A-Za-z0-9]+/.test(config.source) ? t('source_playlist') : config.source || t('source_mixed');
  return <>{t('summary', { mode: t(`mode_${config.mode}`), cards: config.cardsToWin, source })}</>;
}

const PLAYLIST_URL = /playlist\/[A-Za-z0-9]+/;

/** Source field with a dropdown: label suggestions and Spotify playlists (search, with links) */
function SourcePicker({ value, readOnly, search, request, t, onInput, onCommit }: {
  value: string;
  readOnly: boolean;
  search: boolean;
  request: GameSettingsProps['request'];
  t: GameSettingsProps['t'];
  onInput: (v: string) => void;
  onCommit: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<PlaylistHit[] | 'loading' | null>(null);
  const [picked, setPicked] = useState<PlaylistHit | null>(null);
  const lastQuery = useRef('');
  const query = value.trim();
  const isUrl = PLAYLIST_URL.test(query);

  // Debounced playlist search while typing
  useEffect(() => {
    if (!open || !search || readOnly || isUrl || query.length < 3) { setHits(null); return; }
    const id = setTimeout(() => {
      lastQuery.current = query;
      setHits('loading');
      void request<PlaylistHit[]>({ type: 'search', query }).then(res => {
        if (lastQuery.current !== query) return;
        setHits(res.ok ? res.data : []);
      });
    }, 450);
    return () => clearTimeout(id);
  }, [open, search, readOnly, isUrl, query, request]);

  const q = query.toLowerCase();
  const suggestions = PLAYLIST_SUGGESTIONS.filter(s => !q || isUrl || s.toLowerCase().includes(q)).slice(0, q ? 8 : 12);
  const choose = (v: string, hit: PlaylistHit | null = null) => { setPicked(hit); setOpen(false); onCommit(v); };
  const shownName = picked && picked.url === value ? picked.name : null;

  return (
    <div className="relative">
      <input
        className="w-full rounded-xl px-4 py-3 outline-none focus:ring-2"
        style={{ background: 'var(--surface-2)', color: 'var(--fg)', '--tw-ring-color': 'var(--pink)' } as React.CSSProperties}
        placeholder={t('source_placeholder')}
        value={value}
        readOnly={readOnly}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        onFocus={() => !readOnly && setOpen(true)}
        onChange={e => { onInput(e.target.value); setOpen(true); }}
        onBlur={() => { setOpen(false); onCommit(value); }}
        onKeyDown={e => {
          if (e.key === 'Enter') { setOpen(false); onCommit(value); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {shownName && <div className="mt-1 truncate text-xs hx-muted">{t('source_playlist')}: {shownName}</div>}
      {open && !readOnly && (suggestions.length > 0 || hits) && (
        <div role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded-2xl p-2 shadow-2xl"
          style={{ background: 'var(--surface-3)' }}
          onMouseDown={e => e.preventDefault()}>
          {suggestions.length > 0 && (
            <>
              <div className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider hx-muted">{t('source_suggestions')}</div>
              <div className="flex flex-wrap gap-1.5 px-1 pb-2">
                {suggestions.map(s => (
                  <button key={s} type="button" role="option" aria-selected={s === value} className="hx-chip" style={{ background: 'var(--surface-2)', minHeight: 34 }} onClick={() => choose(s)}>{s}</button>
                ))}
              </div>
            </>
          )}
          {hits && (
            <>
              <div className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider hx-muted">{t('source_playlists')}</div>
              {hits === 'loading' && <div className="px-2 py-2 text-sm hx-muted">{t('source_searching')}</div>}
              {Array.isArray(hits) && hits.length === 0 && <div className="px-2 py-2 text-sm hx-muted">{t('source_no_hits')}</div>}
              {Array.isArray(hits) && hits.map(h => (
                <div key={h.id} role="option" aria-selected={h.url === value} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/5">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" style={{ minHeight: 48 }} onClick={() => choose(h.url, h)}>
                    {h.image
                      ? <img src={h.image} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" loading="lazy" />
                      : <span className="h-11 w-11 shrink-0 rounded-lg" style={{ background: 'var(--surface-2)' }} />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{h.name}</span>
                      <span className="block truncate text-xs hx-muted">{h.owner} · {t('source_tracks', { n: h.tracks })}</span>
                    </span>
                  </button>
                  <a href={h.url} target="_blank" rel="noopener noreferrer" className="hx-icon-btn shrink-0" style={{ width: 36, height: 36, background: 'transparent' }}
                    aria-label={t('source_open')} title={t('source_open')}>
                    <IconExternal />
                  </a>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
