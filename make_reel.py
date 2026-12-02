#!/usr/bin/env python3
"""Frontier Inputs Reel kit: one command from storyboard to finished, checked Reel.

    python3 kit/make_reel.py STORY.json OUT --look    # 5 seconds: checks the storyboard, saves OUT/sheet.jpg
    python3 kit/make_reel.py STORY.json OUT           # the Reel: draws, adds sound, checks

Saves into OUT: reel.mp4, cover.png, cover.jpg, sheet.jpg, words.txt, kit-report.md (working files in OUT/work).
Exit code 0 = PASS. 1 = the Reel failed its check. 2 = the storyboard has a problem (listed, nothing rendered).
"""
import sys, os, json, base64, subprocess, argparse, pathlib, hashlib, shutil

KIT = pathlib.Path(__file__).resolve().parent
VERSION = (KIT / "VERSION").read_text().strip() if (KIT / "VERSION").exists() else "dev"
sys.path.insert(0, str(KIT)); sys.path.insert(0, str(KIT / "sound"))

ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-pix_fmt", "yuv420p", "-r", "30",
       "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
       "-video_track_timescale", "30000", "-movflags", "+faststart"]
VF = "scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p"
WORD_KINDS = {"hook": "lines", "second": "lines", "statement": "lines", "support": "lines", "hookpill": "text", "figure": "text", "label": "text"}
PICTURES = ("race", "stops", "feeds", "split", "fill", "flow")
GROUNDS = ("paper", "ink", "main")


ALLOWED = {
    "story": {"title", "series", "bpm", "sound", "scenes"},
    "scene": {"id", "beats", "ground", "words", "picture", "source", "spineSpeed"},
    "block": {"kind", "lines", "text", "at", "out", "restart", "tone"},
    "race": {"type", "max", "lanes", "result"}, "lane": {"at", "label", "value", "valueLabel", "color", "landed", "ghostTo", "pulse"},
    "result": {"at", "lines", "tone"},
    "stops": {"type", "stops"}, "stop": {"at", "label", "pill"},
    "feeds": {"type", "lines"}, "feed": {"at", "label", "color"},
    "split": {"type", "at", "splitAt", "total", "stay", "moved"}, "total": {"label", "valueLabel", "color"}, "stay": {"label"}, "moved": {"share", "label", "pill", "color"},
    "fill": {"type", "count", "cols", "at", "dur", "label", "result", "color"},
    "flow": {"type", "every", "label", "at", "color"},
}


def unknown(obj, kind, where, errs):
    if not isinstance(obj, dict): return
    for k in obj:
        if k not in ALLOWED[kind]: errs.append(f'{where} has an unknown field "{k}", so it would be left out. Fields here: {", ".join(sorted(ALLOWED[kind]))}.')


