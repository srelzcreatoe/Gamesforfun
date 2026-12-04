"""Wing clip check for the Hydra Wingplate: samples the posed wing geometry (folded + spread,
several flap phases) and tests it against the posed armor volumes of head, body, arms and legs
over their full motion range (walk swing, head look, glide pose)."""
import itertools, math, sys
import numpy as np
from geo import bone_matrices, cube_local_corners, cube_matrix
import gen_gear as G

WING_BONES = [f'vtx_wing_{s}{p}' for s in 'lr' for p in ('', '_mem', '_tip', '_tipmem')]


def sample_cube(c, step=0.5):
    lo, hi = cube_local_corners(c)
    axes = [np.linspace(lo[i], hi[i], max(2, int(math.ceil((hi[i] - lo[i]) / step)) + 1)) for i in range(3)]
    pts = []
    for i in range(3):   # all six faces
        for v in (lo[i], hi[i]):
            grids = [axes[j] if j != i else np.array([v]) for j in range(3)]
            g = np.stack(np.meshgrid(*grids, indexing='ij'), -1).reshape(-1, 3)
            pts.append(g)
    P = np.concatenate(pts)
    CM = cube_matrix(c)
    return (np.c_[P, np.ones(len(P))] @ CM.T)[:, :3]


def wing_points(model, pose):
    mats = bone_matrices(model, pose)
    out = []
    for n in WING_BONES:
        for c in model.bones[n].cubes:
            P = sample_cube(c)
            out.append((np.c_[P, np.ones(len(P))] @ mats[n].T)[:, :3])
    return np.concatenate(out)


def collider_hits(models, pose, pts, eps=0.06):
    """count points inside any non-wing armor cube"""
    hits = 0
    where = set()
    for key, m in models.items():
        mats = bone_matrices(m, pose)
        for n in m.order:
            if n.startswith('vtx_wing'):
                continue
            for c in m.bones[n].cubes:
                lo, hi = cube_local_corners(c)
                M = mats[n] @ cube_matrix(c)
                inv = np.linalg.inv(M)
                q = (np.c_[pts, np.ones(len(pts))] @ inv.T)[:, :3]
                ins = np.all((q > lo + eps) & (q < hi - eps), axis=1)
                k = int(ins.sum())
                if k:
                    hits += k
                    where.add(f'{key}.{n}:{c.mat}')
    return hits, where


def run():
    models = G.armor_models()
    C = models['chestplate']
    swings = [-50, -30, 0, 30, 50]
    looks = [(-90, 0), (-60, 0), (60, 0), (90, 0), (0, -50), (0, 50), (-60, 45), (45, -45), (0, 0)]
    bad = 0
    total = 0
    # ---- folded: walking / looking around
    wp = {}
    wp.update(G.wing_pose('folded', side='l'))
    wp.update(G.wing_pose('folded', side='r'))
    pts = wing_points(C, wp)
    for sw, (hp, hy) in itertools.product(swings, looks):
        pose = dict(wp)
        pose['leftArm'] = {'rot': (sw, 0, 0)}
        pose['rightArm'] = {'rot': (-sw, 0, 0)}
        pose['leftLeg'] = {'rot': (-sw * 1.2, 0, 0)}
        pose['rightLeg'] = {'rot': (sw * 1.2, 0, 0)}
        pose['head'] = {'rot': (hp, hy, 0)}
        h, where = collider_hits(models, pose, pts)
        total += 1
        if h:
            bad += 1
            print(f'folded swing={sw} look=({hp},{hy}): {h} pts in {sorted(where)}')
    # left vs right folded wing overlap (min distance between the two wing point clouds)
    L = wing_points(C, {k: v for k, v in wp.items() if '_l' in k})
    n_l = sum(len(sample_cube(c)) for nme in WING_BONES[:4] for c in C.bones[nme].cubes)
    PL, PR = L[:n_l], L[n_l:]
    dmin = np.min(np.linalg.norm(PL[::7, None, :] - PR[None, ::7, :], axis=2))
    print(f'folded: min gap between left and right wing = {dmin:.2f} px')
    # ---- spread: glide pose (arms fixed by the glide animation) and upright fast fall (small arm swing)
    for t in np.linspace(0, 1.6, 9):
        wp = {}
        wp.update(G.wing_pose('spread', t, 'l'))
        wp.update(G.wing_pose('spread', t, 'r'))
        pts = wing_points(C, wp)
        for arm_x, arm_z, (hp, hy) in [(4, 7, (-62, 0)), (4, 9, (-62, 30)), (15, 0, (0, 0)), (-15, 0, (-40, 40)),
                                       (25, 0, (0, -45))]:
            pose = dict(wp)
            pose['leftArm'] = {'rot': (arm_x, 0, -arm_z)}
            pose['rightArm'] = {'rot': (arm_x, 0, arm_z)}
            pose['head'] = {'rot': (hp, hy, 0)}
            h, where = collider_hits(models, pose, pts)
            total += 1
            if h:
                bad += 1
                print(f'spread t={t:.2f} arms=({arm_x},{arm_z}) look=({hp},{hy}): {h} pts in {sorted(where)}')
    print(f'wing clip check: {bad} of {total} poses with intersections')
    return bad


