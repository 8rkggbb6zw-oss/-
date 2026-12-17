// Sound: real recordings (CC0 / public domain, see sounds/CREDITS.md) streamed
// from the game's repository, layered and positioned in 3D. Every effect
// still has a synthesized fallback, so the game is never silent offline.
import { SND, SND_BASES } from './sounds.js';
import { VO, VO_BASES, voKey } from './vo.js';

const rawBank = {};
const fetchOne = async (f, bases = SND_BASES) => {
  for (const b of bases) { try { const r = await fetch(b + f); if (r.ok) return await r.arrayBuffer(); } catch (e) { /* try next */ } }
  return null;
};
// start downloading early (title screen); decoding waits for the AudioContext
export function prefetchSounds() {
  for (const k in SND) for (let i = 0; i < SND[k]; i++) { const f = `${k}_${i}.mp3`; if (!rawBank[f]) rawBank[f] = fetchOne(f); }
  for (const h of VO) if (!rawBank['vo/' + h]) rawBank['vo/' + h] = fetchOne(h + '.mp3', VO_BASES);
}

export class Sound {
  constructor() { this.ctx = null; this.bank = {}; this.vo = {}; this.last = {}; this.loaded = 0; this.total = 0; }
  // decode everything that downloaded; resolves when done (never rejects)
  loadBank(onProgress) {
    prefetchSounds();
    const ctx = this.ctx; const jobs = [];
    const decode = ab => new Promise(res => { try { const p = ctx.decodeAudioData(ab, res, () => res(null)); if (p && p.catch) p.catch(() => res(null)); } catch (e) { res(null); } });
    for (const k in SND) for (let i = 0; i < SND[k]; i++) {
      this.total++;
      jobs.push(rawBank[`${k}_${i}.mp3`].then(ab => ab ? decode(ab.slice(0)) : null).then(buf => {
        this.loaded++; if (onProgress) onProgress(this.loaded / this.total);
        if (buf) { (this.bank[k] = this.bank[k] || [])[i] = buf; }
      }));
    }
    // the voices load alongside (not counted: the game can start without them)
    for (const h of VO) rawBank['vo/' + h].then(ab => ab ? decode(ab.slice(0)) : null).then(buf => { if (buf) this.vo[h] = buf; });
    return Promise.all(jobs).then(() => { for (const k in this.bank) this.bank[k] = this.bank[k].filter(Boolean); this.onBank(); return Object.keys(this.bank).length; });
  }
  has(k) { return !!(this.bank[k] && this.bank[k].length); }
  // play a recording. o: {vol, rate, vary, wet, lp, hp, delay, offset, dur, loop, i, fadeIn, fadeOut}
  play(k, pos, o = {}) {
    if (!this.ctx || !this.has(k)) return null;
    const arr = this.bank[k]; let i = o.i;
    if (i == null) { i = (Math.random() * arr.length) | 0; if (arr.length > 1 && i === this.last[k]) i = (i + 1) % arr.length; this.last[k] = i; }
    const buf = arr[i % arr.length], ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = !!o.loop;
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.vary == null ? 0.08 : o.vary));
    let node = src;
    if (o.lp) { const f = this.filt('lowpass', o.lp, 0.7); node.connect(f); node = f; }
    if (o.hp) { const f = this.filt('highpass', o.hp, 0.7); node.connect(f); node = f; }
    const g = this.out(pos, o.wet == null ? this.wetBase : o.wet); node.connect(g);
    const t = this.now + (o.delay || 0), v = o.vol == null ? 1 : o.vol;
    if (o.fadeIn) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + o.fadeIn); } else g.gain.setValueAtTime(v, t);
    let off = o.offset; if (off === 'rand') off = Math.random() * Math.max(0, buf.duration - (o.dur || 0) - 0.1);
    const dur = o.dur ? Math.min(o.dur, buf.duration - (off || 0)) : undefined;
    if (dur && !o.loop) { const fo = o.fadeOut || Math.min(0.08, dur * 0.3); g.gain.setValueAtTime(v, t + Math.max(0, dur - fo)); g.gain.linearRampToValueAtTime(0.0001, t + dur); }
    if (o.loop) src.start(t, off || 0); else if (dur) src.start(t, off || 0, dur); else src.start(t, off || 0);
    return { src, g, dur: dur || buf.duration / src.playbackRate.value };
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    // shared reverb (a generated impulse of a small, bare, wooden house)
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(2.4, 2.6);
    this.wetBase = 0.3;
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
    if (!this.ctx) return; const l = this.ctx.listener, t = this.now; this.listener = { x: pos.x, y: pos.y, z: pos.z };
    if (l.positionX) { l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02); l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02); l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
    else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  }
  // output node, optionally placed in 3D space
  out(pos, wet = 0.3) {
    const g = this.ctx.createGain();
    let head = g;
    if (pos) {
      // muffle sounds that come through walls or floors
      const m = this.muffle ? this.muffle(pos) : 0;
      if (m) { const f = this.filt('lowpass', m, 0.6); g.connect(f); head = f; }
      const p = this.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.2; p.rolloffFactor = 1.3;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      head.connect(p); head = p;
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
    this.rainSynth = ctx.createGain(); this.rainSynth.connect(this.rainG);
    const r1 = this.noiseSrc(); const hp = this.filt('highpass', 900); const lp = this.filt('lowpass', 7000); r1.connect(hp); hp.connect(lp); lp.connect(this.rainSynth); r1.start();
    const r2 = this.noiseSrc(true); const lp2 = this.filt('lowpass', 400); const g2 = ctx.createGain(); g2.gain.value = 0.5; r2.connect(lp2); lp2.connect(g2); g2.connect(this.rainSynth); r2.start();
    this.rainG.gain.setTargetAtTime(0.06, this.now, 3);
    // wind moaning around the house
    const wn = this.noiseSrc(true); const bp = this.filt('bandpass', 300, 4); const wg = ctx.createGain(); wg.gain.value = 0.18;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.06; const lg = ctx.createGain(); lg.gain.value = 180; lfo.connect(lg); lg.connect(bp.frequency); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11; const lg2 = ctx.createGain(); lg2.gain.value = 0.12; lfo2.connect(lg2); lg2.connect(wg.gain); lfo2.start();
    wn.connect(bp); bp.connect(wg); wg.connect(this.master); wn.start(); this.windG = wg;
    // low room tone / dread drone (raised in tense moments)
    this.drone = ctx.createGain(); this.drone.gain.value = 0; this.drone.connect(this.master);
    const dlp = this.filt('lowpass', 140);
    [36.7, 37.1, 55.0].forEach(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.25; o.connect(g); g.connect(dlp); o.start(); });
    dlp.connect(this.drone);
    this.setDread(0.15);
    // drips by the windows
    const drip = () => { if (Math.random() < 0.7 && !this.outdoors) this.drip(); setTimeout(drip, 300 + Math.random() * 2200); }; drip();
  }
  // called once the recordings are decoded: swap in real ambience beds
  onBank() {
    const ctx = this.ctx;
    if (this.has('rain_in') && this.has('rain_out')) {
      this.rainSynth.gain.setTargetAtTime(0, this.now, 0.5);
      // inside: rain on the windows and roof, muffled by the walls
      this.rainInG = ctx.createGain(); this.rainInLP = this.filt('lowpass', 9000, 0.5); // the recording is already as heard from inside this.rainInLP.connect(this.rainInG); this.rainInG.connect(this.rainG);
      const a = ctx.createBufferSource(); a.buffer = this.bank.rain_in[0]; a.loop = true; a.connect(this.rainInLP); a.start(0, Math.random() * 5);
      // outside: open rain all around you
      this.rainOutG = ctx.createGain(); this.rainOutG.gain.value = 0; this.rainOutG.connect(this.rainG);
      const b = ctx.createBufferSource(); b.buffer = this.bank.rain_out[0]; b.loop = true; b.connect(this.rainOutG); b.start(0, Math.random() * 5);
      this.rainInG.gain.value = 1.0;
      this.setOutdoors(!!this.outdoors);
    }
    if (this.has('night')) {
      this.nightG = ctx.createGain(); this.nightG.gain.value = 0; this.nightG.connect(this.master);
      const n = ctx.createBufferSource(); n.buffer = this.bank.night[0]; n.loop = true; const lp = this.filt('lowpass', 6000); n.connect(lp); lp.connect(this.nightG); n.start();
      this.setOutdoors(!!this.outdoors);
    }
    if (this.windG) this.windG.gain.value = 0.11;
    // the house settles around you: real timber creaks and ticks
    const settle = () => {
      if (this.ctx && !this.outdoors && this.listener && this.has('creak')) {
        const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 5, L = this.listener;
        this.play('creak', { x: L.x + Math.cos(a) * r, y: L.y + (Math.random() < 0.4 ? 1.4 : -0.6), z: L.z + Math.sin(a) * r }, { vol: 0.16 + Math.random() * 0.2, rate: 0.7 + Math.random() * 0.4, wet: 0.7, dur: 0.6 + Math.random() * 0.8, offset: 'rand' });
      }
      setTimeout(settle, 6000 + Math.random() * 16000);
    };
    setTimeout(settle, 8000);
  }
  // indoors/outdoors: rain opens up, crickets appear, reverb dries out
  setOutdoors(out) {
    this.outdoors = out; if (!this.ctx) return; const t = this.now;
    if (this.rainInG) { this.rainInG.gain.setTargetAtTime(out ? 0 : 1.0, t, 0.6); this.rainOutG.gain.setTargetAtTime(out ? 0.85 : 0, t, 0.6); }
    if (this.nightG) this.nightG.gain.setTargetAtTime(out ? 0.35 : 0.02, t, 0.8);
  }
  // room acoustics: how much reverb a sound gets, by space
  setRoom(kind) {
    if (!this.ctx || kind === this._room) return; this._room = kind;
    const w = { outside: 0.06, basement: 0.55, attic: 0.38, bath: 0.6, hall: 0.4, shed: 0.25 }[kind];
    this.wetBase = w == null ? 0.3 : w;
    this.verbIn.gain.setTargetAtTime(kind === 'outside' ? 0.2 : kind === 'basement' || kind === 'bath' ? 0.8 : 0.55, this.now, 0.3);
  }
  setDread(v) { if (this.drone) this.drone.gain.setTargetAtTime(0.02 + v * 0.18, this.now, 1.5); }
  setRain(v) { if (this.rainG) this.rainG.gain.setTargetAtTime(v, this.now, 1); }

  drip() { const t = this.now; const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(1800 + Math.random() * 1500, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.05); const g = this.out(null, 0.5); this.env(g, t, 0.002, 0.012, 0.06); o.connect(g); o.start(t); o.stop(t + 0.1); }

  // ---------------- one-shots ----------------
  footstep(surface, pos, vol = 1) {
    if (!this.ctx) return; const t = this.now;
    const map = { wood: ['step_wood', 1, 0], rug: ['step_carpet', 1, 0], tile: ['step_concrete', 1.12, 0], concrete: ['step_concrete', 0.95, 0], grass: ['step_grass', 1, 0] }[surface] || ['step_wood', 1, 0];
    if (this.has(map[0])) {
      this.play(map[0], pos, { vol: 0.55 * vol, rate: map[1], vary: 0.1, wet: surface === 'grass' ? 0.04 : this.wetBase * 0.6 });
      if (surface === 'wood' && Math.random() < 0.16) this.creak(pos, 0.35 * vol, 0.3 + Math.random() * 0.4);
      if (surface === 'grass' && this.outdoors && Math.random() < 0.5 && this.has('step_grass')) this.play('step_grass', pos, { vol: 0.15 * vol, rate: 1.3, delay: 0.05, hp: 2000, wet: 0 });
      return;
    }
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
  breathOnce(vol, len) { if (this.has('breath')) { this.play('breath', null, { vol: vol * 6, wet: 0.04, rate: len > 0.8 ? 0.92 : 1.05, dur: len * 1.6, offset: 'rand', fadeIn: 0.15 }); return; } const t = this.now; const s = this.noiseSrc(); const f = this.filt('bandpass', 900 + Math.random() * 300, 1.2); const g = this.out(null, 0.05); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f); f.connect(g); s.start(t, Math.random() * 2); s.stop(t + len + 0.05); }
  // mains hum while the power is on
  hum(on) {
    if (!this.ctx) return;
    if (!this._hum) { this._hum = this.ctx.createGain(); this._hum.gain.value = 0; this._hum.connect(this.master); [60, 120, 180].forEach((f, i) => { const o = this.ctx.createOscillator(); o.frequency.value = f; const g = this.ctx.createGain(); g.gain.value = [0.5, 0.3, 0.12][i]; o.connect(g); g.connect(this._hum); o.start(); }); }
    this._hum.gain.setTargetAtTime(on ? 0.012 : 0, this.now, 0.3);
    if (this.has('hum')) { if (on && !this._humS) this._humS = this.play('hum', null, { vol: 0.0001, loop: true, vary: 0, lp: 900, wet: 0.2 }); if (this._humS) this._humS.g.gain.setTargetAtTime(on ? 0.12 : 0.0001, this.now, 0.4); }
  }
  creak(pos, vol = 1, dur = 0.8) {
    if (!this.ctx) return;
    if (this.has('creak')) { this.play('creak', pos, { vol: vol * 0.9, rate: 0.75 + Math.random() * 0.45, dur: Math.max(0.35, dur), offset: 'rand', fadeIn: 0.04, fadeOut: Math.min(0.25, dur * 0.4) }); return; } const t = this.now; const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    const f0 = 70 + Math.random() * 60; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.8), t + dur);
    const bp = this.filt('bandpass', 700 + Math.random() * 600, 9); const trem = this.ctx.createGain(); trem.gain.value = 0.5;
    const l = this.ctx.createOscillator(); l.frequency.value = 18 + Math.random() * 20; const lg = this.ctx.createGain(); lg.gain.value = 0.5; l.connect(lg); lg.connect(trem.gain);
    const g = this.out(pos, 0.4); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.08); g.gain.setValueAtTime(0.5 * vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(bp); bp.connect(trem); trem.connect(g); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  }
  door(pos, open = true) {
    if (open && this.has('door_open')) { this.play('door_open', pos, { vol: 0.8, rate: 0.85 + Math.random() * 0.2 }); return; }
    if (!open && this.has('door_close')) { this.play('door_close', pos, { vol: 0.9 }); return; } this.creak(pos, 0.9, open ? 1.1 : 0.6); if (!open) setTimeout(() => this.thud(pos, 0.5), 550); }
  thud(pos, vol = 1) {
    if (!this.ctx) return;
    if (this.has('thud')) { this.play('thud', pos, { vol: Math.min(1.4, vol * 1.1), rate: 0.85 + (1 - Math.min(1, vol)) * 0.3, lp: 2500 + vol * 4000 }); if (vol > 0.7 && this.has('door_close')) this.play('door_close', pos, { vol: vol * 0.6 }); return; } const t = this.now; const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const g = this.out(pos, 0.6); this.env(g, t, 0.004, 0.8 * vol, 0.3); o.connect(g); o.start(t); o.stop(t + 0.4);
    const s = this.noiseSrc(); const f = this.filt('lowpass', 600); const g2 = this.out(pos, 0.5); this.env(g2, t, 0.002, 0.4 * vol, 0.15); s.connect(f); f.connect(g2); s.start(t); s.stop(t + 0.3);
  }
  click(pos) { if (!this.ctx) return; if (this.has('click')) { this.play('click', pos, { vol: 0.7, wet: this.wetBase * 0.5 }); return; } const t = this.now; const s = this.noiseSrc(); const f = this.filt('highpass', 2500); const g = this.out(pos, 0.1); this.env(g, t, 0.001, 0.2, 0.025); s.connect(f); f.connect(g); s.start(t); s.stop(t + 0.05); }
  thunder(delay = 1.5, vol = 1) {
    if (!this.ctx) return;
    if (this.has('thunder')) { this.play('thunder', null, { vol: vol * (this.outdoors ? 1.1 : 0.85), delay, lp: this.outdoors ? 16000 : 900 + vol * 600, wet: this.outdoors ? 0.15 : 0.35, rate: 0.9 + Math.random() * 0.2 }); if (!this.outdoors && vol > 0.8) setTimeout(() => this.creak(null, 0.15, 0.6), (delay + 0.4) * 1000); return; } const t = this.now + delay;
    const s = this.noiseSrc(true); const f = this.filt('lowpass', 220); const g = this.out(null, 0.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.4 * vol, t + 0.25); g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
    s.connect(f); f.connect(g); s.start(t); s.stop(t + 6.5);
    const c = this.noiseSrc(); const cf = this.filt('bandpass', 1200, 0.6); const cg = this.out(null, 0.8); this.env(cg, t, 0.01, 0.3 * vol, 0.6); c.connect(cf); cf.connect(cg); c.start(t); c.stop(t + 1);
  }
  heartbeat(vol = 0.6) { if (!this.ctx) return; if (this.has('heart')) { this.play('heart', null, { vol: vol * 1.8, wet: 0, lp: 400, vary: 0.04 }); return; } const t = this.now; [0, 0.22].forEach((d, i) => { const o = this.ctx.createOscillator(); o.frequency.setValueAtTime(62, t + d); o.frequency.exponentialRampToValueAtTime(38, t + d + 0.15); const g = this.out(null, 0); this.env(g, t + d, 0.01, vol * (i ? 0.7 : 1), 0.2); o.connect(g); o.start(t + d); o.stop(t + d + 0.3); }); }

  // Phone ring: a real 1950s rotary phone's bells, ringing every 6 s until it is answered. Returns stop(), which
  // cuts the bell at once, as picking up the receiver does. (Older fallbacks below.)
  phone(pos) {
    if (!this.ctx) return () => {}; let alive = true;
    if (this.has('ring')) {
      let n = 0, timer = 0; const live = [];
      const ringR = () => {
        if (!alive) return; const i = n++ % this.bank.ring.length;
        live.push(this.play('ring', pos, { i, vol: 1.6, vary: 0.004, wet: 0.35 }));  // loud at the phone
        live.push(this.play('ring', null, { i, vol: 0.1, vary: 0, lp: 1400, wet: 0.6 }));  // and faintly anywhere in the house
        while (live.length > 4) live.shift();
        timer = setTimeout(ringR, 6000);
      };
      ringR();
      return () => { alive = false; clearTimeout(timer); const t = this.now; for (const p of live) if (p) { p.g.gain.cancelScheduledValues(t); p.g.gain.setTargetAtTime(0, t, 0.015); p.src.stop(t + 0.2); } };
    }
    if (this.has('bell')) {
      const ringB = () => { if (!alive) return; for (const d of [0, 0.6]) this.play('bell', pos, { vol: 0.5, delay: d, dur: 0.42, rate: 1.0, vary: 0.01, offset: 0.05, fadeOut: 0.06, wet: 0.35 }); setTimeout(ringB, 3000); };
      ringB(); return () => { alive = false; };
    }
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
    if (this.has('tine')) {
      const bases = [78, 89]; // MIDI pitch of each recorded comb tine
      notes.forEach((n, i) => {
        if (n == null) return; const t = i * tempo * (1 + (Math.random() - 0.5) * detune * 0.4);
        const m = n + 12; let k = Math.abs(m - bases[0]) <= Math.abs(m - bases[1]) ? 0 : 1; if (k >= this.bank.tine.length) k = 0;
        const r = Math.pow(2, (m - bases[k]) / 12) * (1 + (Math.random() - 0.5) * detune * 0.05);
        this.play('tine', pos, { i: k, vol: vol * 3.2, rate: r, vary: 0, delay: 0.05 + t, wet: 0.45 });
      });
      return notes.length * tempo;
    }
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
  voice(text, { f0 = 200, pos = null, vol = 0.12, rate = 0.075, whisper = false, at = 0, ...o } = {}) {
    if (!this.ctx) return;
    if (!o.synth) { const d = this.speak(o.key || o.tpl || text, { f0, pos, vol, who: o.who }); if (d) return d; }
    if (/\b(hee|ha|hi)( (hee|ha|hi))+/i.test(text) && this.has('giggle')) { const r = this.play('giggle', pos, { vol: vol * 4, rate: f0 > 300 ? 1.06 : 1, vary: 0.06 }); return r ? r.dur : 1; } const syl = Math.max(2, Math.round(text.replace(/[^a-z]/gi, '').length / 2.6));
    const t0 = this.now + 0.05 + at; const dur = syl * rate * 2.2;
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

  // A recorded line. Memories sound half remembered: muffled, roomy, with a slow wobble like old tape.
  // Where the player's name falls, the recording drops out and only a smeared murmur of it is left.
  speak(tpl, { f0 = 200, pos = null, vol = 0.12, who = '' } = {}) {
    if (!this.ctx) return 0;
    if (/^[.\s]+$/.test(tpl)) return 1.2; // a silence
    const parts = tpl.split('{name}'), clips = parts.map((p, i) => this.vo[voKey(tpl + (parts.length > 1 ? '#' + i : ''))] || null);
    if (!clips.some(Boolean) || parts.some((p, i) => /[a-z]/i.test(p) && !clips[i] && !(i > 0 && /^[.,\s]*$/.test(p)))) return 0;
    const ctx = this.ctx, creepy = !/^(Mom|Dad|Below)$/.test(who) && /^(Phone|Ellis|\?\?\?|Hunter|)$/.test(who), phone = who === 'Phone';
    const hunt = tpl.startsWith('H:'); // the thing hunting you: dry and clear, no room echo
    const g = this.out(pos, hunt ? 0 : creepy ? 0.55 : 0.42); g.gain.value = Math.min(1.3, vol * 6);
    let head = g;
    const f = (type, fr, q) => { const n = this.filt(type, fr, q); n.connect(head); head = n; return n; };
    if (phone) { f('lowpass', 3400, 0.7); f('highpass', 380, 0.7); f('peaking', 1600, 1).gain.value = 6; }
    else { f('lowpass', creepy ? 6500 : 4600, 0.6); f('highpass', hunt ? 45 : 110, 0.7); }
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.45 + Math.random() * 0.3; lg.gain.value = hunt || creepy ? 0 : 9; lfo.connect(lg);
    const bend = hunt ? -Math.random() * 60 : 0; // never quite the same twice
    let t = this.now + 0.05; const t0 = t;
    parts.forEach((p, i) => {
      if (i > 0 && this.name) { const d = this.voice(this.name, { f0, pos, vol: vol * 0.55, whisper: true, at: t - this.now - 0.05, synth: true, rate: 0.07 }) || 0.4; t += d + 0.06; }
      const b = clips[i]; if (!b) return;
      const src = ctx.createBufferSource(); src.buffer = b; src.detune.value = bend; lg.connect(src.detune); src.connect(head); src.start(t); t += b.duration + 0.04;
    });
    lfo.start(t0); lfo.stop(t + 0.1);
    return t - t0;
  }
  whisper(pos, vol = 0.25) { return this.voice('shhhh come here come here', { whisper: true, pos, vol, rate: 0.09 }); }

  // Swell that pulls you into a memory
  memoryIn() {
    if (!this.ctx) return; const t = this.now;
    // the stopped clock in the hall ticks again while you remember
    this.play('clock', null, { vol: 0.35, dur: 9, offset: 'rand', fadeIn: 2, fadeOut: 3, wet: 0.5, lp: 4000, vary: 0 });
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
  // a body-blow: a deep drop in pitch with a crack on top, for the instant it lunges
  impact(vol = 1) {
    if (!this.ctx) return; const t = this.now;
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    const g = this.out(null, 0.2); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.9, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); o.connect(g); o.start(t); o.stop(t + 0.95);
    const n = this.noiseSrc(), lp = this.filt('lowpass', 900), ng = this.out(null, 0.3); this.env(ng, t, 0.002, vol * 0.7, 0.25); n.connect(lp); lp.connect(ng); n.start(t); n.stop(t + 0.35);
  }
  // Dissonant sting for scares
  sting(vol = 0.5) {
    if (!this.ctx) return; const t = this.now;
    [55, 58.3, 77.8, 110, 116.5, 155.6].forEach(fr => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = (Math.random() - .5) * 30; const f = this.filt('lowpass', 2400); f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + 3); const g = this.out(null, 0.7); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5); o.connect(f); f.connect(g); o.start(t); o.stop(t + 3.6); });
    const s = this.noiseSrc(); const hf = this.filt('highpass', 3000); const sg = this.out(null, 0.6); this.env(sg, t, 0.005, vol * 0.4, 0.8); s.connect(hf); hf.connect(sg); s.start(t); s.stop(t + 1);
  }
  // its shriek: a torn, rising scream (several voices beating against each other through a harsh filter)
  shriek(pos, vol = 0.8) {
    if (!this.ctx) return; const t = this.now, dur = 0.5 + vol * 0.6;
    const sh = this.ctx.createWaveShaper(), cv = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 6); } sh.curve = cv;
    const bp = this.filt('bandpass', 2200, 1.4), g = this.out(pos, 0.5); sh.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 0.22, t + 0.04); g.gain.setValueAtTime(vol * 0.22, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    [0, 13, -21, 34].forEach(dt => { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(700 + dt * 5, t); o.frequency.exponentialRampToValueAtTime(1500 + dt * 9, t + dur * 0.3); o.frequency.exponentialRampToValueAtTime(900, t + dur);
      const vib = this.ctx.createOscillator(), vg = this.ctx.createGain(); vib.frequency.value = 9 + Math.random() * 5; vg.gain.value = 60; vib.connect(vg); vg.connect(o.frequency);
      const og = this.ctx.createGain(); og.gain.value = 0.3; o.connect(og); og.connect(sh); o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05); });
    const s = this.noiseSrc(), hf = this.filt('highpass', 1800), ng = this.ctx.createGain(); ng.gain.value = 0.4; s.connect(hf); hf.connect(ng); ng.connect(sh); s.start(t); s.stop(t + dur);
  }
  // Rhythmic creak of a rocking chair
  // one-off real recordings used by the story
  fx(k, pos, o = {}) { return this.play(k, pos, o); }
  rocking(pos, times = 8) { for (let i = 0; i < times; i++) setTimeout(() => this.creak(pos, 0.5, 0.5), i * 1300); }
  // Small running footsteps somewhere (a child)
  childSteps(from, to, n = 8) {
    for (let i = 0; i < n; i++) setTimeout(() => { const k = i / (n - 1); { const p = { x: from.x + (to.x - from.x) * k, y: 0.2, z: from.z + (to.z - from.z) * k }; if (this.has('step_wood')) this.play('step_wood', p, { vol: 0.32, rate: 1.3, vary: 0.12, lp: 3500 }); else this.footstep('wood', p, 0.6); } }, i * 170);
  }
  silence(sec = 2) { if (!this.ctx) return; const t = this.now; this.master.gain.setTargetAtTime(0.0001, t, 0.05); this.master.gain.setTargetAtTime(0.9, t + sec, 0.3); }
}

// melodies (MIDI notes); an original lullaby
export const LULLABY = [76, 74, 72, 74, 76, 76, 76, null, 74, 74, 74, null, 76, 79, 79, null, 76, 74, 72, 74, 76, 76, 76, 76, 74, 74, 76, 74, 72];
export const BIRTHDAY = [67, 67, 69, 67, 72, 71, null, 67, 67, 69, 67, 74, 72, null, 67, 67, 79, 76, 72, 71, 69];
