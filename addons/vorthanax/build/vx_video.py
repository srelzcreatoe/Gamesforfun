"""Preview of the reworked VORTHANAX, THE ENDER HYDRA at the new Throne of the Shattered Rift.

Rendered from what ships in the pack: the four Throne tiles (gen_world.build_throne at lib.js SITES.riftThrone),
the hydra model, stage textures and animations (hydra_model / paint / anims), and Vorthanax's own effects drawn
with the pack's vx particle atlas and void-beam textures (gen_vx.py). Every attack follows main.js / vx_fx.js
(charge times, sweep lines, chain hops, strike telegraphs) and the soundtrack is mixed from the pack's sounds.

  python3 vx_video.py                  -> every shot, the soundtrack and preview/vorthanax_preview.mp4
  python3 vx_video.py sweep chain      -> just those shots (preview/frames_vx/<shot>_#####.png)
  python3 vx_video.py mux              -> only assemble the frames already rendered + the soundtrack
  python3 vx_video.py stills           -> preview/vorthanax_{boss,beam,lightning,throne}.png (1920x1080)
                                          and preview/realm_rift_throne.png (also: python3 vx_video.py realm)
  ONLY=12,40 python3 vx_video.py sweep -> render just those frames of a shot (a quick look)
"""
import os, sys, glob, math, random, shutil, subprocess, time, wave, numpy as np
import moderngl
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paths as P
import realm_shots as RS
import gen_world, gen_vx, scene, stills
from geo import bone_matrices, to3
from molang import pose_from_anims
from render import model_mesh, world_matrix, gl
from make_trailer import mix_segment, SR

W, H, FPS = 1280, 720, 30
DT = 1.0 / FPS
OUT = os.path.join(P.PREVIEW, 'frames_vx')
SCALE = 3.0 / 16                       # gen_pack SCALE: model px -> blocks
FLOOR = 91.0                           # the Throne's floor (blocks at y 90)
C = np.array([0.5, FLOOR, 260.5])      # its centre (the altar)
AW = gen_vx.AW
ATLAS = gen_vx.atlas()                 # (also fills gen_vx.CELLS, the sprite rectangles)


def V(x, y, z):
    return np.array([x, y, z], float)


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-9 else v


def ss(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def title_alpha(t, t_in, t_out, fade=0.45):
    return ss((t - t_in) / fade) * (1 - ss((t - t_out) / fade))


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), -(dst[2] - src[2])))


def only_frames():
    s = os.environ.get('ONLY')
    return {int(x) for x in s.split(',')} if s else None


# ================================================================= Vorthanax's particles, drawn with the vx atlas
VS_VX = """
#version 330
uniform mat4 u_vp; uniform vec3 u_right; uniform vec3 u_up; uniform vec3 u_cam;
in vec2 in_corner;
in vec3 i_pos; in vec3 i_axis; in vec2 i_size; in float i_rot; in vec4 i_uv; in vec4 i_col; in float i_mode;
out vec2 v_uv; out vec4 v_col;
void main(){
  vec3 X, Y; int m = int(i_mode + 0.5); float c = cos(i_rot), s = sin(i_rot);
  if (m == 1 || m == 5) { X = normalize(i_axis); Y = normalize(cross(normalize(u_cam - i_pos), X)); }   // along a direction
  else if (m == 2) { X = vec3(c, 0.0, s); Y = vec3(-s, 0.0, c); }                                // flat on the ground
  else if (m == 3) { vec3 d = normalize(u_cam - i_pos); X = normalize(cross(vec3(0.0, 1.0, 0.0), d)); Y = vec3(0.0, 1.0, 0.0); } // upright
  else { X = u_right * c + u_up * s; Y = -u_right * s + u_up * c; }                              // facing the camera
  vec3 p = i_pos + X * in_corner.x * i_size.x + Y * in_corner.y * i_size.y;
  vec2 k = (m == 5) ? vec2(in_corner.y, -in_corner.x) : in_corner;    // 5: a beam - u across it, v along it
  v_uv = vec2(i_uv.x + (k.x * 0.5 + 0.5) * i_uv.z, i_uv.y + (0.5 - k.y * 0.5) * i_uv.w);
  v_col = i_col;
  gl_Position = u_vp * vec4(p, 1.0);
}"""
FS_VX = """
#version 330
uniform sampler2D u_atlas; uniform int u_add; uniform float u_gain; uniform float u_gk;
in vec2 v_uv; in vec4 v_col;
layout(location=0) out vec4 o_col; layout(location=1) out vec4 o_glow;
void main(){ vec4 t = texture(u_atlas, v_uv); float a = t.a * v_col.a; if (a < 0.01) discard;
  vec3 c = t.rgb * v_col.rgb;
  if (u_add == 1) { c *= u_gain; o_col = vec4(c * a, 1.0); o_glow = vec4(c * a * u_gk, 1.0); }
  else { o_col = vec4(c, a); o_glow = vec4(0.0, 0.0, 0.0, a); } }"""

FADE, INOUT, LIN, HOT = 0, 1, 2, 3
# additive particles stack up fast in an HDR buffer: scale them (and their bloom) to read like the game's
ADD_GAIN, ADD_GLOW = 0.62, 0.45


