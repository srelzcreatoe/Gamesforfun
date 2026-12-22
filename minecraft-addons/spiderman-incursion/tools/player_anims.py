"""Player pose animations, played from script with Entity.playAnimation on two controllers:

  spidey.pose  - body states (swinging, falling, gliding, crawling, wall-running, zipping, landings)
  spidey.act   - quick actions on top (web shots, punches, kicks, gadgets, symbiote moves)

Rules every animation here follows:
  * Additive on top of the vanilla player animations (no override), so vanilla keeps working.
  * Every term is multiplied by (1 - variable.is_first_person): the first-person arm is never touched.
  * Poses fade in over 0.15 s (q.anim_time), one-shots use a smooth envelope, so nothing snaps.
  * While a pose is active the vanilla walk cycle (variable.tcos0) is cancelled, so the limbs
    don't "walk" in mid-air.
  * Whole-body rotations turn around the hips (root rotation + position compensation), so
    the model flips in place instead of swinging around its feet.
  * Never an empty "bones" object (Bedrock rejects the whole file if one animation has none).

Bedrock conventions used: arm rotation x = -90 points the arm forward, -180 straight up; rightArm z > 0
and leftArm z < 0 move the arms outward; leg x < 0 swings the leg forward; root rotation x > 0 pitches
the top of the body forward; root position z > 0 moves the model backward.
"""

FP = '(1.0 - variable.is_first_person)'
FADE = 'math.min(q.anim_time / 0.15, 1.0)'
K = f'({FP} * {FADE})'
HIP = 14.0  # pivot height (model px) used for whole-body rotations

# vanilla walk-cycle cancellation (move.arms / move.legs)
CANCEL = {
    'leftArm': '-variable.tcos0',
    'rightArm': 'variable.tcos0',
    'leftLeg': 'variable.tcos0 * 1.4',
    'rightLeg': '-variable.tcos0 * 1.4',
}

VS = 'q.vertical_speed'
GS = 'math.min(q.ground_speed, 24.0)'


def _num(v):
    if isinstance(v, (int, float)):
        return f'{float(v):.3f}'.rstrip('0').rstrip('.') if v != int(v) else str(int(v))
    return f'({v})'


def term(v, k=K):
    """Scale an expression (or number) by the pose weight."""
    if v in (0, 0.0, '0'):
        return 0
    return f'{_num(v)} * {k}'


def rot(x=0, y=0, z=0, k=K):
    return [term(x, k), term(y, k), term(z, k)]


def body_turn(theta, axis='x', k=K, hip=HIP):
    """Root rotation by `theta` degrees around the hips, with position compensation."""
    t = f'({theta}) * {k}'
    if axis == 'x':
        return {'rotation': [t, 0, 0],
                'position': [0, f'{hip} * (1.0 - math.cos({t}))', f'{hip} * math.sin({t})']}
    # Bedrock rotates bones by Rx(-a) / Rz(-a) in model space (arm x = -90 points forward, a positive
    # z swings the right arm outward), so keeping the hips still needs +sin on z for flips but -sin
    # on x for cartwheels
    if axis == 'z':
        return {'rotation': [0, 0, t],
                'position': [f'-{hip} * math.sin({t})', f'{hip} * (1.0 - math.cos({t}))', 0]}
    return {'rotation': [0, t, 0]}


# leaning into a turn, from how fast the body turns
BANK = 'math.clamp(q.yaw_speed * -0.06, -24.0, 24.0)'


def body_bank(theta, bank, k=K, hip=HIP):
    """Pitch around the hips plus a sideways lean (small enough that the pivots simply add up)."""
    t = f'({theta}) * {k}'
    b = f'({bank}) * {k}'
    return {'rotation': [t, 0, b],
            'position': [f'-{hip} * math.sin({b})', f'{hip} * (1.0 - math.cos({t}))', f'{hip} * math.sin({t})']}


def with_cancel(bones, k=FP):
    """Add the walk-cycle cancellation to the limb bones (kept for one-shots too)."""
    out = {}
    for name, b in bones.items():
        b = dict(b)
        if name in CANCEL:
            r = list(b.get('rotation', [0, 0, 0]))
            extra = f'{CANCEL[name]} * {k}'
            r[0] = extra if r[0] in (0, 0.0) else f'{r[0]} + {extra}'
            b['rotation'] = r
        out[name] = b
    for name, expr in CANCEL.items():
        if name not in out:
            out[name] = {'rotation': [f'{expr} * {k}', 0, 0]}
    return out


def mirror(bones):
    """Left/right mirror of a bone map: swap sides, negate y and z rotations and x positions."""
    def neg(v):
        if isinstance(v, (int, float)):
            return -v
        return f'-({v})'
    out = {}
    for name, b in bones.items():
        nn = name.replace('right', '#').replace('left', 'right').replace('#', 'left')
        nb = {}
        if 'rotation' in b:
            r = b['rotation']
            nb['rotation'] = [r[0], neg(r[1]) if r[1] not in (0, 0.0) else 0, neg(r[2]) if r[2] not in (0, 0.0) else 0]
        if 'position' in b:
            ps = b['position']
            nb['position'] = [neg(ps[0]) if ps[0] not in (0, 0.0) else 0, ps[1], ps[2]]
        out[nn] = nb
    return out


