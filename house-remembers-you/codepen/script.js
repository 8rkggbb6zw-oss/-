// The House Remembers You: this goes in script.js
// src/main.js
import * as THREE7 from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// src/volumetrics.js
import * as THREE from "three";
var NOISE = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fog3(vec3 p, float t){ return vn(p*2.3 + vec3(t*0.05, t*0.02, -t*0.04))*0.6 + vn(p*5.1 - vec3(t*0.03, 0.0, t*0.05))*0.4; }`;
function volMat(color, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 0 }, time: { value: 0 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `attribute float along; varying float vAlong; varying vec3 vW, vN, vV;
      void main(){ vAlong = along; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 color; uniform float strength, time, near; varying float vAlong; varying vec3 vW, vN, vV; ${NOISE}
      void main(){
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float fall = pow(1.0 - clamp(vAlong, 0.0, 1.0), 1.7);
        float camFade = smoothstep(0.2, near, length(vW - cameraPosition));
        float n = 0.45 + fog3(vW, time) * 0.9;
        gl_FragColor = vec4(color * strength * edge * fall * n * camFade, 1.0);
      }`
  });
}
var Volumetrics = class {
  constructor(scene, house, moon) {
    this.items = [];
    const L = 7, ang = 0.4;
    const g = new THREE.CylinderGeometry(0.03, Math.tan(ang) * L, L, 48, 24, true);
    g.translate(0, -L / 2, 0);
    g.rotateX(-Math.PI / 2);
    const along = new Float32Array(g.attributes.position.count);
    for (let i = 0; i < along.length; i++) along[i] = g.attributes.position.getZ(i) / L;
    g.setAttribute("along", new THREE.BufferAttribute(along, 1));
    this.beamMat = volMat(16773336, { near: { value: 0.9 } });
    this.beam = new THREE.Mesh(g, this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.renderOrder = 5;
    scene.add(this.beam);
    const dir = moon.target.position.clone().sub(moon.position).normalize();
    this.shaftMat = volMat(10467040, { near: { value: 0.6 } });
    for (const w of house.windows) {
      const n = w.W.along === "x" ? new THREE.Vector3(0, 0, w.W.inward) : new THREE.Vector3(w.W.inward, 0, 0);
      if (n.dot(dir) < 0.15) continue;
      const b0 = w.o.c - w.o.w / 2 + 0.05, b1 = w.o.c + w.o.w / 2 - 0.05, f = w.W.fixed;
      const P2 = w.W.along === "x" ? [[b0, w.sill, f], [b1, w.sill, f], [b1, w.top, f], [b0, w.top, f]] : [[f, w.sill, b0], [f, w.sill, b1], [f, w.top, b1], [f, w.top, b0]];
      const len = w.top / Math.abs(dir.y) + 0.2;
      const pts = P2.map((p) => new THREE.Vector3(...p)), Q = pts.map((p) => p.clone().addScaledVector(dir, len));
      const pos = [], al = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        for (const [v, a] of [[pts[i], 0], [pts[j], 0], [Q[j], 1], [pts[i], 0], [Q[j], 1], [Q[i], 1]]) {
          pos.push(v.x, v.y, v.z);
          al.push(a);
        }
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      sg.setAttribute("along", new THREE.Float32BufferAttribute(al, 1));
      sg.computeVertexNormals();
      const mesh = new THREE.Mesh(sg, this.shaftMat);
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.items.push(mesh);
    }
    this.all = [this.beam, ...this.items];
  }
  update(t, flashPos, flashDir, flashOn, moonI, memory) {
    this.beam.position.copy(flashPos);
    this.beam.lookAt(flashPos.clone().add(flashDir));
    this.beamMat.uniforms.time.value = t;
    this.beamMat.uniforms.strength.value = 0.035 * flashOn;
    this.shaftMat.uniforms.time.value = t;
    this.shaftMat.uniforms.strength.value = 0.011 * moonI * (1 - memory);
  }
  setVisible(v) {
    this.all.forEach((o) => o.visible = v);
  }
};

// src/house.js
import * as THREE4 from "three";
import { RoundedBoxGeometry as RoundedBoxGeometry2 } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";

// src/textures.js
import * as THREE2 from "three";
var _s = 1337;
function srand(s) {
  _s = s >>> 0;
}
function rand() {
  _s = _s + 1831565813 | 0;
  let t = Math.imul(_s ^ _s >>> 15, 1 | _s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
var rr = (a, b) => a + rand() * (b - a);
var PERM = new Uint8Array(512);
(function() {
  const p = [];
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = rand() * (i + 1) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
})();
function h2(x, y) {
  return PERM[PERM[x & 255] + (y & 255) & 511] / 255;
}
function noise(x, y, px = 256, py = px) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = (xi % px + px) % px, x1 = (x0 + 1) % px;
  const y0 = (yi % py + py) % py, y1 = (y0 + 1) % py;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(x0, y0), b = h2(x1, y0), c = h2(x0, y1), d = h2(x1, y1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, px, py = px, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x * f, y * f, px * f, py * f);
    n += a;
    a *= 0.5;
    f *= 2;
  }
  return s / n;
}
function cv(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
var clamp = (v, a = 0, b = 255) => v < a ? a : v > b ? b : v;
function paint(w, h, fn) {
  const col = cv(w, h), hei = cv(w, h), rou = cv(w, h);
  const ci = col.getContext("2d").createImageData(w, h);
  const hi = hei.getContext("2d").createImageData(w, h);
  const ri = rou.getContext("2d").createImageData(w, h);
  const out = [0, 0, 0, 0.5, 0.8];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    out[3] = 0.5;
    out[4] = 0.8;
    fn(x / w, y / h, x, y, out);
    const i = (y * w + x) * 4;
    ci.data[i] = clamp(out[0]);
    ci.data[i + 1] = clamp(out[1]);
    ci.data[i + 2] = clamp(out[2]);
    ci.data[i + 3] = 255;
    const hv = clamp(out[3] * 255);
    hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv;
    hi.data[i + 3] = 255;
    const rv = clamp(out[4] * 255);
    ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv;
    ri.data[i + 3] = 255;
  }
  col.getContext("2d").putImageData(ci, 0, 0);
  hei.getContext("2d").putImageData(hi, 0, 0);
  rou.getContext("2d").putImageData(ri, 0, 0);
  return { col, hei, rou };
}
function normalFromHeight(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext("2d").getImageData(0, 0, w, h).data;
  const out = cv(w, h);
  const ctx = out.getContext("2d");
  const id = ctx.createImageData(w, h);
  const H = (x, y) => src[((y + h) % h * w + (x + w) % w) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
    const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    id.data[i] = (dx / l * 0.5 + 0.5) * 255;
    id.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return out;
}
var maxAniso = 8;
function setAnisotropy(a) {
  maxAniso = a;
}
function tex(c, srgb) {
  const t = new THREE2.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function pbr(p, opts = {}) {
  const M = opts.clearcoat ? THREE2.MeshPhysicalMaterial : THREE2.MeshStandardMaterial;
  const m = new M({
    map: tex(p.col, true),
    normalMap: tex(normalFromHeight(p.hei, opts.normal ?? 3), false),
    roughnessMap: tex(p.rou, false),
    roughness: 1,
    metalness: opts.metalness ?? 0,
    ...opts.clearcoat ? { clearcoat: opts.clearcoat, clearcoatRoughness: opts.ccr ?? 0.35 } : {}
  });
  m.normalScale.set(opts.ns ?? 1, opts.ns ?? 1);
  return m;
}
function drawOn(p, fn) {
  fn(p.col.getContext("2d"), p.hei.getContext("2d"), p.rou.getContext("2d"));
  return p;
}
function age(p, { yellow = 0.15, stains = 4, bottomDirt = 0.25, mold = 0, seed = 1, topStain = 0 } = {}) {
  const c = p.col, w = c.width, h = c.height, ctx = c.getContext("2d");
  const id = ctx.getImageData(0, 0, w, h);
  const d = id.data;
  const ox = seed * 13.7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, u = x / w, v = y / h;
    let r = d[i], g = d[i + 1], b = d[i + 2];
    r = r * (1 - yellow * 0.2) + 200 * yellow * 0.2;
    g = g * (1 - yellow * 0.25) + 170 * yellow * 0.25;
    b = b * (1 - yellow * 0.5) + 110 * yellow * 0.5;
    const n = fbm(u * 4 + ox, v * 8, 4, 8, 5);
    const k = 0.82 + n * 0.3;
    r *= k;
    g *= k;
    b *= k;
    if (stains) {
      const s = fbm(u * 5 + ox * 2, v * 10 + 3, 5, 10, 4);
      const t = s - 0.66;
      if (t > 0) {
        const ring = Math.exp(-Math.pow((t - 0.015) * 120, 2)) * 0.3 + Math.min(t * 2.5, 0.2);
        r -= ring * 70;
        g -= ring * 80;
        b -= ring * 95;
      }
    }
    if (topStain) {
      const tv = Math.max(0, 1 - v * 4) * fbm(u * 10 + ox, v * 3, 10, 3, 4);
      r -= tv * 90 * topStain;
      g -= tv * 95 * topStain;
      b -= tv * 110 * topStain;
    }
    const bd = Math.pow(v, 10) * bottomDirt * (0.6 + 0.8 * noise(u * 40, v * 6, 40, 6));
    r -= bd * 150;
    g -= bd * 150;
    b -= bd * 140;
    if (mold) {
      const m = fbm(u * 18 + ox, v * 36, 18, 36, 3);
      const mm = Math.max(0, m - 0.66) * 6 * mold * (0.3 + v);
      r -= mm * 120;
      g -= mm * 105;
      b -= mm * 110;
    }
    const gr = (rand() - 0.5) * 10;
    r += gr;
    g += gr;
    b += gr;
    d[i] = clamp(r);
    d[i + 1] = clamp(g);
    d[i + 2] = clamp(b);
  }
  ctx.putImageData(id, 0, 0);
  return p;
}
function peel(p, count, seed) {
  srand(seed);
  const { col, hei } = p;
  const w = col.width, h = col.height;
  const c = col.getContext("2d"), hh = hei.getContext("2d");
  for (let i = 0; i < count; i++) {
    const x = rr(0, w), y = rr(h * 0.05, h * 0.9), s = rr(20, 70);
    const pts = [];
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const rad = s * rr(0.5, 1.2);
      pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad * rr(0.8, 2.2)]);
    }
    const path = () => {
      const pa = new Path2D();
      pa.moveTo(...pts[0]);
      for (let k = 1; k < n; k++) pa.lineTo(...pts[k]);
      pa.closePath();
      return pa;
    };
    const pg = rr(140, 165);
    c.fillStyle = `rgb(${pg},${pg - 6},${pg - 16})`;
    c.fill(path());
    c.strokeStyle = "rgba(40,30,20,0.45)";
    c.lineWidth = 2;
    c.stroke(path());
    hh.fillStyle = "rgb(90,90,90)";
    hh.fill(path());
    hh.strokeStyle = "rgb(220,220,220)";
    hh.lineWidth = 3;
    hh.stroke(path());
  }
}
function woodFloor(seed = 3) {
  srand(seed);
  const W = 1536, rows = 8, rh = W / rows;
  const rowSegs = [];
  for (let r = 0; r < rows; r++) {
    const segs = [];
    let x = 0;
    const off = rr(0, W);
    while (x < W) {
      const len = rr(390, 930);
      segs.push({ x0: x, x1: Math.min(W, x + len), tone: rr(0.72, 1.18), hue: rr(-8, 8), gx: rr(0, 100), gy: rr(0, 100) });
      x += len;
    }
    rowSegs.push({ segs, off });
  }
  const p = paint(W, W, (u, v, x, y, o) => {
    const r = y / rh | 0, ry = y - r * rh;
    const row = rowSegs[r];
    const xx = (x + row.off) % W;
    let s = row.segs[0];
    for (const sg of row.segs) if (xx >= sg.x0 && xx < sg.x1) {
      s = sg;
      break;
    }
    const gx = xx / W, gy = y / W;
    const grain = fbm(gx * 3 + s.gx, gy * 64 + s.gy, 3, 64, 5);
    const fine = noise(gx * 6 + s.gx, gy * 220, 6, 220);
    const knot = Math.max(0, fbm(gx * 8 + s.gx, gy * 8, 8, 8, 3) - 0.68) * 3;
    let t = s.tone * (0.78 + grain * 0.38 + fine * 0.12 - knot * 0.5);
    let R = (96 + s.hue) * t, G = (62 + s.hue * 0.5) * t, B = 38 * t;
    const wear = fbm(u * 2, v * 2, 2, 2, 4);
    const wr = Math.max(0, wear - 0.5) * 1.4;
    R += wr * 40;
    G += wr * 32;
    B += wr * 22;
    const edgeY = Math.min(ry, rh - ry), edgeX = Math.min(Math.abs(xx - s.x0), Math.abs(s.x1 - xx));
    const gap = Math.min(edgeY, edgeX);
    let hgt = 0.6 + grain * 0.12 + fine * 0.05;
    if (gap < 2.5) {
      const k = gap / 2.5;
      R *= 0.25 + k * 0.6;
      G *= 0.25 + k * 0.6;
      B *= 0.25 + k * 0.6;
      hgt = 0.2 + k * 0.4;
    }
    const dust = Math.pow(fbm(u * 5 + 7, v * 5, 5, 5, 3), 3) * 0.6;
    R = R * (1 - dust) + 120 * dust;
    G = G * (1 - dust) + 110 * dust;
    B = B * (1 - dust) + 98 * dust;
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hgt;
    o[4] = 0.42 + wr * 0.4 + dust * 0.4 + (gap < 2.5 ? 0.3 : 0);
  });
  drawOn(p, (c, hh, ro) => {
    for (let i = 0; i < 140; i++) {
      const x = rr(0, W), y = rr(0, W), l = rr(10, 90), a = rr(-0.3, 0.3);
      c.strokeStyle = `rgba(190,160,120,${rr(0.05, 0.18)})`;
      c.lineWidth = rr(0.5, 1.4);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
      hh.strokeStyle = "rgba(60,60,60,0.5)";
      hh.lineWidth = 1;
      hh.beginPath();
      hh.moveTo(x, y);
      hh.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      hh.stroke();
    }
  });
  return pbr(p, { normal: 4, clearcoat: 0.35, ccr: 0.45 });
}
function wallpaper(kind, seed = 5) {
  srand(seed);
  const W = 768, H = 1536;
  const wains = kind === "hall" || kind === "living";
  const wainY = H * (1 - 0.9 / 2.7);
  const base = {
    hall: [128, 140, 112],
    living: [196, 176, 150],
    child: [150, 170, 186],
    nursery: [214, 196, 140],
    parents: [176, 160, 168],
    kitchen: [210, 200, 170]
  }[kind];
  const p = paint(W, H, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 16, 8, 16, 4);
    let R = base[0] * (0.92 + n * 0.12), G = base[1] * (0.92 + n * 0.12), B = base[2] * (0.92 + n * 0.12);
    let hg = 0.5 + n * 0.05, ro = 0.85;
    if (kind === "living") {
      const s = x % 64 / 64;
      const st = s < 0.12 || s > 0.46 && s < 0.5 ? 1 : 0;
      if (st) {
        R *= 0.8;
        G *= 0.72;
        B *= 0.74;
        hg += 0.03;
      }
    }
    if (kind === "kitchen") {
      const s = (x + y) % 48 < 2 || (x - y + 4800) % 48 < 2;
      if (s) {
        R *= 0.86;
        G *= 0.9;
        B *= 0.8;
      }
    }
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hg;
    o[4] = ro;
  });
  drawOn(p, (c, hh) => {
    c.save();
    if (kind === "hall") {
      c.fillStyle = "rgba(70,90,60,0.2)";
      hh.fillStyle = "rgba(160,160,160,0.6)";
      for (let yy = 0; yy < wainY + 128; yy += 128) for (let xx = 0; xx <= W; xx += 128) {
        const ox = yy / 128 % 2 ? 64 : 0;
        for (const ctx of [c, hh]) {
          ctx.save();
          ctx.translate(xx + ox, yy);
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = k / 8 * Math.PI * 2;
            ctx.ellipse(Math.cos(a) * 18, Math.sin(a) * 26, 6, 12, a, 0, Math.PI * 2);
          }
          ctx.ellipse(0, 0, 9, 14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    if (kind === "child") {
      for (let i = 0; i < 70; i++) {
        const x = rr(0, W), y = rr(0, H * 0.95), s = rr(6, 14);
        c.fillStyle = `rgba(238,226,170,${rr(0.35, 0.6)})`;
        c.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = k / 10 * Math.PI * 2 - Math.PI / 2;
          const r = k % 2 ? s * 0.45 : s;
          c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        c.closePath();
        c.fill();
      }
    }
    if (kind === "nursery") {
      for (let yy = 40; yy < H; yy += 110) for (let xx = 30; xx < W; xx += 120) {
        const x = xx + yy / 110 % 2 * 60, y = yy;
        c.fillStyle = "rgba(230,190,70,0.7)";
        c.beginPath();
        c.ellipse(x, y, 16, 11, 0, 0, 7);
        c.fill();
        c.beginPath();
        c.arc(x + 13, y - 11, 8, 0, 7);
        c.fill();
        c.fillStyle = "rgba(200,110,50,0.7)";
        c.beginPath();
        c.moveTo(x + 20, y - 12);
        c.lineTo(x + 28, y - 9);
        c.lineTo(x + 20, y - 7);
        c.fill();
        c.fillStyle = "rgba(40,30,20,0.7)";
        c.beginPath();
        c.arc(x + 15, y - 13, 1.6, 0, 7);
        c.fill();
      }
    }
    if (kind === "parents") {
      for (let i = 0; i < 90; i++) {
        const x = rr(0, W), y = rr(0, H);
        c.strokeStyle = "rgba(100,110,80,0.5)";
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 6, y - 10, x + 2, y - 20);
        c.stroke();
        c.fillStyle = "rgba(150,80,95,0.55)";
        for (let k = 0; k < 5; k++) {
          const a = k / 5 * 7;
          c.beginPath();
          c.arc(x + 2 + Math.cos(a) * 4, y - 22 + Math.sin(a) * 4, 3, 0, 7);
          c.fill();
        }
      }
    }
    if (wains) {
      c.fillStyle = kind === "hall" ? "#6b5a44" : "#d8d0bf";
      c.fillRect(0, wainY, W, H - wainY);
      hh.fillStyle = "rgb(128,128,128)";
      hh.fillRect(0, wainY, W, H - wainY);
      for (let px = 0; px < W; px += 256) {
        const x0 = px + 24, x1 = px + 232, y0 = wainY + 40, y1 = H - 60;
        const g = hh.createLinearGradient(0, y0, 0, y1);
        hh.fillStyle = "rgb(175,175,175)";
        hh.fillRect(x0, y0, x1 - x0, y1 - y0);
        hh.strokeStyle = "rgb(70,70,70)";
        hh.lineWidth = 6;
        hh.strokeRect(x0, y0, x1 - x0, y1 - y0);
        c.strokeStyle = "rgba(0,0,0,0.25)";
        c.lineWidth = 3;
        c.strokeRect(x0, y0, x1 - x0, y1 - y0);
        c.strokeStyle = "rgba(255,255,255,0.12)";
        c.lineWidth = 2;
        c.strokeRect(x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12);
      }
      c.fillStyle = kind === "hall" ? "#4e4031" : "#c4baa6";
      c.fillRect(0, wainY - 14, W, 18);
      hh.fillStyle = "rgb(250,250,250)";
      hh.fillRect(0, wainY - 14, W, 18);
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.fillRect(0, wainY + 4, W, 3);
    }
    c.restore();
  });
  age(p, { yellow: 0.35, stains: 1, bottomDirt: 0.6, mold: kind === "nursery" || kind === "child" ? 0.35 : 0.2, seed, topStain: 0.8 });
  if (kind !== "kitchen") peel(p, kind === "nursery" ? 7 : 3, seed + 9);
  drawOn(p, (c, hh) => {
    c.fillStyle = "rgba(40,30,20,0.25)";
    c.fillRect(0, 0, 2, wains ? wainY - 14 : H);
    hh.fillStyle = "rgb(200,200,200)";
    hh.fillRect(0, 0, 1, wains ? wainY : H);
  });
  return pbr(p, { normal: 2.5 });
}
function plaster(seed = 11, tint = [214, 208, 196]) {
  srand(seed);
  const W = 1024;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = fbm(u * 16, v * 16, 16, 16, 5), m = noise(u * 90, v * 90, 90, 90);
    const k = 0.9 + n * 0.14 + m * 0.04;
    o[0] = tint[0] * k;
    o[1] = tint[1] * k;
    o[2] = tint[2] * k;
    o[3] = 0.4 + n * 0.3 + m * 0.1;
    o[4] = 0.9;
  });
  drawOn(p, (c, hh) => {
    for (let i = 0; i < 6; i++) {
      let x = rr(0, W), y = rr(0, W), a = rr(0, 7);
      c.strokeStyle = "rgba(60,50,40,0.5)";
      c.lineWidth = 1;
      hh.strokeStyle = "rgb(40,40,40)";
      hh.lineWidth = 1.5;
      c.beginPath();
      hh.beginPath();
      c.moveTo(x, y);
      hh.moveTo(x, y);
      for (let k = 0; k < 60; k++) {
        a += rr(-0.6, 0.6);
        x += Math.cos(a) * 4;
        y += Math.sin(a) * 4;
        c.lineTo(x, y);
        hh.lineTo(x, y);
      }
      c.stroke();
      hh.stroke();
    }
  });
  age(p, { yellow: 0.5, stains: 1, bottomDirt: 0, seed, mold: 0.2 });
  return pbr(p, { normal: 2 });
}
function vinyl(seed = 21) {
  srand(seed);
  const W = 1024, t = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const cx = x / t | 0, cy = y / t | 0, dark = (cx + cy) % 2;
    const n = fbm(u * 8, v * 8, 8, 8, 4);
    let R = dark ? 58 : 206, G = dark ? 66 : 198, B = dark ? 60 : 172;
    const k = 0.88 + n * 0.2;
    R *= k;
    G *= k;
    B *= k;
    const lx = x % t, ly = y % t, e = Math.min(lx, ly, t - lx, t - ly);
    let hg = 0.6, ro = 0.35 + n * 0.3;
    if (e < 3) {
      R *= 0.45;
      G *= 0.45;
      B *= 0.4;
      hg = 0.35;
      ro = 0.9;
    }
    const wear = Math.max(0, fbm(u * 3 + 5, v * 3, 3, 3, 4) - 0.55) * 2;
    R = R * (1 - wear * 0.4) + 140 * wear * 0.4;
    G = G * (1 - wear * 0.4) + 128 * wear * 0.4;
    B = B * (1 - wear * 0.4) + 100 * wear * 0.4;
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hg;
    o[4] = ro + wear * 0.3;
  });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0, seed });
  return pbr(p, { normal: 3 });
}
function tiles(seed = 31) {
  srand(seed);
  const W = 1024, t = 128;
  const tone = [];
  for (let i = 0; i < 64; i++) tone.push(rr(0.92, 1.04));
  const p = paint(W, W, (u, v, x, y, o) => {
    const cx = x / t | 0, cy = y / t | 0, k = tone[cy * 8 + cx & 63];
    let R = 222 * k, G = 224 * k, B = 214 * k;
    const lx = x % t, ly = y % t, e = Math.min(lx, ly, t - 1 - lx, t - 1 - ly);
    let hg = 0.7, ro = 0.12;
    if (e < 5) {
      const g = fbm(u * 30, v * 30, 30, 30, 3);
      R = 120 - g * 50;
      G = 116 - g * 50;
      B = 100 - g * 45;
      hg = 0.3;
      ro = 0.95;
    } else if (e < 11) {
      hg = 0.5 + (e - 5) * 0.035;
    }
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hg;
    o[4] = ro;
  });
  drawOn(p, (c, hh) => {
    for (let i = 0; i < 5; i++) {
      let x = rr(0, W), y = rr(0, W), a = rr(0, 7);
      c.strokeStyle = "rgba(40,40,30,.6)";
      hh.strokeStyle = "#222";
      c.beginPath();
      hh.beginPath();
      c.moveTo(x, y);
      hh.moveTo(x, y);
      for (let k = 0; k < 12; k++) {
        a += rr(-0.8, 0.8);
        x += Math.cos(a) * 5;
        y += Math.sin(a) * 5;
        c.lineTo(x, y);
        hh.lineTo(x, y);
      }
      c.stroke();
      hh.stroke();
    }
  });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0, mold: 0.5, seed });
  return pbr(p, { normal: 3, clearcoat: 0.6, ccr: 0.15 });
}
function fabric(seed = 41, rgb = [205, 200, 186]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const weave = x % 4 < 2 ^ y % 4 < 2 ? 1 : 0;
    const n = fbm(u * 6, v * 6, 6, 6, 4);
    const fib = noise(u * 256, v * 256, 256, 256);
    const k = 0.88 + weave * 0.015 + n * 0.12 + fib * 0.04;
    o[0] = rgb[0] * k;
    o[1] = rgb[1] * k;
    o[2] = rgb[2] * k;
    o[3] = 0.5 + weave * 0.04 + n * 0.12 + fib * 0.05;
    o[4] = 0.95;
  });
  age(p, { yellow: 0.45, stains: 1, bottomDirt: 0, seed });
  return pbr(p, { normal: 1.5 });
}
function darkWood(seed = 51, base = [70, 44, 28]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const g = fbm(u * 2, v * 40, 2, 40, 5), f = noise(u * 4, v * 160, 4, 160);
    const k = 0.7 + g * 0.5 + f * 0.1;
    o[0] = base[0] * k;
    o[1] = base[1] * k;
    o[2] = base[2] * k;
    o[3] = 0.5 + g * 0.2;
    o[4] = 0.45 + g * 0.2;
  });
  age(p, { yellow: 0.05, stains: 0, bottomDirt: 0, seed });
  return pbr(p, { normal: 1.5 });
}
function paintedWood(seed = 61, rgb = [214, 208, 192]) {
  srand(seed);
  const W = 512;
  const p = paint(W, W, (u, v, x, y, o) => {
    const brush = noise(u * 3, v * 120, 3, 120), n = fbm(u * 6, v * 6, 6, 6, 4);
    const cn = fbm(u * 10 + 3, v * 10, 10, 10, 5);
    const chip = cn > 0.78;
    const edge = cn > 0.75 && !chip;
    let R = rgb[0], G = rgb[1], B = rgb[2], hg = 0.55 + brush * 0.05, ro = 0.55;
    const k = 0.9 + n * 0.12;
    R *= k;
    G *= k;
    B *= k;
    if (chip) {
      const pr = fbm(u * 30, v * 30, 30, 30, 2) > 0.5;
      R = pr ? 150 : 98;
      G = pr ? 146 : 72;
      B = pr ? 136 : 50;
      hg = 0.4;
      ro = 0.8;
    } else if (edge) {
      R *= 0.82;
      G *= 0.8;
      B *= 0.76;
      hg = 0.62;
    }
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hg;
    o[4] = ro;
  });
  age(p, { yellow: 0.35, stains: 0, bottomDirt: 0, seed });
  return pbr(p, { normal: 2 });
}
function cardboard(seed = 71) {
  srand(seed);
  const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 8, 8, 8, 4), fl = noise(u * 4, v * 60, 4, 60);
    const k = 0.85 + n * 0.2 + fl * 0.05;
    let R = 168 * k, G = 128 * k, B = 84 * k;
    if (v > 0.44 && v < 0.56) {
      R = 190 * k;
      G = 170 * k;
      B = 120 * k;
    }
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = 0.5 + fl * 0.1;
    o[4] = 0.9;
  });
  return pbr(p, { normal: 1 });
}
function brick(seed = 81) {
  srand(seed);
  const W = 512, bh = 32, bw = 96;
  const p = paint(W, W, (u, v, x, y, o) => {
    const row = y / bh | 0, ox = row % 2 ? bw / 2 : 0;
    const bx = (x + ox) / bw | 0, lx = (x + ox) % bw, ly = y % bh;
    const tone = 0.75 + h2(bx * 7 + row, row * 3) * 0.4;
    const n = fbm(u * 16, v * 16, 16, 16, 4);
    let R = 120 * tone * (0.85 + n * 0.3), G = 58 * tone * (0.85 + n * 0.3), B = 44 * tone * (0.85 + n * 0.3);
    let hg = 0.7 + n * 0.1;
    if (lx < 4 || ly < 4) {
      R = 110;
      G = 104;
      B = 96;
      hg = 0.25;
    }
    const soot = Math.max(0, 1 - Math.hypot(u - 0.5, (v - 0.2) * 1.4) * 2.2);
    R *= 1 - soot * 0.85;
    G *= 1 - soot * 0.85;
    B *= 1 - soot * 0.85;
    o[0] = R;
    o[1] = G;
    o[2] = B;
    o[3] = hg;
    o[4] = 0.92;
  });
  return pbr(p, { normal: 4 });
}
function rug(seed = 91) {
  srand(seed);
  const W = 1024, H = 768;
  const pal = [[120, 28, 30], [30, 38, 70], [200, 180, 140], [150, 90, 40], [60, 20, 22]];
  const p = paint(W, H, (u, v, x, y, o) => {
    const dx = Math.abs(u - 0.5) * 2, dy = Math.abs(v - 0.5) * 2;
    const border = Math.max(dx, dy);
    let c = pal[0];
    if (border > 0.92) c = pal[4];
    else if (border > 0.86) c = pal[2];
    else if (border > 0.74) {
      const k2 = Math.sin((dx > dy ? v : u) * 80) * Math.sin(border * 60);
      c = k2 > 0.2 ? pal[2] : pal[1];
    } else if (border > 0.7) c = pal[3];
    else {
      const r = Math.hypot(dx * 1.3, dy);
      const petals = Math.cos(Math.atan2(dy, dx) * 8) * 0.08;
      if (r < 0.28 + petals) c = r < 0.12 ? pal[2] : r < 0.2 ? pal[1] : pal[3];
      else {
        const k2 = Math.sin(dx * 40) * Math.sin(dy * 40);
        c = k2 > 0.55 ? pal[1] : k2 < -0.6 ? pal[3] : pal[0];
      }
    }
    const n = fbm(u * 10, v * 8, 10, 8, 4), pile = noise(u * 300, v * 220, 300, 220);
    const wear = Math.max(0, fbm(u * 3 + 2, v * 3, 3, 3, 3) - 0.55) * 1.6;
    const k = (0.75 + n * 0.3 + pile * 0.12) * (1 - wear * 0.3);
    o[0] = c[0] * k + wear * 40;
    o[1] = c[1] * k + wear * 35;
    o[2] = c[2] * k + wear * 30;
    o[3] = 0.5 + pile * 0.3;
    o[4] = 1;
  });
  age(p, { yellow: 0.2, stains: 1, bottomDirt: 0, seed });
  const m = pbr(p, { normal: 2 });
  m.map.wrapS = m.map.wrapT = THREE2.ClampToEdgeWrapping;
  return m;
}
function metal(rgb = [150, 150, 150], seed = 101, rough = 0.45) {
  srand(seed);
  const p = paint(256, 256, (u, v, x, y, o) => {
    const n = fbm(u * 8, v * 8, 8, 8, 4), rust = Math.max(0, fbm(u * 5 + 3, v * 5, 5, 5, 4) - 0.6) * 3;
    o[0] = rgb[0] * (0.9 + n * 0.15) * (1 - rust) + 110 * rust;
    o[1] = rgb[1] * (0.9 + n * 0.15) * (1 - rust) + 60 * rust;
    o[2] = rgb[2] * (0.9 + n * 0.15) * (1 - rust) + 30 * rust;
    o[3] = 0.5 + rust * 0.2;
    o[4] = rough + rust * 0.5 + n * 0.1;
  });
  return pbr(p, { normal: 1, metalness: 0.6 });
}
function porcelain() {
  return new THREE2.MeshPhysicalMaterial({ color: 15262938, roughness: 0.18, clearcoat: 0.6, clearcoatRoughness: 0.2 });
}
function paperBase(w, h, tone = [228, 220, 196]) {
  const c = cv(w, h), ctx = c.getContext("2d");
  const id = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / w * 6, y / h * 6, 6, 6, 4), i = (y * w + x) * 4;
    const edge = Math.min(x, y, w - x, h - y) / Math.min(w, h);
    const e = edge < 0.06 ? (0.06 - edge) * 6 : 0;
    id.data[i] = tone[0] * (0.9 + n * 0.12) - e * 90;
    id.data[i + 1] = tone[1] * (0.9 + n * 0.12) - e * 100;
    id.data[i + 2] = tone[2] * (0.9 + n * 0.12) - e * 120;
    id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}
function simpleMat(c, rough = 0.9) {
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return new THREE2.MeshStandardMaterial({ map: t, roughness: rough });
}
function heightMarks(name) {
  const w = 128, h = 1024;
  const c = cv(w, h), x = c.getContext("2d");
  x.clearRect(0, 0, w, h);
  x.font = '13px "Comic Sans MS", "Segoe Print", cursive';
  const yAt = (m) => h - m / 2.1 * h;
  const yours = [[0.86, "age 3"], [0.95, "4"], [1.03, "5"], [1.1, "6"], [1.16, "7"], [1.22, "8"], [1.29, "9"]];
  for (const [m, l] of yours) {
    const y = yAt(m);
    x.strokeStyle = "rgba(40,40,50,.75)";
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(6, y);
    x.lineTo(58, y + (rand() - 0.5) * 2);
    x.stroke();
    x.fillStyle = "rgba(40,40,60,.7)";
    x.fillText(`${name.toUpperCase()} ${l}`, 4, y - 3);
  }
  const theirs = [0.84, 0.93, 1.02, 1.09, 1.17, 1.23, 1.31, 1.38, 1.45, 1.52, 1.58, 1.63, 1.68, 1.72];
  theirs.forEach((m, i) => {
    const y = yAt(m);
    x.strokeStyle = "rgba(60,40,40,.7)";
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(66, y);
    x.lineTo(122, y);
    x.stroke();
    x.fillStyle = "rgba(70,40,40,.65)";
    x.fillText(i === theirs.length - 1 ? "last yr" : "?", 98, y - 3);
  });
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return new THREE2.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
}
function familyPhoto() {
  const w = 384, h = 288;
  const c = cv(w, h), x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#7d6a50");
  g.addColorStop(1, "#3e3222");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.filter = "blur(3px)";
  const fig = (cx, top, hw, col) => {
    x.fillStyle = col;
    x.beginPath();
    x.ellipse(cx, top + hw * 0.9, hw * 0.7, hw * 0.85, 0, 0, 7);
    x.fill();
    x.beginPath();
    x.moveTo(cx - hw * 1.6, h);
    x.quadraticCurveTo(cx - hw * 1.5, top + hw * 2.2, cx, top + hw * 2);
    x.quadraticCurveTo(cx + hw * 1.5, top + hw * 2.2, cx + hw * 1.6, h);
    x.fill();
  };
  fig(110, 40, 30, "#d9c3a0");
  fig(270, 30, 32, "#cdb798");
  fig(160, 130, 22, "#e2cfac");
  fig(225, 128, 22, "#e0ccaa");
  x.filter = "none";
  x.strokeStyle = "rgba(245,240,225,.9)";
  x.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    x.beginPath();
    x.moveTo(205 + rand() * 40, 135 + rand() * 10);
    x.lineTo(205 + rand() * 40, 165 + rand() * 18);
    x.stroke();
  }
  const id = x.getImageData(0, 0, w, h);
  for (let i = 0; i < id.data.length; i += 4) {
    const l = id.data[i] * 0.3 + id.data[i + 1] * 0.59 + id.data[i + 2] * 0.11;
    const n = (rand() - 0.5) * 26;
    id.data[i] = l * 1.05 + 20 + n;
    id.data[i + 1] = l * 0.9 + 8 + n;
    id.data[i + 2] = l * 0.7 + n;
  }
  x.putImageData(id, 0, 0);
  x.strokeStyle = "#efe6d2";
  x.lineWidth = 14;
  x.strokeRect(0, 0, w, h);
  return simpleMat(c, 0.35);
}
function crayonDrawing(name) {
  const w = 512, h = 384;
  const c = paperBase(w, h, [236, 232, 220]);
  const x = c.getContext("2d");
  const scrib = (col, fn) => {
    x.strokeStyle = col;
    x.lineWidth = 3;
    x.lineCap = "round";
    for (let k = 0; k < 2; k++) {
      x.beginPath();
      fn((a, b) => [a + (rand() - 0.5) * 3, b + (rand() - 0.5) * 3]);
      x.stroke();
    }
  };
  scrib("#c23a2a", (j) => {
    const p = j(60, 200);
    x.moveTo(...p);
    x.lineTo(...j(130, 130));
    x.lineTo(...j(200, 200));
    x.lineTo(...j(60, 200));
    x.moveTo(...j(75, 200));
    x.lineTo(...j(75, 300));
    x.lineTo(...j(185, 300));
    x.lineTo(...j(185, 200));
  });
  scrib("#e3b52a", (j) => {
    x.arc(440, 60, 30, 0, 7);
  });
  const person = (cx, s, col, label) => {
    scrib(col, (j) => {
      x.moveTo(cx + 16 * s, 230);
      x.arc(cx, 230, 16 * s, 0, 7);
      x.moveTo(...j(cx, 230 + 16 * s));
      x.lineTo(...j(cx, 290));
      x.moveTo(...j(cx - 22 * s, 255));
      x.lineTo(...j(cx + 22 * s, 255));
      x.moveTo(...j(cx, 290));
      x.lineTo(...j(cx - 14 * s, 330));
      x.moveTo(...j(cx, 290));
      x.lineTo(...j(cx + 14 * s, 330));
    });
    x.fillStyle = col;
    x.font = '18px "Comic Sans MS", cursive';
    x.fillText(label, cx - 20, 355);
  };
  person(250, 1.2, "#2a5bc2", "MOM");
  person(320, 1.3, "#2a8a3a", "DAD");
  person(385, 0.9, "#8a2ac2", name.toUpperCase().slice(0, 8));
  x.strokeStyle = "#111";
  x.lineWidth = 4;
  for (let i = 0; i < 70; i++) {
    x.beginPath();
    x.moveTo(450 + (rand() - 0.5) * 36, 215 + rand() * 120);
    x.lineTo(450 + (rand() - 0.5) * 36, 215 + rand() * 120);
    x.stroke();
  }
  x.fillStyle = "#111";
  x.font = '18px "Comic Sans MS", cursive';
  x.fillText("ME", 435, 355);
  return simpleMat(c, 0.95);
}
function nurseryScrawl(name) {
  const w = 1024, h = 512;
  const c = cv(w, h), x = c.getContext("2d");
  x.clearRect(0, 0, w, h);
  const N = name.toUpperCase();
  for (let i = 0; i < 46; i++) {
    x.save();
    x.translate(rand() * w, 40 + rand() * (h - 60));
    x.rotate((rand() - 0.5) * 0.5);
    x.font = `${18 + rand() * 30}px "Comic Sans MS", "Segoe Print", cursive`;
    x.fillStyle = `rgba(${120 + rand() * 60},${10 + rand() * 20},${10 + rand() * 20},${0.55 + rand() * 0.35})`;
    x.fillText(i % 9 === 4 ? "MINE NOW" : N, 0, 0);
    x.restore();
  }
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return new THREE2.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
}
function notePaper(lines) {
  const w = 512, h = 512;
  const c = paperBase(w, h, [238, 232, 210]);
  const x = c.getContext("2d");
  x.strokeStyle = "rgba(80,120,170,.35)";
  for (let y = 80; y < h; y += 32) {
    x.beginPath();
    x.moveTo(20, y);
    x.lineTo(w - 20, y);
    x.stroke();
  }
  x.fillStyle = "rgba(30,30,60,.85)";
  x.font = '24px "Segoe Print","Bradley Hand",cursive';
  lines.forEach((l, i) => x.fillText(l, 36, 74 + i * 32));
  return simpleMat(c, 0.95);
}
function calendar() {
  const w = 256, h = 360;
  const c = paperBase(w, h, [240, 236, 226]);
  const x = c.getContext("2d");
  x.fillStyle = "#7a2020";
  x.font = "bold 28px Georgia";
  x.fillText("OCTOBER", 60, 160);
  x.fillStyle = "#555";
  x.font = "12px Georgia";
  for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
    const d = r * 7 + k + 1;
    if (d > 31) continue;
    x.strokeStyle = "#bbb";
    x.strokeRect(14 + k * 33, 180 + r * 34, 33, 34);
    x.fillText(String(d), 18 + k * 33, 193 + r * 34);
  }
  x.strokeStyle = "#b02020";
  x.lineWidth = 3;
  x.beginPath();
  x.arc(14 + 3 * 33 + 16, 180 + 2 * 34 + 17, 16, 0, 7);
  x.stroke();
  x.fillStyle = "#6a8aa0";
  x.fillRect(14, 14, w - 28, 120);
  x.fillStyle = "#4a6a50";
  x.beginPath();
  x.moveTo(14, 134);
  x.lineTo(80, 60);
  x.lineTo(150, 134);
  x.fill();
  return simpleMat(c, 0.9);
}
function nightBackdrop() {
  const w = 1024, h = 512;
  const c = cv(w, h), x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0d1420");
  g.addColorStop(0.6, "#1b2433");
  g.addColorStop(1, "#0a0d12");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  for (let layer = 0; layer < 3; layer++) {
    x.fillStyle = ["#151c27", "#0f141c", "#080a0e"][layer];
    for (let i = 0; i < 14; i++) {
      const tx = rand() * w, th = 180 + rand() * 260 + layer * 40, tw = 18 + rand() * 30;
      x.fillRect(tx, h - th, tw * 0.25, th);
      x.beginPath();
      x.moveTo(tx - tw * 2, h - th * 0.3);
      x.lineTo(tx + tw * 0.12, h - th - 30);
      x.lineTo(tx + tw * 2.2, h - th * 0.3);
      x.fill();
    }
  }
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function rainStreaks() {
  const w = 256, h = 512;
  const c = cv(w, h), x = c.getContext("2d");
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) {
    const px = rand() * w, py = rand() * h, l = 6 + rand() * 40;
    const g = x.createLinearGradient(0, py, 0, py + l);
    g.addColorStop(0, "rgba(200,210,230,0)");
    g.addColorStop(1, `rgba(200,215,235,${0.25 + rand() * 0.35})`);
    x.strokeStyle = g;
    x.lineWidth = 1 + rand() * 1.5;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + (rand() - 0.5) * 3, py + l);
    x.stroke();
    x.fillStyle = "rgba(220,230,245,.45)";
    x.beginPath();
    x.arc(px, py + l, 1.4 + rand(), 0, 7);
    x.fill();
  }
  const t = new THREE2.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE2.RepeatWrapping;
  return t;
}
function flashlightCookie() {
  const s = 256;
  const c = cv(s), x = c.getContext("2d");
  x.fillStyle = "#000";
  x.fillRect(0, 0, s, s);
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.2, "#f2eee4");
  g.addColorStop(0.28, "#d0cbbf");
  g.addColorStop(0.34, "#dcd7cb");
  g.addColorStop(0.6, "#7a766c");
  g.addColorStop(0.85, "#2e2c28");
  g.addColorStop(1, "#000");
  x.fillStyle = g;
  x.beginPath();
  x.arc(s / 2, s / 2, s / 2, 0, 7);
  x.fill();
  x.globalCompositeOperation = "multiply";
  x.filter = "blur(3px)";
  for (let i = 0; i < 4; i++) {
    x.strokeStyle = `rgba(200,200,200,${0.25 + rand() * 0.2})`;
    x.lineWidth = 2 + rand() * 4;
    x.beginPath();
    x.arc(s / 2 + rand() * 4, s / 2 + rand() * 4, 20 + rand() * 100, 0, 7);
    x.stroke();
  }
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function otherFace() {
  const s = 256;
  const c = cv(s), x = c.getContext("2d");
  x.fillStyle = "#d9d2c4";
  x.fillRect(0, 0, s, s);
  for (let i = 0; i < 4e3; i++) {
    x.fillStyle = `rgba(${150 + rand() * 60},${130 + rand() * 50},${120 + rand() * 40},0.08)`;
    x.fillRect(rand() * s, rand() * s, 3, 3);
  }
  const eye = (ex) => {
    const g = x.createRadialGradient(ex, 110, 2, ex, 110, 34);
    g.addColorStop(0, "#000");
    g.addColorStop(0.5, "#050302");
    g.addColorStop(1, "rgba(60,40,40,0)");
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(ex, 112, 30, 36, 0, 0, 7);
    x.fill();
  };
  eye(88);
  eye(168);
  x.fillStyle = "rgba(10,5,5,.9)";
  x.beginPath();
  x.ellipse(128, 190, 22, 9, 0, 0, 7);
  x.fill();
  x.strokeStyle = "rgba(120,60,70,.35)";
  x.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    x.beginPath();
    let px = 128 + (rand() - 0.5) * 200, py = 128 + (rand() - 0.5) * 200;
    x.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      px += (rand() - 0.5) * 30;
      py += (rand() - 0.5) * 30;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  return t;
}
function alphaMat(c, opts = {}) {
  const t = new THREE2.CanvasTexture(c);
  t.colorSpace = THREE2.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return new THREE2.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: opts.rough ?? 0.9, polygonOffset: true, polygonOffsetFactor: -4, side: opts.side ?? THREE2.FrontSide, alphaTest: opts.alphaTest ?? 0 });
}
function cobweb() {
  const s = 512;
  const c = cv(s), x = c.getContext("2d");
  x.clearRect(0, 0, s, s);
  const spokes = 11;
  const ang = [];
  for (let i = 0; i < spokes; i++) ang.push(i / (spokes - 1) * Math.PI / 2 + (rand() - 0.5) * 0.08);
  x.strokeStyle = "rgba(225,225,220,0.55)";
  x.lineWidth = 1.1;
  for (const a of ang) {
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(Math.cos(a) * s * (0.8 + rand() * 0.25), Math.sin(a) * s * (0.8 + rand() * 0.25));
    x.stroke();
  }
  x.strokeStyle = "rgba(225,225,220,0.4)";
  x.lineWidth = 0.8;
  for (let r = 30; r < s * 0.85; r += 14 + rand() * 10) {
    x.beginPath();
    ang.forEach((a, i) => {
      const rr2 = r * (1 + (rand() - 0.5) * 0.08);
      const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2;
      if (i) x.quadraticCurveTo(Math.cos(a - 0.07) * rr2 * 0.95, Math.sin(a - 0.07) * rr2 * 0.95, px, py);
      else x.moveTo(px, py);
    });
    x.stroke();
  }
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(200,195,185,${0.2 + rand() * 0.4})`;
    x.beginPath();
    x.arc(rand() * s * 0.7, rand() * s * 0.7, 1 + rand() * 3, 0, 7);
    x.fill();
  }
  for (let i = 0; i < 8; i++) {
    x.strokeStyle = "rgba(220,220,215,0.35)";
    x.beginPath();
    const a = rand() * Math.PI / 2, r = rand() * s * 0.6;
    x.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    x.quadraticCurveTo(Math.cos(a) * r + 20, Math.sin(a) * r + 60, Math.cos(a) * r + rand() * 30, Math.sin(a) * r + 90 + rand() * 60);
    x.stroke();
  }
  return alphaMat(c, { side: THREE2.DoubleSide, rough: 1 });
}
function footprint() {
  const w = 128, h = 256;
  const c = cv(w, h), x = c.getContext("2d");
  x.clearRect(0, 0, w, h);
  x.filter = "blur(3px)";
  x.fillStyle = "rgba(20,14,8,0.55)";
  x.beginPath();
  x.ellipse(64, 150, 34, 70, 0.05, 0, 7);
  x.fill();
  x.beginPath();
  x.ellipse(60, 218, 26, 30, 0, 0, 7);
  x.fill();
  const toes = [[40, 64, 13], [62, 56, 11], [80, 60, 10], [94, 70, 9], [104, 84, 8]];
  for (const [tx, ty, r] of toes) {
    x.beginPath();
    x.ellipse(tx, ty, r, r * 1.2, 0, 0, 7);
    x.fill();
  }
  x.filter = "none";
  return alphaMat(c, { rough: 0.6 });
}
function fadeMark() {
  const w = 256, h = 256;
  const c = cv(w, h), x = c.getContext("2d");
  x.filter = "blur(4px)";
  x.fillStyle = "rgba(255,248,225,0.28)";
  x.fillRect(14, 14, w - 28, h - 28);
  x.filter = "none";
  x.fillStyle = "rgba(60,50,40,0.5)";
  x.beginPath();
  x.arc(w / 2, 6, 3, 0, 7);
  x.fill();
  return alphaMat(c);
}
function leaf() {
  const s = 128;
  const c = cv(s), x = c.getContext("2d");
  x.clearRect(0, 0, s, s);
  x.fillStyle = `rgb(${90 + rand() * 50},${55 + rand() * 25},${25})`;
  x.beginPath();
  x.moveTo(64, 6);
  x.quadraticCurveTo(120, 50, 64, 122);
  x.quadraticCurveTo(8, 50, 64, 6);
  x.fill();
  x.strokeStyle = "rgba(40,25,10,.7)";
  x.lineWidth = 2;
  x.beginPath();
  x.moveTo(64, 10);
  x.lineTo(64, 124);
  x.stroke();
  for (let i = 0; i < 6; i++) {
    x.beginPath();
    x.moveTo(64, 30 + i * 14);
    x.lineTo(36 + rand() * 6, 20 + i * 14);
    x.moveTo(64, 30 + i * 14);
    x.lineTo(92 - rand() * 6, 20 + i * 14);
    x.stroke();
  }
  return alphaMat(c, { side: THREE2.DoubleSide, alphaTest: 0.5 });
}
function envelope(lines) {
  const w = 256, h = 160;
  const c = paperBase(w, h, [222, 214, 192]);
  const x = c.getContext("2d");
  x.fillStyle = "rgba(40,40,60,.8)";
  x.font = "15px Georgia";
  lines.forEach((l, i) => x.fillText(l, 70, 80 + i * 18));
  x.fillStyle = "#7a2a2a";
  x.fillRect(w - 50, 14, 32, 38);
  x.strokeStyle = "rgba(30,30,30,.5)";
  x.beginPath();
  x.arc(w - 60, 40, 18, 0, 7);
  x.stroke();
  return simpleMat(c, 0.9);
}
function poster() {
  const w = 384, h = 512;
  const c = cv(w, h), x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0c1630");
  g.addColorStop(1, "#1d2e5a");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < 300; i++) {
    x.fillStyle = `rgba(255,255,240,${rand()})`;
    x.fillRect(rand() * w, rand() * h, 1.5, 1.5);
  }
  const pg = x.createRadialGradient(150, 250, 10, 180, 280, 120);
  pg.addColorStop(0, "#e0a060");
  pg.addColorStop(1, "#6a3010");
  x.fillStyle = pg;
  x.beginPath();
  x.arc(180, 280, 110, 0, 7);
  x.fill();
  x.strokeStyle = "rgba(230,200,160,.8)";
  x.lineWidth = 6;
  x.beginPath();
  x.ellipse(180, 280, 180, 40, -0.25, 0, 7);
  x.stroke();
  x.fillStyle = "#f0e0b0";
  x.font = "bold 44px Georgia";
  x.textAlign = "center";
  x.fillText("THE PLANETS", w / 2, 70);
  const id = x.getImageData(0, 0, w, h);
  for (let i = 0; i < id.data.length; i += 4) {
    const px = i / 4 % w, py = i / 4 / w | 0;
    const f = 0.55 + fbm(px / w * 4, py / h * 4, 4, 4, 3) * 0.35;
    id.data[i] = id.data[i] * f + 60 * (1 - f);
    id.data[i + 1] = id.data[i + 1] * f + 55 * (1 - f);
    id.data[i + 2] = id.data[i + 2] * f + 40 * (1 - f);
  }
  x.putImageData(id, 0, 0);
  return simpleMat(c, 0.7);
}
function painting() {
  const w = 512, h = 384;
  const c = cv(w, h), x = c.getContext("2d");
  const sky = x.createLinearGradient(0, 0, 0, h * 0.55);
  sky.addColorStop(0, "#3a3e48");
  sky.addColorStop(1, "#a88a62");
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h * 0.55);
  x.fillStyle = "#2a3428";
  x.beginPath();
  x.moveTo(0, h * 0.55);
  for (let i = 0; i <= 20; i++) x.lineTo(i / 20 * w, h * 0.42 + Math.sin(i * 1.7) * 18 + rand() * 12);
  x.lineTo(w, h * 0.55);
  x.fill();
  const wt = x.createLinearGradient(0, h * 0.55, 0, h);
  wt.addColorStop(0, "#6a5a44");
  wt.addColorStop(1, "#1c2220");
  x.fillStyle = wt;
  x.fillRect(0, h * 0.55, w, h * 0.45);
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = `rgba(${rand() * 60 + 120},${rand() * 50 + 100},${rand() * 40 + 70},0.08)`;
    x.fillRect(rand() * w, rand() * h, 6 + rand() * 10, 2 + rand() * 3);
  }
  x.fillStyle = "#121410";
  x.fillRect(318, h * 0.5 - 14, 3, 14);
  x.beginPath();
  x.arc(319.5, h * 0.5 - 16, 2.2, 0, 7);
  x.fill();
  x.strokeStyle = "rgba(20,15,10,.25)";
  x.lineWidth = 0.6;
  for (let i = 0; i < 120; i++) {
    let px = rand() * w, py = rand() * h;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 4; k++) {
      px += (rand() - 0.5) * 30;
      py += (rand() - 0.5) * 30;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  return simpleMat(c, 0.55);
}
function curtainFabric(rgb, seed) {
  srand(seed);
  const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = fbm(u * 4, v * 16, 4, 16, 4), f = noise(u * 128, v * 128, 128, 128);
    const k = 0.75 + n * 0.3 + f * 0.05;
    o[0] = rgb[0] * k;
    o[1] = rgb[1] * k;
    o[2] = rgb[2] * k;
    o[3] = 0.5 + f * 0.08;
    o[4] = 0.92;
  });
  age(p, { yellow: 0.2, stains: 1, bottomDirt: 0.5, seed });
  const m = pbr(p, { normal: 1 });
  m.side = THREE2.DoubleSide;
  return m;
}
function towel(rgb) {
  const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const n = noise(u * 160, v * 160, 160, 160), st = v > 0.82 && v < 0.88 ? 0.7 : 1;
    o[0] = rgb[0] * (0.8 + n * 0.3) * st;
    o[1] = rgb[1] * (0.8 + n * 0.3) * st;
    o[2] = rgb[2] * (0.8 + n * 0.3) * st;
    o[3] = 0.4 + n * 0.4;
    o[4] = 1;
  });
  age(p, { yellow: 0.3, stains: 1, bottomDirt: 0.3, seed: 77, mold: 0.4 });
  const m = pbr(p, { normal: 3 });
  m.side = THREE2.DoubleSide;
  return m;
}
function ticking() {
  const W = 256;
  const p = paint(W, W, (u, v, x, y, o) => {
    const s = x % 32 < 5 ? 0.62 : 1;
    const n = fbm(u * 6, v * 6, 6, 6, 3), f = noise(u * 128, v * 128, 128, 128);
    const k = s * (0.85 + n * 0.2 + f * 0.05);
    o[0] = 214 * k;
    o[1] = 206 * k * (s < 1 ? 0.95 : 1);
    o[2] = 188 * k * (s < 1 ? 1.15 : 1);
    o[3] = 0.5 + f * 0.1 + (x % 32 < 5 ? 0.05 : 0);
    o[4] = 0.95;
  });
  age(p, { yellow: 0.5, stains: 1, bottomDirt: 0, seed: 88 });
  return pbr(p, { normal: 1.5 });
}

