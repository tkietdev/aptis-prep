// Motor de examen/práctica para Core, Reading y Listening.
// mode 'exam': un temporizador para todo el componente, navegación libre, se corrige al final.
// mode 'practice': sin cuenta atrás, «Comprobar» en cada pantalla con explicación.
// El reloj solo corre con la pantalla abierta y visible: salir y volver no regala un «tiempo agotado».
import { html, useState, useEffect, useRef, useMemo, api, fmtClock, Icon, toast, go, useWakeLock, BcBrand, BcExamIntro } from '../lib.js';
import { TaskView, scoreTask, answeredCount, srsCard, key, prefetchWrong } from './tasks.js';
import { estimate, SCORING, LEVEL } from '../scoring.js';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } },
};

// Cola de intentos sin guardar (red caída): se reintenta al abrir la app, al volver a ella y al recuperar la red
let flushing = false;
export async function flushOutbox() {
  const box = store.get('outbox') || [];
  if (!box.length || flushing) return;
  flushing = true;
  const left = [];
  for (const a of box) { try { await api.post('attempts', a); } catch { left.push(a); } }
  // lo que se haya encolado mientras tanto se conserva
  store.set('outbox', [...left, ...(store.get('outbox') || []).slice(box.length)]);
  flushing = false;
  if (box.length > left.length) toast(`Saved ${box.length - left.length} pending attempt${box.length - left.length > 1 ? 's' : ''}`);
}

