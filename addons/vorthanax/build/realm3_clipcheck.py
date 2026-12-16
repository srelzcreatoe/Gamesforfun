"""Self-intersection and ground test for the Rift's and the Abyss's creatures and folk (realm3_mobs.py), like
py_clipcheck.py: every cube is sampled on a ~2 px grid and tested against every cube of a bone that is not itself
or its direct parent/child (joints may overlap where they hinge). Eyes and other tiny detail cubes are skipped as
sources; cubes thinner than 1 px are skipped as targets. A bone hung from elsewhere whose pivot sits on another
bone's cube (the folk's legs under the body) hinges there, so that joint may overlap too. Poses: idle over time, walking at full speed over a stride,
each attack and special over its length (on top of idle), and the folk's head turns. Walkers are also checked
against the ground: with the feet planted at y 0, nothing may dip more than GROUND_TOL below it.
Usage: python3 realm3_clipcheck.py [mob ...]   (exit code 1 when anything clips)"""
import sys, os, math, collections
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm3_mobs as R
from geo import bone_matrices, cube_local_corners, cube_matrix, to3
from molang import pose_from_anims

SKIP_SRC = ('eye', 'rune', 'spot')
SHRINK = 0.45
GROUND_TOL = 0.5          # px
FLIERS = {n for n, s in R.SPEC.items() if s.get('kind') == 'fly'} | {'obelith', 'ash_shade'}


HINGE = {}


def hinged(M, a, b):
    """a's pivot sits on (within 1 px of) one of b's cubes at rest: a swings on b there, so the joint may overlap
    (a leg hung from the root that hinges under the body, as vanilla legs do)"""
    key = (M.identifier, a, b)
    if key not in HINGE:
        p = to3(M.bones[a].pivot)
        HINGE[key] = any(bool(np.all(p >= cube_local_corners(c)[0] - 1.0) and np.all(p <= cube_local_corners(c)[1] + 1.0))
                         for c in M.bones[b].cubes)
    return HINGE[key]


def adjacent(M, a, b):
    if a == b:
        return True
    return M.bones[a].parent == b or M.bones[b].parent == a or hinged(M, a, b) or hinged(M, b, a)


def grid(c, step=2.0):
    lo, hi = cube_local_corners(c)
    g = []
    for k in range(3):
        n = max(2, int(math.ceil((hi[k] - lo[k]) / step)) + 1) if hi[k] - lo[k] > 1e-6 else 1
        g.append(np.linspace(lo[k], hi[k], n))
    X, Y, Z = np.meshgrid(*g, indexing='ij')
    return np.stack([X.ravel(), Y.ravel(), Z.ravel(), np.ones(X.size)], 1)


def clips(M, pose):
    mats = bone_matrices(M, pose)
    T = []
    for n in M.order:
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            if min(hi - lo) < 1.0:
                continue
            T.append((np.linalg.inv(mats[n] @ cube_matrix(c)), lo + SHRINK, hi - SHRINK, n))
    hits = []
    for n in M.order:
        for c in M.bones[n].cubes:
            if c.mat in SKIP_SRC:
                continue
            pts = grid(c) @ (mats[n] @ cube_matrix(c)).T
            for inv, lo, hi, b in T:
                if adjacent(M, n, b):
                    continue
                q = (pts @ inv.T)[:, :3]
                k = int(np.all((q > lo) & (q < hi), axis=1).sum())
                if k:
                    hits.append((n, b, k))
    return hits


def lowest(M, pose):
    mats = bone_matrices(M, pose)
    y = 1e9
    for n in M.order:
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            cs = np.array([[x, yy, z, 1.0] for x in (lo[0], hi[0]) for yy in (lo[1], hi[1]) for z in (lo[2], hi[2])])
            y = min(y, float((cs @ (mats[n] @ cube_matrix(c)).T)[:, 1].min()))
    return y


def poses(name, A):
    L = lambda k: A[f'animation.{R.NS}.{name}.{k}']
    base = {'life_time': 1.3, 'target_x_rotation': 0, 'target_y_rotation': 0,
            'modified_distance_moved': 0, 'modified_move_speed': 0}
    out = []
    for t in np.linspace(0, 6, 13):
        out.append((f'idle@{t:.1f}', [(L('idle'), t)], base))
    for d in np.linspace(0, 9.43, 17):          # one stride at the fastest cycle (38.17 deg per block)
        Q = dict(base, modified_distance_moved=float(d), modified_move_speed=1.0)
        out.append((f'walk@{d:.2f}', [(L('idle'), d), (L('walk'), d)], Q))
    for act in ('attack', 'special'):
        an = L(act)
        for t in np.linspace(0, an.get('animation_length', 1), 12):
            out.append((f'{act}@{t:.2f}', [(L('idle'), t), (an, t)], base))
    if name in ('riftkin', 'cinderfolk'):
        for tx in (-30, 0, 30):
            for ty in (-60, 0, 60):
                out.append((f'look@{tx},{ty}', [(L('idle'), 0.4)], dict(base, target_x_rotation=tx, target_y_rotation=ty)))
    return out


def run(name, M, A):
    bad, worst, under = 0, {}, []
    P = poses(name, A)
    for label, lst, Q in P:
        pose = pose_from_anims(lst, {'Q': Q})
        h = clips(M, pose)
        if h:
            bad += 1
            for a, b, k in h:
                key = tuple(sorted((a, b)))
                if k > worst.get(key, (0, ''))[0]:
                    worst[key] = (k, label)
        if name not in FLIERS:
            y = lowest(M, pose)
            if y < -GROUND_TOL:
                under.append((label, round(y, 2)))
    return len(P), bad, worst, under


if __name__ == '__main__':
    only = sys.argv[1:]
    MS = R.models()
    total = fails = 0
    for name, M in MS.items():
        if only and name not in only:
            continue
        A = R.anims_for(name)['animations']
        n, bad, worst, under = run(name, M, A)
        total += n
        fails += bad + len(under)
        print(f'{name:>13}: {n:3d} poses, {bad} with intersections, {len(under)} under the ground')
        for (a, b), (k, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:8]:
            print(f'      {a:>12} x {b:<12} {k:4d}  {lab}')
        for lab, y in under[:6]:
            print(f'      under the ground: {lab} (y {y} px)')
    print(f'poses with problems: {fails} of {total}')
    sys.exit(1 if fails else 0)
