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
    game.scene.add(this.fig.root);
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
    for (let i = 0; i < nums.length; i++) { if (!this.active) return; this.s.voice(nums[i], { f0: 300, whisper: i % 3 === 2, pos: p, vol: 0.14 }); await g.wait(1.0); }
    if (!this.active) return;
    g.say('"...twenty-eight... twenty-nine... thirty."', 3); await g.wait(1.6);
    this.s.voice('ready or not', { f0: 320, pos: p, vol: 0.2 }); g.say('"Ready or not."', 2.5);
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
      if (this.state !== 'chase') { this.s.sting(0.25); g.flicker = 0.3; this.s.voice('found you', { f0: 320, whisper: true, pos: this.pos.clone().setY(1), vol: 0.18 }); }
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
    const f = this.fig, r = f.root, J = f.J;
    r.position.set(this.pos.x, 0, this.pos.z); r.rotation.y = this.dir;
    const k = this.speed / 2.05;
    this.walkT += dt * (2.5 + this.speed * 4.2);
    const sw = Math.sin(this.walkT) * (0.25 + k * 0.4) * (this.speed > 0 ? 1 : 0);
    J.hpL.rotation.x = sw; J.hpR.rotation.x = -sw; J.knL.rotation.x = Math.max(0, -sw) * 0.9; J.knR.rotation.x = Math.max(0, sw) * 0.9;
    // arms hang; when it runs they stay still at its sides, which looks wrong
    J.shL.rotation.set(this.state === 'chase' ? -0.15 : -sw * 0.25, 0, 0.06); J.shR.rotation.set(this.state === 'chase' ? -0.15 : sw * 0.25, 0, -0.06);
    J.torso.rotation.x = 0.12 + k * 0.25; J.head.rotation.x = -0.1 + Math.sin(this.t * 0.7) * 0.05;
    // head tilts, and every so often twitches
    this.twitch = (this.twitch ?? 0) - dt;
    if (this.twitch <= 0) { this.twitch = 2 + Math.random() * 4; this.tw = (Math.random() - 0.5) * 1.2; }
    J.head.rotation.z += ((this.twitch > this.twitch - 0.15 && Math.random() < 0.02 ? this.tw : 0.35) - J.head.rotation.z) * Math.min(1, dt * 8);
    f.root.children[0].position.y = Math.abs(Math.sin(this.walkT)) * 0.03 * (this.speed > 0 ? 1 : 0);
    // footsteps
    if (this.speed > 0) { this.stepT -= dt; if (this.stepT <= 0) { this.stepT = Math.PI / (2.5 + this.speed * 4.2); this.s.footstep(this.h.surfaceAt(this.pos.x, this.pos.z) === 'tile' ? 'tile' : 'rug', this.pos.clone().setY(0.1), this.state === 'chase' ? 0.6 : 0.35); } }
  }
  // what being near it does to you
  nearby(dt) {
    const g = this.g, d = g.level === 0 ? Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z) : 99;
    this.dist = d;
    this.hbT = (this.hbT ?? 0) - dt;
    if (d < 7 && this.hbT <= 0) { this.hbT = 0.45 + d * 0.12; this.s.heartbeat(0.25 + (7 - d) * 0.06); }
    if (d < 5 && Math.random() < dt * 0.8) g.flicker = 0.08 + Math.random() * 0.15;
    this.giggleT = (this.giggleT ?? 6) - dt;
    if (this.giggleT <= 0) { this.giggleT = 9 + Math.random() * 12; if (d < 12) this.s.voice(['hee hee', 'where are you', '{name}'.replace('{name}', g.name), 'la la la la'][(Math.random() * 4) | 0], { f0: 310, whisper: Math.random() < 0.5, pos: this.pos.clone().setY(1.0), vol: 0.12 }); }
    this.s.setDread(Math.max(this.st.dread || 0.3, d < 10 ? 1 - d / 12 : 0));
  }

  // ---------------------------------------------------------------- caught
  async catchPlayer(fromHide) {
    const g = this.g; if (this.catching) return; this.catching = true; g.busy = true; g.lockMove = true; g.lockLook = true;
    const f = this.fig, J = f.J;
    // it is right in front of you
    const cp = g.camera.position, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion); fwd.y = 0; fwd.normalize();
    if (fromHide && g.hidden) { const h = g.hidden; f.root.position.set(h.reach.x, 0, h.reach.z); }
    else f.root.position.set(cp.x + fwd.x * 0.55, 0, cp.z + fwd.z * 0.55);
    f.root.position.y = (g.camOverride ? g.camOverride.pos.y : g.floorY + 1.62) - 1.38;
    f.root.rotation.y = Math.atan2(cp.x - f.root.position.x, cp.z - f.root.position.z);
    J.head.rotation.set(0.15, 0, 0.5); J.torso.rotation.x = 0.35; J.shL.rotation.set(-1.4, 0, 0.2); J.shR.rotation.set(-1.4, 0, -0.2);
    const toIt = new THREE.Vector3(f.root.position.x - cp.x, 0, f.root.position.z - cp.z); g.yaw = Math.atan2(-toIt.x, -toIt.z); g.pitch = -0.08;
    g.flashOn = true; g.flashPower = 1; g.G.distort.value = 1; this.s.sting(1.0); this.s.voice('found you', { f0: 330, pos: cp, vol: 0.35 });
    await g.wait(0.9);
    g.G.fade.value = 1; this.s.silence(2.5); g.G.distort.value = 0;
    this.fig.root.visible = false; g.caught++;
    await g.wait(2.2);
    this.catching = false; this.seenHide = false; g.lockLook = false;
    this.st.caught(g.caught);
  }
}
