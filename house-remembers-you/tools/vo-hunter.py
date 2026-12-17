# Re-voices the thing that hunts you as a small child that turns into a demon at the end of each line: Ellis's cloned
# child voice (see vo-kids.py), each line said once, softly and sing-song, raised to sound younger; that sweet little
# voice is kept untouched for most of the line, then its pitch and throat sink and it growls (see demon). Dry: no
# reverb, no repeats, no echo, and nothing left sounding between the words. Each finished clip must be
# understood word for word (checked with Whisper); a line that is not sinks less until it is.
# Raw takes are cached in <refdir>/raw_hunter so the sound can be reworked without regenerating.
# usage: python3 tools/vo-hunter.py <refdir with ref_ellis.wav> <outdir> [line,line]
import json, re, subprocess, sys, os, functools, numpy as np, soundfile as sf, torch, torchaudio as ta, pyworld as pw
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
REF, OUT = sys.argv[1:3]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
# line: (emotion, pacing, what it says). High emotion and low pacing make it unstable on purpose.
D = {
 'one': (0.55, 0.35, 'One.'), 'two': (0.6, 0.35, 'Two!'), 'three': (0.6, 0.35, 'Three.'), 'four': (0.55, 0.35, 'Four.'),
 'five': (0.4, 0.5, 'Five.'), 'six': (0.5, 0.3, 'Six...'), 'seven': (0.4, 0.3, 'Seven...'), 'eight': (0.55, 0.35, 'Eight.'),
 'nine': (0.5, 0.3, 'Nine...'), 'ten': (0.5, 0.35, 'Ten...'),
 'ready or not': (0.6, 0.3, 'Ready or not... here I come.'),
 'found you': (0.7, 0.3, 'Found you.'),
 'where are you': (0.55, 0.3, 'Where are you?'),
 'la la la la': (0.6, 0.3, 'La la la la...'),
 'hee hee': (0.7, 0.3, 'Hee hee hee.'),
}
NUM = 'one two three four five six seven eight nine ten'.split()
DIG = dict(zip('1 2 3 4 5 6 7 8 9 10'.split(), NUM))
fnv = lambda s: '%08x' % functools.reduce(lambda h, b: ((h ^ b) * 0x01000193) & 0xffffffff, s.encode(), 0x811c9dc5)
def words(s):
    s = re.sub(r'([a-z])\1{2,}', r'\1', s.lower())  # "youuu" -> "you"
    s = re.sub(r'\b(?:he+){2,}\b', lambda m: ' '.join('hee' for _ in re.findall('he+', m.group())), s)  # "hehehe" -> "hee hee hee"
    return [DIG.get(w, w) for w in re.sub(r'[^a-z0-9 ]', ' ', s.replace('-', ' ')).split()]
GIGGLE = {'hee', 'he', 'hehe', 'heehee', 'ha', 'haha', 'hahaha', 'hah'}
def has_in_order(need, heard, said):
    """the line's words, in order, once, and nothing the script did not say (giggles aside)"""
    if any(h not in said and h not in GIGGLE for h in heard): return False
    spoken = [h for h in heard if h not in GIGGLE and h != 'la']
    if len(spoken) > len([w for w in said if w not in GIGGLE and w != 'la']): return False  # said once: no repeats
    it = iter(heard); return all(any(w == h for h in it) for w in need)
SR = 24000
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).copy()
SLOW = 0.78  # played 22% slower: about four semitones deeper and draggier, with no processing artefacts
def creepy(raw, out):
    trim = 'silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'aresample={SR},asetrate={SR}*{SLOW},aresample={SR},highpass=f=80,lowpass=f=7500,{trim},loudnorm=I=-17:TP=-1.5',
                    '-ac', '1', '-ar', str(SR), '-b:a', '56k', out], check=True)
# how far each line winds down, furthest first: the playback speed it ends at (1 = not at all)
LEVELS = [0.4, 0.47, 0.55, 0.62, 0.7, 0.8, 1.0, 1.22]
START, HOLD = 1.22, 0.65  # a small child's voice (raised, quick), held untouched for the first 65%,
                                      # then only the end turns: it sinks into a deep, growling demon voice (see demon)
