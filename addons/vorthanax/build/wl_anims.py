"""Animations for THE WITHER LORD (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation (every rest rotation of this model is zero).
Sign reminders (geo.py conventions): +x swings a hanging limb BACK and pitches a forward-facing head's front DOWN
(so a jaw opens with +x); +y turns the front toward the Lord's right; +z drops its left side - a hanging left arm
swings in toward the body with +z and out with -z, the right arm out with +z; a neck tilts its top to the left
(+x side) with +z. Position is in model pixels.

Rigid and snappy like the vanilla mobs: actions are LINEAR keyframes (holds and quick snaps); only the
always-on hover, breathing and cape sway use smooth Molang waves. The Lord never touches the floor while it
lives: 'base' lifts the whole body (bone 'hover') five pixels and bobs it; the death lets it sink.

The action timings below are mirrored in witherlord.js (it fires the attacks on these ticks)."""
SCALE = 3.0
LT = 'q.life_time'
AT = 'q.anim_time'
SIDES = (('l', 1), ('r', -1))


def _has_expr(vals):
    for v in vals:
        for c in v:
            if isinstance(c, str):
                return True
    return False


def K(T, vals):
    """linear keyframes {time: [x, y, z]}"""
    out = {}
    for t, v in zip(T, vals):
        out[f'{float(t):.4g}'] = [round(float(c), 3) if not isinstance(c, str) else c for c in v]
    return out


def track(B, bone, T, rot=None, pos=None):
    """per-key rotation / position lists (None = leave the channel out)"""
    ch = B.setdefault(bone, {})
    if rot is not None:
        ch['rotation'] = K(T, rot)
    if pos is not None:
        ch['position'] = K(T, pos)


def col(T, *keys):
    """expand a compact per-key spec: each key is a (x, y, z) tuple, or a number meaning (x, 0, 0)"""
    out = []
    for k in keys:
        out.append(list(k) if isinstance(k, (list, tuple)) else [k, 0, 0])
    assert len(out) == len(T), (len(out), len(T))
    return out


# ------------------------------------------------------------------ always on
def base():
    """hover and bob, slow breathing, the cape and the side heads sway, the jaws work now and then"""
    B = {}
    B['hover'] = {'position': [0, f'5+math.sin({LT}*60)*1.0', 0]}
    B['chest'] = {'rotation': [f'math.sin({LT}*60+40)*1.2', 0, 0]}
    B['wisp'] = {'rotation': [f'math.sin({LT}*210)*3', f'math.sin({LT}*150)*5', f'math.sin({LT}*170+40)*3']}
    B['cape1'] = {'rotation': [f'4+math.sin({LT}*50)*2.5', 0, f'math.sin({LT}*35)*1.5']}
    B['cape2'] = {'rotation': [f'3+math.sin({LT}*50-40)*3', 0, 0]}
    B['head'] = {'rotation': [f'math.sin({LT}*27)*2', f'math.sin({LT}*15)*5', 0]}
    B['jaw'] = {'rotation': [f'math.pow(math.max(0,math.sin({LT}*11)),12)*10', 0, 0]}
    for sd, s in SIDES:
        ph = 0 if s > 0 else 120
        B[f'sneck_{sd}'] = {'rotation': [f'math.sin({LT}*37+{ph})*2', f'math.sin({LT}*23+{ph})*4', f'math.sin({LT}*29+{ph})*2']}
        B[f'shead_{sd}'] = {'rotation': [f'math.sin({LT}*31+{ph + 60})*4', f'math.sin({LT}*17+{ph + 30})*8', 0]}
        B[f'sjaw_{sd}'] = {'rotation': [f'math.max(0,math.sin({LT}*41+{ph}))*5', 0, 0]}
        B[f'arm_{sd}'] = {'rotation': [f'math.sin({LT}*45+{ph})*2', 0, -3 * s]}
    return {'loop': True, 'bones': B}


