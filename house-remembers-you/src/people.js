// Realistic people built from CC0 MakeHuman bodies (see tools/bake_people.py).
// One baked file holds a woman, a man, a child, a boy and a baby; each figure
// is a skinned mesh with a Mixamo-named skeleton, re-posed with arms down so
// the game's simple pose table drives the real bones directly.
import * as THREE from 'three';
import { SND_BASES } from './sounds.js';
import { photo } from './photo.js';
import { fabric } from './textures.js';

let DATA = null, loading = null;
const geoCache = {};

export const peopleReady = () => !!DATA;
export function loadPeople() {
  if (loading) return loading;
  const bases = SND_BASES.map(b => b.replace(/sounds\/$/, 'models/'));
  loading = (async () => {
    for (const b of bases) {
      try { const r = await fetch(b + 'people.bin'); if (r.ok) { DATA = parse(await r.arrayBuffer()); warm(); return true; } } catch (e) { /* next */ }
    }
    return false;
  })();
  return loading;
}

// build every body (pose, shading, hair) a piece at a time in the background,
// so nobody's first appearance stalls the game
function warm() {
  const jobs = [['woman', 'warm'], ['man', 'warm'], ['child', 'warm'], ['boy', 'cold'], ['child', 'other'], ['baby', 'warm']];
  const next = () => { const j = jobs.shift(); if (!j) return; try { makePerson(j[0], j[1]); } catch (e) { /* built again on demand */ } setTimeout(next, 30); };
  setTimeout(next, 50);
}

function parse(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x50595248) throw new Error('bad people.bin');
  const hl = dv.getUint32(4, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  let o = 8 + hl;
  const take = (T, n) => { const a = new T(buf, o, n); o += a.byteLength; o += (-o) & 3; return a; };
  const D = { H, orig: take(Uint16Array, H.nOut), uv: take(Uint16Array, H.nOut * 2), si: take(Uint8Array, H.nUsed * 4), sw: take(Uint8Array, H.nUsed * 4), parts: {}, chars: {} };
  for (const k in H.parts) D.parts[k] = take(Uint16Array, H.parts[k]);
  for (const k in H.chars) D.chars[k] = { P: take(Int16Array, H.nUsed * 3), J: take(Float32Array, H.bones.length * 3), ...H.chars[k] };
  D.bi = Object.fromEntries(H.bones.map((b, i) => [b.replace('mixamorig:', ''), i]));
  return D;
}

// ----------------------------------------------------------------------------
// Rest pose: arms lowered and fingers relaxed, baked into the vertices so all
// bones have identity rotation at rest (the game's poses are rotations from it).
const REST = {
  LeftForeArm: [0, -0.1, -0.1], RightForeArm: [0, 0.1, 0.1],
  LeftHand: [0, 0, -0.05], RightHand: [0, 0, 0.05],
};
for (const s of ['Left', 'Right']) for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) REST[`${s}Hand${f}${k}`] = [0, 0, (s === 'Left' ? -1 : 1) * (0.2 + k * 0.13)];
for (const s of ['Left', 'Right']) REST[`${s}HandThumb2`] = [0.25, 0, 0];

const TWIST = { LeftForeArm: 1.0, RightForeArm: -1.0 };
let TWIST_SIGN = globalThis.HRY_TWIST ?? 1;
function restPose(name) {
  const D = DATA, C = D.chars[name], nb = D.H.bones.length;
  // bind-space bone matrices from joint positions (translation only)
  const Jw = []; for (let i = 0; i < nb; i++) Jw.push(new THREE.Vector3(C.J[i * 3], C.J[i * 3 + 1], C.J[i * 3 + 2]));
  const par = D.H.parents.map(p => p ? D.H.bones.indexOf(p) : -1);
  // the base mesh stands in an A-pose: lower each upper arm to hang about 8 degrees out from the body
  const rest = { ...REST };
  for (const [arm, fore, sgn] of [['LeftArm', 'LeftForeArm', 1], ['RightArm', 'RightForeArm', -1]]) {
    const a = D.bi[arm], f = D.bi[fore], dx = (Jw[f].x - Jw[a].x) * sgn, dy = Jw[f].y - Jw[a].y;
    const below = Math.atan2(-dy, dx); // angle below horizontal now
    rest[arm] = [0, 0, -sgn * (Math.PI / 2 - 0.14 - below)];
  }
  const world = [], newJ = [];
  const solve = i => { // parent before child, whatever order the rig lists them in
    if (world[i]) return world[i];
    const nm = D.H.bones[i].replace('mixamorig:', ''), r = rest[nm] || [0, 0, 0];
    const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2]));
    const tw = TWIST[nm]; // twist about the bone's own length (turns the palms toward the thighs)
    if (tw) { const c = D.H.parents.findIndex(pp => pp === D.H.bones[i]); if (c >= 0) local.multiply(new THREE.Matrix4().makeRotationAxis(Jw[c].clone().sub(Jw[i]).normalize(), tw * TWIST_SIGN)); }
    const p = par[i];
    local.setPosition(p < 0 ? Jw[i].clone() : Jw[i].clone().sub(Jw[p]));
    world[i] = p < 0 ? local : new THREE.Matrix4().multiplyMatrices(solve(p), local);
    newJ[i] = new THREE.Vector3().setFromMatrixPosition(world[i]);
    return world[i];
  };
  for (let i = 0; i < nb; i++) solve(i);
  // skin matrix = world * inverse(bind translation)
  const skinM = world.map((w, i) => new THREE.Matrix4().multiplyMatrices(w, new THREE.Matrix4().makeTranslation(-Jw[i].x, -Jw[i].y, -Jw[i].z)));
  const P = new Float32Array(D.H.nUsed * 3), v = new THREE.Vector3(), acc = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (let i = 0; i < D.H.nUsed; i++) {
    v.set(C.P[i * 3] * 1e-4, C.P[i * 3 + 1] * 1e-4, C.P[i * 3 + 2] * 1e-4); acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = D.sw[i * 4 + k] / 255; if (!w) continue; acc.addScaledVector(tmp.copy(v).applyMatrix4(skinM[D.si[i * 4 + k]]), w); }
    P[i * 3] = acc.x; P[i * 3 + 1] = acc.y; P[i * 3 + 2] = acc.z;
  }
  return { P, J: newJ, par };
}

// smooth normals that ignore UV seams (welded by original vertex)
function weldNormals(pos, index, orig, nUsed) {
  const acc = new Float32Array(nUsed * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const i0 = index[t], i1 = index[t + 1], i2 = index[t + 2];
    a.fromArray(pos, i0 * 3); b.fromArray(pos, i1 * 3); c.fromArray(pos, i2 * 3);
    const n = b.sub(a).cross(c.sub(a));
    for (const i of [i0, i1, i2]) { const o = orig[i] * 3; acc[o] += n.x; acc[o + 1] += n.y; acc[o + 2] += n.z; }
  }
  const out = new Float32Array(orig.length * 3);
  for (let i = 0; i < orig.length; i++) { const o = orig[i] * 3; const l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]); if (l > 1e-12) { out[i * 3] = acc[o] / l; out[i * 3 + 1] = acc[o + 1] / l; out[i * 3 + 2] = acc[o + 2] / l; } else out[i * 3 + 1] = 1; }
  return out;
}

// per character: positions/normals for every output vertex, landmarks, skin colours
function charGeo(name) {
  if (geoCache[name]) return geoCache[name];
  const D = DATA, n = D.H.nOut, rp = restPose(name);
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const o = D.orig[i] * 3; pos[i * 3] = rp.P[o]; pos[i * 3 + 1] = rp.P[o + 1]; pos[i * 3 + 2] = rp.P[o + 2]; }
  const allIdx = new Uint32Array([...D.parts.body, ...D.parts.lashes]);
  sculptFace(name, pos, D.chars[name].eyes.map(e => new THREE.Vector3(...e)), centroid(pos, D.parts.teeth));
  const nrm = weldNormals(pos, allIdx, D.orig, D.H.nUsed);
  const clothN = weldNormals(pos, new Uint32Array([...D.parts.tights, ...D.parts.skirt, ...D.parts.hair]), D.orig, D.H.nUsed);
  const uv = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) uv[i] = D.uv[i] / 65535;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { si[i * 4 + k] = D.si[D.orig[i] * 4 + k]; sw[i * 4 + k] = D.sw[D.orig[i] * 4 + k] / 255; }
  const dom = new Uint8Array(n); for (let i = 0; i < n; i++) dom[i] = si[i * 4];
  // landmarks
  const C = D.chars[name], eyes = C.eyes.map(e => new THREE.Vector3(...e));
  const mouth = centroid(pos, D.parts.teeth);
  const g = { name, pos, nrm, clothN, uv, si, sw, dom, J: rp.J, par: rp.par, eyes, eyeR: C.eyeR, mouth, height: C.height };
  g.ao = bakeAO(g, allIdx);
  g.colors = skinColors(g);
  g.lid = lidOffsets(g);
  g.jaw = jawOffsets(g);
  return (geoCache[name] = g);
}
// Small sculpting on the stock face so it reads as a person rather than a base mesh:
// fuller, shaped lips, a defined cupid's bow and philtrum, cheekbones, and for the man
// a heavier brow ridge and squarer jaw.
function sculptFace(name, pos, eyes, mouth) {
  const ed = eyes[0].distanceTo(eyes[1]), em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const ctr = new THREE.Vector3(em.x, em.y - ed * 0.3, em.z - ed * 1.3); // middle of the head
  const n = pos.length / 3, p = new THREE.Vector3(), d = new THREE.Vector3();
  const lipF = { woman: 0.0018, man: 0.0011, child: 0.0011, boy: 0.0009, baby: 0.0012 }[name] || 0.001;
  const adult = name === 'woman' || name === 'man', man = name === 'man';
  const ell = (c, rx, ry, rz) => { const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz; return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy + dz * dz)); };
  const m = mouth.clone(); m.z += ed * 0.32; const my = mouth.y - ed * 0.04;
  for (let i = 0; i < n; i++) {
    p.fromArray(pos, i * 3);
    if (p.y < em.y - ed * 2.6 || p.y > em.y + ed * 1.6 || p.z < em.z - ed * 1.4) continue;
    d.copy(p).sub(ctr).normalize();
    let push = 0;
    // lips: rounder and fuller, the upper lip's bow peaks either side of the middle
    const lip = ell(new THREE.Vector3(m.x, my, m.z), ed * 0.5, ed * 0.2, ed * 0.35);
    if (lip > 0) {
      const xo = Math.abs(p.x - m.x) / ed, upper = p.y > my;
      const bow = upper ? 1 + 0.5 * Math.exp(-(((xo - 0.1) / 0.08) ** 2)) - 0.3 * Math.exp(-((xo / 0.05) ** 2)) : 1.15;
      push += Math.pow(lip, 0.6) * lipF * bow;
    }
    // philtrum: two soft ridges above the upper lip
    const ph = ell(new THREE.Vector3(m.x, my + ed * 0.22, m.z), ed * 0.16, ed * 0.16, ed * 0.3);
    if (ph > 0) push += ph * 0.0006 * (Math.abs(p.x - m.x) / ed > 0.05 ? 1 : -0.6);
    // cheekbones
    for (const sgn of [-1, 1]) push += ell(new THREE.Vector3(em.x + sgn * ed * 0.85, em.y - ed * 0.45, em.z - ed * 0.15), ed * 0.45, ed * 0.28, ed * 0.5) * (adult ? 0.0018 : 0.0008);
    if (man) {
      // brow ridge and a squarer jaw
      push += ell(new THREE.Vector3(em.x, em.y + ed * 0.42, em.z + ed * 0.1), ed * 1.1, ed * 0.2, ed * 0.5) * 0.0022;
      for (const sgn of [-1, 1]) { const jw = ell(new THREE.Vector3(em.x + sgn * ed * 1.05, em.y - ed * 1.65, em.z - ed * 0.9), ed * 0.45, ed * 0.45, ed * 0.6); if (jw > 0) { p.x += sgn * jw * 0.003; } }
      push += ell(new THREE.Vector3(m.x, m.y - ed * 0.85, m.z - ed * 0.05), ed * 0.4, ed * 0.3, ed * 0.4) * 0.0015; // chin
    }
    if (push) p.addScaledVector(d, push);
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
  }
}
// Ambient occlusion baked per vertex: the body is voxelised and short rays are
// marched out of every vertex, so eye sockets, nostrils, the mouth line, armpits,
// between fingers and toes and under the chin all darken the way real skin does.
const DIRS = (() => { const d = [], n = 26; for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; d.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return d; })();
function bakeAO(g, idx) {
  const P = g.pos, n = P.length / 3, c = Math.max(0.0035, g.height * 0.0045);
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const pad = 0.2; x0 -= pad; y0 -= pad; z0 -= pad;
  const nx = Math.ceil((x1 - x0 + pad) / c), ny = Math.ceil((y1 - y0 + pad) / c), nz = Math.ceil((z1 - z0 + pad) / c);
  const grid = new Uint8Array(nx * ny * nz);
  const mark = (x, y, z) => { const i = ((x - x0) / c) | 0, j = ((y - y0) / c) | 0, k = ((z - z0) / c) | 0; grid[(j * nz + k) * nx + i] = 1; };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const e = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[d], P[a + 1] - P[d + 1], P[a + 2] - P[d + 2]), Math.hypot(P[b] - P[d], P[b + 1] - P[d + 1], P[b + 2] - P[d + 2]));
    const s = Math.max(1, Math.ceil(e / (c * 0.6)));
    for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) { const wu = u / s, wv = v / s, ww = 1 - wu - wv; mark(P[a] * ww + P[b] * wu + P[d] * wv, P[a + 1] * ww + P[b + 1] * wu + P[d + 1] * wv, P[a + 2] * ww + P[b + 2] * wu + P[d + 2] * wv); }
  }
  const ao = new Float32Array(n), N = g.nrm, maxD = 0.16 * g.height / 1.7, step = c * 0.85, steps = Math.ceil(maxD / step);
  for (let i = 0; i < n; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], qx = N[i * 3], qy = N[i * 3 + 1], qz = N[i * 3 + 2];
    let occ = 0, wsum = 0;
    for (const d of DIRS) {
      const cs = d[0] * qx + d[1] * qy + d[2] * qz; if (cs < 0.1) continue;
      wsum += cs; let hit = 0;
      for (let k = 2; k <= steps; k++) {
        const r = k * step, x = ((px + d[0] * r - x0) / c) | 0, y = ((py + d[1] * r - y0) / c) | 0, z = ((pz + d[2] * r - z0) / c) | 0;
        if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
        if (grid[(y * nz + z) * nx + x]) { hit = 1 - (r / maxD) * 0.6; break; }
      }
      occ += hit * cs;
    }
    ao[i] = wsum ? 1 - occ / wsum : 1;
  }
  return ao;
}
// Blinking: each upper-lid vertex (and its lashes) gets the offset that swings it
// down over the eyeball, about a hinge through the eye's centre. The vertex shader
// adds offset * blink, so one uniform opens and closes the eyes.
function lidOffsets(g) {
  const n = g.pos.length / 3, out = new Float32Array(n * 3), R = g.eyeR, p = new THREE.Vector3();
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    for (const c of g.eyes) {
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, r = Math.hypot(dy, dz);
      if (dz < -R * 0.2 || r > R * 2.0 || Math.abs(dx) > R * 1.6) continue;
      const e = Math.atan2(dy, dz); if (e < -0.15 || e > 1.5) continue;
      const w = (1 - sm(R * 1.15, R * 1.9, Math.hypot(dx * 0.6, r))) * (1 - sm(0.9, 1.45, e)) * (1 - sm(R * 1.0, R * 1.6, Math.abs(dx)));
      if (w <= 0) continue;
      const th = (e + 0.28) * w; // swing down to just below the eye's centre
      const cy = Math.cos(th), sy = Math.sin(th);
      const ny = dy * cy - dz * sy, nz = dy * sy + dz * cy;
      // keep the closed lid just outside the eyeball
      const k = Math.max(1, (R * 1.04) / Math.max(1e-6, Math.hypot(dx, ny, nz)));
      out[i * 3] = dx * k - dx; out[i * 3 + 1] = ny * k - dy; out[i * 3 + 2] = nz * k - dz;
    }
  }
  return out;
}
// Talking: the lower lip, chin and lower teeth swing open about the jaw hinge
// (just in front of the ears). Offsets at full open; the shader scales them.
function jawOffsets(g) {
  const n = g.pos.length / 3, out = new Float32Array(n * 3), ed = g.eyes[0].distanceTo(g.eyes[1]);
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5), my = g.mouth.y - ed * 0.04;
  const hy = em.y - ed * 0.75, hz = em.z - ed * 1.55, A = 0.22;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const teeth = new Set(DATA.parts.teeth), hb = DATA.bi.Head;
  for (let i = 0; i < n; i++) {
    const x = g.pos[i * 3] - em.x, y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2];
    let w;
    if (teeth.has(i)) w = y < g.mouth.y ? 1 : 0;
    else {
      if (g.dom[i] !== hb && g.dom[i] !== DATA.bi.Neck) continue;
      w = sm(my + ed * 0.03, my - ed * 0.1, y) // below the lips' meeting line
        * (1 - sm(my - ed * 0.85, my - ed * 1.45, y)) // fading into the neck under the chin
        * sm(hz + ed * 0.1, hz + ed * 0.6, z) // in front of the hinge
        * (1 - sm(ed * 0.9, ed * 1.35, Math.abs(x)));
    }
    if (w <= 0) continue;
    const dy = y - hy, dz = z - hz, th = A * w, c = Math.cos(th), s = Math.sin(th);
    out[i * 3 + 1] = dy * c - dz * s - dy; out[i * 3 + 2] = dy * s + dz * c - dz;
  }
  return out;
}
function centroid(pos, idx) { const c = new THREE.Vector3(); for (const i of idx) { c.x += pos[i * 3]; c.y += pos[i * 3 + 1]; c.z += pos[i * 3 + 2]; } return c.multiplyScalar(1 / idx.length); }

