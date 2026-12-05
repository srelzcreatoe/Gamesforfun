"""Animations for CINDERWAKE (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation.
Sign reminders: +x swings a hanging limb BACK (and pitches a forward-pointing bone's front DOWN,
a backward-pointing bone's end UP); +y turns the front toward the entity's right;
+z on a hanging limb swings it toward the entity's right (-x). Position is in model pixels, front = -z.

Actions that rear up are "planted" after they are written: the root's height at every key is solved
from the posed skeleton so the hind feet stay on the ground (plant())."""
import numpy as np

SCALE = 2.5
LT = 'q.life_time'
AT = 'q.anim_time'
TAILS = ['tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'fluke']
STACKS = [f'stack{i}' for i in range(7)]
NECK = ['neck0', 'neck1', 'neck2']
LEGS = ['fl', 'fr', 'hl', 'hr']


def _has_expr(pairs):
    """Bedrock only precomputes catmullrom on constant keyframes: a channel holding any Molang string is linear"""
    for _, v in pairs:
        for c in (v if isinstance(v, (list, tuple)) else [v]):
            if isinstance(c, str):
                return True
    return False


def K(*pairs, smooth=True):
    smooth = smooth and not _has_expr(pairs)
    out = {}
    for t, v in pairs:
        out[f'{float(t):.4g}'] = {'post': v, 'lerp_mode': 'catmullrom'} if smooth else v
    return out


def KT(T, vals, f):
    """keyframes from parallel time / value lists through f(value) -> [x, y, z]"""
    return K(*[(t, f(v)) for t, v in zip(T, vals)])


def base():
    """always on: deep slow breathing, the head scanning, gills and throat sac pulsing, barbels and tail drifting"""
    B = {}
    B['torso'] = {'position': [0, f'math.sin({LT}*50)*0.4', 0]}
    B['chest'] = {'rotation': [f'math.sin({LT}*50)*0.9', 0, 0]}
    B['neck0'] = {'rotation': [f'math.sin({LT}*50-40)*0.8', f'math.sin({LT}*11)*2.5', 0]}
    B['neck2'] = {'rotation': [0, f'math.sin({LT}*17+30)*2', 0]}
    B['head'] = {'rotation': [f'math.sin({LT}*29)*1.6', f'math.sin({LT}*13+40)*5+math.sin({LT}*41)*1.2',
                              f'math.sin({LT}*23)*1.5']}
    B['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*31))*2+math.pow(math.max(0,math.sin({LT}*9)),12)*10', 0, 0]}
    B['sac'] = {'scale': [f'1+math.sin({LT}*50)*0.03', f'1+math.sin({LT}*50)*0.05', 1]}
    for i, s in enumerate(('l1', 'r1', 'l2', 'r2')):
        B[f'barbel_{s}'] = {'rotation': [f'math.sin({LT}*40-{i * 50})*6', 0, f'math.sin({LT}*33-{i * 40})*5']}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [f'math.sin({LT}*30-{i * 28})*1.0', f'math.sin({LT}*24-{i * 30})*{1.4 + i * 0.8:.1f}', 0]}
    return {'loop': True, 'bones': B}


def idle():
    """weight shifts from side to side, the stacks steaming"""
    B = {}
    B['root'] = {'position': [f'math.sin({AT}*90)*0.5', 0, 0], 'rotation': [0, 0, f'math.sin({AT}*90)*0.7']}
    B['chest'] = {'rotation': [0, f'math.sin({AT}*90+60)*1.4', 0]}
    B['hips'] = {'rotation': [0, f'-math.sin({AT}*90+60)*1.0', 0]}
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


def _gait(w, off):
    ph = f'{AT}*{w}+{off}'
    return f'(-math.sin({ph}))', f'math.max(0,math.cos({ph}))'


GAIT_W = 150          # deg/s -> 2.4 s walk cycle
GAIT_OFF = {'hl': 0, 'fl': 90, 'hr': 180, 'fr': 270}


