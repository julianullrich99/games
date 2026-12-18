import { useState, type FormEvent } from 'react';
import { LanguageSwitcher, useI18n } from '../i18n';
import { lastRoom, roomClient, saveName, savedName } from '../socket/roomClient';
import { useRoom } from '../socket/useRoom';

export function EntryPage({ initialCode, onEntered }: { initialCode: string; onEntered: () => void }) {
  const { t, tError } = useI18n();
  const snap = useRoom();
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(initialCode);
  const [tvCode, setTvCode] = useState('');
  const [error, setError] = useState<string | null>(snap.exitReason ? t(snap.exitReason) : null);
  const [busy, setBusy] = useState(false);
  const saved = lastRoom();

  async function run(fn: () => Promise<{ ok: boolean; code?: string; params?: Record<string, string | number> }>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (res.ok) onEntered();
    else setError(tError(res.code ?? 'internal_error', res.params));
  }

  const needName = () => {
    if (name.trim()) {
      saveName(name.trim());
      return false;
    }
    setError(t('invalid_name'));
    return true;
  };

  const join = (e: FormEvent) => {
    e.preventDefault();
    if (needName() || !code.trim()) return;
    void run(() => roomClient.join(code.trim().toUpperCase(), name.trim()));
  };

  const create = () => {
    if (needName()) return;
    void run(() => roomClient.create(name.trim()));
  };

  const openTv = (e: FormEvent) => {
    e.preventDefault();
    if (!tvCode.trim()) return;
    window.location.href = `/?tv=${encodeURIComponent(tvCode.trim().toUpperCase())}`;
  };

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col gap-5 px-4 py-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">🎲 {t('app_name')}</h1>
          <p className="mt-1 text-white/60">{t('tagline')}</p>
        </div>
        <LanguageSwitcher />
      </header>

      {error && <div className="rounded-xl bg-coral/20 px-4 py-3 text-coral">{error}</div>}

      <div className="card">
        <label className="label" htmlFor="name">{t('your_name')}</label>
        <input
          id="name"
          className="input"
          value={name}
          maxLength={20}
          autoComplete="nickname"
          placeholder={t('name_placeholder')}
          onChange={e => setName(e.target.value)}
        />
      </div>

      <button className="btn-primary w-full py-4 text-lg" disabled={busy} onClick={create}>
        ✨ {t('create_lobby')}
      </button>

      {saved && (
        <button className="btn-ghost w-full" disabled={busy} onClick={() => void run(() => roomClient.join(saved.code, saved.seats[0].name))}>
          ↩ {t('rejoin', { code: saved.code })}
        </button>
      )}

      <form className="card" onSubmit={join}>
        <h2 className="mb-3 text-lg font-bold">{t('join_title')}</h2>
        <div className="flex gap-2">
          <input
            className="input font-mono uppercase tracking-[0.3em]"
            value={code}
            maxLength={4}
            placeholder="ABCD"
            aria-label={t('room_code')}
            autoCapitalize="characters"
            onChange={e => setCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase())}
          />
          <button className="btn-primary shrink-0" disabled={busy || code.length !== 4}>{t('join')}</button>
        </div>
      </form>

      <form className="card" onSubmit={openTv}>
        <h2 className="text-lg font-bold">📺 {t('tv_title')}</h2>
        <p className="mb-3 text-sm text-white/60">{t('tv_hint')}</p>
        <div className="flex gap-2">
          <input
            className="input font-mono uppercase tracking-[0.3em]"
            value={tvCode}
            maxLength={4}
            placeholder="ABCD"
            aria-label={t('room_code')}
            onChange={e => setTvCode(e.target.value.replace(/[^a-z]/gi, '').toUpperCase())}
          />
          <button className="btn-ghost shrink-0" disabled={tvCode.length !== 4}>{t('open_tv')}</button>
        </div>
      </form>
    </div>
  );
}