// Skin: a base tone with real variation: redder lips, cheeks, nose, ears,
// knuckles and knees, a cooler tint under the eyes, paler palms.
function skinColors(g) {
  const n = g.pos.length / 3, col = new Float32Array(n * 3), L = LOOK[g.name];
  const hc = L ? L.hairRGB.map(v => Math.pow(v / 255, 2.2) * 1.4) : null;
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5), ed = g.eyes[0].distanceTo(g.eyes[1]);
  const m = g.mouth.clone(); m.z += ed * 0.32; m.y -= ed * 0.08;
  const nose = em.clone(); nose.y -= ed * 0.55; nose.z += ed * 0.75;
  const p = new THREE.Vector3();
  const ell = (c, rx, ry, rz) => { const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz; return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy + dz * dz)); };
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    let r = 0.74, gg = 0.50, b = 0.40; // linear albedo of fair skin (tinted per kind)
    const lip = Math.pow(ell(m, ed * 0.42, ed * 0.14, ed * 0.35), 0.45) * (p.z > m.z - ed * 0.25 ? 1 : 0);
    const cheekL = ell(new THREE.Vector3(em.x + ed * 0.62, em.y - ed * 0.5, em.z + ed * 0.25), ed * 0.38, ed * 0.3, ed * 0.4);
    const cheekR = ell(new THREE.Vector3(em.x - ed * 0.62, em.y - ed * 0.5, em.z + ed * 0.25), ed * 0.38, ed * 0.3, ed * 0.4);
    const nz = ell(nose, ed * 0.22, ed * 0.3, ed * 0.3);
    const under = Math.max(ell(new THREE.Vector3(g.eyes[0].x, g.eyes[0].y - ed * 0.22, g.eyes[0].z), ed * 0.3, ed * 0.12, ed * 0.3), ell(new THREE.Vector3(g.eyes[1].x, g.eyes[1].y - ed * 0.22, g.eyes[1].z), ed * 0.3, ed * 0.12, ed * 0.3));
    const flush = Math.min(1, cheekL + cheekR + nz * 0.8);
    const lipS = Math.min(1, lip * 1.6);
    r += flush * 0.05 - lipS * 0.1; gg -= lipS * 0.3 + flush * 0.08; b -= lipS * 0.15 + flush * 0.05;
    // smile lines: from beside the nose down to the corners of the mouth (deeper with age)
    if (g.name === 'woman' || g.name === 'man') for (const sgn of [-1, 1]) {
      const ax = nose.x + sgn * ed * 0.38, ay = nose.y - ed * 0.05, bx = m.x + sgn * ed * 0.5, by = m.y - ed * 0.12;
      const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.y - ay) * vy) / (vx * vx + vy * vy)));
      const dd = Math.hypot(p.x - (ax + vx * t), p.y - (ay + vy * t)) / ed, outside = (p.x - (ax + vx * t)) * sgn > 0;
      if (p.z > m.z - ed * 0.7 && dd < 0.09 && t > 0.05) { const k = (1 - dd / 0.09) * Math.sin(t * Math.PI) * (g.name === 'man' ? 0.16 : 0.1) * (outside ? 1 : 0.5); r -= k * 0.8; gg -= k * 0.85; b -= k * 0.7; }
    }
    r -= under * 0.1; gg -= under * 0.08; b -= under * 0.02;
    // the lash line: a darker rim right round each eye
    const lash = Math.max(...g.eyes.map(e => { const d = Math.hypot(p.x - e.x, (p.y - e.y) * 1.25, p.z - e.z) / g.eyeR; return d < 1.55 ? 1 - Math.abs(d - 1.12) / 0.43 : 0; }));
    if (lash > 0) { r -= lash * 0.16; gg -= lash * 0.14; b -= lash * 0.1; }
    // a shadow of stubble on the man's jaw and upper lip
    // where the lips meet: a fine dark line; ears are thin and redder
    const myl = g.mouth.y - ed * 0.04;
    if (lipS > 0.05 && Math.abs(p.y - myl) < ed * 0.035 && p.z > m.z - ed * 0.3) { const k = 1 - Math.abs(p.y - myl) / (ed * 0.035); r *= 1 - k * 0.45; gg *= 1 - k * 0.55; b *= 1 - k * 0.5; }
    if (DATA.H.bones[g.dom[i]] === 'mixamorig:Head' && Math.abs(p.x - em.x) > ed * 1.15 && p.y < em.y + ed * 0.35 && p.y > em.y - ed * 0.95) { r += 0.04; gg -= 0.06; b -= 0.04; }
    if (g.name === 'man') { const jaw = ell(new THREE.Vector3(m.x, m.y - ed * 0.35, m.z - ed * 0.55), ed * 1.15, ed * 0.75, ed * 1.0) * (p.y < em.y - ed * 0.75 ? 1 : 0) * (1 - lipS); r -= jaw * 0.14; gg -= jaw * 0.11; b -= jaw * 0.06; }
    // extremities are a little redder, the trunk a little paler
    const bone = DATA.H.bones[g.dom[i]];
    if (/Hand|Foot|Toe/.test(bone)) { r += 0.02; gg -= 0.04; b -= 0.03; }
    if (/Spine|Hips/.test(bone)) { r += 0.01; gg += 0.01; b += 0.01; }
    // soft blotchiness
    const s = Math.sin(p.x * 91 + p.y * 37) * Math.sin(p.z * 73 + p.y * 53) * 0.02;
    // fine hairs and shadow just below the hairline, and the skin under the brows
    if (L) {
      const hd = hairline(g, L.hair, i), band = ed * 0.22;
      let hk = hd > -band ? Math.min(1, 1 + hd / band) * 0.55 : 0;
      for (const e of g.eyes) { const t = (p.x - e.x) * Math.sign(e.x - em.x) / ed; if (t > -0.36 && t < 0.44 && p.z > e.z - g.eyeR * 0.5) { const by = e.y + ed * (0.27 + Math.sin(Math.min(1, (t + 0.32) / 0.72 * 1.3) * 2.6) * 0.07); hk = Math.max(hk, (1 - Math.min(1, Math.abs(p.y - by) / (ed * (g.name === 'man' ? 0.09 : 0.08)))) * (g.name === 'baby' ? 0.1 : 0.2)); } }
      if (hk > 0) { r += (hc[0] - r) * hk; gg += (hc[1] - gg) * hk; b += (hc[2] - b) * hk; }
    }
    const ao = Math.pow(g.ao[i], 1.4), red = (1 - g.ao[i]) * 0.12; // occluded skin is darker and redder (light scatters through it)
    col[i * 3] = (r + s) * (ao + red); col[i * 3 + 1] = (gg + s * 0.8) * ao; col[i * 3 + 2] = (b + s * 0.6) * ao;
  }
  // skin oiliness (shinier forehead, nose and chin), stored for the shader
  g.oil = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    g.oil[i] = Math.min(1, ell(new THREE.Vector3(em.x, em.y + ed * 0.7, em.z + ed * 0.1), ed * 0.75, ed * 0.45, ed * 0.6) * 1.5 + ell(nose, ed * 0.3, ed * 0.75, ed * 0.5) * 1.6 + ell(new THREE.Vector3(m.x, m.y - ed * 0.6, m.z), ed * 0.4, ed * 0.3, ed * 0.5) * 1.2 + ell(new THREE.Vector3(m.x, g.mouth.y - ed * 0.04, m.z), ed * 0.45, ed * 0.18, ed * 0.35) * 2.2);
  }
  return col;
}

// Which bones a garment hides (body triangles fully under clothing are dropped)
const COVER = {
  pyjamas: /Spine|Hips|Arm|ForeArm|UpLeg|Leg$|Shoulder/,
  dress: /Spine|Hips|Arm$|Shoulder|UpLeg/,
  gown: /Spine|Hips|Shoulder|UpLeg|Arm$/,
  shirt: /Spine|Hips|Arm|ForeArm|UpLeg|Leg$|Shoulder/,
};

function partGeo(g, part, opts = {}) {
  const key = g.name + '/' + part + '/' + (opts.key || '');
  if (geoCache[key]) return geoCache[key];
  const D = DATA; let idx = D.parts[part];
  if (opts.cover) { const re = opts.cover, keep = []; for (let t = 0; t < idx.length; t += 3) { if ([0, 1, 2].every(k => re.test(D.H.bones[g.dom[idx[t + k]]]))) continue; keep.push(idx[t], idx[t + 1], idx[t + 2]); } idx = keep; }
  if (opts.drop) { const re = opts.drop, keep = []; for (let t = 0; t < idx.length; t += 3) { if ([0, 1, 2].some(k => re.test(D.H.bones[g.dom[idx[t + k]]]))) continue; keep.push(idx[t], idx[t + 1], idx[t + 2]); } idx = keep; }
  // compact the vertex set for this part
  const map = new Map(), sel = []; const index = [];
  for (const i of idx) { let j = map.get(i); if (j === undefined) { j = sel.length; map.set(i, j); sel.push(i); } index.push(j); }
  const N = sel.length, P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), U = new Float32Array(N * 2), SI = new Uint16Array(N * 4), SW = new Float32Array(N * 4), CO = new Float32Array(N * 3);
  const src = part === 'body' || part === 'lashes' ? g.nrm : g.clothN, push = opts.push || 0;
  sel.forEach((i, j) => {
    for (let k = 0; k < 3; k++) { Nn[j * 3 + k] = src[i * 3 + k]; P[j * 3 + k] = g.pos[i * 3 + k] + Nn[j * 3 + k] * push; CO[j * 3 + k] = g.colors[i * 3 + k]; }
    U[j * 2] = g.uv[i * 2]; U[j * 2 + 1] = g.uv[i * 2 + 1];
    for (let k = 0; k < 4; k++) { SI[j * 4 + k] = g.si[i * 4 + k]; SW[j * 4 + k] = g.sw[i * 4 + k]; }
  });
  if (part === 'tights' || part === 'skirt') {
    foldCloth(g, part, sel, P, Nn, opts);
    // hems: edges used by only one triangle are where the cloth ends; turn them out a little
    const key = sel.map(i => DATA.orig[i]), ec = new Map(), ek = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const e = ek(key[index[t + k]], key[index[t + (k + 1) % 3]]); ec.set(e, (ec.get(e) || 0) + 1); }
    const hem = new Set(); for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const a = key[index[t + k]], b = key[index[t + (k + 1) % 3]]; if (ec.get(ek(a, b)) === 1) { hem.add(a); hem.add(b); } }
    opts.hem = sel.map(i => hem.has(DATA.orig[i]));
    sel.forEach((i, j) => { if (opts.hem[j]) for (let k = 0; k < 3; k++) P[j * 3 + k] += Nn[j * 3 + k] * 0.0018; });
    reNormal(P, Nn, index, key);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  if (part === 'body' || part === 'lashes' || part === 'teeth') for (const [nm, src] of [['lidD', g.lid], ['jawD', g.jaw]]) { const LD = new Float32Array(N * 3); sel.forEach((i, j) => { LD[j * 3] = src[i * 3]; LD[j * 3 + 1] = src[i * 3 + 1]; LD[j * 3 + 2] = src[i * 3 + 2]; }); geo.setAttribute(nm, new THREE.BufferAttribute(LD, 3)); }
  if (part === 'body') { const OI = new Float32Array(N); sel.forEach((i, j) => { OI[j] = g.oil[i]; }); geo.setAttribute('oil', new THREE.BufferAttribute(OI, 1)); }
  if (part === 'body') { const HA = new Float32Array(N); sel.forEach((i, j) => { const b = DATA.H.bones[g.dom[i]] || ''; HA[j] = /Hand(Index|Middle|Ring|Pinky|Thumb)3/.test(b) ? 2 : /Hand/.test(b) ? 1 : 0; }); geo.setAttribute('hand', new THREE.BufferAttribute(HA, 1)); } // hands, and the last joint of each finger
  if (part !== 'body') sel.forEach((i, j) => { const a = (0.25 + 0.75 * Math.pow(g.ao[i], 1.2)) * (opts.hem && opts.hem[j] ? 0.72 : 1); CO[j * 3] = CO[j * 3 + 1] = CO[j * 3 + 2] = a; });
  geo.setAttribute('color', new THREE.BufferAttribute(CO, 3));
  geo.setIndex(index); geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.6;
  return (geoCache[key] = geo);
}

