#!/usr/bin/env python3
"""Bake realistic human bodies for the game from CC0 MakeHuman / MPFB2 data.

Input (CC0 1.0, the MakeHuman project; repackaged by NAVER's anny project):
  <src>/3dobjs/base.obj, rigs/rig.mixamo.json, rigs/weights.mixamo.json,
  mesh_metadata/basemesh_vertex_groups.json, targets/macrodetails/*.target.gz

Output: models/people.bin, one compact binary holding a shared topology
(UVs, skin weights, triangle lists per part) and, per character, the vertex
positions plus the 52 joint positions of a Mixamo-named skeleton.

Usage: python3 tools/bake_people.py <src-dir> <out-file>
"""
import gzip, json, struct, sys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
SCALE = 0.1  # MakeHuman decimetres -> metres
ETH = ['african', 'asian', 'caucasian']

def target(name):
    d = {}
    with gzip.open(f'{SRC}/targets/macrodetails/{name}.target.gz', 'rt') as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and not line.startswith('#'):
                d[int(p[0])] = (float(p[1]), float(p[2]), float(p[3]))
    return d

def eth(gender, age, w=1.0):
    return [(f'{e}-{gender}-{age}', w / 3) for e in ETH]

# phenotype recipes (weights of MakeHuman macro targets)
CHARACTERS = {
    'woman': eth('female', 'young', 1.0) + eth('female', 'old', 0.12) + [('height/female-young-averagemuscle-averageweight-minheight', 0.15)],
    'man': eth('male', 'young', 1.0) + eth('male', 'old', 0.22) + [('height/male-young-averagemuscle-averageweight-maxheight', 0.25)],
    # a child of about seven: between MakeHuman's "baby" (1) and "child" (11)
    'child': eth('female', 'child', 0.32) + eth('male', 'child', 0.32) + eth('female', 'baby', 0.18) + eth('male', 'baby', 0.18),
    'boy': eth('male', 'child', 0.66) + eth('male', 'baby', 0.34),
    'baby': eth('female', 'baby', 0.5) + eth('male', 'baby', 0.5),
}

# ---------------------------------------------------------------- OBJ
pos, uvs, faces = [], [], []
group = ''
for line in open(f'{SRC}/3dobjs/base.obj'):
    if line.startswith('v '):
        pos.append([float(x) for x in line.split()[1:4]])
    elif line.startswith('vt '):
        uvs.append([float(x) for x in line.split()[1:3]])
    elif line.startswith('g '):
        group = line[2:].strip()
    elif line.startswith('f '):
        cs = [tuple(int(t) - 1 if t else -1 for t in (c.split('/') + [''])[:2]) for c in line.split()[1:]]
        faces.append((group, cs))
pos = np.array(pos)
groups = json.load(open(f'{SRC}/mesh_metadata/basemesh_vertex_groups.json'))
rig = json.load(open(f'{SRC}/rigs/rig.mixamo.json'))
wts = json.load(open(f'{SRC}/rigs/weights.mixamo.json'))['weights']

def centroid(P, name):
    idx = [i for a, b in groups[name] for i in range(a, b + 1)]
    return P[idx].mean(0)

# parts of the mesh we ship, by OBJ group
PARTS = {
    'body': ['body'],
    'tights': ['helper-tights'],
    'skirt': ['helper-skirt'],
    'hair': ['helper-hair'],
    'lashes': ['helper-l-eyelashes-1', 'helper-l-eyelashes-2', 'helper-r-eyelashes-1', 'helper-r-eyelashes-2'],
    'teeth': ['helper-upper-teeth', 'helper-lower-teeth'],
}

# unique output vertices per (v, vt) corner, shared by all parts
out_of, orig, uv_out = {}, [], []
tris = {k: [] for k in PARTS}
part_of_group = {g: k for k, gs in PARTS.items() for g in gs}
for g, cs in faces:
    k = part_of_group.get(g)
    if not k:
        continue
    ids = []
    for v, vt in cs:
        key = (v, vt)
        if key not in out_of:
            out_of[key] = len(orig)
            orig.append(v)
            uv_out.append(uvs[vt] if vt >= 0 else [0, 0])
        ids.append(out_of[key])
    for i in range(1, len(ids) - 1):
        tris[k] += [ids[0], ids[i], ids[i + 1]]
