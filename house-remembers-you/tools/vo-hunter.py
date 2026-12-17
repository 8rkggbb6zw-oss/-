# Re-voices the thing that hunts you as a small child whose voice winds down like a dying tape: Ellis's cloned child
# voice (see vo-kids.py), each line said once, softly and sing-song, raised to sound younger; it holds that sweet
# little voice, then its speed and pitch sink late in the line, so it ends deep and wrong. One voice, dry: no
# stacked copies, no repeats, no echo. Each finished clip must be
# understood word for word (checked with Whisper); a line that is not sinks less until it is.
# Raw takes are cached in <refdir>/raw_hunter so the sound can be reworked without regenerating.
# usage: python3 tools/vo-hunter.py <refdir with ref_ellis.wav> <outdir> [line,line]
import json, re, subprocess, sys, os, functools, numpy as np, soundfile as sf, torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
REF, OUT = sys.argv[1:3]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
# line: (emotion, pacing, what it says). High emotion and low pacing make it unstable on purpose.
D = {
 'one': (0.55, 0.35, 'One.'), 'two': (0.6, 0.35, 'Two!'), 'three': (0.6, 0.35, 'Three.'), 'four': (0.55, 0.35, 'Four.'),
 'five': (0.55, 0.35, 'Five.'), 'six': (0.5, 0.3, 'Six...'), 'seven': (0.4, 0.3, 'Seven...'), 'eight': (0.55, 0.35, 'Eight.'),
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
START, HOLD, SHAPE = 1.22, 0.65, 1.0  # a small child's voice (raised, quick), held untouched for the first 65%,
                                      # then only the end winds down, deep and wobbling like a dying tape, kept loud so the sink is heard
WOW_HZ, WOW = 5.5, 0.14  # the warble of a tape motor giving out, growing as it slows
def varispeed(x, r0, r1, hold=HOLD, shape=SHAPE):
    """a tape running down: speed (and so pitch) follows how far through the words we are, so the child's voice at the
    start is kept as it is and the sink always reaches r1 by the end"""
    pos, out, us, L = 0.0, [], [], len(x) - 1
    while pos < L:
        u = max(0.0, (pos / L - hold) / (1 - hold)); r = (r0 + (r1 - r0) * u ** shape) * (1 + WOW * u * np.sin(2 * np.pi * WOW_HZ * pos / SR))
        out.append(pos); us.append(u); pos += max(r, 0.05)
    return np.interp(np.array(out), np.arange(len(x)), x) * (1 + TAIL * np.array(us))  # lift the fading tail
TAIL = 1.0  # up to +6 dB on the wound-down end
DENOISE = 'afftdn=nr=12:nf=-42:tn=1'  # the takes carry a steady hiss under the voice; take it out first
def envelope_db(y, fr=SR // 100):
    e = np.array([np.sqrt((y[i:i + fr] ** 2).mean()) + 1e-9 for i in range(0, max(1, len(y) - fr), fr)])
    return 20 * np.log10(e / e.max())
def wind_down(raw, out, level, cut=True, r0=None):
    clean = out + '.c.wav'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'aresample={SR},{DENOISE},adeclick=w=20:o=75', clean], check=True)  # the model's takes also carry small clicks
    end = speech_end(clean, cut) if cut else None  # cut off any breathy hiss the model left after the words
    x = load(clean); os.remove(clean)
    if end:
        db = envelope_db(x); k = int(end * 100)
        while k < len(db) and db[k] > -20: k += 1  # never cut while the voice is still sounding
        x = x[:int(k / 100 * SR)]
    db = envelope_db(x); loud = np.where(db > -28)[0]  # the slow-down is laid over the voice alone, not the silence around it
    x = x[max(0, int((loud[0] / 100 - 0.03) * SR)):int((loud[-1] / 100 + 0.12) * SR)]
    y = varispeed(x, r0 or START, level)
    db = envelope_db(y); loud = np.where(db > -38)[0]; onset = np.argmax(db > -24)  # then trim tight to the voice:
    start = max(0, int((max(loud[0], onset - 4) / 100) * SR))  # start just before the voice, so a click ahead of it is cut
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
    i = int(ws[-1].start * 100)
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
    if ONLY and text not in ONLY: continue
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
    for cut, r0, level in [(c, r, l) for c in (-27, -33, None) for r in (START, 1.12, 1.0) for l in LEVELS if l <= r]:  # wound down as far as it can be while every word is
        wind_down(best[0], dst, level, cut, r0); heard = heard_in(dst)        # understood; uncut only if the hiss cut clips a word
        if ok := has_in_order(need, words(heard), words(say)): break
    if not ok: print('!! not understood even plain:', text, '->', heard)
    best = (best[0], heard) + best[2:]
    log[h] = {'who': 'Hunter', 'text': text, 'said': say, 'emotion': ex, 'heard': best[1], 'seed': best[2], 'seconds': round(best[3], 2), 'starts_at': r0, 'winds_down_to': level, 'hiss_cut': cut}
    print(h, text, '|', say, '->', best[1], 'starts at', r0, 'winds down to', level, flush=True)
json.dump(log, open(f'{OUT}/hunter.json', 'w'), indent=1)
