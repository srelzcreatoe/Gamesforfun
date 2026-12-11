"""Animations for PYRATHRAX, THE CALDERA HYDRA (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation.
Sign reminders (geo.py conventions): +x swings a hanging limb BACK and pitches a forward-pointing neck's
front DOWN; +y turns the front toward the entity's right; +z drops the entity's left side.
Position is in model pixels, front = -z.

The style is rigid and snappy: the actions are written as LINEAR keyframes (holds and quick snaps, no
splines), only the always-on breathing uses smooth Molang waves. Every action keeps its feet on the
ground: the root's height at each key is solved from the posed skeleton (plant()), and the feet are
counter-rotated so the pads stay flat while the legs swing.

Necks are posed with neck(): lift raises the whole neck from its base, curl bends the upper neck
forward and down, yaw turns it; the head keeps its own world pitch unless told otherwise (hp)."""
import numpy as np

SCALE = 2.75
LT = 'q.life_time'
AT = 'q.anim_time'
NECK_N = 5
HEADS = (0, 1, 2)
SIDE_OF = {1: 1, 2: -1}                    # +1 = the left neck (+x), -1 = the right neck
LEGS = [(s, i) for s in 'lr' for i in range(3)]
FEET = [f'foot_{s}{i}' for s, i in LEGS]
TRIPOD_A = {('l', 0), ('r', 1), ('l', 2)}  # the walk moves these three legs together, then the other three
TAILS = ['tail0', 'tail1', 'tail2']


def _has_expr(pairs):
    """Bedrock only precomputes catmullrom on constant keyframes: a channel holding any Molang string is linear"""
    for _, v in pairs:
        for c in (v if isinstance(v, (list, tuple)) else [v]):
            if isinstance(c, str):
                return True
    return False


def K(*pairs, smooth=False):
    smooth = smooth and not _has_expr(pairs)
    out = {}
    for t, v in pairs:
        v = [round(float(c), 3) if not isinstance(c, str) else c for c in v]
        out[f'{float(t):.4g}'] = {'post': v, 'lerp_mode': 'catmullrom'} if smooth else v
    return out


def _b(v, n):
    if v is None:
        return [0.0] * n
    if isinstance(v, (int, float)):
        return [float(v)] * n
    assert len(v) == n, (len(v), n)
    return [float(x) for x in v]


def neck(B, h, T, lift=None, curl=None, yaw=None, hp=None, hy=None, jaw=None, hz=None, lean=None, smooth=False):
    """posture of neck h at each key time T:
    lift  degrees the neck rises from its base (+ up)           curl  degrees the upper neck bends forward/down
    yaw   degrees it turns (+ toward the entity's right)       lean  extra pitch of the base segment only (+ down)
    hp    head pitch change in the world (+ nose down)         hy / hz  head yaw / roll      jaw  opening (deg)"""
    n = len(T)
    L, C, Y, HP, HY, J, HZ, LN = (_b(v, n) for v in (lift, curl, yaw, hp, hy, jaw, hz, lean))
    wl = (0.6, 0.25, 0.15, 0.0, 0.0)
    wc = (0.0, 0.0, 0.3, 0.35, 0.35)
    wy = (0.35, 0.25, 0.2, 0.2, 0.0)
    for i in range(NECK_N):
        B[f'nk{h}_{i}'] = {'rotation': K(*[(T[k], [-L[k] * wl[i] + C[k] * wc[i] + (LN[k] if i == 0 else 0), Y[k] * wy[i], 0])
                                          for k in range(n)], smooth=smooth)}
    B[f'head{h}'] = {'rotation': K(*[(T[k], [HP[k] + L[k] - C[k] - LN[k], HY[k], HZ[k]]) for k in range(n)], smooth=smooth)}
    B[f'jaw{h}'] = {'rotation': K(*[(T[k], [J[k], 0, 0]) for k in range(n)], smooth=smooth)}


