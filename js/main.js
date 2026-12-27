import { get, pref } from './db.js';
import { h, icon, ibtn, toast } from './ui.js';
import { TEXT_CSS } from './richtext.js';
import { openHome, noteInfo, pickNote, pickBeside, showLinks } from './home.js';
import { openInk } from './editor.js';
import { openTyped, viewTyped } from './typed.js';

document.head.append(Object.assign(document.createElement('style'), { textContent: TEXT_CSS }));
const root = document.getElementById('app');
let view = null, side = null, nextSide = null, busy = Promise.resolve();

/* ---------- the other half of the screen: a second note, to read ---------- */
async function openSide(id) {
  if (!id || !view?.work) return;
  await view.flush(); await closeSide();
  const note = await get('notes', id); if (!note) return toast('This note no longer exists');
  const body = h('div', { class: 'sidebody' }), same = id === view.note.id;
  const el = h('section', { class: 'side', 'aria-label': 'Second note' }, h('div', { class: 'sidebar' },
    h('button', { class: 'sidename', title: 'Show something else', onclick: choose }, h('span', {}, note.title || 'Untitled'), icon('down2')),
    !same && ibtn('pen', 'Write in this note', () => { nextSide = view.note.id; location.hash = '#/note/' + id; }),
    ibtn('swap', 'Swap sides', () => { pref.set('sideRight', !pref.get('sideRight', false)); mountSide(); }), ibtn('close', 'Close this half', closeSide)), body);
  const grip = h('div', { class: 'grip', role: 'separator', 'aria-label': 'Drag to resize' }); let drag = false;
  grip.onpointerdown = e => { drag = true; try { grip.setPointerCapture(e.pointerId); } catch {} e.preventDefault(); };
  grip.onpointermove = e => {
    if (!drag) return; const r = view.work.getBoundingClientRect(), col = getComputedStyle(view.work).flexDirection.startsWith('column');
    let k = col ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width; if (pref.get('sideRight', false)) k = 1 - k;
    k = Math.min(.75, Math.max(.25, k)); pref.set('sideSize', k); el.style.setProperty('--s', k * 100 + '%');
  };
  grip.onpointerup = grip.onpointercancel = () => { drag = false; };
  el.style.setProperty('--s', pref.get('sideSize', .5) * 100 + '%');
  side = { id, el, grip }; mountSide();
  side.view = await (note.kind === 'text' ? viewTyped(note, body) : openInk(note, body, { view: true }));
}
function mountSide() {
  if (!side || !view?.work) return;
  if (!side.el.isConnected || side.el.parentElement !== view.work) view.work.append(side.el, side.grip);
  view.work.classList.toggle('right', pref.get('sideRight', false));
}
async function closeSide() { const s = side; side = null; if (s) { s.el.remove(); s.grip.remove(); await s.view?.close(); } }
const choose = async () => { if (view) openSide(await pickBeside(view.note)); };

const route = () => { busy = busy.then(show).catch(e => { console.error(e); toast('Something went wrong. Reload the app.'); }); return busy; };
async function show() {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  if (view) { const v = view; view = null; await v.close(); }
  const id = location.hash.match(/^#\/note\/([\w-]+)$/)?.[1], note = id && await get('notes', id);
  if (id && !note) { toast('This note no longer exists'); history.replaceState(null, '', '#/'); }
  document.title = note ? (note.title || 'Untitled') + ' · Heft' : 'Heft';
  const want = nextSide; nextSide = null;
  // Never keep an old copy beside the note that is now being edited
  if (!note || want || side?.id === id) { const again = side?.id === id && !want && note?.kind === 'ink'; await closeSide(); if (again) nextSide = id; }
  if (!note) { nextSide = null; view = await openHome(root); return; }
  const v = await (note.kind === 'text' ? openTyped : openInk)(note, root, {
    pickNote: () => pickNote([note.id]), showLinks: n => showLinks(n, openSide), beside: choose, leave: () => { location.hash = '#/'; },
    noteInfo: n => noteInfo(n, async () => { const x = view; view = null; await x?.close(); })
  });
  view = v;
  const show2 = want || nextSide; nextSide = null;
  if (show2) await openSide(show2); else mountSide();
}
addEventListener('hashchange', route);
document.addEventListener('click', e => { const a = e.target.closest?.('a[data-note]'); if (a) { e.preventDefault(); if (a.closest('.side')) openSide(a.dataset.note); else location.hash = '#/note/' + a.dataset.note; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) view?.flush(); });
addEventListener('pagehide', () => view?.flush());
route();
navigator.storage?.persist?.(); // ask the browser never to clear the notes
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('offline mode unavailable', e));
