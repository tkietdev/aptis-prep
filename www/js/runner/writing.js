// Writing: las 4 partes como en Aptis (club/curso, chat, dos emails). Corrige Claude en el servidor.
import { html, useState, useEffect, useRef, useMemo, api, fmtClock, Icon, toast, wordCount, go, BcBrand, BcExamIntro } from '../lib.js';
import { Feedback } from './feedback.js';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

// El informal real pide «about 50 words»: 40-60 en verde
export const WRITING_LIMITS = { 2: [20, 30], 3: [30, 40], informal: [40, 60], formal: [120, 150] };
// «Recommended time» de cada parte en el examen real (P4: 10 min el informal + 20 el formal)
const REC = { 1: 3, 2: 7, 3: 10, 4: 30 };
// Tope duro para que no se desboque (150 % del máximo; en TestReach hay contador, el tope exacto no está documentado)
const CAP = (range) => Math.round(range[1] * 1.5);

function WordCounter({ text, range }) {
  const n = wordCount(text);
  const [lo, hi] = range;
  const cls = n >= CAP(range) ? 'over cap' : n >= lo && n <= hi ? 'ok' : n > hi ? 'over' : '';
  return html`<div class=${'wc ' + cls}><div class="range"><i style=${`width:${Math.min(100, (100 * n) / hi)}%`}></i></div>
    <span>${n} / ${lo}–${hi}</span></div>`;
}

function Area({ value, onInput, range, rows = 5, placeholder }) {
  const input = (e) => {
    const v = e.target.value;
    if (range && wordCount(v) > CAP(range)) {
      // en el tope no entra la palabra nueva (antes se recortaba el final: escribir en medio borraba la última)
      const prev = value || '';
      const pos = Math.max(0, e.target.selectionStart - (v.length - prev.length));
      e.target.value = prev;
      try { e.target.setSelectionRange(pos, pos); } catch { /* */ }
      return;
    }
    onInput(v);
  };
  return html`<div><textarea class="answer" rows=${rows} value=${value || ''} placeholder=${placeholder || ''}
    autocapitalize="sentences" spellcheck=${false} autocorrect=${false} onInput=${input}></textarea>
    ${range && html`<${WordCounter} text=${value} range=${range} />`}</div>`;
}

// Pantallas: una por parte
function PartView({ set, part, r, setR }) {
  if (part === 1) return html`<div>
    <div class="prompt-box">${set.p1.context}</div>
    <div class="stack">${set.p1.questions.map((q, i) => html`<div>
      <label class="field-label">${q}</label>
      <input class="answer" value=${r.p1?.[i] || ''} autocapitalize="sentences" spellcheck=${false} autocorrect=${false}
        onInput=${(e) => { const a = (r.p1 || Array(5).fill('')).slice(); a[i] = e.target.value; setR({ ...r, p1: a }); }} />
    </div>`)}</div></div>`;
  if (part === 2) return html`<div>
    <div class="prompt-box">${set.p2.context}</div>
    <label class="field-label">${set.p2.question}</label>
    <${Area} value=${r.p2} onInput=${(v) => setR({ ...r, p2: v })} range=${WRITING_LIMITS[2]} rows=${4} />
  </div>`;
  if (part === 3) return html`<div>
    <div class="prompt-box">${set.p3.context}</div>
    <div class="chat">${set.p3.messages.map((m, i) => html`<div>
      <div class="bubble"><div class="who">${m.who}</div>${m.text}</div>
      <div style="margin:8px 0 16px 18px"><${Area} value=${r.p3?.[i]} rows=${4} range=${WRITING_LIMITS[3]}
        onInput=${(v) => { const a = (r.p3 || ['', '', '']).slice(); a[i] = v; setR({ ...r, p3: a }); }} /></div>
    </div>`)}</div></div>`;
  return html`<div>
    <div class="prompt-box"><div class="small faint" style="margin-bottom:6px">${set.p4.from}</div>
      <div style="white-space:pre-wrap">${set.p4.message}</div></div>
    <label class="field-label">${set.p4.informal}</label>
    <${Area} value=${r.p4i} onInput=${(v) => setR({ ...r, p4i: v })} range=${WRITING_LIMITS.informal} rows=${4} />
    <label class="field-label" style="margin-top:22px">${set.p4.formal}</label>
    <${Area} value=${r.p4f} onInput=${(v) => setR({ ...r, p4f: v })} range=${WRITING_LIMITS.formal} rows=${10} />
  </div>`;
}

