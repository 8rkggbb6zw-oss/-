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
import { Sound, prefetchSounds } from './audio.js';
import { loadPeople, preparePeople } from './people.js';
import { setAnisotropy, flashlightCookie } from './textures.js';
import { Story } from './story.js';
import { applyPhotos, prefetch, coarse } from './photo.js';
import { LEVEL_Y } from './areas.js';
import { Touch } from './touch.js';

const $ = id => document.getElementById(id);
const EYE = 1.62;

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, vignette: { value: 0.85 }, memory: { value: 0 }, fade: { value: 0 }, flash: { value: 0 }, distort: { value: 0 }, scare: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, memory, fade, flash, distort, scare; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      uv += distort * 0.006 * vec2(sin(uv.y*38.0 + time*9.0), cos(uv.x*31.0 + time*7.0));
      uv += memory * 0.0012 * vec2(sin(uv.y*12.0 + time*1.3), 0.0);
      // the catch: the picture tears in horizontal bands and jumps
      float tk = floor(time * 24.0), row = floor(vUv.y * 36.0);
      uv.x += scare * step(0.87, hash(vec2(row, tk))) * (hash(vec2(tk, row * 1.7)) - 0.5) * 0.09;
      uv.y += scare * step(0.9, hash(vec2(tk, 5.0))) * (hash(vec2(tk, 6.0)) - 0.5) * 0.05;
      vec2 d = uv - 0.5;
      float ca = 0.0012 + distort * 0.008 + memory * 0.0025 + scare * 0.009 * hash(vec2(tk, 2.0));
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
      // the catch: blood-red, hard contrast, the dark closing in, the odd frame burnt negative
      vec3 red = vec3(l * 2.1 + 0.03, l * 0.16, l * 0.12);
      c = mix(c, red, scare * (0.2 + 0.45 * step(0.7, hash(vec2(tk, 3.0)))));
      c = max((c - 0.1) * (1.0 + scare * 0.25) + 0.1, 0.0);
      c *= mix(1.0, smoothstep(0.85, 0.12, length(d * vec2(1.0, 0.85))), scare * 0.75);
      c = mix(c, vec3(0.9, 0.85, 0.8) - c, scare * step(0.94, hash(vec2(tk, 9.0))));
      c += n * scare * 0.12;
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
    this.lockMove = false; this.lockLook = false; this.camOverride = null; this.shake = 0; this.fovKick = 0; this.faceLight = null;
    this.waits = []; this.tweens = []; this.updaters = [];
    this.flashOn = true; this.state = {};
    this.level = 0; this.power = false; this.stamina = 1; this.hidden = null; this.caught = 0;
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
    moon.position.set(-9, 13, -17); moon.target.position.set(6, 0, 0); s.add(moon.target);
    moon.castShadow = true; moon.shadow.mapSize.set(4096, 4096);
    Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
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
    // two lights that follow the nearest working ceiling lights once the power is back
    this.pool = [0, 1].map(() => { const l = new THREE.PointLight(0xffcf9a, 0, 8, 2); l.castShadow = false; s.add(l); return l; });
    // rain that falls only when you are outdoors
    { const N = coarse ? 1200 : 2400, p = new Float32Array(N * 6);
      for (let i = 0; i < N; i++) { const x = Math.random() * 16 - 8, y = Math.random() * 10, z = Math.random() * 16 - 8; p.set([x, y, z, x + 0.02, y - 0.35, z + 0.01], i * 6); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      this.rainU = { time: { value: 0 }, center: { value: new THREE.Vector3() } };
      const m = new THREE.ShaderMaterial({ uniforms: this.rainU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `uniform float time; uniform vec3 center; varying float vA; void main(){ vec3 p = position; float top = floor(float(gl_VertexID)/2.0);
          float sp = 9.0 + fract(top*0.618)*3.0; p.y = mod(p.y - time*sp, 10.0) - 2.0; p.xz = mod(p.xz - center.xz + 8.0, 16.0) - 8.0 + center.xz;
          vA = 0.1 * smoothstep(9.0, 1.0, length(p.xz - center.xz)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
        fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.7,0.78,0.9, vA); }` });
      this.rain = new THREE.LineSegments(g, m); this.rain.frustumCulled = false; this.rain.visible = false; s.add(this.rain); }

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
    ao.render = (...a) => { const hide = [this.dust, this.rain, ...(this.vol ? this.vol.all : [])]; hide.forEach(o => (o._v = o.visible, o.visible = false)); aoRender(...a); hide.forEach(o => (o.visible = o._v)); };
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
    this.dustU = { time: { value: 0 }, base: { value: 0 }, center: { value: new THREE.Vector3() }, lpos: { value: new THREE.Vector3() }, ldir: { value: new THREE.Vector3() }, on: { value: 1 } };
    const dm = new THREE.ShaderMaterial({
      uniforms: this.dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time, base; uniform vec3 center, lpos, ldir; uniform float on; varying float vA;
        void main(){ vec3 p = position; p.x += sin(time*0.11 + seed*40.0)*0.4; p.y += sin(time*0.07 + seed*17.0)*0.25; p.z += cos(time*0.09 + seed*23.0)*0.4;
          p.xz = mod(p.xz - center.xz + 4.0, 8.0) - 4.0 + center.xz; p.y = mod(p.y, 2.6) + base;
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
    this.touch = new Touch(this);
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.started && !this.paused && !this.ending && !this.codeOpen) this.pause(); });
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
    this.sound.name = this.name;
    const v = this.sound.voice(t, { ...opts, tpl: text, who }) || t.length * 0.06;
    const el = $('sub'); el.innerHTML = `<span class="who">${who}</span>${t}`; el.classList.add('show');
    clearTimeout(this._subT);
    await this.wait(Math.max(1.6, v + 0.6) + (opts.hold || 0));
    el.classList.remove('show');
    await this.wait(opts.gap ?? 0.35);
  }
  objective(text) { const el = $('obj'); el.classList.remove('show'); setTimeout(() => { el.textContent = text; if (text) el.classList.add('show'); }, 600); }
  showNote(html) { this.sound.fx && this.sound.fx('page', null, { vol: 0.7, wet: 0.1 }); this.noteOpen = true; $('noteText').innerHTML = html; $('note').classList.remove('hidden'); }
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
    preparePeople();
    this.vol = new Volumetrics(this.scene, this.house, this.moon);
    const lp = document.querySelector('#loading p');
    let pf = 0, sf = 0; const show = () => { lp.textContent = `Unpacking the house\u2026 ${Math.round((pf * 0.7 + sf * 0.3) * 100)}%`; };
    const snd = this.sound.ctx ? Promise.race([this.sound.loadBank(f => { sf = f; show(); }), new Promise(r => setTimeout(r, 40000))]) : Promise.resolve();
    const ppl = Promise.race([loadPeople().catch(() => false), new Promise(r => setTimeout(r, 40000))]);
    const [res] = await Promise.all([applyPhotos(this.renderer, f => { pf = f; show(); }), snd, ppl]);
    this.photoResult = res;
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

  collide(x, z, r, lv = this.level) {
    for (const c of this.house.colliders) {
      if (!c.on || (c.lv || 0) !== lv) continue;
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
    if (!this.lockMove && !this.noteOpen && !this.hidden) {
      let f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), s = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
      if (this.touch.active) { f += this.touch.move.y; s += this.touch.move.x; }
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = -sy * f + cy * s; mz = -cy * f - sy * s;
      const l = Math.hypot(mx, mz); if (l > 0) { mx /= l; mz /= l; }
    }
    const wantRun = (K.ShiftLeft || K.ShiftRight || this.touch.run) && (mx || mz);
    if (wantRun && this.stamina > 0 && !this.exhausted) this.stamina = Math.max(0, this.stamina - dt / 6); else this.stamina = Math.min(1, this.stamina + dt / (this.exhausted ? 9 : 5));
    if (this.stamina <= 0) { if (!this.exhausted) this.sound.breath && this.sound.breath(); this.exhausted = true; } if (this.stamina > 0.35) this.exhausted = false;
    this.running = wantRun && !this.exhausted && this.stamina > 0;
    const speed = this.running ? 2.5 : 1.45;
    $('stam').style.opacity = this.stamina < 0.98 ? 1 : 0; $('stamFill').style.transform = `scaleX(${this.stamina})`; $('stam').classList.toggle('tired', !!this.exhausted);
    const acc = 1 - Math.exp(-dt * 9);
    this.vel.x += (mx * speed - this.vel.x) * acc; this.vel.y += (mz * speed - this.vel.y) * acc;
    let [nx, nz] = this.collide(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.y * dt, 0.24);
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    this.pos.x = nx; this.pos.z = nz;
    const sp = moved / Math.max(dt, 1e-4);
    this.bobAmt += ((sp > 0.2 ? Math.min(1, sp / 2) : 0) - this.bobAmt) * (1 - Math.exp(-dt * 6));
    this.bob += sp * dt * 5.6;
    const sgn = Math.sign(Math.sin(this.bob));
    if (sgn !== this.lastStepSign && this.bobAmt > 0.25) { this.lastStepSign = sgn; this.sound.footstep(this.house.surfaceAt(this.pos.x, this.pos.z, this.level), { x: this.pos.x, y: this.floorY + 0.1, z: this.pos.z }, 0.6 + this.bobAmt * 0.5); }

    // camera
    const cam = this.camera;
    if (this.camOverride) { cam.position.copy(this.camOverride.pos); }
    else {
      const breathe = Math.sin(this.time * 1.4) * 0.006;
      cam.position.set(this.pos.x, this.floorY + EYE + Math.abs(Math.sin(this.bob)) * 0.035 * this.bobAmt - 0.017 * this.bobAmt + breathe, this.pos.z);
    }
    cam.rotation.y = this.yaw + Math.sin(this.time * 0.6) * 0.003;
    cam.rotation.x = this.pitch + Math.sin(this.time * 0.8) * 0.002;
    cam.rotation.z = Math.sin(this.bob) * 0.007 * this.bobAmt;
    if (this.shake > 0) { const k = this.shake; cam.rotation.x += (Math.random() - 0.5) * 0.05 * k; cam.rotation.y += (Math.random() - 0.5) * 0.05 * k; cam.rotation.z += (Math.random() - 0.5) * 0.09 * k; cam.position.x += (Math.random() - 0.5) * 0.025 * k; cam.position.y += (Math.random() - 0.5) * 0.025 * k; }
    { const fov = 68 - this.fovKick; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } }
    cam.updateMatrixWorld();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.sound.setListener(cam.position, fwd);
    if (!this.sound.muffle && this.house) this.sound.muffle = p => {
      const lv = p.y < -0.4 ? -1 : p.y > 2.75 ? 1 : 0;
      if (lv !== this.level) return 650;
      const r = this.house.roomAt(p.x, p.z, lv);
      return r === this.room ? 0 : (!r || !this.room) ? 1100 : 1700;
    };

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
    if (this.faceLight) { this.bounce.position.copy(this.faceLight.pos); this.bounce.intensity = this.faceLight.i; }
    this.dustU.time.value = this.time; this.dustU.base.value = this.floorY; this.dustU.center.value.copy(cam.position); this.dustU.lpos.value.copy(this.flash.position); this.dustU.ldir.value.copy(this.flashDir); this.dustU.on.value = on;
    this.vol.update(this.time, this.flash.position, this.flashDir, on, this.moon.intensity / this.moonBase, this.G.memory.value);
    this.scene.environmentIntensity = 0.012 + this.G.memory.value * 0.12;

    // doors
    let doorsMoving = false;
    for (const d of this.house.doors) { const before = d.amt; d.update(dt); if (d.amt !== before) doorsMoving = true; }
    if (doorsMoving || this.time - (this._shadowT || 0) > 1) { this.moon.shadow.needsUpdate = true; this._shadowT = this.time; }
    // only render the bathroom mirror when we can be in it
    const room = this.house.roomAt(this.pos.x, this.pos.z, this.level);
    this.room = room; this.outdoors = this.level === 0 && (!room || room === 'porch');
    this.house.refs.mirror.visible = this.level === 0 && (room === 'bath' || (room === 'hall' && this.pos.x < 3.2));
    this.rain.visible = this.outdoors && !this.camOverride; this.rainU.time.value = this.time; this.rainU.center.value.copy(cam.position);
    if (this.house.grassTime) this.house.grassTime.value = this.time;
    this.sound.setRoom && this.sound.setRoom(this.outdoors ? 'outside' : this.level === -1 ? 'basement' : this.level === 1 ? 'attic' : room || 'hall');
    if (this.outdoors !== this._wasOut) { this._wasOut = this.outdoors; this.sound.setOutdoors && this.sound.setOutdoors(this.outdoors); this.sound.setRain(this.outdoors ? 0.22 : (this.G.memory.value ? 0.012 : 0.06)); }
    this.updatePool();
    this.house.rainMat.map.offset.y += dt * 0.25;

    // interaction prompt
    this.target = null;
    if (!this.lockMove && !this.noteOpen) {
      this.ray.setFromCamera({ x: 0, y: 0 }, cam);
      const hits = this.ray.intersectObjects(this.house.interactables, true);
      for (const h of hits) { const ia = h.object.userData.ia; if (ia && (!ia.enabled || ia.enabled(this))) { this.target = ia; break; } }
    }
    const pr = $('prompt');
    if (this.hidden) { pr.innerHTML = `<b>${this.touch.active ? 'USE' : 'E'}</b> Come out`; pr.classList.add('show'); }
    else if (this.target) { pr.innerHTML = `<b>${this.touch.active ? 'USE' : 'E'}</b> ${this.target.prompt(this)}`; pr.classList.add('show'); } else pr.classList.remove('show');
    this.touch.update();

    this.story.update(dt);
    this.G.time.value = this.time;
  }

  use() {
    if (this.choiceCb) { this.choiceCb(); return; }
    if (this.noteOpen) { this.closeNote(); return; }
    if (this.codeOpen) return;
    if (this.hidden) { if (!this.lockMove) this.story.unhide(); return; }
    if (this.target && !this.lockMove) this.target.act(this);
  }
}

