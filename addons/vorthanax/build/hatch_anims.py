"""Animations for the boss hatchlings (Bedrock animation JSON as python dicts). Vanilla-style and rigid:
whole bones swing on linear keys or plain sine Molang - no catmullrom anywhere (several channels hold Molang).

Every pup has: base (always on: the big baby head shrinking to adult proportions as vorthanax:growth climbs,
breathing, a lazy tail), idle, walk, roar, bite and its ability; Cinderwake's pup also swims and the Wither
Lord's pup also flies (ridden: it tips forward, cape and wisp streaming back).
  pyrathrax  ability 'spit'   - the three necks rear back and lob magma (fires at FIRE['pyrathrax'])
  gorgauth   ability 'pound'  - rears up on its hind legs and slams both fists down
  cinderwake ability 'jet'    - neck out, jaws wide, a held water-jet
  skarnox    ability 'fission'- crouches as its crystals light up tail to shoulders, then spits a bolt
  witherlord ability 'skulls' - lifts its scepter, all three skulls rear back and spit soul skulls (FIRE)

ABILITY_LEN / FIRE (seconds) are shared with the script through hatch_data.js."""
AT = 'q.anim_time'
LT = 'q.life_time'
G = "q.property('vorthanax:growth')"

ABILITY = {'pyrathrax': 'spit', 'gorgauth': 'pound', 'cinderwake': 'jet', 'skarnox': 'fission', 'witherlord': 'skulls'}
ABILITY_LEN = {'pyrathrax': 1.2, 'gorgauth': 1.6, 'cinderwake': 2.0, 'skarnox': 2.0, 'witherlord': 1.4}
FIRE = {'pyrathrax': 0.55, 'gorgauth': 0.8, 'cinderwake': 0.35, 'skarnox': 1.25, 'witherlord': 0.6}
JET_END = 1.6          # cinderwake: the jet runs FIRE .. JET_END
CHARGE_END = 1.2       # skarnox: crystals light up 0 .. CHARGE_END
HEAD_BIG = {'pyrathrax': 0.22, 'gorgauth': 0.25, 'cinderwake': 0.3, 'skarnox': 0.25, 'witherlord': 0.2}   # extra head scale at growth 0
HEADS = {'pyrathrax': ['head_c', 'head_l', 'head_r'], 'gorgauth': ['head'], 'cinderwake': ['head'], 'skarnox': ['head'],
         'witherlord': ['head']}
FEET = {'pyrathrax': [f'leg_{s}{i}' for s in 'lr' for i in range(3)],
        'gorgauth': ['fore_l', 'fore_r', 'leg_l', 'leg_r'],
        'cinderwake': ['leg_fl', 'leg_fr', 'leg_hl', 'leg_hr'],
        'skarnox': ['foot_l', 'foot_r', 'shin_l', 'shin_r'],
        'witherlord': []}            # it floats: nothing may touch the ground
WALK_LEN = 1.0
SWIM_LEN = 1.2
FLY_LEN = 3.0
HOVER_LIFT = 1.5       # px the Wither Lord's pup floats at rest (its wisp's tip; the bob dips 0.6 below that)
FLY_LEAN = 25          # degrees the Wither Lord's pup tips forward while it carries a rider (the seat is set in that pose)


def K(*pairs):
    """linear keyframes: K((0, [x, y, z]), (0.5, [...]))"""
    return {f'{float(t):.4g}': v for t, v in pairs}


def S(f, ph=0, amp=1.0, t=AT):
    return f'math.sin({t}*{f}+{ph})*{amp}'


def loop(length, bones):
    return {"loop": True, "animation_length": length, "bones": bones}


def once(length, bones):
    return {"animation_length": length, "bones": bones}


# ------------------------------------------------------------------ shared
def base(key):
    b = {}
    k = HEAD_BIG[key]
    for h in HEADS[key]:
        b[h] = {'scale': f'1 + {k} * (1 - {G})'}
    if key == 'witherlord':         # it floats: the wisp's tip hangs 1.5 px above the ground
        b['hover'] = {'position': [0, HOVER_LIFT, 0]}
    return {"loop": True, "bones": b}