class VXP:
    """CPU particles drawn with textures/particle/vorthanax_vfx.png the way the vx_* particles are set up:
    mode 0 faces the camera, 1 is stretched along a direction (bolt pieces, streaks), 2 lies flat (rings, scorch),
    3 stands upright (flames). blend 1 = particles_add, 0 = particles_blend / particles_alpha."""

    def __init__(self):
        self.p = []
        self.beams = []      # (a, b, width, charge) set up for this frame (step() hands them to the frame it ends)
        self.shown = []
        self.later = []      # (time, fn) re-strikes etc.
        self.t = 0.0

    def cell(self, name, frame=0):
        x, y, w, h = gen_vx.CELLS[name]
        return (x + frame * w, y, w, h)

    def add(self, pos, life, size, cell, col=(1, 1, 1, 1), size1=None, vel=(0, 0, 0), grav=0.0, drag=0.0, mode=0, axis=(1, 0, 0),
            rot=None, spin=0.0, frames=1, blend=1, fade=FADE, floor=None, bounce=0.0, gain=1.0):
        s0 = np.array(size if np.ndim(size) else (size, size), float)
        s1 = np.array(size1 if size1 is not None and np.ndim(size1) else ((size1, size1) if size1 is not None else s0), float)
        self.p.append(dict(pos=np.array(pos, float), vel=np.array(vel, float), age=0.0, life=float(life), s0=s0, s1=s1,
                           cell=cell, frames=frames, col=np.array(col, float) * np.array([gain, gain, gain, 1.0]),
                           grav=grav, drag=drag, mode=mode, axis=np.array(axis, float),
                           rot=random.uniform(0, 6.283) if rot is None else rot, spin=spin, blend=blend, fade=fade,
                           floor=floor, bounce=bounce))

    def at(self, t, fn):
        self.later.append((t, fn))

    def step(self, dt):
        self.t += dt
        self.shown, self.beams = self.beams, []      # skipped frames must not pile their beams up
        due = [f for (t, f) in self.later if t <= self.t]
        self.later = [(t, f) for (t, f) in self.later if t > self.t]
        for f in due:
            f()
        keep = []
        for q in self.p:
            q['age'] += dt
            if q['age'] >= q['life']:
                continue
            q['vel'][1] += q['grav'] * dt
            q['vel'] *= max(0.0, 1 - q['drag'] * dt)
            q['pos'] = q['pos'] + q['vel'] * dt
            if q['floor'] is not None and q['pos'][1] < q['floor']:
                q['pos'][1] = q['floor']
                q['vel'] = q['vel'] * np.array([0.5, -q['bounce'], 0.5])
            q['rot'] += q['spin'] * dt
            keep.append(q)
        self.p = keep

    def arrays(self):
        out = {0: [], 1: []}
        for q in self.p:
            k = q['age'] / q['life']
            a = q['col'][3]
            if q['fade'] == FADE:
                a *= 1.0 if k < 0.7 else max(0.0, 1 - (k - 0.7) / 0.3)
            elif q['fade'] == INOUT:
                a *= min(1.0, k / 0.2) * (1.0 if k < 0.8 else max(0.0, 1 - (k - 0.8) / 0.2))
            elif q['fade'] == LIN:
                a *= 1 - k
            elif q['fade'] == HOT:
                a *= 1 - k * k
            x, y, w, h = q['cell']
            if q['frames'] > 1:
                x += min(q['frames'] - 1, int(k * q['frames'])) * w
            s = q['s0'] + (q['s1'] - q['s0']) * k
            ax = q['vel'] if q['mode'] == 1 and q['axis'] is None else q['axis']
            if q['mode'] == 4:     # stretched along its velocity
                ax, mode = q['vel'] if np.linalg.norm(q['vel']) > 1e-3 else np.array([0, 1.0, 0]), 1
            else:
                mode = q['mode']
            out[q['blend']].append([*q['pos'], *ax, *s, q['rot'], x / AW, y / AW, w / AW, h / AW,
                                    q['col'][0], q['col'][1], q['col'][2], a, mode])
        return {k: np.array(v, 'f4') for k, v in out.items() if v}

    # ------------------------------------------------------------ GL
    def draw(self, R, vp, view, beam_tex):
        ctx = R.ctx
        if not hasattr(R, '_vx'):
            prog = ctx.program(vertex_shader=VS_VX, fragment_shader=FS_VX)
            tex = ctx.texture((AW, AW), 4, ATLAS.tobytes())
            tex.filter = (moderngl.NEAREST, moderngl.NEAREST)
            bt = ctx.texture(beam_tex.size, 4, beam_tex.tobytes())
            bt.filter = (moderngl.NEAREST, moderngl.NEAREST)
            bt.repeat_x, bt.repeat_y = False, True
            R._vx = (prog, tex, bt)
        prog, tex, bt = R._vx
        inv = np.linalg.inv(view)
        prog['u_vp'].write(gl(vp))
        prog['u_right'].value = tuple(inv[:3, 0])
        prog['u_up'].value = tuple(inv[:3, 1])
        prog['u_cam'].value = tuple(inv[:3, 3])
        prog['u_atlas'].value = 6
        arr = self.arrays()
        ctx.enable(moderngl.BLEND)
        R.fbo.depth_mask = False

        def run(data, add, t, gain=ADD_GAIN, gk=ADD_GLOW):
            if data is None or not len(data):
                return
            t.use(6)
            prog['u_add'].value = add
            prog['u_gain'].value = gain
            prog['u_gk'].value = gk
            ctx.blend_func = (moderngl.ONE, moderngl.ONE) if add else (moderngl.SRC_ALPHA, moderngl.ONE_MINUS_SRC_ALPHA)
            ib = ctx.buffer(data.astype('f4').tobytes())
            vao = ctx.vertex_array(prog, [(R.corner_buf, '2f', 'in_corner'),
                                          (ib, '3f 3f 2f 1f 4f 4f 1f/i', 'i_pos', 'i_axis', 'i_size', 'i_rot', 'i_uv', 'i_col', 'i_mode')])
            vao.render(moderngl.TRIANGLES, vertices=6, instances=len(data))
            vao.release()
            ib.release()
        run(arr.get(0), 0, tex)
        run(arr.get(1), 1, tex)
        run(self.beam_quads(), 1, bt, 1.0, 0.2)
        R.fbo.depth_mask = True
        ctx.disable(moderngl.BLEND)

    def beam_quads(self):
        """the void beam entity: an emissive core inside two additive glow sleeves whose texture streams away
        from the maw (uv_anim), plus the charge orb at the maw (orb_core / orb_glow, scaled by charge)"""
        rows = []
        for a, b, w, charge in self.shown:
            a, b = np.asarray(a, float), np.asarray(b, float)
            L = np.linalg.norm(b - a)
            pulse1 = 1 + 0.09 * math.sin(self.t * 31.4)
            pulse2 = 1 + 0.16 * math.sin(self.t * 22.0 + 1.6)
            if L > 0.1 and w > 0.01:
                mid, ax = (a + b) / 2, (b - a) / L
                v0 = -self.t * 2.5 % 1.0
                for half, u0, col in ((0.94 * w * pulse2, 16, (0.6, 0.4, 0.8, 1.0)), (0.5 * w * pulse2, 0, (0.62, 0.45, 0.8, 1.0)),
                                      (0.2 * w * pulse1, 0, (1.15, 1.05, 1.2, 1.0))):
                    rows.append([*mid, *ax, L / 2, half, 0, u0 / 32, v0, 16 / 32, max(0.25, L / 4), *col, 5])
            if charge > 0.01:
                for half, u0, col in ((0.94 * charge * pulse2, 16, (0.8, 0.55, 1.0, 1.0)), (0.56 * charge * pulse2, 0, (0.9, 0.7, 1.0, 1.0)),
                                      (0.25 * charge * pulse1, 0, (1.4, 1.3, 1.45, 1.0))):
                    rows.append([*a, 1, 0, 0, half, half, self.t * 4, u0 / 32, 0, 16 / 32, 0.25, *col, 0])
        return np.array(rows, 'f4') if rows else None


# ================================================================= the effects (python twins of vx_fx.js)
WHITE_HOT = (1.7, 1.5, 1.85, 1)


def bolt_path(a, b, rough=0.2, min_seg=1.2):
    pts = [np.asarray(a, float), np.asarray(b, float)]
    L = np.linalg.norm(pts[1] - pts[0])
    disp = L * rough
    min_seg = max(min_seg, L / 28)
    for _ in range(6):
        nxt, split = [pts[0]], False
        for p, q in zip(pts, pts[1:]):
            if np.linalg.norm(q - p) > min_seg * 2:
                d = unit(q - p)
                r = np.random.uniform(-1, 1, 3)
                r -= d * r.dot(d)
                nxt.append(p + (q - p) * random.uniform(0.4, 0.6) + r * disp)
                split = True
            nxt.append(q)
        pts = nxt
        disp *= 0.5
        if not split:
            break
    return pts


