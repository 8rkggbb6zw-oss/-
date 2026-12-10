// The story: memories, the hunt, scares and the three endings.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeFigure, POSES } from './figures.js';
import { LULLABY, BIRTHDAY } from './audio.js';
import { otherFace, label } from './textures.js';
import { Hunter } from './hunter.js';
import { LEVEL_Y } from './areas.js';

const $ = id => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const CODE = '0317';

// Mom's diary, a page at a time. {name} is the player.
const DIARY = [
  { at: [1.25, 0.906, 0.36], rot: 0.3, text: `<p><i>March 17.</i></p><p>Ellis. Six pounds, two ounces. He never opened his eyes.</p><p>They let me hold him for an hour. I counted his fingers four times. I wanted to be sure I would remember.</p>` },
  { at: [4.9, LEVEL_Y['-1'] + 0.906, 0.55], rot: -0.4, text: `<p>Frank buried him under the oak at the bottom of the garden. The hospital wanted to take him and I would not let them.</p><p>Frank made a cross out of two sticks. He couldn't bring himself to write the whole name.</p>` },
  { at: [6.3, LEVEL_Y['1'] + 0.005, 7.05], rot: 1.2, text: `<p>I hear him at night. Crying in the little room.</p><p>Frank says it is the pipes. Frank locked the door and hid the key somewhere I can't reach. As if I'd ever stop looking.</p>` },
  { at: [15.2, 0.906, -12.6], rot: 0.15, text: `<p>We have {name} now. A good baby. A quiet baby.</p><p>But not mine. Not the way Ellis was mine. Is that a wicked thing to write down?</p>` },
  { at: [13.6, 0.556, 10.08], rot: -0.2, text: `<p>Ellis is walking now. Nobody else can see him. He follows {name} from room to room.</p><p>He wants {name}'s things. {name}'s bed. {name}'s name.</p><p>He says there was only ever supposed to be one of them.</p>` },
  { at: [-2.1, 0.456, 4.55], rot: 0.5, text: `<p>If I forget {name}, Ellis can stay.</p><p>I am trying so hard to forget. Every day a little more. It is easier than I thought it would be.</p><p>Forgive me.</p>` },
];

export class Story {
  constructor(game) {
    this.g = game; this.h = game.house; this.s = game.sound; this.R = game.house.refs;
    this.st = game.state; Object.assign(this.st, { mem: {}, noteRead: false, hasKey: false, phase: 'arrive', pages: [], items: {} });
    this.figs = [];
    this.h.past.forEach(o => (o.visible = false));
    game.updaters.push((dt, t) => this.figs.forEach(f => f.update(dt, t)));
    this.hintT = 0;
    this.hunter = new Hunter(game, this);
    game.updaters.push(dt => this.hunter.update(dt));
    this.dread = 0.2;
    this.wire();
  }

