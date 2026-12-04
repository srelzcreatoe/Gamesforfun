"""Trailer part B: the two realms, rendered from the real structures, block textures, models
and animations that ship in the pack.

  python3 realm_video.py [rift] [abyss] [end]  -> preview/frames_b/<segment>_#####.png
"""
import os, sys, math, random, numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import realm_shots as RS
import scene, fx, stills

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_b')


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def title_alpha(t, t_in, t_out, fade=0.5):
    return ss((t - t_in) / fade) * (1 - ss((t - t_out) / fade))


def save(img, seg, i):
    Image.fromarray(img).save(os.path.join(OUT, f'{seg}_{i:05d}.png'), compress_level=1)


def seg_rift(dur=7.0):
    """orbit around the Throne: Vorthanax hovers, charges, then fires the tri-beam into the arena"""
    random.seed(11)
    sh = RS.Shot(W, H, 'void')
    floor = RS.throne_scene(sh)
    Pt = scene.Particles()
    center = np.array([0.0, floor + 10.0, 258.0])
    target = np.array([24.0, floor, 240.0])
    for i in range(int(dur * FPS)):
        t = i * DT
        a = math.radians(-128 + 34 * ss(t / dur))           # slow orbit
        r = 54 - 8 * ss(t / dur)
        eye = center + np.array([math.sin(a) * r, 6 - 2 * ss(t / dur), math.cos(a) * r])
        hp = (0.0, floor + 14.0 + math.sin(t * 2.2) * 0.6, 266.0)
        beam_w = ss((t - 2.6) / 0.5)
        dyn, mouths = sh.hydra(hp, RS.yaw_to(hp, target), [('hover', t % 1.2, 1.0), ('tri_beam', (t - 2.6) % 1.0, beam_w)],
                               t, 3.0 / 16, 2)
        if i % 2 == 0:   # drifting rift motes
            Pt.emit((random.uniform(-40, 40), floor + random.uniform(2, 26), random.uniform(220, 300)), (0, 0.5, 0), 5, 0.35, 0.2,
                    (1.4, 1.0, 1.8, 1), (0.6, 0.3, 1.0, 0), kind=1)
        if 2.6 <= t < 3.4:   # charge: sparks gather at the mouths
            for s in ('l', 'c', 'r'):
                Pt.emit(mouths[s], (0, 0, 0), 0.15, 1.2 * (t - 2.5), 0.2, (1.8, 1.3, 2.2, 1), (0.8, 0.3, 1.4, 0), kind=0)
        Pt.step(DT)
        if 3.4 <= t < 6.3:   # the beams (segments live 0.07 s, so they are emitted after the step)
            sweep = np.array([math.sin((t - 3.4) * 1.6) * 6, 0, math.cos((t - 3.4) * 1.3) * 3])
            for s in ('l', 'c', 'r'):
                fx.beam(Pt, mouths[s], target + sweep + np.array([{'l': -2.5, 'c': 0, 'r': 2.5}[s], 0.3, 0]), width=0.42)
            if i % 3 == 0:
                fx.burst(Pt, target + sweep, 0.5, n=12)
        img = sh.R.render(tuple(eye), tuple(center), dyn, RS.env_rift(), particles=Pt.array(), fov=60, t=t,
                          shake=((random.random() - .5) * 0.15, (random.random() - .5) * 0.15) if 3.4 <= t < 6.3 else (0, 0))
        al = title_alpha(t, 0.6, 5.8)
        if al > 0:
            img = stills.overlay(img, 'THE SHATTERED RIFT', 'A dimension of its own  ·  floating isles  ·  cloud platforms',
                                 alpha=al, y=0.86, size=72)
        save(img, 'b1_rift', i)
        if i % 30 == 0:
            print('rift', i, flush=True)


