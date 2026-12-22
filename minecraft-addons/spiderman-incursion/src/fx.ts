/**
 * Layered effects: playing one of these particles also plays its companions, so every hit in the
 * add-on (yours and theirs) has a flash, a ring, flying chips... without each script asking for them.
 */
export const LAYERS: Record<string, string[]> = {
  'spidey:impact_flash': ['spidey:fx_hit_ring'],
  'spidey:hit_spark': ['spidey:fx_star'],
  'spidey:hit_spark_dark': ['spidey:fx_goo_flash'],
  'spidey:shockwave': ['spidey:fx_dust_ring', 'spidey:fx_chips', 'spidey:fx_crack'],
  'spidey:shockwave_dark': ['spidey:fx_ring_violet', 'spidey:fx_goo_chunks'],
  'spidey:claw_slash': ['spidey:fx_metal'],
  'spidey:katana_slash': ['spidey:fx_metal'],
  'spidey:web_burst': ['spidey:fx_web_net'],
  'spidey:web_splat': ['spidey:fx_splat_big'],
  'spidey:electric': ['spidey:fx_bolt2'],
  'spidey:pumpkin_flash': ['spidey:fx_boom_flash', 'spidey:fx_fireball'],
  'spidey:cosmic_nova': ['spidey:fx_ring_cosmic', 'spidey:cosmic_spark'],
  // a full explosion (not a particle of its own: the first layer is what plays)
  'spidey:fx_fireball': ['spidey:fx_boom_flash', 'spidey:fx_embers'],
};

/** Layers that only make sense on the ground. */
export const GROUND_LAYERS = new Set(['spidey:fx_dust_ring', 'spidey:fx_chips', 'spidey:fx_crack']);
