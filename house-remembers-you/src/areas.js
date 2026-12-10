// The rest of the property: outside walls and roof, the attic, the basement,
// and the back garden with its shed.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { photo, coarse } from './photo.js';

const PI = Math.PI;
export const LEVEL_Y = { '-1': -2.8, '0': 0, '1': 2.86 };
// roof: ridge along x at z = 6, eaves overhang the north and south walls
const EAVE_Z0 = -0.45, EAVE_Z1 = 12.45, EAVE_Y = 2.8, RISE = 2.6, RIDGE_Z = 6;
const SLOPE = RISE / (RIDGE_Z - EAVE_Z0);
export const roofY = z => EAVE_Y + (RIDGE_Z - Math.abs(z - RIDGE_Z) - EAVE_Z0) * SLOPE;

// Materials the new areas need (created before the rooms are built)
export function areaMaterials(M) {
  M.siding = photo(T.paintedWood(65, [96, 92, 84]), 'weathered_plank_siding', { uv: 1 });
  M.roof = photo(T.darkWood(66, [60, 60, 62]), 'grey_roof_tiles', { uv: 1 });
  M.roofIn = photo(T.darkWood(67, [110, 80, 50]), 'roof_planks', { uv: 1 });
  M.atticFloor = photo(T.darkWood(68, [100, 80, 60]), 'old_planks_02', { uv: 1 });
  M.atticWall = photo(T.darkWood(69, [120, 95, 70]), 'raw_plank_wall', { uv: 1 });
  M.joist = photo(T.darkWood(70, [100, 78, 55]), 'old_planks_02', { uv: 1, tint: 0xb0a090 });
  M.concrete = photo(T.plaster(71, [120, 118, 112]), 'concrete_floor_worn_001', { uv: 1 });
  M.block = photo(T.plaster(72, [110, 108, 100]), 'concrete_block_wall', { uv: 1 });
  M.ground = photo(new THREE.MeshStandardMaterial({ color: 0x1c2416, roughness: 1 }), 'leafy_grass', { uv: 80, tint: 0x8a9a80 });
  M.path = photo(T.brick(73), 'worn_brick_path', { uv: 1 });
  M.mud = photo(T.plaster(74, [70, 52, 38]), 'brown_mud_leaves_01', { uv: 1 });
  M.bark = photo(T.darkWood(75, [50, 42, 36]), 'bark_willow', { uv: [0.7, 2.5] });
  M.shed = photo(T.darkWood(76, [80, 70, 60]), 'weathered_planks', { uv: 1 });
  M.shedDoor = photo(T.darkWood(77, [90, 60, 40]), 'rough_pine_door', { uv: 1 });
  M.rust = photo(T.metal([120, 100, 80], 103, 0.6), 'rusty_metal_02', { uv: 1 });
  M.fence = photo(T.darkWood(78, [70, 64, 56]), 'weathered_planks', { uv: 1, tint: 0xa8a098 });
}

let _bulb;
const glowBulb = () => { if (!_bulb) { _bulb = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.2, emissive: 0xffc070, emissiveIntensity: 0 }); _bulb.userData.glow = 3; } return _bulb; };
export function buildAreas(h) {
  exterior(h);
  attic(h);
  basement(h);
  garden(h);
  shed(h);
}

