"""Animations for SKARNOX, THE GLOWSCAR TYRANT (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation.
Sign reminders (geo.py conventions): +x swings a hanging limb BACK (and pitches a forward-pointing bone's
front DOWN, a backward-pointing bone's end UP); +y turns the front toward the entity's right;
+z drops the entity's left side (on a hanging limb it swings toward the entity's right, -x).
Position is in model pixels, front = -z.

Every action keeps its feet on the ground: after an animation is written, the root's height at each key
is solved from the posed skeleton so the lowest sole rests at y 0 (plant()). The walk is written as
keyframes for the same reason. The foot bones are counter-rotated (flat()) so soles stay flat while the
legs swing."""
import numpy as np

SCALE = 3.4
LT = 'q.life_time'
AT = 'q.anim_time'
TAILS = ['tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'club']
CLUSTERS = ['cr_tail3', 'cr_tail2', 'cr_tail1', 'cr_tail0', 'cr_hip', 'cr_back1', 'cr_back0', 'cr_spine', 'cr_sh_l', 'cr_sh_r']
SIDES = (('l', 1), ('r', -1))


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


def X(T, vals, k=1.0):
    return KT(T, vals, lambda v: [round(v * k, 3), 0, 0])


def leg(B, s, T, thigh, shin, ankle, foot_world=None, body=None, splay=None):
    """one leg from per-key joint angles (x, added to rest); the foot is counter-rotated so the sole keeps the
    given world pitch (0 = flat; + = toes down) whatever the hip, knee and ankle do. body: the summed x
    rotation the root / pelvis add at each key (the leg hangs from them)."""
    n = len(T)
    body = body or [0] * n
    fw = foot_world or [0] * n
    sp = splay or [0] * n
    sx = 1 if s == 'l' else -1
    B[f'thigh_{s}'] = {'rotation': K(*[(T[i], [round(thigh[i], 3), 0, round(-sp[i] * sx, 3)]) for i in range(n)])}
    B[f'shin_{s}'] = {'rotation': K(*[(T[i], [round(shin[i], 3), 0, round(sp[i] * sx, 3)]) for i in range(n)])}
    B[f'ankle_{s}'] = {'rotation': X(T, ankle)}
    B[f'foot_{s}'] = {'rotation': K(*[(T[i], [round(fw[i] - (body[i] + thigh[i] + shin[i] + ankle[i]), 3), 0, 0])
                                      for i in range(n)])}


# ------------------------------------------------------------------ always on
def base():
    """slow heavy breathing, the head scanning, the jaw working, the arms and tail drifting"""
    B = {}
    B['chest'] = {'rotation': [f'math.sin({LT}*50)*0.8', 0, 0]}
    B['neck'] = {'rotation': [f'math.sin({LT}*50-40)*0.7', f'math.sin({LT}*11)*2.2', 0]}
    B['head'] = {'rotation': [f'math.sin({LT}*29)*1.4', f'math.sin({LT}*13+40)*4+math.sin({LT}*41)*1.0',
                              f'math.sin({LT}*23)*1.2']}
    B['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*31))*1.5+math.pow(math.max(0,math.sin({LT}*9)),12)*8', 0, 0]}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': [f'math.sin({LT}*40+{20 * sx})*2', 0, f'math.sin({LT}*33+{40 * sx})*1.2']}
        B[f'hand_{s}'] = {'rotation': [f'math.sin({LT}*47+{30 * sx})*3', 0, 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [f'math.sin({LT}*30-{i * 28})*0.8', f'math.sin({LT}*24-{i * 30})*{1.2 + i * 0.7:.1f}', 0]}
    return {'loop': True, 'bones': B}


def idle():
    """weight shifts from foot to foot, the tail swaying against it"""
    B = {}
    B['root'] = {'position': [f'math.sin({AT}*90)*0.5', 0, 0]}
    B['pelvis'] = {'rotation': [0, f'math.sin({AT}*90+60)*1.2', f'math.sin({AT}*90)*0.8']}
    B['chest'] = {'rotation': [0, f'-math.sin({AT}*90+60)*1.6', 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [0, f'-math.sin({AT}*90+{20 + i * 25})*{1.0 + i * 0.5:.1f}', 0]}
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


# ------------------------------------------------------------------ the walk (keyframed so plant() can ground it)
WALK_LEN = 2.4
WALK_N = 12          # keys per cycle
STRIDE = 13.0        # degrees each thigh swings either side of the rest angle


def _walk_leg(s):
    """joint angles over one cycle (s = 0: heel strike with the leg forward); stance 0 - 0.6, swing 0.6 - 1"""
    A = STRIDE
    if s < 0.6:
        k = s / 0.6
        thigh = -A + 2 * A * k
        shin = 6 * np.sin(np.pi * k)          # a little knee give mid-stance
        ankle = -3 * np.sin(np.pi * k)
        foot = 10 * max(0.0, (k - 0.75) / 0.25)    # heel peels up at toe-off
    else:
        k = (s - 0.6) / 0.4
        thigh = A - 2 * A * (0.5 - 0.5 * np.cos(np.pi * k))
        shin = 34 * np.sin(np.pi * min(1.0, k * 1.15))
        ankle = -18 * np.sin(np.pi * min(1.0, k * 1.15))
        foot = 10 * (1 - k) + 4 * np.sin(np.pi * k)
    return thigh, shin, ankle, foot


def walk():
    """a heavy, deliberate stride: hips roll over the planted leg, the torso counter-twists, the arms pump a
    little, the head bobs and the heavy tail swings against the stride"""
    L, n = WALK_LEN, WALK_N
    T = [round(L * i / n, 4) for i in range(n + 1)]
    ph = [i / n for i in range(n + 1)]
    B = {}
    pel_x = [1.5 + 1.0 * np.cos(4 * np.pi * p) for p in ph]       # dips at each heel strike
    B['pelvis'] = {'rotation': K(*[(T[i], [round(pel_x[i], 3), round(4 * np.sin(2 * np.pi * ph[i]), 3),
                                           round(2.2 * np.sin(2 * np.pi * ph[i] + np.pi / 2), 3)]) for i in range(n + 1)])}
    for s, off in (('l', 0.0), ('r', 0.5)):
        vals = [_walk_leg((p + off) % 1.0) for p in ph]
        leg(B, s, T, [v[0] for v in vals], [v[1] for v in vals], [v[2] for v in vals], [v[3] for v in vals], pel_x)
    B['root'] = {'position': K(*[(T[i], [round(1.2 * np.sin(2 * np.pi * ph[i] + np.pi / 2), 3), 0, 0]) for i in range(n + 1)])}
    B['torso'] = {'rotation': K(*[(T[i], [round(2 + 1.2 * np.cos(4 * np.pi * ph[i] + 0.6), 3),
                                          round(-3 * np.sin(2 * np.pi * ph[i]), 3), 0]) for i in range(n + 1)])}
    B['chest'] = {'rotation': K(*[(T[i], [0, round(-3 * np.sin(2 * np.pi * ph[i]), 3),
                                          round(-1.2 * np.sin(2 * np.pi * ph[i] + np.pi / 2), 3)]) for i in range(n + 1)])}
    B['neck'] = {'rotation': K(*[(T[i], [round(-2 * np.cos(4 * np.pi * ph[i] + 1.0), 3), round(2.5 * np.sin(2 * np.pi * ph[i]), 3), 0])
                                 for i in range(n + 1)])}
    B['head'] = {'rotation': K(*[(T[i], [round(2.4 * np.cos(4 * np.pi * ph[i] + 1.6), 3), round(1.5 * np.sin(2 * np.pi * ph[i]), 3), 0])
                                 for i in range(n + 1)])}
    for s, off in (('l', 0.5), ('r', 0.0)):       # arms swing against their own side's leg
        B[f'arm_{s}'] = {'rotation': K(*[(T[i], [round(-7 * np.cos(2 * np.pi * (ph[i] + off)), 3), 0, 0]) for i in range(n + 1)])}
        B[f'forearm_{s}'] = {'rotation': K(*[(T[i], [round(-5 + 5 * np.cos(2 * np.pi * (ph[i] + off) + 0.6), 3), 0, 0])
                                            for i in range(n + 1)])}
    for i, t in enumerate(TAILS):
        amp = 3.0 + i * 1.6
        B[t] = {'rotation': K(*[(T[k], [round(0.8 * np.cos(4 * np.pi * ph[k] - i * 0.5), 3),
                                        round(amp * np.sin(2 * np.pi * ph[k] - 0.9 - i * 0.45), 3), 0]) for k in range(n + 1)])}
    return {'loop': True, 'animation_length': L, 'bones': B, '_plant': 'feet'}


# ------------------------------------------------------------------ attacks
def roar():
    """rears back, throws its arms wide and bellows with the jaw unhinged; the tail lashes"""
    B = {}
    T = (0, 0.5, 0.9, 1.4, 1.8, 2.2, 2.6, 3.0)
    up = (0, 1, 1, 1, 1, 1, 0.45, 0)
    B['pelvis'] = {'rotation': X(T, up, -3)}
    B['torso'] = {'rotation': X(T, up, -3)}
    B['chest'] = {'rotation': X(T, up, -5)}
    B['neck'] = {'rotation': KT(T, (0, -10, -14, -14, -14, -12, -6, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [-10, 0, 0], [-16, 0, 3], [-14, 7, -3], [-16, -7, 3],
                                                           [-14, 0, 0], [-6, 0, 0], [0, 0, 0]))])}
    B['jaw'] = {'rotation': X(T, (0, 14, 40, 44, 44, 40, 10, 0))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, up, lambda u, sx=sx: [round(-26 * u, 3), 0, round(-24 * u * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, up, 12)}
        B[f'hand_{s}'] = {'rotation': X(T, up, -16)}
    leg(B, 'l', T, [-2 * u for u in up], [3 * u for u in up], [0] * len(T), body=[-3 * u for u in up])
    leg(B, 'r', T, [-2 * u for u in up], [3 * u for u in up], [0] * len(T), body=[-3 * u for u in up])
    for i, t in enumerate(TAILS):
        p_ = 0 if i == 0 else 5
        B[t] = {'rotation': K((0, [0, 0, 0]), (0.6, [p_, 0, 0]), (1.3, [p_, 6 + i * 2, 0]), (2.1, [p_, -6 - i * 2, 0]), (3.0, [0, 0, 0]))}
    return {'animation_length': 3.0, 'bones': B, '_plant': 'feet'}


def stomp():
    """hauls its left leg up, rears back, and drives the foot down: the quake lands at 1.1 s"""
    B = {}
    T = (0, 0.45, 0.85, 1.0, 1.1, 1.3, 1.8, 2.4)
    lift = (0, 0.8, 1.0, 0.55, 0.0, 0.0, 0.0, 0.0)
    rear = (0, 0.8, 1.0, 0.2, -0.7, -0.5, -0.2, 0)
    pel = [-6 * r for r in rear]
    B['pelvis'] = {'rotation': KT(T, list(zip(pel, lift)), lambda v: [round(v[0], 3), 0, round(-3 * v[1], 3)])}
    B['root'] = {'position': KT(T, lift, lambda v: [round(-2.5 * v, 3), 0, 0])}
    B['torso'] = {'rotation': X(T, rear, -4)}
    B['chest'] = {'rotation': X(T, rear, -4)}
    B['neck'] = {'rotation': X(T, (0, -6, -8, 0, 6, 5, 2, 0))}
    B['head'] = {'rotation': X(T, (0, -6, -8, 2, 8, 6, 3, 0))}
    B['jaw'] = {'rotation': X(T, (0, 12, 18, 26, 30, 26, 10, 0))}
    # the stomping leg (left): knee hauled high, then driven down
    leg(B, 'l', T, [-52 * v for v in lift], [48 * v for v in lift], [-10 * v for v in lift], [8 * v for v in lift], pel,
        splay=[6 * v for v in lift])
    # the standing leg (right) gives a little at the knee as it takes the weight and the blow
    give = (0, 0.4, 0.5, 0.6, 1.0, 0.8, 0.3, 0)
    leg(B, 'r', T, [-8 * g for g in give], [14 * g for g in give], [-6 * g for g in give], body=pel)
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, rear, lambda r, sx=sx: [round(-14 * max(r, 0) + 10 * min(r, 0), 3), 0,
                                                                   round(-10 * max(r, 0) * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, rear, 8)}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': X(T, (0, 6, 8, 2, -4, -2, 0, 0), 1 - i * 0.1)}
    return {'animation_length': 2.4, 'bones': B, '_plant': 'feet'}


def claw():
    """winds its right arm up and back, then lunges and rakes the claws down across the ground in front
    (the rake connects at 0.7 s)"""
    B = {}
    T = (0, 0.4, 0.55, 0.7, 0.85, 1.2, 1.8)
    twist = (0, 1, 1, -0.6, -1, -0.5, 0)            # + = turned to its right (wind-up)
    lunge = (0, 0.2, 0.4, 1, 1, 0.5, 0)
    B['pelvis'] = {'rotation': KT(T, list(zip(lunge, twist)), lambda v: [round(8 * v[0], 3), round(5 * v[1], 3), 0])}
    B['root'] = {'position': KT(T, lunge, lambda v: [0, 0, round(-4 * v, 3)])}
    B['torso'] = {'rotation': KT(T, list(zip(lunge, twist)), lambda v: [round(6 * v[0], 3), round(6 * v[1], 3), 0])}
    B['chest'] = {'rotation': KT(T, list(zip(lunge, twist)), lambda v: [round(6 * v[0], 3), round(8 * v[1], 3), 0])}
    B['neck'] = {'rotation': KT(T, list(zip(lunge, twist)), lambda v: [round(-6 * v[0], 3), round(-6 * v[1], 3), 0])}
    B['head'] = {'rotation': KT(T, list(zip(lunge, twist)), lambda v: [round(-4 * v[0], 3), round(-6 * v[1], 3), 0])}
    B['jaw'] = {'rotation': X(T, (0, 10, 16, 30, 24, 10, 0))}
    # right arm: raised up and out, then raked down and across
    B['arm_r'] = {'rotation': KT(T, ((0, 0), (-64, 36), (-70, 40), (-32, 14), (-22, 6), (-10, 2), (0, 0)),
                                 lambda v: [v[0], v[1], round(v[1] * 0.3, 3)])}
    B['forearm_r'] = {'rotation': KT(T, (0, 20, 24, -10, -6, 0, 0), lambda v: [v, 0, 0])}
    B['hand_r'] = {'rotation': KT(T, (0, -20, -24, 20, 16, 6, 0), lambda v: [v, 0, 0])}
    B['arm_l'] = {'rotation': KT(T, (0, 10, 12, -16, -14, -6, 0), lambda v: [v, 0, round(-abs(v) * 0.5, 3)])}
    pel = [8 * v for v in lunge]
    leg(B, 'l', T, [-14 * v for v in lunge], [12 * v for v in lunge], [-4 * v for v in lunge], body=pel)
    leg(B, 'r', T, [6 * v for v in lunge], [8 * v for v in lunge], [-4 * v for v in lunge], body=pel)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': KT(T, twist, lambda v, i=i: [round(4 * abs(v), 3), round(-(4 + i * 2) * v, 3), 0])}
    return {'animation_length': 1.8, 'bones': B, '_plant': 'feet'}


TAIL_SPIN = (0.6, 1.6)      # s: the script spins the whole body one full turn while the tail is out


def tail_whip():
    """coils, then whips the club around in a full turn (the script spins the body 0.6 - 1.6 s); the tail
    trails the spin, swung low so the club sweeps through anything standing behind it"""
    B = {}
    T = (0, 0.35, 0.6, 0.8, 1.2, 1.6, 1.9, 2.6)
    coil = (0, 1, 0.7, -0.4, -0.5, -0.4, -0.1, 0)      # tail swung to one side, then trailing the spin
    lift = (0, 0.5, 1, 1, 1, 0.9, 0.3, 0)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K(*[(tt, [round((-2 if i < 2 else -3) * l, 3), round((6 if i == 0 else 10 + i * 4) * c, 3), 0])
                                for tt, c, l in zip(T, coil, lift)])}
    B['pelvis'] = {'rotation': KT(T, list(zip(coil, lift)), lambda v: [round(5 * v[1], 3), round(-6 * v[0], 3), 0])}
    B['torso'] = {'rotation': KT(T, coil, lambda v: [0, round(-6 * v, 3), 0])}
    B['chest'] = {'rotation': KT(T, coil, lambda v: [0, round(-8 * v, 3), 0])}
    B['neck'] = {'rotation': KT(T, list(zip(coil, lift)), lambda v: [round(-4 * v[1], 3), round(-8 * v[0], 3), 0])}
    B['head'] = {'rotation': KT(T, coil, lambda v: [0, round(-6 * v, 3), 0])}
    B['jaw'] = {'rotation': X(T, (0, 8, 22, 26, 26, 20, 8, 0))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, lift, lambda l, sx=sx: [round(-16 * l, 3), 0, round(-16 * l * sx, 3)])}
    # a low crouch to pivot on, the feet shuffling round
    crouch = (0, 0.6, 1, 1, 1, 0.9, 0.4, 0)
    pel = [5 * v for v in lift]
    for s, ph in (('l', 0.0), ('r', np.pi)):
        sh = [8 * np.sin(np.pi * (tt - 0.6) / 0.5 + ph) if 0.6 <= tt <= 1.6 else 0 for tt in T]
        leg(B, s, T, [-12 * c + sh[k] for k, c in enumerate(crouch)], [18 * c for c in crouch],
            [-6 * c for c in crouch], body=pel)
    return {'animation_length': 2.6, 'bones': B, '_plant': 'feet'}


