(function () {
  'use strict';

  // Page elements
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game');
  var clockEl = $('clock'), dayEl = $('day');
  var manaEl = $('mana'), manaNumEl = $('manaNum');
  var toastEl = $('toast');
  var hotbarEl = $('hotbarSlots');

  if (typeof THREE === 'undefined') {
    toastEl.textContent = 'The 3D engine could not load. Check your connection and run the pen again.';
    toastEl.classList.add('show');
    return;
  }

  // 3D view
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color('#9fd8ff');

  var camera = new THREE.PerspectiveCamera(45, 3 / 2, 0.1, 2000);
  camera.position.set(0, 9.5, 10.2);
  camera.lookAt(0, 0.95, 0);

  // Light
  var hemi = new THREE.HemisphereLight('#cfe4ff', '#4a5530', 0.6);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight('#ffeccc', 1.6);
  sun.position.set(-40, 70, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -45;
  sun.shadow.camera.right = sun.shadow.camera.top = 45;
  sun.shadow.camera.near = 20; sun.shadow.camera.far = 170;
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.fog = new THREE.Fog('#9fd8ff', 120, 260);

  // The Farm Land
  var FARM = 34;
  function rand(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  function canvasTex(c, srgb) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  // The Grass with Specs of Soil
  function grassTexture() {
    var S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), r = rand(7);
    g.fillStyle = '#4e7a30'; g.fillRect(0, 0, S, S);
    for (var k = 0; k < 900; k++) {
      g.fillStyle = r() < 0.6 ? 'rgba(70,52,30,.35)' : 'rgba(40,60,22,.4)';
      g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
    }
    var shades = ['#3f6a26', '#56873a', '#6a9c45', '#4b7b2f', '#7fae52', '#365d20', '#8fbc5c', '#a3c46a'];
    g.lineCap = 'round';
    for (var j = 0; j < 26000; j++) {
      var bx = r() * S, by = r() * S, len = 3 + r() * 9, lean = (r() - 0.5) * 5;
      g.strokeStyle = shades[(r() * shades.length) | 0];
      g.globalAlpha = 0.45 + r() * 0.5;
      g.lineWidth = 0.6 + r() * 1.0;
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + lean * 0.3, by - len * 0.6, bx + lean, by - len); g.stroke();
      if (bx < 12 || bx > S - 12 || by < 12 || by > S - 12) {
        var ox = bx < 12 ? S : bx > S - 12 ? -S : 0, oy = by < 12 ? S : by > S - 12 ? -S : 0;
        g.beginPath(); g.moveTo(bx + ox, by + oy); g.lineTo(bx + ox + lean, by + oy - len); g.stroke();
      }
    }
    g.globalAlpha = 1;
    return canvasTex(c, true);
  }

  function soilTexture() {
    var W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), r = rand(3);
    var grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#4a3a22'); grd.addColorStop(0.08, '#5c4029'); grd.addColorStop(0.5, '#4a3220'); grd.addColorStop(1, '#2c1d11');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // soft blotches of different earth tones
    for (var i = 0; i < 700; i++) {
      var x = r() * W, y = r() * H, rad = 6 + r() * 40;
      var tone = ['92,66,42', '58,40,24', '110,84,58', '70,52,34', '44,30,18', '120,100,72'][i % 6];
      var bl = g.createRadialGradient(x, y, 0, x, y, rad);
      bl.addColorStop(0, 'rgba(' + tone + ',' + (0.25 + r() * 0.3) + ')'); bl.addColorStop(1, 'rgba(' + tone + ',0)');
      g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // faint sediment layers
    for (var l = 0; l < 9; l++) {
      g.strokeStyle = 'rgba(' + (l % 2 ? '30,20,10' : '125,98,66') + ',.18)'; g.lineWidth = 2 + r() * 6;
      g.beginPath(); var y0 = 40 + l * 50 + r() * 20; g.moveTo(0, y0);
      for (var x2 = 0; x2 <= W; x2 += 32) g.lineTo(x2, y0 + (r() - .5) * 8);
      g.stroke();
    }
    // clods: lit on top, shaded underneath
    for (var k = 0; k < 900; k++) {
      var cx = r() * W, cy = 20 + r() * (H - 20), cw = 2 + r() * 7, ch = 1.5 + r() * 4;
      g.fillStyle = 'rgba(20,12,6,.5)'; g.beginPath(); g.ellipse(cx + .8, cy + 1.4, cw, ch, 0, 0, 6.3); g.fill();
      g.fillStyle = ['#5e432a', '#6d5034', '#4f3822', '#7a5c3d'][k % 4]; g.beginPath(); g.ellipse(cx, cy, cw, ch, 0, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(190,160,120,.22)'; g.beginPath(); g.ellipse(cx - cw * .2, cy - ch * .4, cw * .55, ch * .35, 0, 0, 6.3); g.fill();
    }
    // grit and tiny pebbles
    for (var j = 0; j < 22000; j++) {
      var pv = r();
      g.fillStyle = pv < 0.5 ? 'rgba(18,10,4,.45)' : pv < 0.85 ? 'rgba(140,112,80,.4)' : 'rgba(170,160,150,.55)';
      var sz = pv > 0.85 ? 1 + r() * 2.2 : 0.6 + r() * 1.4;
      g.fillRect(r() * W, r() * H, sz, sz);
    }
    // fine root hairs
    for (var t = 0; t < 260; t++) {
      g.strokeStyle = 'rgba(' + (r() < .5 ? '58,40,22' : '168,138,96') + ',.6)'; g.lineWidth = 0.5 + r() * 0.8;
      var rx = r() * W, ry = r() * H * 0.6; g.beginPath(); g.moveTo(rx, ry);
      g.bezierCurveTo(rx + (r() - .5) * 20, ry + 15, rx + (r() - .5) * 20, ry + 30, rx + (r() - .5) * 16, ry + 20 + r() * 50); g.stroke();
    }
    var t2 = canvasTex(c, true); t2.wrapT = THREE.ClampToEdgeWrapping;
    return t2;
  }

  function rockTexture(banded) {
    var S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), r = rand(banded ? 23 : 17);
    g.fillStyle = '#c4bcae'; g.fillRect(0, 0, S, S);
    // mottled colour
    for (var i = 0; i < 520; i++) {
      var x = r() * S, y = r() * S, rad = 6 + r() * 50, tone = ['86,80,72', '214,206,192', '150,136,116', '118,110,102', '172,150,120'][i % 5];
      var bl = g.createRadialGradient(x, y, 0, x, y, rad);
      bl.addColorStop(0, 'rgba(' + tone + ',.4)'); bl.addColorStop(1, 'rgba(' + tone + ',0)');
      g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // layered bands for slate-like stones
    if (banded) for (var bnd = 0; bnd < 34; bnd++) {
      var by = r() * S, bh = 1 + r() * 7;
      g.fillStyle = 'rgba(' + (r() < .5 ? '60,56,52' : '200,192,178') + ',' + (0.15 + r() * 0.25) + ')';
      g.beginPath(); g.moveTo(0, by);
      for (var bx = 0; bx <= S; bx += 32) g.lineTo(bx, by + Math.sin(bx * 0.02 + bnd) * 4);
      g.lineTo(S, by + bh); for (var bx2 = S; bx2 >= 0; bx2 -= 32) g.lineTo(bx2, by + bh + Math.sin(bx2 * 0.02 + bnd) * 4);
      g.fill();
    }
    // mineral grains: dark specks, white quartz flecks and glinting mica
    for (var j = 0; j < 26000; j++) {
      var v = r(), sz = v < 0.9 ? 1 : 1 + r() * 2;
      g.fillStyle = v < 0.45 ? 'rgba(28,24,20,.45)' : v < 0.85 ? 'rgba(236,230,218,.45)' : v < 0.95 ? 'rgba(96,70,50,.5)' : 'rgba(255,250,235,.85)';
      g.fillRect(r() * S, r() * S, sz, sz);
    }
    // pale quartz veins
    for (var vn = 0; vn < 6; vn++) {
      g.strokeStyle = 'rgba(238,232,220,.55)'; g.lineWidth = 1 + r() * 2.5; g.beginPath();
      var vx = r() * S, vy = r() * S; g.moveTo(vx, vy);
      for (var q = 0; q < 8; q++) { vx += (r() - .3) * 50; vy += (r() - .5) * 30; g.lineTo(vx, vy); }
      g.stroke();
    }
    // hairline cracks: wandering, branching, tapering, sunk into the stone
    function crack(cx, cy, ang, len, w0, depth) {
      var pts = [[cx, cy]]; for (var q2 = 0; q2 < len; q2++) { ang += (r() - 0.5) * 0.9; cx += Math.cos(ang) * 3; cy += Math.sin(ang) * 3; pts.push([cx, cy]); if (depth < 2 && r() < 0.03) crack(cx, cy, ang + (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.6), len * 0.45, w0 * 0.6, depth + 1); }
      for (var seg = 1; seg < pts.length; seg++) { var t = seg / pts.length, w = w0 * (1 - t * 0.85) * (0.7 + r() * 0.6);
        g.strokeStyle = 'rgba(40,34,28,.18)'; g.lineWidth = w * 3.5; g.beginPath(); g.moveTo(pts[seg - 1][0], pts[seg - 1][1]); g.lineTo(pts[seg][0], pts[seg][1]); g.stroke();   // Soft shading round it
        g.strokeStyle = 'rgba(14,11,9,' + (0.55 + r() * 0.3) + ')'; g.lineWidth = w; g.beginPath(); g.moveTo(pts[seg - 1][0], pts[seg - 1][1]); g.lineTo(pts[seg][0], pts[seg][1]); g.stroke();
        g.strokeStyle = 'rgba(250,244,232,.22)'; g.lineWidth = Math.max(0.4, w * 0.4); g.beginPath(); g.moveTo(pts[seg - 1][0] + w * 0.6, pts[seg - 1][1] + w * 0.6); g.lineTo(pts[seg][0] + w * 0.6, pts[seg][1] + w * 0.6); g.stroke(); }   // Light catching the lower lip
    }
    g.lineCap = 'round'; for (var k = 0; k < 16; k++) crack(r() * S, r() * S, r() * 6.28, 25 + r() * 45, 0.8 + r() * 1.4, 0);
    // little pits
    for (var pt = 0; pt < 260; pt++) {
      var px = r() * S, py = r() * S, pr = 0.8 + r() * 2.4;
      g.fillStyle = 'rgba(30,26,22,.5)'; g.beginPath(); g.arc(px, py, pr, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(240,234,222,.35)'; g.beginPath(); g.arc(px + pr * .4, py + pr * .4, pr * .5, 0, 6.3); g.fill();
    }
    // crusty lichen: grey-green and orange rosettes
    for (var l = 0; l < 70; l++) {
      var lx = r() * S, ly = r() * S, lr = 3 + r() * 12, col = r() < 0.65 ? [150, 162, 108] : r() < 0.6 ? [214, 196, 132] : [206, 132, 60];
      for (var dot = 0; dot < 26; dot++) {
        var an = r() * 6.3, d2 = Math.sqrt(r()) * lr;
        g.fillStyle = 'rgba(' + col.join(',') + ',' + (0.35 + r() * 0.4) + ')';
        g.beginPath(); g.arc(lx + Math.cos(an) * d2, ly + Math.sin(an) * d2, 0.8 + r() * 2.2, 0, 6.3); g.fill();
      }
    }
    // dark weathering streaks
    for (var w2 = 0; w2 < 18; w2++) {
      var sx = r() * S, sy = r() * S * 0.6, gr = g.createLinearGradient(sx, sy, sx, sy + 120);
      gr.addColorStop(0, 'rgba(40,34,28,.28)'); gr.addColorStop(1, 'rgba(40,34,28,0)');
      g.fillStyle = gr; g.fillRect(sx - 3 - r() * 6, sy, 6 + r() * 12, 120);
    }
    return canvasTex(c, true);
  }



  // Smooth natural noise for patches and bumps
  var NP = (function () { var r = rand(29), a = []; for (var i = 0; i < 512; i++) a.push(r()); return a; })();
  function vnoise(x, z) {
    var xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    var h = function (i, j) { return NP[((i * 73 + j * 151) % 512 + 512) % 512]; };
    var u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    var a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z) { return vnoise(x, z) * 0.5 + vnoise(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + vnoise(x * 4.3 + 1, z * 4.3 + 9) * 0.2; }
  // Grass colour at a spot: lush green, olive and sun-dried straw mixed naturally
  var LAWN = new THREE.Color('#7f9a3e'), LUSH = new THREE.Color('#3d6327'), OLIVE = new THREE.Color('#5b7232'), DRY = new THREE.Color('#8f8a4a'), DARK = new THREE.Color('#2c4a1c');
  function grassColour(x, z, out) {
    var a = fbm(x * 0.06, z * 0.06), b = fbm(x * 0.17 + 40, z * 0.17 + 40), dry = Math.max(0, fbm(x * 0.045 + 90, z * 0.045 + 90) - 0.55) * 2.4;
    out.copy(LUSH).lerp(OLIVE, a).lerp(DARK, Math.max(0, 0.45 - b) * 1.2).lerp(DRY, Math.min(0.55, dry));
    return out;
  }

  var grassTime = { value: 0 }, grassCenter = { value: new THREE.Vector2(0, 0) };
  // Bare soil spots
  var soilSpots = { value: [] }, farmGrass = null, farmGround = null;
  for (var si = 0; si < 32; si++) soilSpots.value.push(new THREE.Vector3(0, 0, -1));
  var pathSpots = { value: [] }, pathBox = { value: new THREE.Vector4(0, 0, -1, -1) };
  for (var si = 0; si < 40; si++) pathSpots.value.push(new THREE.Vector3(0, 0, -1));
  function insideFarm(x, z, w, R) {
    var dx = Math.max(Math.abs(x) - (w - R), 0), dz = Math.max(Math.abs(z) - (w - R), 0);
    return dx * dx + dz * dz <= R * R;
  }
  // A point (and its outward direction) at fraction t round the farm's rounded edge
  function rimPoint(t, w, R) {
    var s = w - R, L = 8 * s + 2 * Math.PI * R, d = t * L, segs = [];
    for (var q = 0; q < 4; q++) { segs.push(['l', q]); segs.push(['c', q]); }
    for (var i = 0; i < segs.length; i++) {
      var len = segs[i][0] === 'l' ? 2 * s : Math.PI * R / 2;
      if (d <= len || i === segs.length - 1) {
        var q = segs[i][1], ang = q * Math.PI / 2, ca = Math.cos(ang), sa = Math.sin(ang), lx, lz, nx, nz;
        if (segs[i][0] === 'l') { lx = -s + d; lz = -w; nx = 0; nz = -1; }
        else { var a = -Math.PI / 2 + Math.min(d / R, Math.PI / 2); lx = s + Math.cos(a) * R; lz = -s + Math.sin(a) * R; nx = Math.cos(a); nz = Math.sin(a); }
        return { x: lx * ca - lz * sa, z: lx * sa + lz * ca, nx: nx * ca - nz * sa, nz: nx * sa + nz * ca };
      }
      d -= len;
    }
  }

  function baseHeight(x, z, w) {
    var qx = Math.abs(x) - (w - 7), qz = Math.abs(z) - (w - 7), edge = 7 - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0);   // true distance to the rounded edge, so the corners settle down too
    var fade = Math.max(0, Math.min(1, edge / 4));
    return 0.12 + fade * (0.55 + 0.28 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.7) + 0.14 * Math.sin(x * 0.23 + z * 0.17) + 0.06 * Math.sin(x * 0.61 - z * 0.47)) + 0.04 * Math.sin(x * 1.3) * Math.sin(z * 1.1);
  }

  function groundHeight(x, z, w) { return pondDip(baseHeight(x, z, w), pondT(x, z)); }

  // The Pond
  var PX = 14, PZ = 10, WY = 0, PDEEP = 1.6;
  function pondR(a) { return 1.4 * (7.6 + 1.1 * Math.sin(2 * a + 1) + 0.6 * Math.sin(3 * a + 2) + 0.35 * Math.sin(5 * a + 0.5)); }
  function pondT(x, z) { var dx = x - PX, dz = z - PZ; return Math.hypot(dx, dz) / pondR(Math.atan2(dz, dx)); }
  function pondDip(g, t) {
    if (t >= 1.35) return g;
    if (t < 1) return WY - 0.05 - PDEEP * Math.pow(1 - t * t, 2);
    var s = (t - 1) / 0.35; s = s * s * (3 - 2 * s);
    return (WY - 0.05) * (1 - s) + g * s;
  }
  (function () {
    var lo = 1e9;
    for (var i = 0; i < 96; i++) { var a = i / 96 * Math.PI * 2; [1, 1.15, 1.35].forEach(function (k) { lo = Math.min(lo, baseHeight(PX + Math.cos(a) * pondR(a) * k, PZ + Math.sin(a) * pondR(a) * k, FARM)); }); }
    WY = lo - 0.08;
  })();
  var PONDGLSL = function (P, gy) {
    return 'vec2 pd = ' + P + ' - vec2(' + PX.toFixed(2) + ', ' + PZ.toFixed(2) + '); float pa = atan(pd.y, pd.x);\n' +
      'float pt = length(pd) / (1.4 * (7.6 + 1.1 * sin(2.0 * pa + 1.0) + 0.6 * sin(3.0 * pa + 2.0) + 0.35 * sin(5.0 * pa + 0.5)));\n' +
      'if (pt < 1.0) ' + gy + ' = ' + WY.toFixed(4) + ' - 0.05 - ' + PDEEP.toFixed(2) + ' * pow(1.0 - pt * pt, 2.0);\n' +
      'else if (pt < 1.35) ' + gy + ' = mix(' + WY.toFixed(4) + ' - 0.05, ' + gy + ', smoothstep(1.0, 1.35, pt));\n';
  };

  (function buildFarm() {
    var R = 7, w = FARM;

    // Soil body with a rounded rim
    var outline = [], N = 900;
    for (var i = 0; i < N; i++) { var pp = rimPoint(i / N, w, R); outline.push(new THREE.Vector2(pp.x, -pp.z)); }
    var shape = new THREE.Shape(outline), hole = [];
    for (var hi2 = 0; hi2 < 160; hi2++) { var ha = hi2 / 160 * Math.PI * 2, hr = pondR(ha) * 1.2; hole.push(new THREE.Vector2(PX + Math.cos(ha) * hr, -(PZ + Math.sin(ha) * hr))); }
    shape.holes.push(new THREE.Path(hole));                           // room for the pond
    var body = new THREE.ExtrudeGeometry(shape, { depth: 5, steps: 22, bevelEnabled: false });
    // Crumbly earth edge that leans inward as it goes down
    var bp2 = body.attributes.position;
    for (var k = 0; k < bp2.count; k++) {
      var vx = bp2.getX(k), vy = bp2.getY(k), vz = bp2.getZ(k), down = (5 - vz) / 5;
      var len = Math.hypot(vx, vy); if (len < w * 0.5 || pondT(vx, -vy) < 1.5) continue;
      var j = (fbm(vx * 0.3 + vz * 0.25, vy * 0.3 - vz * 0.25) - 0.5) * (0.5 + down * 1.6) + (vnoise(vx * 1.7, vy * 1.7 + vz) - 0.5) * 0.35 + (vnoise(vx * 4.3 + vz * 3, vy * 4.3 - vz * 3) - 0.5) * 0.22 - down * down * 0.7;
      if (vz > 4.99) j = -0.12 - vnoise(vx * 0.9, vy * 0.9) * 0.2;   // the top edge sits just inside the grass, so no bare ledge shows
      bp2.setXYZ(k, vx + vx / len * j, vy + vy / len * j, vz);
    }
    body.computeVertexNormals();
    // Smooth the earth's shading (the sides are built from separate pieces)
    var nrm = body.attributes.normal, acc = {};
    for (var k4 = 0; k4 < bp2.count; k4++) {
      var key = Math.round(bp2.getX(k4) * 50) + ',' + Math.round(bp2.getY(k4) * 50) + ',' + Math.round(bp2.getZ(k4) * 50);
      var a4 = acc[key] || (acc[key] = [0, 0, 0]); a4[0] += nrm.getX(k4); a4[1] += nrm.getY(k4); a4[2] += nrm.getZ(k4);
    }
    for (var k5 = 0; k5 < bp2.count; k5++) {
      var a5 = acc[Math.round(bp2.getX(k5) * 50) + ',' + Math.round(bp2.getY(k5) * 50) + ',' + Math.round(bp2.getZ(k5) * 50)];
      var l5 = Math.hypot(a5[0], a5[1], a5[2]) || 1; nrm.setXYZ(k5, a5[0] / l5, a5[1] / l5, a5[2] / l5);
    }
    var bc2 = new Float32Array(bp2.count * 3);
    for (var k2 = 0; k2 < bp2.count; k2++) {
      var dz2 = (5 - bp2.getZ(k2)) / 5, cr = vnoise(bp2.getX(k2) * 0.8, bp2.getY(k2) * 0.8 + bp2.getZ(k2));
      var lv = (1.25 - dz2 * 0.45) * (0.8 + cr * 0.3);
      var moss = Math.max(0, 1 - dz2 * 4.5) * Math.max(0, cr - 0.35) * 1.8;
      bc2[k2 * 3] = lv * (1 - moss * 0.45); bc2[k2 * 3 + 1] = lv * (0.96 + moss * 0.25); bc2[k2 * 3 + 2] = lv * (0.92 - moss * 0.4);
    }
    body.setAttribute('color', new THREE.BufferAttribute(bc2, 3));
    var side = soilTexture(); side.repeat.set(0.2, -0.2); side.offset.set(0, 0.2);
    var bodyMesh = new THREE.Mesh(body, [new THREE.MeshLambertMaterial({ color: '#120b06' }), new THREE.MeshStandardMaterial({ map: side, bumpMap: side, bumpScale: 0.2, roughness: 1, vertexColors: true })]);
    bodyMesh.rotation.x = -Math.PI / 2;
    bodyMesh.position.y = -5;
    bodyMesh.receiveShadow = true;
    scene.add(bodyMesh);

    // Gently rolling grass ground, shaded in large natural patches
    var N = 150, geo = new THREE.PlaneGeometry(w * 2, w * 2, N, N);
    geo.rotateX(-Math.PI / 2);
    var pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), z = pos.getZ(i);
      if (!insideFarm(x, z, w, R)) {
        var cx = Math.sign(x) * (w - R), cz = Math.sign(z) * (w - R), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
        x = cx + dx / d * R; z = cz + dz / d * R;
      }
      var qx2 = Math.abs(x) - (w - R), qz2 = Math.abs(z) - (w - R), sd = R - Math.hypot(Math.max(qx2, 0), Math.max(qz2, 0)) - Math.min(Math.max(qx2, qz2), 0), lip = Math.max(0, 1 - sd / 0.5);
      pos.setXYZ(i, x, groundHeight(x, z, w) - 0.2 * lip * lip, z);   // the turf rolls down over the edge
      grassColour(x, z, c).lerp(LAWN, 0.45).multiplyScalar(1.1);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    var tex = grassTexture(); tex.repeat.set(w * 2 / 1.6, w * 2 / 1.6);
    farmGround = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.95 })); farmGround.receiveShadow = true;
    scene.add(farmGround);

    // Real grass blades that sway in the breeze
    // Each piece of grass is a little tuft of five blades
    var blade = new THREE.BufferGeometry(), bp = [], bc = [], bi = [], tr = rand(5);
    for (var tb = 0; tb < 5; tb++) {
      var bw = 0.011 + tr() * 0.006, h = 0.65 + tr() * 0.35, lean = 0.04 + tr() * 0.1, ang = tr() * Math.PI * 2;
      var ox = (tr() - 0.5) * 0.05, oz = (tr() - 0.5) * 0.05, ca = Math.cos(ang), sa = Math.sin(ang), base = bp.length / 3;
      [[-bw, 0, 0], [bw, 0, 0], [-bw * 0.7, 0.45 * h, lean * 0.3], [bw * 0.7, 0.45 * h, lean * 0.3], [0, h, lean]].forEach(function (v) {
        bp.push(ox + v[0] * ca + v[2] * sa, v[1], oz - v[0] * sa + v[2] * ca);
      });
      var tint = 0.85 + tr() * 0.3;
      bc.push(0.18 * tint, 0.2 * tint, 0.1 * tint, 0.18 * tint, 0.2 * tint, 0.1 * tint, 0.42 * tint, 0.46 * tint, 0.26 * tint, 0.42 * tint, 0.46 * tint, 0.26 * tint, 0.72 * tint, 0.74 * tint, 0.5 * tint);
      bi.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
    blade.setIndex(bi);
    blade.computeVertexNormals();
    var mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = grassTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n' +
        'vec4 bw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);\n' +
        'float sway = sin(uTime * 1.5 + bw.x * 0.3 + bw.z * 0.22) * 0.6 + sin(uTime * 2.6 + bw.x * 0.9 - bw.z * 0.7) * 0.25;\n' +
        'transformed.x += sway * position.y * position.y * 0.07;\n' +
        'transformed.z += sway * position.y * position.y * 0.035;');
    };
    var COUNT = 220000, FRINGE = 13000, grass = new THREE.InstancedMesh(blade, mat, COUNT + FRINGE), r = rand(11);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3(), tint = new THREE.Color(), placed = 0;
    while (placed < COUNT) {
      var bx = (r() * 2 - 1) * (w - 0.15), bz = (r() * 2 - 1) * (w - 0.15);
      if (!insideFarm(bx, bz, w - 0.15, R - 0.15)) continue;
      var ptt = pondT(bx, bz); if (ptt < 1.07 || (ptt < 1.16 && r() > (ptt - 1.07) / 0.09)) continue;   // no grass in the water
      var hgt = 0.05 + r() * r() * 0.09;
      e.set((r() - 0.5) * 0.5, r() * Math.PI * 2, (r() - 0.5) * 0.5); q.setFromEuler(e);
      p.set(bx, groundHeight(bx, bz, w) - 0.02, bz); sc.set(1.5 + r() * 0.9, hgt * 1.2, 1);
      m.compose(p, q, sc); grass.setMatrixAt(placed, m);
      grassColour(bx, bz, tint).multiplyScalar(1.55 + (r() - 0.5) * 0.6);
      if (r() < 0.06) tint.lerp(DRY, 0.6).multiplyScalar(1.3);
      grass.setColorAt(placed, tint);
      placed++;
    }
    var axis = new THREE.Vector3(), qt = new THREE.Quaternion(), qy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (var f = 0; f < FRINGE; f++) {
      var rp = rimPoint(r(), w, R), inset = r() * 0.5;
      var fx = rp.x - rp.nx * inset, fz = rp.z - rp.nz * inset;
      qy.setFromAxisAngle(up, r() * Math.PI * 2);
      axis.set(rp.nz, 0, -rp.nx).normalize();
      var hang = f > 9000;
      if (hang) { fx = rp.x + rp.nx * 0.08; fz = rp.z + rp.nz * 0.08; }
      qt.setFromAxisAngle(axis, hang ? 1.7 + r() * 0.9 : 0.5 + r() * 1.0 + (0.5 - inset) * 0.6);
      q.copy(qt).multiply(qy);
      p.set(fx, hang ? 0.05 : groundHeight(fx, fz, w) - 0.05, fz); sc.set(0.9 + r() * 0.6, hang ? 0.15 + r() * r() * 0.45 : 0.08 + r() * 0.16, 1);
      m.compose(p, q, sc); grass.setMatrixAt(COUNT + f, m);
      grassColour(fx, fz, tint).multiplyScalar(1.7 + (r() - 0.5) * 0.7);
      if (r() < 0.12) tint.lerp(DRY, 0.6).multiplyScalar(1.3);
      grass.setColorAt(COUNT + f, tint);
    }
    grass.instanceMatrix.needsUpdate = true;
    scene.add(grass); farmGrass = grass;

    // Thick lawn around wherever she is: a deep carpet of grass that moves along with her, so no bare ground shows
    function addLawn(TILE, NEAR, size, inner, seed, hole) {
    var ng = new THREE.InstancedBufferGeometry();
    ng.index = blade.index; ng.setAttribute('position', blade.attributes.position); ng.setAttribute('color', blade.attributes.color); ng.setAttribute('normal', blade.attributes.normal);
    var aOff = new Float32Array(NEAR * 2), aRot = new Float32Array(NEAR), aScl = new Float32Array(NEAR * 2), aCol = new Float32Array(NEAR * 3), nr = rand(seed), nc = new THREE.Color();
    for (var ni = 0; ni < NEAR; ni++) {
      var gx = (nr() - 0.5) * TILE, gz = (nr() - 0.5) * TILE;
      aOff[ni * 2] = gx; aOff[ni * 2 + 1] = gz; aRot[ni] = nr() * Math.PI * 2;
      aScl[ni * 2] = (0.9 + nr() * 0.6) * size; aScl[ni * 2 + 1] = (0.06 + nr() * nr() * 0.08) * Math.sqrt(size);
      grassColour(gx * 3.1, gz * 3.1, nc).multiplyScalar(1.55 + (nr() - 0.5) * 0.6);
      if (nr() < 0.05) nc.lerp(DRY, 0.5).multiplyScalar(1.2);
      aCol[ni * 3] = nc.r; aCol[ni * 3 + 1] = nc.g; aCol[ni * 3 + 2] = nc.b;
    }
    ng.setAttribute('aOff', new THREE.InstancedBufferAttribute(aOff, 2));
    ng.setAttribute('aRot', new THREE.InstancedBufferAttribute(aRot, 1));
    ng.setAttribute('aScl', new THREE.InstancedBufferAttribute(aScl, 2));
    ng.setAttribute('aCol', new THREE.InstancedBufferAttribute(aCol, 3));
    ng.instanceCount = NEAR;
    var nmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    nmat.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = grassTime; sh.uniforms.uCenter = grassCenter; sh.uniforms.uTile = { value: TILE }; sh.uniforms.uInner = { value: inner }; sh.uniforms.uHole = { value: hole };
      sh.uniforms.uFarm = { value: w }; sh.uniforms.uRound = { value: R }; sh.uniforms.uSoil = soilSpots; sh.uniforms.uPath = pathSpots; sh.uniforms.uPBox = pathBox;
      sh.vertexShader = 'uniform float uTime; uniform vec2 uCenter; uniform float uTile; uniform float uInner; uniform float uHole; uniform float uFarm; uniform float uRound; uniform vec3 uSoil[32]; uniform vec3 uPath[40]; uniform vec4 uPBox;\n' +
        'attribute vec2 aOff; attribute float aRot; attribute vec2 aScl; attribute vec3 aCol;\n' +
        sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= aCol;').replace('#include <begin_vertex>',
        'vec3 transformed = vec3(position);\n' +
        'vec2 wp = aOff + uTile * floor((uCenter - aOff) / uTile + 0.5);\n' +
        'float fade = (1.0 - smoothstep(uTile * uInner, uTile * 0.48, length(wp - uCenter))) * (uHole > 0.0 ? smoothstep(uHole * 0.6, uHole, length(wp - uCenter)) : 1.0);\n' +
        'vec2 q = max(abs(wp) - (uFarm - uRound), 0.0);\n' +
        'float onIsland = step(length(q), uRound - 0.35);\n' +
        'vec2 eq = abs(wp) - (uFarm - uRound); float edgeD = uRound - length(max(eq, 0.0)) - min(max(eq.x, eq.y), 0.0), hf = clamp(edgeD / 4.0, 0.0, 1.0);\n' +
        'float gy = 0.12 + hf * (0.55 + 0.28 * sin(wp.x * 0.11 + 1.3) * cos(wp.y * 0.09 - 0.7) + 0.14 * sin(wp.x * 0.23 + wp.y * 0.17) + 0.06 * sin(wp.x * 0.61 - wp.y * 0.47)) + 0.04 * sin(wp.x * 1.3) * sin(wp.y * 1.1);\n' +
        PONDGLSL('wp', 'gy') + 'onIsland *= step(1.07, pt) * step(fract(aRot * 5.31), (pt - 1.07) / 0.09) * step(0.04, fade);\n' +
        'float bare = 1.0, jit = fract(aRot * 7.13);\n' +
        'float dryc = 1.0;\n' +
        'for (int i = 0; i < 32; i++) { vec3 sp = uSoil[i]; if (sp.z > 0.0) { float sd = length(wp - sp.xy); bare = min(bare, smoothstep(sp.z * 0.45, sp.z * (1.3 + jit * 0.7), sd)); dryc = min(dryc, smoothstep(sp.z * 0.45, sp.z * 2.2, sd)); } }\n' +
        'if (fract(aRot * 3.71) < 0.12) bare = max(bare, 0.35 + jit * 0.25);\n' +
        'if (wp.x > uPBox.x && wp.x < uPBox.z && wp.y > uPBox.y && wp.y < uPBox.w) for (int i = 0; i < 40; i++) { vec3 ps = uPath[i]; if (ps.z > 0.0) { float pd = length(wp - ps.xy); bare = min(bare, pd < ps.z * 0.95 ? 0.0 : mix(0.4, 1.0, smoothstep(ps.z * 0.95, ps.z * 1.3, pd))); } }\n' +
        'vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(1.1, 0.9, 0.55), (1.0 - dryc) * 0.75);\n' +
        'transformed.xz *= aScl.x; transformed.y *= aScl.y * fade * onIsland * bare;\n' +
        'transformed.xz *= onIsland;\n' +
        'float cr = cos(aRot), sr = sin(aRot);\n' +
        'transformed.xz = vec2(cr * transformed.x - sr * transformed.z, sr * transformed.x + cr * transformed.z);\n' +
        'float sway = sin(uTime * 1.5 + wp.x * 0.3 + wp.y * 0.22) * 0.6 + sin(uTime * 2.6 + wp.x * 0.9 - wp.y * 0.7) * 0.25;\n' +
        'float ty = transformed.y / max(aScl.y, 0.001);\n' +
        'transformed.x += sway * ty * ty * 0.012; transformed.z += sway * ty * ty * 0.006;\n' +
        'transformed += vec3(wp.x, gy - 0.01, wp.y);');
    };
    var nearGrass = new THREE.Mesh(ng, nmat); nearGrass.frustumCulled = false;
    scene.add(nearGrass);
    }
    addLawn(28, 130000, 1, 0.18, 77, 0);

    // Stones set into the earth edge: rounded river stones, angular chunks, flat slates and small pebbles
    var rockTex = rockTexture(false), slateTex = rockTexture(true);
    var rr = rand(41), rq = new THREE.Quaternion(), re = new THREE.Euler(), rs = new THREE.Vector3(), rpv = new THREE.Vector3(), rc = new THREE.Color();
    var PAL = ['#8d8478', '#9c8f7c', '#6f6a66', '#a38c6e', '#7b6a5a', '#5d5a58', '#b0a48e'];
    var KINDS = [
      { detail: 4, sx: 1, sy: 0.7, sz: 0.95, rough: 0.5, flat: false, count: 75, size: [0.18, 0.6] },
      { detail: 2, sx: 1, sy: 0.85, sz: 0.9, rough: 0.75, flat: true, ridged: true, count: 65, size: [0.16, 0.55] },
      { detail: 3, sx: 1.2, sy: 0.32, sz: 0.9, rough: 0.6, flat: true, slate: true, count: 50, size: [0.2, 0.6] },
      { detail: 2, sx: 1, sy: 0.75, sz: 1, rough: 0.4, flat: false, count: 150, size: [0.05, 0.13] }
    ];
    KINDS.forEach(function (K, kind) {
      var rockGeo = new THREE.IcosahedronGeometry(1, K.detail), rpz = rockGeo.attributes.position, rcol = new Float32Array(rpz.count * 3);
      for (var v = 0; v < rpz.count; v++) {
        var vx3 = rpz.getX(v), vy3 = rpz.getY(v), vz3 = rpz.getZ(v), o = kind * 17;
        var bump = fbm(vx3 * 1.2 + vz3 * 0.7 + o, vy3 * 1.2 - vz3 * 0.5 + o);
        var fine = (vnoise(vx3 * 6 + vz3 * 4 + o, vy3 * 6 - vz3 * 3) - 0.5) * 0.06 + (vnoise(vx3 * 13 + o, vy3 * 13 + vz3 * 9) - 0.5) * 0.025;
        if (K.ridged) bump = 1 - Math.abs(bump * 2 - 1) * 0.9;
        var f3 = 1 - K.rough * 0.35 + bump * K.rough * 0.7 + fine;
        if (K.ridged && vx3 + vy3 * 0.6 > 0.55) f3 *= 0.86;
        rpz.setXYZ(v, vx3 * f3 * K.sx, vy3 * f3 * K.sy, vz3 * f3 * K.sz);
        var ao = 0.55 + bump * 0.5 + fine * 3, dirt = Math.max(0, -vy3 - 0.15) * 1.2, moss = Math.max(0, vy3 - 0.45) * Math.max(0, vnoise(vx3 * 3 + o, vz3 * 3) - 0.45) * 5;
        rcol[v * 3] = ao * (1 - dirt * 0.4) * (1 - moss * 0.45); rcol[v * 3 + 1] = ao * (1 - dirt * 0.5) * (1 + moss * 0.15); rcol[v * 3 + 2] = ao * (1 - dirt * 0.62) * (1 - moss * 0.55);
      }
      rockGeo.setAttribute('color', new THREE.BufferAttribute(rcol, 3));
      rockGeo.computeVertexNormals();
      var tx = K.slate ? slateTex : rockTex, mat = new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 0.08, roughness: 0.82, metalness: 0.02, vertexColors: true, flatShading: K.flat });
      var rocks = new THREE.InstancedMesh(rockGeo, mat, K.count);
      for (var n2 = 0; n2 < K.count; n2++) {
        var rim = rimPoint(rr(), w, R), dep = 0.4 + rr() * 4.2, dn = dep / 5;
        var big = K.size[0] + rr() * rr() * (K.size[1] - K.size[0]);
        var out = -dn * dn * 0.7 + 0.08 + big * 0.15;
        rpv.set(rim.x + rim.nx * out, -dep, rim.z + rim.nz * out);
        re.set((rr() - 0.5) * (kind === 2 ? 0.5 : 1.2), rr() * 6.3, (rr() - 0.5) * (kind === 2 ? 0.4 : 1.2)); rq.setFromEuler(re);
        rs.set(big * (0.85 + rr() * 0.5), big * (0.75 + rr() * 0.5), big * (0.85 + rr() * 0.5));
        m.compose(rpv, rq, rs); rocks.setMatrixAt(n2, m);
        rc.set(PAL[(rr() * PAL.length) | 0]).multiplyScalar(0.85 + rr() * 0.35); rocks.setColorAt(n2, rc);
      }
      rocks.castShadow = true; rocks.receiveShadow = true;
      scene.add(rocks);
    });

    // Roots hanging from under the grass
    var rootPts = [], rr2 = rand(53);
    for (var t2 = 0; t2 < 220; t2++) {
      var rim2 = rimPoint(rr2(), w, R), L2 = 0.25 + rr2() * rr2() * 1.2, x2 = rim2.x + rim2.nx * 0.12, z2 = rim2.z + rim2.nz * 0.12, y2 = -0.05;
      var wob = (rr2() - 0.5) * 0.5, segs2 = 8;
      for (var g2 = 0; g2 < segs2; g2++) {
        var k3 = (g2 + 1) / segs2, dn3 = (k3 * L2) / 5;
        var nx2 = rim2.x + rim2.nx * (0.12 - dn3 * dn3 * 0.7 + Math.sin(k3 * 9 + t2) * 0.05) + rim2.nz * wob * k3;
        var nz2 = rim2.z + rim2.nz * (0.12 - dn3 * dn3 * 0.7 + Math.sin(k3 * 9 + t2) * 0.05) - rim2.nx * wob * k3;
        var ny2 = -k3 * L2;
        rootPts.push(x2, y2, z2, nx2, ny2, nz2); x2 = nx2; y2 = ny2; z2 = nz2;
      }
    }
    var rootGeo = new THREE.BufferGeometry(); rootGeo.setAttribute('position', new THREE.Float32BufferAttribute(rootPts, 3));
    scene.add(new THREE.LineSegments(rootGeo, new THREE.LineBasicMaterial({ color: '#5a4430' })));
  })();

  // The Dawn Tree
  var TREE_X = -24, TREE_Z = -24;
  var dawn = (function () {
    var r = rand(4242), tree = new THREE.Group(), baseY = groundHeight(TREE_X, TREE_Z, FARM);
    tree.position.set(TREE_X, baseY, TREE_Z); tree.rotation.y = 0.4;
    function localGround(x, z) { var c = Math.cos(0.4), s = Math.sin(0.4); return groundHeight(TREE_X + x * c + z * s, TREE_Z - x * s + z * c, FARM) - baseY; }
    function paint(w, h, fn, srgb) { var c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return canvasTex(c, srgb); }
    // Soft Glow
    function glowTex(stops) {
      var S = 64, d = new Uint8Array(S * S * 4);
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
        var t = Math.hypot((x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5) * 2, a = stops[stops.length - 1][1];
        for (var i = 1; i < stops.length; i++) if (t <= stops[i][0]) { a = stops[i - 1][1] + (stops[i][1] - stops[i - 1][1]) * (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]); break; }
        var k = (y * S + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      }
      var tx = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.needsUpdate = true; return tx;
    }
    var GLOW = glowTex([[0, 1], [0.3, 0.45], [1, 0]]);
    function glow(col, size, op) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.set(size, size, 1); return sp;
    }

    // Bark
    var BW = 256, BH = 512;
    function barkPaint(g, bump) {
      g.fillStyle = bump ? '#808080' : '#5e3f5f'; g.fillRect(0, 0, BW, BH);
      function wrapStroke(fn) { for (var ox = -BW; ox <= BW; ox += BW) for (var oy = -BH; oy <= BH; oy += BH) fn(ox, oy); }
      var rr = rand(7);
      for (var i = 0; i < 520; i++) {
        var x = rr() * BW, y = rr() * BH, len = 20 + rr() * 70, wd = 3 + rr() * 9, lt = rr();
        var col = bump ? 'rgba(' + (140 + lt * 90 | 0) + ',' + (140 + lt * 90 | 0) + ',' + (140 + lt * 90 | 0) + ',.5)'
          : 'rgba(' + (110 + lt * 60 | 0) + ',' + (74 + lt * 44 | 0) + ',' + (112 + lt * 52 | 0) + ',.45)';
        g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round';
        wrapStroke(function (ox, oy) { g.beginPath(); g.moveTo(x + ox, y + oy); g.bezierCurveTo(x + ox + 4, y + oy + len * 0.3, x + ox - 4, y + oy + len * 0.7, x + ox + (lt - 0.5) * 6, y + oy + len); g.stroke(); });
      }
      for (var f = 0; f < 70; f++) {                                   // fissures
        var fx = rr() * BW, fy = rr() * BH, fl = 60 + rr() * 200, fw = 1 + rr() * 3.5, j1 = rr() * 6, j2 = rr() * 6;
        g.strokeStyle = bump ? 'rgba(0,0,0,.9)' : 'rgba(26,12,26,.85)'; g.lineWidth = fw;
        wrapStroke(function (ox, oy) {
          g.beginPath();
          for (var s = 0; s <= 12; s++) { var k = s / 12, px = fx + ox + Math.sin(k * 5 + j1) * 5 + Math.sin(k * 13 + j2) * 1.6, py = fy + oy + k * fl; if (s) g.lineTo(px, py); else g.moveTo(px, py); }
          g.stroke();
        });
        if (!bump) { g.strokeStyle = 'rgba(206,168,206,.18)'; g.lineWidth = 1; wrapStroke(function (ox, oy) { g.beginPath(); g.moveTo(fx + ox + fw + 1, fy + oy); g.lineTo(fx + ox + fw + 1 + Math.sin(j1) * 4, fy + oy + fl); g.stroke(); }); }
      }
      for (var l = 0; l < 260; l++) {                                  // lenticels
        var lx = rr() * BW, ly = rr() * BH, lw = 4 + rr() * 9;
        g.fillStyle = bump ? 'rgba(40,40,40,.6)' : 'rgba(' + (150 + rr() * 50 | 0) + ',120,140,.35)';
        g.fillRect(lx, ly, lw, 1 + rr());
      }
      if (!bump) for (var m = 0; m < 900; m++) { var v = rr(); g.fillStyle = 'rgba(' + (v < 0.5 ? '20,10,22' : '220,190,220') + ',' + (0.05 + rr() * 0.1) + ')'; g.fillRect(rr() * BW, rr() * BH, 1 + rr() * 2, 1 + rr() * 2); }
    }
    var bark = paint(BW, BH, function (g) { barkPaint(g, false); }, true), barkBump = paint(BW, BH, function (g) { barkPaint(g, true); });
    // Glowing veins winding up the bark, with fine forks
    function veinPaint(g, w, h, soft) {
      var barkR = rand(19);
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
      for (var i = 0; i < 5; i++) {
        var x0 = barkR() * w, p1 = barkR() * 6.28, p2 = barkR() * 6.28, jag = [];
        for (var j = 0; j < h / 8; j++) jag.push((barkR() - 0.5) * 4);
        var vx = function (y, ox) { var k = y / h * Math.PI * 2, n = ((y / 8) % jag.length + jag.length) % jag.length; return x0 + ox + Math.sin(k + p1) * 10 + Math.sin(k * 3 + p2) * 4 + jag[n]; };
        (soft ? [[26, 'rgba(255,90,210,.16)', 26], [13, 'rgba(255,120,220,.3)', 16], [5, 'rgba(255,180,240,.6)', 8]]
          : [[8, 'rgba(255,120,220,.35)', 10], [2.6, 'rgba(255,180,240,1)', 5], [1.1, '#fff', 0]]).forEach(function (L) {
          g.lineWidth = L[0]; g.strokeStyle = L[1]; g.shadowColor = '#ff8fe0'; g.shadowBlur = L[2];
          for (var ox = -w; ox <= w; ox += w) { g.beginPath(); for (var y = -16; y <= h + 16; y += 8) { if (y === -16) g.moveTo(vx(y, ox), y); else g.lineTo(vx(y, ox), y); } g.stroke(); }
        });
        g.shadowBlur = soft ? 10 : 3; g.strokeStyle = soft ? 'rgba(255,140,225,.35)' : 'rgba(255,200,245,.85)'; g.lineWidth = soft ? 4 : 1;
        for (var b = 0; b < 7; b++) { var by = barkR() * h, bx = vx(by, 0), dir = barkR() < 0.5 ? -1 : 1; g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + dir * 6, by + 8, bx + dir * (8 + barkR() * 8), by + 16 + barkR() * 14); g.stroke(); }
      }
      g.shadowBlur = 0;
    }
    var veins = paint(128, 512, function (g, w, h) { veinPaint(g, w, h, false); }), veinGlow = paint(128, 512, function (g, w, h) { veinPaint(g, w, h, true); });
    var barkMat = new THREE.MeshStandardMaterial({ map: bark, bumpMap: barkBump, bumpScale: 0.06, roughness: 0.88, vertexColors: true,
      emissive: new THREE.Color('#ff7ad8'), emissiveMap: veins, emissiveIntensity: 0.6 });

    // Wood: smooth tapering tubes that twist and ripple, all joined into one mesh
    var wood = [];
    function limb(points, r0, r1, opt) {
      opt = opt || {};
      var curve = new THREE.CatmullRomCurve3(points), L = opt.segs || 14, R = opt.sides || 12, len = curve.getLength();
      var fr = curve.computeFrenetFrames(L, false), pos = [], uv = [], idx = [];
      var uRep = Math.max(1, Math.round(r0 * 5)), vRate = uRep / (2 * Math.PI * r0) * 0.5;
      for (var i = 0; i <= L; i++) {
        var t = i / L, c = curve.getPointAt(t), N = fr.normals[i], Bn = fr.binormals[i];
        var rad0 = r0 + (r1 - r0) * Math.pow(t, 0.8);
        for (var j = 0; j <= R; j++) {
          var a = j / R * Math.PI * 2 + (opt.twist || 0) * t;
          var rad = opt.radius ? opt.radius(t, c.y, Math.atan2(N.z * Math.cos(a) + Bn.z * Math.sin(a), N.x * Math.cos(a) + Bn.x * Math.sin(a))) : rad0;
          var rr2 = rad * (1 + (opt.ridge || 0.05) * Math.sin(a * (opt.lobes || 5) + t * 3) + 0.04 * Math.sin(a * 11 + t * 17));
          var ca = Math.cos(a), sa = Math.sin(a);
          pos.push(c.x + (N.x * ca + Bn.x * sa) * rr2, c.y + (N.y * ca + Bn.y * sa) * rr2, c.z + (N.z * ca + Bn.z * sa) * rr2);
          uv.push(j / R * uRep, t * len * vRate);
        }
      }
      // faces turned outward, whichever way the frame spins
      var c1 = curve.getPointAt(0), q0 = new THREE.Vector3().fromArray(pos, 0), q1 = new THREE.Vector3().fromArray(pos, (R + 1) * 3), q2 = new THREE.Vector3().fromArray(pos, 3);
      var out = q1.clone().sub(q0).cross(q2.clone().sub(q0)).dot(q0.clone().sub(c1)) > 0;
      for (var i2 = 0; i2 < L; i2++) for (var j2 = 0; j2 < R; j2++) { var a2 = i2 * (R + 1) + j2, b2 = a2 + R + 1; if (out) idx.push(a2, b2, a2 + 1, b2, b2 + 1, a2 + 1); else idx.push(a2, a2 + 1, b2, b2, a2 + 1, b2 + 1); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals();
      // close the seam: average normals where the ring wraps
      var nm = g.attributes.normal;
      for (var i3 = 0; i3 <= L; i3++) { var s0 = i3 * (R + 1), s1 = s0 + R; var nx = nm.getX(s0) + nm.getX(s1), ny = nm.getY(s0) + nm.getY(s1), nz = nm.getZ(s0) + nm.getZ(s1), nl = Math.hypot(nx, ny, nz) || 1; nm.setXYZ(s0, nx / nl, ny / nl, nz / nl); nm.setXYZ(s1, nx / nl, ny / nl, nz / nl); }
      wood.push(g);
      return curve;
    }
    function V(x, y, z) { return new THREE.Vector3(x, y, z); }

    // Trunk: one smooth piece that swells into buttresses where each root leaves it
    var TRUNK_H = 4.4, roots = [];
    for (var d = 0; d < 7; d++) roots.push({ a: d / 7 * Math.PI * 2 + r() * 0.4, l: 2.0 + r() * 0.9, w: (r() - 0.5) * 0.5 });
    limb([V(0, -0.4, 0), V(0.05, 1.2, 0.04), V(0.16, 2.6, -0.05), V(0.08, TRUNK_H, 0)], 0.6, 0.36, {
      segs: 40, sides: 64, twist: 1.6, lobes: 6, ridge: 0.09,
      radius: function (t, y, a) {
        var h = Math.max(0, y), b = 0;
        roots.forEach(function (rt) { b += Math.pow(Math.max(0, Math.cos(a - rt.a)), 14); });
        return 0.6 * (1 - 0.4 * h / TRUNK_H) + 0.12 * Math.exp(-h * 3) + 0.7 * Math.exp(-h * 1.7) * b;
      }
    });
    // Roots: running on from each buttress, half-buried in the soil, then diving under it; side roots fork off and dig in too
    var rr = rand(321), mounds = [];
    function at(x, z, up) { return V(x, localGround(x, z) + up, z); }
    roots.forEach(function (rt) {
      var rx = Math.cos(rt.a), rz = Math.sin(rt.a), rl = rt.l, wob = rt.w, sx = -rz, sz = rx;
      function pt(d, side, up) { return at(rx * d + sx * side, rz * d + sz * side, up); }
      var main = limb([V(rx * 0.3, 1.1, rz * 0.3), V(rx * 0.72, 0.45, rz * 0.72), pt(1.25, 0, 0.1), pt(rl * 0.5, wob * 0.3, 0.0), pt(rl * 0.78, wob * 0.8, -0.12), pt(rl * 1.05, wob, -0.5)], 0.3, 0.03, {
        segs: 30, sides: 14, lobes: 3, ridge: 0.06,
        radius: function (t) { return t < 0.25 ? 0.08 + 0.22 * Math.sin(t / 0.25 * Math.PI / 2) : 0.3 - 0.27 * Math.pow((t - 0.25) / 0.75, 0.7); } });
      mounds.push([main.getPoint(0.8), rt.a, 0.24]);
      for (var k = 0; k < 2; k++) {
        var f = 0.38 + rr() * 0.2, from = main.getPoint(f), sa = rt.a + (k ? 1 : -1) * (0.6 + rr() * 0.5), sl = 0.7 + rr() * 0.6;
        var dx = Math.cos(sa), dz = Math.sin(sa);
        var side = limb([from.clone().add(V(0, -0.04, 0)), at(from.x + dx * sl * 0.45, from.z + dz * sl * 0.45, 0.01), at(from.x + dx * sl, from.z + dz * sl, -0.35)], 0.11, 0.02, { segs: 12, sides: 9, lobes: 3, ridge: 0.06 });
        mounds.push([side.getPoint(0.62), sa, 0.12]);
      }
    });
    // Grass fading into the soil: patches of bare earth with ragged edges, the grass thinning, shortening and yellowing towards them
    // Soil patch: damp dark earth in the middle, drier and grittier towards its ragged edge, with leaf litter, twigs, pebbles, moss and roots
    function edgeAt(a) { return 0.3 + (vnoise(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 + 4) - 0.5) * 0.22 + (vnoise(Math.cos(a) * 6 + 2, Math.sin(a) * 6) - 0.5) * 0.08; }
    var patchTex = paint(512, 512, function (g, w) {
      var c = w / 2;
      // Earth, pixel by pixel: damp and dark in the middle, drier and paler outward, with a soft grainy edge that breaks up into the grass
      var img = g.createImageData(w, w), D = img.data;
      for (var py = 0; py < w; py++) for (var px = 0; px < w; px++) {
        var u = (px - c) / w, v = (py - c) / w, d = Math.hypot(u, v), an = Math.atan2(v, u);
        var big = fbm(px * 0.012 + 3, py * 0.012 + 7), mid = vnoise(px * 0.05, py * 0.05), grain = rr();
        var edge = edgeAt(an) + (big - 0.5) * 0.12;
        var tt = Math.max(0, Math.min(1, (edge - d) / 0.2)), al = Math.max(0, Math.min(1, tt * 1.9 - 0.25 + ((grain - 0.5) * 1.2 + (mid - 0.5) * 0.7) * (1 - tt)));   // solid earth inside, breaking into grains at the edge
        var damp = Math.max(0, Math.min(1, 1 - d / 0.3)) * 0.6 + (1 - big) * 0.4;
        var r0 = 104 - damp * 58, g0 = 84 - damp * 48, b0 = 62 - damp * 36, k = 0.8 + mid * 0.3 + (grain - 0.5) * 0.3;
        var worn = Math.max(0, Math.min(1, (d - edge + 0.18) / 0.18)) * 0.65;   // trampled, half-dead grass colour where it meets the lawn
        var o = (py * w + px) * 4;
        D[o] = (r0 * k) * (1 - worn) + 84 * worn; D[o + 1] = (g0 * k) * (1 - worn) + 86 * worn; D[o + 2] = (b0 * k) * (1 - worn) + 46 * worn; D[o + 3] = al * 255;
      }
      g.putImageData(img, 0, 0);
      g.globalCompositeOperation = 'source-atop';                          // details only where there's soil
      function sprinkle(n, fn, slack, bias) { for (var i = 0; i < n; i++) { var a = rr() * 6.28, d = Math.pow(rr(), bias || 0.5) * 0.5, x = c + Math.cos(a) * d * w, y = c + Math.sin(a) * d * w; fn(x, y, d, a); } }
      sprinkle(7000, function (x, y, d) {                              // crumbs and grit, each with a tiny shadow
        var v = rr(), r = 0.5 + rr() * rr() * 2.2;
        g.fillStyle = 'rgba(10,6,3,.45)'; g.beginPath(); g.arc(x + 0.6, y + 0.7, r, 0, 6.28); g.fill();
        g.fillStyle = v < 0.5 ? 'rgba(' + (60 + rr() * 30 | 0) + ',' + (44 + rr() * 22 | 0) + ',30,.9)' : v < 0.9 ? 'rgba(' + (110 + rr() * 30 | 0) + ',' + (92 + rr() * 24 | 0) + ',70,.85)' : 'rgba(160,150,135,.85)';
        g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill();
      }, 0, 0.6);
      sprinkle(140, function (x, y) {                                  // pebbles, lit from the top left
        var r = 1.5 + rr() * 4, t = 110 + rr() * 70; g.fillStyle = 'rgba(15,10,6,.5)'; g.beginPath(); g.ellipse(x + 1, y + 1.2, r, r * 0.75, 0, 0, 6.28); g.fill();
        var pg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r); pg.addColorStop(0, 'rgb(' + (t + 50) + ',' + (t + 42) + ',' + (t + 30) + ')'); pg.addColorStop(1, 'rgb(' + (t - 40) + ',' + (t - 46) + ',' + (t - 54) + ')');
        g.fillStyle = pg; g.beginPath(); g.ellipse(x, y, r, r * 0.75, rr() * 3, 0, 6.28); g.fill();
      });
      sprinkle(170, function (x, y) {                                  // old leaves, curled and browned
        g.save(); g.translate(x, y); g.rotate(rr() * 6.28); var L = 5 + rr() * 7, h = 20 + rr() * 22;
        g.fillStyle = 'hsl(' + h + ',' + (30 + rr() * 30) + '%,' + (18 + rr() * 16) + '%)'; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -L * 0.5, L, 0); g.quadraticCurveTo(0, L * 0.5, -L, 0); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore();
      }, 0.06);
      sprinkle(26, function (x, y) {                                   // twigs
        var a = rr() * 6.28, L = 10 + rr() * 22; g.strokeStyle = 'rgb(' + (40 + rr() * 30 | 0) + ',28,20)'; g.lineWidth = 1 + rr() * 1.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.3) * L * 0.5, y + Math.sin(a + 0.3) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
        if (rr() < 0.5) { g.lineWidth *= 0.6; g.beginPath(); g.moveTo(x + Math.cos(a) * L * 0.5, y + Math.sin(a) * L * 0.5); g.lineTo(x + Math.cos(a + 0.7) * L * 0.8, y + Math.sin(a + 0.7) * L * 0.8); g.stroke(); }
      });
      sprinkle(30, function (x, y) {                                   // fine roots showing through the soil
        var a = rr() * 6.28; g.strokeStyle = 'rgba(70,50,40,.7)'; g.lineWidth = 0.7 + rr(); g.beginPath(); g.moveTo(x, y);
        for (var k = 1; k < 6; k++) { a += (rr() - 0.5) * 0.9; x += Math.cos(a) * 5; y += Math.sin(a) * 5; g.lineTo(x, y); } g.stroke();
      });
      sprinkle(900, function (x, y, d) {                               // moss creeping in from the edge
        if (d < 0.2) return; g.fillStyle = 'hsla(' + (75 + rr() * 30) + ',' + (35 + rr() * 25) + '%,' + (18 + rr() * 14) + '%,.75)'; g.beginPath(); g.arc(x, y, 0.8 + rr() * 2.2, 0, 6.28); g.fill();
      }, 0.1, 0.3);
      sprinkle(260, function (x, y, d) {                               // a few short blades still holding on
        if (d < 0.17) return; var a = -Math.PI / 2 + (rr() - 0.5) * 1.2, L = 3 + rr() * 6;
        g.strokeStyle = 'hsl(' + (70 + rr() * 30) + ',' + (35 + rr() * 20) + '%,' + (28 + rr() * 18) + '%)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
      }, 0.08, 0.3);
    }, true);
    patchTex.wrapS = patchTex.wrapT = THREE.ClampToEdgeWrapping;
    var patchMat = new THREE.MeshStandardMaterial({ map: patchTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    var spots = mounds.map(function (m) { return [m[0].x, m[0].z, m[2] * 2.8]; }); spots.push([0, 0, 3]);
    tree.updateMatrixWorld(true);
    spots.forEach(function (sp, n) {
      var pg = new THREE.PlaneGeometry(1, 1, 12, 12); pg.rotateX(-Math.PI / 2); pg.rotateY(rr() * 6.28);
      var pp2 = pg.attributes.position, D = sp[2] * 2.3;
      for (var v = 0; v < pp2.count; v++) { var X = sp[0] + pp2.getX(v) * D, Z = sp[1] + pp2.getZ(v) * D; pp2.setXYZ(v, X, localGround(X, Z) + 0.012, Z); }
      var patch = new THREE.Mesh(pg, patchMat); patch.receiveShadow = true; tree.add(patch);
      var wpos = tree.localToWorld(V(sp[0], 0, sp[1])); soilSpots.value[n].set(wpos.x, wpos.z, sp[2]);
    });
    // Small stones half-sunk in the soil
    var pebG = new THREE.IcosahedronGeometry(1, 2), pbp = pebG.attributes.position;
    for (var pv2 = 0; pv2 < pbp.count; pv2++) { var kk = 0.9 + rr() * 0.15; pbp.setXYZ(pv2, pbp.getX(pv2) * kk, pbp.getY(pv2) * kk, pbp.getZ(pv2) * kk); }
    pebG.computeVertexNormals();
    var pebbles = new THREE.InstancedMesh(pebG, new THREE.MeshStandardMaterial({ roughness: 0.85 }), 160), pn = 0, pM = new THREE.Matrix4(), pQ = new THREE.Quaternion(), pE = new THREE.Euler(), pP = new THREE.Vector3(), pS = new THREE.Vector3(), pC = new THREE.Color();
    spots.forEach(function (sp) {
      for (var k = 0; k < Math.round(sp[2] * 26); k++) {
        var a = rr() * 6.28, d = Math.sqrt(rr()) * sp[2] * 0.8, x = sp[0] + Math.cos(a) * d, z = sp[1] + Math.sin(a) * d, sz = 0.015 + rr() * rr() * 0.05;
        if (Math.hypot(x, z) < 1.05 || pn >= 160) continue;
        pE.set(rr() * 3, rr() * 3, rr() * 3); pQ.setFromEuler(pE); pP.set(x, localGround(x, z) + sz * 0.15, z); pS.set(sz * 1.3, sz * 0.7, sz);
        pM.compose(pP, pQ, pS); pebbles.setMatrixAt(pn, pM); var t = 0.2 + rr() * 0.2; pC.setRGB(t * 1.08, t, t * 0.88); pebbles.setColorAt(pn, pC); pn++;
      }
    });
    pebbles.count = pn; pebbles.castShadow = pebbles.receiveShadow = true; tree.add(pebbles);
    if (farmGrass) {                                                    // the island's grass round each patch
      var ga = farmGrass.instanceMatrix.array, gc = farmGrass.instanceColor && farmGrass.instanceColor.array;
      for (var gi2 = 0; gi2 < farmGrass.count; gi2++) {
        var gx = ga[gi2 * 16 + 12], gz = ga[gi2 * 16 + 14];
        if (Math.abs(gx - TREE_X) > 7 || Math.abs(gz - TREE_Z) > 7) continue;
        var bare = 1, dry = 1, jt = rr(), hold = rr() < 0.12;
        soilSpots.value.forEach(function (sp) { if (sp.z > 0) { var dd = Math.hypot(gx - sp.x, gz - sp.y), lo = sp.z * 0.45, hi = sp.z * (1.3 + jt * 0.7), k = Math.max(0, Math.min(1, (dd - lo) / (hi - lo))); bare = Math.min(bare, k * k * (3 - 2 * k)); var kd = Math.max(0, Math.min(1, (dd - lo) / (sp.z * 2.2 - lo))); dry = Math.min(dry, kd * kd * (3 - 2 * kd)); } });
        if (hold) bare = Math.max(bare, 0.35 + jt * 0.25);                // a few tough tufts hang on in the soil
        if (dry >= 1) continue;
        for (var e = 4; e < 7; e++) ga[gi2 * 16 + e] *= bare;
        var wd = (1 - dry) * 0.75; if (gc) { gc[gi2 * 3] *= 1 + 0.1 * wd; gc[gi2 * 3 + 1] *= 1 - 0.1 * wd; gc[gi2 * 3 + 2] *= 1 - 0.45 * wd; }
      }
      farmGrass.instanceMatrix.needsUpdate = true; if (gc) farmGrass.instanceColor.needsUpdate = true;
    }
    if (farmGround) {                                                   // the ground under the grass turns earthy towards the tree
      var fg = farmGround.geometry, fpos = fg.attributes.position, fcol = fg.attributes.color, earth = new THREE.Color('#8f6c48'), fc = new THREE.Color();
      for (var fv = 0; fv < fpos.count; fv++) {
        var vx = fpos.getX(fv), vz = fpos.getZ(fv), near = 1;
        soilSpots.value.forEach(function (sp) { if (sp.z > 0) { var kd = Math.max(0, Math.min(1, (Math.hypot(vx - sp.x, vz - sp.y) - sp.z * 0.3) / (sp.z * 1.9))); near = Math.min(near, kd); } });
        if (near >= 1) continue;
        var amt = (1 - near * near * (3 - 2 * near)) * (0.75 + 0.25 * vnoise(vx * 1.7, vz * 1.7));
        fc.fromArray(fcol.array, fv * 3).lerp(earth, Math.min(1, amt * 1.05)); fc.toArray(fcol.array, fv * 3);
      }
      fcol.needsUpdate = true;
    }
    // Branches: a leader, wide curving limbs, side branches and fine twigs; blossom gathers at their ends
    var clumps = [], hang = [];
    var leader = limb([V(0.08, 3.6, 0), V(0.3, 5.3, 0.1), V(0.1, 6.7, -0.2)], 0.38, 0.08, { twist: 0.3, ridge: 0.05 });
    clumps.push({ p: leader.getPoint(1), r: 1.5 }, { p: leader.getPoint(0.6), r: 1.2 });
    function twigs(from, ang, rise, n, len, rad) {
      for (var k = 0; k < n; k++) {
        var a = ang + (r() - 0.5) * 1.6, l = len * (0.7 + r() * 0.5);
        var end = V(from.x + Math.cos(a) * l, from.y + rise * (0.4 + r() * 0.6), from.z + Math.sin(a) * l);
        var tw = limb([from, from.clone().lerp(end, 0.5).add(V(0, 0.12, 0)), end], rad, rad * 0.35, { segs: 6, sides: 6 });
        clumps.push({ p: tw.getPoint(1), r: 0.75 + r() * 0.25 });
      }
    }
    for (var li = 0; li < 7; li++) {
      var la = li / 7 * Math.PI * 2 + r() * 0.5, lx = Math.cos(la), lz = Math.sin(la), y0 = 3.2 + r() * 1.0, reach = 2.6 + r() * 0.7;
      var lb = limb([V(lx * 0.05, y0 - 0.7, lz * 0.05), V(lx * 0.6, y0 + 0.2, lz * 0.6), V(lx * 1.2, y0 + 0.8, lz * 1.2), V(lx * reach * 0.8, y0 + 1.3, lz * reach * 0.8), V(lx * reach, y0 + 1.5 + r() * 0.5, lz * reach)], 0.3, 0.07, { segs: 18, sides: 14, twist: 0.3, ridge: 0.04 });
      clumps.push({ p: lb.getPoint(1), r: 1.3 + r() * 0.3 }, { p: lb.getPoint(0.55), r: 1.0 });
      hang.push(lb.getPoint(0.75));
      twigs(lb.getPoint(1), la, 0.5, 2, 0.8, 0.06);
      for (var sb = 0; sb < 2; sb++) {
        var sa = la + (sb ? 0.7 : -0.7) + (r() - 0.5) * 0.3, from = lb.getPoint(0.6 + sb * 0.2), sl = 1.0 + r() * 0.5;
        var sub = limb([from, V(from.x + Math.cos(sa) * sl * 0.5, from.y + 0.5, from.z + Math.sin(sa) * sl * 0.5), V(from.x + Math.cos(sa) * sl, from.y + 0.7 + r() * 0.4, from.z + Math.sin(sa) * sl)], 0.13, 0.04, { segs: 8, sides: 8 });
        clumps.push({ p: sub.getPoint(1), r: 1.0 + r() * 0.3 });
        twigs(sub.getPoint(1), sa, 0.4, 2, 0.6, 0.04);
      }
    }
    // Join the wood, shading it darker underneath and damp near the ground
    var P = [], Nn = [], U = [], I = [], C = [], TH = [], off = 0;
    wood.forEach(function (g) {
      var p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (var i = 0; i < p.count; i++) {
        P.push(p.getX(i), p.getY(i), p.getZ(i)); Nn.push(n.getX(i), n.getY(i), n.getZ(i)); U.push(u.getX(i), u.getY(i));
        var sh = 1 - 0.38 * Math.max(0, -n.getY(i)), low = Math.max(0, 1 - (p.getY(i) + 0.2) / 1.1);
        var moss = low * Math.max(0, n.getY(i)) * (0.5 + 0.5 * vnoise(p.getX(i) * 4, p.getZ(i) * 4));   // moss on the tops of the roots near the ground
        C.push(sh * (1 - low * 0.35) * (1 - moss * 0.5), sh * (1 - low * 0.22) * (1 + moss * 0.15), sh * (1 - low * 0.38) * (1 - moss * 0.7));
        TH.push(Math.max(0, Math.min(1, (p.getY(i) - 1.4) / 2.6)));
      }
      for (var j = 0; j < g.index.count; j++) I.push(g.index.getX(j) + off);
      off += p.count;
    });
    var wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    wg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); wg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); wg.setIndex(I);
    wg.setAttribute('aThin', new THREE.Float32BufferAttribute(TH, 1));
    // Veins: only their bright cores glow higher up, so they're skinnier towards the top
    barkMat.onBeforeCompile = function (sh) {
      sh.vertexShader = 'attribute float aThin;\nvarying float vThin;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvThin = aThin;');
      sh.fragmentShader = 'varying float vThin;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        'vec4 emissiveColor = texture2D(emissiveMap, vUv);\nemissiveColor.rgb = emissiveMapTexelToLinear(emissiveColor).rgb;\n' +
        'float vTh = vThin * 0.75, vL = max(emissiveColor.r, max(emissiveColor.g, emissiveColor.b));\n' +
        'totalEmissiveRadiance *= emissiveColor.rgb * smoothstep(vTh, vTh + 0.2, vL);');
    };
    var woodMesh = new THREE.Mesh(wg, barkMat); woodMesh.castShadow = woodMesh.receiveShadow = true; tree.add(woodMesh);
    // Vein glow: a soft pink haze just off the bark
    var gg = wg.clone(), gp = gg.attributes.position, gn = gg.attributes.normal;
    for (var gi = 0; gi < gp.count; gi++) { gp.setXYZ(gi, gp.getX(gi) + gn.getX(gi) * 0.02, gp.getY(gi) + gn.getY(gi) * 0.02, gp.getZ(gi) + gn.getZ(gi) * 0.02); var gf = 0.8 - 0.7 * TH[gi]; gg.attributes.color.setXYZ(gi, gf, gf, gf); }
    var glowMat = new THREE.MeshBasicMaterial({ map: veinGlow, color: '#ff62d2', vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    tree.add(new THREE.Mesh(gg, glowMat));

    // Blossom: loose clusters of real cherry flowers with notched petals, blushing hearts, gold stamens and young leaves
    var blossomTex = paint(512, 512, function (g) {
      var CL = []; for (var c = 0; c < 11; c++) { var ca = r() * 6.28, cr = c === 0 ? 0 : 80 + r() * 110; CL.push([256 + Math.cos(ca) * cr, 256 + Math.sin(ca) * cr * 0.9, 55 + r() * 45]); }
      function inCl() { var k = CL[Math.floor(r() * CL.length)], a = r() * 6.28, d = Math.sqrt(r()) * k[2]; return [k[0] + Math.cos(a) * d, k[1] + Math.sin(a) * d, k]; }
      for (var l = 0; l < 60; l++) {
        var lp = inCl(); g.save(); g.translate(lp[0], lp[1]); g.rotate(r() * 6.28);
        var lg = g.createLinearGradient(-18, 0, 18, 0); lg.addColorStop(0, 'hsl(' + (85 + r() * 25) + ',38%,24%)'); lg.addColorStop(1, 'hsl(' + (80 + r() * 25) + ',42%,' + (36 + r() * 10) + '%)');
        g.fillStyle = lg; g.beginPath(); g.moveTo(-18, 0); g.quadraticCurveTo(0, -9, 18, 0); g.quadraticCurveTo(0, 9, -18, 0); g.fill();
        g.strokeStyle = 'rgba(30,50,20,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-16, 0); g.lineTo(16, 0); g.stroke(); g.restore();
      }
      for (var i = 0; i < 420; i++) {
        var fp = inCl(), x = fp[0], y = fp[1], sz = 10 + r() * 10, spin = r() * 6.28;
        var edge = Math.hypot(x - fp[2][0], y - fp[2][1]) / fp[2][2], lit = Math.max(0, Math.min(1, 0.6 - ((x - 256) + (y - 256)) / 520 + (1 - edge) * 0.15));
        var hue = r() < 0.15 ? 305 + r() * 15 : 334 + r() * 16, sat = 55 + r() * 25, lo = 76 + lit * 12 + r() * 5;
        for (var k = 0; k < 5; k++) {
          var pa = spin + k / 5 * Math.PI * 2 + (r() - 0.5) * 0.2; g.save(); g.translate(x, y); g.rotate(pa);
          var pg = g.createLinearGradient(0, 0, sz, 0); pg.addColorStop(0, 'hsl(' + hue + ',' + (sat + 15) + '%,' + (lo - 20) + '%)'); pg.addColorStop(0.55, 'hsl(' + hue + ',' + sat + '%,' + lo + '%)'); pg.addColorStop(1, 'hsl(' + hue + ',' + (sat - 15) + '%,' + Math.min(96, lo + 10) + '%)');
          g.fillStyle = pg; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(sz * 0.3, -sz * 0.5, sz * 0.95, -sz * 0.45, sz, -sz * 0.1); g.lineTo(sz * 0.85, 0); g.lineTo(sz, sz * 0.1); g.bezierCurveTo(sz * 0.95, sz * 0.45, sz * 0.3, sz * 0.5, 0, 0); g.fill();
          g.strokeStyle = 'rgba(190,80,130,.25)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(sz * 0.15, 0); g.lineTo(sz * 0.75, 0); g.stroke();
          g.restore();
        }
        g.fillStyle = 'hsl(' + (338 + r() * 10) + ',58%,' + (55 + lit * 10) + '%)'; g.beginPath(); g.arc(x, y, sz * 0.15, 0, 6.28); g.fill();
        g.fillStyle = 'rgba(255,232,160,.95)'; for (var st = 0; st < 7; st++) { var sa = r() * 6.28, sr = sz * (0.22 + r() * 0.16); g.beginPath(); g.arc(x + Math.cos(sa) * sr, y + Math.sin(sa) * sr, 1.1, 0, 6.28); g.fill(); }
      }
    }, true);
    // Hanging strands: trailing sprays of pale blossom, thinning towards the tip
    var strandTex = paint(64, 256, function (g) {
      g.strokeStyle = 'rgba(70,40,50,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(32, 0); g.bezierCurveTo(30, 90, 35, 170, 32, 250); g.stroke();
      for (var y = 4; y < 250; y += 5) {
        var f = y / 256, n = Math.max(1, Math.round(4 * (1 - f * 0.8)));
        for (var k = 0; k < n; k++) {
          var bx = 32 + (r() - 0.5) * 30 * (1 - f * 0.6), by = y + r() * 4, bs = 6 * (1 - f * 0.55) * (0.7 + r() * 0.5);
          for (var p = 0; p < 5; p++) { var a = p / 5 * 6.28 + r(); g.fillStyle = 'hsl(' + (328 + r() * 20) + ',' + (55 + r() * 25) + '%,' + (80 + r() * 10 - f * 6) + '%)'; g.beginPath(); g.ellipse(bx + Math.cos(a) * bs * 0.5, by + Math.sin(a) * bs * 0.5, bs * 0.5, bs * 0.34, a, 0, 6.28); g.fill(); }
          g.fillStyle = 'hsl(340,60%,52%)'; g.beginPath(); g.arc(bx, by, bs * 0.18, 0, 6.28); g.fill();
        }
      }
    }, true);
    bark.wrapS = bark.wrapT = barkBump.wrapS = barkBump.wrapT = veins.wrapS = veins.wrapT = veinGlow.wrapS = veinGlow.wrapT = THREE.RepeatWrapping;
    blossomTex.wrapS = blossomTex.wrapT = strandTex.wrapS = strandTex.wrapT = THREE.ClampToEdgeWrapping;
    // Each card lit as if it faced out of its cluster, so the canopy is bright on top and shaded beneath; swaying in the breeze
    function blossomMat(tex, glowAmt, droop) {
      var m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.35, transparent: true, side: THREE.DoubleSide, roughness: 0.75,
        emissive: new THREE.Color('#ff86d6'), emissiveMap: tex, emissiveIntensity: glowAmt });
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uTime = grassTime;
        sh.vertexShader = 'attribute vec3 aN;\nuniform float uTime;\n' + sh.vertexShader
          .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * aN;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
            'vec3 ip = instanceMatrix[3].xyz;\n' +
            'float wv = sin(uTime * 1.4 + ip.x * 0.8 + ip.z * 0.6) + 0.5 * sin(uTime * 2.3 + ip.y * 1.7);\n' +
            (droop ? 'transformed.x += wv * 0.06 * position.y * position.y; transformed.z += wv * 0.03 * position.y * position.y;\n' : 'transformed.xy += wv * 0.025;\n'));
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 geometryNormal = normal;');
      };
      return m;
    }
    var bMat = blossomMat(blossomTex, 0.22, false), sMat = blossomMat(strandTex, 0.45, true);
    function cards(geo, tex, mat, max) {
      geo.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3));
      var b = new THREE.InstancedMesh(geo, mat, max);
      b.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.35 });
      b.castShadow = true; b.n = 0; b.frustumCulled = false; return b;
    }
    var blossoms = cards(new THREE.PlaneGeometry(1, 1), blossomTex, bMat, 2400);
    var sGeo = new THREE.PlaneGeometry(0.34, 1.6); sGeo.translate(0, -0.8, 0);
    var strands = cards(sGeo, strandTex, sMat, 500);
    var M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Pp = new THREE.Vector3(), Sc = new THREE.Vector3(), Col = new THREE.Color(), Dir = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), Eu = new THREE.Euler();
    function addCard(b, n, shade, tint) {
      if (b.n >= b.instanceMatrix.count) return;
      M.compose(Pp, Q, Sc); b.setMatrixAt(b.n, M);
      b.geometry.attributes.aN.setXYZ(b.n, n.x, n.y, n.z);
      Col.setRGB(shade * (tint || 1), shade, shade); b.setColorAt(b.n, Col); b.n++;
    }
    clumps.forEach(function (c) {
      var many = Math.round(34 * c.r);
      for (var i = 0; i < many; i++) {
        Dir.set(r() - 0.5, (r() - 0.3) * 0.9, r() - 0.5).normalize();
        Pp.copy(Dir).multiplyScalar(c.r * (0.35 + r() * 0.75)); Pp.y *= 0.7; Pp.add(c.p);
        Q.setFromUnitVectors(Z, Dir); Q2.setFromAxisAngle(Z, r() * 6.28); Q.multiply(Q2);
        Eu.set((r() - 0.5) * 0.9, (r() - 0.5) * 0.9, 0); Q.multiply(Q2.setFromEuler(Eu));
        var s = c.r * (0.85 + r() * 0.5); Sc.set(s, s, s);
        var up = Dir.y, high = Math.max(0, Math.min(1, (Pp.y - 3.5) / 3.5));
        var shade = 0.72 + Math.max(0, Math.min(1, 0.45 + up * 0.5)) * 0.24 + high * 0.1 + (r() - 0.5) * 0.08;
        addCard(blossoms, Dir, shade, r() < 0.2 ? 0.94 : 1);
      }
      for (var h = 0; h < (c.r > 1.1 ? 2 : 1); h++) {
        Pp.set((r() - 0.5) * c.r * 1.3, -c.r * 0.3, (r() - 0.5) * c.r * 1.3).add(c.p);
        var hs = 0.45 + r() * 0.55, yaw = r() * 6.28;
        for (var x = 0; x < 2; x++) {
          Eu.set((r() - 0.5) * 0.12, yaw + x * Math.PI / 2, (r() - 0.5) * 0.12); Q.setFromEuler(Eu); Sc.set(1, hs, 1);
          addCard(strands, Dir.set(Pp.x - c.p.x, 0.4, Pp.z - c.p.z).normalize(), 0.9 + r() * 0.1);
        }
      }
    });
    [blossoms, strands].forEach(function (b) { b.count = b.n; b.instanceMatrix.needsUpdate = true; b.geometry.attributes.aN.needsUpdate = true; if (b.instanceColor) b.instanceColor.needsUpdate = true; tree.add(b); });

    // Soft glows inside the canopy
    for (var cg = 0; cg < 6; cg++) { var gl = glow(cg % 2 ? '#c9a0ff' : '#ff9be0', 3.6, 0.16), gc = clumps[cg * 5 % clumps.length].p; gl.position.set(gc.x * 0.7, gc.y - 0.3, gc.z * 0.7); tree.add(gl); }
    var halo = glow('#ffb6ec', 9, 0.18); halo.position.set(0, 5.4, 0); tree.add(halo);

    // Glass orbs hanging on fine threads, each with a warm glowing heart
    var threadMat = new THREE.MeshBasicMaterial({ color: '#f3d2ea' }), coreMat = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
    var glassMat = new THREE.MeshStandardMaterial({ color: '#ffe6f6', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.32, emissive: new THREE.Color('#ffb0e0'), emissiveIntensity: 0.35, depthWrite: false });
    var capMat = new THREE.MeshStandardMaterial({ color: '#d9cfe8', metalness: 0.9, roughness: 0.3 });
    var orbs = [];
    hang.forEach(function (hp, n) {
      var pivot = new THREE.Group(), drop = 0.7 + r() * 0.6; pivot.position.copy(hp);
      var th = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, drop, 4), threadMat); th.position.y = -drop / 2; pivot.add(th);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.05, 10), capMat); cap.position.y = -drop - 0.005; pivot.add(cap);
      var core = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), coreMat); core.position.y = -drop - 0.12; pivot.add(core);
      var shell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), glassMat); shell.position.y = -drop - 0.12; pivot.add(shell);
      var hl = glow(n % 2 ? '#ffd27a' : '#ff9be0', 0.95, 0.7); hl.position.y = -drop - 0.12; pivot.add(hl);
      tree.add(pivot); orbs.push({ pivot: pivot, halo: hl, p: r() * 6.28 });
    });

    // Glowing mushrooms in little clusters between the roots
    var capProfile = [], stemProfile = [];
    for (var cp = 0; cp <= 10; cp++) { var ang = cp / 10 * Math.PI / 2; capProfile.push(new THREE.Vector2(Math.sin(ang) * 1.0, Math.cos(ang) * 0.62)); }
    capProfile.push(new THREE.Vector2(0.97, -0.05), new THREE.Vector2(0.55, -0.12), new THREE.Vector2(0.12, -0.06));
    for (var sp2 = 0; sp2 <= 6; sp2++) { var tt = sp2 / 6; stemProfile.push(new THREE.Vector2(0.14 + 0.06 * (1 - tt) * (1 - tt) + 0.02 * Math.sin(tt * 3), tt)); }
    var capGeo = new THREE.LatheGeometry(capProfile, 20), stemGeo = new THREE.LatheGeometry(stemProfile, 10);
    var capM = new THREE.MeshStandardMaterial({ color: '#2f86b8', emissive: new THREE.Color('#1c8fe6'), emissiveIntensity: 0.6, roughness: 0.45, side: THREE.DoubleSide });
    var stemM = new THREE.MeshStandardMaterial({ color: '#b9c6d6', roughness: 0.7, emissive: new THREE.Color('#8fd8ff'), emissiveIntensity: 0.08 });
    for (var mc = 0; mc < 6; mc++) {
      var ma = mc / 6 * Math.PI * 2 + 0.45 + r() * 0.3, md = 1.35 + r() * 0.8, many2 = 1 + Math.floor(r() * 3);
      for (var mu = 0; mu < many2; mu++) {
        var ms = (0.5 + r() * 0.7) * (mu ? 0.7 : 1), mx = Math.cos(ma) * md + (r() - 0.5) * 0.25, mz = Math.sin(ma) * md + (r() - 0.5) * 0.25, my = localGround(mx, mz) - 0.02, lean = (r() - 0.5) * 0.4;
        var mush = new THREE.Group(); mush.position.set(mx, my, mz); mush.rotation.set(lean, r() * 6.28, (r() - 0.5) * 0.4);
        var st2 = new THREE.Mesh(stemGeo, stemM); st2.scale.set(0.25 * ms, 0.22 * ms, 0.25 * ms); mush.add(st2);
        var cp2 = new THREE.Mesh(capGeo, capM); cp2.position.y = 0.21 * ms; cp2.scale.set(0.12 * ms, 0.12 * ms, 0.12 * ms); mush.add(cp2);
        tree.add(mush);
      }
      var mg = glow('#7fd6ff', 0.9, 0.45); mg.position.set(Math.cos(ma) * md, localGround(Math.cos(ma) * md, Math.sin(ma) * md) + 0.15, Math.sin(ma) * md); tree.add(mg);
    }

    // Petals: a notched, gently cupped petal shape
    var ps = new THREE.Shape(); ps.moveTo(0, 0); ps.bezierCurveTo(0.03, 0.01, 0.045, 0.045, 0.03, 0.07); ps.lineTo(0, 0.06); ps.lineTo(-0.03, 0.07); ps.bezierCurveTo(-0.045, 0.045, -0.03, 0.01, 0, 0);
    var petalGeo = new THREE.ShapeGeometry(ps, 4), pp = petalGeo.attributes.position;
    for (var pv = 0; pv < pp.count; pv++) pp.setZ(pv, pp.getX(pv) * pp.getX(pv) * 9);
    petalGeo.computeVertexNormals(); petalGeo.translate(0, -0.035, 0);
    var petalMat = new THREE.MeshStandardMaterial({ color: '#ffb3d3', side: THREE.DoubleSide, roughness: 0.6, emissive: new THREE.Color('#ff5aa8'), emissiveIntensity: 0.4 });
    // Fallen petals carpeting the ground around the roots
    var FALLEN = 3200, fallen = new THREE.InstancedMesh(petalGeo, petalMat, FALLEN);
    for (var fp = 0; fp < FALLEN; fp++) {
      var fa = r() * 6.28, fd = 0.9 + Math.pow(r(), 1.5) * 5.5, fx = Math.cos(fa) * fd, fz = Math.sin(fa) * fd;
      Eu.set(-Math.PI / 2 + (r() - 0.5) * 0.5, 0, r() * 6.28); Q.setFromEuler(Eu);
      Pp.set(fx, localGround(fx, fz) + 0.02, fz); var fs = 0.5 + r() * 0.45; Sc.set(fs, fs, fs);
      M.compose(Pp, Q, Sc); fallen.setMatrixAt(fp, M);
      var fl = 0.92 + r() * 0.08; Col.setRGB(fl, fl * (0.42 + r() * 0.14), fl * (0.6 + r() * 0.12)); if (r() < 0.25) Col.setRGB(fl * 0.9, fl * 0.36, fl * 0.52); fallen.setColorAt(fp, Col);
    }
    fallen.receiveShadow = true; tree.add(fallen);
    // Petals swirling round the tree in the wind, tumbling as they fall
    var FALL = 200, drift = new THREE.InstancedMesh(petalGeo, petalMat, FALL), dState = [];
    function resetPetal(s, any) { s.a = r() * 6.28; s.d = 0.8 + Math.sqrt(r()) * 3.4; s.y = any ? 0.3 + r() * 6 : 4.2 + r() * 2.2; s.v = 0.3 + r() * 0.3; s.p = r() * 6.28; s.s = r() * 2.5 + 1.5; s.k = 0.7 + r() * 0.6; s.x = Math.cos(s.a) * s.d; s.z = Math.sin(s.a) * s.d; }
    for (var dp = 0; dp < FALL; dp++) { var ds = {}; resetPetal(ds, true); dState.push(ds); var dc = 0.9 + r() * 0.1; Col.setRGB(dc, dc * (0.42 + r() * 0.14), dc * (0.6 + r() * 0.12)); drift.setColorAt(dp, Col); }
    drift.frustumCulled = false; tree.add(drift);

    // Sparkles rising from the ground round the tree
    var SPARKS = 120, spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); spGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    var sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: GLOW, size: 0.3, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sparks.frustumCulled = false; tree.add(sparks);
    var tints = ['#ff9be0', '#ffe08a', '#c9a0ff', '#ffffff'].map(function (c) { return new THREE.Color(c); }), skS = [];
    function resetSpark(s, any) { var a = r() * 6.28, d = 1.3 + Math.sqrt(r()) * 2.2; s.x = Math.cos(a) * d; s.z = Math.sin(a) * d; s.g = localGround(s.x, s.z); s.y = any ? r() * 1.2 : 0.05; s.rise = 0.12 + r() * 0.2; s.p = r() * 6.28; s.sp = 2 + r() * 3; s.t = tints[Math.floor(r() * 4)]; }
    for (var k2 = 0; k2 < SPARKS; k2++) { var sk = {}; resetSpark(sk, true); skS.push(sk); }

    var light = new THREE.PointLight('#ffa8ee', 1.3, 14, 2); light.position.set(0, 4.6, 0); tree.add(light);
    scene.add(tree);

    // Mana
    var MOTES = 70, moGeo = new THREE.BufferGeometry(), moS = [];
    moGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3)); moGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    var motes = new THREE.Points(moGeo, new THREE.PointsMaterial({ map: GLOW, size: 0.42, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    motes.frustumCulled = false; scene.add(motes);
    for (var mo = 0; mo < MOTES; mo++) moS.push({ k: 2, a: new THREE.Vector3(), c: new THREE.Vector3(), tint: tints[mo % 3] });
    var moP = new THREE.Vector3(), moQ = new THREE.Vector3(), spawnT = 0;
    function feed(on, t, dt, tx, ty, tz) {
      spawnT += dt;
      if (on && spawnT > 0.05) {
        spawnT = 0;
        for (var i = 0; i < MOTES; i++) if (moS[i].k >= 1) {
          var m = moS[i], hi = r() < 0.5, a = r() * 6.28, d = hi ? 1 + r() * 2.2 : 0.75;
          m.a.set(Math.cos(a) * d, hi ? 3.6 + r() * 2.2 : 0.6 + r() * 2.6, Math.sin(a) * d); tree.localToWorld(m.a);
          m.c.set((m.a.x + tx) / 2 + (r() - 0.5) * 2, Math.max(m.a.y, ty) + 0.8 + r() * 1.2, (m.a.z + tz) / 2 + (r() - 0.5) * 2);
          m.k = 0; m.v = 0.55 + r() * 0.4; m.p = r() * 6.28; break;
        }
      }
      var pos = moGeo.attributes.position, col = moGeo.attributes.color;
      for (var j = 0; j < MOTES; j++) {
        var s = moS[j];
        if (s.k >= 1) { col.setXYZ(j, 0, 0, 0); continue; }
        s.k = Math.min(1, s.k + s.v * dt); var k = s.k, ik = 1 - k;
        moQ.set(tx, ty, tz);
        moP.copy(s.a).multiplyScalar(ik * ik).addScaledVector(s.c, 2 * ik * k).addScaledVector(moQ, k * k);
        moP.x += Math.sin(t * 6 + s.p) * 0.06 * ik; moP.y += Math.cos(t * 5 + s.p) * 0.06 * ik;
        pos.setXYZ(j, moP.x, moP.y, moP.z);
        var br = Math.min(1, k * 6) * (1 - Math.pow(k, 6)) * (0.8 + 0.2 * Math.sin(t * 9 + s.p));
        col.setXYZ(j, s.tint.r * br, s.tint.g * br, s.tint.b * br);
      }
      pos.needsUpdate = col.needsUpdate = true;
    }

    var fade = 1, pq = new THREE.Quaternion();
    return {
      feed: feed,
      near: function (x, z) { return Math.hypot(x - TREE_X, z - TREE_Z) < 4.4; },
      blocks: function (x, z) { return Math.hypot(x - TREE_X, z - TREE_Z) < 1.35; },
      update: function (t, dt, px, pz) {
        var pulse = Math.sin(t * 1.3), gust = 0.5 + 0.5 * Math.sin(t * 0.35) * Math.sin(t * 0.13 + 1);
        barkMat.emissiveIntensity = 0.6 + 0.15 * pulse; glowMat.opacity = 0.5 + 0.15 * pulse;
        orbs.forEach(function (o) { o.pivot.rotation.z = Math.sin(t * 0.9 + o.p) * 0.08; o.pivot.rotation.x = Math.cos(t * 0.7 + o.p) * 0.06; o.halo.material.opacity = 0.55 + 0.2 * Math.sin(t * 2 + o.p); });
        for (var i = 0; i < FALL; i++) {
          var s = dState[i];
          s.a += dt * (0.3 + gust * 1.1) * s.k * 1.8 / (0.8 + s.d * 0.4);
          s.d += dt * (0.18 * Math.sin(t * 0.6 + s.p) + gust * 0.22);
          s.y += dt * (-s.v + gust * 0.45 * Math.sin(t * 1.7 + s.p) + 0.3 * gust * Math.max(0, 1 - s.y / 3));
          s.x = Math.cos(s.a) * s.d + Math.sin(t * 2.3 + s.p) * 0.08; s.z = Math.sin(s.a) * s.d + Math.cos(t * 2.1 + s.p) * 0.08;
          if (s.y < localGround(s.x, s.z) + 0.03 || s.d > 8) resetPetal(s, false);
          Eu.set(t * s.s * (0.6 + gust) + s.p, t * s.s * 0.7, Math.sin(t * 2 + s.p)); pq.setFromEuler(Eu); Pp.set(s.x, s.y, s.z); Sc.set(1.3, 1.3, 1.3);
          M.compose(Pp, pq, Sc); drift.setMatrixAt(i, M);
        }
        drift.instanceMatrix.needsUpdate = true;
        var sp = spGeo.attributes.position, sc = spGeo.attributes.color;
        for (var j = 0; j < SPARKS; j++) {
          var k = skS[j]; k.y += k.rise * dt; if (k.y > 1.4) resetSpark(k, false);
          var tw = Math.max(0, Math.sin(t * k.sp + k.p)) * Math.max(0, 1 - k.y / 1.4);
          sp.setXYZ(j, k.x, k.g + k.y, k.z); sc.setXYZ(j, k.t.r * tw, k.t.g * tw, k.t.b * tw);
        }
        sp.needsUpdate = sc.needsUpdate = true;
        // the blossom goes see-through when you walk under it, so it never hides you
        var near = Math.hypot(px - TREE_X, pz - TREE_Z) < 4.5;
        fade += ((near ? 0.45 : 1) - fade) * Math.min(1, dt * 4);
        bMat.opacity = sMat.opacity = fade;
      }
    };
  })();

  // Arm Position
  var HOLD = [-0.05, 0.2, -0.25, 1.95, -2.1, -0.95, 0.25];
  var FINGERS = [['Thumb', 1, -0.3, -2.1, 0.6], ['Index', 1, 0, 0, 1.2], ['Middle', 1, 0, 0, 1.3], ['Ring', 1, 0, 0, 1.4], ['Little', 1, 0, 0, 1.5]];
  // Holding the Dawn Petal
  var petalTex = null;
  function makePetal() {
    if (!petalTex) { petalTex = new THREE.CanvasTexture(petalPaint(256, true)); petalTex.encoding = THREE.sRGBEncoding; }
    var sh = new THREE.Shape(), Y = function (y) { return -y; };
    sh.moveTo(0, Y(0.47));
    sh.bezierCurveTo(0.1, Y(0.4), 0.31, Y(0.2), 0.33, Y(-0.08)); sh.bezierCurveTo(0.35, Y(-0.33), 0.2, Y(-0.45), 0.08, Y(-0.43));
    sh.quadraticCurveTo(0.03, Y(-0.42), 0, Y(-0.35)); sh.quadraticCurveTo(-0.03, Y(-0.42), -0.08, Y(-0.43));
    sh.bezierCurveTo(-0.2, Y(-0.45), -0.35, Y(-0.33), -0.33, Y(-0.08)); sh.bezierCurveTo(-0.31, Y(0.2), -0.1, Y(0.4), 0, Y(0.47));
    var geo = new THREE.ShapeGeometry(sh, 24), P, k = 0.92;
    geo = geo.toNonIndexed(); P = geo.attributes.position;
    var pts = []; for (var i = 0; i < P.count; i += 3) pts.push([P.getX(i), P.getY(i)], [P.getX(i + 1), P.getY(i + 1)], [P.getX(i + 2), P.getY(i + 2)]);
    function split(tri, n) { if (!n) return [tri]; var m = function (a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, ab = m(tri[0], tri[1]), bc = m(tri[1], tri[2]), ca = m(tri[2], tri[0]);
      return [].concat(split([tri[0], ab, ca], n - 1), split([ab, tri[1], bc], n - 1), split([ca, bc, tri[2]], n - 1), split([ab, bc, ca], n - 1)); }
    var all = []; for (var t = 0; t < pts.length; t += 3) all = all.concat(split([pts[t], pts[t + 1], pts[t + 2]], 2));
    var pos = [], uv = [], L = 0.05 / 0.9;
    all.forEach(function (tri) { tri.forEach(function (q) {
      var x = q[0], y = q[1], v = (y + 0.47) / 0.9;                          // v: 0 at the base, 1 at the tip
      var z = 0.11 * x * x / 0.11 * (0.4 + v) - 0.06 * v * v * v;
      pos.push(x * L, (y + 0.47) * L, z * L); uv.push(0.5 + x * k, 0.5 + y * k);
    }); });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    var nm = g.attributes.normal, sum = {}, key = function (i) { return Math.round(pos[i * 3] * 1e5) + ',' + Math.round(pos[i * 3 + 1] * 1e5); };   // smooth, not faceted
    for (var i2 = 0; i2 < nm.count; i2++) { var kk = key(i2), a = sum[kk] || (sum[kk] = [0, 0, 0]); a[0] += nm.getX(i2); a[1] += nm.getY(i2); a[2] += nm.getZ(i2); }
    for (var i3 = 0; i3 < nm.count; i3++) { var b = sum[key(i3)], l = Math.hypot(b[0], b[1], b[2]) || 1; nm.setXYZ(i3, b[0] / l, b[1] / l, b[2] / l); }
    var mat = new THREE.MeshStandardMaterial({ map: petalTex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.55, emissive: new THREE.Color('#ff7fb8'), emissiveMap: petalTex, emissiveIntensity: 0.18 });
    var m = new THREE.Mesh(g, mat); m.castShadow = true;
    return m;
  }

  // The Pond
  var pond = (function () {
    var r = rand(909), g0 = function (x, z) { return groundHeight(x, z, FARM); };
    function paint(w, h, fn, srgb) { var c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return canvasTex(c, srgb); }
    function polar(t, a) { var R = pondR(a) * t; return [PX + Math.cos(a) * R, PZ + Math.sin(a) * R]; }
    var SEG = 160;
    function disc(T1, RINGS, fn) {
      var pos = [], idx = [], ex = [];
      for (var k = 0; k <= RINGS; k++) for (var j = 0; j <= SEG; j++) {
        var t = T1 * Math.pow(k / RINGS, 0.8), a = j / SEG * Math.PI * 2, p = polar(t, a);
        pos.push(p[0], 0, p[1]); ex.push(fn(p[0], p[1], t, pos.length / 3 - 1, pos));
      }
      for (var k2 = 0; k2 < RINGS; k2++) for (var j2 = 0; j2 < SEG; j2++) { var A = k2 * (SEG + 1) + j2, B = A + SEG + 1; idx.push(A, A + 1, B, B, A + 1, B + 1); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      return g;
    }

    // Pond bed
    var bedTex = paint(512, 512, function (g, w) {
      g.fillStyle = '#cdbfa6'; g.fillRect(0, 0, w, w);
      for (var i = 0; i < 260; i++) { var x = r() * w, y = r() * w, rad = 10 + r() * 50, tone = r() < 0.5 ? '120,104,80' : '226,214,190'; var bl = g.createRadialGradient(x, y, 0, x, y, rad); bl.addColorStop(0, 'rgba(' + tone + ',.35)'); bl.addColorStop(1, 'rgba(' + tone + ',0)'); g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      for (var s = 0; s < 9000; s++) { var v = r(); g.fillStyle = v < 0.4 ? 'rgba(90,76,58,.55)' : v < 0.8 ? 'rgba(240,230,210,.5)' : 'rgba(60,52,44,.6)'; g.fillRect(r() * w, r() * w, 1 + r() * 1.5, 1 + r() * 1.5); }
      for (var p = 0; p < 160; p++) {
        var px = r() * w, py = r() * w, pr = 1.5 + r() * r() * 7, t = 120 + r() * 90;
        g.fillStyle = 'rgba(30,24,18,.45)'; g.beginPath(); g.ellipse(px + 1, py + 1.3, pr, pr * 0.78, 0, 0, 6.29); g.fill();
        var pg = g.createRadialGradient(px - pr * 0.3, py - pr * 0.35, 0, px, py, pr); pg.addColorStop(0, 'rgb(' + (t + 40) + ',' + (t + 34) + ',' + (t + 24) + ')'); pg.addColorStop(1, 'rgb(' + (t - 40) + ',' + (t - 46) + ',' + (t - 54) + ')');
        g.fillStyle = pg; g.beginPath(); g.ellipse(px, py, pr, pr * 0.78, r() * 3, 0, 6.29); g.fill();
      }
    }, true);
    bedTex.repeat.set(1, 1);
    var bedG = disc(1.32, 48, function () { return 0; }), bp = bedG.attributes.position, bc = [], ba = [], bu = [];
    var SAND = new THREE.Color(0.44, 0.39, 0.29), SILT = new THREE.Color(0.13, 0.13, 0.09), WEED = new THREE.Color(0.17, 0.22, 0.09), MUD = new THREE.Color(0.24, 0.18, 0.12), DAMP = new THREE.Color(0.36, 0.29, 0.2), bcol = new THREE.Color();
    for (var bi = 0; bi < bp.count; bi++) {
      var x = bp.getX(bi), z = bp.getZ(bi), t = pondT(x, z), y = g0(x, z);
      bp.setY(bi, y + 0.01); bu.push(x * 0.32, z * 0.32);
      var n1 = vnoise(x * 0.6, z * 0.6), n2 = vnoise(x * 1.7 + 5, z * 1.7);
      if (t < 1) bcol.copy(SAND).lerp(SILT, Math.pow(Math.min(1, Math.max(0, WY - y) / 1.3), 0.7)).lerp(WEED, Math.max(0, n1 - 0.4) * 1.4 * Math.min(1, (WY - y) * 3));
      else bcol.copy(MUD).lerp(DAMP, Math.min(1, (t - 1) / 0.25));
      bcol.multiplyScalar(0.85 + n2 * 0.3); bc.push(bcol.r, bcol.g, bcol.b);
      var edge = 1.12 + (n1 - 0.5) * 0.12; ba.push(t < edge ? 1 : Math.max(0, 1 - (t - edge) / 0.18));
    }
    bedG.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); bedG.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3)); bedG.setAttribute('aA', new THREE.Float32BufferAttribute(ba, 1));
    bedG.computeVertexNormals();
    var bedMat = new THREE.MeshStandardMaterial({ map: bedTex, vertexColors: true, transparent: true, roughness: 0.95 });
    bedMat.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = grassTime; sh.uniforms.uWY = { value: WY };
      sh.vertexShader = 'attribute float aA;\nvarying float vA;\nvarying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'uniform float uTime;\nuniform float uWY;\nvarying float vA;\nvarying vec3 vWp;\n' + sh.fragmentShader
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vA;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float under = clamp((uWY - vWp.y) * 4.0, 0.0, 1.0) * exp(-(uWY - vWp.y) * 2.2);\n' +       // light rippling over the bed, under the water
          'vec2 q = vWp.xz * 1.7; float c1 = abs(sin(q.x + sin(q.y * 1.3 + uTime * 0.9)) * sin(q.y + sin(q.x * 1.1 - uTime * 0.7)));\n' +
          'vec2 q2 = vWp.xz * 2.6 + 3.0; float c2 = abs(sin(q2.x - sin(q2.y * 0.9 - uTime * 1.1)) * sin(q2.y + sin(q2.x * 1.4 + uTime * 0.8)));\n' +
          'totalEmissiveRadiance += vec3(0.85, 0.95, 0.8) * (pow(1.0 - c1, 8.0) + pow(1.0 - c2, 8.0)) * 0.12 * under;');
    };
    var bed = new THREE.Mesh(bedG, bedMat); bed.receiveShadow = true; bed.renderOrder = 1; scene.add(bed);

    // Water
    var wG = disc(1.1, 30, function () { return 0; }), wp = wG.attributes.position, wD = [], wT = [];
    for (var wi = 0; wi < wp.count; wi++) { var wx = wp.getX(wi), wz = wp.getZ(wi); wp.setY(wi, WY); wD.push(WY - g0(wx, wz)); wT.push(pondT(wx, wz)); }
    wG.setAttribute('aDepth', new THREE.Float32BufferAttribute(wD, 1)); wG.setAttribute('aT', new THREE.Float32BufferAttribute(wT, 1));
    var waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: grassTime, uSky: { value: scene.background }, uSun: { value: sun.position.clone().normalize() }, uBoat: { value: new THREE.Vector4(1e4, 1e4, 1, 0) }, uBoatS: { value: new THREE.Vector2(0.01, 0.01) } },
      vertexShader: 'attribute float aDepth; attribute float aT; varying float vD; varying float vT; varying vec3 vW;\n' +
        'void main() { vD = aDepth; vT = aT; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uTime; uniform vec3 uSky; uniform vec3 uSun; uniform vec4 uBoat; uniform vec2 uBoatS; varying float vD; varying float vT; varying vec3 vW;\n' +
        'vec2 wv(vec2 p, vec2 d, float f, float s, float a) { return a * f * cos(dot(normalize(d), p) * f + uTime * s) * normalize(d); }\n' +
        'void main() {\n' +
        '  vec2 bq = vW.xz - uBoat.xy; float bx = dot(bq, vec2(uBoat.z, -uBoat.w)) / uBoatS.x, bz = dot(bq, vec2(uBoat.w, uBoat.z));\n' +
        '  if (abs(bx) < 1.0 && abs(bz) < uBoatS.y * pow(1.0 - bx * bx, 0.7)) discard;\n' +            // no water inside the boat
        '  vec2 p = vW.xz, gr = wv(p, vec2(1.0, 0.3), 1.3, 1.1, 0.02) + wv(p, vec2(-0.4, 1.0), 2.1, 1.6, 0.012) + wv(p, vec2(0.7, -0.8), 3.7, 2.3, 0.006)\n' +
        '    + wv(p, vec2(-1.0, -0.2), 6.3, 3.1, 0.003) + wv(p, vec2(0.2, 1.0), 11.0, 4.2, 0.0015) + wv(p, vec2(0.9, 0.5), 17.0, 5.0, 0.0008);\n' +
        '  vec3 n = normalize(vec3(-gr.x, 1.0, -gr.y)), v = normalize(cameraPosition - vW);\n' +
        '  vec3 sky = pow(uSky, vec3(2.2)), rf = reflect(-v, n);\n' +
        '  float day = clamp(dot(sky, vec3(0.3, 0.5, 0.2)) * 1.6, 0.08, 1.0);\n' +
        '  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);\n' +
        '  vec3 refl = mix(sky * 1.05, sky * 0.55 + vec3(0.01, 0.03, 0.07) * day, clamp(rf.y * 1.3, 0.0, 1.0));\n' +
        '  refl = mix(refl, vec3(0.06, 0.09, 0.04) * day, smoothstep(0.82, 1.05, vT) * 0.55);\n' +            // the grassy banks mirrored near the edge
        '  float path = vD / max(dot(n, v), 0.3), k = 1.0 - exp(-path * 1.7);\n' +            // light fades the further it travels through the water
        '  vec3 body = mix(mix(vec3(0.16, 0.17, 0.08), vec3(0.04, 0.1, 0.07), smoothstep(0.0, 0.5, k)), vec3(0.008, 0.035, 0.04), smoothstep(0.45, 1.0, k)) * day;\n' +
        '  float sp = max(dot(rf, uSun), 0.0);\n' +
        '  vec3 col = mix(body, refl, fres) + vec3(1.0, 0.94, 0.82) * (pow(sp, 400.0) * 4.0 + pow(sp, 60.0) * 0.12) * day;\n' +
        '  col += vec3(0.5, 0.52, 0.48) * (1.0 - smoothstep(0.0, 0.05, vD)) * 0.18 * day;\n' +              // a faint bright line where it laps the shore
        '  float a = 0.05 + k * 0.93; a = clamp(a + fres * 0.7 * (1.0 - a), 0.0, 1.0);\n' +
        '  gl_FragColor = vec4(col, a);\n' +
        '  #include <tonemapping_fragment>\n  #include <encodings_fragment>\n}'
    });
    var water = new THREE.Mesh(wG, waterMat); water.renderOrder = 5; scene.add(water);

    var toC = new THREE.Vector2(-PX, -PZ).normalize(), da = Math.atan2(toC.y, toC.x);

    // The Dock
    var dU = new THREE.Vector3(-toC.x, 0, -toC.y), Sd = new THREE.Vector3(-dU.z, 0, dU.x), sp0 = polar(1.2, da), S0 = new THREE.Vector3(sp0[0], 0, sp0[1]);
    var DL = 9.8, DW = 1.8, DY = WY + 0.32, yawD = -Math.atan2(dU.z, dU.x);
    function dAt(al, ac, y) { return S0.clone().addScaledVector(dU, al).addScaledVector(Sd, ac).setY(y); }
    var dockWood = paint(512, 1024, function (g, w, h) {
      g.fillStyle = '#1e2448'; g.fillRect(0, 0, w, h);
      for (var b = 0; b < 160; b++) { var x = r() * w, y = r() * h, rad = 20 + r() * 80, tone = r() < 0.5 ? '10,12,32' : '70,80,140'; var bl = g.createRadialGradient(x, y, 0, x, y, rad); bl.addColorStop(0, 'rgba(' + tone + ',.3)'); bl.addColorStop(1, 'rgba(' + tone + ',0)'); g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      var knots = []; for (var k = 0; k < 9; k++) knots.push([r() * w, r() * h, 6 + r() * 10]);
      for (var i = 0; i < 260; i++) {
        var x0 = r() * w, dark = r() < 0.6; g.strokeStyle = dark ? 'rgba(6,8,22,' + (0.15 + r() * 0.25) + ')' : 'rgba(110,125,200,' + (0.1 + r() * 0.15) + ')'; g.lineWidth = 0.5 + r() * 1.6;
        g.beginPath();
        for (var y2 = 0; y2 <= h; y2 += 8) {
          var x2 = x0 + Math.sin(y2 * 0.008 + i) * 4 + Math.sin(y2 * 0.031 + i * 3) * 1.5;
          knots.forEach(function (kn) { var dy = y2 - kn[1], dx = x2 - kn[0], d = Math.hypot(dx, dy); if (d < kn[2] * 4) x2 += (dx >= 0 ? 1 : -1) * kn[2] * 2.2 * Math.exp(-d / (kn[2] * 1.4)); });
          if (y2) g.lineTo(x2, y2); else g.moveTo(x2, y2);
        }
        g.stroke();
      }
      knots.forEach(function (kn) {
        var kg = g.createRadialGradient(kn[0], kn[1], 0, kn[0], kn[1], kn[2]); kg.addColorStop(0, '#080a1c'); kg.addColorStop(0.6, '#161b3a'); kg.addColorStop(1, 'rgba(22,27,58,0)');
        g.fillStyle = kg; g.beginPath(); g.ellipse(kn[0], kn[1], kn[2] * 0.8, kn[2] * 1.3, 0, 0, 6.29); g.fill();
        g.strokeStyle = 'rgba(4,5,16,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(kn[0], kn[1] + kn[2]); g.lineTo(kn[0] + (r() - 0.5) * 6, kn[1] + kn[2] * 4); g.stroke();
      });
      for (var c = 0; c < 30; c++) { var cx = r() * w, cy = r() * h, cl = 30 + r() * 160; g.strokeStyle = 'rgba(3,4,12,.7)'; g.lineWidth = 0.6 + r() * 1.2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + (r() - 0.5) * 4, cy + cl); g.stroke(); }
      for (var d = 0; d < 3000; d++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '6,8,20' : '150,160,220') + ',' + (0.04 + r() * 0.08) + ')'; g.fillRect(r() * w, r() * h, 1, 1 + r() * 4); }
    }, true);
    var dockStars = paint(512, 1024, function (g, w, h) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      var NC = ['rgba(130,70,210,', 'rgba(60,100,230,', 'rgba(200,90,180,', 'rgba(80,160,230,'];
      for (var n = 0; n < 34; n++) { var x = r() * w, y = r() * h, ln = 100 + r() * 300, col = NC[n % 4]; for (var q = 0; q < 10; q++) { var ny = y + q * ln / 10, nx = x + Math.sin(ny * 0.012 + n) * 14, rad = 16 + r() * 34, nb = g.createRadialGradient(nx, ny, 0, nx, ny, rad); nb.addColorStop(0, col + (0.12 + r() * 0.1) + ')'); nb.addColorStop(1, col + '0)'); g.fillStyle = nb; g.fillRect(nx - rad, ny - rad, rad * 2, rad * 2); } }
      for (var s = 0; s < 2600; s++) { var b = Math.pow(r(), 2.2); g.fillStyle = 'rgba(' + (r() < 0.2 ? '200,210,255' : r() < 0.1 ? '255,225,200' : '255,255,255') + ',' + (0.3 + b * 0.7) + ')'; g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1); }
      for (var s2 = 0; s2 < 300; s2++) { var sx = r() * w, sy = r() * h, sr = 1 + r() * 1.4, sg = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.4); sg.addColorStop(0, 'rgba(255,255,255,1)'); sg.addColorStop(0.4, 'rgba(220,225,255,.6)'); sg.addColorStop(1, 'rgba(200,210,255,0)'); g.fillStyle = sg; g.fillRect(sx - 5, sy - 5, 10, 10); }
      for (var cn = 0; cn < 12; cn++) { var cx = 40 + r() * (w - 80), cy = 40 + r() * (h - 80), pts = []; for (var cs = 0; cs < 4 + Math.floor(r() * 3); cs++) pts.push([cx + (r() - 0.5) * 90, cy + (r() - 0.5) * 120]);
        g.strokeStyle = 'rgba(170,190,255,.32)'; g.lineWidth = 0.8; g.beginPath(); pts.forEach(function (pp, k) { if (k) g.lineTo(pp[0], pp[1]); else g.moveTo(pp[0], pp[1]); }); g.stroke();
        pts.forEach(function (pp) { var cg = g.createRadialGradient(pp[0], pp[1], 0, pp[0], pp[1], 4); cg.addColorStop(0, '#fff'); cg.addColorStop(0.5, 'rgba(210,220,255,.7)'); cg.addColorStop(1, 'rgba(200,210,255,0)'); g.fillStyle = cg; g.fillRect(pp[0] - 4, pp[1] - 4, 8, 8); }); }
      for (var s3 = 0; s3 < 70; s3++) { var gx = r() * w, gy = r() * h, gl = 4 + r() * 6; g.fillStyle = '#fff'; g.beginPath(); g.arc(gx, gy, 1.4, 0, 6.29); g.fill(); g.fillStyle = 'rgba(230,235,255,.75)'; g.fillRect(gx - gl, gy - 0.4, gl * 2, 0.8); g.fillRect(gx - 0.4, gy - gl, 0.8, gl * 2); }
    }, true);
    var woodMat = new THREE.MeshStandardMaterial({ map: dockWood, bumpMap: dockWood, bumpScale: 0.012, roughness: 0.85, vertexColors: true, emissive: new THREE.Color('#ffffff'), emissiveMap: dockStars, emissiveIntensity: 0.8 });
    woodMat.onBeforeCompile = function (sh) { sh.uniforms.uTime = grassTime; sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  vec2 sc = floor(vUv * vec2(256.0, 512.0)); float sh2 = fract(sin(dot(sc, vec2(12.9898, 78.233))) * 43758.5453);\n  totalEmissiveRadiance *= 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * (1.0 + sh2 * 2.5) + sh2 * 40.0), 2.0);\n' +
      '  float lid = floor(vUv.x * 5.0) + floor(vUv.y * 2.0) * 7.0, lh = fract(sin(lid * 91.7) * 4375.85), cyc = uTime * 0.06 + lh, ph = fract(cyc), on = step(0.75, fract(sin((lid + floor(cyc)) * 17.3) * 917.1));\n' +
      '  float dd = ph * 1.6 - 0.3 - fract(vUv.y * 2.0), lx = abs(fract(vUv.x * 5.0) - 0.5);\n' +
      '  totalEmissiveRadiance += vec3(0.75, 0.82, 1.0) * on * step(0.0, dd) * exp(-dd * 14.0) * smoothstep(0.035 + dd * 0.05, 0.0, lx) * 2.5;'); };
    var metalMat = new THREE.MeshStandardMaterial({ color: '#d8dbe8', metalness: 0.85, roughness: 0.3, vertexColors: true });
    var dParts = [], dMetal = [], nailPos = [], postTops = [], dQ = new THREE.Quaternion(), dE = new THREE.Euler(), dS = new THREE.Vector3();
    function dMat(pos, yawOff, rx, rz, s) { dE.set(rx || 0, yawD + (yawOff || 0), rz || 0); dQ.setFromEuler(dE); dS.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1); return new THREE.Matrix4().compose(pos, dQ, dS); }
    function boxUV(w, h, d, su, sv) { var g = new THREE.BoxGeometry(w, h, d, 1, 1, 3), uv = g.attributes.uv, ou = r(), ov = r(); for (var i = 0; i < uv.count; i++) uv.setXY(i, ou + uv.getX(i) * su, ov + uv.getY(i) * sv); return g; }
    var tints = [[0.9, 0.9, 1], [0.8, 0.8, 0.95], [0.86, 0.8, 1], [0.95, 0.95, 1]];
    // Deck boards
    var nailHead = new THREE.CylinderGeometry(0.009, 0.009, 0.004, 8); (function (np) { for (var i = 0; i < np.count; i++) { var a = Math.atan2(np.getZ(i), np.getX(i)), rr2 = Math.hypot(np.getX(i), np.getZ(i)); if (rr2 > 0.001) { var k = Math.round(a / (Math.PI / 4)) % 2 ? 0.45 : 1; np.setX(i, np.getX(i) * k); np.setZ(i, np.getZ(i) * k); } } })(nailHead.attributes.position); nailHead.computeVertexNormals();
    for (var al = -0.35, n = 0; al < DL; n++) {
      var bw = 0.135 + r() * 0.025, newer = r() < 0.06, t = newer ? [1, 0.9, 1.08] : tints[Math.floor(r() * tints.length)], sh = 0.92 + r() * 0.12;
      var bg = boxUV(bw, 0.038, DW + (r() - 0.5) * 0.05, 0.12, 0.85), bp = bg.attributes.position;
      for (var i = 0; i < bp.count; i++) { var z = bp.getZ(i) / (DW / 2); bp.setY(i, bp.getY(i) + (r() < 0 ? 0 : 0.004 * (1 - z * z)) * (n % 3 === 0 ? 1 : 0.3)); }
      bg.computeVertexNormals();
      var c = al + bw / 2, end = (r() - 0.5) * 0.03;
      dParts.push([bg, dMat(dAt(c, end, DY + (r() - 0.5) * 0.005), (r() - 0.5) * 0.012, 0, (r() - 0.5) * 0.02), [t[0] * sh, t[1] * sh, t[2] * sh]]);
      [-0.72, 0, 0.72].forEach(function (ac) { [-0.035, 0.035].forEach(function (o) {
        r(); nailPos.push(dAt(c + o, ac + end, DY + 0.0205));
      }); });
      al += bw + 0.008 + r() * 0.008;
    }
    // Beams
    [-0.72, 0, 0.72].forEach(function (ac) { dParts.push([boxUV(DL + 0.4, 0.16, 0.09, 0.08, 1), dMat(dAt(DL / 2 - 0.15, ac, DY - 0.1)), [0.6, 0.55, 0.5]]); });
    [-0.3, DL - 0.04].forEach(function (al2) { dParts.push([boxUV(0.08, 0.2, DW + 0.1, 0.1, 1), dMat(dAt(al2, 0, DY - 0.09)), [0.62, 0.56, 0.5]]); });
    [DL * 0.2, DL * 0.4, DL * 0.6, DL * 0.8].forEach(function (al2) { dParts.push([boxUV(0.06, 0.12, DW - 0.1, 0.08, 1), dMat(dAt(al2, 0, DY - 0.12)), [0.55, 0.5, 0.45]]); });
    // Pilings
    function pileColour(x, y, z) {
      if (y < WY - 0.02) { var k = Math.min(1, (WY - y) / 0.25); return [0.4 - k * 0.14, 0.42 - k * 0.1, 0.5 - k * 0.12]; }
      if (y < WY + 0.12) return [0.55, 0.55, 0.68];
      return [0.9, 0.9, 1];
    }
    var pileTops = [];
    var PILES = [-0.35, 1.9, 4.1, 6.1, 8.0, DL - 0.1]; PILES.forEach(function (al2, pi) { [-1, 1].forEach(function (sd) {
      var base = dAt(al2, sd * (DW / 2 + 0.07), 0), bot = Math.min(groundHeight(base.x, base.z, FARM), WY) - 0.35, tall = pi === 0 || pi === PILES.length - 1, top = DY + (tall ? 0.75 : 0.06), h = top - bot;
      var pg = new THREE.CylinderGeometry(0.105, 0.12, h, 16, 10), pp = pg.attributes.position, ph = r() * 9;
      for (var i = 0; i < pp.count; i++) { var a = Math.atan2(pp.getZ(i), pp.getX(i)), k = 1 + 0.05 * Math.sin(a * 3 + ph) + 0.03 * Math.sin(pp.getY(i) * 4 + a * 2 + ph); pp.setX(i, pp.getX(i) * k); pp.setZ(i, pp.getZ(i) * k); }
      var uvp = pg.attributes.uv, ou = r(); for (var j = 0; j < uvp.count; j++) uvp.setXY(j, ou + uvp.getX(j) * 0.35, uvp.getY(j) * h * 0.5);
      pg.computeVertexNormals();
      dParts.push([pg, new THREE.Matrix4().makeTranslation(base.x, bot + h / 2, base.z), pileColour]);
      var capG = new THREE.CylinderGeometry(0.1, 0.105, 0.02, 16); dParts.push([capG, new THREE.Matrix4().makeTranslation(base.x, top, base.z), [0.75, 0.75, 0.9]]);
      if (tall) pileTops.push(new THREE.Vector3(base.x, top - 0.18, base.z)); postTops.push(new THREE.Vector3(base.x, top + 0.01, base.z));
    }); });
    var friezeT = [0, 1].map(function (glow) { var t = paint(512, 64, function (g, w, h) { var fr = rand(606);
      g.fillStyle = glow ? '#000' : '#1a2048'; g.fillRect(0, 0, w, h); var ink = glow ? '#cfd9ff' : '#dfe4f2'; g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'round';
      [[5, 2.4], [10, 1], [h - 5, 2.4], [h - 10, 1]].forEach(function (l) { g.lineWidth = l[1]; g.beginPath(); g.moveTo(0, l[0]); g.lineTo(w, l[0]); g.stroke(); });
      for (var d = 0; d < w; d += 16) { g.beginPath(); g.arc(d + 8, 5, 1.6, 0, 6.29); g.arc(d + 8, h - 5, 1.6, 0, 6.29); g.fill(); }
      g.lineWidth = 1.6; for (var k = 0; k < 4; k++) { var cx = k * 128 + 64, cy = h / 2;
        g.beginPath(); g.arc(cx - 34, cy, 9, 0.3, 4.6); g.stroke(); g.beginPath(); g.arc(cx - 46, cy + 4, 5, 3.6, 6.9); g.stroke(); g.beginPath(); g.arc(cx + 34, cy, 9, 3.4, 7.8, true); g.stroke(); g.beginPath(); g.arc(cx + 46, cy + 4, 5, 2.5, 5.9, true); g.stroke();
        if (k % 2) { g.beginPath(); g.arc(cx, cy, 11, 0.6, 5.7); g.arc(cx + 5, cy, 9, 5.3, 1, true); g.fill(); } else { g.beginPath(); for (var a = 0; a < 10; a++) { var rr = a % 2 ? 4.5 : 12, an = a / 10 * 6.283 - 1.571; if (a) g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); else g.moveTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); } g.closePath(); g.fill(); }
        g.beginPath(); g.arc(cx - 20, cy - 2, 2.4, 0, 6.29); g.fill(); g.beginPath(); g.arc(cx + 20, cy - 2, 3, 0, 6.29); g.stroke(); g.beginPath(); g.ellipse(cx + 20, cy - 2, 6, 1.8, -0.3, 0, 6.29); g.stroke();
        for (var sp = 0; sp < 6; sp++) { g.globalAlpha = 0.8; g.fillRect(k * 128 + fr() * 128, 14 + fr() * (h - 28), 1.2, 1.2); } g.globalAlpha = 1; }
    }, true); t.wrapS = THREE.RepeatWrapping; t.repeat.set((DL + 0.4) / 0.55, 1); return t; });
    var friezeM = new THREE.MeshStandardMaterial({ map: friezeT[0], emissive: new THREE.Color('#8ea6ff'), emissiveMap: friezeT[1], emissiveIntensity: 0.7, metalness: 0.4, roughness: 0.45 });
    var frieze = [-1, 1].map(function (sd) { var fb = new THREE.Mesh(new THREE.BoxGeometry(DL + 0.4, 0.075, 0.014), friezeM); fb.position.copy(dAt(DL / 2 - 0.15, sd * (DW / 2 + 0.02), DY - 0.012)); fb.rotation.y = yawD; scene.add(fb); return fb; });
    var dockMesh = new THREE.Mesh(merge(dParts, true), woodMat), metalMesh = new THREE.Mesh(merge(dMetal, true), metalMat);
    dockMesh.castShadow = dockMesh.receiveShadow = metalMesh.castShadow = true; scene.add(dockMesh); scene.add(metalMesh);
    // Rope
    var ropeTex = paint(64, 256, function (g, w, h) {
      g.fillStyle = '#3c4378'; g.fillRect(0, 0, w, h);
      for (var y = -h; y < h * 2; y += 9) { g.strokeStyle = 'rgba(15,18,45,.55)'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 22); g.stroke(); g.strokeStyle = 'rgba(200,210,255,.4)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, y + 3); g.lineTo(w, y + 25); g.stroke(); }
      for (var f = 0; f < 300; f++) { g.fillStyle = 'rgba(220,225,255,.25)'; g.fillRect(r() * w, r() * h, 1, 3); }
    }, true);
    var ropeStars = paint(64, 256, function (g, w, h) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (var f = 0; f < 60; f++) { g.fillStyle = 'rgba(230,235,255,' + (0.5 + r() * 0.5) + ')'; g.fillRect(r() * w, r() * h, 1.5, 1.5); } }, true);
    var ropeMat = new THREE.MeshStandardMaterial({ map: ropeTex, roughness: 0.6, metalness: 0.2, emissive: new THREE.Color('#ffffff'), emissiveMap: ropeStars, emissiveIntensity: 1 }), ropes = [];
    function ropeBetween(a, b, sag) {
      var pts = []; for (var i = 0; i <= 20; i++) { var k = i / 20; pts.push(a.clone().lerp(b, k).add(new THREE.Vector3(0, -sag * 4 * k * (1 - k), 0))); }
      var tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.022, 8, false), uv = tg.attributes.uv; for (var j = 0; j < uv.count; j++) uv.setXY(j, uv.getY(j), uv.getX(j) * a.distanceTo(b) * 3);
      ropes.push([tg, new THREE.Matrix4()]);
    }
    var byS = [[], []]; pileTops.forEach(function (p, i) { byS[i % 2].push(p); });
    byS.forEach(function (side) { ropeBetween(side[0], side[1], 0.32); side.forEach(function (p) { for (var w2 = 0; w2 < 3; w2++) ropes.push([new THREE.TorusGeometry(0.125, 0.021, 8, 20), new THREE.Matrix4().compose(p.clone().setY(p.y - 0.02 + w2 * 0.04), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1))]); }); });
    var ropeMesh = new THREE.Mesh(merge(ropes), ropeMat); ropeMesh.castShadow = true; scene.add(ropeMesh);
    var lampGlowTex = (function () { var S = 64, d = new Uint8Array(S * S * 4); for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var q = Math.hypot((x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5) * 2, k = (y * S + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.pow(Math.max(0, 1 - q), 2.2) * 255; } var t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
    // Boat
    var boat = (function () {
      var br = rand(733), BL = 1.45, BW = 0.42, g = new THREE.Group();
      function bHalf(u) { return BW * Math.pow(Math.max(0, 1 - u * u), 0.7); }
      function bSheer(u) { return 0.25 + 0.05 * u * u + 0.2 * Math.pow(u, 6); }
      function bKeel(u) { return -0.11 + 0.03 * u * u + 0.16 * Math.pow(u, 6); }
      function hullPt(u, v, inset) {
        var B = Math.max(0, bHalf(u) - inset), Sh = bSheer(u) - inset * 0.3, K = bKeel(u) + inset * 1.3, s = v * Math.PI / 2;
        var y = K + (Sh - K) * (1 - Math.cos(s)), z = B * Math.pow(Math.sin(s), 0.5);
        return new THREE.Vector3(u * BL + 0.1 * u * Math.abs(u) * v, y, z);
      }
      function halfAt(u, y, inset) { var z = 0; for (var k = 0; k <= 60; k++) { var p = hullPt(u, k / 60, inset); if (p.y <= y) z = p.z; } return z; }
      function hullGeo(inset, outward) {
        var NU = 72, NV = 32, pos = [], uv = [], idx = [], sd, i, k;
        for (sd = 0; sd < 2; sd++) for (i = 0; i <= NU; i++) for (k = 0; k <= NV; k++) { var u = -1 + 2 * i / NU, p = hullPt(u, k / NV, inset); pos.push(p.x, p.y, sd ? -p.z : p.z); uv.push(i / NU, k / NV); }
        for (sd = 0; sd < 2; sd++) for (i = 0; i < NU; i++) for (k = 0; k < NV; k++) { var o = sd * (NU + 1) * (NV + 1), a = o + i * (NV + 1) + k, b = a + NV + 1; if (sd) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
        var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
        var nz = geo.attributes.normal.getZ(Math.round(NU / 2) * (NV + 1) + Math.round(NV * 0.6));
        if ((nz > 0) !== outward) { for (i = 0; i < idx.length; i += 3) { var t2 = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t2; } geo.setIndex(idx); geo.computeVertexNormals(); }
        return geo;
      }
      // Pale wood, carved with flowing lines
      // Carving: a flowing vine with leaves, spiral tendrils and dawn blossoms, cut into the plum and filled with light
      var ASP = 2.6, CL = 1024 * 2 * ASP, VP = CL / 3.5, VINE = [], TEND = [], LEAF = [], BLOOM = [];
      for (var vx = CL * 0.05; vx <= CL * 0.95; vx += 12) { var vt = (vx - CL * 0.05) / (CL * 0.9); VINE.push([vx, 322 + 46 * Math.sin(vx / VP * Math.PI * 2), 3 + 13 * Math.pow(Math.sin(vt * Math.PI), 0.6)]); }
      for (var tn = 1; tn < 7; tn++) { var tx = CL * 0.05 + VP * (tn / 2 - 0.25 + 0.12), up = tn % 2 === 1, ty = 322 + 46 * Math.sin(tx / VP * Math.PI * 2), sp = [], dir = up ? -1 : 1, TR = up ? 42 : 72, TW = up ? 7 : 10;   // Spiral tendrils
        var cx2 = tx + TR * 0.9, cy2 = ty + dir * TR * 1.25; for (var a = 0; a <= 9.5; a += 0.1) { var r = TR * Math.pow(1 - a / 11, 1.2), ang = (up ? Math.PI * 0.5 : -Math.PI * 0.5) + a * dir * -1; sp.push([cx2 + Math.cos(ang) * r * -1, cy2 + Math.sin(ang) * r * -dir * -1, TW * (1 - a / 10.5) + 0.8]); }
        sp.unshift([tx - 16, ty - dir * 3, TW + 1]); TEND.push(sp); BLOOM.push([cx2 + 2, cy2 + dir * 2, up ? 15 : 24]); }
      for (var lf = 0; lf < 26; lf++) { var lx = CL * 0.08 + lf * CL * 0.84 / 25, ly = 322 + 46 * Math.sin(lx / VP * Math.PI * 2), slope = 46 * Math.cos(lx / VP * Math.PI * 2) * Math.PI * 2 / VP, sd2 = lf % 2 ? 1 : -1; LEAF.push([lx, ly, Math.atan(slope) + sd2 * 0.7, (sd2 < 0 ? 50 : 70) + (lf % 3) * 10]); }   // Leaves
      function carving(c, mode) {                                           // mode 0: paint, 1: depth, 2: glow
        var u = c.canvas.height / 1024; c.save(); c.scale(u / ASP, u);
        function taper(pts, off, col) { if (pts.length < 2) return; var L = [], R = [];
          pts.forEach(function (p, i) { var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl, wv = p[2] / 2; L.push([p[0] + nx * wv + off, p[1] + ny * wv + off]); R.push([p[0] - nx * wv + off, p[1] - ny * wv + off]); });
          c.fillStyle = col; c.beginPath(); L.concat(R.reverse()).forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); c.fill(); }
        function leaf(l, off, col, rib) { c.save(); c.translate(l[0] + off, l[1] + off); c.rotate(l[2]); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l[3] * 0.25, -l[3] * 0.34, l[3] * 0.72, -l[3] * 0.26, l[3], 0); c.bezierCurveTo(l[3] * 0.72, l[3] * 0.26, l[3] * 0.25, l[3] * 0.34, 0, 0); c.fill();
          if (rib) { c.strokeStyle = rib; c.lineWidth = 2.4; c.beginPath(); c.moveTo(2, 0); c.quadraticCurveTo(l[3] * 0.5, -l[3] * 0.03, l[3] * 0.92, 0); c.stroke(); } c.restore(); }
        function bloom(b, off, col, mid) { for (var pt = 0; pt < 5; pt++) { var pa = pt / 5 * Math.PI * 2; c.save(); c.translate(b[0] + off, b[1] + off); c.rotate(pa); c.fillStyle = col; c.beginPath(); c.ellipse(0, -b[2] * 0.62, b[2] * 0.36, b[2] * 0.6, 0, 0, 6.29); c.fill(); c.restore(); }
          if (mid) { c.fillStyle = mid; c.beginPath(); c.arc(b[0] + off, b[1] + off, b[2] * 0.26, 0, 6.29); c.fill(); } }
        function rail(off, col) { c.fillStyle = col; c.fillRect(CL * 0.04 + off, 64 + off, CL * 0.92, 3.5); c.fillRect(CL * 0.04 + off, 88 + off, CL * 0.92, 3.5); for (var dx = CL * 0.05; dx < CL * 0.95; dx += 34) { c.beginPath(); c.arc(dx + off, 77.5 + off, 3.2, 0, 6.29); c.fill(); } }   // A beaded line under the rail
        function all(off, col, rib, mid) { rail(off, col); taper(VINE, off, col); TEND.forEach(function (t) { taper(t, off, col); }); LEAF.forEach(function (l) { leaf(l, off, col, rib); }); BLOOM.forEach(function (b) { bloom(b, off, col, mid); }); }
        if (mode === 0) { all(2.5, 'rgba(12,0,14,.75)'); all(0, '#e2b6e6', 'rgba(120,60,125,.8)', '#fff0fb'); all(-1.2, 'rgba(255,240,255,.0)'); }   // Shadow in the cut, then the inlay
        else if (mode === 1) all(0, '#000');
        else { c.shadowColor = '#fff'; c.shadowBlur = 7; all(0, '#fff', null, '#fff'); }
        c.restore();
      }
      var outT = paint(2048, 1024, function (c, w, h) {
        c.fillStyle = '#3d1c3e'; c.fillRect(0, 0, w, h);
        for (var i = 0; i < 260; i++) { var y0 = br() * h; c.strokeStyle = 'rgba(' + (br() < 0.6 ? '20,6,22' : '140,80,140') + ',' + (0.1 + br() * 0.18) + ')'; c.lineWidth = 0.5 + br() * 1.2; c.beginPath(); c.moveTo(0, y0);
          for (var x = 0; x <= w; x += 32) c.lineTo(x, y0 + Math.sin(x * 0.008 + i) * 3); c.stroke(); }   // Fine grain
        var wl = c.createLinearGradient(0, h * 0.55, 0, h); wl.addColorStop(0, 'rgba(15,10,20,0)'); wl.addColorStop(0.25, 'rgba(15,10,20,.3)'); wl.addColorStop(1, 'rgba(15,10,20,.5)'); c.fillStyle = wl; c.fillRect(0, h * 0.55, w, h * 0.45);   // Wet below the waterline
        carving(c, 0);
      }, true);
      var outBump = paint(2048, 1024, function (c, w, h) { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); carving(c, 1); }, false);
      var outGlow = paint(2048, 1024, function (c, w, h) { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); carving(c, 2); }, false);
      var inT = paint(512, 256, function (c, w, h) { c.fillStyle = '#4f2443'; c.fillRect(0, 0, w, h);
        for (var i = 0; i < 120; i++) { var y0 = br() * h; c.strokeStyle = 'rgba(' + (br() < 0.6 ? '40,14,34' : '200,140,180') + ',' + (0.08 + br() * 0.14) + ')'; c.lineWidth = 0.5 + br(); c.beginPath(); c.moveTo(0, y0); c.bezierCurveTo(w * 0.3, y0 + (br() - 0.5) * 4, w * 0.7, y0 + (br() - 0.5) * 4, w, y0); c.stroke(); }
        for (var k = 1; k < 9; k++) { c.fillStyle = 'rgba(40,14,34,.3)'; c.fillRect(0, h * k / 9, w, 1); } }, true);
      var shim = { value: 0 };
      var outM = new THREE.MeshPhysicalMaterial({ map: outT, bumpMap: outBump, bumpScale: 0.004, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12, emissive: new THREE.Color('#ff8fe0'), emissiveMap: outGlow, emissiveIntensity: 1 });
      outM.onBeforeCompile = function (sh) { sh.uniforms.uShim = shim; sh.fragmentShader = 'uniform float uShim;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat sb = exp(-pow((vUv.x - fract(uShim)) * 7.0, 2.0)) + exp(-pow((vUv.x - fract(uShim) + 1.0) * 7.0, 2.0));\ntotalEmissiveRadiance *= 0.55 + 1.8 * sb;'); };   // Shimmer running along the carving
      var inM = new THREE.MeshStandardMaterial({ map: inT, roughness: 0.45, side: THREE.DoubleSide });
      var paleM = new THREE.MeshStandardMaterial({ map: inT, roughness: 0.4, vertexColors: true });
      var pearlM = new THREE.MeshStandardMaterial({ color: '#e9e4f0', metalness: 0.85, roughness: 0.2, vertexColors: true });
      var gemM = new THREE.MeshPhysicalMaterial({ color: '#ffd6f2', emissive: new THREE.Color('#ff7fd4'), emissiveIntensity: 0.9, roughness: 0.05, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9, flatShading: true });
      var hullOut = new THREE.Mesh(hullGeo(0, true), outM), hullIn = new THREE.Mesh(hullGeo(0.018, false), inM);
      hullOut.castShadow = hullOut.receiveShadow = hullIn.receiveShadow = true; g.add(hullOut, hullIn);
      var capP = [], capI = []; [-1, 1].forEach(function (sd, n) { for (var ci = 0; ci <= 72; ci++) { var u = -1 + ci / 36, po = hullPt(u, 1, 0), pi = hullPt(u, 1, 0.018), o = n * 146 + ci * 2; capP.push(po.x, po.y, sd * po.z, pi.x, pi.y, sd * pi.z); if (ci) capI.push(o - 2, o - 1, o, o - 1, o + 1, o, o - 2, o, o - 1, o - 1, o, o + 1); } });
      var capG = new THREE.BufferGeometry(); capG.setAttribute('position', new THREE.Float32BufferAttribute(capP, 3)); capG.setIndex(capI); capG.computeVertexNormals(); g.add(new THREE.Mesh(capG, inM));   // Closing the top of the planking under the rail
      var lidP = [], lidI = []; for (var li = 0; li <= 120; li++) { var lu = -1 + li / 60, lp = new THREE.Vector3(); for (var lk = 0; lk <= 200; lk++) { var hp = hullPt(lu, lk / 200, 0.01); if (hp.y <= 0.045) lp = hp; } lidP.push(lp.x, 0.045, lp.z, lp.x, 0.045, -lp.z); if (li) lidI.push(li * 2 - 2, li * 2 - 1, li * 2, li * 2 - 1, li * 2 + 1, li * 2); }
      var lidG = new THREE.BufferGeometry(); lidG.setAttribute('position', new THREE.Float32BufferAttribute(lidP, 3)); lidG.setIndex(lidI);
      var lid = new THREE.Mesh(lidG, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })); lid.renderOrder = 4; g.add(lid);   // Keeps the water out
      var wood = [], pearl = [], tube = function (arr, pts, rad, segs, col) { arr.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segs || 48, rad, 8, false), new THREE.Matrix4(), col || [1, 1, 1]]); };
      [-1, 1].forEach(function (sd) {
        var gw = [], iw = []; for (var i = 0; i <= 48; i++) { var u = -0.985 + 1.97 * i / 48, p = hullPt(u, 1, 0), pi = hullPt(u, 1, 0.03); gw.push(new THREE.Vector3(p.x, p.y + 0.006, sd * (p.z - 0.008))); iw.push(new THREE.Vector3(pi.x, pi.y - 0.012, sd * pi.z)); }
        tube(pearl, gw, 0.014, 80); tube(wood, iw, 0.01, 60);                 // Pearl rail and inwale
      });
      // Swan neck at the bow, a curl at the stern
      function scroll(sd, h, r0, turns) { var top = hullPt(sd, 1, 0), pts = [hullPt(sd, 0.4, 0), hullPt(sd, 0.8, 0), top];
        for (var a = 0; a <= turns; a += 0.12) { var r = r0 * Math.pow(1 - a / (turns + 1.5), 1.3), cx = top.x + sd * 0.02, cy = top.y + h; pts.push(new THREE.Vector3(cx + sd * Math.sin(a) * r - sd * 0.0, cy - Math.cos(a) * r + r0 * 0, 0)); }
        return pts; }
      var neck = scroll(1, 0.34, 0.24, 5), tail = scroll(-1, 0.12, 0.09, 6.5);
      var featT = paint(512, 128, function (c, w, h) {                     // Carved feathers
        c.fillStyle = '#41193f'; c.fillRect(0, 0, w, h); c.scale(2, 1.6);
        for (var row = 0; row < 12; row++) for (var col = 0; col < 6; col++) { var x = row * 22 + 6, y = col * 16 + (row % 2) * 8 - 8;
          var fg = c.createLinearGradient(x - 20, y, x + 4, y); fg.addColorStop(0, 'rgba(30,8,30,.6)'); fg.addColorStop(1, 'rgba(130,70,125,.9)'); c.fillStyle = fg;
          c.beginPath(); c.moveTo(x - 22, y - 9); c.quadraticCurveTo(x + 4, y - 10, x + 6, y); c.quadraticCurveTo(x + 4, y + 10, x - 22, y + 9); c.fill();
          c.strokeStyle = 'rgba(235,190,240,.55)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 6, y - 9.5); c.quadraticCurveTo(x + 4, y - 9, x + 6, y); c.quadraticCurveTo(x + 4, y + 9, x - 6, y + 9.5); c.stroke();
          c.strokeStyle = 'rgba(20,4,20,.45)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x - 18, y); c.lineTo(x + 3, y); c.stroke();   // Quill
          for (var b = -14; b < 2; b += 3) { c.beginPath(); c.moveTo(x + b, y); c.lineTo(x + b - 4, y - 6); c.moveTo(x + b, y); c.lineTo(x + b - 4, y + 6); c.stroke(); } }   // Barbs
      }, true);
      var neckT = paint(256, 64, function (c, w, h) { c.fillStyle = '#4f2443'; c.fillRect(0, 0, w, h);   // Even plum, grain only
        for (var i = 0; i < 60; i++) { var y0 = br() * h; c.strokeStyle = 'rgba(' + (br() < 0.6 ? '40,14,34' : '200,140,180') + ',' + (0.05 + br() * 0.08) + ')'; c.lineWidth = 0.5 + br(); c.beginPath(); c.moveTo(0, y0); c.lineTo(w, y0 + (br() - 0.5) * 3); c.stroke(); } }, true);
      var neckM = new THREE.MeshPhysicalMaterial({ map: neckT, bumpMap: featT, bumpScale: 0.003, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 });
      [[neck, 0.05, 5], [tail, 0.034, 2]].forEach(function (sc) {         // Swan neck and stern scroll: oval, tapering, feathered
        var path = new THREE.CatmullRomCurve3(sc[0]), NS = sc[0].length * 5, RS = 18, tg = new THREE.TubeGeometry(path, NS, 1, RS, false), tp = tg.attributes.position, tuv = tg.attributes.uv, pts2 = path.getSpacedPoints(NS);
        for (var i = 0; i < tp.count; i++) { var seg = Math.floor(i / (RS + 1)), k = seg / NS, c = pts2[Math.min(seg, NS)], rr = sc[1] * (1 - k * 0.72) * (1 + 0.25 * Math.exp(-k * 14)) * (sc[0] === neck ? Math.max(0.03, Math.pow(Math.min(1, (1 - k) / 0.14), 0.75)) : 1);   // The swirl tapering to a point
          tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * rr, c.y + (tp.getY(i) - c.y) * rr, c.z + (tp.getZ(i) - c.z) * rr * 0.72); tuv.setX(i, tuv.getX(i) * sc[2]); }
        tg.computeVertexNormals(); var nm = new THREE.Mesh(tg, neckM); nm.castShadow = true; g.add(nm);
        if (sc[0] === tail) { var Z = new THREE.Vector3(0, 0, 1), side = function (k) { return new THREE.Vector3().crossVectors(Z, path.getTangentAt(k)).normalize(); }, tR = function (k) { return sc[1] * (1 - k * 0.72) * (1 + 0.25 * Math.exp(-k * 14)); };   // Silver filigree and seed pearls
          var on = function (k, ang, out) { var c = path.getPointAt(k), r = tR(k) * out; return c.addScaledVector(side(k), Math.cos(ang) * r).addScaledVector(Z, Math.sin(ang) * r * 0.72); };
          var gran = new THREE.SphereGeometry(1, 8, 6), dot = function (p, r, col) { pearl.push([gran, new THREE.Matrix4().compose(p, new THREE.Quaternion(), new THREE.Vector3(r, r, r)), col || [1, 1, 1]]); };
          var rope = function (pts, n) { for (var st = 0; st < 2; st++) { var sp = []; for (var q = 0; q < pts.length; q++) { var t = pts[Math.min(q + 1, pts.length - 1)].clone().sub(pts[Math.max(q - 1, 0)]).normalize(), sd = new THREE.Vector3().crossVectors(t, n).normalize(), ph = q * 0.9 + st * Math.PI;
            sp.push(pts[q].clone().addScaledVector(sd, Math.cos(ph) * 0.00055).addScaledVector(n, Math.sin(ph) * 0.00055)); } tube(pearl, sp, 0.00045, sp.length * 2); } };
          [0.36, 0.64, 0.82].forEach(function (mk, mi) { var C = path.getPointAt(mk), T = path.getTangentAt(mk), N = side(mk), rr = tR(mk), ms = rr / 0.022;
            [-1, 1].forEach(function (sd2) { var B = Z.clone().multiplyScalar(sd2), at = function (x, y) { var zz = 0.72 * rr * Math.sqrt(Math.max(0, 1 - Math.pow(y / rr, 2))) + 0.0007; return C.clone().addScaledVector(T, x).addScaledVector(N, y).addScaledVector(B, zz); };
              [-1, 1].forEach(function (h) { var pts = [], last; for (var a = 0; a <= 3.4 * Math.PI; a += 0.12) { var r = 0.009 * ms * Math.exp(-0.2 * a), x = h * (0.011 * ms - r * Math.cos(a)), y = h * r * Math.sin(a) * 0.9; last = at(x, y); pts.push(last); } rope(pts, B); dot(last, 0.0014 * ms); });   // An S of twisted wire, curling at both ends
              dot(at(0, 0), 0.0026 * ms, [1, 0.95, 1]); [-1, 1].forEach(function (h) { dot(at(0, h * 0.0062 * ms), 0.0011 * ms); dot(at(h * 0.0045 * ms, 0), 0.0009 * ms); }); }); });
          for (var gk = 0.08; gk < 0.93; gk += 0.018) dot(on(gk, 0, 1.0), 0.0013 * (1.1 - gk * 0.5));
          for (var bk = 0.36; bk < 0.95; bk += 0.12) [-1, 1].forEach(function (z) { dot(on(bk, z * Math.PI / 2, 0.98), 0.003 * (1.2 - bk * 0.55), [1, 0.95, 1]); }); }
        if (sc[0] === tail) { var cap = new THREE.SphereGeometry(sc[1] * 0.28, 12, 8); cap.scale(1, 1, 0.72); var e = pts2[NS]; pearl.push([cap, new THREE.Matrix4().makeTranslation(e.x, e.y, e.z), [1, 1, 1]]); }   // Silver tip
        [0.16, 0.24, 0.5].forEach(function (k, n) { var p = path.getPointAt(k), tn = path.getTangentAt(k), rr = sc[1] * (1 - k * 0.72) * (1 + 0.25 * Math.exp(-k * 14));   // Silver collars
          var col = new THREE.TorusGeometry(1, n === 1 ? 0.14 : 0.1, 6, 24); col.scale(rr * 1.06, rr * 1.06 * 0.78, rr * 1.06); pearl.push([col, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tn), new THREE.Vector3(1, 1, 1)), [1, 1, 1]]); });
      });
      for (var ru = -0.8; ru < 0.82; ru += 0.1) { var rp = []; for (var rv = 1; rv >= -1.001; rv -= 0.1) { var hp = hullPt(ru, Math.abs(rv), 0.022); rp.push(new THREE.Vector3(hp.x, hp.y, rv < 0 ? -hp.z : hp.z)); } tube(wood, rp, 0.007, 30, [0.95, 0.93, 0.9]); }   // Fine ribs
      [-0.06, 0.06].forEach(function (z) { wood.push([new THREE.BoxGeometry(1.5, 0.012, 0.08), new THREE.Matrix4().makeTranslation(0, -0.075, z), [0.92, 0.9, 0.88]]); });   // Floor slats
      [-0.45, 0.32].forEach(function (u) { var zz = halfAt(u, 0.13, 0.022); wood.push([new THREE.BoxGeometry(0.16, 0.022, zz * 2), new THREE.Matrix4().makeTranslation(u * BL, 0.13, 0), [1, 1, 1]]); });   // Seats
      // Crystals set along the rail (built with the jewel's materials, further down)
      var gems = [], SIDE = [];
      [-1, 1].forEach(function (sd) { for (var gu = -0.72; gu <= 0.73; gu += 0.18) { var p = hullPt(gu, 0.86, 0), du = hullPt(gu + 0.01, 0.86, 0).sub(hullPt(gu - 0.01, 0.86, 0)), dv = hullPt(gu, 0.87, 0).sub(hullPt(gu, 0.85, 0)), nn = new THREE.Vector3().crossVectors(du, dv).normalize(); if (nn.z < 0) nn.negate(); p.z *= sd; nn.z *= sd; SIDE.push({ p: p, n: nn, u: gu }); } });   // Facing straight out of the plank
      // The crown jewel: a brilliant-cut crystal in an ornate silver setting
      function envFace(f, n, fire) {                                       // What the silver and the stone reflect: sky, sun, treeline, grass, water
        var S = 128, c = document.createElement('canvas'); c.width = c.height = S; var x = c.getContext('2d'), er = rand(900 + n);
        if (f === 'py') { var sg = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.7); sg.addColorStop(0, '#fff6ef'); sg.addColorStop(1, '#f6c7cf'); x.fillStyle = sg; x.fillRect(0, 0, S, S); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(S * 0.65, S * 0.35, 7, 0, 6.29); x.fill(); }
        else if (f === 'ny') { x.fillStyle = '#2a282c'; x.fillRect(0, 0, S, S); for (var w = 0; w < 30; w++) { x.fillStyle = 'rgba(255,220,235,' + (er() * 0.2) + ')'; x.fillRect(er() * S, er() * S, 4 + er() * 18, 1); } }
        else { var gr = x.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#f4bfcb'); gr.addColorStop(0.45, '#fde6e0'); gr.addColorStop(0.5, '#e9cfc6'); gr.addColorStop(0.5, '#8a8a80'); gr.addColorStop(0.62, '#6c6c66'); gr.addColorStop(0.64, '#55545a'); gr.addColorStop(1, '#2a282c'); x.fillStyle = gr; x.fillRect(0, 0, S, S);
          x.fillStyle = '#7d7f78'; x.beginPath(); x.moveTo(0, S * 0.5); for (var tx = 0; tx <= S; tx += 4) x.lineTo(tx, S * 0.5 - (Math.sin(tx * 0.09 + n) * 3 + Math.sin(tx * 0.23 + n * 2) * 2 + 4) * (er() * 0.4 + 0.8)); x.lineTo(S, S * 0.5); x.fill();   // Treeline
          if (n === 0) { x.fillStyle = '#ffffff'; x.beginPath(); x.arc(S * 0.3, S * 0.32, 5, 0, 6.29); x.fill(); var sun = x.createRadialGradient(S * 0.3, S * 0.32, 0, S * 0.3, S * 0.32, 24); sun.addColorStop(0, 'rgba(255,255,255,.8)'); sun.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sun; x.fillRect(0, 0, S, S); }
          for (var cl = 0; cl < 4; cl++) { var cx = er() * S, cy = 10 + er() * 35, cg = x.createRadialGradient(cx, cy, 0, cx, cy, 14); cg.addColorStop(0, 'rgba(255,255,255,.55)'); cg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = cg; x.fillRect(cx - 14, cy - 8, 28, 16); }   // Clouds
          for (var rf = 0; rf < 14; rf++) { x.fillStyle = 'rgba(255,230,240,' + (0.1 + er() * 0.25) + ')'; x.fillRect(er() * S, S * (0.66 + er() * 0.3), 6 + er() * 20, 1); } }   // Light on the water
        if (fire) { var FC = ['#ff3b6b', '#ffd23b', '#3bff9a', '#3b8bff', '#c43bff', '#ffffff']; for (var sp = 0; sp < 26; sp++) { var sx = er() * S, sy = er() * S, sr = 1 + er() * 2.5; x.fillStyle = FC[sp % FC.length]; x.globalAlpha = 0.7 + er() * 0.3; x.beginPath(); x.arc(sx, sy, sr, 0, 6.29); x.fill(); } x.globalAlpha = 1; }   // Coloured fire
        return c;
      }
      var envC = new THREE.CubeTexture(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(function (f, n) { return envFace(f, n, false); })); envC.encoding = THREE.sRGBEncoding; envC.needsUpdate = true;
      var envR = new THREE.CubeTexture(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(function (f, n) { return envFace(f, n, true); })); envR.mapping = THREE.CubeRefractionMapping; envR.encoding = THREE.sRGBEncoding; envR.needsUpdate = true;   // Seen through the stone, with its fire
      var neckTop = hullPt(1, 1, 0), GC = new THREE.Vector3(neckTop.x + 0.04, neckTop.y + 0.29, 0), SEG = 24, j0 = g.children.length;   // In the open middle of the swirl
      var cutP = [[0, -0.05], [0.004, -0.047], [0.012, -0.037], [0.022, -0.022], [0.0305, -0.007], [0.033, -0.002], [0.033, 0.0015], [0.0315, 0.0045], [0.028, 0.0095], [0.023, 0.0145], [0.018, 0.0185], [0, 0.019]];   // Culet, pavilion, girdle, crown, table
      var cutG = new THREE.LatheGeometry(cutP.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), SEG), cp2 = cutG.attributes.position;
      for (var cv2 = 0; cv2 < cp2.count; cv2++) { var ring = cv2 % cutP.length, tw2 = (ring % 2) * Math.PI / SEG, cx2 = cp2.getX(cv2), cz2 = cp2.getZ(cv2); cp2.setX(cv2, cx2 * Math.cos(tw2) - cz2 * Math.sin(tw2)); cp2.setZ(cv2, cx2 * Math.sin(tw2) + cz2 * Math.cos(tw2)); }   // Alternate rings twisted into star, kite and pavilion facets
      cutG = cutG.toNonIndexed(); cutG.computeVertexNormals();
      var jewelM = new THREE.MeshPhysicalMaterial({ color: '#ffe6f3', emissive: new THREE.Color('#ff5fbf'), emissiveIntensity: 0.05, roughness: 0, metalness: 0.85, clearcoat: 1, clearcoatRoughness: 0, flatShading: true, envMap: envC, envMapIntensity: 1.5, transparent: true, opacity: 0.42, depthWrite: false });   // Front facets: reflections and sparkle
      var coreM = new THREE.MeshStandardMaterial({ color: '#ffaad6', emissive: new THREE.Color('#ff3fa6'), emissiveIntensity: 0.08, roughness: 0, metalness: 1, flatShading: true, envMap: envR, envMapIntensity: 1.7, refractionRatio: 0.41, side: THREE.BackSide });   // Back facets: light bent through the stone
      var bigGem = new THREE.Mesh(cutG, jewelM); bigGem.position.copy(GC); bigGem.renderOrder = 8; g.add(bigGem); gems.push({ m: bigGem, u: 1 });
      var core = new THREE.Mesh(cutG, coreM); core.scale.setScalar(0.998); bigGem.add(core);
      var silverT = paint(256, 256, function (c, w, h) { c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, w, h);   // Polish: fine scratches and soft wear
        for (var i = 0; i < 900; i++) { var x = br() * w, y = br() * h, l = 4 + br() * 30, a = (br() - 0.5) * 0.6 + (i % 3 ? 0 : Math.PI / 2); c.strokeStyle = 'rgba(' + (br() < 0.5 ? '40,40,40' : '200,200,200') + ',' + (0.15 + br() * 0.3) + ')'; c.lineWidth = 0.4 + br() * 0.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
        for (var j = 0; j < 40; j++) { var x2 = br() * w, y2 = br() * h, r2 = 6 + br() * 20, rg = c.createRadialGradient(x2, y2, 0, x2, y2, r2); rg.addColorStop(0, 'rgba(160,160,160,.35)'); rg.addColorStop(1, 'rgba(160,160,160,0)'); c.fillStyle = rg; c.fillRect(x2 - r2, y2 - r2, r2 * 2, r2 * 2); } }, false);
      var engrT = paint(256, 128, function (c, w, h) { c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);   // Hand engraving: bright-cut chevrons and fine lines
        for (var e = 0; e < 16; e++) { var x = e * 16 + 4; c.lineWidth = 2; c.strokeStyle = '#2e2e2e'; c.beginPath(); c.moveTo(x, 8); c.lineTo(x + 8, h / 2); c.lineTo(x, h - 8); c.stroke(); c.lineWidth = 1; c.strokeStyle = '#e8e8e8'; c.beginPath(); c.moveTo(x + 2, 8); c.lineTo(x + 10, h / 2); c.lineTo(x + 2, h - 8); c.stroke(); }
        c.strokeStyle = '#3a3a3a'; c.lineWidth = 1; [h * 0.12, h * 0.88].forEach(function (y) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); });
        for (var i = 0; i < 500; i++) { c.fillStyle = 'rgba(' + (br() < 0.5 ? '60,60,60' : '190,190,190') + ',.3)'; c.fillRect(br() * w, br() * h, 1 + br() * 6, 0.6); } }, false);
      var silverM = new THREE.MeshStandardMaterial({ color: '#f3efea', metalness: 1, roughness: 0.3, roughnessMap: silverT, bumpMap: engrT, bumpScale: 0.0005, envMap: envC, envMapIntensity: 1.7, vertexColors: true });   // Sterling silver
      var setG = [], bead = new THREE.SphereGeometry(1, 8, 6), at = function (x, y, z) { return new THREE.Vector3(GC.x + x, GC.y + y, GC.z + z); };
      function rope(rad, y, sr, tw) { [0, Math.PI].forEach(function (ph) { var rp = []; for (var ri = 0; ri <= 360; ri++) { var ra = ri / 360 * Math.PI * 2, rt = ra * tw + ph; rp.push(at(Math.cos(ra) * (rad + Math.cos(rt) * sr), y + Math.sin(rt) * sr, Math.sin(ra) * (rad + Math.cos(rt) * sr))); }
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp, true), 360, sr * 0.95, 5, true), new THREE.Matrix4(), [1, 1, 1]]); }); }   // Twisted silver rope
      rope(0.0342, 0, 0.0011, 70);   // Round the girdle
      for (var mg2 = 0; mg2 < 48; mg2++) { var ma2 = mg2 / 48 * Math.PI * 2; setG.push([bead, new THREE.Matrix4().compose(at(Math.cos(ma2) * 0.0345, -0.0028, Math.sin(ma2) * 0.0345), new THREE.Quaternion(), new THREE.Vector3(0.0011, 0.0011, 0.0011)), [1, 1, 1]]); }   // Milgrain beading
      rope(0.0215, -0.022, 0.0009, 46); rope(0.0105, -0.04, 0.0008, 26);   // Gallery rails under the stone
      for (var pr = 0; pr < 6; pr++) { var pa = pr / 6 * Math.PI * 2, cxp = Math.cos(pa), czp = Math.sin(pa), pa2 = pa + Math.PI / 6;
        var claw = [[0.004, -0.062], [0.011, -0.046], [0.02, -0.03], [0.03, -0.012], [0.0352, 0.0], [0.031, 0.009], [0.026, 0.0135]].map(function (q) { return at(cxp * q[0], q[1], czp * q[0]); });   // Six tapered claws
        var ctg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(claw), 30, 1, 8, false), ctp = ctg.attributes.position, cpts = new THREE.CatmullRomCurve3(claw).getSpacedPoints(30);
        for (var cv3 = 0; cv3 < ctp.count; cv3++) { var sg3 = Math.floor(cv3 / 9), k3 = sg3 / 30, cc = cpts[sg3], rr3 = 0.0027 - k3 * 0.001; var ox = (ctp.getX(cv3) - cc.x) * rr3, oy = (ctp.getY(cv3) - cc.y) * rr3, oz = (ctp.getZ(cv3) - cc.z) * rr3, orad = ox * cxp + oz * czp; ox += cxp * orad * -0.4; oz += czp * orad * -0.4; ox *= 1.15; oy *= 1.15; oz *= 1.15; ctp.setXYZ(cv3, cc.x + ox, cc.y + oy, cc.z + oz); }   // Cast prongs: flattened, wider than deep
        ctg.computeVertexNormals(); setG.push([ctg, new THREE.Matrix4(), [1, 1, 1]]);
        var rad6 = new THREE.Vector3(cxp, 0, czp), side6 = new THREE.Vector3(-czp, 0, cxp), up6 = new THREE.Vector3(0, 1, 0);
        for (var cb = 4; cb <= 26; cb += 2) { var kb = cb / 30, pb = cpts[cb].clone().addScaledVector(rad6, 0.0027 - kb * 0.001); setG.push([bead, new THREE.Matrix4().compose(pb, new THREE.Quaternion(), new THREE.Vector3(0.0007, 0.0007, 0.0007)), [1, 1, 1]]); }   // A beaded ridge down each claw
        var gp6 = cpts[17].clone().addScaledVector(rad6, 0.0021), gq6 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), rad6);
        setG.push([new THREE.TorusGeometry(0.0021, 0.0005, 5, 14), new THREE.Matrix4().compose(gp6, gq6, new THREE.Vector3(1, 1.3, 1)), [1, 1, 1]]);   // A tiny stone set in each claw
        var cg6 = new THREE.Mesh(new THREE.OctahedronGeometry(0.0017, 0), jewelM); cg6.position.copy(gp6).addScaledVector(rad6, 0.0003); cg6.quaternion.copy(gq6); cg6.scale.set(1, 1.3, 0.7); g.add(cg6);
        [-1, 1].forEach(function (sd6) { var sp6 = []; for (var th = 0; th <= 8; th += 0.3) { var r6 = 0.004 * (1 - th / 10); sp6.push(cpts[9].clone().addScaledVector(side6, sd6 * (0.0042 - Math.cos(th) * r6)).addScaledVector(up6, Math.sin(th) * r6 + 0.001)); }   // Curled scrolls either side
          setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp6), 30, 0.0005, 5, false), new THREE.Matrix4(), [1, 1, 1]]); });
        setG.push([bead, new THREE.Matrix4().compose(claw[6], new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -pa, -0.6)), new THREE.Vector3(0.0028, 0.0018, 0.0024)), [1, 1, 1]]);   // Claw tip folded over the crown
        var arch = []; for (var aa = 0; aa <= 10; aa++) { var ang = pa + aa / 10 * Math.PI / 3, rr4 = 0.0215, yy = -0.022 + Math.sin(aa / 10 * Math.PI) * 0.007; arch.push(at(Math.cos(ang) * rr4, yy, Math.sin(ang) * rr4)); } setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 16, 0.0009, 5, false), new THREE.Matrix4(), [1, 1, 1]]);   // Openwork arches
        var fil = []; for (var fa = 0; fa <= 24; fa++) { var fr = 0.0045 * (1 - fa / 30), fang = fa / 24 * Math.PI * 3.2; fil.push(at(Math.cos(pa2) * 0.017 + Math.cos(pa2) * Math.cos(fang) * fr, -0.033 + Math.sin(fang) * fr, Math.sin(pa2) * 0.017 + Math.sin(pa2) * Math.cos(fang) * fr)); }   // Filigree curls
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fil), 30, 0.0007, 5, false), new THREE.Matrix4(), [1, 1, 1]]);
        setG.push([bead, new THREE.Matrix4().compose(at(Math.cos(pa2) * 0.0215, -0.013, Math.sin(pa2) * 0.0215), new THREE.Quaternion(), new THREE.Vector3(0.0016, 0.0016, 0.0016)), [1, 1, 1]]); }
      setG.push([new THREE.LatheGeometry([[0, -0.08], [0.008, -0.078], [0.011, -0.072], [0.0085, -0.066], [0.0055, -0.062], [0, -0.06]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 24), new THREE.Matrix4().makeTranslation(GC.x, GC.y, GC.z), [1, 1, 1]]);   // The base where the claws meet
      for (var lb2 = 0; lb2 < 12; lb2++) { var la2 = lb2 / 12 * Math.PI * 2; setG.push([bead, new THREE.Matrix4().compose(at(Math.cos(la2) * 0.0105, -0.072, Math.sin(la2) * 0.0105), new THREE.Quaternion(), new THREE.Vector3(0.0012, 0.0012, 0.0012)), [1, 1, 1]]); }
      setG.push([bead, new THREE.Matrix4().compose(at(0, -0.084, 0), new THREE.Quaternion(), new THREE.Vector3(0.0045, 0.0055, 0.0045)), [1, 1, 1]]);
      for (var pv2 = 0; pv2 < 18; pv2++) { var pva = pv2 / 18 * Math.PI * 2 + 0.17, pvp = at(Math.cos(pva) * 0.0222, -0.0205, Math.sin(pva) * 0.0222), pvs = new THREE.Mesh(new THREE.OctahedronGeometry(0.0016, 0), jewelM); pvs.position.copy(pvp); g.add(pvs);   // Pavé stones round the gallery
        setG.push([bead, new THREE.Matrix4().compose(pvp.clone().add(new THREE.Vector3(Math.cos(pva + 0.17) * 0.0006, 0.0012, Math.sin(pva + 0.17) * 0.0006)), new THREE.Quaternion(), new THREE.Vector3(0.0006, 0.0006, 0.0006)), [1, 1, 1]]); }
      for (var c6 = 0; c6 < 6; c6++) { var a6 = c6 / 6 * Math.PI * 2, x6 = Math.cos(a6), z6 = Math.sin(a6), s6 = Math.sin(a6 + Math.PI / 2), k6 = Math.cos(a6 + Math.PI / 2);
        var twin = [[0.007, -0.058], [0.014, -0.044], [0.023, -0.028], [0.0325, -0.011], [0.037, 0.0]].map(function (q) { return at(x6 * q[0] + k6 * 0.0021, q[1], z6 * q[0] + s6 * 0.0021); });   // A second wire beside each claw
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(twin), 24, 0.0008, 5, false), new THREE.Matrix4(), [1, 1, 1]]);
        [-0.03, -0.045].forEach(function (yb, nb) { var rb = nb ? 0.0125 : 0.0205; setG.push([bead, new THREE.Matrix4().compose(at(x6 * (rb + 0.0022), yb, z6 * (rb + 0.0022)), new THREE.Quaternion(), new THREE.Vector3(0.0017, 0.0017, 0.0017)), [1, 1, 1]]); });   // Beads on the claws
        var lf = new THREE.SphereGeometry(1, 10, 6); lf.scale(0.0032, 0.0052, 0.0009); setG.push([lf, new THREE.Matrix4().compose(at(x6 * 0.0255, 0.0158, z6 * 0.0255), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a6 + Math.PI / 2, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.0)), new THREE.Vector3(1, 1, 1)), [1, 1, 1]]);   // Leaf-shaped claw tips
        var sc6 = []; for (var q6 = 0; q6 <= 12; q6++) { var aa6 = a6 + 0.12 + q6 / 12 * (Math.PI / 3 - 0.24); sc6.push(at(Math.cos(aa6) * 0.0336, 0.0042 + Math.sin(q6 / 12 * Math.PI) * 0.0028, Math.sin(aa6) * 0.0336)); }   // Scallops above the beading
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sc6), 16, 0.0007, 5, false), new THREE.Matrix4(), [1, 1, 1]]);
        var mid6 = a6 + Math.PI / 6, sS6 = [];   // S-curls in the gallery
        for (var q7 = 0; q7 <= 20; q7++) { var tq = q7 / 20, ang7 = mid6 + (tq - 0.5) * 0.5, yy7 = -0.026 + Math.sin(tq * Math.PI * 2) * 0.0035; sS6.push(at(Math.cos(ang7) * (0.0175 - Math.abs(tq - 0.5) * 0.003), yy7 - (tq - 0.5) * 0.008, Math.sin(ang7) * (0.0175 - Math.abs(tq - 0.5) * 0.003))); }
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sS6), 24, 0.0006, 5, false), new THREE.Matrix4(), [1, 1, 1]]);
        setG.push([bead, new THREE.Matrix4().compose(at(Math.cos(mid6) * 0.0215, -0.0148, Math.sin(mid6) * 0.0215), new THREE.Quaternion(), new THREE.Vector3(0.0013, 0.0013, 0.0013)), [1, 1, 1]]);
        var pet = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); pet.scale(0.0042, 0.011, 0.0022); pet.rotateX(Math.PI);   // A cup of silver petals at the base
        setG.push([pet, new THREE.Matrix4().compose(at(x6 * 0.0075, -0.062, z6 * 0.0075), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a6 + Math.PI / 2, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI + 0.5)), new THREE.Vector3(1, 1, 1)), [1, 1, 1]]); }
      [[-0.0035, 0.0348], [0.0035, 0.0335]].forEach(function (rl) { var tr2 = new THREE.TorusGeometry(rl[1], 0.0006, 5, 72); tr2.rotateX(Math.PI / 2); setG.push([tr2, new THREE.Matrix4().makeTranslation(GC.x, GC.y + rl[0], GC.z), [1, 1, 1]]); });   // Fine rails edging the beading
      [-0.0655, -0.077].forEach(function (yc) { var cl2 = new THREE.TorusGeometry(yc < -0.07 ? 0.0105 : 0.0085, 0.0011, 6, 32); cl2.rotateX(Math.PI / 2); setG.push([cl2, new THREE.Matrix4().makeTranslation(GC.x, GC.y + yc, GC.z), [1, 1, 1]]); });   // Collars on the base
      var loopG = new THREE.TorusGeometry(0.0032, 0.0008, 6, 16); setG.push([loopG, new THREE.Matrix4().makeTranslation(GC.x, GC.y - 0.0915, GC.z), [1, 1, 1]]);   // A loop for the drop
      for (var bw = 0; bw < 6; bw++) { var ba = bw / 6 * Math.PI * 2, bcx = Math.cos(ba), bcz = Math.sin(ba);   // Fine wires from the claw tips up to the bail
        setG.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.026, 0.0135], [0.022, 0.022], [0.012, 0.029], [0.0055, 0.0315]].map(function (q) { return at(bcx * q[0], q[1], bcz * q[0]); })), 16, 0.001, 5, false), new THREE.Matrix4(), [1, 1, 1]]); }
      var bc = new THREE.TorusGeometry(0.0055, 0.0013, 6, 20); bc.rotateX(Math.PI / 2); setG.push([bc, new THREE.Matrix4().makeTranslation(GC.x, GC.y + 0.032, GC.z), [1, 1, 1]]);   // Collar
      setG.push([new THREE.TorusGeometry(0.0045, 0.0013, 8, 20), new THREE.Matrix4().makeTranslation(GC.x, GC.y + 0.0395, GC.z), [1, 1, 1]]);   // The bail the chain hangs from
      function tarnish(x, y, z) { var dy = y - GC.y, rr = Math.hypot(x - GC.x, z - GC.z), k = dy < -0.006 ? Math.max(0, 1 - rr / 0.026) * Math.min(1, -dy / 0.02) : 0; k = Math.max(k, dy < -0.058 && rr < 0.007 ? 0.6 : 0); var c = 1 - 0.5 * k; return [c * 0.98, c * 0.95, c * 0.93]; }   // Darker in the crevices where polish can't reach
      setG.forEach(function (pt) { pt[2] = tarnish; });
      var setMesh = new THREE.Mesh(merge(setG, true), silverM); setMesh.castShadow = setMesh.receiveShadow = true; g.add(setMesh);
      var silverM2 = silverM.clone(); silverM2.vertexColors = false;
      var halo = new THREE.Group(); halo.position.copy(GC); g.add(halo);   // A slowly turning silver halo set with tiny stones
      [0, Math.PI].forEach(function (ph) { var hw = []; for (var hi = 0; hi <= 480; hi++) { var a5 = hi / 480 * Math.PI * 2, tw5 = a5 * 60 + ph, rad = new THREE.Vector3(Math.cos(a5), Math.sin(a5), 0); hw.push(rad.clone().multiplyScalar(0.052 + Math.cos(tw5) * 0.0011).add(new THREE.Vector3(0, 0, Math.sin(tw5) * 0.0011))); }   // Twisted silver wire
        halo.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hw, true), 480, 0.0009, 5, true), silverM2)); });
      [-0.0026, 0.0026].forEach(function (oz) { var hr2 = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0005, 5, 96), silverM2); hr2.position.z = oz; halo.add(hr2); });   // Fine rails either side of the twist
      var starG = new THREE.OctahedronGeometry(1, 0); starG.scale(0.0011, 0.0042, 0.0011);
      for (var hs3 = 0; hs3 < 12; hs3++) { var ha3 = (hs3 + 0.5) / 12 * Math.PI * 2, sp3 = new THREE.Vector3(Math.cos(ha3) * 0.052, Math.sin(ha3) * 0.052, 0);   // Little silver stars between the stones
        [0, Math.PI / 2].forEach(function (rz) { var st3 = new THREE.Mesh(starG, silverM2); st3.position.copy(sp3); st3.rotation.set(0, 0, ha3 + rz + Math.PI / 4); halo.add(st3); }); }
      var hStoneG = new THREE.LatheGeometry([[0, -0.004], [0.0035, 0], [0.0025, 0.0018], [0, 0.002]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 8);
      for (var hc2 = 0; hc2 < 12; hc2++) { var ha2 = hc2 / 12 * Math.PI * 2, hp2 = new THREE.Vector3(Math.cos(ha2) * 0.052, Math.sin(ha2) * 0.052, 0);
        var hs2 = new THREE.Mesh(hStoneG, jewelM); hs2.position.copy(hp2); hs2.lookAt(hp2.clone().multiplyScalar(2)); hs2.rotateX(Math.PI / 2); halo.add(hs2);
        var hb2 = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0008, 5, 16), silverM2); hb2.position.copy(hp2); hb2.lookAt(hp2.clone().multiplyScalar(2)); halo.add(hb2); }   // Each in its own little bezel
      var dropP = [[0, -0.022], [0.003, -0.019], [0.0065, -0.012], [0.007, -0.006], [0.0055, -0.0015], [0.0025, 0.0008], [0, 0.0012]], dropG = new THREE.LatheGeometry(dropP.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 12), dp2 = dropG.attributes.position;
      for (var dv = 0; dv < dp2.count; dv++) { var dr = dv % dropP.length, dtw = (dr % 2) * Math.PI / 12, dx = dp2.getX(dv), dz = dp2.getZ(dv); dp2.setX(dv, dx * Math.cos(dtw) - dz * Math.sin(dtw)); dp2.setZ(dv, dx * Math.sin(dtw) + dz * Math.cos(dtw)); }
      dropG = dropG.toNonIndexed(); dropG.computeVertexNormals(); var drop = new THREE.Group(); drop.position.copy(at(0, -0.0945, 0)); g.add(drop);   // A teardrop hanging beneath
      var dropGem = new THREE.Mesh(dropG, jewelM); dropGem.renderOrder = 8; drop.add(dropGem); var dropCore = new THREE.Mesh(dropG, coreM); dropCore.scale.setScalar(0.998); drop.add(dropCore);
      var dcap = new THREE.Mesh(new THREE.ConeGeometry(0.0035, 0.004, 12, 1, true), silverM2); dcap.position.y = -0.0008; dcap.rotation.x = Math.PI; drop.add(dcap);
      var FIRE = ['#ffffff', '#ff9fe0', '#9fd8ff', '#fff0a8', '#c8a8ff', '#ffffff'], stars = [];
      FIRE.forEach(function (col, n2) { var ss = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); var fa3 = n2 / FIRE.length * Math.PI * 2; ss.position.copy(at(Math.cos(fa3) * 0.02, -0.012 + (n2 % 3) * 0.012, Math.sin(fa3) * 0.02 - 0.012)); g.add(ss); stars.push(ss); });   // Fire flashing in the stone
      var woodMesh = new THREE.Mesh(merge(wood, true), paleM), pearlMesh = new THREE.Mesh(merge(pearl, true), pearlM);
      var jewel = new THREE.Group(), JS = 0.8; g.children.slice(j0).forEach(function (o) { jewel.add(o); }); jewel.scale.setScalar(JS); jewel.position.copy(GC).multiplyScalar(1 - JS); g.add(jewel);   // Sized to sit clear of the swirl
      // Side jewels: oval brilliant-cut stones in ornate silver settings
      var sideP = [[0, -0.009], [0.009, -0.0078], [0.019, -0.0055], [0.0275, -0.0028], [0.033, -0.0008], [0.033, 0.0012], [0.0315, 0.0045], [0.028, 0.0095], [0.023, 0.0145], [0.018, 0.0185], [0, 0.019]];   // A shallow oval cut that sits on the plank
      var sideG = new THREE.LatheGeometry(sideP.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 24), spp = sideG.attributes.position;
      for (var sv = 0; sv < spp.count; sv++) { var sr2 = sv % sideP.length, stw = (sr2 % 2) * Math.PI / 24, sx2 = spp.getX(sv), sz2 = spp.getZ(sv); spp.setX(sv, sx2 * Math.cos(stw) - sz2 * Math.sin(stw)); spp.setZ(sv, sx2 * Math.sin(stw) + sz2 * Math.cos(stw)); }
      sideG = sideG.toNonIndexed(); sideG.rotateX(Math.PI / 2); sideG.scale(0.62, 0.85, 0.55); sideG.translate(0, 0, 0.005); sideG.computeVertexNormals();
      var sideFront = new THREE.MeshPhysicalMaterial({ color: '#ffe0f1', roughness: 0, metalness: 0.7, clearcoat: 1, clearcoatRoughness: 0, flatShading: true, envMap: envC, envMapIntensity: 1.7, transparent: true, opacity: 0.45, depthWrite: false });   // Front facets: reflections
      var sideBack = new THREE.MeshStandardMaterial({ color: '#ff86c6', emissive: new THREE.Color('#ff3fa6'), emissiveIntensity: 0.22, roughness: 0, metalness: 1, flatShading: true, envMap: envR, envMapIntensity: 2.4, side: THREE.BackSide });   // Back facets: rich pink light and fire
      var sideSet = [], sbead = new THREE.SphereGeometry(1, 8, 6), RX = 0.0205, RY = 0.0281;
      SIDE.forEach(function (S2) {
        var zA = S2.n.clone(), yA = new THREE.Vector3(0, 1, 0).addScaledVector(zA, -zA.y).normalize(), xA = new THREE.Vector3().crossVectors(yA, zA), M6 = new THREE.Matrix4().makeBasis(xA, yA, zA).setPosition(S2.p.clone().addScaledVector(zA, 0.003));
        function L(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(M6); }
        function put(geo, x, y, z, sc, rz) { sideSet.push([geo, M6.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz || 0), new THREE.Vector3(sc[0], sc[1], sc[2]))), [1, 1, 1]]); }
        var st = new THREE.Mesh(sideG, sideFront), stc = new THREE.Mesh(sideG, sideBack); st.applyMatrix4(M6); stc.applyMatrix4(M6); stc.scale.multiplyScalar(0.998); st.renderOrder = 8; g.add(stc, st);   // The stone
        var col = new THREE.TorusGeometry(1, 0.075, 6, 48); put(col, 0, 0, 0.0045, [RX + 0.001, RY + 0.001, 0.022]);   // Smooth bezel
        [0, Math.PI].forEach(function (ph) { var rp = []; for (var ri = 0; ri <= 160; ri++) { var ra = ri / 160 * Math.PI * 2, rt = ra * 34 + ph; rp.push(L(Math.cos(ra) * (RX + 0.0042 + Math.cos(rt) * 0.0009), Math.sin(ra) * (RY + 0.0042 + Math.cos(rt) * 0.0009), 0.0035 + Math.sin(rt) * 0.0009)); }   // Twisted rope round it
          sideSet.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp, true), 160, 0.00085, 5, true), new THREE.Matrix4(), [1, 1, 1]]); });
        for (var mb = 0; mb < 30; mb++) { var ma = mb / 30 * Math.PI * 2; put(sbead, Math.cos(ma) * (RX + 0.0075), Math.sin(ma) * (RY + 0.0075), 0, [0.001, 0.001, 0.001]); }   // Milgrain
        [0.785, 2.356, 3.927, 5.498].forEach(function (ca) { var cx = Math.cos(ca), cy = Math.sin(ca);   // Four beaded claws
          sideSet.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([L(cx * (RX + 0.003), cy * (RY + 0.003), 0), L(cx * (RX + 0.0016), cy * (RY + 0.0016), 0.009), L(cx * RX * 0.82, cy * RY * 0.82, 0.0148)]), 10, 0.0013, 6, false), new THREE.Matrix4(), [1, 1, 1]]);
          put(sbead, cx * RX * 0.8, cy * RY * 0.8, 0.015, [0.0019, 0.0019, 0.0014]); });
        [-1, 1].forEach(function (sx) { var sp = []; for (var th = 0; th <= 9; th += 0.25) { var rr2 = 0.0085 * (1 - th / 11); sp.push(L(sx * (RX + 0.0115 + 0.0085 - Math.cos(th) * rr2), -Math.sin(th) * rr2 * sx * -1, 0.0005)); }   // Filigree scrolls either side
          sideSet.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 40, 0.0008, 5, false), new THREE.Matrix4(), [1, 1, 1]]); put(sbead, sx * (RX + 0.0095), 0, 0.0004, [0.0014, 0.0014, 0.0014]); });
        [-1, 1].forEach(function (sy) { var ay = sy * (RY + 0.0145);   // A tiny accent stone above and below
          put(new THREE.TorusGeometry(1, 0.22, 5, 16), 0, ay, 0.0005, [0.0042, 0.0042, 0.0042]); for (var ab = 0; ab < 10; ab++) { var aa = ab / 10 * Math.PI * 2; put(sbead, Math.cos(aa) * 0.0056, ay + Math.sin(aa) * 0.0056, 0, [0.0006, 0.0006, 0.0006]); }
          var acc = new THREE.Mesh(new THREE.OctahedronGeometry(0.0032, 0), jewelM); acc.position.copy(L(0, ay, 0.0016)); acc.quaternion.setFromRotationMatrix(M6); acc.scale.set(1, 1, 0.6); g.add(acc);
          var lf2 = new THREE.SphereGeometry(1, 10, 6); put(lf2, 0, sy * (RY + 0.0055), 0.0004, [0.0022, 0.0045, 0.0009]); });   // A little silver leaf joining it
        var hs = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#ff9fe2', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); hs.scale.set(0.09, 0.09, 1); hs.position.copy(L(0, 0, 0.02)); g.add(hs); gems.push({ m: new THREE.Object3D(), u: S2.u, h: hs });
        var tw6 = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: ['#ffffff', '#9fd8ff', '#fff0a8', '#ff9fe0'][stars.length % 4], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); tw6.position.copy(L((stars.length % 3 - 1) * 0.008, ((stars.length * 7) % 5 - 2) * 0.005, 0.016)); g.add(tw6); stars.push(tw6);   // Fire flashing in it
      });
      var sideMesh = new THREE.Mesh(merge(sideSet, true), silverM); sideMesh.castShadow = true; g.add(sideMesh);
      woodMesh.castShadow = woodMesh.receiveShadow = pearlMesh.castShadow = true; g.add(woodMesh, pearlMesh);
      // A chain from the underside of the swirl down to the jewel
      var npath = new THREE.CatmullRomCurve3(neck), underY = 9;
      for (var ui = 0; ui <= 600; ui++) { var uk = ui / 600, up = npath.getPointAt(uk), urr = 0.05 * (1 - uk * 0.72) * (1 + 0.25 * Math.exp(-uk * 14)) * Math.max(0.03, Math.pow(Math.min(1, (1 - uk) / 0.14), 0.75)); if (up.y > GC.y && Math.abs(up.x - GC.x) < 0.006) underY = Math.min(underY, up.y - urr); }
      var chainP = [], eyeY = underY - 0.0045, bailY = GC.y + (0.0395 + 0.0045) * JS;
      chainP.push([new THREE.CylinderGeometry(0.0075, 0.009, 0.004, 16), new THREE.Matrix4().makeTranslation(GC.x, underY + 0.0005, 0), [1, 1, 1]]);   // A silver plate set into the wood
      chainP.push([new THREE.TorusGeometry(0.004, 0.0012, 8, 18), new THREE.Matrix4().makeTranslation(GC.x, eyeY, 0), [1, 1, 1]]);   // Eyelet
      var LS = 0.0072, nL = Math.max(1, Math.round((eyeY - 0.004 - bailY) / LS)), lsp = (eyeY - 0.004 - bailY) / nL;
      for (var li = 0; li < nL; li++) { var lk = new THREE.TorusGeometry(0.0032, 0.0009, 6, 16); lk.scale(1, 1.5, 1); var ly = eyeY - 0.004 - lsp * (li + 0.5);   // Oval links, each turned a quarter to the last
        chainP.push([lk, new THREE.Matrix4().compose(new THREE.Vector3(GC.x, ly, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), li % 2 ? Math.PI / 2 : 0.15), new THREE.Vector3(1, 1, 1)), [0.97, 0.96, 0.95]]); }
      var chainMesh = new THREE.Mesh(merge(chainP, true), silverM); chainMesh.castShadow = true; g.add(chainMesh);
      var gGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#d9c8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gGlow.scale.set(0.085, 0.085, 1); gGlow.position.copy(bigGem.position); jewel.add(gGlow);
      var GL = 24, gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GL * 3), 3));   // Glints
      var glints = new THREE.Points(gg, new THREE.PointsMaterial({ map: lampGlowTex, color: '#f3ecff', size: 0.035, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glints.frustumCulled = false; g.add(glints);
      var gS = Array.from({ length: GL }, function () { return [br() * 2 - 1, br() < 0.5 ? -1 : 1, br() * 6.28, 0.6 + br()]; });
      var SP = 40, sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SP * 3), 3));   // Sparkles drifting up
      var sparks = new THREE.Points(sg, new THREE.PointsMaterial({ map: lampGlowTex, color: '#ffc8ee', size: 0.05, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; sparks.renderOrder = 7; scene.add(sparks);
      var sS = Array.from({ length: SP }, function () { return [br() * 6.28, br(), 0.5 + br() * 0.8, br() * 6.28, 0.5 + br() * 0.9]; });
      // Lying across the end of the dock, its bow tied to the end post
      var home = dAt(DL + 1.05, 0.1, WY), yaw = yawD - Math.PI / 2 + 0.22; g.position.copy(home); g.rotation.y = yaw; scene.add(g); g.updateMatrixWorld(true);
      var wlL = 0, wlW = 0; for (var wu = 0; wu <= 1; wu += 0.01) { if (bKeel(wu) < 0) wlL = hullPt(wu, 0.3, 0).x; wlW = Math.max(wlW, halfAt(wu, 0, 0)); }
      waterMat.uniforms.uBoatS.value.set(wlL * 0.97, wlW * 0.96);        // No water inside the hull
      var ringP = neck[2].clone().add(new THREE.Vector3(0.02, -0.06, 0)), ringW = g.localToWorld(ringP.clone()), post = pileTops[3].clone().setY(pileTops[3].y + 0.05), rpts = [];
      for (var pk = 0; pk <= 20; pk++) { var f = pk / 20; rpts.push(ringW.clone().lerp(post, f).add(new THREE.Vector3(0, -0.2 * 4 * f * (1 - f), 0))); }
      var pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ map: lampGlowTex, color: '#ff8fd6', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));   // A pool of pink light on the water
      pool.rotation.x = -Math.PI / 2; pool.rotation.z = yaw; pool.scale.set(2.6, 1.3, 1); pool.position.set(home.x, WY + 0.004, home.z); pool.renderOrder = 6; scene.add(pool);
      var bLight = new THREE.PointLight('#ff9fd8', 0, 4, 2); bLight.position.set(home.x, WY + 0.4, home.z); scene.add(bLight);
      var cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rpts), 30, 0.01, 7, false), new THREE.MeshStandardMaterial({ color: '#efe6d8', roughness: 0.7 })); cord.castShadow = true; scene.add(cord);   // A silk cord to the end post
      return {
        update: function (t, night) {
          var roll = Math.sin(t * 0.7) * 0.02, ry = yaw + Math.sin(t * 0.21) * 0.025;
          g.position.set(home.x, WY + Math.sin(t * 0.9) * 0.008, home.z); g.rotation.set(roll, ry, Math.sin(t * 0.5 + 2) * 0.01, 'YXZ');   // Rocking gently
          waterMat.uniforms.uBoat.value.set(home.x, home.z, Math.cos(ry), Math.sin(ry));
          shim.value = t * 0.08; outM.emissiveIntensity = 1 + night * 0.8;
          gemM.emissiveIntensity = 0.8 + night * 1.1 + 0.2 * Math.sin(t * 1.3);
          var wave = (t * 0.08 % 1) * 2 - 1;
          gems.forEach(function (G) { var k = Math.exp(-Math.pow((G.u - wave) * 3, 2)); G.m.scale.setScalar(1 + k * 0.2); if (G.h) G.h.material.opacity = (0.45 + night * 0.4) * (0.6 + k * 0.8); });   // Each crystal brightening as the shimmer passes
          gGlow.material.opacity = 0.2 + night * 0.5 + 0.05 * Math.sin(t * 1.3);
          drop.rotation.z = Math.sin(t * 1.1) * 0.12; drop.rotation.x = Math.sin(t * 0.8 + 1) * 0.08; halo.rotation.set(Math.PI / 2 + Math.sin(t * 0.3) * 0.05, 0, t * 0.5);   // Lying flat round the jewel
           jewelM.emissiveIntensity = 0.05 + night * 0.5; sideBack.emissiveIntensity = 0.22 + night * 0.7; coreM.emissiveIntensity = 0.08 + night * 0.6 + 0.05 * Math.sin(t * 1.3);
          stars.forEach(function (ss, i) { var tw = Math.pow(Math.max(0, Math.sin(t * 1.7 + i * 2.3)), 6); ss.scale.setScalar(0.008 + tw * 0.03); ss.material.opacity = tw; });
          var gp = glints.geometry.attributes.position;
          gS.forEach(function (s, i) { var p = hullPt(s[0], 1, 0); gp.setXYZ(i, p.x, p.y + 0.03 + 0.04 * Math.sin(t * s[3] + s[2]), s[1] * (p.z + 0.03)); });
          gp.needsUpdate = true; glints.material.opacity = (0.5 + night * 0.5) * (0.6 + 0.4 * Math.sin(t * 2.1));
          var ca = Math.cos(ry), sa = Math.sin(ry), spp = sparks.geometry.attributes.position;
          sS.forEach(function (m, i) { var k = (t * 0.1 * m[2] + m[1]) % 1, a = m[0] + Math.sin(t * 0.3 + m[3]) * 0.4, rx = Math.cos(a) * m[4] * 1.4, rz = Math.sin(a) * m[4] * 0.55;
            spp.setXYZ(i, home.x + rx * ca + rz * sa, WY + 0.05 + k * 1.2, home.z - rx * sa + rz * ca); });
          spp.needsUpdate = true; sparks.material.opacity = 0.55 + night * 0.45;
          var pulse = 0.5 + 0.5 * Math.sin(t * 1.1); pool.material.opacity = (0.18 + night * 0.3) * (0.8 + pulse * 0.4); bLight.intensity = night * 1.4 * (0.85 + pulse * 0.3);
        }
      };
    })();
    var onDock = function (x, z) { var v = new THREE.Vector3(x - S0.x, 0, z - S0.z), al3 = v.dot(dU), ac3 = v.dot(Sd); return al3 > -0.4 && al3 < DL && Math.abs(ac3) < DW / 2 - 0.12; };


    // Rocks
    var rockTex = rockTexture(false), rockBump = (function () { var c = document.createElement('canvas'); c.width = c.height = 512; var x = c.getContext('2d'); x.filter = 'blur(2px)'; x.drawImage(rockTex.image, 0, 0); return canvasTex(c, false); })(), rockMat = new THREE.MeshStandardMaterial({ map: rockTex, bumpMap: rockBump, bumpScale: 0.012, vertexColors: true, roughness: 0.88 });   // A softened bump, so the grain reads as stone not pixels
    rockTex.repeat.set(2.5, 2.5); rockBump.repeat.set(2.5, 2.5); var rockGlow = { value: 1 };
    rockMat.onBeforeCompile = function (sh) {   // Crystal veins
      sh.uniforms.uTime = grassTime; sh.uniforms.uGlow = rockGlow;
      sh.vertexShader = 'varying vec3 vOP; varying float vSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vSeed = modelMatrix[3].x * 0.37 + modelMatrix[3].z * 0.71;');
      sh.fragmentShader = 'uniform float uTime; uniform float uGlow; varying vec3 vOP; varying float vSeed;\n' +
        'float h3(vec3 p) { vec3 q = fract(p * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n' +
        'float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
        'float fb(vec3 p) { return n3(p) * 0.55 + n3(p * 2.1) * 0.3 + n3(p * 4.3) * 0.15; }\n' +
        sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' +
          'vec3 vp = vOP + vec3(vSeed, vSeed * 0.5, -vSeed);\n' +
          'diffuseColor.rgb *= 0.82 + 0.3 * fb(vp * 9.0) + 0.12 * (n3(vp * 40.0) - 0.5);\n' +   // Fine grain and weathering
          'float vn = abs(fb(vp * 1.5) - 0.5 + (n3(vp * 55.0) - 0.5) * 0.012 + (n3(vp * 140.0) - 0.5) * 0.005), wid = 0.004 + 0.007 * n3(vp * 3.0 + 4.0), seg = smoothstep(0.35, 0.6, n3(vp * 1.2 + 9.0));\n' +   // Thin, uneven, broken seams
          'float vn2 = abs(fb(vp * 3.6 + 7.0) - 0.5 + (n3(vp * 90.0) - 0.5) * 0.006), seg2 = smoothstep(0.5, 0.7, n3(vp * 2.0 + 3.0));\n' +
          'float vein = max((1.0 - smoothstep(wid * 0.5, wid, vn)) * seg, (1.0 - smoothstep(0.002, 0.005, vn2)) * seg2 * 0.8);\n' +
          'float lip = max((1.0 - smoothstep(wid, wid * 2.6, vn)) * seg, (1.0 - smoothstep(0.005, 0.011, vn2)) * seg2 * 0.8) - vein;\n' +
          'float spark = step(0.86, h3(floor(vp * 140.0))) * vein;\n' +   // Tiny crystal facets
          'diffuseColor.rgb *= 1.0 - lip * 0.75;\n' +   // Shadowed edges of the crack
          'float core = 1.0 - smoothstep(0.0, wid * 0.35, vn);\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.07, 0.05, 0.1), vec3(0.22, 0.1, 0.36), core) + spark * 0.3, vein);\n' +   // Dark in the depths of the crack, crystal glinting at the bottom
          'float vh = -vein * 0.9 - lip * 0.6;')   // Crystal standing proud of a sunken crack
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.1, vein);')   // Glassy where the crystal is
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(vh), dFdy(vh)) * 0.012, faceDirection);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'vec3 rn = normalize(vNormal); float rfr = 1.0 - abs(dot(rn, normalize(vViewPosition)));\n' +
          'vec3 rh = normalize(directionalLights[0].direction - normalize(vViewPosition)); float rsh = pow(max(dot(rn, rh), 0.0), 4.0);\n' +
          'float rit = fract(rfr * 0.9 + (vViewPosition.x + vViewPosition.y) * 0.5 + uTime * 0.05 + vSeed);\n' +
          'vec3 ric = mix(vec3(0.55, 0.12, 1.0), vec3(0.1, 0.42, 1.0), 0.5 - 0.5 * cos(rit * 6.2832));\n' +
          'float pulse = 0.65 + 0.25 * sin(uTime * 0.9 + vSeed * 3.0 + vOP.y * 4.0) + 0.9 * pow(max(0.0, sin(fb(vp * 0.8 + 2.0) * 40.0 - uTime * 1.6)), 8.0);\n' +   // Light flowing along the seams
          'float glow = pow(1.0 - smoothstep(0.0, wid * 6.0, vn), 2.0) * seg * 0.16 + pow(1.0 - smoothstep(0.0, 0.016, vn2), 2.0) * seg2 * 0.08;\n' +   // Light spilling into the rock round each seam
          'totalEmissiveRadiance += ric * (core * (1.6 + spark * 1.5) + vein * 0.12 + glow * 1.6) * pulse * uGlow;');   // Light from deep in the crack, not its rim
    };
    function rh3(x, y, z) { var qx = (x * 0.1031) % 1, qy = (y * 0.1031) % 1, qz = (z * 0.1031) % 1; qx = qx < 0 ? qx + 1 : qx; qy = qy < 0 ? qy + 1 : qy; qz = qz < 0 ? qz + 1 : qz; var d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33); qx += d; qy += d; qz += d; var o = ((qx + qy) * qz) % 1; return o < 0 ? o + 1 : o; }
    function rn3(x, y, z) { var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
      function L(a, b, t) { return a + (b - a) * t; } function H(a, b, c) { return rh3(ix + a, iy + b, iz + c); }
      return L(L(L(H(0, 0, 0), H(1, 0, 0), fx), L(H(0, 1, 0), H(1, 1, 0), fx), fy), L(L(H(0, 0, 1), H(1, 0, 1), fx), L(H(0, 1, 1), H(1, 1, 1), fx), fy), fz); }
    function rfb(x, y, z) { return rn3(x, y, z) * 0.55 + rn3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + rn3(x * 4.3, y * 4.3, z * 4.3) * 0.15; }
    var rockCrystals = [], rockSpots = [];
    for (var rk = 0; rk < 26; rk++) {
      var ra = r() * 6.28; if (Math.abs(Math.atan2(Math.sin(ra - da), Math.cos(ra - da))) < 0.45) continue;
      var rp = polar(1.0 + r() * 0.16, ra), size = 0.25 + r() * r() * 0.55, rg = new THREE.IcosahedronGeometry(1, 5), rpp = rg.attributes.position, rc = [], ph = r() * 9;
      for (var v = 0; v < rpp.count; v++) {
        var X = rpp.getX(v), Y = rpp.getY(v), Z = rpp.getZ(v), k = 1 + 0.22 * (vnoise(X * 1.8 + ph, Z * 1.8 + Y) - 0.5) + 0.08 * (vnoise(X * 5 + ph, Y * 5) - 0.5) + 0.03 * (vnoise(X * 13 + Z * 4 + ph, Y * 13 - Z * 3) - 0.5); k -= Math.max(0, 0.05 - Math.abs(vnoise(X * 2.6 + Z * 1.3 + ph * 2, Y * 2.6 - Z) - 0.5)) * 0.9;   // Finer knobs and a few weathered cracks
        var PX2 = X * k, PY2 = Y * k * 0.62, PZ2 = Z * k * (0.8 + 0.2 * Math.cos(ph)), sd3 = rp[0] * 0.37 + rp[1] * 0.71, qx = PX2 + sd3, qy = PY2 + sd3 * 0.5, qz = PZ2 - sd3;
        var cvn = Math.abs(rfb(qx * 1.5, qy * 1.5, qz * 1.5) - 0.5), cseg = Math.min(1, Math.max(0, (rn3(qx * 1.2 + 9, qy * 1.2 + 9, qz * 1.2 + 9) - 0.35) / 0.25)), cut = Math.max(0, 1 - cvn / 0.028) * cseg;
        var sink = 1 - 0.07 * cut * cut;   // The crack cut down into the stone
        rpp.setXYZ(v, PX2 * sink, PY2 * sink, PZ2 * sink);
      }
      rg.computeVertexNormals();
      var rm = new THREE.Mesh(rg, rockMat); rm.scale.setScalar(size); rm.rotation.y = r() * 6.28; rm.position.set(rp[0], g0(rp[0], rp[1]) + size * 0.12, rp[1]); rm.updateMatrixWorld();
      var nrm = rg.attributes.normal, wv2 = new THREE.Vector3();
      for (var v2 = 0; v2 < rpp.count; v2++) {
        wv2.set(rpp.getX(v2), rpp.getY(v2), rpp.getZ(v2)).applyMatrix4(rm.matrixWorld);
        var wetK = Math.max(0, Math.min(1, (WY + 0.08 - wv2.y) / 0.1)), moss = Math.max(0, nrm.getY(v2) - 0.5) * Math.max(0, vnoise(wv2.x * 4, wv2.z * 4) - 0.35) * 3;
        var base2 = 0.42 + 0.22 * vnoise(wv2.x * 6, wv2.y * 6) + 0.1 * vnoise(wv2.x * 1.3 + 4, wv2.z * 1.3);
        rc.push(base2 * (1 - wetK * 0.45) * (1 - moss * 0.45), base2 * (1 - wetK * 0.4) * (1 + moss * 0.1), base2 * (1 - wetK * 0.35) * (1 - moss * 0.6));
      }
      rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); rm.castShadow = rm.receiveShadow = true; scene.add(rm);
      var rseed = rm.position.x * 0.37 + rm.position.z * 0.71, spots = [];   // Crystals growing out of the seams
      for (var v3 = 0; v3 < rpp.count && spots.length < 5; v3 += 1) { var vx = rpp.getX(v3) + rseed, vy = rpp.getY(v3) + rseed * 0.5, vz = rpp.getZ(v3) - rseed;
        if (Math.abs(rfb(vx * 1.5, vy * 1.5, vz * 1.5) - 0.5) < 0.014 && rn3(vx * 1.2 + 9, vy * 1.2 + 9, vz * 1.2 + 9) > 0.45 && nrm.getY(v3) > -0.2 && spots.every(function (q) { return q.distanceTo(new THREE.Vector3(rpp.getX(v3), rpp.getY(v3), rpp.getZ(v3))) > 0.45; })) spots.push(new THREE.Vector3(rpp.getX(v3), rpp.getY(v3), rpp.getZ(v3)));
        if (spots.length && spots[spots.length - 1].v === undefined) spots[spots.length - 1].v = v3; }
      spots.forEach(function (sp) { var wn = new THREE.Vector3(nrm.getX(sp.v), nrm.getY(sp.v), nrm.getZ(sp.v)).transformDirection(rm.matrixWorld), wp = sp.clone().applyMatrix4(rm.matrixWorld), n4 = 14 + Math.floor(r() * 9);
        for (var k = 0; k < n4; k++) { var dir = wn.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(k ? 0.9 : 0.2)).normalize(), len = size * (0.09 + r() * r() * 0.22) * (k ? 1 : 1.7);   // Tightly packed, mostly short, a few tall
          rockCrystals.push({ p: wp.clone().addScaledVector(dir, -len * 0.4).add(new THREE.Vector3(r() - 0.5, 0, r() - 0.5).multiplyScalar(size * 0.13)), d: dir, l: len, w: len * (0.22 + r() * 0.1), c: 1 }); }
        for (var dz = 0; dz < 14; dz++) { var ddir = wn.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.4)).normalize(), dl = size * (0.03 + r() * 0.05), off = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.5, r() - 0.5).multiplyScalar(size * 0.3);   // Tiny druzy points round the base
          rockCrystals.push({ p: wp.clone().add(off).addScaledVector(ddir, -dl * 0.3), d: ddir, l: dl, w: dl * 0.4, c: 2 }); }
        rockSpots.push(wp.clone().addScaledVector(wn, size * 0.08)); });
    }

    function mkXtal(seed, broken) { var pos = [], col = [], top = 1, pyr = 0.6, xr = rand(seed), rad6 = [0, 1, 2, 3, 4, 5].map(function () { return 0.82 + xr() * 0.3; }), tipO = [(xr() - 0.5) * 0.18, (xr() - 0.5) * 0.18];   // A six-sided amethyst point: striated prism, three-sided termination, colour deepest at the tip
      function P(a, y, r2, f) { var k = f === undefined ? 1 : rad6[f % 6]; return [Math.cos(a) * r2 * k, y, Math.sin(a) * r2 * k]; }   // Uneven faces, like a real crystal
      function tri(a, b, c, ca, cb, cc) { pos.push.apply(pos, a.concat(b, c)); col.push.apply(col, ca.concat(cb, cc)); }
      function cAt(y, k) { var d = Math.pow(y, 1.4), band = 0.9 + 0.1 * Math.sin(y * 70 + k * 1.7); return [(0.8 - d * 0.4) * band, (0.68 - d * 0.56) * band, (0.88 - d * 0.24) * band]; }   // Pale, almost clear at the root, deep violet at the tip
      function hT(f) { return pyr + (f % 2 ? 0.09 : -0.03) * (0.7 + 0.6 * rad6[f % 6]); }   // The prism's top edge zig-zags, giving three big and three small faces at the tip, like real quartz
      var rows = 12; for (var f = 0; f < 6; f++) { var a0 = f / 6 * Math.PI * 2, a1 = (f + 1) / 6 * Math.PI * 2;
        for (var rI = 0; rI < rows; rI++) { var q0 = rI / rows, q1 = (rI + 1) / rows, ya0 = q0 * hT(f), ya1 = q1 * hT(f), yb0 = q0 * hT(f + 1), yb1 = q1 * hT(f + 1);
          tri(P(a0, ya0, 1 - ya0 * 0.08, f), P(a0, ya1, 1 - ya1 * 0.08, f), P(a1, yb1, 1 - yb1 * 0.08, f + 1), cAt(ya0, f), cAt(ya1, f), cAt(yb1, f)); tri(P(a0, ya0, 1 - ya0 * 0.08, f), P(a1, yb1, 1 - yb1 * 0.08, f + 1), P(a1, yb0, 1 - yb0 * 0.08, f + 1), cAt(ya0, f), cAt(yb1, f), cAt(yb0, f)); }
        var tip = broken ? [tipO[0] + 0.25, top - 0.22, tipO[1] - 0.1] : [tipO[0], top, tipO[1]];   // Some tips snapped off at an angle
        tri(P(a0, hT(f), 1 - hT(f) * 0.08, f), tip, P(a1, hT(f + 1), 1 - hT(f + 1) * 0.08, f + 1), cAt(hT(f), f), cAt(1, f), cAt(hT(f + 1), f)); }
      var g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g2.computeVertexNormals(); return g2; }
    var XV = [mkXtal(31), mkXtal(57), mkXtal(83, true), mkXtal(109)], xtalG = XV[0];   // Four differently shaped crystals
    function rEnv(fire) { return new THREE.CubeTexture(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(function (f, n) { var S2 = 256, c = document.createElement('canvas'); c.width = c.height = S2; var x = c.getContext('2d'), er = rand(400 + n);   // What the crystals reflect and refract
      if (f === 'py') { x.fillStyle = '#fff1f2'; x.fillRect(0, 0, S2, S2); } else if (f === 'ny') { x.fillStyle = '#3a3428'; x.fillRect(0, 0, S2, S2); }
      else { var gr = x.createLinearGradient(0, 0, 0, S2); gr.addColorStop(0, '#f6c4cc'); gr.addColorStop(0.46, '#fff2ee'); gr.addColorStop(0.5, '#7d8a5e'); gr.addColorStop(1, '#3a3428'); x.fillStyle = gr; x.fillRect(0, 0, S2, S2); }
      for (var b = 0; b < (fire ? 14 : 5); b++) { x.fillStyle = fire ? ['#ffffff', '#ffd6f4', '#cbb2ff', '#a8d8ff'][b % 4] : '#ffffff'; x.globalAlpha = 0.5 + er() * 0.5; x.beginPath(); x.arc(er() * S2, er() * S2 * 0.6, 3 + er() * 10, 0, 6.29); x.fill(); } x.globalAlpha = 1;
      return c; })); }
    var rEnvC = rEnv(false), rEnvR = rEnv(true); rEnvC.encoding = rEnvR.encoding = THREE.sRGBEncoding; rEnvR.mapping = THREE.CubeRefractionMapping; rEnvC.needsUpdate = rEnvR.needsUpdate = true;
    var xtalMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, emissive: new THREE.Color('#6a1fe0'), emissiveIntensity: 0.4, roughness: 0.22, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.3, envMap: rEnvC, envMapIntensity: 0.75, flatShading: true, transparent: true });   // Translucent quartz

    xtalMat.onBeforeCompile = function (sh) { sh.uniforms.uTime = grassTime;   // Light rising up through each crystal
      sh.vertexShader = 'varying float vXY; varying float vXI; varying vec3 vXP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvXP = position; vXY = position.y; vXI = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;');
      sh.fragmentShader = 'uniform float uTime; varying float vXY; varying float vXI; varying vec3 vXP;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
        'float rise = pow(max(0.0, sin(vXY * 5.0 - uTime * 1.3 + vXI)), 10.0);\ntotalEmissiveRadiance *= 0.3 + vXY * 0.7 + rise * 1.4;\n' +
        'float fr2 = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0); totalEmissiveRadiance += vec3(0.35, 0.18, 0.6) * fr2 * 0.5;')   // Light caught inside the edges
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'vec3 wN = inverseTransformDirection(normal, viewMatrix), wI = -inverseTransformDirection(normalize(-vViewPosition), viewMatrix);\n' +   // Seeing into the stone: the world behind it bent and tinted violet
          'vec3 rd = refract(wI, wN, 0.645), rd2 = refract(wI, wN, 0.62);\n' +
          'vec3 rc = vec3(textureCube(envMap, vec3(-rd.x, rd.yz)).r, textureCube(envMap, vec3(-rd.x, rd.yz)).g, textureCube(envMap, vec3(-rd2.x, rd2.yz)).b);\n' +   // A touch of colour split, like real fire
          'float fz = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);\n' +
          'vec3 body = min(rc, vec3(0.9)) * pow(vColor, vec3(3.6)) * 1.1 * (0.55 + 0.45 * vXY);\n' +
          'float fh = fract(sin(dot(floor(wN * 9.0) + vXI, vec3(12.9898, 78.233, 37.719))) * 43758.5453);\n' +
          'body *= 1.0 - 0.55 * step(0.992, fract(sin(dot(floor(vXP * 38.0) + vXI, vec3(7.1, 13.3, 3.7))) * 9137.3));\n' +   // Tiny dark mineral inclusions
          'body *= 0.93 + 0.07 * sin(vXY * 340.0 + sin(vXY * 23.0 + vXI) * 2.0) * step(vXY, 0.6);\n' +   // Fine growth striations across the prism faces   // Each facet lit a little differently, some dark, some bright, as light bounces inside
          'body *= 0.55 + 0.9 * fh;\n' +
          'float cr = sin(length(wN.xz * 9.0 + vXI) * 20.0 + vXY * 30.0); body *= 0.92 + 0.08 * cr;\n' +   // Shell-like ripples on the broken faces
          'body *= (0.82 + 0.18 * sin(vXY * 16.0 + vXI + wN.y * 2.0)) * (0.45 + 0.55 * smoothstep(0.0, 0.35, vXY));\n' +   // Colour zoning, and shade where it meets the rock
          'float veil = pow(max(0.0, sin(vXY * 11.0 + vXI * 2.3 + wN.x * 2.0 + wN.z * 1.3)), 14.0) * (1.0 - vXY) * 0.35;\n' +   // Faint milky veils inside, like real inclusions
          'body += vec3(0.85, 0.78, 0.95) * veil;\n' +
          'vec3 sunD = normalize(directionalLights[0].direction); float gl = pow(max(dot(reflect(-normalize(vViewPosition) * -1.0, normal), sunD), 0.0), 60.0);\n' +
          'outgoingLight = mix(body, outgoingLight * vec3(0.8, 0.7, 0.95), 0.2 + 0.55 * fz) + totalEmissiveRadiance * 0.4 + vec3(1.0, 0.97, 1.0) * gl * 3.0;\ngl_FragColor = vec4( outgoingLight + vec3(0.55, 0.2, 0.85) * fz * 0.35, 0.78 + 0.2 * fz + 0.15 * (1.0 - vXY) );'); };   // See-through in the middle, denser at the edges and root, edges lit from behind   // Bright glints where the sun catches a face   // Fine growth lines across the prism faces
    rockCrystals.slice().forEach(function (c, i) { if (c.c !== 1 || i % 3) return; var hh = rh3(i * 3.1, i * 1.7, 5), side = new THREE.Vector3(Math.cos(hh * 6.28), 0.3, Math.sin(hh * 6.28)).normalize(), sd2 = c.d.clone().addScaledVector(side, 0.8).normalize();   // Small points growing off the sides of bigger ones
      rockCrystals.push({ p: c.p.clone().addScaledVector(c.d, c.l * (0.25 + hh * 0.3)).addScaledVector(side, c.w * 0.6), d: sd2, l: c.l * (0.3 + hh * 0.2), w: c.w * 0.45, c: 3 }); });
    var xtals = new THREE.InstancedMesh(xtalG, xtalMat, Math.max(1, rockCrystals.length)), XM = new THREE.Matrix4(), XQ = new THREE.Quaternion(), XS = new THREE.Vector3();
    var xSets = XV.map(function (g3) { return new THREE.InstancedMesh(g3, xtalMat, Math.max(1, rockCrystals.length)); }), xN = [0, 0, 0, 0]; xtals = xSets[0];
    rockCrystals.forEach(function (c, i) { var vI = i % 4, m3 = xSets[vI]; XQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.d).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.3)); XS.set(c.w, c.l, c.w); XM.compose(c.p, XQ, XS); m3.setMatrixAt(xN[vI], XM); var cv = c.c === 2 ? 1.15 : 0.85 + r() * 0.3; m3.setColorAt(xN[vI]++, new THREE.Color(cv, cv * (c.c === 2 ? 1.2 : 1), cv)); });   // Each a slightly different depth of purple; the tiny ones pale
    xSets.forEach(function (m3, vI) { m3.count = xN[vI]; m3.castShadow = true; m3.renderOrder = 5; scene.add(m3); });
    var phantomM = new THREE.MeshStandardMaterial({ color: '#3a1458', roughness: 0.5, transparent: true, opacity: 0.55, flatShading: true }), phantoms = new THREE.InstancedMesh(xtalG, phantomM, Math.max(1, rockCrystals.length)), np = 0;   // A darker ghost crystal inside the bigger ones, an earlier growth stage
    rockCrystals.forEach(function (c, i) { if (c.c !== 1 || c.l < 0.05) return; XQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.d).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.3)); XS.set(c.w * 0.55, c.l * 0.62, c.w * 0.55); XM.compose(c.p.clone().addScaledVector(c.d, c.l * 0.12), XQ, XS); phantoms.setMatrixAt(np++, XM); });
    phantoms.count = np; phantoms.renderOrder = 4; scene.add(phantoms);

    var xGlow = new THREE.Points(new THREE.BufferGeometry().setFromPoints(rockSpots), new THREE.PointsMaterial({ map: lampGlowTex, color: '#a070ff', size: 0.6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); xGlow.renderOrder = 6; scene.add(xGlow);   // Their light on the rock
    var pools = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: lampGlowTex, color: '#8a55ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), Math.max(1, rockSpots.length));   // Violet light pooling on the ground below
    rockSpots.forEach(function (sp, i) { XM.compose(new THREE.Vector3(sp.x, g0(sp.x, sp.z) + 0.02, sp.z), new THREE.Quaternion(), new THREE.Vector3(0.9, 1, 0.9)); pools.setMatrixAt(i, XM); }); pools.count = rockSpots.length; pools.renderOrder = 3; scene.add(pools);
    var XMO = rockSpots.length * 6, xmg = new THREE.BufferGeometry(); xmg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, XMO) * 3), 3));
    var xMotes = new THREE.Points(xmg, new THREE.PointsMaterial({ map: lampGlowTex, color: '#cbb0ff', size: 0.06, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); xMotes.frustumCulled = false; xMotes.renderOrder = 7; scene.add(xMotes);   // Sparks drifting up from them
    var xmS = Array.from({ length: XMO }, function (_, i) { return [i % Math.max(1, rockSpots.length), r(), 0.08 + r() * 0.1, r() * 6.28]; });
    var SH = rockSpots.length * 2, shards = new THREE.InstancedMesh(xtalG, xtalMat, Math.max(1, SH)), shS = [];   // Little shards of crystal floating above, slowly turning
    for (var si = 0; si < SH; si++) shS.push({ c: Math.floor(si / 2), a: r() * 6.28, rad: 0.1 + r() * 0.12, h: 0.3 + r() * 0.3, sp: (0.2 + r() * 0.25) * (r() < 0.5 ? 1 : -1), sz: 0.004 + r() * 0.004, ph: r() * 6.28, tilt: new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28) });
    for (var sc3 = 0; sc3 < Math.max(1, SH); sc3++) shards.setColorAt(sc3, new THREE.Color(1, 1, 1));
    shards.count = SH; shards.frustumCulled = false; shards.renderOrder = 5; scene.add(shards);

    function updateRocks(t, night) {
      xtalMat.emissiveIntensity = (0.05 + night * 1.8) * (0.85 + 0.15 * Math.sin(t * 0.9)); xGlow.material.opacity = 0.06 + night * 0.4 + 0.03 * Math.sin(t * 0.9); pools.material.opacity = 0.12 + night * 0.5;
      var mp = xMotes.geometry.attributes.position; xmS.forEach(function (m, i) { var sp = rockSpots[m[0]], k = (t * m[2] + m[1]) % 1; mp.setXYZ(i, sp.x + Math.sin(t * 0.7 + m[3]) * 0.12 * k, sp.y + k * 0.9, sp.z + Math.cos(t * 0.6 + m[3]) * 0.12 * k); });
      mp.needsUpdate = true; xMotes.material.opacity = 0.4 + night * 0.6;
      shS.forEach(function (q, i) { var sp = rockSpots[q.c], a = q.a + t * q.sp; XQ.setFromEuler(q.tilt).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 0.8 + q.ph)); XS.set(q.sz, q.sz * 3.2, q.sz);
        XM.compose(new THREE.Vector3(sp.x + Math.cos(a) * q.rad, sp.y + q.h + Math.sin(t * 0.9 + q.ph) * 0.04, sp.z + Math.sin(a) * q.rad), XQ, XS); shards.setMatrixAt(i, XM); });
      shards.instanceMatrix.needsUpdate = true;
    }
    // Reeds and cattails
    function swayMat(rough) {
      var m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: rough });
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uTime = grassTime;
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'vec4 ib = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float sw = sin(uTime * 1.3 + ib.x * 0.7 + ib.z * 0.5) * 0.7 + sin(uTime * 2.7 + ib.x * 1.9) * 0.3;\n' +
          'transformed.x += sw * position.y * position.y * 0.05; transformed.z += sw * position.y * position.y * 0.025;');
      };
      return m;
    }
    var bladeG = new THREE.BufferGeometry(), bpos = [], bix = [];
    for (var s2 = 0; s2 <= 6; s2++) { var f = s2 / 6, wdt = 0.022 * (1 - f * 0.92), bend = f * f * 0.12; bpos.push(-wdt, f, bend, wdt, f, bend); }
    for (var s3 = 0; s3 < 6; s3++) { var a0 = s3 * 2; bix.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
    bladeG.setAttribute('position', new THREE.Float32BufferAttribute(bpos, 3)); bladeG.setIndex(bix); bladeG.computeVertexNormals();
    var stalkG = new THREE.CylinderGeometry(0.0015, 0.0026, 1.1, 8, 6); stalkG.translate(0, 0.55, 0);   // Slender, like a real cattail stem
    var hP = [[0, 0.975], [0.012, 0.98], [0.02, 0.995], [0.0235, 1.025], [0.025, 1.1], [0.0245, 1.17], [0.022, 1.197], [0.013, 1.207], [0.005, 1.212], [0.004, 1.235], [0.007, 1.245], [0.0075, 1.3], [0.006, 1.34], [0.003, 1.36], [0, 1.365]];
    hP = hP.slice(0, 3).concat(Array.from({ length: 25 }, function (_, k) { var y = 1.024 + k * 0.006; return [0.025 - Math.pow((y - 1.1) / 0.1, 4) * 0.002, y]; })).concat(hP.slice(6));
    var headG = new THREE.LatheGeometry(hP.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 40), hcol = [], hpos = headG.attributes.position;
    for (var hv = 0; hv < hpos.count; hv++) { var hy = hpos.getY(hv), spike = hy > 1.24 ? 1 : 0; if (!spike && hy > 0.99 && hy < 1.2) { var hx = hpos.getX(hv), hz = hpos.getZ(hv), ha = Math.atan2(hz, hx), hk = 1 + 0.03 * Math.sin(hy * 140 + ha * 3) + 0.045 * Math.sin(hy * 31 + ha * 2 + 1) + 0.03 * Math.sin(hy * 57 - ha * 3) + 0.02 * Math.sin(ha * 5 + hy * 9); hpos.setX(hv, hx * hk); hpos.setZ(hv, hz * hk); }
      hcol.push(spike ? 1.9 : 1, spike ? 1.75 : 1, spike ? 1.4 : 1); }   // The spike dries to straw
    headG.setAttribute('color', new THREE.Float32BufferAttribute(hcol, 3)); headG.computeVertexNormals();
    var velvet = paint(256, 1024, function (c, w, h) { c.fillStyle = '#8e8e8e'; c.fillRect(0, 0, w, h);   // Velvet: rows of tightly packed seeds, fine fibres, a few tufts of fluff
      for (var row = 0; row < h; row += 3) for (var x = (row / 3 % 2) * 1.5 + r(); x < w; x += 3) { var v = 115 + r() * 50 | 0; c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; c.beginPath(); c.ellipse(x, row + r(), 1.3, 1.1, 0, 0, 6.29); c.fill(); }
      for (var i = 0; i < 60000; i++) { var x2 = r() * w, y2 = r() * h, v2 = 60 + r() * 170 | 0; c.fillStyle = 'rgba(' + v2 + ',' + v2 + ',' + v2 + ',.45)'; c.fillRect(x2, y2, 0.7, 1 + r() * 2.5); }
      for (var bl = 0; bl < 70; bl++) { var bx = r() * w, by = r() * h, brr = 8 + r() * 30, bg = c.createRadialGradient(bx, by, 0, bx, by, brr), lt = r() < 0.5; bg.addColorStop(0, lt ? 'rgba(200,200,200,.22)' : 'rgba(30,30,30,.25)'); bg.addColorStop(1, 'rgba(128,128,128,0)'); c.fillStyle = bg; c.beginPath(); c.ellipse(bx, by, brr * 0.7, brr * 1.4, 0, 0, 6.29); c.fill(); }   // Mottled, weathered patches
      for (var ln = 0; ln < 120; ln++) { var lx = r() * w, ly = r() * h; c.strokeStyle = 'rgba(' + (r() < 0.5 ? '40,40,40' : '210,210,210') + ',.18)'; c.lineWidth = 0.6 + r(); c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + (r() - 0.5) * 3, ly + 20 + r() * 60); c.stroke(); }   // Faint streaks where the seeds part
      for (var tf = 0; tf < 22; tf++) { var tx = r() * w, ty = h * (0.15 + r() * 0.5), tr = 4 + r() * 9; for (var f = 0; f < 60; f++) { var a = r() * 6.28, L = r() * tr; c.strokeStyle = 'rgba(245,235,215,' + (0.3 + r() * 0.4) + ')'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx + Math.cos(a) * L, ty + Math.sin(a) * L * 1.5); c.stroke(); } }
    }, true);
    var headMat = swayMat(0.78), headBase = headMat.onBeforeCompile; headMat.onBeforeCompile = function (sh) { headBase(sh);   // Violet to blue sheen
      sh.vertexShader = 'varying float vIr; varying float vPh;\n' + sh.vertexShader.replace('transformed.z += sw * position.y * position.y * 0.025;', 'transformed.z += sw * position.y * position.y * 0.025; vIr = smoothstep(0.978, 0.995, position.y); vPh = ib.x * 1.7 + ib.z * 1.3;');
      sh.fragmentShader = 'uniform float uTime; varying float vIr; varying float vPh;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
        'vec3 sn = normalize(vNormal); float fr = 1.0 - abs(dot(sn, normalize(vViewPosition))); float it = fract(fr * 0.9 + (vViewPosition.y + vViewPosition.x) * 0.6 + uTime * 0.05 + vPh);\n' +
        'vec3 ic = mix(vec3(0.24, 0.04, 0.42), vec3(0.03, 0.12, 0.45), 0.5 - 0.5 * cos(it * 6.2832));\n' +
        'vec3 hv = normalize(directionalLights[0].direction + normalize(vViewPosition) * -1.0); float sh = pow(max(dot(sn, hv), 0.0), 3.0);\n' +   // Flashing where the sun catches it
        'diffuseColor.rgb = mix(diffuseColor.rgb, ic * 0.45, (0.24 + 0.4 * fr) * vIr);\ntotalEmissiveRadiance += ic * (2.8 * sh + 1.0 * pow(fr, 1.8)) * vIr + vec3(0.06, 0.045, 0.035) * pow(fr, 2.0) * vIr;'); };
    headMat.map = velvet; headMat.bumpMap = velvet; headMat.bumpScale = 0.006; headMat.vertexColors = true; 
    var leafG = new THREE.BufferGeometry(), lpos = [], luv = [], lix = [];   // A long leaf, folded down its midrib and twisting as it rises
    for (var ls = 0; ls <= 14; ls++) { var lf = ls / 14, lw = 0.011 * (1 - Math.pow(lf, 1.6) * 0.96), tw = lf * 1.1, bend = lf * lf * 0.16, fold = lw * 0.35;
      [-1, 0, 1].forEach(function (sx) { var x = sx * lw, z = (sx === 0 ? -fold : 0) + bend; lpos.push(x * Math.cos(tw) - z * Math.sin(tw), lf, x * Math.sin(tw) + z * Math.cos(tw)); luv.push((sx + 1) / 2, lf); }); }
    for (var lq = 0; lq < 14; lq++) { var b0 = lq * 3; lix.push(b0, b0 + 3, b0 + 1, b0 + 1, b0 + 3, b0 + 4, b0 + 1, b0 + 4, b0 + 2, b0 + 2, b0 + 4, b0 + 5); }
    leafG.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3)); leafG.setAttribute('uv', new THREE.Float32BufferAttribute(luv, 2)); leafG.setIndex(lix); leafG.computeVertexNormals();
    var leafT = paint(64, 512, function (c, w, h) { var gr = c.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#8a9a7a'); gr.addColorStop(0.7, '#c8d4b0'); gr.addColorStop(0.92, '#d8cf98'); gr.addColorStop(1, '#b8a070'); c.fillStyle = gr; c.fillRect(0, 0, w, h);   // Pale base, yellowing tip
      for (var x = 2; x < w; x += 3) { c.fillStyle = 'rgba(40,60,30,' + (0.12 + r() * 0.12) + ')'; c.fillRect(x, 0, 1, h); }   // Fine parallel veins
      c.fillStyle = 'rgba(235,245,215,.5)'; c.fillRect(w / 2 - 1.5, 0, 3, h);   // Midrib
      for (var sp = 0; sp < 30; sp++) { c.fillStyle = 'rgba(110,80,40,' + (0.1 + r() * 0.25) + ')'; c.fillRect(r() * w, r() * h, 1 + r() * 2, 2 + r() * 8); } }, true);
    var leafMat = swayMat(0.6), CL2 = 3; leafMat.map = leafT;
    var REEDS = 1400, CATS = 100, reeds = new THREE.InstancedMesh(bladeG, swayMat(0.7), REEDS), stalks = new THREE.InstancedMesh(stalkG, swayMat(0.55), CATS), heads = new THREE.InstancedMesh(headG, headMat, CATS), catLeaves = new THREE.InstancedMesh(leafG, leafMat, CATS * CL2);
    var M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), P4 = new THREE.Vector3(), S4 = new THREE.Vector3(), C4 = new THREE.Color(), catTips = [], catMats = [];
    var clumps = []; for (var cl = 0; cl < 14; cl++) { var ca = r() * 6.28; if (Math.abs(Math.atan2(Math.sin(ca - da), Math.cos(ca - da))) < 0.6) { cl--; continue; } clumps.push(ca); }
    var nR = 0, nC = 0, nL = 0;
    clumps.forEach(function (ca, ci) {
      var span = 0.18 + r() * 0.2;
      for (var i = 0; i < REEDS / clumps.length; i++) {
        var a = ca + (r() - 0.5) * span, t = 0.86 + r() * 0.2, p = polar(t, a), h = (0.3 + r() * 0.35) * (t < 1 ? 1 : 0.8);
        E4.set((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3); Q4.setFromEuler(E4); P4.set(p[0], g0(p[0], p[1]), p[1]); S4.set(1, h, 1);
        M4.compose(P4, Q4, S4); reeds.setMatrixAt(nR, M4); var gtn = 0.75 + r() * 0.35; C4.setRGB(0.2 * gtn, 0.3 * gtn, 0.1 * gtn); if (r() < 0.15) C4.setRGB(0.42 * gtn, 0.38 * gtn, 0.2 * gtn); reeds.setColorAt(nR++, C4);
      }
      for (var c = 0; c < CATS / clumps.length && nC < CATS; c++) {
        var a2 = ca + (r() - 0.5) * span * 0.8, t2 = 0.88 + r() * 0.14, p2 = polar(t2, a2), h2 = 0.8 + r() * 0.45;
        E4.set((r() - 0.5) * 0.12, r() * 6.28, (r() - 0.5) * 0.12); Q4.setFromEuler(E4); P4.set(p2[0], g0(p2[0], p2[1]), p2[1]); S4.set(1, h2, 1);
        M4.compose(P4, Q4, S4); stalks.setMatrixAt(nC, M4); heads.setMatrixAt(nC, M4); catTips.push(new THREE.Vector3(0, 1.1, 0).applyMatrix4(M4)); catMats.push(M4.clone());
        var sg = 0.85 + r() * 0.25; C4.setRGB(0.24 * sg, 0.32 * sg, 0.13 * sg); stalks.setColorAt(nC, C4); var hb = 0.75 + r() * 0.35; C4.setRGB(0.2 * hb, 0.1 * hb, 0.05 * hb); heads.setColorAt(nC, C4); nC++;
        for (var lv = 0; lv < CL2; lv++) {   // Long strap leaves arching round each stalk
          E4.set((r() - 0.5) * 0.25 + 0.12, r() * 6.28, 0); Q4.setFromEuler(E4); S4.set(1, h2 * (0.4 + r() * 0.25), 1); M4.compose(P4, Q4, S4); catLeaves.setMatrixAt(nL, M4);
          var lg = 0.75 + r() * 0.35; C4.setRGB(0.34 * lg, 0.5 * lg, 0.27 * lg); if (r() < 0.2) C4.setRGB(0.62 * lg, 0.58 * lg, 0.38 * lg); catLeaves.setColorAt(nL++, C4); }
      }
    });
    reeds.count = nR; stalks.count = nC; heads.count = nC; catLeaves.count = nL;
    [reeds, stalks, heads, catLeaves].forEach(function (m) { m.castShadow = true; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; scene.add(m); });
    // Fine glowing purple wires spiralling up each stem, stopping where the sheen begins
    function wireR(f) { return 0.00293 - f * 0.00105; }
    var tendrils = [[0.18, 0.4], [0.42, 3.3], [0.63, 1.6], [0.86, 4.6]], beadPts = [];
    var wireG = (function () { var parts = [];
      function tube(pts, r) { parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, r, 5, false), new THREE.Matrix4()]); }
      [0, Math.PI].forEach(function (ph) { var pts = []; for (var k = 0; k <= 600; k++) { var f = k / 600, y = 0.02 + f * 0.955, a = ph + f * Math.PI * 2 * 16, rr = wireR(f); pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)); } tube(pts, 0.00038); });
      [0.12, 0.38, 0.62, 0.9].forEach(function (f0) { var pts = []; for (var k = 0; k <= 90; k++) { var q = k / 90, y = 0.02 + f0 * 0.955 + (q - 0.5) * 0.005, a = q * Math.PI * 2 * 6, rr = wireR(f0) + 0.0006; pts.push(new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)); } tube(pts, 0.00022); });
      tendrils.forEach(function (td) { var f0 = td[0], a0 = td[1], rr = wireR(f0), o = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0)), B = o.clone().multiplyScalar(rr).setY(0.02 + f0 * 0.955), pts = [], p;
        for (var k = 0; k <= 70; k++) { var th = k / 70 * Math.PI * 3.2, R = 0.0055 * Math.exp(-0.22 * th); p = B.clone().addScaledVector(o, 0.0055 - R * Math.cos(th)).setY(B.y + R * Math.sin(th) + k / 70 * 0.002); pts.push(p); }
        tube(pts, 0.00024); beadPts.push(p); });
      return merge(parts); })();
    var wireTex = [0, 1, 2].map(function (kind) { var rn = rand(77), t = paint(128, 64, function (g, w, h) { var im = g.createImageData(w, h);
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var s = (x / w + y / h) * 3, tt = s - Math.floor(s), pr = Math.sin(Math.PI * tt), fil = 0.72 + 0.28 * Math.sin(tt * Math.PI * 14), wr = 0.88 + rn() * 0.12, o = (y * w + x) * 4,
          v = kind === 0 ? (0.22 + 0.78 * Math.pow(pr, 0.6)) * fil * wr : kind === 1 ? pr * 0.75 + fil * 0.25 : Math.pow(pr, 1.6) * fil;
        im.data[o] = im.data[o + 1] = im.data[o + 2] = Math.min(255, v * 255); im.data[o + 3] = 255; } g.putImageData(im, 0, 0); }, kind !== 1);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(300, 1); return t; });
    var wireMat = swayMat(0.3); wireMat.color = new THREE.Color('#36095a'); wireMat.emissive = new THREE.Color('#3a0662'); wireMat.metalness = 0.75; wireMat.envMap = rEnvC; wireMat.envMapIntensity = 0.9;
    wireMat.map = wireTex[0]; wireMat.bumpMap = wireTex[1]; wireMat.bumpScale = 0.0004; wireMat.emissiveMap = wireTex[2]; wireMat.emissiveIntensity = 1.2;
    var swayC = wireMat.onBeforeCompile; wireMat.onBeforeCompile = function (sh) { swayC(sh);   // Pulses of glow travelling up the wires
      sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= 0.7 + 1.8 * pow(0.5 + 0.5 * sin(vUv.x * 0.05 - uTime * 2.2), 10.0);'); };
    var beadG = merge(beadPts.map(function (p) { return [new THREE.IcosahedronGeometry(0.0007, 1), new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)]; }));
    var beadMat = swayMat(0.2); beadMat.color = new THREE.Color('#2a0640'); beadMat.emissive = new THREE.Color('#8a2ad0'); beadMat.emissiveIntensity = 1.5;
    var beads = new THREE.InstancedMesh(beadG, beadMat, Math.max(1, catMats.length)); catMats.forEach(function (M, i) { beads.setMatrixAt(i, M); }); beads.count = catMats.length; scene.add(beads);
    var wires = new THREE.InstancedMesh(wireG, wireMat, Math.max(1, catMats.length)); catMats.forEach(function (M, i) { wires.setMatrixAt(i, M); }); wires.count = catMats.length; scene.add(wires);
    // Beads of light rising up the stems, like sap made of light
    var SB = 6, sapR = rand(141), sapS = []; catMats.forEach(function (M, i) { for (var b2 = 0; b2 < SB; b2++) sapS.push({ c: i, off: sapR(), sp: 0.07 + sapR() * 0.06, hue: sapR() }); });
    function sapPts(size) { var g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sapS.length * 3), 3)); g2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sapS.length * 3), 3));
      var pts = new THREE.Points(g2, new THREE.PointsMaterial({ map: lampGlowTex, size: size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); pts.frustumCulled = false; pts.renderOrder = 8; scene.add(pts); return pts; }
    var sapCore = sapPts(0.018), sapHalo = sapPts(0.055), sapV = new THREE.Vector3();
    var cattailSap = { update: function (t, night) {
      var cp = sapCore.geometry.attributes.position, cc = sapCore.geometry.attributes.color, hp = sapHalo.geometry.attributes.position, hc = sapHalo.geometry.attributes.color;
      sapS.forEach(function (q, i) { var M = catMats[q.c], e = M.elements, k = (t * q.sp + q.off) % 1, Y = 0.05 + k * 1.0, sw = Math.sin(t * 1.3 + e[12] * 0.7 + e[14] * 0.5) * 0.7 + Math.sin(t * 2.7 + e[12] * 1.9) * 0.3;
        sapV.set(sw * Y * Y * 0.05 + 0.0019, Y, sw * Y * Y * 0.025).applyMatrix4(M);   // Following the stem as it sways
        var fade = Math.min(1, k * 6) * Math.min(1, (1 - k) * 5), pulse = 0.75 + 0.25 * Math.sin(t * 6 + i), b = fade * pulse * (1.0 + night * 0.5), r = 0.45 + 0.35 * q.hue, g3 = 0.4 + 0.3 * (1 - q.hue);
        cp.setXYZ(i, sapV.x, sapV.y, sapV.z); cc.setXYZ(i, (0.6 + r * 0.4) * b, (0.6 + g3 * 0.4) * b, b);
        hp.setXYZ(i, sapV.x, sapV.y, sapV.z); hc.setXYZ(i, r * b * 0.7, g3 * b * 0.6, b * 0.9); });
      [cp, cc, hp, hc].forEach(function (a2) { a2.needsUpdate = true; });
    } };

    // Lily pads
    function padPaint(worn) {
      return paint(512, 512, function (g, w) {
        var c = w / 2, R0 = c * 0.985;
        g.save(); g.beginPath(); g.arc(c, c, R0, 0, 6.29); g.clip();
        var gr = g.createRadialGradient(c, c, 0, c, c, R0); gr.addColorStop(0, '#6f8a34'); gr.addColorStop(0.25, '#4f7029'); gr.addColorStop(0.75, '#3e5f22'); gr.addColorStop(0.95, '#34501d'); gr.addColorStop(1, '#4a3a1c');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
        for (var i = 0; i < 70; i++) { var x = r() * w, y = r() * w, rad = 15 + r() * 60, tone = r() < 0.5 ? '90,120,40' : '30,50,18'; var bl = g.createRadialGradient(x, y, 0, x, y, rad); bl.addColorStop(0, 'rgba(' + tone + ',.25)'); bl.addColorStop(1, 'rgba(' + tone + ',0)'); g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        function vein(x, y, a, len, wd, depth) {                       // veins fan out from the middle and fork towards the rim
          var steps = 10, px = x, py = y;
          g.lineWidth = wd; g.strokeStyle = 'rgba(150,180,90,' + (0.5 - depth * 0.12) + ')';
          g.beginPath(); g.moveTo(px, py);
          for (var s = 1; s <= steps; s++) { a += (r() - 0.5) * 0.06; px += Math.cos(a) * len / steps; py += Math.sin(a) * len / steps; g.lineTo(px, py); }
          g.stroke();
          g.lineWidth = wd * 0.6; g.strokeStyle = 'rgba(20,35,12,.25)'; g.beginPath(); g.moveTo(x + 1.2, y + 1.2); g.lineTo(px + 1.2, py + 1.2); g.stroke();
          if (depth < 2) { vein(px, py, a - 0.16, len * 0.62, wd * 0.65, depth + 1); vein(px, py, a + 0.16, len * 0.62, wd * 0.65, depth + 1); }
        }
        for (var v = 0; v < 24; v++) vein(c, c, v / 24 * Math.PI * 2 + 0.13, R0 * 0.42, 2.6, 0);
        for (var n = 0; n < 2500; n++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '200,220,150' : '20,30,10') + ',' + (0.03 + r() * 0.06) + ')'; g.fillRect(r() * w, r() * w, 1 + r() * 2, 1 + r() * 2); }
        var sh = g.createLinearGradient(0, 0, w, w); sh.addColorStop(0.2, 'rgba(230,245,200,0)'); sh.addColorStop(0.42, 'rgba(230,245,200,.16)'); sh.addColorStop(0.6, 'rgba(230,245,200,0)');   // a waxy sheen
        g.fillStyle = sh; g.fillRect(0, 0, w, w);
        g.fillStyle = '#a8b860'; g.beginPath(); g.arc(c, c, 4, 0, 6.29); g.fill();
        if (worn) {                                                       // yellowing and brown spots creeping in from the rim
          for (var y2 = 0; y2 < 5; y2++) { var a2 = r() * 6.28, d2 = R0 * (0.65 + r() * 0.3), xx = c + Math.cos(a2) * d2, yy = c + Math.sin(a2) * d2, rr4 = 20 + r() * 45; var yb = g.createRadialGradient(xx, yy, 0, xx, yy, rr4); yb.addColorStop(0, 'rgba(170,140,50,.75)'); yb.addColorStop(0.6, 'rgba(150,130,50,.35)'); yb.addColorStop(1, 'rgba(150,130,50,0)'); g.fillStyle = yb; g.fillRect(xx - rr4, yy - rr4, rr4 * 2, rr4 * 2); }
          for (var b = 0; b < 9; b++) { g.fillStyle = 'rgba(' + (70 + r() * 30 | 0) + ',45,20,.7)'; g.beginPath(); g.arc(c + (r() - 0.5) * R0 * 1.6, c + (r() - 0.5) * R0 * 1.6, 2 + r() * 6, 0, 6.29); g.fill(); }
        }
        g.strokeStyle = 'rgba(110,40,40,.85)'; g.lineWidth = 4; g.beginPath(); g.arc(c, c, R0 - 2, 0, 6.29); g.stroke();   // a thin red-brown rim
        g.restore();
        for (var d = 0; d < 7; d++) {                                     // beads of water
          var dx = c + (r() - 0.5) * R0 * 1.3, dy = c + (r() - 0.5) * R0 * 1.3, dr = 2 + r() * 5;
          g.fillStyle = 'rgba(10,25,8,.35)'; g.beginPath(); g.arc(dx + 1.5, dy + 1.5, dr, 0, 6.29); g.fill();
          var dg = g.createRadialGradient(dx - dr * 0.3, dy - dr * 0.3, 0, dx, dy, dr); dg.addColorStop(0, 'rgba(255,255,255,.95)'); dg.addColorStop(0.35, 'rgba(190,220,170,.5)'); dg.addColorStop(1, 'rgba(60,100,40,.6)');
          g.fillStyle = dg; g.beginPath(); g.arc(dx, dy, dr, 0, 6.29); g.fill();
        }
        if (worn) {                                                       // nibbles and holes
          g.globalCompositeOperation = 'destination-out';
          for (var h = 0; h < 4; h++) { var ha = r() * 6.28; g.beginPath(); g.arc(c + Math.cos(ha) * R0, c + Math.sin(ha) * R0, 6 + r() * 14, 0, 6.29); g.fill(); }
          for (var h2 = 0; h2 < 3; h2++) { var ha2 = r() * 6.28, hd = R0 * (0.3 + r() * 0.5); g.beginPath(); g.ellipse(c + Math.cos(ha2) * hd, c + Math.sin(ha2) * hd, 3 + r() * 7, 2 + r() * 5, r() * 3, 0, 6.29); g.fill(); }
          g.globalCompositeOperation = 'source-over';
        }
      }, true);
    }
    var underTex = paint(256, 256, function (g, w) {                    // the underside: purple-red with raised pale veins
      var c = w / 2; g.fillStyle = '#5a2232'; g.fillRect(0, 0, w, w);
      g.strokeStyle = 'rgba(200,140,140,.35)'; g.lineWidth = 2;
      for (var i = 0; i < 24; i++) { var a = i / 24 * 6.29; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c); g.stroke(); }
    }, true);
    var padG = new THREE.BufferGeometry(), pgp = [], pgu = [], pgi = [], RG = 14, SG = 96, NOTCH = 0.11;
    for (var pr = 0; pr <= RG; pr++) for (var pa = 0; pa <= SG; pa++) {
      var rr3 = pr / RG, th = NOTCH + (Math.PI * 2 - NOTCH * 2) * pa / SG, cx = Math.cos(th) * rr3, cz = Math.sin(th) * rr3;
      var lobe = Math.max(0, 1 - Math.min(th, Math.PI * 2 - th) / 0.6) * (th < Math.PI ? 1 : -1);   // the two lobes by the notch, one lifting a touch over the other
      var y = 0.014 * rr3 + 0.075 * Math.pow(rr3, 9) + 0.01 * Math.sin(th * 9 + 1) * Math.pow(rr3, 5) + 0.006 * Math.sin(th * 23) * Math.pow(rr3, 8) + Math.max(0, lobe) * 0.02 * rr3;
      pgp.push(cx, y, -cz); pgu.push(0.5 + cx * 0.5, 0.5 + cz * 0.5);
    }
    for (var pr2 = 0; pr2 < RG; pr2++) for (var pa3 = 0; pa3 < SG; pa3++) { var A3 = pr2 * (SG + 1) + pa3, B3 = A3 + SG + 1; pgi.push(A3, B3, A3 + 1, B3, B3 + 1, A3 + 1); }
    padG.setAttribute('position', new THREE.Float32BufferAttribute(pgp, 3)); padG.setAttribute('uv', new THREE.Float32BufferAttribute(pgu, 2)); padG.setIndex(pgi); padG.computeVertexNormals();
    var padKinds = [padPaint(false), padPaint(true)].map(function (tx) {
      var top = new THREE.InstancedMesh(padG, new THREE.MeshStandardMaterial({ map: tx, color: '#c4ccb4', alphaTest: 0.5, roughness: 0.3, side: THREE.FrontSide }), 64);
      var bottom = new THREE.InstancedMesh(padG, new THREE.MeshStandardMaterial({ map: underTex, alphaMap: tx, alphaTest: 0.5, roughness: 0.6, side: THREE.BackSide }), 64);
      top.receiveShadow = true; top.count = bottom.count = 0; scene.add(top); scene.add(bottom);
      return { top: top, bottom: bottom };
    });
    var pads = [], PADS = 70;
    for (var pd = 0; pd < PADS; pd++) {                                 // in loose drifts, the big ones and little ones mixed
      var pa2, pt2, pp3, tries = 0, ps2 = r() < 0.25 ? 0.12 + r() * 0.1 : 0.22 + r() * 0.24;
      do { pa2 = r() * 6.28; pt2 = 0.3 + r() * 0.62; pp3 = polar(pt2, pa2); tries++; }
      while (tries < 40 && (Math.abs(Math.atan2(Math.sin(pa2 - da), Math.cos(pa2 - da))) < 0.35 || pads.some(function (o) { return Math.hypot(o.x - pp3[0], o.z - pp3[1]) < (o.s + ps2) * 0.92; })));
      var kind = padKinds[r() < 0.3 ? 1 : 0], slot = kind.top.count++; kind.bottom.count++;
      pads.push({ x: pp3[0], z: pp3[1], s: ps2, yaw: r() * 6.28, ph: r() * 6.28, kind: kind, slot: slot });
    }
    // Spirit frogs
    var fr = rand(907), V3 = function (a) { return new THREE.Vector3(a[0], a[1], a[2]); };
    function bodyTop(X) { var xn = Math.max(-1, Math.min(1, X / 0.58)), rr = Math.sqrt(Math.max(0, 1 - xn * xn)); return 0.24 + rr * 0.26 * (1 - 0.3 * Math.pow(Math.max(0, xn), 2)) + 0.05 * Math.exp(-Math.pow((xn + 0.35) / 0.35, 2)); }
    var frogBody = new THREE.SphereGeometry(1, 64, 40), fbp = frogBody.attributes.position;   // Wide flat head, pointed snout, a hump over the hips, flat belly
    for (var fv = 0; fv < fbp.count; fv++) { var x = fbp.getX(fv), y = fbp.getY(fv), z = fbp.getZ(fv), px = Math.max(0, x);
      var Y = y > 0 ? y * 0.26 * (1 - 0.3 * px * px) + 0.05 * Math.exp(-Math.pow((x + 0.35) / 0.35, 2)) * y : y * 0.15;
      fbp.setXYZ(fv, x * 0.58, 0.24 + Y, z * 0.4 * (1 - 0.35 * px * px)); }
    frogBody.computeVertexNormals();
    var skinParts = [[frogBody, new THREE.Matrix4(), [1, 1, 1]]], darkParts = [], padParts = [], webPos = [];
    function limb(pts, r0, r1, bulge) { var curve = new THREE.CatmullRomCurve3(pts.map(V3)), NS = 20, RS = 10, tg = new THREE.TubeGeometry(curve, NS, 1, RS, false), tp = tg.attributes.position, cp = curve.getSpacedPoints(NS);
      for (var i = 0; i < tp.count; i++) { var seg = Math.floor(i / (RS + 1)), k = seg / NS, c = cp[Math.min(seg, NS)], rr = (r0 + (r1 - r0) * k) * (1 + (bulge || 0) * Math.sin(k * Math.PI)); tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * rr, c.y + (tp.getY(i) - c.y) * rr, c.z + (tp.getZ(i) - c.z) * rr); }
      tg.computeVertexNormals(); skinParts.push([tg, new THREE.Matrix4(), [1, 1, 1]]);
      [pts[0], pts[pts.length - 1]].forEach(function (e, n) { var b = new THREE.SphereGeometry(n ? r1 : r0, 12, 8); skinParts.push([b, new THREE.Matrix4().makeTranslation(e[0], e[1], e[2]), [1, 1, 1]]); }); }   // Rounded joints
    function toes(base, angs, len, sd, web) { var tips = [];
      angs.forEach(function (a) { var dir = [Math.cos(a), 0, Math.sin(a) * sd], tip = [base[0] + dir[0] * len, base[1] - 0.005, base[2] + dir[2] * len];
        limb([base, [base[0] + dir[0] * len * 0.5, base[1] + 0.01, base[2] + dir[2] * len * 0.5], tip], 0.016, 0.009);
        padParts.push([new THREE.SphereGeometry(0.019, 12, 8), new THREE.Matrix4().compose(V3(tip), new THREE.Quaternion(), new THREE.Vector3(1, 0.7, 1))]); tips.push(tip); });   // Round sticky toe pads
      if (web) for (var i = 0; i < tips.length - 1; i++) { var a = tips[i], b = tips[i + 1], m = function (p) { return [base[0] + (p[0] - base[0]) * 0.78, base[1] + (p[1] - base[1]) * 0.78 - 0.002, base[2] + (p[2] - base[2]) * 0.78]; };   // Webbing between the toes
        webPos.push.apply(webPos, base.concat(m(a), m(b))); } }
    [-1, 1].forEach(function (sd) {
      limb([[-0.26, 0.2, 0.2 * sd], [-0.08, 0.15, 0.37 * sd], [0.12, 0.1, 0.42 * sd]], 0.11, 0.065, 0.25);   // Thigh, folded forward
      limb([[0.12, 0.1, 0.42 * sd], [-0.08, 0.08, 0.48 * sd], [-0.3, 0.05, 0.45 * sd]], 0.065, 0.042, 0.15);   // Shin, folded back
      limb([[-0.3, 0.05, 0.45 * sd], [-0.12, 0.025, 0.5 * sd], [0.04, 0.018, 0.54 * sd]], 0.04, 0.026);   // Long foot
      toes([0.04, 0.018, 0.54 * sd], [-0.55, -0.15, 0.25, 0.65, 1.05], 0.2, sd, true);
      limb([[0.26, 0.2, 0.17 * sd], [0.31, 0.1, 0.29 * sd], [0.42, 0.03, 0.3 * sd]], 0.05, 0.034, 0.2);   // Front leg
      toes([0.42, 0.03, 0.3 * sd], [-0.5, -0.1, 0.3, 0.7].map(function (a) { return -a; }), 0.085, sd, false);
      skinParts.push([new THREE.SphereGeometry(0.1, 20, 14), new THREE.Matrix4().makeTranslation(0.3, 0.4, 0.17 * sd), [1, 1, 1]]);   // Raised eye turret
      darkParts.push([new THREE.SphereGeometry(0.012, 8, 6), new THREE.Matrix4().makeTranslation(0.53, 0.3, 0.05 * sd), [0.7, 0.68, 0.8]]);   // Nostril
    });
    darkParts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.2, 0.235, 0.335], [0.42, 0.222, 0.228], [0.55, 0.212, 0.087], [0.583, 0.21, 0], [0.55, 0.212, -0.087], [0.42, 0.222, -0.228], [0.2, 0.235, -0.335]].map(V3)), 40, 0.0035, 6, false), new THREE.Matrix4(), [0.75, 0.72, 0.85]]);   // The wide mouth line
    var frogSkinG = merge(skinParts, true), frogDarkG = merge(darkParts, true), frogPadG = merge(padParts), frogWebG = new THREE.BufferGeometry();
    frogWebG.setAttribute('position', new THREE.Float32BufferAttribute(webPos, 3)); frogWebG.computeVertexNormals();
    var frillPos = [], frillUv = [], frillIdx = [], FN = 30;   // A translucent frill down the spine, like a fin
    for (var fk = 0; fk <= FN; fk++) { var kx = fk / FN, X2 = 0.2 - kx * 0.75, top2 = bodyTop(X2), hh = 0.17 * Math.sin(kx * Math.PI) * (0.82 + 0.18 * Math.cos(kx * 40));
      frillPos.push(X2, top2 - 0.015, 0, X2 - 0.04 * kx, top2 + hh, 0); frillUv.push(kx, 0, kx, 1); if (fk < FN) { var b0 = fk * 2; frillIdx.push(b0, b0 + 2, b0 + 1, b0 + 1, b0 + 2, b0 + 3); } }
    var frogFrillG = new THREE.BufferGeometry(); frogFrillG.setAttribute('position', new THREE.Float32BufferAttribute(frillPos, 3)); frogFrillG.setAttribute('uv', new THREE.Float32BufferAttribute(frillUv, 2)); frogFrillG.setIndex(frillIdx); frogFrillG.computeVertexNormals();
    var frillT = paint(256, 64, function (g, w, h) { var gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(140,240,255,.85)'); gr.addColorStop(0.7, 'rgba(190,150,255,.45)'); gr.addColorStop(1, 'rgba(255,190,240,.15)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 26; i++) { var x = (i + 0.5) / 26 * w; g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x - 3, h * 0.5, x - 6, 2); g.stroke(); } }, false);   // Fine glowing rays
    var irisT = paint(512, 512, function (g, w) { var c = w / 2, er = rand(515); g.clearRect(0, 0, w, w);   // A detailed golden frog iris: a fine net of gold, flecks, a soft violet pupil
      var gr = g.createRadialGradient(c, c, 20, c, c, c); gr.addColorStop(0, 'rgba(255,236,170,.7)'); gr.addColorStop(0.5, 'rgba(244,190,90,.65)'); gr.addColorStop(0.88, 'rgba(210,140,60,.6)'); gr.addColorStop(1, 'rgba(150,100,70,.35)'); g.fillStyle = gr; g.beginPath(); g.arc(c, c, c, 0, 6.29); g.fill();
      for (var i = 0; i < 260; i++) { var a = er() * 6.28, r0 = c * (0.32 + er() * 0.1), r1 = c * (0.7 + er() * 0.28); g.strokeStyle = 'rgba(' + (er() < 0.5 ? '255,245,200' : '150,90,30') + ',' + (0.15 + er() * 0.3) + ')'; g.lineWidth = 0.6 + er() * 1.6; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.quadraticCurveTo(c + Math.cos(a + 0.08) * (r0 + r1) / 2, c + Math.sin(a + 0.08) * (r0 + r1) / 2, c + Math.cos(a + (er() - 0.5) * 0.1) * r1, c + Math.sin(a + (er() - 0.5) * 0.1) * r1); g.stroke(); }   // Radiating fibres
      for (var n = 0; n < 900; n++) { var a2 = er() * 6.28, rr = c * (0.3 + er() * 0.66); g.fillStyle = 'rgba(' + (er() < 0.6 ? '120,70,30' : '255,250,220') + ',' + (0.2 + er() * 0.35) + ')'; g.fillRect(c + Math.cos(a2) * rr, c + Math.sin(a2) * rr, 1 + er() * 2.5, 1 + er() * 2.5); }   // Gold and bronze flecks
      g.strokeStyle = 'rgba(120,70,40,.4)'; g.lineWidth = 1; for (var k = 0; k < 40; k++) { g.beginPath(); var a3 = er() * 6.28, rr3 = c * (0.4 + er() * 0.5); g.moveTo(c + Math.cos(a3) * rr3, c + Math.sin(a3) * rr3); for (var q = 0; q < 4; q++) { a3 += (er() - 0.5) * 0.4; rr3 += (er() - 0.5) * 20; g.lineTo(c + Math.cos(a3) * rr3, c + Math.sin(a3) * rr3); } g.stroke(); }   // A fine dark net, like a real frog's iris
      g.strokeStyle = 'rgba(150,255,255,.75)'; g.lineWidth = 4; g.shadowColor = '#9ff'; g.shadowBlur = 8; g.beginPath(); g.arc(c, c, c * 0.6, 0, 6.29); g.stroke(); g.shadowBlur = 0;   // A ring of spirit-light
      var lim = g.createRadialGradient(c, c, c * 0.86, c, c, c); lim.addColorStop(0, 'rgba(110,80,120,0)'); lim.addColorStop(1, 'rgba(110,80,120,.45)'); g.fillStyle = lim; g.beginPath(); g.arc(c, c, c, 0, 6.29); g.fill();   // Soft rim
      var pg2 = g.createRadialGradient(c, c, 0, c, c, c * 0.42); pg2.addColorStop(0, 'rgba(40,20,70,.55)'); pg2.addColorStop(1, 'rgba(70,40,110,.45)'); g.save(); g.translate(c, c); g.scale(1, 0.5); g.beginPath(); g.arc(0, 0, c * 0.4, 0, 6.29); g.restore(); g.fillStyle = pg2; g.fill();   // A soft violet pupil, not black
      g.strokeStyle = 'rgba(255,230,150,.7)'; g.lineWidth = 2.5; g.save(); g.translate(c, c); g.scale(1, 0.5); g.beginPath(); g.arc(0, 0, c * 0.41, 0, 6.29); g.restore(); g.stroke();   // Gold rim round the pupil
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(c - c * 0.25, c - c * 0.3, c * 0.09, c * 0.06, -0.5, 0, 6.29); g.fill(); }, true);   // A glint
    var bumpStub = paint(4, 4, function (g) { g.fillStyle = '#808080'; g.fillRect(0, 0, 4, 4); }, false);
    var frogSpineG = (function () { var parts = [[new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.46, 0.3, 0], [0.2, 0.34, 0], [-0.15, 0.33, 0], [-0.42, 0.27, 0]].map(V3)), 30, 0.018, 6, false), new THREE.Matrix4()]];
      for (var rb = 0; rb < 7; rb++) { var rx = 0.3 - rb * 0.1; [-1, 1].forEach(function (sd) { parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[rx, 0.33, 0], [rx - 0.03, 0.3, 0.12 * sd], [rx - 0.06, 0.24, 0.17 * sd]].map(V3)), 10, 0.008, 5, false), new THREE.Matrix4()]); }); }   // Faint ribs
      return merge(parts); })();
    var FTR = 18, ftG = new THREE.BufferGeometry(); ftG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * FTR * 3), 3)); ftG.setAttribute('color', new THREE.BufferAttribute(new Float32Array(5 * FTR * 3), 3));
    var frogSparkT = paint(64, 64, function (g, w, h) { var c = w / 2, gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.07, 'rgba(255,250,232,0.85)'); gr.addColorStop(0.22, 'rgba(255,240,205,0.16)'); gr.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      [[0, c, w, c], [c, 0, c, h]].forEach(function (a) { var lg = g.createLinearGradient(a[0], a[1], a[2], a[3]); lg.addColorStop(0, 'rgba(255,250,235,0)'); lg.addColorStop(0.5, 'rgba(255,250,235,0.75)'); lg.addColorStop(1, 'rgba(255,250,235,0)'); g.fillStyle = lg; if (a[1] === c) g.fillRect(0, c - 0.6, w, 1.2); else g.fillRect(c - 0.6, 0, 1.2, h); }); }, true);
    var frogTrail = new THREE.Points(ftG, new THREE.PointsMaterial({ map: frogSparkT, size: 0.05, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); frogTrail.frustumCulled = false; frogTrail.renderOrder = 9; scene.add(frogTrail);   // Sparkles orbiting each frog, and streaming behind it as it hops
    var FROGS = 5, frogs = [];
    for (var fi = 0; fi < FROGS; fi++) {
      var fm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, envMap: rEnvC, envMapIntensity: 1.6, bumpMap: bumpStub, bumpScale: 0, emissive: new THREE.Color('#000000'), transparent: true, depthWrite: false }), fseed = fi * 1.7;   // Glassy, see-through spirit skin
      fm.onBeforeCompile = function (sh) { sh.uniforms.uTime = grassTime; sh.uniforms.uSeed = { value: fseed };   // Wet skin: violet-blue back with warts and glowing spots, pale belly, an iridescent sheen
        sh.vertexShader = 'varying vec3 vFP; varying vec3 vFN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFP = position; vFN = normal;');
        sh.fragmentShader = 'uniform float uTime; uniform float uSeed; varying vec3 vFP; varying vec3 vFN;\n' +
          'float fh3(vec3 p) { vec3 q = fract(p * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n' +
          'float fn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fh3(i), fh3(i + vec3(1,0,0)), f.x), mix(fh3(i + vec3(0,1,0)), fh3(i + vec3(1,1,0)), f.x), f.y), mix(mix(fh3(i + vec3(0,0,1)), fh3(i + vec3(1,0,1)), f.x), mix(fh3(i + vec3(0,1,1)), fh3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
          sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' +
            'vec3 sp3 = vFP + uSeed; float back = smoothstep(-0.25, 0.35, normalize(vFN).y);\n' +   // Dark above, pale beneath, on the legs too
            'float sn = fn3(sp3 * 34.0), spot = smoothstep(0.74, 0.78, sn), spotRim = smoothstep(0.66, 0.74, sn) - spot;\n' +   // Tiny speckles, like a real glass frog
            'float wart = smoothstep(0.66, 0.82, fn3(sp3 * 48.0)) * back;\n' +
            'vec3 dors = mix(vec3(0.1, 0.16, 0.32), vec3(0.3, 0.12, 0.42), fn3(sp3 * 2.5)) * (0.85 + 0.3 * fn3(sp3 * 60.0));\n' +
            'vec3 belly = vec3(0.86, 0.83, 0.78) * (0.92 + 0.08 * fn3(sp3 * 40.0));\n' +
            'diffuseColor.rgb *= mix(vec3(0.9, 0.93, 1.0), vec3(0.78, 0.74, 0.98), back) * (1.0 + wart * 0.2 + spot * 0.4);\n' +   // Clear glass, faintly violet on the back
            'float fhgt = wart * 0.8 + spot * 0.3;')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = perturbNormalArb(-vViewPosition, normal, vec2(dFdx(fhgt), dFdy(fhgt)) * 0.0009, faceDirection);')   // Bumps catch the light like moulded glass   // Warty, bumpy skin
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
            'float wave = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uTime * 2.2 - vFP.x * 12.0 + uSeed), 3.0);\n' +   // A pulse of light rippling down the spots
            'totalEmissiveRadiance += mix(vec3(0.05, 0.85, 1.0), vec3(0.6, 0.2, 1.0), smoothstep(-0.4, 0.4, vFP.x)) * spot * back * wave * 2.2;\n' +
            'float ff = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); float fi2 = fract(ff * 1.2 + uTime * 0.05 + uSeed);\n' +
            'totalEmissiveRadiance += mix(vec3(0.5, 0.15, 0.9), vec3(0.1, 0.75, 0.75), 0.5 - 0.5 * cos(fi2 * 6.2832)) * pow(ff, 2.2) * 0.5;')
          .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'float fz2 = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.5); gl_FragColor = vec4( outgoingLight, 0.17 + 0.62 * fz2 + spot * 0.18 + wart * 0.06 );'); };   // Clear in the middle, misty at the edges
      var fg = new THREE.Group(), body = new THREE.Group(); fg.add(body);
      var skinM = new THREE.Mesh(frogSkinG, fm); skinM.renderOrder = 8; body.add(skinM);
      var skinDepth = new THREE.Mesh(frogSkinG, new THREE.MeshBasicMaterial({ colorWrite: false })); skinDepth.renderOrder = 7.5; body.add(skinDepth);   // Only the outer skin shows, not the joints inside it
      var gut = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ color: '#d9cfe0', roughness: 0.6, transparent: true, opacity: 0.55 })); gut.scale.set(0.2, 0.07, 0.13); gut.position.set(-0.08, 0.17, 0); gut.material.opacity = 0.35; body.add(gut);   // Pale organs seen through the belly
      var spine = new THREE.Mesh(frogSpineG, new THREE.MeshBasicMaterial({ color: '#9ff4ff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); spine.renderOrder = 7; body.add(spine);   // A glowing spirit-spine inside
      var heart = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), new THREE.MeshPhysicalMaterial({ color: '#ff6fb8', emissive: new THREE.Color('#ff4fa6'), emissiveIntensity: 0.8, roughness: 0.2, clearcoat: 1, transparent: true, opacity: 0.85 })); heart.scale.set(1, 0.85, 0.9); heart.position.set(0.12, 0.25, 0); body.add(heart);   // And a beating heart of light
      var heartGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#ff8fe0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); heartGlow.position.copy(heart.position); heartGlow.scale.set(0.7, 0.7, 1); body.add(heartGlow);
      var aura2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#9ff0ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); aura2.position.set(0, 0.3, 0); aura2.scale.set(2.6, 2.6, 1); fg.add(aura2);
      body.add(new THREE.Mesh(frogDarkG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, transparent: true, opacity: 0.35, depthWrite: false })));   // Faint mouth line and nostrils
      var padM = new THREE.MeshStandardMaterial({ color: '#d8fbff', emissive: new THREE.Color('#7ff0ff'), emissiveIntensity: 0.8, roughness: 0.2, transparent: true, opacity: 0.6 }); body.add(new THREE.Mesh(frogPadG, padM));   // Glowing toe pads
      body.add(new THREE.Mesh(frogWebG, new THREE.MeshStandardMaterial({ color: '#b9a6ff', emissive: new THREE.Color('#6fd8ff'), emissiveIntensity: 0.35, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })));
      var frill = new THREE.Mesh(frogFrillG, new THREE.MeshBasicMaterial({ map: frillT, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); frill.renderOrder = 7; body.add(frill);
      var eyes = new THREE.Group(); body.add(eyes);
      [-1, 1].forEach(function (sd) { var ec = new THREE.Vector3(0.31, 0.44, 0.19 * sd), en = new THREE.Vector3(0.3, 0.35, 0.88 * sd).normalize();
        var ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), new THREE.MeshStandardMaterial({ color: '#c9b28a', roughness: 0.2, transparent: true, opacity: 0.25, depthWrite: false })); ball.position.copy(ec); eyes.add(ball);
        var irisG = new THREE.SphereGeometry(0.0855, 48, 24, 0, Math.PI * 2, 0, 1.25), igp = irisG.attributes.position, igu = irisG.attributes.uv; for (var iv = 0; iv < igp.count; iv++) igu.setXY(iv, 0.5 + igp.getX(iv) / 0.162, 0.5 + igp.getZ(iv) / 0.162);   // Pupil centred on the front
        var iris = new THREE.Mesh(irisG, new THREE.MeshStandardMaterial({ map: irisT, emissive: new THREE.Color('#ffd37a'), emissiveMap: irisT, emissiveIntensity: 0.3, roughness: 0.15, transparent: true, opacity: 0.9, depthWrite: false }));   // See-through eyes
        iris.position.copy(ec); iris.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), en); eyes.add(iris);
        var cornea = new THREE.Mesh(new THREE.SphereGeometry(0.089, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, clearcoat: 1, transparent: true, opacity: 0.12, depthWrite: false })); cornea.position.copy(ec); eyes.add(cornea); });   // A clear glossy cornea over each eye
      var sac = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#ffe0f4', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.22, depthWrite: false, emissive: new THREE.Color('#ff8fd8'), emissiveIntensity: 0.6 })); sac.position.set(0.44, 0.15, 0); body.add(sac);   // Throat pouch
      fg.scale.setScalar(0.09 + fr() * 0.03); scene.add(fg);
      var ripple = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#9ff4ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); ripple.renderOrder = 6; scene.add(ripple);   // A ring of light where it lands
      frogs.push({ heart: heart, heartGlow: heartGlow, aura: aura2, spine: spine, g: fg, body: body, eyes: eyes, sac: sac, padM: padM, frill: frill, ripple: ripple, pad: pads[(fi * 13 + 4) % pads.length], from: null, hop: -1, next: 2 + fr() * 6, yaw: fr() * 6.28, puff: fr() * 6.28, land: -9, blink: fr() * 5 });
    }
    function padTop(p, t) { return new THREE.Vector3(p.x + Math.sin(t * 0.1 + p.ph) * 0.05 - p.s * 0.25, WY + 0.012 + p.s * 0.014 + Math.sin(t * 0.8 + p.ph) * 0.006, p.z + Math.cos(t * 0.12 + p.ph) * 0.05); }
    // Starlit dock
    var dockMagic = (function () {
      var glintT = paint(64, 64, function (g, w) { var c = w / 2, gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.08, 'rgba(225,232,255,.9)'); gr.addColorStop(0.25, 'rgba(170,190,255,.25)'); gr.addColorStop(1, 'rgba(150,170,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w);
        [[0, c, w, c, 0.9], [c, 0, c, w, 0.9], [8, 8, w - 8, w - 8, 0.35], [w - 8, 8, 8, w - 8, 0.35]].forEach(function (a) { var lg = g.createLinearGradient(a[0], a[1], a[2], a[3]); lg.addColorStop(0, 'rgba(230,235,255,0)'); lg.addColorStop(0.5, 'rgba(240,244,255,' + a[4] + ')'); lg.addColorStop(1, 'rgba(230,235,255,0)'); g.strokeStyle = lg; g.lineWidth = 1.3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(a[2], a[3]); g.stroke(); }); }, true);
      var lunar = function (NC) { NC = NC || 170; return paint(512, 512, function (g, w) { var mr = rand(44); g.fillStyle = '#c9ccd3'; g.fillRect(0, 0, w, w);
        for (var m = 0; m < 7; m++) { var mx = mr() * w, my = mr() * w; for (var e = 0; e < 9; e++) { var ex = mx + (mr() - 0.5) * 110, ey = my + (mr() - 0.5) * 90, es = 25 + mr() * 45, mg = g.createRadialGradient(ex, ey, 0, ex, ey, es); mg.addColorStop(0, 'rgba(78,82,96,.32)'); mg.addColorStop(0.7, 'rgba(78,82,96,.18)'); mg.addColorStop(1, 'rgba(78,82,96,0)'); g.fillStyle = mg; g.fillRect(ex - es, ey - es, es * 2, es * 2); } }
        for (var n = 0; n < 9000; n++) { g.fillStyle = 'rgba(' + (mr() < 0.5 ? '60,62,70' : '235,236,240') + ',' + (0.05 + mr() * 0.12) + ')'; g.fillRect(mr() * w, mr() * w, 1, 1); }
        for (var c = 0; c < NC; c++) { var cx = mr() * w, cy = mr() * w, cr = 1.5 + Math.pow(mr(), 4) * 26, fl = g.createRadialGradient(cx + cr * 0.2, cy + cr * 0.2, 0, cx, cy, cr); fl.addColorStop(0, 'rgba(70,72,82,.45)'); fl.addColorStop(0.8, 'rgba(95,98,108,.35)'); fl.addColorStop(1, 'rgba(95,98,108,0)'); g.fillStyle = fl; g.beginPath(); g.arc(cx, cy, cr, 0, 6.29); g.fill();
          g.lineWidth = Math.max(0.6, cr * 0.18); g.strokeStyle = 'rgba(250,250,252,.55)'; g.beginPath(); g.arc(cx, cy, cr, 3.3, 5.6); g.stroke(); g.strokeStyle = 'rgba(40,42,50,.4)'; g.beginPath(); g.arc(cx, cy, cr * 0.92, 0.2, 2.6); g.stroke();
          if (cr > 12) { for (var ry = 0; ry < 22; ry++) { var ra = mr() * 6.283, rl = cr * (2 + mr() * 5); g.strokeStyle = 'rgba(245,246,250,' + (0.05 + mr() * 0.1) + ')'; g.lineWidth = 1 + mr() * 2; g.beginPath(); g.moveTo(cx + Math.cos(ra) * cr, cy + Math.sin(ra) * cr); g.lineTo(cx + Math.cos(ra) * rl, cy + Math.sin(ra) * rl); g.stroke(); } } }
      }, true); };
      var dSilverT = paint(256, 256, function (c, w, h) { var sr = rand(909); c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, w, h); for (var i = 0; i < 900; i++) { var x = sr() * w, y = sr() * h, l = 4 + sr() * 30, a = (sr() - 0.5) * 0.6 + (i % 3 ? 0 : Math.PI / 2); c.strokeStyle = 'rgba(' + (sr() < 0.5 ? '40,40,40' : '200,200,200') + ',' + (0.15 + sr() * 0.3) + ')'; c.lineWidth = 0.4 + sr() * 0.6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
        for (var j = 0; j < 40; j++) { var x2 = sr() * w, y2 = sr() * h, r2 = 6 + sr() * 20, rg = c.createRadialGradient(x2, y2, 0, x2, y2, r2); rg.addColorStop(0, 'rgba(160,160,160,.35)'); rg.addColorStop(1, 'rgba(160,160,160,0)'); c.fillStyle = rg; c.fillRect(x2 - r2, y2 - r2, r2 * 2, r2 * 2); } }, false);
      dSilverT.wrapS = dSilverT.wrapT = THREE.RepeatWrapping;
      var metalEnv = new THREE.CubeTexture(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(function (f, n) { var S2 = 256, c = document.createElement('canvas'); c.width = c.height = S2; var x = c.getContext('2d'), er = rand(700 + n);
        if (f === 'py') { var sg = x.createRadialGradient(S2 / 2, S2 / 2, 0, S2 / 2, S2 / 2, S2 * 0.7); sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#f2c9cf'); x.fillStyle = sg; x.fillRect(0, 0, S2, S2); }
        else if (f === 'ny') { x.fillStyle = '#1c1d26'; x.fillRect(0, 0, S2, S2); for (var w = 0; w < 40; w++) { x.fillStyle = 'rgba(255,230,240,' + (er() * 0.25) + ')'; x.fillRect(er() * S2, er() * S2, 8 + er() * 40, 1.5); } }
        else { var gr = x.createLinearGradient(0, 0, 0, S2); gr.addColorStop(0, '#f1b9c3'); gr.addColorStop(0.42, '#fff4f0'); gr.addColorStop(0.5, '#fbe4dc'); gr.addColorStop(0.5, '#2c3320'); gr.addColorStop(0.58, '#3d4a2a'); gr.addColorStop(0.6, '#4a4048'); gr.addColorStop(1, '#16171f'); x.fillStyle = gr; x.fillRect(0, 0, S2, S2);
          x.fillStyle = '#26301d'; x.beginPath(); x.moveTo(0, S2 * 0.5); for (var tx = 0; tx <= S2; tx += 4) x.lineTo(tx, S2 * 0.5 - (Math.sin(tx * 0.07 + n) * 7 + Math.sin(tx * 0.19 + n * 2) * 4 + 12) * (0.7 + er() * 0.5)); x.lineTo(S2, S2 * 0.5); x.fill();
          if (n === 0) { var sn = x.createRadialGradient(S2 * 0.3, S2 * 0.25, 0, S2 * 0.3, S2 * 0.25, 40); sn.addColorStop(0, 'rgba(255,255,255,1)'); sn.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sn; x.fillRect(0, 0, S2, S2); } }
        return c; })); metalEnv.encoding = THREE.sRGBEncoding; metalEnv.needsUpdate = true;
      var realSilver = function (glow) { return new THREE.MeshStandardMaterial({ color: '#d9dce3', metalness: 1, roughness: 0.16, roughnessMap: dSilverT, bumpMap: dSilverT, bumpScale: 0.0003, envMap: metalEnv, envMapIntensity: 1.25, emissive: new THREE.Color('#4f63b8'), emissiveIntensity: glow }); };
      var facetGeo = function (tris) { var P = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), cc = new THREE.Vector3();
        tris.forEach(function (t) { e1.subVectors(t[1], t[0]); e2.subVectors(t[2], t[0]); nn.crossVectors(e1, e2); cc.copy(t[0]).add(t[1]).add(t[2]); var o = nn.dot(cc) < 0 ? [t[0], t[2], t[1]] : t; o.forEach(function (v) { P.push(v.x, v.y, v.z); }); });
        var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; };
      var starG = (function () { var T = [], V = function (x, y, z) { return new THREE.Vector3(x, y, z); }, R0 = 0.0105, H = 0.0085, G = 0.0012;
        for (var k = 0; k < 8; k++) { var a = k / 8 * 6.283 + Math.PI / 2, rt = k % 2 ? 0.048 : 0.075, a1 = a - Math.PI / 8, a2 = a + Math.PI / 8, P = function (ang, r, z) { return V(Math.cos(ang) * r, Math.sin(ang) * r, z); };
          [1, -1].forEach(function (f) { var b1 = P(a1, R0, f * G), b2 = P(a2, R0, f * G), r0 = P(a, R0, f * H), rm = P(a, (R0 + rt) * 0.42, f * H * 0.62), t = P(a, rt, 0), e1 = b1.clone().lerp(t, 0.45), e2 = b2.clone().lerp(t, 0.45), m1 = P(a - Math.PI / 16, R0 * 1.02, f * H * 0.6), m2 = P(a + Math.PI / 16, R0 * 1.02, f * H * 0.6);
            T.push([b1, m1, e1], [m1, rm, e1], [m1, r0, rm], [r0, m2, rm], [m2, e2, rm], [m2, b2, e2], [e1, rm, t], [rm, e2, t]); });
          var u1 = P(a1, R0, G), l1 = P(a1, R0, -G), u2 = P(a2, R0, G), l2 = P(a2, R0, -G), tu = P(a, rt, 0);
          T.push([u1, tu, l1], [l2, tu, u2]); }
        return facetGeo(T); })();
      var fireGLSL = 'vec3 fn = normalize(normal), fv = normalize(vViewPosition); float fh = fract(dot(fn, vec3(3.1, 5.7, 2.3)) * 1.7 + dot(fv, vec3(1.3, 2.1, 0.7))); vec3 fire = (0.5 + 0.5 * cos(6.283 * (fh + vec3(0.0, 0.33, 0.67)))) * pow(fract(dot(fn, vec3(7.1, 3.3, 5.9)) * 2.0 + fv.x * 1.5), 7.0); float spark = pow(max(0.0, dot(reflect(-fv, fn), normalize(vec3(0.3, 0.8, 0.5)))), 60.0);\n';
      var starM = new THREE.MeshPhysicalMaterial({ color: '#dfe6f4', emissive: new THREE.Color('#5d78ff'), emissiveIntensity: 0.3, roughness: 0, metalness: 0, clearcoat: 1, clearcoatRoughness: 0, reflectivity: 1, envMap: metalEnv, envMapIntensity: 2.6, flatShading: true, transparent: true, opacity: 0.5, depthWrite: false });
      starM.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', fireGLSL + 'float fr7 = pow(1.0 - abs(dot(fn, fv)), 2.0); gl_FragColor = vec4( outgoingLight * (1.0 + fr7 * 0.6) + fire * 0.55 + spark * 1.5, min(1.0, diffuseColor.a + fr7 * 0.55 + spark) );'); };
      var turnT = paint(64, 512, function (g, w, h) { var tr = rand(515); g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, w, h); for (var y = 0; y < h; y += 1) { var v = 140 + (tr() - 0.5) * 60 + Math.sin(y * 0.9) * 18; g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.fillRect(0, y, w, 1); }
        for (var k = 0; k < 40; k++) { var ty = tr() * h, tg = g.createLinearGradient(0, ty - 12, 0, ty + 12); tg.addColorStop(0, 'rgba(60,58,66,0)'); tg.addColorStop(0.5, 'rgba(60,58,66,.45)'); tg.addColorStop(1, 'rgba(60,58,66,0)'); g.fillStyle = tg; g.fillRect(0, ty - 12, w, 24); } }, false);
      var finialM = realSilver(0.03); finialM.color.set('#c3c6ce'); finialM.envMapIntensity = 0.95; finialM.roughness = 0.34; finialM.roughnessMap = turnT; finialM.bumpMap = turnT; finialM.bumpScale = 0.0003; finialM.map = turnT;
      var V2 = function (q) { return new THREE.Vector2(q[0], q[1]); }, petals = [], pearls2 = [], gems2 = [], cradle = [], cupG = new THREE.LatheGeometry([[0, 0], [0.056, 0], [0.058, 0.004], [0.054, 0.007], [0.05, 0.008], [0.05, 0.011], [0.042, 0.013], [0.03, 0.016], [0.024, 0.02], [0.022, 0.024], [0.03, 0.027], [0.03, 0.031], [0.022, 0.034], [0.02, 0.038], [0.016, 0.041], [0.013, 0.044], [0.0155, 0.047], [0.0135, 0.05], [0.008, 0.053], [0.004, 0.058], [0.0015, 0.062], [0, 0.063]].map(V2), 192); (function (q) { for (var k = 0; k < q.count; k++) { var x = q.getX(k), y = q.getY(k), z = q.getZ(k), a = Math.atan2(z, x), r = Math.hypot(x, z), f = y > 0.026 && y < 0.0548 ? 1 + 0.07 * Math.pow(Math.abs(Math.cos(a * 12)), 0.6) * Math.sin(Math.min(1, (y - 0.026) / 0.028) * Math.PI) : y > 0.0005 && y < 0.012 ? 1 + 0.025 * Math.cos(a * 32) : 1; q.setX(k, x * f); q.setZ(k, z * f); } })(cupG.attributes.position); cupG.computeVertexNormals();
      var petalG = (function () { var sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.014, 0.008, 0.016, 0.03, 0, 0.046); sh.bezierCurveTo(-0.016, 0.03, -0.014, 0.008, 0, 0); var g = new THREE.ShapeGeometry(sh, 16), q = g.attributes.position;
        for (var k = 0; k < q.count; k++) { var x = q.getX(k), y = q.getY(k); q.setZ(k, x * x * 9 + y * y * 6 - Math.exp(-x * x * 40000) * 0.0012); } g.computeVertexNormals(); return g; })();
      postTops.forEach(function (p) { var sc3 = p.y > DY + 0.3 ? 1.4 : 1, base = new THREE.Vector3(p.x, p.y, p.z), S3 = new THREE.Vector3(sc3, sc3, sc3); cradle.push([cupG, new THREE.Matrix4().compose(base, new THREE.Quaternion(), S3)]);
        for (var lf = 0; lf < 8; lf++) { var lfa = lf / 8 * 6.283 + 0.39, lfp = new THREE.Vector3(base.x + Math.cos(lfa) * 0.06 * sc3, base.y + 0.001, base.z + Math.sin(lfa) * 0.06 * sc3), lfq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -lfa + Math.PI / 2, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.45, 0, 0))); cradle.push([petalG, new THREE.Matrix4().compose(lfp, lfq, new THREE.Vector3(0.45 * sc3, 0.4 * sc3, 0.45 * sc3))]); }
        [[0.055, 0.0045, 40, 0.0011], [0.03, 0.029, 22, 0.0009], [0.025, 0.018, 18, 0.0008]].forEach(function (bd) { for (var b = 0; b < bd[2]; b++) { var ba = b / bd[2] * 6.283; cradle.push([new THREE.SphereGeometry(bd[3] * sc3, 6, 4), new THREE.Matrix4().makeTranslation(base.x + Math.cos(ba) * bd[0] * sc3, base.y + bd[1] * sc3, base.z + Math.sin(ba) * bd[0] * sc3)]); } });
        for (var sb = 0; sb < 4; sb++) { var sa = sb / 4 * 6.283 + 0.785, ca = Math.cos(sa), sn = Math.sin(sa), sp = [], at = function (r, y) { return base.clone().add(new THREE.Vector3(ca * r * sc3, y * sc3, sn * r * sc3)); };
          [[0.031, 0.0272], [0.037, 0.0305], [0.038, 0.036], [0.031, 0.0415], [0.021, 0.045], [0.0152, 0.0465]].forEach(function (q) { sp.push(at(q[0], q[1])); });
          var e0 = sp[0], e1 = sp[sp.length - 1]; cradle.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp), 40, 0.0014 * sc3, 6, false), new THREE.Matrix4()], [new THREE.SphereGeometry(0.0019 * sc3, 10, 8), new THREE.Matrix4().makeTranslation(e0.x, e0.y, e0.z)], [new THREE.SphereGeometry(0.0019 * sc3, 10, 8), new THREE.Matrix4().makeTranslation(e1.x, e1.y, e1.z)]); }
        });
      var crowns = postTops.map(function (p, i) { var m = new THREE.Mesh(starG, starM), tall = p.y > DY + 0.3; m.position.copy(p).setY(p.y + (tall ? 0.1 : 0.08)); m.scale.setScalar(tall ? 1.6 : 1); scene.add(m);
        var gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintT, color: '#cdd8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gl.position.copy(m.position); gl.scale.setScalar(tall ? 0.7 : 0.45); gl.renderOrder = 9; scene.add(gl);
        return { m: m, gl: gl, y: m.position.y, ph: i * 1.7, s: tall ? 0.7 : 0.45 }; });
      var pool = []; for (var pi = 0; pi < 7; pi++) { var pm = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: lampGlowTex, color: '#4a6dff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        pm.rotation.x = -Math.PI / 2; pm.rotation.z = yawD; pm.scale.set(2.2, 3.2, 1); pm.position.copy(dAt(DL * (pi + 0.5) / 7, 0, WY + 0.006)); pm.renderOrder = 6; scene.add(pm); pool.push(pm); }
      var DN = 220, dr = rand(808), dust = [], dG = new THREE.BufferGeometry(); dG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DN * 3), 3)); dG.setAttribute('color', new THREE.BufferAttribute(new Float32Array(DN * 3), 3));
      for (var d = 0; d < DN; d++) dust.push({ al: -0.3 + dr() * (DL + 0.2), ac: (dr() - 0.5) * DW, off: dr(), sp: 0.04 + dr() * 0.06, sw: dr() * 6.28, hue: dr() });
      var dPts = new THREE.Points(dG, new THREE.PointsMaterial({ map: glintT, size: 0.07, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); dPts.frustumCulled = false; dPts.renderOrder = 9; scene.add(dPts);
      var gapM = new THREE.MeshBasicMaterial({ color: '#6f7cff', side: THREE.DoubleSide }), gap = new THREE.Mesh(new THREE.PlaneGeometry(DL + 0.3, DW - 0.06), gapM);
      gap.rotation.set(-Math.PI / 2, 0, yawD); gap.position.copy(dAt(DL / 2 - 0.2, 0, DY - 0.022)); scene.add(gap);
      var runeT = paint(512, 256, function (g, w, h) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); var rr = rand(321);
        g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round';
        for (var band = 0; band < 2; band++) for (var k = 0; k < 11; k++) { var x = (k / 11 + band * 0.5) * w, y = (k / 11) * h + band * h * 0.5, cx = x % w, cy = (y % h), kind = Math.floor(rr() * 6), sz = 13 + rr() * 5;
          g.globalAlpha = 1; g.lineWidth = 2.6; g.beginPath();
          if (kind === 0) { for (var a = 0; a < 8; a++) { var r1 = a % 2 ? sz * 0.3 : sz, an = a / 8 * 6.283; if (a) g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); else g.moveTo(cx + r1, cy); } g.closePath(); g.fill(); }
          else if (kind === 1) { g.arc(cx, cy, sz, 0.5, 5.8); g.arc(cx + sz * 0.45, cy, sz * 0.8, 5.5, 0.8, true); g.fill(); }
          else if (kind === 2) { g.arc(cx, cy, sz * 0.6, 0, 6.29); g.stroke(); g.beginPath(); g.ellipse(cx, cy, sz * 1.2, sz * 0.35, -0.4, 0, 6.29); g.stroke(); }
          else if (kind === 3) { var pts = [[0, -1], [0.7, -0.2], [0.3, 0.8], [-0.6, 0.5], [-0.9, -0.4]]; pts.forEach(function (q, n) { if (n) g.lineTo(cx + q[0] * sz, cy + q[1] * sz); else g.moveTo(cx + q[0] * sz, cy + q[1] * sz); }); g.stroke(); pts.forEach(function (q) { g.beginPath(); g.arc(cx + q[0] * sz, cy + q[1] * sz, 2, 0, 6.29); g.fill(); }); }
          else if (kind === 4) { g.arc(cx, cy, sz * 0.8, 0, 6.29); g.stroke(); g.beginPath(); g.arc(cx, cy, 2.4, 0, 6.29); g.fill(); for (var a2 = 0; a2 < 4; a2++) { var an2 = a2 * 1.571; g.beginPath(); g.moveTo(cx + Math.cos(an2) * sz, cy + Math.sin(an2) * sz); g.lineTo(cx + Math.cos(an2) * sz * 1.4, cy + Math.sin(an2) * sz * 1.4); g.stroke(); } }
          else { g.moveTo(cx - sz, cy); g.lineTo(cx + sz, cy); g.moveTo(cx, cy - sz); g.lineTo(cx, cy + sz); g.stroke(); g.beginPath(); g.arc(cx, cy, sz * 0.35, 0, 6.29); g.fill(); }
          g.globalAlpha = 0.35; g.lineWidth = 0.8; g.beginPath(); g.moveTo(cx + sz * 1.6, cy + sz * 0.3); g.lineTo(cx + w / 11 - sz * 1.6, cy + h / 11 - sz * 0.3); g.stroke();
          for (var d = 0; d < 3; d++) { g.globalAlpha = 0.6; g.beginPath(); g.arc(cx + (rr() - 0.5) * 30, cy + (rr() - 0.5) * 30, 0.9, 0, 6.29); g.fill(); } }
        g.globalAlpha = 1; });
      runeT.wrapS = runeT.wrapT = THREE.RepeatWrapping;
      var glyphM = new THREE.MeshBasicMaterial({ map: runeT, color: '#b9c7ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), runeParts = [];
      postTops.forEach(function (p, i) { var y0 = WY + 0.04, y1 = p.y - 0.05, hh = y1 - y0, cg = new THREE.CylinderGeometry(0.136, 0.143, hh, 40, 1, true), uv = cg.attributes.uv; for (var k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) + i * 0.37, uv.getY(k) * hh * 2.2);
        runeParts.push([cg, new THREE.Matrix4().makeTranslation(p.x, y0 + hh / 2, p.z)]); });
      var runes = new THREE.Mesh(merge(runeParts), glyphM); runes.renderOrder = 8; scene.add(runes);
      var ringM = realSilver(0.08), moonG = (function () { var T = [], R = 0.011, V = function (a, r, y) { return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); }, A = 6.283 / 8, tab = [], bz = [], gu = [], gl = [], pv = [];
          for (var k = 0; k < 8; k++) { tab.push(V((k + 0.5) * A, R * 0.55, R * 0.4)); bz.push(V(k * A, R * 0.8, R * 0.25)); pv.push(V(k * A, R * 0.5, -R * 0.55)); }
          for (var k2 = 0; k2 < 16; k2++) { gu.push(V(k2 * A / 2, R, R * 0.04)); gl.push(V(k2 * A / 2, R, -R * 0.04)); }
          var top = new THREE.Vector3(0, R * 0.4, 0), cul = new THREE.Vector3(0, -R * 0.98, 0);
          for (var k3 = 0; k3 < 8; k3++) { var n = (k3 + 1) % 8, t0 = tab[(k3 + 7) % 8], t1 = tab[k3], b0 = bz[k3], b1 = bz[n], g0 = gu[2 * k3], g1 = gu[2 * k3 + 1], g2 = gu[(2 * k3 + 2) % 16], l0 = gl[2 * k3], l1 = gl[2 * k3 + 1], l2 = gl[(2 * k3 + 2) % 16], p0 = pv[k3], p1 = pv[n];
            T.push([top, t0, t1], [t0, b0, t1], [t1, b0, b1], [b0, g0, g1], [b0, g1, b1], [b1, g1, g2], [g0, l0, l1], [g0, l1, g1], [g1, l1, l2], [g1, l2, g2], [l0, p0, l1], [l1, p0, p1], [l1, p1, l2], [p0, cul, p1]); }
          return facetGeo(T); })(), gemMs = [['#1d3cc4', '#0d1f80', 0.92], ['#7b2fc2', '#4a1488', 0.9], ['#e8ecf6', '#8fb4ff', 0.75]].map(function (c, n) { var m = new THREE.MeshPhysicalMaterial({ color: c[0], emissive: new THREE.Color(c[1]), emissiveIntensity: 0.35, roughness: 0, clearcoat: 1, clearcoatRoughness: 0, envMap: metalEnv, envMapIntensity: 1.5, flatShading: true, transparent: true, opacity: c[2] });
        m.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', fireGLSL + 'float fr8 = 1.0 - abs(dot(fn, fv)); vec3 gc = outgoingLight * (0.75 + 0.6 * pow(fr8, 1.5))' + (n === 2 ? ' + vec3(0.25, 0.45, 0.9) * pow(1.0 - fr8, 3.0) * 0.6' : '') + '; gc += fire * 0.35 + spark * 1.4; gl_FragColor = vec4( gc, min(1.0, diffuseColor.a + fr8 * 0.3 + spark) );'); }; return m; });
      crowns.forEach(function (c, i) { var sz = c.s / 0.45, piv = new THREE.Group(); piv.position.copy(c.m.position); piv.rotation.set(0.5 + (i % 3) * 0.2, i, 0.3); scene.add(piv);
        var rgP = [[new THREE.TorusGeometry(0.075 * sz, 0.0012 * sz, 8, 96), new THREE.Matrix4()]].concat([0, Math.PI].map(function (ph) { var rp6 = []; for (var q = 0; q <= 720; q++) { var a = q / 720 * 6.283, tw = a * 60 + ph; rp6.push(new THREE.Vector3(Math.cos(a) * (0.075 + Math.cos(tw) * 0.0017) * sz, Math.sin(a) * (0.075 + Math.cos(tw) * 0.0017) * sz, Math.sin(tw) * 0.0017 * sz)); } return [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp6, true), 1440, 0.0009 * sz, 5, true), new THREE.Matrix4()]; })); rgP.push([new THREE.TorusGeometry(0.068 * sz, 0.0009 * sz, 6, 64), new THREE.Matrix4()]);
        for (var rb = 0; rb < 24; rb++) { var rba = rb / 24 * 6.283; if (rb % 6 === 0) rgP.push([new THREE.SphereGeometry(0.0032 * sz, 10, 8), new THREE.Matrix4().makeTranslation(Math.cos(rba) * 0.0715 * sz, Math.sin(rba) * 0.0715 * sz, 0)]); }
        rgP.push([new THREE.RingGeometry(0.0715 * sz, 0.0785 * sz, 96), new THREE.Matrix4().makeTranslation(0, 0, 0.0012 * sz)]);
        for (var tk = 0; tk < 72; tk++) { var ta = tk / 72 * 6.283, tl = (tk % 6 ? 0.0028 : 0.0052) * sz; rgP.push([new THREE.BoxGeometry(tl, 0.0005 * sz, 0.0008 * sz), new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(ta) * (0.0785 * sz - tl / 2), Math.sin(ta) * (0.0785 * sz - tl / 2), 0.0016 * sz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ta), new THREE.Vector3(1, 1, 1))]); }
        for (var zs = 0; zs < 12; zs++) { var za2 = (zs + 0.5) / 12 * 6.283; rgP.push([new THREE.OctahedronGeometry(0.0012 * sz, 0), new THREE.Matrix4().makeTranslation(Math.cos(za2) * 0.0738 * sz, Math.sin(za2) * 0.0738 * sz, 0.0018 * sz)]); }
        var ring = new THREE.Mesh(merge(rgP), ringM); ring.rotation.x = Math.PI / 2; piv.add(ring); var r2p = [0, Math.PI].map(function (ph) { var rp7 = []; for (var q = 0; q <= 640; q++) { var a = q / 640 * 6.283, tw = a * 54 + ph; rp7.push(new THREE.Vector3(Math.cos(a) * (0.068 + Math.cos(tw) * 0.0014) * sz, Math.sin(a) * (0.068 + Math.cos(tw) * 0.0014) * sz, Math.sin(tw) * 0.0014 * sz)); } return [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp7, true), 1280, 0.0008 * sz, 5, true), new THREE.Matrix4()]; }).concat([[new THREE.TorusGeometry(0.0645 * sz, 0.0007 * sz, 6, 96), new THREE.Matrix4()]]); for (var t2k = 0; t2k < 36; t2k++) { var t2a = t2k / 36 * 6.283, t2l = (t2k % 3 ? 0.0022 : 0.004) * sz; r2p.push([new THREE.BoxGeometry(t2l, 0.0005 * sz, 0.0006 * sz), new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(t2a) * (0.0665 * sz), Math.sin(t2a) * (0.0665 * sz), 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), t2a), new THREE.Vector3(1, 1, 1))]); } var ring2 = new THREE.Mesh(merge(r2p), ringM); ring2.rotation.y = Math.PI / 2; piv.add(ring2); var axP = []; [0, Math.PI].forEach(function (ph) { var ap = []; for (var q = 0; q <= 120; q++) { var f = q / 120, an = ph + f * 6.283 * 14; ap.push(new THREE.Vector3(Math.cos(an) * 0.0011 * sz, (f - 0.5) * 0.15 * sz, Math.sin(an) * 0.0011 * sz)); } axP.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ap), 240, 0.0009 * sz, 5, false), new THREE.Matrix4()]); });
        [-1, 1].forEach(function (e) { var kg3 = new THREE.LatheGeometry([[0, 0], [0.0024, 0], [0.0026, 0.0008], [0.0016, 0.0016], [0.0034, 0.003], [0.0036, 0.0046], [0.0024, 0.006], [0.001, 0.0072], [0, 0.0084]].map(function (q) { return new THREE.Vector2(q[0] * sz, q[1] * sz); }), 20); axP.push([kg3, new THREE.Matrix4().compose(new THREE.Vector3(0, e * 0.074 * sz, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), e > 0 ? 0 : Math.PI), new THREE.Vector3(1, 1, 1))]); });
        piv.add(new THREE.Mesh(merge(axP), ringM));
        c.moons = []; for (var mo = 0; mo < 3; mo++) { var mm = new THREE.Mesh(moonG, gemMs[mo]); var bzP = [[new THREE.TorusGeometry(0.0118, 0.0007, 6, 40), new THREE.Matrix4()]]; for (var mgb = 0; mgb < 28; mgb++) { var mga2 = mgb / 28 * 6.283; bzP.push([new THREE.SphereGeometry(0.00055, 5, 4), new THREE.Matrix4().makeTranslation(Math.cos(mga2) * 0.0126, Math.sin(mga2) * 0.0126, 0)]); } var bz = new THREE.Mesh(merge(bzP), ringM); for (var cl = 0; cl < 4; cl++) { var cla = cl / 4 * 6.283 + 0.785, claw = new THREE.Mesh(new THREE.ConeGeometry(0.0012, 0.0048, 6), ringM); claw.position.set(Math.cos(cla) * 0.0098, 0.0022, Math.sin(cla) * 0.0098); claw.rotation.set(-Math.sin(cla) * 0.7, 0, Math.cos(cla) * 0.7); mm.add(claw); } bz.rotation.x = Math.PI / 2; mm.add(bz); mm.scale.setScalar(sz * (0.7 + mo * 0.25)); piv.add(mm); c.moons.push([mm, mo * 2.09, 0.075 * sz]); } c.piv = piv; });
      var orbT = lunar(), orbM = new THREE.MeshStandardMaterial({ map: orbT, bumpMap: orbT, bumpScale: 0.002, emissive: new THREE.Color('#aab6dd'), emissiveMap: orbT, emissiveIntensity: 0.5, roughness: 0.9 });
      var moonBall = function (seed, R) { var g = new THREE.SphereGeometry(R, 128, 96), q = g.attributes.position, cr = rand(seed), cs = [], col = [], v = new THREE.Vector3();
        for (var c = 0; c < 320; c++) { var u = cr() * 2 - 1, th = cr() * 6.283, sq = Math.sqrt(1 - u * u); cs.push([new THREE.Vector3(sq * Math.cos(th), u, sq * Math.sin(th)), 0.025 + Math.pow(cr(), 6) * 0.35, 0.5 + cr() * 0.6]); }
        var seas = []; for (var m = 0; m < 6; m++) { var u2 = cr() * 1.4 - 0.7, t2 = cr() * 6.283, s2 = Math.sqrt(1 - u2 * u2); seas.push([new THREE.Vector3(s2 * Math.cos(t2), u2, s2 * Math.sin(t2)), 0.45 + cr() * 0.45]); }
        for (var i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i).normalize(); var dz = 0, ray = 0, sea = 0;
          cs.forEach(function (c) { var d = Math.acos(Math.min(1, v.dot(c[0]))) / c[1]; if (d < 1.4) dz += c[2] * (d < 1 ? -(1 - d * d) * 0.022 + Math.pow(d, 8) * 0.012 : 0.012 * (1.4 - d) / 0.4); if (c[1] > 0.25 && d < 4) ray += Math.max(0, Math.sin(Math.atan2(v.y - c[0].y, v.x - c[0].x) * 9 + c[2] * 10)) * Math.max(0, 1 - d / 4) * 0.2; });
          seas.forEach(function (m) { sea = Math.max(sea, 1 - Math.acos(Math.min(1, v.dot(m[0]))) / m[1]); });
          dz += Math.sin(v.x * 41 + v.y * 23) * Math.sin(v.z * 37 - v.y * 19) * 0.002; q.setXYZ(i, v.x * R * (1 + dz), v.y * R * (1 + dz), v.z * R * (1 + dz));
          var b = Math.max(0.4, Math.min(1.15, 0.95 + dz * 6 - Math.min(1, Math.max(0, sea) * 1.8) * 0.48 + ray)); col.push(b, b * 0.99, b * 1.02); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; };
      var ballM = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#80838a', roughness: 0.95, emissive: new THREE.Color('#8f9cc8'), emissiveIntensity: 0.05 });
      var orbs = [0.18, 0.4, 0.62, 0.84].map(function (f, i) { var o = new THREE.Mesh(moonBall(900 + i * 17, 0.06 * (0.85 + (i % 3) * 0.15)), ballM); o.rotation.set(0.4 * i, i, 0.2);
        var ml = new THREE.Mesh(moonBall(950 + i, 0.012), ballM), mlp = new THREE.Group(); mlp.rotation.set(0.5 + i * 0.3, 0, 0.35); mlp.add(ml); ml.position.x = 0.12;
        var dustG = new THREE.BufferGeometry(), dp2 = [], drn = rand(970 + i); for (var d = 0; d < 260; d++) { var a = drn() * 6.283, r = 0.085 + drn() * 0.03; dp2.push(Math.cos(a) * r, (drn() - 0.5) * 0.004, Math.sin(a) * r); } dustG.setAttribute('position', new THREE.Float32BufferAttribute(dp2, 3));
        var dust = new THREE.Points(dustG, new THREE.PointsMaterial({ color: '#dfe5ff', size: 0.004, transparent: true, opacity: 0.55, depthWrite: false })); var dg2 = new THREE.Group(); dg2.rotation.set(0.35 + i * 0.2, 0, -0.25); dg2.add(dust, mlp);
        var p = dAt(DL * f, (i % 2 ? 1 : -1) * 0.35, DY + 1.5); o.position.copy(p); scene.add(o); scene.add(dg2);
        var h = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#9fb0ff', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); h.scale.setScalar(0.42); h.material.color.set('#c9d4ff'); h.renderOrder = 9; o.add(h);
        var gl2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintT, color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); gl2.scale.setScalar(0.3); gl2.renderOrder = 9; o.add(gl2);
        return { o: o, p: p, ph: i * 2.3, h: h, g: gl2, dg: dg2, ml: mlp, dust: dust }; });
      var silverM = realSilver(0.1), moonT = lunar(),
      moonM = new THREE.MeshStandardMaterial({ map: moonT, emissiveMap: moonT, color: '#ffffff', emissive: new THREE.Color('#8f9cc8'), emissiveIntensity: 0.4, roughness: 0.85, bumpMap: moonT, bumpScale: 0.0006 }), inl = [], mns = [], up = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      var domeM = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#6a6c72', roughness: 1 });
      var flat = function (geo, p, rot, sc) { return [geo, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yawD + (rot || 0))), new THREE.Vector3(sc || 1, sc || 1, sc || 1))]; };
      var stud = new THREE.CircleGeometry(0.006, 8), tiny = new THREE.Shape(); for (var ts = 0; ts < 8; ts++) { var tr = ts % 2 ? 0.0045 : 0.016, ta = ts / 8 * 6.283; if (ts) tiny.lineTo(Math.cos(ta) * tr, Math.sin(ta) * tr); else tiny.moveTo(tr, 0); } var starS = new THREE.ShapeGeometry(tiny); var starX = new THREE.ExtrudeGeometry(tiny, { depth: 0.001, bevelEnabled: true, bevelThickness: 0.0016, bevelSize: 0.0015, bevelSegments: 2 });
      var anq = [], setG = [], fstar = [];
      [0.6, 0.2, -0.35, -1, -0.35, 0.2, 0.6].forEach(function (k, i) { var c = dAt(DL * (i + 0.5) / 7, 0, DY + 0.0245), R = 0.075, sh = new THREE.Shape(), wane = i > 3 ? -1 : 1;
        for (var a = 0; a <= 24; a++) { var th = -Math.PI / 2 + a / 24 * Math.PI, x = wane * R * Math.cos(th), y = R * Math.sin(th); if (a) sh.lineTo(x, y); else sh.moveTo(x, y); }
        for (var a2 = 24; a2 >= 0; a2--) { var th2 = -Math.PI / 2 + a2 / 24 * Math.PI; sh.lineTo(wane * k * R * Math.cos(th2), R * Math.sin(th2)); }
        var al = Math.acos(-k), L = new THREE.Vector3(wane * Math.sin(al), Math.cos(al), 0), dg = moonBall(1200 + i * 31, R), dq = dg.attributes.position, dc = dg.attributes.color, cols = [], v = new THREE.Vector3();
        for (var q = 0; q < dq.count; q++) { v.set(dq.getX(q), dq.getY(q), dq.getZ(q)).normalize(); var lit = THREE.MathUtils.smoothstep(v.dot(L), -0.04, 0.08), e = 0.035 + 0.02 * v.y; var bb = Math.pow(dc.getX(q), 2.2) * 1.15; cols.push(bb * (e + (1 - e) * lit), bb * (e * 1.05 + (1 - e * 1.05) * lit), bb * (e * 1.5 + (1 - e * 1.5) * lit));
          var wx = dq.getX(q), wy = Math.max(0, dq.getY(q)) * 0.3, wz = dq.getZ(q), w = c.clone().addScaledVector(dU, wx).addScaledVector(Sd, wz); dq.setXYZ(q, w.x, c.y - 0.003 + wy, w.z); }
        dg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); dg.computeVertexNormals(); mns.push([dg, new THREE.Matrix4(), 'own']);
        anq.push([new THREE.TorusGeometry(R + 0.002, 0.003, 8, 64), new THREE.Matrix4().compose(c.clone().setY(c.y - 0.002), up, new THREE.Vector3(1, 1, 1))]);
        anq.push([new THREE.TorusGeometry(R + 0.016, 0.0024, 8, 96), new THREE.Matrix4().compose(c.clone().setY(c.y - 0.0016), up, new THREE.Vector3(1, 1, 0.5))]);
        [0, Math.PI].forEach(function (ph) { var rw = []; for (var q = 0; q <= 720; q++) { var a = q / 720 * 6.283, tw = a * 70 + ph, rr = R + 0.0295 + Math.cos(tw) * 0.0011; rw.push(c.clone().addScaledVector(dU, Math.cos(a) * rr).addScaledVector(Sd, Math.sin(a) * rr).setY(c.y - 0.0004 + Math.sin(tw) * 0.0007)); } anq.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rw, true), 1440, 0.0008, 5, true), new THREE.Matrix4()]); });
        for (var st = 0; st < 8; st++) { var sa = st / 8 * 6.283 + 0.39, sp = c.clone().addScaledVector(dU, Math.cos(sa) * (R + 0.045)).addScaledVector(Sd, Math.sin(sa) * (R + 0.045)); if (st % 2) { setG.push([moonG, new THREE.Matrix4().compose(sp.clone().setY(sp.y - 0.0024), new THREE.Quaternion(), new THREE.Vector3(0.4, 0.4, 0.4))]); anq.push([new THREE.TorusGeometry(0.0046, 0.0007, 5, 20), new THREE.Matrix4().compose(sp.clone().setY(sp.y - 0.0008), up, new THREE.Vector3(1, 1, 1))]); }
          else fstar.push([starG, new THREE.Matrix4().compose(sp.clone().setY(sp.y - 0.0008), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yawD + sa)), new THREE.Vector3(0.22, 0.22, 0.12))]); } });
      nailPos.forEach(function (np, ni) { fstar.push([starG, new THREE.Matrix4().compose(np, new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, yawD + ni * 0.7)), new THREE.Vector3(0.13, 0.13, 0.07))]); });
      scene.add(new THREE.Mesh(merge(anq), finialM), new THREE.Mesh(merge(setG), gemMs[2]), new THREE.Mesh(merge(fstar), starM));
      postTops.forEach(function (p) { var cy = p.y - 0.03; inl.push([new THREE.TorusGeometry(0.112, 0.008, 6, 32), new THREE.Matrix4().compose(new THREE.Vector3(p.x, cy, p.z), up, new THREE.Vector3(1, 1, 1))]);
        for (var cs = 0; cs < 10; cs++) { var ca = cs / 10 * 6.283; inl.push([new THREE.SphereGeometry(0.0055, 6, 5), new THREE.Matrix4().makeTranslation(p.x + Math.cos(ca) * 0.12, cy, p.z + Math.sin(ca) * 0.12)]); } });
      moonT.repeat.set(6.5, 6.5); moonT.offset.set(0.5, 0.5);
      var faceT = lunar(); faceT.repeat.set(3, 3); faceT.offset.set(0.5, 0.5); var moonFaceM = new THREE.MeshStandardMaterial({ map: faceT, bumpMap: faceT, bumpScale: 0.0015, emissive: new THREE.Color('#8f9cc8'), emissiveMap: faceT, emissiveIntensity: 0.12, roughness: 0.95, color: '#b9bcc4' });
      friezeM.bumpMap = friezeT[0]; friezeM.bumpScale = 0.0025; friezeM.envMap = rEnvC; friezeM.metalness = 0.55; friezeM.roughness = 0.35; friezeM.needsUpdate = true; metalMat.envMap = rEnvC; metalMat.envMapIntensity = 1.6; metalMat.roughness = 0.25; metalMat.roughnessMap = dSilverT; metalMat.needsUpdate = true;
      var twT = paint(32, 256, function (g, w, h) { g.fillStyle = '#444'; g.fillRect(0, 0, w, h); for (var y = -w; y < h + w; y += 8) { var lg = g.createLinearGradient(0, y, 0, y + 8); lg.addColorStop(0, '#222'); lg.addColorStop(0.5, '#eee'); lg.addColorStop(1, '#222'); g.fillStyle = lg; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w * 0.9); g.lineTo(w, y + w * 0.9 + 8); g.lineTo(0, y + 8); g.fill(); } }, false);
      twT.wrapS = twT.wrapT = THREE.RepeatWrapping; twT.repeat.set(1, (DL + 0.3) / 0.012);
      var wireM2 = finialM.clone(); wireM2.bumpMap = twT; wireM2.bumpScale = 0.0012; wireM2.roughnessMap = twT; wireM2.map = twT; wireM2.color.set('#c9ccd4');
      var grooveM = (function () { var m = finialM.clone(); m.map = null; m.color.set('#4a5a8c'); m.metalness = 1; m.roughness = 0.34; m.envMapIntensity = 0.55; m.emissive = new THREE.Color('#1a2050'); m.emissiveIntensity = 0.15; return m; })(), pave3 = [], prong3 = [], gemRay = new THREE.Raycaster(), wires = [], core = [], q90 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawD, Math.PI / 2));
      [-0.55, 0.55].forEach(function (ac) { [-1, 1].forEach(function (o) { wires.push([new THREE.CylinderGeometry(0.0021, 0.0021, DL + 0.3, 8, 1, false), new THREE.Matrix4().compose(dAt(DL / 2 - 0.2, ac + o * 0.0075, DY + 0.0205), q90, new THREE.Vector3(1, 1, 1))]); });
        for (var pv3 = -0.33; pv3 < DL - 0.06; pv3 += 0.024) { var gp3 = dAt(pv3, ac, DY + 0.2); gemRay.set(gp3, new THREE.Vector3(0, -1, 0)); var gh = gemRay.intersectObject(dockMesh)[0], gy = gh && gh.point.y > DY + 0.015 ? gh.point.y : DY + 0.0195; gp3.y = gy + 0.0003;
          core.push([new THREE.BoxGeometry(0.0242, 0.0016, 0.011), new THREE.Matrix4().compose(gp3.clone().setY(gy - 0.0003), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawD, 0)), new THREE.Vector3(1, 1, 1))]);
          for (var pk = 0; pk < 4; pk++) { var pa5 = pk * 1.5708 + 0.785; prong3.push(dAt(pv3 + Math.cos(pa5) * 0.0041, ac + Math.sin(pa5) * 0.0041, gy + 0.0013)); }
          pave3.push(new THREE.Matrix4().compose(gp3, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pv3 * 97), new THREE.Vector3(0.36, 0.36, 0.36))); }
        });
      scene.add(new THREE.Mesh(merge(inl), silverM), new THREE.Mesh(merge(mns, true), domeM), new THREE.Mesh(merge(wires), wireM2), new THREE.Mesh(merge(core), grooveM));
      var diaM = new THREE.MeshPhongMaterial({ color: '#ffffff', specular: new THREE.Color('#ffffff'), shininess: 900, envMap: metalEnv, reflectivity: 1, combine: THREE.MixOperation, flatShading: true });
      diaM.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', fireGLSL + 'float df = abs(dot(fn, fv)); vec3 rr2 = reflect(-fv, fn); float h1 = fract(sin(dot(floor(fn * 9.0 + rr2 * 4.0), vec3(12.9, 78.2, 37.7))) * 43758.5), h2 = fract(h1 * 7.13 + 0.31), lit = smoothstep(0.5, 0.62, h1); vec3 dark = mix(vec3(0.03, 0.035, 0.05), vec3(0.16, 0.19, 0.26), h2), bright = mix(vec3(0.82, 0.86, 0.94), vec3(1.0), h2); vec3 col = mix(dark, bright, lit) * (0.7 + 0.5 * df); col += fire * 1.3 * (0.4 + 0.6 * h2) * (1.0 - lit * 0.3) + spark * 3.0; gl_FragColor = vec4( col, 1.0 );'); };
      var chanGems = new THREE.InstancedMesh(moonG, diaM, pave3.length); pave3.forEach(function (m, k) { chanGems.setMatrixAt(k, m); }); scene.add(chanGems);
      var prongG = new THREE.SphereGeometry(0.00095, 10, 8); prongG.scale(1, 0.8, 1); var prongs = new THREE.InstancedMesh(prongG, finialM, prong3.length), pm3 = new THREE.Matrix4(); prong3.forEach(function (p, k) { prongs.setMatrixAt(k, pm3.makeTranslation(p.x, p.y, p.z)); }); scene.add(prongs);
      var charmG = starG.clone(); charmG.scale(0.4, 0.4, 0.4); var chainG = (function () { var lk = []; for (var li = 0; li < 9; li++) { var lg = new THREE.TorusGeometry(0.0034, 0.0008, 5, 10); lg.scale(1, 1.7, 1); lk.push([lg, new THREE.Matrix4().compose(new THREE.Vector3(0, -0.004 - li * 0.0068, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, li % 2 ? Math.PI / 2 : 0, 0)), new THREE.Vector3(1, 1, 1))]); }
        lk.push([new THREE.TorusGeometry(0.0045, 0.001, 6, 12), new THREE.Matrix4().makeTranslation(0, -0.066, 0)], [new THREE.CylinderGeometry(0.0035, 0.0055, 0.006, 10), new THREE.Matrix4().makeTranslation(0, -0.072, 0)]); return merge(lk); })();
      var charms = []; byS.forEach(function (side) { for (var ck = 1; ck < 16; ck++) { var k = ck / 16, hp = side[0].clone().lerp(side[1], k).add(new THREE.Vector3(0, -0.32 * 4 * k * (1 - k) - 0.02, 0)), cg = new THREE.Group(); cg.position.copy(hp); scene.add(cg);
        cg.add(new THREE.Mesh(chainG, ringM)); var cm = new THREE.Mesh(charmG, ck % 3 ? starM : gemMs[ck % 2]); cm.position.y = -0.088; cg.add(cm); charms.push({ g: cg, c: cm, ph: ck * 1.3 + side[0].x }); } });
      var AL = -0.12, AT = DY + 2.0, UP = new THREE.Vector3(0, 1, 0), arc = [], chimes = [];
      var aAt = function (ac, y) { return dAt(AL, ac, y); };
      [-1, 1].forEach(function (sd) { var b = aAt(sd * 0.86, DY + 0.02), pts = [];
        arc.push([new THREE.LatheGeometry([[0, 0], [0.085, 0], [0.085, 0.018], [0.076, 0.022], [0.08, 0.032], [0.072, 0.04], [0.058, 0.046], [0.054, 0.058], [0.062, 0.066], [0.056, 0.074], [0.04, 0.082], [0.03, 0.098], [0.034, 0.104], [0.026, 0.112], [0, 0.112]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 32), new THREE.Matrix4().makeTranslation(b.x, b.y, b.z)]);
        for (var bb = 0; bb < 16; bb++) { var ba = bb / 16 * 6.283; arc.push([new THREE.SphereGeometry(0.006, 8, 6), new THREE.Matrix4().makeTranslation(b.x + Math.cos(ba) * 0.079, b.y + 0.027, b.z + Math.sin(ba) * 0.079)]); }
        arc.push([new THREE.CylinderGeometry(0.013, 0.013, AT - b.y - 0.1, 8), new THREE.Matrix4().makeTranslation(b.x, (AT + b.y + 0.1) / 2, b.z)]);
        [0, Math.PI].forEach(function (ph) { var hp = []; for (var k = 0; k <= 160; k++) { var f = k / 160, an = ph + f * 6.283 * 13, y = b.y + 0.1 + f * (AT - b.y - 0.1); hp.push(new THREE.Vector3(b.x + Math.cos(an) * 0.019, y, b.z + Math.sin(an) * 0.019)); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 640, 0.0072, 8, false), new THREE.Matrix4()]); });
        arc.push([new THREE.LatheGeometry([[0, -0.1], [0.028, -0.1], [0.034, -0.094], [0.028, -0.088], [0.03, -0.075], [0.042, -0.058], [0.05, -0.045], [0.056, -0.04], [0.05, -0.034], [0.034, -0.03], [0, -0.03]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 32), new THREE.Matrix4().makeTranslation(b.x, AT, b.z)], [new THREE.SphereGeometry(0.04, 24, 16), new THREE.Matrix4().makeTranslation(b.x, AT, b.z)]);
        for (var cb2 = 0; cb2 < 14; cb2++) { var ca2 = cb2 / 14 * 6.283; arc.push([new THREE.SphereGeometry(0.005, 8, 6), new THREE.Matrix4().makeTranslation(b.x + Math.cos(ca2) * 0.055, AT - 0.04, b.z + Math.sin(ca2) * 0.055)]); } });
      var outer = [], inner = []; for (var k = 0; k <= 60; k++) { var an = Math.PI * k / 60; outer.push(aAt(0.86 * Math.cos(an), AT + 0.46 * Math.sin(an))); inner.push(aAt(0.78 * Math.cos(an), AT - 0.06 + 0.38 * Math.sin(an))); }
      var oC = new THREE.CatmullRomCurve3(outer), iC = new THREE.CatmullRomCurve3(inner), mC = aAt(0, AT);
      arc.push([new THREE.TubeGeometry(oC, 160, 0.0115, 12, false), new THREE.Matrix4()], [new THREE.TubeGeometry(iC, 160, 0.0095, 12, false), new THREE.Matrix4()]);
      (function () { var wp2 = []; for (var q = 0; q <= 4800; q++) { var f = q / 4800, c = iC.getPointAt(f), rad = c.clone().sub(mC).normalize(), an = f * 6.283 * 400; wp2.push(c.addScaledVector(rad, Math.cos(an) * 0.0099).addScaledVector(dU, Math.sin(an) * 0.0099)); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wp2), 9600, 0.0011, 4, false), new THREE.Matrix4()]); })();
      [0, 2.094, 4.189].forEach(function (ph) { var tw = []; for (var q = 0; q <= 1200; q++) { var f = q / 1200, c = oC.getPointAt(f), rad = c.clone().sub(mC).normalize(), an = ph + f * 6.283 * 75; tw.push(c.clone().addScaledVector(rad, Math.cos(an) * 0.0125).addScaledVector(dU, Math.sin(an) * 0.0125)); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tw), 3600, 0.0038, 6, false), new THREE.Matrix4()]); });
      for (var ib = 0; ib <= 90; ib++) { var ip = iC.getPointAt(ib / 90), ir2 = ip.clone().sub(mC).normalize(); ip.addScaledVector(ir2, -0.013); arc.push([new THREE.SphereGeometry(0.0045, 8, 6), new THREE.Matrix4().makeTranslation(ip.x, ip.y, ip.z)]); }
      for (var rk = 4; rk < 60; rk += 4) { if (rk === 28 || rk === 32) continue; var o = outer[rk], ii = inner[rk], mid = o.clone().add(ii).multiplyScalar(0.5), dir = o.clone().sub(ii), RN2 = dir.clone().normalize(), TN = outer[rk + 1].clone().sub(outer[rk - 1]).normalize(), half = dir.length() / 2;
        [-1, 1].forEach(function (h) { var sc2 = []; for (var th = 0; th <= 9.5; th += 0.25) { var rr3 = half * 0.95 * Math.exp(-0.22 * th), cc = mid.clone().addScaledVector(TN, h * half * 0.75); sc2.push(cc.addScaledVector(RN2, rr3 * Math.cos(th)).addScaledVector(TN, -h * rr3 * Math.sin(th))); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sc2), 120, 0.0022, 8, false), new THREE.Matrix4()]); });
        arc.push([new THREE.SphereGeometry(rk % 8 ? 0.008 : 0.013, 8, 6), new THREE.Matrix4().makeTranslation(mid.x, mid.y, mid.z)]); }
      for (var sk = 2; sk < 60; sk += 3) { var sp2 = outer[sk]; arc.push([new THREE.SphereGeometry(0.009, 8, 6), new THREE.Matrix4().makeTranslation(sp2.x, sp2.y + 0.022, sp2.z)]); }
      for (var sb = 5; sb < 57; sb += 3) { if (sb > 24 && sb < 36) continue; var sp3 = oC.getPointAt(sb / 60), sr3 = sp3.clone().sub(mC).normalize(), ln = sb % 2 ? 0.075 : 0.05, cone = new THREE.ConeGeometry(0.003, ln, 10); cone.translate(0, ln / 2, 0); if (!(sb % 2)) { var wv = []; for (var wq = 0; wq <= 24; wq++) { var wf = wq / 24; wv.push(new THREE.Vector3(Math.sin(wf * 9.4) * 0.006 * (1 - wf), wf * ln, 0)); } cone = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wv), 48, 0.0028, 5, false); }
        arc.push([cone, new THREE.Matrix4().compose(sp3.clone().addScaledVector(sr3, 0.02), new THREE.Quaternion().setFromUnitVectors(UP, sr3), new THREE.Vector3(1, 1, 1))], [new THREE.SphereGeometry(0.005, 10, 8), new THREE.Matrix4().makeTranslation(sp3.x + sr3.x * 0.021, sp3.y + sr3.y * 0.021, sp3.z + sr3.z * 0.021)]); }
      var kq = new THREE.Quaternion().setFromUnitVectors(UP, dU), kp = aAt(0, AT + 0.39);
      arc.push([new THREE.LatheGeometry([[0, -0.012], [0.05, -0.012], [0.056, -0.006], [0.056, 0.004], [0.048, 0.01], [0.034, 0.012], [0.03, 0.018], [0, 0.02]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 40), new THREE.Matrix4().compose(kp, kq, new THREE.Vector3(0.85, 0.7, 0.85))]);
      for (var kb = 0; kb < 20; kb++) { var ka = kb / 20 * 6.283, kv = new THREE.Vector3(Math.cos(ka) * 0.043, 0.012, Math.sin(ka) * 0.043).applyQuaternion(kq).add(kp); arc.push([new THREE.SphereGeometry(0.0042, 8, 6), new THREE.Matrix4().makeTranslation(kv.x, kv.y, kv.z)]); }
      [-1, 1].forEach(function (fc) { var kc = kp.clone().addScaledVector(dU, fc * 0.012), kx = new THREE.Matrix4().makeBasis(Sd, UP, dU);
        for (var kr = 0; kr < 16; kr++) { var ka2 = kr / 16 * 6.283, ln3 = kr % 2 ? 0.016 : 0.03, kv2 = new THREE.Vector3(Math.cos(ka2), Math.sin(ka2), 0).applyMatrix4(kx), kcn = new THREE.ConeGeometry(0.003, ln3, 4); kcn.translate(0, ln3 / 2 + 0.018, 0);
          arc.push([kcn, new THREE.Matrix4().compose(kc, new THREE.Quaternion().setFromUnitVectors(UP, kv2), new THREE.Vector3(1, 1, 0.4))]); }
        var rp2 = []; for (var rq = 0; rq <= 240; rq++) { var ra3 = rq / 240 * 6.283, rr4 = 0.05 + 0.0018 * Math.cos(rq * 0.8); rp2.push(kc.clone().addScaledVector(Sd, Math.cos(ra3) * rr4).addScaledVector(UP, Math.sin(ra3) * rr4).addScaledVector(dU, fc * 0.0015 * Math.sin(rq * 0.8))); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp2, true), 480, 0.0016, 5, true), new THREE.Matrix4()]); });
      var starSapT = paint(128, 128, function (g, w) { var c = w / 2; g.translate(c, c); var gl3 = g.createRadialGradient(0, 0, 0, 0, 0, c * 0.5); gl3.addColorStop(0, 'rgba(190,210,255,.55)'); gl3.addColorStop(1, 'rgba(120,150,255,0)'); g.fillStyle = gl3; g.fillRect(-c, -c, w, w);
        for (var ry = 0; ry < 3; ry++) { g.save(); g.rotate(ry * Math.PI / 3 + Math.PI / 2); var lg3 = g.createLinearGradient(-c, 0, c, 0); lg3.addColorStop(0, 'rgba(200,215,255,0)'); lg3.addColorStop(0.5, 'rgba(235,240,255,.9)'); lg3.addColorStop(1, 'rgba(200,215,255,0)'); g.fillStyle = lg3; g.fillRect(-c, -1.6, w, 3.2); g.restore(); } }, true);
      [-1, 1].forEach(function (fc) { var kg2 = new THREE.Mesh(new THREE.SphereGeometry(0.016, 40, 24), new THREE.MeshPhysicalMaterial({ color: '#13278a', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMap: metalEnv, envMapIntensity: 0.55, emissive: new THREE.Color('#0a1758'), emissiveIntensity: 0.5 })); kg2.position.copy(kp).addScaledVector(dU, fc * 0.016); kg2.scale.set(1, 1.25, 0.5); var star6 = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.036), new THREE.MeshBasicMaterial({ map: starSapT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); star6.matrixAutoUpdate = false; star6.matrix.makeBasis(Sd, UP, dU).setPosition(kp.clone().addScaledVector(dU, fc * 0.0245)); if (fc < 0) star6.matrix.multiply(new THREE.Matrix4().makeRotationY(Math.PI)); star6.renderOrder = 9; scene.add(star6);
        [0.022, 0.03, 0.038].forEach(function (er) { arc.push([new THREE.TorusGeometry(er, 0.0007, 4, 64), new THREE.Matrix4().makeBasis(Sd, UP, dU).setPosition(kp.clone().addScaledVector(dU, fc * 0.0135))]); }); arc.push([new THREE.TorusGeometry(0.0175, 0.0018, 6, 40), new THREE.Matrix4().makeBasis(Sd, UP, dU).scale(new THREE.Vector3(1, 1.25, 1)).setPosition(kp.clone().addScaledVector(dU, fc * 0.016))]); scene.add(kg2); });
      (function () { var KB = new THREE.Matrix4().makeBasis(Sd, UP, dU), kAt = function (x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(KB).add(kp); }, medal = [], stones = [];
        var gT = paint(512, 512, function (g, w) { g.fillStyle = '#808080'; g.fillRect(0, 0, w, w); g.translate(w / 2, w / 2); g.lineWidth = 1.1;
          for (var r = 20; r < 250; r += 5) { g.strokeStyle = r % 10 ? 'rgba(40,40,40,.8)' : 'rgba(230,230,230,.8)'; g.beginPath(); for (var a = 0; a <= 6.3; a += 0.02) { var rr = r + Math.sin(a * 24 + r * 0.12) * 3.2; if (a) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.stroke(); } }, false);
        var gM = realSilver(0.05); gM.bumpMap = gT; gM.bumpScale = 0.0005; gM.roughness = 0.22;
        [-1, 1].forEach(function (fc) { var disc = new THREE.Mesh(new THREE.CircleGeometry(0.041, 64), gM); disc.matrixAutoUpdate = false; disc.matrix.copy(KB).setPosition(kAt(0, 0, fc * 0.0126)); if (fc < 0) disc.matrix.multiply(new THREE.Matrix4().makeRotationY(Math.PI)); scene.add(disc);
          for (var m = 0; m < 72; m++) { var ma = m / 72 * 6.283; medal.push([new THREE.SphereGeometry(0.0011, 6, 4), new THREE.Matrix4().makeTranslation(...kAt(Math.cos(ma) * 0.0445, Math.sin(ma) * 0.0445, fc * 0.0118).toArray())]); }
          for (var st = 0; st < 12; st++) { var sa = st / 12 * 6.283, sp = kAt(Math.cos(sa) * 0.026, Math.sin(sa) * 0.026 * 1.05, fc * 0.0138); stones.push([new THREE.OctahedronGeometry(0.0021, 0), new THREE.Matrix4().compose(sp, new THREE.Quaternion(), new THREE.Vector3(1, 1, 0.6))]);
            medal.push([new THREE.TorusGeometry(0.0024, 0.0005, 4, 12), new THREE.Matrix4().copy(KB).setPosition(sp)]); }
          for (var pr = 0; pr < 6; pr++) { var pa = pr / 6 * 6.283 + 0.26, pb2 = kAt(Math.cos(pa) * 0.0168, Math.sin(pa) * 0.021, fc * 0.0128), pt2 = kAt(Math.cos(pa) * 0.0148, Math.sin(pa) * 0.0185, fc * 0.0215);
            medal.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3([pb2, pb2.clone().lerp(pt2, 0.5).addScaledVector(dU, fc * 0.002), pt2]), 8, 0.0011, 5, false), new THREE.Matrix4()], [new THREE.SphereGeometry(0.0015, 8, 6), new THREE.Matrix4().makeTranslation(pt2.x, pt2.y, pt2.z)]); } });
        var bl = kAt(0, 0.05, 0); medal.push([new THREE.TorusGeometry(0.008, 0.0022, 8, 24), new THREE.Matrix4().compose(bl.clone().setY(bl.y + 0.004), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), Sd), new THREE.Vector3(1, 1.3, 1))], [new THREE.SphereGeometry(0.0055, 12, 10), new THREE.Matrix4().makeTranslation(bl.x, bl.y - 0.004, bl.z)]);
        [-1, 1].forEach(function (h) { var lp3 = []; for (var th = 0; th <= 7; th += 0.2) { var r3 = 0.02 * Math.exp(-0.25 * th); lp3.push(kAt(h * (0.018 + r3 * Math.cos(th) * 0.9), 0.04 + r3 * Math.sin(th), 0)); } medal.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lp3), 60, 0.0016, 6, false), new THREE.Matrix4()]); });
        var dp = kAt(0, -0.05, 0); medal.push([new THREE.ConeGeometry(0.004, 0.012, 8), new THREE.Matrix4().compose(dp.clone().setY(dp.y - 0.002), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), new THREE.Vector3(1, 1, 1))]);
        var pd = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#f4efe6', roughness: 0.18, clearcoat: 1, envMap: metalEnv, envMapIntensity: 0.9 })); pd.scale.set(1, 1.3, 1); pd.position.copy(dp).setY(dp.y - 0.017); scene.add(pd);
        scene.add(new THREE.Mesh(merge(medal), silverM), new THREE.Mesh(merge(stones), starM)); })();
      var Rc = 0.13, phC = -2.5, SPAN = 2.35, mTop = aAt(0, AT + 0.67), hornP = [], hornU = [], hornC = [], hornI = [], NS3 = 260, NR = 64, cr5 = rand(313), craters = [];
      for (var cz = 0; cz < 160; cz++) craters.push([cr5() * 2 - 1, cr5() * 6.283, 0.025 + Math.pow(cr5(), 4) * 0.26, 0.5 + cr5() * 0.7]);
      var cAt = function (t) { var ph = phC + t * SPAN; return { c: mTop.clone().addScaledVector(Sd, Math.cos(ph) * Rc).addScaledVector(UP, Math.sin(ph) * Rc), rd: Sd.clone().multiplyScalar(Math.cos(ph)).addScaledVector(UP, Math.sin(ph)), tg: Sd.clone().multiplyScalar(-Math.sin(ph)).addScaledVector(UP, Math.cos(ph)), r: 0.052 * Math.pow(Math.cos(t * Math.PI / 2), 0.7) + 0.0015 }; };
      for (var hs = 0; hs <= NS3; hs++) { var hc = cAt(-1 + 2 * hs / NS3); for (var hr = 0; hr <= NR; hr++) { var ps = hr / NR * 6.283, ht = -1 + 2 * hs / NS3, dz = 0; craters.forEach(function (c) { var dt = (ht - c[0]) / (c[2] * 0.6), da = Math.atan2(Math.sin(ps - c[1]), Math.cos(ps - c[1])) / (c[2] * 4), d = Math.sqrt(dt * dt + da * da); if (d < 1.4) dz += c[3] * (d < 1 ? -(1 - d * d) * 0.09 + Math.pow(d, 8) * 0.05 : Math.max(0, 0.05 * (1.4 - d) / 0.4)); });
          dz += (Math.sin(ht * 37 + ps * 5) * Math.sin(ht * 23 - ps * 7)) * 0.012; var rr6 = hc.r * (1 + dz), hv = hc.c.clone().addScaledVector(hc.rd, Math.cos(ps) * rr6).addScaledVector(dU, Math.sin(ps) * rr6 * 0.85); hornP.push(hv.x, hv.y, hv.z); hornU.push(hs / NS3, hr / NR); var mar = Math.max(0, Math.sin(ht * 4.1 + Math.cos(ps * 2) * 1.3) * Math.sin(ps * 1.7 + ht * 2.3 + 1) - 0.15) + Math.max(0, Math.sin(ht * 7.3 - ps * 1.1 + 2) - 0.6) * 0.8, sh5 = Math.max(0.55, Math.min(1.12, 0.97 + dz * 2.2 - mar * 0.42 + (cr5() - 0.5) * 0.03)); hornC.push(sh5, sh5 * 0.995, sh5 * 1.01); } }
      for (var hs2 = 0; hs2 < NS3; hs2++) for (var hr2 = 0; hr2 < NR; hr2++) { var ha = hs2 * (NR + 1) + hr2, hb = ha + NR + 1; hornI.push(ha, hb, ha + 1, hb, hb + 1, ha + 1); }
      var hornG = new THREE.BufferGeometry(); hornG.setAttribute('position', new THREE.Float32BufferAttribute(hornP, 3)); hornG.setAttribute('uv', new THREE.Float32BufferAttribute(hornU, 2)); hornG.setAttribute('color', new THREE.Float32BufferAttribute(hornC, 3)); hornG.setIndex(hornI); hornG.computeVertexNormals();
      var hornT = lunar(6); hornT.wrapS = hornT.wrapT = THREE.RepeatWrapping; hornT.repeat.set(1, 0.45); var hornM = new THREE.MeshStandardMaterial({ vertexColors: true, map: hornT, bumpMap: hornT, bumpScale: 0.0022, emissive: new THREE.Color('#8f9cc8'), emissiveMap: hornT, emissiveIntensity: 0.12, roughness: 0.95, color: '#a4a7ae', side: THREE.DoubleSide });
      var crescent = new THREE.Mesh(hornG, hornM); scene.add(crescent);
      var bandGems = [], finStars = [];
      [-0.62, -0.3, 0, 0.3, 0.62].forEach(function (bt, n) { var bc = cAt(bt), big = n % 2 === 0, R = bc.r * 1.13, at = function (a, out, side) { return bc.c.clone().addScaledVector(bc.rd, Math.cos(a) * R * out).addScaledVector(dU, Math.sin(a) * R * out * 0.85).addScaledVector(bc.tg, side); };
        [0, Math.PI].forEach(function (ph) { var rp3 = []; for (var k = 0; k <= 360; k++) { var a = k / 360 * 6.283, tw = a * 26 + ph; rp3.push(at(a, 1 + Math.sin(tw) * 0.012, Math.cos(tw) * 0.0015)); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rp3, true), 720, big ? 0.0012 : 0.0009, 5, true), new THREE.Matrix4()]); });
        if (big) [-1, 1].forEach(function (sd) { for (var bd = 0; bd < 30; bd++) { var bv = at(bd / 30 * 6.283, 1, sd * 0.0042); arc.push([new THREE.SphereGeometry(0.0013, 6, 5), new THREE.Matrix4().makeTranslation(bv.x, bv.y, bv.z)]); } });
        [0, Math.PI].forEach(function (ga) { var gp2 = at(ga, 1.04, 0), gq = new THREE.Quaternion().setFromUnitVectors(UP, bc.rd.clone().multiplyScalar(Math.cos(ga))); arc.push([new THREE.TorusGeometry(big ? 0.0058 : 0.0042, 0.0011, 6, 20), new THREE.Matrix4().compose(gp2, gq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))), new THREE.Vector3(1, 1, 1))]);
          for (var pr2 = 0; pr2 < 4; pr2++) { var pa2 = pr2 / 4 * 6.283 + 0.785, pv2 = gp2.clone().add(new THREE.Vector3(Math.cos(pa2), 0, Math.sin(pa2)).applyQuaternion(gq).multiplyScalar(big ? 0.0052 : 0.0038)); arc.push([new THREE.SphereGeometry(0.0011, 6, 5), new THREE.Matrix4().makeTranslation(pv2.x, pv2.y, pv2.z)]); }
          bandGems.push([new THREE.OctahedronGeometry(big ? 0.0052 : 0.0038, 0), new THREE.Matrix4().compose(gp2, gq, new THREE.Vector3(1, 0.7, 1))]); }); });
      [-1, 1].forEach(function (h) { var base = aAt(h * 0.035, AT + 0.485), sc4 = []; for (var th = 0; th <= 7.5; th += 0.2) { var r4 = 0.075 * Math.exp(-0.2 * th); sc4.push(base.clone().addScaledVector(Sd, h * (0.075 - r4 * Math.cos(th)) * 0.9).addScaledVector(UP, r4 * Math.sin(th) * 1.2 + th * 0.004)); }
        var scC = new THREE.CatmullRomCurve3(sc4), scF = scC.computeFrenetFrames(300, false); [0, Math.PI].forEach(function (ph) { var sp5 = []; for (var q = 0; q <= 300; q++) { var a = q * 0.42 + ph, c = scC.getPointAt(q / 300); sp5.push(c.addScaledVector(scF.normals[q], Math.cos(a) * 0.0026).addScaledVector(scF.binormals[q], Math.sin(a) * 0.0026)); } arc.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sp5), 600, 0.0019, 6, false), new THREE.Matrix4()]); });
        for (var bq = 8; bq < 300; bq += 22) { var bp3 = scC.getPointAt(bq / 300); arc.push([new THREE.SphereGeometry(0.0028, 10, 8), new THREE.Matrix4().makeTranslation(bp3.x, bp3.y, bp3.z)]); } var e4 = sc4[sc4.length - 1]; arc.push([new THREE.SphereGeometry(0.0055, 12, 10), new THREE.Matrix4().makeTranslation(e4.x, e4.y, e4.z)]); });
      var wire = []; [0, Math.PI].forEach(function (ph) { var wp = []; for (var wq = 0; wq <= 500; wq++) { var wt = -0.92 + 1.84 * wq / 500, wc = cAt(wt), wa = ph + wq * 0.55, wr = wc.r * 1.06; wp.push(wc.c.clone().addScaledVector(wc.rd, wr).addScaledVector(dU, Math.cos(wa) * 0.0028).addScaledVector(wc.rd, Math.sin(wa) * 0.0028)); }
        wire.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wp), 1000, 0.0013, 5, false), new THREE.Matrix4()]); });
      [-0.45, 0, 0.45].forEach(function (pt, n) { var pc3 = cAt(pt), pb = pc3.c.clone().addScaledVector(pc3.rd, pc3.r * 1.05), len = n === 1 ? 0.07 : 0.045;
        for (var pl = 0; pl < Math.round(len / 0.0068); pl++) { var lg2 = new THREE.TorusGeometry(0.0026, 0.0006, 5, 10); lg2.scale(1, 1.6, 1); wire.push([lg2, new THREE.Matrix4().compose(pb.clone().setY(pb.y - 0.004 - pl * 0.0068), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pl % 2 ? Math.PI / 2 : 0, 0)), new THREE.Vector3(1, 1, 1))]); }
        var pe = new THREE.Mesh(new THREE.SphereGeometry(n === 1 ? 0.011 : 0.008, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#f6f1ea', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1, envMap: metalEnv, envMapIntensity: 0.9 })); pe.scale.set(1, 1.18, 1); pe.position.copy(pb).setY(pb.y - len - 0.008); scene.add(pe); var pr5 = n === 1 ? 0.011 : 0.008, capY = pe.position.y + pr5 * 1.05;
          wire.push([new THREE.SphereGeometry(pr5 * 0.42, 16, 8, 0, 6.283, 0, 1.2), new THREE.Matrix4().makeTranslation(pe.position.x, capY - pr5 * 0.18, pe.position.z)], [new THREE.TorusGeometry(0.0018, 0.0006, 5, 10), new THREE.Matrix4().makeTranslation(pe.position.x, capY + pr5 * 0.25, pe.position.z)]);
          for (var lf = 0; lf < 5; lf++) { var la2 = lf / 5 * 6.283, lfg = new THREE.ConeGeometry(pr5 * 0.16, pr5 * 0.75, 4); lfg.scale(1, 1, 0.35); wire.push([lfg, new THREE.Matrix4().compose(new THREE.Vector3(pe.position.x + Math.cos(la2) * pr5 * 0.45, capY - pr5 * 0.45, pe.position.z + Math.sin(la2) * pr5 * 0.45), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(la2) * 2.6, 0, -Math.cos(la2) * 2.6)), new THREE.Vector3(1, 1, 1))]); } });
      scene.add(new THREE.Mesh(merge(wire), silverM));
      [-1, 1].forEach(function (tt) { var tc = cAt(tt), tip = tc.c.clone().addScaledVector(tc.tg, tt * 0.012), fin = new THREE.Mesh(starG, starM); fin.position.copy(tip); fin.scale.setScalar(0.45); fin.rotation.y = Math.atan2(dU.x, dU.z); finStars.push(fin); scene.add(fin);
        var dg = new THREE.Group(); dg.position.copy(tip).setY(tip.y - 0.01); scene.add(dg); dg.add(new THREE.Mesh(chainG, ringM)); var ds = new THREE.Mesh(charmG, gemMs[tt > 0 ? 1 : 2]); ds.position.y = -0.088; dg.add(ds); chimes.push({ g: dg, c: ds, ph: tt * 2 }); });
      scene.add(new THREE.Mesh(merge(arc), silverM), new THREE.Mesh(merge(cradle), finialM), new THREE.Mesh(merge(petals), (function () { var m = realSilver(0.12); m.side = THREE.DoubleSide; m.envMapIntensity = 0.8; m.color.set('#e8ebf2'); m.roughness = 0.3; return m; })()), new THREE.Mesh(merge(pearls2), new THREE.MeshPhysicalMaterial({ color: '#f4efe6', roughness: 0.18, clearcoat: 1, envMap: metalEnv, envMapIntensity: 0.9 })), new THREE.Mesh(merge(gems2), starM));
      var pave = [], pg = new THREE.IcosahedronGeometry(1, 1), leafs = [], leafG = (function () { var sh = new THREE.Shape(), pts = []; for (var a = 0; a <= 64; a++) { var t = a / 64 * 6.283, r = 0.55 + 0.45 * Math.pow(Math.abs(Math.cos(t * 1.5)), 0.6), x = Math.sin(t) * r * 0.9, y = (1 - Math.cos(t)) * r * 0.62; pts.push(new THREE.Vector2(x, y)); } sh.setFromPoints(pts);
        var g = new THREE.ShapeGeometry(sh, 24), q = g.attributes.position; for (var i = 0; i < q.count; i++) { var x = q.getX(i), y = q.getY(i); q.setZ(i, x * x * 0.35 - Math.exp(-x * x * 120) * 0.04 + y * 0.12); } g.rotateX(-Math.PI / 2); g.computeVertexNormals(); return g; })(), budG = new THREE.OctahedronGeometry(1, 0);
      for (var pv = -0.9; pv <= 0.901; pv += 0.045) { var pc = cAt(pv), ps2 = 0.0026 * (pc.r / 0.052) + 0.0008;
        var ie = pc.c.clone().addScaledVector(pc.rd, -pc.r * 1.0); pave.push([pg, new THREE.Matrix4().compose(ie, new THREE.Quaternion(), new THREE.Vector3(ps2 * 0.8, ps2 * 0.8, ps2 * 0.8))]); }
      [-1, 1].forEach(function (sd) { var b2 = aAt(sd * 0.86, DY + 0.12), H = AT - 0.12 - b2.y, vp = [];
        for (var vk = 0; vk <= 200; vk++) { var f = vk / 200, va = f * 6.283 * 3.5 + (sd > 0 ? 0 : Math.PI), vr = 0.041 + 0.003 * Math.sin(f * 40); vp.push(new THREE.Vector3(b2.x + Math.cos(va) * vr, b2.y + f * H, b2.z + Math.sin(va) * vr)); }
        leafs.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vp), 400, 0.0045, 6, false), new THREE.Matrix4()]);
        for (var lk2 = 4; lk2 < 200; lk2 += 4) { var lp = vp[lk2], la = Math.atan2(lp.z - b2.z, lp.x - b2.x), lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6 * (lk2 % 2 ? 1 : -1), -la, 0.9)), ls = 0.8 + (lk2 % 5) * 0.08;
          leafs.push([leafG, new THREE.Matrix4().compose(lp.clone().add(new THREE.Vector3(Math.cos(la) * 0.009, 0.004, Math.sin(la) * 0.009)), lq, new THREE.Vector3(0.021 * ls, 0.021 * ls, 0.021 * ls))]);
          if (lk2 % 24 === 8) pave.push([budG, new THREE.Matrix4().compose(lp.clone().add(new THREE.Vector3(Math.cos(la) * 0.012, 0.008, Math.sin(la) * 0.012)), new THREE.Quaternion(), new THREE.Vector3(0.008, 0.012, 0.008))]); } });
      scene.add(new THREE.Mesh(merge(pave), starM), new THREE.Mesh(merge(leafs), (function () { var m = realSilver(0.06); m.side = THREE.DoubleSide; return m; })()));
      var crownR = []; for (var cr2 = 0; cr2 < 9; cr2++) { var ct = -0.25 + cr2 * 0.0625, cc2 = cAt(ct), sp4 = cc2.c.clone().addScaledVector(cc2.rd, cc2.r * 1.05), ln2 = (cr2 % 2 ? 0.028 : 0.045) * (cc2.r / 0.052), cone2 = new THREE.ConeGeometry(0.0025, ln2, 8); cone2.translate(0, ln2 / 2, 0);
        crownR.push([cone2, new THREE.Matrix4().compose(sp4, new THREE.Quaternion().setFromUnitVectors(UP, cc2.rd), new THREE.Vector3(1, 1, 1))], [new THREE.SphereGeometry(0.003, 10, 8), new THREE.Matrix4().makeTranslation(sp4.x + cc2.rd.x * ln2, sp4.y + cc2.rd.y * ln2, sp4.z + cc2.rd.z * ln2)]); }
      scene.add(new THREE.Mesh(merge(bandGems), gemMs[0]));
      var pave2 = [], starFrame = (function () { var fr2 = [], rim2 = []; for (var k = 0; k < 16; k++) { var a = k / 16 * 6.283 + Math.PI / 2, r = k % 4 === 0 ? 0.079 : k % 2 === 0 ? 0.051 : 0.0112; rim2.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
        var loop = []; for (var k2 = 0; k2 < 16; k2++) for (var q = 0; q < 6; q++) loop.push(rim2[k2].clone().lerp(rim2[(k2 + 1) % 16], q / 6)); fr2.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'catmullrom', 0.1), 400, 0.0016, 5, true), new THREE.Matrix4()]);
        var tipG = new THREE.LatheGeometry([[0, 0], [0.0018, 0.0004], [0.0022, 0.0016], [0.0014, 0.0026], [0.0026, 0.004], [0.0028, 0.0052], [0.0018, 0.0064], [0.0008, 0.0076], [0, 0.0092]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 16);
        for (var k3 = 0; k3 < 16; k3 += 2) { var tp2 = rim2[k3], ts = k3 % 4 === 0 ? 1.3 : 0.95; fr2.push([tipG, new THREE.Matrix4().compose(tp2.clone().multiplyScalar(0.995), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tp2.clone().normalize()), new THREE.Vector3(ts, ts, ts))]); }
        fr2.push([new THREE.CylinderGeometry(0.0108, 0.0108, 0.017, 40).rotateX(Math.PI / 2), new THREE.Matrix4()]); for (var cb3 = 0; cb3 < 32; cb3++) { var cba = cb3 / 32 * 6.283; fr2.push([new THREE.SphereGeometry(0.0007, 6, 4), new THREE.Matrix4().makeTranslation(Math.cos(cba) * 0.0111, Math.sin(cba) * 0.0111, 0)]); }
        [-1, 1].forEach(function (f) { fr2.push([new THREE.TorusGeometry(0.009, 0.0016, 6, 24), new THREE.Matrix4().makeTranslation(0, 0, f * 0.0088)]); for (var pr3 = 0; pr3 < 6; pr3++) { var pa3 = pr3 / 6 * 6.283; fr2.push([new THREE.SphereGeometry(0.0014, 6, 5), new THREE.Matrix4().makeTranslation(Math.cos(pa3) * 0.0085, Math.sin(pa3) * 0.0085, f * 0.0105)]); } });
        var starHit = new THREE.Mesh(starG), rc = new THREE.Raycaster(), onFace = function (x, y, f) { rc.set(new THREE.Vector3(x, y, f * 0.1), new THREE.Vector3(0, 0, -f)); var h = rc.intersectObject(starHit); return h.length ? h[0].point.z + f * 0.0011 : null; };
        [-1, 1].forEach(function (f) { for (var sc = 0; sc < 4; sc++) { var ma = (sc * 4 + 2) / 16 * 6.283 + Math.PI / 2, ux = Math.cos(ma), uy = Math.sin(ma), vx = -uy, vy = ux, cur = [], add = function (x, y) { var z = onFace(x, y, f); if (z !== null) cur.push(new THREE.Vector3(x, y, z)); };
            for (var d = 0.0113; d <= 0.024; d += 0.0008) add(ux * d, uy * d);
            for (var th = 0; th <= 8; th += 0.2) { var r9 = 0.0034 * Math.exp(-0.17 * th), a9 = Math.PI + f * th; add(ux * (0.0274 + Math.cos(a9) * r9) + vx * Math.sin(a9) * r9, uy * (0.0274 + Math.cos(a9) * r9) + vy * Math.sin(a9) * r9); }
            fr2.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cur), 120, 0.0006, 5, false), new THREE.Matrix4()]); var ce = cur[cur.length - 1]; fr2.push([new THREE.SphereGeometry(0.0009, 8, 6), new THREE.Matrix4().makeTranslation(ce.x, ce.y, ce.z)]); }
          for (var lp = 0; lp < 4; lp++) { var la = lp / 4 * 6.283 + Math.PI / 2; for (var st = 0; st < 5; st++) { var d = 0.022 + st * 0.0095, sz2 = 0.0021 - st * 0.0003; var pz = onFace(Math.cos(la) * d, Math.sin(la) * d, f); if (pz === null) continue; pz += f * sz2 * 0.25; pave2.push([new THREE.OctahedronGeometry(sz2, 0), new THREE.Matrix4().makeTranslation(Math.cos(la) * d, Math.sin(la) * d, pz)]);
            fr2.push([new THREE.TorusGeometry(sz2 * 1.15, 0.00035, 4, 12), new THREE.Matrix4().makeTranslation(Math.cos(la) * d, Math.sin(la) * d, pz)]); } } });
        return merge(fr2); })(), centreG = moonG.clone(); centreG.rotateX(Math.PI / 2); centreG.scale(0.78, 0.78, 0.78);
      var amCore = new THREE.MeshPhongMaterial({ color: '#9b4fe0', emissive: new THREE.Color('#2a0a48'), specular: new THREE.Color('#ffffff'), shininess: 220, envMap: rEnvR, refractionRatio: 0.62, reflectivity: 0.9, combine: THREE.MultiplyOperation, flatShading: true });
      amCore.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'vec3 an = normalize(normal), av = normalize(vViewPosition); float ar = abs(dot(an, av)), az = fract(sin(dot(floor(an * 9.0), vec3(12.9, 78.2, 37.7))) * 43758.5); gl_FragColor = vec4( outgoingLight * mix(vec3(0.42, 0.14, 0.62), vec3(1.15, 0.95, 1.25), pow(ar, 3.0)) * (0.7 + 0.6 * az), 1.0 );'); };
      var amSkin = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, metalness: 0, clearcoat: 1, clearcoatRoughness: 0, envMap: metalEnv, envMapIntensity: 1.6, flatShading: true, transparent: true, opacity: 0.18, depthWrite: false });
      var paveG = merge(pave2), dressStar = function (m) { m.add(new THREE.Mesh(starFrame, silverM)); m.add(new THREE.Mesh(paveG, gemMs[2])); [-1, 1].forEach(function (f) { var cg2 = new THREE.Group(); cg2.add(new THREE.Mesh(centreG, amCore), new THREE.Mesh(centreG, amSkin)); cg2.position.z = f * 0.0085; if (f < 0) cg2.rotation.y = Math.PI; m.add(cg2); }); };
      var heart = new THREE.Mesh(starG, starM); heart.position.copy(mTop).addScaledVector(Sd, Math.cos(phC + Math.PI) * 0.035).addScaledVector(UP, Math.sin(phC + Math.PI) * 0.035); heart.scale.setScalar(1.3); scene.add(heart); dressStar(heart); crowns.forEach(function (c) { dressStar(c.m); }); finStars.forEach(dressStar);
      var mGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintT, color: '#d6e0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); mGlow.position.copy(heart.position); mGlow.scale.setScalar(0.5); mGlow.renderOrder = 9; scene.add(mGlow);
      var thread = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 4); thread.translate(0, -0.5, 0);
      for (var ch = 0; ch < 11; ch++) { var ck = 10 + ch * 4, hp2 = inner[ck], len = 0.18 + 0.22 * Math.sin(ch / 10 * Math.PI) + (ch % 2) * 0.06, cg = new THREE.Group(); cg.position.copy(hp2); scene.add(cg);
        var th3 = new THREE.Mesh(thread, ringM); th3.scale.y = len; cg.add(th3); var st = new THREE.Mesh(charmG, ch % 3 ? starM : gemMs[ch % 2]); st.position.y = -len - 0.02; cg.add(st); chimes.push({ g: cg, c: st, ph: ch * 0.9 }); }
      var RN = 260, rG = new THREE.BufferGeometry(), refl = []; rG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RN * 3), 3)); rG.setAttribute('color', new THREE.BufferAttribute(new Float32Array(RN * 3), 3));
      for (var rn = 0; rn < RN; rn++) { var sd2 = dr() < 0.5 ? -1 : 1, rp = dAt(0.3 + dr() * (DL - 0.2), sd2 * (DW / 2 + 0.15 + Math.pow(dr(), 1.6) * 1.8), WY + 0.008); refl.push(rp); rG.attributes.position.setXYZ(rn, rp.x, rp.y, rp.z); }
      var rPts = new THREE.Points(rG, new THREE.PointsMaterial({ map: glintT, size: 0.06, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); rPts.frustumCulled = false; rPts.renderOrder = 7; scene.add(rPts);
      return { update: function (t, night) {
        gapM.color.setRGB(0.35 + night * 0.2, 0.4 + night * 0.2, 0.9 + night * 0.1).multiplyScalar(0.75 + 0.25 * Math.sin(t * 0.9)); grooveM.emissiveIntensity = 0.12 + night * 0.5; glyphM.opacity = (0.8 + night * 0.2) * (0.8 + 0.2 * Math.sin(t * 1.4)); runeT.offset.y = -t * 0.03;
        crowns.forEach(function (c, i) { c.piv.position.copy(c.m.position); c.piv.rotation.y = t * 0.3 + i; c.moons.forEach(function (m) { var a = t * (1.2 + m[1] * 0.2) + m[1]; m[0].position.set(Math.cos(a) * m[2], 0, Math.sin(a) * m[2]); m[0].rotation.y = t * 2; }); });
        orbs.forEach(function (o) { o.o.position.set(o.p.x + Math.sin(t * 0.3 + o.ph) * 0.15, o.p.y + Math.sin(t * 0.7 + o.ph) * 0.08, o.p.z + Math.cos(t * 0.25 + o.ph) * 0.15); o.o.rotation.y = t * 0.05 + o.ph; o.dg.position.copy(o.o.position); o.dg.rotation.y = t * 0.12; o.ml.rotation.y = t * 0.6 + o.ph; o.dust.material.opacity = 0.35 + night * 0.4; o.h.material.opacity = 0.55 + night * 0.4 + 0.06 * Math.sin(t * 1.3 + o.ph); o.g.material.opacity = 0.15 + night * 0.8; });
        var rc = rG.attributes.color; for (var ri = 0; ri < RN; ri++) { var rb = (0.15 + 0.85 * Math.pow(Math.max(0, Math.sin(t * (0.8 + (ri % 7) * 0.15) + ri * 2.7)), 6)) * (0.5 + night * 0.7); rc.setXYZ(ri, rb * 0.8, rb * 0.85, rb); } rc.needsUpdate = true;
        chimes.forEach(function (c) { c.g.rotation.z = Math.sin(t * 1.1 + c.ph) * 0.14; c.g.rotation.x = Math.sin(t * 0.9 + c.ph * 1.6) * 0.1; c.c.rotation.y = Math.atan2(dU.x, dU.z) + Math.sin(t * 0.8 + c.ph) * 0.5; }); heart.rotation.y = Math.atan2(dU.x, dU.z) + Math.sin(t * 0.6) * 0.35; mGlow.material.opacity = 0.35 + night * 0.55 + 0.1 * Math.sin(t * 1.7); mGlow.material.rotation = t * 0.05;
        friezeM.emissiveIntensity = (0.6 + night * 1.0) * (0.85 + 0.15 * Math.sin(t * 0.7));
        hornM.emissiveIntensity = moonFaceM.emissiveIntensity = 0.1 + night * 0.7;
        charms.forEach(function (c) { c.g.rotation.z = Math.sin(t * 1.3 + c.ph) * 0.18; c.g.rotation.x = Math.sin(t * 1.1 + c.ph * 1.7) * 0.12; c.c.rotation.y = Math.atan2(dU.x, dU.z) + Math.PI / 2 + Math.sin(t * 0.7 + c.ph) * 0.6; });
        woodMat.emissiveIntensity = 0.9 + night * 1.4; silverM.emissiveIntensity = 0.05 + night * 0.3; moonM.emissiveIntensity = (0.25 + night * 0.7) * (0.85 + 0.15 * Math.sin(t * 0.8)); ropeMat.emissiveIntensity = 0.6 + night * 0.8; starM.emissiveIntensity = 0.25 + night * 0.9 + 0.08 * Math.sin(t * 1.5); ballM.emissiveIntensity = 0.16 + night * 0.6;
        crowns.forEach(function (c) { c.m.rotation.y = Math.atan2(dU.x, dU.z) + Math.sin(t * 0.5 + c.ph) * 0.5; c.m.position.y = c.y + Math.sin(t * 1.1 + c.ph) * 0.012; c.gl.position.y = c.m.position.y; var tw = 0.75 + 0.25 * Math.sin(t * 2.3 + c.ph) + 0.4 * Math.pow(Math.max(0, Math.sin(t * 0.7 + c.ph * 3)), 12); c.gl.scale.setScalar(c.s * tw); c.gl.material.opacity = 0.2 + night * 0.8; c.gl.material.rotation = t * 0.1 + c.ph; });
        pool.forEach(function (pm, i) { pm.material.opacity = (0.18 + night * 0.35) * (0.8 + 0.2 * Math.sin(t * 0.8 + i)); });
        var pp = dG.attributes.position, pc = dG.attributes.color;
        dust.forEach(function (q, i) { var k = (t * q.sp + q.off) % 1, p = dAt(q.al + Math.sin(t * 0.3 + q.sw) * 0.05, q.ac + Math.sin(t * 0.4 + q.sw * 2) * 0.06 * k, DY + 0.03 + k * 1.1); pp.setXYZ(i, p.x, p.y, p.z);
          var b = Math.min(1, k * 6) * Math.pow(1 - k, 1.4) * (0.25 + 0.3 * Math.pow(0.5 + 0.5 * Math.sin(t * 3 + i), 3) + Math.pow(Math.max(0, Math.sin(t * 0.9 + i * 2.1) * Math.sin(t * 2.4 + i)), 8)) * (0.8 + night * 0.8);
          pc.setXYZ(i, b * (0.75 + q.hue * 0.2), b * (0.8 + q.hue * 0.1), b); });
        pp.needsUpdate = true; pc.needsUpdate = true;
      } };
    })();

    // Glowing stones
    var lakeStones = (function () { var sr = rand(4242), P = [], N = [], C = [], G = [], H = [], D2 = [], I = [], LP = [], halos = [], bedRay = new THREE.Raycaster(), cols = [[0.35, 0.95, 0.9], [0.62, 0.45, 1], [0.4, 0.6, 1], [1, 0.5, 0.8], [0.55, 0.9, 1]];
      var nz = function (x, y, z, s) { return Math.sin(x * 3.1 * s + s) * Math.sin(y * 2.7 * s + 1.3) * Math.sin(z * 3.3 * s + 2.1) + 0.5 * Math.sin(x * 7.3 * s + y * 5.1) * Math.sin(z * 6.7 * s + 0.7); };
      for (var k = 0; k < 90; k++) { var t = 0.08 + Math.sqrt(sr()) * 0.82, a = sr() * 6.283, pp = polar(t, a), gx = pp[0], gz = pp[1], gy = groundHeight(gx, gz, FARM), dep = WY - gy; if (dep < 0.08) continue;
        var sc = 0.05 + Math.pow(sr(), 2.2) * 0.2, fl = 0.45 + sr() * 0.3, gc = cols[Math.floor(sr() * cols.length)], ph = sr() * 6.283, rot = sr() * 6.283, seed = 1 + sr() * 3, vein = 2.5 + sr() * 3, tint = 0.1 + sr() * 0.16, el = 1 + sr() * 0.5, rock = [[0.95, 0.92, 0.88], [0.8, 0.82, 0.9], [1, 0.9, 0.78], [0.85, 0.88, 0.85]][Math.floor(sr() * 4)];
        var g = new THREE.SphereGeometry(1, 56, 36), q = g.attributes.position, v = new THREE.Vector3(), base = P.length / 3; g.index.array.forEach(function (ix) { I.push(ix + base); });
        for (var i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); var d = 1 + 0.09 * Math.sin(v.x * 2.1 + seed) * Math.sin(v.z * 1.7 + seed * 2) + 0.05 * Math.sin(v.y * 3.3 + v.x * 2.4 + seed * 3) + 0.01 * Math.sin(v.x * 9 + v.y * 7 + seed) * Math.sin(v.z * 8 + seed);
          var lx = v.x * d * sc * el, ly = v.y * d * sc * fl, lz = v.z * d * sc, cr = Math.cos(rot), sn = Math.sin(rot);
          P.push(gx + lx * cr - lz * sn, gy + ly + sc * fl * 0.35, gz + lx * sn + lz * cr);
          var shade = tint * (0.62 + 0.45 * Math.max(0, v.y)) * (v.y < -0.15 ? 0.7 : 1), alg = Math.max(0, Math.min(1, (-v.y - 0.05) * 2.5)) * (0.5 + 0.5 * Math.sin(v.x * 6 + seed) * Math.sin(v.z * 5 + seed)); var rk = [rock[0] * (1 - alg * 0.35), rock[1] * (1 - alg * 0.1), rock[2] * (1 - alg * 0.5)]; C.push(shade * rk[0], shade * rk[1], shade * rk[2]); G.push(gc[0], gc[1], gc[2]); H.push(ph); D2.push(dep); LP.push(v.x * el + seed * 3.1, v.y * fl + seed * 1.7, v.z + seed * 2.3); }
        var hs = sc * 5 + dep * 0.2, hg = new THREE.PlaneGeometry(1, 1, 12, 12).rotateX(-Math.PI / 2), hq = hg.attributes.position; for (var hi = 0; hi < hq.count; hi++) { var hx = gx + hq.getX(hi) * hs, hz = gz + hq.getZ(hi) * hs; bedRay.set(new THREE.Vector3(hx, 5, hz), new THREE.Vector3(0, -1, 0)); var bh = bedRay.intersectObject(bed)[0]; hq.setXYZ(hi, hx, (bh ? bh.point.y : groundHeight(hx, hz, FARM)) + 0.012, hz); }
        var hl = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ map: lampGlowTex, color: new THREE.Color(gc[0], gc[1], gc[2]), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
        hl.renderOrder = 7; scene.add(hl); halos.push([hl, ph]); }
      var sg = new THREE.BufferGeometry(); sg.setIndex(I); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); sg.setAttribute('aGlow', new THREE.Float32BufferAttribute(G, 3)); sg.setAttribute('aPh', new THREE.Float32BufferAttribute(H, 1)); sg.setAttribute('aDep', new THREE.Float32BufferAttribute(D2, 1)); sg.setAttribute('aL', new THREE.Float32BufferAttribute(LP, 3)); sg.computeVertexNormals();
      var uK = { value: 1 }, sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, envMap: rEnvC, envMapIntensity: 0.35 });
      sm.onBeforeCompile = function (sh) { sh.uniforms.uTime = grassTime; sh.uniforms.uK = uK;
        sh.vertexShader = 'attribute vec3 aGlow; attribute float aPh; attribute float aDep; attribute vec3 aL; varying vec3 vGlow; varying float vPh; varying float vDep; varying vec3 vL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlow = aGlow; vPh = aPh; vDep = aDep; vL = aL;');
        sh.fragmentShader = 'uniform float uTime; uniform float uK; varying vec3 vGlow; varying float vPh; varying float vDep; varying vec3 vL;\nfloat h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\nfloat n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float m1 = n3(vL * 1.3), m2 = n3(vL * 3.5 + 2.0), m3 = n3(vL * 11.0), m4 = n3(vL * 33.0), m5 = n3(vL * 95.0); vec3 warm = vec3(1.08, 1.0, 0.88), cool = vec3(0.86, 0.94, 1.06); diffuseColor.rgb *= mix(cool, warm, smoothstep(0.3, 0.7, m1)); diffuseColor.rgb *= 0.68 + 0.5 * m2 + 0.24 * (m3 - 0.5) + 0.12 * (m4 - 0.5) + 0.06 * (m5 - 0.5); float band = smoothstep(0.45, 0.55, fract(vL.y * 2.3 + m2 * 0.9)) * smoothstep(0.65, 0.45, fract(vL.y * 2.3 + m2 * 0.9)); diffuseColor.rgb *= 1.0 - band * 0.12; float sp1 = n3(vL * 140.0), sp2 = n3(vL * 140.0 + 13.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.7, 0.66), smoothstep(0.78, 0.92, sp1) * 0.18); diffuseColor.rgb *= 1.0 - smoothstep(0.76, 0.92, sp2) * 0.22; diffuseColor.rgb *= 0.85 + 0.3 * smoothstep(0.2, 0.8, n3(vL * 0.7 + 4.0));').replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'float wk = 1.0 - exp(-vDep * 1.5); gl_FragColor = vec4( mix(outgoingLight - totalEmissiveRadiance, vec3(0.01, 0.04, 0.045), wk * 0.92) + totalEmissiveRadiance * (1.0 + wk * 1.2), 1.0 );').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n vec3 wq = vL + vec3(n3(vL * 4.0), n3(vL * 4.0 + 5.2), n3(vL * 4.0 + 9.7)) * 0.35; float rg = 1.0 - abs(n3(wq * 2.0) * 2.0 - 1.0), rg2 = 1.0 - abs(n3(wq * 6.0 + 3.0) * 2.0 - 1.0), rg3 = 1.0 - abs(n3(wq * 15.0 + 8.0) * 2.0 - 1.0); float tex = 0.55 + 0.45 * n3(vL * 40.0), core = smoothstep(0.972, 0.992, rg) * tex, seep = smoothstep(0.88, 0.99, rg) * 0.22, hair = smoothstep(0.975, 0.995, rg2) * 0.5 * smoothstep(0.75, 0.95, rg) + smoothstep(0.985, 0.998, rg3) * 0.3 * smoothstep(0.85, 0.97, rg2), fleck = smoothstep(0.93, 0.99, n3(vL * 160.0)) * 0.12; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.78, 0.8), (core + hair) * 0.35); totalEmissiveRadiance += vGlow * (core * 1.1 + seep + hair + fleck) * uK * (0.75 + 0.25 * sin(uTime * 0.9 + vPh + vL.x * 2.0));'); };
      var stoneMesh = new THREE.Mesh(sg, sm); stoneMesh.renderOrder = 6; scene.add(stoneMesh);
      return { update: function (t, night) { uK.value = 2.8 + night * 2.6; halos.forEach(function (h) { h[0].material.opacity = (0.4 + night * 0.5) * (0.75 + 0.25 * Math.sin(t * 0.9 + h[1])); }); } };
    })();

    // Water lilies
    function petalTex(tip, base) {
      return paint(128, 256, function (g, w, h) {
        var gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, base); gr.addColorStop(0.22, '#fbfaf2'); gr.addColorStop(0.62, '#ffffff'); gr.addColorStop(1, tip);
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 20; i++) {                                   // fine veins running from base to tip
          var k = (i / 19 - 0.5) * 2; g.strokeStyle = 'rgba(160,150,170,' + (0.14 + r() * 0.1) + ')'; g.lineWidth = 1.4;
          g.beginPath(); g.moveTo(w / 2 + k * 6, h); g.bezierCurveTo(w / 2 + k * w * 0.55, h * 0.65, w / 2 + k * w * 0.5, h * 0.3, w / 2 + k * 10, 2); g.stroke();
        }
        var sd = g.createLinearGradient(0, 0, w, 0); sd.addColorStop(0, 'rgba(160,150,175,.45)'); sd.addColorStop(0.3, 'rgba(255,255,255,0)'); sd.addColorStop(0.5, 'rgba(120,110,130,.12)'); sd.addColorStop(0.7, 'rgba(255,255,255,0)'); sd.addColorStop(1, 'rgba(160,150,175,.45)');
        g.fillStyle = sd; g.fillRect(0, 0, w, h);
      }, true);
    }
    var lilyTex = [petalTex('#f8eef2', '#d8e2b8'), petalTex('#e9799f', '#efd2dc')];
    var sepalTex = paint(128, 256, function (g, w, h) {                 // green outside, with pink-white margins
      g.fillStyle = '#6d8a3e'; g.fillRect(0, 0, w, h);
      var m = g.createLinearGradient(0, 0, w, 0); m.addColorStop(0, 'rgba(235,215,220,.85)'); m.addColorStop(0.2, 'rgba(235,215,220,0)'); m.addColorStop(0.8, 'rgba(235,215,220,0)'); m.addColorStop(1, 'rgba(235,215,220,.85)');
      g.fillStyle = m; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 300; i++) { g.fillStyle = 'rgba(40,60,20,' + (0.05 + r() * 0.1) + ')'; g.fillRect(r() * w, r() * h, 1, 2 + r() * 5); }
    }, true);
    function petalG(len, wid, cup, lift) {                              // a boat-shaped petal: narrow base, full middle, softly pointed tip
      var NU = 8, NV = 14, pos = [], uv = [], idx = [];
      for (var j = 0; j <= NV; j++) for (var i = 0; i <= NU; i++) {
        var v = j / NV, u = i / NU * 2 - 1, hw = v < 0.45 ? wid * (0.22 + 0.78 * Math.sin(v / 0.45 * Math.PI / 2)) : wid * Math.sqrt(Math.max(0, 1 - Math.pow((v - 0.45) / 0.55, 2.4)));
        var x = u * hw, z = cup * u * u * Math.sin(Math.PI * Math.min(1, v * 1.2)) + lift * v * v - 0.004 * Math.cos(u * 1.57);
        pos.push(x, v * len, z); uv.push(0.5 + u * 0.5, v);
      }
      for (var j2 = 0; j2 < NV; j2++) for (var i2 = 0; i2 < NU; i2++) { var a = j2 * (NU + 1) + i2, b = a + NU + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    }
    function merge(parts, colors) {                                       // many small pieces as one mesh
      var P = [], N = [], U = [], C = [], I = [], off = 0, nm = new THREE.Matrix3();
      parts.forEach(function (pt, k) {
        var g = pt[0].index ? pt[0] : pt[0], p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, v = new THREE.Vector3();
        nm.getNormalMatrix(pt[1]);
        for (var i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(pt[1]); P.push(v.x, v.y, v.z);
          if (colors) { var c = pt[2] === 'own' ? [g.attributes.color.getX(i), g.attributes.color.getY(i), g.attributes.color.getZ(i)] : typeof pt[2] === 'function' ? pt[2](v.x, v.y, v.z) : (pt[2] || [1, 1, 1]); C.push(c[0], c[1], c[2]); }
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
          U.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
        }
        if (g.index) for (var j = 0; j < g.index.count; j++) I.push(g.index.getX(j) + off); else for (var j2 = 0; j2 < p.count; j2++) I.push(j2 + off);
        off += p.count;
      });
      var m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      if (colors) m.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); m.setIndex(I); return m;
    }
    var lM = new THREE.Matrix4(), lQ = new THREE.Quaternion(), lE = new THREE.Euler(), lP = new THREE.Vector3(), lS = new THREE.Vector3();
    function placed(yaw, tilt, roll, y, s, out) {                          // turned round the middle, leaning out from it
      lE.set(0, yaw, 0); var qy = new THREE.Quaternion().setFromEuler(lE); lE.set(-tilt, 0, roll); lQ.setFromEuler(lE); qy.multiply(lQ);
      lP.set(0, y, 0); lS.set(s, s, s); return (out || new THREE.Matrix4()).compose(lP, qy, lS);
    }
    var crownGeo = (function () {                                         // stamens curling in round a ridged golden disc
      var parts = [], fil = new THREE.CylinderGeometry(0.003, 0.0045, 1, 5, 5); fil.translate(0, 0.5, 0);
      var fp = fil.attributes.position; for (var i = 0; i < fp.count; i++) { var y = fp.getY(i); fp.setZ(i, fp.getZ(i) + y * y * 0.012); } fil.computeVertexNormals();
      var anth = new THREE.SphereGeometry(1, 6, 5); anth.scale(0.0055, 0.015, 0.005);
      for (var k = 0; k < 90; k++) {
        var ring = k % 3, yaw = k / 90 * Math.PI * 2 * 3 + ring * 0.2, len = 0.05 + ring * 0.012 - r() * 0.006, tilt = 0.6 - ring * 0.2 + (r() - 0.5) * 0.15;
        var m = placed(yaw, tilt, 0, 0.012, 1); m.multiply(new THREE.Matrix4().makeTranslation(0, 0, -(0.018 + ring * 0.006)));
        var fm = m.clone().multiply(new THREE.Matrix4().makeScale(1, len, 1));
        parts.push([fil, fm, ring === 0 ? [1, 0.86, 0.42] : [0.98, 0.78, 0.2]]);
        var tip = new THREE.Vector3(0, len, 0.012).applyMatrix4(m);
        var am = placed(yaw, tilt - 0.5, 0, 0, 1); am.setPosition(tip); parts.push([anth, am, [0.93, 0.62, 0.1]]);
      }
      var disc = new THREE.LatheGeometry([[0, 0.01], [0.012, 0.008], [0.019, 0.012], [0.021, 0.016], [0.018, 0.017]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 18);
      parts.push([disc, new THREE.Matrix4(), [0.95, 0.8, 0.3]]);
      var ray = new THREE.BoxGeometry(0.002, 0.003, 0.016); ray.translate(0, 0, 0.009);
      for (var j = 0; j < 16; j++) parts.push([ray, placed(j / 16 * Math.PI * 2, 0.15, 0, 0.0135, 1), [0.98, 0.7, 0.15]]);
      return merge(parts, true);
    })();
    var crownMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: new THREE.Color('#704000'), emissiveIntensity: 0.25 });
    var sepalG = petalG(0.17, 0.045, 0.014, 0.012), petalOut = petalG(0.17, 0.045, 0.03, 0.035), petalIn = petalG(0.14, 0.038, 0.034, 0.04);
    var lilyMats = lilyTex.map(function (tx) { return new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: 0.65, emissive: new THREE.Color('#ffffff'), emissiveMap: tx, emissiveIntensity: 0.05 }); });
    var sepalMat = new THREE.MeshStandardMaterial({ map: sepalTex, side: THREE.DoubleSide, roughness: 0.5 });
    function lily(pink) {
      var f = new THREE.Group(), open = 0.85 + r() * 0.3, sp = [], pp = [];
      for (var s = 0; s < 4; s++) sp.push([sepalG, placed(s / 4 * Math.PI * 2 + 0.4, Math.min(1.52, 1.45 * open), (r() - 0.5) * 0.1, 0.002, 1)]);
      [[12, 1.3, petalOut, 1], [10, 0.98, petalOut, 0.95], [8, 0.66, petalIn, 0.9], [6, 0.38, petalIn, 0.8]].forEach(function (ring, ri) {
        for (var i = 0; i < ring[0]; i++) pp.push([ring[2], placed((i + ri * 0.5) / ring[0] * Math.PI * 2 + (r() - 0.5) * 0.12, Math.min(1.5, ring[1] * open) + (r() - 0.5) * 0.1, (r() - 0.5) * 0.12, 0.004 + ri * 0.006, ring[3] * (0.9 + r() * 0.18))]);
      });
      var sm = new THREE.Mesh(merge(sp), sepalMat), pm = new THREE.Mesh(merge(pp), lilyMats[pink ? 1 : 0]), cm = new THREE.Mesh(crownGeo, crownMat);
      sm.castShadow = pm.castShadow = true; cm.position.y = 0.014; cm.scale.setScalar(1.35); f.add(sm, pm, cm);
      return f;
    }
    function bud() {                                                    // a closed bud on its stem, just above the water
      var b = new THREE.Group();
      var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.12, 6), sepalMat); stem.position.y = 0.04; b.add(stem);
      var head = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.03, 0.02], [0.036, 0.06], [0.026, 0.1], [0, 0.14]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 12), new THREE.MeshStandardMaterial({ color: '#7c8a45', roughness: 0.5 }));
      head.position.y = 0.09; b.add(head);
      for (var i = 0; i < 4; i++) { var tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#f4d2de', roughness: 0.5 })); tip.position.set(Math.cos(i * 1.57) * 0.012, 0.2, Math.sin(i * 1.57) * 0.012); b.add(tip); }
      return b;
    }
    var flowers = [];
    pads.forEach(function (p, i) {
      if (p.s < 0.2) return;
      if (i % 5 === 1) { var fl = lily(r() < 0.35); fl.scale.setScalar(0.9 + r() * 0.35); scene.add(fl); flowers.push({ f: fl, pad: p, lily: true }); }
      else if (i % 9 === 4) { var bd = bud(); bd.scale.setScalar(0.9 + r() * 0.3); scene.add(bd); flowers.push({ f: bd, pad: p }); }
    });
    // Glowing pollen
    var lilyHalo = [], PL = 22, polS = [], polR = rand(512);
    flowers.forEach(function (f, fi) { if (!f.lily) return;
      var h = new THREE.Sprite(new THREE.SpriteMaterial({ map: lampGlowTex, color: '#ffc95a', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })); h.renderOrder = 8; h.position.y = 0.05; h.scale.set(0.3, 0.3, 1); f.f.add(h); lilyHalo.push(h);
      for (var k = 0; k < PL; k++) polS.push({ f: f.f, off: polR(), sp: 0.05 + polR() * 0.05, a: polR() * 6.28, sw: 0.5 + polR(), warm: polR() }); });
    var polG = new THREE.BufferGeometry(); polG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, polS.length) * 3), 3)); polG.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Math.max(1, polS.length) * 3), 3));
    var pollen = new THREE.Points(polG, new THREE.PointsMaterial({ map: frogSparkT, size: 0.04, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); pollen.frustumCulled = false; pollen.renderOrder = 8; scene.add(pollen);
    var lilyPollen = { update: function (t, night) {
      var pp = polG.attributes.position, pc = polG.attributes.color, glow = 0.75 + 0.25 * Math.sin(t * 0.9);
      crownMat.emissive.setRGB(1, 0.62, 0.18); crownMat.emissiveIntensity = (1.3 + night * 0.8) * glow;
      lilyHalo.forEach(function (h, i) { h.material.opacity = (0.35 + night * 0.35) * (0.8 + 0.2 * Math.sin(t * 0.9 + i)); });
      polS.forEach(function (q, i) { var k = (t * q.sp + q.off) % 1, sc = q.f.scale.x, a = q.a + k * 0.8 + Math.sin(t * 0.37 + i * 1.3) * 0.5, rr = (0.015 + k * 0.08 + 0.01 * Math.sin(t * 0.9 + i)) * sc, y = (0.04 + k * 0.32) * sc;
        pp.setXYZ(i, q.f.position.x + Math.cos(a) * rr + Math.sin(t * 0.5 + q.sw * 3) * k * 0.03, q.f.position.y + y, q.f.position.z + Math.sin(a) * rr);
        var b = Math.min(1, k * 8) * Math.pow(1 - k, 1.5) * (0.25 + 0.35 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.9 * q.sw + i), 3) + 1.2 * Math.pow(Math.max(0, Math.sin(t * 0.8 + i * 2.3) * Math.sin(t * 2.6 * q.sw + i)), 6)) * (1.3 + night * 0.6);
        pc.setXYZ(i, b, b * (0.88 + q.warm * 0.08), b * (0.62 + q.warm * 0.15)); });
      pp.needsUpdate = true; pc.needsUpdate = true;
    } };

    // Fish
    var KOI = [
      { deep: '#1a2c5a', pale: '#cfe6ff', fin1: '#9fe4ff', fin2: '#c8a8ff', glow: '#62d4ff', hue: 0.55 },   // Moonveil
      { deep: '#2a0c4a', pale: '#e6c6ff', fin1: '#c78bff', fin2: '#ff7ad9', glow: '#b26bff', hue: 0.78 },   // Amethyst
      { deep: '#5a1430', pale: '#ffe2ec', fin1: '#ff8fbd', fin2: '#ffd3a0', glow: '#ff6fae', hue: 0.95 },   // Rose
      { deep: '#5a2a06', pale: '#fff1c8', fin1: '#ffc65a', fin2: '#ff7a3a', glow: '#ffb33c', hue: 0.1 },    // Sunfire
      { deep: '#06343a', pale: '#c8fff0', fin1: '#5effd0', fin2: '#7ab8ff', glow: '#3cf2c8', hue: 0.46 }    // Aurora
    ];
    function hbn(u) { return u < 0.05 ? hb(0.05) * Math.sqrt(Math.max(0, u) / 0.05) : hb(u); }
    function hb(u) { return 0.058 * (Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u), 0.6)), 0.85) * 0.86 + u * 0.14); }
    var WX = 0.172, MH = 0;
    function WA(sd) { return sd > 0 ? Math.PI / 2 + 0.5 : Math.PI * 1.5 - 0.5; }
    function whiskerRoot(sd) {
      var u = (0.2 - WX) / 0.4, hy = hb(u) + 0.0005, hz = hy * (0.7 - 0.12 * u), a = WA(sd);
      var y = Math.cos(a) * hy * 0.92 - hy * 0.08, z = Math.sin(a) * hz, n = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
      return { p: new THREE.Vector3(WX + 0.004, y + n.y * MH, z + n.z * MH), n: n };
    }
    var koiBody = (function () {
      var NU = 72, NA = 44, pos = [], uv = [], idx = [];
      for (var i = 0; i <= NU; i++) for (var j = 0; j <= NA; j++) {
        var u = Math.pow(i / NU, 1.3), a = j / NA * Math.PI * 2, hy = hbn(u) + 0.0005, hz = hy * (0.7 - 0.12 * u);
        var y = Math.cos(a) * hy * (Math.cos(a) < 0 ? 0.92 : 1) - hy * 0.08, z = Math.sin(a) * hz, x = 0.2 - u * 0.4;
        if (u < 0.06) { var k = u / 0.06; y *= 0.6 + 0.4 * k; z *= 0.75 + 0.25 * k; }
        [-1, 1].forEach(function (sd) {
          var da = Math.atan2(Math.sin(a - WA(sd)), Math.cos(a - WA(sd))), w = Math.exp(-Math.pow((x - WX) / 0.013, 2) - Math.pow(da / 0.42, 2));
          y += Math.cos(a) * MH * w; z += Math.sin(a) * MH * w; x += 0.004 * w;
        });
        var vv = j / NA, lv = vv < 0.5 ? 0.25 : 0.75, dyP = (vv - lv) * 256, lift = 0;
        if (Math.abs(dyP) < 26) { var ue = (50.8 + Math.sqrt(900 - dyP * dyP)) / 512, kk = Math.min(1, Math.max(0, (ue - u) / 0.006)) * Math.min(1, Math.max(0, (u - 0.085) / 0.03)) * Math.min(1, (26 - Math.abs(dyP)) / 6); lift += 0.0011 * kk - 0.0008 * Math.exp(-Math.pow((u - ue - 0.006) / 0.004, 2)) * Math.min(1, (26 - Math.abs(dyP)) / 6); }   // and a shallow groove behind it
        var ea = vv < 0.5 ? Math.PI / 2 : Math.PI * 1.5, dE = Math.atan2(Math.sin(a - ea), Math.cos(a - ea));
        lift += 0.0014 * Math.exp(-Math.pow((u - 0.075) / 0.018, 2) - Math.pow((Math.abs(dE) - 0.62) / 0.16, 2)) * (Math.cos(a) > Math.cos(ea) - 0.01 ? 1 : 0);
        lift += 0.0012 * Math.exp(-Math.pow((u - 0.1) / 0.03, 2) - Math.pow((Math.abs(dE) - 0.75) / 0.3, 2)) * (Math.cos(a) < 0 ? 1 : 0);   // cheek below it
        y += Math.cos(a) * lift; z += Math.sin(a) * lift;
        pos.push(x, y, z); uv.push(u, j / NA);
      }
      for (var i2 = 0; i2 < NU; i2++) for (var j2 = 0; j2 < NA; j2++) { var A = i2 * (NA + 1) + j2, B = A + NA + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      var nm = g.attributes.normal; for (var i3 = 0; i3 <= NU; i3++) { var s0 = i3 * (NA + 1), s1 = s0 + NA, nx = nm.getX(s0) + nm.getX(s1), ny = nm.getY(s0) + nm.getY(s1), nz = nm.getZ(s0) + nm.getZ(s1), l = Math.hypot(nx, ny, nz) || 1; nm.setXYZ(s0, nx / l, ny / l, nz / l); nm.setXYZ(s1, nx / l, ny / l, nz / l); }
      return g;
    })();
    var koiFins = (function () {                                          // long silk fins that trail and flutter
      function fin(pts) { var s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i += 2) s.quadraticCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); return new THREE.ShapeGeometry(s, 18); }
      function uvUp(g, up) { g.computeBoundingBox(); var b = g.boundingBox, p = g.attributes.position, uv = g.attributes.uv; for (var i = 0; i < p.count; i++) { var k = (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1); uv.setXY(i, up ? 1 - k : k, (p.getX(i) - b.min.x) / (b.max.x - b.min.x || 1)); } return g; }   // the fin's base (at the body) is the right of the texture
      function uvBase(g) { return uvUp(g, true); }
      function uvBox(g) { g.computeBoundingBox(); var b = g.boundingBox, p = g.attributes.position, uv = g.attributes.uv; for (var i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x || 1), (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1)); return g; }
      var tail = uvBox(fin([[-0.18, 0.012], [-0.3, 0.13], [-0.5, 0.17], [-0.66, 0.16], [-0.7, 0.1], [-0.58, 0.07], [-0.5, 0.02], [-0.47, 0], [-0.5, -0.02], [-0.58, -0.07], [-0.7, -0.1], [-0.66, -0.16], [-0.5, -0.17], [-0.3, -0.13], [-0.18, -0.012]]));
      var dorsal = uvBase(fin([[0.09, hb(0.3) * 0.9], [0.02, hb(0.45) + 0.08], [-0.14, hb(0.8) + 0.1], [-0.3, 0.1], [-0.33, 0.05], [-0.2, hb(0.88) + 0.01], [-0.14, hb(0.82) * 0.7]]));
      var anal = uvUp(fin([[-0.06, -hb(0.65) * 0.85], [-0.12, -hb(0.72) - 0.06], [-0.3, -0.08], [-0.31, -0.04], [-0.17, -hb(0.85) * 0.8], [-0.14, -hb(0.8) * 0.8], [-0.06, -hb(0.65) * 0.85]]));
      var ribbon = uvBox(fin([[0, 0], [0.01, -0.04], [-0.06, -0.1], [-0.2, -0.16], [-0.27, -0.14], [-0.14, -0.06], [-0.05, -0.01], [-0.02, 0.005], [0, 0]]));
      var parts = [[tail, new THREE.Matrix4()], [dorsal, new THREE.Matrix4()], [anal, new THREE.Matrix4()]];
      [-1, 1].forEach(function (sd) {
        var m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(sd * 0.95, sd * 0.25, 0.1)); m.setPosition(0.105, -0.028, sd * 0.03); m.multiply(new THREE.Matrix4().makeScale(0.75, 0.75, 0.75)); parts.push([ribbon, m]);   // long side ribbons streaming back
        var m2 = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(sd * 0.45, sd * 0.1, 0.05)); m2.setPosition(-0.02, -0.045, sd * 0.015); m2.multiply(new THREE.Matrix4().makeScale(0.6, 0.6, 0.6)); parts.push([ribbon, m2]);
      });
      var crest = [];                                                     // a sheer web stretched between the back spines, dipping between them
      for (var ci = 0; ci <= 16; ci++) { var u = 0.16 + ci * 0.036, big = ci % 2 === 0, hh = big ? 0.026 + 0.034 * Math.sin(Math.PI * (ci + 0.5) / 17) : 0.013; crest.push([0.2 - u * 0.4 - Math.sin(0.35 + ci * 0.025) * hh * 0.62, hb(u) * 0.94 + Math.cos(0.35 + ci * 0.025) * hh * (big ? 0.62 : 0.3)]); }
      var cs = new THREE.Shape(); cs.moveTo(0.2 - 0.16 * 0.4, hb(0.16) * 0.8);
      crest.forEach(function (q, ci) { if (ci) { var pq = crest[ci - 1]; cs.quadraticCurveTo((pq[0] + q[0]) / 2, Math.min(pq[1], q[1]) - 0.004, q[0], q[1]); } else cs.lineTo(q[0], q[1]); });
      cs.lineTo(0.2 - 0.74 * 0.4, hb(0.74) * 0.8); cs.lineTo(0.2 - 0.16 * 0.4, hb(0.16) * 0.8);
      parts.push([uvUp(new THREE.ShapeGeometry(cs, 12), true), new THREE.Matrix4().makeTranslation(0, 0, 0.0005)]);
      [-1, 1].forEach(function (sd) {                                     // two long filaments trailing from the tail's tips, each ending in a tiny bead
        var c = new THREE.CatmullRomCurve3([[-0.66, sd * 0.155], [-0.76, sd * 0.15], [-0.86, sd * 0.1], [-0.94, sd * 0.11]].map(function (q) { return new THREE.Vector3(q[0], q[1], 0); }));
        parts.push([new THREE.TubeGeometry(c, 30, 0.0012, 4, false), new THREE.Matrix4()]);
        var bead = new THREE.SphereGeometry(0.0035, 8, 6); parts.push([bead, new THREE.Matrix4().makeTranslation(-0.94, sd * 0.11, 0)]);
      });
      return merge(parts);
    })();
    var SPINES = [];                                                      // where each spine on the back stands: position along the body, height, size
    for (var si = 0; si < 17; si++) { var bigS = si % 2 === 0; SPINES.push({ u: 0.16 + si * 0.036, h: bigS ? 0.026 + 0.034 * Math.sin(Math.PI * (si + 0.5) / 17) : 0.013, w: bigS ? 0.0065 : 0.0042, lean: 0.35 + si * 0.025 }); }
    function skinAt(v, press) {                                                   // where the body's skin is under a point: lifts it onto the skin if inside; gives the skin's normal and texture position
      var u = Math.max(0, (0.2 - v.x) / 0.4), hy = hbn(u) + 0.0005, hz = hy * (0.7 - 0.12 * u), fy = 1, fz = 1;
      if (u < 0.06) { var k = u / 0.06; fy = 0.6 + 0.4 * k; fz = 0.75 + 0.25 * k; }
      var cy = -hy * 0.08 * fy, ey = (v.y < cy ? 0.92 : 1) * hy * fy, ez = hz * fz, dy = v.y - cy, dz = v.z, q = Math.hypot(dy / ey, dz / ez);
      var tq = q < 1.004 ? 1.004 : q + (1.004 - q) * (press || 0);   // inside: lift onto the skin; outside: press down onto it
      if (tq !== q) { v.y = cy + dy / q * tq; v.z = dz / q * tq; q = tq; }
      return { n: new THREE.Vector3(0, dy / (ey * ey), dz / (ez * ez)).normalize(), u: u, v: Math.atan2(dz / ez, dy / ey) / (Math.PI * 2), q: q };
    }
    var koiSleeves = (function () {                                       // the scaled skin of the back rising round the root of each spine, so the scales flow up into it
      var P = [], N = [], UV = [], F = [], I = [], off = 0, R = 28, H = 14;
      SPINES.forEach(function (S) {
        var x = 0.2 - S.u * 0.4, y0 = hb(S.u) * 0.94 - 0.004, m = new THREE.Matrix4().makeRotationZ(S.lean); m.premultiply(new THREE.Matrix4().makeTranslation(x, y0, 0));
        var nm = new THREE.Matrix3().getNormalMatrix(m), ring = [];
        for (var j = 0; j <= H; j++) {
          var t = j / H, rr = S.w * (0.62 + 0.25 * (1 - t) + 2.0 * Math.pow(1 - t, 2.4)), yy = S.h * 0.26 * t - 0.002 * (1 - t);   // its top tucks just inside the crystal   // flares wide and flat at the bottom, hugging the spine at the top
          for (var i = 0; i <= R; i++) {
            var a = i / R * Math.PI * 2, v = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr * 0.8).applyMatrix4(m), sk = skinAt(v, Math.pow(Math.max(0, 1 - t / 0.6), 1.5));
            var tubeN = new THREE.Vector3(Math.cos(a), 0.6 * (1 - t) + 0.15, Math.sin(a)).applyMatrix3(nm).normalize(), lie = Math.pow(1 - t, 1.5);
            P.push(v.x, v.y, v.z); var fd = Math.max(0, Math.min(1, (t - 0.3) / 0.55)); F.push(fd * fd * (3 - 2 * fd)); var nn = tubeN.lerp(sk.n, lie).normalize(); N.push(nn.x, nn.y, nn.z); UV.push(sk.u, sk.v);
          }
        }
        for (var j2 = 0; j2 < H; j2++) for (var i2 = 0; i2 < R; i2++) { var A = off + j2 * (R + 1) + i2, B = A + R + 1; I.push(A, B, A + 1, B, B + 1, A + 1); }
        off += (H + 1) * (R + 1);
      });
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aFade', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I);
      return g;
    })();
    function koiCrownFor(kind, skinTex) {                                  // crystal spines down the back
      var lin = function (c) { return new THREE.Color(c).convertSRGBToLinear(); };
      var cDeep = lin(kind.deep), cPale = lin(kind.pale), cGlow = lin(kind.glow), tmp = new THREE.Color(), parts = [], cr = rand(Math.round(kind.hue * 977) + 3), skinC = lin(kind.fin1);
      if (skinTex && skinTex.image && skinTex.image.getContext) {         // the colour of this fish's back, for the skin round each spine
        var d = skinTex.image.getContext('2d').getImageData(Math.round(0.4 * skinTex.image.width), 2, 9, 9).data, r2 = 0, g2 = 0, b2 = 0;
        for (var q = 0; q < d.length; q += 4) { r2 += d[q]; g2 += d[q + 1]; b2 += d[q + 2]; }
        skinC = new THREE.Color(r2 / 81 / 255, g2 / 81 / 255, b2 / 81 / 255).convertSRGBToLinear();
      }
      function shardGeo(sides, segs, twist, curve, seed) {               // a faceted shard: each flat face catches the light its own way, banded as it grew, frosted at the root and clear at the tip
        var sr = rand(seed), g = new THREE.CylinderGeometry(0, 1, 1, sides, segs).toNonIndexed(); g.translate(0, 0.5, 0);
        var p = g.attributes.position, col = [];
        for (var i = 0; i < p.count; i++) { var y = p.getY(i), a = twist * y, cx = p.getX(i) * (1 + 0.08 * Math.sin(y * 9 + seed)), cz = p.getZ(i); p.setXYZ(i, cx * Math.cos(a) - cz * Math.sin(a) - y * y * curve, y, cx * Math.sin(a) + cz * Math.cos(a)); }
        g.computeVertexNormals();
        for (var t = 0; t < p.count; t += 3) {
          var face = 0.82 + sr() * 0.32;                                   // each facet a little lighter or darker
          for (var v = 0; v < 3; v++) {
            var y2 = p.getY(t + v), band = 1 - 0.28 * Math.pow(Math.max(0, Math.cos((y2 - 0.12) * 26)), 16) * (y2 < 0.85 ? 1 : 0), frost = Math.max(0, 1 - y2 / 0.25);
            var up = Math.max(0, Math.min(1, (y2 - 0.12) / 0.5)); up = up * up * (3 - 2 * up);   // the skin's colour at the root, shading smoothly up through the glow to a pale tip
            tmp.copy(skinC).lerp(cGlow, up).lerp(cPale, Math.max(0, y2 - 0.6) * 2.4).multiplyScalar(1 + (face * band - 1) * Math.min(1, y2 * 3));
            col.push(tmp.r, tmp.g, tmp.b);
          }
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        var gl = []; for (var gi = 0; gi < p.count; gi++) { var gy = Math.max(0, Math.min(1, (p.getY(gi) - 0.15) / 0.55)); gl.push(gy * gy); } g.setAttribute('aGl', new THREE.Float32BufferAttribute(gl, 1));   // glowing more towards the tip
        return g;
      }
      function coreGeo() { var g = new THREE.CylinderGeometry(0, 1, 1, 6, 6); g.translate(0, 0.5, 0); var p = g.attributes.position; for (var i = 0; i < p.count; i++) { var y = p.getY(i); p.setX(i, p.getX(i) - y * y * 0.5); } g.computeVertexNormals(); var c = []; for (var k = 0; k < p.count; k++) c.push(1, 1, 1); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; }
      var core = coreGeo();
      var sleeve = new THREE.CylinderGeometry(1, 2.3, 1, 18, 3, true); sleeve.translate(0, 0.5, 0);   // a fleshy sleeve of skin where each spine grows from the back
      var sp2 = sleeve.attributes.position; for (var sv = 0; sv < sp2.count; sv++) { var yy = sp2.getY(sv), rr = 1 + 1.3 * Math.pow(1 - yy, 2.2); var ang = Math.atan2(sp2.getZ(sv), sp2.getX(sv)); sp2.setX(sv, Math.cos(ang) * rr); sp2.setZ(sv, Math.sin(ang) * rr); } sleeve.computeVertexNormals();
      var tips = [];
      SPINES.forEach(function (S, i) {
        var x = 0.2 - S.u * 0.4, y0 = hb(S.u) * 0.94 - 0.004, big = S.h > 0.02;
        var m = new THREE.Matrix4().makeRotationZ(S.lean); m.premultiply(new THREE.Matrix4().makeTranslation(x, y0, 0));
        var main = shardGeo(6, 12, 0.7 + cr() * 0.4, 0.5, i * 13 + 1);
        parts.push([main, m.clone().multiply(new THREE.Matrix4().makeScale(S.w, S.h, S.w * 0.75)), 'own']);
        parts.push([core, m.clone().multiply(new THREE.Matrix4().makeScale(S.w * 0.3, S.h * 0.86, S.w * 0.22)), [1.4, 1.4, 1.4]]);   // a bright core of light inside
        if (big) [-1, 1].forEach(function (sd) {                         // small crystals budding off its root
          var bm = m.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(sd * (0.55 + cr() * 0.25), 0, -0.35 - cr() * 0.3))).multiply(new THREE.Matrix4().makeScale(S.w * 0.45, S.h * (0.22 + cr() * 0.14), S.w * 0.35));
          parts.push([shardGeo(5, 6, 0.4, 0.3, i * 31 + sd + 9), bm, 'own']);
        });
        var tipM = m.clone().multiply(new THREE.Matrix4().makeScale(S.w, S.h, S.w)), tip = new THREE.Vector3(-0.5, 1, 0).applyMatrix4(tipM); tips.push(tip.x, tip.y, tip.z);
      });
      var g = merge(parts, true), G = [];
      parts.forEach(function (pt) { var n = pt[0].attributes.position.count, a = pt[0].attributes.aGl; for (var i = 0; i < n; i++) G.push(a ? a.getX(i) : pt[0].attributes.position.getY(i) > 0.4 ? 1 : 0.3); });
      g.setAttribute('aGl', new THREE.Float32BufferAttribute(G, 1));
      g.userData.tips = tips; g.userData.skinC = skinC;
      return g;
    }
    function koiWhiskersFor(kind, skinTex) {                                       // whiskers rising out of the swell of skin, coloured like the face at the root
      var lin = function (c) { return new THREE.Color(c).convertSRGBToLinear(); };
      var cDeep = lin(kind.deep), cPale = lin(kind.pale), cGlow = lin(kind.glow), skinC = lin(kind.fin1).lerp(lin(kind.pale), 0.85), tmp = new THREE.Color(), parts = [];
      if (skinTex && skinTex.image && skinTex.image.getContext) {         // the exact colour of this fish's skin where the whisker grows
        var cv = skinTex.image, px = cv.getContext('2d').getImageData(Math.round((0.2 - WX) / 0.4 * cv.width) - 3, Math.round(WA(1) / (Math.PI * 2) * cv.height) - 3, 7, 7).data, sr = 0, sg = 0, sb = 0;
        for (var q = 0; q < px.length; q += 4) { sr += px[q]; sg += px[q + 1]; sb += px[q + 2]; }
        skinC = new THREE.Color(sr / 49 / 255, sg / 49 / 255, sb / 49 / 255).convertSRGBToLinear();
      }
      [-1, 1].forEach(function (sd) {
        var rt = whiskerRoot(sd), fw = new THREE.Vector3(1, 0, 0);
        var pts = [rt.p.clone().addScaledVector(rt.n, -0.004), rt.p.clone().addScaledVector(rt.n, 0.0005), rt.p.clone().addScaledVector(rt.n, 0.004).addScaledVector(fw, 0.003), rt.p.clone().addScaledVector(rt.n, 0.005).addScaledVector(fw, 0.008), rt.p.clone().addScaledVector(rt.n, 0.012).addScaledVector(fw, 0.022), new THREE.Vector3(0.25, -0.02, sd * 0.045), new THREE.Vector3(0.28, -0.008, sd * 0.064), new THREE.Vector3(0.3, 0.012, sd * 0.078), new THREE.Vector3(0.31, 0.03, sd * 0.085)];
        var curve = new THREE.CatmullRomCurve3(pts), N = 140, R = 24, pos = [], col = [], glw = [], idx = [], fr = curve.computeFrenetFrames(N, false), r0 = 0.0036, blendN = [];
        function onSkin(v) {                                              // if a point lies inside the head, lift it onto the skin; returns how far it was pushed and the skin's normal there
          var u = Math.max(0, (0.2 - v.x) / 0.4), hy = hb(u) + 0.0005, hz = hy * (0.7 - 0.12 * u), fy = 1, fz = 1;
          if (u < 0.06) { var k = u / 0.06; fy = 0.6 + 0.4 * k; fz = 0.75 + 0.25 * k; }
          var cy = -hy * 0.08 * fy, ey = (v.y < cy ? 0.92 : 1) * hy * fy, ez = hz * fz, dy = v.y - cy, dz = v.z, q = Math.hypot(dy / ey, dz / ez);
          var nrm = new THREE.Vector3(0, dy / (ey * ey), dz / (ez * ez)).normalize();
          if (q < 1.006) { v.y = cy + dy / q * 1.006; v.z = dz / q * 1.006; }
          return nrm;
        }
        for (var i = 0; i <= N; i++) {
          var t = i / N, c = curve.getPointAt(t), bead = t < 0.25 ? 0 : Math.pow(Math.max(0, Math.sin(t * Math.PI * 12)), 8) * Math.min(1, (t - 0.25) * 8), ring = t < 0.12 ? 0 : 0.05 * Math.pow(Math.abs(Math.sin(t * Math.PI * 70)), 3) * Math.min(1, (t - 0.12) * 10);
          var sOut = c.clone().sub(rt.p).dot(rt.n), fl = sOut < 0 ? 1 : Math.exp(-sOut / 0.0024);   // how close to the skin this part of the whisker is
          var rad = (r0 * Math.pow(1 - t, 0.8) + 0.0008) * (1 + bead * 0.3 - ring) + 0.0075 * fl * fl;   // it widens into a smooth fillet that lies on the face
          var skin = Math.max(0, 1 - Math.max(0, t - 0.04) / 0.22); skin = skin * skin * (3 - 2 * skin);   // pure skin colour at the root, shading into its own colour
          tmp.copy(cDeep).lerp(cGlow, Math.max(0, t - 0.15) / 0.85).lerp(cPale, bead * 0.4).lerp(skinC, skin).multiplyScalar(1 - ring * 2.5);
          for (var j = 0; j <= R; j++) { var a = j / R * Math.PI * 2, n = fr.normals[i], b = fr.binormals[i], v = new THREE.Vector3(c.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * rad, c.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * rad, c.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * rad), sn = onSkin(v); pos.push(v.x, v.y, v.z); col.push(tmp.r, tmp.g, tmp.b); glw.push(1 - skin); blendN.push([sn, fl]); }
        }
        for (var i2 = 0; i2 < N; i2++) for (var j2 = 0; j2 < R; j2++) { var A = i2 * (R + 1) + j2, B = A + R + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
        var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); tg.setIndex(idx); tg.computeVertexNormals();
        var tn2 = tg.attributes.normal, nv = new THREE.Vector3();
        for (var bn = 0; bn < tn2.count; bn++) { nv.fromBufferAttribute(tn2, bn).lerp(blendN[bn][0], Math.min(1, blendN[bn][1] * 1.1)).normalize(); tn2.setXYZ(bn, nv.x, nv.y, nv.z); }   // shaded like the face where it lies on it
        parts.push([tg, new THREE.Matrix4(), col, glw]);
        var hair = new THREE.CylinderGeometry(0, 0.0007, 1, 4); hair.translate(0, 0.5, 0);
        for (var hh = 10; hh < 26; hh++) {                                // fine hairs fanning off each joint
          var t3 = hh / 28, p3 = curve.getPointAt(t3), tn = curve.getTangentAt(t3), q = new THREE.Quaternion();
          [-1, 1].forEach(function (side) {
            var dir = new THREE.Vector3(0, 1, 0).applyAxisAngle(tn, side * 1.1 + hh * 0.4).addScaledVector(tn, 0.6).normalize();
            q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
            parts.push([hair, new THREE.Matrix4().compose(p3, q, new THREE.Vector3(1, 0.007 * (1 - t3 * 0.6), 1)), [cPale.r, cPale.g, cPale.b], 1]);
          });
        }
        var bump = new THREE.SphereGeometry(1, 6, 4);
        for (var pb = 0; pb < 16; pb++) {                                 // tiny sensory bumps just past the root
          var tb = 0.16 + pb * 0.011, pb3 = curve.getPointAt(tb), ab = pb * 2.4, nb = fr.normals[Math.round(tb * N)], bb = fr.binormals[Math.round(tb * N)], rr0 = r0 * Math.pow(1 - tb, 0.8) + 0.0008;
          var dirB = nb.clone().multiplyScalar(Math.cos(ab)).addScaledVector(bb, Math.sin(ab));
          parts.push([bump, new THREE.Matrix4().makeTranslation(pb3.x + dirB.x * rr0, pb3.y + dirB.y * rr0, pb3.z + dirB.z * rr0).multiply(new THREE.Matrix4().makeScale(0.0007, 0.0007, 0.0007)), [cPale.r, cPale.g, cPale.b], 0.6]);
        }
        var tip = curve.getPointAt(1), petal = new THREE.SphereGeometry(1, 8, 6); petal.scale(0.0035, 0.008, 0.0016); petal.translate(0, 0.006, 0);
        for (var pt = 0; pt < 3; pt++) { var pm = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.55, pt / 3 * Math.PI * 2, 0, 'YXZ')); pm.premultiply(new THREE.Matrix4().makeTranslation(tip.x, tip.y - 0.006, tip.z)); parts.push([petal, pm, [cDeep.r * 1.4, cDeep.g * 1.4, cDeep.b * 1.4], 1]); }   // three petals cupping the crystal
      });
      var g = merge(parts.map(function (p) { return [p[0], p[1]]; })), C = [], G = [];
      parts.forEach(function (p) { var n = p[0].attributes.position.count; for (var i = 0; i < n; i++) { if (p[2].length > 3) { C.push(p[2][i * 3], p[2][i * 3 + 1], p[2][i * 3 + 2]); G.push(p[3][i]); } else { C.push(p[2][0], p[2][1], p[2][2]); G.push(p[3]); } } });
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aGl', new THREE.Float32BufferAttribute(G, 1));
      return g;
    }
    var orbG = new THREE.IcosahedronGeometry(0.0085, 1);                  // a faceted crystal at the end of each whisker
    var SCALES = (function () {                                           // scale layout: overlapping rows, the free edge of each facing the tail, larger mid-body, smaller at head, tail and belly
      var out = [], sr0 = rand(404), cols = 74, rows = 30;
      for (var col = cols - 1; col >= 0; col--) for (var row = 0; row <= rows; row++) {   // tail first, so each scale's free edge lies over the next one back
        var x = (col + (row % 2) * 0.5) / cols, y = row / rows, belly = Math.abs(y - 0.5) < 0.2 ? 1 - (0.2 - Math.abs(y - 0.5)) * 1.5 : 1;
        if (x < 0.165) continue;
        var size = (0.75 + 0.35 * Math.sin(Math.PI * Math.min(1, (x - 0.165) / 0.8))) * belly * (0.94 + sr0() * 0.12);
        out.push([x + (sr0() - 0.5) * 0.002, y + (sr0() - 0.5) * 0.004, size, sr0(), sr0()]);
      }
      return out;
    })();
    function koiTextures(kind, seed) {
      var kr = rand(seed), hsl = function (dh, s, l, a) { return 'hsla(' + (((kind.hue + dh) % 1 + 1) % 1 * 360).toFixed(0) + ',' + s + '%,' + l + '%,' + a + ')'; };
      var skin = paint(1024, 512, function (g) {                        // a deep nebula back fading to a pale pearl belly, swirled and starry
        g.scale(2, 2); var w = 512, h = 256;
        var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, kind.deep); gr.addColorStop(0.2, kind.fin1); gr.addColorStop(0.36, kind.pale); gr.addColorStop(0.64, kind.pale); gr.addColorStop(0.8, kind.fin1); gr.addColorStop(1, kind.deep);
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (var c = 0; c < 70; c++) { var x = kr() * w, y = kr() * h, rad = 12 + kr() * 60, cl = kr() < 0.5 ? kind.fin1 : kind.fin2, bl = g.createRadialGradient(x, y, 0, x, y, rad); bl.addColorStop(0, cl); bl.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.14 + kr() * 0.2; g.fillStyle = bl; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
        for (var sw = 0; sw < 18; sw++) {                               // wisps of nebula, swirling
          var sx = kr() * w, sy = kr() * h, sa = kr() * 6.28; g.strokeStyle = kr() < 0.5 ? kind.fin2 : kind.pale; g.globalAlpha = 0.12 + kr() * 0.12; g.lineWidth = 2 + kr() * 5; g.beginPath(); g.moveTo(sx, sy);
          for (var st = 0; st < 12; st++) { sa += 0.35 + kr() * 0.2; sx += Math.cos(sa) * (6 - st * 0.35); sy += Math.sin(sa) * (6 - st * 0.35); g.lineTo(sx, sy); } g.stroke();
        }
        g.globalAlpha = 1;
        SCALES.forEach(function (S) {                                    // each scale: a pearly centre, fine growth rings, a darker pigmented margin, a bright free edge
          var cx = S[0] * w, cy = S[1] * h, r = 5.6 * S[2], ox = cx - r * 0.55;
          g.save(); g.beginPath(); g.arc(ox, cy, r, -Math.PI / 2 - 0.25, Math.PI / 2 + 0.25); g.closePath(); g.clip();
          var sg = g.createRadialGradient(ox - r * 0.2, cy, 0, ox, cy, r); sg.addColorStop(0, hsl((S[3] - 0.5) * 0.2, 70, 82, 0.22)); sg.addColorStop(0.6, hsl((S[3] - 0.5) * 0.15, 60, 65, 0.12)); sg.addColorStop(0.85, 'rgba(10,0,25,' + (0.16 + S[4] * 0.12) + ')'); sg.addColorStop(1, 'rgba(10,0,25,.05)');
          g.fillStyle = sg; g.fillRect(ox - r, cy - r, r * 2.2, r * 2);
          g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 0.4; for (var c = 0.35; c < 0.9; c += 0.14) { g.beginPath(); g.arc(ox, cy, r * c, -1.2, 1.2); g.stroke(); }   // growth rings
          g.restore();
          g.strokeStyle = 'rgba(255,255,255,' + (0.12 + S[4] * 0.14) + ')'; g.lineWidth = 0.6; g.beginPath(); g.arc(ox, cy, r * 0.98, -1.25, 1.25); g.stroke();   // its free edge catching the light
        });
        for (var s = 0; s < 420; s++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + kr() * 0.6) + ')'; g.fillRect(kr() * w, kr() * h, 0.6 + kr() * 1.1, 0.6 + kr() * 1.1); }   // stars
        var head = g.createLinearGradient(0, 0, w * 0.17, 0); head.addColorStop(0, kind.pale); head.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 0.35; g.fillStyle = head; g.fillRect(0, 0, w * 0.17, h); g.globalAlpha = 1;   // smooth head
        [0.25, 0.75].forEach(function (lv) {
          var gx = w * 0.15, gy = lv * h;                               // gill plates
          [0, 5].forEach(function (o) { g.strokeStyle = o ? 'rgba(255,255,255,.35)' : 'rgba(10,0,20,.45)'; g.lineWidth = o ? 0.8 : 1.6; g.beginPath(); g.arc(gx - 26 + o, gy, 30, -0.75, 0.75); g.stroke(); });
        });
        g.save(); g.beginPath(); g.rect(0, 0, w * 0.17, h); g.clip();      // the face: mottling, fine pores, an iridescent cheek, gill-cover striations, wrinkles
        for (var mt = 0; mt < 260; mt++) { var mx = kr() * w * 0.17, my = kr() * h; g.fillStyle = kr() < 0.5 ? hsl((kr() - 0.5) * 0.15, 50, 40, 0.04 + kr() * 0.04) : 'rgba(255,255,255,' + (0.03 + kr() * 0.05) + ')'; g.beginPath(); g.ellipse(mx, my, 1 + kr() * 4, 1 + kr() * 3, kr() * 3, 0, 6.29); g.fill(); }
        for (var pp = 0; pp < 900; pp++) { g.fillStyle = 'rgba(' + (kr() < 0.5 ? '0,0,0' : '255,255,255') + ',' + (0.03 + kr() * 0.05) + ')'; g.fillRect(kr() * w * 0.17, kr() * h, 0.5, 0.5); }
        [0.25, 0.75].forEach(function (lv) {
          var ex = w * 0.075, ey = lv * h, cy2 = ey + (lv < 0.5 ? 16 : -16), ch = g.createRadialGradient(w * 0.1, cy2, 0, w * 0.1, cy2, 22);
          ch.addColorStop(0, hsl(0.12, 80, 75, 0.22)); ch.addColorStop(0.5, hsl(-0.1, 80, 70, 0.12)); ch.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = ch; g.fillRect(0, 0, w, h);   // a shimmer on the cheek
          for (var st = 0; st < 24; st++) { var sa = -0.7 + st / 23 * 1.4; g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(50.8 + Math.cos(sa) * 12, ey + Math.sin(sa) * 12); g.lineTo(50.8 + Math.cos(sa) * 29, ey + Math.sin(sa) * 29); g.stroke(); }   // fine lines over the gill cover
          g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 0.7; g.beginPath(); g.arc(50.8, ey, 31.5, -0.72, 0.72); g.stroke();   // its thin membrane edge
          var gs = g.createRadialGradient(50.8, ey, 30.5, 50.8, ey, 36); gs.addColorStop(0, 'rgba(10,0,10,.55)'); gs.addColorStop(0.35, 'rgba(120,20,40,.35)'); gs.addColorStop(1, 'rgba(10,0,10,0)');   // the gill slit: a shadowed gap with a glimpse of red gill inside
          g.save(); g.beginPath(); g.arc(50.8, ey, 36, -0.66, 0.66); g.arc(50.8, ey, 30.5, 0.66, -0.66, true); g.closePath(); g.clip(); g.fillStyle = gs; g.fillRect(0, 0, w, h); g.restore();
          g.strokeStyle = 'rgba(20,0,20,.22)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(14, h * 0.5 + (lv < 0.5 ? -1 : 1) * 12); g.quadraticCurveTo(24, ey + (lv < 0.5 ? 1 : -1) * 22, 40, ey + (lv < 0.5 ? 1 : -1) * 20); g.stroke();   // the line of the jaw
          g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(14, h * 0.5 + (lv < 0.5 ? -1 : 1) * 13); g.quadraticCurveTo(24, ey + (lv < 0.5 ? 1 : -1) * 23.2, 40, ey + (lv < 0.5 ? 1 : -1) * 21.2); g.stroke();
          function pore(px, py) { g.fillStyle = 'rgba(0,0,10,.16)'; g.beginPath(); g.arc(px, py, 0.6, 0, 6.29); g.fill(); g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 0.35; g.beginPath(); g.arc(px - 0.15, py - 0.15, 0.9, 3.4, 5.6); g.stroke(); }
          for (var e2 = 0; e2 < 14; e2++) { var ea2 = e2 / 14 * 6.28; pore(ex + Math.cos(ea2) * 13.5, ey + Math.sin(ea2) * 12); }   // sensory pores ringing the eye
          for (var jw = 0; jw < 7; jw++) pore(16 + jw * 6, ey + (lv < 0.5 ? 1 : -1) * (26 - jw * 0.6) );   // and running along the jaw
          for (var sn = 0; sn < 4; sn++) pore(16 + sn * 5, ey + (lv < 0.5 ? -1 : 1) * (8 + sn));   // and over the snout
          g.strokeStyle = 'rgba(20,0,20,.25)'; g.lineWidth = 0.5; for (var wr = 0; wr < 3; wr++) { g.beginPath(); g.moveTo(14, h * 0.5 + (lv < 0.5 ? -1 : 1) * (14 + wr * 3)); g.quadraticCurveTo(20, h * 0.5 + (lv < 0.5 ? -1 : 1) * (16 + wr * 3), 26, h * 0.5 + (lv < 0.5 ? -1 : 1) * (21 + wr * 3)); g.stroke(); }   // creases by the corners of the mouth
        });
        g.restore();
      }, true);
      var glow = paint(1024, 512, function (g) {                         // what glows: a winding line, runes, filigree, stars, gill edges, eye rings
        g.scale(2, 2); var w = 512, h = 256;
        g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineCap = 'round';
        [0.25, 0.75].forEach(function (lv) {
          g.lineWidth = 0.9; g.shadowColor = '#fff'; g.shadowBlur = 4; g.beginPath();
          for (var x = w * 0.16; x < w * 0.96; x += 4) { var y = lv * h + Math.sin(x * 0.05) * 3; if (x === w * 0.16) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
          for (var p = 0; p < 40; p++) { var px = w * (0.17 + p * 0.02), py = lv * h + Math.sin(px * 0.05) * 3; g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 0.9 + (p % 3 === 0 ? 0.8 : 0), 0, 6.29); g.fill(); }   // beads along the line
          for (var d = 0; d < 14; d++) {                                  // little runes above and below it
            if (kr() < 0.25) continue;
            var rx = w * (0.2 + d * 0.054), ry = lv * h + (d % 2 ? -10 : 10), rs = 2 + kr() * 1.6, kindR = Math.floor(kr() * 6); g.lineWidth = 0.8; g.shadowBlur = 3; g.beginPath();
            if (kindR === 0) { g.arc(rx, ry, rs, 0, 6.29); g.moveTo(rx, ry - rs); g.lineTo(rx, ry + rs); }
            else if (kindR === 1) { g.moveTo(rx - rs, ry + rs); g.lineTo(rx, ry - rs); g.lineTo(rx + rs, ry + rs); g.moveTo(rx - rs * 0.5, ry); g.lineTo(rx + rs * 0.5, ry); }
            else if (kindR === 2) { g.moveTo(rx, ry - rs); g.lineTo(rx + rs, ry); g.lineTo(rx, ry + rs); g.lineTo(rx - rs, ry); g.closePath(); g.moveTo(rx, ry); g.arc(rx, ry, 0.5, 0, 6.29); }
            else if (kindR === 3) { g.arc(rx, ry, rs, 0.3, 2.8); g.moveTo(rx - rs, ry - rs); g.lineTo(rx + rs, ry - rs); }
            else if (kindR === 4) { for (var sp = 0; sp < 5; sp++) { var a4 = -Math.PI / 2 + sp * 4 * Math.PI / 5; if (sp) g.lineTo(rx + Math.cos(a4) * rs, ry + Math.sin(a4) * rs); else g.moveTo(rx + Math.cos(a4) * rs, ry + Math.sin(a4) * rs); } g.closePath(); }
            else { g.arc(rx, ry, rs, 0, 6.29); g.moveTo(rx + rs * 0.5, ry); g.arc(rx, ry, rs * 0.5, 0, 6.29); }
            g.stroke();
          }
          for (var gp = 0; gp < 14; gp++) { var ga2 = gp / 14 * 6.28; g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(w * 0.075 + Math.cos(ga2) * 13.5, lv * h + Math.sin(ga2) * 12, 0.7, 0, 6.29); g.fill(); }   // the pores round the eye glow faintly
          g.lineWidth = 0.9; g.shadowBlur = 4; g.beginPath(); g.arc(w * 0.15 - 26, lv * h, 30, -0.7, 0.7); g.stroke();   // gill edge
        });
        g.lineWidth = 0.7; g.shadowBlur = 3;                             // filigree curling along the back
        [0.06, 0.94].forEach(function (lv) {
          for (var f = 0; f < 10; f++) {
            var fx = w * (0.22 + f * 0.07), fy = lv * h, dir = f % 2 ? 1 : -1; g.beginPath(); g.moveTo(fx - 14, fy);
            g.bezierCurveTo(fx - 6, fy + dir * 8, fx + 4, fy + dir * 8, fx + 6, fy + dir * 2);
            for (var cu = 0; cu < 14; cu++) { var ca = cu * 0.5, cr = 4 - cu * 0.27; g.lineTo(fx + 2 + Math.cos(ca) * cr, fy + dir * (2 - Math.sin(ca) * cr)); }
            g.stroke();
          }
        });
        g.shadowBlur = 0;
        for (var s = 0; s < 220; s++) { g.fillStyle = 'rgba(255,255,255,' + (0.4 + kr() * 0.6) + ')'; g.beginPath(); g.arc(kr() * w, kr() * h, 0.4 + kr() * 1, 0, 6.29); g.fill(); }
      }, false);
      var finT = paint(1024, 512, function (g) {                          // silk: colour shifting from body to tip, bands of shimmer, fine forking rays, sparkles and a luminous edge
        g.scale(2, 2); var w = 512, h = 256;
        var gr = g.createLinearGradient(w, 0, 0, 0); gr.addColorStop(0, kind.fin1); gr.addColorStop(0.55, kind.fin2); gr.addColorStop(1, '#ffffff');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (var b = 0; b < 9; b++) { var bx = w * (0.08 + b * 0.1), bg = g.createLinearGradient(bx - 14, 0, bx + 14, 0); bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(0.5, hsl(b * 0.06 - 0.2, 90, 75, 0.35)); bg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = bg; g.fillRect(bx - 14, 0, 28, h); }   // shimmering bands
        var al = g.createLinearGradient(w, 0, 0, 0); al.addColorStop(0, 'rgba(0,0,0,.92)'); al.addColorStop(0.07, 'rgba(0,0,0,.55)'); al.addColorStop(0.5, 'rgba(0,0,0,.72)'); al.addColorStop(1, 'rgba(0,0,0,.4)');   // fading in softly where it meets the body
        g.globalCompositeOperation = 'destination-out'; g.fillStyle = al; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
        for (var i = 0; i < 90; i++) {                                    // rays, each forking near its tip
          var y0 = h / 2 + (i / 89 - 0.5) * h * 0.3, y1 = (i / 89) * h, wob = Math.sin(i * 1.7) * 8;
          g.strokeStyle = 'rgba(255,255,255,' + (0.22 + kr() * 0.3) + ')'; g.lineWidth = 0.6 + kr() * 0.7; g.beginPath(); g.moveTo(w, y0); g.bezierCurveTo(w * 0.6, y0, w * 0.4, y1 + wob, w * 0.18, y1 + wob * 0.6); g.stroke();
          g.lineWidth *= 0.6; g.beginPath(); g.moveTo(w * 0.18, y1 + wob * 0.6); g.lineTo(0, y1 + wob * 0.6 - 4); g.moveTo(w * 0.18, y1 + wob * 0.6); g.lineTo(0, y1 + wob * 0.6 + 4); g.stroke();
          if (i % 3 === 0) for (var sg = 1; sg < 8; sg++) { var t2 = sg / 8; g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(w * (1 - t2 * 0.8), y0 + (y1 - y0) * t2 * t2 - 0.5, 1.5, 1); }   // segments along the ray
        }
        for (var ph = 0; ph < 140; ph++) { var py0 = kr() * h; [kr() * 0.6 + 0.1].forEach(function (fx, fi) { var gx = w * fx, gyy = py0 + (h / 2 - py0) * (1 - fx) * 0.4, rg = g.createRadialGradient(gx, gyy, 0, gx, gyy, 1.2 + kr() * 2); rg.addColorStop(0, 'rgba(255,255,255,.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(gx - 4, gyy - 4, 8, 8); }); }   // glowing beads along the rays
        for (var vn = 0; vn < 240; vn++) { var vx = kr() * w * 0.8, vy = kr() * h; g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(vx, vy); g.lineTo(vx - 4 - kr() * 6, vy + (kr() - 0.5) * 6); g.stroke(); }   // fine veins between the rays
        for (var s = 0; s < 320; s++) { var sx = kr() * w * 0.85, sy = kr() * h, sz = 0.4 + kr() * 1.3; g.fillStyle = 'rgba(255,255,255,' + (0.5 + kr() * 0.5) + ')'; g.beginPath(); g.arc(sx, sy, sz, 0, 6.29); g.fill(); if (sz > 1.4) { g.fillRect(sx - sz * 2.5, sy - 0.2, sz * 5, 0.4); g.fillRect(sx - 0.2, sy - sz * 2.5, 0.4, sz * 5); } }   // sparkles, the big ones with a cross of light
        var eg = g.createLinearGradient(0, 0, 0, h); eg.addColorStop(0, 'rgba(255,255,255,.95)'); eg.addColorStop(0.06, 'rgba(255,255,255,0)'); eg.addColorStop(0.94, 'rgba(255,255,255,0)'); eg.addColorStop(1, 'rgba(255,255,255,.95)');
        g.fillStyle = eg; g.fillRect(0, 0, w * 0.75, h);
        var tg = g.createLinearGradient(0, 0, w * 0.12, 0); tg.addColorStop(0, 'rgba(255,255,255,.95)'); tg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = tg; g.fillRect(0, 0, w * 0.12, h);
      }, true);
      var bump = paint(1024, 512, function (g) {                        // raised scales, each a little dome that catches the light
        g.scale(2, 2); var w = 512, h = 256; g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
        SCALES.forEach(function (S) {                                    // each scale rises from under the one in front to a raised free edge, which casts a thin shadow on the scale behind
          var cx = S[0] * w, cy = S[1] * h, r = 5.6 * S[2], ox = cx - r * 0.55;
          g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.1; g.beginPath(); g.arc(ox + 0.8, cy, r, -1.3, 1.3); g.stroke();
          g.save(); g.beginPath(); g.arc(ox, cy, r, -Math.PI / 2 - 0.25, Math.PI / 2 + 0.25); g.closePath(); g.clip();
          var sg = g.createLinearGradient(ox - r, 0, ox + r, 0); sg.addColorStop(0, '#6a6a6a'); sg.addColorStop(0.65, '#9a9a9a'); sg.addColorStop(0.92, '#b8b8b8'); sg.addColorStop(1, '#a0a0a0');
          g.fillStyle = sg; g.fillRect(ox - r, cy - r, r * 2.2, r * 2); g.restore();
        });
        [0.25, 0.75].forEach(function (lv) {                              // pores sunk into the face, and the gill cover's raised edge
          var ex = w * 0.075, ey = lv * h; g.fillStyle = '#5a5a5a';
          for (var e2 = 0; e2 < 14; e2++) { var ea2 = e2 / 14 * 6.28; g.beginPath(); g.arc(ex + Math.cos(ea2) * 13.5, ey + Math.sin(ea2) * 12, 1.1, 0, 6.29); g.fill(); }
          for (var jw = 0; jw < 7; jw++) { g.beginPath(); g.arc(16 + jw * 6, ey + (lv < 0.5 ? 1 : -1) * (26 - jw * 0.6), 1.1, 0, 6.29); g.fill(); }
          g.strokeStyle = '#a8a8a8'; g.lineWidth = 1.2; g.beginPath(); g.arc(50.8, ey, 29, -0.72, 0.72); g.stroke();
        });
        [0.25, 0.75].forEach(function (lv) { g.strokeStyle = '#404040'; g.lineWidth = 2; g.beginPath(); g.arc(w * 0.15 - 26, lv * h, 30, -0.75, 0.75); g.stroke(); });   // the gill edge, a crease
      }, false);
      var finBump = paint(512, 256, function (g, w, h) {                  // the rays stand up from the membrane
        g.fillStyle = '#707070'; g.fillRect(0, 0, w, h);
        for (var i = 0; i < 90; i++) { var y0 = h / 2 + (i / 89 - 0.5) * h * 0.3, y1 = (i / 89) * h; g.strokeStyle = '#d0d0d0'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(w, y0); g.bezierCurveTo(w * 0.6, y0, w * 0.4, y1, 0, y1); g.stroke(); }
      }, false);
      return { skin: skin, glow: glow, fin: finT, bump: bump, finBump: finBump };
    }
    var koiGlowTex = (function () {
      var S = 64, d = new Uint8Array(S * S * 4);
      for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) { var q = Math.hypot((x + 0.5) / S - 0.5, (y + 0.5) / S - 0.5) * 2, k = (y * S + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.max(0, Math.pow(1 - Math.min(1, q), 2.4)) * 255; }
      var t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
    })();
    function swim(mat, k, flutter, rim, perGlow, fadeTo) {                                  // the whole fish ripples side to side; its silk fins flutter; its rim glows
      mat.onBeforeCompile = function (sh) {
        sh.uniforms.uTime = grassTime; sh.uniforms.uPh = k.phU; sh.uniforms.uBeat = k.beatU; sh.uniforms.uRim = k.rimU; sh.uniforms.uRimC = { value: new THREE.Color(k.kind.glow) };
        sh.vertexShader = 'uniform float uTime; uniform float uPh; uniform float uBeat;\n' + (perGlow ? 'attribute float aGl; varying float vGl;\n' : '') + (fadeTo ? 'attribute float aFade; varying float vFade;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'float bw = clamp((0.1 - position.x) / 0.5, 0.0, 1.7);\n' +
          'transformed.z += sin(uTime * uBeat + uPh - position.x * 12.0) * (0.004 + 0.05 * bw * bw);\n' +
          (perGlow ? 'vGl = aGl;\n' : '') + (fadeTo ? 'vFade = aFade;\n' : '') +
          (flutter ? 'transformed.y += sin(uTime * 3.1 + uPh - position.x * 22.0) * 0.012 * bw * bw; transformed.z += sin(uTime * 4.3 + uPh + position.y * 30.0) * 0.008 * bw;\n' : ''));
        if (fadeTo) { sh.uniforms.uFadeC = { value: fadeTo }; sh.fragmentShader = 'uniform vec3 uFadeC; varying float vFade;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uFadeC, vFade);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - vFade;'); }   // shading from the skin into the crystal's colour
        if (perGlow) sh.fragmentShader = 'varying float vGl;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGl;');   // no glow where it is still skin
        if (rim) sh.fragmentShader = 'uniform float uRim; uniform vec3 uRimC;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'totalEmissiveRadiance += uRimC * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 4.0) * uRim * 0.6;');
      };
      return mat;
    }
    var eyeTexCache = {};
    function eyeTex(kind) {                                               // iris, pupil and the light that shines back from deep in the eye
      if (eyeTexCache[kind.glow]) return eyeTexCache[kind.glow];
      var er = rand(Math.round(kind.hue * 1000) + 7), S = 512, c = S / 2, IR = S * 0.44, PR = IR * 0.42;
      function pupil(g, grow) {                                           // a fish's pupil: round, with a teardrop notch toward the front
        g.beginPath(); g.ellipse(c, c, PR * 1.06 + grow, PR + grow, 0, 0, 6.29); g.moveTo(c + PR * 1.06 + grow, c);
        g.quadraticCurveTo(c + PR * 1.5 + grow, c, c + PR * 1.62 + grow, c + PR * 0.08); g.quadraticCurveTo(c + PR * 1.35, c + PR * 0.45 + grow * 0.5, c + PR * 0.7, c + PR * 0.75 + grow);
      }
      var map = paint(S, S, function (g) {
        g.fillStyle = kind.deep; g.fillRect(0, 0, S, S);
        var sc = g.createRadialGradient(c, c, IR * 0.95, c, c, S * 0.5); sc.addColorStop(0, '#2a2433'); sc.addColorStop(1, kind.deep); g.fillStyle = sc; g.fillRect(0, 0, S, S);   // the dark band round the iris
        var ir = g.createRadialGradient(c, c, PR, c, c, IR); ir.addColorStop(0, kind.fin2); ir.addColorStop(0.35, kind.fin1); ir.addColorStop(0.75, kind.glow); ir.addColorStop(0.93, '#c9a24a'); ir.addColorStop(1, '#3a2a1a');
        g.fillStyle = ir; g.beginPath(); g.arc(c, c, IR, 0, 6.29); g.fill();
        for (var f = 0; f < 900; f++) {                                   // radiating fibres, some light, some dark, gently wavy
          var a = er() * 6.283, r0 = PR * (1 + er() * 0.15), r1 = IR * (0.6 + er() * 0.4), wob = (er() - 0.5) * 0.08, l = er();
          g.strokeStyle = l < 0.45 ? 'rgba(255,255,255,' + (0.06 + er() * 0.16) + ')' : l < 0.85 ? 'rgba(0,0,0,' + (0.05 + er() * 0.14) + ')' : 'rgba(255,220,140,' + (0.1 + er() * 0.2) + ')';
          g.lineWidth = 0.6 + er() * 1.4; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
          g.quadraticCurveTo(c + Math.cos(a + wob) * (r0 + r1) / 2, c + Math.sin(a + wob) * (r0 + r1) / 2, c + Math.cos(a + wob * 0.5) * r1, c + Math.sin(a + wob * 0.5) * r1); g.stroke();
        }
        g.strokeStyle = 'rgba(255,240,210,.45)'; g.lineWidth = 2.2; g.beginPath();   // the zigzag collarette round the pupil
        for (var z = 0; z <= 72; z++) { var az = z / 72 * 6.283, rz = PR * (1.55 + (z % 2 ? 0.12 : -0.05) + (er() - 0.5) * 0.08); if (z) g.lineTo(c + Math.cos(az) * rz, c + Math.sin(az) * rz); else g.moveTo(c + Math.cos(az) * rz, c + Math.sin(az) * rz); } g.stroke();
        for (var k2 = 0; k2 < 40; k2++) { var ak = er() * 6.283, rk = PR * (1.7 + er() * 0.7); g.fillStyle = 'rgba(0,0,0,' + (0.15 + er() * 0.2) + ')'; g.beginPath(); g.ellipse(c + Math.cos(ak) * rk, c + Math.sin(ak) * rk, 2 + er() * 4, 1 + er() * 2, ak, 0, 6.29); g.fill(); }   // crypts
        for (var fl = 0; fl < 70; fl++) { var af = er() * 6.283, rf = PR * 1.2 + er() * (IR - PR * 1.3); g.fillStyle = 'rgba(255,' + (190 + er() * 50 | 0) + ',90,' + (0.35 + er() * 0.4) + ')'; g.beginPath(); g.arc(c + Math.cos(af) * rf, c + Math.sin(af) * rf, 0.8 + er() * 2, 0, 6.29); g.fill(); }   // flecks of gold
        var lr = g.createRadialGradient(c, c, IR * 0.86, c, c, IR * 1.02); lr.addColorStop(0, 'rgba(0,0,0,0)'); lr.addColorStop(0.7, 'rgba(10,5,20,.75)'); lr.addColorStop(1, 'rgba(10,5,20,0)'); g.fillStyle = lr; g.fillRect(0, 0, S, S);   // the dark limbal ring
        g.fillStyle = '#030206'; pupil(g, 0); g.fill();
        var tp = g.createRadialGradient(c - PR * 0.1, c + PR * 0.15, 0, c, c, PR); tp.addColorStop(0, kind.glow); tp.addColorStop(0.5, 'rgba(0,0,0,0)'); g.globalAlpha = 0.14; g.fillStyle = tp; pupil(g, -2); g.fill(); g.globalAlpha = 1;   // a hint of eyeshine deep inside
        g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3; pupil(g, 2); g.stroke();
      }, true);
      var glow = paint(S, S, function (g) {                               // only the eyeshine and the faintest shimmer in the iris glow
        g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
        for (var f = 0; f < 200; f++) { var a = er() * 6.283; g.strokeStyle = 'rgba(255,255,255,' + (0.05 + er() * 0.1) + ')'; g.lineWidth = 1; g.beginPath(); g.moveTo(c + Math.cos(a) * PR * 1.1, c + Math.sin(a) * PR * 1.1); g.lineTo(c + Math.cos(a) * IR * 0.9, c + Math.sin(a) * IR * 0.9); g.stroke(); }
        var tp = g.createRadialGradient(c - PR * 0.1, c + PR * 0.15, 0, c, c, PR * 0.8); tp.addColorStop(0, 'rgba(255,255,255,.3)'); tp.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = tp; pupil(g, -3); g.fill();
      }, false);
      return (eyeTexCache[kind.glow] = { map: map, glow: glow });
    }
    var corneaTex = paint(256, 256, function (g, w) {                    // soft reflections of the sky on the wet cornea (brightness = how much shows)
      g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
      function soft(x, y, rx, ry, a, rot) { g.save(); g.translate(x * w, y * w); g.rotate(rot || 0); g.scale(1, ry / rx); var gr = g.createRadialGradient(0, 0, 0, 0, 0, rx * w); gr.addColorStop(0, 'rgba(255,255,255,' + a + ')'); gr.addColorStop(0.6, 'rgba(255,255,255,' + a * 0.9 + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx * w, 0, 6.29); g.fill(); g.restore(); }
      soft(0.36, 0.32, 0.085, 0.05, 1, -0.5); soft(0.36, 0.32, 0.03, 0.02, 1, -0.5);                          // the sky
      soft(0.41, 0.36, 0.03, 0.02, 0.5, -0.5);
      soft(0.63, 0.66, 0.025, 0.018, 0.35, 0.3);                          // light bouncing up from below
      var rim = g.createRadialGradient(w / 2, w / 2, w * 0.4, w / 2, w / 2, w * 0.5); rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(0.8, 'rgba(255,255,255,.08)'); rim.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rim; g.fillRect(0, 0, w, w);
    }, false);
    function eyeParts(rDome, height, flatUV) {                             // a dome on each side of the head, its texture centred on the pupil
      var hy = hb(0.075), hz = hy * (0.7 - 0.12 * 0.075), parts = [];
      [-1, 1].forEach(function (sd) {
        var e = new THREE.SphereGeometry(rDome, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), p = e.attributes.position, uv = e.attributes.uv;
        for (var i = 0; i < p.count; i++) { var x = p.getX(i), z = p.getZ(i); uv.setXY(i, 0.5 + sd * x / (2 * rDome) * flatUV, 0.5 - z / (2 * rDome) * flatUV); p.setY(i, p.getY(i) * height); }
        e.computeVertexNormals(); e.rotateX(sd * Math.PI / 2); e.rotateY(sd * 0.12);   // facing out, turned a touch forward
        parts.push([e, new THREE.Matrix4().makeTranslation(0.17, -hy * 0.02, sd * hz * 0.9)]);
      });
      return merge(parts);
    }
    var eyeGeo = eyeParts(0.0102, 0.55, 1), corneaGeo = eyeParts(0.0108, 0.82, 1);
    var socketGeo = (function () {                                        // a soft ring of skin round each eye
      var hy = hb(0.075), hz = hy * (0.7 - 0.12 * 0.075), parts = [];
      [-1, 1].forEach(function (sd) { var t = new THREE.TorusGeometry(0.0106, 0.0015, 12, 48); t.scale(1, 1, 0.6); var m = new THREE.Matrix4().makeTranslation(0.17, -hy * 0.02, sd * hz * 0.9); m.multiply(new THREE.Matrix4().makeRotationY(sd * 0.12)); parts.push([t, m]); });
      return merge(parts);
    })();
    function skinSample(tex, u, v) { var cv = tex.image, d = cv.getContext('2d').getImageData(Math.max(0, Math.round(u * cv.width) - 3), Math.max(0, Math.round(v * cv.height) - 3), 7, 7).data, r2 = 0, g2 = 0, b2 = 0; for (var q = 0; q < d.length; q += 4) { r2 += d[q]; g2 += d[q + 1]; b2 += d[q + 2]; } return new THREE.Color(r2 / 49 / 255, g2 / 49 / 255, b2 / 49 / 255).convertSRGBToLinear(); }
    var faceGeo = (function () {                                         // fleshy lips round the mouth, and a nostril with a little flap on each side
      var skin = [], dark = [];
      function lipLine(off) { return new THREE.CatmullRomCurve3([-1, -0.75, -0.45, -0.15, 0.15, 0.45, 0.75, 1].map(function (t) { var v = new THREE.Vector3(0.1985 - 0.0045 * t * t, -0.0035 + off * (1 - t * t), t * 0.0058); skinAt(v, 1); return v; })); }   // following the curve of the snout
      [[0.0016, 0.0016], [-0.0016, 0.0019]].forEach(function (L) {          // upper and lower lip, fuller in the middle, thinning to the corners
        var curve = lipLine(L[0]), N = 40, R = 10, pos = [], idx = [], fr = curve.computeFrenetFrames(N, false);
        for (var i = 0; i <= N; i++) { var t = i / N, c = curve.getPointAt(t), rad = L[1] * (0.35 + 0.65 * Math.sin(Math.PI * t)); for (var j = 0; j <= R; j++) { var a = j / R * Math.PI * 2, n = fr.normals[i], b = fr.binormals[i]; pos.push(c.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * rad, c.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * rad, c.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * rad); } }
        for (var i2 = 0; i2 < N; i2++) for (var j2 = 0; j2 < R; j2++) { var A = i2 * (R + 1) + j2, B = A + R + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
        var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); lg.setIndex(idx); lg.computeVertexNormals();
        skin.push([lg, new THREE.Matrix4()]);
      });
      dark.push([new THREE.TubeGeometry(lipLine(0), 40, 0.00045, 6, false), new THREE.Matrix4()]);   // the dark line where they meet
      [-1, 1].forEach(function (sd) {
        var v = new THREE.Vector3(0.186, 0.004, sd * 0.002), sk = skinAt(v), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), sk.n.clone().add(new THREE.Vector3(0.6, 0, 0)).normalize());
        var rim = new THREE.TorusGeometry(0.0011, 0.00032, 8, 24); skin.push([rim, new THREE.Matrix4().compose(v.clone().addScaledVector(sk.n, 0.0002), q, new THREE.Vector3(1, 0.75, 1))]);
        var flap = new THREE.SphereGeometry(0.0012, 12, 8, 0, Math.PI); skin.push([flap, new THREE.Matrix4().compose(v.clone().addScaledVector(sk.n, 0.0006).add(new THREE.Vector3(-0.0006, 0.0006, 0)), q, new THREE.Vector3(1, 0.5, 0.5))]);
        var nh = new THREE.CircleGeometry(0.00085, 16); dark.push([nh, new THREE.Matrix4().compose(v.clone().addScaledVector(sk.n, 0.0001), q, new THREE.Vector3(1, 0.7, 1))]);
      });
      return { skin: merge(skin), dark: merge(dark) };
    })();
    var shadowGeo = new THREE.PlaneGeometry(0.7, 0.32); shadowGeo.rotateX(-Math.PI / 2);
    var shadowMat = new THREE.MeshBasicMaterial({ map: paint(128, 64, function (g, w, h) { var gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,.7)'); gr.addColorStop(0.5, 'rgba(0,0,0,.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.scale(1, 0.5); g.fillStyle = gr; g.fillRect(0, 0, w, h * 2); g.restore(); }, false), transparent: true, depthWrite: false, opacity: 0.5 });
    var koi = [];
    for (var kf = 0; kf < 10; kf++) {
      var kind = KOI[kf % KOI.length], tx = koiTextures(kind, 70 + kf), k = { kind: kind, phU: { value: r() * 6.28 }, beatU: { value: 5 }, rimU: { value: 1 } };
      var bodyMat = swim(new THREE.MeshPhysicalMaterial({ map: tx.skin, bumpMap: tx.bump, bumpScale: 0.0009, transparent: true, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(kind.glow), emissiveMap: tx.glow, emissiveIntensity: 0.5 }), k, false, true);   // wet and glossy
      var finMat = swim(new THREE.MeshStandardMaterial({ map: tx.fin, bumpMap: tx.finBump, bumpScale: 0.0012, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.35, emissive: new THREE.Color(kind.glow), emissiveMap: tx.fin, emissiveIntensity: 0.45 }), k, true, false);
      var crystalMat = swim(new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.97, flatShading: false, roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, emissive: new THREE.Color(kind.glow), emissiveIntensity: 0.6 }), k, false, true, true);
      var fish = new THREE.Group(), body = new THREE.Mesh(koiBody, bodyMat), fins = new THREE.Mesh(koiFins, finMat), crown = new THREE.Mesh(koiCrownFor(kind, tx.skin), crystalMat);
      var sleeveMat = swim(new THREE.MeshPhysicalMaterial({ map: tx.skin, bumpMap: tx.bump, bumpScale: 0.0009, roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(kind.glow), emissiveMap: tx.glow, emissiveIntensity: 0.5 }), k, false, true, false, crown.geometry.userData.skinC);
      var sleeves = new THREE.Mesh(koiSleeves, sleeveMat); sleeves.renderOrder = 6; body.add(sleeves);   // the same skin and scales as the body, shading into the crystal
      body.renderOrder = 6; crown.renderOrder = 6; fins.renderOrder = 7; fish.add(body, fins, crown);   // drawn after the water: they swim just under the surface
      var et = eyeTex(kind), eyeMat = swim(new THREE.MeshStandardMaterial({ map: et.map, roughness: 0.6, emissive: new THREE.Color(kind.glow), emissiveMap: et.glow, emissiveIntensity: 0.4 }), k, false, false);
      var corneaMat = swim(new THREE.MeshBasicMaterial({ color: '#ffffff', alphaMap: corneaTex, transparent: true, depthWrite: false, toneMapped: false }), k, false, false);   // a clear, glassy lens over each eye: only its gleam shows
      var sockC = (function () { var cv = tx.skin.image, d = cv.getContext('2d').getImageData(Math.round(0.12 * cv.width), Math.round(0.25 * cv.height) - 3, 7, 7).data, r2 = 0, g2 = 0, b2 = 0; for (var q = 0; q < d.length; q += 4) { r2 += d[q]; g2 += d[q + 1]; b2 += d[q + 2]; } return new THREE.Color(r2 / 49 / 255, g2 / 49 / 255, b2 / 49 / 255).convertSRGBToLinear().multiplyScalar(0.82); })();
      var socketMat = swim(new THREE.MeshPhysicalMaterial({ color: sockC, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }), k, false, true);
      var eyes = new THREE.Mesh(eyeGeo, eyeMat), cornea = new THREE.Mesh(corneaGeo, corneaMat), socket = new THREE.Mesh(socketGeo, socketMat);
      eyes.renderOrder = 6; socket.renderOrder = 6; cornea.renderOrder = 7; eyes.add(cornea, socket); fish.add(eyes);
      var tipGeo = new THREE.BufferGeometry(); tipGeo.setAttribute('position', new THREE.Float32BufferAttribute(crown.geometry.userData.tips, 3));
      var tipPts = new THREE.Points(tipGeo, new THREE.PointsMaterial({ map: koiGlowTex, color: kind.pale, size: 0.03, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); tipPts.renderOrder = 8; fish.add(tipPts);   // glints at the spine tips
      var lipC = skinSample(tx.skin, 0.02, 0.5).lerp(new THREE.Color(kind.fin2).convertSRGBToLinear(), 0.25);
      var faceMat = swim(new THREE.MeshPhysicalMaterial({ color: lipC, roughness: 0.35, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 }), k, false, true);
      var darkMat = swim(new THREE.MeshStandardMaterial({ color: new THREE.Color(kind.deep).convertSRGBToLinear().multiplyScalar(0.25), roughness: 0.6, side: THREE.DoubleSide }), k, false, false);
      var face = new THREE.Mesh(faceGeo.skin, faceMat); face.add(new THREE.Mesh(faceGeo.dark, darkMat)); face.renderOrder = 6; face.children[0].renderOrder = 6; body.add(face);
      var whiskMat = swim(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color(kind.glow), emissiveIntensity: 0.5 }), k, false, true, true);
      var whiskers = new THREE.Mesh(koiWhiskersFor(kind, tx.skin), whiskMat); whiskers.renderOrder = 6; fish.add(whiskers);
      var shadow = new THREE.Mesh(shadowGeo, shadowMat.clone()); shadow.renderOrder = 2; scene.add(shadow);
      var orbMat = new THREE.MeshBasicMaterial({ color: kind.glow, transparent: true, opacity: 0.55, depthWrite: false }), orbs = [];
      [-1, 1].forEach(function (sd) { var inner = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' })); inner.position.set(0.31, 0.03, sd * 0.085); inner.renderOrder = 8; fish.add(inner); var o = new THREE.Mesh(orbG, orbMat); o.position.set(0.31, 0.03, sd * 0.085); o.renderOrder = 7; fish.add(o); var og = new THREE.Sprite(new THREE.SpriteMaterial({ map: koiGlowTex, color: kind.glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); og.scale.set(0.07, 0.07, 1); og.position.copy(o.position); og.renderOrder = 8; fish.add(og); orbs.push(og); });
      var core = new THREE.Sprite(new THREE.SpriteMaterial({ map: koiGlowTex, color: '#ffffff', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })); core.scale.set(0.22, 0.1, 1); core.renderOrder = 8; fish.add(core);   // a light glowing inside
      var aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: koiGlowTex, color: kind.glow, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })); aura.scale.set(1.1, 0.55, 1); aura.renderOrder = 6; fish.add(aura);
      var sc = 1 + r() * 0.6; fish.scale.setScalar(sc); scene.add(fish);
      Object.assign(k, { g: fish, shadow: shadow, sleeveMat: sleeveMat, tipPts: tipPts, whiskMat: whiskMat, bodyMat: bodyMat, finMat: finMat, crystalMat: crystalMat, aura: aura, core: core, orbs: orbs, a: r() * 6.28, rt: 0.3 + r() * 0.4, sp: (0.1 + r() * 0.1) * (r() < 0.5 ? 1 : -1), depth: 0.1 + r() * 0.16, ph: r() * 6.28, trail: [] });
      koi.push(k);
    }
    // a trail of glowing motes drifting up behind each fish
    var TRAIL = 20, trGeo = new THREE.BufferGeometry(), trC = new THREE.Color();
    trGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(koi.length * TRAIL * 3), 3)); trGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(koi.length * TRAIL * 3), 3));
    var trail = new THREE.Points(trGeo, new THREE.PointsMaterial({ map: koiGlowTex, size: 0.07, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    trail.frustumCulled = false; trail.renderOrder = 6; scene.add(trail);
    // sparkles circling each fish, and bubbles rising from their mouths
    var ORB = 10, obGeo = new THREE.BufferGeometry(); obGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(koi.length * ORB * 3), 3)); obGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(koi.length * ORB * 3), 3));
    var orbit = new THREE.Points(obGeo, new THREE.PointsMaterial({ map: koiGlowTex, size: 0.045, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); orbit.frustumCulled = false; orbit.renderOrder = 8; scene.add(orbit);
    var bubbleTex = paint(64, 64, function (g, w) { var c = w / 2, gr = g.createRadialGradient(c, c, c * 0.55, c, c, c * 0.95); gr.addColorStop(0, 'rgba(255,255,255,.05)'); gr.addColorStop(0.75, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(c * 0.72, c * 0.68, c * 0.16, c * 0.1, -0.7, 0, 6.29); g.fill(); }, false);
    var BUB = 40, bubs = [], buGeo = new THREE.BufferGeometry(); buGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BUB * 3), 3));
    var bubbles = new THREE.Points(buGeo, new THREE.PointsMaterial({ map: bubbleTex, size: 0.035, transparent: true, depthWrite: false })); bubbles.frustumCulled = false; bubbles.renderOrder = 8; scene.add(bubbles);
    for (var bu = 0; bu < BUB; bu++) bubs.push({ y: -99 });
    var bubT = 0, noseV = new THREE.Vector3();

    var kP = new THREE.Vector3(), kQ = new THREE.Quaternion(), kE = new THREE.Euler();
    return {
      walkable: function (x, z) { return onDock(x, z) || pondT(x, z) > 1.07; },
      floor: function (x, z) { var g = groundHeight(x, z, FARM); return onDock(x, z) ? Math.max(g, DY + 0.02) : g; },
      update: function (t, dt) {
        waterMat.uniforms.uSun.value.copy(sun.position).normalize();
        var bgr = scene.background, nR2 = 1 - Math.min(1, (bgr.r * 0.3 + bgr.g * 0.5 + bgr.b * 0.2) * 1.8); rockGlow.value = 1 + 1.5 * nR2; updateRocks(t, nR2);
        var bgc = scene.background, nightK = 1 - Math.min(1, (bgc.r * 0.3 + bgc.g * 0.5 + bgc.b * 0.2) * 1.8); boat.update(t, nightK); lakeStones.update(t, nightK); dockMagic.update(t, nightK); cattailSap.update(t, nightK); lilyPollen.update(t, nightK); wireMat.emissiveIntensity = (0.9 + nightK * 1.1) * (0.85 + 0.15 * Math.sin(t * 1.3));
        pads.forEach(function (p, i) {
          var bob = Math.sin(t * 0.8 + p.ph) * 0.006;
          E4.set(Math.sin(t * 0.9 + p.ph) * 0.02, p.yaw + Math.sin(t * 0.15 + p.ph) * 0.15, Math.cos(t * 0.7 + p.ph) * 0.02); Q4.setFromEuler(E4);
          P4.set(p.x + Math.sin(t * 0.1 + p.ph) * 0.05, WY + 0.008 + bob, p.z + Math.cos(t * 0.12 + p.ph) * 0.05); S4.set(p.s, p.s, p.s);
          M4.compose(P4, Q4, S4); p.kind.top.setMatrixAt(p.slot, M4); p.kind.bottom.setMatrixAt(p.slot, M4);
        });
        padKinds.forEach(function (k) { k.top.instanceMatrix.needsUpdate = true; k.bottom.instanceMatrix.needsUpdate = true; });
        var fbg = scene.background, fNight = 1 - Math.min(1, (fbg.r * 0.3 + fbg.g * 0.5 + fbg.b * 0.2) * 1.8);
        frogs.forEach(function (F, i) {
          if (F.hop < 0 && t > F.next) { var near = pads.filter(function (q) { var d = Math.hypot(q.x - F.pad.x, q.z - F.pad.z); return q !== F.pad && d < 1.3 && d > 0.3 && !frogs.some(function (o) { return o.pad === q; }); });   // Hop to a nearby free pad
            if (near.length) { F.from = F.pad; F.pad = near[Math.floor(fr() * near.length)]; F.hop = 0; F.hopT = t; } else F.next = t + 3; }
          var pos = padTop(F.pad, t), lean = 0, sq = 1;
          if (F.hop >= 0) { var k = Math.min(1, (t - F.hopT) / 0.7), a = padTop(F.from, t); pos = a.clone().lerp(pos, k); pos.y += Math.sin(k * Math.PI) * 0.3; lean = Math.cos(k * Math.PI) * 0.5; sq = 1 + Math.sin(k * Math.PI) * 0.25;
            F.yaw = Math.atan2(-(F.pad.z - F.from.z), F.pad.x - F.from.x); if (k >= 1) { F.hop = -1; F.next = t + 4 + fr() * 9; F.land = t; } }
          F.g.position.copy(pos); F.g.rotation.set(0, F.yaw, lean);
          var br = 1 + Math.sin(t * 1.6 + i) * 0.025; F.body.scale.set(sq, br / Math.sqrt(sq), 1);   // Breathing
          var pf = Math.max(0, Math.sin(t * 2.2 + F.puff)), puff = F.hop < 0 ? Math.pow(pf, 4) : 0; F.sac.scale.setScalar(0.45 + puff * 0.75);   // Throat puffing
          F.sac.material.emissiveIntensity = 0.3 + puff * (0.8 + fNight);
          var bl = (t + F.blink) % 5.5; F.eyes.scale.y = bl < 0.15 ? 0.25 : 1;   // Blinking
          F.padM.emissiveIntensity = 0.5 + fNight * 1.2; F.frill.material.opacity = 0.55 + 0.25 * Math.sin(t * 1.4 + i) + fNight * 0.2;
          var hb = Math.pow(Math.max(0, Math.sin(t * 3.4 + i)), 12) + 0.6 * Math.pow(Math.max(0, Math.sin(t * 3.4 + i - 0.6)), 12);   // Heartbeat
          F.heart.scale.setScalar(0.8 + hb * 0.4); F.heartGlow.material.opacity = 0.5 + hb * 0.5 + fNight * 0.3; F.aura.material.opacity = 0.25 + fNight * 0.35 + hb * 0.1; F.spine.material.opacity = 0.45 + 0.35 * Math.sin(t * 1.7 + i) + fNight * 0.2;
          var ftp = frogTrail.geometry.attributes.position, ftc = frogTrail.geometry.attributes.color, sc2 = F.g.scale.x;
          for (var q = 0; q < FTR; q++) { var o = i * FTR + q, ang = q * 2.1 + t * (q % 2 ? 0.06 : -0.05) + 0.4 * Math.sin(t * 0.23 + q), rad = sc2 * (0.5 + 0.25 * Math.sin(t * 0.31 + q * 1.3)), lag = F.hop >= 0 ? q * 0.035 : 0;
            ftp.setXYZ(o, pos.x + Math.cos(ang) * rad - Math.cos(F.yaw) * lag, pos.y + sc2 * (0.4 + 0.3 * Math.sin(t * 0.4 + q * 0.9) + 0.04 * Math.sin(t * 2.1 + q)) + (F.hop >= 0 ? -lag * 0.3 : 0), pos.z + Math.sin(ang) * rad + Math.sin(F.yaw) * lag);
            var tw = q % 3 ? 0 : 0.08 + 0.22 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.7 + q * 1.7), 3) + 0.5 * Math.pow(Math.max(0, Math.sin(t * 0.9 + q * 2.3) * Math.sin(t * 2.3 + q)), 6), cc = q % 2 ? [1, 0.95, 0.82] : [0.86, 1, 0.8]; ftc.setXYZ(o, cc[0] * tw, cc[1] * tw, cc[2] * tw); }
          ftp.needsUpdate = true; ftc.needsUpdate = true;
          var rk = (t - F.land) / 1.4; F.ripple.visible = rk >= 0 && rk < 1; if (F.ripple.visible) { var rs = 0.04 + rk * 0.4; F.ripple.scale.set(rs, 1, rs); F.ripple.position.set(pos.x, WY + 0.006, pos.z); F.ripple.material.opacity = (1 - rk) * 0.8; } });
        flowers.forEach(function (f) { var p = f.pad; f.f.position.set(p.x + Math.sin(t * 0.1 + p.ph) * 0.05 + p.s * 0.25, WY + 0.02 + Math.sin(t * 0.8 + p.ph) * 0.006, p.z + Math.cos(t * 0.12 + p.ph) * 0.05); f.f.rotation.y = p.yaw + t * 0.02; });
        var bg = scene.background, night = 1 - Math.min(1, (bg.r * 0.3 + bg.g * 0.5 + bg.b * 0.2) * 1.8), tp = trGeo.attributes.position, tc = trGeo.attributes.color;
        koi.forEach(function (k, n) {
          if (!k.pos) { var a0 = k.a, r0 = pondR(a0) * k.rt; k.pos = new THREE.Vector3(PX + Math.cos(a0) * r0, 0, PZ + Math.sin(a0) * r0); k.hd = r() * 6.28; k.spd = 0.4; k.want = 0.4; k.turn = 0; k.mode = 0; k.timer = r() * 3; k.y = WY - k.depth; k.roll = 0; k.pitch = 0; k.beat = k.phU.value; }
          k.timer -= dt;
          if (k.timer <= 0) {   // Cruise, glide, rest or dart
            var roll2 = r(); k.mode = roll2 < 0.45 ? 0 : roll2 < 0.75 ? 1 : roll2 < 0.9 ? 2 : 3;
            k.want = [0.35 + r() * 0.25, 0.15 + r() * 0.1, 0.03, 1.2 + r() * 0.5][k.mode];
            k.turn = (r() - 0.5) * (k.mode === 3 ? 2.4 : 1.2); k.timer = [2 + r() * 4, 1.5 + r() * 2.5, 1.5 + r() * 3, 0.5 + r() * 0.5][k.mode];
            k.wantY = WY - 0.1 - r() * 0.3;
          }
          var pt = pondT(k.pos.x, k.pos.z), steer = k.turn * (k.mode === 2 ? 0.15 : 1) + Math.sin(t * 0.7 + k.ph) * 0.25;   // Wander
          if (pt > 0.72) { var toC = Math.atan2(-(PZ - k.pos.z), PX - k.pos.x), dh = Math.atan2(Math.sin(toC - k.hd), Math.cos(toC - k.hd)); steer += dh * (pt - 0.72) * 9; }   // Away from the bank
          if (pt > 0.86 && k.mode === 2) k.mode = 0;
          koi.forEach(function (o) { if (o === k || !o.pos) return; var dx = k.pos.x - o.pos.x, dz = k.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d < 1.1 && d > 0.001) { var away = Math.atan2(-dz, dx), da2 = Math.atan2(Math.sin(away - k.hd), Math.cos(away - k.hd)); steer += da2 * (1.1 - d) * 1.5; } });   // Room
          var turnRate = Math.max(-1.4, Math.min(1.4, steer)) * (0.4 + k.spd * 1.4);
          k.hd += turnRate * dt;
          k.spd += (k.want - k.spd) * Math.min(1, dt * (k.want > k.spd ? 2.5 : 0.8));   // Speed
          k.pos.x += Math.cos(k.hd) * k.spd * dt; k.pos.z -= Math.sin(k.hd) * k.spd * dt;
          var pt2 = pondT(k.pos.x, k.pos.z); if (pt2 > 0.92) { k.pos.x = PX + (k.pos.x - PX) * 0.92 / pt2; k.pos.z = PZ + (k.pos.z - PZ) * 0.92 / pt2; }   // Stay in the pond
          var bedY = groundHeight(k.pos.x, k.pos.z, FARM);
          k.y += ((k.wantY || k.y) - k.y) * Math.min(1, dt * 0.4); var y = Math.max(bedY + 0.14, Math.min(WY - 0.08, k.y));
          k.pitch += ((y - (k.lastY === undefined ? y : k.lastY)) / Math.max(dt, 0.001) * 2.5 - k.pitch) * Math.min(1, dt * 3); k.lastY = y;
          k.roll += (Math.max(-0.3, Math.min(0.3, -turnRate * 0.15)) - k.roll) * Math.min(1, dt * 3);   // Lean into turns
          kP.set(k.pos.x, y + Math.sin(t * 1.1 + k.ph) * 0.006, k.pos.z);
          var dir = k.hd;
          k.g.position.copy(kP); k.g.rotation.set(k.roll, dir, Math.max(-0.35, Math.min(0.35, k.pitch)), 'YXZ');
          k.beat = (k.beat + dt * (2 + k.spd * 9 + Math.abs(turnRate) * 2)) % 6.2832; k.beatU.value = 0; k.phU.value = k.beat;   // Tail beat
          k.shadow.position.set(kP.x, bedY + 0.015, kP.z); k.shadow.rotation.y = dir; var hgt = kP.y - bedY; k.shadow.scale.setScalar(k.g.scale.x * (1 + hgt * 1.5)); k.shadow.material.opacity = Math.max(0, 0.55 - hgt * 0.5) * (1 - night * 0.6);   // a soft shadow on the bed below
          var pulse = 0.5 + 0.5 * Math.sin(t * 1.7 + k.ph);
          k.bodyMat.emissiveIntensity = 0.35 + pulse * 0.2 + night * 1.2; k.rimU.value = 0.35 + pulse * 0.25 + night * 0.8; k.whiskMat.emissiveIntensity = k.sleeveMat.emissiveIntensity = k.bodyMat.emissiveIntensity; k.tipPts.material.opacity = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.6 + k.ph * 3), 3); k.tipPts.material.size = 0.02 + 0.02 * k.tipPts.material.opacity; k.crystalMat.emissiveIntensity = 0.3 + pulse * 0.35 + night;
          k.core.material.opacity = 0.25 + pulse * 0.2 + night * 0.3; k.orbs.forEach(function (o, oi) { var tw = 0.5 + 0.5 * Math.sin(t * 3.3 + k.ph + oi * 1.7); o.material.opacity = 0.5 + tw * 0.5; o.scale.setScalar(0.05 + tw * 0.04); });
          k.finMat.emissive.setHSL((k.kind.hue + Math.sin(t * 0.5 + k.ph) * 0.08 + 1) % 1, 0.85, 0.6); k.finMat.emissiveIntensity = 0.4 + pulse * 0.25 + night * 0.9;
          k.aura.material.opacity = 0.28 + pulse * 0.14 + night * 0.4;
          k.tick = (k.tick || 0) + dt;
          if (k.tick > 0.14) { k.tick = 0; k.trail.unshift({ x: kP.x + Math.cos(dir) * 0.08 * k.g.scale.x, y: kP.y, z: kP.z - Math.sin(dir) * 0.08 * k.g.scale.x, age: 0 }); if (k.trail.length > TRAIL) k.trail.pop(); }
          trC.set(k.kind.glow);
          for (var m = 0; m < TRAIL; m++) {
            var q = k.trail[m], o = n * TRAIL + m;
            if (!q) { tc.setXYZ(o, 0, 0, 0); continue; }
            q.age += dt; q.y += dt * 0.05;
            var f = Math.max(0, 1 - q.age / 2) * (0.5 + 0.5 * Math.sin(t * 9 + m)) * (0.6 + night * 0.4);
            tp.setXYZ(o, q.x, Math.min(q.y, WY - 0.03), q.z); tc.setXYZ(o, trC.r * f, trC.g * f, trC.b * f);
          }
        });
        tp.needsUpdate = tc.needsUpdate = true;
        var op = obGeo.attributes.position, oc = obGeo.attributes.color;
        koi.forEach(function (k, n) {
          trC.set(k.kind.glow); var c = k.g.position, sc2 = k.g.scale.x;
          for (var m = 0; m < ORB; m++) {
            var a2 = t * (0.9 + m * 0.07) + m * 0.63 + k.ph, rr4 = (0.12 + 0.06 * Math.sin(m * 1.3 + t)) * sc2, o = n * ORB + m, tw = 0.5 + 0.5 * Math.sin(t * 5 + m * 2.1);
            op.setXYZ(o, c.x + Math.cos(a2) * rr4, Math.min(c.y + Math.sin(a2 * 1.3 + m) * 0.05 * sc2, WY - 0.02), c.z + Math.sin(a2) * rr4);
            var f = tw * (0.5 + night * 0.5); oc.setXYZ(o, (trC.r * 0.6 + 0.4) * f, (trC.g * 0.6 + 0.4) * f, (trC.b * 0.6 + 0.4) * f);
          }
        });
        op.needsUpdate = oc.needsUpdate = true;
        bubT += dt;
        if (bubT > 0.35) {                                                 // a fish lets a few bubbles go
          bubT = 0; var kk = koi[Math.floor(Math.random() * koi.length)]; noseV.set(0.22, 0, 0); kk.g.localToWorld(noseV);
          for (var nb = 0; nb < 1 + Math.floor(Math.random() * 3); nb++) { var bb = bubs.find(function (q) { return q.y < -50; }); if (!bb) break; bb.x = noseV.x + (Math.random() - 0.5) * 0.02; bb.y = noseV.y - nb * 0.03; bb.z = noseV.z + (Math.random() - 0.5) * 0.02; bb.v = 0.18 + Math.random() * 0.12; bb.p = Math.random() * 6.28; }
        }
        var bp3 = buGeo.attributes.position;
        bubs.forEach(function (q, i) {
          if (q.y > -50) { q.y += q.v * dt; q.v += dt * 0.08; q.x += Math.sin(t * 6 + q.p) * dt * 0.03; if (q.y > WY - 0.01) q.y = -99; }
          bp3.setXYZ(i, q.x || 0, q.y, q.z || 0);
        });
        bp3.needsUpdate = true;
      }
    };
  })();
  function floorAt(x, z) { if (cottage && cottage.home.on) return cottage.home.y; return Math.max(pond ? pond.floor(x, z) : groundHeight(x, z, FARM), cottage ? cottage.step(x, z) : -1e9); }

  // The Cottage
  var cottage = (function () {
    var HX = 11, HZ = -23, W = 4.2, D = 2.8, WH = 3.1, RH = 3.3, OV = 0.5, OX = 0.45, TR = 1.5, TXl = -W - 0.35, TZl = D - 1, TH = 6.6, DC = 0.5, r = rand(2024);
    var g = new THREE.Group(); g.position.set(HX, 0, HZ); scene.add(g);
    var gMin = 1e9, gMax = -1e9;
    for (var gi = 0; gi <= 24; gi++) for (var gj = 0; gj <= 16; gj++) { var gh = groundHeight(HX - W - 2.3 + gi * (2 * W + 3.4) / 24, HZ - D - 0.2 + gj * (2 * D + 1.3) / 16, FARM); gMin = Math.min(gMin, gh); gMax = Math.max(gMax, gh); }
    var F = gMax + 0.3, YB = gMin - 0.4, KS = RH / D, RA = Math.atan(KS), RL = (D + OV) / Math.cos(RA), RY = F + WH + RH;
    var gFront = groundHeight(HX + DC, HZ + D + 1.6, FARM), NS = Math.max(1, Math.round((F - gFront) / 0.17)), RISE = (F - gFront + 0.03) / (NS + 0.3), SZ = D + 0.55 + NS * 0.36;

    function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    function wrap(w, h, x, y, rad, fn) { for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) { var px = x + ox * w, py = y + oy * h; if (px + rad > 0 && px - rad < w && py + rad > 0 && py - rad < h) fn(px, py); } }
    function blob(c, x, y, rad, col, a) { var gr = c.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(' + col + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + col + ',0)'); c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    function grain(c, w, h, amt) { var id = c.getImageData(0, 0, w, h), d = id.data; for (var i = 0; i < d.length; i += 4) { var n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; } c.putImageData(id, 0, 0); }
    function nmap(c, k) {
      var w = c.width, h = c.height, s = c.getContext('2d').getImageData(0, 0, w, h).data, o = cv(w, h), og = o.getContext('2d'), id = og.createImageData(w, h), d = id.data;
      function H(x, y) { x = (x + w) % w; y = (y + h) % h; return s[(y * w + x) * 4] / 255; }
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) { var dx = (H(x - 1, y) - H(x + 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k, l = Math.sqrt(dx * dx + dy * dy + 1), q = (y * w + x) * 4; d[q] = (dx / l * 0.5 + 0.5) * 255; d[q + 1] = (dy / l * 0.5 + 0.5) * 255; d[q + 2] = (0.5 / l + 0.5) * 255; d[q + 3] = 255; }
      og.putImageData(id, 0, 0); return canvasTex(o, false);
    }
    function T(c) { return canvasTex(c, true); }

    // Textures
    var plC = cv(1024, 1024), plH = cv(1024, 1024), pc = plC.getContext('2d'), ph = plH.getContext('2d');
    pc.fillStyle = '#cdc4d6'; pc.fillRect(0, 0, 1024, 1024); ph.fillStyle = '#808080'; ph.fillRect(0, 0, 1024, 1024);
    for (var i = 0; i < 520; i++) (function () {
      var x = r() * 1024, y = r() * 1024, rad = 14 + r() * 130, tn = r(), col = tn < 0.4 ? '250,246,255' : tn < 0.75 ? '112,100,130' : '140,142,118', a = 0.03 + r() * 0.07, hv = tn < 0.5 ? '220,220,220' : '40,40,40';
      wrap(1024, 1024, x, y, rad, function (px, py) { blob(pc, px, py, rad, col, a); blob(ph, px, py, rad * 0.7, hv, a * 2.2); });
    })();
    for (var i = 0; i < 260; i++) { var x = r() * 1024, y = r() * 1024, rad = 30 + r() * 90, a0 = r() * 6; ph.strokeStyle = 'rgba(' + (r() < 0.5 ? '200,200,200' : '60,60,60') + ',0.18)'; ph.lineWidth = 2 + r() * 5; ph.beginPath(); ph.arc(x, y, rad, a0, a0 + 0.6 + r()); ph.stroke(); }
    for (var i = 0; i < 90; i++) { var x = r() * 1024, len = 80 + r() * 400, y = r() * 1024; pc.fillStyle = 'rgba(80,76,96,' + (0.03 + r() * 0.05) + ')'; pc.fillRect(x, y, 2 + r() * 9, len); }
    for (var i = 0; i < 14; i++) { var x = r() * 1024, y = r() * 1024, a = r() * 6.28, n = 18 + r() * 40; pc.strokeStyle = 'rgba(70,62,82,0.55)'; ph.strokeStyle = '#1a1a1a'; pc.lineWidth = 1; ph.lineWidth = 2; pc.beginPath(); ph.beginPath(); pc.moveTo(x, y); ph.moveTo(x, y);
      for (var k = 0; k < n; k++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 5; y += Math.sin(a) * 5; pc.lineTo(x, y); ph.lineTo(x, y); } pc.stroke(); ph.stroke(); }
    grain(pc, 1024, 1024, 14); grain(ph, 1024, 1024, 46);

    var tbC = cv(256, 1024), tbH = cv(256, 1024), tc = tbC.getContext('2d'), tq = tbH.getContext('2d');
    tc.fillStyle = '#272b4a'; tc.fillRect(0, 0, 256, 1024); tq.fillStyle = '#808080'; tq.fillRect(0, 0, 256, 1024);
    for (var i = 0; i < 60; i++) blob(tc, r() * 256, r() * 1024, 30 + r() * 90, r() < 0.5 ? '10,12,30' : '90,100,150', 0.1 + r() * 0.12);
    for (var i = 0; i < 170; i++) { var x0 = r() * 256, dk = r() < 0.6, p0 = r() * 6, am = 2 + r() * 6; tc.strokeStyle = dk ? 'rgba(6,8,20,' + (0.2 + r() * 0.35) + ')' : 'rgba(100,112,170,' + (0.08 + r() * 0.14) + ')'; tq.strokeStyle = dk ? 'rgba(30,30,30,.55)' : 'rgba(190,190,190,.45)'; tc.lineWidth = tq.lineWidth = 0.6 + r() * 2.4;
      [tc, tq].forEach(function (c) { c.beginPath(); for (var y = 0; y <= 1024; y += 12) { var x = x0 + Math.sin(y * 0.006 + p0) * am + Math.sin(y * 0.023 + p0 * 2) * am * 0.3; if (y) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }); }
    for (var i = 0; i < 5; i++) { var kx = r() * 256, ky = r() * 1024; for (var k = 7; k > 0; k--) { tc.strokeStyle = 'rgba(8,8,20,' + (0.25 + k * 0.05) + ')'; tq.strokeStyle = 'rgba(40,40,40,.5)'; tc.lineWidth = tq.lineWidth = 1.2; [tc, tq].forEach(function (c) { c.beginPath(); c.ellipse(kx, ky, k * 2.4, k * 6, 0, 0, 6.29); c.stroke(); }); } }
    for (var i = 0; i < 9; i++) { var x = r() * 256, y = r() * 1024, len = 120 + r() * 420; tc.strokeStyle = 'rgba(4,4,12,.8)'; tq.strokeStyle = '#0a0a0a'; tc.lineWidth = 1; tq.lineWidth = 2.5; [tc, tq].forEach(function (c) { c.beginPath(); c.moveTo(x, y); for (var k = 0; k < len; k += 10) c.lineTo(x + Math.sin(k * 0.05) * 1.5 + (r() - 0.5), y + k); c.stroke(); }); }
    grain(tc, 256, 1024, 10); grain(tq, 256, 1024, 30);

    var ptC = cv(256, 512), pq = ptC.getContext('2d');
    pq.fillStyle = '#3b566e'; pq.fillRect(0, 0, 256, 512); pq.globalAlpha = 0.22; pq.drawImage(tbC, 0, 0, 256, 512); pq.globalAlpha = 1;
    for (var i = 0; i < 260; i++) { var x = r() * 256, y = r() * 512, l = 30 + r() * 140; pq.strokeStyle = r() < 0.5 ? 'rgba(120,150,175,.12)' : 'rgba(18,28,40,.14)'; pq.lineWidth = 1 + r() * 3; pq.beginPath(); pq.moveTo(x, y); pq.lineTo(x + (r() - 0.5) * 3, y + l); pq.stroke(); }
    for (var i = 0; i < 26; i++) blob(pq, r() * 256, r() * 512, 20 + r() * 60, r() < 0.5 ? '150,170,185' : '24,32,44', 0.06 + r() * 0.06);
    for (var i = 0; i < 40; i++) { var x = r() * 256, y = r() * 512; pq.strokeStyle = 'rgba(16,22,30,.3)'; pq.lineWidth = 0.7; pq.beginPath(); pq.moveTo(x, y); pq.lineTo(x + (r() - 0.5) * 2, y + 6 + r() * 20); pq.stroke(); }
    var pg = pq.createLinearGradient(0, 400, 0, 512); pg.addColorStop(0, 'rgba(20,24,20,0)'); pg.addColorStop(1, 'rgba(20,24,20,.18)'); pq.fillStyle = pg; pq.fillRect(0, 400, 256, 112);
    grain(pq, 256, 512, 10);

    var stC = cv(1024, 1024), stH = cv(1024, 1024), sc = stC.getContext('2d'), sq = stH.getContext('2d'), PAL = [[124, 120, 114], [108, 104, 100], [138, 132, 122], [96, 92, 90], [118, 112, 104], [130, 124, 116], [88, 86, 84], [112, 108, 110], [140, 128, 112], [102, 98, 92]];
    sc.fillStyle = '#4a453e'; sc.fillRect(0, 0, 1024, 1024); sq.fillStyle = '#1a1a1a'; sq.fillRect(0, 0, 1024, 1024);
    for (var i = 0; i < 9000; i++) { var x = r() * 1024, y = r() * 1024, v = r(); sc.fillStyle = v < 0.5 ? 'rgba(24,22,20,.55)' : 'rgba(120,112,100,.45)'; sc.fillRect(x, y, 1 + r() * 2, 1 + r() * 2); sq.fillStyle = v < 0.5 ? 'rgba(0,0,0,.5)' : 'rgba(90,90,90,.5)'; sq.fillRect(x, y, 2, 2); }
    for (var row = 0; row < 9; row++) {
      var ws = [], tot = 0; while (tot < 1024) { var ww = 80 + r() * 200; ws.push(ww); tot += ww; } var x0 = r() * 200, rh = 1024 / 9, cy0 = row * rh + rh / 2;
      ws.forEach(function (ww) {
        var sw = ww * 1024 / tot, cx = x0 + sw / 2, cy = cy0 + (r() - 0.5) * 12, hw = sw / 2 - 3 - r() * 4, hh = rh / 2 - 3 - r() * 4, pts = [], c0 = PAL[Math.floor(r() * PAL.length)], lich = r() < 0.3, nP = 7 + Math.floor(r() * 4), ph0 = r() * 6;
        var cu = function () { return 2 + r() * 6; }, c1 = cu(), c2 = cu(), c3 = cu(), c4 = cu();
        pts = [[-hw + c1, -hh], [(r() - 0.5) * hw * 0.8, -hh + r() * 4], [hw - c2, -hh], [hw, -hh + c2], [hw - r() * 4, (r() - 0.5) * hh * 0.6], [hw, hh - c3], [hw - c3, hh], [(r() - 0.5) * hw * 0.8, hh - r() * 4], [-hw + c4, hh], [-hw, hh - c4], [-hw + r() * 4, (r() - 0.5) * hh * 0.6], [-hw, -hh + c1]].map(function (q) { return [q[0] + (r() - 0.5) * 3, q[1] + (r() - 0.5) * 3]; });
        x0 += sw;
        wrap(1024, 1024, cx, cy, Math.max(hw, hh) + 4, function (px, py) {
          function path(c) { c.beginPath(); pts.forEach(function (p, k) { if (k) c.lineTo(px + p[0], py + p[1]); else c.moveTo(px + p[0], py + p[1]); }); c.closePath(); }
          sc.save(); sc.translate(1.5, 4); path(sc); sc.fillStyle = 'rgba(8,6,4,.6)'; sc.fill(); sc.restore();
          path(sc); sc.fillStyle = 'rgb(' + c0.join(',') + ')'; sc.fill();
          sc.save(); path(sc); sc.clip();
          for (var k = 0; k < 26; k++) { var d = r() < 0.5 ? -1 : 1, t = 14 + r() * 22; blob(sc, px + (r() - 0.5) * hw * 2, py + (r() - 0.5) * hh * 2, 4 + r() * (k < 6 ? 50 : 16), (c0[0] + d * t) + ',' + (c0[1] + d * t) + ',' + (c0[2] + d * t * 0.9), 0.35); }
          for (var k = 0; k < 420; k++) { var v = r(); sc.fillStyle = v < 0.5 ? 'rgba(30,28,26,.35)' : v < 0.95 ? 'rgba(190,184,174,.22)' : 'rgba(230,226,216,.4)'; sc.fillRect(px + (r() - 0.5) * hw * 2, py + (r() - 0.5) * hh * 2, 1 + r(), 1 + r()); }
          var lg2 = sc.createLinearGradient(0, py - hh, 0, py + hh); lg2.addColorStop(0, 'rgba(255,248,236,.16)'); lg2.addColorStop(0.45, 'rgba(255,248,236,0)'); lg2.addColorStop(1, 'rgba(10,8,6,.3)'); sc.fillStyle = lg2; sc.fillRect(px - hw, py - hh, hw * 2, hh * 2);
          sc.lineWidth = 10; sc.strokeStyle = 'rgba(12,10,8,.22)'; path(sc); sc.stroke();
          if (r() < 0.5) { sc.strokeStyle = 'rgba(26,24,30,.45)'; sc.lineWidth = 0.8; sc.beginPath(); var lx = px + (r() - 0.5) * hw, ly = py - hh; sc.moveTo(lx, ly); for (var k = 0; k < 8; k++) { lx += (r() - 0.5) * 10; ly += hh * 0.28; sc.lineTo(lx, ly); } sc.stroke(); }
          if (lich) for (var k = 0; k < 5; k++) blob(sc, px + (r() - 0.5) * hw * 1.4, py + hh * (0.2 + r() * 0.6), 2 + r() * 6, r() < 0.6 ? '96,104,72' : '150,150,128', 0.3);
          sc.lineWidth = 3; sc.strokeStyle = 'rgba(10,8,6,.45)'; path(sc); sc.stroke();
          sc.restore();
          path(sq); sq.fillStyle = '#505050'; sq.fill();
          sq.save(); path(sq); sq.clip();
          sq.fillStyle = '#d8d8d8'; sq.fillRect(px - hw, py - hh, hw * 2, hh * 2);
          for (var k = 0; k < 30; k++) blob(sq, px + (r() - 0.5) * hw * 2, py + (r() - 0.5) * hh * 2, 4 + r() * 22, r() < 0.5 ? '255,255,255' : '90,90,90', 0.16);
          sq.lineWidth = 12; sq.strokeStyle = 'rgba(40,40,40,.35)'; path(sq); sq.stroke(); sq.lineWidth = 5; sq.strokeStyle = 'rgba(20,20,20,.6)'; path(sq); sq.stroke();
          sq.restore();
        });
      });
    }
    grain(sc, 1024, 1024, 22); grain(sq, 1024, 1024, 70);
    var cfC = cv(512, 512), cfH = cv(512, 512), fq = cfC.getContext('2d'), fh = cfH.getContext('2d');
    fq.fillStyle = '#c4c2be'; fq.fillRect(0, 0, 512, 512); fh.fillStyle = '#909090'; fh.fillRect(0, 0, 512, 512);
    for (var k = 0; k < 40; k++) blob(fq, r() * 512, r() * 512, 40 + r() * 90, r() < 0.6 ? '120,116,108' : '214,210,202', 0.25);
    for (var k = 0; k < 600; k++) { var d = r() < 0.5, x = r() * 512, y = r() * 512, rd = 2 + r() * 14; blob(fq, x, y, rd, d ? '128,124,118' : '226,222,214', 0.35); blob(fh, x, y, rd, d ? '30,30,30' : '240,240,240', 0.35); }
    for (var k = 0; k < 40; k++) { var x = r() * 512, y = r() * 512, l = 40 + r() * 160, gs = fq.createLinearGradient(0, y, 0, y + l); gs.addColorStop(0, 'rgba(50,46,40,.18)'); gs.addColorStop(1, 'rgba(50,46,40,0)'); fq.fillStyle = gs; fq.fillRect(x, y, 2 + r() * 6, l); }
    for (var k = 0; k < 70; k++) { var x = r() * 512, y = r() * 512, a = 0.6 + (r() - 0.5) * 0.5; for (var j = 0; j < 4 + r() * 5; j++) { var ox = x + j * 5 * Math.sin(a), oy = y - j * 5 * Math.cos(a), l = 8 + r() * 14; fh.strokeStyle = 'rgba(10,10,10,.45)'; fh.lineWidth = 1.5; fh.beginPath(); fh.moveTo(ox, oy); fh.lineTo(ox + Math.cos(a) * l, oy + Math.sin(a) * l); fh.stroke(); fq.strokeStyle = 'rgba(70,66,60,.2)'; fq.lineWidth = 1; fq.beginPath(); fq.moveTo(ox, oy); fq.lineTo(ox + Math.cos(a) * l, oy + Math.sin(a) * l); fq.stroke(); } }
    for (var k = 0; k < 500; k++) { var x = r() * 512, y = r() * 512, rd = 0.5 + r() * 1.1; fh.fillStyle = 'rgba(0,0,0,.4)'; fh.beginPath(); fh.arc(x, y, rd, 0, 6.29); fh.fill(); fq.fillStyle = 'rgba(40,38,34,.2)'; fq.beginPath(); fq.arc(x, y, rd * 0.8, 0, 6.29); fq.fill(); }
    for (var k = 0; k < 4000; k++) { var v = r(); fq.fillStyle = v < 0.6 ? 'rgba(60,58,56,.25)' : v < 0.97 ? 'rgba(250,248,244,.16)' : 'rgba(255,255,255,.35)'; fq.fillRect(r() * 512, r() * 512, 1, 1); }
    for (var k = 0; k < 5; k++) { fq.strokeStyle = 'rgba(40,38,36,.4)'; fh.strokeStyle = 'rgba(0,0,0,.7)'; fq.lineWidth = fh.lineWidth = 1; var lx = r() * 512, ly = r() * 512; fq.beginPath(); fh.beginPath(); fq.moveTo(lx, ly); fh.moveTo(lx, ly); for (var j = 0; j < 7; j++) { lx += (r() - 0.5) * 14; ly += 8 + r() * 6; fq.lineTo(lx, ly); fh.lineTo(lx, ly); } fq.stroke(); fh.stroke(); }
    for (var k = 0; k < 18; k++) blob(fq, r() * 512, r() * 512, 3 + r() * 9, r() < 0.5 ? '104,112,84' : '170,168,148', 0.25);
    grain(fq, 512, 512, 20); grain(fh, 512, 512, 60);
    var dsC = cv(512, 512), dsH = cv(512, 512), dq = dsC.getContext('2d'), dh2 = dsH.getContext('2d');
    dq.fillStyle = '#7b7682'; dq.fillRect(0, 0, 512, 512); dh2.fillStyle = '#808080'; dh2.fillRect(0, 0, 512, 512);
    for (var i = 0; i < 90; i++) (function () { var x = r() * 512, y = r() * 512, rad = 10 + r() * 90, v = r(), col = v < 0.4 ? '160,154,166' : v < 0.8 ? '80,76,88' : '118,110,96'; wrap(512, 512, x, y, rad, function (px, py) { blob(dq, px, py, rad, col, 0.2); blob(dh2, px, py, rad * 0.6, v < 0.5 ? '200,200,200' : '60,60,60', 0.2); }); })();
    for (var i = 0; i < 7000; i++) { var x = r() * 512, y = r() * 512, v = r(); dq.fillStyle = v < 0.4 ? 'rgba(40,38,46,.6)' : v < 0.85 ? 'rgba(186,182,192,.5)' : 'rgba(250,248,240,.7)'; dq.fillRect(x, y, 1 + r() * 1.4, 1 + r() * 1.4); dh2.fillStyle = v < 0.4 ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.35)'; dh2.fillRect(x, y, 1.5, 1.5); }
    for (var i = 0; i < 260; i++) { var x = r() * 600 - 40, y = r() * 512, l = 20 + r() * 50; dh2.strokeStyle = 'rgba(' + (r() < 0.5 ? '40,40,40' : '210,210,210') + ',.3)'; dq.strokeStyle = 'rgba(60,56,66,.07)'; dh2.lineWidth = dq.lineWidth = 1 + r(); [dq, dh2].forEach(function (c) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + l * 0.5, y + l * 0.15); c.stroke(); }); }
    for (var i = 0; i < 10; i++) blob(dq, r() * 512, r() * 512, 3 + r() * 9, '160,170,128', 0.45);
    grain(dq, 512, 512, 14); grain(dh2, 512, 512, 40);

    var slC = cv(128, 256), slH = cv(128, 256), lc = slC.getContext('2d'), lh = slH.getContext('2d');
    lc.fillStyle = '#d4d2da'; lc.fillRect(0, 0, 128, 256); lh.fillStyle = '#808080'; lh.fillRect(0, 0, 128, 256);
    for (var i = 0; i < 90; i++) { var y = r() * 256, x = r() * 128, l = 20 + r() * 90, hv = r() < 0.5; lc.fillStyle = hv ? 'rgba(255,255,255,.12)' : 'rgba(40,36,56,.14)'; lc.fillRect(x - l / 2, y, l, 1 + r() * 3); lh.fillStyle = hv ? 'rgba(220,220,220,.4)' : 'rgba(30,30,30,.4)'; lh.fillRect(x - l / 2, y, l, 2 + r() * 4); }
    for (var i = 0; i < 18; i++) blob(lc, r() * 128, r() * 256, 10 + r() * 30, r() < 0.6 ? '60,56,80' : '230,230,240', 0.12);
    for (var i = 0; i < 8; i++) blob(lc, r() * 128, 200 + r() * 56, 4 + r() * 9, '150,160,120', 0.35);
    grain(lc, 128, 256, 16); grain(lh, 128, 256, 50);

    var drC = cv(512, 1024), drH = cv(512, 1024), dc = drC.getContext('2d'), dh = drH.getContext('2d');
    dh.fillStyle = '#909090'; dh.fillRect(0, 0, 512, 1024);
    var pw = [], pt = 0; for (var p = 0; p < 5; p++) { pw.push(0.85 + r() * 0.3); pt += pw[p]; } var px = 0;
    pw.forEach(function (w0, p) {
      var w = w0 / pt * 512, x0 = px, base = [[58, 36, 82], [64, 40, 90], [54, 33, 76], [68, 44, 94], [60, 38, 86]][p];
      dc.save(); dc.beginPath(); dc.rect(x0, 0, w, 1024); dc.clip(); dh.save(); dh.beginPath(); dh.rect(x0, 0, w, 1024); dh.clip();
      dc.fillStyle = 'rgb(' + base.join(',') + ')'; dc.fillRect(x0, 0, w, 1024);
      var kn = []; for (var k = 0; k < 1 + Math.floor(r() * 2); k++) kn.push([x0 + w * (0.2 + r() * 0.6), 80 + r() * 860, 3 + r() * 5]);
      for (var l = 0; l < 70; l++) {
        var lx = x0 + r() * w, ph = r() * 6, dk = r() < 0.6; dc.strokeStyle = dk ? 'rgba(18,8,26,' + (0.15 + r() * 0.25) + ')' : 'rgba(140,110,170,' + (0.06 + r() * 0.1) + ')'; dc.lineWidth = dh.lineWidth = 0.6 + r() * 1.6; dh.strokeStyle = dk ? 'rgba(40,40,40,.35)' : 'rgba(220,220,220,.25)';
        dc.beginPath(); dh.beginPath();
        for (var y = 0; y <= 1024; y += 8) { var x = lx + Math.sin(y * 0.004 + ph) * 3 + Math.sin(y * 0.02 + ph * 2) * 0.8; kn.forEach(function (q) { var off = lx - q[0], dy = y - q[1]; x += Math.sign(off || 1) * q[2] * 1.6 * Math.exp(-dy * dy / (q[2] * q[2] * 14)) * Math.exp(-off * off / (q[2] * q[2] * 9)); }); if (y) { dc.lineTo(x, y); dh.lineTo(x, y); } else { dc.moveTo(x, y); dh.moveTo(x, y); } }
        dc.stroke(); dh.stroke();
      }
      kn.forEach(function (q) { blob(dc, q[0], q[1], q[2] * 2.5, '20,10,24', 0.35); for (var k = 3; k > 0; k--) { dc.fillStyle = k % 2 ? 'rgba(22,12,28,.3)' : 'rgba(46,28,60,.3)'; dc.beginPath(); dc.ellipse(q[0], q[1], q[2] * k / 3, q[2] * k / 1.6, 0, 0, 6.29); dc.fill(); } dh.fillStyle = '#c0c0c0'; dh.beginPath(); dh.ellipse(q[0], q[1], q[2], q[2] * 2, 0, 0, 6.29); dh.fill(); });
      dc.restore(); dh.restore(); px += w;
      if (p < 4) { dc.fillStyle = 'rgba(6,2,10,.95)'; dc.fillRect(px - 2.5, 0, 5, 1024); dc.fillStyle = 'rgba(120,96,140,.25)'; dc.fillRect(px + 2.5, 0, 2, 1024); dh.fillStyle = '#101010'; dh.fillRect(px - 3.5, 0, 7, 1024); dh.fillStyle = '#707070'; dh.fillRect(px - 6, 0, 2.5, 1024); dh.fillRect(px + 3.5, 0, 2.5, 1024); }
    });
    var gd = dc.createLinearGradient(0, 760, 0, 1024); gd.addColorStop(0, 'rgba(20,14,10,0)'); gd.addColorStop(1, 'rgba(20,14,10,.3)'); dc.fillStyle = gd; dc.fillRect(0, 760, 512, 264);
    blob(dc, 412, 575, 70, '110,84,130', 0.15);
    var agC = cv(256, 256), aq = agC.getContext('2d'); aq.fillStyle = '#b8b6b0'; aq.fillRect(0, 0, 256, 256);
    for (var k = 0; k < 120; k++) blob(aq, r() * 256, r() * 256, 4 + r() * 26, r() < 0.55 ? '52,48,44' : '226,224,218', 0.3); grain(aq, 256, 256, 26);
    var brC = cv(256, 256), bq = brC.getContext('2d'); bq.fillStyle = '#c4a46a'; bq.fillRect(0, 0, 256, 256);
    for (var k = 0; k < 140; k++) blob(bq, r() * 256, r() * 256, 4 + r() * 30, r() < 0.6 ? '70,52,28' : r() < 0.85 ? '222,196,140' : '90,110,80', 0.22); grain(bq, 256, 256, 18);
    var irC = cv(256, 256), iq = irC.getContext('2d'); iq.fillStyle = '#3a3836'; iq.fillRect(0, 0, 256, 256);
    for (var k = 0; k < 160; k++) blob(iq, r() * 256, r() * 256, 3 + r() * 16, r() < 0.2 ? '120,64,34' : r() < 0.6 ? '20,18,18' : '90,88,84', 0.35); grain(iq, 256, 256, 30);
    grain(dc, 512, 1024, 12); grain(dh, 512, 1024, 26);

    var glC = cv(512, 512), gq = glC.getContext('2d'), glH = cv(512, 512), gh = glH.getContext('2d'); gq.scale(2, 2); gh.scale(2, 2);
    gh.fillStyle = '#606060'; gh.fillRect(0, 0, 256, 256);
    function dia(c, a, b) { var P = function (p, q) { return [(p + q) * 32, (q - p) * 64]; }, v = [P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)]; c.beginPath(); v.forEach(function (q, k) { if (k) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); return v; }
    for (var a = -6; a <= 6; a++) for (var b = -2; b <= 10; b++) {
      var v = dia(gq, a, b), cx = (v[0][0] + v[2][0]) / 2, cy = (v[0][1] + v[2][1]) / 2, t = r(), l = 0.75 + r() * 0.3;
      gq.fillStyle = 'rgba(' + Math.floor((150 + t * 30) * l) + ',' + Math.floor((172 + t * 20) * l) + ',' + Math.floor((190 - t * 25) * l) + ',' + (0.14 + r() * 0.12) + ')'; gq.fill();
      gq.save(); dia(gq, a, b); gq.clip(); var hg = gq.createLinearGradient(cx - 30, cy - 40 + r() * 20, cx + 30, cy + 40); var hp = 0.2 + r() * 0.6; hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(hp, 'rgba(255,255,255,' + (0.05 + r() * 0.12) + ')'); hg.addColorStop(Math.min(1, hp + 0.15), 'rgba(255,255,255,0)'); gq.fillStyle = hg; gq.fillRect(cx - 40, cy - 70, 80, 140);
      for (var k = 0; k < 3; k++) { gq.strokeStyle = 'rgba(255,255,255,.022)'; gq.lineWidth = 1.5; gq.beginPath(); gq.ellipse(cx + (r() - 0.5) * 10, cy + (r() - 0.5) * 20, 6 + k * 7, 12 + k * 12, 0, 0, 6.29); gq.stroke(); }
      gq.restore();
      gh.save(); dia(gh, a, b); gh.clip(); blob(gh, cx + (r() - 0.5) * 12, cy + (r() - 0.5) * 20, 30, r() < 0.5 ? '120,120,120' : '80,80,80', 0.5); gh.restore();
    }
    var gr2 = gq.createRadialGradient(128, 128, 90, 128, 128, 190); gr2.addColorStop(0, 'rgba(70,64,50,0)'); gr2.addColorStop(1, 'rgba(70,64,50,.35)'); gq.fillStyle = gr2; gq.fillRect(0, 0, 256, 256);
    [[gq, 'rgba(62,62,68,1)', 2.8], [gh, '#ffffff', 3.4], [gh, '#c8c8c8', 4.6]].forEach(function (L, n) { L[0].strokeStyle = L[1]; L[0].lineWidth = L[2]; if (n === 2) L[0].globalCompositeOperation = 'destination-over'; for (var k = -4; k <= 8; k++) { L[0].beginPath(); L[0].moveTo(k * 64, 0); L[0].lineTo(k * 64 + 128, 256); L[0].stroke(); L[0].beginPath(); L[0].moveTo(k * 64, 256); L[0].lineTo(k * 64 + 128, 0); L[0].stroke(); } L[0].globalCompositeOperation = 'source-over'; });
    gq.strokeStyle = 'rgba(190,190,198,.4)'; gq.lineWidth = 0.6;
    for (var k = -4; k <= 8; k++) { gq.beginPath(); gq.moveTo(k * 64 - 0.8, 0); gq.lineTo(k * 64 + 127.2, 256); gq.stroke(); gq.beginPath(); gq.moveTo(k * 64 - 0.8, 256); gq.lineTo(k * 64 + 127.2, 0); gq.stroke(); }
    for (var k = -4; k <= 8; k++) for (var m = -4; m <= 8; m++) { var x = (k + m) * 32 + 64, y = (m - k) * 64; if (x > -5 && x < 261 && y > -5 && y < 261) { gq.fillStyle = 'rgba(80,80,86,1)'; gq.beginPath(); gq.arc(x, y, 2.4, 0, 6.29); gq.fill(); gh.fillStyle = '#ffffff'; gh.beginPath(); gh.arc(x, y, 2.6, 0, 6.29); gh.fill(); } }

    function roomTex(seed) {
      var c = cv(1024, 1024), q = c.getContext('2d'), rr = rand(seed), X = function (m) { return (m + 1.3) / 2.6 * 1024; }, Y = function (h) { return (2.5 - h) / 2.5 * 1024; };
      function pick(a) { return a[Math.floor(rr() * a.length)]; }
      q.fillStyle = '#b6a18a'; q.fillRect(0, 0, 1024, 1024);
      for (var k = 0; k < 160; k++) blob(q, rr() * 1024, rr() * 1024, 20 + rr() * 110, rr() < 0.5 ? '214,200,180' : '112,96,80', 0.06 + rr() * 0.1);
      for (var k = 0; k < 6; k++) { q.strokeStyle = 'rgba(80,64,50,.35)'; q.lineWidth = 1; q.beginPath(); var x = rr() * 1024, y = rr() * 600; q.moveTo(x, y); for (var j = 0; j < 12; j++) { x += (rr() - 0.5) * 16; y += 6 + rr() * 8; q.lineTo(x, y); } q.stroke(); }
      var fl = q.createLinearGradient(0, Y(0.6), 0, 1024); fl.addColorStop(0, 'rgba(40,26,16,0)'); fl.addColorStop(1, 'rgba(40,26,16,.45)'); q.fillStyle = fl; q.fillRect(0, Y(0.6), 1024, 1024);
      q.fillStyle = '#3a2416'; q.fillRect(0, Y(0.14), 1024, Y(0) - Y(0.14)); q.fillStyle = 'rgba(160,110,70,.5)'; q.fillRect(0, Y(0.14), 1024, 3);
      q.fillStyle = '#2a1a10'; q.fillRect(0, 0, 1024, 26); q.fillStyle = 'rgba(0,0,0,.35)'; q.fillRect(0, 26, 1024, 10);
      var x0 = X(-0.82), x1 = X(0.82), top = Y(2.12);
      q.fillStyle = '#3e2818'; q.fillRect(x0, top, x1 - x0, Y(0.02) - top);
      for (var k = 0; k < 40; k++) { q.strokeStyle = rr() < 0.5 ? 'rgba(20,10,6,.35)' : 'rgba(110,74,46,.25)'; q.lineWidth = 1 + rr() * 2; q.beginPath(); var gx = x0 + rr() * (x1 - x0); q.moveTo(gx, top); q.bezierCurveTo(gx + 6, top + 200, gx - 6, top + 500, gx + 3, Y(0.02)); q.stroke(); }
      [x0 - 16, x1].forEach(function (ux) { var gr = q.createLinearGradient(ux, 0, ux + 16, 0); gr.addColorStop(0, '#24160d'); gr.addColorStop(0.4, '#5a3a24'); gr.addColorStop(1, '#2a1a10'); q.fillStyle = gr; q.fillRect(ux, top - 10, 16, Y(0) - top + 10); });
      var gl = q.createLinearGradient(0, top - 22, 0, top); gl.addColorStop(0, '#6a4630'); gl.addColorStop(1, '#3a2416'); q.fillStyle = gl; q.fillRect(x0 - 24, top - 22, x1 - x0 + 48, 22);
      function shadowBelow(y) { var g2 = q.createLinearGradient(0, y, 0, y + 34); g2.addColorStop(0, 'rgba(10,5,2,.55)'); g2.addColorStop(1, 'rgba(10,5,2,0)'); q.fillStyle = g2; q.fillRect(x0, y, x1 - x0, 34); }
      function bottle(cx, by, w, h, liq, shape) {
        q.save(); q.fillStyle = 'rgba(0,0,0,.35)'; q.beginPath(); q.ellipse(cx + 4, by, w * 0.6, 4, 0, 0, 6.29); q.fill();
        function body() { q.beginPath(); if (shape === 0) { q.moveTo(cx - w * 0.16, by - h); q.lineTo(cx - w * 0.16, by - h * 0.66); q.bezierCurveTo(cx - w * 0.6, by - h * 0.58, cx - w * 0.62, by - h * 0.05, cx - w * 0.3, by); q.lineTo(cx + w * 0.3, by); q.bezierCurveTo(cx + w * 0.62, by - h * 0.05, cx + w * 0.6, by - h * 0.58, cx + w * 0.16, by - h * 0.66); q.lineTo(cx + w * 0.16, by - h); }
          else { var sh2 = shape === 1 ? 0.62 : 0.85; q.moveTo(cx - w * (shape === 1 ? 0.15 : 0.42), by - h); q.lineTo(cx - w * (shape === 1 ? 0.15 : 0.42), by - h * sh2 - (shape === 1 ? h * 0.12 : 0)); q.quadraticCurveTo(cx - w * 0.5, by - h * sh2, cx - w * 0.5, by - h * sh2 + h * 0.08); q.lineTo(cx - w * 0.5, by - 3); q.quadraticCurveTo(cx - w * 0.5, by, cx - w * 0.44, by); q.lineTo(cx + w * 0.44, by); q.quadraticCurveTo(cx + w * 0.5, by, cx + w * 0.5, by - 3); q.lineTo(cx + w * 0.5, by - h * sh2 + h * 0.08); q.quadraticCurveTo(cx + w * 0.5, by - h * sh2, cx + w * (shape === 1 ? 0.15 : 0.42), by - h * sh2 - (shape === 1 ? h * 0.12 : 0)); q.lineTo(cx + w * (shape === 1 ? 0.15 : 0.42), by - h); }
          q.closePath(); }
        body(); var gb = q.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0); gb.addColorStop(0, 'rgba(12,16,18,.92)'); gb.addColorStop(0.5, 'rgba(40,46,50,.75)'); gb.addColorStop(1, 'rgba(10,12,14,.92)'); q.fillStyle = gb; q.fill();
        q.save(); body(); q.clip(); var ly = by - h * (0.35 + rr() * 0.3); var lg = q.createLinearGradient(0, ly, 0, by); lg.addColorStop(0, 'rgba(' + liq + ',.95)'); lg.addColorStop(1, 'rgba(' + liq.split(',').map(function (v) { return Math.floor(v * 0.35); }).join(',') + ',.98)'); q.fillStyle = lg; q.fillRect(cx - w, ly, w * 2, by - ly);
        q.fillStyle = 'rgba(255,255,255,.35)'; q.fillRect(cx - w, ly, w * 2, 2); blob(q, cx, by - (by - ly) * 0.4, w * 0.5, liq, 0.5);
        var hg = q.createLinearGradient(cx - w * 0.42, 0, cx - w * 0.2, 0); hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.5, 'rgba(255,250,240,.55)'); hg.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = hg; q.fillRect(cx - w * 0.42, by - h, w * 0.22, h);
        q.fillStyle = 'rgba(255,240,220,.18)'; q.fillRect(cx + w * 0.3, by - h * 0.6, w * 0.08, h * 0.55);
        if (rr() < 0.7 && shape !== 0) { q.fillStyle = pick(['#d8c8a0', '#cdb98c', '#e0d4b4']); var lw2 = w * 0.7, lh = h * 0.22, lyy = by - h * 0.5; q.fillRect(cx - lw2 / 2, lyy, lw2, lh); q.strokeStyle = 'rgba(70,40,20,.7)'; q.lineWidth = 1; for (var j = 0; j < 3; j++) { q.beginPath(); q.moveTo(cx - lw2 * 0.35, lyy + lh * (0.3 + j * 0.22)); q.lineTo(cx - lw2 * 0.35 + lw2 * (0.4 + rr() * 0.3), lyy + lh * (0.3 + j * 0.22)); q.stroke(); } }
        q.restore();
        q.strokeStyle = 'rgba(200,210,215,.35)'; q.lineWidth = 1.2; body(); q.stroke();
        var cw = (shape === 2 ? w * 0.84 : w * 0.32); q.fillStyle = pick(['#9a7650', '#8a6a44', '#6a2030', '#2a2a40']); q.fillRect(cx - cw / 2, by - h - h * 0.08, cw, h * 0.1); q.fillStyle = 'rgba(255,230,200,.25)'; q.fillRect(cx - cw / 2, by - h - h * 0.08, cw * 0.3, h * 0.1);
        q.restore();
      }
      function books(xs, by, n) { var x = xs; for (var j = 0; j < n; j++) { var bw = 12 + rr() * 10, bh = 70 + rr() * 50, lean = j === n - 1 && rr() < 0.5 ? 0.18 : 0; q.save(); q.translate(x + bw / 2, by); q.rotate(lean); var col = pick(['#5a1e2a', '#1e3448', '#3a2a5a', '#4a3a1a', '#24402a', '#5a3a22', '#2a2030']); var gb2 = q.createLinearGradient(-bw / 2, 0, bw / 2, 0); gb2.addColorStop(0, 'rgba(0,0,0,.4)'); gb2.addColorStop(0.3, 'rgba(255,255,255,.1)'); gb2.addColorStop(1, 'rgba(0,0,0,.45)'); q.fillStyle = col; q.fillRect(-bw / 2, -bh, bw, bh); q.fillStyle = gb2; q.fillRect(-bw / 2, -bh, bw, bh); q.fillStyle = 'rgba(210,170,90,.75)'; q.fillRect(-bw / 2, -bh + 10, bw, 2); q.fillRect(-bw / 2, -14, bw, 2); q.fillRect(-bw * 0.25, -bh * 0.6, bw * 0.5, bh * 0.15); q.restore(); x += bw + 1 + (lean ? 8 : 0); } return x; }
      function candle(cx, by) { q.fillStyle = '#eee4cc'; q.fillRect(cx - 6, by - 46, 12, 46); q.fillStyle = 'rgba(120,100,70,.35)'; q.fillRect(cx + 2, by - 46, 4, 46); q.fillStyle = '#f4ecd8'; q.beginPath(); q.ellipse(cx - 6, by - 30, 3, 9, 0, 0, 6.29); q.fill(); blob(q, cx, by - 58, 46, '255,200,120', 0.35); q.fillStyle = '#fff6d0'; q.beginPath(); q.ellipse(cx, by - 56, 3.5, 9, 0, 0, 6.29); q.fill(); q.fillStyle = '#ffd070'; q.beginPath(); q.ellipse(cx, by - 52, 2.4, 5, 0, 0, 6.29); q.fill(); }
      var LIQ = ['60,200,170', '210,70,160', '240,180,60', '130,90,240', '90,170,255', '120,210,90', '230,90,60', '250,240,220'];
      [0.48, 0.98, 1.44, 1.9].forEach(function (sh, si) {
        var y = Y(sh); q.fillStyle = '#5a3a24'; q.fillRect(x0, y, x1 - x0, 14); q.fillStyle = '#7c5434'; q.fillRect(x0, y - 4, x1 - x0, 5); q.fillStyle = 'rgba(255,210,160,.25)'; q.fillRect(x0, y, x1 - x0, 2); shadowBelow(y + 14);
        var x = x0 + 10 + rr() * 20;
        while (x < x1 - 40) {
          var t = rr();
          if (si === 0 && t < 0.5) { x = books(x, y - 4, 3 + Math.floor(rr() * 4)) + 10; continue; }
          if (t < 0.2) x = books(x, y - 4, 2 + Math.floor(rr() * 3)) + 10;
          else if (t < 0.3) { candle(x + 8, y - 4); x += 30; }
          else { var shp = Math.floor(rr() * 3), bw2 = shp === 2 ? 44 + rr() * 20 : 30 + rr() * 18, bh2 = shp === 2 ? 50 + rr() * 30 : 60 + rr() * 60; if (x + bw2 > x1 - 10) break; bottle(x + bw2 / 2, y - 4, bw2, bh2, pick(LIQ), shp); x += bw2 + 4 + rr() * 10; }
        }
      });
      for (var k = 0; k < 4; k++) {
        var hx = X(-1.15 + k * 0.78 + (rr() - 0.5) * 0.1), hy = 26 + 40 + rr() * 50; if (k === 1 || k === 2) hy = 30 + rr() * 20;
        q.strokeStyle = 'rgba(170,140,100,.9)'; q.lineWidth = 1.5; q.beginPath(); q.moveTo(hx, 26); q.lineTo(hx, hy); q.stroke();
        for (var j = 0; j < 70; j++) { var a = (rr() - 0.5) * 0.9, l = 50 + rr() * 70; q.strokeStyle = pick(['rgba(70,90,40,.9)', 'rgba(110,100,50,.9)', 'rgba(60,70,40,.9)', 'rgba(120,80,50,.85)']); q.lineWidth = 1 + rr() * 1.5; q.beginPath(); q.moveTo(hx, hy); var ex = hx + Math.sin(a) * l, ey = hy + Math.cos(a) * l; q.quadraticCurveTo(hx + Math.sin(a) * l * 0.3, hy + l * 0.5, ex, ey); q.stroke(); if (rr() < 0.7) { q.fillStyle = pick(['rgba(80,110,50,.9)', 'rgba(120,120,60,.9)', 'rgba(90,70,110,.9)']); q.beginPath(); q.ellipse(ex, ey, 3, 6, a, 0, 6.29); q.fill(); } }
        q.fillStyle = '#a08860'; q.fillRect(hx - 6, hy - 3, 12, 6);
      }
      q.save(); q.translate(X(-1.02), Y(0.02)); q.rotate(0.06); q.fillStyle = '#5a3a20'; q.fillRect(-4, -620, 8, 620); for (var j = 0; j < 60; j++) { q.strokeStyle = pick(['rgba(170,140,80,.9)', 'rgba(130,100,60,.9)']); q.lineWidth = 1.5; q.beginPath(); q.moveTo((rr() - 0.5) * 12, -150); q.lineTo((rr() - 0.5) * 60, 0); q.stroke(); } q.fillStyle = '#6a4a2a'; q.fillRect(-10, -160, 20, 14); q.restore();
      var fx = X(0.92), fy = Y(1.85); q.fillStyle = '#2a1a10'; q.fillRect(fx, fy, 130, 170); q.fillStyle = '#d4c4a0'; q.fillRect(fx + 10, fy + 10, 110, 150); blob(q, fx + 65, fy + 85, 70, '150,120,80', 0.3);
      q.strokeStyle = 'rgba(60,40,30,.8)'; q.lineWidth = 1.2; q.beginPath(); q.arc(fx + 65, fy + 80, 42, 0, 6.29); q.stroke();
      for (var j = 0; j < 8; j++) { var a = j / 8 * 6.283, mx = fx + 65 + Math.cos(a) * 42, my = fy + 80 + Math.sin(a) * 42; q.fillStyle = '#3a2a20'; q.beginPath(); q.arc(mx, my, 7, 0, 6.29); q.fill(); q.fillStyle = '#d4c4a0'; q.beginPath(); q.arc(mx + Math.cos(j * 0.785) * 7 * (j < 4 ? 1 : -1) * 0.8, my, 7, 0, 6.29); q.fill(); }
      grain(q, 1024, 1024, 8);
      return T(c);
    }
    var cuC = cv(512, 512), cq = cuC.getContext('2d');
    [[0, 1], [512, -1]].forEach(function (s) {
      var s0 = s[0], s1 = s[1];
      function wid(y) { return y < 300 ? 150 - (y / 300) * 80 : 70 + Math.pow((y - 300) / 212, 0.7) * 58; }
      cq.beginPath(); cq.moveTo(s0, 0); for (var y = 0; y <= 512; y += 8) cq.lineTo(s0 + s1 * wid(y), y); cq.lineTo(s0, 512); cq.closePath(); cq.fillStyle = '#40184a'; cq.fill();
      cq.save(); cq.clip();
      for (var f = 0; f < 16; f++) { var fr = (f + 0.5) / 16; cq.strokeStyle = f % 2 ? 'rgba(160,100,180,.3)' : 'rgba(8,0,14,.5)'; cq.lineWidth = 9; cq.beginPath(); for (var y = 0; y <= 512; y += 8) { var xx = s0 + s1 * wid(y) * fr; if (y) cq.lineTo(xx, y); else cq.moveTo(xx, y); } cq.stroke(); }
      var sg3 = cq.createLinearGradient(s0, 0, s0 + s1 * 150, 0); sg3.addColorStop(0, 'rgba(0,0,0,.35)'); sg3.addColorStop(0.7, 'rgba(255,200,150,.12)'); sg3.addColorStop(1, 'rgba(0,0,0,.3)'); cq.fillStyle = sg3; cq.fillRect(0, 0, 512, 512);
      cq.restore();
    });
    cq.fillStyle = '#2a1a10'; cq.fillRect(0, 0, 512, 16); cq.fillStyle = 'rgba(160,110,70,.5)'; cq.fillRect(0, 3, 512, 3);
    var curtT = T(cuC);
    var ROOM = [
      'vec3 rd = normalize(vRD); if (rd.z > -0.001) rd.z = -0.001; vec3 ro = vec3(vRP.xy, 0.0);',
      'vec3 bmin = vec3(-1.3, -1.3, -2.6), bmax = vec3(1.3, 1.2, 0.0);',
      'vec3 tt = (mix(bmin, bmax, step(0.0, rd)) - ro) / rd; float t = min(min(tt.x, tt.y), tt.z); vec3 hp = ro + rd * t; vec3 col;',
      'if (t == tt.z) col = mapTexelToLinear(texture2D(map, vec2((hp.x + 1.3) / 2.6, (hp.y + 1.3) / 2.5))).rgb;',
      'else if (t == tt.y && rd.y < 0.0) {',
      '  float bi = floor(hp.x * 5.0), gx = fract(hp.x * 5.0);',
      '  col = vec3(0.2, 0.12, 0.07) * (0.75 + 0.5 * rh(bi)) * (0.88 + 0.12 * sin(hp.z * 55.0 + bi * 9.0 + sin(hp.z * 7.0 + bi) * 2.0));',
      '  col *= 0.4 + 0.6 * smoothstep(0.0, 0.05, gx) * smoothstep(1.0, 0.95, gx);',
      '  float rl = length((hp.xz - vec2(0.0, -1.2)) / vec2(0.9, 0.6)); if (rl < 1.0) col = mix(vec3(0.2, 0.04, 0.1), vec3(0.3, 0.12, 0.06), step(0.8, rl)) * (0.85 + 0.15 * sin(rl * 40.0));',
      '} else if (t == tt.y) { col = vec3(0.42, 0.36, 0.3); if (fract(hp.z * 1.5 + 0.3) < 0.22) col = vec3(0.12, 0.075, 0.05); }',
      'else { col = vec3(0.5, 0.42, 0.34) * (0.92 + 0.08 * sin(hp.z * 3.0 + hp.y * 5.0)); if (hp.y < -0.4) { col = vec3(0.24, 0.14, 0.08); if (fract(hp.z * 2.0) < 0.04 || abs(hp.y + 0.43) < 0.015) col *= 0.5; } }',
      'vec3 ad = min(hp - bmin, bmax - hp); float mid = ad.x + ad.y + ad.z - min(ad.x, min(ad.y, ad.z)) - max(ad.x, max(ad.y, ad.z));',
      'float ld = length(hp - vec3(0.35, -0.55, -1.7)); col *= vec3(1.0, 0.8, 0.55) * (0.3 + 2.0 / (1.0 + ld * ld * 1.5)) * (0.45 + 0.55 * smoothstep(0.0, 0.6, mid));',
      'vec4 cu = mapTexelToLinear(texture2D(uCurt, vUv)); col = mix(col * 0.8, cu.rgb * vec3(1.0, 0.82, 0.62), cu.a);',
      'float fr = pow(1.0 - abs(normalize(vRD).z), 3.0); vec2 gu = vUv - 0.5; col = mix(col, vec3(0.62, 0.68, 0.78) * (0.8 + 0.4 * (vUv.y - gu.x * 0.5)), 0.1 + 0.45 * fr);',
      'col += vec3(0.9, 0.95, 1.0) * 0.18 * smoothstep(0.05, 0.0, abs(gu.x + gu.y * 0.6 + 0.12)) + vec3(0.9, 0.95, 1.0) * 0.08 * smoothstep(0.03, 0.0, abs(gu.x + gu.y * 0.6 + 0.2));',
      'diffuseColor.rgb *= col;'
    ].join('\n');
    function roomMat(t) {
      var m = new THREE.MeshBasicMaterial({ map: t });
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uCurt = { value: curtT };
        sh.vertexShader = 'varying vec3 vRP;\nvarying vec3 vRD;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRP = position;\nvec3 rdd = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;\nvRD = vec3(dot(modelMatrix[0].xyz, rdd), dot(modelMatrix[1].xyz, rdd), dot(modelMatrix[2].xyz, rdd));');
        sh.fragmentShader = 'uniform sampler2D uCurt;\nvarying vec3 vRP;\nvarying vec3 vRD;\nfloat rh(float n) { return fract(sin(n * 127.1) * 43758.5453); }\n' + sh.fragmentShader.replace('#include <map_fragment>', ROOM);
      };
      return m;
    }

    var fgC = cv(256, 256), fq = fgC.getContext('2d');
    fq.fillStyle = '#76727e'; fq.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 50; i++) blob(fq, r() * 256, r() * 256, 10 + r() * 50, r() < 0.5 ? '170,166,180' : '50,48,60', 0.15);
    for (var i = 0; i < 12; i++) blob(fq, r() * 256, r() * 256, 4 + r() * 12, '170,186,130', 0.4);
    grain(fq, 256, 256, 30);

    function glowTex(soft) { var c = cv(64, 64), q = c.getContext('2d'), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(soft, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); return T(c); }
    var glowT = glowTex(0.25);
    var puffC = cv(128, 128), pf = puffC.getContext('2d');
    for (var i = 0; i < 26; i++) { var a = r() * 6.28, d0 = r() * 30; blob(pf, 64 + Math.cos(a) * d0, 64 + Math.sin(a) * d0, 18 + r() * 26, '255,255,255', 0.22); }
    var puffT = T(puffC);

    var env = new THREE.CubeTexture(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map(function (f) {
      var c = cv(64, 64), q = c.getContext('2d'), gr = q.createLinearGradient(0, 0, 0, 64);
      if (f === 'py') { q.fillStyle = '#c4d6ff'; q.fillRect(0, 0, 64, 64); } else if (f === 'ny') { q.fillStyle = '#39422e'; q.fillRect(0, 0, 64, 64); }
      else { gr.addColorStop(0, '#b9cdfa'); gr.addColorStop(0.5, '#efe2f2'); gr.addColorStop(0.56, '#6a7a52'); gr.addColorStop(1, '#3a4430'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); }
      return c;
    }));
    env.encoding = THREE.sRGBEncoding; env.needsUpdate = true;

    function std(o) { return new THREE.MeshStandardMaterial(o); }
    function damp(m) {
      m.onBeforeCompile = function (sh) {
        sh.vertexShader = 'varying float vHy;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvHy = (modelMatrix * vec4(transformed, 1.0)).y;');
        sh.fragmentShader = 'varying float vHy;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat dmp = 1.0 - smoothstep(' + F.toFixed(3) + ', ' + (F + 0.9).toFixed(3) + ', vHy);\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.64, 0.56), dmp * 0.75);');
      };
      return m;
    }
    var plasterM = damp(std({ map: T(plC), normalMap: nmap(plH, 2.2), roughness: 0.94, color: '#c4bacb' })), timberM = std({ map: T(tbC), normalMap: nmap(tbH, 2.5), roughness: 0.78, envMap: env, envMapIntensity: 0.25 }),
      paintM = std({ map: T(ptC), normalMap: nmap(tbH, 1.4), roughness: 0.7 }), stoneM = damp(std({ map: T(stC), normalMap: nmap(stH, 6), roughness: 0.9 })), dressM = damp(std({ map: T(dsC), normalMap: nmap(dsH, 2.2), roughness: 0.86 })), faceM = damp(std({ map: T(cfC), normalMap: nmap(cfH, 3.5), roughness: 0.92 })),
      slateM = std({ map: T(slC), normalMap: nmap(slH, 2), roughness: 0.48, metalness: 0.08, envMap: env, envMapIntensity: 0.5 }), deckM = std({ color: '#1c1a2a', roughness: 0.9, map: T(tbC) }),
      doorM = std({ map: T(drC), normalMap: nmap(drH, 3), roughness: 0.82, envMap: env, envMapIntensity: 0.12 }), flagM = std({ map: T(fgC), normalMap: nmap(fgC, 1.5), roughness: 0.92 }),
      silverM = std({ color: '#d4d6e4', metalness: 1, roughness: 0.26, envMap: env }), oldAgM = std({ color: '#a8a49a', metalness: 1, roughness: 0.48, envMap: env }), tarnM = std({ map: T(agC), normalMap: nmap(agC, 1.5), metalness: 1, roughness: 0.42, envMap: env }), knM = std({ map: T(irC), color: '#c8c4bc', metalness: 0.95, roughness: 0.36, envMap: env, envMapIntensity: 1.1 }), drIronM = std({ map: T(irC), normalMap: nmap(irC, 2.5), metalness: 0.75, roughness: 0.7, envMap: env, envMapIntensity: 0.35 }), ironM = std({ color: '#26252e', metalness: 0.8, roughness: 0.62, envMap: env, envMapIntensity: 0.3 }),
      clayM = std({ color: '#7a4c40', roughness: 0.85 }), sootM = new THREE.MeshBasicMaterial({ color: '#08070a' }),
      glassM = std({ map: T(glC), normalMap: nmap(glH, 2.5), transparent: true, metalness: 0.6, roughness: 0.07, envMap: env, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide }),
      roomMs = [roomTex(11), roomTex(29), roomTex(47)].map(roomMat),
      clearM = std({ color: '#b4c4dc', transparent: true, opacity: 0.2, metalness: 0.85, roughness: 0.03, envMap: env, envMapIntensity: 1.5, depthWrite: false, side: THREE.DoubleSide });
    timberM.normalScale.set(0.8, 0.8); slateM.normalScale.set(0.6, 0.6);
    var timberHM = timberM.clone(); timberHM.map = timberM.map.clone(); timberHM.normalMap = timberM.normalMap.clone(); [timberHM.map, timberHM.normalMap].forEach(function (t) { t.rotation = Math.PI / 2; t.needsUpdate = true; });
    var gutM = std({ color: '#9aa0b0', metalness: 0.9, roughness: 0.38, envMap: env, side: THREE.DoubleSide });

    function mUV(geo, su, sv, ou, ov) {
      var p = geo.attributes.position, n = geo.userData.fn ? new THREE.Float32BufferAttribute(geo.userData.fn, 3) : geo.attributes.normal, uv = []; sv = sv || su; ou = ou || 0; ov = ov || 0;
      for (var i = 0; i < p.count; i++) { var ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay > ax && ay > az) uv.push(p.getX(i) * su + ou, p.getZ(i) * sv + ov); else if (ax > az) uv.push(p.getZ(i) * su + ou, p.getY(i) * sv + ov); else uv.push(p.getX(i) * su + ou, p.getY(i) * sv + ov); }
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return geo;
    }
    function rbox(w, h, d, rr, jit, seg) {
      seg = seg || 3; var geo = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = geo.attributes.position, nn = geo.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), hx = w / 2 - rr, hy = h / 2 - rr, hz = d / 2 - rr, ph0 = r() * 10, fn = [];
      for (var i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z))); v.sub(c); var L = v.length(); if (L > 1e-6) v.multiplyScalar(1 / L); else v.set(nn.getX(i), nn.getY(i), nn.getZ(i));
        fn.push(nn.getX(i), nn.getY(i), nn.getZ(i)); nn.setXYZ(i, v.x, v.y, v.z); var k = rr + (jit ? jit * (Math.sin(c.x * 9 + ph0) * Math.sin(c.y * 7 + c.z * 8 + ph0) + Math.sin(c.x * 23 - c.z * 19 + ph0) * 0.4) : 0); p.setXYZ(i, c.x + v.x * k, c.y + v.y * k, c.z + v.z * k);
      }
      geo.userData.fn = fn; return geo;
    }
    function tube(par, a, b, rad, mat) { var m = add(par, new THREE.CylinderGeometry(rad, rad, a.distanceTo(b), 12), mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return m; }
    function add(par, geo, mat, x, y, z, rx, ry, rz, noShadow) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); if (!noShadow) m.castShadow = true; m.receiveShadow = true; par.add(m); return m; }
    function ext(shape, depth, bev, seg) { return new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: !!bev, bevelThickness: bev || 0, bevelSize: bev ? bev * 0.8 : 0, bevelSegments: 2, curveSegments: seg || 16 }); }
    function starShape(R, rIn, n) { var s = new THREE.Shape(); for (var k = 0; k <= n * 2; k++) { var a = k / (n * 2) * Math.PI * 2 + Math.PI / 2, rr2 = k % 2 ? rIn : R; if (k) s.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); else s.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2); } return s; }
    function crescent(R) { var s = new THREE.Shape(); s.absarc(0, 0, R, -0.8 * Math.PI, 0.8 * Math.PI, false); s.absarc(-0.2 * R, 0, 0.847 * R, 2.373, -2.373, true); return s; }
    var glows = [], flames = [];
    function glowSprite(par, x, y, z, s, col, base) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: base })); sp.position.set(x, y, z); sp.scale.setScalar(s); par.add(sp); glows.push([sp, base, r() * 6]); return sp; }

    // Walls
    function side(x, z, ry) { var o = new THREE.Group(); o.position.set(x, F, z); o.rotation.y = ry; g.add(o); return o; }
    var front = side(0, D, 0), back = side(0, -D, Math.PI), right = side(W, 0, Math.PI / 2), left = side(-W, 0, -Math.PI / 2);
    function rectHole(s, u, v, w, h) { var p = new THREE.Path(); p.moveTo(u - w / 2, v); p.lineTo(u + w / 2, v); p.lineTo(u + w / 2, v + h); p.lineTo(u - w / 2, v + h); p.lineTo(u - w / 2, v); s.holes.push(p); }
    function archPath(p, u, w, h) { p.moveTo(u - w / 2, 0); p.lineTo(u + w / 2, 0); p.lineTo(u + w / 2, h - w / 2); p.absarc(u, h - w / 2, w / 2, 0, Math.PI, false); p.lineTo(u - w / 2, 0); return p; }
    function circHole(s, u, v, rad) { var p = new THREE.Path(); p.absarc(u, v, rad, 0, Math.PI * 2, true); s.holes.push(p); }
    function wallMesh(o, s) { var geo = ext(s, 0.3, 0, 32); geo.translate(0, 0, -0.3); mUV(geo, 1 / 3); add(o, geo, plasterM, 0, 0, 0); }
    function beam(o, u1, v1, u2, v2, wd, z) {
      var du = u2 - u1, dv = v2 - v1, L = Math.hypot(du, dv), w2 = wd * (0.92 + r() * 0.16), geo = rbox(w2, L, 0.075, 0.014, 0.004);
      mUV(geo, 1 / 0.4, 1 / 1.6, r(), r()); geo.rotateZ(Math.atan2(dv, du) - Math.PI / 2 + (r() - 0.5) * 0.008); geo.translate((u1 + u2) / 2, (v1 + v2) / 2, z === undefined ? 0.02 : z); add(o, geo, timberM, 0, 0, 0);
    }

    var fs = new THREE.Shape(); fs.moveTo(-W, 0); fs.lineTo(W, 0); fs.lineTo(W, WH); fs.lineTo(-W, WH); fs.lineTo(-W, 0);
    var dp = archPath(new THREE.Path(), DC, 1.2, 2.3); fs.holes.push(dp); rectHole(fs, -1.9, 0.9, 1, 1.2); rectHole(fs, 2.85, 0.9, 1, 1.2); wallMesh(front, fs);
    var bs = new THREE.Shape(); bs.moveTo(-W, 0); bs.lineTo(W, 0); bs.lineTo(W, WH); bs.lineTo(-W, WH); bs.lineTo(-W, 0); rectHole(bs, -0.8, 0.9, 1, 1.2); rectHole(bs, 2.3, 1.1, 0.8, 1); wallMesh(back, bs);
    function gable() { var s = new THREE.Shape(); s.moveTo(-D, 0); s.lineTo(D, 0); s.lineTo(D, WH); s.lineTo(0, WH + RH); s.lineTo(-D, WH); s.lineTo(-D, 0); return s; }
    var rs = gable(); rectHole(rs, -1, 0.9, 1, 1.2); circHole(rs, 0, WH + 1.25, 0.42); wallMesh(right, rs);
    var ls = gable(); rectHole(ls, -1.5, 0.95, 0.8, 1.1); wallMesh(left, ls);

    [front, back].forEach(function (o, n) {
      if (n) beam(o, -W, 0.09, W, 0.09, 0.18); else { beam(o, -W, 0.09, -0.415, 0.09, 0.18); beam(o, 1.415, 0.09, W, 0.09, 0.18); } beam(o, -W, WH - 0.09, W, WH - 0.09, 0.18); beam(o, W - 0.09, 0.18, W - 0.09, WH - 0.18, 0.18);
      if (n) { beam(o, -W + 0.09, 0.18, -W + 0.09, WH - 0.18, 0.18); beam(o, -W, 0.8, W, 0.8, 0.14); beam(o, -W, 2.2, W, 2.2, 0.14); [-2.1, 0.55, 3.3].forEach(function (u) { beam(o, u, 0.18, u, WH - 0.18, 0.15); }); beam(o, 0.55, 0.8, 1.5, 0.18, 0.12); beam(o, -2.1, 2.2, -3.1, WH - 0.18, 0.12); beam(o, 3.3, 2.2, 2.6, WH - 0.18, 0.12); }
      else {
        [-0.5, 1.5].forEach(function (u) { beam(o, u, 0.18, u, WH - 0.18, 0.17); });
        beam(o, -W, 0.8, -0.5, 0.8, 0.14); beam(o, 1.5, 0.8, W, 0.8, 0.14); beam(o, -W, 2.2, -0.5, 2.2, 0.14); beam(o, 1.5, 2.2, W, 2.2, 0.14);
        beam(o, -0.5, 2.3, -1.15, WH - 0.18, 0.12); beam(o, 1.5, 2.3, 2.15, WH - 0.18, 0.12); beam(o, W - 0.09, 2.3, W - 0.75, WH - 0.18, 0.12); beam(o, -3.2, 2.3, -2.55, WH - 0.18, 0.12);
        beam(o, -0.5, 0.72, -1.05, 0.18, 0.12); beam(o, 1.5, 0.72, 2.05, 0.18, 0.12); beam(o, W - 0.09, 0.72, W - 0.62, 0.18, 0.12);
      }
    });
    [right, left].forEach(function (o, n) {
      beam(o, -D, 0.09, D, 0.09, 0.18); beam(o, -D, WH - 0.09, D, WH - 0.09, 0.18); beam(o, -D + 0.09, 0.18, -D + 0.09, WH - 0.18, 0.18); beam(o, D - 0.09, 0.18, D - 0.09, WH - 0.18, 0.18);
      beam(o, -D, 0.8, D, 0.8, 0.14); beam(o, -D, 2.2, D, 2.2, 0.14);
      [-0.85, 0.85].forEach(function (u) { beam(o, u, WH, u, WH + RH * (1 - Math.abs(u) / D) - 0.12, 0.15); });
      beam(o, -D + 0.12, WH + 0.12, -0.05, WH + RH - 0.12, 0.13, 0.03); beam(o, D - 0.12, WH + 0.12, 0.05, WH + RH - 0.12, 0.13, 0.03);
      if (!n) { beam(o, 0.2, 0.18, 0.2, WH - 0.18, 0.15); beam(o, 0.2, 2.2, 1.0, WH - 0.18, 0.12); } else beam(o, -0.6, 0.18, -0.6, WH - 0.18, 0.15);
    });

    var pl = rbox(2 * W + 0.16, F - YB, 2 * D + 0.16, 0.03, 0.01, 4); mUV(pl, 1 / 2.4); add(g, pl, stoneM, 0, (F + YB) / 2, 0);
    var cap = rbox(2 * W + 0.24, 0.08, 2 * D + 0.24, 0.025); mUV(cap, 1); add(g, cap, dressM, 0, F - 0.02, 0);

    // Windows
    var rsC = cv(64, 256), rq = rsC.getContext('2d');
    for (var k = 0; k < 7; k++) { var x = 20 + r() * 24, g3 = rq.createLinearGradient(0, 0, 0, 160 + r() * 90); g3.addColorStop(0, 'rgba(120,62,30,.75)'); g3.addColorStop(0.3, 'rgba(110,60,34,.35)'); g3.addColorStop(1, 'rgba(100,60,40,0)'); rq.fillStyle = g3; rq.fillRect(x, 0, 2 + r() * 6, 256); }
    blob(rq, 32, 6, 16, '110,58,28', 0.6);
    var rustM = new THREE.MeshBasicMaterial({ map: T(rsC), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    var gmC = cv(16, 128), gmq = gmC.getContext('2d'), gmg = gmq.createLinearGradient(0, 0, 0, 128); gmg.addColorStop(0, 'rgba(30,34,26,0)'); gmg.addColorStop(1, 'rgba(30,34,26,.55)'); gmq.fillStyle = gmg; gmq.fillRect(0, 0, 16, 128);
    var grimeM = new THREE.MeshBasicMaterial({ map: T(gmC), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    var bdMs = [0.84, 0.92, 1, 1.08].map(function (l) { var m = paintM.clone(); m.color.setScalar(l); return m; });
    var lfC = cv(256, 256), lq = lfC.getContext('2d'), lfH = cv(256, 256), lh = lfH.getContext('2d'); lh.fillStyle = '#808080'; lh.fillRect(0, 0, 256, 256);
    function leafPath(c, ox, ivy) {
      c.beginPath();
      if (ivy) { c.moveTo(ox + 64, 232); [[36, 250, 4, 206], [24, 184, 34, 170], [2, 150, 12, 112], [36, 114, 46, 98], [50, 40, 64, 6], [78, 40, 82, 98], [92, 114, 116, 112], [126, 150, 94, 170], [104, 184, 124, 206], [92, 250, 64, 232]].forEach(function (q) { c.quadraticCurveTo(ox + q[0], q[1], ox + q[2], q[3]); }); }
      else { c.moveTo(ox + 64, 252); c.bezierCurveTo(ox + 8, 220, ox + 4, 110, ox + 64, 4); c.bezierCurveTo(ox + 124, 110, ox + 120, 220, ox + 64, 252); }
    }
    [[0, 0, '42,74,40', '28,50,28'], [128, 1, '30,56,32', '18,36,22']].forEach(function (L) {
      var ox = L[0];
      lq.save(); leafPath(lq, ox, L[1]); lq.clip();
      var gr = lq.createLinearGradient(ox, 0, ox + 128, 0); gr.addColorStop(0, 'rgb(' + L[3] + ')'); gr.addColorStop(0.5, 'rgb(' + L[2] + ')'); gr.addColorStop(1, 'rgb(' + L[3] + ')'); lq.fillStyle = gr; lq.fillRect(ox, 0, 128, 256);
      for (var i = 0; i < 40; i++) blob(lq, ox + r() * 128, r() * 256, 8 + r() * 24, r() < 0.5 ? '90,110,50' : '10,24,14', 0.12);
      lh.save(); leafPath(lh, ox, L[1]); lh.clip(); lh.fillStyle = '#9a9a9a'; lh.fillRect(ox, 0, 128, 256);
      if (L[1]) {
        var VN = [[64, 16], [16, 116], [112, 116], [10, 200], [118, 200]];
        VN.forEach(function (e) { var gx = (e[0] + 64) / 2, gy = (e[1] + 228) / 2; lq.save(); lq.lineCap = 'round'; lq.strokeStyle = 'rgba(70,110,60,.35)'; lq.lineWidth = 14; lq.beginPath(); lq.moveTo(ox + 64, 228); lq.quadraticCurveTo(ox + gx + (e[0] - 64) * 0.05, gy, ox + e[0], e[1]); lq.stroke(); lq.restore(); });
        [[lq, 'rgba(160,180,140,.5)', 2.2], [lh, '#404040', 3.4]].forEach(function (V) {
          var c = V[0]; c.lineCap = 'round';
          VN.forEach(function (e, n) {
            c.strokeStyle = V[1]; c.lineWidth = V[2]; c.beginPath(); c.moveTo(ox + 64, 228); c.quadraticCurveTo(ox + (e[0] + 64) / 2, (e[1] + 228) / 2 + 6, ox + e[0], e[1]); c.stroke(); c.lineWidth = V[2] * 0.35;
            for (var j = 1; j < 4; j++) { var t3 = j / 4, px = 64 + (e[0] - 64) * t3, py = 228 + (e[1] - 228) * t3, nx = -(e[1] - 228), ny = e[0] - 64, nl = Math.hypot(nx, ny) || 1; [-1, 1].forEach(function (sg) { c.beginPath(); c.moveTo(ox + px, py); c.lineTo(ox + px + (nx / nl * sg * 11 + (e[0] - 64) * 0.1), py + ny / nl * sg * 11 + (e[1] - 228) * 0.1); c.stroke(); }); }
          });
        });
      } else [[lq, 'rgba(150,180,120,.5)', 2.2], [lh, '#4a4a4a', 3]].forEach(function (V) {
        var c = V[0]; c.strokeStyle = V[1]; c.lineWidth = V[2]; c.beginPath(); c.moveTo(ox + 64, 252); c.lineTo(ox + 64, 14); c.stroke(); c.lineWidth = V[2] * 0.55;
        [[220, 14, 170], [220, 114, 170], [180, 12, 120], [180, 116, 120], [140, 18, 80], [140, 110, 80], [100, 26, 46], [100, 102, 46]].forEach(function (s) { c.beginPath(); c.moveTo(ox + 64, s[0]); c.quadraticCurveTo(ox + (s[1] + 64) / 2, s[2] + (s[0] - s[2]) * 0.3, ox + s[1], s[2]); c.stroke(); });
      });
      lq.strokeStyle = 'rgba(10,20,10,.5)'; lq.lineWidth = 5; leafPath(lq, ox, L[1]); lq.stroke(); lq.restore(); lh.restore();
    });
    var lfT = T(lfC), leafM2 = std({ map: lfT, normalMap: nmap(lfH, 3), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45, envMap: env, envMapIntensity: 0.35 }), leafD = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lfT, alphaTest: 0.5 });
    function leafGeo(ivy, len) {
      var gq2 = new THREE.PlaneGeometry(len * (ivy ? 0.95 : 0.62), len, 6, 6), p = gq2.attributes.position, uv = gq2.attributes.uv; gq2.translate(0, len * (ivy ? 0.4 : 0.5), 0);
      for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i) / len; p.setZ(i, ivy ? x * x * 2.5 + Math.abs(x) * 0.12 - y * y * len * 0.25 : Math.abs(x) * 0.35 - y * y * len * 0.35); uv.setX(i, uv.getX(i) * 0.5 + (ivy ? 0.5 : 0)); }
      gq2.computeVertexNormals(); return gq2;
    }
    var bpC = cv(256, 64), bq = bpC.getContext('2d'), bpg = bq.createLinearGradient(0, 0, 0, 64); bpg.addColorStop(0, '#8a7aa8'); bpg.addColorStop(0.35, '#e4dcf4'); bpg.addColorStop(1, '#fbf8ff'); bq.fillStyle = bpg; bq.fillRect(0, 0, 256, 64);
    for (var k = 0; k < 5; k++) { var vx = (k + 0.5) * 256 / 5; bq.strokeStyle = 'rgba(70,40,120,.5)'; bq.lineWidth = 2; bq.beginPath(); bq.moveTo(vx, 0); bq.lineTo(vx, 60); bq.stroke(); for (var j = 0; j < 6; j++) { var dx = (j - 2.5) * 7; bq.strokeStyle = 'rgba(80,50,130,.22)'; bq.lineWidth = 1; bq.beginPath(); bq.moveTo(vx + dx * 0.3, 0); bq.lineTo(vx + dx, 56); bq.stroke(); } bq.strokeStyle = 'rgba(60,30,100,.35)'; bq.lineWidth = 3; bq.beginPath(); bq.moveTo(k * 256 / 5, 0); bq.lineTo(k * 256 / 5, 64); bq.stroke(); }
    grain(bq, 256, 64, 14);
    var bellM = std({ map: T(bpC), side: THREE.DoubleSide, roughness: 0.55, emissive: '#3c2a78', emissiveIntensity: 0.1 }), stemM = std({ color: '#141c0e', roughness: 0.8 }), vineM = std({ color: '#0e0b07', roughness: 0.85 });
    var bellG = (function () {
      var pts = [[0.0025, 0], [0.006, -0.003], [0.0095, -0.01], [0.012, -0.019], [0.0145, -0.026], [0.019, -0.031], [0.0225, -0.0325]].map(function (q) { return new THREE.Vector2(q[0], q[1]); });
      var gg = new THREE.LatheGeometry(pts, 40), p = gg.attributes.position;
      for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), f = Math.min(1, -y / 0.0325), c5 = Math.cos(a * 5), m = 1 + 0.07 * c5 * f * f; p.setXYZ(i, x * m, y + 0.0045 * (1 - c5) * 0.5 * Math.pow(f, 4) - 0.002 * Math.max(0, c5) * f * f * f, z * m); }
      gg.computeVertexNormals(); return gg;
    })();
    var calG = (function () { var a = new THREE.ConeGeometry(0.006, 0.009, 5, 1, true).toNonIndexed(), b = new THREE.CylinderGeometry(0.0011, 0.0013, 0.03, 5, 1, true).toNonIndexed(); a.translate(0, -0.0015, 0); a.rotateX(Math.PI); a.translate(0, 0.002, 0); b.translate(0, 0.017, 0); var o2 = new THREE.BufferGeometry(); ['position', 'normal'].forEach(function (n) { var A = a.attributes[n].array, B = b.attributes[n].array, C = new Float32Array(A.length + B.length); C.set(A); C.set(B, A.length); o2.setAttribute(n, new THREE.BufferAttribute(C, 3)); }); return o2; })();
    var pisG = new THREE.CylinderGeometry(0.0009, 0.0011, 0.026, 5); pisG.translate(0, -0.013, 0);
    var soC = cv(256, 128), sq = soC.getContext('2d'); sq.fillStyle = '#2b2018'; sq.fillRect(0, 0, 256, 128);
    for (var i = 0; i < 900; i++) { var t2 = r(); sq.fillStyle = t2 < 0.5 ? 'rgba(14,10,8,.7)' : t2 < 0.85 ? 'rgba(70,54,40,.6)' : 'rgba(120,112,100,.7)'; sq.beginPath(); sq.arc(r() * 256, r() * 128, 0.6 + r() * (t2 > 0.85 ? 2.4 : 1.4), 0, 6.29); sq.fill(); }
    for (var i = 0; i < 10; i++) blob(sq, r() * 256, r() * 128, 10 + r() * 18, '50,70,36', 0.35);
    var soilM = std({ map: T(soC), roughness: 1 });
    function windowAt(o, u, v, w, h, opt) {
      var fw = 0.075, geo;
      [[u - w / 2 + fw / 2, v + h / 2, fw, h], [u + w / 2 - fw / 2, v + h / 2, fw, h], [u, v + h - fw / 2, w, fw], [u, v + fw / 2, w, fw], [u, v + h / 2, 0.05, h], [u, v + h * 0.64, w, 0.05]].forEach(function (b) { geo = rbox(b[2], b[3], 0.13, 0.008); mUV(geo, 1 / 0.4, 1 / 1.6, r(), r()); add(o, geo, timberM, b[0], b[1], -0.1); });
      [-1, 1].forEach(function (sd) { var cx = u + sd * (w / 4 - 0.0125), sw = w / 2 - 0.075 - 0.025, sy0 = v + fw, sh2 = h - 2 * fw; [[cx - sw / 2 + 0.02, sy0 + sh2 / 2, 0.04, sh2], [cx + sw / 2 - 0.02, sy0 + sh2 / 2, 0.04, sh2], [cx, sy0 + sh2 - 0.02, sw, 0.04], [cx, sy0 + 0.025, sw, 0.05]].forEach(function (b) { geo = rbox(b[2], b[3], 0.05, 0.008); mUV(geo, 1 / 0.4, 1 / 1.6, r(), r()); add(o, geo, timberM, b[0], b[1], -0.13); }); });
      add(o, new THREE.PlaneGeometry(w - 0.1, h - 0.1), glassM, u, v + h / 2, -0.135, 0, 0, 0, true).renderOrder = 3;
      add(o, new THREE.PlaneGeometry(w, h), roomMs[Math.floor(r() * 3)], u, v + h / 2, -0.26, 0, 0, 0, true);
      geo = rbox(w + 0.34, 0.075, 0.24, 0.018, 0.004); mUV(geo, 1, 1, r(), r()); add(o, geo, dressM, u, v - 0.035, 0.06, 0.06);
      geo = rbox(w + 0.5, 0.17, 0.09, 0.016, 0.004); mUV(geo, 1 / 1.6, 1 / 0.4, r(), r()); add(o, geo, timberHM, u, v + h + 0.085, 0.03);
      if (opt.sh) [-1, 1].forEach(function (sd) {
        var lw = w / 2 + 0.03, sh = new THREE.Group(); sh.position.set(u + sd * (w / 2 + 0.012), v + 0.01, 0.035); sh.rotation.y = -sd * 0.05; o.add(sh);
        for (var k = 0; k < 4; k++) { var bh = h - 0.02 - r() * 0.008; geo = rbox(lw / 4 - 0.007, bh, 0.028, 0.0065, 0.002); mUV(geo, 1 / 0.6, 1 / 1.2, r(), r()); add(sh, geo, bdMs[Math.floor(r() * 4)], sd * (lw / 8 + k * lw / 4), bh / 2, 0, 0, 0, (r() - 0.5) * 0.006); }
        add(sh, new THREE.PlaneGeometry(lw - 0.006, 0.28), grimeM, sd * lw / 2, 0.14, 0.0145, 0, 0, 0, true);
        [0.16, h - 0.16].forEach(function (y) {
          geo = rbox(lw - 0.03, 0.1, 0.026, 0.005, 0.0015); mUV(geo, 1 / 1.2, 1 / 0.6, r(), r()); add(sh, geo, paintM, sd * lw / 2, y, -0.027);
          var st = new THREE.Shape(); st.moveTo(0, -0.02); st.lineTo(lw * 0.7, -0.014); st.quadraticCurveTo(lw * 0.78, -0.03, lw * 0.82, 0); st.quadraticCurveTo(lw * 0.78, 0.03, lw * 0.7, 0.014); st.lineTo(0, 0.02); st.lineTo(0, -0.02);
          var sg = ext(st, 0.004, 0.0015); sg.attributes.uv.array.forEach(function (q, n, a) { a[n] = q * 3; }); add(sh, sg, drIronM, 0, y, 0.016, 0, sd < 0 ? Math.PI : 0, 0);
          for (var n = 0; n < 4; n++) add(sh, new THREE.SphereGeometry(0.0055, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), drIronM, sd * (0.05 + n * lw * 0.17), y, 0.021, Math.PI / 2, 0, 0);
          [0.3, 0.62, 0.8].forEach(function (f) { var rl = 0.06 + r() * 0.1; add(sh, new THREE.PlaneGeometry(0.028, rl), rustM, sd * lw * f, y - 0.018 - rl / 2, 0.0146, 0, 0, 0, true); });
          add(sh, new THREE.CylinderGeometry(0.011, 0.011, 0.05, 10), drIronM, 0, y, 0.008);
          add(o, new THREE.BoxGeometry(0.03, 0.012, 0.05), drIronM, u + sd * (w / 2 + 0.004), v + 0.01 + y - 0.031, 0.02);
        });
        var br = Math.atan2(h - 0.42, lw - 0.1), bl = Math.hypot(h - 0.42, lw - 0.1); geo = rbox(0.075, bl, 0.024, 0.005, 0.0015); mUV(geo, 1 / 0.6, 1 / 1.2); geo.rotateZ(sd * (Math.PI / 2 - br)); add(sh, geo, paintM, sd * lw / 2, h / 2 - 0.01, -0.026);
        var dg = new THREE.Group(); dg.position.set(u + sd * (w / 2 + lw + 0.05), v + 0.16, 0.06); o.add(dg);
        add(dg, new THREE.CylinderGeometry(0.009, 0.012, 0.03, 8), drIronM, 0, 0, -0.015, Math.PI / 2);
        var dog = new THREE.Shape(); dog.moveTo(-0.008, 0); dog.lineTo(0.008, 0); dog.lineTo(0.008, 0.09); dog.quadraticCurveTo(0.008, 0.12, -0.02, 0.125); dog.lineTo(-0.02, 0.11); dog.quadraticCurveTo(-0.006, 0.108, -0.008, 0.09); dog.lineTo(-0.008, 0);
        var dgg = ext(dog, 0.006, 0.002); dgg.attributes.uv.array.forEach(function (q, n, a) { a[n] = q * 3; }); add(dg, dgg, drIronM, 0, 0, 0.002, 0, 0, sd * 0.35);
      });
      if (opt.box) {
        var bx = new THREE.Group(); bx.position.set(u, v - 0.17, 0.2); o.add(bx);
        for (var k = 0; k < 3; k++) { geo = rbox(w + 0.16, 0.071, 0.24, 0.004, 0.002); mUV(geo, 1 / 1.2, 1 / 0.6, r(), r()); add(bx, geo, paintM, 0, -0.074 + k * 0.074, 0); }
        [-1, 1].forEach(function (sd) { geo = rbox(0.045, 0.235, 0.255, 0.008, 0.002); mUV(geo, 1 / 0.6, 1 / 1.2, r(), r()); add(bx, geo, paintM, sd * (w / 2 + 0.09), 0, 0.004); });
        [-1, 1].forEach(function (sd) { geo = rbox(w + 0.28, 0.025, 0.045, 0.005, 0.002); mUV(geo, 1 / 1.2, 1 / 0.6, r(), r()); add(bx, geo, paintM, 0, 0.12, 0.005 + sd * 0.115); });
        var so = new THREE.PlaneGeometry(w + 0.15, 0.17, 20, 6); so.rotateX(-Math.PI / 2); var sp2 = so.attributes.position; for (var i = 0; i < sp2.count; i++) sp2.setY(i, (r() - 0.5) * 0.008); so.computeVertexNormals(); add(bx, so, soilM, 0, 0.108, 0, 0, 0, 0, true);
        [-1, 1].forEach(function (sd) { add(bx, new THREE.BoxGeometry(0.05, 0.12, 0.2), ironM, sd * (w / 2 - 0.05), -0.13, -0.08); });
        var NL = 170, NI = 260, NB = 30, leaves = new THREE.InstancedMesh(leafGeo(0, 0.075), leafM2, NL), ivy = new THREE.InstancedMesh(leafGeo(1, 0.06), leafM2, NI), bells = new THREE.InstancedMesh(bellG, bellM, NB), cal = new THREE.InstancedMesh(calG, stemM, NB), pis = new THREE.InstancedMesh(pisG, std({ color: '#f2ecd8', roughness: 0.6 }), NB), dm = new THREE.Object3D(), lc2 = new THREE.Color();
        for (var k = 0; k < NL; k++) {
          var hd = r() * 6.28, rr = Math.sqrt(r());
          dm.position.set((r() - 0.5) * (w + 0.08), 0.11 + r() * 0.06 * (1 - rr * 0.5), (r() - 0.5) * 0.15); dm.rotation.set(0.35 + rr * 0.9 + r() * 0.3, hd, (r() - 0.5) * 0.6, 'YXZ'); dm.scale.setScalar(0.75 + r() * 0.6); dm.updateMatrix(); leaves.setMatrixAt(k, dm.matrix);
          leaves.setColorAt(k, lc2.setHSL(0.22 + r() * 0.1, 0.35, 0.7 + r() * 0.3));
        }
        var ii = 0, upV = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3(), pet = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0008, 0.001, 1, 4).translate(0, 0.5, 0), stemM, NI);
        function vine(pts, rad, q0) {
          var cvv = new THREE.CatmullRomCurve3(pts), tg = new THREE.TubeGeometry(cvv, 48, rad, 5), tp = tg.attributes.position;
          for (var i = 0; i <= 48; i++) { var cp = cvv.getPointAt(i / 48), s = 1 - 0.65 * i / 48; for (var j = 0; j <= 5; j++) { var n = i * 6 + j; tp.setXYZ(n, cp.x + (tp.getX(n) - cp.x) * s, cp.y + (tp.getY(n) - cp.y) * s, cp.z + (tp.getZ(n) - cp.z) * s); } }
          tg.computeVertexNormals(); add(bx, tg, vineM, 0, 0, 0, 0, 0, 0, true);
          for (var q = q0; q < 0.99 && ii < NI; q += 0.045 + r() * 0.04, ii++) {
            var pp = cvv.getPointAt(q), sg2 = ii % 2 ? 1 : -1, yg = q, pl = 0.012 + r() * 0.012 * (1 - q * 0.5);
            dv.set(sg2 * (0.5 + r() * 0.5), 0.15 + r() * 0.3, 0.5 + r() * 0.4).normalize();
            dm.position.copy(pp); dm.quaternion.setFromUnitVectors(upV, dv); dm.scale.set(1, pl, 1); dm.updateMatrix(); pet.setMatrixAt(ii, dm.matrix);
            dm.position.copy(pp).addScaledVector(dv, pl); dm.rotation.set(-0.25 + (r() - 0.5) * 0.5, sg2 * (0.15 + r() * 0.45), Math.PI + sg2 * (0.35 + r() * 0.8)); dm.scale.setScalar((0.75 + r() * 0.4) * (1.15 - yg * 0.55)); dm.updateMatrix(); ivy.setMatrixAt(ii, dm.matrix);
            ivy.setColorAt(ii, lc2.setHSL(0.24 + yg * 0.04 + r() * 0.04, 0.3 + yg * 0.2, 0.68 + r() * 0.22 + yg * 0.15));
          }
          return cvv;
        }
        for (var vn = 0; vn < 9; vn++) {
          var x0 = -w / 2 + 0.03 + vn * (w - 0.06) / 8 + (r() - 0.5) * 0.05, dr = (r() - 0.5) * 0.14, ln = 0.1 + r() * 0.32, ph2 = r() * 6, pts2 = [new THREE.Vector3(x0, 0.11, 0.06), new THREE.Vector3(x0 + dr * 0.1, 0.135, 0.125), new THREE.Vector3(x0 + dr * 0.2, 0.08, 0.15)];
          for (var j = 1; j <= 5; j++) pts2.push(new THREE.Vector3(x0 + dr * (0.2 + j * 0.16) + Math.sin(ph2 + j * 1.9) * 0.018, 0.08 - ln * j / 5, 0.15 + Math.sin(ph2 + j * 1.3) * 0.012 - j * 0.003));
          var mv = vine(pts2, 0.0026, 0.1);
          if (ln > 0.24) { var bp = mv.getPointAt(0.45), bs = r() < 0.5 ? -1 : 1, bl2 = 0.06 + r() * 0.08; vine([bp, new THREE.Vector3(bp.x + bs * 0.02, bp.y - 0.02, bp.z + 0.006), new THREE.Vector3(bp.x + bs * 0.035, bp.y - bl2 * 0.6, bp.z + 0.004), new THREE.Vector3(bp.x + bs * 0.04, bp.y - bl2, bp.z)], 0.0016, 0.2); }
        }
        pet.count = ii; bx.add(pet);
        ivy.count = ii;
        for (var k = 0; k < NB; k++) {
          var bud = k % 5 === 4, bxp = (r() - 0.5) * (w + 0.02), bz = (r() - 0.5) * 0.14 + 0.02;
          dm.position.set(bxp, 0.17 + r() * 0.08, bz); dm.rotation.set(0.5 + r() * 0.9 + (bz > 0 ? 0.3 : 0), (r() - 0.5) * 1.6, 0, 'YXZ'); dm.rotateX(Math.PI); dm.scale.set(bud ? 0.5 : 0.85 + r() * 0.35, bud ? 0.9 : 0.85 + r() * 0.3, bud ? 0.5 : 0.85 + r() * 0.35); dm.updateMatrix();
          bells.setMatrixAt(k, dm.matrix); cal.setMatrixAt(k, dm.matrix); pis.setMatrixAt(k, dm.matrix);
          bells.setColorAt(k, lc2.setHSL(0.7 + r() * 0.05, 0.4 + r() * 0.2, bud ? 0.38 : 0.55 + r() * 0.12));
        }
        [leaves, ivy, bells, cal].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; if (m.material === leafM2) m.customDepthMaterial = leafD; bx.add(m); }); bx.add(pis);
        for (var k = 0; k < 5; k++) glowSprite(bx, (r() - 0.5) * w, 0.24, 0.03, 0.2, '#a9b8ff', 0.16);
      }
    }
    windowAt(front, -1.9, 0.9, 1, 1.2, { sh: 1, box: 1 }); windowAt(front, 2.85, 0.9, 1, 1.2, { sh: 1, box: 1 });
    windowAt(back, -0.8, 0.9, 1, 1.2, { sh: 1, box: 1 }); windowAt(back, 2.3, 1.1, 0.8, 1, {});
    windowAt(right, -1, 0.9, 1, 1.2, { sh: 1, box: 1 }); windowAt(left, -1.5, 0.95, 0.8, 1.1, {});

    function roundWin(par, x, y, z, ry, rad, bend) {
      var o = new THREE.Group(); o.position.set(x, y, z); o.rotation.y = ry; par.add(o);
      var s0 = new THREE.Shape(), ho = new THREE.Path(); s0.absarc(0, 0, rad + 0.13, 0, Math.PI * 2, false); ho.absarc(0, 0, rad, 0, Math.PI * 2, true); s0.holes.push(ho);
      var geo = ext(s0, bend ? 0.13 : 0.32, 0.012, 48), z0 = bend ? TR : 0; mUV(geo, 1 / 0.4, 1 / 1.6, r(), r()); geo.translate(0, 0, bend ? -0.05 : -0.25);
      if (bend) { var p = geo.attributes.position; for (var i = 0; i < p.count; i++) { var th = p.getX(i) / TR, rr = TR + p.getZ(i); p.setXYZ(i, Math.sin(th) * rr, p.getY(i), Math.cos(th) * rr); } geo.computeVertexNormals(); }
      add(o, geo, timberM, 0, 0, 0);
      var gz = bend ? z0 + 0.006 : -0.12;
      add(o, new THREE.CircleGeometry(rad, 48), roomMs[Math.floor(r() * 3)], 0, 0, gz, 0, 0, 0, true);
      add(o, new THREE.CircleGeometry(rad, 48), clearM, 0, 0, gz + 0.012, 0, 0, 0, true).renderOrder = 3;
      add(o, new THREE.TorusGeometry(rad - 0.012, 0.026, 8, 48), timberM, 0, 0, gz + 0.02);
      [0, Math.PI / 2].forEach(function (rz) { var b = rbox(0.045, rad * 2 - 0.02, 0.045, 0.008); mUV(b, 1 / 0.4, 1 / 1.6, r(), r()); add(o, b, timberM, 0, 0, gz + 0.022, 0, 0, rz); });
    }
    roundWin(right, 0, WH + 1.25, 0, 0, 0.42);

    // The tower
    var tw = new THREE.Group(); tw.position.set(TXl, 0, TZl); g.add(tw);
    var tcyl = new THREE.CylinderGeometry(TR, TR, TH, 96, 1, true), tuv = tcyl.attributes.uv; for (var i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * Math.PI * 2 * TR / 3, tuv.getY(i) * TH / 3);
    add(tw, tcyl, plasterM, 0, F + TH / 2, 0);
    var tpl = new THREE.CylinderGeometry(TR + 0.1, TR + 0.12, F - YB + 0.02, 96, 1, true), tpu = tpl.attributes.uv; for (var i = 0; i < tpu.count; i++) tpu.setXY(i, tpu.getX(i) * Math.PI * 2 * TR / 2.4, tpu.getY(i) * (F - YB) / 2.4);
    add(tw, tpl, stoneM, 0, (F + YB) / 2 + 0.01, 0);
    [0.05, WH - 0.09, 4.9, TH - 0.12].forEach(function (y) { var hb = y < 0.1 || y > TH - 0.2 ? 0.09 : 0.075; add(tw, new THREE.LatheGeometry([new THREE.Vector2(TR - 0.02, -hb), new THREE.Vector2(TR + 0.045, -hb), new THREE.Vector2(TR + 0.06, -hb + 0.02), new THREE.Vector2(TR + 0.06, hb - 0.02), new THREE.Vector2(TR + 0.045, hb), new THREE.Vector2(TR - 0.02, hb)], 96), timberM, 0, F + y, 0); });
    var TWIN = [[1.55, -0.55, 0.38], [4.05, -1.6, 0.34], [5.75, -0.2, 0.3], [2.7, -2.4, 0.3]];
    TWIN.forEach(function (w2) { var a = w2[1]; roundWin(tw, 0, F + w2[0], 0, a, w2[2], true); });

    // Witch-hat roof
    var HH = 4.6, HB = new THREE.Vector2(-0.55, 0.75).normalize();
    function hatP(a, h, out) { var rr2 = (1.66 * Math.pow(1 - h, 1.18) + 0.55 * Math.pow(1 - h, 16)) * (1 + 0.015 * Math.sin(3 * a + 5 * h)), bend = 1.05 * Math.pow(h, 2.6), aa = a + 0.5 * h * h; return out.set(Math.cos(aa) * rr2 + HB.x * bend, h * HH - 0.22 * Math.pow(1 - h, 14), Math.sin(aa) * rr2 + HB.y * bend); }
    var NA = 72, NHh = 48, hp = [], hi2 = [], hv = new THREE.Vector3();
    for (var j = 0; j <= NHh; j++) for (var k = 0; k <= NA; k++) { hatP(k / NA * Math.PI * 2, j / NHh, hv); hp.push(hv.x, hv.y, hv.z); }
    for (var j = 0; j < NHh; j++) for (var k = 0; k < NA; k++) { var A = j * (NA + 1) + k, B = A + NA + 1; hi2.push(A, B, A + 1, B, B + 1, A + 1); }
    var hatG = new THREE.BufferGeometry(); hatG.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); hatG.setIndex(hi2); hatG.computeVertexNormals();
    var hat = new THREE.Group(); hat.position.set(0, F + TH, 0); tw.add(hat);
    add(hat, hatG, std({ color: '#141220', roughness: 0.9, side: THREE.DoubleSide }), 0, -0.02, 0);
    add(hat, new THREE.RingGeometry(TR - 0.05, 2.2, 72).rotateX(Math.PI / 2), deckM, 0, -0.2, 0, 0, 0, 0, true);
    var fsh = new THREE.Shape(); fsh.moveTo(-0.11, 0.2); fsh.lineTo(0.11, 0.2); fsh.lineTo(0.11, 0.07); fsh.absarc(0, 0.07, 0.11, 0, -Math.PI, true); fsh.lineTo(-0.11, 0.2);
    var fgeo = ext(fsh, 0.016, 0, 10); fgeo.rotateX(-Math.PI / 2); fgeo.translate(0, 0, 0.065);
    var fuv = fgeo.attributes.uv; for (var i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * 3 + 0.5, fuv.getY(i) * 3);
    var hrows = [], hprev = new THREE.Vector3(), hcur = new THREE.Vector3(); hatP(0, 0.985, hprev);
    for (var j = 0, h = 0.985; h > 0.005; j++) { hrows.push(h); var step = 0.135; var h2 = h; while (h2 > 0) { h2 -= 0.002; hatP(0, h2, hcur); if (hcur.distanceTo(hprev) >= step) break; } hprev.copy(hcur); h = h2; }
    var hcount = 0; hrows.forEach(function (h) { hatP(0, h, hv); var rr2 = Math.hypot(hv.x - HB.x * 1.05 * Math.pow(h, 2.6), hv.z - HB.y * 1.05 * Math.pow(h, 2.6)); hcount += Math.max(5, Math.floor(Math.PI * 2 * rr2 / 0.19)); });
    var hatTiles = new THREE.InstancedMesh(fgeo, slateM, hcount), hm = new THREE.Matrix4(), hX = new THREE.Vector3(), hY = new THREE.Vector3(), hZ = new THREE.Vector3(), hq = new THREE.Vector3(), hq2 = new THREE.Vector3(), hcol = new THREE.Color(), ht = 0, tiltM = new THREE.Matrix4(), scM = new THREE.Matrix4();
    hrows.forEach(function (h, j) {
      hatP(0, h, hv); var rr2 = Math.hypot(hv.x - HB.x * 1.05 * Math.pow(h, 2.6), hv.z - HB.y * 1.05 * Math.pow(h, 2.6)), n = Math.max(5, Math.floor(Math.PI * 2 * rr2 / 0.19)), wsc = Math.PI * 2 * rr2 / n / 0.2, lsc = Math.min(1, 0.45 + rr2 * 0.6);
      for (var k = 0; k < n; k++) {
        var a = (k + (j % 2) * 0.5 + (r() - 0.5) * 0.06) / n * Math.PI * 2; hatP(a, h, hv); hatP(a + 0.01, h, hq); hatP(a, h - 0.004, hq2);
        hX.subVectors(hq, hv).normalize(); hZ.subVectors(hq2, hv).normalize(); hY.crossVectors(hX, hZ).normalize(); hX.negate(); hZ.crossVectors(hX, hY);
        hm.makeBasis(hX, hY, hZ); hm.setPosition(hv.x, hv.y, hv.z); tiltM.makeRotationX(-0.07 + (r() - 0.5) * 0.04); scM.makeScale(wsc * (1.02 + r() * 0.04), 1, lsc); hm.multiply(tiltM).multiply(scM);
        hatTiles.setMatrixAt(ht, hm);
        hcol.setHSL(0.72 + r() * 0.04, 0.28 + r() * 0.12, 0.1 + r() * 0.045); if (r() < 0.04) hcol.setHSL(0.66, 0.14, 0.13 + r() * 0.04); if (h < 0.12 && r() < 0.3) hcol.lerp(new THREE.Color('#4c5a3c'), 0.35);
        hatTiles.setColorAt(ht++, hcol);
      }
    });
    hatTiles.castShadow = true; hatTiles.receiveShadow = true; hat.add(hatTiles);
    var bP = hatP(0, 0.12, new THREE.Vector3()), bR = Math.hypot(bP.x, bP.z), bY = bP.y, bP2 = hatP(0, 0.135, new THREE.Vector3());
    add(hat, new THREE.TorusGeometry(bR + 0.045, 0.05, 10, 120).rotateX(Math.PI / 2), silverM, 0, bY, 0);
    add(hat, new THREE.TorusGeometry(Math.hypot(bP2.x, bP2.z) + 0.035, 0.022, 8, 120).rotateX(Math.PI / 2), silverM, 0, bP2.y + 0.05, 0);
    var gemG = new THREE.OctahedronGeometry(0.04, 1), gems = new THREE.InstancedMesh(gemG, new THREE.MeshBasicMaterial({ color: '#c9d4ff' }), 24), gd = new THREE.Object3D();
    for (var k = 0; k < 24; k++) { var a = k / 24 * Math.PI * 2; gd.position.set(Math.cos(a) * (bR + 0.1), bY, Math.sin(a) * (bR + 0.1)); gd.scale.set(1, 1.3, 0.6); gd.lookAt(Math.cos(a) * 3, bY, Math.sin(a) * 3); gd.updateMatrix(); gems.setMatrixAt(k, gd.matrix); glowSprite(hat, Math.cos(a) * (bR + 0.16), bY, Math.sin(a) * (bR + 0.16), 0.2, '#b8c4ff', 0.3); }
    hat.add(gems);
    var tip = hatP(0, 1, new THREE.Vector3()), tip2 = hatP(0, 0.96, new THREE.Vector3()), fin = new THREE.Group(); fin.position.copy(tip).add(new THREE.Vector3(0, -0.06, 0)); fin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(tip2).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize()); hat.add(fin);
    add(fin, new THREE.LatheGeometry([[0.001, 0], [0.05, 0], [0.07, 0.04], [0.03, 0.1], [0.06, 0.15], [0.065, 0.19], [0.03, 0.24], [0.018, 0.3], [0.03, 0.34], [0.016, 0.38], [0.01, 0.62], [0, 0.66]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 24), silverM, 0, 0, 0);
    var crG = ext(crescent(0.17), 0.02, 0.008, 24); crG.translate(0, 0, -0.01); add(fin, crG, silverM, 0, 0.62, 0, 0, 0.5, 0.35);
    var stG = ext(starShape(0.075, 0.025, 4), 0.012, 0.005); stG.translate(0, 0, -0.006); var finStar = add(fin, stG, new THREE.MeshBasicMaterial({ color: '#fff4d6' }), -0.05, 0.64, 0, 0, 0.5, 0);
    glowSprite(fin, -0.05, 0.64, 0, 0.55, '#fff0cc', 0.6);

    // Main roof
    var tileG = rbox(0.3, 0.02, 0.44, 0.007, 0, 2);
    [1, -1].forEach(function (sd) {
      var o = new THREE.Group(); o.position.set(0, RY, 0); o.rotation.y = sd > 0 ? 0 : Math.PI; g.add(o); var s2 = new THREE.Group(); s2.rotation.x = RA; o.add(s2);
      var deck = rbox(2 * (W + OX), 0.1, RL + 0.06, 0.01); mUV(deck, 1 / 0.4, 1 / 1.6); add(s2, deck, deckM, 0, 0.05, RL / 2 + 0.03);
      var rows = [], z = RL + 0.03; while (z - 0.44 > -0.05) { rows.push(z); z -= 0.19; } if (rows[rows.length - 1] > 0.44) rows.push(0.42);
      var span = 2 * (W + OX) + 0.04, perRow = Math.ceil(span / 0.3) + 1, tiles = new THREE.InstancedMesh(tileG, slateM, rows.length * perRow), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3(), c4 = new THREE.Color(), n = 0;
      rows.forEach(function (ze, i) {
        var x = -span / 2 - (i % 2 ? 0.15 : 0) + (r() - 0.5) * 0.04;
        while (x < span / 2) {
          var x1 = Math.max(x, -span / 2), x2 = Math.min(x + 0.3, span / 2), wd = x2 - x1; x += 0.3; if (wd < 0.04) continue;
          e4.set(-0.05 + (r() - 0.5) * 0.03, (r() - 0.5) * 0.03, (r() - 0.5) * 0.02); q4.setFromEuler(e4); p4.set((x1 + x2) / 2, 0.112 + r() * 0.004, ze - 0.22 + (r() - 0.5) * 0.015); s4.set(wd / 0.3 - 0.012, 1, 1);
          m4.compose(p4, q4, s4); tiles.setMatrixAt(n, m4);
          c4.setHSL(0.72 + r() * 0.04, 0.26 + r() * 0.12, 0.1 + r() * 0.045); if (r() < 0.04) c4.setHSL(0.66, 0.14, 0.13 + r() * 0.04); if (i < 3 && r() < 0.3 - i * 0.08) c4.lerp(new THREE.Color('#4a5a38'), 0.2 + r() * 0.25);
          tiles.setColorAt(n++, c4);
        }
      });
      tiles.count = n; tiles.castShadow = tiles.receiveShadow = true; s2.add(tiles);
      [-1, 1].forEach(function (ex) {
        var bb = new THREE.Shape(), BL = RL + 0.05; bb.moveTo(0, 0.14); bb.lineTo(BL, 0.14); bb.lineTo(BL, -0.12);
        for (var zz = BL; zz > 0.25; zz -= 0.26) { bb.lineTo(zz, -0.12); bb.absarc(zz - 0.13, -0.12, 0.11, 0, Math.PI, true); }
        bb.lineTo(0, -0.12); bb.lineTo(0, 0.14);
        var bg = ext(bb, 0.05, 0.008, 12); mUV(bg, 1 / 1.6, 1 / 0.4); bg.rotateY(-Math.PI / 2); add(s2, bg, timberHM, ex * (W + OX + 0.01) + (ex > 0 ? 0.05 : 0), 0, 0);
        add(s2, new THREE.BoxGeometry(0.012, 0.025, BL), silverM, ex * (W + OX + 0.075), 0.1, BL / 2);
      });
      var EY = -RL * Math.sin(RA), EZ = RL * Math.cos(RA);
      var fas = rbox(2 * (W + OX) + 0.1, 0.2, 0.05, 0.01); mUV(fas, 1 / 1.6, 1 / 0.4); add(o, fas, timberHM, 0, EY - 0.05, EZ + 0.06);
      add(o, new THREE.CylinderGeometry(0.075, 0.075, 2 * (W + OX) + 0.1, 20, 1, true, Math.PI, Math.PI).rotateZ(Math.PI / 2), gutM, 0, EY - 0.1, EZ + 0.16);
      for (var bx2 = -W; bx2 <= W + 0.01; bx2 += 1.05) add(o, new THREE.TorusGeometry(0.078, 0.008, 6, 16, Math.PI), ironM, bx2, EY - 0.1, EZ + 0.16, 0, Math.PI / 2, Math.PI);
      if (sd > 0) {
        var px2 = W - 0.1, t2 = EY - 0.15, b2 = F - 0.3 - RY, zw = D + 0.1;
        tube(o, new THREE.Vector3(px2, t2 + 0.05, EZ + 0.16), new THREE.Vector3(px2, t2 - 0.35, zw), 0.045, gutM);
        tube(o, new THREE.Vector3(px2, t2 - 0.35, zw), new THREE.Vector3(px2, b2 + 0.14, zw), 0.045, gutM);
        tube(o, new THREE.Vector3(px2, b2 + 0.14, zw), new THREE.Vector3(px2, b2, zw + 0.16), 0.05, gutM);
        [0.25, 0.65].forEach(function (f) { add(o, new THREE.TorusGeometry(0.052, 0.01, 6, 16), ironM, px2, t2 - 0.35 + (b2 - t2 + 0.49) * f, zw, Math.PI / 2, 0, 0); });
      }
    });
    var rgC = cv(256, 128), rgq = rgC.getContext('2d'), rgH = cv(256, 128), rgh = rgH.getContext('2d'); rgq.fillStyle = '#3e3552'; rgq.fillRect(0, 0, 256, 128); rgh.fillStyle = '#808080'; rgh.fillRect(0, 0, 256, 128);
    for (var i = 0; i < 160; i++) { var x = r() * 256, y = r() * 128, t2 = r(); wrap(256, 128, x, y, 30, function (px, py) { blob(rgq, px, py, 6 + t2 * 24, t2 < 0.4 ? '20,16,28' : t2 < 0.8 ? '96,88,110' : '120,128,96', 0.12); blob(rgh, px, py, 4 + t2 * 14, t2 < 0.5 ? '40,40,40' : '200,200,200', 0.25); }); }
    for (var i = 0; i < 40; i++) { rgq.fillStyle = 'rgba(14,12,20,' + (0.05 + r() * 0.1) + ')'; rgq.fillRect(r() * 256, 0, 1 + r() * 3, 128); }
    for (var i = 0; i < 14; i++) blob(rgq, r() * 256, 100 + r() * 28, 6 + r() * 10, '150,160,110', 0.3);
    grain(rgq, 256, 128, 18); grain(rgh, 256, 128, 30);
    var rgT = T(rgC), rgN = nmap(rgH, 2.5), rgMs = [0.82, 0.92, 1, 1.1].map(function (l) { var m = std({ map: rgT, normalMap: rgN, roughness: 0.62, metalness: 0.05, envMap: env, envMapIntensity: 0.35, side: THREE.DoubleSide }); m.color.setScalar(l); return m; });
    var RC = RY + 0.1 / Math.cos(RA) + 0.02, RX0 = -W - OX, RX1 = W + OX, rmM = std({ color: '#12100e', roughness: 1 });
    [-1, 1].forEach(function (sd) { add(g, rough(new THREE.CylinderGeometry(0.012, 0.012, RX1 - RX0, 6, 30).rotateZ(Math.PI / 2), 0.002), rmM, 0, RC - 0.078, sd * 0.088, 0, 0, 0, true); });
    for (var x = RX0; x < RX1 - 0.01; x += 0.33) {
      var ln2 = Math.min(0.36, RX1 - x), rg = new THREE.CylinderGeometry(0.112, 0.122, ln2, 28, 2, true, Math.PI / 2 - 2.3, 4.6); rg.attributes.uv.array.forEach(function (q, n, a) { if (n % 2 === 0) a[n] = q * 2 + r() * 0.01; });
      rg.rotateZ(Math.PI / 2); add(g, rg, rgMs[Math.floor(r() * 4)], x + ln2 / 2, RC + (r() - 0.5) * 0.004, 0, (r() - 0.5) * 0.02, 0, 0);
      if (x + 0.33 < RX1 - 0.01) add(g, rough(new THREE.CylinderGeometry(0.1235, 0.1235, 0.014, 28, 1, true, Math.PI / 2 - 2.3, 4.6).rotateZ(Math.PI / 2), 0.001), rmM, x + 0.33, RC, 0, 0, 0, 0, true);
    }
    var CY = RC + 0.13, CL = RX1 - RX0 - 0.5, cg2 = new THREE.Group(); cg2.position.set((RX0 + RX1) / 2, 0, 0); g.add(cg2);
    add(cg2, rbox(CL, 0.016, 0.032, 0.004), drIronM, 0, CY, 0); add(cg2, rbox(CL, 0.012, 0.02, 0.004), drIronM, 0, CY + 0.125, 0);
    var fl = new THREE.Shape(); fl.moveTo(-0.003, 0); fl.lineTo(-0.003, 0.01); fl.quadraticCurveTo(-0.017, 0.005, -0.022, 0.03); fl.quadraticCurveTo(-0.02, 0.017, -0.006, 0.017); fl.lineTo(-0.009, 0.03); fl.lineTo(0, 0.058); fl.lineTo(0.009, 0.03); fl.lineTo(0.006, 0.017); fl.quadraticCurveTo(0.02, 0.017, 0.022, 0.03); fl.quadraticCurveTo(0.017, 0.005, 0.003, 0.01); fl.lineTo(0.003, 0); fl.lineTo(-0.003, 0);
    var fleur = ext(fl, 0.005, 0.0015); fleur.translate(0, 0, -0.0025); fleur.attributes.uv.array.forEach(function (q, n, a) { a[n] = q * 4; });
    var NBY = Math.round(CL / 0.13), bw = CL / NBY, rnI = new THREE.InstancedMesh(new THREE.TorusGeometry(0.046, 0.0055, 6, 28), drIronM, NBY), pkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 1, 6).translate(0, 0.5, 0), drIronM, NBY + 1), spI = new THREE.InstancedMesh(fleur, drIronM, NBY + 1), dq = new THREE.Object3D();
    for (var k = 0; k <= NBY; k++) { var ph3 = k % 2 ? 0.2 : 0.16; dq.position.set(-CL / 2 + k * bw, CY, 0); dq.rotation.set(0, 0, 0); dq.scale.set(1, ph3, 1); dq.updateMatrix(); pkI.setMatrixAt(k, dq.matrix); dq.position.y = CY + ph3; dq.scale.set(k % 2 ? 1 : 0.8, k % 2 ? 1 : 0.8, k % 2 ? 1 : 0.8); dq.updateMatrix(); spI.setMatrixAt(k, dq.matrix); dq.scale.setScalar(1); }
    for (var k = 0; k < NBY; k++) { dq.position.set(-CL / 2 + (k + 0.5) * bw, CY + 0.064, 0); dq.rotation.set(0, 0, 0); dq.updateMatrix(); rnI.setMatrixAt(k, dq.matrix); }
    [rnI, pkI, spI].forEach(function (m) { m.castShadow = true; cg2.add(m); });
    var sdl = new THREE.TorusGeometry(0.126, 0.004, 4, 24, Math.PI * 0.8).rotateZ(Math.PI * 0.1).rotateY(Math.PI / 2).scale(4, 1, 1);
    for (var k = 0; k < 9; k++) { var sx = -CL / 2 + 0.05 + k * (CL - 0.1) / 8; add(cg2, sdl, drIronM, sx, RC, 0); add(cg2, new THREE.SphereGeometry(0.007, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), drIronM, sx, RC + 0.13, 0); [-1, 1].forEach(function (sd) { add(cg2, new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8), drIronM, sx, RC + 0.126 * Math.cos(Math.PI * 0.4), sd * 0.126 * Math.sin(Math.PI * 0.4), sd * Math.PI * 0.4); }); }
    function fstar(R, rv, d, t, a0) {
      var rim = [], P = [], C = [], U = [];
      for (var k = 0; k < 16; k++) { var a = Math.PI / 2 + a0 - k * Math.PI / 8, rr = k % 2 ? rv : R[k / 2] * (0.97 + r() * 0.04); rim.push([Math.cos(a) * rr, Math.sin(a) * rr, k % 2 ? 0.62 : 1]); }
      function tri(a, b, c) { [a, b, c].forEach(function (v) { P.push(v[0], v[1], v[2]); C.push(v[3], v[3], v[3]); U.push(v[0] * 4 + 0.5, v[1] * 4 + 0.5 + v[2] * 2); }); }
      for (var k = 0; k < 16; k++) {
        var p = rim[k], q = rim[(k + 1) % 16], pf = [p[0], p[1], t, p[2]], qf = [q[0], q[1], t, q[2]], pb = [p[0], p[1], -t, p[2]], qb = [q[0], q[1], -t, q[2]];
        tri([0, 0, d, 0.8], pf, qf); tri([0, 0, -d, 0.8], qb, pb);
        tri([p[0], p[1], t, 1.1], [p[0], p[1], -t, 1.1], [q[0], q[1], -t, 1.1]); tri([p[0], p[1], t, 1.1], [q[0], q[1], -t, 1.1], [q[0], q[1], t, 1.1]);
      }
      var sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); sg.computeVertexNormals();
      var nr = sg.attributes.normal, acc = {}, key = function (i) { return P[i * 3].toFixed(4) + ',' + P[i * 3 + 1].toFixed(4) + ',' + P[i * 3 + 2].toFixed(4); };
      for (var i = 0; i < nr.count; i++) if (Math.abs(nr.getZ(i)) > 0.3) { var kk = key(i), A = acc[kk] || (acc[kk] = [0, 0, 0]); A[0] += nr.getX(i); A[1] += nr.getY(i); A[2] += nr.getZ(i); }
      for (var i = 0; i < nr.count; i++) if (Math.abs(nr.getZ(i)) > 0.3) { var A = acc[key(i)], l = Math.hypot(A[0], A[1], A[2]), v = new THREE.Vector3(nr.getX(i) + A[0] / l * 0.8, nr.getY(i) + A[1] / l * 0.8, nr.getZ(i) + A[2] / l * 0.8).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
      return sg;
    }
    var crest = fstar([0.1, 0.056, 0.08, 0.056, 0.085, 0.056, 0.08, 0.056], 0.034, 0.021, 0.0045, 0), inS = fstar([0.042, 0.042, 0.042, 0.042, 0.042, 0.042, 0.042, 0.042], 0.016, 0.009, 0.0015, Math.PI / 8);
    var engG = (function () { var P = []; [0.1, 0.056, 0.08, 0.056, 0.085, 0.056, 0.08, 0.056].forEach(function (L, k) { var a = Math.PI / 2 - k * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), w = 0.0012, x0 = 0.044, x1 = L - 0.01, z0 = 0.021 * (1 - x0 / L) + 0.0045 * x0 / L + 0.0006, z1 = 0.021 * (1 - x1 / L) + 0.0045 * x1 / L + 0.0006; [[x0, -w, z0], [x1, -w, z1], [x1, w, z1], [x0, -w, z0], [x1, w, z1], [x0, w, z0]].forEach(function (v) { P.push(v[0] * ca - v[1] * sa, v[0] * sa + v[1] * ca, v[2]); }); }); var eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); eg.computeVertexNormals(); return eg; })(), engM = new THREE.MeshBasicMaterial({ color: '#1c1a18', transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
    var ropeG = new THREE.TorusGeometry(0.017, 0.0026, 6, 40), rp = ropeG.attributes.position; for (var i = 0; i < rp.count; i++) { var x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), an = Math.atan2(y, x), s = 1 + 0.18 * Math.sin(an * 28 + Math.atan2(z, Math.hypot(x, y) - 0.017) * 2); var rr = Math.hypot(x, y), d2 = rr - 0.017; rp.setXYZ(i, x / rr * (0.017 + d2 * s), y / rr * (0.017 + d2 * s), z * s); } ropeG.computeVertexNormals();
    var starM = std({ map: T(agC), normalMap: nmap(agC, 1.2), color: '#d2cfca', vertexColors: true, metalness: 0.4, roughness: 0.45, envMap: env, envMapIntensity: 0.45 }), bossG = new THREE.SphereGeometry(0.011, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
    var fnG = new THREE.LatheGeometry([[0.001, 0], [0.02, 0], [0.022, 0.012], [0.012, 0.02], [0.01, 0.07], [0.018, 0.08], [0.02, 0.095], [0.012, 0.105], [0.008, 0.15], [0.001, 0.155]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 14);
    for (var k = 0; k < 7; k++) { var cx = -W + 0.9 + k * (2 * W - 1.0) / 6 - (RX0 + RX1) / 2; add(cg2, new THREE.CylinderGeometry(0.009, 0.009, 0.125, 8), drIronM, cx, CY + 0.0625, 0); add(cg2, fnG, drIronM, cx, CY + 0.13, 0); add(cg2, new THREE.SphereGeometry(0.019, 12, 10), tarnM, cx, CY + 0.29, 0); add(cg2, new THREE.TorusGeometry(0.012, 0.004, 6, 16).rotateX(Math.PI / 2), tarnM, cx, CY + 0.31, 0); add(cg2, new THREE.CylinderGeometry(0.0035, 0.005, 0.03, 8), tarnM, cx, CY + 0.318, 0); var sr = add(cg2, crest, starM, cx, CY + 0.39, 0, (r() - 0.5) * 0.06, 0.35 + (r() - 0.5) * 0.3, (r() - 0.5) * 0.08); [1, -1].forEach(function (sd) { add(sr, inS, starM, 0, 0, sd * 0.0125, 0, sd < 0 ? Math.PI : 0, 0); add(sr, engG, engM, 0, 0, 0, 0, sd < 0 ? Math.PI : 0, 0, true); add(sr, ropeG, tarnM, 0, 0, sd * 0.02); add(sr, bossG, tarnM, 0, 0, sd * 0.021, 0, sd < 0 ? Math.PI : 0, 0); }); glowSprite(cg2, cx, CY + 0.382, 0, 0.42, '#c8d2ff', 0.1); }
    var gf = new THREE.Group(); gf.position.set(W + OX + 0.04, RY + 0.05, 0); g.add(gf);
    add(gf, new THREE.LatheGeometry([[0.001, 0], [0.06, 0], [0.065, 0.05], [0.04, 0.09], [0.06, 0.16], [0.03, 0.24], [0.04, 0.3], [0.015, 0.36], [0, 0.42]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 16), timberM, 0, 0, 0);
    var gcg = ext(crescent(0.1), 0.014, 0.005); add(gf, gcg, silverM, 0, 0.5, 0, 0, Math.PI / 2, 0.3);
    var gf2 = gf.clone(); gf2.position.x = -W - OX - 0.04; g.add(gf2);

    // Chimney
    var CZ = -0.95, chTop = RY + 1.05;
    var cb = rbox(0.78, F + 2.3 - YB, 1.12, 0.03, 0.012, 4); mUV(cb, 1 / 2.4); add(g, cb, stoneM, W + 0.39, (F + 2.3 + YB) / 2, CZ);
    var shs = new THREE.Shape(); shs.moveTo(0, 0); shs.lineTo(0.78, 0); shs.lineTo(0.6, 0.55); shs.lineTo(0, 0.55); shs.lineTo(0, 0);
    var shg = ext(shs, 1.12, 0, 4); mUV(shg, 1 / 2.4); shg.translate(0, 0, -0.56); add(g, shg, stoneM, W, F + 2.3, CZ);
    var sk = rbox(0.6, chTop - (F + 2.85), 0.84, 0.025, 0.01, 4); mUV(sk, 1 / 2.4); add(g, sk, stoneM, W + 0.3, (chTop + F + 2.85) / 2, CZ);
    var ck = rbox(0.78, 0.1, 1.02, 0.02, 0.006); mUV(ck, 1); add(g, ck, dressM, W + 0.3, chTop + 0.05, CZ);
    var ck2 = rbox(0.7, 0.07, 0.94, 0.02, 0.006); mUV(ck2, 1); add(g, ck2, dressM, W + 0.3, chTop - 0.28, CZ);
    var pots = [];
    [-0.2, 0.2].forEach(function (dz, n) {
      var px = W + 0.3, pz = CZ + dz, ph2 = 0.34 + n * 0.08;
      add(g, new THREE.LatheGeometry([[0.1, 0], [0.12, 0.02], [0.1, 0.06], [0.085, ph2 - 0.05], [0.1, ph2 - 0.02], [0.105, ph2], [0.08, ph2], [0.075, 0.05]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 24), clayM, px, chTop + 0.1, pz);
      add(g, new THREE.CircleGeometry(0.078, 16).rotateX(-Math.PI / 2), sootM, px, chTop + 0.1 + ph2 - 0.04, pz, 0, 0, 0, true);
      pots.push(new THREE.Vector3(px, chTop + 0.1 + ph2, pz));
    });
    var smoke = [];
    for (var k = 0; k < 34; k++) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffT, color: '#c9c0da', transparent: true, depthWrite: false, opacity: 0 })); sp.renderOrder = 8; g.add(sp); smoke.push({ s: sp, life: k / 34 * 6, pot: k % 2, rot: r() * 6, dx: (r() - 0.5) * 0.2 }); }

    // The door
    var door = new THREE.Group(); door.position.set(DC, 0, 0); front.add(door);
    var ds = archPath(new THREE.Shape(), 0, 1.16, 2.28); var pe = new THREE.Path(); pe.absarc(0, 1.78, 0.12, 0, Math.PI * 2, true); ds.holes.push(pe);
    var dgeo = ext(ds, 0.07, 0.006, 32), duv = dgeo.attributes.uv; for (var i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) / 1.2 + 0.5, duv.getY(i) / 2.3);
    add(door, dgeo, doorM, 0, 0, -0.24);
    var fo = new THREE.Shape(); fo.moveTo(0.6, 0); fo.lineTo(0.6, 1.7); fo.absarc(0, 1.7, 0.6, 0, Math.PI, false); fo.lineTo(-0.6, 0); fo.lineTo(-0.52, 0); fo.lineTo(-0.52, 1.7); fo.absarc(0, 1.7, 0.52, Math.PI, 0, true); fo.lineTo(0.52, 0); fo.lineTo(0.6, 0);
    var fg = ext(fo, 0.17, 0.008, 40); mUV(fg, 1 / 0.4, 1 / 1.6, r(), r()); add(door, fg, timberM, 0, 0, -0.175);
    var fo2 = new THREE.Shape(); fo2.moveTo(0.53, 0); fo2.lineTo(0.53, 1.7); fo2.absarc(0, 1.7, 0.53, 0, Math.PI, false); fo2.lineTo(-0.53, 0); fo2.lineTo(-0.5, 0); fo2.lineTo(-0.5, 1.7); fo2.absarc(0, 1.7, 0.5, Math.PI, 0, true); fo2.lineTo(0.5, 0); fo2.lineTo(0.53, 0);
    var fg2 = ext(fo2, 0.03, 0.004, 40); mUV(fg2, 1 / 0.4, 1 / 1.6, r(), r()); add(door, fg2, timberM, 0, 0, -0.17);
    var revM = doorM.clone(); revM.side = THREE.DoubleSide; add(door, new THREE.CylinderGeometry(0.12, 0.12, 0.07, 32, 1, true), revM, 0, 1.78, -0.205, Math.PI / 2, 0, 0, true);
    add(door, new THREE.CircleGeometry(0.12, 32), roomMs[0], 0, 1.78, -0.236, 0, 0, 0, true);
    add(door, new THREE.CircleGeometry(0.12, 32), new THREE.MeshBasicMaterial({ color: '#1c1626', transparent: true, opacity: 0.45, depthWrite: false }), 0, 1.78, -0.21, 0, 0, 0, true).renderOrder = 2;
    add(door, new THREE.CircleGeometry(0.12, 32), clearM, 0, 1.78, -0.2, 0, 0, 0, true).renderOrder = 3;
    var bz = new THREE.Shape(); bz.absarc(0, 0, 0.16, 0, Math.PI * 2, false); var bzh = new THREE.Path(); bzh.absarc(0, 0, 0.12, 0, Math.PI * 2, true); bz.holes.push(bzh);
    var bzg = ext(bz, 0.01, 0.004, 48); bzg.attributes.uv.array.forEach(function (v, i, a) { a[i] = v * 3; }); add(door, bzg, drIronM, 0, 1.78, -0.172);
    add(door, new THREE.TorusGeometry(0.121, 0.006, 8, 48), oldAgM, 0, 1.78, -0.158);
    var bn = new THREE.InstancedMesh(new THREE.SphereGeometry(0.009, 8, 6), drIronM, 8), bo = new THREE.Object3D(); for (var k = 0; k < 8; k++) { var a = k / 8 * Math.PI * 2 + 0.39; bo.position.set(Math.cos(a) * 0.14, 1.78 + Math.sin(a) * 0.14, -0.158); bo.updateMatrix(); bn.setMatrixAt(k, bo.matrix); } door.add(bn);
    [0, Math.PI / 2].forEach(function (a) { add(door, new THREE.CylinderGeometry(0.007, 0.007, 0.24, 8), drIronM, 0, 1.78, -0.19, 0, 0, a); });
    add(door, new THREE.SphereGeometry(0.014, 10, 8), drIronM, 0, 1.78, -0.19);
    var strap = new THREE.Shape(); strap.moveTo(-0.58, -0.036); strap.lineTo(0.2, -0.024); strap.quadraticCurveTo(0.27, -0.06, 0.33, -0.03); strap.lineTo(0.42, 0); strap.lineTo(0.33, 0.03); strap.quadraticCurveTo(0.27, 0.06, 0.2, 0.024); strap.lineTo(-0.58, 0.036); strap.lineTo(-0.58, -0.036);
    var rivG = new THREE.SphereGeometry(0.011, 8, 6), rivets = new THREE.InstancedMesh(rivG, drIronM, 40), rd = new THREE.Object3D(), rn = 0;
    [0.38, 1.42].forEach(function (y) { var sgeo = ext(strap, 0.01, 0.004); sgeo.attributes.uv.array.forEach(function (v, i, a) { a[i] = v * 3; }); add(door, sgeo, drIronM, 0, y, -0.165); add(door, sculpt(crescent(0.05), 0.003, 0.006, 0.004), tarnM, 0.27, y, -0.158, 0, 0, Math.PI); for (var k = 0; k < 7; k++) { rd.position.set(-0.52 + k * 0.12, y, -0.15); rd.updateMatrix(); rivets.setMatrixAt(rn++, rd.matrix); } });
    rivets.count = rn; door.add(rivets);
    var lathe = function (pts) { return new THREE.LatheGeometry(pts.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 48); };
    var knobM = std({ color: '#2e2018', metalness: 0.85, roughness: 0.38, envMap: env, envMapIntensity: 0.45 });
    var roseM = std({ map: T(brC), normalMap: nmap(brC, 1), color: '#4a3a2c', metalness: 1, roughness: 0.5, envMap: env, envMapIntensity: 0.9 });
    add(door, lathe([[0.0001, 0], [0.038, 0], [0.04, 0.001], [0.0405, 0.003], [0.039, 0.0045], [0.035, 0.005], [0.033, 0.0062], [0.03, 0.0068], [0.022, 0.0072], [0.019, 0.0085], [0.0175, 0.0105], [0.0001, 0.011]]), roseM, 0.36, 1.0, -0.165, Math.PI / 2, 0, 0);
    var bead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0016, 6, 5), roseM, 28), bdo = new THREE.Object3D(); for (var k = 0; k < 28; k++) { var a = k / 28 * Math.PI * 2; bdo.position.set(0.36 + Math.cos(a) * 0.0335, 1.0 + Math.sin(a) * 0.0335, -0.1585); bdo.updateMatrix(); bead.setMatrixAt(k, bdo.matrix); } door.add(bead);
    var kg = lathe([[0.0001, 0.01], [0.0105, 0.01], [0.0115, 0.0115], [0.0115, 0.0145], [0.0095, 0.016], [0.0078, 0.018], [0.0074, 0.028], [0.0078, 0.033], [0.0098, 0.036], [0.0098, 0.0385], [0.0125, 0.041], [0.019, 0.045], [0.025, 0.051], [0.0285, 0.058], [0.0292, 0.063], [0.028, 0.0655], [0.0286, 0.067], [0.0283, 0.0695], [0.025, 0.0755], [0.019, 0.08], [0.011, 0.0828], [0.0001, 0.0838]]), kp = kg.attributes.position;
    for (var k = 0; k < kp.count; k++) { var x = kp.getX(k), y = kp.getY(k), z = kp.getZ(k), a = Math.atan2(z, x), f = Math.max(0, Math.min(1, (y - 0.043) / 0.008)) * Math.max(0, Math.min(1, (0.077 - y) / 0.008)), m = 1 + 0.018 * Math.cos(a * 20) * f; kp.setXYZ(k, x * m, y, z * m); } kg.computeVertexNormals();
    add(door, kg, knobM, 0.36, 1.0, -0.165, Math.PI / 2, 0, 0);
    add(door, sculpt(crescent(0.011), 0.001, 0.0015, 0.001), roseM, 0.36, 1.0, -0.0835, 0, 0, Math.PI * 0.75);
    for (var k = 0; k < 4; k++) { var a = k * Math.PI / 2 + Math.PI / 4, sx = 0.36 + Math.cos(a) * 0.026, sy = 1.0 + Math.sin(a) * 0.026; add(door, new THREE.SphereGeometry(0.0032, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), knobM, sx, sy, -0.1585, Math.PI / 2, 0, 0); add(door, new THREE.BoxGeometry(0.005, 0.0008, 0.001), sootM, sx, sy, -0.1555, 0, 0, a + 0.5); }
    var esc = new THREE.Shape(); esc.moveTo(-0.022, -0.05); esc.lineTo(0.022, -0.05); esc.quadraticCurveTo(0.03, 0, 0.022, 0.05); esc.quadraticCurveTo(0, 0.068, -0.022, 0.05); esc.quadraticCurveTo(-0.03, 0, -0.022, -0.05);
    var kh = new THREE.Path(); kh.absarc(0, 0.014, 0.008, -1.2, Math.PI + 1.2, false); kh.lineTo(-0.005, -0.022); kh.lineTo(0.005, -0.022); esc.holes.push(kh);
    add(door, sculpt(esc, 0.002, 0.004, 0.003), roseM, 0.36, 0.83, -0.164); add(door, new THREE.CircleGeometry(0.03, 16), sootM, 0.36, 0.83, -0.1625, 0, 0, 0, true);
    function sculpt(sh, d, bt, bs) { var g2 = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 5, curveSegments: 32 }); g2.attributes.uv.array.forEach(function (v, i, a) { a[i] = v * 4; }); return g2; }
    function tintM() { var c = PAL[Math.floor(r() * PAL.length)], l = (c[0] + c[1] + c[2]) / 3, m = faceM.clone(); m.onBeforeCompile = faceM.onBeforeCompile; m.color.setRGB((c[0] + 2 * l) / 540, (c[1] + 2 * l) / 540, (c[2] + 2 * l) / 540).convertSRGBToLinear(); return m; }
    function rough(geo, a) { var p = geo.attributes.position, ph = r() * 50; for (var i = 0; i < p.count; i++) { var x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + a * Math.sin(y * 31 + z * 17 + ph), y + a * Math.sin(x * 29 + z * 23 + ph * 1.3), z + a * 1.6 * Math.sin(x * 37 + ph) * Math.sin(y * 41 + ph * 0.7)); } geo.computeVertexNormals(); return geo; }
    var mortM = faceM.clone(); mortM.onBeforeCompile = faceM.onBeforeCompile; mortM.color.setRGB(0.07, 0.065, 0.058);
    [-1, 1].forEach(function (sd) { add(door, new THREE.BoxGeometry(0.21, 1.7, 0.1), mortM, sd * 0.705, 0.85, 0.0, 0, 0, 0, true); });
    var mb = new THREE.Shape(); mb.absarc(0, 0, 0.84, 0, Math.PI, false); mb.absarc(0, 0, 0.6, Math.PI, 0, true); var mbg = ext(mb, 0.1, 0, 24); mbg.translate(0, 0, -0.05); add(door, mbg, mortM, 0, 1.7, 0, 0, 0, 0, true);
    for (var k = 0; k < 6; k++) { var hgt = 1.7 / 6, y0 = k * hgt, wd2 = (k % 2 ? 0.23 : 0.31) - 0.01 + r() * 0.02; [-1, 1].forEach(function (sd) { var jg = rough(rbox(wd2, hgt - 0.022, 0.12 + r() * 0.02, 0.018, 0.004, 6), 0.004); mUV(jg, 1, 1, r(), r()); add(door, jg, tintM(), sd * (0.6 + wd2 / 2), y0 + hgt / 2, 0.03 + (r() - 0.5) * 0.016, (r() - 0.5) * 0.016, (r() - 0.5) * 0.02, (r() - 0.5) * 0.012); }); }
    for (var k = 0; k < 11; k++) {
      var a0 = Math.PI - k / 11 * Math.PI, a1 = Math.PI - (k + 1) / 11 * Math.PI, key = k === 5, rO = key ? 0.98 : (k % 2 ? 0.86 : 0.9), vs = new THREE.Shape();
      vs.absarc(0, 0, rO, a1 + 0.011 / rO, a0 - 0.011 / rO, false); vs.absarc(0, 0, 0.6, a0 - 0.011 / 0.6, a1 + 0.011 / 0.6, true);
      var vg = rough(ext(vs, (key ? 0.15 : 0.12) + r() * 0.02, 0.014, 12), 0.004); mUV(vg, 1, 1, r(), r()); vg.translate(0, 0, -0.03); add(door, vg, tintM(), 0, 1.7, (r() - 0.5) * 0.016, (r() - 0.5) * 0.016, (r() - 0.5) * 0.016, 0);
    }
    add(door, ext(crescent(0.06), 0.01, 0.003), new THREE.MeshBasicMaterial({ color: '#e8ecff' }), 0, 2.5, 0.13, 0, 0, Math.PI / 2);
    glowSprite(door, 0, 2.5, 0.17, 0.35, '#c8d2ff', 0.35);
    var th2 = rbox(1.5, 0.08, 0.46, 0.02, 0.006); mUV(th2, 1, 1, r(), r()); add(door, th2, dressM, 0, -0.03, 0.05);

    for (var k = 0; k <= NS; k++) { var top = F - k * RISE - (k ? 0 : 0.02), d0 = 0.55 + k * 0.36, sgeo = rbox(1.9 - k * 0.02 + r() * 0.06, top - (gFront - 0.3), 0.4, 0.025, 0.006, 3); mUV(sgeo, 1 / 2.4, 1 / 2.4, r(), r()); add(g, sgeo, stoneM, DC + (r() - 0.5) * 0.04, (top + gFront - 0.3) / 2, D + d0 - 0.2, 0, (r() - 0.5) * 0.02, 0); }

    // Lanterns
    (function () {
      var lr = rand(808), lmC = cv(512, 512), lmq = lmC.getContext('2d'), lmH = cv(512, 512), lmh = lmH.getContext('2d'); lmq.fillStyle = '#1c1b20'; lmq.fillRect(0, 0, 512, 512); lmh.fillStyle = '#909090'; lmh.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 80; i++) { var x = lr() * 512, y = lr() * 512, rd = 10 + lr() * 50; blob(lmq, x, y, rd, lr() < 0.5 ? '46,44,52' : '10,9,12', 0.3); blob(lmh, x, y, rd, lr() < 0.5 ? '200,200,200' : '60,60,60', 0.15); }
      for (var i = 0; i < 2500; i++) { var x = lr() * 512, y = lr() * 512, s = 0.8 + lr() * 1.6; lmh.fillStyle = 'rgba(0,0,0,.5)'; lmh.fillRect(x, y, s, s); lmq.fillStyle = 'rgba(0,0,0,.35)'; lmq.fillRect(x, y, s, s); }
      for (var i = 0; i < 60; i++) { var x = lr() * 512, y = lr() * 512, rd = 1 + lr() * 3; lmq.fillStyle = 'rgba(62,58,56,.7)'; lmq.beginPath(); for (var k = 0; k < 7; k++) { var a = k / 7 * 6.283, q = rd * (0.6 + lr() * 0.6); lmq.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } lmq.fill(); blob(lmq, x, y, rd * 0.6, '84,46,24', 0.45); lmh.fillStyle = 'rgba(0,0,0,.6)'; lmh.beginPath(); lmh.arc(x, y, rd, 0, 6.29); lmh.fill(); }
      for (var i = 0; i < 40; i++) { var x = lr() * 512, y = lr() * 512, l = 20 + lr() * 90, gr = lmq.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(96,52,26,.32)'); gr.addColorStop(1, 'rgba(96,52,26,0)'); lmq.fillStyle = gr; lmq.fillRect(x, y, 1 + lr() * 2, l); }
      grain(lmq, 512, 512, 12);
      var lampM = std({ map: T(lmC), normalMap: nmap(lmH, 2), metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.45 });
      var grC = cv(64, 256), grq = grC.getContext('2d'), gra = grq.createLinearGradient(0, 0, 0, 256); gra.addColorStop(0, '#2a2a2a'); gra.addColorStop(0.7, '#3a3a3a'); gra.addColorStop(1, '#8a8a8a'); grq.fillStyle = gra; grq.fillRect(0, 0, 64, 256);
      for (var i = 0; i < 30; i++) { var x = lr() * 64, y = lr() * 120; grq.fillStyle = 'rgba(140,140,140,.25)'; grq.fillRect(x, y, 1 + lr() * 2, 40 + lr() * 120); } for (var i = 0; i < 300; i++) { grq.fillStyle = 'rgba(160,160,160,.3)'; grq.fillRect(lr() * 64, lr() * 256, 1.5, 1.5); } grq.strokeStyle = '#7a7a7a'; grq.lineWidth = 3; grq.strokeRect(0, 0, 64, 256);
      var clearM = std({ color: '#d8dccf', alphaMap: canvasTex(grC, false), transparent: true, opacity: 0.6, metalness: 0.2, roughness: 0.04, envMap: env, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
      var brM = std({ color: '#5e4526', metalness: 0.9, roughness: 0.45, envMap: env });
      function LG(p, n) { return new THREE.LatheGeometry(p.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), n); }
      function flute(geo, n, a, y0, y1) { var p = geo.attributes.position; for (var i = 0; i < p.count; i++) { var x = p.getX(i), z = p.getZ(i), y = p.getY(i); if (y < y0 || y > y1) continue; var w = Math.sin((y - y0) / (y1 - y0) * Math.PI), k = 1 - a * w * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * n)); p.setX(i, x * k); p.setZ(i, z * k); } geo.computeVertexNormals(); return geo; }
      var fmC = cv(256, 256), fmq = fmC.getContext('2d'); fmq.drawImage(dressM.map.image, 0, 0, 256, 256); fmq.fillStyle = 'rgba(40,38,34,.35)'; fmq.fillRect(0, 0, 256, 256);
      for (var i = 0; i < 40; i++) blob(fmq, lr() * 256, 150 + lr() * 106, 6 + lr() * 22, lr() < 0.6 ? '62,82,34' : '96,104,60', 0.55);
      var ftM = std({ map: T(fmC), normalMap: dressM.normalMap, color: '#9a968e', roughness: 0.95 });
      [-1, 1].forEach(function (sd) {
        var lx = DC + sd * 1.25, lz = SZ - 0.15, ly = groundHeight(HX + lx, HZ + lz, FARM), lp = new THREE.Group(); lp.position.set(lx, ly, lz); g.add(lp);
        var ft = rbox(0.3, 0.12, 0.3, 0.02, 0.006, 3); mUV(ft, 1, 1, lr(), lr()); add(lp, ft, ftM, 0, 0.0, 0);
        add(lp, new THREE.CylinderGeometry(0.115, 0.125, 0.04, 8), lampM, 0, 0.08, 0, 0, Math.PI / 8, 0); add(lp, new THREE.CylinderGeometry(0.1, 0.112, 0.025, 8), lampM, 0, 0.112, 0, 0, Math.PI / 8, 0);
        add(lp, flute(LG([[0.001, 0.12], [0.095, 0.12], [0.092, 0.14], [0.078, 0.18], [0.062, 0.25], [0.05, 0.31], [0.046, 0.33], [0.056, 0.345], [0.058, 0.36], [0.046, 0.37], [0.042, 0.39], [0.001, 0.39]], 48), 16, 0.12, 0.14, 0.32), lampM, 0, 0, 0);
        for (var k = 0; k < 8; k++) { var a = k / 8 * 6.283 + 0.2, lf = add(lp, new THREE.SphereGeometry(1, 12, 8, 0, 6.283, 0, Math.PI / 2).scale(0.022, 0.05, 0.006), lampM, Math.sin(a) * 0.046, 0.29, Math.cos(a) * 0.046); lf.rotation.set(0, a, 0); lf.rotateX(0.12); }
        var ap = add(lp, rbox(0.06, 0.022, 0.006, 0.002), lampM, 0, 0.08, 0.12); [-1, 1].forEach(function (s2) { add(lp, new THREE.SphereGeometry(0.004, 8, 6), lampM, s2 * 0.022, 0.08, 0.124); });
        add(lp, rbox(0.38, 0.016, 0.016, 0.004), lampM, 0, 1.31, 0, 0, sd > 0 ? 0 : Math.PI, 0); [-1, 1].forEach(function (s2) { add(lp, new THREE.SphereGeometry(0.014, 14, 10), lampM, s2 * 0.19, 1.31, 0); add(lp, new THREE.TorusGeometry(0.01, 0.004, 6, 12).rotateY(Math.PI / 2), lampM, s2 * 0.172, 1.31, 0); }); add(lp, new THREE.SphereGeometry(0.044, 16, 10).scale(1, 0.45, 1), lampM, 0, 1.31, 0);
        add(lp, flute(new THREE.CylinderGeometry(0.029, 0.036, 1.02, 48, 24, true).translate(0, 0.9, 0), 12, 0.09, 0.39, 1.41), lampM, 0, 0, 0);
        [0.4, 0.86, 0.9, 1.4].forEach(function (y, k) { add(lp, new THREE.TorusGeometry(k === 1 || k === 2 ? 0.037 : 0.04, 0.007, 8, 32).rotateX(Math.PI / 2), lampM, 0, y, 0); });
        add(lp, LG([[0.035, 0.865], [0.042, 0.875], [0.044, 0.885], [0.035, 0.895]], 32), lampM, 0, 0, 0);
        add(lp, LG([[0.03, 1.4], [0.04, 1.42], [0.042, 1.44], [0.05, 1.47], [0.062, 1.5], [0.072, 1.52], [0.075, 1.535], [0.068, 1.545], [0.075, 1.555], [0.001, 1.56]], 32), lampM, 0, 0, 0);
        for (var k = 0; k < 4; k++) { var a = k * Math.PI / 2 + Math.PI / 4, pts = [], ca = Math.sin(a), sa = Math.cos(a); for (var j = 0; j <= 20; j++) { var t = j / 20, rr = 0.034 + Math.sin(t * Math.PI * 0.85) * 0.075, yy = 1.36 + t * 0.19; pts.push(new THREE.Vector3(rr * ca, yy, rr * sa)); } for (var j = 1; j <= 10; j++) { var t = j / 10 * Math.PI * 1.6, cx2 = 0.034 + 0.016, cy2 = 1.36; pts.unshift(new THREE.Vector3((cx2 - Math.cos(t) * 0.016 * (1 - j / 14)) * ca, cy2 - Math.sin(t) * 0.016 * (1 - j / 14), (cx2 - Math.cos(t) * 0.016 * (1 - j / 14)) * sa)); } add(lp, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0045, 6), lampM, 0, 0, 0); add(lp, new THREE.SphereGeometry(0.008, 8, 6), lampM, pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].z); }
        var L = new THREE.Group(); L.position.y = 1.56; lp.add(L);
        add(L, LG([[0.001, -0.025], [0.03, -0.025], [0.05, -0.012], [0.09, 0.008], [0.112, 0.022], [0.116, 0.036], [0.001, 0.036]], 6), lampM, 0, 0, 0);
        add(L, LG([[0.02, -0.025], [0.026, -0.04], [0.018, -0.05], [0.008, -0.07], [0.001, -0.075]], 16), lampM, 0, 0, 0);
        var Rb = 0.1, Rt = 0.125, Y0 = 0.036, Y1 = 0.33, cn = []; for (var k = 0; k < 6; k++) { var a = k * Math.PI / 3; cn.push([Math.sin(a), Math.cos(a)]); }
        var gp = [], gi = [], gu = []; cn.forEach(function (c, k) { var d = cn[(k + 1) % 6], b = gp.length / 3; gp.push(c[0] * Rb, Y0, c[1] * Rb, d[0] * Rb, Y0, d[1] * Rb, d[0] * Rt, Y1, d[1] * Rt, c[0] * Rt, Y1, c[1] * Rt); gu.push(0, 0, 1, 0, 1, 1, 0, 1); gi.push(b, b + 1, b + 2, b, b + 2, b + 3);
          var p0 = new THREE.Vector3(c[0] * Rb, Y0, c[1] * Rb), p1 = new THREE.Vector3(c[0] * Rt, Y1, c[1] * Rt), bar = new THREE.CylinderGeometry(0.0065, 0.0065, p0.distanceTo(p1), 6), m = add(L, bar, lampM, (p0.x + p1.x) / 2, (Y0 + Y1) / 2, (p0.z + p1.z) / 2); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
          [[Rb + 0.009, Y0 + 0.012], [Rt + 0.009, Y1 - 0.012], [(Rb + Rt) / 2 + 0.009, (Y0 + Y1) / 2]].forEach(function (e) { add(L, new THREE.SphereGeometry(0.0042, 8, 6), lampM, c[0] * e[0], e[1], c[1] * e[0]); });
          var r0 = new THREE.Vector3(c[0] * (Rt + 0.03), Y1 + 0.042, c[1] * (Rt + 0.03)), r1 = new THREE.Vector3(c[0] * 0.04, Y1 + 0.155, c[1] * 0.04), rb = add(L, new THREE.CylinderGeometry(0.0045, 0.006, r0.distanceTo(r1), 6), lampM, (r0.x + r1.x) / 2, (r0.y + r1.y) / 2, (r0.z + r1.z) / 2); rb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), r1.clone().sub(r0).normalize());
          var cr = new THREE.Group(); cr.position.set(c[0] * 0.152, Y1 + 0.046, c[1] * 0.152); cr.rotation.y = Math.atan2(c[0], c[1]); L.add(cr); add(cr, new THREE.ConeGeometry(0.008, 0.04, 6), lampM, 0, 0.02, 0); [-1, 1].forEach(function (s2) { add(cr, new THREE.TorusGeometry(0.008, 0.0025, 6, 12, Math.PI * 1.3), lampM, s2 * 0.01, 0.012, 0, 0, s2 > 0 ? 0 : Math.PI, s2 > 0 ? -0.6 : 0.6); }); add(cr, new THREE.SphereGeometry(0.005, 8, 6), lampM, 0, 0.042, 0);
          if (k === 0) { var dm = new THREE.Vector3((c[0] + d[0]) / 2, 0, (c[1] + d[1]) / 2), dn = Math.atan2(dm.x, dm.z), dg2 = new THREE.Group(); dg2.position.set(dm.x * (Rb + Rt) / 2 + dm.x * 0.008, (Y0 + Y1) / 2, dm.z * (Rb + Rt) / 2 + dm.z * 0.008); dg2.rotation.y = dn; L.add(dg2); [[-0.045, 0], [0.045, 0]].forEach(function (q) { add(dg2, new THREE.BoxGeometry(0.005, 0.25, 0.004), lampM, q[0], 0, 0); }); [-0.12, 0.12].forEach(function (y) { add(dg2, new THREE.BoxGeometry(0.095, 0.005, 0.004), lampM, 0, y, 0); }); [-0.08, 0.08].forEach(function (y) { add(dg2, new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 8), lampM, -0.048, y, 0.002); }); add(dg2, new THREE.SphereGeometry(0.006, 8, 6), brM, 0.04, 0, 0.006); add(dg2, new THREE.BoxGeometry(0.012, 0.004, 0.004), brM, 0.04, 0, 0.01); }
          [[Rb + 0.004, Y0 + 0.006], [Rt + 0.004, Y1 - 0.006]].forEach(function (e) { var q0 = new THREE.Vector3(c[0] * e[0], e[1], c[1] * e[0]), q1 = new THREE.Vector3(d[0] * e[0], e[1], d[1] * e[0]), rl = add(L, new THREE.BoxGeometry(0.008, 0.012, q0.distanceTo(q1)), lampM, (q0.x + q1.x) / 2, e[1], (q0.z + q1.z) / 2); rl.rotation.y = Math.atan2(q1.x - q0.x, q1.z - q0.z); }); });
        var gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gg.setIndex(gi); gg.computeVertexNormals(); var gl = new THREE.Mesh(gg, clearM); gl.renderOrder = 3; L.add(gl);
        add(L, LG([[Rt + 0.004, Y1 - 0.004], [Rt + 0.014, Y1], [Rt + 0.014, Y1 + 0.026], [Rt + 0.004, Y1 + 0.03]], 6), lampM, 0, 0, 0);
        add(L, LG([[0.001, Y1 + 0.03], [0.15, Y1 + 0.03], [0.158, Y1 + 0.036], [0.15, Y1 + 0.044], [0.12, Y1 + 0.06], [0.085, Y1 + 0.095], [0.055, Y1 + 0.13], [0.042, Y1 + 0.15], [0.038, Y1 + 0.16], [0.001, Y1 + 0.16]], 6), lampM, 0, 0, 0);
        add(L, LG([[0.001, Y1 + 0.16], [0.045, Y1 + 0.16], [0.048, Y1 + 0.168], [0.03, Y1 + 0.178], [0.03, Y1 + 0.2], [0.042, Y1 + 0.205], [0.04, Y1 + 0.215], [0.018, Y1 + 0.225], [0.016, Y1 + 0.24], [0.026, Y1 + 0.255], [0.014, Y1 + 0.27], [0.004, Y1 + 0.3], [0.001, Y1 + 0.31]], 24), lampM, 0, 0, 0);
        for (var k = 0; k < 12; k++) { var a = k / 12 * 6.283; add(L, new THREE.BoxGeometry(0.007, 0.011, 0.004), std({ color: '#050405', roughness: 1 }), Math.sin(a) * 0.0305, Y1 + 0.19, Math.cos(a) * 0.0305, 0, a, 0); }
        add(L, new THREE.TorusGeometry(0.018, 0.0045, 8, 20), lampM, 0, Y1 + 0.335, 0);
        add(L, LG([[0.001, 0.036], [0.022, 0.036], [0.024, 0.05], [0.016, 0.07], [0.018, 0.09], [0.012, 0.1], [0.001, 0.1]], 20), brM, 0, 0, 0);
        add(L, LG([[0.012, 0.1], [0.026, 0.12], [0.036, 0.16], [0.034, 0.21], [0.024, 0.25], [0.016, 0.27], [0.016, 0.29]], 24), std({ color: '#f4f0ff', transparent: true, opacity: 0.35, roughness: 0.2, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0, 0, 0, 0, true).renderOrder = 2;
        var orb = add(L, new THREE.SphereGeometry(0.022, 16, 12).scale(1, 1.5, 1), new THREE.MeshBasicMaterial({ color: '#e4dcff' }), 0, 0.17, 0, 0, 0, 0, true);
        flames.push([orb, glowSprite(L, 0, 0.17, 0, 0.32, '#cfc0ff', 0.7), glowSprite(L, 0, 0.17, 0, 1.3, '#9a86ff', 0.18), r() * 6]);
      });
    })();

    var hooks = [], eY = RY - RL * Math.sin(RA) - 0.26, eZ = RL * Math.cos(RA) + 0.06;
    for (var x = -3.9; x <= W + 0.3; x += 1.3) hooks.push(x);
    var lpts = [], wpts = [];
    for (var k = 0; k < hooks.length - 1; k++) for (var j = 0; j < 12; j++) { var f = j / 12, x = hooks[k] + f * (hooks[k + 1] - hooks[k]), y = eY - (Math.cosh((f - 0.5) * 2.4) - Math.cosh(1.2)) / (Math.cosh(1.2) - 1) * 0.14; wpts.push(new THREE.Vector3(x, y, eZ)); if (j % 3 === 1) lpts.push(new THREE.Vector3(x, y, eZ)); }
    wpts.push(new THREE.Vector3(hooks[hooks.length - 1], eY, eZ));
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wpts), 400, 0.0045, 6), std({ color: '#141416', roughness: 0.45, envMap: env, envMapIntensity: 0.4 }), 0, 0, 0, 0, 0, 0, true);
    var sockG = new THREE.CylinderGeometry(0.0085, 0.011, 0.034, 12); sockG.translate(0, -0.021, 0);
    var neckG = new THREE.CylinderGeometry(0.008, 0.008, 0.008, 12); neckG.translate(0, -0.042, 0);
    var glassG = new THREE.LatheGeometry([[0.0001, -0.0975], [0.007, -0.0965], [0.016, -0.092], [0.023, -0.083], [0.0255, -0.072], [0.024, -0.064], [0.019, -0.056], [0.011, -0.05], [0.0085, -0.046]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 28);
    var filG = new THREE.TorusGeometry(0.0065, 0.0009, 4, 20, Math.PI); filG.rotateZ(Math.PI); filG.translate(0, -0.064, 0);
    var stemG = new THREE.CylinderGeometry(0.0006, 0.0006, 0.018, 4); stemG.translate(0.0065, -0.055, 0); var stemG2 = stemG.clone(); stemG2.translate(-0.013, 0, 0);
    var hazeG = new THREE.SphereGeometry(0.012, 12, 10); hazeG.translate(0, -0.066, 0);
    var bulbIM = function (geo, m) { var im = new THREE.InstancedMesh(geo, m, lpts.length); lpts.forEach(function (p, k) { rd.position.copy(p); rd.rotation.set(0, 0, (r() - 0.5) * 0.12); rd.scale.setScalar(1); rd.updateMatrix(); im.setMatrixAt(k, rd.matrix); }); g.add(im); return im; };
    bulbIM(sockG, std({ color: '#151517', roughness: 0.5 })); bulbIM(neckG, std({ color: '#8a7a5a', metalness: 1, roughness: 0.35, envMap: env }));
    var filM = new THREE.MeshBasicMaterial({ color: '#ffb050' }), hazeM = new THREE.MeshBasicMaterial({ color: '#ff9a40', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
    bulbIM(filG, filM); var wireM = std({ color: '#706860', metalness: 1, roughness: 0.4 }); bulbIM(stemG, wireM); bulbIM(stemG2, wireM); bulbIM(hazeG, hazeM).renderOrder = 4;
    bulbIM(glassG, std({ color: '#fff0dc', transparent: true, opacity: 0.24, metalness: 0.2, roughness: 0.04, envMap: env, envMapIntensity: 1.4, depthWrite: false })).renderOrder = 5;
    var eyeG = new THREE.TorusGeometry(0.009, 0.0022, 6, 16), shG = new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 6); shG.rotateX(Math.PI / 2); shG.translate(0, 0.009, -0.025);
    hooks.forEach(function (hx) { var e = add(g, eyeG, ironM, hx, eY + 0.009, eZ, 0, Math.PI / 2, 0); add(g, shG, ironM, hx, eY, eZ); });
    var stringL = [-2.6, 0.5, 3.4].map(function (x) { var L = new THREE.PointLight('#ffad5c', 0, 3.2, 2); L.position.set(x, eY - 0.25, eZ + 0.1); g.add(L); return L; });
    var bulbC = [], bgeo = new THREE.BufferGeometry().setFromPoints(lpts.map(function (p) { return new THREE.Vector3(p.x, p.y - 0.07, p.z); })), bcs = [];
    lpts.forEach(function () { var c = new THREE.Color('#ffb868'); bulbC.push(c); bcs.push(c.r, c.g, c.b); });
    bgeo.setAttribute('color', new THREE.Float32BufferAttribute(bcs, 3));
    var bulbGlow = new THREE.Points(bgeo, new THREE.PointsMaterial({ size: 0.3, map: glowT, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.1 })); bulbGlow.renderOrder = 6; g.add(bulbGlow);


    // Path
    var fd = new THREE.Object3D();
    for (var k = 0; k < 189; k++) r();   // keep later randomness the same
    var pr = rand(515), psC = cv(1024, 1024), pq = psC.getContext('2d'), psH = cv(1024, 1024), ph = psH.getContext('2d');
    pq.fillStyle = '#56524d'; pq.fillRect(0, 0, 1024, 1024); ph.fillStyle = '#808080'; ph.fillRect(0, 0, 1024, 1024);
    for (var i = 0; i < 160; i++) { var x = pr() * 1024, y = pr() * 1024, rd = 20 + pr() * 120, t = pr(); blob(pq, x, y, rd, t < 0.35 ? '112,100,84' : t < 0.7 ? '64,66,72' : '38,36,34', 0.18); blob(ph, x, y, rd, t < 0.5 ? '200,200,200' : '50,50,50', 0.12); }
    for (var i = 0; i < 26; i++) { var y = pr() * 1024; pq.strokeStyle = 'rgba(' + (pr() < 0.5 ? '30,28,26' : '120,112,100') + ',.12)'; pq.lineWidth = 2 + pr() * 6; pq.beginPath(); for (var x = -10; x <= 1034; x += 30) pq.lineTo(x, y + Math.sin(x * 0.01 + i) * 14 + (pr() - 0.5) * 4); pq.stroke(); }
    for (var i = 0; i < 26000; i++) { var x = pr() * 1024, y = pr() * 1024, t = pr(), sz = 0.6 + pr() * 1.8; pq.fillStyle = t < 0.45 ? 'rgba(20,18,16,.5)' : t < 0.8 ? 'rgba(170,160,145,.35)' : 'rgba(230,225,215,.5)'; pq.fillRect(x, y, sz, sz); ph.fillStyle = t < 0.45 ? 'rgba(0,0,0,.5)' : 'rgba(255,255,255,.35)'; ph.fillRect(x, y, sz, sz); }
    for (var i = 0; i < 300; i++) { var x = pr() * 1024, y = pr() * 1024, rd = 1.5 + pr() * 4; pq.fillStyle = 'rgba(18,16,14,.55)'; pq.beginPath(); pq.arc(x, y, rd, 0, 6.29); pq.fill(); ph.fillStyle = 'rgba(0,0,0,.8)'; ph.beginPath(); ph.arc(x, y, rd, 0, 6.29); ph.fill(); }
    for (var i = 0; i < 12; i++) { var x = pr() * 1024, y = pr() * 1024, a = pr() * 6.28; pq.strokeStyle = 'rgba(16,14,12,.6)'; ph.strokeStyle = 'rgba(0,0,0,.9)'; pq.lineWidth = ph.lineWidth = 1.2; pq.beginPath(); ph.beginPath(); pq.moveTo(x, y); ph.moveTo(x, y); for (var k = 0; k < 8; k++) { a += (pr() - 0.5) * 1.2; x += Math.cos(a) * 14; y += Math.sin(a) * 14; pq.lineTo(x, y); ph.lineTo(x, y); } pq.stroke(); ph.stroke(); }
    for (var i = 0; i < 90; i++) { var x = pr() * 1024, y = pr() * 1024, rd = 5 + pr() * 26, ty = pr(), col = ty < 0.65 ? '128,132,112' : ty < 0.9 ? '92,100,70' : '140,96,52'; for (var k = 0; k < 40; k++) { var a = pr() * 6.28, d = Math.sqrt(pr()) * rd; pq.fillStyle = 'rgba(' + col + ',' + (0.12 + pr() * 0.22) + ')'; pq.beginPath(); pq.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.8 + pr() * rd * 0.12, 0, 6.29); pq.fill(); ph.fillStyle = 'rgba(255,255,255,.18)'; ph.beginPath(); ph.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rd * 0.15, 0, 6.29); ph.fill(); } }
    for (var i = 0; i < 18; i++) blob(pq, pr() * 1024, pr() * 1024, 30 + pr() * 60, '40,52,30', 0.25);
    grain(pq, 1024, 1024, 18);
    var psM = std({ map: T(psC), normalMap: nmap(psH, 2.2), roughness: 0.88, vertexColors: true });
    var jtC = cv(256, 1024), jq = jtC.getContext('2d'); jq.fillStyle = '#2a2018'; jq.fillRect(0, 0, 256, 1024);
    for (var i = 0; i < 260; i++) blob(jq, pr() * 256, pr() * 1024, 8 + pr() * 40, pr() < 0.5 ? '52,70,30' : pr() < 0.6 ? '74,92,40' : '16,12,8', 0.35);
    for (var i = 0; i < 9000; i++) { var t = pr(); jq.fillStyle = t < 0.5 ? 'rgba(10,8,6,.6)' : t < 0.85 ? 'rgba(120,110,95,.5)' : 'rgba(90,120,50,.6)'; jq.fillRect(pr() * 256, pr() * 1024, 1 + pr() * 2, 1 + pr() * 2); }
    grain(jq, 256, 1024, 20); var jtM = std({ map: T(jtC), normalMap: nmap(jtC, 2), roughness: 1 });
    function mergeG(list) { var n = 0; list.forEach(function (q) { n += q.attributes.position.count; }); var P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3), o = 0; list.forEach(function (q) { var c = q.attributes.position.count; P.set(q.attributes.position.array, o * 3); N.set(q.attributes.normal.array, o * 3); U.set(q.attributes.uv.array, o * 2); if (q.attributes.color) C.set(q.attributes.color.array, o * 3); o += c; }); var m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('uv', new THREE.BufferAttribute(U, 2)); m.setAttribute('color', new THREE.BufferAttribute(C, 3)); return m; }
    var bx0, bz0, bx1, bz1;
    (function () {
      var PL = 7.4, HW = 0.56, Z0 = SZ + 0.03;
      function pcx(s) { return DC + Math.sin(s * 0.45) * 0.34; }
      function pxz(s, t) { var d = 0.153 * Math.cos(s * 0.45), l = Math.sqrt(1 + d * d); return [pcx(s) + t / l, Z0 + s - t * d / l]; }
      function hwAt(s) { return HW + 0.05 * Math.sin(s * 1.3 + 0.7) + 0.03 * Math.sin(s * 3.1); }
      function clip(poly, nx, ny, c) { var out = []; for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * ny - c, db = b[0] * nx + b[1] * ny - c; if (da <= 0) out.push(a); if ((da <= 0) !== (db <= 0)) { var k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); } } return out; }
      var seeds = [], row = 0; for (var s = 0.12; s < PL; s += 0.3 + pr() * 0.1, row++) { var n = pr() < 0.3 ? 2 : 3; for (var j = 0; j < n; j++) seeds.push([s + (pr() - 0.5) * 0.1, ((j + 0.5) / n * 2 - 1) * HW * 0.98 + (row % 2 ? 0.08 : -0.08) + (pr() - 0.5) * 0.1]); }
      var sgs = [], GAP = 0.028, BV = 0.007;
      seeds.forEach(function (p) {
        var poly = [[p[0] - 1, -1.2], [p[0] + 1, -1.2], [p[0] + 1, 1.2], [p[0] - 1, 1.2]];
        seeds.forEach(function (q) { if (q === p || Math.abs(q[0] - p[0]) > 1) return; var dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), nx = dx / l, ny = dy / l; poly = clip(poly, nx, ny, (p[0] + q[0]) / 2 * nx + (p[1] + q[1]) / 2 * ny - GAP / 2); });
        var hw = hwAt(p[0]); poly = clip(poly, 0, 1, hw + (pr() - 0.6) * 0.08); poly = clip(poly, 0, -1, hw + (pr() - 0.6) * 0.08); poly = clip(poly, -1, 0, 0.1); poly = clip(poly, 1, 0, PL + (pr() - 0.5) * 0.2);
        if (poly.length < 3) return; var ar = 0; for (var i = 0; i < poly.length; i++) { var a = poly[i], b = poly[(i + 1) % poly.length]; ar += a[0] * b[1] - b[0] * a[1]; } if (Math.abs(ar) < 0.003) return;
        var rp = []; for (var i = 0; i < poly.length; i++) { var a = poly[(i + poly.length - 1) % poly.length], b = poly[i], c = poly[(i + 1) % poly.length], la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), ka = Math.min(0.022, la * 0.3) / la, kc = Math.min(0.022, lc * 0.3) / lc; rp.push([b[0] + (a[0] - b[0]) * ka, b[1] + (a[1] - b[1]) * ka], [b[0] + (c[0] - b[0]) * kc, b[1] + (c[1] - b[1]) * kc]); var ex = c[0] - b[0], ey = c[1] - b[1], el = Math.hypot(ex, ey); if (el > 0.12) { var m = 0.35 + pr() * 0.3, din = pr() * 0.008 * (ar > 0 ? 1 : -1); rp.push([b[0] + ex * m - ey / el * din, b[1] + ey * m + ex / el * din]); } }
        var cs = 0, ct = 0; poly.forEach(function (v) { cs += v[0]; ct += v[1]; }); cs /= poly.length; ct /= poly.length; var cw = pxz(cs, ct), gy = groundHeight(HX + cw[0], HZ + cw[1], FARM), sh = new THREE.Shape();
        rp.forEach(function (v, i) { var w = pxz(v[0], v[1]); gy = Math.max(gy, groundHeight(HX + w[0], HZ + w[1], FARM)); if (i) sh.lineTo(w[0], -w[1]); else sh.moveTo(w[0], -w[1]); });
        var geo = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.01, bevelSize: BV, bevelSegments: 2, curveSegments: 1 }); geo.rotateX(-Math.PI / 2);
        var uv = geo.attributes.uv, ou = pr() * 4, ov = pr() * 4; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + ou, uv.getY(i) + ov);
        var nr = geo.attributes.normal, tn = 0.72 + pr() * 0.4, wm = (pr() - 0.35) * 0.22, cl = new Float32Array(nr.count * 3); for (var i = 0; i < nr.count; i++) { var v = nr.getY(i) > 0.9 ? tn : tn * 0.3; cl[i * 3] = v * (1 + wm); cl[i * 3 + 1] = v; cl[i * 3 + 2] = v * (1 - wm * 0.6); } geo.setAttribute('color', new THREE.BufferAttribute(cl, 3));
        fd.position.set(0, 0, 0); fd.rotation.set(0, 0, 0); fd.updateMatrix(); var mt = new THREE.Matrix4().makeTranslation(-cw[0], 0, -cw[1]); mt.premultiply(new THREE.Matrix4().makeRotationX((pr() - 0.5) * 0.03)).premultiply(new THREE.Matrix4().makeRotationZ((pr() - 0.5) * 0.03)).premultiply(new THREE.Matrix4().makeTranslation(cw[0], gy + 0.026 + pr() * 0.01 - 0.05, cw[1])); geo.applyMatrix4(mt); sgs.push(geo);
      });
      var pth = new THREE.Mesh(mergeG(sgs), psM); pth.castShadow = pth.receiveShadow = true; g.add(pth);
      var bp = [], bu = [], bi = [], NS2 = Math.ceil((PL + 0.35) / 0.08); for (var i = 0; i <= NS2; i++) { var s = Math.min(PL + 0.1, i * 0.08 - 0.25), hw = hwAt(s) + 0.035; [-hw, hw].forEach(function (t, j) { var w = pxz(s, t); bp.push(w[0], groundHeight(HX + w[0], HZ + w[1], FARM) + 0.016, w[1]); bu.push(j, s / 1.2); }); if (i) { var a = i * 2 - 2; bi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
      var bg2 = new THREE.BufferGeometry(); bg2.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg2.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); bg2.setIndex(bi); bg2.computeVertexNormals(); var bed = new THREE.Mesh(bg2, jtM); bed.receiveShadow = true; g.add(bed);
      bx0 = 1e9; bz0 = 1e9; bx1 = -1e9; bz1 = -1e9; for (var i = 0; i < 40; i++) { var s = i / 39 * (PL + 0.1), w = pxz(s, 0), wx = HX + w[0], wz = HZ + w[1]; pathSpots.value[i].set(wx, wz, (hwAt(s) + 0.03) / 0.95); bx0 = Math.min(bx0, wx - 1); bx1 = Math.max(bx1, wx + 1); bz0 = Math.min(bz0, wz - 1); bz1 = Math.max(bz1, wz + 1); }
      pathBox.value.set(bx0, bz0, bx1, bz1);
    })();
    if (farmGrass) { var ga = farmGrass.instanceMatrix.array; for (var i = 0; i < farmGrass.count; i++) { var gx = ga[i * 16 + 12], gz = ga[i * 16 + 14]; if (gx < bx0 || gx > bx1 || gz < bz0 || gz > bz1) continue; var kf = 1; pathSpots.value.forEach(function (p) { if (p.z > 0) { var d = Math.hypot(gx - p.x, gz - p.y); kf = Math.min(kf, d < p.z * 0.92 ? 0 : 0.45 + 0.55 * Math.min(1, (d - p.z * 0.92) / (p.z * 0.4))); } }); for (var e = kf ? 4 : 0; e < (kf ? 7 : 11); e++) ga[i * 16 + e] *= kf; } farmGrass.instanceMatrix.needsUpdate = true; }

    var mush = [];
    for (var k = 0; k < 9; k++) {
      var a = -1.25 + (r() - 0.5) * 1.2, rr3 = TR + 0.25 + r() * 0.35, mx = TXl + Math.sin(a) * rr3, mz = TZl + Math.cos(a) * rr3, my = groundHeight(HX + mx, HZ + mz, FARM), hgt = 0.05 + r() * 0.09, cr = 0.025 + r() * 0.035, mg = new THREE.Group(); mg.position.set(mx, my, mz); mg.rotation.set((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3); g.add(mg);
      add(mg, new THREE.CylinderGeometry(cr * 0.28, cr * 0.38, hgt, 8), std({ color: '#d8d4e4', roughness: 0.7 }), 0, hgt / 2, 0, 0, 0, 0, true);
      var capM = new THREE.MeshBasicMaterial({ color: '#8fa4ff' }); add(mg, new THREE.SphereGeometry(cr, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1), capM, 0, hgt, 0, 0, 0, 0, true);
      mush.push(capM); glowSprite(mg, 0, hgt, 0, cr * 9, '#8fa4ff', 0.3);
    }

    var lamp = new THREE.PointLight('#ffc890', 0, 9, 2); lamp.position.set(DC, F + 1.4, D + 1.2); g.add(lamp);

    var wind = new THREE.Vector3(0.18, 0, 0.06);
    // Inside the Cottage
    var home = (function () {
      var IY = 60, IZ = -400, IW = W - 0.16, ID = D - 0.16, CH = 2.85, h = new THREE.Group(), hr = rand(77);
      h.position.set(HX, IY, HZ + IZ); h.visible = false; scene.add(h);
      var lights = [], hGlows = [], hFlames = [], boxes = [], walls = {}, ceil = [];
      function solid(x0, x1, z0, z1) { boxes.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]); }
      function hGlow(par, x, y, z, s, col, base) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: base })); sp.position.set(x, y, z); sp.scale.setScalar(s); par.add(sp); hGlows.push([sp, base, hr() * 6]); return sp; }
      function lathe(pts, seg) { return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), seg || 24); }
      function scaleUV(geo, su, sv) { var uv = geo.attributes.uv; for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * (sv || su)); return geo; }

      function woodC(w2, h2, n, base, seed, seams, dkc, ltc) {
        dkc = dkc || '25,12,4'; ltc = ltc || '255,225,180';
        var c = cv(w2, h2), q = c.getContext('2d'), hc = cv(w2, h2), hq = hc.getContext('2d'), rr = rand(seed), ph = h2 / n;
        hq.fillStyle = '#808080'; hq.fillRect(0, 0, w2, h2);
        for (var k = 0; k < n; k++) {
          var y0 = k * ph, tone = 0.8 + rr() * 0.32;
          q.fillStyle = 'rgb(' + base.map(function (v) { return Math.min(255, Math.round(v * tone)); }).join(',') + ')'; q.fillRect(0, y0, w2, ph);
          for (var i = 0; i < 22; i++) blob(q, rr() * w2, y0 + rr() * ph, 20 + rr() * 60, rr() < 0.5 ? ltc : dkc, 0.05);
          for (var i = 0; i < ph * 0.9; i++) {
            var yy = y0 + rr() * ph, a = 0.04 + rr() * 0.12, dk = rr() < 0.65, f = 0.003 + rr() * 0.008, am = 1 + rr() * 3.5, p0 = rr() * 6;
            q.strokeStyle = dk ? 'rgba(' + dkc + ',' + a + ')' : 'rgba(' + ltc + ',' + (a * 0.5) + ')'; q.lineWidth = 0.5 + rr() * 1.6; q.beginPath();
            for (var x = 0; x <= w2; x += 8) { var y = yy + Math.sin(x * f + p0) * am + Math.sin(x * f * 3.3 + p0) * am * 0.3; if (x) q.lineTo(x, y); else q.moveTo(x, y); }
            q.stroke();
          }
          if (rr() < 0.45) { var kx = rr() * w2, ky = y0 + ph * (0.3 + rr() * 0.4), kr = 2 + rr() * 4; for (var j = 6; j > 0; j--) { q.strokeStyle = 'rgba(' + dkc + ',' + (0.06 + 0.04 * j) + ')'; q.lineWidth = 1; q.beginPath(); q.ellipse(kx, ky, kr * j * 1.4 + 3, Math.min(ph * 0.4, kr * j * 0.45 + 1), 0, 0, 6.29); q.stroke(); } q.fillStyle = 'rgba(' + dkc + ',.75)'; q.beginPath(); q.ellipse(kx, ky, kr, kr * 0.6, 0, 0, 6.29); q.fill(); }
          if (seams) { q.fillStyle = 'rgba(12,6,2,.8)'; q.fillRect(0, y0, w2, 2); hq.fillStyle = '#1a1a1a'; hq.fillRect(0, y0, w2, 3); var bj = rr() * w2; q.fillRect(bj, y0, 2, ph); hq.fillRect(bj, y0, 3, ph); }
        }
        grain(q, w2, h2, 9); grain(hq, w2, h2, 16);
        return [c, hc];
      }
      var flW = woodC(1024, 1024, 7, [132, 128, 124], 5, true, '34,30,28', '236,232,226'), floorM = std({ map: T(flW[0]), normalMap: nmap(flW[1], 2.5), roughness: 0.62, envMap: env, envMapIntensity: 0.2 });
      var wnW = woodC(512, 512, 2, [72, 46, 32], 9, false), walnutM = std({ map: T(wnW[0]), normalMap: nmap(wnW[1], 1.5), roughness: 0.42, envMap: env, envMapIntensity: 0.3 });
      var okW = woodC(512, 512, 2, [112, 80, 52], 13, false), oakM = std({ map: T(okW[0]), normalMap: nmap(okW[1], 2.5), roughness: 0.7 });
      var gyW = woodC(512, 512, 2, [92, 88, 98], 21, false), greyM = std({ map: T(gyW[0]), normalMap: nmap(gyW[1], 1.2), roughness: 0.6 });

      var lwC = cv(512, 512), lw2 = lwC.getContext('2d'), lwH = cv(512, 512), lh2 = lwH.getContext('2d');
      lw2.fillStyle = '#e8e0d2'; lw2.fillRect(0, 0, 512, 512); lh2.fillStyle = '#808080'; lh2.fillRect(0, 0, 512, 512);
      for (var i = 0; i < 260; i++) { var x = hr() * 512, y = hr() * 512, rad = 10 + hr() * 70, t = hr(); wrap(512, 512, x, y, rad, function (px, py) { blob(lw2, px, py, rad, t < 0.5 ? '255,252,244' : t < 0.85 ? '196,184,168' : '186,176,190', 0.06); blob(lh2, px, py, rad * 0.8, t < 0.5 ? '210,210,210' : '50,50,50', 0.14); }); }
      for (var i = 0; i < 140; i++) { var x = hr() * 512, y = hr() * 512, rad = 20 + hr() * 60, a0 = hr() * 6; lh2.strokeStyle = 'rgba(' + (hr() < 0.5 ? '190,190,190' : '70,70,70') + ',.2)'; lh2.lineWidth = 2 + hr() * 4; lh2.beginPath(); lh2.arc(x, y, rad, a0, a0 + 0.5 + hr()); lh2.stroke(); }
      grain(lw2, 512, 512, 8); grain(lh2, 512, 512, 22);
      var limeM = std({ map: T(lwC), normalMap: nmap(lwH, 1.6), roughness: 0.95 }), revealM = limeM.clone();

      var bkC = cv(512, 512), bk = bkC.getContext('2d'), bkH = cv(512, 512), bh = bkH.getContext('2d');
      bk.fillStyle = '#b9b2a8'; bk.fillRect(0, 0, 512, 512); bh.fillStyle = '#303030'; bh.fillRect(0, 0, 512, 512);
      for (var row = 0; row < 16; row++) for (var col = -1; col < 5; col++) {
        var bx0 = col * 128 + (row % 2 ? 64 : 0) + 3, by0 = row * 32 + 3, bw = 122, bht = 26, l = 0.82 + hr() * 0.22, wsh = hr();
        bk.fillStyle = 'rgb(' + Math.round(236 * l) + ',' + Math.round(230 * l) + ',' + Math.round(220 * l) + ')'; bk.fillRect(bx0, by0, bw, bht);
        if (wsh < 0.35) { bk.fillStyle = 'rgba(160,86,62,' + (0.15 + hr() * 0.25) + ')'; bk.fillRect(bx0 + hr() * 60, by0 + hr() * 10, 20 + hr() * 60, 6 + hr() * 14); }
        for (var j = 0; j < 6; j++) blob(bk, bx0 + hr() * bw, by0 + hr() * bht, 4 + hr() * 10, hr() < 0.5 ? '255,255,255' : '120,110,100', 0.15);
        bh.fillStyle = '#c8c8c8'; bh.fillRect(bx0 + 1, by0 + 1, bw - 2, bht - 2); for (var j = 0; j < 3; j++) blob(bh, bx0 + hr() * bw, by0 + hr() * bht, 6 + hr() * 10, '150,150,150', 0.25);
      }
      grain(bk, 512, 512, 14);
      var brickM = std({ map: T(bkC), normalMap: nmap(bkH, 4), roughness: 0.92 });
      function fbT(wm, hm, top, ash) {
        var P = 400, w = Math.round(wm * P), hh = Math.round(hm * P), c = cv(w, hh), q = c.getContext('2d'), hc = cv(w, hh), hq = hc.getContext('2d'), bw = 0.23 * P, bh = 0.065 * P, m = 0.009 * P;
        q.fillStyle = '#2c2622'; q.fillRect(0, 0, w, hh); hq.fillStyle = '#1c1c1c'; hq.fillRect(0, 0, w, hh);
        for (var y = 0, row = 0; y < hh; y += bh + m, row++) for (var x = row % 2 ? -bw / 2 : 0; x < w; x += bw + m) {
          var l = 0.72 + hr() * 0.36, tn = hr(), cr = tn < 0.2 ? [168, 120, 82] : tn < 0.6 ? [150, 80, 54] : [124, 60, 42];
          q.fillStyle = 'rgb(' + Math.round(cr[0] * l) + ',' + Math.round(cr[1] * l) + ',' + Math.round(cr[2] * l) + ')'; q.fillRect(x + m / 2, y + m / 2, bw, bh);
          for (var j = 0; j < 8; j++) blob(q, x + hr() * bw, y + hr() * bh, 3 + hr() * 12, hr() < 0.5 ? '40,18,10' : '210,160,120', 0.18);
          for (var j = 0; j < 40; j++) { q.fillStyle = hr() < 0.7 ? 'rgba(30,14,8,.55)' : 'rgba(230,200,160,.35)'; q.fillRect(x + m / 2 + hr() * bw, y + m / 2 + hr() * bh, 1.5, 1.5); }
          hq.fillStyle = '#b8b8b8'; hq.fillRect(x + m / 2 + 1, y + m / 2 + 1, bw - 2, bh - 2);
          for (var j = 0; j < 4; j++) blob(hq, x + (hr() < 0.5 ? m : bw), y + hr() * bh, 3 + hr() * 6, '40,40,40', 0.6);
          for (var j = 0; j < 30; j++) { hq.fillStyle = 'rgba(60,60,60,.6)'; hq.fillRect(x + hr() * bw, y + hr() * bh, 2, 2); }
        }
        var g = q.createLinearGradient(0, 0, 0, hh); g.addColorStop(0, 'rgba(6,4,3,' + top + ')'); g.addColorStop(0.5, 'rgba(6,4,3,' + top * 0.65 + ')'); g.addColorStop(1, 'rgba(6,4,3,' + top * 0.2 + ')'); q.fillStyle = g; q.fillRect(0, 0, w, hh);
        for (var k = 0; k < 30; k++) blob(q, w * (0.2 + hr() * 0.6), hr() * hh * 0.8, 20 + hr() * 70, '0,0,0', 0.3 * top);
        if (ash) for (var k = 0; k < 260; k++) { var ax = hr() * w, ay = hr() * hh, ar = 4 + hr() * 26, lt = hr() < 0.6; blob(q, ax, ay, ar, lt ? '128,122,116' : '40,36,32', 0.4); blob(hq, ax, ay, ar, lt ? '200,200,200' : '60,60,60', 0.3); }
        grain(q, w, hh, 16); grain(hq, w, hh, 24);
        return std({ map: T(c), normalMap: nmap(hc, 3), roughness: 0.96, side: THREE.DoubleSide });
      }

      function fabricC(base, seed, pat) {
        var c = cv(512, 512), q = c.getContext('2d'), hc = cv(512, 512), hq = hc.getContext('2d'), rr = rand(seed); q.fillStyle = base; q.fillRect(0, 0, 512, 512); hq.fillStyle = '#808080'; hq.fillRect(0, 0, 512, 512);
        for (var y = 0; y < 512; y += 2) { q.fillStyle = 'rgba(0,0,0,' + (0.03 + rr() * 0.05) + ')'; q.fillRect(0, y, 512, 1); hq.fillStyle = 'rgba(40,40,40,.5)'; hq.fillRect(0, y, 512, 1); }
        for (var x = 0; x < 512; x += 2) { q.fillStyle = 'rgba(255,255,255,' + (0.02 + rr() * 0.04) + ')'; q.fillRect(x, 0, 1, 512); }
        for (var i = 0; i < 40; i++) blob(q, rr() * 512, rr() * 512, 20 + rr() * 60, rr() < 0.5 ? '255,255,255' : '0,0,0', 0.04);
        if (pat) pat(q, hq, rr);
        grain(q, 512, 512, 10); return [c, hc];
      }
      var qC = cv(1024, 1024), qq = qC.getContext('2d'), qH = cv(1024, 1024), qh = qH.getContext('2d'), qM = cv(1024, 1024), qm = qM.getContext('2d'), qR = cv(1024, 1024), qrr = qR.getContext('2d'), qr = rand(77), QS = ['#3e2c5c', '#382852', '#443262', '#3a2a56', '#40305e'];
      function qpath(c, x, y, ro, ri, n, rot) { c.beginPath(); for (var k = 0; k < n * 2; k++) { var a = k * Math.PI / n - Math.PI / 2 + (rot || 0), rr2 = k % 2 ? ri : ro; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } c.closePath(); }
      var gC = cv(1024, 1024), gl = gC.getContext('2d');
      function emb(draw, col) { [[qh, '#a8a8a8'], [gl, col || '#b8944e'], [qm, '#ffffff'], [qrr, '#5a5a5a']].forEach(function (e) { e[0].save(); e[0].fillStyle = e[0].strokeStyle = e[1]; if (e[0] === qh) { e[0].shadowColor = '#a8a8a8'; e[0].shadowBlur = 3; } draw(e[0]); e[0].restore(); }); }
      qh.fillStyle = '#808080'; qh.fillRect(0, 0, 1024, 1024); qm.fillStyle = '#000'; qm.fillRect(0, 0, 1024, 1024); qrr.fillStyle = '#e6e6e6'; qrr.fillRect(0, 0, 1024, 1024);
      for (var cy = 0; cy < 4; cy++) for (var cx = 0; cx < 4; cx++) {
        var x0 = cx * 256, y0 = cy * 256, mx = x0 + 128, my = y0 + 128;
        qq.fillStyle = QS[(cx * 3 + cy * 2) % 5]; qq.fillRect(x0, y0, 256, 256);
        qq.save(); qq.beginPath(); qq.rect(x0, y0, 256, 256); qq.clip();
        qh.shadowColor = '#606060'; qh.shadowBlur = 5;
        [[qq, 'rgba(150,120,180,.26)', 1.2], [qh, '#5c5c5c', 3.5]].forEach(function (e) { var c = e[0]; c.setLineDash([4, 4]); c.strokeStyle = e[1]; c.lineWidth = e[2]; c.beginPath(); c.arc(mx, my, 70, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); });
        for (var k = 0; k < 140; k++) { qq.fillStyle = 'rgba(255,255,255,' + (qr() * 0.05) + ')'; qq.fillRect(x0 + qr() * 256, y0 + qr() * 256, 1 + qr() * 3, 1); }
        var gr = qq.createRadialGradient(mx, my, 30, mx, my, 190); gr.addColorStop(0, 'rgba(255,255,255,.04)'); gr.addColorStop(1, 'rgba(0,0,0,.16)'); qq.fillStyle = gr; qq.fillRect(x0, y0, 256, 256); qq.restore();
        [[48, qq, 'rgba(150,120,180,.3)', 1.4], [48, qh, '#585858', 4]].forEach(function (e) { e[1].setLineDash([4, 4]); e[1].strokeStyle = e[2]; e[1].lineWidth = e[3]; e[1].strokeRect(x0 + e[0], y0 + e[0], 256 - e[0] * 2, 256 - e[0] * 2); e[1].setLineDash([]); });
        qh.shadowBlur = 0;
        var jr = (qr() - 0.5) * 0.08, jx = (qr() - 0.5) * 5, jy = (qr() - 0.5) * 5; [qh, gl, qm, qrr].forEach(function (c) { c.save(); c.translate(mx + jx, my + jy); c.rotate(jr); c.translate(-mx, -my); });
        if ((cx + cy) % 2 === 0) {
          emb(function (c) { c.lineWidth = 2; c.beginPath(); c.arc(mx, my, 44, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1; c.beginPath(); c.arc(mx, my, 40, 0, Math.PI * 2); c.stroke(); for (var k = 0; k < 36; k++) { var a = k / 36 * Math.PI * 2; c.beginPath(); c.arc(mx + Math.cos(a) * 47, my + Math.sin(a) * 47, 3, a - Math.PI / 2, a + Math.PI / 2); c.stroke(); } for (var k = 0; k < 24; k++) { var a = k / 24 * Math.PI * 2; c.beginPath(); c.arc(mx + Math.cos(a) * 54, my + Math.sin(a) * 54, k % 2 ? 1.2 : 2, 0, Math.PI * 2); c.fill(); } });
          emb(function (c) { c.lineWidth = 1.4; c.lineCap = 'round'; for (var k = 0; k < 4; k++) { var a = k * Math.PI / 2 + Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a); c.beginPath(); c.moveTo(mx + ca * 56, my + sa * 56); c.lineTo(mx + ca * 84, my + sa * 84); c.stroke(); [[64, 0.55], [64, -0.55], [74, 0.5], [74, -0.5]].forEach(function (lf) { var lx = mx + ca * lf[0], ly = my + sa * lf[0], la = a + lf[1]; c.beginPath(); c.ellipse(lx + Math.cos(la) * 5, ly + Math.sin(la) * 5, 6, 2.2, la, 0, Math.PI * 2); c.fill(); }); c.beginPath(); c.arc(mx + ca * 87, my + sa * 87, 2.2, 0, Math.PI * 2); c.fill(); } });
          emb(function (c) { qpath(c, mx, my, 27, 9, 8, Math.PI / 8); c.fill(); }, '#9a7838'); emb(function (c) { qpath(c, mx, my, 38, 5, 4); c.fill(); }, '#d4b46a'); emb(function (c) { qpath(c, mx, my, 13, 4, 8); c.fill(); }, '#e6cc88');
          gl.strokeStyle = 'rgba(90,60,20,.5)'; gl.lineWidth = 0.7; for (var k = 0; k < 48; k++) { var a = k / 48 * Math.PI * 2; gl.beginPath(); gl.moveTo(mx + Math.cos(a) * 4, my + Math.sin(a) * 4); gl.lineTo(mx + Math.cos(a) * 22, my + Math.sin(a) * 22); gl.stroke(); }
          gl.fillStyle = '#2a1a36'; gl.beginPath(); gl.arc(mx, my, 3.5, 0, Math.PI * 2); gl.fill();
        } else {
          emb(function (c) { c.save(); c.beginPath(); c.arc(mx - 6, my, 30, 0, Math.PI * 2); c.clip(); c.beginPath(); c.rect(mx - 40, my - 40, 80, 80); c.arc(mx + 6, my - 7, 26, 0, Math.PI * 2, true); c.fill('evenodd'); c.restore(); qpath(c, mx + 12, my - 4, 9, 3.6, 5); c.fill(); }); emb(function (c) { for (var k = 0; k < 15; k++) { var a = Math.PI * 0.6 + k / 14 * Math.PI * 0.8; c.beginPath(); c.arc(mx - 6 + Math.cos(a) * 39, my + Math.sin(a) * 39, k % 2 ? 1.1 : 1.8, 0, Math.PI * 2); c.fill(); } });
          emb(function (c) { var cs = [[-62, -48], [-36, -66], [-8, -58], [44, -50], [62, -26]]; c.lineWidth = 0.9; c.beginPath(); cs.forEach(function (q, k) { c[k ? 'lineTo' : 'moveTo'](mx + q[0], my + q[1]); }); c.stroke(); cs.forEach(function (q, k) { c.beginPath(); c.arc(mx + q[0], my + q[1], k === 2 ? 3 : 2, 0, Math.PI * 2); c.fill(); }); [[-56, 56], [52, 50], [0, 70]].forEach(function (q) { qpath(c, mx + q[0], my + q[1], 6, 1.6, 4); c.fill(); }); }, '#b4a6cc');
          gl.strokeStyle = 'rgba(90,60,20,.35)'; gl.lineWidth = 0.6; for (var k = 0; k < 30; k++) { var a = Math.PI * 0.55 + k / 30 * Math.PI * 0.9; gl.beginPath(); gl.moveTo(mx - 6 + Math.cos(a) * 18, my + Math.sin(a) * 18); gl.lineTo(mx - 6 + Math.cos(a) * 29, my + Math.sin(a) * 29); gl.stroke(); }
        }
        [qh, gl, qm, qrr].forEach(function (c) { c.restore(); });
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (d) { var kx = mx + d[0] * 128, ky = my + d[1] * 128, dg = Math.atan2(-d[1], -d[0]); emb(function (c) { [0, 0.5, -0.5].forEach(function (o) { var aa = dg + o, r0 = o ? 17 : 21; c.beginPath(); c.ellipse(kx + Math.cos(aa) * r0, ky + Math.sin(aa) * r0, o ? 7 : 9, o ? 2.6 : 3.2, aa, 0, Math.PI * 2); c.fill(); }); c.beginPath(); c.arc(kx + Math.cos(dg) * 36, ky + Math.sin(dg) * 36, 2, 0, Math.PI * 2); c.fill(); qpath(c, mx + d[0] * 78, my + d[1] * 78, 6, 1.5, 4); c.fill(); }, '#c8a458'); });
      }
      var eh = cv(1024, 1024), ex = eh.getContext('2d'); ex.drawImage(gC, 0, 0); ex.globalCompositeOperation = 'source-in'; ex.fillStyle = '#c4c4c4'; ex.fillRect(0, 0, 1024, 1024); ex.globalCompositeOperation = 'source-atop'; ex.strokeStyle = '#8c8c8c'; ex.lineWidth = 1.2; for (var k = -1024; k < 1024; k += 3) { ex.beginPath(); ex.moveTo(k, 0); ex.lineTo(k + 1024, 1024); ex.stroke(); } qh.drawImage(eh, 0, 0);
      gl.globalCompositeOperation = 'source-atop'; for (var k = -1024; k < 1024; k += 3) { gl.strokeStyle = 'rgba(70,45,10,.35)'; gl.lineWidth = 1; gl.beginPath(); gl.moveTo(k, 0); gl.lineTo(k + 1024, 1024); gl.stroke(); gl.strokeStyle = 'rgba(255,240,200,.14)'; gl.beginPath(); gl.moveTo(k + 1.5, 0); gl.lineTo(k + 1025.5, 1024); gl.stroke(); } gl.globalCompositeOperation = 'source-over'; qq.drawImage(gC, 0, 0);
      for (var k = 0; k <= 1024; k += 256) [qq, qh].forEach(function (c, n) {
        c.strokeStyle = n ? '#1a1a1a' : 'rgba(16,8,26,.7)'; c.lineWidth = n ? 12 : 3; c.beginPath(); c.moveTo(k, 0); c.lineTo(k, 1024); c.moveTo(0, k); c.lineTo(1024, k); c.stroke();
        if (!n) { c.setLineDash([4, 3]); c.strokeStyle = 'rgba(190,160,100,.32)'; c.lineWidth = 1.2; [-8, 8].forEach(function (o) { c.beginPath(); c.moveTo(k + o, 0); c.lineTo(k + o, 1024); c.moveTo(0, k + o); c.lineTo(1024, k + o); c.stroke(); }); c.setLineDash([]); }
      });
      [30, 20, 12].forEach(function (w) { qq.strokeStyle = 'rgba(0,0,0,.07)'; qq.lineWidth = w; for (var k = 0; k <= 1024; k += 256) { qq.beginPath(); qq.moveTo(k, 0); qq.lineTo(k, 1024); qq.moveTo(0, k); qq.lineTo(1024, k); qq.stroke(); } });
      for (var k = 0; k < 70; k++) blob(qq, qr() * 1024, qr() * 1024, 40 + qr() * 120, qr() < 0.5 ? '0,0,0' : '255,240,255', 0.05);
      for (var y = 0; y < 1024; y += 2) { qq.fillStyle = 'rgba(0,0,0,' + (0.03 + qr() * 0.04) + ')'; qq.fillRect(0, y, 1024, 1); }
      for (var x = 0; x < 1024; x += 2) { qq.fillStyle = 'rgba(255,255,255,' + (0.012 + qr() * 0.025) + ')'; qq.fillRect(x, 0, 1, 1024); }
      grain(qq, 1024, 1024, 6);
      [[qh, 9, 2], [qq, 3, 1]].forEach(function (e) { var tw = e[0].getImageData(0, 0, 1024, 1024), td = tw.data; for (var i = 0; i < td.length; i += 4) { var px = (i >> 2) & 1023, py = i >> 12, v = (((px + py) >> 1) % 2 ? e[1] : -e[1]) + (((px - py + 4096) >> 3) % 2 ? e[2] : -e[2]); td[i] += v; td[i + 1] += v; td[i + 2] += v; } e[0].putImageData(tw, 0, 0); });
      var quiltM = new THREE.MeshPhysicalMaterial({ map: T(qC), normalMap: nmap(qH, 3), metalnessMap: T(qM), roughnessMap: T(qR), metalness: 1, roughness: 1, sheen: new THREE.Color('#3a2a50'), envMap: env, envMapIntensity: 0.7, side: THREE.DoubleSide }), bindM = new THREE.MeshPhysicalMaterial({ color: '#2a1838', roughness: 0.55, sheen: new THREE.Color('#44304e') });
      var lin = fabricC('#ece6dc', 37), linenM = std({ map: T(lin[0]), normalMap: nmap(lin[1], 1), roughness: 0.92 });
      var pnk = fabricC('#c9a0aa', 41), pinkM = std({ map: T(pnk[0]), normalMap: nmap(pnk[1], 1), roughness: 0.9, side: THREE.DoubleSide });
      var vlv = fabricC('#7b5a9e', 43, function (q, hq) { for (var y = 32; y < 512; y += 64) for (var x = 32; x < 512; x += 64) { var ox = x + ((y / 64 | 0) % 2 ? 32 : 0); var gr = hq.createRadialGradient(ox, y, 0, ox, y, 30); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.25, 'rgba(60,60,60,1)'); gr.addColorStop(1, 'rgba(200,200,200,0)'); hq.fillStyle = gr; hq.fillRect(ox - 32, y - 32, 64, 64); q.fillStyle = 'rgba(30,18,44,.35)'; q.beginPath(); q.arc(ox, y, 7, 0, 6.29); q.fill(); } });
      var velvetM = new THREE.MeshPhysicalMaterial({ map: T(vlv[0]), normalMap: nmap(vlv[1], 6), roughness: 0.85, sheen: new THREE.Color('#5a4470') });
      var sheerM = std({ color: '#f4eef6', transparent: true, opacity: 0.28, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false });
      var brassM = std({ map: T(brC), color: '#9a8058', metalness: 0.9, roughness: 0.35, envMap: env });
      var waxM = std({ color: '#efe5d0', roughness: 0.55, emissive: '#3a2410', emissiveIntensity: 0.15 });

      var flC = cv(64, 128), fq2 = flC.getContext('2d'); fq2.translate(32, 92); fq2.scale(1, 2.6);
      var fg = fq2.createRadialGradient(0, 0, 0, 0, 0, 30); fg.addColorStop(0, 'rgba(255,250,220,1)'); fg.addColorStop(0.3, 'rgba(255,200,90,.9)'); fg.addColorStop(0.65, 'rgba(240,110,30,.45)'); fg.addColorStop(1, 'rgba(200,60,10,0)'); fq2.fillStyle = fg; fq2.beginPath(); fq2.arc(0, 0, 30, 0, 6.29); fq2.fill();
      var flameT = T(flC);
      function flame(par, x, y, z, s, fire) { var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.position.set(x, y, z); sp.scale.set(s * 0.5, s, 1); par.add(sp); hFlames.push([sp, x, y, s, hr() * 6, fire]); return sp; }

      // Walls
      var opens = { front: [[-1.9, 0.9, 1.2, 1.2], [2.85, 0.9, 1.2, 1.2]], back: [[0.8, 0.9, 1.15, 1.2], [-2.3, 1.1, 0.9, 1]], right: [[1, 0.9, 1.2, 1.2]], left: [[-1.5, 0.95, 0.95, 1.1]] };
      var WALLS = { front: [0, ID, Math.PI, IW, -1], back: [0, -ID, 0, IW, 1], right: [IW, 0, -Math.PI / 2, ID, 1], left: [-IW, 0, Math.PI / 2, ID, -1] };
      var bgC = cv(1024, 512), bq2 = bgC.getContext('2d'), skg = bq2.createLinearGradient(0, 0, 0, 280); skg.addColorStop(0, '#6f97c8'); skg.addColorStop(0.7, '#b8cadb'); skg.addColorStop(1, '#dfe4e6'); bq2.fillStyle = skg; bq2.fillRect(0, 0, 1024, 512);
      bq2.save(); bq2.scale(1, 0.35); for (var i = 0; i < 40; i++) blob(bq2, hr() * 1024, 80 + hr() * 420, 40 + hr() * 110, '255,255,255', 0.18 + hr() * 0.2); bq2.restore();
      function ridge(y0, amp, col, f) { bq2.fillStyle = col; bq2.beginPath(); bq2.moveTo(0, 512); for (var x = 0; x <= 1024; x += 8) bq2.lineTo(x, y0 - Math.abs(Math.sin(x * f + y0)) * amp - Math.sin(x * f * 3.7) * amp * 0.25 - hr() * 3); bq2.lineTo(1024, 512); bq2.fill(); }
      ridge(262, 30, '#9aa8b0', 0.006); ridge(272, 14, '#7f9188', 0.011);
      for (var i = 0; i < 260; i++) { var tx = hr() * 1024, ty = 268 + hr() * 14, tr = 6 + hr() * 10; blob(bq2, tx, ty, tr, hr() < 0.5 ? '78,96,80' : '96,112,94', 0.55); }
      var mg = bq2.createLinearGradient(0, 280, 0, 512); mg.addColorStop(0, '#8a9c66'); mg.addColorStop(0.4, '#64803f'); mg.addColorStop(1, '#3e5528'); bq2.fillStyle = mg; bq2.fillRect(0, 280, 1024, 232);
      for (var i = 0; i < 26; i++) { var tx = hr() * 1024, ty = 290 + hr() * 30, th = 50 + hr() * 110; bq2.fillStyle = 'rgba(52,40,30,.8)'; bq2.fillRect(tx - 2, ty - th * 0.45, 4, th * 0.45); for (var j = 0; j < 14; j++) blob(bq2, tx + (hr() - 0.5) * th * 0.55, ty - th * 0.45 - hr() * th * 0.55, th * (0.14 + hr() * 0.16), hr() < 0.4 ? '40,58,36' : hr() < 0.7 ? '58,78,46' : '86,104,62', 0.7); }
      for (var i = 0; i < 2600; i++) { var gy = 285 + Math.pow(hr(), 0.7) * 227, gs = (gy - 280) / 232; bq2.fillStyle = 'rgba(' + (hr() < 0.5 ? '138,160,92' : '46,66,30') + ',' + (0.3 + gs * 0.4) + ')'; bq2.fillRect(hr() * 1024, gy, 1 + gs * 2, 2 + gs * 10); }
      for (var i = 0; i < 120; i++) { var fy = 300 + hr() * 200; blob(bq2, hr() * 1024, fy, 2 + (fy - 300) / 30, hr() < 0.5 ? '176,150,214' : hr() < 0.8 ? '236,224,236' : '220,190,120', 0.6); }
      var bsC = cv(256, 128); bsC.getContext('2d').drawImage(bgC, 0, 0, 256, 128); var outM = new THREE.MeshBasicMaterial({ map: T(bsC) });
      var ptC = cv(256, 512), pq = ptC.getContext('2d'), ptH = cv(256, 512), ph2 = ptH.getContext('2d'); pq.fillStyle = '#34303a'; pq.fillRect(0, 0, 256, 512); ph2.fillStyle = '#808080'; ph2.fillRect(0, 0, 256, 512);
      for (var i = 0; i < 90; i++) { blob(pq, hr() * 256, hr() * 512, 10 + hr() * 40, hr() < 0.5 ? '255,255,255' : '0,0,0', 0.04); blob(ph2, hr() * 256, hr() * 512, 6 + hr() * 20, hr() < 0.5 ? '170,170,170' : '90,90,90', 0.3); }
      for (var i = 0; i < 10; i++) { var x = hr() * 256, y = hr() * 512, cw2 = 1 + hr() * 3, chh2 = 1 + hr() * 4; pq.fillStyle = 'rgba(110,86,64,.6)'; pq.fillRect(x, y, cw2, chh2); ph2.fillStyle = '#404040'; ph2.fillRect(x, y, cw2, chh2); }
      grain(pq, 256, 512, 8);
      var paintM = std({ map: T(ptC), normalMap: nmap(ptH, 1.2), roughness: 0.45, envMap: env, envMapIntensity: 0.25 });
      var ctF = fabricC('#a07a86', 47);
      var curtM = std({ map: T(ctF[0]), normalMap: nmap(ctF[1], 0.7), roughness: 0.95, side: THREE.DoubleSide, emissive: '#c89aa6', emissiveIntensity: 0 });
      var finG = lathe([[0, 0], [0.014, 0], [0.016, 0.008], [0.026, 0.026], [0.024, 0.042], [0.01, 0.054], [0.006, 0.07], [0.011, 0.08], [0.002, 0.104], [0, 0.104]], 16), ringG = new THREE.TorusGeometry(0.019, 0.0035, 6, 18).rotateY(Math.PI / 2);
      function curtain(o, x0, sd, top, H, cw, tieT) {
        var g = new THREE.PlaneGeometry(1, 1, 36, 56), p = g.attributes.position, uv = g.attributes.uv, tw = cw * 0.28, bw = cw * 0.55, N = 6;
        for (var i = 0; i < p.count; i++) {
          var s = p.getX(i) + 0.5, t = p.getY(i) + 0.5, Wt, a2;
          if (t >= tieT) { a2 = (t - tieT) / (1 - tieT); Wt = tw + (cw - tw) * Math.pow(a2, 0.75); } else { a2 = (tieT - t) / tieT; Wt = tw + (bw - tw) * a2 * a2 * (3 - 2 * a2); }
          var gth = 1 - (Wt - tw) / (cw - tw), s2 = s + 0.025 * Math.sin(s * 11 + sd * 2 + t * 1.5), A = (0.012 + 0.02 * gth) * (0.7 + 0.3 * Math.sin(s * 9.3 + sd)), ph = 2 * Math.PI * N * s2 + 0.6 * Math.sin(t * 4 + sd + s * 3) * (1 - t) * (1 - t);
          var z = 0.112 - A * Math.cos(ph) - A * 0.25 * Math.cos(2 * ph + 1.3) * (1 - gth) + 0.035 * gth * Math.sin(Math.PI * s) * (t < tieT ? 1 - a2 * 0.6 : 1 - a2), x = x0 - sd * s * Wt, y = top - H + t * H + (t < 0.02 ? 0.006 * Math.sin(ph) : 0);
          p.setXYZ(i, x, y, z); uv.setXY(i, s * cw * 2.4, t * H * 2.4);
        }
        g.computeVertexNormals(); add(o, g, curtM, 0, 0, 0);
        var ty = top - H + tieT * H; add(o, new THREE.TorusGeometry(0.5, 0.09, 8, 28).rotateX(Math.PI / 2).scale(tw + 0.035, 0.22, 0.11), curtM, x0 - sd * tw / 2, ty, 0.115);
        add(o, new THREE.CylinderGeometry(0.004, 0.004, 0.09, 6).rotateX(Math.PI / 2), brassM, x0 + sd * 0.012, ty, 0.045); add(o, new THREE.SphereGeometry(0.012, 10, 8), brassM, x0 + sd * 0.012, ty, 0.092);
        var rg = new THREE.InstancedMesh(ringG, drIronM, N + 1), om = new THREE.Object3D(); for (var k = 0; k <= N; k++) { om.position.set(x0 - sd * (k / N) * cw, top + 0.03, 0.115); om.updateMatrix(); rg.setMatrixAt(k, om.matrix); } rg.castShadow = true; o.add(rg);
      }
      Object.keys(WALLS).forEach(function (k) {
        var Wd = WALLS[k], o = new THREE.Group(); o.position.set(Wd[0], 0, Wd[1]); o.rotation.y = Wd[2]; h.add(o); walls[k] = o;
        var L = Wd[3], sh = new THREE.Shape(); sh.moveTo(-L, 0); sh.lineTo(L, 0); sh.lineTo(L, CH); sh.lineTo(-L, CH); sh.lineTo(-L, 0);
        opens[k].forEach(function (w) { rectHole(sh, w[0] * Wd[4], w[1], w[2], w[3]); });
        if (k === 'front') { var dp = archPath(new THREE.Path(), 0.5 * Wd[4], 1.16, 2.28); sh.holes.push(dp); }
        if (k === 'right') rectHole(sh, -0.95, 0, 1.5, CH);
        var wg = new THREE.ShapeGeometry(sh, 24); scaleUV(wg, 0.5); add(o, wg, limeM, 0, 0, 0, 0, 0, 0, true);
        var sk = rbox(2 * L, 0.14, 0.025, 0.004); mUV(sk, 1 / 1.2, 1 / 0.6, hr(), hr()); add(o, sk, oakM, 0, 0.07, 0.012);
        var cp = rbox(2 * L, 0.18, 0.16, 0.01, 0.003); mUV(cp, 1 / 1.4, 1 / 0.7, hr(), hr()); add(o, cp, oakM, 0, CH - 0.09, 0.08);
        opens[k].forEach(function (w) {
          var u = w[0] * Wd[4], v = w[1], ww = w[2], wh = w[3], dep = 0.34;
          [[u - ww / 2, v + wh / 2, 0.01, wh, -1], [u + ww / 2, v + wh / 2, 0.01, wh, 1]].forEach(function (s) { add(o, new THREE.PlaneGeometry(dep, s[3]), revealM, s[0], s[1], -dep / 2, 0, -s[4] * Math.PI / 2, 0, true); });
          add(o, new THREE.PlaneGeometry(ww, dep), revealM, u, v + wh, -dep / 2, Math.PI / 2, 0, 0, true);
          var sl = rbox(ww + 0.1, 0.042, dep + 0.06, 0.016, 0.002, 3); mUV(sl, 1 / 1.2, 1 / 0.6, hr(), hr()); add(o, sl, oakM, u, v - 0.021, -dep / 2 + 0.03);
          var ap = rbox(ww + 0.06, 0.07, 0.022, 0.006); mUV(ap, 1 / 1.2, 1 / 0.6, hr(), hr()); add(o, ap, oakM, u, v - 0.077, 0.011);
          var fz = -0.2, mw = 0.05, hw2 = (ww - mw * 3) / 2, tr = v + wh * 0.68;
          function bar(x, y, bw2, bh2, d, z) { var g = rbox(bw2, bh2, d, Math.min(bw2, bh2, d) * 0.3, 0.0008); mUV(g, bw2 > bh2 ? 1 / 1.2 : 1 / 0.3, bw2 > bh2 ? 1 / 0.3 : 1 / 1.2, hr(), hr()); add(o, g, paintM, x, y, z); }
          bar(u, v + wh - mw / 2, ww, mw, 0.08, fz); bar(u, v + mw / 2, ww, mw, 0.08, fz); bar(u - ww / 2 + mw / 2, v + wh / 2, mw, wh, 0.08, fz); bar(u + ww / 2 - mw / 2, v + wh / 2, mw, wh, 0.08, fz);
          bar(u, v + wh / 2, mw, wh, 0.08, fz); bar(u, tr, ww, mw, 0.08, fz);
          [-1, 1].forEach(function (c) { var cx = u + c * (hw2 / 2 + mw / 2), y0 = v + mw, y1 = tr - mw / 2, sh2 = y1 - y0; bar(cx, y0 + 0.017, hw2, 0.034, 0.045, fz + 0.03); bar(cx, y1 - 0.017, hw2, 0.034, 0.045, fz + 0.03); bar(cx - c * (hw2 / 2 - 0.017), y0 + sh2 / 2, 0.034, sh2, 0.045, fz + 0.03); bar(cx + c * (hw2 / 2 - 0.017), y0 + sh2 / 2, 0.034, sh2, 0.045, fz + 0.03);
            add(o, new THREE.BoxGeometry(0.16, 0.007, 0.006), brassM, cx - c * 0.02, y0 + 0.04, fz + 0.06); add(o, new THREE.CylinderGeometry(0.005, 0.005, 0.018, 8).rotateX(Math.PI / 2), brassM, cx - c * 0.09, y0 + 0.04, fz + 0.06); });
          add(o, new THREE.BoxGeometry(0.014, 0.05, 0.01), brassM, u + mw / 2 + 0.03, v + (tr - v) * 0.5, fz + 0.06); add(o, new THREE.BoxGeometry(0.075, 0.011, 0.008), brassM, u + mw / 2 + 0.06, v + (tr - v) * 0.5 - 0.01, fz + 0.068, 0, 0, -0.35);
          add(o, new THREE.PlaneGeometry(ww - 0.04, wh - 0.04), glassM, u, v + wh / 2, fz - 0.005, 0, 0, 0, true).renderOrder = 3;
          var bgp = add(o, new THREE.PlaneGeometry(ww + 0.7, wh + 0.5), outM, u, v + wh / 2, -0.5, 0, 0, 0, true); var bu = bgp.geometry.attributes.uv, uo = hr() * 0.7; for (var i = 0; i < bu.count; i++) bu.setXY(i, uo + bu.getX(i) * 0.26, 0.25 + bu.getY(i) * 0.45);
          var dl = new THREE.SpotLight('#fff2e0', 0, 7, 0.9, 0.8, 1.5); dl.position.set(u, v + wh + 0.6, -0.9); dl.target.position.set(u, 0, 1.6); o.add(dl); o.add(dl.target); lights.push([dl, 'day']);
          var top = v + wh + 0.02, H = top - v + 0.12, rx = ww / 2 + (ww < 1 ? 0.12 : 0.15), cw = rx - ww / 2 + ww * 0.2, ry = top + 0.03;
          add(o, new THREE.CylinderGeometry(0.011, 0.011, rx * 2, 12).rotateZ(Math.PI / 2), drIronM, u, ry, 0.115);
          [-1, 1].forEach(function (sd) {
            add(o, finG.clone().rotateZ(-sd * Math.PI / 2), drIronM, u + sd * rx, ry, 0.115);
            var bx = u + sd * (rx - 0.05); add(o, new THREE.CylinderGeometry(0.024, 0.026, 0.012, 16).rotateX(Math.PI / 2), drIronM, bx, ry + 0.02, 0.006); add(o, new THREE.CylinderGeometry(0.006, 0.007, 0.115, 8).rotateX(Math.PI / 2), drIronM, bx, ry + 0.02, 0.06); add(o, new THREE.TorusGeometry(0.014, 0.004, 6, 14, Math.PI), drIronM, bx, ry, 0.115, 0, Math.PI / 2, Math.PI);
            curtain(o, u + sd * (rx - 0.025), sd, top, H, cw, 0.44 + hr() * 0.04);
          });
        });
        add(o, new THREE.PlaneGeometry(2 * L, 0.45), oakM, 0, CH + 0.2, 0, 0, 0, 0, true);
      });
      var fl = new THREE.PlaneGeometry(2 * IW, 2 * ID); fl.rotateX(-Math.PI / 2); scaleUV(fl, 2 * IW / 1.7, 2 * ID / 1.7); add(h, fl, floorM, 0, 0, 0, 0, 0, 0, true);
      var cl = new THREE.PlaneGeometry(2 * IW, 2 * ID); cl.rotateX(Math.PI / 2); scaleUV(cl, IW, ID); ceil.push(add(h, cl, limeM, 0, CH, 0, 0, 0, 0, true));
      for (var x = -IW + 0.7; x < IW; x += 1.15) { var bm = rbox(0.16, 0.2, 2 * ID, 0.012, 0.004); mUV(bm, 1 / 1.4, 1 / 0.7, hr(), hr()); ceil.push(add(h, bm, oakM, x, CH - 0.1, 0)); }
      [[-IW, -ID], [IW, -ID], [-IW, ID], [IW, ID]].forEach(function (c) { var pg = rbox(0.18, CH, 0.18, 0.012, 0.004); mUV(pg, 1 / 0.7, 1 / 1.4, hr(), hr()); add(h, pg, oakM, c[0], CH / 2, c[1]); });

      // Door
      var dg = new THREE.Group(); dg.position.set(0.5, 0, ID); dg.rotation.y = Math.PI; h.add(dg);
      var dgeo2 = ext(archPath(new THREE.Shape(), 0, 1.16, 2.28), 0.06, 0.006, 32), duv2 = dgeo2.attributes.uv; for (var i = 0; i < duv2.count; i++) duv2.setXY(i, duv2.getX(i) / 1.2 + 0.5, duv2.getY(i) / 2.3);
      add(dg, dgeo2, doorM, 0, 0, -0.3);
      [[-0.58, 0.06], [0.58, 0.06]].forEach(function (s) { add(dg, new THREE.PlaneGeometry(0.3, 1.7), revealM, s[0], 0.85, -0.15, 0, -Math.sign(s[0]) * Math.PI / 2, 0, true); });
      var dfr = new THREE.Shape(); archPath(dfr, 0, 1.36, 2.38); dfr.holes.push(archPath(new THREE.Path(), 0, 1.16, 2.28)); var dfg = ext(dfr, 0.05, 0.008, 32); scaleUV(dfg, 0.8); add(dg, dfg, oakM, 0, 0, 0.0);
      var sof = new THREE.CylinderGeometry(0.58, 0.58, 0.3, 32, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2); scaleUV(sof, 2, 0.4); var rvD = revealM.clone(); rvD.side = THREE.DoubleSide; add(dg, sof, rvD, 0, 1.7, -0.15, 0, 0, 0, true);
      var thr = rbox(1.2, 0.028, 0.34, 0.008, 0.0015); mUV(thr, 1 / 0.8, 1 / 0.8, hr(), hr()); add(dg, thr, oakM, 0, 0.014, -0.15);
      var dfr2 = new THREE.Shape(); archPath(dfr2, 0, 1.46, 2.43); dfr2.holes.push(archPath(new THREE.Path(), 0, 1.34, 2.37)); var dfg2 = ext(dfr2, 0.03, 0.006, 32); scaleUV(dfg2, 0.8); add(dg, dfg2, oakM, 0, 0, 0);
      [[1.175, 2.285, 0.0065, 0.056], [1.35, 2.375, 0.006, 0.054]].forEach(function (b) { var bp = archPath(new THREE.Path(), 0, b[0], b[1]).getSpacedPoints(160); bp = bp.filter(function (p) { return p.y > 0.2; }).map(function (p) { return new THREE.Vector3(p.x, p.y, b[3]); }); add(dg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bp), 300, b[2], 6), oakM, 0, 0, 0); });
      [-1, 1].forEach(function (sd) { var pb = rbox(0.17, 0.24, 0.075, 0.006); mUV(pb, 1 / 0.5, 1 / 0.8); add(dg, pb, oakM, sd * 0.645, 0.12, 0.035); });
      var dz = -0.24; [0.35, 1.62].forEach(function (y) { var lg2 = rbox(1.02, 0.11, 0.028, 0.006, 0.0008); mUV(lg2, 1 / 1.2, 1 / 2.3, hr(), hr()); add(dg, lg2, doorM, 0, y, dz + 0.014); for (var k = 0; k < 7; k++) add(dg, new THREE.SphereGeometry(0.006, 8, 5).scale(1, 1, 0.45), drIronM, -0.42 + k * 0.14, y + (k % 2 ? 0.025 : -0.025), dz + 0.029); });
      var brc = rbox(0.1, 1.3, 0.024, 0.006, 0.0008); mUV(brc, 1 / 1.2, 1 / 2.3, hr(), hr()); add(dg, brc, doorM, 0, 0.985, dz + 0.012, 0, 0, -0.616); for (var k = 0; k < 5; k++) { var t = (k + 0.5) / 5 - 0.5; add(dg, new THREE.SphereGeometry(0.006, 8, 5).scale(1, 1, 0.45), drIronM, Math.sin(0.616) * 1.1 * t, 0.985 + Math.cos(0.616) * 1.1 * t, dz + 0.025); }
      var hs2 = new THREE.Shape(); hs2.moveTo(0, -0.026); hs2.lineTo(0.52, -0.016); hs2.lineTo(0.56, -0.03); hs2.quadraticCurveTo(0.6, -0.012, 0.64, 0); hs2.quadraticCurveTo(0.6, 0.012, 0.56, 0.03); hs2.lineTo(0.52, 0.016); hs2.lineTo(0, 0.026); hs2.lineTo(0, -0.026);
      [0.35, 1.62].forEach(function (y) { add(dg, ext(hs2, 0.005, 0.0015), drIronM, -0.565, y, dz + 0.028); for (var k = 0; k < 4; k++) add(dg, new THREE.SphereGeometry(0.0065, 8, 5).scale(1, 1, 0.5), drIronM, -0.5 + k * 0.15, y, dz + 0.034); add(dg, new THREE.CylinderGeometry(0.013, 0.013, 0.08, 12), drIronM, -0.572, y, dz + 0.02); add(dg, rbox(0.04, 0.03, 0.03, 0.004), drIronM, -0.595, y - 0.05, dz + 0.02); });
      var lk = new THREE.Group(); lk.position.set(0.38, 1.0, dz); dg.add(lk);
      add(lk, rbox(0.17, 0.12, 0.028, 0.004), drIronM, 0, 0, 0.014); for (var k = 0; k < 4; k++) add(lk, new THREE.SphereGeometry(0.005, 8, 5), brassM, (k % 2 ? 0.07 : -0.07), (k < 2 ? 0.045 : -0.045), 0.029);
      add(lk, lathe([[0, 0], [0.014, 0], [0.012, 0.012], [0.006, 0.02], [0.006, 0.03], [0.02, 0.036], [0.022, 0.05], [0.012, 0.062], [0, 0.064]], 24), brassM, -0.035, 0.012, 0.028, Math.PI / 2, 0, 0);
      add(lk, new THREE.CylinderGeometry(0.014, 0.014, 0.003, 20).rotateX(Math.PI / 2), brassM, 0.035, -0.02, 0.029); add(lk, new THREE.CylinderGeometry(0.0035, 0.0035, 0.05, 8).rotateX(Math.PI / 2), drIronM, 0.035, -0.02, 0.05); add(lk, new THREE.TorusGeometry(0.016, 0.0035, 8, 20), drIronM, 0.035, -0.02, 0.083); add(lk, new THREE.SphereGeometry(0.005, 8, 6), drIronM, 0.035, -0.02, 0.062);
      add(dg, rbox(0.03, 0.1, 0.035, 0.004), drIronM, 0.595, 1.0, dz + 0.02);
      add(dg, rbox(0.15, 0.04, 0.006, 0.002), drIronM, 0.38, 1.5, dz + 0.003 + 0.028 * 0); add(dg, new THREE.CylinderGeometry(0.007, 0.007, 0.2, 10).rotateZ(Math.PI / 2), drIronM, 0.43, 1.5, dz + 0.015); add(dg, new THREE.SphereGeometry(0.011, 10, 8), brassM, 0.38, 1.5, dz + 0.035); add(dg, new THREE.CylinderGeometry(0.003, 0.003, 0.02, 6).rotateX(Math.PI / 2), drIronM, 0.38, 1.5, dz + 0.024); add(dg, rbox(0.03, 0.05, 0.03, 0.004), drIronM, 0.54, 1.5, dz + 0.016);
      add(dg, new THREE.TorusGeometry(0.06, 0.0085, 6, 32, Math.PI * 1.4).rotateZ(Math.PI * 0.8), drIronM, 0, 2.56, 0.01); for (var k = 0; k < 6; k++) { var a = Math.PI * (0.85 + k * 0.26); add(dg, new THREE.SphereGeometry(0.004, 6, 4), brassM, Math.cos(a) * 0.06, 2.56 + Math.sin(a) * 0.06, 0.019); }
      var hr2 = new THREE.Group(); hr2.position.set(-1.16, 1.76, 0); dg.add(hr2); var hb = rbox(0.46, 0.085, 0.022, 0.006, 0.0008); mUV(hb, 1 / 0.6, 1 / 0.6, hr(), hr()); add(hr2, hb, oakM, 0, 0, 0.011);
      [-0.15, 0, 0.15].forEach(function (x) { var q = [[0, 0.015, 0.02], [0, 0.0, 0.06], [0, -0.03, 0.075], [0, -0.05, 0.06], [0, -0.04, 0.045]].map(function (p) { return new THREE.Vector3(x + p[0], p[1], p[2]); }); add(hr2, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 20, 0.0045, 6), drIronM, 0, 0, 0); add(hr2, new THREE.SphereGeometry(0.006, 8, 6), drIronM, x, -0.04, 0.045); add(hr2, new THREE.CylinderGeometry(0.009, 0.009, 0.004, 10).rotateX(Math.PI / 2), drIronM, x, 0.015, 0.024); });
      var hatM = std({ color: '#0e0b12', roughness: 1 }), hat = new THREE.Group(); hat.position.set(0, -0.06, 0.09); hat.rotation.set(Math.PI / 2 - 0.35, 0, 0.25); hr2.add(hat);
      var hg2 = lathe([[0.001, 0], [0.175, -0.004], [0.185, 0.004], [0.11, 0.012], [0.088, 0.03], [0.07, 0.12], [0.05, 0.2], [0.03, 0.26], [0.014, 0.3], [0.004, 0.32]], 40), hp2 = hg2.attributes.position; for (var i = 0; i < hp2.count; i++) { var y = hp2.getY(i); if (y > 0.2) hp2.setX(i, hp2.getX(i) + Math.pow((y - 0.2) / 0.12, 2) * 0.06); } hg2.computeVertexNormals(); add(hat, hg2, hatM, 0, 0, 0);
      add(hat, new THREE.CylinderGeometry(0.09, 0.087, 0.026, 40, 1, true), std({ color: '#3a2448', roughness: 0.6, side: THREE.DoubleSide }), 0, 0.026, 0); add(hat, rbox(0.03, 0.03, 0.006, 0.003), brassM, 0, 0.026, 0.09);

      // Fireplace
      var fpg = new THREE.Group(); fpg.position.set(IW, 0, -0.95); fpg.rotation.y = -Math.PI / 2; h.add(fpg);
      var FB = 1.5, FD = 0.5, fbs = new THREE.Shape(); fbs.moveTo(-FB / 2, 0); fbs.lineTo(FB / 2, 0); fbs.lineTo(FB / 2, CH); fbs.lineTo(-FB / 2, CH); fbs.lineTo(-FB / 2, 0);
      var fo = new THREE.Path(); fo.moveTo(-0.42, 0.18); fo.lineTo(0.42, 0.18); fo.lineTo(0.42, 0.72); fo.absarc(0, 0.72, 0.42, 0, Math.PI, false); fo.lineTo(-0.42, 0.18); fbs.holes.push(fo);
      var fface = new THREE.ShapeGeometry(fbs, 24); scaleUV(fface, 0.9); add(fpg, fface, brickM, 0, 0, FD, 0, 0, 0, true);
      [-1, 1].forEach(function (sd) { var sg = new THREE.PlaneGeometry(FD, CH); scaleUV(sg, FD * 0.9, CH * 0.9); add(fpg, sg, brickM, sd * FB / 2, CH / 2, FD / 2, 0, sd * Math.PI / 2, 0, true); });
      var fbox = new THREE.Group(); fbox.position.set(0, 0, FD); fpg.add(fbox);
      add(fbox, new THREE.PlaneGeometry(0.84, 1.2), fbT(0.84, 1.2, 0.9), 0, 0.75, -0.45, 0, 0, 0, true);
      var fsM = fbT(0.45, 1.2, 0.8); [-1, 1].forEach(function (sd) { add(fbox, new THREE.PlaneGeometry(0.45, 1.2), fsM, sd * 0.42, 0.75, -0.225, 0, -sd * Math.PI / 2, 0, true); });
      var ach = new THREE.CylinderGeometry(0.42, 0.42, 0.45, 24, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2); add(fbox, ach, fbT(1.32, 0.45, 0.95), 0, 0.72, -0.225, 0, 0, 0, true);
      var stC = cv(128, 256), stq = stC.getContext('2d'), stg = stq.createRadialGradient(64, 256, 10, 64, 256, 250); stg.addColorStop(0, 'rgba(10,8,6,.85)'); stg.addColorStop(0.5, 'rgba(20,16,12,.4)'); stg.addColorStop(1, 'rgba(30,24,20,0)'); stq.fillStyle = stg; stq.fillRect(0, 0, 128, 256);
      add(fpg, new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshBasicMaterial({ map: T(stC), transparent: true, depthWrite: false }), 0, 1.15, FD + 0.003, 0, 0, 0, true);
      add(fbox, new THREE.PlaneGeometry(0.84, 0.45), fbT(0.84, 0.45, 0.25, 1), 0, 0.18, -0.225, -Math.PI / 2, 0, 0, true);
      function slabT(tint, soot, ash) {
        var c = cv(512, 512), q = c.getContext('2d'), hc = cv(512, 512), hq = hc.getContext('2d'), rc = cv(512, 512), rq = rc.getContext('2d'), dir = hr() * Math.PI;
        q.fillStyle = tint; q.fillRect(0, 0, 512, 512); hq.fillStyle = '#808080'; hq.fillRect(0, 0, 512, 512); rq.fillStyle = '#c8c8c8'; rq.fillRect(0, 0, 512, 512);
        for (var k = 0; k < 120; k++) blob(q, hr() * 512, hr() * 512, 30 + hr() * 110, hr() < 0.5 ? '78,86,92' : hr() < 0.6 ? '8,10,12' : '60,70,58', 0.12);
        q.save(); hq.save(); [q, hq].forEach(function (x) { x.translate(256, 256); x.rotate(dir); x.translate(-400, -400); });
        for (var k = 0; k < 140; k++) { var y0 = hr() * 800, lt = hr() < 0.5, amp = 2 + hr() * 6, fr = 0.005 + hr() * 0.02, ph = hr() * 9; [[q, lt ? 'rgba(110,118,124,.10)' : 'rgba(0,0,0,.14)'], [hq, lt ? 'rgba(200,200,200,.1)' : 'rgba(40,40,40,.1)']].forEach(function (e) { var x = e[0]; x.strokeStyle = e[1]; x.lineWidth = 1 + hr() * 3; x.beginPath(); for (var s = 0; s <= 800; s += 8) x.lineTo(s, y0 + Math.sin(s * fr + ph) * amp + Math.sin(s * fr * 3.1 + ph) * amp * 0.3); x.stroke(); }); }
        q.restore(); hq.restore();
        for (var k = 0; k < 220; k++) { var cx = hr() * 512, cy = hr() * 512, rr2 = 4 + hr() * 26, up = hr() < 0.5, pts = []; for (var j = 0; j < 7; j++) { var a = j / 7 * 6.28 + hr() * 0.5; pts.push([cx + Math.cos(a) * rr2 * (0.5 + hr() * 0.6), cy + Math.sin(a) * rr2 * (0.3 + hr() * 0.4)]); }
          [[hq, up ? 'rgba(170,170,170,.5)' : 'rgba(70,70,70,.5)', 2], [q, up ? 'rgba(90,98,104,.16)' : 'rgba(10,12,14,.18)', 0]].forEach(function (e) { var x = e[0]; x.save(); x.fillStyle = e[1]; x.shadowColor = e[1]; x.shadowBlur = e[2]; x.beginPath(); pts.forEach(function (p) { x.lineTo(p[0], p[1]); }); x.fill(); x.restore(); }); }
        for (var k = 0; k < 1 + hr() * 3; k++) { var x = hr() * 512, y = hr() * 512, a = hr() * 6; q.strokeStyle = 'rgba(170,176,176,.2)'; hq.strokeStyle = 'rgba(150,150,150,.6)'; [q, hq].forEach(function (c2) { c2.lineWidth = 0.8 + hr(); c2.beginPath(); c2.moveTo(x, y); }); for (var j = 0; j < 30; j++) { a += (hr() - 0.5) * 0.6; x += Math.cos(a) * 10; y += Math.sin(a) * 10; q.lineTo(x, y); hq.lineTo(x, y); } q.stroke(); hq.stroke(); }
        for (var k = 0; k < 900; k++) { var x = hr() * 512, y = hr() * 512, t = hr(); q.fillStyle = t < 0.03 ? 'rgba(200,170,90,.8)' : t < 0.5 ? 'rgba(150,156,160,.35)' : 'rgba(0,0,0,.4)'; q.fillRect(x, y, 1 + (t < 0.03), 1 + (t < 0.03)); }
        for (var k = 0; k < 6; k++) blob(q, hr() * 512, hr() * 512, 8 + hr() * 30, '120,66,30', 0.22);
        for (var k = 0; k < 26; k++) { var e = hr() * 4 | 0, t = hr() * 512, x = e === 0 ? t : e === 1 ? t : e === 2 ? 0 : 512, y = e === 0 ? 0 : e === 1 ? 512 : t, cr = 4 + hr() * 14; blob(q, x, y, cr, '120,126,128', 0.5); blob(hq, x, y, cr, '20,20,20', 0.7); }
        var wg = rq.createRadialGradient(256, 140, 20, 256, 140, 300); wg.addColorStop(0, 'rgba(90,90,90,.35)'); wg.addColorStop(1, 'rgba(60,60,60,0)'); rq.fillStyle = wg; rq.fillRect(0, 0, 512, 512);
        if (soot) { var sg = q.createLinearGradient(0, 512, 0, 200); sg.addColorStop(0, 'rgba(4,3,2,' + soot + ')'); sg.addColorStop(1, 'rgba(4,3,2,0)'); q.fillStyle = sg; q.fillRect(0, 0, 512, 512); rq.fillStyle = 'rgba(230,230,230,' + soot * 0.6 + ')'; rq.fillRect(0, 360, 512, 152); }
        if (ash) for (var k = 0; k < 300; k++) { var x = 256 + (hr() - 0.5) * 460 * Math.sqrt(hr()), y = 512 - hr() * hr() * 300; q.fillStyle = 'rgba(' + (hr() < 0.75 ? '160,156,150' : '40,36,34') + ',' + (0.2 + hr() * 0.5) + ')'; q.beginPath(); q.arc(x, y, 0.5 + hr() * 1.4, 0, 6.3); q.fill(); }
        grain(q, 512, 512, 10); grain(hq, 512, 512, 14);
        return std({ map: T(c), normalMap: nmap(hc, 1.3), roughnessMap: T(rc), roughness: 1, envMap: env, envMapIntensity: 0.18 });
      }
      var pl2 = rbox(FB + 0.28, 0.052, 0.6, 0.006, 0.0008, 8); mUV(pl2, 1 / 0.9, 1 / 0.9); add(fpg, pl2, slabT('#24282a', 0, 0), 0, 0.026, FD + 0.3);
      [['#2a3034', 0.35, 0], ['#283034', 0.7, 1], ['#2c3032', 0.35, 0]].forEach(function (t, n) { var sl = rbox(0.597, 0.046, 0.616, 0.006, 0.0012, 12); mUV(sl, 1 / 0.6, 1 / 0.62, 0.5, 0.5); add(fpg, sl, slabT(t[0], t[1], t[2]), (n - 1) * 0.6, 0.077, FD + 0.3); });
      add(fpg, new THREE.BoxGeometry(FB + 0.28, 0.04, 0.6), std({ color: '#3a3632', roughness: 1 }), 0, 0.074, FD + 0.3, 0, 0, 0, true);
      var mt = rbox(FB + 0.36, 0.16, 0.26, 0.012, 0.004); mUV(mt, 1 / 1.4, 1 / 0.7, hr(), hr()); add(fpg, mt, oakM, 0, 1.38, FD + 0.1);
      [-1, 1].forEach(function (sd) { var cb = new THREE.Shape(); cb.moveTo(0, 0); cb.lineTo(0.16, 0); cb.quadraticCurveTo(0.16, -0.06, 0.08, -0.08); cb.quadraticCurveTo(0.02, -0.1, 0, -0.2); cb.lineTo(0, 0); var cbg = ext(cb, 0.08, 0.006); scaleUV(cbg, 2); add(fpg, cbg, oakM, sd * (FB / 2 - 0.08) - 0.04, 1.3, FD, 0, -Math.PI / 2, 0).position.x = sd * (FB / 2 - 0.12) + 0.04; });
      [[-0.55, 0.2], [0.55, 0.15]].forEach(function (c) { var x = c[0], z = FD + 0.12, H = c[1], b = 1.46 + 0.124;
        add(fpg, lathe([[0, 0], [0.048, 0], [0.05, 0.006], [0.044, 0.012], [0.03, 0.016], [0.026, 0.022], [0.012, 0.03], [0.01, 0.05], [0.018, 0.058], [0.01, 0.066], [0.009, 0.1], [0.014, 0.108], [0.03, 0.112], [0.032, 0.118], [0.02, 0.12], [0.02, 0.124], [0, 0.124]], 32), brassM, x, 1.46, z);
        add(fpg, lathe([[0, 0], [0.02, 0], [0.02, H - 0.006], [0.0185, H - 0.001], [0.014, H - 0.004], [0.005, H - 0.008], [0, H - 0.009]], 28), waxM, x, b, z);
        add(fpg, new THREE.CylinderGeometry(0.0012, 0.0014, 0.014, 6), std({ color: '#140e0a', roughness: 1 }), x, b + H - 0.003, z);
        for (var k = 0; k < 5; k++) { var a = hr() * 6.28, dl = 0.015 + hr() * 0.05, dx = Math.sin(a) * 0.0205, dz = Math.cos(a) * 0.0205; add(fpg, new THREE.CylinderGeometry(0.0032, 0.0028, dl, 8), waxM, x + dx, b + H - 0.004 - dl / 2, z + dz); add(fpg, new THREE.SphereGeometry(0.0034, 8, 6), waxM, x + dx, b + H - 0.004 - dl, z + dz); }
        add(fpg, new THREE.SphereGeometry(0.012, 12, 8).scale(1.4, 0.25, 1), waxM, x + 0.012, 1.46 + 0.118, z + 0.01);
        flame(fpg, x, b + H + 0.024, z, 0.06); hGlow(fpg, x, b + H + 0.024, z, 0.35, '#ffb060', 0.35); });
      var glM = std({ color: '#d8e4dc', transparent: true, opacity: 0.28, roughness: 0.04, metalness: 0.2, envMap: env, envMapIntensity: 1.6, depthWrite: false }), corkM = std({ color: '#8a6a46', roughness: 1 }), twM = std({ color: '#7a6448', roughness: 1 });
      var lbl = cv(256, 128), lq = lbl.getContext('2d'); lq.fillStyle = '#cdbb94'; lq.fillRect(0, 0, 256, 128); for (var k = 0; k < 30; k++) blob(lq, hr() * 256, hr() * 128, 8 + hr() * 30, hr() < 0.5 ? '120,90,50' : '240,226,190', 0.2);
      lq.strokeStyle = 'rgba(50,30,20,.8)'; lq.lineWidth = 2; lq.strokeRect(10, 10, 236, 108); lq.lineWidth = 1; lq.strokeRect(15, 15, 226, 98);
      for (var row = 0; row < 3; row++) { lq.lineWidth = row ? 1.2 : 2; lq.beginPath(); var x = 40 + hr() * 20, y = 42 + row * 26; lq.moveTo(x, y); while (x < (row ? 200 : 216)) { x += 3 + hr() * 4; lq.lineTo(x, y + (hr() - 0.5) * (row ? 7 : 11)); if (hr() < 0.08) { x += 8; lq.moveTo(x, y); } } lq.stroke(); }
      grain(lq, 256, 128, 14); var lblM = std({ map: T(lbl), roughness: 0.95 });
      function bottle(par, x, y, z, s, liq, seal) {
        var S = function (pts) { return pts.map(function (p) { return [p[0] * s, p[1] * s]; }); };
        add(par, lathe(S([[0.001, 0.003], [0.046, 0], [0.053, 0.006], [0.055, 0.02], [0.055, 0.068], [0.05, 0.088], [0.034, 0.104], [0.018, 0.116], [0.016, 0.15], [0.02, 0.153], [0.02, 0.16], [0.016, 0.163], [0, 0.163]]), 32), glM, x, y, z, 0, 0, 0, true).renderOrder = 4;
        add(par, lathe(S([[0.001, 0.006], [0.049, 0.006], [0.051, 0.014], [0.051, 0.056], [0, 0.056]]), 28), std({ color: liq, emissive: liq, emissiveIntensity: 0.12, roughness: 0.1, transparent: true, opacity: 0.82 }), x, y, z, 0, 0, 0, true);
        add(par, lathe(S([[0, 0.142], [0.0135, 0.142], [0.0155, 0.17], [0.017, 0.178], [0, 0.18]]), 14), corkM, x, y, z);
        add(par, lathe(S([[0, 0.186], [0.016, 0.184], [0.021, 0.176], [0.022, 0.162], [0.0195, 0.152], [0.017, 0.15]]), 20), std({ color: seal, roughness: 0.35, side: THREE.DoubleSide }), x, y, z);
        for (var k = 0; k < 3; k++) add(par, new THREE.TorusGeometry(0.0175 * s, 0.0014, 5, 20).rotateX(Math.PI / 2), twM, x, y + (0.126 + k * 0.0035) * s, z);
        add(par, new THREE.CylinderGeometry(0.0562 * s, 0.0562 * s, 0.036 * s, 24, 1, true, -0.75, 1.5), lblM, x, y + 0.042 * s, z);
      }
      bottle(fpg, -0.3, 1.46, FD + 0.1, 1, '#4a8a74', '#3a1a2e'); bottle(fpg, 0.32, 1.46, FD + 0.08, 1.25, '#8a4a70', '#1e2430');
      add(fpg, lathe([[0, 0], [0.046, 0], [0.048, 0.006], [0.04, 0.012], [0.024, 0.016], [0.018, 0.026], [0.022, 0.034], [0, 0.034]], 28), brassM, 0.05, 1.46, FD + 0.1);
      for (var k = 0; k < 3; k++) { var a = k / 3 * Math.PI * 2 + 0.5, cq = []; for (var j = 0; j <= 10; j++) { var ph = 2.75 - j / 10 * 0.95, rr2 = j ? 0.063 : 0.05; cq.push(new THREE.Vector3(Math.sin(ph) * Math.cos(a) * rr2, (j ? Math.cos(ph) * 0.063 : -0.05), Math.sin(ph) * Math.sin(a) * rr2)); } add(fpg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cq), 30, 0.0035, 6), brassM, 0.05, 1.565, FD + 0.1); var tp = cq[10]; add(fpg, new THREE.SphereGeometry(0.005, 8, 6), brassM, 0.05 + tp.x, 1.565 + tp.y, FD + 0.1 + tp.z); }
      add(fpg, new THREE.SphereGeometry(0.06, 40, 28), std({ color: '#e8eaff', transparent: true, opacity: 0.3, roughness: 0.02, metalness: 0.3, envMap: env, envMapIntensity: 1.8, depthWrite: false }), 0.05, 1.565, FD + 0.1).renderOrder = 4;
      var msC = cv(256, 128), ms2 = msC.getContext('2d'); for (var k = 0; k < 40; k++) blob(ms2, hr() * 256, 30 + hr() * 68, 10 + hr() * 30, hr() < 0.5 ? '200,180,255' : '140,120,220', 0.35);
      add(fpg, new THREE.SphereGeometry(0.046, 24, 16), new THREE.MeshBasicMaterial({ map: T(msC), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), 0.05, 1.565, FD + 0.1, 0, 0, 0, true).renderOrder = 3;
      [['#2a1830', 0.2, 0.036, 0.15, 0, 0], ['#1c2a22', 0.17, 0.03, 0.125, 0.036, 0.3]].forEach(function (bk) { var bg2 = new THREE.Group(); bg2.position.set(0.78, 1.46 + bk[4], FD + 0.1); bg2.rotation.y = bk[5] - 0.1; fpg.add(bg2); var cM = std({ color: bk[0], roughness: 0.7 }), w = bk[1], t = bk[2], d = bk[3];
        [0.002, t - 0.002].forEach(function (y) { var bd2 = rbox(w, 0.004, d, 0.0015); add(bg2, bd2, cM, 0, y, 0); }); var pg2 = rbox(w - 0.012, t - 0.008, d - 0.008, 0.002); mUV(pg2, 1, 6); add(bg2, pg2, std({ color: '#d6c8a8', roughness: 0.95 }), 0.004, t / 2, 0);
        add(bg2, new THREE.CylinderGeometry(t / 2, t / 2, d, 12, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2), cM, -w / 2, t / 2, 0); [-0.3, 0.3].forEach(function (f) { add(bg2, new THREE.CylinderGeometry(t / 2 + 0.0008, t / 2 + 0.0008, 0.004, 12, 1, true, Math.PI, Math.PI).rotateX(Math.PI / 2), brassM, -w / 2, t / 2, f * d); }); });
      add(fpg, lathe([[0, 0], [0.042, 0], [0.046, 0.006], [0.05, 0.04], [0.054, 0.058], [0.05, 0.064], [0.042, 0.062], [0.038, 0.04], [0.028, 0.026], [0, 0.024]], 32), std({ color: '#55524e', roughness: 0.85 }), -0.78, 1.46, FD + 0.1);
      add(fpg, new THREE.CylinderGeometry(0.009, 0.014, 0.12, 14), std({ color: '#5e5a56', roughness: 0.8 }), -0.765, 1.53, FD + 0.1, 0, 0, -0.45);
      hGlow(fpg, 0.05, 1.565, FD + 0.1, 0.16, '#c8b8ff', 0.4);
      var fire = new THREE.Group(); fire.position.set(0, 0.18, FD - 0.2); fpg.add(fire);
      [-1, 1].forEach(function (sd) { add(fire, new THREE.BoxGeometry(0.03, 0.03, 0.34), drIronM, sd * 0.2, 0.06, 0); add(fire, new THREE.CylinderGeometry(0.012, 0.016, 0.2, 8), drIronM, sd * 0.2, 0.1, 0.16); add(fire, new THREE.SphereGeometry(0.022, 10, 8), drIronM, sd * 0.2, 0.21, 0.16); });
      var bkW = woodC(256, 256, 1, [46, 36, 28], 61, false), barkM = std({ map: T(bkW[0]), color: '#7a6a5a', normalMap: nmap(bkW[1], 5), roughness: 1 }), cutM = std({ color: '#8a6a48', roughness: 0.9 }), endM = std({ color: '#2a1c12', roughness: 0.95, emissive: '#ff4a10', emissiveIntensity: 0.12 }), charM = std({ color: '#0e0a08', roughness: 1, emissive: '#ff4a10', emissiveIntensity: 0.35 }), logM = barkM.clone(); logM.color.set('#2a201a');
      var lbC = cv(256, 512), lb = lbC.getContext('2d'), lbH = cv(256, 512), lbh = lbH.getContext('2d'), lbE = cv(256, 512), le = lbE.getContext('2d');
      lb.fillStyle = '#1c1511'; lb.fillRect(0, 0, 256, 512); lbh.fillStyle = '#909090'; lbh.fillRect(0, 0, 256, 512); le.fillStyle = '#000'; le.fillRect(0, 0, 256, 512);
      for (var k = 0; k < 300; k++) { var x = hr() * 256, y = hr() * 512, pw = 4 + hr() * 9, ph = 20 + hr() * 70; lb.fillStyle = 'rgba(' + (hr() < 0.5 ? '74,60,48' : '40,32,26') + ',.45)'; lb.fillRect(x, y, pw, ph); lbh.fillStyle = 'rgba(230,230,230,.35)'; lbh.fillRect(x, y, pw, ph); }
      for (var k = 0; k < 90; k++) { var x = hr() * 256; lb.strokeStyle = 'rgba(4,2,1,.8)'; lbh.strokeStyle = '#202020'; [lb, lbh].forEach(function (c) { c.lineWidth = 1 + hr() * 2.5; c.beginPath(); var xx = x; for (var y = 0; y <= 512; y += 12) { xx += (hr() - 0.5) * 3; c.lineTo(xx, y); } c.stroke(); }); }
      for (var k = 0; k < 160; k++) { var x = hr() * 256, y = hr() * 512, gl = hr(); [[lb, 'rgba(0,0,0,.9)'], [lbh, '#181818'], [le, 'rgba(255,' + Math.round(70 + gl * 80) + ',20,' + (gl < 0.55 ? 0 : gl) + ')']].forEach(function (e) { var c = e[0]; c.strokeStyle = e[1]; c.lineWidth = 1 + hr() * 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (hr() - 0.5) * 18, y + (hr() - 0.5) * 8); c.stroke(); }); }
      grain(lb, 256, 512, 14);
      var ecC = cv(256, 256), ec = ecC.getContext('2d'), ecE = cv(256, 256), ee = ecE.getContext('2d'); ec.fillStyle = '#6a4a30'; ec.fillRect(0, 0, 256, 256); ee.fillStyle = '#000'; ee.fillRect(0, 0, 256, 256);
      for (var rr2 = 2; rr2 < 120; rr2 += 2 + hr() * 4) { ec.strokeStyle = 'rgba(' + (rr2 > 96 ? '190,150,100' : '50,30,16') + ',' + (0.25 + hr() * 0.35) + ')'; ec.lineWidth = 1 + hr(); ec.beginPath(); ec.ellipse(128 + rr2 * 0.04, 128, rr2, rr2 * 0.97, 0, 0, Math.PI * 2); ec.stroke(); }
      for (var k = 0; k < 7; k++) { var a = hr() * 6.28; ec.strokeStyle = 'rgba(20,10,4,.8)'; ec.lineWidth = 1.5; ec.beginPath(); ec.moveTo(128 + Math.cos(a) * 128, 128 + Math.sin(a) * 128); ec.lineTo(128 + Math.cos(a) * (60 - hr() * 50), 128 + Math.sin(a) * (60 - hr() * 50)); ec.stroke(); }
      var eg = ec.createRadialGradient(128, 128, 70, 128, 128, 128); eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(0.55, 'rgba(10,6,4,.25)'); eg.addColorStop(0.85, 'rgba(10,6,4,.8)'); eg.addColorStop(1, 'rgba(4,2,1,1)'); ec.fillStyle = eg; ec.fillRect(0, 0, 256, 256);
      var eg2 = ee.createRadialGradient(128, 128, 104, 128, 128, 128); eg2.addColorStop(0, 'rgba(0,0,0,0)'); eg2.addColorStop(0.6, 'rgba(255,110,30,.35)'); eg2.addColorStop(1, 'rgba(90,24,6,.15)'); ee.fillStyle = eg2; ee.fillRect(0, 0, 256, 256); grain(ec, 256, 256, 12);
      var lgB = std({ map: T(lbC), normalMap: nmap(lbH, 4), emissiveMap: T(lbE), emissive: '#ff5a18', emissiveIntensity: 1, roughness: 0.95 }), lgC = lgB.clone(); lgC.color.set('#6a6260'); lgC.emissiveIntensity = 1.8;
      var lgE = std({ map: T(ecC), emissiveMap: T(ecE), emissive: '#ff7a30', emissiveIntensity: 0.3, roughness: 0.95 });
      [[0, 0.075, -0.08, 0.08, 0, 0.075, 0.6, lgB], [0.02, 0.064, 0.075, -0.12, 0, 0.062, 0.54, lgB], [-0.03, 0.165, 0, 0.5, 0.12, 0.055, 0.5, lgC], [0.12, 0.16, 0.04, -0.7, -0.18, 0.04, 0.38, lgB]].forEach(function (lg) { var g2 = new THREE.CylinderGeometry(lg[5], lg[5] * 0.93, lg[6], 24, 8).rotateZ(Math.PI / 2), p2 = g2.attributes.position; for (var i = 0; i < p2.count; i++) { var a = Math.atan2(p2.getZ(i), p2.getY(i)), k2 = 1 + 0.05 * Math.sin(a * 3 + lg[0] * 40) + 0.03 * Math.sin(p2.getX(i) * 20 + a * 2); p2.setY(i, p2.getY(i) * k2); p2.setZ(i, p2.getZ(i) * k2); } rough(g2, 0.002); var lm = add(fire, g2, [lg[7], lgE, lgE], lg[0], lg[1], lg[2], 0, lg[3], lg[4]); lm.castShadow = true; });
      add(fire, new THREE.CircleGeometry(0.24, 20).rotateX(-Math.PI / 2).scale(1, 1, 0.6), std({ color: '#0a0606', emissive: '#c03008', emissiveIntensity: 0.6, roughness: 1 }), 0, 0.012, 0, 0, 0, 0, true);
      for (var k = 0; k < 7; k++) flame(fire, (k - 3) * 0.06 + (hr() - 0.5) * 0.03, 0.22 + hr() * 0.05, (hr() - 0.5) * 0.1, 0.26 + hr() * 0.14, true);
      hGlow(fire, 0, 0.25, 0.05, 0.8, '#ff8a3a', 0.22);
      var fireL = new THREE.PointLight('#ff9a50', 0, 9, 1.6); fireL.position.set(0, 0.45, 0.35); fireL.castShadow = true; fireL.shadow.mapSize.set(512, 512); fireL.shadow.bias = -0.004; fire.add(fireL); lights.push([fireL, 'fire']);
      var ts = new THREE.Group(); ts.position.set(1.04, 0, FD + 0.15); fpg.add(ts);
      function tbar(s, len, tw) { var g = new THREE.BoxGeometry(s, len, s, 1, Math.round(len * 160), 1), p = g.attributes.position; for (var i = 0; i < p.count; i++) { var y = p.getY(i), a = (y / len + 0.5) * tw, x = p.getX(i), z = p.getZ(i); p.setX(i, x * Math.cos(a) - z * Math.sin(a)); p.setZ(i, x * Math.sin(a) + z * Math.cos(a)); } g.computeVertexNormals(); return g; }
      add(ts, lathe([[0, 0], [0.105, 0], [0.11, 0.006], [0.104, 0.014], [0.07, 0.022], [0.03, 0.03], [0.022, 0.05], [0.016, 0.056], [0, 0.056]], 40), drIronM, 0, 0, 0);
      add(ts, tbar(0.014, 0.6, 18), drIronM, 0, 0.35, 0); [0.06, 0.64].forEach(function (y) { add(ts, lathe([[0, 0], [0.014, 0], [0.016, 0.006], [0.012, 0.014], [0, 0.014]], 16), drIronM, 0, y, 0); });
      add(ts, new THREE.TorusGeometry(0.038, 0.006, 8, 32), drIronM, 0, 0.73, 0); add(ts, lathe([[0, 0], [0.014, 0.004], [0.016, 0.018], [0.008, 0.032], [0, 0.036]], 20), brassM, 0, 0.765, 0);
      var tools = [];
      [0, 1, 2, 3].forEach(function (n) { var a = n * Math.PI / 2 + Math.PI / 4, hx = Math.cos(a) * 0.055, hz = Math.sin(a) * 0.055, tg = new THREE.Group(); add(ts, new THREE.CylinderGeometry(0.004, 0.004, 0.055, 6).rotateZ(Math.PI / 2), drIronM, hx / 2, 0.64, hz / 2, 0, -a, 0); add(ts, new THREE.TorusGeometry(0.008, 0.0028, 6, 12, Math.PI), drIronM, hx, 0.648, hz, 0, -a + Math.PI / 2, 0);
        tg.position.set(hx, 0.07, hz); tg.rotation.y = -a + Math.PI / 2; tg.rotation.z = 0.02; ts.add(tg); add(tg, tbar(0.008, 0.48, n % 2 ? 10 : 14), drIronM, 0, 0.36, 0);
        add(tg, lathe([[0, 0], [0.006, 0], [0.008, 0.008], [0.0065, 0.035], [0.0085, 0.046], [0.005, 0.054], [0, 0.056]], 20), brassM, 0, 0.6, 0); add(tg, new THREE.TorusGeometry(0.009, 0.0022, 6, 16), drIronM, 0, 0.664, 0, 0, Math.PI / 2, 0); tools.push(tg); });
      var T0 = tools[0]; add(T0, new THREE.ConeGeometry(0.005, 0.08, 6), drIronM, 0, 0.08, 0, Math.PI, 0, 0); add(T0, new THREE.CylinderGeometry(0.003, 0.004, 0.05, 6), drIronM, 0.018, 0.14, 0, 0, 0, -1.0);
      var T1 = tools[1]; add(T1, rbox(0.1, 0.11, 0.003, 0.001), drIronM, 0, 0.065, 0); [-1, 1].forEach(function (sd) { add(T1, rbox(0.003, 0.11, 0.022, 0.001), drIronM, sd * 0.05, 0.065, 0.011); }); add(T1, rbox(0.1, 0.003, 0.022, 0.001), drIronM, 0, 0.0105, 0.011);
      var T2 = tools[2]; add(T2, new THREE.CylinderGeometry(0.014, 0.012, 0.03, 14), brassM, 0, 0.12, 0); var brI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0012, 0.0008, 0.11, 3), std({ color: '#241a12', roughness: 1 }), 160), bo = new THREE.Object3D();
      for (var k = 0; k < 160; k++) { var a = hr() * 6.28, rr2 = Math.sqrt(hr()) * 0.012, sp = rr2 / 0.012 * 0.25; bo.position.set(Math.cos(a) * (rr2 + sp * 0.05), 0.055, Math.sin(a) * (rr2 + sp * 0.05)); bo.rotation.set(Math.sin(a) * sp, 0, -Math.cos(a) * sp); bo.updateMatrix(); brI.setMatrixAt(k, bo.matrix); } T2.add(brI);
      var T3 = tools[3]; T3.children[0].position.x = -0.006; add(T3, tbar(0.007, 0.48, 12), drIronM, 0.006, 0.36, 0); add(T3, new THREE.SphereGeometry(0.008, 10, 8), drIronM, 0, 0.58, 0);
      [-1, 1].forEach(function (sd) { var q = [new THREE.Vector3(sd * 0.006, 0.12, 0), new THREE.Vector3(sd * 0.016, 0.06, 0), new THREE.Vector3(sd * 0.022, 0.02, 0), new THREE.Vector3(sd * 0.012, 0.0, 0.0)]; add(T3, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 16, 0.003, 6), drIronM, 0, 0, 0); });
      var wkC = cv(64, 256), wk = wkC.getContext('2d'); wk.fillStyle = '#8a6a46'; wk.fillRect(0, 0, 64, 256); for (var k = 0; k < 60; k++) { wk.fillStyle = 'rgba(' + (hr() < 0.5 ? '50,34,20' : '190,160,110') + ',' + hr() * 0.4 + ')'; wk.fillRect(0, hr() * 256, 64, 1 + hr() * 4); } grain(wk, 64, 256, 20);
      var wkM = std({ map: T(wkC), normalMap: nmap(wkC, 2), roughness: 0.8 }), bsg = new THREE.Group(); bsg.position.set(-1.26, 0, FD + 0.15); fpg.add(bsg);
      var BR = function (y) { return 0.2 + y * 0.18; }, BH = 0.24;
      for (var k = 0; k < 32; k++) { var a = k / 32 * Math.PI * 2, q = [new THREE.Vector3(Math.cos(a) * 0.04, 0.012, Math.sin(a) * 0.04), new THREE.Vector3(Math.cos(a) * 0.19, 0.012, Math.sin(a) * 0.19), new THREE.Vector3(Math.cos(a) * BR(0.02), 0.03, Math.sin(a) * BR(0.02)), new THREE.Vector3(Math.cos(a) * BR(BH), BH + 0.004, Math.sin(a) * BR(BH))]; add(bsg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 24, 0.0042, 5), wkM, 0, 0, 0); }
      for (var row = 0; row < 25; row++) { var y = 0.018 + row * 0.0091, q = []; for (var j = 0; j < 256; j++) { var a = j / 256 * Math.PI * 2, rr2 = BR(y) + 0.0042 * Math.sin(a * 16 + row * Math.PI); q.push(new THREE.Vector3(Math.cos(a) * rr2, y + 0.001 * Math.sin(a * 3 + row), Math.sin(a) * rr2)); } var wm = wkM.clone(); wm.color.setScalar(0.82 + hr() * 0.3); add(bsg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q, true), 512, 0.0046, 5, true), wm, 0, 0, 0); }
      for (var k = 0; k < 14; k++) { var q = []; for (var j = 0; j < 64; j++) { var a = j / 64 * Math.PI * 2, rr2 = (k + 1) * 0.0135 + 0.003 * Math.sin(a * 16 + k * Math.PI); q.push(new THREE.Vector3(Math.cos(a) * rr2, 0.012, Math.sin(a) * rr2)); } add(bsg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q, true), 128, 0.0045, 4, true), wkM, 0, 0, 0); }
      var rim2 = []; for (var j = 0; j < 96; j++) { var a = j / 96 * Math.PI * 2; rim2.push(new THREE.Vector3(Math.cos(a) * BR(BH), BH + 0.008, Math.sin(a) * BR(BH))); } twist(rim2, 0.0075, wkM, bsg);
      [-1, 1].forEach(function (sd) { var q = []; for (var j = 0; j <= 16; j++) { var t = j / 16 * Math.PI; q.push(new THREE.Vector3(sd * (BR(BH) - 0.004), BH + 0.01 + Math.sin(t) * 0.06, -Math.cos(t) * 0.07)); } var hc2 = new THREE.CatmullRomCurve3(q); add(bsg, new THREE.TubeGeometry(hc2, 40, 0.008, 8), wkM, 0, 0, 0); var hw = []; for (var j = 0; j <= 300; j++) { var s = j / 300, p0 = hc2.getPointAt(s), a = s * 70 * Math.PI * 2; hw.push(p0.add(new THREE.Vector3(Math.cos(a) * 0.009, Math.sin(a) * 0.009 * 0, Math.sin(a) * 0.009).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0))); } add(bsg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hw), 600, 0.0022, 4), wkM, 0, 0, 0); });
      var ubC = cv(256, 512), ub = ubC.getContext('2d'), ubH = cv(256, 512), uh = ubH.getContext('2d'); ub.fillStyle = '#4a3a2c'; ub.fillRect(0, 0, 256, 512); uh.fillStyle = '#909090'; uh.fillRect(0, 0, 256, 512);
      for (var k = 0; k < 300; k++) { var x = hr() * 256, y = hr() * 512, pw = 4 + hr() * 9, ph = 20 + hr() * 70; ub.fillStyle = 'rgba(' + (hr() < 0.5 ? '110,92,72' : '50,40,30') + ',.45)'; ub.fillRect(x, y, pw, ph); uh.fillStyle = 'rgba(230,230,230,.35)'; uh.fillRect(x, y, pw, ph); }
      for (var k = 0; k < 90; k++) { var x = hr() * 256; [[ub, 'rgba(18,12,8,.75)'], [uh, '#202020']].forEach(function (e) { var c = e[0]; c.strokeStyle = e[1]; c.lineWidth = 1 + hr() * 2.5; c.beginPath(); var xx = x; for (var y = 0; y <= 512; y += 12) { xx += (hr() - 0.5) * 3; c.lineTo(xx, y); } c.stroke(); }); }
      for (var k = 0; k < 30; k++) blob(ub, hr() * 256, hr() * 512, 6 + hr() * 20, '90,100,60', 0.18); grain(ub, 256, 512, 14);
      var urC = cv(256, 256), ur = urC.getContext('2d'); ur.fillStyle = '#b08a5c'; ur.fillRect(0, 0, 256, 256); for (var rr2 = 2; rr2 < 124; rr2 += 2 + hr() * 4) { ur.strokeStyle = 'rgba(' + (rr2 > 104 ? '200,170,120' : '110,74,40') + ',' + (0.3 + hr() * 0.35) + ')'; ur.lineWidth = 1 + hr(); ur.beginPath(); ur.ellipse(128 + rr2 * 0.05, 128, rr2, rr2 * 0.96, 0, 0, Math.PI * 2); ur.stroke(); }
      for (var k = 0; k < 4; k++) { var a = hr() * 6.28; ur.strokeStyle = 'rgba(40,24,12,.8)'; ur.lineWidth = 1.5; ur.beginPath(); ur.moveTo(128 + Math.cos(a) * 128, 128 + Math.sin(a) * 128); ur.lineTo(128 + Math.cos(a) * 50, 128 + Math.sin(a) * 50); ur.stroke(); }
      ur.strokeStyle = '#3a2a1c'; ur.lineWidth = 10; ur.beginPath(); ur.arc(128, 128, 124, 0, 6.3); ur.stroke(); grain(ur, 256, 256, 14);
      var ubM = std({ map: T(ubC), normalMap: nmap(ubH, 4), roughness: 0.95 }), urM = std({ map: T(urC), normalMap: nmap(urC, 1.5), roughness: 0.9 });
      [[0, 0.068, -0.07, 0.15, 0, 0.05, 0.245], [0, 0.062, 0.065, -0.1, 0, 0.045, 0.265], [-0.01, 0.15, 0, 0.7, 0.18, 0.04, 0.33], [0.02, 0.19, 0.03, -0.4, -0.3, 0.038, 0.3], [-0.03, 0.24, -0.02, 1.4, 0.5, 0.035, 0.405], [0.02, 0.26, 0.02, 2.2, -0.55, 0.03, 0.405]].forEach(function (lg) { var g2 = new THREE.CylinderGeometry(lg[5], lg[5] * 1.06, lg[6], 22, 6).rotateZ(Math.PI / 2), p2 = g2.attributes.position; for (var i = 0; i < p2.count; i++) { var a = Math.atan2(p2.getZ(i), p2.getY(i)), k2 = 1 + 0.05 * Math.sin(a * 3 + lg[3] * 9); p2.setY(i, p2.getY(i) * k2); p2.setZ(i, p2.getZ(i) * k2); } rough(g2, 0.0015); var lm = add(bsg, g2, [ubM, urM, urM], lg[0], lg[1], lg[2], 0, lg[3], lg[4]); lm.castShadow = true; });
      var spl = new THREE.CylinderGeometry(0.05, 0.05, 0.26, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2); add(bsg, spl, [ubM, urM, urM], 0.0, 0.31, 0.03, -1.2, 2.6, 0.2); add(bsg, new THREE.PlaneGeometry(0.26, 0.1).rotateX(-Math.PI / 2), std({ map: T(wkC), color: '#c8a070', roughness: 0.9, side: THREE.DoubleSide }), 0.0, 0.31, 0.03, -1.2, 2.6, 0.2);
      for (var k = 0; k < 7; k++) add(bsg, new THREE.CylinderGeometry(0.006, 0.008, 0.3 + hr() * 0.06, 6), ubM, -0.12 + (hr() - 0.5) * 0.05, 0.18, -0.06 + (hr() - 0.5) * 0.08, (hr() - 0.5) * 0.4, 0, -0.25 - hr() * 0.2);
      var mbC = cv(512, 512), mb = mbC.getContext('2d'); mb.fillStyle = '#1c1a1a'; mb.fillRect(0, 0, 512, 512); for (var i = 0; i < 90; i++) blob(mb, hr() * 512, hr() * 512, 20 + hr() * 70, hr() < 0.5 ? '60,56,58' : '6,5,6', 0.3);
      for (var i = 0; i < 26; i++) { var x = hr() * 512, y = hr() * 512, a = hr() * 6; mb.strokeStyle = 'rgba(200,196,190,' + (0.08 + hr() * 0.25) + ')'; mb.lineWidth = 0.6 + hr() * 1.6; mb.beginPath(); mb.moveTo(x, y); for (var j = 0; j < 14; j++) { a += (hr() - 0.5) * 0.9; x += Math.cos(a) * 14; y += Math.sin(a) * 14; mb.lineTo(x, y); } mb.stroke(); }
      grain(mb, 512, 512, 8); var marM = std({ map: T(mbC), roughness: 0.28, envMap: env, envMapIntensity: 0.6 });
      var su = new THREE.Shape(); su.moveTo(-0.55, 0.1); su.lineTo(-0.42, 0.1); su.lineTo(-0.42, 0.72); su.absarc(0, 0.72, 0.42, Math.PI, 0, true); su.lineTo(0.42, 0.1); su.lineTo(0.55, 0.1); su.lineTo(0.55, 0.72); su.absarc(0, 0.72, 0.55, 0, Math.PI, false); su.lineTo(-0.55, 0.1);
      var sug = ext(su, 0.035, 0.008, 40); scaleUV(sug, 1.2); add(fpg, sug, marM, 0, 0, FD);
      [[0.43, 0.004], [0.535, 0.006]].forEach(function (b) { var q = []; for (var k = 0; k <= 48; k++) { var a = Math.PI - k / 48 * Math.PI; q.push(new THREE.Vector3(Math.cos(a) * b[0], 0.72 + Math.sin(a) * b[0], 0)); } q.unshift(new THREE.Vector3(-b[0], 0.12, 0)); q.push(new THREE.Vector3(b[0], 0.12, 0)); add(fpg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q), 160, b[1], 6), b[1] < 0.005 ? brassM : marM, 0, 0, FD + 0.045); });
      var ks = new THREE.Shape(); ks.moveTo(-0.055, 1.1); ks.lineTo(0.055, 1.1); ks.lineTo(0.08, 1.295); ks.lineTo(-0.08, 1.295); ks.lineTo(-0.055, 1.1); var ksg = ext(ks, 0.06, 0.006); scaleUV(ksg, 1.2); add(fpg, ksg, marM, 0, 0, FD);
      function starS(ro, ri, n) { var p = []; for (var k = 0; k < n * 2; k++) { var a = k * Math.PI / n + Math.PI / 2, r2 = k % 2 ? ri : ro; p.push(new THREE.Vector2(Math.cos(a) * r2, Math.sin(a) * r2)); } return new THREE.Shape(p); }
      var ksS = starS(0.026, 0.01, 4); add(fpg, ext(ksS, 0.006, 0.002), brassM, 0, 1.2, FD + 0.068, 0, 0, Math.PI);
      [-1, 1].forEach(function (sd) { var pl = rbox(0.15, 0.1, 0.06, 0.006); mUV(pl, 4, 3); add(fpg, pl, marM, sd * 0.485, 0.15, FD + 0.03); });
      var fkC = cv(512, 512), fc = fkC.getContext('2d'), fkH = cv(512, 512), fk = fkH.getContext('2d'); fc.fillStyle = '#171513'; fc.fillRect(0, 0, 512, 512); fk.fillStyle = '#606060'; fk.fillRect(0, 0, 512, 512);
      for (var k = 0; k < 1600; k++) { var x = hr() * 512, y = hr() * 512, pr = 0.6 + hr() * 2.2; fk.fillStyle = 'rgba(30,30,30,.7)'; fk.beginPath(); fk.arc(x, y, pr, 0, 6.3); fk.fill(); fc.fillStyle = 'rgba(0,0,0,.35)'; fc.beginPath(); fc.arc(x, y, pr, 0, 6.3); fc.fill(); }
      for (var k = 0; k < 50; k++) blob(fc, hr() * 512, hr() * 512, 20 + hr() * 70, hr() < 0.45 ? '96,50,24' : '0,0,0', 0.22);
      function rel(draw) { [[fk, '#d0d0d0', 4], [fc, '#3a3430', 0]].forEach(function (e) { var c = e[0]; c.save(); c.fillStyle = c.strokeStyle = e[1]; c.shadowColor = e[1]; c.shadowBlur = e[2]; draw(c); c.restore(); }); }
      rel(function (c) { c.lineWidth = 12; c.beginPath(); c.moveTo(26, 500); c.lineTo(26, 256); c.arc(256, 256, 230, Math.PI, 0); c.lineTo(486, 500); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(52, 500); c.lineTo(52, 256); c.arc(256, 256, 204, Math.PI, 0); c.lineTo(460, 500); c.stroke(); for (var k = 0; k <= 30; k++) { var t = Math.PI + k / 30 * Math.PI; c.beginPath(); c.arc(256 + Math.cos(t) * 217, 256 + Math.sin(t) * 217, 3.5, 0, 6.3); c.fill(); } });
      rel(function (c) { c.save(); c.beginPath(); c.arc(240, 290, 88, 0, 6.3); c.clip(); c.beginPath(); c.rect(140, 190, 200, 200); c.arc(276, 262, 76, 0, 6.3, true); c.fill('evenodd'); c.restore(); qpath(c, 322, 330, 26, 10, 5); c.fill(); [[140, 150], [372, 150], [256, 108], [120, 410], [392, 410], [256, 440]].forEach(function (p, n) { qpath(c, p[0], p[1], n === 2 ? 18 : 12, n === 2 ? 5 : 4, 4); c.fill(); }); });
      grain(fc, 512, 512, 10); grain(fk, 512, 512, 30);
      var fbs2 = new THREE.Shape(); archPath(fbs2, 0, 0.6, 0.6); var fbg = ext(fbs2, 0.015, 0.004, 24), fuv = fbg.attributes.uv, fpp = fbg.attributes.position; for (var i = 0; i < fuv.count; i++) fuv.setXY(i, fpp.getX(i) / 0.6 + 0.5, fpp.getY(i) / 0.6);
      add(fbox, fbg, std({ map: T(fkC), normalMap: nmap(fkH, 5), metalness: 0.45, roughness: 0.72, envMap: env, envMapIntensity: 0.25 }), 0, 0.18, -0.445, 0, 0, 0, true);
      var emM = std({ color: '#140a06', emissive: '#e0400a', emissiveIntensity: 0.6, roughness: 1 }), emb2 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.012), emM, 70), eo = new THREE.Object3D();
      for (var k = 0; k < 70; k++) { var a = hr() * 6.28, rr2 = Math.sqrt(hr()); eo.position.set(Math.cos(a) * rr2 * 0.26, 0.008, Math.sin(a) * rr2 * 0.13); eo.rotation.set(hr() * 3, hr() * 3, 0); eo.scale.setScalar(0.5 + hr() * 1.1); eo.updateMatrix(); emb2.setMatrixAt(k, eo.matrix); } fire.add(emb2);
      for (var k = 0; k < 7; k++) add(fire, new THREE.CylinderGeometry(0.007, 0.007, 0.15, 8), drIronM, -0.21 + k * 0.07, 0.08, 0.16);
      add(fire, new THREE.CylinderGeometry(0.009, 0.009, 0.46, 8).rotateZ(Math.PI / 2), drIronM, 0, 0.155, 0.16); add(fire, new THREE.CylinderGeometry(0.009, 0.009, 0.46, 8).rotateZ(Math.PI / 2), drIronM, 0, 0.03, 0.16);
      var fdr = new THREE.Group(); fdr.position.set(0, 0.1, FD + 0.56); fpg.add(fdr);
      [[-0.7, 0], [0.7, 0], [-0.7, -0.44], [0.7, -0.44]].forEach(function (c, n) { if (n > 1) return; add(fdr, new THREE.BoxGeometry(0.012, 0.012, 0.46), drIronM, c[0], 0.1, -0.22); add(fdr, new THREE.BoxGeometry(0.008, 0.016, 0.46), drIronM, c[0], 0.008, -0.22); for (var z = -0.06; z > -0.44; z -= 0.07) add(fdr, new THREE.CylinderGeometry(0.004, 0.004, 0.09, 6), drIronM, c[0], 0.055, z); add(fdr, new THREE.SphereGeometry(0.018, 14, 10), brassM, c[0], 0.115, 0); });
      add(fdr, new THREE.CylinderGeometry(0.01, 0.01, 1.4, 10).rotateZ(Math.PI / 2), drIronM, 0, 0.1, 0); add(fdr, new THREE.BoxGeometry(1.4, 0.016, 0.012), drIronM, 0, 0.008, 0);
      for (var x = -0.65; x < 0.66; x += 0.05) { add(fdr, new THREE.CylinderGeometry(0.0035, 0.0035, 0.09, 6), drIronM, x, 0.055, 0); if (Math.abs(x) < 0.6 && Math.round(x * 20) % 3 === 0) add(fdr, new THREE.SphereGeometry(0.008, 8, 6), brassM, x, 0.055, 0); }
      var mrr = new THREE.Group(); mrr.position.set(0, 1.66, FD + 0.01); fpg.add(mrr); var fpBk = std({ color: '#121012', roughness: 0.38, envMap: env, envMapIntensity: 0.45 });
      function arcP(p, w, yb, yt) { p.moveTo(-w / 2, yb); p.lineTo(w / 2, yb); p.lineTo(w / 2, yt - w / 2); p.absarc(0, yt - w / 2, w / 2, 0, Math.PI, false); p.lineTo(-w / 2, yb); return p; }
      var mfS = arcP(new THREE.Shape(), 0.8, 0, 1.0); mfS.holes.push(arcP(new THREE.Path(), 0.64, 0.07, 0.93)); var mfg = ext(mfS, 0.035, 0.01, 40); scaleUV(mfg, 2); add(mrr, mfg, fpBk, 0, 0, 0);
      add(mrr, new THREE.ShapeGeometry(arcP(new THREE.Shape(), 0.66, 0.06, 0.94), 32), std({ color: '#18181e', metalness: 1, roughness: 0.14, envMap: env, envMapIntensity: 0.8 }), 0, 0, 0.012, 0, 0, 0, true);
      var bq = arcP(new THREE.Path(), 0.65, 0.065, 0.935).getSpacedPoints(120).slice(0, 120).map(function (p) { return new THREE.Vector3(p.x, p.y, 0.047); }); add(mrr, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bq, true), 300, 0.005, 6, true), brassM, 0, 0, 0);
      var fS = starS(0.06, 0.018, 8); add(mrr, ext(fS, 0.01, 0.003), brassM, 0, 0.98, 0.02); add(mrr, new THREE.SphereGeometry(0.018, 14, 10), brassM, 0, 0.98, 0.04);
      var mo = rbox(FB + 0.24, 0.035, 0.2, 0.006, 0.002); mUV(mo, 1 / 1.4, 1 / 0.7); add(fpg, mo, oakM, 0, 1.2825, FD + 0.08); add(fpg, new THREE.CylinderGeometry(0.011, 0.011, FB + 0.22, 12).rotateZ(Math.PI / 2), oakM, 0, 1.266, FD + 0.18);
      var stemM = std({ color: '#5a5440', roughness: 1 }), stI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.17, 4), stemM, 120), hdI = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 4), std({ color: '#ffffff', roughness: 1 }), 120), ni = 0;
      [-0.44, -0.25, 0.25, 0.44, -0.62].forEach(function (bx, b) { var lav = b % 2 === 0, hc = new THREE.Color(lav ? '#4e3e6e' : '#56604a'), top = 1.25; add(fpg, new THREE.CylinderGeometry(0.0012, 0.0012, 0.05, 4), stemM, bx, 1.275, FD + 0.235); add(fpg, new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10), std({ color: '#6a5034', roughness: 1 }), bx, top - 0.01, FD + 0.235);
        for (var k = 0; k < 24; k++) { var a = hr() * 6.28, sp = 0.08 + hr() * 0.14; eo.position.set(bx + Math.cos(a) * sp * 0.04, top - 0.09, FD + 0.235 + Math.sin(a) * sp * 0.04); eo.rotation.set(Math.sin(a) * sp, 0, -Math.cos(a) * sp); eo.scale.set(1, 1, 1); eo.updateMatrix(); stI.setMatrixAt(ni, eo.matrix); var hp = new THREE.Vector3(0, -0.085, 0).applyEuler(eo.rotation).add(eo.position); eo.position.copy(hp); eo.scale.set(lav ? 0.0035 : 0.006, lav ? 0.018 : 0.01, lav ? 0.0035 : 0.004); eo.updateMatrix(); hdI.setMatrixAt(ni, eo.matrix); hdI.setColorAt(ni, hc.clone().multiplyScalar(0.8 + hr() * 0.4)); ni++; } });
      stI.count = hdI.count = ni; stI.castShadow = hdI.castShadow = true; fpg.add(stI, hdI);
      solid(IW - FD - 0.65, IW, -0.95 - FB / 2 - 0.4, -0.95 + FB / 2 + 0.2);

      // Bed
      var ebW = woodC(512, 512, 2, [30, 28, 28], 71, false, '0,0,0', '150,140,130'), ebM = std({ map: T(ebW[0]), normalMap: nmap(ebW[1], 1.2), roughness: 0.38, envMap: env, envMapIntensity: 0.45 });
      var giltM = std({ color: '#a8844a', metalness: 1, roughness: 0.38, envMap: env });
      var bd = new THREE.Group(); bd.position.set(-0.85, 0, -ID); h.add(bd);
      var BW = 1.7, BL = 2.15, MT = 0.66, TQ = MT + 0.03, pstM = upright(ebM);
      var vl = fabricC('#3a2346', 53), valM = new THREE.MeshPhysicalMaterial({ map: T(vl[0]), normalMap: nmap(vl[1], 2), roughness: 0.9, sheen: new THREE.Color('#3a2648'), side: THREE.DoubleSide });
      function wob(a, b, k) { return Math.sin(a * 1.7 + k) * Math.sin(b * 2.3 - k * 0.7) + 0.5 * Math.sin(a * 4.1 + b * 3.3 + k * 1.9) + 0.25 * Math.sin(a * 9.7 - b * 7.9 + k); }
      var ropeM = std({ color: '#b08a48', metalness: 0.7, roughness: 0.45, envMap: env }), sheetM = linenM.clone(); sheetM.side = THREE.DoubleSide;
      var frC = cv(256, 64), fq = frC.getContext('2d'); fq.fillStyle = '#c9a25a'; fq.fillRect(0, 0, 256, 10);
      for (var x = 0; x < 256; x += 2) { fq.fillStyle = hr() < 0.5 ? '#c9a25a' : '#8a6a30'; fq.fillRect(x, 10, 1.2, 48 + hr() * 4); }
      var frgM = std({ map: T(frC), alphaTest: 0.4, transparent: true, metalness: 0.4, roughness: 0.55, side: THREE.DoubleSide });
      var threadM = std({ color: '#8a70b0', roughness: 0.6 });
      function bb(w, ht, d, r, x, y, z, m) { var g = rbox(w, ht, d, r, 0.0005); mUV(g, 1 / 0.6, 1 / 0.6, hr(), hr()); return add(bd, g, m || (ht > w && ht > d ? pstM : ebM), x, y, z); }
      function bfield(x, y, w, ht, z) { bb(w, ht, 0.014, 0.012, x, y, z + 0.007); [[x, y + ht / 2 + 0.006, w + 0.024, 0.012], [x, y - ht / 2 - 0.006, w + 0.024, 0.012], [x - w / 2 - 0.006, y, 0.012, ht], [x + w / 2 + 0.006, y, 0.012, ht]].forEach(function (q) { bb(q[2], q[3], 0.012, 0.005, q[0], q[1], z + 0.008); }); [[x, y + ht / 2 - 0.035, w - 0.07, 0.004], [x, y - ht / 2 + 0.035, w - 0.07, 0.004], [x - w / 2 + 0.035, y, 0.004, ht - 0.07], [x + w / 2 - 0.035, y, 0.004, ht - 0.07]].forEach(function (q) { add(bd, new THREE.BoxGeometry(q[2], q[3], 0.002), giltM, q[0], q[1], z + 0.0155, 0, 0, 0, true); }); }
      function rosette(x, y, z, s) { add(bd, new THREE.SphereGeometry(0.014 * s, 14, 10).scale(1, 1, 0.6), ebM, x, y, z + 0.004); for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; add(bd, new THREE.SphereGeometry(0.012 * s, 10, 8).scale(1.5, 0.7, 0.45), ebM, x + Math.cos(a) * 0.022 * s, y + Math.sin(a) * 0.022 * s, z + 0.001, 0, 0, a); } add(bd, new THREE.TorusGeometry(0.04 * s, 0.0024, 6, 32), giltM, x, y, z + 0.001); }
      var pg = lathe([[0.001, 0.5], [0.044, 0.5], [0.044, 0.515], [0.036, 0.53], [0.04, 0.55], [0.03, 0.58], [0.034, 0.62], [0.05, 0.72], [0.052, 0.78], [0.045, 0.86], [0.03, 0.93], [0.026, 0.96], [0.034, 0.98], [0.034, 1.0], [0.026, 1.02], [0.026, 1.06], [0.0259, 1.08], [0.0245, 1.3], [0.0232, 1.55], [0.0221, 1.76], [0.022, 1.78], [0.03, 1.83], [0.03, 1.85], [0.024, 1.87], [0.032, 1.9], [0.036, 1.94], [0.001, 1.94]], 48), pp = pg.attributes.position;
      for (var i = 0; i < pp.count; i++) { var y = pp.getY(i); if (y > 1.07 && y < 1.77) { var a = Math.atan2(pp.getZ(i), pp.getX(i)), k = 1 + 0.08 * (Math.abs(Math.cos(a * 6)) - 0.6); pp.setX(i, pp.getX(i) * k); pp.setZ(i, pp.getZ(i) * k); } }
      pg.computeVertexNormals(); scaleUV(pg, 2, 3);
      [[-1, 0.05], [1, 0.05], [-1, BL], [1, BL]].forEach(function (c) {
        var px = c[0] * BW / 2, pz = c[1], zo = pz > 1 ? 1 : -1;
        add(bd, lathe([[0.001, 0], [0.03, 0], [0.045, 0.02], [0.047, 0.04], [0.04, 0.065], [0.045, 0.08], [0.001, 0.08]], 32), pstM, px, 0, pz);
        bb(0.09, 0.42, 0.09, 0.008, px, 0.29, pz); add(bd, pg, pstM, px, 0, pz);
        bb(0.075, 0.08, 0.075, 0.006, px, 1.98, pz);
        add(bd, lathe([[0.001, 0], [0.03, 0], [0.03, 0.01], [0.02, 0.02], [0.03, 0.05], [0.028, 0.08], [0.012, 0.1], [0.016, 0.11], [0.006, 0.13], [0.001, 0.14]], 32), pstM, px, 2.06, pz);
        add(bd, new THREE.SphereGeometry(0.009, 12, 8), brassM, px, 2.205, pz);
        add(bd, new THREE.CylinderGeometry(0.018, 0.018, 0.004, 20).rotateZ(Math.PI / 2).scale(1, 1.4, 1), brassM, px + c[0] * 0.046, 0.35, pz);
        add(bd, new THREE.CylinderGeometry(0.018, 0.018, 0.004, 20).rotateX(Math.PI / 2).scale(1, 1.4, 1), brassM, px, 0.35, pz + zo * 0.046);
      });
      [-1, 1].forEach(function (sx) {
        bb(0.05, 0.2, BL - 0.14, 0.006, sx * BW / 2, 0.35, (BL + 0.05) / 2);
        add(bd, new THREE.CylinderGeometry(0.012, 0.012, BL - 0.14, 10).rotateX(Math.PI / 2), ebM, sx * (BW / 2 + 0.014), 0.448, (BL + 0.05) / 2);
        add(bd, new THREE.CylinderGeometry(0.007, 0.007, BL - 0.14, 8).rotateX(Math.PI / 2), ebM, sx * (BW / 2 + 0.024), 0.258, (BL + 0.05) / 2);
        add(bd, new THREE.BoxGeometry(0.002, 0.004, BL - 0.2), giltM, sx * (BW / 2 + 0.026), 0.3, (BL + 0.05) / 2, 0, 0, 0, true);
      });
      bb(BW - 0.09, 0.21, 0.05, 0.006, 0, 0.345, BL); add(bd, new THREE.CylinderGeometry(0.016, 0.016, BW - 0.09, 12).rotateZ(Math.PI / 2), ebM, 0, 0.455, BL);
      [-0.52, 0, 0.52].forEach(function (cx) { bfield(cx, 0.34, cx ? 0.4 : 0.44, 0.12, BL + 0.025); });
      bb(BW - 0.09, 0.98, 0.03, 0.004, 0, 0.94, 0.05);
      [-1, 1].forEach(function (sx) { bb(0.06, 0.92, 0.02, 0.004, sx * 0.775, 0.94, 0.075); bb(0.05, 0.815, 0.02, 0.004, sx * 0.27, 0.947, 0.075); });
      bb(1.5, 0.08, 0.02, 0.004, 0, 0.5, 0.075); bb(BW - 0.07, 0.07, 0.035, 0.006, 0, 1.39, 0.065);
      bfield(-0.52, 0.947, 0.4, 0.74, 0.075); bfield(0, 0.947, 0.44, 0.74, 0.075); bfield(0.52, 0.947, 0.4, 0.74, 0.075);
      var hdn = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.016, 0.012), ebM, 60), hdm = new THREE.Object3D(), nh = 0;
      for (var x = -0.735; x <= 0.735 && nh < 60; x += 0.028) { hdm.position.set(x, 1.347, 0.086); hdm.updateMatrix(); hdn.setMatrixAt(nh++, hdm.matrix); }
      hdn.count = nh; hdn.castShadow = true; bd.add(hdn);
      [[-0.52, 0.4], [0, 0.44], [0.52, 0.4]].forEach(function (f) { [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { add(bd, new THREE.SphereGeometry(0.007, 10, 8).scale(1, 1, 0.5), brassM, f[0] + a * (f[1] / 2 + 0.006), 0.947 + b * 0.376, 0.091); }); }); });
      [[-1, 0.05], [1, 0.05], [-1, BL], [1, BL]].forEach(function (c) { [[0.55, 0.041], [0.99, 0.035], [1.845, 0.031]].forEach(function (rg) { add(bd, new THREE.TorusGeometry(rg[1], 0.0028, 6, 32).rotateX(Math.PI / 2), giltM, c[0] * BW / 2, rg[0], c[1]); }); });
      var cr = new THREE.Shape(); cr.moveTo(-0.805, 0); cr.lineTo(0.805, 0); cr.lineTo(0.805, 0.06); cr.quadraticCurveTo(0.6, 0.06, 0.45, 0.12); cr.quadraticCurveTo(0.25, 0.22, 0, 0.24); cr.quadraticCurveTo(-0.25, 0.22, -0.45, 0.12); cr.quadraticCurveTo(-0.6, 0.06, -0.805, 0.06); cr.lineTo(-0.805, 0);
      var crg = ext(cr, 0.04, 0.003, 24); scaleUV(crg, 1.2); add(bd, crg, ebM, 0, 1.425, 0.03);
      var ctp = cr.getPoints(24).filter(function (p) { return p.y > 0.03; }).sort(function (a, b) { return a.x - b.x; });
      add(bd, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ctp.map(function (p) { return new THREE.Vector3(p.x, 1.43 + p.y, 0.05); })), 80, 0.013, 8, false), ebM, 0, 0, 0);
      add(bd, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ctp.filter(function (p) { return Math.abs(p.x) < 0.76; }).map(function (p) { return new THREE.Vector3(p.x, 1.425 + p.y - 0.035, 0.0735); })), 80, 0.0018, 5, false), giltM, 0, 0, 0, 0, 0, 0, true);
      rosette(0, 1.425 + 0.13, 0.072, 1.3);
      [0.05, BL].forEach(function (z) { bb(BW - 0.075, 0.07, 0.05, 0.006, 0, 1.98, z); });
      [-1, 1].forEach(function (sx) { bb(0.05, 0.07, BL - 0.125, 0.006, sx * BW / 2, 1.98, (BL + 0.05) / 2); });
      [[0.025, 2.03, 0.12], [0.02, 2.0525, 0.09]].forEach(function (c) { [0.05, BL].forEach(function (z) { bb(BW + c[2], c[0], c[2], 0.006, 0, c[1], z); }); [-1, 1].forEach(function (sx) { bb(c[2], c[0], BL - 0.05 + c[2], 0.006, sx * BW / 2, c[1], (BL + 0.05) / 2); }); });
      add(bd, new THREE.CylinderGeometry(0.012, 0.012, BW + 0.12, 10).rotateZ(Math.PI / 2), ebM, 0, 2.018, BL + 0.06);
      [-1, 1].forEach(function (sx) { add(bd, new THREE.CylinderGeometry(0.012, 0.012, BL + 0.07, 10).rotateX(Math.PI / 2), ebM, sx * (BW / 2 + 0.06), 2.018, (BL + 0.05) / 2); });
      function valG(len, ht) { var g = new THREE.PlaneGeometry(len, ht, Math.ceil(len * 90), 6), p = g.attributes.position; for (var i = 0; i < p.count; i++) { var x = p.getX(i), t = 0.5 - p.getY(i) / ht; p.setZ(i, (0.011 + 0.004 * Math.sin(x * 3.3)) * Math.sin(x * Math.PI * 2 / 0.1 + 0.5 * Math.sin(x * 7.3)) * (0.8 + 0.3 * t) + 0.003 * wob(x * 5, t * 3, 2)); p.setY(i, p.getY(i) - (t > 0.5 ? 0.004 * Math.sin(x * 23) * (t - 0.5) * 2 : 0)); } g.computeVertexNormals(); scaleUV(g, len * 2, ht * 2); return g; }
      [[0, BL + 0.07, BW + 0.14, 0], [-(BW / 2 + 0.07), (BL + 0.09) / 2, BL + 0.05, -Math.PI / 2], [BW / 2 + 0.07, (BL + 0.09) / 2, BL + 0.05, Math.PI / 2]].forEach(function (v) {
        add(bd, valG(v[2], 0.22), valM, v[0], 1.93, v[1], 0, v[3], 0); add(bd, scaleUV(valG(v[2], 0.07), 2.5, 1), frgM, v[0], 1.785, v[1], 0, v[3], 0, true);
        for (var t = -v[2] / 2 + 0.15; t < v[2] / 2 - 0.1; t += 0.3) { var tx = v[0] + Math.cos(v[3]) * t + Math.sin(v[3]) * 0.016, tz = v[1] - Math.sin(v[3]) * t + Math.cos(v[3]) * 0.016; add(bd, lathe([[0.001, 0], [0.012, 0.004], [0.014, 0.016], [0.008, 0.028], [0.003, 0.034], [0.001, 0.036]], 12), ropeM, tx, 1.715, tz); add(bd, new THREE.CylinderGeometry(0.011, 0.018, 0.07, 14, 1, true), frgM, tx, 1.68, tz, 0, 0, 0, true); add(bd, new THREE.CylinderGeometry(0.0015, 0.0015, 0.07, 4), ropeM, tx, 1.78, tz, 0, 0, 0, true); }
        [2.035, 1.822].forEach(function (y) { var g = new THREE.CylinderGeometry(0.006, 0.006, v[2], 6).rotateZ(Math.PI / 2); add(bd, g, ropeM, v[0] + Math.sin(v[3]) * 0.013, y, v[1] + Math.cos(v[3]) * 0.013, 0, v[3], 0, true); });
      });
      var bkg = new THREE.PlaneGeometry(BW - 0.09, 0.6, 60, 4), bkp = bkg.attributes.position; for (var i = 0; i < bkp.count; i++) bkp.setZ(i, 0.008 * Math.sin(bkp.getX(i) * Math.PI * 2 / 0.12)); bkg.computeVertexNormals(); scaleUV(bkg, 3, 1.2); add(bd, bkg, valM, 0, 1.66, 0.018);
      function drapeG(sx, d) {
        var nu = 22, nv = 60, g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position, vt = 0.49;
        for (var i = 0; i < p.count; i++) {
          var u = p.getX(i) + 0.5, v = 0.5 - p.getY(i), w = v < vt ? 0.07 + 0.43 * Math.pow(1 - v / vt, 1.3) : 0.07 + 0.25 * Math.pow((v - vt) / (1 - vt), 0.8);
          var amp = 0.012 + 0.03 * (1 - w / 0.5), bal = v < vt ? 0.04 * Math.sin(Math.PI * v / vt) : 0;
          var xx = 0.9 + 0.07 * v + bal + amp * (Math.sin(u * 7 * Math.PI * 2 + v * 2 + 0.6 * Math.sin(u * 11 + v * 3 + sx)) + 0.25 * Math.sin(u * 23 + v * 5)) + 0.006 * wob(u * 4, v * 6, sx), zz = BL + d * (-0.02 + u * w);
          p.setXYZ(i, sx * xx, 1.96 - v * 1.95, zz);
        }
        g.computeVertexNormals(); scaleUV(g, 1, 4); return g;
      }
      [-1, 1].forEach(function (sx) {
        add(bd, drapeG(sx, -1), valM, 0, 0, 0);
        add(bd, new THREE.TorusGeometry(0.06, 0.008, 8, 24).rotateX(Math.PI / 2), ropeM, sx * 0.9, 1.0, BL - 0.01);
        add(bd, lathe([[0.001, 0], [0.006, 0], [0.014, 0.01], [0.016, 0.022], [0.01, 0.032], [0.004, 0.04], [0.001, 0.042]], 14), ropeM, sx * 0.975, 0.86, BL - 0.01);
        add(bd, new THREE.CylinderGeometry(0.014, 0.024, 0.09, 16, 1, true), frgM, sx * 0.975, 0.815, BL - 0.01, 0, 0, 0, true);
        add(bd, new THREE.CylinderGeometry(0.002, 0.002, 0.1, 4), ropeM, sx * 0.97, 0.94, BL - 0.01, 0, 0, sx * 0.3, true);
      });
      var mtr = rbox(BW - 0.12, 0.24, BL - 0.18, 0.06, 0, 5); mUV(mtr, 1, 1); add(bd, mtr, linenM, 0, MT - 0.12, BL / 2 + 0.03);
      function cover(z0, z1, top, hang, foot, puff, su, sv, e) {
        var hw = 0.79, Wt = 2 * (hw + hang), Lt = z1 - z0 + (foot ? hang : 0), nx = 128, ny = Math.max(20, Math.round(Lt * 64)), g = new THREE.PlaneGeometry(Wt, Lt, nx, ny), p = g.attributes.position, a0 = 0.094, crs = [];
        for (var k = 0; k < (puff ? 9 : 4); k++) crs.push([hr() * Math.PI, (hr() - 0.5) * 1.4, z0 + 0.3 + hr() * (z1 - z0 - 0.3), 0.06 + hr() * 0.12, (0.6 + hr() * 0.6) * (hr() < 0.5 ? 1 : -1)]);
        for (var i = 0; i < p.count; i++) {
          var px = p.getX(i), pz = z0 + (Lt / 2 - p.getY(i)), dx = Math.max(0, Math.abs(px) - hw), dz = foot ? Math.max(0, pz - z1) : 0, d = Math.hypot(dx, dz), ux = d ? dx / d : 0, uz = d ? dz / d : 0, off, dy = 0, y = top;
          if (d < a0) { off = 0.06 * Math.sin(d / 0.06); dy = -0.06 * (1 - Math.cos(d / 0.06)); } else { off = 0.06 + Math.min(d - a0, 0.24) * 0.33; dy = -0.06 - (d - a0) * 0.94; }
          var pf = puff * Math.min(1, Math.max(0, (pz - z0 - 0.22) / 0.1)) * Math.pow(Math.abs(Math.sin(Math.PI * (px / Wt + 0.5) * su * 4) * Math.sin(Math.PI * (pz - z0) / Lt * sv * 4)), 0.35), cr = 0;
          crs.forEach(function (c) { var ca = Math.cos(c[0]), sa = Math.sin(c[0]), ox = px - c[1], oz = pz - c[2], pr = -ox * sa + oz * ca, alg = ox * ca + oz * sa; cr += c[4] * Math.exp(-pr * pr / 0.00008) * Math.exp(-alg * alg / (2 * c[3] * c[3])); });
          if (d === 0) y += pf + 0.006 * wob(px * 3, pz * 3, z0) * (0.5 + 0.5 * Math.sin(px * 2 + pz)) + 0.005 * cr;
          var al = dx > dz ? pz : px, fd = Math.min(1, d / 0.2); off += fd * (0.018 * (0.6 + 0.4 * Math.sin(al * 3.1 + z0)) * Math.sin(al * 13 + 1.3 + 0.7 * Math.sin(al * 5)) + 0.005 * Math.sin(al * 31 + d * 9)) + e * Math.min(1, d / 0.05); dy -= fd * 0.012 * (1 + Math.sin(al * 7 + z0 * 3)) * Math.min(1, d / 0.3);
          if (d > 0) off += pf * 0.8 * Math.min(1, d / 0.04); if (dx > 0 && dz > 0) off += 0.03 * Math.sin(Math.atan2(dz, dx) * 10) * Math.min(1, d / 0.15);
          p.setXYZ(i, Math.sign(px) * (Math.min(Math.abs(px), hw) + off * ux), y + dy, Math.min(pz, foot ? z1 : pz) + off * uz);
        }
        g.computeVertexNormals(); scaleUV(g, su, sv);
        var ed = [], hd = [], P = function (ii, jj) { var n = jj * (nx + 1) + ii; return new THREE.Vector3(p.getX(n), p.getY(n), p.getZ(n)); };
        for (var j = 0; j <= ny; j++) ed.push(P(0, j)); for (var i = 1; i <= nx; i++) ed.push(P(i, ny)); for (var j = ny - 1; j >= 0; j--) ed.push(P(nx, j)); for (var i = 0; i <= nx; i++) hd.push(P(i, 0));
        return { g: g, ed: ed, hd: hd, P: P };
      }
      function hem(pts, r, m, dy) { add(bd, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(function (q) { return q.clone().setY(q.y + (dy || 0)); })), pts.length * 2, r, 6, false), m, 0, 0, 0); }
      var cq = cover(0.6, 2.075, TQ, 0.33, true, 0.018, 2.25, 1.75, 0); add(bd, cq.g, quiltM, 0, 0, 0); hem(cq.ed, 0.01, bindM); hem(cq.hd, 0.016, bindM);
      var cs = cover(0.58, 0.86, TQ + 0.014, 0.3, false, 0, 2, 0.5, 0.014); add(bd, cs.g, sheetM, 0, 0, 0); hem(cs.ed, 0.005, sheetM); hem(cs.hd, 0.017, sheetM, -0.004);
      var ct = cover(1.5, 1.92, TQ + 0.03, 0.38, false, 0, 1.5, 0.5, 0.032); add(bd, ct.g, pinkM, 0, 0, 0); hem(ct.ed, 0.008, pinkM);
      hem(cq.ed, 0.0042, ropeM, -0.011);
      [3, 5].forEach(function (j) { var pts = []; for (var i = 0; i <= 128; i++) pts.push(cs.P(i, j).add(new THREE.Vector3(0, 0.0022, 0))); hem(pts, 0.0016, threadM); });
      var tfr = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0022, 0.0016, 0.055, 4), pinkM, 400), tfm = new THREE.Object3D(), nf = 0;
      for (var k = 0; k < ct.ed.length - 1; k++) { var e1 = ct.ed[k], e2 = ct.ed[k + 1]; if (e1.y > TQ - 0.2 || e2.y > TQ - 0.2) continue; for (var j = 0; j < 3 && nf < 400; j++) { tfm.position.copy(e1).lerp(e2, j / 3); tfm.position.y -= 0.03; tfm.rotation.set((hr() - 0.5) * 0.2, 0, (hr() - 0.5) * 0.2); tfm.updateMatrix(); tfr.setMatrixAt(nf++, tfm.matrix); } }
      tfr.count = nf; tfr.castShadow = true; bd.add(tfr);
      function pcv(bg, rf, n, base) {
        var o = {}, cs2 = ['c', 'h', 'm', 'r'].map(function (k) { o[k] = cv(512, 512); return o[k].getContext('2d'); }), x = cs2[0], hh = cs2[1];
        [bg, '#808080', '#000', rf].forEach(function (f, i) { cs2[i].fillStyle = f; cs2[i].fillRect(0, 0, 512, 512); });
        if (base) for (var i = 0; i < 4; i++) { x.drawImage(base[0], (i % 2) * 256, (i >> 1) * 256, 256, 256); hh.drawImage(base[1], (i % 2) * 256, (i >> 1) * 256, 256, 256); }
        for (var k = 0; k < n; k++) { var bx = hr() * 512, by = hr() * 512, br = 10 + hr() * 40, lt = hr() < 0.5; blob(x, bx, by, br, lt ? '140,110,180' : '10,0,20', lt ? 0.08 : 0.12); blob(hh, bx, by, br, lt ? '255,255,255' : '0,0,0', 0.12); }
        grain(x, 512, 512, 8);
        o.x = x; o.E = function (draw, col, met) { [[hh, '#b0b0b0'], [x, col], [cs2[2], met ? '#fff' : '#000'], [cs2[3], met ? '#5a5a5a' : '#9a9a9a']].forEach(function (e) { e[0].save(); e[0].fillStyle = e[0].strokeStyle = e[1]; if (e[0] === hh) { e[0].shadowColor = '#b0b0b0'; e[0].shadowBlur = 2; } draw(e[0]); e[0].restore(); }); };
        o.M = function (s) { return new THREE.MeshStandardMaterial({ map: T(o.c), normalMap: nmap(o.h, 2), metalnessMap: T(o.m), roughnessMap: T(o.r), metalness: 1, roughness: 1, color: s || '#fff', envMap: env, envMapIntensity: 0.5 }); };
        return o;
      }
      function hatch(x, col) { x.globalCompositeOperation = 'source-atop'; x.strokeStyle = col; x.lineWidth = 1; for (var k = -512; k < 512; k += 3) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 512, 512); x.stroke(); } x.globalCompositeOperation = 'source-over'; }
      function dots(c, cx, cy, rr2, n, a, b) { for (var k = 0; k < n; k++) { var t = k / n * Math.PI * 2; c.beginPath(); c.arc(cx + Math.cos(t) * rr2, cy + Math.sin(t) * rr2, k % 2 ? a : b, 0, Math.PI * 2); c.fill(); } }
      function vine(c, x0, y0, x1, y1, n) { var L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L; c.lineWidth = 1.6; c.beginPath(); for (var s = 0; s <= L; s += 2) { var o2 = Math.sin(s / L * n * Math.PI * 2) * 5; c.lineTo(x0 + ux * s - uy * o2, y0 + uy * s + ux * o2); } c.stroke(); for (var k = 0; k < n * 2; k++) { var s = (k + 0.25) / (n * 2) * L, sd = k % 2 ? 1 : -1, px = x0 + ux * s - uy * sd * 5, py = y0 + uy * s + ux * sd * 5; c.save(); c.translate(px, py); c.rotate(Math.atan2(uy, ux) + sd * 0.7); c.beginPath(); c.ellipse(5, 0, 5, 2, 0, 0, Math.PI * 2); c.fill(); c.restore(); } }
      var G = '#c09a52', sh = pcv('#3a2450', '#e0e0e0', 260);
      sh.E(function (c) { c.save(); c.beginPath(); c.arc(250, 256, 66, 0, Math.PI * 2); c.clip(); c.beginPath(); c.rect(170, 176, 160, 160); c.arc(274, 240, 58, 0, Math.PI * 2, true); c.fill('evenodd'); c.restore(); qpath(c, 292, 266, 18, 7, 5); c.fill(); qpath(c, 222, 300, 6, 2.5, 4); c.fill(); qpath(c, 300, 214, 5, 2, 4); c.fill(); }, G, 1);
      sh.E(function (c) { c.lineWidth = 2; c.beginPath(); c.arc(256, 256, 104, 0, Math.PI * 2); c.stroke(); dots(c, 256, 256, 114, 40, 1.8, 3); for (var k = 0; k < 16; k++) { var a = k / 16 * Math.PI * 2; c.save(); c.translate(256 + Math.cos(a) * 130, 256 + Math.sin(a) * 130); c.rotate(a); c.beginPath(); c.ellipse(0, 0, 9, 3, 0, 0, Math.PI * 2); c.fill(); c.restore(); } }, G, 1);
      sh.E(function (c) { c.lineWidth = 2.2; c.strokeRect(46, 46, 420, 420); c.lineWidth = 1.2; c.strokeRect(56, 56, 400, 400); [[46, 46], [466, 46], [46, 466], [466, 466]].forEach(function (p) { qpath(c, p[0], p[1], 14, 4, 4, Math.PI / 4); c.fill(); }); [[141, 141], [371, 141], [141, 371], [371, 371]].forEach(function (p) { dots(c, p[0], p[1], 22, 16, 1.4, 2.4); qpath(c, p[0], p[1], 30, 5, 4); c.fill(); }); }, G, 1);
      sh.E(function (c) { vine(c, 90, 30, 422, 30, 9); vine(c, 90, 482, 422, 482, 9); vine(c, 30, 90, 30, 422, 9); vine(c, 482, 90, 482, 422, 9); }, '#a8884a', 1);
      hatch(sh.x, 'rgba(70,45,10,.3)');
      var shamM = new THREE.MeshPhysicalMaterial({ map: T(sh.c), normalMap: nmap(sh.h, 2), metalnessMap: T(sh.m), roughnessMap: T(sh.r), metalness: 1, roughness: 1, sheen: new THREE.Color('#3a2a4c'), envMap: env, envMapIntensity: 0.5 });
      var ln = pcv('#ece6dc', '#ececec', 0, lin), P = '#4a2c5e', L2 = '#8a72a8';
      ln.E(function (c) { c.lineWidth = 2; c.setLineDash([5, 3]); c.strokeRect(40, 40, 432, 432); c.setLineDash([]); c.lineWidth = 1.4; c.strokeRect(50, 50, 412, 412); }, P);
      ln.E(function (c) { c.save(); c.beginPath(); c.arc(256, 256, 44, 0, Math.PI * 2); c.clip(); c.beginPath(); c.rect(200, 200, 112, 112); c.arc(274, 244, 40, 0, Math.PI * 2, true); c.fill('evenodd'); c.restore(); }, P);
      ln.E(function (c) { qpath(c, 286, 270, 12, 5, 5); c.fill(); for (var s = -1; s <= 1; s += 2) { c.save(); c.translate(256, 256); c.scale(s, 1); c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, 72, Math.PI * 0.62, Math.PI * 1.38); c.stroke(); for (var k = 0; k < 9; k++) { var a = Math.PI * (0.66 + k * 0.085); c.save(); c.translate(Math.cos(a) * 72, Math.sin(a) * 72); c.rotate(a + 0.6); c.beginPath(); c.ellipse(6, 0, 7, 2.6, 0, 0, Math.PI * 2); c.fill(); c.restore(); } c.restore(); } }, L2);
      ln.E(function (c) { [[40, 40], [472, 40], [40, 472], [472, 472]].forEach(function (p) { dots(c, p[0], p[1], 10, 8, 1.6, 2.6); }); }, L2);
      var linPM = ln.M(), plumT = std({ color: '#3e2450', roughness: 0.55 });
      var cu = pcv('#5e3042', '#d8d8d8', 200);
      cu.E(function (c) { for (var k = 0; k < 24; k++) { var a = k / 24 * Math.PI * 2, r0 = 22, r1 = k % 2 ? 70 : 100; c.lineWidth = k % 2 ? 1.4 : 2.2; c.beginPath(); c.moveTo(256 + Math.cos(a) * r0, 256 + Math.sin(a) * r0); c.lineTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1); c.stroke(); } dots(c, 256, 256, 112, 36, 1.6, 2.8); c.lineWidth = 1.6; c.beginPath(); c.arc(256, 256, 124, 0, Math.PI * 2); c.stroke(); }, G, 1);
      cu.E(function (c) { c.lineWidth = 2; c.strokeRect(40, 40, 432, 432); [[40, 40], [472, 40], [40, 472], [472, 472]].forEach(function (p) { qpath(c, p[0], p[1], 16, 5, 4); c.fill(); }); }, G, 1);
      hatch(cu.x, 'rgba(40,10,20,.25)');
      var roseM = new THREE.MeshPhysicalMaterial({ map: T(cu.c), normalMap: nmap(cu.h, 2), metalnessMap: T(cu.m), roughnessMap: T(cu.r), metalness: 1, roughness: 1, envMap: env, envMapIntensity: 0.45 });
      function tassel(par, x, y, z, rz, ry, s) { var tg = new THREE.Group(); tg.position.set(x, y, z); tg.rotation.set(0, ry || 0, rz || 0); par.add(tg); tg.scale.setScalar(s || 1); tg.add(new THREE.Mesh(lathe([[0.001, 0], [0.004, 0.002], [0.009, -0.006], [0.01, -0.016], [0.006, -0.026], [0.001, -0.028]], 12), ropeM)); var fr = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.012, 0.05, 12, 1, true), frgM); fr.position.y = -0.05; tg.add(fr); return tg; }
      function twist(pts, r, m, par) { var cc = new THREE.CatmullRomCurve3(pts, true), N = Math.round(cc.getLength() / 0.011); [0, Math.PI].forEach(function (ph) { var q = []; for (var i = 0; i < 900; i++) { var s = i / 900, p0 = cc.getPointAt(s), tn = cc.getTangentAt(s), nn = new THREE.Vector3(tn.z, 0, -tn.x).normalize(), a = s * N * Math.PI * 2 + ph; q.push(p0.addScaledVector(nn, Math.cos(a) * r).add(new THREE.Vector3(0, Math.sin(a) * r, 0))); } par.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q, true), 1800, r * 0.95, 5, true), m)); }); }
      function pillowG(w, l, t, m, op) {
        var g = new THREE.SphereGeometry(1, 96, 64).rotateZ(Math.PI / 2), p = g.attributes.position, gp = new THREE.Group(), r1 = hr() * 6, r2 = hr() * 6, dnx = (hr() - 0.5) * 0.5, dnz = (hr() - 0.5) * 0.4, tf = op.tf || [];
        function df(x, y, z) { var qx = Math.sign(x) * Math.pow(Math.abs(x), 0.3), qz = Math.sign(z) * Math.pow(Math.abs(z), 0.3), f = (1 - Math.pow(Math.abs(qx), 6)) * (1 - Math.pow(Math.abs(qz), 6)); f *= 1 - 0.18 * Math.exp(-((qx - dnx) * (qx - dnx) + (qz - dnz) * (qz - dnz)) * 4) * (y > 0 ? 1 : 0); f *= 1 + 0.05 * Math.sin(qx * 7 + r1) * Math.sin(qz * 5 + r2); tf.forEach(function (q) { f *= 1 - 0.32 * Math.exp(-((qx - q[0]) * (qx - q[0]) + (qz - q[1]) * (qz - q[1])) * 22); }); var yy = y * t / 2 * Math.max(0.06, f) - 0.025 * Math.pow(Math.abs(qx * qz), 3) * t * 4 + 0.006 * wob(qx * 3, qz * 3, r1) * f; return new THREE.Vector3(qx * w / 2 * (1 + 0.02 * Math.sin(qz * 3 + r2)), yy, qz * l / 2 * (1 + 0.02 * Math.sin(qx * 3 + r1))); }
        for (var i = 0; i < p.count; i++) { var v = df(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, v.x, v.y, v.z); }
        var uv = g.attributes.uv; for (var i = 0; i < p.count; i++) uv.setXY(i, op.uv1 ? p.getX(i) / w + 0.5 : p.getX(i) * 1.6 + (p.getY(i) > 0 ? 0 : 0.5), op.uv1 ? 0.5 - p.getZ(i) / l : p.getZ(i) * 1.6);
        g.computeVertexNormals(); var ms = new THREE.Mesh(g, m); ms.castShadow = ms.receiveShadow = true; gp.add(ms);
        var rim = []; for (var k = 0; k < 64; k++) { var a = k / 64 * Math.PI * 2; rim.push(df(Math.cos(a), 0, Math.sin(a))); }
        if (op.cord) twist(rim, 0.0034, op.cord, gp); else gp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 128, 0.0065, 6, true), m));
        if (op.fl) {
          var rf = new THREE.CatmullRomCurve3(rim, true).getSpacedPoints(384).slice(0, 384), fp = [], fi = [], ring = function (f2, sc) { return rf.map(function (r, k) { var dx = r.x / (w / 2), dz = r.z / (l / 2), dl = Math.hypot(dx, dz) || 1, ff = f2 * (sc ? 0.86 + 0.14 * Math.abs(Math.sin(k / 384 * Math.PI * 56)) : 1); return new THREE.Vector3(r.x + dx / dl * ff, r.y + 0.004 * Math.sin(k / 384 * 58) * ff / op.fl + 0.0012, r.z + dz / dl * ff); }); }, ro = ring(op.fl, 1);
          rf.forEach(function (r, k) { var o = ro[k]; fp.push(r.x, r.y, r.z, o.x, o.y - 0.0012, o.z); var a = k * 2, b = ((k + 1) % rf.length) * 2; fi.push(a, a + 1, b, b, a + 1, b + 1); });
          var fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setIndex(fi); fg.computeVertexNormals(); gp.add(new THREE.Mesh(fg, sheetM));
          gp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ro, true), 768, 0.0019, 5, true), plumT));
          [[0.4, threadM], [0.55, plumT]].forEach(function (k) { gp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring(op.fl * k[0]), true), 384, 0.0012, 4, true), k[1])); });
          for (var k = 0; k < 384; k += 8) { var d = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 6, 4), threadM); d.position.copy(ring(op.fl * 0.7)[k]); gp.add(d); }
        }
        tf.forEach(function (q) { var x = Math.sign(q[0]) * Math.pow(Math.abs(q[0]), 1 / 0.3), z = Math.sign(q[1]) * Math.pow(Math.abs(q[1]), 1 / 0.3), y = Math.sqrt(Math.max(0.0001, 1 - x * x - z * z)); [1, -1].forEach(function (sy) { var bp2 = df(x, sy * y, z), bm = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8).scale(1, 0.5, 1), op.cord || m); bm.position.copy(bp2); bm.position.y += sy * 0.003; gp.add(bm); }); });
        if (op.bt) { var tp = df(0, 1, 0); [1, -1].forEach(function (sy) { var bm = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 10).scale(1, 0.5, 1), op.cord), br3 = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0025, 6, 24).rotateX(Math.PI / 2), op.cord); bm.position.set(tp.x, sy * (tp.y + 0.002), tp.z); br3.position.copy(bm.position); gp.add(bm, br3); }); }
        if (op.ts) [1, 3, 5, 7].forEach(function (k) { var a = k * Math.PI / 4, c = df(Math.cos(a), 0, Math.sin(a)), dx = Math.sign(Math.cos(a)), dz = Math.sign(Math.sin(a)); tassel(gp, c.x + dx * 0.004, c.y, c.z + dz * 0.004, Math.PI / 2, -Math.atan2(-dz, dx) + Math.PI, 0.9); });
        return gp;
      }
      [[-0.4, 0.13, 0.62, 0.62, 0.17, shamM, 1.3, 0.3], [0.4, 0.13, 0.62, 0.62, 0.17, shamM, 1.3, 0.3], [-0.4, 0.4, 0.68, 0.46, 0.18, linPM, 0.45, 0.13], [0.4, 0.41, 0.68, 0.46, 0.18, linPM, 0.45, 0.13], [0, 0.6, 0.42, 0.3, 0.13, roseM, 0.9, 0.14]].forEach(function (q, n) {
        var tfs = [[0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45]];
        var pl = pillowG(q[2], q[3], q[4], q[5], [{ cord: ropeM, tf: tfs, uv1: 1 }, { cord: ropeM, tf: tfs, uv1: 1 }, { fl: 0.04, uv1: 1 }, { fl: 0.04, uv1: 1 }, { bt: 1, cord: ropeM, ts: 1, uv1: 1 }][n]); pl.position.set(q[0], MT + q[7] + q[4] * 0.3, q[1] + 0.12); pl.rotation.set(q[6], (hr() - 0.5) * 0.12, (hr() - 0.5) * 0.06); bd.add(pl);
      });
      solid(-0.85 - BW / 2 - 0.08, -0.85 + BW / 2 + 0.08, -ID, -ID + BL + 0.1);

      // Nightstands
      var nsV = upright(ebM), nsGl = std({ color: '#dfe6ea', transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0.1, envMap: env, envMapIntensity: 2.2, depthWrite: false });
      var nsGi = nsGl.clone(); nsGi.side = THREE.BackSide; nsGi.opacity = 0.14; var cutGl = nsGl.clone(); cutGl.flatShading = true; cutGl.opacity = 0.32;
      var lthC = cv(256, 256), lq = lthC.getContext('2d'); lq.fillStyle = '#2c0d10'; lq.fillRect(0, 0, 256, 256);
      for (var k = 0; k < 40; k++) blob(lq, hr() * 256, hr() * 256, 10 + hr() * 30, hr() < 0.5 ? '0,0,0' : '90,40,40', 0.25);
      var eg = lq.createLinearGradient(0, 0, 18, 0); eg.addColorStop(0, 'rgba(120,70,60,.45)'); eg.addColorStop(1, 'rgba(120,70,60,0)'); lq.fillStyle = eg; lq.fillRect(0, 0, 18, 256);
      grain(lq, 256, 256, 22); var lthM = std({ map: T(lthC), normalMap: nmap(lthC, 3), roughness: 0.55, envMap: env, envMapIntensity: 0.25 });
      var pgC = cv(64, 128), pq = pgC.getContext('2d'); pq.fillStyle = '#d2c3a2'; pq.fillRect(0, 0, 64, 128);
      for (var i = 0; i < 128; i++) { pq.fillStyle = 'rgba(80,60,30,' + (hr() * 0.18) + ')'; pq.fillRect(0, i, 64, 1); }
      blob(pq, 32, 0, 50, '120,90,50', 0.2); blob(pq, 32, 128, 50, '120,90,50', 0.2);
      var pageM = std({ map: T(pgC), roughness: 0.9 }), lcC = cv(512, 512), lc = lcC.getContext('2d'); lc.strokeStyle = lc.fillStyle = '#ddd3bf';
      lc.lineWidth = 2; lc.beginPath(); lc.arc(256, 256, 34, 0, Math.PI * 2); lc.stroke();
      for (var k = 0; k < 8; k++) { var a = k / 8 * Math.PI * 2; lc.beginPath(); lc.ellipse(256 + Math.cos(a) * 18, 256 + Math.sin(a) * 18, 14, 6, a, 0, Math.PI * 2); lc.fill(); }
      [[60, 28, 5], [100, 44, 4], [150, 60, 5], [200, 80, 4]].forEach(function (rg) { lc.lineWidth = 2.5; lc.beginPath(); lc.arc(256, 256, rg[0], 0, Math.PI * 2); lc.stroke(); for (var k = 0; k < rg[1]; k++) { var a = k / rg[1] * Math.PI * 2, r2 = rg[0] + 14; lc.beginPath(); lc.moveTo(256 + Math.cos(a) * rg[0], 256 + Math.sin(a) * rg[0]); lc.lineTo(256 + Math.cos(a + Math.PI / rg[1]) * (r2 + 8), 256 + Math.sin(a + Math.PI / rg[1]) * (r2 + 8)); lc.lineTo(256 + Math.cos(a + 2 * Math.PI / rg[1]) * rg[0], 256 + Math.sin(a + 2 * Math.PI / rg[1]) * rg[0]); lc.lineWidth = 1.6; lc.stroke(); lc.beginPath(); lc.arc(256 + Math.cos(a) * r2, 256 + Math.sin(a) * r2, rg[2], 0, Math.PI * 2); lc.fill(); } });
      for (var k = 0; k < 48; k++) { var a = k / 48 * Math.PI * 2; lc.beginPath(); lc.arc(256 + Math.cos(a) * 236, 256 + Math.sin(a) * 236, 15, a + Math.PI / 2, a - Math.PI / 2 + Math.PI * 2); lc.lineWidth = 2.5; lc.stroke(); lc.beginPath(); lc.arc(256 + Math.cos(a) * 252, 256 + Math.sin(a) * 252, 3, 0, Math.PI * 2); lc.fill(); }
      var laceM = std({ map: T(lcC), transparent: true, alphaTest: 0.35, roughness: 1, side: THREE.DoubleSide });
      var wxC = cv(8, 128), wx = wxC.getContext('2d'), wg = wx.createLinearGradient(0, 128, 0, 0); wg.addColorStop(0, '#000'); wg.addColorStop(0.6, '#2a1404'); wg.addColorStop(1, '#ffb050'); wx.fillStyle = wg; wx.fillRect(0, 0, 8, 128);
      var nWax = std({ color: '#efe5cf', roughness: 0.45, emissive: '#ffffff', emissiveMap: T(wxC), emissiveIntensity: 0.55 }), poolM = std({ color: '#f2e6c8', roughness: 0.08, emissive: '#ff9a40', emissiveIntensity: 0.35 });
      function stand(x, z, ry, m) {
        var s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; h.add(s);
        function nb(w, ht, d, r, px, py, pz, mt) { var g = rbox(w, ht, d, r, 0.0005); mUV(g, w > ht ? 1 / 0.6 : 1 / 0.3, w > ht ? 1 / 0.3 : 1 / 0.6, hr(), hr()); return add(s, g, mt || (ht > w ? nsV : ebM), px, py, pz); }
        var S = 0.679;
        nb(0.54, 0.028, 0.44, 0.01, 0, 0.665, 0.01); nb(0.5, 0.014, 0.41, 0.005, 0, 0.645, 0.005);
        nb(0.42, 0.45, 0.33, 0.004, 0, 0.415, -0.01);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          nb(0.045, 0.47, 0.045, 0.004, c[0] * 0.21, 0.405, c[1] * 0.165);
          add(s, lathe([[0.001, 0], [0.016, 0], [0.02, 0.012], [0.016, 0.03], [0.021, 0.08], [0.025, 0.12], [0.019, 0.14], [0.024, 0.152], [0.024, 0.172], [0.001, 0.172]], 16), nsV, c[0] * 0.21, 0.018, c[1] * 0.165);
          add(s, lathe([[0.001, 0], [0.018, 0], [0.019, 0.016], [0.016, 0.02], [0.001, 0.02]], 16), brassM, c[0] * 0.21, 0, c[1] * 0.165);
        });
        [-1, 1].forEach(function (sd) { nb(0.012, 0.3, 0.24, 0.006, sd * 0.214, 0.41, -0.005); add(s, new THREE.CylinderGeometry(0.004, 0.004, 0.24, 6).rotateX(Math.PI / 2), nsV, sd * 0.216, 0.58, -0.005); add(s, new THREE.CylinderGeometry(0.004, 0.004, 0.24, 6).rotateX(Math.PI / 2), nsV, sd * 0.216, 0.24, -0.005); });
        [0.625, 0.502, 0.198].forEach(function (y) { nb(0.38, 0.026, 0.016, 0.003, 0, y, 0.165); });
        nb(0.355, 0.095, 0.02, 0.005, 0, 0.564, 0.18);
        [[0, 0.614, 0.36, 1], [0, 0.514, 0.36, 1], [-0.18, 0.564, 0.1, 0], [0.18, 0.564, 0.1, 0]].forEach(function (b) { var g = new THREE.CylinderGeometry(0.003, 0.003, b[2], 6); if (b[3]) g.rotateZ(Math.PI / 2); add(s, g, brassM, b[0], b[1], 0.19); });
        nb(0.07, 0.04, 0.003, 0.01, 0, 0.568, 0.191, brassM);
        add(s, new THREE.TorusGeometry(0.024, 0.0032, 8, 20, Math.PI), brassM, 0, 0.574, 0.2, Math.PI, 0, 0);
        [-0.024, 0.024].forEach(function (dx) { add(s, new THREE.SphereGeometry(0.005, 8, 6), brassM, dx, 0.574, 0.196); });
        nb(0.355, 0.27, 0.02, 0.005, 0, 0.35, 0.18);
        nb(0.27, 0.19, 0.014, 0.012, 0, 0.35, 0.192);
        [[0, 0.448, 0.29, 1], [0, 0.252, 0.29, 1], [-0.145, 0.35, 0.2, 0], [0.145, 0.35, 0.2, 0]].forEach(function (b) { var g = new THREE.CylinderGeometry(0.005, 0.005, b[2], 8); if (b[3]) g.rotateZ(Math.PI / 2); add(s, g, b[3] ? ebM : nsV, b[0], b[1], 0.191); });
        add(s, lathe([[0.001, 0], [0.008, 0], [0.006, 0.01], [0.012, 0.022], [0.01, 0.03], [0.001, 0.03]], 14), brassM, 0.15 * m, 0.39, 0.19, Math.PI / 2, 0, 0);
        add(s, new THREE.CylinderGeometry(0.009, 0.009, 0.004, 14).rotateX(Math.PI / 2), brassM, -0.15 * m, 0.39, 0.191); add(s, new THREE.BoxGeometry(0.003, 0.008, 0.002), std({ color: '#050403' }), -0.15 * m, 0.388, 0.194);
        [0.26, 0.44].forEach(function (y) { add(s, new THREE.CylinderGeometry(0.005, 0.005, 0.04, 8), brassM, -0.18 * m, y, 0.191); });
        var ap = new THREE.Shape(); ap.moveTo(-0.19, 0.05); ap.lineTo(0.19, 0.05); ap.lineTo(0.19, 0.01); ap.quadraticCurveTo(0.13, 0.012, 0.1, 0.03); ap.quadraticCurveTo(0, 0.002, -0.1, 0.03); ap.quadraticCurveTo(-0.13, 0.012, -0.19, 0.01); ap.lineTo(-0.19, 0.05);
        add(s, ext(ap, 0.018, 0.002, 16), ebM, 0, 0.135, 0.158);
        var cx = -0.13 * m, cz = 0.04;
        add(s, lathe([[0.001, 0], [0.062, 0], [0.067, 0.005], [0.066, 0.013], [0.058, 0.011], [0.02, 0.012], [0.017, 0.022], [0.024, 0.03], [0.02, 0.05], [0.03, 0.054], [0.031, 0.06], [0.022, 0.058], [0.001, 0.058]], 32), brassM, cx, S, cz);
        add(s, new THREE.TorusGeometry(0.018, 0.0038, 8, 20), brassM, cx, S + 0.02, cz - 0.074, 0, Math.PI / 2, 0);
        add(s, new THREE.BoxGeometry(0.016, 0.003, 0.028), brassM, cx, S + 0.039, cz - 0.074);
        var ch = 0.11 + hr() * 0.04, cb = S + 0.055;
        add(s, lathe([[0.001, 0], [0.021, 0], [0.021, ch - 0.012], [0.0205, ch - 0.002], [0.019, ch], [0.016, ch - 0.004], [0.008, ch - 0.007], [0.001, ch - 0.008]], 32), nWax, cx, cb, cz);
        add(s, new THREE.CircleGeometry(0.0165, 24).rotateX(-Math.PI / 2), poolM, cx, cb + ch - 0.0055, cz, 0, 0, 0, true);
        for (var k = 0; k < 5; k++) {
          var a = hr() * Math.PI * 2, dl = 0.02 + hr() * 0.05, pts = [];
          for (var j = 0; j <= 6; j++) { var t = j / 6, aa = a + Math.sin(t * 3 + k) * 0.08, rr2 = 0.0212 + 0.0008 * t; pts.push(new THREE.Vector3(Math.cos(aa) * rr2, ch - 0.001 - t * dl, Math.sin(aa) * rr2)); }
          var dg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0022, 6, false);
          add(s, dg, nWax, cx, cb, cz, 0, 0, 0, true); var e = pts[6]; add(s, new THREE.SphereGeometry(0.0032, 8, 6).scale(1, 1.3, 1), nWax, cx + e.x, cb + e.y, cz + e.z, 0, 0, 0, true);
        }
        add(s, new THREE.SphereGeometry(0.012, 12, 8).scale(1.3, 0.25, 1), nWax, cx + 0.018, cb + 0.001, cz + 0.006, 0, 0, 0, true);
        var wk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.004, 0), new THREE.Vector3(0, 0.004, 0), new THREE.Vector3(0.002, 0.009, 0), new THREE.Vector3(0.004, 0.012, 0)]), 6, 0.0009, 4, false);
        add(s, wk, std({ color: '#0c0a08', roughness: 1 }), cx, cb + ch, cz, 0, 0, 0, true); add(s, new THREE.SphereGeometry(0.0013, 6, 4), std({ color: '#200', emissive: '#ff5a10', emissiveIntensity: 2 }), cx + 0.004, cb + ch + 0.012, cz, 0, 0, 0, true);
        flame(s, cx, cb + ch + 0.03, cz, 0.06); hGlow(s, cx, cb + ch + 0.03, cz, 0.32, '#ffb060', 0.35);
        var dx = 0.13 * m, dz = -0.07;
        add(s, new THREE.CircleGeometry(0.1, 64).rotateX(-Math.PI / 2), laceM, dx, S + 0.0008, dz, 0, 0, 0, true);
        var dcp = [[0.001, 0], [0.036, 0], [0.042, 0.003], [0.047, 0.02], [0.048, 0.06], [0.044, 0.08], [0.03, 0.1], [0.015, 0.114], [0.0125, 0.125], [0.0125, 0.142], [0.017, 0.146], [0.0175, 0.152], [0.011, 0.153], [0.001, 0.153]];
        add(s, lathe(dcp, 48), nsGl, dx, S + 0.001, dz, 0, 0, 0, true).renderOrder = 5;
        add(s, lathe(dcp.map(function (p) { return [Math.max(0.001, p[0] - 0.0025), p[1] + 0.006]; }).slice(0, 12), 48), nsGi, dx, S + 0.001, dz, 0, 0, 0, true).renderOrder = 4;
        add(s, lathe([[0.001, 0.009], [0.04, 0.009], [0.0445, 0.02], [0.0455, 0.058], [0.043, 0.0585], [0.02, 0.0578], [0.001, 0.0576]], 48), std({ color: '#22030c', roughness: 0.12, envMap: env, envMapIntensity: 0.4, transparent: true, opacity: 0.92, depthWrite: false }), dx, S + 0.001, dz, 0, 0, 0, true).renderOrder = 3;
        add(s, lathe([[0.001, 0], [0.0095, 0], [0.0098, 0.022], [0.016, 0.026], [0.021, 0.04], [0.019, 0.054], [0.01, 0.064], [0.001, 0.066]], 8), cutGl, dx, S + 0.132, dz, 0, 0.2, 0, true).renderOrder = 5;
        var bk = new THREE.Group(); bk.position.set(0.02 * m, S, 0.11); bk.rotation.y = 0.25 * m; s.add(bk);
        add(bk, new THREE.BoxGeometry(0.152, 0.023, 0.212), pageM, 0.002, 0.0145, 0);
        [0.002, 0.027].forEach(function (y) { add(bk, rbox(0.166, 0.0042, 0.224, 0.0018), lthM, 0.002, y, 0); });
        add(bk, new THREE.CylinderGeometry(0.0145, 0.0145, 0.224, 20, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2).scale(0.45, 1, 1), lthM, -0.08, 0.0145, 0);
        [-0.072, -0.024, 0.024, 0.072].forEach(function (bz) { add(bk, new THREE.CylinderGeometry(0.0152, 0.0152, 0.004, 16, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2).scale(0.45, 1, 1), lthM, -0.08, 0.0145, bz); add(bk, new THREE.CylinderGeometry(0.0148, 0.0148, 0.0012, 16, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2).scale(0.46, 1, 1), giltM, -0.08, 0.0145, bz + 0.005); });
        [[0.006, 0.096, 0.13, 0.0012], [0.006, -0.096, 0.13, 0.0012], [-0.059, 0, 0.0012, 0.192], [0.071, 0, 0.0012, 0.192]].forEach(function (q) { add(bk, new THREE.BoxGeometry(q[2], 0.0006, q[3]), giltM, q[0], 0.0293, q[1], 0, 0, 0, true); });
        add(bk, new THREE.BoxGeometry(0.005, 0.0006, 0.03), std({ color: '#4a0c22', roughness: 0.6 }), 0.03, 0.0012, 0.12, 0, 0, 0, true);
        var sp = new THREE.Group(); sp.position.set(0.005, 0.0297, -0.02); sp.rotation.y = -0.4; bk.add(sp);
        [-0.024, 0.024].forEach(function (lx) { add(sp, new THREE.TorusGeometry(0.019, 0.0011, 6, 32).rotateX(Math.PI / 2), brassM, lx, 0.0012, 0); add(sp, new THREE.CircleGeometry(0.0185, 32).rotateX(-Math.PI / 2), nsGl, lx, 0.0012, 0, 0, 0, 0, true).renderOrder = 5; add(sp, new THREE.CylinderGeometry(0.0009, 0.0009, 0.075, 5).rotateX(Math.PI / 2), brassM, lx * 1.75, 0.0012, -0.036); });
        add(sp, new THREE.TorusGeometry(0.006, 0.001, 5, 12, Math.PI).rotateX(Math.PI / 2), brassM, 0, 0.0012, -0.004);
        solid(x - 0.3, x + 0.3, z - 0.26, z + 0.26);
      }
      stand(-2.0, -ID + 0.26, 0, 1); stand(0.32, -ID + 0.26, 0, -1);

      // Wardrobe
      var wd = new THREE.Group(); wd.position.set(-IW + 0.31, 0, 0.35); wd.rotation.y = Math.PI / 2; h.add(wd);
      var bmx2 = new THREE.Object3D(), ebV = upright(ebM), ebF = ebV.clone(), WW = 1.2, WD = 0.58, TOP = 2.0, fz = WD / 2; ebF.roughness = 0.62; ebF.envMapIntensity = 0.2;
      function eb(w, ht, d, r, x, y, z, m) { var g = rbox(w, ht, d, r, 0.0006); mUV(g, w > ht ? 1 / 0.9 : 1 / 0.35, w > ht ? 1 / 0.35 : 1 / 0.9, hr(), hr()); return add(wd, g, m || (ht > w ? ebV : ebM), x, y, z); }
      function gline(x, y, z, w, ht) { [[x, y + ht / 2, w, 0.004], [x, y - ht / 2, w, 0.004], [x - w / 2, y, 0.004, ht], [x + w / 2, y, 0.004, ht]].forEach(function (q) { add(wd, new THREE.BoxGeometry(q[2], q[3], 0.002), giltM, q[0], q[1], z, 0, 0, 0, true); }); }
      function field(x, y, w, ht) { eb(w, ht, 0.014, 0.012, x, y, fz + 0.016, ebF); [[x, y + ht / 2 + 0.006, w + 0.024, 0.012], [x, y - ht / 2 - 0.006, w + 0.024, 0.012], [x - w / 2 - 0.006, y, 0.012, ht], [x + w / 2 + 0.006, y, 0.012, ht]].forEach(function (q) { eb(q[2], q[3], 0.012, 0.005, q[0], q[1], fz + 0.017); }); gline(x, y, fz + 0.0255, w - 0.07, ht - 0.07); }
      eb(WW - 0.02, 0.1, WD - 0.04, 0.006, 0, 0.05, -0.01); eb(WW + 0.03, 0.028, WD + 0.02, 0.01, 0, 0.11, 0); eb(WW + 0.01, 0.014, WD + 0.01, 0.006, 0, 0.13, -0.005);
      add(wd, rbox(WW - 0.06, 0.004, 0.003, 0.001), giltM, 0, 0.062, (WD - 0.04) / 2 - 0.01 + 0.0015, 0, 0, 0, true);
      eb(WW - 0.04, TOP - 0.14, WD - 0.04, 0.004, 0, 0.14 + (TOP - 0.14) / 2, -0.01);
      [-1, 1].forEach(function (sd) {
        var fx = WW / 2 + 0.01, fs = new THREE.Shape(); fs.moveTo(sd * fx, 0); fs.lineTo(sd * fx, 0.1); fs.lineTo(sd * (fx - 0.17), 0.1); fs.lineTo(sd * (fx - 0.17), 0.085); fs.quadraticCurveTo(sd * (fx - 0.1), 0.085, sd * (fx - 0.08), 0.05); fs.quadraticCurveTo(sd * (fx - 0.055), 0.012, sd * (fx - 0.04), 0); fs.lineTo(sd * fx, 0);
        add(wd, ext(fs, 0.03, 0.003, 12), ebM, 0, 0, fz - 0.035);
        var fs2 = new THREE.Shape(); fs2.moveTo(0, 0); fs2.lineTo(0, 0.1); fs2.lineTo(0.17, 0.1); fs2.lineTo(0.17, 0.085); fs2.quadraticCurveTo(0.1, 0.085, 0.08, 0.05); fs2.quadraticCurveTo(0.055, 0.012, 0.04, 0); fs2.lineTo(0, 0);
        add(wd, ext(fs2, 0.03, 0.003, 12), ebM, sd * fx - (sd > 0 ? 0.03 : 0), 0, fz - 0.01, 0, Math.PI / 2, 0);
        var sx = sd * (WW / 2 - 0.014);
        [fz - 0.05, -fz + 0.04].forEach(function (z) { add(wd, rbox(0.012, TOP - 0.14, 0.06, 0.004), ebV, sx, 0.14 + (TOP - 0.14) / 2, z); });
        [0.2, 1.07, TOP - 0.06].forEach(function (y) { add(wd, rbox(0.012, 0.07, WD - 0.12, 0.004), ebM, sx, y, -0.005); });
        var px = sd * (WW / 2 - 0.04), mid = 0.14 + (TOP - 0.14) / 2;
        eb(0.075, TOP - 0.14, 0.03, 0.006, px, mid, fz - 0.012);
        eb(0.085, 0.1, 0.014, 0.004, px, 0.2, fz + 0.006); eb(0.093, 0.016, 0.02, 0.005, px, 0.15, fz + 0.008);
        eb(0.085, 0.05, 0.014, 0.004, px, TOP - 0.17, fz + 0.006); eb(0.093, 0.014, 0.02, 0.005, px, TOP - 0.14, fz + 0.008);
        [-0.02, 0, 0.02].forEach(function (dx) { add(wd, new THREE.CylinderGeometry(0.0052, 0.0052, TOP - 0.46, 8), ebV, px + dx, 0.25 + (TOP - 0.46) / 2, fz + 0.004); });
        var cs = new THREE.Shape(); cs.moveTo(0, 0); cs.lineTo(0, 0.13); cs.lineTo(0.055, 0.13); cs.quadraticCurveTo(0.055, 0.09, 0.033, 0.08); cs.quadraticCurveTo(0.012, 0.07, 0.017, 0.045); cs.quadraticCurveTo(0.022, 0.02, 0.006, 0); cs.lineTo(0, 0);
        add(wd, ext(cs, 0.06, 0.003, 12), ebM, px + 0.03, TOP - 0.13, fz + 0.003, 0, -Math.PI / 2, 0);
        var cx = sd * 0.2625, dw = 0.517;
        eb(dw, 1.45, 0.024, 0.004, cx, 1.135, fz + 0.002);
        field(cx, 1.39, dw - 0.14, 0.76); field(cx, 0.7, dw - 0.14, 0.42);
        [0.52, 1.135, 1.75].forEach(function (y) { add(wd, new THREE.CylinderGeometry(0.007, 0.007, 0.07, 10), brassM, sd * 0.525, y, fz + 0.012); [-1, 1].forEach(function (e) { add(wd, new THREE.SphereGeometry(0.007, 8, 6), brassM, sd * 0.525, y + e * 0.037, fz + 0.012); }); });
        add(wd, lathe([[0, 0], [0.012, 0], [0.012, 0.004], [0.006, 0.01], [0.006, 0.016], [0.014, 0.026], [0.012, 0.034], [0, 0.036]], 16).rotateX(Math.PI / 2), brassM, sd * 0.045, 1.2, fz + 0.014);
        var dx2 = sd * 0.28; add(wd, rbox(0.1, 0.04, 0.004, 0.012), brassM, dx2, 0.275, fz + 0.026); [-1, 1].forEach(function (e) { add(wd, new THREE.SphereGeometry(0.007, 8, 6), brassM, dx2 + e * 0.035, 0.28, fz + 0.03); });
        add(wd, new THREE.TorusGeometry(0.035, 0.0045, 6, 18, Math.PI), brassM, dx2, 0.28, fz + 0.034, 0, 0, Math.PI);
      });
      add(wd, new THREE.CylinderGeometry(0.008, 0.008, 1.45, 10), ebV, 0, 1.135, fz + 0.016);
      add(wd, rbox(0.034, 0.075, 0.004, 0.012), brassM, 0.03, 1.08, fz + 0.016); add(wd, new THREE.CylinderGeometry(0.004, 0.004, 0.006, 8).rotateX(Math.PI / 2), std({ color: '#050404', roughness: 1 }), 0.03, 1.09, fz + 0.018); add(wd, new THREE.BoxGeometry(0.003, 0.012, 0.006), std({ color: '#050404', roughness: 1 }), 0.03, 1.082, fz + 0.018);
      eb(1.05, 0.03, 0.022, 0.004, 0, 0.395, fz - 0.002);
      eb(1.03, 0.21, 0.024, 0.004, 0, 0.27, fz + 0.002); eb(0.95, 0.15, 0.012, 0.01, 0, 0.27, fz + 0.016); gline(0, 0.27, fz + 0.0225, 0.89, 0.1);
      add(wd, rbox(0.03, 0.045, 0.004, 0.01), brassM, 0, 0.27, fz + 0.024);
      eb(WW - 0.02, 0.12, 0.03, 0.004, 0, TOP - 0.07, fz - 0.012);
      add(wd, new THREE.SphereGeometry(0.014, 14, 10).scale(1, 1, 0.6), ebM, 0, TOP - 0.07, fz + 0.007);
      for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; add(wd, new THREE.SphereGeometry(0.013, 10, 8).scale(1.5, 0.7, 0.45), ebM, Math.cos(a) * 0.024, TOP - 0.07 + Math.sin(a) * 0.024, fz + 0.004, 0, 0, a); }
      add(wd, new THREE.TorusGeometry(0.043, 0.0024, 6, 32), giltM, 0, TOP - 0.07, fz + 0.004);
      var wdn = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.022, 0.02), ebM, 48), nd2 = 0;
      for (var x = -WW / 2 + 0.03; x <= WW / 2 - 0.03 && nd2 < 48; x += 0.032) { bmx2.position.set(x, TOP - 0.003, fz + 0.012); bmx2.updateMatrix(); wdn.setMatrixAt(nd2++, bmx2.matrix); }
      wdn.count = nd2; wdn.castShadow = true; wd.add(wdn);
      [[WW + 0.02, 0.03, WD + 0.02, 0.008, TOP + 0.015, 0], [WW + 0.06, 0.022, WD + 0.04, 0.009, TOP + 0.04, 0.01], [WW + 0.1, 0.03, WD + 0.06, 0.012, TOP + 0.066, 0.02], [WW + 0.12, 0.016, WD + 0.07, 0.006, TOP + 0.089, 0.025]].forEach(function (c) { eb(c[0], c[1], c[2], c[3], 0, c[4], c[5] - 0.01); });
      add(wd, new THREE.CylinderGeometry(0.016, 0.016, WW + 0.08, 12).rotateZ(Math.PI / 2), ebM, 0, TOP + 0.053, WD / 2 + 0.01);
      add(wd, rbox(WW + 0.06, 0.004, 0.003, 0.001), giltM, 0, TOP + 0.04, WD / 2 + 0.02 + 0.0015, 0, 0, 0, true);
      [[0, 2.16, 0.55, 0.1, 0.4, '#d8c8b0'], [0.02, 2.255, 0.5, 0.09, 0.38, '#9a86b8'], [-0.01, 2.34, 0.46, 0.08, 0.35, '#c9a0aa']].forEach(function (b) { var bl = rbox(b[2], b[3], b[4], 0.035, 0.004); mUV(bl, 2, 2); var mm = linenM.clone(); mm.color.set(b[5]); add(wd, bl, mm, b[0], b[1], 0); });
      solid(-IW, -IW + 0.65, 0.35 - 0.65, 0.35 + 0.65);

      // Bookcase
      var bc = new THREE.Group(); bc.position.set(-IW + 0.2, 0, 1.9); bc.rotation.y = Math.PI / 2; h.add(bc);
      var BW2 = 1.0, BT = 1.96, BD = 0.36, inM = ebM.clone(); inM.roughness = 0.55; inM.color.set('#c8c0bc');
      function upright(m) { var v = m.clone(); ['map', 'normalMap'].forEach(function (k) { v[k] = m[k].clone(); v[k].center.set(0.5, 0.5); v[k].rotation = Math.PI / 2; v[k].needsUpdate = true; }); return v; }
      var walV = upright(ebM), inV = upright(inM);
      function cb(par, w, ht, d, r, x, y, z, m) { var g = rbox(w, ht, d, r, 0.0006); mUV(g, w > ht ? 1 / 0.9 : 1 / 0.35, w > ht ? 1 / 0.35 : 1 / 0.9, hr(), hr()); var up = ht > w; return add(par, g, m === inM ? (up ? inV : inM) : up ? walV : ebM, x, y, z); }
      cb(bc, BW2 - 0.02, 0.1, BD - 0.04, 0.006, 0, 0.05, -0.01); cb(bc, BW2 + 0.03, 0.028, BD + 0.02, 0.01, 0, 0.11, 0.0); cb(bc, BW2 + 0.01, 0.014, BD + 0.01, 0.006, 0, 0.13, -0.005);
      [-1, 1].forEach(function (sd) {
        cb(bc, 0.03, BT - 0.14, BD - 0.02, 0.004, sd * (BW2 / 2 - 0.015), 0.14 + (BT - 0.14) / 2, -0.01);
        [[0.016, BT - 0.14, 0.05, BD / 2 - 0.035], [0.016, BT - 0.14, 0.05, -BD / 2 + 0.025]].forEach(function (q) { var g = rbox(0.012, q[1], q[2], 0.004); add(bc, g, walV, sd * (BW2 / 2 + 0.003), 0.14 + q[1] / 2, q[3]); });
        [0.2, 1.05, BT - 0.06].forEach(function (y) { add(bc, rbox(0.012, 0.06, BD - 0.1, 0.004), ebM, sd * (BW2 / 2 + 0.003), y, -0.005); });
        cb(bc, 0.055, BT - 0.14, 0.026, 0.006, sd * (BW2 / 2 - 0.0275), 0.14 + (BT - 0.14) / 2, BD / 2 - 0.013);
        var px = sd * (BW2 / 2 - 0.0275);
        cb(bc, 0.07, 0.1, 0.014, 0.004, px, 0.2, BD / 2 + 0.006); cb(bc, 0.078, 0.016, 0.02, 0.005, px, 0.15, BD / 2 + 0.008);
        cb(bc, 0.07, 0.05, 0.014, 0.004, px, BT - 0.17, BD / 2 + 0.006); cb(bc, 0.078, 0.014, 0.02, 0.005, px, BT - 0.14, BD / 2 + 0.008);
        [-0.016, 0, 0.016].forEach(function (dx) { add(bc, new THREE.CylinderGeometry(0.0048, 0.0048, BT - 0.46, 8), walV, px + dx, 0.25 + (BT - 0.46) / 2, BD / 2 + 0.001); });
        var cs = new THREE.Shape(); cs.moveTo(0, 0); cs.lineTo(0, 0.13); cs.lineTo(0.05, 0.13); cs.quadraticCurveTo(0.05, 0.09, 0.03, 0.08); cs.quadraticCurveTo(0.012, 0.07, 0.016, 0.045); cs.quadraticCurveTo(0.02, 0.02, 0.006, 0); cs.lineTo(0, 0);
        add(bc, ext(cs, 0.05, 0.003, 12), ebM, px + 0.025, BT - 0.13, BD / 2, 0, -Math.PI / 2, 0);
        var fs = new THREE.Shape(), fx = BW2 / 2 + 0.01; fs.moveTo(sd * fx, 0); fs.lineTo(sd * fx, 0.1); fs.lineTo(sd * (fx - 0.15), 0.1); fs.lineTo(sd * (fx - 0.15), 0.085); fs.quadraticCurveTo(sd * (fx - 0.09), 0.085, sd * (fx - 0.07), 0.05); fs.quadraticCurveTo(sd * (fx - 0.05), 0.012, sd * (fx - 0.035), 0); fs.lineTo(sd * fx, 0);
        add(bc, ext(fs, 0.03, 0.003, 12), ebM, 0, 0, BD / 2 - 0.035);
        var fs2 = new THREE.Shape(); fs2.moveTo(0, 0); fs2.lineTo(0, 0.1); fs2.lineTo(0.15, 0.1); fs2.lineTo(0.15, 0.085); fs2.quadraticCurveTo(0.09, 0.085, 0.07, 0.05); fs2.quadraticCurveTo(0.05, 0.012, 0.035, 0); fs2.lineTo(0, 0);
        add(bc, ext(fs2, 0.03, 0.003, 12), ebM, sd * (BW2 / 2 - 0.02), 0, BD / 2 - 0.01, 0, Math.PI / 2, 0).position.x = sd * (BW2 / 2 + 0.01) - (sd > 0 ? 0.03 : 0);
      });
      add(bc, new THREE.PlaneGeometry(BW2 - 0.06, BT - 0.14), std({ color: '#0e0a08', roughness: 1 }), 0, 0.14 + (BT - 0.14) / 2, -BD / 2 + 0.004, 0, 0, 0, true);
      for (var k = 0; k < 6; k++) { var pw = (BW2 - 0.06) / 6; cb(bc, pw - 0.004, BT - 0.14, 0.012, 0.002, -(BW2 - 0.06) / 2 + pw * (k + 0.5), 0.14 + (BT - 0.14) / 2, -BD / 2 + 0.012, inM); }
      [0.14, 0.58, 1.02, 1.46].forEach(function (y, n) {
        cb(bc, BW2 - 0.06, 0.026, BD - 0.06, 0.003, 0, y + 0.013, -0.02, inM);
        cb(bc, BW2 - 0.06, 0.042, 0.022, 0.009, 0, y + 0.005, BD / 2 - 0.05);
        if (n) [-1, 1].forEach(function (sd) { [-0.1, 0.08].forEach(function (z) { add(bc, new THREE.CylinderGeometry(0.004, 0.004, 0.02, 6).rotateZ(Math.PI / 2), brassM, sd * (BW2 / 2 - 0.038), y - 0.006, z); }); });
      });
      var ap = new THREE.Shape(), aw = (BW2 - 0.11) / 2, ah = 0.13; ap.moveTo(-aw, 0); ap.lineTo(-aw, ah); ap.lineTo(aw, ah); ap.lineTo(aw, 0); ap.quadraticCurveTo(aw - 0.02, 0.07, aw - 0.12, 0.06); ap.quadraticCurveTo(0, 0.05, -aw + 0.12, 0.06); ap.quadraticCurveTo(-aw + 0.02, 0.07, -aw, 0);
      var apg = ext(ap, 0.022, 0.004, 24); scaleUV(apg, 1.1); add(bc, apg, ebM, 0, BT - ah, BD / 2 - 0.026);
      add(bc, new THREE.SphereGeometry(0.012, 14, 10).scale(1, 1, 0.6), ebM, 0, BT - 0.045, BD / 2 + 0.004);
      for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; add(bc, new THREE.SphereGeometry(0.011, 10, 8).scale(1.5, 0.7, 0.45), ebM, Math.cos(a) * 0.02, BT - 0.045 + Math.sin(a) * 0.02, BD / 2 + 0.001, 0, 0, a); }
      add(bc, new THREE.TorusGeometry(0.036, 0.0022, 6, 32), giltM, 0, BT - 0.045, BD / 2 + 0.001);
      var dn = new THREE.InstancedMesh(new THREE.BoxGeometry(0.016, 0.02, 0.018), ebM, 40), dm = new THREE.Object3D(), nd = 0;
      for (var x = -BW2 / 2 + 0.02; x <= BW2 / 2 - 0.02 && nd < 40; x += 0.03) { dm.position.set(x, BT - 0.003, BD / 2 + 0.01); dm.updateMatrix(); dn.setMatrixAt(nd++, dm.matrix); }
      dn.count = nd; dn.castShadow = true; bc.add(dn);
      add(bc, rbox(BW2 + 0.06, 0.004, 0.003, 0.001), giltM, 0, BT + 0.04, BD / 2 + 0.02 + 0.0015, 0, 0, 0, true);
      add(bc, rbox(BW2 - 0.06, 0.004, 0.003, 0.001), giltM, 0, 0.062, (BD - 0.04) / 2 - 0.01 + 0.0015, 0, 0, 0, true);
      cb(bc, BW2 - 0.06, 0.02, BD - 0.04, 0.004, 0, BT - 0.01, -0.01, inM);
      [[BW2 + 0.02, 0.03, BD + 0.02, 0.008, BT + 0.015, 0.0], [BW2 + 0.06, 0.022, BD + 0.04, 0.009, BT + 0.04, 0.01], [BW2 + 0.1, 0.03, BD + 0.06, 0.012, BT + 0.066, 0.02], [BW2 + 0.12, 0.016, BD + 0.07, 0.006, BT + 0.089, 0.025]].forEach(function (c) { cb(bc, c[0], c[1], c[2], c[3], 0, c[4], c[5] - 0.01); });
      add(bc, new THREE.CylinderGeometry(0.016, 0.016, BW2 + 0.08, 12, 1, false).rotateZ(Math.PI / 2), ebM, 0, BT + 0.053, BD / 2 + 0.01);
      solid(-IW, -IW + 0.45, 1.9 - 0.55, 1.9 + 0.55);

      // TV
      var tv = new THREE.Group(); tv.position.set(-0.75, 0, ID - 0.24); tv.rotation.y = Math.PI; h.add(tv);
      function tb(w, ht, d, r, x, y, z, m) { var g = rbox(w, ht, d, r, 0.0005); mUV(g, w > ht ? 1 / 0.9 : 1 / 0.35, w > ht ? 1 / 0.35 : 1 / 0.9, hr(), hr()); return add(tv, g, m || (ht > w ? ebV : ebM), x, y, z); }
      [[-0.6, -0.18], [0.6, -0.18], [-0.6, 0.18], [0.6, 0.18]].forEach(function (p) { add(tv, lathe([[0, 0], [0.014, 0], [0.016, 0.012], [0.02, 0.05], [0.024, 0.068], [0.026, 0.074], [0.026, 0.08], [0, 0.08]], 20), ebV, p[0], 0, p[1]); add(tv, new THREE.CylinderGeometry(0.0145, 0.0145, 0.012, 16), giltM, p[0], 0.006, p[1]); });
      tb(1.26, 0.025, 0.42, 0.004, 0, 0.0925, 0); tb(1.26, 0.03, 0.43, 0.006, 0, 0.092, 0.002, ebF);
      [-1, 1].forEach(function (sd) { tb(0.025, 0.4, 0.42, 0.004, sd * 0.6175, 0.3, 0); tb(0.02, 0.39, 0.4, 0.003, sd * 0.2, 0.3, -0.005); });
      add(tv, new THREE.BoxGeometry(1.21, 0.4, 0.012), ebF, 0, 0.3, -0.204, 0, 0, 0, true);
      tb(1.33, 0.036, 0.46, 0.01, 0, 0.518, 0, ebF); add(tv, new THREE.CylinderGeometry(0.003, 0.003, 1.3, 8).rotateZ(Math.PI / 2), giltM, 0, 0.505, 0.229);
      tb(0.38, 0.018, 0.38, 0.003, 0, 0.3, -0.005);
      [-1, 1].forEach(function (sd) { var x = sd * 0.4085; tb(0.392, 0.38, 0.022, 0.003, x, 0.3, 0.221); tb(0.3, 0.29, 0.014, 0.008, x, 0.3, 0.233);
        [[0, 0.152, 0.31, 0], [0, -0.152, 0.31, 0], [0.152, 0, 0.3, 1], [-0.152, 0, 0.3, 1]].forEach(function (b) { add(tv, new THREE.CylinderGeometry(0.0035, 0.0035, b[2], 8).rotateZ(b[3] ? 0 : Math.PI / 2), ebV, x + b[0], 0.3 + b[1], 0.233); });
        add(tv, new THREE.CylinderGeometry(0.0016, 0.0016, 0.27, 6).rotateZ(Math.PI / 2), giltM, x, 0.3 + 0.13, 0.2405); add(tv, new THREE.CylinderGeometry(0.0016, 0.0016, 0.27, 6).rotateZ(Math.PI / 2), giltM, x, 0.3 - 0.13, 0.2405);
        add(tv, lathe([[0, 0], [0.008, 0], [0.006, 0.006], [0.004, 0.014], [0.012, 0.022], [0.01, 0.03], [0, 0.032]], 20), giltM, x - sd * 0.16, 0.3, 0.232, Math.PI / 2, 0, 0); });
      [['#2a1830', 0.03, 0.2], ['#1c2a22', 0.026, 0.18], ['#3a2418', 0.032, 0.21], ['#141418', 0.024, 0.17]].forEach(function (b, n) { var bkk = rbox(b[1], b[2], 0.14, 0.003); add(tv, bkk, std({ color: b[0], roughness: 0.7 }), -0.15 + n * 0.034, 0.105 + b[2] / 2, 0.0); add(tv, new THREE.BoxGeometry(b[1] + 0.001, 0.004, 0.141), giltM, -0.15 + n * 0.034, 0.105 + b[2] * 0.8, 0.0); });
      add(tv, lathe([[0, 0], [0.03, 0], [0.05, 0.012], [0.062, 0.04], [0.058, 0.042], [0.046, 0.016], [0, 0.008]], 28), giltM, 0.06, 0.309, 0.02);
      var scr = new THREE.Group(); scr.position.set(0, 0.536, -0.05); tv.add(scr);
      var alM = std({ color: '#1a1a1e', metalness: 0.8, roughness: 0.45, envMap: env, envMapIntensity: 0.45 }), plM = std({ color: '#0d0d0f', metalness: 0.35, roughness: 0.42, envMap: env, envMapIntensity: 0.4 });
      add(scr, rbox(0.38, 0.01, 0.22, 0.004), alM, 0, 0.005, 0); add(scr, rbox(0.07, 0.16, 0.022, 0.008), alM, 0, 0.085, -0.03, -0.06, 0, 0);
      add(scr, rbox(1.0, 0.578, 0.012, 0.004), plM, 0, 0.44, 0); add(scr, rbox(0.72, 0.36, 0.034, 0.014), std({ color: '#141416', roughness: 0.6 }), 0, 0.39, -0.02);
      for (var k = 0; k < 14; k++) add(scr, new THREE.BoxGeometry(0.2, 0.004, 0.004), std({ color: '#050506', roughness: 0.8 }), 0, 0.5 + k * 0.007, -0.038, 0, 0, 0, true);
      var smC = cv(512, 256), smq = smC.getContext('2d'); smq.fillStyle = '#1c1c1c'; smq.fillRect(0, 0, 512, 256); for (var k = 0; k < 40; k++) blob(smq, hr() * 512, hr() * 256, 10 + hr() * 40, '120,120,120', 0.12); for (var k = 0; k < 300; k++) { smq.fillStyle = 'rgba(160,160,160,' + hr() * 0.5 + ')'; smq.fillRect(hr() * 512, hr() * 256, 1, 1); }
      add(scr, new THREE.PlaneGeometry(0.986, 0.556), new THREE.MeshPhysicalMaterial({ color: '#040406', roughnessMap: T(smC), roughness: 1, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.06, envMap: env, envMapIntensity: 0.45 }), 0, 0.444, 0.0062, 0, 0, 0, true);
      add(scr, new THREE.SphereGeometry(0.0018, 8, 6), std({ color: '#300404', emissive: '#ff2010', emissiveIntensity: 1.5 }), 0.0, 0.157, 0.0065, 0, 0, 0, true);
      add(tv, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.2, 0.86, -0.09], [0.24, 0.66, -0.11], [0.3, 0.57, -0.2], [0.32, 0.54, -0.235], [0.32, 0.2, -0.24], [0.3, 0.02, -0.26]].map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); })), 40, 0.0035, 6), std({ color: '#0a0a0b', roughness: 0.6 }), 0, 0, 0);
      var grC = cv(512, 64), gq = grC.getContext('2d'); gq.fillStyle = '#26262a'; gq.fillRect(0, 0, 512, 64); gq.fillStyle = '#060607'; for (var y = 4; y < 64; y += 5) for (var x = (y % 10 ? 2 : 4.5); x < 512; x += 5) { gq.beginPath(); gq.arc(x, y, 1.4, 0, 6.3); gq.fill(); }
      add(tv, rbox(0.62, 0.052, 0.075, 0.018), plM, 0, 0.562, 0.15); add(tv, new THREE.PlaneGeometry(0.58, 0.036), std({ map: T(grC), normalMap: nmap(grC, 2), roughness: 0.75 }), 0, 0.562, 0.1876, 0, 0, 0, true);
      solid(-0.75 - 0.68, -0.75 + 0.68, ID - 0.5, ID);

      // Rug
      (function () {
      var KW = 378, KH = 260, KS = 4, dsC = cv(KW, KH), dq = dsC.getContext('2d'), RW = KW * KS, RH = KH * KS;
      var GOLD = '#86703f', IVO = '#a99c7f', PLUM = '#3a2240', PL2 = '#4f2f52', IND = '#1c1d30', DK = '#110a13', MAD = '#5e2830', TEAL = '#2e4446';
      function star4(c, x, y, s) { c.beginPath(); for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4, rr2 = k % 2 ? s * 0.32 : s; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } c.closePath(); c.fill(); }
      function cres(c, x, y, r, a, col, bg) { c.fillStyle = DK; c.beginPath(); c.arc(x, y, r + 1, 0, 6.29); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill(); c.fillStyle = DK; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, r * 0.9, 0, 6.29); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.46, y + Math.sin(a) * r * 0.46, r * 0.86, 0, 6.29); c.fill(); }
      function ros(x, y, s, c1, c2) { for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; dq.fillStyle = k % 2 ? c1 : DK; dq.beginPath(); dq.ellipse(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * (k % 2 ? 0.4 : 0.5), s * 0.22, a, 0, 6.29); dq.fill(); } dq.fillStyle = c1; for (var k = 0; k < 8; k += 2) { var a = k * Math.PI / 4; dq.beginPath(); dq.ellipse(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.4, s * 0.16, a, 0, 6.29); dq.fill(); } dq.fillStyle = c2; dq.beginPath(); dq.arc(x, y, s * 0.26, 0, 6.29); dq.fill(); }
      function lobe(x, y, r0, amp, n, fill, edge) { dq.beginPath(); for (var k = 0; k <= 96; k++) { var a = k / 96 * 6.283, r = r0 + amp * Math.abs(Math.cos(a * n / 2)); dq.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86); } dq.closePath(); dq.fillStyle = fill; dq.fill(); dq.lineWidth = 2.2; dq.strokeStyle = edge; dq.stroke(); dq.lineWidth = 0.9; dq.strokeStyle = DK; dq.stroke(); }
      dq.fillStyle = DK; dq.fillRect(0, 0, KW, KH); dq.fillStyle = MAD; dq.fillRect(3, 3, KW - 6, KH - 6); dq.fillStyle = DK; dq.fillRect(5, 5, KW - 10, KH - 10); dq.fillStyle = GOLD; for (var x = 4; x < KW - 4; x += 3) { dq.fillRect(x, 3.6, 1.2, 0.9); dq.fillRect(x + 1.5, KH - 4.5, 1.2, 0.9); } for (var y = 4; y < KH - 4; y += 3) { dq.fillRect(3.6, y, 0.9, 1.2); dq.fillRect(KW - 4.5, y + 1.5, 0.9, 1.2); }
      dq.fillStyle = IND; dq.fillRect(6, 6, KW - 12, KH - 12);
      var vine = function (t) { return Math.sin(t * 0.2856) * 5; };
      [[18, 1], [KH - 18, 1], [18, 0], [KW - 18, 0]].forEach(function (e) { var len = e[1] ? KW : KH; dq.strokeStyle = MAD; dq.lineWidth = 1.8; dq.beginPath(); for (var t = 8; t < len - 8; t++) { if (e[1]) dq.lineTo(t, e[0] + vine(t)); else dq.lineTo(e[0] + vine(t), t); } dq.stroke(); dq.fillStyle = TEAL; for (var t = 12; t < len - 12; t += 11) { var o = vine(t); dq.beginPath(); if (e[1]) dq.ellipse(t, e[0] + o + (o > 0 ? -3 : 3), 2.2, 1, 0.6, 0, 6.29); else dq.ellipse(e[0] + o + (o > 0 ? -3 : 3), t, 1, 2.2, 0.6, 0, 6.29); dq.fill(); } });
      for (var t = 22, n = 0; t < KW - 16; t += 22, n++) [18, KH - 18].forEach(function (y) { if (n % 2) ros(t, y, 7, GOLD, MAD); else cres(dq, t, y, 5, y < 50 ? 0.7 : -0.7, GOLD, IND); });
      for (var t = 44, n = 0; t < KH - 38; t += 22, n++) [18, KW - 18].forEach(function (x) { if (n % 2) ros(x, t, 7, GOLD, MAD); else cres(dq, x, t, 5, x < 50 ? 0.7 : 2.45, GOLD, IND); });
      [[29, DK], [30, TEAL], [31, DK], [32, MAD], [34.5, DK], [35, PLUM]].forEach(function (b) { dq.fillStyle = b[1]; dq.fillRect(b[0], b[0], KW - 2 * b[0], KH - 2 * b[0]); });
      dq.fillStyle = GOLD; for (var x = 34, n = 0; x < KW - 34; x += 2.5, n++) if (n % 2) { dq.fillRect(x, 32.8, 1.2, 1.2); dq.fillRect(x, KH - 34, 1.2, 1.2); } for (var y = 34, n = 0; y < KH - 34; y += 2.5, n++) if (n % 2) { dq.fillRect(32.8, y, 1.2, 1.2); dq.fillRect(KW - 34, y, 1.2, 1.2); }
      dq.save(); dq.beginPath(); dq.rect(36, 36, KW - 72, KH - 72); dq.clip(); dq.strokeStyle = PL2; dq.lineWidth = 0.8; for (var d = -KH; d < KW + KH; d += 14) { dq.beginPath(); dq.moveTo(d, 0); dq.lineTo(d + KH, KH); dq.stroke(); dq.beginPath(); dq.moveTo(d, KH); dq.lineTo(d + KH, 0); dq.stroke(); }
      for (var y = 36, r2 = 0; y < KH - 30; y += 7, r2++) for (var x = 36 + (r2 % 2 ? 7 : 0); x < KW - 30; x += 14) { if (r2 % 2 === 0) ros(x, y, 3.6, '#5e3a5c', MAD); else { dq.fillStyle = '#2a1730'; dq.beginPath(); dq.ellipse(x, y, 1.8, 0.8, 0.8, 0, 6.29); dq.fill(); } }
      [[36, 36, 0], [KW - 36, 36, 1], [KW - 36, KH - 36, 2], [36, KH - 36, 3]].forEach(function (c) { dq.save(); dq.beginPath(); dq.ellipse(c[0], c[1], 54, 42, 0, 0, 6.29); dq.fillStyle = IND; dq.fill(); dq.lineWidth = 2.2; dq.strokeStyle = MAD; dq.stroke(); dq.lineWidth = 0.9; dq.strokeStyle = DK; dq.stroke(); dq.clip(); dq.strokeStyle = '#26283e'; dq.lineWidth = 0.8; for (var k = 0; k < 6; k++) { dq.beginPath(); dq.ellipse(c[0], c[1], 10 + k * 7, 8 + k * 5.5, 0, 0, 6.29); dq.stroke(); } dq.restore(); for (var k = 0; k < 4; k++) { var a = (c[2] * 90 + 15 + k * 20) * Math.PI / 180; if (k % 2) ros(c[0] + Math.cos(a) * 30, c[1] + Math.sin(a) * 23, 4.5, GOLD, MAD); else { dq.fillStyle = GOLD; star4(dq, c[0] + Math.cos(a) * 30, c[1] + Math.sin(a) * 23, 2.6); } } });
      dq.restore();
      var MX = KW / 2, MY = KH / 2; dq.fillStyle = GOLD; for (var k = 0; k < 64; k++) { var a = k / 64 * 6.283; dq.fillRect(MX + Math.cos(a) * 105 - 0.5, MY + Math.sin(a) * 72 - 0.5, 1.1, 1.1); }
      [-1, 1].forEach(function (sd) { dq.strokeStyle = MAD; dq.lineWidth = 1.6; dq.beginPath(); dq.moveTo(MX + sd * 52, MY); dq.lineTo(MX + sd * 66, MY); dq.stroke(); dq.beginPath(); dq.moveTo(MX + sd * 66, MY - 9); dq.lineTo(MX + sd * 76, MY); dq.lineTo(MX + sd * 66, MY + 9); dq.lineTo(MX + sd * 58, MY); dq.closePath(); dq.fillStyle = IND; dq.fill(); dq.lineWidth = 1.6; dq.strokeStyle = MAD; dq.stroke(); dq.lineWidth = 0.8; dq.strokeStyle = DK; dq.stroke(); ros(MX + sd * 67, MY, 4.4, GOLD, MAD); });
      lobe(MX, MY, 50, 7, 16, IND, MAD); dq.fillStyle = GOLD; for (var k = 0; k < 16; k++) { var a = (k + 0.5) / 16 * 6.283; star4(dq, MX + Math.cos(a) * 49, MY + Math.sin(a) * 42, 1.8); }
      lobe(MX, MY, 38, 3, 24, '#241a2e', TEAL); for (var k = 0; k < 12; k++) { var a = k / 12 * 6.283; ros(MX + Math.cos(a) * 32, MY + Math.sin(a) * 27.5, 3.2, '#6a4a5a', MAD); }
      cres(dq, MX - 3, MY, 21, -0.5, GOLD, '#241a2e'); dq.fillStyle = MAD; for (var k = 0; k < 9; k++) { var a = Math.PI * 0.52 + k / 8 * Math.PI * 0.96; dq.beginPath(); dq.arc(MX - 3 + Math.cos(a) * 16.5, MY + Math.sin(a) * 16.5, 1, 0, 6.29); dq.fill(); }
      dq.fillStyle = DK; star4(dq, MX + 8, MY - 3, 6.2); dq.fillStyle = IVO; star4(dq, MX + 8, MY - 3, 5); dq.fillStyle = MAD; dq.beginPath(); dq.arc(MX + 8, MY - 3, 1, 0, 6.29); dq.fill();
      for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4, px = MX + Math.cos(a) * 105, py = MY + Math.sin(a) * 72, ph = ((k + 2) % 8) / 8; dq.fillStyle = MAD; for (var m = 0; m < 10; m++) { var b2 = m / 10 * 6.283; dq.beginPath(); dq.arc(px + Math.cos(b2) * 13.2, py + Math.sin(b2) * 13.2, 1.1, 0, 6.29); dq.fill(); } dq.fillStyle = DK; dq.beginPath(); dq.arc(px, py, 11.4, 0, 6.29); dq.fill(); dq.fillStyle = GOLD; dq.beginPath(); dq.arc(px, py, 10.4, 0, 6.29); dq.fill(); dq.fillStyle = '#16121f'; dq.beginPath(); dq.arc(px, py, 9, 0, 6.29); dq.fill();
        var f = Math.cos(ph * 6.283); if (ph) { dq.save(); dq.beginPath(); dq.arc(px, py, 8, 0, 6.29); dq.clip(); dq.fillStyle = IVO; dq.fillRect(ph < 0.5 ? px : px - 8, py - 8, 8, 16); dq.fillStyle = f > 0 ? '#16121f' : IVO; dq.beginPath(); dq.ellipse(px, py, 8 * Math.abs(f) + 0.01, 8, 0, 0, 6.29); dq.fill(); dq.fillStyle = 'rgba(110,95,80,.5)'; for (var m = 0; m < 5; m++) { dq.beginPath(); dq.arc(px + (hr() - 0.5) * 10, py + (hr() - 0.5) * 10, 0.8 + hr() * 1.4, 0, 6.29); dq.fill(); } dq.restore(); } }
      for (var i = 0; i < 28; i++) { var sx = 44 + hr() * (KW - 88), sy = 44 + hr() * (KH - 88); if (Math.hypot((sx - MX) / 1.45, sy - MY) < 82 || Math.hypot((sx - MX) / 1.45, (sy - MY)) > 0 && (sx < 92 || sx > KW - 92) && (sy < 80 || sy > KH - 80)) continue; dq.fillStyle = GOLD; star4(dq, sx, sy, 1.6 + hr()); }
      var dd = dq.getImageData(0, 0, KW, KH).data, rgC = cv(RW, RH), rq = rgC.getContext('2d'), rgH = cv(RW, RH), rh = rgH.getContext('2d'), ci = rq.createImageData(RW, RH), hi = rh.createImageData(RW, RH), cd = ci.data, hd = hi.data;
      var abr = [], av = 0, wr = []; for (var i = 0; i < KW; i++) { if (hr() < 0.04) av = (hr() - 0.5) * 0.16; abr.push(av); } for (var i = 0; i < 5; i++) wr.push([MX + (hr() - 0.5) * 220, MY + (hr() - 0.5) * 120, 18 + hr() * 30]);
      for (var j = 0; j < KH; j++) for (var i = 0; i < KW; i++) { var q = (j * KW + i) * 4, kv = 1 + abr[i] + (hr() - 0.5) * 0.1, w = 0; wr.forEach(function (o) { w += Math.exp(-(Math.pow(i - o[0], 2) + Math.pow(j - o[1], 2)) / (o[2] * o[2])) * 0.5; }); var u = hr(); if (u < 0.12) q = (j * KW + Math.min(KW - 1, Math.max(0, i + (u < 0.06 ? -1 : 1)))) * 4; else if (u < 0.2) q = (Math.min(KH - 1, Math.max(0, j + (u < 0.16 ? -1 : 1))) * KW + i) * 4; var R = dd[q] * (0.96 + hr() * 0.08), G = dd[q + 1] * (0.96 + hr() * 0.08), B = dd[q + 2] * (0.96 + hr() * 0.08), L = (R + G + B) / 3; R += (L - R) * 0.15 + 3; G += (L - G) * 0.15 + 1; B += (L - B) * 0.15; R += (L - R) * w * 0.6 + w * 18; G += (L - G) * w * 0.6 + w * 16; B += (L - B) * w * 0.6 + w * 10;
        for (var b = 0; b < KS; b++) for (var a = 0; a < KS; a++) { var d2 = (Math.pow(a - 1.5, 2) + Math.pow(b - 1.2, 2)) / 4.6, s = kv * (1.03 - d2 * 0.1 - (b === 3 ? 0.03 : 0)) * (0.96 + hr() * 0.08), p = ((j * KS + b) * RW + i * KS + a) * 4; cd[p] = R * s; cd[p + 1] = G * s; cd[p + 2] = B * s; cd[p + 3] = 255; var hv = (1 - d2) * 60 * (1 - w * 0.8) + 100 + (hr() - 0.5) * 70; hd[p] = hd[p + 1] = hd[p + 2] = hv; hd[p + 3] = 255; } }
      rq.putImageData(ci, 0, 0); rh.putImageData(hi, 0, 0);
      for (var i = 0; i < 60000; i++) { var x = hr() * RW, y = hr() * RH, a = hr() * 6.28, l = 2 + hr() * 5, v = hr() < 0.5; rq.strokeStyle = v ? 'rgba(0,0,0,.12)' : 'rgba(255,240,220,.07)'; rq.lineWidth = 0.7; rq.beginPath(); rq.moveTo(x, y); rq.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); rq.stroke(); rh.strokeStyle = v ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.3)'; rh.lineWidth = 0.7; rh.beginPath(); rh.moveTo(x, y); rh.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); rh.stroke(); }
      for (var i = 0; i < 14; i++) blob(rq, hr() * RW, hr() * RH, 60 + hr() * 160, hr() < 0.6 ? '20,12,10' : '120,100,80', 0.06);
      var rgM = std({ map: T(rgC), normalMap: nmap(rgH, 2.4), roughness: 1, metalness: 0 }); rgM.normalScale.set(1.3, 1.3); rgM.envMapIntensity = 0.15;
      var rug = rbox(2.62, 0.012, 1.86, 0.005, 0, 2); mUV(rug, 1 / 2.62, 1 / 1.86, 0.5, 0.5); add(h, rug, rgM, 0.3, 0.006, 0.3, 0, 0, 0, true);
      var kmC = cv(64, 512), kq = kmC.getContext('2d'); kq.fillStyle = '#8c7f64'; kq.fillRect(0, 0, 64, 512); for (var y = 0; y < 512; y += 2) { kq.fillStyle = 'rgba(' + (y % 4 ? '60,40,30' : '230,215,180') + ',.18)'; kq.fillRect(0, y, 64, 1); } kq.fillStyle = 'rgba(58,35,67,.85)'; kq.fillRect(24, 0, 6, 512); kq.fillRect(40, 0, 3, 512); grain(kq, 64, 512, 22);
      var kmM = std({ map: T(kmC), normalMap: nmap(kmC, 2), roughness: 1 }), slM = std({ color: '#160e1a', roughness: 1 });
      [-1, 1].forEach(function (sd) { add(h, rbox(0.04, 0.005, 1.84, 0.002), kmM, 0.3 + sd * 1.33, 0.0026, 0.3, 0, 0, 0, true); });
      [-1, 1].forEach(function (sd) { var sg = new THREE.CylinderGeometry(0.0062, 0.0062, 2.62, 8, 1).rotateZ(Math.PI / 2); add(h, sg, slM, 0.3, 0.0062, 0.3 + sd * 0.928, 0, 0, 0, true); });
      var NB = 44, NT = 8, frg = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 5), std({ color: '#ffffff', roughness: 1 }), NB * NT * 6), knt = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 8, 6), std({ color: '#a89a7a', roughness: 1 }), NB * 2), fm = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), fc = new THREE.Color(), fi = 0;
      function seg(p0, p1) { var dv = p1.clone().sub(p0); fm.position.copy(p0).add(p1).multiplyScalar(0.5); fm.quaternion.setFromUnitVectors(up, dv.clone().normalize()); fm.scale.set(1, dv.length(), 1); fm.updateMatrix(); frg.setMatrixAt(fi, fm.matrix); var l = 0.7 + hr() * 0.25; frg.setColorAt(fi, fc.setRGB(0.78 * l, 0.72 * l, 0.6 * l)); fi++; }
      [-1, 1].forEach(function (sd) { for (var b = 0; b < NB; b++) { var zc = 0.3 - 0.9 + (b + 0.5) / NB * 1.8, x0 = 0.3 + sd * 1.35, kx = x0 + sd * (0.014 + hr() * 0.004), kz = zc + (hr() - 0.5) * 0.006, kp = new THREE.Vector3(kx, 0.0035, kz); fm.position.copy(kp); fm.quaternion.identity(); fm.scale.set(1.2, 0.8, 1); fm.updateMatrix(); knt.setMatrixAt((sd > 0 ? NB : 0) + b, fm.matrix);
        for (var t = 0; t < NT; t++) { var zo = (t - (NT - 1) / 2) / NT * 1.8 / NB, a0 = new THREE.Vector3(x0, 0.004, zc + zo), ln = 0.055 + hr() * 0.035, ang = (hr() - 0.5) * 0.3 + zo * 3, tip = new THREE.Vector3(kx + sd * ln * Math.cos(ang), 0.0018, kz + ln * Math.sin(ang)); seg(a0, kp); seg(kp, tip.clone().lerp(kp, 0.5).add(new THREE.Vector3(0, 0.0012, (hr() - 0.5) * 0.004))); seg(tip.clone().lerp(kp, 0.5), tip); } } });
      frg.count = fi; frg.instanceColor.needsUpdate = true; h.add(frg); h.add(knt);
      })();

      // Fairy lights
      var fbM = std({ color: '#fff0c8', emissive: '#ffd890', emissiveIntensity: 1.2, roughness: 0.3 }), wireM = std({ color: '#3a3a30', roughness: 0.6 });
      var bulbG = new THREE.SphereGeometry(0.014, 8, 6), bmx = new THREE.Object3D();
      [['back', -IW + 0.1, IW - 0.1], ['front', -IW + 0.1, IW - 0.1], ['left', -ID + 0.1, ID - 0.1], ['right', 0.15, ID - 0.1]].forEach(function (sg) {
        var o = walls[sg[0]], len = sg[2] - sg[1], nsw = Math.round(len / 0.9), pts = [];
        for (var i = 0; i <= nsw * 10; i++) { var t = i / (nsw * 10), f = (t * nsw) % 1; pts.push(new THREE.Vector3(sg[1] + len * t, CH - 0.24 - Math.sin(f * Math.PI) * 0.12, 0.05)); }
        add(o, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), nsw * 20, 0.0025, 4), wireM, 0, 0, 0, 0, 0, 0, true);
        var bi = new THREE.InstancedMesh(bulbG, fbM, Math.ceil(pts.length / 3)), n = 0;
        for (var i = 0; i < pts.length; i += 3) { bmx.position.copy(pts[i]).y -= 0.018; bmx.updateMatrix(); bi.setMatrixAt(n++, bmx.matrix); if (i % 9 === 0) hGlow(o, pts[i].x, pts[i].y - 0.02, pts[i].z, 0.22, '#ffd890', 0.28); }
        bi.count = n; o.add(bi);
      });
      [[-2, -1], [2, 1]].forEach(function (p) { var fl2 = new THREE.PointLight('#ffd8a0', 0, 6, 2); fl2.position.set(p[0], CH - 0.5, p[1]); h.add(fl2); lights.push([fl2, 'fairy']); });

      var dPos = new THREE.Vector3(HX + 0.5, 0, HZ + IZ + ID - 0.3), oPos = new THREE.Vector3(HX + DC, 0, HZ + D + 0.6), saved = null, bg = new THREE.Color('#0c0a10'), fade = null, busy = false;
      function go(inside) {
        if (busy || !witch) return; busy = true;
        if (!fade) { fade = document.createElement('div'); fade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s;z-index:50'; document.body.appendChild(fade); }
        fade.style.opacity = 1;
        setTimeout(function () {
          home.on = inside; h.visible = inside;
          lights.forEach(function (L) { L[0].visible = inside; });
          if (inside) {
            saved = { dist: cam.dist, pitch: cam.pitch, yaw: cam.yaw, hemi: hemi.intensity, hc: hemi.color.clone(), hg: hemi.groundColor.clone(), sun: sun.intensity };
            cam.dist = 5.2; cam.pitch = 0.9; cam.yaw = 0; sun.intensity = 0; sun.castShadow = false; hemi.color.set('#ffe6cc'); hemi.groundColor.set('#3a2a22'); camera.far = 80; camera.updateProjectionMatrix();
            witch.place(dPos.x, dPos.z - 0.5, Math.PI);
          } else {
            cam.dist = saved.dist; cam.pitch = saved.pitch; cam.yaw = saved.yaw; sun.intensity = saved.sun; sun.castShadow = true; hemi.intensity = saved.hemi; hemi.color.copy(saved.hc); hemi.groundColor.copy(saved.hg); camera.far = 2000; camera.updateProjectionMatrix();
            witch.place(oPos.x, oPos.z + 0.2, 0);
          }
          var p = witch.position(); camLook.set(p.x, p.y + 0.95, p.z);
          setTimeout(function () { fade.style.opacity = 0; busy = false; }, 120);
        }, 360);
      }
      var cv3 = new THREE.Vector3();
      var home = {
        on: false, y: IY, bg: bg,
        walk: function (x, z) { var lx = x - h.position.x, lz = z - h.position.z; if (Math.abs(lx) > IW - 0.28 || Math.abs(lz) > ID - 0.28) return false; for (var i = 0; i < boxes.length; i++) { var b = boxes[i]; if (lx > b[0] - 0.22 && lx < b[1] + 0.22 && lz > b[2] - 0.22 && lz < b[3] + 0.22) return false; } return true; },
        door: function (x, z) { if (home.on ? Math.hypot(x - dPos.x, z - dPos.z) < 1.3 : Math.hypot(x - oPos.x, z - oPos.z) < 1.4) { go(!home.on); return true; } return false; },
        update: function (t) {
          if (!home.on) return;
          var sk = skyColour(minutes), day = Math.max(0, Math.min(1, ((sk.r * 0.3 + sk.g * 0.5 + sk.b * 0.2) - 0.18) / 0.5)), fl = 0.85 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.05 * Math.sin(t * 23);
          hemi.intensity = 0.1 + day * 0.32;
          lights.forEach(function (L) { var o = L[0]; if (L[1] === 'day') o.intensity = day * 1.6; else if (L[1] === 'fire') o.intensity = 2.2 * fl; else o.intensity = 0.35 + (1 - day) * 0.35; });
          outM.color.setRGB(0.12 + day * 0.88, 0.14 + day * 0.86, 0.26 + day * 0.74); curtM.emissiveIntensity = day * 0.1;
          hFlames.forEach(function (f, k) { var s = f[3], n = 0.85 + 0.15 * Math.sin(t * (f[5] ? 7 : 11) + f[4]) * Math.sin(t * 3.3 + f[4] * 2); f[0].scale.set(s * 0.5 * (0.9 + 0.1 * Math.sin(t * 13 + k)), s * n, 1); f[0].position.set(f[1] + (f[5] ? Math.sin(t * 5 + f[4]) * 0.012 : Math.sin(t * 7 + f[4]) * 0.002), f[2] + s * (n - 1) * 0.3, f[0].position.z); f[0].material.opacity = f[5] ? 0.75 + 0.25 * n : 0.95; });
          hGlows.forEach(function (gw) { gw[0].material.opacity = gw[1] * (0.6 + (1 - day) * 0.6) * (0.85 + 0.15 * Math.sin(t * 2.1 + gw[2])); });
          fbM.emissiveIntensity = 0.7 + (1 - day) * 0.8;
          cam.dist = Math.min(cam.dist, 6.5); cam.pitch = Math.max(cam.pitch, 0.5);
          cv3.copy(camera.position).sub(h.position);
          walls.front.visible = cv3.z < ID + 0.1; walls.back.visible = cv3.z > -ID - 0.1; walls.right.visible = cv3.x < IW + 0.1; walls.left.visible = cv3.x > -IW - 0.1;
          fpg.visible = walls.right.visible; dg.visible = walls.front.visible; tv.visible = true;
          ceil.forEach(function (c) { c.visible = cv3.y < CH - 0.05; });
        }
      };
      return home;
    })();

    return {
      home: home,
      blocks: function (x, z) { var lx = x - HX, lz = z - HZ; return (Math.abs(lx) < W + 0.35 && Math.abs(lz) < D + 0.35) || Math.hypot(lx - TXl, lz - TZl) < TR + 0.35 || (lx > W && lx < W + 1.1 && lz > CZ - 0.8 && lz < CZ + 0.8) || Math.hypot(lx - DC + 1.25, lz - SZ + 0.15) < 0.2 || Math.hypot(lx - DC - 1.25, lz - SZ + 0.15) < 0.2; },
      step: function (x, z) { var lx = x - HX - DC, lz = z - HZ - D; if (Math.abs(lx) > 0.9 || lz < 0 || lz > SZ - D) return -1e9; return F - Math.max(0, Math.ceil((lz - 0.55) / 0.36)) * RISE; },
      update: function (t, dt) {
        home.update(t);
        var bg = scene.background, nk = 1 - Math.min(1, (bg.r * 0.3 + bg.g * 0.5 + bg.b * 0.2) * 1.8), fl2 = 0.92 + 0.08 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1);
        roomMs.forEach(function (m) { m.color.setScalar((0.32 + nk * 1.13) * fl2); });
        lamp.intensity = nk * 1.8 * fl2; bellM.emissiveIntensity = 0.06 + nk * 0.5;
        glows.forEach(function (gw) { gw[0].material.opacity = gw[1] * (0.45 + nk * 0.9) * (0.8 + 0.2 * Math.sin(t * 1.7 + gw[2])); });
        flames.forEach(function (f) { var k = 0.85 + 0.15 * Math.sin(t * 2.3 + f[3]) * Math.sin(t * 5.1 + f[3]); f[0].scale.setScalar(k); f[0].position.y = 0.18 + Math.sin(t * 1.4 + f[3]) * 0.012; f[1].position.y = f[2].position.y = f[0].position.y; });
        mush.forEach(function (m, k) { m.color.setHSL(0.63, 0.9, 0.55 + 0.12 * Math.sin(t * 1.1 + k) + nk * 0.1); });
        var cc = bgeo.attributes.color;
        bulbC.forEach(function (c, k) { var tw2 = 0.94 + 0.06 * Math.sin(t * 9 + k * 2.1) * Math.sin(t * 3.3 + k); cc.setXYZ(k, c.r * tw2, c.g * tw2, c.b * tw2); });
        cc.needsUpdate = true; bulbGlow.material.opacity = 0.08 + nk * 0.6; filM.color.setRGB(1, 0.69, 0.31).multiplyScalar(0.7 + nk * 1.6); hazeM.opacity = 0.12 + nk * 0.5; stringL.forEach(function (L) { L.intensity = nk * 0.5; });
        smoke.forEach(function (p) {
          p.life += dt; if (p.life > 6) p.life -= 6; var f = p.life / 6, o = pots[p.pot];
          p.s.position.set(o.x + p.dx * f + wind.x * p.life * (0.4 + f), o.y + p.life * 0.42 - f * f * 0.5, o.z + wind.z * p.life + Math.sin(p.life * 0.9 + p.rot) * 0.06);
          p.s.scale.setScalar(0.18 + f * 1.5); p.s.material.rotation = p.rot + p.life * 0.15; p.s.material.opacity = Math.min(1, f * 8) * (1 - f) * 0.42;
        });
      }
    };
  })();

  // The Witch
  var witch = null;
  var MODEL_URLS = [window.EVERDAWN_MODEL_URL,
    'https://raw.githubusercontent.com/8rkggbb6zw-oss/-/claude/coding-conversation-f08c0n/Witch.vrm',
    'https://cdn.jsdelivr.net/gh/8rkggbb6zw-oss/-@claude/coding-conversation-f08c0n/Witch.vrm'].filter(Boolean);

  function loadWitch(n) {
    if (!THREE.GLTFLoader) { console.warn('Everdawn: GLTFLoader is missing'); return; }
    if (n >= MODEL_URLS.length * 2) { toast('Your witch could not be loaded.'); return; }
    new THREE.GLTFLoader().load(MODEL_URLS[n % MODEL_URLS.length], function (gltf) {
      try { witch = makeWitch(gltf); } catch (err) { console.error(err); }
    }, undefined, function () { setTimeout(function () { loadWitch(n + 1); }, n + 1 >= MODEL_URLS.length ? 2500 : 0); });
  }

  function makeWitch(gltf) {
    var root = gltf.scene, json = gltf.parser.json, vrm = json.extensions && json.extensions.VRMC_vrm;
    if (!vrm) throw new Error('Witch.vrm is not a VRM 1.0 model');
    var holder = new THREE.Group(); holder.add(root); scene.add(holder);
    root.updateMatrixWorld(true);

    // Soft cel shading that still takes the world's light and shade
    var GRAD = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 215, 215, 215, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter; GRAD.needsUpdate = true;
    var meshes = [];
    function toon(m) {
      if (/Eye(Iris|Highlight|White)/.test(m.name)) return m;
      return new THREE.MeshToonMaterial({ name: m.name, color: m.color, map: m.map, gradientMap: GRAD, transparent: m.transparent, alphaTest: m.alphaTest,
        side: m.side, depthWrite: m.depthWrite, opacity: m.opacity, emissive: 0xffffff, emissiveMap: m.map, emissiveIntensity: 0.18,
        skinning: m.skinning, morphTargets: !!m.morphTargets });
    }
    root.traverse(function (o) {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; meshes.push(o);
      var mats = (Array.isArray(o.material) ? o.material : [o.material]).map(toon);
      o.material = mats.length === 1 ? mats[0] : mats;
      if (/Face|Eye|Brow|Lash/.test(o.name)) o.renderOrder = 2;
    });

    // Her bones, and a way to turn them from her standing pose
    var names = json.nodes.map(function (nd) { return THREE.PropertyBinding.sanitizeNodeName(nd.name || ''); });
    var B = {};
    Object.keys(vrm.humanoid.humanBones).forEach(function (k) { B[k] = root.getObjectByName(names[vrm.humanoid.humanBones[k].node]); });
    var rest = new Map(), rootQi = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    Object.keys(B).forEach(function (k) { var o = B[k]; if (o) rest.set(o, { local: o.quaternion.clone(), model: rootQi.clone().multiply(o.getWorldQuaternion(new THREE.Quaternion())) }); });
    var qa = new THREE.Quaternion(), ea = new THREE.Euler();
    function pose(o, d) { var r = o && rest.get(o); if (!r) return; qa.copy(r.model).invert().multiply(d).multiply(r.model); o.quaternion.copy(r.local).multiply(qa); }
    function E(x, y, z) { return new THREE.Quaternion().setFromEuler(ea.set(x, y, z)); }

    // Her face: blinking
    function exprBinds(name) {
      var e = vrm.expressions && vrm.expressions.preset && vrm.expressions.preset[name], out = [];
      if (!e || !e.morphTargetBinds) return out;
      e.morphTargetBinds.forEach(function (b) {
        var nd = root.getObjectByName(names[b.node]); if (!nd) return;
        nd.traverse(function (m) { if (m.isMesh && m.morphTargetInfluences) out.push([m, b.index, b.weight]); });
      });
      return out;
    }
    var blinkBinds = exprBinds('blink');
    function blink(v) { blinkBinds.forEach(function (b) { if (b[1] < b[0].morphTargetInfluences.length) b[0].morphTargetInfluences[b[1]] = b[2] * v; }); }

    // Standing on the farm
    var x = 0, z = 0, heading = 0, speed = 0, phase = 0, walkW = 0, holding = null, holdW = 0;
    // What she holds: a Dawn Petal pinched between thumb and finger
    var heldPetal = makePetal(); heldPetal.visible = false; scene.add(heldPetal);
    function tipOf(bone, out) { var p = bone.getWorldPosition(new THREE.Vector3()), q = bone.parent.getWorldPosition(new THREE.Vector3()); return out.copy(p).addScaledVector(p.sub(q).normalize(), 0.012); }   // a fingertip's pad, just past its last joint
    var hv = new THREE.Vector3(), hv2 = new THREE.Vector3(), hUp = new THREE.Vector3(), hFw = new THREE.Vector3(), hSd = new THREE.Vector3(), hM = new THREE.Matrix4();
    var hipsRestY = B.hips ? B.hips.position.y : 0;
    holder.position.set(x, floorAt(x, z), z);
    var nextBlink = 2, blinkT = -1;
    var WALK = 4.4, STRIDE = 2.9;

    return {
      group: holder,
      update: function (t, dt, mx, mz) {
        // Moving: ease up to walking pace, turn smoothly toward where she's heading, stay on the farm
        var want = Math.min(1, Math.hypot(mx, mz));
        if (want > 0.05) {
          var target = Math.atan2(mx, mz), diff = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
          heading += diff * Math.min(1, dt * 8);
        }
        var turning = want > 0.05 ? Math.abs(Math.atan2(Math.sin(Math.atan2(mx, mz) - heading), Math.cos(Math.atan2(mx, mz) - heading))) : 0;
        var goal = WALK * want * Math.max(0.25, 1 - turning / 1.6);
        speed += (goal - speed) * Math.min(1, dt * (goal > speed ? 4 : 6));
        var nx = x + Math.sin(heading) * speed * dt, nz = z + Math.cos(heading) * speed * dt;
        if (cottage.home.on ? cottage.home.walk(nx, nz) : insideFarm(nx, nz, FARM - 0.5, 6.5) && !dawn.blocks(nx, nz) && !cottage.blocks(nx, nz) && pond.walkable(nx, nz)) { x = nx; z = nz; } else speed *= 0.5;
        phase += (speed * dt / STRIDE) * Math.PI * 2;
        walkW += (Math.min(1, speed / (WALK * 0.6)) - walkW) * Math.min(1, dt * 6);
        var W = walkW, I = 1 - W, p = phase;
        holder.rotation.y = heading;
        holder.position.set(x, floorAt(x, z), z);

        // Hips: rising over each step and sinking between, rolling toward the standing leg, turning with the stride
        if (B.hips) B.hips.position.y = hipsRestY + W * (0.018 * Math.cos(2 * p) - 0.022);
        pose(B.hips, E(0.03 * W, -0.09 * Math.sin(p) * W, 0.035 * Math.sin(p) * W));

        // Body: breathing when still; walking, a slight lean and the chest turning against the hips
        var br = Math.sin(t * 1.4) * I;
        pose(B.spine, E(0.01 * br + 0.035 * W, 0.05 * Math.sin(p) * W, -0.02 * Math.sin(p) * W));
        pose(B.chest, E(0.015 * br + 0.02 * W, 0.07 * Math.sin(p) * W, 0));

        // Legs: thigh swinging through, knee folding to lift the foot then straightening to land heel first,
        // ankle pushing off at the back
        [[B.leftUpperLeg, B.leftLowerLeg, B.leftFoot, B.leftToes, 0], [B.rightUpperLeg, B.rightLowerLeg, B.rightFoot, B.rightToes, Math.PI]].forEach(function (L, k) {
          var q = p + L[4], sw = Math.sin(q), c = Math.cos(q);
          var thigh = -0.46 * sw - 0.04, knee = 0.1 + 1.0 * Math.pow(Math.max(0, c), 1.6) + 0.12 * Math.max(0, sw);
          var ankle = -0.22 * Math.max(0, sw) * Math.max(0, -c * 0.5 + 0.5) + 0.32 * Math.pow(Math.max(0, -sw), 2) - 0.25 * Math.max(0, c) * 0.6;
          var idleThigh = k ? -0.06 : 0, idleKnee = k ? 0.12 : 0;
          pose(L[0], E(thigh * W + idleThigh * I, (k ? -0.08 : 0) * I, (k ? 0.02 : 0) * I));
          pose(L[1], E(knee * W + idleKnee * I, 0, 0));
          pose(L[2], E(ankle * W, 0, 0));
          pose(L[3], E(-0.35 * Math.pow(Math.max(0, -sw), 3) * W, 0, 0));
        });

        // Arms
        var pa = p - 0.45, jit = 1 + 0.1 * Math.sin(t * 0.7);
        [[B.leftShoulder, B.leftUpperArm, B.leftLowerArm, B.leftHand, 1], [B.rightShoulder, B.rightUpperArm, B.rightLowerArm, B.rightHand, -1]].forEach(function (a) {
          var s = a[4], sway = Math.sin(t * 1.4 + s * 0.6) * 0.015 * I;
          var sn = s * Math.sin(pa), lag = s * Math.sin(pa - 0.9), lag2 = s * Math.sin(pa - 1.5);
          var swing = (sn < 0 ? 0.2 : 0.13) * sn * W * jit;
          var h = s < 0 ? holdW : 0, hs = 1 - h * 0.8;                     // the hand holding something stays up in front of her
          pose(a[0], E(0.03 * swing * hs, 0, -s * 0.09));
          pose(a[1], E(-0.1 + swing * hs + h * HOLD[0], h * HOLD[1], -s * (1.2 + sway) + h * HOLD[2]));
          pose(a[2], E(0, -s * (0.22 + 0.16 * W * (0.5 - 0.5 * lag)) * (1 - h) + h * HOLD[3], 0));
          pose(a[3], E(0.12 * lag2 * W * hs + h * HOLD[4], -s * (0.2 + 0.06 * W) * (1 - h) + h * HOLD[5], -s * (0.1 + 0.05 * W) * (1 - h) + h * HOLD[6]));
        });

        // Fingers: a gentle pinch round the petal, the others softly curled
        holdW += ((holding ? 1 : 0) - holdW) * Math.min(1, dt * 6);
        FINGERS.forEach(function (f) { var c = holdW * f[1]; [0, 1, 2].forEach(function (j) { pose(B['right' + f[0] + ['Proximal', 'Intermediate', 'Distal'][j]] || B['right' + f[0] + ['Metacarpal', 'Proximal', 'Distal'][j]], E(f[2] * c, f[3] * c, f[4] * c * (j ? 0.8 : 1))); }); });
        if (holding && holdW > 0.5 && B.rightThumbDistal && B.rightIndexDistal) {
          holder.updateMatrixWorld(true);
          tipOf(B.rightThumbDistal, hv); tipOf(B.rightIndexDistal, hv2);       // the pads of her thumb and first finger
          var pinch = hv.clone().lerp(hv2, 0.5), face = hv.clone().sub(hv2).normalize();   // the petal lies flat between them
          B.rightHand.getWorldPosition(hFw); hUp.copy(pinch).sub(hFw).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.35);   // pointing out past her fingertips, a little upward
          hUp.addScaledVector(face, -hUp.dot(face)).normalize();
          var side = new THREE.Vector3().crossVectors(hUp, face).normalize();
          hM.makeBasis(side, hUp, face); heldPetal.quaternion.setFromRotationMatrix(hM);
          heldPetal.position.copy(pinch).addScaledVector(hUp, -0.009);          // its narrow base held between them
          heldPetal.visible = true;
        } else heldPetal.visible = false;

        // Head: steady, looking ahead, settling against the bob of each step
        pose(B.neck, E(0.02 - 0.01 * W, (0.03 * Math.sin(t * 0.3)) * I - 0.04 * Math.sin(p) * W, 0));
        pose(B.head, E(0.04 - 0.02 * W - 0.01 * Math.cos(2 * p) * W, (0.05 * Math.sin(t * 0.3 + 1)) * I - 0.03 * Math.sin(p) * W, 0.05 * I));

        nextBlink -= dt;
        if (nextBlink <= 0) { blinkT = 0; nextBlink = 2 + Math.random() * 3.5; }
        if (blinkT >= 0) { blinkT += dt; var bv = blinkT < 0.08 ? blinkT / 0.08 : Math.max(0, 1 - (blinkT - 0.08) / 0.1); blink(bv); if (blinkT > 0.2) { blink(0); blinkT = -1; } }
      },
      position: function () { return holder.position; },
      place: function (nx, nz, hd) { x = nx; z = nz; if (hd !== undefined) heading = hd; holder.position.set(x, floorAt(x, z), z); holder.rotation.y = heading; },
      hold: function (id) { holding = id; }
    };
  }
  loadWitch(0);

  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // Messages
  var toastTimer = 0;
  function toast(text, seconds) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, (seconds || 2.4) * 1000);
  }

  // Time
  var MINUTES_PER_SECOND = 1.4;
  var day = 1;
  var minutes = 6 * 60;

  function clockText(m) {
    var h = Math.floor(m / 60) % 24, mm = Math.floor(m % 60 / 10) * 10;
    var am = h < 12, h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + (mm < 10 ? '0' : '') + mm + '<small>' + (am ? 'A·M' : 'P·M') + '</small>';
  }
  function showTime() {
    clockEl.innerHTML = clockText(minutes);
    var h = minutes / 60 % 24, stat = $('timeStat');
    var part = h >= 5 && h < 7.5 ? 'dawn' : h >= 7.5 && h < 17.5 ? 'day' : h >= 17.5 && h < 20 ? 'dusk' : 'night';
    ['dawn', 'day', 'dusk', 'night'].forEach(function (p) { stat.classList.toggle(p, p === part); });
    var size = day >= 100 ? 16 : 22;
    [dayEl, $('dayShade')].forEach(function (el) { el.textContent = day; el.setAttribute('font-size', size); });
    $('dayNext').textContent = day + 1;
  }

  // Sky colour
  var SKY = [
    [0, '#1a1840'], [5, '#2a2660'], [6, '#f6b8a8'], [8, '#9fd8ff'],
    [17, '#9fd8ff'], [19, '#f4a6a0'], [20.5, '#3a2f70'], [24, '#1a1840']
  ];
  var skyA = new THREE.Color(), skyB = new THREE.Color();
  function skyColour(m) {
    var h = (m / 60) % 24;
    for (var i = 0; i < SKY.length - 1; i++) {
      if (h >= SKY[i][0] && h <= SKY[i + 1][0]) {
        var t = (h - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]);
        skyA.set(SKY[i][1]); skyB.set(SKY[i + 1][1]);
        return skyA.lerp(skyB, t);
      }
    }
    return skyA.set(SKY[0][1]);
  }

  function newDay(fainted) {
    day += 1;
    minutes = 6 * 60;
    mana = MANA_MAX;
    showMana();
    showTime();
    var cal = $('dayCal');
    cal.classList.remove('flip'); void cal.getBoundingClientRect(); cal.classList.add('flip');
    toast(fainted ? 'You were so tired you fell asleep. Good morning!' : 'Good morning! Day ' + day + '.', 3.2);
  }

  // Mana
  var MANA_MAX = 100;
  var mana = MANA_MAX;
  function showMana() {
    manaEl.style.width = (mana / MANA_MAX * 100) + '%';
    manaNumEl.textContent = Math.round(mana) + ' / ' + MANA_MAX;
  }
  // Dawn Tree Gives Mana
  var manaBar = manaEl.closest('.mana'), filling = false, chimeT = 0, audio = null;
  function wakeAudio() { if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)(); if (audio && audio.state === 'suspended') audio.resume(); }
  window.addEventListener('pointerdown', wakeAudio); window.addEventListener('keydown', wakeAudio);
  function chime(freq, vol, len) {
    if (!audio || audio.state !== 'running') return;
    var t0 = audio.currentTime;
    [1, 2.76, 5.4].forEach(function (h, i) {
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = freq * h;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol / (1 + i * 2.5), t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len / (1 + i));
      o.connect(g); g.connect(audio.destination); o.start(t0); o.stop(t0 + len);
    });
  }
  function treeMana(t, dt) {
    var p = witch ? witch.position() : null, near = !!p && dawn.near(p.x, p.z), want = near && mana < MANA_MAX;
    if (want) {
      if (!filling) toast('The Dawn Tree is restoring your mana.');
      mana = Math.min(MANA_MAX, mana + 32 * dt); showMana();
      chimeT -= dt;
      if (chimeT <= 0) { chimeT = 0.22; chime(520 + 400 * mana / MANA_MAX + Math.random() * 30, 0.05, 0.9); }
      if (mana >= MANA_MAX) { toast('Your mana is full.'); [784, 988, 1175].forEach(function (f, i) { setTimeout(function () { chime(f, 0.07, 1.6); }, i * 110); }); }
    }
    filling = want; manaBar.classList.toggle('filling', want);
    dawn.feed(want, t, dt, p ? p.x : 0, p ? p.y + 1.1 : 0, p ? p.z : 0);
  }

  // Dawn Petal icon
  function petalPaint(S, flat) {
    var c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), k = S * 0.92;
    g.translate(S / 2, S / 2); g.scale(k, k);
    g.beginPath(); g.moveTo(0, 0.47);
    g.bezierCurveTo(0.1, 0.4, 0.31, 0.2, 0.33, -0.08); g.bezierCurveTo(0.35, -0.33, 0.2, -0.45, 0.08, -0.43);
    g.quadraticCurveTo(0.03, -0.42, 0, -0.35); g.quadraticCurveTo(-0.03, -0.42, -0.08, -0.43);
    g.bezierCurveTo(-0.2, -0.45, -0.35, -0.33, -0.33, -0.08); g.bezierCurveTo(-0.31, 0.2, -0.1, 0.4, 0, 0.47);
    g.fillStyle = '#fff'; g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
    var img = g.getImageData(0, 0, S, S), D = img.data;
    for (var y = 0; y < S; y++) {
      var x0 = S, x1 = -1;
      for (var x = 0; x < S; x++) if (D[(y * S + x) * 4 + 3] > 0) { if (x < x0) x0 = x; x1 = x; }
      if (x1 < 0) continue;
      var mid = (x0 + x1) / 2, hw = Math.max(1, (x1 - x0) / 2), v = (S / 2 + 0.47 * k - y) / (0.82 * k);
      for (var x2 = x0; x2 <= x1; x2++) {
        var o = (y * S + x2) * 4, al = D[o + 3] / 255; if (!al) continue;
        var u = (x2 - mid) / hw, cup = Math.sqrt(Math.max(0, 1 - u * u));
        var ang = Math.atan2((x2 - S / 2) / k, Math.max(0.02, v + 0.06));
        var vein = Math.pow(Math.abs(Math.cos(ang * 21)), 30) * 0.06 * (1 - v * 0.5) + Math.pow(Math.abs(Math.cos(ang * 7.5)), 60) * 0.05;
        var light = flat ? 0.95 - vein * 1.4 : 0.5 + 0.46 * cup - 0.2 * u + 0.08 * v - vein;   // lit from the upper left, shaded where it curls away
        var blush = Math.max(0, 1 - v * 2.2), pearl = Math.max(0, v - 0.45) * 1.6;
        var R = 250 - blush * 50, G = 146 - blush * 104 + pearl * 48, B = 186 - blush * 62 + pearl * 26;
        var rim = Math.pow(Math.abs(u), 10) * (flat ? 0.5 : 1);                             // a thin bright edge where light comes through
        R = R * light + rim * 40; G = G * light + rim * 46; B = B * light + rim * 40;
        var n = ((Math.sin(x2 * 12.9898 + y * 78.233) * 43758.5453) % 1) * 5;
        D[o] = Math.min(255, R + n); D[o + 1] = Math.min(255, G + n); D[o + 2] = Math.min(255, B + n); D[o + 3] = 255 * al * (0.93 + 0.07 * cup);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }
  function petalIcon() {
    var S = 192, c = petalPaint(S, false);
    var out = document.createElement('canvas'); out.width = out.height = S; var q = out.getContext('2d');
    q.translate(S / 2, S / 2); q.rotate(-0.5); q.translate(-S / 2, -S / 2);
    q.shadowColor = 'rgba(40,0,30,.55)'; q.shadowBlur = 12; q.shadowOffsetX = 4; q.shadowOffsetY = 7; q.drawImage(c, 0, 0);
    q.shadowColor = 'transparent';
    q.globalCompositeOperation = 'source-atop';                           // a satin sheen down the curve
    var sh = q.createLinearGradient(S * 0.38, 0, S * 0.56, 0); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,240,248,.3)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = sh; q.fillRect(0, 0, S, S); q.globalCompositeOperation = 'source-over';
    var dx = S * 0.47, dy = S * 0.42, dr = S * 0.05;                       // a dewdrop
    q.fillStyle = 'rgba(110,10,60,.3)'; q.beginPath(); q.ellipse(dx + 2.5, dy + 3.5, dr * 1.05, dr * 0.9, 0, 0, 6.29); q.fill();
    var dg = q.createRadialGradient(dx + dr * 0.25, dy + dr * 0.35, dr * 0.1, dx, dy, dr);
    dg.addColorStop(0, 'rgba(255,235,244,.9)'); dg.addColorStop(0.6, 'rgba(240,150,190,.45)'); dg.addColorStop(1, 'rgba(170,40,100,.7)');
    q.fillStyle = dg; q.beginPath(); q.ellipse(dx, dy, dr, dr * 0.88, 0, 0, 6.29); q.fill();
    q.fillStyle = 'rgba(255,255,255,.95)'; q.beginPath(); q.ellipse(dx - dr * 0.38, dy - dr * 0.36, dr * 0.3, dr * 0.17, -0.7, 0, 6.29); q.fill();
    return out.toDataURL('image/png');
  }
  var ITEMS = { petal: { name: 'Dawn Petal', icon: null } };
  function itemIcon(id) { var it = ITEMS[id]; if (!it.icon) it.icon = petalIcon(); return it.icon; }

  // Hotbar
  var HOTBAR_SIZE = 6;
  var selected = 0, bag = [];
  function addItem(id, n) {
    for (var i = 0; i < HOTBAR_SIZE; i++) if (bag[i] && bag[i].id === id) { bag[i].count += n; buildHotbar(); return true; }
    for (var j = 0; j < HOTBAR_SIZE; j++) if (!bag[j]) { bag[j] = { id: id, count: n }; buildHotbar(); return true; }
    return false;
  }
  function buildHotbar() {
    hotbarEl.innerHTML = '';
    for (var i = 0; i < HOTBAR_SIZE; i++) {
      var b = document.createElement('button'), it = bag[i];
      b.type = 'button';
      b.className = 'slot' + (it ? '' : ' empty') + (i === selected ? ' selected' : '');
      b.setAttribute('aria-label', 'Slot ' + (i + 1) + ', ' + (it ? ITEMS[it.id].name + ' ×' + it.count : 'empty'));
      b.innerHTML = (it ? '<img class="slot-item" alt="" src="' + itemIcon(it.id) + '"><span class="count">' + it.count + '</span>' : '') + '<span class="slot-key">' + (i + 1) + '</span>';
      (function (n) { b.addEventListener('click', function () { selectSlot(n); }); })(i);
      hotbarEl.appendChild(b);
    }
  }
  function heldId() { return bag[selected] ? bag[selected].id : null; }
  function selectSlot(n) {
    selected = n;
    var slots = hotbarEl.children;
    for (var i = 0; i < slots.length; i++) slots[i].classList.toggle('selected', i === n);
  }

  // Buttons and keys
  var petalDay = 0;
  function interact() {
    var p = witch && witch.position();
    if (p && cottage.home.door(p.x, p.z)) return;
    if (p && dawn.near(p.x, p.z)) {                                    // the Dawn Tree gives you one petal a day
      if (petalDay === day) { toast('The Dawn Tree has already given you a petal today.'); return; }
      if (!addItem('petal', 1)) { toast('Your hotbar is full.'); return; }
      petalDay = day; toast('The Dawn Tree gives you a Dawn Petal.');
      return;
    }
    toast('Nothing here yet.');
  }
  function castSpell() {
    if (mana < 20) { toast('Not enough mana.'); return; }
    mana -= 20;
    showMana();
    toast('Dawn Bloom! Nothing to water yet.');
  }
  function openBag() { var n = bag.filter(Boolean).map(function (it) { return ITEMS[it.id].name + ' ×' + it.count; }); toast(n.length ? 'In your bag: ' + n.join(', ') + '.' : 'Your bag is empty.'); }

  function toggleFull() {
    var on = !document.body.classList.contains('full');
    document.body.classList.toggle('full', on);
    var el = document.documentElement;
    try {
      if (on && el.requestFullscreen) el.requestFullscreen().catch(function () {});
      else if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    } catch (e) {}
    setTimeout(resize, 60);
  }
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement) document.body.classList.remove('full');
    setTimeout(resize, 60);
  });

  $('btnAct').addEventListener('click', interact);
  $('btnSpell').addEventListener('click', castSpell);
  $('btnBag').addEventListener('click', openBag);
  $('btnFull').addEventListener('click', toggleFull);

  // Walking: WASD / arrow keys, or tap the ground to walk there
  // Looking around: drag with one finger to turn the camera, pinch (or scroll) to zoom
  var keys = {};
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; });
  var cam = { yaw: 0, pitch: 0.75, dist: 14 };
  var pointerGoal = null, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3), hit = new THREE.Vector3();
  var touches = {}, dragged = false, pinchStart = 0, distStart = 14;
  function aimAt(x, y) {
    var r = canvas.getBoundingClientRect();
    ndc.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(groundPlane, hit)) pointerGoal = hit.clone();
  }
  function pinchGap() { var ids = Object.keys(touches); return ids.length < 2 ? 0 : Math.hypot(touches[ids[0]].x - touches[ids[1]].x, touches[ids[0]].y - touches[ids[1]].y); }
  canvas.addEventListener('pointerdown', function (e) {
    touches[e.pointerId] = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    if (Object.keys(touches).length === 1) dragged = false;
    else { dragged = true; pinchStart = pinchGap(); distStart = cam.dist; }
  });
  canvas.addEventListener('pointermove', function (e) {
    var t = touches[e.pointerId]; if (!t) return;
    var dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
    var n = Object.keys(touches).length;
    if (n >= 2) { var g = pinchGap(); if (pinchStart > 0 && g > 0) cam.dist = Math.max(4, Math.min(30, distStart * pinchStart / g)); return; }
    if (!dragged && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) > 8) dragged = true;
    if (dragged) { cam.yaw -= dx * 0.008; cam.pitch = Math.max(0.12, Math.min(1.35, cam.pitch + dy * 0.005)); }
  });
  function lift(e) {
    var t = touches[e.pointerId]; delete touches[e.pointerId];
    if (t && !dragged && e.type === 'pointerup' && !Object.keys(touches).length) aimAt(e.clientX, e.clientY);
  }
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', function (e) { e.preventDefault(); cam.dist = Math.max(4, Math.min(30, cam.dist * (1 + e.deltaY * 0.001))); }, { passive: false });
  function moveInput() {
    var mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    var mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (mx || mz) {
      pointerGoal = null; var l = Math.hypot(mx, mz), c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
      mx /= l; mz /= l; return [mx * c + mz * s, -mx * s + mz * c];
    }
    if (pointerGoal && witch) {
      var p = witch.position(), dx = pointerGoal.x - p.x, dz = pointerGoal.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { pointerGoal = null; return [0, 0]; }
      var f = Math.min(1, d / 0.8); return [dx / d * f, dz / d * f];
    }
    return [0, 0];
  }

  // Camera: follows her, turned and zoomed with your finger
  var camLook = new THREE.Vector3(0, 0.95, 0), camAim = new THREE.Vector3();
  function followCamera(dt) {
    if (!witch) return;
    var p = witch.position(), k = Math.min(1, dt * 6);
    camLook.lerp(camAim.set(p.x, p.y + 0.95, p.z), k);
    var flat = Math.cos(cam.pitch) * cam.dist;
    camera.position.set(camLook.x + Math.sin(cam.yaw) * flat, camLook.y + Math.sin(cam.pitch) * cam.dist, camLook.z + Math.cos(cam.yaw) * flat);
    camera.lookAt(camLook);
  }

  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (/^Arrow/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    var k = e.code;
    if (k === 'KeyE' || k === 'Space') { interact(); e.preventDefault(); }
    else if (k === 'KeyQ') castSpell();
    else if (k === 'KeyI') openBag();
    else if (k === 'KeyF') toggleFull();
    else if (/^Digit[1-6]$/.test(k)) selectSlot(+k.slice(5) - 1);
  });

  // Game loop
  var last = performance.now();
  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    var before = Math.floor(minutes / 10);
    minutes += dt * MINUTES_PER_SECOND;
    if (minutes >= 26 * 60) newDay(true);
    else if (Math.floor(minutes / 10) !== before) showTime();

    scene.background.copy(skyColour(minutes));
    if (cottage.home.on) scene.background.copy(cottage.home.bg);
    scene.fog.color.copy(scene.background);
    grassTime.value = now / 1000;
    var mv = moveInput();
    if (witch) { witch.hold(heldId()); witch.update(now / 1000, dt, mv[0], mv[1]); }
    followCamera(dt);
    pond.update(now / 1000, dt);
    cottage.update(now / 1000, dt);
    dawn.update(now / 1000, dt, witch ? witch.position().x : 0, witch ? witch.position().z : 0);
    treeMana(now / 1000, dt);
    if (witch) grassCenter.value.set(witch.position().x, witch.position().z);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  resize();
  buildHotbar();
  showTime();
  showMana();
  requestAnimationFrame(frame);
})();