// ------------------------------------------------------------------ roof & gables
function exterior(h) {
  const M = h.M, S = h.scene;
  const L = Math.hypot(RIDGE_Z - EAVE_Z0, RISE), ang = Math.atan(SLOPE);
  // roof slabs (tiles outside) with a plank lining and rafters underneath (seen from the attic)
  for (const s of [-1, 1]) {
    const zc = RIDGE_Z + s * (RIDGE_Z - EAVE_Z0) / 2, yc = EAVE_Y + RISE / 2;
    const slab = (mat, off, thick, su) => {
      const g = new THREE.BoxGeometry(14.8, thick, L + 0.04);
      g.rotateX(s * ang); g.translate(7, yc + off * Math.cos(ang), zc - s * off * Math.sin(ang) * -1);
      h.addStatic(g, mat, { su });
    };
    slab(M.roof, 0.06, 0.08, 1);
    slab(M.roofIn, -0.09, 0.02, 1);
    for (let x = 0.15; x < 14; x += 0.6) { // rafters
      const g = new THREE.BoxGeometry(0.05, 0.14, L - 0.3); g.rotateX(s * ang); g.translate(x, yc - 0.17, zc); h.addStatic(g, M.atticWall, { su: 1 });
    }
  }
  h.box(-0.4, roofY(6) - 0.12, 5.9, 14.4, roofY(6) + 0.02, 6.1, M.atticWall); // ridge beam
  // gable ends: weatherboard outside, rough planks inside, a small window in the west one
  const gable = (x, dir, win) => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.05, 2.78); sh.lineTo(12.05, 2.78); sh.lineTo(12.05, roofY(12.05)); sh.lineTo(6, roofY(6) - 0.02); sh.lineTo(-0.05, roofY(-0.05)); sh.closePath();
    if (win) { const hole = new THREE.Path(); hole.moveTo(5.7, 3.5); hole.lineTo(6.3, 3.5); hole.lineTo(6.3, 4.2); hole.lineTo(5.7, 4.2); hole.closePath(); sh.holes.push(hole); }
    const make = (depth, off, mat) => {
      const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
      g.rotateY(-PI / 2); g.translate(x + off, 0, 0); // shape x -> world z
      h.addStatic(g, mat, { project: false }); // shape units are metres, so its UVs already are
    };
    // outside layer then inside layer
    if (dir < 0) { make(0.055, 0.0, M.siding); make(0.07, 0.07, M.atticWall); }
    else { make(0.07, 0.0, M.atticWall); make(0.055, 0.055, M.siding); }
    if (win) {
      const g = new THREE.Group(); g.position.set(x + 0.035, 0, 6); S.add(g);
      const fr = (y, z, sy, sz) => h.mesh(new THREE.BoxGeometry(0.16, sy, sz), M.paint, 0, y, z, { parent: g });
      fr(3.5, 0, 0.05, 0.64); fr(4.2, 0, 0.05, 0.64); fr(3.85, -0.3, 0.74, 0.05); fr(3.85, 0.3, 0.74, 0.05); fr(3.85, 0, 0.03, 0.6); fr(3.85, 0, 0.66, 0.03);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.7), M.glass); p.rotation.y = PI / 2; p.position.y = 3.85; g.add(p);
      const r = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.7), h.rainMat); r.rotation.y = PI / 2; r.position.set(0.004, 3.85, 0); g.add(r);
      h.atticWindow = { x: x + 0.07, y: 3.85, z: 6 };
    }
  };
  gable(0.0, -1, true); gable(14.0, 1, false);
  // chimney above the living-room fireplace
  h.box(13.35, 2.78, 2.0, 13.95, 5.3, 3.0, M.brick, { su: 1 / 1.2 });
  h.box(13.3, 5.3, 1.95, 14.0, 5.4, 3.05, M.block);
  // nursery: lean-to roof against the west gable
  {
    const len = Math.hypot(4.45, 0.5), a = Math.atan2(0.5, 4.45);
    const g = new THREE.BoxGeometry(len, 0.08, 4.9); g.rotateZ(a); g.translate(-2.2, 3.08, 6); h.addStatic(g, M.roof, { su: 1 });
    // the triangles under the lean-to
    for (const z of [3.93, 8.07]) { const sh = new THREE.Shape(); sh.moveTo(-4.07, 2.8); sh.lineTo(0, 2.8); sh.lineTo(0, 3.32); sh.closePath(); const tg = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }); tg.translate(0, 0, z - 0.025); h.addStatic(tg, M.siding, { project: false }); }
  }
  // foundation band and front step
  h.box(14.06, -0.35, 5.3, 15.0, -0.02, 6.7, M.block); h.box(14.06, -0.02, 5.4, 14.6, 0.0, 6.6, M.block);
  // gutters and a downpipe
  const gm = M.rust;
  for (const z of [EAVE_Z0 - 0.04, EAVE_Z1 + 0.04]) { const g = h.mesh(new THREE.CylinderGeometry(0.06, 0.06, 14.8, 10, 1, true, 0, PI), gm, 7, EAVE_Y - 0.02, z); g.rotation.z = PI / 2; g.rotation.y = z < 0 ? 0 : PI; g.material.side = THREE.DoubleSide; }
  h.mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 10), gm, 14.25, 1.4, -0.3);
}

