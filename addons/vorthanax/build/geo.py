"""Minimal Bedrock geometry toolkit: build bones/cubes, pack box UVs, export
geometry JSON, and evaluate posed meshes with the same conventions Blockbench
uses for Bedrock models (x mirrored, x/y rotations negated, Euler order ZYX)."""
import json, math
import numpy as np


class Cube:
    def __init__(self, origin, size, mat, rot=None, pivot=None, inflate=0.0,
                 uvkey=None, grad=None, tag=None):
        self.origin = [float(o) for o in origin]
        self.size = [int(round(s)) for s in size]
        self.mat = mat
        self.rot = list(rot) if rot else None
        self.pivot = list(pivot) if pivot else None
        self.inflate = float(inflate)
        self.uvkey = uvkey
        self.grad = grad          # (axis, invert) gradient hint for painters
        self.tag = tag            # free-form tag (e.g. which head)
        self.uv = None            # (u, v) assigned by packer
        self.bone = None


class Bone:
    def __init__(self, name, parent, pivot, rot=(0, 0, 0)):
        self.name = name
        self.parent = parent
        self.pivot = [float(p) for p in pivot]
        self.rot = [float(r) for r in rot]
        self.cubes = []
        self.locators = {}

    def box(self, origin, size, mat, **kw):
        c = Cube(origin, size, mat, **kw)
        c.bone = self
        self.cubes.append(c)
        return c


class Model:
    def __init__(self, identifier, scale_hint=1.0):
        self.identifier = identifier
        self.bones = {}
        self.order = []
        self.tex_w = 0
        self.tex_h = 0

    def bone(self, name, parent, pivot, rot=(0, 0, 0)):
        assert name not in self.bones, name
        if parent is not None:
            assert parent in self.bones, (name, parent)
        b = Bone(name, parent, pivot, rot)
        self.bones[name] = b
        self.order.append(name)
        return b

    def cubes(self):
        for n in self.order:
            for c in self.bones[n].cubes:
                yield c

    # ---------------- UV packing ----------------
    def pack(self, width=1024, pad=2):
        regions = {}
        items = []
        for c in self.cubes():
            w, h, d = c.size
            key = c.uvkey if c.uvkey is not None else id(c)
            if key in regions:
                continue
            regions[key] = None
            items.append((key, 2 * (d + w), d + h))
        items.sort(key=lambda t: (-t[2], -t[1]))
        x = y = 0
        shelf_h = 0
        placed = {}
        for key, W, H in items:
            W2, H2 = max(W, 1) + pad, max(H, 1) + pad
            if x + W2 > width:
                x = 0
                y += shelf_h
                shelf_h = 0
            placed[key] = (x, y)
            x += W2
            shelf_h = max(shelf_h, H2)
        total_h = y + shelf_h
        th = 64
        while th < total_h:
            th *= 2
        self.tex_w, self.tex_h = width, th
        for c in self.cubes():
            key = c.uvkey if c.uvkey is not None else id(c)
            c.uv = placed[key]
        return self.tex_w, self.tex_h

    # ---------------- export ----------------
    def to_json(self, vis_w=8, vis_h=8, vis_off=(0, 2, 0)):
        bones = []
        for n in self.order:
            b = self.bones[n]
            jb = {"name": b.name, "pivot": [round(v, 4) for v in b.pivot]}
            if b.parent:
                jb["parent"] = b.parent
            if any(abs(r) > 1e-6 for r in b.rot):
                jb["rotation"] = [round(v, 3) for v in b.rot]
            if b.cubes:
                cl = []
                for c in b.cubes:
                    jc = {"origin": [round(v, 4) for v in c.origin], "size": c.size,
                          "uv": [int(c.uv[0]), int(c.uv[1])]}
                    if c.inflate:
                        jc["inflate"] = round(c.inflate, 3)
                    if c.rot and any(abs(r) > 1e-6 for r in c.rot):
                        jc["pivot"] = [round(v, 4) for v in (c.pivot or c.origin)]
                        jc["rotation"] = [round(v, 3) for v in c.rot]
                    cl.append(jc)
                jb["cubes"] = cl
            if b.locators:
                jb["locators"] = {k: [round(v, 4) for v in p] for k, p in b.locators.items()}
            bones.append(jb)
        return {
            "format_version": "1.12.0",
            "minecraft:geometry": [{
                "description": {
                    "identifier": self.identifier,
                    "texture_width": self.tex_w,
                    "texture_height": self.tex_h,
                    "visible_bounds_width": vis_w,
                    "visible_bounds_height": vis_h,
                    "visible_bounds_offset": list(vis_off),
                },
                "bones": bones,
            }],
        }


