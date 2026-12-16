"""Self-intersection test for the boss hatchlings across every animation, at every growth stage (the baby's
big head is scaled up), like py_clipcheck.py. Every cube is sampled on a ~2 px grid (the pups are small) and
tested against every other cube of a bone that is not itself or its direct parent/child (joints may overlap
where they hinge). Tiny detail cubes (teeth, eyes, nostrils, the mouth lining, magma veins) are skipped as
sources; cubes thinner than 2 px are skipped as targets. It also checks the ground: with the feet planted on
y 0, nothing but the feet may dip more than GROUND_TOL px below it (the swim is in open water: skipped); the
Wither Lord's pup has no feet - it floats, so nothing of it may touch the ground at all, flying included.
The flight pose (the Wither Lord's pup carrying a rider) is tested alone and under every action.
Usage: python3 hatch_clipcheck.py [key ...]   (exit code 1 when anything clips)"""
import sys, os, math, collections, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import hatch_model, hatch_anims
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims

SKIP_SRC = ('teeth', 'nostril', 'eye', 'mouth', 'vein', 'crack', 'barbel')
SHRINK = 0.45
STEP = 2.0
GROUND_TOL = 0.6     # px
MODELS = {}
ANIMS = {}


def _prep():
    for k in hatch_model.BUILDERS:
        MODELS[k] = hatch_model.build(k)
        ANIMS[k] = hatch_anims.build_all(k, MODELS[k])


def adjacent(M, a, b):
    if a == b:
        return True
    ba, bb = M.bones[a], M.bones[b]
    return ba.parent == b or bb.parent == a


def grid(c, step=STEP):
    lo, hi = cube_local_corners(c)
    g = []
    for k in range(3):
        n = max(2, int(math.ceil((hi[k] - lo[k]) / step)) + 1) if hi[k] - lo[k] > 1e-6 else 1
        g.append(np.linspace(lo[k], hi[k], n))
    Xg, Yg, Zg = np.meshgrid(*g, indexing='ij')
    return np.stack([Xg.ravel(), Yg.ravel(), Zg.ravel(), np.ones(Xg.size)], 1)


def check(M, pose):
    mats = bone_matrices(M, pose)
    T_inv, T_lo, T_hi, T_b = [], [], [], []
    for n in M.order:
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
        allowed = np.array([not adjacent(M, n, b) for b in T_b])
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


def below_ground(key, M, pose):
    mats = bone_matrices(M, pose)
    feet = set(hatch_anims.FEET[key])
    out = []
    for n in M.order:
        if n in feet:
            continue
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            cs = np.array([[x, y, z, 1.0] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
            y = (cs @ (mats[n] @ cube_matrix(c)).T)[:, 1].min()
            if y < -GROUND_TOL:
                out.append((n, round(float(y), 2)))
                break
    return out


def _run(item):
    key, lst, label, lt, g = item
    M, A = MODELS[key], ANIMS[key]
    pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in lst],
                           {'Q': {'life_time': lt}, 'P': {'vorthanax:growth': g}})
    swim = any(n == 'swim' for n, _ in lst)
    return key, label, check(M, pose), ([] if swim else below_ground(key, M, pose))


def tests(key, n=13):
    T = [([], 'rest@0')]
    T += [([('idle', t)], f'idle@{t:.2f}') for t in np.linspace(0, 4.0, 9)]
    for t in np.linspace(0, hatch_anims.WALK_LEN, n):
        T.append(([('walk', t), ('idle', t)], f'walk@{t:.2f}'))
    if key == 'cinderwake':
        for t in np.linspace(0, hatch_anims.SWIM_LEN, n):
            T.append(([('swim', t)], f'swim@{t:.2f}'))
    if key == 'witherlord':
        for t in np.linspace(0, hatch_anims.FLY_LEN, n):
            T.append(([('fly', t)], f'fly@{t:.2f}'))
    for act, L in hatch_anims.TESTS[key]:
        for t in np.linspace(0, L, max(n, int(L * 10))):
            T.append(([(act, t), ('idle', t)], f'{act}+idle@{t:.2f}'))
            T.append(([(act, t), ('walk', t)], f'{act}+walk@{t:.2f}'))
            if key == 'witherlord':
                T.append(([(act, t), ('fly', t)], f'{act}+fly@{t:.2f}'))
    return T


if __name__ == '__main__':
    keys = sys.argv[1:] or list(hatch_model.BUILDERS)
    _prep()
    items = [(k, l, lab, lt, g) for k in keys for l, lab in tests(k) for lt in (0.0, 1.3, 2.9)
             for g in (0.0, 0.35, 1.0)]
    with Pool(int(os.environ.get('JOBS', os.cpu_count())), initializer=_prep) as pool:
        res = pool.map(_run, items, chunksize=8)
    fail = 0
    for k in keys:
        rk = [r for r in res if r[0] == k]
        bad = 0; worst = {}; badlabels = []; under = []
        for _, label, h, gnd in rk:
            if gnd:
                under.append((label, gnd))
            if h:
                bad += 1; badlabels.append(label)
                for a, b, c in h:
                    kk = tuple(sorted((a, b)))
                    if c > worst.get(kk, (0, ''))[0]:
                        worst[kk] = (c, label)
        print(f'[{k}] frames with intersections: {bad} of {len(rk)};  under the ground: {len(under)}')
        if bad:
            print('  ', collections.Counter(l.split('@')[0] for l in badlabels).most_common(12))
            for (a, b), (c, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:25]:
                print(f'    {a:>10} x {b:<10} {c:4d}  {lab}')
        for label, g in under[:8]:
            print('   under:', label, g)
        fail += bad + len(under)
    print('OK' if not fail else 'FAIL')
    sys.exit(1 if fail else 0)
