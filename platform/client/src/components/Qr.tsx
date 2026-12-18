import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function Qr({ text, className = '' }: { text: string; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#0f0b1e', light: '#ffffff' } })
      .then(s => { if (live) setSvg(s); })
      .catch(() => setSvg(''));
    return () => { live = false; };
  }, [text]);
  return <div className={`overflow-hidden rounded-xl bg-white ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function joinUrl(code: string): string {
  return `${window.location.origin}/?join=${code}`;
}

export function tvUrl(code: string): string {
  return `${window.location.origin}/?tv=${code}`;
}