BREATH_CHARGE = 2.5      # s: the crystals light tail -> head, energy pours into the maw
BREATH_FIRE = 5.6        # s: the fission beam fires from 2.5 to 5.6, sweeping left -> right
BREATH_LEN = 6.6


def breath():
    """FISSION BEAM: plants its feet, the crystals light from tail to head while it hunches and draws in
    green light, the jaw unhinges, then a sweeping beam and a steaming recovery"""
    B = {}
    C, F, L = BREATH_CHARGE, BREATH_FIRE, BREATH_LEN
    shake = f'math.sin({AT}*1500)'
    T = (0, 0.6, C - 0.25, C, C + 0.2, 4.05, F, F + 0.35, L)
    brace = (0, 0.8, 1, 1, 1, 1, 1, 0.6, 0)
    B['pelvis'] = {'rotation': X(T, brace, 4)}
    B['torso'] = {'rotation': KT(T, (0, 4, 6, 6, 1, 2, 2, 2, 0), lambda v: [v, 0, 0])}
    B['chest'] = {'rotation': K((0, [0, 0, 0]), (0.6, [3, 0, 0]), (C - 0.25, [5, 0, f'{shake}*0.8']), (C, [4, 0, 0]),
                                (C + 0.2, [-3, 0, 0]), (F, [-2, 0, 0]), (L, [0, 0, 0]))}
    # the neck lowers and aims during the charge, then the head sweeps the beam across
    B['neck'] = {'rotation': K((0, [0, 0, 0]), (0.6, [6, -6, 0]), (C - 0.25, [8, -8, 0]), (C, [4, -8, 0]),
                               (4.05, [4, 0, 0]), (F, [4, 8, 0]), (F + 0.35, [2, 6, 0]), (L, [0, 0, 0]))}
    B['head'] = {'rotation': K((0, [0, 0, 0]), (0.6, [4, -4, 0]), (C - 0.25, [6, -6, f'{shake}*1.2']), (C, [-4, -6, 0]),
                               (4.05, [-4, 0, 0]), (F, [-4, 6, 0]), (F + 0.35, [-2, 4, 0]), (L, [0, 0, 0]))}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.6, [6, 0, 0]), (C - 0.3, [14, 0, 0]), (C, [36, 0, 0]),
                              (F, [36, 0, 0]), (F + 0.35, [16, 0, 0]), (L, [0, 0, 0]))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, brace, lambda b, sx=sx: [round(10 * b, 3), 0, round(-14 * b * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, brace, -8)}
        B[f'hand_{s}'] = {'rotation': X(T, brace, -22)}
    pel = [4 * b for b in brace]
    for s in ('l', 'r'):
        leg(B, s, T, [-8 * b for b in brace], [14 * b for b in brace], [-6 * b for b in brace],
            body=pel, splay=[5 * b for b in brace])
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (0.8, [3, 0, 0]), (C, [5 - i * 0.6, 0, 0]),
                              (4.05, [4, 5 + i * 2, 0]), (F, [4, -5 - i * 2, 0]), (L, [0, 0, 0]))}
    return {'animation_length': L, 'bones': B, '_plant': 'feet'}


