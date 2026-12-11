"""Self-intersection test for PYRATHRAX across every animation (parallel), like sk_clipcheck.py.
Every cube is sampled on a ~4 px grid and tested against every other cube of a bone that is not itself or
its direct parent/child (joints may overlap where they hinge). Tiny detail cubes (teeth, eyes, nostrils,
the mouth lining, magma veins and cracks) are skipped as sources; cubes thinner than 2 px are skipped as targets.
It also checks the ground: with the pads planted at y 0, nothing but the six feet may dip more than GROUND_TOL
below it. Two moments are under the ground on purpose and are left out of that test (not of the clip test):
the burrow, which the script plays while it sinks the body into the floor, and the coiled necks of the
entrance before each one bursts up out of the magma lake (py_anims.NECK_RISE).
Usage: python3 py_clipcheck.py [label-prefix ...]   (exit code 1 when anything clips)"""
import sys, os, math, collections, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import py_model, py_anims
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims

SKIP_SRC = ('teeth', 'nostril', 'eye', 'mouth', 'vein', 'crack')
SKIP_BONES = ('beam0',)        # the breath beam is drawn by the glow overlay only
SHRINK = 0.9
M = A = None


def _prep():
    global M, A
    M = py_model.build()
    M.pack()
    A = py_anims.build_all(M)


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
    Xg, Yg, Zg = np.meshgrid(*g, indexing='ij')
    return np.stack([Xg.ravel(), Yg.ravel(), Zg.ravel(), np.ones(Xg.size)], 1)


def check(pose):
    mats = bone_matrices(M, pose)
    T_inv, T_lo, T_hi, T_b = [], [], [], []
    for n in M.order:
        if n in SKIP_BONES:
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
        if n in SKIP_BONES:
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


GROUND_TOL = 0.15      # blocks
FEET = tuple(py_anims.FEET)


def coiled(t):
    """the entrance's neck bones still coiled under the magma at time t"""
    out = set()
    for h, tr in py_anims.NECK_RISE.items():
        if t < tr:
            out |= {f'nk{h}_{i}' for i in range(py_anims.NECK_N)} | {f'head{h}', f'jaw{h}'}
    return out


def below_ground(pose, floor, skip=()):
    """bones (other than the feet) whose lowest corner is more than GROUND_TOL under floor (blocks)"""
    mats = bone_matrices(M, pose)
    S = py_anims.SCALE / 16
    out = []
    for n in M.order:
        if n in FEET or n in skip or n in SKIP_BONES:
            continue
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            cs = np.array([[x, y, z, 1.0] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
            y = (cs @ (mats[n] @ cube_matrix(c)).T)[:, 1].min() * S
            if y < floor - GROUND_TOL:
                out.append((n, round(float(y), 2)))
                break
    return out


def _run(item):
    lst, label, lt = item
    death = label.startswith('death')
    under = [] if death else [(A['base'], lt)]    # the corpse plays its death alone (gen_kaiju corpse_still)
    pose = pose_from_anims(under + [(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
    act, t = lst[0] if lst else ('rest', 0.0)
    if act == 'burrow':
        g = []                                     # sinking into the floor is the point
    else:
        g = below_ground(pose, 0.0, coiled(t) if act == 'emerge' else ())
    return label, check(pose), g


def tests(n=13):
    T = [([], 'rest@0')]
    T += [([('idle', t)], f'idle@{t:.2f}') for t in np.linspace(0, 4.0, 5)]
    for t in np.linspace(0, py_anims.WALK_LEN, 2 * n):
        T.append(([('walk', t)], f'walk@{t:.2f}'))
    for act, L in py_anims.TESTS:
        for t in np.linspace(0, L, max(n, int(L * 6))):
            T.append(([(act, t), ('idle', t)], f'{act}+idle@{t:.2f}'))
    for t in np.linspace(0, 9.0, 19):
        T.append(([('death', t)], f'death@{t:.2f}'))
    return T


if __name__ == '__main__':
    only = sys.argv[1:]
    _prep()
    items = [(l, lab, lt) for l, lab in tests() for lt in (0.0, 1.7, 3.1)
             if not only or any(lab.startswith(o) for o in only)]
    with Pool(int(os.environ.get('JOBS', os.cpu_count())), initializer=_prep) as pool:
        res = pool.map(_run, items, chunksize=2)
    bad = 0; worst = {}; badlabels = []; under = []
    for label, h, g in res:
        if g:
            under.append((label, g))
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
    print('frames with a part under the ground:', len(under), 'of', len(items))
    for label, g in under[:20]:
        print('  ', label, g)
    sys.exit(1 if bad or under else 0)
