// Set dressing: the small things that make a house look lived in, then left.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as T from './textures.js';

const PI = Math.PI;
// rotation that makes local +z face the given direction
const FACE = { '+z': 0, '-z': PI, '+x': PI / 2, '-x': -PI / 2 };

export function addDetails(h) {
  const M = h.M, S = h.scene;
  const plastic = new THREE.MeshStandardMaterial({ color: 0xd9d1bb, roughness: 0.45 });
  const frosted = new THREE.MeshPhysicalMaterial({ color: 0xf2eee4, roughness: 0.55, transmission: 0, transparent: true, opacity: 0.82, clearcoat: 0.5, emissive: 0xffc890, emissiveIntensity: 0 });
  frosted.userData.glow = 1.2; M.lampshade.emissive.set(0xffb060); M.lampshade.userData.glow = 0.5;
  const glassClear = new THREE.MeshPhysicalMaterial({ color: 0xc8d4d0, roughness: 0.08, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false });
  const ceramicBlue = new THREE.MeshPhysicalMaterial({ color: 0x6f8aa8, roughness: 0.3, clearcoat: 0.6 });
  const ceramicCream = new THREE.MeshPhysicalMaterial({ color: 0xe6dcc4, roughness: 0.3, clearcoat: 0.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.8 });
  const grp = (x, y, z, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; S.add(g); return g; };
  const m = (geo, mat, x, y, z, parent, cast = true) => h.mesh(geo, mat, x, y, z, { parent, cast });

  // ---------------- electrical: switches, outlets, ceiling lights, smoke alarm ----------------
  const plate = (x, y, z, face, kind = 'switch') => {
    const g = grp(x, y, z, FACE[face]);
    m(new RoundedBoxGeometry(0.075, kind === 'switch' ? 0.118 : 0.075, 0.007, 2, 0.003), plastic, 0, 0, 0.0035, g);
    if (kind === 'switch') { m(new RoundedBoxGeometry(0.014, 0.026, 0.012, 2, 0.004), plastic, 0, 0.004, 0.012, g).rotation.x = -0.25; }
    else for (const dy of [-0.016, 0.016]) { m(new THREE.BoxGeometry(0.004, 0.012, 0.002), M.black, -0.008, dy, 0.0075, g); m(new THREE.BoxGeometry(0.004, 0.012, 0.002), M.black, 0.008, dy, 0.0075, g); }
    for (const dy of kind === 'switch' ? [-0.045, 0.045] : [0]) m(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 8), M.brass, 0, dy, 0.0075, g).rotation.x = PI / 2;
  };
  [[2.32, 1.2, 4.93, '-z'], [5.07, 1.2, 1.7, '+x'], [8.45, 1.2, 5.07, '+z'], [1.33, 1.2, 6.93, '-z'], [5.88, 1.2, 6.93, '-z'], [12.12, 1.2, 6.93, '-z'], [13.93, 1.2, 5.35, '-x'],
   [2.62, 1.2, 7.07, '+z'], [7.12, 1.2, 7.07, '+z'], [10.88, 1.2, 7.07, '+z'], [-0.07, 1.2, 6.68, '-x']].forEach(p => plate(...p));
  [[0.35, 0.3, 4.93, '-z'], [3.4, 1.05, 0.07, '+z'], [5.07, 0.3, 0.8, '+x'], [11.0, 0.3, 0.07, '+z'], [6.9, 0.3, 4.93, '-z'], [3.0, 0.3, 6.93, '-z'], [9.0, 0.3, 5.07, '+z'],
   [3.93, 0.3, 8.2, '-x'], [4.07, 0.3, 11.75, '+x'], [8.93, 0.3, 10.0, '-x'], [13.93, 0.3, 10.5, '-x'], [-3.93, 0.3, 7.4, '+x']].forEach(p => plate(...p, 'outlet'));

  const dome = (x, z) => {
    m(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 28), M.brass, x, 2.69, z);
    const d = m(new THREE.SphereGeometry(0.17, 28, 12, 0, PI * 2, PI / 2, PI / 2), frosted, x, 2.68, z); d.scale.y = 0.5;
    m(new THREE.SphereGeometry(0.035, 12, 10), new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.2, transparent: true, opacity: 0.6 }), x, 2.62, z);
    // dead insects collected in the bowl
    for (let i = 0; i < 6; i++) m(new THREE.SphereGeometry(0.006, 6, 4), M.black, x + (Math.random() - 0.5) * 0.12, 2.6, z + (Math.random() - 0.5) * 0.12, null, false);
  };
  const pendant = (x, z, drop = 0.6, shade = M.lampshade) => {
    m(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16), M.brass, x, 2.685, z);
    m(new THREE.CylinderGeometry(0.004, 0.004, drop), M.black, x, 2.7 - drop / 2, z);
    m(new THREE.CylinderGeometry(0.07, 0.24, 0.22, 28, 1, true), shade, x, 2.7 - drop - 0.08, z);
    m(new THREE.SphereGeometry(0.04, 12, 10), new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.25 }), x, 2.7 - drop - 0.1, z);
  };
  dome(2.5, 2.5); dome(3.5, 6.0); dome(10.5, 6.0); dome(2.0, 9.6); dome(6.5, 9.6); pendant(-2.0, 6.0, 0.45);
  pendant(9.6, 2.5, 0.75); pendant(11.5, 9.6, 0.5);
  m(new THREE.CylinderGeometry(0.06, 0.065, 0.035, 24), plastic, 7.2, 2.68, 6.0);

  // ---------------- curtains & rods on every main window ----------------
  const cols = { kitchen: [200, 180, 110], living: [110, 30, 34], child: [70, 96, 140], parents: [70, 92, 70], nursery: [210, 190, 140] };
  const cmats = {}; let seed = 300;
  for (const w of h.windows) {
    const room = h.roomAt(w.o.c * (w.W.along === 'x' ? 1 : 0) + (w.W.along === 'x' ? 0 : w.W.fixed + w.W.inward * 0.3), w.W.along === 'x' ? w.W.fixed + w.W.inward * 0.3 : w.o.c);
    if (!cols[room]) continue;
    cmats[room] = cmats[room] || T.curtainFabric(cols[room], seed++);
    const inward = w.W.inward, along = w.W.along;
    const face = along === 'x' ? (inward > 0 ? '+z' : '-z') : (inward > 0 ? '+x' : '-x');
    const off = w.W.fixed + inward * 0.13;
    const g = along === 'x' ? grp(w.o.c, 0, off, FACE[face]) : grp(off, 0, w.o.c, FACE[face]);
    const rodY = w.top + 0.14, len = w.o.w + 0.6;
    m(new THREE.CylinderGeometry(0.011, 0.011, len, 10), M.brass, 0, rodY, 0, g).rotation.z = PI / 2;
    for (const s of [-1, 1]) { m(new THREE.SphereGeometry(0.022, 12, 10), M.brass, s * len / 2, rodY, 0, g); m(new THREE.BoxGeometry(0.02, 0.06, 0.13), M.brass, s * (len / 2 - 0.06), rodY + 0.02, -0.065, g); }
    const floorLength = room === 'living' || room === 'parents';
    const hgt = floorLength ? rodY - 0.02 : rodY - w.sill + 0.12;
    for (const s of [-1, 1]) {
      const pw = 0.42 + Math.random() * 0.1, segX = 40, segY = 24;
      const geo = new THREE.PlaneGeometry(pw, hgt, segX, segY); const p = geo.attributes.position;
      const torn = room === 'living' && s > 0 && w.o.c > 10;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), v = (y + hgt / 2) / hgt; // 0 bottom .. 1 top
        const fold = Math.sin(x * 52 + s) * (0.022 + (1 - v) * 0.018) + Math.sin(x * 17 + seed) * 0.01;
        const flare = (1 - v) * (1 - v) * 0.08 * Math.sign(x * s + 0.0001) * 0.5;
        let yy = y, zz = fold + 0.03;
        if (torn) { const k = Math.max(0, (x + pw / 2) / pw); yy -= k * k * 0.25 * v; zz += k * 0.05; }
        p.setXYZ(i, x + flare, yy, zz);
      }
      geo.computeVertexNormals();
      const c = new THREE.Mesh(geo, cmats[room]); c.position.set(s * (w.o.w / 2 + 0.05), rodY - hgt / 2 - 0.02, 0); c.castShadow = true; c.receiveShadow = true; g.add(c);
      for (let k = 0; k < 7; k++) m(new THREE.TorusGeometry(0.018, 0.003, 6, 12), M.brass, s * (w.o.w / 2 + 0.05) - pw / 2 + k * pw / 6, rodY, 0, g, false);
    }
  }

  // ---------------- cobwebs in ceiling corners ----------------
  const web = T.cobweb();
  const corner = (cx, cz, dx, dz, L = 0.55) => {
    const C = new THREE.Vector3(cx, 2.69, cz), A = C.clone().add(new THREE.Vector3(dx * L, -0.03, 0)), B = C.clone().add(new THREE.Vector3(0, -0.03, dz * L)), D = C.clone().add(new THREE.Vector3(dx * 0.04, -L * 0.85, dz * 0.04));
    const mid = C.clone().add(new THREE.Vector3(dx * L * 0.5, -L * 0.35, dz * L * 0.5));
    const pos = [C, A, mid, C, mid, D, C, D, mid, C, mid, B].flatMap(v => [v.x, v.y, v.z]);
    const uv = [0, 1, 1, 1, 0.9, 0.2, 0, 1, 0.9, 0.2, 0, 0, 0, 1, 0, 0, 0.9, 0.2, 0, 1, 0.9, 0.2, 1, 1];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const mm = new THREE.Mesh(g, web); S.add(mm);
  };
  const rooms = [[0, 0, 5, 5], [5, 0, 14, 5], [0, 5, 14, 7], [0, 7, 4, 12], [4, 7, 9, 12], [9, 7, 14, 12], [-4, 4, 0, 8]];
  for (const [x0, z0, x1, z1] of rooms) {
    const c = [[x0 + 0.08, z0 + 0.08, 1, 1], [x1 - 0.08, z0 + 0.08, -1, 1], [x0 + 0.08, z1 - 0.08, 1, -1], [x1 - 0.08, z1 - 0.08, -1, -1]];
    c.forEach((k, i) => { if (Math.random() < 0.7 || x0 === -4) corner(k[0], k[1], k[2], k[3], 0.4 + Math.random() * 0.4); });
  }

  // ---------------- small bare footprints in the dust ----------------
  // from under the locked door, down the hall, into your old room, to the bottom bunk
  const fp = T.footprint();
  const path = [[0.12, 6.05], [3.0, 6.2], [6.45, 6.25], [6.55, 7.4], [6.0, 8.6], [5.35, 9.7]];
  let side = 1;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1]; const len = Math.hypot(bx - ax, bz - az); const dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let d = 0; d < len; d += 0.27) {
      const px = ax + dx * d - dz * 0.06 * side, pz = az + dz * d + dx * 0.06 * side;
      const g = grp(px, 0.0075, pz, Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.15);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.17), fp); f.rotation.x = -PI / 2; f.scale.x = side; f.renderOrder = 2; g.add(f);
      side = -side;
    }
  }

  // ---------------- marks where pictures used to hang ----------------
  const fm = T.fadeMark();
  [[10.0, 1.6, 6.928, '-z', 0.36, 0.28], [6.25, 1.7, 0.072, '+z', 0.4, 0.5], [9.072, 1.6, 8.2, '+x', 0.3, 0.4], [4.072, 1.7, 8.0, '+x', 0.25, 0.32], [-2.6, 1.9, 4.072, '+z', 0.3, 0.3]].forEach(([x, y, z, f, w, hh]) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), fm); p.position.set(x, y, z); p.rotation.y = FACE[f]; S.add(p); });

  // ---------------- kitchen ----------------
  // cabinet knobs
  for (let x = 0.12; x < 3.9; x += 0.62) m(new THREE.SphereGeometry(0.014, 10, 8), M.brass, x + 0.51, 0.74, 0.69, null, false);
  for (const [a, b] of [[0.1, 0.85], [0.9, 1.67], [3.33, 3.97]]) m(new THREE.SphereGeometry(0.014, 10, 8), M.brass, b - 0.06, 1.58, 0.45, null, false);
  // dishes left in the sink
  for (let i = 0; i < 4; i++) { const p = m(new THREE.CylinderGeometry(0.12, 0.09, 0.02, 28), ceramicCream, 2.42 + i * 0.02, 0.73 + i * 0.022, 0.37, null); p.rotation.z = 0.35; p.rotation.x = 0.1; }
  const mug = (x, y, z, mat, ry = 0) => { const g = grp(x, y, z, ry); m(new THREE.CylinderGeometry(0.042, 0.038, 0.095, 20, 1, true), mat, 0, 0.0475, 0, g).material.side = THREE.DoubleSide; m(new THREE.CircleGeometry(0.038, 20), mat, 0, 0.003, 0, g).rotation.x = -PI / 2; m(new THREE.TorusGeometry(0.025, 0.007, 8, 14, PI), mat, 0.045, 0.05, 0, g).rotation.z = -PI / 2; return g; };
  mug(1.3, 0.9, 0.35, ceramicBlue, 0.4); mug(1.45, 0.9, 0.5, ceramicCream, 2); mug(3.6, 0.9, 0.3, ceramicBlue, 1);
  // jars of something by the window
  for (let i = 0; i < 4; i++) { const x = 3.35 + i * 0.13; m(new THREE.CylinderGeometry(0.045, 0.045, 0.16 + (i % 2) * 0.05, 20), glassClear, x, 0.98 + (i % 2) * 0.025, 0.2); m(new THREE.CylinderGeometry(0.046, 0.046, 0.025, 20), M.brass, x, 1.07 + (i % 2) * 0.05, 0.2); m(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 16), new THREE.MeshStandardMaterial({ color: [0x5a3a20, 0x8a7a50, 0x3a2a1a, 0x9a8a70][i], roughness: 1 }), x, 0.945, 0.2); }
  // kettle on the stove
  const kg = grp(0.38, 0.94, 1.55);
  const kp = []; for (let i = 0; i <= 12; i++) { const t = i / 12; kp.push(new THREE.Vector2(0.001 + Math.sin(t * PI * 0.92) * 0.1 + (t < 0.2 ? t * 0.1 : 0), t * 0.2)); }
  m(new THREE.LatheGeometry(kp, 28), M.steel, 0, 0, 0, kg);
  const sp = m(new THREE.CylinderGeometry(0.008, 0.016, 0.12, 10), M.steel, 0.1, 0.1, 0, kg); sp.rotation.z = -0.9;
  m(new THREE.TorusGeometry(0.07, 0.01, 8, 20, PI), rubber, 0, 0.2, 0, kg);
  // cutting board and a knife
  h.box(1.9, 0.9, 0.12, 2.05, 0.915, 0.42, M.oak);
  const kn = grp(0.9, 0.905, 0.45, 0.4); m(new THREE.BoxGeometry(0.2, 0.002, 0.025), M.steel, 0.1, 0, 0, kn); m(new THREE.BoxGeometry(0.1, 0.018, 0.022), M.dark, -0.05, 0.008, 0, kn);
  // utensil rail
  h.box(0.2, 1.35, 0.08, 1.6, 1.36, 0.1, M.steel);
  for (let i = 0; i < 5; i++) { const x = 0.35 + i * 0.27; m(new THREE.CylinderGeometry(0.004, 0.004, 0.25), M.steel, x, 1.22, 0.11); m(i % 2 ? new THREE.SphereGeometry(0.03, 12, 8, 0, PI * 2, 0, PI / 2) : new THREE.BoxGeometry(0.05, 0.07, 0.004), M.steel, x, 1.08, 0.11).rotation.x = i % 2 ? PI : 0; }
  // bowl with a spoon and a newspaper on the table
  const bowl = m(new THREE.SphereGeometry(0.08, 24, 12, 0, PI * 2, PI / 2, PI / 2), ceramicCream, 2.0, 0.84, 2.8); bowl.material = bowl.material.clone(); bowl.material.side = THREE.DoubleSide;
  m(new THREE.BoxGeometry(0.16, 0.004, 0.014), M.steel, 2.05, 0.82, 2.8).rotation.z = 0.5;
  const np = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), T.envelope(['EVENING POST', 'Search continues', 'for missing child'])); np.rotation.x = -PI / 2; np.rotation.z = 0.3; np.position.set(2.75, 0.762, 3.0); S.add(np);
  // a stopped wall clock
  const ck = grp(4.92, 2.0, 3.9, -PI / 2);
  m(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 40), M.dark, 0, 0, 0.02, ck).rotation.x = PI / 2;
  const cf = new THREE.Mesh(new THREE.CircleGeometry(0.14, 40), new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.6 })); cf.position.z = 0.041; ck.add(cf);
  for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; m(new THREE.BoxGeometry(0.006, 0.02, 0.002), M.black, Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.043, ck, false).rotation.z = -a; }
  const hand = (len, a) => { const g = new THREE.Group(); g.position.z = 0.045; g.rotation.z = -a; ck.add(g); m(new THREE.BoxGeometry(0.006, len, 0.002), M.black, 0, len / 2, 0, g, false); };
  hand(0.07, 3.3 / 12 * PI * 2); hand(0.11, 17 / 60 * PI * 2);
  // towel on the oven door
  const tw = new THREE.PlaneGeometry(0.28, 0.36, 8, 10); const tp = tw.attributes.position; for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getY(i) * 20) * 0.006); tw.computeVertexNormals();
  const towelK = new THREE.Mesh(tw, T.towel([180, 160, 120])); towelK.position.set(0.76, 0.52, 1.38); towelK.rotation.y = PI / 2; S.add(towelK);

  // ---------------- living room ----------------
  // fireplace tools
  const ft = grp(13.2, 0, 3.75);
  m(new THREE.CylinderGeometry(0.1, 0.12, 0.02, 16), M.black, 0, 0.01, 0, ft); m(new THREE.CylinderGeometry(0.008, 0.008, 0.72), M.black, 0, 0.36, 0, ft);
  for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; const t = m(new THREE.CylinderGeometry(0.006, 0.006, 0.65), M.black, Math.cos(a) * 0.05, 0.38, Math.sin(a) * 0.05, ft); t.rotation.z = Math.cos(a) * 0.06; m(new THREE.SphereGeometry(0.014, 8, 6), M.brass, Math.cos(a) * 0.05, 0.72, Math.sin(a) * 0.05, ft); }
  // painting between the windows
  h.frame(8.95, 1.62, 0.085, 0.6, 0.46, 0, T.painting(), M.brass);
  // side table with a lamp next to the armchair
  h.box(11.25, 0.55, 4.2, 11.65, 0.58, 4.6, M.dark); for (const [x, z] of [[11.28, 4.23], [11.62, 4.23], [11.28, 4.57], [11.62, 4.57]]) h.box(x - 0.015, 0, z - 0.015, x + 0.015, 0.55, z + 0.015, M.dark);
  h.collide(11.25, 4.2, 11.65, 4.6);
  m(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 16), ceramicBlue, 11.45, 0.705, 4.4); m(new THREE.CylinderGeometry(0.1, 0.17, 0.22, 24, 1, true), M.lampshade, 11.45, 0.94, 4.4);
  // books pulled out onto the floor
  for (let i = 0; i < 7; i++) { const b = m(new RoundedBoxGeometry(0.16, 0.03 + Math.random() * 0.02, 0.23, 1, 0.004), h.bookMat(new THREE.Color().setHSL(Math.random(), 0.3, 0.2)), 12.2 + Math.random() * 0.9, 0.02 + (i > 4 ? 0.035 : 0), 4.15 + Math.random() * 0.25); b.rotation.y = Math.random() * PI; }
  // newspapers stacked by the sofa
  const paperM = T.envelope(['']);
  for (let i = 0; i < 9; i++) h.box(8.0 - 0.2, i * 0.012, 3.85, 8.0 + 0.2, i * 0.012 + 0.011, 4.15, paperM);
  // plaster fallen from a ceiling crack
  const plasterM = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 1 });
  for (let i = 0; i < 14; i++) { const c = m(new THREE.DodecahedronGeometry(0.015 + Math.random() * 0.04, 0), plasterM, 7.2 + Math.random() * 0.6, 0.01, 2.0 + Math.random() * 0.5); c.scale.y = 0.4; c.rotation.set(Math.random(), Math.random(), 0); }

  // ---------------- hall ----------------
  // leaves blown in under the front door, mail on the mat
  const leafMs = [T.leaf(), T.leaf(), T.leaf()];
  for (let i = 0; i < 30; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.07), leafMs[i % 3]); l.rotation.set(-PI / 2 + (Math.random() - 0.5) * 0.4, 0, Math.random() * PI * 2); l.position.set(13.1 + Math.random() * 0.8, 0.008 + Math.random() * 0.005, 5.4 + Math.random() * 1.3); S.add(l); }
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), T.fabric(55, [90, 70, 50])); mat.rotation.x = -PI / 2; mat.rotation.z = PI / 2; mat.position.set(13.55, 0.006, 6.0); mat.receiveShadow = true; S.add(mat);
  const env = [['Current Resident', '14 Alder Lane'], [h.name, '14 Alder Lane'], ['FINAL NOTICE', 'Current Resident']];
  env.forEach((e, i) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), T.envelope(e)); p.rotation.x = -PI / 2; p.rotation.z = Math.random() * 0.8; p.position.set(13.5 + (Math.random() - 0.5) * 0.3, 0.01 + i * 0.002, 5.9 + (Math.random() - 0.5) * 0.3); S.add(p); });
  // thermostat, umbrella stand
  m(new RoundedBoxGeometry(0.09, 0.12, 0.03, 2, 0.01), plastic, 7.3, 1.5, 5.085);
  const us = grp(13.72, 0, 5.32); m(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 20, 1, true), M.brass, 0, 0.25, 0, us).material.side = THREE.DoubleSide;
  const umb = m(new THREE.ConeGeometry(0.05, 0.75, 8), T.fabric(56, [30, 30, 36]), 0.02, 0.55, 0, us); umb.rotation.z = 0.08; m(new THREE.TorusGeometry(0.03, 0.006, 6, 12, PI), M.dark, 0.04, 0.96, 0, us);

  // ---------------- bathroom ----------------
  h.box(3.9, 1.08, 8.4, 3.93, 1.1, 9.3, M.steel);
  const tg = new THREE.PlaneGeometry(0.5, 0.9, 10, 30); const tgp = tg.attributes.position;
  for (let i = 0; i < tgp.count; i++) { const y = tgp.getY(i); const ang = y > 0 ? 0 : 0; const z = y > 0.25 ? -(y - 0.25) * 1.0 : 0; tgp.setXYZ(i, tgp.getX(i), y > 0.25 ? 0.25 - Math.max(0, (y - 0.25)) * 0.0 : y, z + Math.sin(tgp.getX(i) * 18) * 0.004); }
  tg.computeVertexNormals();
  const towelB = new THREE.Mesh(tg, T.towel([150, 170, 160])); towelB.position.set(3.86, 0.83, 8.85); towelB.rotation.y = -PI / 2; towelB.castShadow = true; S.add(towelB);
  // cup with two toothbrushes, a small one and a smaller one
  m(new THREE.CylinderGeometry(0.03, 0.026, 0.1, 16), glassClear, 0.32, 0.93, 8.93);
  for (const [dx, c, l] of [[-0.008, 0x3a7ad0, 0.17], [0.01, 0xd04a7a, 0.15]]) { const b = m(new THREE.CylinderGeometry(0.004, 0.004, l, 6), new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }), 0.32 + dx, 0.98, 8.93); b.rotation.z = dx * 18; }
  m(new RoundedBoxGeometry(0.08, 0.025, 0.055, 2, 0.01), new THREE.MeshStandardMaterial({ color: 0xd8c8a8, roughness: 0.5 }), 0.3, 0.9, 8.5);
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), T.towel([120, 140, 130])); bm.rotation.x = -PI / 2; bm.position.set(0.95, 0.006, 10.85); bm.receiveShadow = true; S.add(bm);
  m(new THREE.CylinderGeometry(0.055, 0.055, 0.1, 20), new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 1 }), 3.88, 0.7, 11.1).rotation.x = PI / 2;
  h.box(3.2, 1.45, 11.75, 3.75, 1.47, 11.93, M.porcelain);
  for (let i = 0; i < 4; i++) m(new THREE.CylinderGeometry(0.025, 0.025, 0.12 + Math.random() * 0.08, 12), new THREE.MeshPhysicalMaterial({ color: [0x8a6a3a, 0x3a5a7a, 0xdddddd, 0x6a3a3a][i], roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.8 }), 3.28 + i * 0.13, 1.53, 11.84);

  // ---------------- child's room ----------------
  h.box(8.4, 0, 9.8, 8.93, 1.6, 11.05, M.paintBlue); h.collide(8.4, 9.8, 8.93, 11.05);
  h.box(8.39, 0.05, 10.42, 8.4, 1.55, 10.43, M.black);
  for (const z of [10.25, 10.6]) m(new THREE.SphereGeometry(0.015, 10, 8), M.brass, 8.38, 0.95, z);
  h.frame(8.0, 1.55, 7.085, 0.42, 0.56, 0, T.poster(), M.paint).children[0].visible = false;
  const rr = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), T.rug(93)); rr.rotation.x = -PI / 2; rr.position.set(6.7, 0.005, 9.6); rr.receiveShadow = true; S.add(rr);
  h.floorZones.unshift({ x0: 5.9, z0: 8.8, x1: 7.5, z1: 10.4, surface: 'rug' });
  // two pairs of the same small shoes
  const shoe = (x, z, ry, mat) => { const g = grp(x, 0, z, ry); m(new RoundedBoxGeometry(0.065, 0.05, 0.16, 2, 0.02), mat, 0, 0.025, 0, g); m(new RoundedBoxGeometry(0.06, 0.012, 0.165, 2, 0.005), rubber, 0, 0.006, 0, g); };
  const sm = new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: 0.5 });
  shoe(5.35, 11.6, 0.1, sm); shoe(5.45, 11.62, 0.05, sm); shoe(5.7, 11.58, -0.1, sm); shoe(5.8, 11.6, -0.05, sm);
  // books and a lamp on the desk
  for (let i = 0; i < 4; i++) h.box(8.5, 0.74 + i * 0.03, 8.15, 8.75, 0.77 + i * 0.03, 8.5, h.bookMat(new THREE.Color().setHSL(Math.random(), 0.5, 0.3)));
  m(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 16), M.steel, 8.7, 0.75, 9.0); const arm = m(new THREE.CylinderGeometry(0.008, 0.008, 0.35), M.steel, 8.7, 0.92, 9.0); arm.rotation.x = 0.3;
  m(new THREE.ConeGeometry(0.07, 0.1, 16, 1, true), M.steel, 8.7, 1.07, 8.92).rotation.x = 2.2;

  // ---------------- parents' room ----------------
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), T.rug(94)); pr.rotation.x = -PI / 2; pr.position.set(12.4, 0.005, 8.8); pr.receiveShadow = true; S.add(pr);
  h.chair(10.9, 10.7, PI * 0.8);
  const cl = new THREE.PlaneGeometry(0.5, 0.8, 10, 16); const clp = cl.attributes.position; for (let i = 0; i < clp.count; i++) clp.setZ(i, Math.sin(clp.getX(i) * 14) * 0.02 + Math.cos(clp.getY(i) * 8) * 0.01); cl.computeVertexNormals();
  const cloth = new THREE.Mesh(cl, T.fabric(57, [60, 60, 80])); cloth.position.set(10.85, 0.75, 10.55); cloth.rotation.set(-0.4, PI * 0.8, 0); cloth.castShadow = true; S.add(cloth);
  shoe(13.1, 10.6, 1.2, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 })); shoe(13.25, 10.7, 1.4, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 }));
  const wp = h.frame(9.35, 1.13, 9.4, 0.18, 0.24, PI / 2, T.familyPhoto(), M.brass); wp.rotation.x = 0; wp.rotateX(-0.2);
  for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.29), paperM); p.rotation.x = -PI / 2; p.rotation.z = Math.random() * 6; p.position.set(10.0 + Math.random() * 1.5, 0.007 + i * 0.001, 9.0 + Math.random() * 1.5); S.add(p); }

  // ---------------- nursery ----------------
  // a doll face-down on the floor
  const doll = grp(-1.1, 0.04, 7.35, 0.7); const dskin = new THREE.MeshStandardMaterial({ color: 0xe8d4c0, roughness: 0.5 }), ddress = T.fabric(58, [180, 190, 210]);
  m(new THREE.SphereGeometry(0.055, 16, 12), dskin, 0, 0, -0.16, doll); m(new THREE.CapsuleGeometry(0.045, 0.12, 4, 10), ddress, 0, 0, 0, doll).rotation.x = PI / 2;
  for (const s of [-1, 1]) { m(new THREE.CapsuleGeometry(0.014, 0.08, 4, 8), dskin, s * 0.06, 0, -0.04, doll).rotation.set(PI / 2, 0, s * 0.5); m(new THREE.CapsuleGeometry(0.017, 0.1, 4, 8), dskin, s * 0.025, 0, 0.14, doll).rotation.x = PI / 2; }
  m(new THREE.SphereGeometry(0.058, 16, 12, 0, PI * 2, 0, PI * 0.6), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.8 }), 0, 0.01, -0.165, doll).rotation.x = -PI / 2;
  // music box on the windowsill
  const mb = grp(-3.82, 0.91, 6.25, PI / 2); m(new RoundedBoxGeometry(0.14, 0.07, 0.1, 2, 0.01), M.oak, 0, 0.035, 0, mb); const lid = m(new RoundedBoxGeometry(0.14, 0.015, 0.1, 2, 0.005), M.oak, 0, 0.075, -0.045, mb); lid.rotation.x = -1.2; lid.position.set(0, 0.11, -0.07);
  m(new THREE.CylinderGeometry(0.004, 0.004, 0.06), M.brass, 0.085, 0.035, 0, mb).rotation.z = PI / 2;
  // building blocks spelling part of a name
  const bl = h.name.toUpperCase().slice(0, 3);
  for (let i = 0; i < bl.length; i++) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = ['#c84a3a', '#3a6ac8', '#d8b030'][i % 3]; x.fillRect(0, 0, 64, 64); x.fillStyle = '#f4ecd8'; x.font = 'bold 44px Georgia'; x.textAlign = 'center'; x.fillText(bl[i], 32, 48);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const b = m(new RoundedBoxGeometry(0.07, 0.07, 0.07, 2, 0.006), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), -2.3 + i * 0.085, 0.035, 5.6); b.rotation.y = PI + (Math.random() - 0.5) * 0.2;
  }
}
