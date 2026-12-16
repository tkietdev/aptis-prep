// Simulacro: los cinco componentes seguidos, en el orden y con los tiempos del examen.
import { html, useState, COMPONENTS, go } from '../lib.js';
import { overallCefr, MOCK_ORDER, SCORING, LEVEL, LOWEST, cefrOf } from '../scoring.js';
import { TIME } from '../content.js';

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

function newId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `m${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// Por defecto cuenta la PEOR destreza (scoring.json > lowest_skill_counts): es el titular del simulacro.
// Si cuenta el global, el titular es el global.
const cutOf = (c) => SCORING.cuts?.[c]?.[LEVEL] ?? 0;
function worstOf(done) {
  const sk = ['reading', 'listening', 'writing', 'speaking'].filter((c) => done[c]?.scale != null);
  if (!sk.length) return null;
  const c = sk.reduce((a, b) => (done[b].scale - cutOf(b) < done[a].scale - cutOf(a) ? b : a));
  return { c, scale: done[c].scale, cefr: done[c].cefr || cefrOf(c, done[c].scale), gap: cutOf(c) - done[c].scale, complete: sk.length === 4 };
}

function MockCard({ m }) {
  const w = worstOf(m.done);
  const res = overallCefr(m.done);
  const date = new Date(m.started + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return html`<div class="card">
    <div class="row"><b>${date}</b><span class="spacer"></span>
      ${!LOWEST && res.cefr ? html`<span class="small" style="text-align:right;line-height:1.2">Overall<br /><span class="faint">${res.total}/200</span></span>
        <span class="cefr-badge" style="height:40px;min-width:46px;font-size:18px;border-radius:11px">${res.cefr}</span>`
      : w && w.complete ? html`<span class="small" style="text-align:right;line-height:1.2">${COMPONENTS[w.c].name}<br />
          <span class=${'delta ' + (w.gap > 0 || w.scale < (SCORING.targets?.[w.c] ?? 0) ? 'bad' : 'ok')}>${w.gap > 0
            ? `${w.gap} below` : w.scale >= (SCORING.targets?.[w.c] ?? 0) ? `${LEVEL} with margin` : `${LEVEL} borderline`}</span></span>
        <span class="cefr-badge" data-c=${w.c} style="height:40px;min-width:46px;font-size:18px;border-radius:11px">${w.cefr}</span>`
        : html`<span class="small faint">${Object.keys(m.done).length}/5</span>`}</div>
    <div class="row wrap" style="margin-top:10px;gap:6px">${MOCK_ORDER.map((c) => {
      const d = m.done[c];
      return html`<span class="pill" data-c=${c} style=${d ? 'background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c)' : ''}>
        ${COMPONENTS[c].name} ${d ? (d.pending ? 'grading…' : d.scale ?? '…') : '·'}${d?.cefr && c !== 'core' ? ' ' + d.cefr : ''}</span>`;
    })}</div>
    ${LOWEST && res.cefr && html`<p class="small faint" style="margin:8px 0 0">Overall (average): ${res.cefr} · ${res.total}/200</p>`}
  </div>`;
}

// Un simulacro a medias empezado hoy o ayer en OTRO dispositivo (Speaking en el móvil, Writing en el ordenador) se retoma
function resumable(st) {
  const y = new Date(new Date(st.today.date + 'T12:00:00') - 864e5).toISOString().slice(0, 10);
  return st.mocks.filter((m) => !MOCK_ORDER.every((c) => m.done[c]) && (m.started === st.today.date || m.started === y)
    && !ls.get('mock:abandoned:' + m.id)).slice(-1)[0]?.id || null;
}

export function Mock({ st }) {
  const [active, setActive] = useState(ls.get('mock:active') || resumable(st));
  const server = st.mocks.find((m) => m.id === active);
  const done = server?.done || {};
  const complete = MOCK_ORDER.every((c) => done[c]);
  const next = MOCK_ORDER.find((c) => !done[c]);
  const start = () => { const id = newId(); ls.set('mock:active', id); setActive(id); };
  const launch = (c) => go(`run/${c}?mode=exam&mock=${active}&back=simulacro`);
  const past = st.mocks.filter((m) => m.id !== active || complete).slice().reverse();
  const totalMin = MOCK_ORDER.reduce((s, c) => s + TIME[c] / 60, 0);

  return html`<div>
    <div class="section" style="margin-top:8px"><h1>Mock Test</h1></div>
    ${active && !complete ? html`<div class="card">
      <div class="today-list">${MOCK_ORDER.map((c) => {
        const d = done[c];
        // corrección fallida: se abre para reintentarla
        const failed = d?.error && d.job;
        return html`<button class=${'task' + (d && !failed ? ' done' : '') + (c === next ? ' next' : '')} data-c=${c} style="border:0;text-align:left;width:100%"
          disabled=${!!d && !failed} onClick=${() => (failed ? go(`run/feedback?job=${d.job}&kind=${c}&back=simulacro`) : launch(c))}>
          <span class="check"></span>
          <div class="t-main"><div class="t-title">${COMPONENTS[c].name}</div>
            ${d && html`<div class=${'t-sub' + (failed ? ' delta bad' : '')}>${failed ? 'grading failed · retry' : d.pending ? 'grading…' : d.scale ?? '…'}${d.cefr && c !== 'core' ? ' · ' + d.cefr : ''}</div>`}</div>
          <span class="t-min">${TIME[c] / 60}′</span><span class="chev"></span></button>`;
      })}</div>
      <div class="row" style="margin-top:14px"><button class="btn ghost sm" onClick=${() => { if (confirm('Abandon this mock test?')) { ls.set('mock:abandoned:' + active, '1'); ls.del('mock:active'); setActive(null); } }}>Abandon</button>
        <span class="spacer"></span>${next && html`<button class="btn tint" data-c=${next} onClick=${() => launch(next)}>${COMPONENTS[next].name} →</button>`}</div>
    </div>` : html`<div class="card stack">
      <div class="row wrap" style="gap:6px">${MOCK_ORDER.map((c, i) => html`<span class="pill" data-c=${c}><span class="dot" style="display:inline-block;width:8px;height:8px;margin-right:6px"></span>${COMPONENTS[c].name} ${TIME[c] / 60}′</span>${i < MOCK_ORDER.length - 1 ? '' : ''}`)}</div>
      <p class="muted small" style="margin:4px 0 0">${Math.floor(totalMin / 60)} h ${totalMin % 60} min, in exam order and timing.</p>
      <button class="btn block" onClick=${start}>Start Mock Test</button>
    </div>`}
    ${past.length > 0 && html`<div class="section"><h2>Previous</h2><a class="small faint" href="#/progreso">review answers</a></div><div class="stack">${past.map((m) => html`<${MockCard} m=${m} />`)}</div>`}
  </div>`;
}
