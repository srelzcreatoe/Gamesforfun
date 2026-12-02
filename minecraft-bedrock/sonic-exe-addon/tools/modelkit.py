"""Tiny toolkit for writing Bedrock entity/block geometry and painting its texture.

Coordinates follow the Bedrock geometry convention: units are model pixels
(16 = one block), +Y is up, the model faces -Z, and the model's RIGHT side is
-X. Cubes use box UV; `Model.pack()` assigns UV origins and `paint()` paints a
face by name ("front", "back", "right", "left", "top", "bottom"), where
right/left are the model's own right/left. Faces are painted as seen from
outside the cube, upright (for top: the front edge is at the bottom of the
image).

Textures are drawn at `scale` texels per UV unit, so a 64x64 UV space with
scale 2 produces a 128x128 image.
"""
import json
import os
import random

from PIL import Image

FACES = ["right", "front", "left", "back", "top", "bottom"]


def clamp(v):
    return max(0, min(255, int(round(v))))


def mul(c, f):
    return tuple(clamp(ch * f) for ch in c[:3])


def lerp(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(clamp(a[i] + (b[i] - a[i]) * t) for i in range(3))


def hexc(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def in_ellipse(x, y, cx, cy, rx, ry):
    return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0


def num(v):
    return int(v) if float(v).is_integer() else round(float(v), 4)


class Bone:
    def __init__(self, name, parent, pivot, rotation=None):
        self.name = name
        self.parent = parent
        self.pivot = list(pivot)
        self.rotation = list(rotation) if rotation else None
        self.cubes = []


class Cube:
    def __init__(self, bone, origin, size, mat, rotation=None, pivot=None, tag="", inflate=0):
        self.bone = bone
        self.origin = list(origin)
        self.size = list(size)
        self.mat = mat
        self.rotation = list(rotation) if rotation else None
        self.pivot = list(pivot) if pivot else None
        self.tag = tag
        self.inflate = inflate
        self.uv = None
        for s in size:
            assert float(s).is_integer(), (tag, size)


class Model:
    def __init__(self, identifier, uv_w, uv_h, scale=2, seed=1, bounds=(3, 3, (0, 1.5, 0))):
        self.identifier = identifier
        self.uv_w, self.uv_h, self.scale = uv_w, uv_h, scale
        self.rng = random.Random(seed)
        self.bones = []
        self.bounds = bounds
        self.img = None

    # -- building ---------------------------------------------------------
    def bone(self, name, parent, pivot, rotation=None):
        b = Bone(name, parent.name if isinstance(parent, Bone) else parent, pivot, rotation)
        self.bones.append(b)
        return b

    def cube(self, bone, origin, size, mat, rotation=None, pivot=None, tag="", inflate=0):
        c = Cube(bone, origin, size, mat, rotation, pivot, tag, inflate)
        bone.cubes.append(c)
        return c

    @property
    def cubes(self):
        return [c for b in self.bones for c in b.cubes]

    # -- uv ---------------------------------------------------------------
    @staticmethod
    def footprint(c):
        w, h, d = (int(v) for v in c.size)
        return 2 * d + 2 * w, d + h

    def pack(self):
        cubes = sorted(self.cubes, key=lambda c: (-self.footprint(c)[1], -self.footprint(c)[0]))
        x = y = shelf = 0
        for c in cubes:
            fw, fh = self.footprint(c)
            if x + fw > self.uv_w:
                x, y, shelf = 0, y + shelf, 0
            c.uv = [x, y]
            x += fw
            shelf = max(shelf, fh)
        assert y + shelf <= self.uv_h, f"{self.identifier}: UV overflow {y + shelf} > {self.uv_h}"
        self.img = Image.new("RGBA", (self.uv_w * self.scale, self.uv_h * self.scale), (0, 0, 0, 0))
        return y + shelf

    # -- painting ---------------------------------------------------------
    def noisy(self, c, amt=0.07, speck=0.06, alpha=255):
        f = 1.0 + self.rng.uniform(-amt, amt)
        if self.rng.random() < speck:
            f *= 0.86
        return mul(c, f) + (alpha,)

    def face_rect(self, c, face):
        u, v = c.uv
        w, h, d = (int(s) for s in c.size)
        x, y, fw, fh = {
            "right": (u, v + d, d, h),
            "front": (u + d, v + d, w, h),
            "left": (u + d + w, v + d, d, h),
            "back": (u + 2 * d + w, v + d, w, h),
            "top": (u + d, v, w, d),
            "bottom": (u + d + w, v, w, d),
        }[face]
        s = self.scale
        return x * s, y * s, fw * s, fh * s

    def paint(self, c, face, fn):
        """fn(px, py, fw, fh) -> RGBA tuple or None (keep)."""
        x0, y0, fw, fh = self.face_rect(c, face)
        for py in range(fh):
            for px in range(fw):
                col = fn(px, py, fw, fh)
                if col is not None:
                    self.img.putpixel((x0 + px, y0 + py), col)

    def fill(self, c, base, amt=0.07, speck=0.06, top=1.1, bottom=0.72, grad=0.16, alpha=255):
        for face in FACES:
            if face == "top":
                f = lambda px, py, fw, fh: self.noisy(mul(base, top), amt, speck, alpha)
            elif face == "bottom":
                f = lambda px, py, fw, fh: self.noisy(mul(base, bottom), amt, speck, alpha)
            else:
                f = lambda px, py, fw, fh: self.noisy(mul(base, 1.0 - grad * py / max(1, fh - 1)), amt, speck, alpha)
            self.paint(c, face, f)

    def fill_all(self, painters, default=None):
        """painters: {mat: fn(model, cube)}; falls back to default(model, cube)."""
        for c in self.cubes:
            p = painters.get(c.mat, default)
            if p:
                p(self, c)

    def map_painter(self, rows, legend):
        """Paint a face from an ASCII map. legend: char -> callable(px, py) -> RGBA or None."""
        def fn(px, py, fw, fh):
            assert len(rows) == fh and all(len(r) == fw for r in rows), (self.identifier, fw, fh)
            ch = rows[py][px]
            if ch == ".":
                return None
            return legend[ch](px, py)
        return fn

    # -- export -----------------------------------------------------------
    def geometry(self):
        bones = []
        for b in self.bones:
            jb = {"name": b.name, "pivot": [num(v) for v in b.pivot]}
            if b.parent:
                jb["parent"] = b.parent
            if b.rotation and any(b.rotation):
                jb["rotation"] = [num(v) for v in b.rotation]
            if b.cubes:
                jb["cubes"] = []
                for c in b.cubes:
                    jc = {"origin": [num(v) for v in c.origin], "size": [num(v) for v in c.size], "uv": c.uv}
                    if c.inflate:
                        jc["inflate"] = c.inflate
                    if c.rotation and any(c.rotation):
                        jc["pivot"] = [num(v) for v in c.pivot]
                        jc["rotation"] = [num(v) for v in c.rotation]
                    jb["cubes"].append(jc)
            bones.append(jb)
        bw, bh, off = self.bounds
        return {
            "description": {
                "identifier": self.identifier,
                "texture_width": self.uv_w,
                "texture_height": self.uv_h,
                "visible_bounds_width": bw,
                "visible_bounds_height": bh,
                "visible_bounds_offset": list(off),
            },
            "bones": bones,
        }


def write_geo(path, geometries):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump({"format_version": "1.12.0", "minecraft:geometry": geometries}, f, indent=1)


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
