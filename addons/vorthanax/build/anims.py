"""Animation library for VORTHANAX (Bedrock animation JSON as python dicts).
Rotations are in degrees and ADD to the bone's rest rotation."""
NECKS = {'l': 0, 'c': 110, 'r': 220}
NN = 7
TN = 12
LT = 'q.life_time'
AT = 'q.anim_time'


def kf(**frames):
    """kf(t0=[..], t0_5=[..]) -> {"0.0": [...], "0.5": [...]} with catmullrom."""
    out = {}
    smooth = not _has_expr(frames.items())
    for k, v in frames.items():
        t = float(k[1:].replace('_', '.'))
        out[f'{t:g}'] = {'post': v, 'lerp_mode': 'catmullrom'} if smooth else v
    return out


def _has_expr(pairs):
    """Bedrock only precomputes catmullrom on constant keyframes: a channel holding any Molang string is linear"""
    for _, v in pairs:
        for c in (v if isinstance(v, (list, tuple)) else [v]):
            if isinstance(c, str):
                return True
    return False


def K(*pairs, smooth=False):
    """K((0,[x,y,z]), (0.5,[...]), ...) - linear keys by default: crisp, vanilla-style snaps between
    poses (smooth=True asks for catmullrom, only ever applied to constant channels)"""
    smooth = smooth and not _has_expr(pairs)
    out = {}
    for t, v in pairs:
        key = f'{float(t):.4g}'
        out[key] = {'post': v, 'lerp_mode': 'catmullrom'} if smooth else v
    return out


def base():
    """always-on secondary motion: breathing, independent head 'attention', occasional jaw snaps."""
    bones = {}
    for s, o in NECKS.items():
        for i in range(NN):
            amp = 1.4 + i * 0.25
            bones[f'neck_{s}{i}'] = {'rotation': [
                f'math.sin({LT}*62+{i * 34 + o})*{amp:.2f}',
                f'math.sin({LT}*31+{o})*{0.9 + i * 0.35:.2f}+math.sin({LT}*47+{i * 27 + o})*1.6', 0]}
        # slow 'looking around' + quick twitch, then a rare jaw snap (pow of sin keeps it mostly shut)
        bones[f'head_{s}'] = {'rotation': [
            f'math.sin({LT}*71+{o})*3+math.pow(math.max(0,math.sin({LT}*23+{o})),12)*-8',
            f'math.sin({LT}*19+{o + 40})*9+math.sin({LT}*53+{o})*2',
            f'math.sin({LT}*39+{o})*4']}
        bones[f'jaw_{s}'] = {'rotation': [
            f'math.max(0,math.sin({LT}*45+{o}))*4+math.pow(math.max(0,math.sin({LT}*23+{o})),12)*22', 0, 0]}
    for i in range(TN):
        bones[f'tail{i}'] = {'rotation': [f'math.sin({LT}*55-{i * 24})*1.4',
                                          f'math.sin({LT}*42-{i * 26})*{2.2 + i * 0.3:.2f}', 0]}
    bones['body'] = {'position': [0, f'math.sin({LT}*80)*0.35', 0], 'rotation': [f'math.sin({LT}*80-60)*0.8', 0, 0]}
    bones['wing_l'] = {'rotation': [0, 0, f'math.sin({LT}*80-30)*1.2']}
    bones['wing_r'] = {'rotation': [0, 0, f'-math.sin({LT}*80-30)*1.2']}
    return {'loop': True, 'bones': bones}


def _flap(w, amp, bias, harm=0.24, ph=0):
    """asymmetric wing stroke: a fast, powerful downstroke and a slower recovery."""
    return f'(math.sin({AT}*{w}+{ph})*{amp}+math.sin({AT}*{w * 2}+{ph * 2 + 90})*{amp * harm:.1f}+{bias})'


