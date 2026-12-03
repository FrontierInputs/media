#!/usr/bin/env python3
"""Join a picture with a kit's sound, then re-measure after encoding: lossy encoding lifts sharp peaks,
so the master is turned down until the encoded file's true peak sits under -1 dBTP.
   mux.py KIT WORK_DIR OUT.mp4      WORK_DIR holds picture.mp4, cues.json and scenes.json"""
import sys, subprocess, pathlib, re, os, json
import numpy as np
import lib, score

def encoded(path):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    tail = out[out.rfind("Summary:"):]
    return float(re.search(r"I:\s+(-?[\d.]+) LUFS", tail).group(1)), float(re.search(r"LRA:\s+(-?[\d.]+) LU", tail).group(1)), float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail).group(1))

def join(kit, work, out):
    work, out = pathlib.Path(work), pathlib.Path(out)
    cues = json.loads((work / "cues.json").read_text()); scenes = json.loads((work / "scenes.json").read_text())
    total = scenes[-1]["f1"] / 30
    x = score.build(kit, cues, scenes, total)[: int(total * lib.SR)]
    n = int(0.03 * lib.SR); x[-n:] *= np.linspace(1, 0, n)[:, None]
    wav = work / "sound.wav"; tmp = work / "reel.tmp.mp4"
    target = -16.0 if kit != "bare" else -19.0       # a track of hits alone is judged by its peaks, not its average
    ceiling = -3.0
    for attempt in range(6):
        lib.master(x.copy(), wav, target=target, ceiling=ceiling)
        subprocess.check_call(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(work / "picture.mp4"), "-i", str(wav), "-map", "0:v", "-map", "1:a",
                               "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", "-shortest", "-movflags", "+faststart", str(tmp)])
        I, LRA, TP = encoded(tmp)
        if TP <= -1.0: break
        ceiling -= (TP + 1.0) + 0.4
    os.replace(tmp, out); os.remove(wav)
    return f"{I:.1f} LUFS, range {LRA:.1f} LU, true peak after encoding {TP:.1f} dBTP."

if __name__ == "__main__":
    print(pathlib.Path(sys.argv[3]).name + ":", join(sys.argv[1], sys.argv[2], sys.argv[3]))