def walk():
    """heavy lateral-sequence walk: left hind, left fore, right hind, right fore; the spine snakes with it"""
    w = GAIT_W
    B = {}
    for tag, off in GAIT_OFF.items():
        sw, lf = _gait(w, off)
        front = tag[0] == 'f'
        B[f'leg_{tag}'] = {'rotation': [f'{sw}*{16 if front else 14}-{lf}*{6 if front else 4}', 0, 0]}
        B[f'shin_{tag}'] = {'rotation': [f'{lf}*{30 if front else 26}', 0, 0]}
        B[f'foot_{tag}'] = {'rotation': [f'-{lf}*{22 if front else 16}-{sw}*2', 0, 0]}
    B['root'] = {'position': [f'math.sin({AT}*{w}+45)*0.7', f'0.9-math.abs(math.sin({AT}*{w * 2}))*0.8', 0],
                 'rotation': [0, 0, f'math.sin({AT}*{w}+45)*1.4']}
    B['chest'] = {'rotation': [f'math.sin({AT}*{w * 2})*1.0', f'math.sin({AT}*{w}+180)*3.5', 0]}
    B['hips'] = {'rotation': [0, f'math.sin({AT}*{w})*3', 0]}
    B['neck0'] = {'rotation': [f'-math.sin({AT}*{w * 2}+30)*1.2', f'math.sin({AT}*{w})*2.5', 0]}
    B['head'] = {'rotation': [f'math.sin({AT}*{w * 2}+70)*1.4', f'math.sin({AT}*{w}+40)*2', 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [0, f'math.sin({AT}*{w}-{40 + i * 32})*{2.2 + i * 1.3:.1f}', 0]}
    return {'loop': True, 'animation_length': 2.4, 'bones': B}


def swim():
    """surface swimming: the legs paddle in slow strokes, the tail sculls side to side, head held high"""
    w = 120          # 3 s cycle
    B = {}
    for tag in LEGS:
        off = 0 if tag in ('fl', 'hr') else 180
        front = tag[0] == 'f'
        B[f'leg_{tag}'] = {'rotation': [f'math.sin({AT}*{w}+{off})*28-{10 if front else -14}', 0, 0]}
        B[f'shin_{tag}'] = {'rotation': [f'math.max(0,math.cos({AT}*{w}+{off}))*34+8', 0, 0]}
        B[f'foot_{tag}'] = {'rotation': [f'math.cos({AT}*{w}+{off})*22', 0, 0]}
    B['root'] = {'rotation': [0, 0, f'math.sin({AT}*{w})*3']}
    B['torso'] = {'rotation': [f'math.sin({AT}*{w * 2})*1.5', 0, 0]}
    B['neck0'] = {'rotation': [-10, f'math.sin({AT}*{w}+90)*3', 0]}
    B['neck1'] = {'rotation': [-4, 0, 0]}
    B['head'] = {'rotation': [f'8+math.sin({AT}*{w * 2})*2', f'math.sin({AT}*{w}+120)*3', 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [f'math.sin({AT}*{w * 2}-{i * 25})*2', f'math.sin({AT}*{w}-{30 + i * 40})*{5 + i * 2.6:.1f}', 0]}
    return {'loop': True, 'animation_length': 3.0, 'bones': B}


def _legs_brace(B, T, amt):
    """front legs reach forward / hind legs brace back by amt[k] (0..1)"""
    for tag in LEGS:
        front = tag[0] == 'f'
        B[f'leg_{tag}'] = {'rotation': KT(T, amt, lambda a, f=front: [(-8 if f else 6) * a, 0, 0])}


def roar():
    """lifts its chest off the ground, throws its head up and bellows; the stacks rattle"""
    B = {}
    T = (0, 0.55, 0.9, 2.2, 2.6, 3.0)
    up = (0, 1, 1, 1, 0.5, 0)
    B['torso'] = {'rotation': KT(T, up, lambda u: [-9 * u, 0, 0])}
    B['chest'] = {'rotation': KT(T, up, lambda u: [-6 * u, 0, 0])}
    for tag in ('fl', 'fr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, up, lambda u: [4 * u, 0, 0])}
    for tag in ('hl', 'hr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, up, lambda u: [9 * u, 0, 0])}
    B['neck0'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-16, 0, 0]), (2.2, [-16, 0, 0]), (3.0, [0, 0, 0]))}
    B['neck1'] = {'rotation': KT(T, up, lambda u: [-6 * u, 0, 0])}
    B['head'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-16, 0, 0]), (0.9, [-22, 0, 4]), (1.3, [-20, 7, -4]),
                               (1.7, [-22, -7, 4]), (2.2, [-16, 0, 0]), (3.0, [0, 0, 0]))}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.5, [12, 0, 0]), (0.8, [42, 0, 0]), (1.5, [46, 0, 0]),
                              (2.2, [42, 0, 0]), (2.6, [10, 0, 0]), (3.0, [0, 0, 0]))}
    B['sac'] = {'scale': K((0, [1, 1, 1]), (0.8, [1.2, 1.35, 1.1]), (2.2, [1.2, 1.35, 1.1]), (3.0, [1, 1, 1]))}
    for i, s in enumerate(STACKS):
        B[s] = {'rotation': K((0, [0, 0, 0]), (0.9, [f'math.sin({AT}*1300+{i * 60})*2', 0, 0]),
                              (2.2, [f'math.sin({AT}*1300+{i * 60})*2', 0, 0]), (2.6, [0, 0, 0]))}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (0.6, [6 - i, 0, 0]), (1.4, [8 - i, 6 + i * 3, 0]),
                              (2.2, [6 - i, -6 - i * 3, 0]), (3.0, [0, 0, 0]))}
    return {'animation_length': 3.0, 'bones': B, '_plant': 'feet'}