Game.prototype.updatePool = function () {
  const on = this.power && !this.G.memory.value;
  const fx = this.house.fixtures, cp = this.camera.position;
  const cand = on ? fx.filter(f => f.lv === this.level).sort((a, b) => a.pos.distanceToSquared(cp) - b.pos.distanceToSquared(cp)) : [];
  this.pool.forEach((l, i) => {
    const f = cand[i];
    if (!f) { l.intensity = 0; return; }
    l.position.copy(f.pos); l.color.set(f.color); l.distance = f.range;
    const fl = this.powerFlicker > 0 ? (Math.random() < 0.5 ? 0.1 : 1) : 1;
    l.intensity = f.power * (this.powerLevel ?? 1) * fl;
  });
  if (this.powerFlicker > 0) this.powerFlicker -= 0.016;
};
Object.defineProperty(Game.prototype, 'floorY', { get() { return LEVEL_Y[this.level]; } });
// walk to another floor (basement stairs, attic ladder): a short fade with footsteps
Game.prototype.goLevel = async function (lv, x, z, yaw, { steps = 8, surface = 'wood', climb = false } = {}) {
  this.lockMove = true; this.busy = true;
  await this.tween(this.G.fade, 'value', 1, 0.6);
  for (let i = 0; i < steps; i++) { this.sound.footstep(surface, null, 0.7); if (climb && i % 2) this.sound.creak(null, 0.25, 0.3); await this.wait(climb ? 0.42 : 0.34); }
  this.level = lv; this.pos.set(x, 0, z); this.vel.set(0, 0); this.yaw = yaw; this.pitch = 0;
  this.moon.shadow.needsUpdate = true;
  await this.tween(this.G.fade, 'value', 0, 0.7);
  this.lockMove = false; this.busy = false;
};

