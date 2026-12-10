import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Volumetrics } from './volumetrics.js';
import { House } from './house.js';
import { Sound } from './audio.js';
import { setAnisotropy, flashlightCookie } from './textures.js';
import { Story } from './story.js';

const $ = id => document.getElementById(id);
const EYE = 1.62;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, vignette: { value: 0.85 }, memory: { value: 0 }, fade: { value: 0 }, flash: { value: 0 }, distort: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, memory, fade, flash, distort; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      uv += distort * 0.006 * vec2(sin(uv.y*38.0 + time*9.0), cos(uv.x*31.0 + time*7.0));
      uv += memory * 0.0012 * vec2(sin(uv.y*12.0 + time*1.3), 0.0);
      vec2 d = uv - 0.5;
      float ca = 0.0012 + distort * 0.008 + memory * 0.0025;
      vec3 c = vec3(texture2D(tDiffuse, uv + d*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d*ca).b);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // present day: cold, a touch desaturated, crushed shadows
      vec3 now = mix(vec3(l), c, 0.78) * vec3(0.93, 1.0, 1.07);
      // memory: warm, lifted blacks, soft highlight bloom feel
      vec3 mem = mix(c, vec3(l) * vec3(1.28, 1.02, 0.7), 0.6) + vec3(0.045, 0.028, 0.008);
      c = mix(now, mem, memory);
      float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 0.85)));
      c *= mix(1.0, v, vignette + memory * 0.15);
      c *= 1.0 - memory * 0.06 * hash(vec2(floor(time*24.0), 1.0));
      float n = hash(uv * res + fract(time * 13.7) * 100.0) - 0.5;
      c += n * (grain + memory * 0.04) * (1.2 - l);
      c = mix(c, vec3(1.0, 0.95, 0.86), flash);
      c *= 1.0 - fade;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

class Game {
  constructor() {
    this.time = 0; this.paused = true; this.started = false;
    this.keys = {}; this.yaw = Math.PI / 2; this.pitch = 0;
    this.pos = new THREE.Vector3(13.2, 0, 6.0); this.vel = new THREE.Vector2();
    this.bob = 0; this.bobAmt = 0; this.lastStepSign = 1;
    this.lockMove = false; this.lockLook = false; this.camOverride = null;
    this.waits = []; this.tweens = []; this.updaters = [];
    this.flashOn = true; this.state = {};
    this.sound = new Sound();
    this.setupRenderer();
    this.setupInput();
  }