def seg_abyss(dur=7.0):
    """push in over the Caldera: Pyrathrax rises from its crouch and roars fire"""
    random.seed(12)
    sh = RS.Shot(W, H, 'ember')
    floor = RS.caldera_scene(sh)
    Pt = scene.Particles()
    hp = (2.0, float(floor), -252.0)
    env0 = RS.env_abyss()
    env0['plight'] = (0.0, floor + 2.0, -238.0)
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / dur)
        eye = np.array([-30.0 + 8 * k, floor + 26 - 5 * k, -192.0 - 12 * k])
        tgt = np.array([2.0, floor + 12 + 2 * k, -252.0])
        yaw = RS.yaw_to(hp, eye) - 14
        weighted = [('ground', 0.0, 1.0)]
        if t >= 2.0:
            weighted.append(('roar', min(t - 2.0, 3.1), 1.0))
        dyn, mouths = sh.hydra(hp, yaw, weighted, t, 3.6 / 16, 2)
        for _ in range(3):   # embers + ash
            Pt.emit((random.uniform(-45, 45), floor + random.uniform(0, 10), random.uniform(-290, -200)), (0, 2.4, 0), 4, 0.3, 0.12,
                    (1.8, 0.9, 0.35, 1), (0.8, 0.15, 0.02, 0), kind=1)
        if 3.0 <= t < 5.0 and i % 2 == 0:
            for s in ('l', 'c', 'r'):
                m = np.array(mouths[s])
                fx.breath(Pt, m, m + np.array([-4, 7, 18]), kind='hell', n=5, speed=12)
        Pt.step(DT)
        env = dict(env0)
        env['plight_col'] = tuple(np.array(env0['plight_col']) * (1.0 + 0.6 * (3.0 <= t < 5.0)))
        sh_amt = 0.25 if 2.2 <= t < 5.0 else 0.0
        img = sh.R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array(), fov=62, t=t,
                          shake=((random.random() - .5) * sh_amt, (random.random() - .5) * sh_amt))
        al = title_alpha(t, 0.5, 6.2)
        if al > 0:
            img = stills.overlay(img, 'PYRATHRAX', 'THE CINDER HYDRA  ·  waits in the Caldera of the Ember Abyss', alpha=al,
                                 y=0.86, size=80, color=(255, 150, 70))
        save(img, 'b2_abyss', i)
        if i % 30 == 0:
            print('abyss', i, flush=True)


def seg_end(dur=4.0):
    """closing card"""
    lines = ['Two realms  ·  three titans  ·  Hydra Armor  ·  six weapons',
             'a pet hydra to hatch, raise, ride and fly between Rift Waypoints',
             'No experimental toggles']
    f_t = ImageFont.truetype(P.FONT_TITLE, 120)
    f_s = ImageFont.truetype(P.FONT_SUB, 30)
    try:
        f_s.set_variation_by_axes([600])
    except Exception:
        pass
    for i in range(int(dur * FPS)):
        t = i * DT
        a = title_alpha(t, 0.2, dur - 0.6, 0.6)
        im = Image.new('RGB', (W, H), (8, 4, 14))
        g = Image.new('RGB', (W, H), (0, 0, 0))
        d = ImageDraw.Draw(g)
        d.ellipse((W / 2 - 420, H / 2 - 260, W / 2 + 420, H / 2 + 200), fill=(70, 30, 110))
        from PIL import ImageFilter
        im = Image.blend(im, g.filter(ImageFilter.GaussianBlur(120)), 0.9 * a)
        d = ImageDraw.Draw(im)
        tw = d.textlength('VORTHANAX', font=f_t)
        d.text(((W - tw) / 2, 190), 'VORTHANAX', font=f_t, fill=tuple(int(c * a) for c in (240, 225, 255)))
        for j, ln in enumerate(lines):
            lw = d.textlength(ln, font=f_s)
            d.text(((W - lw) / 2, 370 + j * 46), ln, font=f_s, fill=tuple(int(c * a) for c in (205, 170, 240)))
        save(np.asarray(im), 'b9_end', i)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    which = sys.argv[1:] or ['rift', 'abyss', 'end']
    if 'rift' in which:
        seg_rift()
    if 'abyss' in which:
        seg_abyss()
    if 'end' in which:
        seg_end()
