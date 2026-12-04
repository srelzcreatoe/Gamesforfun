"""Preview scenes: voxel terrain (End island / overworld), block textures,
player mannequin, CPU particle system and environment presets."""
import math, numpy as np
from PIL import Image
import paint
from geo import Model

rng = np.random.default_rng(7)

# ------------------------------------------------------------------ block textures (procedural 16x16)
def _tile(base, var, speck=None, speck_p=0.0, seed=0, rows=None):
    r = np.random.default_rng(seed)
    t = np.zeros((16, 16, 3))
    n = r.random((16, 16))
    t[:] = np.array(base)
    t *= (1 - var / 2 + var * n)[..., None]
    if speck is not None:
        m = r.random((16, 16)) < speck_p
        t[m] = np.array(speck) * (0.85 + 0.3 * r.random((m.sum(), 1)))
    return t


def block_atlas():
    tiles = {}
    tiles['end_stone'] = _tile((219, 222, 158), 0.16, (190, 190, 128), 0.22, 1)
    ob = _tile((20, 14, 30), 0.5, (60, 38, 92), 0.10, 2)
    tiles['obsidian'] = ob
    tiles['grass_top'] = _tile((96, 140, 60), 0.3, (70, 112, 44), 0.25, 3)
    dirt = _tile((122, 86, 58), 0.3, (96, 66, 44), 0.25, 4)
    tiles['dirt'] = dirt
    gs = dirt.copy()
    edge = np.random.default_rng(5).integers(2, 5, 16)
    for x in range(16):
        gs[:edge[x], x] = tiles['grass_top'][:edge[x], x]
    tiles['grass_side'] = gs
    tiles['stone'] = _tile((125, 125, 125), 0.25, (100, 100, 100), 0.2, 6)
    tiles['deepslate'] = _tile((70, 70, 76), 0.3, (50, 50, 56), 0.2, 8)
    tiles['crying'] = _tile((24, 12, 40), 0.4, (150, 60, 230), 0.12, 9)
    lg = _tile((102, 80, 50), 0.35, (70, 54, 34), 0.3, 10)
    lg[:, ::4] *= 0.8
    tiles['log'] = lg
    tiles['log_top'] = _tile((150, 120, 76), 0.2, (110, 86, 54), 0.3, 11)
    tiles['leaves'] = _tile((60, 110, 40), 0.5, (40, 80, 26), 0.35, 12)
    names = list(tiles)
    atlas = np.zeros((64, 64, 4), np.uint8)
    idx = {}
    for i, n in enumerate(names):
        x, y = (i % 4) * 16, (i // 4) * 16
        atlas[y:y + 16, x:x + 16, :3] = np.clip(tiles[n], 0, 255)
        atlas[y:y + 16, x:x + 16, 3] = 255
        if n == 'leaves':
            holes = np.random.default_rng(13).random((16, 16)) < 0.18
            atlas[y:y + 16, x:x + 16, 3][holes] = 0
        idx[n] = (x, y)
    return Image.fromarray(atlas), idx


FACE_DIRS = [((0, 1, 0), 'top'), ((0, -1, 0), 'bottom'), ((1, 0, 0), 'side'), ((-1, 0, 0), 'side'),
             ((0, 0, 1), 'side'), ((0, 0, -1), 'side')]


def voxel_mesh(blocks, idx, tex_of):
    """blocks: dict (x,y,z)->name. returns renderer vertex data (tex slot 1)."""
    P, UV, N = [], [], []
    for (x, y, z), name in blocks.items():
        for (dx, dy, dz), kind in FACE_DIRS:
            if (x + dx, y + dy, z + dz) in blocks:
                continue
            tname = tex_of(name, kind)
            u0, v0 = idx[tname]
            # face corners
            if dy == 1:
                c = [(x, y + 1, z), (x + 1, y + 1, z), (x + 1, y + 1, z + 1), (x, y + 1, z + 1)]
            elif dy == -1:
                c = [(x, y, z + 1), (x + 1, y, z + 1), (x + 1, y, z), (x, y, z)]
            elif dx == 1:
                c = [(x + 1, y + 1, z + 1), (x + 1, y + 1, z), (x + 1, y, z), (x + 1, y, z + 1)]
            elif dx == -1:
                c = [(x, y + 1, z), (x, y + 1, z + 1), (x, y, z + 1), (x, y, z)]
            elif dz == 1:
                c = [(x, y + 1, z + 1), (x + 1, y + 1, z + 1), (x + 1, y, z + 1), (x, y, z + 1)]
            else:
                c = [(x + 1, y + 1, z), (x, y + 1, z), (x, y, z), (x + 1, y, z)]
            P.append(c)
            UV.append([(u0, v0), (u0 + 16, v0), (u0 + 16, v0 + 16), (u0, v0 + 16)])
            N.append((dx, dy, dz))
    P = np.array(P, float)
    UV = np.array(UV, float) / 64.0
    N = np.array(N, float)
    idxs = [0, 1, 2, 0, 2, 3]
    pos = P[:, idxs, :].reshape(-1, 3)
    uv = UV[:, idxs, :].reshape(-1, 2)
    nrm = np.repeat(N, 6, axis=0)
    return np.hstack([pos, nrm, uv, np.full((len(pos), 1), 1.0)]).astype('f4')


def _noise2(x, z, f, seed):
    P = np.stack([x * f, z * f, np.full_like(x, seed * 0.37)], -1)
    return paint.fbm(P, 1.0, 4, seed)


def end_island(R=64):
    blocks = {}
    xs = np.arange(-R, R + 1)
    X, Z = np.meshgrid(xs, xs, indexing='ij')
    d = np.sqrt(X ** 2 + Z ** 2) / R
    n = _noise2(X.astype(float), Z.astype(float), 0.06, 4)
    top = np.round(-1 + (n - 0.5) * 6 + np.clip(1 - d, 0, 1) * 2).astype(int)
    depth = np.round(np.clip(1 - d, 0, 1) ** 0.6 * 22 + n * 4).astype(int)
    for i in range(len(xs)):
        for j in range(len(xs)):
            if d[i, j] > 1.0 + (n[i, j] - 0.5) * 0.25:
                continue
            x, z = int(xs[i]), int(xs[j])
            for y in range(top[i, j] - max(2, depth[i, j]), top[i, j] + 1):
                blocks[(x, y, z)] = 'end_stone'
    # obsidian pillars ring
    pillars = []
    for k in range(7):
        a = k / 7 * 2 * math.pi + 0.9
        r = R * 0.9
        cx, cz = int(math.cos(a) * r), int(math.sin(a) * r)
        hgt = 24 + (k * 7) % 22
        rad = 2 + (k % 3)
        for x in range(cx - rad, cx + rad + 1):
            for z in range(cz - rad, cz + rad + 1):
                if (x - cx) ** 2 + (z - cz) ** 2 <= rad * rad + 1:
                    for y in range(-2, hgt):
                        blocks[(x, y, z)] = 'obsidian'
        pillars.append((cx, hgt, cz))
    return blocks, pillars


def overworld(R=70):
    blocks = {}
    xs = np.arange(-R, R + 1)
    X, Z = np.meshgrid(xs, xs, indexing='ij')
    n = _noise2(X.astype(float), Z.astype(float), 0.018, 11)
    top = np.round((n - 0.5) * 9 * np.clip(np.sqrt(X ** 2 + Z ** 2) / 40.0, 0.25, 1.6)).astype(int)
    for i in range(len(xs)):
        for j in range(len(xs)):
            x, z = int(xs[i]), int(xs[j])
            t = top[i, j]
            low = min(t, top[max(i - 1, 0), j], top[min(i + 1, len(xs) - 1), j], top[i, max(j - 1, 0)],
                      top[i, min(j + 1, len(xs) - 1)]) - 1
            for y in range(low, t + 1):
                blocks[(x, y, z)] = 'grass' if y == t else ('dirt' if y > t - 3 else 'stone')
    r = np.random.default_rng(21)
    for k in range(70):
        x, z = int(r.integers(-R + 4, R - 4)), int(r.integers(-R + 4, R - 4))
        if x * x + z * z < 30 * 30 or (z > -6 and x * x + z * z < 66 * 66):
            continue
        i, j = x + R, z + R
        t = int(top[i, j])
        h = int(r.integers(4, 7))
        for y in range(t + 1, t + 1 + h):
            blocks[(x, y, z)] = 'log'
        for dx in range(-2, 3):
            for dz in range(-2, 3):
                for dy in range(h - 2, h + 2):
                    if abs(dx) + abs(dz) + max(0, dy - h + 1) * 2 > 3:
                        continue
                    p = (x + dx, t + 1 + dy, z + dz)
                    if p not in blocks:
                        blocks[p] = 'leaves'
    return blocks, top


def tex_of(name, kind):
    if name == 'log':
        return 'log_top' if kind in ('top', 'bottom') else 'log'
    if name == 'grass':
        return {'top': 'grass_top', 'bottom': 'dirt', 'side': 'grass_side'}[kind]
    return name


def ground_height_fn(blocks):
    cols = {}
    for (x, y, z) in blocks:
        if (x, z) not in cols or y > cols[(x, z)]:
            cols[(x, z)] = y
    return lambda x, z: cols.get((int(math.floor(x)), int(math.floor(z))), -10) + 1


# ------------------------------------------------------------------ environments
def env_end():
    return dict(sun=(0.35, 0.75, -0.55), sun_col=(1.15, 1.08, 1.12), amb_top=(0.46, 0.40, 0.54), amb_bot=(0.24, 0.21, 0.28),
                fog_col=(0.20, 0.12, 0.26), fog_near=70, fog_far=300, sky_top=(0.04, 0.02, 0.08),
                sky_hor=(0.42, 0.22, 0.52), sky_bot=(0.08, 0.04, 0.12), stars=0.9, rim=(0.55, 0.30, 0.75),
                shadow_radius=70, vignette=0.5, grade=(1.02, 0.97, 1.08), glow_gain=1.3, sun_disc=(0.6, 0.4, 0.8))


def env_dusk():
    return dict(sun=(-0.6, 0.32, 0.55), sun_col=(1.35, 0.85, 0.62), amb_top=(0.40, 0.36, 0.50), amb_bot=(0.20, 0.15, 0.16),
                fog_col=(0.62, 0.36, 0.34), fog_near=70, fog_far=230, sky_top=(0.12, 0.10, 0.28),
                sky_hor=(0.95, 0.48, 0.32), sky_bot=(0.25, 0.15, 0.18), stars=0.15, rim=(0.6, 0.3, 0.35),
                shadow_radius=70, vignette=0.45, grade=(1.05, 0.98, 0.98), glow_gain=1.2, sun_disc=(1.6, 0.8, 0.4),
                clouds=0.55, cloud_col=(0.55, 0.32, 0.36))


# ------------------------------------------------------------------ player mannequin
def mannequin():
    M = Model('geometry.mannequin')
    M.bone('waist', None, (0, 12, 0))
    b = M.bone('body', 'waist', (0, 24, 0))
    b.box((-4, 12, -2), (8, 12, 4), 'skin_shirt')
    h = M.bone('head', 'body', (0, 24, 0))
    h.box((-4, 24, -4), (8, 8, 8), 'skin_head')
    for nm, sx in (('rightArm', -1), ('leftArm', 1)):
        a = M.bone(nm, 'body', (sx * 5, 22, 0))
        a.box((sx * 6 - 2, 12, -2), (4, 12, 4), 'skin_arm')
    for nm, sx in (('rightLeg', -1), ('leftLeg', 1)):
        l = M.bone(nm, 'body', (sx * 1.9, 12, 0))
        l.box((sx * 1.9 - 2, 0, -2), (4, 12, 4), 'skin_leg')
    M.pack(width=64, pad=1)
    W, H = M.tex_w, M.tex_h
    img = np.zeros((H, W, 4), np.uint8)
    from geo import face_texel_points, FACES
    cols = {'skin_shirt': (40, 90, 140), 'skin_head': (196, 150, 110), 'skin_arm': (196, 150, 110), 'skin_leg': (50, 50, 110)}
    for c in M.cubes():
        for f in FACES:
            r = face_texel_points(c, f)
            if r is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = r
            col = np.array(cols[c.mat], float) * (0.9 + 0.2 * np.random.default_rng(1).random((fh, fw, 1)))
            if c.mat == 'skin_head' and f == 'north':
                col[:3, :] = (60, 40, 30)
                col[4, 1:3] = (255, 255, 255); col[4, 5:7] = (255, 255, 255)
                col[4, 2] = (60, 60, 160); col[4, 5] = (60, 60, 160)
            img[int(fy):int(fy) + fh, int(fx):int(fx) + fw, :3] = np.clip(col, 0, 255)
            img[int(fy):int(fy) + fh, int(fx):int(fx) + fw, 3] = 255
    return M, Image.fromarray(img)


# ------------------------------------------------------------------ particles (CPU)
class Particles:
    def __init__(self):
        self.p = []   # dicts

    def emit(self, pos, vel, life, s0, s1, c0, c1, kind=0, grav=0.0, drag=0.0, n=1, spread=0.0, vspread=0.0):
        for _ in range(n):
            q = np.array(pos, float) + (rng.random(3) - 0.5) * 2 * spread
            v = np.array(vel, float) + (rng.random(3) - 0.5) * 2 * vspread
            self.p.append(dict(pos=q, vel=v, age=0.0, life=life * (0.8 + 0.4 * rng.random()), s0=s0, s1=s1,
                               c0=np.array(c0, float), c1=np.array(c1, float), kind=kind, grav=grav, drag=drag,
                               rot=rng.random() * 6.28))

    def step(self, dt):
        keep = []
        for q in self.p:
            q['age'] += dt
            if q['age'] >= q['life']:
                continue
            q['vel'][1] += q['grav'] * dt
            q['vel'] *= max(0.0, 1 - q['drag'] * dt)
            q['pos'] = q['pos'] + q['vel'] * dt
            keep.append(q)
        self.p = keep

    def array(self):
        if not self.p:
            return None
        out = np.zeros((len(self.p), 10), 'f4')
        for i, q in enumerate(self.p):
            k = q['age'] / q['life']
            col = q['c0'] + (q['c1'] - q['c0']) * k
            out[i, :3] = q['pos']
            out[i, 3] = q['s0'] + (q['s1'] - q['s0']) * k
            out[i, 4:8] = col
            out[i, 8] = q['rot'] + q['age'] * 1.5
            out[i, 9] = q['kind']
        return out
