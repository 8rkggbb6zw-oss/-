// Procedural texture generation. Every surface in the house is painted here
// at load time: colour, height (turned into a normal map) and roughness.
import * as THREE from 'three';

// ---------- deterministic randomness + tileable value noise ----------
let _s = 1337;
export function srand(s) { _s = s >>> 0; }
export function rand() {
  _s = (_s + 0x6d2b79f5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + rand() * (b - a);

const PERM = new Uint8Array(512);
(function () { const p = []; for (let i = 0; i < 256; i++) p[i] = i; for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; })();
function h2(x, y) { return PERM[(PERM[x & 255] + (y & 255)) & 511] / 255; }
// value noise that tiles with integer period
export function noise(x, y, px = 256, py = px) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, px, py = px, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, px * f, py * f); n += a; a *= 0.5; f *= 2; }
  return s / n;
}

// ---------- helpers ----------
function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const clamp = (v, a = 0, b = 255) => (v < a ? a : v > b ? b : v);

// Run a per-pixel shader: fn(u,v,x,y) -> [r,g,b,height,rough]
function paint(w, h, fn) {
  const col = cv(w, h), hei = cv(w, h), rou = cv(w, h);
  const ci = col.getContext('2d').createImageData(w, h);
  const hi = hei.getContext('2d').createImageData(w, h);
  const ri = rou.getContext('2d').createImageData(w, h);
  const out = [0, 0, 0, 0.5, 0.8];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    out[3] = 0.5; out[4] = 0.8;
    fn(x / w, y / h, x, y, out);
    const i = (y * w + x) * 4;
    ci.data[i] = clamp(out[0]); ci.data[i + 1] = clamp(out[1]); ci.data[i + 2] = clamp(out[2]); ci.data[i + 3] = 255;
    const hv = clamp(out[3] * 255); hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv; hi.data[i + 3] = 255;
    const rv = clamp(out[4] * 255); ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
  }
  col.getContext('2d').putImageData(ci, 0, 0);
  hei.getContext('2d').putImageData(hi, 0, 0);
  rou.getContext('2d').putImageData(ri, 0, 0);
  return { col, hei, rou };
}

function normalFromHeight(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = cv(w, h); const ctx = out.getContext('2d'); const id = ctx.createImageData(w, h);
  const H = (x, y) => src[((((y + h) % h) * w + ((x + w) % w)) * 4)] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
    const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    id.data[i] = (dx / l * 0.5 + 0.5) * 255;
    id.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return out;
}

let maxAniso = 8;
export function setAnisotropy(a) { maxAniso = a; }
function tex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Build a full PBR material set from painted canvases
function pbr(p, opts = {}) {
  const M = opts.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M({
    map: tex(p.col, true),
    normalMap: tex(normalFromHeight(p.hei, opts.normal ?? 3), false),
    roughnessMap: tex(p.rou, false),
    roughness: 1, metalness: opts.metalness ?? 0,
    ...(opts.clearcoat ? { clearcoat: opts.clearcoat, clearcoatRoughness: opts.ccr ?? 0.35 } : {}),
  });
  m.normalScale.set(opts.ns ?? 1, opts.ns ?? 1);
  return m;
}
// Allow canvas drawing over a painted set (colour + height)
function drawOn(p, fn) { fn(p.col.getContext('2d'), p.hei.getContext('2d'), p.rou.getContext('2d')); return p; }

// age / grime pass applied to colour after drawing
function age(p, { yellow = 0.15, stains = 4, bottomDirt = 0.25, mold = 0, seed = 1, topStain = 0 } = {}) {
  const c = p.col, w = c.width, h = c.height, ctx = c.getContext('2d');
  const id = ctx.getImageData(0, 0, w, h); const d = id.data;
  const ox = seed * 13.7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, u = x / w, v = y / h;
    let r = d[i], g = d[i + 1], b = d[i + 2];
    // yellowing
    r = r * (1 - yellow * 0.2) + 200 * yellow * 0.2; g = g * (1 - yellow * 0.25) + 170 * yellow * 0.25; b = b * (1 - yellow * 0.5) + 110 * yellow * 0.5;
    // large blotchy discolouration
    const n = fbm(u * 4 + ox, v * 8, 4, 8, 5);
    const k = 0.82 + n * 0.3; r *= k; g *= k; b *= k;
    // water stains: rings where low-freq noise crosses thresholds
    if (stains) {
      const s = fbm(u * 5 + ox * 2, v * 10 + 3, 5, 10, 4);
      const t = s - 0.66;
      if (t > 0) { const ring = Math.exp(-Math.pow((t - 0.015) * 120, 2)) * 0.3 + Math.min(t * 2.5, 0.2); r -= ring * 70; g -= ring * 80; b -= ring * 95; }
    }
    if (topStain) { const tv = Math.max(0, 1 - v * 4) * fbm(u * 10 + ox, v * 3, 10, 3, 4); r -= tv * 90 * topStain; g -= tv * 95 * topStain; b -= tv * 110 * topStain; }
    // grime collects near floor
    const bd = Math.pow(v, 10) * bottomDirt * (0.6 + 0.8 * noise(u * 40, v * 6, 40, 6));
    r -= bd * 150; g -= bd * 150; b -= bd * 140;
    if (mold) { const m = fbm(u * 18 + ox, v * 36, 18, 36, 3); const mm = Math.max(0, m - 0.66) * 6 * mold * (0.3 + v); r -= mm * 120; g -= mm * 105; b -= mm * 110; }
    // fine grain
    const gr = (rand() - 0.5) * 10; r += gr; g += gr; b += gr;
    d[i] = clamp(r); d[i + 1] = clamp(g); d[i + 2] = clamp(b);
  }
  ctx.putImageData(id, 0, 0);
  return p;
}

// Peeling wallpaper patches: draw torn shapes that reveal plaster, raise edges in height map
function peel(p, count, seed) {
  srand(seed);
  const { col, hei } = p; const w = col.width, h = col.height;
  const c = col.getContext('2d'), hh = hei.getContext('2d');
  for (let i = 0; i < count; i++) {
    const x = rr(0, w), y = rr(h * 0.05, h * 0.9), s = rr(20, 70);
    const pts = []; const n = 9;
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; const rad = s * rr(0.5, 1.2); pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad * rr(0.8, 2.2)]); }
    const path = () => { const pa = new Path2D(); pa.moveTo(...pts[0]); for (let k = 1; k < n; k++) pa.lineTo(...pts[k]); pa.closePath(); return pa; };
    const pg = rr(140, 165); c.fillStyle = `rgb(${pg},${pg - 6},${pg - 16})`; c.fill(path());
    c.strokeStyle = 'rgba(40,30,20,0.45)'; c.lineWidth = 2; c.stroke(path());
    hh.fillStyle = 'rgb(90,90,90)'; hh.fill(path()); hh.strokeStyle = 'rgb(220,220,220)'; hh.lineWidth = 3; hh.stroke(path());
  }
}

