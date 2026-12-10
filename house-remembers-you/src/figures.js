// People: realistic CC0 bodies (people.js), with the old light-made echoes as a fallback.
import * as THREE from 'three';
import { otherFace, fabric } from './textures.js';
import { photo } from './photo.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePerson, peopleReady } from './people.js';

const KINDS = {
  warm: { color: 0xffd9a8, emissive: 0xffa860, ei: 0.55, opacity: 0.42 },
  cold: { color: 0x1a1e26, emissive: 0x0d1420, ei: 0.25, opacity: 0.9 },
  other: { color: 0xb9b3aa, emissive: 0x000000, ei: 0, opacity: 1 },
};

// Real-looking people when the CC0 body data has loaded; otherwise the simple echoes below.
export function makeFigure(opts = {}) {
  if (peopleReady()) { try { return makeRealFigure(opts); } catch (e) { console.warn('person failed', e); } }
  return makeSimpleFigure(opts);
}

function makeRealFigure({ h = 1.72, kind = 'warm', child = false } = {}) {
  const who = h < 0.85 ? 'baby' : child ? (kind === 'warm' ? 'child' : 'boy') : h >= 1.76 ? 'man' : 'woman';
  const P = makePerson(who, kind, { h });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.add(P.root);
  const J = P.J, s = h / 1.72;
  const mats = P.mats;
  const fig = {
    root, J, mat: P.skin, kind, target: {}, opacity: 0, targetOpacity: 1, real: true, P, body,
    setJaw(v) { P.skin.userData.jaw.value = v; if (P.fangs) P.fangs.lo.position.copy(P.fangs.base).addScaledVector(P.fangs.jd, v); },
    showFace() {},
    pose(p, instant = false) {
      for (const j in J) { const v = p[j] || [0, 0, 0]; fig.target[j] = v; if (instant) J[j].rotation.set(v[0], v[1], v[2]); }
      if (p.y != null) { fig.targetY = p.y * s; if (instant) body.position.y = p.y * s; }
      else { fig.targetY = 0; if (instant) body.position.y = 0; }
    },
    update(dt, t) {
      const a = 1 - Math.exp(-dt * 3);
      for (const j in off) { const o = off[j], r = J[j].rotation; r.x -= o[0]; r.y -= o[1]; r.z -= o[2]; o[0] = o[1] = o[2] = 0; } // take last frame's life motion out first
      for (const j in fig.target) { const v = fig.target[j]; const r = J[j].rotation; r.x += (v[0] - r.x) * a; r.y += (v[1] - r.y) * a; r.z += (v[2] - r.z) * a; }
      // spread the torso bend up the spine so the back curves instead of folding
      const tr = J.torso.rotation; P.spine[0].rotation.set(tr.x * 0.35, tr.y * 0.3, tr.z * 0.3); P.spine[1].rotation.set(tr.x * 0.25, tr.y * 0.3, tr.z * 0.2);
      body.position.y += ((fig.targetY || 0) - body.position.y) * a;
      fig.opacity += (fig.targetOpacity - fig.opacity) * (1 - Math.exp(-dt * 2.5));
      // memories shimmer faintly; everyone fades in and out through transparency
      // (a memory only glitches very rarely; otherwise people are solid)
      const flick = kind === 'warm' && Math.random() < 0.004 ? 0.6 : 1;
      const o = Math.min(1, fig.opacity * flick), tr2 = o < 0.985;
      for (const m of mats) { if (m.transparent !== tr2) { m.transparent = tr2; m.needsUpdate = true; } m.opacity = o; }
      if (kind === 'warm' && P.skin.userData.rimAmt) P.skin.userData.rimAmt.value = 0.4 + Math.sin(t * 2.1 + root.id) * 0.08;
      root.visible = fig.opacity > 0.01;
      // breathing: the chest rises, the shoulders lift a little with it
      const b = Math.sin(t * (kind === 'other' ? 2.4 : 1.5) + root.id); P.spine[1].scale.set(1 + b * 0.008, 1 + b * 0.004, 1 + b * 0.014);
      life(dt, t);
    },
  };
  // Small signs of life, added on top of whatever pose or animation is running:
  // blinking, the eyes darting, weight shifting between the feet, the head drifting.
  // each person stands their own way: weight on one leg, the other knee soft, head tilted, an arm bent
  const side = Math.random() < 0.5 ? 1 : -1, stance = {
    hips: [0, (Math.random() - 0.5) * 0.12, side * 0.045], torso: [0.02, 0, -side * 0.05], head: [(Math.random() - 0.3) * 0.12, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.12],
    [side > 0 ? 'knL' : 'knR']: [0.16, 0, 0], [side > 0 ? 'hpL' : 'hpR']: [-0.07, 0, 0],
    [Math.random() < 0.5 ? 'elL' : 'elR']: [-0.2 - Math.random() * 0.2, 0, 0],
  };
  const standing = () => !fig.targetY && Math.abs(root.rotation.x) < 0.1;
  // a soft shadow where the feet meet the floor
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9 * s, 0.9 * s), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; blob.renderOrder = -1; root.add(blob);
  const seed = Math.random() * 100, off = {}, lv = { blinkT: 1 + Math.random() * 3, blink: 0, sacT: 0.5, eye: [0, 0], eyeTo: [0, 0] };
  const add = (j, x, y, z) => { const o = off[j] || (off[j] = [0, 0, 0]); const r = J[j].rotation; r.x += x - o[0]; r.y += y - o[1]; r.z += z - o[2]; o[0] = x; o[1] = y; o[2] = z; };
  const life = (dt, t) => {
    if (!root.visible) return;
    // blink every few seconds (now and then twice); the hunter hardly ever does
    lv.blinkT -= dt;
    if (lv.blinkT <= 0) { lv.blink = 0.16; lv.blinkT = kind === 'other' ? 6 + Math.random() * 8 : Math.random() < 0.15 ? 0.25 : 1.8 + Math.random() * 4.5; }
    const bk = lv.blink > 0 ? Math.sin((1 - (lv.blink -= dt) / 0.16) * Math.PI) : 0;
    P.skin.userData.blink.value = Math.max(0, bk);
    // eyes: quick saccades to a new point, then hold
    lv.sacT -= dt;
    if (lv.sacT <= 0) { lv.sacT = 0.4 + Math.random() * 2.2; lv.eyeTo = Math.random() < 0.45 || kind === 'other' ? [0, 0] : [(Math.random() - 0.5) * 0.18, (Math.random() - 0.5) * 0.5]; } // the hunter only stares
    const ek = 1 - Math.exp(-dt * 30); lv.eye[0] += (lv.eyeTo[0] - lv.eye[0]) * ek; lv.eye[1] += (lv.eyeTo[1] - lv.eye[1]) * ek;
    for (const e of P.eyes) e.rotation.set(lv.eye[0] + bk * 0.15, lv.eye[1], 0);
    // talking: the jaw works in syllables while they speak
    const jt = fig.jawOpen != null ? fig.jawOpen : fig.talking ? Math.max(0, Math.abs(Math.sin(t * 8.5 + Math.sin(t * 2.3) * 2)) * (0.55 + 0.45 * Math.sin(t * 3.7 + seed)) - 0.08) : 0;
    lv.jaw = (lv.jaw || 0) + (jt - (lv.jaw || 0)) * (1 - Math.exp(-dt * 18));
    fig.setJaw(lv.jaw);
    blob.visible = standing(); blob.material.opacity = 0.7 * Math.min(1, fig.opacity);
    if (kind === 'other') return; // the hunter is animated by its own code
    const st = standing() ? 1 : 0.3;
    for (const j in stance) { const v = stance[j]; const o = off[j] || (off[j] = [0, 0, 0]); add(j, o[0] + v[0] * st, o[1] + v[1] * st, o[2] + v[2] * st); }
    // weight shift and drifting head (very slow, small)
    const sw = Math.sin(t * 0.31 + seed) * 0.5 + Math.sin(t * 0.13 + seed * 2) * 0.5;
    const plus = (j, x, y, z) => { const o = off[j] || [0, 0, 0]; add(j, o[0] + x, o[1] + y, o[2] + z); };
    plus('hips', 0, Math.sin(t * 0.17 + seed) * 0.02, sw * 0.025);
    plus('torso', Math.sin(t * 0.23 + seed) * 0.012, 0, -sw * 0.03);
    plus('head', Math.sin(t * 0.19 + seed * 3) * 0.035, Math.sin(t * 0.11 + seed * 5) * 0.07, Math.sin(t * 0.27 + seed) * 0.03 + sw * 0.01);
    plus('shL', Math.sin(t * 0.4 + seed) * 0.015, 0, sw * 0.02); plus('shR', Math.sin(t * 0.37 + seed * 2) * 0.015, 0, sw * 0.02);
  };
  fig.pose(POSES.stand, true);
  return fig;
}

