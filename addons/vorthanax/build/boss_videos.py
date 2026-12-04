"""One preview video per boss, rendered from the real models, textures, animations and structures in the
pack, each with its own soundtrack made from the add-on's own sounds.

  python3 boss_videos.py render [pyrathrax] [gorgauth] [cards]   -> new shots in preview/frames_b/
  python3 boss_videos.py assemble [vorthanax] [pyrathrax] [gorgauth] -> preview/<boss>_preview.mp4
  python3 boss_videos.py look                                     -> a few frames of each new shot

The Vorthanax preview reuses the trailer's part A (make_video.py) and its Rift shot (realm_video.py);
Pyrathrax and Gorgauth get new shots around their trailer shots. Cinderwake (cw_video.py) and Skarnox
(sk_video.py) render their whole previews themselves.
"""
import os, sys, glob, math, random, shutil, subprocess, wave, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import realm_shots as RS
import scene, fx, stills
from realm_video import ss, title_alpha, save, W, H, FPS, DT, OUT
from make_trailer import mix_segment, read_wav, SR

HELL_SPARK = ((2.0, 1.2, 0.4, 1.0), (0.9, 0.2, 0.02, 0.0))
EMBER = ((1.8, 0.9, 0.35, 1), (0.8, 0.15, 0.02, 0))


def frames(seg):
    return sorted(glob.glob(os.path.join(OUT, f'{seg}_*.png')))


# ===================================================================== PYRATHRAX: new shots in the Caldera
def seg_py_flight(dur=6.0, only=None):
    """Pyrathrax sweeps low over the Caldera, wings beating, trailing embers"""
    random.seed(21)
    sh = RS.Shot(W, H, 'ember')
    floor = RS.caldera_scene(sh)
    Pt = scene.Particles()
    env0 = RS.env_abyss()
    env0['plight'] = (0.0, floor + 2.0, -238.0)
    p0, p1 = np.array([-70.0, floor + 34.0, -300.0]), np.array([40.0, floor + 22.0, -226.0])
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / dur)
        pos = p0 + (p1 - p0) * (0.1 + 0.85 * t / dur) + np.array([0, math.sin(t * 2.4) * 0.9, 0])
        yaw = RS.yaw_to(pos, pos + (p1 - p0))
        dyn, mouths = sh.hydra(tuple(pos), yaw, [('fly', t % 1.6, 1.0)], t, 3.6 / 16, 2)
        if i % 2 == 0:
            for s in ('l', 'c', 'r'):
                Pt.emit(mouths[s], (random.uniform(-1, 1), -1.5, random.uniform(-1, 1)), 0.8, 0.5, 0.15, *EMBER, kind=1)
        for _ in range(3):
            Pt.emit((random.uniform(-60, 60), floor + random.uniform(0, 10), random.uniform(-310, -200)), (0, 2.4, 0), 4, 0.3, 0.12,
                    *EMBER, kind=1)
        Pt.step(DT)
        eye = np.array([-6.0 + 10 * k, floor + 8.0, -214.0 - 6 * k])          # low on the caldera rim, looking up as it passes
        tgt = pos + np.array([0, -2, 0])
        img = sh.R.render(tuple(eye), tuple(tgt), dyn, env0, particles=Pt.array(), fov=66, t=t)
        al = title_alpha(t, 0.6, 5.2)
        if al > 0:
            img = stills.overlay(img, 'PYRATHRAX', 'THE CINDER HYDRA', alpha=al, y=0.86, size=80, color=(255, 150, 70))
        if only is None or i in only:
            save(img, 'py1_flight', i)
        if i % 30 == 0:
            print('py flight', i, flush=True)