  // ---------------------------------------------------------------- props
  wire() {
    const g = this.g, h = this.h, R = this.R, st = this.st, N = () => g.name;
    const free = () => !g.busy && this.hunter.state !== 'chase';
    const hit = (w, hh, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(x, y, z); g.scene.add(m); return m; };
    h.interact(R.note, { prompt: () => 'Read the note', act: () => this.readNote() });
    h.interact(R.heightMarks, { prompt: () => st.mem.marks ? 'Pencil marks' : 'Look at the pencil marks', act: () => st.mem.marks ? g.say('Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.') : this.memMarks(), enabled: free });
    h.interact(R.photo, { prompt: () => st.mem.photo ? 'The photograph' : 'Pick up the photograph', act: () => st.mem.photo ? g.say('Two children in the photo. One face has been scratched away with something sharp.') : this.memPhoto(), enabled: free });
    h.interact(R.drawing, { prompt: () => 'Look at the drawing', act: () => g.say(`A crayon drawing. MOM. DAD. ${N().toUpperCase()}. And a fourth figure, scribbled over in black so hard the paper tore. Underneath, someone wrote <i>ME</i>.`, 7) });
    h.interact(R.bear, { prompt: () => 'Your old bear', act: () => g.say('One eye is missing. The other has been sewn back on, facing the wall.') });
    h.interact(R.scrawl, { prompt: () => 'The wall', act: () => g.say(`Your name. Over and over, in red crayon, pressed so hard the wax flaked.`), enabled: () => g.room === 'nursery' });
    h.interact(R.calendar, { prompt: () => 'The calendar', act: () => g.say('March. The 17th is circled in red, and someone has written a small <i>E.</i> inside the circle. The calendar is twenty-three years old.', 6) });
    // bunk bed: memory, then later a place to hide, and the finale
    const bunkHit = hit(0.9, 0.5, 1.9, R.bunk.x, 0.55, 10.0);
    h.interact(bunkHit, {
      prompt: () => st.phase === 'finale' ? 'Hide under the bed' : 'Touch the bottom bunk',
      act: () => st.phase === 'finale' ? this.finale() : this.memBunk(),
      enabled: () => free() && (st.phase === 'finale' || !st.mem.bunk),
    });
    // phone
    h.interact(R.phone.group, { prompt: () => 'Answer the phone', act: () => this.answerPhone(), enabled: () => !!this.ringing });
    // dresser drawer: a ribbon, receipts
    h.interact(R.drawer.group, {
      prompt: () => R.drawer.target === 0 ? 'Open the drawer' : 'Close the drawer',
      act: () => {
        const d = R.drawer;
        if (d.target === 0) { d.target = 1; if (!this.s.fx('drawer', V(9.6, 0.6, 10.0), { vol: 0.9, dur: 1.2 })) this.s.creak(V(9.6, 0.9, 10.0), 0.4, 0.4); setTimeout(() => g.say('Old receipts. A hospital bracelet, cut off, with no name on it. A red hair ribbon. Not yours.'), 500); }
        else { d.target = 0; this.s.thud(V(9.6, 0.9, 10.0), 0.2); }
      },
    });
    g.updaters.push(dt => { const d = R.drawer; d.open += (d.target - d.open) * (1 - Math.exp(-dt * 6)); d.group.position.x = 9.56 + d.open * 0.34; });
    // rocking chair
    h.interact(R.rocker.group, { prompt: () => st.mem.rocker ? 'Stop the chair' : 'Touch the rocking chair', act: () => st.mem.rocker ? this.stopChair() : this.memRocker(), enabled: free });
    g.updaters.push((dt, t) => { const r = R.rocker; r.rock *= Math.exp(-dt * (r.keep ? 0 : 0.4)); r.group.rotation.x = Math.sin(t * 2.4) * 0.12 * r.rock; });
    // TV
    h.interact(this.tvMesh(), { prompt: () => 'Turn off the TV', act: () => this.tvOff(), enabled: () => R.tv.on });
    g.updaters.push(dt => { if (st.nurseryEntered) R.mobile.rotation.y += dt * 0.25; });

    // ---- basement
    const BD = R.basementDoor;
    h.interact(BD.pivot, { prompt: () => 'Go down to the basement', act: () => this.toBasement(), enabled: () => !g.busy });
    h.interact(R.stairs, { prompt: () => 'Go back upstairs', act: () => this.fromBasement(), enabled: () => !g.busy });
    h.interact(R.breaker.group, { prompt: () => g.power ? 'The main switch' : 'Pull the main switch', act: () => this.breaker() });
    h.interact(R.pole, { prompt: () => 'Take the hooked pole', act: () => { R.pole.visible = false; st.items.pole = true; this.s.click(); g.say('A long wooden pole with a brass hook on the end. For the hatch in the hall ceiling.'); this.items(); if (st.wantPole) g.objective('Open the attic hatch in the hall ceiling.'); }, enabled: () => R.pole.visible });
    h.interact(R.workbench, { prompt: () => st.mem.bench ? 'The unfinished crib' : 'Touch the crib rails', act: () => st.mem.bench ? g.say('Crib rails, sanded smooth and never put together. Somebody started on the little room long before there was a baby to put in it.', 6) : this.memBench(), enabled: free });
    h.interact(R.freezer.hit, { prompt: () => 'The freezer', act: () => { this.s.fx('freezer', R.freezer.hit.getWorldPosition(new THREE.Vector3()), { vol: 0.8, dur: 2.2 }); g.say('It\'s humming, though the power is off. Inside, only frost. And small handprints on the inside of the lid.', 6); } });
    h.interact(R.crawl.hit, { prompt: () => 'Look into the crawlspace', act: () => this.crawl() });
    // ---- the hall hatch and the attic
    this.makeHatch();
    h.interact(R.atticHatch, { prompt: () => 'Climb down the ladder', act: () => this.fromAttic(), enabled: () => !g.busy && g.level === 1 });
    h.interact(R.musicBox.group, { prompt: () => R.musicBox.key.visible ? 'Take the key' : 'Open the music box', act: () => this.musicBox(), enabled: () => !g.busy });
    h.interact(hit(1.4, 0.6, 0.9, 2.3, LEVEL_Y['1'] + 0.3, 4.45), { prompt: () => st.mem.boxes ? `Boxes marked ${N().toUpperCase()}` : `Open the box marked ${N().toUpperCase()}'S THINGS`, act: () => st.mem.boxes ? g.say('Your winter coat. Your shoes. Your school photos, with the faces cut out.', 5) : this.memBoxes(), enabled: free });
    h.interact(R.dressForm, { prompt: () => 'The dress form', act: () => g.say('An old dress form under a dust sheet. It is about the height of a child.') });
    h.interact(R.rockingHorse, { prompt: () => 'Rocking horse', act: () => { g.say('Its paint is worn away where small hands held the ears. Two sets of handprints.'); this.s.creak(R.rockingHorse.position.clone().setY(3.3), 0.4, 0.8); } });
    // ---- the garden
    h.interact(R.swing.group, { prompt: () => st.mem.swing ? 'The swing' : 'Touch the swing', act: () => st.mem.swing ? g.say('The ropes are rotten through. It still sways, though there is no wind under the tree.') : this.memSwing(), enabled: free });
    g.updaters.push((dt, t) => { R.swing.group.rotation.z = Math.sin(t * 1.3) * (this.swingAmp ?? 0.05); });
    h.interact(R.grave.cross, { prompt: () => st.items.shovel && !R.grave.dug ? 'Dig' : 'A cross made of two sticks', act: () => this.grave() });
    h.interact(hit(1.1, 0.3, 0.8, R.grave.pos.x, 0.1, R.grave.pos.z), { prompt: () => st.items.shovel && !R.grave.dug ? 'Dig' : (R.grave.dug ? 'The hole' : 'A small mound of earth'), act: () => this.grave() });
    h.interact(R.tin, { prompt: () => 'Open the tin', act: () => this.openTin(), enabled: () => R.tin.visible && !st.items.tin });
    h.interact(R.gate, { prompt: () => 'Try the gate', act: () => { this.s.click(R.gate.position); g.say('Padlocked, and rusted solid. The fence is taller than you remember.'); } });
    h.interact(R.gown, { prompt: () => 'The washing line', act: () => g.say('A child\'s nightgown, pegged out in the rain. It is still warm.') });
    // ---- the shed
    h.interact(R.shovel, { prompt: () => 'Take the shovel', act: () => { R.shovel.visible = false; st.items.shovel = true; this.s.click(); g.say('A rusted shovel. There is dried earth on the blade.'); this.items(); g.objective('The mound under the oak.'); }, enabled: () => R.shovel.visible });
    h.interact(R.teethJar, { prompt: () => 'The jar', act: () => g.say('A jar of baby teeth. Far too many for one child.') });
    // ---- hiding places
    this.hides = [
      { name: 'wardrobe', prompt: 'Hide in the wardrobe', box: [0.6, 1.6, 0.5, 12.95, 1.0, 7.45], cam: V(13.2, 1.5, 7.35), yaw: Math.PI, out: V(12.0, 0, 7.75), reach: V(12.95, 0, 7.95) },
      { name: 'bath', prompt: 'Hide in the bath', box: [1.6, 0.6, 0.7, 0.95, 0.5, 11.55], cam: V(0.95, 0.75, 11.6), yaw: 0.15, out: V(1.5, 0, 10.6), reach: V(1.4, 0, 10.85) },
      { name: 'bed', prompt: 'Crawl under the bed', box: [1.9, 0.4, 1.5, 12.9, 0.2, 8.8], cam: V(12.4, 0.2, 8.8), yaw: Math.PI / 2, out: V(11.4, 0, 8.8), reach: V(11.6, 0, 8.8) },
      { name: 'bunk', prompt: 'Hide under the bunk', box: [0.9, 0.3, 1.9, R.bunk.x, 0.15, 10.0], cam: V(R.bunk.x - 0.05, 0.17, 10.05), yaw: -Math.PI / 2, out: V(5.6, 0, 10.0), reach: V(5.45, 0, 10.0) },
    ];
    for (const hd of this.hides) { const [w, hh, d, x, y, z] = hd.box; h.interact(hit(w, hh, d, x, y, z), { prompt: () => hd.prompt, act: () => this.hide(hd), enabled: () => !g.busy && !g.hidden && (hd.name !== 'bunk' || (st.mem.bunk && st.phase !== 'finale')) }); }
    // ---- diary pages
    this.pageMeshes = DIARY.map((p, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.2), label(['', '~~~~~~~~', '~~~~~~', '~~~~~~~~~', '~~~~~'], { w: 150, h: 200, font: '16px Georgia', color: 'rgba(40,40,90,.6)', tone: [226, 216, 190] }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = p.rot; m.position.set(...p.at); g.scene.add(m);
      h.interact(m, { prompt: () => 'A torn diary page', act: () => this.readPage(i, m), enabled: () => m.visible });
      return m;
    });
    // ---- doors to the outside
    h.refs.backDoor.onLocked = () => this.backDoor();
  }
  tvMesh() { let m = null; this.g.scene.traverse(o => { if (o.isMesh && o.material === this.R.tv.mat) m = o; }); return m || new THREE.Object3D(); }
  items() {
    const st = this.st, it = [];
    if (st.items.pole && !st.atticOpen) it.push('hooked pole');
    if (st.hasKey && !st.nurseryOpened) it.push('small brass key');
    if (st.items.shovel) it.push('shovel');
    if (st.items.tin) it.push('hospital bracelet: ELLIS');
    if (st.pages.length) it.push(`diary pages: ${st.pages.length} of ${DIARY.length}`);
    $('items').innerHTML = it.join('<br>');
  }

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
    g.say(g.touch.active ? '<span class="hint">Left stick to walk · Swipe to look around · USE or tap to interact · LIGHT for the flashlight · RUN to run</span>'
      : '<span class="hint">WASD to move · Mouse or swipe to look around · E or tap to interact · F to toggle flashlight · Shift to run</span>', 7);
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
    g.showNote(`<p>Hi!</p><p>Power's off until the sale on Monday, sorry. The breaker box is in the basement if you want to try it. Please walk through and take anything you want to keep. The family said everything left is yours.</p><p>Your old boxes are up in the attic (the pole for the hatch should be downstairs). The little room at the end of the hall was locked when we got here.</p><p>Thanks so much,<br>Dana</p>`);
    if (!this.st.noteRead) { this.st.noteRead = true; g._noteCb = () => g.objective('Walk through the house. Every room.'); }
  }
  readPage(i, m) {
    const g = this.g, st = this.st;
    m.visible = false; if (!st.pages.includes(i)) st.pages.push(i);
    this.s.click(); this.items();
    g.showNote(`<p style="font-size:.8em;color:#6a604c">Diary page (${st.pages.length} of ${DIARY.length})</p>` + DIARY[i].text.replace(/\{name\}/g, g.name));
    if (i === 0 || i === 1) st.knowsGrave = true;
  }

  memDone(id) {
    this.st.mem[id] = true;
    const n = ['marks', 'photo', 'bunk'].filter(k => this.st.mem[k]).length;
    if (n === 3 && !this.st.phoned && !this.st.phoneQueued) { this.st.phoneQueued = true; this.g.wait(7).then(() => this.ringPhone()); }
    if (n === 1 && !this.st.bathSlam) { this.st.bathSlam = true; this.g.wait(12).then(() => { this.s.door(this.R.bathDoor.pos, false); this.R.bathDoor.target = 0; }); }
  }

  // ---------------------------------------------------------------- memory plumbing
  async enter({ light, color = 0xffc68a, power = 9, rain = 0.012 }) {
    const g = this.g; g.busy = true; g.lockMove = true;
    this.hunter.pause(true);
    this.s.memoryIn(); this.s.fx('kids', null, { dur: 9, offset: 'rand', lp: 1400, wet: 0.9, fadeIn: 2.5, fadeOut: 3, vol: 0.35 });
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
    g.flashOn = this.savedFlash ?? true; g.G.memory.value = 0; g.G.distort.value = 0; this.s.setRain(g.outdoors ? 0.22 : 0.06); g._wasOut = undefined;
    this.s.setDread(this.dread || 0.2);
    await g.tween(g.G.flash, 'value', 0, abrupt ? 0.5 : 1.4);
    g.busy = false; g.lockMove = false;
    this.hunter.pause(false);
  }
  fig(opts, x, z, rotY, pose = 'stand', y = 0) {
    const f = makeFigure(opts); f.root.position.set(x, y, z); f.root.rotation.y = rotY; f.pose(POSES[pose], true);
    f.opacity = 0; f.targetOpacity = 1; this.g.scene.add(f.root); this.figs.push(f); return f;
  }
  clearFigs() { this.figs.forEach(f => f.root.removeFromParent()); this.figs = []; }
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
    const up = dt => { tt += dt * speed * 7; const s = Math.sin(tt) * 0.45; f.J.hpL.rotation.x = s; f.J.hpR.rotation.x = -s; f.J.knL.rotation.x = Math.max(0, -s) * 1.1 + 0.08; f.J.knR.rotation.x = Math.max(0, s) * 1.1 + 0.08; f.J.shL.rotation.x = -s * 0.5; f.J.shR.rotation.x = s * 0.5; f.J.torso.rotation.y = s * 0.08; r.position.x = sx + (x - sx) * o.k; r.position.z = sz + (z - sz) * o.k; };
    this.g.updaters.push(up);
    const steps = setInterval(() => this.s.footstep('wood', r.position, 0.35), 520 / speed);
    await this.g.tween(o, 'k', 1, d / speed, t => t);
    clearInterval(steps); this.g.updaters.splice(this.g.updaters.indexOf(up), 1);
    f.J.hpL.rotation.x = f.J.hpR.rotation.x = f.J.shL.rotation.x = f.J.shR.rotation.x = f.J.knL.rotation.x = f.J.knR.rotation.x = f.J.torso.rotation.y = 0;
  }
  line(who, text, f0, fig, opts = {}) {
    const p = new THREE.Vector3(); if (fig) { fig.J.head.getWorldPosition(p); fig.talking = true; }
    // the mouth moves for about as long as the words take
    const words = text.replace(/\{name\}/g, this.g.name || 'you').length * 0.065;
    if (fig) setTimeout(() => { fig.talking = false; }, Math.max(0.6, words) * 1000);
    return this.g.line(who, text, { f0, pos: fig ? p : null, vol: 0.12, ...opts });
  }

  // ---------------------------------------------------------------- MEMORY: the height marks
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
    const other = this.fig({ h: 1.18, kind: 'cold', child: true }, 3.68, 4.74, Math.PI, 'straight');
    other.opacity = 0; other.targetOpacity = 1;
    this.s.setDread(0.5);
    await g.wait(1.6);
    this.s.click(V(3.68, 1.3, 4.9));
    await this.line('Mom', 'Oh, sweetheart. You\'ve grown so much.', 190, mom, { hold: 0.8 });
    this.look(other); await g.wait(2.2);
    await this.exit(true);
    g.say('Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.', 7);
    this.dread = Math.max(this.dread, 0.25); this.memDone('marks');
  }

  // ---------------------------------------------------------------- MEMORY: the birthday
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
    for (const f of C.flames) { f.visible = false; C.light.intensity *= 0.8; this.s.voice('f', { whisper: true, vol: 0.05, pos: V(10.5, 0.7, 2.5) }); await g.wait(0.22); }
    C.light.intensity = 0; g.memLight.intensity = 0.4;
    await g.wait(1.4);
    await this.line('Mom', 'What did you wish for?', 190, mom, { hold: 0.5 });
    this.look(other); await g.wait(1.2);
    await this.line('???', 'That there was only one of us.', 150, other, { whisper: true, vol: 0.2 });
    g.updaters.splice(g.updaters.indexOf(flick), 1);
    await this.exit(true);
    g.say('In the photograph, one of the two children has had its face scratched away. You can\'t tell which one.', 7);
    this.dread = Math.max(this.dread, 0.35); this.memDone('photo'); this.st.hallGhost = 'armed'; this.st.mirrorGhost = 'armed';
  }

  // ---------------------------------------------------------------- MEMORY: the bunk bed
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
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.2);
    await g.tween(bot.root.rotation, 'x', -0.05, 2.2);
    this.look(bot); await g.wait(1.6);
    await this.exit(true);
    g.say('The bottom bunk is made up. Fresh sheets. You slept on the top. Nobody ever slept down here.', 7);
    this.dread = Math.max(this.dread, 0.45); this.memDone('bunk'); this.st.bearTurn = 'armed';
  }

  // ---------------------------------------------------------------- MEMORY: the workbench (basement)
  async memBench() {
    const g = this.g, Y = LEVEL_Y['-1'];
    await this.enter({ light: V(4.3, Y + 2.2, 1.4), power: 5 });
    const dad = this.fig({ h: 1.82 }, 4.4, 1.05, Math.PI, 'lean', Y);
    const you = this.fig({ h: 1.05, child: true }, 5.6, 1.6, -Math.PI * 0.7, 'stand', Y);
    let sand = 0; const sander = (dt, t) => { sand += dt; dad.J.shR.rotation.x = -1.0 + Math.sin(t * 7) * 0.25; dad.J.shL.rotation.x = -1.0 + Math.sin(t * 7 + 1) * 0.2; };
    g.updaters.push(sander);
    const rasp = setInterval(() => this.s.voice('shh', { whisper: true, vol: 0.04, pos: V(4.4, Y + 0.95, 0.5) }), 900);
    await g.wait(1.2);
    await this.line('Dad', 'Pass me the sandpaper, {name}. The fine one.', 120, dad);
    await this.line('You', 'What are you making?', 300, you);
    await this.line('Dad', 'Your mother wants the little room ready.', 118, dad, { hold: 0.4 });
    await this.line('You', 'Is there going to be a baby?', 300, you, { hold: 0.6 });
    clearInterval(rasp); g.updaters.splice(g.updaters.indexOf(sander), 1);
    await g.wait(1.0);
    await this.line('Dad', 'There already is.', 112, dad, { hold: 1.0 });
    // something sits on the stairs, watching
    const other = this.fig({ h: 1.16, kind: 'cold', child: true }, 1.0, 3.3, Math.PI, 'sit', Y + 1.35);
    this.s.creak(V(1.0, Y + 1.4, 3.3), 0.5, 0.9);
    await g.wait(1.2);
    await this.line('Dad', 'Don\'t tell your mother you\'ve seen him. She thinks only she can.', 112, dad, { hold: 0.6 });
    this.look(other); await g.wait(2.0);
    await this.exit(true);
    g.say('Crib rails, sanded smooth and never put together.', 5);
    this.dread = Math.max(this.dread, 0.4); this.st.mem.bench = true;
  }

  // ---------------------------------------------------------------- MEMORY: the boxes (attic)
  async memBoxes() {
    const g = this.g, Y = LEVEL_Y['1'], DF = this.R.dressForm;
    await this.enter({ light: V(4.0, Y + 1.9, 6.0), power: 4 });
    DF.visible = false;
    const mom = this.fig({ h: 1.68 }, 2.4, 5.1, Math.PI, 'lean', Y);
    const you = this.fig({ h: 1.08, child: true }, 3.6, 6.0, -Math.PI * 0.6, 'stand', Y);
    await g.wait(1.0);
    await this.line('Mom', 'Just the winter things, for now.', 200, mom);
    await this.line('You', 'But I still wear those.', 300, you);
    await this.line('Mom', 'Not for much longer, sweetheart.', 195, mom, { hold: 0.5 });
    const other = this.fig({ h: 1.18, kind: 'cold', child: true }, 5.4, 5.4, -Math.PI / 2, 'stand', Y);
    other.J.shL.rotation.z = 0.5; other.J.shR.rotation.z = -0.5; // holding out its arms, like being fitted for a coat
    await g.wait(1.3);
    mom.root.rotation.y = Math.PI / 2; mom.pose(POSES.stand);
    await this.line('Mom', 'There. See? It fits him perfectly.', 205, mom, { hold: 0.8 });
    this.look(other); await g.wait(1.8);
    await this.exit(true);
    // the dress form is closer than it was
    DF.visible = true; DF.position.set(4.6, Y, 5.9);
    this.h.colliders.filter(c => c.lv === 1 && c.x0 > 5.1 && c.x0 < 5.3).forEach(c => Object.assign(c, { x0: 4.4, x1: 4.8, z0: 5.7, z1: 6.1 }));
    g.say('Your winter coat. Your shoes. Your school photos, with the faces cut out.', 6);
    this.dread = Math.max(this.dread, 0.45); this.st.mem.boxes = true;
  }

  // ---------------------------------------------------------------- MEMORY: the swing (garden)
  async memSwing() {
    const g = this.g, S = this.R.swing;
    await this.enter({ light: V(S.pos.x - 1, 3.2, S.pos.z + 1.5), color: 0xffe0b0, power: 7, rain: 0 });
    this.swingAmp = 0.45;
    const sw = this.fig({ h: 1.14, kind: 'cold', child: true }, 0, 0, 0, 'sit');
    S.group.add(sw.root); sw.root.position.set(0, -3.09, 0); sw.root.rotation.y = Math.PI / 2;
    const mom = this.fig({ h: 1.68 }, S.pos.x - 1.0, S.pos.z, Math.PI / 2, 'stand');
    const pushT = (dt, t) => { const k = Math.sin(t * 1.3); mom.J.shL.rotation.x = mom.J.shR.rotation.x = k < -0.6 ? -1.4 : -0.3; };
    g.updaters.push(pushT);
    const you = this.fig({ h: 1.08, child: true }, S.pos.x + 0.3, S.pos.z + 1.8, Math.PI, 'stand');
    await g.wait(1.2);
    await this.line('Mom', 'Higher? Higher!', 215, mom, { hold: 0.3 });
    this.s.voice('ha ha ha', { f0: 320, vol: 0.1, pos: S.pos });
    await g.wait(1.5);
    await this.line('You', 'Mom, can I have a turn?', 300, you);
    await g.wait(1.0);
    await this.line('Mom', 'Hold on tight, sweetheart!', 215, mom);
    await this.line('You', 'Mom?', 300, you, { hold: 0.6 });
    await this.line('Mom', '{name}, go inside. It\'s getting cold.', 190, mom, { hold: 0.4 });
    g.updaters.splice(g.updaters.indexOf(pushT), 1);
    this.swingAmp = 0.05;
    this.look(sw);
    await this.line('???', 'She doesn\'t hear you anymore.', 150, sw, { whisper: true, vol: 0.2, hold: 0.6 });
    await this.exit(true);
    g.say('The ropes are rotten through. Under the tree, a small mound of earth, and a cross made of two sticks.', 7);
    this.dread = Math.max(this.dread, 0.4); this.st.mem.swing = true;
  }

  // ---------------------------------------------------------------- the phone & the hunt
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
    const c = this.s.ctx, n = this.s.noiseSrc(), bp = this.s.filt('bandpass', 1800, 0.8), ng = this.s.out(null, 0); ng.gain.value = 0.05; n.connect(bp); bp.connect(ng); n.start();
    await g.wait(2.5);
    g.say('<i>...static. And breathing, very close to the receiver.</i>', 4);
    await g.wait(3.5);
    await g.line('Phone', 'You\'re in my house.', { f0: 250, whisper: true, vol: 0.2 });
    await g.wait(0.8);
    await g.line('Phone', 'She doesn\'t remember you. Why do you remember her?', { f0: 250, whisper: true, vol: 0.2 });
    await g.wait(0.6);
    await g.line('Phone', 'Let\'s play hide and seek. The key is in the music box.', { f0: 260, whisper: true, vol: 0.2 });
    await g.line('Phone', 'If I find you, I get to keep you.', { f0: 250, whisper: true, vol: 0.22, hold: 0.4 });
    ng.gain.setTargetAtTime(0, c.currentTime, 0.02); n.stop(c.currentTime + 0.2);
    this.s.click(); this.s.thud(this.R.phone.pos, 0.3);
    this.R.phone.handset.position.y = 0.11; this.R.phone.handset.rotation.x = 0;
    if (g.power) { g.powerFlicker = 1.2; await g.wait(1.2); this.setPower(false); this.st.powerCut = true; g.say('Every light in the house dies at once.', 4); }
    g.busy = false; g.lockMove = false;
    this.R.musicBox.key.visible = true; this.dread = 0.55; this.s.setDread(0.55); g.state.dread = true;
    g.objective('Find the key in the music box. Don\'t let it find you.');
    await g.wait(1.0);
    this.hunter.begin('B2');
    await g.wait(3.5);
    g.say('<span class="hint">If it sees you, run. Hide in a wardrobe, under a bed, or in the bath. It sees your flashlight from further away.</span>', 7);
    await g.wait(20); this.tvOn();
  }
  caught(n) {
    const g = this.g;
    if (n >= 3) return this.endingTaken();
    if (g.hidden) this.unhide(true);
    g.camOverride = null; g.level = 0; g.pos.set(13.0, 0, 6.0); g.yaw = Math.PI / 2; g.pitch = -0.3; g.vel.set(0, 0);
    g.busy = false; g.lockMove = true;
    g.tween(g.G.fade, 'value', 0, 3);
    this.s.heartbeat(0.5);
    g.wait(1.0).then(() => { g.say(n === 1 ? 'You come to on the hall floor. It let you go. Somewhere in the house, it starts counting again.' : '"One more time," it whispers, from everywhere. "Then you\'re mine."', 6); g.lockMove = false; });
    g.wait(4).then(() => this.hunter.begin());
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

  // ---------------------------------------------------------------- power
  setPower(on) {
    const g = this.g; g.power = on;
    if (!this._glow) { this._glow = new Set(); g.scene.traverse(o => { if (o.isMesh && o.material && o.material.userData && o.material.userData.glow) this._glow.add(o.material); }); }
    for (const m of this._glow) m.emissiveIntensity = on ? m.userData.glow : 0;
    if (on) this.s.hum && this.s.hum(true); else this.s.hum && this.s.hum(false);
  }
  async breaker() {
    const g = this.g, B = this.R.breaker, st = this.st;
    if (g.power) { g.say('The main switch is up. Upstairs, the lights are buzzing.'); return; }
    if (st.powerCut) { this.s.click(B.group.position); g.say('The main switch has been snapped clean off.'); return; }
    B.lever.rotation.x = -0.6; this.s.thud(B.group.position, 0.5); this.s.click(B.group.position);
    g.powerFlicker = 0.8; this.setPower(true);
    await g.wait(1.0);
    if (st.phoned) { // too late: every bulb blows
      await g.wait(2.5); g.powerFlicker = 0.6; await g.wait(0.6); this.s.sting(0.4); this.setPower(false); st.powerCut = true;
      g.say('The bulbs flare white and burst, one after another, all through the house.', 5); return;
    }
    g.say('Somewhere above you, the lights flicker on. Most of them.', 4);
  }

  // ---------------------------------------------------------------- basement
  async toBasement() {
    const g = this.g, D = this.R.basementDoor;
    this.s.door(D.pos, true); await g.tween(D.pivot.rotation, 'y', D.base - 1.2, 0.8);
    await g.goLevel(-1, 1.0, 1.45, 0, { steps: 12 });
    D.pivot.rotation.y = D.base;
    if (!this.st.basementSeen) { this.st.basementSeen = true; g.say('Fourteen steps. You used to count them in the dark. It smells of wet stone and something sweet.', 6); }
  }
  async fromBasement() { const g = this.g; await g.goLevel(0, 1.0, 4.3, 0, { steps: 12 }); this.s.door(this.R.basementDoor.pos, false); }
  crawl() {
    const g = this.g;
    if (this.st.crawlSeen) { g.say(`Small shoes, in pairs, in rows. A paper tag on each one. One of the tags says <i>${g.name}</i>.`, 6); return; }
    this.st.crawlSeen = true; this.s.sting(0.2);
    g.say(`Shoes. Children's shoes, in pairs, lined up in rows in the dirt. Some are very old. Each has a paper tag with a name.`, 6);
    g.wait(6.5).then(() => g.say(`Thomas. Ruth. Ada. Michael. Lily... and <i>${g.name}</i>. Your first school shoes.`, 6));
  }

  // ---------------------------------------------------------------- attic
  makeHatch() {
    const g = this.g, h = this.h, M = h.M;
    const piv = new THREE.Group(); piv.position.set(8.0, 2.69, 5.69); g.scene.add(piv);
    const panel = h.mesh(new RoundedBoxGeometry(0.62, 0.03, 0.62, 2, 0.006), M.paint, 0, -0.015, 0.31, { parent: piv });
    h.mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 12), M.brass, 0, -0.04, 0.55, { parent: piv }).rotation.x = Math.PI / 2;
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ color: 0x000000 })); hole.rotation.x = Math.PI / 2; hole.position.set(8.0, 2.695, 6.0); hole.visible = false; g.scene.add(hole);
    const lad = new THREE.Group(); lad.position.set(8.0, 2.69, 5.75); lad.visible = false; g.scene.add(lad);
    const L = 2.95, ang = Math.atan2(1.0, 2.69);
    for (const dx of [-0.22, 0.22]) { const r = h.mesh(new THREE.BoxGeometry(0.05, L, 0.03), M.oak, dx, -L / 2, 0, { parent: lad }); }
    for (let i = 1; i < 11; i++) h.mesh(new THREE.BoxGeometry(0.44, 0.025, 0.07), M.oak, 0, -i * 0.27, 0, { parent: lad });
    lad.rotation.x = -ang;
    this.hatch = { piv, hole, lad, open: false };
    const hitM = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.7), new THREE.MeshBasicMaterial({ visible: false })); hitM.position.set(8.0, 2.55, 6.0); g.scene.add(hitM);
    h.interact(hitM, {
      prompt: () => this.hatch.open ? 'Climb into the attic' : (this.st.items.pole ? 'Pull down the attic hatch' : 'A hatch in the ceiling'),
      act: () => this.hatchAct(), enabled: () => !g.busy && g.level === 0,
    });
    h.interact(lad, { prompt: () => 'Climb into the attic', act: () => this.toAttic(), enabled: () => !g.busy && this.hatch.open && g.level === 0 });
  }
  async hatchAct() {
    const g = this.g, st = this.st, H = this.hatch;
    if (H.open) return this.toAttic();
    if (!st.items.pole) { st.wantPole = true; g.say('A hatch in the ceiling. Too high to reach. There used to be a pole with a hook for it.'); g.objective('Find the pole for the attic hatch. The basement?'); return; }
    H.open = true; st.atticOpen = true; this.items();
    this.s.creak(V(8, 2.6, 6), 0.8, 1.4);
    await g.tween(H.piv.rotation, 'x', 1.45, 1.0);
    H.hole.visible = true; H.lad.visible = true; this.s.thud(V(8, 0.2, 6.6), 0.5);
    g.say('The ladder unfolds with a shriek of old springs. Above it, the dark smells of dust and mothballs.', 5);
    if (st.wantPole) g.objective(st.phoned ? 'Find the key in the music box.' : 'Walk through the house. Every room.');
  }
  async toAttic() { await this.g.goLevel(1, 8.0, 6.85, Math.PI / 2, { steps: 9, climb: true }); if (!this.st.atticSeen) { this.st.atticSeen = true; this.g.say('Rain drums on the roof, inches above your head.', 4); this.s.setRain(0.14); } }
  async fromAttic() { await this.g.goLevel(0, 7.3, 6.3, -Math.PI / 2, { steps: 9, climb: true }); this.s.setRain(0.06); }
  async musicBox() {
    const g = this.g, MB = this.R.musicBox, st = this.st;
    if (MB.key.visible) {
      MB.key.visible = false; st.hasKey = true; this.R.nurseryDoor.locked = false; this.s.click(); this.items();
      g.say('A small brass key. It\'s warm, like someone was holding it.'); g.objective('Open the little room at the end of the hall.');
      return;
    }
    if (MB.lid.rotation.x < -0.5) { MB.lid.rotation.x = 0; this.s.click(MB.pos); return; }
    MB.lid.rotation.x = -1.6; MB.dancer.visible = true;
    const w = this.s.fx('wind', MB.pos, { vol: 0.9, dur: 1.6 });
    setTimeout(() => this.s.musicBox(LULLABY.slice(0, 8), { tempo: 0.5, detune: 0.6, pos: MB.pos, vol: 0.13 }), w ? 1500 : 0);
    g.say(st.phoned ? '' : 'It plays the lullaby, slow and out of tune. The little velvet tray is empty.', 5);
  }

  // ---------------------------------------------------------------- the garden & the shed
  async backDoor() {
    const g = this.g, D = this.R.backDoor;
    if (!this.st.backUnbolted) { this.st.backUnbolted = true; this.s.click(D.pos); g.say('Bolted from the inside. The bolt is stiff, but it slides.', 4); }
    D.locked = false; D.target = 1; this.s.door(D.pos, true);
  }
  shedLock() {
    const g = this.g; if (g.codeOpen) return;
    g.say('A number padlock. Four dials.');
    this.openCode(code => {
      if (code === CODE) { this.R.shedDoor.locked = false; this.R.padlock.visible = false; if (!this.s.fx('clasp', this.R.shedDoor.pos, { vol: 1, dur: 1.6 })) { this.s.click(this.R.shedDoor.pos); this.s.thud(this.R.shedDoor.pos, 0.3); } g.say('The lock drops open.'); return true; }
      this.s.click(this.R.shedDoor.pos); this.st.codeTries = (this.st.codeTries || 0) + 1; g.say(this.st.codeTries > 2 ? 'It won\'t open. A date, maybe. Something that mattered to this family.' : 'It won\'t open.'); return false;
    });
  }
  openCode(onTry) {
    const g = this.g, el = $('code'), digs = el.querySelector('.digs'); const v = [0, 0, 0, 0];
    g.codeOpen = true; g.lockMove = true;
    if (document.pointerLockElement) document.exitPointerLock();
    const draw = () => { digs.innerHTML = v.map((d, i) => `<div class="dig"><button data-i="${i}" data-d="1">&#9650;</button><span>${d}</span><button data-i="${i}" data-d="-1">&#9660;</button></div>`).join(''); };
    draw(); el.classList.remove('hidden');
    const close = () => { el.classList.add('hidden'); g.codeOpen = false; g.lockMove = false; removeEventListener('keydown', key); g.lock(); };
    let cur = 0;
    const tryIt = () => { if (onTry(v.join(''))) close(); };
    const key = e => { if (/^Digit\d$/.test(e.code)) { v[cur] = +e.code.slice(5); cur = (cur + 1) % 4; draw(); } if (e.code === 'Enter') tryIt(); if (e.code === 'Escape' || e.code === 'KeyE') close(); };
    addEventListener('keydown', key);
    digs.onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i; v[i] = (v[i] + +b.dataset.d + 10) % 10; this.s.click(); draw(); };
    $('codeTry').onclick = tryIt; $('codeBack').onclick = close;
  }
  async grave() {
    const g = this.g, st = this.st, G = this.R.grave;
    if (G.dug) { g.say(st.items.tin ? 'A small, empty hole.' : 'A rusted tin box in the bottom of the hole.'); return; }
    if (!st.items.shovel) { g.say(st.knowsGrave ? 'A small mound under the oak. The cross has an <i>E.</i> scratched into it. You need something to dig with.' : 'A small mound of earth under the tree. A cross made of two sticks, with an <i>E.</i> scratched into it.', 6); if (!st.wantShovel) { st.wantShovel = true; g.objective('Something to dig with. The shed?'); } return; }
    g.busy = true; g.lockMove = true;
    await g.tween(g.G.fade, 'value', 0.85, 0.6);
    for (let i = 0; i < 7; i++) { if (!this.s.fx('dig', G.pos, { vol: 1.0, rate: 0.9 + Math.random() * 0.2 })) { this.s.footstep('grass', G.pos, 1.2); this.s.thud(G.pos, 0.25); } await g.wait(0.75); }
    this.s.fx('clink', G.pos, { vol: 0.8 });
    G.dug = true; G.mound.visible = false; G.hole.visible = true; this.R.tin.visible = true; this.R.tin.position.y = -0.04;
    await g.tween(g.G.fade, 'value', 0, 0.8);
    g.busy = false; g.lockMove = false;
    g.say('Not deep. The shovel strikes metal. A small tin box.', 4);
  }
  openTin() {
    const g = this.g, st = this.st;
    st.items.tin = true; this.R.tin.visible = false; if (!this.s.fx('tin', null, { vol: 0.8, dur: 1.5 })) this.s.click(); this.items();
    g.showNote(`<p>Inside the tin, wrapped in a baby blanket gone grey:</p><p>A hospital bracelet, small enough to fit around two of your fingers. <b>ELLIS</b>. March 17.</p><p>A lock of fine dark hair, tied with red thread.</p><p>A photograph of a woman in a hospital bed. She is holding something very small and looking at the camera as if daring it to take him away.</p>`);
    g._noteCb = () => { g.say('He had a name. Nobody has said it out loud in this house for a very long time.', 6); this.dread = Math.max(this.dread, 0.5); };
  }

  // ---------------------------------------------------------------- hiding
  hide(hd) {
    const g = this.g;
    g.hidden = hd; g.lockLook = false;
    g.camOverride = { pos: hd.cam.clone() }; g.yaw = hd.yaw; g.pitch = 0; this.hideYaw = hd.yaw;
    this._clamp = () => { if (!g.hidden) return; let d = g.yaw - this.hideYaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; g.yaw = this.hideYaw + Math.max(-0.8, Math.min(0.8, d)); g.pitch = Math.max(-0.35, Math.min(0.35, g.pitch)); };
    g.updaters.push(this._clamp);
    if (hd.name === 'wardrobe') { this.R.wardrobe.rotation.y = -0.08; this.s.creak(hd.cam, 0.4, 0.5); }
    if (hd.name === 'bath') this.s.footstep('tile', hd.cam, 0.6);
    $('hideV').classList.add('on'); this.s.breath && this.s.breath(true);
  }
  unhide(silent) {
    const g = this.g, hd = g.hidden; if (!hd) return;
    g.hidden = null; g.camOverride = null; g.pos.set(hd.out.x, 0, hd.out.z); g.vel.set(0, 0);
    g.updaters.splice(g.updaters.indexOf(this._clamp), 1);
    if (hd.name === 'wardrobe') { this.R.wardrobe.rotation.y = -0.5; if (!silent) this.s.creak(hd.cam, 0.4, 0.6); }
    $('hideV').classList.remove('on'); this.s.breath && this.s.breath(false);
  }

  // ---------------------------------------------------------------- MEMORY: the nursery
  async memRocker() {
    const g = this.g, Rk = this.R.rocker;
    await this.enter({ light: V(-2.0, 2.3, 6.0), power: 3.5 });
    Rk.rock = 1; Rk.keep = true;
    const mom = this.fig({ h: 1.68 }, -3.0, 6.9, Math.PI * 0.82, 'sitHug', 0);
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
    this.finaleArmed = true; this.hunter.stop();
    g.say('The lock turns under your hand. Then, slowly, it turns back.', 4);
    this.s.click(V(14, 1, 6)); await g.wait(0.6); this.s.click(V(14, 1, 6));
    await g.wait(2.5);
    const D = this.R.childDoor; D.slam = true; D.target = 1; this.s.thud(D.pos, 1.0); this.s.sting(0.25);
    await g.wait(1.5);
    this.s.musicBox(LULLABY, { tempo: 0.6, detune: 0.7, pos: V(5.5, 0.8, 10), vol: 0.16 });
    this.R.bunk.blanket.scale.y = 4; this.R.bunk.blanket.position.y = 0.7;
    st.phase = 'finale';
    g.objective('Go to your room.');
  }

  async finale() {
    const g = this.g, B = this.R.bunk;
    g.busy = true; g.lockMove = true; this.R.bunk.blanket.scale.y = 1; this.R.bunk.blanket.position.y = 0.63;
    this.s.footstep('wood', V(B.x + 0.6, 0, 10), 1);
    await g.tween(g.G.fade, 'value', 1, 0.8);
    g.camOverride = { pos: V(B.x - 0.05, 0.17, 10.05) };
    g.yaw = -Math.PI / 2; g.pitch = 0.04; g.flashOn = true; g.flashPower = 0.55;
    const clamp = () => { const c = -Math.PI / 2; g.yaw = Math.max(c - 0.7, Math.min(c + 0.7, g.yaw)); g.pitch = Math.max(-0.25, Math.min(0.35, g.pitch)); };
    g.updaters.push(clamp);
    const D = this.R.childDoor; D.target = 0; D.amt = 0;
    await g.tween(g.G.fade, 'value', 0, 1.2);
    this.s.heartbeat(0.4); await g.wait(1.2); this.s.heartbeat(0.45);
    await g.wait(1.4);
    await this.enter({ light: V(6.8, 2.3, 9.5), power: 6 });
    D.target = 1; D.amt = 1;
    const mom = this.fig({ h: 1.68 }, 6.5, 7.4, 0, 'stand');
    const dad = this.fig({ h: 1.82 }, 6.8, 7.2, 0, 'stand');
    const other = this.fig({ h: 1.16, kind: 'cold', child: true }, 6.3, 7.6, 0, 'stand');
    await Promise.all([this.walk(other, 5.4, 10.4, 0.8), this.walk(mom, 5.55, 9.7, 0.8), g.wait(0.6).then(() => this.walk(dad, 6.2, 10.9, 0.8))]);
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
    g.tween(g.memLight, 'intensity', 0, 2.5); g.tween(g.G.memory, 'value', 0, 3);
    this.s.setRain(0.03); await g.wait(3);
    this.h.present.forEach(o => (o.visible = true)); this.h.past.forEach(o => (o.visible = false));
    this.clearFigs(); g.moon.intensity = g.moonBase; g.hemi.intensity = 0.2; g.hemi.color.set(0x4a5878);
    this.s.setDread(0.9);
    for (let i = 0; i < 5; i++) { this.s.heartbeat(0.5 + i * 0.08); await g.wait(1.0 - i * 0.08); }
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.6);
    await g.wait(2.2);
    const head = this.makeHangingHead(); head.position.set(B.x + 0.68, 0.95, 10.05); g.scene.add(head);
    this.s.creak(V(B.x + 0.6, 0.6, 10), 0.4, 2.0);
    g.yaw = -Math.PI / 2; g.flashOn = true; g.flashPower = 0.6;
    await g.tween(head.position, 'y', 0.33, 3.2, t => 1 - Math.pow(1 - t, 3));
    await g.wait(1.2);
    await this.g.line('', `${g.name}.`, { whisper: true, vol: 0.25, pos: head.position, f0: 240 });
    // if you know his name, you can say it
    if (this.st.items.tin) {
      const said = await this.choice('Say his name', 7);
      if (said) { g.updaters.splice(g.updaters.indexOf(clamp), 1); return this.endingRemembered(head); }
    } else await g.wait(0.6);
    await this.g.line('', 'It\'s my turn to remember you.', { whisper: true, vol: 0.28, pos: head.position, f0: 240, gap: 0 });
    g.tween(head.position, 'x', B.x + 0.38, 0.25, t => t);
    g.G.distort.value = 1; this.s.sting(1.0);
    await g.wait(0.22);
    g.G.fade.value = 1; this.s.silence(4); g.ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    await g.wait(3);
    this.epilogue();
  }
  // a timed choice: shows a prompt, resolves true if the player presses E / taps USE in time
  choice(text, secs) {
    const g = this.g;
    return new Promise(res => {
      const pr = $('prompt'); let done = false;
      g.choiceCb = () => { if (done) return; done = true; g.choiceCb = null; pr.classList.remove('show'); res(true); };
      const show = () => { if (done) return; pr.innerHTML = `<b>${g.touch.active ? 'USE' : 'E'}</b> ${text}`; pr.classList.add('show'); };
      const iv = setInterval(show, 100);
      g.wait(secs).then(() => { clearInterval(iv); if (!done) { done = true; g.choiceCb = null; pr.classList.remove('show'); res(false); } });
    });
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

  // ---------------------------------------------------------------- endings
  endCard(n, name, lines) {
    for (const id of ['hud', 'obj', 'items', 'prompt', 'dot', 'stam', 'touch', 'sub']) { const e = $(id); if (e) e.style.display = 'none'; }
    const el = $('cards'); el.classList.remove('hidden');
    el.innerHTML = `<div class="end in"><h1>THE HOUSE REMEMBERS YOU</h1><p>Ending ${n} of 3: <i>${name}</i></p>${lines || ''}<p>Thank you for playing.</p><button id="again">Walk through again</button></div>`;
    $('again').onclick = () => location.reload();
  }
  voicemail(from, paras) {
    const el = $('cards'); el.classList.remove('hidden');
    el.innerHTML = `<div class="vm in"><div class="vmh">1 new voicemail &middot; ${from} &middot; 9:14 AM</div>${paras.map(p => `<p>"${p}"</p>`).join('')}</div>`;
  }
  async epilogue() { // ending 1: replaced
    const g = this.g;
    await this.cards(['Monday.'], 2.8);
    this.voicemail('Dana (Agency)', ['Hi, it\'s Dana. Quick thing, a bit odd. I mentioned you to the family and they were... confused. They said they only ever had the one child.', 'Anyway! The buyers loved the house. Their little one has already picked out a room.']);
    await g.wait(11);
    this.endCard(1, 'Replaced', this.st.items.tin ? '' : '<p style="font-size:13px;color:#5e584e">There was something buried under the oak. Did he have a name?</p>');
  }
  async endingRemembered(head) {
    const g = this.g, B = this.R.bunk;
    this.s.voice('ellis', { key: 'You:ellis', who: 'You', f0: 255, pos: g.camera.position, vol: 0.25 });
    g.say(`<span class="who">${g.name}</span>Ellis.`, 3);
    await g.wait(2.2);
    // it stops
    await g.line('', '...', { whisper: true, vol: 0.1, pos: head.position, f0: 240 });
    await g.line('', 'Say it again.', { whisper: true, vol: 0.2, pos: head.position, f0: 240 });
    this.s.voice('ellis', { key: 'You:ellis', who: 'You', f0: 250, pos: g.camera.position, vol: 0.25 }); g.say(`<span class="who">${g.name}</span>Ellis. Your name is Ellis.`, 3.5);
    await g.wait(3.0);
    await g.tween(head.position, 'y', 0.95, 2.4);
    g.scene.remove(head);
    // a warm memory that belongs to someone else
    await this.enter({ light: V(6.5, 2.3, 9.6), color: 0xffd8a8, power: 6, rain: 0 });
    g.camOverride = null; g.pos.set(6.4, 0, 8.4); g.yaw = Math.PI * 0.85; g.pitch = -0.05;
    const mom = this.fig({ h: 1.68 }, 7.4, 10.6, Math.PI * 1.15, 'sitHug', 0);
    const baby = this.fig({ h: 0.7, kind: 'warm', child: true }, 0, 0, 0, 'sit'); mom.J.torso.add(baby.root); baby.root.position.set(0, -0.1, 0.24); baby.root.scale.setScalar(0.7);
    const ellis = this.fig({ h: 1.16, kind: 'cold', child: true }, 5.6, 9.2, Math.PI * 0.4, 'stand');
    await g.wait(1.5);
    await this.line('Mom', 'Ellis. My Ellis. Six pounds, two ounces.', 185, mom, { hold: 0.8 });
    await this.line('Mom', 'I counted your fingers four times so I would remember.', 180, mom, { hold: 0.8 });
    await this.walk(ellis, 7.0, 10.3, 0.6);
    ellis.mat.color.set(0xffd9a8); ellis.mat.emissive.set(0xffa860); ellis.mat.emissiveIntensity = 0.5; ellis.targetOpacity = 0;
    this.look(mom);
    await this.line('Mom', 'And {name}. I remember {name} too. I\'m so sorry.', 180, mom, { hold: 1.2 });
    mom.targetOpacity = 0; baby.targetOpacity = 0;
    await g.wait(2.5);
    await this.exit(false);
    // morning
    this.s.setRain(0); g.moonBase = 3.2; g.moon.intensity = 3.2; g.moon.color.set(0xffc890); g.hemi.color.set(0xc8b090); g.hemi.intensity = 0.55; this.h.refs.sky.material.color.set(0xd8b8a0);
    g.flashOn = false; this.s.setDread(0);
    g.say('Grey morning light through the curtains. The rain has stopped. Somewhere downstairs, the front door is standing open.', 7);
    await g.wait(8);
    g.G.fade.value = 0; await g.tween(g.G.fade, 'value', 1, 3); g.ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    await this.cards(['Monday.'], 2.8);
    this.voicemail('Dana (Agency)', ['Hi, it\'s Dana. So, the mother called me herself this morning. She asked if someone could put flowers under the oak in the back garden. She was crying.', `She said to tell you she remembers you. She said to say your name, so I am. ${g.name}.`, 'Anyway. The sale went through. Take care of yourself, okay?']);
    await g.wait(13);
    this.endCard(2, 'Remembered');
  }
  async endingTaken() {
    const g = this.g; g.ending = true; this.hunter.stop();
    if (document.pointerLockElement) document.exitPointerLock();
    await this.cards(['It is very dark in the little room.', 'Downstairs, you can hear them calling your name.', 'They aren\'t talking to you.'], 3.4);
    this.voicemail('Dana (Agency)', ['Hi, it\'s Dana! I\'ve been trying to reach you. The family says you never came by? The key\'s still under the mat.', 'Oh, and the buyers asked me something funny. Their little one keeps saying there\'s a kid in the walls who wants to play hide and seek.']);
    await g.wait(12);
    this.endCard(3, 'Taken');
  }

  // ---------------------------------------------------------------- ambient scares & triggers
  update(dt) {
    const g = this.g, st = this.st, R = this.R;
    if (g.busy) return;
    const cam = g.camera, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.hintT -= dt;
    if (this.hintT <= 0 && st.noteRead) {
      this.hintT = 4 + Math.random() * 3;
      const spots = [];
      if (!st.mem.marks) spots.push(V(3.68, 1.2, 4.85)); if (!st.mem.photo) spots.push(V(13.6, 1.45, 2.55)); if (!st.mem.bunk) spots.push(V(R.bunk.x, 0.7, 10));
      if (st.nurseryEntered && !st.mem.rocker) spots.push(R.rocker.pos);
      if (!st.mem.bench) spots.push(V(4.4, LEVEL_Y['-1'] + 1.0, 0.45)); if (!st.mem.boxes) spots.push(V(2.3, LEVEL_Y['1'] + 0.5, 4.45)); if (!st.mem.swing) spots.push(R.swing.pos);
      for (const p of spots) if (p.distanceTo(cam.position) < 4.5) { this.s.musicBox([[76, 79, 72, 74][(Math.random() * 4) | 0]], { pos: p, vol: 0.09 }); break; }
    }
    if (g.level === 0) {
      if (st.hallGhost === 'armed' && g.room === 'hall' && g.pos.x > 6 && fwd.x < -0.9 && this.hunter.state === 'off') { st.hallGhost = 'done'; this.hallGhost(); }
      if (st.mirrorGhost === 'armed' && g.room === 'bath' && g.pos.z < 9.8 && g.pos.x < 1.9 && fwd.x < -0.85) { st.mirrorGhost = 'done'; this.mirrorGhost(); }
      if (!st.nurseryEntered && g.room === 'nursery') { st.nurseryEntered = true; st.nurseryOpened = true; this.items(); this.s.fx('baby', V(-2.0, 1.0, 4.5), { vol: 0.25, delay: 6, dur: 3.5, offset: 'rand', lp: 2500, wet: 0.7, fadeIn: 0.4, fadeOut: 1.2 }); this.s.musicBox(LULLABY, { tempo: 0.62, detune: 0.5, pos: V(-2.0, 1.2, 4.5), vol: 0.13 }); g.objective(''); setTimeout(() => g.say('The mobile above the crib is turning. There is no draught.'), 2500); }
      if (st.bearTurn === 'armed' && g.room !== 'child' && g.room) { st.bearTurn = 'done'; R.bear.rotation.y = Math.PI * 0.95; R.bear.position.set(6.4, 0, 11.6); }
      if (!st.gardenSeen && g.outdoors && g.room !== 'porch') { st.gardenSeen = true; g.say('The back garden. Smaller than you remember. The old oak is still there, and the swing.', 5); }
    }
    if (this.dread >= 0.45 && g.level === 0 && !g.outdoors) { this.overT = (this.overT ?? 25) - dt; if (this.overT <= 0) { this.overT = 30 + Math.random() * 40; const a = V(g.pos.x - 3, 2.9, g.pos.z), b = V(g.pos.x + 3, 2.9, g.pos.z + 1); this.s.childSteps(a, b, 9); } }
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
