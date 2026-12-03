"""Animation helpers that emit Bedrock animation JSON (format 1.8.0).

Expressions use full Molang names (query./variable./math.) for maximum
compatibility. Bones whose name ends in "_l" are treated as the mirror of the
"_r" bone: helpers flip phase and Y/Z rotation where appropriate.
"""

SPEED = 'query.modified_move_speed'
DIST = 'query.modified_distance_moved'
LIFE = 'query.life_time'


def num(x):
    if isinstance(x, (int, float)):
        return round(float(x), 3) if not float(x).is_integer() else int(x)
    return x


def vec(x=0, y=0, z=0):
    return [num(x), num(y), num(z)]


def mirror_vec(v):
    """Mirror a rotation vector for the left-side bone (negate y and z)."""
    out = [v[0]]
    for c in v[1:]:
        if isinstance(c, (int, float)):
            out.append(num(-c))
        elif c in ('0', ''):
            out.append(c)
        else:
            out.append(f'-({c})')
    return out


def mirror_pos(v):
    out = []
    for i, c in enumerate(v):
        if i != 0:
            out.append(c)
        elif isinstance(c, (int, float)):
            out.append(num(-c))
        else:
            out.append(f'-({c})')
    return out


def sym(bones, name_r, rotation=None, position=None, scale=None, phase_flip=False):
    """Add channels for name_r and its mirrored name_l.

    rotation/position may contain the token {P}: replaced by '+' for the right
    side and '-' for the left when phase_flip=True (opposite phase gait).
    """
    name_l = name_r[:-2] + '_l'

    def side_vec(v, side, mirror_fn):
        if isinstance(v, dict):   # keyframes
            return {t: side_vec(fr, side, mirror_fn) for t, fr in v.items()}
        r = [_phase(c, side, phase_flip) for c in v]
        return r if side == 1 else mirror_fn(r)

    for side, nm in ((1, name_r), (-1, name_l)):
        ch = {}
        if rotation is not None:
            ch['rotation'] = side_vec(rotation, side, mirror_vec)
        if position is not None:
            ch['position'] = side_vec(position, side, mirror_pos)
        if scale is not None:
            ch['scale'] = scale
        merge(bones, nm, ch)
    return bones


def _phase(c, side, flip):
    if isinstance(c, str):
        return c.replace('{P}', '' if (side == 1 or not flip) else '-')
    return c


def merge(bones, name, ch):
    cur = bones.setdefault(name, {})
    for k, v in ch.items():
        cur[k] = v


def gait(freq):
    return f'math.cos({DIST} * {freq})'


def anim(loop=True, bones=None, length=None, override=False, anim_time_update=None, sounds=None, particles=None):
    a = {}
    if loop is True:
        a['loop'] = True
    elif loop == 'hold':
        a['loop'] = 'hold_on_last_frame'
    if length is not None:
        a['animation_length'] = num(length)
    if override:
        a['override_previous_animation'] = True
    if anim_time_update:
        a['anim_time_update'] = anim_time_update
    a['bones'] = bones or {}
    if sounds:
        a['sound_effects'] = sounds
    if particles:
        a['particle_effects'] = particles
    return a


def kf(*frames):
    """kf((0, [x,y,z]), (0.5, [..])) -> keyframe dict."""
    return {f'{num(t)}' if not float(t).is_integer() else f'{t:.1f}': vec(*v) for t, v in frames}


def look_at(head='head', max_pitch=45, max_yaw=70, extra=None):
    return anim(True, {head: {'rotation': [
        f'math.clamp(query.target_x_rotation, -{max_pitch}, {max_pitch})',
        f'math.clamp(query.target_y_rotation, -{max_yaw}, {max_yaw})', 0]}})


def attack_controller(name, anim_name='attack'):
    return {
        f'controller.animation.mythic.{name}.attack': {
            'initial_state': 'default',
            'states': {
                'default': {'transitions': [{'attacking': 'variable.attack_time > 0'}]},
                'attacking': {
                    'blend_transition': 0.12,
                    'animations': [anim_name],
                    'transitions': [{'default': 'variable.attack_time <= 0'}],
                },
            },
        }
    }


def swing(t='variable.attack_time'):
    """0 -> 1 -> 0 swing curve over attack_time 0..1 (degrees scale 1)."""
    return f'math.sin({t} * 180)'
