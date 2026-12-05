"""3D held models for the twelve weapons (the Hydra arsenal from gen_gear.py, the Leviathan / Tyrant arms
from gen_weapons2.py).

Every weapon is crisp pixel art drawn upright (tip at the top, grip on the handle), one character per
pixel, matching its inventory icon's parts and palette. The art is voxel-extruded: each pixel becomes a
column `depth` px thick (per material: thin edges, thicker cores, heavy heads, domed orbs), centred on the
art plane, and runs of equal depth merge into cubes. Box UV gives every face exactly one texel per pixel,
so nothing is smeared or stretched; the texture is painted per texel from the art (lit upper-left edges,
shaded lower-right edges, emissive alpha for glowing parts, never below the alpha-test cut).

The model's root bone is bound to the hand (`q.item_slot_to_bone_name(c.item_slot)`) with its pivot on
the grip, so the grip sits in the fist. How each weapon is held is written as intent, per hold style and
view: where the shaft points and which way the edge / bit / blade faces, in the player's rest pose
(third person: arm in the vanilla holding pose; first person: the vanilla empty-hand arm with the camera
at the eye). `solve_hold` turns that into the bone rotation / position the animations use.

    hold styles: blade  - swords, axes, mauls, cleaver: forward and up like a vanilla sword, edge forward
                 pole   - spear, lance: carried level like the vanilla trident, point forward
                 staff  - staves: upright, the orb above the head
                 scythe - upright, the blade reaching forward over the head; big
                 gun    - the blaster: pistol grip in the fist, muzzle forward like a crossbow
"""
import math, os, json
import numpy as np
from PIL import Image

from geo import Model, FACES, face_texel_points, bone_matrices, rot_matrix, to3

NS = 'vorthanax'


# ===================================================================== pixel art
def _rows(s):
    rows = [r.strip() for r in s.strip().split('\n')]
    w = max(len(r) for r in rows)
    assert all(len(r) == w for r in rows), [len(r) for r in rows]
    return rows


def _handle(n, width, cols, pattern):
    """n rows of a handle `cols` wide starting at column `cols[0]`; pattern: string of materials, one per row
    (cycled)"""
    out = []
    for i in range(n):
        ch = pattern[i % len(pattern)]
        out.append('.' * cols[0] + ch * len(cols) + '.' * (width - cols[0] - len(cols)))
    return out


def _scythe():
    """the Voidreaver Scythe: a long shaft and a big blade curving forward and down from the top"""
    W, H = 31, 52
    g = [['.'] * W for _ in range(H)]
    sx = 24                                     # shaft columns 24, 25
    for r in range(3, 49):
        g[r][sx] = g[r][sx + 1] = 'H'
    for r in (11, 18, 25):                      # purple bands
        g[r][sx] = g[r][sx + 1] = 'P'
    for r in range(32, 42):                     # grip wrap
        if r % 2 == 0:
            g[r][sx] = g[r][sx + 1] = 'W'
    for r in range(0, 3):                       # top spike
        g[r][sx] = g[r][sx + 1] = 'S'
    g[0][sx + 1] = '.'
    for r in range(3, 9):                       # socket collar
        for c in range(sx - 1, sx + 3):
            g[r][c] = 'N'
    g[5][sx] = g[5][sx + 1] = 'G'               # void gem
    g[6][sx] = g[6][sx + 1] = 'G'
    for c, r0, r1 in ((27, 4, 7), (28, 5, 7), (29, 6, 7), (30, 7, 7)):   # back spike
        for r in range(r0, r1 + 1):
            g[r][c] = 'S'
    for r in (49, 50, 51):                      # butt spike
        g[r][sx] = 'N' if r < 51 else '.'
        g[r][sx + 1] = 'N' if r < 50 else '.'
    g[51][sx] = 'S'
    # blade: between an upper curve (the spine) and a lower curve (the edge), reaching out to the left
    cols = {}
    for c in range(1, sx - 1):
        d = (sx - 2 - c)                        # 0 at the socket .. 21 at the tip
        yu = 3.2 + 0.0105 * d ** 2.25
        t = 6.4 * max(0.0, 1 - d / 23.5) ** 0.75 + 0.7
        rs = [r for r in range(H) if yu <= r + 0.5 <= yu + t]
        if rs:
            cols[c] = rs
    for c, rs in cols.items():
        n = len(rs)
        for i, r in enumerate(rs):
            k = (i + 0.5) / n
            ch = 'S' if i == 0 else 'E' if i == n - 1 else 'L' if i == n - 2 and n > 3 else 'D' if k < 0.4 else 'B'
            g[r][c] = ch
    return [''.join(r) for r in g]


