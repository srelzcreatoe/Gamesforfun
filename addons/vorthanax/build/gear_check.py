"""Wing clip check for the Hydra Wingplate: samples the posed wing geometry (folded, and every flight
pose - hover, rise, dash, sink and blends of them - over a whole wingbeat) and tests it against the posed
armor volumes of head, body, arms and legs over their full motion range (walk swing, head look, the
flight pose's trailing legs, arms holding a weapon)."""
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
    # ---- flight: each pose and two blends over a full wingbeat, arms hanging / holding / swinging, legs
    # trailing as in animation.vorthanax.gear_fly, head looking around
    blends = [(k, {k: 1.0}) for k in G.FLY_POSES] + [('rise+dash', G.fly_weights(4.5, 15.0)),
                                                     ('hover+sink', G.fly_weights(-5.5, 3.0))]
    for name, w in blends:
        period = 360.0 / min(G.FLY_POSES[k]['freq'] for k in w if w[k])
        for t in np.linspace(0, period, 10, endpoint=False):
            wp = {}
            wp.update(G.wing_pose('fly', t, 'l', w))
            wp.update(G.wing_pose('fly', t, 'r', w))
            pts = wing_points(C, wp)
            # (right arm, left arm, head): in flight gear_fly takes 80% of the walking swing out, so an arm swings
            # at most ~12 deg back; forward it can go anywhere (attacks, aiming, holding a weapon)
            for (ra, rz), (la, lz), (hp, hy) in [((0, 3), (0, -3), (0, 0)), ((-18, 3), (12, -3), (30, 45)),
                                                 ((-40, 0), (12, 0), (-60, -60)), ((12, 0), (-30, 0), (0, 90)),
                                                 ((-90, 10), (-90, -10), (60, -30)), ((-120, 0), (-10, 0), (-30, 30))]:
                pose = dict(wp)
                pose['leftArm'] = {'rot': (la, 0, lz)}
                pose['rightArm'] = {'rot': (ra, 0, rz)}
                pose['leftLeg'] = {'rot': (12, 0, -4)}
                pose['rightLeg'] = {'rot': (16, 0, 4)}
                pose['head'] = {'rot': (hp, hy, 0)}
                h, where = collider_hits(models, pose, pts)
                total += 1
                if h:
                    bad += 1
                    print(f'flight {name} t={t:.2f} arms=({ra},{la}) look=({hp},{hy}): {h} pts in {sorted(where)}')
    print(f'wing clip check: {bad} of {total} poses with intersections')
    return bad


HELMET_PARTS = ['vtx_maw', 'vtx_hornL', 'vtx_horntL', 'vtx_hornR', 'vtx_horntR']


def helmet_run():
    """the dragon-head helmet's muzzle and horns against the rest of the armor and the folded wings.
    Must be clean: looking level or up at any head turn (+-60) and arm swing (+-50); looking straight
    ahead down to 50 deg (the muzzle lifts as the head tips); every flight pose. Reported, not failed:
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
    # in flight (upright, as creative flight): every flight pose over a wingbeat, looking up, ahead and down
    for k in G.FLY_POSES:
        period = 360.0 / G.FLY_POSES[k]['freq']
        for t in np.linspace(0, period, 8, endpoint=False):
            for look, yaw in ((-60, 0), (-20, 45), (0, -60), (30, 0), (50, 0)):
                pose = {'head': {'rot': (look, yaw, 0)}, 'leftArm': {'rot': (0, 0, -3)}, 'rightArm': {'rot': (-18, 0, 3)},
                        'leftLeg': {'rot': (12, 0, -4)}, 'rightLeg': {'rot': (16, 0, 4)}}
                pose.update(G.maw_pose(look))
                for s_ in 'lr':
                    pose.update(G.wing_pose(k, t, s_))
                total += 1
                h, where = hits(pose)
                if h:
                    bad += 1
                    print(f'helmet flight {k} t={t:.2f} look=({look},{yaw}): {h} pts in {sorted(where)}')
    first = min((p for p, _ in side_down), default=None)
    print(f'helmet clip check: {bad} of {total} required poses with intersections'
          + (f'  (known limit: looking down >= {first} deg while turned to the side, the muzzle crosses a shoulder)'
             if first is not None else ''))
    return bad


if __name__ == '__main__':
    sys.exit(1 if (run() + helmet_run()) else 0)