  setupRenderer() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
    r.outputColorSpace = THREE.SRGBColorSpace;
    $('game').appendChild(r.domElement);
    setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));

    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x030406);
    s.fog = new THREE.FogExp2(0x05070a, 0.045);
    const c = this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 90);
    c.rotation.order = 'YXZ'; s.add(c);

    this.hemi = new THREE.HemisphereLight(0x4a5878, 0x120e0a, 0.2); s.add(this.hemi);
    const moon = this.moon = new THREE.DirectionalLight(0xa8bce0, 1.6);
    moon.position.set(-9, 13, -11); moon.target.position.set(6, 0, 6); s.add(moon.target);
    moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096);
    Object.assign(moon.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
    moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03; moon.shadow.autoUpdate = false; moon.shadow.needsUpdate = true;
    moon.shadow.radius = 3; s.add(moon); this.moonBase = 1.6;

    // flashlight: a spot with a reflector cookie, lagging a little behind the view
    const fl = this.flash = new THREE.SpotLight(0xfff0d8, 22, 22, 0.52, 0.6, 2);
    fl.map = flashlightCookie();
    fl.castShadow = true; fl.shadow.mapSize.set(2048, 2048); fl.shadow.camera.near = 0.1; fl.shadow.camera.far = 22; fl.shadow.bias = -0.0002; fl.shadow.normalBias = 0.02; fl.shadow.radius = 2;
    s.add(fl); s.add(fl.target);
    this.flashDir = new THREE.Vector3(0, 0, -1);
    this.bounce = new THREE.PointLight(0xffe8cc, 0.5, 5, 2); s.add(this.bounce);
    this.flashPower = 1; this.flicker = 0;

    // memory light (warm room light that exists only in the past)
    // faint environment so glossy surfaces (varnish, porcelain, glass) catch real reflections
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.012;
    this.memLight = new THREE.PointLight(0xffc68a, 0, 12, 1.6); this.memLight.position.set(0, 2.3, 0); s.add(this.memLight);

    // post
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType });
    const comp = this.composer = new EffectComposer(r, rt);
    comp.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    comp.addPass(new RenderPass(s, c));
    // ambient occlusion: contact shadows in corners, under furniture, in folds
    const ao = this.ao = new GTAOPass(s, c, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    ao.blendIntensity = 1.0;
    const aoRender = ao.render.bind(ao);
    ao.render = (...a) => { const hide = [this.dust, ...(this.vol ? this.vol.all : [])]; hide.forEach(o => (o._v = o.visible, o.visible = false)); aoRender(...a); hide.forEach(o => (o.visible = o._v)); };
    comp.addPass(ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.6, 0.82); comp.addPass(this.bloom);
    comp.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader); comp.addPass(this.grade);
    this.G = this.grade.uniforms;
    this.G.res.value.set(innerWidth, innerHeight);

    // dust motes that only show inside the flashlight beam
    const N = 900, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 8 - 4; pos[i * 3 + 1] = Math.random() * 2.6; pos[i * 3 + 2] = Math.random() * 8 - 4; seed[i] = Math.random(); }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.dustU = { time: { value: 0 }, center: { value: new THREE.Vector3() }, lpos: { value: new THREE.Vector3() }, ldir: { value: new THREE.Vector3() }, on: { value: 1 } };
    const dm = new THREE.ShaderMaterial({
      uniforms: this.dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time; uniform vec3 center, lpos, ldir; uniform float on; varying float vA;
        void main(){ vec3 p = position; p.x += sin(time*0.11 + seed*40.0)*0.4; p.y += sin(time*0.07 + seed*17.0)*0.25; p.z += cos(time*0.09 + seed*23.0)*0.4;
          p.xz = mod(p.xz - center.xz + 4.0, 8.0) - 4.0 + center.xz; p.y = mod(p.y, 2.6);
          vec3 tl = p - lpos; float dist = length(tl); float cosA = dot(tl/dist, ldir);
          vA = on * smoothstep(0.86, 0.95, cosA) * smoothstep(9.0, 0.5, dist) * (0.4 + 0.6*fract(seed*91.0));
          vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (0.8 + seed*1.4) * (2.2 / -mv.z); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0,0.95,0.85), vA * (1.0 - d*2.0) * 0.35); }`,
    });
    this.dust = new THREE.Points(dg, dm); this.dust.frustumCulled = false; s.add(this.dust);

    this.ray = new THREE.Raycaster(); this.ray.far = 2.1;
    addEventListener('resize', () => {
      c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix();
      r.setSize(innerWidth, innerHeight); comp.setSize(innerWidth, innerHeight); ao.setSize(innerWidth, innerHeight); this.G.res.value.set(innerWidth, innerHeight);
    });
  }

  setupInput() {
    const el = this.renderer.domElement;
    addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (!this.started) return;
      if (e.code === 'KeyE' && !e.repeat) this.use();
      if (e.code === 'KeyF' && !e.repeat && !this.lockMove) { this.flashOn = !this.flashOn; this.sound.click(); }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !document.pointerLockElement && !this.paused) this.pause();
      if (e.code === 'Space' && this.noteOpen) this.closeNote();
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    el.addEventListener('mousedown', e => { if (this.started && !this.paused && e.button === 0) { if (document.pointerLockElement) this.use(); else this.lock(); } this.drag = true; });
    addEventListener('mouseup', () => { this.drag = false; });
    addEventListener('mousemove', e => {
      if (!this.started || this.paused || this.lockLook) return;
      if (document.pointerLockElement || this.drag) { this.yaw -= e.movementX * 0.0022; this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * 0.0022)); }
    });
    // touch: swipe anywhere to look around, tap to interact
    let tId = null, tx = 0, ty = 0, tMoved = 0, tStart = 0;
    el.addEventListener('touchstart', e => {
      e.preventDefault();
      if (tId !== null) return;
      const t = e.changedTouches[0]; tId = t.identifier; tx = t.clientX; ty = t.clientY; tMoved = 0; tStart = performance.now();
    }, { passive: false });
    el.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== tId) continue;
        const dx = t.clientX - tx, dy = t.clientY - ty; tx = t.clientX; ty = t.clientY; tMoved += Math.abs(dx) + Math.abs(dy);
        if (!this.started || this.paused || this.lockLook) continue;
        this.yaw -= dx * 0.005; this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * 0.005));
      }
    }, { passive: false });
    const tEnd = e => {
      for (const t of e.changedTouches) {
        if (t.identifier !== tId) continue;
        tId = null;
        if (e.type === 'touchend' && tMoved < 12 && performance.now() - tStart < 350 && this.started && !this.paused) this.use();
      }
    };
    el.addEventListener('touchend', tEnd); el.addEventListener('touchcancel', tEnd);
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.started && !this.paused && !this.ending) this.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.started && !this.paused) this.pause(); });
    $('pause').addEventListener('click', () => this.resume());
    $('noteClose').addEventListener('click', () => this.closeNote());
  }
  lock() { try { const p = this.renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  pause() { this.paused = true; $('pause').classList.remove('hidden'); if (this.sound.ctx) this.sound.ctx.suspend(); }
  resume() { this.paused = false; $('pause').classList.add('hidden'); if (this.sound.ctx) this.sound.ctx.resume(); this.lock(); }

  // ---------------- scripting helpers ----------------
  wait(s) { return new Promise(r => this.waits.push({ t: this.time + s, r })); }
  tween(obj, key, to, dur, ease = t => t * t * (3 - 2 * t)) {
    return new Promise(r => { this.tweens = this.tweens.filter(tw => !(tw.obj === obj && tw.key === key)); this.tweens.push({ obj, key, from: obj[key], to, dur, t: 0, ease, r }); });
  }
  say(text, dur) {
    if (!text) return; const el = $('sub'); el.innerHTML = text; el.classList.add('show');
    clearTimeout(this._subT); this._subT = setTimeout(() => el.classList.remove('show'), (dur || Math.max(3, text.length * 0.065)) * 1000);
  }
  // spoken line in a memory: muffled voice + subtitle
  async line(who, text, opts = {}) {
    const t = text.replace(/\{name\}/g, this.name);
    const v = this.sound.voice(t, opts) || t.length * 0.06;
    const el = $('sub'); el.innerHTML = `<span class="who">${who}</span>${t}`; el.classList.add('show');
    clearTimeout(this._subT);
    await this.wait(Math.max(1.6, v + 0.6) + (opts.hold || 0));
    el.classList.remove('show');
    await this.wait(opts.gap ?? 0.35);
  }
  objective(text) { const el = $('obj'); el.classList.remove('show'); setTimeout(() => { el.textContent = text; if (text) el.classList.add('show'); }, 600); }
  showNote(html) { this.noteOpen = true; $('noteText').innerHTML = html; $('note').classList.remove('hidden'); }
  closeNote() { this.noteOpen = false; $('note').classList.add('hidden'); if (this._noteCb) { const cb = this._noteCb; this._noteCb = null; cb(); } }

  async lightning(strength = 1) {
    const base = this.moonBase; const seq = [[6, 0.06], [0.5, 0.08], [12, 0.05], [3, 0.12], [8, 0.06], [base, 0]];
    this.sound.thunder(0.6 + Math.random() * 1.6, 0.6 + strength * 0.5);
    for (const [v, d] of seq) { this.moon.intensity = v === base ? base : v * strength; this.hemi.intensity = v === base ? 0.2 : 0.2 + v * 0.05 * strength; this.house.refs.sky.material.color.setScalar(v === base ? 0.6 : 0.6 + v * 0.15); await this.wait(d || 0.001); }
  }

  frontDoorLocked() { this.story.frontDoor(); }

  // ---------------- start ----------------
  async boot(name) {
    this.name = name;
    $('loading').classList.remove('hidden');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.house = new House(this.scene, name);
    this.vol = new Volumetrics(this.scene, this.house, this.moon);
    this.renderer.compile(this.scene, this.camera);
    this.story = new Story(this);
    $('loading').classList.add('hidden');
    this.started = true; this.paused = false;
    this.lock();
    this.last = performance.now();
    requestAnimationFrame(t => this.loop(t));
    this.story.begin();
  }

  // ---------------- per-frame ----------------
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.05, (now - this.last) / 1000) * (this.timeScale || 1); this.last = now;
    if (!this.paused) this.update(dt);
    this.composer.render();
  }

  collide(x, z, r) {
    for (const c of this.house.colliders) {
      if (!c.on) continue;
      const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1));
      const dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; x += dx / d * push; z += dz / d * push; }
        else { // centre inside box: push out along the smallest axis
          const l = x - c.x0, rr = c.x1 - x, t = z - c.z0, b = c.z1 - z, m = Math.min(l, rr, t, b);
          if (m === l) x = c.x0 - r; else if (m === rr) x = c.x1 + r; else if (m === t) z = c.z0 - r; else z = c.z1 + r;
        }
      }
    }
    return [x, z];
  }

  update(dt) {
    this.time += dt;
    const K = this.keys;
    // scripted waits & tweens
    for (const w of this.waits.slice()) if (this.time >= w.t) { this.waits.splice(this.waits.indexOf(w), 1); w.r(); }
    for (const tw of this.tweens.slice()) { tw.t += dt; const k = Math.min(1, tw.t / tw.dur); tw.obj[tw.key] = tw.from + (tw.to - tw.from) * tw.ease(k); if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.r(); } }
    for (const u of this.updaters) u(dt, this.time);

    // keyboard look fallback
    if (!this.lockLook) { if (K.ArrowLeft) this.yaw += dt * 1.8; if (K.ArrowRight) this.yaw -= dt * 1.8; if (K.ArrowUp) this.pitch = Math.min(1.35, this.pitch + dt * 1.2); if (K.ArrowDown) this.pitch = Math.max(-1.35, this.pitch - dt * 1.2); }

    // movement
    let mx = 0, mz = 0;
    if (!this.lockMove && !this.noteOpen) {
      const f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), s = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = -sy * f + cy * s; mz = -cy * f - sy * s;
      const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
    }
    const speed = (K.ShiftLeft || K.ShiftRight) ? 2.5 : 1.45;
    const acc = 1 - Math.exp(-dt * 9);
    this.vel.x += (mx * speed - this.vel.x) * acc; this.vel.y += (mz * speed - this.vel.y) * acc;
    let [nx, nz] = this.collide(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.y * dt, 0.24);
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    this.pos.x = nx; this.pos.z = nz;
    const sp = moved / Math.max(dt, 1e-4);
    this.bobAmt += ((sp > 0.2 ? Math.min(1, sp / 2) : 0) - this.bobAmt) * (1 - Math.exp(-dt * 6));
    this.bob += sp * dt * 5.6;
    const sgn = Math.sign(Math.sin(this.bob));
    if (sgn !== this.lastStepSign && this.bobAmt > 0.25) { this.lastStepSign = sgn; this.sound.footstep(this.house.surfaceAt(this.pos.x, this.pos.z), { x: this.pos.x, y: 0.1, z: this.pos.z }, 0.6 + this.bobAmt * 0.5); }

    // camera
    const cam = this.camera;
    if (this.camOverride) { cam.position.copy(this.camOverride.pos); }
    else {
      const breathe = Math.sin(this.time * 1.4) * 0.006;
      cam.position.set(this.pos.x, EYE + Math.abs(Math.sin(this.bob)) * 0.035 * this.bobAmt - 0.017 * this.bobAmt + breathe, this.pos.z);
    }
    cam.rotation.y = this.yaw + Math.sin(this.time * 0.6) * 0.003;
    cam.rotation.x = this.pitch + Math.sin(this.time * 0.8) * 0.002;
    cam.rotation.z = Math.sin(this.bob) * 0.007 * this.bobAmt;
    cam.updateMatrixWorld();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.sound.setListener(cam.position, fwd);

    // flashlight follows the view with a slight, hand-held lag
    this.flashDir.lerp(fwd, 1 - Math.exp(-dt * 14)).normalize();
    const handOff = new THREE.Vector3(0.16, -0.18, 0.05).applyQuaternion(cam.quaternion);
    this.flash.position.copy(cam.position).add(handOff);
    this.flash.target.position.copy(this.flash.position).addScaledVector(this.flashDir, 5);
    this.flicker -= dt;
    if (this.flicker <= 0 && Math.random() < dt * (this.state.dread ? 0.5 : 0.04)) this.flicker = 0.05 + Math.random() * 0.25;
    const fk = this.flicker > 0 ? 0.1 + Math.random() * 0.4 : 1;
    const on = this.flashOn ? this.flashPower * fk : 0;
    this.flash.intensity = 34 * on;
    this.bounce.intensity = 0.55 * on;
    this.bounce.position.copy(cam.position).addScaledVector(fwd, 1.0);
    this.dustU.time.value = this.time; this.dustU.center.value.copy(cam.position); this.dustU.lpos.value.copy(this.flash.position); this.dustU.ldir.value.copy(this.flashDir); this.dustU.on.value = on;
    this.vol.update(this.time, this.flash.position, this.flashDir, on, this.moon.intensity / this.moonBase, this.G.memory.value);
    this.scene.environmentIntensity = 0.012 + this.G.memory.value * 0.12;

    // doors
    let doorsMoving = false;
    for (const d of this.house.doors) { const before = d.amt; d.update(dt); if (d.amt !== before) doorsMoving = true; }
    if (doorsMoving || this.time - (this._shadowT || 0) > 1) { this.moon.shadow.needsUpdate = true; this._shadowT = this.time; }
    // only render the bathroom mirror when we can be in it
    const room = this.house.roomAt(this.pos.x, this.pos.z);
    this.room = room;
    this.house.refs.mirror.visible = room === 'bath' || (room === 'hall' && this.pos.x < 3.2);
    this.house.rainMat.map.offset.y += dt * 0.25;

    // interaction prompt
    this.target = null;
    if (!this.lockMove && !this.noteOpen) {
      this.ray.setFromCamera({ x: 0, y: 0 }, cam);
      const hits = this.ray.intersectObjects(this.house.interactables, true);
      for (const h of hits) { const ia = h.object.userData.ia; if (ia && (!ia.enabled || ia.enabled(this))) { this.target = ia; break; } }
    }
    const pr = $('prompt');
    if (this.target) { pr.innerHTML = `<b>E</b> ${this.target.prompt(this)}`; pr.classList.add('show'); } else pr.classList.remove('show');

    this.story.update(dt);
    this.G.time.value = this.time;
  }

  use() {
    if (this.noteOpen) { this.closeNote(); return; }
    if (this.target && !this.lockMove) this.target.act(this);
  }
}

// ---------------- title screen ----------------
const game = new Game();
window.__game = game;
$('begin').addEventListener('click', start);
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
function start() {
  const n = ($('name').value || '').trim().replace(/[<>&"']/g, '').slice(0, 14) || 'Sam';
  const name = n.charAt(0).toUpperCase() + n.slice(1);
  game.sound.init();
  $('title').classList.add('hidden');
  game.boot(name);
}