def seg_py_breath(dur=6.5, only=None):
    """hovering low over the Caldera floor it rakes the arena with three streams of hellfire (seen side-on)"""
    random.seed(22)
    sh = RS.Shot(W, H, 'ember')
    floor = RS.caldera_scene(sh)
    Pt = scene.Particles()
    env0 = RS.env_abyss()
    hp = np.array([0.0, floor + 4.0, -263.0])
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / dur)
        pos = hp + np.array([0, math.sin(t * 2.0) * 0.6, 0])
        sw = ss((t - 1.2) / 4.2)
        aim = np.array([-12.0 + 24 * sw, floor, -222.0])
        yaw = RS.yaw_to(pos, np.array([aim[0] * 0.5, 0, aim[2]]))
        lst = [('hover', t % 1.2, 1.0)]
        firing = 1.2 <= t < 5.4
        if t >= 0.8:
            for s_ in ('l', 'c', 'r'):
                lst.append((f'breath_{s_}', min(t - 0.8, 2.0) if not firing else 1.0 + (t % 0.6), 1.0))
        dyn, mouths = sh.hydra(tuple(pos), yaw, lst, t, 3.6 / 16, 3)
        if firing:
            for j, s_ in enumerate(('l', 'c', 'r')):
                m = np.array(mouths[s_])
                tgt = aim + np.array([(j - 1) * 6.0, 0, (j - 1) * 2.0])
                fx.breath(Pt, m, tgt, kind='hell', n=6, speed=40)
                if i % 3 == j:
                    fx.splash(Pt, tgt + np.array([random.uniform(-2, 2), 0.3, random.uniform(-2, 2)]), kind='hell', n=6)
        for _ in range(2):
            Pt.emit((random.uniform(-40, 40), floor + random.uniform(0, 14), random.uniform(-290, -200)), (0, 2.2, 0), 4, 0.3, 0.12,
                    *EMBER, kind=1)
        Pt.step(DT)
        env = dict(env0)
        env['plight'] = (float(aim[0]), floor + 2.0, float(aim[2]))
        env['plight_col'] = tuple(np.array(env0['plight_col']) * (1.0 + 1.4 * firing))
        eye = np.array([-30.0 + 4 * k, floor + 20.0 - 3 * k, -232.0 - 2 * k])   # above the west terrace, side-on
        tgt = np.array([2.0, floor + 14.0, -247.0])
        shk = 0.2 if firing else 0.0
        img = sh.R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array(), fov=72, t=t,
                          shake=((random.random() - .5) * shk, (random.random() - .5) * shk))
        if only is None or i in only:
            save(img, 'py3_breath', i)
        if i % 30 == 0:
            print('py breath', i, flush=True)


# ===================================================================== GORGAUTH: a second shot on the plateau
def seg_go_rampage(dur=7.5, only=None):
    """Gorgauth stomps toward the camera across the Colossus Pit plateau, then vomits a magma breath"""
    import titan_video as TV
    from render import Renderer
    random.seed(23)
    R = Renderer(W, H)
    (op, em, tr), idx = RS.atlases()
    R.load_texture(1, op)
    R.load_texture(3, em)
    R.load_texture(4, tr)
    floor = TV.pit_scene(R, idx)
    T = TV.Titan()
    R.load_texture(0, T.tex[2])
    Pt = scene.Particles()
    env0 = RS.env_abyss()
    start = np.array([TV.PIT[0] - 6.0, float(floor), TV.PIT[1] + 30.0])
    walk_end = 3.2
    for i in range(int(dur * FPS)):
        t = i * DT
        if t < walk_end:
            pos = start + np.array([0, 0, -12.0 * (t / walk_end)])
            lst = [('walk', t)]
        else:
            pos = start + np.array([0, 0, -12.0])
            lst = [('idle', t), ('breath', t - walk_end)]
        sw = ss((t - walk_end - 0.9) / 1.6)
        bt = np.array([pos[0] - 44 + 10 * sw, floor, pos[2] - 16 + 8 * sw])     # the breath rakes the plateau to its right
        yaw = RS.yaw_to(pos, bt) * ss((t - walk_end + 0.2) / 1.0)
        dyn, at = T.mesh(lst, pos, yaw, t)
        if t < walk_end and int(t * FPS) % 24 == 0:              # footfalls
            fx.dust_ring(Pt, pos + np.array([random.uniform(-3, 3), 0.2, -2]), r=2.0, n=30, speed=10)
        breathing = walk_end + 0.9 <= t < walk_end + 2.5
        if breathing:
            m = at('head', 'mouth')
            tgt = bt
            fx.breath(Pt, m, tgt, kind='hell', n=8, speed=44)
            if i % 2 == 0:
                fx.splash(Pt, tgt + np.array([random.uniform(-3, 3), 0.3, random.uniform(-3, 3)]), kind='hell', n=6)
        for _ in range(2):
            Pt.emit((TV.PIT[0] + random.uniform(-50, 50), floor + random.uniform(0, 14), TV.PIT[1] + random.uniform(-40, 60)),
                    (0, 2.2, 0), 4, 0.3, 0.12, *EMBER, kind=1)
        Pt.step(DT)
        k = ss(t / dur)
        eye = np.array([TV.PIT[0] + 18 - 3 * k, floor + 4.5 + 1.5 * k, TV.PIT[1] - 14 + 2 * k])    # low, 3/4 front
        tgt = pos + np.array([-4 - 8 * ss((t - walk_end) / 1.5), 10, -6])
        env = dict(env0)
        env['plight'] = (float(pos[0]), floor + 2.0, float(pos[2]) - 10)
        env['plight_col'] = tuple(np.array(env0['plight_col']) * (1.0 + 1.6 * breathing))
        shk = 0.3 if breathing else (0.12 if t < walk_end else 0.0)
        img = R.render(tuple(eye), tuple(tgt), dyn, env, particles=Pt.array(), fov=64, t=t,
                       shake=((random.random() - .5) * shk, (random.random() - .5) * shk))
        if only is None or i in only:
            save(img, 'go2_rampage', i)
        if i % 30 == 0:
            print('go rampage', i, flush=True)


