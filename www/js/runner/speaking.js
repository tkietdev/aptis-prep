// Speaking como en Aptis: se oye la pregunta, pitido, se graba con cuenta atrás (30 / 45 / 120 s),
// en la parte 4 un minuto de preparación. Cada respuesta se sube al terminar y el servidor la transcribe
// mientras sigues; al final Claude la corrige con la rúbrica de Aptis.
import { html, useState, useEffect, useRef, api, Icon, toast, go, useWakeLock, BcBrand, BcExamIntro } from '../lib.js';
import { Feedback } from './feedback.js';

const LIMITS = { 1: 30, 2: 45, 3: 45, 4: 120 };
const PREP4 = 60;

function pickMime() {
  const c = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

// Pasos de la sesión: una entrada por cosa que se oye/graba
export function buildSteps(set, parts) {
  const steps = [];
  for (const p of parts) {
    const P = set['p' + p];
    if (p === 4) steps.push({ part: 4, q: 0, questions: P.questions, audio: P.audio, photo: P.photo, prep: PREP4, limit: LIMITS[4] });
    else P.questions.forEach((q, i) => steps.push({ part: p, q: i, question: q, audio: P.audio?.[i], photo: P.photo, photos: P.photos, limit: LIMITS[p] }));
  }
  return steps;
}

function Ring({ total, left, mode }) {
  const r = 58, c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, left) / total);
  return html`<div class=${'ring ' + mode}>
    <svg viewBox="0 0 132 132"><circle class="bg" cx="66" cy="66" r=${r} /><circle class="fg" cx="66" cy="66" r=${r}
      stroke-dasharray=${c} stroke-dashoffset=${off} /></svg>
    <div class="secs">${Math.max(0, Math.ceil(left))}</div>
    <div class="lbl">${mode === 'prep' ? 'prep' : mode === 'rec' ? html`<span class="recdot"></span> rec` : ''}</div>
  </div>`;
}

// Ruido de sala: interruptor de verdad (encendido / apagado se ve), con el icono de gente
function NoiseToggle({ on, onClick, compact }) {
  return html`<button class=${'switch' + (on ? ' on' : '')} onClick=${onClick} aria-pressed=${on}
    title="Exam room noise: like test day, with other candidates speaking">
    <span style="width:22px;height:22px;display:inline-flex"><${Icon} name="crowd" /></span>${compact ? '' : 'Room noise'}<span class="track"></span></button>`;
}

const sstore = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
};

function Vu({ level }) {
  return html`<div class="vu">${Array.from({ length: 16 }, (_, i) => {
    const h = 4 + Math.max(0, level * 30 - Math.abs(i - 7.5) * 2.2) * (0.6 + ((i * 37) % 10) / 25);
    return html`<i style=${`height:${Math.min(30, h)}px`}></i>`;
  })}</div>`;
}