let BLOB = null;
function blobTex() {
  if (BLOB) return BLOB;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.35, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); BLOB = new THREE.CanvasTexture(c); return BLOB;
}

function makeSimpleFigure({ h = 1.72, kind = 'warm', child = false } = {}) {
  const k = KINDS[kind];
  const solid = kind === 'other';
  const mat = solid ? new THREE.MeshPhysicalMaterial({ color: k.color, roughness: 0.55, sheen: 0.4, sheenColor: 0x9a8a8a, sheenRoughness: 0.6 })
    : new THREE.MeshStandardMaterial({ color: k.color, emissive: k.emissive, emissiveIntensity: k.ei, roughness: 0.9, transparent: true, opacity: k.opacity, depthWrite: kind === 'cold' });
  const root = new THREE.Group();
  const s = h / 1.72;
  const body = new THREE.Group(); body.scale.setScalar(s); root.add(body);
  const add = (parent, geo, y, sx = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.scale.set(sx, 1, sz); m.castShadow = kind !== 'warm'; parent.add(m); return m; };
  const g = (parent, x, y, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };

  const hips = g(body, 0, 0.92);
  const torso = g(hips, 0, 0);
  add(torso, new THREE.CapsuleGeometry(0.14, 0.3, 6, 14), 0.27, 1.15, 0.68);
  const neck = g(torso, 0, 0.55);
  const head = g(neck, 0, 0.12);
  const hs = child ? 1.28 : 1;
  const headMesh = add(head, new THREE.SphereGeometry(0.105 * hs, 24, 18), 0.02, 0.92, 1.05);
  headMesh.scale.y = 1.12;
  const hair = add(head, new THREE.SphereGeometry(0.11 * hs, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), 0.04, 0.95, 1.08);
  hair.rotation.x = -0.25;
  const arm = side => {
    const sh = g(torso, side * 0.19, 0.48);
    add(sh, new THREE.CapsuleGeometry(0.045, 0.24, 4, 10), -0.15);
    const el = g(sh, 0, -0.31);
    add(el, new THREE.CapsuleGeometry(0.04, 0.22, 4, 10), -0.14);
    const hand = add(el, new THREE.SphereGeometry(0.045, 10, 8), -0.3, 0.8, 0.5);
    return { sh, el };
  };
  const leg = side => {
    const hp = g(hips, side * 0.09, -0.02);
    add(hp, new THREE.CapsuleGeometry(0.07, 0.3, 4, 10), -0.22);
    const kn = g(hp, 0, -0.45);
    add(kn, new THREE.CapsuleGeometry(0.055, 0.32, 4, 10), -0.21);
    add(kn, new THREE.BoxGeometry(0.09, 0.06, 0.22), -0.44).position.z = 0.04;
    return { hp, kn };
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  const J = { hips, torso, neck, head, shL: aL.sh, elL: aL.el, shR: aR.sh, elR: aR.el, hpL: lL.hp, knL: lL.kn, hpR: lR.hp, knR: lR.kn };

  let faceMesh = null;
  if (solid) dressOther({ torso, head, hs, hair, J });
  const fig = {
    root, J, mat, kind, target: {}, opacity: 0, targetOpacity: 1,
    showFace() {
      if (faceMesh) return;
      const fm = new THREE.MeshStandardMaterial({ map: otherFace(), roughness: 0.8, emissive: 0x332a24, emissiveIntensity: 0.25 });
      faceMesh = new THREE.Mesh(new THREE.SphereGeometry(0.107 * hs, 32, 24, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.18, Math.PI * 0.62), fm);
      faceMesh.scale.set(0.93, 1.13, 1.06); faceMesh.position.y = 0.02;
      head.add(faceMesh);
    },
    // pose: map of joint -> [rx, ry, rz]; lerped in update
    pose(p, instant = false) {
      for (const j in J) { const v = p[j] || [0, 0, 0]; fig.target[j] = v; if (instant) J[j].rotation.set(v[0], v[1], v[2]); }
      if (p.y != null) { fig.targetY = p.y * s; if (instant) body.position.y = p.y * s; }
      else { fig.targetY = 0; if (instant) body.position.y = 0; }
    },
    update(dt, t) {
      const a = 1 - Math.exp(-dt * 3);
      for (const j in fig.target) { const v = fig.target[j]; const r = J[j].rotation; r.x += (v[0] - r.x) * a; r.y += (v[1] - r.y) * a; r.z += (v[2] - r.z) * a; }
      body.position.y += ((fig.targetY || 0) - body.position.y) * a;
      fig.opacity += (fig.targetOpacity - fig.opacity) * (1 - Math.exp(-dt * 2.5));
      const flick = kind === 'warm' ? 0.85 + Math.sin(t * 13 + root.id) * 0.05 + (Math.random() < 0.02 ? -0.4 : 0) : 1;
      if (!solid) mat.opacity = k.opacity * fig.opacity * flick;
      root.visible = fig.opacity > 0.01;
      // breathing
      J.torso.scale.y = 1 + Math.sin(t * 1.6 + root.id) * 0.01;
    },
  };
  fig.pose(POSES.stand, true);
  if (solid) fig.showFace();
  return fig;
}

// The other child: a dirty nightgown, bare grey limbs, long wet hair hanging over the face.
let gownMat, hairMat;
function dressOther({ torso, head, hs, hair }) {
  gownMat = gownMat || photo(fabric(60, [186, 178, 160]), 'rough_linen', { uv: 1.2, color: false, normal: 1.2 });
  gownMat.side = THREE.DoubleSide;
  hairMat = hairMat || new THREE.MeshPhysicalMaterial({ color: 0x0a0807, roughness: 0.35, sheen: 1, sheenColor: 0x302a26 });
  // gown: a lathe from the shoulders to below the knees, with an uneven hem
  const prof = [[0.05, 0.6], [0.11, 0.57], [0.185, 0.5], [0.17, 0.3], [0.16, 0.12], [0.2, -0.05], [0.25, -0.35], [0.29, -0.62]].map(p => new THREE.Vector2(p[0], p[1]));
  const g = new THREE.LatheGeometry(prof, 40, 0, Math.PI * 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const fold = Math.sin(a * 9) * 0.012 * Math.max(0, -y) + Math.sin(a * 23) * 0.004;
    const r = Math.hypot(x, z) + fold; pos.setXYZ(i, Math.cos(a) * r, y + (y < -0.55 ? Math.sin(a * 5) * 0.03 : 0), Math.sin(a) * r * 0.72); }
  g.computeVertexNormals();
  const gown = new THREE.Mesh(g, gownMat); gown.castShadow = true; gown.receiveShadow = true; torso.add(gown);
  hair.visible = false;
  // hair: a cap plus long strands, some hanging in front of the face
  const strands = [];
  const cap = new THREE.SphereGeometry(0.118 * hs, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62); cap.rotateX(-0.3); cap.translate(0, 0.035, -0.005); strands.push(cap);
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, front = Math.cos(a) > 0.55 ? Math.random() < 0.7 : false;
    if (Math.cos(a) > 0.3 && !front) continue; // the face is only covered by the front strands
    const r = 0.1 * hs, L = front ? 0.34 + Math.random() * 0.16 : 0.42 + Math.random() * 0.25;
    const c = new THREE.CylinderGeometry(0.006, 0.002, L, 4, 6); const p = c.attributes.position;
    for (let j = 0; j < p.count; j++) { const yy = p.getY(j), t = 0.5 - yy / L; p.setX(j, p.getX(j) + Math.sin(t * 3 + i) * 0.01); p.setZ(j, p.getZ(j) + t * t * 0.05); }
    c.translate(0, -L / 2, 0);
    const hx = Math.sin(a) * r, hz = Math.cos(a) * r;
    c.rotateY(a); c.translate(hx, 0.08 * hs, hz * 1.02 + (front ? 0.02 : 0));
    strands.push(c.toNonIndexed());
  }
  const hm = new THREE.Mesh(mergeGeometries(strands.map(x => x.index ? x.toNonIndexed() : x), false), hairMat); hm.castShadow = true; head.add(hm);
}