def rear_stomp():
    """rears up on its hind legs and drops its whole front half: the shockwave lands at 1.35 s"""
    B = {}
    T = (0, 0.75, 1.05, 1.25, 1.35, 1.7, 2.4)
    rear = (0, 1, 1.05, 0.4, -0.12, -0.06, 0)
    B['torso'] = {'rotation': KT(T, rear, lambda r: [-14 * r, 0, 0])}
    B['chest'] = {'rotation': KT(T, rear, lambda r: [-5 * r, 0, 0])}
    for tag in ('fl', 'fr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, -36, -40, -20, 4, 2, 0), lambda v: [v, 0, 0])}
        B[f'shin_{tag}'] = {'rotation': KT(T, (0, 34, 38, 10, -4, -2, 0), lambda v: [v, 0, 0])}
        B[f'foot_{tag}'] = {'rotation': KT(T, (0, 10, 12, 4, 0, 0, 0), lambda v: [v, 0, 0])}
    for tag in ('hl', 'hr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, rear, lambda r: [14 * r, 0, 0])}
    B['neck0'] = {'rotation': KT(T, (0, -6, -8, 4, 8, 4, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': KT(T, (0, -10, -12, 4, 10, 6, 0), lambda v: [v, 0, 0])}
    B['jaw'] = {'rotation': KT(T, (0, 24, 30, 18, 12, 8, 0), lambda v: [v, 0, 0])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': KT(T, (0, 12, 12, 4, -4, -2, 0), lambda v, i=i: [v * (1 - i * 0.12), 0, 0])}
    return {'animation_length': 2.4, 'bones': B, '_plant': 'feet'}


def bite():
    """coils the neck, lunges and snaps (the bite lands at 0.75 s)"""
    B = {}
    T = (0, 0.35, 0.6, 0.75, 0.95, 1.6)
    B['root'] = {'position': KT(T, (0, 2, -3, -5, -4, 0), lambda v: [0, 0, v])}
    B['neck0'] = {'rotation': KT(T, (0, -10, 4, 10, 8, 0), lambda v: [v, 0, 0])}
    B['neck1'] = {'rotation': KT(T, (0, -8, 2, 6, 4, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': KT(T, (0, -8, 4, 8, 6, 0), lambda v: [v, 0, 0])}
    B['jaw'] = {'rotation': KT(T, (0, 14, 44, 0, 4, 0), lambda v: [v, 0, 0])}
    B['chest'] = {'rotation': KT(T, (0, -3, 2, 4, 3, 0), lambda v: [v, 0, 0])}
    for tag in ('fl', 'fr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, 4, -6, -10, -8, 0), lambda v: [v, 0, 0])}
    for tag in ('hl', 'hr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, -4, 6, 9, 7, 0), lambda v: [v, 0, 0])}
    return {'animation_length': 1.6, 'bones': B, '_plant': 'feet'}


def tail_sweep():
    """winds the tail up to the left and scythes it across to the right (impact 1.0 s)"""
    B = {}
    T = (0, 0.5, 0.9, 1.05, 1.4, 2.2)
    wind = (0, 1, -0.6, -1, -0.8, 0)
    amp = (6, 12, 16, 18, 18, 16, 12)
    dip = (0, -4, -5, -5, -4, -3, -2)
    low = (0, 1, 1, 1, 0.8, 0)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K(*[(tt, [dip[i] * l, amp[i] * w, 0]) for tt, w, l in zip(T, wind, low)])}
    B['hips'] = {'rotation': K(*[(tt, [0, -6 * w, 0]) for tt, w in zip(T, wind)])}
    B['chest'] = {'rotation': K(*[(tt, [0, 5 * w, 0]) for tt, w in zip(T, wind)])}
    B['neck0'] = {'rotation': K(*[(tt, [0, 8 * w, 0]) for tt, w in zip(T, wind)])}
    B['head'] = {'rotation': K(*[(tt, [0, 8 * w, 0]) for tt, w in zip(T, wind)])}
    B['root'] = {'rotation': K(*[(tt, [0, -4 * w, 0]) for tt, w in zip(T, wind)])}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.9, [22, 0, 0]), (1.4, [16, 0, 0]), (2.2, [0, 0, 0]))}
    return {'animation_length': 2.2, 'bones': B}


BREATH_CHARGE = 2.4     # s: the vents light tail -> head, the sac swells
BREATH_FIRE = 5.2       # s: the Cinder Lance fires from 2.4 to 5.2, sweeping left -> right
BREATH_LEN = 6.0


def breath():
    """CINDER LANCE: braces, the reef vents light up tail to head, the throat sac swells, the jaw unhinges,
    then a sweeping atomic beam (2.4 - 5.2 s) and a steaming recovery"""
    B = {}
    C, F, L = BREATH_CHARGE, BREATH_FIRE, BREATH_LEN
    shake = f'math.sin({AT}*1500)'
    B['torso'] = {'rotation': K((0, [0, 0, 0]), (0.6, [3, 0, 0]), (C - 0.1, [4, 0, 0]), (C + 0.15, [-3, 0, 0]),
                                (F, [-2, 0, 0]), (L, [0, 0, 0]))}
    B['root'] = {'position': K((0, [0, 0, 0]), (0.6, [0, -1.5, 0]), (C - 0.1, [0, -2, 0]), (C + 0.15, [0, -1, 3]),
                               (F, [0, -1, 2.5]), (L, [0, 0, 0]))}
    for tag in LEGS:
        front = tag[0] == 'f'
        B[f'leg_{tag}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-6 if front else 5, 0, 0]),
                                         (F, [-6 if front else 5, 0, 0]), (L, [0, 0, 0]))}
    # neck lowers and aims during the charge, then the head sweeps the beam across
    B['neck0'] = {'rotation': K((0, [0, 0, 0]), (0.6, [4, -10, 0]), (C - 0.2, [6, -12, 0]), (C + 0.1, [-2, -12, 0]),
                                (3.8, [-2, 0, 0]), (F, [-2, 12, 0]), (L, [0, 0, 0]))}
    B['neck1'] = {'rotation': K((0, [0, 0, 0]), (0.6, [2, -4, 0]), (C, [2, -5, 0]), (3.8, [0, 0, 0]),
                                (F, [0, 5, 0]), (L, [0, 0, 0]))}
    B['head'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-4, -6, 0]), (C - 0.2, [-6, -7, f'{shake}*1.2']),
                               (C + 0.1, [-10, -7, 0]), (3.8, [-8, 0, 0]), (F, [-8, 7, 0]), (L, [0, 0, 0]))}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.6, [6, 0, 0]), (C - 0.3, [16, 0, 0]), (C, [48, 0, 0]),
                              (F, [50, 0, 0]), (F + 0.3, [20, 0, 0]), (L, [0, 0, 0]))}
    B['sac'] = {'scale': K((0, [1, 1, 1]), (C - 0.1, [1.4, 1.7, 1.3]), (C + 0.2, [1.1, 1.15, 1.05]),
                           (F, [1.15, 1.2, 1.05]), (L, [1, 1, 1]))}
    for i, s in enumerate(STACKS):
        lit = C * (6 - i) / 7 + 0.2          # stack6 (tail end) lights first
        B[s] = {'rotation': K((0, [0, 0, 0]), (lit, [0, 0, 0]), (lit + 0.15, [f'{shake}*2.5', 0, f'{shake}*1.5']),
                              (F, [f'{shake}*1.2', 0, 0]), (L, [0, 0, 0]))}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (0.8, [3, 0, 0]), (C, [5 - i * 0.5, 0, 0]),
                              (3.8, [4, 6 + i * 2, 0]), (F, [4, -6 - i * 2, 0]), (L, [0, 0, 0]))}
    for s in ('l1', 'r1', 'l2', 'r2'):
        B[f'barbel_{s}'] = {'rotation': K((0, [0, 0, 0]), (C, [-20, 0, 0]), (F, [-30, 0, 0]), (L, [0, 0, 0]))}
    return {'animation_length': L, 'bones': B, '_plant': 'feet'}