// ---------------------------------------------------------------------
// Individual materials
// ---------------------------------------------------------------------
export function woodFloor(seed = 3) {
  srand(seed);
  const W = 1536, rows = 8, rh = W / rows;
  const rowSegs = [];
  for (let r = 0; r < rows; r++) {
    const segs = []; let x = 0; const off = rr(0, W);
    while (x < W) { const len = rr(390, 930); segs.push({ x0: x, x1: Math.min(W, x + len), tone: rr(0.72, 1.18), hue: rr(-8, 8), gx: rr(0, 100), gy: rr(0, 100) }); x += len; }
    // ensure last segment wraps to first for tileability
    rowSegs.push({ segs, off });
  }
  const p = paint(W, W, (u, v, x, y, o) => {
    const r = (y / rh) | 0, ry = y - r * rh;
    const row = rowSegs[r]; const xx = (x + row.off) % W;
    let s = row.segs[0]; for (const sg of row.segs) if (xx >= sg.x0 && xx < sg.x1) { s = sg; break; }
    const gx = xx / W, gy = y / W;
    const grain = fbm(gx * 3 + s.gx, gy * 64 + s.gy, 3, 64, 5);
    const fine = noise(gx * 6 + s.gx, gy * 220, 6, 220);
    const knot = Math.max(0, fbm(gx * 8 + s.gx, gy * 8, 8, 8, 3) - 0.68) * 3;
    let t = s.tone * (0.78 + grain * 0.38 + fine * 0.12 - knot * 0.5);
    let R = (96 + s.hue) * t, G = (62 + s.hue * 0.5) * t, B = 38 * t;
    // wear: traffic lightens & dulls the finish
    const wear = fbm(u * 2, v * 2, 2, 2, 4);
    const wr = Math.max(0, wear - 0.5) * 1.4;
    R += wr * 40; G += wr * 32; B += wr * 22;
    // gaps between boards
    const edgeY = Math.min(ry, rh - ry), edgeX = Math.min(Math.abs(xx - s.x0), Math.abs(s.x1 - xx));
    const gap = Math.min(edgeY, edgeX);
    let hgt = 0.6 + grain * 0.12 + fine * 0.05;
    if (gap < 2.5) { const k = gap / 2.5; R *= 0.25 + k * 0.6; G *= 0.25 + k * 0.6; B *= 0.25 + k * 0.6; hgt = 0.2 + k * 0.4; }
    // dust in the boards
    const dust = Math.pow(fbm(u * 5 + 7, v * 5, 5, 5, 3), 3) * 0.6;
    R = R * (1 - dust) + 120 * dust; G = G * (1 - dust) + 110 * dust; B = B * (1 - dust) + 98 * dust;
    o[0] = R; o[1] = G; o[2] = B; o[3] = hgt; o[4] = 0.42 + wr * 0.4 + dust * 0.4 + (gap < 2.5 ? 0.3 : 0);
  });
  // scratches
  drawOn(p, (c, hh, ro) => {
    for (let i = 0; i < 140; i++) {
      const x = rr(0, W), y = rr(0, W), l = rr(10, 90), a = rr(-0.3, 0.3);
      c.strokeStyle = `rgba(190,160,120,${rr(0.05, 0.18)})`; c.lineWidth = rr(0.5, 1.4);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
      hh.strokeStyle = 'rgba(60,60,60,0.5)'; hh.lineWidth = 1; hh.beginPath(); hh.moveTo(x, y); hh.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); hh.stroke();
    }
  });
  return pbr(p, { normal: 4, clearcoat: 0.35, ccr: 0.45 });
}