const P = Math.PI;
export const POSES = {
  stand: { shL: [0, 0, 0.08], shR: [0, 0, -0.08], elL: [-0.1, 0, 0], elR: [-0.1, 0, 0] },
  measure: { torso: [0.35, 0, 0], head: [0.25, 0, 0], shR: [-1.9, 0, -0.1], elR: [-0.2, 0, 0], shL: [-0.3, 0, 0.1], hpL: [-0.35, 0, 0], hpR: [-0.35, 0, 0], knL: [0.4, 0, 0], knR: [0.4, 0, 0], y: -0.06 },
  straight: { shL: [0, 0, 0.02], shR: [0, 0, -0.02], head: [-0.08, 0, 0] },
  sit: { hpL: [-P / 2, 0, 0.05], hpR: [-P / 2, 0, -0.05], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-0.5, 0, 0.1], shR: [-0.5, 0, -0.1], elL: [-0.6, 0, 0], elR: [-0.6, 0, 0], y: -0.46 },
  sitHug: { torso: [0.2, 0, 0], head: [0.45, 0, 0], hpL: [-P / 2, 0, 0.1], hpR: [-P / 2, 0, -0.1], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-0.55, 0.5, 0.12], shR: [-0.55, -0.5, -0.12], elL: [-1.25, 0, 0], elR: [-1.25, 0, 0], y: -0.46 },
  clap: { shL: [-1.1, 0, -0.35], shR: [-1.1, 0, 0.35], elL: [-0.9, 0, 0], elR: [-0.9, 0, 0] },
  lean: { torso: [0.6, 0, 0], head: [0.3, 0, 0], shL: [-1.0, 0, 0], shR: [-1.0, 0, 0], elL: [-0.5, 0, 0], elR: [-0.5, 0, 0] },
  lie: { shL: [0, 0, 0.1], shR: [0, 0, -0.1] },
  wave: { shR: [-2.6, 0, -0.3], elR: [-0.4, 0, 0] },
};