GATE = -34  # below this (dB under the loudest moment) is breath and hiss between words
SOFT = {'four': -40, 'five': -40}  # lines starting on a soft f, which a -34 gate would eat
GATE_NOW = GATE
ONE_WORD = False
STARTS = {}  # lines sped up further (higher and quicker)
YOUNGER = {'where are you': 1.12, 'la la la la': 1.1}  # lines made younger at the same pace: pitch and throat raised, timing untouched
YOUNG_NOW = 1.0
# creepier lines: drawn out (same pitch, slower) and the demon takes over earlier
CREEP = {'la la la la': (1.0, 0.7), 'found you': (0.8, 0.32)}  # (tempo, where the turn starts)
# lines whose demon is heavier than the rest: deeper, a bigger growl under it, harsher rattle, grit and ring
FIERCE = {'found you': dict(formant=0.3, sub=1.3, big=0.4, rattle=0.6, grit=3.2, bend=4.0, ring=0.55, drift=1.2)}
DEEPER = {'found you': [0.3, 0.35]}  # and it may sink further than the usual levels
FIERCE_NOW = {}
TEMPO_NOW, HOLD_NOW = 1.0, None
# lines that are a real recording rather than a voiced take: a real child's laugh sounds like one, a voiced giggle does not
REAL = {'hee hee': 'laugh_616088.mp3',  # "Child's laugh 1" by medyk3D, freesound 616088, CC0
        'la la la la': 'song_179651.wav'}  # "Sad soft song girl" by AlucardsBride, freesound 179651, CC0: its first 4.9 s
