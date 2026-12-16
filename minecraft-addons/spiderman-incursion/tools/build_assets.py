"""Generate every texture and model into packs/RP."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.dirname(HERE)
RP = os.path.join(ROOT, 'packs', 'RP')

import geo
import icons_hd
import skins
import textures_misc as tm


def out(*p):
    path = os.path.join(RP, *p)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return path


def main():
    # models
    geo.write_all(os.path.join(RP, 'models', 'entity'))

    # suits + suit icons
    for sid, fn in skins.SUITS.items():
        img = fn().img
        img.save(out('textures', 'spidey', 'suits', f'{sid}.png'))
        for piece, icon in tm.suit_icons(img).items():
            icon.save(out('textures', 'spidey', 'items', f'{sid}_{piece}.png'))

    # humanoid mobs
    for mid, fn in skins.MOBS.items():
        fn().img.save(out('textures', 'spidey', 'entity', f'{mid}.png'))

    # creatures / props
    for name, fn in {
        'altered_spider': tm.tex_altered_spider, 'symbiote': tm.tex_symbiote, 'web_ball': tm.tex_web_ball,
        'bullet': tm.tex_bullet, 'rift': tm.tex_rift, 'core': tm.tex_core, 'echo_fragment': tm.tex_echo,
        'meteor': tm.tex_meteor, 'planet': tm.tex_planet, 'wrist_shooters': tm.tex_wrist_shooters,
        'claws': tm.tex_claws, 'katana': tm.tex_katana, 'phone': tm.tex_phone, 'empty': tm.tex_empty,
    }.items():
        fn().save(out('textures', 'spidey', 'entity', f'{name}.png'))

    # item icons
    for name in tm.ICON_ART:
        tm.icon(name).save(out('textures', 'spidey', 'items', f'{name}.png'))
    # high-detail icons for the abilities, the phone and the shooters replace the pixel-art ones
    for name, fn in icons_hd.ICONS.items():
        fn().save(out('textures', 'spidey', 'items', f'{name}.png'))

    # UI
    ui = {'panel': tm.ui_panel(), 'header': tm.ui_header(), 'btn_default': tm.ui_button('default'),
          'btn_hover': tm.ui_button('hover'), 'btn_pressed': tm.ui_button('pressed'), 'btn_locked': tm.ui_button('locked'),
          'body_bg': tm.ui_body_bg(), 'web': tm.ui_web_watermark(), 'logo': tm.ui_logo()}
    for name, img in ui.items():
        img.save(out('textures', 'spidey', 'ui', f'{name}.png'))
    nine = {'panel': (6, [32, 32]), 'header': (3, [64, 16]), 'btn_default': (4, [32, 16]), 'btn_hover': (4, [32, 16]),
            'btn_pressed': (4, [32, 16]), 'btn_locked': (4, [32, 16]), 'body_bg': (3, [16, 16])}
    for name, (n, base) in nine.items():
        with open(out('textures', 'spidey', 'ui', f'{name}.json'), 'w') as f:
            json.dump({'nineslice_size': n, 'base_size': base}, f)
    for name in tm.MENU_ICON_ART:
        tm.menu_icon(name).save(out('textures', 'spidey', 'ui', 'icons', f'{name}.png'))

    tm.particle_atlas().save(out('textures', 'spidey', 'particles.png'))
    print('assets ok')


if __name__ == '__main__':
    main()
