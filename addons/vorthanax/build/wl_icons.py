"""16 x 16 item icons for the Soulspire Expanse and the Wither Lord set, in the pack's icon style (dark outline,
three to four shades per material). Hand-drawn ones are ASCII grids; the armour bodies reuse the silhouettes of
the pack's own Hydra icons, recoloured to blackened iron, tarnished gold and soul fire.

icons() -> {name: PIL image}"""
import os, colorsys
import numpy as np
from PIL import Image
import paths as P

SRC = os.path.join(P.ROOT, 'assets_src', 'textures', 'items')

COL = {
    '.': None,
    'k': (12, 10, 16), 'K': (26, 22, 32),                      # outline / deep shadow
    'i': (38, 38, 52), 'I': (58, 58, 76), 'j': (84, 84, 106), 'J': (116, 116, 140),   # blackened iron
    'g': (98, 70, 26), 'G': (156, 118, 44), 'h': (212, 174, 82), 'H': (246, 230, 168),  # tarnished gold
    's': (12, 82, 88), 'S': (34, 170, 166), 't': (108, 224, 214), 'T': (230, 255, 251),  # soul fire
    'b': (122, 114, 98), 'B': (173, 165, 147), 'w': (226, 220, 204),                    # bone
    'p': (45, 22, 62), 'P': (81, 43, 106),                                               # imperial violet
}

ART = {
    # the locator-bar head: the crowned skull with its soul-fire eyes
    'wp_witherlord': [
        "................",
        "..h..h....h..h..",
        "..hG.hG..Gh.Gh..",
        ".kGhGGhhhhGGhGk.",
        ".kgggggttgggggk.",
        ".kwwwwwwwwwwwwk.",
        ".kwBBwwwwwwBBwk.",
        ".kBkkkBwwBkkkBk.",
        ".kBktkBwwBktkBk.",
        ".kBkkkBwwBkkkBk.",
        ".kbBBBBkkBBBBbk.",
        "..kbBBkKKkBBbk..",
        "..kbwkwkkwkwbk..",
        "...kbwbwwbwbk...",
        "....kkkkkkkk....",
        "................",
    ],
    # the Wither Lord's crown-helm: a closed black helm, soul-lit eye slits, a gold crown of five spires
    'witherlord_helmet': [
        "................",
        ".......hh.......",
        "..h..h.HH.h..h..",
        "..hG.hGhhGh.Gh..",
        ".kgGGGGGGGGGGgk.",
        ".kggggGttGggggk.",
        ".kIjjjjjjjjjjIk.",
        ".kIjJJJJJJJJjIk.",
        ".kIiKKKKKKKKiIk.",
        ".kIiKtTKKTtKiIk.",
        ".kIiKKKKKKKKiIk.",
        ".kIjiIjKKjIijIk.",
        ".kIjiIjKKjIijIk.",
        ".kgIiIkKKkIiIgk.",
        "..kkkk.kk.kkkk..",
        "................",
    ],
    # the Hollow Crown (summons the Wither Lord again): an empty gold crown round a soul flame
    'hollow_crown': [
        "................",
        "................",
        "................",
        "..h....hh....h..",
        ".kHk..kHHk..kHk.",
        ".khGk.khhk.kGhk.",
        ".kGhGkGttGkGhGk.",
        ".kGhhGtTTtGhhGk.",
        ".kgGhhGttGhhGgk.",
        ".kgtGhhhhhhGtgk.",
        ".kgTGhGssGhGTgk.",
        ".kggGGGGGGGGggk.",
        "..kggggggggggk..",
        "...kkkkkkkkkk...",
        "................",
        "................",
    ],
    # Dread Plate (the Wither Lord's armour plating): a riveted black plate with a soul rune
    'dread_plate': [
        "................",
        "................",
        "...kkkkkkkkkk...",
        "..kJjjjjjjjjjk..",
        "..kjhIIIIIIhik..",
        "..kjIIIIIIIIik..",
        "..kjIIIsSIIIik..",
        "..kjIIstTsIIik..",
        "..kjIIIsSIIIik..",
        "..kjIIIstIIIik..",
        "..kjIIIIIIIIik..",
        "..kjhIIIIIIhik..",
        "..kiiiiiiiiiik..",
        "...kkkkkkkkkk...",
        "................",
        "................",
    ],
}

# recolour rules for the reused silhouettes: hue band -> target ramp
RAMPS = {
    'iron': [COL['k'], COL['i'], COL['I'], COL['j'], COL['J']],
    'gold': [COL['g'], COL['G'], COL['h'], COL['H']],
    'soul': [COL['s'], COL['S'], COL['t'], COL['T']],
    'bone': [COL['K'], COL['b'], COL['B'], COL['w']],
}


def _ramp(ramp, lum):
    i = min(len(ramp) - 1, max(0, int(lum * len(ramp))))
    return ramp[i]


def recolour(src, rules):
    """rules: list of (hue_lo, hue_hi, min_sat, ramp name); anything unmatched goes to iron"""
    a = np.asarray(Image.open(os.path.join(SRC, src + '.png')).convert('RGBA')).copy()
    out = a.copy()
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            r, g, b, al = a[y, x]
            if al == 0:
                continue
            h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
            h *= 360
            ramp = 'iron'
            for lo, hi, ms, name in rules:
                if l < 0.2:          # outlines and deep shadow stay black iron
                    break
                if s >= ms and (lo <= h <= hi if lo <= hi else (h >= lo or h <= hi)):
                    ramp = name
                    break
            lum = min(0.999, l * (1.35 if ramp != 'iron' else 1.5))
            out[y, x, :3] = _ramp(RAMPS[ramp], lum)
    return Image.fromarray(out, 'RGBA')


def draw(rows):
    im = np.zeros((16, 16, 4), np.uint8)
    for y, row in enumerate(rows):
        row = (row + '.' * 16)[:16]
        for x, ch in enumerate(row):
            c = COL.get(ch)
            if c:
                im[y, x] = (*c, 255)
    return Image.fromarray(im, 'RGBA')


def icons():
    out = {k: draw(v) for k, v in ART.items()}
    # purple/violet -> soul fire, red -> gold, the rest -> blackened iron
    armour = [(250, 330, 0.25, 'soul'), (340, 25, 0.3, 'gold')]
    out['witherlord_chestplate'] = recolour('hydra_chestplate', armour)
    out['witherlord_leggings'] = recolour('hydra_leggings', armour)
    out['witherlord_boots'] = recolour('hydra_boots', armour)
    # the Soul Key: the Scar Key's shape with a bone shaft and a soul-fire bow
    out['soul_key'] = recolour('scar_key', [(60, 170, 0.25, 'soul'), (10, 50, 0.25, 'bone'), (340, 10, 0.25, 'gold')])
    # Soul Ember: the ember crystal burning with soul fire
    out['soul_ember'] = recolour('ember_crystal', [(0, 70, 0.2, 'soul')])
    return out


if __name__ == '__main__':
    ic = icons()
    W = Image.new('RGBA', (len(ic) * 136, 136), (40, 40, 40, 255))
    for i, (k, im) in enumerate(ic.items()):
        W.alpha_composite(im.resize((128, 128), Image.NEAREST), (i * 136 + 4, 4))
    path = os.path.join(P.PREVIEW, 'dev', 'wl_icons.png')
    W.save(path)
    print(path)
