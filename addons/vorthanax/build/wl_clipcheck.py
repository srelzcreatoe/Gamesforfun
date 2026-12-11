"""Clip check for the Soulspire Expanse's models, like py_clipcheck.py:

  lord    THE WITHER LORD over every pose it can hold: rest, idle, the glide, the dormant slump, every action played
          over the idle, and the death. Every cube is sampled on a ~4 px grid and tested against every cube of a
          bone that is not itself or its direct parent/child (joints may overlap where they hinge). Eyes, the soul
          fire and runes are skipped as sources; cubes thinner than 2 px are skipped as targets.
  mobs    the four realm creatures (soul_mobs.py) over their idle / walk / attack poses, the same way.
  armor   the Wither Lord armour on the player body (gen_gear's humanoid rig) over the head / arm / leg sweep that
          gear_check.py uses, worn alone and mixed with every Hydra armour piece: no piece of one may enter the
          other, nor the helmet's maw and horns the chestplate's collar.

Usage: python3 wl_clipcheck.py [lord|mobs|armor ...]   (exit code 1 when anything clips)"""
import sys, os, math, collections, itertools, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims

SKIP_SRC = ('eye', 'soul', 'rune', 'void')
SHRINK = 0.9
M = A = None
SKIP_BONES = ()


def adjacent(Mdl, a, b):
    if a == b:
        return True
    ba, bb = Mdl.bones[a], Mdl.bones[b]
    return ba.parent == b or bb.parent == a


def grid(c, step=4.0):
    lo, hi = cube_local_corners(c)
    g = []
    for k in range(3):
        n = max(2, int(math.ceil((hi[k] - lo[k]) / step)) + 1) if hi[k] - lo[k] > 1e-6 else 1
        g.append(np.linspace(lo[k], hi[k], n))
    Xg, Yg, Zg = np.meshgrid(*g, indexing='ij')
    return np.stack([Xg.ravel(), Yg.ravel(), Zg.ravel(), np.ones(Xg.size)], 1)


def check(Mdl, pose, skip_bones=(), pairs_only=None):
    """(bone, bone, count) for every pair of non-adjacent bones whose cubes interpenetrate.
    pairs_only: optional predicate(bone_a, bone_b) limiting which pairs count"""
    mats = bone_matrices(Mdl, pose)
    T_inv, T_lo, T_hi, T_b = [], [], [], []
    for n in Mdl.order:
        if n in skip_bones:
            continue
        for c in Mdl.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            if min(hi - lo) < 2.0:
                continue
            T_inv.append(np.linalg.inv(mats[n] @ cube_matrix(c)))
            T_lo.append(lo + SHRINK)
            T_hi.append(hi - SHRINK)
            T_b.append(n)
    if not T_inv:
        return []
    T_inv = np.array(T_inv); T_lo = np.array(T_lo); T_hi = np.array(T_hi); T_b = np.array(T_b)
    hits = []
    for n in Mdl.order:
        if n in skip_bones:
            continue
        allowed = np.array([not adjacent(Mdl, n, b) and (pairs_only is None or pairs_only(n, b)) for b in T_b])
        if not allowed.any():
            continue
        for c in Mdl.bones[n].cubes:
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


# ------------------------------------------------------------------------------------------------ the Wither Lord
def _prep_lord():
    global M, A
    import wl_model, wl_anims
    M = wl_model.build()
    M.pack(width=256)
    A = wl_anims.build_all(M)


def _run_lord(item):
    lst, label, lt = item
    if label.startswith('death'):
        pose = pose_from_anims([(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
    else:
        pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
    return label, check(M, pose)


def lord_tests(n=13):
    import wl_anims
    T = [([], 'rest@0')]
    T += [([('idle', t)], f'idle@{t:.2f}') for t in np.linspace(0, 4.0, 5)]
    T += [([('walk', t)], f'walk@{t:.2f}') for t in np.linspace(0, 2.0, 9)]
    T += [([('dormant', t)], f'dormant@{t:.2f}') for t in np.linspace(0, 4.0, 5)]
    for act, L in wl_anims.TESTS:
        for t in np.linspace(0, L, max(n, int(L * 8))):
            T.append(([(act, t), ('idle', t)], f'{act}+idle@{t:.2f}'))
    for t in np.linspace(0, wl_anims.DEATH_LEN, 22):
        T.append(([('death', t)], f'death@{t:.2f}'))
    return T


def run_lord(only=()):
    _prep_lord()
    items = [(l, lab, lt) for l, lab in lord_tests() for lt in (0.0, 1.3, 2.9, 4.4)
             if not only or any(lab.startswith(o) for o in only)]
    with Pool(int(os.environ.get('JOBS', os.cpu_count())), initializer=_prep_lord) as pool:
        res = pool.map(_run_lord, items, chunksize=4)
    return report('the Wither Lord', res, len(items))


# ------------------------------------------------------------------------------------------------ realm creatures
def run_mobs():
    import soul_mobs
    bad = 0
    for key, (Mdl, An, tests) in soul_mobs.clip_models().items():
        res = []
        for lst, label, extra in tests:
            for lt in (0.0, 1.1, 2.3):
                Q = {'life_time': lt, 'modified_distance_moved': 0.0, 'modified_move_speed': 1.0,
                     'target_x_rotation': 0.0, 'target_y_rotation': 0.0}
                Q.update(extra.get('Q', {}))
                V = {'attack_time': 0.0}
                V.update(extra.get('V', {}))
                pose = pose_from_anims([(An[n], t) for n, t in lst], {'Q': Q, 'V': V})
                res.append((f'{key}:{label}@{lt}', check(Mdl, pose)))
        bad += report(key, res, len(res))
    return bad


# ------------------------------------------------------------------------------------------------ the armour
def run_armor():
    import wl_gear_models
    return wl_gear_models.clip_check(check, report)


def report(name, res, n):
    bad = 0
    worst = {}
    labels = []
    for label, h in res:
        if h:
            bad += 1
            labels.append(label)
            for a, b, k in h:
                key = tuple(sorted((a, b)))
                if k > worst.get(key, (0, ''))[0]:
                    worst[key] = (k, label)
    print(f'{name}: frames with intersections: {bad} of {n}')
    if bad:
        print('  ', collections.Counter(l.split('@')[0] for l in labels).most_common(20))
        if os.environ.get('VERBOSE'):
            for label, h in res:
                if h:
                    print('     ', label, h)
        for (a, b), (k, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:30]:
            print(f'    {a:>12} x {b:<12} {k:4d}  {lab}')
    return bad


if __name__ == '__main__':
    args = sys.argv[1:] or ['lord', 'mobs', 'armor']
    bad = 0
    if 'lord' in args:
        bad += run_lord([a for a in args if a not in ('lord', 'mobs', 'armor')])
    if 'mobs' in args:
        bad += run_mobs()
    if 'armor' in args:
        bad += run_armor()
    print('ALL CLEAR' if not bad else f'{bad} frames clip')
    sys.exit(1 if bad else 0)
