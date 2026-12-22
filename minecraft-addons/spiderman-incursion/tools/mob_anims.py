"""Animations for every humanoid mob (bosses, villains, henchmen, Doombots), with elbows and knees.

Each state is driven by the spidey:anim property. Client scripts ramp a blend weight per state (see
blend_vars), so a mob flows from its walk into a slash and back instead of snapping between poses.

Bedrock conventions: arm x < 0 swings forward and up; rightArm z > 0 and leftArm z < 0 move outward;
leg x < 0 swings forward; a forearm folds with x < 0 and a shin with x > 0; body x > 0 leans forward.
"""
import json

P = "q.property('spidey:anim')"
T = 'q.life_time'
AT = 'q.anim_time'
PH = 'q.modified_distance_moved * 38.17'
SP = 'math.min(q.modified_move_speed * 1.5, 1.0)'

# state number -> animation name
STATES = {1: 'leap', 2: 'roar', 3: 'aim', 4: 'stunned', 5: 'slam', 6: 'guard', 7: 'taunt', 9: 'slash', 10: 'uppercut',
          11: 'lunge', 12: 'spin', 13: 'throw', 14: 'guns', 15: 'dance', 16: 'cast', 17: 'regal', 18: 'levitate',
          19: 'beam', 20: 'kneel', 21: 'hammer', 22: 'kick', 23: 'crush', 24: 'point'}
MAX_STATE = max(STATES)
TIMED = {2, 5, 9, 10, 12, 13, 14, 15, 16, 21, 22, 23, 24}  # states whose pose moves through time
SHORT = {'root': 'root', 'body': 'body', 'head': 'head', 'ra': 'rightArm', 'la': 'leftArm', 'rf': 'rightForearm', 'lf': 'leftForearm',
         'rl': 'rightLeg', 'll': 'leftLeg', 'rs': 'rightShin', 'ls': 'leftShin'}


def blend_vars(states=STATES, speed=7.0):
    """pre_animation statements: v.w<n> ramps 0..1 for each state, v.w0 is what is left for idle and walk."""
    out = [f'v.bk = q.delta_time * {speed};']
    for n in states:
        out.append(f'v.w{n} = {P} == {n} ? math.min((v.w{n} ?? 0.0) + v.bk, 1.0) : math.max((v.w{n} ?? 0.0) - v.bk, 0.0);')
    out.append(f'v.w0 = {P} == 0 ? math.min((v.w0 ?? 1.0) + v.bk, 1.0) : math.max((v.w0 ?? 1.0) - v.bk, 0.0);')
    # one clock per timed state, restarted every time the state begins (an animation that is merely blended
    # out does not reliably start over in the game, so the poses read these instead of q.anim_time)
    for n in states:
        if n in TIMED:
            out.append(f'v.s{n} = ({P} == {n} && (v.pp ?? 0) != {n}) ? 0.0 : (v.s{n} ?? 0.0) + q.delta_time;')
    out.append(f'v.pp = {P};')
    return out


def kf(*keys, t=AT):
    """A smooth curve through (time, value) keys as one Molang expression."""
    out = f'{keys[0][1]}'
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if v0 == v1:
            continue
        out += f' + {round(v1 - v0, 3)} * (0.5 - 0.5 * math.cos(180.0 * math.clamp(({t} - {t0}) / {round(t1 - t0, 3)}, 0.0, 1.0)))'
    return out.replace('+ -', '- ')


def sway(amp, speed, phase=0, base=0):
    return f'{base} + math.sin({T} * {speed} + {phase}) * {amp}'


def make(bones, loop=True, length=None):
    b = {}
    for k, v in bones.items():
        name = SHORT.get(k, k)
        if isinstance(v, dict):
            b[name] = v
        else:
            b[name] = {'rotation': list(v)}
    a = {'loop': loop, 'bones': b}
    if length:
        a['animation_length'] = length
    return a