// Cloth isn't skin-tight: it hangs a little loose, bunches into rings across the
// limbs and the waist, and a skirt falls in vertical folds that deepen toward the hem.
const hash3 = (x, y, z) => Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 0.5 + Math.sin(x * 5.3 - z * 7.1 + y * 3.7) * 0.5;
function foldCloth(g, part, sel, P, Nn, opts) {
  const D = DATA, J = g.J, nb = D.H.bones.length;
  if (!g.axis) { // each bone's direction (toward its first child)
    g.axis = []; for (let b = 0; b < nb; b++) { const c = g.par.indexOf(b); g.axis.push(c >= 0 ? J[c].clone().sub(J[b]).normalize() : new THREE.Vector3(0, 1, 0)); }
  }
  const hips = J[D.bi.Hips], p = new THREE.Vector3(), seed = opts.key ? opts.key.length * 1.7 : 1;
  sel.forEach((i, j) => {
    p.set(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
    let f;
    if (part === 'skirt') {
      const depth = Math.min(1, Math.max(0, (hips.y - p.y) / (hips.y * 0.75)));
      const th = Math.atan2(p.x - hips.x, p.z - hips.z), ph = Math.sin(p.y * 9 + seed) * 0.6;
      f = 0.004 + depth * (0.013 * (Math.sin(th * 8 + ph) * 0.65 + Math.sin(th * 15 + seed + ph * 2) * 0.35) + 0.012) + hash3(p.x * 30, p.y * 30, p.z * 30) * 0.0015;
    } else {
      const b = g.dom[i], ax = g.axis[b], s0 = p.clone().sub(J[b]).dot(ax), nm = D.H.bones[b];
      const limb = /Arm|Leg/.test(nm), joint = /ForeArm|Leg$/.test(nm) && s0 < 0.09 ? 1.8 : 1; // bunching just past elbows and knees
      const waist = /Spine$|Hips/.test(nm) ? 1.5 : 1;
      const wav = Math.sin(s0 * (limb ? 150 : 110) + hash3(p.x * 9, p.y * 9, p.z * 9) * 2.5 + seed);
      f = limb ? 0.0012 * joint * wav * (0.6 + 0.4 * hash3(p.x * 7, p.y * 7, p.z * 7)) + 0.001
        : 0.0016 * waist * hash3(p.x * 13 + seed, p.y * 9, p.z * 13) + 0.0006 * hash3(p.x * 35, p.y * 35, p.z * 35) + 0.0022;
    }
    for (let k = 0; k < 3; k++) P[j * 3 + k] += Nn[j * 3 + k] * f;
  });
}
// normals for displaced cloth, welded across UV seams
function reNormal(P, Nn, index, key) {
  const acc = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const i0 = index[t], i1 = index[t + 1], i2 = index[t + 2];
    a.fromArray(P, i0 * 3); b.fromArray(P, i1 * 3); c.fromArray(P, i2 * 3);
    const n = b.sub(a).cross(c.sub(a));
    for (const i of [i0, i1, i2]) { const k = key[i]; const v = acc.get(k) || acc.set(k, [0, 0, 0]).get(k); v[0] += n.x; v[1] += n.y; v[2] += n.z; }
  }
  for (let i = 0; i < key.length; i++) { const v = acc.get(key[i]); if (!v) continue; const l = Math.hypot(v[0], v[1], v[2]); if (l > 1e-12) { Nn[i * 3] = v[0] / l; Nn[i * 3 + 1] = v[1] / l; Nn[i * 3 + 2] = v[2] / l; } }
}

// ----------------------------------------------------------------------------
// Materials
const pore = (() => { // fine skin relief (pores and creases), tiled in UV space
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); const id = x.createImageData(256, 256);
  const h = new Float32Array(256 * 256); for (let i = 0; i < h.length; i++) h[i] = Math.random();
  for (let k = 0; k < 2; k++) { const t = h.slice(); for (let y = 0; y < 256; y++) for (let xx = 0; xx < 256; xx++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += t[((y + dy) & 255) * 256 + ((xx + dx) & 255)]; h[y * 256 + xx] = s / 9; } }
  for (let y = 0; y < 256; y++) for (let xx = 0; xx < 256; xx++) {
    const dx = (h[y * 256 + ((xx + 1) & 255)] - h[y * 256 + ((xx - 1) & 255)]) * 6, dy = (h[((y + 1) & 255) * 256 + xx] - h[((y - 1) & 255) * 256 + xx]) * 6, l = Math.hypot(dx, dy, 1), i = (y * 256 + xx) * 4;
    id.data[i] = (dx / l * 0.5 + 0.5) * 255; id.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
  }
  x.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); return t;
})();

// mottled skin colour: blotches, faint veins and freckles, multiplied over the tone
const skinMap = (() => {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = 'rgb(236,236,236)'; x.fillRect(0, 0, S, S);
  const dot = (px, py, r, col) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2); } };
  for (let i = 0; i < 260; i++) dot(Math.random() * S, Math.random() * S, 20 + Math.random() * 60, Math.random() < 0.5 ? 'rgba(200,120,110,0.10)' : 'rgba(255,245,235,0.12)');
  for (let i = 0; i < 40; i++) { // veins
    x.strokeStyle = 'rgba(120,130,170,0.07)'; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); let px = Math.random() * S, py = Math.random() * S, a = Math.random() * 6.28; x.moveTo(px, py);
    for (let k = 0; k < 12; k++) { a += (Math.random() - 0.5) * 0.8; px += Math.cos(a) * 12; py += Math.sin(a) * 12; x.lineTo(px, py); } x.stroke(); }
  for (let i = 0; i < 1600; i++) dot(Math.random() * S, Math.random() * S, 1 + Math.random() * 2.2, `rgba(${120 + Math.random() * 40},${70 + Math.random() * 30},50,${0.08 + Math.random() * 0.18})`);
  const id = x.getImageData(0, 0, S, S), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 10; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); return t;
})();

// the hunter's skin: drowned and long dead. Grey-white, mottled, with dark veins showing through
const deadMap = (() => {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = 'rgb(214,220,216)'; x.fillRect(0, 0, S, S);
  const dot = (px, py, r, col) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2); } };
  for (let i = 0; i < 160; i++) dot(Math.random() * S, Math.random() * S, 25 + Math.random() * 70, Math.random() < 0.5 ? 'rgba(120,130,150,0.16)' : Math.random() < 0.5 ? 'rgba(150,160,120,0.12)' : 'rgba(150,110,130,0.12)');
  const vein = (px, py, a, w, n, al) => { // branching, so they look like vessels rather than scratches
    x.lineCap = 'round';
    for (let k = 0; k < n; k++) {
      const nx = px + Math.cos(a) * 7, ny = py + Math.sin(a) * 7;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { x.strokeStyle = `rgba(52,60,${92 + Math.random() * 20},${al})`; x.lineWidth = w; x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(nx + ox, ny + oy); x.stroke(); }
      px = nx; py = ny; a += (Math.random() - 0.5) * 0.7; w *= 0.985;
      if (w > 0.6 && Math.random() < 0.08) vein(px, py, a + (Math.random() < 0.5 ? 0.8 : -0.8), w * 0.6, n - k, al * 0.85);
    }
  };
  for (let i = 0; i < 26; i++) vein(Math.random() * S, Math.random() * S, Math.random() * 6.28, 1.6 + Math.random() * 1.6, 18 + Math.random() * 20, 0.22 + Math.random() * 0.16);
  for (let i = 0; i < 1800; i++) dot(Math.random() * S, Math.random() * S, 1 + Math.random() * 2.4, `rgba(${70 + Math.random() * 40},${70 + Math.random() * 30},${60 + Math.random() * 30},${0.08 + Math.random() * 0.16})`);
  const id = x.getImageData(0, 0, S, S), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 12; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
})();