def leg(B, s, i, T, thigh, shin, fw=None, body=None, smooth=False):
    """one leg from per-key joint angles (x, added to rest); the foot is counter-rotated so the pad keeps the
    world pitch fw (0 = flat, + = toes down) whatever the hip, knee and the body pitch (body) do"""
    n = len(T)
    th, sh, f, bd = _b(thigh, n), _b(shin, n), _b(fw, n), _b(body, n)
    B[f'thigh_{s}{i}'] = {'rotation': K(*[(T[k], [th[k], 0, 0]) for k in range(n)], smooth=smooth)}
    B[f'shin_{s}{i}'] = {'rotation': K(*[(T[k], [sh[k], 0, 0]) for k in range(n)], smooth=smooth)}
    B[f'foot_{s}{i}'] = {'rotation': K(*[(T[k], [f[k] - (bd[k] + th[k] + sh[k]), 0, 0]) for k in range(n)], smooth=smooth)}


def legs_still(B, T, body):
    """all six legs planted while the body pitches by body[k] (they swing to keep the feet under the hips)"""
    for s, i in LEGS:
        leg(B, s, i, T, [-b for b in body], 0, 0, body)


def tail(B, T, pitch, yaw=None):
    n = len(T)
    P, Y = _b(pitch, n), _b(yaw, n)
    for j, t in enumerate(TAILS):
        B[t] = {'rotation': K(*[(T[k], [P[k] * (0.5 + 0.25 * j), Y[k] * (0.6 + 0.4 * j), 0]) for k in range(n)])}


# ------------------------------------------------------------------ always on
def base():
    """slow heavy breathing; each neck weaves on its own, the heads look about, the jaws work, the tail sways"""
    B = {}
    B['body'] = {'rotation': [f'math.sin({LT}*40)*0.5', 0, 0]}
    B['shell'] = {'position': [0, f'math.max(0,math.sin({LT}*40))*0.4', 0]}
    for h in HEADS:
        ph = h * 120
        for i in range(NECK_N):
            B[f'nk{h}_{i}'] = {'rotation': [f'math.sin({LT}*{37 + h * 6}+{ph + i * 35})*{1.2 if i else 1.6}',
                                            f'math.sin({LT}*{19 + h * 4}+{ph + i * 30})*{1.4 if i else 2.0}', 0]}
        B[f'head{h}'] = {'rotation': [f'math.sin({LT}*{29 + h * 5}+{ph})*2.2',
                                      f'math.sin({LT}*{13 + h * 3}+{ph + 40})*5+math.sin({LT}*41)*1.2',
                                      f'math.sin({LT}*{23 + h}+{ph})*2']}
        B[f'jaw{h}'] = {'rotation': [f'math.max(0,math.sin({LT}*{31 + h * 7}+{ph}))*2+math.pow(math.max(0,math.sin({LT}*{9 + h}+{ph}))'
                                     f',14)*12', 0, 0]}
    for j, t in enumerate(TAILS):
        B[t] = {'rotation': [f'math.sin({LT}*30-{j * 30})*1.0', f'math.sin({LT}*22-{j * 35})*{2 + j * 1.5:.1f}', 0]}
    return {'loop': True, 'bones': B}


def idle():
    """the shell rocks from side to side over its six feet, the necks drift against it"""
    B = {}
    B['body'] = {'rotation': [0, f'math.sin({AT}*90+60)*1.0', f'math.sin({AT}*90)*1.0']}
    for h in HEADS:
        B[f'nk{h}_0'] = {'rotation': [0, f'-math.sin({AT}*90+{60 + h * 30})*1.5', 0]}
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


# ------------------------------------------------------------------ the walk: an alternating tripod gait
WALK_LEN = 1.6
WALK_N = 16
STRIDE = 13.0        # degrees each thigh swings either side of rest (py_model.LEG_Z keeps the feet apart)
DUTY = 0.55          # fraction of the cycle a foot is on the ground


def _walk_leg(p):
    """(thigh, shin, foot pitch) at cycle phase p (0 = the pad lands with the leg forward)"""
    A = STRIDE
    if p < DUTY:
        k = p / DUTY
        thigh = -A + 2 * A * k
        shin = 3 * np.sin(np.pi * k)
        foot = 0.0
    else:
        k = (p - DUTY) / (1 - DUTY)
        thigh = A - 2 * A * (0.5 - 0.5 * np.cos(np.pi * k))
        shin = 34 * np.sin(np.pi * k)
        foot = -6 * np.sin(np.pi * k)
    return thigh, shin, foot


