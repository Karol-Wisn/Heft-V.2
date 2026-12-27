import { h, icon, ibtn, dialog, ask, menu, toast, pickFiles, today, localDate } from './ui.js';
import { uid, all, save, remove, removeNote, pref } from './db.js';
import { plain, linksIn } from './richtext.js';
import { newPage, PAPERS, importPdf } from './editor.js';
import { scan } from './scan.js';
import { saveBackup, loadBackup } from './backup.js';

export const COLORS = ['#c8372d', '#e07b12', '#1e7f52', '#1c6fb5', '#5146b8', '#b83a78', '#7a5c43', '#30353d'];
// Black or white text, whichever is readable on this colour
export const onColor = c => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2); return r * .2126 + g * .7152 + b * .0722 > .36 ? '#17191c' : '#fff'; };
const go = id => { location.hash = '#/note/' + id; };
const courseSelect = (courses, value) => h('select', {}, h('option', { value: '' }, 'No course'), ...courses.map(c => h('option', { value: c.id, selected: c.id === value }, c.name)));
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
const formEnd = (close, label, extra) => h('div', { class: 'row end' }, extra, h('button', { type: 'button', class: 'btn', onclick: () => close() }, 'Cancel'), h('button', { class: 'btn main' }, label));

/* ---------- notes ---------- */
async function createNote(courseId) {
  const kind = await menu('New note', [['pen', 'Handwritten notebook', 'ink', 'Pages for the pen, with text boxes and pictures'], ['text', 'Typed note', 'text', 'Headings, lists, checkboxes and pictures'], ['camera', 'Photograph a worksheet', 'cam'], ['image', 'Worksheet from a picture', 'pic'], ['pdf', 'Import a PDF', 'pdf']]);
  if (!kind) return;
  let parts = [{ paper: pref.get('paper', 'lined') }], title = '';
  if (kind === 'cam' || kind === 'pic') { const [f] = await pickFiles('image/*', { camera: kind === 'cam' }); parts = f && await scan(f); title = 'Worksheet ' + new Date().toLocaleDateString(); }
  if (kind === 'pdf') { const [f] = await pickFiles('application/pdf,.pdf'); parts = f && await importPdf(f); title = f?.name.replace(/\.pdf$/i, ''); }
  if (!parts) return;
  go((await addNote(kind === 'text' ? 'text' : 'ink', title, courseId, parts)).id);
}
async function addNote(kind, title, courseId, parts) {
  const n = { id: uid(), title, courseId: courseId || null, kind, paper: pref.get('paper', 'lined'), pageIds: [], links: [], created: Date.now() };
  if (n.kind === 'ink') for (const x of parts) { const p = newPage(n.id, x); await save('pages', p); n.pageIds.push(p.id); } else n.html = '';
  await save('notes', n); return n;
}
// Asks what to show in the other half of the screen; resolves with a note id
export async function pickBeside(note) {
  const v = await menu('Show beside this note', [['pages', 'Another note', 'note', 'From any course'], note.kind === 'ink' && ['copy', 'This note a second time', 'same', 'Read one page while you write on another'], ['pdf', 'Open a PDF', 'pdf', 'It is also saved as a note in this course']]);
  if (v === 'same') return note.id;
  if (v === 'note') return (await pickNote([note.id], 'Show beside this note'))?.id;
  if (v === 'pdf') { const [f] = await pickFiles('application/pdf,.pdf'), parts = f && await importPdf(f); if (parts) return (await addNote('ink', f.name.replace(/\.pdf$/i, ''), note.courseId, parts)).id; }
}
// Course, paper, delete. Resolves true when the note was deleted.
export async function noteInfo(note, leave) {
  const courses = await all('courses');
  const r = await dialog('Note details', close => {
    const t = h('input', { value: note.title, placeholder: 'Untitled' }), c = courseSelect(courses, note.courseId), p = note.kind === 'ink' && h('select', {}, ...PAPERS.map(([v, l]) => h('option', { value: v, selected: v === note.paper }, l)));
    return h('form', { onsubmit: async e => { e.preventDefault(); note.title = t.value.trim(); note.courseId = c.value || null; if (p) { note.paper = p.value; pref.set('paper', p.value); } await save('notes', note); close('ok'); } },
      field('Title', t), field('Course', c), p && field('Paper', p), formEnd(close, 'Save', h('button', { type: 'button', class: 'btn danger left', onclick: () => close('del') }, 'Delete note')));
  });
  if (r === 'del' && await ask('Delete this note?', `“${note.title || 'Untitled'}” and all its pages will be deleted. This cannot be undone.`, 'Delete note', true)) { await leave?.(); await removeNote(note); location.hash = '#/'; dispatchEvent(new Event('hashchange')); return true; }
}
export async function pickNote(except, heading = 'Link to a note') {
  const notes = (await all('notes')).filter(n => !except?.includes(n.id)).sort((a, b) => b.updated - a.updated), courses = new Map((await all('courses')).map(c => [c.id, c]));
  const used = [...courses.values()].filter(c => notes.some(n => n.courseId === c.id)).sort((a, b) => a.name.localeCompare(b.name)); let only = '';
  return dialog(heading, close => {
    const chips = h('div', { class: 'chips' }), chip = (id, name, c) => h('button', { class: 'chip', style: { '--c': c, '--on': c[0] === '#' ? onColor(c) : 'var(--bg)' }, 'aria-pressed': String(only === id), onclick: () => { only = id; draw(); } }, name);
    const list = h('div', { class: 'menu' }), q = h('input', { type: 'search', placeholder: 'Search by title or course', 'aria-label': 'Search notes', oninput: () => draw() });
    const draw = () => {
      const s = q.value.toLowerCase(), hit = notes.filter(n => (n.title + ' ' + (courses.get(n.courseId)?.name || '')).toLowerCase().includes(s) && (!only || n.courseId === only)).slice(0, 60);
      chips.replaceChildren(chip('', 'All', 'var(--ink)'), ...used.map(c => chip(c.id, c.name, c.color)));
      list.replaceChildren(...hit.map(n => h('button', { onclick: () => close(n) }, icon(n.kind === 'ink' ? 'pen' : 'text'), h('span', {}, n.title || 'Untitled', h('small', {}, courses.get(n.courseId)?.name || 'No course')))), hit.length ? '' : h('p', { class: 'quiet' }, 'No other notes found.'));
    };
    draw(); return [q, used.length > 0 && chips, list].filter(Boolean);
  });
}
export function showLinks(note, openBeside) {
  return dialog('Links', close => {
    const box = h('div', { class: 'links' });
    const draw = async () => {
      const notes = await all('notes'), pages = await all('pages'), by = new Map(notes.map(n => [n.id, n]));
      const out = new Map(notes.map(n => [n.id, new Set([...(n.links || []), ...linksIn(n.html)])]));
      for (const p of pages) for (const i of p.items) if (i.html) linksIn(i.html).forEach(l => out.get(p.noteId)?.add(l));
      const row = (n, own) => h('div', { class: 'lrow' }, h('button', { class: 'golink', onclick: () => { close(); go(n.id); } }, icon(n.kind === 'ink' ? 'pen' : 'text'), n.title || 'Untitled'),
        ibtn('split', 'Open beside this note', () => { close(); openBeside(n.id); }),
        own && ibtn('close', 'Remove link', async () => { note.links = note.links.filter(l => l !== n.id); await save('notes', note); draw(); }));
      const mine = [...new Set([...(note.links || []), ...(out.get(note.id) || [])])].filter(id => by.has(id) && id !== note.id), back = notes.filter(n => n.id !== note.id && out.get(n.id).has(note.id));
      box.replaceChildren(h('h3', {}, 'This note links to'), ...(mine.length ? mine.map(id => row(by.get(id), note.links?.includes(id))) : [h('p', { class: 'quiet' }, 'Nothing yet. Connect notes on the same topic to jump between them.')]),
        h('button', { class: 'btn', onclick: async () => { const n = await pickNote([note.id, ...(note.links || [])]); if (n) { note.links = [...(note.links || []), n.id]; await save('notes', note); draw(); } } }, icon('plus'), 'Add link'),
        ...(back.length ? [h('h3', {}, 'Notes that link here'), ...back.map(n => row(n))] : []));
    };
    draw(); return box;
  });
}