// src/details.js
import * as THREE3 from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
var PI = Math.PI;
var FACE = { "+z": 0, "-z": PI, "+x": PI / 2, "-x": -PI / 2 };
function addDetails(h) {
  const M = h.M, S = h.scene;
  const plastic = new THREE3.MeshStandardMaterial({ color: 14275003, roughness: 0.45 });
  const frosted = new THREE3.MeshPhysicalMaterial({ color: 15920868, roughness: 0.55, transmission: 0, transparent: true, opacity: 0.82, clearcoat: 0.5 });
  const glassClear = new THREE3.MeshPhysicalMaterial({ color: 13161680, roughness: 0.08, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false });
  const ceramicBlue = new THREE3.MeshPhysicalMaterial({ color: 7309992, roughness: 0.3, clearcoat: 0.6 });
  const ceramicCream = new THREE3.MeshPhysicalMaterial({ color: 15129796, roughness: 0.3, clearcoat: 0.6 });
  const rubber = new THREE3.MeshStandardMaterial({ color: 1710102, roughness: 0.8 });
  const grp = (x, y, z, ry = 0) => {
    const g = new THREE3.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    S.add(g);
    return g;
  };
  const m = (geo, mat2, x, y, z, parent, cast = true) => h.mesh(geo, mat2, x, y, z, { parent, cast });
  const plate = (x, y, z, face, kind = "switch") => {
    const g = grp(x, y, z, FACE[face]);
    m(new RoundedBoxGeometry(0.075, kind === "switch" ? 0.118 : 0.075, 7e-3, 2, 3e-3), plastic, 0, 0, 35e-4, g);
    if (kind === "switch") {
      m(new RoundedBoxGeometry(0.014, 0.026, 0.012, 2, 4e-3), plastic, 0, 4e-3, 0.012, g).rotation.x = -0.25;
    } else for (const dy of [-0.016, 0.016]) {
      m(new THREE3.BoxGeometry(4e-3, 0.012, 2e-3), M.black, -8e-3, dy, 75e-4, g);
      m(new THREE3.BoxGeometry(4e-3, 0.012, 2e-3), M.black, 8e-3, dy, 75e-4, g);
    }
    for (const dy of kind === "switch" ? [-0.045, 0.045] : [0]) m(new THREE3.CylinderGeometry(3e-3, 3e-3, 2e-3, 8), M.brass, 0, dy, 75e-4, g).rotation.x = PI / 2;
  };
  [
    [2.32, 1.2, 4.93, "-z"],
    [5.07, 1.2, 1.7, "+x"],
    [8.45, 1.2, 5.07, "+z"],
    [1.33, 1.2, 6.93, "-z"],
    [5.88, 1.2, 6.93, "-z"],
    [12.12, 1.2, 6.93, "-z"],
    [13.93, 1.2, 5.35, "-x"],
    [2.62, 1.2, 7.07, "+z"],
    [7.12, 1.2, 7.07, "+z"],
    [10.88, 1.2, 7.07, "+z"],
    [-0.07, 1.2, 6.68, "-x"]
  ].forEach((p) => plate(...p));
  [
    [1, 0.3, 4.93, "-z"],
    [3.4, 1.05, 0.07, "+z"],
    [5.07, 0.3, 0.8, "+x"],
    [11, 0.3, 0.07, "+z"],
    [6.9, 0.3, 4.93, "-z"],
    [3, 0.3, 6.93, "-z"],
    [9, 0.3, 5.07, "+z"],
    [3.93, 0.3, 8.2, "-x"],
    [4.07, 0.3, 11.75, "+x"],
    [8.93, 0.3, 10, "-x"],
    [13.93, 0.3, 10.5, "-x"],
    [-3.93, 0.3, 7.4, "+x"]
  ].forEach((p) => plate(...p, "outlet"));
  const dome = (x, z) => {
    m(new THREE3.CylinderGeometry(0.16, 0.16, 0.02, 28), M.brass, x, 2.69, z);
    const d = m(new THREE3.SphereGeometry(0.17, 28, 12, 0, PI * 2, PI / 2, PI / 2), frosted, x, 2.68, z);
    d.scale.y = 0.5;
    m(new THREE3.SphereGeometry(0.035, 12, 10), new THREE3.MeshStandardMaterial({ color: 14210248, roughness: 0.2, transparent: true, opacity: 0.6 }), x, 2.62, z);
    for (let i = 0; i < 6; i++) m(new THREE3.SphereGeometry(6e-3, 6, 4), M.black, x + (Math.random() - 0.5) * 0.12, 2.6, z + (Math.random() - 0.5) * 0.12, null, false);
  };
  const pendant = (x, z, drop = 0.6, shade = M.lampshade) => {
    m(new THREE3.CylinderGeometry(0.05, 0.05, 0.03, 16), M.brass, x, 2.685, z);
    m(new THREE3.CylinderGeometry(4e-3, 4e-3, drop), M.black, x, 2.7 - drop / 2, z);
    m(new THREE3.CylinderGeometry(0.07, 0.24, 0.22, 28, 1, true), shade, x, 2.7 - drop - 0.08, z);
    m(new THREE3.SphereGeometry(0.04, 12, 10), new THREE3.MeshStandardMaterial({ color: 13617336, roughness: 0.25 }), x, 2.7 - drop - 0.1, z);
  };
  dome(2.5, 2.5);
  dome(3.5, 6);
  dome(10.5, 6);
  dome(2, 9.6);
  dome(6.5, 9.6);
  pendant(-2, 6, 0.45);
  pendant(9.6, 2.5, 0.75);
  pendant(11.5, 9.6, 0.5);
  m(new THREE3.CylinderGeometry(0.06, 0.065, 0.035, 24), plastic, 7.2, 2.68, 6);
  const cols = { kitchen: [200, 180, 110], living: [110, 30, 34], child: [70, 96, 140], parents: [70, 92, 70], nursery: [210, 190, 140] };
  const cmats = {};
  let seed = 300;
  for (const w of h.windows) {
    const room = h.roomAt(w.o.c * (w.W.along === "x" ? 1 : 0) + (w.W.along === "x" ? 0 : w.W.fixed + w.W.inward * 0.3), w.W.along === "x" ? w.W.fixed + w.W.inward * 0.3 : w.o.c);
    if (!cols[room]) continue;
    cmats[room] = cmats[room] || curtainFabric(cols[room], seed++);
    const inward = w.W.inward, along = w.W.along;
    const face = along === "x" ? inward > 0 ? "+z" : "-z" : inward > 0 ? "+x" : "-x";
    const off = w.W.fixed + inward * 0.13;
    const g = along === "x" ? grp(w.o.c, 0, off, FACE[face]) : grp(off, 0, w.o.c, FACE[face]);
    const rodY = w.top + 0.14, len = w.o.w + 0.6;
    m(new THREE3.CylinderGeometry(0.011, 0.011, len, 10), M.brass, 0, rodY, 0, g).rotation.z = PI / 2;
    for (const s of [-1, 1]) {
      m(new THREE3.SphereGeometry(0.022, 12, 10), M.brass, s * len / 2, rodY, 0, g);
      m(new THREE3.BoxGeometry(0.02, 0.06, 0.13), M.brass, s * (len / 2 - 0.06), rodY + 0.02, -0.065, g);
    }
    const floorLength = room === "living" || room === "parents";
    const hgt = floorLength ? rodY - 0.02 : rodY - w.sill + 0.12;
    for (const s of [-1, 1]) {
      const pw = 0.42 + Math.random() * 0.1, segX = 40, segY = 24;
      const geo = new THREE3.PlaneGeometry(pw, hgt, segX, segY);
      const p = geo.attributes.position;
      const torn = room === "living" && s > 0 && w.o.c > 10;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), v = (y + hgt / 2) / hgt;
        const fold = Math.sin(x * 52 + s) * (0.022 + (1 - v) * 0.018) + Math.sin(x * 17 + seed) * 0.01;
        const flare = (1 - v) * (1 - v) * 0.08 * Math.sign(x * s + 1e-4) * 0.5;
        let yy = y, zz = fold + 0.03;
        if (torn) {
          const k = Math.max(0, (x + pw / 2) / pw);
          yy -= k * k * 0.25 * v;
          zz += k * 0.05;
        }
        p.setXYZ(i, x + flare, yy, zz);
      }
      geo.computeVertexNormals();
      const c = new THREE3.Mesh(geo, cmats[room]);
      c.position.set(s * (w.o.w / 2 + 0.05), rodY - hgt / 2 - 0.02, 0);
      c.castShadow = true;
      c.receiveShadow = true;
      g.add(c);
      for (let k = 0; k < 7; k++) m(new THREE3.TorusGeometry(0.018, 3e-3, 6, 12), M.brass, s * (w.o.w / 2 + 0.05) - pw / 2 + k * pw / 6, rodY, 0, g, false);
    }
  }
  const web = cobweb();
  const corner = (cx, cz, dx, dz, L = 0.55) => {
    const C = new THREE3.Vector3(cx, 2.69, cz), A = C.clone().add(new THREE3.Vector3(dx * L, -0.03, 0)), B = C.clone().add(new THREE3.Vector3(0, -0.03, dz * L)), D = C.clone().add(new THREE3.Vector3(dx * 0.04, -L * 0.85, dz * 0.04));
    const mid = C.clone().add(new THREE3.Vector3(dx * L * 0.5, -L * 0.35, dz * L * 0.5));
    const pos = [C, A, mid, C, mid, D, C, D, mid, C, mid, B].flatMap((v) => [v.x, v.y, v.z]);
    const uv = [0, 1, 1, 1, 0.9, 0.2, 0, 1, 0.9, 0.2, 0, 0, 0, 1, 0, 0, 0.9, 0.2, 0, 1, 0.9, 0.2, 1, 1];
    const g = new THREE3.BufferGeometry();
    g.setAttribute("position", new THREE3.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE3.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const mm = new THREE3.Mesh(g, web);
    S.add(mm);
  };
  const rooms = [[0, 0, 5, 5], [5, 0, 14, 5], [0, 5, 14, 7], [0, 7, 4, 12], [4, 7, 9, 12], [9, 7, 14, 12], [-4, 4, 0, 8]];
  for (const [x0, z0, x1, z1] of rooms) {
    const c = [[x0 + 0.08, z0 + 0.08, 1, 1], [x1 - 0.08, z0 + 0.08, -1, 1], [x0 + 0.08, z1 - 0.08, 1, -1], [x1 - 0.08, z1 - 0.08, -1, -1]];
    c.forEach((k, i) => {
      if (Math.random() < 0.7 || x0 === -4) corner(k[0], k[1], k[2], k[3], 0.4 + Math.random() * 0.4);
    });
  }
  const fp = footprint();
  const path = [[0.12, 6.05], [3, 6.2], [6.45, 6.25], [6.55, 7.4], [6, 8.6], [5.35, 9.7]];
  let side = 1;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let d = 0; d < len; d += 0.27) {
      const px = ax + dx * d - dz * 0.06 * side, pz = az + dz * d + dx * 0.06 * side;
      const g = grp(px, 75e-4, pz, Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.15);
      const f = new THREE3.Mesh(new THREE3.PlaneGeometry(0.085, 0.17), fp);
      f.rotation.x = -PI / 2;
      f.scale.x = side;
      f.renderOrder = 2;
      g.add(f);
      side = -side;
    }
  }
  const fm = fadeMark();
  [[10, 1.6, 6.928, "-z", 0.36, 0.28], [6.25, 1.7, 0.072, "+z", 0.4, 0.5], [9.072, 1.6, 8.2, "+x", 0.3, 0.4], [4.072, 1.7, 8, "+x", 0.25, 0.32], [-2.6, 1.9, 4.072, "+z", 0.3, 0.3]].forEach(([x, y, z, f, w, hh]) => {
    const p = new THREE3.Mesh(new THREE3.PlaneGeometry(w, hh), fm);
    p.position.set(x, y, z);
    p.rotation.y = FACE[f];
    S.add(p);
  });
  for (let x = 0.12; x < 3.9; x += 0.62) m(new THREE3.SphereGeometry(0.014, 10, 8), M.brass, x + 0.51, 0.74, 0.69, null, false);
  for (const [a, b] of [[0.1, 0.85], [0.9, 1.67], [3.33, 3.97]]) m(new THREE3.SphereGeometry(0.014, 10, 8), M.brass, b - 0.06, 1.58, 0.45, null, false);
  for (let i = 0; i < 4; i++) {
    const p = m(new THREE3.CylinderGeometry(0.12, 0.09, 0.02, 28), ceramicCream, 2.42 + i * 0.02, 0.73 + i * 0.022, 0.37, null);
    p.rotation.z = 0.35;
    p.rotation.x = 0.1;
  }
  const mug = (x, y, z, mat2, ry = 0) => {
    const g = grp(x, y, z, ry);
    m(new THREE3.CylinderGeometry(0.042, 0.038, 0.095, 20, 1, true), mat2, 0, 0.0475, 0, g).material.side = THREE3.DoubleSide;
    m(new THREE3.CircleGeometry(0.038, 20), mat2, 0, 3e-3, 0, g).rotation.x = -PI / 2;
    m(new THREE3.TorusGeometry(0.025, 7e-3, 8, 14, PI), mat2, 0.045, 0.05, 0, g).rotation.z = -PI / 2;
    return g;
  };
  mug(1.3, 0.9, 0.35, ceramicBlue, 0.4);
  mug(1.45, 0.9, 0.5, ceramicCream, 2);
  mug(3.6, 0.9, 0.3, ceramicBlue, 1);
  for (let i = 0; i < 4; i++) {
    const x = 3.35 + i * 0.13;
    m(new THREE3.CylinderGeometry(0.045, 0.045, 0.16 + i % 2 * 0.05, 20), glassClear, x, 0.98 + i % 2 * 0.025, 0.2);
    m(new THREE3.CylinderGeometry(0.046, 0.046, 0.025, 20), M.brass, x, 1.07 + i % 2 * 0.05, 0.2);
    m(new THREE3.CylinderGeometry(0.04, 0.04, 0.08, 16), new THREE3.MeshStandardMaterial({ color: [5913120, 9075280, 3811866, 10127984][i], roughness: 1 }), x, 0.945, 0.2);
  }
  const kg = grp(0.38, 0.94, 1.55);
  const kp = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    kp.push(new THREE3.Vector2(1e-3 + Math.sin(t * PI * 0.92) * 0.1 + (t < 0.2 ? t * 0.1 : 0), t * 0.2));
  }
  m(new THREE3.LatheGeometry(kp, 28), M.steel, 0, 0, 0, kg);
  const sp = m(new THREE3.CylinderGeometry(8e-3, 0.016, 0.12, 10), M.steel, 0.1, 0.1, 0, kg);
  sp.rotation.z = -0.9;
  m(new THREE3.TorusGeometry(0.07, 0.01, 8, 20, PI), rubber, 0, 0.2, 0, kg);
  h.box(1.9, 0.9, 0.12, 2.05, 0.915, 0.42, M.oak);
  const kn = grp(0.9, 0.905, 0.45, 0.4);
  m(new THREE3.BoxGeometry(0.2, 2e-3, 0.025), M.steel, 0.1, 0, 0, kn);
  m(new THREE3.BoxGeometry(0.1, 0.018, 0.022), M.dark, -0.05, 8e-3, 0, kn);
  h.box(0.2, 1.35, 0.08, 1.6, 1.36, 0.1, M.steel);
  for (let i = 0; i < 5; i++) {
    const x = 0.35 + i * 0.27;
    m(new THREE3.CylinderGeometry(4e-3, 4e-3, 0.25), M.steel, x, 1.22, 0.11);
    m(i % 2 ? new THREE3.SphereGeometry(0.03, 12, 8, 0, PI * 2, 0, PI / 2) : new THREE3.BoxGeometry(0.05, 0.07, 4e-3), M.steel, x, 1.08, 0.11).rotation.x = i % 2 ? PI : 0;
  }
  const bowl = m(new THREE3.SphereGeometry(0.08, 24, 12, 0, PI * 2, PI / 2, PI / 2), ceramicCream, 2, 0.84, 2.8);
  bowl.material = bowl.material.clone();
  bowl.material.side = THREE3.DoubleSide;
  m(new THREE3.BoxGeometry(0.16, 4e-3, 0.014), M.steel, 2.05, 0.82, 2.8).rotation.z = 0.5;
  const np = new THREE3.Mesh(new THREE3.PlaneGeometry(0.4, 0.3), envelope(["EVENING POST", "Search continues", "for missing child"]));
  np.rotation.x = -PI / 2;
  np.rotation.z = 0.3;
  np.position.set(2.75, 0.762, 3);
  S.add(np);
  const ck = grp(4.92, 2, 3.9, -PI / 2);
  m(new THREE3.CylinderGeometry(0.16, 0.16, 0.04, 40), M.dark, 0, 0, 0.02, ck).rotation.x = PI / 2;
  const cf = new THREE3.Mesh(new THREE3.CircleGeometry(0.14, 40), new THREE3.MeshStandardMaterial({ color: 15261900, roughness: 0.6 }));
  cf.position.z = 0.041;
  ck.add(cf);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2;
    m(new THREE3.BoxGeometry(6e-3, 0.02, 2e-3), M.black, Math.sin(a) * 0.12, Math.cos(a) * 0.12, 0.043, ck, false).rotation.z = -a;
  }
  const hand = (len, a) => {
    const g = new THREE3.Group();
    g.position.z = 0.045;
    g.rotation.z = -a;
    ck.add(g);
    m(new THREE3.BoxGeometry(6e-3, len, 2e-3), M.black, 0, len / 2, 0, g, false);
  };
  hand(0.07, 3.3 / 12 * PI * 2);
  hand(0.11, 17 / 60 * PI * 2);
  const tw = new THREE3.PlaneGeometry(0.28, 0.36, 8, 10);
  const tp = tw.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getY(i) * 20) * 6e-3);
  tw.computeVertexNormals();
  const towelK = new THREE3.Mesh(tw, towel([180, 160, 120]));
  towelK.position.set(0.76, 0.52, 1.38);
  towelK.rotation.y = PI / 2;
  S.add(towelK);
  const ft = grp(13.2, 0, 3.75);
  m(new THREE3.CylinderGeometry(0.1, 0.12, 0.02, 16), M.black, 0, 0.01, 0, ft);
  m(new THREE3.CylinderGeometry(8e-3, 8e-3, 0.72), M.black, 0, 0.36, 0, ft);
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * PI * 2;
    const t = m(new THREE3.CylinderGeometry(6e-3, 6e-3, 0.65), M.black, Math.cos(a) * 0.05, 0.38, Math.sin(a) * 0.05, ft);
    t.rotation.z = Math.cos(a) * 0.06;
    m(new THREE3.SphereGeometry(0.014, 8, 6), M.brass, Math.cos(a) * 0.05, 0.72, Math.sin(a) * 0.05, ft);
  }
  h.frame(9.4, 1.62, 0.085, 0.66, 0.5, 0, painting(), M.brass);
  h.box(11.25, 0.55, 4.2, 11.65, 0.58, 4.6, M.dark);
  for (const [x, z] of [[11.28, 4.23], [11.62, 4.23], [11.28, 4.57], [11.62, 4.57]]) h.box(x - 0.015, 0, z - 0.015, x + 0.015, 0.55, z + 0.015, M.dark);
  h.collide(11.25, 4.2, 11.65, 4.6);
  m(new THREE3.CylinderGeometry(0.05, 0.07, 0.25, 16), ceramicBlue, 11.45, 0.705, 4.4);
  m(new THREE3.CylinderGeometry(0.1, 0.17, 0.22, 24, 1, true), M.lampshade, 11.45, 0.94, 4.4);
  for (let i = 0; i < 7; i++) {
    const b = m(new RoundedBoxGeometry(0.16, 0.03 + Math.random() * 0.02, 0.23, 1, 4e-3), h.bookMat(new THREE3.Color().setHSL(Math.random(), 0.3, 0.2)), 12.2 + Math.random() * 0.9, 0.02 + (i > 4 ? 0.035 : 0), 4.15 + Math.random() * 0.25);
    b.rotation.y = Math.random() * PI;
  }
  const paperM = envelope([""]);
  for (let i = 0; i < 9; i++) h.box(8 - 0.2, i * 0.012, 3.85, 8 + 0.2, i * 0.012 + 0.011, 4.15, paperM);
  const plasterM = new THREE3.MeshStandardMaterial({ color: 13617336, roughness: 1 });
  for (let i = 0; i < 14; i++) {
    const c = m(new THREE3.DodecahedronGeometry(0.015 + Math.random() * 0.04, 0), plasterM, 7.2 + Math.random() * 0.6, 0.01, 2 + Math.random() * 0.5);
    c.scale.y = 0.4;
    c.rotation.set(Math.random(), Math.random(), 0);
  }
  const leafMs = [leaf(), leaf(), leaf()];
  for (let i = 0; i < 30; i++) {
    const l = new THREE3.Mesh(new THREE3.PlaneGeometry(0.07, 0.07), leafMs[i % 3]);
    l.rotation.set(-PI / 2 + (Math.random() - 0.5) * 0.4, 0, Math.random() * PI * 2);
    l.position.set(13.1 + Math.random() * 0.8, 8e-3 + Math.random() * 5e-3, 5.4 + Math.random() * 1.3);
    S.add(l);
  }
  const mat = new THREE3.Mesh(new THREE3.PlaneGeometry(0.8, 0.5), fabric(55, [90, 70, 50]));
  mat.rotation.x = -PI / 2;
  mat.rotation.z = PI / 2;
  mat.position.set(13.55, 6e-3, 6);
  mat.receiveShadow = true;
  S.add(mat);
  const env = [["Current Resident", "14 Alder Lane"], [h.name, "14 Alder Lane"], ["FINAL NOTICE", "Current Resident"]];
  env.forEach((e, i) => {
    const p = new THREE3.Mesh(new THREE3.PlaneGeometry(0.24, 0.15), envelope(e));
    p.rotation.x = -PI / 2;
    p.rotation.z = Math.random() * 0.8;
    p.position.set(13.5 + (Math.random() - 0.5) * 0.3, 0.01 + i * 2e-3, 5.9 + (Math.random() - 0.5) * 0.3);
    S.add(p);
  });
  m(new RoundedBoxGeometry(0.09, 0.12, 0.03, 2, 0.01), plastic, 7.3, 1.5, 5.085);
  const us = grp(13.72, 0, 5.32);
  m(new THREE3.CylinderGeometry(0.1, 0.1, 0.5, 20, 1, true), M.brass, 0, 0.25, 0, us).material.side = THREE3.DoubleSide;
  const umb = m(new THREE3.ConeGeometry(0.05, 0.75, 8), fabric(56, [30, 30, 36]), 0.02, 0.55, 0, us);
  umb.rotation.z = 0.08;
  m(new THREE3.TorusGeometry(0.03, 6e-3, 6, 12, PI), M.dark, 0.04, 0.96, 0, us);
  h.box(3.9, 1.08, 8.4, 3.93, 1.1, 9.3, M.steel);
  const tg = new THREE3.PlaneGeometry(0.5, 0.9, 10, 30);
  const tgp = tg.attributes.position;
  for (let i = 0; i < tgp.count; i++) {
    const y = tgp.getY(i);
    const ang = y > 0 ? 0 : 0;
    const z = y > 0.25 ? -(y - 0.25) * 1 : 0;
    tgp.setXYZ(i, tgp.getX(i), y > 0.25 ? 0.25 - Math.max(0, y - 0.25) * 0 : y, z + Math.sin(tgp.getX(i) * 18) * 4e-3);
  }
  tg.computeVertexNormals();
  const towelB = new THREE3.Mesh(tg, towel([150, 170, 160]));
  towelB.position.set(3.86, 0.83, 8.85);
  towelB.rotation.y = -PI / 2;
  towelB.castShadow = true;
  S.add(towelB);
  m(new THREE3.CylinderGeometry(0.03, 0.026, 0.1, 16), glassClear, 0.32, 0.93, 8.93);
  for (const [dx, c, l] of [[-8e-3, 3832528, 0.17], [0.01, 13650554, 0.15]]) {
    const b = m(new THREE3.CylinderGeometry(4e-3, 4e-3, l, 6), new THREE3.MeshStandardMaterial({ color: c, roughness: 0.4 }), 0.32 + dx, 0.98, 8.93);
    b.rotation.z = dx * 18;
  }
  m(new RoundedBoxGeometry(0.08, 0.025, 0.055, 2, 0.01), new THREE3.MeshStandardMaterial({ color: 14207144, roughness: 0.5 }), 0.3, 0.9, 8.5);
  const bm = new THREE3.Mesh(new THREE3.PlaneGeometry(0.8, 0.5), towel([120, 140, 130]));
  bm.rotation.x = -PI / 2;
  bm.position.set(0.95, 6e-3, 10.85);
  bm.receiveShadow = true;
  S.add(bm);
  m(new THREE3.CylinderGeometry(0.055, 0.055, 0.1, 20), new THREE3.MeshStandardMaterial({ color: 15262422, roughness: 1 }), 3.88, 0.7, 11.1).rotation.x = PI / 2;
  h.box(3.2, 1.45, 11.75, 3.75, 1.47, 11.93, M.porcelain);
  for (let i = 0; i < 4; i++) m(new THREE3.CylinderGeometry(0.025, 0.025, 0.12 + Math.random() * 0.08, 12), new THREE3.MeshPhysicalMaterial({ color: [9071162, 3824250, 14540253, 6961722][i], roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.8 }), 3.28 + i * 0.13, 1.53, 11.84);
  h.box(8.4, 0, 9.8, 8.93, 1.6, 11.05, M.paintBlue);
  h.collide(8.4, 9.8, 8.93, 11.05);
  h.box(8.39, 0.05, 10.42, 8.4, 1.55, 10.43, M.black);
  for (const z of [10.25, 10.6]) m(new THREE3.SphereGeometry(0.015, 10, 8), M.brass, 8.38, 0.95, z);
  h.frame(8, 1.55, 7.085, 0.42, 0.56, 0, poster(), M.paint).children[0].visible = false;
  const rr2 = new THREE3.Mesh(new THREE3.CircleGeometry(0.85, 48), rug(93));
  rr2.rotation.x = -PI / 2;
  rr2.position.set(6.7, 5e-3, 9.6);
  rr2.receiveShadow = true;
  S.add(rr2);
  h.floorZones.unshift({ x0: 5.9, z0: 8.8, x1: 7.5, z1: 10.4, surface: "rug" });
  const shoe = (x, z, ry, mat2) => {
    const g = grp(x, 0, z, ry);
    m(new RoundedBoxGeometry(0.065, 0.05, 0.16, 2, 0.02), mat2, 0, 0.025, 0, g);
    m(new RoundedBoxGeometry(0.06, 0.012, 0.165, 2, 5e-3), rubber, 0, 6e-3, 0, g);
  };
  const sm = new THREE3.MeshStandardMaterial({ color: 4860442, roughness: 0.5 });
  shoe(5.35, 11.6, 0.1, sm);
  shoe(5.45, 11.62, 0.05, sm);
  shoe(5.7, 11.58, -0.1, sm);
  shoe(5.8, 11.6, -0.05, sm);
  for (let i = 0; i < 4; i++) h.box(8.5, 0.74 + i * 0.03, 8.15, 8.75, 0.77 + i * 0.03, 8.5, h.bookMat(new THREE3.Color().setHSL(Math.random(), 0.5, 0.3)));
  m(new THREE3.CylinderGeometry(0.06, 0.07, 0.02, 16), M.steel, 8.7, 0.75, 9);
  const arm = m(new THREE3.CylinderGeometry(8e-3, 8e-3, 0.35), M.steel, 8.7, 0.92, 9);
  arm.rotation.x = 0.3;
  m(new THREE3.ConeGeometry(0.07, 0.1, 16, 1, true), M.steel, 8.7, 1.07, 8.92).rotation.x = 2.2;
  const pr = new THREE3.Mesh(new THREE3.PlaneGeometry(2.6, 2), rug(94));
  pr.rotation.x = -PI / 2;
  pr.position.set(12.4, 5e-3, 8.8);
  pr.receiveShadow = true;
  S.add(pr);
  h.chair(10.9, 10.7, PI * 0.8);
  const cl = new THREE3.PlaneGeometry(0.5, 0.8, 10, 16);
  const clp = cl.attributes.position;
  for (let i = 0; i < clp.count; i++) clp.setZ(i, Math.sin(clp.getX(i) * 14) * 0.02 + Math.cos(clp.getY(i) * 8) * 0.01);
  cl.computeVertexNormals();
  const cloth = new THREE3.Mesh(cl, fabric(57, [60, 60, 80]));
  cloth.position.set(10.85, 0.75, 10.55);
  cloth.rotation.set(-0.4, PI * 0.8, 0);
  cloth.castShadow = true;
  S.add(cloth);
  shoe(13.1, 10.6, 1.2, new THREE3.MeshStandardMaterial({ color: 1710618, roughness: 0.3 }));
  shoe(13.25, 10.7, 1.4, new THREE3.MeshStandardMaterial({ color: 1710618, roughness: 0.3 }));
  const wp = h.frame(9.35, 1.13, 9.4, 0.18, 0.24, PI / 2, familyPhoto(), M.brass);
  wp.rotation.x = 0;
  wp.rotateX(-0.2);
  for (let i = 0; i < 6; i++) {
    const p = new THREE3.Mesh(new THREE3.PlaneGeometry(0.21, 0.29), paperM);
    p.rotation.x = -PI / 2;
    p.rotation.z = Math.random() * 6;
    p.position.set(10 + Math.random() * 1.5, 7e-3 + i * 1e-3, 9 + Math.random() * 1.5);
    S.add(p);
  }
  const doll = grp(-1.1, 0.04, 7.35, 0.7);
  const dskin = new THREE3.MeshStandardMaterial({ color: 15258816, roughness: 0.5 }), ddress = fabric(58, [180, 190, 210]);
  m(new THREE3.SphereGeometry(0.055, 16, 12), dskin, 0, 0, -0.16, doll);
  m(new THREE3.CapsuleGeometry(0.045, 0.12, 4, 10), ddress, 0, 0, 0, doll).rotation.x = PI / 2;
  for (const s of [-1, 1]) {
    m(new THREE3.CapsuleGeometry(0.014, 0.08, 4, 8), dskin, s * 0.06, 0, -0.04, doll).rotation.set(PI / 2, 0, s * 0.5);
    m(new THREE3.CapsuleGeometry(0.017, 0.1, 4, 8), dskin, s * 0.025, 0, 0.14, doll).rotation.x = PI / 2;
  }
  m(new THREE3.SphereGeometry(0.058, 16, 12, 0, PI * 2, 0, PI * 0.6), new THREE3.MeshStandardMaterial({ color: 3810324, roughness: 0.8 }), 0, 0.01, -0.165, doll).rotation.x = -PI / 2;
  const mb = grp(-3.82, 0.91, 6.25, PI / 2);
  m(new RoundedBoxGeometry(0.14, 0.07, 0.1, 2, 0.01), M.oak, 0, 0.035, 0, mb);
  const lid = m(new RoundedBoxGeometry(0.14, 0.015, 0.1, 2, 5e-3), M.oak, 0, 0.075, -0.045, mb);
  lid.rotation.x = -1.2;
  lid.position.set(0, 0.11, -0.07);
  m(new THREE3.CylinderGeometry(4e-3, 4e-3, 0.06), M.brass, 0.085, 0.035, 0, mb).rotation.z = PI / 2;
  const bl = h.name.toUpperCase().slice(0, 3);
  for (let i = 0; i < bl.length; i++) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d");
    x.fillStyle = ["#c84a3a", "#3a6ac8", "#d8b030"][i % 3];
    x.fillRect(0, 0, 64, 64);
    x.fillStyle = "#f4ecd8";
    x.font = "bold 44px Georgia";
    x.textAlign = "center";
    x.fillText(bl[i], 32, 48);
    const t = new THREE3.CanvasTexture(c);
    t.colorSpace = THREE3.SRGBColorSpace;
    const b = m(new RoundedBoxGeometry(0.07, 0.07, 0.07, 2, 6e-3), new THREE3.MeshStandardMaterial({ map: t, roughness: 0.6 }), -2.3 + i * 0.085, 0.035, 5.6);
    b.rotation.y = PI + (Math.random() - 0.5) * 0.2;
  }
}