def walk():
    """a heavy six-legged scuttle: three feet at a time, the shell rolling over the planted tripod, the necks
    swaying out of step with it and the heads bobbing"""
    L, n = WALK_LEN, WALK_N
    T = [round(L * i / n, 4) for i in range(n + 1)]
    ph = [i / n for i in range(n + 1)]
    B = {}
    roll = [1.6 * np.sin(2 * np.pi * p) for p in ph]
    pitch = [0.8 * np.cos(4 * np.pi * p) for p in ph]
    B['body'] = {'rotation': K(*[(T[k], [pitch[k], 2.0 * np.sin(2 * np.pi * ph[k]), roll[k]]) for k in range(n + 1)])}
    for s, i in LEGS:
        off = 0.0 if (s, i) in TRIPOD_A else 0.5
        v = [_walk_leg((p + off) % 1.0) for p in ph]
        leg(B, s, i, T, [x[0] for x in v], [x[1] for x in v], [x[2] for x in v], pitch)
    for h in HEADS:
        o = h * 0.33
        neck(B, h, T, lift=[2 * np.cos(4 * np.pi * p + o * 3) for p in ph], yaw=[4 * np.sin(2 * np.pi * (p + o)) for p in ph],
             hp=[3 * np.cos(4 * np.pi * p + 1 + o * 3) for p in ph])
    tail(B, T, [2 * np.cos(4 * np.pi * p) for p in ph], [6 * np.sin(2 * np.pi * p - 0.8) for p in ph])
    return {'loop': True, 'animation_length': L, 'bones': B, '_plant': 'feet'}


# ------------------------------------------------------------------ attacks
def roar():
    """the HEAT-SHIMMER ROAR: rears its front, all three necks rise and fan out, the jaws gape and the heads
    shake; the blast goes off at 0.6 s"""
    B = {}
    T = (0, 0.35, 0.6, 0.9, 1.2, 1.5, 1.8, 2.2, 2.6)
    up = (0, 0.8, 1, 1, 1, 1, 1, 0.4, 0)
    B['root'] = {'rotation': K(*[(t, [-5 * u, 0, 0]) for t, u in zip(T, up)])}
    legs_still(B, T, [-5 * u for u in up])
    shk = (0, 0, 0, 1, -1, 1, -1, 0, 0)
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=[18 * u for u in up], curl=[-10 * u for u in up], yaw=[-16 * sd * u for u in up],
             hp=[-22 * u for u in up], hy=[8 * k for k in shk], hz=[6 * k * (1 if h != 2 else -1) for k in shk],
             jaw=(0, 30, 46, 48, 46, 48, 44, 12, 0))
    tail(B, T, [8 * u for u in up], [0, 0, 10, -10, 10, -10, 6, 0, 0])
    return {'animation_length': 2.6, 'bones': B, '_plant': 'feet'}


BITE_AT = (0.45, 0.75, 1.05)      # s: the centre, left and right heads snap shut
BITE_LEN = 1.8


def bite():
    """TRIPLE SNAP: the heads strike one after another at whatever stands in front of it - centre, left,
    right - each pulling back with the jaws wide, then lunging low and snapping shut"""
    B = {}
    T = (0, 0.2, 0.35, 0.45, 0.6, 0.75, 0.9, 1.05, 1.25, 1.5, 1.8)
    B['root'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -2, 2, 4, 3, 4, 3, 4, 2, 0, 0))])}
    body = [0, -2, 2, 4, 3, 4, 3, 4, 2, 0, 0]
    legs_still(B, T, body)
    order = {0: 0, 1: 1, 2: 2}
    for h in HEADS:
        k0 = order[h]
        strike = BITE_AT[k0]
        lift, curl, jaw, yaw = [], [], [], []
        sd = SIDE_OF.get(h, 0)
        for t in T:
            d = t - strike
            if d < -0.3:          # waiting, a little raised
                w = min(1.0, t / 0.2)
                lift.append(6 * w); curl.append(-4 * w); jaw.append(6 * w); yaw.append(0)
            elif d < -0.08:       # wind-up: pull back, jaws wide
                lift.append(16); curl.append(-14); jaw.append(44); yaw.append(-6 * sd)
            elif d <= 0.02:       # the lunge: low and forward, snap
                lift.append(-30); curl.append(24); jaw.append(0); yaw.append(6 * sd)
            elif d < 0.35:        # hold low, then recoil
                lift.append(-22 if d < 0.18 else -6); curl.append(18 if d < 0.18 else 4); jaw.append(4); yaw.append(4 * sd)
            else:
                w = max(0.0, 1 - (d - 0.35) / 0.4)
                lift.append(-4 * w); curl.append(2 * w); jaw.append(0); yaw.append(0)
        neck(B, h, T, lift=lift, curl=curl, yaw=yaw, jaw=jaw, hp=[c * 0.4 for c in curl])
    tail(B, T, (0, 4, 6, 4, 6, 4, 6, 4, 2, 0, 0), (0, 0, 6, -6, 6, -6, 6, -6, 0, 0, 0))
    return {'animation_length': BITE_LEN, 'bones': B, '_plant': 'feet'}


