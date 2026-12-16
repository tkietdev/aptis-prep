// Raíz de la app: cabecera con cuenta atrás, rutas y barra de pestañas.
import { html, render, useState, useEffect, useRoute, api, Icon, Spinner, go, BcBrand } from './lib.js';
import { LEVEL } from './scoring.js';
import { Today } from './views/today.js';
import { Practice } from './views/practice.js';
import { Mock } from './views/mock.js';
import { Review } from './views/review.js';
import { Guide } from './views/guide.js';
import { Progress } from './views/progress.js';
import { Run } from './views/run.js';
import { History } from './views/history.js';
import { flushOutbox } from './runner/runner.js';

// exam: el de /api/state (fecha y hora de APTIS_EXAM_DATE y APTIS_EXAM_TIME)
function Countdown({ exam }) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((x) => x + 1), 30000); return () => clearInterval(t); }, []);
  if (!exam) return null;
  const ms = new Date(exam.at) - Date.now();
  if (ms <= -12 * 36e5) return html`<div class="clock"><div class="big">Done</div><div class="sub">results in a few days</div></div>`;
  if (ms <= 0) return html`<div class="clock"><div class="big">Today!</div><div class="sub">${exam.time}</div></div>`;
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  const day = new Date(exam.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return html`<div class="clock"><div class="big num">${d}<span class="small">d </span>${h}<span class="small">h</span></div>
    <div class="sub">${day} · ${exam.time}</div></div>`;
}

const TABS = [
  ['', 'today', 'Today'], ['practicar', 'practice', 'Practice'], ['simulacro', 'mock', 'Mock Test'],
  ['repaso', 'review', 'Review'], ['guia', 'guide', 'Guide'],
];

function App() {
  const route = useRoute();
  const [p0, p1, p2] = route.parts;
  const [st, setSt] = useState(null);
  const [err, setErr] = useState(null);
  const refresh = () => api.get('state').then((s) => { setSt(s); setErr(null); }).catch((e) => setErr(e.message));
  useEffect(() => { refresh(); }, [route.parts.join('/')]);
  // intentos que no se pudieron guardar (sin red): al abrir, al volver a la app (en iOS la app instalada casi nunca
  // se arranca en frío) y al recuperar la conexión
  useEffect(() => {
    const flush = () => flushOutbox().then(refresh);
    flush();
    const f = () => document.visibilityState === 'visible' && flush();
    document.addEventListener('visibilitychange', f);
    addEventListener('online', flush);
    return () => { document.removeEventListener('visibilitychange', f); removeEventListener('online', flush); };
  }, []);

  // key = ruta completa: saltar de un ejercicio a otro monta el motor de cero (sin estado del anterior)
  if (p0 === 'run') return html`<${Run} key=${location.hash} c=${p1} part=${p2} q=${route.q} />`;

  let view;
  if (!st && !err) view = html`<div style="padding:60px 0;display:grid;place-items:center"><${Spinner} /></div>`;
  else if (err && !st) view = html`<div class="card"><b>Cannot reach server.</b><p class="small muted">${err}</p></div>`;
  else if (!p0 || p0 === 'hoy') view = html`<${Today} st=${st} />`;
  else if (p0 === 'practicar') view = html`<${Practice} st=${st} />`;
  else if (p0 === 'simulacro') view = html`<${Mock} st=${st} refresh=${refresh} />`;
  else if (p0 === 'repaso') view = html`<${Review} st=${st} refresh=${refresh} />`;
  else if (p0 === 'guia') view = html`<${Guide} tab=${p1} />`;
  else if (p0 === 'historial') view = html`<${History} day=${p1} />`;
  else if (p0 === 'progreso') view = html`<${Progress} st=${st} c=${p1} />`;
  else view = html`<p>Page not found. <a href="#/">Return home</a></p>`;

  const active = p0 === 'progreso' || p0 === 'historial' ? '' : (p0 || '');
  return html`
    <header class="top">
      <a class="brand" href="#/"><${BcBrand} /><span class="bc-sub">ESOL General · Target ${LEVEL}</span></a>
      <${Countdown} exam=${st?.exam} />
    </header>
    <main>${view}</main>
    <div class="tabbar"><nav>${TABS.map(([path, icon, label]) => html`
      <a href=${'#/' + path} class=${active === path || (path === '' && p0 === 'hoy') ? 'on' : ''}>
        <${Icon} name=${icon} />${label}
        ${icon === 'review' && st?.srs_due > 0 && html`<span class="badge">${st.srs_due > 99 ? '99+' : st.srs_due}</span>`}
      </a>`)}</nav></div>`;
}

render(html`<${App} />`, document.getElementById('app'));
