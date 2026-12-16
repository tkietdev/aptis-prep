// Utilidades compartidas: Preact+htm (vendorizado, sin build), API, rutas y piezas de UI.
export { html, render, useState, useEffect, useRef, useMemo, useCallback, useReducer } from '../vendor/preact-htm.mjs';
import { html, useState, useEffect } from '../vendor/preact-htm.mjs';

export const COMPONENTS = {
  core: { name: 'Core', long: 'Core · Grammar & Vocabulary' },
  reading: { name: 'Reading', long: 'Reading' },
  listening: { name: 'Listening', long: 'Listening' },
  writing: { name: 'Writing', long: 'Writing' },
  speaking: { name: 'Speaking', long: 'Speaking' },
};

// ---------- API ----------
async function req(method, url, body, headers = {}) {
  const opt = { method, headers: { ...headers } };
  if (body !== undefined) {
    if (body instanceof Blob) opt.body = body;
    else { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  }
  const r = await fetch(url, opt);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
export const api = {
  get: (u) => req('GET', 'api/' + u),
  post: (u, b, h) => req('POST', 'api/' + u, b, h),
};

const cache = new Map();
export async function loadJSON(path) {
  if (!cache.has(path)) cache.set(path, fetch('data/' + path).then((r) => {
    if (!r.ok) throw new Error(`Missing data/${path}`);
    return r.json();
  }).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
}

// ---------- rutas (hash) ----------
export function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [p, qs] = h.split('?');
  return { parts: p.split('/').filter(Boolean), q: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export function go(path) { location.hash = '#/' + path.replace(/^\//, ''); }
export function useRoute() {
  const [r, setR] = useState(parseHash());
  useEffect(() => {
    const f = () => { setR(parseHash()); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

// ---------- pequeñas piezas ----------
export const ICONS = {
  today: 'M4 10h16M8 3v4M16 3v4M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm4 9 2 2 4-4',
  practice: 'M4 19V5a1 1 0 0 1 1-1h9l6 6v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1Zm10-15v6h6M8 14h8M8 17h5',
  mock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  review: 'M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4',
  guide: 'M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4Zm0 12a4 4 0 0 1 4-4h10',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  play: 'M7 4.5v15l13-7.5z',
  pause: 'M7 4h3.5v16H7zM13.5 4H17v16h-3.5z',
  stop: 'M6 6h12v12H6z',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Zm-7 9a7 7 0 0 0 14 0M12 19v3',
  replay: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  book: 'M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4Zm0 12a4 4 0 0 1 4-4h10',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  crowd: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20c0-3 2.7-5 6-5s6 2 6 5m0-4.5c.6-.3 1.3-.5 2-.5 3.3 0 6 2 6 5',
};
export const Icon = ({ name, fill }) => html`<svg viewBox="0 0 24 24" aria-hidden="true"
  style=${fill ? 'fill:currentColor;stroke:none' : 'fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round'}><path d=${ICONS[name]} /></svg>`;
export const Spinner = () => html`<div class="spinner"></div>`;

export function toast(msg, ms = 2600) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function fmtClock(s) {
  s = Math.max(0, Math.round(s));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}
export function wordCount(t) { return (t || '').trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length; }
export function shuffle(a, seed) {
  // barajado determinista (mismo orden al volver a una pregunta)
  let x = seed || 1;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
export function hashStr(s) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h || 1; }

export const dayName = (d) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export function Back({ to = '' }) {
  return html`<a class="iconbtn" href=${'#/' + to} aria-label="Back"><${Icon} name="back" /></a>`;
}

export function BcBrand({ compact = false }) {
  return html`<span class="bc-logo">
    <span class="bc-logo-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    ${!compact && html`<span class="bc-logo-text">BRITISH<br/>COUNCIL</span>`}
  </span>
  <span class="bc-aptis">Aptis</span>`;
}

export function BcExamIntro({ subtitle = 'Aptis General Practice Test', title, questionsLabel = 'Number of Questions', questionsValue, description, onStart, onExit }) {
  return html`<div class="exam" data-c="core">
    <div class="exam-bar">
      <div class="brand" style="gap:10px"><${BcBrand} /></div>
      <div class="spacer"></div>
      <button class="iconbtn" onClick=${onExit} aria-label="Close"><${Icon} name="close" /></button>
    </div>
    <div class="exam-body">
      <div class="bc-intro">
        <div class="bc-intro-sub">${subtitle}</div>
        <h1 class="bc-intro-title">${title}</h1>
        ${questionsValue != null && html`<div class="bc-intro-meta">
          <h4>${questionsLabel}</h4>
          <p>${questionsValue}</p>
        </div>`}
        ${description && html`<div class="bc-intro-meta">
          <h4>Assessment Description</h4>
          <p>${description}</p>
        </div>`}
        <div class="bc-intro-actions">
          <button class="btn" onClick=${onStart}>Start Assessment</button>
          <button class="btn ghost" onClick=${onExit}>Cancel</button>
        </div>
      </div>
    </div>
  </div>`;
}

// Pantalla encendida mientras `on` (Speaking, Listening): sin tocarla, el iPhone se bloquea a los 30-60 s.
// El sistema suelta el bloqueo al ocultar la página: se pide otra vez al volver.
export function useWakeLock(on) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return undefined;
    let lock = null;
    let dead = false;
    const get = () => navigator.wakeLock.request('screen')
      .then((l) => { if (dead) l.release().catch(() => {}); else lock = l; }).catch(() => {});
    const vis = () => document.visibilityState === 'visible' && get();
    get();
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; document.removeEventListener('visibilitychange', vis); if (lock) lock.release().catch(() => {}); };
  }, [on]);
}