def validate(st):
    """Structure only. What fits on the frame is measured by the page afterwards."""
    errs, warns = [], []
    unknown(st, "story", "the storyboard", errs)
    num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    text = lambda v: isinstance(v, str) and v.strip() != ""
    scenes = st.get("scenes")
    if not isinstance(scenes, list) or len(scenes) < 3:
        return ['"scenes" must be a list of at least 3 scenes.'], warns
    if st.get("bpm", 100) != 100: errs.append('"bpm" must be 100: the sound kits are cut to it.')
    if st.get("sound", "auto") not in ("auto", "mallets", "keys", "bare"): errs.append('"sound" must be auto, mallets, keys or bare.')
    seen = set()
    for i, sc in enumerate(scenes):
        sid = sc.get("id") if text(sc.get("id")) else f"scene {i + 1}"
        w = lambda m: errs.append(f'scene "{sid}": {m}')
        unknown(sc, "scene", f'scene "{sid}"', errs)
        for j, b in enumerate(sc.get("words") or []): unknown(b, "block", f'scene "{sid}": words[{j}]', errs)
        pc = sc.get("picture")
        if isinstance(pc, dict) and pc.get("type") in PICTURES:
            pw = f'scene "{sid}": the {pc["type"]} picture'
            unknown(pc, pc["type"], pw, errs)
            for L in pc.get("lanes") or []: unknown(L, "lane", pw + "'s lane", errs)
            for L in pc.get("stops") or []: unknown(L, "stop", pw + "'s stop", errs)
            if pc["type"] == "feeds":
                for L in pc.get("lines") or []: unknown(L, "feed", pw + "'s line", errs)
            if "result" in pc: unknown(pc["result"], "result", pw + "'s result", errs)
            for part in ("total", "stay", "moved"):
                if part in pc: unknown(pc[part], part, pw + f"'s {part}", errs)
        if not text(sc.get("id")): w('needs an "id".')
        if sid in seen: w("this id is used twice.")
        seen.add(sid)
        beats = sc.get("beats")
        if not num(beats) or beats * 2 != int(beats * 2) or not 4 <= beats <= 14:
            w('"beats" must be 4 to 14, whole or half (a beat is 0.6 seconds).'); beats = 8
        if sc.get("ground", "paper") not in GROUNDS: w('"ground" must be paper, ink or main.')
        if "source" in sc and not text(sc["source"]): w('"source" must be text, or left out.')
        blocks = sc.get("words", [])
        if not isinstance(blocks, list) or not blocks: w('needs "words": at least one block.'); blocks = []
        for j, b in enumerate(blocks):
            kind = b.get("kind")
            if kind not in WORD_KINDS: w(f'words[{j}]: "kind" must be one of {", ".join(WORD_KINDS)}.'); continue
            if WORD_KINDS[kind] == "lines":
                if not isinstance(b.get("lines"), list) or not b["lines"] or not all(text(x) for x in b["lines"]): w(f'words[{j}] ({kind}): needs "lines", a list of text lines broken by hand.')
                elif len(b["lines"]) > 4: w(f'words[{j}] ({kind}): four lines at most.')
            elif not text(b.get("text")): w(f'words[{j}] ({kind}): needs "text".')
            at = b.get("at", 0)
            if not num(at) or at < 0 or at > beats - 2: w(f'words[{j}]: "at" must be a beat from 0 to {beats - 2:g}, so the words have time to be read.')
            if "out" in b and (not num(b["out"]) or b["out"] <= (at if num(at) else 0) + 1.5): w(f'words[{j}]: "out" must come at least 2 beats after "at".')
        if i == 0 and not any(b.get("kind") == "hook" and not b.get("at") for b in blocks):
            w('the first scene must hold a "hook" block with no "at": the whole hook line is on frame one.')
        pic = sc.get("picture")
        if pic is not None:
            t = pic.get("type") if isinstance(pic, dict) else None
            if t not in PICTURES: w(f'picture "type" must be one of {", ".join(PICTURES)} (or leave the picture out).'); continue
            def at_ok(o, where, key="at"):
                if not num(o.get(key)) or not 0 <= o[key] <= beats - 2: w(f'{where}: "{key}" must be a beat from 0 to {beats - 2:g}.')
            if t == "race":
                if not num(pic.get("max")) or pic["max"] <= 0: w('race: needs "max", the largest value on the scale.')
                lanes = pic.get("lanes")
                if not isinstance(lanes, list) or not 1 <= len(lanes) <= 3: w('race: needs 1 to 3 "lanes".'); lanes = []
                for k, L in enumerate(lanes):
                    if not text(L.get("label")) or not text(L.get("valueLabel")): w(f'race lane {k + 1}: needs "label" and "valueLabel".')
                    if not num(L.get("value")) or L["value"] <= 0 or (num(pic.get("max")) and L["value"] > pic["max"]): w(f'race lane {k + 1}: "value" must be a number above 0 and no more than "max". Lanes are drawn to scale.')
                    if not L.get("landed"): at_ok(L, f"race lane {k + 1}")
                    if L.get("color", "lane") not in ("lane", "lane2", "neutral"): w(f'race lane {k + 1}: "color" must be lane, lane2 or neutral.')
                    if "ghostTo" in L and (not num(L["ghostTo"]) or not L.get("value", 0) < L["ghostTo"] <= pic.get("max", 0)): w(f'race lane {k + 1}: "ghostTo" must lie between this lane\'s value and "max".')
                if "result" in pic:
                    r = pic["result"]
                    if not isinstance(r.get("lines"), list) or not 1 <= len(r["lines"]) <= 2 or not all(text(x) for x in r["lines"]): w('race result: needs "lines", one or two.')
                    at_ok(r, "race result")
            if t == "stops":
                stops = pic.get("stops")
                if not isinstance(stops, list) or not 1 <= len(stops) <= 3: w('stops: needs 1 to 3 "stops".'); stops = []
                for k, s in enumerate(stops):
                    if not text(s.get("label")) or not text(s.get("pill")): w(f'stop {k + 1}: needs "label" and "pill".')
                    at_ok(s, f"stop {k + 1}")
            if t == "feeds":
                lines = pic.get("lines")
                if not isinstance(lines, list) or not 1 <= len(lines) <= 3: w('feeds: needs 1 to 3 "lines".'); lines = []
                for k, L in enumerate(lines):
                    if not text(L.get("label")): w(f'feeds line {k + 1}: needs "label".')
                    at_ok(L, f"feeds line {k + 1}")
            if t == "split":
                at_ok(pic, "split"); at_ok(pic, "split", "splitAt")
                if num(pic.get("at")) and num(pic.get("splitAt")) and pic["splitAt"] < pic["at"] + 2: w('split: "splitAt" must come at least 2 beats after "at".')
                tot, stay, mv = pic.get("total") or {}, pic.get("stay") or {}, pic.get("moved") or {}
                if not text(tot.get("label")) or not text(tot.get("valueLabel")): w('split: "total" needs "label" and "valueLabel".')
                if not text(stay.get("label")): w('split: "stay" needs "label".')
                if not text(mv.get("label")) or not num(mv.get("share")) or not 0.05 <= mv["share"] <= 0.95: w('split: "moved" needs "label" and "share" (0.05 to 0.95, the true share).')
            if t == "fill":
                if not isinstance(pic.get("count"), int) or not 2 <= pic["count"] <= 240 or not isinstance(pic.get("cols"), int) or not 2 <= pic["cols"] <= 30: w('fill: needs whole numbers "count" (2 to 240) and "cols" (2 to 30).')
                at_ok(pic, "fill")
                if not num(pic.get("dur", 4)) or pic.get("dur", 4) <= 0: w('fill: "dur" is how many beats the field takes to fill.')
                if "result" in pic:
                    r = pic["result"]
                    if not isinstance(r.get("lines"), list) or not 1 <= len(r["lines"]) <= 2: w('fill result: needs "lines", one or two.')
                    at_ok(r, "fill result")
        def strings(o):
            if isinstance(o, str): yield o
            elif isinstance(o, dict):
                for k, v in o.items():
                    if k not in ("kind", "type", "color", "id"): yield from strings(v)
            elif isinstance(o, list):
                for v in o: yield from strings(v)
        shown = " ".join(list(strings(sc.get("words"))) + list(strings(sc.get("picture"))))
        if any(ch.isdigit() for ch in shown) and not sc.get("source"): warns.append(f'scene "{sid}" shows a figure and has no "source" line.')
    secs = sum(sc.get("beats", 0) for sc in scenes if isinstance(sc.get("beats"), (int, float))) * 0.6
    if not 15 <= secs <= 45: warns.append(f"the Reel runs {secs:.1f} seconds; 20 to 35 is the usual range.")
    return errs, warns