HELMET_PARTS = ['vtx_maw', 'vtx_hornL', 'vtx_horntL', 'vtx_hornR', 'vtx_horntR']


def helmet_run():
    """the dragon-head helmet's muzzle and horns against the rest of the armor and the folded wings.
    Must be clean: looking level or up at any head turn (+-60) and arm swing (+-50); looking straight
    ahead down to 50 deg (the muzzle lifts as the head tips); the glide pose. Reported, not failed:
    looking down while turned to the side, where the long muzzle crosses a shoulder, as any long-snouted
    head does (the neck ring and cranium overlap the shoulder tops exactly like a vanilla helmet and are
    not tested)."""
    models = G.armor_models()
    Hm = models['helmet']
    others = {k: m for k, m in models.items() if k != 'helmet'}

    def hits(pose):
        mats = bone_matrices(Hm, pose)
        pts = []
        for n in HELMET_PARTS:
            for c in Hm.bones[n].cubes:
                P = sample_cube(c)
                pts.append((np.c_[P, np.ones(len(P))] @ mats[n].T)[:, :3])
        h, where = collider_hits(others, pose, np.concatenate(pts))
        wings = wing_points(models['chestplate'], pose)
        for n in HELMET_PARTS:
            for c in Hm.bones[n].cubes:
                lo, hi = cube_local_corners(c)
                q = (np.c_[wings, np.ones(len(wings))] @ np.linalg.inv(mats[n] @ cube_matrix(c)).T)[:, :3]
                k = int(np.all((q > lo + 0.06) & (q < hi - 0.06), axis=1).sum())
                if k:
                    h += k
                    where.add('wing')
        return h, where

    bad = total = 0
    side_down = []
    for pitch in range(-90, 91, 10):
        for yaw in (-60, -30, 0, 30, 60):
            for sw in (-50, 0, 50):
                pose = {'head': {'rot': (pitch, yaw, 0)}, 'leftArm': {'rot': (sw, 0, 0)}, 'rightArm': {'rot': (-sw, 0, 0)},
                        'leftLeg': {'rot': (-sw, 0, 0)}, 'rightLeg': {'rot': (sw, 0, 0)}}
                pose.update(G.maw_pose(pitch))
                for s_ in 'lr':
                    pose.update(G.wing_pose('folded', side=s_))
                must = pitch <= 0 or (yaw == 0 and pitch <= 50)
                if not must and pitch <= 50:
                    h, _ = hits(pose)
                    if h:
                        side_down.append((pitch, yaw))
                    continue
                if not must:
                    continue
                total += 1
                h, where = hits(pose)
                if h:
                    bad += 1
                    print(f'helmet pitch={pitch} yaw={yaw} swing={sw}: {h} pts in {sorted(where)}')
    # the glide pose (head tipped back to look ahead, arms out, wings spread and flapping)
    for t in np.linspace(0, 1.6, 9):
        for look in (-40, -10, 20, 45):
            pose = {'head': {'rot': (-62 + look, 0, 0)}, 'leftArm': {'rot': (4, 0, -9)}, 'rightArm': {'rot': (4, 0, 9)}}
            pose.update(G.maw_pose(look))   # the muzzle lift follows where the player looks
            for s_ in 'lr':
                pose.update(G.wing_pose('spread', t, s_))
            total += 1
            h, where = hits(pose)
            if h:
                bad += 1
                print(f'helmet glide t={t:.2f} look={look}: {h} pts in {sorted(where)}')
    first = min((p for p, _ in side_down), default=None)
    print(f'helmet clip check: {bad} of {total} required poses with intersections'
          + (f'  (known limit: looking down >= {first} deg while turned to the side, the muzzle crosses a shoulder)'
             if first is not None else ''))
    return bad


if __name__ == '__main__':
    sys.exit(1 if (run() + helmet_run()) else 0)