def idle():
    B = {}
    B['hover'] = {'rotation': [0, f'math.sin({AT}*90)*2', f'math.sin({AT}*90+90)*1.5']}
    B['forearm_l'] = {'rotation': [f'-10+math.sin({AT}*90)*3', 0, 0]}
    B['forearm_r'] = {'rotation': [-6, 0, 0]}
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


def walk():
    """a glide: it leans into the move, the wisp and the cape stream back, the arms trail"""
    B = {}
    B['hover'] = {'rotation': [8, 0, f'math.sin({AT}*180)*2'], 'position': [0, 1, 0]}
    B['head'] = {'rotation': [-7, 0, 0]}
    B['wisp'] = {'rotation': [22, 0, 0]}
    B['cape1'] = {'rotation': [f'12+math.sin({AT}*360)*3', 0, 0]}
    B['cape2'] = {'rotation': [f'10+math.sin({AT}*360-60)*4', 0, 0]}
    B['arm_l'] = {'rotation': [14, 0, -4]}
    B['arm_r'] = {'rotation': [8, 0, 4]}
    B['forearm_l'] = {'rotation': [-14, 0, 0]}
    B['forearm_r'] = {'rotation': [-10, 0, 0]}
    return {'loop': True, 'animation_length': 2.0, 'bones': B}


# the dormant pose: sunk low before its throne, head bowed, the scepter planted, the side heads at rest
DORMANT = {
    'hover': ([0, 0, 0], [0, -4, 0]),
    'chest': ([14, 0, 0], None),
    'neck': ([8, 0, 0], None),
    'head': ([16, 0, 0], None),
    'sneck_l': ([-6, 0, 6], None), 'shead_l': ([12, 0, 0], None),
    'sneck_r': ([-6, 0, -6], None), 'shead_r': ([12, 0, 0], None),
    'arm_l': ([-22, 0, 4], None), 'forearm_l': ([-28, 0, 0], None),
    'arm_r': ([-26, 0, 0], None), 'forearm_r': ([-12, 0, 0], None), 'scepter': ([24, 0, 0], None),
    'cape1': ([-2, 0, 0], None),
}


def dormant():
    B = {}
    for b, (r, p) in DORMANT.items():
        B[b] = {'rotation': list(r)}
        if p:
            B[b]['position'] = list(p)
    B['hover']['position'] = [0, f'-4-math.sin({AT}*90)*0.6', 0]
    return {'loop': True, 'animation_length': 4.0, 'bones': B}


# ------------------------------------------------------------------ actions
def _dorm(bone):
    r, p = DORMANT.get(bone, ([0, 0, 0], None))
    return list(r), list(p) if p else [0, 0, 0]


AWAKEN_LEN = 6.0
AWAKEN_EYES = 1.0        # the eyes and heart ignite (script)
AWAKEN_ROAR = 3.6        # the war cry


