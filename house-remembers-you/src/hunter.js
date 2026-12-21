// The other child plays hide and seek. It walks the ground floor on a graph of
// waypoints, opens doors, looks for you with eyes and ears, and comes for you.
import * as THREE from 'three';
import { makeFigure, POSES } from './figures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NODES = {
  K1: [3.9, 1.6], K2: [3.0, 4.3], KL: [5.0, 2.5], KH: [3.0, 5.0],
  L1: [6.3, 2.2], L2: [7.6, 1.0], L3: [10.0, 0.8], L4: [12.2, 1.0], L5: [9.6, 4.1], L6: [7.9, 3.9], LH: [9.5, 5.0],
  H0: [0.7, 6.0], H1: [2.0, 6.0], H2: [3.0, 6.0], H3: [6.5, 6.0], H4: [9.5, 6.0], H5: [11.5, 6.0], H6: [13.0, 6.0],
  Bd: [2.0, 7.0], B1: [2.0, 8.6], B2: [2.5, 10.4],
  Cd: [6.5, 7.0], C1: [6.5, 8.3], C2: [6.6, 10.4],
  Pd: [11.5, 7.0], P1: [11.0, 8.2], P2: [10.6, 10.6],
  Nd: [0.0, 6.0], N1: [-1.2, 6.0], N2: [-2.2, 5.6],
};
const EDGES = ['K1-K2', 'K1-KL', 'K2-KH', 'KH-H2', 'KL-L1', 'L1-L2', 'L2-L3', 'L3-L4', 'L1-L6', 'L6-L5', 'L3-L5', 'L5-LH', 'LH-H4',
  'H0-H1', 'H1-H2', 'H2-H3', 'H3-H4', 'H4-H5', 'H5-H6', 'H1-Bd', 'Bd-B1', 'B1-B2', 'H3-Cd', 'Cd-C1', 'C1-C2', 'H5-Pd', 'Pd-P1', 'P1-P2', 'H0-Nd', 'Nd-N1', 'N1-N2'];

