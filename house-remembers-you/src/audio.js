// Fully synthesized sound: rain, wind, thunder, creaking floors, doors,
// a music box, the phone, whispers and muffled "memory" voices.
export class Sound {
  constructor() { this.ctx = null; }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // shared reverb (a generated impulse of a small, bare, wooden house)
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(2.4, 2.6);
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 0.55; this.verbIn.connect(this.verb); this.verb.connect(this.master);
    // white & brown noise buffers
    const len = ctx.sampleRate * 3;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    this.ambience();
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  impulse(sec, decay) {
    const ctx = this.ctx, n = ctx.sampleRate * sec, buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 400 ? i / 400 : 1); }
    return buf;
  }

  // listener follows the camera
  setListener(pos, fwd) {
    if (!this.ctx) return; const l = this.ctx.listener, t = this.now;
    if (l.positionX) { l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02); l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }
  // output node, optionally placed in 3D space
  out(pos, wet = 0.3) {
    const g = this.ctx.createGain();
    let head = g;
    if (pos) {
      const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.rolloffFactor = 1.3;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); head = p;
    }
    head.connect(this.master);
    if (wet) { const s = this.ctx.createGain(); s.gain.value = wet; head.connect(s); s.connect(this.verbIn); }
    return g;
  }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  noiseSrc(brown) { const s = this.ctx.createBufferSource(); s.buffer = brown ? this.brown : this.white; s.loop = true; return s; }
  filt(type, f, q = 1) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

  // ---------------- continuous ambience ----------------
  ambience() {
    const ctx = this.ctx;
    // rain on the roof and windows
    this.rainG = ctx.createGain(); this.rainG.gain.value = 0; this.rainG.connect(this.master);
    const r1 = this.noiseSrc(); const hp = this.filt('highpass', 900); const lp = this.filt('lowpass', 7000); r1.connect(hp); hp.connect(lp); lp.connect(this.rainG); r1.start();
    const r2 = this.noiseSrc(true); const lp2 = this.filt('lowpass', 400); const g2 = ctx.createGain(); g2.gain.value = 0.5; r2.connect(lp2); lp2.connect(g2); g2.connect(this.rainG); r2.start();
    this.rainG.gain.setTargetAtTime(0.06, this.now, 3);
    // wind moaning around the house
    const wn = this.noiseSrc(true); const bp = this.filt('bandpass', 300, 4); const wg = ctx.createGain(); wg.gain.value = 0.18;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06; const lg = ctx.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11; const lg2 = ctx.createGain(); lg2.gain.value = 0.12; lfo2.connect(lg2); lg2.connect(wg.gain); lfo2.start();
    wn.connect(bp); bp.connect(wg); wg.connect(this.master); wn.start();
    // low room tone / dread drone (raised in tense moments)
    this.drone = ctx.createGain(); this.drone.gain.value = 0; this.drone.connect(this.master);
    const dlp = this.filt('lowpass', 140);
    [36.7, 37.1, 55.0].forEach(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.25; o.connect(g); g.connect(dlp); o.start(); });
    dlp.connect(this.drone);
    this.setDread(0.15);
    // drips by the windows
    const drip = () => { if (Math.random() < 0.7) this.drip(); setTimeout(drip, 300 + Math.random() * 2200); }; drip();
  }
  setDread(v) { if (this.drone) this.drone.gain.setTargetAtTime(0.02 + v * 0.18, this.now, 1.5); }
  setRain(v) { if (this.rainG) this.rainG.gain.setTargetAtTime(v, this.now, 1); }

  drip() { const t = this.now; const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(1800 + Math.random() * 1500, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.05); const g = this.out(null, 0.5); this.env(g, t, 0.002, 0.012, 0.06); o.connect(g); o.start(t); o.stop(t + 0.1); }

  // ---------------- one-shots ----------------
  footstep(surface, pos, vol = 1) {
    if (!this.ctx) return; const t = this.now;
    const s = this.noiseSrc(); const f = surface === 'tile' ? this.filt('bandpass', 2200, 1.2) : surface === 'concrete' ? this.filt('bandpass', 1500, 0.9) : surface === 'grass' ? this.filt('bandpass', 3200, 0.6) : surface === 'rug' ? this.filt('lowpass', 500) : this.filt('lowpass', 900);
    const g = this.out(pos, 0.25); this.env(g, t, 0.004, (surface === 'rug' ? 0.12 : 0.22) * vol, surface === 'tile' ? 0.05 : 0.09);
    s.connect(f); f.connect(g); s.start(t, Math.random() * 2); s.stop(t + 0.2);
    const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(surface === 'tile' ? 160 : 90, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.08);
    const g2 = this.out(pos, 0.2); this.env(g2, t, 0.003, 0.25 * vol, 0.08); o.connect(g2); o.start(t); o.stop(t + 0.12);
    if (surface === 'wood' && Math.random() < 0.18) this.creak(pos, 0.5 * vol, 0.35 + Math.random() * 0.4);
    if (surface === 'grass') { const s2 = this.noiseSrc(); const f2 = this.filt('highpass', 4000); const g3 = this.out(pos, 0.1); this.env(g3, t + 0.02, 0.02, 0.08 * vol, 0.18); s2.connect(f2); f2.connect(g3); s2.start(t, Math.random()); s2.stop(t + 0.3); }
  }
  // your own breathing: held and shaky while hiding, ragged when out of breath
  breath(on) {
    if (!this.ctx) return;
    if (on === undefined) { for (let i = 0; i < 4; i++) setTimeout(() => this.breathOnce(0.09, 0.5), i * 650); return; }
    clearInterval(this._br); if (on) { this._br = setInterval(() => this.breathOnce(0.045, 1.1), 2100); this.breathOnce(0.05, 1.1); }
  }
  breathOnce(vol, len) { const t = this.now; const s = this.noiseSrc(); const f = this.filt('bandpass', 900 + Math.random() * 300, 1.2); const g = this.out(null, 0.05); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f); f.connect(g); s.start(t, Math.random() * 2); s.stop(t + len + 0.05); }
  // mains hum while the power is on
  hum(on) {
    if (!this.ctx) return;
    if (!this._hum) { this._hum = this.ctx.createGain(); this._hum.gain.value = 0; this._hum.connect(this.master); [60, 120, 180].forEach((f, i) => { const o = this.ctx.createOscillator(); o.frequency.value = f; const g = this.ctx.createGain(); g.gain.value = [0.5, 0.3, 0.12][i]; o.connect(g); g.connect(this._hum); o.start(); }); }
    this._hum.gain.setTargetAtTime(on ? 0.012 : 0, this.now, 0.3);
  }
  creak(pos, vol = 1, dur = 0.8) {
    if (!this.ctx) return; const t = this.now; const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 70 + Math.random() * 60; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.8), t + dur);
    const bp = this.filt('bandpass', 700 + Math.random() * 600, 9); const trem = this.ctx.createGain(); trem.gain.value = 0.5;
    const l = this.ctx.createOscillator(); l.frequency.value = 18 + Math.random() * 20; const lg = this.ctx.createGain(); lg.gain.value = 0.5; l.connect(lg); lg.connect(trem.gain);
    const g = this.out(pos, 0.4); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.08); g.gain.setValueAtTime(0.5 * vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp); bp.connect(trem); trem.connect(g); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  }
  door(pos, open = true) { this.creak(pos, 0.9, open ? 1.1 : 0.6); if (!open) setTimeout(() => this.thud(pos, 0.5), 550); }
  thud(pos, vol = 1) {
    if (!this.ctx) return; const t = this.now; const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const g = this.out(pos, 0.6); this.env(g, t, 0.004, 0.8 * vol, 0.3); o.connect(g); o.start(t); o.stop(t + 0.4);
    const s = this.noiseSrc(); const f = this.filt('lowpass', 600); const g2 = this.out(pos, 0.5); this.env(g2, t, 0.002, 0.4 * vol, 0.15); s.connect(f); f.connect(g2); s.start(t); s.stop(t + 0.3);
  }
  click(pos) { if (!this.ctx) return; const t = this.now; const s = this.noiseSrc(); const f = this.filt('highpass', 2500); const g = this.out(pos, 0.1); this.env(g, t, 0.001, 0.2, 0.025); s.connect(f); f.connect(g); s.start(t); s.stop(t + 0.05); }
  thunder(delay = 1.5, vol = 1) {
    if (!this.ctx) return; const t = this.now + delay;
    const s = this.noiseSrc(true); const f = this.filt('lowpass', 220); const g = this.out(null, 0.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.4 * vol, t + 0.25); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
    s.connect(f); f.connect(g); s.start(t); s.stop(t + 6.5);
    const c = this.noiseSrc(); const cf = this.filt('bandpass', 1200, 0.6); const cg = this.out(null, 0.8); this.env(cg, t, 0.01, 0.3 * vol, 0.6); c.connect(cf); cf.connect(cg); c.start(t); c.stop(t + 1);
  }
  heartbeat(vol = 0.6) { if (!this.ctx) return; const t = this.now; [0, 0.22].forEach((d, i) => { const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(62, t + d); o.frequency.exponentialRampToValueAtTime(38, t + d + 0.15); const g = this.out(null, 0); this.env(g, t + d, 0.01, vol * (i ? 0.7 : 1), 0.2); o.connect(g); o.start(t + d); o.stop(t + d + 0.3); }); }

  // Phone ring: two-tone 440+480 Hz modulated, positional. Returns stop()
  phone(pos) {
    if (!this.ctx) return () => {}; let alive = true;
    const ring = () => {
      if (!alive) return; const t = this.now; const g = this.out(pos, 0.3);
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 2; k++) { const o = this.ctx.createOscillator(); o.frequency.value = k ? 480 : 440; o.connect(g); o.start(t); o.stop(t + 2); }
      for (let i = 0; i < 40; i++) g.gain.setValueAtTime(i % 2 ? 0 : 0.12, t + i * 0.05);
      g.gain.setValueAtTime(0, t + 2);
      setTimeout(ring, 4000);
    };
    ring();
    return () => { alive = false; };
  }

  // Music box: plucked comb tines, slightly out of tune when the memory sours
  musicBox(notes, { tempo = 0.42, detune = 0, pos = null, vol = 0.22 } = {}) {
    if (!this.ctx) return 0; const t0 = this.now + 0.05;
    notes.forEach((n, i) => {
      if (n == null) return; const t = t0 + i * tempo * (1 + (Math.random() - 0.5) * detune * 0.4);
      const f = 440 * Math.pow(2, (n - 69) / 12) * (1 + (Math.random() - 0.5) * detune * 0.06);
      const g = this.out(pos, 0.55);
      [1, 2.01, 3.98, 5.4].forEach((h, k) => { const o = this.ctx.createOscillator(); o.type = k ? 'sine' : 'triangle'; o.frequency.value = f * h; const og = this.ctx.createGain(); og.gain.value = [1, 0.35, 0.12, 0.05][k]; o.connect(og); og.connect(g); o.start(t); o.stop(t + 2.2); });
      this.env(g, t, 0.003, vol, 1.8);
    });
    return notes.length * tempo;
  }

  // Muffled, wordless voice (formant-filtered buzz) to sit under subtitles
  voice(text, { f0 = 200, pos = null, vol = 0.12, rate = 0.075, whisper = false } = {}) {
    if (!this.ctx) return; const syl = Math.max(2, Math.round(text.replace(/[^a-z]/gi, '').length / 2.6));
    const t0 = this.now + 0.05; const dur = syl * rate * 2.2;
    const g = this.out(pos, 0.5); g.gain.value = 0;
    const src = whisper ? this.noiseSrc() : this.ctx.createOscillator();
    if (!whisper) { src.type = 'sawtooth'; src.frequency.setValueAtTime(f0, t0); }
    const lp = this.filt('lowpass', whisper ? 5000 : 1800);
    const fA = this.filt('bandpass', 700, 6), fB = this.filt('bandpass', 1200, 8), fC = this.filt('bandpass', 2600, 10);
    const mix = this.ctx.createGain(); mix.gain.value = whisper ? 0.8 : 1.6;
    src.connect(lp); [fA, fB, fC].forEach(f => { lp.connect(f); f.connect(mix); }); mix.connect(g);
    let t = t0;
    for (let i = 0; i < syl; i++) {
      const d = rate * (1.4 + Math.random() * 1.6);
      fA.frequency.setTargetAtTime(400 + Math.random() * 500, t, 0.02); fB.frequency.setTargetAtTime(900 + Math.random() * 1300, t, 0.02);
      if (!whisper) src.frequency.setTargetAtTime(f0 * (0.9 + Math.random() * 0.25) * (i === syl - 1 ? 0.85 : 1), t, 0.03);
      g.gain.setTargetAtTime(vol, t, 0.015); g.gain.setTargetAtTime(vol * 0.15, t + d * 0.7, 0.02);
      t += d;
    }
    g.gain.setTargetAtTime(0, t, 0.05);
    src.start(t0); src.stop(t + 0.4);
    return t - t0;
  }

  whisper(pos, vol = 0.25) { return this.voice('shhhh come here come here', { whisper: true, pos, vol, rate: 0.09 }); }

  // Swell that pulls you into a memory
  memoryIn() {
    if (!this.ctx) return; const t = this.now;
    const s = this.noiseSrc(); const f = this.filt('bandpass', 400, 0.7); const g = this.out(null, 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 1.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(5000, t + 1.8);
    s.connect(f); f.connect(g); s.start(t); s.stop(t + 2.5);
    [261.6, 329.6, 392, 523.2].forEach(fr => { const o = this.ctx.createOscillator(); o.frequency.value = fr; const og = this.out(null, 0.9); og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.05, t + 1.6); og.gain.exponentialRampToValueAtTime(0.0001, t + 4); o.connect(og); o.start(t); o.stop(t + 4.1); });
  }
  memoryOut() {
    if (!this.ctx) return; const t = this.now; const s = this.noiseSrc(); const f = this.filt('lowpass', 3000); const g = this.out(null, 0.8);
    f.frequency.setValueAtTime(4000, t); f.frequency.exponentialRampToValueAtTime(120, t + 1.2); this.env(g, t, 0.02, 0.3, 1.2); s.connect(f); f.connect(g); s.start(t); s.stop(t + 1.5);
  }
  // Dissonant sting for scares
  sting(vol = 0.5) {
    if (!this.ctx) return; const t = this.now;
    [55, 58.3, 77.8, 110, 116.5, 155.6].forEach(fr => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = (Math.random() - .5) * 30; const f = this.filt('lowpass', 2400); f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + 3); const g = this.out(null, 0.7); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5); o.connect(f); f.connect(g); o.start(t); o.stop(t + 3.6); });
    const s = this.noiseSrc(); const hf = this.filt('highpass', 3000); const sg = this.out(null, 0.6); this.env(sg, t, 0.005, vol * 0.4, 0.8); s.connect(hf); hf.connect(sg); s.start(t); s.stop(t + 1);
  }
  // Rhythmic creak of a rocking chair
  rocking(pos, times = 8) { for (let i = 0; i < times; i++) setTimeout(() => this.creak(pos, 0.5, 0.5), i * 1300); }
  // Small running footsteps somewhere (a child)
  childSteps(from, to, n = 8) {
    for (let i = 0; i < n; i++) setTimeout(() => { const k = i / (n - 1); this.footstep('wood', { x: from.x + (to.x - from.x) * k, y: 0.2, z: from.z + (to.z - from.z) * k }, 0.6); }, i * 170);
  }
  silence(sec = 2) { if (!this.ctx) return; const t = this.now; this.master.gain.setTargetAtTime(0.0001, t, 0.05); this.master.gain.setTargetAtTime(0.9, t + sec, 0.3); }
}

// melodies (MIDI notes); an original lullaby
export const LULLABY = [76, 74, 72, 74, 76, 76, 76, null, 74, 74, 74, null, 76, 79, 79, null, 76, 74, 72, 74, 76, 76, 76, 76, 74, 74, 76, 74, 72];
export const BIRTHDAY = [67, 67, 69, 67, 72, 71, null, 67, 67, 69, 67, 74, 72, null, 67, 67, 79, 76, 72, 71, 69];
