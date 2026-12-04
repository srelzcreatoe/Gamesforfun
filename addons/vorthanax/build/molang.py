"""Tiny molang evaluator (subset) + Bedrock keyframe sampling, used to preview
the exact animation JSON that ships in the pack."""
import math, re

_FUN = {
    'msin': lambda d: math.sin(math.radians(d)),
    'mcos': lambda d: math.cos(math.radians(d)),
    'mabs': abs, 'mmin': min, 'mmax': max,
    'mclamp': lambda v, a, b: max(a, min(b, v)),
    'mlerp': lambda a, b, t: a + (b - a) * t,
    'mpow': pow, 'msqrt': math.sqrt, 'mfloor': math.floor, 'mmod': math.fmod,
}


def _prep(expr):
    e = expr.replace('math.sin(', 'msin(').replace('math.cos(', 'mcos(').replace('math.abs(', 'mabs(')
    e = e.replace('math.min(', 'mmin(').replace('math.max(', 'mmax(').replace('math.clamp(', 'mclamp(')
    e = e.replace('math.lerp(', 'mlerp(').replace('math.pow(', 'mpow(').replace('math.sqrt(', 'msqrt(')
    e = e.replace('math.floor(', 'mfloor(').replace('math.mod(', 'mmod(')
    e = e.replace('query.', 'q.').replace('variable.', 'v.')
    e = re.sub(r"q\.property\('([a-z_:]+)'\)", lambda m: "P['" + m.group(1) + "']", e)
    e = re.sub(r'\bq\.([a-z_]+)', r'Q["\1"]', e)
    e = re.sub(r'\bv\.([a-z_]+)', r'V["\1"]', e)
    e = e.replace('this', '0')
    e = e.replace('&&', ' and ').replace('||', ' or ')
    e = re.sub(r'!(?!=)', ' not ', e)
    if '?' in e:
        # a ? b : c  (single level)
        m = re.match(r'^(.*?)\?(.*):(.*)$', e)
        e = f'(({m.group(2)}) if ({m.group(1)}) else ({m.group(3)}))'
    return e


_cache = {}


def ev(x, ctx):
    if isinstance(x, (int, float)):
        return float(x)
    c = _cache.get(x)
    if c is None:
        c = compile(_prep(x), '<molang>', 'eval')
        _cache[x] = c
    env = dict(_FUN)
    env['Q'] = ctx.get('Q', {})
    env['V'] = ctx.get('V', {})
    env['P'] = ctx.get('P', {})
    return float(eval(c, {'__builtins__': {}}, env))


def ev3(v, ctx):
    if isinstance(v, (list, tuple)):
        return [ev(a, ctx) for a in v]
    s = ev(v, ctx)
    return [s, s, s]


def sample_channel(ch, t, ctx):
    """ch: [x,y,z] expression list or keyframe dict {"t": [..] or {"post":..,"lerp_mode":..}}"""
    if isinstance(ch, dict):
        keys = sorted(ch.items(), key=lambda kv: float(kv[0]))
        ts = [float(k) for k, _ in keys]

        def val(i, side='post'):
            v = keys[i][1]
            if isinstance(v, dict):
                v = v.get(side, v.get('post', v.get('pre')))
            return ev3(v, ctx)

        def mode(i):
            v = keys[i][1]
            return v.get('lerp_mode', 'linear') if isinstance(v, dict) else 'linear'
        if t <= ts[0]:
            return val(0, 'pre')
        if t >= ts[-1]:
            return val(len(ts) - 1)
        for i in range(len(ts) - 1):
            if ts[i] <= t <= ts[i + 1]:
                f = (t - ts[i]) / (ts[i + 1] - ts[i])
                a, b = val(i), val(i + 1, 'pre')
                if mode(i) == 'catmullrom' or mode(i + 1) == 'catmullrom':
                    p0 = val(i - 1) if i > 0 else a
                    p3 = val(i + 2) if i + 2 < len(ts) else b
                    f2, f3 = f * f, f * f * f
                    return [0.5 * ((2 * b1) + (-a0 + c1) * f + (2 * a0 - 5 * b1 + 4 * c1 - d1) * f2 +
                                   (-a0 + 3 * b1 - 3 * c1 + d1) * f3)
                            for a0, b1, c1, d1 in zip(p0, a, b, p3)]
                return [x + (y - x) * f for x, y in zip(a, b)]
    return ev3(ch, ctx)


def pose_from_anims(anims, ctx, weights=None):
    """anims: list of (anim_dict, anim_time). Returns pose dict usable by geo.bone_matrices."""
    pose = {}
    for idx, (an, at) in enumerate(anims):
        w = 1.0 if weights is None else weights[idx]
        L = an.get('animation_length', 0)
        loop = an.get('loop', False)
        t = at
        if loop is True and L:
            t = at % L
        elif L:
            t = min(at, L)
        c2 = dict(ctx)
        Q = dict(ctx.get('Q', {}))
        Q['anim_time'] = t
        c2['Q'] = Q
        for bone, chans in an.get('bones', {}).items():
            p = pose.setdefault(bone, {'rot': [0, 0, 0], 'pos': [0, 0, 0]})
            if 'rotation' in chans:
                r = sample_channel(chans['rotation'], t, c2)
                p['rot'] = [a + b * w for a, b in zip(p['rot'], r)]
            if 'position' in chans:
                r = sample_channel(chans['position'], t, c2)
                p['pos'] = [a + b * w for a, b in zip(p['pos'], r)]
            if 'scale' in chans:
                r = sample_channel(chans['scale'], t, c2)
                s0 = p.get('scale', [1.0, 1.0, 1.0])
                p['scale'] = [a * (1 + (b - 1) * w) for a, b in zip(s0, r)]
    return pose