export function Runner({ test, mode, onExit, onDone, mock, review: reviewOnly, initial, noSave }) {
  const skey = `run:${test.id}:${mode}:${mock || ''}`;
  const saved = useMemo(() => (reviewOnly || noSave ? null : store.get(skey)), []);
  const [started, setStarted] = useState(!!(reviewOnly || noSave || saved));
  const [idx, setIdx] = useState(saved?.idx || 0);
  const [answers, setAnswers] = useState(initial || saved?.answers || {});
  const [plays, setPlays] = useState(saved?.plays || {});
  const [checked, setChecked] = useState(new Set(saved?.checked || []));
  const [flags, setFlags] = useState(new Set(saved?.flags || []));
  const [visited, setVisited] = useState(new Set(saved?.visited || [0]));
  const spent = useRef(saved?.spent || 0);
  const openedAt = useRef(document.visibilityState === 'visible' ? Date.now() : null);
  const [, setTick] = useState(0);
  const [result, setResult] = useState(null);
  const [review, setReview] = useState(!!reviewOnly);
  const [sheet, setSheet] = useState(false);
  useWakeLock(test.component === 'listening' && !result && !review);   // con un audio sonando no se toca la pantalla
  const body = useRef(null);
  const screens = test.screens;
  const scr = screens[idx];
  const elapsedNow = () => spent.current + (openedAt.current ? (Date.now() - openedAt.current) / 1000 : 0);
  const elapsed = elapsedNow();
  const remaining = test.timeLimit ? test.timeLimit - elapsed : null;

  // tiempo: solo cuenta con la página visible y el ejercicio abierto
  useEffect(() => {
    if (!started) return undefined;
    openedAt.current = document.visibilityState === 'visible' ? Date.now() : null;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    const vis = () => {
      if (document.visibilityState === 'hidden' && openedAt.current) { spent.current = elapsedNow(); openedAt.current = null; }
      if (document.visibilityState === 'visible' && !openedAt.current) openedAt.current = Date.now();
    };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, [started]);
  const finished = useRef(false);   // tras terminar no se vuelve a escribir (se recreaba la clave vacía)
  const persist = () => {
    if (!finished.current && !result && !reviewOnly && !noSave) store.set(skey, { idx, answers, plays, checked: [...checked], flags: [...flags], visited: [...visited], spent: elapsedNow() });
  };
  // al salir se guarda el estado de AHORA: la limpieza de un efecto [] ve el primer render, y con él escribía
  // las respuestas vacías encima de las guardadas (salir con la X lo borraba todo)
  const latest = useRef(persist);
  latest.current = persist;
  useEffect(persist, [idx, answers, plays, checked, flags, Math.floor(elapsed / 5)]);
  useEffect(() => () => latest.current(), []);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; setVisited((v) => (v.has(idx) ? v : new Set([...v, idx]))); }, [idx, review]);
  useEffect(() => {
    if (mode === 'exam' && remaining !== null && remaining <= 0 && !result && !review) finish(true);
  }, [Math.floor(elapsed)]);

  if (!scr) {
    return html`<div class="exam"><div class="exam-body"><div class="inner card" style="margin-top:40px">
      <p>This section does not exist.</p><button class="btn" onClick=${onExit}>Back</button></div></div></div>`;
  }
  if (!started) {
    const compName = { core: 'Core (Grammar & Vocabulary)', reading: 'Reading', listening: 'Listening' }[test.component] || test.component;
    const desc = mode === 'exam'
      ? `Timed ${compName} assessment (${Math.round((test.timeLimit || 0) / 60)} minutes). You can flag questions and navigate freely before submitting.`
      : `Practice ${compName} tasks with immediate feedback and explanations for each screen.`;
    return html`<${BcExamIntro}
      subtitle=${mock ? 'Aptis General Mock Test' : 'Aptis General Practice Test'}
      title=${`${test.title}${test.partOnly ? ` · Part ${test.partOnly}` : ''}`}
      questionsValue=${screens.length}
      description=${desc}
      onStart=${() => setStarted(true)}
      onExit=${onExit} />`;
  }

  const setAnswer = (k, v) => setAnswers((a) => ({ ...a, [k]: v }));
  const reveal = review || (mode === 'practice' && checked.has(idx));

  // estado de corrección de cada pantalla (para la rejilla en revisión)
  const screenOk = (s) => { const sc = scoreTask(s.task, answers); return sc.length && sc.every((r) => r.ok); };

  async function finish(timeout = false) {
    const items = [];
    const byPart = {};
    const srs = [];
    let answered = 0, total = 0;
    screens.forEach((s) => {
      const sc = scoreTask(s.task, answers);
      const [a, t] = answeredCount(s.task, answers);
      answered += a; total += t;
      const p = (byPart[s.part] ||= { raw: 0, max: 0 });
      sc.forEach((r) => { p.max += 1; if (r.ok) p.raw += 1; items.push({ ...r, part: s.part }); });
      // fallos CONTESTADOS de core → repaso (lo que se dejó en blanco no es un error que repasar)
      if (test.component === 'core') sc.forEach((r, i) => {
        if (!r.ok && answers[key(s.task, i)] !== undefined) { const c = srsCard(s.task, i, 'core'); if (c) srs.push({ ...c, relapse: true }); }
      });
    });
    const raw = items.filter((i) => i.ok).length;
    const est = estimate(test.component, byPart, { partial: test.partOnly });
    // con menos del 60 % contestado no es una medida de tu nivel: se guarda, pero no cuenta
    const discarded = mode === 'exam' && !test.partOnly && total > 0 && answered / total < 0.6;
    const res = { raw, max: items.length, byPart, ...est, duration: Math.round(elapsedNow()), timeout, discarded, answered, total,
      wrongKeys: items.filter((i) => !i.ok).map((i) => i.key), srs, answers };
    finished.current = true;
    setResult(res);
    store.del(skey);
    if (mode === 'exam' && !discarded) prefetchWrong(screens, answers);   // la revisión saldrá ya explicada
    const payload = {
      mode: discarded ? 'discarded' : mock ? 'mock' : mode, component: test.component, part: test.partOnly || 0, ref: test.id,
      raw, max: items.length, scale: test.partOnly ? null : est.scale, cefr: test.partOnly ? null : est.cefr,
      duration_s: Math.round(elapsedNow()), mock,
      detail: { byPart, wrong: items.filter((i) => !i.ok).map((i) => i.key), timeout, answers, set: test.setId }, srs: discarded ? [] : srs,
    };
    if (noSave) { if (onDone) onDone(res); return; }   // rehacer fallos: es práctica, no cuenta para la nota
    try {
      const r = await api.post('attempts', payload);
      res.attempt = r.id;
    } catch (e) {
      store.set('outbox', [...(store.get('outbox') || []), payload]);
      toast('Server offline: your attempt will be saved automatically when reconnected', 5000);
    }
    if (onDone) onDone(res);
  }

  const startReview = () => {
    setReview(true);
    const firstBad = screens.findIndex((s) => !screenOk(s));
    setIdx(firstBad >= 0 ? firstBad : 0);
  };

  if (result && !review) return html`<${Result} test=${test} res=${result} mode=${mode} onReview=${startReview} onExit=${onExit} mock=${mock} />`;

  const [done] = answeredCount(scr.task, answers);
  const isLast = idx === screens.length - 1;
  const canCheck = mode === 'practice' && !reveal;
  const partInfo = `Part ${scr.part}${scr.partTitle ? ' · ' + scr.partTitle : ''}`;

  const next = () => {
    if (canCheck) { setChecked(new Set([...checked, idx])); return; }
    if (isLast) {
      if (review) { if (reviewOnly) onExit(); else setReview(false); return; }
      const missing = screens.reduce((m, s) => { const [a, t] = answeredCount(s.task, answers); return m + (t - a); }, 0);
      const unvisited = screens.length - visited.size;
      if (missing && !confirm(unvisited > 0 ? `You have ${unvisited} unvisited screens and ${missing} unanswered items. Finish anyway?` : `You have ${missing} unanswered items. Finish anyway?`)) return;
      finish();
      return;
    }
    setIdx(idx + 1);
  };
  const exitRun = () => {
    if (review) { if (reviewOnly) onExit(); else setReview(false); return; }
    if (confirm(mode === 'exam' ? 'The timer pauses while you are away. Exit assessment?' : 'Exit practice? Your answers are saved.')) onExit();
  };

  return html`<div class="exam" data-c=${test.component}>
    <div class="exam-bar">
      <button class="iconbtn" onClick=${exitRun} aria-label="Exit"><${Icon} name="close" /></button>
      <div class="brand" style="gap:8px"><${BcBrand} compact /></div>
      <div class="ttl"><b>${test.title}</b><span>${partInfo}</span></div>
      ${!review && mode === 'exam' && html`<button class=${'iconbtn' + (flags.has(idx) ? ' on' : '')} style=${flags.has(idx) ? 'color:var(--warn)' : ''}
        aria-label="Flag for review" aria-pressed=${flags.has(idx)}
        onClick=${() => { const f = new Set(flags); f.has(idx) ? f.delete(idx) : f.add(idx); setFlags(f); }}><${Icon} name="flag" /></button>`}
      ${review ? html`<span class="pill">Review</span>`
        : remaining !== null && mode === 'exam' ? html`<div class=${'timer' + (remaining < 120 ? ' low' : '')}>${fmtClock(remaining)}</div>`
          : html`<div class="timer" style="background:transparent;color:var(--ink-3);font-weight:500;border-color:transparent">${fmtClock(elapsed)}</div>`}
    </div>
    <div class="exam-progress"><i style=${`width:${((idx + 1) / screens.length) * 100}%`}></i></div>
    <div class="exam-body" ref=${body}><div class="inner">
      ${scr.instr && html`<div class="instr">${scr.instr}</div>`}
      <${TaskView} task=${scr.task} answers=${answers} setAnswer=${setAnswer} reveal=${reveal} mode=${review ? 'practice' : mode}
        plays=${plays} setPlays=${setPlays} base="" />
    </div></div>
    <div class="exam-foot">
      <button class="btn ghost sm" disabled=${idx === 0} onClick=${() => setIdx(idx - 1)} aria-label="Previous"><${Icon} name="back" /> Back</button>
      <div class="qn"><button class="qcount" onClick=${() => setSheet(true)}>${idx + 1} / ${screens.length}</button></div>
      <button class="btn sm tint" onClick=${next} disabled=${canCheck && done === 0}>
        ${canCheck ? 'Check' : isLast ? (review ? (reviewOnly ? 'Close' : 'Results') : 'Finish') : 'Next'}
      </button>
    </div>
    ${sheet && html`<div class="qsheet" onClick=${() => setSheet(false)}><div class="panel" onClick=${(e) => e.stopPropagation()}>
      ${Object.entries(screens.reduce((g, s, i) => { (g[s.part] ||= []).push(i); return g; }, {})).map(([p, ids]) => html`
        <div class="caps">Part ${p}${screens[ids[0]].partTitle ? ' · ' + screens[ids[0]].partTitle : ''}</div>
        <div class="qgrid">${ids.map((i) => {
          const [a, t] = answeredCount(screens[i].task, answers);
          const cls = [i === idx && 'cur', review ? (screenOk(screens[i]) ? 'right' : 'wrong') : a === t && t ? 'a' : '', flags.has(i) && 'flag'].filter(Boolean).join(' ');
          return html`<button class=${cls} onClick=${() => { setIdx(i); setSheet(false); }}>${i + 1}</button>`;
        })}</div>`)}
    </div></div>`}
  </div>`;
}