VOLLEY_AT = {1: 0.8, 0: 1.5, 2: 2.2}     # s: each head spits its magma bomb (left, centre, right)
VOLLEY_CHARGE = 0.55                     # s of charge before each shot (the glow climbs that neck)
VOLLEY_LEN = 3.0


def volley():
    """HEAD-BY-HEAD FIRE VOLLEY: each head in turn rears back while the magma climbs its neck, then whips
    forward and spits a magma bomb (left, centre, right)"""
    B = {}
    T = [0.0]
    for h in (1, 0, 2):
        f = VOLLEY_AT[h]
        T += [f - VOLLEY_CHARGE, f - 0.1, f, f + 0.2]
    T += [VOLLEY_LEN - 0.3, VOLLEY_LEN]
    T = sorted(set(round(t, 3) for t in T))
    B['root'] = {'rotation': K(*[(t, [0, 0, 0]) for t in T])}
    for h in HEADS:
        f = VOLLEY_AT[h]
        sd = SIDE_OF.get(h, 0)
        lift, curl, jaw, hp = [], [], [], []
        for t in T:
            d = t - f
            if d < -VOLLEY_CHARGE - 0.01:
                lift.append(4); curl.append(0); jaw.append(4); hp.append(0)
            elif d < -0.05:       # rear back, mouth glowing
                lift.append(20); curl.append(-20); jaw.append(20); hp.append(-14)
            elif d <= 0.01:       # whip forward and spit
                lift.append(4); curl.append(16); jaw.append(46); hp.append(-6)
            elif d <= 0.25:
                lift.append(2); curl.append(10); jaw.append(26); hp.append(-4)
            else:
                lift.append(4); curl.append(0); jaw.append(4); hp.append(0)
        neck(B, h, T, lift=lift, curl=curl, jaw=jaw, hp=hp, yaw=[-4 * sd] * len(T))
    legs_still(B, T, [0] * len(T))
    tail(B, T, [4] * len(T), [0] * len(T))
    return {'animation_length': VOLLEY_LEN, 'bones': B, '_plant': 'feet'}


SWEEP_CHARGE = 2.4       # s: the glow climbs the centre neck, the jaws open, the side necks pull aside
SWEEP_FIRE = 5.2         # s: the molten breath fires from 2.4 to 5.2, sweeping the ground left -> right
SWEEP_LEN = 6.0
SWEEP_YAW = 40           # degrees either side