def eruption():
    """CRYSTAL ERUPTION: rears up with both claws raised while its crystals flare, then smashes the claws
    down and stamps its right foot - a line of crystal spikes bursts out toward its foe (stamp at 1.0 s)"""
    B = {}
    T = (0, 0.5, 0.8, 0.95, 1.0, 1.2, 1.7, 2.4)
    rear = (0, 0.8, 1, 0.3, -0.7, -0.8, -0.3, 0)
    lift = (0, 0.6, 0.8, 0.4, 0, 0, 0, 0)
    pel = [-5 * r for r in rear]
    B['pelvis'] = {'rotation': KT(T, list(zip(pel, lift)), lambda v: [round(v[0], 3), 0, round(2.5 * v[1], 3)])}
    B['root'] = {'position': KT(T, lift, lambda v: [round(2 * v, 3), 0, 0])}
    B['torso'] = {'rotation': X(T, rear, -5)}
    B['chest'] = {'rotation': X(T, rear, -5)}
    B['neck'] = {'rotation': X(T, (0, -8, -10, 0, 6, 6, 3, 0))}
    B['head'] = {'rotation': X(T, (0, -10, -12, -2, 6, 6, 3, 0))}
    B['jaw'] = {'rotation': X(T, (0, 20, 28, 30, 32, 30, 12, 0))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, (0, -58, -66, -32, 0, 4, 0, 0), lambda v, sx=sx: [v, round(abs(v) * -0.4 * sx, 3),
                                                                                         round(abs(v) * -0.1 * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, (0, 6, 8, -6, -12, -10, -4, 0))}
        B[f'hand_{s}'] = {'rotation': X(T, (0, -10, -12, 10, 24, 20, 8, 0))}
    leg(B, 'r', T, [-46 * v for v in lift], [40 * v for v in lift], [-10 * v for v in lift], [6 * v for v in lift], pel)
    give = (0, 0.3, 0.4, 0.5, 1.0, 0.8, 0.3, 0)
    leg(B, 'l', T, [-8 * g for g in give], [14 * g for g in give], [-6 * g for g in give], body=pel)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': X(T, (0, 6, 8, 2, -4, -3, -1, 0), 1 - i * 0.1)}
    return {'animation_length': 2.4, 'bones': B, '_plant': 'feet'}


PULSE_BURST = 1.75       # s


def pulse():
    """FISSION PULSE (stage III): hunches with its arms drawn back while every crystal blazes and shudders,
    then throws itself open - the radial burst leaves every crystal at 1.75 s"""
    B = {}
    shake = f'math.sin({AT}*1700)'
    T = (0, 0.5, 1.2, 1.6, PULSE_BURST, 2.0, 2.5, 3.2)
    hunch = (0, 0.7, 1, 1.05, -0.6, -0.8, -0.3, 0)
    B['pelvis'] = {'rotation': X(T, hunch, 5)}
    B['torso'] = {'rotation': K(*[(t, [round(7 * h, 3), 0, f'{shake}*1.0' if 0.5 <= t <= 1.6 else 0]) for t, h in zip(T, hunch)])}
    B['chest'] = {'rotation': K(*[(t, [round(7 * h, 3), 0, f'{shake}*1.2' if 0.5 <= t <= 1.6 else 0]) for t, h in zip(T, hunch)])}
    B['neck'] = {'rotation': X(T, (0, 6, 8, 8, -14, -16, -6, 0))}
    B['head'] = {'rotation': K(*[(t, [v, 0, f'{shake}*1.5' if 0.5 <= t <= 1.6 else 0])
                                 for t, v in zip(T, (0, 4, 6, 6, -14, -16, -6, 0))])}
    B['jaw'] = {'rotation': X(T, (0, 6, 10, 12, 42, 44, 16, 0))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, hunch, lambda h, sx=sx: [round(16 * h if h > 0 else 40 * h, 3), 0,
                                                                    round(-(6 * h if h > 0 else -40 * h) * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, hunch, 10)}
        B[f'hand_{s}'] = {'rotation': X(T, hunch, -14)}
    pel = [5 * h for h in hunch]
    for s in ('l', 'r'):
        leg(B, s, T, [-10 * max(h, 0) for h in hunch], [16 * max(h, 0) for h in hunch], [-6 * max(h, 0) for h in hunch],
            body=pel, splay=[4 * abs(h) for h in hunch])
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': X(T, (0, -2, -3, -3, 8, 8, 2, 0), 1 - i * 0.08)}
    return {'animation_length': 3.2, 'bones': B, '_plant': 'feet'}


RISE = 4.5               # s the script spends lifting it out of the crater
EMERGE_ROAR = 4.9


def emerge():
    """intro: claws its way up out of the crater floor (the script lifts the body), hauls itself upright and
    roars with every crystal blazing"""
    B = {}
    T = (0, 0.75, 1.5, 2.25, 3.0, 3.75, RISE, EMERGE_ROAR, 5.4, 6.2, 6.8, 7.4)
    climb = (1, 1, 1, 1, 1, 0.8, 0.3, 0, 0, 0, 0, 0)
    roar_ = (0, 0, 0, 0, 0, 0, 0, 0.8, 1, 1, 0.4, 0)
    B['pelvis'] = {'rotation': KT(T, list(zip(climb, roar_)), lambda v: [round(10 * v[0] - 3 * v[1], 3), 0, 0])}
    B['torso'] = {'rotation': KT(T, list(zip(climb, roar_)), lambda v: [round(8 * v[0] - 5 * v[1], 3), 0, 0])}
    B['chest'] = {'rotation': K(*[(t, [round(6 * c - 5 * r, 3), round((6 if k % 2 else -6) * c, 3), 0])
                                  for k, (t, c, r) in enumerate(zip(T, climb, roar_))])}
    B['neck'] = {'rotation': KT(T, (10, 12, 8, 12, 6, 2, -4, -10, -14, -14, -6, 0), lambda v: [v, 0, 0])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([12, 0, 0], [8, -8, 0], [12, 8, 0], [6, -6, 0], [4, 8, 4],
                                                           [-2, -6, -4], [-8, 0, 0], [-12, 0, 0], [-16, 6, 3],
                                                           [-16, -6, -3], [-6, 0, 0], [0, 0, 0]))])}
    B['jaw'] = {'rotation': X(T, (10, 18, 8, 16, 6, 14, 10, 36, 44, 44, 12, 0))}
    for s, sx in SIDES:
        reach = [(-82 if (k + (0 if s == 'l' else 1)) % 2 else -46) * c for k, c in enumerate(climb)]
        reach = [round(a - 26 * r, 3) for a, r in zip(reach, roar_)]
        B[f'arm_{s}'] = {'rotation': K(*[(t, [a, round(-42 * c * sx, 3), round((-8 * c - 24 * r) * sx, 3)])
                                         for t, a, c, r in zip(T, reach, climb, roar_)])}
        B[f'forearm_{s}'] = {'rotation': K(*[(t, [round(16 * c + 12 * r, 3), 0, 0]) for t, c, r in zip(T, climb, roar_)])}
        B[f'hand_{s}'] = {'rotation': K(*[(t, [round(-24 * c - 16 * r, 3), 0, 0]) for t, c, r in zip(T, climb, roar_)])}
    pel = [10 * c - 3 * r for c, r in zip(climb, roar_)]
    for s, off in (('l', 0), ('r', 1)):
        step = [((1 if (k + off) % 2 else 0) * c) for k, c in enumerate(climb)]
        leg(B, s, T, [-34 * v for v in step], [30 * v for v in step], [-8 * v for v in step], body=pel)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [-4, 0, 0]), (1.5, [-2, 4 if i == 0 else 8 + i * 3, 0]), (3.0, [0, -4 if i == 0 else -8 - i * 3, 0]),
                              (RISE, [2, 0, 0]), (5.4, [6 - i, 6 + i * 2, 0]), (6.2, [6 - i, -6 - i * 2, 0]), (7.4, [0, 0, 0]))}
    return {'animation_length': 7.4, 'bones': B, '_plant': 'feet'}


