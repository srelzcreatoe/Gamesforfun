"""Shared vanilla-style materials."""
from modelkit import Mat, ramp

IRON = Mat(ramp('#9aa1a8', 6, 0.45, 1.35), 'metal', base=0.6)
DARK_IRON = Mat(ramp('#5d6168', 6, 0.45, 1.3), 'metal', base=0.55)
GOLD = Mat(ramp('#e2b53c', 6, 0.5, 1.3, hue_shift=0.04), 'metal', base=0.62)
LEATHER = Mat(ramp('#6e4a2c', 6), 'cloth', base=0.55)
DARK_LEATHER = Mat(ramp('#3f2b1c', 6), 'cloth', base=0.55)
WOOD = Mat(ramp('#6b4a2b', 6), 'wood', base=0.55)
BONE = Mat(ramp('#d9d2bd', 6, 0.5, 1.12), 'bone', base=0.62)
IVORY_HORN = Mat(ramp('#d4c6a1', 6, 0.45, 1.15), 'horn', base=0.6, params={'axis': 'y', 'grad': 0.5})
BLACK_HORN = Mat(ramp('#3a3330', 6, 0.5, 1.6), 'horn', base=0.5)
STONE = Mat(ramp('#7d7d7d', 6, 0.5, 1.3), 'stone', base=0.55)
EYE_RED = '#ff3b1f20'       # low alpha => emissive with entity_emissive_alpha
EYE_GOLD = '#ffd23a20'
EYE_SOUL = '#5ff3ff20'
BLACK = '#141010'
WHITE = '#f2efe6'
BLADE = Mat(ramp('#b9c0c6', 6, 0.5, 1.25), 'flat', base=0.62, noise=0.05)
DARK_BLADE = Mat(ramp('#4a4f57', 6, 0.5, 1.4), 'flat', base=0.6, noise=0.05)
