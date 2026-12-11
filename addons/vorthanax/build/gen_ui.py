"""HUD boss-bar overlay: each boss (recognised by its name in the vanilla boss_bars collection)
gets an animated aura, its own bar fill and an ornate frame drawn over the vanilla bar.
Only vanilla UI features are used (collection + view bindings, flip_book uv animation),
so it works on every platform with no experiments."""
import math, os
import numpy as np
from PIL import Image

NS = 'vorthanax'
AW, AH = 230, 21          # overlay size (UI px); the vanilla bar (182x5) sits at x 24..206, y 8..13
BX, BY, BW, BH = 24, 8, 182, 5
FRAMES = 8

THEMES = {
    # name fragment matched in #bossName, palettes
    'void': dict(match='Vorthanax', dark=(18, 8, 28), outline=(12, 4, 20), trim=(86, 40, 140), trim_hi=(200, 120, 255),
                 fill=[(54, 12, 92), (112, 34, 186), (176, 70, 236), (232, 150, 255)], glow=(190, 90, 255),
                 glow2=(255, 120, 220), orn='wing', gem=(214, 110, 255)),
    'ember': dict(match='Pyrathrax', dark=(26, 8, 4), outline=(16, 4, 2), trim=(140, 50, 16), trim_hi=(255, 170, 70),
                  fill=[(110, 20, 6), (196, 58, 14), (240, 120, 30), (255, 214, 110)], glow=(255, 110, 30),
                  glow2=(255, 220, 90), orn='flame', gem=(255, 160, 50)),
    'titan': dict(match='Gorgauth', dark=(20, 14, 12), outline=(10, 6, 6), trim=(70, 58, 56), trim_hi=(150, 132, 120),
                  fill=[(80, 22, 8), (170, 52, 12), (226, 98, 20), (255, 170, 60)], glow=(255, 80, 20),
                  glow2=(255, 150, 40), orn='horn', gem=(255, 120, 30)),
    # the Wither Lord (gen_witherlord.py): soul fire in a tarnished gold crown
    'soul': dict(match='Wither Lord', dark=(8, 14, 18), outline=(6, 6, 10), trim=(140, 104, 40), trim_hi=(246, 226, 160),
                 fill=[(8, 58, 64), (22, 134, 134), (62, 200, 192), (196, 252, 246)], glow=(60, 220, 210),
                 glow2=(170, 110, 230), orn='crown', gem=(108, 224, 214)),
}


def _hash(x, y, s):
    h = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xffffffff
    h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff
    return (h ^ (h >> 16)) / 0xffffffff


def _vnoise(x, y, s):
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = _hash(x0, y0, s), _hash(x0 + 1, y0, s)
    c, d = _hash(x0, y0 + 1, s), _hash(x0 + 1, y0 + 1, s)
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy


def _rect_dist(x, y):
    """distance from pixel centre to the bar rectangle (0 inside)"""
    dx = max(BX - (x + 0.5), 0, (x + 0.5) - (BX + BW))
    dy = max(BY - (y + 0.5), 0, (y + 0.5) - (BY + BH))
    return math.hypot(dx, dy)