class FX:
    def __init__(self, P):
        self.P = P

    def piece(self, a, b, w, cell, life, col=(1, 1, 1, 1), gain=1.0):
        a, b = np.asarray(a, float), np.asarray(b, float)
        L = np.linalg.norm(b - a)
        if L < 0.05:
            return
        self.P.add((a + b) / 2, life, ((L + min(0.6, w * 0.3)) / 2, w / 2), self.P.cell(cell), col, mode=1, axis=(b - a) / L,
                   size1=((L + min(0.6, w * 0.3)) / 2, w / 2 * 0.6), rot=0, fade=HOT, gain=gain)

    def draw_bolt(self, pts, w=1.0, nodes=True, gain=1.6):
        for i in range(len(pts) - 1):
            self.piece(pts[i], pts[i + 1], w * 1.9, 'bolt_glow', 0.24, gain=gain)
            self.piece(pts[i], pts[i + 1], w * 0.55, 'bolt_core', 0.16, gain=gain * 1.4)
            if nodes and i % 3 == 1:
                self.P.add(pts[i], 0.2, 0.55, self.P.cell('glow'), WHITE_HOT, size1=0.25, rot=0, fade=LIN)

    def bolt(self, a, b, w=1.0, branches=2, rough=0.2, re=1):
        pts = bolt_path(a, b, rough, max(0.9, w * 1.1))
        self.draw_bolt(pts, w)
        d, L = unit(np.asarray(b) - a), np.linalg.norm(np.asarray(b) - a)
        for _ in range(branches):
            if len(pts) <= 4:
                break
            p = pts[random.randint(1, int(len(pts) * 0.7))]
            side = unit(np.array([random.uniform(-1, 1), random.uniform(-0.4, 0.4), random.uniform(-1, 1)]))
            end = p + unit(d * 0.9 + side) * L * random.uniform(0.14, 0.3)
            self.draw_bolt(bolt_path(p, end, 0.26, 0.9), w * 0.5, False)
        for k in range(1, re + 1):
            self.P.at(self.P.t + k * 0.1, lambda a=a, b=b: self.draw_bolt(bolt_path(a, b, rough * 0.8, max(0.9, w * 1.1)), w * 0.75, False))
        return pts

    def arc(self, a, b, w=0.6):
        pts = bolt_path(a, b, 0.18, 0.8)
        for p, q in zip(pts, pts[1:]):
            self.piece(p, q, w * 1.6, 'arc0', 0.1, gain=1.5)
            self.piece(p, q, w * 0.35, 'bolt_core', 0.1, gain=1.8)

    def ground_arcs(self, at, n=3, r=4.0):
        at = np.asarray(at, float)
        for _ in range(n):
            ang = random.uniform(0, 6.283)
            end = at + np.array([math.cos(ang), 0, math.sin(ang)]) * random.uniform(r * 0.5, r) + np.array([0, 0.15, 0])
            pts = bolt_path(at + np.array([0, 0.2, 0]), end, 0.25, 0.7)
            for p, q in zip(pts, pts[1:]):
                self.piece(p, q, 0.55, 'arc0', 0.1, gain=1.6)

    def flash(self, at, big=False):
        self.P.add(at, 0.26 if big else 0.18, 4.0 if big else 2.2, self.P.cell('flash'), WHITE_HOT, size1=6.5 if big else 3.4, fade=LIN)

    def impact(self, at, big=False, floor=FLOOR):
        P = self.P
        at = np.asarray(at, float)
        up = at + np.array([0, 0.5, 0])
        self.flash(at + np.array([0, 1.2, 0]), big)
        P.add(at + np.array([0, 1, 0]), 0.35, 3.0, P.cell('glow'), (1.1, 0.8, 1.3, 1), size1=1.0, rot=0, fade=LIN)
        P.add(at + np.array([0, 0.15, 0]), 0.7 if big else 0.45, 1.5 if big else 0.8, P.cell('bigshock'), (1.5, 1.4, 1.6, 1),
              size1=15 if big else 7, mode=2, fade=LIN)
        for _ in range(16 if big else 12):           # vx_sparks: velocity-aligned streaks that bounce
            v = unit(np.random.uniform(-1, 1, 3) + np.array([0, 0.6, 0])) * random.uniform(6, 15)
            P.add(up, random.uniform(0.45, 0.9), (0.34, 0.06), P.cell('streak'), (1.8, 1.6, 1.9, 1), size1=(0.0, 0.06), vel=v,
                  grav=-16, drag=1.2, mode=4, floor=floor + 0.05, bounce=0.45, fade=LIN)
        for _ in range(10):                          # vx_pixels
            v = unit(np.random.uniform(-1, 1, 3) + np.array([0, 0.5, 0])) * random.uniform(3, 9)
            P.add(up, random.uniform(0.5, 1.1), 0.09, P.cell('spark'), (1.6, 1.5, 1.7, 1), size1=0.05, vel=v, grav=-9, drag=1.0,
                  floor=floor + 0.05, bounce=0.35, fade=LIN)
        for _ in range(8 if big else 6):             # vx_debris_fall
            v = np.array([random.uniform(-1, 1), random.uniform(0.4, 1.2), random.uniform(-1, 1)]) * random.uniform(5, 11)
            P.add(up, random.uniform(1.0, 1.8), 0.2, P.cell(random.choice(('endstone', 'amethyst', 'obsidian'))), vel=v, grav=-22,
                  drag=0.4, floor=floor + 0.1, bounce=0.3, blend=0, spin=random.uniform(-6, 6))
        for _ in range(5 if not big else 9):         # vx_smoke(_big)
            v = np.random.uniform(-1, 1, 3) * random.uniform(0.6, 1.8) + np.array([0, 0.6, 0])
            P.add(up + np.random.uniform(-0.8, 0.8, 3), random.uniform(1.4, 2.4), 1.1, P.cell('smoke0'),
                  (0.78, 0.72, 0.66, 0.78), size1=2.6 if big else 2.2, vel=v, grav=0.9, drag=1.6, frames=8, blend=0, fade=INOUT,
                  spin=random.uniform(-1, 1))
        P.add(at + np.array([0, 0.06, 0]), 7.0, 1.7, P.cell(f'scorch{random.randint(0, 3)}'), (1, 1, 1, 1), mode=2, blend=0)
        for _ in range(6):                           # vx_embers
            P.add(up + np.random.uniform(-1.2, 1.2, 3), random.uniform(1.0, 1.8), 0.08, P.cell('mote'), (1.6, 1.4, 1.8, 1),
                  size1=0.03, vel=np.random.uniform(-1, 1, 3) * 1.0 + np.array([0, 1.0, 0]), grav=1.4, drag=0.6)

    def sky_strike(self, at, big=False):
        at = np.asarray(at, float)
        top = at + np.array([random.uniform(-5, 5), random.uniform(30, 38), random.uniform(-5, 5)])
        self.bolt(top, at + np.array([0, 0.1, 0]), 1.5 if big else 1.15, 4 if big else 3, 0.16, 2 if big else 1)
        self.impact(at, big)
        self.ground_arcs(at, 5 if big else 3, 6 if big else 4)
        self.P.at(self.P.t + 0.1, lambda: self.flash(at + np.array([0, 0.8, 0])))

    def charge(self, at, r=4.6, n=6):
        at = np.asarray(at, float)
        for _ in range(n):
            d = unit(np.random.uniform(-1, 1, 3))
            self.P.add(at + d * r, 0.42, (0.5, 0.07), self.P.cell('streak'), (1.8, 1.6, 2.0, 1), vel=-d * 11.0, mode=4, fade=INOUT)

    def charge_ring(self, at):
        self.P.add(at, 0.35, 3.4, self.P.cell('ring'), (1.6, 1.4, 1.8, 1), size1=0.3, fade=INOUT)

    def warn(self, at, big=False):
        self.P.add(np.asarray(at, float) + np.array([0, 0.12, 0]), 0.4, 4.5 if big else 2.0, self.P.cell('warn'), (1.4, 1.3, 1.5, 1),
                   size1=5.2 if big else 2.6, mode=2, fade=INOUT, rot=0)

    def rune(self, at):
        self.P.add(np.asarray(at, float) + np.array([0, 0.1, 0]), 0.55, 9.0, self.P.cell('rune'), (1.4, 1.3, 1.6, 1), mode=2, spin=0.63,
                   fade=INOUT)

    def beam_hit(self, end, k, floor=FLOOR):
        P = self.P
        end = np.asarray(end, float)
        P.add(end, 0.1, 1.7, P.cell('flash'), WHITE_HOT, size1=2.6, fade=LIN)
        g = np.array([end[0], floor + 0.06, end[2]])
        if k % 2 == 0:
            P.add(g, 3.5, 0.9, P.cell(f'scorch{random.randint(0, 3)}'), mode=2, blend=0)
            for _ in range(5):
                v = unit(np.random.uniform(-1, 1, 3) + np.array([0, 0.8, 0])) * random.uniform(6, 13)
                P.add(end, random.uniform(0.4, 0.8), (0.34, 0.06), P.cell('streak'), (1.8, 1.6, 1.9, 1), size1=(0.0, 0.06), vel=v,
                      grav=-16, drag=1.2, mode=4, floor=floor + 0.05, bounce=0.45, fade=LIN)
        if k % 3 == 0:
            for _ in range(2):
                P.add(end + np.random.uniform(-0.5, 0.5, 3), random.uniform(0.55, 0.9), 0.45, P.cell('fire0'), (1.4, 1.3, 1.5, 1),
                      size1=0.9, vel=(0, 2.2, 0), drag=1.5, frames=6, mode=3)
        if k % 4 == 0:
            P.add(end + np.array([0, 0.6, 0]), random.uniform(1.4, 2.2), 1.1, P.cell('smoke0'), (0.75, 0.68, 0.64, 0.75), size1=2.4,
                  vel=(random.uniform(-1, 1), 1.2, random.uniform(-1, 1)), drag=1.6, frames=8, blend=0, fade=INOUT)
            for _ in range(3):
                v = np.array([random.uniform(-1, 1), random.uniform(0.4, 1.2), random.uniform(-1, 1)]) * random.uniform(5, 10)
                P.add(end, random.uniform(1.0, 1.6), 0.2, P.cell(random.choice(('endstone', 'amethyst', 'obsidian'))), vel=v, grav=-22,
                      drag=0.4, floor=floor + 0.1, bounce=0.3, blend=0, spin=random.uniform(-6, 6))
        if k % 8 == 0:
            P.add(g + np.array([0, 0.1, 0]), 0.45, 0.8, P.cell('bigshock'), (1.4, 1.3, 1.5, 1), size1=7, mode=2, fade=LIN)

    def portal(self, at, t_frames):
        P = self.P
        if t_frames % 5 == 0:
            P.add(at, 0.36, 2.5, P.cell('dark'), (1, 1, 1, 1), size1=2.6, mode=3, fade=INOUT, blend=0)
            P.add(at, 0.36, 3.3, P.cell('portal'), (1.5, 1.3, 1.6, 1), size1=3.5, mode=3, fade=INOUT, spin=4.2)
            P.add(at, 0.36, 2.4, P.cell('swirl'), (1.4, 1.2, 1.5, 1), mode=3, fade=INOUT, spin=-7.3)
        if t_frames % 4 == 2:
            P.add(at + np.random.uniform(-1.2, 1.2, 3), random.uniform(1.0, 1.8), 0.08, P.cell('mote'), (1.6, 1.4, 1.8, 1),
                  size1=0.03, vel=(0, 1.0, 0), grav=1.4, drag=0.6)
        if t_frames % 9 == 0:
            self.arc(at + np.random.uniform(-1.5, 1.5, 3), at + np.random.uniform(-3, 3, 3), 0.35)

    def tear(self, at, scale=1.0, life=0.7):
        self.P.add(at, life, (0.6 * scale, 2.6 * scale), self.P.cell('tear'), (1, 1, 1, 1), size1=(1.5 * scale, 4.2 * scale), mode=3,
                   blend=0, fade=INOUT, rot=0)

    def implode(self, at, r=9.0, n=22):
        for _ in range(n):
            d = unit(np.random.uniform(-1, 1, 3))
            self.P.add(np.asarray(at) + d * r, 0.42, (0.9, 0.1), self.P.cell('streak'), (1.8, 1.6, 2.0, 1), vel=-d * 22, mode=4, fade=INOUT)

    def shock_air(self, at, size=5.0):
        self.P.add(at, 0.4, 0.6, self.P.cell('bigshock'), (1.5, 1.3, 1.6, 1), size1=size, rot=0, fade=LIN)

    def phase_burst(self, at, n=36):
        for _ in range(n):
            v = unit(np.random.uniform(-1, 1, 3)) * random.uniform(9, 18)
            self.P.add(at, random.uniform(0.8, 1.4), (1.4, 0.12), self.P.cell('streak'), (1.8, 1.6, 2.0, 1), size1=(0.0, 0.12),
                       vel=v, drag=2.0, mode=4, fade=LIN)

    def breath(self, m, d):
        for _ in range(3):
            v = unit(np.asarray(d) + np.random.uniform(-0.14, 0.14, 3)) * random.uniform(20, 28)
            self.P.add(m, random.uniform(0.9, 1.3), 0.4, self.P.cell('breath0'), (1, 1, 1, 0.9), size1=2.2, vel=v, drag=0.9,
                       frames=8, floor=FLOOR + 0.4, bounce=0.0, spin=random.uniform(-2, 2), blend=0)

    def pool(self, at, k):
        if k % 12 == 0:
            self.P.add(at, 0.75, 2.6, self.P.cell('pool'), (1, 1, 1, 0.95), size1=2.8, mode=2, blend=0, fade=INOUT, spin=0.35)
        if k % 6 == 3:
            for _ in range(4):
                ang = random.uniform(0, 6.283)
                self.P.add(at + np.array([math.cos(ang), 0.1, math.sin(ang)]) * random.uniform(0, 2.4), random.uniform(0.8, 1.4), 0.12,
                           self.P.cell('mote'), (1.6, 1.4, 1.8, 1), size1=0.04, vel=(0, random.uniform(0.2, 0.6), 0), grav=1.6, drag=0.8)

    def brazier(self, at):
        for _ in range(np.random.poisson(7 * DT)):          # vx_brazier: 7 a second, as in the pack
            self.P.add(np.asarray(at) + np.random.uniform(-0.45, 0.45, 3) * np.array([1, 0.3, 1]), random.uniform(0.6, 1.0), 0.55,
                       self.P.cell('fire0'), (1.3, 1.2, 1.4, 1), size1=0.9, vel=(0, random.uniform(0.2, 0.8), 0), grav=2.0, drag=1.5,
                       frames=6, mode=3)
        if random.random() < 3 * DT:
            self.P.add(np.asarray(at) + np.random.uniform(-0.6, 0.6, 3), random.uniform(1.0, 1.6), 0.08, self.P.cell('mote'),
                       (1.6, 1.4, 1.8, 1), size1=0.03, vel=(0, 0.6, 0), grav=1.4, drag=0.6)

    def motes(self, center, R=40.0, n=2, y0=FLOOR, y1=FLOOR + 24):
        for _ in range(n):
            p = np.asarray(center, float) + np.array([random.uniform(-R, R), 0, random.uniform(-R, R)])
            p[1] = random.uniform(y0, y1)
            self.P.add(p, random.uniform(3, 5), 0.09, self.P.cell('mote'), (1.3, 1.1, 1.5, 1), size1=0.06, vel=(0, 0.35, 0), fade=INOUT)


