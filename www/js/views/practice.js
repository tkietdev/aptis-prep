// Practicar: cada parte del examen por separado, con corrección inmediata.
import { html, COMPONENTS, Icon } from '../lib.js';
import { PARTS, TIME } from '../content.js';

const MINUTES = {
  core: { 1: 12, 2: 10 }, reading: { 1: 4, 2: 8, 3: 8, 4: 12 }, listening: { 1: 12, 2: 6, 3: 6, 4: 8 },
  writing: { 1: 3, 2: 7, 3: 10, 4: 30 }, speaking: { 1: 3, 2: 4, 3: 4, 4: 4 },
};

export function Practice({ st }) {
  return html`<div>
    <div class="section" style="margin-top:8px"><h1>Practice</h1></div>
    <div class="stack">${Object.keys(COMPONENTS).map((c) => html`
      <div class="card skill" data-c=${c}>
        <header><span class="dot"></span><h3>${COMPONENTS[c].long}</h3>
          <a class="btn sm ghost" href=${`#/run/${c}?mode=exam&back=practicar`} aria-label="Full timed test"><${Icon} name="clock" />${TIME[c] / 60}′</a></header>
        <div class="parts">${Object.entries(PARTS[c]).map(([p, name]) => {
          const s = st.parts[`${c}.${p}`];
          const acc = s?.acc;
          return html`<a class="part" href=${`#/run/${c}/${p}?back=practicar`}>
            <span class="pn">${p}</span>
            <span class="pm"><b>${name}</b><span>${MINUTES[c][p]} min</span></span>
            ${acc != null && html`<span class=${'pill ' + (acc >= 0.75 ? 'ok' : acc < 0.5 ? 'bad' : '')}>${Math.round(acc * 100)}%</span>`}
            <span class="chev"></span>
          </a>`;
        })}</div>
      </div>`)}</div>
  </div>`;
}
