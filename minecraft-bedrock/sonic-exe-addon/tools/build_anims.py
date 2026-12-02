#!/usr/bin/env python3
"""Write the resource-pack animation + animation-controller files.

Generated so the per-segment tentacle wiggles and similar repetitive
channels stay consistent with the bone names in the generated models.
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RP = os.path.join(os.path.dirname(HERE), "packs", "SonicEXE_RP")

TENTACLES = ["tentacle_1", "tentacle_2", "tentacle_3", "tentacle_4"]
SEGS = 6
LT = "query.life_time"
DIST = "query.modified_distance_moved"
ATK = "math.sin(variable.attack_time * 180.0)"


def rot(x=0.0, y=0.0, z=0.0):
    return {"rotation": [x, y, z]}


def dweller_anims(n):
    """Peek (half hidden behind a corner, head tipped over) and crawl (on all fours, fast), shared by both."""
    twitch = "(math.random(0.0, 1.0) > 0.96 ? math.random(-14.0, 14.0) : 0.0)"
    gait = f"math.sin({LT} * 520.0)"
    return {
        n + "peek": {"loop": True, "bones": {
            "body": rot(8.0, 0.0, 6.0),
            "head": rot(f"-6.0 + math.sin({LT} * 37.0) * 2.0", f"{twitch}", f"64.0 + {twitch}"),
            "right_arm": rot(-6.0, 0.0, 5.0),
            "left_arm": rot(-6.0, 0.0, -5.0),
        }},
        n + "crawl": {"loop": True, "bones": {
            "root": {"position": [0.0, -4.0, 0.0]},
            "body": rot(82.0, 0.0, f"{gait} * 5.0"),
            "head": rot(f"-78.0 + {twitch}", 0.0, f"math.sin({LT} * 140.0) * 10.0"),
            "right_arm": rot(f"-122.0 + {gait} * 16.0", 0.0, 12.0),
            "left_arm": rot(f"-122.0 - {gait} * 16.0", 0.0, -12.0),
            "right_leg": rot(f"42.0 - {gait} * 10.0", 0.0, 8.0),
            "left_leg": rot(f"42.0 + {gait} * 10.0", 0.0, -8.0),
        }},
    }


def exe_animations():
    a = {}
    a["animation.sonic_exe.look_at_target"] = {
        "loop": True,
        "bones": {"head": rot("query.target_x_rotation", "query.target_y_rotation", 0.0)},
    }
    a["animation.sonic_exe.idle"] = {
        "loop": True,
        "bones": {
            "body": rot(f"math.sin({LT} * 90.0) * 1.5"),
            "head": rot(0.0, 0.0, f"math.sin({LT} * 35.0) * 3.0"),
            "right_arm": rot(f"math.sin({LT} * 60.0) * 3.0", 0.0, f"math.sin({LT} * 47.0) * 2.0"),
            "left_arm": rot(f"math.sin({LT} * 60.0 + 90.0) * 3.0", 0.0, f"-math.sin({LT} * 47.0 + 90.0) * 2.0"),
            "right_hand": rot(f"(math.mod({LT}, 2.3) < 0.3) ? math.sin({LT} * 2000.0) * 8.0 : 0.0"),
            "left_hand": rot(f"(math.mod({LT} + 1.1, 2.9) < 0.3) ? math.sin({LT} * 2000.0) * 8.0 : 0.0"),
        },
    }
    a["animation.sonic_exe.stalk_twitch"] = {
        "loop": True,
        "bones": {
            "head": rot(0.0, f"(math.mod({LT}, 5.3) < 0.15) ? 25.0 : 0.0", f"(math.mod({LT}, 3.7) < 0.25) ? 32.0 : 14.0")
        },
    }
    amp = "math.min(1.0, query.modified_move_speed * 1.5)"
    a["animation.sonic_exe.walk"] = {
        "loop": True,
        "bones": {
            "body": rot(0.0, f"math.sin({DIST} * 28.0) * 4.0", f"math.cos({DIST} * 14.0) * 2.5"),
            "head": rot(f"math.sin({DIST} * 56.0) * 2.0"),
            "right_leg": rot(f"math.cos({DIST} * 28.0) * 32.0 * {amp}"),
            "left_leg": rot(f"-math.cos({DIST} * 28.0) * 32.0 * {amp}"),
            "right_arm": rot(f"-math.cos({DIST} * 28.0) * 18.0"),
            "left_arm": rot(f"math.cos({DIST} * 28.0) * 18.0"),
            "right_forearm": rot(f"-math.abs(math.sin({DIST} * 28.0)) * 12.0"),
            "left_forearm": rot(f"-math.abs(math.cos({DIST} * 28.0)) * 12.0"),
        },
    }
    a["animation.sonic_exe.run"] = {
        "loop": True,
        "bones": {
            "body": rot(15.0, 0.0, f"math.sin({DIST} * 20.0) * 3.0"),
            "head": rot(-18.0),
            "right_arm": rot(f"55.0 + math.sin({DIST} * 20.0) * 8.0", 0.0, 12.0),
            "left_arm": rot(f"55.0 - math.sin({DIST} * 20.0) * 8.0", 0.0, -12.0),
            "right_forearm": rot(20.0),
            "left_forearm": rot(20.0),
            "right_leg": rot(f"-8.0 + math.cos({DIST} * 20.0) * 50.0"),
            "left_leg": rot(f"-8.0 - math.cos({DIST} * 20.0) * 50.0"),
        },
    }
    a["animation.sonic_exe.attack"] = {
        "loop": True,
        "bones": {
            "body": rot(f"{ATK} * 10.0"),
            "right_arm": rot(f"-110.0 * {ATK}", f"-20.0 * {ATK}", 0.0),
            "left_arm": rot(f"-90.0 * {ATK}", f"20.0 * {ATK}", 0.0),
            "right_forearm": rot(f"-30.0 * {ATK}"),
            "left_forearm": rot(f"-30.0 * {ATK}"),
        },
    }
    # Head thrown back, shoulders shaking: the laugh.
    shake = f"math.sin({LT} * 1700.0)"
    a["animation.sonic_exe.laugh"] = {
        "loop": True,
        "bones": {
            "body": rot(f"-6.0 + {shake} * 2.5", 0.0, f"{shake} * 2.0"),
            "head": rot(f"-28.0 + {shake} * 6.0", 0.0, f"math.sin({LT} * 300.0) * 8.0"),
            "right_arm": rot(f"-20.0 + {shake} * 8.0", 0.0, 18.0),
            "left_arm": rot(f"-20.0 - {shake} * 8.0", 0.0, -18.0),
            "right_forearm": rot(-50.0),
            "left_forearm": rot(-50.0),
        },
    }
    # Points straight at you.
    a["animation.sonic_exe.point"] = {
        "loop": True,
        "bones": {
            "body": rot(-8.0),
            "head": rot(0.0, 0.0, 16.0),
            "right_arm": rot("-95.0 + math.sin(query.anim_time * 120.0) * 2.0", -8.0, 4.0),
            "right_forearm": rot(12.0),
            "right_hand": rot(-10.0),
            "left_arm": rot(4.0, 0.0, -6.0),
        },
    }
    # Hovering like a god: legs dangling, arms spread wide.
    a["animation.sonic_exe.float"] = {
        "loop": True,
        "bones": {
            "root": {"position": [0.0, f"6.0 + math.sin({LT} * 120.0) * 1.2", 0.0]},
            "body": rot(-14.0),
            "head": rot(-6.0),
            "right_arm": rot(-10.0, 0.0, f"55.0 + math.sin({LT} * 90.0) * 5.0"),
            "left_arm": rot(-10.0, 0.0, f"-55.0 - math.sin({LT} * 90.0) * 5.0"),
            "right_forearm": rot(-15.0),
            "left_forearm": rot(-15.0),
            "right_leg": rot(f"12.0 + math.sin({LT} * 70.0) * 6.0", 0.0, 4.0),
            "left_leg": rot(f"16.0 - math.sin({LT} * 70.0) * 6.0", 0.0, -4.0),
        },
    }
    # Reaches out with both hands to grab you.
    a["animation.sonic_exe.grab"] = {
        "loop": True,
        "bones": {
            "body": rot(10.0),
            "right_arm": rot("-100.0 + math.sin(query.anim_time * 500.0) * 4.0", -12.0, 0.0),
            "left_arm": rot("-100.0 - math.sin(query.anim_time * 500.0) * 4.0", 12.0, 0.0),
            "right_forearm": rot(-20.0),
            "left_forearm": rot(-20.0),
            "right_hand": rot(f"math.min(query.anim_time * 120.0, 40.0)"),
            "left_hand": rot(f"math.min(query.anim_time * 120.0, 40.0)"),
        },
    }
    # Glitch: the whole body jitters and flickers.
    a["animation.sonic_exe.glitch"] = {
        "loop": True,
        "bones": {
            "root": {
                "position": ["math.random(-1.5, 1.5)", "math.random(-0.5, 1.0)", "math.random(-1.5, 1.5)"],
                "scale": ["math.random(0.85, 1.15)", "math.random(0.9, 1.1)", 1.0],
            },
            "head": rot("math.random(-25.0, 25.0)", "math.random(-30.0, 30.0)", "math.random(-35.0, 35.0)"),
        },
    }
    a["animation.sonic_exe.hide_tentacles"] = {
        "loop": True,
        "bones": {f"{t}_seg0": {"scale": 0.0} for t in TENTACLES},
    }
    tent = {}
    for ti, t in enumerate(TENTACLES):
        tent[f"{t}_seg0"] = {"scale": "math.min(1.0, query.anim_time * 2.5)",
                             "rotation": [f"math.sin({LT} * 160.0 + {ti * 70}) * 12.0", f"math.cos({LT} * 130.0 + {ti * 50}) * 10.0", 0.0]}
        for i in range(1, SEGS):
            tent[f"{t}_seg{i}"] = rot(f"math.sin({LT} * 220.0 + {ti * 70 + i * 45}) * 16.0",
                                      f"math.cos({LT} * 180.0 + {ti * 40 + i * 60}) * 14.0", 0.0)
        tent[f"{t}_tip"] = rot(f"math.sin({LT} * 400.0 + {ti * 90}) * 25.0")
    a["animation.sonic_exe.tentacles"] = {"loop": True, "bones": tent}
    flow = {}
    for qi, q in enumerate(XQUILLS):
        for i in range(5):
            flow[f"{q}_s{i}"] = rot(
                f"math.sin({LT} * 55.0 + {qi * 40 + i * 35}) * {2 + i * 1.4:.1f} + math.min(query.modified_move_speed, 1.0) * {(i + 1) * 5}",
                f"math.cos({LT} * 42.0 + {qi * 30 + i * 25}) * {1.5 + i:.1f}", 0.0)
    a["animation.sonic_exe.quill_flow"] = {"loop": True, "bones": flow}
    a["animation.sonic_exe.hide_ball"] = {"loop": True, "bones": {"ball": {"scale": 0.0}}}
    a["animation.sonic_exe.spindash"] = {
        "loop": True,
        "bones": {
            "root": {"scale": 0.0},
            "ball": {"rotation": ["query.anim_time * 1440.0", 0.0, 0.0],
                     "position": [0.0, "math.abs(math.sin(query.anim_time * 600.0)) * 0.6", 0.0]},
        },
    }
    a.update(dweller_anims("animation.sonic_exe."))
    return {"format_version": "1.8.0", "animations": a}


EXE_ACTIONS = ["laugh", "point", "float", "grab", "glitch", "peek", "crawl"]


def exe_client_animate():
    st = "query.property('sonicexe:state')"
    ac = "query.property('sonicexe:action')"
    lst = [
        "look_at_target",
        "move",
        "quill_flow",
        {"stalk_twitch": f"{st} == 'stalk' && {ac} == 'none'"},
        {"attack": "variable.attack_time > 0.0"},
        {"hide_tentacles": f"{ac} != 'tentacles' && {st} != 'rage'"},
        {"tentacles": f"{ac} == 'tentacles' || {st} == 'rage'"},
        {"hide_ball": f"{ac} != 'spindash'"},
        {"spindash": f"{ac} == 'spindash'"},
    ]
    for act in EXE_ACTIONS:
        lst.append({act: f"{ac} == '{act}'"})
    return lst


def exe_controller():
    st = "query.property('sonicexe:state')"
    return {
        "format_version": "1.10.0",
        "animation_controllers": {
            "controller.animation.sonic_exe.move": {
                "initial_state": "idle",
                "states": {
                    "idle": {
                        "animations": ["idle"],
                        "transitions": [
                            {"run": f"query.modified_move_speed > 0.1 && {st} != 'stalk'"},
                            {"walk": "query.modified_move_speed > 0.1"},
                        ],
                        "blend_transition": 0.25,
                    },
                    "walk": {
                        "animations": ["walk"],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"run": f"{st} != 'stalk'"}],
                        "blend_transition": 0.25,
                    },
                    "run": {
                        "animations": ["run"],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"walk": f"{st} == 'stalk'"}],
                        "blend_transition": 0.2,
                    },
                },
            }
        },
    }


# ======================================================================
# Xoniezer
# ======================================================================
XQUILLS = ["quill_top", "quill_ur", "quill_ul", "quill_mr", "quill_ml", "quill_lr", "quill_ll", "quill_back"]
XTENT = [f"xt_{i}" for i in range(1, 7)]
FORM = "query.property('sonicexe:form')"
XACT = "query.property('sonicexe:action')"
XST = "query.property('sonicexe:state')"
CROSSED = {
    "right_arm": [-18.0, 0.0, -14.0], "right_forearm": [-100.0, 0.0, -88.0],
    "left_arm": [-22.0, 0.0, 14.0], "left_forearm": [-92.0, 0.0, 90.0],
}


def xoniezer_animations():
    a = {}
    n = "animation.xoniezer."
    a[n + "look_at_target"] = {"loop": True, "bones": {"head": rot("query.target_x_rotation", "query.target_y_rotation", 0.0)}}
    flow = {}
    for qi, q in enumerate(XQUILLS):
        for i in range(5):
            flow[f"{q}_s{i}"] = rot(
                f"math.sin({LT} * 55.0 + {qi * 40 + i * 35}) * {2 + i * 1.4:.1f} + math.min(query.modified_move_speed, 1.0) * {(i + 1) * 5}",
                f"math.cos({LT} * 42.0 + {qi * 30 + i * 25}) * {1.5 + i:.1f}", 0.0)
    a[n + "quill_flow"] = {"loop": True, "bones": flow}
    idle = {k: rot(*v) for k, v in CROSSED.items()}
    idle["body"] = rot(f"math.sin({LT} * 80.0) * 1.2")
    idle["head"] = rot(0.0, 0.0, f"math.sin({LT} * 30.0) * 4.0 + 6.0")
    a[n + "idle_crossed"] = {"loop": True, "bones": idle}
    a[n + "idle_eye"] = {"loop": True, "bones": {
        "right_arm": rot(f"math.sin({LT} * 50.0) * 6.0", 0.0, f"22.0 + math.sin({LT} * 37.0) * 5.0"),
        "left_arm": rot(f"math.cos({LT} * 50.0) * 6.0", 0.0, f"-22.0 - math.cos({LT} * 37.0) * 5.0"),
        "right_leg": rot(f"10.0 + math.sin({LT} * 60.0) * 5.0"),
        "left_leg": rot(f"14.0 - math.sin({LT} * 60.0) * 5.0"),
        "head": rot(0.0, 0.0, f"math.sin({LT} * 25.0) * 10.0"),
    }}
    a[n + "form2_float"] = {"loop": True, "bones": {"root": {"position": [0.0, f"5.0 + math.sin({LT} * 110.0) * 1.5", 0.0]}}}
    amp = "math.min(1.0, query.modified_move_speed * 1.5)"
    a[n + "walk"] = {"loop": True, "bones": {
        "body": rot(0.0, f"math.sin({DIST} * 24.0) * 5.0", f"math.cos({DIST} * 12.0) * 3.0"),
        "right_leg": rot(f"math.cos({DIST} * 24.0) * 30.0 * {amp}"),
        "left_leg": rot(f"-math.cos({DIST} * 24.0) * 30.0 * {amp}"),
        "right_arm": rot(f"-math.cos({DIST} * 24.0) * 14.0"),
        "left_arm": rot(f"math.cos({DIST} * 24.0) * 14.0"),
        "head": rot(f"math.sin({DIST} * 48.0) * 2.0", 0.0, 8.0),
    }}
    a[n + "run"] = {"loop": True, "bones": {
        "body": rot(22.0, 0.0, f"math.sin({DIST} * 20.0) * 4.0"),
        "head": rot(-20.0),
        "right_arm": rot(f"60.0 + math.sin({DIST} * 20.0) * 10.0", 0.0, 14.0),
        "left_arm": rot(f"60.0 - math.sin({DIST} * 20.0) * 10.0", 0.0, -14.0),
        "right_leg": rot(f"-8.0 + math.cos({DIST} * 20.0) * 52.0"),
        "left_leg": rot(f"-8.0 - math.cos({DIST} * 20.0) * 52.0"),
    }}
    a[n + "attack"] = {"loop": True, "bones": {
        "body": rot(f"{ATK} * 14.0"),
        "right_arm": rot(f"-120.0 * {ATK}", f"-30.0 * {ATK}", 0.0),
        "left_arm": rot(f"-100.0 * {ATK}", f"30.0 * {ATK}", 0.0),
        "jaw": rot(f"{ATK} * 24.0"),
    }}
    a[n + "jaw_idle"] = {"loop": True, "bones": {"jaw": rot(
        f"({FORM} == 2) ? (12.0 + math.sin({LT} * 420.0) * 7.0) : math.max(0.0, math.sin({LT} * 30.0)) * 4.0")}}
    a[n + "talk"] = {"loop": True, "bones": {"jaw": rot(f"math.abs(math.sin({LT} * 820.0)) * 20.0"),
                                              "head": rot(f"math.sin({LT} * 410.0) * 3.0")}}
    shake = f"math.sin({LT} * 1700.0)"
    a[n + "laugh"] = {"loop": True, "bones": {
        "body": rot(f"-8.0 + {shake} * 3.0", 0.0, f"{shake} * 2.0"),
        "head": rot(f"-30.0 + {shake} * 6.0", 0.0, f"math.sin({LT} * 300.0) * 10.0"),
        "jaw": rot(f"10.0 + math.abs(math.sin({LT} * 900.0)) * 22.0"),
        "right_arm": rot(f"-25.0 + {shake} * 8.0", 0.0, 22.0),
        "left_arm": rot(f"-25.0 - {shake} * 8.0", 0.0, -22.0),
    }}
    a[n + "point"] = {"loop": True, "bones": {
        "left_arm": rot(-35.0, 0.0, -55.0), "left_forearm": rot(-10.0, 0.0, -115.0), "head": rot(0.0, 0.0, -8.0),
        "right_arm": rot(4.0, 0.0, 4.0),
    }}
    a[n + "float"] = {"loop": True, "bones": {
        "root": {"position": [0.0, f"7.0 + math.sin({LT} * 120.0) * 1.2", 0.0]},
        "body": rot(-10.0),
        "right_arm": rot(-10.0, 0.0, f"58.0 + math.sin({LT} * 90.0) * 5.0"),
        "left_arm": rot(-10.0, 0.0, f"-58.0 - math.sin({LT} * 90.0) * 5.0"),
        "right_leg": rot(f"12.0 + math.sin({LT} * 70.0) * 6.0", 0.0, 4.0),
        "left_leg": rot(f"16.0 - math.sin({LT} * 70.0) * 6.0", 0.0, -4.0),
    }}
    a[n + "grab"] = {"loop": True, "bones": {
        "body": rot(12.0),
        "right_arm": rot("-100.0 + math.sin(query.anim_time * 500.0) * 4.0", -12.0, 0.0),
        "left_arm": rot("-100.0 - math.sin(query.anim_time * 500.0) * 4.0", 12.0, 0.0),
        "jaw": rot(18.0),
    }}
    # Puppet master: hands raised, fingers twitching on invisible strings.
    a[n + "strings"] = {"loop": True, "bones": {
        "right_arm": rot("-120.0 + math.sin(query.life_time * 300.0) * 6.0", 12.0, -12.0),
        "left_arm": rot("-120.0 + math.cos(query.life_time * 300.0) * 6.0", -12.0, 12.0),
        "right_forearm": rot(-25.0), "left_forearm": rot(-25.0),
        "right_hand": rot(f"math.sin({LT} * 900.0) * 20.0"), "left_hand": rot(f"math.cos({LT} * 900.0) * 20.0"),
        "head": rot(-12.0, 0.0, 10.0),
    }}
    a[n + "lunge"] = {"loop": True, "bones": {
        "body": rot(38.0), "head": rot(-30.0), "jaw": rot(26.0),
        "right_arm": rot(-80.0, -10.0, 10.0), "left_arm": rot(-80.0, 10.0, -10.0),
    }}
    a[n + "glitch"] = {"loop": True, "bones": {
        "root": {"position": ["math.random(-1.5, 1.5)", "math.random(-0.5, 1.0)", "math.random(-1.5, 1.5)"],
                 "scale": ["math.random(0.85, 1.15)", "math.random(0.9, 1.1)", 1.0]},
        "head": rot("math.random(-25.0, 25.0)", "math.random(-30.0, 30.0)", "math.random(-35.0, 35.0)"),
    }}
    a[n + "transform"] = {"loop": True, "bones": {
        "root": {"scale": ["math.random(0.9, 1.25)", "math.random(0.9, 1.3)", "math.random(0.9, 1.25)"]},
        "head": rot("math.random(-40.0, 40.0)", "math.random(-50.0, 50.0)", "math.random(-60.0, 60.0)"),
        "jaw": rot("math.random(10.0, 35.0)"),
        "right_arm": rot("math.random(-90.0, 30.0)", 0.0, "math.random(0.0, 60.0)"),
        "left_arm": rot("math.random(-90.0, 30.0)", 0.0, "math.random(-60.0, 0.0)"),
        "body": rot("math.random(-15.0, 25.0)"),
    }}
    gate = f"(math.mod({LT} * 7.3, 5.0) < 0.55)"
    a[n + "spasm"] = {"loop": True, "bones": {
        "head": rot(f"{gate} ? math.random(-18.0, 18.0) : 0.0", f"{gate} ? math.random(-22.0, 22.0) : 0.0",
                    f"{gate} ? math.random(-25.0, 25.0) : 0.0"),
        "right_arm": rot(f"(math.mod({LT} * 5.1, 4.0) < 0.35) ? math.random(-30.0, 10.0) : 0.0", 0.0, 0.0),
        "left_arm": rot(f"(math.mod({LT} * 6.7, 4.4) < 0.35) ? math.random(-30.0, 10.0) : 0.0", 0.0, 0.0),
        "body": rot(f"(math.mod({LT} * 4.3, 6.0) < 0.3) ? math.random(-8.0, 12.0) : 0.0"),
    }}
    hide = {f"{t}_s0": {"scale": 0.0} for t in XTENT}
    a[n + "hide_form2"] = {"loop": True, "bones": hide}
    tent = {}
    for ti, t in enumerate(XTENT):
        tent[f"{t}_s0"] = {"scale": "math.min(1.0, query.anim_time * 2.0)",
                           "rotation": [f"math.sin({LT} * 150.0 + {ti * 60}) * 14.0", f"math.cos({LT} * 120.0 + {ti * 45}) * 12.0", 0.0]}
        for i in range(1, 7):
            tent[f"{t}_s{i}"] = rot(f"math.sin({LT} * 210.0 + {ti * 60 + i * 40}) * 18.0",
                                    f"math.cos({LT} * 170.0 + {ti * 35 + i * 55}) * 15.0", 0.0)
    a[n + "tentacles"] = {"loop": True, "bones": tent}
    a.update(dweller_anims(n))
    return {"format_version": "1.8.0", "animations": a}


XONIEZER_ACTIONS = ["talk", "laugh", "point", "float", "grab", "strings", "lunge", "glitch", "transform", "peek", "crawl"]


def xoniezer_client_animate():
    lst = [
        "look_at_target", "quill_flow", "move", "jaw_idle",
        {"hide_form2": f"{FORM} == 1"},
        {"tentacles": f"{FORM} == 2"},
        {"spasm": f"{FORM} == 2"},
        {"form2_float": f"{FORM} == 2"},
        {"attack": "variable.attack_time > 0.0"},
    ]
    for act in XONIEZER_ACTIONS:
        lst.append({act: f"{XACT} == '{act}'"})
    return lst


XONIEZER_ANIMS = ["look_at_target", "quill_flow", "idle_crossed", "idle_eye", "form2_float", "walk", "run", "attack", "jaw_idle",
                  "talk", "laugh", "point", "float", "grab", "strings", "lunge", "glitch", "transform", "spasm", "hide_form2",
                  "peek", "crawl",
                  "tentacles"]


def xoniezer_controller():
    return {
        "format_version": "1.10.0",
        "animation_controllers": {
            "controller.animation.xoniezer.move": {
                "initial_state": "idle",
                "states": {
                    "idle": {
                        "animations": [{"idle_crossed": f"{FORM} == 1 && {XACT} == 'none'"}, {"idle_eye": f"{FORM} == 2"}],
                        "transitions": [
                            {"run": f"query.modified_move_speed > 0.1 && {XST} != 'stalk'"},
                            {"walk": "query.modified_move_speed > 0.1"},
                        ],
                        "blend_transition": 0.3,
                    },
                    "walk": {
                        "animations": ["walk"],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"run": f"{XST} != 'stalk'"}],
                        "blend_transition": 0.25,
                    },
                    "run": {
                        "animations": ["run"],
                        "transitions": [{"idle": "query.modified_move_speed <= 0.1"}, {"walk": f"{XST} == 'stalk'"}],
                        "blend_transition": 0.2,
                    },
                },
            }
        },
    }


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