// ------------------------------------------------------------------ attic (level 1)
function attic(h) {
  const M = h.M, S = h.scene, Y = 2.86;
  h.lv = 1; h.Y = Y;
  h.box(0.07, Y - 0.08, 0.07, 13.93, Y, 11.93, M.atticFloor, { su: 1 }); // sits on the ceiling joists
  h.floorZones.push({ x0: 0.1, z0: 3.6, x1: 13.9, z1: 8.4, surface: 'wood', name: 'attic', lv: 1 });
  // where the roof gets too low to stand: knee walls of stored junk
  h.collide(0, 0, 14, 4.05); h.collide(0, 7.95, 14, 12); h.collide(-0.5, 0, 0.3, 12); h.collide(13.7, 0, 14.5, 12);
  // the hatch: a dark square in the floor with the ladder's top poking through
  const hatch = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  hatch.rotation.x = -PI / 2; hatch.position.set(8.0, Y + 0.003, 6.0); S.add(hatch);
  for (const dx of [-0.24, 0.24]) h.mesh(new THREE.BoxGeometry(0.04, 0.35, 0.05), M.oak, 8.0 + dx, Y + 0.12, 6.3);
  h.collide(7.65, 5.65, 8.35, 6.35);
  h.refs.atticHatch = hatch;
  // stored things
  const nm = h.name.toUpperCase();
  const boxLbl = T.label([`${nm}'S THINGS`], { w: 256, h: 96, font: 'bold 30px "Marker Felt", "Comic Sans MS", cursive', tone: [196, 160, 110] });
  const boxLbl2 = T.label(['KEEP'], { w: 256, h: 96, font: 'bold 40px "Marker Felt", cursive', tone: [196, 160, 110] });
  const boxLbl3 = T.label([`${nm} - DONATE`], { w: 256, h: 96, font: 'bold 28px "Marker Felt", cursive', tone: [196, 160, 110] });
  const crate = (x, z, s, rot, lbl) => {
    const g = new THREE.Group(); g.position.set(x, Y, z); g.rotation.y = rot; S.add(g);
    h.mesh(new RoundedBoxGeometry(s * 1.2, s * 0.8, s, 2, 0.01), M.box, 0, s * 0.4, 0, { parent: g });
    if (lbl) { const p = new THREE.Mesh(new THREE.PlaneGeometry(s * 0.8, s * 0.3), lbl); p.position.set(0, s * 0.45, s / 2 + 0.003); g.add(p); }
    return g;
  };
  [[2.0, 4.4, 0.5, 0.1, boxLbl], [2.6, 4.35, 0.45, -0.2, boxLbl3], [2.3, 4.5, 0.4, 0.3], [4.5, 7.6, 0.5, PI + 0.1, boxLbl], [5.1, 7.65, 0.45, PI - 0.1], [11.2, 4.4, 0.5, 0.05, boxLbl2], [11.8, 4.45, 0.42, -0.3],
   [12.6, 7.6, 0.5, PI, boxLbl3], [1.2, 7.6, 0.45, PI + 0.2]].forEach(a => crate(...a));
  h.collide(1.7, 4.0, 3.0, 4.8); h.collide(4.1, 7.2, 5.5, 8.0); h.collide(10.9, 4.0, 12.2, 4.8); h.collide(12.2, 7.2, 13.0, 8.0); h.collide(0.8, 7.2, 1.6, 8.0);
  // a dress form under a sheet, standing in the middle of the walkway
  const df = new THREE.Group(); df.position.set(5.4, Y, 5.4); S.add(df);
  h.mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.0), M.dark, 0, 0.5, 0, { parent: df });
  for (let i = 0; i < 3; i++) { const l = h.mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.35), M.dark, Math.cos(i * 2.1) * 0.12, 0.12, Math.sin(i * 2.1) * 0.12, { parent: df }); l.rotation.set(Math.sin(i * 2.1) * 0.6, 0, -Math.cos(i * 2.1) * 0.6); }
  const form = h.mesh(new THREE.LatheGeometry([[0, 0], [0.13, 0.02], [0.16, 0.12], [0.13, 0.3], [0.17, 0.48], [0.16, 0.6], [0.06, 0.66], [0.04, 0.72], [0, 0.73]].map(p => new THREE.Vector2(p[0], p[1])), 24), new THREE.MeshStandardMaterial({ color: 0x5a4a3a, roughness: 0.8 }), 0, 0.95, 0, { parent: df });
  form.scale.set(1, 1, 0.75);
  h.collide(5.2, 5.2, 5.6, 5.6);
  h.refs.dressForm = df;
  // rocking horse, an old cot frame, a mirror leaning on the wall, a trunk
  const rh = new THREE.Group(); rh.position.set(9.8, Y, 4.5); rh.rotation.y = 0.4; S.add(rh);
  const hm = T.paintedWood(79, [200, 190, 175]);
  h.mesh(new RoundedBoxGeometry(0.55, 0.2, 0.18, 2, 0.06), hm, 0, 0.6, 0, { parent: rh }); h.mesh(new RoundedBoxGeometry(0.14, 0.32, 0.12, 2, 0.04), hm, 0.27, 0.8, 0, { parent: rh }).rotation.z = -0.4;
  h.mesh(new RoundedBoxGeometry(0.24, 0.1, 0.1, 2, 0.04), hm, 0.38, 0.94, 0, { parent: rh });
  for (const [x, z] of [[-0.2, -0.07], [0.2, -0.07], [-0.2, 0.07], [0.2, 0.07]]) h.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45), hm, x, 0.32, z, { parent: rh });
  for (const z of [-0.09, 0.09]) { const r = h.mesh(new THREE.TorusGeometry(0.9, 0.018, 6, 24, 0.6), M.oak, 0, 0.94, z, { parent: rh }); r.rotation.z = -PI / 2 - 0.3; }
  h.refs.rockingHorse = rh;
  h.collide(9.45, 4.2, 10.15, 4.8);
  const trunk = new THREE.Group(); trunk.position.set(7.0, Y, 7.55); S.add(trunk);
  h.mesh(new RoundedBoxGeometry(0.9, 0.5, 0.5, 2, 0.03), M.oak, 0, 0.25, 0, { parent: trunk });
  for (const x of [-0.3, 0.3]) h.mesh(new THREE.BoxGeometry(0.04, 0.52, 0.52), M.brass, x, 0.25, 0, { parent: trunk });
  h.collide(6.5, 7.25, 7.5, 7.85);
  const mirror = new THREE.Group(); mirror.position.set(3.4, Y, 7.75); mirror.rotation.set(-0.15, PI, 0); S.add(mirror);
  h.mesh(new RoundedBoxGeometry(0.6, 1.4, 0.04, 2, 0.01), M.dark, 0, 0.7, 0, { parent: mirror });
  const mg = h.mesh(new THREE.PlaneGeometry(0.5, 1.3), new THREE.MeshPhysicalMaterial({ color: 0x404846, roughness: 0.15, metalness: 1, clearcoat: 0.3 }), 0, 0.7, 0.021, { parent: mirror });
  h.refs.atticMirror = mirror;
  // the music box on top of the trunk (holds the key later)
  const mb = new THREE.Group(); mb.position.set(7.0, Y + 0.5, 7.5); S.add(mb);
  h.mesh(new RoundedBoxGeometry(0.2, 0.09, 0.13, 2, 0.01), T.paintedWood(80, [200, 170, 180]), 0, 0.045, 0, { parent: mb });
  const lid = new THREE.Group(); lid.position.set(0, 0.09, -0.065); mb.add(lid);
  h.mesh(new RoundedBoxGeometry(0.2, 0.02, 0.13, 2, 0.008), T.paintedWood(81, [200, 170, 180]), 0, 0.01, 0.065, { parent: lid });
  const dancer = h.mesh(new THREE.ConeGeometry(0.015, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0xf0e0e8, roughness: 0.4 }), 0, 0.12, 0, { parent: mb }); dancer.visible = false;
  const key = new THREE.Group(); key.position.set(0.05, 0.095, 0.02); mb.add(key); key.visible = false;
  h.mesh(new THREE.TorusGeometry(0.014, 0.004, 8, 14), M.brass, 0, 0, 0, { parent: key }).rotation.x = PI / 2;
  h.mesh(new THREE.BoxGeometry(0.05, 0.004, 0.007), M.brass, -0.035, 0, 0, { parent: key });
  h.refs.musicBox = { group: mb, lid, dancer, key, pos: new THREE.Vector3(7.0, Y + 0.55, 7.5) };
  // a bare bulb on a pull cord
  h.mesh(new THREE.SphereGeometry(0.035, 12, 10), glowBulb(), 7.0, roofY(6) - 0.45, 6.0);
  h.mesh(new THREE.CylinderGeometry(0.002, 0.002, 1.1), M.black, 7.03, roofY(6) - 1.0, 6.0);
  h.fixtures.push({ pos: new THREE.Vector3(7.0, roofY(6) - 0.5, 6.0), lv: 1, color: 0xffc890, power: 3, range: 7, needsPower: true });
  // cobwebs between rafters
  const web = T.cobweb();
  for (let i = 0; i < 10; i++) { const x = 0.5 + i * 1.35, s = i % 2 ? 1 : -1, z = 6 + s * (1.5 + (i % 3) * 0.6); const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), web); w.position.set(x, roofY(z) - 0.45, z); w.rotation.y = PI / 2; S.add(w); }
  h.lv = 0; h.Y = 0;
}