def pose(bones, cancel=True):
    """A looping body pose (stopped by script / stopExpression)."""
    return {'loop': True, 'animation_length': 600, 'bones': with_cancel(bones) if cancel else bones}


def one_shot(bones, length, cancel=True):
    return {'loop': False, 'animation_length': length, 'bones': with_cancel(bones) if cancel else bones}


def env(attack, hold, release):
    """Envelope 0 -> 1 -> 0: rise over `attack` s, hold until `hold`, fall to 0 at `release`."""
    return (f'({FP} * math.clamp(q.anim_time / {attack}, 0.0, 1.0) * '
            f'math.clamp(({release} - q.anim_time) / {release - hold}, 0.0, 1.0))')


def ease(t0, t1):
    """Smooth 0 -> 1 between t0 and t1 seconds (cosine ease)."""
    return f'(0.5 - 0.5 * math.cos(math.clamp((q.anim_time - {t0}) / {t1 - t0}, 0.0, 1.0) * 180.0))'


def locomotion(A):
    """A spider's own way of moving on the ground: an easy stroll, a low sprint and two jumps.

    The step cycle uses the same clock as the vanilla walk (distance moved), so the feet keep pace with
    the ground at any speed, and changing between walk and run never skips a beat. The hips sink by
    exactly as much as the spread legs lose in height, so the feet stay planted. Sneaking and
    using an item (bow, shield, food) hand the body back to the vanilla animations.
    """
    fade = 'math.min(q.anim_time / 0.2, 1.0)'
    w = f'({FP} * {fade} * (1.0 - q.is_sneaking))'
    arms = f'({w} * (1.0 - q.is_using_item))'
    ph = 'q.modified_distance_moved * 38.17'
    m = 'math.clamp(q.modified_move_speed, 0.0, 1.0)'
    c, s = f'math.cos({ph})', f'math.sin({ph})'
    lag = f'math.cos({ph} - 24.0)'       # the arms trail the legs a little
    calm = f'(1.0 - {m})'
    breath = 'math.sin(q.life_time * 95.0)'

    def mul(v, k):
        return v if v in (0, 0.0) else f'({v}) * {k}'

    def loop(bones):
        out = {}
        for name, b in bones.items():
            k = arms if name.endswith('Arm') else w
            nb = {}
            for ch, vals in b.items():
                vals = list(vals)
                nb[ch] = [mul(v, k) for v in vals]
            if name in CANCEL:
                nb['rotation'][0] += f' + ({CANCEL[name]}) * {k}'
            out[name] = nb
        return {'loop': True, 'animation_length': 600, 'bones': out}

    # ---- walk (and standing still): loose shoulders, a slight sway of the hips, chin level
    leg = f'(34.0 * {c} * {m})'
    drop = f'-12.0 * (1.0 - math.cos({leg}))'
    A['walk'] = loop({
        'root': {'rotation': [0, f'3.5 * {c} * {m}', f'1.8 * {s} * {m}'],
                 'position': [f'-0.4 * {s} * {m}', drop, 0]},
        'body': {'rotation': [f'2.0 * {m} + 0.8 * {breath} * {calm}', f'-8.0 * {c} * {m}', f'-1.6 * {s} * {m}']},
        'head': {'rotation': [f'-2.0 * {m}', f'4.5 * {c} * {m}', 0]},
        'rightArm': {'rotation': [f'-28.0 * {lag} * {m} + 3.0', 0, f'4.0 + 2.5 * {m} + 1.6 * {breath} * {calm}']},
        'leftArm': {'rotation': [f'28.0 * {lag} * {m} + 3.0', 0, f'-4.0 - 2.5 * {m} - 1.6 * {breath} * {calm}']},
        'rightLeg': {'rotation': [leg, 0, 1.5]},
        'leftLeg': {'rotation': [f'-{leg}', 0, -1.5]},
    })

    # ---- run: low and forward, long strides, a twist through the shoulders; flat out, the arms sweep back
    flat = f'(math.clamp(({GS} - 8.5) * 0.3, 0.0, 1.0) * {m})'
    lean = f'((20.0 + 9.0 * {flat}) * {m})'
    leg = f'(58.0 * {c} * {m})'
    # half of the height the open legs lose: the other half is the moment both feet leave the ground
    drop = f'-7.0 * (1.0 - math.cos({leg}))'
    t = f'({lean})'
    A['run'] = loop({
        'root': {'rotation': [t, f'5.0 * {c} * {m}', f'{BANK} * 0.45 * {m}'],
                 'position': [0, f'{HIP} * (1.0 - math.cos({t})) + {drop}', f'{HIP} * math.sin({t})']},
        'body': {'rotation': [f'4.0 * {m}', f'-13.0 * {c} * {m}', 0]},
        'head': {'rotation': [f'-{lean} * 0.85', f'8.0 * {c} * {m}', 0]},
        'rightArm': {'rotation': [f'-58.0 * {lag} * {m} * (1.0 - 0.72 * {flat}) + 46.0 * {flat} - 8.0 * {m}', 0,
                                  f'9.0 * {m} + 12.0 * {flat}']},
        'leftArm': {'rotation': [f'58.0 * {lag} * {m} * (1.0 - 0.72 * {flat}) + 46.0 * {flat} - 8.0 * {m}', 0,
                                 f'-9.0 * {m} - 12.0 * {flat}']},
        'rightLeg': {'rotation': [f'{leg} - {lean} * 1.1', 0, 1.5]},
        'leftLeg': {'rotation': [f'-{leg} - {lean} * 1.1', 0, -1.5]},
    })

    # ---- jumps: the pose follows the arc (rising, hanging, coming down), so it fits any jump height
    up = f'math.clamp({VS} * 0.15, 0.0, 1.0)'
    dn = f'math.clamp(-{VS} * 0.13, 0.0, 1.0)'
    hang = f'(1.0 - {up} - {dn})'
    jump = {
        'root': body_turn(f'8.0 * {up} - 4.0 * {hang} + 10.0 * {dn}'),
        'rightArm': {'rotation': rot(f'-158.0 * {up} - 62.0 * {hang} - 20.0 * {dn}', 0, f'10.0 * {up} + 38.0 * {hang} + 64.0 * {dn}')},
        'leftArm': {'rotation': rot(f'36.0 * {up} - 30.0 * {hang} - 20.0 * {dn}', 0, f'-22.0 * {up} - 48.0 * {hang} - 64.0 * {dn}')},
        'body': {'rotation': rot(f'-4.0 * {up} + 8.0 * {hang}', f'-10.0 * {up}', 0)},
        'rightLeg': {'rotation': rot(f'-64.0 * {up} - 58.0 * {hang} - 22.0 * {dn}', 0, f'4.0 + 6.0 * {hang}')},
        'leftLeg': {'rotation': rot(f'24.0 * {up} - 26.0 * {hang} + 6.0 * {dn}', 0, f'-4.0 - 6.0 * {hang}')},
        'head': {'rotation': rot(f'-14.0 * {up} + 10.0 * {dn}', 0, 0)},
    }
    A['jump_r'] = pose(jump)
    A['jump_l'] = pose(mirror(jump))
    # a running leap: one leg thrown forward, the other trailing, then both reach for the ground
    leap = {
        'root': body_bank(f'20.0 * {up} + 12.0 * {hang} + 4.0 * {dn}', f'{BANK} * 0.5'),
        'rightArm': {'rotation': rot(f'54.0 * {up} + 46.0 * {hang} - 10.0 * {dn}', 0, f'16.0 * {up} + 24.0 * {hang} + 58.0 * {dn}')},
        'leftArm': {'rotation': rot(f'-128.0 * {up} - 96.0 * {hang} - 30.0 * {dn}', 0, f'-8.0 * {up} - 14.0 * {hang} - 58.0 * {dn}')},
        'body': {'rotation': rot(4, f'14.0 * {up} + 12.0 * {hang}', 0)},
        'rightLeg': {'rotation': rot(f'-98.0 * {up} - 86.0 * {hang} - 34.0 * {dn}', 0, 3)},
        'leftLeg': {'rotation': rot(f'34.0 * {up} + 36.0 * {hang} - 8.0 * {dn}', 0, -3)},
        'head': {'rotation': rot(f'-16.0 * {up} - 10.0 * {hang}', 0, 0)},
    }
    A['leap_r'] = pose(leap)
    A['leap_l'] = pose(mirror(leap))


