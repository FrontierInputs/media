#!/usr/bin/env python3
"""Reel kit sound: one approved kit + a Reel's own cue times -> a finished sound track.
   score.py KIT OUTDIR_OF_RENDER OUT.wav        KIT is mallets | keys | bare
Every sound is a public-domain instrument sample (VCSL, CC0). Nothing is synthesised."""
import sys, json, pathlib
import numpy as np
from scipy import signal
import lib
from lib import load, tune, fade, Mix, SR

BEAT = 0.6; BAR = 4 * BEAT
VIB = {53: "F2", 57: "A2", 60: "C3", 64: "E3", 67: "G3", 71: "B3", 74: "D4", 77: "F4", 81: "A4", 84: "C5", 88: "E5"}   # true pitch -> file name (files are named an octave low)
MAR = {41: "F1", 48: "C2", 55: "G2", 59: "B2", 65: "F3", 72: "C4", 79: "G4", 83: "B4", 89: "F5"}
FMP = {36: "C2", 40: "E2", 44: "G#2", 48: "C3", 52: "E3", 56: "G#3", 60: "C4", 64: "E4", 68: "G#4", 72: "C5"}

def near(table, m):
    k = min(table, key=lambda a: abs(a - m)); return k, m - k
def vib(m):
    k, d = near(VIB, m); rr = "rr2" if VIB[k] in ("C3", "E3") else "rr1"
    return tune(load(f"Vibes_soft_{VIB[k]}_v1_{rr}_Main.wav"), d)
def mar(m, soft=False):
    k, d = near(MAR, m)
    f = f"Marimba_hit_Outrigger_{MAR[k]}_{'soft' if soft and MAR[k] in ('F3','C4','G4') else 'med'}_01.wav"
    return tune(load(f), d)
def fmp(m):
    k, d = near(FMP, m); return tune(load(f"FMPiano_{FMP[k]}_vl2.wav"), d)

def logdrum(kit, v):
    # the log drums ring at a clear pitch, so they are tuned into the key: high one to E3, low one to A1
    if kit != "keys": return tune(load(f"LogDrumHi_MedM_v{v}_rr1_Sum.wav"), 0.92 if v == 1 else 0.94)
    return tune(load(f"LogDrumLo_MedM_v{v}_rr1_Sum.wav"), 0.11 if v == 1 else 0.31)

PROG = [  # one chord a bar, four bars round: vi - IV - I - V in C
    dict(name="Am7",   vib=[57, 60, 64, 67], arp=[69, 76, 72, 79, 76], bass=45, keys=[57, 60, 64, 67], kbass=45),
    dict(name="Fmaj7", vib=[53, 57, 60, 64], arp=[65, 72, 69, 76, 72], bass=41, keys=[57, 60, 64, 65], kbass=41),
    dict(name="Cmaj7", vib=[60, 64, 67, 71], arp=[67, 76, 72, 79, 76], bass=48, keys=[59, 60, 64, 67], kbass=36),
    dict(name="G6",    vib=[64, 67, 71, 74], arp=[67, 74, 71, 79, 74], bass=43, keys=[59, 62, 64, 67], kbass=43),
]
ARP_STEPS = [0, 2, 4, 5, 7]            # which eighths of the bar the marimba plays
rng = np.random.default_rng(11)

def peak_time(x):
    env = np.abs(x).max(axis=1); w = int(0.05 * SR)
    env = np.convolve(env, np.ones(w) / w, mode="same"); return np.argmax(env) / SR