def awaken():
    """the guardian wakes: it rises from its slump, the side heads lift, the arms spread wide and it cries out"""
    B = {}
    T = [0, 1.0, 2.4, 2.9, 3.6, 5.0, 5.6, AWAKEN_LEN]
    d = lambda b: _dorm(b)[0]
    track(B, 'hover', T, rot=col(T, 0, 0, -4, -6, -8, -8, 0, 0),
          pos=[[0, -4, 0], [0, -4, 0], [0, -1, 0], [0, 1, 0], [0, 2, 0], [0, 2, 0], [0, 0, 0], [0, 0, 0]])
    track(B, 'chest', T, rot=col(T, d('chest'), d('chest'), 4, -4, -8, -8, 0, 0))
    track(B, 'neck', T, rot=col(T, d('neck'), d('neck'), 2, -2, -6, -6, 0, 0))
    track(B, 'head', T, rot=col(T, d('head'), d('head'), 6, -10, -20, -18, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 0, 0, 6, 34, 30, 0, 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, d(f'sneck_{sd}'), d(f'sneck_{sd}'), d(f'sneck_{sd}'), (-8, 0, 8 * s),
                                          (-10, 0, 12 * s), (-10, 0, 12 * s), 0, 0))
        track(B, f'shead_{sd}', T, rot=col(T, d(f'shead_{sd}'), d(f'shead_{sd}'), d(f'shead_{sd}'), -6, -16, -14, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 0, 0, 0, 34, 30, 0, 0))
    track(B, 'arm_l', T, rot=col(T, d('arm_l'), d('arm_l'), (-10, 0, 0), (-20, 0, -40), (-30, 0, -62), (-30, 0, -62), 0, 0))
    track(B, 'forearm_l', T, rot=col(T, d('forearm_l'), d('forearm_l'), -20, -30, -26, -26, 0, 0))
    track(B, 'arm_r', T, rot=col(T, d('arm_r'), d('arm_r'), -20, (-30, 0, 30), (-30, 0, 46), (-30, 0, 46), 0, 0))
    track(B, 'forearm_r', T, rot=col(T, d('forearm_r'), d('forearm_r'), -12, -24, -24, -24, 0, 0))
    track(B, 'scepter', T, rot=col(T, d('scepter'), d('scepter'), 20, 30, 34, 34, 0, 0))
    track(B, 'cape1', T, rot=col(T, d('cape1'), d('cape1'), 2, 8, 16, 14, 0, 0))
    track(B, 'cape2', T, rot=col(T, 0, 0, 0, 6, 12, 10, 0, 0))
    return {'animation_length': AWAKEN_LEN, 'bones': B}


ROAR_LEN = 2.6
ROAR_AT = 0.7


def roar():
    """stage change: it throws its arms wide and all three skulls cry out"""
    B = {}
    T = [0, 0.4, ROAR_AT, 1.9, 2.3, ROAR_LEN]
    track(B, 'hover', T, rot=col(T, 0, 4, -8, -8, 0, 0), pos=[[0, 0, 0], [0, -1, 0], [0, 2, 0], [0, 2, 0], [0, 0, 0], [0, 0, 0]])
    track(B, 'chest', T, rot=col(T, 0, 8, -8, -8, 0, 0))
    track(B, 'head', T, rot=col(T, 0, 10, -22, -20, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 4, 36, 32, 0, 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (0, 0, 4 * s), (-10, 0, 12 * s), (-10, 0, 12 * s), 0, 0))
        track(B, f'shead_{sd}', T, rot=col(T, 0, 0, -18, -16, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 4, 36, 32, 0, 0))
        track(B, f'arm_{sd}', T, rot=col(T, 0, (-10, 0, 10 * s), (-30, 0, -60 * s if s > 0 else 46),
                                         (-30, 0, -60 * s if s > 0 else 46), 0, 0))
        track(B, f'forearm_{sd}', T, rot=col(T, 0, -20, -26, -26, 0, 0))
    track(B, 'cape1', T, rot=col(T, 0, 0, 16, 14, 0, 0))
    track(B, 'cape2', T, rot=col(T, 0, 0, 12, 10, 0, 0))
    return {'animation_length': ROAR_LEN, 'bones': B}


SKULLS_LEN = 2.4
SKULL_AT = {'l': 0.6, 'r': 1.0, 'c': 1.4}     # left skull, right skull, then the crowned head


