"""Animations for GORGAUTH (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation.
Sign reminders: +x swings a hanging limb BACK (and pitches a forward-pointing bone's front DOWN,
a backward-pointing bone's end UP); +y turns the front toward the entity's right;
+z on a hanging limb swings it toward the entity's right (-x)."""
SCALE = 3.6
LT = 'q.life_time'
AT = 'q.anim_time'
TAILS = ['tail0', 'tail1', 'tail2', 'tail3', 'club']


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


def base():
    """always on: slow heavy breathing, the head scanning, the tail swaying, embers of a growl"""
    B = {}
    B['chest'] = {'rotation': [f'math.sin({LT}*55)*1.2', 0, 0], 'position': [0, f'math.sin({LT}*55)*0.35', 0]}
    B['neck'] = {'rotation': [f'math.sin({LT}*55-40)*1.0', f'math.sin({LT}*13)*3', 0]}
    B['head'] = {'rotation': [f'math.sin({LT}*29)*2', f'math.sin({LT}*17+40)*6+math.sin({LT}*47)*1.5',
                              f'math.sin({LT}*23)*2']}
    B['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*37))*2.5+math.pow(math.max(0,math.sin({LT}*11)),10)*9', 0, 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [f'math.sin({LT}*33-{i * 30})*1.2', f'math.sin({LT}*27-{i * 32})*{1.5 + i * 0.9:.1f}', 0]}
    for s, sx in (('l', 1), ('r', -1)):
        B[f'arm_{s}'] = {'rotation': [f'math.sin({LT}*55-{20 if s == "l" else 50})*0.6', 0, 0]}
    return {'loop': True, 'bones': B}


def idle():
    """weight shifts from fist to fist"""
    B = {}
    B['root'] = {'position': [f'math.sin({AT}*90)*0.6', 0, 0], 'rotation': [0, 0, f'math.sin({AT}*90)*0.8']}
    B['chest'] = {'rotation': [0, f'math.sin({AT}*90+60)*1.5', 0]}
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


def _gait(w, off):
    ph = f'{AT}*{w}+{off}'
    swing = f'(-math.sin({ph}))'
    lift = f'math.max(0,math.cos({ph}))'
    return swing, lift


def walk():
    """knuckle-walk, lateral sequence: left hind, left fore, right hind, right fore"""
    w = 150   # deg/s -> 2.4 s cycle
    B = {}
    offs = {'hl': 0, 'fl': 90, 'hr': 180, 'fr': 270}
    for s in 'lr':
        sw, lf = _gait(w, offs['f' + s])
        B[f'arm_{s}'] = {'rotation': [f'{sw}*15', 0, 0]}
        B[f'forearm_{s}'] = {'rotation': [f'{lf}*26', 0, 0]}
        B[f'fist_{s}'] = {'rotation': [f'-{lf}*14-{sw}*4', 0, 0]}
        sw, lf = _gait(w, offs['h' + s])
        B[f'thigh_{s}'] = {'rotation': [f'{sw}*13', 0, 0]}
        B[f'shin_{s}'] = {'rotation': [f'{lf}*22', 0, 0]}
        B[f'foot_{s}'] = {'rotation': [f'-{lf}*12-{sw}*5', 0, 0]}
    B['root'] = {'position': [f'math.sin({AT}*{w}+45)*0.8', f'-math.abs(math.sin({AT}*{w * 2}))*1.2', 0],
                 'rotation': [0, 0, f'math.sin({AT}*{w}+45)*1.6']}
    B['chest'] = {'rotation': [f'math.sin({AT}*{w * 2})*1.2', f'math.sin({AT}*{w}+180)*4', 0]}
    B['head'] = {'rotation': [f'-math.sin({AT}*{w * 2}+30)*1.5', f'math.sin({AT}*{w})*3', 0]}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': [0, f'math.sin({AT}*{w}-{40 + i * 35})*{2.5 + i * 1.6:.1f}', 0]}
    return {'loop': True, 'animation_length': 2.4, 'bones': B}


def _arms(B, keys, side, part, fn):
    """helper: B[part_side] rotation keyframes from (t, value) where value = fn(side_sign, v)"""
    sx = 1 if side == 'l' else -1
    B[f'{part}_{side}'] = {'rotation': K(*[(t, fn(sx, v)) for t, v in keys])}