def preflight():
    missing = []
    for mod in ("playwright", "numpy", "scipy", "cv2"):
        try: __import__(mod)
        except Exception: missing.append(f"Python module {mod}")
    if not shutil.which("ffmpeg"): missing.append("ffmpeg")
    for f in ("engine.js", "reel.html", "check.py", "fonts/SpaceGrotesk-Bold.ttf", "fonts/SpaceGrotesk-Medium.ttf", "sound/score.py"):
        if not (KIT / f).exists(): missing.append(f"kit file {f}")
    if not any((KIT / "sound" / "src").glob("*.flac")): missing.append("the sound samples in sound/src")
    if missing:
        print("KIT PROBLEM (this machine cannot run the kit)"); [print("  - missing:", m) for m in missing]; sys.exit(3)


class Page:
    def __init__(self, story):
        from playwright.sync_api import sync_playwright
        self.pw = sync_playwright().start()
        args = ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"]
        try: self.br = self.pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=args)
        except Exception: self.br = self.pw.chromium.launch(args=args)
        self.pg = self.br.new_page(viewport={"width": 1080, "height": 1920})
        self.errors = []
        self.pg.on("pageerror", lambda e: self.errors.append(str(e)))
        self.pg.goto((KIT / "reel.html").as_uri())
        self.info = self.pg.evaluate("s => load(s)", story)
    def shot(self, f):
        return base64.b64decode(self.pg.evaluate("f => shot(f)", int(f)).split(",", 1)[1])
    def close(self):
        self.br.close(); self.pw.stop()


