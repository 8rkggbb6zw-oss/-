// On-screen controls for phones and tablets: a joystick to walk, buttons to
// use things, toggle the flashlight and run. Swiping anywhere else looks around.
const $ = id => document.getElementById(id);

export class Touch {
  constructor(game) {
    this.g = game; this.move = { x: 0, y: 0 }; this.run = false;
    this.active = false;
    const enable = () => { if (this.active) return; this.active = true; this.show(); };
    addEventListener('touchstart', enable, { passive: true });
    // a keyboard or mouse hides them again (iPad with a keyboard)
    addEventListener('keydown', e => { if (this.active && /^Key[WASD]$/.test(e.code)) { this.active = false; this.show(); } });

    const stick = $('stick'), knob = $('knob'); let sid = null, cx = 0, cy = 0;
    const R = 52;
    const setKnob = (dx, dy) => { const l = Math.hypot(dx, dy), k = l > R ? R / l : 1; dx *= k; dy *= k; knob.style.transform = `translate(${dx}px,${dy}px)`; this.move.x = dx / R; this.move.y = -dy / R; };
    stick.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; sid = t.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; setKnob(t.clientX - cx, t.clientY - cy); }, { passive: false });
    stick.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === sid) setKnob(t.clientX - cx, t.clientY - cy); }, { passive: false });
    const end = e => { for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; setKnob(0, 0); } };
    stick.addEventListener('touchend', end); stick.addEventListener('touchcancel', end);

    const btn = (id, down, up) => {
      const b = $(id);
      b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); down(b); }, { passive: false });
      b.addEventListener('touchend', e => { e.preventDefault(); up && up(b); }, { passive: false });
      b.addEventListener('touchcancel', () => up && up(b));
      b.addEventListener('click', e => { if (!('ontouchstart' in window)) { down(b); up && up(b); } });
    };
    btn('tUse', () => { if (game.started && !game.paused) game.use(); });
    btn('tLight', () => { if (game.started && !game.paused && !game.lockMove) { game.flashOn = !game.flashOn; game.sound.click(); } });
    btn('tRun', b => { this.run = !this.run; b.classList.toggle('on', this.run); });
  }
  show() { $('touch').classList.toggle('hidden', !(this.active && this.g.started && !this.g.ending)); }
  update() {
    const want = this.active && this.g.started && !this.g.ending && !this.g.paused;
    const el = $('touch'); if (el.classList.contains('hidden') === want) el.classList.toggle('hidden', !want);
    if (this.run && this.g.exhausted) { this.run = false; $('tRun').classList.remove('on'); }
  }
}