def fly():
    w = 257  # deg/s  -> 1.4 s cycle
    B = {}
    f = _flap(w, 42, 2)
    tip = _flap(w, 30, 0, 0.3, -70)
    B['wing_l'] = {'rotation': [f'math.sin({AT}*{w}+90)*4', f'math.sin({AT}*{w}+90)*8', f'-{f}']}
    B['wing_r'] = {'rotation': [f'math.sin({AT}*{w}+90)*4', f'-math.sin({AT}*{w}+90)*8', f]}
    # the 'elbow' folds back on the upstroke and spreads on the downstroke
    B['wing_l_tip'] = {'rotation': [0, f'math.sin({AT}*{w}+40)*7-3', f'-{tip}']}
    B['wing_r_tip'] = {'rotation': [0, f'-math.sin({AT}*{w}+40)*7+3', tip]}
    B['root'] = {'position': [0, f'math.sin({AT}*{w}-110)*3.0', 0], 'rotation': [f'math.sin({AT}*{w}-60)*2', 0, 0]}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': [f'52+math.sin({AT}*{w}-40)*3', 0, 0]}
        B[f'fleg_{s}1'] = {'rotation': [-88, 0, 0]}
        B[f'fleg_{s}2'] = {'rotation': [60, 0, 0]}
        B[f'hleg_{s}'] = {'rotation': [f'72+math.sin({AT}*{w}-80)*3', 0, 0]}
        B[f'hleg_{s}1'] = {'rotation': [-20, 0, 0]}
        B[f'hleg_{s}2'] = {'rotation': [45, 0, 0]}
        B[f'hleg_{s}3'] = {'rotation': [40, 0, 0]}
    for s in 'lcr':
        # necks ride the wingbeat with a lag, like a swan's neck absorbing the stroke
        B[f'neck_{s}0'] = {'rotation': [f'{26 if s == "c" else 18}+math.sin({AT}*{w}-150)*2.5', 0, 0]}
        B[f'neck_{s}1'] = {'rotation': [f'8+math.sin({AT}*{w}-180)*1.5', 0, 0]}
        B[f'neck_{s}5'] = {'rotation': [f'-6-math.sin({AT}*{w}-200)*1.5', 0, 0]}
        B[f'neck_{s}6'] = {'rotation': [f'-8-math.sin({AT}*{w}-220)*2', 0, 0]}
        B[f'head_{s}'] = {'rotation': [f'-4-math.sin({AT}*{w}-240)*2.5', 0, 0]}
    tail_fix = [16, 7, 3, 0, -2, -4, -5, -6, -6, -5, -4, -3]
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': [f'{tail_fix[i]}+math.sin({AT}*{w}-{60 + i * 30})*{2.0 + i * 0.25:.2f}',
                                      f'math.sin({AT}*{w / 2}-{i * 25})*{0.8 + i * 0.2:.2f}', 0]}
    return {'loop': True, 'animation_length': 1.4, 'bones': B}


def glide():
    """wings locked wide, riding the air: used on long fast flights."""
    B = {}
    B['wing_l'] = {'rotation': [f'math.sin({LT}*90)*2', -4, f'-(6+math.sin({LT}*120)*3)']}
    B['wing_r'] = {'rotation': [f'math.sin({LT}*90)*2', 4, f'6+math.sin({LT}*120)*3']}
    B['wing_l_tip'] = {'rotation': [0, f'-6+math.sin({LT}*120-40)*2', f'-(4+math.sin({LT}*120-50)*4)']}
    B['wing_r_tip'] = {'rotation': [0, f'6-math.sin({LT}*120-40)*2', f'4+math.sin({LT}*120-50)*4']}
    B['root'] = {'rotation': [6, 0, f'math.sin({LT}*35)*5'], 'position': [0, f'math.sin({LT}*60)*1.5', 0]}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': [58, 0, 0]}
        B[f'fleg_{s}1'] = {'rotation': [-92, 0, 0]}
        B[f'fleg_{s}2'] = {'rotation': [62, 0, 0]}
        B[f'hleg_{s}'] = {'rotation': [78, 0, 0]}
        B[f'hleg_{s}1'] = {'rotation': [-20, 0, 0]}
        B[f'hleg_{s}2'] = {'rotation': [45, 0, 0]}
        B[f'hleg_{s}3'] = {'rotation': [40, 0, 0]}
    for s in 'lcr':
        B[f'neck_{s}0'] = {'rotation': [24 if s == 'c' else 16, 0, 0]}
        B[f'neck_{s}1'] = {'rotation': [6, 0, 0]}
        B[f'neck_{s}6'] = {'rotation': [-8, 0, 0]}
        B[f'head_{s}'] = {'rotation': [-6, 0, 0]}
    tail_fix = [14, 6, 2, 0, -2, -3, -4, -4, -4, -3, -2, -2]
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': [tail_fix[i], f'math.sin({LT}*70-{i * 28})*{1.0 + i * 0.3:.2f}', 0]}
    return {'loop': True, 'bones': B}


def hover():
    w = 300  # 1.2s
    B = {}
    f = _flap(w, 50, 6, 0.22)
    tip = _flap(w, 32, 0, 0.3, -70)
    B['wing_l'] = {'rotation': [0, f'math.sin({AT}*{w}+90)*10', f'-{f}']}
    B['wing_r'] = {'rotation': [0, f'-math.sin({AT}*{w}+90)*10', f]}
    B['wing_l_tip'] = {'rotation': [0, f'math.sin({AT}*{w}+30)*10', f'-{tip}']}
    B['wing_r_tip'] = {'rotation': [0, f'-math.sin({AT}*{w}+30)*10', tip]}
    B['root'] = {'position': [0, f'math.sin({AT}*{w}-110)*4.0', 0], 'rotation': [f'-14+math.sin({AT}*{w}-70)*1.5', 0, 0]}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': [f'20+math.sin({AT}*{w})*4', 0, 0]}
        B[f'fleg_{s}1'] = {'rotation': [f'-40+math.sin({AT}*{w}-40)*4', 0, 0]}
        B[f'fleg_{s}2'] = {'rotation': [35, 0, 0]}
        B[f'hleg_{s}'] = {'rotation': [f'30+math.sin({AT}*{w}+40)*5', 0, 0]}
        B[f'hleg_{s}1'] = {'rotation': [-10, 0, 0]}
        B[f'hleg_{s}2'] = {'rotation': [f'30+math.sin({AT}*{w}+10)*4', 0, 0]}
        B[f'hleg_{s}3'] = {'rotation': [30, 0, 0]}
    for s in 'lcr':
        B[f'neck_{s}0'] = {'rotation': [f'12+math.sin({AT}*{w}-150)*2', 0, 0]}
        B[f'head_{s}'] = {'rotation': [f'8-math.sin({AT}*{w}-220)*2', 0, 0]}
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': [f'{[10, 5, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0][i]}+math.sin({AT}*{w}-{80 + i * 28})*3',
                                      f'math.sin({AT}*{w / 2}-{i * 22})*{1 + i * 0.25:.2f}', 0]}
    return {'loop': True, 'animation_length': 1.2, 'bones': B}