def skulls():
    """skull barrage: the left skull, the right skull and then the crowned head each snap forward and spit"""
    B = {}
    T = [0, 0.3, 0.55, 0.6, 0.75, 0.95, 1.0, 1.15, 1.35, 1.4, 1.6, 2.0, SKULLS_LEN]
    track(B, 'hover', T, rot=col(T, 0, 2, 2, 3, 2, 2, 3, 2, 2, 4, 2, 0, 0))
    track(B, 'head', T, rot=col(T, 0, -4, -4, -4, -4, -4, -4, -6, -10, 8, 2, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 0, 0, 0, 0, 0, 0, 10, 26, 30, 10, 0, 0))
    for sd, s in SIDES:
        t0 = SKULL_AT[sd]
        neck, hd, jw = [], [], []
        for t in T:
            if t < t0 - 0.3 or t > t0 + 0.6:
                neck.append([0, 0, 0]); hd.append([0, 0, 0]); jw.append([0, 0, 0])
            elif t < t0 - 0.02:          # rear back
                neck.append([-14, 0, 6 * s]); hd.append([-14, 0, 0]); jw.append([22, 0, 0])
            elif t <= t0 + 0.2:           # snap forward and spit
                neck.append([8, -10 * s, 0]); hd.append([-12, 0, 0]); jw.append([28, 0, 0])
            else:
                neck.append([4, -4 * s, 0]); hd.append([0, 0, 0]); jw.append([8, 0, 0])
        track(B, f'sneck_{sd}', T, rot=neck)
        track(B, f'shead_{sd}', T, rot=hd)
        track(B, f'sjaw_{sd}', T, rot=jw)
    track(B, 'arm_l', T, rot=col(T, 0, (-40, 0, -10), (-60, 0, -10), (-60, 0, -10), (-60, 0, -10), (-60, 0, -10),
                                    (-60, 0, -10), (-60, 0, -10), (-60, 0, -10), (-70, 0, -6), (-50, 0, -6), 0, 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -30, -40, -40, -40, -40, -40, -40, -40, -30, -20, 0, 0))
    return {'animation_length': SKULLS_LEN, 'bones': B}


REAP_LEN = 2.0
REAP_HIT = 0.9


def reap():
    """reaping sweep: it draws the scepter back on its right, then sweeps it level across its front"""
    B = {}
    T = [0, 0.55, 0.75, REAP_HIT, 1.1, 1.5, REAP_LEN]
    track(B, 'hover', T, rot=col(T, 0, (2, -10, 0), (2, -12, 0), (4, 14, 0), (4, 18, 0), (2, 8, 0), 0))
    track(B, 'chest', T, rot=col(T, 0, (0, -34, 0), (0, -38, 0), (6, 26, 0), (6, 34, 0), (2, 12, 0), 0))
    track(B, 'head', T, rot=col(T, 0, (0, 24, 0), (0, 26, 0), (-4, -14, 0), (-4, -20, 0), (0, -6, 0), 0))
    track(B, 'jaw', T, rot=col(T, 0, 6, 10, 24, 16, 4, 0))
    track(B, 'arm_r', T, rot=col(T, 0, (-30, 0, 72), (-36, 0, 76), (-70, 0, 40), (-74, 0, 24), (-40, 0, 10), 0))
    track(B, 'forearm_r', T, rot=col(T, 0, -20, -22, -10, -8, -10, 0))
    track(B, 'scepter', T, rot=col(T, 0, 78, 84, 90, 90, 50, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-20, 0, -20), (-20, 0, -24), (10, 0, -10), (14, 0, -8), (4, 0, -4), 0))
    track(B, 'cape1', T, rot=col(T, 0, (6, 0, -4), (6, 0, -4), (10, 0, 6), (12, 0, 8), (6, 0, 2), 0))
    return {'animation_length': REAP_LEN, 'bones': B}


SLAM_LEN = 2.4
SLAM_HIT = 1.25


