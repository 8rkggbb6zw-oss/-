# Builds the rain ambience from individual drops (stereo, seamless loops), with the original CC0/PD
# recordings mixed underneath for texture (hum and whine filtered out first, see the README note in sounds/CREDITS.md).
# usage: python3 tools/gen-rain.py <clean_rain_in.wav> <clean_rain_out.wav> <outdir>
# Each drop is a short impact (filtered noise burst) and, on water, the ringing of the small air bubble it traps
# (a rising sine "plip"): the two things that make rain sound like rain rather than hiss.
import sys, numpy as np, soundfile as sf
SR = 44100; DUR = 50; XF = 4  # seconds; crossfade to make the loop seamless
rng = np.random.default_rng(3)
N = (DUR + XF) * SR

def smooth_noise(n, hz, seed):
    r = np.random.default_rng(seed); k = max(2, int(n / SR * hz) + 2)
    pts = r.random(k); x = np.linspace(0, k - 1, n); i = np.floor(x).astype(int); f = x - i; f = f * f * (3 - 2 * f)
    return pts[i] * (1 - f) + pts[np.minimum(i + 1, k - 1)] * f

def biquad_bp(x, fc, q):
    # simple RBJ bandpass on a short array
    w = 2 * np.pi * fc / SR; al = np.sin(w) / (2 * q); b0, b2 = al, -al; a0, a1, a2 = 1 + al, -2 * np.cos(w), 1 - al
    y = np.zeros_like(x); x1 = x2 = y1 = y2 = 0.0
    for n in range(len(x)):
        v = (b0 * x[n] + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2, x1 = x1, x[n]; y2, y1 = y1, v; y[n] = v
    return y

# a bank of pre-made drop sounds to scatter (fast): impacts at several brightnesses, and bubble plips
def impacts(count, lo, hi, tau_lo, tau_hi, q):
    out = []
    for _ in range(count):
        L = int(SR * 0.02); t = np.arange(L) / SR; tau = rng.uniform(tau_lo, tau_hi)
        x = rng.standard_normal(L) * np.exp(-t / tau)
        y = biquad_bp(x, rng.uniform(lo, hi), q); out.append(y / (np.abs(y).max() + 1e-9))
    return out
def plips(count, f_lo, f_hi):
    out = []
    for _ in range(count):
        L = int(SR * 0.06); t = np.arange(L) / SR; f0 = rng.uniform(f_lo, f_hi); tau = rng.uniform(0.006, 0.022)
        ph = 2 * np.pi * np.cumsum(f0 * (1 + 7 * t)) / SR  # the bubble's pitch rises as it shrinks
        y = np.sin(ph) * np.exp(-t / tau) * np.minimum(1, t / 0.0006); out.append(y)
    return out

def scatter(buf, bank, rate, amp, gust, pan_w=1.0, amp_sigma=0.6, pan_c=0.0, gust_amt=0.6):
    # Poisson drops; rate and loudness swell with the gusts
    n = int(rate * N / SR * 1.2); pos = np.sort(rng.integers(0, N - 3000, n))
    keep = rng.random(n) < (1 - gust_amt + gust_amt * gust[pos]) / 1.0
    for p in pos[keep]:
        s = bank[rng.integers(len(bank))]; a = amp * rng.lognormal(0, amp_sigma) * (0.6 + 0.4 * gust[p])
        pan = np.clip(pan_c + rng.uniform(-1, 1) * pan_w, -1, 1); itd = int(abs(pan) * 0.0006 * SR)
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        L = len(s); pl, pr = (p + itd, p) if pan > 0 else (p, p + itd)
        if pl + L < N: buf[pl:pl + L, 0] += s * gl * a
        if pr + L < N: buf[pr:pr + L, 1] += s * gr * a

def bed(lo, hi, amp, gust, seed):
    # dense distant rain: decorrelated filtered noise per ear, shaped by the gusts
    r = np.random.default_rng(seed); out = np.zeros((N, 2))
    for c in range(2):
        X = np.fft.rfft(r.standard_normal(N)); f = np.fft.rfftfreq(N, 1 / SR)
        shape = 1 / np.sqrt(np.maximum(f, 20) / 1000) * ((f > lo) & (f < hi)) * np.clip((hi - f) / (hi * 0.3), 0, 1)
        out[:, c] = np.fft.irfft(X * shape, N)
    out /= np.abs(out).max(); return out * amp * (0.55 + 0.45 * gust)[:, None]

def gurgle(amp, pan, seed):
    # water running out of a gutter: a fast run of bubble plips and a burbling band of noise
    b = np.zeros((N, 2)); r = np.random.default_rng(seed); pl = plips(40, 500, 1400)
    flow = 0.5 + 0.5 * smooth_noise(N, 0.4, seed)
    t = 0
    while t < N - 3000:
        s = pl[r.integers(len(pl))] * amp * r.uniform(0.3, 1) * flow[t]
        gl, gr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        b[t:t + len(s), 0] += s * gl; b[t:t + len(s), 1] += s * gr; t += int(SR * r.uniform(0.008, 0.05))
    return b

def loop(x):
    a = x[:DUR * SR].copy(); tail = x[DUR * SR:DUR * SR + XF * SR]; w = np.linspace(0, 1, XF * SR)[:, None]
    a[:XF * SR] = a[:XF * SR] * w + tail * (1 - w); return a

def under(path, gain):
    y, sr = sf.read(path); y = y if y.ndim == 1 else y.mean(1)
    if sr != SR: raise SystemExit('resample first')
    y = np.tile(y, int(np.ceil(N / len(y))))[:N]
    d = int(0.023 * SR); st = np.stack([y, np.roll(y, d)], 1)  # widen the mono recording
    return st / (np.abs(st).max() + 1e-9) * gain

gust = smooth_noise(N, 0.08, 1) * 0.7 + smooth_noise(N, 0.35, 2) * 0.3
OUT = sys.argv[3]

# outdoors: rain all around, on grass and leaves, into puddles, a gutter overflowing somewhere to the left
o = bed(300, 9000, 0.32, gust, 10)
scatter(o, impacts(60, 900, 6000, 0.0006, 0.003, 1.2), 900, 0.05, gust)            # on leaves and grass
scatter(o, plips(80, 1400, 4200), 55, 0.06, gust, amp_sigma=0.7)                     # into puddles
scatter(o, impacts(30, 400, 2500, 0.002, 0.008, 0.9), 7, 0.2, gust, amp_sigma=0.4)   # fat drops close by
o += gurgle(0.05, -0.7, 20)
o += under(sys.argv[2], 0.2)
o = loop(o); o *= 0.89 / np.abs(o).max(); sf.write(f'{OUT}/rain_out.wav', o, SR)

# indoors: drops ticking on the window glass in front of you, patter on the roof above, a trickle down the pane
i = bed(120, 2400, 0.17, gust, 30)                                                   # the roof, through the ceiling
scatter(i, impacts(40, 400, 1800, 0.001, 0.004, 1.0), 700, 0.035, gust)              # roof patter, muffled
scatter(i, impacts(60, 2600, 5200, 0.0004, 0.0022, 2.5), 70, 0.15, gust, pan_w=0.6)  # on the glass: bright ticks
scatter(i, plips(50, 2200, 4800), 9, 0.035, gust, pan_w=0.5)                         # running down the pane
scatter(i, impacts(20, 1500, 3500, 0.002, 0.006, 1.5), 3, 0.18, gust, pan_w=0.7, amp_sigma=0.3)  # a big drop on the sill
i += gurgle(0.025, 0.6, 40)
i += under(sys.argv[1], 0.16)
i = loop(i); i *= 0.89 / np.abs(i).max(); sf.write(f'{OUT}/rain_in.wav', i, SR)
print('ok')