const SKIN = {
  warm: { tone: [1.0, 0.95, 0.9], sheen: 0xff9a7a },
  cold: { tone: [0.66, 0.7, 0.78], sheen: 0x8fa0b8 },
  other: { tone: [0.6, 0.64, 0.66], sheen: 0x8a9aa0 },
};
function skinMat(kind, g) {
  const s = SKIN[kind];
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(...s.tone), map: kind === 'other' ? deadMap : skinMap, vertexColors: true, roughness: 0.5, normalMap: pore, normalScale: new THREE.Vector2(0.14, 0.14),
    sheen: 0.35, sheenRoughness: 0.55, sheenColor: s.sheen, clearcoat: 0.06, clearcoatRoughness: 0.5,
  });
  if (kind === 'other') { m.roughness = 0.34; m.clearcoat = 0.45; m.clearcoatRoughness = 0.25; m.sheen = 0.15; m.normalScale.set(0.2, 0.2); } // wet
  skinShader(m, kind, g);
  return m;
}
// a torch held close would burn skin to flat white: roll the highlights off softly
const KNEE = `{ float L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)); if (L > 0.55) outgoingLight *= (0.55 + 0.4 * (1.0 - exp(-(L - 0.55) / 0.4))) / L; }`;
// add the eyelid offset before skinning
function lidVS(sh, ud) {
  sh.uniforms.blink = ud.blink; sh.uniforms.jaw = ud.jaw;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lidD; attribute vec3 jawD; uniform float blink; uniform float jaw;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += lidD * blink + jawD * jaw;');
}
// subsurface look: light wraps past the terminator and bleeds red; memories glow at the rim
function skinShader(m, kind, g) {
  const dead = kind === 'other' && g;
  if (dead) { const ed = g.eyes[0].distanceTo(g.eyes[1]); m.userData.face = { eL: { value: g.eyes[0].clone() }, eR: { value: g.eyes[1].clone() }, mo: { value: g.mouth.clone() }, ed: { value: ed }, rage: { value: 0 }, flow: { value: 1 }, gdir: { value: new THREE.Vector2(0, -1) }, rs: { value: 1 }, wL: { value: wristOf(g, 'Left').clone() }, wR: { value: wristOf(g, 'Right').clone() }, jm: { value: (() => { let m = 1e-6; for (let i = 0; i < g.jaw.length; i += 3) m = Math.max(m, Math.hypot(g.jaw[i], g.jaw[i + 1], g.jaw[i + 2])); return m; })() } }; }
  m.userData.rim = { value: new THREE.Color(kind === 'warm' ? 0xffb070 : kind === 'cold' ? 0x30405a : 0x000000) };
  m.userData.rimAmt = { value: kind === 'warm' ? 0.55 : kind === 'cold' ? 0.35 : 0 };
  m.userData.blink = { value: 0 }; m.userData.jaw = { value: 0 };
  m.onBeforeCompile = sh => {
    sh.uniforms.rimCol = m.userData.rim; sh.uniforms.rimAmt = m.userData.rimAmt; lidVS(sh, m.userData);
    if (dead) {
      Object.assign(sh.uniforms, m.userData.face);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; attribute float hand; varying float vHand; varying float vJw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vHand = hand; vJw = length(jawD);');
      // sunken, bruised sockets; blue-grey lips; the colour drained out of everything
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying float vHand; varying float vJw; uniform float jm; uniform vec3 eL; uniform vec3 eR; uniform vec3 mo; uniform float ed; uniform float rage; uniform float flow; uniform vec2 gdir; uniform float rs; uniform float jaw; uniform vec3 wL; uniform vec3 wR;\nfloat hvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5); float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5); float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5); float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (rage > 0.0) roughnessFactor *= 0.8 + 0.4 * hvn(vRest.xy * 90.0 + vRest.zy * 40.0);\nroughnessFactor = mix(roughnessFactor, 0.32, hryWet);')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float hryWet = 0.0, hryBH = 0.0;
          // its mouth is a real opening, not a dark patch: the skin that joins its lips tears open as the jaw drops (found by how far
          // each bit of skin is stretched from its resting size), so you see into the wet mouth behind; the inner lips roll in, dark and wet
          float hryLip = 0.0;
          if (jaw > 0.4) { vec2 mq = (vRest.xy - mo.xy) / ed;
            if (length(mq * vec2(0.75, 1.0)) < 0.9 && vRest.z > mo.z - ed * 0.7) {
              float aD = length(cross(dFdx(vViewPosition), dFdy(vViewPosition))), aR = length(cross(dFdx(vRest), dFdy(vRest))) * rs * rs;
              float st = aD / max(aR, 1e-14), w = vJw / jm, mid = 1.0 - abs(w - 0.5) * 2.0;
              if (st > 2.0) { if (mid > 0.38) discard; hryLip = smoothstep(0.12, 0.38, mid); }
            } }
          { float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(0.92, 0.98, 1.02), 0.65);
            vec3 q = vRest; float s = 0.0;
            for (int i = 0; i < 2; i++) { vec3 e = i == 0 ? eL : eR; vec3 d = (q - e) / (ed * vec3(0.5, 0.38, 0.5)); d.y += 0.12; s = max(s, 1.0 - smoothstep(0.35, 1.0, length(d))); }
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.24, 0.3), s);
            vec3 dm = (q - mo - vec3(0.0, -ed * 0.04, ed * 0.12)) / (ed * vec3(0.45, 0.16, 0.4)); float lp = 1.0 - smoothstep(0.4, 1.0, length(dm));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.17, 0.22), lp * 0.8);
            { float cr = abs(sin((q.x - mo.x) / ed * 60.0 + hvn(q.xy / ed * 7.0) * 4.0)), crease = 1.0 - smoothstep(0.0, 0.3, cr);
              diffuseColor.rgb *= 1.0 - lp * crease * 0.45; // the fine vertical cracks of dry lips
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.02, 0.018), lp * smoothstep(0.55, 0.75, hvn(q.xy / ed * 13.0)) * 0.8 * rage); } // dried blood caked on them
            // the mouth is split back toward the ears: a raw dark seam from each corner
            for (int i = 0; i < 2; i++) { float sg = i == 0 ? 1.0 : -1.0; vec2 a = vec2(mo.x + sg * ed * 0.3, mo.y - ed * 0.02), b = vec2(mo.x + sg * ed * 1.05, mo.y + ed * 0.3); vec2 ab = b - a; float t = clamp(dot(q.xy - a, ab) / dot(ab, ab), 0.0, 1.0);
              float dd = length(q.xy - (a + ab * t)) / ed, w = 0.05 * (1.0 - t * 0.7); if (q.z > mo.z - ed * 0.9) { float k = 1.0 - smoothstep(w * 0.4, w, dd); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.12, 0.02, 0.025), vec3(0.03, 0.0, 0.0), rage), k);
                diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(w, w * 3.0, dd)) * 0.35; } }
            // when it has you (rage): it turns to raw, wet, real-looking injury. Mottled, bruised skin; purple veins
            // standing out under it; red-rimmed sockets weeping blood; thick blood running from its mouth, wet and glossy
            if (rage > 0.0 && q.z > mo.z - ed * 1.1) {
              vec3 base = diffuseColor.rgb;
              // livor: blotchy purple-grey bruising
              float mot = hvn(q.xy / ed * 1.7 + 3.0) * 0.6 + hvn(q.xy / ed * 4.1) * 0.4;
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.62, 0.78), smoothstep(0.45, 0.8, mot) * 0.7 * rage);
              // veins: fine branching ridges, darker near the eyes and mouth, under the skin rather than drawn on it
              float vein = 0.0;
              for (int i = 0; i < 3; i++) { vec3 c = i == 0 ? eL : i == 1 ? eR : mo; float r = length((q.xy - c.xy) / ed);
                float fall = 1.0 - smoothstep(0.2, i == 2 ? 1.5 : 1.7, r);
                vec2 p = q.xy / ed * 3.0 + float(i) * 5.3;
                float n1 = 1.0 - smoothstep(0.0, 0.11, abs(hvn(p) - 0.5)), n2 = 1.0 - smoothstep(0.0, 0.07, abs(hvn(p * 2.6 + 1.7) - 0.5));
                vein = max(vein, max(n1 * n1, n2 * n2 * 0.5) * fall * smoothstep(0.35, 0.7, hvn(p * 0.6 + 9.0))); } // soft, broken, seen through the skin: not a drawn web
              diffuseColor.rgb = mix(diffuseColor.rgb, base * vec3(0.55, 0.52, 0.66), vein * 0.5 * rage);
              { vec2 cp2 = q.xy / ed * 3.5 + 11.0; cp2 += 0.8 * vec2(hvn(cp2 * 1.3), hvn(cp2 * 1.3 + 7.0)); diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.14, abs(hvn(cp2) - 0.5))) * 0.08 * rage; }
              { float ey = (eL.y + eR.y) * 0.5; diffuseColor.rgb *= 1.0 - smoothstep(ey + ed * 0.45, ey + ed * 0.95, q.y) * 0.8 * rage; } // the forehead sinks into the shadow of its wet hair, not a hard edge
              // sockets: sunken, raw and red at the rims
              float rim = 0.0;
              for (int i = 0; i < 2; i++) { vec3 e = i == 0 ? eL : eR; float r = length((q.xy - e.xy) / (ed * vec2(0.36, 0.26))); rim = max(rim, smoothstep(0.85, 1.0, r) * (1.0 - smoothstep(1.0, 1.3, r))); }
              diffuseColor.rgb *= mix(1.0, 0.35, s * rage);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.01, 0.012), s * 0.55 * rage);
              // blood, behaving like blood: it runs downhill (the way its head is really tilted), meanders, swells and narrows,
              // splits into thinner rivulets, beads at the ends; it is a translucent film where thin (the skin shows through),
              // dries brown at the edges, and only goes dark where it pools; drops are flung round the mouth; a wiped smear on the chin
              vec2 gd = normalize(gdir), gp = vec2(-gd.y, gd.x);
              float bh = 0.0, film = 0.0;
              for (int n = 0; n < 9; n++) {
                float fn = float(n); vec3 src; float L0, w0;
                if (n < 4) { vec3 e = n < 2 ? eL : eR; float sg = n < 2 ? 1.0 : -1.0; src = e + vec3(((n == 0 || n == 2) ? -0.05 : 0.12) * sg * ed, -ed * 0.12, 0.0); L0 = (n == 0 || n == 2) ? 1.7 : 0.9; w0 = 0.065; }
                else { float x0 = (fn - 6.0) * 0.17 + sin(fn * 3.1) * 0.05; src = mo + vec3(x0 * ed, -ed * 0.14, 0.0); L0 = 0.5 + 0.8 * fract(sin(fn * 7.7) * 91.3); w0 = 0.07; }
                float ph = fn * 1.7, len = L0 * clamp(0.3 + flow * (0.8 + 0.5 * fract(sin(fn * 3.3) * 51.7)), 0.3, 1.0);
                vec2 r = (q.xy - src.xy) / ed; float al = dot(r, gd), ac = dot(r, gp);
                float t = clamp(al / max(len, 0.01), 0.0, 1.0);
                float mid = 0.045 * sin(al * 3.3 + ph) + 0.022 * sin(al * 8.7 + ph * 2.0) + 0.01 * sin(al * 19.0 + ph);
                float w = w0 * (1.0 - t * 0.45) * (0.75 + 0.35 * sin(al * 5.0 + ph * 3.0)) + 0.045 * exp(-pow((al - len + 0.03) / 0.06, 2.0));
                float on = smoothstep(-0.02, 0.06, al) * (1.0 - smoothstep(len, len + 0.03, al));
                float h = sqrt(max(0.0, 1.0 - pow((ac - mid) / w, 2.0))) * on;
                float b0 = len * (0.3 + 0.3 * fract(sin(fn * 5.1) * 17.0)), bl2 = len * 0.55;
                float bmid = mid + (al - b0) * (fract(sin(fn * 9.3) * 23.0) > 0.5 ? 0.22 : -0.22);
                float bon = smoothstep(b0, b0 + 0.05, al) * (1.0 - smoothstep(b0 + bl2, b0 + bl2 + 0.03, al));
                float bw = w0 * 0.45 + 0.03 * exp(-pow((al - b0 - bl2 + 0.02) / 0.05, 2.0));
                h = max(h, sqrt(max(0.0, 1.0 - pow((ac - bmid) / bw, 2.0))) * bon * 0.7);
                bh = max(bh, h);
              }
              vec2 fq = (q.xy - mo.xy) / ed;
              float smr = 1.0 - smoothstep(0.45, 1.25, length(fq * vec2(0.75, 1.0) + vec2(0.0, 0.35)) + (hvn(q.xy / ed * 2.5) - 0.5) * 0.5);
              film = max(film, smr * (0.45 + 0.55 * hvn(vec2(dot(fq, gp) * 14.0, dot(fq, gd) * 1.5))));
              float lip = 1.0 - smoothstep(0.35, 0.75, length((q - mo) / (ed * vec3(0.55, 0.22, 0.6)) + vec3(0.0, 0.1, 0.0)));
              bh = max(bh, lip * 0.6);
              for (int k = 0; k < 12; k++) { float fk = float(k); vec2 c0 = vec2(fract(sin(fk * 12.9) * 437.5) - 0.5, fract(sin(fk * 78.2) * 921.7) - 0.7) * vec2(2.2, 1.6);
                float rr = 0.015 + 0.035 * fract(sin(fk * 4.3) * 77.1), dd = length(fq - c0) / rr; bh = max(bh, sqrt(max(0.0, 1.0 - dd * dd)) * 0.6); }
              film = max(film, smoothstep(0.0, 0.15, bh));
              float drim = film * (1.0 - smoothstep(0.0, 0.3, bh)) * smoothstep(0.02, 0.1, bh);
              vec3 skinC = diffuseColor.rgb;
              vec3 bc = mix(skinC, skinC * vec3(0.45, 0.06, 0.05), film * 0.95);
              bc = mix(bc, vec3(0.06, 0.012, 0.008), drim * 0.6);
              bc = mix(bc, vec3(0.02, 0.0, 0.0), smoothstep(0.2, 0.85, bh));
              diffuseColor.rgb = mix(skinC, bc, rage);
              hryWet = max(hryWet, max(smoothstep(0.1, 0.45, bh), film * 0.3) * rage); hryBH = max(hryBH, bh * rage);
            }
            // the inner lip, rolling into the mouth: wet, dark, blood-red mucosa rather than skin
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.014, 0.018), vec3(0.022, 0.004, 0.006), hryLip), smoothstep(0.0, 0.4, hryLip)); hryWet = max(hryWet, smoothstep(0.1, 0.6, hryLip) * 0.5);
            if (rage > 0.0) diffuseColor.rgb *= mix(1.0, mix(0.1, 1.0, smoothstep(0.01, 0.09, min(distance(vRest, wL), distance(vRest, wR)))), rage); // its wrists sink into the shadow of its sleeves and hair, so the hands reach out of the dark
            // its throat and chest: the same dead skin as the face. Grey-green pallor pooling purple, the veins gone dark and marbled
            // under it, grime in the creases, and the blood from its chin carrying on down its throat
            if (rage > 0.0 && vHand < 0.5 && q.y < mo.y - ed * 0.85) {
              vec2 bp = vec2(q.x + q.z * 0.6, q.y) / ed; float dn = clamp((mo.y - ed * 0.85 - q.y) / (ed * 1.2), 0.0, 1.0);
              float l2 = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, l2 * vec3(0.86, 0.9, 0.8), 0.6 * rage);
              float mot = hvn(bp * 1.4 + 5.0) * 0.6 + hvn(bp * 4.2 + 2.0) * 0.4;
              diffuseColor.rgb *= mix(vec3(0.85), vec3(0.62, 0.5, 0.66), smoothstep(0.4, 0.82, mot) * rage);
              vec2 vp = bp * 2.6 + 0.9 * vec2(hvn(bp * 1.1 + 4.0), hvn(bp * 1.1 + 9.0));
              float mv = (1.0 - smoothstep(0.0, 0.045, abs(hvn(vp) - 0.5))) * 0.8 + (1.0 - smoothstep(0.0, 0.03, abs(hvn(vp * 2.7 + 3.0) - 0.5))) * 0.4;
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.36, 0.48), min(1.0, mv) * 0.7 * rage);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.085, 0.065), smoothstep(0.45, 0.85, hvn(bp * 7.0 + 1.0) * 0.6 + hvn(bp * 16.0) * 0.4) * 0.4 * rage);
              float tb = 0.0;
              for (int n = 0; n < 4; n++) { float fn = float(n); float x0 = (fn - 1.5) * 0.28 + sin(fn * 4.1) * 0.06; float yy = (mo.y - ed * 0.85 - q.y) / ed;
                float ln = (0.6 + 0.9 * fract(sin(fn * 5.7) * 41.3)) * clamp(flow * 1.3, 0.25, 1.0);
                float mid = x0 + 0.05 * sin(yy * 3.1 + fn * 2.0) + 0.02 * sin(yy * 9.0 + fn);
                float w = 0.05 * (1.0 - 0.4 * clamp(yy / ln, 0.0, 1.0)) + 0.035 * exp(-pow((yy - ln + 0.03) / 0.06, 2.0));
                tb = max(tb, sqrt(max(0.0, 1.0 - pow((q.x / ed - mid) / w, 2.0))) * (1.0 - smoothstep(ln, ln + 0.03, yy))); }
              tb = max(tb, (1.0 - smoothstep(0.0, 0.35, (mo.y - ed * 0.85 - q.y) / ed)) * smoothstep(0.35, 0.65, hvn(bp * 5.0)) * 0.7);
              { vec3 sk = diffuseColor.rgb; vec3 c2 = mix(sk, sk * vec3(0.45, 0.06, 0.05), smoothstep(0.0, 0.15, tb) * 0.95);
                c2 = mix(c2, vec3(0.06, 0.012, 0.008), smoothstep(0.02, 0.1, tb) * (1.0 - smoothstep(0.1, 0.3, tb)) * 0.5); c2 = mix(c2, vec3(0.02, 0.0, 0.0), smoothstep(0.25, 0.9, tb));
                diffuseColor.rgb = mix(sk, c2, rage); }
              hryWet = max(hryWet, smoothstep(0.1, 0.45, tb) * rage); hryBH = max(hryBH, tb * rage * 0.8);
            }
            // its hands: grimed with dirt and old dried blood, fresher blood smeared on the fingers, the fingertips gone dark and rotten
            if (rage > 0.0 && vHand > 0.5) {
              vec2 hp = vRest.xy * 55.0 + vRest.zy * 40.0;
              diffuseColor.rgb *= mix(vec3(0.82, 0.8, 0.84), vec3(0.6, 0.5, 0.62), smoothstep(0.4, 0.8, hvn(hp * 0.35) * 0.6 + hvn(hp * 0.9) * 0.4) * rage); // dead, mottled skin, purpling at the blotches
              float dirt = smoothstep(0.35, 0.8, hvn(hp) * 0.6 + hvn(hp * 2.7) * 0.4);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.09, 0.065), dirt * 0.55 * rage);
              float tip = clamp(vHand - 1.0, 0.0, 1.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.035, 0.06), tip * 0.6 * rage);
              // blood on its hands: irregular smears and blotches (sampled from two planes so it never bands), thin where smeared
              vec3 p3 = vRest * 40.0; vec2 wp = vec2(hvn(p3.xy * 0.7 + 3.0), hvn(p3.zy * 0.7 + 8.0)) * 1.6;
              float hn = 0.5 * (hvn(p3.xy * 0.5 + wp) + hvn(p3.zy * 0.5 + wp.yx + 5.0)) * 0.7 + 0.3 * 0.5 * (hvn(p3.xy * 1.7) + hvn(p3.zy * 1.7));
              float hb = smoothstep(0.42, 0.68, hn + tip * 0.18);
              { vec3 sk = diffuseColor.rgb; vec3 c2 = mix(sk, sk * vec3(0.5, 0.07, 0.06), smoothstep(0.0, 0.5, hb) * 0.9);
                float edge = smoothstep(0.05, 0.25, hb) * (1.0 - smoothstep(0.35, 0.6, hb)); c2 = mix(c2, vec3(0.06, 0.012, 0.008), edge * 0.35);
                c2 = mix(c2, vec3(0.02, 0.0, 0.0), smoothstep(0.75, 1.0, hb) * smoothstep(0.5, 0.8, hn + tip * 0.3)); diffuseColor.rgb = mix(sk, c2, rage); }
              hryWet = max(hryWet, smoothstep(0.45, 0.9, hb) * rage * 0.5); hryBH = max(hryBH, smoothstep(0.2, 1.0, hb) * 0.5 * rage);
            } }`);
    }
    if (dead) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (rage > 0.0) { vec3 q = vRest; vec2 fq = (q.xy - mo.xy) / ed;
        float fm = q.z > mo.z - ed * 1.1 ? 1.0 - smoothstep(1.5, 2.3, length(fq - vec2(0.0, 0.8))) : 0.0;
        if (fm > 0.0) {
          float hh = hvn(q.xy / ed * 12.0) * 0.45; // fine enough to read as skin, coarse enough not to break into pixel blocks
          vec2 cp2 = q.xy / ed * 3.5 + 11.0; cp2 += 0.8 * vec2(hvn(cp2 * 1.3), hvn(cp2 * 1.3 + 7.0));
          hh -= (1.0 - smoothstep(0.0, 0.11, abs(hvn(cp2) - 0.5))) * 0.35;
          hh *= fm * rage * ed * 0.02;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2));
        } }
      if (rage > 0.0 && vHand > 0.5) { vec2 hp = vRest.xy * 55.0 + vRest.zy * 40.0;
        float hh = hvn(hp * 2.2) * 0.45 - (1.0 - smoothstep(0.0, 0.1, abs(hvn(hp * 0.9 + 3.0) - 0.5))) * 0.5;
        hh *= rage * ed * 0.018;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }
      if (hryLip > 0.0) { float hh = -pow(hryLip, 1.6) * ed * 0.07;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }
      if (hryBH > 0.0) { float hh = hryBH * hryBH * ed * 0.014; // blood is a thin film: barely raised, so it never looks like worms // eased in at the edges, so the raised blood doesn't step
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float oil; varying float vOil;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOil = oil;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOil;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 - vOil * 0.42;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimCol; uniform float rimAmt;')
      .replace('#include <opaque_fragment>', `
        float nv = saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += totalDiffuse * SSS * (1.0 - nv * 0.6) + diffuseColor.rgb * vec3(0.012, 0.004, 0.002);
        outgoingLight += rimCol * pow(1.0 - nv, 2.5) * rimAmt * smoothstep(0.18, 0.5, vColor.r); // no glow inside creases and the mouth
        HRY_KNEE
        #include <opaque_fragment>`.replace('HRY_KNEE', KNEE).replace('SSS', dead ? 'vec3(0.05, 0.06, 0.08)' : 'vec3(0.35, 0.06, 0.02)')); // dead skin lets no warm light through
  };
  if (dead) m.customProgramCacheKey = () => 'hry-dead';
  else m.customProgramCacheKey = () => 'hry-skin';
}

