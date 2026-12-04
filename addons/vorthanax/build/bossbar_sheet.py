"""Preview sheet of the boss bars: each boss's name (no more "Unknown") over its own aura overlay,
drawn with the same textures the resource pack ships.   python3 bossbar_sheet.py"""
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import gen_ui

ROWS = [  # theme, stage, fill, name parts (colour, text)
    ('void', 1, 0.86, [((210, 120, 255), 'Vorthanax'), ((170, 170, 170), ' - '), ((150, 60, 210), 'The Ender Hydra')]),
    ('ember', 2, 0.55, [((255, 170, 40), 'Pyrathrax'), ((170, 170, 170), ' - '), ((210, 120, 255), 'Stage II')]),
    ('titan', 3, 0.24, [((255, 120, 70), 'Gorgauth'), ((170, 170, 170), ' - '), ((255, 85, 85), 'Stage III')]),
]


def main(out):
    W, H = 1600, 900
    bg_src = os.path.join(P.PREVIEW, 'realm_rift_throne.png')
    if os.path.exists(bg_src):
        bg = Image.open(bg_src).convert('RGB').crop((300, 0, 1600, 731)).resize((W, H))   # above the still's title
        bg = ImageEnhance.Brightness(bg.filter(ImageFilter.GaussianBlur(3))).enhance(0.55)
    else:
        bg = Image.new('RGB', (W, H), (20, 12, 30))
    im = bg.convert('RGBA')
    d = ImageDraw.Draw(im)
    f_name = ImageFont.truetype(P.FONT_PIXEL, 34)
    f_cap = ImageFont.truetype(P.FONT_SUB, 30)
    try:
        f_cap.set_variation_by_axes([700])
    except Exception:
        pass
    y = 70
    for theme, stage, pct, name in ROWS:
        bar = gen_ui.preview(None, theme, stage, pct, scale=4)
        x = (W - bar.width) // 2
        # the boss name sits above the bar, like the vanilla HUD
        total = sum(d.textlength(t, font=f_name) for _, t in name)
        tx = (W - total) / 2
        for col, t in name:
            d.text((tx + 3, y + 3), t, font=f_name, fill=(30, 30, 30, 255))
            d.text((tx, y), t, font=f_name, fill=col + (255,))
            tx += d.textlength(t, font=f_name)
        im.alpha_composite(bar, (x, y + 40))
        y += 40 + bar.height + 28
    cap = 'Every boss has a real name and its own animated aura bar  -  no more "Unknown"'
    cw = d.textlength(cap, font=f_cap)
    d.text(((W - cw) / 2 + 2, H - 92), cap, font=f_cap, fill=(0, 0, 0, 200))
    d.text(((W - cw) / 2, H - 94), cap, font=f_cap, fill=(240, 228, 255, 255))
    im.convert('RGB').save(out)
    return out


if __name__ == '__main__':
    print(main(os.path.join(P.PREVIEW, 'boss_bars.png')))
