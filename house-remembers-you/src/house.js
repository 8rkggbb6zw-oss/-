// Builds the house: architecture, furniture, doors, windows, story props.
// Coordinates: metres, x = east, z = south, y = up.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as T from './textures.js';
import { addDetails } from './details.js';
import { photo } from './photo.js';
import { buildAreas, areaMaterials } from './areas.js';

export const CEIL = 2.7;
const WT = 0.07; // half wall thickness (each room owns one layer)

// UVs projected from world position, chosen by face normal
function projectUV(g, su, sv = su, oy = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x * su, -z * su);
    else if (ax >= az) uv.setXY(i, z * su, (y + oy) * sv);
    else uv.setXY(i, x * su, (y + oy) * sv);
  }
  uv.needsUpdate = true; return g;
}

export class House {
  constructor(scene, name) {
    this.scene = scene; this.name = name;
    this.colliders = []; this.interactables = []; this.doors = []; this.windows = [];
    this.statics = new Map(); // material -> geometries[]
    this.present = []; this.past = []; // objects shown only now / only in memories
    this.refs = {};
    this.floorZones = []; this.fixtures = [];
    this.lv = 0; this.Y = 0; // level being built (0 ground, -1 basement, 1 attic) and its floor height
    this.makeMaterials();
    this.build();
    this.flush();
  }

  makeMaterials() {
    const M = this.M = {};
    M.wood = T.woodFloor(3);
    M.hall = T.wallpaper('hall', 5); M.living = T.wallpaper('living', 6); M.child = T.wallpaper('child', 7);
    M.nursery = T.wallpaper('nursery', 8); M.parents = T.wallpaper('parents', 9); M.kitchenW = T.wallpaper('kitchen', 10);
    M.ceil = T.plaster(11); M.vinyl = T.vinyl(21); M.tile = T.tiles(31);
    M.sheet = T.fabric(41); M.sheet.side = THREE.DoubleSide; for (const k of ['map', 'normalMap', 'roughnessMap']) M.sheet[k].repeat.set(3, 3);
    M.dark = T.darkWood(51); M.oak = T.darkWood(52, [120, 82, 50]);
    M.paint = T.paintedWood(61); M.paintGreen = T.paintedWood(62, [120, 140, 118]); M.paintBlue = T.paintedWood(63, [130, 150, 175]);
    M.box = T.cardboard(71); M.brick = T.brick(81); M.rug = T.rug(91); M.runner = T.rug(92);
    M.steel = T.metal([170, 170, 172], 101, 0.35); M.brass = T.metal([180, 140, 70], 102, 0.3);
    M.porcelain = T.porcelain();
    M.mattress = T.ticking(); M.blanket = T.fabric(44, [120, 60, 60]); M.blanketBlue = T.fabric(45, [70, 90, 130]);
    M.counter = new THREE.MeshStandardMaterial({ color: 0xcfc6ad, roughness: 0.4 });
    M.black = new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 0.9 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: 0x9fb0c0, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    M.screen = new THREE.MeshPhysicalMaterial({ color: 0x0e1210, roughness: 0.15, clearcoat: 1 });
    M.lampshade = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
    M.bathFloor = T.tiles(32);
    areaMaterials(M);
    // photographed surfaces replace the code-made ones when they arrive
    const WALL = [1.35, CEIL];
    photo(M.wood, 'wood_floor_worn', { uv: 2, tint: 0xd8d0c8 });
    photo(M.vinyl, 'old_linoleum_flooring_01', { uv: 1, tint: 0xc8c0b4 });
    photo(M.tile, 'long_white_tiles', { uv: 0.9, tint: 0xd8d4c8 });
    photo(M.bathFloor, 'worn_tile_floor', { uv: 0.6 });
    photo(M.hall, 'decrepit_wallpaper', { uv: WALL, tint: 0xcfc4b0 });
    photo(M.kitchenW, 'painted_plaster_wall', { uv: WALL, tint: 0xd8cfae });
    for (const k of ['living', 'child', 'nursery', 'parents']) photo(M[k], 'decrepit_wallpaper', { uv: WALL, color: false, normal: 1.2 });
    photo(M.ceil, 'ceiling_interior', { uv: 2, tint: 0xd0ccc4 });
    photo(M.dark, 'wood_table_worn', { uv: 1 });
    photo(M.oak, 'wood_cabinet_worn_long', { uv: 1 });
    photo(M.brick, 'red_brick_03', { uv: 1.2 });
    photo(M.sheet, 'rough_linen', { uv: 3, color: false, normal: 0.8 });
    photo(M.rug, 'dirty_carpet', { uv: [3.6, 2.7], color: false });
    photo(M.runner, 'dirty_carpet', { uv: [11.5, 0.9], color: false });
    photo(M.blanket, 'waffle_pique_cotton', { uv: 1, color: false });
    photo(M.blanketBlue, 'waffle_pique_cotton', { uv: 1, color: false });
    for (const k of ['paint', 'paintGreen', 'paintBlue']) photo(M[k], 'white_plaster_02', { uv: 1, color: false, normal: 0.5 });
  }