def vent_burst():
    """hunches over and its back vents blast scalding geysers all around it (burst at 1.0 s)"""
    B = {}
    T = (0, 0.6, 0.9, 1.0, 1.3, 2.0, 2.6)
    hunch = (0, 1, 1.15, 0.3, 0.2, 0.1, 0)
    B['torso'] = {'rotation': KT(T, hunch, lambda h: [4 * h, 0, 0])}
    B['root'] = {'position': KT(T, hunch, lambda h: [0, -3 * h, 0])}
    for tag in LEGS:
        front = tag[0] == 'f'
        B[f'leg_{tag}'] = {'rotation': KT(T, hunch, lambda h, f=front: [(-8 if f else 7) * h, 0, (-6 if tag[1] == 'l' else 6) * h])}
        B[f'shin_{tag}'] = {'rotation': KT(T, hunch, lambda h: [10 * h, 0, 0])}
    B['neck0'] = {'rotation': KT(T, (0, 10, 12, -14, -12, -4, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': KT(T, (0, 8, 10, -16, -14, -4, 0), lambda v: [v, 0, 0])}
    B['jaw'] = {'rotation': KT(T, (0, 8, 10, 40, 36, 12, 0), lambda v: [v, 0, 0])}
    for i, s in enumerate(STACKS):
        B[s] = {'rotation': KT(T, (0, 0, 2, -6, -3, 0, 0), lambda v, i=i: [f'{v}+math.sin({AT}*1600+{i * 50})*{2 if v else 0}', 0, 0])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': KT(T, (0, 6, 8, -4, -3, 0, 0), lambda v, i=i: [v * (1 - i * 0.08), 0, 0])}
    B['sac'] = {'scale': K((0, [1, 1, 1]), (0.9, [1.2, 1.3, 1.1]), (1.0, [1, 1, 1]), (2.6, [1, 1, 1]))}
    return {'animation_length': 2.6, 'bones': B, '_plant': 'feet'}


def tidal_crash():
    """stage II+: rears up as tall as it can and crashes down - a tidal wave rolls out ahead (impact 1.6 s)"""
    B = {}
    T = (0, 0.9, 1.3, 1.5, 1.6, 2.0, 2.6, 3.4)
    rear = (0, 1, 1.05, 0.3, -0.15, -0.1, -0.04, 0)
    B['torso'] = {'rotation': KT(T, rear, lambda r: [-20 * r, 0, 0])}
    B['chest'] = {'rotation': KT(T, rear, lambda r: [-8 * r, 0, 0])}
    for tag in ('fl', 'fr'):
        sx = 1 if tag[1] == 'l' else -1
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, -54, -60, -20, 6, 4, 2, 0), lambda v, sx=sx: [v, 0, -abs(v) * 0.25 * sx])}
        B[f'shin_{tag}'] = {'rotation': KT(T, (0, 44, 48, 10, -6, -3, 0, 0), lambda v: [v, 0, 0])}
        B[f'foot_{tag}'] = {'rotation': KT(T, (0, 16, 16, 4, 0, 0, 0, 0), lambda v: [v, 0, 0])}
    for tag in ('hl', 'hr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, rear, lambda r: [20 * r, 0, 0])}
    B['neck0'] = {'rotation': KT(T, (0, -10, -12, 4, 10, 8, 2, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': KT(T, (0, -14, -16, 6, 12, 8, 2, 0), lambda v: [v, 0, 0])}
    B['jaw'] = {'rotation': KT(T, (0, 40, 46, 20, 14, 30, 10, 0), lambda v: [v, 0, 0])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': KT(T, (0, 16, 17, 6, -5, -2, 0, 0), lambda v, i=i: [v * (1 - i * 0.12), 0, 0])}
    return {'animation_length': 3.4, 'bones': B, '_plant': 'feet'}


def emerge():
    """intro: surfaces from the deep (the script raises the body), shakes the sea off its head and roars"""
    B = {}
    T = (0, 0.8, 1.6, 2.4, 3.2, 3.8, 4.2, 4.6, 5.0, 5.6, 6.4)
    B['neck0'] = {'rotation': KT(T, (-26, -20, -24, -18, -10, -8, -8, -16, -18, -18, 0), lambda v: [v, 0, 0])}
    B['neck1'] = {'rotation': KT(T, (-8, -6, -8, -4, 0, 0, 0, -6, -6, -6, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([-14, 0, 0], [-10, 0, 0], [-14, 0, 0], [-8, 0, 0],
                                                           [2, 14, 10], [2, -14, -10], [2, 12, 8], [-20, 0, 0],
                                                           [-22, 4, 0], [-20, -4, 0], [0, 0, 0]))])}
    B['jaw'] = {'rotation': KT(T, (6, 14, 6, 14, 4, 6, 4, 44, 48, 44, 0), lambda v: [v, 0, 0])}
    for tag in LEGS:
        off = 0 if tag in ('fl', 'hr') else 1
        sw = [(-30 if (k + off) % 2 else 10) if t < 3.2 else 0 for k, t in enumerate(T)]
        B[f'leg_{tag}'] = {'rotation': KT(T, sw, lambda v: [v, 0, 0])}
        B[f'shin_{tag}'] = {'rotation': KT(T, [abs(v) * 0.8 for v in sw], lambda v: [v, 0, 0])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [-6, 0, 0]), (1.6, [-4, 10 + i * 3, 0]), (3.2, [0, -8 - i * 3, 0]),
                              (4.6, [6 - i, 0, 0]), (6.4, [0, 0, 0]))}
    B['sac'] = {'scale': K((0, [1, 1, 1]), (4.4, [1, 1, 1]), (4.8, [1.25, 1.4, 1.1]), (5.6, [1.25, 1.4, 1.1]),
                           (6.4, [1, 1, 1]))}
    for i, s in enumerate(STACKS):
        B[s] = {'rotation': K((0, [0, 0, 0]), (3.2, [0, 0, f'math.sin({AT}*1100+{i * 70})*3']), (4.2, [0, 0, 0]))}
    return {'animation_length': 6.4, 'bones': B}


def death():
    """recoils, staggers, the front legs fold, it rolls onto its side and the vents gutter out"""
    B = {}
    T = (0, 0.8, 1.6, 2.6, 3.6, 4.1, 4.5, 6.0, 9.0)
    B['torso'] = {'rotation': KT(T, (0, -10, -2, 4, 6, 4, 4, 4, 4), lambda v: [v, 0, 0])}
    B['root'] = {'rotation': KT(T, (0, 0, -3, 2, 30, 62, 58, 62, 62), lambda v: [0, 0, v])}
    for tag in ('fl', 'fr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, -20, -6, -26, -34, -30, -30, -30, -30), lambda v: [v, 0, 0])}
        B[f'shin_{tag}'] = {'rotation': KT(T, (0, 16, 4, 50, 60, 56, 56, 56, 56), lambda v: [v, 0, 0])}
    for tag in ('hl', 'hr'):
        B[f'leg_{tag}'] = {'rotation': KT(T, (0, 4, 0, 10, 18, 22, 20, 22, 22), lambda v: [v, 0, 0])}
        B[f'shin_{tag}'] = {'rotation': KT(T, (0, 0, 0, -8, -20, -24, -22, -24, -24), lambda v: [v, 0, 0])}
    B['neck0'] = {'rotation': KT(T, (0, -18, -6, 4, 6, 8, 7, 8, 8), lambda v: [v, 0, -v * 0.5])}
    B['neck1'] = {'rotation': KT(T, (0, -4, 0, 6, 10, 14, 13, 14, 14), lambda v: [v, -v * 0.4, 0])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [-20, 0, 0], [-8, 8, 0], [-4, -6, 0],
                                                           [8, -10, -8], [10, -14, -12], [9, -13, -11],
                                                           [10, -14, -12], [10, -14, -12]))])}
    B['jaw'] = {'rotation': KT(T, (0, 42, 20, 26, 30, 22, 24, 18, 18), lambda v: [v, 0, 0])}
    B['sac'] = {'scale': K((0, [1, 1, 1]), (0.8, [1.3, 1.4, 1.2]), (2.6, [1.1, 1.1, 1.05]), (6.0, [0.9, 0.85, 0.95]),
                           (9.0, [0.9, 0.85, 0.95]))}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (1.6, [4, 10 + i * 4, 0]), (3.6, [2, -6 - i * 3, 0]),
                              (4.5, [-2, 10 + i * 4, 0]), (6.0, [-3, 14 + i * 4, 0]), (9.0, [-3, 14 + i * 4, 0]))}
    for i, s in enumerate(STACKS):
        B[s] = {'rotation': K((0, [0, 0, 0]), (0.8, [f'math.sin({AT}*1400+{i * 60})*3', 0, 0]),
                              (2.6, [0, 0, 0]), (9.0, [0, 0, 0]))}
    return {'animation_length': 9.0, 'loop': 'hold_on_last_frame', 'bones': B, '_plant': 'body'}