def ground():
    """standing: wings folded like a bat's, breathing with the flanks."""
    B = {}
    B['wing_l'] = {'rotation': [0, f'-5+math.sin({LT}*40)*2', f'-64+math.sin({LT}*80-30)*2']}
    B['wing_r'] = {'rotation': [0, f'5-math.sin({LT}*40)*2', f'64-math.sin({LT}*80-30)*2']}
    B['wing_l_tip'] = {'rotation': [0, -30, f'78+math.sin({LT}*80-60)*1.5']}
    B['wing_r_tip'] = {'rotation': [0, 30, f'-78-math.sin({LT}*80-60)*1.5']}
    return {'loop': True, 'bones': B}


def walk():
    w = 150  # 2.4 s
    B = {}
    for s, ph in (('l', 0), ('r', 180)):
        B[f'fleg_{s}'] = {'rotation': [f'math.sin({AT}*{w}+{ph})*22', 0, 0]}
        B[f'fleg_{s}1'] = {'rotation': [f'math.max(0,math.sin({AT}*{w}+{ph}+90))*-26', 0, 0]}
        B[f'fleg_{s}2'] = {'rotation': [f'math.max(0,math.sin({AT}*{w}+{ph}+60))*14', 0, 0]}
        B[f'hleg_{s}'] = {'rotation': [f'math.sin({AT}*{w}+{ph + 180})*20', 0, 0]}
        B[f'hleg_{s}1'] = {'rotation': [f'math.max(0,math.sin({AT}*{w}+{ph + 270}))*22', 0, 0]}
        B[f'hleg_{s}3'] = {'rotation': [f'math.max(0,math.sin({AT}*{w}+{ph + 240}))*-16', 0, 0]}
    # heavy footfalls: the body dips twice per cycle and rolls toward the planted side
    B['body'] = {'position': [0, f'-math.abs(math.sin({AT}*{w}))*1.6+0.8', 0],
                 'rotation': [f'math.sin({AT}*{w * 2}+90)*1.2', f'math.sin({AT}*{w})*3', f'math.sin({AT}*{w})*2.5']}
    for s, o in NECKS.items():
        # necks counter the body bob so the heads stay steady (predator gaze)
        B[f'neck_{s}0'] = {'rotation': [f'math.sin({AT}*{w * 2}+{o})*2', f'-math.sin({AT}*{w})*2', 0]}
        B[f'head_{s}'] = {'rotation': [f'-math.sin({AT}*{w * 2}+{o}-60)*2.5', f'-math.sin({AT}*{w})*2', 0]}
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': [0, f'math.sin({AT}*{w}-{i * 30})*{3 + i * 0.4:.1f}', 0]}
    return {'loop': True, 'animation_length': 2.4, 'bones': B}


def dive():
    B = {'root': {'rotation': [32, 0, f'math.sin({LT}*200)*2']}}
    B['wing_l'] = {'rotation': [0, -6, f'-30+math.sin({LT}*900)*1.5']}
    B['wing_r'] = {'rotation': [0, 6, f'30-math.sin({LT}*900)*1.5']}
    B['wing_l_tip'] = {'rotation': [0, -30, f'50+math.sin({LT}*1100)*2']}
    B['wing_r_tip'] = {'rotation': [0, 30, f'-50-math.sin({LT}*1100)*2']}
    for s in 'lcr':
        B[f'neck_{s}0'] = {'rotation': [30, 0, 0]}
        B[f'neck_{s}1'] = {'rotation': [10, 0, 0]}
        B[f'head_{s}'] = {'rotation': [-10, 0, 0]}
        B[f'jaw_{s}'] = {'rotation': [f'24+math.sin({LT}*600)*3', 0, 0]}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': [60, 0, 0]}
        B[f'fleg_{s}1'] = {'rotation': [-90, 0, 0]}
        B[f'hleg_{s}'] = {'rotation': [80, 0, 0]}
        B[f'hleg_{s}2'] = {'rotation': [40, 0, 0]}
    tail_fix = [18, 8, 3, 0, -2, -4, -5, -6, -6, -5, -4, -3]
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': [tail_fix[i], f'math.sin({LT}*300-{i * 30})*{0.5 + i * 0.3:.1f}', 0]}
    return {'loop': True, 'bones': B}


