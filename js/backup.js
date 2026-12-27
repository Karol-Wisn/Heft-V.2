// A backup is one file with one record per line. Loading one merges it: for each
// note page, course and deadline the newer version wins, nothing else is lost.
import { STORES, allRaw, getRaw, putRaw, keys, erase, pref } from './db.js';
import { download, today, toast } from './ui.js';
import { sanitize } from './richtext.js';

const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(blob); });

export async function makeBackup() {
  const parts = [JSON.stringify({ heft: 1, made: Date.now() }) + '\n'], used = new Set();
  for (const s of STORES) {
    if (s === 'blobs') continue;
    for (const r of await allRaw(s)) {
      if (r.deleted && Date.now() - r.updated > 3e10) { await erase(s, r.id); continue; }
      parts.push(JSON.stringify({ s, r }) + '\n');
      if (s === 'pages') { if (r.bg) used.add(r.bg); r.items?.forEach(i => i.blob && used.add(i.blob)); }
      if (s === 'notes') for (const m of (r.html || '').matchAll(/data-blob="([^"]+)"/g)) used.add(m[1]);
    }
  }
  for (const id of await keys('blobs')) {
    if (!used.has(id)) { await erase('blobs', id); continue; } // pictures no page uses any more
    const r = await getRaw('blobs', id);
    parts.push(new Blob([JSON.stringify({ s: 'blobs', r: { id, updated: r.updated, type: r.data.type }, d: await b64(r.data) }) + '\n']));
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}
export async function saveBackup() {
  toast('Making the backup…'); download(await makeBackup(), `Heft backup ${today()}.heft`);
  pref.set('backup', Date.now()); toast('Backup saved to your downloads');
}
export async function loadBackup(file) {
  const rd = file.stream().pipeThrough(new TextDecoderStream()).getReader(); let buf = [], first = true, n = 0;
  const line = async t => {
    if (!t.trim()) return; const o = JSON.parse(t);
    if (first) { if (!o.heft) throw new Error('not a backup'); first = false; return; }
    if (!STORES.includes(o.s) || typeof o.r?.id !== 'string') return;
    const old = o.s === 'blobs' ? (await keys('blobs')).includes(o.r.id) : await getRaw(o.s, o.r.id);
    if (old === true || (old && old.updated >= o.r.updated)) return;
    if (o.s === 'blobs') {
      if (!/^image\/(jpeg|png|webp)$/.test(o.r.type)) return;
      const bin = atob(o.d), a = new Uint8Array(bin.length); for (let i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i);
      await putRaw('blobs', { id: o.r.id, updated: o.r.updated, data: new Blob([a], { type: o.r.type }) });
    } else { if (o.r.html) o.r.html = sanitize(o.r.html); await putRaw(o.s, o.r); }
    n++;
  };
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    const bits = value.split('\n'); buf.push(bits[0]);
    for (let i = 1; i < bits.length; i++) { await line(buf.join('')); buf = [bits[i]]; }
  }
  await line(buf.join('')); if (first) throw new Error('not a backup');
  return n;
}