// ------------------------------------------------------------------ basement (level -1)
function basement(h) {
  const M = h.M, S = h.scene, Y = LEVEL_Y['-1'];
  h.lv = -1; h.Y = Y;
  h.room('basement', 0, 0, 9, 5, M.block, M.concrete, 1, { e: [{ c: 3.5, w: 0.8, type: 'door', top: 0.8 }] }, 'concrete', 1, 1, { trim: false, ceilMat: M.joist });
  // joists
  for (let x = 0.4; x < 9; x += 0.6) h.box(x - 0.03, 2.48, 0.07, x + 0.03, 2.7, 4.93, M.joist);
  h.collide(9.0, 3.1, 9.2, 3.9); // can't crawl in
  // stairs back up to the kitchen
  const st = new THREE.Group(); S.add(st);
  const steps = 14, rise = (2.7) / steps, run = 3.0 / steps;
  for (let i = 0; i < steps; i++) {
    const z = 1.95 + i * run, y = Y + (i + 1) * rise;
    h.mesh(new THREE.BoxGeometry(0.9, 0.035, run + 0.03), M.atticFloor, 1.0, y - 0.017, z + run / 2, { parent: st });
    h.mesh(new THREE.BoxGeometry(0.88, rise, 0.02), M.joist, 1.0, y - rise / 2, z, { parent: st });
  }
  for (const x of [0.53, 1.47]) { const sg = h.mesh(new THREE.BoxGeometry(0.05, 0.25, Math.hypot(3.0, 2.7)), M.joist, x, Y + 1.3, 3.45, { parent: st }); sg.rotation.x = Math.atan2(2.7, 3.0); }
  const rail = h.mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.0), M.oak, 1.52, Y + 2.15, 3.45, { parent: st }); rail.rotation.x = PI / 2 - Math.atan2(2.7, 3.0);
  // dark doorway at the top, a line of moonlight under the door
  const top = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 1.0), new THREE.MeshBasicMaterial({ color: 0x000000 })); top.position.set(1.0, Y + 2.3, 4.92); top.rotation.y = PI; S.add(top);
  h.collide(0.07, 1.9, 1.56, 4.93);
  h.refs.stairs = st;
  h.floorZones.unshift({ x0: 0.4, z0: 1.4, x1: 1.6, z1: 2.1, surface: 'wood', lv: -1 });
  // furnace & ducts, water heater
  h.rbox(7.7, Y + 0.8, 1.0, 1.1, 1.6, 0.9, M.rust, 0.03); h.collide(7.1, 0.5, 8.3, 1.5);
  for (const [x, z] of [[7.5, 1.0], [7.95, 1.0]]) h.mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 14), M.rust, x, Y + 2.15, z);
  h.box(6.0, Y + 2.3, 0.85, 9.0, Y + 2.55, 1.15, M.rust);
  h.mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 20), M.rust, 8.45, Y + 0.75, 2.4); h.collide(8.15, 2.1, 8.75, 2.7);
  h.mesh(new THREE.CircleGeometry(0.12, 20), new THREE.MeshBasicMaterial({ color: 0x000000 }), 7.7, Y + 0.45, 1.456);
  // workbench on the north wall, pegboard and tools
  h.box(3.0, Y + 0.85, 0.07, 5.5, Y + 0.9, 0.75, M.oak); for (const x of [3.05, 5.45]) for (const z of [0.12, 0.7]) h.box(x - 0.03, Y, z - 0.03, x + 0.03, Y + 0.85, z + 0.03, M.oak);
  h.box(3.0, Y + 0.2, 0.1, 5.5, Y + 0.24, 0.72, M.oak);
  h.box(3.1, Y + 1.0, 0.07, 5.4, Y + 1.9, 0.09, M.atticWall, { su: 1 });
  h.collide(3.0, 0.07, 5.5, 0.78);
  const tool = (geo, x, y, rz) => { const m = h.mesh(geo, M.steel, x, Y + y, 0.11); m.rotation.z = rz; };
  tool(new THREE.BoxGeometry(0.03, 0.3, 0.02), 3.4, 1.5, 0.1); tool(new THREE.BoxGeometry(0.35, 0.1, 0.005), 3.9, 1.6, 0); tool(new THREE.BoxGeometry(0.02, 0.25, 0.02), 4.4, 1.45, -0.1); tool(new THREE.TorusGeometry(0.06, 0.008, 6, 16), 4.9, 1.55, 0);
  h.rbox(3.4, Y + 0.97, 0.45, 0.12, 0.12, 0.1, M.rust, 0.01); // vice
  // the half-made crib on the bench (rails and spindles), and sawdust
  const crib = new THREE.Group(); crib.position.set(4.4, Y + 0.9, 0.42); S.add(crib);
  for (const z of [-0.12, 0.12]) h.mesh(new THREE.BoxGeometry(1.1, 0.04, 0.04), M.paint, 0, 0.02, z, { parent: crib });
  for (let i = 0; i < 9; i++) h.mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6), M.paint, -0.45 + i * 0.11, 0.04, -0.02 + (i % 2) * 0.05, { parent: crib }).rotation.z = PI / 2 + 0.02 * i;
  h.refs.workbench = crib;
  // the hatch pole, leaning in the corner
  const pole = new THREE.Group(); pole.position.set(5.75, Y, 0.18); pole.rotation.z = -0.12; S.add(pole);
  h.mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.9), M.oak, 0, 0.95, 0, { parent: pole });
  const hook = h.mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16, PI * 1.4), M.brass, 0, 1.93, 0, { parent: pole }); hook.rotation.y = PI / 2;
  h.refs.pole = pole;
  // shelves of jars, paint tins
  h.box(3.0, Y, 4.6, 5.5, Y + 1.8, 4.93, M.oak, { su: 1 }); h.collide(3.0, 4.55, 5.5, 4.93);
  const jar = new THREE.MeshPhysicalMaterial({ color: 0x8a6a40, roughness: 0.1, transparent: true, opacity: 0.75, clearcoat: 1 });
  for (let sh = 0; sh < 4; sh++) for (let i = 0; i < 9; i++) if (Math.random() < 0.75) h.mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 12), jar, 3.15 + i * 0.27, Y + 0.33 + sh * 0.42, 4.5);
  for (let sh = 0; sh < 4; sh++) h.box(3.0, Y + 0.24 + sh * 0.42, 4.35, 5.5, Y + 0.26 + sh * 0.42, 4.6, M.oak);
  // chest freezer that hums although the power is off
  h.rbox(6.4, Y + 0.45, 4.4, 1.3, 0.9, 0.75, M.fridge || (M.fridge = T.paintedWood(64, [226, 224, 214])), 0.04); h.collide(5.7, 3.98, 7.1, 4.8);
  h.refs.freezer = { pos: new THREE.Vector3(6.4, Y + 0.9, 4.0) };
  const fz = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.2, 0.2), new THREE.MeshBasicMaterial({ visible: false })); fz.position.set(6.4, Y + 0.85, 4.0); S.add(fz); h.refs.freezer.hit = fz;
  // the breaker box
  const bb = new THREE.Group(); bb.position.set(8.2, Y + 1.35, 4.92); bb.rotation.y = PI; S.add(bb);
  h.mesh(new RoundedBoxGeometry(0.4, 0.55, 0.1, 2, 0.01), M.steel, 0, 0, 0.05, { parent: bb });
  const lever = h.mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x8a1a1a, roughness: 0.5 }), 0, 0.1, 0.12, { parent: bb }); lever.rotation.x = 0.6;
  h.refs.breaker = { group: bb, lever };
  // bulbs
  for (const [x, z] of [[2.6, 2.5], [6.6, 2.6]]) { h.mesh(new THREE.SphereGeometry(0.035, 12, 10), glowBulb(), x, Y + 2.35, z); h.mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.3), M.black, x, Y + 2.55, z); h.fixtures.push({ pos: new THREE.Vector3(x, Y + 2.3, z), lv: -1, color: 0xffc070, power: 4, range: 7, needsPower: true }); }
  // ---- the crawlspace beyond the east wall: rows of small shoes
  const cs = (a, b, c, d, e, f, m) => h.box(a, b, c, d, e, f, m, { su: 1 });
  cs(9.07, Y - 0.05, 2.6, 10.8, Y, 4.4, M.mud); cs(9.07, Y + 0.85, 2.6, 10.8, Y + 0.9, 4.4, M.joist);
  cs(10.8, Y, 2.6, 10.9, Y + 0.9, 4.4, M.block); cs(9.07, Y, 2.5, 10.9, Y + 0.9, 2.6, M.block); cs(9.07, Y, 4.4, 10.9, Y + 0.9, 4.5, M.block);
  const nm = h.name;
  const names = ['Thomas', 'Ruth', 'Ada', nm, 'Michael', 'Lily', 'Jonah', 'Grace', 'Peter'];
  const leather = [0x3a2418, 0x5a3a24, 0x2a2a30, 0x8a2a2a, 0x6a5a4a, 0xa08070, 0x2a3a5a, 0x7a6a3a, 0x4a3020].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
  names.forEach((n, i) => {
    const row = i % 3, col = (i / 3) | 0, x = 9.35 + col * 0.45, z = 2.95 + row * 0.5, s = 0.8 + ((i * 7) % 5) * 0.08;
    for (const dz of [-0.05, 0.05]) { const sh = h.mesh(new RoundedBoxGeometry(0.16 * s, 0.05 * s, 0.065 * s, 2, 0.02), leather[i], x, Y + 0.025 * s, z + dz); sh.rotation.y = 0.05 * (i % 3); h.mesh(new THREE.CylinderGeometry(0.025 * s, 0.03 * s, 0.035 * s, 10), leather[i], x - 0.04 * s, Y + 0.06 * s, z + dz); }
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.045), T.label([n], { w: 128, h: 72, font: '26px "Comic Sans MS", cursive', tone: [210, 200, 170] }));
    tag.rotation.x = -PI / 2 + 0.3; tag.position.set(x + 0.11, Y + 0.012, z); S.add(tag);
  });
  h.refs.crawl = { pos: new THREE.Vector3(9.1, Y + 0.4, 3.5) };
  const ch = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.8, 0.8), new THREE.MeshBasicMaterial({ visible: false })); ch.position.set(9.0, Y + 0.4, 3.5); S.add(ch); h.refs.crawl.hit = ch;
  h.lv = 0; h.Y = 0;
}

