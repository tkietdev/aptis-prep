// Lanza un ejercicio: elige set (el menos usado; en simulacro, de los reservados), lo carga y abre el motor.
// ?attempt=<id> abre un intento ya hecho en modo revisión (tus respuestas, las correctas y las explicaciones).
import { html, useState, useEffect, api, go, Spinner } from '../lib.js';
import { loadSet, makeTest } from '../content.js';
import { Runner } from '../runner/runner.js';
import { WritingRunner } from '../runner/writing.js';
import { SpeakingRunner } from '../runner/speaking.js';
import { Feedback } from '../runner/feedback.js';

export function Run({ c, part, q }) {
  const [set, setSet] = useState(null);
  const [att, setAtt] = useState(null);
  const [err, setErr] = useState(null);
  const mode = q.mode === 'exam' ? 'exam' : 'practice';
  const valid = { core: [1, 2], reading: [1, 2, 3, 4], listening: [1, 2, 3, 4], writing: [1, 2, 3, 4], speaking: [1, 2, 3, 4] };
  useEffect(() => {
    if (c === 'feedback') return;
    (async () => {
      try {
        if (!valid[c] || (part && !valid[c].includes(Number(part)))) throw new Error('This part does not exist.');
        let ref = q.ref;
        if (q.attempt) {
          const a = await api.get('attempts/' + q.attempt);
          setAtt(a);
          ref = a.detail?.set || (a.ref || '').replace(/-p\d$/, '');
        }
        const pool = q.pool === 'p4' ? 'p4' : c;
        if (!ref) ref = (await api.get(`next?c=${pool}${part && pool === c ? `&p=${part}` : ''}${q.mock ? '&mock=1' : ''}`)).ref;
        if (!ref) throw new Error('No exercises available for this section yet.');
        setSet(await loadSet(c, ref));
      } catch (e) { setErr(e.message); }
    })();
  }, []);
  const exit = () => go(q.back || '');
  if (c === 'feedback') return html`<${Feedback} jobId=${q.job} kind=${q.kind === 'speaking' ? 'speaking' : 'writing'} title=${q.title || (q.kind === 'speaking' ? 'Speaking' : 'Writing')} onExit=${exit} />`;
  if (err) return html`<div class="exam"><div class="exam-body"><div class="inner card" style="margin-top:40px">
    <p>${err}</p><button class="btn" onClick=${exit}>Back</button></div></div></div>`;
  if (!set) return html`<div class="exam" style="display:grid;place-items:center"><${Spinner} /></div>`;
  const mock = q.mock || null;
  if (c === 'writing') return html`<${WritingRunner} set=${set} parts=${part ? [Number(part)] : [1, 2, 3, 4]} mode=${mode} onExit=${exit} mock=${mock} />`;
  if (c === 'speaking') return html`<${SpeakingRunner} set=${set} parts=${part ? [Number(part)] : [1, 2, 3, 4]} mode=${mode} onExit=${exit} mock=${mock}
    again=${mock ? null : `run/speaking${part ? '/' + part : ''}?ref=${set.id}${q.back ? '&back=' + q.back : ''}`} />`;
  const p = att ? (att.part || null) : part;
  const test = makeTest(c, set, { part: p, mode: att ? 'practice' : mode });
  if (att && q.redo) {
    // rehacer fallos: solo las pantallas con algo mal, con esas respuestas borradas; en práctica y sin guardar
    const wrong = att.redo_wrong || att.detail?.wrong || [];   // tras rehacer: solo lo que sigues fallando
    const bad = (sc) => wrong.some((k) => k.startsWith(sc.task.id + '#'));
    const init = { ...(att.detail?.answers || {}), ...(att.redo_answers || {}) };   // las corregidas mandan
    for (const k of wrong) delete init[k.replace(/(#\d+)\.\d+$/, '$1')];
    const redo = { ...test, id: test.id + '-redo-' + att.id, title: test.title + ' · mistakes', timeLimit: null, screens: test.screens.filter(bad) };
    if (!redo.screens.length) return html`<div class="exam"><div class="exam-body"><div class="inner card" style="margin-top:40px">
      <p><b class="delta ok" style="display:inline">All mistakes corrected.</b></p><button class="btn" onClick=${exit}>Back</button></div></div></div>`;
    return html`<${Runner} test=${redo} mode="practice" onExit=${exit} initial=${init} noSave
      onDone=${(res) => {
        // sendBeacon: el navegador lo entrega aunque cierres la app justo después
        const body = JSON.stringify({ id: att.id, wrong: res.wrongKeys, srs: res.srs, answers: res.answers });
        if (!(navigator.sendBeacon && navigator.sendBeacon('api/redone', new Blob([body], { type: 'application/json' })))) {
          api.post('redone', JSON.parse(body)).catch(() => {});
        }
      }} />`;
  }
  if (att) return html`<${Runner} test=${test} mode="practice" onExit=${exit} review initial=${att.detail?.answers || {}} />`;
  return html`<${Runner} test=${test} mode=${mode} onExit=${exit} mock=${mock} />`;
}