def idle(key):
    b = {}
    if key == 'pyrathrax':
        b['body'] = {'position': [0, S(90, 0, 0.25, LT), 0]}
        for i, h in enumerate('clr'):
            b[f'neck_{h}'] = {'rotation': [S(70, i * 80, 3, LT), S(40, i * 120, 5, LT), 0]}
            b[f'jaw_{h}'] = {'rotation': [f'math.max(0,math.sin({LT}*50+{i * 100}))*6', 0, 0]}
        b['tail'] = {'rotation': [0, S(60, 0, 8, LT), 0]}
    elif key == 'gorgauth':
        b['body'] = {'position': [0, S(80, 0, 0.3, LT), 0]}
        b['head'] = {'rotation': [S(80, 60, 2, LT), S(25, 0, 8, LT), 0]}
        b['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*40))*8', 0, 0]}
        b['tail0'] = {'rotation': [0, S(50, 0, 6, LT), 0]}
        b['tail1'] = {'rotation': [0, S(50, -50, 6, LT), 0]}
    elif key == 'cinderwake':
        b['body'] = {'position': [0, S(70, 0, 0.25, LT), 0]}
        b['neck'] = {'rotation': [S(70, 40, 3, LT), S(25, 0, 7, LT), 0]}
        b['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*45))*4', 0, 0]}
        for i in range(3):
            b[f'tail{i}'] = {'rotation': [0, S(55, -i * 40, 5 + i * 2, LT), 0]}
    elif key == 'skarnox':
        b['torso'] = {'rotation': [S(80, 0, 1.5, LT), 0, 0]}
        b['head'] = {'rotation': [S(80, 50, 3, LT), S(22, 0, 9, LT), 0]}
        b['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*40))*8', 0, 0]}
        for s, sx in (('l', 1), ('r', -1)):
            b[f'arm_{s}'] = {'rotation': [S(80, 30, 4, LT), 0, 0]}
        for i in range(3):
            b[f'tail{i}'] = {'rotation': [0, S(45, -i * 45, 4 + i * 2, LT), 0]}
    else:                           # witherlord: it bobs in the air, the wisp flickers, the side skulls chatter
        b['hover'] = {'position': [0, S(60, 0, 0.6, LT), 0], 'rotation': [S(45, 0, 1.5, LT), 0, S(35, 90, 1.5, LT)]}
        b['wisp'] = {'scale': [f'1+math.sin({LT}*900)*0.06', f'1+math.sin({LT}*700+40)*0.1', f'1+math.sin({LT}*800+90)*0.06']}
        b['head'] = {'rotation': [S(80, 50, 3, LT), S(25, 0, 7, LT), 0]}
        b['jaw'] = {'rotation': [f'math.max(0,math.sin({LT}*40))*6', 0, 0]}
        for s, ph in (('l', 0), ('r', 140)):
            b[f'sneck_{s}'] = {'rotation': [S(70, ph, 4, LT), 0, 0]}
            b[f'sjaw_{s}'] = {'rotation': [f'math.max(0,math.sin({LT}*55+{ph}))*14', 0, 0]}
            b[f'arm_{s}'] = {'rotation': [S(60, ph + 30, 4, LT), 0, 0]}
        b['cape'] = {'rotation': [f'3+math.sin({LT}*70)*3', 0, 0]}
    return loop(4.0, b)


