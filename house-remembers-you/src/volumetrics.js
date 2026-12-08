// Fake volumetric light: a dusty flashlight beam and moonlight shafts through windows.
import * as THREE from 'three';

const NOISE = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fog3(vec3 p, float t){ return vn(p*2.3 + vec3(t*0.05, t*0.02, -t*0.04))*0.6 + vn(p*5.1 - vec3(t*0.03, 0.0, t*0.05))*0.4; }`;

function volMat(color, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 0 }, time: { value: 0 }, ...uniforms },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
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
      }`,
  });
}

export class Volumetrics {
  constructor(scene, house, moon) {
    this.items = [];
    // ---- flashlight beam ----
    const L = 7, ang = 0.4;
    const g = new THREE.CylinderGeometry(0.03, Math.tan(ang) * L, L, 48, 24, true);
    g.translate(0, -L / 2, 0); g.rotateX(-Math.PI / 2); // apex at origin, opening toward +z
    const along = new Float32Array(g.attributes.position.count);
    for (let i = 0; i < along.length; i++) along[i] = g.attributes.position.getZ(i) / L;
    g.setAttribute('along', new THREE.BufferAttribute(along, 1));
    this.beamMat = volMat(0xfff0d8, { near: { value: 0.9 } });
    this.beam = new THREE.Mesh(g, this.beamMat); this.beam.frustumCulled = false; this.beam.renderOrder = 5;
    scene.add(this.beam);

    // ---- moonlight shafts through windows that face the moon ----
    const dir = moon.target.position.clone().sub(moon.position).normalize();
    this.shaftMat = volMat(0x9fb6e0, { near: { value: 0.6 } });
    for (const w of house.windows) {
      const n = w.W.along === 'x' ? new THREE.Vector3(0, 0, w.W.inward) : new THREE.Vector3(w.W.inward, 0, 0);
      if (n.dot(dir) < 0.15) continue;
      const b0 = w.o.c - w.o.w / 2 + 0.05, b1 = w.o.c + w.o.w / 2 - 0.05, f = w.W.fixed;
      const P = w.W.along === 'x'
        ? [[b0, w.sill, f], [b1, w.sill, f], [b1, w.top, f], [b0, w.top, f]]
        : [[f, w.sill, b0], [f, w.sill, b1], [f, w.top, b1], [f, w.top, b0]];
      const len = w.top / Math.abs(dir.y) + 0.2;
      const pts = P.map(p => new THREE.Vector3(...p)), Q = pts.map(p => p.clone().addScaledVector(dir, len));
      const pos = [], al = [];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        for (const [v, a] of [[pts[i], 0], [pts[j], 0], [Q[j], 1], [pts[i], 0], [Q[j], 1], [Q[i], 1]]) { pos.push(v.x, v.y, v.z); al.push(a); }
      }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('along', new THREE.Float32BufferAttribute(al, 1)); sg.computeVertexNormals();
      const mesh = new THREE.Mesh(sg, this.shaftMat); mesh.renderOrder = 4; scene.add(mesh); this.items.push(mesh);
    }
    this.all = [this.beam, ...this.items];
  }
  update(t, flashPos, flashDir, flashOn, moonI, memory) {
    this.beam.position.copy(flashPos); this.beam.lookAt(flashPos.clone().add(flashDir));
    this.beamMat.uniforms.time.value = t; this.beamMat.uniforms.strength.value = 0.035 * flashOn;
    this.shaftMat.uniforms.time.value = t; this.shaftMat.uniforms.strength.value = 0.011 * moonI * (1 - memory);
  }
  setVisible(v) { this.all.forEach(o => (o.visible = v)); }
}
