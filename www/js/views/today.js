// Hoy: lo que toca, cómo vas respecto al nivel objetivo (por defecto manda la peor destreza) y el camino hasta el examen.
import { html, COMPONENTS, dayName, Icon } from '../lib.js';
import { LEVEL, LOWEST } from '../scoring.js';
import { Sheets } from './guide.js';

// Barra 0-50: la línea sólida es el corte del nivel objetivo (en Core, tu objetivo); la discontinua, tu objetivo con margen
export function Meter({ c, lv, cuts, targets }) {
  const s = lv?.scale;
  const cut = c === 'core' ? null : cuts?.[c]?.[LEVEL];
  const tg = targets?.[c];
  return html`<div class="meter" data-c=${c}>
    ${s != null && html`<div class=${'fill' + (lv.stale ? ' stale' : '')} style=${`width:${(100 * s) / 50}%`}></div>`}
    ${cut != null && html`<div class="mark" style=${`left:${(100 * cut) / 50}%`}><span>${LEVEL}</span></div>`}
    ${tg != null && html`<div class="mark target" style=${`left:${(100 * tg) / 50}%`}>${c === 'core' && html`<span>${tg}</span>`}</div>`}
  </div>`;
}

export function Levels({ st }) {
  const w = st.worst;
  return html`<div class="card"><div class="levels">
    ${Object.keys(COMPONENTS).map((c) => {
      const lv = st.levels[c];
      const ref = c === 'core' ? st.targets?.core : st.cuts?.[c]?.[LEVEL];
      const d = lv.scale != null && ref != null ? lv.scale - ref : null;
      return html`<a class=${'level' + (lv.scale == null ? ' empty' : '')} href=${'#/progreso/' + c} data-c=${c}
        style=${w && w.c === c ? 'outline:2px solid var(--c);outline-offset:6px;border-radius:8px' : ''}>
        <span class="lname">${COMPONENTS[c].name}</span>
        <${Meter} c=${c} lv=${lv} cuts=${st.cuts} targets=${st.targets} />
        <span class="lval">${lv.scale == null ? '—' : html`<b>${lv.scale}</b>`}
          ${d != null && html`<span class=${'delta ' + (d >= 0 ? 'ok' : 'bad')}>${d >= 0 ? '+' + d : d}</span>`}</span>
      </a>`;
    })}
  </div>
  ${w && html`<div class="worst" data-c=${w.c}>
    <span class="cefr-badge">${w.cefr}</span>
    <div style="flex:1;line-height:1.3"><b>${COMPONENTS[w.c].name}</b> is your lowest skill${w.complete ? '' : ' (so far)'}
      <div class=${'small delta ' + (w.status === 'margin' ? 'ok' : 'bad')} style="display:block">${verdict(w)}</div></div>
  </div>
  ${!LOWEST && st.overall?.cefr && html`<p class="small muted" style="margin:8px 0 0">Estimated overall level: <b>${st.overall.cefr}</b> (counts for your target)</p>`}
  ${w.bands && html`<${PartBands} c=${w.c} bands=${w.bands} />`}`}
  </div>`;
}

// below: por debajo del corte · just: llega al nivel pero sin el margen del objetivo (un test con suerte no basta) · margin
export function verdict(w) {
  const lv = w.level || LEVEL;
  if (w.status === 'below' || (!w.status && w.to_target > 0)) return `${w.to_target} point${w.to_target === 1 ? '' : 's'} below ${lv}`;
  return w.status === 'margin' ? `${lv} with margin` : `${lv} borderline, no margin`;
}

// Última banda de cada parte con la marca de la que pide el nivel objetivo: la parte que se queda corta, en rojo
function PartBands({ c, bands }) {
  return html`<div class="pbands" data-c=${c}>${bands.map((b) => html`
    <a class=${'pband' + (b.score != null && b.need && b.score < b.need ? ' short' : '')} href=${`#/run/${c}/${b.p}`}>
      <b>P${b.p}</b><span class="bars">${Array.from({ length: b.max }, (_, i) => html`<i class=${(i < (b.score ?? 0) ? 'on' : '') + (b.need && i === b.need - 1 ? ' need' : '')}></i>`)}</span>
    </a>`)}</div>`;
}