# ================================================================= the stage: the Throne, the hydra, stand-ins
class Stage:
    def __init__(self, w=W, h=H):
        t0 = time.time()
        self.sh = RS.Shot(w, h, 'void')
        self.R = self.sh.R
        self.floor = RS.throne_scene(self.sh)
        self.M, self.A, self.tex = self.sh.M, self.sh.A, self.sh.tex
        self.man, mtex = scene.mannequin()
        self.R.load_texture(2, mtex)
        self.phase = None
        self.set_phase(1)
        if not gen_world.THRONE:
            gen_world.build_throne(gen_world.THEMES['rift'])
        self.T = gen_world.THRONE
        _, glow_tex = gen_vx.beam_textures()
        self.beam_tex = glow_tex
        print(f'stage ready (floor {self.floor}) in {time.time() - t0:.1f}s', flush=True)

    def set_phase(self, ph):
        if ph != self.phase:
            self.R.load_texture(0, self.tex[ph])
            self.phase = ph

    def hydra(self, pos, yaw, weighted, lt, phase=1):
        self.set_phase(phase)
        lst = [(self.A['base'], lt)] + [(self.A[n], t) for n, t, w in weighted]
        ws = [1.0] + [w for n, t, w in weighted]
        pose = pose_from_anims(lst, {'Q': {'life_time': lt}}, ws)
        mats = bone_matrices(self.M, pose)
        Wm = world_matrix(np.array(pos, float), yaw, SCALE)
        mouths = {}
        for s in ('l', 'c', 'r'):
            loc = self.M.bones[f'head_{s}'].locators[f'mouth_{s}']
            mouths[s] = (Wm @ (mats[f'head_{s}'] @ np.r_[to3(loc), 1.0]))[:3]
        return model_mesh(self.M, mats, Wm, 0), mouths

    def people(self, spots, yaws=None):
        out = []
        for i, p in enumerate(spots):
            yaw = yaws[i] if yaws else 0.0
            out.append(model_mesh(self.man, bone_matrices(self.man, {}), world_matrix(np.array(p, float), yaw, 1 / 16), 2))
        return out

    def braziers(self, fx, every=1):
        for i, b in enumerate(self.T['braziers']):
            if i % every == 0:
                fx.brazier(np.array(b, float) + np.array([0, 0.15, 0]))

    def env(self, phase=1):
        e = RS.env_rift()
        e.update(fog_near=110, fog_far=420, amb_top=(0.46, 0.38, 0.62), amb_bot=(0.22, 0.16, 0.30), sky_top=(0.05, 0.01, 0.13),
                 sky_hor=(0.50, 0.30, 0.80), shadow_radius=90, glow_gain=1.5, vignette=0.5, sun_col=(1.0, 0.92, 1.1))
        if phase >= 3:
            e.update(sky_top=(0.08, 0.0, 0.10), sky_hor=(0.62, 0.20, 0.62), fog_col=(0.40, 0.14, 0.52), rift_amt=1.4)
        return e

    def render(self, P, eye, tgt, meshes, env, fov=60, t=0.0, flash=0.0, shake=(0, 0)):
        meshes = [m for m in meshes if m is not None and len(m)]
        dyn = np.concatenate(meshes) if meshes else None
        return self.R.render(tuple(eye), tuple(tgt), dyn, env, particles=None, fov=fov, t=t, flash=flash, shake=shake,
                             extra=lambda R, vp, view: P.draw(R, vp, view, self.beam_tex))


def light(env, at, col, rad):
    e = dict(env)
    e['plight'] = tuple(at)
    e['plight_col'] = tuple(col)
    e['plight_rad'] = rad
    return e


def save(img, seg, i):
    Image.fromarray(np.asarray(img)).save(os.path.join(OUT, f'{seg}_{i:05d}.png'), compress_level=1)


def caption(img, title, sub, a, y=0.86, size=70):
    if a <= 0:
        return img
    return stills.overlay(img, title, sub, alpha=a, y=y, size=size, color=(205, 110, 255), sub_color=(236, 226, 248))


def shaker(amt):
    return ((random.random() - .5) * amt, (random.random() - .5) * amt)


class Shot:
    """the per-shot loop: step the effects, render the frame, keep it (or hand it back for a still)"""

    def __init__(self, st, seg, dur, seed):
        random.seed(seed)
        np.random.seed(seed)
        self.st, self.seg, self.n = st, seg, int(round(dur * FPS))
        self.P = VXP()
        self.fx = FX(self.P)
        self.only = only_frames()
        self.grab = None
        self.grabbed = {}

    def frames(self):
        for i in range(self.n):
            yield i, i * DT

    def want(self, i):
        if self.grab is not None:
            return i in self.grab
        return self.only is None or i in self.only

    def keep(self, i, img):
        if self.grab is not None:
            self.grabbed[i] = img
        else:
            save(img, self.seg, i)


# ================================================================= shot 1: the Throne
def shot_open(st, grab=None, dur=3.6):
    S = Shot(st, 'vx1_open', dur, 11)
    S.grab = grab
    P, fx = S.P, S.fx
    for _ in range(30):                    # the braziers are already burning
        st.braziers(fx)
        fx.motes(C, 50, 4)
        P.step(DT)
    for i, t in S.frames():
        k = ss(t / dur)
        eye = V(-78 + 30 * k, 150 - 32 * k, 352 - 40 * k)
        tgt = V(0, 96 - 3 * k, 258)
        st.braziers(fx)
        fx.motes(C, 50, 3)
        for p in st.T['pillars']:
            if i % 3 == 0:
                fx.P.add(np.array(p, float) + np.array([0.5, 1.4, 0.5]) + np.random.uniform(-0.8, 0.8, 3), 1.6, 0.1, P.cell('mote'),
                         (1.6, 1.3, 1.8, 1), size1=0.04, vel=(0, 1.2, 0), fade=INOUT)
        P.step(DT)
        if not S.want(i):
            continue
        img = st.render(P, eye, tgt, [], st.env(), fov=58, t=t)
        img = caption(img, 'THE THRONE OF VORTHANAX', 'twice the arena  ·  obsidian, purpur, end stone  ·  pillars of void crystal',
                      title_alpha(t, 0.5, dur - 0.4), y=0.84, size=64)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 2: the arrival
