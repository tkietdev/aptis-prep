// Guía: el examen, la nota, la estrategia por partes, frases hechas y el día del examen (data/guide.json).
import { html, useState, useEffect, useRef, loadJSON, Spinner, go } from '../lib.js';
import { Mistakes } from './mistakes.js';

function Block({ b }) {
  if (b.mistakes) return html`<${Mistakes} c=${b.mistakes} />`;   // dinámico: de tus correcciones
  if (b.p) return html`<p>${b.p}</p>`;
  if (b.ul) return html`<ul>${b.ul.map((x) => html`<li>${x}</li>`)}</ul>`;
  if (b.phrases) return html`<div style="margin:6px 0 10px">${b.phrases.map((x) => html`<span class="phrase">${x}</span>`)}</div>`;
  if (b.links) return html`<div class="stack" style="margin:8px 0">${b.links.map((l) => html`<a class="btn ghost block" href=${l.u} target="_blank" rel="noopener">${l.t}</a>`)}</div>`;
  // tablas de más de 3 columnas: en el móvil, una tarjeta por fila (no se cortan)
  if (b.table && b.table[0].length > 3) return html`<div style="margin:8px 0 12px">${b.table.slice(1).map((row) => html`<div class="gcard">
    <div class="k">${row[0]}</div>${row.slice(1).map((cell, i) => html`<div class="v"><b>${b.table[0][i + 1]}</b>${b.table[0][i + 1] ? ': ' : ''}${cell}</div>`)}</div>`)}</div>`;
  if (b.table) return html`<div style="overflow-x:auto;margin:8px 0 12px"><table class="small" style="border-collapse:collapse;width:100%">
    ${b.table.map((row, i) => html`<tr>${row.map((cell) => (i === 0 ? html`<th style="text-align:left;padding:6px 8px;border-bottom:1.5px solid var(--line)">${cell}</th>`
      : html`<td style="padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top">${cell}</td>`))}</tr>`)}</table></div>`;
  if (b.model) return html`<div class="model-answer" style="margin:6px 0 12px">${b.model}</div>`;
  if (b.note) return html`<p class="small faint">${b.note}</p>`;
  return null;
}

// Las dos páginas de repaso final (www/chuleta.html y www/memoria.html), en Hoy y en Guía
export function Sheets() {
  return html`<div class="row" style="margin:12px 0">
    <a class="btn soft sm" style="flex:1" href="chuleta.html" target="_blank" rel="noopener">Cheat Sheet</a>
    <a class="btn soft sm" style="flex:1" href="memoria.html" target="_blank" rel="noopener">Memory List</a>
  </div>`;
}

export function Guide({ tab }) {
  const [g, setG] = useState(null);
  const tabs = useRef(null);
  useEffect(() => { loadJSON('guide.json').then(setG).catch(() => setG({ tabs: [] })); }, []);
  useEffect(() => { tabs.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [g, tab]);
  if (!g) return html`<div style="padding:60px 0;display:grid;place-items:center"><${Spinner} /></div>`;
  const cur = g.tabs.find((t) => t.id === tab) || g.tabs[0];
  if (!cur) return html`<p class="muted">Guide coming soon.</p>`;
  return html`<div class="guide">
    <div class="section" style="margin-top:8px"><h1>Guide</h1></div>
    <${Sheets} />
    <div class="tabs" ref=${tabs}>${g.tabs.map((t) => html`<button class=${t === cur ? 'on' : ''} onClick=${() => go('guia/' + t.id)}>${t.title}</button>`)}</div>
    <div class="stack" style="margin-top:14px">${cur.sections.map((s) => html`<div class="card" data-c=${s.c || ''}>
      ${s.h && html`<h3 style="margin:0 0 8px">${s.c && html`<span class="dot" style="display:inline-block;margin-right:8px;vertical-align:middle"></span>`}${s.h}</h3>`}
      ${(s.body || []).map((b) => html`<${Block} b=${b} />`)}
    </div>`)}</div>
  </div>`;
}