# ===================================================================== END CARDS
CARDS = {
    'vorthanax': ('VORTHANAX', 'THE ENDER HYDRA', ['Summoned with an Abyssal Egg under the open sky',
                                                     'Lair: the Throne of the Shattered Rift  ·  drops the Void Heart and Hydra Scales'],
                  (205, 120, 255), (60, 26, 96)),
    'pyrathrax': ('PYRATHRAX', 'THE CINDER HYDRA', ['Summoned with an Abyssal Egg in the Caldera of the Ember Abyss',
                                                     'Drops Ember Scales, Ember Crystals and the Ember Heart that wakes Gorgauth'],
                  (255, 150, 70), (96, 30, 10)),
    'gorgauth': ('GORGAUTH', 'THE CINDER COLOSSUS', ['Woken with the Ember Heart at the Colossus Pit of the Ember Abyss',
                                                      'Drops the Titan Core  ·  30 body-part hitboxes, the magma core takes the most'],
                 (255, 160, 60), (90, 34, 8)),
}


def seg_card(boss, last_frame, dur=3.5):
    title, epithet, lines, col, glow = CARDS[boss]
    f_t = ImageFont.truetype(P.FONT_TITLE, 112)
    f_e = ImageFont.truetype(P.FONT_SUB, 34)
    f_s = ImageFont.truetype(P.FONT_SUB, 26)
    for f in (f_e, f_s):
        try:
            f.set_variation_by_axes([650])
        except Exception:
            pass
    base = Image.open(last_frame).convert('RGB') if last_frame else Image.new('RGB', (W, H), (0, 0, 0))
    for i in range(int(dur * FPS)):
        t = i * DT
        k = ss(t / 0.8)
        im = base.filter(ImageFilter.GaussianBlur(10 * k))
        im = Image.blend(im, Image.new('RGB', (W, H), tuple(int(c * 0.35) for c in glow)), 0.75 * k)
        a = title_alpha(t, 0.4, dur + 1, 0.6)
        d = ImageDraw.Draw(im)
        tw = d.textlength(title, font=f_t)
        d.text(((W - tw) / 2, 210), title, font=f_t, fill=tuple(int(c * a) for c in col))
        ew = d.textlength(epithet, font=f_e)
        d.text(((W - ew) / 2, 350), epithet, font=f_e, fill=tuple(int(c * a) for c in (235, 230, 225)))
        for j, ln in enumerate(lines):
            lw = d.textlength(ln, font=f_s)
            d.text(((W - lw) / 2, 430 + j * 40), ln, font=f_s, fill=tuple(int(c * a * 0.85) for c in (235, 230, 225)))
        sub = 'VORTHANAX ADD-ON  ·  no experimental toggles'
        sw = d.textlength(sub, font=f_s)
        d.text(((W - sw) / 2, H - 70), sub, font=f_s, fill=tuple(int(c * a * 0.6) for c in col))
        save(np.asarray(im), f'card_{boss}', i)