const TITLES = { 1: 'Word-level writing', 2: 'Short text writing', 3: 'Three written responses', 4: 'Formal and informal writing' };

export function WritingRunner({ set, parts, mode, onExit, mock }) {
  const skey = `w:${set.id}:${parts.join('')}:${mode}:${mock || ''}`;
  const saved = useMemo(() => store.get(skey), []);
  const [started, setStarted] = useState(!!(saved || saved?.job));
  const [i, setI] = useState(saved?.i || 0);
  const [r, setR] = useState(saved?.r || {});
  const [job, setJob] = useState(saved?.job || null);
  const [, setTick] = useState(0);
  const body = useRef(null);
  const limit = mode === 'exam' && parts.length === 4 ? 50 * 60 : null;
  const sending = useRef(false);
  // el reloj solo corre con la pantalla abierta y visible (como runner.js): antes contaba desde que se abrió y, al
  // volver tras una hora fuera, se enviaba solo un examen a medias que contaba para el nivel
  const spent = useRef(saved?.spent || 0);
  const openedAt = useRef(document.visibilityState === 'visible' ? Date.now() : null);
  const elapsedNow = () => spent.current + (openedAt.current ? (Date.now() - openedAt.current) / 1000 : 0);
  const elapsed = elapsedNow();
  const remaining = limit ? limit - elapsed : null;
  const rec = parts.reduce((s, p) => s + REC[p], 0) * 60;
  const part = parts[i];
  // práctica: antes de enviar, tus errores más repetidos (en examen y simulacro no: como el día del examen)
  const practice = mode !== 'exam' && !mock;
  const [checks, setChecks] = useState(null);
  const [sheet, setSheet] = useState(false);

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
  useEffect(() => { if (practice) api.get('mistakes?c=writing').then((m) => setChecks(m.top || [])).catch(() => setChecks([])); }, []);
  const save = () => { if (!latest.gone) store.set(skey, { i, r, spent: elapsedNow(), job }); };
  const latest = useRef(save);
  latest.current = save;
  useEffect(save, [i, r, job, Math.floor(elapsed / 5)]);
  useEffect(() => () => latest.current(), []);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [i]);
  useEffect(() => { if (remaining !== null && remaining <= 0 && !job) submit(true); }, [Math.floor(elapsed)]);

  function problems() {
    const out = [];
    const short = (t, lo) => wordCount(t) < lo;
    if (parts.includes(1) && (r.p1 || []).filter((x) => x && x.trim()).length < 5) out.push('Part 1 incomplete');
    if (parts.includes(2) && short(r.p2, 20)) out.push(`Part 2: ${wordCount(r.p2)} words (20-30)`);
    if (parts.includes(3)) (r.p3 || ['', '', '']).forEach((t, i) => short(t, 30) && out.push(`Part 3, reply ${i + 1}: ${wordCount(t)} words (30-40)`));
    if (parts.includes(4) && short(r.p4i, 40)) out.push(`Informal email: ${wordCount(r.p4i)} words (~50)`);
    if (parts.includes(4) && short(r.p4f, 120)) out.push(`Formal email: ${wordCount(r.p4f)} words (120-150)`);
    return out;
  }

  async function submit(timeout = false) {
    if (sending.current || job) return;
    sending.current = true;
    const responses = {};
    if (parts.includes(1)) responses.p1 = (r.p1 || []).map((x) => x || '');
    if (parts.includes(2)) responses.p2 = r.p2 || '';
    if (parts.includes(3)) responses.p3 = (r.p3 || ['', '', '']).map((x) => x || '');
    if (parts.includes(4)) responses.p4 = { informal: r.p4i || '', formal: r.p4f || '' };
    try {
      const j = await api.post('writing', {
        ref: set.id, parts, part: parts.length === 1 ? parts[0] : 0, mode: mock ? 'mock' : mode, mock,
        responses, duration_s: Math.round(elapsed), timeout,
      });
      setJob(j.job);
    } catch (e) { toast('Failed to submit: ' + e.message, 5000); sending.current = false; }
  }

  // al cerrar la corrección se olvida el borrador (y la limpieza al desmontar ya no lo vuelve a escribir)
  const forget = () => { latest.gone = true; store.del(skey); };
  if (job) return html`<${Feedback} jobId=${job} kind="writing" title=${set.title} onExit=${() => { forget(); onExit(); }} mock=${mock}
    again=${mock ? null : () => { forget(); go(`run/writing${parts.length === 1 ? '/' + parts[0] : ''}?ref=${set.id}&n=${Date.now()}`); }} />`;

  if (!started) {
    return html`<${BcExamIntro}
      subtitle=${mock ? 'Aptis General Mock Test' : 'Aptis General Practice Test'}
      title=${`${set.title}${parts.length === 1 ? ` · Part ${parts[0]}` : ''}`}
      questionsLabel="Number of Parts"
      questionsValue=${parts.length}
      description=${mode === 'exam' ? 'Complete all four Writing tasks within 50 minutes. Your answers are graded against the official Aptis Writing scales.' : 'Practice Writing tasks at your own pace. Your draft is saved automatically on this device.'}
      onStart=${() => setStarted(true)}
      onExit=${onExit} />`;
  }

  const isLast = i === parts.length - 1;
  const send = () => {
    const pr = problems();
    if (practice && checks?.length && parts.some((p) => p > 1)) return setSheet(true);
    const left = remaining !== null && remaining > 300 ? `You have ${Math.floor(remaining / 60)} min left to review.\n\n` : '';
    if (confirm(left + (pr.length ? `Note:\n· ${pr.join('\n· ')}\n\nSubmit anyway?` : 'Submit for grading?'))) submit();
  };
  const over = remaining === null && elapsed > rec;
  return html`<div class="exam" data-c="writing">
    <div class="exam-bar">
      <button class="iconbtn" onClick=${() => confirm('Exit? Your draft is saved on this device.') && onExit()} aria-label="Exit"><${Icon} name="close" /></button>
      <div class="brand" style="gap:8px"><${BcBrand} compact /></div>
      <div class="ttl"><b>${set.title}</b><span>Part ${part} · ${TITLES[part]}${remaining !== null ? ` · ${REC[part]} min` : ''}</span></div>
      <div class=${'timer' + ((remaining !== null && remaining < 300) || over ? ' low' : '')} style=${remaining === null && !over ? 'background:transparent;color:var(--ink-3);font-weight:500;border-color:transparent' : ''}>
        ${remaining !== null ? fmtClock(remaining) : html`${fmtClock(elapsed)}<span style="opacity:.55"> / ${fmtClock(rec)}</span>`}</div>
    </div>
    <div class="exam-progress"><i style=${`width:${((i + 1) / parts.length) * 100}%`}></i></div>
    <div class="exam-body" ref=${body}><div class="inner">
      <${PartView} set=${set} part=${part} r=${r} setR=${setR} />
    </div></div>
    <div class="exam-foot">
      <button class="btn ghost sm" disabled=${i === 0} onClick=${() => setI(i - 1)} aria-label="Previous"><${Icon} name="back" /> Back</button>
      <div class="qn"><div class="qdots">${parts.map((p, k) => html`<i class=${k === i ? 'on' : ''} onClick=${() => setI(k)}></i>`)}</div></div>
      <button class="btn sm tint" onClick=${() => (isLast ? send() : setI(i + 1))}>${isLast ? 'Submit' : 'Next'}</button>
    </div>
    ${sheet && html`<div class="qsheet" onClick=${(e) => e.target === e.currentTarget && setSheet(false)}><div class="panel">
      <div class="caps" style="margin-bottom:6px">Before submitting</div>
      ${problems().map((p) => html`<span class="pill bad" style="margin:0 6px 6px 0;display:inline-block">${p}</span>`)}
      ${checks.map((m) => html`<div class="fb-item bad">
        <div class="row"><b style="flex:1">${m.label}</b><span class="small faint num">×${m.n}</span></div>
        <div class="fix small"><del>${m.examples[0].original}</del> → <ins>${m.examples[0].corrected}</ins></div>
      </div>`)}
      <div class="row" style="margin-top:14px"><button class="btn ghost" style="flex:1" onClick=${() => setSheet(false)}>Review</button>
        <button class="btn" style="flex:1" onClick=${() => { setSheet(false); submit(); }}>Submit</button></div>
    </div></div>`}
  </div>`;
}