def walk(key):
    w = 360 / WALK_LEN
    b = {}
    if key == 'pyrathrax':
        for s, sx in (('l', 1), ('r', -1)):
            for i in range(3):
                ph = 0 if (i % 2 == 0) == (s == 'l') else 180
                b[f'leg_{s}{i}'] = {'rotation': [S(w, ph, 14), 0, 0]}
        b['body'] = {'position': [0, f'math.abs(math.sin({AT}*{w}))*0.4', 0], 'rotation': [0, 0, S(w, 0, 2)]}
        for i, h in enumerate('clr'):
            b[f'neck_{h}'] = {'rotation': [S(2 * w, i * 60, 3), 0, 0]}
        b['tail'] = {'rotation': [0, S(w, 0, 10), 0]}
    elif key == 'gorgauth':
        for s, ph in (('l', 0), ('r', 180)):
            b[f'arm_{s}'] = {'rotation': [S(w, ph, 18), 0, 0]}
            b[f'fore_{s}'] = {'rotation': [S(w, ph, -18), 0, 0]}
            b[f'leg_{s}'] = {'rotation': [S(w, ph + 180, 20), 0, 0]}
        b['body'] = {'position': [0, f'math.abs(math.sin({AT}*{w}))*0.5', 0], 'rotation': [0, S(w, 0, 3), S(w, 0, 3)]}
        b['head'] = {'rotation': [S(2 * w, 0, 3), S(w, 180, 4), 0]}
        b['tail0'] = {'rotation': [0, S(w, 90, 8), 0]}
        b['tail1'] = {'rotation': [0, S(w, 40, 8), 0]}
    elif key == 'cinderwake':
        for f, s, ph in (('f', 'l', 0), ('h', 'r', 0), ('f', 'r', 180), ('h', 'l', 180)):
            b[f'leg_{f}{s}'] = {'rotation': [S(w, ph, 22), 0, 0]}
        b['body'] = {'rotation': [0, S(w, 0, 5), 0]}
        b['neck'] = {'rotation': [0, S(w, 180, 5), 0]}
        for i in range(3):
            b[f'tail{i}'] = {'rotation': [0, S(w, -40 - i * 40, 9), 0]}
    elif key == 'witherlord':       # it drifts: leaning in, cape and wisp trailing, arms swaying
        b['hover'] = {'rotation': [8, 0, S(w, 0, 2)], 'position': [0, f'1+math.sin({AT}*{2 * w})*0.4', 0]}
        b['head'] = {'rotation': [f'-6+math.sin({AT}*{2 * w})*2', S(w, 0, 3), 0]}
        b['wisp'] = {'rotation': [f'18+math.sin({AT}*{2 * w})*4', 0, 0]}
        b['cape'] = {'rotation': [f'14+math.sin({AT}*{2 * w})*4', 0, 0]}
        for s, ph in (('l', 0), ('r', 180)):
            b[f'arm_{s}'] = {'rotation': [S(w, ph, 8), 0, 0]}
            b[f'sneck_{s}'] = {'rotation': [S(w, ph + 90, 4), 0, 0]}
    else:
        for s, ph in (('l', 0), ('r', 180)):
            b[f'thigh_{s}'] = {'rotation': [S(w, ph, 24), 0, 0]}
            b[f'shin_{s}'] = {'rotation': [f'math.max(0,math.sin({AT}*{w}+{ph + 90}))*12', 0, 0]}
            b[f'foot_{s}'] = {'rotation': [f'-math.sin({AT}*{w}+{ph})*24-math.max(0,math.sin({AT}*{w}+{ph + 90}))*12', 0, 0]}
            b[f'arm_{s}'] = {'rotation': [S(w, ph + 180, 10), 0, 0]}
        b['pelvis'] = {'position': [0, f'math.abs(math.sin({AT}*{w}))*0.6', 0], 'rotation': [0, S(w, 0, 4), 0]}
        b['torso'] = {'rotation': [0, S(w, 180, 4), S(w, 0, 2)]}
        b['head'] = {'rotation': [S(2 * w, 30, 3), S(w, 0, 3), 0]}
        for i in range(3):
            b[f'tail{i}'] = {'rotation': [0, S(w, -60 - i * 40, 7), 0]}
    return loop(WALK_LEN, b)


def swim():
    """cinderwake only: flippers swept back and paddling, the tail sculling"""
    w = 360 / SWIM_LEN
    b = {}
    for f, s, sx, ph in (('f', 'l', 1, 0), ('f', 'r', -1, 0), ('h', 'l', 1, 180), ('h', 'r', -1, 180)):
        b[f'leg_{f}{s}'] = {'rotation': [f'60+math.sin({AT}*{w}+{ph})*14', 0, f'{sx * 10}+math.sin({AT}*{w}+{ph + 60})*{sx * 8}']}
    b['body'] = {'rotation': [0, 0, S(w, 0, 3)], 'position': [0, S(w, 90, 0.4), 0]}
    b['neck'] = {'rotation': [S(w, 90, 3), 0, 0]}
    for i in range(3):
        b[f'tail{i}'] = {'rotation': [0, S(w, -60 - i * 50, 10 + i * 3), 0]}
    return loop(SWIM_LEN, b)


def fly():
    """witherlord only, while it carries a rider: tipped forward FLY_LEAN degrees, the head up to see ahead, cape and
    wisp streaming back, arms swept back"""
    b = {'hover': {'rotation': [FLY_LEAN, 0, S(60, 0, 2, LT)], 'position': [0, S(60, 0, 0.5, LT), 0]},
         'head': {'rotation': [-12, S(40, 0, 3, LT), 0]},
         'cape': {'rotation': [f'40+math.sin({LT}*400)*6', 0, 0]},
         'wisp': {'rotation': [f'35+math.sin({LT}*500)*5', 0, 0],
                  'scale': [1, f'1.15+math.sin({LT}*700)*0.1', 1]}}
    for s, sx in (('l', 1), ('r', -1)):
        b[f'arm_{s}'] = {'rotation': [20, 0, -6 * sx]}
        b[f'sneck_{s}'] = {'rotation': [-10, 0, 0]}
    return loop(FLY_LEN, b)