# ------------------------------------------------------------------ actions
def head_lunge(s, t0, dur, jaw=34, reach=18, drop=8, shake=False):
    """keyframes for one neck lunging forward with the mouth open"""
    t1, t2, t3 = t0 + 0.25, t0 + dur - 0.3, t0 + dur
    B = {}
    B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t0 + 0.18, [-10, 0, 0]), (t1 + 0.1, [reach, 0, 0]),
                                     (t2, [reach, 0, 0]), (t3, [0, 0, 0]))}
    B[f'neck_{s}2'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t1, [drop * 0.6, 0, 0]), (t2, [drop * 0.6, 0, 0]),
                                     (t3, [0, 0, 0]))}
    B[f'neck_{s}5'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t1, [-drop, 0, 0]), (t2, [-drop, 0, 0]),
                                     (t3, [0, 0, 0]))}
    B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t0 + 0.18, [-14, 0, 0]), (t1, [-6, 0, 0]),
                                    (t2, [-6, 0, 0]), (t3, [0, 0, 0]))}
    B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t0 + 0.2, [jaw, 0, 0]), (t2, [jaw, 0, 0]),
                                   (t3, [0, 0, 0]))}
    if shake:
        B[f'head_{s}']['rotation'] = {'post': B[f'head_{s}']['rotation']}  # placeholder (replaced below)
    return B


def merge(*dicts):
    out = {}
    for d in dicts:
        for b, ch in d.items():
            o = out.setdefault(b, {})
            for k, v in ch.items():
                if k in o:
                    raise ValueError('channel clash ' + b + k)
                o[k] = v
    return out


def breath(s):
    """held while the script keeps the action on; loops a fierce shake."""
    B = {}
    B[f'neck_{s}0'] = {'rotation': [f'20+math.sin({AT}*900)*1.2', 0, 0]}
    B[f'neck_{s}2'] = {'rotation': [6, 0, 0]}
    B[f'neck_{s}5'] = {'rotation': [-10, f'math.sin({AT}*700)*1.5', 0]}
    B[f'head_{s}'] = {'rotation': [f'-8+math.sin({AT}*1100)*1.5', f'math.sin({AT}*800)*2', 0]}
    B[f'jaw_{s}'] = {'rotation': [f'38+math.sin({AT}*1300)*3', 0, 0]}
    return {'loop': True, 'animation_length': 1.0, 'bones': B}


def tri_beam():
    B = {}
    for s, yaw, pitch in (('l', 3, 28), ('c', 0, 16), ('r', -3, 28)):
        B[f'neck_{s}0'] = {'rotation': [f'{pitch}+math.sin({AT}*900)*1.0', yaw, 0]}
        B[f'neck_{s}3'] = {'rotation': [4, yaw * 0.6, 0]}
        B[f'neck_{s}5'] = {'rotation': [-12, yaw * 0.4, 0]}
        B[f'head_{s}'] = {'rotation': [f'-10+math.sin({AT}*1100)*1.5', 0, 0]}
        B[f'jaw_{s}'] = {'rotation': [f'42+math.sin({AT}*1300)*3', 0, 0]}
    B['wing_l'] = {'rotation': [0, 0, -16]}
    B['wing_r'] = {'rotation': [0, 0, 16]}
    return {'loop': True, 'animation_length': 1.0, 'bones': B}