def roar():
    """rears back onto the legs, flings both arms wide and bellows at the sky"""
    B = {}
    T = (0, 0.55, 0.9, 2.2, 2.6, 3.0)
    up = (0, 1, 1, 1, 0.5, 0)
    B['torso'] = {'rotation': K(*[(t, [-12 * u, 0, 0]) for t, u in zip(T, up)])}
    B['chest'] = {'rotation': K(*[(t, [-18 * u, 0, 0]) for t, u in zip(T, up)])}
    B['root'] = {'position': K(*[(t, [0, 1.5 * u, 3 * u]) for t, u in zip(T, up)])}
    for s in 'lr':
        _arms(B, list(zip(T, up)), s, 'arm', lambda sx, u: [-48 * u, 0, -34 * u * sx])
        _arms(B, list(zip(T, up)), s, 'forearm', lambda sx, u: [-38 * u, 0, 0])
        _arms(B, list(zip(T, up)), s, 'fist', lambda sx, u: [-10 * u, 0, 0])
        _arms(B, list(zip(T, up)), s, 'thigh', lambda sx, u: [6 * u, 0, 0])
    B['neck'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-16, 0, 0]), (2.2, [-16, 0, 0]), (3.0, [0, 0, 0]))}
    B['head'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-18, 0, 0]), (0.9, [-22, 0, 4]), (1.3, [-20, 6, -4]),
                               (1.7, [-22, -6, 4]), (2.2, [-18, 0, 0]), (3.0, [0, 0, 0]))}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.5, [12, 0, 0]), (0.8, [40, 0, 0]), (1.5, [44, 0, 0]),
                              (2.2, [40, 0, 0]), (2.6, [10, 0, 0]), (3.0, [0, 0, 0]))}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0, 0, 0]), (0.6, [8 - i * 2, 0, 0]), (1.4, [10 - i * 2, 6 + i * 3, 0]),
                              (2.2, [8 - i * 2, -6 - i * 3, 0]), (3.0, [0, 0, 0]))}
    return {'animation_length': 3.0, 'bones': B}


def ground_pound():
    """both arms swing up and out, then come crashing down together: the shockwave lands at 1.05 s"""
    B = {}
    T = (0, 0.7, 0.95, 1.05, 1.5, 2.4)
    tor = (0, -14, -2, 4, 4, 0)
    chs = (0, -22, 0, 8, 6, 0)
    arm = ((0, 0), (-46, -78), (-40, -30), (-14, -8), (-12, -8), (0, 0))   # (forward, outward) per key
    fore = (0, -30, -10, 0, 0, 0)
    B['torso'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, tor)])}
    B['chest'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, chs)])}
    B['root'] = {'position': K(*[(t, [0, v, 0]) for t, v in zip(T, (0, 2, 0, -2.5, -1.5, 0))])}
    for s in 'lr':
        _arms(B, list(zip(T, arm)), s, 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
        _arms(B, list(zip(T, fore)), s, 'forearm', lambda sx, v: [v, 0, 0])
    B['head'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -16, -6, 6, 4, 0))])}
    B['jaw'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 26, 30, 14, 8, 0))])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K(*[(tt, [max(v, 0) if i == 0 else v * (1 - i * 0.15), 0, 0])
                                for tt, v in zip(T, (0, 10, 4, -6, -3, 0))])}
    return {'animation_length': 2.4, 'bones': B}


def breath():
    """the jaw drops into a magma maw and the head sweeps the stream across the ground"""
    B = {}
    B['chest'] = {'rotation': K((0, [0, 0, 0]), (0.5, [-6, 0, 0]), (2.1, [-6, 0, 0]), (2.6, [0, 0, 0]))}
    B['neck'] = {'rotation': K((0, [0, 0, 0]), (0.5, [-8, -8, 0]), (1.3, [-8, 8, 0]), (2.1, [-8, -4, 0]),
                               (2.6, [0, 0, 0]))}
    B['head'] = {'rotation': K((0, [0, 0, 0]), (0.5, [-12, -12, 0]), (1.3, [-12, 12, 0]), (2.1, [-12, -6, 0]),
                               (2.6, [0, 0, 0]))}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.45, [40, 0, 0]), (0.8, [44, 0, 0]), (1.3, [40, 0, 0]),
                              (1.8, [44, 0, 0]), (2.15, [38, 0, 0]), (2.6, [0, 0, 0]))}
    for s in 'lr':
        B[f'arm_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.5, [-4, 0, 0]), (2.1, [-4, 0, 0]), (2.6, [0, 0, 0]))}
    return {'animation_length': 2.6, 'bones': B}


def boulder_throw():
    """right fist tears a boulder out of the ground (0.5 s), hoists it high (0.95 s) and hurls it (1.45 s)"""
    B = {}
    T = (0, 0.5, 0.95, 1.3, 1.45, 1.7, 2.6)
    B['chest'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [8, 10, 0], [-14, 14, 0], [-12, 12, 0],
                                                             [6, -16, 0], [8, -14, 0], [0, 0, 0]))])}
    B['torso'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 4, -8, -6, 4, 4, 0))])}
    arm = ((0, 0), (-24, -10), (-60, -84), (-66, -88), (-64, -18), (-14, -4), (0, 0))
    _arms(B, list(zip(T, arm)), 'r', 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
    B['forearm_r'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -22, -18, -22, -6, 0, 0))])}
    B['fist_r'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 10, 4, 2, 10, 4, 0))])}
    B['arm_l'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 4, -6, -6, 4, 4, 0))])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [6, 8, 0], [-14, -6, 0], [-16, -6, 0],
                                                            [0, -8, 0], [2, -6, 0], [0, 0, 0]))])}
    B['jaw'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 6, 20, 26, 36, 20, 0))])}
    return {'animation_length': 2.6, 'bones': B}


