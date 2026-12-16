// Resultado de una corrección (writing o speaking): espera al trabajo y pinta notas, fallos y versión mejorada.
import { html, useState, useEffect, api, Icon, Spinner, go, BcBrand } from '../lib.js';
import { LEVEL } from '../scoring.js';

const PART_NAMES = {
  writing: { 1: 'Word-level', 2: 'Short text', 3: 'Chat responses', 4: 'Emails' },
  speaking: { 1: 'Personal information', 2: 'Describe a photo', 3: 'Compare photos', 4: 'Abstract topic' },
};

// barras de la banda con la marca de lo que pide el nivel objetivo en esa parte (scoring.json > target_bands)
function Bars({ score, max, need }) {
  return html`<div class="bars">${Array.from({ length: max }, (_, i) => html`<i class=${i < score ? 'on' : ''}
    style=${need && i === need - 1 ? 'box-shadow:0 0 0 1.5px var(--ink)' : ''}></i>`)}</div>`;
}

function Fix({ c }) {
  return html`<div class="fb-item bad">
    <div class="fix"><del>${c.original}</del> → <ins>${c.corrected}</ins></div>
    ${c.why_es && html`<div class="explain">${c.why_es}</div>`}
  </div>`;
}

// tu propio texto de esa parte, para ponerlo al lado de la corrección y de la versión mejorada
function mine(job, part) {
  const r = job?.input?.responses || {};
  if (part === 1) return (r.p1 || []).filter(Boolean).map((a, i) => `${i + 1}. ${a}`).join('\n');
  if (part === 2) return r.p2 || '';
  if (part === 3) return (r.p3 || []).filter(Boolean).join('\n\n');
  if (part === 4) return [r.p4?.informal, r.p4?.formal].filter(Boolean).join('\n---\n');
  return '';
}

function Metrics({ m }) {
  if (!m) return null;
  const used = m.limit ? Math.round((m.used_ratio || 0) * 100) : null;
  return html`<div class="row wrap small muted" style="gap:6px 14px;margin-top:6px">
    ${used !== null && html`<span class=${used < 70 ? 'pill bad' : 'pill ok'}>${used}% of time</span>`}
    <span class="num">${m.wpm} wpm</span>
    <span class="num">${m.pauses_2s} long pauses</span>
    ${m.first_word_at > 3 && html`<span class="num">starts at ${Math.round(m.first_word_at)}s</span>`}
  </div>`;
}