// Wallpaper: 512 wide (=1.35 m) x 1024 high (=2.7 m, full wall height)
export function wallpaper(kind, seed = 5) {
  srand(seed);
  const W = 768, H = 1536;
  const wains = kind === 'hall' || kind === 'living';
  const wainY = H * (1 - 0.9 / 2.7);
  const base = {
    hall: [128, 140, 112], living: [196, 176, 150], child: [150, 170, 186], nursery: [214, 196, 140], parents: [176, 160, 168], kitchen: [210, 200, 170],
  }[kind];
  const p = paint(W, H, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 16, 8, 16, 4);
    let R = base[0] * (0.92 + n * 0.12), G = base[1] * (0.92 + n * 0.12), B = base[2] * (0.92 + n * 0.12);
    let hg = 0.5 + n * 0.05, ro = 0.85;
    if (kind === 'living') { // vertical stripes
      const s = (x % 64) / 64; const st = s < 0.12 || (s > 0.46 && s < 0.5) ? 1 : 0;
      if (st) { R *= 0.8; G *= 0.72; B *= 0.74; hg += 0.03; }
    }
    if (kind === 'kitchen') { const s = ((x + y) % 48) < 2 || ((x - y + 4800) % 48) < 2; if (s) { R *= 0.86; G *= 0.9; B *= 0.8; } }
    o[0] = R; o[1] = G; o[2] = B; o[3] = hg; o[4] = ro;
  });
  drawOn(p, (c, hh) => {
    c.save();
    if (kind === 'hall') { // faded damask medallions
      c.fillStyle = 'rgba(70,90,60,0.2)'; hh.fillStyle = 'rgba(160,160,160,0.6)';
      for (let yy = 0; yy < wainY + 128; yy += 128) for (let xx = 0; xx <= W; xx += 128) {
        const ox = (yy / 128) % 2 ? 64 : 0;
        for (const ctx of [c, hh]) {
          ctx.save(); ctx.translate(xx + ox, yy); ctx.beginPath();
          for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; ctx.ellipse(Math.cos(a) * 18, Math.sin(a) * 26, 6, 12, a, 0, Math.PI * 2); }
          ctx.ellipse(0, 0, 9, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      }
    }
    if (kind === 'child') { // faded stars & moons
      for (let i = 0; i < 70; i++) {
        const x = rr(0, W), y = rr(0, H * 0.95), s = rr(6, 14);
        c.fillStyle = `rgba(238,226,170,${rr(0.35, 0.6)})`; c.beginPath();
        for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2; const r = k % 2 ? s * 0.45 : s; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
        c.closePath(); c.fill();
      }
    }
    if (kind === 'nursery') { // little ducks in rows
      for (let yy = 40; yy < H; yy += 110) for (let xx = 30; xx < W; xx += 120) {
        const x = xx + ((yy / 110) % 2) * 60, y = yy;
        c.fillStyle = 'rgba(230,190,70,0.7)';
        c.beginPath(); c.ellipse(x, y, 16, 11, 0, 0, 7); c.fill();
        c.beginPath(); c.arc(x + 13, y - 11, 8, 0, 7); c.fill();
        c.fillStyle = 'rgba(200,110,50,0.7)'; c.beginPath(); c.moveTo(x + 20, y - 12); c.lineTo(x + 28, y - 9); c.lineTo(x + 20, y - 7); c.fill();
        c.fillStyle = 'rgba(40,30,20,0.7)'; c.beginPath(); c.arc(x + 15, y - 13, 1.6, 0, 7); c.fill();
      }
    }
    if (kind === 'parents') { // small floral sprigs
      for (let i = 0; i < 90; i++) {
        const x = rr(0, W), y = rr(0, H); c.strokeStyle = 'rgba(100,110,80,0.5)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 6, y - 10, x + 2, y - 20); c.stroke();
        c.fillStyle = 'rgba(150,80,95,0.55)'; for (let k = 0; k < 5; k++) { const a = k / 5 * 7; c.beginPath(); c.arc(x + 2 + Math.cos(a) * 4, y - 22 + Math.sin(a) * 4, 3, 0, 7); c.fill(); }
      }
    }
    if (wains) { // painted wood wainscot with raised panels + chair rail
      c.fillStyle = kind === 'hall' ? '#6b5a44' : '#d8d0bf'; c.fillRect(0, wainY, W, H - wainY);
      hh.fillStyle = 'rgb(128,128,128)'; hh.fillRect(0, wainY, W, H - wainY);
      for (let px = 0; px < W; px += 256) {
        const x0 = px + 24, x1 = px + 232, y0 = wainY + 40, y1 = H - 60;
        const g = hh.createLinearGradient(0, y0, 0, y1);
        hh.fillStyle = 'rgb(175,175,175)'; hh.fillRect(x0, y0, x1 - x0, y1 - y0);
        hh.strokeStyle = 'rgb(70,70,70)'; hh.lineWidth = 6; hh.strokeRect(x0, y0, x1 - x0, y1 - y0);
        c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 3; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
        c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 2; c.strokeRect(x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12);
      }
      // chair rail
      c.fillStyle = kind === 'hall' ? '#4e4031' : '#c4baa6'; c.fillRect(0, wainY - 14, W, 18);
      hh.fillStyle = 'rgb(250,250,250)'; hh.fillRect(0, wainY - 14, W, 18);
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, wainY + 4, W, 3);
    }
    c.restore();
  });
  age(p, { yellow: 0.35, stains: 1, bottomDirt: 0.6, mold: kind === 'nursery' || kind === 'child' ? 0.35 : 0.2, seed, topStain: 0.8 });
  if (kind !== 'kitchen') peel(p, kind === 'nursery' ? 7 : 3, seed + 9);
  // vertical seams of wallpaper strips
  drawOn(p, (c, hh) => { c.fillStyle = 'rgba(40,30,20,0.25)'; c.fillRect(0, 0, 2, wains ? wainY - 14 : H); hh.fillStyle = 'rgb(200,200,200)'; hh.fillRect(0, 0, 1, wains ? wainY : H); });
  return pbr(p, { normal: 2.5 });
}

export function plaster(seed = 11, tint = [214, 208, 196]) {
  srand(seed);
  const W = 1024;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = fbm(u * 16, v * 16, 16, 16, 5), m = noise(u * 90, v * 90, 90, 90);
    const k = 0.9 + n * 0.14 + m * 0.04;
    o[0] = tint[0] * k; o[1] = tint[1] * k; o[2] = tint[2] * k; o[3] = 0.4 + n * 0.3 + m * 0.1; o[4] = 0.9;
  });
  drawOn(p, (c, hh) => { // hairline cracks via random walk
    for (let i = 0; i < 6; i++) {
      let x = rr(0, W), y = rr(0, W), a = rr(0, 7);
      c.strokeStyle = 'rgba(60,50,40,0.5)'; c.lineWidth = 1; hh.strokeStyle = 'rgb(40,40,40)'; hh.lineWidth = 1.5;
      c.beginPath(); hh.beginPath(); c.moveTo(x, y); hh.moveTo(x, y);
      for (let k = 0; k < 60; k++) { a += rr(-0.6, 0.6); x += Math.cos(a) * 4; y += Math.sin(a) * 4; c.lineTo(x, y); hh.lineTo(x, y); }
      c.stroke(); hh.stroke();
    }
  });
  age(p, { yellow: 0.5, stains: 1, bottomDirt: 0, seed, mold: 0.2 });
  return pbr(p, { normal: 2 });
}

// Kitchen vinyl checker floor: 512 = 1 m
export function vinyl(seed = 21) {
  srand(seed);
  const W = 1024, t = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const cx = (x / t) | 0, cy = (y / t) | 0, dark = (cx + cy) % 2;
    const n = fbm(u * 8, v * 8, 8, 8, 4);
    let R = dark ? 58 : 206, G = dark ? 66 : 198, B = dark ? 60 : 172;
    const k = 0.88 + n * 0.2; R *= k; G *= k; B *= k;
    const lx = x % t, ly = y % t, e = Math.min(lx, ly, t - lx, t - ly);
    let hg = 0.6, ro = 0.35 + n * 0.3;
    if (e < 3) { R *= 0.45; G *= 0.45; B *= 0.4; hg = 0.35; ro = 0.9; }
    const wear = Math.max(0, fbm(u * 3 + 5, v * 3, 3, 3, 4) - 0.55) * 2;
    R = R * (1 - wear * 0.4) + 140 * wear * 0.4; G = G * (1 - wear * 0.4) + 128 * wear * 0.4; B = B * (1 - wear * 0.4) + 100 * wear * 0.4;
    o[0] = R; o[1] = G; o[2] = B; o[3] = hg; o[4] = ro + wear * 0.3;
  });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0, seed });
  return pbr(p, { normal: 3 });
}