function Road({ road }) {
  return html`<div class="road">${road.map((d) => {
    const day = Number(d.date.slice(8));
    const st = d.status === 'part' ? 'half' : d.status;
    const cls = ['d', st, d.today && 'today', d.mock && 'mock', d.past && 'past', d.status === 'exam' && 'exam'].filter(Boolean).join(' ');
    // los días ya vividos se pueden abrir: qué hiciste y rehacer fallos
    return d.past || d.today ? html`<a class=${cls} href=${'#/historial/' + d.date} style="text-decoration:none">${day}</a>`
      : html`<div class=${cls} title=${d.date}>${d.status === 'exam' ? '★' : day}</div>`;
  })}</div>`;
}

export function Today({ st }) {
  const t = st.today;
  const items = t.items;
  const firstOpen = items.findIndex((i) => i.done === false);
  const date = new Date(t.date + 'T12:00:00');
  const isExam = t.date === st.exam?.date;
  const full = st.road.filter((d) => d.status === 'done').length;
  return html`<div>
    <div class="section" style="margin-top:8px"><div>
      <div class="caps">${dayName(date)}</div>
      <h1>${t.title}</h1>
    </div>${st.streak > 1 && html`<span class="pill ok num">${st.streak} day streak</span>`}</div>
    <${Sheets} />

    ${isExam ? html`<div class="card stack">
        <h2>Today is your exam. Good luck!</h2>
        <p class="muted">Bring your original ID (used for registration) and arrive 30 minutes early. Warm up by speaking English aloud for 5 minutes on the way.</p>
        <a class="btn" href="#/guia/dia">Review exam day checklist</a></div>`
      : html`<div class="today-list">${items.map((it, i) => html`
        <a class=${'task' + (it.done ? ' done' : '') + (i === firstOpen ? ' next' : '')} href=${'#/' + (it.review || it.href)} data-c=${it.c}>
          ${it.done === null ? html`<span class="ico"><${Icon} name=${it.c === 'mock' ? 'mock' : 'book'} /></span>` : html`<span class="check"></span>`}
          <div class="t-main"><div class="t-title">${it.title}</div>
            ${(it.sub || it.flex) && html`<div class="t-sub">${it.sub || ''}${it.flex ? (it.sub ? ' · ' : '') + 'focus area' : ''}</div>`}</div>
          <span class="t-min">${it.min}′</span><span class="chev"></span>
        </a>`)}</div>`}

    ${!isExam && st.pending?.length > 0 && html`<div class="section"><h2>Pending</h2><span class="small faint">${st.pending.length}</span></div>
      <div class="today-list">${st.pending.map((it) => html`
        <a class="task" href=${'#/' + it.href} data-c=${it.c}>
          <span class="check" style="border-style:dashed"></span>
          <div class="t-main"><div class="t-title">${it.title}</div><div class="t-sub">${it.from}${it.sub ? ' · ' + it.sub : ''}</div></div>
          <span class="t-min">${it.min}′</span><span class="chev"></span>
        </a>`)}</div>`}

    ${!isExam && st.fixes?.length > 0 && html`<div class="section"><h2>Redo mistakes</h2></div>
      <div class="today-list">${st.fixes.map((f) => html`
        <a class="task" href=${'#/' + f.href} data-c=${f.c}>
          <span class="ico"><${Icon} name="replay" /></span>
          <div class="t-main"><div class="t-title">${f.title}</div><div class="t-sub">${f.n} ${f.n === 1 ? 'mistake' : 'mistakes'}</div></div>
          <span class="chev"></span>
        </a>`)}</div>`}

    <div class="section"><h2>Your level</h2><a class="small faint" href="#/progreso">progress</a></div>
    <${Levels} st=${st} />

    <div class="section"><h2>Study plan</h2><a class="small faint" href="#/historial">${full} ${full === 1 ? 'day' : 'days'} completed · history</a></div>
    <div class="card"><${Road} road=${st.road} /></div>
  </div>`;
}
