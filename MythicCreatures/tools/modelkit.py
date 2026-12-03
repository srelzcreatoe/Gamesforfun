"""
modelkit - a tiny geometry + texture compiler for Minecraft Bedrock entities.

Author a model as bones and cubes (Bedrock units, 16 = one block, the mob
faces north / -Z).  Build the right side of a creature (negative X, names
ending in "_r") and call Model.mirror() to generate a perfectly symmetrical
left side that shares texture space.  compile() packs every cube's box-UV
footprint into a texture, paints each face in a vanilla pixel-art style and
returns (geometry_json, PIL.Image).
"""
from __future__ import annotations

import colorsys
import json
import math
import random
from dataclasses import dataclass, field
from typing import Callable

import numpy as np
from PIL import Image

# ----------------------------------------------------------------------------
# colours
# ----------------------------------------------------------------------------

def hex_rgb(h: str):
    h = h.lstrip('#')
    if len(h) == 6:
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4, 6))


def ramp(base: str, n: int = 6, dark: float = 0.42, light: float = 1.22,
         hue_shift: float = 0.025, sat_boost: float = 0.12):
    """A dark->light palette around `base`, hue shifting like hand-made pixel art."""
    r, g, b, _ = hex_rgb(base)
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    out = []
    for i in range(n):
        t = i / (n - 1)
        f = dark + (light - dark) * t
        ll = max(0.0, min(1.0, l * f))
        hh = (h + (0.5 - t) * hue_shift * 2) % 1.0
        ss = max(0.0, min(1.0, s * (1 + sat_boost * (0.5 - t) * 2)))
        rr, gg, bb = colorsys.hls_to_rgb(hh, ll, ss)
        out.append((round(rr * 255), round(gg * 255), round(bb * 255), 255))
    return out


@dataclass
class Mat:
    """A material: a colour ramp plus a procedural pattern."""
    ramp: list
    pattern: str = 'noise'
    base: float = 0.55          # base value on the ramp (0..1)
    contrast: float = 1.0       # pattern strength
    noise: float = 0.10         # per-pixel jitter
    alpha: int = 255            # 255 = opaque; < 255 = emissive under entity_emissive_alpha
    shade: bool = True          # top lighter / bottom darker
    params: dict = field(default_factory=dict)

    def with_(self, **kw):
        d = dict(self.__dict__)
        d.update(kw)
        return Mat(**d)


# ----------------------------------------------------------------------------
# patterns: each returns a float array (h, w) in roughly [-0.5, 0.5]
# ----------------------------------------------------------------------------

def _smooth(a, k=1):
    if k <= 0 or a.size == 0:
        return a
    out = a.copy()
    for _ in range(k):
        p = np.pad(out, 1, mode='edge')
        out = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 8
    return out


def pat_noise(w, h, face, rng, p):
    return _smooth(rng.uniform(-0.5, 0.5, (h, w)), p.get('smooth', 1)) * 1.6


def pat_skin(w, h, face, rng, p):
    return _smooth(rng.uniform(-0.5, 0.5, (h, w)), 2) * 1.4


def pat_fur(w, h, face, rng, p):
    a = rng.uniform(-0.5, 0.5, (h, w))
    # vertical streaks: blur along y only
    for _ in range(2):
        pa = np.pad(a, ((1, 1), (0, 0)), mode='edge')
        a = (pa[:-2] + pa[1:-1] * 2 + pa[2:]) / 4
    tufts = (rng.random((h, w)) < 0.06) * -0.45
    return a * 1.8 + tufts