// Bathroom tile: 512 = 0.6 m, 8x8 tiles
export function tiles(seed = 31) {
  srand(seed);
  const W = 1024, t = 128;
  const tone = []; for (let i = 0; i < 64; i++) tone.push(rr(0.92, 1.04));
  const p = paint(W, W, (u, v, x, y, o) => {
    const cx = (x / t) | 0, cy = (y / t) | 0, k = tone[(cy * 8 + cx) & 63];
    let R = 222 * k, G = 224 * k, B = 214 * k;
    const lx = x % t, ly = y % t, e = Math.min(lx, ly, t - 1 - lx, t - 1 - ly);
    let hg = 0.7, ro = 0.12;
    if (e < 5) { const g = fbm(u * 30, v * 30, 30, 30, 3); R = 120 - g * 50; G = 116 - g * 50; B = 100 - g * 45; hg = 0.3; ro = 0.95; }
    else if (e < 11) { hg = 0.5 + (e - 5) * 0.035; }
    o[0] = R; o[1] = G; o[2] = B; o[3] = hg; o[4] = ro;
  });
  drawOn(p, (c, hh) => { for (let i = 0; i < 5; i++) { let x = rr(0, W), y = rr(0, W), a = rr(0, 7); c.strokeStyle = 'rgba(40,40,30,.6)'; hh.strokeStyle = '#222'; c.beginPath(); hh.beginPath(); c.moveTo(x, y); hh.moveTo(x, y); for (let k = 0; k < 12; k++) { a += rr(-.8, .8); x += Math.cos(a) * 5; y += Math.sin(a) * 5; c.lineTo(x, y); hh.lineTo(x, y); } c.stroke(); hh.stroke(); } });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0, mold: 0.5, seed });
  return pbr(p, { normal: 3, clearcoat: 0.6, ccr: 0.15 });
}

export function fabric(seed = 41, rgb = [205, 200, 186]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1 : 0;
    const n = fbm(u * 6, v * 6, 6, 6, 4);
    const fib = noise(u * 256, v * 256, 256, 256);
    const k = 0.88 + weave * 0.015 + n * 0.12 + fib * 0.04;
    o[0] = rgb[0] * k; o[1] = rgb[1] * k; o[2] = rgb[2] * k; o[3] = 0.5 + weave * 0.04 + n * 0.12 + fib * 0.05; o[4] = 0.95;
  });
  age(p, { yellow: 0.45, stains: 1, bottomDirt: 0, seed });
  return pbr(p, { normal: 1.5 });
}

export function darkWood(seed = 51, base = [70, 44, 28]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const g = fbm(u * 2, v * 40, 2, 40, 5), f = noise(u * 4, v * 160, 4, 160);
    const k = 0.7 + g * 0.5 + f * 0.1;
    o[0] = base[0] * k; o[1] = base[1] * k; o[2] = base[2] * k; o[3] = 0.5 + g * 0.2; o[4] = 0.45 + g * 0.2;
  });
  age(p, { yellow: 0.05, stains: 0, bottomDirt: 0, seed });
  return pbr(p, { normal: 1.5 });
}

export function paintedWood(seed = 61, rgb = [214, 208, 192]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const brush = noise(u * 3, v * 120, 3, 120), n = fbm(u * 6, v * 6, 6, 6, 4);
    const cn = fbm(u * 10 + 3, v * 10, 10, 10, 5); const chip = cn > 0.78; const edge = cn > 0.75 && !chip;
    let R = rgb[0], G = rgb[1], B = rgb[2], hg = 0.55 + brush * 0.05, ro = 0.55;
    const k = 0.9 + n * 0.12; R *= k; G *= k; B *= k;
    if (chip) { const pr = fbm(u * 30, v * 30, 30, 30, 2) > 0.5; R = pr ? 150 : 98; G = pr ? 146 : 72; B = pr ? 136 : 50; hg = 0.4; ro = 0.8; } else if (edge) { R *= 0.82; G *= 0.8; B *= 0.76; hg = 0.62; }
    o[0] = R; o[1] = G; o[2] = B; o[3] = hg; o[4] = ro;
  });
  age(p, { yellow: 0.35, stains: 0, bottomDirt: 0, seed });
  return pbr(p, { normal: 2 });
}

export function cardboard(seed = 71) {
  srand(seed);
  const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 8, 8, 8, 4), fl = noise(u * 4, v * 60, 4, 60);
    const k = 0.85 + n * 0.2 + fl * 0.05;
    let R = 168 * k, G = 128 * k, B = 84 * k;
    if (v > 0.44 && v < 0.56) { R = 190 * k; G = 170 * k; B = 120 * k; } // tape
    o[0] = R; o[1] = G; o[2] = B; o[3] = 0.5 + fl * 0.1; o[4] = 0.9;
  });
  return pbr(p, { normal: 1 });
}

export function brick(seed = 81) {
  srand(seed);
  const W = 512, bh = 32, bw = 96;
  const p = paint(W, W, (u, v, x, y, o) => {
    const row = (y / bh) | 0, ox = row % 2 ? bw / 2 : 0;
    const bx = (((x + ox) / bw) | 0), lx = (x + ox) % bw, ly = y % bh;
    const tone = 0.75 + h2(bx * 7 + row, row * 3) * 0.4;
    const n = fbm(u * 16, v * 16, 16, 16, 4);
    let R = 120 * tone * (0.85 + n * 0.3), G = 58 * tone * (0.85 + n * 0.3), B = 44 * tone * (0.85 + n * 0.3);
    let hg = 0.7 + n * 0.1;
    if (lx < 4 || ly < 4) { R = 110; G = 104; B = 96; hg = 0.25; }
    // soot towards the top-centre (firebox)
    const soot = Math.max(0, 1 - Math.hypot(u - 0.5, (v - 0.2) * 1.4) * 2.2);
    R *= 1 - soot * 0.85; G *= 1 - soot * 0.85; B *= 1 - soot * 0.85;
    o[0] = R; o[1] = G; o[2] = B; o[3] = hg; o[4] = 0.92;
  });
  return pbr(p, { normal: 4 });
}