// ---------------- title screen ----------------
const game = new Game();
window.__game = game;
// start downloading the photographed surfaces while the title screen is up
prefetchSounds(); loadPeople();
prefetch([['wood_floor_worn'], ['old_linoleum_flooring_01'], ['long_white_tiles'], ['worn_tile_floor'], ['decrepit_wallpaper'], ['painted_plaster_wall'], ['ceiling_interior'], ['wood_table_worn'], ['wood_cabinet_worn_long'], ['red_brick_03'], ['rough_linen', false], ['dirty_carpet', false], ['waffle_pique_cotton', false], ['white_plaster_02', false], ['curly_teddy_natural', false],
  ['weathered_plank_siding'], ['grey_roof_tiles'], ['roof_planks'], ['old_planks_02'], ['raw_plank_wall'], ['concrete_floor_worn_001'], ['concrete_block_wall'], ['leafy_grass'], ['worn_brick_path'], ['brown_mud_leaves_01'], ['bark_willow'], ['weathered_planks'], ['rough_pine_door'], ['rusty_metal_02']]);
$('begin').addEventListener('click', start);
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
function start() {
  const n = ($('name').value || '').trim().replace(/[<>&"']/g, '').slice(0, 14) || 'Sam';
  const name = n.charAt(0).toUpperCase() + n.slice(1);
  game.sound.init();
  $('title').classList.add('hidden');
  game.boot(name);
}
