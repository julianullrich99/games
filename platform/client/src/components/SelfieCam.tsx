import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { MAX_SELFIE_BYTES, SELFIE_DATA } from '@games/shared';
import { useI18n } from '../i18n';
import { roomClient } from '../socket/roomClient';
import { faceDetector, findFace, guessFace, mapFace, smoothFace, type Face, type Point } from '../selfie/face';
import { FILTERS, artUrl, drawFilter, filterReady, loadFilter, type SelfieFilter } from '../selfie/filters';
import { Icon } from './icons';

/*
 * The selfie booth: the camera as a mirror, always with a filter on the face. There is no way to
 * take a plain photo, and the camera picture stays on this device: only the finished square with
 * the filter drawn in is handed out.
 */

const VIEW = 480;
const OUT = 320;
/** Picture side in face widths: room for hats and beards */
const FRAME = 2.6;

type Status = 'starting' | 'live' | 'frozen' | 'blocked';

export default function SelfieCam({ onDone, onClose }: { onDone: (dataUrl: string) => void; onClose: () => void }) {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState<Status>('starting');
  const [detector, setDetector] = useState<FaceLandmarker | null | 'loading'>('loading');
  const [hasFace, setHasFace] = useState(false);
  const [filter, setFilter] = useState<SelfieFilter>(() => FILTERS[Math.floor(Math.random() * FILTERS.length)]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  /** The unfiltered picture the detection works on; never shown and never handed out */
  const raw = useRef(document.createElement('canvas'));
  const face = useRef<Face | null>(null);
  const seenAt = useRef(0);
  const frame = useRef<{ x: number; y: number; side: number } | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const live = useRef({ filter, detector, status });
  live.current = { filter, detector, status };

  const stopCamera = () => {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  };

  const startCamera = useCallback(async () => {
    setStatus('starting');
    setError(null);
    face.current = null;
    frame.current = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } } });
      if (!video.current) { media.getTracks().forEach(track => track.stop()); return; } // Closed meanwhile
      stopCamera();
      stream.current = media;
      video.current.srcObject = media;
      await video.current.play();
      setStatus('live');
    } catch (err) {
      roomClient.log('selfie', `camera: ${String(err)}`);
      setStatus(s => s === 'starting' ? 'blocked' : s);
    }
  }, []);

  useEffect(() => {
    let closed = false;
    void startCamera();
    void faceDetector().then(d => { if (!closed) setDetector(d); });
    root.current?.focus();
    return () => { closed = true; stopCamera(); };
  }, [startCamera]);

  useEffect(() => {
    let old = false;
    setReady(filterReady(filter));
    loadFilter(filter).then(() => { if (!old) setReady(true); }, () => { if (!old) setError(t('selfie_failed')); });
    // Only the strip: scrollIntoView would also push the page sideways
    const row = strip.current, chosen = row?.querySelector<HTMLElement>(`[data-id="${filter.id}"]`);
    if (row && chosen) row.scrollTo({ left: chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2, behavior: 'smooth' });
    return () => { old = true; };
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Picture, detection and filter, frame by frame
  useEffect(() => {
    let id = 0, shown = false, slow = 0, odd = false;
    const step = () => {
      id = requestAnimationFrame(step);
      const { status: st, detector: det, filter: f } = live.current;
      const v = video.current, out = canvas.current, src = raw.current;
      if (!out || (st !== 'live' && st !== 'frozen')) return;
      if (st === 'live') {
        if (!v || v.readyState < 2 || !v.videoWidth) return;
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        const w = Math.round(v.videoWidth * scale), h = Math.round(v.videoHeight * scale);
        if (src.width !== w || src.height !== h) { src.width = w; src.height = h; frame.current = null; face.current = null; }
        const c = src.getContext('2d', { willReadFrequently: true })!;
        c.setTransform(-1, 0, 0, 1, w, 0);
        c.drawImage(v, 0, 0, w, h);
        c.setTransform(1, 0, 0, 1, 0, 0);
        odd = !odd;
        // Slow phones detect on every second picture
        if (det && det !== 'loading' && !(slow > 30 && odd)) {
          const t0 = performance.now();
          const found = look(det, src);
          slow = slow * 0.9 + (performance.now() - t0) * 0.1;
          if (found) { face.current = smoothFace(face.current, found); seenAt.current = t0; }
          else if (t0 - seenAt.current > 500) face.current = null;
        }
      }
      if (det !== 'loading' && !!face.current !== shown) { shown = !!face.current; setHasFace(shown); }
      const now = face.current ?? guessFace(src.width, src.height);
      frame.current = follow(frame.current, now, src, st === 'live');
      paint(out, src, now, frame.current, f);
    };
    step();
    return () => cancelAnimationFrame(id);
  }, []);

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (!chosen) return;
    try {
      const url = URL.createObjectURL(chosen);
      const img = new Image();
      img.src = url;
      await img.decode();
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 960 / Math.max(img.naturalWidth, img.naturalHeight));
      const src = raw.current;
      src.width = Math.round(img.naturalWidth * scale);
      src.height = Math.round(img.naturalHeight * scale);
      src.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, src.width, src.height);
      stopCamera();
      face.current = null;
      frame.current = null;
      setStatus('frozen');
      const det = await faceDetector();
      if (det) {
        // The detector follows a face through a film: it gets the photo a few times
        for (let i = 0; i < 3; i++) face.current = look(det, src);
        frame.current = null;
        if (!face.current) setError(t('selfie_no_face'));
      }
    } catch (err) {
      roomClient.log('selfie', `photo: ${String(err)}`);
      setError(t('selfie_failed'));
    }
  };

  const done = () => {
    const out = canvas.current;
    if (!out || !ready) return;
    const small = document.createElement('canvas');
    small.width = small.height = OUT;
    const c = small.getContext('2d')!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(out, 0, 0, OUT, OUT);
    for (let q = 0.88; q > 0.3; q -= 0.08) {
      const url = small.toDataURL('image/jpeg', q);
      if (url.startsWith(SELFIE_DATA) && (url.length - SELFIE_DATA.length) * 0.75 < MAX_SELFIE_BYTES * 0.95) return onDone(url);
    }
    setError(t('selfie_failed'));
  };

  const roll = () => setFilter(f => { const rest = FILTERS.filter(x => x !== f); return rest[Math.floor(Math.random() * rest.length)]; });
  const loading = detector === 'loading';
  const canShoot = status === 'live' && ready && !loading && (hasFace || !detector);
  const hint = error ?? (status === 'live'
    ? loading ? t('selfie_loading') : !detector ? t('selfie_circle') : hasFace ? t(`selfie_ready`) : t('selfie_no_face')
    : status === 'frozen' ? t('selfie_change') : status === 'starting' ? t('selfie_camera') : '');

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('selfie')} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
      className="fixed inset-0 z-[60] flex flex-col items-center gap-3 overflow-y-auto overflow-x-hidden bg-[#2c0c1c] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-white outline-none">
      <div className="flex w-full max-w-md items-center">
        <h2 className="flex-1 text-2xl">{t('selfie')}</h2>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-full bg-white/15" aria-label={t('close')} onClick={onClose}><Icon name="close" /></button>
      </div>

      <div className="relative my-auto aspect-square w-full max-w-[min(26rem,52dvh)] shrink-0">
        <video ref={video} playsInline muted className="pointer-events-none absolute h-px w-px opacity-0" />
        <canvas ref={canvas} width={VIEW} height={VIEW} className={`h-full w-full rounded-full bg-black/40 shadow-[0_0_0_6px_#ffd84a,0_10px_30px_rgba(0,0,0,.5)] ${status === 'live' || status === 'frozen' ? '' : 'opacity-0'}`} />
        {(status === 'starting' || (status === 'live' && loading)) && (
          <span className="absolute inset-0 grid place-items-center"><span className="h-12 w-12 animate-spin rounded-full border-4 border-white/25 border-t-white" /></span>
        )}
        {status === 'blocked' && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 rounded-full bg-white/10 p-12 text-center">
            <Icon name="camera" size={44} />
            <p className="font-bold">{t('selfie_blocked')}</p>
          </div>
        )}
        {status === 'frozen' && <span key="flash" className="selfie-flash pointer-events-none absolute inset-0 rounded-full bg-white" />}
      </div>

      <p className="min-h-6 text-center font-bold" role="status">{hint}</p>

      {status !== 'blocked' && (
        <div ref={strip} role="radiogroup" aria-label={t('selfie_filter')} className="relative -mx-4 flex w-[calc(100%+2rem)] shrink-0 snap-x gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          {FILTERS.map(f => (
            <button key={f.id} type="button" role="radio" aria-checked={f === filter} data-id={f.id} onClick={() => setFilter(f)}
              className={`flex w-[5.4rem] shrink-0 snap-center flex-col items-center gap-1 rounded-2xl px-1 py-2 transition ${f === filter ? 'bg-[#ffd84a] text-ink' : 'bg-white/10'}`}>
              <span className="relative grid h-12 w-12 place-items-center">
                {f.icon
                  ? <span aria-hidden className="font-black tracking-tight" style={{ fontSize: f.icon.length > 1 ? 24 : 40, lineHeight: 1 }}>{f.icon}</span>
                  : thumbs(f).map((p, i, all) => <img key={p.art} src={artUrl(p.art)} alt="" loading="lazy" className={`object-contain ${all.length > 1 ? (i === 0 ? 'absolute bottom-0 max-h-6 max-w-9' : 'absolute top-0 max-h-7 max-w-11') : 'max-h-12 max-w-12'}`} />)}
              </span>
              <span className="w-full truncate text-center text-xs font-bold">{f.name[lang]}</span>
            </button>
          ))}
        </div>
      )}

      <input ref={file} type="file" accept="image/*" capture="user" className="hidden" onChange={e => void pickFile(e)} />
      {status === 'frozen' ? (
        <div className="flex w-full max-w-md gap-3 pt-1">
          <button type="button" className="btn flex-1 bg-white/15 py-4 text-white" onClick={() => void startCamera()}><Icon name="replay" /> {t('selfie_again')}</button>
          <button type="button" className="btn-primary flex-1 py-4" disabled={!ready} onClick={done}>{t('selfie_take')}</button>
        </div>
      ) : status === 'blocked' ? (
        <div className="flex w-full max-w-md flex-col gap-3 pt-1">
          <button type="button" className="btn-primary w-full py-4" onClick={() => file.current?.click()}><Icon name="image" /> {t('selfie_photo')}</button>
          <button type="button" className="btn w-full bg-white/15 py-3 text-white" onClick={() => void startCamera()}>{t('selfie_retry')}</button>
        </div>
      ) : (
        <div className="grid w-full max-w-md grid-cols-3 items-center justify-items-center pt-1">
          <button type="button" className="grid h-14 w-14 place-items-center rounded-full bg-white/15" aria-label={t('selfie_photo')} title={t('selfie_photo')} onClick={() => file.current?.click()}><Icon name="image" size={26} /></button>
          <button type="button" className="h-20 w-20 rounded-full border-[6px] border-white bg-coral transition active:scale-90 disabled:opacity-35" aria-label={t('selfie_shoot')} disabled={!canShoot} onClick={() => { navigator.vibrate?.(20); setStatus('frozen'); stopCamera(); }} />
          <button type="button" className="grid h-14 w-14 place-items-center rounded-full bg-white/15" aria-label={t('selfie_random')} title={t('selfie_random')} onClick={roll}><Icon name="dice" size={28} /></button>
        </div>
      )}
      <p className="max-w-md text-center text-xs font-semibold text-white/70">{t('selfie_privacy')}</p>
    </div>
  );
}