def pat_stone(w, h, face, rng, p):
    bw = max(1, w // 2 + 1)
    bh = max(1, h // 2 + 1)
    blocks = rng.uniform(-0.5, 0.5, (bh, bw))
    big = np.kron(blocks, np.ones((2, 2)))[:h, :w]
    cracks = (rng.random((h, w)) < 0.05) * -0.6
    return _smooth(big, 1) * 1.2 + rng.uniform(-0.15, 0.15, (h, w)) + cracks


def pat_scales(w, h, face, rng, p):
    sw = p.get('scale_w', 4)
    sh = p.get('scale_h', 3)
    out = np.zeros((h, w))
    for y in range(h):
        row = y // sh
        off = (row % 2) * (sw // 2)
        for x in range(w):
            lx = (x + off) % sw
            ly = y % sh
            v = 0.15
            if ly == sh - 1:
                v = -0.45            # dark rim under each scale
            elif ly == 0 and 0 < lx < sw - 1:
                v = 0.35             # highlight on scale top
            if lx == 0 and ly == sh - 2:
                v = -0.25
            out[y, x] = v
    return out + rng.uniform(-0.12, 0.12, (h, w))


def pat_plates(w, h, face, rng, p):
    """Armour plating: highlight top edge, dark bottom edge and rivets."""
    out = np.zeros((h, w)) + rng.uniform(-0.08, 0.08, (h, w))
    if h >= 2:
        out[0, :] += 0.4
        out[-1, :] -= 0.45
    if w >= 2:
        out[:, 0] -= 0.2
        out[:, -1] -= 0.2
    band = p.get('band', 0)
    if band and h > 4:
        for y in range(band, h - 1, band):
            out[y, :] -= 0.35
            if y + 1 < h:
                out[y + 1, :] += 0.2
    if p.get('rivets', True) and w >= 5 and h >= 4:
        for (yy, xx) in ((1, 1), (1, w - 2), (h - 2, 1), (h - 2, w - 2)):
            out[yy, xx] = 0.55
    return out


def pat_feathers(w, h, face, rng, p):
    fw = p.get('feather_w', 3)
    fh = p.get('feather_h', 4)
    out = np.zeros((h, w))
    for y in range(h):
        row = y // fh
        off = (row % 2) * (fw // 2 + 1)
        for x in range(w):
            lx = (x + off) % fw
            ly = y % fh
            v = 0.1 - ly * 0.08
            if lx == fw // 2:
                v += 0.18   # quill
            if ly == fh - 1 and lx != fw // 2:
                v -= 0.35
            out[y, x] = v
    return out + rng.uniform(-0.1, 0.1, (h, w))


def pat_horn(w, h, face, rng, p):
    out = np.zeros((h, w))
    axis = p.get('axis', 'y')
    n = h if axis == 'y' else w
    for i in range(n):
        v = ((i % 3) == 0) * -0.25 + (i / max(1, n - 1) - 0.5) * p.get('grad', 0.6)
        if axis == 'y':
            out[i, :] = v
        else:
            out[:, i] = v
    return out + rng.uniform(-0.1, 0.1, (h, w))


def pat_bone(w, h, face, rng, p):
    out = _smooth(rng.uniform(-0.3, 0.3, (h, w)), 2)
    cracks = (rng.random((h, w)) < 0.04) * -0.7
    return out + cracks


def pat_metal(w, h, face, rng, p):
    out = np.zeros((h, w)) + rng.uniform(-0.06, 0.06, (h, w))
    for x in range(w):
        out[:, x] += 0.25 * math.sin(x / max(1, w - 1) * math.pi) - 0.1
    if h >= 2:
        out[0, :] += 0.35
        out[-1, :] -= 0.3
    # a couple of specular glints
    for _ in range(max(1, (w * h) // 40)):
        out[rng.integers(0, h), rng.integers(0, w)] += 0.45
    return out


def pat_cloth(w, h, face, rng, p):
    out = np.zeros((h, w))
    for x in range(w):
        out[:, x] = 0.22 * math.sin(x * 1.3 + rng.random())
    out += ((np.indices((h, w)).sum(axis=0) % 2) * 0.08)
    return out + rng.uniform(-0.08, 0.08, (h, w))


def pat_flame(w, h, face, rng, p):
    ys = np.linspace(0.5, -0.5, max(1, h))[:, None] * np.ones((1, w))
    flick = _smooth(rng.uniform(-0.5, 0.5, (h, w)), 1)
    return ys * 1.2 + flick * 0.8


def pat_wood(w, h, face, rng, p):
    out = np.zeros((h, w))
    for x in range(w):
        out[:, x] = rng.uniform(-0.3, 0.3)
    return _smooth(out, 1) + rng.uniform(-0.1, 0.1, (h, w))


def pat_flat(w, h, face, rng, p):
    return rng.uniform(-0.04, 0.04, (h, w))


def pat_tentacle(w, h, face, rng, p):
    """Skin with a row of suckers on the underside."""
    out = _smooth(rng.uniform(-0.4, 0.4, (h, w)), 2)
    if face == 'down' or p.get('suckers_on') == face:
        for y in range(1, h - 1, 3):
            for x in range(1, w - 1, 3):
                out[y, x] = 0.55
                if y + 1 < h:
                    out[y + 1, x] = -0.4
    return out


PATTERNS: dict[str, Callable] = {
    'noise': pat_noise, 'skin': pat_skin, 'fur': pat_fur, 'stone': pat_stone,
    'scales': pat_scales, 'plates': pat_plates, 'feathers': pat_feathers,
    'horn': pat_horn, 'bone': pat_bone, 'metal': pat_metal, 'cloth': pat_cloth,
    'flame': pat_flame, 'wood': pat_wood, 'flat': pat_flat, 'tentacle': pat_tentacle,
}


# ----------------------------------------------------------------------------
# geometry
# ----------------------------------------------------------------------------

@dataclass
class Decal:
    face: str                  # north/south/east/west/up/down
    art: list                  # rows of characters
    palette: dict              # char -> '#hex' | '#hexaa' | int (ramp index)
    at: tuple = ('center', 0)  # ('center', dy) | ('top', dy) | ('bottom', dy) | (x, y)


@dataclass(eq=False)
class Cube:
    origin: list
    size: list
    mat: Mat
    inflate: float = 0.0
    mirror: bool = False
    pivot: list | None = None
    rotation: list | None = None
    share: str | None = None
    decals: list = field(default_factory=list)
    uv: list | None = None
    _uv_owner: 'Cube | None' = None
    seed: int = 0
    gradient: float = 0.12     # darker toward the bottom of side faces

    def decal(self, face, art, palette, at=('center', 0)):
        self.decals.append(Decal(face, art, palette, at))
        return self


@dataclass(eq=False)
class Bone:
    name: str
    pivot: list
    parent: str | None = None
    rotation: list | None = None
    cubes: list = field(default_factory=list)
    model: 'Model | None' = None
    locators: dict = field(default_factory=dict)

    def locator(self, name, pos):
        self.locators[name] = [float(v) for v in pos]
        return self

    def cube(self, origin, size, mat, **kw) -> Cube:
        c = Cube(list(map(float, origin)), list(map(float, size)), mat, **kw)
        c.seed = len(self.model._all_cubes())
        self.cubes.append(c)
        return c

    def box(self, center_xz, y, size, mat, **kw) -> Cube:
        """Cube by its bottom-centre (x, z), bottom y and size."""
        w, h, d = size
        cx, cz = center_xz
        return self.cube([cx - w / 2, y, cz - d / 2], size, mat, **kw)


class Model:
    def __init__(self, identifier: str, seed: int = 1):
        self.identifier = identifier
        self.bones: dict[str, Bone] = {}
        self.seed = seed
        self.visible_bounds = (3, 3, (0, 1.5, 0))

    def _all_cubes(self):
        return [c for b in self.bones.values() for c in b.cubes]

    def bone(self, name, pivot, parent=None, rotation=None) -> Bone:
        assert name not in self.bones, name
        if parent is not None:
            assert parent in self.bones, f'{name}: unknown parent {parent}'
        b = Bone(name, list(map(float, pivot)), parent, rotation, model=self)
        self.bones[name] = b
        return b

    def mirror(self):
        """Create a mirrored '_l' copy of every '_r' bone (x -> -x)."""
        new = {}
        for name, b in list(self.bones.items()):
            new[name] = b
            if not name.endswith('_r'):
                continue
            lname = name[:-2] + '_l'
            if lname in self.bones:
                continue
            parent = b.parent
            if parent and parent.endswith('_r'):
                parent = parent[:-2] + '_l'
            rot = None
            if b.rotation:
                rot = [b.rotation[0], -b.rotation[1], -b.rotation[2]]
            lb = Bone(lname, [-b.pivot[0], b.pivot[1], b.pivot[2]], parent, rot, model=self)
            for ln, lp in b.locators.items():
                lb.locators[ln[:-2] + '_l' if ln.endswith('_r') else ln + '_l'] = [-lp[0], lp[1], lp[2]]
            for c in b.cubes:
                mc = Cube([-(c.origin[0] + c.size[0]), c.origin[1], c.origin[2]], list(c.size), c.mat,
                          inflate=c.inflate, mirror=not c.mirror, share=None, decals=[],
                          gradient=c.gradient)
                if c.pivot:
                    mc.pivot = [-c.pivot[0], c.pivot[1], c.pivot[2]]
                if c.rotation:
                    mc.rotation = [c.rotation[0], -c.rotation[1], -c.rotation[2]]
                mc._uv_owner = c
                lb.cubes.append(mc)
            new[lname] = lb
        self.bones = new
        return self

    # ------------------------------------------------------------------
    def compile(self, tex_w=None, tex_h=None):
        cubes = self._all_cubes()
        owners = []
        share_map = {}
        for c in cubes:
            if c._uv_owner is not None:
                continue
            if c.share:
                if c.share in share_map:
                    o = share_map[c.share]
                    assert o.size == c.size, f'shared uv {c.share} size mismatch'
                    c._uv_owner = o
                    continue
                share_map[c.share] = c
            owners.append(c)

        def foot(c):
            w, h, d = (int(math.floor(s)) for s in c.size)
            return max(1, 2 * (d + w)), max(1, d + h)

        rects = sorted(owners, key=lambda c: (foot(c)[1], foot(c)[0]), reverse=True)
        total = sum(foot(c)[0] * foot(c)[1] for c in rects)
        maxw = max(foot(c)[0] for c in rects)
        candidates = []
        for W in (32, 64, 128, 256, 512):
            if W < maxw:
                continue
            for H in (32, 64, 128, 256, 512):
                if W * H < total:
                    continue
                if H > 2 * W or W > 4 * H:
                    continue
                candidates.append((W * H, W, H))
        candidates.sort()
        placed = None
        for _, W, H in candidates:
            if tex_w and W != tex_w:
                continue
            if tex_h and H != tex_h:
                continue
            placed = self._shelf_pack(rects, foot, W, H)
            if placed:
                self.tex_w, self.tex_h = W, H
                break
        if not placed:
            raise RuntimeError(f'{self.identifier}: could not pack textures ({total} px)')
        for c, (u, v) in placed.items():
            c.uv = [u, v]
        for c in cubes:
            if c._uv_owner is not None:
                c.uv = c._uv_owner.uv
        img = self._paint(owners, foot)
        return self._geometry_json(), img

    @staticmethod
    def _shelf_pack(rects, foot, W, H):
        # skyline packing on a column-height profile
        sky = [0] * W
        placed = {}
        for c in rects:
            fw, fh = foot(c)
            best = None
            for x in range(0, W - fw + 1):
                y = max(sky[x:x + fw])
                if y + fh > H:
                    continue
                if best is None or y < best[1] or (y == best[1] and x < best[0]):
                    best = (x, y)
            if best is None:
                return None
            x, y = best
            for i in range(x, x + fw):
                sky[i] = y + fh
            placed[c] = (x, y)
        return placed

    # ------------------------------------------------------------------
    @staticmethod
    def face_rects(c):
        u, v = c.uv
        w, h, d = (int(math.floor(s)) for s in c.size)
        return {
            'up': (u + d, v, w, d),
            'down': (u + d + w, v, w, d),
            'east': (u, v + d, d, h),
            'north': (u + d, v + d, w, h),
            'west': (u + d + w, v + d, d, h),
            'south': (u + 2 * d + w, v + d, w, h),
        }

    def _paint(self, owners, foot):
        arr = np.zeros((self.tex_h, self.tex_w, 4), dtype=np.uint8)
        for idx, c in enumerate(owners):
            rng = np.random.default_rng(self.seed * 7919 + idx * 104729)
            for face, (x, y, w, h) in self.face_rects(c).items():
                if w <= 0 or h <= 0:
                    continue
                mat = c.mat.params.get('faces', {}).get(face, c.mat)
                fn = PATTERNS[mat.pattern]
                val = np.full((h, w), mat.base)
                val += fn(w, h, face, rng, mat.params) * 0.30 * mat.contrast
                val += rng.uniform(-mat.noise, mat.noise, (h, w))
                if mat.shade:
                    if face == 'up':
                        val += 0.10
                    elif face == 'down':
                        val -= 0.16
                    else:
                        if h > 1:
                            g = np.linspace(c.gradient / 2, -c.gradient / 2, h)[:, None]
                            val += g
                n = len(mat.ramp)
                idxs = np.clip(np.round(val * (n - 1)), 0, n - 1).astype(int)
                cols = np.array(mat.ramp, dtype=np.uint8)[idxs]
                cols[..., 3] = mat.alpha
                arr[y:y + h, x:x + w] = cols
                for dcl in c.decals:
                    if dcl.face == face:
                        self._apply_decal(arr, (x, y, w, h), dcl, mat)
                cut = c.mat.params.get('cut')
                if cut and face in cut.get('faces', ('up', 'down')):
                    period = cut.get('period', 3)
                    depth = cut.get('depth', 2)
                    along = cut.get('along', 'rows')   # 'rows': notch top/bottom rows, 'cols': notch columns
                    n = w if along == 'rows' else h
                    for i in range(n):
                        dd = round((i % period) / max(1, period - 1) * depth)
                        if along == 'rows':
                            if cut.get('start', True):
                                arr[y:y + dd, x + i, 3] = 0
                            if cut.get('end', True):
                                arr[y + h - dd:y + h, x + i, 3] = 0
                        else:
                            if cut.get('start', True):
                                arr[y + i, x:x + dd, 3] = 0
                            if cut.get('end', True):
                                arr[y + i, x + w - dd:x + w, 3] = 0
                if c.mat.params.get('outline') and w > 2 and h > 2 and face not in ('up', 'down'):
                    dark = c.mat.ramp[0]
                    arr[y + h - 1, x:x + w, :3] = (np.array(arr[y + h - 1, x:x + w, :3], dtype=float) * 0.75).astype(np.uint8)
        return Image.fromarray(arr, 'RGBA')

    @staticmethod
    def _apply_decal(arr, rect, dcl, mat):
        x0, y0, w, h = rect
        art = dcl.art
        ah = len(art)
        aw = max(len(r) for r in art)
        at = dcl.at
        if at[0] == 'center':
            ox = (w - aw) // 2
            oy = (h - ah) // 2 + at[1]
        elif at[0] == 'top':
            ox = (w - aw) // 2
            oy = at[1]
        elif at[0] == 'bottom':
            ox = (w - aw) // 2
            oy = h - ah - at[1]
        else:
            ox, oy = at
        for j, row in enumerate(art):
            for i, ch in enumerate(row):
                if ch in ('.', ' '):
                    continue
                px, py = ox + i, oy + j
                if not (0 <= px < w and 0 <= py < h):
                    continue
                col = dcl.palette[ch]
                if isinstance(col, int):
                    col = mat.ramp[col]
                    col = (col[0], col[1], col[2], mat.alpha)
                elif isinstance(col, tuple):
                    col = tuple(col[:3]) + (col[3] if len(col) > 3 else 255,)
                else:
                    col = hex_rgb(col)
                arr[y0 + py, x0 + px] = col

    # ------------------------------------------------------------------
    def _geometry_json(self):
        bones = []
        for b in self.bones.values():
            jb = {'name': b.name, 'pivot': _r(b.pivot)}
            if b.parent:
                jb['parent'] = b.parent
            if b.rotation and any(b.rotation):
                jb['rotation'] = _r(b.rotation)
            if b.locators:
                jb['locators'] = {k: _r(v) for k, v in b.locators.items()}
            if b.cubes:
                jc = []
                for c in b.cubes:
                    cj = {'origin': _r(c.origin), 'size': _r(c.size), 'uv': c.uv}
                    if c.inflate:
                        cj['inflate'] = round(c.inflate, 3)
                    if c.mirror:
                        cj['mirror'] = True
                    if c.rotation and any(c.rotation):
                        cj['pivot'] = _r(c.pivot if c.pivot else [c.origin[0] + c.size[0] / 2,
                                                                     c.origin[1], c.origin[2] + c.size[2] / 2])
                        cj['rotation'] = _r(c.rotation)
                    jc.append(cj)
                jb['cubes'] = jc
            bones.append(jb)
        vw, vh, vo = self.visible_bounds
        return {
            'format_version': '1.12.0',
            'minecraft:geometry': [{
                'description': {
                    'identifier': self.identifier,
                    'texture_width': self.tex_w,
                    'texture_height': self.tex_h,
                    'visible_bounds_width': vw,
                    'visible_bounds_height': vh,
                    'visible_bounds_offset': list(vo),
                },
                'bones': bones,
            }],
        }


def _r(v):
    return [round(float(x), 4) if not float(x).is_integer() else int(x) for x in v]


def dump(obj, path):
    import os
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, indent=2)
        f.write('\n')