def death():
    """the killing blow rocks it back; it staggers, the knees buckle and it topples onto its side while the
    crystals gutter out"""
    B = {}
    T = (0, 0.8, 1.6, 2.6, 3.4, 4.0, 4.4, 6.0, 9.0)
    B['root'] = {'rotation': KT(T, (0, -2, 2, 6, 34, 78, 72, 76, 76), lambda v: [0, 0, v])}
    B['pelvis'] = {'rotation': KT(T, (0, -6, 6, 12, 14, 10, 10, 10, 10), lambda v: [v, 0, 0])}
    B['torso'] = {'rotation': KT(T, (0, -8, 4, 8, 6, 4, 4, 4, 4), lambda v: [v, 0, 0])}
    B['chest'] = {'rotation': KT(T, (0, -8, 2, 6, 6, 2, 3, 2, 2), lambda v: [v, 0, 0])}
    B['neck'] = {'rotation': KT(T, (0, -10, 2, 10, 4, -6, -4, -8, -8), lambda v: [v, 0, round(-v * 0.2, 3)])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [-18, 0, 0], [4, 8, 0], [10, -6, 0], [0, -10, -6],
                                                           [-6, -12, -14], [-4, -11, -12], [-8, -12, -16], [-8, -12, -16]))])}
    B['jaw'] = {'rotation': X(T, (0, 42, 22, 28, 30, 18, 22, 16, 16))}
    for s, sx in SIDES:
        B[f'arm_{s}'] = {'rotation': KT(T, (0, -30, -8, 10, -30, -40, -36, -40, -40) if s == 'r' else (0, -30, -8, 10, -10, 8, 6, 8, 8),
                                        lambda v, sx=sx: [v, 0, round(-abs(v) * 0.4 * sx, 3)])}
        B[f'forearm_{s}'] = {'rotation': X(T, (0, 10, 4, -6, -10, -16, -14, -16, -16))}
    pel = [-6, 6, 12, 14, 10, 10, 10, 10]
    pel = [0] + pel
    leg(B, 'l', T, [0, 4, -10, -30, -40, -42, -40, -42, -42], [0, 0, 14, 42, 46, 48, 46, 48, 48],
        [0, 0, -4, -14, -20, -20, -20, -20, -20], body=pel)
    leg(B, 'r', T, [0, 6, -4, -22, -30, -24, -22, -24, -24], [0, 0, 8, 40, 50, 44, 42, 44, 44],
        [0, 0, -4, -12, -16, -14, -14, -14, -14], body=pel)
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (1.6, [4, 8 + i * 3, 0]), (3.4, [2, -6 - i * 3, 0]),
                              (4.4, [-2, 1 + i * 0.3, 0]), (6.0, [-3, 1 + i * 0.3, 0]), (9.0, [-3, 1 + i * 0.3, 0]))}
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
    from geo import cube_local_corners, cube_matrix
    pts = []
    for b in bones:
        for c in M.bones[b].cubes:
            lo, hi = cube_local_corners(c)
            CM = cube_matrix(c)
            for x in (lo[0], hi[0]):
                for y in (lo[1], hi[1]):
                    for z in (lo[2], hi[2]):
                        pts.append((b, CM @ np.r_[x, y, z, 1.0]))
    return pts