/** Each picture once (the dog has two ears), what sits on the head last: that one is drawn on top */
const thumbs = (f: SelfieFilter) => (f.props ?? []).filter((p, i, all) => all.findIndex(x => x.art === p.art) === i)
  .sort((a, b) => Number(a.at === 'forehead') - Number(b.at === 'forehead'));

function look(detector: FaceLandmarker, picture: HTMLCanvasElement): Face | null {
  try { return findFace(detector, picture); } catch (err) { console.warn('face detection', err); return null; }
}

/** The square cut out of the picture: the face a little below the middle, room for a hat above it.
    May reach over the top and the sides of the picture; paint() fills that. */
function follow(before: { x: number; y: number; side: number } | null, face: Face, src: HTMLCanvasElement, smooth: boolean) {
  const middle: Point = { x: (face.forehead.x + face.chin.x) / 2, y: (face.forehead.y + face.chin.y) / 2 };
  const side = Math.min(Math.min(src.width, src.height) * 1.35, face.width * FRAME);
  const spare = Math.max(0, side - src.width) / 2;
  const goal = {
    side,
    x: Math.min(Math.max(-spare, src.width - side), Math.max(-spare, middle.x - side / 2)),
    y: Math.min(src.height - side, middle.y - face.width * 0.3 - side / 2),
  };
  if (!before || !smooth) return before && !smooth ? before : goal;
  const k = 0.18;
  return { side: before.side + (goal.side - before.side) * k, x: before.x + (goal.x - before.x) * k, y: before.y + (goal.y - before.y) * k };
}

function paint(out: HTMLCanvasElement, src: HTMLCanvasElement, face: Face, cut: { x: number; y: number; side: number }, filter: SelfieFilter): void {
  const c = out.getContext('2d', { willReadFrequently: true })!;
  const k = VIEW / cut.side;
  // Beyond the camera picture its edge goes on: mostly wall and ceiling, and hidden by the hat
  const left = -cut.x * k, top = -cut.y * k, w = src.width * k, h = src.height * k;
  c.drawImage(src, left, top, w, h);
  if (left > 0) {
    c.drawImage(src, 0, 0, 1, src.height, 0, top, left + 1, h);
    c.drawImage(src, src.width - 1, 0, 1, src.height, left + w - 1, top, VIEW - left - w + 1, h);
  }
  if (top > 0) c.drawImage(out, 0, Math.ceil(top) + 1, VIEW, 1, 0, 0, VIEW, Math.ceil(top) + 1);
  drawFilter(c, mapFace(face, p => ({ x: (p.x - cut.x) * k, y: (p.y - cut.y) * k }), k), filter);
}