def shot_arrival(st, grab=None, dur=5.2):
    S = Shot(st, 'vx2_arrival', dur, 12)
    S.grab = grab
    P, fx = S.P, S.fx
    L = V(0.5, FLOOR, 247.5)
    eye0, eye1 = V(2.5, 97.5, 300), V(1.5, 96.0, 290)
    sky = V(0.5, 150, 252)
    struck = set()
    for i, t in S.frames():
        k = ss(t / dur)
        eye = eye0 + (eye1 - eye0) * k
        st.braziers(fx, 2)
        fx.motes(C, 40, 2)
        if i % 4 == 0 and t < 2.4:
            fx.tear(sky + np.array([random.uniform(-1, 1), random.uniform(-6, 6), 0]), 3.0)
            if i % 8 == 0:
                fx.arc(sky + np.random.uniform(-3, 3, 3), sky + np.random.uniform(-9, 9, 3), 0.8)
        for j, tt in enumerate((0.45, 0.8, 1.15)):
            if t >= tt and j not in struck:
                struck.add(j)
                ang = math.radians(j * 120 + 30)
                fx.sky_strike(C + np.array([math.cos(ang) * 9, 0, math.sin(ang) * 9]), big=(j == 0))
        if t < 1.2:
            pos, anims_ = sky + np.array([0, 30, 0]), None
        elif t < 2.6:
            kk = (t - 1.2) / 1.4
            pos = L + np.array([0, 58 - 44 * ss(kk), 0])
            anims_ = [('dive', 0, 1.0)]
        elif t < 3.6:
            kk = (t - 2.6) / 1.0
            pos = L + np.array([0, 14 * (1 - ss(kk)) ** 1.3, 0])
            wb = ss((t - 2.6) / 0.35)
            anims_ = [('dive', 0, 1 - wb), ('hover', t - 2.6, wb)]
        else:
            pos = L.copy()
            wb = ss((t - 3.6) / 0.3)
            anims_ = [('hover', t - 2.6, 1 - wb), ('ground', 0, wb), ('stomp', max(0, t - 3.6 + 0.6), 1.0 - ss((t - 4.0) / 0.3)),
                      ('roar', max(0.0, t - 3.9), ss((t - 3.9) / 0.3))]
        if abs(t - 3.6) < DT / 2:
            fx.impact(L + np.array([0, 0, 6]), big=True)
            fx.ground_arcs(L + np.array([0, 0, 6]), 6, 9)
            for _ in range(16):
                ang = random.uniform(0, 6.283)
                d = np.array([math.cos(ang), 0, math.sin(ang)])
                P.add(L + d * 5 + np.array([0, 0.3, 0]), random.uniform(0.9, 1.5), 1.0, P.cell('smoke0'), (0.85, 0.82, 0.7, 0.8),
                      size1=2.4, vel=d * random.uniform(6, 10) + np.array([0, 0.6, 0]), drag=2.5, frames=8, blend=0, fade=INOUT)
        P.step(DT)
        if not S.want(i):
            continue
        meshes = []
        tgt = V(0.5, 100 + 8 * (1 - ss((t - 1.2) / 2.2)), 252)
        mouths = None
        if anims_:
            yaw = yaw_to(L, eye)
            m, mouths = st.hydra(pos, yaw, anims_, t, 1)
            meshes.append(m)
        if mouths and t > 4.0 and i % 2 == 0:
            for s in 'lcr':
                fx.charge(mouths[s], 2.0, 1)
        env = st.env()
        flash = 0.0
        if any(abs(t - tt) < 0.05 for tt in (0.45, 0.8, 1.15)):
            env = light(env, C + np.array([0, 4, 0]), (2.5, 1.6, 3.0), 40)
            flash = 0.15
        sh = shaker(0.03) if 3.6 <= t < 4.1 else (0, 0)
        img = st.render(P, eye, tgt, meshes, env, fov=62, t=t, flash=flash, shake=sh)
        img = caption(img, 'VORTHANAX', 'The Ender Hydra  ·  reworked: new model, moveset and void effects',
                      title_alpha(t, 4.0, dur + 1), y=0.86, size=86)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 3: the void sweep
def shot_sweep(st, grab=None, dur=5.6):
    S = Shot(st, 'vx3_sweep', dur, 13)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(-4, FLOOR + 13, 238)
    people = [V(2, FLOOR, 270), V(9, FLOOR, 271.5), V(-7, FLOOR, 269)]
    a0, a1 = V(-20, FLOOR, 268), V(18, FLOOR, 271)
    aimc = (a0 + a1) / 2
    charge, fire = 1.15, 3.6
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 40, 2)
        yaw = yaw_to(hp, aimc)
        bob = np.array([0, math.sin(t * 2.2) * 0.3, 0])
        m, mouths = st.hydra(hp + bob, yaw, [('hover', t, 1.0), ('void_beam', t, ss(t / 0.3))], t, 2)
        mo = mouths['c']
        env = st.env()
        end = None
        if t < charge:
            kq = t / charge
            P.beams.append((mo, mo, 0, 0.3 + kq * 1.2))
            if i % 2 == 0:
                fx.charge(mo)
            if i % 8 == 0:
                fx.charge_ring(mo)
            if i % 4 == 0:
                fx.arc(mo, mo + np.random.uniform(-3, 3, 3), 0.4)
            if abs(t - 0.55) < DT / 2:
                for j in range(6):
                    fx.warn(a0 + (a1 - a0) * ss(j / 5))
            env = light(env, mo, (1.2 * kq, 0.5 * kq, 1.6 * kq), 20)
        elif t < charge + fire:
            ft = t - charge
            kq = ft / fire
            goal = a0 + (a1 - a0) * ss(kq)
            d = unit(goal - mo)
            end = mo + d * (np.linalg.norm(goal - mo))
            w = 0.6 + ft * 30 * 0.3 if ft < 4 * DT else 1.75 + 0.15 * math.sin(t * 27)
            P.beams.append((mo, end, w, 1.0))
            fx.beam_hit(end, i)
            if i == int(charge * FPS):
                fx.flash(mo, True)
                fx.shock_air(mo, 6)
            env = light(env, end + np.array([0, 2, 0]), (2.2, 0.9, 2.8), 22)
        else:
            kk = (t - charge - fire) / 0.4
            if kk < 1:
                P.beams.append((mo, mo, 0, 1.0 - kk))
        P.step(DT)
        if not S.want(i):
            continue
        eye = V(4.5 - 1.0 * t / dur, FLOOR + 7.2 - 0.6 * t / dur, 300.5 - 1.5 * t / dur)
        tgt = V(0, FLOOR + 10, 260)
        sh = shaker(0.025) if charge <= t < charge + fire else (0, 0)
        img = st.render(P, eye, tgt, [m] + st.people(people, [yaw_to(p, hp) for p in people]), env, fov=60, t=t, shake=sh)
        img = caption(img, 'VOID SWEEP', 'the centre maw swells a void orb  ·  then the beam carves the arena floor',
                      title_alpha(t, 1.3, dur - 0.3), y=0.88, size=64)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 4: chain lightning
