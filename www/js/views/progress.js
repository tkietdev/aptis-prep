// Evolución: nota de cada test completo en el tiempo, contra el corte del nivel objetivo (y, más tenue, el siguiente).
import { html, useState, useEffect, api, COMPONENTS, Spinner, go } from '../lib.js';
import { SCORING, LEVEL } from '../scoring.js';

const NEXT = { A1: 'A2', A2: 'B1', B1: 'B2', B2: 'C1' }[LEVEL];
import { Mistakes } from './mistakes.js';

function Chart({ pts, cut, c1, label = LEVEL }) {
  const W = 320, H = 120, pad = 6;
  if (!pts.length) return html`<div class="faint small" style="padding:20px 0;text-align:center">—</div>`;
  const x = (i) => pad + (pts.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (pts.length - 1));
  const y = (v) => H - pad - (v / 50) * (H - 2 * pad);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.scale).toFixed(1)}`).join(' ');
  return html`<svg viewBox=${`0 0 ${W} ${H}`} style="width:100%;height:auto;display:block">
    ${cut != null && html`<line x1="0" x2=${W} y1=${y(cut)} y2=${y(cut)} stroke="currentColor" stroke-opacity=".35" stroke-dasharray="4 4" />
      <text x=${W - 2} y=${y(cut) - 4} text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">${label} ${cut}</text>`}
    ${c1 != null && html`<line x1="0" x2=${W} y1=${y(c1)} y2=${y(c1)} stroke="currentColor" stroke-opacity=".15" stroke-dasharray="2 4" />`}
    <path d=${d} fill="none" stroke="var(--c)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
    ${pts.map((p, i) => html`<circle cx=${x(i)} cy=${y(p.scale)} r=${p.mode === 'mock' || p.mode === 'exam' ? 4.5 : 3.5} fill="var(--c)"><title>${p.day}: ${p.scale}</title></circle>`)}
  </svg>`;
}

export function Progress({ st, c }) {
  const [att, setAtt] = useState(null);
  useEffect(() => { api.get('attempts?limit=500').then(setAtt); }, []);
  if (!att) return html`<div style="padding:60px 0;display:grid;place-items:center"><${Spinner} /></div>`;
  const comps = c && COMPONENTS[c] ? [c] : Object.keys(COMPONENTS);
  return html`<div>
    <div class="section" style="margin-top:8px"><h1>Progress</h1>${c && html`<a class="small faint" href="#/progreso">all skills</a>`}</div>
    <div class="stack">${comps.map((k) => {
      const pts = att.filter((a) => a.component === k && a.part === 0 && a.scale != null && a.mode !== 'discarded').reverse();
      const cut = k === 'core' ? { [LEVEL]: SCORING.targets?.core } : (st.cuts?.[k] || {});
      const recent = att.filter((a) => a.component === k).slice(0, 8);
      return html`<div class="card" data-c=${k}>
        <div class="row"><span class="dot"></span><h3 style="flex:1">${COMPONENTS[k].long}</h3>
          ${st.levels[k].scale != null && html`<b class="num">${st.levels[k].scale}</b><span class="pill">${k === 'core' ? 'G&V' : st.levels[k].cefr}</span>`}</div>
        <div style="margin-top:10px;color:var(--ink)"><${Chart} pts=${pts} cut=${cut[LEVEL]} c1=${k === 'core' || !NEXT ? null : cut[NEXT]} label=${k === 'core' ? 'target' : LEVEL} /></div>
        ${c && (k === 'writing' || k === 'speaking') && html`<div style="margin-top:14px"><div class="caps">Your most repeated mistakes</div><${Mistakes} c=${k} /></div>`}
        ${c && recent.length > 0 && html`<div class="stack small" style="margin-top:12px">${recent.map((a) => html`<div class="row">
          <span class="faint num" style="width:48px">${a.day.slice(8)}/${a.day.slice(5, 7)}</span>
          <span style="flex:1">${a.part ? `Part ${a.part}` : 'Full'}${a.mode === 'mock' ? ' · mock' : a.mode === 'exam' ? ' · timed' : ''}${a.mode === 'discarded' ? ' · uncounted' : ''}</span>
          <span class="num">${a.scale != null ? html`<b>${a.scale}</b>${a.cefr ? ' ' + a.cefr : ''}` : ''}
            ${a.max ? html`<span class="faint"> ${a.raw}/${a.max}${a.component === 'writing' || a.component === 'speaking' ? '' : ' correct'}</span>` : ''}</span>
          ${a.job ? html`<a class="pill" href=${`#/run/feedback?job=${a.job}&kind=${a.component}&back=progreso/${k}`}>view</a>`
            : a.detail?.answers ? html`<a class="pill" href=${`#/run/${k}?attempt=${a.id}&back=progreso/${k}`}>view</a>` : ''}</div>`)}</div>`}
      </div>`;
    })}</div>
  </div>`;
}