def ffmpeg(*a, **k): subprocess.check_call(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *a], **k)


def sheet(page, info, out, cover_frame, story):
    """One picture to look at: frame one, the cover moment, then each scene once it has settled
    (and, where a statement gives way to another inside a scene, the moment before it leaves)."""
    tmp = out / "work" / "sheet"; tmp.mkdir(parents=True, exist_ok=True)
    frames = [0, cover_frame]
    for sc, src in list(zip(info["scenes"], story["scenes"]))[1:]:
        outs = sorted({b["out"] for b in src.get("words", []) if "out" in b})
        frames += [sc["f0"] + int(round(o * 18)) - 8 for o in outs] + [sc["f1"] - 8]
    files = []
    for k, f in enumerate(frames):
        p = tmp / f"{k:02d}.jpg"; p.write_bytes(page.shot(f)); files.append(p)
    cols = 4; n = len(files); sw, sh = 360, 640
    ins = []; filt = ""
    for k, p in enumerate(files): ins += ["-i", str(p)]; filt += f"[{k}:v]scale={sw}:{sh}[s{k}];"
    filt += "".join(f"[s{k}]" for k in range(n)) + f"xstack=inputs={n}:layout=" + "|".join(f"{(k % cols) * (sw + 6)}_{(k // cols) * (sh + 6)}" for k in range(n)) + ":fill=0x777777"
    ffmpeg(*ins, "-filter_complex", filt, "-q:v", "4", str(out / "sheet.jpg"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("story"); ap.add_argument("out"); ap.add_argument("--look", action="store_true", help="check the storyboard and save sheet.jpg only")
    ap.add_argument("--kit", default=None, help="sound kit: auto, mallets, keys or bare (default: the storyboard's \"sound\", else auto)")
    a = ap.parse_args()
    preflight()
    out = pathlib.Path(a.out); work = out / "work"; work.mkdir(parents=True, exist_ok=True)
    try: story = json.loads(pathlib.Path(a.story).read_text(encoding="utf-8"))
    except Exception as e: print(f"STORYBOARD PROBLEM\n  the file is not valid JSON: {e}"); sys.exit(2)
    errs, warns = validate(story)
    page = None
    if not errs:
        page = Page(story); info = page.info
        errs += info["problems"] + [f"page error: {e}" for e in page.errors]
        rate = info["stats"]["wordsPerSecond"]
        if rate > 4.0: errs.append(f'the Reel shows {info["stats"]["words"]} words in {info["stats"]["seconds"]:.1f} seconds: {rate} a second. Cut words or add beats until it is 4.0 or under. Aim for 3.')
    if errs:
        print("STORYBOARD PROBLEM (nothing rendered)"); [print("  -", e) for e in errs]
        if page: page.close()
        sys.exit(2)
    st = info["stats"]
    beat = 0.6; s0 = info["scenes"][0]
    last_at = max([w.get("at", 0) for w in story["scenes"][0].get("words", [])] + [0])
    cover_f = min(s0["f1"] - 8, int(round((last_at + 1.5) * beat * 30))); cover_ms = round(cover_f / 30 * 1000)
    (work / "cues.json").write_text(json.dumps(info["cues"], indent=1)); (work / "stats.json").write_text(json.dumps(st, indent=1)); (work / "scenes.json").write_text(json.dumps(info["scenes"], indent=1))
    lines = ["FRONTIER INPUTS", (story.get("series") or "Follow the money").upper(), ""]
    for sc in info["words"]: lines += [f"[{sc['id']}  starts {sc['start']:.1f}s, settled by {sc['settled']:.1f}s]"] + sc["lines"] + [""]
    (out / "words.txt").write_text("\n".join(lines), encoding="utf-8")
    sheet(page, info, out, cover_f, story)
    for w in warns: print("note:", w)
    print(f"storyboard ok: {st['seconds']:.1f}s, {len(info['scenes'])} scenes, {st['words']} words ({st['wordsPerSecond']} a second; aim for 3, never over 4)")
    if a.look:
        page.close(); shutil.rmtree(work / "sheet", ignore_errors=True)
        print(f"saved {out / 'sheet.jpg'} (frame one, the cover moment, then each scene settled). Read it once, then run again without --look."); sys.exit(0)

    # ---- picture: one encoded file per scene, joined without re-encoding
    stamp = hashlib.md5((json.dumps(story, sort_keys=True) + VERSION + str((KIT / "engine.js").stat().st_size)).encode()).hexdigest()
    if not (work / "build.hash").exists() or (work / "build.hash").read_text() != stamp:
        for f in work.glob("scene_*.mp4"): f.unlink()
        (work / "build.hash").write_text(stamp)
    parts = []
    for i, sc in enumerate(info["scenes"]):
        part = work / f"scene_{i:02d}.mp4"; tmp = work / f"scene_{i:02d}.tmp.mp4"; parts.append(part)
        if part.exists() and part.stat().st_size > 1000: continue
        ff = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-vf", VF] + ENC + [str(tmp)], stdin=subprocess.PIPE)
        for f in range(sc["f0"], sc["f1"]): ff.stdin.write(page.shot(f))
        ff.stdin.close()
        if ff.wait() != 0: sys.exit("ffmpeg failed while encoding scene %d" % i)
        os.replace(tmp, part)
    cover = page.shot(cover_f); (out / "cover.jpg").write_bytes(cover)
    ffmpeg("-i", str(out / "cover.jpg"), str(out / "cover.png"))
    page.close()
    (work / "parts.txt").write_text("".join(f"file '{p.name}'\n" for p in parts))
    ffmpeg("-f", "concat", "-safe", "0", "-i", str(work / "parts.txt"), "-c", "copy", "-movflags", "+faststart", str(work / "picture.tmp.mp4"))
    os.replace(work / "picture.tmp.mp4", work / "picture.mp4")

    # ---- sound: the approved kit, every hit placed from the picture's own cue times
    kit = a.kit or story.get("sound", "auto")
    if kit == "auto": kit = ("mallets", "keys")[hashlib.md5((story.get("title") or story["scenes"][0]["id"]).encode()).digest()[0] % 2]
    import mux
    sound_line = mux.join(kit, work, out / "reel.mp4")

    # ---- check: watches the finished file
    r = subprocess.run([sys.executable, str(KIT / "check.py"), str(out / "reel.mp4"), "--render", str(work), "--json"], capture_output=True, text=True)
    try: res = json.loads(r.stdout)
    except Exception: print(r.stdout, r.stderr); sys.exit("the check did not run")
    rep = [f"# Kit report", "", f"Reel kit {VERSION} · sound kit: {kit} · {st['seconds']:.1f} s · {st['words']} words ({st['wordsPerSecond']} a second) · cover moment at {cover_ms} ms", "",
           "## Scenes", "", "| scene | starts (s) | settled by (s) | words |", "|---|---|---|---|"]
    for sc, s2 in zip(info["words"], st["scenes"]): rep.append(f"| {sc['id']} | {sc['start']:.1f} | {sc['settled']:.1f} | {s2['words']} |")
    rep += ["", f"## Check: {res['verdict']}", ""] + [f"- {ok}: {name}: {val} (want {want})" for name, val, ok, want in res["rows"]]
    rep += ["", "## Sound", "", sound_line, "Made from recorded instruments by the approved kit. Nobody has listened to this file."]
    if warns: rep += ["", "## Notes", ""] + [f"- {w}" for w in warns]
    (out / "kit-report.md").write_text("\n".join(rep) + "\n", encoding="utf-8")
    print(f"{res['verdict']}  {out / 'reel.mp4'}  ({st['seconds']:.1f}s, sound kit {kit}, cover moment {cover_ms} ms)")
    for name, val, ok, want in res["rows"]:
        if ok == "FAIL": print(f"  FAIL  {name}: {val} (want {want})")
    for f in list(work.glob("scene_*.mp4")) + [work / "picture.mp4", work / "parts.txt", work / "build.hash"]: f.unlink(missing_ok=True)
    shutil.rmtree(work / "sheet", ignore_errors=True)
    print(f"saved reel.mp4, cover.png, cover.jpg, sheet.jpg, words.txt, kit-report.md in {out}")
    sys.exit(0 if res["verdict"] == "PASS" else 1)


if __name__ == "__main__":
    main()