def plant(M, an):
    """rewrite the root's y position at every key so the lowest sole (or, for 'body', the lowest point of the
    whole body once it is down) rests on the ground"""
    from geo import bone_matrices
    from molang import pose_from_anims
    mode = an.pop('_plant', None)
    if not mode:
        return an
    if mode == 'feet':
        pts = _corners(M, ['foot_l', 'foot_r'])
    else:
        pts = _corners(M, list(M.order))
    root = an['bones'].setdefault('root', {})
    keys = []
    ts = _keytimes(an)
    if mode == 'body':      # it topples fast: solve between the keys too so nothing swings through the ground
        ts = sorted(set(ts) | {round((a + b) / 2, 4) for a, b in zip(ts, ts[1:])})
    for t in ts:
        pose = pose_from_anims([(an, t)], {'Q': {'life_time': 0.0}})
        mats = bone_matrices(M, pose)
        lo = min((mats[b] @ p)[1] for b, p in pts)
        cur = pose.get('root', {}).get('pos', [0, 0, 0])
        if mode == 'body':
            want = cur[1] - lo - (1.0 if t > 4.0 else 0.0) if t >= 3.4 else cur[1] - min(lo, 0.0)
        else:
            want = cur[1] - lo
        keys.append((t, [round(cur[0], 3), round(want, 3), round(cur[2], 3)]))
    root['position'] = K(*keys)
    return an