def _art():
    A = {}
    # ---------------------------------------------------------------- Hydra arsenal (gen_gear)
    A['fang_greatsword'] = dict(hold='blade', grip=(6, 26), rows=_rows("""
        .........E..
        ........LE..
        ........LBE.
        .......LbBE.
        ......LbbBE.
        .....LBbbBE.
        ....LBbbBE..
        ....LBbbBEE.
        ....LBbbBE..
        ....LBbbBE..
        ....LBbbBE..
        ....LBbbBEE.
        ...LBbbBE...
        ...LBbbBE...
        ...LBbbBE...
        ...LBbbBEE..
        ...LBbbBE...
        ...LBbbBE...
        R..LBbbBE..R
        G..LBbbBE..G
        GG.LBbbBE.GG
        GGGGGGGGGGGG
        .GGGGGGGGGG.
        .....HH.....
        .....WW.....
        .....HH.....
        .....WW.....
        .....HH.....
        .....WW.....
        .....HH.....
        ....PPPP....
        .....PP.....
        """), mats={'L': ('#f6f0e0', 1, 0), 'B': ('#dcd0b8', 2, 0), 'b': ('#b6a68a', 3, 0),
                    'E': ('#b878ff', 1, 0.45), 'G': ('#3a2a44', 4, 0), 'R': ('#c42c3a', 4, 0.5),
                    'H': ('#2c2238', 2, 0), 'W': ('#7a32c8', 2, 0.15), 'P': ('#b878ff', 3, 0.4)})
    A['abyssal_maul'] = dict(hold='blade', grip=(7, 24), rows=_rows("""
        ..SSSSSSSSSS..
        .SSSSSSSSSSSS.
        FSSSSSKcSSSSSF
        FSSSSKCCcSSSSF
        FSSSKCCCCcSSSF
        FSSSSCCCcSSSSF
        FSSSSSccSSSSSF
        .SSSSSSSSSSSS.
        ..SSSSSSSSSS..
        .....NNNN.....
        """) + _handle(19, 14, (6, 7), 'HHBHHHHHBHHWHWHWHWH') + _rows("""
        .....NNNN.....
        ......pp......
        """), mats={'S': ('#463c5f', 6, 0), 'F': ('#312944', 7, 0), 'C': ('#c193ef', 7, 0.5),
                    'K': ('#ead8ff', 7, 0.6), 'c': ('#7840b4', 7, 0.35), 'N': ('#261f35', 4, 0), 'p': ('#7840b4', 2, 0.35),
                    'H': ('#2a1c30', 2, 0), 'B': ('#6a2fb0', 3, 0.2), 'W': ('#4a3454', 2, 0)})
    A['trimaw_staff'] = dict(hold='staff', grip=(7, 28), rows=_rows("""
        .R....NN....R.
        .NN..RNNR..NN.
        ..N...NN...N..
        ..N..oOOo..N..
        ..NNOKOOOoNN..
        ...NOOOOOoN...
        ...NoOOOooN...
        ....NooooN....
        .....NNNN.....
        .....BBBB.....
        """) + _handle(24, 14, (6, 7), 'HHHHBHHHHHBHHHHHWHWHWHWH') + _rows("""
        .....BBBB.....
        ......NN......
        """), mats={'N': ('#503a5c', 2, 0), 'R': ('#ff4a5a', 3, 0.6), 'O': ('#c193ef', 6, 0.5, 'dome'),
                    'K': ('#ead8ff', 6, 0.6, 'dome'), 'o': ('#7c36d0', 6, 0.35, 'dome'),
                    'B': ('#7840b4', 3, 0.2), 'H': ('#3a2e4a', 2, 0), 'W': ('#5d2f92', 2, 0)})
    A['riftspear'] = dict(hold='pole', grip=(5, 26), rows=_rows("""
        ....KC....
        ....KC....
        ...KCCc...
        ...KCCc...
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        ...KCcc...
        ...KCcc...
        .bbNNNNbb.
        .b..NN..b.
        ....NN....
        """) + _handle(28, 10, (4, 5), 'HHHBHHHHHHWHWHWHWHHHBHHHHHHH') + _rows("""
        ...BBBB...
        ....cc....
        """), mats={'K': ('#ead8ff', 1, 0.5), 'C': ('#c193ef', 3, 0.5), 'c': ('#9a5fd4', 2, 0.35),
                    'b': ('#7840b4', 2, 0.2), 'N': ('#503a5c', 3, 0), 'H': ('#2e1c34', 2, 0),
                    'B': ('#7c36d0', 3, 0.2), 'W': ('#503a5c', 2, 0)})
    A['voidreaver_scythe'] = dict(hold='scythe', grip=(25, 37), rows=_scythe(),
                                  mats={'S': ('#2a0a10', 3, 0), 'D': ('#641220', 3, 0), 'B': ('#941c2a', 2, 0),
                                        'L': ('#c8343e', 2, 0.1), 'E': ('#c8a0ff', 1, 0.5),
                                        'N': ('#2a0c3e', 4, 0), 'G': ('#a060f0', 5, 0.6),
                                        'H': ('#2e1c34', 2, 0), 'P': ('#7c36d0', 3, 0.25), 'W': ('#503a5c', 2, 0)})
    axe = _rows("""
        EE.......QQ.....
        ESS......AA.....
        ESSS.....AA.....
        ELSSSS...QQ.....
        ESLSSSSSSQQS....
        ESSLLSSSSQQSS...
        ESSSSLLLSQQSSS..
        ESSLLSSSSQQSS...
        ESLSSSSSSQQS....
        ELSSSS...QQ.....
        ESSS.....AA.....
        ESS......AA.....
        EE.......AA.....
        """) + _handle(21, 16, (9, 10), 'AAAOAAAAAOAAWAWAWAWAA') + _rows("""
        ........qqqq....
        .........OO.....
        """)
    A['molten_greataxe'] = dict(hold='blade', grip=(6, 28), rows=[r[::-1] for r in axe],   # bit on the right
                                mats={'E': ('#8a807a', 2, 0), 'S': ('#443e3d', 4, 0), 'L': ('#f46c14', 4, 0.7),
                                      'Q': ('#2e292a', 5, 0), 'q': ('#2e292a', 3, 0), 'A': ('#2a1a1a', 2, 0), 'O': ('#ffa632', 3, 0.55),
                                      'W': ('#4a3030', 2, 0)})
    # ---------------------------------------------------------------- Leviathan / Tyrant arms (gen_weapons2)
    A['cinder_lance'] = dict(hold='pole', grip=(5, 32), rows=_rows("""
        ....KC....
        ....KC....
        ....KC....
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ...KCCc...
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        ..KCCCcc..
        .TTTTTTTT.
        TTTTGGTTTT
        .TTTTTTTT.
        ...tTTt...
        """) + _handle(20, 10, (4, 5), 'HHHBHHHHWHWHWHWHHHBH') + _rows("""
        ...TTTT...
        ....GG....
        """), mats={'K': ('#f2ffff', 1, 0.5), 'C': ('#a4f2fc', 3, 0.45), 'c': ('#4cc8ec', 2, 0.35),
                    'T': ('#4c9a88', 3, 0), 't': ('#22564e', 3, 0), 'G': ('#a4f2fc', 4, 0.6),
                    'H': ('#28365c', 2, 0), 'B': ('#9cdac4', 3, 0.15), 'W': ('#141c34', 2, 0)})
    A['reefsplitter'] = dict(hold='blade', grip=(5, 27), rows=_rows("""
        ....PP..........
        ....AA......PP..
        ....AA.....SSPE.
        ....QQ...SSSSSSE
        ..PPQQSSSSSSSSSE
        .PPPQQSSCSSSSSSE
        ..PPQQSCKCSSSSSE
        .PPPQQSSCSSSSSSE
        ..PPQQSSSSSSSSSE
        ....QQ...SSSSSSE
        ....AA.....SSPE.
        ....AA......PP..
        ....AA..........
        """) + _handle(19, 16, (4, 5), 'AABAAAAAAAWAWAWAWAA') + _rows("""
        ...qqqq.........
        ....PP..........
        """), mats={'P': ('#fa8c8e', 3, 0.1), 'S': ('#688886', 4, 0), 'E': ('#96b2ac', 2, 0),
                    'C': ('#5cd0f4', 4, 0.5), 'K': ('#f6ffff', 4, 0.6), 'A': ('#4c9a88', 2, 0),
                    'Q': ('#ffac64', 5, 0.1), 'q': ('#ffac64', 3, 0.1), 'B': ('#5cd0f4', 3, 0.4), 'W': ('#2a3a38', 2, 0)})
    A['tidecaller'] = dict(hold='staff', grip=(7, 27), rows=_rows("""
        .....oOOo.....
        .P..oOKKOo..P.
        .P.oOKKOOOo.P.
        .PPoOKOOOOoPP.
        ..PoOOOOOOoP..
        ..PPoOOOOoPP..
        ...PPooooPP...
        ....PPPPPP....
        .....pPPp.....
        ......BB......
        """) + _handle(22, 14, (6, 7), 'HHHHBHHHHHBHHHWHWHWHWH') + _rows("""
        .....BBBB.....
        ......pp......
        """), mats={'o': ('#42b4e4', 8, 0.35, 'dome'), 'O': ('#8ae2f8', 8, 0.5, 'dome'),
                    'K': ('#d8f8ff', 8, 0.6, 'dome'), 'P': ('#dc5c70', 3, 0.1), 'p': ('#a8344c', 3, 0),
                    'B': ('#4c9a88', 3, 0.1), 'H': ('#8a7c64', 2, 0), 'W': ('#4e4436', 2, 0)})
    A['tyrant_cleaver'] = dict(hold='blade', grip=(7, 24), rows=_rows("""
        ..........E...
        ........SSE...
        ......SSSSE...
        ....SSSSSSE...
        .gGKSDSSSSE...
        ..GKSDSSSSE...
        ...KSvSSSSE...
        ...KSvSSSSE...
        .gGKSvSSSSE...
        ..GKSvSSSSE...
        ...KSvSSSSE...
        ...KSvSSSSE...
        .gGKSvSSSSE...
        ..GKSDSSSSE...
        ...KSDSSSSE...
        ...KSDSSSSE...
        ...KSDSSSSE...
        ..NNNNNNNNNN..
        .NNNNNVVNNNNN.
        """) + _handle(10, 14, (6, 7), 'HWHWHWHWHH') + _rows("""
        .....GGGG.....
        ......GG......
        """), mats={'S': ('#3a403d', 2, 0), 'K': ('#252928', 3, 0), 'D': ('#1a1d1c', 2, 0),
                    'v': ('#3a8a1c', 2, 0.4), 'E': ('#a8b2aa', 1, 0), 'G': ('#4cb424', 3, 0.5),
                    'g': ('#b8f45c', 2, 0.6), 'N': ('#33383b', 4, 0), 'V': ('#b8f45c', 5, 0.7),
                    'H': ('#2c2420', 2, 0), 'W': ('#4e4036', 2, 0)})
    A['fission_blaster'] = dict(hold='gun', grip=(3.5, 10), rows=_rows("""
        ......NNNNNN............
        .....NVKVVVVN...........
        .SSSSSSSSSSSSSSSSCbCMM..
        SSSSSSSSSSSSSSSSSCbCMMGG
        SSKKSSVVVVSSSSSSSCbCMMGK
        SSSSSSVVVVSSSSSSSCbCMMGG
        .SSSSSSSSSSSSSSSSCbCMM..
        ..SSSSSSSSSS............
        ...HHH..TT..............
        ...HHH...T..............
        ..HHH...TT..............
        ..HHH...................
        .HHH....................
        """), mats={'N': ('#33383b', 4, 0), 'V': ('#7ad832', 4, 0.6), 'K': ('#f0ffc4', 4, 0.7),
                    'S': ('#42484b', 5, 0), 'C': ('#a0521e', 4, 0), 'b': ('#25292c', 4, 0),
                    'M': ('#6c7477', 5, 0), 'G': ('#b8f45c', 3, 0.7), 'H': ('#4e4036', 3, 0),
                    'T': ('#25292c', 1, 0)})
    A['meltdown_maul'] = dict(hold='blade', grip=(8, 23), rows=_rows("""
        .......MM.......
        ......MMMM......
        .SSSSSSSSSSSSSS.
        CSVVVSSSSSSSSSSF
        CVKVVVSSSrSSrSSF
        CVVVVVSSSSSSSSSF
        CVVVVVSSSrSSrSSF
        CSVVVSSSSSSSSSSF
        .SSSSSSSSSSSSSS.
        ......NNNN......
        """) + _handle(18, 16, (7, 8), 'HHHHBHHHHHWHWHWHWH') + _rows("""
        ......NNNN......
        .......vv.......
        """), mats={'M': ('#8c9497', 3, 0), 'S': ('#33383b', 6, 0), 'C': ('#25292c', 6, 0),
                    'V': ('#7ad832', 6, 0.6), 'v': ('#7ad832', 2, 0.6), 'K': ('#f0ffc4', 6, 0.7), 'F': ('#8c9497', 7, 0),
                    'r': ('#6c7477', 7, 0), 'N': ('#42484b', 4, 0), 'H': ('#4c423a', 2, 0),
                    'B': ('#bc6426', 3, 0.1), 'W': ('#bc6426', 2, 0.1)})
    return A