export class Hunter {
  constructor(game, story) {
    this.g = game; this.st = story; this.s = game.sound; this.h = game.house;
    this.adj = {}; for (const k in NODES) this.adj[k] = [];
    for (const e of EDGES) { const [a, b] = e.split('-'); this.adj[a].push(b); this.adj[b].push(a); }
    this.state = 'off'; this.path = []; this.t = 0;
    this.fig = makeFigure({ h: 1.2, kind: 'other', child: true });
    this.fig.opacity = 1; this.fig.targetOpacity = 1; this.fig.root.visible = false; this.fig.update(0, 0);
    this.fig.root.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    // not a child any more: stretched thin, arms hanging past its knees, long hooked fingers, a neck too long
    const bone = n => this.fig.root.getObjectByName(n);
    const net = {}; // wanted overall scale per bone; each bone's own scale divides out what its parent already gave it
    for (const sd of ['Left', 'Right']) {
      net[sd + 'Arm'] = [0.8, 1.3, 0.8]; net[sd + 'ForeArm'] = [0.78, 1.55, 0.78]; net[sd + 'Hand'] = [0.85, 1.5, 0.85];
      for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) net[`${sd}Hand${f}${k}`] = [0.8, k === 3 ? 1.9 : 1.5, 0.8];
      net[sd + 'UpLeg'] = [0.82, 1.15, 0.82]; net[sd + 'Leg'] = [0.78, 1.25, 0.78]; net[sd + 'Foot'] = [0.9, 1, 1.1];
    }
    net.Spine = [0.86, 1.08, 0.8]; net.Spine1 = [0.84, 1.12, 0.78]; net.Spine2 = [0.86, 1.12, 0.8]; net.Neck = [0.8, 1.6, 0.8]; net.Head = [0.95, 1.06, 1];
    this.fig.root.traverse(b => { if (!b.isBone) return; const want = net[b.name] || null; const par = b.parent && b.parent.isBone ? (b.parent.userData.net || [1, 1, 1]) : [1, 1, 1]; const w = want || par; b.userData.net = w; b.scale.set(w[0] / par[0], w[1] / par[1], w[2] / par[2]); });
    this.ground = ['LeftHand', 'RightHand', 'LeftLeg', 'RightLeg', 'LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot'].map(bone).filter(Boolean);
    this.crawl = 0;
    game.scene.add(this.fig.root);
    this.makeTraces(game.scene);
    this.pos = V(0, 0, 0); this.dir = 0; this.speed = 0; this.walkT = 0; this.stepT = 0;
    this.lastSeen = -99; this.lastKnown = null; this.seenHide = false;
    this.active = false; this.quietT = 0;
  }

  // ---------------------------------------------------------------- graph helpers
  nodePos(k) { const n = NODES[k]; return V(n[0], 0, n[1]); }
  usable(a, b) {
    if ((a === 'Nd' || b === 'Nd') && this.h.refs.nurseryDoor.locked) return false;
    return true;
  }
  nearest(p, visible = false) {
    let best = null, bd = 1e9;
    for (const k in NODES) { if (k.startsWith('N') && this.h.refs.nurseryDoor.locked) continue; const n = NODES[k]; const d = (n[0] - p.x) ** 2 + (n[1] - p.z) ** 2; if (d < bd && (!visible || !this.blocked(p.x, p.z, n[0], n[1]))) { bd = d; best = k; } }
    return best || 'H3';
  }
  route(from, to) { // breadth first: the graph is small
    const prev = { [from]: null }, q = [from];
    while (q.length) { const c = q.shift(); if (c === to) break; for (const n of this.adj[c]) if (!(n in prev) && this.usable(c, n)) { prev[n] = c; q.push(n); } }
    if (!(to in prev)) return [];
    const out = []; for (let c = to; c; c = prev[c]) out.unshift(c); return out;
  }
  // does a wall or closed door lie between two points?
  blocked(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const c of this.h.colliders) {
      if (!c.on || (c.lv || 0) !== 0) continue;
      let t0 = 0, t1 = 1;
      for (const [p, d, lo, hi] of [[ax, dx, c.x0, c.x1], [az, dz, c.z0, c.z1]]) {
        if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
        let a = (lo - p) / d, b = (hi - p) / d; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < 1 && t1 > 0) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- control
  place(k) { const p = this.nodePos(k); this.pos.copy(p); this.node = k; this.path = []; this.fig.root.position.copy(p); this.fig.root.visible = true; }
  // start (or restart) a round: it counts somewhere you can hear, then looks
  async begin(fromNode) {
    const g = this.g;
    this.active = true; this.state = 'counting'; this.fig.root.visible = false;
    const far = fromNode || this.farNode();
    this.place(far); this.fig.root.visible = false;
    const p = this.nodePos(far).setY(1.0);
    const nums = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    g.say(`<i>A child's voice, somewhere in the house:</i> "...${nums.slice(0, 3).join('... ')}..."`, 4);
    for (let i = 0; i < nums.length; i++) { if (!this.active) return; const d = this.s.voice(nums[i], { key: 'H:' + nums[i], f0: 300, whisper: i % 3 === 2, pos: p, vol: 0.14 }) || 0; await g.wait(Math.max(1.0, d + 0.15)); } // never count over itself
    if (!this.active) return;
    g.say('"...twenty-eight... twenty-nine... thirty."', 3); await g.wait(1.6);
    this.s.voice('ready or not', { key: 'H:ready or not', f0: 320, pos: p, vol: 0.2 }); g.say('"Ready or not... here I come."', 3);
    await g.wait(1.2);
    if (!this.active) return;
    this.fig.root.visible = true; this.state = 'patrol'; this.roundT = 75 + Math.random() * 40; this.pickPatrol();
  }
  stop() { this.active = false; this.state = 'off'; this.fig.root.visible = false; }
  pause(on) { this.paused = on; if (on) this.fig.root.visible = false; else if (this.active && this.state !== 'counting' && this.state !== 'quiet') this.fig.root.visible = true; }
  farNode() {
    const gp = this.g.pos; const ks = Object.keys(NODES).filter(k => !k.startsWith('N') && !k.endsWith('d') && !['KH', 'LH', 'KL'].includes(k));
    ks.sort((a, b) => this.nodePos(b).distanceToSquared(gp) - this.nodePos(a).distanceToSquared(gp));
    return ks[(Math.random() * 4) | 0];
  }
  pickPatrol() {
    const g = this.g; const ks = Object.keys(NODES).filter(k => !k.endsWith('d') && this.nearest(this.pos) !== k);
    // drift towards where you are about half the time, so it never goes far
    let target;
    if (g.level === 0 && !g.outdoors && Math.random() < 0.55) target = this.nearest(g.pos);
    else target = ks[(Math.random() * ks.length) | 0];
    this.goTo(target);
  }
  goTo(k) { this.path = this.route(this.nearest(this.pos), k).map(n => this.nodePos(n)); this.goal = k; }

  // ---------------------------------------------------------------- per frame
  canSee() {
    const g = this.g;
    if (g.level !== 0 || g.outdoors || this.state === 'counting') return false;
    const pp = g.pos, d = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
    if (g.hidden) return false;
    const range = g.flashOn ? 11 : 4.5;
    if (d > range) return false;
    const fx = Math.sin(this.dir), fz = Math.cos(this.dir), dot = ((pp.x - this.pos.x) * fx + (pp.z - this.pos.z) * fz) / Math.max(d, 1e-3);
    if (d > 1.6 && dot < 0.35 && !(g.flashOn && dot > -0.2 && d < 5)) return false;
    return !this.blocked(this.pos.x, this.pos.z, pp.x, pp.z);
  }
  canHear() {
    const g = this.g; if (g.level !== 0 || g.hidden) return false;
    const d = Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z);
    return (g.running && d < 8) || (g.bobAmt > 0.3 && d < 2.8);
  }

  update(dt) {
    const g = this.g;
    if (!this.active || this.paused || g.busy && !this.catching) return;
    if (this.state === 'counting' || this.catching) return;
    this.t += dt;
    if (this.state === 'quiet') { this.quietT -= dt; if (this.quietT <= 0) this.begin(); return; }

    const sees = this.canSee();
    if (sees) {
      if (this.state !== 'chase') { this.s.sting(0.25); this.s.shriek(this.pos.clone().setY(1.2), 0.35); g.flicker = 0.3; this.s.voice('found you', { key: 'H:found you', f0: 320, whisper: true, pos: this.pos.clone().setY(1), vol: 0.18 }); }
      this.state = 'chase'; this.lastSeen = this.t; this.lastKnown = g.pos.clone();
    } else if (this.state !== 'chase' && this.canHear()) { this.state = 'investigate'; this.lastKnown = g.pos.clone(); this.goTo(this.nearest(this.lastKnown, true)); }
    // it saw you hide
    if (g.hidden && this.t - this.lastSeen < 1.6 && this.state === 'chase') { this.seenHide = g.hidden; }

    let target = null, speed = 0.85;
    if (this.state === 'chase') {
      speed = 2.05;
      if (this.seenHide && g.hidden === this.seenHide) { target = this.seenHide.reach; if (this.pos.distanceTo(target) < 0.35) return this.catchPlayer(true); }
      else if (sees) target = g.pos;
      else if (this.t - this.lastSeen < 3.5) {
        if (!this.path.length) this.goTo(this.nearest(this.lastKnown, true));
        target = this.path[0] || this.lastKnown;
        if (!this.blocked(this.pos.x, this.pos.z, this.lastKnown.x, this.lastKnown.z)) target = this.lastKnown;
      } else { this.state = 'search'; this.searchT = 7; this.goTo(this.nearest(this.lastKnown)); }
      if (!g.hidden && Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z) < 0.72) return this.catchPlayer(false);
    }
    if (this.state === 'search') {
      speed = 1.2; this.searchT -= dt;
      if (!this.path.length) { if (this.searchT <= 0) { this.state = 'patrol'; this.pickPatrol(); } else this.goTo(Object.keys(NODES).filter(k => this.adj[this.nearest(this.pos)].includes(k))[0] || 'H3'); }
    }
    if (this.state === 'investigate') { speed = 1.25; if (!this.path.length) { this.state = 'search'; this.searchT = 4; } }
    if (this.state === 'patrol') {
      this.roundT -= dt;
      if (this.roundT <= 0 && !this.inView()) { this.state = 'quiet'; this.quietT = 30 + Math.random() * 25; this.fig.root.visible = false; return; }
      if (!this.path.length) { this.pauseT = (this.pauseT ?? 0) - dt; if (this.pauseT <= 0) { this.pauseT = 1.5 + Math.random() * 3; this.pickPatrol(); } }
    }
    if (!target && this.path.length) target = this.path[0];

    // move
    if (target) {
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.12 && target === this.path[0]) this.path.shift();
      else if (d > 0.01) {
        const step = Math.min(d, speed * dt);
        let nx = this.pos.x + dx / d * step, nz = this.pos.z + dz / d * step;
        if (this.state === 'chase' && target === g.pos) [nx, nz] = g.collide(nx, nz, 0.2, 0);
        this.pos.x = nx; this.pos.z = nz;
        let want = Math.atan2(dx, dz), da = want - this.dir; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
        this.dir += da * (1 - Math.exp(-dt * (this.state === 'chase' ? 10 : 4)));
        this.speed = speed;
        this.openDoors();
      }
    } else this.speed = 0;
    this.animate(dt);
    this.nearby(dt);
  }
  inView() {
    const cam = this.g.camera, p = this.pos.clone().setY(0.9), v = p.clone().project(cam);
    return Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && v.z < 1 && this.g.level === 0 && !this.blocked(this.g.pos.x, this.g.pos.z, this.pos.x, this.pos.z);
  }
  openDoors() {
    for (const d of this.h.doors) {
      if (d.locked || d.target > 0.5 || d === this.h.refs.frontDoor || d === this.h.refs.backDoor) continue;
      if (Math.hypot(d.pos.x - this.pos.x, d.pos.z - this.pos.z) < 0.9) { d.slam = this.state === 'chase'; d.target = 1; this.s.door(d.pos, true); }
    }
  }
  animate(dt) {
    const f = this.fig, r = f.root, J = f.J, chase = this.state === 'chase', g = this.g;
    r.position.set(this.pos.x, 0, this.pos.z); r.rotation.y = this.dir;
    // its jaw hangs open; when it comes for you it gapes
    f.jawOpen = chase ? 1.0 + Math.sin(this.t * 1.3) * 0.25 : 0.3 + Math.sin(this.t * 0.4) * 0.1;
    const vis = r.visible; f.update(dt, this.t); r.visible = vis;
    // eyeshine: when your torch is on it and it faces you, its eyes light up
    if (f.P && f.P.eyeM && !this.catching) { const dx = g.pos.x - this.pos.x, dz = g.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, facing = (dx * Math.sin(this.dir) + dz * Math.cos(this.dir)) / d;
      f.P.eyeM.emissiveIntensity = g.flashOn && d < 14 ? Math.max(0, facing) ** 3 * 2.2 : 0.08; }
    this.walkT += dt * (2.5 + this.speed * (chase ? 5.5 : 4.2));
    this.traces(dt);
    this.sounds(dt);
    // drops to all fours to run
    this.crawl += ((chase && this.speed > 0 ? 1 : 0) - this.crawl) * Math.min(1, dt * 5);
    // it moves like a film with frames missing: now and then the pose freezes for a moment while it keeps coming
    this.holdT = (this.holdT ?? 0) - dt;
    if (this.holdT <= 0 && Math.random() < dt * (chase ? 2.2 : this.dist < 6 ? 0.8 : 0.2)) this.holdT = 0.07 + Math.random() * 0.16;
    if (this.holdT > 0 && this.posed) { for (const j in this.posed) J[j].rotation.copy(this.posed[j]); this.groundIt(); return this.steps(dt); }
    const c = this.crawl, k = this.speed / 2.05, mv = this.speed > 0 ? 1 : 0, ph = this.walkT;
    // upright: it drags its right leg, arms dead at its sides
    const sw = Math.sin(ph) * (0.25 + k * 0.3) * mv;
    const up = {
      hips: [0, sw * 0.1, 0.06 + Math.sin(ph) * 0.05 * mv], torso: [0.14, 0, -0.06],
      hpL: [sw, 0, 0], hpR: [-sw * 0.45, 0, 0.04], knL: [Math.max(0, -sw) * 1.1, 0, 0], knR: [Math.max(0, sw) * 0.25, 0, 0],
      shL: [-sw * 0.2, 0, 0.05], shR: [sw * 0.15, 0, -0.05], elL: [-0.05, 0, 0], elR: [-0.05, 0, 0], neck: [0.25, 0, 0.15], head: [0.05, 0, 0.62],
    };
    // on all fours: body low and level, limbs in diagonal pairs like a spider, head craned up at you
    const A = 1.3, cs = Math.sin(ph) * 0.42 * mv, cc = Math.cos(ph) * mv;
    const dn = {
      hips: [A, 0, Math.sin(ph) * 0.07], torso: [0.1, Math.sin(ph) * 0.1, 0],
      hpL: [-A - 0.6 + cs, 0, 0.55], hpR: [-A - 0.6 - cs, 0, -0.55], knL: [1.2 + Math.max(0, cc) * 0.5, 0, 0], knR: [1.2 + Math.max(0, -cc) * 0.5, 0, 0],
      shL: [-A - 0.25 - cs * 1.1, 0, 0.75], shR: [-A - 0.25 + cs * 1.1, 0, -0.75], elL: [-0.9 - Math.max(0, -cc) * 0.5, 0, 0], elR: [-0.9 - Math.max(0, cc) * 0.5, 0, 0],
      neck: [-0.95, 0, 0.1], head: [-1.0, 0, 0.3],
    };
    for (const j in up) { const u = up[j], d = dn[j]; J[j].rotation.set(u[0] + (d[0] - u[0]) * c, u[1] + (d[1] - u[1]) * c, u[2] + (d[2] - u[2]) * c); }
    // the head hangs over too far on its long neck, and every so often snaps the other way or straight up
    this.twitch = (this.twitch ?? 0) - dt;
    if (this.twitch <= 0) { this.twitch = 1.2 + Math.random() * 3; this.tw = 0.2; this.twTo = Math.random() < 0.5 ? -0.6 : Math.random() < 0.5 ? 0 : 1.2; this.twY = (Math.random() - 0.5) * 1.4; }
    this.tw = Math.max(0, (this.tw ?? 0) - dt);
    if (this.tw > 0) { J.head.rotation.z = this.twTo; J.head.rotation.y = this.twY; }
    this.posed = this.posed || {}; for (const j in J) (this.posed[j] = this.posed[j] || new THREE.Euler()).copy(J[j].rotation);
    this.groundIt();
    this.steps(dt);
  }
  // whatever pose it is in, its lowest hand, knee or foot rests on the floor
  groundIt() {
    const body = this.fig.body; if (!body || !this.ground.length) return;
    body.position.y = 0; this.fig.root.updateMatrixWorld(true);
    let lo = 1e9; const v = new THREE.Vector3(); for (const b of this.ground) { b.getWorldPosition(v); lo = Math.min(lo, v.y); }
    body.position.y = -(lo - this.fig.root.position.y) + 0.025 + (this.crawl > 0.5 ? 0.03 : 0);
  }
  // a wet clicking in its throat when it is close, and a hiss when it sees you
  sounds(dt) {
  }
  steps(dt) {
    if (this.speed <= 0) return;
    this.stepT -= dt;
    if (this.stepT <= 0) {
      this.stepT = Math.PI / (2.5 + this.speed * 4.2); this.foot = -(this.foot || 1);
      const surf = this.h.surfaceAt(this.pos.x, this.pos.z);
      this.s.footstep(surf === 'tile' ? 'tile' : 'rug', this.pos.clone().setY(0.1), this.state === 'chase' ? 0.6 : 0.35);
      if (surf !== 'grass') this.footprint(this.foot);
    }
  }

  // ---------------------------------------------------------------- what it leaves behind
  // wet footprints that slowly dry, and water dripping off its hem and hair
  makeTraces(scene) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    const blob = (px, py, rx, ry, a) => { const gr = x.createRadialGradient(px, py, 0, px, py, Math.max(rx, ry)); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.translate(px, py); x.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); x.translate(-px, -py); x.fillStyle = gr; x.beginPath(); x.arc(px, py, Math.max(rx, ry), 0, 6.283); x.fill(); x.restore(); };
    blob(30, 98, 13, 20, 0.9); blob(34, 62, 15, 22, 0.75); blob(24, 76, 8, 12, 0.5); // heel, ball, the outer edge
    [[24, 30, 6], [33, 27, 4.5], [40, 29, 4], [46, 33, 3.5], [51, 38, 3]].forEach(([tx, ty, r]) => blob(tx, ty, r, r * 1.2, 0.9)); // toes
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(0.11, 0.22); geo.rotateX(-Math.PI / 2);
    this.prints = [];
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0c0a08, alphaMap: tex, transparent: true, opacity: 0, roughness: 0.12, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.visible = false; m.renderOrder = -1; m.userData.age = 99; scene.add(m); this.prints.push(m);
    }
    this.printI = 0;
    const N = 18, pos = new Float32Array(N * 3); this.dripV = new Float32Array(N); this.dripG = new THREE.BufferGeometry(); this.dripG.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.drips = new THREE.Points(this.dripG, new THREE.PointsMaterial({ color: 0xa8b4bc, size: 0.012, transparent: true, opacity: 0.75, depthWrite: false }));
    this.drips.frustumCulled = false; scene.add(this.drips);
  }
  footprint(side) {
    const m = this.prints[this.printI++ % this.prints.length], fx = Math.cos(this.dir), fz = -Math.sin(this.dir);
    m.position.set(this.pos.x + fx * side * 0.07, 0.008, this.pos.z + fz * side * 0.07);
    m.rotation.y = this.dir + Math.PI + (Math.random() - 0.5) * 0.15; m.scale.x = -side; m.userData.age = 0; m.visible = true;
  }
  traces(dt) {
    for (const m of this.prints) if (m.visible) { const a = (m.userData.age += dt); m.material.opacity = 0.62 * Math.min(1, a * 4) * Math.max(0, 1 - a / 40); if (a > 40) m.visible = false; }
    const p = this.dripG.attributes.position, v = this.dripV, on = this.fig.root.visible;
    this.drips.visible = on;
    for (let i = 0; i < v.length; i++) {
      let y = p.getY(i);
      if (y <= 0.005) { // a new drop gathers at the hem or a lock of hair
        if (!on || Math.random() > dt * 4) { p.setY(i, 0); continue; }
        const hair = Math.random() < 0.4, a = Math.random() * 6.283, r = hair ? 0.1 : 0.16;
        p.setXYZ(i, this.pos.x + Math.cos(a) * r, hair ? 0.75 + Math.random() * 0.2 : 0.35 + Math.random() * 0.12, this.pos.z + Math.sin(a) * r); v[i] = 0;
        if (this.dist < 3.5 && Math.random() < 0.3) this.s.drip();
        continue;
      }
      v[i] += 9.8 * dt; y -= v[i] * dt; p.setY(i, Math.max(0.001, y));
    }
    p.needsUpdate = true;
  }
  // what being near it does to you
  nearby(dt) {
    const g = this.g, d = g.level === 0 ? Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z) : 99;
    this.dist = d;
    this.hbT = (this.hbT ?? 0) - dt;
    if (d < 7 && this.hbT <= 0) { this.hbT = 0.45 + d * 0.12; this.s.heartbeat(0.25 + (7 - d) * 0.06); }
    if (d < 5 && Math.random() < dt * 0.8) g.flicker = 0.08 + Math.random() * 0.15;
    this.giggleT = (this.giggleT ?? 6) - dt;
    if (this.giggleT <= 0) { this.giggleT = 9 + Math.random() * 12; if (d < 12) { const ph = ['hee hee', 'where are you', g.name, 'la la la la'][(Math.random() * 4) | 0]; this.s.voice(ph, { key: 'H:' + ph, who: 'Hunter', f0: 310, whisper: Math.random() < 0.5, pos: this.pos.clone().setY(1.0), vol: 0.12 }); } }
    this.s.setDread(Math.max(this.st.dread || 0.3, d < 10 ? 1 - d / 12 : 0));
  }

  // ---------------------------------------------------------------- caught
  async catchPlayer(fromHide) {
    const g = this.g; if (this.catching) return; this.catching = true; g.busy = true; g.lockMove = true; g.lockLook = true;
    const f = this.fig, J = f.J, V = THREE.Vector3;
    const cp = g.camera.position.clone(), fwd = new V(0, 0, -1).applyQuaternion(g.camera.quaternion); fwd.y = 0; fwd.normalize();
    // where it ends up: right in your face (or at the opening of your hiding place)
    const end = fromHide && g.hidden ? new V(g.hidden.reach.x, 0, g.hidden.reach.z) : new V(cp.x + fwd.x * 0.52, 0, cp.z + fwd.z * 0.52);
    const dir = new V(end.x - cp.x, 0, end.z - cp.z); const dist = dir.length() || 0.52; dir.divideScalar(dist);
    const start = new V(cp.x + dir.x * (dist + 1.3), 0, cp.z + dir.z * (dist + 1.3));
    g.yaw = Math.atan2(-dir.x, -dir.z); g.pitch = -0.06;
    // a beat of nothing: the light dies, a breath right beside you
    g.flashOn = false; f.root.visible = false; this.s.heartbeat(1);
    this.s.voice('hee hee', { key: 'H:hee hee', f0: 330, whisper: true, pos: cp.clone().add(new V(-dir.z * 0.4, 0, dir.x * 0.4)), vol: 0.16 });
    await g.wait(0.55);
    // it rears up, face level with yours and tipped up into the light, screaming, eyes lit, clawed hands raised either side of your head
    this.crawl = 0; f.body.position.y = 0; f.root.visible = true;
    J.hips.rotation.set(0, 0, 0); J.head.rotation.set(-0.4, 0, 0.28); J.neck.rotation.set(0.05, 0, 0.1); J.torso.rotation.set(0.32, 0, 0);
    J.shL.rotation.set(-1.35, 0, 1.5); J.shR.rotation.set(-1.35, 0, -1.5); J.elL.rotation.set(-0.3, 0, 0); J.elR.rotation.set(-0.3, 0, 0);
    J.hpL.rotation.set(0, 0, 0); J.hpR.rotation.set(0, 0, 0); J.knL.rotation.set(0, 0, 0); J.knR.rotation.set(0, 0, 0);
    f.setJaw(1.7); f.jawOpen = 1.7; this.drips.visible = false; if (f.P && f.P.eyeM) f.P.eyeM.emissiveIntensity = 0.5;
    const face = f.P && f.P.skin.userData.face; if (face) { face.rage.value = 1; face.rs.value = f.P.root.getWorldScale(new V()).x; } // veins, hollow sockets, black tears, blood
    if (f.P && f.P.eyes) for (const e of f.P.eyes) e.scale.setScalar(1.12); // eyes bulging
    const eyeMap = f.P && f.P.eyeM.map; if (f.P && f.P.deadEye) { f.P.eyeM.map = f.P.deadEye; f.P.eyeM.emissiveIntensity = 0; } if (f.P && f.P.strands) f.P.strands.visible = true; // clouded dead eyes; wet hair across its face
    // real skin is matte with an oily sheen, not lacquered; dead eyes are dull and clouded, catching the light only as a pinpoint
    const sk = f.P && f.P.skin, skWas = sk && [sk.roughness, sk.clearcoat, sk.clearcoatRoughness, sk.sheen], envWas = f.P && f.P.eyeM.envMapIntensity;
    if (sk) { sk.roughness = 0.68; sk.clearcoat = 0.04; sk.clearcoatRoughness = 0.5; sk.sheen = 0.12; } const eyeR = f.P && f.P.eyeM.roughness, eyeC = f.P && f.P.eyeM.color.clone(); if (f.P) { f.P.eyeM.envMapIntensity = 0.05; f.P.eyeM.roughness = 0.7; f.P.eyeM.color.multiplyScalar(0.85); f.P.eyeM.specularIntensity = 0; f.P.eyeM.clearcoat = 0.3; }
    if (face) face.flow.value = 0; if (f.P && f.P.drool) { f.P.drool.group.visible = true; f.P.drool.update(1.7); } // blood starts running; drool strung across its mouth
    const eyeQ = f.P ? f.P.eyes.map(e => e.quaternion.clone()) : []; const camW = new V();
    const shrs = f.P ? f.P.mats.filter(m => m.userData && m.userData.gore) : [], shrC = shrs.map(m => m.color.clone()); for (const m of shrs) { m.userData.gore.value = 1; m.color.multiplyScalar(0.42); } // blood soaked down its front, and filthy rather than bright
    const fangC = f.P && f.P.fangs && f.P.fangs.mat.color.getHex(); if (fangC) f.P.fangs.mat.color.setHex(0x96705f); // blood on its teeth
    f.root.position.copy(start); f.root.rotation.y = Math.atan2(-dir.x, -dir.z); f.root.updateMatrixWorld(true);
    { const v = new V(); J.head.getWorldPosition(v); f.root.position.y = (g.camOverride ? g.camOverride.pos.y : g.floorY + 1.62) - v.y - 0.06 + f.root.position.y; } // eyes level with yours
    const y0 = f.root.position.y;
    // which way is down across its face right now, so the blood runs with gravity
    if (face && f.P.fangs) { f.root.updateMatrixWorld(true); const eW = f.P.eyes.map(e => e.getWorldPosition(new V())), mW = f.P.fangs.up.getWorldPosition(new V());
      const aw = eW[1].clone().sub(eW[0]).normalize(), bw = eW[0].clone().add(eW[1]).multiplyScalar(0.5).sub(mW); bw.addScaledVector(aw, -bw.dot(aw)).normalize();
      const al = -aw.y, be = -bw.y, ar = face.eR.value.clone().sub(face.eL.value).normalize(), br = face.eL.value.clone().add(face.eR.value).multiplyScalar(0.5).sub(face.mo.value); br.addScaledVector(ar, -br.dot(ar)).normalize();
      const gr = ar.multiplyScalar(al).add(br.multiplyScalar(be)); face.gdir.value.set(gr.x, gr.y).normalize(); }
    // the lunge: from out of the dark to filling your eyes in a fraction of a second
    g.flashOn = true; g.flashPower = 0.3; g.G.scare.value = 1; g.G.distort.value = 1; g.G.flash.value = 0.45; g.shake = 0.9;
    this.s.impact(); this.s.sting(1.2); this.s.shriek(cp, 1.0); this.s.voice('found you', { key: 'H:found you', f0: 330, pos: cp, vol: 0.22 });
    // a cold light from below its chin, so you see every bit of its face
    const fl = { pos: new V(cp.x + dir.x * 0.12 - dir.z * 0.13, cp.y - 0.06, cp.z + dir.z * 0.12 + dir.x * 0.13), i: 0.5 }; g.faceLight = fl; g.bounce.color.setHex(0xf2eee6); g.bounce.distance = 2; // your flashlight, in your right hand
    let t = 0; this._lurched = false;
    const upd = (dt) => {
      t += dt;
      const k = Math.min(1, t / 0.16), e = 1 - (1 - k) ** 3;
      // then, just as you take it in, it lurches at you again: a second, closer jerk
      const lk = t < 0.62 ? 0 : Math.min(1, (t - 0.62) / 0.06), lurch = lk * (1 - Math.max(0, t - 0.75) * 0.6);
      if (lk > 0 && !this._lurched) { this._lurched = true; this.s.impact(); g.G.flash.value = 0.3; g.G.distort.value = 0.8; }
      f.root.position.set(start.x + (end.x - start.x) * e - dir.x * 0.1 * lurch, y0, start.z + (end.z - start.z) * e - dir.z * 0.1 * lurch);
      g.fovKick = 16 * e + 5 * lurch; // the view snaps in onto its face
      g.G.flash.value = Math.max(0, 0.45 - t * 5, this._lurched ? 0.3 - (t - 0.62) * 4 : 0);
      g.G.distort.value = Math.max(0.25, 1 - t * 4, this._lurched ? 0.8 - (t - 0.62) * 4 : 0); // the first hit smears; then the face comes clear
      // its head jerks and its jaw chatters; the flashlight stutters in your shaking hand
      if (Math.random() < dt * 22) J.head.rotation.set(-0.4 + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.25, 0.28 + (Math.random() - 0.5) * 0.4); // cocked over, as if its neck were broken
      const jw = 1.5 + Math.abs(Math.sin(t * 31)) * 0.25 + (Math.random() - 0.5) * 0.1; f.setJaw(jw); if (f.P && f.P.drool) f.P.drool.update(jw);
      if (face) face.flow.value = Math.min(1, t / 1.1); // the blood runs further down its face while you watch
      if (f.P) { g.camera.getWorldPosition(camW); for (const e of f.P.eyes) e.lookAt(camW); } // its eyes stay locked on yours
      const dark = Math.random() < 0.14; g.flashPower = dark ? 0.04 : 0.2 + Math.random() * 0.1; fl.i = dark ? 0.04 : 0.42 + Math.random() * 0.18;
      // its claws flex
      const cl = Math.sin(t * 23) * 0.12; J.elL.rotation.x = -0.3 + cl; J.elR.rotation.x = -0.3 - cl;
      g.shake = Math.max(0.3, 0.9 - t * 1.0, lk > 0 ? 0.85 - (t - 0.62) * 1.5 : 0);
      // no glow: dead eyes only catch your light as a wet glint
    };
    g.updaters.push(upd);
    await g.wait(1.15);
    // smash cut to black
    g.updaters.splice(g.updaters.indexOf(upd), 1);
    g.G.flash.value = 0; g.G.fade.value = 1; this.s.silence(2.5); g.G.distort.value = 0; g.G.scare.value = 0; g.shake = 0; g.fovKick = 0; g.flashPower = 1; g.faceLight = null; g.bounce.color.setHex(0xffe8cc); g.bounce.distance = 5; if (face) face.rage.value = 0; if (sk) [sk.roughness, sk.clearcoat, sk.clearcoatRoughness, sk.sheen] = skWas; if (f.P) { f.P.eyeM.envMapIntensity = envWas; f.P.eyeM.roughness = eyeR; f.P.eyeM.color.copy(eyeC); f.P.eyeM.specularIntensity = 1; f.P.eyeM.clearcoat = 1; } if (f.P && f.P.eyes) for (const e of f.P.eyes) e.scale.setScalar(1); if (fangC) f.P.fangs.mat.color.setHex(fangC); if (f.P && f.P.deadEye) f.P.eyeM.map = eyeMap; if (f.P && f.P.strands) f.P.strands.visible = false; shrs.forEach((m, i) => { m.userData.gore.value = 0; m.color.copy(shrC[i]); }); if (face) face.flow.value = 1; if (f.P && f.P.drool) f.P.drool.group.visible = false; if (f.P) f.P.eyes.forEach((e, i) => e.quaternion.copy(eyeQ[i])); g.flashOn = true;
    this.fig.root.visible = false; g.caught++;
    await g.wait(2.2);
    // it lets you go: it stays gone (not still hunting, unseen, where you wake) until it starts counting again
    this.state = 'counting'; this.path = [];
    this.catching = false; this.seenHide = false; g.lockLook = false;
    this.st.caught(g.caught);
  }
}