# ------------------------------------------------------------------ tail clearance (the club never digs into the ground)
TAIL_CLEAR = 0.25                          # blocks the tail and club keep above the ground the soles stand on
PHASES = [i * 2.0 for i in range(6)]       # life_time samples across the base animation's slowest cycle (12 s)


def _tail_pts(M):
    """tail0 and every bone hanging from it: {bone: (n, 4) cube corners}"""
    out = {}
    for n in M.order:
        b = n
        while b is not None and b != 'tail0':
            b = M.bones[b].parent
        if b == 'tail0':
            P = [p for _, p in _corners(M, [n])]
            if P:
                out[n] = np.array(P)
    return out


LIFT_W = (('tail0', 0.5), ('tail1', 0.3), ('tail2', 0.2))   # how a lift is shared along the tail (the root moves
                                                            # least, so it stays clear of the hip crystals)


def _tail_low(M, pts, anims, lt, lift=0.0):
    """(lowest y of the tail in px, px it rises per degree of lift) for one pose"""
    from geo import bone_matrices, to3
    from molang import pose_from_anims
    extra = [({'bones': {b: {'rotation': [lift * w, 0, 0]} for b, w in LIFT_W}}, 0.0)] if lift else []
    mats = bone_matrices(M, pose_from_anims(anims + extra, {'Q': {'life_time': lt}}))
    low = None
    for b, P in pts.items():
        W = P @ mats[b].T
        i = int(W[:, 1].argmin())
        if low is None or W[i, 1] < low[1]:
            low = W[i]
    rate = 0.0
    for b, w in LIFT_W:
        piv = mats[b] @ np.r_[to3(M.bones[b].pivot), 1.0]
        rate += w * max(4.0, float(np.hypot(low[0] - piv[0], low[2] - piv[2]))) * np.pi / 180
    return low[1], rate


