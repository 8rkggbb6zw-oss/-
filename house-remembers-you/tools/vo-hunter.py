# Re-voices the thing that hunts you as something demonic wearing a child's voice: Ellis's cloned child voice
# (see vo-kids.py) delivered sing-song with repeats and giggles, then turned into a deep growling voice about nine semitones
# down, with an octave-down voice and a growl under it and only a trace of the child left on top. The layers are exactly in
# time (no doubling or echo). Every take must say its words and nothing else (checked with Whisper).
# Raw takes are cached in <refdir>/raw_hunter so the sound can be reworked without regenerating.
# usage: python3 tools/vo-hunter.py <refdir with ref_ellis.wav> <outdir> [line,line]
import json, re, subprocess, sys, os, functools, numpy as np, soundfile as sf, torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
REF, OUT = sys.argv[1:3]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
# line: (emotion, pacing, what it says). High emotion and low pacing make it unstable on purpose.
D = {
 'one': (1.3, 0.3, 'One...'), 'two': (1.4, 0.3, 'Two...'), 'three': (1.6, 0.3, 'Three! Hee hee.'),
 'four': (1.3, 0.3, 'Four...'), 'five': (1.5, 0.3, 'Five... five... five.'), 'six': (1.3, 0.3, 'Six...'),
 'seven': (1.7, 0.3, 'Seven! Ha!'), 'eight': (1.3, 0.3, 'Eight... eight.'), 'nine': (1.6, 0.3, 'Nine, nine...'),
 'ten': (1.6, 0.35, 'Ten!'),
 'ready or not': (1.7, 0.3, 'Ready or not... here I come... here I come!'),
 'found you': (2.0, 0.35, 'Found you! Found you, found you! Ha ha ha ha!'),
 'where are you': (1.5, 0.25, 'Where are youuu? Where are you... where are you?'),
 'la la la la': (1.6, 0.25, 'La la la la laaa... la la la...'),
 'hee hee': (1.8, 0.3, 'Hee hee hee hee hee!'),
}
NUM = 'one two three four five six seven eight nine ten'.split()
DIG = dict(zip('1 2 3 4 5 6 7 8 9 10'.split(), NUM))
fnv = lambda s: '%08x' % functools.reduce(lambda h, b: ((h ^ b) * 0x01000193) & 0xffffffff, s.encode(), 0x811c9dc5)
def words(s):
    s = re.sub(r'([a-z])\1{2,}', r'\1', s.lower())  # "youuu" -> "you"
    return [DIG.get(w, w) for w in re.sub(r'[^a-z0-9 ]', ' ', s.replace('-', ' ')).split()]
GIGGLE = {'hee', 'he', 'hehe', 'heehee', 'ha', 'haha', 'hahaha', 'hah'}
def has_in_order(need, heard, said):
    """the line's words, in order, and nothing the script did not say (giggles aside)"""
    if any(h not in said and h not in GIGGLE for h in heard): return False
    it = iter(heard); return all(any(w == h for h in it) for w in need)
SR = 24000
def load(f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).copy()
def demon(raw, out, seed):
    """a demon's voice from the child's take: lowered about nine semitones, an octave-down voice and a growl under it,
    a faint trace of the child on top for the edges of the words. All layers exactly in time, and dry: no echo"""
    rb = 'rubberband=pitch={}:formant=shifted:transients=crisp:pitchq=quality'
    child = load_f(raw, 'anull'); main = load_f(raw, rb.format(0.6)); octv = load_f(raw, rb.format(0.5)); abyss = load_f(raw, rb.format(0.37))
    n = min(map(len, (child, main, octv, abyss))); child, main, octv, abyss = child[:n], main[:n], octv[:n], abyss[:n]
    t = np.arange(n) / SR; rng = np.random.default_rng(seed)
    rasp = 0.55 + 0.45 * np.sin(2 * np.pi * (38 + 14 * np.sin(2 * np.pi * 0.7 * t)) * t + rng.uniform(0, 6))  # throat rattle
    y = main + octv * 0.45 + np.tanh(abyss * rasp * 3.0) * 0.22 + child * 0.12
    y = np.tanh(y * 1.4) / 1.4  # grit
    tmp = out + '.wav'; sf.write(tmp, y.astype(np.float32), SR)
    trim = 'silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', f'highpass=f=40,lowpass=f=7000,equalizer=f=150:t=q:w=1:g=3,{trim},loudnorm=I=-16:TP=-1.5',
                    '-ac', '1', '-ar', str(SR), '-b:a', '64k', out], check=True)
    os.remove(tmp)
def load_f(f, af): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', af, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).copy()
m = ChatterboxTTS.from_pretrained(device='cpu'); asr = WhisperModel('small.en', device='cpu', compute_type='int8')
log = json.load(open(f'{OUT}/hunter.json')) if os.path.exists(f'{OUT}/hunter.json') else {}
RAW = os.path.join(REF, 'raw_hunter'); os.makedirs(RAW, exist_ok=True)
for text, (ex, cfg, say) in D.items():
    if ONLY and text not in ONLY: continue
    h = fnv('H:' + text); need = words(text); raw = f'{RAW}/{h}.wav'
    if os.path.exists(raw) and h in log and log[h].get('said') == say:
        best = (raw, log[h]['heard'], log[h]['seed'], log[h]['seconds'])
    else:
        best = None
        for seed in (3, 7, 11, 23, 42, 99, 5, 13, 17, 31, 64, 77):
            torch.manual_seed(seed)
            w = m.generate(say, audio_prompt_path=f'{REF}/ref_ellis.wav', exaggeration=ex, cfg_weight=cfg, temperature=0.9)
            tmp = f'{RAW}/{h}_{seed}.wav'; ta.save(tmp, w, m.sr)
            heard = ' '.join(s.text for s in asr.transcribe(tmp, language='en')[0]).strip()
            ok = has_in_order(need, words(heard), set(words(say))); dur = w.shape[-1] / m.sr
            fit = ok and dur < (2.2 if text in NUM else 6.0)  # a number must not run far into the next one
            if fit: best = (tmp, heard, seed, dur); break
            if not best and ok: best = (tmp, heard, seed, dur)
        if not best: best = (tmp, heard, seed, dur); print('!! no take had all the words:', text, '->', heard)
        os.replace(best[0], raw); best = (raw,) + best[1:]
        for f in os.listdir(RAW):
            if f.startswith(h + '_'): os.remove(f'{RAW}/{f}')
    demon(raw, f'{OUT}/{h}.mp3', int(h, 16))
    log[h] = {'who': 'Hunter', 'text': text, 'said': say, 'heard': best[1], 'seed': best[2], 'seconds': round(best[3], 2)}
    print(h, text, '|', say, '->', best[1], '(%.1fs)' % best[3], flush=True)
json.dump(log, open(f'{OUT}/hunter.json', 'w'), indent=1)