def sweep():
    """MOLTEN BREATH: the centre neck rears back while the magma climbs it, then drops its head and rakes a
    beam of molten fire across the ground from its left to its right; the side heads duck aside"""
    B = {}
    C0, F1 = SWEEP_CHARGE, SWEEP_FIRE
    T = (0, 0.5, 1.2, 1.9, C0 - 0.15, C0, C0 + 0.25, (C0 + F1) / 2, F1 - 0.2, F1, F1 + 0.35, SWEEP_LEN)
    n = len(T)
    yaw = [0, 0, 0, 0, -SWEEP_YAW, -SWEEP_YAW, -SWEEP_YAW, 0, SWEEP_YAW, SWEEP_YAW, 10, 0]
    neck(B, 0, T, lift=(0, 12, 22, 26, 20, 10, 6, 6, 6, 6, 4, 0), curl=(0, -10, -18, -20, -8, 14, 16, 16, 16, 14, 4, 0),
         yaw=[y * 0.9 for y in yaw], hy=[y * 0.6 for y in yaw], hp=(0, -14, -20, -22, -6, 30, 38, 38, 38, 32, 6, 0),
         jaw=(0, 6, 14, 22, 30, 40, 42, 42, 42, 36, 10, 0))
    for h in (1, 2):
        sd = SIDE_OF[h]
        aside = (0, 0.6, 1, 1, 1, 1, 1, 1, 1, 1, 0.5, 0)
        neck(B, h, T, lift=[-8 * a for a in aside], curl=[6 * a for a in aside], yaw=[-28 * sd * a for a in aside],
             hp=[-6 * a for a in aside], jaw=[8 * a for a in aside])
    body = (0, -2, -4, -4, -3, 2, 3, 3, 3, 2, 0, 0)
    B['root'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, body)])}
    legs_still(B, T, body)
    # the beam itself (glow overlay): it bursts out to full width, then pulses and spins as it fires
    st = [0.05] * 5 + [1.0, 1.18, 1.0, 1.18, 1.0, 0.05, 0.05]
    bt = list(T)
    B['beam0'] = {'scale': K(*[(t, [s_, s_, 1]) for t, s_ in zip(bt, st)]),
                  'rotation': K(*[(t, [0, 0, 0 if t <= C0 else min(F1, t) * 0 + (t - C0) / (F1 - C0) * 720]) for t in bt])}
    tail(B, T, (0, 4, 6, 6, 6, 4, 4, 4, 4, 4, 2, 0), [-y * 0.3 for y in yaw])
    return {'animation_length': SWEEP_LEN, 'bones': B, '_plant': 'feet'}


GEYSER_SLAM = 1.1        # s: both front feet crash down


def geysers():
    """MAGMA GEYSERS: rears onto its four back legs and slams both front feet down - the magma under its
    foes answers a moment later"""
    B = {}
    T = (0, 0.3, 0.65, 0.9, GEYSER_SLAM, 1.3, 1.6, 2.2)
    rear = (0, 0.5, 1, 1, 0, -0.2, 0, 0)
    body = [-16 * r for r in rear]
    B['root'] = {'rotation': K(*[(t, [b, 0, 0]) for t, b in zip(T, body)])}
    for s, i in LEGS:
        if i == 0:      # the front legs: lifted forward and up, then driven down
            leg(B, s, i, T, [-b - 26 * max(r, 0) for b, r in zip(body, rear)], [30 * max(r, 0) for r in rear],
                [-10 * max(r, 0) for r in rear], body)
        else:
            leg(B, s, i, T, [-b for b in body], 0, 0, body)
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=[14 * r for r in rear], curl=[-12 * max(r, 0) + 18 * (r < 0) for r in rear],
             yaw=[-10 * sd * max(r, 0) for r in rear], hp=[-10 * max(r, 0) + 10 * (r <= 0 and t > 1) for r, t in zip(rear, T)],
             jaw=(0, 16, 30, 34, 40, 30, 10, 0))
    tail(B, T, [10 * max(r, 0) for r in rear], 0)
    return {'animation_length': 2.2, 'bones': B, '_plant': 'feet'}


WAVE_SLAM = 1.75         # s: the front of the shell crashes down - the lava wave rolls out


def wave():
    """LAVA WAVE (stage III): rears up high on its hind legs, front legs paddling, then crashes its whole
    front down - a ring of lava rolls out across the caldera (jump it)"""
    B = {}
    T = (0, 0.4, 0.8, 1.1, 1.4, WAVE_SLAM - 0.1, WAVE_SLAM, 2.0, 2.4, 3.0)
    rear = (0, 0.5, 1, 1, 1, 0.5, -0.12, 0, 0, 0)
    body = [-24 * r for r in rear]
    B['root'] = {'rotation': K(*[(t, [b, 0, 0]) for t, b in zip(T, body)])}
    pad = (0, 0, 1, -1, 1, 0, 0, 0, 0, 0)
    for s, i in LEGS:
        if i == 0:
            sx = 1 if s == 'l' else -1
            leg(B, s, i, T, [-b - 30 * max(r, 0) - 10 * p * sx for b, r, p in zip(body, rear, pad)],
                [36 * max(r, 0) for r in rear], [-12 * max(r, 0) for r in rear], body)
        elif i == 1:
            leg(B, s, i, T, [-b - 10 * max(r, 0) for b, r in zip(body, rear)], [16 * max(r, 0) for r in rear], 0, body)
        else:
            leg(B, s, i, T, [-b for b in body], 0, 0, body)
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=[16 * max(r, 0) - 10 * (r < 0) for r in rear], curl=[-16 * max(r, 0) + 20 * (r < 0) for r in rear],
             yaw=[-18 * sd * max(r, 0) for r in rear], hp=[-12 * max(r, 0) + 8 * (r < 0) for r in rear],
             jaw=(0, 10, 24, 30, 30, 34, 46, 40, 12, 0))
    tail(B, T, [26 * max(r, 0) for r in rear], 0)          # the tail lifts clear of the floor as it rears
    return {'animation_length': 3.0, 'bones': B, '_plant': 'feet'}