def tail_sweep():
    """the club tail winds up to the left and scythes across to the right (impact 1.0 s)"""
    B = {}
    T = (0, 0.5, 0.9, 1.05, 1.4, 2.2)
    wind = (0, 1, -0.6, -1, -0.8, 0)
    amp = (6, 18, 24, 22, 18)
    low = (0, 1, 1, 1, 0.8, 0)
    dip = (0, -8, -8, -5, -3)   # the tail drops so the club skims the ground through the swing
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K(*[(tt, [dip[i] * l, amp[i] * w, 0]) for tt, w, l in zip(T, wind, low)])}
    B['pelvis'] = {'rotation': K(*[(tt, [0, -5 * w, 0]) for tt, w in zip(T, wind)])}
    B['chest'] = {'rotation': K(*[(tt, [0, 6 * w, 0]) for tt, w in zip(T, wind)])}
    B['head'] = {'rotation': K(*[(tt, [0, 10 * w, 0]) for tt, w in zip(T, wind)])}
    B['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.9, [22, 0, 0]), (1.4, [16, 0, 0]), (2.2, [0, 0, 0]))}
    return {'animation_length': 2.2, 'bones': B}


def eruption():
    """rears up and hammers the ground left, right, both: each blow tears open lava geysers"""
    B = {}
    T = (0, 0.5, 0.95, 1.05, 1.45, 1.6, 2.05, 2.2, 2.6, 3.2)
    up, hit, mid = (-40, -80), (-12, -8), (-30, -40)
    al = ((0, 0), up, hit, hit, up, up, mid, hit, hit, (0, 0))
    ar = ((0, 0), mid, up, up, hit, hit, mid, hit, hit, (0, 0))
    ch = (0, -16, 4, 6, -8, 6, -14, 8, 6, 0)
    to = (0, -10, 0, 0, -6, 0, -8, 4, 4, 0)
    _arms(B, list(zip(T, al)), 'l', 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
    _arms(B, list(zip(T, ar)), 'r', 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
    _arms(B, list(zip(T, al)), 'l', 'forearm', lambda sx, v: [v[1] * 0.3, 0, 0])
    _arms(B, list(zip(T, ar)), 'r', 'forearm', lambda sx, v: [v[1] * 0.3, 0, 0])
    B['chest'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, ch)])}
    B['torso'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, to)])}
    B['head'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -20, 4, 6, -10, 6, -16, 8, 4, 0))])}
    B['jaw'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 34, 20, 18, 30, 18, 38, 20, 14, 0))])}
    return {'animation_length': 3.2, 'bones': B}


def rise():
    """intro: claws its way up out of the molten pit (the script lifts the body), then roars"""
    B = {}
    T = (0, 0.8, 1.6, 2.4, 3.2, 4.0, 4.6, 5.6, 6.4)
    up, grip, lo, z0 = (-44, -84), (-50, -24), (-24, -10), (0, 0)
    al = (up, grip, up, grip, up, lo, z0, z0, z0)
    ar = (up, up, grip, up, grip, lo, z0, z0, z0)
    _arms(B, list(zip(T, al)), 'l', 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
    _arms(B, list(zip(T, ar)), 'r', 'arm', lambda sx, v: [v[0], 0, v[1] * sx])
    _arms(B, list(zip(T, al)), 'l', 'forearm', lambda sx, v: [v[1] * 0.3, 0, 0])
    _arms(B, list(zip(T, ar)), 'r', 'forearm', lambda sx, v: [v[1] * 0.3, 0, 0])
    B['chest'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (-24, -12, -20, -12, -18, -8, -16, -16, 0))])}
    B['torso'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (-14, -10, -12, -8, -10, -4, -10, -10, 0))])}
    B['head'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (-16, -6, -12, -6, -12, 0, -20, -18, 0))])}
    B['jaw'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (14, 24, 14, 24, 14, 10, 44, 42, 0))])}
    for i, t in enumerate(TAILS):
        B[t] = {'rotation': K((0, [0 if i == 0 else -10, 0, 0]), (3.2, [0 if i == 0 else -6, 8, 0]),
                              (4.6, [10 - 2 * i, -4, 0]), (6.4, [0, 0, 0]))}
    return {'animation_length': 6.4, 'bones': B}