def shot_chain(st, grab=None, dur=4.6):
    S = Shot(st, 'vx4_chain', dur, 14)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(-12, FLOOR + 11, 252)
    people = [V(12, FLOOR, 256), V(19, FLOOR, 263), V(12, FLOOR, 271), V(22, FLOOR, 274)]
    hops = {0.8: ('c', [0, 1, 2]), 1.8: ('l', [1, 3, 2]), 2.8: ('r', [2, 0, 1])}
    done = set()
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 40, 2)
        yaw = yaw_to(hp, V(16, FLOOR, 264))
        m, mouths = st.hydra(hp + np.array([0, math.sin(t * 2) * 0.3, 0]), yaw, [('hover', t, 1.0), ('rift_lightning', t, 1.0)], t, 2)
        env = st.env()
        if i % 2 == 0:
            a, b = [('l', 'c'), ('c', 'r'), ('l', 'r')][(i // 2) % 3]
            fx.arc(mouths[a], mouths[b], 0.6)
        if t < 0.8 and i % 3 == 0:
            for s in 'lcr':
                fx.charge(mouths[s], 3.0, 2)
        for tt, (head, order) in hops.items():
            if t >= tt and tt not in done:
                done.add(tt)
                cur = mouths[head]
                fx.flash(cur)
                for k, j in enumerate(order):
                    c = people[j] + np.array([0, 1.0, 0])
                    fx.bolt(cur, c, 1.0 if k == 0 else 0.75, 2 if k == 0 else 1, 0.2, 1)
                    fx.flash(c)
                    fx.impact(people[j], False)
                    cur = c
                for _ in range(2):
                    at = people[order[-1]] + np.array([random.uniform(-6, 6), 0, random.uniform(-6, 6)])
                    fx.bolt(cur, at + np.array([0, 0.1, 0]), 0.7, 1, 0.22, 0)
                    fx.impact(at)
                    fx.ground_arcs(at, 2, 3)
        if any(0 <= t - tt < 0.12 for tt in hops):
            env = light(env, people[1] + np.array([0, 3, 0]), (2.4, 1.6, 3.0), 30)
        P.step(DT)
        if not S.want(i):
            continue
        eye = V(5 - 2 * t / dur, FLOOR + 8, 298 - 2 * t / dur)
        tgt = V(4, FLOOR + 13, 260)
        sh = shaker(0.03) if any(0 <= t - tt < 0.25 for tt in hops) else (0, 0)
        img = st.render(P, eye, tgt, [m] + st.people(people, [yaw_to(p, hp) for p in people]), env, fov=62, t=t, shake=sh)
        img = caption(img, 'CHAIN LIGHTNING', 'arcs crackle head to head  ·  then a bolt leaps from target to target',
                      title_alpha(t, 0.9, dur - 0.3), y=0.88, size=64)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 5: the void storm
def shot_storm(st, grab=None, dur=4.6):
    S = Shot(st, 'vx5_storm', dur, 15)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(-2, FLOOR + 16, 228)
    top = V(4, FLOOR + 30, 266)
    random.seed(5)
    strikes = []
    for j in range(13):
        ang, r = random.uniform(0, 6.283), random.uniform(6, 34)
        strikes.append((1.3 + j * 0.2 + random.uniform(-0.05, 0.05), C + np.array([math.cos(ang) * r, 0, math.sin(ang) * r + 8]), j % 4 == 0))
    done = set()
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 45, 2)
        yaw = yaw_to(hp, V(0.5, FLOOR, 280))
        m, mouths = st.hydra(hp, yaw, [('hover', t, 1.0), ('sky_call', t, 1.0)], t, 2)
        env = st.env()
        if abs(t - 0.45) < DT / 2:
            for s in 'lcr':
                fx.bolt(mouths[s], top + np.random.uniform(-4, 4, 3), 0.9, 1, 0.2, 1)
            fx.shock_air(top, 8)
            fx.flash(top, True)
        if 0.45 <= t < 3.8 and i % 4 == 0:
            for k in (-1, 0, 1):
                fx.tear(top + np.array([k * 0.8, k * 3.2, 0]), 2.2)
            if i % 8 == 0:
                fx.arc(top + np.random.uniform(-2, 2, 3), top + np.random.uniform(-7, 7, 3), 0.6)
        for j, (tt, at, big) in enumerate(strikes):
            if tt - 0.8 <= t < tt and i % 6 == 0:
                fx.warn(at, big)
                if i % 12 == 0 and big:
                    fx.rune(at)
            if t >= tt and j not in done:
                done.add(j)
                fx.sky_strike(at, big)
        recent = [at for (tt, at, big) in strikes if 0 <= t - tt < 0.12]
        if recent:
            env = light(env, recent[0] + np.array([0, 4, 0]), (2.6, 1.6, 3.0), 38)
        P.step(DT)
        if not S.want(i):
            continue
        k = ss(t / dur)
        eye = V(41 - 3 * k, FLOOR + 12 - k, 261 + k)
        tgt = V(0, FLOOR + 15, 254)
        sh = shaker(0.03) if recent else (0, 0)
        img = st.render(P, eye, tgt, [m], env, fov=64, t=t, flash=0.08 if recent else 0.0, shake=sh)
        img = caption(img, 'VOID STORM', 'the sky splits  ·  telegraphed runes  ·  forked lightning hammers the Throne',
                      title_alpha(t, 0.9, dur - 0.3), y=0.88, size=64)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 6: blink + rift portals
def shot_blink(st, grab=None, dur=5.6):
    S = Shot(st, 'vx6_blink', dur, 16)
    S.grab = grab
    P, fx = S.P, S.fx
    h0, h1 = V(-16, FLOOR + 13, 262), V(12, FLOOR + 12, 248)
    people = [V(4, FLOOR, 276), V(-4, FLOOR, 280)]
    crowns = [np.array(p, float) + np.array([0.5, 8.0, 0.5]) for p in st.T['pillars']]
    crowns = sorted(crowns, key=lambda c: c[0])[:3]            # the three across the arena from the camera
    shards = []
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 45, 2)
        env = st.env()
        meshes = []
        if t < 0.45:
            m, mouths = st.hydra(h0, yaw_to(h0, people[0]), [('hover', t, 1.0), ('blink', t * 1.2, 1.0)], t, 2)
            meshes.append(m)
            if i % 2 == 0:
                fx.implode(h0 + np.array([0, 8, 0]))
            if i == 3:
                fx.tear(h0 + np.array([0, 8, 0]), 3.5)
        elif t < 0.6:
            if abs(t - 0.45) < DT / 2:
                a, b = h0 + np.array([0, 8, 0]), h1 + np.array([0, 8, 0])
                for p in (a, b):
                    fx.flash(p, True)
                    fx.shock_air(p, 7)
                fx.phase_burst(a)
                fx.bolt(a, b, 0.5, 0, 0.12, 0)
                fx.tear(b, 3.5)
                P.add(b, 0.32, 3.3, P.cell('portal'), (1.5, 1.3, 1.6, 1), size1=6, mode=3, fade=INOUT, spin=4.2)
        else:
            tb = t - 0.6
            m, mouths = st.hydra(h1, yaw_to(h1, people[0]), [('hover', t, 1.0), ('blink', 0.62 + tb * 1.2, 1 - ss((tb - 0.5) / 0.4)),
                                                           ('roar', max(0.0, tb - 0.6), ss((tb - 0.6) / 0.3))], t, 2)
            meshes.append(m)
        if t >= 1.6:
            pt = int((t - 1.6) * FPS)
            for j, c in enumerate(crowns):
                if pt == 0:
                    fx.flash(c, True)
                    fx.shock_air(c, 5)
                fx.portal(c, pt + j)
                if pt > 10 and (pt + j * 9) % 24 == 0:
                    tgt_p = people[j % 2] + np.array([0, 1, 0])
                    shards.append([c.copy(), unit(tgt_p - c) * 1.3 * 20, tgt_p])
        live = []
        for s in shards:
            s[0] = s[0] + s[1] * DT
            fx.piece(s[0] - s[1] * DT * 1.2, s[0], 0.6, 'shard', 0.07, gain=1.3)
            if i % 2 == 0:
                P.add(s[0], random.uniform(0.35, 0.6), 0.55, P.cell('glow'), (1.4, 1.0, 1.6, 1), size1=0.1, fade=LIN)
            if np.linalg.norm(s[0] - s[2]) >= 1.2 and s[0][1] >= FLOOR:
                live.append(s)
            else:
                for _ in range(10):
                    v = unit(np.random.uniform(-1, 1, 3) + np.array([0, 0.5, 0])) * random.uniform(3, 8)
                    P.add(s[0], random.uniform(0.5, 1.0), 0.2, P.cell('shard'), (1.5, 1.3, 1.6, 1), size1=0.08, vel=v, grav=-14,
                          drag=0.8, floor=FLOOR + 0.05, bounce=0.4)
                fx.flash(s[0])
        shards = live
        P.step(DT)
        if not S.want(i):
            continue
        eye = V(22 - 2 * t / dur, FLOOR + 7, 292)
        tgt = V(1, FLOOR + 16, 256)
        img = st.render(P, eye, tgt, meshes + st.people(people, [yaw_to(p, h1) for p in people]), env, fov=66, t=t,
                        flash=0.1 if abs(t - 0.47) < 0.05 else 0.0)
        img = caption(img, 'BLINK  ·  RIFT PORTALS', 'it tears through the void to your flank  ·  portals open on the pillar crowns',
                      title_alpha(t, 0.8, dur - 0.3), y=0.88, size=60)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 7: dragon's breath + wing gust
def shot_breath(st, grab=None, dur=4.4):
    S = Shot(st, 'vx7_breath', dur, 17)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(-4, FLOOR, 242)
    aim = V(6, FLOOR + 1, 272)
    pools = []
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 40, 2)
        yaw = yaw_to(hp, aim)
        env = st.env()
        if t < 2.5:
            m, mouths = st.hydra(hp, yaw, [('ground', 0, 1.0), ('breath_c', max(0.0, t - 0.2), 1.0)], t, 2)
            mo = mouths['c']
            if 0.45 < t < 2.4:
                a = aim + np.array([math.sin(t * 1.7) * 4, 0, math.cos(t * 1.3) * 2])
                fx.breath(mo, unit(a - mo))
                if i % 14 == 0 and len(pools) < 4:
                    pools.append((a * np.array([1, 0, 1]) + np.array([0, FLOOR + 0.05, 0]), i))
                env = light(env, a + np.array([0, 2, 0]), (1.4, 0.6, 1.9), 22)
            elif t < 0.45 and i % 2 == 0:
                fx.charge(mo, 3, 3)
        else:
            tg = t - 2.5
            m, mouths = st.hydra(hp, yaw, [('ground', 0, 1.0), ('gust', tg * 1.1, 1.0)], t, 2)
            fwd = unit(aim - hp) * np.array([1, 0, 1])
            if 0.72 <= tg <= 1.15 and i % 2 == 0:
                o = hp + np.array([0, 8, 0]) + fwd * 4
                for _ in range(8):
                    v = unit(fwd + np.array([random.uniform(-0.2, 0.2), random.uniform(-0.2, 0.05), random.uniform(-0.2, 0.2)]))
                    P.add(o + np.random.uniform(-6, 6, 3) * np.array([1, 0.6, 1]), 0.6, (1.4, 0.07), P.cell('streak'), (1.3, 1.2, 1.4, 1),
                          vel=v * random.uniform(16, 24), drag=1.2, mode=4, fade=INOUT)
                g = hp + fwd * (6 + (tg - 0.72) * 40)
                for _ in range(3):
                    P.add(np.array([g[0], FLOOR + 0.3, g[2]]) + np.random.uniform(-3, 3, 3) * np.array([1, 0, 1]), random.uniform(0.9, 1.5),
                          0.9, P.cell('smoke0'), (0.9, 0.88, 0.72, 0.7), size1=2.2, vel=fwd * 6 + np.array([0, 0.6, 0]), drag=2.5,
                          frames=8, blend=0, fade=INOUT)
            if abs(tg - 0.75) < DT / 2:
                fx.shock_air(hp + np.array([0, 8, 0]) + fwd * 4, 7)
        for at, i0 in pools:
            fx.pool(at, i - i0)
        P.step(DT)
        if not S.want(i):
            continue
        eye = V(28 - 3 * t / dur, FLOOR + 6, 280)
        tgt = V(0, FLOOR + 8, 260)
        img = st.render(P, eye, tgt, [m], env, fov=62, t=t)
        img = caption(img, "DRAGON'S BREATH  ·  WING GUST", 'a roiling stream leaves pools of breath  ·  the wings slam the air',
                      title_alpha(t, 0.6, dur - 0.3), y=0.88, size=58)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 8: the gravity well
