"""Self-intersection test for the Tidewake Sea and Glowscar Wastes creatures (realm4_mobs), like py_clipcheck.py:
every cube is sampled on a ~1 px grid and tested against every cube of a bone that is not itself, its parent or
its child (joints may overlap where they hinge), through every animation (actions over idle, as the game plays
them). Cubes thinner than 2 px are skipped as targets. The walkers are also checked against the ground: with the
feet planted at y 0, nothing may sink more than GROUND_TOL px below it or the whole body float above it.
Usage: python3 realm4_clipcheck.py [creature ...]   (exit code 1 when anything clips)"""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm4_mobs as RM
from geo import bone_matrices, cube_local_corners, cube_matrix
from molang import pose_from_anims

SHRINK = 0.45
GROUND_TOL = 1.6
STEP = 1.0


def grid(c, step=STEP):
    lo, hi = cube_local_corners(c)
    g = []
    for k in range(3):
        n = max(2, int(math.ceil((hi[k] - lo[k]) / step)) + 1) if hi[k] - lo[k] > 1e-6 else 1
        g.append(np.linspace(lo[k], hi[k], n))
    X, Y, Z = np.meshgrid(*g, indexing='ij')
    return np.stack([X.ravel(), Y.ravel(), Z.ravel(), np.ones(X.size)], 1)


def check(M, pose):
    mats = bone_matrices(M, pose)

    def adjacent(a, b):
        return a == b or M.bones[a].parent == b or M.bones[b].parent == a
    T = []
    for n in M.order:
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            if min(hi - lo) < 2.0:
                continue
            T.append((n, np.linalg.inv(mats[n] @ cube_matrix(c)), lo + SHRINK, hi - SHRINK))
    hits = []
    for n in M.order:
        for c in M.bones[n].cubes:
            pts = grid(c) @ (mats[n] @ cube_matrix(c)).T
            for tb, inv, lo, hi in T:
                if adjacent(n, tb):
                    continue
                q = pts @ inv.T
                inside = np.all((q[:, :3] > lo) & (q[:, :3] < hi), axis=1)
                if inside.any():
                    hits.append((n, tb, int(inside.sum())))
    return hits


def lowest(M, pose):
    mats = bone_matrices(M, pose)
    lo_y = 1e9
    for n in M.order:
        for c in M.bones[n].cubes:
            lo, hi = cube_local_corners(c)
            for x in (lo[0], hi[0]):
                for y in (lo[1], hi[1]):
                    for z in (lo[2], hi[2]):
                        q = mats[n] @ cube_matrix(c) @ np.array([x, y, z, 1.0])
                        lo_y = min(lo_y, q[1])
    return lo_y


def run(name):
    M = RM.build(name)
    A = RM.anims(name)
    acts = set(RM.ACTS[name].values())
    bad = []
    for an, a in A.items():
        L = a['animation_length']
        ts = np.linspace(0, L, max(6, int(L * 20)) + 1)
        for t in ts:
            lst = [(A['idle'], t)] if an in acts else []
            pose = pose_from_anims(lst + [(a, t)], {'Q': {'life_time': t, 'modified_move_speed': 0.3}})
            for h in check(M, pose):
                bad.append(f'{an}@{t:.2f} {h[0]} x {h[1]} ({h[2]} pts)')
            if RM.STATS_KIND.get(name) == 'walk' and an in ('idle', 'move'):
                y = lowest(M, pose)
                if y < -GROUND_TOL or y > GROUND_TOL:
                    bad.append(f'{an}@{t:.2f} ground: lowest point at {y:.1f} px')
    return bad


if __name__ == '__main__':
    names = sys.argv[1:] or RM.ORDER
    total = 0
    for n in names:
        b = run(n)
        uniq = sorted(set(x.split(' ', 1)[1] for x in b))
        print(f'{n:16s} {"OK" if not b else f"{len(b)} clips"}')
        for u in uniq[:12]:
            print('    ', u, ' e.g.', next(x.split(' ')[0] for x in b if x.endswith(u)))
        total += len(b)
    print('clip check:', 'OK' if total == 0 else f'{total} problems')
    sys.exit(1 if total else 0)