def aura(th, rage=False):
    """flip book, frames laid out left to right"""
    img = np.zeros((AH, AW * FRAMES, 4), np.uint8)
    g1, g2 = np.array(th['glow'], float), np.array(th['glow2'], float)
    for f in range(FRAMES):
        ph = f / FRAMES
        for y in range(AH):
            for x in range(AW):
                d = _rect_dist(x, y)
                if d <= 0.01 or d > 9:
                    continue
                # flames licking upwards, looping over the 8 frames
                n = _vnoise(x * 0.22, (y + ph * 16) * 0.35, 3 if not rage else 7)
                n2 = _vnoise(x * 0.5 + 40, (y + ph * 32) * 0.6, 11)
                up = 1.25 if y < BY else 0.8
                k = max(0.0, 1.0 - d / (6.5 * up)) * (0.55 + 0.6 * n) + 0.25 * n2 * max(0, 1 - d / 4)
                if rage:
                    k *= 1.25
                k = min(1.0, k)
                if k < 0.18:
                    continue
                lv = min(4, int(k * 5))          # pixel-art: 4 alpha steps
                a = [0, 70, 120, 170, 215][lv]
                col = g1 + (g2 - g1) * min(1.0, k * 1.1 if not rage else k * 1.4)
                img[y, f * AW + x] = (*col.astype(int), a)
        # sparks
        for i in range(10):
            sx = int(_hash(i, f // 2, 5) * AW)
            sy = int((_hash(i, 9, 5) * AH - ph * AH * 1.5) % AH)
            if _rect_dist(sx, sy) > 1.5:
                img[sy, f * AW + sx] = (*th['glow2'], 230)
    return Image.fromarray(img, 'RGBA')


def fill(th):
    img = np.zeros((BH, BW, 4), np.uint8)
    pal = [np.array(c, float) for c in th['fill']]
    for y in range(BH):
        for x in range(BW):
            t = x / (BW - 1)
            i = min(2, int(t * 3))
            c = pal[i] + (pal[i + 1] - pal[i]) * (t * 3 - i) * 0.6
            if y == 0:
                c = pal[3] * 0.85 + c * 0.15
            elif y == BH - 1:
                c = c * 0.62
            # scale / crack pattern
            if th['orn'] == 'horn':
                if _vnoise(x * 0.4, y * 0.9, 21) > 0.72:
                    c = c * 0.45
            elif (x + (y % 2) * 3) % 6 == 0 and 0 < y < BH - 1:
                c = c * 0.78
            img[y, x] = (*np.clip(c, 0, 255).astype(int), 255)
    return Image.fromarray(img, 'RGBA')


def back(th):
    img = np.zeros((BH, BW, 4), np.uint8)
    d = np.array(th['dark'], float)
    for y in range(BH):
        for x in range(BW):
            c = d * (0.8 + 0.35 * _vnoise(x * 0.5, y, 31))
            img[y, x] = (*np.clip(c, 0, 255).astype(int), 235)
    return Image.fromarray(img, 'RGBA')


def frame(th):
    img = np.zeros((AH, AW, 4), np.uint8)
    o, tr, hi = th['outline'], th['trim'], th['trim_hi']

    def put(x, y, c, a=255):
        if 0 <= x < AW and 0 <= y < AH:
            img[y, x] = (*c, a)
    # border round the bar
    for x in range(BX - 2, BX + BW + 2):
        put(x, BY - 2, o); put(x, BY + BH + 1, o)
        put(x, BY - 1, tr if x % 7 else hi); put(x, BY + BH, tr)
    for y in range(BY - 2, BY + BH + 2):
        put(BX - 2, y, o); put(BX + BW + 1, y, o)
        put(BX - 1, y, tr); put(BX + BW, y, tr)
    # end ornaments (mirrored)
    for side in (-1, 1):
        cx = BX - 3 if side < 0 else BX + BW + 2
        for i in range(21):
            xx = cx + side * i
            if th['orn'] == 'wing':        # folded dragon wing: arm bone on top, three finger bones, scalloped membrane
                arm = BY - 1 - min(i, 10) * 0.55 + max(0, i - 10) * 0.15
                tipy = arm
                lo = BY + BH - 0.12 * i - 2.2 * abs(math.sin(i / 7 * math.pi))
                for y in range(int(round(tipy)), int(round(lo)) + 1):
                    fing = any(abs(y - (arm + (i - f0) * k)) < 0.6 for f0, k in ((0, 0.32), (0, 0.62), (0, 0.95)))
                    c = hi if fing else (tr if (i + y) % 4 else th['gem'])
                    if y == int(round(lo)) or i == 20:
                        c = o
                    put(xx, y, c)
                put(xx, int(round(tipy)) - 1, o)
                if i in (10, 20):
                    put(xx, int(round(tipy)) - 2, hi)
            elif th['orn'] == 'flame':     # flame tongues
                h = int(6 + 4 * abs(math.sin(i * 0.7)) - i * 0.25)
                for y in range(BY + BH - h - 2, BY + BH + 1):
                    if y < BY + BH + 1 - (20 - i) * 0.4 - h and i > 14:
                        continue
                    k = (y - (BY + BH - h - 2)) / max(1, h + 2)
                    c = th['glow2'] if k < 0.35 else (th['gem'] if k < 0.7 else tr)
                    put(xx, y, c)
                put(xx, BY + BH + 1, o)
            elif th['orn'] == 'crown':     # a crown band with four spires, each tipped with a soul gem
                band = BY + BH - 4
                for y in range(band, BY + BH + 2):
                    put(xx, y, o if y in (band, BY + BH + 1) or i == 20 else (hi if (i + y) % 5 == 0 else tr))
                for s0, h in ((3, 8), (8, 10), (13, 8), (18, 5)):
                    d = abs(i - s0)
                    if d > 2:
                        continue
                    top = band - h + d * 2
                    for y in range(top, band):
                        put(xx, y, o if (y == top or d == 2) else (hi if d == 0 else tr))
                    if d == 0:
                        put(xx, top, th['gem'])
                        put(xx, top - 1, o)
            else:                          # jagged rock horns
                h = int(3 + 6 * (1 - abs(i - 10) / 10) + (2 if i % 4 == 0 else 0))
                if i > 17:
                    h = max(0, h - (i - 17) * 3)
                for y in range(BY + BH - h, BY + BH + 2):
                    put(xx, y, o if y == BY + BH - h else (hi if (i * 3 + y) % 7 == 0 else tr))
    # small gem under the middle of the bar
    mx = BX + BW // 2
    for dx in range(-3, 4):
        for dy in range(0, 4):
            if abs(dx) + dy <= 3:
                put(mx + dx, BY + BH + 2 + dy, o if abs(dx) + dy == 3 else (th['gem'] if dy < 2 else tr))
    put(mx, BY + BH + 3, (255, 255, 255))
    return Image.fromarray(img, 'RGBA')


def write_textures(rp):
    d = f'{rp}/textures/ui/{NS}'
    os.makedirs(d, exist_ok=True)
    for k, th in THEMES.items():
        aura(th).save(f'{d}/bossbar_aura_{k}.png')
        aura(th, rage=True).save(f'{d}/bossbar_rage_{k}.png')
        fill(th).save(f'{d}/bossbar_fill_{k}.png')
        back(th).save(f'{d}/bossbar_back_{k}.png')
        frame(th).save(f'{d}/bossbar_frame_{k}.png')


def _has(s):
    return f"(not ((#vtx_name - '{s}') = #vtx_name))"


def hud_screen():
    name_bind = {"binding_type": "collection", "binding_collection_name": "boss_bars", "binding_name": "#bossName",
                 "binding_name_override": "#vtx_name"}
    D = {"namespace": "hud"}
    D["boss_health_panel"] = {"modifications": [
        {"array_name": "controls", "operation": "insert_back", "value": [{"vtx_boss_overlay@hud.vtx_boss_overlay": {}}]}]}
    D["vtx_aura_anim"] = {"anim_type": "flip_book", "initial_uv": [0, 0], "frame_count": FRAMES, "frame_step": AW,
                          "fps": 10, "reversible": False, "easing": "linear"}
    D["vtx_rage_anim"] = {"anim_type": "flip_book", "initial_uv": [0, 0], "frame_count": FRAMES, "frame_step": AW,
                          "fps": 16, "reversible": False, "easing": "linear"}
    D["vtx_boss_overlay"] = {"type": "panel", "size": [182, 20], "anchor_from": "top_middle", "anchor_to": "top_middle",
                             "layer": 10, "controls": [{f"vtx_theme_{k}@hud.vtx_boss_theme": {"$vtx_theme": k, "$vtx_match": th['match']}}
                                                       for k, th in THEMES.items()]}
    stage2 = f"({_has('Stage II')} and (not {_has('Stage III')}))"
    D["vtx_boss_theme"] = {
        "type": "panel", "size": [AW, AH], "anchor_from": "top_middle", "anchor_to": "top_middle", "offset": [0, 2],
        "bindings": [dict(name_bind), {"binding_type": "view", "source_property_name": _has("$vtx_match"),
                                       "target_property_name": "#visible"}],
        "controls": [
            {"aura": {"type": "image", "texture": f"textures/ui/{NS}/bossbar_aura_$vtx_theme", "size": [AW, AH],
                      "uv_size": [AW, AH], "uv": "@hud.vtx_aura_anim", "disable_anim_fast_forward": True, "layer": 0,
                      "alpha": 0.9}},
            {"rage": {"type": "image", "texture": f"textures/ui/{NS}/bossbar_rage_$vtx_theme", "size": [AW, AH],
                      "uv_size": [AW, AH], "uv": "@hud.vtx_rage_anim", "disable_anim_fast_forward": True, "layer": 1,
                      "alpha": 0.85,
                      "bindings": [dict(name_bind), {"binding_type": "view", "source_property_name": f"({_has('Stage III')} or {stage2})",
                                                     "target_property_name": "#visible"}]}},
            {"bar_back": {"type": "image", "texture": f"textures/ui/{NS}/bossbar_back_$vtx_theme", "size": [BW, BH],
                          "anchor_from": "top_left", "anchor_to": "top_left", "offset": [BX, BY], "layer": 2}},
            {"bar_fill": {"type": "image", "texture": f"textures/ui/{NS}/bossbar_fill_$vtx_theme", "size": [BW, BH],
                          "anchor_from": "top_left", "anchor_to": "top_left", "offset": [BX, BY], "layer": 3,
                          "clip_direction": "left", "clip_pixelperfect": False,
                          "bindings": [{"binding_name": "#progress_percentage", "binding_name_override": "#clip_ratio",
                                        "binding_type": "collection", "binding_collection_name": "boss_bars"}]}},
            {"frame": {"type": "image", "texture": f"textures/ui/{NS}/bossbar_frame_$vtx_theme", "size": [AW, AH],
                       "layer": 4}},
        ]}
    return D


def preview(path, theme='void', stage=1, pct=0.62, scale=4):
    """picture of the overlay as it looks in game (for the preview sheet)"""
    th = THEMES[theme]
    W, H = AW + 40, AH + 24
    bg = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    au = aura(th).crop((AW * 2, 0, AW * 3, AH))
    bg.alpha_composite(au, (20, 14))
    if stage > 1:
        bg.alpha_composite(aura(th, True).crop((AW * 5, 0, AW * 6, AH)), (20, 14))
    bg.alpha_composite(back(th), (20 + BX, 14 + BY))
    f = fill(th).crop((0, 0, max(1, int(BW * pct)), BH))
    bg.alpha_composite(f, (20 + BX, 14 + BY))
    bg.alpha_composite(frame(th), (20, 14))
    return bg.resize((W * scale, H * scale), Image.NEAREST)
