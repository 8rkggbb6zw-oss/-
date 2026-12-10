// Real photographed surfaces (CC0, Poly Haven). They download while the title
// screen is up and replace the code-made textures once they arrive. If the
// network is slow or blocked, the game keeps the code-made textures.
import * as THREE from 'three';

const BASE = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/';
const SUFFIX = { diff: 'diff', nor: 'nor_gl', rough: 'rough' };
const ODD = { forest_leaves_02: { diff: 'diffuse' } };
const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
const cache = new Map();
let aniso = 8;
export const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

// The physical size of each photo in metres (from the library), and how it should be used.
export const LIB = {
  wood_floor_worn: 2.0, old_linoleum_flooring_01: 1.99, worn_tile_floor: 2.0, long_white_tiles: 1.27,
  decrepit_wallpaper: 2.5, white_plaster_02: 1.0, ceiling_interior: 2.0, concrete_floor_worn_001: 3.0,
  concrete_block_wall: 2.0, old_planks_02: 2.0, roof_planks: 1.5, raw_plank_wall: 1.87,
  weathered_plank_siding: 1.57, grey_roof_tiles: 3.0, leafy_grass: 2.0, sparse_grass: 2.0, brown_mud_leaves_01: 1.3,
  worn_brick_path: 1.95, bark_willow: 1.0, weathered_planks: 2.0, rough_pine_door: 2.0, rough_linen: 0.27,
  curly_teddy_natural: 0.33, dirty_carpet: 0.6, wood_table_worn: 0.55, wood_cabinet_worn_long: 1.0,
  rusty_metal_02: 1.0, red_brick_03: 1.0, waffle_pique_cotton: 0.28, floral_jacquard: 0.3, painted_plaster_wall: 2.0,
};

function url(id, kind, res) { const s = (ODD[id] && ODD[id][kind]) || SUFFIX[kind]; return `${BASE}${res}/${id}/${id}_${s}_${res}.jpg`; }
function get(id, kind, res) {
  const k = `${id}/${kind}/${res}`;
  if (!cache.has(k)) cache.set(k, new Promise(r => loader.load(url(id, kind, res), t => r(t), undefined, () => r(null))));
  return cache.get(k);
}

const jobs = [];
// Ask for a photo set on a material. uv = metres per UV unit of the geometry it's on.
//   color:false keeps the material's own colour (only the surface relief is borrowed)
export function photo(mat, id, { uv = 1, color = true, tint, normal = 1, res } = {}) {
  if (!mat || !LIB[id]) return mat;
  jobs.push({ mat, id, uv, color, tint, normal, res: res || '1k' });
  return mat;
}

// Start downloading everything now (called from the title screen).
export function prefetch(list) { for (const [id, color, res] of list) { if (color !== false) get(id, 'diff', res || '1k'); get(id, 'nor', res || '1k'); get(id, 'rough', res || '1k'); } }

// Download (or finish downloading) every requested set, then apply them.
export async function applyPhotos(renderer, onProgress, timeoutMs = 45000) {
  aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const need = [];
  for (const j of jobs) { if (j.color) need.push([j.id, 'diff', j.res]); need.push([j.id, 'nor', j.res], [j.id, 'rough', j.res]); }
  const uniq = [...new Map(need.map(n => [n.join('/'), n])).values()];
  let done = 0;
  const all = Promise.all(uniq.map(([id, kind, res]) => get(id, kind, res).then(t => { done++; onProgress && onProgress(done / uniq.length); return t; })));
  const timed = await Promise.race([all, new Promise(r => setTimeout(() => r(null), timeoutMs))]);
  let applied = 0;
  for (const j of jobs) {
    const [d, n, r] = await Promise.all([j.color ? peek(j.id, 'diff', j.res) : null, peek(j.id, 'nor', j.res), peek(j.id, 'rough', j.res)]);
    if (!n || (j.color && !d)) continue;
    const [uu, vv] = Array.isArray(j.uv) ? j.uv : [j.uv, j.uv];
    const prep = (t, srgb) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(uu / LIB[j.id], vv / LIB[j.id]); c.anisotropy = aniso; c.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; c.needsUpdate = true; return c; };
    const m = j.mat;
    for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k] && (k !== 'map' || j.color)) { m[k].dispose(); }
    if (j.color) { m.map = prep(d, true); m.color.set(j.tint ?? 0xffffff); }
    m.normalMap = prep(n, false); m.normalScale.set(j.normal, j.normal);
    if (r) { m.roughnessMap = prep(r, false); m.roughness = 1; }
    m.needsUpdate = true; applied++;
  }
  return { applied, total: jobs.length, timedOut: !timed };
}
// resolved texture or null, without waiting for one still in flight
function peek(id, kind, res) { const p = cache.get(`${id}/${kind}/${res}`); if (!p) return Promise.resolve(null); return Promise.race([p, Promise.resolve(null)]); }