export function Feedback({ jobId, kind, title, onExit, mock, set, again }) {
  const [job, setJob] = useState(null);
  const [err, setErr] = useState(null);
  const [gone, setGone] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    let t;
    const poll = async () => {
      try {
        const j = await api.get('jobs/' + jobId);
        if (!alive) return;
        setJob(j);
        setErr(null);
        if (j.status !== 'done' && j.status !== 'error') t = setTimeout(poll, j.status === 'waiting' ? 4000 : 2500);
      } catch (e) {
        if (!alive) return;
        if (/no existe|404/.test(e.message)) { setGone(true); return; }
        setErr(e.message);
        t = setTimeout(poll, 5000);
      }
    };
    poll();
    return () => { alive = false; clearTimeout(t); };
  }, [jobId, n]);

  const res = job?.result;
  const recs = job?.recordings || [];
  const pending = recs.filter((r) => r.status !== 'done' && r.status !== 'error').length;
  const retry = async () => { await api.post(`jobs/${jobId}/retry`, {}); setJob(null); setN(n + 1); };

  return html`<div class="exam" data-c=${kind}>
    <div class="exam-bar">
      <button class="iconbtn" onClick=${onExit} aria-label="Close"><${Icon} name="close" /></button>
      <div class="brand" style="gap:8px"><${BcBrand} compact /></div>
      <div class="ttl"><b>${title}</b><span>${kind === 'writing' ? 'Writing' : 'Speaking'} · feedback</span></div>
    </div>
    <div class="exam-body"><div class="inner stack">
      ${gone && html`<div class="card"><p>This feedback is no longer available.</p><button class="btn" onClick=${onExit}>Back</button></div>`}
      ${!gone && !res && job?.status !== 'error' && html`<div class="card"><div class="waiting"><${Spinner} />
        <div>${kind === 'speaking' && pending ? html`Transcribing ${recs.length - pending} / ${recs.length}…` : 'Grading…'}
          <div class="small faint">Using official Aptis rating scales · ~1 minute</div></div></div></div>`}
      ${job?.status === 'error' && html`<div class="card"><p><b>Grading failed.</b></p><p class="small muted">${job.error}</p>
        <button class="btn" onClick=${retry}>Retry</button></div>`}
      ${err && !job && !gone && html`<p class="small faint">${err}</p>`}

      ${res && html`
        <div class="card">
          <div class="score-hero">
            ${res.scale != null ? html`<div><div class="big">≈${res.scale}</div><div class="of">/ 50 · estimated</div></div>`
              : html`<div><div class="big">${res.raw}</div><div class="of">/ ${res.max}</div></div>`}
            <div class="spacer"></div>${res.cefr && html`<div class="cefr-badge">${res.cefr}</div>`}
          </div>
          ${res._thin && html`<p class="badge-note" style="margin-top:12px">Too short: does not count towards your level or plan.</p>`}
          ${res.summary_es && html`<p style="margin-top:14px">${res.summary_es}</p>`}
          ${res.priorities_es?.length > 0 && html`<div class="stack" style="margin-top:6px">${res.priorities_es.map((p, i) => html`<div class="row" style="align-items:flex-start">
            <span class="pill">${i + 1}</span><span>${p}</span></div>`)}</div>`}
        </div>
        ${(res.parts || []).map((p) => html`<div class="card">
          <div class="band-row"><h3 style="flex:1">Part ${p.part} <span class="small faint" style="font-family:var(--sans);font-weight:500">${PART_NAMES[kind][p.part] || ''}</span></h3>
            <${Bars} score=${p.score} max=${p.max} need=${p.target_band} /><span class="num small">${p.score}/${p.max}</span>${p.cefr && html`<span class="pill">${p.cefr}</span>`}</div>
          ${p.target_band && html`<p class=${'small ' + (p.score >= p.target_band ? 'delta ok' : 'delta bad')} style="margin:6px 0 0">
            ${p.score >= p.target_band ? `${LEVEL} level in this part (requires ${p.target_band})` : `${LEVEL} requires ${p.target_band} in this part`}</p>`}
          ${p.comment_es && html`<p style="margin-top:10px">${p.comment_es}</p>`}
          ${kind === 'speaking' && recs.filter((r) => r.part === p.part).map((r) => html`<div style="margin-top:12px">
            <div class="row"><span class="pill">${p.part === 4 ? 'Q1-Q3' : 'Q' + (r.q + 1)}</span>
              <audio controls preload="none" src=${'api/rec/' + r.id} style="flex:1;height:36px"></audio></div>
            <${Metrics} m=${r.metrics} />
            ${r.transcript && html`<p class="small muted" style="margin-top:6px;font-style:italic">“${r.transcript}”</p>`}
          </div>`)}
          ${p.corrections?.length > 0 && html`<div style="margin-top:8px">${p.corrections.map((c) => html`<${Fix} c=${c} />`)}</div>`}
          ${kind === 'writing' && mine(job, p.part) && html`<details class="more"><summary>Your response</summary>
            <div class="model-answer" style="margin-top:8px">${mine(job, p.part)}</div></details>`}
          ${p.improved && html`<details class="more"><summary>Improved version (+1 band)</summary>
            <div class="model-answer" style="margin-top:8px">${p.improved}</div></details>`}
        </div>`)}
        ${set?.model && html`<div class="card"><div class="caps" style="margin-bottom:8px">Model plan (1 minute)</div>
          ${(set.plan || []).map((col, i) => html`<div class="row" style="align-items:flex-start;margin:4px 0"><span class="pill">Q${i + 1}</span><span class="small">${col.join(' · ')}</span></div>`)}
          <details class="more"><summary>Model answer</summary><div class="model-answer" style="margin-top:8px">${set.model}</div></details>
          ${set.tips_es?.length > 0 && html`<ul class="small muted" style="margin:10px 0 0;padding-left:18px">${set.tips_es.map((t) => html`<li>${t}</li>`)}</ul>`}
        </div>`}
        ${res.vocab?.length > 0 && html`<div class="card"><div class="caps" style="margin-bottom:8px">Useful vocabulary</div>
          ${res.vocab.map((v) => html`<span class="phrase">${v}</span>`)}</div>`}
        <div class="row">${again && html`<button class="btn ghost" style="flex:1" onClick=${() => (typeof again === 'function' ? again() : go(again))}>Repeat</button>`}
          <button class="btn" style="flex:1" onClick=${onExit}>${mock ? 'Continue' : 'Done'}</button></div>
      `}
    </div></div>
  </div>`;
}