def slam():
    """grave slam: it rears up with its clawed left fist raised high, then drives it down into the floor"""
    B = {}
    T = [0, 0.5, 0.9, 1.1, SLAM_HIT, 1.6, 2.0, SLAM_LEN]
    track(B, 'hover', T, rot=col(T, 0, -6, -10, 4, 14, 14, 4, 0),
          pos=[[0, 0, 0], [0, 2, 0], [0, 4, 0], [0, 0, 0], [0, -4, 0], [0, -4, 0], [0, -1, 0], [0, 0, 0]])
    track(B, 'chest', T, rot=col(T, 0, (-6, 8, 0), (-10, 12, 0), (6, 6, 0), (16, 0, 0), (16, 0, 0), (6, 0, 0), 0))
    track(B, 'head', T, rot=col(T, 0, -8, -12, 0, 8, 8, 2, 0))
    track(B, 'jaw', T, rot=col(T, 0, 10, 20, 30, 34, 20, 4, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-110, 0, -16), (-150, 0, -12), (-110, 0, -10), (-52, 0, -6), (-50, 0, -6),
                                    (-20, 0, -4), 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -20, -10, -10, -24, -24, -10, 0))
    track(B, 'arm_r', T, rot=col(T, 0, (-10, 0, 20), (-14, 0, 26), (-10, 0, 20), (-6, 0, 16), (-6, 0, 16), (-4, 0, 8), 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (-6, 0, 10 * s), (-8, 0, 14 * s), (-4, 0, 10 * s), 0, 0, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 6, 16, 26, 30, 16, 2, 0))
    track(B, 'cape1', T, rot=col(T, 0, 2, 4, 14, 18, 16, 6, 0))
    track(B, 'cape2', T, rot=col(T, 0, 2, 4, 10, 16, 12, 4, 0))
    return {'animation_length': SLAM_LEN, 'bones': B}


BEAM_LEN = 5.6
BEAM_CHARGE = 1.6        # the beam fires here (the crown and maw charge until then)
BEAM_END = 4.6


def beam():
    """soul beam: it rears its crowned head back while the soul fire gathers, then levels it and the beam pours out
    of its maw, raking left to right (the script turns the body; the head holds steady)"""
    B = {}
    T = [0, 0.5, 1.4, BEAM_CHARGE, 1.8, BEAM_END, 5.0, BEAM_LEN]
    track(B, 'hover', T, rot=col(T, 0, -4, -8, 2, 4, 4, 0, 0), pos=[[0, 0, 0], [0, 1, 0], [0, 2, 0], [0, 1, 0], [0, 1, 0],
                                                                    [0, 1, 0], [0, 0, 0], [0, 0, 0]])
    track(B, 'chest', T, rot=col(T, 0, -4, -8, 4, 6, 6, 0, 0))
    track(B, 'neck', T, rot=col(T, 0, -4, -8, 2, 2, 2, 0, 0))
    track(B, 'head', T, rot=col(T, 0, -10, -18, -2, -2, -2, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 8, 14, 28, 30, 30, 8, 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (-8, 0, 10 * s), (-10, 0, 14 * s), (-6, 0, 12 * s), (-6, 0, 12 * s),
                                          (-6, 0, 12 * s), 0, 0))
        track(B, f'shead_{sd}', T, rot=col(T, 0, -8, -10, 0, 0, 0, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 10, 20, 14, 14, 14, 0, 0))
        track(B, f'arm_{sd}', T, rot=col(T, 0, (-20, 0, -30 * s if s > 0 else 24), (-26, 0, -40 * s if s > 0 else 30),
                                         (-10, 0, -20 * s if s > 0 else 18), (-10, 0, -20 * s if s > 0 else 18),
                                         (-10, 0, -20 * s if s > 0 else 18), 0, 0))
        track(B, f'forearm_{sd}', T, rot=col(T, 0, -30, -40, -20, -20, -20, 0, 0))
    track(B, 'cape1', T, rot=col(T, 0, 4, 8, 14, 14, 14, 2, 0))
    track(B, 'cape2', T, rot=col(T, 0, 2, 6, 12, 12, 12, 2, 0))
    return {'animation_length': BEAM_LEN, 'bones': B}


LEGION_LEN = 2.6
LEGION_AT = 1.2          # the dead rise