ART = _art()
NAMES = list(ART)


# ===================================================================== voxels -> cubes + texture
def _rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def depth_map(name):
    """(H, W) int array of per-pixel thickness (0 = empty)"""
    a = ART[name]
    rows, mats = a['rows'], a['mats']
    H, W = len(rows), len(rows[0])
    D = np.zeros((H, W), int)
    dome = [(r, c) for r in range(H) for c in range(W) if rows[r][c] in mats and len(mats[rows[r][c]]) > 3]
    if dome:
        cy = np.mean([p[0] for p in dome]) + 0.5
        cx = np.mean([p[1] for p in dome]) + 0.5
        rad = max(max(abs(r + 0.5 - cy), abs(c + 0.5 - cx)) for r, c in dome) + 0.7
    for r in range(H):
        for c in range(W):
            ch = rows[r][c]
            if ch == '.':
                continue
            m = mats[ch]
            d = m[1]
            if len(m) > 3:   # domed: thickest in the middle of the orb
                q = math.hypot(r + 0.5 - cy, c + 0.5 - cx) / rad
                d = max(2, int(round(m[1] * math.sqrt(max(0.0, 1 - q * q)) / 2)) * 2)
            D[r, c] = d
    return D


def _cubes(D):
    """greedy rectangles of equal depth: [(r0, c0, h, w, d)]"""
    H, W = D.shape
    used = np.zeros_like(D, bool)
    out = []
    for r in range(H):
        for c in range(W):
            if used[r, c] or D[r, c] == 0:
                continue
            d = D[r, c]
            w = 1
            while c + w < W and not used[r, c + w] and D[r, c + w] == d:
                w += 1
            h = 1
            while r + h < H and all(not used[r + h, c + k] and D[r + h, c + k] == d for k in range(w)):
                h += 1
            used[r:r + h, c:c + w] = True
            out.append((r, c, h, w, d))
    return out