/* ---------- courses and deadlines ---------- */
async function editCourse(c, count) {
  const isNew = !c; c ??= { id: uid(), name: '', color: COLORS[count % COLORS.length] };
  const r = await dialog(isNew ? 'New course' : 'Edit course', close => {
    const name = h('input', { value: c.name, placeholder: 'For example Maths', required: true, maxLength: 60 }); let color = c.color;
    const sw = h('div', { class: 'colors' }, COLORS.map(x => h('button', { type: 'button', class: 'sw', style: { '--c': x }, 'aria-label': 'Colour ' + x, 'aria-pressed': String(x === color), onclick: e => { color = x; for (const b of sw.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } })));
    const own = !COLORS.includes(color), any = h('label', { class: 'sw any', title: 'Own colour', style: { '--c': own ? color : 'transparent' }, 'aria-pressed': String(own) }, h('input', { type: 'color', value: color, 'aria-label': 'Own colour', oninput: e => { color = e.target.value; any.style.setProperty('--c', color); for (const b of sw.children) b.setAttribute('aria-pressed', String(b === any)); } }));
    sw.append(any);
    return h('form', { onsubmit: async e => { e.preventDefault(); await save('courses', Object.assign(c, { name: name.value.trim(), color })); close('ok'); } },
      field('Name', name), sw, formEnd(close, isNew ? 'Add course' : 'Save', !isNew && h('button', { type: 'button', class: 'btn danger left', onclick: () => close('del') }, 'Delete')));
  });
  if (r === 'del' && await ask(`Delete “${c.name}”?`, 'Its notes and deadlines stay, but without a course.', 'Delete course', true)) await remove('courses', c.id);
}
async function editDeadline(d, courses, courseId) {
  const isNew = !d; d ??= { id: uid(), title: '', type: 'Homework', courseId: courseId || null, date: today(), done: false };
  const r = await dialog(isNew ? 'New deadline' : 'Edit deadline', close => {
    const t = h('input', { value: d.title, required: true, placeholder: 'For example Worksheet 4, exercises 1–3' }), c = courseSelect(courses, d.courseId), date = h('input', { type: 'date', required: true, value: d.date });
    const ty = h('select', {}, ...['Homework', 'Exam', 'Project', 'Other'].map(x => h('option', { value: x, selected: x === d.type }, x)));
    return h('form', { onsubmit: async e => { e.preventDefault(); await save('deadlines', Object.assign(d, { title: t.value.trim(), courseId: c.value || null, date: date.value, type: ty.value })); close('ok'); } },
      field('What', t), field('Type', ty), field('Course', c), field('Date', date), formEnd(close, isNew ? 'Add deadline' : 'Save', !isNew && h('button', { type: 'button', class: 'btn danger left', onclick: () => close('del') }, 'Delete')));
  });
  if (r === 'del') await remove('deadlines', d.id);
}
const days = d => Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
const when = d => { const n = days(d); return n < -1 ? `${-n} days late` : n === -1 ? 'Yesterday' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' }) : new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

function settings(redraw) {
  return dialog('Backup and settings', close => {
    const last = pref.get('backup');
    return [h('p', {}, 'Your notes are stored only on this device. Save a backup regularly, and open the same file on another device to bring your notes there. When both have changes, the newer version of each page is kept.'),
      h('p', { class: 'quiet' }, last ? 'Last backup on this device: ' + localDate(new Date(last)) : 'No backup made on this device yet.'),
      h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: () => saveBackup().catch(e => { console.error(e); toast('The backup could not be made'); }) }, 'Save backup'),
        h('button', { class: 'btn', onclick: async () => { const [f] = await pickFiles(''); if (!f) return; toast('Loading the backup…'); try { const n = await loadBackup(f); close(); toast(n ? `Backup loaded: ${n} items were new or newer` : 'Everything was already up to date'); redraw(); } catch (e) { console.error(e); toast('This file is not a readable Heft backup'); } } }, 'Load backup'))];
  });
}