def _lift_needed(M, pts, anims, lt, target):
    """degrees of extra tail pitch (+x raises a backward-pointing tail; shared out by LIFT_W) that put the
    tail's lowest point on target"""
    d = 0.0
    for _ in range(3):
        y, rate = _tail_low(M, pts, anims, lt, d)
        if y >= target - 0.02:
            break
        d += (target - y) / rate
    return d


def tail_clear(M, A, name, under, target=None, dt=0.1, phases=PHASES):
    """re-key the action's tail pitch so that, played over `under` (the always-on animations, sampled at
    several phases), the tail and club stay TAIL_CLEAR above the ground. Only ever raises the tail. target(t)
    can give a lower floor (blocks) where the whole body is meant to settle (the death)"""
    from molang import pose_from_anims
    an = A[name]
    pts = _tail_pts(M)
    L = an['animation_length']
    ts = [round(x, 4) for x in np.arange(0.0, L + 1e-6, dt)]
    need = []
    for t in ts:
        tgt = (TAIL_CLEAR if target is None else target(t)) / (SCALE / 16)
        need.append(max(_lift_needed(M, pts, [(A[u], lt) for u in under] + [(an, t)], lt, tgt) for lt in phases))
    if max(need) <= 0.05:
        return 0.0
    # widen each lift over its neighbouring keys so the spline between them cannot dip
    need = [max(need[max(0, i - 1):i + 2]) for i in range(len(need))]
    for b, w in LIFT_W:
        chan = an['bones'].setdefault(b, {})
        old = chan.get('rotation')
        keys = sorted(set(ts) | (set(float(k) for k in old) if isinstance(old, dict) else set()))
        out = []
        for t in keys:
            r = pose_from_anims([(an, t)], {'Q': {'life_time': 0.0}}).get(b, {}).get('rot', [0, 0, 0])
            out.append((t, [round(r[0] + w * float(np.interp(t, ts, need)), 3), round(r[1], 3), round(r[2], 3)]))
        chan['rotation'] = K(*out)
    return max(need)