def roar(dur=3.2, order=(('l', 0.15), ('r', 0.55), ('c', 0.95)), wings=True):
    B = {}
    for s, t0 in order:
        big = s == 'c'
        oy = {'l': -18, 'c': 0, 'r': 18}[s]
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (t0, [-14, oy * 0.5, 0]), (t0 + 0.45, [-22 if big else -15, oy, 0]),
                                         (t0 + 0.8, [10, oy, 0]), (dur - 0.5, [8, oy * 0.7, 0]), (dur, [0, 0, 0]))}
        B[f'neck_{s}4'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.45, [-10, 0, 0]), (t0 + 0.8, [6, 0, 0]),
                                         (dur - 0.5, [6, 0, 0]), (dur, [0, 0, 0]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.45, [-26, 0, 0]),
                                        (t0 + 0.8, [-18 if big else -12, 0, 0]),
                                        (t0 + 1.4, [-16, 4, 0]), (t0 + 1.9, [-16, -4, 0]),
                                        (dur - 0.5, [-10, 0, 0]), (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.4, [8, 0, 0]), (t0 + 0.75, [46 if big else 42, 0, 0]),
                                       (dur - 0.6, [40, 0, 0]), (dur, [0, 0, 0]))}
    if wings:
        B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, 6, 8]), (1.3, [0, 9, 12]), (dur - 0.5, [0, 8, 10]),
                                     (dur, [0, 0, 0]))}
        B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, -6, -8]), (1.3, [0, -9, -12]), (dur - 0.5, [0, -8, -10]),
                                     (dur, [0, 0, 0]))}
    B['body'] = {'rotation': K((0, [0, 0, 0]), (0.9, [-6, 0, 0]), (dur - 0.4, [-4, 0, 0]), (dur, [0, 0, 0])),
                 'position': K((0, [0, 0, 0]), (0.9, [0, 2, 0]), (dur - 0.4, [0, 1.5, 0]), (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def phase_roar():
    """stage transition: rear up, wings flare, all heads scream."""
    dur = 4.0
    B = {}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.8, [-26, 0, 0]), (3.0, [-24, 0, 0]), (3.5, [4, 0, 0]), (dur, [0, 0, 0])),
                 'position': K((0, [0, 0, 0]), (0.8, [0, 10, 8]), (3.0, [0, 10, 8]), (3.5, [0, -1, 0]), (dur, [0, 0, 0]))}
    for s in 'lcr':
        oy = {'l': -16, 'c': 0, 'r': 16}[s]
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (0.8, [-8, oy * 0.5, 0]), (1.2, [-16, oy, 0]), (3.0, [-14, oy, 0]),
                                         (3.5, [16, oy * 0.3, 0]), (dur, [0, 0, 0]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (1.0, [-30, 0, 0]), (3.0, [-26, 0, 0]), (3.5, [-6, 0, 0]),
                                        (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.9, [10, 0, 0]), (1.2, [48, 0, 0]), (3.2, [44, 0, 0]),
                                       (dur, [0, 0, 0]))}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (1.0, [0, 6, 46]), (3.0, [0, 6, 42]), (dur, [0, 0, 0]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (1.0, [0, -6, -46]), (3.0, [0, -6, -42]), (dur, [0, 0, 0]))}
    B['wing_l_tip'] = {'rotation': K((0, [0, 0, 0]), (1.0, [0, 24, -70]), (3.0, [0, 24, -66]), (dur, [0, 0, 0]))}
    B['wing_r_tip'] = {'rotation': K((0, [0, 0, 0]), (1.0, [0, -24, 70]), (3.0, [0, -24, 66]), (dur, [0, 0, 0]))}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.8, [-40, 0, 0]), (3.0, [-38, 0, 0]), (3.5, [0, 0, 0]))}
        B[f'fleg_{s}1'] = {'rotation': K((0, [0, 0, 0]), (0.8, [-50, 0, 0]), (3.0, [-48, 0, 0]), (3.5, [0, 0, 0]))}
        B[f'hleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.8, [26, 0, 0]), (3.0, [24, 0, 0]), (3.5, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def bite():
    dur = 1.8
    B = {}
    for s, t0, reach, drop in (('l', 0.0, 34, 16), ('c', 0.35, 50, 10), ('r', 0.7, 42, 10)):
        B.update({k: v for k, v in head_lunge(s, t0, 0.9, jaw=40, reach=reach, drop=drop).items()})
    return {'loop': False, 'animation_length': dur, 'bones': B}


def spit():
    dur = 1.6
    B = {}
    for s, t0 in (('l', 0.0), ('c', 0.4), ('r', 0.8)):
        t1 = t0 + 0.15
        oy = {'l': -6, 'c': 0, 'r': 6}[s]
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t1, [-10, oy, 0]), (t1 + 0.12, [14, oy, 0]),
                                         (t1 + 0.6, [0, 0, 0]), (dur, [0, 0, 0]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t1, [-16, 0, 0]), (t1 + 0.12, [6, 0, 0]),
                                        (t1 + 0.6, [0, 0, 0]), (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0, [0, 0, 0]), (t1 + 0.1, [36, 0, 0]), (t1 + 0.35, [30, 0, 0]),
                                       (t1 + 0.6, [0, 0, 0]), (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def tail_sweep():
    dur = 1.8
    B = {}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.45, [0, -22, 0]), (1.0, [0, 30, 0]), (1.4, [0, 20, 0]), (dur, [0, 0, 0]))}
    for i in range(TN):
        a = 6 + i * 1.6
        B[f'tail{i}'] = {'rotation': K((0, [0, 0, 0]), (0.4 + i * 0.015, [0, a * 0.8, 0]), (0.95 + i * 0.03, [0, -a * 1.3, 0]),
                                       (1.45, [0, -a * 0.4, 0]), (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def stomp():
    dur = 1.6
    B = {}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-24, 0, 0]), (0.8, [6, 0, 0]), (1.0, [0, 0, 0]), (dur, [0, 0, 0])),
                 'position': K((0, [0, 0, 0]), (0.55, [0, 9, 7]), (0.8, [0, -2, 0]), (1.0, [0, 0, 0]), (dur, [0, 0, 0]))}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-46, 0, 0]), (0.8, [0, 0, 0]))}
        B[f'fleg_{s}1'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-30, 0, 0]), (0.8, [0, 0, 0]))}
        B[f'hleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.55, [24, 0, 0]), (0.8, [0, 0, 0]))}
    for s in 'lcr':
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.5, [20, 0, 0]), (0.85, [36, 0, 0]), (dur, [0, 0, 0]))}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.55, [0, 10, 26]), (0.85, [0, -6, -10]), (dur, [0, 0, 0]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.55, [0, -10, -26]), (0.85, [0, 6, 10]), (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def rift_lightning():
    """held while the script fires jagged rift lightning: the three heads fan out and whip
    independently (each mouth tracks its own target), jaws locked wide."""
    B = {}
    for s, yaw, ph in (('l', -14, 0), ('c', 0, 120), ('r', 14, 240)):
        B[f'neck_{s}0'] = {'rotation': [f'10+math.sin({AT}*360+{ph})*4', f'{yaw}+math.sin({AT}*180+{ph})*10', 0]}
        B[f'neck_{s}2'] = {'rotation': [f'-6+math.sin({AT}*360+{ph + 40})*3', f'{yaw * 0.4:.1f}', 0]}
        B[f'neck_{s}4'] = {'rotation': [-8, f'math.sin({AT}*180+{ph + 60})*6', 0]}
        B[f'head_{s}'] = {'rotation': [f'-6+math.sin({AT}*1300+{ph})*2.5', f'math.sin({AT}*1100+{ph})*3',
                                       f'math.sin({AT}*180+{ph})*12']}
        B[f'jaw_{s}'] = {'rotation': [f'46+math.sin({AT}*1500+{ph})*4', 0, 0]}
    B['wing_l'] = {'rotation': [0, 4, f'math.sin({AT}*720)*3']}
    B['wing_r'] = {'rotation': [0, -4, f'-math.sin({AT}*720)*3']}
    B['body'] = {'rotation': [f'-5+math.sin({AT}*1400)*0.6', 0, 0]}
    return {'loop': True, 'animation_length': 2.0, 'bones': B}


def sky_call():
    """the hydra rears up and screams at the sky: meteor storm / storm call / sky fall."""
    dur = 3.0
    B = {}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-20, 0, 0]), (2.4, [-22, 0, 0]), (dur, [0, 0, 0])),
                 'position': K((0, [0, 0, 0]), (0.6, [0, 7, 6]), (2.4, [0, 7, 6]), (dur, [0, 0, 0]))}
    for s, t0, yaw, up in (('l', 0.1, -16, -12), ('c', 0.25, 0, -26), ('r', 0.4, 16, -12)):
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.4, [up, yaw, 0]), (2.4, [up - 2, yaw, 0]), (dur, [0, 0, 0]))}
        B[f'neck_{s}3'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.5, [-10, yaw * 0.3, 0]), (2.4, [-10, yaw * 0.3, 0]), (dur, [0, 0, 0]))}
        B[f'neck_{s}5'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.5, [-14, 0, 0]), (2.4, [-14, 0, 0]), (dur, [0, 0, 0]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.5, [-36, 0, 0]), (1.4, [-34, 0, 6]), (2.0, [-34, 0, -6]),
                                        (2.4, [-34, 0, 0]), (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (t0 + 0.45, [10, 0, 0]), (t0 + 0.7, [50, 0, 0]), (2.4, [46, 0, 0]),
                                       (dur, [0, 0, 0]))}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, 8, 22]), (2.4, [0, 8, 20]), (dur, [0, 0, 0]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, -8, -22]), (2.4, [0, -8, -20]), (dur, [0, 0, 0]))}
    B['wing_l_tip'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, 16, -40]), (2.4, [0, 16, -36]), (dur, [0, 0, 0]))}
    B['wing_r_tip'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, -16, 40]), (2.4, [0, -16, 36]), (dur, [0, 0, 0]))}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-30, 0, 0]), (2.4, [-30, 0, 0]), (dur, [0, 0, 0]))}
        B[f'fleg_{s}1'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-40, 0, 0]), (2.4, [-40, 0, 0]), (dur, [0, 0, 0]))}
        B[f'hleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [20, 0, 0]), (2.4, [20, 0, 0]), (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def death():
    """8 s: agony on its hind legs, the heads thrash and fail one by one, the body crashes
    onto its side and the wings crumple."""
    dur = 8.0
    B = {}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.7, [-26, 0, 0]), (1.6, [-22, 8, 4]), (2.6, [-24, -8, -4]),
                               (3.6, [-12, 4, 6]), (4.4, [6, 0, 12]), (4.7, [2, 0, 16]), (5.0, [3, 0, 14]), (dur, [3, 0, 15])),
                 'position': K((0, [0, 0, 0]), (0.7, [0, 10, 6]), (2.6, [0, 9, 5]), (3.6, [0, 5, 2]), (4.4, [0, -12, 0]),
                               (4.7, [0, -15, 0]), (5.0, [0, -14, 0]), (dur, [0, -14.5, 0]))}
    # heads fail one after another: right, left, then the great center head last
    for s, fail, o in (('r', 2.2, 1), ('l', 3.0, -1), ('c', 5.6, 0)):
        y_thr = 7 if s == 'c' else 20 * o
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-24 if s == 'c' else -12, 12 * o, 0]), (1.2, [-14, y_thr, 0]), (1.8, [-18, y_thr * (0.8 if s != 'c' else 0.6), 0]),
                                         (fail, [-10, y_thr * 0.3, 0]), (fail + 0.8, [36, 10 * o, 0]),
                                         (fail + 1.0, [32, 10 * o, 0]), (dur, [40, 10 * o, 0]))}
        B[f'neck_{s}3'] = {'rotation': K((0, [0, 0, 0]), (fail, [0, 0, 0]), (fail + 0.8, [18, 0, 0]), (dur, [22, 0, 0]))}
        B[f'neck_{s}5'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-12, 0, 0]), (fail, [-10, 0, 0]), (fail + 0.8, [14, 0, 8]), (dur, [16, 0, 10]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [-34, 0, 0]), (1.3, [-24, 8, 6]), (1.9, [-26, -8, -6]),
                                        (fail, [-20, 0, 0]), (fail + 0.8, [10, 0, 18]), (dur, [12, 0, 24]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [48, 0, 0]), (fail, [44, 0, 0]),
                                       (fail + 0.6, [24, 0, 0]), (dur, [20, 0, 0]))}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, 10, 44]), (1.6, [0, 14, 30]), (2.6, [0, 10, 42]),
                                 (3.6, [0, 6, 30]), (4.5, [0, 0, 66]), (dur, [0, 0, 68]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, -10, -44]), (1.6, [0, -14, -30]), (2.6, [0, -10, -42]),
                                 (3.6, [0, -6, -30]), (4.5, [0, 0, -66]), (dur, [0, 0, -68]))}
    B['wing_l_tip'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, 20, -50]), (3.6, [0, 16, -40]), (4.5, [0, 30, -72]), (dur, [0, 30, -76]))}
    B['wing_r_tip'] = {'rotation': K((0, [0, 0, 0]), (0.8, [0, -20, 50]), (3.6, [0, -16, 40]), (4.5, [0, -30, 72]), (dur, [0, -30, 76]))}
    for s in 'lr':
        B[f'fleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.7, [-40, 0, 0]), (1.6, [-20, 0, 0]), (2.6, [-44, 0, 0]),
                                        (3.6, [-30, 0, 0]), (4.4, [-60, 0, 0]), (dur, [-62, 0, 0]))}
        B[f'fleg_{s}1'] = {'rotation': K((0, [0, 0, 0]), (0.7, [-50, 0, 0]), (3.6, [-40, 0, 0]), (4.4, [70, 0, 0]), (dur, [72, 0, 0]))}
        B[f'hleg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.7, [22, 0, 0]), (3.6, [18, 0, 0]), (4.4, [-40, 0, 0]), (dur, [-42, 0, 0]))}
        B[f'hleg_{s}1'] = {'rotation': K((0, [0, 0, 0]), (3.6, [0, 0, 0]), (4.4, [60, 0, 0]), (dur, [60, 0, 0]))}
    for i in range(TN):
        B[f'tail{i}'] = {'rotation': K((0, [0, 0, 0]), (1.0, [0, 8 + i, 0]), (2.0, [0, -8 - i, 0]), (3.0, [0, 6 + i, 0]),
                                       (4.4, [4 if i < 3 else 0, 6 + i, 0]), (5.6, [4 if i < 3 else 0, 3 + i * 0.6, 0]),
                                       (dur, [4 if i < 3 else 0, 3 + i * 0.6, 0]))}
    return {'loop': 'hold_on_last_frame', 'animation_length': dur, 'bones': B}


def void_beam():
    """held while the centre maw pours a sweeping void beam: the alpha neck braces low and forward,
    the side heads rear back and scream, wings locked wide as an anchor."""
    B = {}
    B['neck_c0'] = {'rotation': [f'16+math.sin({AT}*1400)*0.8', 0, 0]}
    B['neck_c2'] = {'rotation': [4, 0, 0]}
    B['neck_c5'] = {'rotation': [-12, 0, 0]}
    B['head_c'] = {'rotation': [f'-8+math.sin({AT}*1700)*1.2', f'math.sin({AT}*1200)*1.0', 0]}
    B['jaw_c'] = {'rotation': [f'46+math.sin({AT}*1900)*2', 0, 0]}
    for s, oy in (('l', -16), ('r', 16)):
        B[f'neck_{s}0'] = {'rotation': [-14, oy, 0]}
        B[f'neck_{s}3'] = {'rotation': [-6, oy * 0.3, 0]}
        B[f'head_{s}'] = {'rotation': [f'-26+math.sin({AT}*900+{oy * 4})*2', 0, 0]}
        B[f'jaw_{s}'] = {'rotation': [f'40+math.sin({AT}*1300+{oy * 5})*3', 0, 0]}
    B['wing_l'] = {'rotation': [0, 4, 10]}
    B['wing_r'] = {'rotation': [0, -4, -10]}
    B['body'] = {'rotation': [f'-4+math.sin({AT}*1600)*0.5', 0, 0]}
    return {'loop': True, 'animation_length': 1.0, 'bones': B}


def gust():
    """wing gust: wings haul up and back, then crack forward and down in one hammer stroke."""
    dur = 1.6
    B = {}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.45, [0, -8, -18]), (0.6, [0, -9, -20]), (0.78, [0, 15, 24]),
                                 (1.05, [0, 12, 18]), (dur, [0, 0, 0]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.45, [0, 8, 18]), (0.6, [0, 9, 20]), (0.78, [0, -15, -24]),
                                 (1.05, [0, -12, -18]), (dur, [0, 0, 0]))}
    B['wing_l_tip'] = {'rotation': K((0, [0, 0, 0]), (0.45, [0, -16, 12]), (0.78, [0, 14, -22]), (1.05, [0, 10, -16]),
                                     (dur, [0, 0, 0]))}
    B['wing_r_tip'] = {'rotation': K((0, [0, 0, 0]), (0.45, [0, 16, -12]), (0.78, [0, -14, 22]), (1.05, [0, -10, 16]),
                                     (dur, [0, 0, 0]))}
    B['root'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-12, 0, 0]), (0.8, [8, 0, 0]), (1.1, [4, 0, 0]), (dur, [0, 0, 0])),
                 'position': K((0, [0, 0, 0]), (0.55, [0, 4, 3]), (0.8, [0, -2, -2]), (dur, [0, 0, 0]))}
    for s in 'lcr':
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.55, [-16, 0, 0]), (0.8, [6, 0, 0]), (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.6, [12, 0, 0]), (0.8, [34, 0, 0]), (1.2, [20, 0, 0]),
                                       (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


def blink():
    """void blink: the hydra folds tight into itself (wings clamp over the back, heads tuck), vanishes
    through a rift and bursts open on the far side."""
    dur = 1.2
    B = {}
    B['wing_l'] = {'rotation': K((0, [0, 0, 0]), (0.3, [0, -16, -22]), (0.5, [0, -16, -24]), (0.62, [0, 6, 26]),
                                 (0.85, [0, 3, 14]), (dur, [0, 0, 0]))}
    B['wing_r'] = {'rotation': K((0, [0, 0, 0]), (0.3, [0, 16, 22]), (0.5, [0, 16, 24]), (0.62, [0, -6, -26]),
                                 (0.85, [0, -3, -14]), (dur, [0, 0, 0]))}
    B['wing_l_tip'] = {'rotation': K((0, [0, 0, 0]), (0.3, [0, -24, 30]), (0.5, [0, -24, 32]), (0.62, [0, 10, -24]),
                                     (dur, [0, 0, 0]))}
    B['wing_r_tip'] = {'rotation': K((0, [0, 0, 0]), (0.3, [0, 24, -30]), (0.5, [0, 24, -32]), (0.62, [0, -10, 24]),
                                     (dur, [0, 0, 0]))}
    B['root'] = {'position': K((0, [0, 0, 0]), (0.3, [0, -3, 0]), (0.5, [0, -3, 0]), (0.62, [0, 2, 0]), (dur, [0, 0, 0]))}
    for s, oy in (('l', -10), ('c', 0), ('r', 10)):
        B[f'neck_{s}0'] = {'rotation': K((0, [0, 0, 0]), (0.3, [18, -oy * 0.5, 0]), (0.5, [18, -oy * 0.5, 0]),
                                         (0.62, [-12, oy, 0]), (0.9, [-6, oy * 0.5, 0]), (dur, [0, 0, 0]))}
        B[f'head_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [14, 0, 0]), (0.5, [14, 0, 0]), (0.62, [-22, 0, 0]),
                                        (dur, [0, 0, 0]))}
        B[f'jaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.5, [0, 0, 0]), (0.62, [40, 0, 0]), (0.95, [26, 0, 0]),
                                       (dur, [0, 0, 0]))}
    return {'loop': False, 'animation_length': dur, 'bones': B}


ALL = {
    'base': base, 'fly': fly, 'hover': hover, 'ground': ground, 'walk': walk, 'dive': dive,
    'breath_l': lambda: breath('l'), 'breath_c': lambda: breath('c'), 'breath_r': lambda: breath('r'),
    'tri_beam': tri_beam, 'roar': roar, 'phase_roar': phase_roar, 'bite': bite, 'spit': spit,
    'tail_sweep': tail_sweep, 'stomp': stomp, 'death': death, 'glide': glide,
    'rift_lightning': rift_lightning, 'sky_call': sky_call,
    'void_beam': void_beam, 'gust': gust, 'blink': blink,
}
MODES = {'fly': 0, 'hover': 1, 'ground': 2, 'walk': 3, 'dive': 4, 'glide': 5}
ACTIONS = {'roar': 1, 'breath_l': 2, 'breath_c': 3, 'breath_r': 4, 'tri_beam': 5, 'bite': 6, 'tail_sweep': 7,
           'stomp': 8, 'spit': 9, 'phase_roar': 10, 'rift_lightning': 11, 'sky_call': 12,
           'void_beam': 13, 'gust': 14, 'blink': 15}


def build_all():
    return {k: f() for k, f in ALL.items()}
