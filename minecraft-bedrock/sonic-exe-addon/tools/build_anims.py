#!/usr/bin/env python3
"""Write the resource-pack animation + animation-controller files for Sonic.exe and Xoniezer.

Every part of both bodies moves:
  always   breathing, ear twitches, fingers that curl and twitch on their own, glove cuffs and
           sock fluff that flutter, quills that ripple, bounce with each step and stream back
           with speed
  moving   stalking walk with knee bends and toe roll; Sonic.exe runs with his arms swept back,
           Xoniezer sprints hunched with his claws out
  actions  laugh (jaw chattering, clutching his stomach), point, grab (hands open, then clench),
           float, glitch, peek (gripping the corner), crawl, scream, too_slow (the finger wag),
           stretch (Lord X: one arm stretches across the room), slam (both fists into the ground),
           and Xoniezer's talk, strings (every finger pulling its own string), lunge, transform

Rotation signs (Bedrock): negative X raises a limb forward; positive X bends a knee back and
points toes down; positive X opens the jaw and lifts a quill tip. Fingers curl toward the palm
with negative Z on the right hand and positive Z on the left. Left-side values are mirrored
from the right-side ones (Y and Z negated).
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")

TENTACLES = ["tentacle_1", "tentacle_2", "tentacle_3", "tentacle_4"]
SEGS = 6
QUILLS = ["quill_top", "quill_ur", "quill_ul", "quill_mr", "quill_ml", "quill_lr", "quill_ll", "quill_back"]
QSEGS = 7
XTENT = [f"xt_{i}" for i in range(1, 7)]
FINGERS = ["index", "middle", "ring"]

LT = "query.life_time"
AT = "query.anim_time"
DIST = "query.modified_distance_moved"
SPD = "math.min(query.modified_move_speed, 1.0)"
ATK = "math.sin(variable.attack_time * 180.0)"
ACT = "query.property('sonicexe:action')"
ST = "query.property('sonicexe:state')"
FORM = "query.property('sonicexe:form')"
XACT = ACT  # older name
XST = ST


# ----------------------------------------------------------------- helpers
def num(v):
    return isinstance(v, (int, float))


def neg(v):
    return -v if num(v) else f"-({v})"


def add(a, b):
    if num(a) and num(b):
        return a + b
    if num(a) and a == 0:
        return b
    if num(b) and b == 0:
        return a
    return f"({a}) + ({b})"


def mul(a, b):
    if num(a) and num(b):
        return a * b
    return f"({a}) * ({b})"


def rot(x=0.0, y=0.0, z=0.0):
    return {"rotation": [x, y, z]}


def both(name, x=0.0, y=0.0, z=0.0, key="rotation"):
    """The same motion on both sides: right as given, left mirrored."""
    return {f"right_{name}": {key: [x, y, z]}, f"left_{name}": {key: [x, neg(y), neg(z)] if key == "rotation" else [neg(x), y, z]}}


def side(s, name, x=0.0, y=0.0, z=0.0):
    """A right-side rotation, mirrored when s == 'left'."""
    if s == "left":
        return {f"left_{name}": rot(x, neg(y), neg(z))}
    return {f"right_{name}": rot(x, y, z)}


def merge(*parts):
    out = {}
    for d in parts:
        for bone, ch in d.items():
            o = out.setdefault(bone, {})
            for key, v in ch.items():
                if key not in o:
                    o[key] = v
                elif key == "scale":
                    a, b = o[key], v
                    a3 = a if isinstance(a, list) else [a, a, a]
                    b3 = b if isinstance(b, list) else [b, b, b]
                    o[key] = [mul(x, y) for x, y in zip(a3, b3)]
                else:
                    o[key] = [add(x, y) for x, y in zip(o[key], v)]
    return out


def hand(s, curl=0.0, tip=None, thumb=0.0, spread=0.0, index=None, middle=None, ring=None):
    """A hand pose for side s. curl/tip are degrees toward the palm (strings allowed)."""
    sgn = -1 if s == "right" else 1
    over = {"index": index, "middle": middle, "ring": ring}
    out = {}
    for k, f in enumerate(FINGERS):
        c = over[f] if over[f] is not None else curl
        t = tip if tip is not None and over[f] is None else (mul(c, 1.25))
        sp = [neg(spread), 0.0, spread][k]
        out[f"{s}_{f}"] = rot(sp, 0.0, mul(c, sgn))
        out[f"{s}_{f}2"] = rot(0.0, 0.0, mul(t, sgn))
    out[f"{s}_thumb"] = rot(thumb, 0.0, 0.0)
    return out


def hands(**kw):
    return merge(hand("right", **kw), hand("left", **kw))


def anim(bones, length=None, loop=True):
    a = {"loop": loop, "bones": bones}
    if length:
        a["animation_length"] = length
    return a


# ----------------------------------------------------------------- shared layers
def always_layers(n, has_jaw=True):
    a = {}
    a[n + "look_at_target"] = anim({"head": rot("query.target_x_rotation", "query.target_y_rotation", 0.0)})
    breathe = merge(
        {"body": rot(f"math.sin({LT} * 80.0) * 1.3", 0.0, 0.0),
         "head": rot(f"-math.sin({LT} * 80.0 + 40.0) * 1.0", 0.0, f"math.sin({LT} * 23.0) * 2.0")},
        both("arm", f"math.sin({LT} * 80.0 + 20.0) * 1.6", 0.0, f"math.sin({LT} * 80.0) * 1.0"),
        both("forearm", f"math.sin({LT} * 61.0) * 2.0"),
    )
    if has_jaw:
        breathe = merge(breathe, {"jaw": rot(f"math.max(0.0, math.sin({LT} * 31.0)) * 2.5")})
    a[n + "breathe"] = anim(breathe)
    a[n + "ears"] = anim({
        "right_ear": rot(f"(math.mod({LT} + 2.1, 6.1) < 0.10) ? 14.0 : 0.0", 0.0, f"(math.mod({LT} + 0.4, 4.3) < 0.12) ? -18.0 : 0.0"),
        "left_ear": rot(f"(math.mod({LT} + 4.0, 5.3) < 0.10) ? 14.0 : 0.0", 0.0, f"(math.mod({LT} + 1.7, 3.9) < 0.12) ? 18.0 : 0.0"),
    })
    # Fingers never quite stop: a slow curl, and every few seconds a sharp twitch.
    fing = {}
    for s, off in (("right", 0.0), ("left", 1.3)):
        sgn = -1 if s == "right" else 1
        for k, f in enumerate(FINGERS):
            ph = off + k * 0.61
            c = f"(16.0 + math.sin({LT} * 57.0 + {k * 70 + off * 90:.0f}.0) * 7.0 + ((math.mod({LT} * 1.3 + {ph:.2f}, 3.7) < 0.09) ? 38.0 : 0.0))"
            fing[f"{s}_{f}"] = rot(0.0, 0.0, mul(c, sgn))
            fing[f"{s}_{f}2"] = rot(0.0, 0.0, mul(f"({c}) * 1.2", sgn))
        fing[f"{s}_thumb"] = rot(f"8.0 + math.sin({LT} * 44.0 + {off * 50:.0f}.0) * 6.0", 0.0, 0.0)
        fing[f"{s}_hand"] = rot(0.0, 0.0, f"((math.mod({LT} * 0.9 + {off:.1f}, 4.9) < 0.12) ? {sgn * -10}.0 : 0.0)")
    a[n + "fingers_idle"] = anim(fing)
    a[n + "fluff"] = anim(merge(
        both("cuff", f"math.sin({LT} * 160.0) * (1.0 + {SPD} * 4.0)", 0.0, f"math.cos({LT} * 133.0) * (1.0 + {SPD} * 3.0)"),
        both("sock", f"math.sin({LT} * 190.0 + 40.0) * (0.6 + {SPD} * 3.0)", 0.0, f"math.cos({LT} * 151.0) * (0.6 + {SPD} * 2.0)"),
    ))
    flow = {}
    for qi, q in enumerate(QUILLS):
        for i in range(QSEGS):
            amp_x = 0.8 + i * 0.95
            amp_y = 0.6 + i * 0.7
            flow[f"{q}_s{i}"] = rot(
                f"math.sin({LT} * 46.0 - {i * 42 - qi * 37}.0) * {amp_x:.2f}"
                f" + {SPD} * {SPD} * {(i + 1) * 2.2:.1f}"
                f" + math.sin({DIST} * 56.0 + {i * 30}.0) * math.min(query.modified_move_speed * 2.0, 1.0) * {i * 0.9:.1f}",
                f"math.cos({LT} * 34.0 - {i * 35 - qi * 29}.0) * {amp_y:.2f}", 0.0)
    a[n + "quill_flow"] = anim(flow)
    return a


def walk_arm_swing(ph, amp):
    return {"right_arm": rot(f"-math.cos({ph}) * 18.0 * {amp}"), "left_arm": rot(f"math.cos({ph}) * 18.0 * {amp}"),
            "right_forearm": rot(f"-10.0 - math.max(0.0, -math.cos({ph} + 40.0)) * 16.0"),
            "left_forearm": rot(f"-10.0 - math.max(0.0, math.cos({ph} + 40.0)) * 16.0"),
            "right_hand": rot(0.0, 0.0, f"math.sin({ph} + 60.0) * 6.0"), "left_hand": rot(0.0, 0.0, f"math.sin({ph} + 240.0) * 6.0")}


def locomotion(n, run_style, walk_arms="swing"):
    a = {}
    ph = f"({DIST} * 28.0)"
    amp = f"math.min(1.0, query.modified_move_speed * 2.5)"
    a[n + "walk"] = anim(merge(
        {"root": {"position": [0.0, f"-math.abs(math.cos({ph})) * 0.6 * {amp}", 0.0]},
         "body": rot(4.0, f"math.sin({ph}) * 4.0", f"math.cos({ph}) * 2.0"),
         "head": rot(f"math.sin({ph} * 2.0) * 1.5", 0.0, 0.0)},
        {"right_leg": rot(f"math.cos({ph}) * 28.0 * {amp}"), "left_leg": rot(f"-math.cos({ph}) * 28.0 * {amp}"),
         "right_shin": rot(f"math.max(0.0, math.sin({ph})) * 38.0 * {amp}"),
         "left_shin": rot(f"math.max(0.0, -math.sin({ph})) * 38.0 * {amp}"),
         "right_foot": rot(f"(math.max(0.0, math.cos({ph})) * 16.0 - math.max(0.0, math.sin({ph})) * 10.0) * {amp}"),
         "left_foot": rot(f"(math.max(0.0, -math.cos({ph})) * 16.0 - math.max(0.0, -math.sin({ph})) * 10.0) * {amp}"),
         **(walk_arm_swing(ph, amp) if walk_arms == "swing" else {})},
        hands(curl=14.0) if walk_arms == "swing" else merge(BEHIND, hands(curl=50.0), {"head": rot(-6.0), "body": rot(-6.0)}),
    ))
    rp = f"({DIST} * 30.0)"
    legs = {
        "root": {"position": [0.0, f"-math.abs(math.sin({rp})) * 1.2 + 0.4", 0.0]},
        "right_leg": rot(f"-12.0 + math.cos({rp}) * 58.0"), "left_leg": rot(f"-12.0 - math.cos({rp}) * 58.0"),
        "right_shin": rot(f"14.0 + math.max(0.0, math.sin({rp})) * 82.0"),
        "left_shin": rot(f"14.0 + math.max(0.0, -math.sin({rp})) * 82.0"),
        "right_foot": rot(f"math.max(0.0, math.cos({rp})) * 28.0"), "left_foot": rot(f"math.max(0.0, -math.cos({rp})) * 28.0"),
    }
    if run_style == "sonic":
        # the classic run: leaning in, arms swept straight back, hands open
        upper = merge(
            {"body": rot(24.0, 0.0, f"math.sin({rp}) * 3.0"), "head": rot(-20.0)},
            {"right_arm": rot(f"62.0 + math.sin({rp}) * 8.0", 0.0, 14.0), "left_arm": rot(f"62.0 - math.sin({rp}) * 8.0", 0.0, -14.0)},
            both("forearm", -18.0),
            hands(curl=-8.0, spread=10.0, thumb=-10.0),
        )
    else:
        # hunched sprint, claws reaching for you
        upper = merge(
            {"body": rot(30.0, 0.0, f"math.sin({rp}) * 4.0"), "head": rot(-26.0)},
            {"right_arm": rot(f"-62.0 + math.sin({rp}) * 14.0", 0.0, -10.0), "left_arm": rot(f"-62.0 - math.sin({rp}) * 14.0", 0.0, 10.0)},
            both("forearm", -16.0),
            hands(curl=42.0, tip=62.0, spread=16.0, thumb=-20.0),
        )
    a[n + "run"] = anim(merge(legs, upper))
    a[n + "attack"] = anim(merge(
        {"body": rot(f"{ATK} * 14.0", f"{ATK} * 16.0", 0.0), "jaw": rot(f"{ATK} * 26.0")},
        {"right_arm": rot(f"-150.0 * {ATK}", f"-25.0 * {ATK}", f"20.0 * {ATK}"), "left_arm": rot(f"-60.0 * {ATK}", f"20.0 * {ATK}", 0.0),
         "right_forearm": rot(f"-20.0 * {ATK}")},
        hand("right", curl=f"-15.0 + {ATK} * 100.0", spread=f"18.0 * (1.0 - {ATK})"),
    ))
    return a


def actions(n, who="exe"):
    a = {}
    shake = f"math.sin({LT} * 1700.0)"
    a[n + "laugh"] = anim(merge(
        {"body": rot(f"-8.0 + {shake} * 3.0", 0.0, f"{shake} * 2.0"),
         "head": rot(f"-30.0 + {shake} * 6.0", 0.0, f"math.sin({LT} * 300.0) * 9.0"),
         "jaw": rot(f"16.0 + math.abs(math.sin({LT} * 900.0)) * 18.0")},
        # clutching his stomach
        {"right_arm": rot(f"-30.0 + {shake} * 6.0", 0.0, -24.0), "left_arm": rot(f"-30.0 - {shake} * 6.0", 0.0, 24.0)},
        both("forearm", -72.0),
        hands(curl=62.0, thumb=30.0),
    ))
    a[n + "point"] = anim(merge(
        {"body": rot(-6.0), "head": rot(0.0, 0.0, 16.0), "jaw": rot(6.0)},
        {"right_arm": rot(f"-92.0 + math.sin({LT} * 120.0) * 1.5", -8.0, 0.0), "right_forearm": rot(6.0)},
        hand("right", curl=0.0, index=-6.0, middle=95.0, ring=100.0, thumb=55.0),
        hand("left", curl=30.0),
    ))
    # hands open wide, then snap shut around you
    clench = f"(({AT} < 0.45) ? -12.0 : 96.0)"
    a[n + "grab"] = anim(merge(
        {"body": rot(12.0), "jaw": rot(16.0)},
        {"right_arm": rot(f"-96.0 + math.sin({LT} * 500.0) * 4.0", -12.0, 0.0),
         "left_arm": rot(f"-96.0 - math.sin({LT} * 500.0) * 4.0", 12.0, 0.0)},
        both("forearm", -16.0),
        hands(curl=clench, spread=f"(({AT} < 0.45) ? 20.0 : 0.0)", thumb=f"(({AT} < 0.45) ? -40.0 : 30.0)"),
    ), length=20)
    a[n + "float"] = exe_hover(7.0) if who == "exe" else x_hover(8.0)
    r = lambda a_, b_: f"math.random({a_}, {b_})"
    a[n + "glitch"] = anim(merge(
        {"root": {"position": [r(-1.5, 1.5), r(-0.5, 1.0), r(-1.5, 1.5)], "scale": [r(0.85, 1.15), r(0.9, 1.1), 1.0]},
         "head": rot(r(-25.0, 25.0), r(-30.0, 30.0), r(-35.0, 35.0)), "jaw": rot(r(0.0, 30.0))},
        both("arm", r(-30.0, 30.0), 0.0, r(-15.0, 15.0)),
        hands(curl=r(-20.0, 100.0)),
    ))
    twitch = "((math.random(0.0, 1.0) > 0.96) ? math.random(-14.0, 14.0) : 0.0)"
    # half hidden behind a corner, head tipped right over, one hand gripping the edge
    a[n + "peek"] = anim(merge(
        {"body": rot(8.0, 0.0, 6.0),
         "head": rot(f"-6.0 + math.sin({LT} * 37.0) * 2.0", twitch, f"64.0 + {twitch}")},
        {"right_arm": rot(-74.0, 0.0, -14.0), "right_forearm": rot(-38.0), "left_arm": rot(4.0, 0.0, -4.0)},
        hand("right", curl=82.0, tip=95.0, thumb=40.0),
        hand("left", curl=f"20.0 + {twitch}"),
    ))
    gait = f"math.sin({LT} * 520.0)"
    # on all fours, fast: claws on the ground, knees folded under him
    a[n + "crawl"] = anim(merge(
        {"root": {"position": [0.0, -4.0, 0.0]},
         "body": rot(82.0, 0.0, f"{gait} * 5.0"),
         "head": rot(f"-78.0 + {twitch}", 0.0, f"math.sin({LT} * 140.0) * 10.0"),
         "jaw": rot(f"8.0 + math.abs({gait}) * 10.0")},
        {"right_arm": rot(f"-122.0 + {gait} * 16.0", 0.0, 12.0), "left_arm": rot(f"-122.0 - {gait} * 16.0", 0.0, -12.0)},
        both("forearm", 10.0),
        hands(curl=f"40.0 + math.abs({gait}) * 25.0", tip=70.0, spread=18.0, thumb=-30.0),
        {"right_leg": rot(f"-30.0 - {gait} * 14.0", 0.0, 8.0), "left_leg": rot(f"-30.0 + {gait} * 14.0", 0.0, -8.0),
         "right_shin": rot(98.0), "left_shin": rot(98.0),
         "right_foot": rot(30.0), "left_foot": rot(30.0)},
    ))
    tremble = f"math.random(-4.0, 4.0)"
    a[n + "scream"] = anim(merge(
        {"body": rot(f"-6.0 + {tremble}", 0.0, tremble), "head": rot(f"-14.0 + math.random(-6.0, 6.0)", tremble, f"math.random(-8.0, 8.0)"),
         "jaw": rot(f"38.0 + math.random(-4.0, 4.0)")},
        {"right_arm": rot(f"-40.0 + {tremble}", 0.0, f"42.0 + {tremble}"), "left_arm": rot(f"-40.0 + {tremble}", 0.0, f"-42.0 + {tremble}")},
        both("forearm", -20.0),
        hands(curl=f"-18.0 + {tremble}", spread=24.0, thumb=-40.0),
    ))
    # Sonic's finger wag ("too slow"), from the most unsettling angle
    a[n + "too_slow"] = anim(merge(
        {"head": rot(4.0, 0.0, 14.0), "jaw": rot(f"6.0 + math.abs(math.sin({LT} * 300.0)) * 6.0")},
        {"right_arm": rot(-104.0, 0.0, -12.0), "right_forearm": rot(-62.0),
         "right_hand": rot(0.0, 0.0, f"math.sin({LT} * 720.0) * 24.0"),
         "left_arm": rot(-8.0, 0.0, -34.0), "left_forearm": rot(-70.0)},
        hand("right", index=-4.0, middle=96.0, ring=100.0, thumb=55.0),
        hand("left", curl=70.0, thumb=30.0),
    ))
    # Lord X: one arm stretches out across the room and snaps shut around you
    k = f"(1.0 + math.min({AT} * 7.0, 3.4))"
    a[n + "stretch"] = anim(merge(
        {"body": rot(10.0), "head": rot(0.0, 0.0, 10.0), "jaw": rot(20.0)},
        {"right_arm": {"rotation": [f"-90.0 + math.sin({LT} * 200.0) * 2.0", -6.0, 0.0], "scale": [0.75, k, 0.75]},
         "right_forearm": {"rotation": [0.0, 0.0, 0.0], "scale": [1.3333, f"1.0 / {k}", 1.3333]}},
        hand("right", curl=f"(({AT} < 0.55) ? -14.0 : 100.0)", spread=f"(({AT} < 0.55) ? 22.0 : 0.0)", thumb=-30.0),
        hand("left", curl=50.0),
    ), length=20)
    # both fists up, then down into the ground (the bone spikes come out of it)
    ph = f"math.min({AT} * 2.6, 1.0)"
    a[n + "slam"] = anim(merge(
        {"body": rot(f"-10.0 + {ph} * 42.0"), "head": rot(f"-10.0 + {ph} * 10.0"), "jaw": rot(f"10.0 + {ph} * 24.0")},
        both("arm", f"-168.0 + {ph} * 150.0", 0.0, f"10.0 - {ph} * 4.0"),
        both("forearm", f"-30.0 + {ph} * 20.0"),
        hands(curl=92.0, tip=100.0, thumb=40.0),
        {"right_leg": rot(f"-{ph} * 20.0"), "left_leg": rot(f"{ph} * 16.0"), "right_shin": rot(f"{ph} * 34.0")},
    ), length=20)
    return a


# ----------------------------------------------------------------- v3.3: floats, moves, invisibility
# Moves are a second channel (entity property sonicexe:move) so the action enum stays under 16.
MOVES = ["charge", "charge_grab", "charge_hit", "trickery", "counter", "counter_hit", "smoke", "soul", "warp", "dominate"]
MV = "query.property('sonicexe:move')"
INV = "query.property('sonicexe:invis')"


def clamp01(e):
    return f"math.clamp({e}, 0.0, 1.0)"


def ease(t):
    return f"(({t}) * ({t}) * (3.0 - 2.0 * ({t})))"


# Xoniezer's hands clasped behind his back (calm, arrogant): upper arms back and in, forearms folded across the spine
BEHIND_R = {"right_arm": rot(24.0, 0.0, -14.0), "right_forearm": rot(42.0, 0.0, -74.0)}
BEHIND_L = {"left_arm": rot(24.0, 0.0, 14.0), "left_forearm": rot(40.0, 0.0, 72.0)}
BEHIND = merge(BEHIND_R, BEHIND_L)


def string_fingers(speed=600.0):
    out = {}
    for s, off in (("right", 0), ("left", 1)):
        sgn = -1 if s == "right" else 1
        for k, f in enumerate(FINGERS):
            c = f"(30.0 + math.sin({LT} * {speed} + {k * 120 + off * 60}.0) * 38.0)"
            out[f"{s}_{f}"] = rot(0.0, 0.0, mul(c, sgn))
            out[f"{s}_{f}2"] = rot(0.0, 0.0, mul(f"({c}) * 1.2", sgn))
        out[f"{s}_thumb"] = rot(f"math.sin({LT} * {speed} + {off * 90 + 200}.0) * 25.0", 0.0, 0.0)
    return out


def exe_hover(height):
    """2011X's hover (the Outcome Memories invisible idle): hunched, head hanging forward with a slow tilt,
    arms dead straight with the hands dangling, legs pressed together and toes pointed straight down."""
    jerk = f"((math.mod({LT} * 1.7, 4.1) < 0.12) ? 9.0 : 0.0)"
    return anim(merge(
        {"root": {"position": [0.0, f"{height} + math.sin({LT} * 95.0) * 0.9 + math.sin({LT} * 31.0) * 0.6", 0.0]},
         "body": rot(f"-5.0 + math.sin({LT} * 95.0 + 60.0) * 1.5", 0.0, f"math.sin({LT} * 41.0) * 2.0"),
         "head": rot(f"20.0 + {jerk}", f"math.sin({LT} * 17.0) * 6.0", f"10.0 + math.sin({LT} * 23.0) * 6.0 + {jerk}"),
         "jaw": rot(f"3.0 + math.max(0.0, math.sin({LT} * 50.0)) * 4.0")},
        {"right_arm": rot(f"-9.0 + math.sin({LT} * 60.0) * 2.0", 0.0, -5.0), "left_arm": rot(f"-9.0 + math.sin({LT} * 60.0 + 70.0) * 2.0", 0.0, 5.0)},
        both("forearm", 8.0),
        hands(curl=f"24.0 + math.sin({LT} * 70.0) * 6.0", tip=32.0, thumb=10.0),
        {"right_leg": rot(f"4.0 + math.sin({LT} * 60.0) * 2.0", 0.0, -3.0), "left_leg": rot(f"6.0 - math.sin({LT} * 60.0) * 2.0", 0.0, 3.0),
         "right_shin": rot(10.0), "left_shin": rot(13.0), "right_foot": rot(58.0), "left_foot": rot(58.0)},
    ))


def x_hover(height):
    """Xoniezer's levitation: upright like a god, arms folded, one knee drawn up, chin raised,
    turning slowly to look down at you."""
    return anim(merge(
        {"root": {"position": [0.0, f"{height} + math.sin({LT} * 70.0) * 1.4", 0.0]},
         "body": rot(f"-4.0 + math.sin({LT} * 70.0 + 40.0) * 1.0", f"math.sin({LT} * 22.0) * 10.0", 0.0),
         "head": rot(f"-9.0 + math.sin({LT} * 35.0) * 2.0", 0.0, f"math.sin({LT} * 18.0) * 5.0")},
        CROSSED,
        hand("right", curl=55.0, index=f"((math.mod({LT} * 2.0, 3.0) < 0.3) ? 26.0 : 0.0)", thumb=20.0),
        hand("left", curl=60.0, thumb=20.0),
        {"right_leg": rot(f"-62.0 + math.sin({LT} * 70.0) * 3.0", 0.0, 8.0), "right_shin": rot(f"96.0 + math.sin({LT} * 70.0) * 3.0"),
         "right_foot": rot(24.0),
         "left_leg": rot(f"6.0 + math.sin({LT} * 70.0 + 90.0) * 2.0", 0.0, -2.0), "left_shin": rot(8.0), "left_foot": rot(52.0)},
    ))


def exe_moves(n):
    """2011X: feral, fast, all claws. Taken from his Outcome Memories moveset."""
    a = {}
    z = f"math.sin({LT} * 420.0)"
    # Charge: flat out through the air, one claw reaching for you, the other trailing
    a[n + "m_charge"] = anim(merge(
        {"root": {"position": [0.0, f"9.0 + math.sin({LT} * 300.0) * 0.5", 0.0]},
         "body": rot(f"68.0 + {z} * 2.0", 0.0, f"math.sin({LT} * 260.0) * 3.0"),
         "head": rot(-62.0, 0.0, f"math.sin({LT} * 140.0) * 4.0"), "jaw": rot(f"18.0 + math.abs({z}) * 8.0")},
        {"right_arm": rot(f"-160.0 + math.sin({LT} * 380.0) * 4.0", 6.0, 10.0), "right_forearm": rot(4.0),
         "left_arm": rot(f"18.0 + math.sin({LT} * 300.0) * 3.0", 0.0, 6.0), "left_forearm": rot(6.0)},
        hand("right", curl=-14.0, spread=24.0, thumb=-36.0),
        hand("left", curl=28.0),
        {"right_leg": rot(f"70.0 + math.sin({LT} * 320.0) * 3.0", 0.0, -2.0), "left_leg": rot(f"76.0 - math.sin({LT} * 320.0) * 3.0", 0.0, 2.0),
         "right_shin": rot(14.0), "left_shin": rot(20.0), "right_foot": rot(40.0), "left_foot": rot(44.0)},
    ))
    # Charge grab: he has you, both claws locked, still flying
    a[n + "m_charge_grab"] = anim(merge(
        {"root": {"position": [0.0, f"8.0 + math.sin({LT} * 300.0) * 0.6", 0.0]},
         "body": rot(f"52.0 + {z} * 3.0", 0.0, f"math.sin({LT} * 500.0) * 4.0"),
         "head": rot(-44.0, f"math.sin({LT} * 700.0) * 6.0", 0.0), "jaw": rot(f"30.0 + math.abs({z}) * 10.0")},
        both("arm", f"-128.0 + {z} * 6.0", -10.0, -6.0),
        both("forearm", -30.0),
        hands(curl=96.0, tip=105.0, thumb=40.0),
        {"right_leg": rot(58.0, 0.0, -2.0), "left_leg": rot(66.0, 0.0, 2.0), "right_shin": rot(30.0), "left_shin": rot(36.0),
         "right_foot": rot(40.0), "left_foot": rot(40.0)},
    ))
    # Charge M1: the charge ends in one diagonal slash
    s = ease(clamp01(f"{AT} * 4.0"))
    a[n + "m_charge_hit"] = anim(merge(
        {"root": {"position": [0.0, f"6.0 * (1.0 - {s})", 0.0]},
         "body": rot(f"60.0 - {s} * 40.0", f"-30.0 + {s} * 60.0", 0.0),
         "head": rot(f"-50.0 + {s} * 30.0", 0.0, 0.0), "jaw": rot(f"34.0 - {s} * 10.0")},
        {"right_arm": rot(f"-170.0 + {s} * 150.0", f"10.0 - {s} * 30.0", f"30.0 - {s} * 70.0"), "right_forearm": rot(-10.0),
         "left_arm": rot(f"20.0 - {s} * 40.0", 0.0, 10.0)},
        hand("right", curl=f"-10.0 + {s} * 60.0", spread=f"22.0 * (1.0 - {s})", thumb=-30.0),
        hand("left", curl=50.0),
        {"right_leg": rot(f"50.0 - {s} * 60.0"), "left_leg": rot(f"60.0 - {s} * 40.0"), "right_shin": rot(f"20.0 + {s} * 30.0"),
         "left_shin": rot(30.0), "right_foot": rot(20.0), "left_foot": rot(30.0)},
    ), length=0.75, loop="hold_on_last_frame")
    # God Trickery: a mocking shrug while his copies surround you, head rolling, glitching
    jit = "((math.random(0.0, 1.0) > 0.93) ? math.random(-12.0, 12.0) : 0.0)"
    a[n + "m_trickery"] = anim(merge(
        {"root": {"position": [0.0, f"3.0 + math.sin({LT} * 120.0) * 0.8", 0.0]},
         "body": rot(f"-10.0 + {jit}", jit, 0.0),
         "head": rot(f"6.0 + {jit}", f"math.sin({LT} * 60.0) * 20.0", f"28.0 + math.sin({LT} * 90.0) * 6.0"),
         "jaw": rot(f"12.0 + math.abs(math.sin({LT} * 500.0)) * 8.0")},
        {"right_arm": rot(-30.0, -20.0, f"58.0 + math.sin({LT} * 110.0) * 6.0"), "left_arm": rot(-30.0, 20.0, f"-58.0 - math.sin({LT} * 110.0) * 6.0")},
        both("forearm", -48.0, -30.0, 0.0),
        hands(curl=-6.0, spread=16.0, thumb=-30.0),
        {"right_leg": rot(-4.0, 0.0, 6.0), "left_leg": rot(2.0, 0.0, -6.0), "right_foot": rot(30.0), "left_foot": rot(30.0)},
    ))
    # Counter stance: crouched, wrists crossed low, head down and eyes up. Hit him. Go on.
    a[n + "m_counter"] = anim(merge(
        {"root": {"position": [0.0, -1.5, 0.0]},
         "body": rot(8.0), "head": rot(f"22.0 + math.sin({LT} * 40.0) * 2.0", 0.0, f"math.sin({LT} * 17.0) * 6.0"), "jaw": rot(4.0)},
        {"right_arm": rot(-46.0, 0.0, -34.0), "left_arm": rot(-44.0, 0.0, 34.0)},
        both("forearm", -38.0, 0.0, -30.0),
        hands(curl=f"10.0 + ((math.mod({LT} * 3.0, 1.7) < 0.1) ? 60.0 : 0.0)", spread=14.0),
        {"right_leg": rot(-18.0, 0.0, 6.0), "left_leg": rot(-6.0, 0.0, -6.0), "right_shin": rot(30.0), "left_shin": rot(18.0),
         "right_foot": rot(-10.0), "left_foot": rot(-8.0)},
    ))
    # Counter hit: both claws ripping upward
    u = ease(clamp01(f"{AT} * 5.0"))
    a[n + "m_counter_hit"] = anim(merge(
        {"root": {"position": [0.0, f"{u} * 4.0", 0.0]},
         "body": rot(f"24.0 - {u} * 44.0"), "head": rot(f"10.0 - {u} * 30.0"), "jaw": rot(f"10.0 + {u} * 30.0")},
        both("arm", f"30.0 - {u} * 200.0", 0.0, f"-10.0 + {u} * 24.0"),
        both("forearm", f"-10.0 - {u} * 20.0"),
        hands(curl=f"80.0 - {u} * 90.0", spread=f"{u} * 24.0", thumb=-30.0),
        {"right_leg": rot(f"-20.0 + {u} * 16.0"), "left_leg": rot(f"10.0 - {u} * 6.0"), "right_shin": rot(f"34.0 - {u} * 30.0"),
         "left_foot": rot(f"{u} * 40.0"), "right_foot": rot(f"{u} * 30.0")},
    ), length=0.7, loop="hold_on_last_frame")
    # Black smoke: he folds in on himself and sinks into the ground
    k = clamp01(f"{AT} * 1.6")
    a[n + "m_smoke"] = anim(merge(
        {"root": {"position": ["math.random(-0.6, 0.6)", f"-{k} * {k} * 30.0", "math.random(-0.6, 0.6)"]},
         "body": rot(f"30.0 + {k} * 20.0"), "head": rot(-30.0, 0.0, f"{k} * 40.0"), "jaw": rot(f"{k} * 36.0")},
        {"right_arm": rot(-50.0, 0.0, -30.0), "left_arm": rot(-50.0, 0.0, 30.0)},
        both("forearm", -70.0, 0.0, -40.0),
        hands(curl=90.0),
        {"right_shin": rot(f"{k} * 60.0"), "left_shin": rot(f"{k} * 60.0"), "right_leg": rot(f"-{k} * 40.0"), "left_leg": rot(f"-{k} * 40.0")},
    ), length=1.2, loop="hold_on_last_frame")
    # Soul steal: one hand out, slowly clawing shut around something you can't see
    pull = ease(clamp01(f"{AT} / 2.2"))
    a[n + "m_soul"] = anim(merge(
        {"root": {"position": [0.0, 2.0, 0.0]},
         "body": rot(f"-14.0 - {pull} * 10.0 + math.random(-1.5, 1.5)"), "head": rot(f"-10.0 - {pull} * 16.0", 0.0, 12.0),
         "jaw": rot(f"34.0 + math.sin({LT} * 900.0) * 4.0")},
        {"right_arm": rot(f"-96.0 + {pull} * 18.0", -6.0, 0.0), "right_forearm": rot(f"-6.0 - {pull} * 30.0"),
         "left_arm": rot(6.0, 0.0, 10.0), "left_forearm": rot(-6.0)},
        hand("right", curl=f"-20.0 + {pull} * 115.0", spread=f"26.0 * (1.0 - {pull})", thumb=f"-40.0 + {pull} * 70.0"),
        hand("left", curl=f"30.0 + math.sin({LT} * 300.0) * 15.0"),
    ), length=2.4, loop="hold_on_last_frame")
    # Reality warp: arms thrown up at the sky, head back, shaking
    tr = "math.random(-3.0, 3.0)"
    a[n + "m_warp"] = anim(merge(
        {"root": {"position": [0.0, f"5.0 + math.sin({LT} * 90.0) * 1.0", 0.0]},
         "body": rot(f"-20.0 + {tr}", 0.0, tr), "head": rot(f"-40.0 + {tr}", 0.0, tr), "jaw": rot(f"32.0 + {tr}")},
        both("arm", f"-160.0 + math.sin({LT} * 200.0) * 5.0", 0.0, 34.0),
        both("forearm", -10.0),
        hands(curl=f"-20.0 + math.sin({LT} * 400.0) * 10.0", spread=28.0, thumb=-40.0),
        {"right_leg": rot(6.0, 0.0, 8.0), "left_leg": rot(6.0, 0.0, -8.0), "right_foot": rot(50.0), "left_foot": rot(50.0)},
    ))
    # Domination: bent over you, a hand clamped on top of your head
    a[n + "m_dominate"] = anim(merge(
        {"body": rot(32.0, 0.0, 6.0), "head": rot(-10.0, 0.0, 18.0), "jaw": rot(f"10.0 + math.abs(math.sin({LT} * 200.0)) * 6.0")},
        {"right_arm": rot(-58.0, -10.0, -6.0), "right_forearm": rot(-34.0),
         "left_arm": rot(10.0, 0.0, 12.0), "left_forearm": rot(-20.0)},
        hand("right", curl=f"55.0 + math.sin({LT} * 400.0) * 6.0", spread=18.0, thumb=10.0),
        hand("left", curl=40.0),
        {"right_leg": rot(-20.0), "right_shin": rot(26.0), "left_leg": rot(10.0), "left_shin": rot(10.0)},
    ))
    # Invisible: only his eyes. Idle is the hover from the clip, running is a low flying lean
    a[n + "invis_idle"] = exe_hover(2.5)
    a[n + "invis_run"] = anim(merge(
        {"root": {"position": [0.0, f"3.0 + math.sin({DIST} * 20.0) * 0.5", 0.0]},
         "body": rot(f"52.0 + math.sin({LT} * 300.0) * 1.5"), "head": rot(-48.0, 0.0, f"math.sin({LT} * 90.0) * 4.0"), "jaw": rot(6.0)},
        both("arm", f"58.0 + math.sin({LT} * 260.0) * 4.0", 0.0, 10.0),
        both("forearm", 8.0),
        hands(curl=-4.0, spread=8.0),
        {"right_leg": rot(f"48.0 + math.sin({DIST} * 30.0) * 6.0", 0.0, -2.0), "left_leg": rot(f"56.0 - math.sin({DIST} * 30.0) * 6.0", 0.0, 2.0),
         "right_shin": rot(30.0), "left_shin": rot(36.0), "right_foot": rot(46.0), "left_foot": rot(46.0)},
    ))
    return a


def x_moves(n):
    """Xoniezer: calm, precise, contemptuous. One hand behind his back for almost everything."""
    a = {}
    # Divine charge: an upright glide, his free hand held out flat like a blade
    a[n + "m_charge"] = anim(merge(
        {"root": {"position": [0.0, f"7.0 + math.sin({LT} * 200.0) * 0.4", 0.0]},
         "body": rot(26.0, -18.0, 0.0), "head": rot(-24.0, 16.0, 0.0), "jaw": rot(4.0)},
        {"right_arm": rot(-78.0, 30.0, 20.0), "right_forearm": rot(-8.0)},
        hand("right", curl=-4.0, tip=-4.0, thumb=6.0),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(24.0), "left_leg": rot(30.0), "right_shin": rot(10.0), "left_shin": rot(12.0),
         "right_foot": rot(50.0), "left_foot": rot(50.0)},
    ))
    # By the throat, held up at arm's length
    a[n + "m_charge_grab"] = anim(merge(
        {"root": {"position": [0.0, 7.0, 0.0]},
         "body": rot(-6.0), "head": rot(-14.0, 0.0, f"14.0 + math.sin({LT} * 40.0) * 4.0"), "jaw": rot(6.0)},
        {"right_arm": rot(f"-100.0 + math.sin({LT} * 600.0) * 2.0", 6.0, 0.0), "right_forearm": rot(-14.0)},
        hand("right", curl=92.0, tip=100.0, thumb=44.0),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(8.0), "left_leg": rot(12.0), "right_foot": rot(50.0), "left_foot": rot(50.0)},
    ))
    # A knife-hand thrust straight through you
    th = ease(clamp01(f"{AT} * 6.0"))
    a[n + "m_charge_hit"] = anim(merge(
        {"root": {"position": [0.0, 4.0, 0.0]},
         "body": rot(f"10.0 + {th} * 18.0", f"-30.0 + {th} * 40.0", 0.0), "head": rot(-10.0, f"20.0 - {th} * 20.0", 0.0)},
        {"right_arm": rot(f"-40.0 - {th} * 52.0", f"40.0 - {th} * 40.0", 0.0), "right_forearm": rot(f"-70.0 + {th} * 70.0")},
        hand("right", curl=-4.0, tip=-4.0, thumb=6.0),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(f"-{th} * 30.0"), "right_shin": rot(f"{th} * 20.0"), "left_leg": rot(f"{th} * 20.0")},
    ), length=0.6, loop="hold_on_last_frame")
    # "Which of us is real?": a slow theatrical bow, eyes never leaving you
    b = ease(clamp01(f"{AT} * 1.5"))
    a[n + "m_trickery"] = anim(merge(
        {"body": rot(f"{b} * 36.0"), "head": rot(f"-{b} * 22.0", 0.0, f"{b} * 10.0")},
        {"right_arm": rot(f"-{b} * 50.0", 0.0, f"-{b} * 28.0"), "right_forearm": rot(f"-{b} * 60.0", 0.0, f"-{b} * 60.0"),
         "left_arm": rot(f"-{b} * 30.0", f"{b} * 10.0", f"-{b} * 70.0"), "left_forearm": rot(f"-{b} * 20.0")},
        hand("right", curl=20.0, thumb=10.0),
        hand("left", curl=-6.0, spread=14.0),
        {"right_leg": rot(f"{b} * 12.0"), "right_shin": rot(f"{b} * 18.0"), "left_leg": rot(f"-{b} * 20.0"), "left_shin": rot(f"{b} * 6.0")},
    ), length=2.0, loop="hold_on_last_frame")
    # Counter stance: two fingers raised in front of his face, the other hand behind his back
    a[n + "m_counter"] = anim(merge(
        {"body": rot(-4.0), "head": rot(-10.0, 0.0, 4.0)},
        {"right_arm": rot(-70.0, 20.0, -24.0), "right_forearm": rot(-60.0, 0.0, -10.0)},
        hand("right", curl=90.0, index=-2.0, middle=-2.0, ring=95.0, thumb=60.0),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(0.0, 0.0, -2.0), "left_leg": rot(0.0, 0.0, 2.0)},
    ))
    # Counter hit: he spins once and backhands you with a flat blade of a hand
    sp = ease(clamp01(f"{AT} * 3.0"))
    a[n + "m_counter_hit"] = anim(merge(
        {"root": {"rotation": [0.0, f"{sp} * 360.0", 0.0], "position": [0.0, f"math.sin({sp} * 180.0) * 4.0", 0.0]},
         "body": rot(6.0), "head": rot(-6.0)},
        {"right_arm": rot(-10.0, 0.0, f"20.0 + {sp} * 70.0"), "right_forearm": rot(-10.0)},
        hand("right", curl=-4.0, tip=-4.0),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(f"-math.sin({sp} * 180.0) * 30.0"), "right_shin": rot(f"math.sin({sp} * 180.0) * 40.0")},
    ), length=0.7, loop="hold_on_last_frame")
    # Black smoke: he rises, stretches thin and is gone
    k = clamp01(f"{AT} * 1.4")
    a[n + "m_smoke"] = anim(merge(
        {"root": {"position": [0.0, f"{k} * {k} * 26.0", 0.0],
                  "scale": [f"1.0 - {k} * 0.85", f"1.0 + {k} * 0.6", f"1.0 - {k} * 0.85"]},
         "head": rot(-16.0)},
        both("arm", 0.0, 0.0, f"{k} * 70.0"),
        hands(curl=-10.0, spread=20.0),
        {"right_foot": rot(50.0), "left_foot": rot(50.0)},
    ), length=1.2, loop="hold_on_last_frame")
    # Soul: both hands up, every finger on a string, drawing your soul toward him
    pull = ease(clamp01(f"{AT} / 2.2"))
    a[n + "m_soul"] = anim(merge(
        {"root": {"position": [0.0, 3.0, 0.0]}, "body": rot(f"-6.0 - {pull} * 8.0"), "head": rot(-14.0, 0.0, 10.0),
         "jaw": rot(f"4.0 + {pull} * 10.0")},
        both("arm", f"-140.0 + {pull} * 70.0", 10.0, -10.0),
        both("forearm", f"-20.0 - {pull} * 50.0"),
        string_fingers(),
    ), length=2.4, loop="hold_on_last_frame")
    # Reality warp: one hand raised, a snap of the fingers, the other hand behind his back
    snap = f"((math.mod({AT}, 1.6) < 1.0) ? 0.0 : 1.0)"
    a[n + "m_warp"] = anim(merge(
        {"root": {"position": [0.0, f"4.0 + math.sin({LT} * 70.0) * 1.0", 0.0]}, "head": rot(-12.0, 0.0, 6.0)},
        {"right_arm": rot(-118.0, -10.0, 18.0), "right_forearm": rot(-60.0)},
        hand("right", curl=30.0, index=10.0, middle=f"40.0 + {snap} * 50.0", ring=80.0, thumb=f"50.0 - {snap} * 40.0"),
        BEHIND_L, hand("left", curl=50.0),
        {"right_leg": rot(4.0), "left_leg": rot(8.0), "right_foot": rot(46.0), "left_foot": rot(46.0)},
    ))
    # "Kneel.": one finger pointing at the ground in front of you
    a[n + "m_dominate"] = anim(merge(
        {"body": rot(-6.0), "head": rot(10.0, 0.0, 8.0)},
        {"right_arm": rot(-36.0, 0.0, -4.0), "right_forearm": rot(-6.0)},
        hand("right", curl=95.0, index=-6.0, middle=100.0, ring=100.0, thumb=60.0),
        BEHIND_L, hand("left", curl=50.0),
    ))
    a[n + "invis_idle"] = x_hover(3.0)
    a[n + "invis_run"] = anim(merge(
        {"root": {"position": [0.0, f"5.0 + math.sin({LT} * 120.0) * 0.6", 0.0]},
         "body": rot(18.0), "head": rot(-16.0)},
        BEHIND, hands(curl=50.0),
        {"right_leg": rot(22.0), "left_leg": rot(26.0), "right_shin": rot(10.0), "left_shin": rot(12.0),
         "right_foot": rot(52.0), "left_foot": rot(52.0)},
    ))
    return a


MOVE_ANIMS = [f"m_{m}" for m in MOVES] + ["invis_idle", "invis_run"]


def move_animate():
    lst = [{f"m_{m}": f"{MV} == '{m}'"} for m in MOVES]
    lst.append({"invis_idle": f"{INV} && query.modified_move_speed <= 0.1 && {ACT} == 'none' && {MV} == 'none'"})
    lst.append({"invis_run": f"{INV} && query.modified_move_speed > 0.1 && {ACT} == 'none' && {MV} == 'none'"})
    return lst


# ======================================================================
# Sonic.exe
# ======================================================================
EXE_ACTIONS = ["laugh", "point", "float", "grab", "glitch", "peek", "crawl", "scream", "too_slow", "stretch", "slam"]
EXE_ANIMS = ["look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "idle", "walk", "run", "attack",
             "stalk_twitch", "hide_tentacles", "tentacles", "hide_ball", "spindash", "fake_wave"] + EXE_ACTIONS + MOVE_ANIMS


def exe_animations():
    n = "animation.sonic_exe."
    a = {}
    a.update(always_layers(n))
    a.update(locomotion(n, "sonic"))
    a.update(actions(n, "exe"))
    a.update(exe_moves(n))
    # the fake: a friendly wave from far away, weight on one leg (it isn't him... it is)
    a[n + "fake_wave"] = anim(merge(
        {"body": rot(-14.0, 0.0, 3.0), "head": rot(-6.0, 0.0, f"8.0 + math.sin({LT} * 60.0) * 3.0")},
        {"right_arm": rot(-10.0, 0.0, f"150.0 + math.sin({LT} * 520.0) * 18.0"), "right_forearm": rot(-10.0),
         "left_arm": rot(10.0, 0.0, -32.0), "left_forearm": rot(-80.0, 0.0, 40.0)},
        hand("right", curl=-6.0, spread=10.0, thumb=-20.0),
        hand("left", curl=40.0),
        {"right_leg": rot(-4.0, 0.0, 4.0), "left_leg": rot(6.0, 0.0, -2.0), "left_shin": rot(10.0)},
    ))
    # hunched and limp, head slowly tilting, like he's listening for you
    a[n + "idle"] = anim(merge(
        {"body": rot(6.0), "head": rot(0.0, 0.0, f"6.0 + math.sin({LT} * 21.0) * 5.0")},
        {"right_arm": rot(f"-4.0 + math.sin({LT} * 37.0) * 2.0", 0.0, 4.0), "left_arm": rot(f"-4.0 + math.sin({LT} * 37.0 + 90.0) * 2.0", 0.0, -4.0)},
        both("forearm", f"-10.0 + math.sin({LT} * 41.0) * 3.0"),
        {"right_shin": rot(4.0), "left_shin": rot(4.0), "right_leg": rot(-2.0), "left_leg": rot(-2.0)},
    ))
    a[n + "stalk_twitch"] = anim(merge(
        {"head": rot(0.0, f"(math.mod({LT}, 5.3) < 0.15) ? 25.0 : 0.0", f"(math.mod({LT}, 3.7) < 0.25) ? 32.0 : 14.0")},
        hands(curl=f"(math.mod({LT}, 5.3) < 0.3) ? 70.0 : 0.0"),
    ))
    a[n + "hide_tentacles"] = anim({f"{t}_seg0": {"scale": 0.0} for t in TENTACLES})
    tent = {}
    for ti, t in enumerate(TENTACLES):
        tent[f"{t}_seg0"] = {"scale": f"math.min(1.0, {AT} * 2.5)",
                             "rotation": [f"math.sin({LT} * 160.0 + {ti * 70}.0) * 12.0", f"math.cos({LT} * 130.0 + {ti * 50}.0) * 10.0", 0.0]}
        for i in range(1, SEGS):
            tent[f"{t}_seg{i}"] = rot(f"math.sin({LT} * 220.0 + {ti * 70 + i * 45}.0) * 16.0",
                                      f"math.cos({LT} * 180.0 + {ti * 40 + i * 60}.0) * 14.0", 0.0)
        tent[f"{t}_tip"] = rot(f"math.sin({LT} * 400.0 + {ti * 90}.0) * 25.0")
    a[n + "tentacles"] = anim(tent, length=20)
    a[n + "hide_ball"] = anim({"ball": {"scale": 0.0}})
    a[n + "spindash"] = anim({
        "root": {"scale": 0.0},
        "ball": {"rotation": [f"{AT} * 1440.0", 0.0, 0.0], "position": [0.0, f"math.abs(math.sin({AT} * 600.0)) * 0.6", 0.0]},
    }, length=20)
    return {"format_version": "1.8.0", "animations": a}


def loco_ok(extra=""):
    blocked = ["crawl", "float", "peek", "spindash"]
    cond = " && ".join(f"{ACT} != '{b}'" for b in blocked)
    return f"({cond} && {MV} == 'none' && !{INV}{extra})"


def exe_client_animate():
    lst = [
        "look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "move",
        {"stalk_twitch": f"{ST} == 'stalk' && {ACT} == 'none' && {MV} == 'none' && !{INV}"},
        {"attack": "variable.attack_time > 0.0"},
        {"hide_tentacles": f"{ACT} != 'tentacles' && {ST} != 'rage'"},
        {"tentacles": f"{ACT} == 'tentacles' || {ST} == 'rage'"},
        {"hide_ball": f"{ACT} != 'spindash'"},
        {"spindash": f"{ACT} == 'spindash'"},
    ]
    for act in EXE_ACTIONS:
        lst.append({act: f"{ACT} == '{act}'"})
    return lst + move_animate()


def controller(name, idle_anims):
    ok = loco_ok()
    return {
        "format_version": "1.10.0",
        "animation_controllers": {
            name: {
                "initial_state": "idle",
                "states": {
                    "idle": {
                        "animations": idle_anims,
                        "transitions": [
                            {"run": f"query.modified_move_speed > 0.1 && {ST} != 'stalk'"},
                            {"walk": "query.modified_move_speed > 0.1"},
                        ],
                        "blend_transition": 0.3,
                    },
                    "walk": {
                        "animations": [{"walk": ok}],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"run": f"{ST} != 'stalk'"}],
                        "blend_transition": 0.25,
                    },
                    "run": {
                        "animations": [{"run": ok}],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"walk": f"{ST} == 'stalk'"}],
                        "blend_transition": 0.2,
                    },
                },
            }
        },
    }


def exe_controller():
    return controller("controller.animation.sonic_exe.move", [{"idle": loco_ok()}])


# ======================================================================
# Xoniezer
# ======================================================================
XONIEZER_ACTIONS = ["talk", "laugh", "point", "float", "grab", "strings", "lunge", "glitch", "transform", "peek", "crawl",
                    "scream", "too_slow", "stretch", "slam"]
XONIEZER_ANIMS = ["look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "idle_crossed", "idle_eye",
                  "form2_float", "walk", "run", "attack", "jaw_idle", "spasm", "hide_form2", "tentacles"] + XONIEZER_ACTIONS + MOVE_ANIMS
# arms folded across his chest: upper arms in, forearms across, hands tucked against the other arm
CROSSED = merge(
    {"right_arm": rot(-42.0, 0.0, -22.0), "left_arm": rot(-44.0, 0.0, 22.0),
     "right_forearm": rot(-58.0, 0.0, -82.0), "left_forearm": rot(-52.0, 0.0, 78.0)},
)


def xoniezer_animations():
    n = "animation.xoniezer."
    a = {}
    a.update(always_layers(n))
    a.update(locomotion(n, "claws", walk_arms="behind"))
    a.update(actions(n, "x"))
    a.update(x_moves(n))
    # arms crossed, one finger tapping on his arm, head tilting slowly
    tap = f"((math.mod({LT} * 6.0, 1.0) < 0.5) ? 0.0 : 26.0)"
    a[n + "idle_crossed"] = anim(merge(
        CROSSED,
        {"body": rot(2.0), "head": rot(0.0, 0.0, f"math.sin({LT} * 30.0) * 4.0 + 6.0")},
        hand("right", curl=55.0, index=tap, thumb=20.0),
        hand("left", curl=60.0, thumb=20.0),
    ))
    a[n + "idle_eye"] = anim(merge(
        {"right_arm": rot(f"math.sin({LT} * 50.0) * 6.0", 0.0, f"22.0 + math.sin({LT} * 37.0) * 5.0"),
         "left_arm": rot(f"math.cos({LT} * 50.0) * 6.0", 0.0, f"-22.0 - math.cos({LT} * 37.0) * 5.0"),
         "right_leg": rot(f"10.0 + math.sin({LT} * 60.0) * 5.0"), "left_leg": rot(f"14.0 - math.sin({LT} * 60.0) * 5.0"),
         "right_shin": rot(20.0), "left_shin": rot(26.0), "right_foot": rot(30.0), "left_foot": rot(30.0),
         "head": rot(0.0, 0.0, f"math.sin({LT} * 25.0) * 10.0")},
        hands(curl=f"30.0 + math.sin({LT} * 90.0) * 20.0", spread=10.0),
    ))
    a[n + "form2_float"] = anim({"root": {"position": [0.0, f"5.0 + math.sin({LT} * 110.0) * 1.5", 0.0]}})
    a[n + "jaw_idle"] = anim({"jaw": rot(f"({FORM} == 2) ? (12.0 + math.sin({LT} * 420.0) * 7.0) : 0.0")})
    a[n + "talk"] = anim(merge(
        {"jaw": rot(f"math.abs(math.sin({LT} * 820.0)) * 20.0"), "head": rot(f"math.sin({LT} * 410.0) * 3.0")},
        {"right_arm": rot(f"-34.0 + math.sin({LT} * 160.0) * 10.0", 0.0, -6.0), "right_forearm": rot(f"-48.0 + math.sin({LT} * 160.0 + 60.0) * 12.0")},
        hand("right", curl=f"6.0 + math.sin({LT} * 160.0) * 8.0", spread=10.0),
    ))
    # puppet master: hands up, every finger pulling its own string
    strings = string_fingers()
    a[n + "strings"] = anim(merge(
        {"right_arm": rot(f"-120.0 + math.sin({LT} * 300.0) * 6.0", 12.0, -12.0),
         "left_arm": rot(f"-120.0 + math.cos({LT} * 300.0) * 6.0", -12.0, 12.0),
         "head": rot(-12.0, 0.0, 10.0), "jaw": rot(f"6.0 + math.sin({LT} * 90.0) * 4.0")},
        both("forearm", -25.0),
        {"right_hand": rot(f"math.sin({LT} * 900.0) * 10.0"), "left_hand": rot(f"math.cos({LT} * 900.0) * 10.0")},
        strings,
    ))
    a[n + "lunge"] = anim(merge(
        {"body": rot(38.0), "head": rot(-30.0), "jaw": rot(26.0)},
        {"right_arm": rot(-80.0, -10.0, 10.0), "left_arm": rot(-80.0, 10.0, -10.0)},
        hands(curl=40.0, tip=60.0, spread=20.0, thumb=-30.0),
    ))
    rnd = lambda lo, hi: f"math.random({lo}, {hi})"
    a[n + "transform"] = anim(merge(
        {"root": {"scale": [rnd(0.9, 1.25), rnd(0.9, 1.3), rnd(0.9, 1.25)]},
         "head": rot(rnd(-40.0, 40.0), rnd(-50.0, 50.0), rnd(-60.0, 60.0)), "jaw": rot(rnd(10.0, 38.0)),
         "body": rot(rnd(-15.0, 25.0))},
        {"right_arm": rot(rnd(-90.0, 30.0), 0.0, rnd(0.0, 60.0)), "left_arm": rot(rnd(-90.0, 30.0), 0.0, rnd(-60.0, 0.0))},
        hands(curl=rnd(-30.0, 110.0), spread=rnd(0.0, 25.0)),
    ))
    gate = f"(math.mod({LT} * 7.3, 5.0) < 0.55)"
    a[n + "spasm"] = anim(merge(
        {"head": rot(f"{gate} ? math.random(-18.0, 18.0) : 0.0", f"{gate} ? math.random(-22.0, 22.0) : 0.0",
                     f"{gate} ? math.random(-25.0, 25.0) : 0.0"),
         "right_arm": rot(f"(math.mod({LT} * 5.1, 4.0) < 0.35) ? math.random(-30.0, 10.0) : 0.0", 0.0, 0.0),
         "left_arm": rot(f"(math.mod({LT} * 6.7, 4.4) < 0.35) ? math.random(-30.0, 10.0) : 0.0", 0.0, 0.0),
         "body": rot(f"(math.mod({LT} * 4.3, 6.0) < 0.3) ? math.random(-8.0, 12.0) : 0.0")},
        hands(curl=f"{gate} ? math.random(0.0, 110.0) : 0.0"),
    ))
    a[n + "hide_form2"] = anim({f"{t}_s0": {"scale": 0.0} for t in XTENT})
    tent = {}
    for ti, t in enumerate(XTENT):
        tent[f"{t}_s0"] = {"scale": f"math.min(1.0, {AT} * 2.0)",
                           "rotation": [f"math.sin({LT} * 150.0 + {ti * 60}.0) * 14.0", f"math.cos({LT} * 120.0 + {ti * 45}.0) * 12.0", 0.0]}
        for i in range(1, 7):
            tent[f"{t}_s{i}"] = rot(f"math.sin({LT} * 210.0 + {ti * 60 + i * 40}.0) * 18.0",
                                    f"math.cos({LT} * 170.0 + {ti * 35 + i * 55}.0) * 15.0", 0.0)
    a[n + "tentacles"] = anim(tent, length=20)
    return {"format_version": "1.8.0", "animations": a}


def xoniezer_client_animate():
    lst = [
        "look_at_target", "breathe", "ears", "fingers_idle", "fluff", "quill_flow", "move", "jaw_idle",
        {"hide_form2": f"{FORM} == 1"},
        {"tentacles": f"{FORM} == 2"},
        {"spasm": f"{FORM} == 2"},
        {"form2_float": f"{FORM} == 2"},
        {"attack": "variable.attack_time > 0.0"},
    ]
    for act in XONIEZER_ACTIONS:
        lst.append({act: f"{ACT} == '{act}'"})
    return lst + move_animate()


def xoniezer_controller():
    return controller("controller.animation.xoniezer.move",
                      [{"idle_crossed": f"{FORM} == 1 && {ACT} == 'none' && {MV} == 'none' && !{INV}"},
                       {"idle_eye": f"{FORM} == 2 && {MV} == 'none'"}])


def write(rel, data):
    path = os.path.join(RP, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=1)


def main():
    write("animations/sonic_exe.animation.json", exe_animations())
    write("animation_controllers/sonic_exe.animation_controllers.json", exe_controller())
    write("animations/xoniezer.animation.json", xoniezer_animations())
    write("animation_controllers/xoniezer.animation_controllers.json", xoniezer_controller())
    # props are added by build_props.py (it imports nothing from here)
    print("animations written")


if __name__ == "__main__":
    main()
