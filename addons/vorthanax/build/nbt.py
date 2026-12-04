"""Little-endian NBT writer (Bedrock) and .mcstructure export."""
import struct, io

END, BYTE, SHORT, INT, LONG, FLOAT, DOUBLE, BYTE_ARRAY, STRING, LIST, COMPOUND = range(11)


class Int(int):
    pass


class Byte(int):
    pass


class TList(list):
    """typed list: TList(tag, items)"""

    def __init__(self, tag, items=()):
        super().__init__(items)
        self.tag = tag


def _tag_of(v):
    if isinstance(v, Byte) or isinstance(v, bool):
        return BYTE
    if isinstance(v, int):
        return INT
    if isinstance(v, float):
        return FLOAT
    if isinstance(v, str):
        return STRING
    if isinstance(v, TList):
        return LIST
    if isinstance(v, dict):
        return COMPOUND
    raise TypeError(type(v))


def _w_str(f, s):
    b = s.encode('utf-8')
    f.write(struct.pack('<H', len(b)))
    f.write(b)


def _w_payload(f, tag, v):
    if tag == BYTE:
        f.write(struct.pack('<b', int(v)))
    elif tag == INT:
        f.write(struct.pack('<i', int(v)))
    elif tag == FLOAT:
        f.write(struct.pack('<f', float(v)))
    elif tag == STRING:
        _w_str(f, v)
    elif tag == LIST:
        f.write(struct.pack('<b', v.tag if len(v) else (v.tag or END)))
        f.write(struct.pack('<i', len(v)))
        for it in v:
            _w_payload(f, v.tag, it)
    elif tag == COMPOUND:
        for k, it in v.items():
            t = _tag_of(it)
            f.write(struct.pack('<b', t))
            _w_str(f, k)
            _w_payload(f, t, it)
        f.write(struct.pack('<b', END))
    else:
        raise TypeError(tag)


def dumps(root):
    f = io.BytesIO()
    f.write(struct.pack('<b', COMPOUND))
    _w_str(f, '')
    _w_payload(f, COMPOUND, root)
    return f.getvalue()


BLOCK_VERSION = 18163713  # 1.21.40.1 - the game upgrades older palette entries itself


def parse_block(b):
    """'minecraft:oak_stairs[weirdo_direction=2,upside_down_bit=false]' -> (name, {state: value})"""
    if '[' not in b:
        return b, {}
    name, rest = b.split('[', 1)
    st = {}
    for kv in rest.rstrip(']').split(','):
        if not kv.strip():
            continue
        k, v = kv.split('=', 1)
        k, v = k.strip(), v.strip()
        if v in ('true', 'false'):
            st[k] = (v == 'true')
        elif v.lstrip('-').isdigit():
            st[k] = int(v)
        else:
            st[k] = v.strip('"')
    return name, st


def mcstructure(blocks, size, states=None, void=False):
    """blocks: dict (x,y,z) -> block id (air omitted). size: (sx,sy,sz).
    A block id may carry its states inline: 'minecraft:lantern[hanging=true]'.
    states: optional dict block id -> {state: value}. void=True leaves every unset voxel as
    structure void (placing it never overwrites what is already there, e.g. sea water). Returns bytes."""
    sx, sy, sz = size
    states = states or {}
    pal = ['minecraft:air']
    pidx = {'minecraft:air': 0}
    n = sx * sy * sz
    idx = [-1 if void else 0] * n
    for (x, y, z), b in blocks.items():
        if not (0 <= x < sx and 0 <= y < sy and 0 <= z < sz):
            continue
        if b not in pidx:
            pidx[b] = len(pal)
            pal.append(b)
        idx[(x * sy + y) * sz + z] = pidx[b]
    palette = TList(COMPOUND, [])
    for b in pal:
        name, inline = parse_block(b)
        st = {}
        for k, v in list(inline.items()) + list(states.get(b, {}).items()):
            st[k] = Int(v) if isinstance(v, int) and not isinstance(v, bool) else (Byte(v) if isinstance(v, bool) else v)
        palette.append({'name': name, 'states': st, 'version': Int(BLOCK_VERSION)})
    root = {
        'format_version': Int(1),
        'size': TList(INT, [Int(sx), Int(sy), Int(sz)]),
        'structure': {
            'block_indices': TList(LIST, [TList(INT, [Int(i) for i in idx]), TList(INT, [Int(-1)] * n)]),
            'entities': TList(COMPOUND, []),
            'palette': {'default': {'block_palette': palette, 'block_position_data': {}}},
        },
        'structure_world_origin': TList(INT, [Int(0), Int(0), Int(0)]),
    }
    return dumps(root)


# ------------------------------------------------------------------ reader (for tests)
def loads(data):
    f = io.BytesIO(data)

    def r_str():
        (n,) = struct.unpack('<H', f.read(2))
        return f.read(n).decode('utf-8')

    def r_payload(tag):
        if tag == BYTE:
            return struct.unpack('<b', f.read(1))[0]
        if tag == SHORT:
            return struct.unpack('<h', f.read(2))[0]
        if tag == INT:
            return struct.unpack('<i', f.read(4))[0]
        if tag == LONG:
            return struct.unpack('<q', f.read(8))[0]
        if tag == FLOAT:
            return struct.unpack('<f', f.read(4))[0]
        if tag == DOUBLE:
            return struct.unpack('<d', f.read(8))[0]
        if tag == STRING:
            return r_str()
        if tag == LIST:
            (t,) = struct.unpack('<b', f.read(1))
            (n,) = struct.unpack('<i', f.read(4))
            return [r_payload(t) for _ in range(n)]
        if tag == COMPOUND:
            out = {}
            while True:
                (t,) = struct.unpack('<b', f.read(1))
                if t == END:
                    return out
                k = r_str()
                out[k] = r_payload(t)
        raise ValueError(tag)

    (t,) = struct.unpack('<b', f.read(1))
    assert t == COMPOUND
    r_str()
    return r_payload(COMPOUND)