def build(kit, cues, scenes, total):
    mx = Mix(total + 0.05)
    starts = [s["f0"] / 30 for s in scenes]
    take_t = next((c["t"] for c in cues if c["type"] == "take"), None)
    take_scene = max([s for s in starts if take_t is not None and s <= take_t + 0.01], default=None)
    last_scene = starts[-1]
    nb = int(np.ceil(total / BAR))

    if kit in ("mallets", "keys"):
        for b in range(nb):
            tb = b * BAR; ch = PROG[b % 4] if b < nb - 1 else PROG[0]
            in_hook = tb < starts[1] - 0.01
            breakdown = take_scene is not None and take_scene - BAR - 0.01 <= tb < take_scene - 0.01
            ending = tb >= total - BAR - 0.01
            if kit == "mallets":
                for i, m in enumerate(ch["vib"]):                       # vibraphone chord, rolled, rings through the bar
                    mx.add(fade(vib(m), 3.0, 1.2), tb + i * 0.022, -22.0, pan=-0.35 + 0.23 * i, wet_db=-9)
                for t_off in ((0.0, 0.9) if not ending else (0.0,)):      # low marimba carries the bass
                    mx.add(fade(mar(ch["bass"]), 1.2, 0.5), tb + t_off, -14.0 if t_off == 0 else -17, wet_db=-16)
                    mx.add(fade(mar(ch["bass"] + 12), 0.9, 0.4), tb + t_off, -19, wet_db=-16)   # an octave up, so a phone speaker still plays it
                if not ending and not breakdown:
                    for k, step in enumerate(ARP_STEPS):                 # marimba figure: comes in after the hook
                        t = tb + step * BEAT / 2
                        acc = -11.0 if step in (0, 4) else -14.5
                        j = rng.uniform(-0.004, 0.004); v = acc + rng.uniform(-1, 1)
                        mx.add(fade(mar(ch["arp"][k], soft=True), 0.9, 0.35), t + j, v, pan=0.3 if k % 2 else -0.15, wet_db=-10)
                        mx.add(fade(mar(ch["arp"][k] + 12), 0.6, 0.3), t + j, v - 8, pan=0.3 if k % 2 else -0.15, wet_db=-10)   # an octave up, for brightness
            else:
                for t_off in (0.0, 2 * BEAT):                             # electric piano, a chord every half bar
                    if ending and t_off: continue
                    for i, m in enumerate(ch["keys"]):
                        mx.add(fade(fmp(m), 1.9 if not ending else 3.0, 0.7), tb + t_off + i * 0.012, -21 if t_off else -19, pan=-0.3 + 0.2 * i, wet_db=-8)
                mx.add(fade(fmp(ch["kbass"]), 1.6, 0.5), tb, -18, wet_db=-18)
                mx.add(fade(fmp(ch["kbass"] + 12), 1.0, 0.4), tb, -20, wet_db=-18)
            # soft kick: 1 and 3 (only 1 during the hook and the last bar)
            for t_off in ((0.0,) if (ending or breakdown) else (0.0, 2 * BEAT)):
                mx.add(fade(load("BDrumNew_hit_v2_rr1_Sum.wav"), 0.6, 0.25), tb + t_off, -13)
            # shaker (mallets) or hat (keys): eighths, from the third scene on, out for the breakdown and the ending
            for e in range(8):
                t = tb + e * BEAT / 2
                if t < starts[min(2, len(starts) - 1)] - 0.01 or breakdown or ending: continue
                if kit == "mallets":
                    s = load("Mid_ShakerLowFaster_Down_rr1.wav" if e % 2 == 0 else "Mid_ShakerLowFaster_Up_rr1.wav")
                    mx.add(s, t + rng.uniform(-0.005, 0.005), (-17 if e % 2 == 0 else -20) + rng.uniform(-1, 1), pan=0.45)
                else:
                    s = load("HiHat_HitC_v1_rr1_Mid.wav")
                    mx.add(fade(s, 0.12, 0.08), t + rng.uniform(-0.004, 0.004), (-23 if e % 2 == 0 else -27) + rng.uniform(-1, 1), pan=0.4)
            if kit == "keys" and not (in_hook or ending or breakdown) and tb >= starts[min(2, len(starts) - 1)] - 0.01:
                for t_off in (BEAT, 3 * BEAT):                            # a quiet clave on 2 and 4
                    mx.add(load("claves_pp1.wav"), tb + t_off, -20, pan=-0.3, wet_db=-8)

    # ---- cues: every landing in the picture gets its sound, from the same timings ----
    wb = ["wood_click_pp_rr1.wav", "wood_click_pp_rr2.wav", "wood_click_pp_rr3.wav"]; wi = 0
    hot = 4.0 if kit == "bare" else 0.0
    for c in cues:
        t, ty = c["t"], c["type"]
        if ty == "open":
            mx.add(fade(load("HDrumL_Hit_v2_rr1_Sum.wav"), 1.6, 0.8), t, -4 + hot, wet_db=-10)
            mx.add(fade(load("BDrumNew_hit_v5_rr1_Sum.wav"), 1.2, 0.6), t, -4 + hot)
            mx.add(fade(load("susCymb1_hit_pp1.wav"), 2.6, 1.6), t, -13 + hot, wet_db=-8)
        elif ty == "take":
            mx.add(fade(load("BDrumNew_hit_v5_rr1_Sum.wav"), 1.2, 0.6), t, -3 + hot)
            mx.add(fade(load("HDrumL_Hit_v2_rr1_Sum.wav"), 1.6, 0.8), t, -5 + hot, wet_db=-10)
            mx.add(fade(load("susCymb1_hit_mp1.wav"), 3.0, 2.0), t, -15 + hot, wet_db=-8)
        elif ty == "line":
            mx.add(load(wb[wi % 3]), t, -9 + hot, pan=-0.2, wet_db=-9); wi += 1
        elif ty == "figure":
            mx.add(fade(logdrum(kit, 2), 0.9, 0.4), t, -4 + hot, wet_db=-10)
            mx.add(load("Claves1_Hit_v1_rr1_Mid.wav"), t, -13 + hot, pan=0.25, wet_db=-8)
        elif ty == "pill":
            mx.add(fade(logdrum(kit, 1), 0.9, 0.4), t, -6 + hot, wet_db=-10)
        elif ty == "land":
            size = c.get("size", 0.6)
            mx.add(fade(load("Cajon_hit1_mp_rr1.wav" if kit != "keys" else "Cajon_hit2_mp_rr1.wav"), 0.7, 0.3), t, -9 + 5 * size + hot, wet_db=-12)
        elif ty == "stop":
            mx.add(load("Claves1_Hit_v2_rr1_Mid.wav" if kit != "keys" else "claves_mp.wav"), t, -9 + hot, pan=0.2, wet_db=-8)
        elif ty == "go":
            mx.add(fade(load("Cabasa1_Hit_rr1_Mid.wav"), 0.3, 0.15), t, -21 + hot, pan=-0.4)
        elif ty == "wipe":
            roll = load("Mid_Shaker_Roll_Fast_rr1.wav" if kit != "keys" else "Cabasa1_Rub_v1_rr1_Mid.wav")
            seg = fade(roll[int(0.15 * SR):], 0.42, 0.16, attack=0.24)
            mx.add(seg, t - 0.26, -13 + hot, pan=0.0, wet_db=-10)
    if take_scene is not None:                                           # the swell that carries into the take
        r = load("susCymb1_cresc_2s.wav"); pt = peak_time(r)
        seg = fade(r, pt + 0.25, 0.25, attack=0.3)
        mx.add(seg, take_scene - pt, -12 + hot, wet_db=-10)
    return mx.render(wet_gain_db=-2)