METEOR_AT = (1.2, 1.8, 2.4)    # s: the crown erupts three times - each burst throws rocks into the sky


def meteor():
    """METEOR RAIN (stage II+): cranes all three necks to the sky with the jaws gaping while the crater on
    its back erupts three times, hurling burning rocks up to rain down across the caldera"""
    B = {}
    T = (0, 0.4, 0.9, METEOR_AT[0], 1.45, METEOR_AT[1], 2.05, METEOR_AT[2], 2.7, 3.2)
    up = (0, 0.7, 1, 1, 1, 1, 1, 1, 0.5, 0)
    pump = (0, 0, 0, 1, 0, 1, 0, 1, 0, 0)
    B['root'] = {'rotation': K(*[(t, [-4 * u + 2 * p, 0, 0]) for t, u, p in zip(T, up, pump)])}
    legs_still(B, T, [-4 * u + 2 * p for u, p in zip(up, pump)])
    B['shell'] = {'position': K(*[(t, [0, 1.6 * p, 0]) for t, p in zip(T, pump)])}
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=[22 * u for u in up], curl=[-16 * u for u in up], yaw=[-12 * sd * u for u in up],
             hp=[-40 * u for u in up], jaw=[38 * u + 8 * p for u, p in zip(up, pump)], hz=[4 * p * (sd or 1) for p in pump])
    tail(B, T, [6 * u for u in up], 0)
    return {'animation_length': 3.2, 'bones': B, '_plant': 'feet'}


BURROW_LEN = 1.6


def burrow():
    """BURROW: digs in - the legs claw at the ground, the necks tuck low and the heads dive first (the script
    sinks the body into the caldera floor while this plays)"""
    B = {}
    T = (0, 0.25, 0.5, 0.75, 1.0, 1.3, BURROW_LEN)
    dig = (0, 1, -1, 1, -1, 1, 0)
    body = (0, 4, 6, 8, 10, 12, 12)
    B['root'] = {'rotation': K(*[(t, [b, 0, 0]) for t, b in zip(T, body)])}
    for s, i in LEGS:
        sx = 1 if s == 'l' else -1
        leg(B, s, i, T, [-b + 12 * d * (1 if (s, i) in TRIPOD_A else -1) for b, d in zip(body, dig)],
            [10 + 6 * d for d in dig], 0, body)
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=(0, -10, -18, -26, -32, -34, -34), curl=(0, 10, 18, 24, 28, 30, 30),
             yaw=[-6 * sd * min(1, t) for t in T], hp=(0, 10, 16, 20, 24, 24, 24), jaw=(0, 20, 30, 16, 26, 10, 0))
    tail(B, T, (0, 4, 6, 8, 8, 8, 8), (0, 8, -8, 8, -8, 0, 0))
    return {'animation_length': BURROW_LEN, 'bones': B, '_plant': 'feet'}


SURFACE_LEN = 2.0
SURFACE_RISE = 0.5       # s the script takes to lift it out of the ground


def surface():
    """ERUPT: bursts up out of the ground under its prey, necks thrown up and jaws wide, then settles"""
    B = {}
    T = (0, 0.25, SURFACE_RISE, 0.8, 1.1, 1.5, SURFACE_LEN)
    up = (0.4, 1, 1, 1, 0.8, 0.3, 0)
    B['root'] = {'rotation': K(*[(t, [-8 * u, 0, 0]) for t, u in zip(T, up)])}
    for s, i in LEGS:
        leg(B, s, i, T, [8 * u - 10 * u * (i == 0) for u in up], [14 * u * (i == 0) for u in up], 0, [-8 * u for u in up])
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        neck(B, h, T, lift=[24 * u for u in up], curl=[-14 * u for u in up], yaw=[-20 * sd * u for u in up],
             hp=[-26 * u for u in up], jaw=(30, 46, 48, 46, 30, 10, 0))
    tail(B, T, [8 * u for u in up], 0)
    return {'animation_length': SURFACE_LEN, 'bones': B, '_plant': 'feet'}