def base_tail_clear(M, A):
    """a constant tail pitch in the always-on animation so that, standing idle, the club rests clear of the ground"""
    pts = _tail_pts(M)
    tgt = TAIL_CLEAR / (SCALE / 16)
    c = max(_lift_needed(M, pts, [(A['base'], lt), (A['idle'], lt)], lt, tgt) for lt in np.arange(0.0, 12.0, 0.5))
    c = round(c + 0.2, 2) if c > 0 else 0.0
    if c:
        for b, w in LIFT_W:
            r = A['base']['bones'][b]['rotation']
            r[0] = f'{round(c * w, 2)}+{r[0]}'
    return c


def build_all(M=None):
    A = {'base': base(), 'idle': idle(), 'walk': walk(), 'roar': roar(), 'stomp': stomp(), 'claw': claw(),
         'tail_whip': tail_whip(), 'breath': breath(), 'eruption': eruption(), 'pulse': pulse(), 'emerge': emerge(),
         'death': death()}
    if M is None:
        import sk_model
        M = sk_model.build()
    for an in A.values():
        plant(M, an)
    base_tail_clear(M, A)
    tail_clear(M, A, 'walk', ['base'])
    for n in ('roar', 'stomp', 'claw', 'tail_whip', 'breath', 'eruption', 'pulse', 'emerge'):
        tail_clear(M, A, n, ['base', 'idle'])
    # the corpse plays the death alone (gen_kaiju corpse_still) and settles a block into the ash once it is down
    # (plant(): 'body'); the tail goes no deeper than that
    tail_clear(M, A, 'death', [], target=lambda t: TAIL_CLEAR if t < 3.4 else (0.0 if t <= 4.0 else -1.0), dt=0.05,
               phases=[0.0])
    return A


# property values used by the client animation controllers, the script and the baked hitbox poses
MODES = {'idle': 0, 'walk': 1}
ACTIONS = {'roar': 1, 'stomp': 2, 'claw': 3, 'tail_whip': 4, 'breath': 5, 'eruption': 6, 'pulse': 7, 'emerge': 8}
# (action, length, locomotion it plays over) for the clip check
TESTS = [(a, build_len, ('idle',)) for a, build_len in (('roar', 3.0), ('stomp', 2.4), ('claw', 1.8), ('tail_whip', 2.6),
                                                         ('breath', BREATH_LEN), ('eruption', 2.4), ('pulse', 3.2),
                                                         ('emerge', 7.4))]
