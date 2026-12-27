// Turns a photo of a worksheet into a straight page: drag the corners, fix the
// perspective, clean the shadows, and optionally cut a double page in two.
import { h, dialog, ibtn, toast } from './ui.js';
import { canvasToPages } from './pdf.js';

function solve(m) { // Gaussian elimination, 8 equations
  const n = 8;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let k = i; k <= n; k++) m[r][k] -= f * m[i][k]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}
export function outputSize(q, max = 2200) {
  const d = (a, b) => Math.hypot(q[a][0] - q[b][0], q[a][1] - q[b][1]);
  let w = (d(0, 1) + d(3, 2)) / 2, H = (d(0, 3) + d(1, 2)) / 2;
  // Photos taken at an angle distort the shape slightly: snap to real A4/A5 paper
  const long = Math.max(w, H), ratio = long / Math.min(w, H);
  if (Math.abs(ratio - Math.SQRT2) < .13) { if (w > H) H = w / Math.SQRT2; else w = H / Math.SQRT2; }
  const k = Math.min(1, max / long);
  return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(H * k))];
}
export function warp(src, q) {
  const [W, H] = outputSize(q), sw = src.width, sh = src.height;
  const to = [[0, 0], [W, 0], [W, H], [0, H]], m = [];
  to.forEach(([x, y], i) => { const [u, v] = q[i]; m.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]); });
  const [a, b, c, d, e, f, g, i] = solve(m);
  const S = src.getContext('2d').getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const ctx = out.getContext('2d'), img = ctx.createImageData(W, H), D = img.data;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const px = x + .5, py = y + .5, z = g * px + i * py + 1;
    const u = Math.min(sw - 1.001, Math.max(0, (a * px + b * py + c) / z - .5)), v = Math.min(sh - 1.001, Math.max(0, (d * px + e * py + f) / z - .5));
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, s = (y0 * sw + x0) * 4, t = s + (y0 + 1 < sh ? sw * 4 : 0), r = x0 + 1 < sw ? 4 : 0;
    for (let k = 0; k < 3; k++) D[o + k] = (S[s + k] * (1 - fx) + S[s + r + k] * fx) * (1 - fy) + (S[t + k] * (1 - fx) + S[t + r + k] * fx) * fy;
    D[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}