export function SpeakingRunner({ set, parts, mode, onExit, mock, again }) {
  const steps = buildSteps(set, parts);
  // la corrección en curso sobrevive a una recarga (la sesión se guarda al enviarla)
  const jkey = `s:${set.id}:${parts.join('')}:${mode}:${mock || ''}`;
  const alive = useRef(true);
  const [sendErr, setSendErr] = useState(false);
  const [phase, setPhase] = useState('intro'); // intro → check → ready → run → done
  useWakeLock(phase === 'ready' || phase === 'run');   // 12 min sin tocar la pantalla: que no se bloquee grabando
  const [si, setSi] = useState(0);
  const [stage, setStage] = useState('idle'); // listen | prep | rec | saving
  const [left, setLeft] = useState(0);
  const [level, setLevel] = useState(0);
  const [notes, setNotes] = useState('');
  const [job, setJob] = useState(() => sstore.get(jkey));
  const [uploads, setUploads] = useState({});
  const session = useRef(`${set.id}-${Date.now().toString(36)}`);
  const stream = useRef(null);
  const ctx = useRef(null);
  const analyser = useRef(null);
  const recorder = useRef(null);
  const player = useRef(null);
  const timer = useRef(null);
  const started = useRef(Date.now());
  const stepRef = useRef(0);
  const sala = useRef(null);
  const [noise, setNoise] = useState(() => { try { return (localStorage.getItem('speak:noise') ?? (mode === 'exam' ? '1' : '0')) === '1'; } catch { return mode === 'exam'; } });
  const toggleNoise = () => {
    const v = !noise;
    setNoise(v);
    try { localStorage.setItem('speak:noise', v ? '1' : '0'); } catch { /* */ }
    if (sala.current) { if (v && phase === 'run') sala.current.play().catch(() => {}); else sala.current.pause(); }
  };

  useEffect(() => () => {
    // salir a mitad: se corta todo y lo que se estaba grabando NO se sube ni sigue la sesión
    alive.current = false;
    clearInterval(timer.current);
    if (player.current) { player.current.onended = null; player.current.pause(); }
    if (recorder.current) recorder.current.onstop = null;
    try { recorder.current && recorder.current.state !== 'inactive' && recorder.current.stop(); } catch { /* */ }
    stream.current && stream.current.getTracks().forEach((t) => t.stop());
    ctx.current && ctx.current.close();
    sala.current && sala.current.pause();
  }, []);

  // medidor de nivel del micro (también sirve de comprobación al empezar)
  useEffect(() => {
    let raf;
    const loop = () => {
      if (analyser.current) {
        const d = new Uint8Array(analyser.current.fftSize);
        analyser.current.getByteTimeDomainData(d);
        let s = 0;
        for (const v of d) s += ((v - 128) / 128) ** 2;
        setLevel(Math.min(1, Math.sqrt(s / d.length) * 4));
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);

  async function openMic() {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      ctx.current = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.current.resume();
      const src = ctx.current.createMediaStreamSource(stream.current);
      analyser.current = ctx.current.createAnalyser();
      analyser.current.fftSize = 512;
      src.connect(analyser.current);
      // desbloquear el reproductor de preguntas con este gesto (iOS)
      player.current = new Audio();
      player.current.playsInline = true;
      // ruido de sala (como el día del examen): se desbloquea con este mismo gesto
      sala.current = new Audio('audio/sala.mp3');
      sala.current.loop = true;
      sala.current.volume = 0.5; // iOS ignora volume: el fichero ya va bajito
      setPhase('ready');
    } catch (e) {
      toast('Microphone access denied: ' + e.message, 6000);
    }
  }

  function beep() {
    const c = ctx.current;
    if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.4);
  }

  function countdown(secs, onEnd) {
    clearInterval(timer.current);
    const t0 = Date.now();
    setLeft(secs);
    timer.current = setInterval(() => {
      const l = secs - (Date.now() - t0) / 1000;
      setLeft(l);
      if (l <= 0) { clearInterval(timer.current); onEnd(); }
    }, 200);
  }

  function playAudio(src) {
    return new Promise((resolve) => {
      if (!src || !player.current) return setTimeout(resolve, 1500);
      const a = player.current;
      a.src = src;
      a.onended = () => resolve();
      a.onerror = () => resolve();
      a.play().catch(() => resolve());
    });
  }

  async function runStep(k) {
    if (!alive.current) return;
    stepRef.current = k;
    setSi(k);
    const step = steps[k];
    setStage('listen');
    if (k === 0 || steps[k - 1].part !== step.part) {
      // presentación de la parte, como en el examen («…when you hear this sound» + pitido)
      await playAudio(`audio/speaking/intro-p${step.part}.mp3`);
      if (stepRef.current !== k || !alive.current) return;
      beep();
      await new Promise((r) => setTimeout(r, 1200));
    }
    await playAudio(step.audio);
    if (stepRef.current !== k || !alive.current) return;
    if (step.prep) {
      setStage('prep');
      beep();
      await new Promise((res) => countdown(step.prep, res));
      if (stepRef.current !== k || !alive.current) return;
    }
    beep();
    startRecording(step, k);
  }

  function startRecording(step, k) {
    if (!alive.current) return;
    const mime = pickMime();
    const chunks = [];
    const rec = new MediaRecorder(stream.current, mime ? { mimeType: mime } : undefined);
    recorder.current = rec;
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/mp4').split(';')[0] });
      upload(step, blob);
      next(k);
    };
    rec.start(1000);
    setStage('rec');
    countdown(step.limit, () => rec.state !== 'inactive' && rec.stop());
  }

  function stopEarly() {
    clearInterval(timer.current);
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }

  // Una respuesta que no sube se guarda aquí y se reintenta al acabar: antes se tiraba y la sesión se corregía
  // sin ella (una banda menos). Sin aviso a mitad de sesión, que distrae mientras contestas la siguiente.
  const failed = useRef({});
  async function upload(step, blob) {
    const key = `${step.part}.${step.q}`;
    setUploads((u) => ({ ...u, [key]: 'up' }));
    const q = new URLSearchParams({ session: session.current, ref: set.id, part: step.part, q: step.q, limit: step.limit });
    for (let tries = 0; tries < 3; tries++) {
      try {
        await fetch('api/speaking/upload?' + q, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type } })
          .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); });
        delete failed.current[key];
        setUploads((u) => ({ ...u, [key]: 'ok' }));
        return;
      } catch (e) { await new Promise((r) => setTimeout(r, 1500 * (tries + 1))); }
    }
    failed.current[key] = { step, blob };
    setUploads((u) => ({ ...u, [key]: 'error' }));
  }

  function next(k) {
    if (!alive.current) return;
    if (k + 1 < steps.length) {
      setStage('gap');
      setTimeout(() => runStep(k + 1), 1200);
    } else {
      setStage('saving');
      setPhase('done');
      sala.current && sala.current.pause();
    }
  }

  async function finish() {
    // esperar a que terminen las subidas
    for (let i = 0; i < 40 && Object.values(uploadsRef.current).some((v) => v === 'up'); i++) await new Promise((r) => setTimeout(r, 500));
    for (const { step, blob } of Object.values(failed.current)) await upload(step, blob);
    const lost = Object.keys(failed.current).length;
    if (lost) {
      toast(`${lost === 1 ? 'One response failed' : lost + ' responses failed'} to upload. Check your connection and retry.`, 6000);
      setSendErr(true);
      return;
    }
    try {
      const j = await api.post('speaking/finish', {
        session: session.current, ref: set.id, parts, part: parts.length === 1 ? parts[0] : 0,
        mode: mock ? 'mock' : mode, mock, duration_s: Math.round((Date.now() - started.current) / 1000), notes,
      });
      stream.current && stream.current.getTracks().forEach((t) => t.stop());
      sstore.set(jkey, j.job);
      setJob(j.job);
      setSendErr(false);
    } catch (e) { toast('Failed to submit: ' + e.message, 5000); setSendErr(true); }
  }
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  useEffect(() => { if (phase === 'done' && !job) finish(); }, [phase]);

  if (job) return html`<${Feedback} jobId=${job} kind="speaking" title=${set.title} set=${set} mock=${mock}
    again=${again && (() => { sstore.del(jkey); go(`${again}${again.includes('?') ? '&' : '?'}n=${Date.now()}`); })}
    onExit=${() => { sstore.del(jkey); onExit(); }} />`;

  if (phase === 'intro') {
    const mins = Math.round(steps.reduce((s, x) => s + x.limit + (x.prep || 0), 0) / 60);
    return html`<${BcExamIntro}
      subtitle=${mock ? 'Aptis General Mock Test' : 'Aptis General Practice Test'}
      title=${`${set.title}${parts.length === 1 ? ` · Part ${parts[0]}` : ''}`}
      questionsValue=${steps.length}
      description=${`Listen to each prompt and record your spoken response after the tone (~${mins} minutes). Microphone access is required to complete this assessment.`}
      onStart=${() => setPhase('check')}
      onExit=${onExit} />`;
  }

  const step = steps[si];
  const partTitle = { 1: 'Personal information', 2: 'Describe, express opinions', 3: 'Describe and compare', 4: 'Personal experience & abstract topic' }[step.part];

  return html`<div class="exam" data-c="speaking">
    <div class="exam-bar">
      <button class="iconbtn" onClick=${() => (phase === 'check' || phase === 'ready' || confirm('Exit? This session will be lost.')) && onExit()} aria-label="Exit"><${Icon} name="close" /></button>
      <div class="brand" style="gap:8px"><${BcBrand} compact /></div>
      <div class="ttl"><b>${set.title}</b><span>Part ${step.part} · ${partTitle}</span></div>
      ${phase === 'run' && html`<${NoiseToggle} on=${noise} onClick=${toggleNoise} compact />`}
      <span class="small faint num">${si + 1}/${steps.length}</span>
    </div>
    <div class="exam-progress"><i style=${`width:${((si + (phase === 'done' ? 1 : 0)) / steps.length) * 100}%`}></i></div>
    <div class="exam-body"><div class="inner">
      ${phase === 'check' && html`<div class="rec" style="padding-top:40px">
        <div class="ring"><svg viewBox="0 0 132 132"><circle class="bg" cx="66" cy="66" r="58" /></svg>
          <button class="playbtn" style="width:84px;height:84px;background:var(--speaking)" onClick=${openMic} aria-label="Enable microphone"><${Icon} name="mic" /></button></div>
        <p class="muted small">${steps.length} responses · ${Math.round(steps.reduce((s, x) => s + x.limit + (x.prep || 0), 0) / 60)} min</p>
        <p class="small faint">Click the microphone icon to test audio and begin</p>
      </div>`}
      ${phase === 'ready' && html`<div class="rec" style="padding-top:40px">
        <div class="row" style="gap:10px;color:${level > 0.08 ? 'var(--speaking)' : 'var(--ink-3)'}">
          <span style="width:26px;height:26px;display:inline-flex"><${Icon} name="mic" /></span><${Vu} level=${level} /></div>
        <button class="btn tint" style="min-width:180px;margin-top:8px" onClick=${() => { setPhase('run'); if (noise && sala.current) sala.current.play().catch(() => {}); runStep(0); }}>Start Recording</button>
        <${NoiseToggle} on=${noise} onClick=${toggleNoise} />
      </div>`}
      ${(phase === 'run' || phase === 'done') && html`<div>
        ${step.photos ? html`<div class="photos2">${step.photos.map((p) => html`<img class="photo" src=${p.src} alt=${p.alt || ''} />`)}</div>`
          : step.photo ? html`<img class="photo" src=${step.photo.src} alt=${step.photo.alt || ''} />` : null}
        ${step.questions ? html`<ol class="question" style="padding-left:24px;font-size:18px">${step.questions.map((q) => html`<li style="margin:6px 0">${q}</li>`)}</ol>`
          : html`<div class="question">${step.question}</div>`}
        <div class="rec">
          ${stage === 'listen' && html`<div class="waiting"><span class="recdot" style="background:var(--speaking)"></span> Listening…</div>`}
          ${stage === 'prep' && html`<textarea class="answer" rows="3" placeholder="notes" value=${notes} onInput=${(e) => setNotes(e.target.value)}></textarea>
            <${Ring} total=${step.prep} left=${left} mode="prep" />`}
          ${stage === 'rec' && step.prep && notes && html`<div class="model-answer small" style="width:100%">${notes}</div>`}
          ${stage === 'rec' && html`<${Ring} total=${step.limit} left=${left} mode="rec" /><${Vu} level=${level} />
            <button class="btn ghost sm" style=${step.limit - left < 10 ? 'visibility:hidden' : ''} onClick=${stopEarly}>Finish response</button>`}
          ${(stage === 'gap' || (stage === 'saving' && !sendErr)) && html`<div class="waiting"><span class="spinner"></span></div>`}
          ${sendErr && html`<button class="btn tint" onClick=${finish}>Retry upload</button>`}
        </div>
      </div>`}
    </div></div>
  </div>`;
}