export function rug(seed = 91) {
  srand(seed);
  const W = 1024, H = 768;
  const pal = [[120, 28, 30], [30, 38, 70], [200, 180, 140], [150, 90, 40], [60, 20, 22]];
  const p = paint(W, H, (u, v, x, y, o) => {
    const dx = Math.abs(u - 0.5) * 2, dy = Math.abs(v - 0.5) * 2;
    const border = Math.max(dx, dy);
    let c = pal[0];
    if (border > 0.92) c = pal[4];
    else if (border > 0.86) c = pal[2];
    else if (border > 0.74) { const k = Math.sin((dx > dy ? v : u) * 80) * Math.sin(border * 60); c = k > 0.2 ? pal[2] : pal[1]; }
    else if (border > 0.70) c = pal[3];
    else {
      const r = Math.hypot(dx * 1.3, dy);
      const petals = Math.cos(Math.atan2(dy, dx) * 8) * 0.08;
      if (r < 0.28 + petals) c = r < 0.12 ? pal[2] : (r < 0.2 ? pal[1] : pal[3]);
      else { const k = Math.sin(dx * 40) * Math.sin(dy * 40); c = k > 0.55 ? pal[1] : k < -0.6 ? pal[3] : pal[0]; }
    }
    const n = fbm(u * 10, v * 8, 10, 8, 4), pile = noise(u * 300, v * 220, 300, 220);
    const wear = Math.max(0, fbm(u * 3 + 2, v * 3, 3, 3, 3) - 0.55) * 1.6;
    const k = (0.75 + n * 0.3 + pile * 0.12) * (1 - wear * 0.3);
    o[0] = c[0] * k + wear * 40; o[1] = c[1] * k + wear * 35; o[2] = c[2] * k + wear * 30; o[3] = 0.5 + pile * 0.3; o[4] = 1;
  });
  age(p, { yellow: 0.2, stains: 1, bottomDirt: 0, seed });
  const m = pbr(p, { normal: 2 });
  m.map.wrapS = m.map.wrapT = THREE.ClampToEdgeWrapping;
  return m;
}

export function metal(rgb = [150, 150, 150], seed = 101, rough = 0.45) {
  srand(seed);
  const p = paint(256, 256, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 8, 8, 8, 4), rust = Math.max(0, fbm(u * 5 + 3, v * 5, 5, 5, 4) - 0.6) * 3;
    o[0] = rgb[0] * (0.9 + n * 0.15) * (1 - rust) + 110 * rust; o[1] = rgb[1] * (0.9 + n * 0.15) * (1 - rust) + 60 * rust; o[2] = rgb[2] * (0.9 + n * 0.15) * (1 - rust) + 30 * rust;
    o[3] = 0.5 + rust * 0.2; o[4] = rough + rust * 0.5 + n * 0.1;
  });
  return pbr(p, { normal: 1, metalness: 0.6 });
}

export function porcelain() {
  return new THREE.MeshPhysicalMaterial({ color: 0xe8e4da, roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.2 });
}

// ---------------------------------------------------------------------
// Story props (paper, photos, crayon)
// ---------------------------------------------------------------------
function paperBase(w, h, tone = [228, 220, 196]) {
  const c = cv(w, h), ctx = c.getContext('2d');
  const id = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / w * 6, y / h * 6, 6, 6, 4), i = (y * w + x) * 4;
    const edge = Math.min(x, y, w - x, h - y) / Math.min(w, h);
    const e = edge < 0.06 ? (0.06 - edge) * 6 : 0;
    id.data[i] = tone[0] * (0.9 + n * 0.12) - e * 90; id.data[i + 1] = tone[1] * (0.9 + n * 0.12) - e * 100; id.data[i + 2] = tone[2] * (0.9 + n * 0.12) - e * 120; id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}
function simpleMat(c, rough = 0.9) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return new THREE.MeshStandardMaterial({ map: t, roughness: rough });
}

