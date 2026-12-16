// Repaso: lo que fallaste (vuelve a preguntarse) y el vocabulario/frases B2-C1 con repetición espaciada.
import { html, useState, useEffect, useRef, api, Spinner, shuffle, hashStr } from '../lib.js';

const L = 'ABC';

function McqCard({ p, onDone }) {
  const [v, setV] = useState(null);
  // otro orden cada vez: si no, se aprende «era la B» en vez de la palabra
  const [order] = useState(() => shuffle(p.options.map((_, i) => i), (Date.now() % 99991) + 1));
  const parts = String(p.stem).split(/_{2,}/);
  return html`<div class="stack">
    <div class="question">${parts.map((s, k) => html`${s}${k < parts.length - 1 && html`<span style="display:inline-block;min-width:60px;border-bottom:2px solid var(--core);margin:0 4px"> </span>`}`)}</div>
    <div class="opts">${order.map((i, pos) => {
      let cls = 'opt';
      if (v !== null) { if (i === p.answer) cls += ' right'; else if (i === v) cls += ' wrong'; }
      return html`<button class=${cls} disabled=${v !== null} onClick=${() => setV(i)}><span class="k">${L[pos]}</span><span>${p.options[i]}</span></button>`;
    })}</div>
    ${v !== null && html`${p.explain && html`<div class="explain">${p.explain}</div>`}
      <button class="btn block" onClick=${() => onDone(v === p.answer ? 2 : 0)}>Next</button>`}
  </div>`;
}

function VocabCard({ p, card, onDone }) {
  const [v, setV] = useState(null);
  const opts = shuffle([p.answer, ...shuffle(p.bank.filter((w) => w !== p.answer), hashStr(card)).slice(0, 3)], hashStr(card) + 3);
  return html`<div class="stack">
    ${p.instr && html`<div class="small faint">${p.instr}</div>`}
    <div class="question">${p.prompt}</div>
    <div class="opts">${opts.map((o, i) => {
      let cls = 'opt';
      if (v !== null) { if (o === p.answer) cls += ' right'; else if (o === v) cls += ' wrong'; }
      return html`<button class=${cls} disabled=${v !== null} onClick=${() => setV(o)}><span class="k">${'ABCD'[i]}</span><span>${o}</span></button>`;
    })}</div>
    ${v !== null && html`${p.explain && html`<div class="explain">${p.explain}</div>`}
      <button class="btn block" onClick=${() => onDone(v === p.answer ? 2 : 0)}>Next</button>`}
  </div>`;
}

function FlipCard({ p, onDone }) {
  const [open, setOpen] = useState(false);
  // anverso: significado + ejemplo con hueco; reverso: la expresión (producirla, no reconocerla)
  return html`<div class="stack">
    <button class="card flash" style="border:0;width:100%" onClick=${() => setOpen(true)}>
      <div class="caps">${p.tag || ''}</div>
      <div class="front">${p.prompt}</div>
      ${p.cloze && html`<div class="back" style="font-style:italic">${p.cloze}</div>`}
      ${open ? html`<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:12px">
        <div class="front" style="color:var(--core)">${p.term}</div>
        ${p.example && html`<div class="back small">${p.example}</div>`}</div>`
        : html`<div style="margin-top:6px"><span class="blank"></span></div>`}
    </button>
    ${open && html`<div class="grades">
      <button onClick=${() => onDone(0)}>Again</button><button onClick=${() => onDone(1)}>Hard</button>
      <button onClick=${() => onDone(2)}>Good</button><button onClick=${() => onDone(3)}>Easy</button></div>`}
  </div>`;
}

export function Review({ refresh }) {
  const [data, setData] = useState(null);
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const busy = useRef(false);
  const load = () => api.get('srs/due?n=40').then((d) => { setData(d); setI(0); });
  useEffect(() => { load(); }, []);
  if (!data) return html`<div style="padding:60px 0;display:grid;place-items:center"><${Spinner} /></div>`;
  const card = data.cards[i];
  const done = async (grade) => {
    if (busy.current) return;   // un doble toque no puntúa dos veces la misma tarjeta
    busy.current = true;
    await api.post('srs/review', { card: card.card, grade }).catch(() => {});
    setN(n + 1);
    if (i + 1 < data.cards.length) setI(i + 1);
    else await load();
    refresh && refresh();
    busy.current = false;
  };
  return html`<div>
    <div class="section" style="margin-top:8px"><h1>Review</h1>
      <span class="num faint">${n > 0 ? `${n} done · ` : ''}${Math.max(0, data.due - i)} due</span></div>
    ${!card ? html`<div class="card flash"><div class="front">✓</div><div class="back">Nothing due for today.</div></div>`
      : html`<div class="card" key=${card.card} data-c=${card.payload.component || 'core'}>
        ${card.kind === 'mcq' ? html`<${McqCard} p=${card.payload} onDone=${done} />`
          : card.kind === 'vocab' ? html`<${VocabCard} p=${card.payload} card=${card.card} onDone=${done} />`
            : html`<${FlipCard} p=${card.payload} onDone=${done} />`}
      </div>`}
  </div>`;
}