def build():
    A = {}

    def add(name, bones, **kw):
        A['animation.spidey.' + name] = make(bones, **kw)

    add('humanoid.look', {'head': ['q.target_x_rotation', 'q.target_y_rotation', 0]})
    # ---- the base: a relaxed stance that breathes, and a walk with knees and swinging elbows
    add('humanoid.idle', {
        'body': [sway(1.0, 95), 0, sway(0.8, 47, 30)],
        'ra': [sway(2.5, 95, 40, 2), 0, sway(1.5, 60, 0, 6)], 'la': [sway(2.5, 95, 0, 2), 0, sway(1.5, 60, 90, -6)],
        'rf': [sway(3, 95, 60, -17), 0, 0], 'lf': [sway(3, 95, 20, -17), 0, 0],
        'rl': [0, 4, 2.5], 'll': [0, -4, -2.5], 'rs': [2, 0, 0], 'ls': [2, 0, 0],
    })
    # a fighting stance on top of idle: knees bent, fists up
    add('humanoid.stance', {
        'root': {'position': [0, -0.7, 0], 'rotation': [0, 12, 0]},
        'body': [7, sway(2, 70), 0], 'head': [-6, -12, 0],
        'ra': [-34, 0, 8], 'la': [-46, 14, -6], 'rf': [-62, 0, 0], 'lf': [-58, 0, 0],
        'rl': [14, 0, 4], 'll': [-22, 0, -4], 'rs': [20, 0, 0], 'ls': [24, 0, 0],
    })
    add('humanoid.walk', {
        'root': {'position': [0, f'-math.abs(math.cos({PH})) * 0.9 * {SP}', 0]},
        'body': [f'5 * {SP}', f'-math.cos({PH}) * 6 * {SP}', f'math.sin({PH}) * 1.5 * {SP}'],
        'ra': [f'-math.cos({PH}) * 34 * {SP}', 0, 0], 'la': [f'math.cos({PH}) * 34 * {SP}', 0, 0],
        'rf': [f'-(14 + math.max(math.cos({PH}), 0.0) * 26) * {SP}', 0, 0],
        'lf': [f'-(14 + math.max(-math.cos({PH}), 0.0) * 26) * {SP}', 0, 0],
        'rl': [f'math.cos({PH}) * 40 * {SP}', 0, 0], 'll': [f'-math.cos({PH}) * 40 * {SP}', 0, 0],
        'rs': [f'(6 + math.max(math.sin({PH}), 0.0) * 52) * {SP}', 0, 0],
        'ls': [f'(6 + math.max(-math.sin({PH}), 0.0) * 52) * {SP}', 0, 0],
    })
    # always on: a flinch when hit and a lean into a run
    hurt = 'math.clamp(q.hurt_time / 6.0, 0.0, 1.0)'
    add('humanoid.life', {
        'root': [f'-9 * {hurt}', 0, f'math.sin({T} * 2200) * 2.5 * {hurt}'],
        'body': [f'-8 * {hurt} + math.clamp(q.modified_move_speed - 0.45, 0.0, 0.5) * 26', 0, 0],
        'head': [f'-10 * {hurt} - math.clamp(q.modified_move_speed - 0.45, 0.0, 0.5) * 18', 0, 0],
        'rf': [f'-22 * {hurt}', 0, 0], 'lf': [f'-22 * {hurt}', 0, 0],
    })
    # ---- melee: the elbow is cocked first and straightens on impact
    a = 'variable.attack_time'
    s1 = f'math.sin({a} * 180)'
    turn = f'math.sin(math.sqrt({a}) * 360)'
    add('humanoid.attack', {
        'body': [f'{s1} * 9', f'{turn} * 18', 0],
        'ra': [f'{s1} * -92', f'{s1} * -8', 0], 'rf': [f'math.max(math.sin({a} * 360), 0.0) * -70 + {s1} * 14', 0, 0],
        'la': [f'{s1} * -14', 0, f'{s1} * -8'], 'lf': [f'{s1} * -40', 0, 0],
        'rl': [f'{s1} * 10', 0, 0], 'll': [f'{s1} * -16', 0, 0], 'ls': [f'{s1} * 12', 0, 0],
    })
    add('humanoid.dual_attack', {
        'body': [f'{s1} * 13', f'{turn} * 22', 0],
        'ra': [f'{s1} * -105', f'{turn} * -26', f'{s1} * 10'], 'rf': [f'math.max(math.sin({a} * 360), 0.0) * -80 + {s1} * 12', 0, 0],
        'la': [f'math.sin(math.pow({a}, 0.6) * 180) * -95', f'{turn} * -22', f'{s1} * -10'], 'lf': [f'math.max(-math.sin({a} * 360), 0.0) * -70', 0, 0],
        'rl': [f'{s1} * 12', 0, 0], 'll': [f'{s1} * -20', 0, 0], 'ls': [f'{s1} * 18', 0, 0],
    })
    # ---- states
    add('humanoid.leap', {
        'body': [22, 0, 0], 'head': [-16, 0, 0],
        'ra': [-138, 0, 22], 'la': [-138, 0, -22], 'rf': [-48, 0, 0], 'lf': [-48, 0, 0],
        'rl': [-52, 0, 4], 'll': [18, 0, -4], 'rs': [78, 0, 0], 'ls': [52, 0, 0],
    })
    add('humanoid.roar', {
        'root': {'position': [0, -1.2, 0]},
        'body': [f'{kf((0, 12), (0.25, -20))} + math.sin({T} * 1500) * 1.6', 0, 0],
        'head': [f'{kf((0, 18), (0.25, -30))}', f'math.sin({T} * 1300) * 5', 0],
        'ra': [f'{kf((0, -60), (0.25, -8))}', 0, f'{kf((0, 10), (0.25, 58))}'], 'la': [f'{kf((0, -60), (0.25, -8))}', 0, f'{kf((0, -10), (0.25, -58))}'],
        'rf': [f'{kf((0, -100), (0.25, -52))}', 0, 0], 'lf': [f'{kf((0, -100), (0.25, -52))}', 0, 0],
        'rl': [10, 0, 12], 'll': [-14, 0, -12], 'rs': [22, 0, 0], 'ls': [26, 0, 0],
    })
    add('humanoid.aim', {
        'body': [4, 10, 0],
        'ra': ['q.target_x_rotation - 88', 'q.target_y_rotation - 12', 0], 'rf': [-4, 0, 0],
        'la': ['q.target_x_rotation - 70', 'q.target_y_rotation + 34', 0], 'lf': [-26, 0, 0],
        'rl': [12, 0, 4], 'll': [-16, 0, -4], 'ls': [16, 0, 0],
    })
    add('humanoid.stunned', {
        'root': {'position': [0, -2.2, 0]},
        'body': [sway(4, 120, 0, 24), 0, sway(6, 170)], 'head': [22, sway(20, 330), sway(9, 270)],
        'ra': [sway(6, 150, 0, -14), 0, 8], 'la': [sway(6, 150, 90, -14), 0, -8], 'rf': [-16, 0, 0], 'lf': [-16, 0, 0],
        'rl': [-26, 0, 6], 'll': [-18, 0, -6], 'rs': [46, 0, 0], 'ls': [36, 0, 0],
    })
    add('humanoid.slam', {
        'root': {'position': [0, kf((0, 0), (0.28, 1.5), (0.46, -3)), 0]},
        'body': [kf((0, 0), (0.28, -22), (0.46, 48)), 0, 0], 'head': [kf((0, 0), (0.28, 12), (0.46, -26)), 0, 0],
        'ra': [kf((0, -20), (0.28, -168), (0.46, -62)), 0, 6], 'la': [kf((0, -20), (0.28, -168), (0.46, -62)), 0, -6],
        'rf': [kf((0, -20), (0.28, -58), (0.46, -6)), 0, 0], 'lf': [kf((0, -20), (0.28, -58), (0.46, -6)), 0, 0],
        'rl': [kf((0, 0), (0.46, -44)), 0, 7], 'll': [kf((0, 0), (0.46, 20)), 0, -7],
        'rs': [kf((0, 0), (0.46, 58)), 0, 0], 'ls': [kf((0, 0), (0.46, 34)), 0, 0],
    }, loop='hold_on_last_frame', length=1.0)
    add('humanoid.guard', {
        'root': {'position': [0, -1.4, 0]}, 'body': [14, 0, 0], 'head': [-8, 0, 0],
        'ra': [-62, -30, 0], 'la': [-62, 30, 0], 'rf': [-88, 0, 0], 'lf': [-88, 0, 0],
        'rl': [12, 0, 6], 'll': [-26, 0, -6], 'rs': [28, 0, 0], 'ls': [38, 0, 0],
    })
    add('humanoid.taunt', {
        'body': [-6, 0, sway(5, 360)], 'head': [-6, 0, sway(9, 360)],
        'ra': [-78, -20, 0], 'rf': [f'-36 - math.max(0, math.sin({T} * 720)) * 60', 0, 0],
        'la': [4, 0, -30], 'lf': [-78, 0, 0], 'rl': [4, 0, 8], 'll': [-6, 0, -6], 'ls': [10, 0, 0],
    })
    q = f'({AT} * 900)'  # one full left-right pair every 0.4 s
    add('humanoid.slash', {
        'root': {'position': [0, -1.2, 0]},
        'body': [16, f'math.sin({q}) * 34', 0], 'head': [-10, f'-math.sin({q}) * 24', 0],
        'ra': [f'-78 + math.sin({q}) * 58', f'math.cos({q}) * 34', 14], 'rf': [f'-46 + math.sin({q}) * 40', 0, 0],
        'la': [f'-78 - math.sin({q}) * 58', f'math.cos({q}) * 34', -14], 'lf': [f'-46 - math.sin({q}) * 40', 0, 0],
        'rl': [f'-6 + math.sin({q}) * 26', 0, 5], 'll': [f'-6 - math.sin({q}) * 26', 0, -5], 'rs': [30, 0, 0], 'ls': [30, 0, 0],
    }, length=0.4)
    add('humanoid.uppercut', {
        'root': {'position': [0, kf((0, -4), (0.18, 2)), 0]},
        'body': [kf((0, 34), (0.2, -20)), kf((0, -24), (0.2, 18)), 0], 'head': [kf((0, -20), (0.2, -10)), 0, 0],
        'ra': [kf((0, 26), (0.18, -172)), 0, 8], 'rf': [kf((0, -80), (0.18, -28)), 0, 0],
        'la': [-26, 0, -14], 'lf': [-84, 0, 0], 'rl': [kf((0, -40), (0.2, 16)), 0, 0], 'rs': [kf((0, 70), (0.2, 8)), 0, 0],
        'll': [kf((0, -30), (0.2, -34)), 0, 0], 'ls': [kf((0, 54), (0.2, 62)), 0, 0],
    }, loop='hold_on_last_frame', length=0.5)
    add('humanoid.lunge', {
        'root': {'rotation': [34, 0, 0], 'position': [0, -3, 0]}, 'head': [-30, 0, 0],
        'ra': [-104, -14, 6], 'la': [-88, 14, -6], 'rf': [-10, 0, 0], 'lf': [-24, 0, 0],
        'rl': [34, 0, 0], 'll': [-58, 0, 0], 'rs': [22, 0, 0], 'ls': [44, 0, 0],
    })
    add('humanoid.spin', {
        'root': {'rotation': [8, f'{AT} * 1200', 0], 'position': [0, -1, 0]},
        'ra': [-14, 0, 84], 'la': [-14, 0, -84], 'rf': [-16, 0, 0], 'lf': [-16, 0, 0],
        'rl': [-10, 0, 10], 'll': [10, 0, -10], 'rs': [26, 0, 0], 'ls': [26, 0, 0],
    }, length=0.6)
    add('humanoid.throw', {
        'body': [kf((0, -10), (0.2, -16), (0.36, 24)), kf((0, 0), (0.2, -38), (0.36, 26)), 0],
        'ra': [kf((0, -40), (0.2, -196), (0.36, -58)), 0, 8], 'rf': [kf((0, -30), (0.2, -84), (0.36, -8)), 0, 0],
        'la': [kf((0, -20), (0.2, -72), (0.36, 14)), 0, -10], 'lf': [-24, 0, 0],
        'rl': [kf((0, 0), (0.2, 16), (0.36, 24)), 0, 0], 'll': [kf((0, 0), (0.2, -34), (0.36, -28)), 0, 0], 'ls': [kf((0, 0), (0.2, 34), (0.36, 20)), 0, 0],
    }, loop='hold_on_last_frame', length=0.7)
    rec = f'math.max(0, math.sin({AT} * 1200))'
    rec2 = f'math.max(0, -math.sin({AT} * 1200))'
    add('humanoid.guns', {
        'root': {'position': [0, -1, 0]}, 'body': [4, f'math.sin({AT} * 300) * 9', 0],
        'ra': [f'q.target_x_rotation - 86 - {rec} * 10', 'q.target_y_rotation - 8', 0], 'rf': [f'-4 - {rec} * 24', 0, 0],
        'la': [f'q.target_x_rotation - 86 - {rec2} * 10', 'q.target_y_rotation + 8', 0], 'lf': [f'-4 - {rec2} * 24', 0, 0],
        'rl': [14, 0, 6], 'll': [-18, 0, -6], 'rs': [16, 0, 0], 'ls': [26, 0, 0],
    }, length=1.2)
    dn = f'math.sin({AT} * 540)'
    add('humanoid.dance', {
        'root': {'position': [0, f'math.abs({dn}) * 1.6 - 1', 0]},
        'body': [0, f'math.sin({AT} * 270) * 22', f'{dn} * 9'], 'head': [0, 0, f'-{dn} * 12'],
        'ra': [f'-120 + {dn} * 26', 0, 14], 'la': [f'-120 - {dn} * 26', 0, -14], 'rf': [f'-70 - {dn} * 34', 0, 0], 'lf': [f'-70 + {dn} * 34', 0, 0],
        'rl': [f'math.max(0, {dn}) * -48', 0, 5], 'll': [f'math.max(0, -{dn}) * -48', 0, -5], 'rs': [f'8 + math.max(0, {dn}) * 62', 0, 0], 'ls': [f'8 + math.max(0, -{dn}) * 62', 0, 0],
    }, length=2.0)
    # ---- 3.0 states (Doom, his witches, Doombots, the Thunder Guard and the barons)
    add('humanoid.cast', {
        'body': [kf((0, 0), (0.3, -8)), kf((0, 0), (0.3, -12)), 0],
        'ra': [f'{kf((0, 0), (0.3, -128))} + math.sin({T} * 500) * 2', 0, kf((0, 0), (0.3, 22))], 'rf': [kf((0, -10), (0.3, -34)), 0, 0],
        'la': [kf((0, 0), (0.3, -24)), 0, kf((0, 0), (0.3, -34))], 'lf': [kf((0, -10), (0.3, -52)), 0, 0],
        'rl': [8, 0, 4], 'll': [-10, 0, -4], 'ls': [12, 0, 0],
    }, loop='hold_on_last_frame', length=1.0)
    add('humanoid.regal', {  # one arm across the chest, the other behind the back, chin up
        'body': [sway(0.8, 80, 0, -3), 0, 0], 'head': [-7, 0, 0],
        'ra': [-38, -26, 0], 'rf': [-84, 0, 0], 'la': [18, 0, -10], 'lf': [-38, 0, 0],
        'rl': [2, 5, 3], 'll': [-2, -5, -3],
    })
    add('humanoid.levitate', {
        'root': {'position': [0, sway(1.2, 110), 0]}, 'body': [-6, 0, 0], 'head': [6, 0, 0],
        'ra': [sway(3, 90, 0, -14), 0, 44], 'la': [sway(3, 90, 60, -14), 0, -44], 'rf': [-34, 0, 0], 'lf': [-34, 0, 0],
        'rl': [8, 0, 2], 'll': [-12, 0, -2], 'rs': [22, 0, 0], 'ls': [38, 0, 0],
    })
    jit = f'math.sin({T} * 2600) * 1.4'
    add('humanoid.beam', {
        'root': {'position': [0, -1.4, 0]}, 'body': [f'14 + {jit}', 0, 0], 'head': [-8, 0, 0],
        'ra': [f'q.target_x_rotation - 98 + {jit}', 'q.target_y_rotation - 10', 0], 'rf': [6, 0, 0],
        'la': [f'q.target_x_rotation - 98 - {jit}', 'q.target_y_rotation + 10', 0], 'lf': [6, 0, 0],
        'rl': [26, 0, 6], 'll': [-30, 0, -6], 'rs': [10, 0, 0], 'ls': [42, 0, 0],
    })
    add('humanoid.kneel', {
        'root': {'position': [0, -5.4, 0]}, 'body': [sway(1.6, 130, 0, 28), 0, 0], 'head': [16, 0, 0],
        'ra': [-32, 0, 6], 'rf': [-22, 0, 0], 'la': [-52, 12, 0], 'lf': [-56, 0, 0],
        'rl': [8, 0, 3], 'rs': [84, 0, 0], 'll': [-88, 0, -4], 'ls': [88, 0, 0],
    })
    add('humanoid.hammer', {  # a two-handed swing from over the shoulder
        'root': {'position': [0, kf((0, 0), (0.3, 1), (0.5, -2.4)), 0]},
        'body': [kf((0, 0), (0.3, -18), (0.5, 38)), kf((0, 0), (0.3, -30), (0.5, 26)), 0], 'head': [kf((0, 0), (0.5, -18)), 0, 0],
        'ra': [kf((0, -40), (0.3, -178), (0.5, -58)), -10, 10], 'rf': [kf((0, -30), (0.3, -70), (0.5, -4)), 0, 0],
        'la': [kf((0, -40), (0.3, -150), (0.5, -64)), 26, 0], 'lf': [kf((0, -40), (0.3, -80), (0.5, -18)), 0, 0],
        'rl': [kf((0, 0), (0.5, 20)), 0, 6], 'll': [kf((0, 0), (0.5, -40)), 0, -6], 'ls': [kf((0, 0), (0.5, 44)), 0, 0],
    }, loop='hold_on_last_frame', length=0.9)
    add('humanoid.kick', {
        'root': {'position': [0, -0.6, 0]}, 'body': [kf((0, 6), (0.16, -26)), kf((0, 0), (0.16, -20)), 0],
        'rl': [kf((0, 24), (0.1, -70), (0.2, -104)), 0, 6], 'rs': [kf((0, 40), (0.1, 96), (0.2, 4)), 0, 0],
        'll': [6, 0, -4], 'ls': [14, 0, 0], 'ra': [18, 0, 26], 'rf': [-60, 0, 0], 'la': [-58, 16, -10], 'lf': [-66, 0, 0],
    }, loop='hold_on_last_frame', length=0.5)
    add('humanoid.crush', {  # a raised fist closing: Doom pulling you in
        'body': [-4, -16, 0], 'head': [-4, 8, 0],
        'ra': [f'-108 + {jit}', 14, 6], 'rf': [f'{kf((0, -8), (0.5, -58))}', 0, 0],
        'la': [8, 0, -16], 'lf': [-28, 0, 0], 'rl': [8, 0, 5], 'll': [-12, 0, -5], 'ls': [14, 0, 0],
    }, loop='hold_on_last_frame', length=0.8)
    add('humanoid.point', {
        'body': [-3, -14, 0], 'head': [-4, 12, 0], 'ra': [kf((0, -10), (0.25, -92)), 6, 4], 'rf': [kf((0, -40), (0.25, -2)), 0, 0],
        'la': [10, 0, -10], 'lf': [-30, 0, 0], 'rl': [0, 5, 3], 'll': [0, -5, -3],
    }, loop='hold_on_last_frame', length=0.6)
    # ---- a cape or coat tail that lags behind the walk and lifts in a run
    add('humanoid.cape', {
        'cape': [f'6 + math.clamp(q.modified_move_speed, 0.0, 1.0) * 34 + {sway(2.2, 85)}', 0, sway(1.5, 60)],
        'cape2': [f'3 + math.clamp(q.modified_move_speed, 0.0, 1.0) * 12 + {sway(3.2, 105, 50)}', 0, 0],
        'cape3': [f'2 + math.clamp(q.modified_move_speed, 0.0, 1.0) * 10 + {sway(4.2, 125, 100)}', 0, 0],
    })
    # ---- henchmen: how each one carries its gear
    add('thug.walk_legs', {k: v['rotation'] if 'position' not in v else v for k, v in
                           ((n, A['animation.spidey.humanoid.walk']['bones'][n]) for n in ('root', 'body', 'rightLeg', 'leftLeg', 'rightShin', 'leftShin'))})
    add('thug.walk_arms', {k: A['animation.spidey.humanoid.walk']['bones'][k]['rotation'] for k in ('rightArm', 'leftArm', 'rightForearm', 'leftForearm')})
    add('thug.walk_rarm', {k: A['animation.spidey.humanoid.walk']['bones'][k]['rotation'] for k in ('rightArm', 'rightForearm')})
    add('thug.hold_melee', {'ra': [-6, 0, 4], 'rf': [-30, 0, 0], 'lf': [-24, 0, 0]})
    add('thug.hold_launcher', {'ra': [-34, -18, 0], 'rf': [-92, 0, 0], 'la': [-66, 34, 0], 'lf': [-66, 0, 0]})
    add('thug.aim_launcher', {'launcher': ['math.clamp(q.target_x_rotation, -40, 40)', 0, 0], 'body': [0, -8, 0]})
    add('thug.hold_shield', {'la': [sway(2, 90, 0, -34), 16, 0], 'lf': [-42, 0, 0], 'shield': ['math.clamp(q.hurt_time / 6.0, 0.0, 1.0) * -10', 0, 0]})
    add('thug.hold_rifle', {'ra': [sway(1.5, 90, 0, -12), -12, 6], 'rf': [-52, 0, 0], 'la': [sway(1.5, 90, 0, -34), 38, 0], 'lf': [-50, 0, 0]})
    add('thug.hold_raider', {'la': [sway(3, 120, 0, -14), 0, -10], 'lf': [-46, 0, 0]})
    add('thug.hold_hammer', {'ra': [sway(2, 80, 0, -16), -14, 6], 'rf': [-46, 0, 0], 'la': [sway(2, 80, 0, -26), 34, 0], 'lf': [-52, 0, 0]})
    add('thug.coat', {
        'coat': [f'8 + math.abs(math.cos({PH})) * 10 * {SP} + math.clamp(q.modified_move_speed, 0, 1) * 18', 0, 0],
        'coatR': [f'math.max(0, -math.cos({PH})) * 26 * {SP}', 0, 4], 'coatL': [f'math.max(0, math.cos({PH})) * 26 * {SP}', 0, -4],
    })
    for n, name in STATES.items():
        key = f'animation.spidey.humanoid.{name}'
        txt = json.dumps(A[key])
        assert (AT in txt) == (n in TIMED), (name, 'TIMED is out of date')
        A[key] = json.loads(txt.replace(AT, f'v.s{n}'))
        A[key]['loop'] = True
        A[key].pop('animation_length', None)
    A['animation.spidey.thug.smash'] = {**A['animation.spidey.humanoid.slam']}
    A.update(creatures(add_to={}))
    return A