// what the eyes reflect: a dim room with a pale window and a warm lamp, so they look wet
let ENV = null;
function eyeEnv() {
  if (ENV) return ENV;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#2a2622'); gr.addColorStop(0.5, '#15120f'); gr.addColorStop(1, '#070605'); x.fillStyle = gr; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#9aa6b8'; x.fillRect(118, 34, 22, 30); x.fillStyle = '#20242a'; x.fillRect(128, 34, 2, 30); x.fillRect(118, 48, 22, 2);
  const l = x.createRadialGradient(60, 30, 0, 60, 30, 14); l.addColorStop(0, '#fff4dc'); l.addColorStop(1, 'rgba(255,220,170,0)'); x.fillStyle = l; x.fillRect(40, 10, 40, 40);
  ENV = new THREE.CanvasTexture(c); ENV.mapping = THREE.EquirectangularReflectionMapping; ENV.colorSpace = THREE.SRGBColorSpace;
  return ENV;
}

// a dead eye: yellowed, clouded, bloodshot, the iris gone milky round a pinprick pupil
function deadEyeTex() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), cx = 256, cy = 128;
  const sg = x.createRadialGradient(cx, cy, 20, cx, cy, 220); sg.addColorStop(0, '#6f6656'); sg.addColorStop(0.4, '#655848'); sg.addColorStop(0.75, '#6a4a42'); sg.addColorStop(1, '#3a1c1a');
  x.fillStyle = sg; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) { const a0 = Math.random() * 6.283; let px = cx + Math.cos(a0) * (150 + Math.random() * 90), py = cy + Math.sin(a0) * (70 + Math.random() * 50), a = a0 + Math.PI;
    x.strokeStyle = `rgba(${120 + Math.random() * 60},${10 + Math.random() * 20},${15 + Math.random() * 15},${0.25 + Math.random() * 0.45})`; x.lineWidth = 0.5 + Math.random() * 1.6; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 9; k++) { a += (Math.random() - 0.5) * 1.1; px += Math.cos(a) * 9; py += Math.sin(a) * 5; x.lineTo(px, py); } x.stroke(); }
  const ig = x.createRadialGradient(cx, cy, 3, cx, cy, 80); ig.addColorStop(0, '#000'); ig.addColorStop(0.2, '#000'); ig.addColorStop(0.27, '#2e3436'); ig.addColorStop(0.6, '#454b4b'); ig.addColorStop(0.9, '#2a2e2e'); ig.addColorStop(1, 'rgba(150,140,130,0)');
  x.fillStyle = ig; x.beginPath(); x.arc(cx, cy, 80, 0, 6.283); x.fill();
  const haze = x.createRadialGradient(cx - 8, cy - 6, 0, cx, cy, 82); haze.addColorStop(0, 'rgba(190,196,192,0.22)'); haze.addColorStop(1, 'rgba(235,238,232,0)'); x.fillStyle = haze; x.beginPath(); x.arc(cx, cy, 82, 0, 6.283); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function eyeTex(kind, irisRGB) {
  // equirectangular, 512x256, so the iris stays round on the sphere; u = 0.5 faces forward
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const cx = 256, cy = 128;
  if (kind === 'other') {
    // all black and wet, with a small pale ring round a pinprick pupil
    x.fillStyle = '#070606'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) { let px = cx + (Math.random() - 0.5) * 300, py = cy + (Math.random() - 0.5) * 160, a = Math.random() * 6.28; x.strokeStyle = `rgba(90,10,12,${0.3 + Math.random() * 0.4})`; x.lineWidth = 0.6 + Math.random(); x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5); px += Math.cos(a) * 8; py += Math.sin(a) * 5; x.lineTo(px, py); } x.stroke(); }
    const ig = x.createRadialGradient(cx, cy, 5, cx, cy, 17); ig.addColorStop(0, '#000'); ig.addColorStop(0.35, '#000'); ig.addColorStop(0.5, '#c8cfb8'); ig.addColorStop(0.8, '#8d9582'); ig.addColorStop(1, 'rgba(20,20,18,0)');
    x.fillStyle = ig; x.beginPath(); x.arc(cx, cy, 17, 0, 6.283); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  // sclera: warm white in the middle, pinker and greyer toward the corners and the back
  const sg = x.createRadialGradient(cx, cy, 30, cx, cy, 200); sg.addColorStop(0, '#f2ece4'); sg.addColorStop(0.45, '#e9dfd6'); sg.addColorStop(0.75, '#dcc4bc'); sg.addColorStop(1, '#a8807a');
  x.fillStyle = sg; x.fillRect(0, 0, W, H);
  // pink fleshy corners (where the lids meet at the nose and the temple)
  for (const sx of [-1, 1]) { const g2 = x.createRadialGradient(cx + sx * 96, cy + 4, 2, cx + sx * 96, cy + 4, 34); g2.addColorStop(0, 'rgba(205,120,115,0.85)'); g2.addColorStop(1, 'rgba(205,120,115,0)'); x.fillStyle = g2; x.fillRect(cx + sx * 96 - 40, cy - 40, 80, 80); }
  // fine branching vessels creeping in from the corners
  for (let i = 0; i < 34; i++) {
    const sx = Math.random() < 0.5 ? -1 : 1; let px = cx + sx * (110 + Math.random() * 30), py = cy + (Math.random() - 0.5) * 70, a = sx < 0 ? 0 : Math.PI;
    x.strokeStyle = `rgba(${150 + Math.random() * 40},${40 + Math.random() * 20},40,${0.12 + Math.random() * 0.2})`; x.lineWidth = 0.4 + Math.random() * 0.8; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5) * 0.9; px += Math.cos(a) * 9; py += Math.sin(a) * 5; x.lineTo(px, py); } x.stroke();
  }
  // iris: radial fibres in two tones, crypts, a darker ring at its rim, a lighter ring round the pupil
  const ir = 41, [r, g, b] = irisRGB;
  const ig = x.createRadialGradient(cx, cy, 8, cx, cy, ir);
  ig.addColorStop(0, `rgb(${r * 1.25 + 30},${g * 1.15 + 18},${b * 0.8})`); ig.addColorStop(0.35, `rgb(${r * 1.1},${g * 1.1},${b * 1.05})`); ig.addColorStop(0.8, `rgb(${r * 0.85},${g * 0.85},${b * 0.9})`); ig.addColorStop(0.93, `rgb(${r * 0.45},${g * 0.45},${b * 0.5})`); ig.addColorStop(1, 'rgba(30,24,22,0.9)');
  x.fillStyle = ig; x.beginPath(); x.arc(cx, cy, ir, 0, 6.283); x.fill();
  for (let i = 0; i < 420; i++) { const a = Math.random() * 6.283, r0 = 11 + Math.random() * 8, r1 = 20 + Math.random() * 19, lt = Math.random() < 0.5;
    x.strokeStyle = lt ? `rgba(255,${235 + Math.random() * 20},${190 + Math.random() * 40},${0.06 + Math.random() * 0.12})` : `rgba(10,6,4,${0.06 + Math.random() * 0.14})`; x.lineWidth = 0.5 + Math.random() * 0.9;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); const am = a + (Math.random() - 0.5) * 0.12; x.quadraticCurveTo(cx + Math.cos(am) * (r0 + r1) / 2, cy + Math.sin(am) * (r0 + r1) / 2, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); x.stroke(); }
  for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, rr = 22 + Math.random() * 12; x.fillStyle = 'rgba(15,10,6,0.25)'; x.beginPath(); x.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 2.5, 1.2, a, 0, 6.283); x.fill(); }
  const pr = kind === 'cold' ? 21 : 11.5, pg = x.createRadialGradient(cx, cy, pr - 1.5, cx, cy, pr + 1.5); pg.addColorStop(0, '#040303'); pg.addColorStop(1, 'rgba(4,3,3,0)');
  x.fillStyle = pg; x.beginPath(); x.arc(cx, cy, pr + 1.5, 0, 6.283); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// clothing (photo relief borrowed from the cotton/linen scans)
const CLOTH = {};
// what lights up when a torch finds the hunter's eyes: a reflective layer behind the pupil, as in a cat's
let SHINE = null;
function shineTex() {
  if (SHINE) return SHINE;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 128);
  const g = x.createRadialGradient(128, 64, 0, 128, 64, 18); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#cfe8a0'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(100, 40, 56, 48);
  SHINE = new THREE.CanvasTexture(c); SHINE.colorSpace = THREE.SRGBColorSpace; return SHINE;
}
function cloth(name, rgb, seed, scan) {
  if (CLOTH[name]) return CLOTH[name];
  const m = fabric(seed, rgb); m.side = THREE.DoubleSide; m.vertexColors = true;
  if (PATTERN[name]) { m.map = patternTex(name); m.color.set(0xffffff); m.userData.tile = PATTERN[name].tile; }
  photo(m, scan, { uv: 0.6, color: false, normal: 1.4 });
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', KNEE + '\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'hry-cloth';
  return (CLOTH[name] = m);
}
// Where a wrist actually is on this body's skin: the end of the forearm's skin nearest the palm (the hand bone's joint sits off it)
function wristOf(g, side) {
  const key = '_wrist' + side; if (g[key]) return g[key];
  const hb = DATA.bi[side + 'Hand'], fb = DATA.bi[side + 'ForeArm'], hc = new THREE.Vector3(), fc = new THREE.Vector3(); let hn = 0, fn = 0; const v = new THREE.Vector3();
  for (let i = 0; i < g.pos.length / 3; i++) { if (g.dom[i] === hb) { hc.add(v.fromArray(g.pos, i * 3)); hn++; } else if (g.dom[i] === fb) { fc.add(v.fromArray(g.pos, i * 3)); fn++; } }
  if (!hn || !fn) return (g[key] = g.J[hb].clone());
  hc.multiplyScalar(1 / hn); fc.multiplyScalar(1 / fn); const ax = hc.clone().sub(fc).normalize(), pr = [];
  for (let i = 0; i < g.pos.length / 3; i++) if (g.dom[i] === fb) pr.push([v.fromArray(g.pos, i * 3).sub(fc).dot(ax), i]);
  pr.sort((a, b) => b[0] - a[0]); const w = new THREE.Vector3(), k = Math.max(1, (pr.length * 0.1) | 0);
  for (let j = 0; j < k; j++) w.add(v.fromArray(g.pos, pr[j][1] * 3)); return (g[key] = w.multiplyScalar(1 / k));
}
// The hunter's nightgown: once white, now grey, soaked, stained with mud and black water
// from the hem up, and torn into rags at the bottom.
let SHROUD = null;
function shroud() {
  if (SHROUD) return SHROUD;
  const m = fabric(433, [150, 144, 124]); m.side = THREE.DoubleSide; m.vertexColors = true;
  photo(m, 'rough_linen', { uv: 0.6, color: false, normal: 1.6 });
  m.roughness = 0.55;
  m.userData.hem = { value: 0 }; m.userData.top = { value: 1.2 }; m.userData.gore = { value: 0 }; m.userData.wL = { value: new THREE.Vector3(9, 9, 9) }; m.userData.wR = { value: new THREE.Vector3(9, 9, 9) };
  m.onBeforeCompile = sh => {
    sh.uniforms.hem = m.userData.hem; sh.uniforms.top = m.userData.top; sh.uniforms.gore = m.userData.gore; sh.uniforms.wL = m.userData.wL; sh.uniforms.wR = m.userData.wR;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; attribute float hand; varying float vHand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vHand = hand;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; uniform float hem; uniform float top; uniform float gore; uniform vec3 wL; uniform vec3 wR;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p) { return vn(p) * 0.55 + vn(p * 2.3) * 0.3 + vn(p * 5.1) * 0.15; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float ang = atan(vRest.x, vRest.z);
        float tear = hem + (pow(fb(vec2(ang * 3.0, 1.7)), 2.0) * 0.16 + vn(vec2(ang * 22.0, 4.0)) * 0.025) * top / 1.2;
        if (vRest.y < tear) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hy = (vRest.y - hem) / max(0.01, top - hem);
        float wetUp = 1.0 - smoothstep(0.0, 0.42 + (fb(vec2(ang * 2.0, 9.0)) - 0.5) * 0.25, hy);    // the tide line of the water it came out of
        float mud = smoothstep(0.4, 0.72, fb(vRest.xy * 9.0 + vRest.zy * 7.0)) * (0.6 + wetUp);
        float blot = smoothstep(0.62, 0.8, fb(vRest.xz * 14.0 + vRest.y * 5.0));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.34), wetUp);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.12, 0.08), clamp(mud * 0.7, 0.0, 0.8));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.06, 0.05), blot * 0.55);
        float wetK = clamp(wetUp + mud * 0.3, 0.0, 1.0);
        if (gore > 0.0 && vRest.z > -0.02) {
          float ny = top * 0.8, r0 = top * (0.06 + 0.05 * fb(vec2(ang * 3.0, 2.0)));
          float st = 1.0 - smoothstep(r0 * 0.7, r0 * 1.3, length(vec2(vRest.x * 1.2, (vRest.y - ny) * 0.9)));
          float lane = fb(vec2(vRest.x * 26.0, 3.0)), run = smoothstep(0.55, 0.7, lane) * smoothstep(top * (0.45 + 0.2 * fb(vec2(vRest.x * 9.0, 7.0))), ny, vRest.y) * step(vRest.y, ny);
          float bloodK = clamp(max(st, run) * (0.75 + 0.25 * fb(vRest.xy * 30.0)), 0.0, 1.0) * gore;
          diffuseColor.rgb *= 1.0 - gore * 0.4;
          // filthy: grime ground into it, mildew, and the neckline soaked through, dark with blood and the water off its hair
          float soil = fb(vRest.xy * 11.0 + vRest.zy * 8.0), col = smoothstep(top * 0.84, top * 0.95, vRest.y + (fb(vec2(vRest.x * 18.0, 5.0)) - 0.5) * top * 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.1, 0.07), clamp(smoothstep(0.42, 0.75, soil) * 0.6 + col * 0.5, 0.0, 0.85) * gore);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.66, 0.52), smoothstep(0.6, 0.8, fb(vRest.xy * 6.0 + 4.0)) * 0.6 * gore);
          float cb = col * smoothstep(0.3, 0.6, fb(vec2(vRest.x * 12.0, vRest.y * 4.0)));
          float drip = smoothstep(0.6, 0.72, fb(vec2(vRest.x * 40.0, 1.0))) * smoothstep(top * (0.62 + 0.15 * fb(vec2(vRest.x * 13.0, 3.0))), top * 0.86, vRest.y);
          bloodK = max(bloodK, clamp(max(cb, drip) * (0.7 + 0.3 * fb(vRest.xy * 34.0)), 0.0, 1.0) * gore);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.06, 0.003, 0.002), vec3(0.018, 0.0, 0.0), fb(vRest.xy * 20.0)), bloodK);
          wetK = max(wetK, bloodK);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, wetK);')
      .replace('#include <opaque_fragment>', 'outgoingLight *= mix(1.0, mix(0.08, 1.0, smoothstep(0.02, 0.2, min(distance(vRest, wL), distance(vRest, wR)))), gore); outgoingLight *= mix(1.0, 0.1, gore * smoothstep(top * 0.55, top * 0.75, vRest.y) * (1.0 - smoothstep(top * 0.09, top * 0.14, abs(vRest.x)))); outgoingLight = outgoingLight / (1.0 + dot(outgoingLight, vec3(0.333)) * 2.0 * gore);\n' + KNEE + '\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'hry-shroud';
  return (SHROUD = m);
}