RISE = 3.5                     # s the script spends lifting the shell out of the magma lake
NECK_RISE = {1: 3.7, 2: 4.3, 0: 5.0}   # s: each neck bursts up out of the lava
EMERGE_ROAR = 5.8
EMERGE_LEN = 8.0


def emerge():
    """the entrance: the shell rises out of the magma like an island with the necks still coiled under the
    lava, the left, right and centre heads burst up one by one, then all three roar"""
    B = {}
    T = sorted({0, 1.0, 2.0, 3.0, RISE, *NECK_RISE.values(), *(v + 0.3 for v in NECK_RISE.values()), EMERGE_ROAR,
                6.4, 7.0, 7.4, EMERGE_LEN})
    roar_ = [1 if EMERGE_ROAR <= t <= 7.0 else (0.4 if t == 7.4 else 0) for t in T]
    B['root'] = {'rotation': K(*[(t, [-6 * r, 0, 0]) for t, r in zip(T, roar_)])}
    legs_still(B, T, [-6 * r for r in roar_])
    for h in HEADS:
        sd = SIDE_OF.get(h, 0)
        tr = NECK_RISE[h]
        lift, curl, hp, jaw, yaw, hy = [], [], [], [], [], []
        for t, r in zip(T, roar_):
            if t < tr:              # coiled low under the lava
                lift.append(-36); curl.append(32); hp.append(30); jaw.append(0); yaw.append(-10 * sd); hy.append(0)
            elif t < tr + 0.31:     # bursts up, jaws wide
                lift.append(26); curl.append(-18); hp.append(-30); jaw.append(40); yaw.append(-14 * sd); hy.append(0)
            elif r > 0:             # the roar
                lift.append(20); curl.append(-12); hp.append(-26); jaw.append(48); yaw.append(-18 * sd)
                hy.append(8 if (round(t * 10) % 2) else -8)
            else:
                k = 0.0 if t >= EMERGE_LEN else (0.4 if t >= 7.4 else 1.0)
                lift.append(10 * k); curl.append(-4 * k); hp.append(-8 * k); jaw.append(8 * k); yaw.append(-6 * sd * k)
                hy.append(0)
        neck(B, h, T, lift=lift, curl=curl, hp=hp, jaw=jaw, yaw=yaw, hy=hy)
    tail(B, T, [6 * r for r in roar_], 0)
    return {'animation_length': EMERGE_LEN, 'bones': B, '_plant': 'feet'}


