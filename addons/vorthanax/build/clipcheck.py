"""Automated self-intersection test: samples every animation and checks that
wing membranes / wing bones never pass through the body, necks, legs or tail,
and that the three necks/heads never pass through each other."""
import sys, numpy as np
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import hydra_model, anims
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims


def group_of(bone):
    if bone.startswith('wing_l'):
        return 'wing_l'
    if bone.startswith('wing_r'):
        return 'wing_r'
    for s in 'lcr':
        if bone.startswith(f'neck_{s}') or bone in (f'head_{s}', f'jaw_{s}') or bone.startswith(f'horn_{s}'):
            return 'neck_' + s
    return 'body'


PAIRS = {('wing_l', 'body'), ('wing_r', 'body'), ('wing_l', 'neck_l'), ('wing_l', 'neck_c'), ('wing_l', 'neck_r'),
         ('wing_r', 'neck_l'), ('wing_r', 'neck_c'), ('wing_r', 'neck_r'), ('wing_l', 'wing_r'),
         ('neck_l', 'neck_c'), ('neck_c', 'neck_r'), ('neck_l', 'neck_r')}


def sample_points(c, M, n=4):
    lo, hi = cube_local_corners(c)
    CM = M @ cube_matrix(c)
    g = [np.linspace(lo[k], hi[k], n if hi[k] - lo[k] > 1e-6 else 1) for k in range(3)]
    X, Y, Z = np.meshgrid(*g, indexing='ij')
    P = np.stack([X.ravel(), Y.ravel(), Z.ravel(), np.ones(X.size)], 1)
    return (P @ CM.T)[:, :3]


def check(model, pose, shrink=0.75, only_first=False):
    mats = bone_matrices(model, pose)
    cubes = []
    for n in model.order:
        for c in model.bones[n].cubes:
            cubes.append((group_of(n), n, c, mats[n]))
    S_inv, S_lo, S_hi, S_g, S_n = [], [], [], [], []
    for g, n, c, M in cubes:
        if 0 in c.size:
            continue
        lo, hi = cube_local_corners(c)
        if min(hi - lo) < 2.0:
            continue
        S_inv.append(np.linalg.inv(M @ cube_matrix(c)))
        S_lo.append(lo + shrink); S_hi.append(hi - shrink); S_g.append(g); S_n.append(n)
    S_inv = np.array(S_inv); S_lo = np.array(S_lo); S_hi = np.array(S_hi); S_g = np.array(S_g)
    hits = []
    groups = sorted(set(S_g))
    for g, n, c, M in cubes:
        if not (g.startswith('wing') or g.startswith('neck')):
            continue
        if c.mat in ('teeth', 'nostril', 'eye'):
            continue
        allowed = np.array([gg != g and ((g, gg) in PAIRS or (gg, g) in PAIRS) for gg in S_g])
        if n.startswith('neck_') and n.endswith('0'):
            # the three necks share one fused root at the chest - allowed to merge there
            allowed &= np.array([not (nn.startswith('neck_') and nn.endswith('0')) for nn in S_n])
        if not allowed.any():
            continue
        pts = sample_points(c, M, 5 if 0 in c.size else 3)
        if n in ('wing_l', 'wing_r'):
            raw = sample_points(c, np.eye(4), 5 if 0 in c.size else 3)
            keep = np.abs(raw[:, 0]) > 24.0        # root strip is embedded in the flank/shoulder joint on purpose
            pts = pts[keep]
            if len(pts) == 0:
                continue
        P4 = np.c_[pts, np.ones(len(pts))]
        Q = np.einsum('sij,pj->spi', S_inv[allowed], P4)[..., :3]
        inside = np.all((Q > S_lo[allowed][:, None, :]) & (Q < S_hi[allowed][:, None, :]), axis=2)
        cnt = inside.sum(1)
        idx = np.nonzero(cnt)[0]
        names = np.array(S_n)[allowed]
        for k in idx:
            hits.append((n, names[k], int(cnt[k])))
    return hits


if __name__ == '__main__':
    M = hydra_model.build()
    M.pack()
    A = anims.build_all()
    tests = []
    for name, L in (('fly', 1.4), ('hover', 1.2), ('walk', 2.4)):
        base = ['ground'] if name == 'walk' else []
        for t in np.linspace(0, L, 15):
            tests.append(([(name, t)] + [(b, 0) for b in base], f'{name}@{t:.2f}'))
    for t in (0, 2.5, 5):
        tests.append(([('ground', 0)], f'ground lt{t}'))
    for act, L, loco in (('roar', 3.2, 'ground'), ('phase_roar', 4.0, 'ground'), ('bite', 1.8, 'ground'),
                         ('spit', 1.6, 'hover'), ('tail_sweep', 1.8, 'ground'), ('stomp', 1.6, 'ground'),
                         ('death', 6.0, 'ground'), ('breath_l', 1.0, 'hover'), ('breath_c', 1.0, 'hover'),
                         ('breath_r', 1.0, 'hover'), ('tri_beam', 1.0, 'hover'), ('roar', 3.2, 'hover'),
                         ('breath_l', 1.0, 'ground'), ('breath_r', 1.0, 'ground'), ('tri_beam', 1.0, 'ground'),
                         ('rift_lightning', 2.0, 'hover'), ('rift_lightning', 2.0, 'ground'), ('sky_call', 3.0, 'hover'),
                         ('sky_call', 3.0, 'ground'), ('void_beam', 1.0, 'hover'), ('void_beam', 1.0, 'ground'),
                         ('gust', 1.6, 'hover'), ('gust', 1.6, 'ground'), ('blink', 1.2, 'hover'), ('blink', 1.2, 'ground'),
                         ('dive', 0, 'dive')):
        for t in np.linspace(0, L, 13):
            lst = [(act, t)] if act != loco else [(act, t)]
            if loco != act:
                lst.append((loco, t * 0.9))
            tests.append((lst, f'{act}+{loco}@{t:.2f}'))
    bad = 0
    worst = {}
    for lst, label in tests:
        for lt in (0.0, 1.7):
            pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
            h = check(M, pose)
            if h:
                bad += 1
                for a, b, k in h:
                    key = (a, b)
                    worst[key] = max(worst.get(key, (0, ''))[0], k), label
    print('frames with intersections:', bad, 'of', len(tests) * 2)
    for (a, b), (k, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:40]:
        print(f'  {a:>14} x {b:<14} pts={k:3d}  e.g. {lab}')
