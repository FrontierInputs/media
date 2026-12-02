"""Sound helpers for the Reel kit: load a sample, tune it, place it on a timeline, master the mix."""
import subprocess, pathlib, re, fractions
import numpy as np
from scipy import signal

SR = 44100
SRC = pathlib.Path(__file__).resolve().parent / "src"
_cache = {}
USED = set()

def load(name, trim=True, norm=True):
    key = (name, trim, norm)
    if key in _cache: return _cache[key]
    path = SRC / name
    if not path.exists(): path = path.with_suffix(".flac")     # the kit ships its samples trimmed, as FLAC
    USED.add(name)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    pk = np.abs(x).max()
    if trim and pk > 0:
        idx = np.argmax(np.abs(x).max(axis=1) > 0.03 * pk)
        x = x[max(0, idx - int(0.003 * SR)):]
    if norm and pk > 0: x = x / pk
    _cache[key] = x
    return x

def f0(name):
    """Fundamental of a pitched sample, by autocorrelation on the steady part."""
    x = load(name).mean(axis=1)
    seg = x[int(0.08 * SR):int(0.08 * SR) + 32768]
    if len(seg) < 8192: seg = x[:32768]
    seg = seg - seg.mean(); seg = seg * np.hanning(len(seg))
    ac = signal.fftconvolve(seg, seg[::-1], mode="full")[len(seg) - 1:]
    lo, hi = int(SR / 2200), int(SR / 28)
    k = lo + np.argmax(ac[lo:hi])
    # refine with parabolic interpolation
    a, b, c = ac[k - 1], ac[k], ac[k + 1]; k = k + 0.5 * (a - c) / (a - 2 * b + c)
    return SR / k

def midi_of(freq): return 69 + 12 * np.log2(freq / 440.0)
NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
def name_of(m): r = int(round(m)); return f"{NAMES[r % 12]}{r // 12 - 1}"

def tune(x, semis):
    if abs(semis) < 1e-4: return x
    ratio = fractions.Fraction(2 ** (semis / 12)).limit_denominator(240)
    return signal.resample_poly(x, ratio.denominator, ratio.numerator, axis=0)

def fade(x, dur, release=0.08, attack=0.0):
    n = min(len(x), int(dur * SR)); y = x[:n].copy()
    r = min(n, int(release * SR))
    if r > 1: y[-r:] *= np.linspace(1, 0, r)[:, None] ** 2
    a = min(n, int(attack * SR))
    if a > 1: y[:a] *= np.linspace(0, 1, a)[:, None] ** 2
    return y

def db(g): return 10 ** (g / 20)

class Mix:
    def __init__(self, seconds):
        self.n = int(seconds * SR); self.dry = np.zeros((self.n, 2)); self.send = np.zeros((self.n, 2))
    def add(self, x, t, gain_db=0.0, pan=0.0, wet_db=None):
        i = int(round(t * SR))
        if i < 0: x = x[-i:]; i = 0
        if i >= self.n: return
        x = x[:self.n - i]
        l, r = np.cos((pan + 1) * np.pi / 4) * np.sqrt(2), np.sin((pan + 1) * np.pi / 4) * np.sqrt(2)
        y = x * db(gain_db) * np.array([l, r])
        self.dry[i:i + len(y)] += y
        if wet_db is not None: self.send[i:i + len(y)] += y * db(wet_db)
    def render(self, wet_gain_db=0.0):
        rng = np.random.default_rng(7)
        n = int(1.5 * SR); t = np.arange(n) / SR
        ir = rng.standard_normal((n, 2)) * np.exp(-t / 0.28)[:, None]
        sos = signal.butter(2, [350, 5500], btype="band", fs=SR, output="sos")
        ir = signal.sosfilt(sos, ir, axis=0); ir[:int(0.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(axis=0)).max()
        wet = np.stack([signal.fftconvolve(self.send[:, c], ir[:, c])[:self.n] for c in range(2)], axis=1)
        return self.dry + wet * db(wet_gain_db)

def limit(x, ceiling_db=-1.5, look=0.004, release=0.09):
    thr = db(ceiling_db); env = np.abs(x).max(axis=1)
    w = int(look * SR) | 1
    from scipy.ndimage import maximum_filter1d
    env = maximum_filter1d(env, size=2 * w + 1)
    gr = np.minimum(1.0, thr / np.maximum(env, 1e-9))
    # instant attack (already looked ahead), smooth release
    a = np.exp(-1 / (release * SR)); out = np.empty_like(gr); g = 1.0
    for i in range(len(gr)):
        g = gr[i] if gr[i] < g else a * g + (1 - a) * gr[i]
        out[i] = g
    return x * out[:, None]

def write_wav(path, x):
    from scipy.io import wavfile
    wavfile.write(str(path), SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))

def loudness(path):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    tail = out[out.rfind("Summary:"):]
    I = float(re.search(r"I:\s+(-?[\d.]+) LUFS", tail).group(1)); LRA = float(re.search(r"LRA:\s+(-?[\d.]+) LU", tail).group(1)); TP = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", tail).group(1))
    return I, LRA, TP

def master(x, path, target=-16.0, ceiling=-1.5):
    sos = signal.butter(2, 40, btype="high", fs=SR, output="sos"); x = signal.sosfilt(sos, x, axis=0)
    # a phone speaker plays almost nothing below about 250 Hz: ease the lows, lift what sits above
    lo = signal.sosfilt(signal.butter(1, 160, btype="low", fs=SR, output="sos"), x, axis=0); x = x - 0.35 * lo
    hi = signal.sosfilt(signal.butter(1, 2600, btype="high", fs=SR, output="sos"), x, axis=0); x = x + 0.8 * hi
    x = x / max(1e-9, np.abs(x).max()) * 0.5
    for _ in range(4):
        write_wav(path, x); I, LRA, TP = loudness(path)
        g = target - I
        if abs(g) < 0.15 and TP <= ceiling + 0.2: break
        x = limit(x * db(g), ceiling - 0.3)
    write_wav(path, x)
    return loudness(path)