// src/house.js
var CEIL = 2.7;
var WT = 0.07;
function projectUV(g, su, sv = su, oy = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.setXY(i, x * su, -z * su);
    else if (ax >= az) uv.setXY(i, z * su, (y + oy) * sv);
    else uv.setXY(i, x * su, (y + oy) * sv);
  }
  uv.needsUpdate = true;
  return g;
}
var House = class {
  constructor(scene, name) {
    this.scene = scene;
    this.name = name;
    this.colliders = [];
    this.interactables = [];
    this.doors = [];
    this.windows = [];
    this.statics = /* @__PURE__ */ new Map();
    this.present = [];
    this.past = [];
    this.refs = {};
    this.floorZones = [];
    this.makeMaterials();
    this.build();
    this.flush();
  }
  makeMaterials() {
    const M = this.M = {};
    M.wood = woodFloor(3);
    M.hall = wallpaper("hall", 5);
    M.living = wallpaper("living", 6);
    M.child = wallpaper("child", 7);
    M.nursery = wallpaper("nursery", 8);
    M.parents = wallpaper("parents", 9);
    M.kitchenW = wallpaper("kitchen", 10);
    M.ceil = plaster(11);
    M.vinyl = vinyl(21);
    M.tile = tiles(31);
    M.sheet = fabric(41);
    M.sheet.side = THREE4.DoubleSide;
    for (const k of ["map", "normalMap", "roughnessMap"]) M.sheet[k].repeat.set(3, 3);
    M.dark = darkWood(51);
    M.oak = darkWood(52, [120, 82, 50]);
    M.paint = paintedWood(61);
    M.paintGreen = paintedWood(62, [120, 140, 118]);
    M.paintBlue = paintedWood(63, [130, 150, 175]);
    M.box = cardboard(71);
    M.brick = brick(81);
    M.rug = rug(91);
    M.runner = rug(92);
    M.steel = metal([170, 170, 172], 101, 0.35);
    M.brass = metal([180, 140, 70], 102, 0.3);
    M.porcelain = porcelain();
    M.mattress = ticking();
    M.blanket = fabric(44, [120, 60, 60]);
    M.blanketBlue = fabric(45, [70, 90, 130]);
    M.counter = new THREE4.MeshStandardMaterial({ color: 13616813, roughness: 0.4 });
    M.black = new THREE4.MeshStandardMaterial({ color: 723465, roughness: 0.9 });
    M.glass = new THREE4.MeshPhysicalMaterial({ color: 10465472, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE4.DoubleSide });
    M.screen = new THREE4.MeshPhysicalMaterial({ color: 922128, roughness: 0.15, clearcoat: 1 });
    M.lampshade = new THREE4.MeshStandardMaterial({ color: 14207136, roughness: 0.9, side: THREE4.DoubleSide, transparent: true, opacity: 0.95 });
  }
  // ---------- static geometry helpers ----------
  addStatic(geo, mat, { su = 1, sv, oy = 0, project = true } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    if (project) projectUV(g, su, sv ?? su, oy);
    if (!this.statics.has(mat)) this.statics.set(mat, []);
    this.statics.get(mat).push(g);
  }
  box(x0, y0, z0, x1, y1, z1, mat, opt) {
    const g = new THREE4.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.addStatic(g, mat, opt);
  }
  rbox(cx, cy, cz, sx, sy, sz, mat, r = 0.02, opt) {
    const g = new RoundedBoxGeometry2(sx, sy, sz, 2, r).translate(cx, cy, cz);
    this.addStatic(g, mat, opt);
  }
  collide(x0, z0, x1, z1) {
    this.colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), on: true });
    return this.colliders[this.colliders.length - 1];
  }
  flush() {
    for (const [mat, list] of this.statics) {
      const g = mergeGeometries(list, false);
      const m = new THREE4.Mesh(g, mat);
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this.statics.clear();
  }
  mesh(geo, mat, x, y, z, { cast = true, parent } = {}) {
    const m = new THREE4.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    (parent || this.scene).add(m);
    return m;
  }
  interact(obj, def) {
    obj.traverse((o) => {
      if (o.isMesh) o.userData.ia = def;
    });
    this.interactables.push(obj);
    return def;
  }
  // ---------- rooms ----------
  // openings: { n:[{c,w,type,sill,top}], s:[], e:[], w:[] }  c = absolute coordinate along that wall
  room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings = {}, surface = "wood", wsu = 1 / 1.35, wsv = 1 / CEIL) {
    this.floorZones.push({ x0, z0, x1, z1, surface, name });
    const fl = new THREE4.BoxGeometry(x1 - x0, 0.05, z1 - z0).translate((x0 + x1) / 2, -0.025, (z0 + z1) / 2);
    this.addStatic(fl, floorMat, { su: 1 / floorScale });
    this.box(x0, CEIL, z0, x1, CEIL + 0.08, z1, this.M.ceil, { su: 0.5 });
    const walls = {
      n: { a0: x0, a1: x1, fixed: z0, inward: 1, along: "x" },
      s: { a0: x0, a1: x1, fixed: z1, inward: -1, along: "x" },
      w: { a0: z0, a1: z1, fixed: x0, inward: 1, along: "z" },
      e: { a0: z0, a1: z1, fixed: x1, inward: -1, along: "z" }
    };
    for (const side in walls) {
      const W = walls[side];
      const ops = (openings[side] || []).slice().sort((a2, b) => a2.c - b.c);
      const f0 = W.fixed, f1 = W.fixed + W.inward * WT;
      const seg = (a0, a1, y0, y1, collide) => {
        if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3) return;
        if (W.along === "x") {
          this.box(a0, y0, Math.min(f0, f1), a1, y1, Math.max(f0, f1), wallMat, { su: wsu, sv: wsv });
          if (collide) this.collide(a0, f0, a1, f1);
        } else {
          this.box(Math.min(f0, f1), y0, a0, Math.max(f0, f1), y1, a1, wallMat, { su: wsu, sv: wsv });
          if (collide) this.collide(f0, a0, f1, a1);
        }
      };
      const trim = (a0, a1, y0, y1, depth) => {
        if (a1 - a0 < 0.01) return;
        const i0 = f1, i1 = f1 + W.inward * depth;
        if (W.along === "x") this.box(a0, y0, Math.min(i0, i1), a1, y1, Math.max(i0, i1), this.M.paint, { su: 1 });
        else this.box(Math.min(i0, i1), y0, a0, Math.max(i0, i1), y1, a1, this.M.paint, { su: 1 });
      };
      let a = W.a0;
      const baseRuns = [];
      for (const o of ops) {
        const b0 = o.c - o.w / 2, b1 = o.c + o.w / 2;
        seg(a, b0, 0, CEIL, true);
        baseRuns.push([a, b0]);
        const top = o.top ?? 2.1;
        if (o.type === "door") {
          seg(b0, b1, top, CEIL, false);
        } else {
          const sill = o.sill ?? 0.9;
          seg(b0, b1, 0, sill, true);
          seg(b0, b1, top, CEIL, false);
          baseRuns.push([b0, b1]);
          this.window(W, o, f0, sill, top);
        }
        const cw = 0.075, cd = 0.022;
        trim(b0 - cw, b0, 0, top + cw, cd);
        trim(b1, b1 + cw, 0, top + cw, cd);
        trim(b0 - cw, b1 + cw, top, top + cw, cd);
        if (W.along === "x") {
          this.box(b0, 0, Math.min(f0, f1), b0 + 0.02, top, Math.max(f0, f1), this.M.paint);
          this.box(b1 - 0.02, 0, Math.min(f0, f1), b1, top, Math.max(f0, f1), this.M.paint);
        } else {
          this.box(Math.min(f0, f1), 0, b0, Math.max(f0, f1), top, b0 + 0.02, this.M.paint);
          this.box(Math.min(f0, f1), 0, b1 - 0.02, Math.max(f0, f1), top, b1, this.M.paint);
        }
        a = b1;
      }
      seg(a, W.a1, 0, CEIL, true);
      baseRuns.push([a, W.a1]);
      for (const [r0, r1] of baseRuns) trim(r0, r1, 0, 0.13, 0.018);
      trim(W.a0, W.a1, CEIL - 0.09, CEIL, 0.03);
    }
  }
  window(W, o, f0, sill, top) {
    this.windows.push({ W, o, sill, top });
    const M = this.M, b0 = o.c - o.w / 2, b1 = o.c + o.w / 2, mid = W.fixed;
    const g = new THREE4.Group();
    this.scene.add(g);
    const along = W.along === "x";
    const place = (m, a, y, d, sa, sy, sd) => {
      if (along) {
        m.position.set(a, y, d);
        m.scale.set(sa, sy, sd);
      } else {
        m.position.set(d, y, a);
        m.scale.set(sd, sy, sa);
      }
    };
    const unit = new THREE4.BoxGeometry(1, 1, 1);
    const fr = (a, y, sa, sy, depth = 0.09) => {
      const m = new THREE4.Mesh(unit, M.paint);
      place(m, a, y, mid, sa, sy, depth);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    fr(b0 + 0.03, (sill + top) / 2, 0.06, top - sill);
    fr(b1 - 0.03, (sill + top) / 2, 0.06, top - sill);
    fr(o.c, top - 0.03, o.w, 0.06);
    fr(o.c, sill + 0.03, o.w, 0.06);
    fr(o.c, (sill + top) / 2, o.w, 0.04, 0.05);
    fr(o.c, (sill + top) / 2, 0.035, top - sill, 0.05);
    const sb = new THREE4.Mesh(unit, M.paint);
    place(sb, o.c, sill - 0.015, mid + W.inward * 0.11, o.w + 0.2, 0.03, 0.16);
    sb.receiveShadow = true;
    g.add(sb);
    const pane = (mat, off) => {
      const m = new THREE4.Mesh(new THREE4.PlaneGeometry(o.w - 0.1, top - sill - 0.1), mat);
      const d = mid + W.inward * off, y = (sill + top) / 2;
      if (along) m.position.set(o.c, y, d);
      else {
        m.position.set(d, y, o.c);
        m.rotation.y = Math.PI / 2;
      }
      g.add(m);
      return m;
    };
    pane(M.glass, 0);
    pane(this.rainMat || (this.rainMat = new THREE4.MeshBasicMaterial({ map: rainStreaks(), transparent: true, opacity: 0.3, depthWrite: false, color: 10135739, side: THREE4.DoubleSide })), 4e-3);
  }
  // ---------- doors ----------
  door({ x, z, axis, w = 0.86, hinge = -1, swing = 1, open = 0, locked = false, mat, label = "door", onLocked }) {
    const M = this.M;
    const pivot = new THREE4.Group();
    const hingeA = (axis === "x" ? x : z) + hinge * (w / 2);
    if (axis === "x") pivot.position.set(hingeA, 0, z);
    else pivot.position.set(x, 0, hingeA);
    let base;
    if (axis === "x") base = hinge < 0 ? 0 : Math.PI;
    else base = hinge < 0 ? -Math.PI / 2 : Math.PI / 2;
    const leaf2 = new THREE4.Group();
    pivot.add(leaf2);
    const pw = w - 0.03, ph = 2.06;
    const panel = this.mesh(new RoundedBoxGeometry2(pw, ph, 0.042, 2, 8e-3), mat || M.paint, pw / 2 + 0.012, ph / 2 + 0.01, 0, { parent: leaf2 });
    for (const s of [-1, 1]) for (const [py, phh] of [[0.55, 0.75], [1.5, 0.85]]) {
      const rp = this.mesh(new RoundedBoxGeometry2(pw * 0.36, phh, 0.012, 2, 4e-3), mat || M.paint, 0, py, s * 0.024, { parent: leaf2 });
      rp.position.x = pw / 2 + 0.012 - pw * 0.21;
      const rp2 = rp.clone();
      rp2.position.x = pw / 2 + 0.012 + pw * 0.21;
      leaf2.add(rp2);
    }
    for (const s of [-1, 1]) {
      const k = this.mesh(new THREE4.SphereGeometry(0.028, 16, 12), M.brass, pw - 0.06, 1, s * 0.055, { parent: leaf2 });
      const st = this.mesh(new THREE4.CylinderGeometry(8e-3, 8e-3, 0.05), M.brass, pw - 0.06, 1, s * 0.03, { parent: leaf2 });
      st.rotation.x = Math.PI / 2;
    }
    this.scene.add(pivot);
    const col = axis === "x" ? this.collide(x - w / 2, z - 0.06, x + w / 2, z + 0.06) : this.collide(x - 0.06, z - w / 2, x + 0.06, z + w / 2);
    const d = { pivot, base, swing, amt: open, target: open, locked, col, label, w, onLocked, pos: new THREE4.Vector3(axis === "x" ? x : x, 1, axis === "x" ? z : z), slam: false };
    d.update = (dt) => {
      const sp = d.slam ? 6 : 1.4;
      d.amt += Math.sign(d.target - d.amt) * Math.min(Math.abs(d.target - d.amt), dt * sp);
      pivot.rotation.y = base + swing * d.amt * 1.55;
      col.on = d.amt < 0.08;
    };
    d.update(0);
    this.interact(leaf2, {
      prompt: () => d.locked ? `Try the ${label}` : d.target > 0.5 ? "Close" : "Open",
      act: (game2) => {
        if (d.locked) {
          game2.sound.click(d.pos);
          game2.sound.creak(d.pos, 0.3, 0.25);
          if (d.onLocked) d.onLocked(game2);
          return;
        }
        d.slam = false;
        d.target = d.target > 0.5 ? 0 : 1;
        game2.sound.door(d.pos, d.target > 0.5);
      }
    });
    this.doors.push(d);
    return d;
  }
  // ---------- soft furnishings ----------
  // A dust sheet draped over a shape given by heightFn(lx, lz) -> top height (0 outside footprint)
  drape(cx, cz, w, d, heightFn, rotY = 0, seed = 1) {
    const hang = 1, seg = 56;
    const geo = new THREE4.PlaneGeometry(w + hang * 2, d + hang * 2, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const hw = w / 2, hd = d / 2;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), z = p.getZ(i);
      const cxl = Math.max(-hw, Math.min(hw, x)), czl = Math.max(-hd, Math.min(hd, z));
      const out = Math.hypot(x - cxl, z - czl);
      const top = heightFn(cxl, czl);
      const wr = Math.sin(x * 9 + seed) * Math.sin(z * 7 + seed * 2) * 0.012 + Math.sin((x + z) * 23 + seed) * 4e-3;
      let y;
      if (out < 1e-4) y = top + 0.012 + wr;
      else {
        const fall = Math.min(out, top);
        y = Math.max(6e-3, top - fall) + 0.01;
        const spread = 0.03 + Math.max(0, out - top) * 0.6 + fall * 0.06;
        const ux = (x - cxl) / out, uz = (z - czl) / out;
        const ripple = 1 + Math.sin((x + z) * 11 + seed) * 0.12;
        x = cxl + ux * spread * ripple;
        z = czl + uz * spread * ripple;
        y += wr * 3 * (fall / (top + 0.01));
      }
      p.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    const m = new THREE4.Mesh(geo, this.M.sheet);
    m.position.set(cx, 0, cz);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    this.present.push(m);
    return m;
  }
  movingBoxes(x, z, n, rot = 0) {
    const g = new THREE4.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const s = 0.4 + Math.random() * 0.15;
      const m = this.mesh(new RoundedBoxGeometry2(s * 1.2, s * 0.8, s, 2, 0.01), this.M.box, (Math.random() - 0.5) * 0.08, y + s * 0.4, (Math.random() - 0.5) * 0.08, { parent: g });
      m.rotation.y = (Math.random() - 0.5) * 0.3;
      y += s * 0.8;
    }
    this.present.push(g);
    this.collide(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    return g;
  }
  frame(x, y, z, w, h, rotY, mat, frameMat) {
    const g = new THREE4.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.scene.add(g);
    this.mesh(new RoundedBoxGeometry2(w + 0.06, h + 0.06, 0.025, 2, 6e-3), frameMat || this.M.dark, 0, 0, 0, { parent: g });
    const pic = new THREE4.Mesh(new THREE4.PlaneGeometry(w, h), mat);
    pic.position.z = 0.0135;
    g.add(pic);
    const gl = new THREE4.Mesh(new THREE4.PlaneGeometry(w, h), new THREE4.MeshPhysicalMaterial({ color: 16777215, transparent: true, opacity: 0.06, roughness: 0.02, depthWrite: false }));
    gl.position.z = 0.016;
    g.add(gl);
    return g;
  }
  // =================================================================
  build() {
    const M = this.M;
    this.room("kitchen", 0, 0, 5, 5, M.kitchenW, M.vinyl, 1, {
      n: [{ c: 2.5, w: 1.2, type: "window" }],
      w: [{ c: 3.2, w: 1, type: "window" }],
      s: [{ c: 3, w: 0.9, type: "door" }],
      e: [{ c: 2.5, w: 1, type: "door" }]
    }, "vinyl");
    this.room("living", 5, 0, 14, 5, M.living, M.wood, 2, {
      n: [{ c: 7.5, w: 1.25, type: "window" }, { c: 11.3, w: 1.25, type: "window" }],
      w: [{ c: 2.5, w: 1, type: "door" }],
      s: [{ c: 9.5, w: 1.6, type: "door" }]
    });
    this.room("hall", 0, 5, 14, 7, M.hall, M.wood, 2, {
      n: [{ c: 3, w: 0.9, type: "door" }, { c: 9.5, w: 1.6, type: "door" }],
      s: [{ c: 2, w: 0.86, type: "door" }, { c: 6.5, w: 0.86, type: "door" }, { c: 11.5, w: 0.86, type: "door" }],
      w: [{ c: 6, w: 0.86, type: "door" }],
      e: [{ c: 6, w: 0.96, type: "door", top: 2.15 }]
    });
    this.room("bath", 0, 7, 4, 12, M.tile, M.tile, 0.6, { n: [{ c: 2, w: 0.86, type: "door" }], s: [{ c: 2.4, w: 0.7, type: "window", sill: 1.35, top: 2 }] }, "tile", 1 / 0.9, 1 / 0.9);
    this.room("child", 4, 7, 9, 12, M.child, M.wood, 2, { n: [{ c: 6.5, w: 0.86, type: "door" }], s: [{ c: 6.8, w: 1.2, type: "window" }] });
    this.room("parents", 9, 7, 14, 12, M.parents, M.wood, 2, { n: [{ c: 11.5, w: 0.86, type: "door" }], s: [{ c: 11, w: 1.2, type: "window" }], e: [{ c: 11, w: 0.9, type: "window" }] });
    this.room("nursery", -4, 4, 0, 8, M.nursery, M.wood, 2, { e: [{ c: 6, w: 0.86, type: "door" }], w: [{ c: 6, w: 0.9, type: "window" }] });
    this.kitchen();
    this.living();
    this.hall();
    this.bath();
    this.childRoom();
    this.parentsRoom();
    this.nursery();
    this.outside();
    addDetails(this);
    const D = this.refs;
    D.bathDoor = this.door({ x: 2, z: 7, axis: "x", hinge: -1, swing: -1, open: 0.55, label: "bathroom door" });
    D.childDoor = this.door({ x: 6.5, z: 7, axis: "x", hinge: 1, swing: 1, open: 0, label: "bedroom door" });
    D.parentsDoor = this.door({ x: 11.5, z: 7, axis: "x", hinge: -1, swing: -1, open: 0.8, label: "bedroom door" });
    D.nurseryDoor = this.door({
      x: 0,
      z: 6,
      axis: "z",
      hinge: -1,
      swing: -1,
      open: 0,
      locked: true,
      label: "small door",
      mat: M.paintGreen,
      onLocked: (g) => g.say(g.state.hasKey ? "" : g.state.noteRead ? "Locked. The realtor said the key might be in the main bedroom." : "Locked. You don't remember this door.")
    });
    D.frontDoor = this.door({
      x: 14,
      z: 6,
      axis: "z",
      w: 0.96,
      hinge: -1,
      swing: 1,
      open: 0,
      locked: true,
      label: "front door",
      mat: M.oak,
      onLocked: (g) => g.frontDoorLocked()
    });
  }
  kitchen() {
    const M = this.M;
    this.box(0.07, 0, 0.07, 4, 0.86, 0.66, M.paintGreen, { su: 1 });
    this.box(0.05, 0.86, 0.05, 4.05, 0.9, 0.7, M.counter);
    this.box(0.07, 0, 0.6, 4, 0.1, 0.62, M.black);
    for (let x = 0.12; x < 3.9; x += 0.62) {
      this.box(x, 0.14, 0.66, x + 0.58, 0.8, 0.68, M.paintGreen);
      this.box(x + 0.5, 0.6, 0.68, x + 0.52, 0.72, 0.7, M.steel);
    }
    this.collide(0.07, 0.07, 4.05, 0.7);
    this.box(2.1, 0.88, 0.15, 2.9, 0.905, 0.6, M.steel);
    this.box(2.18, 0.7, 0.2, 2.82, 0.89, 0.55, M.black);
    const fa = this.mesh(new THREE4.CylinderGeometry(0.015, 0.02, 0.3), M.steel, 2.5, 1.05, 0.15);
    const sp = this.mesh(new THREE4.CylinderGeometry(0.012, 0.012, 0.2), M.steel, 2.5, 1.19, 0.25);
    sp.rotation.x = Math.PI / 2;
    this.box(0.07, 1.45, 0.07, 1.7, 2.2, 0.42, M.paintGreen);
    this.box(3.3, 1.45, 0.07, 4, 2.2, 0.42, M.paintGreen);
    for (const [a, b] of [[0.1, 0.85], [0.9, 1.67], [3.33, 3.97]]) this.box(a, 1.48, 0.42, b, 2.17, 0.44, M.paintGreen);
    this.box(0.07, 0, 1, 0.72, 0.9, 1.75, M.porcelain);
    this.box(0.07, 0.9, 1, 0.72, 0.93, 1.75, M.black);
    for (const [zz, xx] of [[1.18, 0.25], [1.55, 0.25], [1.18, 0.52], [1.55, 0.52]]) this.mesh(new THREE4.CylinderGeometry(0.08, 0.08, 0.015, 20), M.steel, xx, 0.94, zz);
    this.box(0.72, 0.15, 1.05, 0.74, 0.7, 1.7, M.black);
    this.box(0.07, 0.9, 1, 0.15, 1.15, 1.75, M.porcelain);
    this.collide(0.07, 1, 0.75, 1.75);
    this.rbox(4.6, 0.9, 0.45, 0.68, 1.8, 0.7, M.fridge || (M.fridge = paintedWood(64, [226, 224, 214])), 0.06);
    this.box(4.25, 1.1, 0.8, 4.28, 1.5, 0.83, M.steel);
    this.collide(4.25, 0.08, 4.95, 0.82);
    const tx = 2.4, tz = 2.9;
    this.box(tx - 0.65, 0.72, tz - 0.42, tx + 0.65, 0.76, tz + 0.42, M.oak);
    for (const [dx, dz] of [[-0.6, -0.37], [0.6, -0.37], [-0.6, 0.37], [0.6, 0.37]]) this.box(tx + dx - 0.025, 0, tz + dz - 0.025, tx + dx + 0.025, 0.72, tz + dz + 0.025, M.oak);
    this.collide(tx - 0.65, tz - 0.42, tx + 0.65, tz + 0.42);
    this.chair(tx - 0.3, tz - 0.65, 0);
    this.chair(tx + 0.3, tz + 0.65, Math.PI);
    const fallen = this.chair(tx + 0.95, tz + 0.2, -Math.PI / 2, true);
    fallen.rotation.z = Math.PI / 2;
    fallen.position.y = 0.21;
    this.frame(1.2, 1.55, 4.925, 0.26, 0.36, Math.PI, calendar(), M.paint).children[0].visible = false;
    const hm = new THREE4.Mesh(new THREE4.PlaneGeometry(0.27, 2.1), heightMarks(this.name));
    hm.position.set(3.68, 1.05, 4.926);
    hm.rotation.y = Math.PI;
    this.scene.add(hm);
    this.refs.heightMarks = hm;
    for (let i = 0; i < 9; i++) this.rbox(0.13, 0.42, 2.85 + i * 0.08, 0.08, 0.6, 0.05, M.paint, 0.02);
    this.movingBoxes(3.9, 4.3, 2, 0.4);
  }
  chair(x, z, rot, free) {
    const M = this.M, g = new THREE4.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.mesh(new THREE4.BoxGeometry(0.42, 0.04, 0.42), M.oak, 0, 0.45, 0, { parent: g });
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) this.mesh(new THREE4.BoxGeometry(0.035, 0.45, 0.035), M.oak, dx, 0.225, dz, { parent: g });
    for (const dx of [-0.18, 0.18]) this.mesh(new THREE4.BoxGeometry(0.035, 0.5, 0.035), M.oak, dx, 0.7, -0.19, { parent: g });
    this.mesh(new THREE4.BoxGeometry(0.4, 0.12, 0.025), M.oak, 0, 0.88, -0.19, { parent: g });
    this.mesh(new THREE4.BoxGeometry(0.4, 0.06, 0.025), M.oak, 0, 0.68, -0.19, { parent: g });
    if (!free) this.collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
    return g;
  }
  living() {
    const M = this.M;
    this.box(13.45, 0, 1.5, 13.93, 1.18, 3.5, M.brick, { su: 1 / 1.2 });
    this.box(13.65, 1.18, 1.8, 13.93, CEIL, 3.2, M.brick, { su: 1 / 1.2 });
    this.box(13.5, 0.02, 2.05, 13.93, 0.8, 2.95, M.black);
    this.box(13.3, 1.18, 1.35, 13.95, 1.26, 3.65, M.dark);
    this.box(12.9, 0, 1.6, 13.45, 0.04, 3.4, new THREE4.MeshStandardMaterial({ color: 3814962, roughness: 0.7 }));
    const log = this.mesh(new THREE4.CylinderGeometry(0.06, 0.07, 0.6, 10), M.dark, 13.7, 0.1, 2.5);
    log.rotation.x = Math.PI / 2;
    this.collide(13.3, 1.5, 13.95, 3.5);
    const clock = this.mesh(new RoundedBoxGeometry2(0.22, 0.28, 0.1, 2, 0.02), M.dark, 13.6, 1.4, 1.75);
    const face = new THREE4.Mesh(new THREE4.CircleGeometry(0.07, 24), new THREE4.MeshStandardMaterial({ color: 15261640, roughness: 0.5 }));
    face.position.set(13.487, 1.43, 1.75);
    face.rotation.y = -Math.PI / 2;
    this.scene.add(face);
    for (const z of [3.2, 3.42]) {
      this.mesh(new THREE4.CylinderGeometry(0.03, 0.045, 0.16, 12), M.brass, 13.6, 1.34, z);
      this.mesh(new THREE4.CylinderGeometry(0.012, 0.012, 0.12, 8), new THREE4.MeshStandardMaterial({ color: 15261900 }), 13.6, 1.48, z);
    }
    const photo = this.frame(13.62, 1.42, 2.55, 0.32, 0.24, -Math.PI / 2, familyPhoto(), M.brass);
    photo.rotation.x = 0;
    photo.rotation.z = 0;
    photo.rotateX(-0.15);
    this.refs.photo = photo;
    const sofa = (lx, lz) => {
      const bw = 0.95, bl = 2.2;
      const ax = Math.abs(lz) > bl / 2 - 0.15;
      if (lx < -bw / 2 + 0.22) return 0.92;
      if (ax) return 0.65;
      return 0.48;
    };
    this.box(8.3, 0, 1.4, 9.25, 0.42, 3.6, M.dark);
    this.collide(8.3, 1.4, 9.3, 3.6);
    this.refs.sofaSheet = this.drape(8.78, 2.5, 0.95, 2.2, sofa, 0, 3);
    const past = new THREE4.Group();
    this.scene.add(past);
    this.past.push(past);
    const sofaMat = fabric(46, [120, 80, 60]);
    this.mesh(new RoundedBoxGeometry2(0.95, 0.46, 2.2, 3, 0.06), sofaMat, 8.78, 0.23, 2.5, { parent: past });
    this.mesh(new RoundedBoxGeometry2(0.22, 0.5, 2.2, 3, 0.06), sofaMat, 8.42, 0.7, 2.5, { parent: past });
    for (const z of [1.47, 3.53]) this.mesh(new RoundedBoxGeometry2(0.95, 0.24, 0.16, 3, 0.06), sofaMat, 8.78, 0.58, z, { parent: past });
    this.box(11.9, 0, 3.5, 12.7, 0.4, 4.3, M.dark);
    this.collide(11.85, 3.45, 12.75, 4.35);
    this.drape(12.3, 3.9, 0.8, 0.8, (lx, lz) => lz > 0.25 ? 0.95 : Math.abs(lx) > 0.28 ? 0.62 : 0.45, 0, 7);
    this.box(10, 0.4, 1.95, 11.1, 0.45, 3.05, M.dark);
    for (const [x, z] of [[10.05, 2], [11.05, 2], [10.05, 3], [11.05, 3]]) this.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.4, z + 0.025, M.dark);
    this.collide(10, 1.95, 11.1, 3.05);
    const rug2 = new THREE4.Mesh(new THREE4.PlaneGeometry(3.6, 2.7), M.rug);
    rug2.rotation.x = -Math.PI / 2;
    rug2.position.set(10.9, 4e-3, 2.5);
    rug2.receiveShadow = true;
    this.scene.add(rug2);
    this.floorZones.unshift({ x0: 9.1, z0: 1.15, x1: 12.7, z1: 3.85, surface: "rug" });
    this.box(5.07, 0, 3.55, 5.6, 0.55, 4.6, M.dark);
    this.collide(5.07, 3.5, 5.62, 4.62);
    this.rbox(5.36, 0.84, 4.07, 0.5, 0.56, 0.62, new THREE4.MeshStandardMaterial({ color: 2762274, roughness: 0.5 }), 0.03);
    const tvC = document.createElement("canvas");
    tvC.width = 128;
    tvC.height = 96;
    const tvT = new THREE4.CanvasTexture(tvC);
    tvT.colorSpace = THREE4.SRGBColorSpace;
    const tvMat = new THREE4.MeshPhysicalMaterial({ color: 922128, roughness: 0.12, clearcoat: 1, emissive: 16777215, emissiveMap: tvT, emissiveIntensity: 0 });
    const scr = new THREE4.Mesh(new THREE4.PlaneGeometry(0.42, 0.33), tvMat);
    scr.position.set(5.615, 0.86, 4.07);
    scr.rotation.y = Math.PI / 2;
    this.scene.add(scr);
    const tvLight = new THREE4.PointLight(11190527, 0, 5, 2);
    tvLight.position.set(5.9, 0.9, 4.07);
    this.scene.add(tvLight);
    this.refs.tv = { canvas: tvC, tex: tvT, mat: tvMat, light: tvLight, on: false, pos: new THREE4.Vector3(5.7, 0.9, 4.07) };
    this.box(12, 0, 4.6, 13.4, 2, 4.93, M.dark);
    this.collide(12, 4.55, 13.4, 4.93);
    for (let sh = 0; sh < 5; sh++) {
      const y = 0.08 + sh * 0.39;
      let x = 12.05;
      while (x < 13.3) {
        const bw = 0.025 + Math.random() * 0.04, bh = 0.22 + Math.random() * 0.1;
        if (Math.random() < 0.12) {
          x += 0.08;
          continue;
        }
        const c = new THREE4.Color().setHSL(Math.random(), 0.3, 0.12 + Math.random() * 0.15);
        const b = this.mesh(new THREE4.BoxGeometry(bw, bh, 0.2), this.bookMat(c), x + bw / 2, y + bh / 2, 4.71);
        b.rotation.z = Math.random() < 0.1 ? 0.2 : 0;
        x += bw + 3e-3;
      }
    }
    this.mesh(new THREE4.CylinderGeometry(0.14, 0.16, 0.03, 20), M.brass, 13.3, 0.015, 0.45);
    this.mesh(new THREE4.CylinderGeometry(0.012, 0.012, 1.5, 8), M.brass, 13.3, 0.76, 0.45);
    this.mesh(new THREE4.CylinderGeometry(0.15, 0.24, 0.28, 24, 1, true), M.lampshade, 13.3, 1.55, 0.45);
    this.movingBoxes(6.2, 0.6, 3, 0.2);
    this.movingBoxes(7, 4.4, 2, -0.3);
    const cakeG = new THREE4.Group();
    cakeG.position.set(10.55, 0.45, 2.5);
    this.scene.add(cakeG);
    this.past.push(cakeG);
    this.mesh(new THREE4.CylinderGeometry(0.16, 0.16, 0.12, 32), new THREE4.MeshStandardMaterial({ color: 15918808, roughness: 0.6 }), 0, 0.06, 0, { parent: cakeG });
    this.mesh(new THREE4.CylinderGeometry(0.22, 0.22, 0.01, 32), M.porcelain, 0, 5e-3, 0, { parent: cakeG });
    const flames = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      this.mesh(new THREE4.CylinderGeometry(5e-3, 5e-3, 0.06), new THREE4.MeshStandardMaterial({ color: i % 2 ? 8956671 : 16751018 }), Math.cos(a) * 0.1, 0.15, Math.sin(a) * 0.1, { parent: cakeG });
      const f = new THREE4.Mesh(new THREE4.SphereGeometry(8e-3, 8, 6), new THREE4.MeshBasicMaterial({ color: 16765056 }));
      f.scale.y = 2;
      f.position.set(Math.cos(a) * 0.1, 0.195, Math.sin(a) * 0.1);
      cakeG.add(f);
      flames.push(f);
    }
    const cl = new THREE4.PointLight(16752704, 0, 6, 2);
    cl.position.set(0, 0.35, 0);
    cakeG.add(cl);
    this.refs.cake = { group: cakeG, light: cl, flames };
  }
  bookMat(c) {
    this._bm = this._bm || [];
    if (this._bm.length > 12) return this._bm[Math.random() * this._bm.length | 0];
    const m = new THREE4.MeshStandardMaterial({ color: c, roughness: 0.8 });
    this._bm.push(m);
    return m;
  }
  hall() {
    const M = this.M;
    const run = new THREE4.Mesh(new THREE4.PlaneGeometry(11.5, 0.9), M.runner);
    run.rotation.x = -Math.PI / 2;
    run.position.set(7.2, 4e-3, 6);
    run.receiveShadow = true;
    this.scene.add(run);
    this.floorZones.unshift({ x0: 1.45, z0: 5.55, x1: 12.95, z1: 6.45, surface: "rug" });
    this.box(12.3, 0.78, 5.08, 13.3, 0.82, 5.48, M.dark);
    for (const x of [12.34, 13.26]) for (const z of [5.12, 5.44]) this.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.78, z + 0.02, M.dark);
    this.collide(12.3, 5.07, 13.3, 5.5);
    const phone = new THREE4.Group();
    phone.position.set(12.55, 0.82, 5.28);
    this.scene.add(phone);
    const pm = new THREE4.MeshPhysicalMaterial({ color: 1709074, roughness: 0.25, clearcoat: 0.8 });
    this.mesh(new RoundedBoxGeometry2(0.2, 0.09, 0.22, 3, 0.03), pm, 0, 0.045, 0, { parent: phone });
    const dial = this.mesh(new THREE4.CylinderGeometry(0.06, 0.06, 0.01, 24), new THREE4.MeshStandardMaterial({ color: 14209216, roughness: 0.4 }), 0, 0.075, 0.04, { parent: phone });
    dial.rotation.x = -0.5;
    const handset = new THREE4.Group();
    handset.position.set(0, 0.11, -0.02);
    phone.add(handset);
    this.mesh(new RoundedBoxGeometry2(0.22, 0.035, 0.05, 2, 0.015), pm, 0, 0, 0, { parent: handset });
    for (const x of [-0.1, 0.1]) this.mesh(new THREE4.CylinderGeometry(0.03, 0.032, 0.04, 16), pm, x, -0.01, 0, { parent: handset });
    this.refs.phone = { group: phone, handset, pos: new THREE4.Vector3(12.55, 0.9, 5.28) };
    const note = new THREE4.Mesh(new THREE4.PlaneGeometry(0.2, 0.2), notePaper(["Hi! Power is off until", "the sale on Monday.", "Please walk through and take", "anything you want to keep.", "The little room at the end of", "the hall was locked when we", "got here. Key may be in the", "main bedroom.   - Dana"]));
    note.rotation.x = -Math.PI / 2;
    note.rotation.z = 0.2;
    note.position.set(12.95, 0.822, 5.28);
    this.scene.add(note);
    this.refs.note = note;
    this.mesh(new THREE4.CylinderGeometry(0.02, 0.025, 1.8, 10), M.dark, 13.6, 0.9, 6.72);
    this.mesh(new THREE4.CylinderGeometry(0.18, 0.2, 0.03, 16), M.dark, 13.6, 0.015, 6.72);
    const coat = this.mesh(new THREE4.CylinderGeometry(0.08, 0.2, 0.9, 12, 1, true), fabric(47, [50, 45, 40]), 13.6, 1.2, 6.72);
    coat.material.side = THREE4.DoubleSide;
    this.collide(13.4, 6.5, 13.8, 6.93);
    const ph = familyPhoto();
    this.frame(4.3, 1.6, 6.925, 0.3, 0.4, Math.PI, ph).rotation.z = 0.06;
    this.frame(8.7, 1.55, 6.925, 0.45, 0.3, Math.PI, ph);
    for (let i = 0; i < 12; i++) this.rbox(5.4 + i * 0.08, 0.42, 5.13, 0.05, 0.6, 0.08, M.paint, 0.02);
    this.collide(5.35, 5.07, 6.35, 5.2);
  }
  bath() {
    const M = this.M;
    this.rbox(0.95, 0.29, 11.55, 1.75, 0.58, 0.72, M.porcelain, 0.08);
    this.box(0.2, 0.42, 11.3, 1.7, 0.585, 11.8, new THREE4.MeshStandardMaterial({ color: 9076848, roughness: 0.3 }));
    this.collide(0.07, 11.15, 1.85, 11.93);
    this.rbox(3.45, 0.2, 11.62, 0.38, 0.4, 0.5, M.porcelain, 0.1);
    this.rbox(3.45, 0.62, 11.85, 0.42, 0.42, 0.16, M.porcelain, 0.03);
    this.collide(3.2, 11.35, 3.7, 11.93);
    this.mesh(new THREE4.CylinderGeometry(0.08, 0.12, 0.78, 16), M.porcelain, 0.3, 0.39, 8.7);
    this.rbox(0.3, 0.82, 8.7, 0.45, 0.12, 0.55, M.porcelain, 0.04);
    this.mesh(new THREE4.CylinderGeometry(0.012, 0.015, 0.16), M.steel, 0.13, 0.95, 8.7);
    this.collide(0.07, 8.42, 0.55, 8.98);
    const mirror = new Reflector(new THREE4.PlaneGeometry(0.55, 0.72), { textureWidth: 768, textureHeight: 1024, color: 10132114, clipBias: 3e-3 });
    mirror.position.set(0.1, 1.58, 8.7);
    mirror.rotation.y = Math.PI / 2;
    this.scene.add(mirror);
    this.box(0.07, 1.18, 8.38, 0.095, 1.98, 9.02, M.paint);
    this.refs.mirror = mirror;
    this.mesh(new THREE4.CylinderGeometry(0.01, 0.01, 1.8), M.steel, 0.95, 2, 11.2).rotation.z = Math.PI / 2;
    const cg = new THREE4.PlaneGeometry(0.9, 1.5, 30, 1);
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 22) * 0.04);
    cg.computeVertexNormals();
    const cur = new THREE4.Mesh(cg, fabric(48, [200, 210, 200]));
    cur.material.side = THREE4.DoubleSide;
    cur.position.set(0.55, 1.25, 11.2);
    cur.castShadow = true;
    this.scene.add(cur);
  }
  childRoom() {
    const M = this.M;
    const x0 = 4.08, x1 = 5.05, z0 = 9, z1 = 11;
    for (const x of [x0 + 0.03, x1 - 0.03]) for (const z of [z0 + 0.03, z1 - 0.03]) this.box(x - 0.03, 0, z - 0.03, x + 0.03, 1.75, z + 0.03, M.paintBlue);
    for (const y of [0.36, 1.2]) {
      this.box(x0, y, z0, x1, y + 0.05, z1, M.paintBlue);
      this.rbox((x0 + x1) / 2, y + 0.125, (z0 + z1) / 2, x1 - x0 - 0.08, 0.15, z1 - z0 - 0.08, M.mattress, 0.05, { su: 2 });
    }
    this.mesh(new RoundedBoxGeometry2(0.55, 0.06, 0.45, 2, 0.025), M.blanket, (x0 + x1) / 2 - 0.1, 1.42, 10.65).rotation.y = 0.15;
    for (const y of [0.55, 1.42, 1.6]) this.box(x1 - 0.06, y, z0, x1, y + 0.06, z1 - 0.5, M.paintBlue);
    for (let i = 0; i < 5; i++) this.box(x1 - 0.05, 0.4 + i * 0.27, z1 - 0.42, x1 + 0.01, 0.43 + i * 0.27, z1 - 0.08, M.paintBlue);
    this.collide(x0, z0, x1 + 0.02, z1);
    const bl = this.mesh(new RoundedBoxGeometry2(0.92, 0.05, 1.5, 2, 0.02), M.blanketBlue, (x0 + x1) / 2, 0.63, 10.2);
    const pil = this.mesh(new RoundedBoxGeometry2(0.55, 0.1, 0.32, 3, 0.04), M.mattress, (x0 + x1) / 2, 0.66, 9.25);
    this.refs.bunk = { x: (x0 + x1) / 2, z: 10, blanket: bl };
    this.box(x0 + 0.05, 0, z0 + 0.05, x1 - 0.05, 5e-3, z1 - 0.05, new THREE4.MeshStandardMaterial({ color: 1380879, roughness: 1 }));
    this.box(8.4, 0.7, 8, 8.93, 0.74, 9.2, M.oak);
    for (const z of [8.03, 9.17]) this.box(8.42, 0, z - 0.02, 8.9, 0.7, z + 0.02, M.oak);
    this.collide(8.38, 7.98, 8.93, 9.22);
    this.chair(8.05, 8.6, Math.PI / 2);
    const drawing = new THREE4.Mesh(new THREE4.PlaneGeometry(0.42, 0.315), crayonDrawing(this.name));
    drawing.position.set(8.925, 1.3, 8.6);
    drawing.rotation.y = -Math.PI / 2;
    drawing.rotation.z = 0.04;
    this.scene.add(drawing);
    this.refs.drawing = drawing;
    this.box(7.3, 0, 11.4, 8.3, 0.5, 11.93, M.paintBlue);
    this.collide(7.3, 11.4, 8.3, 11.93);
    const blockMats = [11549230, 3042480, 14200880, 3840586].map((c) => new THREE4.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    for (let i = 0; i < 7; i++) {
      const b = this.mesh(new RoundedBoxGeometry2(0.07, 0.07, 0.07, 2, 8e-3), blockMats[i % 4], 6.2 + Math.random() * 0.6, 0.035, 10.2 + Math.random() * 0.6);
      b.rotation.y = Math.random() * 3;
    }
    const bear = new THREE4.Group();
    bear.position.set(6, 0, 11.75);
    bear.rotation.y = Math.PI + 0.6;
    this.scene.add(bear);
    const fur = fabric(49, [120, 86, 56]);
    this.mesh(new THREE4.SphereGeometry(0.11, 16, 12), fur, 0, 0.12, 0, { parent: bear }).scale.set(1, 1.15, 0.9);
    this.mesh(new THREE4.SphereGeometry(0.08, 16, 12), fur, 0, 0.3, 0.02, { parent: bear });
    for (const s of [-1, 1]) {
      this.mesh(new THREE4.SphereGeometry(0.03, 10, 8), fur, s * 0.06, 0.37, 0.02, { parent: bear });
      this.mesh(new THREE4.SphereGeometry(0.04, 10, 8), fur, s * 0.1, 0.06, 0.07, { parent: bear });
      this.mesh(new THREE4.SphereGeometry(0.012, 8, 6), M.black, s * 0.028, 0.32, 0.09, { parent: bear });
    }
    this.refs.bear = bear;
    this.movingBoxes(7.9, 7.6, 2, 0.1);
  }
  parentsRoom() {
    const M = this.M;
    this.box(11.9, 0, 8, 13.93, 0.45, 9.6, M.dark);
    this.box(13.85, 0, 7.95, 13.93, 1.15, 9.65, M.dark);
    this.collide(11.85, 7.95, 13.93, 9.65);
    this.drape(12.88, 8.8, 2, 1.6, (lx, lz) => lx > 0.85 ? 0.62 : 0.55 + Math.sin(lz * 3) * 0.02, 0, 11);
    this.box(9.07, 0, 9, 9.55, 0.95, 10.4, M.oak);
    this.collide(9.07, 9, 9.6, 10.4);
    this.box(9.05, 0.95, 8.98, 9.58, 0.98, 10.42, M.dark);
    const drawers = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      const g = new THREE4.Group();
      g.position.set(9.56, 0.17 + r * 0.27, 9.37 + c * 0.66);
      this.scene.add(g);
      this.mesh(new THREE4.BoxGeometry(0.03, 0.24, 0.62), M.oak, 0, 0, 0, { parent: g });
      this.mesh(new THREE4.BoxGeometry(0.03, 0.03, 0.12), M.brass, 0.025, 0.02, 0, { parent: g });
      this.mesh(new THREE4.BoxGeometry(0.4, 0.18, 0.56), M.oak, -0.21, -0.01, 0, { parent: g });
      drawers.push(g);
    }
    const top = drawers[5];
    this.refs.drawer = { group: top, open: 0, target: 0 };
    const keyG = new THREE4.Group();
    keyG.position.set(-0.15, 0.085, 0.08);
    top.add(keyG);
    this.mesh(new THREE4.TorusGeometry(0.018, 5e-3, 8, 16), M.brass, 0, 0, 0, { parent: keyG }).rotation.x = Math.PI / 2;
    this.mesh(new THREE4.BoxGeometry(0.06, 5e-3, 8e-3), M.brass, 0.045, 0, 0, { parent: keyG });
    this.mesh(new THREE4.BoxGeometry(0.012, 5e-3, 0.016), M.brass, 0.07, 0, 8e-3, { parent: keyG });
    keyG.visible = false;
    this.refs.key = keyG;
    const ribbon = this.mesh(new THREE4.TorusGeometry(0.03, 8e-3, 6, 16), new THREE4.MeshStandardMaterial({ color: 10496056, roughness: 0.8 }), -0.25, 0.085, -0.12, { parent: top });
    ribbon.rotation.x = Math.PI / 2;
    this.box(12.6, 0, 7.07, 13.93, 2.15, 7.68, M.dark);
    this.collide(12.6, 7.07, 13.93, 7.7);
    this.box(12.65, 0.05, 7.68, 13.25, 2.1, 7.7, M.black);
    const wd = new THREE4.Group();
    wd.position.set(12.62, 0, 7.7);
    wd.rotation.y = -0.5;
    this.scene.add(wd);
    this.mesh(new THREE4.BoxGeometry(0.64, 2.06, 0.03), M.dark, 0.32, 1.08, 0.015, { parent: wd });
    this.refs.wardrobe = wd;
    this.box(13.4, 0, 9.75, 13.9, 0.55, 10.2, M.dark);
    this.collide(13.4, 9.75, 13.9, 10.2);
    this.mesh(new THREE4.CylinderGeometry(0.1, 0.16, 0.2, 20, 1, true), M.lampshade, 13.65, 0.85, 9.97);
    this.mesh(new THREE4.CylinderGeometry(0.06, 0.08, 0.2, 14), M.porcelain, 13.65, 0.65, 9.97);
    this.movingBoxes(10, 11.4, 3, 0.2);
  }
  nursery() {
    const M = this.M;
    const cx0 = -2.7, cx1 = -1.3, cz0 = 4.1, cz1 = 4.85;
    this.box(cx0, 0.3, cz0, cx1, 0.36, cz1, M.paint);
    for (const [x, z] of [[cx0, cz0], [cx1, cz0], [cx0, cz1], [cx1, cz1]]) this.box(x - 0.025, 0, z - 0.025, x + 0.025, 1, z + 0.025, M.paint);
    for (const z of [cz0, cz1]) {
      this.box(cx0, 0.95, z - 0.02, cx1, 1, z + 0.02, M.paint);
      for (let x = cx0 + 0.08; x < cx1; x += 0.09) this.box(x - 8e-3, 0.36, z - 8e-3, x + 8e-3, 0.95, z + 8e-3, M.paint);
    }
    for (const x of [cx0, cx1]) for (let z = cz0 + 0.08; z < cz1; z += 0.09) this.box(x - 8e-3, 0.36, z - 8e-3, x + 8e-3, 0.95, z + 8e-3, M.paint);
    this.box(cx0 + 0.03, 0.36, cz0 + 0.03, cx1 - 0.03, 0.45, cz1 - 0.03, M.mattress);
    this.collide(cx0 - 0.03, cz0 - 0.03, cx1 + 0.03, cz1 + 0.03);
    this.mesh(new RoundedBoxGeometry2(0.6, 0.04, 0.5, 2, 0.015), fabric(50, [220, 200, 150]), -1.7, 0.47, 4.47).rotation.y = 0.3;
    const mob = new THREE4.Group();
    mob.position.set(-2, 2, 4.47);
    this.scene.add(mob);
    this.mesh(new THREE4.CylinderGeometry(3e-3, 3e-3, 0.7), M.steel, 0, 0.35, 0, { parent: mob });
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const s = this.mesh(new THREE4.CylinderGeometry(1e-3, 1e-3, 0.25), M.steel, Math.cos(a) * 0.22, -0.12, Math.sin(a) * 0.22, { parent: mob });
      this.mesh(i % 2 ? new THREE4.OctahedronGeometry(0.035) : new THREE4.SphereGeometry(0.03, 10, 8), new THREE4.MeshStandardMaterial({ color: [14729312, 11585760, 14721184][i % 3], roughness: 0.6 }), Math.cos(a) * 0.22, -0.26, Math.sin(a) * 0.22, { parent: mob });
    }
    this.mesh(new THREE4.TorusGeometry(0.22, 4e-3, 6, 32), M.steel, 0, 0, 0, { parent: mob }).rotation.x = Math.PI / 2;
    this.refs.mobile = mob;
    const rc = new THREE4.Group();
    rc.position.set(-3, 0, 6.9);
    rc.rotation.y = Math.PI * 0.82;
    this.scene.add(rc);
    const rcInner = new THREE4.Group();
    rc.add(rcInner);
    for (const s of [-1, 1]) {
      const r = this.mesh(new THREE4.TorusGeometry(0.9, 0.02, 6, 24, 0.75), M.oak, s * 0.22, 0.9, 0, { parent: rcInner });
      r.rotation.y = Math.PI / 2;
      r.rotation.z = -Math.PI / 2 - 0.375;
    }
    this.mesh(new THREE4.BoxGeometry(0.5, 0.04, 0.48), M.oak, 0, 0.42, 0, { parent: rcInner });
    for (const [x, z] of [[-0.22, 0.2], [0.22, 0.2], [-0.22, -0.2], [0.22, -0.2]]) this.mesh(new THREE4.BoxGeometry(0.035, 0.4, 0.035), M.oak, x, 0.22, z, { parent: rcInner });
    for (let i = 0; i < 6; i++) this.mesh(new THREE4.BoxGeometry(0.025, 0.7, 0.02), M.oak, -0.2 + i * 0.08, 0.8, -0.24, { parent: rcInner }).rotation.x = -0.15;
    this.mesh(new THREE4.BoxGeometry(0.5, 0.06, 0.04), M.oak, 0, 1.15, -0.29, { parent: rcInner });
    this.collide(-3.35, 6.55, -2.65, 7.25);
    this.refs.rocker = { group: rcInner, rock: 0, pos: new THREE4.Vector3(-3, 0.5, 6.9) };
    const sc = new THREE4.Mesh(new THREE4.PlaneGeometry(3.8, 1.9), nurseryScrawl(this.name));
    sc.position.set(-2, 1.05, 7.927);
    sc.rotation.y = Math.PI;
    this.scene.add(sc);
    this.refs.scrawl = sc;
    const cm = [10098712, 9048080, 6949900].map((c) => new THREE4.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    for (let i = 0; i < 6; i++) {
      const c = this.mesh(new THREE4.CylinderGeometry(5e-3, 5e-3, 0.08, 8), cm[i % 3], -2.6 + Math.random() * 1.2, 5e-3, 7.3 + Math.random() * 0.5);
      c.rotation.z = Math.PI / 2;
      c.rotation.y = Math.random() * 3;
    }
  }
  outside() {
    const ground = new THREE4.Mesh(new THREE4.PlaneGeometry(80, 80), new THREE4.MeshStandardMaterial({ color: 1317396, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(5, -0.08, 6);
    ground.receiveShadow = true;
    this.scene.add(ground);
    const ring = new THREE4.Mesh(new THREE4.CylinderGeometry(30, 30, 24, 48, 1, true), new THREE4.MeshBasicMaterial({ map: nightBackdrop(), side: THREE4.BackSide, color: 10134708, fog: false }));
    ring.material.map.wrapS = THREE4.RepeatWrapping;
    ring.material.map.repeat.x = 4;
    ring.position.set(5, 10, 6);
    this.scene.add(ring);
    this.refs.sky = ring;
    const fm = darkWood(53, [60, 55, 50]);
    for (let i = -10; i < 22; i += 0.4) {
      this.box(i - 0.05, 0, -4.52, i + 0.05, 1.1, -4.49, fm);
      this.box(i - 0.05, 0, 15.99, i + 0.05, 1.1, 16.02, fm);
    }
    this.box(-10, 0.75, -4.55, 22, 0.85, -4.52, fm);
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 12;
      this.addStatic(new THREE4.CylinderGeometry(0.15, 0.3, 9, 8).translate(5 + Math.cos(a) * r, 4.5, 6 + Math.sin(a) * r), fm);
    }
  }
  // which floor are we standing on?
  surfaceAt(x, z) {
    for (const f of this.floorZones) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.surface;
    return "wood";
  }
  roomAt(x, z) {
    for (const f of this.floorZones) if (f.name && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.name;
    return null;
  }
};

// src/audio.js
var Sound = class {
  constructor() {
    this.ctx = null;
  }
  init() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(2.4, 2.6);
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.55;
    this.verbIn.connect(this.verb);
    this.verb.connect(this.master);
    const len = ctx.sampleRate * 3;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0), b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
    this.ambience();
  }
  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }
  impulse(sec, decay) {
    const ctx = this.ctx, n = ctx.sampleRate * sec, buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < 400 ? i / 400 : 1);
    }
    return buf;
  }
  // listener follows the camera
  setListener(pos, fwd) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.now;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02);
      l.forwardY.setTargetAtTime(fwd.y, t, 0.02);
      l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }
  // output node, optionally placed in 3D space
  out(pos, wet = 0.3) {
    const g = this.ctx.createGain();
    let head = g;
    if (pos) {
      const p = this.ctx.createPanner();
      p.panningModel = "HRTF";
      p.distanceModel = "inverse";
      p.refDistance = 1.2;
      p.rolloffFactor = 1.3;
      if (p.positionX) {
        p.positionX.value = pos.x;
        p.positionY.value = pos.y;
        p.positionZ.value = pos.z;
      } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p);
      head = p;
    }
    head.connect(this.master);
    if (wet) {
      const s = this.ctx.createGain();
      s.gain.value = wet;
      head.connect(s);
      s.connect(this.verbIn);
    }
    return g;
  }
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 2e-4), t + a);
    g.gain.exponentialRampToValueAtTime(1e-4, t + a + d);
  }
  noiseSrc(brown) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brown : this.white;
    s.loop = true;
    return s;
  }
  filt(type, f, q = 1) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }
  // ---------------- continuous ambience ----------------
  ambience() {
    const ctx = this.ctx;
    this.rainG = ctx.createGain();
    this.rainG.gain.value = 0;
    this.rainG.connect(this.master);
    const r1 = this.noiseSrc();
    const hp = this.filt("highpass", 900);
    const lp = this.filt("lowpass", 7e3);
    r1.connect(hp);
    hp.connect(lp);
    lp.connect(this.rainG);
    r1.start();
    const r2 = this.noiseSrc(true);
    const lp2 = this.filt("lowpass", 400);
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    r2.connect(lp2);
    lp2.connect(g2);
    g2.connect(this.rainG);
    r2.start();
    this.rainG.gain.setTargetAtTime(0.06, this.now, 3);
    const wn = this.noiseSrc(true);
    const bp = this.filt("bandpass", 300, 4);
    const wg = ctx.createGain();
    wg.gain.value = 0.18;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg);
    lg.connect(bp.frequency);
    lfo.start();
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.11;
    const lg2 = ctx.createGain();
    lg2.gain.value = 0.12;
    lfo2.connect(lg2);
    lg2.connect(wg.gain);
    lfo2.start();
    wn.connect(bp);
    bp.connect(wg);
    wg.connect(this.master);
    wn.start();
    this.drone = ctx.createGain();
    this.drone.gain.value = 0;
    this.drone.connect(this.master);
    const dlp = this.filt("lowpass", 140);
    [36.7, 37.1, 55].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      o.connect(g);
      g.connect(dlp);
      o.start();
    });
    dlp.connect(this.drone);
    this.setDread(0.15);
    const drip = () => {
      if (Math.random() < 0.7) this.drip();
      setTimeout(drip, 300 + Math.random() * 2200);
    };
    drip();
  }
  setDread(v) {
    if (this.drone) this.drone.gain.setTargetAtTime(0.02 + v * 0.18, this.now, 1.5);
  }
  setRain(v) {
    if (this.rainG) this.rainG.gain.setTargetAtTime(v, this.now, 1);
  }
  drip() {
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(1800 + Math.random() * 1500, t);
    o.frequency.exponentialRampToValueAtTime(600, t + 0.05);
    const g = this.out(null, 0.5);
    this.env(g, t, 2e-3, 0.012, 0.06);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.1);
  }
  // ---------------- one-shots ----------------
  footstep(surface, pos, vol = 1) {
    if (!this.ctx) return;
    const t = this.now;
    const s = this.noiseSrc();
    const f = surface === "tile" ? this.filt("bandpass", 2200, 1.2) : surface === "rug" ? this.filt("lowpass", 500) : this.filt("lowpass", 900);
    const g = this.out(pos, 0.25);
    this.env(g, t, 4e-3, (surface === "rug" ? 0.12 : 0.22) * vol, surface === "tile" ? 0.05 : 0.09);
    s.connect(f);
    f.connect(g);
    s.start(t, Math.random() * 2);
    s.stop(t + 0.2);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(surface === "tile" ? 160 : 90, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.08);
    const g2 = this.out(pos, 0.2);
    this.env(g2, t, 3e-3, 0.25 * vol, 0.08);
    o.connect(g2);
    o.start(t);
    o.stop(t + 0.12);
    if (surface === "wood" && Math.random() < 0.18) this.creak(pos, 0.5 * vol, 0.35 + Math.random() * 0.4);
  }
  creak(pos, vol = 1, dur = 0.8) {
    if (!this.ctx) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.type = "sawtooth";
    const f0 = 70 + Math.random() * 60;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (1.3 + Math.random() * 0.8), t + dur);
    const bp = this.filt("bandpass", 700 + Math.random() * 600, 9);
    const trem = this.ctx.createGain();
    trem.gain.value = 0.5;
    const l = this.ctx.createOscillator();
    l.frequency.value = 18 + Math.random() * 20;
    const lg = this.ctx.createGain();
    lg.gain.value = 0.5;
    l.connect(lg);
    lg.connect(trem.gain);
    const g = this.out(pos, 0.4);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 0.08);
    g.gain.setValueAtTime(0.5 * vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
    o.connect(bp);
    bp.connect(trem);
    trem.connect(g);
    o.start(t);
    l.start(t);
    o.stop(t + dur + 0.05);
    l.stop(t + dur + 0.05);
  }
  door(pos, open = true) {
    this.creak(pos, 0.9, open ? 1.1 : 0.6);
    if (!open) setTimeout(() => this.thud(pos, 0.5), 550);
  }
  thud(pos, vol = 1) {
    if (!this.ctx) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
    const g = this.out(pos, 0.6);
    this.env(g, t, 4e-3, 0.8 * vol, 0.3);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.4);
    const s = this.noiseSrc();
    const f = this.filt("lowpass", 600);
    const g2 = this.out(pos, 0.5);
    this.env(g2, t, 2e-3, 0.4 * vol, 0.15);
    s.connect(f);
    f.connect(g2);
    s.start(t);
    s.stop(t + 0.3);
  }
  click(pos) {
    if (!this.ctx) return;
    const t = this.now;
    const s = this.noiseSrc();
    const f = this.filt("highpass", 2500);
    const g = this.out(pos, 0.1);
    this.env(g, t, 1e-3, 0.2, 0.025);
    s.connect(f);
    f.connect(g);
    s.start(t);
    s.stop(t + 0.05);
  }
  thunder(delay = 1.5, vol = 1) {
    if (!this.ctx) return;
    const t = this.now + delay;
    const s = this.noiseSrc(true);
    const f = this.filt("lowpass", 220);
    const g = this.out(null, 0.8);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(1.4 * vol, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.5 * vol, t + 1.5);
    g.gain.exponentialRampToValueAtTime(1e-4, t + 6);
    s.connect(f);
    f.connect(g);
    s.start(t);
    s.stop(t + 6.5);
    const c = this.noiseSrc();
    const cf = this.filt("bandpass", 1200, 0.6);
    const cg = this.out(null, 0.8);
    this.env(cg, t, 0.01, 0.3 * vol, 0.6);
    c.connect(cf);
    cf.connect(cg);
    c.start(t);
    c.stop(t + 1);
  }
  heartbeat(vol = 0.6) {
    if (!this.ctx) return;
    const t = this.now;
    [0, 0.22].forEach((d, i) => {
      const o = this.ctx.createOscillator();
      o.frequency.setValueAtTime(62, t + d);
      o.frequency.exponentialRampToValueAtTime(38, t + d + 0.15);
      const g = this.out(null, 0);
      this.env(g, t + d, 0.01, vol * (i ? 0.7 : 1), 0.2);
      o.connect(g);
      o.start(t + d);
      o.stop(t + d + 0.3);
    });
  }
  // Phone ring: two-tone 440+480 Hz modulated, positional. Returns stop()
  phone(pos) {
    if (!this.ctx) return () => {
    };
    let alive = true;
    const ring = () => {
      if (!alive) return;
      const t = this.now;
      const g = this.out(pos, 0.3);
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 2; k++) {
        const o = this.ctx.createOscillator();
        o.frequency.value = k ? 480 : 440;
        o.connect(g);
        o.start(t);
        o.stop(t + 2);
      }
      for (let i = 0; i < 40; i++) g.gain.setValueAtTime(i % 2 ? 0 : 0.12, t + i * 0.05);
      g.gain.setValueAtTime(0, t + 2);
      setTimeout(ring, 4e3);
    };
    ring();
    return () => {
      alive = false;
    };
  }
  // Music box: plucked comb tines, slightly out of tune when the memory sours
  musicBox(notes, { tempo = 0.42, detune = 0, pos = null, vol = 0.22 } = {}) {
    if (!this.ctx) return 0;
    const t0 = this.now + 0.05;
    notes.forEach((n, i) => {
      if (n == null) return;
      const t = t0 + i * tempo * (1 + (Math.random() - 0.5) * detune * 0.4);
      const f = 440 * Math.pow(2, (n - 69) / 12) * (1 + (Math.random() - 0.5) * detune * 0.06);
      const g = this.out(pos, 0.55);
      [1, 2.01, 3.98, 5.4].forEach((h, k) => {
        const o = this.ctx.createOscillator();
        o.type = k ? "sine" : "triangle";
        o.frequency.value = f * h;
        const og = this.ctx.createGain();
        og.gain.value = [1, 0.35, 0.12, 0.05][k];
        o.connect(og);
        og.connect(g);
        o.start(t);
        o.stop(t + 2.2);
      });
      this.env(g, t, 3e-3, vol, 1.8);
    });
    return notes.length * tempo;
  }
  // Muffled, wordless voice (formant-filtered buzz) to sit under subtitles
  voice(text, { f0 = 200, pos = null, vol = 0.12, rate = 0.075, whisper = false } = {}) {
    if (!this.ctx) return;
    const syl = Math.max(2, Math.round(text.replace(/[^a-z]/gi, "").length / 2.6));
    const t0 = this.now + 0.05;
    const dur = syl * rate * 2.2;
    const g = this.out(pos, 0.5);
    g.gain.value = 0;
    const src = whisper ? this.noiseSrc() : this.ctx.createOscillator();
    if (!whisper) {
      src.type = "sawtooth";
      src.frequency.setValueAtTime(f0, t0);
    }
    const lp = this.filt("lowpass", whisper ? 5e3 : 1800);
    const fA = this.filt("bandpass", 700, 6), fB = this.filt("bandpass", 1200, 8), fC = this.filt("bandpass", 2600, 10);
    const mix = this.ctx.createGain();
    mix.gain.value = whisper ? 0.8 : 1.6;
    src.connect(lp);
    [fA, fB, fC].forEach((f) => {
      lp.connect(f);
      f.connect(mix);
    });
    mix.connect(g);
    let t = t0;
    for (let i = 0; i < syl; i++) {
      const d = rate * (1.4 + Math.random() * 1.6);
      fA.frequency.setTargetAtTime(400 + Math.random() * 500, t, 0.02);
      fB.frequency.setTargetAtTime(900 + Math.random() * 1300, t, 0.02);
      if (!whisper) src.frequency.setTargetAtTime(f0 * (0.9 + Math.random() * 0.25) * (i === syl - 1 ? 0.85 : 1), t, 0.03);
      g.gain.setTargetAtTime(vol, t, 0.015);
      g.gain.setTargetAtTime(vol * 0.15, t + d * 0.7, 0.02);
      t += d;
    }
    g.gain.setTargetAtTime(0, t, 0.05);
    src.start(t0);
    src.stop(t + 0.4);
    return t - t0;
  }
  whisper(pos, vol = 0.25) {
    return this.voice("shhhh come here come here", { whisper: true, pos, vol, rate: 0.09 });
  }
  // Swell that pulls you into a memory
  memoryIn() {
    if (!this.ctx) return;
    const t = this.now;
    const s = this.noiseSrc();
    const f = this.filt("bandpass", 400, 0.7);
    const g = this.out(null, 0.9);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 1.6);
    g.gain.exponentialRampToValueAtTime(1e-4, t + 2.4);
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(5e3, t + 1.8);
    s.connect(f);
    f.connect(g);
    s.start(t);
    s.stop(t + 2.5);
    [261.6, 329.6, 392, 523.2].forEach((fr) => {
      const o = this.ctx.createOscillator();
      o.frequency.value = fr;
      const og = this.out(null, 0.9);
      og.gain.setValueAtTime(1e-4, t);
      og.gain.exponentialRampToValueAtTime(0.05, t + 1.6);
      og.gain.exponentialRampToValueAtTime(1e-4, t + 4);
      o.connect(og);
      o.start(t);
      o.stop(t + 4.1);
    });
  }
  memoryOut() {
    if (!this.ctx) return;
    const t = this.now;
    const s = this.noiseSrc();
    const f = this.filt("lowpass", 3e3);
    const g = this.out(null, 0.8);
    f.frequency.setValueAtTime(4e3, t);
    f.frequency.exponentialRampToValueAtTime(120, t + 1.2);
    this.env(g, t, 0.02, 0.3, 1.2);
    s.connect(f);
    f.connect(g);
    s.start(t);
    s.stop(t + 1.5);
  }
  // Dissonant sting for scares
  sting(vol = 0.5) {
    if (!this.ctx) return;
    const t = this.now;
    [55, 58.3, 77.8, 110, 116.5, 155.6].forEach((fr) => {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = fr;
      o.detune.value = (Math.random() - 0.5) * 30;
      const f = this.filt("lowpass", 2400);
      f.frequency.setValueAtTime(3e3, t);
      f.frequency.exponentialRampToValueAtTime(200, t + 3);
      const g = this.out(null, 0.7);
      g.gain.setValueAtTime(1e-4, t);
      g.gain.exponentialRampToValueAtTime(vol * 0.12, t + 0.05);
      g.gain.exponentialRampToValueAtTime(1e-4, t + 3.5);
      o.connect(f);
      f.connect(g);
      o.start(t);
      o.stop(t + 3.6);
    });
    const s = this.noiseSrc();
    const hf = this.filt("highpass", 3e3);
    const sg = this.out(null, 0.6);
    this.env(sg, t, 5e-3, vol * 0.4, 0.8);
    s.connect(hf);
    hf.connect(sg);
    s.start(t);
    s.stop(t + 1);
  }
  // Rhythmic creak of a rocking chair
  rocking(pos, times = 8) {
    for (let i = 0; i < times; i++) setTimeout(() => this.creak(pos, 0.5, 0.5), i * 1300);
  }
  // Small running footsteps somewhere (a child)
  childSteps(from, to, n = 8) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      const k = i / (n - 1);
      this.footstep("wood", { x: from.x + (to.x - from.x) * k, y: 0.2, z: from.z + (to.z - from.z) * k }, 0.6);
    }, i * 170);
  }
  silence(sec = 2) {
    if (!this.ctx) return;
    const t = this.now;
    this.master.gain.setTargetAtTime(1e-4, t, 0.05);
    this.master.gain.setTargetAtTime(0.9, t + sec, 0.3);
  }
};
var LULLABY = [76, 74, 72, 74, 76, 76, 76, null, 74, 74, 74, null, 76, 79, 79, null, 76, 74, 72, 74, 76, 76, 76, 76, 74, 74, 76, 74, 72];
var BIRTHDAY = [67, 67, 69, 67, 72, 71, null, 67, 67, 69, 67, 74, 72, null, 67, 67, 79, 76, 72, 71, 69];