// ------------------------------------------------------------------ the back garden
function garden(h) {
  const M = h.M, S = h.scene;
  // ground
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M.ground);
  ground.rotation.x = -PI / 2; ground.position.set(5, -0.02, 6); ground.receiveShadow = true; S.add(ground);
  // fences: the back garden is closed in
  const fence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0);
    const g = new THREE.BoxGeometry(len, 1.9, 0.05); g.rotateY(-a); g.translate((x0 + x1) / 2, 0.93, (z0 + z1) / 2);
    h.addStatic(g, M.fence, { su: 1 });
    for (let d = 0; d <= len; d += 2.4) { const px = x0 + (x1 - x0) * d / len, pz = z0 + (z1 - z0) * d / len; h.box(px - 0.05, -0.02, pz - 0.05, px + 0.05, 2.0, pz + 0.05, M.dark); }
    h.collide(Math.min(x0, x1) - 0.06, Math.min(z0, z1) - 0.06, Math.max(x0, x1) + 0.06, Math.max(z0, z1) + 0.06);
  };
  fence(-8, 0, -0.06, 0); fence(-8, -16, -8, 0); fence(-8, -16, 22, -16); fence(22, -16, 22, 0); fence(14.06, 0, 22, 0);
  // garden gate, padlocked
  const gate = new THREE.Group(); gate.position.set(-8, 0, -7); S.add(gate);
  h.mesh(new THREE.BoxGeometry(0.08, 1.95, 1.0), M.shedDoor, 0.04, 0.97, 0, { parent: gate });
  h.mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 12), M.rust, 0.1, 1.0, 0.4, { parent: gate });
  h.refs.gate = gate;
  // back porch
  h.box(9.0, -0.02, -1.6, 11.0, 0.02, 0, M.atticFloor, { su: 1 });
  h.floorZones.unshift({ x0: 9.0, z0: -1.6, x1: 11.0, z1: 0, surface: 'wood', name: 'porch' });
  // brick paths
  const path = (pts, w) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; const len = Math.hypot(bx - ax, bz - az), a = Math.atan2(bz - az, bx - ax);
      const g = new THREE.BoxGeometry(len + w * 0.6, 0.02, w); g.rotateY(-a); g.translate((ax + bx) / 2, -0.01, (az + bz) / 2);
      h.addStatic(g, M.path, { su: 1 });
      h.floorZones.unshift({ x0: Math.min(ax, bx) - w / 2, z0: Math.min(az, bz) - w / 2, x1: Math.max(ax, bx) + w / 2, z1: Math.max(az, bz) + w / 2, surface: 'tile' });
    }
  };
  path([[10, -1.6], [9.5, -4], [6.5, -7.2], [5.6, -8.2]], 0.9);
  path([[9.5, -4], [12.5, -6.5], [15.6, -9.2]], 0.9);
  // the old tree, the swing, and the small grave under it
  const TX = 4.2, TZ = -9.4;
  tree(h, TX, TZ, 7.5, 7, true);
  h.collide(TX - 0.4, TZ - 0.4, TX + 0.4, TZ + 0.4);
  const branch = new THREE.CylinderGeometry(0.07, 0.12, 2.6, 8); branch.rotateZ(PI / 2 - 0.05); branch.translate(TX + 1.3, 3.35, TZ + 0.05); h.addStatic(branch, M.bark, { project: false });
  const swing = new THREE.Group(); swing.position.set(TX + 1.6, 3.3, TZ + 0.05); S.add(swing);
  const rope = new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 1 });
  for (const dz of [-0.22, 0.22]) h.mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.85, 5), rope, 0, -1.43, dz, { parent: swing });
  h.mesh(new RoundedBoxGeometry(0.22, 0.035, 0.55, 2, 0.01), M.shed, 0, -2.86, 0, { parent: swing });
  h.refs.swing = { group: swing, pos: new THREE.Vector3(TX + 1.6, 0.5, TZ + 0.05) };
  // the grave: a mound of dug earth and a cross of two sticks
  const mound = h.mesh(new THREE.SphereGeometry(0.5, 24, 12, 0, PI * 2, 0, PI / 2), M.mud, TX - 1.2, -0.02, TZ - 0.9); mound.scale.set(0.9, 0.22, 0.55); mound.rotation.y = 0.4;
  const cross = new THREE.Group(); cross.position.set(TX - 1.55, 0, TZ - 1.05); cross.rotation.set(0.05, 0.4, 0.08); S.add(cross);
  h.mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.5, 6), M.bark, 0, 0.22, 0, { parent: cross });
  h.mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.25, 6), M.bark, 0, 0.36, 0.0, { parent: cross }).rotation.x = PI / 2;
  const carve = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.05), T.label(['E.'], { w: 64, h: 54, font: 'bold 34px Georgia', tone: [120, 96, 70], color: 'rgba(30,20,10,.9)' })); carve.position.set(0, 0.36, 0.014); cross.add(carve);
  h.refs.grave = { mound, cross, pos: new THREE.Vector3(TX - 1.2, 0.2, TZ - 0.9), dug: false };
  const tin = new THREE.Group(); tin.position.set(TX - 1.2, 0.02, TZ - 0.9); tin.visible = false; S.add(tin);
  h.mesh(new RoundedBoxGeometry(0.22, 0.08, 0.15, 2, 0.01), M.rust, 0, 0.04, 0, { parent: tin });
  h.refs.tin = tin;
  const hole = h.mesh(new THREE.CircleGeometry(0.4, 20), new THREE.MeshStandardMaterial({ color: 0x120c08, roughness: 1 }), TX - 1.2, -0.005, TZ - 0.9); hole.rotation.x = -PI / 2; hole.scale.set(1, 0.65, 1); hole.visible = false; h.refs.grave.hole = hole;
  // a rusted tricycle on its side, and a washing line with a small nightgown
  const tri = new THREE.Group(); tri.position.set(11.5, 0.17, -3.2); tri.rotation.set(0, 0.7, PI / 2.2); S.add(tri);
  for (const [x, r] of [[0.25, 0.17], [-0.15, 0.1]]) { h.mesh(new THREE.TorusGeometry(r, 0.012, 6, 20), M.black, x, 0, 0, { parent: tri }); }
  h.mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45), new THREE.MeshStandardMaterial({ color: 0x8a2020, roughness: 0.5 }), 0.05, 0.12, 0, { parent: tri }).rotation.z = PI / 2.4;
  for (const x of [1.0, 7.0]) h.mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.0, 8), M.rust, x, 1.0, -12.0);
  h.mesh(new THREE.CylinderGeometry(0.003, 0.003, 6.0, 4), M.black, 4.0, 1.95, -12.0).rotation.z = PI / 2;
  const gown = new THREE.LatheGeometry([[0.06, 0], [0.09, -0.15], [0.16, -0.55], [0.18, -0.7]].map(p => new THREE.Vector2(p[0], p[1])), 18, 0, PI * 2);
  const gm = new THREE.Mesh(gown, photo(T.fabric(59, [200, 196, 184]), 'rough_linen', { uv: 1, color: false })); gm.material.side = THREE.DoubleSide; gm.position.set(2.6, 1.93, -12.0); gm.scale.set(1, 1, 0.35); gm.castShadow = true; S.add(gm);
  h.refs.gown = gm;
  // trees beyond the fence and a few in the garden
  [[-4, -14, 9, 1], [18, -14, 10, 2], [-6, -4, 8, 3], [20, -6, 9, 4], [12, -14.5, 8, 5], [-12, 6, 11, 8], [-11, -10, 10, 9], [26, -10, 12, 10], [26, 4, 10, 11], [2, -20, 12, 12], [14, -21, 11, 13], [-6, 14, 10, 14], [20, 20, 10, 15], [8, 22, 12, 16]].forEach(([x, z, ht, sd]) => tree(h, x, z, ht, sd, false));
  // grass
  grass(h);
}