def build():
    A = {}

    # ------------------------------------------------------------------ swinging
    # Body pitch follows the pendulum: leaning back on the up-swing, forward on the down-swing, so the
    # web arm always points along the rope. Legs trail more the faster you go.
    # The body also banks into turns (yaw speed), one knee tucks on the way down and both legs kick
    # through at the bottom, so every arc reads as one movement.
    tilt = f'math.clamp(-{VS} * 2.6, -44.0, 40.0)'
    soft = f'({FP} * math.min(q.anim_time / 0.22, 1.0))'
    down = f'math.clamp(-{VS} * 0.09, 0.0, 1.0)'
    up = f'math.clamp({VS} * 0.09, 0.0, 1.0)'
    swing_r = {
        'root': body_bank(tilt, BANK, soft),
        'rightArm': {'rotation': rot('-162 + math.sin(q.life_time * 120) * 3', 0, 12, k=soft)},
        'leftArm': {'rotation': rot(f'-20 + math.sin(q.life_time * 150) * 7 - {GS} * 0.5 + {down} * -34 + {up} * 42', 8,
                                    f'-34 - {GS} * 0.7', k=soft)},
        'body': {'rotation': rot(f'4 + {down} * 8 - {up} * 10', -10, 0, k=soft)},
        'rightLeg': {'rotation': rot(f'-30 - {down} * 42 + {up} * 46', 0, 7, k=soft)},
        'leftLeg': {'rotation': rot(f'-4 - {down} * 10 + {GS} * 0.8 + {up} * 14', 0, -7, k=soft)},
        'head': {'rotation': rot(f'-6 - {tilt} * 0.45', 0, 0, k=soft)},
    }
    A['swing_r'] = pose(swing_r)
    A['swing_l'] = pose(mirror(swing_r))

    # ------------------------------------------------------------------ between two webs: reaching for the next
    rch = ease(0.0, 0.3)
    reach_r = {
        'root': body_bank(f'{rch} * math.clamp(16 - {VS} * 1.6, -14.0, 44.0)', BANK, FP),
        'rightArm': {'rotation': [f'(-40 - {rch} * 118) * {FP}', 0, f'(24 - {rch} * 12) * {FP}']},
        'leftArm': {'rotation': [f'(-120 + {rch} * 150) * {FP}', 0, f'(-14 - {rch} * 34) * {FP}']},
        'body': {'rotation': [0, f'{rch} * 16 * {FP}', 0]},
        'rightLeg': {'rotation': [f'(-20 + {rch} * 44) * {FP}', 0, f'6 * {FP}']},
        'leftLeg': {'rotation': [f'(20 - {rch} * 52) * {FP}', 0, f'-6 * {FP}']},
        'head': {'rotation': [f'{rch} * -18 * {FP}', 0, 0]},
    }
    A['reach_r'] = pose(reach_r)
    A['reach_l'] = pose(mirror(reach_r))
    # head-first dive: arms swept back, legs together, the whole body along the fall
    A['dive'] = pose({
        'root': body_bank('118 + math.clamp(q.vertical_speed * 0.6, -14.0, 0.0)', BANK, f'({FP} * math.min(q.anim_time / 0.3, 1.0))'),
        'rightArm': {'rotation': rot('24 + math.sin(q.life_time * 700) * 2', 0, 16)},
        'leftArm': {'rotation': rot('24 - math.sin(q.life_time * 700) * 2', 0, -16)},
        'rightLeg': {'rotation': rot('4 + math.sin(q.life_time * 420) * 3', 0, 2)},
        'leftLeg': {'rotation': rot('4 - math.sin(q.life_time * 420) * 3', 0, -2)},
        'head': {'rotation': rot(-62, 0, 0)},
    })

    # ------------------------------------------------------------------ release tricks (then dive pose)
    def release(theta, axis, tuck_t=0.5):
        tk = ease(0, 0.12) + ' * (1.0 - ' + ease(0.38, 0.6) + ')'   # tuck in, then open up
        dive = ease(0.42, 0.75)
        b = {
            'root': body_turn(theta, axis, k=FP),
            'rightArm': {'rotation': [f'({tk} * -70 + {dive} * 25) * {FP}', 0,
                                      f'({tk} * -10 + {dive} * 62) * {FP}']},
            'leftArm': {'rotation': [f'({tk} * -70 + {dive} * 25) * {FP}', 0,
                                     f'({tk} * 10 - {dive} * 62) * {FP}']},
            'rightLeg': {'rotation': [f'({tk} * -75 + {dive} * 22) * {FP}', 0, f'{dive} * 10 * {FP}']},
            'leftLeg': {'rotation': [f'({tk} * -75 + {dive} * 8) * {FP}', 0, f'{dive} * -10 * {FP}']},
            'body': {'rotation': [f'{tk} * 18 * {FP}', 0, 0]},
        }
        return {'loop': 'hold_on_last_frame', 'animation_length': 0.8, 'bones': with_cancel(b)}
    spin = ease(0, tuck_t := 0.5)
    A['release_front'] = release(f'360 * {spin}', 'x')
    A['release_back'] = release(f'-360 * {spin}', 'x')
    A['release_spin'] = release(f'360 * {spin}', 'y')
    A['release_side'] = release(f'360 * {spin}', 'z')

    # ------------------------------------------------------------------ falling / diving
    fall = f'math.clamp(-{VS} * 2.2, 0.0, 62.0)'
    A['fall'] = pose({
        'root': body_turn(fall),
        'rightArm': {'rotation': rot(f'22 + math.sin(q.life_time * 300) * 6', 0, f'58 + math.cos(q.life_time * 260) * 6')},
        'leftArm': {'rotation': rot(f'22 - math.sin(q.life_time * 300) * 6', 0, f'-58 - math.cos(q.life_time * 260) * 6')},
        'rightLeg': {'rotation': rot(26, 0, 9)},
        'leftLeg': {'rotation': rot(8, 0, -9)},
        'head': {'rotation': rot(f'-{fall} * 0.6', 0, 0)},
    })

    # ------------------------------------------------------------------ web wings glide
    A['glide'] = pose({
        'root': body_turn(72),
        'rightArm': {'rotation': rot('8 + math.sin(q.life_time * 140) * 4', 0, '84 + math.sin(q.life_time * 90) * 3')},
        'leftArm': {'rotation': rot('8 + math.sin(q.life_time * 140) * 4', 0, '-84 - math.sin(q.life_time * 90) * 3')},
        'rightLeg': {'rotation': rot(6, 0, 7)},
        'leftLeg': {'rotation': rot(6, 0, -7)},
        'head': {'rotation': rot(-55, 0, 0)},
    })

    # ------------------------------------------------------------------ wall crawl / wall run
    climb = f'math.sin(q.life_time * 420) * math.min(math.abs({VS}) * 0.45, 1.0)'
    A['crawl'] = pose({
        'root': body_turn(14, hip=8),
        'rightArm': {'rotation': rot(f'-148 + {climb} * 28', 0, 22)},
        'leftArm': {'rotation': rot(f'-148 - {climb} * 28', 0, -22)},
        'rightLeg': {'rotation': rot(f'-48 - {climb} * 22', 0, 24)},
        'leftLeg': {'rotation': rot(f'-48 + {climb} * 22', 0, -24)},
        'head': {'rotation': rot(-24, 0, 0)},
    })
    run = 'math.sin(q.life_time * 900)'
    A['wall_run'] = pose({
        'root': body_turn(-32, hip=10),
        'rightArm': {'rotation': rot(f'{run} * 55 - 15', 0, 8)},
        'leftArm': {'rotation': rot(f'-{run} * 55 - 15', 0, -8)},
        'rightLeg': {'rotation': rot(f'-{run} * 60 - 30', 0, 0)},
        'leftLeg': {'rotation': rot(f'{run} * 60 - 30', 0, 0)},
        'body': {'rotation': rot(-6, 0, 0)},
    })

    # ------------------------------------------------------------------ web zip
    A['zip'] = pose({
        'root': body_turn(26),
        'rightArm': {'rotation': rot(-160, 0, 9)},
        'leftArm': {'rotation': rot(-160, 0, -9)},
        'rightLeg': {'rotation': rot(28, 0, 5)},
        'leftLeg': {'rotation': rot(40, 0, -5)},
        'head': {'rotation': rot(-20, 0, 0)},
    })

    # ------------------------------------------------------------------ landings
    e = env(0.06, 0.5, 0.85)
    A['land_hero'] = one_shot({
        'root': {'position': [0, f'-5.5 * {e}', 0], 'rotation': [f'24 * {e}', 0, 0]},
        'rightArm': {'rotation': [f'-28 * {e}', 0, f'8 * {e}']},
        'leftArm': {'rotation': [f'35 * {e}', 0, f'-55 * {e}']},
        'rightLeg': {'rotation': [f'-78 * {e}', 0, f'6 * {e}']},
        'leftLeg': {'rotation': [f'48 * {e}', 0, f'-4 * {e}']},
        'head': {'rotation': [f'-22 * {e}', 0, 0]},
    }, 0.9)
    rl = ease(0, 0.45)
    tk = f'{FP} * math.sin(math.clamp(q.anim_time / 0.5, 0.0, 1.0) * 180.0)'
    A['land_roll'] = one_shot({
        'root': body_turn(f'360 * {rl}', 'x', k=FP, hip=7),
        'rightArm': {'rotation': [f'-70 * {tk}', 0, 0]},
        'leftArm': {'rotation': [f'-70 * {tk}', 0, 0]},
        'rightLeg': {'rotation': [f'-85 * {tk}', 0, 0]},
        'leftLeg': {'rotation': [f'-85 * {tk}', 0, 0]},
    }, 0.55)

    # ------------------------------------------------------------------ actions (spidey.act)
    aim = 'math.clamp(q.target_x_rotation, -80.0, 80.0)'
    e = env(0.05, 0.16, 0.4)
    A['thwip_r'] = one_shot({'rightArm': {'rotation': [f'({aim} - 92) * {e}', f'4 * {e}', f'4 * {e}']},
                             'body': {'rotation': [0, f'-10 * {e}', 0]}}, 0.4, cancel=False)
    A['thwip_l'] = one_shot(mirror(A['thwip_r']['bones']), 0.4, cancel=False)
    e = env(0.06, 0.2, 0.5)
    A['thwip_both'] = one_shot({'rightArm': {'rotation': [f'({aim} - 92) * {e}', f'8 * {e}', 0]},
                                'leftArm': {'rotation': [f'({aim} - 92) * {e}', f'-8 * {e}', 0]}}, 0.5, cancel=False)

    # combo strikes
    e = env(0.05, 0.12, 0.32)
    A['jab'] = one_shot({'leftArm': {'rotation': [f'-92 * {e}', f'-12 * {e}', 0]},
                         'rightArm': {'rotation': [f'-55 * {e}', 0, f'-12 * {e}']},
                         'body': {'rotation': [0, f'18 * {e}', 0]}}, 0.32, cancel=False)
    e = env(0.06, 0.14, 0.36)
    A['hook'] = one_shot({'rightArm': {'rotation': [f'-88 * {e}', f'38 * {e}', f'-28 * {e}']},
                          'leftArm': {'rotation': [f'-50 * {e}', 0, f'14 * {e}']},
                          'body': {'rotation': [0, f'-28 * {e}', 0]}}, 0.36, cancel=False)
    e = env(0.08, 0.22, 0.5)
    A['kick'] = one_shot({'root': {'rotation': [f'-12 * {e}', f'-30 * {e}', 0]},
                          'rightLeg': {'rotation': [f'-92 * {e}', 0, f'34 * {e}']},
                          'leftLeg': {'rotation': [f'8 * {e}', 0, 0]},
                          'rightArm': {'rotation': [f'-40 * {e}', 0, f'50 * {e}']},
                          'leftArm': {'rotation': [f'-70 * {e}', 0, f'-30 * {e}']}}, 0.5, cancel=False)
    up = ease(0.0, 0.2)
    e = env(0.04, 0.3, 0.5)
    A['uppercut'] = one_shot({'rightArm': {'rotation': [f'(20 - 195 * {up}) * {e}', 0, f'8 * {e}']},
                              'leftArm': {'rotation': [f'-40 * {e}', 0, f'-20 * {e}']},
                              'body': {'rotation': [f'-14 * {e}', f'-16 * {e}', 0]},
                              'rightLeg': {'rotation': [f'-25 * {e}', 0, 0]}}, 0.5, cancel=False)
    sp = ease(0.0, 0.36)
    e = env(0.05, 0.3, 0.45)
    A['spin_kick'] = one_shot({'root': {'rotation': [0, f'360 * {sp} * {FP}', 0]},
                               'rightLeg': {'rotation': [f'-70 * {e}', 0, f'48 * {e}']},
                               'leftLeg': {'rotation': [f'20 * {e}', 0, f'-10 * {e}']},
                               'rightArm': {'rotation': [f'-20 * {e}', 0, f'70 * {e}']},
                               'leftArm': {'rotation': [f'-20 * {e}', 0, f'-70 * {e}']}}, 0.45, cancel=False)
    dn = ease(0.12, 0.3)
    e = env(0.05, 0.4, 0.6)
    A['slam'] = one_shot({'root': body_turn(f'28 * {dn}', k=e),
                          'rightArm': {'rotation': [f'(-175 + 150 * {dn}) * {e}', 0, f'10 * {e}']},
                          'leftArm': {'rotation': [f'(-175 + 150 * {dn}) * {e}', 0, f'-10 * {e}']},
                          'rightLeg': {'rotation': [f'-30 * {e}', 0, 0]},
                          'leftLeg': {'rotation': [f'20 * {e}', 0, 0]}}, 0.6, cancel=False)
    e = env(0.06, 0.4, 0.55)
    A['web_strike'] = one_shot({'root': body_turn('-22', k=e),
                                'rightLeg': {'rotation': [f'-88 * {e}', 0, f'4 * {e}']},
                                'leftLeg': {'rotation': [f'-30 * {e}', 0, f'-4 * {e}']},
                                'rightArm': {'rotation': [f'35 * {e}', 0, f'30 * {e}']},
                                'leftArm': {'rotation': [f'35 * {e}', 0, f'-30 * {e}']}}, 0.55, cancel=False)
    pl = ease(0.08, 0.28)
    e = env(0.04, 0.35, 0.5)
    A['yank'] = one_shot({'rightArm': {'rotation': [f'(-95 + 85 * {pl}) * {e}', 0, f'10 * {e}']},
                          'leftArm': {'rotation': [f'(-95 + 85 * {pl}) * {e}', 0, f'-10 * {e}']},
                          'body': {'rotation': [f'-12 * {pl} * {e}', 0, 0]},
                          'rightLeg': {'rotation': [f'-18 * {e}', 0, 0]}}, 0.5, cancel=False)
    for side, sgn in (('l', 1), ('r', -1)):
        cw = ease(0.0, 0.42)
        e = env(0.03, 0.4, 0.5)
        A[f'dodge_{side}'] = one_shot({'root': body_turn(f'{sgn} * 360 * {cw}', 'z', k=FP, hip=13),
                                       'rightArm': {'rotation': [0, 0, f'70 * {e}']},
                                       'leftArm': {'rotation': [0, 0, f'-70 * {e}']},
                                       'rightLeg': {'rotation': [0, 0, f'25 * {e}']},
                                       'leftLeg': {'rotation': [0, 0, f'-25 * {e}']}}, 0.5, cancel=False)
    # dodging backwards: a quick backflip; forwards: a low roll (the script moves the player)
    fl = ease(0.0, 0.4)
    e = env(0.03, 0.38, 0.5)
    A['dodge_back'] = one_shot({'root': body_turn(f'-360 * {fl}', 'x', k=FP, hip=13),
                                'rightArm': {'rotation': [f'-150 * {e}', 0, f'15 * {e}']},
                                'leftArm': {'rotation': [f'-150 * {e}', 0, f'-15 * {e}']},
                                'rightLeg': {'rotation': [f'-60 * {e}', 0, 0]},
                                'leftLeg': {'rotation': [f'-60 * {e}', 0, 0]}}, 0.5, cancel=False)
    A['dodge_roll'] = one_shot({'root': body_turn(f'360 * {fl}', 'x', k=FP, hip=9),
                                'body': {'rotation': [f'25 * {e}', 0, 0]},
                                'rightArm': {'rotation': [f'-60 * {e}', 0, f'10 * {e}']},
                                'leftArm': {'rotation': [f'-60 * {e}', 0, f'-10 * {e}']},
                                'rightLeg': {'rotation': [f'-95 * {e}', 0, 0]},
                                'leftLeg': {'rotation': [f'-95 * {e}', 0, 0]}}, 0.5, cancel=False)
    sp = ease(0.0, 0.6)
    dn = ease(0.6, 0.85)
    e = env(0.05, 0.95, 1.2)
    A['takedown'] = one_shot({'root': {'rotation': [f'30 * {dn} * {e}', f'720 * {sp} * {FP}', 0],
                                       'position': [0, f'(6 * math.sin({sp} * 180) - 3 * {dn}) * {e}', 0]},
                              'rightArm': {'rotation': [f'(-90 - 80 * {dn}) * {e}', 0, f'(80 - 70 * {dn}) * {e}']},
                              'leftArm': {'rotation': [f'(-90 - 80 * {dn}) * {e}', 0, f'(-80 + 70 * {dn}) * {e}']},
                              'rightLeg': {'rotation': [f'-40 * {e}', 0, f'20 * {e}']},
                              'leftLeg': {'rotation': [f'10 * {e}', 0, f'-20 * {e}']}}, 1.2, cancel=False)
    th = ease(0.0, 0.3)
    e = env(0.04, 0.32, 0.45)
    A['throw'] = one_shot({'rightArm': {'rotation': [f'(-185 + 120 * {th}) * {e}', 0, f'12 * {e}']},
                           'leftArm': {'rotation': [f'-45 * {e}', 0, f'-25 * {e}']},
                           'body': {'rotation': [0, f'-20 * {th} * {e}', 0]}}, 0.45, cancel=False)
    sp = ease(0.0, 0.5)
    e = env(0.05, 0.5, 0.65)
    A['blossom'] = one_shot({'root': {'rotation': [0, f'360 * {sp} * {FP}', 0]},
                             'rightArm': {'rotation': [f'-10 * {e}', 0, f'92 * {e}']},
                             'leftArm': {'rotation': [f'-10 * {e}', 0, f'-92 * {e}']},
                             'rightLeg': {'rotation': [f'-35 * {e}', 0, f'14 * {e}']},
                             'leftLeg': {'rotation': [f'-35 * {e}', 0, f'-14 * {e}']}}, 0.65, cancel=False)
    sp = ease(0.0, 0.42)
    e = env(0.04, 0.4, 0.55)
    A['tendril_lash'] = one_shot({'root': {'rotation': [0, f'-360 * {sp} * {FP}', 0]},
                                  'rightArm': {'rotation': [f'-85 * {e}', 0, f'85 * {e}']},
                                  'leftArm': {'rotation': [f'-85 * {e}', 0, f'-85 * {e}']},
                                  'body': {'rotation': [f'10 * {e}', 0, 0]}}, 0.55, cancel=False)
    cr = env(0.08, 0.35, 0.45)
    bl = f'{FP} * math.clamp((q.anim_time - 0.35) / 0.08, 0.0, 1.0) * math.clamp((1.0 - q.anim_time) / 0.4, 0.0, 1.0)'
    A['surge'] = one_shot({'root': {'position': [0, f'-4 * {cr} + 2 * {bl}', 0]},
                           'rightArm': {'rotation': [f'-40 * {cr} - 30 * {bl}', 0, f'-10 * {cr} + 125 * {bl}']},
                           'leftArm': {'rotation': [f'-40 * {cr} - 30 * {bl}', 0, f'10 * {cr} - 125 * {bl}']},
                           'rightLeg': {'rotation': [f'-35 * {cr} - 5 * {bl}', 0, f'22 * {bl}']},
                           'leftLeg': {'rotation': [f'-35 * {cr} - 5 * {bl}', 0, f'-22 * {bl}']},
                           'head': {'rotation': [f'20 * {cr} - 30 * {bl}', 0, 0]}}, 1.0, cancel=False)

    # ------------------------------------------------------------------ fighting stance
    # Holding Spider Strike near enemies: fists up in a guard, shoulders turned, a light bounce.
    # Only the arms, body and head are posed, so the vanilla legs keep walking and strafing.
    bob = 'math.sin(q.life_time * 260.0)'
    stance = {
        'rightArm': {'rotation': rot(f'-58 + {bob} * 4', 22, -6)},
        'leftArm': {'rotation': rot(f'-78 - {bob} * 4', -30, 8)},
        'body': {'rotation': rot(f'8 + {bob} * 1.5', -16, 0)},
        'head': {'rotation': rot(-6, 14, 0)},
    }
    st = with_cancel(stance)
    for leg in ('rightLeg', 'leftLeg'):
        st.pop(leg, None)
    A['stance'] = {'loop': True, 'animation_length': 600, 'bones': st}

    locomotion(A)
    # the guard keeps the same legs as the walk, so stepping in and out of it never breaks the stride
    for bone in ('rightLeg', 'leftLeg'):
        A['stance']['bones'][bone] = A['walk']['bones'][bone]
    A['stance']['bones']['root'] = A['walk']['bones']['root']

    # focus heal: hands pull in to the chest, then a deep breath with the chest out and arms open
    a = env(0.12, 0.45, 0.6)
    b = f'({FP} * math.clamp((q.anim_time - 0.45) / 0.25, 0.0, 1.0) * math.clamp((1.3 - q.anim_time) / 0.4, 0.0, 1.0))'
    A['breathe'] = one_shot({
        'rightArm': {'rotation': [f'-70 * {a} - 20 * {b}', f'40 * {a}', f'-10 * {a} + 55 * {b}']},
        'leftArm': {'rotation': [f'-70 * {a} - 20 * {b}', f'-40 * {a}', f'10 * {a} - 55 * {b}']},
        'body': {'rotation': [f'10 * {a} - 8 * {b}', 0, 0]},
        'head': {'rotation': [f'12 * {a} - 22 * {b}', 0, 0]},
    }, 1.3)

    # venom rage: hunch down, then rear up with the arms thrown wide and the head back
    a = env(0.15, 0.4, 0.55)
    b = f'({FP} * math.clamp((q.anim_time - 0.4) / 0.15, 0.0, 1.0) * math.clamp((1.5 - q.anim_time) / 0.5, 0.0, 1.0))'
    shake = 'math.sin(q.anim_time * 2200.0)'
    A['roar'] = one_shot({
        'root': {'position': [0, f'-3 * {a}', 0]},
        'rightArm': {'rotation': [f'-30 * {a} - 40 * {b} + 4 * {shake} * {b}', f'-20 * {b}', f'-8 * {a} + 105 * {b}']},
        'leftArm': {'rotation': [f'-30 * {a} - 40 * {b} - 4 * {shake} * {b}', f'20 * {b}', f'8 * {a} - 105 * {b}']},
        'body': {'rotation': [f'24 * {a} - 14 * {b}', 0, 0]},
        'head': {'rotation': [f'20 * {a} - 38 * {b} + 3 * {shake} * {b}', 0, 0]},
        'rightLeg': {'rotation': [f'-28 * {a} - 4 * {b}', 0, f'14 * {b}']},
        'leftLeg': {'rotation': [f'-28 * {a} - 4 * {b}', 0, f'-14 * {b}']},
    }, 1.5)

    # ------------------------------------------------------------------ cutscene moves
    def win(t0, t1, t2, t3):
        """0 -> 1 between t0..t1, hold, 1 -> 0 between t2..t3 (seconds), first-person safe."""
        return (f'({FP} * math.clamp((q.anim_time - {t0}) / {t1 - t0}, 0.0, 1.0) * '
                f'math.clamp(({t3} - q.anim_time) / {t3 - t2}, 0.0, 1.0))')

    # bitten: stare at the stinging hand, then the venom hits and both hands go to the head
    a = win(0.0, 0.25, 1.0, 1.25)
    b = win(1.05, 1.35, 2.15, 2.5)
    shake = 'math.sin(q.anim_time * 1900.0)'
    A['bitten'] = one_shot({
        'rightArm': {'rotation': [f'-95 * {a} - 150 * {b} + 5 * {shake} * {a}', f'-20 * {a}', f'-18 * {a} + 22 * {b}']},
        'leftArm': {'rotation': [f'-150 * {b}', 0, f'-22 * {b}']},
        'head': {'rotation': [f'28 * {a} + 22 * {b} + 3 * {shake} * {b}', f'-12 * {a}', 0]},
        'body': {'rotation': [f'18 * {b}', 0, 0]},
        'root': {'position': [0, f'-2.5 * {b}', 0]},
        'rightLeg': {'rotation': [f'-16 * {b}', 0, f'4 * {b}']},
        'leftLeg': {'rotation': [f'-16 * {b}', 0, f'-4 * {b}']},
    }, 2.5)

    # bond: the symbiote pours over you - arms thrown wide, head back, then a crouched power stance
    a = win(0.0, 0.35, 1.5, 1.9)
    b = win(1.6, 1.95, 2.6, 3.0)
    shake = 'math.sin(q.anim_time * 1500.0)'
    A['bond'] = one_shot({
        'rightArm': {'rotation': [f'-25 * {a} - 35 * {b}', 0, f'78 * {a} + 4 * {shake} * {a} + 18 * {b}']},
        'leftArm': {'rotation': [f'-25 * {a} - 35 * {b}', 0, f'-78 * {a} - 4 * {shake} * {a} - 18 * {b}']},
        'head': {'rotation': [f'-32 * {a} + 14 * {b}', 0, 0]},
        'body': {'rotation': [f'-12 * {a} + 16 * {b}', 0, 0]},
        'root': {'position': [0, f'1.0 * {a} - 3.0 * {b}', 0]},
        'rightLeg': {'rotation': [f'-24 * {b}', 0, f'10 * {b}']},
        'leftLeg': {'rotation': [f'-24 * {b}', 0, f'-10 * {b}']},
    }, 3.0)

    # clears a controller: a near-instant animation that ends by itself (must still have a bone)
    A['stop'] = {'loop': False, 'animation_length': 0.05, 'bones': {'root': {'rotation': [0, 0, 0]}}}
    return {f'animation.spidey.player.{k}': v for k, v in A.items()}


POSES = ['swing_r', 'swing_l', 'reach_r', 'reach_l', 'dive', 'release_front', 'release_back', 'release_spin', 'release_side', 'fall', 'glide',
         'crawl', 'wall_run', 'zip', 'land_hero', 'land_roll', 'stance', 'walk', 'run', 'jump_r', 'jump_l', 'leap_r', 'leap_l']
ACTS = ['thwip_r', 'thwip_l', 'thwip_both', 'jab', 'hook', 'kick', 'uppercut', 'spin_kick', 'slam', 'web_strike',
        'yank', 'dodge_l', 'dodge_r', 'dodge_back', 'dodge_roll', 'takedown', 'throw', 'blossom', 'tendril_lash', 'surge', 'bitten', 'bond', 'stop',
        'breathe', 'roar']