export function Result({ test, res, mode, onReview, onExit, mock }) {
  const parts = Object.entries(res.byPart);
  const c = test.component;
  const cut = c === 'core' ? SCORING.targets?.core : SCORING.cuts?.[c]?.[LEVEL];
  const redo = test.id.includes('-redo-');
  const full = res.scale != null && !test.partOnly && !redo;   // rehacer fallos: aciertos, no nota sobre 50
  const gap = full && cut != null ? cut - res.scale : null;
  const worstPart = parts.length > 1 ? parts.reduce((w, p) => (p[1].raw / (p[1].max || 1) < w[1].raw / (w[1].max || 1) ? p : w)) : null;
  return html`<div class="exam" data-c=${c}>
    <div class="exam-bar">
      <button class="iconbtn" onClick=${onExit} aria-label="Close"><${Icon} name="close" /></button>
      <div class="brand" style="gap:8px"><${BcBrand} compact /></div>
      <div class="ttl"><b>${test.title}</b><span>${mode === 'exam' ? 'Result' : 'Practice'}${res.timeout ? ' · time expired' : ''}</span></div>
    </div>
    <div class="exam-body"><div class="inner stack">
      <div class="card">
        <div class="score-hero">
          ${full ? html`<div><div class="big">${res.scale}</div><div class="of">/ 50</div></div>
            <div class="spacer"></div>${res.cefr && html`<div class="cefr-badge">${res.cefr}</div>`}`
            : html`<div><div class="big">${res.raw}</div><div class="of">/ ${res.max}</div></div>`}
        </div>
        ${gap != null && !res.discarded && html`<p style="margin:12px 0 0"><b class=${gap > 0 ? 'delta bad' : 'delta ok'} style="display:inline">
          ${gap > 0 ? `${gap} points below ${c === 'core' ? 'your target' : LEVEL} (${cut})` : `${-gap} points above ${c === 'core' ? 'your target' : LEVEL}`}</b>
          ${worstPart && html`<span class="muted"> · lowest part: Part ${worstPart[0]} (${worstPart[1].raw}/${worstPart[1].max})</span>`}</p>`}
        ${redo && html`<p style="margin:12px 0 0">${res.raw === res.max ? html`<b class="delta ok" style="display:inline">All mistakes corrected.</b>`
          : html`<span class="muted">${res.max - res.raw} remaining to fix: still in Today and Review.</span>`}</p>`}
        ${res.discarded && html`<p class="badge-note" style="margin-top:10px">Answered ${res.answered} of ${res.total}: does not count towards your level or plan.</p>`}
        <p class="small muted" style="margin-top:10px">${res.raw} of ${res.max} correct · ${fmtClock(res.duration)}${full ? ' · estimated Aptis scale' : ''}</p>
      </div>
      ${parts.length > 1 && html`<div class="card"><div class="stack">${parts.map(([p, v]) => html`<div class="row">
        <span style="width:60px" class="small"><b>Part ${p}</b></span>
        <div class="meter" style="flex:1"><div class="fill" style=${`width:${(100 * v.raw) / (v.max || 1)}%`}></div></div>
        <span class="num small" style="width:48px;text-align:right">${v.raw}/${v.max}</span></div>`)}</div></div>`}
      <div class="row wrap"><button class="btn ghost" style="flex:1" onClick=${onReview}>Review</button>
        ${!mock && res.attempt && res.raw < res.max && !test.id.includes('-redo-') && html`<button class="btn ghost" style="flex:1 1 100%;order:-1"
          onClick=${() => go(`run/${c}?attempt=${res.attempt}&redo=1`)}>Redo ${res.max - res.raw} mistakes</button>`}
        <button class="btn" style="flex:1" onClick=${onExit}>${mock ? 'Continue' : 'Done'}</button></div>
    </div></div>
  </div>`;
}