// src/story.js
import * as THREE6 from "three";

// src/figures.js
import * as THREE5 from "three";
var KINDS = {
  warm: { color: 16767400, emissive: 16754784, ei: 0.55, opacity: 0.42 },
  cold: { color: 1711654, emissive: 857120, ei: 0.25, opacity: 0.9 }
};
function makeFigure({ h = 1.72, kind = "warm", child = false } = {}) {
  const k = KINDS[kind];
  const mat = new THREE5.MeshStandardMaterial({ color: k.color, emissive: k.emissive, emissiveIntensity: k.ei, roughness: 0.9, transparent: true, opacity: k.opacity, depthWrite: kind === "cold" });
  const root = new THREE5.Group();
  const s = h / 1.72;
  const body = new THREE5.Group();
  body.scale.setScalar(s);
  root.add(body);
  const add = (parent, geo, y, sx = 1, sz = 1) => {
    const m = new THREE5.Mesh(geo, mat);
    m.position.y = y;
    m.scale.set(sx, 1, sz);
    m.castShadow = kind === "cold";
    parent.add(m);
    return m;
  };
  const g = (parent, x, y, z = 0) => {
    const o = new THREE5.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const hips = g(body, 0, 0.92);
  const torso = g(hips, 0, 0);
  add(torso, new THREE5.CapsuleGeometry(0.14, 0.3, 6, 14), 0.27, 1.15, 0.68);
  const neck = g(torso, 0, 0.55);
  const head = g(neck, 0, 0.12);
  const hs = child ? 1.28 : 1;
  const headMesh = add(head, new THREE5.SphereGeometry(0.105 * hs, 24, 18), 0.02, 0.92, 1.05);
  headMesh.scale.y = 1.12;
  const hair = add(head, new THREE5.SphereGeometry(0.11 * hs, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), 0.04, 0.95, 1.08);
  hair.rotation.x = -0.25;
  const arm = (side) => {
    const sh = g(torso, side * 0.19, 0.48);
    add(sh, new THREE5.CapsuleGeometry(0.045, 0.24, 4, 10), -0.15);
    const el = g(sh, 0, -0.31);
    add(el, new THREE5.CapsuleGeometry(0.04, 0.22, 4, 10), -0.14);
    const hand = add(el, new THREE5.SphereGeometry(0.045, 10, 8), -0.3, 0.8, 0.5);
    return { sh, el };
  };
  const leg = (side) => {
    const hp = g(hips, side * 0.09, -0.02);
    add(hp, new THREE5.CapsuleGeometry(0.07, 0.3, 4, 10), -0.22);
    const kn = g(hp, 0, -0.45);
    add(kn, new THREE5.CapsuleGeometry(0.055, 0.32, 4, 10), -0.21);
    add(kn, new THREE5.BoxGeometry(0.09, 0.06, 0.22), -0.44).position.z = 0.04;
    return { hp, kn };
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  const J = { hips, torso, neck, head, shL: aL.sh, elL: aL.el, shR: aR.sh, elR: aR.el, hpL: lL.hp, knL: lL.kn, hpR: lR.hp, knR: lR.kn };
  let faceMesh = null;
  const fig = {
    root,
    J,
    mat,
    kind,
    target: {},
    opacity: 0,
    targetOpacity: 1,
    showFace() {
      if (faceMesh) return;
      const fm = new THREE5.MeshStandardMaterial({ map: otherFace(), roughness: 0.8, emissive: 3353124, emissiveIntensity: 0.25 });
      faceMesh = new THREE5.Mesh(new THREE5.SphereGeometry(0.107 * hs, 32, 24, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.18, Math.PI * 0.62), fm);
      faceMesh.scale.set(0.93, 1.13, 1.06);
      faceMesh.position.y = 0.02;
      head.add(faceMesh);
    },
    // pose: map of joint -> [rx, ry, rz]; lerped in update
    pose(p, instant = false) {
      for (const j in J) {
        const v = p[j] || [0, 0, 0];
        fig.target[j] = v;
        if (instant) J[j].rotation.set(v[0], v[1], v[2]);
      }
      if (p.y != null) {
        fig.targetY = p.y * s;
        if (instant) body.position.y = p.y * s;
      } else {
        fig.targetY = 0;
        if (instant) body.position.y = 0;
      }
    },
    update(dt, t) {
      const a = 1 - Math.exp(-dt * 3);
      for (const j in fig.target) {
        const v = fig.target[j];
        const r = J[j].rotation;
        r.x += (v[0] - r.x) * a;
        r.y += (v[1] - r.y) * a;
        r.z += (v[2] - r.z) * a;
      }
      body.position.y += ((fig.targetY || 0) - body.position.y) * a;
      fig.opacity += (fig.targetOpacity - fig.opacity) * (1 - Math.exp(-dt * 2.5));
      const flick = kind === "warm" ? 0.85 + Math.sin(t * 13 + root.id) * 0.05 + (Math.random() < 0.02 ? -0.4 : 0) : 1;
      mat.opacity = k.opacity * fig.opacity * flick;
      root.visible = fig.opacity > 0.01;
      J.torso.scale.y = 1 + Math.sin(t * 1.6 + root.id) * 0.01;
    }
  };
  fig.pose(POSES.stand, true);
  return fig;
}
var P = Math.PI;
var POSES = {
  stand: { shL: [0, 0, 0.08], shR: [0, 0, -0.08], elL: [-0.1, 0, 0], elR: [-0.1, 0, 0] },
  measure: { torso: [0.35, 0, 0], head: [0.25, 0, 0], shR: [-1.9, 0, -0.1], elR: [-0.2, 0, 0], shL: [-0.3, 0, 0.1], hpL: [-0.35, 0, 0], hpR: [-0.35, 0, 0], knL: [0.4, 0, 0], knR: [0.4, 0, 0], y: -0.06 },
  straight: { shL: [0, 0, 0.02], shR: [0, 0, -0.02], head: [-0.08, 0, 0] },
  sit: { hpL: [-P / 2, 0, 0.05], hpR: [-P / 2, 0, -0.05], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-0.5, 0, 0.1], shR: [-0.5, 0, -0.1], elL: [-0.6, 0, 0], elR: [-0.6, 0, 0], y: -0.46 },
  sitHug: { torso: [0.2, 0, 0], head: [0.4, 0, 0], hpL: [-P / 2, 0, 0.1], hpR: [-P / 2, 0, -0.1], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-1.2, 0.5, 0.4], shR: [-1.2, -0.5, -0.4], elL: [-1.2, 0, 0], elR: [-1.2, 0, 0], y: -0.46 },
  clap: { shL: [-1.1, 0, -0.35], shR: [-1.1, 0, 0.35], elL: [-0.9, 0, 0], elR: [-0.9, 0, 0] },
  lean: { torso: [0.6, 0, 0], head: [0.3, 0, 0], shL: [-1, 0, 0], shR: [-1, 0, 0], elL: [-0.5, 0, 0], elR: [-0.5, 0, 0] },
  lie: { shL: [0, 0, 0.1], shR: [0, 0, -0.1] },
  wave: { shR: [-2.6, 0, -0.3], elR: [-0.4, 0, 0] }
};