def gate(y, floor_db=GATE, fr=SR // 200):
    """silence what is between the words (breath, hiss) so nothing swirls there"""
    e = np.array([np.sqrt((y[i:i + fr] ** 2).mean()) + 1e-9 for i in range(0, len(y), fr)])
    db = 20 * np.log10(e / e.max()); g = np.clip((db - floor_db) / 6, 0, 1)  # soft knee over 6 dB
    g = np.convolve(g, np.ones(4) / 4, mode='same')  # 20 ms smoothing so the gate never clicks
    return y * np.interp(np.arange(len(y)), np.arange(len(g)) * fr + fr / 2, g)
def demon(x, r0, r1, hold=HOLD, drag=0.3, formant=0.22, sub=0.7, rattle=0.45, grit=1.8, bend=3.0, morph=0.1, ring=0.4, drift=0.8, big=0.0):
    """the child's voice, untouched, until the sink: then no slowing tape but a demon. The pitch and the throat (formants)
    sink together, it drags a little, a second voice an octave under it rises, and it rattles and roughens. It is warped,
    too: its pitch bends unevenly up and down, its throat keeps changing shape, the low voice drifts out of tune with it,
    and a metallic ring runs through it."""
    d = min(1.0, max(0.0, (1 - max(r1, 0.4) / r0) / (1 - 0.4 / 1.12)))  # (deeper than 0.4 deepens the pitch, the rest stays full)  # a lighter sink is a lighter demon too
    formant, sub, rattle, grit = formant * d, sub * d, rattle * d, 1e-3 + grit * d
    bend, morph, ring, drift = bend * d, morph * d, ring * d, drift * d
    n = int(len(x) / r0); c = np.interp(np.arange(n) * r0, np.arange(len(x)), x)  # the child's voice, exactly as before
    c = gate(c, GATE_NOW)
    if HOLD_NOW: hold = HOLD_NOW
    xd = c.astype(np.float64); fp = 5.0
    f0, t = pw.harvest(xd, SR, frame_period=fp, f0_floor=70, f0_ceil=1000)
    sp = pw.cheaptrick(xd, f0, t, SR); ap = pw.d4c(xd, f0, t, SR)
    N = len(f0); b = int(hold * N)
    # frames after the hold are stretched a little (it drags), but the pitch is what sinks
    idx = list(range(b)); p = float(b)
    while p < N - 1:
        u = (p - b) / max(1, N - 1 - b); idx.append(p); p += 1 / (1 + drag * u)
    idx = np.array(idx); M = len(idx); i0 = np.floor(idx).astype(int); fr_ = (idx - i0)[:, None]; i1 = np.minimum(i0 + 1, N - 1)
    u = np.clip((np.arange(M) - b) / max(1, M - 1 - b), 0, 1)
    F0 = np.where((f0[i0] > 0) & (f0[i1] > 0), f0[i0] * (1 - fr_[:, 0]) + f0[i1] * fr_[:, 0], f0[np.rint(idx).astype(int)])
    SP = np.exp(np.log(sp[i0] + 1e-12) * (1 - fr_) + np.log(sp[i1] + 1e-12) * fr_); AP = ap[i0] * (1 - fr_) + ap[i1] * fr_
    k = r1 / r0; F0 = F0 * (1 + (k - 1) * u)  # pitch sinks to the old wind-down's depth
    rng = np.random.default_rng(len(x))  # the same warp each time a clip is made
    def wander():  # an uneven drift, a new turn about every 40 ms, smoothed, in -1..1
        k_ = rng.standard_normal(M // 8 + 3); w_ = np.interp(np.arange(M) / 8, np.arange(len(k_)), k_)
        w_ = np.convolve(w_, np.hanning(9) / np.hanning(9).sum(), mode='same'); return w_ / (np.abs(w_).max() + 1e-9)
    n1, n2, n3 = wander(), wander(), wander()
    F0 = F0 * 2 ** (bend * u * n1 / 12)  # the pitch bends, unevenly, up to a few semitones
    bins = np.arange(SP.shape[1])
    for j in range(M):  # formants slide down too: a bigger, deeper throat, not just a slower tape
        w = 1 - formant * u[j] + morph * u[j] * n2[j]  # and the throat keeps changing shape
        if w != 1: SP[j] = np.interp(bins / w, bins, SP[j], right=SP[j][-1] * 1e-3)
    SP = np.ascontiguousarray(SP); AP = np.ascontiguousarray(AP); F0 = np.ascontiguousarray(F0)
    main = pw.synthesize(F0, SP, AP, SR, fp)
    SPl = SP
    if big:  # the voice under it has a far bigger throat: something large saying the words with her
        SPl = SP.copy()
        for j in range(M):
            if u[j] > 0: SPl[j] = np.interp(bins / (1 - big * u[j]), bins, SP[j], right=SP[j][-1] * 1e-3)
        SPl = np.ascontiguousarray(SPl)
    low = pw.synthesize(np.ascontiguousarray(F0 * 0.5 * 2 ** (drift * u * n3 / 12)), SPl, AP, SR, fp)  # a second voice an octave under it, drifting out of tune
    L = min(len(main), len(low)); main, low = main[:L], low[:L]
    us = np.interp(np.arange(L), np.arange(M) * fp / 1000 * SR, u)
    tail = main + sub * us * low
    tt = np.arange(L) / SR; tail *= 1 - rattle * us * (0.5 + 0.5 * np.sin(2 * np.pi * 31 * tt))  # a rattle in the throat
    tail = tail * (1 - ring * us) + 1.4 * ring * us * tail * np.sin(2 * np.pi * 57 * tt)  # a metallic, inhuman ring
    tail = (1 - us) * tail + us * np.tanh(grit * tail / (np.abs(tail).max() + 1e-9)) * (np.abs(tail).max() / np.tanh(grit))  # roughened
    # the child part is the untouched voice; cross over to the demon just as the sink begins
    cut = int(b * fp / 1000 * SR); xf = int(0.04 * SR); cut = min(cut, len(c) - 1)
    out = tail.copy()
    a = max(0, cut - xf); out[:a] = c[:a]
    ramp = np.linspace(0, 1, cut - a); out[a:cut] = c[a:cut] * (1 - ramp) + tail[a:cut] * ramp
    return gate(out).astype(np.float32)
# lines sung as a song: built from the take's own syllables, each held and tuned to its note. The tune is an
# original slow lullaby in a minor key: (semitones above the low note, beats); the last, long note is the one that turns
SONG = {}  # e.g. 'la la la la': ([(7, 1), (5, 1), (3, 1), (5, 1), (7, 2), (3, 1), (2, 1), (0, 3)], 0.3), now a real recording
SONG_NOW = None
def syllables(x, n, fp):
    """WORLD analysis of x, and where its n syllables split: at the deepest dip near each even beat"""
    xd = x.astype(np.float64); f0, t = pw.harvest(xd, SR, frame_period=fp, f0_floor=120, f0_ceil=1000)
    sp = pw.cheaptrick(xd, f0, t, SR); ap = pw.d4c(xd, f0, t, SR); N = len(f0)
    fr = int(fp / 1000 * SR); xp = np.pad(x, (0, (N + 1) * fr))  # (the last frame can run past the end)
    e = np.array([np.sqrt((xp[i * fr:(i + 1) * fr] ** 2).mean()) + 1e-9 for i in range(N)])
    env = np.convolve(20 * np.log10(e / e.max()), np.hanning(15) / np.hanning(15).sum(), mode='same')
    loud = np.where(env > -20)[0]; lo, hi = loud[0], loud[-1]
    syl = (hi - lo) / n; pick = []
    for k in range(1, n):
        c = lo + k * syl; w = np.arange(max(lo + 1, int(c - 0.4 * syl)), min(hi, int(c + 0.4 * syl)))
        if len(w) == 0: return None
        pick.append(int(w[np.argmin(env[w])]))
    return f0, sp, ap, env, [lo] + sorted(pick) + [hi + 1]
def song(x, score, beat, fp=5.0):
    """sing the score with the take's own "la"s, in turn: each keeps its l, then its vowel is held for the note's
    length, tuned to the note, with a little vibrato that grows as it is held, and eased off at the end"""
    a = syllables(x, 4, fp)
    if not a: return x  # could not find the syllables: leave it as spoken
    f0, sp, ap, env, cuts = a
    v = f0 > 0; low = np.median(f0[v]) * 2 ** (-3 / 12)  # the low note sits a little under the voice's own pitch
    F, S, A = [], [], []
    for i, (semi, beats) in enumerate(score):
        k = i % 4; s0, s1 = cuts[k], cuts[k + 1]
        vo = np.where(v[s0:s1] & (env[s0:s1] > -25))[0]
        if len(vo) < 8: vo = np.arange(s1 - s0)
        s0, s1 = s0 + vo[0], s0 + vo[-1] + 1
        n = int(beats * beat * 1000 / fp); on = min(10, (s1 - s0) // 3)  # 50 ms of the l, as it was said
        idx = np.concatenate([np.arange(s0, s0 + on), np.linspace(s0 + on, s1 - 1, max(1, n - on))])
        i0 = np.floor(idx).astype(int); fr_ = (idx - i0)[:, None]; i1 = np.minimum(i0 + 1, s1 - 1)
        sp_ = np.exp(np.log(sp[i0] + 1e-12) * (1 - fr_) + np.log(sp[i1] + 1e-12) * fr_); ap_ = ap[i0] * (1 - fr_) + ap[i1] * fr_
        tt = np.arange(len(idx)) * fp / 1000
        f = low * 2 ** (semi / 12) * 2 ** (0.3 * np.clip(tt / 0.25 - 0.4, 0, 1) * np.sin(2 * np.pi * 5.5 * tt) / 12)
        g = np.ones(len(idx)); rel = max(1, len(idx) // 5); g[-rel:] = np.linspace(1, 0.15, rel) ** 2  # eased off
        F.append(f); S.append(sp_ * g[:, None]); A.append(ap_)
    F = np.concatenate(F); S = np.concatenate(S); A = np.concatenate(A)
    lg = np.log(F); F = np.exp(np.convolve(np.pad(lg, 4, mode='edge'), np.ones(9) / 9, mode='valid'))  # 45 ms glides between notes
    y = pw.synthesize(np.ascontiguousarray(F), np.ascontiguousarray(S), np.ascontiguousarray(A), SR, fp)
    return y.astype(np.float32)
# lines warped slightly all the way through instead of sinking at the end
WARP = {'la la la la': (1.0, False), 'ready or not': (3.0, True)}  # (how much, only after the line's pause)
WARP_NOW = None
def warped(x, amt=1.0, after_pause=False, fp=5.0):
    """the whole line slightly wrong: its pitch drifts unevenly off key, the throat wavers, and a faint shadow
    a little under it drifts out of tune with it. Nothing sinks, nothing echoes. With after_pause, the voice before the
    line's longest pause is left as it is and the warp creeps in after it ("Ready or not... here I come")."""
    xd = x.astype(np.float64); f0, t = pw.harvest(xd, SR, frame_period=fp, f0_floor=100, f0_ceil=1000)
    sp = pw.cheaptrick(xd, f0, t, SR); ap = pw.d4c(xd, f0, t, SR); N = len(f0)
    rng = np.random.default_rng(len(x))
    def wander(step, frm=0):  # an uneven drift, a new turn every step frames, smoothed, -1..1 over the warped part
        k = rng.standard_normal(N // step + 3); w = np.interp(np.arange(N) / step, np.arange(len(k)), k)
        w = np.convolve(w, np.hanning(step + 1) / np.hanning(step + 1).sum(), mode='same'); return w / (np.abs(w[frm:]).max() + 1e-9)
    b = 0
    if after_pause:
        fr = int(fp / 1000 * SR); xp = np.pad(x, (0, (N + 1) * fr))
        e = np.array([np.sqrt((xp[i * fr:(i + 1) * fr] ** 2).mean()) + 1e-9 for i in range(N)]); db = 20 * np.log10(e / e.max())
        loud = np.where(db > -25)[0]; q = (db < -30)[loud[0]:loud[-1]]; best, run = (0, 0), 0
        for i, qq in enumerate(q):
            run = run + 1 if qq else 0
            if run > best[0]: best = (run, loud[0] + i)
        b = best[1]  # the end of the longest pause
    u = np.clip((np.arange(N) - b) / 30, 0, 1)  # creeping in over 150 ms
    q = 1 if amt <= 1.5 else 0.6  # a stronger warp also turns faster
    n1, n2, n3 = wander(int(50 * q), b), wander(int(40 * q), b), wander(int(60 * q), b)  # turns about every 200-300 ms (or faster)
    F = f0 * 2 ** (0.6 * amt * u * n1 / 12)  # off key by up to about half a semitone, unevenly
    bins = np.arange(sp.shape[1]); S = sp.copy()
    for j in range(N):  # the throat wavers a few percent
        w = 1 + 0.05 * amt * u[j] * n2[j]; S[j] = np.interp(bins / w, bins, sp[j], right=sp[j][-1] * 1e-3)
    S = np.ascontiguousarray(S)
    main = pw.synthesize(np.ascontiguousarray(F), S, ap, SR, fp)
    shadow = pw.synthesize(np.ascontiguousarray(F * 2 ** ((-5 + 0.8 * n3) / 12)), S, ap, SR, fp)  # a fourth under, drifting
    L = min(len(main), len(shadow), len(x)); us = np.interp(np.arange(L), np.arange(N) * fp / 1000 * SR, u)
    y = main[:L] + min(0.4, 0.18 * amt) * us * shadow[:L]  # (the shadow never louder than this, or it would read as an echo)
    if b:  # before the pause, the voice exactly as it was
        cut = int(b * fp / 1000 * SR); xf = int(0.04 * SR); a = max(0, cut - xf); y[:a] = x[:a]
        ramp = np.linspace(0, 1, cut - a); y[a:cut] = x[a:cut] * (1 - ramp) + y[a:cut] * ramp
    return gate(y.astype(np.float32))
DENOISE = 'afftdn=nr=12:nf=-42:tn=1'  # the takes carry a steady hiss under the voice; take it out first
def envelope_db(y, fr=SR // 100):
    e = np.array([np.sqrt((y[i:i + fr] ** 2).mean()) + 1e-9 for i in range(0, max(1, len(y) - fr), fr)])
    return 20 * np.log10(e / e.max())
def wind_down(raw, out, level, cut=True, r0=None):
    young = f',rubberband=pitch={YOUNG_NOW}:tempo={TEMPO_NOW}:formant=shifted:pitchq=quality' if (YOUNG_NOW, TEMPO_NOW) != (1.0, 1.0) else ''
    clean = out + '.c.wav'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'aresample={SR},{DENOISE},adeclick=w=20:o=75{young}', clean], check=True)  # the model's takes also carry small clicks
    end = speech_end(clean, cut) if cut else None  # cut off any breathy hiss the model left after the words
    x = load(clean); os.remove(clean)
    if end:
        db = envelope_db(x); k = int(end * 100)
        while k < len(db) and db[k] > -20: k += 1  # never cut while the voice is still sounding
        x = x[:int(k / 100 * SR)]
    db = envelope_db(x); loud = np.where(db > -28)[0]  # the demon is laid over the voice alone, not the silence around it
    runs = np.split(loud, np.where(np.diff(loud) > 30)[0] + 1)  # loud stretches split at gaps of 0.3 s or more
    if ONE_WORD: runs = [r for r in runs if db[r].max() == db[loud].max()]  # a lone number is only the word: no breath or blip before it, so it lands on the beat
    while len(runs) > 1 and runs[0][-1] - runs[0][0] < 20: runs = runs[1:]  # a short blip (or breath) before a long gap is not a word
    loud = np.concatenate(runs)
    x = x[max(0, int((loud[0] / 100 - 0.03) * SR)):int((loud[-1] / 100 + 0.12) * SR)]
    if SONG_NOW: x = song(x, *SONG_NOW)
    if WARP_NOW:  # the child's voice raised as usual, then warped instead of sunk
        r0 = r0 or START; y = warped(np.interp(np.arange(int(len(x) / r0)) * r0, np.arange(len(x)), x).astype(np.float32), *WARP_NOW)
    else: y = demon(x, r0 or START, level, **FIERCE_NOW)
    db = envelope_db(y); loud = np.where(db > -38)[0]; onset = np.argmax(db > -24)  # then trim tight to the voice:
    s0 = onset
    while s0 > 0 and db[s0 - 1] > -38: s0 -= 1  # keep a soft consonant running into the voice (the f of five), but not a click apart from it
    start = max(0, int((max(0, s0 - 1) / 100) * SR))
    y = y[start:int((loud[-1] / 100 + 0.06) * SR)]
    f_in, f_out = int(0.015 * SR), min(int(0.05 * SR), len(y) // 2)  # (a broken take can be tiny)
    y = y.copy(); y[:f_in] *= np.linspace(0, 1, f_in); y[-f_out:] *= np.linspace(1, 0, f_out) ** 2
    y = y / (np.abs(y).max() + 1e-9) * 0.9
    tmp = out + '.wav'; sf.write(tmp, y.astype(np.float32), SR)
    filt = tmp + '.f.wav'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', 'highpass=f=45,lowpass=f=8000', filt], check=True)
    meter = subprocess.run(['ffmpeg', '-i', filt, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    lufs = float([l for l in meter.split('\n') if l.strip().startswith('I:')][-1].split()[1])
    # every clip equally loud (a plain gain, so nothing pumps), with a limiter only for peaks
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', filt, '-af', f'volume={-16 - lufs:.2f}dB,alimiter=limit=0.85:attack=2:release=40',
                    '-ac', '1', '-ar', str(SR), '-b:a', '64k', out], check=True)
    os.remove(tmp); os.remove(filt)
def heard_in(f): return ' '.join(s.text for s in asr.transcribe(f, language='en')[0]).strip()
def speech_end(f, quiet_db=-27):
    """where the speech in f really ends: at the first real silence after its last word begins (the model sometimes
    leaves a breathy hiss trailing after a gap, which sounds like an echo), or where what follows the last word is
    only quiet breath. A drawn-out word keeps its full length. None if it runs to the end."""
    ws = [w for seg in asr.transcribe(f, language='en', word_timestamps=True)[0] for w in seg.words]
    if not ws: return None
    x = load(f); fr = SR // 100; e = np.array([np.sqrt((x[i:i + fr] ** 2).mean()) + 1e-9 for i in range(0, len(x) - fr, fr)])
    db = 20 * np.log10(e / e.max()); quiet = db < quiet_db
    i = int(ws[-1].start * 100); i += int(np.argmax(db[i:max(i + 1, int(ws[-1].end * 100))]))  # from the word's loudest point (its timing can start on a blip before it)
    while i < len(db) - 35 and not quiet[i:i + 35].all(): i += 1  # 0.35 s of silence (a stop like the t in "eight" is shorter)
    end = i / 100 + 0.08 if i < len(db) - 35 else len(x) / SR
    j = int((ws[-1].end + 0.35) * 100)
    if j < len(db) - 30 and db[j:].max() < -16 and j / 100 < end: end = j / 100
    return None if end >= len(x) / SR - 0.02 else end
def load_f(f, af): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', af, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).copy()
m = ChatterboxTTS.from_pretrained(device='cpu'); asr = WhisperModel('small.en', device='cpu', compute_type='int8')
log = json.load(open(f'{OUT}/hunter.json')) if os.path.exists(f'{OUT}/hunter.json') else {}
RAW = os.path.join(REF, 'raw_hunter'); os.makedirs(RAW, exist_ok=True)
for text, (ex, cfg, say) in D.items():
    GATE_NOW = SOFT.get(text, GATE)
    if ONLY and text not in ONLY: continue
    ONE_WORD = text in NUM; YOUNG_NOW = YOUNGER.get(text, 1.0); TEMPO_NOW, HOLD_NOW = CREEP.get(text, (1.0, None)); SONG_NOW = SONG.get(text); WARP_NOW = WARP.get(text); FIERCE_NOW = FIERCE.get(text, {})
    if text in REAL:  # the real child laughing, untouched, then the demon takes the end of it
        h = fnv('H:' + text); dst = f'{OUT}/{h}.mp3'; wind_down(f'{REF}/{REAL[text]}', dst, LEVELS[0], False, 1.0)
        log[h] = {'who': 'Hunter', 'text': text, 'source': REAL[text], 'starts_at': 1.0, **({'warped': WARP_NOW} if WARP_NOW else {'winds_down_to': LEVELS[0]})}
        print(h, text, '| real recording', REAL[text], 'warped' if WARP_NOW else f'winds down to {LEVELS[0]}', flush=True); continue
    h = fnv('H:' + text); need = words(text); raw = f'{RAW}/{h}.wav'; dst = f'{OUT}/{h}.mp3'
    if os.path.exists(raw) and h in log and log[h].get('said') == say and log[h].get('emotion') == ex:
        creepy(raw, dst); best = (raw, heard_in(dst), log[h]['seed'], log[h]['seconds'])
    else:
        best = None
        for seed in (3, 7, 11, 23, 42, 99, 5, 13, 17, 31, 64, 77):
            torch.manual_seed(seed)
            w = m.generate(say, audio_prompt_path=f'{REF}/ref_ellis.wav', exaggeration=ex, cfg_weight=cfg, temperature=0.8)
            tmp = f'{RAW}/{h}_{seed}.wav'; ta.save(tmp, w, m.sr); wind_down(tmp, dst, 0.55)  # judge each take as it will finally sound
            heard = heard_in(dst); dur = w.shape[-1] / m.sr
            ok = has_in_order(need, words(heard), words(say))
            if ok and dur < (2.0 if text in NUM else 5.0): best = (tmp, heard, seed, dur); break  # a number must not run into the next
            if not best and ok: best = (tmp, heard, seed, dur)
        if not best: best = (tmp, heard, seed, dur); print('!! no take had all the words:', text, '->', heard)
        os.replace(best[0], raw); best = (raw,) + best[1:]; creepy(raw, dst)
        for f in os.listdir(RAW):
            if f.startswith(h + '_'): os.remove(f'{RAW}/{f}')
    for cut, r0, level in [(c, r, l) for c in (-27, -33, None) for r in dict.fromkeys((STARTS.get(text, START), START, 1.12, 1.0)) for l in DEEPER.get(text, []) + LEVELS if l <= r]:  # wound down as far as it can be while every word is
        wind_down(best[0], dst, level, cut, r0); heard = heard_in(dst)        # understood; uncut only if the hiss cut clips a word
        if ok := has_in_order(need, words(heard), words(say)): break
    if not ok: print('!! not understood even plain:', text, '->', heard)
    best = (best[0], heard) + best[2:]
    log[h] = {'who': 'Hunter', 'text': text, 'said': say, 'emotion': ex, 'heard': best[1], 'seed': best[2], 'seconds': round(best[3], 2), 'starts_at': r0, **({'warped': WARP_NOW[0]} if WARP_NOW else {'winds_down_to': level}), 'hiss_cut': cut}
    print(h, text, '|', say, '->', best[1], 'starts at', r0, 'warped' if WARP_NOW else f'winds down to {level}', flush=True)
json.dump(log, open(f'{OUT}/hunter.json', 'w'), indent=1)