  // ---------- static geometry helpers ----------
  addStatic(geo, mat, { su = 1, sv, oy = 0, project = true } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (project) projectUV(g, su, sv ?? su, oy);
    if (!this.statics.has(mat)) this.statics.set(mat, []);
    this.statics.get(mat).push(g);
  }
  box(x0, y0, z0, x1, y1, z1, mat, opt) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.addStatic(g, mat, opt);
  }
  rbox(cx, cy, cz, sx, sy, sz, mat, r = 0.02, opt) {
    const g = new RoundedBoxGeometry(sx, sy, sz, 2, r).translate(cx, cy, cz);
    this.addStatic(g, mat, opt);
  }
  collide(x0, z0, x1, z1, lv = this.lv) { this.colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), on: true, lv }); return this.colliders[this.colliders.length - 1]; }
  flush() {
    for (const [mat, list] of this.statics) {
      const g = mergeGeometries(list, false);
      const m = new THREE.Mesh(g, mat); m.castShadow = !mat.transparent; m.receiveShadow = true; m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this.statics.clear();
  }
  mesh(geo, mat, x, y, z, { cast = true, parent } = {}) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; (parent || this.scene).add(m); return m; }
  interact(obj, def) { obj.traverse(o => { if (o.isMesh) o.userData.ia = def; }); this.interactables.push(obj); return def; }

  // ---------- rooms ----------
  // openings: { n:[{c,w,type,sill,top}], s:[], e:[], w:[] }  c = absolute coordinate along that wall
  room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings = {}, surface = 'wood', wsu = 1 / 1.35, wsv = 1 / CEIL, opt = {}) {
    const Y = this.Y, box0 = this.box;
    this.box = (a, b, c, d, e, f, m, o) => box0.call(this, a, b + Y, c, d, e + Y, f, m, o);
    try { this._room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings, surface, wsu, wsv, opt); } finally { this.box = box0; }
  }
  _room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings, surface, wsu, wsv, opt) {
    const Y = this.Y, ext = opt.ext || [], H = opt.h ?? CEIL;
    this.floorZones.push({ x0, z0, x1, z1, surface, name, lv: this.lv });
    // floor & ceiling
    const fl = new THREE.BoxGeometry(x1 - x0, 0.05, z1 - z0).translate((x0 + x1) / 2, -0.025 + Y, (z0 + z1) / 2);
    this.addStatic(fl, floorMat, { su: 1 / floorScale });
    if (opt.ceil !== false) this.box(x0, H, z0, x1, H + 0.08, z1, opt.ceilMat || this.M.ceil, { su: 0.5 });
    const walls = {
      n: { a0: x0, a1: x1, fixed: z0, inward: 1, along: 'x' },
      s: { a0: x0, a1: x1, fixed: z1, inward: -1, along: 'x' },
      w: { a0: z0, a1: z1, fixed: x0, inward: 1, along: 'z' },
      e: { a0: z0, a1: z1, fixed: x1, inward: -1, along: 'z' },
    };
    for (const side in walls) {
      const W = walls[side]; const ops = (openings[side] || []).slice().sort((a, b) => a.c - b.c);
      const f0 = W.fixed, f1 = W.fixed + W.inward * WT;
      const seg = (a0, a1, y0, y1, collide) => {
        if (a1 - a0 < 0.001 || y1 - y0 < 0.001) return;
        if (W.along === 'x') { this.box(a0, y0, Math.min(f0, f1), a1, y1, Math.max(f0, f1), wallMat, { su: wsu, sv: wsv }); if (collide) this.collide(a0, f0, a1, f1); }
        else { this.box(Math.min(f0, f1), y0, a0, Math.max(f0, f1), y1, a1, wallMat, { su: wsu, sv: wsv }); if (collide) this.collide(f0, a0, f1, a1); }
        if (ext.includes(side)) { // weatherboard on the outside face
          const e0 = f0 - W.inward * 0.055, ya = y0 <= 0.001 ? -0.35 : y0, yb = y1 >= H - 0.001 ? (opt.extTop ?? H + 0.25) : y1;
          const xa = a0 - (a0 <= W.a0 + 0.001 ? 0.055 : 0), xb = a1 + (a1 >= W.a1 - 0.001 ? 0.055 : 0);
          if (W.along === 'x') this.box(xa, ya, Math.min(f0, e0), xb, yb, Math.max(f0, e0), this.M.siding, { su: 1 });
          else this.box(Math.min(f0, e0), ya, xa, Math.max(f0, e0), yb, xb, this.M.siding, { su: 1 });
        }
      };
      // trim strip along the inner face
      const trim = (a0, a1, y0, y1, depth) => {
        if (a1 - a0 < 0.01) return; const i0 = f1, i1 = f1 + W.inward * depth;
        if (W.along === 'x') this.box(a0, y0, Math.min(i0, i1), a1, y1, Math.max(i0, i1), this.M.paint, { su: 1 });
        else this.box(Math.min(i0, i1), y0, a0, Math.max(i0, i1), y1, a1, this.M.paint, { su: 1 });
      };
      let a = W.a0; const baseRuns = [];
      for (const o of ops) {
        const b0 = o.c - o.w / 2, b1 = o.c + o.w / 2;
        seg(a, b0, 0, H, true); baseRuns.push([a, b0]);
        const top = o.top ?? 2.1;
        if (o.type === 'door') { seg(b0, b1, top, H, false); }
        else { const sill = o.sill ?? 0.9; seg(b0, b1, 0, sill, true); seg(b0, b1, top, H, false); baseRuns.push([b0, b1]); this.window(W, o, f0, sill, top, opt.frameMat); }
        // casing around the opening on this side
        const cw = 0.075, cd = 0.022;
        if (opt.trim !== false) { trim(b0 - cw, b0, 0, top + cw, cd); trim(b1, b1 + cw, 0, top + cw, cd); trim(b0 - cw, b1 + cw, top, top + cw, cd); }
        // jamb lining inside the opening
        if (opt.trim === false) { a = b1; continue; }
        if (W.along === 'x') { this.box(b0, 0, Math.min(f0, f1), b0 + 0.02, top, Math.max(f0, f1), this.M.paint); this.box(b1 - 0.02, 0, Math.min(f0, f1), b1, top, Math.max(f0, f1), this.M.paint); }
        else { this.box(Math.min(f0, f1), 0, b0, Math.max(f0, f1), top, b0 + 0.02, this.M.paint); this.box(Math.min(f0, f1), 0, b1 - 0.02, Math.max(f0, f1), top, b1, this.M.paint); }
        a = b1;
      }
      seg(a, W.a1, 0, H, true); baseRuns.push([a, W.a1]);
      // baseboard and crown moulding
      if (opt.trim !== false) { for (const [r0, r1] of baseRuns) trim(r0, r1, 0, 0.13, 0.018); trim(W.a0, W.a1, H - 0.09, H, 0.03); }
    }
  }

  window(W, o, f0, sill, top, frameMat) {
    this.windows.push({ W, o, sill: sill + this.Y, top: top + this.Y, lv: this.lv });
    const M = this.M, b0 = o.c - o.w / 2, b1 = o.c + o.w / 2, mid = W.fixed; // glass sits in the wall plane
    const g = new THREE.Group(); g.position.y = this.Y; this.scene.add(g);
    const along = W.along === 'x';
    const place = (m, a, y, d, sa, sy, sd) => { if (along) { m.position.set(a, y, d); m.scale.set(sa, sy, sd); } else { m.position.set(d, y, a); m.scale.set(sd, sy, sa); } };
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const fr = (a, y, sa, sy, depth = 0.09) => { const m = new THREE.Mesh(unit, frameMat || M.paint); place(m, a, y, mid, sa, sy, depth); m.castShadow = true; m.receiveShadow = true; g.add(m); };
    fr(b0 + 0.03, (sill + top) / 2, 0.06, top - sill); fr(b1 - 0.03, (sill + top) / 2, 0.06, top - sill);
    fr(o.c, top - 0.03, o.w, 0.06); fr(o.c, sill + 0.03, o.w, 0.06); fr(o.c, (sill + top) / 2, o.w, 0.04, 0.05); fr(o.c, (sill + top) / 2, 0.035, top - sill, 0.05);
    // sill board on the inside
    const sb = new THREE.Mesh(unit, M.paint); place(sb, o.c, sill - 0.015, mid + W.inward * 0.11, o.w + 0.2, 0.03, 0.16); sb.receiveShadow = true; g.add(sb);
    const pane = (mat, off) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w - 0.1, top - sill - 0.1), mat);
      const d = mid + W.inward * off, y = (sill + top) / 2;
      if (along) m.position.set(o.c, y, d); else { m.position.set(d, y, o.c); m.rotation.y = Math.PI / 2; }
      g.add(m); return m;
    };
    pane(M.glass, 0);
    pane(this.rainMat || (this.rainMat = new THREE.MeshBasicMaterial({ map: T.rainStreaks(), transparent: true, opacity: 0.3, depthWrite: false, color: 0x9aa8bb, side: THREE.DoubleSide })), 0.004);
  }

  // ---------- doors ----------
  door({ x, z, axis, w = 0.86, hinge = -1, swing = 1, open = 0, locked = false, mat, label = 'door', onLocked, y = this.Y }) {
    const M = this.M; const pivot = new THREE.Group();
    const hingeA = (axis === 'x' ? x : z) + hinge * (w / 2);
    if (axis === 'x') pivot.position.set(hingeA, y, z); else pivot.position.set(x, y, hingeA);
    let base; if (axis === 'x') base = hinge < 0 ? 0 : Math.PI; else base = hinge < 0 ? -Math.PI / 2 : Math.PI / 2;
    const leaf = new THREE.Group(); pivot.add(leaf);
    const pw = w - 0.03, ph = 2.06;
    const panel = this.mesh(new RoundedBoxGeometry(pw, ph, 0.042, 2, 0.008), mat || M.paint, pw / 2 + 0.012, ph / 2 + 0.01, 0, { parent: leaf });
    // raised panels on both faces
    for (const s of [-1, 1]) for (const [py, phh] of [[0.55, 0.75], [1.5, 0.85]]) {
      const rp = this.mesh(new RoundedBoxGeometry(pw * 0.36, phh, 0.012, 2, 0.004), mat || M.paint, 0, py, s * 0.024, { parent: leaf });
      rp.position.x = pw / 2 + 0.012 - pw * 0.21; const rp2 = rp.clone(); rp2.position.x = pw / 2 + 0.012 + pw * 0.21; leaf.add(rp2);
    }
    for (const s of [-1, 1]) { const k = this.mesh(new THREE.SphereGeometry(0.028, 16, 12), M.brass, pw - 0.06, 1.0, s * 0.055, { parent: leaf }); const st = this.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05), M.brass, pw - 0.06, 1.0, s * 0.03, { parent: leaf }); st.rotation.x = Math.PI / 2; }
    this.scene.add(pivot);
    const col = axis === 'x' ? this.collide(x - w / 2, z - 0.06, x + w / 2, z + 0.06) : this.collide(x - 0.06, z - w / 2, x + 0.06, z + w / 2);
    const d = { pivot, base, swing, amt: open, target: open, locked, col, label, w, onLocked, pos: new THREE.Vector3(x, y + 1.0, z), slam: false };
    d.update = (dt) => {
      const sp = d.slam ? 6 : 1.4;
      d.amt += Math.sign(d.target - d.amt) * Math.min(Math.abs(d.target - d.amt), dt * sp);
      pivot.rotation.y = base + swing * d.amt * 1.55;
      col.on = d.amt < 0.08;
    };
    d.update(0);
    this.interact(leaf, {
      prompt: () => d.locked ? `Try the ${label}` : (d.target > 0.5 ? 'Close' : 'Open'),
      act: (game) => {
        if (d.locked) { game.sound.click(d.pos); game.sound.creak(d.pos, 0.3, 0.25); if (d.onLocked) d.onLocked(game); return; }
        d.slam = false; d.target = d.target > 0.5 ? 0 : 1; game.sound.door(d.pos, d.target > 0.5);
      },
    });
    this.doors.push(d);
    return d;
  }

  // ---------- soft furnishings ----------
  // A dust sheet draped over a shape given by heightFn(lx, lz) -> top height (0 outside footprint)
  drape(cx, cz, w, d, heightFn, rotY = 0, seed = 1) {
    const hang = 1.0, seg = 56;
    const geo = new THREE.PlaneGeometry(w + hang * 2, d + hang * 2, seg, seg); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position; const hw = w / 2, hd = d / 2;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i);
      const cxl = Math.max(-hw, Math.min(hw, x)), czl = Math.max(-hd, Math.min(hd, z));
      const out = Math.hypot(x - cxl, z - czl);
      const top = heightFn(cxl, czl);
      const wr = Math.sin(x * 9 + seed) * Math.sin(z * 7 + seed * 2) * 0.012 + Math.sin((x + z) * 23 + seed) * 0.004;
      let y;
      if (out < 0.0001) y = top + 0.012 + wr;
      else {
        const fall = Math.min(out, top); y = Math.max(0.006, top - fall) + 0.01;
        const spread = 0.03 + Math.max(0, out - top) * 0.6 + fall * 0.06;
        const ux = (x - cxl) / out, uz = (z - czl) / out;
        const ripple = 1 + Math.sin((x + z) * 11 + seed) * 0.12; x = cxl + ux * spread * ripple; z = czl + uz * spread * ripple;
        y += wr * 3 * (fall / (top + 0.01));
      }
      p.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.M.sheet); m.position.set(cx, 0, cz); m.rotation.y = rotY; m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m); this.present.push(m);
    return m;
  }
  movingBoxes(x, z, n, rot = 0) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; this.scene.add(g);
    let y = 0; for (let i = 0; i < n; i++) { const s = 0.4 + Math.random() * 0.15; const m = this.mesh(new RoundedBoxGeometry(s * 1.2, s * 0.8, s, 2, 0.01), this.M.box, (Math.random() - 0.5) * 0.08, y + s * 0.4, (Math.random() - 0.5) * 0.08, { parent: g }); m.rotation.y = (Math.random() - 0.5) * 0.3; y += s * 0.8; }
    this.present.push(g);
    this.collide(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    return g;
  }
  frame(x, y, z, w, h, rotY, mat, frameMat) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; this.scene.add(g);
    this.mesh(new RoundedBoxGeometry(w + 0.06, h + 0.06, 0.025, 2, 0.006), frameMat || this.M.dark, 0, 0, 0, { parent: g });
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); pic.position.z = 0.0135; g.add(pic);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.02, depthWrite: false })); gl.position.z = 0.016; g.add(gl);
    return g;
  }

  // =================================================================
  build() {
    const M = this.M;
    // ---- rooms ----
    const X = (...ext) => ({ ext, extTop: 3.02 }), W = 1 / 1.35, WV = 1 / CEIL;
    this.room('kitchen', 0, 0, 5, 5, M.kitchenW, M.vinyl, 1, {
      n: [{ c: 2.5, w: 1.2, type: 'window' }], w: [{ c: 3.2, w: 1.0, type: 'window' }],
      s: [{ c: 1.0, w: 0.82, type: 'door' }, { c: 3.0, w: 0.9, type: 'door' }], e: [{ c: 2.5, w: 1.0, type: 'door' }],
    }, 'vinyl', W, WV, X('n', 'w'));
    this.room('living', 5, 0, 14, 5, M.living, M.wood, 2, {
      n: [{ c: 7.5, w: 1.25, type: 'window' }, { c: 10.0, w: 0.9, type: 'door' }, { c: 11.3, w: 1.25, type: 'window' }],
      w: [{ c: 2.5, w: 1.0, type: 'door' }], s: [{ c: 9.5, w: 1.6, type: 'door' }],
    }, 'wood', W, WV, X('n', 'e'));
    this.room('hall', 0, 5, 14, 7, M.hall, M.wood, 2, {
      n: [{ c: 3.0, w: 0.9, type: 'door' }, { c: 9.5, w: 1.6, type: 'door' }],
      s: [{ c: 2.0, w: 0.86, type: 'door' }, { c: 6.5, w: 0.86, type: 'door' }, { c: 11.5, w: 0.86, type: 'door' }],
      w: [{ c: 6.0, w: 0.86, type: 'door' }], e: [{ c: 6.0, w: 0.96, type: 'door', top: 2.15 }],
    }, 'wood', W, WV, X('e'));
    this.room('bath', 0, 7, 4, 12, M.tile, M.bathFloor, 0.6, { n: [{ c: 2.0, w: 0.86, type: 'door' }], s: [{ c: 2.4, w: 0.7, type: 'window', sill: 1.35, top: 2.0 }] }, 'tile', 1 / 0.9, 1 / 0.9, X('w', 's'));
    this.room('child', 4, 7, 9, 12, M.child, M.wood, 2, { n: [{ c: 6.5, w: 0.86, type: 'door' }], s: [{ c: 6.8, w: 1.2, type: 'window' }] }, 'wood', W, WV, X('s'));
    this.room('parents', 9, 7, 14, 12, M.parents, M.wood, 2, { n: [{ c: 11.5, w: 0.86, type: 'door' }], s: [{ c: 11.0, w: 1.2, type: 'window' }], e: [{ c: 11.0, w: 0.9, type: 'window' }] }, 'wood', W, WV, X('s', 'e'));
    this.room('nursery', -4, 4, 0, 8, M.nursery, M.wood, 2, { e: [{ c: 6.0, w: 0.86, type: 'door' }], w: [{ c: 6.0, w: 0.9, type: 'window' }] }, 'wood', W, WV, { ext: ['n', 'w', 's'], extTop: 2.88 });

    this.kitchen(); this.living(); this.hall(); this.bath(); this.childRoom(); this.parentsRoom(); this.nursery();
    this.outside();
    addDetails(this);
    buildAreas(this);
    for (const [x, z] of [[2.5, 2.5], [3.5, 6.0], [10.5, 6.0], [2.0, 9.6], [6.5, 9.6], [9.6, 2.5], [11.5, 9.6], [-2.0, 6.0]]) this.fixtures.push({ pos: new THREE.Vector3(x, 2.3, z), lv: 0, color: 0xffcf9a, power: 5, range: 8, needsPower: true });

    // ---- doors ----
    const D = this.refs;
    D.bathDoor = this.door({ x: 2.0, z: 7.0, axis: 'x', hinge: -1, swing: -1, open: 0.55, label: 'bathroom door' });
    D.childDoor = this.door({ x: 6.5, z: 7.0, axis: 'x', hinge: 1, swing: 1, open: 0.0, label: 'bedroom door' });
    D.parentsDoor = this.door({ x: 11.5, z: 7.0, axis: 'x', hinge: -1, swing: -1, open: 0.8, label: 'bedroom door' });
    D.nurseryDoor = this.door({ x: 0, z: 6.0, axis: 'z', hinge: -1, swing: -1, open: 0, locked: true, label: 'small door', mat: M.paintGreen,
      onLocked: g => g.say(g.state.hasKey ? '' : (g.state.phoned ? 'Locked. It said the key was in the music box.' : 'Locked. You don\'t remember this door.')) });
    // the basement door in the kitchen (darkness behind it) and the back door to the garden
    { const v = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 2.1), new THREE.MeshBasicMaterial({ color: 0x000000 })); v.position.set(1.0, 1.05, 4.995); v.rotation.y = Math.PI; this.scene.add(v); }
    D.basementDoor = this.door({ x: 1.0, z: 4.955, axis: 'x', w: 0.8, hinge: -1, swing: -1, open: 0, label: 'basement door', mat: M.paint });
    D.basementDoor.col.on = false; D.basementDoor.update = function () {}; // opened by script
    D.backDoor = this.door({ x: 10.0, z: 0.0, axis: 'x', w: 0.86, hinge: 1, swing: 1, open: 0, locked: true, label: 'back door', mat: M.oak, onLocked: g => g.story.backDoor() });
    D.frontDoor = this.door({ x: 14, z: 6.0, axis: 'z', w: 0.96, hinge: -1, swing: 1, open: 0, locked: true, label: 'front door', mat: M.oak,
      onLocked: g => g.frontDoorLocked() });
  }

  kitchen() {
    const M = this.M;
    // base cabinets along the north wall with countertop
    this.box(0.07, 0, 0.07, 4.0, 0.86, 0.66, M.paintGreen, { su: 1 });
    this.box(0.05, 0.86, 0.05, 4.05, 0.9, 0.7, M.counter);
    this.box(0.07, 0, 0.6, 4.0, 0.1, 0.62, M.black);
    for (let x = 0.12; x < 3.9; x += 0.62) { this.box(x, 0.14, 0.66, x + 0.58, 0.8, 0.68, M.paintGreen); this.box(x + 0.5, 0.6, 0.68, x + 0.52, 0.72, 0.7, M.steel); }
    this.collide(0.07, 0.07, 4.05, 0.7);
    // sink
    this.box(2.1, 0.88, 0.15, 2.9, 0.905, 0.6, M.steel);
    this.box(2.18, 0.7, 0.2, 2.82, 0.89, 0.55, M.black);
    const fa = this.mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.3), M.steel, 2.5, 1.05, 0.15); const sp = this.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2), M.steel, 2.5, 1.19, 0.25); sp.rotation.x = Math.PI / 2;
    // upper cabinets either side of the window
    this.box(0.07, 1.45, 0.07, 1.7, 2.2, 0.42, M.paintGreen); this.box(3.3, 1.45, 0.07, 4.0, 2.2, 0.42, M.paintGreen);
    for (const [a, b] of [[0.1, 0.85], [0.9, 1.67], [3.33, 3.97]]) this.box(a, 1.48, 0.42, b, 2.17, 0.44, M.paintGreen);
    // old stove on the west wall
    this.box(0.07, 0, 1.0, 0.72, 0.9, 1.75, M.porcelain); this.box(0.07, 0.9, 1.0, 0.72, 0.93, 1.75, M.black);
    for (const [zz, xx] of [[1.18, 0.25], [1.55, 0.25], [1.18, 0.52], [1.55, 0.52]]) this.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.015, 20), M.steel, xx, 0.94, zz);
    this.box(0.72, 0.15, 1.05, 0.74, 0.7, 1.7, M.black); this.box(0.07, 0.9, 1.0, 0.15, 1.15, 1.75, M.porcelain);
    this.collide(0.07, 1.0, 0.75, 1.75);
    // fridge in the corner
    this.rbox(4.6, 0.9, 0.45, 0.68, 1.8, 0.7, M.fridge || (M.fridge = T.paintedWood(64, [226, 224, 214])), 0.06); this.box(4.25, 1.1, 0.8, 4.28, 1.5, 0.83, M.steel);
    this.collide(4.25, 0.08, 4.95, 0.82);
    // table and chairs (one knocked over)
    const tx = 2.4, tz = 2.9;
    this.box(tx - 0.65, 0.72, tz - 0.42, tx + 0.65, 0.76, tz + 0.42, M.oak);
    for (const [dx, dz] of [[-0.6, -0.37], [0.6, -0.37], [-0.6, 0.37], [0.6, 0.37]]) this.box(tx + dx - 0.025, 0, tz + dz - 0.025, tx + dx + 0.025, 0.72, tz + dz + 0.025, M.oak);
    this.collide(tx - 0.65, tz - 0.42, tx + 0.65, tz + 0.42);
    this.chair(tx - 0.3, tz - 0.65, 0); this.chair(tx + 0.3, tz + 0.65, Math.PI);
    const fallen = this.chair(tx + 0.95, tz + 0.2, -Math.PI / 2, true); fallen.rotation.z = Math.PI / 2; fallen.position.y = 0.21;
    // calendar
    this.refs.calendar = this.frame(4.925, 1.55, 4.1, 0.26, 0.36, -Math.PI / 2, T.calendar(), M.paint); this.refs.calendar.children[0].visible = false;
    // height marks on the wall next to the doorway into the hall
    const hm = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 2.1), T.heightMarks(this.name)); hm.position.set(3.68, 1.05, 4.926); hm.rotation.y = Math.PI; this.scene.add(hm);
    this.refs.heightMarks = hm;
    // radiator under west window
    for (let i = 0; i < 9; i++) this.rbox(0.13, 0.42, 2.85 + i * 0.08, 0.08, 0.6, 0.05, M.paint, 0.02);
    this.movingBoxes(3.9, 4.3, 2, 0.4);
  }
  chair(x, z, rot, free) {
    const M = this.M, g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; this.scene.add(g);
    this.mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), M.oak, 0, 0.45, 0, { parent: g });
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) this.mesh(new THREE.BoxGeometry(0.035, 0.45, 0.035), M.oak, dx, 0.225, dz, { parent: g });
    for (const dx of [-0.18, 0.18]) this.mesh(new THREE.BoxGeometry(0.035, 0.5, 0.035), M.oak, dx, 0.7, -0.19, { parent: g });
    this.mesh(new THREE.BoxGeometry(0.4, 0.12, 0.025), M.oak, 0, 0.88, -0.19, { parent: g });
    this.mesh(new THREE.BoxGeometry(0.4, 0.06, 0.025), M.oak, 0, 0.68, -0.19, { parent: g });
    if (!free) this.collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
    return g;
  }

  living() {
    const M = this.M;
    // fireplace on the east wall
    this.box(13.45, 0, 1.5, 13.93, 1.18, 3.5, M.brick, { su: 1 / 1.2 });
    this.box(13.65, 1.18, 1.8, 13.93, CEIL, 3.2, M.brick, { su: 1 / 1.2 });
    this.box(13.5, 0.02, 2.05, 13.93, 0.8, 2.95, M.black);
    this.box(13.3, 1.18, 1.35, 13.95, 1.26, 3.65, M.dark);
    this.box(12.9, 0, 1.6, 13.45, 0.04, 3.4, new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.7 }));
    // ash and a log in the firebox
    const log = this.mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 10), M.dark, 13.7, 0.1, 2.5); log.rotation.x = Math.PI / 2;
    this.collide(13.3, 1.5, 13.95, 3.5);
    // things on the mantle
    const clock = this.mesh(new RoundedBoxGeometry(0.22, 0.28, 0.1, 2, 0.02), M.dark, 13.6, 1.4, 1.75);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshStandardMaterial({ color: 0xe8dfc8, roughness: 0.5 })); face.position.set(13.487, 1.43, 1.75); face.rotation.y = -Math.PI / 2; this.scene.add(face);
    for (const z of [3.2, 3.42]) { this.mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.16, 12), M.brass, 13.6, 1.34, z); this.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xe8e0cc }), 13.6, 1.48, z); }
    const photo = this.frame(13.62, 1.42, 2.55, 0.32, 0.24, -Math.PI / 2, T.familyPhoto(), M.brass);
    photo.rotation.x = 0; photo.rotation.z = 0; photo.rotateX(-0.15);
    this.refs.photo = photo;
    // sofa (covered) facing the fireplace
    const sofa = (lx, lz) => { const bw = 0.95, bl = 2.2; const ax = Math.abs(lz) > bl / 2 - 0.15; if (lx < -bw / 2 + 0.22) return 0.92; if (ax) return 0.65; return 0.48; };
    this.box(8.3, 0, 1.4, 9.25, 0.42, 3.6, M.dark); this.collide(8.3, 1.4, 9.3, 3.6);
    this.refs.sofaSheet = this.drape(8.78, 2.5, 0.95, 2.2, sofa, 0, 3);
    // the uncovered sofa as it was (seen in memories)
    const past = new THREE.Group(); this.scene.add(past); this.past.push(past);
    const sofaMat = T.fabric(46, [120, 80, 60]);
    this.mesh(new RoundedBoxGeometry(0.95, 0.46, 2.2, 3, 0.06), sofaMat, 8.78, 0.23, 2.5, { parent: past });
    this.mesh(new RoundedBoxGeometry(0.22, 0.5, 2.2, 3, 0.06), sofaMat, 8.42, 0.7, 2.5, { parent: past });
    for (const z of [1.47, 3.53]) this.mesh(new RoundedBoxGeometry(0.95, 0.24, 0.16, 3, 0.06), sofaMat, 8.78, 0.58, z, { parent: past });
    // armchair (covered)
    this.box(11.9, 0, 3.5, 12.7, 0.4, 4.3, M.dark); this.collide(11.85, 3.45, 12.75, 4.35);
    this.drape(12.3, 3.9, 0.8, 0.8, (lx, lz) => (lz > 0.25 ? 0.95 : Math.abs(lx) > 0.28 ? 0.62 : 0.45), 0, 7);
    // coffee table
    this.box(10.0, 0.4, 1.95, 11.1, 0.45, 3.05, M.dark);
    for (const [x, z] of [[10.05, 2.0], [11.05, 2.0], [10.05, 3.0], [11.05, 3.0]]) this.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.4, z + 0.025, M.dark);
    this.collide(10.0, 1.95, 11.1, 3.05);
    // rug
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.7), M.rug); rug.rotation.x = -Math.PI / 2; rug.position.set(10.9, 0.004, 2.5); rug.receiveShadow = true; this.scene.add(rug);
    this.floorZones.unshift({ x0: 9.1, z0: 1.15, x1: 12.7, z1: 3.85, surface: 'rug' });
    // CRT television on a low cabinet against the west wall
    this.box(5.07, 0, 3.55, 5.6, 0.55, 4.6, M.dark); this.collide(5.07, 3.5, 5.62, 4.62);
    this.rbox(5.36, 0.84, 4.07, 0.5, 0.56, 0.62, new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.5 }), 0.03);
    const tvC = document.createElement('canvas'); tvC.width = 128; tvC.height = 96; const tvT = new THREE.CanvasTexture(tvC); tvT.colorSpace = THREE.SRGBColorSpace;
    const tvMat = new THREE.MeshPhysicalMaterial({ color: 0x0e1210, roughness: 0.12, clearcoat: 1, emissive: 0xffffff, emissiveMap: tvT, emissiveIntensity: 0 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.33), tvMat); scr.position.set(5.615, 0.86, 4.07); scr.rotation.y = Math.PI / 2; this.scene.add(scr);
    const tvLight = new THREE.PointLight(0xaac0ff, 0, 5, 2); tvLight.position.set(5.9, 0.9, 4.07); this.scene.add(tvLight);
    this.refs.tv = { canvas: tvC, tex: tvT, mat: tvMat, light: tvLight, on: false, pos: new THREE.Vector3(5.7, 0.9, 4.07) };
    // bookshelf
    this.box(12.0, 0, 4.6, 13.4, 2.0, 4.93, M.dark); this.collide(12.0, 4.55, 13.4, 4.93);
    for (let sh = 0; sh < 5; sh++) {
      const y = 0.08 + sh * 0.39; let x = 12.05;
      while (x < 13.3) { const bw = 0.025 + Math.random() * 0.04, bh = 0.22 + Math.random() * 0.1; if (Math.random() < 0.12) { x += 0.08; continue; }
        const c = new THREE.Color().setHSL(Math.random(), 0.3, 0.12 + Math.random() * 0.15);
        const b = this.mesh(new THREE.BoxGeometry(bw, bh, 0.2), this.bookMat(c), x + bw / 2, y + bh / 2, 4.71); b.rotation.z = Math.random() < 0.1 ? 0.2 : 0; x += bw + 0.003; }
    }
    // floor lamp
    this.mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.03, 20), M.brass, 13.3, 0.015, 0.45);
    this.mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 8), M.brass, 13.3, 0.76, 0.45);
    this.mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.28, 24, 1, true), M.lampshade, 13.3, 1.55, 0.45);
    this.movingBoxes(6.2, 0.6, 3, 0.2); this.movingBoxes(7.0, 4.4, 2, -0.3);
    // the birthday that only exists in a memory
    const cakeG = new THREE.Group(); cakeG.position.set(10.55, 0.45, 2.5); this.scene.add(cakeG); this.past.push(cakeG);
    this.mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 32), new THREE.MeshStandardMaterial({ color: 0xf2e6d8, roughness: 0.6 }), 0, 0.06, 0, { parent: cakeG });
    this.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.01, 32), M.porcelain, 0, 0.005, 0, { parent: cakeG });
    const flames = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; this.mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x88aaff : 0xff99aa }), Math.cos(a) * 0.1, 0.15, Math.sin(a) * 0.1, { parent: cakeG }); const f = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd080 })); f.scale.y = 2; f.position.set(Math.cos(a) * 0.1, 0.195, Math.sin(a) * 0.1); cakeG.add(f); flames.push(f); }
    const cl = new THREE.PointLight(0xffa040, 0, 6, 2); cl.position.set(0, 0.35, 0); cakeG.add(cl);
    this.refs.cake = { group: cakeG, light: cl, flames };
  }
  bookMat(c) { this._bm = this._bm || []; if (this._bm.length > 12) return this._bm[(Math.random() * this._bm.length) | 0]; const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }); this._bm.push(m); return m; }

  hall() {
    const M = this.M;
    const run = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 0.9), M.runner); run.rotation.x = -Math.PI / 2; run.position.set(7.2, 0.004, 6.0); run.receiveShadow = true; this.scene.add(run);
    this.floorZones.unshift({ x0: 1.45, z0: 5.55, x1: 12.95, z1: 6.45, surface: 'rug' });
    // side table with the telephone and the realtor's note
    this.box(12.3, 0.78, 5.08, 13.3, 0.82, 5.48, M.dark);
    for (const x of [12.34, 13.26]) for (const z of [5.12, 5.44]) this.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.78, z + 0.02, M.dark);
    this.collide(12.3, 5.07, 13.3, 5.5);
    const phone = new THREE.Group(); phone.position.set(12.55, 0.82, 5.28); this.scene.add(phone);
    const pm = new THREE.MeshPhysicalMaterial({ color: 0x1a1412, roughness: 0.25, clearcoat: 0.8 });
    this.mesh(new RoundedBoxGeometry(0.2, 0.09, 0.22, 3, 0.03), pm, 0, 0.045, 0, { parent: phone });
    const dial = this.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 24), new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.4 }), 0, 0.075, 0.04, { parent: phone }); dial.rotation.x = -0.5;
    const handset = new THREE.Group(); handset.position.set(0, 0.11, -0.02); phone.add(handset);
    this.mesh(new RoundedBoxGeometry(0.22, 0.035, 0.05, 2, 0.015), pm, 0, 0, 0, { parent: handset });
    for (const x of [-0.1, 0.1]) this.mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.04, 16), pm, x, -0.01, 0, { parent: handset });
    this.refs.phone = { group: phone, handset, pos: new THREE.Vector3(12.55, 0.9, 5.28) };
    const note = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), T.notePaper(['Hi! Power is off until', 'the sale on Monday.', 'Please walk through and take', 'anything you want to keep.', 'The little room at the end of', 'the hall was locked when we', 'got here. Key may be in the', 'main bedroom.   - Dana']));
    note.rotation.x = -Math.PI / 2; note.rotation.z = 0.2; note.position.set(12.95, 0.822, 5.28); this.scene.add(note);
    this.refs.note = note;
    // coat rack by the front door
    this.mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.8, 10), M.dark, 13.6, 0.9, 6.72);
    this.mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.03, 16), M.dark, 13.6, 0.015, 6.72);
    const coat = this.mesh(new THREE.CylinderGeometry(0.08, 0.2, 0.9, 12, 1, true), T.fabric(47, [50, 45, 40]), 13.6, 1.2, 6.72); coat.material.side = THREE.DoubleSide;
    this.collide(13.4, 6.5, 13.8, 6.93);
    // photographs along the hall (one hangs crooked, one is missing)
    const ph = T.familyPhoto();
    this.frame(4.3, 1.6, 6.925, 0.3, 0.4, Math.PI, ph).rotation.z = 0.06;
    this.frame(8.7, 1.55, 6.925, 0.45, 0.3, Math.PI, ph);
    // radiator
    for (let i = 0; i < 12; i++) this.rbox(5.4 + i * 0.08, 0.42, 5.13, 0.05, 0.6, 0.08, M.paint, 0.02);
    this.collide(5.35, 5.07, 6.35, 5.2);
  }

  bath() {
    const M = this.M;
    // tub
    this.rbox(0.95, 0.29, 11.55, 1.75, 0.58, 0.72, M.porcelain, 0.08);
    this.box(0.2, 0.42, 11.3, 1.7, 0.585, 11.8, new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 0.3 }));
    this.collide(0.07, 11.15, 1.85, 11.93);
    // toilet
    this.rbox(3.45, 0.2, 11.62, 0.38, 0.4, 0.5, M.porcelain, 0.1); this.rbox(3.45, 0.62, 11.85, 0.42, 0.42, 0.16, M.porcelain, 0.03);
    this.collide(3.2, 11.35, 3.7, 11.93);
    // pedestal sink and mirror on the west wall
    this.mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.78, 16), M.porcelain, 0.3, 0.39, 8.7);
    this.rbox(0.3, 0.82, 8.7, 0.45, 0.12, 0.55, M.porcelain, 0.04);
    this.mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.16), M.steel, 0.13, 0.95, 8.7);
    this.collide(0.07, 8.42, 0.55, 8.98);
    const mirror = new Reflector(new THREE.PlaneGeometry(0.55, 0.72), { textureWidth: 768, textureHeight: 1024, color: 0x9a9a92, clipBias: 0.003 });
    mirror.position.set(0.1, 1.58, 8.7); mirror.rotation.y = Math.PI / 2; this.scene.add(mirror);
    this.box(0.07, 1.18, 8.38, 0.095, 1.98, 9.02, M.paint);
    this.refs.mirror = mirror;
    // shower curtain rail and a curtain half drawn
    this.mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.8), M.steel, 0.95, 2.0, 11.2).rotation.z = Math.PI / 2;
    const cg = new THREE.PlaneGeometry(0.9, 1.5, 30, 1); const cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 22) * 0.04); cg.computeVertexNormals();
    const cur = new THREE.Mesh(cg, T.fabric(48, [200, 210, 200])); cur.material.side = THREE.DoubleSide; cur.position.set(0.55, 1.25, 11.2); cur.castShadow = true; this.scene.add(cur);
  }

  childRoom() {
    const M = this.M;
    // bunk bed against the west wall (x 4.07..5.07, z 9.0..11.0)
    const x0 = 4.08, x1 = 5.05, z0 = 9.0, z1 = 11.0;
    for (const x of [x0 + 0.03, x1 - 0.03]) for (const z of [z0 + 0.03, z1 - 0.03]) this.box(x - 0.03, 0, z - 0.03, x + 0.03, 1.75, z + 0.03, M.paintBlue);
    for (const y of [0.36, 1.2]) { this.box(x0, y, z0, x1, y + 0.05, z1, M.paintBlue); this.rbox((x0 + x1) / 2, y + 0.125, (z0 + z1) / 2, x1 - x0 - 0.08, 0.15, z1 - z0 - 0.08, M.mattress, 0.05, { su: 2 }); }
    this.mesh(new RoundedBoxGeometry(0.55, 0.06, 0.45, 2, 0.025), M.blanket, (x0 + x1) / 2 - 0.1, 1.42, 10.65).rotation.y = 0.15;
    for (const y of [0.55, 1.42, 1.6]) this.box(x1 - 0.06, y, z0, x1, y + 0.06, z1 - 0.5, M.paintBlue);
    for (let i = 0; i < 5; i++) this.box(x1 - 0.05, 0.4 + i * 0.27, z1 - 0.42, x1 + 0.01, 0.43 + i * 0.27, z1 - 0.08, M.paintBlue);
    this.collide(x0, z0, x1 + 0.02, z1);
    // blankets & pillows: the bottom bunk is made up, neatly, the top bunk is bare
    const bl = this.mesh(new RoundedBoxGeometry(0.92, 0.05, 1.5, 2, 0.02), M.blanketBlue, (x0 + x1) / 2, 0.63, 10.2);
    const pil = this.mesh(new RoundedBoxGeometry(0.55, 0.1, 0.32, 3, 0.04), M.mattress, (x0 + x1) / 2, 0.66, 9.25);
    this.refs.bunk = { x: (x0 + x1) / 2, z: 10.0, blanket: bl };
    // dark space under the bed
    this.box(x0 + 0.05, 0.0, z0 + 0.05, x1 - 0.05, 0.005, z1 - 0.05, new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 1 }));
    // desk with the drawing above it
    this.box(8.4, 0.7, 8.0, 8.93, 0.74, 9.2, M.oak); for (const z of [8.03, 9.17]) this.box(8.42, 0, z - 0.02, 8.9, 0.7, z + 0.02, M.oak);
    this.collide(8.38, 7.98, 8.93, 9.22);
    this.chair(8.05, 8.6, Math.PI / 2);
    const drawing = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.315), T.crayonDrawing(this.name)); drawing.position.set(8.925, 1.3, 8.6); drawing.rotation.y = -Math.PI / 2; drawing.rotation.z = 0.04; this.scene.add(drawing);
    this.refs.drawing = drawing;
    // toy chest and toys
    this.box(7.3, 0, 11.4, 8.3, 0.5, 11.93, M.paintBlue); this.collide(7.3, 11.4, 8.3, 11.93);
    const blockMats = [0xb03a2e, 0x2e6cb0, 0xd8b030, 0x3a9a4a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    for (let i = 0; i < 7; i++) { const b = this.mesh(new RoundedBoxGeometry(0.07, 0.07, 0.07, 2, 0.008), blockMats[i % 4], 6.2 + Math.random() * 0.6, 0.035, 10.2 + Math.random() * 0.6); b.rotation.y = Math.random() * 3; }
    // a teddy bear sitting against the wall, facing the bed
    const bear = new THREE.Group(); bear.position.set(6.0, 0, 11.75); bear.rotation.y = Math.PI + 0.6; this.scene.add(bear);
    const fur = photo(T.fabric(49, [120, 86, 56]), 'curly_teddy_natural', { uv: 0.4, color: false, normal: 1.5 });
    this.mesh(new THREE.SphereGeometry(0.11, 16, 12), fur, 0, 0.12, 0, { parent: bear }).scale.set(1, 1.15, 0.9);
    this.mesh(new THREE.SphereGeometry(0.08, 16, 12), fur, 0, 0.3, 0.02, { parent: bear });
    for (const s of [-1, 1]) { this.mesh(new THREE.SphereGeometry(0.03, 10, 8), fur, s * 0.06, 0.37, 0.02, { parent: bear }); this.mesh(new THREE.SphereGeometry(0.04, 10, 8), fur, s * 0.1, 0.06, 0.07, { parent: bear }); this.mesh(new THREE.SphereGeometry(0.012, 8, 6), M.black, s * 0.028, 0.32, 0.09, { parent: bear }); }
    this.refs.bear = bear;
    this.movingBoxes(7.9, 7.6, 2, 0.1);
  }

  parentsRoom() {
    const M = this.M;
    // bed against the east wall, covered in a sheet
    this.box(11.9, 0, 8.0, 13.93, 0.45, 9.6, M.dark); this.box(13.85, 0, 7.95, 13.93, 1.15, 9.65, M.dark);
    this.collide(11.85, 7.95, 13.93, 9.65);
    this.drape(12.88, 8.8, 2.0, 1.6, (lx, lz) => (lx > 0.85 ? 0.62 : 0.55 + Math.sin(lz * 3) * 0.02), 0, 11);
    // dresser with drawers against the west wall
    this.box(9.07, 0, 9.0, 9.55, 0.95, 10.4, M.oak); this.collide(9.07, 9.0, 9.6, 10.4);
    this.box(9.05, 0.95, 8.98, 9.58, 0.98, 10.42, M.dark);
    const drawers = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      const g = new THREE.Group(); g.position.set(9.56, 0.17 + r * 0.27, 9.37 + c * 0.66); this.scene.add(g);
      this.mesh(new THREE.BoxGeometry(0.03, 0.24, 0.62), M.oak, 0, 0, 0, { parent: g });
      this.mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), M.brass, 0.025, 0.02, 0, { parent: g });
      // drawer body (visible when pulled)
      this.mesh(new THREE.BoxGeometry(0.4, 0.18, 0.56), M.oak, -0.21, -0.01, 0, { parent: g });
      drawers.push(g);
    }
    const top = drawers[5]; this.refs.drawer = { group: top, open: 0, target: 0 };
    const keyG = new THREE.Group(); keyG.position.set(-0.15, 0.085, 0.08); top.add(keyG);
    this.mesh(new THREE.TorusGeometry(0.018, 0.005, 8, 16), M.brass, 0, 0, 0, { parent: keyG }).rotation.x = Math.PI / 2;
    this.mesh(new THREE.BoxGeometry(0.06, 0.005, 0.008), M.brass, 0.045, 0, 0, { parent: keyG });
    this.mesh(new THREE.BoxGeometry(0.012, 0.005, 0.016), M.brass, 0.07, 0, 0.008, { parent: keyG });
    keyG.visible = false; this.refs.key = keyG;
    const ribbon = this.mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 16), new THREE.MeshStandardMaterial({ color: 0xa02838, roughness: 0.8 }), -0.25, 0.085, -0.12, { parent: top }); ribbon.rotation.x = Math.PI / 2;
    // wardrobe, door ajar, darkness inside
    this.box(12.6, 0, 7.07, 13.93, 2.15, 7.68, M.dark); this.collide(12.6, 7.07, 13.93, 7.7);
    this.box(12.65, 0.05, 7.68, 13.25, 2.1, 7.7, M.black);
    const wd = new THREE.Group(); wd.position.set(12.62, 0, 7.7); wd.rotation.y = -0.5; this.scene.add(wd);
    this.mesh(new THREE.BoxGeometry(0.64, 2.06, 0.03), M.dark, 0.32, 1.08, 0.015, { parent: wd });
    this.refs.wardrobe = wd;
    // nightstand + lamp
    this.box(13.4, 0, 9.75, 13.9, 0.55, 10.2, M.dark); this.collide(13.4, 9.75, 13.9, 10.2);
    this.mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.2, 20, 1, true), M.lampshade, 13.65, 0.85, 9.97); this.mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 14), M.porcelain, 13.65, 0.65, 9.97);
    this.movingBoxes(10.0, 11.4, 3, 0.2);
  }

  nursery() {
    const M = this.M;
    // crib against the north wall
    const cx0 = -2.7, cx1 = -1.3, cz0 = 4.1, cz1 = 4.85;
    this.box(cx0, 0.3, cz0, cx1, 0.36, cz1, M.paint);
    for (const [x, z] of [[cx0, cz0], [cx1, cz0], [cx0, cz1], [cx1, cz1]]) this.box(x - 0.025, 0, z - 0.025, x + 0.025, 1.0, z + 0.025, M.paint);
    for (const z of [cz0, cz1]) { this.box(cx0, 0.95, z - 0.02, cx1, 1.0, z + 0.02, M.paint); for (let x = cx0 + 0.08; x < cx1; x += 0.09) this.box(x - 0.008, 0.36, z - 0.008, x + 0.008, 0.95, z + 0.008, M.paint); }
    for (const x of [cx0, cx1]) for (let z = cz0 + 0.08; z < cz1; z += 0.09) this.box(x - 0.008, 0.36, z - 0.008, x + 0.008, 0.95, z + 0.008, M.paint);
    this.box(cx0 + 0.03, 0.36, cz0 + 0.03, cx1 - 0.03, 0.45, cz1 - 0.03, M.mattress);
    this.collide(cx0 - 0.03, cz0 - 0.03, cx1 + 0.03, cz1 + 0.03);
    // a small blanket, folded back as if someone just got up
    this.mesh(new RoundedBoxGeometry(0.6, 0.04, 0.5, 2, 0.015), T.fabric(50, [220, 200, 150]), -1.7, 0.47, 4.47).rotation.y = 0.3;
    // mobile hanging above
    const mob = new THREE.Group(); mob.position.set(-2.0, 2.0, 4.47); this.scene.add(mob);
    this.mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.7), M.steel, 0, 0.35, 0, { parent: mob });
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const s = this.mesh(new THREE.CylinderGeometry(0.001, 0.001, 0.25), M.steel, Math.cos(a) * 0.22, -0.12, Math.sin(a) * 0.22, { parent: mob }); this.mesh(i % 2 ? new THREE.OctahedronGeometry(0.035) : new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: [0xe0c060, 0xb0c8e0, 0xe0a0a0][i % 3], roughness: 0.6 }), Math.cos(a) * 0.22, -0.26, Math.sin(a) * 0.22, { parent: mob }); }
    this.mesh(new THREE.TorusGeometry(0.22, 0.004, 6, 32), M.steel, 0, 0, 0, { parent: mob }).rotation.x = Math.PI / 2;
    this.refs.mobile = mob;
    // rocking chair facing the crib
    const rc = new THREE.Group(); rc.position.set(-3.0, 0, 6.9); rc.rotation.y = Math.PI * 0.82; this.scene.add(rc);
    const rcInner = new THREE.Group(); rc.add(rcInner);
    for (const s of [-1, 1]) { const r = this.mesh(new THREE.TorusGeometry(0.9, 0.02, 6, 24, 0.75), M.oak, s * 0.22, 0.9, 0, { parent: rcInner }); r.rotation.y = Math.PI / 2; r.rotation.z = -Math.PI / 2 - 0.375; }
    this.mesh(new THREE.BoxGeometry(0.5, 0.04, 0.48), M.oak, 0, 0.42, 0, { parent: rcInner });
    for (const [x, z] of [[-0.22, 0.2], [0.22, 0.2], [-0.22, -0.2], [0.22, -0.2]]) this.mesh(new THREE.BoxGeometry(0.035, 0.4, 0.035), M.oak, x, 0.22, z, { parent: rcInner });
    for (let i = 0; i < 6; i++) this.mesh(new THREE.BoxGeometry(0.025, 0.7, 0.02), M.oak, -0.2 + i * 0.08, 0.8, -0.24, { parent: rcInner }).rotation.x = -0.15;
    this.mesh(new THREE.BoxGeometry(0.5, 0.06, 0.04), M.oak, 0, 1.15, -0.29, { parent: rcInner });
    this.collide(-3.35, 6.55, -2.65, 7.25);
    this.refs.rocker = { group: rcInner, rock: 0, pos: new THREE.Vector3(-3.0, 0.5, 6.9) };
    // crayon on the south wall
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.9), T.nurseryScrawl(this.name)); sc.position.set(-2.0, 1.05, 7.927); sc.rotation.y = Math.PI; this.scene.add(sc);
    this.refs.scrawl = sc;
    // crayons scattered on the floor
    const cm = [0x9a1818, 0x8a1010, 0x6a0c0c].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    for (let i = 0; i < 6; i++) { const c = this.mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.08, 8), cm[i % 3], -2.6 + Math.random() * 1.2, 0.005, 7.3 + Math.random() * 0.5); c.rotation.z = Math.PI / 2; c.rotation.y = Math.random() * 3; }
  }

  outside() {
    // the night sky ring and the front fence line, seen through the windows
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 24, 48, 1, true), new THREE.MeshBasicMaterial({ map: T.nightBackdrop(), side: THREE.BackSide, color: 0x9aa4b4, fog: false }));
    ring.material.map.wrapS = THREE.RepeatWrapping; ring.material.map.repeat.x = 4;
    ring.position.set(5, 10, 6); this.scene.add(ring); this.refs.sky = ring;
    const fm = this.M.fence;
    for (let i = -10; i < 22; i += 0.4) this.box(i - 0.05, 0, 15.99, i + 0.05, 1.1, 16.02, fm);
    this.box(-10, 0.75, 15.95, 22, 0.85, 15.99, fm);
  }

  // which floor are we standing on?
  surfaceAt(x, z, lv = 0) { for (const f of this.floorZones) if ((f.lv || 0) === lv && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.surface; return lv === 0 ? 'grass' : 'wood'; }
  roomAt(x, z, lv = 0) { for (const f of this.floorZones) if (f.name && (f.lv || 0) === lv && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.name; return null; }
}
