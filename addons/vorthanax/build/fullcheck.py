"""Self-intersection test across every locomotion + action combination (parallel)."""
import sys, os, collections, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import hydra_model, anims, clipcheck
from molang import pose_from_anims

M = A = None


def _init():
    global M, A
    M = hydra_model.build(); M.pack(); A = anims.build_all()


def _run(item):
    lst, label, lt = item
    pose = pose_from_anims([(A['base'], lt)] + [(A[n], t) for n, t in lst], {'Q': {'life_time': lt}})
    return label, clipcheck.check(M, pose)


def tests(n=11):
    T = []
    for name, L in (('fly', 1.4), ('hover', 1.2)):
        for t in np.linspace(0, L, n):
            T.append(([(name, t)], f'{name}@{t:.2f}'))
    for t in np.linspace(0, 2.4, n):
        T.append(([('walk', t), ('ground', 0)], f'walk@{t:.2f}'))
    for k in ('ground', 'dive', 'glide'):
        T.append(([(k, 0)], k))
    acts = [('roar', 3.2, ['ground', 'hover']), ('phase_roar', 4.0, ['ground']), ('bite', 1.8, ['ground']),
            ('spit', 1.6, ['hover', 'ground']), ('tail_sweep', 1.8, ['ground']), ('stomp', 1.6, ['ground']),
            ('death', 8.0, ['ground']), ('breath_l', 1.0, ['hover', 'ground']), ('breath_c', 1.0, ['hover', 'ground']),
            ('breath_r', 1.0, ['hover', 'ground']), ('tri_beam', 1.0, ['hover', 'ground']),
            ('rift_lightning', 2.0, ['glide', 'ground']), ('sky_call', 3.0, ['glide', 'ground'])]
    for act, L, locos in acts:
        for loco in locos:
            for t in np.linspace(0, L, n):
                T.append(([(act, t), (loco, t * 0.9)], f'{act}+{loco}@{t:.2f}'))
    return T


if __name__ == '__main__':
    only = sys.argv[1:]
    items = [(l, lab, lt) for l, lab in tests() for lt in (0.0, 1.7, 3.1)
             if not only or any(lab.startswith(o) for o in only)]
    with Pool(os.cpu_count(), initializer=_init) as pool:
        res = pool.map(_run, items, chunksize=4)
    bad = 0; worst = {}; badlabels = []
    for label, h in res:
        if h:
            bad += 1; badlabels.append(label)
            for a, b, k in h:
                if k > worst.get((a, b), (0, ''))[0]:
                    worst[(a, b)] = (k, label)
    print('frames with intersections:', bad, 'of', len(items))
    print(collections.Counter(l.split('@')[0] for l in badlabels).most_common(14))
    for (a, b), (k, lab) in sorted(worst.items(), key=lambda kv: -kv[1][0])[:30]:
        print(f'  {a:>12} x {b:<12} {k:3d}  {lab}')