// Divides by the local paper brightness: grey shadows turn white, ink stays dark
export function clean(c) {
  const W = c.width, H = c.height, ctx = c.getContext('2d'), img = ctx.getImageData(0, 0, W, H), D = img.data;
  const B = 24, gw = Math.ceil(W / B), gh = Math.ceil(H / B), g = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const v = [];
    for (let y = gy * B; y < Math.min(H, gy * B + B); y += 3) for (let x = gx * B; x < Math.min(W, gx * B + B); x += 3) { const o = (y * W + x) * 4; v.push(D[o] * .3 + D[o + 1] * .59 + D[o + 2] * .11); }
    v.sort((a, b) => a - b); g[gy * gw + gx] = v[Math.floor(v.length * .85)];
  }
  const R = 3, s = new Float32Array(g.length);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { // brightest neighbourhood, so solid pictures aren't bleached
    let t = 0, n = 0;
    for (let j = Math.max(0, y - R); j <= Math.min(gh - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(gw - 1, x + R); i++) { const q = g[j * gw + i]; t += q * q * q; n += q * q; }
    s[y * gw + x] = Math.max(70, n ? t / n : 255);
  }
  for (let y = 0, o = 0; y < H; y++) {
    const fy = Math.min(gh - 1.001, Math.max(0, y / B - .5)), y0 = fy | 0, wy = fy - y0, y1 = Math.min(gh - 1, y0 + 1);
    for (let x = 0; x < W; x++, o += 4) {
      const fx = Math.min(gw - 1.001, Math.max(0, x / B - .5)), x0 = fx | 0, wx = fx - x0, x1 = Math.min(gw - 1, x0 + 1);
      const bg = (s[y0 * gw + x0] * (1 - wx) + s[y0 * gw + x1] * wx) * (1 - wy) + (s[y1 * gw + x0] * (1 - wx) + s[y1 * gw + x1] * wx) * wy;
      for (let k = 0; k < 3; k++) { const n = D[o + k] / bg; D[o + k] = 255 * Math.min(1, Math.max(0, (n - .12) / .8)); }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function fileToCanvas(file, max = 3000) {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, max / Math.max(b.width, b.height));
  const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(b, 0, 0, c.width, c.height); b.close();
  return c;
}
function turn(c) {
  const r = document.createElement('canvas'); r.width = c.height; r.height = c.width;
  const x = r.getContext('2d', { willReadFrequently: true }); x.translate(r.width, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0);
  return r;
}

// Resolves with page parts [{w,h,bg}], or undefined when cancelled
export async function scan(file) {
  let src;
  try { src = await fileToCanvas(file); } catch { toast('This picture could not be opened'); return; }
  let q, cut = .5, two = false, tidy = true, drag = null;
  const reset = () => { q = [[0, 0], [src.width, 0], [src.width, src.height], [0, src.height]]; };
  reset();
  return dialog('Worksheet', close => {
    const cv = h('canvas', { class: 'scan' }), wrap = h('div', { class: 'scanwrap' }, cv);
    let k = 1, ox = 0, oy = 0;
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], scr = p => [p[0] * k + ox, p[1] * k + oy];
    const paint = () => {
      const r = wrap.getBoundingClientRect(), dpr = devicePixelRatio || 1; if (!r.width) return;
      cv.width = r.width * dpr; cv.height = r.height * dpr;
      const x = cv.getContext('2d'); x.scale(dpr, dpr);
      k = Math.min((r.width - 48) / src.width, (r.height - 48) / src.height); ox = (r.width - src.width * k) / 2; oy = (r.height - src.height * k) / 2;
      x.drawImage(src, ox, oy, src.width * k, src.height * k);
      const s = q.map(scr);
      x.fillStyle = 'rgba(10,12,16,.55)'; x.beginPath(); x.rect(0, 0, r.width, r.height); s.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.fill('evenodd');
      x.strokeStyle = '#5b83ff'; x.lineWidth = 2.5; x.beginPath(); s.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); x.closePath(); x.stroke();
      const knob = (p, r2) => { x.beginPath(); x.arc(...p, r2, 0, 7); x.fillStyle = '#fff'; x.fill(); x.stroke(); };
      if (two) { const a = scr(mix(q[0], q[1], cut)), b = scr(mix(q[3], q[2], cut)); x.setLineDash([8, 6]); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.setLineDash([]); knob(mix(a, b, .5), 11); }
      s.forEach(p => knob(p, 11));
    };
    const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.onpointerdown = e => {
      const m = at(e), near = q.map((p, i) => [Math.hypot(scr(p)[0] - m[0], scr(p)[1] - m[1]), i]);
      if (two) { const c = scr(mix(mix(q[0], q[1], cut), mix(q[3], q[2], cut), .5)); near.push([Math.hypot(c[0] - m[0], c[1] - m[1]), 'cut']); }
      near.sort((a, b) => a[0] - b[0]);
      if (near[0][0] < 60) { drag = near[0][1]; try { cv.setPointerCapture(e.pointerId); } catch {} }
    };
    cv.onpointermove = e => {
      if (drag == null) return;
      const m = at(e), p = [Math.min(src.width, Math.max(0, (m[0] - ox) / k)), Math.min(src.height, Math.max(0, (m[1] - oy) / k))];
      if (drag === 'cut') { const a = mix(q[0], q[3], .5), b = mix(q[1], q[2], .5); cut = Math.min(.85, Math.max(.15, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2))); }
      else q[drag] = p;
      paint();
    };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; };
    new ResizeObserver(paint).observe(wrap);
    const seg = h('div', { class: 'seg' }), opt = (label, v) => h('button', { type: 'button', 'aria-pressed': String(two === v), onclick: e => { two = v; [...seg.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); paint(); } }, label);
    seg.append(opt('One page', false), opt('Split in two', true));
    const done = h('button', { class: 'btn main', onclick: async () => {
      const [a, b] = outputSize(q);
      if (Math.min(a, b) < 40) return toast('Drag the four corners to the edges of the sheet');
      done.disabled = true; done.textContent = 'Working…';
      await new Promise(r => setTimeout(r, 30));
      try { const c = warp(src, q); if (tidy) clean(c); close(await canvasToPages(c, two ? cut : 0)); }
      catch (e) { console.error(e); toast('Something went wrong while making the page'); done.disabled = false; done.textContent = 'Add page'; }
    } }, 'Add page');
    return [wrap, h('div', { class: 'scanbar' }, h('p', {}, 'Drag the corners to the edges of the sheet. The page gets exactly that shape.'),
      ibtn('rotate', 'Rotate', () => { src = turn(src); reset(); paint(); }), seg,
      h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: tidy, onchange: e => { tidy = e.target.checked; } }), 'Remove shadows'), done)];
  }, 'full');
}