def legion():
    """legion of the damned: it raises the scepter high, then drives its butt down - the dead claw up out of
    the floor"""
    B = {}
    T = [0, 0.6, 1.0, LEGION_AT, 1.8, 2.2, LEGION_LEN]
    track(B, 'hover', T, rot=col(T, 0, -6, -8, 6, 4, 0, 0), pos=[[0, 0, 0], [0, 2, 0], [0, 3, 0], [0, -1, 0], [0, -1, 0],
                                                              [0, 0, 0], [0, 0, 0]])
    track(B, 'head', T, rot=col(T, 0, -14, -18, 6, 4, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 12, 20, 30, 24, 4, 0))
    track(B, 'arm_r', T, rot=col(T, 0, (-116, 0, 12), (-130, 0, 14), (-70, 0, 10), (-60, 0, 10), (-20, 0, 4), 0))
    track(B, 'forearm_r', T, rot=col(T, 0, -10, -6, -20, -20, -10, 0))
    track(B, 'scepter', T, rot=col(T, 0, 90, 100, 60, 50, 16, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-30, 0, -40), (-40, 0, -50), (-20, 0, -30), (-20, 0, -30), (-6, 0, -10), 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -30, -40, -20, -20, -10, 0))
    for sd, s in SIDES:
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 10, 20, 30, 20, 4, 0))
    track(B, 'cape1', T, rot=col(T, 0, 4, 8, 12, 10, 2, 0))
    return {'animation_length': LEGION_LEN, 'bones': B}


MIST_LEN = 2.6
MIST_AT = 0.9


def mist():
    """wither mist: it spreads its arms and all three skulls exhale"""
    B = {}
    T = [0, 0.5, MIST_AT, 1.9, 2.3, MIST_LEN]
    track(B, 'hover', T, rot=col(T, 0, -4, 6, 6, 0, 0))
    track(B, 'chest', T, rot=col(T, 0, -6, 4, 4, 0, 0))
    track(B, 'head', T, rot=col(T, 0, -10, 2, 2, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 6, 26, 24, 4, 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (-8, 0, 8 * s), (2, 0, 14 * s), (2, 0, 14 * s), 0, 0))
        track(B, f'shead_{sd}', T, rot=col(T, 0, -8, -10, -10, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 6, 28, 26, 4, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-20, 0, -40), (-40, 0, -56), (-40, 0, -56), (-10, 0, -10), 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -20, -30, -30, -10, 0))
    track(B, 'arm_r', T, rot=col(T, 0, (-16, 0, 30), (-30, 0, 40), (-30, 0, 40), (-8, 0, 8), 0))
    track(B, 'forearm_r', T, rot=col(T, 0, -16, -24, -24, -6, 0))
    return {'animation_length': MIST_LEN, 'bones': B}


GRIP_LEN = 2.2
GRIP_AT = 0.7            # the chain flies
GRIP_PULL = 1.3          # ... and is hauled back


def grip():
    """chains of the damned: it thrusts its open left claw at its prey, then clenches and hauls back"""
    B = {}
    T = [0, 0.4, GRIP_AT, 1.0, GRIP_PULL, 1.7, GRIP_LEN]
    track(B, 'hover', T, rot=col(T, 0, (-2, 10, 0), (4, -8, 0), (4, -8, 0), (-6, 6, 0), (-2, 2, 0), 0))
    track(B, 'chest', T, rot=col(T, 0, (0, 16, 0), (4, -14, 0), (4, -14, 0), (-6, 10, 0), (0, 4, 0), 0))
    track(B, 'head', T, rot=col(T, 0, (0, -10, 0), (2, 10, 0), (2, 10, 0), (-6, -6, 0), 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 4, 20, 20, 28, 6, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-30, 0, -30), (-88, 0, -6), (-88, 0, -6), (-40, 0, -26), (-14, 0, -10), 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -40, -4, -4, -50, -20, 0))
    track(B, 'hand_l', T, rot=col(T, 0, 10, -6, -6, 20, 6, 0))
    return {'animation_length': GRIP_LEN, 'bones': B}


