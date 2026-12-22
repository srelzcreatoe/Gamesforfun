"""Particle effects of 3.0, built on the high-resolution atlas (tools/fx_atlas.py).

One hit is several effects played together: a flash facing the camera, a ring on the ground, dust,
flying chips. The scripts play them as one through LAYERS in src/fx.ts.
"""

T = '(v.particle_age / v.particle_lifetime)'
OUT = f'(1 - math.pow(1 - {T}, 3))'     # fast start, soft end
FADE = f'(1 - {T})'
FADE2 = f'(1 - {T} * {T})'
ONCE = {'minecraft:emitter_lifetime_once': {'active_time': 0.05}}


def build(particle, uv):
    def bill(size, cell, mode='rotate_xyz', extra=None):
        b = {'size': size if isinstance(size, list) else [size, size], 'facing_camera_mode': mode, 'uv': uv(cell)}
        if extra:
            b.update(extra)
        return b

    def tint(color):
        return {'minecraft:particle_appearance_tinting': {'color': color}}

    def spin(rate=0, start='math.random(0, 360)'):
        return {'minecraft:particle_initial_spin': {'rotation': start, 'rotation_rate': rate}}

    def flat(ident, cell, r0, r1, life, color, material='particles_add', y=0.08, rate=0, n=1, delay=None):
        """A decal on the ground that grows from r0 to r1 blocks."""
        size = f'{r0} + ({r1} - {r0}) * {OUT}'
        particle(ident, {
            'minecraft:emitter_rate_instant': {'num_particles': n}, **ONCE,
            'minecraft:emitter_shape_point': {'offset': [0, y, 0]},
            'minecraft:particle_lifetime_expression': {'max_lifetime': life},
            **spin(rate),
            'minecraft:particle_appearance_billboard': bill(size, cell, 'emitter_transform_xz'),
            **tint(color),
        }, material)

    def flash(ident, cell, r0, r1, life, color, material='particles_add', y=0.0, rate=0, start='math.random(0, 360)'):
        """One picture facing the camera."""
        particle(ident, {
            'minecraft:emitter_rate_instant': {'num_particles': 1}, **ONCE,
            'minecraft:emitter_shape_point': {'offset': [0, y, 0]},
            'minecraft:particle_lifetime_expression': {'max_lifetime': life},
            **spin(rate, start),
            'minecraft:particle_appearance_billboard': bill(f'{r0} + ({r1} - {r0}) * {OUT}', cell),
            **tint(color),
        }, material)

    def burst(ident, cell, n, speed, life, size, color, material='particles_add', g=0.0, drag=4.0, radius=0.15, y=0.0,
              mode='rotate_xyz', shape='sphere', spinning=True, up=0.0, bounce=False, lit=False):
        c = {
            'minecraft:emitter_rate_instant': {'num_particles': n}, **ONCE,
            'minecraft:particle_initial_speed': speed,
            'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, g, 0], 'linear_drag_coefficient': drag},
            'minecraft:particle_lifetime_expression': {'max_lifetime': life},
            'minecraft:particle_appearance_billboard': bill(size, cell, mode),
            **tint(color),
        }
        if shape == 'disc':
            c['minecraft:emitter_shape_disc'] = {'radius': radius, 'plane_normal': 'y', 'direction': 'outwards', 'offset': [0, y, 0]}
        else:
            c['minecraft:emitter_shape_sphere'] = {'radius': radius, 'direction': 'outwards', 'offset': [0, y, 0]}
        if spinning and mode == 'rotate_xyz':
            c.update(spin('math.random(-220, 220)'))
        if bounce:
            c['minecraft:particle_motion_collision'] = {'collision_radius': 0.06, 'coefficient_of_restitution': 0.35,
                                                        'collision_drag': 6}
        if lit:
            c['minecraft:particle_appearance_lighting'] = {}
        particle(ident, c, material)

    white = [1.0, 1.0, 1.0, FADE]

    # ------------------------------------------------------------------ hits
    flash('spidey:impact_flash', 'impact', 0.35, 1.05, 0.18, [1.0, 1.0, 1.0, FADE2], 'particles_blend')
    flash('spidey:fx_hit_ring', 'ring', 0.15, 1.3, 0.22, [1.0, 0.92, 0.75, FADE])
    burst('spidey:hit_spark', 'streak', 11, 'math.random(5, 10)', 'math.random(0.14, 0.3)', [f'0.3 * {FADE}', f'0.09 * {FADE}'],
          [1.0, 0.86, 0.5, 1.0], drag=8, mode='lookat_direction')
    burst('spidey:fx_star', 'flare', 1, 0, 0.14, f'0.75 * {FADE}', [1.0, 0.95, 0.8, 1.0], radius=0.01)
    burst('spidey:hit_spark_dark', 'goo2', 12, 'math.random(3, 7)', 'math.random(0.3, 0.6)', f'0.2 * {FADE}', [1, 1, 1, 1],
          'particles_blend', g=-12, drag=2.5, lit=False)
    flash('spidey:fx_goo_flash', 'ring_goo', 0.2, 1.15, 0.22, [1, 1, 1, FADE2], 'particles_blend')

    # ------------------------------------------------------------------ slams
    flat('spidey:shockwave', 'ring', 0.4, 4.2, 0.42, [1.0, 0.95, 0.85, FADE])
    flat('spidey:fx_dust_ring', 'ring_dust', 0.6, 4.6, 0.75, [0.85, 0.8, 0.72, f'0.85 * {FADE}'], 'particles_blend', y=0.14, rate=30)
    burst('spidey:fx_chips', 'shard', 16, 'math.random(4, 8)', 'math.random(0.6, 1.1)', 'math.random(0.07, 0.17)',
          ['0.42 + v.particle_random_1 * 0.2', '0.4 + v.particle_random_1 * 0.2', '0.4 + v.particle_random_1 * 0.18', 1], 'particles_alpha',
          g=-18, drag=0.6, y=0.2, bounce=True, lit=True)
    flat('spidey:fx_crack', 'crack', 1.2, 2.4, 1.6, [1, 1, 1, f'math.clamp(2.0 - {T} * 2.0, 0, 1)'], 'particles_blend', y=0.03)
    particle('spidey:fx_dust_puff', {
        'minecraft:emitter_rate_instant': {'num_particles': 12}, **ONCE,
        'minecraft:emitter_shape_disc': {'radius': 1.0, 'plane_normal': 'y', 'direction': 'outwards', 'offset': [0, 0.25, 0]},
        'minecraft:particle_initial_speed': 'math.random(2, 5)',
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 1.2, 0], 'linear_drag_coefficient': 3.5},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.6, 1.1)'},
        **spin('math.random(-60, 60)'),
        'minecraft:particle_appearance_billboard': bill(f'0.3 + 0.7 * {T}', 'smoke'),
        **tint([0.78, 0.74, 0.68, f'0.55 * {FADE}']),
    }, 'particles_blend')
    flat('spidey:shockwave_dark', 'ring_goo', 0.5, 4.4, 0.5, [1, 1, 1, FADE2], 'particles_blend', y=0.1, rate=50)
    flat('spidey:fx_ring_violet', 'ring', 0.4, 5.2, 0.4, [0.62, 0.2, 1.0, FADE], y=0.12)
    burst('spidey:fx_goo_chunks', 'goo', 22, 'math.random(5, 10)', 'math.random(0.6, 1.2)', 'math.random(0.1, 0.26)', [1, 1, 1, 1],
          'particles_blend', g=-17, drag=0.8, y=0.4, bounce=True)

    # ------------------------------------------------------------------ smoke, explosions
    particle('spidey:smoke', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 5, 'max_particles': 24},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_disc': {'radius': 0.8, 'plane_normal': 'y', 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 'math.random(1.0, 2.0)',
        'minecraft:particle_motion_dynamic': {'linear_acceleration': ['math.sin(v.particle_age * 40) * 0.3', 0.2, 0.15]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(3.5, 5.5)'},
        **spin('math.random(-25, 25)'),
        'minecraft:particle_appearance_billboard': bill('0.6 + v.particle_age * 0.5', 'smoke'),
        **tint([0.2, 0.18, 0.19, f'0.62 * {FADE} * math.clamp(v.particle_age * 4, 0, 1)']),
    }, 'particles_blend')
    flash('spidey:fx_boom_flash', 'glow', 0.8, 4.4, 0.2, [1.0, 0.85, 0.6, FADE], y=0.8)
    particle('spidey:fx_fireball', {
        'minecraft:emitter_rate_instant': {'num_particles': 18}, **ONCE,
        'minecraft:emitter_shape_sphere': {'radius': 0.5, 'direction': 'outwards', 'offset': [0, 0.6, 0]},
        'minecraft:particle_initial_speed': 'math.random(2, 6)',
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 2.5, 0], 'linear_drag_coefficient': 3.4},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.9)'},
        **spin('math.random(-120, 120)'),
        'minecraft:particle_appearance_billboard': bill(f'0.35 + 0.8 * {T}', 'smoke2'),
        **tint([f'math.lerp(1.0, 0.16, math.clamp({T} * 1.3, 0, 1))', f'math.lerp(0.72, 0.13, math.clamp({T} * 1.6, 0, 1))',
                f'math.lerp(0.28, 0.13, math.clamp({T} * 2.2, 0, 1))', FADE2]),
    }, 'particles_blend')
    burst('spidey:fx_embers', 'ember', 26, 'math.random(5, 11)', 'math.random(0.5, 1.2)', f'0.13 * {FADE}', [1, 1, 1, 1], g=-6, drag=2.2, y=0.6)

    # ------------------------------------------------------------------ blades
    flash('spidey:claw_slash', 'rake', 0.75, 1.15, 0.2, [0.86, 0.93, 1.0, FADE2], start='math.random(-40, 40)')
    flash('spidey:katana_slash', 'crescent', 0.9, 1.7, 0.2, [1.0, 0.62, 0.55, FADE2], rate=-300)
    flash('spidey:fx_slash_white', 'crescent', 0.7, 1.5, 0.18, [1.0, 1.0, 1.0, FADE2], rate=-260)
    burst('spidey:fx_metal', 'streak', 8, 'math.random(4, 9)', 'math.random(0.15, 0.4)', [f'0.2 * {FADE}', f'0.05 * {FADE}'],
          [1.0, 0.82, 0.45, 1.0], drag=3, g=-12, mode='lookat_direction')
    flash('spidey:muzzle', 'impact', 0.14, 0.4, 0.07, [1.0, 0.9, 0.6, 1.0], 'particles_add')

    # ------------------------------------------------------------------ webs
    flash('spidey:fx_web_net', 'web_disc', 0.4, 2.1, 0.42, [1, 1, 1, f'math.clamp(1.7 - {T} * 1.7, 0, 1)'], 'particles_blend', rate=60)
    burst('spidey:web_burst', 'splat', 18, 'math.random(3, 8)', 'math.random(0.5, 0.9)', f'0.28 * {FADE}', [1, 1, 1, 1], 'particles_blend',
          g=-7, drag=3)
    flash('spidey:fx_splat_big', 'splat', 0.2, 0.62, 0.45, [1, 1, 1, f'math.clamp(2.0 - {T} * 2.0, 0, 1)'], 'particles_blend')
    burst('spidey:web_splat', 'web', 9, 'math.random(1.5, 4)', 'math.random(0.25, 0.5)', f'0.06 * {FADE}', [1, 1, 1, 1], 'particles_blend',
          g=-9, drag=1.5)
    burst('spidey:wrap', 'splat', 5, 'math.random(0.3, 0.9)', 'math.random(0.6, 1.0)', 'math.random(0.22, 0.4)',
          [1, 1, 1, FADE2], 'particles_blend', radius=0.45)
    # wind rushing past at speed: long thin lines along the direction in v.d
    particle('spidey:wind', {
        'minecraft:emitter_rate_instant': {'num_particles': 1}, **ONCE,
        'minecraft:emitter_shape_point': {'direction': ['v.d.x', 'v.d.y', 'v.d.z']},
        'minecraft:particle_initial_speed': 'v.speed ?? 14',
        'minecraft:particle_motion_dynamic': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.22},
        'minecraft:particle_appearance_billboard': bill(['0.9 + (v.speed ?? 14) * 0.03', 0.016], 'slash', 'lookat_direction'),
        **tint([1.0, 1.0, 1.0, f'0.55 * math.sin({T} * 180)']),
    }, 'particles_blend')
    # the thread that stays behind for a moment after letting go
    burst('spidey:trail', 'glow', 1, 0, 0.42, f'0.085 * {FADE}', [1, 1, 1, f'0.8 * {FADE}'], 'particles_blend', radius=0.01, spinning=False)

    # ------------------------------------------------------------------ symbiote
    particle('spidey:goo_spiral', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 90, 'max_particles': 160},
        'minecraft:emitter_lifetime_once': {'active_time': 0.9},
        'minecraft:emitter_shape_point': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.8},
        **spin('math.random(-200, 200)'),
        'minecraft:particle_motion_parametric': {'relative_position': [
            'math.cos(v.particle_random_1 * 360 + v.particle_age * 520) * (1.5 - v.particle_age * 1.6)', 'v.particle_age * 2.6 * (0.4 + v.particle_random_2)',
            'math.sin(v.particle_random_1 * 360 + v.particle_age * 520) * (1.5 - v.particle_age * 1.6)']},
        'minecraft:particle_appearance_billboard': bill('0.09 + v.particle_random_3 * 0.13', 'goo'),
    }, 'particles_blend')
    burst('spidey:tendril', 'strand', 16, 'math.random(5, 9)', 'math.random(0.3, 0.55)', [f'0.16 * {FADE}', f'0.6 * {FADE}'], [1, 1, 1, 1],
          'particles_blend', drag=4, y=1.0, spinning=True)
    # the spike field: strands bursting up out of the ground
    particle('spidey:fx_spikes', {
        'minecraft:emitter_rate_instant': {'num_particles': 7}, **ONCE,
        'minecraft:emitter_shape_disc': {'radius': 0.7, 'plane_normal': 'y', 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 0,
        'minecraft:particle_motion_dynamic': {},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.4, 0.7)'},
        'minecraft:particle_appearance_billboard': bill([f'0.26 + 0.12 * v.particle_random_1',
                                                         f'(0.75 + v.particle_random_2 * 0.75) * math.clamp(math.sin({T} * 180) * 1.6, 0, 1)'],
                                                        'strand', 'rotate_y'),
    }, 'particles_blend')
    flash('spidey:fx_dark_flash', 'glow', 0.6, 3.6, 0.25, [0.45, 0.1, 0.8, FADE], y=1.0)

    # ------------------------------------------------------------------ electricity
    for name, cell in (('spidey:electric', 'bolt'), ('spidey:fx_bolt2', 'bolt2')):
        particle(name, {
            'minecraft:emitter_rate_instant': {'num_particles': 5}, **ONCE,
            'minecraft:emitter_shape_sphere': {'radius': 0.45, 'direction': 'outwards', 'offset': [0, 1.0, 0]},
            'minecraft:particle_initial_speed': 0.5,
            'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.08, 0.26)'},
            **spin(0),
            'minecraft:particle_appearance_billboard': bill(['0.45 + v.particle_random_1 * 0.45', '0.3 + v.particle_random_2 * 0.3'], cell),
            **tint([0.55, 0.88, 1.0, 1.0]),
        }, 'particles_add')
    flat('spidey:electric_ring', 'ring', 0.4, 5.5, 0.4, [0.35, 0.8, 1.0, FADE], y=0.2)
    flat('spidey:goblin_ring', 'ring', 0.4, 4.5, 0.45, [0.4, 1.0, 0.3, FADE], y=0.2)
    # danger zone on the ground: pulses, then vanishes when the attack lands
    flat('spidey:telegraph', 'rune', 2.9, 3.05, 0.5, [1.0, 0.2, 0.12, f'0.65 + 0.35 * math.sin({T} * 720)'], y=0.12, rate=90)
    flash('spidey:pumpkin', 'pumpkin', 0.3, 0.3, 0.09, [1, 1, 1, 1], 'particles_blend', start=0)
    flash('spidey:razor_bat', 'bat', 0.42, 0.42, 0.09, [1, 1, 1, 1], 'particles_blend', start=0)

    # ------------------------------------------------------------------ Doom: green science and older magic
    doom = [0.2, 1.0, 0.45]
    flat('spidey:force_ring', 'hex', 0.6, 6.0, 0.45, [*doom, FADE], y=0.25, rate=80)
    flash('spidey:force_burst', 'hex', 0.3, 1.2, 0.25, [*doom, FADE], rate=160)
    flat('spidey:doom_rune', 'rune', 0.3, 3.4, 1.0, [*doom, f'math.clamp(1.6 - {T} * 1.6, 0, 1)'], y=0.1, rate=70)
    burst('spidey:doom_bolt', 'flare', 1, 0, 0.12, 0.42, [*doom, 1.0], radius=0.01)
    burst('spidey:doom_spark', 'streak', 14, 'math.random(4, 9)', 'math.random(0.15, 0.35)', [f'0.3 * {FADE}', f'0.08 * {FADE}'], [*doom, 1.0],
          drag=6, mode='lookat_direction')
    particle('spidey:siphon_beam', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 26, 'max_particles': 60},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_disc': {'radius': 0.3, 'plane_normal': 'y'},
        'minecraft:particle_initial_speed': 0,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': [0, 26, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.6},
        'minecraft:particle_appearance_billboard': bill(['0.16', '0.16 + v.particle_age * 1.2'], 'glow', 'rotate_y'),
        **tint([*doom, 0.9]),
    }, 'particles_add')
    particle('spidey:heart_glow', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 16, 'max_particles': 40},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_sphere': {'radius': 1.6, 'direction': 'inwards', 'surface_only': True, 'offset': [0, 1.4, 0]},
        'minecraft:particle_initial_speed': 1.4,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 1.0},
        'minecraft:particle_appearance_billboard': bill(f'0.16 * {FADE}', 'rift'),
        **tint(['0.6 + v.particle_random_1 * 0.4', 0.85, '0.55 + v.particle_random_2 * 0.45', 1.0]),
    }, 'particles_add')

    # ------------------------------------------------------------------ Battleworld
    flat('spidey:gamma_ring', 'ring_dust', 0.5, 6.0, 0.6, [0.4, 1.0, 0.25, FADE], y=0.2)
    burst('spidey:gamma_spark', 'dot', 18, 'math.random(3, 7)', 'math.random(0.4, 0.9)', f'0.14 * {FADE}', [0.45, 1.0, 0.25, 1], g=-3, drag=2.5, y=0.6)
    flat('spidey:time_rune', 'rune', 0.4, 4.0, 1.2, [1.0, 0.78, 0.25, f'math.clamp(1.6 - {T} * 1.6, 0, 1)'], y=0.1, rate=-120)
    burst('spidey:time_sand', 'grain', 24, 'math.random(1, 4)', 'math.random(0.6, 1.2)', f'0.12 * {FADE}', [1.0, 0.82, 0.4, 1], 'particles_blend', g=-2,
          drag=2, y=0.8, radius=0.5)
    burst('spidey:thunder_spark', 'streak', 18, 'math.random(6, 12)', 'math.random(0.15, 0.35)', [f'0.36 * {FADE}', f'0.08 * {FADE}'],
          [1.0, 0.92, 0.55, 1.0], drag=6, mode='lookat_direction')
    particle('spidey:battle_mote', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 9, 'max_particles': 50},
        'minecraft:emitter_lifetime_once': {'active_time': 1.0},
        'minecraft:emitter_shape_box': {'half_dimensions': [16, 7, 16], 'direction': [0, 1, 0]},
        'minecraft:particle_initial_speed': 0.4,
        'minecraft:particle_motion_dynamic': {'linear_acceleration': ['math.sin(v.particle_age * 60) * 0.3', 0.1, 0]},
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(3, 5)'},
        'minecraft:particle_appearance_billboard': bill(f'0.07 * math.sin({T} * 180)', 'rift'),
        **tint(['v.r ?? 0.8', 'v.g ?? 0.9', 'v.b ?? 1.0', 0.9]),
    }, 'particles_add')

    # ------------------------------------------------------------------ cosmic
    particle('spidey:cosmic_gather', {
        'minecraft:emitter_rate_steady': {'spawn_rate': 70, 'max_particles': 110},
        'minecraft:emitter_lifetime_once': {'active_time': 1.1},
        'minecraft:emitter_shape_sphere': {'radius': 5, 'direction': 'inwards', 'surface_only': True},
        'minecraft:particle_initial_speed': 5.5,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 0.8},
        'minecraft:particle_appearance_billboard': bill(['0.45', '0.05'], 'streak', 'lookat_direction'),
        **tint(['0.6 + v.particle_random_1 * 0.4', 0.85, 1.0, 1.0]),
    }, 'particles_add')
    flash('spidey:cosmic_nova', 'nova', 0.6, 8.5, 0.6, [1, 1, 1, FADE2], rate=60)
    flat('spidey:fx_ring_cosmic', 'ring', 0.6, 11.0, 0.6, [0.55, 0.85, 1.0, FADE], y=0.2)
    burst('spidey:cosmic_spark', 'rift', 14, 'math.random(2, 6)', 'math.random(0.4, 0.8)', f'0.26 * {FADE}', [0.6, 0.9, 1.0, 1], drag=3)
    # digital tearing around things that come from other universes
    particle('spidey:glitch', {
        'minecraft:emitter_rate_instant': {'num_particles': 5}, **ONCE,
        'minecraft:emitter_shape_box': {'half_dimensions': [0.4, 0.9, 0.4], 'offset': [0, 0.9, 0], 'direction': 'outwards'},
        'minecraft:particle_initial_speed': 0.3,
        'minecraft:particle_lifetime_expression': {'max_lifetime': 'math.random(0.06, 0.3)'},
        'minecraft:particle_appearance_billboard': bill(['0.3 + v.particle_random_1 * 0.4', '0.25 + v.particle_random_2 * 0.3'], 'glitch'),
    }, 'particles_add')
