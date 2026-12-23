// The House Remembers You: this goes in script.js
// src/main.js
import * as THREE11 from "three";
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
import * as THREE6 from "three";
import { RoundedBoxGeometry as RoundedBoxGeometry3 } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries as mergeGeometries2 } from "three/addons/utils/BufferGeometryUtils.js";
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
  const person = (cx, s, col, label2) => {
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
    x.fillText(label2, cx - 20, 355);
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
  x.fillText("MARCH", 76, 160);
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
  x.arc(14 + 2 * 33 + 16, 180 + 2 * 34 + 17, 16, 0, 7);
  x.stroke();
  x.fillStyle = "#902020";
  x.font = "italic bold 15px Georgia";
  x.fillText("E.", 14 + 2 * 33 + 13, 180 + 2 * 34 + 30);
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
function label(lines, { w = 256, h = 128, font = '28px "Comic Sans MS", "Marker Felt", cursive', color = "rgba(30,25,20,.85)", tone = [214, 200, 168], align = "center", lh, rough = 0.9 } = {}) {
  const c = paperBase(w, h, tone), x = c.getContext("2d");
  x.fillStyle = color;
  x.font = font;
  x.textAlign = align;
  x.textBaseline = "middle";
  const step = lh || h / (lines.length + 1);
  lines.forEach((l, i) => x.fillText(l, align === "center" ? w / 2 : 16, step * (i + 1)));
  return simpleMat(c, rough);
}

// src/details.js
import * as THREE3 from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
var PI = Math.PI;
var FACE = { "+z": 0, "-z": PI, "+x": PI / 2, "-x": -PI / 2 };
function addDetails(h) {
  const M = h.M, S = h.scene;
  const plastic = new THREE3.MeshStandardMaterial({ color: 14275003, roughness: 0.45 });
  const frosted = new THREE3.MeshPhysicalMaterial({ color: 15920868, roughness: 0.55, transmission: 0, transparent: true, opacity: 0.82, clearcoat: 0.5, emissive: 16763024, emissiveIntensity: 0 });
  frosted.userData.glow = 1.2;
  M.lampshade.emissive.set(16756832);
  M.lampshade.userData.glow = 0.5;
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
    [0.35, 0.3, 4.93, "-z"],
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
  h.frame(8.95, 1.62, 0.085, 0.6, 0.46, 0, painting(), M.brass);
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
  const cloth2 = new THREE3.Mesh(cl, fabric(57, [60, 60, 80]));
  cloth2.position.set(10.85, 0.75, 10.55);
  cloth2.rotation.set(-0.4, PI * 0.8, 0);
  cloth2.castShadow = true;
  S.add(cloth2);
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

// src/photo.js
import * as THREE4 from "three";
var BASE = "https://dl.polyhaven.org/file/ph-assets/Textures/jpg/";
var SUFFIX = { diff: "diff", nor: "nor_gl", rough: "rough" };
var ODD = { forest_leaves_02: { diff: "diffuse" } };
var loader = new THREE4.TextureLoader();
loader.setCrossOrigin("anonymous");
var cache = /* @__PURE__ */ new Map();
var aniso = 8;
var coarse = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
var LIB = {
  wood_floor_worn: 2,
  old_linoleum_flooring_01: 1.99,
  worn_tile_floor: 2,
  long_white_tiles: 1.27,
  decrepit_wallpaper: 2.5,
  white_plaster_02: 1,
  ceiling_interior: 2,
  concrete_floor_worn_001: 3,
  concrete_block_wall: 2,
  old_planks_02: 2,
  roof_planks: 1.5,
  raw_plank_wall: 1.87,
  weathered_plank_siding: 1.57,
  grey_roof_tiles: 3,
  leafy_grass: 2,
  sparse_grass: 2,
  brown_mud_leaves_01: 1.3,
  worn_brick_path: 1.95,
  bark_willow: 1,
  weathered_planks: 2,
  rough_pine_door: 2,
  rough_linen: 0.27,
  curly_teddy_natural: 0.33,
  dirty_carpet: 0.6,
  wood_table_worn: 0.55,
  wood_cabinet_worn_long: 1,
  rusty_metal_02: 1,
  red_brick_03: 1,
  waffle_pique_cotton: 0.28,
  floral_jacquard: 0.3,
  painted_plaster_wall: 2
};
function url(id, kind, res) {
  const s = ODD[id] && ODD[id][kind] || SUFFIX[kind];
  return `${BASE}${res}/${id}/${id}_${s}_${res}.jpg`;
}
function get(id, kind, res) {
  const k = `${id}/${kind}/${res}`;
  if (!cache.has(k)) cache.set(k, new Promise((r) => loader.load(url(id, kind, res), (t) => r(t), void 0, () => r(null))));
  return cache.get(k);
}
var jobs = [];
function photo(mat, id, { uv = 1, color = true, tint, normal = 1, res } = {}) {
  if (!mat || !LIB[id]) return mat;
  jobs.push({ mat, id, uv, color, tint, normal, res: res || "1k" });
  return mat;
}
function prefetch(list) {
  for (const [id, color, res] of list) {
    if (color !== false) get(id, "diff", res || "1k");
    get(id, "nor", res || "1k");
    get(id, "rough", res || "1k");
  }
}
async function applyPhotos(renderer, onProgress, timeoutMs = 45e3) {
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const need = [];
  for (const j of jobs) {
    if (j.color) need.push([j.id, "diff", j.res]);
    need.push([j.id, "nor", j.res], [j.id, "rough", j.res]);
  }
  const uniq = [...new Map(need.map((n) => [n.join("/"), n])).values()];
  let done = 0;
  const all = Promise.all(uniq.map(([id, kind, res]) => get(id, kind, res).then((t) => {
    done++;
    onProgress && onProgress(done / uniq.length);
    return t;
  })));
  const timed = await Promise.race([all, new Promise((r) => setTimeout(() => r(null), timeoutMs))]);
  let applied = 0;
  for (const j of jobs) {
    const [d, n, r] = await Promise.all([j.color ? peek(j.id, "diff", j.res) : null, peek(j.id, "nor", j.res), peek(j.id, "rough", j.res)]);
    if (!n || j.color && !d) continue;
    const [uu, vv] = Array.isArray(j.uv) ? j.uv : [j.uv, j.uv];
    const prep = (t, srgb) => {
      const c = t.clone();
      c.wrapS = c.wrapT = THREE4.RepeatWrapping;
      c.repeat.set(uu / LIB[j.id], vv / LIB[j.id]);
      c.anisotropy = aniso;
      c.colorSpace = srgb ? THREE4.SRGBColorSpace : THREE4.NoColorSpace;
      c.needsUpdate = true;
      return c;
    };
    const m = j.mat;
    for (const k of ["map", "normalMap", "roughnessMap"]) if (m[k] && (k !== "map" || j.color)) {
      m[k].dispose();
    }
    if (j.color) {
      m.map = prep(d, true);
      m.color.set(j.tint ?? 16777215);
    }
    m.normalMap = prep(n, false);
    m.normalScale.set(j.normal, j.normal);
    if (r) {
      m.roughnessMap = prep(r, false);
      m.roughness = 1;
    }
    m.needsUpdate = true;
    applied++;
  }
  return { applied, total: jobs.length, timedOut: !timed };
}
function peek(id, kind, res) {
  const p = cache.get(`${id}/${kind}/${res}`);
  if (!p) return Promise.resolve(null);
  return Promise.race([p, Promise.resolve(null)]);
}

// src/areas.js
import * as THREE5 from "three";
import { RoundedBoxGeometry as RoundedBoxGeometry2 } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
var PI2 = Math.PI;
var LEVEL_Y = { "-1": -2.8, "0": 0, "1": 2.86 };
var EAVE_Z0 = -0.45;
var EAVE_Z1 = 12.45;
var EAVE_Y = 2.8;
var RISE = 2.6;
var RIDGE_Z = 6;
var SLOPE = RISE / (RIDGE_Z - EAVE_Z0);
var roofY = (z) => EAVE_Y + (RIDGE_Z - Math.abs(z - RIDGE_Z) - EAVE_Z0) * SLOPE;
function areaMaterials(M) {
  M.siding = photo(paintedWood(65, [96, 92, 84]), "weathered_plank_siding", { uv: 1 });
  M.roof = photo(darkWood(66, [60, 60, 62]), "grey_roof_tiles", { uv: 1 });
  M.roofIn = photo(darkWood(67, [110, 80, 50]), "roof_planks", { uv: 1 });
  M.atticFloor = photo(darkWood(68, [100, 80, 60]), "old_planks_02", { uv: 1 });
  M.atticWall = photo(darkWood(69, [120, 95, 70]), "raw_plank_wall", { uv: 1 });
  M.joist = photo(darkWood(70, [100, 78, 55]), "old_planks_02", { uv: 1, tint: 11575440 });
  M.concrete = photo(plaster(71, [120, 118, 112]), "concrete_floor_worn_001", { uv: 1 });
  M.block = photo(plaster(72, [110, 108, 100]), "concrete_block_wall", { uv: 1 });
  M.ground = photo(new THREE5.MeshStandardMaterial({ color: 1844246, roughness: 1 }), "leafy_grass", { uv: 80, tint: 9083520 });
  M.path = photo(brick(73), "worn_brick_path", { uv: 1 });
  M.mud = photo(plaster(74, [70, 52, 38]), "brown_mud_leaves_01", { uv: 1 });
  M.bark = photo(darkWood(75, [50, 42, 36]), "bark_willow", { uv: [0.7, 2.5] });
  M.shed = photo(darkWood(76, [80, 70, 60]), "weathered_planks", { uv: 1 });
  M.shedDoor = photo(darkWood(77, [90, 60, 40]), "rough_pine_door", { uv: 1 });
  M.rust = photo(metal([120, 100, 80], 103, 0.6), "rusty_metal_02", { uv: 1 });
  M.fence = photo(darkWood(78, [70, 64, 56]), "weathered_planks", { uv: 1, tint: 11051160 });
}
var _bulb;
var glowBulb = () => {
  if (!_bulb) {
    _bulb = new THREE5.MeshStandardMaterial({ color: 15261904, roughness: 0.2, emissive: 16760944, emissiveIntensity: 0 });
    _bulb.userData.glow = 3;
  }
  return _bulb;
};
function buildAreas(h) {
  exterior(h);
  attic(h);
  basement(h);
  garden(h);
  shed(h);
}
function exterior(h) {
  const M = h.M, S = h.scene;
  const L = Math.hypot(RIDGE_Z - EAVE_Z0, RISE), ang = Math.atan(SLOPE);
  for (const s of [-1, 1]) {
    const zc = RIDGE_Z + s * (RIDGE_Z - EAVE_Z0) / 2, yc = EAVE_Y + RISE / 2;
    const slab = (mat, off, thick, su) => {
      const g = new THREE5.BoxGeometry(14.8, thick, L + 0.04);
      g.rotateX(s * ang);
      g.translate(7, yc + off * Math.cos(ang), zc - s * off * Math.sin(ang) * -1);
      h.addStatic(g, mat, { su });
    };
    slab(M.roof, 0.06, 0.08, 1);
    slab(M.roofIn, -0.09, 0.02, 1);
    for (let x = 0.15; x < 14; x += 0.6) {
      const g = new THREE5.BoxGeometry(0.05, 0.14, L - 0.3);
      g.rotateX(s * ang);
      g.translate(x, yc - 0.17, zc);
      h.addStatic(g, M.atticWall, { su: 1 });
    }
  }
  h.box(-0.4, roofY(6) - 0.12, 5.9, 14.4, roofY(6) + 0.02, 6.1, M.atticWall);
  const gable = (x, dir, win) => {
    const sh = new THREE5.Shape();
    sh.moveTo(-0.05, 2.78);
    sh.lineTo(12.05, 2.78);
    sh.lineTo(12.05, roofY(12.05));
    sh.lineTo(6, roofY(6) - 0.02);
    sh.lineTo(-0.05, roofY(-0.05));
    sh.closePath();
    if (win) {
      const hole = new THREE5.Path();
      hole.moveTo(5.7, 3.5);
      hole.lineTo(6.3, 3.5);
      hole.lineTo(6.3, 4.2);
      hole.lineTo(5.7, 4.2);
      hole.closePath();
      sh.holes.push(hole);
    }
    const make = (depth, off, mat) => {
      const g = new THREE5.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
      g.rotateY(-PI2 / 2);
      g.translate(x + off, 0, 0);
      h.addStatic(g, mat, { project: false });
    };
    if (dir < 0) {
      make(0.055, 0, M.siding);
      make(0.07, 0.07, M.atticWall);
    } else {
      make(0.07, 0, M.atticWall);
      make(0.055, 0.055, M.siding);
    }
    if (win) {
      const g = new THREE5.Group();
      g.position.set(x + 0.035, 0, 6);
      S.add(g);
      const fr = (y, z, sy, sz) => h.mesh(new THREE5.BoxGeometry(0.16, sy, sz), M.paint, 0, y, z, { parent: g });
      fr(3.5, 0, 0.05, 0.64);
      fr(4.2, 0, 0.05, 0.64);
      fr(3.85, -0.3, 0.74, 0.05);
      fr(3.85, 0.3, 0.74, 0.05);
      fr(3.85, 0, 0.03, 0.6);
      fr(3.85, 0, 0.66, 0.03);
      const p = new THREE5.Mesh(new THREE5.PlaneGeometry(0.6, 0.7), M.glass);
      p.rotation.y = PI2 / 2;
      p.position.y = 3.85;
      g.add(p);
      const r = new THREE5.Mesh(new THREE5.PlaneGeometry(0.6, 0.7), h.rainMat);
      r.rotation.y = PI2 / 2;
      r.position.set(4e-3, 3.85, 0);
      g.add(r);
      h.atticWindow = { x: x + 0.07, y: 3.85, z: 6 };
    }
  };
  gable(0, -1, true);
  gable(14, 1, false);
  h.box(13.35, 2.78, 2, 13.95, 5.3, 3, M.brick, { su: 1 / 1.2 });
  h.box(13.3, 5.3, 1.95, 14, 5.4, 3.05, M.block);
  {
    const len = Math.hypot(4.45, 0.5), a = Math.atan2(0.5, 4.45);
    const g = new THREE5.BoxGeometry(len, 0.08, 4.9);
    g.rotateZ(a);
    g.translate(-2.2, 3.08, 6);
    h.addStatic(g, M.roof, { su: 1 });
    for (const z of [3.93, 8.07]) {
      const sh = new THREE5.Shape();
      sh.moveTo(-4.07, 2.8);
      sh.lineTo(0, 2.8);
      sh.lineTo(0, 3.32);
      sh.closePath();
      const tg = new THREE5.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false });
      tg.translate(0, 0, z - 0.025);
      h.addStatic(tg, M.siding, { project: false });
    }
  }
  h.box(14.06, -0.35, 5.3, 15, -0.02, 6.7, M.block);
  h.box(14.06, -0.02, 5.4, 14.6, 0, 6.6, M.block);
  const gm = M.rust;
  for (const z of [EAVE_Z0 - 0.04, EAVE_Z1 + 0.04]) {
    const g = h.mesh(new THREE5.CylinderGeometry(0.06, 0.06, 14.8, 10, 1, true, 0, PI2), gm, 7, EAVE_Y - 0.02, z);
    g.rotation.z = PI2 / 2;
    g.rotation.y = z < 0 ? 0 : PI2;
    g.material.side = THREE5.DoubleSide;
  }
  h.mesh(new THREE5.CylinderGeometry(0.04, 0.04, 2.9, 10), gm, 14.25, 1.4, -0.3);
}
function attic(h) {
  const M = h.M, S = h.scene, Y = 2.86;
  h.lv = 1;
  h.Y = Y;
  h.box(0.07, Y - 0.08, 0.07, 13.93, Y, 11.93, M.atticFloor, { su: 1 });
  h.floorZones.push({ x0: 0.1, z0: 3.6, x1: 13.9, z1: 8.4, surface: "wood", name: "attic", lv: 1 });
  h.collide(0, 0, 14, 4.05);
  h.collide(0, 7.95, 14, 12);
  h.collide(-0.5, 0, 0.3, 12);
  h.collide(13.7, 0, 14.5, 12);
  const hatch = new THREE5.Mesh(new THREE5.PlaneGeometry(0.62, 0.62), new THREE5.MeshBasicMaterial({ color: 0 }));
  hatch.rotation.x = -PI2 / 2;
  hatch.position.set(8, Y + 3e-3, 6);
  S.add(hatch);
  for (const dx of [-0.24, 0.24]) h.mesh(new THREE5.BoxGeometry(0.04, 0.35, 0.05), M.oak, 8 + dx, Y + 0.12, 6.3);
  h.collide(7.65, 5.65, 8.35, 6.35);
  h.refs.atticHatch = hatch;
  const nm = h.name.toUpperCase();
  const boxLbl = label([`${nm}'S THINGS`], { w: 256, h: 96, font: 'bold 30px "Marker Felt", "Comic Sans MS", cursive', tone: [196, 160, 110] });
  const boxLbl2 = label(["KEEP"], { w: 256, h: 96, font: 'bold 40px "Marker Felt", cursive', tone: [196, 160, 110] });
  const boxLbl3 = label([`${nm} - DONATE`], { w: 256, h: 96, font: 'bold 28px "Marker Felt", cursive', tone: [196, 160, 110] });
  const crate = (x, z, s, rot, lbl) => {
    const g = new THREE5.Group();
    g.position.set(x, Y, z);
    g.rotation.y = rot;
    S.add(g);
    h.mesh(new RoundedBoxGeometry2(s * 1.2, s * 0.8, s, 2, 0.01), M.box, 0, s * 0.4, 0, { parent: g });
    if (lbl) {
      const p = new THREE5.Mesh(new THREE5.PlaneGeometry(s * 0.8, s * 0.3), lbl);
      p.position.set(0, s * 0.45, s / 2 + 3e-3);
      g.add(p);
    }
    return g;
  };
  [
    [2, 4.4, 0.5, 0.1, boxLbl],
    [2.6, 4.35, 0.45, -0.2, boxLbl3],
    [2.3, 4.5, 0.4, 0.3],
    [4.5, 7.6, 0.5, PI2 + 0.1, boxLbl],
    [5.1, 7.65, 0.45, PI2 - 0.1],
    [11.2, 4.4, 0.5, 0.05, boxLbl2],
    [11.8, 4.45, 0.42, -0.3],
    [12.6, 7.6, 0.5, PI2, boxLbl3],
    [1.2, 7.6, 0.45, PI2 + 0.2]
  ].forEach((a) => crate(...a));
  h.collide(1.7, 4, 3, 4.8);
  h.collide(4.1, 7.2, 5.5, 8);
  h.collide(10.9, 4, 12.2, 4.8);
  h.collide(12.2, 7.2, 13, 8);
  h.collide(0.8, 7.2, 1.6, 8);
  const df = new THREE5.Group();
  df.position.set(5.4, Y, 5.4);
  S.add(df);
  h.mesh(new THREE5.CylinderGeometry(0.012, 0.012, 1), M.dark, 0, 0.5, 0, { parent: df });
  for (let i = 0; i < 3; i++) {
    const l = h.mesh(new THREE5.CylinderGeometry(0.01, 0.01, 0.35), M.dark, Math.cos(i * 2.1) * 0.12, 0.12, Math.sin(i * 2.1) * 0.12, { parent: df });
    l.rotation.set(Math.sin(i * 2.1) * 0.6, 0, -Math.cos(i * 2.1) * 0.6);
  }
  const form = h.mesh(new THREE5.LatheGeometry([[0, 0], [0.13, 0.02], [0.16, 0.12], [0.13, 0.3], [0.17, 0.48], [0.16, 0.6], [0.06, 0.66], [0.04, 0.72], [0, 0.73]].map((p) => new THREE5.Vector2(p[0], p[1])), 24), new THREE5.MeshStandardMaterial({ color: 5917242, roughness: 0.8 }), 0, 0.95, 0, { parent: df });
  form.scale.set(1, 1, 0.75);
  h.collide(5.2, 5.2, 5.6, 5.6);
  h.refs.dressForm = df;
  const rh = new THREE5.Group();
  rh.position.set(9.8, Y, 4.5);
  rh.rotation.y = 0.4;
  S.add(rh);
  const hm = paintedWood(79, [200, 190, 175]);
  h.mesh(new RoundedBoxGeometry2(0.55, 0.2, 0.18, 2, 0.06), hm, 0, 0.6, 0, { parent: rh });
  h.mesh(new RoundedBoxGeometry2(0.14, 0.32, 0.12, 2, 0.04), hm, 0.27, 0.8, 0, { parent: rh }).rotation.z = -0.4;
  h.mesh(new RoundedBoxGeometry2(0.24, 0.1, 0.1, 2, 0.04), hm, 0.38, 0.94, 0, { parent: rh });
  for (const [x, z] of [[-0.2, -0.07], [0.2, -0.07], [-0.2, 0.07], [0.2, 0.07]]) h.mesh(new THREE5.CylinderGeometry(0.02, 0.02, 0.45), hm, x, 0.32, z, { parent: rh });
  for (const z of [-0.09, 0.09]) {
    const r = h.mesh(new THREE5.TorusGeometry(0.9, 0.018, 6, 24, 0.6), M.oak, 0, 0.94, z, { parent: rh });
    r.rotation.z = -PI2 / 2 - 0.3;
  }
  h.refs.rockingHorse = rh;
  h.collide(9.45, 4.2, 10.15, 4.8);
  const trunk = new THREE5.Group();
  trunk.position.set(7, Y, 7.55);
  S.add(trunk);
  h.mesh(new RoundedBoxGeometry2(0.9, 0.5, 0.5, 2, 0.03), M.oak, 0, 0.25, 0, { parent: trunk });
  for (const x of [-0.3, 0.3]) h.mesh(new THREE5.BoxGeometry(0.04, 0.52, 0.52), M.brass, x, 0.25, 0, { parent: trunk });
  h.collide(6.5, 7.25, 7.5, 7.85);
  const mirror = new THREE5.Group();
  mirror.position.set(3.4, Y, 7.75);
  mirror.rotation.set(-0.15, PI2, 0);
  S.add(mirror);
  h.mesh(new RoundedBoxGeometry2(0.6, 1.4, 0.04, 2, 0.01), M.dark, 0, 0.7, 0, { parent: mirror });
  const mg = h.mesh(new THREE5.PlaneGeometry(0.5, 1.3), new THREE5.MeshPhysicalMaterial({ color: 4212806, roughness: 0.15, metalness: 1, clearcoat: 0.3 }), 0, 0.7, 0.021, { parent: mirror });
  h.refs.atticMirror = mirror;
  const mb = new THREE5.Group();
  mb.position.set(7, Y + 0.5, 7.5);
  S.add(mb);
  h.mesh(new RoundedBoxGeometry2(0.2, 0.09, 0.13, 2, 0.01), paintedWood(80, [200, 170, 180]), 0, 0.045, 0, { parent: mb });
  const lid = new THREE5.Group();
  lid.position.set(0, 0.09, -0.065);
  mb.add(lid);
  h.mesh(new RoundedBoxGeometry2(0.2, 0.02, 0.13, 2, 8e-3), paintedWood(81, [200, 170, 180]), 0, 0.01, 0.065, { parent: lid });
  const dancer = h.mesh(new THREE5.ConeGeometry(0.015, 0.06, 10), new THREE5.MeshStandardMaterial({ color: 15786216, roughness: 0.4 }), 0, 0.12, 0, { parent: mb });
  dancer.visible = false;
  const key = new THREE5.Group();
  key.position.set(0.05, 0.095, 0.02);
  mb.add(key);
  key.visible = false;
  h.mesh(new THREE5.TorusGeometry(0.014, 4e-3, 8, 14), M.brass, 0, 0, 0, { parent: key }).rotation.x = PI2 / 2;
  h.mesh(new THREE5.BoxGeometry(0.05, 4e-3, 7e-3), M.brass, -0.035, 0, 0, { parent: key });
  h.refs.musicBox = { group: mb, lid, dancer, key, pos: new THREE5.Vector3(7, Y + 0.55, 7.5) };
  h.mesh(new THREE5.SphereGeometry(0.035, 12, 10), glowBulb(), 7, roofY(6) - 0.45, 6);
  h.mesh(new THREE5.CylinderGeometry(2e-3, 2e-3, 1.1), M.black, 7.03, roofY(6) - 1, 6);
  h.fixtures.push({ pos: new THREE5.Vector3(7, roofY(6) - 0.5, 6), lv: 1, color: 16763024, power: 3, range: 7, needsPower: true });
  const web = cobweb();
  for (let i = 0; i < 10; i++) {
    const x = 0.5 + i * 1.35, s = i % 2 ? 1 : -1, z = 6 + s * (1.5 + i % 3 * 0.6);
    const w = new THREE5.Mesh(new THREE5.PlaneGeometry(0.7, 0.5), web);
    w.position.set(x, roofY(z) - 0.45, z);
    w.rotation.y = PI2 / 2;
    S.add(w);
  }
  h.lv = 0;
  h.Y = 0;
}
function basement(h) {
  const M = h.M, S = h.scene, Y = LEVEL_Y["-1"];
  h.lv = -1;
  h.Y = Y;
  h.room("basement", 0, 0, 9, 5, M.block, M.concrete, 1, { e: [{ c: 3.5, w: 0.8, type: "door", top: 0.8 }] }, "concrete", 1, 1, { trim: false, ceilMat: M.joist });
  for (let x = 0.4; x < 9; x += 0.6) h.box(x - 0.03, 2.48, 0.07, x + 0.03, 2.7, 4.93, M.joist);
  h.collide(9, 3.1, 9.2, 3.9);
  const st = new THREE5.Group();
  S.add(st);
  const steps = 14, rise = 2.7 / steps, run = 3 / steps;
  for (let i = 0; i < steps; i++) {
    const z = 1.95 + i * run, y = Y + (i + 1) * rise;
    h.mesh(new THREE5.BoxGeometry(0.9, 0.035, run + 0.03), M.atticFloor, 1, y - 0.017, z + run / 2, { parent: st });
    h.mesh(new THREE5.BoxGeometry(0.88, rise, 0.02), M.joist, 1, y - rise / 2, z, { parent: st });
  }
  for (const x of [0.53, 1.47]) {
    const sg = h.mesh(new THREE5.BoxGeometry(0.05, 0.25, Math.hypot(3, 2.7)), M.joist, x, Y + 1.3, 3.45, { parent: st });
    sg.rotation.x = Math.atan2(2.7, 3);
  }
  const rail = h.mesh(new THREE5.CylinderGeometry(0.02, 0.02, 4), M.oak, 1.52, Y + 2.15, 3.45, { parent: st });
  rail.rotation.x = PI2 / 2 - Math.atan2(2.7, 3);
  const top = new THREE5.Mesh(new THREE5.PlaneGeometry(0.86, 1), new THREE5.MeshBasicMaterial({ color: 0 }));
  top.position.set(1, Y + 2.3, 4.92);
  top.rotation.y = PI2;
  S.add(top);
  h.collide(0.07, 1.9, 1.56, 4.93);
  h.refs.stairs = st;
  h.floorZones.unshift({ x0: 0.4, z0: 1.4, x1: 1.6, z1: 2.1, surface: "wood", lv: -1 });
  h.rbox(7.7, Y + 0.8, 1, 1.1, 1.6, 0.9, M.rust, 0.03);
  h.collide(7.1, 0.5, 8.3, 1.5);
  for (const [x, z] of [[7.5, 1], [7.95, 1]]) h.mesh(new THREE5.CylinderGeometry(0.12, 0.12, 1.1, 14), M.rust, x, Y + 2.15, z);
  h.box(6, Y + 2.3, 0.85, 9, Y + 2.55, 1.15, M.rust);
  h.mesh(new THREE5.CylinderGeometry(0.28, 0.28, 1.5, 20), M.rust, 8.45, Y + 0.75, 2.4);
  h.collide(8.15, 2.1, 8.75, 2.7);
  h.mesh(new THREE5.CircleGeometry(0.12, 20), new THREE5.MeshBasicMaterial({ color: 0 }), 7.7, Y + 0.45, 1.456);
  h.box(3, Y + 0.85, 0.07, 5.5, Y + 0.9, 0.75, M.oak);
  for (const x of [3.05, 5.45]) for (const z of [0.12, 0.7]) h.box(x - 0.03, Y, z - 0.03, x + 0.03, Y + 0.85, z + 0.03, M.oak);
  h.box(3, Y + 0.2, 0.1, 5.5, Y + 0.24, 0.72, M.oak);
  h.box(3.1, Y + 1, 0.07, 5.4, Y + 1.9, 0.09, M.atticWall, { su: 1 });
  h.collide(3, 0.07, 5.5, 0.78);
  const tool = (geo, x, y, rz) => {
    const m = h.mesh(geo, M.steel, x, Y + y, 0.11);
    m.rotation.z = rz;
  };
  tool(new THREE5.BoxGeometry(0.03, 0.3, 0.02), 3.4, 1.5, 0.1);
  tool(new THREE5.BoxGeometry(0.35, 0.1, 5e-3), 3.9, 1.6, 0);
  tool(new THREE5.BoxGeometry(0.02, 0.25, 0.02), 4.4, 1.45, -0.1);
  tool(new THREE5.TorusGeometry(0.06, 8e-3, 6, 16), 4.9, 1.55, 0);
  h.rbox(3.4, Y + 0.97, 0.45, 0.12, 0.12, 0.1, M.rust, 0.01);
  const crib = new THREE5.Group();
  crib.position.set(4.4, Y + 0.9, 0.42);
  S.add(crib);
  for (const z of [-0.12, 0.12]) h.mesh(new THREE5.BoxGeometry(1.1, 0.04, 0.04), M.paint, 0, 0.02, z, { parent: crib });
  for (let i = 0; i < 9; i++) h.mesh(new THREE5.CylinderGeometry(0.012, 0.012, 0.6), M.paint, -0.45 + i * 0.11, 0.04, -0.02 + i % 2 * 0.05, { parent: crib }).rotation.z = PI2 / 2 + 0.02 * i;
  h.refs.workbench = crib;
  const pole = new THREE5.Group();
  pole.position.set(5.75, Y, 0.18);
  pole.rotation.z = -0.12;
  S.add(pole);
  h.mesh(new THREE5.CylinderGeometry(0.014, 0.014, 1.9), M.oak, 0, 0.95, 0, { parent: pole });
  const hook = h.mesh(new THREE5.TorusGeometry(0.03, 6e-3, 6, 16, PI2 * 1.4), M.brass, 0, 1.93, 0, { parent: pole });
  hook.rotation.y = PI2 / 2;
  h.refs.pole = pole;
  h.box(3, Y, 4.6, 5.5, Y + 1.8, 4.93, M.oak, { su: 1 });
  h.collide(3, 4.55, 5.5, 4.93);
  const jar = new THREE5.MeshPhysicalMaterial({ color: 9071168, roughness: 0.1, transparent: true, opacity: 0.75, clearcoat: 1 });
  for (let sh = 0; sh < 4; sh++) for (let i = 0; i < 9; i++) if (Math.random() < 0.75) h.mesh(new THREE5.CylinderGeometry(0.045, 0.045, 0.14, 12), jar, 3.15 + i * 0.27, Y + 0.33 + sh * 0.42, 4.5);
  for (let sh = 0; sh < 4; sh++) h.box(3, Y + 0.24 + sh * 0.42, 4.35, 5.5, Y + 0.26 + sh * 0.42, 4.6, M.oak);
  h.rbox(6.4, Y + 0.45, 4.4, 1.3, 0.9, 0.75, M.fridge || (M.fridge = paintedWood(64, [226, 224, 214])), 0.04);
  h.collide(5.7, 3.98, 7.1, 4.8);
  h.refs.freezer = { pos: new THREE5.Vector3(6.4, Y + 0.9, 4) };
  const fz = new THREE5.Mesh(new THREE5.BoxGeometry(1.3, 0.2, 0.2), new THREE5.MeshBasicMaterial({ visible: false }));
  fz.position.set(6.4, Y + 0.85, 4);
  S.add(fz);
  h.refs.freezer.hit = fz;
  const bb = new THREE5.Group();
  bb.position.set(8.2, Y + 1.35, 4.92);
  bb.rotation.y = PI2;
  S.add(bb);
  h.mesh(new RoundedBoxGeometry2(0.4, 0.55, 0.1, 2, 0.01), M.steel, 0, 0, 0.05, { parent: bb });
  const lever = h.mesh(new THREE5.BoxGeometry(0.04, 0.12, 0.05), new THREE5.MeshStandardMaterial({ color: 9050650, roughness: 0.5 }), 0, 0.1, 0.12, { parent: bb });
  lever.rotation.x = 0.6;
  h.refs.breaker = { group: bb, lever };
  for (const [x, z] of [[2.6, 2.5], [6.6, 2.6]]) {
    h.mesh(new THREE5.SphereGeometry(0.035, 12, 10), glowBulb(), x, Y + 2.35, z);
    h.mesh(new THREE5.CylinderGeometry(2e-3, 2e-3, 0.3), M.black, x, Y + 2.55, z);
    h.fixtures.push({ pos: new THREE5.Vector3(x, Y + 2.3, z), lv: -1, color: 16760944, power: 4, range: 7, needsPower: true });
  }
  const cs = (a, b, c, d, e, f, m) => h.box(a, b, c, d, e, f, m, { su: 1 });
  cs(9.07, Y - 0.05, 2.6, 10.8, Y, 4.4, M.mud);
  cs(9.07, Y + 0.85, 2.6, 10.8, Y + 0.9, 4.4, M.joist);
  cs(10.8, Y, 2.6, 10.9, Y + 0.9, 4.4, M.block);
  cs(9.07, Y, 2.5, 10.9, Y + 0.9, 2.6, M.block);
  cs(9.07, Y, 4.4, 10.9, Y + 0.9, 4.5, M.block);
  const nm = h.name;
  const names = ["Thomas", "Ruth", "Ada", nm, "Michael", "Lily", "Jonah", "Grace", "Peter"];
  const leather = [3810328, 5913124, 2763312, 9054762, 6969930, 10518640, 2767450, 8022586, 4861984].map((c) => new THREE5.MeshStandardMaterial({ color: c, roughness: 0.55 }));
  names.forEach((n, i) => {
    const row = i % 3, col = i / 3 | 0, x = 9.35 + col * 0.45, z = 2.95 + row * 0.5, s = 0.8 + i * 7 % 5 * 0.08;
    for (const dz of [-0.05, 0.05]) {
      const sh = h.mesh(new RoundedBoxGeometry2(0.16 * s, 0.05 * s, 0.065 * s, 2, 0.02), leather[i], x, Y + 0.025 * s, z + dz);
      sh.rotation.y = 0.05 * (i % 3);
      h.mesh(new THREE5.CylinderGeometry(0.025 * s, 0.03 * s, 0.035 * s, 10), leather[i], x - 0.04 * s, Y + 0.06 * s, z + dz);
    }
    const tag = new THREE5.Mesh(new THREE5.PlaneGeometry(0.08, 0.045), label([n], { w: 128, h: 72, font: '26px "Comic Sans MS", cursive', tone: [210, 200, 170] }));
    tag.rotation.x = -PI2 / 2 + 0.3;
    tag.position.set(x + 0.11, Y + 0.012, z);
    S.add(tag);
  });
  h.refs.crawl = { pos: new THREE5.Vector3(9.1, Y + 0.4, 3.5) };
  const ch = new THREE5.Mesh(new THREE5.BoxGeometry(0.15, 0.8, 0.8), new THREE5.MeshBasicMaterial({ visible: false }));
  ch.position.set(9, Y + 0.4, 3.5);
  S.add(ch);
  h.refs.crawl.hit = ch;
  h.lv = 0;
  h.Y = 0;
}
function garden(h) {
  const M = h.M, S = h.scene;
  const ground = new THREE5.Mesh(new THREE5.PlaneGeometry(80, 80), M.ground);
  ground.rotation.x = -PI2 / 2;
  ground.position.set(5, -0.02, 6);
  ground.receiveShadow = true;
  S.add(ground);
  const fence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0);
    const g = new THREE5.BoxGeometry(len, 1.9, 0.05);
    g.rotateY(-a);
    g.translate((x0 + x1) / 2, 0.93, (z0 + z1) / 2);
    h.addStatic(g, M.fence, { su: 1 });
    for (let d = 0; d <= len; d += 2.4) {
      const px = x0 + (x1 - x0) * d / len, pz = z0 + (z1 - z0) * d / len;
      h.box(px - 0.05, -0.02, pz - 0.05, px + 0.05, 2, pz + 0.05, M.dark);
    }
    h.collide(Math.min(x0, x1) - 0.06, Math.min(z0, z1) - 0.06, Math.max(x0, x1) + 0.06, Math.max(z0, z1) + 0.06);
  };
  fence(-8, 0, -0.06, 0);
  fence(-8, -16, -8, 0);
  fence(-8, -16, 22, -16);
  fence(22, -16, 22, 0);
  fence(14.06, 0, 22, 0);
  const gate = new THREE5.Group();
  gate.position.set(-8, 0, -7);
  S.add(gate);
  h.mesh(new THREE5.BoxGeometry(0.08, 1.95, 1), M.shedDoor, 0.04, 0.97, 0, { parent: gate });
  h.mesh(new THREE5.TorusGeometry(0.03, 7e-3, 6, 12), M.rust, 0.1, 1, 0.4, { parent: gate });
  h.refs.gate = gate;
  h.box(9, -0.02, -1.6, 11, 0.02, 0, M.atticFloor, { su: 1 });
  h.floorZones.unshift({ x0: 9, z0: -1.6, x1: 11, z1: 0, surface: "wood", name: "porch" });
  const path = (pts, w) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az), a = Math.atan2(bz - az, bx - ax);
      const g = new THREE5.BoxGeometry(len + w * 0.6, 0.02, w);
      g.rotateY(-a);
      g.translate((ax + bx) / 2, -0.01, (az + bz) / 2);
      h.addStatic(g, M.path, { su: 1 });
      h.floorZones.unshift({ x0: Math.min(ax, bx) - w / 2, z0: Math.min(az, bz) - w / 2, x1: Math.max(ax, bx) + w / 2, z1: Math.max(az, bz) + w / 2, surface: "tile" });
    }
  };
  path([[10, -1.6], [9.5, -4], [6.5, -7.2], [5.6, -8.2]], 0.9);
  path([[9.5, -4], [12.5, -6.5], [15.6, -9.2]], 0.9);
  const TX = 4.2, TZ = -9.4;
  tree(h, TX, TZ, 7.5, 7, true);
  h.collide(TX - 0.4, TZ - 0.4, TX + 0.4, TZ + 0.4);
  const branch = new THREE5.CylinderGeometry(0.07, 0.12, 2.6, 8);
  branch.rotateZ(PI2 / 2 - 0.05);
  branch.translate(TX + 1.3, 3.35, TZ + 0.05);
  h.addStatic(branch, M.bark, { project: false });
  const swing = new THREE5.Group();
  swing.position.set(TX + 1.6, 3.3, TZ + 0.05);
  S.add(swing);
  const rope = new THREE5.MeshStandardMaterial({ color: 6969924, roughness: 1 });
  for (const dz of [-0.22, 0.22]) h.mesh(new THREE5.CylinderGeometry(8e-3, 8e-3, 2.85, 5), rope, 0, -1.43, dz, { parent: swing });
  h.mesh(new RoundedBoxGeometry2(0.22, 0.035, 0.55, 2, 0.01), M.shed, 0, -2.86, 0, { parent: swing });
  h.refs.swing = { group: swing, pos: new THREE5.Vector3(TX + 1.6, 0.5, TZ + 0.05) };
  const mound = h.mesh(new THREE5.SphereGeometry(0.5, 24, 12, 0, PI2 * 2, 0, PI2 / 2), M.mud, TX - 1.2, -0.02, TZ - 0.9);
  mound.scale.set(0.9, 0.22, 0.55);
  mound.rotation.y = 0.4;
  const cross = new THREE5.Group();
  cross.position.set(TX - 1.55, 0, TZ - 1.05);
  cross.rotation.set(0.05, 0.4, 0.08);
  S.add(cross);
  h.mesh(new THREE5.CylinderGeometry(0.012, 0.015, 0.5, 6), M.bark, 0, 0.22, 0, { parent: cross });
  h.mesh(new THREE5.CylinderGeometry(0.01, 0.012, 0.25, 6), M.bark, 0, 0.36, 0, { parent: cross }).rotation.x = PI2 / 2;
  const carve = new THREE5.Mesh(new THREE5.PlaneGeometry(0.06, 0.05), label(["E."], { w: 64, h: 54, font: "bold 34px Georgia", tone: [120, 96, 70], color: "rgba(30,20,10,.9)" }));
  carve.position.set(0, 0.36, 0.014);
  cross.add(carve);
  h.refs.grave = { mound, cross, pos: new THREE5.Vector3(TX - 1.2, 0.2, TZ - 0.9), dug: false };
  const tin = new THREE5.Group();
  tin.position.set(TX - 1.2, 0.02, TZ - 0.9);
  tin.visible = false;
  S.add(tin);
  h.mesh(new RoundedBoxGeometry2(0.22, 0.08, 0.15, 2, 0.01), M.rust, 0, 0.04, 0, { parent: tin });
  h.refs.tin = tin;
  const hole = h.mesh(new THREE5.CircleGeometry(0.4, 20), new THREE5.MeshStandardMaterial({ color: 1182728, roughness: 1 }), TX - 1.2, -5e-3, TZ - 0.9);
  hole.rotation.x = -PI2 / 2;
  hole.scale.set(1, 0.65, 1);
  hole.visible = false;
  h.refs.grave.hole = hole;
  const tri = new THREE5.Group();
  tri.position.set(11.5, 0.17, -3.2);
  tri.rotation.set(0, 0.7, PI2 / 2.2);
  S.add(tri);
  for (const [x, r] of [[0.25, 0.17], [-0.15, 0.1]]) {
    h.mesh(new THREE5.TorusGeometry(r, 0.012, 6, 20), M.black, x, 0, 0, { parent: tri });
  }
  h.mesh(new THREE5.CylinderGeometry(0.015, 0.015, 0.45), new THREE5.MeshStandardMaterial({ color: 9052192, roughness: 0.5 }), 0.05, 0.12, 0, { parent: tri }).rotation.z = PI2 / 2.4;
  for (const x of [1, 7]) h.mesh(new THREE5.CylinderGeometry(0.03, 0.03, 2, 8), M.rust, x, 1, -12);
  h.mesh(new THREE5.CylinderGeometry(3e-3, 3e-3, 6, 4), M.black, 4, 1.95, -12).rotation.z = PI2 / 2;
  const gown = new THREE5.LatheGeometry([[0.06, 0], [0.09, -0.15], [0.16, -0.55], [0.18, -0.7]].map((p) => new THREE5.Vector2(p[0], p[1])), 18, 0, PI2 * 2);
  const gm = new THREE5.Mesh(gown, photo(fabric(59, [200, 196, 184]), "rough_linen", { uv: 1, color: false }));
  gm.material.side = THREE5.DoubleSide;
  gm.position.set(2.6, 1.93, -12);
  gm.scale.set(1, 1, 0.35);
  gm.castShadow = true;
  S.add(gm);
  h.refs.gown = gm;
  [[-4, -14, 9, 1], [18, -14, 10, 2], [-6, -4, 8, 3], [20, -6, 9, 4], [12, -14.5, 8, 5], [-12, 6, 11, 8], [-11, -10, 10, 9], [26, -10, 12, 10], [26, 4, 10, 11], [2, -20, 12, 12], [14, -21, 11, 13], [-6, 14, 10, 14], [20, 20, 10, 15], [8, 22, 12, 16]].forEach(([x, z, ht, sd]) => tree(h, x, z, ht, sd, false));
  grass(h);
}
function tree(h, x, z, height, seed, noLowBranches) {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const geos = [];
  const up = new THREE5.Vector3(0, 1, 0);
  const grow = (p, dir, len, r, depth) => {
    const segs = 3;
    let cp = p.clone(), cd = dir.clone();
    for (let i = 0; i < segs; i++) {
      const l = len / segs, r0 = r * (1 - i / segs * 0.35), r1 = r * (1 - (i + 1) / segs * 0.35);
      const g2 = new THREE5.CylinderGeometry(r1, r0, l, Math.max(4, Math.round(8 * r / 0.25 + 3)), 1, true);
      g2.translate(0, l / 2, 0);
      const q = new THREE5.Quaternion().setFromUnitVectors(up, cd);
      g2.applyQuaternion(q);
      g2.translate(cp.x, cp.y, cp.z);
      geos.push(g2);
      cp.addScaledVector(cd, l);
      cd.x += (rnd() - 0.5) * 0.25;
      cd.z += (rnd() - 0.5) * 0.25;
      cd.y += 0.05;
      cd.normalize();
    }
    if (depth <= 0 || r < 0.015) return;
    const n = depth > 2 ? 3 : 2 + (rnd() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const a = rnd() * PI2 * 2, tilt = 0.45 + rnd() * 0.55;
      const nd = cd.clone().multiplyScalar(Math.cos(tilt)).add(new THREE5.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sin(tilt))).normalize();
      grow(cp, nd, len * (0.62 + rnd() * 0.15), r * 0.6, depth - 1);
    }
  };
  const trunkH = noLowBranches ? height * 0.45 : height * 0.35;
  grow(new THREE5.Vector3(x, -0.3, z), new THREE5.Vector3((rnd() - 0.5) * 0.1, 1, (rnd() - 0.5) * 0.1).normalize(), trunkH, 0.22 + height * 0.025, 0);
  const top = new THREE5.Vector3(x, trunkH - 0.3, z);
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * PI2 * 2 + rnd(), t = 0.35 + rnd() * 0.4;
    grow(top, new THREE5.Vector3(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)), height * 0.32, 0.14 + height * 0.01, 4);
  }
  const g = mergeGeometries(geos.map((g2) => g2.toNonIndexed()), false);
  const m = new THREE5.Mesh(g, h.M.bark);
  m.castShadow = true;
  m.receiveShadow = true;
  h.scene.add(m);
}
function grass(h) {
  const blade = [];
  for (let b = 0; b < 4; b++) {
    const g = new THREE5.PlaneGeometry(0.035, 1, 1, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 0.5;
      p.setX(i, p.getX(i) * (1 - y * 0.9));
      p.setY(i, y);
      p.setZ(i, y * y * 0.12);
    }
    g.rotateY(b * PI2 / 2 + b % 2 * 0.4);
    g.translate((b - 1.5) * 0.02, 0, b % 2 * 0.02);
    blade.push(g);
  }
  const geo = mergeGeometries(blade, false);
  geo.computeVertexNormals();
  const uni = { time: { value: 0 } };
  h.grassTime = uni.time;
  const mat = new THREE5.MeshStandardMaterial({ color: 4871220, roughness: 0.9, side: THREE5.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = uni.time;
    sh.vertexShader = "uniform float time;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float wv = sin(time * 1.7 + ip.x * 0.7 + ip.z * 0.4) * 0.6 + sin(time * 3.1 + ip.x * 2.1) * 0.25;
      transformed.x += wv * 0.12 * position.y * position.y; transformed.z += wv * 0.05 * position.y;`);
  };
  const N = coarse ? 5e3 : 9e3, inst = new THREE5.InstancedMesh(geo, mat, N);
  inst.receiveShadow = true;
  const m4 = new THREE5.Matrix4(), q = new THREE5.Quaternion(), sc = new THREE5.Vector3(), pos = new THREE5.Vector3(), col = new THREE5.Color();
  let k = 0, tries = 0;
  const blocked = (x, z) => x > 8.7 && x < 11.3 && z > -1.9 || x > 13.7 && x < 17.9 && z > -13.4 && z < -9.6 || Math.hypot(x - 4.2, z + 9.4) < 0.6 || Math.hypot(x - 3, z + 10.3) < 0.7 || z > -0.25;
  while (k < N && tries < N * 4) {
    tries++;
    const x = -7.8 + Math.random() * 29.6, z = -15.8 + Math.random() * 15.6;
    if (blocked(x, z)) continue;
    const sh = 0.18 + Math.random() * 0.35;
    q.setFromAxisAngle(new THREE5.Vector3(0, 1, 0), Math.random() * PI2 * 2);
    sc.set(1 + Math.random(), sh, 1 + Math.random());
    pos.set(x, -0.02, z);
    m4.compose(pos, q, sc);
    inst.setMatrixAt(k, m4);
    col.setHSL(0.17 + Math.random() * 0.06, 0.2 + Math.random() * 0.2, 0.3 + Math.random() * 0.25);
    inst.setColorAt(k, col);
    k++;
  }
  inst.count = k;
  h.scene.add(inst);
}
function shed(h) {
  const M = h.M, S = h.scene;
  h.room("shed", 14, -13, 17.6, -10, M.shed, M.atticFloor, 1, { s: [{ c: 15.8, w: 0.9, type: "door" }], e: [{ c: -11.6, w: 0.6, type: "window", sill: 1.1, top: 1.6 }] }, "wood", 1, 1, { trim: false, h: 2.3, ceil: false, frameMat: M.shed });
  {
    const g = new THREE5.BoxGeometry(4, 0.08, 3.6);
    g.rotateX(-0.08);
    g.translate(15.8, 2.42, -11.5);
    h.addStatic(g, M.roof, { su: 1 });
  }
  {
    const g = new THREE5.BoxGeometry(3.6, 0.02, 3);
    g.translate(15.8, 2.3, -11.5);
    h.addStatic(g, M.roofIn, { su: 1 });
  }
  h.box(14.07, 0.85, -12.93, 17.53, 0.9, -12.4, M.oak);
  for (const x of [14.12, 17.48]) h.box(x - 0.03, 0, -12.9, x + 0.03, 0.85, -12.85, M.oak);
  h.collide(14.07, -12.93, 17.53, -12.38);
  const jar = new THREE5.MeshPhysicalMaterial({ color: 13158584, roughness: 0.1, transparent: true, opacity: 0.5, clearcoat: 1, depthWrite: false });
  h.mesh(new THREE5.CylinderGeometry(0.06, 0.06, 0.18, 14), jar, 16.9, 0.99, -12.6);
  const teeth = new THREE5.MeshStandardMaterial({ color: 15261900, roughness: 0.4 });
  for (let i = 0; i < 26; i++) h.mesh(new THREE5.SphereGeometry(8e-3, 6, 4), teeth, 16.9 + (Math.random() - 0.5) * 0.07, 0.92 + Math.random() * 0.1, -12.6 + (Math.random() - 0.5) * 0.07, { cast: false });
  const jh = new THREE5.Mesh(new THREE5.BoxGeometry(0.14, 0.2, 0.14), new THREE5.MeshBasicMaterial({ visible: false }));
  jh.position.set(16.9, 1, -12.6);
  S.add(jh);
  h.refs.teethJar = jh;
  const shovel = new THREE5.Group();
  shovel.position.set(14.12, 0, -11.2);
  shovel.rotation.z = 0.12;
  S.add(shovel);
  h.mesh(new THREE5.CylinderGeometry(0.016, 0.016, 1.1), M.oak, 0, 0.75, 0, { parent: shovel });
  h.mesh(new THREE5.BoxGeometry(0.02, 0.28, 0.22), M.rust, 0, 0.15, 0, { parent: shovel });
  h.mesh(new THREE5.BoxGeometry(0.03, 0.03, 0.14), M.oak, 0, 1.3, 0, { parent: shovel });
  h.refs.shovel = shovel;
  h.rbox(17, 0.25, -10.6, 0.5, 0.3, 0.6, new THREE5.MeshStandardMaterial({ color: 3824170, roughness: 0.6 }), 0.03);
  h.collide(16.7, -10.95, 17.3, -10.25);
  for (let i = 0; i < 4; i++) h.mesh(new THREE5.CylinderGeometry(0.09, 0.09, 0.2, 14), M.rust, 14.4 + i * 0.22, 0.1, -12.2);
  const hose = h.mesh(new THREE5.TorusGeometry(0.25, 0.02, 6, 24), new THREE5.MeshStandardMaterial({ color: 2775594, roughness: 0.6 }), 17.5, 1.2, -11);
  hose.rotation.y = PI2 / 2;
  h.refs.shedDoor = h.door({ x: 15.8, z: -10, axis: "x", w: 0.86, hinge: -1, swing: 1, locked: true, label: "shed door", mat: M.shedDoor, onLocked: (g) => g.story.shedLock() });
  const pad = h.mesh(new RoundedBoxGeometry2(0.06, 0.08, 0.03, 2, 8e-3), M.brass, 16.12, 1.05, -9.96);
  h.refs.padlock = pad;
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
    this.fixtures = [];
    this.lv = 0;
    this.Y = 0;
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
    M.sheet.side = THREE6.DoubleSide;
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
    M.counter = new THREE6.MeshStandardMaterial({ color: 13616813, roughness: 0.4 });
    M.black = new THREE6.MeshStandardMaterial({ color: 723465, roughness: 0.9 });
    M.glass = new THREE6.MeshPhysicalMaterial({ color: 10465472, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE6.DoubleSide });
    M.screen = new THREE6.MeshPhysicalMaterial({ color: 922128, roughness: 0.15, clearcoat: 1 });
    M.lampshade = new THREE6.MeshStandardMaterial({ color: 14207136, roughness: 0.9, side: THREE6.DoubleSide, transparent: true, opacity: 0.95 });
    M.bathFloor = tiles(32);
    areaMaterials(M);
    const WALL = [1.35, CEIL];
    photo(M.wood, "wood_floor_worn", { uv: 2, tint: 14209224 });
    photo(M.vinyl, "old_linoleum_flooring_01", { uv: 1, tint: 13156532 });
    photo(M.tile, "long_white_tiles", { uv: 0.9, tint: 14210248 });
    photo(M.bathFloor, "worn_tile_floor", { uv: 0.6 });
    photo(M.hall, "decrepit_wallpaper", { uv: WALL, tint: 13616304 });
    photo(M.kitchenW, "painted_plaster_wall", { uv: WALL, tint: 14208942 });
    for (const k of ["living", "child", "nursery", "parents"]) photo(M[k], "decrepit_wallpaper", { uv: WALL, color: false, normal: 1.2 });
    photo(M.ceil, "ceiling_interior", { uv: 2, tint: 13683908 });
    photo(M.dark, "wood_table_worn", { uv: 1 });
    photo(M.oak, "wood_cabinet_worn_long", { uv: 1 });
    photo(M.brick, "red_brick_03", { uv: 1.2 });
    photo(M.sheet, "rough_linen", { uv: 3, color: false, normal: 0.8 });
    photo(M.rug, "dirty_carpet", { uv: [3.6, 2.7], color: false });
    photo(M.runner, "dirty_carpet", { uv: [11.5, 0.9], color: false });
    photo(M.blanket, "waffle_pique_cotton", { uv: 1, color: false });
    photo(M.blanketBlue, "waffle_pique_cotton", { uv: 1, color: false });
    for (const k of ["paint", "paintGreen", "paintBlue"]) photo(M[k], "white_plaster_02", { uv: 1, color: false, normal: 0.5 });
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
    const g = new THREE6.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.addStatic(g, mat, opt);
  }
  rbox(cx, cy, cz, sx, sy, sz, mat, r = 0.02, opt) {
    const g = new RoundedBoxGeometry3(sx, sy, sz, 2, r).translate(cx, cy, cz);
    this.addStatic(g, mat, opt);
  }
  collide(x0, z0, x1, z1, lv = this.lv) {
    this.colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), on: true, lv });
    return this.colliders[this.colliders.length - 1];
  }
  flush() {
    for (const [mat, list] of this.statics) {
      const g = mergeGeometries2(list, false);
      const m = new THREE6.Mesh(g, mat);
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this.statics.clear();
  }
  mesh(geo, mat, x, y, z, { cast = true, parent } = {}) {
    const m = new THREE6.Mesh(geo, mat);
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
  room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings = {}, surface = "wood", wsu = 1 / 1.35, wsv = 1 / CEIL, opt = {}) {
    const Y = this.Y, box0 = this.box;
    this.box = (a, b, c, d, e, f, m, o) => box0.call(this, a, b + Y, c, d, e + Y, f, m, o);
    try {
      this._room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings, surface, wsu, wsv, opt);
    } finally {
      this.box = box0;
    }
  }
  _room(name, x0, z0, x1, z1, wallMat, floorMat, floorScale, openings, surface, wsu, wsv, opt) {
    const Y = this.Y, ext = opt.ext || [], H = opt.h ?? CEIL;
    this.floorZones.push({ x0, z0, x1, z1, surface, name, lv: this.lv });
    const fl = new THREE6.BoxGeometry(x1 - x0, 0.05, z1 - z0).translate((x0 + x1) / 2, -0.025 + Y, (z0 + z1) / 2);
    this.addStatic(fl, floorMat, { su: 1 / floorScale });
    if (opt.ceil !== false) this.box(x0, H, z0, x1, H + 0.08, z1, opt.ceilMat || this.M.ceil, { su: 0.5 });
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
        if (ext.includes(side)) {
          const e0 = f0 - W.inward * 0.055, ya = y0 <= 1e-3 ? -0.35 : y0, yb = y1 >= H - 1e-3 ? opt.extTop ?? H + 0.25 : y1;
          const xa = a0 - (a0 <= W.a0 + 1e-3 ? 0.055 : 0), xb = a1 + (a1 >= W.a1 - 1e-3 ? 0.055 : 0);
          if (W.along === "x") this.box(xa, ya, Math.min(f0, e0), xb, yb, Math.max(f0, e0), this.M.siding, { su: 1 });
          else this.box(Math.min(f0, e0), ya, xa, Math.max(f0, e0), yb, xb, this.M.siding, { su: 1 });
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
        seg(a, b0, 0, H, true);
        baseRuns.push([a, b0]);
        const top = o.top ?? 2.1;
        if (o.type === "door") {
          seg(b0, b1, top, H, false);
        } else {
          const sill = o.sill ?? 0.9;
          seg(b0, b1, 0, sill, true);
          seg(b0, b1, top, H, false);
          baseRuns.push([b0, b1]);
          this.window(W, o, f0, sill, top, opt.frameMat);
        }
        const cw = 0.075, cd = 0.022;
        if (opt.trim !== false) {
          trim(b0 - cw, b0, 0, top + cw, cd);
          trim(b1, b1 + cw, 0, top + cw, cd);
          trim(b0 - cw, b1 + cw, top, top + cw, cd);
        }
        if (opt.trim === false) {
          a = b1;
          continue;
        }
        if (W.along === "x") {
          this.box(b0, 0, Math.min(f0, f1), b0 + 0.02, top, Math.max(f0, f1), this.M.paint);
          this.box(b1 - 0.02, 0, Math.min(f0, f1), b1, top, Math.max(f0, f1), this.M.paint);
        } else {
          this.box(Math.min(f0, f1), 0, b0, Math.max(f0, f1), top, b0 + 0.02, this.M.paint);
          this.box(Math.min(f0, f1), 0, b1 - 0.02, Math.max(f0, f1), top, b1, this.M.paint);
        }
        a = b1;
      }
      seg(a, W.a1, 0, H, true);
      baseRuns.push([a, W.a1]);
      if (opt.trim !== false) {
        for (const [r0, r1] of baseRuns) trim(r0, r1, 0, 0.13, 0.018);
        trim(W.a0, W.a1, H - 0.09, H, 0.03);
      }
    }
  }
  window(W, o, f0, sill, top, frameMat) {
    this.windows.push({ W, o, sill: sill + this.Y, top: top + this.Y, lv: this.lv });
    const M = this.M, b0 = o.c - o.w / 2, b1 = o.c + o.w / 2, mid = W.fixed;
    const g = new THREE6.Group();
    g.position.y = this.Y;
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
    const unit = new THREE6.BoxGeometry(1, 1, 1);
    const fr = (a, y, sa, sy, depth = 0.09) => {
      const m = new THREE6.Mesh(unit, frameMat || M.paint);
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
    const sb = new THREE6.Mesh(unit, M.paint);
    place(sb, o.c, sill - 0.015, mid + W.inward * 0.11, o.w + 0.2, 0.03, 0.16);
    sb.receiveShadow = true;
    g.add(sb);
    const pane = (mat, off) => {
      const m = new THREE6.Mesh(new THREE6.PlaneGeometry(o.w - 0.1, top - sill - 0.1), mat);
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
    pane(this.rainMat || (this.rainMat = new THREE6.MeshBasicMaterial({ map: rainStreaks(), transparent: true, opacity: 0.3, depthWrite: false, color: 10135739, side: THREE6.DoubleSide })), 4e-3);
  }
  // ---------- doors ----------
  door({ x, z, axis, w = 0.86, hinge = -1, swing = 1, open = 0, locked = false, mat, label: label2 = "door", onLocked, y = this.Y }) {
    const M = this.M;
    const pivot = new THREE6.Group();
    const hingeA = (axis === "x" ? x : z) + hinge * (w / 2);
    if (axis === "x") pivot.position.set(hingeA, y, z);
    else pivot.position.set(x, y, hingeA);
    let base;
    if (axis === "x") base = hinge < 0 ? 0 : Math.PI;
    else base = hinge < 0 ? -Math.PI / 2 : Math.PI / 2;
    const leaf2 = new THREE6.Group();
    pivot.add(leaf2);
    const pw = w - 0.03, ph = 2.06;
    const panel = this.mesh(new RoundedBoxGeometry3(pw, ph, 0.042, 2, 8e-3), mat || M.paint, pw / 2 + 0.012, ph / 2 + 0.01, 0, { parent: leaf2 });
    for (const s of [-1, 1]) for (const [py, phh] of [[0.55, 0.75], [1.5, 0.85]]) {
      const rp = this.mesh(new RoundedBoxGeometry3(pw * 0.36, phh, 0.012, 2, 4e-3), mat || M.paint, 0, py, s * 0.024, { parent: leaf2 });
      rp.position.x = pw / 2 + 0.012 - pw * 0.21;
      const rp2 = rp.clone();
      rp2.position.x = pw / 2 + 0.012 + pw * 0.21;
      leaf2.add(rp2);
    }
    for (const s of [-1, 1]) {
      const k = this.mesh(new THREE6.SphereGeometry(0.028, 16, 12), M.brass, pw - 0.06, 1, s * 0.055, { parent: leaf2 });
      const st = this.mesh(new THREE6.CylinderGeometry(8e-3, 8e-3, 0.05), M.brass, pw - 0.06, 1, s * 0.03, { parent: leaf2 });
      st.rotation.x = Math.PI / 2;
    }
    this.scene.add(pivot);
    const col = axis === "x" ? this.collide(x - w / 2, z - 0.06, x + w / 2, z + 0.06) : this.collide(x - 0.06, z - w / 2, x + 0.06, z + w / 2);
    const d = { pivot, base, swing, amt: open, target: open, locked, col, label: label2, w, onLocked, pos: new THREE6.Vector3(x, y + 1, z), slam: false };
    d.update = (dt) => {
      const sp = d.slam ? 6 : 1.4;
      d.amt += Math.sign(d.target - d.amt) * Math.min(Math.abs(d.target - d.amt), dt * sp);
      pivot.rotation.y = base + swing * d.amt * 1.55;
      col.on = d.amt < 0.08;
    };
    d.update(0);
    this.interact(leaf2, {
      prompt: () => d.locked ? `Try the ${label2}` : d.target > 0.5 ? "Close" : "Open",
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
    const geo = new THREE6.PlaneGeometry(w + hang * 2, d + hang * 2, seg, seg);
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
    const m = new THREE6.Mesh(geo, this.M.sheet);
    m.position.set(cx, 0, cz);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    this.scene.add(m);
    this.present.push(m);
    return m;
  }
  movingBoxes(x, z, n, rot = 0) {
    const g = new THREE6.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const s = 0.4 + Math.random() * 0.15;
      const m = this.mesh(new RoundedBoxGeometry3(s * 1.2, s * 0.8, s, 2, 0.01), this.M.box, (Math.random() - 0.5) * 0.08, y + s * 0.4, (Math.random() - 0.5) * 0.08, { parent: g });
      m.rotation.y = (Math.random() - 0.5) * 0.3;
      y += s * 0.8;
    }
    this.present.push(g);
    this.collide(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    return g;
  }
  frame(x, y, z, w, h, rotY, mat, frameMat) {
    const g = new THREE6.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    this.scene.add(g);
    this.mesh(new RoundedBoxGeometry3(w + 0.06, h + 0.06, 0.025, 2, 6e-3), frameMat || this.M.dark, 0, 0, 0, { parent: g });
    const pic = new THREE6.Mesh(new THREE6.PlaneGeometry(w, h), mat);
    pic.position.z = 0.0135;
    g.add(pic);
    const gl = new THREE6.Mesh(new THREE6.PlaneGeometry(w, h), new THREE6.MeshPhysicalMaterial({ color: 16777215, transparent: true, opacity: 0.06, roughness: 0.02, depthWrite: false }));
    gl.position.z = 0.016;
    g.add(gl);
    return g;
  }
  // =================================================================
  build() {
    const M = this.M;
    const X = (...ext) => ({ ext, extTop: 3.02 }), W = 1 / 1.35, WV = 1 / CEIL;
    this.room("kitchen", 0, 0, 5, 5, M.kitchenW, M.vinyl, 1, {
      n: [{ c: 2.5, w: 1.2, type: "window" }],
      w: [{ c: 3.2, w: 1, type: "window" }],
      s: [{ c: 1, w: 0.82, type: "door" }, { c: 3, w: 0.9, type: "door" }],
      e: [{ c: 2.5, w: 1, type: "door" }]
    }, "vinyl", W, WV, X("n", "w"));
    this.room("living", 5, 0, 14, 5, M.living, M.wood, 2, {
      n: [{ c: 7.5, w: 1.25, type: "window" }, { c: 10, w: 0.9, type: "door" }, { c: 11.3, w: 1.25, type: "window" }],
      w: [{ c: 2.5, w: 1, type: "door" }],
      s: [{ c: 9.5, w: 1.6, type: "door" }]
    }, "wood", W, WV, X("n", "e"));
    this.room("hall", 0, 5, 14, 7, M.hall, M.wood, 2, {
      n: [{ c: 3, w: 0.9, type: "door" }, { c: 9.5, w: 1.6, type: "door" }],
      s: [{ c: 2, w: 0.86, type: "door" }, { c: 6.5, w: 0.86, type: "door" }, { c: 11.5, w: 0.86, type: "door" }],
      w: [{ c: 6, w: 0.86, type: "door" }],
      e: [{ c: 6, w: 0.96, type: "door", top: 2.15 }]
    }, "wood", W, WV, X("e"));
    this.room("bath", 0, 7, 4, 12, M.tile, M.bathFloor, 0.6, { n: [{ c: 2, w: 0.86, type: "door" }], s: [{ c: 2.4, w: 0.7, type: "window", sill: 1.35, top: 2 }] }, "tile", 1 / 0.9, 1 / 0.9, X("w", "s"));
    this.room("child", 4, 7, 9, 12, M.child, M.wood, 2, { n: [{ c: 6.5, w: 0.86, type: "door" }], s: [{ c: 6.8, w: 1.2, type: "window" }] }, "wood", W, WV, X("s"));
    this.room("parents", 9, 7, 14, 12, M.parents, M.wood, 2, { n: [{ c: 11.5, w: 0.86, type: "door" }], s: [{ c: 11, w: 1.2, type: "window" }], e: [{ c: 11, w: 0.9, type: "window" }] }, "wood", W, WV, X("s", "e"));
    this.room("nursery", -4, 4, 0, 8, M.nursery, M.wood, 2, { e: [{ c: 6, w: 0.86, type: "door" }], w: [{ c: 6, w: 0.9, type: "window" }] }, "wood", W, WV, { ext: ["n", "w", "s"], extTop: 2.88 });
    this.kitchen();
    this.living();
    this.hall();
    this.bath();
    this.childRoom();
    this.parentsRoom();
    this.nursery();
    this.outside();
    addDetails(this);
    buildAreas(this);
    for (const [x, z] of [[2.5, 2.5], [3.5, 6], [10.5, 6], [2, 9.6], [6.5, 9.6], [9.6, 2.5], [11.5, 9.6], [-2, 6]]) this.fixtures.push({ pos: new THREE6.Vector3(x, 2.3, z), lv: 0, color: 16764826, power: 5, range: 8, needsPower: true });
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
      onLocked: (g) => g.say(g.state.hasKey ? "" : g.state.phoned ? "Locked. It said the key was in the music box." : "Locked. You don't remember this door.")
    });
    {
      const v = new THREE6.Mesh(new THREE6.PlaneGeometry(0.82, 2.1), new THREE6.MeshBasicMaterial({ color: 0 }));
      v.position.set(1, 1.05, 4.995);
      v.rotation.y = Math.PI;
      this.scene.add(v);
    }
    D.basementDoor = this.door({ x: 1, z: 4.955, axis: "x", w: 0.8, hinge: -1, swing: -1, open: 0, label: "basement door", mat: M.paint });
    D.basementDoor.col.on = false;
    D.basementDoor.update = function() {
    };
    D.backDoor = this.door({ x: 10, z: 0, axis: "x", w: 0.86, hinge: 1, swing: 1, open: 0, locked: true, label: "back door", mat: M.oak, onLocked: (g) => g.story.backDoor() });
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
    const fa = this.mesh(new THREE6.CylinderGeometry(0.015, 0.02, 0.3), M.steel, 2.5, 1.05, 0.15);
    const sp = this.mesh(new THREE6.CylinderGeometry(0.012, 0.012, 0.2), M.steel, 2.5, 1.19, 0.25);
    sp.rotation.x = Math.PI / 2;
    this.box(0.07, 1.45, 0.07, 1.7, 2.2, 0.42, M.paintGreen);
    this.box(3.3, 1.45, 0.07, 4, 2.2, 0.42, M.paintGreen);
    for (const [a, b] of [[0.1, 0.85], [0.9, 1.67], [3.33, 3.97]]) this.box(a, 1.48, 0.42, b, 2.17, 0.44, M.paintGreen);
    this.box(0.07, 0, 1, 0.72, 0.9, 1.75, M.porcelain);
    this.box(0.07, 0.9, 1, 0.72, 0.93, 1.75, M.black);
    for (const [zz, xx] of [[1.18, 0.25], [1.55, 0.25], [1.18, 0.52], [1.55, 0.52]]) this.mesh(new THREE6.CylinderGeometry(0.08, 0.08, 0.015, 20), M.steel, xx, 0.94, zz);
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
    this.refs.calendar = this.frame(4.925, 1.55, 4.1, 0.26, 0.36, -Math.PI / 2, calendar(), M.paint);
    this.refs.calendar.children[0].visible = false;
    const hm = new THREE6.Mesh(new THREE6.PlaneGeometry(0.27, 2.1), heightMarks(this.name));
    hm.position.set(3.68, 1.05, 4.926);
    hm.rotation.y = Math.PI;
    this.scene.add(hm);
    this.refs.heightMarks = hm;
    for (let i = 0; i < 9; i++) this.rbox(0.13, 0.42, 2.85 + i * 0.08, 0.08, 0.6, 0.05, M.paint, 0.02);
    this.movingBoxes(3.9, 4.3, 2, 0.4);
  }
  chair(x, z, rot, free) {
    const M = this.M, g = new THREE6.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.mesh(new THREE6.BoxGeometry(0.42, 0.04, 0.42), M.oak, 0, 0.45, 0, { parent: g });
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) this.mesh(new THREE6.BoxGeometry(0.035, 0.45, 0.035), M.oak, dx, 0.225, dz, { parent: g });
    for (const dx of [-0.18, 0.18]) this.mesh(new THREE6.BoxGeometry(0.035, 0.5, 0.035), M.oak, dx, 0.7, -0.19, { parent: g });
    this.mesh(new THREE6.BoxGeometry(0.4, 0.12, 0.025), M.oak, 0, 0.88, -0.19, { parent: g });
    this.mesh(new THREE6.BoxGeometry(0.4, 0.06, 0.025), M.oak, 0, 0.68, -0.19, { parent: g });
    if (!free) this.collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25);
    return g;
  }
  living() {
    const M = this.M;
    this.box(13.45, 0, 1.5, 13.93, 1.18, 3.5, M.brick, { su: 1 / 1.2 });
    this.box(13.65, 1.18, 1.8, 13.93, CEIL, 3.2, M.brick, { su: 1 / 1.2 });
    this.box(13.5, 0.02, 2.05, 13.93, 0.8, 2.95, M.black);
    this.box(13.3, 1.18, 1.35, 13.95, 1.26, 3.65, M.dark);
    this.box(12.9, 0, 1.6, 13.45, 0.04, 3.4, new THREE6.MeshStandardMaterial({ color: 3814962, roughness: 0.7 }));
    const log = this.mesh(new THREE6.CylinderGeometry(0.06, 0.07, 0.6, 10), M.dark, 13.7, 0.1, 2.5);
    log.rotation.x = Math.PI / 2;
    this.collide(13.3, 1.5, 13.95, 3.5);
    const clock = this.mesh(new RoundedBoxGeometry3(0.22, 0.28, 0.1, 2, 0.02), M.dark, 13.6, 1.4, 1.75);
    const face = new THREE6.Mesh(new THREE6.CircleGeometry(0.07, 24), new THREE6.MeshStandardMaterial({ color: 15261640, roughness: 0.5 }));
    face.position.set(13.487, 1.43, 1.75);
    face.rotation.y = -Math.PI / 2;
    this.scene.add(face);
    for (const z of [3.2, 3.42]) {
      this.mesh(new THREE6.CylinderGeometry(0.03, 0.045, 0.16, 12), M.brass, 13.6, 1.34, z);
      this.mesh(new THREE6.CylinderGeometry(0.012, 0.012, 0.12, 8), new THREE6.MeshStandardMaterial({ color: 15261900 }), 13.6, 1.48, z);
    }
    const photo2 = this.frame(13.62, 1.42, 2.55, 0.32, 0.24, -Math.PI / 2, familyPhoto(), M.brass);
    photo2.rotation.x = 0;
    photo2.rotation.z = 0;
    photo2.rotateX(-0.15);
    this.refs.photo = photo2;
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
    const past = new THREE6.Group();
    this.scene.add(past);
    this.past.push(past);
    const sofaMat = fabric(46, [120, 80, 60]);
    this.mesh(new RoundedBoxGeometry3(0.95, 0.46, 2.2, 3, 0.06), sofaMat, 8.78, 0.23, 2.5, { parent: past });
    this.mesh(new RoundedBoxGeometry3(0.22, 0.5, 2.2, 3, 0.06), sofaMat, 8.42, 0.7, 2.5, { parent: past });
    for (const z of [1.47, 3.53]) this.mesh(new RoundedBoxGeometry3(0.95, 0.24, 0.16, 3, 0.06), sofaMat, 8.78, 0.58, z, { parent: past });
    this.box(11.9, 0, 3.5, 12.7, 0.4, 4.3, M.dark);
    this.collide(11.85, 3.45, 12.75, 4.35);
    this.drape(12.3, 3.9, 0.8, 0.8, (lx, lz) => lz > 0.25 ? 0.95 : Math.abs(lx) > 0.28 ? 0.62 : 0.45, 0, 7);
    this.box(10, 0.4, 1.95, 11.1, 0.45, 3.05, M.dark);
    for (const [x, z] of [[10.05, 2], [11.05, 2], [10.05, 3], [11.05, 3]]) this.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.4, z + 0.025, M.dark);
    this.collide(10, 1.95, 11.1, 3.05);
    const rug2 = new THREE6.Mesh(new THREE6.PlaneGeometry(3.6, 2.7), M.rug);
    rug2.rotation.x = -Math.PI / 2;
    rug2.position.set(10.9, 4e-3, 2.5);
    rug2.receiveShadow = true;
    this.scene.add(rug2);
    this.floorZones.unshift({ x0: 9.1, z0: 1.15, x1: 12.7, z1: 3.85, surface: "rug" });
    this.box(5.07, 0, 3.55, 5.6, 0.55, 4.6, M.dark);
    this.collide(5.07, 3.5, 5.62, 4.62);
    this.rbox(5.36, 0.84, 4.07, 0.5, 0.56, 0.62, new THREE6.MeshStandardMaterial({ color: 2762274, roughness: 0.5 }), 0.03);
    const tvC = document.createElement("canvas");
    tvC.width = 128;
    tvC.height = 96;
    const tvT = new THREE6.CanvasTexture(tvC);
    tvT.colorSpace = THREE6.SRGBColorSpace;
    const tvMat = new THREE6.MeshPhysicalMaterial({ color: 922128, roughness: 0.12, clearcoat: 1, emissive: 16777215, emissiveMap: tvT, emissiveIntensity: 0 });
    const scr = new THREE6.Mesh(new THREE6.PlaneGeometry(0.42, 0.33), tvMat);
    scr.position.set(5.615, 0.86, 4.07);
    scr.rotation.y = Math.PI / 2;
    this.scene.add(scr);
    const tvLight = new THREE6.PointLight(11190527, 0, 5, 2);
    tvLight.position.set(5.9, 0.9, 4.07);
    this.scene.add(tvLight);
    this.refs.tv = { canvas: tvC, tex: tvT, mat: tvMat, light: tvLight, on: false, pos: new THREE6.Vector3(5.7, 0.9, 4.07) };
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
        const c = new THREE6.Color().setHSL(Math.random(), 0.3, 0.12 + Math.random() * 0.15);
        const b = this.mesh(new THREE6.BoxGeometry(bw, bh, 0.2), this.bookMat(c), x + bw / 2, y + bh / 2, 4.71);
        b.rotation.z = Math.random() < 0.1 ? 0.2 : 0;
        x += bw + 3e-3;
      }
    }
    this.mesh(new THREE6.CylinderGeometry(0.14, 0.16, 0.03, 20), M.brass, 13.3, 0.015, 0.45);
    this.mesh(new THREE6.CylinderGeometry(0.012, 0.012, 1.5, 8), M.brass, 13.3, 0.76, 0.45);
    this.mesh(new THREE6.CylinderGeometry(0.15, 0.24, 0.28, 24, 1, true), M.lampshade, 13.3, 1.55, 0.45);
    this.movingBoxes(6.2, 0.6, 3, 0.2);
    this.movingBoxes(7, 4.4, 2, -0.3);
    const cakeG = new THREE6.Group();
    cakeG.position.set(10.55, 0.45, 2.5);
    this.scene.add(cakeG);
    this.past.push(cakeG);
    this.mesh(new THREE6.CylinderGeometry(0.16, 0.16, 0.12, 32), new THREE6.MeshStandardMaterial({ color: 15918808, roughness: 0.6 }), 0, 0.06, 0, { parent: cakeG });
    this.mesh(new THREE6.CylinderGeometry(0.22, 0.22, 0.01, 32), M.porcelain, 0, 5e-3, 0, { parent: cakeG });
    const flames = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      this.mesh(new THREE6.CylinderGeometry(5e-3, 5e-3, 0.06), new THREE6.MeshStandardMaterial({ color: i % 2 ? 8956671 : 16751018 }), Math.cos(a) * 0.1, 0.15, Math.sin(a) * 0.1, { parent: cakeG });
      const f = new THREE6.Mesh(new THREE6.SphereGeometry(8e-3, 8, 6), new THREE6.MeshBasicMaterial({ color: 16765056 }));
      f.scale.y = 2;
      f.position.set(Math.cos(a) * 0.1, 0.195, Math.sin(a) * 0.1);
      cakeG.add(f);
      flames.push(f);
    }
    const cl = new THREE6.PointLight(16752704, 0, 6, 2);
    cl.position.set(0, 0.35, 0);
    cakeG.add(cl);
    this.refs.cake = { group: cakeG, light: cl, flames };
  }
  bookMat(c) {
    this._bm = this._bm || [];
    if (this._bm.length > 12) return this._bm[Math.random() * this._bm.length | 0];
    const m = new THREE6.MeshStandardMaterial({ color: c, roughness: 0.8 });
    this._bm.push(m);
    return m;
  }
  hall() {
    const M = this.M;
    const run = new THREE6.Mesh(new THREE6.PlaneGeometry(11.5, 0.9), M.runner);
    run.rotation.x = -Math.PI / 2;
    run.position.set(7.2, 4e-3, 6);
    run.receiveShadow = true;
    this.scene.add(run);
    this.floorZones.unshift({ x0: 1.45, z0: 5.55, x1: 12.95, z1: 6.45, surface: "rug" });
    this.box(12.3, 0.78, 5.08, 13.3, 0.82, 5.48, M.dark);
    for (const x of [12.34, 13.26]) for (const z of [5.12, 5.44]) this.box(x - 0.02, 0, z - 0.02, x + 0.02, 0.78, z + 0.02, M.dark);
    this.collide(12.3, 5.07, 13.3, 5.5);
    const phone = new THREE6.Group();
    phone.position.set(12.55, 0.82, 5.28);
    this.scene.add(phone);
    const pm = new THREE6.MeshPhysicalMaterial({ color: 1709074, roughness: 0.25, clearcoat: 0.8 });
    this.mesh(new RoundedBoxGeometry3(0.2, 0.09, 0.22, 3, 0.03), pm, 0, 0.045, 0, { parent: phone });
    const dial = this.mesh(new THREE6.CylinderGeometry(0.06, 0.06, 0.01, 24), new THREE6.MeshStandardMaterial({ color: 14209216, roughness: 0.4 }), 0, 0.075, 0.04, { parent: phone });
    dial.rotation.x = -0.5;
    const handset = new THREE6.Group();
    handset.position.set(0, 0.11, -0.02);
    phone.add(handset);
    this.mesh(new RoundedBoxGeometry3(0.22, 0.035, 0.05, 2, 0.015), pm, 0, 0, 0, { parent: handset });
    for (const x of [-0.1, 0.1]) this.mesh(new THREE6.CylinderGeometry(0.03, 0.032, 0.04, 16), pm, x, -0.01, 0, { parent: handset });
    this.refs.phone = { group: phone, handset, pos: new THREE6.Vector3(12.55, 0.9, 5.28) };
    const note = new THREE6.Mesh(new THREE6.PlaneGeometry(0.2, 0.2), notePaper(["Hi! Power is off until", "the sale on Monday.", "Please walk through and take", "anything you want to keep.", "The little room at the end of", "the hall was locked when we", "got here. Key may be in the", "main bedroom.   - Dana"]));
    note.rotation.x = -Math.PI / 2;
    note.rotation.z = 0.2;
    note.position.set(12.95, 0.822, 5.28);
    this.scene.add(note);
    this.refs.note = note;
    this.mesh(new THREE6.CylinderGeometry(0.02, 0.025, 1.8, 10), M.dark, 13.6, 0.9, 6.72);
    this.mesh(new THREE6.CylinderGeometry(0.18, 0.2, 0.03, 16), M.dark, 13.6, 0.015, 6.72);
    const coat = this.mesh(new THREE6.CylinderGeometry(0.08, 0.2, 0.9, 12, 1, true), fabric(47, [50, 45, 40]), 13.6, 1.2, 6.72);
    coat.material.side = THREE6.DoubleSide;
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
    this.box(0.2, 0.42, 11.3, 1.7, 0.585, 11.8, new THREE6.MeshStandardMaterial({ color: 9076848, roughness: 0.3 }));
    this.collide(0.07, 11.15, 1.85, 11.93);
    this.rbox(3.45, 0.2, 11.62, 0.38, 0.4, 0.5, M.porcelain, 0.1);
    this.rbox(3.45, 0.62, 11.85, 0.42, 0.42, 0.16, M.porcelain, 0.03);
    this.collide(3.2, 11.35, 3.7, 11.93);
    this.mesh(new THREE6.CylinderGeometry(0.08, 0.12, 0.78, 16), M.porcelain, 0.3, 0.39, 8.7);
    this.rbox(0.3, 0.82, 8.7, 0.45, 0.12, 0.55, M.porcelain, 0.04);
    this.mesh(new THREE6.CylinderGeometry(0.012, 0.015, 0.16), M.steel, 0.13, 0.95, 8.7);
    this.collide(0.07, 8.42, 0.55, 8.98);
    const mirror = new Reflector(new THREE6.PlaneGeometry(0.55, 0.72), { textureWidth: 768, textureHeight: 1024, color: 10132114, clipBias: 3e-3 });
    mirror.position.set(0.1, 1.58, 8.7);
    mirror.rotation.y = Math.PI / 2;
    this.scene.add(mirror);
    this.box(0.07, 1.18, 8.38, 0.095, 1.98, 9.02, M.paint);
    this.refs.mirror = mirror;
    this.mesh(new THREE6.CylinderGeometry(0.01, 0.01, 1.8), M.steel, 0.95, 2, 11.2).rotation.z = Math.PI / 2;
    const cg = new THREE6.PlaneGeometry(0.9, 1.5, 30, 1);
    const cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 22) * 0.04);
    cg.computeVertexNormals();
    const cur = new THREE6.Mesh(cg, fabric(48, [200, 210, 200]));
    cur.material.side = THREE6.DoubleSide;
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
    this.mesh(new RoundedBoxGeometry3(0.55, 0.06, 0.45, 2, 0.025), M.blanket, (x0 + x1) / 2 - 0.1, 1.42, 10.65).rotation.y = 0.15;
    for (const y of [0.55, 1.42, 1.6]) this.box(x1 - 0.06, y, z0, x1, y + 0.06, z1 - 0.5, M.paintBlue);
    for (let i = 0; i < 5; i++) this.box(x1 - 0.05, 0.4 + i * 0.27, z1 - 0.42, x1 + 0.01, 0.43 + i * 0.27, z1 - 0.08, M.paintBlue);
    this.collide(x0, z0, x1 + 0.02, z1);
    const bl = this.mesh(new RoundedBoxGeometry3(0.92, 0.05, 1.5, 2, 0.02), M.blanketBlue, (x0 + x1) / 2, 0.63, 10.2);
    const pil = this.mesh(new RoundedBoxGeometry3(0.55, 0.1, 0.32, 3, 0.04), M.mattress, (x0 + x1) / 2, 0.66, 9.25);
    this.refs.bunk = { x: (x0 + x1) / 2, z: 10, blanket: bl };
    this.box(x0 + 0.05, 0, z0 + 0.05, x1 - 0.05, 5e-3, z1 - 0.05, new THREE6.MeshStandardMaterial({ color: 1380879, roughness: 1 }));
    this.box(8.4, 0.7, 8, 8.93, 0.74, 9.2, M.oak);
    for (const z of [8.03, 9.17]) this.box(8.42, 0, z - 0.02, 8.9, 0.7, z + 0.02, M.oak);
    this.collide(8.38, 7.98, 8.93, 9.22);
    this.chair(8.05, 8.6, Math.PI / 2);
    const drawing = new THREE6.Mesh(new THREE6.PlaneGeometry(0.42, 0.315), crayonDrawing(this.name));
    drawing.position.set(8.925, 1.3, 8.6);
    drawing.rotation.y = -Math.PI / 2;
    drawing.rotation.z = 0.04;
    this.scene.add(drawing);
    this.refs.drawing = drawing;
    this.box(7.3, 0, 11.4, 8.3, 0.5, 11.93, M.paintBlue);
    this.collide(7.3, 11.4, 8.3, 11.93);
    const blockMats = [11549230, 3042480, 14200880, 3840586].map((c) => new THREE6.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    for (let i = 0; i < 7; i++) {
      const b = this.mesh(new RoundedBoxGeometry3(0.07, 0.07, 0.07, 2, 8e-3), blockMats[i % 4], 6.2 + Math.random() * 0.6, 0.035, 10.2 + Math.random() * 0.6);
      b.rotation.y = Math.random() * 3;
    }
    const bear = new THREE6.Group();
    bear.position.set(6, 0, 11.75);
    bear.rotation.y = Math.PI + 0.6;
    this.scene.add(bear);
    const fur = photo(fabric(49, [120, 86, 56]), "curly_teddy_natural", { uv: 0.4, color: false, normal: 1.5 });
    this.mesh(new THREE6.SphereGeometry(0.11, 16, 12), fur, 0, 0.12, 0, { parent: bear }).scale.set(1, 1.15, 0.9);
    this.mesh(new THREE6.SphereGeometry(0.08, 16, 12), fur, 0, 0.3, 0.02, { parent: bear });
    for (const s of [-1, 1]) {
      this.mesh(new THREE6.SphereGeometry(0.03, 10, 8), fur, s * 0.06, 0.37, 0.02, { parent: bear });
      this.mesh(new THREE6.SphereGeometry(0.04, 10, 8), fur, s * 0.1, 0.06, 0.07, { parent: bear });
      this.mesh(new THREE6.SphereGeometry(0.012, 8, 6), M.black, s * 0.028, 0.32, 0.09, { parent: bear });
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
      const g = new THREE6.Group();
      g.position.set(9.56, 0.17 + r * 0.27, 9.37 + c * 0.66);
      this.scene.add(g);
      this.mesh(new THREE6.BoxGeometry(0.03, 0.24, 0.62), M.oak, 0, 0, 0, { parent: g });
      this.mesh(new THREE6.BoxGeometry(0.03, 0.03, 0.12), M.brass, 0.025, 0.02, 0, { parent: g });
      this.mesh(new THREE6.BoxGeometry(0.4, 0.18, 0.56), M.oak, -0.21, -0.01, 0, { parent: g });
      drawers.push(g);
    }
    const top = drawers[5];
    this.refs.drawer = { group: top, open: 0, target: 0 };
    const keyG = new THREE6.Group();
    keyG.position.set(-0.15, 0.085, 0.08);
    top.add(keyG);
    this.mesh(new THREE6.TorusGeometry(0.018, 5e-3, 8, 16), M.brass, 0, 0, 0, { parent: keyG }).rotation.x = Math.PI / 2;
    this.mesh(new THREE6.BoxGeometry(0.06, 5e-3, 8e-3), M.brass, 0.045, 0, 0, { parent: keyG });
    this.mesh(new THREE6.BoxGeometry(0.012, 5e-3, 0.016), M.brass, 0.07, 0, 8e-3, { parent: keyG });
    keyG.visible = false;
    this.refs.key = keyG;
    const ribbon = this.mesh(new THREE6.TorusGeometry(0.03, 8e-3, 6, 16), new THREE6.MeshStandardMaterial({ color: 10496056, roughness: 0.8 }), -0.25, 0.085, -0.12, { parent: top });
    ribbon.rotation.x = Math.PI / 2;
    this.box(12.6, 0, 7.07, 13.93, 2.15, 7.68, M.dark);
    this.collide(12.6, 7.07, 13.93, 7.7);
    this.box(12.65, 0.05, 7.68, 13.25, 2.1, 7.7, M.black);
    const wd = new THREE6.Group();
    wd.position.set(12.62, 0, 7.7);
    wd.rotation.y = -0.5;
    this.scene.add(wd);
    this.mesh(new THREE6.BoxGeometry(0.64, 2.06, 0.03), M.dark, 0.32, 1.08, 0.015, { parent: wd });
    this.refs.wardrobe = wd;
    this.box(13.4, 0, 9.75, 13.9, 0.55, 10.2, M.dark);
    this.collide(13.4, 9.75, 13.9, 10.2);
    this.mesh(new THREE6.CylinderGeometry(0.1, 0.16, 0.2, 20, 1, true), M.lampshade, 13.65, 0.85, 9.97);
    this.mesh(new THREE6.CylinderGeometry(0.06, 0.08, 0.2, 14), M.porcelain, 13.65, 0.65, 9.97);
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
    this.mesh(new RoundedBoxGeometry3(0.6, 0.04, 0.5, 2, 0.015), fabric(50, [220, 200, 150]), -1.7, 0.47, 4.47).rotation.y = 0.3;
    const mob = new THREE6.Group();
    mob.position.set(-2, 2, 4.47);
    this.scene.add(mob);
    this.mesh(new THREE6.CylinderGeometry(3e-3, 3e-3, 0.7), M.steel, 0, 0.35, 0, { parent: mob });
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const s = this.mesh(new THREE6.CylinderGeometry(1e-3, 1e-3, 0.25), M.steel, Math.cos(a) * 0.22, -0.12, Math.sin(a) * 0.22, { parent: mob });
      this.mesh(i % 2 ? new THREE6.OctahedronGeometry(0.035) : new THREE6.SphereGeometry(0.03, 10, 8), new THREE6.MeshStandardMaterial({ color: [14729312, 11585760, 14721184][i % 3], roughness: 0.6 }), Math.cos(a) * 0.22, -0.26, Math.sin(a) * 0.22, { parent: mob });
    }
    this.mesh(new THREE6.TorusGeometry(0.22, 4e-3, 6, 32), M.steel, 0, 0, 0, { parent: mob }).rotation.x = Math.PI / 2;
    this.refs.mobile = mob;
    const rc = new THREE6.Group();
    rc.position.set(-3, 0, 6.9);
    rc.rotation.y = Math.PI * 0.82;
    this.scene.add(rc);
    const rcInner = new THREE6.Group();
    rc.add(rcInner);
    for (const s of [-1, 1]) {
      const r = this.mesh(new THREE6.TorusGeometry(0.9, 0.02, 6, 24, 0.75), M.oak, s * 0.22, 0.9, 0, { parent: rcInner });
      r.rotation.y = Math.PI / 2;
      r.rotation.z = -Math.PI / 2 - 0.375;
    }
    this.mesh(new THREE6.BoxGeometry(0.5, 0.04, 0.48), M.oak, 0, 0.42, 0, { parent: rcInner });
    for (const [x, z] of [[-0.22, 0.2], [0.22, 0.2], [-0.22, -0.2], [0.22, -0.2]]) this.mesh(new THREE6.BoxGeometry(0.035, 0.4, 0.035), M.oak, x, 0.22, z, { parent: rcInner });
    for (let i = 0; i < 6; i++) this.mesh(new THREE6.BoxGeometry(0.025, 0.7, 0.02), M.oak, -0.2 + i * 0.08, 0.8, -0.24, { parent: rcInner }).rotation.x = -0.15;
    this.mesh(new THREE6.BoxGeometry(0.5, 0.06, 0.04), M.oak, 0, 1.15, -0.29, { parent: rcInner });
    this.collide(-3.35, 6.55, -2.65, 7.25);
    this.refs.rocker = { group: rcInner, rock: 0, pos: new THREE6.Vector3(-3, 0.5, 6.9) };
    const sc = new THREE6.Mesh(new THREE6.PlaneGeometry(3.8, 1.9), nurseryScrawl(this.name));
    sc.position.set(-2, 1.05, 7.927);
    sc.rotation.y = Math.PI;
    this.scene.add(sc);
    this.refs.scrawl = sc;
    const cm = [10098712, 9048080, 6949900].map((c) => new THREE6.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    for (let i = 0; i < 6; i++) {
      const c = this.mesh(new THREE6.CylinderGeometry(5e-3, 5e-3, 0.08, 8), cm[i % 3], -2.6 + Math.random() * 1.2, 5e-3, 7.3 + Math.random() * 0.5);
      c.rotation.z = Math.PI / 2;
      c.rotation.y = Math.random() * 3;
    }
  }
  outside() {
    const ring = new THREE6.Mesh(new THREE6.CylinderGeometry(30, 30, 24, 48, 1, true), new THREE6.MeshBasicMaterial({ map: nightBackdrop(), side: THREE6.BackSide, color: 10134708, fog: false }));
    ring.material.map.wrapS = THREE6.RepeatWrapping;
    ring.material.map.repeat.x = 4;
    ring.position.set(5, 10, 6);
    this.scene.add(ring);
    this.refs.sky = ring;
    const fm = this.M.fence;
    for (let i = -10; i < 22; i += 0.4) this.box(i - 0.05, 0, 15.99, i + 0.05, 1.1, 16.02, fm);
    this.box(-10, 0.75, 15.95, 22, 0.85, 15.99, fm);
  }
  // which floor are we standing on?
  surfaceAt(x, z, lv = 0) {
    for (const f of this.floorZones) if ((f.lv || 0) === lv && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.surface;
    return lv === 0 ? "grass" : "wood";
  }
  roomAt(x, z, lv = 0) {
    for (const f of this.floorZones) if (f.name && (f.lv || 0) === lv && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.name;
    return null;
  }
};

// src/sounds.js
var SND = { "bell": 2, "breath": 1, "clasp": 2, "click": 3, "clink": 1, "clock": 1, "creak": 9, "door_close": 3, "door_open": 2, "drawer": 2, "giggle": 6, "glass": 1, "night": 1, "page": 1, "rain_in": 1, "rain_out": 1, "ring": 2, "step_carpet": 5, "step_concrete": 5, "step_grass": 5, "step_wood": 5, "thud": 5, "thunder": 4, "tin": 1, "tine": 2 };
var SND_BASES = [
  ...globalThis.HRY_SOUND_BASE ? [globalThis.HRY_SOUND_BASE] : [],
  "https://raw.githubusercontent.com/8rkggbb6zw-oss/-/44c4a6b352bb2f699769a36843816490979b3322/house-remembers-you/sounds/",
  "https://cdn.jsdelivr.net/gh/8rkggbb6zw-oss/-@44c4a6b352bb2f699769a36843816490979b3322/house-remembers-you/sounds/"
];

// src/vo.js
var VO = ["0021548e", "0baabf9d", "13bb3176", "165f8ff5", "18388a78", "1ccc4de3", "1eff156b", "20889eca", "2193e254", "295f7e35", "2f0bee0a", "2fd39110", "3222f897", "3876c68b", "45d72c85", "4a2270a5", "54d38d6d", "58bbeb87", "59a9e0ab", "6619f0f1", "66c9b105", "67cb16d8", "6fea1a8a", "7bbf145e", "7bf6df09", "7df5aa7a", "826935af", "82df48b1", "83631243", "86a836b5", "8b1f3913", "8cf69b7d", "97c4c26a", "a1211c80", "a2211e13", "a2ba7705", "a4bd4707", "a7d4fa4b", "ab3692e4", "ab95b4d7", "b4319222", "b572bf3a", "bb223dbb", "bb66a8fd", "bf1d2679", "c30f20ee", "c901aca7", "ca3c41d1", "ca846d3e", "cf0b0496", "cfb304d2", "d052d386", "d2d45ff1", "d3435b89", "d3b31fdd", "d3fdaf31", "d9b74405", "dda29831", "dfcc90d0", "e0fe917f", "e972d318", "ea72d4ab", "ebdd72d5", "ec72d7d1", "f2b10e9f", "f89088a9", "fd5d9ed2", "fd652aa6"];
var VO_BASES = [
  ...globalThis.HRY_SOUND_BASE ? [globalThis.HRY_SOUND_BASE + "vo/"] : [],
  "https://raw.githubusercontent.com/8rkggbb6zw-oss/-/04ec125c180ee24913a3387544cd74fd865da431/house-remembers-you/sounds/vo/",
  "https://cdn.jsdelivr.net/gh/8rkggbb6zw-oss/-@04ec125c180ee24913a3387544cd74fd865da431/house-remembers-you/sounds/vo/"
];
function voKey(s) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h.toString(16).padStart(8, "0");
}

// src/audio.js
var rawBank = {};
var fetchOne = async (f, bases = SND_BASES) => {
  for (const b of bases) {
    try {
      const r = await fetch(b + f);
      if (r.ok) return await r.arrayBuffer();
    } catch (e) {
    }
  }
  return null;
};
function prefetchSounds() {
  for (const k in SND) for (let i = 0; i < SND[k]; i++) {
    const f = `${k}_${i}.mp3`;
    if (!rawBank[f]) rawBank[f] = fetchOne(f);
  }
  for (const h of VO) if (!rawBank["vo/" + h]) rawBank["vo/" + h] = fetchOne(h + ".mp3", VO_BASES);
}
var Sound = class {
  constructor() {
    this.ctx = null;
    this.bank = {};
    this.vo = {};
    this.last = {};
    this.loaded = 0;
    this.total = 0;
  }
  // decode everything that downloaded; resolves when done (never rejects)
  loadBank(onProgress) {
    prefetchSounds();
    const ctx = this.ctx;
    const jobs2 = [];
    const decode = (ab) => new Promise((res) => {
      try {
        const p = ctx.decodeAudioData(ab, res, () => res(null));
        if (p && p.catch) p.catch(() => res(null));
      } catch (e) {
        res(null);
      }
    });
    for (const k in SND) for (let i = 0; i < SND[k]; i++) {
      this.total++;
      jobs2.push(rawBank[`${k}_${i}.mp3`].then((ab) => ab ? decode(ab.slice(0)) : null).then((buf) => {
        this.loaded++;
        if (onProgress) onProgress(this.loaded / this.total);
        if (buf) {
          (this.bank[k] = this.bank[k] || [])[i] = buf;
        }
      }));
    }
    for (const h of VO) rawBank["vo/" + h].then((ab) => ab ? decode(ab.slice(0)) : null).then((buf) => {
      if (buf) this.vo[h] = buf;
    });
    return Promise.all(jobs2).then(() => {
      for (const k in this.bank) this.bank[k] = this.bank[k].filter(Boolean);
      this.onBank();
      return Object.keys(this.bank).length;
    });
  }
  has(k) {
    return !!(this.bank[k] && this.bank[k].length);
  }
  // play a recording. o: {vol, rate, vary, wet, lp, hp, delay, offset, dur, loop, i, fadeIn, fadeOut}
  play(k, pos, o = {}) {
    if (!this.ctx || !this.has(k)) return null;
    const arr = this.bank[k];
    let i = o.i;
    if (i == null) {
      i = Math.random() * arr.length | 0;
      if (arr.length > 1 && i === this.last[k]) i = (i + 1) % arr.length;
      this.last[k] = i;
    }
    const buf = arr[i % arr.length], ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!o.loop;
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.vary == null ? 0.08 : o.vary));
    let node = src;
    if (o.lp) {
      const f = this.filt("lowpass", o.lp, 0.7);
      node.connect(f);
      node = f;
    }
    if (o.hp) {
      const f = this.filt("highpass", o.hp, 0.7);
      node.connect(f);
      node = f;
    }
    const g = this.out(pos, o.wet == null ? this.wetBase : o.wet);
    node.connect(g);
    const t = this.now + (o.delay || 0), v = o.vol == null ? 1 : o.vol;
    if (o.fadeIn) {
      g.gain.setValueAtTime(1e-4, t);
      g.gain.linearRampToValueAtTime(v, t + o.fadeIn);
    } else g.gain.setValueAtTime(v, t);
    let off = o.offset;
    if (off === "rand") off = Math.random() * Math.max(0, buf.duration - (o.dur || 0) - 0.1);
    const dur = o.dur ? Math.min(o.dur, buf.duration - (off || 0)) : void 0;
    if (dur && !o.loop) {
      const fo = o.fadeOut || Math.min(0.08, dur * 0.3);
      g.gain.setValueAtTime(v, t + Math.max(0, dur - fo));
      g.gain.linearRampToValueAtTime(1e-4, t + dur);
    }
    if (o.loop) src.start(t, off || 0);
    else if (dur) src.start(t, off || 0, dur);
    else src.start(t, off || 0);
    return { src, g, dur: dur || buf.duration / src.playbackRate.value };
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
    this.wetBase = 0.3;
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
    this.listener = { x: pos.x, y: pos.y, z: pos.z };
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
      const m = this.muffle ? this.muffle(pos) : 0;
      if (m) {
        const f = this.filt("lowpass", m, 0.6);
        g.connect(f);
        head = f;
      }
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
      head.connect(p);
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
    this.rainSynth = ctx.createGain();
    this.rainSynth.connect(this.rainG);
    const r1 = this.noiseSrc();
    const hp = this.filt("highpass", 900);
    const lp = this.filt("lowpass", 7e3);
    r1.connect(hp);
    hp.connect(lp);
    lp.connect(this.rainSynth);
    r1.start();
    const r2 = this.noiseSrc(true);
    const lp2 = this.filt("lowpass", 400);
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    r2.connect(lp2);
    lp2.connect(g2);
    g2.connect(this.rainSynth);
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
    this.windG = wg;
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
      if (Math.random() < 0.7 && !this.outdoors) this.drip();
      setTimeout(drip, 300 + Math.random() * 2200);
    };
    drip();
  }
  // called once the recordings are decoded: swap in real ambience beds
  onBank() {
    const ctx = this.ctx;
    if (this.has("rain_in") && this.has("rain_out")) {
      this.rainSynth.gain.setTargetAtTime(0, this.now, 0.5);
      this.rainInG = ctx.createGain();
      this.rainInLP = this.filt("lowpass", 9e3, 0.5);
      const a = ctx.createBufferSource();
      a.buffer = this.bank.rain_in[0];
      a.loop = true;
      a.connect(this.rainInLP);
      a.start(0, Math.random() * 5);
      this.rainOutG = ctx.createGain();
      this.rainOutG.gain.value = 0;
      this.rainOutG.connect(this.rainG);
      const b = ctx.createBufferSource();
      b.buffer = this.bank.rain_out[0];
      b.loop = true;
      b.connect(this.rainOutG);
      b.start(0, Math.random() * 5);
      this.rainInG.gain.value = 1;
      this.setOutdoors(!!this.outdoors);
    }
    if (this.has("night")) {
      this.nightG = ctx.createGain();
      this.nightG.gain.value = 0;
      this.nightG.connect(this.master);
      const n = ctx.createBufferSource();
      n.buffer = this.bank.night[0];
      n.loop = true;
      const lp = this.filt("lowpass", 6e3);
      n.connect(lp);
      lp.connect(this.nightG);
      n.start();
      this.setOutdoors(!!this.outdoors);
    }
    if (this.windG) this.windG.gain.value = 0.11;
    const settle = () => {
      if (this.ctx && !this.outdoors && this.listener && this.has("creak")) {
        const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 5, L = this.listener;
        this.play("creak", { x: L.x + Math.cos(a) * r, y: L.y + (Math.random() < 0.4 ? 1.4 : -0.6), z: L.z + Math.sin(a) * r }, { vol: 0.16 + Math.random() * 0.2, rate: 0.7 + Math.random() * 0.4, wet: 0.7, dur: 0.6 + Math.random() * 0.8, offset: "rand" });
      }
      setTimeout(settle, 6e3 + Math.random() * 16e3);
    };
    setTimeout(settle, 8e3);
  }
  // indoors/outdoors: rain opens up, crickets appear, reverb dries out
  setOutdoors(out) {
    this.outdoors = out;
    if (!this.ctx) return;
    const t = this.now;
    if (this.rainInG) {
      this.rainInG.gain.setTargetAtTime(out ? 0 : 1, t, 0.6);
      this.rainOutG.gain.setTargetAtTime(out ? 0.85 : 0, t, 0.6);
    }
    if (this.nightG) this.nightG.gain.setTargetAtTime(out ? 0.35 : 0.02, t, 0.8);
  }
  // room acoustics: how much reverb a sound gets, by space
  setRoom(kind) {
    if (!this.ctx || kind === this._room) return;
    this._room = kind;
    const w = { outside: 0.06, basement: 0.55, attic: 0.38, bath: 0.6, hall: 0.4, shed: 0.25 }[kind];
    this.wetBase = w == null ? 0.3 : w;
    this.verbIn.gain.setTargetAtTime(kind === "outside" ? 0.2 : kind === "basement" || kind === "bath" ? 0.8 : 0.55, this.now, 0.3);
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
    const map = { wood: ["step_wood", 1, 0], rug: ["step_carpet", 1, 0], tile: ["step_concrete", 1.12, 0], concrete: ["step_concrete", 0.95, 0], grass: ["step_grass", 1, 0] }[surface] || ["step_wood", 1, 0];
    if (this.has(map[0])) {
      this.play(map[0], pos, { vol: 0.55 * vol, rate: map[1], vary: 0.1, wet: surface === "grass" ? 0.04 : this.wetBase * 0.6 });
      if (surface === "wood" && Math.random() < 0.16) this.creak(pos, 0.35 * vol, 0.3 + Math.random() * 0.4);
      if (surface === "grass" && this.outdoors && Math.random() < 0.5 && this.has("step_grass")) this.play("step_grass", pos, { vol: 0.15 * vol, rate: 1.3, delay: 0.05, hp: 2e3, wet: 0 });
      return;
    }
    const s = this.noiseSrc();
    const f = surface === "tile" ? this.filt("bandpass", 2200, 1.2) : surface === "concrete" ? this.filt("bandpass", 1500, 0.9) : surface === "grass" ? this.filt("bandpass", 3200, 0.6) : surface === "rug" ? this.filt("lowpass", 500) : this.filt("lowpass", 900);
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
    if (surface === "grass") {
      const s2 = this.noiseSrc();
      const f2 = this.filt("highpass", 4e3);
      const g3 = this.out(pos, 0.1);
      this.env(g3, t + 0.02, 0.02, 0.08 * vol, 0.18);
      s2.connect(f2);
      f2.connect(g3);
      s2.start(t, Math.random());
      s2.stop(t + 0.3);
    }
  }
  // your own breathing: held and shaky while hiding, ragged when out of breath
  breath(on) {
    if (!this.ctx) return;
    if (on === void 0) {
      for (let i = 0; i < 4; i++) setTimeout(() => this.breathOnce(0.09, 0.5), i * 650);
      return;
    }
    clearInterval(this._br);
    if (on) {
      this._br = setInterval(() => this.breathOnce(0.045, 1.1), 2100);
      this.breathOnce(0.05, 1.1);
    }
  }
  breathOnce(vol, len) {
    if (this.has("breath")) {
      this.play("breath", null, { vol: vol * 6, wet: 0.04, rate: len > 0.8 ? 0.92 : 1.05, dur: len * 1.6, offset: "rand", fadeIn: 0.15 });
      return;
    }
    const t = this.now;
    const s = this.noiseSrc();
    const f = this.filt("bandpass", 900 + Math.random() * 300, 1.2);
    const g = this.out(null, 0.05);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    s.connect(f);
    f.connect(g);
    s.start(t, Math.random() * 2);
    s.stop(t + len + 0.05);
  }
  // mains hum while the power is on
  hum(on) {
    if (!this.ctx) return;
    if (!this._hum) {
      this._hum = this.ctx.createGain();
      this._hum.gain.value = 0;
      this._hum.connect(this.master);
      [60, 120, 180].forEach((f, i) => {
        const o = this.ctx.createOscillator();
        o.frequency.value = f;
        const g = this.ctx.createGain();
        g.gain.value = [0.5, 0.3, 0.12][i];
        o.connect(g);
        g.connect(this._hum);
        o.start();
      });
    }
    this._hum.gain.setTargetAtTime(on ? 0.012 : 0, this.now, 0.3);
    if (this.has("hum")) {
      if (on && !this._humS) this._humS = this.play("hum", null, { vol: 1e-4, loop: true, vary: 0, lp: 900, wet: 0.2 });
      if (this._humS) this._humS.g.gain.setTargetAtTime(on ? 0.12 : 1e-4, this.now, 0.4);
    }
  }
  creak(pos, vol = 1, dur = 0.8) {
    if (!this.ctx) return;
    if (this.has("creak")) {
      this.play("creak", pos, { vol: vol * 0.9, rate: 0.75 + Math.random() * 0.45, dur: Math.max(0.35, dur), offset: "rand", fadeIn: 0.04, fadeOut: Math.min(0.25, dur * 0.4) });
      return;
    }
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
    if (open && this.has("door_open")) {
      this.play("door_open", pos, { vol: 0.8, rate: 0.85 + Math.random() * 0.2 });
      return;
    }
    if (!open && this.has("door_close")) {
      this.play("door_close", pos, { vol: 0.9 });
      return;
    }
    this.creak(pos, 0.9, open ? 1.1 : 0.6);
    if (!open) setTimeout(() => this.thud(pos, 0.5), 550);
  }
  thud(pos, vol = 1) {
    if (!this.ctx) return;
    if (this.has("thud")) {
      this.play("thud", pos, { vol: Math.min(1.4, vol * 1.1), rate: 0.85 + (1 - Math.min(1, vol)) * 0.3, lp: 2500 + vol * 4e3 });
      if (vol > 0.7 && this.has("door_close")) this.play("door_close", pos, { vol: vol * 0.6 });
      return;
    }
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
    if (this.has("click")) {
      this.play("click", pos, { vol: 0.7, wet: this.wetBase * 0.5 });
      return;
    }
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
    if (this.has("thunder")) {
      this.play("thunder", null, { vol: vol * (this.outdoors ? 1.1 : 0.85), delay, lp: this.outdoors ? 16e3 : 900 + vol * 600, wet: this.outdoors ? 0.15 : 0.35, rate: 0.9 + Math.random() * 0.2 });
      if (!this.outdoors && vol > 0.8) setTimeout(() => this.creak(null, 0.15, 0.6), (delay + 0.4) * 1e3);
      return;
    }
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
    if (this.has("heart")) {
      this.play("heart", null, { vol: vol * 1.8, wet: 0, lp: 400, vary: 0.04 });
      return;
    }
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
  // Phone ring: a real 1950s rotary phone's bells, ringing every 6 s until it is answered. Returns stop(), which
  // cuts the bell at once, as picking up the receiver does. (Older fallbacks below.)
  phone(pos) {
    if (!this.ctx) return () => {
    };
    let alive = true;
    if (this.has("ring")) {
      let n = 0, timer = 0;
      const live = [];
      const ringR = () => {
        if (!alive) return;
        const i = n++ % this.bank.ring.length;
        live.push(this.play("ring", pos, { i, vol: 1.6, vary: 4e-3, wet: 0.35 }));
        live.push(this.play("ring", null, { i, vol: 0.1, vary: 0, lp: 1400, wet: 0.6 }));
        while (live.length > 4) live.shift();
        timer = setTimeout(ringR, 6e3);
      };
      ringR();
      return () => {
        alive = false;
        clearTimeout(timer);
        const t = this.now;
        for (const p of live) if (p) {
          p.g.gain.cancelScheduledValues(t);
          p.g.gain.setTargetAtTime(0, t, 0.015);
          p.src.stop(t + 0.2);
        }
      };
    }
    if (this.has("bell")) {
      const ringB = () => {
        if (!alive) return;
        for (const d of [0, 0.6]) this.play("bell", pos, { vol: 0.5, delay: d, dur: 0.42, rate: 1, vary: 0.01, offset: 0.05, fadeOut: 0.06, wet: 0.35 });
        setTimeout(ringB, 3e3);
      };
      ringB();
      return () => {
        alive = false;
      };
    }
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
    if (this.has("tine")) {
      const bases = [78, 89];
      notes.forEach((n, i) => {
        if (n == null) return;
        const t = i * tempo * (1 + (Math.random() - 0.5) * detune * 0.4);
        const m = n + 12;
        let k = Math.abs(m - bases[0]) <= Math.abs(m - bases[1]) ? 0 : 1;
        if (k >= this.bank.tine.length) k = 0;
        const r = Math.pow(2, (m - bases[k]) / 12) * (1 + (Math.random() - 0.5) * detune * 0.05);
        this.play("tine", pos, { i: k, vol: vol * 3.2, rate: r, vary: 0, delay: 0.05 + t, wet: 0.45 });
      });
      return notes.length * tempo;
    }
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
  voice(text, { f0 = 200, pos = null, vol = 0.12, rate = 0.075, whisper = false, at = 0, ...o } = {}) {
    if (!this.ctx) return;
    if (!o.synth) {
      const d = this.speak(o.key || o.tpl || text, { f0, pos, vol, who: o.who });
      if (d) return d;
    }
    if (/\b(hee|ha|hi)( (hee|ha|hi))+/i.test(text) && this.has("giggle")) {
      const r = this.play("giggle", pos, { vol: vol * 4, rate: f0 > 300 ? 1.06 : 1, vary: 0.06 });
      return r ? r.dur : 1;
    }
    const syl = Math.max(2, Math.round(text.replace(/[^a-z]/gi, "").length / 2.6));
    const t0 = this.now + 0.05 + at;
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
  // A recorded line. Memories sound half remembered: muffled, roomy, with a slow wobble like old tape.
  // Where the player's name falls, the recording drops out and only a smeared murmur of it is left.
  speak(tpl, { f0 = 200, pos = null, vol = 0.12, who = "" } = {}) {
    if (!this.ctx) return 0;
    if (/^[.\s]+$/.test(tpl)) return 1.2;
    const parts = tpl.split("{name}"), clips = parts.map((p, i) => this.vo[voKey(tpl + (parts.length > 1 ? "#" + i : ""))] || null);
    if (!clips.some(Boolean) || parts.some((p, i) => /[a-z]/i.test(p) && !clips[i] && !(i > 0 && /^[.,\s]*$/.test(p)))) return 0;
    const ctx = this.ctx, creepy = !/^(Mom|Dad|Below)$/.test(who) && /^(Phone|Ellis|\?\?\?|Hunter|)$/.test(who), phone = who === "Phone";
    const hunt = tpl.startsWith("H:");
    const g = this.out(pos, hunt ? 0 : creepy ? 0.55 : 0.42);
    g.gain.value = Math.min(1.3, vol * 6);
    let head = g;
    const f = (type, fr, q) => {
      const n = this.filt(type, fr, q);
      n.connect(head);
      head = n;
      return n;
    };
    if (phone) {
      f("lowpass", 3400, 0.7);
      f("highpass", 380, 0.7);
      f("peaking", 1600, 1).gain.value = 6;
    } else {
      f("lowpass", creepy ? 6500 : 4600, 0.6);
      f("highpass", hunt ? 45 : 110, 0.7);
    }
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.45 + Math.random() * 0.3;
    lg.gain.value = hunt || creepy ? 0 : 9;
    lfo.connect(lg);
    const bend = hunt ? -Math.random() * 60 : 0;
    let t = this.now + 0.05;
    const t0 = t;
    parts.forEach((p, i) => {
      if (i > 0 && this.name) {
        const d = this.voice(this.name, { f0, pos, vol: vol * 0.55, whisper: true, at: t - this.now - 0.05, synth: true, rate: 0.07 }) || 0.4;
        t += d + 0.06;
      }
      const b = clips[i];
      if (!b) return;
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.detune.value = bend;
      lg.connect(src.detune);
      src.connect(head);
      src.start(t);
      t += b.duration + 0.04;
    });
    lfo.start(t0);
    lfo.stop(t + 0.1);
    return t - t0;
  }
  whisper(pos, vol = 0.25) {
    return this.voice("shhhh come here come here", { whisper: true, pos, vol, rate: 0.09 });
  }
  // Swell that pulls you into a memory
  memoryIn() {
    if (!this.ctx) return;
    const t = this.now;
    this.play("clock", null, { vol: 0.35, dur: 9, offset: "rand", fadeIn: 2, fadeOut: 3, wet: 0.5, lp: 4e3, vary: 0 });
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
  // a body-blow: a deep drop in pitch with a crack on top, for the instant it lunges
  impact(vol = 1) {
    if (!this.ctx) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.5);
    const g = this.out(null, 0.2);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.9, t + 8e-3);
    g.gain.exponentialRampToValueAtTime(1e-4, t + 0.9);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.95);
    const n = this.noiseSrc(), lp = this.filt("lowpass", 900), ng = this.out(null, 0.3);
    this.env(ng, t, 2e-3, vol * 0.7, 0.25);
    n.connect(lp);
    lp.connect(ng);
    n.start(t);
    n.stop(t + 0.35);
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
  // its shriek: a torn, rising scream (several voices beating against each other through a harsh filter)
  shriek(pos, vol = 0.8) {
    if (!this.ctx) return;
    const t = this.now, dur = 0.5 + vol * 0.6;
    const sh = this.ctx.createWaveShaper(), cv2 = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i / 128 - 1;
      cv2[i] = Math.tanh(x * 6);
    }
    sh.curve = cv2;
    const bp = this.filt("bandpass", 2200, 1.4), g = this.out(pos, 0.5);
    sh.connect(bp);
    bp.connect(g);
    g.gain.setValueAtTime(1e-4, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.22, t + 0.04);
    g.gain.setValueAtTime(vol * 0.22, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
    [0, 13, -21, 34].forEach((dt) => {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(700 + dt * 5, t);
      o.frequency.exponentialRampToValueAtTime(1500 + dt * 9, t + dur * 0.3);
      o.frequency.exponentialRampToValueAtTime(900, t + dur);
      const vib = this.ctx.createOscillator(), vg = this.ctx.createGain();
      vib.frequency.value = 9 + Math.random() * 5;
      vg.gain.value = 60;
      vib.connect(vg);
      vg.connect(o.frequency);
      const og = this.ctx.createGain();
      og.gain.value = 0.3;
      o.connect(og);
      og.connect(sh);
      o.start(t);
      vib.start(t);
      o.stop(t + dur + 0.05);
      vib.stop(t + dur + 0.05);
    });
    const s = this.noiseSrc(), hf = this.filt("highpass", 1800), ng = this.ctx.createGain();
    ng.gain.value = 0.4;
    s.connect(hf);
    hf.connect(ng);
    ng.connect(sh);
    s.start(t);
    s.stop(t + dur);
  }
  // Rhythmic creak of a rocking chair
  // one-off real recordings used by the story
  fx(k, pos, o = {}) {
    return this.play(k, pos, o);
  }
  rocking(pos, times = 8) {
    for (let i = 0; i < times; i++) setTimeout(() => this.creak(pos, 0.5, 0.5), i * 1300);
  }
  // Small running footsteps somewhere (a child)
  childSteps(from, to, n = 8) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      const k = i / (n - 1);
      {
        const p = { x: from.x + (to.x - from.x) * k, y: 0.2, z: from.z + (to.z - from.z) * k };
        if (this.has("step_wood")) this.play("step_wood", p, { vol: 0.32, rate: 1.3, vary: 0.12, lp: 3500 });
        else this.footstep("wood", p, 0.6);
      }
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

// src/people.js
import * as THREE7 from "three";
var DATA = null;
var loading = null;
var geoCache = {};
var peopleReady = () => !!DATA;
function loadPeople() {
  if (loading) return loading;
  const bases = SND_BASES.map((b) => b.replace(/sounds\/$/, "models/"));
  loading = (async () => {
    for (const b of bases) {
      try {
        const r = await fetch(b + "people.bin");
        if (r.ok) {
          DATA = parse(await r.arrayBuffer());
          warm();
          return true;
        }
      } catch (e) {
      }
    }
    return false;
  })();
  return loading;
}
function warm() {
  const jobs2 = [["woman", "warm"], ["man", "warm"], ["child", "warm"], ["boy", "cold"], ["child", "other"], ["baby", "warm"]];
  const next = () => {
    const j = jobs2.shift();
    if (!j) return;
    try {
      makePerson(j[0], j[1]);
    } catch (e) {
    }
    setTimeout(next, 30);
  };
  setTimeout(next, 50);
}
function parse(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 1348031048) throw new Error("bad people.bin");
  const hl = dv.getUint32(4, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  let o = 8 + hl;
  const take = (T, n) => {
    const a = new T(buf, o, n);
    o += a.byteLength;
    o += -o & 3;
    return a;
  };
  const D = { H, orig: take(Uint16Array, H.nOut), uv: take(Uint16Array, H.nOut * 2), si: take(Uint8Array, H.nUsed * 4), sw: take(Uint8Array, H.nUsed * 4), parts: {}, chars: {} };
  for (const k in H.parts) D.parts[k] = take(Uint16Array, H.parts[k]);
  for (const k in H.chars) D.chars[k] = { P: take(Int16Array, H.nUsed * 3), J: take(Float32Array, H.bones.length * 3), ...H.chars[k] };
  D.bi = Object.fromEntries(H.bones.map((b, i) => [b.replace("mixamorig:", ""), i]));
  return D;
}
var REST = {
  LeftForeArm: [0, -0.1, -0.1],
  RightForeArm: [0, 0.1, 0.1],
  LeftHand: [0, 0, -0.05],
  RightHand: [0, 0, 0.05]
};
for (const s of ["Left", "Right"]) for (const f of ["Index", "Middle", "Ring", "Pinky"]) for (let k = 1; k <= 3; k++) REST[`${s}Hand${f}${k}`] = [0, 0, (s === "Left" ? -1 : 1) * (0.2 + k * 0.13)];
for (const s of ["Left", "Right"]) REST[`${s}HandThumb2`] = [0.25, 0, 0];
var TWIST = { LeftForeArm: 1, RightForeArm: -1 };
var TWIST_SIGN = globalThis.HRY_TWIST ?? 1;
function restPose(name) {
  const D = DATA, C = D.chars[name], nb = D.H.bones.length;
  const Jw = [];
  for (let i = 0; i < nb; i++) Jw.push(new THREE7.Vector3(C.J[i * 3], C.J[i * 3 + 1], C.J[i * 3 + 2]));
  const par = D.H.parents.map((p) => p ? D.H.bones.indexOf(p) : -1);
  const rest = { ...REST };
  for (const [arm, fore, sgn] of [["LeftArm", "LeftForeArm", 1], ["RightArm", "RightForeArm", -1]]) {
    const a = D.bi[arm], f = D.bi[fore], dx = (Jw[f].x - Jw[a].x) * sgn, dy = Jw[f].y - Jw[a].y;
    const below = Math.atan2(-dy, dx);
    rest[arm] = [0, 0, -sgn * (Math.PI / 2 - 0.14 - below)];
  }
  const world = [], newJ = [];
  const solve = (i) => {
    if (world[i]) return world[i];
    const nm = D.H.bones[i].replace("mixamorig:", ""), r = rest[nm] || [0, 0, 0];
    const local = new THREE7.Matrix4().makeRotationFromEuler(new THREE7.Euler(r[0], r[1], r[2]));
    const tw = TWIST[nm];
    if (tw) {
      const c = D.H.parents.findIndex((pp) => pp === D.H.bones[i]);
      if (c >= 0) local.multiply(new THREE7.Matrix4().makeRotationAxis(Jw[c].clone().sub(Jw[i]).normalize(), tw * TWIST_SIGN));
    }
    const p = par[i];
    local.setPosition(p < 0 ? Jw[i].clone() : Jw[i].clone().sub(Jw[p]));
    world[i] = p < 0 ? local : new THREE7.Matrix4().multiplyMatrices(solve(p), local);
    newJ[i] = new THREE7.Vector3().setFromMatrixPosition(world[i]);
    return world[i];
  };
  for (let i = 0; i < nb; i++) solve(i);
  const skinM = world.map((w, i) => new THREE7.Matrix4().multiplyMatrices(w, new THREE7.Matrix4().makeTranslation(-Jw[i].x, -Jw[i].y, -Jw[i].z)));
  const P2 = new Float32Array(D.H.nUsed * 3), v = new THREE7.Vector3(), acc = new THREE7.Vector3(), tmp = new THREE7.Vector3();
  for (let i = 0; i < D.H.nUsed; i++) {
    v.set(C.P[i * 3] * 1e-4, C.P[i * 3 + 1] * 1e-4, C.P[i * 3 + 2] * 1e-4);
    acc.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = D.sw[i * 4 + k] / 255;
      if (!w) continue;
      acc.addScaledVector(tmp.copy(v).applyMatrix4(skinM[D.si[i * 4 + k]]), w);
    }
    P2[i * 3] = acc.x;
    P2[i * 3 + 1] = acc.y;
    P2[i * 3 + 2] = acc.z;
  }
  return { P: P2, J: newJ, par };
}
function weldNormals(pos, index, orig, nUsed) {
  const acc = new Float32Array(nUsed * 3), a = new THREE7.Vector3(), b = new THREE7.Vector3(), c = new THREE7.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const i0 = index[t], i1 = index[t + 1], i2 = index[t + 2];
    a.fromArray(pos, i0 * 3);
    b.fromArray(pos, i1 * 3);
    c.fromArray(pos, i2 * 3);
    const n = b.sub(a).cross(c.sub(a));
    for (const i of [i0, i1, i2]) {
      const o = orig[i] * 3;
      acc[o] += n.x;
      acc[o + 1] += n.y;
      acc[o + 2] += n.z;
    }
  }
  const out = new Float32Array(orig.length * 3);
  for (let i = 0; i < orig.length; i++) {
    const o = orig[i] * 3;
    const l = Math.hypot(acc[o], acc[o + 1], acc[o + 2]);
    if (l > 1e-12) {
      out[i * 3] = acc[o] / l;
      out[i * 3 + 1] = acc[o + 1] / l;
      out[i * 3 + 2] = acc[o + 2] / l;
    } else out[i * 3 + 1] = 1;
  }
  return out;
}
function charGeo(name) {
  if (geoCache[name]) return geoCache[name];
  const D = DATA, n = D.H.nOut, rp = restPose(name);
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = D.orig[i] * 3;
    pos[i * 3] = rp.P[o];
    pos[i * 3 + 1] = rp.P[o + 1];
    pos[i * 3 + 2] = rp.P[o + 2];
  }
  const allIdx = new Uint32Array([...D.parts.body, ...D.parts.lashes]);
  sculptFace(name, pos, D.chars[name].eyes.map((e) => new THREE7.Vector3(...e)), centroid(pos, D.parts.teeth));
  const nrm = weldNormals(pos, allIdx, D.orig, D.H.nUsed);
  const clothN = weldNormals(pos, new Uint32Array([...D.parts.tights, ...D.parts.skirt, ...D.parts.hair]), D.orig, D.H.nUsed);
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) uv[i] = D.uv[i] / 65535;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    si[i * 4 + k] = D.si[D.orig[i] * 4 + k];
    sw[i * 4 + k] = D.sw[D.orig[i] * 4 + k] / 255;
  }
  const dom = new Uint8Array(n);
  for (let i = 0; i < n; i++) dom[i] = si[i * 4];
  const C = D.chars[name], eyes = C.eyes.map((e) => new THREE7.Vector3(...e));
  const mouth = centroid(pos, D.parts.teeth);
  const g = { name, pos, nrm, clothN, uv, si, sw, dom, J: rp.J, par: rp.par, eyes, eyeR: C.eyeR, mouth, height: C.height };
  g.ao = bakeAO(g, allIdx);
  g.colors = skinColors(g);
  g.lid = lidOffsets(g);
  g.jaw = jawOffsets(g);
  return geoCache[name] = g;
}
function sculptFace(name, pos, eyes, mouth) {
  const ed = eyes[0].distanceTo(eyes[1]), em = eyes[0].clone().add(eyes[1]).multiplyScalar(0.5);
  const ctr = new THREE7.Vector3(em.x, em.y - ed * 0.3, em.z - ed * 1.3);
  const n = pos.length / 3, p = new THREE7.Vector3(), d = new THREE7.Vector3();
  const lipF = { woman: 18e-4, man: 11e-4, child: 11e-4, boy: 9e-4, baby: 12e-4 }[name] || 1e-3;
  const adult = name === "woman" || name === "man", man = name === "man";
  const ell = (c, rx, ry, rz) => {
    const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz;
    return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy + dz * dz));
  };
  const m = mouth.clone();
  m.z += ed * 0.32;
  const my = mouth.y - ed * 0.04;
  for (let i = 0; i < n; i++) {
    p.fromArray(pos, i * 3);
    if (p.y < em.y - ed * 2.6 || p.y > em.y + ed * 1.6 || p.z < em.z - ed * 1.4) continue;
    d.copy(p).sub(ctr).normalize();
    let push = 0;
    const lip = ell(new THREE7.Vector3(m.x, my, m.z), ed * 0.5, ed * 0.2, ed * 0.35);
    if (lip > 0) {
      const xo = Math.abs(p.x - m.x) / ed, upper = p.y > my;
      const bow = upper ? 1 + 0.5 * Math.exp(-(((xo - 0.1) / 0.08) ** 2)) - 0.3 * Math.exp(-((xo / 0.05) ** 2)) : 1.15;
      push += Math.pow(lip, 0.6) * lipF * bow;
    }
    const ph = ell(new THREE7.Vector3(m.x, my + ed * 0.22, m.z), ed * 0.16, ed * 0.16, ed * 0.3);
    if (ph > 0) push += ph * 6e-4 * (Math.abs(p.x - m.x) / ed > 0.05 ? 1 : -0.6);
    for (const sgn of [-1, 1]) push += ell(new THREE7.Vector3(em.x + sgn * ed * 0.85, em.y - ed * 0.45, em.z - ed * 0.15), ed * 0.45, ed * 0.28, ed * 0.5) * (adult ? 18e-4 : 8e-4);
    if (man) {
      push += ell(new THREE7.Vector3(em.x, em.y + ed * 0.42, em.z + ed * 0.1), ed * 1.1, ed * 0.2, ed * 0.5) * 22e-4;
      for (const sgn of [-1, 1]) {
        const jw = ell(new THREE7.Vector3(em.x + sgn * ed * 1.05, em.y - ed * 1.65, em.z - ed * 0.9), ed * 0.45, ed * 0.45, ed * 0.6);
        if (jw > 0) {
          p.x += sgn * jw * 3e-3;
        }
      }
      push += ell(new THREE7.Vector3(m.x, m.y - ed * 0.85, m.z - ed * 0.05), ed * 0.4, ed * 0.3, ed * 0.4) * 15e-4;
    }
    if (push) p.addScaledVector(d, push);
    pos[i * 3] = p.x;
    pos[i * 3 + 1] = p.y;
    pos[i * 3 + 2] = p.z;
  }
}
var DIRS = (() => {
  const d = [], n = 26;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    d.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return d;
})();
function bakeAO(g, idx) {
  const P2 = g.pos, n = P2.length / 3, c = Math.max(35e-4, g.height * 45e-4);
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) {
    const x = P2[i * 3], y = P2[i * 3 + 1], z = P2[i * 3 + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const pad = 0.2;
  x0 -= pad;
  y0 -= pad;
  z0 -= pad;
  const nx = Math.ceil((x1 - x0 + pad) / c), ny = Math.ceil((y1 - y0 + pad) / c), nz = Math.ceil((z1 - z0 + pad) / c);
  const grid = new Uint8Array(nx * ny * nz);
  const mark = (x, y, z) => {
    const i = (x - x0) / c | 0, j = (y - y0) / c | 0, k = (z - z0) / c | 0;
    grid[(j * nz + k) * nx + i] = 1;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const e = Math.max(Math.hypot(P2[a] - P2[b], P2[a + 1] - P2[b + 1], P2[a + 2] - P2[b + 2]), Math.hypot(P2[a] - P2[d], P2[a + 1] - P2[d + 1], P2[a + 2] - P2[d + 2]), Math.hypot(P2[b] - P2[d], P2[b + 1] - P2[d + 1], P2[b + 2] - P2[d + 2]));
    const s = Math.max(1, Math.ceil(e / (c * 0.6)));
    for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
      const wu = u / s, wv = v / s, ww = 1 - wu - wv;
      mark(P2[a] * ww + P2[b] * wu + P2[d] * wv, P2[a + 1] * ww + P2[b + 1] * wu + P2[d + 1] * wv, P2[a + 2] * ww + P2[b + 2] * wu + P2[d + 2] * wv);
    }
  }
  const ao = new Float32Array(n), N = g.nrm, maxD = 0.16 * g.height / 1.7, step = c * 0.85, steps = Math.ceil(maxD / step);
  for (let i = 0; i < n; i++) {
    const px = P2[i * 3], py = P2[i * 3 + 1], pz = P2[i * 3 + 2], qx = N[i * 3], qy = N[i * 3 + 1], qz = N[i * 3 + 2];
    let occ = 0, wsum = 0;
    for (const d of DIRS) {
      const cs = d[0] * qx + d[1] * qy + d[2] * qz;
      if (cs < 0.1) continue;
      wsum += cs;
      let hit = 0;
      for (let k = 2; k <= steps; k++) {
        const r = k * step, x = (px + d[0] * r - x0) / c | 0, y = (py + d[1] * r - y0) / c | 0, z = (pz + d[2] * r - z0) / c | 0;
        if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
        if (grid[(y * nz + z) * nx + x]) {
          hit = 1 - r / maxD * 0.6;
          break;
        }
      }
      occ += hit * cs;
    }
    ao[i] = wsum ? 1 - occ / wsum : 1;
  }
  return ao;
}
function lidOffsets(g) {
  const n = g.pos.length / 3, out = new Float32Array(n * 3), R = g.eyeR, p = new THREE7.Vector3();
  const sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    for (const c of g.eyes) {
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, r = Math.hypot(dy, dz);
      if (dz < -R * 0.2 || r > R * 2 || Math.abs(dx) > R * 1.6) continue;
      const e = Math.atan2(dy, dz);
      if (e < -0.15 || e > 1.5) continue;
      const w = (1 - sm(R * 1.15, R * 1.9, Math.hypot(dx * 0.6, r))) * (1 - sm(0.9, 1.45, e)) * (1 - sm(R * 1, R * 1.6, Math.abs(dx)));
      if (w <= 0) continue;
      const th = (e + 0.28) * w;
      const cy = Math.cos(th), sy = Math.sin(th);
      const ny = dy * cy - dz * sy, nz = dy * sy + dz * cy;
      const k = Math.max(1, R * 1.04 / Math.max(1e-6, Math.hypot(dx, ny, nz)));
      out[i * 3] = dx * k - dx;
      out[i * 3 + 1] = ny * k - dy;
      out[i * 3 + 2] = nz * k - dz;
    }
  }
  return out;
}
function jawOffsets(g) {
  const n = g.pos.length / 3, out = new Float32Array(n * 3), ed = g.eyes[0].distanceTo(g.eyes[1]);
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5), my = g.mouth.y - ed * 0.04;
  const hy = em.y - ed * 0.75, hz = em.z - ed * 1.55, A = 0.22;
  const sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const teeth = new Set(DATA.parts.teeth), hb = DATA.bi.Head;
  for (let i = 0; i < n; i++) {
    const x = g.pos[i * 3] - em.x, y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2];
    let w;
    if (teeth.has(i)) w = y < g.mouth.y ? 1 : 0;
    else {
      if (g.dom[i] !== hb && g.dom[i] !== DATA.bi.Neck) continue;
      w = sm(my + ed * 0.03, my - ed * 0.1, y) * (1 - sm(my - ed * 0.85, my - ed * 1.45, y)) * sm(hz + ed * 0.1, hz + ed * 0.6, z) * (1 - sm(ed * 0.9, ed * 1.35, Math.abs(x)));
    }
    if (w <= 0) continue;
    const dy = y - hy, dz = z - hz, th = A * w, c = Math.cos(th), s = Math.sin(th);
    out[i * 3 + 1] = dy * c - dz * s - dy;
    out[i * 3 + 2] = dy * s + dz * c - dz;
  }
  return out;
}
function centroid(pos, idx) {
  const c = new THREE7.Vector3();
  for (const i of idx) {
    c.x += pos[i * 3];
    c.y += pos[i * 3 + 1];
    c.z += pos[i * 3 + 2];
  }
  return c.multiplyScalar(1 / idx.length);
}
function skinColors(g) {
  const n = g.pos.length / 3, col = new Float32Array(n * 3), L = LOOK[g.name];
  const hc = L ? L.hairRGB.map((v) => Math.pow(v / 255, 2.2) * 1.4) : null;
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5), ed = g.eyes[0].distanceTo(g.eyes[1]);
  const m = g.mouth.clone();
  m.z += ed * 0.32;
  m.y -= ed * 0.08;
  const nose = em.clone();
  nose.y -= ed * 0.55;
  nose.z += ed * 0.75;
  const p = new THREE7.Vector3();
  const ell = (c, rx, ry, rz) => {
    const dx = (p.x - c.x) / rx, dy = (p.y - c.y) / ry, dz = (p.z - c.z) / rz;
    return Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy + dz * dz));
  };
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    let r = 0.74, gg = 0.5, b = 0.4;
    const lip = Math.pow(ell(m, ed * 0.42, ed * 0.14, ed * 0.35), 0.45) * (p.z > m.z - ed * 0.25 ? 1 : 0);
    const cheekL = ell(new THREE7.Vector3(em.x + ed * 0.62, em.y - ed * 0.5, em.z + ed * 0.25), ed * 0.38, ed * 0.3, ed * 0.4);
    const cheekR = ell(new THREE7.Vector3(em.x - ed * 0.62, em.y - ed * 0.5, em.z + ed * 0.25), ed * 0.38, ed * 0.3, ed * 0.4);
    const nz = ell(nose, ed * 0.22, ed * 0.3, ed * 0.3);
    const under = Math.max(ell(new THREE7.Vector3(g.eyes[0].x, g.eyes[0].y - ed * 0.22, g.eyes[0].z), ed * 0.3, ed * 0.12, ed * 0.3), ell(new THREE7.Vector3(g.eyes[1].x, g.eyes[1].y - ed * 0.22, g.eyes[1].z), ed * 0.3, ed * 0.12, ed * 0.3));
    const flush = Math.min(1, cheekL + cheekR + nz * 0.8);
    const lipS = Math.min(1, lip * 1.6);
    r += flush * 0.05 - lipS * 0.1;
    gg -= lipS * 0.3 + flush * 0.08;
    b -= lipS * 0.15 + flush * 0.05;
    if (g.name === "woman" || g.name === "man") for (const sgn of [-1, 1]) {
      const ax = nose.x + sgn * ed * 0.38, ay = nose.y - ed * 0.05, bx = m.x + sgn * ed * 0.5, by = m.y - ed * 0.12;
      const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.y - ay) * vy) / (vx * vx + vy * vy)));
      const dd = Math.hypot(p.x - (ax + vx * t), p.y - (ay + vy * t)) / ed, outside = (p.x - (ax + vx * t)) * sgn > 0;
      if (p.z > m.z - ed * 0.7 && dd < 0.09 && t > 0.05) {
        const k = (1 - dd / 0.09) * Math.sin(t * Math.PI) * (g.name === "man" ? 0.16 : 0.1) * (outside ? 1 : 0.5);
        r -= k * 0.8;
        gg -= k * 0.85;
        b -= k * 0.7;
      }
    }
    r -= under * 0.1;
    gg -= under * 0.08;
    b -= under * 0.02;
    const lash = Math.max(...g.eyes.map((e) => {
      const d = Math.hypot(p.x - e.x, (p.y - e.y) * 1.25, p.z - e.z) / g.eyeR;
      return d < 1.55 ? 1 - Math.abs(d - 1.12) / 0.43 : 0;
    }));
    if (lash > 0) {
      r -= lash * 0.16;
      gg -= lash * 0.14;
      b -= lash * 0.1;
    }
    const myl = g.mouth.y - ed * 0.04;
    if (lipS > 0.05 && Math.abs(p.y - myl) < ed * 0.035 && p.z > m.z - ed * 0.3) {
      const k = 1 - Math.abs(p.y - myl) / (ed * 0.035);
      r *= 1 - k * 0.45;
      gg *= 1 - k * 0.55;
      b *= 1 - k * 0.5;
    }
    if (DATA.H.bones[g.dom[i]] === "mixamorig:Head" && Math.abs(p.x - em.x) > ed * 1.15 && p.y < em.y + ed * 0.35 && p.y > em.y - ed * 0.95) {
      r += 0.04;
      gg -= 0.06;
      b -= 0.04;
    }
    if (g.name === "man") {
      const jaw = ell(new THREE7.Vector3(m.x, m.y - ed * 0.35, m.z - ed * 0.55), ed * 1.15, ed * 0.75, ed * 1) * (p.y < em.y - ed * 0.75 ? 1 : 0) * (1 - lipS);
      r -= jaw * 0.14;
      gg -= jaw * 0.11;
      b -= jaw * 0.06;
    }
    const bone = DATA.H.bones[g.dom[i]];
    if (/Hand|Foot|Toe/.test(bone)) {
      r += 0.02;
      gg -= 0.04;
      b -= 0.03;
    }
    if (/Spine|Hips/.test(bone)) {
      r += 0.01;
      gg += 0.01;
      b += 0.01;
    }
    const s = Math.sin(p.x * 91 + p.y * 37) * Math.sin(p.z * 73 + p.y * 53) * 0.02;
    if (L) {
      const hd = hairline(g, L.hair, i), band = ed * 0.22;
      let hk = hd > -band ? Math.min(1, 1 + hd / band) * 0.55 : 0;
      for (const e of g.eyes) {
        const t = (p.x - e.x) * Math.sign(e.x - em.x) / ed;
        if (t > -0.36 && t < 0.44 && p.z > e.z - g.eyeR * 0.5) {
          const by = e.y + ed * (0.27 + Math.sin(Math.min(1, (t + 0.32) / 0.72 * 1.3) * 2.6) * 0.07);
          hk = Math.max(hk, (1 - Math.min(1, Math.abs(p.y - by) / (ed * (g.name === "man" ? 0.09 : 0.08)))) * (g.name === "baby" ? 0.1 : 0.2));
        }
      }
      if (hk > 0) {
        r += (hc[0] - r) * hk;
        gg += (hc[1] - gg) * hk;
        b += (hc[2] - b) * hk;
      }
    }
    const ao = Math.pow(g.ao[i], 1.4), red = (1 - g.ao[i]) * 0.12;
    col[i * 3] = (r + s) * (ao + red);
    col[i * 3 + 1] = (gg + s * 0.8) * ao;
    col[i * 3 + 2] = (b + s * 0.6) * ao;
  }
  g.oil = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    p.fromArray(g.pos, i * 3);
    g.oil[i] = Math.min(1, ell(new THREE7.Vector3(em.x, em.y + ed * 0.7, em.z + ed * 0.1), ed * 0.75, ed * 0.45, ed * 0.6) * 1.5 + ell(nose, ed * 0.3, ed * 0.75, ed * 0.5) * 1.6 + ell(new THREE7.Vector3(m.x, m.y - ed * 0.6, m.z), ed * 0.4, ed * 0.3, ed * 0.5) * 1.2 + ell(new THREE7.Vector3(m.x, g.mouth.y - ed * 0.04, m.z), ed * 0.45, ed * 0.18, ed * 0.35) * 2.2);
  }
  return col;
}
var COVER = {
  pyjamas: /Spine|Hips|Arm|ForeArm|UpLeg|Leg$|Shoulder/,
  dress: /Spine|Hips|Arm$|Shoulder|UpLeg/,
  gown: /Spine|Hips|Shoulder|UpLeg|Arm$/,
  shirt: /Spine|Hips|Arm|ForeArm|UpLeg|Leg$|Shoulder/
};
function partGeo(g, part, opts = {}) {
  const key = g.name + "/" + part + "/" + (opts.key || "");
  if (geoCache[key]) return geoCache[key];
  const D = DATA;
  let idx = D.parts[part];
  if (opts.cover) {
    const re = opts.cover, keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      if ([0, 1, 2].every((k) => re.test(D.H.bones[g.dom[idx[t + k]]]))) continue;
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    idx = keep;
  }
  if (opts.drop) {
    const re = opts.drop, keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      if ([0, 1, 2].some((k) => re.test(D.H.bones[g.dom[idx[t + k]]]))) continue;
      keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    idx = keep;
  }
  const map = /* @__PURE__ */ new Map(), sel = [];
  const index = [];
  for (const i of idx) {
    let j = map.get(i);
    if (j === void 0) {
      j = sel.length;
      map.set(i, j);
      sel.push(i);
    }
    index.push(j);
  }
  const N = sel.length, P2 = new Float32Array(N * 3), Nn = new Float32Array(N * 3), U = new Float32Array(N * 2), SI = new Uint16Array(N * 4), SW = new Float32Array(N * 4), CO = new Float32Array(N * 3);
  const src = part === "body" || part === "lashes" ? g.nrm : g.clothN, push = opts.push || 0;
  sel.forEach((i, j) => {
    for (let k = 0; k < 3; k++) {
      Nn[j * 3 + k] = src[i * 3 + k];
      P2[j * 3 + k] = g.pos[i * 3 + k] + Nn[j * 3 + k] * push;
      CO[j * 3 + k] = g.colors[i * 3 + k];
    }
    U[j * 2] = g.uv[i * 2];
    U[j * 2 + 1] = g.uv[i * 2 + 1];
    for (let k = 0; k < 4; k++) {
      SI[j * 4 + k] = g.si[i * 4 + k];
      SW[j * 4 + k] = g.sw[i * 4 + k];
    }
  });
  if (part === "tights" || part === "skirt") {
    foldCloth(g, part, sel, P2, Nn, opts);
    const key2 = sel.map((i) => DATA.orig[i]), ec = /* @__PURE__ */ new Map(), ek = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const e = ek(key2[index[t + k]], key2[index[t + (k + 1) % 3]]);
      ec.set(e, (ec.get(e) || 0) + 1);
    }
    const hem = /* @__PURE__ */ new Set();
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = key2[index[t + k]], b = key2[index[t + (k + 1) % 3]];
      if (ec.get(ek(a, b)) === 1) {
        hem.add(a);
        hem.add(b);
      }
    }
    opts.hem = sel.map((i) => hem.has(DATA.orig[i]));
    sel.forEach((i, j) => {
      if (opts.hem[j]) for (let k = 0; k < 3; k++) P2[j * 3 + k] += Nn[j * 3 + k] * 18e-4;
    });
    reNormal(P2, Nn, index, key2);
  }
  const geo = new THREE7.BufferGeometry();
  geo.setAttribute("position", new THREE7.BufferAttribute(P2, 3));
  geo.setAttribute("normal", new THREE7.BufferAttribute(Nn, 3));
  geo.setAttribute("uv", new THREE7.BufferAttribute(U, 2));
  geo.setAttribute("skinIndex", new THREE7.Uint16BufferAttribute(SI, 4));
  geo.setAttribute("skinWeight", new THREE7.BufferAttribute(SW, 4));
  if (part === "body" || part === "lashes" || part === "teeth") for (const [nm, src2] of [["lidD", g.lid], ["jawD", g.jaw]]) {
    const LD = new Float32Array(N * 3);
    sel.forEach((i, j) => {
      LD[j * 3] = src2[i * 3];
      LD[j * 3 + 1] = src2[i * 3 + 1];
      LD[j * 3 + 2] = src2[i * 3 + 2];
    });
    geo.setAttribute(nm, new THREE7.BufferAttribute(LD, 3));
  }
  if (part === "body") {
    const OI = new Float32Array(N);
    sel.forEach((i, j) => {
      OI[j] = g.oil[i];
    });
    geo.setAttribute("oil", new THREE7.BufferAttribute(OI, 1));
  }
  if (part === "body") {
    const HA = new Float32Array(N);
    sel.forEach((i, j) => {
      const b = DATA.H.bones[g.dom[i]] || "";
      HA[j] = /Hand(Index|Middle|Ring|Pinky|Thumb)3/.test(b) ? 2 : /Hand/.test(b) ? 1 : 0;
    });
    geo.setAttribute("hand", new THREE7.BufferAttribute(HA, 1));
  }
  if (part !== "body") sel.forEach((i, j) => {
    const a = (0.25 + 0.75 * Math.pow(g.ao[i], 1.2)) * (opts.hem && opts.hem[j] ? 0.72 : 1);
    CO[j * 3] = CO[j * 3 + 1] = CO[j * 3 + 2] = a;
  });
  geo.setAttribute("color", new THREE7.BufferAttribute(CO, 3));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius *= 1.6;
  return geoCache[key] = geo;
}
var hash3 = (x, y, z) => Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 0.5 + Math.sin(x * 5.3 - z * 7.1 + y * 3.7) * 0.5;
function foldCloth(g, part, sel, P2, Nn, opts) {
  const D = DATA, J = g.J, nb = D.H.bones.length;
  if (!g.axis) {
    g.axis = [];
    for (let b = 0; b < nb; b++) {
      const c = g.par.indexOf(b);
      g.axis.push(c >= 0 ? J[c].clone().sub(J[b]).normalize() : new THREE7.Vector3(0, 1, 0));
    }
  }
  const hips = J[D.bi.Hips], p = new THREE7.Vector3(), seed = opts.key ? opts.key.length * 1.7 : 1;
  sel.forEach((i, j) => {
    p.set(P2[j * 3], P2[j * 3 + 1], P2[j * 3 + 2]);
    let f;
    if (part === "skirt") {
      const depth = Math.min(1, Math.max(0, (hips.y - p.y) / (hips.y * 0.75)));
      const th = Math.atan2(p.x - hips.x, p.z - hips.z), ph = Math.sin(p.y * 9 + seed) * 0.6;
      f = 4e-3 + depth * (0.013 * (Math.sin(th * 8 + ph) * 0.65 + Math.sin(th * 15 + seed + ph * 2) * 0.35) + 0.012) + hash3(p.x * 30, p.y * 30, p.z * 30) * 15e-4;
    } else {
      const b = g.dom[i], ax = g.axis[b], s0 = p.clone().sub(J[b]).dot(ax), nm = D.H.bones[b];
      const limb = /Arm|Leg/.test(nm), joint = /ForeArm|Leg$/.test(nm) && s0 < 0.09 ? 1.8 : 1;
      const waist = /Spine$|Hips/.test(nm) ? 1.5 : 1;
      const wav = Math.sin(s0 * (limb ? 150 : 110) + hash3(p.x * 9, p.y * 9, p.z * 9) * 2.5 + seed);
      f = limb ? 12e-4 * joint * wav * (0.6 + 0.4 * hash3(p.x * 7, p.y * 7, p.z * 7)) + 1e-3 : 16e-4 * waist * hash3(p.x * 13 + seed, p.y * 9, p.z * 13) + 6e-4 * hash3(p.x * 35, p.y * 35, p.z * 35) + 22e-4;
    }
    for (let k = 0; k < 3; k++) P2[j * 3 + k] += Nn[j * 3 + k] * f;
  });
}
function reNormal(P2, Nn, index, key) {
  const acc = /* @__PURE__ */ new Map(), a = new THREE7.Vector3(), b = new THREE7.Vector3(), c = new THREE7.Vector3();
  for (let t = 0; t < index.length; t += 3) {
    const i0 = index[t], i1 = index[t + 1], i2 = index[t + 2];
    a.fromArray(P2, i0 * 3);
    b.fromArray(P2, i1 * 3);
    c.fromArray(P2, i2 * 3);
    const n = b.sub(a).cross(c.sub(a));
    for (const i of [i0, i1, i2]) {
      const k = key[i];
      const v = acc.get(k) || acc.set(k, [0, 0, 0]).get(k);
      v[0] += n.x;
      v[1] += n.y;
      v[2] += n.z;
    }
  }
  for (let i = 0; i < key.length; i++) {
    const v = acc.get(key[i]);
    if (!v) continue;
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l > 1e-12) {
      Nn[i * 3] = v[0] / l;
      Nn[i * 3 + 1] = v[1] / l;
      Nn[i * 3 + 2] = v[2] / l;
    }
  }
}
var pore = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  const id = x.createImageData(256, 256);
  const h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) h[i] = Math.random();
  for (let k = 0; k < 2; k++) {
    const t2 = h.slice();
    for (let y = 0; y < 256; y++) for (let xx = 0; xx < 256; xx++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += t2[(y + dy & 255) * 256 + (xx + dx & 255)];
      h[y * 256 + xx] = s / 9;
    }
  }
  for (let y = 0; y < 256; y++) for (let xx = 0; xx < 256; xx++) {
    const dx = (h[y * 256 + (xx + 1 & 255)] - h[y * 256 + (xx - 1 & 255)]) * 6, dy = (h[(y + 1 & 255) * 256 + xx] - h[(y - 1 & 255) * 256 + xx]) * 6, l = Math.hypot(dx, dy, 1), i = (y * 256 + xx) * 4;
    id.data[i] = (dx / l * 0.5 + 0.5) * 255;
    id.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    id.data[i + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  const t = new THREE7.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE7.RepeatWrapping;
  t.repeat.set(30, 30);
  return t;
})();
var skinMap = (() => {
  const S = 512, c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d");
  x.fillStyle = "rgb(236,236,236)";
  x.fillRect(0, 0, S, S);
  const dot = (px, py, r, col) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      gr.addColorStop(0, col);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = gr;
      x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  };
  for (let i = 0; i < 260; i++) dot(Math.random() * S, Math.random() * S, 20 + Math.random() * 60, Math.random() < 0.5 ? "rgba(200,120,110,0.10)" : "rgba(255,245,235,0.12)");
  for (let i = 0; i < 40; i++) {
    x.strokeStyle = "rgba(120,130,170,0.07)";
    x.lineWidth = 1 + Math.random() * 2;
    x.beginPath();
    let px = Math.random() * S, py = Math.random() * S, a = Math.random() * 6.28;
    x.moveTo(px, py);
    for (let k = 0; k < 12; k++) {
      a += (Math.random() - 0.5) * 0.8;
      px += Math.cos(a) * 12;
      py += Math.sin(a) * 12;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  for (let i = 0; i < 1600; i++) dot(Math.random() * S, Math.random() * S, 1 + Math.random() * 2.2, `rgba(${120 + Math.random() * 40},${70 + Math.random() * 30},50,${0.08 + Math.random() * 0.18})`);
  const id = x.getImageData(0, 0, S, S), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  x.putImageData(id, 0, 0);
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE7.RepeatWrapping;
  t.repeat.set(5, 5);
  return t;
})();
var deadMap = (() => {
  const S = 512, c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d");
  x.fillStyle = "rgb(214,220,216)";
  x.fillRect(0, 0, S, S);
  const dot = (px, py, r, col) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      gr.addColorStop(0, col);
      gr.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = gr;
      x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  };
  for (let i = 0; i < 160; i++) dot(Math.random() * S, Math.random() * S, 25 + Math.random() * 70, Math.random() < 0.5 ? "rgba(120,130,150,0.16)" : Math.random() < 0.5 ? "rgba(150,160,120,0.12)" : "rgba(150,110,130,0.12)");
  const vein = (px, py, a, w, n, al) => {
    x.lineCap = "round";
    for (let k = 0; k < n; k++) {
      const nx = px + Math.cos(a) * 7, ny = py + Math.sin(a) * 7;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        x.strokeStyle = `rgba(52,60,${92 + Math.random() * 20},${al})`;
        x.lineWidth = w;
        x.beginPath();
        x.moveTo(px + ox, py + oy);
        x.lineTo(nx + ox, ny + oy);
        x.stroke();
      }
      px = nx;
      py = ny;
      a += (Math.random() - 0.5) * 0.7;
      w *= 0.985;
      if (w > 0.6 && Math.random() < 0.08) vein(px, py, a + (Math.random() < 0.5 ? 0.8 : -0.8), w * 0.6, n - k, al * 0.85);
    }
  };
  for (let i = 0; i < 26; i++) vein(Math.random() * S, Math.random() * S, Math.random() * 6.28, 1.6 + Math.random() * 1.6, 18 + Math.random() * 20, 0.22 + Math.random() * 0.16);
  for (let i = 0; i < 1800; i++) dot(Math.random() * S, Math.random() * S, 1 + Math.random() * 2.4, `rgba(${70 + Math.random() * 40},${70 + Math.random() * 30},${60 + Math.random() * 30},${0.08 + Math.random() * 0.16})`);
  const id = x.getImageData(0, 0, S, S), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 12;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  x.putImageData(id, 0, 0);
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE7.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
})();
var SKIN = {
  warm: { tone: [1, 0.95, 0.9], sheen: 16751226 },
  cold: { tone: [0.66, 0.7, 0.78], sheen: 9412792 },
  other: { tone: [0.6, 0.64, 0.66], sheen: 9083552 }
};
function skinMat(kind, g) {
  const s = SKIN[kind];
  const m = new THREE7.MeshPhysicalMaterial({
    color: new THREE7.Color(...s.tone),
    map: kind === "other" ? deadMap : skinMap,
    vertexColors: true,
    roughness: 0.5,
    normalMap: pore,
    normalScale: new THREE7.Vector2(0.14, 0.14),
    sheen: 0.35,
    sheenRoughness: 0.55,
    sheenColor: s.sheen,
    clearcoat: 0.06,
    clearcoatRoughness: 0.5
  });
  if (kind === "other") {
    m.roughness = 0.34;
    m.clearcoat = 0.45;
    m.clearcoatRoughness = 0.25;
    m.sheen = 0.15;
    m.normalScale.set(0.2, 0.2);
  }
  skinShader(m, kind, g);
  return m;
}
var KNEE = `{ float L = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)); if (L > 0.55) outgoingLight *= (0.55 + 0.4 * (1.0 - exp(-(L - 0.55) / 0.4))) / L; }`;
function lidVS(sh, ud) {
  sh.uniforms.blink = ud.blink;
  sh.uniforms.jaw = ud.jaw;
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 lidD; attribute vec3 jawD; uniform float blink; uniform float jaw;").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += lidD * blink + jawD * jaw;");
}
function skinShader(m, kind, g) {
  const dead = kind === "other" && g;
  if (dead) {
    const ed = g.eyes[0].distanceTo(g.eyes[1]);
    m.userData.face = { eL: { value: g.eyes[0].clone() }, eR: { value: g.eyes[1].clone() }, mo: { value: g.mouth.clone() }, ed: { value: ed }, rage: { value: 0 }, flow: { value: 1 }, gdir: { value: new THREE7.Vector2(0, -1) }, rs: { value: 1 }, wL: { value: wristOf(g, "Left").clone() }, wR: { value: wristOf(g, "Right").clone() }, jm: { value: (() => {
      let m2 = 1e-6;
      for (let i = 0; i < g.jaw.length; i += 3) m2 = Math.max(m2, Math.hypot(g.jaw[i], g.jaw[i + 1], g.jaw[i + 2]));
      return m2;
    })() } };
  }
  m.userData.rim = { value: new THREE7.Color(kind === "warm" ? 16756848 : kind === "cold" ? 3162202 : 0) };
  m.userData.rimAmt = { value: kind === "warm" ? 0.55 : kind === "cold" ? 0.35 : 0 };
  m.userData.blink = { value: 0 };
  m.userData.jaw = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimCol = m.userData.rim;
    sh.uniforms.rimAmt = m.userData.rimAmt;
    lidVS(sh, m.userData);
    if (dead) {
      Object.assign(sh.uniforms, m.userData.face);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; attribute float hand; varying float vHand; varying float vJw;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vHand = hand; vJw = length(jawD);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; varying float vHand; varying float vJw; uniform float jm; uniform vec3 eL; uniform vec3 eR; uniform vec3 mo; uniform float ed; uniform float rage; uniform float flow; uniform vec2 gdir; uniform float rs; uniform float jaw; uniform vec3 wL; uniform vec3 wR;\nfloat hvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5); float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5); float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5); float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (rage > 0.0) roughnessFactor *= 0.8 + 0.4 * hvn(vRest.xy * 90.0 + vRest.zy * 40.0);\nroughnessFactor = mix(roughnessFactor, 0.32, hryWet);").replace("#include <color_fragment>", `#include <color_fragment>
          float hryWet = 0.0, hryBH = 0.0;
          // its mouth is a real opening, not a dark patch: the skin that joins its lips tears open as the jaw drops (found by how far
          // each bit of skin is stretched from its resting size), so you see into the wet mouth behind; the inner lips roll in, dark and wet
          float hryLip = 0.0;
          if (jaw > 0.4) { vec2 mq = (vRest.xy - mo.xy) / ed;
            if (length(mq * vec2(0.75, 1.0)) < 0.9 && vRest.z > mo.z - ed * 0.7) {
              float aD = length(cross(dFdx(vViewPosition), dFdy(vViewPosition))), aR = length(cross(dFdx(vRest), dFdy(vRest))) * rs * rs;
              float st = aD / max(aR, 1e-14), w = vJw / jm, mid = 1.0 - abs(w - 0.5) * 2.0;
              if (st > 2.0) { if (mid > 0.38) discard; hryLip = smoothstep(0.12, 0.38, mid); }
            } }
          { float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l) * vec3(0.92, 0.98, 1.02), 0.65);
            vec3 q = vRest; float s = 0.0;
            for (int i = 0; i < 2; i++) { vec3 e = i == 0 ? eL : eR; vec3 d = (q - e) / (ed * vec3(0.5, 0.38, 0.5)); d.y += 0.12; s = max(s, 1.0 - smoothstep(0.35, 1.0, length(d))); }
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.24, 0.3), s);
            vec3 dm = (q - mo - vec3(0.0, -ed * 0.04, ed * 0.12)) / (ed * vec3(0.45, 0.16, 0.4)); float lp = 1.0 - smoothstep(0.4, 1.0, length(dm));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.17, 0.22), lp * 0.8);
            { float cr = abs(sin((q.x - mo.x) / ed * 60.0 + hvn(q.xy / ed * 7.0) * 4.0)), crease = 1.0 - smoothstep(0.0, 0.3, cr);
              diffuseColor.rgb *= 1.0 - lp * crease * 0.45; // the fine vertical cracks of dry lips
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.02, 0.018), lp * smoothstep(0.55, 0.75, hvn(q.xy / ed * 13.0)) * 0.8 * rage); } // dried blood caked on them
            // the mouth is split back toward the ears: a raw dark seam from each corner
            for (int i = 0; i < 2; i++) { float sg = i == 0 ? 1.0 : -1.0; vec2 a = vec2(mo.x + sg * ed * 0.3, mo.y - ed * 0.02), b = vec2(mo.x + sg * ed * 1.05, mo.y + ed * 0.3); vec2 ab = b - a; float t = clamp(dot(q.xy - a, ab) / dot(ab, ab), 0.0, 1.0);
              float dd = length(q.xy - (a + ab * t)) / ed, w = 0.05 * (1.0 - t * 0.7); if (q.z > mo.z - ed * 0.9) { float k = 1.0 - smoothstep(w * 0.4, w, dd); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.12, 0.02, 0.025), vec3(0.03, 0.0, 0.0), rage), k);
                diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(w, w * 3.0, dd)) * 0.35; } }
            // when it has you (rage): it turns to raw, wet, real-looking injury. Mottled, bruised skin; purple veins
            // standing out under it; red-rimmed sockets weeping blood; thick blood running from its mouth, wet and glossy
            if (rage > 0.0 && q.z > mo.z - ed * 1.1) {
              vec3 base = diffuseColor.rgb;
              // livor: blotchy purple-grey bruising
              float mot = hvn(q.xy / ed * 1.7 + 3.0) * 0.6 + hvn(q.xy / ed * 4.1) * 0.4;
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.62, 0.78), smoothstep(0.45, 0.8, mot) * 0.7 * rage);
              // veins: fine branching ridges, darker near the eyes and mouth, under the skin rather than drawn on it
              float vein = 0.0;
              for (int i = 0; i < 3; i++) { vec3 c = i == 0 ? eL : i == 1 ? eR : mo; float r = length((q.xy - c.xy) / ed);
                float fall = 1.0 - smoothstep(0.2, i == 2 ? 1.5 : 1.7, r);
                vec2 p = q.xy / ed * 3.0 + float(i) * 5.3;
                float n1 = 1.0 - smoothstep(0.0, 0.11, abs(hvn(p) - 0.5)), n2 = 1.0 - smoothstep(0.0, 0.07, abs(hvn(p * 2.6 + 1.7) - 0.5));
                vein = max(vein, max(n1 * n1, n2 * n2 * 0.5) * fall * smoothstep(0.35, 0.7, hvn(p * 0.6 + 9.0))); } // soft, broken, seen through the skin: not a drawn web
              diffuseColor.rgb = mix(diffuseColor.rgb, base * vec3(0.55, 0.52, 0.66), vein * 0.5 * rage);
              { vec2 cp2 = q.xy / ed * 3.5 + 11.0; cp2 += 0.8 * vec2(hvn(cp2 * 1.3), hvn(cp2 * 1.3 + 7.0)); diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.14, abs(hvn(cp2) - 0.5))) * 0.08 * rage; }
              { float ey = (eL.y + eR.y) * 0.5; diffuseColor.rgb *= 1.0 - smoothstep(ey + ed * 0.45, ey + ed * 0.95, q.y) * 0.8 * rage; } // the forehead sinks into the shadow of its wet hair, not a hard edge
              // sockets: sunken, raw and red at the rims
              float rim = 0.0;
              for (int i = 0; i < 2; i++) { vec3 e = i == 0 ? eL : eR; float r = length((q.xy - e.xy) / (ed * vec2(0.36, 0.26))); rim = max(rim, smoothstep(0.85, 1.0, r) * (1.0 - smoothstep(1.0, 1.3, r))); }
              diffuseColor.rgb *= mix(1.0, 0.35, s * rage);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.01, 0.012), s * 0.55 * rage);
              // blood, behaving like blood: it runs downhill (the way its head is really tilted), meanders, swells and narrows,
              // splits into thinner rivulets, beads at the ends; it is a translucent film where thin (the skin shows through),
              // dries brown at the edges, and only goes dark where it pools; drops are flung round the mouth; a wiped smear on the chin
              vec2 gd = normalize(gdir), gp = vec2(-gd.y, gd.x);
              float bh = 0.0, film = 0.0;
              for (int n = 0; n < 9; n++) {
                float fn = float(n); vec3 src; float L0, w0;
                if (n < 4) { vec3 e = n < 2 ? eL : eR; float sg = n < 2 ? 1.0 : -1.0; src = e + vec3(((n == 0 || n == 2) ? -0.05 : 0.12) * sg * ed, -ed * 0.12, 0.0); L0 = (n == 0 || n == 2) ? 1.7 : 0.9; w0 = 0.065; }
                else { float x0 = (fn - 6.0) * 0.17 + sin(fn * 3.1) * 0.05; src = mo + vec3(x0 * ed, -ed * 0.14, 0.0); L0 = 0.5 + 0.8 * fract(sin(fn * 7.7) * 91.3); w0 = 0.07; }
                float ph = fn * 1.7, len = L0 * clamp(0.3 + flow * (0.8 + 0.5 * fract(sin(fn * 3.3) * 51.7)), 0.3, 1.0);
                vec2 r = (q.xy - src.xy) / ed; float al = dot(r, gd), ac = dot(r, gp);
                float t = clamp(al / max(len, 0.01), 0.0, 1.0);
                float mid = 0.045 * sin(al * 3.3 + ph) + 0.022 * sin(al * 8.7 + ph * 2.0) + 0.01 * sin(al * 19.0 + ph);
                float w = w0 * (1.0 - t * 0.45) * (0.75 + 0.35 * sin(al * 5.0 + ph * 3.0)) + 0.045 * exp(-pow((al - len + 0.03) / 0.06, 2.0));
                float on = smoothstep(-0.02, 0.06, al) * (1.0 - smoothstep(len, len + 0.03, al));
                float h = sqrt(max(0.0, 1.0 - pow((ac - mid) / w, 2.0))) * on;
                float b0 = len * (0.3 + 0.3 * fract(sin(fn * 5.1) * 17.0)), bl2 = len * 0.55;
                float bmid = mid + (al - b0) * (fract(sin(fn * 9.3) * 23.0) > 0.5 ? 0.22 : -0.22);
                float bon = smoothstep(b0, b0 + 0.05, al) * (1.0 - smoothstep(b0 + bl2, b0 + bl2 + 0.03, al));
                float bw = w0 * 0.45 + 0.03 * exp(-pow((al - b0 - bl2 + 0.02) / 0.05, 2.0));
                h = max(h, sqrt(max(0.0, 1.0 - pow((ac - bmid) / bw, 2.0))) * bon * 0.7);
                bh = max(bh, h);
              }
              vec2 fq = (q.xy - mo.xy) / ed;
              float smr = 1.0 - smoothstep(0.45, 1.25, length(fq * vec2(0.75, 1.0) + vec2(0.0, 0.35)) + (hvn(q.xy / ed * 2.5) - 0.5) * 0.5);
              film = max(film, smr * (0.45 + 0.55 * hvn(vec2(dot(fq, gp) * 14.0, dot(fq, gd) * 1.5))));
              float lip = 1.0 - smoothstep(0.35, 0.75, length((q - mo) / (ed * vec3(0.55, 0.22, 0.6)) + vec3(0.0, 0.1, 0.0)));
              bh = max(bh, lip * 0.6);
              for (int k = 0; k < 12; k++) { float fk = float(k); vec2 c0 = vec2(fract(sin(fk * 12.9) * 437.5) - 0.5, fract(sin(fk * 78.2) * 921.7) - 0.7) * vec2(2.2, 1.6);
                float rr = 0.015 + 0.035 * fract(sin(fk * 4.3) * 77.1), dd = length(fq - c0) / rr; bh = max(bh, sqrt(max(0.0, 1.0 - dd * dd)) * 0.6); }
              film = max(film, smoothstep(0.0, 0.15, bh));
              float drim = film * (1.0 - smoothstep(0.0, 0.3, bh)) * smoothstep(0.02, 0.1, bh);
              vec3 skinC = diffuseColor.rgb;
              vec3 bc = mix(skinC, skinC * vec3(0.45, 0.06, 0.05), film * 0.95);
              bc = mix(bc, vec3(0.06, 0.012, 0.008), drim * 0.6);
              bc = mix(bc, vec3(0.02, 0.0, 0.0), smoothstep(0.2, 0.85, bh));
              diffuseColor.rgb = mix(skinC, bc, rage);
              hryWet = max(hryWet, max(smoothstep(0.1, 0.45, bh), film * 0.3) * rage); hryBH = max(hryBH, bh * rage);
            }
            // the inner lip, rolling into the mouth: wet, dark, blood-red mucosa rather than skin
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.014, 0.018), vec3(0.022, 0.004, 0.006), hryLip), smoothstep(0.0, 0.4, hryLip)); hryWet = max(hryWet, smoothstep(0.1, 0.6, hryLip) * 0.5);
            if (rage > 0.0) diffuseColor.rgb *= mix(1.0, mix(0.1, 1.0, smoothstep(0.01, 0.09, min(distance(vRest, wL), distance(vRest, wR)))), rage); // its wrists sink into the shadow of its sleeves and hair, so the hands reach out of the dark
            // its throat and chest: the same dead skin as the face. Grey-green pallor pooling purple, the veins gone dark and marbled
            // under it, grime in the creases, and the blood from its chin carrying on down its throat
            if (rage > 0.0 && vHand < 0.5 && q.y < mo.y - ed * 0.85) {
              vec2 bp = vec2(q.x + q.z * 0.6, q.y) / ed; float dn = clamp((mo.y - ed * 0.85 - q.y) / (ed * 1.2), 0.0, 1.0);
              float l2 = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); diffuseColor.rgb = mix(diffuseColor.rgb, l2 * vec3(0.86, 0.9, 0.8), 0.6 * rage);
              float mot = hvn(bp * 1.4 + 5.0) * 0.6 + hvn(bp * 4.2 + 2.0) * 0.4;
              diffuseColor.rgb *= mix(vec3(0.85), vec3(0.62, 0.5, 0.66), smoothstep(0.4, 0.82, mot) * rage);
              vec2 vp = bp * 2.6 + 0.9 * vec2(hvn(bp * 1.1 + 4.0), hvn(bp * 1.1 + 9.0));
              float mv = (1.0 - smoothstep(0.0, 0.045, abs(hvn(vp) - 0.5))) * 0.8 + (1.0 - smoothstep(0.0, 0.03, abs(hvn(vp * 2.7 + 3.0) - 0.5))) * 0.4;
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.36, 0.48), min(1.0, mv) * 0.7 * rage);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.085, 0.065), smoothstep(0.45, 0.85, hvn(bp * 7.0 + 1.0) * 0.6 + hvn(bp * 16.0) * 0.4) * 0.4 * rage);
              float tb = 0.0;
              for (int n = 0; n < 4; n++) { float fn = float(n); float x0 = (fn - 1.5) * 0.28 + sin(fn * 4.1) * 0.06; float yy = (mo.y - ed * 0.85 - q.y) / ed;
                float ln = (0.6 + 0.9 * fract(sin(fn * 5.7) * 41.3)) * clamp(flow * 1.3, 0.25, 1.0);
                float mid = x0 + 0.05 * sin(yy * 3.1 + fn * 2.0) + 0.02 * sin(yy * 9.0 + fn);
                float w = 0.05 * (1.0 - 0.4 * clamp(yy / ln, 0.0, 1.0)) + 0.035 * exp(-pow((yy - ln + 0.03) / 0.06, 2.0));
                tb = max(tb, sqrt(max(0.0, 1.0 - pow((q.x / ed - mid) / w, 2.0))) * (1.0 - smoothstep(ln, ln + 0.03, yy))); }
              tb = max(tb, (1.0 - smoothstep(0.0, 0.35, (mo.y - ed * 0.85 - q.y) / ed)) * smoothstep(0.35, 0.65, hvn(bp * 5.0)) * 0.7);
              { vec3 sk = diffuseColor.rgb; vec3 c2 = mix(sk, sk * vec3(0.45, 0.06, 0.05), smoothstep(0.0, 0.15, tb) * 0.95);
                c2 = mix(c2, vec3(0.06, 0.012, 0.008), smoothstep(0.02, 0.1, tb) * (1.0 - smoothstep(0.1, 0.3, tb)) * 0.5); c2 = mix(c2, vec3(0.02, 0.0, 0.0), smoothstep(0.25, 0.9, tb));
                diffuseColor.rgb = mix(sk, c2, rage); }
              hryWet = max(hryWet, smoothstep(0.1, 0.45, tb) * rage); hryBH = max(hryBH, tb * rage * 0.8);
            }
            // its hands: grimed with dirt and old dried blood, fresher blood smeared on the fingers, the fingertips gone dark and rotten
            if (rage > 0.0 && vHand > 0.5) {
              vec2 hp = vRest.xy * 55.0 + vRest.zy * 40.0;
              diffuseColor.rgb *= mix(vec3(0.82, 0.8, 0.84), vec3(0.6, 0.5, 0.62), smoothstep(0.4, 0.8, hvn(hp * 0.35) * 0.6 + hvn(hp * 0.9) * 0.4) * rage); // dead, mottled skin, purpling at the blotches
              float dirt = smoothstep(0.35, 0.8, hvn(hp) * 0.6 + hvn(hp * 2.7) * 0.4);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.09, 0.065), dirt * 0.55 * rage);
              float tip = clamp(vHand - 1.0, 0.0, 1.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.035, 0.06), tip * 0.6 * rage);
              // blood on its hands: irregular smears and blotches (sampled from two planes so it never bands), thin where smeared
              vec3 p3 = vRest * 40.0; vec2 wp = vec2(hvn(p3.xy * 0.7 + 3.0), hvn(p3.zy * 0.7 + 8.0)) * 1.6;
              float hn = 0.5 * (hvn(p3.xy * 0.5 + wp) + hvn(p3.zy * 0.5 + wp.yx + 5.0)) * 0.7 + 0.3 * 0.5 * (hvn(p3.xy * 1.7) + hvn(p3.zy * 1.7));
              float hb = smoothstep(0.42, 0.68, hn + tip * 0.18);
              { vec3 sk = diffuseColor.rgb; vec3 c2 = mix(sk, sk * vec3(0.5, 0.07, 0.06), smoothstep(0.0, 0.5, hb) * 0.9);
                float edge = smoothstep(0.05, 0.25, hb) * (1.0 - smoothstep(0.35, 0.6, hb)); c2 = mix(c2, vec3(0.06, 0.012, 0.008), edge * 0.35);
                c2 = mix(c2, vec3(0.02, 0.0, 0.0), smoothstep(0.75, 1.0, hb) * smoothstep(0.5, 0.8, hn + tip * 0.3)); diffuseColor.rgb = mix(sk, c2, rage); }
              hryWet = max(hryWet, smoothstep(0.45, 0.9, hb) * rage * 0.5); hryBH = max(hryBH, smoothstep(0.2, 1.0, hb) * 0.5 * rage);
            } }`);
    }
    if (dead) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      if (rage > 0.0) { vec3 q = vRest; vec2 fq = (q.xy - mo.xy) / ed;
        float fm = q.z > mo.z - ed * 1.1 ? 1.0 - smoothstep(1.5, 2.3, length(fq - vec2(0.0, 0.8))) : 0.0;
        if (fm > 0.0) {
          float hh = hvn(q.xy / ed * 12.0) * 0.45; // fine enough to read as skin, coarse enough not to break into pixel blocks
          vec2 cp2 = q.xy / ed * 3.5 + 11.0; cp2 += 0.8 * vec2(hvn(cp2 * 1.3), hvn(cp2 * 1.3 + 7.0));
          hh -= (1.0 - smoothstep(0.0, 0.11, abs(hvn(cp2) - 0.5))) * 0.35;
          hh *= fm * rage * ed * 0.02;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2));
        } }
      if (rage > 0.0 && vHand > 0.5) { vec2 hp = vRest.xy * 55.0 + vRest.zy * 40.0;
        float hh = hvn(hp * 2.2) * 0.45 - (1.0 - smoothstep(0.0, 0.1, abs(hvn(hp * 0.9 + 3.0) - 0.5))) * 0.5;
        hh *= rage * ed * 0.018;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }
      if (hryLip > 0.0) { float hh = -pow(hryLip, 1.6) * ed * 0.07;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }
      if (hryBH > 0.0) { float hh = hryBH * hryBH * ed * 0.014; // blood is a thin film: barely raised, so it never looks like worms // eased in at the edges, so the raised blood doesn't step
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(hh), dhy = dFdy(hh);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float oil; varying float vOil;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOil = oil;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vOil;").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 - vOil * 0.42;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 rimCol; uniform float rimAmt;").replace("#include <opaque_fragment>", `
        float nv = saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += totalDiffuse * SSS * (1.0 - nv * 0.6) + diffuseColor.rgb * vec3(0.012, 0.004, 0.002);
        outgoingLight += rimCol * pow(1.0 - nv, 2.5) * rimAmt * smoothstep(0.18, 0.5, vColor.r); // no glow inside creases and the mouth
        HRY_KNEE
        #include <opaque_fragment>`.replace("HRY_KNEE", KNEE).replace("SSS", dead ? "vec3(0.05, 0.06, 0.08)" : "vec3(0.35, 0.06, 0.02)"));
  };
  if (dead) m.customProgramCacheKey = () => "hry-dead";
  else m.customProgramCacheKey = () => "hry-skin";
}
var ENV = null;
function eyeEnv() {
  if (ENV) return ENV;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const x = c.getContext("2d");
  const gr = x.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "#2a2622");
  gr.addColorStop(0.5, "#15120f");
  gr.addColorStop(1, "#070605");
  x.fillStyle = gr;
  x.fillRect(0, 0, 256, 128);
  x.fillStyle = "#9aa6b8";
  x.fillRect(118, 34, 22, 30);
  x.fillStyle = "#20242a";
  x.fillRect(128, 34, 2, 30);
  x.fillRect(118, 48, 22, 2);
  const l = x.createRadialGradient(60, 30, 0, 60, 30, 14);
  l.addColorStop(0, "#fff4dc");
  l.addColorStop(1, "rgba(255,220,170,0)");
  x.fillStyle = l;
  x.fillRect(40, 10, 40, 40);
  ENV = new THREE7.CanvasTexture(c);
  ENV.mapping = THREE7.EquirectangularReflectionMapping;
  ENV.colorSpace = THREE7.SRGBColorSpace;
  return ENV;
}
function deadEyeTex() {
  const W = 512, H = 256, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d"), cx = 256, cy = 128;
  const sg = x.createRadialGradient(cx, cy, 20, cx, cy, 220);
  sg.addColorStop(0, "#6f6656");
  sg.addColorStop(0.4, "#655848");
  sg.addColorStop(0.75, "#6a4a42");
  sg.addColorStop(1, "#3a1c1a");
  x.fillStyle = sg;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++) {
    const a0 = Math.random() * 6.283;
    let px = cx + Math.cos(a0) * (150 + Math.random() * 90), py = cy + Math.sin(a0) * (70 + Math.random() * 50), a = a0 + Math.PI;
    x.strokeStyle = `rgba(${120 + Math.random() * 60},${10 + Math.random() * 20},${15 + Math.random() * 15},${0.25 + Math.random() * 0.45})`;
    x.lineWidth = 0.5 + Math.random() * 1.6;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 9; k++) {
      a += (Math.random() - 0.5) * 1.1;
      px += Math.cos(a) * 9;
      py += Math.sin(a) * 5;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  const ig = x.createRadialGradient(cx, cy, 3, cx, cy, 80);
  ig.addColorStop(0, "#000");
  ig.addColorStop(0.2, "#000");
  ig.addColorStop(0.27, "#2e3436");
  ig.addColorStop(0.6, "#454b4b");
  ig.addColorStop(0.9, "#2a2e2e");
  ig.addColorStop(1, "rgba(150,140,130,0)");
  x.fillStyle = ig;
  x.beginPath();
  x.arc(cx, cy, 80, 0, 6.283);
  x.fill();
  const haze = x.createRadialGradient(cx - 8, cy - 6, 0, cx, cy, 82);
  haze.addColorStop(0, "rgba(190,196,192,0.22)");
  haze.addColorStop(1, "rgba(235,238,232,0)");
  x.fillStyle = haze;
  x.beginPath();
  x.arc(cx, cy, 82, 0, 6.283);
  x.fill();
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function eyeTex(kind, irisRGB) {
  const W = 512, H = 256, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  const cx = 256, cy = 128;
  if (kind === "other") {
    x.fillStyle = "#070606";
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) {
      let px = cx + (Math.random() - 0.5) * 300, py = cy + (Math.random() - 0.5) * 160, a = Math.random() * 6.28;
      x.strokeStyle = `rgba(90,10,12,${0.3 + Math.random() * 0.4})`;
      x.lineWidth = 0.6 + Math.random();
      x.beginPath();
      x.moveTo(px, py);
      for (let k = 0; k < 6; k++) {
        a += Math.random() - 0.5;
        px += Math.cos(a) * 8;
        py += Math.sin(a) * 5;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    const ig2 = x.createRadialGradient(cx, cy, 5, cx, cy, 17);
    ig2.addColorStop(0, "#000");
    ig2.addColorStop(0.35, "#000");
    ig2.addColorStop(0.5, "#c8cfb8");
    ig2.addColorStop(0.8, "#8d9582");
    ig2.addColorStop(1, "rgba(20,20,18,0)");
    x.fillStyle = ig2;
    x.beginPath();
    x.arc(cx, cy, 17, 0, 6.283);
    x.fill();
    const t2 = new THREE7.CanvasTexture(c);
    t2.colorSpace = THREE7.SRGBColorSpace;
    t2.anisotropy = 4;
    return t2;
  }
  const sg = x.createRadialGradient(cx, cy, 30, cx, cy, 200);
  sg.addColorStop(0, "#f2ece4");
  sg.addColorStop(0.45, "#e9dfd6");
  sg.addColorStop(0.75, "#dcc4bc");
  sg.addColorStop(1, "#a8807a");
  x.fillStyle = sg;
  x.fillRect(0, 0, W, H);
  for (const sx of [-1, 1]) {
    const g2 = x.createRadialGradient(cx + sx * 96, cy + 4, 2, cx + sx * 96, cy + 4, 34);
    g2.addColorStop(0, "rgba(205,120,115,0.85)");
    g2.addColorStop(1, "rgba(205,120,115,0)");
    x.fillStyle = g2;
    x.fillRect(cx + sx * 96 - 40, cy - 40, 80, 80);
  }
  for (let i = 0; i < 34; i++) {
    const sx = Math.random() < 0.5 ? -1 : 1;
    let px = cx + sx * (110 + Math.random() * 30), py = cy + (Math.random() - 0.5) * 70, a = sx < 0 ? 0 : Math.PI;
    x.strokeStyle = `rgba(${150 + Math.random() * 40},${40 + Math.random() * 20},40,${0.12 + Math.random() * 0.2})`;
    x.lineWidth = 0.4 + Math.random() * 0.8;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      a += (Math.random() - 0.5) * 0.9;
      px += Math.cos(a) * 9;
      py += Math.sin(a) * 5;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  const ir = 41, [r, g, b] = irisRGB;
  const ig = x.createRadialGradient(cx, cy, 8, cx, cy, ir);
  ig.addColorStop(0, `rgb(${r * 1.25 + 30},${g * 1.15 + 18},${b * 0.8})`);
  ig.addColorStop(0.35, `rgb(${r * 1.1},${g * 1.1},${b * 1.05})`);
  ig.addColorStop(0.8, `rgb(${r * 0.85},${g * 0.85},${b * 0.9})`);
  ig.addColorStop(0.93, `rgb(${r * 0.45},${g * 0.45},${b * 0.5})`);
  ig.addColorStop(1, "rgba(30,24,22,0.9)");
  x.fillStyle = ig;
  x.beginPath();
  x.arc(cx, cy, ir, 0, 6.283);
  x.fill();
  for (let i = 0; i < 420; i++) {
    const a = Math.random() * 6.283, r0 = 11 + Math.random() * 8, r1 = 20 + Math.random() * 19, lt = Math.random() < 0.5;
    x.strokeStyle = lt ? `rgba(255,${235 + Math.random() * 20},${190 + Math.random() * 40},${0.06 + Math.random() * 0.12})` : `rgba(10,6,4,${0.06 + Math.random() * 0.14})`;
    x.lineWidth = 0.5 + Math.random() * 0.9;
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    const am = a + (Math.random() - 0.5) * 0.12;
    x.quadraticCurveTo(cx + Math.cos(am) * (r0 + r1) / 2, cy + Math.sin(am) * (r0 + r1) / 2, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    x.stroke();
  }
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * 6.283, rr2 = 22 + Math.random() * 12;
    x.fillStyle = "rgba(15,10,6,0.25)";
    x.beginPath();
    x.ellipse(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2, 2.5, 1.2, a, 0, 6.283);
    x.fill();
  }
  const pr = kind === "cold" ? 21 : 11.5, pg = x.createRadialGradient(cx, cy, pr - 1.5, cx, cy, pr + 1.5);
  pg.addColorStop(0, "#040303");
  pg.addColorStop(1, "rgba(4,3,3,0)");
  x.fillStyle = pg;
  x.beginPath();
  x.arc(cx, cy, pr + 1.5, 0, 6.283);
  x.fill();
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
var CLOTH = {};
var SHINE = null;
function shineTex() {
  if (SHINE) return SHINE;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#000";
  x.fillRect(0, 0, 256, 128);
  const g = x.createRadialGradient(128, 64, 0, 128, 64, 18);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.45, "#cfe8a0");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(100, 40, 56, 48);
  SHINE = new THREE7.CanvasTexture(c);
  SHINE.colorSpace = THREE7.SRGBColorSpace;
  return SHINE;
}
function cloth(name, rgb, seed, scan) {
  if (CLOTH[name]) return CLOTH[name];
  const m = fabric(seed, rgb);
  m.side = THREE7.DoubleSide;
  m.vertexColors = true;
  if (PATTERN[name]) {
    m.map = patternTex(name);
    m.color.set(16777215);
    m.userData.tile = PATTERN[name].tile;
  }
  photo(m, scan, { uv: 0.6, color: false, normal: 1.4 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", KNEE + "\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "hry-cloth";
  return CLOTH[name] = m;
}
function wristOf(g, side) {
  const key = "_wrist" + side;
  if (g[key]) return g[key];
  const hb = DATA.bi[side + "Hand"], fb = DATA.bi[side + "ForeArm"], hc = new THREE7.Vector3(), fc = new THREE7.Vector3();
  let hn = 0, fn = 0;
  const v = new THREE7.Vector3();
  for (let i = 0; i < g.pos.length / 3; i++) {
    if (g.dom[i] === hb) {
      hc.add(v.fromArray(g.pos, i * 3));
      hn++;
    } else if (g.dom[i] === fb) {
      fc.add(v.fromArray(g.pos, i * 3));
      fn++;
    }
  }
  if (!hn || !fn) return g[key] = g.J[hb].clone();
  hc.multiplyScalar(1 / hn);
  fc.multiplyScalar(1 / fn);
  const ax = hc.clone().sub(fc).normalize(), pr = [];
  for (let i = 0; i < g.pos.length / 3; i++) if (g.dom[i] === fb) pr.push([v.fromArray(g.pos, i * 3).sub(fc).dot(ax), i]);
  pr.sort((a, b) => b[0] - a[0]);
  const w = new THREE7.Vector3(), k = Math.max(1, pr.length * 0.1 | 0);
  for (let j = 0; j < k; j++) w.add(v.fromArray(g.pos, pr[j][1] * 3));
  return g[key] = w.multiplyScalar(1 / k);
}
var SHROUD = null;
function shroud() {
  if (SHROUD) return SHROUD;
  const m = fabric(433, [150, 144, 124]);
  m.side = THREE7.DoubleSide;
  m.vertexColors = true;
  photo(m, "rough_linen", { uv: 0.6, color: false, normal: 1.6 });
  m.roughness = 0.55;
  m.userData.hem = { value: 0 };
  m.userData.top = { value: 1.2 };
  m.userData.gore = { value: 0 };
  m.userData.wL = { value: new THREE7.Vector3(9, 9, 9) };
  m.userData.wR = { value: new THREE7.Vector3(9, 9, 9) };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.hem = m.userData.hem;
    sh.uniforms.top = m.userData.top;
    sh.uniforms.gore = m.userData.gore;
    sh.uniforms.wL = m.userData.wL;
    sh.uniforms.wR = m.userData.wR;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRest; attribute float hand; varying float vHand;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vHand = hand;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vRest; uniform float hem; uniform float top; uniform float gore; uniform vec3 wL; uniform vec3 wR;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
      float fb(vec2 p) { return vn(p) * 0.55 + vn(p * 2.3) * 0.3 + vn(p * 5.1) * 0.15; }`).replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
        float ang = atan(vRest.x, vRest.z);
        float tear = hem + (pow(fb(vec2(ang * 3.0, 1.7)), 2.0) * 0.16 + vn(vec2(ang * 22.0, 4.0)) * 0.025) * top / 1.2;
        if (vRest.y < tear) discard;`).replace("#include <color_fragment>", `#include <color_fragment>
        float hy = (vRest.y - hem) / max(0.01, top - hem);
        float wetUp = 1.0 - smoothstep(0.0, 0.42 + (fb(vec2(ang * 2.0, 9.0)) - 0.5) * 0.25, hy);    // the tide line of the water it came out of
        float mud = smoothstep(0.4, 0.72, fb(vRest.xy * 9.0 + vRest.zy * 7.0)) * (0.6 + wetUp);
        float blot = smoothstep(0.62, 0.8, fb(vRest.xz * 14.0 + vRest.y * 5.0));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.34), wetUp);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.12, 0.08), clamp(mud * 0.7, 0.0, 0.8));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.06, 0.05), blot * 0.55);
        float wetK = clamp(wetUp + mud * 0.3, 0.0, 1.0);
        if (gore > 0.0 && vRest.z > -0.02) {
          float ny = top * 0.8, r0 = top * (0.06 + 0.05 * fb(vec2(ang * 3.0, 2.0)));
          float st = 1.0 - smoothstep(r0 * 0.7, r0 * 1.3, length(vec2(vRest.x * 1.2, (vRest.y - ny) * 0.9)));
          float lane = fb(vec2(vRest.x * 26.0, 3.0)), run = smoothstep(0.55, 0.7, lane) * smoothstep(top * (0.45 + 0.2 * fb(vec2(vRest.x * 9.0, 7.0))), ny, vRest.y) * step(vRest.y, ny);
          float bloodK = clamp(max(st, run) * (0.75 + 0.25 * fb(vRest.xy * 30.0)), 0.0, 1.0) * gore;
          diffuseColor.rgb *= 1.0 - gore * 0.4;
          // filthy: grime ground into it, mildew, and the neckline soaked through, dark with blood and the water off its hair
          float soil = fb(vRest.xy * 11.0 + vRest.zy * 8.0), col = smoothstep(top * 0.84, top * 0.95, vRest.y + (fb(vec2(vRest.x * 18.0, 5.0)) - 0.5) * top * 0.08);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.1, 0.07), clamp(smoothstep(0.42, 0.75, soil) * 0.6 + col * 0.5, 0.0, 0.85) * gore);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.66, 0.52), smoothstep(0.6, 0.8, fb(vRest.xy * 6.0 + 4.0)) * 0.6 * gore);
          float cb = col * smoothstep(0.3, 0.6, fb(vec2(vRest.x * 12.0, vRest.y * 4.0)));
          float drip = smoothstep(0.6, 0.72, fb(vec2(vRest.x * 40.0, 1.0))) * smoothstep(top * (0.62 + 0.15 * fb(vec2(vRest.x * 13.0, 3.0))), top * 0.86, vRest.y);
          bloodK = max(bloodK, clamp(max(cb, drip) * (0.7 + 0.3 * fb(vRest.xy * 34.0)), 0.0, 1.0) * gore);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.06, 0.003, 0.002), vec3(0.018, 0.0, 0.0), fb(vRest.xy * 20.0)), bloodK);
          wetK = max(wetK, bloodK);
        }`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, wetK);").replace("#include <opaque_fragment>", "outgoingLight *= mix(1.0, mix(0.08, 1.0, smoothstep(0.02, 0.2, min(distance(vRest, wL), distance(vRest, wR)))), gore); outgoingLight *= mix(1.0, 0.1, gore * smoothstep(top * 0.55, top * 0.75, vRest.y) * (1.0 - smoothstep(top * 0.09, top * 0.14, abs(vRest.x)))); outgoingLight = outgoingLight / (1.0 + dot(outgoingLight, vec3(0.333)) * 2.0 * gore);\n" + KNEE + "\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "hry-shroud";
  return SHROUD = m;
}
var PATTERN = {
  shirt: { tile: 0.09, draw: (x, S) => {
    x.fillStyle = "#86705a";
    x.fillRect(0, 0, S, S);
    const band = (pos, w, col, a) => {
      x.globalAlpha = a;
      x.fillStyle = col;
      x.fillRect(pos, 0, w, S);
      x.fillRect(0, pos, S, w);
      x.globalAlpha = 1;
    };
    band(0, S * 0.32, "#2a2520", 0.42);
    band(S * 0.5, S * 0.16, "#3f5238", 0.5);
    band(S * 0.74, S * 0.03, "#c9b48a", 0.6);
    band(S * 0.4, S * 0.02, "#8a2a22", 0.5);
  } },
  dress: { tile: 0.07, draw: (x, S) => {
    x.fillStyle = "#5d6c8a";
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 14; i++) {
      const cx = Math.random() * S, cy = Math.random() * S, r = S * (0.02 + Math.random() * 0.012);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        x.fillStyle = "#e4d8bc";
        for (let k = 0; k < 5; k++) {
          const a = k / 5 * 6.283;
          x.beginPath();
          x.arc(cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r, r * 0.75, 0, 6.283);
          x.fill();
        }
        x.fillStyle = "#c99a3a";
        x.beginPath();
        x.arc(cx + ox, cy + oy, r * 0.55, 0, 6.283);
        x.fill();
        x.fillStyle = "#4d6a48";
        x.beginPath();
        x.ellipse(cx + ox + r * 2.2, cy + oy + r * 1.2, r * 1.1, r * 0.45, 0.6, 0, 6.283);
        x.fill();
      }
    }
  } },
  pjBlue: { tile: 0.035, draw: (x, S) => {
    x.fillStyle = "#e8ecef";
    x.fillRect(0, 0, S, S);
    x.globalAlpha = 0.55;
    x.fillStyle = "#6f8fb0";
    x.fillRect(0, 0, S / 2, S);
    x.fillRect(0, 0, S, S / 2);
    x.globalAlpha = 1;
  } },
  pjRed: { tile: 0.035, draw: (x, S) => {
    x.fillStyle = "#ece6e0";
    x.fillRect(0, 0, S, S);
    x.globalAlpha = 0.55;
    x.fillStyle = "#a8453c";
    x.fillRect(0, 0, S / 2, S);
    x.fillRect(0, 0, S, S / 2);
    x.globalAlpha = 1;
  } },
  babygrow: { tile: 0.04, draw: (x, S) => {
    x.fillStyle = "#ece6d6";
    x.fillRect(0, 0, S, S);
    x.fillStyle = "#e2c770";
    for (const [u, v] of [[0.25, 0.25], [0.75, 0.75]]) {
      x.beginPath();
      x.arc(u * S, v * S, S * 0.07, 0, 6.283);
      x.fill();
    }
  } }
};
function patternTex(name) {
  const P2 = PATTERN[name], S = 256, c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d");
  P2.draw(x, S);
  const id = x.getImageData(0, 0, S, S), d = id.data;
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    const i = (y * S + xx) * 4, k = ((xx ^ y) & 1 ? 0.95 : 1.03) * (0.94 + Math.random() * 0.08);
    d[i] *= k;
    d[i + 1] *= k;
    d[i + 2] *= k;
  }
  x.putImageData(id, 0, 0);
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE7.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function uvMetres(g) {
  if (g.uvM) return g.uvM;
  const idx = DATA.parts.tights;
  let m3 = 0, mu = 0;
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3];
    m3 += Math.hypot(g.pos[a * 3] - g.pos[b * 3], g.pos[a * 3 + 1] - g.pos[b * 3 + 1], g.pos[a * 3 + 2] - g.pos[b * 3 + 2]);
    mu += Math.hypot(g.uv[a * 2] - g.uv[b * 2], g.uv[a * 2 + 1] - g.uv[b * 2 + 1]);
  }
  return g.uvM = m3 / Math.max(1e-9, mu);
}
function preparePeople() {
  cloth("nightgown", [196, 188, 170], 401, "rough_linen");
  cloth("dress", [118, 128, 150], 402, "rough_linen");
  cloth("shirt", [150, 140, 120], 403, "waffle_pique_cotton");
  cloth("trousers", [70, 66, 62], 404, "rough_linen");
  cloth("pjBlue", [140, 162, 186], 405, "waffle_pique_cotton");
  cloth("pjRed", [176, 120, 112], 406, "waffle_pique_cotton");
  cloth("babygrow", [226, 220, 206], 407, "waffle_pique_cotton");
}
var LASH = null;
function lashTex() {
  if (LASH) return LASH;
  const W = 256, H = 64, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  x.fillStyle = "#000";
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 110; i++) {
    const px = Math.random() * W, l = H * (0.55 + Math.random() * 0.45), bend = (Math.random() - 0.5) * 10;
    const gr = x.createLinearGradient(0, H, 0, H - l);
    gr.addColorStop(0, "#fff");
    gr.addColorStop(0.7, "#ddd");
    gr.addColorStop(1, "#000");
    x.strokeStyle = gr;
    x.lineWidth = 1 + Math.random() * 1.2;
    x.beginPath();
    x.moveTo(px, H);
    x.quadraticCurveTo(px + bend, H - l * 0.5, px + bend * 2, H - l);
    x.stroke();
  }
  x.fillStyle = "rgba(255,255,255,0.9)";
  x.fillRect(0, H - 4, W, 4);
  LASH = new THREE7.CanvasTexture(c);
  return LASH;
}
var hairCard = (() => {
  const W = 128, H = 512, c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d");
  x.clearRect(0, 0, W, H);
  for (let i = 0; i < 150; i++) {
    const px = Math.random() * W, end = H * (0.55 + Math.random() * 0.45), l = 140 + Math.random() * 115, a = 0.55 + Math.random() * 0.45;
    const gr = x.createLinearGradient(0, 0, 0, end);
    gr.addColorStop(0, `rgba(${l},${l},${l},${a})`);
    gr.addColorStop(0.8, `rgba(${l},${l},${l},${a})`);
    gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
    x.strokeStyle = gr;
    x.lineWidth = 0.8 + Math.random() * 1.6;
    x.beginPath();
    x.moveTo(px, 0);
    x.bezierCurveTo(px + (Math.random() - 0.5) * 10, end * 0.4, px + (Math.random() - 0.5) * 14, end * 0.7, px + (Math.random() - 0.5) * 16, end);
    x.stroke();
  }
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
})();
var hairCap = (() => {
  const S = 256, c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d");
  x.fillStyle = "rgb(120,120,120)";
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const l = 70 + Math.random() * 150, px = Math.random() * S;
    x.strokeStyle = `rgba(${l},${l},${l},0.5)`;
    x.lineWidth = 0.6 + Math.random();
    x.beginPath();
    x.moveTo(px, -10);
    x.quadraticCurveTo(px + (Math.random() - 0.5) * 20, S / 2, px + (Math.random() - 0.5) * 20, S + 10);
    x.stroke();
  }
  const t = new THREE7.CanvasTexture(c);
  t.colorSpace = THREE7.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE7.RepeatWrapping;
  t.repeat.set(5, 1);
  return t;
})();
var HAIR = {};
function hairMat(rgb, card, wet = false) {
  const k = rgb.join() + card + wet;
  if (HAIR[k]) return HAIR[k];
  const col = new THREE7.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255).convertSRGBToLinear().multiplyScalar(1.6);
  const m = new THREE7.MeshPhysicalMaterial({
    color: col,
    map: card ? hairCard : hairCap,
    alphaTest: card ? 0.45 : 0,
    vertexColors: true,
    roughness: card ? 0.4 : 0.62,
    sheen: 0.8,
    sheenColor: col.clone().multiplyScalar(1.6),
    sheenRoughness: 0.35,
    specularIntensity: 0.4,
    side: THREE7.DoubleSide
  });
  if (wet) {
    m.roughness = card ? 0.5 : 0.75;
    m.specularIntensity = card ? 0.3 : 0.25;
    m.sheen = 0.1;
    m.sheenRoughness = 0.3;
    m.color.multiplyScalar(0.7);
  }
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", KNEE + "\n#include <opaque_fragment>");
  };
  return HAIR[k] = m;
}
function hairStrands(g, style, headJ) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]);
  const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const ctr = new THREE7.Vector3(em.x, em.y + ed * 0.35, em.z - ed * 1.05);
  const GA = 48, GE = 24, grid = new Float32Array(GA * GE), cell = (d) => {
    const a = Math.atan2(d.x, d.z), e = Math.asin(Math.max(-1, Math.min(1, d.y)));
    return Math.min(GE - 1, (e / Math.PI + 0.5) * GE | 0) * GA + Math.min(GA - 1, (a / Math.PI * 0.5 + 0.5) * GA | 0);
  };
  const scalp = [], v = new THREE7.Vector3(), hb = DATA.bi.Head;
  for (const i of new Set(DATA.parts.body)) {
    if (g.dom[i] !== hb && g.dom[i] !== DATA.bi.Neck) continue;
    v.fromArray(g.pos, i * 3).sub(ctr);
    const r = v.length();
    const c = cell(v.normalize());
    if (r > grid[c]) grid[c] = r;
    if (hairline(g, style, i) > 0) scalp.push(i);
  }
  let R = 0;
  for (const r of grid) R = Math.max(R, r);
  R *= 0.85;
  for (let k = 0; k < 2; k++) for (let e = 0; e < GE; e++) for (let a = 0; a < GA; a++) {
    const c = e * GA + a;
    if (!grid[c]) {
      const n = [grid[e * GA + (a + 1) % GA], grid[e * GA + (a + GA - 1) % GA], e > 0 ? grid[c - GA] : 0, e < GE - 1 ? grid[c + GA] : 0].filter((x) => x);
      grid[c] = n.length ? Math.max(...n) : 0;
    }
  }
  const surfR = (d) => grid[cell(d)] || R;
  let backZ = 1e9;
  const nk = g.J[DATA.bi.Neck], shY = g.J[DATA.bi.LeftArm].y + R * 0.25;
  for (const i of DATA.parts.body) {
    const y = g.pos[i * 3 + 1];
    if (y < shY - R * 0.6 && y > shY - R * 3.5 && Math.abs(g.pos[i * 3] - nk.x) < R * 1.3) backZ = Math.min(backZ, g.pos[i * 3 + 2]);
  }
  const P2 = [], U = [], C = [], I = [];
  const N = style === "long" ? 560 : style === "wet" ? 340 : style === "bob" ? 420 : style === "baby" ? 160 : 0;
  const shortS = style === "short" || style === "baby";
  for (let n = 0; n < N && scalp.length; n++) {
    const ri = scalp[Math.random() * scalp.length | 0];
    const root = new THREE7.Vector3().fromArray(g.pos, ri * 3);
    const rd = root.clone().sub(ctr).normalize();
    const a = Math.atan2(rd.x, rd.z), side0 = Math.sign(root.x - em.x) || (Math.random() < 0.5 ? -1 : 1);
    const frontR = rd.z > 0.15;
    const framing = !shortS && frontR;
    const L = style === "long" ? R * (framing ? 2.2 + Math.random() * 1.2 : 2.6 + Math.random() * 1.4) : style === "wet" ? R * (frontR ? 2.4 + Math.random() : 3 + Math.random() * 1.4) : style === "bob" ? R * (1.25 + Math.random() * 0.35) : style === "short" ? R * (0.45 + Math.random() * 0.25) : R * 0.25;
    const seg = shortS ? 4 : 11, w = R * (style === "baby" ? 0.1 : style === "short" ? 0.2 : 0.28) * (0.7 + Math.random() * 0.6);
    const fall = shortS ? new THREE7.Vector3(Math.sin(a) * 0.4, -0.45, -0.8).normalize() : framing ? new THREE7.Vector3(side0 * 0.22, -1, 0.04).normalize() : new THREE7.Vector3(Math.sin(a) * 0.15, -1, -0.3).normalize();
    let d = framing ? new THREE7.Vector3(side0, 0.05, 0.12).normalize() : shortS ? fall.clone() : rd.clone();
    const gap = shortS ? 25e-4 : 4e-3 + Math.random() * 6e-3;
    const pts = [];
    let p = root.clone();
    for (let k = 0; k <= seg; k++) {
      const q = p.clone().sub(ctr), dist = q.length();
      q.multiplyScalar(1 / dist);
      if (p.y > em.y - ed * 2.2) {
        const sr = surfR(q), lo = sr + gap * (k ? 1 : 0.4) + k * 4e-4;
        if (dist < lo) p.copy(ctr).addScaledVector(q, lo);
        else if (shortS && dist > lo + 4e-3) p.copy(ctr).addScaledVector(q, lo + 4e-3);
      }
      if (p.y < em.y + ed * 0.75 && p.z > em.z - ed * 1) {
        const dx = p.x - em.x, lim = ed * 1.2;
        if (Math.abs(dx) < lim) p.x = em.x + Math.sign(dx || side0) * lim;
      }
      if (p.y < shY && !frontR) {
        const lim = backZ - R * 0.06;
        if (p.z > lim) p.z += (lim - p.z) * (p.y < shY - R * 0.4 ? 1 : 0.6);
      }
      if (!shortS && p.y < ctr.y && p.y > shY - R * 0.3) {
        const dx = p.x - ctr.x, lim = R * 1.12;
        if (Math.abs(dx) > lim) p.x = ctr.x + Math.sign(dx) * lim;
      }
      pts.push(p.clone());
      const fk = framing && Math.abs(p.x - em.x) < ed * 1.2 && p.y > em.y ? new THREE7.Vector3(side0, -0.25, -0.05).normalize() : fall;
      d.lerp(fk, shortS ? 0.45 : framing ? 0.5 : 0.38).normalize();
      const q2 = p.clone().sub(ctr), l2 = q2.length();
      q2.multiplyScalar(1 / l2);
      if (l2 < surfR(q2) + 0.02 && p.y > em.y - ed * 1.5) d.addScaledVector(q2, -d.dot(q2) * (style === "wet" && frontR ? 0.6 : 1)).normalize();
      p = p.clone().addScaledVector(d, L / seg);
      p.x += (Math.random() - 0.5) * R * 0.02;
    }
    const base = P2.length / 3, shade = 0.75 + Math.random() * 0.4;
    pts.forEach((q, k) => {
      const dir = (k < seg ? pts[k + 1].clone().sub(q) : q.clone().sub(pts[k - 1])).normalize(), out = q.clone().sub(ctr).normalize();
      const sd = new THREE7.Vector3().crossVectors(dir, out);
      if (sd.lengthSq() < 1e-6) sd.set(Math.cos(a), 0, -Math.sin(a));
      sd.normalize().multiplyScalar(w * (1 - k / seg * 0.45));
      P2.push(q.x - sd.x - headJ.x, q.y - sd.y - headJ.y, q.z - sd.z - headJ.z, q.x + sd.x - headJ.x, q.y + sd.y - headJ.y, q.z + sd.z - headJ.z);
      U.push(0, 1 - k / seg, 1, 1 - k / seg);
      const sh2 = shade * (0.55 + 0.45 * Math.min(1, k / 2));
      C.push(sh2, sh2, sh2, sh2, sh2, sh2);
      if (k) {
        const b = base + (k - 1) * 2;
        I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    });
  }
  if (!I.length) return null;
  const gg = new THREE7.BufferGeometry();
  gg.setAttribute("position", new THREE7.Float32BufferAttribute(P2, 3));
  gg.setAttribute("uv", new THREE7.Float32BufferAttribute(U, 2));
  gg.setAttribute("color", new THREE7.Float32BufferAttribute(C, 3));
  gg.setIndex(I);
  gg.computeVertexNormals();
  const Nn = gg.attributes.normal.array;
  for (let i = 0; i < Nn.length; i += 3) if (!(Math.abs(Nn[i]) + Math.abs(Nn[i + 1]) + Math.abs(Nn[i + 2]) > 1e-4)) Nn[i + 1] = 1;
  return gg;
}
function hairline(g, style, i) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const cz = em.z - ed * 1.05;
  const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], x = Math.abs(g.pos[i * 3] - em.x) / ed;
  if (g.dom[i] !== DATA.bi.Head && !(y > em.y - ed * 1.6 && z < cz)) return -1;
  const front = style === "short" ? 1 : 0.92, back = style === "short" ? -0.9 : -1.4;
  const t = Math.min(1, Math.max(0, (em.z - ed * 0.25 - z) / (ed * 1.4)));
  let hl = front + (back - front) * t * t + 0.1 * x * x * (1 - t);
  if (x > 0.85 && t > 0.15 && t < 0.4) hl += 0.12 * (style === "short" ? 1.6 : 1);
  if (x > 1 && t > 0.35 && t < 0.85) hl += 0.35;
  return y - (em.y + ed * hl);
}
function scalpGeo(g, style) {
  const key = g.name + "/scalp/" + style;
  if (geoCache[key]) return geoCache[key];
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const cz = em.z - ed * 1.05;
  const onScalp = (i) => hairline(g, style, i) > 0;
  const body = DATA.parts.body, map = /* @__PURE__ */ new Map(), P2 = [], U = [], C = [], N = [], SI = [], SW = [], I = [];
  for (let t = 0; t < body.length; t += 3) {
    const tri = [body[t], body[t + 1], body[t + 2]];
    if (!tri.every(onScalp)) continue;
    for (const i of tri) {
      const o = DATA.orig[i];
      let j = map.get(o);
      if (j === void 0) {
        j = P2.length / 3;
        map.set(o, j);
        const px = g.pos[i * 3], py = g.pos[i * 3 + 1], pz = g.pos[i * 3 + 2], nx = g.nrm[i * 3], ny = g.nrm[i * 3 + 1], nz = g.nrm[i * 3 + 2], lift = style === "short" ? 45e-4 : 35e-4;
        P2.push(px + nx * lift, py + ny * lift, pz + nz * lift);
        N.push(nx, ny, nz);
        U.push(Math.atan2(px - em.x, pz - cz) / (Math.PI * 2) + 0.5, (py - em.y) / (ed * 2.5));
        const a = 0.35 + 0.65 * g.ao[i];
        C.push(a, a, a);
        for (let k = 0; k < 4; k++) {
          SI.push(g.si[i * 4 + k]);
          SW.push(g.sw[i * 4 + k]);
        }
      }
      I.push(j);
    }
  }
  const geo = new THREE7.BufferGeometry();
  geo.setAttribute("position", new THREE7.Float32BufferAttribute(P2, 3));
  geo.setAttribute("normal", new THREE7.Float32BufferAttribute(N, 3));
  geo.setAttribute("uv", new THREE7.Float32BufferAttribute(U, 2));
  geo.setAttribute("color", new THREE7.Float32BufferAttribute(C, 3));
  geo.setAttribute("skinIndex", new THREE7.Uint16BufferAttribute(SI, 4));
  geo.setAttribute("skinWeight", new THREE7.Float32BufferAttribute(SW, 4));
  geo.setIndex(I);
  geo.computeBoundingSphere();
  geo.boundingSphere.radius *= 1.6;
  return geoCache[key] = geo;
}
function eyebrows(g, headJ, man) {
  const ed = g.eyes[0].distanceTo(g.eyes[1]), em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5);
  const body = DATA.parts.body, P2 = [], C = [], I = [];
  const surf = (x, y, zMin) => {
    let best = -1, bd = 1e9;
    for (const i of body) {
      const z = g.pos[i * 3 + 2];
      if (z < zMin) continue;
      const d = (g.pos[i * 3] - x) ** 2 + (g.pos[i * 3 + 1] - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return { p: new THREE7.Vector3().fromArray(g.pos, best * 3), n: new THREE7.Vector3().fromArray(g.nrm, best * 3) };
  };
  for (const e of g.eyes) {
    const out = Math.sign(e.x - em.x) || 1;
    const nh = man ? 300 : 260;
    for (let k = 0; k < nh; k++) {
      const t = Math.random();
      const x = e.x + out * ed * (-0.32 + t * 0.72), y = e.y + ed * (0.27 + Math.sin(Math.min(1, t * 1.3) * 2.6) * 0.07) + (Math.random() - 0.5) * ed * (0.1 - t * 0.05) * (man ? 1.4 : 1);
      const s = surf(x, y, e.z - g.eyeR * 0.5);
      const nz = Math.max(0.2, s.n.z), z = s.p.z - (s.n.x * (x - s.p.x) + s.n.y * (y - s.p.y)) / nz;
      const root = new THREE7.Vector3(x, y, z).addScaledVector(s.n, 4e-4);
      const dir = new THREE7.Vector3(out * (0.3 + t * 0.9), t < 0.25 ? 1 : 0.35 - t * 0.4, 0);
      dir.addScaledVector(s.n, -dir.dot(s.n)).normalize();
      const len = ed * (man ? 0.13 : 0.1) * (0.7 + Math.random() * 0.5), wid = ed * (man ? 0.011 : 0.01);
      const side = new THREE7.Vector3().crossVectors(s.n, dir).normalize().multiplyScalar(wid);
      const tip = root.clone().addScaledVector(dir, len).addScaledVector(s.n, len * 0.15);
      const b = P2.length / 3;
      for (const q of [root.clone().sub(side), root.clone().add(side), tip]) P2.push(q.x - headJ.x, q.y - headJ.y, q.z - headJ.z);
      const sh = 0.6 + Math.random() * 0.5;
      C.push(sh, sh, sh, sh, sh, sh, sh, sh, sh);
      I.push(b, b + 1, b + 2);
    }
  }
  const gg = new THREE7.BufferGeometry();
  gg.setAttribute("position", new THREE7.Float32BufferAttribute(P2, 3));
  gg.setAttribute("color", new THREE7.Float32BufferAttribute(C, 3));
  gg.setIndex(I);
  gg.computeVertexNormals();
  return gg;
}
var LOOK = {
  // who wears what
  woman: { hair: "long", hairRGB: [62, 40, 28], cloth: ["dress"], iris: [112, 118, 72] },
  man: { hair: "short", hairRGB: [48, 36, 28], cloth: ["shirt", "trousers"], iris: [92, 122, 150] },
  child: { hair: "bob", hairRGB: [92, 62, 40], cloth: ["pjBlue"], iris: [118, 100, 64] },
  boy: { hair: "short", hairRGB: [40, 30, 24], cloth: ["pjRed"], iris: [104, 74, 48] },
  baby: { hair: "baby", hairRGB: [120, 90, 60], cloth: ["babygrow"], iris: [70, 92, 120] }
};
function makePerson(charName, kind, { h, outfit } = {}) {
  const g = charGeo(charName), D = DATA, L = LOOK[charName];
  const root = new THREE7.Group();
  const bones = D.H.bones.map((n) => {
    const b = new THREE7.Bone();
    b.name = n.replace("mixamorig:", "");
    return b;
  });
  bones.forEach((b, i) => {
    const p = g.par[i];
    const pp = p < 0 ? new THREE7.Vector3() : g.J[p];
    b.position.copy(g.J[i]).sub(pp);
    if (p < 0) root.add(b);
    else bones[p].add(b);
  });
  root.updateMatrixWorld(true);
  const skeleton = new THREE7.Skeleton(bones);
  const mats = [];
  const skin = skinMat(kind, g);
  mats.push(skin);
  const add = (geo, mat, shadow = true) => {
    const m = new THREE7.SkinnedMesh(geo, mat);
    m.bind(skeleton);
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    root.add(m);
    if (!mats.includes(mat)) mats.push(mat);
    return m;
  };
  let wear = L.cloth.slice();
  if (kind === "other") wear = ["shroud"];
  const coverRe = wear.includes("nightgown") || wear.includes("shroud") ? COVER.gown : wear.includes("dress") ? COVER.dress : wear.includes("shirt") ? COVER.shirt : COVER.pyjamas;
  add(partGeo(g, "body", { cover: coverRe, key: coverRe.source }), skin);
  for (const c of wear) {
    const m = c === "shroud" ? shroud() : CLOTH[c] || cloth(c, [180, 170, 150], 409, "rough_linen");
    if (m.userData.tile && !m.userData.sized) {
      m.userData.sized = true;
      const r = uvMetres(g) / m.userData.tile;
      m.map.repeat.set(r, r);
    }
    if (c === "dress" || c === "nightgown" || c === "shroud") {
      add(partGeo(g, "tights", { drop: /ForeArm|Hand|Leg$|Foot|Toe|UpLeg|Neck|Head/, push: c === "shroud" ? 0.011 : 4e-3, key: c }), m);
      const sk = add(partGeo(g, "skirt", { push: 6e-3, key: c }), m);
      if (c === "shroud") {
        sk.geometry.computeBoundingBox();
        m.userData.hem.value = sk.geometry.boundingBox.min.y;
        m.userData.top.value = g.height;
        m.userData.wL.value.copy(wristOf(g, "Left"));
        m.userData.wR.value.copy(wristOf(g, "Right"));
      }
    } else if (c === "shirt") add(partGeo(g, "tights", { drop: /Hand|UpLeg|Leg$|Foot|Toe|Neck|Head/, push: 6e-3, key: "shirt" }), m);
    else if (c === "trousers") add(partGeo(g, "tights", { drop: /Spine1|Spine2|Arm|Shoulder|Neck|Head|Hand|Foot|Toe/, push: 9e-3, key: "trousers" }), m);
    else add(partGeo(g, "tights", { drop: /Hand|Foot|Toe|Neck|Head/, push: 6e-3, key: "pj" }), m);
  }
  const lashM = new THREE7.MeshStandardMaterial({ color: 1708556, roughness: 0.6, side: THREE7.DoubleSide, alphaMap: lashTex(), alphaTest: 0.4 });
  mats.push(lashM);
  lashM.onBeforeCompile = (sh) => lidVS(sh, skin.userData);
  lashM.customProgramCacheKey = () => "hry-lash";
  add(partGeo(g, "lashes"), lashM, false);
  const teethM = new THREE7.MeshPhysicalMaterial({ color: 14208959, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  mats.push(teethM);
  teethM.onBeforeCompile = (sh) => lidVS(sh, skin.userData);
  teethM.customProgramCacheKey = () => "hry-teeth";
  {
    const tm = add(partGeo(g, "teeth"), teethM, false);
    if (kind === "other") tm.visible = false;
  }
  const hRGB = kind === "other" ? [10, 9, 8] : L.hairRGB;
  const style = kind === "other" ? "wet" : L.hair;
  add(scalpGeo(g, style), hairMat(hRGB, false, style === "wet"));
  const head = bones[D.bi.Head], headJ = g.J[D.bi.Head];
  const cardKey = charName + style;
  if (!geoCache["strands/" + cardKey]) geoCache["strands/" + cardKey] = hairStrands(g, style, headJ) || 0;
  if (geoCache["strands/" + cardKey]) {
    const hm = hairMat(hRGB, true, style === "wet");
    const sm = new THREE7.Mesh(geoCache["strands/" + cardKey], hm);
    sm.castShadow = true;
    head.add(sm);
    if (!mats.includes(hm)) mats.push(hm);
  }
  if (charName !== "baby") {
    if (!geoCache["brows/" + charName]) geoCache["brows/" + charName] = eyebrows(g, headJ, charName === "man");
    const bm = hairMat(hRGB.map((v) => v * 1.1), false);
    const bmc = bm.clone();
    bmc.map = null;
    bmc.sheen = 0.3;
    const br = new THREE7.Mesh(geoCache["brows/" + charName], bmc);
    head.add(br);
    mats.push(bmc);
  }
  const eyeM = new THREE7.MeshPhysicalMaterial({ map: eyeTex(kind, L.iris), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, envMap: eyeEnv(), envMapIntensity: 0.5 });
  mats.push(eyeM);
  if (kind === "other") {
    eyeM.emissive.set(15269840);
    eyeM.emissiveMap = shineTex();
    eyeM.emissiveIntensity = 0;
  }
  const eyes = [];
  let mouthM;
  {
    const ed = g.eyes[0].distanceTo(g.eyes[1]);
    mouthM = kind === "other" ? new THREE7.MeshPhysicalMaterial({ color: 1836292, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }) : new THREE7.MeshBasicMaterial({ color: 1377797 });
    mats.push(mouthM);
    const mb = new THREE7.Mesh(new THREE7.SphereGeometry(ed * 0.5, 12, 8), mouthM);
    mb.scale.set(1.1, 0.75, 1);
    mb.position.copy(g.mouth).sub(headJ);
    mb.position.z -= ed * 0.55;
    mb.position.y -= ed * 0.08;
    head.add(mb);
    if (kind === "other") {
      mouthM.side = THREE7.BackSide;
      mb.scale.set(1.25, 1.2, 1.1);
      mb.position.y -= ed * 0.12;
    }
  }
  for (const e of g.eyes) {
    const geo = new THREE7.SphereGeometry(g.eyeR * 0.98, 24, 16);
    geo.rotateY(-Math.PI / 2);
    const s = new THREE7.Mesh(geo, eyeM);
    s.position.copy(e).sub(headJ);
    head.add(s);
    eyes.push(s);
  }
  if (kind === "other") skin.color.multiplyScalar(0.92);
  let fangs = null, deadEye = null, strands = null, drool = null;
  if (kind === "other") {
    const ed = g.eyes[0].distanceTo(g.eyes[1]), mo = g.mouth.clone().sub(headJ), jd = new THREE7.Vector3();
    let jn = 0;
    for (let i = 0; i < g.pos.length / 3; i++) {
      const jx = g.jaw[i * 3], jy = g.jaw[i * 3 + 1], jz = g.jaw[i * 3 + 2];
      if (jx * jx + jy * jy + jz * jz < 1e-10) continue;
      const dx = g.pos[i * 3] - g.mouth.x, dy = g.pos[i * 3 + 1] - g.mouth.y, dz = g.pos[i * 3 + 2] - g.mouth.z;
      if (dy < 0 && dx * dx + dy * dy + dz * dz < (ed * 0.45) ** 2) {
        jd.x += jx;
        jd.y += jy;
        jd.z += jz;
        jn++;
      }
    }
    if (jn) jd.multiplyScalar(1 / jn);
    const fm = new THREE7.MeshPhysicalMaterial({ color: 11773318, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.2, vertexColors: true });
    mats.push(fm);
    fm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vTuv; varying vec3 vTp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvTuv = uv; vTp = position * 60.0;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        varying vec2 vTuv; varying vec3 vTp;
        float tnh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tnh(i), tnh(i + vec2(1, 0)), f.x), mix(tnh(i + vec2(0, 1)), tnh(i + vec2(1, 1)), f.x), f.y); }`).replace("#include <color_fragment>", `#include <color_fragment>
          float tf = 1.0 - vTuv.y, ang = vTuv.x * 6.2832, sd = vColor.r * 37.0;
          diffuseColor.rgb *= 0.88 + 0.12 * (0.5 + 0.5 * sin(ang * 10.0 + tn(vec2(vTuv.x * 9.0, tf * 3.0)) * 3.0)); // growth ridges
          float ck = abs(tn(vec2(vTuv.x * 7.0 + sd, tf * 2.5)) - 0.5); float crack = (1.0 - smoothstep(0.0, 0.025, ck)) * smoothstep(0.12, 0.3, tf);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.08, 0.05), crack * 0.7); // crazing cracks, stained dark
          float lum = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(0.78, 0.86, 0.95), smoothstep(0.72, 1.0, tf) * 0.55); // translucent tip
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.07, 0.04), (1.0 - smoothstep(0.04, 0.14, tf)) * 0.75); // the stain line at the gum
          float bl = smoothstep(0.55, 0.75, tn(vTp.xy * 0.9 + sd) * 0.6 + tn(vTp.zy * 2.0) * 0.4) * (1.0 - smoothstep(0.4, 0.9, tf));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.02, 0.02), bl * 0.7); // old blood
          float tWet = smoothstep(0.4, 0.7, tn(vTp.xy * 0.5 + 3.0));`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.6, 0.18, tWet);");
    };
    fm.customProgramCacheKey = () => "hry-tooth";
    const row = (up) => {
      const grp = new THREE7.Group();
      const n = 15;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) * 2 - 1, at = Math.abs(t);
        if (Math.random() < 0.05) continue;
        const kindT = at < 0.16 ? 0 : at < 0.32 ? 1 : at < 0.48 ? 2 : 3;
        const w = ed * [0.046, 0.04, 0.042, 0.045][kindT] * 1.15 * (0.92 + Math.random() * 0.16), L2 = ed * [0.19, 0.17, 0.26, 0.15][kindT] * (up ? 1 : 0.82) * (0.85 + Math.random() * 0.3);
        const tipR = [0.14, 0.12, 0.06, 0.2][kindT], flat = kindT < 2 ? 0.55 : kindT === 2 ? 0.8 : 0.85;
        const cg = new THREE7.CylinderGeometry(w * 0.8, w * tipR, L2, 10, 8, false);
        cg.translate(0, -L2 / 2, 0);
        const lean = (Math.random() - 0.5) * w * 0.6;
        {
          const P2 = cg.attributes.position, C = new Float32Array(P2.count * 3), tint = 0.8 + Math.random() * 0.3, chip = Math.random() < 0.15;
          for (let k = 0; k < P2.count; k++) {
            let x = P2.getX(k), y = P2.getY(k), z = P2.getZ(k);
            const f = Math.min(1, -y / L2);
            const bulge = (1 + 0.22 * Math.sin(Math.PI * Math.min(1, f * 1.6))) * (1 - 0.35 * f * f);
            x *= bulge;
            z *= bulge * flat;
            z += (up ? -1 : 1) * f * f * L2 * 0.22;
            x += lean * f * f;
            if (chip && f > 0.88) y += L2 * 0.12;
            P2.setXYZ(k, x, y, z);
            const stain = Math.max(0, 1 - f * 2.5), r = (0.78 - 0.45 * stain) * tint, gC = (0.7 - 0.48 * stain) * tint, b = (0.52 - 0.4 * stain) * tint;
            const edge = Math.max(0, (f - 0.85) / 0.15) * 0.12, side = Math.min(1, Math.abs(x) / (w * 1.18)), ao = (1 - 0.6 * side ** 3) * (0.55 + 0.45 * Math.min(1, f * 1.6));
            C[k * 3] = (r - edge) * ao;
            C[k * 3 + 1] = (gC - edge * 0.8) * ao;
            C[k * 3 + 2] = (b + edge * 0.3) * ao;
          }
          cg.setAttribute("color", new THREE7.BufferAttribute(C, 3));
          cg.computeVertexNormals();
        }
        if (!up) cg.rotateX(Math.PI);
        const m = new THREE7.Mesh(cg, fm);
        m.position.set(t * ed * 0.52 + (Math.random() - 0.5) * ed * 8e-3, up ? ed * 0.035 : -ed * 0.075, -(t * t) * ed * 0.42 + ed * 0.02);
        m.rotation.set((Math.random() - 0.5) * 0.12 + (up ? 0.12 : -0.12), Math.atan(1.6 * t) + (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.1);
        grp.add(m);
        if (i < n - 1) {
          const tm = t + 1 / (n - 1), pg = new THREE7.SphereGeometry(w * 0.5, 8, 6);
          depthShade(pg);
          const pm = new THREE7.Mesh(pg, gumM);
          pm.scale.set(0.9, 1.5, 0.8);
          pm.position.set(tm * ed * 0.52, up ? ed * 0.03 : -ed * 0.07, -(tm * tm) * ed * 0.42 + ed * 0.015);
          grp.add(pm);
        }
      }
      {
        const pts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16 * 2.3 - 1.15;
          pts.push(new THREE7.Vector3(t * ed * 0.52, up ? ed * 0.045 : -ed * 0.085, -(t * t) * ed * 0.42 - ed * 0.012));
        }
        const gg = new THREE7.TubeGeometry(new THREE7.CatmullRomCurve3(pts), 48, ed * 0.045, 10);
        lumpy(gg, ed * 0.011);
        depthShade(gg);
        const gm = new THREE7.Mesh(gg, gumM);
        gm.scale.set(1, 0.7, 1);
        grp.add(gm);
      }
      if (!up) {
        const tg = new THREE7.SphereGeometry(ed * 0.3, 24, 14);
        const P2 = tg.attributes.position;
        for (let i = 0; i < P2.count; i++) {
          const x = P2.getX(i), y = P2.getY(i);
          if (y > 0) P2.setY(i, y - ed * 0.07 * Math.exp(-((x / (ed * 0.06)) ** 2)));
        }
        lumpy(tg, ed * 0.012);
        tg.computeVertexNormals();
        depthShade(tg);
        const tm = new THREE7.Mesh(tg, tongueM);
        tm.scale.set(0.85, 0.3, 1);
        tm.position.set(0, -ed * 0.17, -ed * 0.42);
        grp.add(tm);
      }
      grp.position.copy(mo);
      head.add(grp);
      return grp;
    };
    const lumpy = (geo, a) => {
      const P2 = geo.attributes.position;
      for (let i = 0; i < P2.count; i++) {
        const x = P2.getX(i), y = P2.getY(i), z = P2.getZ(i), n = Math.sin(x * 917 + z * 311) * Math.sin(y * 733 + x * 211) * Math.sin(z * 577 + y * 97);
        P2.setXYZ(i, x + n * a, y + n * a * 0.6, z + n * a);
      }
      geo.computeVertexNormals();
    };
    const depthShade = (geo) => {
      geo.computeBoundingBox();
      const bb = geo.boundingBox, P2 = geo.attributes.position, C = new Float32Array(P2.count * 3);
      for (let k = 0; k < P2.count; k++) {
        const f = (P2.getZ(k) - bb.min.z) / Math.max(1e-6, bb.max.z - bb.min.z), v = 0.18 + 0.82 * f * f;
        C[k * 3] = v;
        C[k * 3 + 1] = v * 0.9;
        C[k * 3 + 2] = v * 0.9;
      }
      geo.setAttribute("color", new THREE7.BufferAttribute(C, 3));
    };
    const gumM = new THREE7.MeshPhysicalMaterial({ color: 3410188, roughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.4, specularIntensity: 0.5, vertexColors: true });
    mats.push(gumM);
    const tongueM = new THREE7.MeshPhysicalMaterial({ color: 4856350, roughness: 0.65, clearcoat: 0.3, clearcoatRoughness: 0.35, vertexColors: true });
    mats.push(tongueM);
    fangs = { up: row(true), lo: row(false), base: mo.clone(), jd, mat: fm };
    {
      const dm = new THREE7.MeshPhysicalMaterial({ color: 5909030, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.18, specularIntensity: 0.5 });
      const grp = new THREE7.Group();
      grp.visible = false;
      head.add(grp);
      const cyl = new THREE7.CylinderGeometry(1, 1, 1, 5, 1, true);
      cyl.translate(0, 0.5, 0);
      const list = [[-0.3, 0.012], [0.05, 7e-3], [0.27, 0.01]].map(([x, r]) => {
        const segs = [];
        for (let k = 0; k < 4; k++) {
          const m = new THREE7.Mesh(cyl, dm);
          m.frustumCulled = false;
          grp.add(m);
          segs.push(m);
        }
        return { x: x * ed, r: r * ed, sag: (0.35 + Math.random() * 0.3) * ed, segs };
      });
      const up = new THREE7.Vector3(0, 1, 0), a = new THREE7.Vector3(), b = new THREE7.Vector3(), p0 = new THREE7.Vector3(), p1 = new THREE7.Vector3(), d = new THREE7.Vector3();
      drool = { group: grp, update(jaw) {
        for (const s of list) {
          a.set(mo.x + s.x, mo.y + ed * 0.035, mo.z - ed * 0.05 - (s.x / ed) ** 2 * ed * 0.42);
          b.copy(a).addScaledVector(jd, jaw);
          b.y -= ed * 0.07;
          for (let k = 0; k < 4; k++) {
            const t0 = k / 4, t1 = (k + 1) / 4, sg0 = Math.sin(t0 * Math.PI) * s.sag, sg1 = Math.sin(t1 * Math.PI) * s.sag;
            p0.lerpVectors(a, b, t0);
            p0.z += sg0 * 0.3;
            p0.y -= sg0 * 0.2;
            p1.lerpVectors(a, b, t1);
            p1.z += sg1 * 0.3;
            p1.y -= sg1 * 0.2;
            const m = s.segs[k], th = s.r * (0.55 + 0.45 * Math.abs(t0 + t1 - 1));
            d.subVectors(p1, p0);
            m.position.copy(p0);
            m.quaternion.setFromUnitVectors(up, d.clone().normalize());
            m.scale.set(th, d.length(), th);
          }
        }
      } };
    }
    deadEye = deadEyeTex();
    strands = new THREE7.Group();
    strands.visible = false;
    head.add(strands);
    const sm = new THREE7.MeshPhysicalMaterial({ color: 591622, roughness: 0.55, clearcoat: 0.05, clearcoatRoughness: 0.5 });
    const em = g.eyes[0].clone().add(g.eyes[1]).multiplyScalar(0.5).sub(headJ), er = g.eyeR;
    const cs = ed * 0.09, front = /* @__PURE__ */ new Map(), ck = (x, y) => Math.round(x / cs) * 4096 + Math.round(y / cs);
    for (let i = 0; i < g.pos.length / 3; i++) {
      if (g.dom[i] !== DATA.bi.Head && g.dom[i] !== DATA.bi.Neck) continue;
      const x = g.pos[i * 3] - headJ.x, y = g.pos[i * 3 + 1] - headJ.y, z = g.pos[i * 3 + 2] - headJ.z;
      if (z < em.z - ed * 1.6) continue;
      const k = ck(x, y);
      if (!(front.get(k) > z)) front.set(k, z);
    }
    const surf = (x, y) => {
      let best = null;
      const cx0 = Math.round(x / cs), cy0 = Math.round(y / cs);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const z = front.get((cx0 + a) * 4096 + cy0 + b);
        if (z != null && (best == null || z > best)) best = z;
      }
      return best;
    };
    const yTop = em.y + ed * 2.3;
    const tube = (fx, yBot, r, flat) => {
      const pts = [];
      let lastZ = null;
      for (let y = yTop; y >= yBot; y -= ed * 0.08) {
        const t = (yTop - y) / (yTop - yBot), [x, dz] = fx(t);
        const sz = surf(x, y);
        let z;
        if (sz != null && y > mo.y - ed * 0.5) z = sz + (y > em.y + ed * 1.2 ? ed * 0.02 : ed * 0.04) + r + dz;
        else z = (lastZ ?? em.z) - ed * 0.04;
        lastZ = z;
        pts.push(new THREE7.Vector3(x, y, z));
      }
      if (pts.length < 4) return;
      const curve = new THREE7.CatmullRomCurve3(pts), segs = 56, rad = 4, tg = new THREE7.TubeGeometry(curve, segs, r, rad);
      const P2 = tg.attributes.position, c = new THREE7.Vector3(), v = new THREE7.Vector3();
      for (let i = 0; i <= segs; i++) {
        curve.getPointAt(i / segs, c);
        const f = 1 - 0.8 * Math.pow(i / segs, 1.8);
        for (let k = 0; k <= rad; k++) {
          const idx = i * (rad + 1) + k;
          v.fromBufferAttribute(P2, idx).sub(c).multiplyScalar(f);
          v.z *= flat;
          v.add(c);
          P2.setXYZ(idx, v.x, v.y, v.z);
        }
      }
      strands.add(new THREE7.Mesh(tg, sm));
    };
    const R = Math.random;
    for (const [xs, ropes] of [[-0.95, 2], [-0.6, 2], [0.6, 1], [0.92, 2]]) {
      for (let j = 0; j < ropes; j++) {
        const x0 = (xs + (R() - 0.5) * 0.2) * ed, drift = (R() - 0.5) * 0.35 * ed, fq = 3 + R() * 4, amp = ed * (0.03 + R() * 0.06), ph = R() * 6.28, yB = mo.y - ed * (1 + R() * 0.7);
        const path = (t) => x0 * (0.55 + 0.5 * Math.min(1, t * 2.2)) + drift * t * t + Math.sin(t * fq + ph) * amp * t;
        const n = 3 + Math.floor(R() * 2), split = 2 + R() * 2.5, ph2 = R() * 6.28;
        for (let k = 0; k < n; k++) {
          const off = (k / (n - 1) - 0.5) * 2, o2 = (R() - 0.5) * 0.6;
          tube(
            (t) => [path(t) + ed * 0.04 * (off + o2 * Math.sin(t * 9 + k)) * (0.25 + 0.75 * Math.abs(Math.sin(t * split + ph2 + k * 0.3))) * Math.min(1, t * 4 + 0.3), ed * 6e-3 * Math.sin(t * 7 + k * 2)],
            yB - R() * ed * 0.25,
            ed * (0.017 + R() * 8e-3),
            0.7
          );
        }
        for (let k = 0; k < 2; k++) {
          const fo = (R() - 0.5) * 0.5 * ed, fp = R() * 6.28;
          tube((t) => [path(t) + fo * t + Math.sin(t * 11 + fp) * ed * 0.04 * t, 0], yB + R() * ed * 0.4, ed * (0.011 + R() * 4e-3), 1);
        }
      }
    }
  }
  const scale = (h || g.height) / g.height;
  root.scale.setScalar(scale);
  const J = {
    hips: bones[D.bi.Hips],
    torso: bones[D.bi.Spine],
    neck: bones[D.bi.Neck],
    head,
    // the game's "L" side sits at -x, which is this rig's Right
    shL: bones[D.bi.RightArm],
    elL: bones[D.bi.RightForeArm],
    shR: bones[D.bi.LeftArm],
    elR: bones[D.bi.LeftForeArm],
    hpL: bones[D.bi.RightUpLeg],
    knL: bones[D.bi.RightLeg],
    hpR: bones[D.bi.LeftUpLeg],
    knR: bones[D.bi.LeftLeg]
  };
  return { root, J, mats, skin, eyes, eyeM, fangs, deadEye, strands, drool, mouthM, scale, height: g.height, spine: [bones[D.bi.Spine1], bones[D.bi.Spine2]] };
}

// src/story.js
import * as THREE10 from "three";
import { RoundedBoxGeometry as RoundedBoxGeometry4 } from "three/addons/geometries/RoundedBoxGeometry.js";

// src/figures.js
import * as THREE8 from "three";
import { mergeGeometries as mergeGeometries3 } from "three/addons/utils/BufferGeometryUtils.js";
var KINDS = {
  warm: { color: 16767400, emissive: 16754784, ei: 0.55, opacity: 0.42 },
  cold: { color: 1711654, emissive: 857120, ei: 0.25, opacity: 0.9 },
  other: { color: 12170154, emissive: 0, ei: 0, opacity: 1 }
};
function makeFigure(opts = {}) {
  if (peopleReady()) {
    try {
      return makeRealFigure(opts);
    } catch (e) {
      console.warn("person failed", e);
    }
  }
  return makeSimpleFigure(opts);
}
function makeRealFigure({ h = 1.72, kind = "warm", child = false } = {}) {
  const who = h < 0.85 ? "baby" : child ? kind === "warm" ? "child" : "boy" : h >= 1.76 ? "man" : "woman";
  const P2 = makePerson(who, kind, { h });
  const root = new THREE8.Group(), body = new THREE8.Group();
  root.add(body);
  body.add(P2.root);
  const J = P2.J, s = h / 1.72;
  const mats = P2.mats;
  const fig = {
    root,
    J,
    mat: P2.skin,
    kind,
    target: {},
    opacity: 0,
    targetOpacity: 1,
    real: true,
    P: P2,
    body,
    setJaw(v) {
      P2.skin.userData.jaw.value = v;
      if (P2.fangs) P2.fangs.lo.position.copy(P2.fangs.base).addScaledVector(P2.fangs.jd, v);
    },
    showFace() {
    },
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
      for (const j in off) {
        const o2 = off[j], r = J[j].rotation;
        r.x -= o2[0];
        r.y -= o2[1];
        r.z -= o2[2];
        o2[0] = o2[1] = o2[2] = 0;
      }
      for (const j in fig.target) {
        const v = fig.target[j];
        const r = J[j].rotation;
        r.x += (v[0] - r.x) * a;
        r.y += (v[1] - r.y) * a;
        r.z += (v[2] - r.z) * a;
      }
      const tr = J.torso.rotation;
      P2.spine[0].rotation.set(tr.x * 0.35, tr.y * 0.3, tr.z * 0.3);
      P2.spine[1].rotation.set(tr.x * 0.25, tr.y * 0.3, tr.z * 0.2);
      body.position.y += ((fig.targetY || 0) - body.position.y) * a;
      fig.opacity += (fig.targetOpacity - fig.opacity) * (1 - Math.exp(-dt * 2.5));
      const flick = kind === "warm" && Math.random() < 4e-3 ? 0.6 : 1;
      const o = Math.min(1, fig.opacity * flick), tr2 = o < 0.985;
      for (const m of mats) {
        if (m.transparent !== tr2) {
          m.transparent = tr2;
          m.needsUpdate = true;
        }
        m.opacity = o;
      }
      if (kind === "warm" && P2.skin.userData.rimAmt) P2.skin.userData.rimAmt.value = 0.4 + Math.sin(t * 2.1 + root.id) * 0.08;
      root.visible = fig.opacity > 0.01;
      const b = Math.sin(t * (kind === "other" ? 2.4 : 1.5) + root.id);
      P2.spine[1].scale.set(1 + b * 8e-3, 1 + b * 4e-3, 1 + b * 0.014);
      life(dt, t);
    }
  };
  const side = Math.random() < 0.5 ? 1 : -1, stance = {
    hips: [0, (Math.random() - 0.5) * 0.12, side * 0.045],
    torso: [0.02, 0, -side * 0.05],
    head: [(Math.random() - 0.3) * 0.12, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.12],
    [side > 0 ? "knL" : "knR"]: [0.16, 0, 0],
    [side > 0 ? "hpL" : "hpR"]: [-0.07, 0, 0],
    [Math.random() < 0.5 ? "elL" : "elR"]: [-0.2 - Math.random() * 0.2, 0, 0]
  };
  const standing = () => !fig.targetY && Math.abs(root.rotation.x) < 0.1;
  const blob = new THREE8.Mesh(new THREE8.PlaneGeometry(0.9 * s, 0.9 * s), new THREE8.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 4e-3;
  blob.renderOrder = -1;
  root.add(blob);
  const seed = Math.random() * 100, off = {}, lv = { blinkT: 1 + Math.random() * 3, blink: 0, sacT: 0.5, eye: [0, 0], eyeTo: [0, 0] };
  const add = (j, x, y, z) => {
    const o = off[j] || (off[j] = [0, 0, 0]);
    const r = J[j].rotation;
    r.x += x - o[0];
    r.y += y - o[1];
    r.z += z - o[2];
    o[0] = x;
    o[1] = y;
    o[2] = z;
  };
  const life = (dt, t) => {
    if (!root.visible) return;
    lv.blinkT -= dt;
    if (lv.blinkT <= 0) {
      lv.blink = 0.16;
      lv.blinkT = kind === "other" ? 6 + Math.random() * 8 : Math.random() < 0.15 ? 0.25 : 1.8 + Math.random() * 4.5;
    }
    const bk = lv.blink > 0 ? Math.sin((1 - (lv.blink -= dt) / 0.16) * Math.PI) : 0;
    P2.skin.userData.blink.value = Math.max(0, bk);
    lv.sacT -= dt;
    if (lv.sacT <= 0) {
      lv.sacT = 0.4 + Math.random() * 2.2;
      lv.eyeTo = Math.random() < 0.45 || kind === "other" ? [0, 0] : [(Math.random() - 0.5) * 0.18, (Math.random() - 0.5) * 0.5];
    }
    const ek = 1 - Math.exp(-dt * 30);
    lv.eye[0] += (lv.eyeTo[0] - lv.eye[0]) * ek;
    lv.eye[1] += (lv.eyeTo[1] - lv.eye[1]) * ek;
    for (const e of P2.eyes) e.rotation.set(lv.eye[0] + bk * 0.15, lv.eye[1], 0);
    const jt = fig.jawOpen != null ? fig.jawOpen : fig.talking ? Math.max(0, Math.abs(Math.sin(t * 8.5 + Math.sin(t * 2.3) * 2)) * (0.55 + 0.45 * Math.sin(t * 3.7 + seed)) - 0.08) : 0;
    lv.jaw = (lv.jaw || 0) + (jt - (lv.jaw || 0)) * (1 - Math.exp(-dt * 18));
    fig.setJaw(lv.jaw);
    blob.visible = standing();
    blob.material.opacity = 0.7 * Math.min(1, fig.opacity);
    if (kind === "other") return;
    const st = standing() ? 1 : 0.3;
    for (const j in stance) {
      const v = stance[j];
      const o = off[j] || (off[j] = [0, 0, 0]);
      add(j, o[0] + v[0] * st, o[1] + v[1] * st, o[2] + v[2] * st);
    }
    const sw = Math.sin(t * 0.31 + seed) * 0.5 + Math.sin(t * 0.13 + seed * 2) * 0.5;
    const plus = (j, x, y, z) => {
      const o = off[j] || [0, 0, 0];
      add(j, o[0] + x, o[1] + y, o[2] + z);
    };
    plus("hips", 0, Math.sin(t * 0.17 + seed) * 0.02, sw * 0.025);
    plus("torso", Math.sin(t * 0.23 + seed) * 0.012, 0, -sw * 0.03);
    plus("head", Math.sin(t * 0.19 + seed * 3) * 0.035, Math.sin(t * 0.11 + seed * 5) * 0.07, Math.sin(t * 0.27 + seed) * 0.03 + sw * 0.01);
    plus("shL", Math.sin(t * 0.4 + seed) * 0.015, 0, sw * 0.02);
    plus("shR", Math.sin(t * 0.37 + seed * 2) * 0.015, 0, sw * 0.02);
  };
  fig.pose(POSES.stand, true);
  return fig;
}
var BLOB = null;
function blobTex() {
  if (BLOB) return BLOB;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(0.35, "rgba(0,0,0,0.45)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  BLOB = new THREE8.CanvasTexture(c);
  return BLOB;
}
function makeSimpleFigure({ h = 1.72, kind = "warm", child = false } = {}) {
  const k = KINDS[kind];
  const solid = kind === "other";
  const mat = solid ? new THREE8.MeshPhysicalMaterial({ color: k.color, roughness: 0.55, sheen: 0.4, sheenColor: 10128010, sheenRoughness: 0.6 }) : new THREE8.MeshStandardMaterial({ color: k.color, emissive: k.emissive, emissiveIntensity: k.ei, roughness: 0.9, transparent: true, opacity: k.opacity, depthWrite: kind === "cold" });
  const root = new THREE8.Group();
  const s = h / 1.72;
  const body = new THREE8.Group();
  body.scale.setScalar(s);
  root.add(body);
  const add = (parent, geo, y, sx = 1, sz = 1) => {
    const m = new THREE8.Mesh(geo, mat);
    m.position.y = y;
    m.scale.set(sx, 1, sz);
    m.castShadow = kind !== "warm";
    parent.add(m);
    return m;
  };
  const g = (parent, x, y, z = 0) => {
    const o = new THREE8.Group();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const hips = g(body, 0, 0.92);
  const torso = g(hips, 0, 0);
  add(torso, new THREE8.CapsuleGeometry(0.14, 0.3, 6, 14), 0.27, 1.15, 0.68);
  const neck = g(torso, 0, 0.55);
  const head = g(neck, 0, 0.12);
  const hs = child ? 1.28 : 1;
  const headMesh = add(head, new THREE8.SphereGeometry(0.105 * hs, 24, 18), 0.02, 0.92, 1.05);
  headMesh.scale.y = 1.12;
  const hair = add(head, new THREE8.SphereGeometry(0.11 * hs, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), 0.04, 0.95, 1.08);
  hair.rotation.x = -0.25;
  const arm = (side) => {
    const sh = g(torso, side * 0.19, 0.48);
    add(sh, new THREE8.CapsuleGeometry(0.045, 0.24, 4, 10), -0.15);
    const el = g(sh, 0, -0.31);
    add(el, new THREE8.CapsuleGeometry(0.04, 0.22, 4, 10), -0.14);
    const hand = add(el, new THREE8.SphereGeometry(0.045, 10, 8), -0.3, 0.8, 0.5);
    return { sh, el };
  };
  const leg = (side) => {
    const hp = g(hips, side * 0.09, -0.02);
    add(hp, new THREE8.CapsuleGeometry(0.07, 0.3, 4, 10), -0.22);
    const kn = g(hp, 0, -0.45);
    add(kn, new THREE8.CapsuleGeometry(0.055, 0.32, 4, 10), -0.21);
    add(kn, new THREE8.BoxGeometry(0.09, 0.06, 0.22), -0.44).position.z = 0.04;
    return { hp, kn };
  };
  const aL = arm(-1), aR = arm(1), lL = leg(-1), lR = leg(1);
  const J = { hips, torso, neck, head, shL: aL.sh, elL: aL.el, shR: aR.sh, elR: aR.el, hpL: lL.hp, knL: lL.kn, hpR: lR.hp, knR: lR.kn };
  let faceMesh = null;
  if (solid) dressOther({ torso, head, hs, hair, J });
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
      const fm = new THREE8.MeshStandardMaterial({ map: otherFace(), roughness: 0.8, emissive: 3353124, emissiveIntensity: 0.25 });
      faceMesh = new THREE8.Mesh(new THREE8.SphereGeometry(0.107 * hs, 32, 24, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.18, Math.PI * 0.62), fm);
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
      if (!solid) mat.opacity = k.opacity * fig.opacity * flick;
      root.visible = fig.opacity > 0.01;
      J.torso.scale.y = 1 + Math.sin(t * 1.6 + root.id) * 0.01;
    }
  };
  fig.pose(POSES.stand, true);
  if (solid) fig.showFace();
  return fig;
}
var gownMat;
var hairMat2;
function dressOther({ torso, head, hs, hair }) {
  gownMat = gownMat || photo(fabric(60, [186, 178, 160]), "rough_linen", { uv: 1.2, color: false, normal: 1.2 });
  gownMat.side = THREE8.DoubleSide;
  hairMat2 = hairMat2 || new THREE8.MeshPhysicalMaterial({ color: 657415, roughness: 0.35, sheen: 1, sheenColor: 3156518 });
  const prof = [[0.05, 0.6], [0.11, 0.57], [0.185, 0.5], [0.17, 0.3], [0.16, 0.12], [0.2, -0.05], [0.25, -0.35], [0.29, -0.62]].map((p) => new THREE8.Vector2(p[0], p[1]));
  const g = new THREE8.LatheGeometry(prof, 40, 0, Math.PI * 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const fold = Math.sin(a * 9) * 0.012 * Math.max(0, -y) + Math.sin(a * 23) * 4e-3;
    const r = Math.hypot(x, z) + fold;
    pos.setXYZ(i, Math.cos(a) * r, y + (y < -0.55 ? Math.sin(a * 5) * 0.03 : 0), Math.sin(a) * r * 0.72);
  }
  g.computeVertexNormals();
  const gown = new THREE8.Mesh(g, gownMat);
  gown.castShadow = true;
  gown.receiveShadow = true;
  torso.add(gown);
  hair.visible = false;
  const strands = [];
  const cap = new THREE8.SphereGeometry(0.118 * hs, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
  cap.rotateX(-0.3);
  cap.translate(0, 0.035, -5e-3);
  strands.push(cap);
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, front = Math.cos(a) > 0.55 ? Math.random() < 0.7 : false;
    if (Math.cos(a) > 0.3 && !front) continue;
    const r = 0.1 * hs, L = front ? 0.34 + Math.random() * 0.16 : 0.42 + Math.random() * 0.25;
    const c = new THREE8.CylinderGeometry(6e-3, 2e-3, L, 4, 6);
    const p = c.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const yy = p.getY(j), t = 0.5 - yy / L;
      p.setX(j, p.getX(j) + Math.sin(t * 3 + i) * 0.01);
      p.setZ(j, p.getZ(j) + t * t * 0.05);
    }
    c.translate(0, -L / 2, 0);
    const hx = Math.sin(a) * r, hz = Math.cos(a) * r;
    c.rotateY(a);
    c.translate(hx, 0.08 * hs, hz * 1.02 + (front ? 0.02 : 0));
    strands.push(c.toNonIndexed());
  }
  const hm = new THREE8.Mesh(mergeGeometries3(strands.map((x) => x.index ? x.toNonIndexed() : x), false), hairMat2);
  hm.castShadow = true;
  head.add(hm);
}
var P = Math.PI;
var POSES = {
  stand: { shL: [0, 0, 0.08], shR: [0, 0, -0.08], elL: [-0.1, 0, 0], elR: [-0.1, 0, 0] },
  measure: { torso: [0.35, 0, 0], head: [0.25, 0, 0], shR: [-1.9, 0, -0.1], elR: [-0.2, 0, 0], shL: [-0.3, 0, 0.1], hpL: [-0.35, 0, 0], hpR: [-0.35, 0, 0], knL: [0.4, 0, 0], knR: [0.4, 0, 0], y: -0.06 },
  straight: { shL: [0, 0, 0.02], shR: [0, 0, -0.02], head: [-0.08, 0, 0] },
  sit: { hpL: [-P / 2, 0, 0.05], hpR: [-P / 2, 0, -0.05], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-0.5, 0, 0.1], shR: [-0.5, 0, -0.1], elL: [-0.6, 0, 0], elR: [-0.6, 0, 0], y: -0.46 },
  sitHug: { torso: [0.2, 0, 0], head: [0.45, 0, 0], hpL: [-P / 2, 0, 0.1], hpR: [-P / 2, 0, -0.1], knL: [P / 2, 0, 0], knR: [P / 2, 0, 0], shL: [-0.55, 0.5, 0.12], shR: [-0.55, -0.5, -0.12], elL: [-1.25, 0, 0], elR: [-1.25, 0, 0], y: -0.46 },
  clap: { shL: [-1.1, 0, -0.35], shR: [-1.1, 0, 0.35], elL: [-0.9, 0, 0], elR: [-0.9, 0, 0] },
  lean: { torso: [0.6, 0, 0], head: [0.3, 0, 0], shL: [-1, 0, 0], shR: [-1, 0, 0], elL: [-0.5, 0, 0], elR: [-0.5, 0, 0] },
  lie: { shL: [0, 0, 0.1], shR: [0, 0, -0.1] },
  wave: { shR: [-2.6, 0, -0.3], elR: [-0.4, 0, 0] }
};

// src/hunter.js
import * as THREE9 from "three";
var V = (x, y, z) => new THREE9.Vector3(x, y, z);
var NODES = {
  K1: [3.9, 1.6],
  K2: [3, 4.3],
  KL: [5, 2.5],
  KH: [3, 5],
  L1: [6.3, 2.2],
  L2: [7.6, 1],
  L3: [10, 0.8],
  L4: [12.2, 1],
  L5: [9.6, 4.1],
  L6: [7.9, 3.9],
  LH: [9.5, 5],
  H0: [0.7, 6],
  H1: [2, 6],
  H2: [3, 6],
  H3: [6.5, 6],
  H4: [9.5, 6],
  H5: [11.5, 6],
  H6: [13, 6],
  Bd: [2, 7],
  B1: [2, 8.6],
  B2: [2.5, 10.4],
  Cd: [6.5, 7],
  C1: [6.5, 8.3],
  C2: [6.6, 10.4],
  Pd: [11.5, 7],
  P1: [11, 8.2],
  P2: [10.6, 10.6],
  Nd: [0, 6],
  N1: [-1.2, 6],
  N2: [-2.2, 5.6]
};
var EDGES = [
  "K1-K2",
  "K1-KL",
  "K2-KH",
  "KH-H2",
  "KL-L1",
  "L1-L2",
  "L2-L3",
  "L3-L4",
  "L1-L6",
  "L6-L5",
  "L3-L5",
  "L5-LH",
  "LH-H4",
  "H0-H1",
  "H1-H2",
  "H2-H3",
  "H3-H4",
  "H4-H5",
  "H5-H6",
  "H1-Bd",
  "Bd-B1",
  "B1-B2",
  "H3-Cd",
  "Cd-C1",
  "C1-C2",
  "H5-Pd",
  "Pd-P1",
  "P1-P2",
  "H0-Nd",
  "Nd-N1",
  "N1-N2"
];
var Hunter = class {
  constructor(game2, story) {
    this.g = game2;
    this.st = story;
    this.s = game2.sound;
    this.h = game2.house;
    this.adj = {};
    for (const k in NODES) this.adj[k] = [];
    for (const e of EDGES) {
      const [a, b] = e.split("-");
      this.adj[a].push(b);
      this.adj[b].push(a);
    }
    this.state = "off";
    this.path = [];
    this.t = 0;
    this.fig = makeFigure({ h: 1.2, kind: "other", child: true });
    this.fig.opacity = 1;
    this.fig.targetOpacity = 1;
    this.fig.root.visible = false;
    this.fig.update(0, 0);
    this.fig.root.traverse((o) => {
      if (o.isMesh) o.frustumCulled = false;
    });
    const bone = (n) => this.fig.root.getObjectByName(n);
    const net = {};
    for (const sd of ["Left", "Right"]) {
      net[sd + "Arm"] = [0.8, 1.3, 0.8];
      net[sd + "ForeArm"] = [0.78, 1.55, 0.78];
      net[sd + "Hand"] = [0.85, 1.5, 0.85];
      for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) for (let k = 1; k <= 3; k++) net[`${sd}Hand${f}${k}`] = [0.8, k === 3 ? 1.9 : 1.5, 0.8];
      net[sd + "UpLeg"] = [0.82, 1.15, 0.82];
      net[sd + "Leg"] = [0.78, 1.25, 0.78];
      net[sd + "Foot"] = [0.9, 1, 1.1];
    }
    net.Spine = [0.86, 1.08, 0.8];
    net.Spine1 = [0.84, 1.12, 0.78];
    net.Spine2 = [0.86, 1.12, 0.8];
    net.Neck = [0.8, 1.6, 0.8];
    net.Head = [0.95, 1.06, 1];
    this.fig.root.traverse((b) => {
      if (!b.isBone) return;
      const want = net[b.name] || null;
      const par = b.parent && b.parent.isBone ? b.parent.userData.net || [1, 1, 1] : [1, 1, 1];
      const w = want || par;
      b.userData.net = w;
      b.scale.set(w[0] / par[0], w[1] / par[1], w[2] / par[2]);
    });
    this.ground = ["LeftHand", "RightHand", "LeftLeg", "RightLeg", "LeftToeBase", "RightToeBase", "LeftFoot", "RightFoot"].map(bone).filter(Boolean);
    this.crawl = 0;
    game2.scene.add(this.fig.root);
    this.makeTraces(game2.scene);
    this.pos = V(0, 0, 0);
    this.dir = 0;
    this.speed = 0;
    this.walkT = 0;
    this.stepT = 0;
    this.lastSeen = -99;
    this.lastKnown = null;
    this.seenHide = false;
    this.active = false;
    this.quietT = 0;
  }
  // ---------------------------------------------------------------- graph helpers
  nodePos(k) {
    const n = NODES[k];
    return V(n[0], 0, n[1]);
  }
  usable(a, b) {
    if ((a === "Nd" || b === "Nd") && this.h.refs.nurseryDoor.locked) return false;
    return true;
  }
  nearest(p, visible = false) {
    let best = null, bd = 1e9;
    for (const k in NODES) {
      if (k.startsWith("N") && this.h.refs.nurseryDoor.locked) continue;
      const n = NODES[k];
      const d = (n[0] - p.x) ** 2 + (n[1] - p.z) ** 2;
      if (d < bd && (!visible || !this.blocked(p.x, p.z, n[0], n[1]))) {
        bd = d;
        best = k;
      }
    }
    return best || "H3";
  }
  route(from, to) {
    const prev = { [from]: null }, q = [from];
    while (q.length) {
      const c = q.shift();
      if (c === to) break;
      for (const n of this.adj[c]) if (!(n in prev) && this.usable(c, n)) {
        prev[n] = c;
        q.push(n);
      }
    }
    if (!(to in prev)) return [];
    const out = [];
    for (let c = to; c; c = prev[c]) out.unshift(c);
    return out;
  }
  // does a wall or closed door lie between two points?
  blocked(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const c of this.h.colliders) {
      if (!c.on || (c.lv || 0) !== 0) continue;
      let t0 = 0, t1 = 1;
      for (const [p, d, lo, hi] of [[ax, dx, c.x0, c.x1], [az, dz, c.z0, c.z1]]) {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) {
            t0 = 2;
            break;
          }
          continue;
        }
        let a = (lo - p) / d, b = (hi - p) / d;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
        if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < 1 && t1 > 0) return true;
    }
    return false;
  }
  // ---------------------------------------------------------------- control
  place(k) {
    const p = this.nodePos(k);
    this.pos.copy(p);
    this.node = k;
    this.path = [];
    this.fig.root.position.copy(p);
    this.fig.root.visible = true;
  }
  // start (or restart) a round: it counts somewhere you can hear, then looks
  async begin(fromNode) {
    const g = this.g;
    this.active = true;
    this.state = "counting";
    this.fig.root.visible = false;
    const far = fromNode || this.farNode();
    this.place(far);
    this.fig.root.visible = false;
    const p = this.nodePos(far).setY(1);
    const nums = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    g.say(`<i>A child's voice, somewhere in the house:</i> "...${nums.slice(0, 3).join("... ")}..."`, 4);
    for (let i = 0; i < nums.length; i++) {
      if (!this.active) return;
      const d = this.s.voice(nums[i], { key: "H:" + nums[i], f0: 300, whisper: i % 3 === 2, pos: p, vol: 0.14 }) || 0;
      await g.wait(Math.max(1, d + 0.15));
    }
    if (!this.active) return;
    g.say('"...twenty-eight... twenty-nine... thirty."', 3);
    await g.wait(1.6);
    this.s.voice("ready or not", { key: "H:ready or not", f0: 320, pos: p, vol: 0.2 });
    g.say('"Ready or not... here I come."', 3);
    await g.wait(1.2);
    if (!this.active) return;
    this.fig.root.visible = true;
    this.state = "patrol";
    this.roundT = 75 + Math.random() * 40;
    this.pickPatrol();
  }
  stop() {
    this.active = false;
    this.state = "off";
    this.fig.root.visible = false;
  }
  pause(on) {
    this.paused = on;
    if (on) this.fig.root.visible = false;
    else if (this.active && this.state !== "counting" && this.state !== "quiet") this.fig.root.visible = true;
  }
  farNode() {
    const gp = this.g.pos;
    const ks = Object.keys(NODES).filter((k) => !k.startsWith("N") && !k.endsWith("d") && !["KH", "LH", "KL"].includes(k));
    ks.sort((a, b) => this.nodePos(b).distanceToSquared(gp) - this.nodePos(a).distanceToSquared(gp));
    return ks[Math.random() * 4 | 0];
  }
  pickPatrol() {
    const g = this.g;
    const ks = Object.keys(NODES).filter((k) => !k.endsWith("d") && this.nearest(this.pos) !== k);
    let target;
    if (g.level === 0 && !g.outdoors && Math.random() < 0.55) target = this.nearest(g.pos);
    else target = ks[Math.random() * ks.length | 0];
    this.goTo(target);
  }
  goTo(k) {
    this.path = this.route(this.nearest(this.pos), k).map((n) => this.nodePos(n));
    this.goal = k;
  }
  // ---------------------------------------------------------------- per frame
  canSee() {
    const g = this.g;
    if (g.level !== 0 || g.outdoors || this.state === "counting") return false;
    const pp = g.pos, d = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
    if (g.hidden) return false;
    const range = g.flashOn ? 11 : 4.5;
    if (d > range) return false;
    const fx = Math.sin(this.dir), fz = Math.cos(this.dir), dot = ((pp.x - this.pos.x) * fx + (pp.z - this.pos.z) * fz) / Math.max(d, 1e-3);
    if (d > 1.6 && dot < 0.35 && !(g.flashOn && dot > -0.2 && d < 5)) return false;
    return !this.blocked(this.pos.x, this.pos.z, pp.x, pp.z);
  }
  canHear() {
    const g = this.g;
    if (g.level !== 0 || g.hidden) return false;
    const d = Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z);
    return g.running && d < 8 || g.bobAmt > 0.3 && d < 2.8;
  }
  update(dt) {
    const g = this.g;
    if (!this.active || this.paused || g.busy && !this.catching) return;
    if (this.state === "counting" || this.catching) return;
    this.t += dt;
    if (this.state === "quiet") {
      this.quietT -= dt;
      if (this.quietT <= 0) this.begin();
      return;
    }
    const sees = this.canSee();
    if (sees) {
      if (this.state !== "chase") {
        this.s.sting(0.25);
        this.s.shriek(this.pos.clone().setY(1.2), 0.35);
        g.flicker = 0.3;
        this.s.voice("found you", { key: "H:found you", f0: 320, whisper: true, pos: this.pos.clone().setY(1), vol: 0.18 });
      }
      this.state = "chase";
      this.lastSeen = this.t;
      this.lastKnown = g.pos.clone();
    } else if (this.state !== "chase" && this.canHear()) {
      this.state = "investigate";
      this.lastKnown = g.pos.clone();
      this.goTo(this.nearest(this.lastKnown, true));
    }
    if (g.hidden && this.t - this.lastSeen < 1.6 && this.state === "chase") {
      this.seenHide = g.hidden;
    }
    let target = null, speed = 0.85;
    if (this.state === "chase") {
      speed = 2.05;
      if (this.seenHide && g.hidden === this.seenHide) {
        target = this.seenHide.reach;
        if (this.pos.distanceTo(target) < 0.35) return this.catchPlayer(true);
      } else if (sees) target = g.pos;
      else if (this.t - this.lastSeen < 3.5) {
        if (!this.path.length) this.goTo(this.nearest(this.lastKnown, true));
        target = this.path[0] || this.lastKnown;
        if (!this.blocked(this.pos.x, this.pos.z, this.lastKnown.x, this.lastKnown.z)) target = this.lastKnown;
      } else {
        this.state = "search";
        this.searchT = 7;
        this.goTo(this.nearest(this.lastKnown));
      }
      if (!g.hidden && Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z) < 0.72) return this.catchPlayer(false);
    }
    if (this.state === "search") {
      speed = 1.2;
      this.searchT -= dt;
      if (!this.path.length) {
        if (this.searchT <= 0) {
          this.state = "patrol";
          this.pickPatrol();
        } else this.goTo(Object.keys(NODES).filter((k) => this.adj[this.nearest(this.pos)].includes(k))[0] || "H3");
      }
    }
    if (this.state === "investigate") {
      speed = 1.25;
      if (!this.path.length) {
        this.state = "search";
        this.searchT = 4;
      }
    }
    if (this.state === "patrol") {
      this.roundT -= dt;
      if (this.roundT <= 0 && !this.inView()) {
        this.state = "quiet";
        this.quietT = 30 + Math.random() * 25;
        this.fig.root.visible = false;
        return;
      }
      if (!this.path.length) {
        this.pauseT = (this.pauseT ?? 0) - dt;
        if (this.pauseT <= 0) {
          this.pauseT = 1.5 + Math.random() * 3;
          this.pickPatrol();
        }
      }
    }
    if (!target && this.path.length) target = this.path[0];
    if (target) {
      const dx = target.x - this.pos.x, dz = target.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.12 && target === this.path[0]) this.path.shift();
      else if (d > 0.01) {
        const step = Math.min(d, speed * dt);
        let nx = this.pos.x + dx / d * step, nz = this.pos.z + dz / d * step;
        if (this.state === "chase" && target === g.pos) [nx, nz] = g.collide(nx, nz, 0.2, 0);
        this.pos.x = nx;
        this.pos.z = nz;
        let want = Math.atan2(dx, dz), da = want - this.dir;
        while (da > Math.PI) da -= Math.PI * 2;
        while (da < -Math.PI) da += Math.PI * 2;
        this.dir += da * (1 - Math.exp(-dt * (this.state === "chase" ? 10 : 4)));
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
      if (Math.hypot(d.pos.x - this.pos.x, d.pos.z - this.pos.z) < 0.9) {
        d.slam = this.state === "chase";
        d.target = 1;
        this.s.door(d.pos, true);
      }
    }
  }
  animate(dt) {
    const f = this.fig, r = f.root, J = f.J, chase = this.state === "chase", g = this.g;
    r.position.set(this.pos.x, 0, this.pos.z);
    r.rotation.y = this.dir;
    f.jawOpen = chase ? 1 + Math.sin(this.t * 1.3) * 0.25 : 0.3 + Math.sin(this.t * 0.4) * 0.1;
    const vis = r.visible;
    f.update(dt, this.t);
    r.visible = vis;
    if (f.P && f.P.eyeM && !this.catching) {
      const dx = g.pos.x - this.pos.x, dz = g.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, facing = (dx * Math.sin(this.dir) + dz * Math.cos(this.dir)) / d;
      f.P.eyeM.emissiveIntensity = g.flashOn && d < 14 ? Math.max(0, facing) ** 3 * 2.2 : 0.08;
    }
    this.walkT += dt * (2.5 + this.speed * (chase ? 5.5 : 4.2));
    this.traces(dt);
    this.sounds(dt);
    this.crawl += ((chase && this.speed > 0 ? 1 : 0) - this.crawl) * Math.min(1, dt * 5);
    this.holdT = (this.holdT ?? 0) - dt;
    if (this.holdT <= 0 && Math.random() < dt * (chase ? 2.2 : this.dist < 6 ? 0.8 : 0.2)) this.holdT = 0.07 + Math.random() * 0.16;
    if (this.holdT > 0 && this.posed) {
      for (const j in this.posed) J[j].rotation.copy(this.posed[j]);
      this.groundIt();
      return this.steps(dt);
    }
    const c = this.crawl, k = this.speed / 2.05, mv = this.speed > 0 ? 1 : 0, ph = this.walkT;
    const sw = Math.sin(ph) * (0.25 + k * 0.3) * mv;
    const up = {
      hips: [0, sw * 0.1, 0.06 + Math.sin(ph) * 0.05 * mv],
      torso: [0.14, 0, -0.06],
      hpL: [sw, 0, 0],
      hpR: [-sw * 0.45, 0, 0.04],
      knL: [Math.max(0, -sw) * 1.1, 0, 0],
      knR: [Math.max(0, sw) * 0.25, 0, 0],
      shL: [-sw * 0.2, 0, 0.05],
      shR: [sw * 0.15, 0, -0.05],
      elL: [-0.05, 0, 0],
      elR: [-0.05, 0, 0],
      neck: [0.25, 0, 0.15],
      head: [0.05, 0, 0.62]
    };
    const A = 1.3, cs = Math.sin(ph) * 0.42 * mv, cc = Math.cos(ph) * mv;
    const dn = {
      hips: [A, 0, Math.sin(ph) * 0.07],
      torso: [0.1, Math.sin(ph) * 0.1, 0],
      hpL: [-A - 0.6 + cs, 0, 0.55],
      hpR: [-A - 0.6 - cs, 0, -0.55],
      knL: [1.2 + Math.max(0, cc) * 0.5, 0, 0],
      knR: [1.2 + Math.max(0, -cc) * 0.5, 0, 0],
      shL: [-A - 0.25 - cs * 1.1, 0, 0.75],
      shR: [-A - 0.25 + cs * 1.1, 0, -0.75],
      elL: [-0.9 - Math.max(0, -cc) * 0.5, 0, 0],
      elR: [-0.9 - Math.max(0, cc) * 0.5, 0, 0],
      neck: [-0.95, 0, 0.1],
      head: [-1, 0, 0.3]
    };
    for (const j in up) {
      const u = up[j], d = dn[j];
      J[j].rotation.set(u[0] + (d[0] - u[0]) * c, u[1] + (d[1] - u[1]) * c, u[2] + (d[2] - u[2]) * c);
    }
    this.twitch = (this.twitch ?? 0) - dt;
    if (this.twitch <= 0) {
      this.twitch = 1.2 + Math.random() * 3;
      this.tw = 0.2;
      this.twTo = Math.random() < 0.5 ? -0.6 : Math.random() < 0.5 ? 0 : 1.2;
      this.twY = (Math.random() - 0.5) * 1.4;
    }
    this.tw = Math.max(0, (this.tw ?? 0) - dt);
    if (this.tw > 0) {
      J.head.rotation.z = this.twTo;
      J.head.rotation.y = this.twY;
    }
    this.posed = this.posed || {};
    for (const j in J) (this.posed[j] = this.posed[j] || new THREE9.Euler()).copy(J[j].rotation);
    this.groundIt();
    this.steps(dt);
  }
  // whatever pose it is in, its lowest hand, knee or foot rests on the floor
  groundIt() {
    const body = this.fig.body;
    if (!body || !this.ground.length) return;
    body.position.y = 0;
    this.fig.root.updateMatrixWorld(true);
    let lo = 1e9;
    const v = new THREE9.Vector3();
    for (const b of this.ground) {
      b.getWorldPosition(v);
      lo = Math.min(lo, v.y);
    }
    body.position.y = -(lo - this.fig.root.position.y) + 0.025 + (this.crawl > 0.5 ? 0.03 : 0);
  }
  // a wet clicking in its throat when it is close, and a hiss when it sees you
  sounds(dt) {
  }
  steps(dt) {
    if (this.speed <= 0) return;
    this.stepT -= dt;
    if (this.stepT <= 0) {
      this.stepT = Math.PI / (2.5 + this.speed * 4.2);
      this.foot = -(this.foot || 1);
      const surf = this.h.surfaceAt(this.pos.x, this.pos.z);
      this.s.footstep(surf === "tile" ? "tile" : "rug", this.pos.clone().setY(0.1), this.state === "chase" ? 0.6 : 0.35);
      if (surf !== "grass") this.footprint(this.foot);
    }
  }
  // ---------------------------------------------------------------- what it leaves behind
  // wet footprints that slowly dry, and water dripping off its hem and hair
  makeTraces(scene) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const x = c.getContext("2d");
    const blob = (px, py, rx, ry, a) => {
      const gr = x.createRadialGradient(px, py, 0, px, py, Math.max(rx, ry));
      gr.addColorStop(0, `rgba(255,255,255,${a})`);
      gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.7})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      x.save();
      x.translate(px, py);
      x.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
      x.translate(-px, -py);
      x.fillStyle = gr;
      x.beginPath();
      x.arc(px, py, Math.max(rx, ry), 0, 6.283);
      x.fill();
      x.restore();
    };
    blob(30, 98, 13, 20, 0.9);
    blob(34, 62, 15, 22, 0.75);
    blob(24, 76, 8, 12, 0.5);
    [[24, 30, 6], [33, 27, 4.5], [40, 29, 4], [46, 33, 3.5], [51, 38, 3]].forEach(([tx, ty, r]) => blob(tx, ty, r, r * 1.2, 0.9));
    const tex2 = new THREE9.CanvasTexture(c);
    const geo = new THREE9.PlaneGeometry(0.11, 0.22);
    geo.rotateX(-Math.PI / 2);
    this.prints = [];
    for (let i = 0; i < 40; i++) {
      const m = new THREE9.Mesh(geo, new THREE9.MeshStandardMaterial({ color: 789e3, alphaMap: tex2, transparent: true, opacity: 0, roughness: 0.12, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.visible = false;
      m.renderOrder = -1;
      m.userData.age = 99;
      scene.add(m);
      this.prints.push(m);
    }
    this.printI = 0;
    const N = 18, pos = new Float32Array(N * 3);
    this.dripV = new Float32Array(N);
    this.dripG = new THREE9.BufferGeometry();
    this.dripG.setAttribute("position", new THREE9.BufferAttribute(pos, 3));
    this.drips = new THREE9.Points(this.dripG, new THREE9.PointsMaterial({ color: 11056316, size: 0.012, transparent: true, opacity: 0.75, depthWrite: false }));
    this.drips.frustumCulled = false;
    scene.add(this.drips);
  }
  footprint(side) {
    const m = this.prints[this.printI++ % this.prints.length], fx = Math.cos(this.dir), fz = -Math.sin(this.dir);
    m.position.set(this.pos.x + fx * side * 0.07, 8e-3, this.pos.z + fz * side * 0.07);
    m.rotation.y = this.dir + Math.PI + (Math.random() - 0.5) * 0.15;
    m.scale.x = -side;
    m.userData.age = 0;
    m.visible = true;
  }
  traces(dt) {
    for (const m of this.prints) if (m.visible) {
      const a = m.userData.age += dt;
      m.material.opacity = 0.62 * Math.min(1, a * 4) * Math.max(0, 1 - a / 40);
      if (a > 40) m.visible = false;
    }
    const p = this.dripG.attributes.position, v = this.dripV, on = this.fig.root.visible;
    this.drips.visible = on;
    for (let i = 0; i < v.length; i++) {
      let y = p.getY(i);
      if (y <= 5e-3) {
        if (!on || Math.random() > dt * 4) {
          p.setY(i, 0);
          continue;
        }
        const hair = Math.random() < 0.4, a = Math.random() * 6.283, r = hair ? 0.1 : 0.16;
        p.setXYZ(i, this.pos.x + Math.cos(a) * r, hair ? 0.75 + Math.random() * 0.2 : 0.35 + Math.random() * 0.12, this.pos.z + Math.sin(a) * r);
        v[i] = 0;
        if (this.dist < 3.5 && Math.random() < 0.3) this.s.drip();
        continue;
      }
      v[i] += 9.8 * dt;
      y -= v[i] * dt;
      p.setY(i, Math.max(1e-3, y));
    }
    p.needsUpdate = true;
  }
  // what being near it does to you
  nearby(dt) {
    const g = this.g, d = g.level === 0 ? Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z) : 99;
    this.dist = d;
    this.hbT = (this.hbT ?? 0) - dt;
    if (d < 7 && this.hbT <= 0) {
      this.hbT = 0.45 + d * 0.12;
      this.s.heartbeat(0.25 + (7 - d) * 0.06);
    }
    if (d < 5 && Math.random() < dt * 0.8) g.flicker = 0.08 + Math.random() * 0.15;
    this.giggleT = (this.giggleT ?? 6) - dt;
    if (this.giggleT <= 0) {
      this.giggleT = 9 + Math.random() * 12;
      if (d < 12) {
        const ph = ["hee hee", "where are you", g.name, "la la la la"][Math.random() * 4 | 0];
        this.s.voice(ph, { key: "H:" + ph, who: "Hunter", f0: 310, whisper: Math.random() < 0.5, pos: this.pos.clone().setY(1), vol: 0.12 });
      }
    }
    this.s.setDread(Math.max(this.st.dread || 0.3, d < 10 ? 1 - d / 12 : 0));
  }
  // ---------------------------------------------------------------- caught
  async catchPlayer(fromHide) {
    const g = this.g;
    if (this.catching) return;
    this.catching = true;
    g.busy = true;
    g.lockMove = true;
    g.lockLook = true;
    const f = this.fig, J = f.J, V3 = THREE9.Vector3;
    const cp = g.camera.position.clone(), fwd = new V3(0, 0, -1).applyQuaternion(g.camera.quaternion);
    fwd.y = 0;
    fwd.normalize();
    const end = fromHide && g.hidden ? new V3(g.hidden.reach.x, 0, g.hidden.reach.z) : new V3(cp.x + fwd.x * 0.52, 0, cp.z + fwd.z * 0.52);
    const dir = new V3(end.x - cp.x, 0, end.z - cp.z);
    const dist = dir.length() || 0.52;
    dir.divideScalar(dist);
    const start2 = new V3(cp.x + dir.x * (dist + 1.3), 0, cp.z + dir.z * (dist + 1.3));
    g.yaw = Math.atan2(-dir.x, -dir.z);
    g.pitch = -0.06;
    g.flashOn = false;
    f.root.visible = false;
    this.s.heartbeat(1);
    this.s.voice("hee hee", { key: "H:hee hee", f0: 330, whisper: true, pos: cp.clone().add(new V3(-dir.z * 0.4, 0, dir.x * 0.4)), vol: 0.16 });
    await g.wait(0.55);
    this.crawl = 0;
    f.body.position.y = 0;
    f.root.visible = true;
    J.hips.rotation.set(0, 0, 0);
    J.head.rotation.set(-0.4, 0, 0.28);
    J.neck.rotation.set(0.05, 0, 0.1);
    J.torso.rotation.set(0.32, 0, 0);
    J.shL.rotation.set(-1.35, 0, 1.5);
    J.shR.rotation.set(-1.35, 0, -1.5);
    J.elL.rotation.set(-0.3, 0, 0);
    J.elR.rotation.set(-0.3, 0, 0);
    J.hpL.rotation.set(0, 0, 0);
    J.hpR.rotation.set(0, 0, 0);
    J.knL.rotation.set(0, 0, 0);
    J.knR.rotation.set(0, 0, 0);
    f.setJaw(1.7);
    f.jawOpen = 1.7;
    this.drips.visible = false;
    if (f.P && f.P.eyeM) f.P.eyeM.emissiveIntensity = 0.5;
    const face = f.P && f.P.skin.userData.face;
    if (face) {
      face.rage.value = 1;
      face.rs.value = f.P.root.getWorldScale(new V3()).x;
    }
    if (f.P && f.P.eyes) for (const e of f.P.eyes) e.scale.setScalar(1.12);
    const eyeMap = f.P && f.P.eyeM.map;
    if (f.P && f.P.deadEye) {
      f.P.eyeM.map = f.P.deadEye;
      f.P.eyeM.emissiveIntensity = 0;
    }
    if (f.P && f.P.strands) f.P.strands.visible = true;
    const sk = f.P && f.P.skin, skWas = sk && [sk.roughness, sk.clearcoat, sk.clearcoatRoughness, sk.sheen], envWas = f.P && f.P.eyeM.envMapIntensity;
    if (sk) {
      sk.roughness = 0.68;
      sk.clearcoat = 0.04;
      sk.clearcoatRoughness = 0.5;
      sk.sheen = 0.12;
    }
    const eyeR = f.P && f.P.eyeM.roughness, eyeC = f.P && f.P.eyeM.color.clone();
    if (f.P) {
      f.P.eyeM.envMapIntensity = 0.05;
      f.P.eyeM.roughness = 0.7;
      f.P.eyeM.color.multiplyScalar(0.85);
      f.P.eyeM.specularIntensity = 0;
      f.P.eyeM.clearcoat = 0.3;
    }
    if (face) face.flow.value = 0;
    if (f.P && f.P.drool) {
      f.P.drool.group.visible = true;
      f.P.drool.update(1.7);
    }
    const eyeQ = f.P ? f.P.eyes.map((e) => e.quaternion.clone()) : [];
    const camW = new V3();
    const shrs = f.P ? f.P.mats.filter((m) => m.userData && m.userData.gore) : [], shrC = shrs.map((m) => m.color.clone());
    for (const m of shrs) {
      m.userData.gore.value = 1;
      m.color.multiplyScalar(0.42);
    }
    const fangC = f.P && f.P.fangs && f.P.fangs.mat.color.getHex();
    if (fangC) f.P.fangs.mat.color.setHex(9859167);
    f.root.position.copy(start2);
    f.root.rotation.y = Math.atan2(-dir.x, -dir.z);
    f.root.updateMatrixWorld(true);
    {
      const v = new V3();
      J.head.getWorldPosition(v);
      f.root.position.y = (g.camOverride ? g.camOverride.pos.y : g.floorY + 1.62) - v.y - 0.06 + f.root.position.y;
    }
    const y0 = f.root.position.y;
    if (face && f.P.fangs) {
      f.root.updateMatrixWorld(true);
      const eW = f.P.eyes.map((e) => e.getWorldPosition(new V3())), mW = f.P.fangs.up.getWorldPosition(new V3());
      const aw = eW[1].clone().sub(eW[0]).normalize(), bw = eW[0].clone().add(eW[1]).multiplyScalar(0.5).sub(mW);
      bw.addScaledVector(aw, -bw.dot(aw)).normalize();
      const al = -aw.y, be = -bw.y, ar = face.eR.value.clone().sub(face.eL.value).normalize(), br = face.eL.value.clone().add(face.eR.value).multiplyScalar(0.5).sub(face.mo.value);
      br.addScaledVector(ar, -br.dot(ar)).normalize();
      const gr = ar.multiplyScalar(al).add(br.multiplyScalar(be));
      face.gdir.value.set(gr.x, gr.y).normalize();
    }
    g.flashOn = true;
    g.flashPower = 0.3;
    g.G.scare.value = 1;
    g.G.distort.value = 1;
    g.G.flash.value = 0.45;
    g.shake = 0.9;
    this.s.impact();
    this.s.sting(1.2);
    this.s.shriek(cp, 1);
    this.s.voice("found you", { key: "H:found you", f0: 330, pos: cp, vol: 0.22 });
    const fl = { pos: new V3(cp.x + dir.x * 0.12 - dir.z * 0.13, cp.y - 0.06, cp.z + dir.z * 0.12 + dir.x * 0.13), i: 0.5 };
    g.faceLight = fl;
    g.bounce.color.setHex(15920870);
    g.bounce.distance = 2;
    let t = 0;
    this._lurched = false;
    const upd = (dt) => {
      t += dt;
      const k = Math.min(1, t / 0.16), e = 1 - (1 - k) ** 3;
      const lk = t < 0.62 ? 0 : Math.min(1, (t - 0.62) / 0.06), lurch = lk * (1 - Math.max(0, t - 0.75) * 0.6);
      if (lk > 0 && !this._lurched) {
        this._lurched = true;
        this.s.impact();
        g.G.flash.value = 0.3;
        g.G.distort.value = 0.8;
      }
      f.root.position.set(start2.x + (end.x - start2.x) * e - dir.x * 0.1 * lurch, y0, start2.z + (end.z - start2.z) * e - dir.z * 0.1 * lurch);
      g.fovKick = 16 * e + 5 * lurch;
      g.G.flash.value = Math.max(0, 0.45 - t * 5, this._lurched ? 0.3 - (t - 0.62) * 4 : 0);
      g.G.distort.value = Math.max(0.25, 1 - t * 4, this._lurched ? 0.8 - (t - 0.62) * 4 : 0);
      if (Math.random() < dt * 22) J.head.rotation.set(-0.4 + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.25, 0.28 + (Math.random() - 0.5) * 0.4);
      const jw = 1.5 + Math.abs(Math.sin(t * 31)) * 0.25 + (Math.random() - 0.5) * 0.1;
      f.setJaw(jw);
      if (f.P && f.P.drool) f.P.drool.update(jw);
      if (face) face.flow.value = Math.min(1, t / 1.1);
      if (f.P) {
        g.camera.getWorldPosition(camW);
        for (const e2 of f.P.eyes) e2.lookAt(camW);
      }
      const dark = Math.random() < 0.14;
      g.flashPower = dark ? 0.04 : 0.2 + Math.random() * 0.1;
      fl.i = dark ? 0.04 : 0.42 + Math.random() * 0.18;
      const cl = Math.sin(t * 23) * 0.12;
      J.elL.rotation.x = -0.3 + cl;
      J.elR.rotation.x = -0.3 - cl;
      g.shake = Math.max(0.3, 0.9 - t * 1, lk > 0 ? 0.85 - (t - 0.62) * 1.5 : 0);
    };
    g.updaters.push(upd);
    await g.wait(1.15);
    g.updaters.splice(g.updaters.indexOf(upd), 1);
    g.G.flash.value = 0;
    g.G.fade.value = 1;
    this.s.silence(2.5);
    g.G.distort.value = 0;
    g.G.scare.value = 0;
    g.shake = 0;
    g.fovKick = 0;
    g.flashPower = 1;
    g.faceLight = null;
    g.bounce.color.setHex(16771276);
    g.bounce.distance = 5;
    if (face) face.rage.value = 0;
    if (sk) [sk.roughness, sk.clearcoat, sk.clearcoatRoughness, sk.sheen] = skWas;
    if (f.P) {
      f.P.eyeM.envMapIntensity = envWas;
      f.P.eyeM.roughness = eyeR;
      f.P.eyeM.color.copy(eyeC);
      f.P.eyeM.specularIntensity = 1;
      f.P.eyeM.clearcoat = 1;
    }
    if (f.P && f.P.eyes) for (const e of f.P.eyes) e.scale.setScalar(1);
    if (fangC) f.P.fangs.mat.color.setHex(fangC);
    if (f.P && f.P.deadEye) f.P.eyeM.map = eyeMap;
    if (f.P && f.P.strands) f.P.strands.visible = false;
    shrs.forEach((m, i) => {
      m.userData.gore.value = 0;
      m.color.copy(shrC[i]);
    });
    if (face) face.flow.value = 1;
    if (f.P && f.P.drool) f.P.drool.group.visible = false;
    if (f.P) f.P.eyes.forEach((e, i) => e.quaternion.copy(eyeQ[i]));
    g.flashOn = true;
    this.fig.root.visible = false;
    g.caught++;
    await g.wait(2.2);
    this.state = "counting";
    this.path = [];
    this.catching = false;
    this.seenHide = false;
    g.lockLook = false;
    this.st.caught(g.caught);
  }
};

// src/story.js
var $ = (id) => document.getElementById(id);
var V2 = (x, y, z) => new THREE10.Vector3(x, y, z);
var CODE = "0317";
var DIARY = [
  { at: [1.25, 0.906, 0.36], rot: 0.3, text: `<p><i>March 17.</i></p><p>Ellis. Six pounds, two ounces. He never opened his eyes.</p><p>They let me hold him for an hour. I counted his fingers four times. I wanted to be sure I would remember.</p>` },
  { at: [4.9, LEVEL_Y["-1"] + 0.906, 0.55], rot: -0.4, text: `<p>Frank buried him under the oak at the bottom of the garden. The hospital wanted to take him and I would not let them.</p><p>Frank made a cross out of two sticks. He couldn't bring himself to write the whole name.</p>` },
  { at: [6.3, LEVEL_Y["1"] + 5e-3, 7.05], rot: 1.2, text: `<p>I hear him at night. Crying in the little room.</p><p>Frank says it is the pipes. Frank locked the door and hid the key somewhere I can't reach. As if I'd ever stop looking.</p>` },
  { at: [15.2, 0.906, -12.6], rot: 0.15, text: `<p>We have {name} now. A good baby. A quiet baby.</p><p>But not mine. Not the way Ellis was mine. Is that a wicked thing to write down?</p>` },
  { at: [13.6, 0.556, 10.08], rot: -0.2, text: `<p>Ellis is walking now. Nobody else can see him. He follows {name} from room to room.</p><p>He wants {name}'s things. {name}'s bed. {name}'s name.</p><p>He says there was only ever supposed to be one of them.</p>` },
  { at: [-2.1, 0.456, 4.55], rot: 0.5, text: `<p>If I forget {name}, Ellis can stay.</p><p>I am trying so hard to forget. Every day a little more. It is easier than I thought it would be.</p><p>Forgive me.</p>` }
];
var Story = class {
  constructor(game2) {
    this.g = game2;
    this.h = game2.house;
    this.s = game2.sound;
    this.R = game2.house.refs;
    this.st = game2.state;
    Object.assign(this.st, { mem: {}, noteRead: false, hasKey: false, phase: "arrive", pages: [], items: {} });
    this.figs = [];
    this.h.past.forEach((o) => o.visible = false);
    game2.updaters.push((dt, t) => this.figs.forEach((f) => f.update(dt, t)));
    this.hintT = 0;
    this.hunter = new Hunter(game2, this);
    game2.updaters.push((dt) => this.hunter.update(dt));
    this.dread = 0.2;
    this.wire();
  }
  // ---------------------------------------------------------------- props
  wire() {
    const g = this.g, h = this.h, R = this.R, st = this.st, N = () => g.name;
    const free = () => !g.busy && this.hunter.state !== "chase";
    const hit = (w, hh, d, x, y, z) => {
      const m = new THREE10.Mesh(new THREE10.BoxGeometry(w, hh, d), new THREE10.MeshBasicMaterial({ visible: false }));
      m.position.set(x, y, z);
      g.scene.add(m);
      return m;
    };
    h.interact(R.note, { prompt: () => "Read the note", act: () => this.readNote() });
    h.interact(R.heightMarks, { prompt: () => st.mem.marks ? "Pencil marks" : "Look at the pencil marks", act: () => st.mem.marks ? g.say("Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.") : this.memMarks(), enabled: free });
    h.interact(R.photo, { prompt: () => st.mem.photo ? "The photograph" : "Pick up the photograph", act: () => st.mem.photo ? g.say("Two children in the photo. One face has been scratched away with something sharp.") : this.memPhoto(), enabled: free });
    h.interact(R.drawing, { prompt: () => "Look at the drawing", act: () => g.say(`A crayon drawing. MOM. DAD. ${N().toUpperCase()}. And a fourth figure, scribbled over in black so hard the paper tore. Underneath, someone wrote <i>ME</i>.`, 7) });
    h.interact(R.bear, { prompt: () => "Your old bear", act: () => g.say("One eye is missing. The other has been sewn back on, facing the wall.") });
    h.interact(R.scrawl, { prompt: () => "The wall", act: () => g.say(`Your name. Over and over, in red crayon, pressed so hard the wax flaked.`), enabled: () => g.room === "nursery" });
    h.interact(R.calendar, { prompt: () => "The calendar", act: () => g.say("March. The 17th is circled in red, and someone has written a small <i>E.</i> inside the circle. The calendar is twenty-three years old.", 6) });
    const bunkHit = hit(0.9, 0.5, 1.9, R.bunk.x, 0.55, 10);
    h.interact(bunkHit, {
      prompt: () => st.phase === "finale" ? "Hide under the bed" : "Touch the bottom bunk",
      act: () => st.phase === "finale" ? this.finale() : this.memBunk(),
      enabled: () => free() && (st.phase === "finale" || !st.mem.bunk)
    });
    h.interact(R.phone.group, { prompt: () => "Answer the phone", act: () => this.answerPhone(), enabled: () => !!this.ringing });
    h.interact(R.drawer.group, {
      prompt: () => R.drawer.target === 0 ? "Open the drawer" : "Close the drawer",
      act: () => {
        const d = R.drawer;
        if (d.target === 0) {
          d.target = 1;
          if (!this.s.fx("drawer", V2(9.6, 0.6, 10), { vol: 0.9, dur: 1.2 })) this.s.creak(V2(9.6, 0.9, 10), 0.4, 0.4);
          setTimeout(() => g.say("Old receipts. A hospital bracelet, cut off, with no name on it. A red hair ribbon. Not yours."), 500);
        } else {
          d.target = 0;
          this.s.thud(V2(9.6, 0.9, 10), 0.2);
        }
      }
    });
    g.updaters.push((dt) => {
      const d = R.drawer;
      d.open += (d.target - d.open) * (1 - Math.exp(-dt * 6));
      d.group.position.x = 9.56 + d.open * 0.34;
    });
    h.interact(R.rocker.group, { prompt: () => st.mem.rocker ? "Stop the chair" : "Touch the rocking chair", act: () => st.mem.rocker ? this.stopChair() : this.memRocker(), enabled: free });
    g.updaters.push((dt, t) => {
      const r = R.rocker;
      r.rock *= Math.exp(-dt * (r.keep ? 0 : 0.4));
      r.group.rotation.x = Math.sin(t * 2.4) * 0.12 * r.rock;
    });
    h.interact(this.tvMesh(), { prompt: () => "Turn off the TV", act: () => this.tvOff(), enabled: () => R.tv.on });
    g.updaters.push((dt) => {
      if (st.nurseryEntered) R.mobile.rotation.y += dt * 0.25;
    });
    const BD = R.basementDoor;
    h.interact(BD.pivot, { prompt: () => "Go down to the basement", act: () => this.toBasement(), enabled: () => !g.busy });
    h.interact(R.stairs, { prompt: () => "Go back upstairs", act: () => this.fromBasement(), enabled: () => !g.busy });
    h.interact(R.breaker.group, { prompt: () => g.power ? "The main switch" : "Pull the main switch", act: () => this.breaker() });
    h.interact(R.pole, { prompt: () => "Take the hooked pole", act: () => {
      R.pole.visible = false;
      st.items.pole = true;
      this.s.click();
      g.say("A long wooden pole with a brass hook on the end. For the hatch in the hall ceiling.");
      this.items();
      if (st.wantPole) g.objective("Open the attic hatch in the hall ceiling.");
    }, enabled: () => R.pole.visible });
    h.interact(R.workbench, { prompt: () => st.mem.bench ? "The unfinished crib" : "Touch the crib rails", act: () => st.mem.bench ? g.say("Crib rails, sanded smooth and never put together. Somebody started on the little room long before there was a baby to put in it.", 6) : this.memBench(), enabled: free });
    h.interact(R.freezer.hit, { prompt: () => "The freezer", act: () => {
      this.s.fx("freezer", R.freezer.hit.getWorldPosition(new THREE10.Vector3()), { vol: 0.8, dur: 2.2 });
      g.say("It's humming, though the power is off. Inside, only frost. And small handprints on the inside of the lid.", 6);
    } });
    h.interact(R.crawl.hit, { prompt: () => "Look into the crawlspace", act: () => this.crawl() });
    this.makeHatch();
    h.interact(R.atticHatch, { prompt: () => "Climb down the ladder", act: () => this.fromAttic(), enabled: () => !g.busy && g.level === 1 });
    h.interact(R.musicBox.group, { prompt: () => R.musicBox.key.visible ? "Take the key" : "Open the music box", act: () => this.musicBox(), enabled: () => !g.busy });
    h.interact(hit(1.4, 0.6, 0.9, 2.3, LEVEL_Y["1"] + 0.3, 4.45), { prompt: () => st.mem.boxes ? `Boxes marked ${N().toUpperCase()}` : `Open the box marked ${N().toUpperCase()}'S THINGS`, act: () => st.mem.boxes ? g.say("Your winter coat. Your shoes. Your school photos, with the faces cut out.", 5) : this.memBoxes(), enabled: free });
    h.interact(R.dressForm, { prompt: () => "The dress form", act: () => g.say("An old dress form under a dust sheet. It is about the height of a child.") });
    h.interact(R.rockingHorse, { prompt: () => "Rocking horse", act: () => {
      g.say("Its paint is worn away where small hands held the ears. Two sets of handprints.");
      this.s.creak(R.rockingHorse.position.clone().setY(3.3), 0.4, 0.8);
    } });
    h.interact(R.swing.group, { prompt: () => st.mem.swing ? "The swing" : "Touch the swing", act: () => st.mem.swing ? g.say("The ropes are rotten through. It still sways, though there is no wind under the tree.") : this.memSwing(), enabled: free });
    g.updaters.push((dt, t) => {
      R.swing.group.rotation.z = Math.sin(t * 1.3) * (this.swingAmp ?? 0.05);
    });
    h.interact(R.grave.cross, { prompt: () => st.items.shovel && !R.grave.dug ? "Dig" : "A cross made of two sticks", act: () => this.grave() });
    h.interact(hit(1.1, 0.3, 0.8, R.grave.pos.x, 0.1, R.grave.pos.z), { prompt: () => st.items.shovel && !R.grave.dug ? "Dig" : R.grave.dug ? "The hole" : "A small mound of earth", act: () => this.grave() });
    h.interact(R.tin, { prompt: () => "Open the tin", act: () => this.openTin(), enabled: () => R.tin.visible && !st.items.tin });
    h.interact(R.gate, { prompt: () => "Try the gate", act: () => {
      this.s.click(R.gate.position);
      g.say("Padlocked, and rusted solid. The fence is taller than you remember.");
    } });
    h.interact(R.gown, { prompt: () => "The washing line", act: () => g.say("A child's nightgown, pegged out in the rain. It is still warm.") });
    h.interact(R.shovel, { prompt: () => "Take the shovel", act: () => {
      R.shovel.visible = false;
      st.items.shovel = true;
      this.s.click();
      g.say("A rusted shovel. There is dried earth on the blade.");
      this.items();
      g.objective("The mound under the oak.");
    }, enabled: () => R.shovel.visible });
    h.interact(R.teethJar, { prompt: () => "The jar", act: () => g.say("A jar of baby teeth. Far too many for one child.") });
    this.hides = [
      { name: "wardrobe", prompt: "Hide in the wardrobe", box: [0.6, 1.6, 0.5, 12.95, 1, 7.45], cam: V2(13.2, 1.5, 7.35), yaw: Math.PI, out: V2(12, 0, 7.75), reach: V2(12.95, 0, 7.95) },
      { name: "bath", prompt: "Hide in the bath", box: [1.6, 0.6, 0.7, 0.95, 0.5, 11.55], cam: V2(0.95, 0.75, 11.6), yaw: 0.15, out: V2(1.5, 0, 10.6), reach: V2(1.4, 0, 10.85) },
      { name: "bed", prompt: "Crawl under the bed", box: [1.9, 0.4, 1.5, 12.9, 0.2, 8.8], cam: V2(12.4, 0.2, 8.8), yaw: Math.PI / 2, out: V2(11.4, 0, 8.8), reach: V2(11.6, 0, 8.8) },
      { name: "bunk", prompt: "Hide under the bunk", box: [0.9, 0.3, 1.9, R.bunk.x, 0.15, 10], cam: V2(R.bunk.x - 0.05, 0.17, 10.05), yaw: -Math.PI / 2, out: V2(5.6, 0, 10), reach: V2(5.45, 0, 10) }
    ];
    for (const hd of this.hides) {
      const [w, hh, d, x, y, z] = hd.box;
      h.interact(hit(w, hh, d, x, y, z), { prompt: () => hd.prompt, act: () => this.hide(hd), enabled: () => !g.busy && !g.hidden && (hd.name !== "bunk" || st.mem.bunk && st.phase !== "finale") });
    }
    this.pageMeshes = DIARY.map((p, i) => {
      const m = new THREE10.Mesh(new THREE10.PlaneGeometry(0.15, 0.2), label(["", "~~~~~~~~", "~~~~~~", "~~~~~~~~~", "~~~~~"], { w: 150, h: 200, font: "16px Georgia", color: "rgba(40,40,90,.6)", tone: [226, 216, 190] }));
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = p.rot;
      m.position.set(...p.at);
      g.scene.add(m);
      h.interact(m, { prompt: () => "A torn diary page", act: () => this.readPage(i, m), enabled: () => m.visible });
      return m;
    });
    h.refs.backDoor.onLocked = () => this.backDoor();
  }
  tvMesh() {
    let m = null;
    this.g.scene.traverse((o) => {
      if (o.isMesh && o.material === this.R.tv.mat) m = o;
    });
    return m || new THREE10.Object3D();
  }
  items() {
    const st = this.st, it = [];
    if (st.items.pole && !st.atticOpen) it.push("hooked pole");
    if (st.hasKey && !st.nurseryOpened) it.push("small brass key");
    if (st.items.shovel) it.push("shovel");
    if (st.items.tin) it.push("hospital bracelet: ELLIS");
    if (st.pages.length) it.push(`diary pages: ${st.pages.length} of ${DIARY.length}`);
    $("items").innerHTML = it.join("<br>");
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
    this.s.thud(V2(14.2, 1, 6), 0.8);
    g.lockLook = false;
    g.tween(g.G.fade, "value", 0, 3.5);
    await g.wait(1.2);
    g.lightning(0.7);
    g.say("The front door clicks shut behind you.");
    g.lockMove = false;
    await g.wait(3);
    g.objective("The realtor left a note in the hall.");
    g.say(g.touch.active ? '<span class="hint">Left stick to walk \xB7 Swipe to look around \xB7 USE or tap to interact \xB7 LIGHT for the flashlight \xB7 RUN to run</span>' : '<span class="hint">WASD to move \xB7 Mouse or swipe to look around \xB7 E or tap to interact \xB7 F to toggle flashlight \xB7 Shift to run</span>', 7);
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
    g.showNote(`<p>Hi!</p><p>Power's off until the sale on Monday, sorry. The breaker box is in the basement if you want to try it. Please walk through and take anything you want to keep. The family said everything left is yours.</p><p>Your old boxes are up in the attic (the pole for the hatch should be downstairs). The little room at the end of the hall was locked when we got here.</p><p>Thanks so much,<br>Dana</p>`);
    if (!this.st.noteRead) {
      this.st.noteRead = true;
      g._noteCb = () => g.objective("Walk through the house. Every room.");
    }
  }
  readPage(i, m) {
    const g = this.g, st = this.st;
    m.visible = false;
    if (!st.pages.includes(i)) st.pages.push(i);
    this.s.click();
    this.items();
    g.showNote(`<p style="font-size:.8em;color:#6a604c">Diary page (${st.pages.length} of ${DIARY.length})</p>` + DIARY[i].text.replace(/\{name\}/g, g.name));
    if (i === 0 || i === 1) st.knowsGrave = true;
  }
  memDone(id) {
    this.st.mem[id] = true;
    const n = ["marks", "photo", "bunk"].filter((k) => this.st.mem[k]).length;
    if (n === 3 && !this.st.phoned && !this.st.phoneQueued) {
      this.st.phoneQueued = true;
      this.g.wait(7).then(() => this.ringPhone());
    }
    if (n === 1 && !this.st.bathSlam) {
      this.st.bathSlam = true;
      this.g.wait(12).then(() => {
        this.s.door(this.R.bathDoor.pos, false);
        this.R.bathDoor.target = 0;
      });
    }
  }
  // ---------------------------------------------------------------- memory plumbing
  async enter({ light, color = 16762506, power = 9, rain = 0.012 }) {
    const g = this.g;
    g.busy = true;
    g.lockMove = true;
    this.hunter.pause(true);
    this.s.memoryIn();
    this.s.fx("kids", null, { dur: 9, offset: "rand", lp: 1400, wet: 0.9, fadeIn: 2.5, fadeOut: 3, vol: 0.35 });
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
    this.s.setRain(g.outdoors ? 0.22 : 0.06);
    g._wasOut = void 0;
    this.s.setDread(this.dread || 0.2);
    await g.tween(g.G.flash, "value", 0, abrupt ? 0.5 : 1.4);
    g.busy = false;
    g.lockMove = false;
    this.hunter.pause(false);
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
    this.figs.forEach((f) => f.root.removeFromParent());
    this.figs = [];
  }
  look(f, over = 1) {
    const c = this.g.camera.position, p = new THREE10.Vector3();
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
      f.J.knL.rotation.x = Math.max(0, -s) * 1.1 + 0.08;
      f.J.knR.rotation.x = Math.max(0, s) * 1.1 + 0.08;
      f.J.shL.rotation.x = -s * 0.5;
      f.J.shR.rotation.x = s * 0.5;
      f.J.torso.rotation.y = s * 0.08;
      r.position.x = sx + (x - sx) * o.k;
      r.position.z = sz + (z - sz) * o.k;
    };
    this.g.updaters.push(up);
    const steps = setInterval(() => this.s.footstep("wood", r.position, 0.35), 520 / speed);
    await this.g.tween(o, "k", 1, d / speed, (t) => t);
    clearInterval(steps);
    this.g.updaters.splice(this.g.updaters.indexOf(up), 1);
    f.J.hpL.rotation.x = f.J.hpR.rotation.x = f.J.shL.rotation.x = f.J.shR.rotation.x = f.J.knL.rotation.x = f.J.knR.rotation.x = f.J.torso.rotation.y = 0;
  }
  line(who, text, f0, fig, opts = {}) {
    const p = new THREE10.Vector3();
    if (fig) {
      fig.J.head.getWorldPosition(p);
      fig.talking = true;
    }
    const words = text.replace(/\{name\}/g, this.g.name || "you").length * 0.065;
    if (fig) setTimeout(() => {
      fig.talking = false;
    }, Math.max(0.6, words) * 1e3);
    return this.g.line(who, text, { f0, pos: fig ? p : null, vol: 0.12, ...opts });
  }
  // ---------------------------------------------------------------- MEMORY: the height marks
  async memMarks() {
    const g = this.g;
    await this.enter({ light: V2(2.5, 2.3, 3.2) });
    const mom = this.fig({ h: 1.68 }, 3.68, 4.25, 0, "measure");
    const kid = this.fig({ h: 1.12, child: true }, 3.68, 4.74, Math.PI, "straight");
    await g.wait(1);
    await this.line("Mom", "Back against the wall. Heels on the floor.", 205, mom);
    await this.line("Mom", "Stand up straight, {name}.", 205, mom);
    this.s.click(V2(3.68, 1.2, 4.9));
    await g.wait(0.3);
    this.s.click(V2(3.7, 1.2, 4.9));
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
    this.s.click(V2(3.68, 1.3, 4.9));
    await this.line("Mom", "Oh, sweetheart. You've grown so much.", 190, mom, { hold: 0.8 });
    this.look(other);
    await g.wait(2.2);
    await this.exit(true);
    g.say("Two columns of pencil marks. Only one has your name. The other keeps going, years after you left.", 7);
    this.dread = Math.max(this.dread, 0.25);
    this.memDone("marks");
  }
  // ---------------------------------------------------------------- MEMORY: the birthday
  async memPhoto() {
    const g = this.g, C = this.R.cake;
    await this.enter({ light: V2(10.4, 2.3, 2.5), power: 3 });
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
    const dur = this.s.musicBox(BIRTHDAY, { tempo: 0.38, pos: V2(10.5, 1, 2.5), vol: 0.18 });
    await this.line("Dad", "Happy birthday, kiddo!", 120, dad);
    await this.line("Mom", "Make a wish, {name}.", 205, mom);
    await g.wait(Math.max(0, dur - 4));
    await this.line("Mom", "Go on. Both of you. Blow them out together.", 205, mom, { hold: 0.3 });
    for (const f of C.flames) {
      f.visible = false;
      C.light.intensity *= 0.8;
      this.s.voice("f", { whisper: true, vol: 0.05, pos: V2(10.5, 0.7, 2.5) });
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
    this.dread = Math.max(this.dread, 0.35);
    this.memDone("photo");
    this.st.hallGhost = "armed";
    this.st.mirrorGhost = "armed";
  }
  // ---------------------------------------------------------------- MEMORY: the bunk bed
  async memBunk() {
    const g = this.g, B = this.R.bunk;
    await this.enter({ light: V2(6.5, 0.3, 11.6), color: 9085183, power: 1.2, rain: 0.04 });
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
    this.s.creak(V2(B.x, 0.6, 10), 0.6, 1.2);
    await g.tween(bot.root.rotation, "x", -0.05, 2.2);
    this.look(bot);
    await g.wait(1.6);
    await this.exit(true);
    g.say("The bottom bunk is made up. Fresh sheets. You slept on the top. Nobody ever slept down here.", 7);
    this.dread = Math.max(this.dread, 0.45);
    this.memDone("bunk");
    this.st.bearTurn = "armed";
  }
  // ---------------------------------------------------------------- MEMORY: the workbench (basement)
  async memBench() {
    const g = this.g, Y = LEVEL_Y["-1"];
    await this.enter({ light: V2(4.3, Y + 2.2, 1.4), power: 5 });
    const dad = this.fig({ h: 1.82 }, 4.4, 1.05, Math.PI, "lean", Y);
    const you = this.fig({ h: 1.05, child: true }, 5.6, 1.6, -Math.PI * 0.7, "stand", Y);
    let sand = 0;
    const sander = (dt, t) => {
      sand += dt;
      dad.J.shR.rotation.x = -1 + Math.sin(t * 7) * 0.25;
      dad.J.shL.rotation.x = -1 + Math.sin(t * 7 + 1) * 0.2;
    };
    g.updaters.push(sander);
    const rasp = setInterval(() => this.s.voice("shh", { whisper: true, vol: 0.04, pos: V2(4.4, Y + 0.95, 0.5) }), 900);
    await g.wait(1.2);
    await this.line("Dad", "Pass me the sandpaper, {name}. The fine one.", 120, dad);
    await this.line("You", "What are you making?", 300, you);
    await this.line("Dad", "Your mother wants the little room ready.", 118, dad, { hold: 0.4 });
    await this.line("You", "Is there going to be a baby?", 300, you, { hold: 0.6 });
    clearInterval(rasp);
    g.updaters.splice(g.updaters.indexOf(sander), 1);
    await g.wait(1);
    await this.line("Dad", "There already is.", 112, dad, { hold: 1 });
    const other = this.fig({ h: 1.16, kind: "cold", child: true }, 1, 3.3, Math.PI, "sit", Y + 1.35);
    this.s.creak(V2(1, Y + 1.4, 3.3), 0.5, 0.9);
    await g.wait(1.2);
    await this.line("Dad", "Don't tell your mother you've seen him. She thinks only she can.", 112, dad, { hold: 0.6 });
    this.look(other);
    await g.wait(2);
    await this.exit(true);
    g.say("Crib rails, sanded smooth and never put together.", 5);
    this.dread = Math.max(this.dread, 0.4);
    this.st.mem.bench = true;
  }
  // ---------------------------------------------------------------- MEMORY: the boxes (attic)
  async memBoxes() {
    const g = this.g, Y = LEVEL_Y["1"], DF = this.R.dressForm;
    await this.enter({ light: V2(4, Y + 1.9, 6), power: 4 });
    DF.visible = false;
    const mom = this.fig({ h: 1.68 }, 2.4, 5.1, Math.PI, "lean", Y);
    const you = this.fig({ h: 1.08, child: true }, 3.6, 6, -Math.PI * 0.6, "stand", Y);
    await g.wait(1);
    await this.line("Mom", "Just the winter things, for now.", 200, mom);
    await this.line("You", "But I still wear those.", 300, you);
    await this.line("Mom", "Not for much longer, sweetheart.", 195, mom, { hold: 0.5 });
    const other = this.fig({ h: 1.18, kind: "cold", child: true }, 5.4, 5.4, -Math.PI / 2, "stand", Y);
    other.J.shL.rotation.z = 0.5;
    other.J.shR.rotation.z = -0.5;
    await g.wait(1.3);
    mom.root.rotation.y = Math.PI / 2;
    mom.pose(POSES.stand);
    await this.line("Mom", "There. See? It fits him perfectly.", 205, mom, { hold: 0.8 });
    this.look(other);
    await g.wait(1.8);
    await this.exit(true);
    DF.visible = true;
    DF.position.set(4.6, Y, 5.9);
    this.h.colliders.filter((c) => c.lv === 1 && c.x0 > 5.1 && c.x0 < 5.3).forEach((c) => Object.assign(c, { x0: 4.4, x1: 4.8, z0: 5.7, z1: 6.1 }));
    g.say("Your winter coat. Your shoes. Your school photos, with the faces cut out.", 6);
    this.dread = Math.max(this.dread, 0.45);
    this.st.mem.boxes = true;
  }
  // ---------------------------------------------------------------- MEMORY: the swing (garden)
  async memSwing() {
    const g = this.g, S = this.R.swing;
    await this.enter({ light: V2(S.pos.x - 1, 3.2, S.pos.z + 1.5), color: 16769200, power: 7, rain: 0 });
    this.swingAmp = 0.45;
    const sw = this.fig({ h: 1.14, kind: "cold", child: true }, 0, 0, 0, "sit");
    S.group.add(sw.root);
    sw.root.position.set(0, -3.09, 0);
    sw.root.rotation.y = Math.PI / 2;
    const mom = this.fig({ h: 1.68 }, S.pos.x - 1, S.pos.z, Math.PI / 2, "stand");
    const pushT = (dt, t) => {
      const k = Math.sin(t * 1.3);
      mom.J.shL.rotation.x = mom.J.shR.rotation.x = k < -0.6 ? -1.4 : -0.3;
    };
    g.updaters.push(pushT);
    const you = this.fig({ h: 1.08, child: true }, S.pos.x + 0.3, S.pos.z + 1.8, Math.PI, "stand");
    await g.wait(1.2);
    await this.line("Mom", "Higher? Higher!", 215, mom, { hold: 0.3 });
    this.s.voice("ha ha ha", { f0: 320, vol: 0.1, pos: S.pos });
    await g.wait(1.5);
    await this.line("You", "Mom, can I have a turn?", 300, you);
    await g.wait(1);
    await this.line("Mom", "Hold on tight, sweetheart!", 215, mom);
    await this.line("You", "Mom?", 300, you, { hold: 0.6 });
    await this.line("Mom", "{name}, go inside. It's getting cold.", 190, mom, { hold: 0.4 });
    g.updaters.splice(g.updaters.indexOf(pushT), 1);
    this.swingAmp = 0.05;
    this.look(sw);
    await this.line("???", "She doesn't hear you anymore.", 150, sw, { whisper: true, vol: 0.2, hold: 0.6 });
    await this.exit(true);
    g.say("The ropes are rotten through. Under the tree, a small mound of earth, and a cross made of two sticks.", 7);
    this.dread = Math.max(this.dread, 0.4);
    this.st.mem.swing = true;
  }
  // ---------------------------------------------------------------- the phone & the hunt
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
    await g.wait(0.8);
    await g.line("Phone", "She doesn't remember you. Why do you remember her?", { f0: 250, whisper: true, vol: 0.2 });
    await g.wait(0.6);
    await g.line("Phone", "Let's play hide and seek. The key is in the music box.", { f0: 260, whisper: true, vol: 0.2 });
    await g.line("Phone", "If I find you, I get to keep you.", { f0: 250, whisper: true, vol: 0.22, hold: 0.4 });
    ng.gain.setTargetAtTime(0, c.currentTime, 0.02);
    n.stop(c.currentTime + 0.2);
    this.s.click();
    this.s.thud(this.R.phone.pos, 0.3);
    this.R.phone.handset.position.y = 0.11;
    this.R.phone.handset.rotation.x = 0;
    if (g.power) {
      g.powerFlicker = 1.2;
      await g.wait(1.2);
      this.setPower(false);
      this.st.powerCut = true;
      g.say("Every light in the house dies at once.", 4);
    }
    g.busy = false;
    g.lockMove = false;
    this.R.musicBox.key.visible = true;
    this.dread = 0.55;
    this.s.setDread(0.55);
    g.state.dread = true;
    g.objective("Find the key in the music box. Don't let it find you.");
    await g.wait(1);
    this.hunter.begin("B2");
    await g.wait(3.5);
    g.say('<span class="hint">If it sees you, run. Hide in a wardrobe, under a bed, or in the bath. It sees your flashlight from further away.</span>', 7);
    await g.wait(20);
    this.tvOn();
  }
  caught(n) {
    const g = this.g;
    if (n >= 3) return this.endingTaken();
    if (g.hidden) this.unhide(true);
    g.camOverride = null;
    g.level = 0;
    g.pos.set(13, 0, 6);
    g.yaw = Math.PI / 2;
    g.pitch = -0.3;
    g.vel.set(0, 0);
    g.busy = false;
    g.lockMove = true;
    g.tween(g.G.fade, "value", 0, 3);
    this.s.heartbeat(0.5);
    g.wait(1).then(() => {
      g.say(n === 1 ? "You come to on the hall floor. It let you go. Somewhere in the house, it starts counting again." : `"One more time," it whispers, from everywhere. "Then you're mine."`, 6);
      g.lockMove = false;
    });
    g.wait(4).then(() => this.hunter.begin());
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
  // ---------------------------------------------------------------- power
  setPower(on) {
    const g = this.g;
    g.power = on;
    if (!this._glow) {
      this._glow = /* @__PURE__ */ new Set();
      g.scene.traverse((o) => {
        if (o.isMesh && o.material && o.material.userData && o.material.userData.glow) this._glow.add(o.material);
      });
    }
    for (const m of this._glow) m.emissiveIntensity = on ? m.userData.glow : 0;
    if (on) this.s.hum && this.s.hum(true);
    else this.s.hum && this.s.hum(false);
  }
  async breaker() {
    const g = this.g, B = this.R.breaker, st = this.st;
    if (g.power) {
      g.say("The main switch is up. Upstairs, the lights are buzzing.");
      return;
    }
    if (st.powerCut) {
      this.s.click(B.group.position);
      g.say("The main switch has been snapped clean off.");
      return;
    }
    B.lever.rotation.x = -0.6;
    this.s.thud(B.group.position, 0.5);
    this.s.click(B.group.position);
    g.powerFlicker = 0.8;
    this.setPower(true);
    await g.wait(1);
    if (st.phoned) {
      await g.wait(2.5);
      g.powerFlicker = 0.6;
      await g.wait(0.6);
      this.s.sting(0.4);
      this.setPower(false);
      st.powerCut = true;
      g.say("The bulbs flare white and burst, one after another, all through the house.", 5);
      return;
    }
    g.say("Somewhere above you, the lights flicker on. Most of them.", 4);
  }
  // ---------------------------------------------------------------- basement
  async toBasement() {
    const g = this.g, D = this.R.basementDoor;
    this.s.door(D.pos, true);
    await g.tween(D.pivot.rotation, "y", D.base - 1.2, 0.8);
    await g.goLevel(-1, 1, 1.45, 0, { steps: 12 });
    D.pivot.rotation.y = D.base;
    if (!this.st.basementSeen) {
      this.st.basementSeen = true;
      g.say("Fourteen steps. You used to count them in the dark. It smells of wet stone and something sweet.", 6);
    }
  }
  async fromBasement() {
    const g = this.g;
    await g.goLevel(0, 1, 4.3, 0, { steps: 12 });
    this.s.door(this.R.basementDoor.pos, false);
  }
  crawl() {
    const g = this.g;
    if (this.st.crawlSeen) {
      g.say(`Small shoes, in pairs, in rows. A paper tag on each one. One of the tags says <i>${g.name}</i>.`, 6);
      return;
    }
    this.st.crawlSeen = true;
    this.s.sting(0.2);
    g.say(`Shoes. Children's shoes, in pairs, lined up in rows in the dirt. Some are very old. Each has a paper tag with a name.`, 6);
    g.wait(6.5).then(() => g.say(`Thomas. Ruth. Ada. Michael. Lily... and <i>${g.name}</i>. Your first school shoes.`, 6));
  }
  // ---------------------------------------------------------------- attic
  makeHatch() {
    const g = this.g, h = this.h, M = h.M;
    const piv = new THREE10.Group();
    piv.position.set(8, 2.69, 5.69);
    g.scene.add(piv);
    const panel = h.mesh(new RoundedBoxGeometry4(0.62, 0.03, 0.62, 2, 6e-3), M.paint, 0, -0.015, 0.31, { parent: piv });
    h.mesh(new THREE10.TorusGeometry(0.02, 4e-3, 6, 12), M.brass, 0, -0.04, 0.55, { parent: piv }).rotation.x = Math.PI / 2;
    const hole = new THREE10.Mesh(new THREE10.PlaneGeometry(0.6, 0.6), new THREE10.MeshBasicMaterial({ color: 0 }));
    hole.rotation.x = Math.PI / 2;
    hole.position.set(8, 2.695, 6);
    hole.visible = false;
    g.scene.add(hole);
    const lad = new THREE10.Group();
    lad.position.set(8, 2.69, 5.75);
    lad.visible = false;
    g.scene.add(lad);
    const L = 2.95, ang = Math.atan2(1, 2.69);
    for (const dx of [-0.22, 0.22]) {
      const r = h.mesh(new THREE10.BoxGeometry(0.05, L, 0.03), M.oak, dx, -L / 2, 0, { parent: lad });
    }
    for (let i = 1; i < 11; i++) h.mesh(new THREE10.BoxGeometry(0.44, 0.025, 0.07), M.oak, 0, -i * 0.27, 0, { parent: lad });
    lad.rotation.x = -ang;
    this.hatch = { piv, hole, lad, open: false };
    const hitM = new THREE10.Mesh(new THREE10.BoxGeometry(0.7, 0.3, 0.7), new THREE10.MeshBasicMaterial({ visible: false }));
    hitM.position.set(8, 2.55, 6);
    g.scene.add(hitM);
    h.interact(hitM, {
      prompt: () => this.hatch.open ? "Climb into the attic" : this.st.items.pole ? "Pull down the attic hatch" : "A hatch in the ceiling",
      act: () => this.hatchAct(),
      enabled: () => !g.busy && g.level === 0
    });
    h.interact(lad, { prompt: () => "Climb into the attic", act: () => this.toAttic(), enabled: () => !g.busy && this.hatch.open && g.level === 0 });
  }
  async hatchAct() {
    const g = this.g, st = this.st, H = this.hatch;
    if (H.open) return this.toAttic();
    if (!st.items.pole) {
      st.wantPole = true;
      g.say("A hatch in the ceiling. Too high to reach. There used to be a pole with a hook for it.");
      g.objective("Find the pole for the attic hatch. The basement?");
      return;
    }
    H.open = true;
    st.atticOpen = true;
    this.items();
    this.s.creak(V2(8, 2.6, 6), 0.8, 1.4);
    await g.tween(H.piv.rotation, "x", 1.45, 1);
    H.hole.visible = true;
    H.lad.visible = true;
    this.s.thud(V2(8, 0.2, 6.6), 0.5);
    g.say("The ladder unfolds with a shriek of old springs. Above it, the dark smells of dust and mothballs.", 5);
    if (st.wantPole) g.objective(st.phoned ? "Find the key in the music box." : "Walk through the house. Every room.");
  }
  async toAttic() {
    await this.g.goLevel(1, 8, 6.85, Math.PI / 2, { steps: 9, climb: true });
    if (!this.st.atticSeen) {
      this.st.atticSeen = true;
      this.g.say("Rain drums on the roof, inches above your head.", 4);
      this.s.setRain(0.14);
    }
  }
  async fromAttic() {
    await this.g.goLevel(0, 7.3, 6.3, -Math.PI / 2, { steps: 9, climb: true });
    this.s.setRain(0.06);
  }
  async musicBox() {
    const g = this.g, MB = this.R.musicBox, st = this.st;
    if (MB.key.visible) {
      MB.key.visible = false;
      st.hasKey = true;
      this.R.nurseryDoor.locked = false;
      this.s.click();
      this.items();
      g.say("A small brass key. It's warm, like someone was holding it.");
      g.objective("Open the little room at the end of the hall.");
      return;
    }
    if (MB.lid.rotation.x < -0.5) {
      MB.lid.rotation.x = 0;
      this.s.click(MB.pos);
      return;
    }
    MB.lid.rotation.x = -1.6;
    MB.dancer.visible = true;
    const w = this.s.fx("wind", MB.pos, { vol: 0.9, dur: 1.6 });
    setTimeout(() => this.s.musicBox(LULLABY.slice(0, 8), { tempo: 0.5, detune: 0.6, pos: MB.pos, vol: 0.13 }), w ? 1500 : 0);
    g.say(st.phoned ? "" : "It plays the lullaby, slow and out of tune. The little velvet tray is empty.", 5);
  }
  // ---------------------------------------------------------------- the garden & the shed
  async backDoor() {
    const g = this.g, D = this.R.backDoor;
    if (!this.st.backUnbolted) {
      this.st.backUnbolted = true;
      this.s.click(D.pos);
      g.say("Bolted from the inside. The bolt is stiff, but it slides.", 4);
    }
    D.locked = false;
    D.target = 1;
    this.s.door(D.pos, true);
  }
  shedLock() {
    const g = this.g;
    if (g.codeOpen) return;
    g.say("A number padlock. Four dials.");
    this.openCode((code) => {
      if (code === CODE) {
        this.R.shedDoor.locked = false;
        this.R.padlock.visible = false;
        if (!this.s.fx("clasp", this.R.shedDoor.pos, { vol: 1, dur: 1.6 })) {
          this.s.click(this.R.shedDoor.pos);
          this.s.thud(this.R.shedDoor.pos, 0.3);
        }
        g.say("The lock drops open.");
        return true;
      }
      this.s.click(this.R.shedDoor.pos);
      this.st.codeTries = (this.st.codeTries || 0) + 1;
      g.say(this.st.codeTries > 2 ? "It won't open. A date, maybe. Something that mattered to this family." : "It won't open.");
      return false;
    });
  }
  openCode(onTry) {
    const g = this.g, el = $("code"), digs = el.querySelector(".digs");
    const v = [0, 0, 0, 0];
    g.codeOpen = true;
    g.lockMove = true;
    if (document.pointerLockElement) document.exitPointerLock();
    const draw = () => {
      digs.innerHTML = v.map((d, i) => `<div class="dig"><button data-i="${i}" data-d="1">&#9650;</button><span>${d}</span><button data-i="${i}" data-d="-1">&#9660;</button></div>`).join("");
    };
    draw();
    el.classList.remove("hidden");
    const close = () => {
      el.classList.add("hidden");
      g.codeOpen = false;
      g.lockMove = false;
      removeEventListener("keydown", key);
      g.lock();
    };
    let cur = 0;
    const tryIt = () => {
      if (onTry(v.join(""))) close();
    };
    const key = (e) => {
      if (/^Digit\d$/.test(e.code)) {
        v[cur] = +e.code.slice(5);
        cur = (cur + 1) % 4;
        draw();
      }
      if (e.code === "Enter") tryIt();
      if (e.code === "Escape" || e.code === "KeyE") close();
    };
    addEventListener("keydown", key);
    digs.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      const i = +b.dataset.i;
      v[i] = (v[i] + +b.dataset.d + 10) % 10;
      this.s.click();
      draw();
    };
    $("codeTry").onclick = tryIt;
    $("codeBack").onclick = close;
  }
  async grave() {
    const g = this.g, st = this.st, G = this.R.grave;
    if (G.dug) {
      g.say(st.items.tin ? "A small, empty hole." : "A rusted tin box in the bottom of the hole.");
      return;
    }
    if (!st.items.shovel) {
      g.say(st.knowsGrave ? "A small mound under the oak. The cross has an <i>E.</i> scratched into it. You need something to dig with." : "A small mound of earth under the tree. A cross made of two sticks, with an <i>E.</i> scratched into it.", 6);
      if (!st.wantShovel) {
        st.wantShovel = true;
        g.objective("Something to dig with. The shed?");
      }
      return;
    }
    g.busy = true;
    g.lockMove = true;
    await g.tween(g.G.fade, "value", 0.85, 0.6);
    for (let i = 0; i < 7; i++) {
      if (!this.s.fx("dig", G.pos, { vol: 1, rate: 0.9 + Math.random() * 0.2 })) {
        this.s.footstep("grass", G.pos, 1.2);
        this.s.thud(G.pos, 0.25);
      }
      await g.wait(0.75);
    }
    this.s.fx("clink", G.pos, { vol: 0.8 });
    G.dug = true;
    G.mound.visible = false;
    G.hole.visible = true;
    this.R.tin.visible = true;
    this.R.tin.position.y = -0.04;
    await g.tween(g.G.fade, "value", 0, 0.8);
    g.busy = false;
    g.lockMove = false;
    g.say("Not deep. The shovel strikes metal. A small tin box.", 4);
  }
  openTin() {
    const g = this.g, st = this.st;
    st.items.tin = true;
    this.R.tin.visible = false;
    if (!this.s.fx("tin", null, { vol: 0.8, dur: 1.5 })) this.s.click();
    this.items();
    g.showNote(`<p>Inside the tin, wrapped in a baby blanket gone grey:</p><p>A hospital bracelet, small enough to fit around two of your fingers. <b>ELLIS</b>. March 17.</p><p>A lock of fine dark hair, tied with red thread.</p><p>A photograph of a woman in a hospital bed. She is holding something very small and looking at the camera as if daring it to take him away.</p>`);
    g._noteCb = () => {
      g.say("He had a name. Nobody has said it out loud in this house for a very long time.", 6);
      this.dread = Math.max(this.dread, 0.5);
    };
  }
  // ---------------------------------------------------------------- hiding
  hide(hd) {
    const g = this.g;
    g.hidden = hd;
    g.lockLook = false;
    g.camOverride = { pos: hd.cam.clone() };
    g.yaw = hd.yaw;
    g.pitch = 0;
    this.hideYaw = hd.yaw;
    this._clamp = () => {
      if (!g.hidden) return;
      let d = g.yaw - this.hideYaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      g.yaw = this.hideYaw + Math.max(-0.8, Math.min(0.8, d));
      g.pitch = Math.max(-0.35, Math.min(0.35, g.pitch));
    };
    g.updaters.push(this._clamp);
    if (hd.name === "wardrobe") {
      this.R.wardrobe.rotation.y = -0.08;
      this.s.creak(hd.cam, 0.4, 0.5);
    }
    if (hd.name === "bath") this.s.footstep("tile", hd.cam, 0.6);
    $("hideV").classList.add("on");
    this.s.breath && this.s.breath(true);
  }
  unhide(silent) {
    const g = this.g, hd = g.hidden;
    if (!hd) return;
    g.hidden = null;
    g.camOverride = null;
    g.pos.set(hd.out.x, 0, hd.out.z);
    g.vel.set(0, 0);
    g.updaters.splice(g.updaters.indexOf(this._clamp), 1);
    if (hd.name === "wardrobe") {
      this.R.wardrobe.rotation.y = -0.5;
      if (!silent) this.s.creak(hd.cam, 0.4, 0.6);
    }
    $("hideV").classList.remove("on");
    this.s.breath && this.s.breath(false);
  }
  // ---------------------------------------------------------------- MEMORY: the nursery
  async memRocker() {
    const g = this.g, Rk = this.R.rocker;
    await this.enter({ light: V2(-2, 2.3, 6), power: 3.5 });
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
    this.s.musicBox(LULLABY, { tempo: 0.55, detune: 0.4, pos: V2(-2, 1, 4.5), vol: 0.15 });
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
    this.hunter.stop();
    g.say("The lock turns under your hand. Then, slowly, it turns back.", 4);
    this.s.click(V2(14, 1, 6));
    await g.wait(0.6);
    this.s.click(V2(14, 1, 6));
    await g.wait(2.5);
    const D = this.R.childDoor;
    D.slam = true;
    D.target = 1;
    this.s.thud(D.pos, 1);
    this.s.sting(0.25);
    await g.wait(1.5);
    this.s.musicBox(LULLABY, { tempo: 0.6, detune: 0.7, pos: V2(5.5, 0.8, 10), vol: 0.16 });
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
    this.s.footstep("wood", V2(B.x + 0.6, 0, 10), 1);
    await g.tween(g.G.fade, "value", 1, 0.8);
    g.camOverride = { pos: V2(B.x - 0.05, 0.17, 10.05) };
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
    await this.enter({ light: V2(6.8, 2.3, 9.5), power: 6 });
    D.target = 1;
    D.amt = 1;
    const mom = this.fig({ h: 1.68 }, 6.5, 7.4, 0, "stand");
    const dad = this.fig({ h: 1.82 }, 6.8, 7.2, 0, "stand");
    const other = this.fig({ h: 1.16, kind: "cold", child: true }, 6.3, 7.6, 0, "stand");
    await Promise.all([this.walk(other, 5.4, 10.4, 0.8), this.walk(mom, 5.55, 9.7, 0.8), g.wait(0.6).then(() => this.walk(dad, 6.2, 10.9, 0.8))]);
    other.targetOpacity = 0;
    this.s.creak(V2(B.x, 0.5, 10), 0.8, 1.4);
    await g.wait(0.5);
    this.s.thud(V2(B.x, 0.5, 10), 0.3);
    mom.root.rotation.y = -Math.PI / 2;
    dad.root.rotation.y = -Math.PI / 2;
    await this.line("Mom", "In you get.", 205, mom);
    mom.pose(POSES.lean);
    await this.line("Dad", "Big day tomorrow. Lots of new things.", 120, dad);
    await this.line("Mom", "Goodnight, {name}.", 200, mom, { hold: 0.6 });
    await this.line("Dad", "Sleep tight, {name}.", 118, dad, { hold: 0.4 });
    await this.line(g.name, "Goodnight, Mom. Goodnight, Dad.", 255, null, { whisper: true, pos: V2(B.x, 0.7, 10), vol: 0.14, hold: 0.8 });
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
    this.s.creak(V2(B.x, 0.6, 10), 0.6, 1.6);
    await g.wait(2.2);
    const head = this.makeHangingHead();
    head.position.set(B.x + 0.68, 0.95, 10.05);
    g.scene.add(head);
    this.s.creak(V2(B.x + 0.6, 0.6, 10), 0.4, 2);
    g.yaw = -Math.PI / 2;
    g.flashOn = true;
    g.flashPower = 0.6;
    await g.tween(head.position, "y", 0.33, 3.2, (t) => 1 - Math.pow(1 - t, 3));
    await g.wait(1.2);
    await this.g.line("", `${g.name}.`, { whisper: true, vol: 0.25, pos: head.position, f0: 240 });
    if (this.st.items.tin) {
      const said = await this.choice("Say his name", 7);
      if (said) {
        g.updaters.splice(g.updaters.indexOf(clamp2), 1);
        return this.endingRemembered(head);
      }
    } else await g.wait(0.6);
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
  // a timed choice: shows a prompt, resolves true if the player presses E / taps USE in time
  choice(text, secs) {
    const g = this.g;
    return new Promise((res) => {
      const pr = $("prompt");
      let done = false;
      g.choiceCb = () => {
        if (done) return;
        done = true;
        g.choiceCb = null;
        pr.classList.remove("show");
        res(true);
      };
      const show = () => {
        if (done) return;
        pr.innerHTML = `<b>${g.touch.active ? "USE" : "E"}</b> ${text}`;
        pr.classList.add("show");
      };
      const iv = setInterval(show, 100);
      g.wait(secs).then(() => {
        clearInterval(iv);
        if (!done) {
          done = true;
          g.choiceCb = null;
          pr.classList.remove("show");
          res(false);
        }
      });
    });
  }
  makeHangingHead() {
    const outer = new THREE10.Group();
    outer.rotation.y = -Math.PI / 2;
    const inner = new THREE10.Group();
    inner.rotation.z = Math.PI;
    outer.add(inner);
    const skin = new THREE10.MeshStandardMaterial({ color: 14209218, roughness: 0.75 });
    const face = new THREE10.Mesh(new THREE10.SphereGeometry(0.11, 40, 30, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.12, Math.PI * 0.7), new THREE10.MeshStandardMaterial({ map: otherFace(), roughness: 0.7 }));
    face.scale.set(0.9, 1.15, 1);
    inner.add(face);
    const back = new THREE10.Mesh(new THREE10.SphereGeometry(0.108, 30, 20), skin);
    back.scale.set(0.9, 1.14, 0.98);
    inner.add(back);
    const hairM = new THREE10.MeshStandardMaterial({ color: 722950, roughness: 0.6 });
    const cap = new THREE10.Mesh(new THREE10.SphereGeometry(0.115, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), hairM);
    cap.position.set(0, 0.02, -0.01);
    cap.rotation.x = -0.35;
    inner.add(cap);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.06 + Math.random() * 0.05, l = 0.25 + Math.random() * 0.35;
      const s = new THREE10.Mesh(new THREE10.CylinderGeometry(4e-3, 15e-4, l, 4), hairM);
      s.position.set(Math.cos(a) * r, 0.1 + l / 2, Math.sin(a) * r * 0.9 - 0.02);
      s.rotation.set((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2);
      inner.add(s);
    }
    const neck = new THREE10.Mesh(new THREE10.CylinderGeometry(0.04, 0.045, 0.5), new THREE10.MeshStandardMaterial({ color: 2106412, roughness: 0.9 }));
    neck.position.y = -0.33;
    inner.add(neck);
    outer.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return outer;
  }
  // ---------------------------------------------------------------- endings
  endCard(n, name, lines) {
    for (const id of ["hud", "obj", "items", "prompt", "dot", "stam", "touch", "sub"]) {
      const e = $(id);
      if (e) e.style.display = "none";
    }
    const el = $("cards");
    el.classList.remove("hidden");
    el.innerHTML = `<div class="end in"><h1>THE HOUSE REMEMBERS YOU</h1><p>Ending ${n} of 3: <i>${name}</i></p>${lines || ""}<p>Thank you for playing.</p><button id="again">Walk through again</button></div>`;
    $("again").onclick = () => location.reload();
  }
  voicemail(from, paras) {
    const el = $("cards");
    el.classList.remove("hidden");
    el.innerHTML = `<div class="vm in"><div class="vmh">1 new voicemail &middot; ${from} &middot; 9:14 AM</div>${paras.map((p) => `<p>"${p}"</p>`).join("")}</div>`;
  }
  async epilogue() {
    const g = this.g;
    await this.cards(["Monday."], 2.8);
    this.voicemail("Dana (Agency)", ["Hi, it's Dana. Quick thing, a bit odd. I mentioned you to the family and they were... confused. They said they only ever had the one child.", "Anyway! The buyers loved the house. Their little one has already picked out a room."]);
    await g.wait(11);
    this.endCard(1, "Replaced", this.st.items.tin ? "" : '<p style="font-size:13px;color:#5e584e">There was something buried under the oak. Did he have a name?</p>');
  }
  async endingRemembered(head) {
    const g = this.g, B = this.R.bunk;
    this.s.voice("ellis", { key: "You:ellis", who: "You", f0: 255, pos: g.camera.position, vol: 0.25 });
    g.say(`<span class="who">${g.name}</span>Ellis.`, 3);
    await g.wait(2.2);
    await g.line("", "...", { whisper: true, vol: 0.1, pos: head.position, f0: 240 });
    await g.line("", "Say it again.", { whisper: true, vol: 0.2, pos: head.position, f0: 240 });
    this.s.voice("ellis", { key: "You:ellis", who: "You", f0: 250, pos: g.camera.position, vol: 0.25 });
    g.say(`<span class="who">${g.name}</span>Ellis. Your name is Ellis.`, 3.5);
    await g.wait(3);
    await g.tween(head.position, "y", 0.95, 2.4);
    g.scene.remove(head);
    await this.enter({ light: V2(6.5, 2.3, 9.6), color: 16767144, power: 6, rain: 0 });
    g.camOverride = null;
    g.pos.set(6.4, 0, 8.4);
    g.yaw = Math.PI * 0.85;
    g.pitch = -0.05;
    const mom = this.fig({ h: 1.68 }, 7.4, 10.6, Math.PI * 1.15, "sitHug", 0);
    const baby = this.fig({ h: 0.7, kind: "warm", child: true }, 0, 0, 0, "sit");
    mom.J.torso.add(baby.root);
    baby.root.position.set(0, -0.1, 0.24);
    baby.root.scale.setScalar(0.7);
    const ellis = this.fig({ h: 1.16, kind: "cold", child: true }, 5.6, 9.2, Math.PI * 0.4, "stand");
    await g.wait(1.5);
    await this.line("Mom", "Ellis. My Ellis. Six pounds, two ounces.", 185, mom, { hold: 0.8 });
    await this.line("Mom", "I counted your fingers four times so I would remember.", 180, mom, { hold: 0.8 });
    await this.walk(ellis, 7, 10.3, 0.6);
    ellis.mat.color.set(16767400);
    ellis.mat.emissive.set(16754784);
    ellis.mat.emissiveIntensity = 0.5;
    ellis.targetOpacity = 0;
    this.look(mom);
    await this.line("Mom", "And {name}. I remember {name} too. I'm so sorry.", 180, mom, { hold: 1.2 });
    mom.targetOpacity = 0;
    baby.targetOpacity = 0;
    await g.wait(2.5);
    await this.exit(false);
    this.s.setRain(0);
    g.moonBase = 3.2;
    g.moon.intensity = 3.2;
    g.moon.color.set(16763024);
    g.hemi.color.set(13152400);
    g.hemi.intensity = 0.55;
    this.h.refs.sky.material.color.set(14203040);
    g.flashOn = false;
    this.s.setDread(0);
    g.say("Grey morning light through the curtains. The rain has stopped. Somewhere downstairs, the front door is standing open.", 7);
    await g.wait(8);
    g.G.fade.value = 0;
    await g.tween(g.G.fade, "value", 1, 3);
    g.ending = true;
    if (document.pointerLockElement) document.exitPointerLock();
    await this.cards(["Monday."], 2.8);
    this.voicemail("Dana (Agency)", ["Hi, it's Dana. So, the mother called me herself this morning. She asked if someone could put flowers under the oak in the back garden. She was crying.", `She said to tell you she remembers you. She said to say your name, so I am. ${g.name}.`, "Anyway. The sale went through. Take care of yourself, okay?"]);
    await g.wait(13);
    this.endCard(2, "Remembered");
  }
  async endingTaken() {
    const g = this.g;
    g.ending = true;
    this.hunter.stop();
    if (document.pointerLockElement) document.exitPointerLock();
    await this.cards(["It is very dark in the little room.", "Downstairs, you can hear them calling your name.", "They aren't talking to you."], 3.4);
    this.voicemail("Dana (Agency)", ["Hi, it's Dana! I've been trying to reach you. The family says you never came by? The key's still under the mat.", "Oh, and the buyers asked me something funny. Their little one keeps saying there's a kid in the walls who wants to play hide and seek."]);
    await g.wait(12);
    this.endCard(3, "Taken");
  }
  // ---------------------------------------------------------------- ambient scares & triggers
  update(dt) {
    const g = this.g, st = this.st, R = this.R;
    if (g.busy) return;
    const cam = g.camera, fwd = new THREE10.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.hintT -= dt;
    if (this.hintT <= 0 && st.noteRead) {
      this.hintT = 4 + Math.random() * 3;
      const spots = [];
      if (!st.mem.marks) spots.push(V2(3.68, 1.2, 4.85));
      if (!st.mem.photo) spots.push(V2(13.6, 1.45, 2.55));
      if (!st.mem.bunk) spots.push(V2(R.bunk.x, 0.7, 10));
      if (st.nurseryEntered && !st.mem.rocker) spots.push(R.rocker.pos);
      if (!st.mem.bench) spots.push(V2(4.4, LEVEL_Y["-1"] + 1, 0.45));
      if (!st.mem.boxes) spots.push(V2(2.3, LEVEL_Y["1"] + 0.5, 4.45));
      if (!st.mem.swing) spots.push(R.swing.pos);
      for (const p of spots) if (p.distanceTo(cam.position) < 4.5) {
        this.s.musicBox([[76, 79, 72, 74][Math.random() * 4 | 0]], { pos: p, vol: 0.09 });
        break;
      }
    }
    if (g.level === 0) {
      if (st.hallGhost === "armed" && g.room === "hall" && g.pos.x > 6 && fwd.x < -0.9 && this.hunter.state === "off") {
        st.hallGhost = "done";
        this.hallGhost();
      }
      if (st.mirrorGhost === "armed" && g.room === "bath" && g.pos.z < 9.8 && g.pos.x < 1.9 && fwd.x < -0.85) {
        st.mirrorGhost = "done";
        this.mirrorGhost();
      }
      if (!st.nurseryEntered && g.room === "nursery") {
        st.nurseryEntered = true;
        st.nurseryOpened = true;
        this.items();
        this.s.fx("baby", V2(-2, 1, 4.5), { vol: 0.25, delay: 6, dur: 3.5, offset: "rand", lp: 2500, wet: 0.7, fadeIn: 0.4, fadeOut: 1.2 });
        this.s.musicBox(LULLABY, { tempo: 0.62, detune: 0.5, pos: V2(-2, 1.2, 4.5), vol: 0.13 });
        g.objective("");
        setTimeout(() => g.say("The mobile above the crib is turning. There is no draught."), 2500);
      }
      if (st.bearTurn === "armed" && g.room !== "child" && g.room) {
        st.bearTurn = "done";
        R.bear.rotation.y = Math.PI * 0.95;
        R.bear.position.set(6.4, 0, 11.6);
      }
      if (!st.gardenSeen && g.outdoors && g.room !== "porch") {
        st.gardenSeen = true;
        g.say("The back garden. Smaller than you remember. The old oak is still there, and the swing.", 5);
      }
    }
    if (this.dread >= 0.45 && g.level === 0 && !g.outdoors) {
      this.overT = (this.overT ?? 25) - dt;
      if (this.overT <= 0) {
        this.overT = 30 + Math.random() * 40;
        const a = V2(g.pos.x - 3, 2.9, g.pos.z), b = V2(g.pos.x + 3, 2.9, g.pos.z + 1);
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
    this.s.childSteps(V2(0.5, 0, 6), V2(0.2, 0, 5.2), 6);
    await g.wait(0.8);
    g.flashPower = 1;
  }
  async mirrorGhost() {
    const g = this.g, M = this.R.mirror;
    const fwd = new THREE10.Vector3(0, 0, -1).applyQuaternion(g.camera.quaternion);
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

// src/touch.js
var $2 = (id) => document.getElementById(id);
var Touch = class {
  constructor(game2) {
    this.g = game2;
    this.move = { x: 0, y: 0 };
    this.run = false;
    this.active = false;
    const enable = () => {
      if (this.active) return;
      this.active = true;
      this.show();
    };
    addEventListener("touchstart", enable, { passive: true });
    addEventListener("keydown", (e) => {
      if (this.active && /^Key[WASD]$/.test(e.code)) {
        this.active = false;
        this.show();
      }
    });
    const stick = $2("stick"), knob = $2("knob");
    let sid = null, cx = 0, cy = 0;
    const R = 52;
    const setKnob = (dx, dy) => {
      const l = Math.hypot(dx, dy), k = l > R ? R / l : 1;
      dx *= k;
      dy *= k;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.move.x = dx / R;
      this.move.y = -dy / R;
    };
    stick.addEventListener("touchstart", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0];
      sid = t.identifier;
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      setKnob(t.clientX - cx, t.clientY - cy);
    }, { passive: false });
    stick.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === sid) setKnob(t.clientX - cx, t.clientY - cy);
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === sid) {
        sid = null;
        setKnob(0, 0);
      }
    };
    stick.addEventListener("touchend", end);
    stick.addEventListener("touchcancel", end);
    const btn = (id, down, up) => {
      const b = $2(id);
      b.addEventListener("touchstart", (e) => {
        e.preventDefault();
        e.stopPropagation();
        down(b);
      }, { passive: false });
      b.addEventListener("touchend", (e) => {
        e.preventDefault();
        up && up(b);
      }, { passive: false });
      b.addEventListener("touchcancel", () => up && up(b));
      b.addEventListener("click", (e) => {
        if (!("ontouchstart" in window)) {
          down(b);
          up && up(b);
        }
      });
    };
    btn("tUse", () => {
      if (game2.started && !game2.paused) game2.use();
    });
    btn("tLight", () => {
      if (game2.started && !game2.paused && !game2.lockMove) {
        game2.flashOn = !game2.flashOn;
        game2.sound.click();
      }
    });
    btn("tRun", (b) => {
      this.run = !this.run;
      b.classList.toggle("on", this.run);
    });
  }
  show() {
    $2("touch").classList.toggle("hidden", !(this.active && this.g.started && !this.g.ending));
  }
  update() {
    const want = this.active && this.g.started && !this.g.ending && !this.g.paused;
    const el = $2("touch");
    if (el.classList.contains("hidden") === want) el.classList.toggle("hidden", !want);
    if (this.run && this.g.exhausted) {
      this.run = false;
      $2("tRun").classList.remove("on");
    }
  }
};

// src/main.js
var $3 = (id) => document.getElementById(id);
var EYE = 1.62;
var GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.06 }, vignette: { value: 0.85 }, memory: { value: 0 }, fade: { value: 0 }, flash: { value: 0 }, distort: { value: 0 }, scare: { value: 0 }, res: { value: new THREE11.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, memory, fade, flash, distort, scare; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      uv += distort * 0.006 * vec2(sin(uv.y*38.0 + time*9.0), cos(uv.x*31.0 + time*7.0));
      uv += memory * 0.0012 * vec2(sin(uv.y*12.0 + time*1.3), 0.0);
      // the catch: the picture tears in horizontal bands and jumps
      float tk = floor(time * 24.0);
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
      // the catch: like a camera's eye in the dark: colour drained, the dark closing in, sensor noise
      c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(0.96, 1.0, 1.04), scare * 0.35);
      c *= mix(1.0, smoothstep(0.9, 0.15, length(d * vec2(1.0, 0.85))), scare * 0.7);
      c += n * scare * 0.08;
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
    this.pos = new THREE11.Vector3(13.2, 0, 6);
    this.vel = new THREE11.Vector2();
    this.bob = 0;
    this.bobAmt = 0;
    this.lastStepSign = 1;
    this.lockMove = false;
    this.lockLook = false;
    this.camOverride = null;
    this.shake = 0;
    this.fovKick = 0;
    this.faceLight = null;
    this.waits = [];
    this.tweens = [];
    this.updaters = [];
    this.flashOn = true;
    this.state = {};
    this.level = 0;
    this.power = false;
    this.stamina = 1;
    this.hidden = null;
    this.caught = 0;
    this.sound = new Sound();
    this.setupRenderer();
    this.setupInput();
  }
  setupRenderer() {
    const r = this.renderer = new THREE11.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE11.PCFShadowMap;
    r.toneMapping = THREE11.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.outputColorSpace = THREE11.SRGBColorSpace;
    $3("game").appendChild(r.domElement);
    setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    const s = this.scene = new THREE11.Scene();
    s.background = new THREE11.Color(197638);
    s.fog = new THREE11.FogExp2(329482, 0.045);
    const c = this.camera = new THREE11.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 90);
    c.rotation.order = "YXZ";
    s.add(c);
    this.hemi = new THREE11.HemisphereLight(4872312, 1183242, 0.2);
    s.add(this.hemi);
    const moon = this.moon = new THREE11.DirectionalLight(11058400, 1.6);
    moon.position.set(-9, 13, -17);
    moon.target.position.set(6, 0, 0);
    s.add(moon.target);
    moon.castShadow = true;
    moon.shadow.mapSize.set(4096, 4096);
    Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
    moon.shadow.bias = -4e-4;
    moon.shadow.normalBias = 0.03;
    moon.shadow.autoUpdate = false;
    moon.shadow.needsUpdate = true;
    moon.shadow.radius = 3;
    s.add(moon);
    this.moonBase = 1.6;
    const fl = this.flash = new THREE11.SpotLight(16773336, 22, 22, 0.52, 0.6, 2);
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
    this.flashDir = new THREE11.Vector3(0, 0, -1);
    this.bounce = new THREE11.PointLight(16771276, 0.5, 5, 2);
    s.add(this.bounce);
    this.flashPower = 1;
    this.flicker = 0;
    const pm = new THREE11.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.012;
    this.memLight = new THREE11.PointLight(16762506, 0, 12, 1.6);
    this.memLight.position.set(0, 2.3, 0);
    s.add(this.memLight);
    this.pool = [0, 1].map(() => {
      const l = new THREE11.PointLight(16764826, 0, 8, 2);
      l.castShadow = false;
      s.add(l);
      return l;
    });
    {
      const N2 = coarse ? 1200 : 2400, p = new Float32Array(N2 * 6);
      for (let i = 0; i < N2; i++) {
        const x = Math.random() * 16 - 8, y = Math.random() * 10, z = Math.random() * 16 - 8;
        p.set([x, y, z, x + 0.02, y - 0.35, z + 0.01], i * 6);
      }
      const g = new THREE11.BufferGeometry();
      g.setAttribute("position", new THREE11.BufferAttribute(p, 3));
      this.rainU = { time: { value: 0 }, center: { value: new THREE11.Vector3() } };
      const m = new THREE11.ShaderMaterial({
        uniforms: this.rainU,
        transparent: true,
        depthWrite: false,
        blending: THREE11.AdditiveBlending,
        vertexShader: `uniform float time; uniform vec3 center; varying float vA; void main(){ vec3 p = position; float top = floor(float(gl_VertexID)/2.0);
          float sp = 9.0 + fract(top*0.618)*3.0; p.y = mod(p.y - time*sp, 10.0) - 2.0; p.xz = mod(p.xz - center.xz + 8.0, 16.0) - 8.0 + center.xz;
          vA = 0.1 * smoothstep(9.0, 1.0, length(p.xz - center.xz)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }`,
        fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.7,0.78,0.9, vA); }`
      });
      this.rain = new THREE11.LineSegments(g, m);
      this.rain.frustumCulled = false;
      this.rain.visible = false;
      s.add(this.rain);
    }
    const rt = new THREE11.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE11.HalfFloatType });
    const comp = this.composer = new EffectComposer(r, rt);
    comp.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    comp.addPass(new RenderPass(s, c));
    const ao = this.ao = new GTAOPass(s, c, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    ao.blendIntensity = 1;
    const aoRender = ao.render.bind(ao);
    ao.render = (...a) => {
      const hide = [this.dust, this.rain, ...this.vol ? this.vol.all : []];
      hide.forEach((o) => (o._v = o.visible, o.visible = false));
      aoRender(...a);
      hide.forEach((o) => o.visible = o._v);
    };
    comp.addPass(ao);
    this.bloom = new UnrealBloomPass(new THREE11.Vector2(innerWidth, innerHeight), 0.45, 0.6, 0.82);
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
    const dg = new THREE11.BufferGeometry();
    dg.setAttribute("position", new THREE11.BufferAttribute(pos, 3));
    dg.setAttribute("seed", new THREE11.BufferAttribute(seed, 1));
    this.dustU = { time: { value: 0 }, base: { value: 0 }, center: { value: new THREE11.Vector3() }, lpos: { value: new THREE11.Vector3() }, ldir: { value: new THREE11.Vector3() }, on: { value: 1 } };
    const dm = new THREE11.ShaderMaterial({
      uniforms: this.dustU,
      transparent: true,
      depthWrite: false,
      blending: THREE11.AdditiveBlending,
      vertexShader: `attribute float seed; uniform float time, base; uniform vec3 center, lpos, ldir; uniform float on; varying float vA;
        void main(){ vec3 p = position; p.x += sin(time*0.11 + seed*40.0)*0.4; p.y += sin(time*0.07 + seed*17.0)*0.25; p.z += cos(time*0.09 + seed*23.0)*0.4;
          p.xz = mod(p.xz - center.xz + 4.0, 8.0) - 4.0 + center.xz; p.y = mod(p.y, 2.6) + base;
          vec3 tl = p - lpos; float dist = length(tl); float cosA = dot(tl/dist, ldir);
          vA = on * smoothstep(0.86, 0.95, cosA) * smoothstep(9.0, 0.5, dist) * (0.4 + 0.6*fract(seed*91.0));
          vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (0.8 + seed*1.4) * (2.2 / -mv.z); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0,0.95,0.85), vA * (1.0 - d*2.0) * 0.35); }`
    });
    this.dust = new THREE11.Points(dg, dm);
    this.dust.frustumCulled = false;
    s.add(this.dust);
    this.ray = new THREE11.Raycaster();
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
    this.touch = new Touch(this);
    document.addEventListener("pointerlockchange", () => {
      if (!document.pointerLockElement && this.started && !this.paused && !this.ending && !this.codeOpen) this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.started && !this.paused) this.pause();
    });
    $3("pause").addEventListener("click", () => this.resume());
    $3("noteClose").addEventListener("click", () => this.closeNote());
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
    $3("pause").classList.remove("hidden");
    if (this.sound.ctx) this.sound.ctx.suspend();
  }
  resume() {
    this.paused = false;
    $3("pause").classList.add("hidden");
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
    const el = $3("sub");
    el.innerHTML = text;
    el.classList.add("show");
    clearTimeout(this._subT);
    this._subT = setTimeout(() => el.classList.remove("show"), (dur || Math.max(3, text.length * 0.065)) * 1e3);
  }
  // spoken line in a memory: muffled voice + subtitle
  async line(who, text, opts = {}) {
    const t = text.replace(/\{name\}/g, this.name);
    this.sound.name = this.name;
    const v = this.sound.voice(t, { ...opts, tpl: text, who }) || t.length * 0.06;
    const el = $3("sub");
    el.innerHTML = `<span class="who">${who}</span>${t}`;
    el.classList.add("show");
    clearTimeout(this._subT);
    await this.wait(Math.max(1.6, v + 0.6) + (opts.hold || 0));
    el.classList.remove("show");
    await this.wait(opts.gap ?? 0.35);
  }
  objective(text) {
    const el = $3("obj");
    el.classList.remove("show");
    setTimeout(() => {
      el.textContent = text;
      if (text) el.classList.add("show");
    }, 600);
  }
  showNote(html) {
    this.sound.fx && this.sound.fx("page", null, { vol: 0.7, wet: 0.1 });
    this.noteOpen = true;
    $3("noteText").innerHTML = html;
    $3("note").classList.remove("hidden");
  }
  closeNote() {
    this.noteOpen = false;
    $3("note").classList.add("hidden");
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
    $3("loading").classList.remove("hidden");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    this.house = new House(this.scene, name);
    preparePeople();
    this.vol = new Volumetrics(this.scene, this.house, this.moon);
    const lp = document.querySelector("#loading p");
    let pf = 0, sf = 0;
    const show = () => {
      lp.textContent = `Unpacking the house\u2026 ${Math.round((pf * 0.7 + sf * 0.3) * 100)}%`;
    };
    const snd = this.sound.ctx ? Promise.race([this.sound.loadBank((f) => {
      sf = f;
      show();
    }), new Promise((r) => setTimeout(r, 4e4))]) : Promise.resolve();
    const ppl = Promise.race([loadPeople().catch(() => false), new Promise((r) => setTimeout(r, 4e4))]);
    const [res] = await Promise.all([applyPhotos(this.renderer, (f) => {
      pf = f;
      show();
    }), snd, ppl]);
    this.photoResult = res;
    this.renderer.compile(this.scene, this.camera);
    this.story = new Story(this);
    $3("loading").classList.add("hidden");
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
  collide(x, z, r, lv = this.level) {
    for (const c of this.house.colliders) {
      if (!c.on || (c.lv || 0) !== lv) continue;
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
    if (!this.lockMove && !this.noteOpen && !this.hidden) {
      let f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), s = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
      if (this.touch.active) {
        f += this.touch.move.y;
        s += this.touch.move.x;
      }
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = -sy * f + cy * s;
      mz = -cy * f - sy * s;
      const l = Math.hypot(mx, mz);
      if (l > 0) {
        mx /= l;
        mz /= l;
      }
    }
    const wantRun = (K.ShiftLeft || K.ShiftRight || this.touch.run) && (mx || mz);
    if (wantRun && this.stamina > 0 && !this.exhausted) this.stamina = Math.max(0, this.stamina - dt / 6);
    else this.stamina = Math.min(1, this.stamina + dt / (this.exhausted ? 9 : 5));
    if (this.stamina <= 0) {
      if (!this.exhausted) this.sound.breath && this.sound.breath();
      this.exhausted = true;
    }
    if (this.stamina > 0.35) this.exhausted = false;
    this.running = wantRun && !this.exhausted && this.stamina > 0;
    const speed = this.running ? 2.5 : 1.45;
    $3("stam").style.opacity = this.stamina < 0.98 ? 1 : 0;
    $3("stamFill").style.transform = `scaleX(${this.stamina})`;
    $3("stam").classList.toggle("tired", !!this.exhausted);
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
      this.sound.footstep(this.house.surfaceAt(this.pos.x, this.pos.z, this.level), { x: this.pos.x, y: this.floorY + 0.1, z: this.pos.z }, 0.6 + this.bobAmt * 0.5);
    }
    const cam = this.camera;
    if (this.camOverride) {
      cam.position.copy(this.camOverride.pos);
    } else {
      const breathe = Math.sin(this.time * 1.4) * 6e-3;
      cam.position.set(this.pos.x, this.floorY + EYE + Math.abs(Math.sin(this.bob)) * 0.035 * this.bobAmt - 0.017 * this.bobAmt + breathe, this.pos.z);
    }
    cam.rotation.y = this.yaw + Math.sin(this.time * 0.6) * 3e-3;
    cam.rotation.x = this.pitch + Math.sin(this.time * 0.8) * 2e-3;
    cam.rotation.z = Math.sin(this.bob) * 7e-3 * this.bobAmt;
    if (this.shake > 0) {
      const k = this.shake;
      cam.rotation.x += (Math.random() - 0.5) * 0.05 * k;
      cam.rotation.y += (Math.random() - 0.5) * 0.05 * k;
      cam.rotation.z += (Math.random() - 0.5) * 0.09 * k;
      cam.position.x += (Math.random() - 0.5) * 0.025 * k;
      cam.position.y += (Math.random() - 0.5) * 0.025 * k;
    }
    {
      const fov = 68 - this.fovKick;
      if (cam.fov !== fov) {
        cam.fov = fov;
        cam.updateProjectionMatrix();
      }
    }
    cam.updateMatrixWorld();
    const fwd = new THREE11.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.sound.setListener(cam.position, fwd);
    if (!this.sound.muffle && this.house) this.sound.muffle = (p) => {
      const lv = p.y < -0.4 ? -1 : p.y > 2.75 ? 1 : 0;
      if (lv !== this.level) return 650;
      const r = this.house.roomAt(p.x, p.z, lv);
      return r === this.room ? 0 : !r || !this.room ? 1100 : 1700;
    };
    this.flashDir.lerp(fwd, 1 - Math.exp(-dt * 14)).normalize();
    const handOff = new THREE11.Vector3(0.16, -0.18, 0.05).applyQuaternion(cam.quaternion);
    this.flash.position.copy(cam.position).add(handOff);
    this.flash.target.position.copy(this.flash.position).addScaledVector(this.flashDir, 5);
    this.flicker -= dt;
    if (this.flicker <= 0 && Math.random() < dt * (this.state.dread ? 0.5 : 0.04)) this.flicker = 0.05 + Math.random() * 0.25;
    const fk = this.flicker > 0 ? 0.1 + Math.random() * 0.4 : 1;
    const on = this.flashOn ? this.flashPower * fk : 0;
    this.flash.intensity = 34 * on;
    this.bounce.intensity = 0.55 * on;
    this.bounce.position.copy(cam.position).addScaledVector(fwd, 1);
    if (this.faceLight) {
      this.bounce.position.copy(this.faceLight.pos);
      this.bounce.intensity = this.faceLight.i;
    }
    this.dustU.time.value = this.time;
    this.dustU.base.value = this.floorY;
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
    const room = this.house.roomAt(this.pos.x, this.pos.z, this.level);
    this.room = room;
    this.outdoors = this.level === 0 && (!room || room === "porch");
    this.house.refs.mirror.visible = this.level === 0 && (room === "bath" || room === "hall" && this.pos.x < 3.2);
    this.rain.visible = this.outdoors && !this.camOverride;
    this.rainU.time.value = this.time;
    this.rainU.center.value.copy(cam.position);
    if (this.house.grassTime) this.house.grassTime.value = this.time;
    this.sound.setRoom && this.sound.setRoom(this.outdoors ? "outside" : this.level === -1 ? "basement" : this.level === 1 ? "attic" : room || "hall");
    if (this.outdoors !== this._wasOut) {
      this._wasOut = this.outdoors;
      this.sound.setOutdoors && this.sound.setOutdoors(this.outdoors);
      this.sound.setRain(this.outdoors ? 0.22 : this.G.memory.value ? 0.012 : 0.06);
    }
    this.updatePool();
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
    const pr = $3("prompt");
    if (this.hidden) {
      pr.innerHTML = `<b>${this.touch.active ? "USE" : "E"}</b> Come out`;
      pr.classList.add("show");
    } else if (this.target) {
      pr.innerHTML = `<b>${this.touch.active ? "USE" : "E"}</b> ${this.target.prompt(this)}`;
      pr.classList.add("show");
    } else pr.classList.remove("show");
    this.touch.update();
    this.story.update(dt);
    this.G.time.value = this.time;
  }
  use() {
    if (this.choiceCb) {
      this.choiceCb();
      return;
    }
    if (this.noteOpen) {
      this.closeNote();
      return;
    }
    if (this.codeOpen) return;
    if (this.hidden) {
      if (!this.lockMove) this.story.unhide();
      return;
    }
    if (this.target && !this.lockMove) this.target.act(this);
  }
};
Game.prototype.updatePool = function() {
  const on = this.power && !this.G.memory.value;
  const fx = this.house.fixtures, cp = this.camera.position;
  const cand = on ? fx.filter((f) => f.lv === this.level).sort((a, b) => a.pos.distanceToSquared(cp) - b.pos.distanceToSquared(cp)) : [];
  this.pool.forEach((l, i) => {
    const f = cand[i];
    if (!f) {
      l.intensity = 0;
      return;
    }
    l.position.copy(f.pos);
    l.color.set(f.color);
    l.distance = f.range;
    const fl = this.powerFlicker > 0 ? Math.random() < 0.5 ? 0.1 : 1 : 1;
    l.intensity = f.power * (this.powerLevel ?? 1) * fl;
  });
  if (this.powerFlicker > 0) this.powerFlicker -= 0.016;
};
Object.defineProperty(Game.prototype, "floorY", { get() {
  return LEVEL_Y[this.level];
} });
Game.prototype.goLevel = async function(lv, x, z, yaw, { steps = 8, surface = "wood", climb = false } = {}) {
  this.lockMove = true;
  this.busy = true;
  await this.tween(this.G.fade, "value", 1, 0.6);
  for (let i = 0; i < steps; i++) {
    this.sound.footstep(surface, null, 0.7);
    if (climb && i % 2) this.sound.creak(null, 0.25, 0.3);
    await this.wait(climb ? 0.42 : 0.34);
  }
  this.level = lv;
  this.pos.set(x, 0, z);
  this.vel.set(0, 0);
  this.yaw = yaw;
  this.pitch = 0;
  this.moon.shadow.needsUpdate = true;
  await this.tween(this.G.fade, "value", 0, 0.7);
  this.lockMove = false;
  this.busy = false;
};
var game = new Game();
window.__game = game;
prefetchSounds();
loadPeople();
prefetch([
  ["wood_floor_worn"],
  ["old_linoleum_flooring_01"],
  ["long_white_tiles"],
  ["worn_tile_floor"],
  ["decrepit_wallpaper"],
  ["painted_plaster_wall"],
  ["ceiling_interior"],
  ["wood_table_worn"],
  ["wood_cabinet_worn_long"],
  ["red_brick_03"],
  ["rough_linen", false],
  ["dirty_carpet", false],
  ["waffle_pique_cotton", false],
  ["white_plaster_02", false],
  ["curly_teddy_natural", false],
  ["weathered_plank_siding"],
  ["grey_roof_tiles"],
  ["roof_planks"],
  ["old_planks_02"],
  ["raw_plank_wall"],
  ["concrete_floor_worn_001"],
  ["concrete_block_wall"],
  ["leafy_grass"],
  ["worn_brick_path"],
  ["brown_mud_leaves_01"],
  ["bark_willow"],
  ["weathered_planks"],
  ["rough_pine_door"],
  ["rusty_metal_02"]
]);
$3("begin").addEventListener("click", start);
$3("name").addEventListener("keydown", (e) => {
  if (e.key === "Enter") start();
});
function start() {
  const n = ($3("name").value || "").trim().replace(/[<>&"']/g, "").slice(0, 14) || "Sam";
  const name = n.charAt(0).toUpperCase() + n.slice(1);
  game.sound.init();
  $3("title").classList.add("hidden");
  game.boot(name);
}