// src/story.js
var $ = (id) => document.getElementById(id);
var V = (x, y, z) => new THREE6.Vector3(x, y, z);
var Story = class {
  constructor(game2) {
    this.g = game2;
    this.h = game2.house;
    this.s = game2.sound;
    this.R = game2.house.refs;
    this.st = game2.state;
    Object.assign(this.st, { mem: {}, noteRead: false, hasKey: false, phase: "arrive" });
    this.figs = [];
    this.h.past.forEach((o) => o.visible = false);
    game2.updaters.push((dt, t) => this.figs.forEach((f) => f.update(dt, t)));
    this.hintT = 0;
    this.wire();
  }
  // ---------------------------------------------------------------- props
  wire() {
    const g = this.g, h = this.h, R = this.R, st = this.st, N = () => g.name;
    h.interact(R.note, { prompt: () => "Read the note", act: () => this.readNote() });
    h.interact(R.heightMarks, { prompt: () => st.mem.marks ? "Pencil marks" : "Look at the pencil marks", act: () => st.mem.marks ? g.say("Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.") : this.memMarks(), enabled: () => !g.busy });
    h.interact(R.photo, { prompt: () => st.mem.photo ? "The photograph" : "Pick up the photograph", act: () => st.mem.photo ? g.say("Two children in the photo. One face has been scratched away with something sharp.") : this.memPhoto(), enabled: () => !g.busy });
    h.interact(R.drawing, { prompt: () => "Look at the drawing", act: () => g.say(`A crayon drawing. MOM. DAD. ${N().toUpperCase()}. And a fourth figure, scribbled over in black so hard the paper tore. Underneath, someone wrote <i>ME</i>.`, 7) });
    h.interact(R.bear, { prompt: () => "Your old bear", act: () => g.say("One eye is missing. The other has been sewn back on, facing the wall.") });
    h.interact(R.scrawl, { prompt: () => "The wall", act: () => g.say(`Your name. Over and over, in red crayon, pressed so hard the wax flaked.`), enabled: () => g.room === "nursery" });
    const bunkHit = new THREE6.Mesh(new THREE6.BoxGeometry(0.9, 0.5, 1.9), new THREE6.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    bunkHit.position.set(R.bunk.x, 0.55, 10);
    this.g.scene.add(bunkHit);
    h.interact(bunkHit, {
      prompt: () => st.phase === "finale" ? "Hide under the bed" : "Touch the bottom bunk",
      act: () => st.phase === "finale" ? this.finale() : this.memBunk(),
      enabled: () => !g.busy && (st.phase === "finale" || !st.mem.bunk)
    });
    h.interact(R.phone.group, { prompt: () => "Answer the phone", act: () => this.answerPhone(), enabled: () => !!this.ringing });
    h.interact(R.drawer.group, {
      prompt: () => R.drawer.target === 0 ? "Open the drawer" : R.key.visible ? "Take the key" : "Close the drawer",
      act: () => {
        const d = R.drawer;
        if (d.target === 0) {
          d.target = 1;
          this.s.creak(V(9.6, 0.9, 10), 0.4, 0.4);
          if (!st.phoned) setTimeout(() => g.say("Old receipts. A red hair ribbon. Not yours."), 500);
        } else if (R.key.visible) {
          R.key.visible = false;
          st.hasKey = true;
          R.nurseryDoor.locked = false;
          this.s.click();
          g.say("A small brass key. It's warm, like someone was holding it.");
          g.objective("Open the small room at the end of the hall.");
        } else {
          d.target = 0;
          this.s.thud(V(9.6, 0.9, 10), 0.2);
        }
      }
    });
    g.updaters.push((dt) => {
      const d = R.drawer;
      d.open += (d.target - d.open) * (1 - Math.exp(-dt * 6));
      d.group.position.x = 9.56 + d.open * 0.34;
    });
    h.interact(R.rocker.group, { prompt: () => st.mem.rocker ? "Stop the chair" : "Touch the rocking chair", act: () => st.mem.rocker ? this.stopChair() : this.memRocker(), enabled: () => !g.busy });
    g.updaters.push((dt, t) => {
      const r = R.rocker;
      r.rock *= Math.exp(-dt * (r.keep ? 0 : 0.4));
      r.group.rotation.x = Math.sin(t * 2.4) * 0.12 * r.rock;
    });
    h.interact(R.tv.mat ? this.tvMesh() : null, { prompt: () => "Turn off the TV", act: () => this.tvOff(), enabled: () => R.tv.on });
    g.updaters.push((dt) => {
      if (st.nurseryEntered) R.mobile.rotation.y += dt * 0.25;
    });
  }
  tvMesh() {
    let m = null;
    this.g.scene.traverse((o) => {
      if (o.isMesh && o.material === this.R.tv.mat) m = o;
    });
    return m || new THREE6.Object3D();
  }
  // ---------------------------------------------------------------- flow
  async begin() {
    const g = this.g;
    g.G.fade.value = 1;
    g.lockMove = true;
    g.lockLook = true;
    g.pos.set(13.25, 0, 6);
    g.yaw = Math.PI / 2;
    g.pitch = -0.05;
    await this.cards(["Twenty-three years since you last stood in this house.", "It sells on Monday.", "The realtor asked you to walk through it one last time."]);
    this.s.thud(V(14.2, 1, 6), 0.8);
    g.lockLook = false;
    g.tween(g.G.fade, "value", 0, 3.5);
    await g.wait(1.2);
    g.lightning(0.7);
    g.say("The front door clicks shut behind you.");
    g.lockMove = false;
    await g.wait(3);
    g.objective("The realtor left a note in the hall.");
    g.say('<span class="hint">WASD to move \xB7 Mouse or swipe to look around \xB7 E or tap to interact \xB7 F to toggle flashlight \xB7 Shift to run</span>', 6);
  }
  cards(lines, each = 3.6) {
    return new Promise(async (res) => {
      const el = $("cards");
      el.classList.remove("hidden");
      for (const l of lines) {
        el.innerHTML = `<p>${l}</p>`;
        await this.g.wait(0.05);
        el.firstChild.classList.add("in");
        await this.g.wait(each);
        el.firstChild.classList.remove("in");
        await this.g.wait(1.1);
      }
      el.classList.add("hidden");
      res();
    });
  }
  readNote() {
    const g = this.g;
    g.showNote(`<p>Hi!</p><p>Power is off until the sale on Monday, sorry. Please walk through and take anything you want to keep. The family said everything left is yours.</p><p>The little room at the end of the hall was locked when we got here. Key might be in the main bedroom?</p><p>Thanks so much,<br>Dana</p>`);
    if (!this.st.noteRead) {
      this.st.noteRead = true;
      g._noteCb = () => g.objective("Walk through the house. Every room.");
    }
  }
  memDone(id) {
    this.st.mem[id] = true;
    const n = ["marks", "photo", "bunk"].filter((k) => this.st.mem[k]).length;
    if (n === 3 && !this.st.phoned) this.g.wait(7).then(() => this.ringPhone());
    if (n === 1) this.g.wait(12).then(() => {
      this.s.door(this.R.bathDoor.pos, false);
      this.R.bathDoor.target = 0;
    });
  }
  // ---------------------------------------------------------------- memory plumbing
  async enter({ light, color = 16762506, power = 9, rain = 0.012 }) {
    const g = this.g;
    g.busy = true;
    g.lockMove = true;
    this.s.memoryIn();
    await g.tween(g.G.flash, "value", 0.9, 1.5);
    this.h.present.forEach((o) => o.visible = false);
    this.h.past.forEach((o) => o.visible = true);
    g.memLight.position.copy(light);
    g.memLight.color.set(color);
    g.memLight.intensity = power;
    this.savedFlash = g.flashOn;
    g.flashOn = false;
    g.moon.intensity = 0.15;
    g.hemi.intensity = 0.35;
    g.hemi.color.set(9071184);
    g.G.memory.value = 1;
    this.s.setRain(rain);
    this.s.setDread(0);
    await g.tween(g.G.flash, "value", 0, 1.8);
  }
  async exit(abrupt = true) {
    const g = this.g;
    if (abrupt) {
      g.G.distort.value = 1;
      this.s.sting(0.35);
      g.flicker = 0;
      await g.wait(0.45);
      g.G.flash.value = 0.95;
    } else {
      this.s.memoryOut();
      await g.tween(g.G.flash, "value", 0.9, 1.2);
    }
    this.h.present.forEach((o) => o.visible = true);
    this.h.past.forEach((o) => o.visible = false);
    this.clearFigs();
    g.memLight.intensity = 0;
    g.moon.intensity = g.moonBase;
    g.hemi.intensity = 0.2;
    g.hemi.color.set(4872312);
    g.flashOn = this.savedFlash ?? true;
    g.G.memory.value = 0;
    g.G.distort.value = 0;
    this.s.setRain(0.06);
    this.s.setDread(this.dread || 0.2);
    await g.tween(g.G.flash, "value", 0, abrupt ? 0.5 : 1.4);
    g.busy = false;
    g.lockMove = false;
  }
  fig(opts, x, z, rotY, pose = "stand", y = 0) {
    const f = makeFigure(opts);
    f.root.position.set(x, y, z);
    f.root.rotation.y = rotY;
    f.pose(POSES[pose], true);
    f.opacity = 0;
    f.targetOpacity = 1;
    this.g.scene.add(f.root);
    this.figs.push(f);
    return f;
  }
  clearFigs() {
    this.figs.forEach((f) => this.g.scene.remove(f.root));
    this.figs = [];
  }
  // turn a figure's head toward the camera (can go past what a neck should allow)
  look(f, over = 1) {
    const c = this.g.camera.position, p = new THREE6.Vector3();
    f.J.head.getWorldPosition(p);
    let a = Math.atan2(c.x - p.x, c.z - p.z) - f.root.rotation.y;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    const tilt = -Math.atan2(c.y - p.y, Math.hypot(c.x - p.x, c.z - p.z)) * 0.7;
    f.target.head = [tilt, a * over, 0];
  }
  async walk(f, x, z, speed = 0.9) {
    const r = f.root, sx = r.position.x, sz = r.position.z, d = Math.hypot(x - sx, z - sz);
    r.rotation.y = Math.atan2(x - sx, z - sz);
    const o = { k: 0 };
    let tt = 0;
    const up = (dt) => {
      tt += dt * speed * 7;
      const s = Math.sin(tt) * 0.45;
      f.J.hpL.rotation.x = s;
      f.J.hpR.rotation.x = -s;
      f.J.shL.rotation.x = -s * 0.6;
      f.J.shR.rotation.x = s * 0.6;
      r.position.x = sx + (x - sx) * o.k;
      r.position.z = sz + (z - sz) * o.k;
    };
    this.g.updaters.push(up);
    const steps = setInterval(() => this.s.footstep("wood", r.position, 0.35), 520 / speed);
    await this.g.tween(o, "k", 1, d / speed, (t) => t);
    clearInterval(steps);
    this.g.updaters.splice(this.g.updaters.indexOf(up), 1);
    f.J.hpL.rotation.x = f.J.hpR.rotation.x = f.J.shL.rotation.x = f.J.shR.rotation.x = 0;
  }
  faceCam() {
    const g = this.g;
    return { x: g.camera.position.x, z: g.camera.position.z };
  }
  // ---------------------------------------------------------------- MEMORY 1: the height marks
  async memMarks() {
    const g = this.g;
    await this.enter({ light: V(2.5, 2.3, 3.2) });
    const mom = this.fig({ h: 1.68 }, 3.68, 4.25, 0, "measure");
    const kid = this.fig({ h: 1.12, child: true }, 3.68, 4.74, Math.PI, "straight");
    await g.wait(1);
    await this.line("Mom", "Back against the wall. Heels on the floor.", 205, mom);
    await this.line("Mom", "Stand up straight, {name}.", 205, mom);
    this.s.click(V(3.68, 1.2, 4.9));
    await g.wait(0.3);
    this.s.click(V(3.7, 1.2, 4.9));
    await this.line("Mom", "Look at that. Taller than last year.", 205, mom, { hold: 0.4 });
    kid.targetOpacity = 0;
    this.walk(kid, 2.2, 3.6, 1.2);
    await g.wait(1.4);
    mom.target.head = [0.1, -0.4, 0];
    await this.line("Mom", "Now your turn.", 205, mom, { hold: 0.6 });
    const other = this.fig({ h: 1.18, kind: "cold", child: true }, 3.68, 4.74, Math.PI, "straight");
    other.opacity = 0;
    other.targetOpacity = 1;
    this.s.setDread(0.5);
    await g.wait(1.6);
    this.s.click(V(3.68, 1.3, 4.9));
    await this.line("Mom", "Oh, sweetheart. You've grown so much.", 190, mom, { hold: 0.8 });
    this.look(other);
    await g.wait(2.2);
    await this.exit(true);
    g.say("Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.", 7);
    this.dread = 0.25;
    this.memDone("marks");
  }
  // ---------------------------------------------------------------- MEMORY 2: the birthday
  async memPhoto() {
    const g = this.g, C = this.R.cake;
    await this.enter({ light: V(10.4, 2.3, 2.5), power: 3 });
    C.light.intensity = 1.6;
    C.flames.forEach((f) => f.visible = true);
    const flick = (dt, t) => {
      if (C.light.intensity > 0) C.light.intensity = 1.4 + Math.sin(t * 17) * 0.15 + Math.sin(t * 31) * 0.1;
    };
    g.updaters.push(flick);
    const dad = this.fig({ h: 1.82 }, 10.55, 1.45, 0, "clap");
    const mom = this.fig({ h: 1.68 }, 10.6, 3.55, Math.PI, "stand");
    const you = this.fig({ h: 1.1, child: true }, 8.82, 2.15, Math.PI / 2, "sit", 0);
    const other = this.fig({ h: 1.14, kind: "cold", child: true }, 8.82, 2.85, Math.PI / 2, "sit", 0);
    you.root.position.y = 0.2;
    other.root.position.y = 0.2;
    await g.wait(0.8);
    const dur = this.s.musicBox(BIRTHDAY, { tempo: 0.38, pos: V(10.5, 1, 2.5), vol: 0.18 });
    await this.line("Dad", "Happy birthday, kiddo!", 120, dad);
    await this.line("Mom", "Make a wish, {name}.", 205, mom);
    await g.wait(Math.max(0, dur - 4));
    await this.line("Mom", "Go on. Both of you. Blow them out together.", 205, mom, { hold: 0.3 });
    for (const f of C.flames) {
      f.visible = false;
      C.light.intensity *= 0.8;
      this.s.voice("f", { whisper: true, vol: 0.05, pos: V(10.5, 0.7, 2.5) });
      await g.wait(0.22);
    }
    C.light.intensity = 0;
    g.memLight.intensity = 0.4;
    await g.wait(1.4);
    await this.line("Mom", "What did you wish for?", 190, mom, { hold: 0.5 });
    this.look(other);
    await g.wait(1.2);
    await this.line("???", "That there was only one of us.", 150, other, { whisper: true, vol: 0.2 });
    g.updaters.splice(g.updaters.indexOf(flick), 1);
    await this.exit(true);
    g.say("In the photograph, one of the two children has had its face scratched away. You can't tell which one.", 7);
    this.dread = 0.35;
    this.memDone("photo");
    this.st.hallGhost = "armed";
    this.st.mirrorGhost = "armed";
  }
  // ---------------------------------------------------------------- MEMORY 3: the bunk bed
  async memBunk() {
    const g = this.g, B = this.R.bunk;
    await this.enter({ light: V(6.5, 0.3, 11.6), color: 9085183, power: 1.2, rain: 0.04 });
    const top = this.fig({ h: 1.12, child: true }, B.x, 10.85, 0, "lie", 1.45);
    top.root.rotation.set(-Math.PI / 2, 0, 0);
    top.root.position.set(B.x, 1.48, 10.85);
    const bot = this.fig({ h: 1.16, kind: "cold", child: true }, B.x, 10.85, 0, "lie", 0.63);
    bot.root.rotation.set(-Math.PI / 2, 0, 0);
    bot.root.position.set(B.x, 0.68, 10.85);
    await g.wait(1.5);
    await this.line("Below", "{name}... are you awake?", 260, bot, { whisper: true, vol: 0.16 });
    await this.line("You", "Go to sleep.", 300, top);
    await g.wait(1.2);
    await this.line("Below", "Mom says when you're gone, I get your bed.", 260, bot, { whisper: true, vol: 0.16 });
    await this.line("You", "I'm not going anywhere.", 300, top);
    await g.wait(2);
    await this.line("Below", "You will. She said she'd forget you. Like the others.", 240, bot, { whisper: true, vol: 0.18, hold: 0.6 });
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.2);
    await g.tween(bot.root.rotation, "x", -0.05, 2.2);
    this.look(bot);
    await g.wait(1.6);
    await this.exit(true);
    g.say("The bottom bunk is made up. Fresh sheets. You slept on the top. Nobody ever slept down here.", 7);
    this.dread = 0.45;
    this.memDone("bunk");
    this.st.bearTurn = "armed";
  }
  line(who, text, f0, fig, opts = {}) {
    const p = new THREE6.Vector3();
    if (fig) fig.J.head.getWorldPosition(p);
    return this.g.line(who, text, { f0, pos: fig ? p : null, vol: 0.12, ...opts });
  }
  // ---------------------------------------------------------------- the phone
  ringPhone() {
    if (this.ringing || this.st.phoned) return;
    this.ringing = this.s.phone(this.R.phone.pos);
    this.g.objective("The phone in the hall is ringing.");
  }
  async answerPhone() {
    const g = this.g;
    if (!this.ringing) return;
    this.ringing();
    this.ringing = null;
    this.st.phoned = true;
    this.R.phone.handset.position.y = 0.4;
    this.R.phone.handset.rotation.x = 0.6;
    g.lockMove = true;
    g.busy = true;
    const c = this.s.ctx, n = this.s.noiseSrc(), bp = this.s.filt("bandpass", 1800, 0.8), ng = this.s.out(null, 0);
    ng.gain.value = 0.05;
    n.connect(bp);
    bp.connect(ng);
    n.start();
    await g.wait(2.5);
    g.say("<i>...static. And breathing, very close to the receiver.</i>", 4);
    await g.wait(3.5);
    await g.line("Phone", "You're in my house.", { f0: 250, whisper: true, vol: 0.2 });
    await g.wait(1);
    await g.line("Phone", "She doesn't remember you. Why do you remember her?", { f0: 250, whisper: true, vol: 0.2 });
    ng.gain.setTargetAtTime(0, c.currentTime, 0.02);
    n.stop(c.currentTime + 0.2);
    this.s.click();
    this.s.thud(this.R.phone.pos, 0.3);
    this.R.phone.handset.position.y = 0.11;
    this.R.phone.handset.rotation.x = 0;
    g.busy = false;
    g.lockMove = false;
    this.R.key.visible = true;
    this.dread = 0.55;
    this.s.setDread(0.55);
    g.state.dread = true;
    g.objective("Find the key to the small room.");
    await g.wait(6);
    this.tvOn();
  }
  tvOn() {
    const T = this.R.tv;
    if (T.on) return;
    T.on = true;
    const c = this.s.ctx, n = this.s.noiseSrc(), f = this.s.filt("highpass", 1200), g = this.s.out(T.pos, 0.2);
    g.gain.value = 0.05;
    n.connect(f);
    f.connect(g);
    n.start();
    T.stop = () => {
      g.gain.setTargetAtTime(0, c.currentTime, 0.02);
      n.stop(c.currentTime + 0.2);
    };
    const ctx = T.canvas.getContext("2d"), id = ctx.createImageData(128, 96);
    T.upd = (dt, t) => {
      if (!T.on) return;
      for (let i = 0; i < id.data.length; i += 4) {
        const v = Math.random() * 255;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
        id.data[i + 3] = 255;
      }
      ctx.putImageData(id, 0, 0);
      T.tex.needsUpdate = true;
      T.light.intensity = 0.8 + Math.random() * 0.5;
    };
    this.g.updaters.push(T.upd);
    T.mat.emissiveIntensity = 1.1;
    this.s.click(T.pos);
  }
  tvOff() {
    const T = this.R.tv;
    T.on = false;
    T.stop && T.stop();
    T.mat.emissiveIntensity = 0;
    T.light.intensity = 0;
    this.s.click(T.pos);
    this.g.say("The plug is lying on the floor beside the socket.", 4);
  }
  // ---------------------------------------------------------------- MEMORY 4: the nursery
  async memRocker() {
    const g = this.g, Rk = this.R.rocker;
    await this.enter({ light: V(-2, 2.3, 6), power: 3.5 });
    Rk.rock = 1;
    Rk.keep = true;
    const mom = this.fig({ h: 1.68 }, -3, 6.9, Math.PI * 0.82, "sitHug", 0);
    const held = this.fig({ h: 0.78, kind: "cold", child: true }, 0, 0, 0, "sit");
    mom.J.torso.add(held.root);
    held.root.position.set(0, -0.12, 0.24);
    held.root.rotation.set(0.2, Math.PI, 0);
    held.root.scale.setScalar(0.85);
    const you = this.fig({ h: 1.12, child: true }, -0.45, 6, -Math.PI / 2, "stand");
    const rockUp = (dt, t) => {
      mom.root.rotation.x = Math.sin(t * 2.4) * 0.12;
      mom.root.position.y = Math.sin(t * 2.4) * 0.02;
    };
    g.updaters.push(rockUp);
    this.s.rocking(Rk.pos, 10);
    this.s.musicBox(LULLABY, { tempo: 0.55, detune: 0.4, pos: V(-2, 1, 4.5), vol: 0.15 });
    await g.wait(1.5);
    await this.line("Mom", "Shh. There you are. There you are.", 185, mom, { hold: 0.5 });
    await this.line("Mom", "My sweet one. My real one.", 185, mom, { hold: 0.8 });
    await g.wait(1.2);
    await this.line("You", "Mom?", 300, you, { hold: 0.6 });
    await g.wait(1.4);
    await this.line("Mom", "Go back to bed, {name}.", 175, mom);
    await this.line("Mom", "We don't need you anymore.", 165, mom, { hold: 0.4 });
    const h0 = mom.J.head.rotation.y;
    let a = 0;
    const turn = (dt) => {
      a = Math.min(Math.PI * 1.02, a + dt * 0.7);
      mom.target.head = [0, h0 + a, 0];
    };
    g.updaters.push(turn);
    this.s.creak(Rk.pos, 0.5, 2.6);
    await g.wait(4.2);
    g.updaters.splice(g.updaters.indexOf(turn), 1);
    g.updaters.splice(g.updaters.indexOf(rockUp), 1);
    await this.exit(true);
    Rk.rock = 1;
    Rk.keep = true;
    this.s.rocking(Rk.pos, 6);
    this.st.mem.rocker = true;
    this.st.phase = "leave";
    this.dread = 0.7;
    this.s.setDread(0.7);
    g.say("The chair keeps rocking.", 4);
    await g.wait(4);
    g.objective("Leave the house.");
  }
  stopChair() {
    const Rk = this.R.rocker;
    Rk.keep = false;
    Rk.rock = 0;
    this.s.creak(Rk.pos, 0.3, 0.3);
    this.g.say("It stops. When you let go, it starts again.");
    setTimeout(() => {
      Rk.rock = 1;
      Rk.keep = true;
    }, 2500);
  }
  // ---------------------------------------------------------------- the front door & finale
  async frontDoor() {
    const g = this.g, st = this.st;
    if (st.phase !== "leave") {
      g.say(st.noteRead ? "Not yet. You promised you'd see every room." : "Locked. The realtor locked it behind you.");
      return;
    }
    if (this.finaleArmed) {
      g.say("It won't open.");
      return;
    }
    this.finaleArmed = true;
    g.say("The lock turns under your hand. Then, slowly, it turns back.", 4);
    this.s.click(V(14, 1, 6));
    await g.wait(0.6);
    this.s.click(V(14, 1, 6));
    await g.wait(2.5);
    const D = this.R.childDoor;
    D.slam = true;
    D.target = 1;
    this.s.thud(D.pos, 1);
    this.s.sting(0.25);
    await g.wait(1.5);
    this.s.musicBox(LULLABY, { tempo: 0.6, detune: 0.7, pos: V(5.5, 0.8, 10), vol: 0.16 });
    this.R.bunk.blanket.scale.y = 4;
    this.R.bunk.blanket.position.y = 0.7;
    st.phase = "finale";
    g.objective("Go to your room.");
  }
  async finale() {
    const g = this.g, B = this.R.bunk;
    g.busy = true;
    g.lockMove = true;
    this.R.bunk.blanket.scale.y = 1;
    this.R.bunk.blanket.position.y = 0.63;
    this.s.footstep("wood", V(B.x + 0.6, 0, 10), 1);
    await g.tween(g.G.fade, "value", 1, 0.8);
    g.camOverride = { pos: V(B.x - 0.05, 0.17, 10.05) };
    g.yaw = -Math.PI / 2;
    g.pitch = 0.04;
    g.flashOn = true;
    g.flashPower = 0.55;
    const clamp2 = () => {
      const c = -Math.PI / 2;
      g.yaw = Math.max(c - 0.7, Math.min(c + 0.7, g.yaw));
      g.pitch = Math.max(-0.25, Math.min(0.35, g.pitch));
    };
    g.updaters.push(clamp2);
    const D = this.R.childDoor;
    D.target = 0;
    D.amt = 0;
    await g.tween(g.G.fade, "value", 0, 1.2);
    this.s.heartbeat(0.4);
    await g.wait(1.2);
    this.s.heartbeat(0.45);
    await g.wait(1.4);
    await this.enter({ light: V(6.8, 2.3, 9.5), power: 6 });
    D.target = 1;
    D.amt = 1;
    const mom = this.fig({ h: 1.68 }, 6.5, 7.4, 0, "stand");
    const dad = this.fig({ h: 1.82 }, 6.8, 7.2, 0, "stand");
    const other = this.fig({ h: 1.16, kind: "cold", child: true }, 6.3, 7.6, 0, "stand");
    await Promise.all([this.walk(other, 5.4, 10.4, 0.8), this.walk(mom, 5.55, 9.7, 0.8), g.wait(0.6).then(() => this.walk(dad, 6.2, 10.9, 0.8))]);
    other.targetOpacity = 0;
    this.s.creak(V(B.x, 0.5, 10), 0.8, 1.4);
    await g.wait(0.5);
    this.s.thud(V(B.x, 0.5, 10), 0.3);
    mom.root.rotation.y = -Math.PI / 2;
    dad.root.rotation.y = -Math.PI / 2;
    await this.line("Mom", "In you get.", 205, mom);
    mom.pose(POSES.lean);
    await this.line("Dad", "Big day tomorrow. Lots of new things.", 120, dad);
    await this.line("Mom", "Goodnight, {name}.", 200, mom, { hold: 0.6 });
    await this.line("Dad", "Sleep tight, {name}.", 118, dad, { hold: 0.4 });
    await this.line(g.name, "Goodnight, Mom. Goodnight, Dad.", 255, null, { whisper: true, pos: V(B.x, 0.7, 10), vol: 0.14, hold: 0.8 });
    mom.pose(POSES.stand);
    await Promise.all([this.walk(mom, 6.5, 7.5, 0.8), this.walk(dad, 6.7, 7.6, 0.8)]);
    mom.targetOpacity = 0;
    dad.targetOpacity = 0;
    D.target = 0;
    this.s.door(D.pos, false);
    await g.wait(1);
    g.tween(g.memLight, "intensity", 0, 2.5);
    g.tween(g.G.memory, "value", 0, 3);
    this.s.setRain(0.03);
    await g.wait(3);
    this.h.present.forEach((o) => o.visible = true);
    this.h.past.forEach((o) => o.visible = false);
    this.clearFigs();
    g.moon.intensity = g.moonBase;
    g.hemi.intensity = 0.2;
    g.hemi.color.set(4872312);
    this.s.setDread(0.9);
    for (let i = 0; i < 5; i++) {
      this.s.heartbeat(0.5 + i * 0.08);
      await g.wait(1 - i * 0.08);
    }
    this.s.creak(V(B.x, 0.6, 10), 0.6, 1.6);
    await g.wait(2.2);
    const head = this.makeHangingHead();
    head.position.set(B.x + 0.68, 0.95, 10.05);
    g.scene.add(head);
    this.s.creak(V(B.x + 0.6, 0.6, 10), 0.4, 2);
    g.yaw = -Math.PI / 2;
    g.flashOn = true;
    g.flashPower = 0.6;
    await g.tween(head.position, "y", 0.33, 3.2, (t) => 1 - Math.pow(1 - t, 3));
    await g.wait(1.2);
    await this.g.line("", `${g.name}.`, { whisper: true, vol: 0.25, pos: head.position, f0: 240 });
    await g.wait(0.6);
    await this.g.line("", "It's my turn to remember you.", { whisper: true, vol: 0.28, pos: head.position, f0: 240, gap: 0 });
    g.tween(head.position, "x", B.x + 0.38, 0.25, (t) => t);
    g.G.distort.value = 1;
    this.s.sting(1);
    await g.wait(0.22);
    g.G.fade.value = 1;
    this.s.silence(4);
    g.ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    await g.wait(3);
    this.epilogue();
  }
  makeHangingHead() {
    const outer = new THREE6.Group();
    outer.rotation.y = -Math.PI / 2;
    const inner = new THREE6.Group();
    inner.rotation.z = Math.PI;
    outer.add(inner);
    const skin = new THREE6.MeshStandardMaterial({ color: 14209218, roughness: 0.75 });
    const face = new THREE6.Mesh(new THREE6.SphereGeometry(0.11, 40, 30, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.12, Math.PI * 0.7), new THREE6.MeshStandardMaterial({ map: otherFace(), roughness: 0.7 }));
    face.scale.set(0.9, 1.15, 1);
    inner.add(face);
    const back = new THREE6.Mesh(new THREE6.SphereGeometry(0.108, 30, 20), skin);
    back.scale.set(0.9, 1.14, 0.98);
    inner.add(back);
    const hairM = new THREE6.MeshStandardMaterial({ color: 722950, roughness: 0.6 });
    const cap = new THREE6.Mesh(new THREE6.SphereGeometry(0.115, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
    cap.position.set(0, 0.02, -0.01);
    cap.rotation.x = -0.35;
    inner.add(cap);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.06 + Math.random() * 0.05, l = 0.25 + Math.random() * 0.35;
      const s = new THREE6.Mesh(new THREE6.CylinderGeometry(4e-3, 15e-4, l, 4), hairM);
      s.position.set(Math.cos(a) * r, 0.1 + l / 2, Math.sin(a) * r * 0.9 - 0.02);
      s.rotation.set((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2);
      inner.add(s);
    }
    const neck = new THREE6.Mesh(new THREE6.CylinderGeometry(0.04, 0.045, 0.5), new THREE6.MeshStandardMaterial({ color: 2106412, roughness: 0.9 }));
    neck.position.y = -0.33;
    inner.add(neck);
    outer.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return outer;
  }
  async epilogue() {
    const g = this.g;
    await this.cards(["Monday."], 2.8);
    const el = $("cards");
    el.classList.remove("hidden");
    el.innerHTML = `<div class="vm in"><div class="vmh">1 new voicemail &middot; Dana (Agency) &middot; 9:14 AM</div>
      <p>"Hi, it's Dana. Quick thing, a bit odd. I mentioned you to the family and they were... confused. They said they only ever had the one child."</p>
      <p>"Anyway! The buyers loved the house. Their little one has already picked out a room."</p></div>`;
    await g.wait(11);
    el.innerHTML = `<div class="end in"><h1>THE HOUSE REMEMBERS YOU</h1><p>Thank you for playing.</p><button id="again">Walk through again</button></div>`;
    $("again").onclick = () => location.reload();
  }
  // ---------------------------------------------------------------- ambient scares & triggers
  update(dt) {
    const g = this.g, st = this.st, R = this.R;
    if (g.busy) return;
    const cam = g.camera, fwd = new THREE6.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.hintT -= dt;
    if (this.hintT <= 0 && st.noteRead) {
      this.hintT = 4 + Math.random() * 3;
      const spots = [];
      if (!st.mem.marks) spots.push(V(3.68, 1.2, 4.85));
      if (!st.mem.photo) spots.push(V(13.6, 1.45, 2.55));
      if (!st.mem.bunk) spots.push(V(R.bunk.x, 0.7, 10));
      if (st.nurseryEntered && !st.mem.rocker) spots.push(R.rocker.pos);
      for (const p of spots) if (p.distanceTo(cam.position) < 4.5) {
        this.s.musicBox([[76, 79, 72, 74][Math.random() * 4 | 0]], { pos: p, vol: 0.09 });
        break;
      }
    }
    if (st.hallGhost === "armed" && g.room === "hall" && g.pos.x > 6 && fwd.x < -0.9) {
      st.hallGhost = "done";
      this.hallGhost();
    }
    if (st.mirrorGhost === "armed" && g.room === "bath" && g.pos.z < 9.8 && g.pos.x < 1.9 && fwd.x < -0.85) {
      st.mirrorGhost = "done";
      this.mirrorGhost();
    }
    if (!st.nurseryEntered && g.room === "nursery") {
      st.nurseryEntered = true;
      this.s.musicBox(LULLABY, { tempo: 0.62, detune: 0.5, pos: V(-2, 1.2, 4.5), vol: 0.13 });
      g.objective("");
      setTimeout(() => g.say("The mobile above the crib is turning. There is no draught."), 2500);
    }
    if (st.bearTurn === "armed" && g.room !== "child" && g.room) {
      st.bearTurn = "done";
      R.bear.rotation.y = Math.PI * 0.95;
      R.bear.position.set(6.4, 0, 11.6);
    }
    if (this.dread >= 0.45) {
      this.overT = (this.overT ?? 25) - dt;
      if (this.overT <= 0) {
        this.overT = 30 + Math.random() * 40;
        const a = V(g.pos.x - 3, CEIL_Y, g.pos.z), b = V(g.pos.x + 3, CEIL_Y, g.pos.z + 1);
        this.s.childSteps(a, b, 9);
      }
    }
    this.ltT = (this.ltT ?? 18) - dt;
    if (this.ltT <= 0) {
      this.ltT = 25 + Math.random() * 40;
      g.lightning(0.6 + Math.random() * 0.5);
    }
  }
  async hallGhost() {
    const g = this.g;
    g.flashPower = 0;
    g.flicker = 0;
    this.s.click();
    const f = this.fig({ h: 1.16, kind: "cold", child: true }, 0.55, 6, Math.PI / 2, "stand");
    f.opacity = 1;
    f.targetOpacity = 1;
    f.update(0, 0);
    await g.wait(0.9);
    g.flashPower = 1;
    this.s.click();
    await g.wait(0.55);
    this.s.sting(0.18);
    g.flashPower = 0;
    await g.wait(0.12);
    g.scene.remove(f.root);
    this.figs.splice(this.figs.indexOf(f), 1);
    this.s.childSteps(V(0.5, 0, 6), V(0.2, 0, 5.2), 6);
    await g.wait(0.8);
    g.flashPower = 1;
  }
  async mirrorGhost() {
    const g = this.g, M = this.R.mirror;
    const fwd = new THREE6.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
    fwd.y = 0;
    fwd.normalize();
    const f = makeFigure({ h: 1.18, kind: "cold", child: true });
    f.root.position.set(g.pos.x - fwd.x * 0.75, 0, g.pos.z - fwd.z * 0.75);
    f.root.rotation.y = Math.atan2(fwd.x, fwd.z);
    f.opacity = 1;
    f.targetOpacity = 1;
    f.update(0, 0);
    f.root.visible = false;
    g.scene.add(f.root);
    const orig = M.onBeforeRender;
    M.onBeforeRender = function(...a) {
      f.root.visible = true;
      orig.apply(this, a);
      f.root.visible = false;
    };
    await g.wait(1.3);
    this.s.sting(0.22);
    await g.wait(0.9);
    this.s.whisper(f.root.position.clone().setY(1), 0.3);
    await g.wait(1);
    M.onBeforeRender = orig;
    g.scene.remove(f.root);
  }
};
var CEIL_Y = 2.9;

// src/main.js
var $2 = (id) => document.getElementById(id);
var EYE = 1.62;
var GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, vignette: { value: 0.85 }, memory: { value: 0 }, fade: { value: 0 }, flash: { value: 0 }, distort: { value: 0 }, res: { value: new THREE7.Vector2(1, 1) } },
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
    }`
};
var Game = class {
  constructor() {
    this.time = 0;
    this.paused = true;
    this.started = false;
    this.keys = {};
    this.yaw = Math.PI / 2;
    this.pitch = 0;
    this.pos = new THREE7.Vector3(13.2, 0, 6);
    this.vel = new THREE7.Vector2();
    this.bob = 0;
    this.bobAmt = 0;
    this.lastStepSign = 1;
    this.lockMove = false;
    this.lockLook = false;
    this.camOverride = null;
    this.waits = [];
    this.tweens = [];
    this.updaters = [];
    this.flashOn = true;
    this.state = {};
    this.sound = new Sound();
    this.setupRenderer();
    this.setupInput();
  }
  setupRenderer() {
    const r = this.renderer = new THREE7.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE7.PCFShadowMap;
    r.toneMapping = THREE7.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.outputColorSpace = THREE7.SRGBColorSpace;
    $2("game").appendChild(r.domElement);
    setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    const s = this.scene = new THREE7.Scene();
    s.background = new THREE7.Color(197638);
    s.fog = new THREE7.FogExp2(329482, 0.045);
    const c = this.camera = new THREE7.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 90);
    c.rotation.order = "YXZ";
    s.add(c);
    this.hemi = new THREE7.HemisphereLight(4872312, 1183242, 0.2);
    s.add(this.hemi);
    const moon = this.moon = new THREE7.DirectionalLight(11058400, 1.6);
    moon.position.set(-9, 13, -11);
    moon.target.position.set(6, 0, 6);
    s.add(moon.target);
    moon.castShadow = true;
    moon.shadow.mapSize.set(4096, 4096);
    Object.assign(moon.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
    moon.shadow.bias = -4e-4;
    moon.shadow.normalBias = 0.03;
    moon.shadow.autoUpdate = false;
    moon.shadow.needsUpdate = true;
    moon.shadow.radius = 3;
    s.add(moon);
    this.moonBase = 1.6;
    const fl = this.flash = new THREE7.SpotLight(16773336, 22, 22, 0.52, 0.6, 2);
    fl.map = flashlightCookie();
    fl.castShadow = true;
    fl.shadow.mapSize.set(2048, 2048);
    fl.shadow.camera.near = 0.1;
    fl.shadow.camera.far = 22;
    fl.shadow.bias = -2e-4;
    fl.shadow.normalBias = 0.02;
    fl.shadow.radius = 2;
    s.add(fl);
    s.add(fl.target);
    this.flashDir = new THREE7.Vector3(0, 0, -1);
    this.bounce = new THREE7.PointLight(16771276, 0.5, 5, 2);
    s.add(this.bounce);
    this.flashPower = 1;
    this.flicker = 0;
    const pm = new THREE7.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.012;
    this.memLight = new THREE7.PointLight(16762506, 0, 12, 1.6);
    this.memLight.position.set(0, 2.3, 0);
    s.add(this.memLight);
    const rt = new THREE7.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE7.HalfFloatType });
    const comp = this.composer = new EffectComposer(r, rt);
    comp.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    comp.addPass(new RenderPass(s, c));
    const ao = this.ao = new GTAOPass(s, c, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    ao.blendIntensity = 1;
    const aoRender = ao.render.bind(ao);
    ao.render = (...a) => {
      const hide = [this.dust, ...this.vol ? this.vol.all : []];
      hide.forEach((o) => (o._v = o.visible, o.visible = false));
      aoRender(...a);
      hide.forEach((o) => o.visible = o._v);
    };
    comp.addPass(ao);
    this.bloom = new UnrealBloomPass(new THREE7.Vector2(innerWidth, innerHeight), 0.45, 0.6, 0.82);
    comp.addPass(this.bloom);
    comp.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    comp.addPass(this.grade);
    this.G = this.grade.uniforms;
    this.G.res.value.set(innerWidth, innerHeight);
    const N = 900, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = Math.random() * 8 - 4;
      pos[i * 3 + 1] = Math.random() * 2.6;
      pos[i * 3 + 2] = Math.random() * 8 - 4;
      seed[i] = Math.random();
    }
    const dg = new THREE7.BufferGeometry();
    dg.setAttribute("position", new THREE7.BufferAttribute(pos, 3));
    dg.setAttribute("seed", new THREE7.BufferAttribute(seed, 1));
    this.dustU = { time: { value: 0 }, center: { value: new THREE7.Vector3() }, lpos: { value: new THREE7.Vector3() }, ldir: { value: new THREE7.Vector3() }, on: { value: 1 } };
    const dm = new THREE7.ShaderMaterial({
      uniforms: this.dustU,
      transparent: true,
      depthWrite: false,
      blending: THREE7.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time; uniform vec3 center, lpos, ldir; uniform float on; varying float vA;
        void main(){ vec3 p = position; p.x += sin(time*0.11 + seed*40.0)*0.4; p.y += sin(time*0.07 + seed*17.0)*0.25; p.z += cos(time*0.09 + seed*23.0)*0.4;
          p.xz = mod(p.xz - center.xz + 4.0, 8.0) - 4.0 + center.xz; p.y = mod(p.y, 2.6);
          vec3 tl = p - lpos; float dist = length(tl); float cosA = dot(tl/dist, ldir);
          vA = on * smoothstep(0.86, 0.95, cosA) * smoothstep(9.0, 0.5, dist) * (0.4 + 0.6*fract(seed*91.0));
          vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (0.8 + seed*1.4) * (2.2 / -mv.z); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0,0.95,0.85), vA * (1.0 - d*2.0) * 0.35); }`
    });
    this.dust = new THREE7.Points(dg, dm);
    this.dust.frustumCulled = false;
    s.add(this.dust);
    this.ray = new THREE7.Raycaster();
    this.ray.far = 2.1;
    addEventListener("resize", () => {
      c.aspect = innerWidth / innerHeight;
      c.updateProjectionMatrix();
      r.setSize(innerWidth, innerHeight);
      comp.setSize(innerWidth, innerHeight);
      ao.setSize(innerWidth, innerHeight);
      this.G.res.value.set(innerWidth, innerHeight);
    });
  }
  setupInput() {
    const el = this.renderer.domElement;
    addEventListener("keydown", (e) => {
      this.keys[e.code] = true;
      if (!this.started) return;
      if (e.code === "KeyE" && !e.repeat) this.use();
      if (e.code === "KeyF" && !e.repeat && !this.lockMove) {
        this.flashOn = !this.flashOn;
        this.sound.click();
      }
      if ((e.code === "Escape" || e.code === "KeyP") && !document.pointerLockElement && !this.paused) this.pause();
      if (e.code === "Space" && this.noteOpen) this.closeNote();
    });
    addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });
    el.addEventListener("mousedown", (e) => {
      if (this.started && !this.paused && e.button === 0) {
        if (document.pointerLockElement) this.use();
        else this.lock();
      }
      this.drag = true;
    });
    addEventListener("mouseup", () => {
      this.drag = false;
    });
    addEventListener("mousemove", (e) => {
      if (!this.started || this.paused || this.lockLook) return;
      if (document.pointerLockElement || this.drag) {
        this.yaw -= e.movementX * 22e-4;
        this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * 22e-4));
      }
    });
    let tId = null, tx = 0, ty = 0, tMoved = 0, tStart = 0;
    el.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (tId !== null) return;
      const t = e.changedTouches[0];
      tId = t.identifier;
      tx = t.clientX;
      ty = t.clientY;
      tMoved = 0;
      tStart = performance.now();
    }, { passive: false });
    el.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier !== tId) continue;
        const dx = t.clientX - tx, dy = t.clientY - ty;
        tx = t.clientX;
        ty = t.clientY;
        tMoved += Math.abs(dx) + Math.abs(dy);
        if (!this.started || this.paused || this.lockLook) continue;
        this.yaw -= dx * 5e-3;
        this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * 5e-3));
      }
    }, { passive: false });
    const tEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier !== tId) continue;
        tId = null;
        if (e.type === "touchend" && tMoved < 12 && performance.now() - tStart < 350 && this.started && !this.paused) this.use();
      }
    };
    el.addEventListener("touchend", tEnd);
    el.addEventListener("touchcancel", tEnd);
    document.addEventListener("pointerlockchange", () => {
      if (!document.pointerLockElement && this.started && !this.paused && !this.ending) this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.started && !this.paused) this.pause();
    });
    $2("pause").addEventListener("click", () => this.resume());
    $2("noteClose").addEventListener("click", () => this.closeNote());
  }
  lock() {
    try {
      const p = this.renderer.domElement.requestPointerLock();
      if (p && p.catch) p.catch(() => {
      });
    } catch (e) {
    }
  }
  pause() {
    this.paused = true;
    $2("pause").classList.remove("hidden");
    if (this.sound.ctx) this.sound.ctx.suspend();
  }
  resume() {
    this.paused = false;
    $2("pause").classList.add("hidden");
    if (this.sound.ctx) this.sound.ctx.resume();
    this.lock();
  }
  // ---------------- scripting helpers ----------------
  wait(s) {
    return new Promise((r) => this.waits.push({ t: this.time + s, r }));
  }
  tween(obj, key, to, dur, ease = (t) => t * t * (3 - 2 * t)) {
    return new Promise((r) => {
      this.tweens = this.tweens.filter((tw) => !(tw.obj === obj && tw.key === key));
      this.tweens.push({ obj, key, from: obj[key], to, dur, t: 0, ease, r });
    });
  }
  say(text, dur) {
    if (!text) return;
    const el = $2("sub");
    el.innerHTML = text;
    el.classList.add("show");
    clearTimeout(this._subT);
    this._subT = setTimeout(() => el.classList.remove("show"), (dur || Math.max(3, text.length * 0.065)) * 1e3);
  }
  // spoken line in a memory: muffled voice + subtitle
  async line(who, text, opts = {}) {
    const t = text.replace(/\{name\}/g, this.name);
    const v = this.sound.voice(t, opts) || t.length * 0.06;
    const el = $2("sub");
    el.innerHTML = `<span class="who">${who}</span>${t}`;
    el.classList.add("show");
    clearTimeout(this._subT);
    await this.wait(Math.max(1.6, v + 0.6) + (opts.hold || 0));
    el.classList.remove("show");
    await this.wait(opts.gap ?? 0.35);
  }
  objective(text) {
    const el = $2("obj");
    el.classList.remove("show");
    setTimeout(() => {
      el.textContent = text;
      if (text) el.classList.add("show");
    }, 600);
  }
  showNote(html) {
    this.noteOpen = true;
    $2("noteText").innerHTML = html;
    $2("note").classList.remove("hidden");
  }
  closeNote() {
    this.noteOpen = false;
    $2("note").classList.add("hidden");
    if (this._noteCb) {
      const cb = this._noteCb;
      this._noteCb = null;
      cb();
    }
  }
  async lightning(strength = 1) {
    const base = this.moonBase;
    const seq = [[6, 0.06], [0.5, 0.08], [12, 0.05], [3, 0.12], [8, 0.06], [base, 0]];
    this.sound.thunder(0.6 + Math.random() * 1.6, 0.6 + strength * 0.5);
    for (const [v, d] of seq) {
      this.moon.intensity = v === base ? base : v * strength;
      this.hemi.intensity = v === base ? 0.2 : 0.2 + v * 0.05 * strength;
      this.house.refs.sky.material.color.setScalar(v === base ? 0.6 : 0.6 + v * 0.15);
      await this.wait(d || 1e-3);
    }
  }
  frontDoorLocked() {
    this.story.frontDoor();
  }
  // ---------------- start ----------------
  async boot(name) {
    this.name = name;
    $2("loading").classList.remove("hidden");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.house = new House(this.scene, name);
    this.vol = new Volumetrics(this.scene, this.house, this.moon);
    this.renderer.compile(this.scene, this.camera);
    this.story = new Story(this);
    $2("loading").classList.add("hidden");
    this.started = true;
    this.paused = false;
    this.lock();
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    this.story.begin();
  }
  // ---------------- per-frame ----------------
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.last) / 1e3) * (this.timeScale || 1);
    this.last = now;
    if (!this.paused) this.update(dt);
    this.composer.render();
  }
  collide(x, z, r) {
    for (const c of this.house.colliders) {
      if (!c.on) continue;
      const nx = Math.max(c.x0, Math.min(x, c.x1)), nz = Math.max(c.z0, Math.min(z, c.z1));
      const dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2), push = r - d;
          x += dx / d * push;
          z += dz / d * push;
        } else {
          const l = x - c.x0, rr2 = c.x1 - x, t = z - c.z0, b = c.z1 - z, m = Math.min(l, rr2, t, b);
          if (m === l) x = c.x0 - r;
          else if (m === rr2) x = c.x1 + r;
          else if (m === t) z = c.z0 - r;
          else z = c.z1 + r;
        }
      }
    }
    return [x, z];
  }
  update(dt) {
    this.time += dt;
    const K = this.keys;
    for (const w of this.waits.slice()) if (this.time >= w.t) {
      this.waits.splice(this.waits.indexOf(w), 1);
      w.r();
    }
    for (const tw of this.tweens.slice()) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.obj[tw.key] = tw.from + (tw.to - tw.from) * tw.ease(k);
      if (k >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.r();
      }
    }
    for (const u of this.updaters) u(dt, this.time);
    if (!this.lockLook) {
      if (K.ArrowLeft) this.yaw += dt * 1.8;
      if (K.ArrowRight) this.yaw -= dt * 1.8;
      if (K.ArrowUp) this.pitch = Math.min(1.35, this.pitch + dt * 1.2);
      if (K.ArrowDown) this.pitch = Math.max(-1.35, this.pitch - dt * 1.2);
    }
    let mx = 0, mz = 0;
    if (!this.lockMove && !this.noteOpen) {
      const f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), s = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = -sy * f + cy * s;
      mz = -cy * f - sy * s;
      const l = Math.hypot(mx, mz);
      if (l > 0) {
        mx /= l;
        mz /= l;
      }
    }
    const speed = K.ShiftLeft || K.ShiftRight ? 2.5 : 1.45;
    const acc = 1 - Math.exp(-dt * 9);
    this.vel.x += (mx * speed - this.vel.x) * acc;
    this.vel.y += (mz * speed - this.vel.y) * acc;
    let [nx, nz] = this.collide(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.y * dt, 0.24);
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    this.pos.x = nx;
    this.pos.z = nz;
    const sp = moved / Math.max(dt, 1e-4);
    this.bobAmt += ((sp > 0.2 ? Math.min(1, sp / 2) : 0) - this.bobAmt) * (1 - Math.exp(-dt * 6));
    this.bob += sp * dt * 5.6;
    const sgn = Math.sign(Math.sin(this.bob));
    if (sgn !== this.lastStepSign && this.bobAmt > 0.25) {
      this.lastStepSign = sgn;
      this.sound.footstep(this.house.surfaceAt(this.pos.x, this.pos.z), { x: this.pos.x, y: 0.1, z: this.pos.z }, 0.6 + this.bobAmt * 0.5);
    }
    const cam = this.camera;
    if (this.camOverride) {
      cam.position.copy(this.camOverride.pos);
    } else {
      const breathe = Math.sin(this.time * 1.4) * 6e-3;
      cam.position.set(this.pos.x, EYE + Math.abs(Math.sin(this.bob)) * 0.035 * this.bobAmt - 0.017 * this.bobAmt + breathe, this.pos.z);
    }
    cam.rotation.y = this.yaw + Math.sin(this.time * 0.6) * 3e-3;
    cam.rotation.x = this.pitch + Math.sin(this.time * 0.8) * 2e-3;
    cam.rotation.z = Math.sin(this.bob) * 7e-3 * this.bobAmt;
    cam.updateMatrixWorld();
    const fwd = new THREE7.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.sound.setListener(cam.position, fwd);
    this.flashDir.lerp(fwd, 1 - Math.exp(-dt * 14)).normalize();
    const handOff = new THREE7.Vector3(0.16, -0.18, 0.05).applyQuaternion(cam.quaternion);
    this.flash.position.copy(cam.position).add(handOff);
    this.flash.target.position.copy(this.flash.position).addScaledVector(this.flashDir, 5);
    this.flicker -= dt;
    if (this.flicker <= 0 && Math.random() < dt * (this.state.dread ? 0.5 : 0.04)) this.flicker = 0.05 + Math.random() * 0.25;
    const fk = this.flicker > 0 ? 0.1 + Math.random() * 0.4 : 1;
    const on = this.flashOn ? this.flashPower * fk : 0;
    this.flash.intensity = 34 * on;
    this.bounce.intensity = 0.55 * on;
    this.bounce.position.copy(cam.position).addScaledVector(fwd, 1);
    this.dustU.time.value = this.time;
    this.dustU.center.value.copy(cam.position);
    this.dustU.lpos.value.copy(this.flash.position);
    this.dustU.ldir.value.copy(this.flashDir);
    this.dustU.on.value = on;
    this.vol.update(this.time, this.flash.position, this.flashDir, on, this.moon.intensity / this.moonBase, this.G.memory.value);
    this.scene.environmentIntensity = 0.012 + this.G.memory.value * 0.12;
    let doorsMoving = false;
    for (const d of this.house.doors) {
      const before = d.amt;
      d.update(dt);
      if (d.amt !== before) doorsMoving = true;
    }
    if (doorsMoving || this.time - (this._shadowT || 0) > 1) {
      this.moon.shadow.needsUpdate = true;
      this._shadowT = this.time;
    }
    const room = this.house.roomAt(this.pos.x, this.pos.z);
    this.room = room;
    this.house.refs.mirror.visible = room === "bath" || room === "hall" && this.pos.x < 3.2;
    this.house.rainMat.map.offset.y += dt * 0.25;
    this.target = null;
    if (!this.lockMove && !this.noteOpen) {
      this.ray.setFromCamera({ x: 0, y: 0 }, cam);
      const hits = this.ray.intersectObjects(this.house.interactables, true);
      for (const h of hits) {
        const ia = h.object.userData.ia;
        if (ia && (!ia.enabled || ia.enabled(this))) {
          this.target = ia;
          break;
        }
      }
    }
    const pr = $2("prompt");
    if (this.target) {
      pr.innerHTML = `<b>E</b> ${this.target.prompt(this)}`;
      pr.classList.add("show");
    } else pr.classList.remove("show");
    this.story.update(dt);
    this.G.time.value = this.time;
  }
  use() {
    if (this.noteOpen) {
      this.closeNote();
      return;
    }
    if (this.target && !this.lockMove) this.target.act(this);
  }
};
var game = new Game();
window.__game = game;
$2("begin").addEventListener("click", start);
$2("name").addEventListener("keydown", (e) => {
  if (e.key === "Enter") start();
});
function start() {
  const n = ($2("name").value || "").trim().replace(/[<>&"']/g, "").slice(0, 14) || "Sam";
  const name = n.charAt(0).toUpperCase() + n.slice(1);
  game.sound.init();
  $2("title").classList.add("hidden");
  game.boot(name);
}