# ------------------------------------------------------------------ planting (solved root height per key)
def _keytimes(an):
    ts = {0.0, an.get('animation_length', 0.0)}
    for chans in an['bones'].values():
        for ch in chans.values():
            if isinstance(ch, dict):
                ts.update(float(k) for k in ch)
    return sorted(ts)


def _corners(M, bones):
    from geo import to3
    pts = []
    for b in bones:
        for c in M.bones[b].cubes:
            o, s = c.origin, c.size
            for dx in (0, s[0]):
                for dz in (0, s[2]):
                    pts.append((b, np.r_[to3((o[0] + dx, o[1], o[2] + dz)), 1.0]))
                    pts.append((b, np.r_[to3((o[0] + dx, o[1] + s[1], o[2] + dz)), 1.0]))
    return pts


def plant(M, an):
    """rewrite the root's y position at every key time so the hind feet (or, for 'body', the lowest
    point of the whole body) rest on the ground"""
    from geo import bone_matrices
    from molang import pose_from_anims
    mode = an.pop('_plant', None)
    if not mode:
        return an
    if mode == 'feet':
        pts = _corners(M, ['foot_fl', 'foot_fr', 'foot_hl', 'foot_hr'])
    else:
        pts = _corners(M, [b for b in M.order])
    root = an['bones'].setdefault('root', {})
    old = root.get('position')
    keys = []
    for t in _keytimes(an):
        pose = pose_from_anims([(an, t)], {'Q': {'life_time': 0.0}})
        mats = bone_matrices(M, pose)
        lo = min((mats[b] @ p)[1] for b, p in pts)
        cur = pose.get('root', {}).get('pos', [0, 0, 0])
        if mode == 'body':
            want = cur[1] - lo - (1.0 if t > 3.5 else 0.0) if t >= 2.6 else cur[1] - min(lo, 0.0)
        else:
            want = cur[1] - lo
        keys.append((t, [round(cur[0], 3), round(want, 3), round(cur[2], 3)]))
    root['position'] = K(*keys)
    _ = old
    return an


def build_all(M=None):
    A = {'base': base(), 'idle': idle(), 'walk': walk(), 'swim': swim(), 'roar': roar(), 'rear_stomp': rear_stomp(),
         'bite': bite(), 'tail_sweep': tail_sweep(), 'breath': breath(), 'vent_burst': vent_burst(),
         'tidal_crash': tidal_crash(), 'emerge': emerge(), 'death': death()}
    if M is None:
        import cw_model
        M = cw_model.build()
    for an in A.values():
        plant(M, an)
    return A


# property values used by the client animation controllers, the script and the baked hitbox poses
MODES = {'idle': 0, 'walk': 1, 'swim': 2}
ACTIONS = {'roar': 1, 'rear_stomp': 2, 'bite': 3, 'tail_sweep': 4, 'breath': 5, 'vent_burst': 6, 'tidal_crash': 7,
           'emerge': 8}
