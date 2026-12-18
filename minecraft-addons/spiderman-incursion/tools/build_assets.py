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
import icons_menu
import skins
import textures_misc as tm
import glyphs
import kit_assets
import ui_ps
import ui_wheel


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

    # henchmen (7 looks)
    import henchmen
    henchmen.build()
    # HD creatures: the altered spider and the symbiote
    import creatures
    creatures.build()

    # humanoid mobs
    for mid, fn in skins.MOBS.items():
        fn().img.save(out('textures', 'spidey', 'entity', f'{mid}.png'))

    # creatures / props
    for name, fn in {
        'web_ball': tm.tex_web_ball,
        'bullet': tm.tex_bullet, 'rift': tm.tex_rift, 'core': tm.tex_core, 'echo_fragment': tm.tex_echo,
        'meteor': tm.tex_meteor, 'planet': tm.tex_planet, 'wrist_shooters': tm.tex_wrist_shooters,
        'claws': tm.tex_claws, 'katana': tm.tex_katana, 'phone': tm.tex_phone, 'empty': tm.tex_empty,
    }.items():
        fn().save(out('textures', 'spidey', 'entity', f'{name}.png'))

    for name, fn in kit_assets.TEXTURES.items():
        fn().save(out('textures', 'spidey', 'entity', f'{name}.png'))

    # item icons
    for name in tm.ICON_ART:
        tm.icon(name).save(out('textures', 'spidey', 'items', f'{name}.png'))
    # high-detail icons for the abilities, the phone and the shooters replace the pixel-art ones
    for name, fn in icons_hd.ICONS.items():
        fn().save(out('textures', 'spidey', 'items', f'{name}.png'))

    # menu tiles: gadgets, suit mods, skill branches, symbiote powers
    for name, img in icons_menu.build().items():
        img.save(out('textures', 'spidey', 'ui', 'menu', f'{name}.png'))

    # UI
    ui = {'panel': tm.ui_panel(), 'header': tm.ui_header(), 'btn_default': tm.ui_button('default'),
          'btn_hover': tm.ui_button('hover'), 'btn_pressed': tm.ui_button('pressed'), 'btn_locked': tm.ui_button('locked'),
          'body_bg': tm.ui_body_bg(), 'web': tm.ui_web_watermark(), 'logo': tm.ui_logo()}
    ui.update({'wheel_bg': ui_wheel.wheel_bg(), 'wheel_btn': ui_wheel.wheel_button('default'),
               'wheel_btn_hover': ui_wheel.wheel_button('hover'), 'wheel_btn_pressed': ui_wheel.wheel_button('pressed')})
    ui.update(ui_ps.textures())
    for name, img in ui.items():
        img.save(out('textures', 'spidey', 'ui', f'{name}.png'))
    for name, (n, base) in ui_ps.NINESLICE.items():
        with open(out('textures', 'spidey', 'ui', f'{name}.json'), 'w') as f:
            json.dump({'nineslice_size': n, 'base_size': list(base)}, f)
    nine = {'panel': (6, [32, 32]), 'header': (3, [64, 16]), 'btn_default': (4, [32, 16]), 'btn_hover': (4, [32, 16]),
            'btn_pressed': (4, [32, 16]), 'btn_locked': (4, [32, 16]), 'body_bg': (3, [16, 16])}
    for name, (n, base) in nine.items():
        with open(out('textures', 'spidey', 'ui', f'{name}.json'), 'w') as f:
            json.dump({'nineslice_size': n, 'base_size': base}, f)
    for name in tm.MENU_ICON_ART:
        tm.menu_icon(name).save(out('textures', 'spidey', 'ui', 'icons', f'{name}.png'))

    tm.particle_atlas().save(out('textures', 'spidey', 'particles.png'))
    # HUD glyphs (bars and icons in the action bar)
    os.makedirs(out('font'), exist_ok=True)
    glyphs.sheet().save(out('font', 'glyph_E6.png'))
    print('assets ok')


if __name__ == '__main__':
    main()
