import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Lang, TFunction, TParams } from '@games/shared';
import { clientGames } from '../games';
import { de } from './de';
import { en } from './en';

export const LANGS: Lang[] = ['de', 'en'];
const STORAGE_KEY = 'games_lang';

/** Platform keys plus every game's keys as `<gameId>.<key>` */
const DICTS: Record<Lang, Record<string, string>> = { de: { ...de }, en: { ...en } };
for (const game of clientGames) {
  for (const lang of LANGS) {
    for (const [key, text] of Object.entries(game.messages[lang] ?? {})) DICTS[lang][`${game.id}.${key}`] = text;
  }
}

function readLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'de' || stored === 'en') return stored;
  } catch { /* storage blocked */ }
  return navigator.language?.toLowerCase().startsWith('de') === false ? 'en' : 'de';
}

function fill(text: string, params?: TParams): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** Look up `key` (or `<gameId>.<key>` first when a game is given). Unknown keys come back as-is. */
export function translate(lang: Lang, key: string, params?: TParams, gameId?: string): string {
  const dict = DICTS[lang];
  const text = (gameId && dict[`${gameId}.${key}`]) ?? dict[key] ?? DICTS.de[key];
  return text !== undefined ? fill(text, params) : key;
}

/** Translate an error code from the server */
export function translateError(lang: Lang, code: string, params?: TParams): string {
  const dict = DICTS[lang];
  return dict[code] !== undefined ? fill(dict[code], params) : fill(dict.unknown_error, { code });
}

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: TFunction;
  /** t bound to a game's namespace (falls back to platform keys) */
  gameT: (gameId: string) => TFunction;
  tError: (code: string, params?: TParams) => string;
}

const Ctx = createContext<I18n | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, 'app_name');
  }, [lang]);
  const setLang = useCallback((next: Lang) => {
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage blocked */ }
    setLangState(next);
  }, []);
  const value = useMemo<I18n>(() => ({
    lang,
    setLang,
    t: (key, params) => translate(lang, key, params),
    gameT: gameId => (key, params) => translate(lang, key, params, gameId),
    tError: (code, params) => translateError(lang, code, params),
  }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n outside LanguageProvider');
  return ctx;
}

export function LanguageSwitcher({ big = false }: { big?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div className="flex overflow-hidden rounded-lg bg-night-800 text-xs font-bold">
      {LANGS.map(l => (
        <button
          key={l}
          type="button"
          aria-pressed={l === lang}
          onClick={() => setLang(l)}
          className={`${big ? 'min-h-10 px-4 text-sm' : 'px-2 py-1'} uppercase ${l === lang ? 'bg-accent text-ink' : 'text-ink/60'}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
