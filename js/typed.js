// Typed notes: one long sheet with formatting, for phone and PC keyboards.
import { h, ibtn, toast, menu, pickFiles, debounce } from './ui.js';
import { save, saveBlob, get } from './db.js';
import { makeEditable, formatBar, sanitize } from './richtext.js';
import { fileToCanvas } from './scan.js';

// Read-only version for the other half of the screen
export async function viewTyped(note, root) {
  const urls = [], text = h('div', { class: 'sheet rich' }); text.innerHTML = sanitize(note.html);
  for (const i of text.querySelectorAll('img[data-blob]')) { const b = await get('blobs', i.dataset.blob); if (b) { i.src = URL.createObjectURL(b.data); urls.push(i.src); } }
  root.replaceChildren(h('div', { class: 'paper read' }, text));
  return { note, flush() {}, close() { urls.forEach(u => URL.revokeObjectURL(u)); } };
}

export async function openTyped(note, root, { pickNote, showLinks, noteInfo, leave, beside }) {
  const urls = [];
  const store = debounce(() => { note.html = sanitize(ed.innerHTML); return save('notes', note); }, 400);
  const ed = h('div', { class: 'sheet', 'data-hint': 'Start writing…', 'aria-label': 'Note text' });
  const hint = () => ed.classList.toggle('empty', !ed.textContent.trim() && !ed.querySelector('img,li'));
  const changed = () => { hint(); store(); };
  ed.innerHTML = sanitize(note.html); makeEditable(ed, changed);
  const show = async () => { for (const i of ed.querySelectorAll('img[data-blob]')) if (!i.src) { const b = await get('blobs', i.dataset.blob); if (b) { i.src = URL.createObjectURL(b.data); urls.push(i.src); } } };
  const image = async () => {
    const s = getSelection(), r = s.rangeCount && ed.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
    const [f] = await pickFiles('image/*'); if (!f) return;
    try {
      const c = await fileToCanvas(f, 1600), blob = await new Promise(ok => c.toBlob(ok, f.type === 'image/png' ? 'image/png' : 'image/jpeg', .88));
      const im = h('img', { 'data-blob': await saveBlob(blob) }), p = h('p', {}, im), after = h('p', {}, h('br'));
      let at = r && (r.endContainer.nodeType === 3 ? r.endContainer.parentElement : r.endContainer); while (at && at !== ed && at.parentElement !== ed) at = at.parentElement;
      if (at && at !== ed) at.after(p, after); else ed.append(p, after);
      await show(); changed();
    } catch (e) { console.error(e); toast('This picture could not be opened'); }
  };
  const title = h('input', { class: 'title', value: note.title, placeholder: 'Untitled', 'aria-label': 'Title', oninput: () => { note.title = title.value; store(); } });
  const work = h('div', { class: 'work' }, h('div', { class: 'paper', onclick: e => { if (e.target === e.currentTarget) ed.focus(); } }, h('h1', { class: 'printtitle' }), ed));
  root.replaceChildren(h('div', { class: 'editor typed' },
    h('div', { class: 'bar' }, ibtn('back', 'Back to notes', leave), title,
      ibtn('undo', 'Undo', () => { ed.focus(); document.execCommand('undo'); }), ibtn('redo', 'Redo', () => { ed.focus(); document.execCommand('redo'); }),
      ibtn('split', 'Split screen', beside), ibtn('link', 'Links', () => showLinks(note)),
      ibtn('more', 'More', async () => {
        const v = await menu(note.title || 'Untitled', [['pdf', 'Print or save as PDF', 'pdf'], ['gear', 'Note details', 'info', 'Course, delete']]);
        if (v === 'pdf') setTimeout(() => print(), 100); if (v === 'info' && !await noteInfo(note)) title.value = note.title;
      })),
    formatBar(() => ed, changed, pickNote, image), work));
  const before = () => { root.querySelector('.printtitle').textContent = note.title; }; addEventListener('beforeprint', before);
  hint(); show(); if (!note.html) (note.title ? ed : title).focus();
  return { note, work, flush: () => store.flush(), async close() { await store.flush(); urls.forEach(u => URL.revokeObjectURL(u)); removeEventListener('beforeprint', before); } };
}