ECLIPSE_LEN = 6.0
ECLIPSE_RISE = 1.6       # it hangs high with its arms raised: the sky goes black
ECLIPSE_FALL = 4.6       # it comes down and the eclipse breaks


def eclipse():
    """the eclipse (stage III): it rises high over the hall with its arms and scepter raised and holds there while
    the light dies, then sinks back"""
    B = {}
    T = [0, 0.8, ECLIPSE_RISE, 3.0, ECLIPSE_FALL, 5.4, ECLIPSE_LEN]
    track(B, 'hover', T, rot=col(T, 0, -4, -8, -8, -6, 0, 0),
          pos=[[0, 0, 0], [0, 10, 0], [0, 22, 0], [0, 24, 0], [0, 22, 0], [0, 4, 0], [0, 0, 0]])
    track(B, 'chest', T, rot=col(T, 0, -6, -10, -10, -8, 0, 0))
    track(B, 'head', T, rot=col(T, 0, -14, -24, -24, -20, 0, 0))
    track(B, 'jaw', T, rot=col(T, 0, 10, 32, 34, 30, 4, 0))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (-8, 0, 12 * s), (-10, 0, 16 * s), (-10, 0, 16 * s), (-10, 0, 14 * s), 0, 0))
        track(B, f'shead_{sd}', T, rot=col(T, 0, -12, -20, -20, -16, 0, 0))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 10, 30, 32, 28, 4, 0))
    track(B, 'arm_l', T, rot=col(T, 0, (-100, 0, -30), (-150, 0, -24), (-150, 0, -24), (-140, 0, -24), (-20, 0, -6), 0))
    track(B, 'forearm_l', T, rot=col(T, 0, -10, -6, -6, -6, -6, 0))
    track(B, 'arm_r', T, rot=col(T, 0, (-100, 0, 30), (-146, 0, 22), (-146, 0, 22), (-136, 0, 22), (-20, 0, 6), 0))
    track(B, 'forearm_r', T, rot=col(T, 0, -10, -6, -6, -6, -6, 0))
    track(B, 'scepter', T, rot=col(T, 0, 80, 110, 110, 104, 20, 0))
    track(B, 'cape1', T, rot=col(T, 0, 10, 18, 20, 18, 4, 0))
    track(B, 'cape2', T, rot=col(T, 0, 8, 16, 18, 16, 4, 0))
    track(B, 'wisp', T, rot=col(T, 0, -6, -10, -10, -8, 0, 0))
    return {'animation_length': ECLIPSE_LEN, 'bones': B}


DEATH_LEN = 7.0