def death():
    """recoils, staggers, the knees buckle, it crashes forward and the core gutters out"""
    B = {}
    T = (0, 0.8, 1.6, 2.6, 3.6, 4.1, 4.5, 6.0, 9.0)
    B['root'] = {'position': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [0, 1, 2], [0, 0, 0], [0, -6, 0], [0, -11, -4],
                                                           [0, -14, -6], [0, -13, -6], [0, -14, -6], [0, -14, -6]))])}
    B['pelvis'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 0, 0, 8, 14, 16, 15, 16, 16))])}
    B['torso'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -10, -2, -2, -2, -2, -2, -2, -2))])}
    B['chest'] = {'rotation': K(*[(t, [v, 0, v2]) for t, v, v2 in zip(T, (0, -20, -6, 2, 6, 10, 9, 10, 10),
                                                                     (0, 0, 4, 2, -4, -6, -6, -6, -6))])}
    for s, sx in (('l', 1), ('r', -1)):
        B[f'thigh_{s}'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 4, 0, -12, -14, -14, -14, -14, -14))])}
        B[f'shin_{s}'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 0, 0, 26, 36, 38, 38, 38, 38))])}
        B[f'foot_{s}'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -4, 0, -10, -18, -20, -20, -20, -20))])}
        arm = (0, -40, -10 if s == 'l' else -30, -16, -40, -44, -42, -44, -44)
        spr = (0, -28, -10, -16, -40, -58, -54, -58, -58)
        B[f'arm_{s}'] = {'rotation': K(*[(t, [a, 0, z * sx]) for t, a, z in zip(T, arm, spr)])}
        B[f'forearm_{s}'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -30, -10, -10, -24, -30, -28, -30, -30))])}
    B['neck'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, -14, 0, 0, 4, 4, 4, 4, 4))])}
    B['head'] = {'rotation': K(*[(t, v) for t, v in zip(T, ([0, 0, 0], [-20, 0, 0], [-10, 8, 0], [-6, -6, 0], [4, 10, 8],
                                                           [6, 14, 12], [5, 14, 11], [6, 15, 12], [6, 15, 12]))])}
    B['jaw'] = {'rotation': K(*[(t, [v, 0, 0]) for t, v in zip(T, (0, 40, 20, 26, 30, 22, 26, 18, 18))])}
    for i, t in enumerate(TAILS):
        d = 0 if i == 0 else 1
        B[t] = {'rotation': K((0, [0, 0, 0]), (1.6, [6, 10 + i * 4, 0]), (3.6, [4, -6 - i * 3, 0]),
                              (4.5, [-4 * d, 8 + i * 4, 0]), (6.0, [-6 * d, 12 + i * 4, 0]), (9.0, [-6 * d, 12 + i * 4, 0]))}
    return {'animation_length': 9.0, 'loop': 'hold_on_last_frame', 'bones': B}


def build_all():
    return {'base': base(), 'idle': idle(), 'walk': walk(), 'roar': roar(), 'ground_pound': ground_pound(),
            'breath': breath(), 'boulder_throw': boulder_throw(), 'tail_sweep': tail_sweep(),
            'eruption': eruption(), 'rise': rise(), 'death': death()}


# property values used by the client animation controllers, the script and the baked hitbox poses
MODES = {'idle': 0, 'walk': 1}
ACTIONS = {'roar': 1, 'ground_pound': 2, 'breath': 3, 'boulder_throw': 4, 'tail_sweep': 5, 'eruption': 6, 'rise': 7}
TESTS = [('roar', 3.0, ['idle']), ('ground_pound', 2.4, ['idle']), ('breath', 2.6, ['idle']),
         ('boulder_throw', 2.6, ['idle']), ('tail_sweep', 2.2, ['idle']), ('eruption', 3.2, ['idle']),
         ('rise', 6.4, ['idle']), ('death', 9.0, ['idle'])]
