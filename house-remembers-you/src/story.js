// The story: memories, scares and the ending.
import * as THREE from 'three';
import { makeFigure, POSES } from './figures.js';
import { LULLABY, BIRTHDAY } from './audio.js';
import { otherFace } from './textures.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Story {
  constructor(game) {
    this.g = game; this.h = game.house; this.s = game.sound; this.R = game.house.refs;
    this.st = game.state; Object.assign(this.st, { mem: {}, noteRead: false, hasKey: false, phase: 'arrive' });
    this.figs = [];
    this.h.past.forEach(o => (o.visible = false));
    game.updaters.push((dt, t) => this.figs.forEach(f => f.update(dt, t)));
    this.hintT = 0;
    this.wire();
  }

  // ---------------------------------------------------------------- props
  wire() {
    const g = this.g, h = this.h, R = this.R, st = this.st, N = () => g.name;
    h.interact(R.note, { prompt: () => 'Read the note', act: () => this.readNote() });
    h.interact(R.heightMarks, { prompt: () => st.mem.marks ? 'Pencil marks' : 'Look at the pencil marks', act: () => st.mem.marks ? g.say('Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.') : this.memMarks(), enabled: () => !g.busy });
    h.interact(R.photo, { prompt: () => st.mem.photo ? 'The photograph' : 'Pick up the photograph', act: () => st.mem.photo ? g.say('Two children in the photo. One face has been scratched away with something sharp.') : this.memPhoto(), enabled: () => !g.busy });
    h.interact(R.drawing, { prompt: () => 'Look at the drawing', act: () => g.say(`A crayon drawing. MOM. DAD. ${N().toUpperCase()}. And a fourth figure, scribbled over in black so hard the paper tore. Underneath, someone wrote <i>ME</i>.`, 7) });
    h.interact(R.bear, { prompt: () => 'Your old bear', act: () => g.say('One eye is missing. The other has been sewn back on, facing the wall.') });
    h.interact(R.scrawl, { prompt: () => 'The wall', act: () => g.say(`Your name. Over and over, in red crayon, pressed so hard the wax flaked.`), enabled: () => g.room === 'nursery' });
    // bunk bed: memory, then later a place to hide
    const bunkHit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 1.9), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); bunkHit.position.set(R.bunk.x, 0.55, 10.0); this.g.scene.add(bunkHit);
    h.interact(bunkHit, {
      prompt: () => st.phase === 'finale' ? 'Hide under the bed' : 'Touch the bottom bunk',
      act: () => st.phase === 'finale' ? this.finale() : this.memBunk(),
      enabled: () => !g.busy && (st.phase === 'finale' || !st.mem.bunk),
    });
    // phone
    h.interact(R.phone.group, { prompt: () => 'Answer the phone', act: () => this.answerPhone(), enabled: () => !!this.ringing });
    // dresser drawer with the key
    h.interact(R.drawer.group, {
      prompt: () => R.drawer.target === 0 ? 'Open the drawer' : (R.key.visible ? 'Take the key' : 'Close the drawer'),
      act: () => {
        const d = R.drawer;
        if (d.target === 0) { d.target = 1; this.s.creak(V(9.6, 0.9, 10.0), 0.4, 0.4); if (!st.phoned) setTimeout(() => g.say('Old receipts. A red hair ribbon. Not yours.'), 500); }
        else if (R.key.visible) { R.key.visible = false; st.hasKey = true; R.nurseryDoor.locked = false; this.s.click(); g.say('A small brass key. It\'s warm, like someone was holding it.'); g.objective('Open the small room at the end of the hall.'); }
        else { d.target = 0; this.s.thud(V(9.6, 0.9, 10.0), 0.2); }
      },
    });
    g.updaters.push(dt => { const d = R.drawer; d.open += (d.target - d.open) * (1 - Math.exp(-dt * 6)); d.group.position.x = 9.56 + d.open * 0.34; });
    // rocking chair
    h.interact(R.rocker.group, { prompt: () => st.mem.rocker ? 'Stop the chair' : 'Touch the rocking chair', act: () => st.mem.rocker ? this.stopChair() : this.memRocker(), enabled: () => !g.busy });
    g.updaters.push((dt, t) => { const r = R.rocker; r.rock *= Math.exp(-dt * (r.keep ? 0 : 0.4)); r.group.rotation.x = Math.sin(t * 2.4) * 0.12 * r.rock; });
    // TV
    h.interact(R.tv.mat ? this.tvMesh() : null, { prompt: () => 'Turn off the TV', act: () => this.tvOff(), enabled: () => R.tv.on });
    // mobile spins once the nursery has been opened
    g.updaters.push(dt => { if (st.nurseryEntered) R.mobile.rotation.y += dt * 0.25; });
  }
  tvMesh() { let m = null; this.g.scene.traverse(o => { if (o.isMesh && o.material === this.R.tv.mat) m = o; }); return m || new THREE.Object3D(); }

  // ---------------------------------------------------------------- flow
  async begin() {
    const g = this.g;
    g.G.fade.value = 1; g.lockMove = true; g.lockLook = true;
    g.pos.set(13.25, 0, 6.0); g.yaw = Math.PI / 2; g.pitch = -0.05;
    await this.cards(['Twenty-three years since you last stood in this house.', 'It sells on Monday.', 'The realtor asked you to walk through it one last time.']);
    this.s.thud(V(14.2, 1, 6), 0.8);
    g.lockLook = false;
    g.tween(g.G.fade, 'value', 0, 3.5);
    await g.wait(1.2);
    g.lightning(0.7);
    g.say('The front door clicks shut behind you.');
    g.lockMove = false;
    await g.wait(3);
    g.objective('The realtor left a note in the hall.');
    g.say('<span class="hint">WASD to move · Mouse or swipe to look around · E or tap to interact · F to toggle flashlight · Shift to run</span>', 6);
  }

  cards(lines, each = 3.6) {
    return new Promise(async res => {
      const el = $('cards'); el.classList.remove('hidden');
      for (const l of lines) {
        el.innerHTML = `<p>${l}</p>`; await this.g.wait(0.05); el.firstChild.classList.add('in');
        await this.g.wait(each); el.firstChild.classList.remove('in'); await this.g.wait(1.1);
      }
      el.classList.add('hidden'); res();
    });
  }

  readNote() {
    const g = this.g;
    g.showNote(`<p>Hi!</p><p>Power is off until the sale on Monday, sorry. Please walk through and take anything you want to keep. The family said everything left is yours.</p><p>The little room at the end of the hall was locked when we got here. Key might be in the main bedroom?</p><p>Thanks so much,<br>Dana</p>`);
    if (!this.st.noteRead) {
      this.st.noteRead = true;
      g._noteCb = () => g.objective('Walk through the house. Every room.');
    }
  }

  memDone(id) {
    this.st.mem[id] = true;
    const n = ['marks', 'photo', 'bunk'].filter(k => this.st.mem[k]).length;
    if (n === 3 && !this.st.phoned) this.g.wait(7).then(() => this.ringPhone());
    if (n === 1) this.g.wait(12).then(() => { this.s.door(this.R.bathDoor.pos, false); this.R.bathDoor.target = 0; });
  }

  // ---------------------------------------------------------------- memory plumbing
  async enter({ light, color = 0xffc68a, power = 9, rain = 0.012 }) {
    const g = this.g; g.busy = true; g.lockMove = true;
    this.s.memoryIn();
    await g.tween(g.G.flash, 'value', 0.9, 1.5);
    this.h.present.forEach(o => (o.visible = false)); this.h.past.forEach(o => (o.visible = true));
    g.memLight.position.copy(light); g.memLight.color.set(color); g.memLight.intensity = power;
    this.savedFlash = g.flashOn; g.flashOn = false; g.moon.intensity = 0.15; g.hemi.intensity = 0.35; g.hemi.color.set(0x8a6a50);
    g.G.memory.value = 1; this.s.setRain(rain); this.s.setDread(0);
    await g.tween(g.G.flash, 'value', 0, 1.8);
  }
  async exit(abrupt = true) {
    const g = this.g;
    if (abrupt) { g.G.distort.value = 1; this.s.sting(0.35); g.flicker = 0; await g.wait(0.45); g.G.flash.value = 0.95; }
    else { this.s.memoryOut(); await g.tween(g.G.flash, 'value', 0.9, 1.2); }
    this.h.present.forEach(o => (o.visible = true)); this.h.past.forEach(o => (o.visible = false));
    this.clearFigs();
    g.memLight.intensity = 0; g.moon.intensity = g.moonBase; g.hemi.intensity = 0.2; g.hemi.color.set(0x4a5878);
    g.flashOn = this.savedFlash ?? true; g.G.memory.value = 0; g.G.distort.value = 0; this.s.setRain(0.06);
    this.s.setDread(this.dread || 0.2);
    await g.tween(g.G.flash, 'value', 0, abrupt ? 0.5 : 1.4);
    g.busy = false; g.lockMove = false;
  }
  fig(opts, x, z, rotY, pose = 'stand', y = 0) {
    const f = makeFigure(opts); f.root.position.set(x, y, z); f.root.rotation.y = rotY; f.pose(POSES[pose], true);
    f.opacity = 0; f.targetOpacity = 1; this.g.scene.add(f.root); this.figs.push(f); return f;
  }
  clearFigs() { this.figs.forEach(f => this.g.scene.remove(f.root)); this.figs = []; }
  // turn a figure's head toward the camera (can go past what a neck should allow)
  look(f, over = 1) {
    const c = this.g.camera.position, p = new THREE.Vector3(); f.J.head.getWorldPosition(p);
    let a = Math.atan2(c.x - p.x, c.z - p.z) - f.root.rotation.y;
    while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    const tilt = -Math.atan2(c.y - p.y, Math.hypot(c.x - p.x, c.z - p.z)) * 0.7;
    f.target.head = [tilt, a * over, 0];
  }
  async walk(f, x, z, speed = 0.9) {
    const r = f.root, sx = r.position.x, sz = r.position.z, d = Math.hypot(x - sx, z - sz);
    r.rotation.y = Math.atan2(x - sx, z - sz);
    const o = { k: 0 }; let tt = 0;
    const up = dt => { tt += dt * speed * 7; const s = Math.sin(tt) * 0.45; f.J.hpL.rotation.x = s; f.J.hpR.rotation.x = -s; f.J.shL.rotation.x = -s * 0.6; f.J.shR.rotation.x = s * 0.6; r.position.x = sx + (x - sx) * o.k; r.position.z = sz + (z - sz) * o.k; };
    this.g.updaters.push(up);
    const steps = setInterval(() => this.s.footstep('wood', r.position, 0.35), 520 / speed);
    await this.g.tween(o, 'k', 1, d / speed, t => t);
    clearInterval(steps); this.g.updaters.splice(this.g.updaters.indexOf(up), 1);
    f.J.hpL.rotation.x = f.J.hpR.rotation.x = f.J.shL.rotation.x = f.J.shR.rotation.x = 0;
  }
  faceCam() { const g = this.g; return { x: g.camera.position.x, z: g.camera.position.z }; }

  // ---------------------------------------------------------------- MEMORY 1: the height marks
  async memMarks() {
    const g = this.g;
    await this.enter({ light: V(2.5, 2.3, 3.2) });
    const mom = this.fig({ h: 1.68 }, 3.68, 4.25, 0, 'measure');
    const kid = this.fig({ h: 1.12, child: true }, 3.68, 4.74, Math.PI, 'straight');
    await g.wait(1.0);
    await this.line('Mom', 'Back against the wall. Heels on the floor.', 205, mom);
    await this.line('Mom', 'Stand up straight, {name}.', 205, mom);
    this.s.click(V(3.68, 1.2, 4.9)); await g.wait(0.3); this.s.click(V(3.7, 1.2, 4.9));
    await this.line('Mom', 'Look at that. Taller than last year.', 205, mom, { hold: 0.4 });
    kid.targetOpacity = 0; this.walk(kid, 2.2, 3.6, 1.2);
    await g.wait(1.4);
    mom.target.head = [0.1, -0.4, 0];
    await this.line('Mom', 'Now your turn.', 205, mom, { hold: 0.6 });
    // something else steps up to the wall
    const other = this.fig({ h: 1.18, kind: 'cold', child: true }, 3.68, 4.74, Math.PI, 'straight');
    other.opacity = 0; other.targetOpacity = 1;
    this.s.setDread(0.5);
    await g.wait(1.6);
    this.s.click(V(3.68, 1.3, 4.9));
    await this.line('Mom', 'Oh, sweetheart. You\'ve grown so much.', 190, mom, { hold: 0.8 });
    this.look(other); await g.wait(2.2);
    await this.exit(true);
    g.say('Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.', 7);
    this.dread = 0.25; this.memDone('marks');
  }

  // ---------------------------------------------------------------- MEMORY 2: the birthday
  async memPhoto() {
    const g = this.g, C = this.R.cake;
    await this.enter({ light: V(10.4, 2.3, 2.5), power: 3 });
    C.light.intensity = 1.6; C.flames.forEach(f => (f.visible = true));
    const flick = (dt, t) => { if (C.light.intensity > 0) C.light.intensity = 1.4 + Math.sin(t * 17) * 0.15 + Math.sin(t * 31) * 0.1; };
    g.updaters.push(flick);
    const dad = this.fig({ h: 1.82 }, 10.55, 1.45, 0, 'clap');
    const mom = this.fig({ h: 1.68 }, 10.6, 3.55, Math.PI, 'stand');
    const you = this.fig({ h: 1.1, child: true }, 8.82, 2.15, Math.PI / 2, 'sit', 0);
    const other = this.fig({ h: 1.14, kind: 'cold', child: true }, 8.82, 2.85, Math.PI / 2, 'sit', 0);
    you.root.position.y = 0.2; other.root.position.y = 0.2;
    await g.wait(0.8);
    const dur = this.s.musicBox(BIRTHDAY, { tempo: 0.38, pos: V(10.5, 1, 2.5), vol: 0.18 });
    await this.line('Dad', 'Happy birthday, kiddo!', 120, dad);
    await this.line('Mom', 'Make a wish, {name}.', 205, mom);
    await g.wait(Math.max(0, dur - 4));
    await this.line('Mom', 'Go on. Both of you. Blow them out together.', 205, mom, { hold: 0.3 });
    // the candles go out one by one, from the far side
    for (const f of C.flames) { f.visible = false; C.light.intensity *= 0.8; this.s.voice('f', { whisper: true, vol: 0.05, pos: V(10.5, 0.7, 2.5) }); await g.wait(0.22); }
    C.light.intensity = 0; g.memLight.intensity = 0.4;
    await g.wait(1.4);
    await this.line('Mom', 'What did you wish for?', 190, mom, { hold: 0.5 });
    this.look(other); await g.wait(1.2);
    await this.line('???', 'That there was only one of us.', 150, other, { whisper: true, vol: 0.2 });
    g.updaters.splice(g.updaters.indexOf(flick), 1);
    await this.exit(true);
    g.say('In the photograph, one of the two children has had its face scratched away. You can\'t tell which one.', 7);
    this.dread = 0.35; this.memDone('photo'); this.st.hallGhost = 'armed'; this.st.mirrorGhost = 'armed';
  }

  // ---------------------------------------------------------------- MEMORY 3: the bunk bed
  async memBunk() {
    const g = this.g, B = this.R.bunk;
    await this.enter({ light: V(6.5, 0.3, 11.6), color: 0x8aa0ff, power: 1.2, rain: 0.04 });
    const top = this.fig({ h: 1.12, child: true }, B.x, 10.85, 0, 'lie', 1.45);
    top.root.rotation.set(-Math.PI / 2, 0, 0); top.root.position.set(B.x, 1.48, 10.85);
    const bot = this.fig({ h: 1.16, kind: 'cold', child: true }, B.x, 10.85, 0, 'lie', 0.63);
    bot.root.rotation.set(-Math.PI / 2, 0, 0); bot.root.position.set(B.x, 0.68, 10.85);
    await g.wait(1.5);
    await this.line('Below', '{name}... are you awake?', 260, bot, { whisper: true, vol: 0.16 });
    await this.line('You', 'Go to sleep.', 300, top);
    await g.wait(1.2);
    await this.line('Below', 'Mom says when you\'re gone, I get your bed.', 260, bot, { whisper: true, vol: 0.16 });
    await this.line('You', 'I\'m not going anywhere.', 300, top);
    await g.wait(2.0);
    await this.line('Below', 'You will. She said she\'d forget you. Like the others.', 240, bot, { whisper: true, vol: 0.18, hold: 0.6 });
    // it sits up
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.2);
    await g.tween(bot.root.rotation, 'x', -0.05, 2.2);
    this.look(bot); await g.wait(1.6);
    await this.exit(true);
    g.say('The bottom bunk is made up. Fresh sheets. You slept on the top. Nobody ever slept down here.', 7);
    this.dread = 0.45; this.memDone('bunk'); this.st.bearTurn = 'armed';
  }

  line(who, text, f0, fig, opts = {}) {
    const p = new THREE.Vector3(); if (fig) fig.J.head.getWorldPosition(p);
    return this.g.line(who, text, { f0, pos: fig ? p : null, vol: 0.12, ...opts });
  }

  // ---------------------------------------------------------------- the phone
  ringPhone() {
    if (this.ringing || this.st.phoned) return;
    this.ringing = this.s.phone(this.R.phone.pos);
    this.g.objective('The phone in the hall is ringing.');
  }
  async answerPhone() {
    const g = this.g; if (!this.ringing) return;
    this.ringing(); this.ringing = null; this.st.phoned = true;
    this.R.phone.handset.position.y = 0.4; this.R.phone.handset.rotation.x = 0.6;
    g.lockMove = true; g.busy = true;
    // static on the line
    const c = this.s.ctx, n = this.s.noiseSrc(), bp = this.s.filt('bandpass', 1800, 0.8), ng = this.s.out(null, 0); ng.gain.value = 0.05; n.connect(bp); bp.connect(ng); n.start();
    await g.wait(2.5);
    g.say('<i>...static. And breathing, very close to the receiver.</i>', 4);
    await g.wait(3.5);
    await g.line('Phone', 'You\'re in my house.', { f0: 250, whisper: true, vol: 0.2 });
    await g.wait(1.0);
    await g.line('Phone', 'She doesn\'t remember you. Why do you remember her?', { f0: 250, whisper: true, vol: 0.2 });
    ng.gain.setTargetAtTime(0, c.currentTime, 0.02); n.stop(c.currentTime + 0.2);
    this.s.click(); this.s.thud(this.R.phone.pos, 0.3);
    this.R.phone.handset.position.y = 0.11; this.R.phone.handset.rotation.x = 0;
    g.busy = false; g.lockMove = false;
    this.R.key.visible = true; this.dread = 0.55; this.s.setDread(0.55); g.state.dread = true;
    g.objective('Find the key to the small room.');
    // the TV in the living room comes on
    await g.wait(6); this.tvOn();
  }

  tvOn() {
    const T = this.R.tv; if (T.on) return; T.on = true;
    const c = this.s.ctx, n = this.s.noiseSrc(), f = this.s.filt('highpass', 1200), g = this.s.out(T.pos, 0.2); g.gain.value = 0.05; n.connect(f); f.connect(g); n.start();
    T.stop = () => { g.gain.setTargetAtTime(0, c.currentTime, 0.02); n.stop(c.currentTime + 0.2); };
    const ctx = T.canvas.getContext('2d'), id = ctx.createImageData(128, 96);
    T.upd = (dt, t) => { if (!T.on) return; for (let i = 0; i < id.data.length; i += 4) { const v = Math.random() * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; } ctx.putImageData(id, 0, 0); T.tex.needsUpdate = true; T.light.intensity = 0.8 + Math.random() * 0.5; };
    this.g.updaters.push(T.upd); T.mat.emissiveIntensity = 1.1;
    this.s.click(T.pos);
  }
  tvOff() {
    const T = this.R.tv; T.on = false; T.stop && T.stop(); T.mat.emissiveIntensity = 0; T.light.intensity = 0; this.s.click(T.pos);
    this.g.say('The plug is lying on the floor beside the socket.', 4);
  }

  // ---------------------------------------------------------------- MEMORY 4: the nursery
  async memRocker() {
    const g = this.g, Rk = this.R.rocker;
    await this.enter({ light: V(-2.0, 2.3, 6.0), power: 3.5 });
    Rk.rock = 1; Rk.keep = true;
    const mom = this.fig({ h: 1.68 }, -3.0, 6.9, Math.PI * 0.82, 'sitHug', 0);
    // she holds something small and dark against her chest
    const held = this.fig({ h: 0.78, kind: 'cold', child: true }, 0, 0, 0, 'sit');
    mom.J.torso.add(held.root); held.root.position.set(0, -0.12, 0.24); held.root.rotation.set(0.2, Math.PI, 0); held.root.scale.setScalar(0.85);
    const you = this.fig({ h: 1.12, child: true }, -0.45, 6.0, -Math.PI / 2, 'stand');
    const rockUp = (dt, t) => { mom.root.rotation.x = Math.sin(t * 2.4) * 0.12; mom.root.position.y = Math.sin(t * 2.4) * 0.02; };
    g.updaters.push(rockUp);
    this.s.rocking(Rk.pos, 10);
    this.s.musicBox(LULLABY, { tempo: 0.55, detune: 0.4, pos: V(-2.0, 1.0, 4.5), vol: 0.15 });
    await g.wait(1.5);
    await this.line('Mom', 'Shh. There you are. There you are.', 185, mom, { hold: 0.5 });
    await this.line('Mom', 'My sweet one. My real one.', 185, mom, { hold: 0.8 });
    await g.wait(1.2);
    await this.line('You', 'Mom?', 300, you, { hold: 0.6 });
    await g.wait(1.4);
    await this.line('Mom', 'Go back to bed, {name}.', 175, mom);
    await this.line('Mom', 'We don\'t need you anymore.', 165, mom, { hold: 0.4 });
    // her head turns. all the way round.
    const h0 = mom.J.head.rotation.y; let a = 0;
    const turn = dt => { a = Math.min(Math.PI * 1.02, a + dt * 0.7); mom.target.head = [0.0, h0 + a, 0]; };
    g.updaters.push(turn); this.s.creak(Rk.pos, 0.5, 2.6);
    await g.wait(4.2);
    g.updaters.splice(g.updaters.indexOf(turn), 1); g.updaters.splice(g.updaters.indexOf(rockUp), 1);
    await this.exit(true);
    Rk.rock = 1; Rk.keep = true; this.s.rocking(Rk.pos, 6);
    this.st.mem.rocker = true; this.st.phase = 'leave'; this.dread = 0.7; this.s.setDread(0.7);
    g.say('The chair keeps rocking.', 4);
    await g.wait(4);
    g.objective('Leave the house.');
  }
  stopChair() { const Rk = this.R.rocker; Rk.keep = false; Rk.rock = 0; this.s.creak(Rk.pos, 0.3, 0.3); this.g.say('It stops. When you let go, it starts again.'); setTimeout(() => { Rk.rock = 1; Rk.keep = true; }, 2500); }

  // ---------------------------------------------------------------- the front door & finale
  async frontDoor() {
    const g = this.g, st = this.st;
    if (st.phase !== 'leave') { g.say(st.noteRead ? 'Not yet. You promised you\'d see every room.' : 'Locked. The realtor locked it behind you.'); return; }
    if (this.finaleArmed) { g.say('It won\'t open.'); return; }
    this.finaleArmed = true;
    g.say('The lock turns under your hand. Then, slowly, it turns back.', 4);
    this.s.click(V(14, 1, 6)); await g.wait(0.6); this.s.click(V(14, 1, 6));
    await g.wait(2.5);
    const D = this.R.childDoor; D.slam = true; D.target = 1; this.s.thud(D.pos, 1.0); this.s.sting(0.25);
    await g.wait(1.5);
    this.s.musicBox(LULLABY, { tempo: 0.6, detune: 0.7, pos: V(5.5, 0.8, 10), vol: 0.16 });
    // something is under the covers of the bottom bunk now
    this.R.bunk.blanket.scale.y = 4; this.R.bunk.blanket.position.y = 0.7;
    st.phase = 'finale';
    g.objective('Go to your room.');
  }

  async finale() {
    const g = this.g, B = this.R.bunk;
    g.busy = true; g.lockMove = true; this.R.bunk.blanket.scale.y = 1; this.R.bunk.blanket.position.y = 0.63;
    this.s.footstep('wood', V(B.x + 0.6, 0, 10), 1);
    await g.tween(g.G.fade, 'value', 1, 0.8);
    // under the bottom bunk, looking out at the room
    g.camOverride = { pos: V(B.x - 0.05, 0.17, 10.05) };
    g.yaw = -Math.PI / 2; g.pitch = 0.04; g.flashOn = true; g.flashPower = 0.55;
    const clamp = () => { const c = -Math.PI / 2; g.yaw = Math.max(c - 0.7, Math.min(c + 0.7, g.yaw)); g.pitch = Math.max(-0.25, Math.min(0.35, g.pitch)); };
    g.updaters.push(clamp);
    const D = this.R.childDoor; D.target = 0; D.amt = 0;
    await g.tween(g.G.fade, 'value', 0, 1.2);
    this.s.heartbeat(0.4); await g.wait(1.2); this.s.heartbeat(0.45);
    await g.wait(1.4);
    // the memory comes to you this time
    await this.enter({ light: V(6.8, 2.3, 9.5), power: 6 });
    D.target = 1; D.amt = 1;
    const mom = this.fig({ h: 1.68 }, 6.5, 7.4, 0, 'stand');
    const dad = this.fig({ h: 1.82 }, 6.8, 7.2, 0, 'stand');
    const other = this.fig({ h: 1.16, kind: 'cold', child: true }, 6.3, 7.6, 0, 'stand');
    await Promise.all([this.walk(other, 5.4, 10.4, 0.8), this.walk(mom, 5.55, 9.7, 0.8), g.wait(0.6).then(() => this.walk(dad, 6.2, 10.9, 0.8))]);
    // it climbs in, right above you
    other.targetOpacity = 0; this.s.creak(V(B.x, 0.5, 10), 0.8, 1.4); await g.wait(0.5); this.s.thud(V(B.x, 0.5, 10), 0.3);
    mom.root.rotation.y = -Math.PI / 2; dad.root.rotation.y = -Math.PI / 2;
    await this.line('Mom', 'In you get.', 205, mom);
    mom.pose(POSES.lean);
    await this.line('Dad', 'Big day tomorrow. Lots of new things.', 120, dad);
    await this.line('Mom', 'Goodnight, {name}.', 200, mom, { hold: 0.6 });
    await this.line('Dad', 'Sleep tight, {name}.', 118, dad, { hold: 0.4 });
    await this.line(g.name, 'Goodnight, Mom. Goodnight, Dad.', 255, null, { whisper: true, pos: V(B.x, 0.7, 10), vol: 0.14, hold: 0.8 });
    mom.pose(POSES.stand);
    await Promise.all([this.walk(mom, 6.5, 7.5, 0.8), this.walk(dad, 6.7, 7.6, 0.8)]);
    mom.targetOpacity = 0; dad.targetOpacity = 0;
    D.target = 0; this.s.door(D.pos, false);
    await g.wait(1.0);
    // the warm light leaves; you're back in the dark, still under the bed
    g.tween(g.memLight, 'intensity', 0, 2.5); g.tween(g.G.memory, 'value', 0, 3);
    this.s.setRain(0.03); await g.wait(3);
    this.h.present.forEach(o => (o.visible = true)); this.h.past.forEach(o => (o.visible = false));
    this.clearFigs(); g.moon.intensity = g.moonBase; g.hemi.intensity = 0.2; g.hemi.color.set(0x4a5878);
    this.s.setDread(0.9);
    for (let i = 0; i < 5; i++) { this.s.heartbeat(0.5 + i * 0.08); await g.wait(1.0 - i * 0.08); }
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.6);
    await g.wait(2.2);
    // it looks under the bed
    const head = this.makeHangingHead(); head.position.set(B.x + 0.68, 0.95, 10.05); g.scene.add(head);
    this.s.creak(V(B.x + 0.6, 0.6, 10), 0.4, 2.0);
    g.yaw = -Math.PI / 2; g.flashOn = true; g.flashPower = 0.6;
    await g.tween(head.position, 'y', 0.33, 3.2, t => 1 - Math.pow(1 - t, 3));
    await g.wait(1.2);
    await this.g.line('', `${g.name}.`, { whisper: true, vol: 0.25, pos: head.position, f0: 240 });
    await g.wait(0.6);
    await this.g.line('', 'It\'s my turn to remember you.', { whisper: true, vol: 0.28, pos: head.position, f0: 240, gap: 0 });
    g.tween(head.position, 'x', B.x + 0.38, 0.25, t => t);
    g.G.distort.value = 1; this.s.sting(1.0);
    await g.wait(0.22);
    g.G.fade.value = 1; this.s.silence(4); g.ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    await g.wait(3);
    this.epilogue();
  }

  makeHangingHead() {
    const outer = new THREE.Group(); outer.rotation.y = -Math.PI / 2;
    const inner = new THREE.Group(); inner.rotation.z = Math.PI; outer.add(inner);
    const skin = new THREE.MeshStandardMaterial({ color: 0xd8d0c2, roughness: 0.75 });
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.11, 40, 30, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.12, Math.PI * 0.7), new THREE.MeshStandardMaterial({ map: otherFace(), roughness: 0.7 }));
    face.scale.set(0.9, 1.15, 1.0); inner.add(face);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.108, 30, 20), skin); back.scale.set(0.9, 1.14, 0.98); inner.add(back);
    const hairM = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.6 });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM); cap.position.set(0, 0.02, -0.01); cap.rotation.x = -0.35; inner.add(cap);
    for (let i = 0; i < 70; i++) { const a = Math.random() * Math.PI * 2, r = 0.06 + Math.random() * 0.05, l = 0.25 + Math.random() * 0.35; const s = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.0015, l, 4), hairM); s.position.set(Math.cos(a) * r, 0.1 + l / 2, Math.sin(a) * r * 0.9 - 0.02); s.rotation.set((Math.random() - .5) * 0.2, 0, (Math.random() - .5) * 0.2); inner.add(s); }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.5), new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.9 })); neck.position.y = -0.33; inner.add(neck);
    outer.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return outer;
  }

  async epilogue() {
    const g = this.g;
    await this.cards(['Monday.'], 2.8);
    const el = $('cards'); el.classList.remove('hidden');
    el.innerHTML = `<div class="vm in"><div class="vmh">1 new voicemail &middot; Dana (Agency) &middot; 9:14 AM</div>
      <p>"Hi, it's Dana. Quick thing, a bit odd. I mentioned you to the family and they were... confused. They said they only ever had the one child."</p>
      <p>"Anyway! The buyers loved the house. Their little one has already picked out a room."</p></div>`;
    await g.wait(11);
    el.innerHTML = `<div class="end in"><h1>THE HOUSE REMEMBERS YOU</h1><p>Thank you for playing.</p><button id="again">Walk through again</button></div>`;
    $('again').onclick = () => location.reload();
  }

  // ---------------------------------------------------------------- ambient scares & triggers
  update(dt) {
    const g = this.g, st = this.st, R = this.R;
    if (g.busy) return;
    const cam = g.camera, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    // guidance: a faint music-box note near unvisited memories
    this.hintT -= dt;
    if (this.hintT <= 0 && st.noteRead) {
      this.hintT = 4 + Math.random() * 3;
      const spots = [];
      if (!st.mem.marks) spots.push(V(3.68, 1.2, 4.85)); if (!st.mem.photo) spots.push(V(13.6, 1.45, 2.55)); if (!st.mem.bunk) spots.push(V(R.bunk.x, 0.7, 10));
      if (st.nurseryEntered && !st.mem.rocker) spots.push(R.rocker.pos);
      for (const p of spots) if (p.distanceTo(cam.position) < 4.5) { this.s.musicBox([[76, 79, 72, 74][(Math.random() * 4) | 0]], { pos: p, vol: 0.09 }); break; }
    }
    // a child standing at the end of the hall, between flickers
    if (st.hallGhost === 'armed' && g.room === 'hall' && g.pos.x > 6 && fwd.x < -0.9) { st.hallGhost = 'done'; this.hallGhost(); }
    // something behind you in the mirror
    if (st.mirrorGhost === 'armed' && g.room === 'bath' && g.pos.z < 9.8 && g.pos.x < 1.9 && fwd.x < -0.85) { st.mirrorGhost = 'done'; this.mirrorGhost(); }
    // nursery first entry
    if (!st.nurseryEntered && g.room === 'nursery') { st.nurseryEntered = true; this.s.musicBox(LULLABY, { tempo: 0.62, detune: 0.5, pos: V(-2.0, 1.2, 4.5), vol: 0.13 }); g.objective(''); setTimeout(() => g.say('The mobile above the crib is turning. There is no draught.'), 2500); }
    // the bear has turned to watch the door
    if (st.bearTurn === 'armed' && g.room !== 'child' && g.room) { st.bearTurn = 'done'; R.bear.rotation.y = Math.PI * 0.95; R.bear.position.set(6.4, 0, 11.6); }
    // footsteps overhead, late in the night
    if (this.dread >= 0.45) { this.overT = (this.overT ?? 25) - dt; if (this.overT <= 0) { this.overT = 30 + Math.random() * 40; const a = V(g.pos.x - 3, CEIL_Y, g.pos.z), b = V(g.pos.x + 3, CEIL_Y, g.pos.z + 1); this.s.childSteps(a, b, 9); } }
    // random lightning
    this.ltT = (this.ltT ?? 18) - dt; if (this.ltT <= 0) { this.ltT = 25 + Math.random() * 40; g.lightning(0.6 + Math.random() * 0.5); }
  }

  async hallGhost() {
    const g = this.g;
    g.flashPower = 0; g.flicker = 0; this.s.click();
    const f = this.fig({ h: 1.16, kind: 'cold', child: true }, 0.55, 6.0, Math.PI / 2, 'stand');
    f.opacity = 1; f.targetOpacity = 1; f.update(0, 0);
    await g.wait(0.9); g.flashPower = 1; this.s.click();
    await g.wait(0.55); this.s.sting(0.18);
    g.flashPower = 0; await g.wait(0.12); g.scene.remove(f.root); this.figs.splice(this.figs.indexOf(f), 1);
    this.s.childSteps(V(0.5, 0, 6), V(0.2, 0, 5.2), 6);
    await g.wait(0.8); g.flashPower = 1;
  }

  async mirrorGhost() {
    const g = this.g, M = this.R.mirror;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion); fwd.y = 0; fwd.normalize();
    const f = makeFigure({ h: 1.18, kind: 'cold', child: true });
    f.root.position.set(g.pos.x - fwd.x * 0.75, 0, g.pos.z - fwd.z * 0.75); f.root.rotation.y = Math.atan2(fwd.x, fwd.z);
    f.opacity = 1; f.targetOpacity = 1; f.update(0, 0); f.root.visible = false; g.scene.add(f.root);
    const orig = M.onBeforeRender;
    M.onBeforeRender = function (...a) { f.root.visible = true; orig.apply(this, a); f.root.visible = false; };
    await g.wait(1.3); this.s.sting(0.22);
    await g.wait(0.9); this.s.whisper(f.root.position.clone().setY(1), 0.3);
    await g.wait(1.0);
    M.onBeforeRender = orig; g.scene.remove(f.root);
  }
}
const CEIL_Y = 2.9;