def creatures(add_to):
    """The altered spider and the unbonded symbiote."""
    C = {}
    MP = 'math.min(q.modified_move_speed * 3.0, 1.0)'
    walk = {}
    for side, sg in (('R', 1), ('L', -1)):
        for k in range(4):
            ph = k * 90 + (0 if side == 'R' else 180)
            g = f'(q.modified_distance_moved * 85.0 + {ph})'
            n = f'leg{side}{k}'
            walk[n] = {'rotation': [0, f'math.cos({g}) * 24 * {MP}', 0]}
            walk[n + '_hip'] = {'rotation': [0, 0, f'math.max(math.sin({g}), 0.0) * {sg * 26} * {MP}']}
            walk[n + '_knee'] = {'rotation': [0, 0, f'math.max(math.sin({g}), 0.0) * {-sg * 18} * {MP}']}
    walk['body'] = {'position': [0, f'math.sin(q.modified_distance_moved * 170.0) * 0.5 * {MP}', 0]}
    C['animation.spidey.spider.walk'] = {'loop': True, 'bones': walk}
    idle = {
        'body': {'position': [0, sway(0.35, 130), 0]},
        'abdomen': {'rotation': [sway(3, 130, 40), sway(2, 70), 0], 'scale': f'1.0 + math.sin({T} * 200) * 0.018'},
        'head': {'rotation': ['q.target_x_rotation * 0.4', 'math.clamp(q.target_y_rotation, -30, 30) * 0.6', 0]},
        'fangR': {'rotation': [f'math.max(math.sin({T} * 220), 0.0) * 9', 0, 0]}, 'fangL': {'rotation': [f'math.max(math.sin({T} * 220 + 60), 0.0) * 9', 0, 0]},
        'palpR': {'rotation': [f'math.sin({T} * 340) * 12', 0, 0]}, 'palpL': {'rotation': [f'math.sin({T} * 340 + 140) * 12', 0, 0]},
    }
    for side, sg in (('R', 1), ('L', -1)):
        for k in range(4):
            idle[f'leg{side}{k}_foot'] = {'rotation': [0, 0, sway(2.5, 100 + k * 13, k * 60 + (40 if sg > 0 else 0))]}
    C['animation.spidey.spider.idle'] = {'loop': True, 'bones': idle}
    # rears up and strikes: front legs high, fangs wide
    st = 'math.sin(variable.attack_time * 180)'
    C['animation.spidey.spider.strike'] = {'loop': True, 'bones': {
        'body': {'rotation': [f'{st} * -26', 0, 0], 'position': [0, f'{st} * 3', f'{st} * -3']},
        'fangR': {'rotation': [f'{st} * -34', 0, 0]}, 'fangL': {'rotation': [f'{st} * -34', 0, 0]},
        'legR0_hip': {'rotation': [0, 0, f'{st} * 46']}, 'legL0_hip': {'rotation': [0, 0, f'{st} * -46']},
        'legR0_knee': {'rotation': [0, 0, f'{st} * 34']}, 'legL0_knee': {'rotation': [0, 0, f'{st} * -34']},
    }}
    MOVE = 'math.min(q.modified_move_speed * 2.0, 1.0)'
    w = {
        'blob': {'scale': [f'1.0 + math.sin({T} * 190) * 0.05', f'1.0 + math.cos({T} * 190) * 0.06', f'1.0 + math.sin({T} * 190) * 0.05']},
        'puddle': {'scale': [f'1.0 + math.sin({T} * 120) * 0.06', 1.0, f'1.0 + math.cos({T} * 105) * 0.06'], 'rotation': [0, sway(6, 40), 0]},
        'trunk0': {'rotation': [f'{sway(5, 95)} + {MOVE} * 14', sway(12, 62), sway(5, 80)]},
        'trunk1': {'rotation': [sway(7, 95, -50), sway(10, 62, -40), sway(7, 80, -45)]},
        'trunk2': {'rotation': [sway(8, 95, -100), sway(9, 62, -80), sway(6, 80, -90)]},
        'face': {'rotation': ['q.target_x_rotation * 0.5', 'math.clamp(q.target_y_rotation, -50, 50) * 0.7', sway(7, 70, 30)],
                 'scale': [f'1.0 + math.sin({T} * 310) * 0.035', f'1.0 - math.sin({T} * 310) * 0.035', 1.0]},
        'jaw': {'rotation': [f'6 + math.max(math.sin({T} * 75), 0.0) * 26 + math.sin({T} * 900) * 2', 0, 0]},
        'tongue': {'rotation': [sway(18, 260), sway(24, 190), 0]},
        'drops': {'rotation': [0, f'{T} * 34', 0], 'position': [0, sway(2.5, 88), 0]},
        **{f'strand{k}': {'rotation': [sway(8, 85 + k * 17, k * 60), 0, sway(7, 70 + k * 11, k * 90)]} for k in range(3)},
    }
    for k in range(8):
        ph = k * 71
        w[f'tendril{k}'] = {'rotation': [0, sway(13, 58 + k * 5, ph), 0]}
        for j, seg in enumerate('abcd'):
            w[f'tendril{k}_{seg}'] = {'rotation': [f'math.sin({T} * {120 + k * 9} + {ph} - {j * 58}) * {9 + j * 6}', 0,
                                                   f'math.cos({T} * {96 + k * 7} + {ph} - {j * 52}) * {5 + j * 5}']}
    C['animation.spidey.symbiote.wobble'] = {'loop': True, 'bones': w}
    return C