def _front_colors(name):
    """(H, W, 3) front-face colour and (H, W) glow per pixel: pixel-art lighting from the upper left"""
    a = ART[name]
    rows, mats = a['rows'], a['mats']
    H, W = len(rows), len(rows[0])
    col = np.zeros((H, W, 3))
    glow = np.zeros((H, W))

    def m_at(r, c):
        return rows[r][c] if 0 <= r < H and 0 <= c < W else '.'
    for r in range(H):
        for c in range(W):
            ch = rows[r][c]
            if ch == '.':
                continue
            m = mats[ch]
            base = _rgb(m[0])
            lit = m_at(r - 1, c) != ch or m_at(r, c - 1) != ch
            shade = m_at(r + 1, c) != ch or m_at(r, c + 1) != ch
            if lit and not shade:
                v = base + (255 - base) * 0.2
            elif shade and not lit:
                v = base * 0.74
            else:
                v = base.copy()
            n = ((r * 7 + c * 13 + len(name)) % 5 - 2) * 0.018   # faint per-pixel grain
            col[r, c] = np.clip(v * (1 + n), 0, 255)
            glow[r, c] = m[2]
    return col, glow


def grip_px(name):
    gx, rg = ART[name]['grip']
    return gx, rg


def build(name):
    """-> (geo.Model with one bone 'weapon', RGBA texture). Bone pivot = grip = origin (bedrock px):
    art column c covers x in [c - gx, c - gx + 1], art row r covers y around rg - r, z centred on 0."""
    a = ART[name]
    gx, rg = grip_px(name)
    D = depth_map(name)
    assert D[int(rg), int(math.floor(gx - 0.5))] > 0, f'{name}: grip not on the weapon'
    M = Model(f'geometry.{NS}.held_{name}')
    b = M.bone('weapon', None, (0, 0, 0))
    for (r, c, h, w, d) in _cubes(D):
        x0 = c - gx
        y0 = rg - (r + h - 1) - 0.5
        b.box((x0, y0, -d / 2), (w, h, d), 'w')
    tw = 64
    while True:
        M.pack(width=tw, pad=1)
        if M.tex_h <= tw * 2 or tw >= 256:
            break
        tw *= 2
    col, glow = _front_colors(name)
    H, W = D.shape
    img = np.zeros((M.tex_h, M.tex_w, 4))
    side_gain = {'north': 1.0, 'south': 1.0, 'up': 1.0, 'down': 0.8, 'east': 0.9, 'west': 0.9}
    for cb in M.cubes():
        for f in FACES:
            res = face_texel_points(cb, f)
            if res is None:
                continue
            (fx, fy, fw, fh), P, n3, s, t = res
            q = P - n3[None, None, :] * 0.25           # step inside the cube: which art pixel is this?
            cc = np.clip(np.floor(q[..., 0] + gx).astype(int), 0, W - 1)
            rr = np.clip(np.floor(rg + 0.5 - q[..., 1]).astype(int), 0, H - 1)
            rgb = col[rr, cc] * side_gain[f]
            al = 255 - glow[rr, cc] * 127                  # entity_emissive_alpha: < 255 glows; >= 128 for the glint
            fx, fy = int(fx), int(fy)
            img[fy:fy + fh, fx:fx + fw, :3] = np.clip(rgb, 0, 255)
            img[fy:fy + fh, fx:fx + fw, 3] = al
    return M, Image.fromarray(img.round().astype(np.uint8), 'RGBA')


