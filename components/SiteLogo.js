'use client';
import { useState } from 'react';

function initials(name) {
  const s = String(name || '?').replace(/^https?:\/\/(www\.)?/, '').trim();
  const words = s.split(/[\s.-]+/).filter(Boolean);
  return (words.length >= 2 ? words[0][0] + words[1][0] : s.slice(0, 2)).toUpperCase();
}

export default function SiteLogo({ name, domain, logo, size = 'md' }) {
  const cleanDomain = String(domain || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  const fallbackFavicon = cleanDomain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(cleanDomain)}&sz=128` : null;
  const candidates = [...new Set([logo, fallbackFavicon].filter(Boolean))];
  const [idx, setIdx] = useState(0);
  const src = candidates[idx];
  const cls = `logo-box${size === 'lg' ? ' lg' : size === 'sm' ? ' sm' : ''}`;

  if (!src) {
    return <span className={`avatar${size === 'lg' ? ' lg' : ''} blue`}>{initials(name || cleanDomain)}</span>;
  }

  return (
    <span className={cls} aria-hidden="true">
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setIdx((i) => i + 1)}
      />
    </span>
  );
}