/* ---------- screen ---------- */
export async function openHome(root) {
  let filter = pref.get('course', ''), query = '', showDone = false, off = false;
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: () => { query = search.value; draw(); } });
  const body = h('div', { class: 'home' });
  root.replaceChildren(h('header', { class: 'top' }, h('h1', {}, 'Heft'), h('div', { class: 'search' }, icon('search'), search), ibtn('gear', 'Backup and settings', () => settings(draw)), h('button', { class: 'btn main', onclick: () => createNote(filter) }, icon('plus'), 'New note')), body);
  async function draw() {
    const [courses, notes, deadlines] = await Promise.all([all('courses'), all('notes'), all('deadlines')]); if (off) return;
    const texts = new Map(); if (query.trim()) for (const p of await all('pages')) for (const i of p.items) if (i.html) texts.set(p.noteId, (texts.get(p.noteId) || '') + ' ' + plain(i.html));
    courses.sort((a, b) => a.name.localeCompare(b.name)); const by = new Map(courses.map(c => [c.id, c])); if (filter && !by.has(filter)) filter = '';
    const pick = id => { filter = id; pref.set('course', id); draw(); }, words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = notes.filter(n => (!filter || n.courseId === filter) && (() => { const t = [n.title, by.get(n.courseId)?.name, n.html && plain(n.html), texts.get(n.id)].join(' ').toLowerCase(); return words.every(w => t.includes(w)); })()).sort((a, b) => b.updated - a.updated);
    const dl = deadlines.filter(d => (!filter || d.courseId === filter) && (showDone || !d.done)).sort((a, b) => a.done - b.done || a.date.localeCompare(b.date));
    const chip = (id, name, color) => h('button', { class: 'chip', style: { '--c': color, '--on': color[0] === '#' ? onColor(color) : 'var(--bg)' }, 'aria-pressed': String(filter === id), onclick: () => pick(id) }, name);
    body.replaceChildren(
      h('nav', { class: 'chips', 'aria-label': 'Courses' }, chip('', 'All', 'var(--ink)'), ...courses.map(c => chip(c.id, c.name, c.color)), filter && ibtn('gear', 'Edit this course', async () => { await editCourse(by.get(filter)); draw(); }), h('button', { class: 'chip add', onclick: async () => { await editCourse(null, courses.length); draw(); } }, icon('plus'), 'Course')),
      h('section', { class: 'due' }, h('div', { class: 'shead' }, h('h2', {}, 'Coming up'), ibtn('plus', 'New deadline', async () => { await editDeadline(null, courses, filter); draw(); })),
        ...dl.map(d => h('div', { class: 'dl' + (d.done ? ' done' : days(d.date) < 0 ? ' late' : days(d.date) < 3 ? ' soon' : ''), style: { '--c': by.get(d.courseId)?.color || '#8a9199' } }, h('input', { type: 'checkbox', checked: d.done, 'aria-label': 'Done: ' + d.title, onchange: async e => { d.done = e.target.checked; await save('deadlines', d); draw(); } }),
          h('button', { onclick: async () => { await editDeadline(d, courses); draw(); } }, h('b', {}, d.title), h('small', {}, [by.get(d.courseId)?.name, d.type].filter(Boolean).join(', '))), h('time', { dateTime: d.date }, when(d.date)))),
        !dl.length && h('p', { class: 'quiet' }, 'No homework or exams entered.'),
        deadlines.some(d => d.done) && h('button', { class: 'plainbtn', onclick: () => { showDone = !showDone; draw(); } }, showDone ? 'Hide finished' : 'Show finished')),
      h('section', { class: 'shelf' }, ...list.map(n => {
        const c = by.get(n.courseId), typed = n.kind === 'text';
        return h('button', { class: 'book' + (typed ? ' loose' : ''), style: { '--c': c?.color || '#6b737c', '--on': onColor(c?.color || '#6b737c') }, onclick: () => go(n.id) },
          h('span', { class: 'label' }, h('b', {}, n.title || 'Untitled'), h('small', {}, c?.name || 'No course')), typed && h('span', { class: 'peek' }, plain(n.html).slice(0, 160)),
          h('span', { class: 'foot' }, typed ? 'Typed' : n.pageIds.length + (n.pageIds.length === 1 ? ' page' : ' pages'), h('time', {}, new Date(n.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))));
      }), !list.length && h('div', { class: 'none' }, h('h2', {}, words.length ? 'Nothing found' : 'Your first exercise book'), h('p', {}, words.length ? 'Search looks at titles, courses and typed text. It cannot read handwriting.' : 'Start a handwritten notebook, type a note, or photograph a worksheet.'), !words.length && h('button', { class: 'btn main', onclick: () => createNote(filter) }, icon('plus'), 'New note'))));
  }
  await draw();
  return { flush() {}, close() { off = true; } };
}