def death():
    """the killing blow: it staggers, the right neck falls, then the left; the centre head rears up one last
    time and crashes down as the legs buckle and the shell settles onto the caldera floor"""
    B = {}
    T = (0, 0.6, 1.2, 1.6, 2.4, 2.8, 3.2, 3.8, 4.3, 5.0, 6.0, 9.0)
    body = (0, -4, 2, 3, 3, 3, -8, -10, 4, 2, 2, 2)
    B['root'] = {'rotation': K(*[(t, [b, 0, z]) for t, b, z in zip(T, body, (0, -2, 3, 4, 2, 2, 0, 0, -3, -2, -2, -2))])}
    buckle = (0, 0, 0.2, 0.3, 0.4, 0.5, 0.5, 0.5, 1, 1, 1, 1)
    for s, i in LEGS:
        leg(B, s, i, T, [-b - 30 * k for b, k in zip(body, buckle)], [52 * k for k in buckle], 0, body)
    # right neck (2): falls at 1.2 s; left (1): at 2.4 s; centre (0): rears at 3.2 - 3.8, crashes at 4.3
    fall = {2: 1.2, 1: 2.4}
    for h in (1, 2):
        sd = SIDE_OF[h]
        tf = fall[h]
        lift, curl, yaw, hp, jaw = [], [], [], [], []
        for t in T:
            if t < tf - 0.5:
                lift.append(10 if t > 0 else 0); curl.append(-6 if t > 0 else 0); yaw.append(-6 * sd * (t > 0)); hp.append(-10 * (t > 0))
                jaw.append(30 * (t > 0))
            elif t < tf:
                lift.append(20); curl.append(-14); yaw.append(-10 * sd); hp.append(-20); jaw.append(44)
            else:
                lift.append(-40); curl.append(40); yaw.append(-22 * sd); hp.append(24); jaw.append(14)
        neck(B, h, T, lift=lift, curl=curl, yaw=yaw, hp=hp, jaw=jaw, hz=[18 * sd * (t >= fall[h]) for t in T])
    neck(B, 0, T, lift=(0, 12, 6, 8, 12, 14, 30, 32, -42, -46, -46, -46), curl=(0, -8, -2, -4, -8, -8, -22, -24, 44, 46, 46, 46),
         yaw=(0, 0, -6, -4, 4, 6, 0, 0, 8, 10, 10, 10), hp=(0, -14, -4, -6, -12, -12, -36, -38, 26, 28, 28, 28),
         jaw=(0, 40, 20, 24, 34, 30, 50, 52, 20, 12, 12, 12), hz=(0, 0, 0, 0, 0, 0, 0, 0, -12, -14, -14, -14))
    tail(B, T, (0, 6, -2, 0, 0, 0, 6, 8, -6, -8, -8, -8), (0, 0, 10, -8, 6, -6, 0, 0, 6, 4, 4, 4))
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


DEATH_DOWN = 4.3       # s: from here the corpse rests on the floor


def plant(M, an):
    """rewrite the root's y position at every key so the lowest pad (or, for 'body', the lowest point of the
    whole body once it is down) rests on the ground; with linear keys a few in-between samples are solved too"""
    from geo import bone_matrices
    from molang import pose_from_anims
    mode = an.pop('_plant', None)
    if not mode:
        return an
    pts = _corners(M, FEET if mode == 'feet' else list(M.order))
    fpts = _corners(M, FEET)
    root = an['bones'].setdefault('root', {})
    ts = _keytimes(an)
    ts = sorted(set(ts) | {round((a + b) / 2, 4) for a, b in zip(ts, ts[1:])})
    keys = []
    for t in ts:
        pose = pose_from_anims([(an, t)], {'Q': {'life_time': 0.0}})
        mats = bone_matrices(M, pose)
        lo = min((mats[b] @ p)[1] for b, p in pts)
        cur = pose.get('root', {}).get('pos', [0, 0, 0])
        if mode == 'body':
            lf = min((mats[b] @ p)[1] for b, p in fpts)
            # standing: the pads on the ground; once it is down: the lowest point of the body on the ground
            want = cur[1] - (lo if t >= DEATH_DOWN else lf)
        else:
            want = cur[1] - lo
        keys.append((t, [round(cur[0], 3), round(want, 3), round(cur[2], 3)]))
    root['position'] = K(*keys)
    return an


def build_all(M=None):
    A = {'base': base(), 'idle': idle(), 'walk': walk(), 'roar': roar(), 'bite': bite(), 'volley': volley(),
         'sweep': sweep(), 'geysers': geysers(), 'wave': wave(), 'meteor': meteor(), 'burrow': burrow(),
         'surface': surface(), 'emerge': emerge(), 'death': death()}
    if M is None:
        import py_model
        M = py_model.build()
    for an in A.values():
        plant(M, an)
    return A


# property values used by the client animation controllers, the script and the baked hitbox poses
MODES = {'idle': 0, 'walk': 1}
ACTIONS = {'roar': 1, 'bite': 2, 'volley': 3, 'sweep': 4, 'geysers': 5, 'wave': 6, 'meteor': 7, 'burrow': 8,
           'surface': 9, 'emerge': 10}
# (action, length) for the clip check (each played over the idle)
TESTS = [('roar', 2.6), ('bite', BITE_LEN), ('volley', VOLLEY_LEN), ('sweep', SWEEP_LEN), ('geysers', 2.2), ('wave', 3.0),
         ('meteor', 3.2), ('burrow', BURROW_LEN), ('surface', SURFACE_LEN), ('emerge', EMERGE_LEN)]
