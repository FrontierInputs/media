# Frontier Inputs Reel kit 0.3.2

You do not write animation or sound code. You write one storyboard file and run one command.

    python3 kit/make_reel.py storyboard.json OUT --look    # 3 seconds: checks the storyboard, saves OUT/sheet.jpg
    python3 kit/make_reel.py storyboard.json OUT           # 1 minute: the finished Reel

Give the full build a ten-minute timeout. If it is cut off, run it again: it carries on from the scenes already drawn.

- Exit 0: PASS. OUT holds reel.mp4, cover.png, cover.jpg, sheet.jpg, words.txt and kit-report.md.
- Exit 2: the storyboard has a problem. Each one is listed in plain words. Fix it and run again.
- Exit 1: the finished Reel failed a check. The FAIL lines say which.
- Exit 3: this machine cannot run the kit. Say so and stop.

Open sheet.jpg once, after `--look`: it shows frame one, the cover moment and every scene settled.
Read no other frames, and do not open engine.js or the scripts. kit-report.md already holds the
second each scene settles, the cover moment in milliseconds and the check results.

The kit does the look, type sizes, safe area, motion, scene changes, the bottom route line with its
progress stop, the sound, the loudness, the cover and the check. Do none of these yourself.

## Storyboard

    { "title": "...", "series": "Follow the money", "sound": "auto", "scenes": [ 5 to 8 scenes ] }

A scene: `{ "id", "beats", "ground", "words": [...], "picture": {...}, "source": "..." }`

- `beats`: 4 to 14, whole or half. A beat is 0.6 seconds. Allow a beat for every two words shown.
- `ground`: `main` (orange) for the hook and the take, `ink` for the turn, `paper` for the rest.
- `source`: the small source line. Give one whenever the scene shows a figure.
- `sound`: leave `auto`, or name `mallets` or `keys`.

### words: blocks from top to bottom. `at` is the beat a block lands (0 if left out).

| kind | field | use |
|---|---|---|
| `hook` | `lines` | The opening line and the take, in the largest type. In scene one give it no `at`. |
| `hookpill` | `text` | A figure inside the hook, in a pill. |
| `second` | `lines` | The second beat under a hook, or a follow-on line. |
| `statement` | `lines` | The scene's one statement. |
| `support` | `lines` | A smaller line under a statement or a figure. |
| `figure` | `text`, `tone` | A number in a big pill. `tone` 2 is the other side's colour. |
| `label` | `text` | A small tag in capitals: Our read, Reported. |

Break lines by hand, two to four words a line. Use ’ for apostrophes. To swap one statement for the
next inside a scene, give the first blocks `"out": N` and the next block `"restart": true, "at": N`.

### picture: optional, one a scene. Use one or two kinds across a Reel.

- `race`: lanes drawn to scale from one zero line.
  `{"type":"race","max":10,"lanes":[{"at":1.5,"label":"A year ago","value":6,"valueLabel":"at least 6x","color":"neutral"},{"at":3.5,"label":"Now","value":10,"valueLabel":"10x"}],"result":{"at":5.5,"lines":["Up two-thirds in a year"]}}`
  `color`: `lane` (the story's line), `lane2` (the other side), `neutral` (context). `"landed": true`
  draws a lane already in place. `"ghostTo": 10` draws the open track out to another lane's value.
- `stops`: one line travels through 1 to 3 named stops.
  `{"type":"stops","stops":[{"at":1.5,"label":"Q2 2026","pill":"$25 billion a year"}]}`
- `feeds`: 1 to 3 named lines join the main line. `{"type":"feeds","lines":[{"at":1,"label":"OpenAI"}]}`
- `split`: one bar and the share of it that moves away.
  `{"type":"split","at":2,"splitAt":5,"total":{"label":"2027 Nvidia plan","valueLabel":"at least $4.2B","color":"lane2"},"stay":{"label":"Stays with Nvidia"},"moved":{"share":0.5,"label":"Moves to Chinese chips","pill":"Up to $2.1B"}}`
- `fill`: a field of equal units fills one by one.
  `{"type":"fill","count":92,"cols":23,"at":1.5,"dur":4,"label":"92 days, July to September","result":{"at":6.5,"lines":["$192.6B+ in three months"]}}`
- `flow`: units pass a gate, one a beat. `{"type":"flow","every":1,"label":"Racks leaving the line"}`
- No picture: the bottom route line carries the scene. Right for hooks, takes and plain statements.

## What the kit cannot check for you

- Every figure, name and source line is the pack's, character for character.
- A lane's `value` is the real number and `valueLabel` is how it reads. Never bend a value to improve a bar.
- One statement on screen at a time. About three words a second; the check fails above four.
- The hook is seven words or fewer and complete on frame one.
- Six scenes is typical: hook, setup, number, turn, take, close.

Worked examples: `samples/amazon-chips.json` (seven scenes) and `samples/pictures.json` (flow, fill, split).