def death():
    """it reels with a cry from all three skulls, the side heads sag, the soul fire gutters and the body sinks to
    the floor and slumps forward over its robe (played alone on the corpse, so it carries the hover height too)"""
    B = {}
    T = [0, 0.5, 1.2, 2.6, 4.0, 5.2, DEATH_LEN]
    track(B, 'hover', T, rot=col(T, 0, -8, -10, 2, 8, 10, 10),
          pos=[[0, 5, 0], [0, 7, 0], [0, 7, 0], [0, 3, 0], [0, -3, 0], [0, -6, 0], [0, -6, 0]])
    track(B, 'chest', T, rot=col(T, 0, -8, -10, 8, 18, 26, 26))
    track(B, 'neck', T, rot=col(T, 0, -4, -6, 4, 6, 6, 6))
    track(B, 'head', T, rot=col(T, 0, -20, -22, 2, 8, 10, 10))
    track(B, 'jaw', T, rot=col(T, 0, 34, 36, 16, 8, 8, 8))
    for sd, s in SIDES:
        track(B, f'sneck_{sd}', T, rot=col(T, 0, (-10, 0, 12 * s), (-10, 0, 14 * s), (-4, 0, 24 * s), (-4, 0, 30 * s),
                                          (-4, 0, 32 * s), (-4, 0, 32 * s)))
        track(B, f'shead_{sd}', T, rot=col(T, 0, -18, -20, 2, 6, 6, 6))
        track(B, f'sjaw_{sd}', T, rot=col(T, 0, 34, 36, 20, 14, 14, 14))
        track(B, f'arm_{sd}', T, rot=col(T, 0, (-30, 0, -50 * s if s > 0 else 40), (-34, 0, -54 * s if s > 0 else 44),
                                         (-20, 0, -20 * s if s > 0 else 16), (-30, 0, -8 * s), (-36, 0, -6 * s),
                                         (-36, 0, -6 * s)))
        track(B, f'forearm_{sd}', T, rot=col(T, 0, -26, -30, -20, -16, -14, -14))
    track(B, 'scepter', T, rot=col(T, 0, 20, 30, 44, 56, 60, 60))
    track(B, 'cape1', T, rot=col(T, 4, 14, 16, 8, 2, 0, 0))
    track(B, 'cape2', T, rot=col(T, 3, 10, 12, 6, 2, 0, 0))
    track(B, 'wisp', T, rot=col(T, 0, -10, -12, 0, 0, 0, 0))
    return {'animation_length': DEATH_LEN, 'bones': B}


def _wrist(an):
    """the right hand turns against the forearm so the scepter it grips stays parallel to the upper arm (its cage
    reaches above the elbow); an animation that sets hand_r itself keeps its own"""
    B = an['bones']
    fr = B.get('forearm_r', {}).get('rotation')
    if fr is None or 'hand_r' in B:
        return an
    neg = lambda v: [f'-({c})' if isinstance(c, str) else -c for c in v[:1]] + [0, 0]
    if isinstance(fr, dict):
        B['hand_r'] = {'rotation': {t: neg(v) for t, v in fr.items()}}
    else:
        B['hand_r'] = {'rotation': neg(fr)}
    return an


def build_all(M=None):
    A = _build()
    for an in A.values():
        _wrist(an)
    return A


def _build():
    return {'base': base(), 'idle': idle(), 'walk': walk(), 'dormant': dormant(), 'awaken': awaken(), 'roar': roar(),
            'skulls': skulls(), 'reap': reap(), 'slam': slam(), 'beam': beam(), 'legion': legion(), 'mist': mist(),
            'grip': grip(), 'eclipse': eclipse(), 'death': death()}


# property values used by the client animation controllers, the script and the baked hitbox poses
MODES = {'idle': 0, 'walk': 1, 'dormant': 2}
ACTIONS = {'roar': 1, 'awaken': 2, 'skulls': 3, 'reap': 4, 'slam': 5, 'beam': 6, 'legion': 7, 'mist': 8, 'grip': 9,
           'eclipse': 10}
# (action, length) for the clip check (each played over the idle)
TESTS = [('awaken', AWAKEN_LEN), ('roar', ROAR_LEN), ('skulls', SKULLS_LEN), ('reap', REAP_LEN), ('slam', SLAM_LEN),
         ('beam', BEAM_LEN), ('legion', LEGION_LEN), ('mist', MIST_LEN), ('grip', GRIP_LEN), ('eclipse', ECLIPSE_LEN)]
# poses for wl_look.py's sheet
LOOK = [('rest', 0), ('idle', 1.0), ('walk', 0.5), ('dormant', 1.0), ('awaken', 3.8), ('roar', 1.0), ('skulls', 0.62),
        ('skulls', 1.42), ('reap', 0.6), ('reap', 0.95), ('slam', 0.9), ('slam', 1.3), ('beam', 1.2), ('beam', 2.5),
        ('legion', 1.0), ('legion', 1.3), ('mist', 1.2), ('grip', 0.8), ('grip', 1.4), ('eclipse', 2.5), ('death', 1.0),
        ('death', 3.0), ('death', 6.5)]