def roar(key):
    b = {}
    if key == 'pyrathrax':
        for h, z in (('c', 0), ('l', 6), ('r', -6)):
            b[f'neck_{h}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [-10, 0, z]), (0.9, [-10, 0, z]), (1.2, [0, 0, 0]))}
            b[f'jaw_{h}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [32, 0, 0]), (0.9, [32, 0, 0]), (1.2, [0, 0, 0]))}
    elif key == 'witherlord':       # all three skulls shriek, the arms flung wide, the scepter raised
        b['head'] = {'rotation': K((0, [0, 0, 0]), (0.3, [-14, 0, 0]), (0.9, [-14, 0, 0]), (1.2, [0, 0, 0]))}
        b['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.3, [30, 0, 0]), (0.9, [30, 0, 0]), (1.2, [0, 0, 0]))}
        b['hover'] = {'position': K((0, [0, 0, 0]), (0.3, [0, 1.5, 0]), (0.9, [0, 1.5, 0]), (1.2, [0, 0, 0]))}
        for s, sx in (('l', 1), ('r', -1)):
            b[f'sneck_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [-12, 0, 0]), (0.9, [-12, 0, 0]), (1.2, [0, 0, 0]))}
            b[f'sjaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [30, 0, 0]), (0.9, [30, 0, 0]), (1.2, [0, 0, 0]))}
            b[f'arm_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.3, [-20, 0, -30 * sx]), (0.9, [-20, 0, -30 * sx]), (1.2, [0, 0, 0]))}
    else:
        hb = 'neck' if key == 'cinderwake' else 'head'
        up = {'gorgauth': -14, 'cinderwake': -14, 'skarnox': -10}[key]
        b[hb] = {'rotation': K((0, [0, 0, 0]), (0.3, [up, 0, 0]), (0.9, [up, 0, 0]), (1.2, [0, 0, 0]))}
        jo = 22 if key == 'cinderwake' else 32
        b['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.3, [jo, 0, 0]), (0.9, [jo, 0, 0]), (1.2, [0, 0, 0]))}
        if key == 'skarnox':
            b['torso'] = {'rotation': K((0, [0, 0, 0]), (0.3, [-8, 0, 0]), (0.9, [-8, 0, 0]), (1.2, [0, 0, 0]))}
    return once(1.2, b)


def bite(key):
    b = {}
    snap = K((0, [0, 0, 0]), (0.15, [24, 0, 0]), (0.3, [0, 0, 0]), (0.6, [0, 0, 0]))
    lunge = K((0, [0, 0, 0]), (0.15, [-8, 0, 0]), (0.3, [8 if key == 'cinderwake' else 12, 0, 0]), (0.6, [0, 0, 0]))
    if key == 'pyrathrax':
        b['neck_c'] = {'rotation': lunge}
        b['jaw_c'] = {'rotation': snap}
    elif key == 'witherlord':       # the big skull snaps, the little ones with it
        b['head'] = {'rotation': lunge}
        b['jaw'] = {'rotation': snap}
        for s in 'lr':
            b[f'sneck_{s}'] = {'rotation': lunge}
            b[f'sjaw_{s}'] = {'rotation': snap}
    else:
        b['neck' if key == 'cinderwake' else 'head'] = {'rotation': lunge}
        b['jaw'] = {'rotation': snap}
    return once(0.6, b)


# ------------------------------------------------------------------ abilities
def spit():
    """pyrathrax: necks rear back, then all three heads thrust and spit at 0.55 s"""
    b = {}
    for h, z, f in (('c', 0, 8), ('l', 8, 12), ('r', -8, 12)):
        b[f'neck_{h}'] = {'rotation': K((0, [0, 0, 0]), (0.35, [-10, 0, z]), (0.55, [f, 0, z]), (0.8, [f * 0.6, 0, z]),
                                        (1.2, [0, 0, 0]))}
        b[f'head_{h}'] = {'rotation': K((0, [0, 0, 0]), (0.35, [-8, 0, 0]), (0.55, [6, 0, 0]), (1.2, [0, 0, 0]))}
        b[f'jaw_{h}'] = {'rotation': K((0, [0, 0, 0]), (0.35, [10, 0, 0]), (0.5, [34, 0, 0]), (0.85, [34, 0, 0]),
                                       (1.2, [0, 0, 0]))}
    b['body'] = {'rotation': K((0, [0, 0, 0]), (0.35, [-3, 0, 0]), (0.55, [3, 0, 0]), (1.2, [0, 0, 0]))}
    return once(ABILITY_LEN['pyrathrax'], b)


def pound():
    """gorgauth: rears up on its hind legs (the body pivots on the hips), fists high - and slams down at 0.8 s"""
    R = -30
    b = {'body': {'rotation': K((0, [0, 0, 0]), (0.45, [R, 0, 0]), (0.65, [R, 0, 0]), (0.8, [4, 0, 0]),
                                (1.0, [4, 0, 0]), (1.6, [0, 0, 0])),
                  'position': K((0, [0, 0, 0]), (0.45, [0, 0.5, 0]), (0.65, [0, 0.8, 0]), (0.8, [0, -0.5, 0]),
                                (1.0, [0, -0.5, 0]), (1.6, [0, 0, 0]))}}
    for s in 'lr':
        b[f'arm_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.45, [-55, 0, 0]), (0.65, [-62, 0, 0]), (0.8, [-4, 0, 0]),
                                       (1.0, [-4, 0, 0]), (1.6, [0, 0, 0]))}
        b[f'fore_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.45, [-12, 0, 0]), (0.65, [-18, 0, 0]), (0.8, [0, 0, 0]),
                                        (1.6, [0, 0, 0]))}
        b[f'leg_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.45, [-R, 0, 0]), (0.65, [-R, 0, 0]), (0.8, [-4, 0, 0]),
                                       (1.0, [-4, 0, 0]), (1.6, [0, 0, 0]))}
    b['tail0'] = {'rotation': K((0, [0, 0, 0]), (0.45, [-R * 0.8, 0, 0]), (0.65, [-R * 0.8, 0, 0]), (0.8, [0, 0, 0]),
                                (1.6, [0, 0, 0]))}
    b['head'] = {'rotation': K((0, [0, 0, 0]), (0.45, [12, 0, 0]), (0.65, [12, 0, 0]), (0.8, [-6, 0, 0]),
                               (1.6, [0, 0, 0]))}
    b['jaw'] = {'rotation': K((0, [0, 0, 0]), (0.45, [24, 0, 0]), (0.65, [24, 0, 0]), (0.8, [4, 0, 0]), (1.6, [0, 0, 0]))}
    return once(ABILITY_LEN['gorgauth'], b)


def jet():
    """cinderwake: neck out, jaws wide for the jet (FIRE .. JET_END)"""
    b = {'neck': {'rotation': K((0, [0, 0, 0]), (0.3, [-6, 0, 0]), (0.4, [3, 0, 0]), (1.6, [3, 0, 0]), (2.0, [0, 0, 0]))},
         'jaw': {'rotation': K((0, [0, 0, 0]), (0.3, [24, 0, 0]), (1.6, [24, 0, 0]), (2.0, [0, 0, 0]))},
         'head': {'rotation': K((0, [0, 0, 0]), (0.3, [-8, 0, 0]), (1.6, [-8, 0, 0]), (2.0, [0, 0, 0]))},
         'body': {'position': K((0, [0, 0, 0]), (0.4, [0, 0, 0.6]), (1.6, [0, 0, 0.6]), (2.0, [0, 0, 0]))}}
    return once(ABILITY_LEN['cinderwake'], b)


def fission():
    """skarnox: crouches, tail up, as the crystals light (0 .. CHARGE_END); thrusts and spits at 1.25 s"""
    b = {'torso': {'rotation': K((0, [0, 0, 0]), (0.4, [-8, 0, 0]), (1.2, [-10, 0, 0]), (1.3, [12, 0, 0]),
                                 (1.7, [12, 0, 0]), (2.0, [0, 0, 0]))},
         'head': {'rotation': K((0, [0, 0, 0]), (0.4, [-10, 0, 0]), (1.2, [-12, 0, 0]), (1.3, [14, 0, 0]),
                                (1.7, [14, 0, 0]), (2.0, [0, 0, 0]))},
         'jaw': {'rotation': K((0, [0, 0, 0]), (1.0, [8, 0, 0]), (1.25, [26, 0, 0]), (1.7, [26, 0, 0]), (2.0, [0, 0, 0]))},
         'tail0': {'rotation': K((0, [0, 0, 0]), (0.6, [10, 0, 0]), (1.2, [12, 0, 0]), (1.3, [0, 0, 0]), (2.0, [0, 0, 0]))},
         'tail1': {'rotation': K((0, [0, 0, 0]), (0.6, [8, 0, 0]), (1.2, [10, 0, 0]), (1.3, [0, 0, 0]), (2.0, [0, 0, 0]))}}
    for s in 'lr':
        b[f'arm_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.4, [-10, 0, 0]), (1.2, [-12, 0, 0]), (1.3, [10, 0, 0]),
                                       (2.0, [0, 0, 0]))}
    return once(ABILITY_LEN['skarnox'], b)


def skulls():
    """witherlord: lifts its scepter upright before it (the hand keeps it level), all three skulls rear back - and at
    FIRE they thrust forward, jaws wide, and the scepter tips toward the foe: three soul skulls fly"""
    L = ABILITY_LEN['witherlord']
    b = {'head': {'rotation': K((0, [0, 0, 0]), (0.4, [-10, 0, 0]), (0.6, [8, 0, 0]), (0.9, [8, 0, 0]), (L, [0, 0, 0]))},
         'jaw': {'rotation': K((0, [0, 0, 0]), (0.45, [6, 0, 0]), (0.6, [28, 0, 0]), (0.9, [28, 0, 0]), (L, [0, 0, 0]))},
         'hover': {'position': K((0, [0, 0, 0]), (0.4, [0, 1, 0]), (0.6, [0, 0.6, 0.6]), (0.9, [0, 0.6, 0.3]), (L, [0, 0, 0]))},
         'arm_r': {'rotation': K((0, [0, 0, 0]), (0.4, [-60, 0, 6]), (0.6, [-66, 0, 6]), (0.9, [-60, 0, 6]), (L, [0, 0, 0]))},
         'hand_r': {'rotation': K((0, [0, 0, 0]), (0.4, [60, 0, 0]), (0.6, [96, 0, 0]), (0.9, [80, 0, 0]), (L, [0, 0, 0]))},
         'arm_l': {'rotation': K((0, [0, 0, 0]), (0.4, [-30, 0, -10]), (0.6, [-48, 0, -10]), (0.9, [-44, 0, -10]), (L, [0, 0, 0]))}}
    for s in 'lr':
        b[f'sneck_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.4, [-14, 0, 0]), (0.6, [10, 0, 0]), (0.9, [10, 0, 0]), (L, [0, 0, 0]))}
        b[f'sjaw_{s}'] = {'rotation': K((0, [0, 0, 0]), (0.45, [6, 0, 0]), (0.6, [30, 0, 0]), (0.9, [30, 0, 0]), (L, [0, 0, 0]))}
    return once(L, b)


ABIL = {'pyrathrax': spit, 'gorgauth': pound, 'cinderwake': jet, 'skarnox': fission, 'witherlord': skulls}


def build_all(key, M=None):
    A = {'base': base(key), 'idle': idle(key), 'walk': walk(key), 'roar': roar(key), 'bite': bite(key),
         'ability': ABIL[key]()}
    if key == 'cinderwake':
        A['swim'] = swim()
    if key == 'witherlord':
        A['fly'] = fly()
    return A


MODES = {'idle': 0, 'walk': 1, 'swim': 2, 'fly': 3}
ACTIONS = {'roar': 1, 'ability': 2, 'bite': 3}

# hatch_look pose sheets: (anim, t, growth, charge, props)
SHEET = {k: [('idle', 0.0, 0.0, 0, None), ('idle', 0.0, 0.35, 0, None), ('idle', 1.0, 1.0, 0, None),
             ('walk', 0.25, 1.0, 0, None), ('walk', 0.75, 1.0, 0, None), ('roar', 0.6, 1.0, 0, None),
             ('bite', 0.15, 1.0, 0, None), ('bite', 0.3, 1.0, 0, None)] +
         [('ability', t, 1.0, (min(6, int(t / CHARGE_END * 6) + 1) if k == 'skarnox' and t <= CHARGE_END else
                                 (7 if k == 'skarnox' and t < 1.7 else 0)), None)
          for t in (0.3, 0.5, 0.7, 0.85, 1.0, 1.3, 1.5, 1.8)] +
         ([('swim', 0.0, 1.0, 0, None), ('swim', 0.6, 1.0, 0, None)] if k == 'cinderwake' else []) +
         ([('fly', 0.0, 1.0, 0, None), ('fly', 1.5, 1.0, 0, None)] if k == 'witherlord' else [])
         for k in ABILITY}
TESTS = {k: [('roar', 1.2), ('bite', 0.6), ('ability', ABILITY_LEN[k])] for k in ABILITY}