// Pencil height marks on the kitchen door frame: two columns, one unnamed
export function heightMarks(name) {
  const w = 128, h = 1024; const c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  x.font = '13px "Comic Sans MS", "Segoe Print", cursive';
  // 1024px = 2.1 m of frame
  const yAt = m => h - (m / 2.1) * h;
  const yours = [[0.86, 'age 3'], [0.95, '4'], [1.03, '5'], [1.10, '6'], [1.16, '7'], [1.22, '8'], [1.29, '9']];
  for (const [m, l] of yours) { const y = yAt(m); x.strokeStyle = 'rgba(40,40,50,.75)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(6, y); x.lineTo(58, y + (rand() - .5) * 2); x.stroke(); x.fillStyle = 'rgba(40,40,60,.7)'; x.fillText(`${name.toUpperCase()} ${l}`, 4, y - 3); }
  // the second column, no name, and it keeps going
  const theirs = [0.84, 0.93, 1.02, 1.09, 1.17, 1.23, 1.31, 1.38, 1.45, 1.52, 1.58, 1.63, 1.68, 1.72];
  theirs.forEach((m, i) => { const y = yAt(m); x.strokeStyle = 'rgba(60,40,40,.7)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(66, y); x.lineTo(122, y); x.stroke(); x.fillStyle = 'rgba(70,40,40,.65)'; x.fillText(i === theirs.length - 1 ? 'last yr' : '?', 98, y - 3); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
}

// An old family photograph: four blurred figures, one face scratched out
export function familyPhoto() {
  const w = 384, h = 288; const c = cv(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#7d6a50'); g.addColorStop(1, '#3e3222'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.filter = 'blur(3px)';
  const fig = (cx, top, hw, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(cx, top + hw * 0.9, hw * 0.7, hw * 0.85, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(cx - hw * 1.6, h); x.quadraticCurveTo(cx - hw * 1.5, top + hw * 2.2, cx, top + hw * 2); x.quadraticCurveTo(cx + hw * 1.5, top + hw * 2.2, cx + hw * 1.6, h); x.fill(); };
  fig(110, 40, 30, '#d9c3a0'); fig(270, 30, 32, '#cdb798'); fig(160, 130, 22, '#e2cfac'); fig(225, 128, 22, '#e0ccaa');
  x.filter = 'none';
  // scratches over the 4th face
  x.strokeStyle = 'rgba(245,240,225,.9)'; x.lineWidth = 2;
  for (let i = 0; i < 40; i++) { x.beginPath(); x.moveTo(205 + rand() * 40, 135 + rand() * 10); x.lineTo(205 + rand() * 40, 165 + rand() * 18); x.stroke(); }
  // sepia aging
  const id = x.getImageData(0, 0, w, h);
  for (let i = 0; i < id.data.length; i += 4) { const l = (id.data[i] * 0.3 + id.data[i + 1] * 0.59 + id.data[i + 2] * 0.11); const n = (rand() - .5) * 26; id.data[i] = l * 1.05 + 20 + n; id.data[i + 1] = l * 0.9 + 8 + n; id.data[i + 2] = l * 0.7 + n; }
  x.putImageData(id, 0, 0);
  x.strokeStyle = '#efe6d2'; x.lineWidth = 14; x.strokeRect(0, 0, w, h);
  return simpleMat(c, 0.35);
}

// A child's crayon drawing: house, mum, dad, me... and someone else
export function crayonDrawing(name) {
  const w = 512, h = 384; const c = paperBase(w, h, [236, 232, 220]); const x = c.getContext('2d');
  const scrib = (col, fn) => { x.strokeStyle = col; x.lineWidth = 3; x.lineCap = 'round'; for (let k = 0; k < 2; k++) { x.beginPath(); fn((a, b) => [a + (rand() - .5) * 3, b + (rand() - .5) * 3]); x.stroke(); } };
  scrib('#c23a2a', j => { const p = j(60, 200); x.moveTo(...p); x.lineTo(...j(130, 130)); x.lineTo(...j(200, 200)); x.lineTo(...j(60, 200)); x.moveTo(...j(75, 200)); x.lineTo(...j(75, 300)); x.lineTo(...j(185, 300)); x.lineTo(...j(185, 200)); });
  scrib('#e3b52a', j => { x.arc(440, 60, 30, 0, 7); });
  const person = (cx, s, col, label) => { scrib(col, j => { x.moveTo(cx + 16 * s, 230); x.arc(cx, 230, 16 * s, 0, 7); x.moveTo(...j(cx, 230 + 16 * s)); x.lineTo(...j(cx, 290)); x.moveTo(...j(cx - 22 * s, 255)); x.lineTo(...j(cx + 22 * s, 255)); x.moveTo(...j(cx, 290)); x.lineTo(...j(cx - 14 * s, 330)); x.moveTo(...j(cx, 290)); x.lineTo(...j(cx + 14 * s, 330)); }); x.fillStyle = col; x.font = '18px "Comic Sans MS", cursive'; x.fillText(label, cx - 20, 355); };
  person(250, 1.2, '#2a5bc2', 'MOM'); person(320, 1.3, '#2a8a3a', 'DAD'); person(385, 0.9, '#8a2ac2', name.toUpperCase().slice(0, 8));
  // the fourth one, scribbled in black, pressing hard
  x.strokeStyle = '#111'; x.lineWidth = 4;
  for (let i = 0; i < 70; i++) { x.beginPath(); x.moveTo(450 + (rand() - .5) * 36, 215 + rand() * 120); x.lineTo(450 + (rand() - .5) * 36, 215 + rand() * 120); x.stroke(); }
  x.fillStyle = '#111'; x.font = '18px "Comic Sans MS", cursive'; x.fillText('ME', 435, 355);
  return simpleMat(c, 0.95);
}

// Crayon writing all over the nursery wall
export function nurseryScrawl(name) {
  const w = 1024, h = 512; const c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  const N = name.toUpperCase();
  for (let i = 0; i < 46; i++) {
    x.save(); x.translate(rand() * w, 40 + rand() * (h - 60)); x.rotate((rand() - .5) * 0.5);
    x.font = `${18 + rand() * 30}px "Comic Sans MS", "Segoe Print", cursive`;
    x.fillStyle = `rgba(${120 + rand() * 60},${10 + rand() * 20},${10 + rand() * 20},${0.55 + rand() * 0.35})`;
    x.fillText(i % 9 === 4 ? 'MINE NOW' : N, 0, 0); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
}

export function notePaper(lines) {
  const w = 512, h = 512; const c = paperBase(w, h, [238, 232, 210]); const x = c.getContext('2d');
  x.strokeStyle = 'rgba(80,120,170,.35)'; for (let y = 80; y < h; y += 32) { x.beginPath(); x.moveTo(20, y); x.lineTo(w - 20, y); x.stroke(); }
  x.fillStyle = 'rgba(30,30,60,.85)'; x.font = '24px "Segoe Print","Bradley Hand",cursive';
  lines.forEach((l, i) => x.fillText(l, 36, 74 + i * 32));
  return simpleMat(c, 0.95);
}

export function calendar() {
  const w = 256, h = 360; const c = paperBase(w, h, [240, 236, 226]); const x = c.getContext('2d');
  x.fillStyle = '#7a2020'; x.font = 'bold 28px Georgia'; x.fillText('MARCH', 76, 160);
  x.fillStyle = '#555'; x.font = '12px Georgia';
  for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) { const d = r * 7 + k + 1; if (d > 31) continue; x.strokeStyle = '#bbb'; x.strokeRect(14 + k * 33, 180 + r * 34, 33, 34); x.fillText(String(d), 18 + k * 33, 193 + r * 34); }
  x.strokeStyle = '#b02020'; x.lineWidth = 3; x.beginPath(); x.arc(14 + 2 * 33 + 16, 180 + 2 * 34 + 17, 16, 0, 7); x.stroke();
  x.fillStyle = '#902020'; x.font = 'italic bold 15px Georgia'; x.fillText('E.', 14 + 2 * 33 + 13, 180 + 2 * 34 + 30);
  x.fillStyle = '#6a8aa0'; x.fillRect(14, 14, w - 28, 120);
  x.fillStyle = '#4a6a50'; x.beginPath(); x.moveTo(14, 134); x.lineTo(80, 60); x.lineTo(150, 134); x.fill();
  return simpleMat(c, 0.9);
}

// Night view outside windows: trees and fog
export function nightBackdrop() {
  const w = 1024, h = 512; const c = cv(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d1420'); g.addColorStop(0.6, '#1b2433'); g.addColorStop(1, '#0a0d12'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let layer = 0; layer < 3; layer++) {
    x.fillStyle = ['#151c27', '#0f141c', '#080a0e'][layer];
    for (let i = 0; i < 14; i++) {
      const tx = rand() * w, th = 180 + rand() * 260 + layer * 40, tw = 18 + rand() * 30;
      x.fillRect(tx, h - th, tw * 0.25, th);
      x.beginPath(); x.moveTo(tx - tw * 2, h - th * 0.3); x.lineTo(tx + tw * 0.12, h - th - 30); x.lineTo(tx + tw * 2.2, h - th * 0.3); x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Rain running down glass (alpha streaks), scrolled at runtime
export function rainStreaks() {
  const w = 256, h = 512; const c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    const px = rand() * w, py = rand() * h, l = 6 + rand() * 40;
    const g = x.createLinearGradient(0, py, 0, py + l); g.addColorStop(0, 'rgba(200,210,230,0)'); g.addColorStop(1, `rgba(200,215,235,${0.25 + rand() * 0.35})`);
    x.strokeStyle = g; x.lineWidth = 1 + rand() * 1.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rand() - .5) * 3, py + l); x.stroke();
    x.fillStyle = 'rgba(220,230,245,.45)'; x.beginPath(); x.arc(px, py + l, 1.4 + rand(), 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Flashlight cookie: hot centre, rings and imperfections like a real reflector
export function flashlightCookie() {
  const s = 256; const c = cv(s), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, s, s);
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(0.2, '#f2eee4'); g.addColorStop(0.28, '#d0cbbf'); g.addColorStop(0.34, '#dcd7cb'); g.addColorStop(0.6, '#7a766c'); g.addColorStop(0.85, '#2e2c28'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 7); x.fill();
  x.globalCompositeOperation = 'multiply';
  x.filter = 'blur(3px)'; for (let i = 0; i < 4; i++) { x.strokeStyle = `rgba(200,200,200,${0.25 + rand() * 0.2})`; x.lineWidth = 2 + rand() * 4; x.beginPath(); x.arc(s / 2 + rand() * 4, s / 2 + rand() * 4, 20 + rand() * 100, 0, 7); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Face for the other child (only ever seen at the very end)
export function otherFace() {
  const s = 256; const c = cv(s), x = c.getContext('2d');
  x.fillStyle = '#d9d2c4'; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(${150 + rand() * 60},${130 + rand() * 50},${120 + rand() * 40},0.08)`; x.fillRect(rand() * s, rand() * s, 3, 3); }
  const eye = ex => { const g = x.createRadialGradient(ex, 110, 2, ex, 110, 34); g.addColorStop(0, '#000'); g.addColorStop(0.5, '#050302'); g.addColorStop(1, 'rgba(60,40,40,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(ex, 112, 30, 36, 0, 0, 7); x.fill(); };
  eye(88); eye(168);
  x.fillStyle = 'rgba(10,5,5,.9)'; x.beginPath(); x.ellipse(128, 190, 22, 9, 0, 0, 7); x.fill();
  x.strokeStyle = 'rgba(120,60,70,.35)'; x.lineWidth = 1.5; for (let i = 0; i < 14; i++) { x.beginPath(); let px = 128 + (rand() - .5) * 200, py = 128 + (rand() - .5) * 200; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (rand() - .5) * 30; py += (rand() - .5) * 30; x.lineTo(px, py); } x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------
// Detail textures (decals, small props)
// ---------------------------------------------------------------------
function alphaMat(c, opts = {}) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: opts.rough ?? 0.9, polygonOffset: true, polygonOffsetFactor: -4, side: opts.side ?? THREE.FrontSide, alphaTest: opts.alphaTest ?? 0 });
}

// Corner cobweb: radial threads + spiral, dusty
export function cobweb() {
  const s = 512; const c = cv(s), x = c.getContext('2d'); x.clearRect(0, 0, s, s);
  const spokes = 11; const ang = []; for (let i = 0; i < spokes; i++) ang.push((i / (spokes - 1)) * Math.PI / 2 + (rand() - 0.5) * 0.08);
  x.strokeStyle = 'rgba(225,225,220,0.55)'; x.lineWidth = 1.1;
  for (const a of ang) { x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * s * (0.8 + rand() * 0.25), Math.sin(a) * s * (0.8 + rand() * 0.25)); x.stroke(); }
  x.strokeStyle = 'rgba(225,225,220,0.4)'; x.lineWidth = 0.8;
  for (let r = 30; r < s * 0.85; r += 14 + rand() * 10) {
    x.beginPath(); ang.forEach((a, i) => { const rr2 = r * (1 + (rand() - 0.5) * 0.08); const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2; if (i) x.quadraticCurveTo(Math.cos(a - 0.07) * rr2 * 0.95, Math.sin(a - 0.07) * rr2 * 0.95, px, py); else x.moveTo(px, py); }); x.stroke();
  }
  // broken strands and dust clumps
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(200,195,185,${0.2 + rand() * 0.4})`; x.beginPath(); x.arc(rand() * s * 0.7, rand() * s * 0.7, 1 + rand() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 8; i++) { x.strokeStyle = 'rgba(220,220,215,0.35)'; x.beginPath(); const a = rand() * Math.PI / 2, r = rand() * s * 0.6; x.moveTo(Math.cos(a) * r, Math.sin(a) * r); x.quadraticCurveTo(Math.cos(a) * r + 20, Math.sin(a) * r + 60, Math.cos(a) * r + rand() * 30, Math.sin(a) * r + 90 + rand() * 60); x.stroke(); }
  return alphaMat(c, { side: THREE.DoubleSide, rough: 1 });
}

// Small bare footprint, pressed into dust (darker, cleaner floor beneath)
export function footprint() {
  const w = 128, h = 256; const c = cv(w, h), x = c.getContext('2d'); x.clearRect(0, 0, w, h);
  x.filter = 'blur(3px)'; x.fillStyle = 'rgba(20,14,8,0.55)';
  x.beginPath(); x.ellipse(64, 150, 34, 70, 0.05, 0, 7); x.fill();
  x.beginPath(); x.ellipse(60, 218, 26, 30, 0, 0, 7); x.fill();
  const toes = [[40, 64, 13], [62, 56, 11], [80, 60, 10], [94, 70, 9], [104, 84, 8]];
  for (const [tx, ty, r] of toes) { x.beginPath(); x.ellipse(tx, ty, r, r * 1.2, 0, 0, 7); x.fill(); }
  x.filter = 'none';
  return alphaMat(c, { rough: 0.6 });
}

// Lighter rectangle where a picture used to hang (wallpaper kept out of the sun)
export function fadeMark() {
  const w = 256, h = 256; const c = cv(w, h), x = c.getContext('2d');
  x.filter = 'blur(4px)'; x.fillStyle = 'rgba(255,248,225,0.28)'; x.fillRect(14, 14, w - 28, h - 28); x.filter = 'none';
  x.fillStyle = 'rgba(60,50,40,0.5)'; x.beginPath(); x.arc(w / 2, 6, 3, 0, 7); x.fill();
  return alphaMat(c);
}

export function leaf() {
  const s = 128; const c = cv(s), x = c.getContext('2d'); x.clearRect(0, 0, s, s);
  x.fillStyle = `rgb(${90 + rand() * 50},${55 + rand() * 25},${25})`;
  x.beginPath(); x.moveTo(64, 6); x.quadraticCurveTo(120, 50, 64, 122); x.quadraticCurveTo(8, 50, 64, 6); x.fill();
  x.strokeStyle = 'rgba(40,25,10,.7)'; x.lineWidth = 2; x.beginPath(); x.moveTo(64, 10); x.lineTo(64, 124); x.stroke();
  for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(64, 30 + i * 14); x.lineTo(36 + rand() * 6, 20 + i * 14); x.moveTo(64, 30 + i * 14); x.lineTo(92 - rand() * 6, 20 + i * 14); x.stroke(); }
  return alphaMat(c, { side: THREE.DoubleSide, alphaTest: 0.5 });
}

// Envelope / paper
export function envelope(lines) {
  const w = 256, h = 160; const c = paperBase(w, h, [222, 214, 192]); const x = c.getContext('2d');
  x.fillStyle = 'rgba(40,40,60,.8)'; x.font = '15px Georgia'; lines.forEach((l, i) => x.fillText(l, 70, 80 + i * 18));
  x.fillStyle = '#7a2a2a'; x.fillRect(w - 50, 14, 32, 38); x.strokeStyle = 'rgba(30,30,30,.5)'; x.beginPath(); x.arc(w - 60, 40, 18, 0, 7); x.stroke();
  return simpleMat(c, 0.9);
}

// A space poster for the child's room, faded and water-damaged
export function poster() {
  const w = 384, h = 512; const c = cv(w, h), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0c1630'); g.addColorStop(1, '#1d2e5a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(255,255,240,${rand()})`; x.fillRect(rand() * w, rand() * h, 1.5, 1.5); }
  const pg = x.createRadialGradient(150, 250, 10, 180, 280, 120); pg.addColorStop(0, '#e0a060'); pg.addColorStop(1, '#6a3010'); x.fillStyle = pg; x.beginPath(); x.arc(180, 280, 110, 0, 7); x.fill();
  x.strokeStyle = 'rgba(230,200,160,.8)'; x.lineWidth = 6; x.beginPath(); x.ellipse(180, 280, 180, 40, -0.25, 0, 7); x.stroke();
  x.fillStyle = '#f0e0b0'; x.font = 'bold 44px Georgia'; x.textAlign = 'center'; x.fillText('THE PLANETS', w / 2, 70);
  const id = x.getImageData(0, 0, w, h);
  for (let i = 0; i < id.data.length; i += 4) { const px = (i / 4) % w, py = (i / 4 / w) | 0; const f = 0.55 + fbm(px / w * 4, py / h * 4, 4, 4, 3) * 0.35; id.data[i] = id.data[i] * f + 60 * (1 - f); id.data[i + 1] = id.data[i + 1] * f + 55 * (1 - f); id.data[i + 2] = id.data[i + 2] * f + 40 * (1 - f); }
  x.putImageData(id, 0, 0);
  return simpleMat(c, 0.7);
}

// An oil painting of a lake at dusk for the living room
export function painting() {
  const w = 512, h = 384; const c = cv(w, h), x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, h * 0.55); sky.addColorStop(0, '#3a3e48'); sky.addColorStop(1, '#a88a62'); x.fillStyle = sky; x.fillRect(0, 0, w, h * 0.55);
  x.fillStyle = '#2a3428'; x.beginPath(); x.moveTo(0, h * 0.55); for (let i = 0; i <= 20; i++) x.lineTo(i / 20 * w, h * 0.42 + Math.sin(i * 1.7) * 18 + rand() * 12); x.lineTo(w, h * 0.55); x.fill();
  const wt = x.createLinearGradient(0, h * 0.55, 0, h); wt.addColorStop(0, '#6a5a44'); wt.addColorStop(1, '#1c2220'); x.fillStyle = wt; x.fillRect(0, h * 0.55, w, h * 0.45);
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${rand() * 60 + 120},${rand() * 50 + 100},${rand() * 40 + 70},0.08)`; x.fillRect(rand() * w, rand() * h, 6 + rand() * 10, 2 + rand() * 3); }
  // a small figure standing on the far shore
  x.fillStyle = '#121410'; x.fillRect(318, h * 0.5 - 14, 3, 14); x.beginPath(); x.arc(319.5, h * 0.5 - 16, 2.2, 0, 7); x.fill();
  // craquelure
  x.strokeStyle = 'rgba(20,15,10,.25)'; x.lineWidth = 0.6; for (let i = 0; i < 120; i++) { let px = rand() * w, py = rand() * h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (rand() - .5) * 30; py += (rand() - .5) * 30; x.lineTo(px, py); } x.stroke(); }
  return simpleMat(c, 0.55);
}

// Velvet-ish curtain fabric
export function curtainFabric(rgb, seed) {
  srand(seed); const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => { const n = fbm(u * 4, v * 16, 4, 16, 4), f = noise(u * 128, v * 128, 128, 128); const k = 0.75 + n * 0.3 + f * 0.05; o[0] = rgb[0] * k; o[1] = rgb[1] * k; o[2] = rgb[2] * k; o[3] = 0.5 + f * 0.08; o[4] = 0.92; });
  age(p, { yellow: 0.2, stains: 1, bottomDirt: 0.5, seed });
  const m = pbr(p, { normal: 1 }); m.side = THREE.DoubleSide; return m;
}

export function towel(rgb) {
  const W = 256; const p = paint(W, W, (u, v, x, y, o) => { const n = noise(u * 160, v * 160, 160, 160), st = (v > 0.82 && v < 0.88) ? 0.7 : 1; o[0] = rgb[0] * (0.8 + n * 0.3) * st; o[1] = rgb[1] * (0.8 + n * 0.3) * st; o[2] = rgb[2] * (0.8 + n * 0.3) * st; o[3] = 0.4 + n * 0.4; o[4] = 1; });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0.3, seed: 77, mold: 0.4 });
  const m = pbr(p, { normal: 3 }); m.side = THREE.DoubleSide; return m;
}

// Striped mattress ticking
export function ticking() {
  const W = 256; const p = paint(W, W, (u, v, x, y, o) => { const s = (x % 32) < 5 ? 0.62 : 1; const n = fbm(u * 6, v * 6, 6, 6, 3), f = noise(u * 128, v * 128, 128, 128); const k = s * (0.85 + n * 0.2 + f * 0.05); o[0] = 214 * k; o[1] = 206 * k * (s < 1 ? 0.95 : 1); o[2] = 188 * k * (s < 1 ? 1.15 : 1); o[3] = 0.5 + f * 0.1 + (x % 32 < 5 ? 0.05 : 0); o[4] = 0.95; });
  age(p, { yellow: 0.5, stains: 1, bottomDirt: 0, seed: 88 });
  return pbr(p, { normal: 1.5 });
}

// Handwritten label / tag / page: lines of text on aged paper (or card)
export function label(lines, { w = 256, h = 128, font = '28px "Comic Sans MS", "Marker Felt", cursive', color = 'rgba(30,25,20,.85)', tone = [214, 200, 168], align = 'center', lh, rough = 0.9 } = {}) {
  const c = paperBase(w, h, tone), x = c.getContext('2d');
  x.fillStyle = color; x.font = font; x.textAlign = align; x.textBaseline = 'middle';
  const step = lh || h / (lines.length + 1);
  lines.forEach((l, i) => x.fillText(l, align === 'center' ? w / 2 : 16, step * (i + 1)));
  return simpleMat(c, rough);
}
