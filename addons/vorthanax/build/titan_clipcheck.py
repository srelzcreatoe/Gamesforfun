"""Self-intersection test for GORGAUTH across every animation (parallel).
Every cube is sampled on a ~4 px grid and tested against every other cube of a bone that is
not itself or its direct parent/child (joints are allowed to overlap where they hinge).
Tiny detail cubes (teeth, eyes, nostrils, tongue) are skipped as sources; cubes thinner than
2 px are skipped as targets. Usage: python3 titan_clipcheck.py [label-prefix ...]"""
import sys, os, math, collections, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import titan_model, titan_anims
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims

SKIP_SRC = ('teeth', 'nostril', 'eye', 'tongue', 'core')
SHRINK = 0.9
M = A = None
ALLOWED = None


def _prep():
    global M, A, ALLOWED
    M = titan_model.build()
    M.pack()
    A = titan_anims.build_all()


def adjacent(a, b):
    if a == b:
        return True
    ba, bb = M.bones[a], M.bones[b]
    return ba.parent == b or bb.parent == a


def grid(c, step=4.0):
    lo, hi = cube_local_corners(c)
    g = []
    for k in range(3):
        n = max(2, int(math.ceil((hi[k] - lo[k]) / step)) + 1) if hi[k] - lo[k] > 1e-6 else 1
        g.append(np.linspace(lo[k], hi[k], n))
    X, Y, Z = np.meshgrid(*g, indexing='ij')
    return np.stack([X.ravel(), Y.ravel(), Z.ravel(), np.ones(X.size)], 1)


def check(pose, hidden=()):
    mats = bone_matrices(M, pose)
    T_inv, T_lo, T_hi, T_b = [], [], [], []
    for n in M.order:
        if n in hidden:
            continue
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            if min(hi - lo) < 2.0:
                continue
            T_inv.append(np.linalg.inv(mats[n] @ cube_matrix(c)))
            T_lo.append(lo + SHRINK)
            T_hi.append(hi - SHRINK)
            T_b.append(n)
    T_inv = np.array(T_inv); T_lo = np.array(T_lo); T_hi = np.array(T_hi); T_b = np.array(T_b)
    hits = []
    for n in M.order:
        if n in hidden:
            continue
        allowed = np.array([not adjacent(n, b) for b in T_b])
        if not allowed.any():
            continue
        for c in M.bones[n].cubes:
            if c.mat in SKIP_SRC:
                continue
            pts = grid(c) @ (mats[n] @ cube_matrix(c)).T
            Q = np.einsum('sij,pj->spi', T_inv[allowed], pts)[..., :3]
            inside = np.all((Q > T_lo[allowed][:, None, :]) & (Q < T_hi[allowed][:, None, :]), axis=2)
            cnt = inside.sum(1)
            names = T_b[allowed]
            for k in np.nonzero(cnt)[0]:
                hits.append((n, names[k], int(cnt[k])))
    return hits


def _run(item):
    lst, label, lt = item
    pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
    # the boulder only exists while it is held (boulder_throw 0.5 s - 1.45 s)
    held = any(n == 'boulder_throw' and 0.5 <= t <= 1.45 for n, t in lst)
    return label, check(pose, () if held else ('boulder',))


def tests(n=13):
    T = [([('idle', t)], f'idle@{t:.2f}') for t in np.linspace(0, 4.0, 5)]
    for t in np.linspace(0, 2.4, n):
        T.append(([('walk', t)], f'walk@{t:.2f}'))
    for act, L, locos in titan_anims.TESTS:
        for loco in locos:
            for t in np.linspace(0, L, n):
                T.append(([(act, t), (loco, t)], f'{act}+{loco}@{t:.2f}'))
    return T


if __name__ == '__main__':
    only = sys.argv[1:]
    _prep()
    items = [(l, lab, lt) for l, lab in tests() for lt in (0.0, 1.7, 3.1)
             if not only or any(lab.startswith(o) for o in only)]
    with Pool(os.cpu_count(), initializer=_prep) as pool:
        res = pool.map(_run, items, chunksize=2)
    bad = 0; worst = {}; badlabels = []
    for label, h in res:
        if h:
            bad += 1; badlabels.append(label)
            for a, b, k in h:
                key = tuple(sorted((a, b)))
                if k > worst.get(key, (0, ''))[0]:
                    worst[key] = (k, label)
    print('frames with intersections:', bad, 'of', len(items))
    print(collections.Counter(l.split('@')[0] for l in badlabels).most_common(20))
    for (a, b), (k, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:40]:
        print(f'  {a:>12} x {b:<12} {k:4d}  {lab}')