def geometry_json(M):
    g = M.to_json(vis_w=4, vis_h=4, vis_off=(0, 1, 0))
    g['format_version'] = '1.16.0'     # bone binding needs 1.16.0 geometry (as vanilla geometry.trident)
    g['minecraft:geometry'][0]['bones'][0]['binding'] = 'q.item_slot_to_bone_name(c.item_slot)'
    return g


# ===================================================================== how they are held
# the player's right arm in its rest poses (vanilla player animations), as geo.bone_matrices poses
TP_POSE = {'rightArm': {'rot': (-18.0, 0.0, 2.865)}}                       # animation.player.holding + bob
FP_POSE = {'rightArm': {'pos': (13.5, -10.0, 12.0), 'rot': (95.0, -45.0, 115.0)},   # first_person.empty_hand
           'rightItem': {'pos': (0.0, 0.0, -1.0)}}
EYE = np.array([0.0, 27.65, 0.0])     # first-person camera in model px (1.62 blocks / 0.9375 model scale)
FIST = (-6.0, 13.5, -0.5)             # grip point in the right arm (bedrock px): inside the fist
RIGHT_ITEM = (-6.0, 15.0, 1.0)


def rig_model():
    """bare player arm rig: body > rightArm > rightItem > weapon (pivots as the vanilla player)"""
    M = Model('rig')
    M.bone('waist', None, (0, 12, 0))
    M.bone('body', 'waist', (0, 24, 0))
    M.bone('rightArm', 'body', (-5, 22, 0))
    M.bone('rightItem', 'rightArm', RIGHT_ITEM)
    M.bone('weapon', 'rightItem', RIGHT_ITEM)
    return M