// Printed and woven patterns, drawn at a real size (TILE metres per texture repeat):
// a tartan flannel shirt, a small floral print dress, gingham pyjamas, a dotted babygrow.
const PATTERN = {
  shirt: { tile: 0.09, draw: (x, S) => { // tartan: wide dark bands, a green band, a fine pale line
    x.fillStyle = '#86705a'; x.fillRect(0, 0, S, S);
    const band = (pos, w, col, a) => { x.globalAlpha = a; x.fillStyle = col; x.fillRect(pos, 0, w, S); x.fillRect(0, pos, S, w); x.globalAlpha = 1; };
    band(0, S * 0.32, '#2a2520', 0.42); band(S * 0.5, S * 0.16, '#3f5238', 0.5); band(S * 0.74, S * 0.03, '#c9b48a', 0.6); band(S * 0.4, S * 0.02, '#8a2a22', 0.5);
  } },
  dress: { tile: 0.07, draw: (x, S) => { // tiny cream flowers on dusty blue
    x.fillStyle = '#5d6c8a'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 14; i++) { const cx = Math.random() * S, cy = Math.random() * S, r = S * (0.02 + Math.random() * 0.012);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { x.fillStyle = '#e4d8bc'; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; x.beginPath(); x.arc(cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r, r * 0.75, 0, 6.283); x.fill(); } x.fillStyle = '#c99a3a'; x.beginPath(); x.arc(cx + ox, cy + oy, r * 0.55, 0, 6.283); x.fill();
        x.fillStyle = '#4d6a48'; x.beginPath(); x.ellipse(cx + ox + r * 2.2, cy + oy + r * 1.2, r * 1.1, r * 0.45, 0.6, 0, 6.283); x.fill(); } }
  } },
  pjBlue: { tile: 0.035, draw: (x, S) => { x.fillStyle = '#e8ecef'; x.fillRect(0, 0, S, S); x.globalAlpha = 0.55; x.fillStyle = '#6f8fb0'; x.fillRect(0, 0, S / 2, S); x.fillRect(0, 0, S, S / 2); x.globalAlpha = 1; } },
  pjRed: { tile: 0.035, draw: (x, S) => { x.fillStyle = '#ece6e0'; x.fillRect(0, 0, S, S); x.globalAlpha = 0.55; x.fillStyle = '#a8453c'; x.fillRect(0, 0, S / 2, S); x.fillRect(0, 0, S, S / 2); x.globalAlpha = 1; } },
  babygrow: { tile: 0.04, draw: (x, S) => { x.fillStyle = '#ece6d6'; x.fillRect(0, 0, S, S); x.fillStyle = '#e2c770'; for (const [u, v] of [[0.25, 0.25], [0.75, 0.75]]) { x.beginPath(); x.arc(u * S, v * S, S * 0.07, 0, 6.283); x.fill(); } } },
};
function patternTex(name) {
  const P = PATTERN[name], S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  P.draw(x, S);
  // the weave, and washing-worn unevenness
  const id = x.getImageData(0, 0, S, S), d = id.data;
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) { const i = (y * S + xx) * 4, k = ((xx ^ y) & 1 ? 0.95 : 1.03) * (0.94 + Math.random() * 0.08); d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
  x.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// metres of body per unit of UV on the clothing helper, so patterns come out at true size
function uvMetres(g) {
  if (g.uvM) return g.uvM;
  const idx = DATA.parts.tights; let m3 = 0, mu = 0;
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) { const a = idx[t + k], b = idx[t + (k + 1) % 3]; m3 += Math.hypot(g.pos[a * 3] - g.pos[b * 3], g.pos[a * 3 + 1] - g.pos[b * 3 + 1], g.pos[a * 3 + 2] - g.pos[b * 3 + 2]); mu += Math.hypot(g.uv[a * 2] - g.uv[b * 2], g.uv[a * 2 + 1] - g.uv[b * 2 + 1]); }
  return (g.uvM = m3 / Math.max(1e-9, mu));
}

// register the garments now, so their photo scans are fetched with the house's
export function preparePeople() {
  cloth('nightgown', [196, 188, 170], 401, 'rough_linen');
  cloth('dress', [118, 128, 150], 402, 'rough_linen');
  cloth('shirt', [150, 140, 120], 403, 'waffle_pique_cotton');
  cloth('trousers', [70, 66, 62], 404, 'rough_linen');
  cloth('pjBlue', [140, 162, 186], 405, 'waffle_pique_cotton');
  cloth('pjRed', [176, 120, 112], 406, 'waffle_pique_cotton');
  cloth('babygrow', [226, 220, 206], 407, 'waffle_pique_cotton');
}

// Eyelashes: separate curved hairs rather than a solid band (the lash mesh is a strip)
let LASH = null;
function lashTex() {
  if (LASH) return LASH;
  const W = 256, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 110; i++) {
    const px = Math.random() * W, l = H * (0.55 + Math.random() * 0.45), bend = (Math.random() - 0.5) * 10;
    const gr = x.createLinearGradient(0, H, 0, H - l); gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, '#ddd'); gr.addColorStop(1, '#000');
    x.strokeStyle = gr; x.lineWidth = 1 + Math.random() * 1.2; x.beginPath(); x.moveTo(px, H); x.quadraticCurveTo(px + bend, H - l * 0.5, px + bend * 2, H - l); x.stroke();
  }
  x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(0, H - 4, W, 4); // the lash line itself
  LASH = new THREE.CanvasTexture(c); return LASH;
}

// Hair cards: a strip texture of individual strands, alpha-tested so the ends break up.
const hairCard = (() => {
  const W = 128, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) {
    const px = Math.random() * W, end = H * (0.55 + Math.random() * 0.45), l = 140 + Math.random() * 115, a = 0.55 + Math.random() * 0.45;
    const gr = x.createLinearGradient(0, 0, 0, end); gr.addColorStop(0, `rgba(${l},${l},${l},${a})`); gr.addColorStop(0.8, `rgba(${l},${l},${l},${a})`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
    x.strokeStyle = gr; x.lineWidth = 0.8 + Math.random() * 1.6; x.beginPath(); x.moveTo(px, 0);
    x.bezierCurveTo(px + (Math.random() - 0.5) * 10, end * 0.4, px + (Math.random() - 0.5) * 14, end * 0.7, px + (Math.random() - 0.5) * 16, end); x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
// the scalp's base: the same strands, opaque, tiled over the hair cap
const hairCap = (() => {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = 'rgb(120,120,120)'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { const l = 70 + Math.random() * 150, px = Math.random() * S; x.strokeStyle = `rgba(${l},${l},${l},0.5)`; x.lineWidth = 0.6 + Math.random(); x.beginPath(); x.moveTo(px, -10); x.quadraticCurveTo(px + (Math.random() - 0.5) * 20, S / 2, px + (Math.random() - 0.5) * 20, S + 10); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 1); return t;
})();
const HAIR = {};
function hairMat(rgb, card, wet = false) {
  const k = rgb.join() + card + wet;
  if (HAIR[k]) return HAIR[k];
  const col = new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255).convertSRGBToLinear().multiplyScalar(1.6);
  const m = new THREE.MeshPhysicalMaterial({
    color: col, map: card ? hairCard : hairCap, alphaTest: card ? 0.45 : 0, vertexColors: true, roughness: card ? 0.4 : 0.62,
    sheen: 0.8, sheenColor: col.clone().multiplyScalar(1.6), sheenRoughness: 0.35, specularIntensity: 0.4, side: THREE.DoubleSide,
  });
  if (wet) { m.roughness = card ? 0.5 : 0.75; m.specularIntensity = card ? 0.3 : 0.25; m.sheen = 0.1; m.sheenRoughness = 0.3; m.color.multiplyScalar(0.7); } // soaked: darker, a dull wet gloss
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', KNEE + '\n#include <opaque_fragment>'); };
  return (HAIR[k] = m);
}

// Hair grown from the scalp as clumps of strand cards, in head-bone space. Roots are
// real scalp points; strands follow the actual shape of the skull (not a sphere),
// long hair parts in the middle, frames the face, and falls down the back.
function hairStrands(g, style, headJ) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]);
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const ctr = new THREE.Vector3(em.x, em.y + ed * 0.35, em.z - ed * 1.05); // centre of the cranium
  // skull radius by direction from the centre (a coarse spherical grid of the head's skin)
  const GA = 48, GE = 24, grid = new Float32Array(GA * GE), cell = d => { const a = Math.atan2(d.x, d.z), e = Math.asin(Math.max(-1, Math.min(1, d.y))); return Math.min(GE - 1, ((e / Math.PI + 0.5) * GE) | 0) * GA + Math.min(GA - 1, (((a / Math.PI) * 0.5 + 0.5) * GA) | 0); };
  const scalp = [], v = new THREE.Vector3(), hb = DATA.bi.Head;
  for (const i of new Set(DATA.parts.body)) {
    if (g.dom[i] !== hb && g.dom[i] !== DATA.bi.Neck) continue;
    v.fromArray(g.pos, i * 3).sub(ctr); const r = v.length(); const c = cell(v.normalize()); if (r > grid[c]) grid[c] = r;
    if (hairline(g, style, i) > 0) scalp.push(i);
  }
  let R = 0; for (const r of grid) R = Math.max(R, r); R *= 0.85;
  for (let k = 0; k < 2; k++) for (let e = 0; e < GE; e++) for (let a = 0; a < GA; a++) { const c = e * GA + a; if (!grid[c]) { const n = [grid[e * GA + (a + 1) % GA], grid[e * GA + (a + GA - 1) % GA], e > 0 ? grid[c - GA] : 0, e < GE - 1 ? grid[c + GA] : 0].filter(x => x); grid[c] = n.length ? Math.max(...n) : 0; } }
  const surfR = d => grid[cell(d)] || R;
  // the back of the shoulders and neck, so hair can rest on them
  let backZ = 1e9; const nk = g.J[DATA.bi.Neck], shY = g.J[DATA.bi.LeftArm].y + R * 0.25;
  for (const i of DATA.parts.body) { const y = g.pos[i * 3 + 1]; if (y < shY - R * 0.6 && y > shY - R * 3.5 && Math.abs(g.pos[i * 3] - nk.x) < R * 1.3) backZ = Math.min(backZ, g.pos[i * 3 + 2]); }
  const P = [], U = [], C = [], I = [];
  const N = style === 'long' ? 560 : style === 'wet' ? 340 : style === 'bob' ? 420 : style === 'baby' ? 160 : 0; // short hair is the close-cropped scalp layer alone
  const shortS = style === 'short' || style === 'baby';
  for (let n = 0; n < N && scalp.length; n++) {
    const ri = scalp[(Math.random() * scalp.length) | 0];
    const root = new THREE.Vector3().fromArray(g.pos, ri * 3);
    const rd = root.clone().sub(ctr).normalize();
    const a = Math.atan2(rd.x, rd.z), side0 = Math.sign(root.x - em.x) || (Math.random() < 0.5 ? -1 : 1);
    const frontR = rd.z > 0.15; // roots over the forehead
    const framing = !shortS && frontR; // (the hunter's wet hair too: parted, so you see its face) // parted hair that frames the face
    const L = style === 'long' ? R * (framing ? 2.2 + Math.random() * 1.2 : 2.6 + Math.random() * 1.4) : style === 'wet' ? R * (frontR ? 2.4 + Math.random() : 3 + Math.random() * 1.4)
      : style === 'bob' ? R * (1.25 + Math.random() * 0.35) : style === 'short' ? R * (0.45 + Math.random() * 0.25) : R * 0.25;
    const seg = shortS ? 4 : 11, w = R * (style === 'baby' ? 0.1 : style === 'short' ? 0.2 : 0.28) * (0.7 + Math.random() * 0.6);
    const fall = shortS ? new THREE.Vector3(Math.sin(a) * 0.4, -0.45, -0.8).normalize()
      : framing ? new THREE.Vector3(side0 * 0.22, -1, 0.04).normalize() : new THREE.Vector3(Math.sin(a) * 0.15, -1, -0.3).normalize();
    let d = framing ? new THREE.Vector3(side0, 0.05, 0.12).normalize() : shortS ? fall.clone() : rd.clone();
    const gap = shortS ? 0.0025 : 0.004 + Math.random() * 0.006; // layers sit at different depths
    const pts = []; let p = root.clone();
    for (let k = 0; k <= seg; k++) {
      // keep outside the skull (and, for short hair, close to it)
      const q = p.clone().sub(ctr), dist = q.length(); q.multiplyScalar(1 / dist);
      if (p.y > em.y - ed * 2.2) {
        const sr = surfR(q), lo = sr + gap * (k ? 1 : 0.4) + k * 0.0004;
        if (dist < lo) p.copy(ctr).addScaledVector(q, lo);
        else if (shortS && dist > lo + 0.004) p.copy(ctr).addScaledVector(q, lo + 0.004);
      }
      // keep the face clear: framing locks stay outside the eyes
      if (p.y < em.y + ed * 0.75 && p.z > em.z - ed * 1.0) { const dx = p.x - em.x, lim = ed * 1.2; if (Math.abs(dx) < lim) p.x = em.x + Math.sign(dx || side0) * lim; }
      // below the shoulders, hair rests on the back (framing locks fall in front of them)
      if (p.y < shY && !frontR) { const lim = backZ - R * 0.06; if (p.z > lim) p.z += (lim - p.z) * (p.y < shY - R * 0.4 ? 1 : 0.6); }
      if (!shortS && p.y < ctr.y && p.y > shY - R * 0.3) { const dx = p.x - ctr.x, lim = R * 1.12; if (Math.abs(dx) > lim) p.x = ctr.x + Math.sign(dx) * lim; }
      pts.push(p.clone());
      // parted hair sweeps sideways off the forehead before it falls
      const fk = framing && Math.abs(p.x - em.x) < ed * 1.2 && p.y > em.y ? new THREE.Vector3(side0, -0.25, -0.05).normalize() : fall;
      d.lerp(fk, shortS ? 0.45 : framing ? 0.5 : 0.38).normalize();
      // while on the head, strands lie along it instead of sticking out
      const q2 = p.clone().sub(ctr), l2 = q2.length(); q2.multiplyScalar(1 / l2);
      if (l2 < surfR(q2) + 0.02 && p.y > em.y - ed * 1.5) d.addScaledVector(q2, -d.dot(q2) * (style === 'wet' && frontR ? 0.6 : 1)).normalize();
      p = p.clone().addScaledVector(d, L / seg);
      p.x += (Math.random() - 0.5) * R * 0.02;
    }
    // card lies flat on the head: its width runs across the strand, tangent to the skull
    const base = P.length / 3, shade = 0.75 + Math.random() * 0.4;
    pts.forEach((q, k) => {
      const dir = (k < seg ? pts[k + 1].clone().sub(q) : q.clone().sub(pts[k - 1])).normalize(), out = q.clone().sub(ctr).normalize();
      const sd = new THREE.Vector3().crossVectors(dir, out); if (sd.lengthSq() < 1e-6) sd.set(Math.cos(a), 0, -Math.sin(a)); sd.normalize().multiplyScalar(w * (1 - (k / seg) * 0.45));
      P.push(q.x - sd.x - headJ.x, q.y - sd.y - headJ.y, q.z - sd.z - headJ.z, q.x + sd.x - headJ.x, q.y + sd.y - headJ.y, q.z + sd.z - headJ.z);
      U.push(0, 1 - k / seg, 1, 1 - k / seg); // canvas is flipped: v = 1 is the root
      const sh2 = shade * (0.55 + 0.45 * Math.min(1, k / 2)); C.push(sh2, sh2, sh2, sh2, sh2, sh2); // darker at the roots
      if (k) { const b = base + (k - 1) * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    });
  }
  if (!I.length) return null;
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); gg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  gg.setIndex(I); gg.computeVertexNormals();
  const Nn = gg.attributes.normal.array; for (let i = 0; i < Nn.length; i += 3) if (!(Math.abs(Nn[i]) + Math.abs(Nn[i + 1]) + Math.abs(Nn[i + 2]) > 1e-4)) Nn[i + 1] = 1;
  return gg;
}