// a bare tree: recursive tapered branches merged into one mesh
function tree(h, x, z, height, seed, noLowBranches) {
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const geos = [];
  const up = new THREE.Vector3(0, 1, 0);
  const grow = (p, dir, len, r, depth) => {
    const segs = 3; let cp = p.clone(), cd = dir.clone();
    for (let i = 0; i < segs; i++) {
      const l = len / segs, r0 = r * (1 - i / segs * 0.35), r1 = r * (1 - (i + 1) / segs * 0.35);
      const g = new THREE.CylinderGeometry(r1, r0, l, Math.max(4, Math.round(8 * r / 0.25 + 3)), 1, true); g.translate(0, l / 2, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(up, cd); g.applyQuaternion(q); g.translate(cp.x, cp.y, cp.z);
      geos.push(g); cp.addScaledVector(cd, l);
      cd.x += (rnd() - 0.5) * 0.25; cd.z += (rnd() - 0.5) * 0.25; cd.y += 0.05; cd.normalize();
    }
    if (depth <= 0 || r < 0.015) return;
    const n = depth > 2 ? 3 : 2 + (rnd() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = rnd() * PI * 2, tilt = 0.45 + rnd() * 0.55;
      const nd = cd.clone().multiplyScalar(Math.cos(tilt)).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sin(tilt))).normalize();
      grow(cp, nd, len * (0.62 + rnd() * 0.15), r * 0.6, depth - 1);
    }
  };
  const trunkH = noLowBranches ? height * 0.45 : height * 0.35;
  grow(new THREE.Vector3(x, -0.3, z), new THREE.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), trunkH, 0.22 + height * 0.025, 0);
  const top = new THREE.Vector3(x, trunkH - 0.3, z);
  for (let k = 0; k < 4; k++) { const a = k / 4 * PI * 2 + rnd(), t = 0.35 + rnd() * 0.4; grow(top, new THREE.Vector3(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)), height * 0.32, 0.14 + height * 0.01, 4); }
  const g = mergeGeometries(geos.map(g => g.toNonIndexed()), false);
  const m = new THREE.Mesh(g, h.M.bark); m.castShadow = true; m.receiveShadow = true; h.scene.add(m);
}