def _n(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def _ang(deg):
    return math.radians(deg)


FP_FOV, FP_ASPECT = 70.0, 16 / 9      # first-person view used to place the weapons (vertical fov)


def screen(p):
    """first-person screen position (0..1, 0..1 from the top left) of a model-space point (three space px);
    the camera sits at EYE looking along +z with screen-left = +x"""
    d = np.asarray(p, float) - EYE
    tn = math.tan(math.radians(FP_FOV / 2))
    return 0.5 + 0.5 * (-d[0] / d[2]) / (tn * FP_ASPECT), 0.5 - 0.5 * (d[1] / d[2]) / tn


def _ray(sx, sy):
    tn = math.tan(math.radians(FP_FOV / 2))
    return _n((-(sx - 0.5) * 2 * tn * FP_ASPECT, (0.5 - sy) * 2 * tn, 1.0))


# Third person: the model faces -z, its right side is +x (three space); U is where the shaft points (toward
# the tip), A where the art's right side (edge / bit / muzzle) faces. First person: `tip` is where the top of
# the weapon lands on a 16:9 screen (kept off the crosshair), A as above (+x is screen-left, toward the
# centre), `scale` shrinks a big weapon a little in first person only.
HOLDS = {
    'blade': dict(tp=dict(U=(0.10, 0.62, -0.78), A=(0.0, -0.78, -0.62)),
                  fp=dict(tip=(0.615, 0.27), A=(1.0, -0.8, 0.0), scale=0.8)),
    'pole': dict(tp=dict(U=(-0.11, 0.25, -0.96), A=(0.0, 1.0, 0.0)),
                 fp=dict(tip=(0.68, 0.08), A=(1.0, 0.0, 0.0), scale=0.85)),
    'staff': dict(tp=dict(U=(0.13, 1.0, -0.20), A=(0.0, 0.0, -1.0)),
                  fp=dict(tip=(0.68, 0.10), A=(1.0, 0.0, 0.0), scale=0.8)),
    'scythe': dict(tp=dict(U=(-0.04, 1.0, -0.24), A=(0.0, 0.0, 1.0)),
                   fp=dict(tip=(0.70, 0.04), A=(-1.0, 0.0, 0.0), scale=0.8)),
    'gun': dict(tp=dict(U=(0.15, 1.0, 0.0), A=(0.0, 0.0, -1.0)),
                fp=dict(U=(0.0, 1.0, 0.0), aim=64.0, scale=0.9)),
}


def _rig_mats(mode):
    return bone_matrices(rig_model(), TP_POSE if mode == 'tp' else FP_POSE)


def _decompose(R):
    """three-space rotation -> bedrock euler degrees (inverse of geo.rot_matrix)"""
    b = math.asin(max(-1.0, min(1.0, -R[2, 0])))
    a = math.atan2(R[1, 0], R[0, 0])
    c = math.atan2(R[2, 1], R[2, 2])
    rz, ry, rx = math.degrees(a), -math.degrees(b), -math.degrees(c)
    return rx, ry, rz


def solve_hold(name, mode):
    """-> (pos, rot, scale) for the 'weapon' bone in the given view ('tp' / 'fp')"""
    h = HOLDS[ART[name]['hold']][mode]
    sc = h.get('scale', 1.0)
    mats = _rig_mats(mode)
    arm, item = mats['rightArm'], mats['rightItem']
    G = (arm @ np.r_[to3(FIST), 1.0])[:3]                 # the fist, world (three space px)
    if 'aim' in h:      # a gun points its muzzle at the crosshair, `aim` px ahead; up = U
        A = _n(EYE + np.array([0.0, 0.0, h['aim']]) - G)
        U = _n(np.asarray(h['U'], float) - A * np.dot(h['U'], A))
    else:
        if 'tip' in h:  # the top of the weapon lands on that screen point: U from the grip to it
            L = (grip_px(name)[1] + 0.5) * sc
            r, o = _ray(*h['tip']), EYE - G
            b, c = float(np.dot(r, o)), float(np.dot(o, o)) - L * L
            t = -b + math.sqrt(max(0.0, b * b - c))
            U = _n(EYE + r * t - G)
        else:
            U = _n(h['U'])
        A = np.asarray(h['A'], float)
        A = _n(A - U * np.dot(A, U))
    ex = -A                                               # local three +x = bedrock -x = the art's left
    ez = np.cross(ex, U)
    Rw = np.column_stack([ex, U, ez])
    Rl = item[:3, :3].T @ Rw                              # rightItem is a rigid frame here (no scale)
    rot = _decompose(Rl)
    assert np.allclose(rot_matrix(*rot), Rl, atol=1e-6)
    L = np.linalg.inv(item) @ np.r_[G, 1.0]
    t3 = L[:3] - to3(RIGHT_ITEM)
    pos = (-t3[0], t3[1], t3[2])
    return tuple(round(float(v), 3) + 0.0 for v in pos), tuple(round(float(v), 3) + 0.0 for v in rot), sc


def fp_view(name):
    """first-person footprint: (screen bbox x0, y0, x1, y1, covers the crosshair?) of the posed weapon"""
    R = rigged(name)
    mats = bone_matrices(R, pose(name, 'fp'))
    from geo import model_quads
    P, _, _, _ = model_quads(R, mats)
    pts = P.reshape(-1, 3)
    s = np.array([screen(p) for p in pts])
    cover = False
    for q in P.reshape(-1, 4, 3):      # each face quad is convex: is the screen centre inside one?
        sq = np.array([screen(p) for p in q])
        e, w = sq[[1, 2, 3, 0]] - sq, 0.5 - sq
        cr = e[:, 0] * w[:, 1] - e[:, 1] * w[:, 0]
        if all(v >= 0 for v in cr) or all(v <= 0 for v in cr):
            cover = True
            break
    return s[:, 0].min(), s[:, 1].min(), s[:, 0].max(), s[:, 1].max(), cover


def pose(name, mode):
    """geo.bone_matrices pose dict for the rig in that view, weapon included"""
    pos, rot, sc = solve_hold(name, mode)
    p = {k: dict(v) for k, v in (TP_POSE if mode == 'tp' else FP_POSE).items()}
    p['weapon'] = {'pos': pos, 'rot': rot, 'scale': sc}
    return p


def rigged(name):
    """the weapon's cubes on the rig's 'weapon' bone (grip moved onto the rightItem pivot), sharing the
    weapon texture: for previews and clip checks"""
    W, _ = build(name)
    R = rig_model()
    b = R.bones['weapon']
    for c in W.cubes():
        o = c.origin
        nc = b.box((o[0] + RIGHT_ITEM[0], o[1] + RIGHT_ITEM[1], o[2] + RIGHT_ITEM[2]), c.size, c.mat)
        nc.uv = c.uv
    R.tex_w, R.tex_h = W.tex_w, W.tex_h
    return R


# ===================================================================== pack files
def animations(name):
    out = {}
    for mode, nm in (('fp', 'first_person'), ('tp', 'third_person')):
        pos, rot, sc = solve_hold(name, mode)
        bone = {"position": list(pos), "rotation": list(rot)}
        if sc != 1.0:
            bone["scale"] = sc
        out[f"animation.{NS}.held_{name}.{nm}"] = {"loop": True, "bones": {"weapon": bone}}
    return {"format_version": "1.10.0", "animations": out}


def attachable(name):
    return {"format_version": "1.10.0", "minecraft:attachable": {"description": {
        "identifier": f"{NS}:{name}",
        "materials": {"default": "entity_emissive_alpha", "enchanted": "entity_alphatest_glint"},
        "textures": {"default": f"textures/models/weapons/{NS}_{name}",
                     "enchanted": "textures/misc/enchanted_item_glint"},
        "geometry": {"default": f"geometry.{NS}.held_{name}"},
        "animations": {"first_person": f"animation.{NS}.held_{name}.first_person",
                       "third_person": f"animation.{NS}.held_{name}.third_person"},
        "scripts": {"animate": [{"first_person": "c.is_first_person"}, {"third_person": "!c.is_first_person"}]},
        "render_controllers": [f"controller.render.{NS}.held_weapon"]}}}


RENDER_CONTROLLER = {"format_version": "1.10.0", "render_controllers": {
    f"controller.render.{NS}.held_weapon": {
        "geometry": "Geometry.default",
        "materials": [{"*": "variable.is_enchanted ? Material.enchanted : Material.default"}],
        "textures": ["Texture.default", "Texture.enchanted"]}}}


def write(RP, names):
    """geometry, texture, animations and attachable for each weapon (+ the shared render controller)"""
    def W(path, obj):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            json.dump(obj, f, indent=1)
    os.makedirs(f'{RP}/textures/models/weapons', exist_ok=True)
    for name in names:
        M, tex = build(name)
        tex.save(f'{RP}/textures/models/weapons/{NS}_{name}.png')
        W(f'{RP}/models/entity/{NS}_held_{name}.geo.json', geometry_json(M))
        W(f'{RP}/animations/{NS}_held_{name}.animation.json', animations(name))
        W(f'{RP}/attachables/{NS}_{name}.json', attachable(name))
    W(f'{RP}/render_controllers/{NS}_held_weapon.render_controllers.json', RENDER_CONTROLLER)


if __name__ == '__main__':
    for n in NAMES:
        M, tex = build(n)
        x0, y0, x1, y1, cov = fp_view(n)
        print(f'{n:18s} {len(ART[n]["rows"][0]):2d}x{len(ART[n]["rows"]):2d} px  {len(list(M.cubes())):3d} cubes  '
              f'tex {tex.size}  fp screen x {x0:.2f}-{x1:.2f} y {y0:.2f}-{y1:.2f} crosshair {"COVERED" if cov else "clear"}')