# ---------------------------------------------------------------------------
# Posing / evaluation in "three space" (Blockbench internal space):
#   three_x = -bedrock_x ; rotations: [-rx, -ry, rz] ; Euler order ZYX
# ---------------------------------------------------------------------------
def rot_matrix(rx, ry, rz):
    """bedrock degrees -> 3x3 matrix in three space."""
    ax, ay, az = math.radians(-rx), math.radians(-ry), math.radians(rz)
    cx, sx = math.cos(ax), math.sin(ax)
    cy, sy = math.cos(ay), math.sin(ay)
    cz, sz = math.cos(az), math.sin(az)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def to3(p):
    return np.array([-p[0], p[1], p[2]], dtype=float)


def affine(R, t):
    M = np.eye(4)
    M[:3, :3] = R
    M[:3, 3] = t
    return M


def bone_matrices(model, pose=None):
    """pose: dict bone -> {'rot':[x,y,z], 'pos':[x,y,z], 'scale':s}
    returns dict bone -> 4x4 world matrix (three space, px units)."""
    pose = pose or {}
    mats = {}
    for n in model.order:
        b = model.bones[n]
        p = pose.get(n, {})
        r = b.rot
        ar = p.get('rot', (0, 0, 0))
        R = rot_matrix(r[0] + ar[0], r[1] + ar[1], r[2] + ar[2])
        sc = p.get('scale', 1.0)
        if not isinstance(sc, (list, tuple)):
            sc = (sc, sc, sc)
        S = np.diag([sc[0], sc[1], sc[2]])
        piv = to3(b.pivot)
        ap = p.get('pos', (0, 0, 0))
        tpos = np.array([-ap[0], ap[1], ap[2]], dtype=float)
        local = affine(np.eye(3), tpos + piv) @ affine(R @ S, np.zeros(3)) @ affine(np.eye(3), -piv)
        if b.parent:
            mats[n] = mats[b.parent] @ local
        else:
            mats[n] = local
    return mats


# face definitions in three space for a cube spanning [x0,x1]x[y0,y1]x[z0,z1]
# each face: name, normal, 4 corners as (xi,yi,zi) index into (lo,hi), ordered
# TL, TR, BR, BL as seen from outside; uv region function of (w,h,d)
FACES = {
    'north': ((0, 0, -1), [(1, 1, 0), (0, 1, 0), (0, 0, 0), (1, 0, 0)]),
    'south': ((0, 0, 1), [(0, 1, 1), (1, 1, 1), (1, 0, 1), (0, 0, 1)]),
    'east': ((1, 0, 0), [(1, 1, 1), (1, 1, 0), (1, 0, 0), (1, 0, 1)]),
    'west': ((-1, 0, 0), [(0, 1, 0), (0, 1, 1), (0, 0, 1), (0, 0, 0)]),
    'up': ((0, 1, 0), [(0, 1, 0), (1, 1, 0), (1, 1, 1), (0, 1, 1)]),
    'down': ((0, -1, 0), [(0, 0, 1), (1, 0, 1), (1, 0, 0), (0, 0, 0)]),
}


def face_uv_rect(face, u, v, w, h, d):
    """Box-UV region (x, y, width, height) for a face. Note: in three space the
    cube's x extent is still w; 'east' (three +x) uses the first d block."""
    if face == 'up':
        return (u + d, v, w, d)
    if face == 'down':
        return (u + d + w, v, w, d)
    if face == 'east':
        return (u, v + d, d, h)
    if face == 'north':
        return (u + d, v + d, w, h)
    if face == 'west':
        return (u + d + w, v + d, d, h)
    if face == 'south':
        return (u + 2 * d + w, v + d, w, h)