def shot_gravity(st, grab=None, dur=4.2):
    S = Shot(st, 'vx8_gravity', dur, 18)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(-23, FLOOR + 12, 262)
    c = V(4.5, FLOOR, 266.5)
    people0 = [c + np.array([5, 0, 3]), c + np.array([-6, 0, 2]), c + np.array([1, 0, -6])]
    slam = 2.35
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 40, 2)
        yaw = yaw_to(hp, c)
        m, mouths = st.hydra(hp, yaw, [('hover', t, 1.0), ('sky_call', t * 0.9, 1.0)], t, 2)
        env = st.env()
        if t < slam:
            if i % 11 == 0:
                fx.rune(c)
            if i % 3 == 0:
                for _ in range(12):
                    ang, r = random.uniform(0, 6.283), 13
                    p = c + np.array([math.cos(ang) * r, 0.3, math.sin(ang) * r])
                    P.add(p, 1.0, 0.16, P.cell('mote'), (1.6, 1.4, 1.8, 1), size1=0.05, vel=unit(c - p) * 9 + np.array([0, 3, 0]),
                          drag=0.4, fade=INOUT)
            if i % 4 == 0:
                P.add(c + np.array([random.uniform(-7, 7), 0.3, random.uniform(-7, 7)]), random.uniform(1.6, 2.4), 0.22,
                      P.cell(random.choice(('endstone', 'amethyst', 'obsidian'))), vel=(0, random.uniform(1, 3), 0), grav=1.6, drag=0.5,
                      blend=0, spin=random.uniform(-3, 3))
                fx.arc(mouths['lcr'[(i // 4) % 3]], c + np.array([0, 7, 0]), 0.5)
            env = light(env, c + np.array([0, 3, 0]), (1.0, 0.4, 1.4), 18)
        lift = []
        for j, p in enumerate(people0):
            if t < 0.35:
                y = 0
            elif t < slam:
                y = 5.5 * ss((t - 0.35) / 1.2) + 0.4 * math.sin(t * 3 + j)
            else:
                y = max(0.0, 5.5 - (t - slam) * 60)
            pull = ss((t - 0.35) / 1.6) * 0.45 if t < slam else 0.45
            q = p + (c - p) * pull
            lift.append(np.array([q[0], FLOOR + y, q[2]]))
        if abs(t - slam) < DT / 2:
            fx.arc(c + np.array([0, 9, 0]), c, 0.9)
        if abs(t - (slam + 0.15)) < DT / 2:
            fx.impact(c, True)
            fx.ground_arcs(c, 6, 7)
            for _ in range(28):
                ang = random.uniform(0, 6.283)
                d = np.array([math.cos(ang), 0, math.sin(ang)])
                P.add(c + d * 3 + np.array([0, 0.3, 0]), random.uniform(0.9, 1.5), 1.0, P.cell('smoke0'), (0.85, 0.8, 0.72, 0.75),
                      size1=2.6, vel=d * random.uniform(8, 14) + np.array([0, 0.6, 0]), drag=2.0, frames=8, blend=0, fade=INOUT)
        P.step(DT)
        if not S.want(i):
            continue
        eye = V(32 - 2 * t / dur, FLOOR + 9, 270)
        tgt = V(-4, FLOOR + 10, 265)
        boom = slam + 0.15 <= t < slam + 0.6
        img = st.render(P, eye, tgt, [m] + st.people(lift, [yaw_to(p, hp) for p in lift]), env, fov=66, t=t,
                        flash=0.12 if abs(t - slam - 0.15) < 0.05 else 0.0, shake=shaker(0.05) if boom else (0, 0))
        img = caption(img, 'GRAVITY WELL', 'everything floats to the centre  ·  then the slam',
                      title_alpha(t, 0.6, dur - 0.3), y=0.88, size=64)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 9: stage III, the Ender Ray
def shot_ender(st, grab=None, dur=5.2):
    S = Shot(st, 'vx9_ender', dur, 19)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(0.5, FLOOR + 13, 232)
    aimc = V(1, FLOOR, 268)
    a0, a1 = V(-2, FLOOR, 247), V(4, FLOOR, 290)
    charge, fire = 1.25, 3.5
    for i, t in S.frames():
        st.braziers(fx, 2)
        fx.motes(C, 45, 2)
        yaw = yaw_to(hp, aimc)
        m, mouths = st.hydra(hp + np.array([0, math.sin(t * 2) * 0.25, 0]), yaw, [('hover', t, 1.0), ('tri_beam', min(t, 1.15), 1.0)], t, 3)
        ms = [mouths[s] for s in 'lcr']
        fwd = unit((aimc - hp) * np.array([1, 0, 1]))
        conv = sum(ms) / 3 + fwd * 6
        env = st.env(3)
        if t < charge:
            kq = t / charge
            for mo in ms:
                P.beams.append((mo, mo, 0, 0.25 + kq * 0.8))
            if i % 2 == 0:
                for mo in ms:
                    fx.charge(mo, 3.5, 3)
            if t > charge - 0.45 and i % 2 == 0:
                for mo in ms:
                    fx.arc(mo, conv, 0.45)
            if abs(t - 0.6) < DT / 2:
                for j in range(7):
                    fx.warn(a0 + (a1 - a0) * (j / 6), True)
            env = light(env, conv, (1.4 * kq, 0.5 * kq, 1.8 * kq), 24)
        elif t < charge + fire:
            ft = t - charge
            goal = a0 + (a1 - a0) * ss(ft / fire)
            end = goal
            for mo in ms:
                P.beams.append((mo, conv, 0.9, 0.9))
            P.beams.append((conv, end, 1.8 + 0.15 * math.sin(t * 24), 1.6))
            if i % 3 == 0:
                P.add(conv, 0.35, 3.5, P.cell('glow'), (1.6, 1.3, 1.7, 1), size1=1.0, fade=LIN)
            fx.beam_hit(end, i)
            if i == int(charge * FPS):
                fx.flash(conv, True)
                fx.shock_air(conv, 9)
            env = light(env, end + np.array([0, 2, 0]), (2.6, 1.0, 3.0), 26)
        P.step(DT)
        if not S.want(i):
            continue
        k = ss(t / dur)
        eye = V(-44 + 2 * k, FLOOR + 9, 266 - 2 * k)
        tgt = V(0, FLOOR + 8, 258)
        sh = shaker(0.035) if charge <= t < charge + fire else (0, 0)
        img = st.render(P, eye, tgt, [m], env, fov=66, t=t, shake=sh)
        img = caption(img, 'STAGE III  ·  THE ENDER RAY', 'three maws beam into one point  ·  a fat ray rakes the arena',
                      title_alpha(t, 1.4, dur - 0.3), y=0.88, size=60)
        S.keep(i, img)
    return S.grabbed


# ================================================================= shot 10: the end card
def shot_card(st, grab=None, dur=3.6):
    S = Shot(st, 'vx10_card', dur, 20)
    S.grab = grab
    P, fx = S.P, S.fx
    hp = V(0.5, FLOOR, 240)
    for _ in range(20):
        st.braziers(fx)
        P.step(DT)
    for i, t in S.frames():
        st.braziers(fx)
        fx.motes(C, 40, 3)
        eye = V(0.5 + 2 * t / dur, FLOOR + 6, 284 - 3 * t / dur)
        m, mouths = st.hydra(hp, yaw_to(hp, eye), [('ground', 0, 1.0), ('phase_roar', 0.4 + t * 0.8, 1.0)], t, 3)
        if i % 2 == 0:
            for s in 'lcr':
                fx.charge(mouths[s], 2.5, 1)
        if i % 9 == 0:
            a, b = random.sample('lcr', 2)
            fx.arc(mouths[a], mouths[b], 0.5)
        P.step(DT)
        if not S.want(i):
            continue
        img = st.render(P, eye, V(0.5, FLOOR + 12, 244), [m], light(st.env(3), mouths['c'], (1.4, 0.6, 1.8), 18), fov=56, t=t)
        img = caption(img, 'VORTHANAX', 'The Ender Hydra  ·  waiting at its Throne in the Shattered Rift',
                      title_alpha(t, 0.3, dur + 2), y=0.84, size=96)
        fade = ss((t - (dur - 0.6)) / 0.6)
        if fade > 0:
            img = (np.asarray(img).astype(float) * (1 - fade)).astype(np.uint8)
        S.keep(i, img)
    return S.grabbed


SHOTS = [('open', shot_open), ('arrival', shot_arrival), ('sweep', shot_sweep), ('chain', shot_chain), ('storm', shot_storm),
         ('blink', shot_blink), ('breath', shot_breath), ('gravity', shot_gravity), ('ender', shot_ender), ('card', shot_card)]
SEG = {'open': 'vx1_open', 'arrival': 'vx2_arrival', 'sweep': 'vx3_sweep', 'chain': 'vx4_chain', 'storm': 'vx5_storm',
       'blink': 'vx6_blink', 'breath': 'vx7_breath', 'gravity': 'vx8_gravity', 'ender': 'vx9_ender', 'card': 'vx10_card'}
# segment -> sound events (time, file in assets_src/sounds/vorthanax, gain, optional loop-until, optional rate)
SOUND = {
    'open': [(0.0, 'realm_ambient', 0.55, 3.6), (0.0, 'portal_ambient', 0.35, 3.6)],
    'arrival': [(0.0, 'realm_ambient', 0.35, 5.2), (0.0, 'vx_portal', 0.7), (0.45, 'vx_bolt', 0.8), (0.8, 'vx_bolt', 0.6),
                (1.15, 'vx_bolt', 0.6), (2.7, 'wing_flap', 0.6), (3.15, 'wing_flap', 0.5), (3.6, 'vx_slam', 0.9), (3.6, 'stomp', 0.6),
                (3.95, 'roar_void', 0.9), (4.05, 'roar_alpha', 0.6)],
    'sweep': [(0.0, 'portal_ambient', 0.3, 5.6), (0.0, 'vx_beam_charge', 0.9), (0.3, 'vx_arc', 0.35), (1.15, 'vx_beam_fire', 1.0),
              (1.25, 'vx_beam_loop', 0.7, 4.9)],
    'chain': [(0.0, 'vx_arc', 0.55), (0.35, 'vx_arc', 0.45), (0.8, 'vx_bolt', 0.85), (0.85, 'rift_zap', 0.5), (1.8, 'vx_bolt', 0.75),
              (1.85, 'vx_arc', 0.5), (2.8, 'vx_bolt', 0.8), (2.85, 'rift_zap', 0.45), (3.4, 'vx_arc', 0.4)],
    'storm': [(0.0, 'roar_void', 0.55, None, 0.9), (0.45, 'vx_bolt', 0.85), (0.5, 'vx_portal', 0.55), (1.3, 'vx_bolt', 0.7),
              (1.7, 'vx_bolt', 0.6), (2.1, 'vx_bolt', 0.7), (2.5, 'vx_bolt', 0.6), (2.9, 'vx_bolt', 0.7), (3.3, 'vx_bolt', 0.6),
              (3.7, 'vx_bolt', 0.6)],
    'blink': [(0.0, 'vx_blink', 0.9), (0.45, 'vx_blink', 0.8, None, 1.15), (1.2, 'roar_void', 0.45, None, 1.1), (1.6, 'vx_portal', 0.85),
              (2.3, 'vx_shatter', 0.55), (2.9, 'vx_shatter', 0.5), (3.5, 'vx_shatter', 0.55), (4.1, 'vx_shatter', 0.5),
              (4.7, 'vx_shatter', 0.5)],
    'breath': [(0.0, 'portal_ambient', 0.3, 4.4), (0.4, 'glide_wind', 0.7, 2.4, 0.8), (0.45, 'vx_arc', 0.3), (2.6, 'vx_gust', 1.0),
               (3.2, 'wing_flap', 0.6)],
    'gravity': [(0.0, 'vx_gravity', 1.0), (0.3, 'roar_void', 0.4, None, 0.85), (1.0, 'vx_arc', 0.4), (2.35, 'vx_slam', 1.0),
                (2.4, 'quake', 0.6)],
    'ender': [(0.0, 'vx_beam_charge', 1.0, None, 0.9), (0.2, 'roar_alpha', 0.45, None, 0.85), (1.25, 'vx_beam_fire', 1.0, None, 0.85),
              (1.3, 'vx_beam_loop', 0.8, 4.8, 0.9)],
    'card': [(0.15, 'roar_alpha', 0.8), (0.15, 'roar_void', 0.4), (0.2, 'death_blast', 0.25)],
}


def mux():
    seq, audio = [], []
    for name, _ in SHOTS:
        fr = sorted(glob.glob(os.path.join(OUT, f'{SEG[name]}_*.png')))
        if not fr:
            print('missing shot', name)
            continue
        seq += fr
        audio.append(mix_segment(len(fr), SOUND[name]))
    tmp = os.path.join(P.PREVIEW, '_frames_vx')
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(tmp)
    for i, src in enumerate(seq):
        os.symlink(os.path.abspath(src), os.path.join(tmp, f'f{i:05d}.png'))
    a = np.concatenate(audio)
    a = np.tanh(a * 1.15) * 0.92
    wav = os.path.join(tmp, 'a.wav')
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((a * 32767).astype(np.int16).tobytes())
    out = os.path.join(P.PREVIEW, 'vorthanax_preview.mp4')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', os.path.join(tmp, 'f%05d.png'), '-i', wav,
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                    '-movflags', '+faststart', '-shortest', out], check=True)
    shutil.rmtree(tmp)
    print(out, f'{len(seq) / FPS:.1f}s')


def realm_still(out, W=1920, H=1080, st=None):
    """preview/realm_rift_throne.png (realm_shots.rift_shot): the Throne from its south-west gap, Vorthanax over the
    altar carving a void sweep toward two players"""
    st = st or Stage(W, H)
    random.seed(31)
    np.random.seed(31)
    P = VXP()
    fx = FX(P)
    hp = V(8, FLOOR + 14, 250)
    people = [V(-10, FLOOR, 270), V(-4, FLOOR, 276)]
    a0, a1 = V(-20, FLOOR, 262), V(4, FLOOR, 282)
    charge, n = 1.15, 66
    m = None
    for i in range(n):
        t = i * DT
        st.braziers(fx)
        fx.motes(C, 46, 3)
        m, mouths = st.hydra(hp, yaw_to(hp, (a0 + a1) / 2), [('hover', t, 1.0), ('void_beam', t, ss(t / 0.3))], t, 2)
        mo = mouths['c']
        if t < charge:
            P.beams.append((mo, mo, 0, 0.3 + t / charge * 1.2))
            if i % 2 == 0:
                fx.charge(mo)
        else:
            end = a0 + (a1 - a0) * ss((t - charge) / 2.4)
            P.beams.append((mo, end, 1.75 + 0.15 * math.sin(t * 27), 1.0))
            fx.beam_hit(end, i)
            if i == int(charge * FPS):
                fx.flash(mo, True)
                fx.shock_air(mo, 6)
        P.step(DT)
    env = light(st.env(), end + np.array([0, 2, 0]), (2.2, 0.9, 2.8), 22)
    img = st.render(P, V(-52, FLOOR + 26, 300), V(2, FLOOR + 8, 256), [m] + st.people(people, [yaw_to(p, hp) for p in people]),
                    env, fov=58, t=n * DT)
    img = caption(img, 'THE SHATTERED RIFT', 'Vorthanax at its Throne  ·  sky #8E62D9', 1.0, y=0.84, size=84)
    Image.fromarray(np.asarray(img)).save(out)
    return out


def make_stills():
    st = Stage(1920, 1080)
    print(realm_still(os.path.join(P.PREVIEW, 'realm_rift_throne.png'), st=st), flush=True)
    picks = [('vorthanax_boss.png', shot_card, 70), ('vorthanax_beam.png', shot_sweep, 95),
             ('vorthanax_lightning.png', shot_storm, 64), ('vorthanax_throne.png', shot_open, 100)]
    for fname, fn, frame in picks:
        img = fn(st, grab={frame})[frame]
        Image.fromarray(np.asarray(img)).save(os.path.join(P.PREVIEW, fname))
        print(os.path.join(P.PREVIEW, fname), flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['mux']:
        mux()
    elif args == ['stills']:
        make_stills()
    elif args == ['realm']:
        print(realm_still(os.path.join(P.PREVIEW, 'realm_rift_throne.png')))
    else:
        os.makedirs(OUT, exist_ok=True)
        want = args or [n for n, _ in SHOTS]
        st = Stage()
        for name, fn in SHOTS:
            if name in want:
                t0 = time.time()
                if os.environ.get('ONLY') is None:
                    for f in glob.glob(os.path.join(OUT, f'{SEG[name]}_*.png')):
                        os.remove(f)
                fn(st)
                print(f'{name}: {time.time() - t0:.0f}s', flush=True)
        if not args:
            mux()