orig = np.array(orig)
used = np.unique(orig)
remap = {v: i for i, v in enumerate(used)}  # orig vertex -> compact index
orig_c = np.array([remap[v] for v in orig], dtype=np.uint16)
print('out verts', len(orig), 'used orig', len(used), {k: len(v) // 3 for k, v in tris.items()})

# skin weights per original vertex (top 4)
bones = list(rig['bones'].keys())
bidx = {b: i for i, b in enumerate(bones)}
infl = {}
for b, lst in wts.items():
    for v, w in lst:
        infl.setdefault(v, []).append((w, bidx[b]))
sk_i = np.zeros((len(used), 4), np.uint8)
sk_w = np.zeros((len(used), 4), np.uint8)
for v, c in remap.items():
    l = sorted(infl.get(v, [(1.0, bidx['mixamorig:Hips'])]), reverse=True)[:4]
    s = sum(w for w, _ in l) or 1
    q = [int(round(w / s * 255)) for w, _ in l]
    q[0] += 255 - sum(q)
    for k, (w, b) in enumerate(l):
        sk_i[c, k] = b
        sk_w[c, k] = q[k]

# ---------------------------------------------------------------- characters
def joint_head(P, bone):
    h = rig['bones'][bone]['head']
    if h['strategy'] == 'MEAN':
        return P[h['vertex_indices']].mean(0)
    return centroid(P, h['cube_name'])

chars = {}
for name, recipe in CHARACTERS.items():
    P = pos.copy()
    for tname, w in recipe:
        for v, d in target(tname).items():
            P[v] += np.array(d) * w
    P = P * SCALE
    floor = centroid(P, 'joint-ground')[1]
    P[:, 1] -= floor
    J = np.array([joint_head(P, b) for b in bones])
    eyes = [centroid(P, 'helper-l-eye').tolist(), centroid(P, 'helper-r-eye').tolist()]
    eye_r = float(np.abs(P[[i for a, b in groups['helper-l-eye'] for i in range(a, b + 1)]] - eyes[0]).max())
    height = float(P[[i for a, b in groups['body'] for i in range(a, b + 1)], 1].max())
    chars[name] = dict(P=P[used], J=J, eyes=eyes, eyeR=eye_r, height=height)
    print(name, 'height %.3f' % height, 'eye r %.4f' % eye_r)

# ---------------------------------------------------------------- write
# per-character positions as int16 in 0.1 mm units relative to a per-axis offset
header = dict(
    version=1, bones=bones, parents=[rig['bones'][b]['parent'] or '' for b in bones],
    nOut=len(orig), nUsed=len(used), parts={k: len(v) for k, v in tris.items()},
    chars={}, license='CC0 1.0: MakeHuman / MPFB2 core assets (Data Collection AB, Joel Palmius, Jonas Hauquier), via NAVER anny',
)
blobs = []
def add(arr):
    b = arr.tobytes()
    blobs.append(b + b'\0' * ((-len(b)) % 4))
add(orig_c)
uv_arr = np.clip(np.array(uv_out), 0, 1)
add((uv_arr * 65535).round().astype(np.uint16))
add(sk_i)
add(sk_w)
for k in PARTS:
    add(np.array(tris[k], dtype=np.uint16))
for name, c in chars.items():
    q = np.round(c['P'] / 0.0001).astype(np.int32)
    assert np.abs(q).max() < 32767
    add(q.astype(np.int16))
    add(c['J'].astype(np.float32))
    header['chars'][name] = dict(eyes=c['eyes'], eyeR=c['eyeR'], height=c['height'])
hj = json.dumps(header).encode()
hj += b' ' * ((-len(hj)) % 4)
with open(OUT, 'wb') as f:
    f.write(b'HRYP')
    f.write(struct.pack('<I', len(hj)))
    f.write(hj)
    for b in blobs:
        f.write(b)
print('wrote', OUT, sum(len(b) for b in blobs) // 1024, 'KB')