# ===================================================================== ASSEMBLY
# per boss: list of (segment name or 'A', sound events) - events as in make_trailer.mix_segment
PLAN = {
    'vorthanax': [('A', None),
                  ('b1_rift', [(0.0, 'realm_ambient', 0.45, 7.0), (0.3, 'roar_void', 0.45), (0.5, 'wing_flap', 0.5),
                               (1.7, 'wing_flap', 0.45), (2.5, 'beam_charge', 0.8), (3.4, 'beam_loop', 0.65, 6.3),
                               (3.6, 'rift_zap', 0.5), (4.7, 'rift_zap', 0.45), (5.6, 'rift_lightning', 0.5)]),
                  ('card_vorthanax', [(0.1, 'roar_void', 0.5), (0.1, 'death_blast', 0.25)])],
    'pyrathrax': [('py1_flight', [(0.0, 'realm_ambient', 0.4, 6.0), (0.2, 'wing_flap', 0.6), (0.9, 'wing_flap', 0.55),
                                  (1.6, 'wing_flap', 0.55), (2.3, 'wing_flap', 0.6), (3.0, 'wing_flap', 0.55),
                                  (3.4, 'roar_hell', 0.6, None, 1.05), (3.7, 'wing_flap', 0.6), (4.4, 'wing_flap', 0.55),
                                  (5.1, 'wing_flap', 0.5)]),
                  ('b2_abyss', [(0.0, 'realm_ambient', 0.35, 7.0), (0.8, 'stomp', 0.6), (2.0, 'roar_hell', 1.0), (3.0, 'quake', 0.4)]),
                  ('py3_breath', [(0.0, 'realm_ambient', 0.35, 6.5), (0.2, 'wing_flap', 0.45), (0.9, 'roar_hell', 0.55, None, 1.15),
                                  (1.2, 'beam_loop', 0.6, 5.4, 0.62), (1.25, 'roar_hell', 0.35, None, 0.8), (2.0, 'stomp', 0.35),
                                  (3.3, 'stomp', 0.4), (4.5, 'stomp', 0.35)]),
                  ('card_pyrathrax', [(0.1, 'roar_hell', 0.45), (0.1, 'death_blast', 0.25)])],
    'gorgauth': [('b3_titan', [(0.0, 'realm_ambient', 0.3, 8.6), (0.1, 'quake', 0.6, None, 0.8), (1.5, 'quake', 0.55, None, 0.7),
                               (2.4, 'stomp', 0.55, None, 0.7), (3.4, 'stomp', 0.6, None, 0.65), (4.5, 'roar_alpha', 1.0, None, 0.78),
                               (4.6, 'roar_hell', 0.5, None, 0.7), (7.42, 'stomp', 1.0, None, 0.6), (7.45, 'death_blast', 0.45, None, 0.8),
                               (7.5, 'quake', 0.7, None, 0.75)]),
                 ('go2_rampage', [(0.0, 'realm_ambient', 0.3, 7.5), (0.0, 'stomp', 0.8, None, 0.6), (0.8, 'stomp', 0.8, None, 0.6),
                                  (1.6, 'stomp', 0.85, None, 0.6), (2.4, 'stomp', 0.85, None, 0.6), (3.4, 'roar_alpha', 0.8, None, 0.7),
                                  (4.3, 'beam_loop', 0.7, 6.8, 0.5), (4.35, 'roar_hell', 0.45, None, 0.6), (4.4, 'quake', 0.5, None, 0.8)]),
                 ('card_gorgauth', [(0.1, 'roar_alpha', 0.5, None, 0.75), (0.1, 'death_blast', 0.25)])],
}
SND = os.path.join(P.ROOT, 'assets_src', 'sounds', 'vorthanax')


def _have_sound(name):
    return os.path.exists(os.path.join(SND, name + '.ogg'))


def _mix(n, events):
    return mix_segment(n, [e for e in events if _have_sound(e[1])])


def assemble(boss):
    seq, audio = [], []
    for seg, events in PLAN[boss]:
        if seg == 'A':
            fr = sorted(glob.glob(os.path.join(P.PREVIEW, 'frames', 'f*.png')))[:int(41.6 * FPS)]
            a = read_wav(os.path.join(P.PREVIEW, 'audio.wav'))[:int(len(fr) / FPS * SR)]
            f = int(0.6 * SR)
            a[-f:] *= np.linspace(1, 0.2, f)[:, None]
        else:
            if seg.startswith('card_'):
                seg_card(boss, seq[-1] if seq else None)
            fr = frames(seg)
            if not fr:
                print(f'{boss}: segment {seg} not rendered - skipped')
                continue
            a = _mix(len(fr), events)
        seq += fr
        audio.append(a)
    tmp = os.path.join(P.PREVIEW, f'_frames_{boss}')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    for i, src in enumerate(seq):
        os.symlink(os.path.abspath(src), os.path.join(tmp, f'f{i:05d}.png'))
    a = np.tanh(np.concatenate(audio) * 1.1) * 0.95
    wav = os.path.join(tmp, 'a.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, f'{boss}_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    shutil.rmtree(tmp)
    print(out, f'{len(seq) / FPS:.1f}s')
    return out


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    cmd, which = sys.argv[1], sys.argv[2:]
    if cmd == 'look':
        seg_py_breath(only={0, 90, 150})
        seg_go_rampage(only={30, 130, 150, 170})
    elif cmd == 'render':
        which = which or ['pyrathrax', 'gorgauth']
        if 'pyrathrax' in which:
            seg_py_flight()
            seg_py_breath()
        if 'gorgauth' in which:
            seg_go_rampage()
    else:
        for b in which or ['vorthanax', 'pyrathrax', 'gorgauth']:
            assemble(b)
