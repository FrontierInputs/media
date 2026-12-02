#!/usr/bin/env python3
"""Frontier Inputs Reel check. Watches the finished file, not the builder's report.
   check.py REEL.mp4 [--render DIR]     DIR holds the kit's stats.json and cues.json for that Reel
Every setting is pinned here, so the same Reel always gets the same verdict. Exit code 1 means FAIL."""
import sys, json, subprocess, re, argparse, pathlib
import numpy as np, cv2

PIX = 12            # a pixel has changed when it moves more than 12 of 255 grey levels
STILL = 0.0005      # a frame is still when under 0.05% of its pixels changed
LIMITS = dict(still_share=10.0, still_hold=0.75, drawn=10.0, drawn_low=6.0, start_move=0.2,
              words_per_s=4.0, hook_px=104, statement_px=80, lufs=(-17.0, -15.0), lufs_bare=(-20.5, -17.5),
              true_peak=-1.0, quiet_gap=0.4, cue_ms=45)

def video(path):
    cap = cv2.VideoCapture(str(path)); fps = cap.get(cv2.CAP_PROP_FPS)
    w, h = int(cap.get(3)), int(cap.get(4)); prev = None; area = []; drawn = []; low = []; first = []
    i = 0
    while True:
        ok, fr = cap.read()
        if not ok: break
        g = cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY).astype(np.int16)
        if prev is not None: area.append(float((np.abs(g - prev) > PIX).mean()))
        if i < 4: first.append(g)
        if i % 15 == 0:
            ink = np.abs(g - int(np.median(g))) > 24
            drawn.append(100 * float(ink.mean())); low.append(100 * float(ink[int(0.65 * h):].mean()))
        prev = g; i += 1
    area = np.array(area); still = area < STILL
    hold = cur = 0
    for s in still:
        cur = cur + 1 if s else 0; hold = max(hold, cur)
    start = 100 * float((np.abs(first[-1] - first[0]) > PIX).mean()) if len(first) > 1 else 0.0
    return dict(width=w, height=h, fps=round(fps, 2), seconds=round(i / fps, 2), still_share=round(100 * float(still.mean()), 1),
                still_hold=round(hold / fps, 2), drawn=round(float(np.median(drawn)), 1), drawn_low=round(float(np.median(low)), 1), start_move=round(start, 2))

def audio(path):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    tail = out[out.rfind("Summary:"):]
    m = re.search(r"I:\s+(-?[\d.]+) LUFS", tail)
    if not m: return None
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-f", "f32le", "-ac", "2", "-ar", "44100", "-"], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2); sr = 44100; mono = x.mean(axis=1)
    hop = int(0.05 * sr); lv = np.array([20 * np.log10(np.sqrt(np.mean(mono[k:k + hop] ** 2)) + 1e-9) for k in range(0, len(mono) - hop, hop)])
    body = lv[: max(1, len(lv) - 30)] < -45; gap = cur = 0
    for q in body:
        cur = cur + 1 if q else 0; gap = max(gap, cur)
    return dict(lufs=float(m.group(1)), true_peak=float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail).group(1)),
                stereo=bool(np.abs(x[:, 0] - x[:, 1]).max() > 1e-3), quiet_gap=round(gap * 0.05, 2), median_db=round(float(np.median(lv)), 1), _mono=mono)