// How far a vertex sits above the hairline (in metres; negative = below it, on the face).
// The line arcs over the forehead, rises at the temples, drops to sideburns, and falls to the nape.
function hairline(g, style, i) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const cz = em.z - ed * 1.05;
  const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], x = Math.abs(g.pos[i * 3] - em.x) / ed;
  if (g.dom[i] !== DATA.bi.Head && !(y > em.y - ed * 1.6 && z < cz)) return -1;
  const front = style === 'short' ? 1.0 : 0.92, back = style === 'short' ? -0.9 : -1.4;
  const t = Math.min(1, Math.max(0, (em.z - ed * 0.25 - z) / (ed * 1.4)));
  let hl = front + (back - front) * t * t + 0.1 * x * x * (1 - t); // a gentle arc over the brow
  if (x > 0.85 && t > 0.15 && t < 0.4) hl += 0.12 * (style === 'short' ? 1.6 : 1); // the temples
  if (x > 1.0 && t > 0.35 && t < 0.85) hl += 0.35; // around the ears
  return y - (em.y + ed * hl);
}

// Scalp: the head's own skin behind a hairline, lifted a few millimetres and
// given UVs that run down the head so the strand texture flows the right way.
function scalpGeo(g, style) {
  const key = g.name + '/scalp/' + style; if (geoCache[key]) return geoCache[key];
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const cz = em.z - ed * 1.05;
  const onScalp = i => hairline(g, style, i) > 0;
  const body = DATA.parts.body, map = new Map(), P = [], U = [], C = [], N = [], SI = [], SW = [], I = [];
  for (let t = 0; t < body.length; t += 3) {
    const tri = [body[t], body[t + 1], body[t + 2]]; if (!tri.every(onScalp)) continue;
    for (const i of tri) {
      const o = DATA.orig[i]; let j = map.get(o);
      if (j === undefined) {
        j = P.length / 3; map.set(o, j);
        const px = g.pos[i * 3], py = g.pos[i * 3 + 1], pz = g.pos[i * 3 + 2], nx = g.nrm[i * 3], ny = g.nrm[i * 3 + 1], nz = g.nrm[i * 3 + 2], lift = style === 'short' ? 0.0045 : 0.0035;
        P.push(px + nx * lift, py + ny * lift, pz + nz * lift); N.push(nx, ny, nz);
        U.push(Math.atan2(px - em.x, pz - cz) / (Math.PI * 2) + 0.5, (py - em.y) / (ed * 2.5));
        const a = 0.35 + 0.65 * g.ao[i]; C.push(a, a, a);
        for (let k = 0; k < 4; k++) { SI.push(g.si[i * 4 + k]); SW.push(g.sw[i * 4 + k]); }
      }
      I.push(j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  geo.setIndex(I); geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.6;
  return (geoCache[key] = geo);
}

// Eyebrows: short hairs laid on the brow ridge above each eye, in head-bone space.
function eyebrows(g, headJ, man) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const body = DATA.parts.body, P = [], C = [], I = [];
  const surf = (x, y, zMin) => { // nearest front-facing skin point in x/y
    let best = -1, bd = 1e9; for (const i of body) { const z = g.pos[i * 3 + 2]; if (z < zMin) continue; const d = (g.pos[i * 3] - x) ** 2 + (g.pos[i * 3 + 1] - y) ** 2; if (d < bd) { bd = d; best = i; } }
    return { p: new THREE.Vector3().fromArray(g.pos, best * 3), n: new THREE.Vector3().fromArray(g.nrm, best * 3) };
  };
  for (const e of g.eyes) {
    const out = Math.sign(e.x - em.x) || 1;
    const nh = man ? 300 : 260;
    for (let k = 0; k < nh; k++) {
      const t = Math.random(); // 0 = by the nose, 1 = the outer end
      const x = e.x + out * ed * (-0.32 + t * 0.72), y = e.y + ed * (0.27 + Math.sin(Math.min(1, t * 1.3) * 2.6) * 0.07) + (Math.random() - 0.5) * ed * (0.1 - t * 0.05) * (man ? 1.4 : 1);
      const s = surf(x, y, e.z - g.eyeR * 0.5);
      // put the root exactly at (x, y) on the skin's tangent plane, not on the nearest vertex
      const nz = Math.max(0.2, s.n.z), z = s.p.z - (s.n.x * (x - s.p.x) + s.n.y * (y - s.p.y)) / nz;
      const root = new THREE.Vector3(x, y, z).addScaledVector(s.n, 0.0004);
      // hairs point up near the nose, then sweep outward along the brow
      const dir = new THREE.Vector3(out * (0.3 + t * 0.9), t < 0.25 ? 1 : 0.35 - t * 0.4, 0);
      dir.addScaledVector(s.n, -dir.dot(s.n)).normalize();
      const len = ed * (man ? 0.13 : 0.1) * (0.7 + Math.random() * 0.5), wid = ed * (man ? 0.011 : 0.01);
      const side = new THREE.Vector3().crossVectors(s.n, dir).normalize().multiplyScalar(wid);
      const tip = root.clone().addScaledVector(dir, len).addScaledVector(s.n, len * 0.15);
      const b = P.length / 3;
      for (const q of [root.clone().sub(side), root.clone().add(side), tip]) P.push(q.x - headJ.x, q.y - headJ.y, q.z - headJ.z);
      const sh = 0.6 + Math.random() * 0.5; C.push(sh, sh, sh, sh, sh, sh, sh, sh, sh);
      I.push(b, b + 1, b + 2);
    }
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); gg.setIndex(I); gg.computeVertexNormals();
  return gg;
}

// ----------------------------------------------------------------------------
const LOOK = {
  // who wears what
  woman: { hair: 'long', hairRGB: [62, 40, 28], cloth: ['dress'], iris: [112, 118, 72] },
  man: { hair: 'short', hairRGB: [48, 36, 28], cloth: ['shirt', 'trousers'], iris: [92, 122, 150] },
  child: { hair: 'bob', hairRGB: [92, 62, 40], cloth: ['pjBlue'], iris: [118, 100, 64] },
  boy: { hair: 'short', hairRGB: [40, 30, 24], cloth: ['pjRed'], iris: [104, 74, 48] },
  baby: { hair: 'baby', hairRGB: [120, 90, 60], cloth: ['babygrow'], iris: [70, 92, 120] },
};

// Build one person. Returns { root, J, mats, setOpacity(o) }
export function makePerson(charName, kind, { h, outfit } = {}) {
  const g = charGeo(charName), D = DATA, L = LOOK[charName];
  const root = new THREE.Group();
  const bones = D.H.bones.map(n => { const b = new THREE.Bone(); b.name = n.replace('mixamorig:', ''); return b; });
  bones.forEach((b, i) => { const p = g.par[i]; const pp = p < 0 ? new THREE.Vector3() : g.J[p]; b.position.copy(g.J[i]).sub(pp); if (p < 0) root.add(b); else bones[p].add(b); });
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const mats = [];
  const skin = skinMat(kind, g); mats.push(skin);
  const add = (geo, mat, shadow = true) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(skeleton); m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; root.add(m); if (!mats.includes(mat)) mats.push(mat); return m; };

  // clothing per character and kind
  let wear = L.cloth.slice();
  if (kind === 'other') wear = ['shroud'];
  const coverRe = wear.includes('nightgown') || wear.includes('shroud') ? COVER.gown : wear.includes('dress') ? COVER.dress : wear.includes('shirt') ? COVER.shirt : COVER.pyjamas;
  add(partGeo(g, 'body', { cover: coverRe, key: coverRe.source }), skin);
  for (const c of wear) {
    const m = c === 'shroud' ? shroud() : CLOTH[c] || cloth(c, [180, 170, 150], 409, 'rough_linen');
    if (m.userData.tile && !m.userData.sized) { m.userData.sized = true; const r = uvMetres(g) / m.userData.tile; m.map.repeat.set(r, r); }
    if (c === 'dress' || c === 'nightgown' || c === 'shroud') {
      // bodice from the tights helper (sleeveless for the gown), skirt from the skirt helper
      add(partGeo(g, 'tights', { drop: /ForeArm|Hand|Leg$|Foot|Toe|UpLeg|Neck|Head/, push: c === 'shroud' ? 0.011 : 0.004, key: c }), m); // the hunter's hangs loose on it
      const sk = add(partGeo(g, 'skirt', { push: 0.006, key: c }), m);
      if (c === 'shroud') { sk.geometry.computeBoundingBox(); m.userData.hem.value = sk.geometry.boundingBox.min.y; m.userData.top.value = g.height; m.userData.wL.value.copy(wristOf(g, 'Left')); m.userData.wR.value.copy(wristOf(g, 'Right')); }
    } else if (c === 'shirt') add(partGeo(g, 'tights', { drop: /Hand|UpLeg|Leg$|Foot|Toe|Neck|Head/, push: 0.006, key: 'shirt' }), m);
    else if (c === 'trousers') add(partGeo(g, 'tights', { drop: /Spine1|Spine2|Arm|Shoulder|Neck|Head|Hand|Foot|Toe/, push: 0.009, key: 'trousers' }), m);
    else add(partGeo(g, 'tights', { drop: /Hand|Foot|Toe|Neck|Head/, push: 0.006, key: 'pj' }), m);
  }
  // lashes, hair cap, eyes
  const lashM = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.6, side: THREE.DoubleSide, alphaMap: lashTex(), alphaTest: 0.4 }); mats.push(lashM);
  lashM.onBeforeCompile = sh => lidVS(sh, skin.userData); lashM.customProgramCacheKey = () => 'hry-lash';
  add(partGeo(g, 'lashes'), lashM, false);
  // teeth (the lower set moves with the jaw) and a dark mouth behind them
  const teethM = new THREE.MeshPhysicalMaterial({ color: 0xd8cfbf, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }); mats.push(teethM);
  teethM.onBeforeCompile = sh => lidVS(sh, skin.userData); teethM.customProgramCacheKey = () => 'hry-teeth';
  { const tm = add(partGeo(g, 'teeth'), teethM, false); if (kind === 'other') tm.visible = false; } // the hunter has its own needles, gums and tongue instead
  const hRGB = kind === 'other' ? [10, 9, 8] : L.hairRGB;
  const style = kind === 'other' ? 'wet' : L.hair;
  add(scalpGeo(g, style), hairMat(hRGB, false, style === 'wet'));
  const head = bones[D.bi.Head], headJ = g.J[D.bi.Head];
  const cardKey = charName + style;
  if (!geoCache['strands/' + cardKey]) geoCache['strands/' + cardKey] = hairStrands(g, style, headJ) || 0;
  if (geoCache['strands/' + cardKey]) { const hm = hairMat(hRGB, true, style === 'wet'); const sm = new THREE.Mesh(geoCache['strands/' + cardKey], hm); sm.castShadow = true; head.add(sm); if (!mats.includes(hm)) mats.push(hm); }
  if (charName !== 'baby') {
    if (!geoCache['brows/' + charName]) geoCache['brows/' + charName] = eyebrows(g, headJ, charName === 'man');
    const bm = hairMat(hRGB.map(v => v * 1.1), false); const bmc = bm.clone(); bmc.map = null; bmc.sheen = 0.3;
    const br = new THREE.Mesh(geoCache['brows/' + charName], bmc); head.add(br); mats.push(bmc);
  }
  const eyeM = new THREE.MeshPhysicalMaterial({ map: eyeTex(kind, L.iris), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, envMap: eyeEnv(), envMapIntensity: 0.5 }); mats.push(eyeM);
  if (kind === 'other') { eyeM.emissive.set(0xe8ffd0); eyeM.emissiveMap = shineTex(); eyeM.emissiveIntensity = 0; }
  const eyes = [];
  let mouthM;
  { const ed = g.eyes[0].distanceTo(g.eyes[1]); mouthM = kind === 'other' ? new THREE.MeshPhysicalMaterial({ color: 0x1c0504, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }) : new THREE.MeshBasicMaterial({ color: 0x150605 }); mats.push(mouthM);
    const mb = new THREE.Mesh(new THREE.SphereGeometry(ed * 0.5, 12, 8), mouthM); mb.scale.set(1.1, 0.75, 1); mb.position.copy(g.mouth).sub(headJ); mb.position.z -= ed * 0.55; mb.position.y -= ed * 0.08; head.add(mb);
    if (kind === 'other') { mouthM.side = THREE.BackSide; mb.scale.set(1.25, 1.2, 1.1); mb.position.y -= ed * 0.12; } } // a hollow: you see into it, past its teeth and tongue, to the back of its throat
  for (const e of g.eyes) {
    const geo = new THREE.SphereGeometry(g.eyeR * 0.98, 24, 16); geo.rotateY(-Math.PI / 2); // texture centre faces +z
    const s = new THREE.Mesh(geo, eyeM);
    s.position.copy(e).sub(headJ);
    head.add(s); eyes.push(s);
  }
  if (kind === 'other') skin.color.multiplyScalar(0.92);
  // the hunter's mouth: rows of thin yellowed needles, the lower row riding on the jaw
  let fangs = null, deadEye = null, strands = null, drool = null;
  if (kind === 'other') {
    const ed = g.eyes[0].distanceTo(g.eyes[1]), mo = g.mouth.clone().sub(headJ), jd = new THREE.Vector3(); let jn = 0;
    for (let i = 0; i < g.pos.length / 3; i++) { const jx = g.jaw[i * 3], jy = g.jaw[i * 3 + 1], jz = g.jaw[i * 3 + 2]; if (jx * jx + jy * jy + jz * jz < 1e-10) continue; const dx = g.pos[i * 3] - g.mouth.x, dy = g.pos[i * 3 + 1] - g.mouth.y, dz = g.pos[i * 3 + 2] - g.mouth.z; if (dy < 0 && dx * dx + dy * dy + dz * dz < (ed * 0.45) ** 2) { jd.x += jx; jd.y += jy; jd.z += jz; jn++; } }
    if (jn) jd.multiplyScalar(1 / jn);
    const fm = new THREE.MeshPhysicalMaterial({ color: 0xb3a586, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.2, vertexColors: true }); mats.push(fm);
    // real enamel: fine vertical ridges, hairline crazing cracks, a see-through grey-blue edge at the tip, a dark stain line at the gum,
    // and old blood worked into the cracks; the surface is wet in places and dull in others
    fm.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv; varying vec3 vTp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv = uv; vTp = position * 60.0;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vTuv; varying vec3 vTp;
        float tnh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tnh(i), tnh(i + vec2(1, 0)), f.x), mix(tnh(i + vec2(0, 1)), tnh(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float tf = 1.0 - vTuv.y, ang = vTuv.x * 6.2832, sd = vColor.r * 37.0;
          diffuseColor.rgb *= 0.88 + 0.12 * (0.5 + 0.5 * sin(ang * 10.0 + tn(vec2(vTuv.x * 9.0, tf * 3.0)) * 3.0)); // growth ridges
          float ck = abs(tn(vec2(vTuv.x * 7.0 + sd, tf * 2.5)) - 0.5); float crack = (1.0 - smoothstep(0.0, 0.025, ck)) * smoothstep(0.12, 0.3, tf);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.08, 0.05), crack * 0.7); // crazing cracks, stained dark
          float lum = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(0.78, 0.86, 0.95), smoothstep(0.72, 1.0, tf) * 0.55); // translucent tip
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.07, 0.04), (1.0 - smoothstep(0.04, 0.14, tf)) * 0.75); // the stain line at the gum
          float bl = smoothstep(0.55, 0.75, tn(vTp.xy * 0.9 + sd) * 0.6 + tn(vTp.zy * 2.0) * 0.4) * (1.0 - smoothstep(0.4, 0.9, tf));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.02, 0.02), bl * 0.7); // old blood
          float tWet = smoothstep(0.4, 0.7, tn(vTp.xy * 0.5 + 3.0));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.6, 0.18, tWet);');
    };
    fm.customProgramCacheKey = () => 'hry-tooth';
    // its teeth: real teeth, gone bad. Chisel-edged incisors, pointed canines, stubby back teeth; crowded, tilted, chipped,
    // stained brown at the gumline and yellow-grey at the edge, a few missing, so it reads as a mouth and not a prop
    const row = (up) => { const grp = new THREE.Group(); const n = 15;
      for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * 2 - 1, at = Math.abs(t); if (Math.random() < 0.05) continue; // the odd gap
        const kindT = at < 0.16 ? 0 : at < 0.32 ? 1 : at < 0.48 ? 2 : 3; // incisor, lateral, canine, premolar
        const w = ed * [0.046, 0.04, 0.042, 0.045][kindT] * 1.15 * (0.92 + Math.random() * 0.16), L = ed * [0.19, 0.17, 0.26, 0.15][kindT] * (up ? 1 : 0.82) * (0.85 + Math.random() * 0.3);
        const tipR = [0.14, 0.12, 0.06, 0.2][kindT], flat = kindT < 2 ? 0.55 : kindT === 2 ? 0.8 : 0.85; // every crown tapers to a point
        const cg = new THREE.CylinderGeometry(w * 0.8, w * tipR, L, 10, 8, false); cg.translate(0, -L / 2, 0); const lean = (Math.random() - 0.5) * w * 0.6;
        { const P = cg.attributes.position, C = new Float32Array(P.count * 3), tint = 0.8 + Math.random() * 0.3, chip = Math.random() < 0.15;
          for (let k = 0; k < P.count; k++) { let x = P.getX(k), y = P.getY(k), z = P.getZ(k); const f = Math.min(1, -y / L);
            const bulge = (1 + 0.22 * Math.sin(Math.PI * Math.min(1, f * 1.6))) * (1 - 0.35 * f * f); x *= bulge; z *= bulge * flat; // a crown, wider than its neck, narrowing to a point
            z += (up ? -1 : 1) * f * f * L * 0.22; x += lean * f * f; // hooked back into the mouth like a predator's, each a little off true
            if (chip && f > 0.88) y += L * 0.12; // a few have snapped tips
            P.setXYZ(k, x, y, z);
            const stain = Math.max(0, 1 - f * 2.5), r = (0.78 - 0.45 * stain) * tint, gC = (0.7 - 0.48 * stain) * tint, b = (0.52 - 0.4 * stain) * tint;
            const edge = Math.max(0, (f - 0.85) / 0.15) * 0.12, side = Math.min(1, Math.abs(x) / (w * 1.18)), ao = (1 - 0.6 * side ** 3) * (0.55 + 0.45 * Math.min(1, f * 1.6));
            C[k * 3] = (r - edge) * ao; C[k * 3 + 1] = (gC - edge * 0.8) * ao; C[k * 3 + 2] = (b + edge * 0.3) * ao; }
          cg.setAttribute('color', new THREE.BufferAttribute(C, 3)); cg.computeVertexNormals(); }
        if (!up) cg.rotateX(Math.PI);
        const m = new THREE.Mesh(cg, fm); m.position.set(t * ed * 0.52 + (Math.random() - 0.5) * ed * 0.008, up ? ed * 0.035 : -ed * 0.075, -(t * t) * ed * 0.42 + ed * 0.02); // set in a tight row, right behind the lips
        m.rotation.set((Math.random() - 0.5) * 0.12 + (up ? 0.12 : -0.12), Math.atan(1.6 * t) + (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.1); grp.add(m);
        // the gum rises into a little point between each pair of teeth
        if (i < n - 1) { const tm = t + 1 / (n - 1), pg = new THREE.SphereGeometry(w * 0.5, 8, 6); depthShade(pg); const pm = new THREE.Mesh(pg, gumM);
          pm.scale.set(0.9, 1.5, 0.8); pm.position.set(tm * ed * 0.52, up ? ed * 0.03 : -ed * 0.07, -(tm * tm) * ed * 0.42 + ed * 0.015); grp.add(pm); } }
      // the gums the teeth grow from: a swollen, wet, dark red ridge following the row
      { const pts = []; for (let i = 0; i <= 16; i++) { const t = (i / 16) * 2.3 - 1.15; pts.push(new THREE.Vector3(t * ed * 0.52, (up ? ed * 0.045 : -ed * 0.085), -(t * t) * ed * 0.42 - ed * 0.012)); }
        const gg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, ed * 0.045, 10); lumpy(gg, ed * 0.011); depthShade(gg); const gm = new THREE.Mesh(gg, gumM); gm.scale.set(1, 0.7, 1); grp.add(gm); }
      if (!up) { const tg = new THREE.SphereGeometry(ed * 0.3, 24, 14); const P = tg.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i); if (y > 0) P.setY(i, y - ed * 0.07 * Math.exp(-((x / (ed * 0.06)) ** 2))); } lumpy(tg, ed * 0.012); tg.computeVertexNormals(); depthShade(tg);
        const tm = new THREE.Mesh(tg, tongueM); tm.scale.set(0.85, 0.3, 1.0); tm.position.set(0, -ed * 0.17, -ed * 0.42); grp.add(tm); } // its tongue, lying in the floor of the mouth
      grp.position.copy(mo); head.add(grp); return grp; };
    const lumpy = (geo, a) => { const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), n = Math.sin(x * 917 + z * 311) * Math.sin(y * 733 + x * 211) * Math.sin(z * 577 + y * 97); P.setXYZ(i, x + n * a, y + n * a * 0.6, z + n * a); } geo.computeVertexNormals(); };
    const depthShade = (geo) => { geo.computeBoundingBox(); const bb = geo.boundingBox, P = geo.attributes.position, C = new Float32Array(P.count * 3);
      for (let k = 0; k < P.count; k++) { const f = (P.getZ(k) - bb.min.z) / Math.max(1e-6, bb.max.z - bb.min.z), v = 0.18 + 0.82 * f * f; C[k * 3] = v; C[k * 3 + 1] = v * 0.9; C[k * 3 + 2] = v * 0.9; }
      geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); };
    const gumM = new THREE.MeshPhysicalMaterial({ color: 0x34090c, roughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.4, specularIntensity: 0.5, vertexColors: true }); mats.push(gumM);
    const tongueM = new THREE.MeshPhysicalMaterial({ color: 0x4a1a1e, roughness: 0.65, clearcoat: 0.3, clearcoatRoughness: 0.35, vertexColors: true }); mats.push(tongueM); // same kind of material as the teeth, so it shares their shader
    fangs = { up: row(true), lo: row(false), base: mo.clone(), jd, mat: fm };
    // bloody saliva strung between its jaws; each strand sags and is re-stretched every frame as the jaw moves
    { const dm = new THREE.MeshPhysicalMaterial({ color: 0x5a2a26, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.18, specularIntensity: 0.5 }); // thick, glistening saliva, pink with blood mats.push(dm);
      const grp = new THREE.Group(); grp.visible = false; head.add(grp);
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); cyl.translate(0, 0.5, 0);
      const list = [[-0.3, 0.012], [0.05, 0.007], [0.27, 0.01]].map(([x, r]) => { const segs = []; for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(cyl, dm); m.frustumCulled = false; grp.add(m); segs.push(m); } return { x: x * ed, r: r * ed, sag: (0.35 + Math.random() * 0.3) * ed, segs }; });
      const up = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), d = new THREE.Vector3();
      drool = { group: grp, update(jaw) {
        for (const s of list) {
          a.set(mo.x + s.x, mo.y + ed * 0.035, mo.z - ed * 0.05 - (s.x / ed) ** 2 * ed * 0.42);
          b.copy(a).addScaledVector(jd, jaw); b.y -= ed * 0.07;
          for (let k = 0; k < 4; k++) {
            const t0 = k / 4, t1 = (k + 1) / 4, sg0 = Math.sin(t0 * Math.PI) * s.sag, sg1 = Math.sin(t1 * Math.PI) * s.sag;
            p0.lerpVectors(a, b, t0); p0.z += sg0 * 0.3; p0.y -= sg0 * 0.2; p1.lerpVectors(a, b, t1); p1.z += sg1 * 0.3; p1.y -= sg1 * 0.2;
            const m = s.segs[k], th = s.r * (0.55 + 0.45 * Math.abs(t0 + t1 - 1)); d.subVectors(p1, p0);
            m.position.copy(p0); m.quaternion.setFromUnitVectors(up, d.clone().normalize()); m.scale.set(th, d.length(), th);
          }
        } } }; }
    // for when it has you: clouded dead eyes, and soaked strands of hair plastered down across its face
    deadEye = deadEyeTex();
    strands = new THREE.Group(); strands.visible = false; head.add(strands);
    const sm = new THREE.MeshPhysicalMaterial({ color: 0x090706, roughness: 0.55, clearcoat: 0.05, clearcoatRoughness: 0.5 }); // dull: a bright line down every strand reads as wire mats.push(sm); // shares the teeth's shader, so nothing compiles mid-scare
    const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5).sub(headJ), er = g.eyeR;
    // the front of the face as a height field, from the head's own skin, so the strands lie on it rather than float
    const cs = ed * 0.09, front = new Map(), ck = (x, y) => Math.round(x / cs) * 4096 + Math.round(y / cs);
    for (let i = 0; i < g.pos.length / 3; i++) { if (g.dom[i] !== DATA.bi.Head && g.dom[i] !== DATA.bi.Neck) continue;
      const x = g.pos[i * 3] - headJ.x, y = g.pos[i * 3 + 1] - headJ.y, z = g.pos[i * 3 + 2] - headJ.z; if (z < em.z - ed * 1.6) continue;
      const k = ck(x, y); if (!(front.get(k) > z)) front.set(k, z); }
    const surf = (x, y) => { let best = null; const cx0 = Math.round(x / cs), cy0 = Math.round(y / cs); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const z = front.get((cx0 + a) * 4096 + cy0 + b); if (z != null && (best == null || z > best)) best = z; } return best; };
    const yTop = em.y + ed * 2.3;
    // wet hair hangs in a few heavy ropes, each a bundle of fine strands that part and rejoin along its length; every rope drifts
    // and waves its own way so they cross, and a few loose strands stray off them. All of them start under the hair at the scalp.
    const tube = (fx, yBot, r, flat) => { const pts = []; let lastZ = null;
      for (let y = yTop; y >= yBot; y -= ed * 0.08) { const t = (yTop - y) / (yTop - yBot), [x, dz] = fx(t);
        const sz = surf(x, y); let z;
        if (sz != null && y > mo.y - ed * 0.5) z = sz + (y > em.y + ed * 1.2 ? ed * 0.02 : ed * 0.04) + r + dz; // tucked under the hair up top, lying on the skin below
        else z = (lastZ ?? em.z) - ed * 0.04; // past the chin it just hangs
        lastZ = z; pts.push(new THREE.Vector3(x, y, z)); }
      if (pts.length < 4) return;
      const curve = new THREE.CatmullRomCurve3(pts), segs = 56, rad = 4, tg = new THREE.TubeGeometry(curve, segs, r, rad);
      const P = tg.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i <= segs; i++) { curve.getPointAt(i / segs, c); const f = 1 - 0.8 * Math.pow(i / segs, 1.8); for (let k = 0; k <= rad; k++) { const idx = i * (rad + 1) + k; v.fromBufferAttribute(P, idx).sub(c).multiplyScalar(f); v.z *= flat; v.add(c); P.setXYZ(idx, v.x, v.y, v.z); } } // tapering to fine ends
      strands.add(new THREE.Mesh(tg, sm)); };
    const R = Math.random;
    for (const [xs, ropes] of [[-0.95, 2], [-0.6, 2], [0.6, 1], [0.92, 2]]) {
      for (let j = 0; j < ropes; j++) {
        const x0 = (xs + (R() - 0.5) * 0.2) * ed, drift = (R() - 0.5) * 0.35 * ed, fq = 3 + R() * 4, amp = ed * (0.03 + R() * 0.06), ph = R() * 6.28, yB = mo.y - ed * (1.0 + R() * 0.7);
        const path = t => x0 * (0.55 + 0.5 * Math.min(1, t * 2.2)) + drift * t * t + Math.sin(t * fq + ph) * amp * t;
        const n = 3 + Math.floor(R() * 2), split = 2 + R() * 2.5, ph2 = R() * 6.28;
        for (let k = 0; k < n; k++) { const off = (k / (n - 1) - 0.5) * 2, o2 = (R() - 0.5) * 0.6;
          tube(t => [path(t) + ed * 0.04 * (off + o2 * Math.sin(t * 9 + k)) * (0.25 + 0.75 * Math.abs(Math.sin(t * split + ph2 + k * 0.3))) * Math.min(1, t * 4 + 0.3), ed * 0.006 * Math.sin(t * 7 + k * 2)],
            yB - R() * ed * 0.25, ed * (0.017 + R() * 0.008), 0.7); } // locks a couple of pixels wide, not hairs finer than a pixel (those break into dashes)
        for (let k = 0; k < 2; k++) { const fo = (R() - 0.5) * 0.5 * ed, fp = R() * 6.28; // strays
          tube(t => [path(t) + fo * t + Math.sin(t * 11 + fp) * ed * 0.04 * t, 0], yB + R() * ed * 0.4, ed * (0.011 + R() * 0.004), 1); }
      } }
  }

  // scale the body to the asked-for height
  const scale = (h || g.height) / g.height;
  root.scale.setScalar(scale);
  const J = {
    hips: bones[D.bi.Hips], torso: bones[D.bi.Spine], neck: bones[D.bi.Neck], head,
    // the game's "L" side sits at -x, which is this rig's Right
    shL: bones[D.bi.RightArm], elL: bones[D.bi.RightForeArm], shR: bones[D.bi.LeftArm], elR: bones[D.bi.LeftForeArm],
    hpL: bones[D.bi.RightUpLeg], knL: bones[D.bi.RightLeg], hpR: bones[D.bi.LeftUpLeg], knR: bones[D.bi.LeftLeg],
  };
  return { root, J, mats, skin, eyes, eyeM, fangs, deadEye, strands, drool, mouthM, scale, height: g.height, spine: [bones[D.bi.Spine1], bones[D.bi.Spine2]] };
}