// windswept grass clumps over the garden (instanced, swaying in the shader)
function grass(h) {
  const blade = [];
  for (let b = 0; b < 4; b++) {
    const g = new THREE.PlaneGeometry(0.035, 1, 1, 4); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5; p.setX(i, p.getX(i) * (1 - y * 0.9)); p.setY(i, y); p.setZ(i, y * y * 0.12); }
    g.rotateY(b * PI / 2 + (b % 2) * 0.4); g.translate((b - 1.5) * 0.02, 0, (b % 2) * 0.02); blade.push(g);
  }
  const geo = mergeGeometries(blade, false); geo.computeVertexNormals();
  const uni = { time: { value: 0 } }; h.grassTime = uni.time;
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a5434, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.time = uni.time;
    sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float wv = sin(time * 1.7 + ip.x * 0.7 + ip.z * 0.4) * 0.6 + sin(time * 3.1 + ip.x * 2.1) * 0.25;
      transformed.x += wv * 0.12 * position.y * position.y; transformed.z += wv * 0.05 * position.y;`);
  };
  const N = coarse ? 5000 : 9000, inst = new THREE.InstancedMesh(geo, mat, N); inst.receiveShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
  let k = 0, tries = 0;
  const blocked = (x, z) => (x > 8.7 && x < 11.3 && z > -1.9) || (x > 13.7 && x < 17.9 && z > -13.4 && z < -9.6) || Math.hypot(x - 4.2, z + 9.4) < 0.6 || Math.hypot(x - 3.0, z + 10.3) < 0.7 || z > -0.25;
  while (k < N && tries < N * 4) {
    tries++;
    const x = -7.8 + Math.random() * 29.6, z = -15.8 + Math.random() * 15.6;
    if (blocked(x, z)) continue;
    const sh = 0.18 + Math.random() * 0.35;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * PI * 2); sc.set(1 + Math.random(), sh, 1 + Math.random()); pos.set(x, -0.02, z);
    m4.compose(pos, q, sc); inst.setMatrixAt(k, m4);
    col.setHSL(0.17 + Math.random() * 0.06, 0.2 + Math.random() * 0.2, 0.3 + Math.random() * 0.25); inst.setColorAt(k, col); k++;
  }
  inst.count = k; h.scene.add(inst);
}

// ------------------------------------------------------------------ the shed
function shed(h) {
  const M = h.M, S = h.scene;
  h.room('shed', 14, -13, 17.6, -10, M.shed, M.atticFloor, 1, { s: [{ c: 15.8, w: 0.9, type: 'door' }], e: [{ c: -11.6, w: 0.6, type: 'window', sill: 1.1, top: 1.6 }] }, 'wood', 1, 1, { trim: false, h: 2.3, ceil: false, frameMat: M.shed });
  { const g = new THREE.BoxGeometry(4.0, 0.08, 3.6); g.rotateX(-0.08); g.translate(15.8, 2.42, -11.5); h.addStatic(g, M.roof, { su: 1 }); }
  { const g = new THREE.BoxGeometry(3.6, 0.02, 3.0); g.translate(15.8, 2.3, -11.5); h.addStatic(g, M.roofIn, { su: 1 }); }
  // workbench, shovel, jars, a bicycle with flat tyres
  h.box(14.07, 0.85, -12.93, 17.53, 0.9, -12.4, M.oak); for (const x of [14.12, 17.48]) h.box(x - 0.03, 0, -12.9, x + 0.03, 0.85, -12.85, M.oak);
  h.collide(14.07, -12.93, 17.53, -12.38);
  const jar = new THREE.MeshPhysicalMaterial({ color: 0xc8c8b8, roughness: 0.1, transparent: true, opacity: 0.5, clearcoat: 1, depthWrite: false });
  h.mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 14), jar, 16.9, 0.99, -12.6);
  const teeth = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.4 });
  for (let i = 0; i < 26; i++) h.mesh(new THREE.SphereGeometry(0.008, 6, 4), teeth, 16.9 + (Math.random() - 0.5) * 0.07, 0.92 + Math.random() * 0.1, -12.6 + (Math.random() - 0.5) * 0.07, { cast: false });
  const jh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), new THREE.MeshBasicMaterial({ visible: false })); jh.position.set(16.9, 1.0, -12.6); S.add(jh); h.refs.teethJar = jh;
  const shovel = new THREE.Group(); shovel.position.set(14.12, 0, -11.2); shovel.rotation.z = 0.12; S.add(shovel);
  h.mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.1), M.oak, 0, 0.75, 0, { parent: shovel });
  h.mesh(new THREE.BoxGeometry(0.02, 0.28, 0.22), M.rust, 0, 0.15, 0, { parent: shovel });
  h.mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), M.oak, 0, 1.3, 0, { parent: shovel });
  h.refs.shovel = shovel;
  // lawn mower, paint tins, a coiled hose
  h.rbox(17.0, 0.25, -10.6, 0.5, 0.3, 0.6, new THREE.MeshStandardMaterial({ color: 0x3a5a2a, roughness: 0.6 }), 0.03); h.collide(16.7, -10.95, 17.3, -10.25);
  for (let i = 0; i < 4; i++) h.mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14), M.rust, 14.4 + i * 0.22, 0.1, -12.2);
  const hose = h.mesh(new THREE.TorusGeometry(0.25, 0.02, 6, 24), new THREE.MeshStandardMaterial({ color: 0x2a5a2a, roughness: 0.6 }), 17.5, 1.2, -11.0); hose.rotation.y = PI / 2;
  // the door, padlocked with a number lock
  h.refs.shedDoor = h.door({ x: 15.8, z: -10, axis: 'x', w: 0.86, hinge: -1, swing: 1, locked: true, label: 'shed door', mat: M.shedDoor, onLocked: g => g.story.shedLock() });
  const pad = h.mesh(new RoundedBoxGeometry(0.06, 0.08, 0.03, 2, 0.008), M.brass, 16.12, 1.05, -9.96); h.refs.padlock = pad;
}