def cue_offsets(mono, cues):
    sr = 44100; devs = []
    for c in cues:
        if c["type"] not in ("open", "take", "figure", "pill", "land", "stop", "line"): continue
        a = max(0, int((c["t"] - 0.06) * sr)); seg = np.abs(mono[a:int((c["t"] + 0.10) * sr)])
        if len(seg) < 400: continue
        env = np.convolve(seg, np.ones(176) / 176, mode="same"); devs.append((a + int(np.argmax(np.diff(env)))) / sr - c["t"])
    return round(float(np.median(np.abs(devs)) * 1000), 0) if devs else None

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("reel"); ap.add_argument("--render"); ap.add_argument("--json", action="store_true")
    a = ap.parse_args(); L = LIMITS; rows = []
    def row(name, value, ok, want): rows.append((name, value, "PASS" if ok else "FAIL", want))
    v = video(a.reel)
    row("frame", f"{v['width']}x{v['height']} at {v['fps']} fps, {v['seconds']}s", (v["width"], v["height"]) == (1080, 1920) and abs(v["fps"] - 30) < 0.01, "1080x1920, 30 fps")
    row("still frames", f"{v['still_share']}% of frames", v["still_share"] <= L["still_share"], f"at most {L['still_share']}%")
    row("longest still hold", f"{v['still_hold']}s", v["still_hold"] <= L["still_hold"], f"at most {L['still_hold']}s")
    row("moving on frame one", f"{v['start_move']}% of pixels change in the first 3 frames", v["start_move"] >= L["start_move"], f"at least {L['start_move']}%")
    row("frame drawn on", f"{v['drawn']}% (median)", v["drawn"] >= L["drawn"], f"at least {L['drawn']}%")
    row("bottom 35% drawn on", f"{v['drawn_low']}% (median)", v["drawn_low"] >= L["drawn_low"], f"at least {L['drawn_low']}%")
    s = audio(a.reel); cues = None; st = None
    if a.render:
        r = pathlib.Path(a.render)
        if (r / "stats.json").exists(): st = json.loads((r / "stats.json").read_text())
        if (r / "cues.json").exists(): cues = json.loads((r / "cues.json").read_text())
    if st:
        row("words a second", f"{st['wordsPerSecond']} ({st['words']} words)", st["wordsPerSecond"] <= L["words_per_s"], f"at most {L['words_per_s']}")
        hooks = [x["hookSize"] for x in st["scenes"] if x["hookSize"]]; sts = [x["statementSize"] for x in st["scenes"] if x["statementSize"]]
        if hooks: row("smallest hook type", f"{min(hooks)}px", min(hooks) >= L["hook_px"], f"at least {L['hook_px']}px")
        if sts: row("smallest statement type", f"{min(sts)}px", min(sts) >= L["statement_px"], f"at least {L['statement_px']}px")
        row("words clear of the source line and safe area", "all scenes" if all(x["fits"] for x in st["scenes"]) else "overflow", all(x["fits"] for x in st["scenes"]), "all scenes")
    if s is None: row("sound", "none", False, "a sound track")
    else:
        bare = s["median_db"] < -35; lo, hi = L["lufs_bare"] if bare else L["lufs"]
        row("loudness", f"{s['lufs']} LUFS", lo <= s["lufs"] <= hi, f"{lo} to {hi}")
        row("true peak after encoding", f"{s['true_peak']} dBTP", s["true_peak"] <= L["true_peak"], f"at most {L['true_peak']}")
        row("stereo", "yes" if s["stereo"] else "no", s["stereo"], "yes")
        if not bare: row("longest drop-out in the music", f"{s['quiet_gap']}s", s["quiet_gap"] <= L["quiet_gap"], f"at most {L['quiet_gap']}s")
        if cues:
            off = cue_offsets(s["_mono"], cues)
            row("hits on the picture's landings", f"{off:.0f} ms off (median)", off is not None and off <= L["cue_ms"], f"within {L['cue_ms']} ms")
    fail = [r for r in rows if r[2] == "FAIL"]
    if a.json: print(json.dumps(dict(file=a.reel, verdict="FAIL" if fail else "PASS", rows=rows)))
    else:
        print(("FAIL" if fail else "PASS"), pathlib.Path(a.reel).parent.name + "/" + pathlib.Path(a.reel).name)
        for n, val, ok, want in rows: print(f"  {ok:4s}  {n:44s} {val:44s} want {want}")
    sys.exit(1 if fail else 0)

if __name__ == "__main__":
    main()
