"""Geometry helpers shared by Sonic.exe and Xoniezer (build_model.py, build_xoniezer.py).

  fluffy_quill   a long flowing lock: a chain of segments, each one a bone so it can
                 ripple, with little wisps peeling off both edges so it reads fluffy
  glove_hand     a gloved hand: palm, three two-jointed fingers and a thumb, every
                 finger its own bone so hands can curl, claw, point and twitch
  fluff_ring     a thick fluffy cuff (gloves, socks): a ring with tufts sticking out

Bone names produced (side = "right" / "left"):
  {side}_hand, {side}_thumb, {side}_index(+2), {side}_middle(+2), {side}_ring(+2)
"""


def mirror_origin(origin, size):
    return [-(origin[0] + size[0]), origin[1], origin[2]]


def side_fns(side):
    """o(origin, size), p(point), r(rotation) that mirror right-side numbers onto the left."""
    m = side == "left"
    o = (lambda origin, size: mirror_origin(origin, size)) if m else (lambda origin, size: list(origin))
    p = (lambda v: [-v[0], v[1], v[2]]) if m else (lambda v: list(v))
    r = (lambda v: [v[0], -v[1], -v[2]]) if m else (lambda v: list(v))
    return o, p, r


def fluffy_quill(M, parent, name, pivot, rot, segs, curl, mat="quill", wisps=True):
    """segs: [(width, height, length)]; curl: extra downward bend per joint after the first."""
    z = pivot[2]
    n = len(segs)
    bones = []
    for i, (w, h, ln) in enumerate(segs):
        r = rot if i == 0 else [curl[i - 1], 0, 0]
        b = M.bone(f"{name}_s{i}", parent, [pivot[0], pivot[1], z], r)
        M.cube(b, [pivot[0] - w / 2, pivot[1] - h / 2, z], [w, h, ln], mat, tag=f"q{i}/{n}")
        if wisps and 1 <= i <= n - 3 and w >= 5:
            # a wisp peels off each edge of the lock, swept out and back
            for sgn in (-1, 1):
                ex = pivot[0] + sgn * w / 2
                ox = ex - 1 if sgn > 0 else ex - 1
                M.cube(b, [ox, pivot[1] + h / 2 - 1, z + 1], [2, 1, max(2, ln - 1)], mat,
                       rotation=[-8, sgn * 24, sgn * -14], pivot=[ex, pivot[1] + h / 2 - 0.5, z + 1], tag=f"q{i + 1}/{n}")
        if wisps and i == 1 and w >= 6:
            # a short tuft on top of the lock, flicking up
            M.cube(b, [pivot[0] - 1, pivot[1] + h / 2 - 0.5, z + 1], [2, 1, ln - 1], mat,
                   rotation=[18, 0, 0], pivot=[pivot[0], pivot[1] + h / 2, z + 1], tag=f"q{i}/{n}")
        bones.append(b)
        parent = b
        z += ln
    return bones


def glove_hand(M, side, forearm, wrist, palm, finger=(1, 2, 2), mat="glove", finger_mat=None):
    """
    wrist: (x, y) of the wrist on the RIGHT side (mirrored for left); the hand hangs down from it.
    palm:  (w, h, d) of the palm block.
    finger: (thickness, proximal length, distal length)
    The palm faces the body; fingers hang from its bottom in a row front-to-back and curl
    toward the body (z rotation; negative on the right hand, positive on the left).
    """
    o, p, r = side_fns(side)
    fm = finger_mat or mat
    wx, wy = wrist
    pw, ph, pd = palm
    t, l1, l2 = finger
    h = M.bone(f"{side}_hand", forearm, p([wx, wy, 0]))
    M.cube(h, o([wx - pw / 2, wy - ph, -pd / 2], [pw, ph, pd]), [pw, ph, pd], mat, tag="palm")
    by = wy - ph
    # three fingers along the front-back row, slightly toward the outer edge of the palm
    fx = wx - 0.5
    span = pd - t
    zs = [-span / 2, 0.0, span / 2]
    for nm, zc in zip(("index", "middle", "ring"), zs):
        f1 = M.bone(f"{side}_{nm}", h, p([fx, by, zc]))
        M.cube(f1, o([fx - t / 2, by - l1, zc - t / 2], [t, l1, t]), [t, l1, t], fm, tag="finger")
        f2 = M.bone(f"{side}_{nm}2", f1, p([fx, by - l1, zc]))
        M.cube(f2, o([fx - t / 2, by - l1 - l2, zc - t / 2], [t, l2, t]), [t, l2, t], fm, tag="fingertip")
    # thumb on the front inner corner, pointing forward and down
    tx = wx + pw / 2 - 1
    th = M.bone(f"{side}_thumb", h, p([tx, by + 1, -pd / 2]), r([-35, 0, 0]))
    M.cube(th, o([tx - t / 2, by + 1 - 3, -pd / 2 - t / 2], [t, 3, t]), [t, 3, t], fm, tag="thumb")
    return h


def fluff_ring(M, bone, side, center, y0, h, w, mat, tag="fluff"):
    """A ring of fluff around a limb at height y0..y0+h, centered at center=(x, z) on the RIGHT side."""
    o, p, r = side_fns(side)
    cx, cz = center
    M.cube(bone, o([cx - w / 2, y0, cz - w / 2], [w, h, w]), [w, h, w], mat, tag=tag)
    top = y0 + h
    # tufts poking out of the ring: front, back, outer side, and two corners, slightly tipped out
    tufts = [
        ([cx - 1, y0 + 0.5, cz - w / 2 - 1], [2, h, 1], [-22, 0, 0], [cx, top, cz - w / 2]),
        ([cx - 1.5, y0 + 0.5, cz + w / 2], [2, h, 1], [22, 0, 0], [cx, top, cz + w / 2]),
        ([cx - w / 2 - 1, y0 + 0.5, cz - 1], [1, h, 2], [0, 0, 22], [cx - w / 2, top, cz]),
        ([cx - w / 2 - 0.5, y0, cz - w / 2 - 0.5], [1, h, 1], [-14, 45, 10], [cx - w / 2, top, cz - w / 2]),
        ([cx + w / 2 - 0.5, y0 + 0.25, cz + w / 2 - 0.5], [1, h, 1], [14, 45, -10], [cx + w / 2, top, cz + w / 2]),
    ]
    for org, size, rot, piv in tufts:
        M.cube(bone, o(org, size), size, mat, rotation=r(rot), pivot=p(piv), tag=tag + "_tuft")


def invisible_skin(img, seed=7, shimmer=0.035):
    """Only what glows survives (the eyes); everything else is gone except a faint dark shimmer."""
    import random as _r
    rng = _r.Random(seed)
    out = img.copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a == 0 or a < 255:
                continue  # clear stays clear, glowing pixels (eyes) stay
            px[x, y] = (24, 22, 30, 46) if rng.random() < shimmer else (0, 0, 0, 0)
    return out