def cube_local_corners(c):
    """Cube corners in three space (before bone transform), with cube rotation."""
    o, s, inf = c.origin, c.size, c.inflate
    # bedrock -> three: x range [-(ox+sx), -ox]
    lo = np.array([-(o[0] + s[0]) - inf, o[1] - inf, o[2] - inf])
    hi = np.array([-o[0] + inf, o[1] + s[1] + inf, o[2] + s[2] + inf])
    return lo, hi


def cube_matrix(c):
    if not c.rot or not any(abs(r) > 1e-9 for r in c.rot):
        return np.eye(4)
    piv = to3(c.pivot or c.origin)
    R = rot_matrix(*c.rot)
    return affine(np.eye(3), piv) @ affine(R, np.zeros(3)) @ affine(np.eye(3), -piv)


def model_quads(model, mats, hidden=()):
    """Return arrays: positions (N,4,3), uvs (N,4,2) in texels, normals (N,3),
    plus list of (cube, face) per quad."""
    P, UV, NRM, META = [], [], [], []
    for n in model.order:
        if n in hidden:
            continue
        b = model.bones[n]
        M = mats[n]
        for c in b.cubes:
            lo, hi = cube_local_corners(c)
            CM = M @ cube_matrix(c)
            w, h, d = c.size
            u, v = c.uv
            for fname, (nrm, corners) in FACES.items():
                fx, fy, fw, fh = face_uv_rect(fname, u, v, w, h, d)
                if fw == 0 or fh == 0:
                    # zero-thickness planes: only faces with area are kept
                    pass
                if (fname in ('north', 'south') and (w == 0 or h == 0)) or \
                   (fname in ('east', 'west') and (d == 0 or h == 0)) or \
                   (fname in ('up', 'down') and (w == 0 or d == 0)):
                    continue
                pts = []
                for (ix, iy, iz) in corners:
                    p = np.array([hi[0] if ix else lo[0], hi[1] if iy else lo[1], hi[2] if iz else lo[2], 1.0])
                    pts.append((CM @ p)[:3])
                P.append(pts)
                UV.append([(fx, fy), (fx + fw, fy), (fx + fw, fy + fh), (fx, fy + fh)])
                nr = CM[:3, :3] @ np.array(nrm, float)
                NRM.append(nr / (np.linalg.norm(nr) + 1e-9))
                META.append((c, fname))
    return np.array(P), np.array(UV, float), np.array(NRM), META


def face_texel_points(c, fname):
    """For painting: model-space (bedrock, unposed bone layout incl. cube rot)
    position for every texel of a face. Returns (rect, pts[h,w,3], normal3)."""
    w, h, d = c.size
    u, v = c.uv
    fx, fy, fw, fh = face_uv_rect(fname, u, v, w, h, d)
    if fw <= 0 or fh <= 0:
        return None
    lo, hi = cube_local_corners(c)
    CM = cube_matrix(c)
    nrm, corners = FACES[fname]
    pts = []
    for (ix, iy, iz) in corners:
        p = np.array([hi[0] if ix else lo[0], hi[1] if iy else lo[1], hi[2] if iz else lo[2], 1.0])
        q = (CM @ p)[:3]
        pts.append(np.array([-q[0], q[1], q[2]]))  # back to bedrock coords
    TL, TR, BR, BL = pts
    jj, ii = np.mgrid[0:fh, 0:fw]
    s = (ii + 0.5) / fw
    t = (jj + 0.5) / fh
    top = TL[None, None, :] + (TR - TL)[None, None, :] * s[..., None]
    bot = BL[None, None, :] + (BR - BL)[None, None, :] * s[..., None]
    P = top + (bot - top) * t[..., None]
    n3 = CM[:3, :3] @ np.array(nrm, float)
    n3 = np.array([-n3[0], n3[1], n3[2]])
    return (fx, fy, fw, fh), P, n3, s, t
