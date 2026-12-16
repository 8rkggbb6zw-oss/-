# Re-voices the thing that hunts you as a demented child: Ellis's cloned child voice (see vo-kids.py),
# delivered sing-song with stretched words, repeats and giggles, then layered with a voice an octave
# below it, a warbling copy, and broken-record skips. Every take must still contain its words in order
# (checked with Whisper). usage: python3 tools/vo-hunter.py <refdir with ref_ellis.wav> <outdir> [line,line]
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
def skips(x, rng, n):
    """broken-record skips: repeat a short voiced slice two or three times"""
    env = np.convolve(np.abs(x), np.ones(480) / 480, 'same'); voiced = np.where(env > env.max() * 0.3)[0]
    if len(voiced) < SR // 4: return x
    for _ in range(n):
        at = int(rng.choice(voiced)); L = int(SR * rng.uniform(0.05, 0.09))
        if at + L >= len(x): continue
        seg = x[at:at + L] * np.hanning(L) ** 0.3
        x = np.concatenate([x[:at + L]] + [seg] * int(rng.integers(2, 4)) + [x[at + L:]])
    return x
m = ChatterboxTTS.from_pretrained(device='cpu'); asr = WhisperModel('small.en', device='cpu', compute_type='int8')
log = json.load(open(f'{OUT}/hunter.json')) if ONLY and os.path.exists(f'{OUT}/hunter.json') else {}
for text, (ex, cfg, say) in D.items():
    if ONLY and text not in ONLY: continue
    h = fnv('H:' + text); need = words(text); best = None
    for seed in (3, 7, 11, 23, 42, 99, 5, 13, 17, 31, 64, 77):
        torch.manual_seed(seed)
        w = m.generate(say, audio_prompt_path=f'{REF}/ref_ellis.wav', exaggeration=ex, cfg_weight=cfg, temperature=0.9)
        tmp = f'/tmp/hun_{h}_{seed}.wav'; ta.save(tmp, w, m.sr)
        heard = ' '.join(s.text for s in asr.transcribe(tmp, language='en')[0]).strip()
        ok = has_in_order(need, words(heard), set(words(say))); dur = w.shape[-1] / m.sr
        fit = ok and dur < (2.2 if text in NUM else 6.0)  # a number must not run far into the next one
        if fit: best = (tmp, heard, seed, dur); break
        if not best and ok: best = (tmp, heard, seed, dur)
    if not best: best = (tmp, heard, seed, dur); print('!! no take had all the words:', text, '->', heard)
    rng = np.random.default_rng(int(h, 16))
    x = load(best[0]); x = skips(x, rng, 1 if text in NUM else 2)
    raw = f'/tmp/hun_{h}_x.wav'; sf.write(raw, x, SR)
    trim = 'silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse'
    fc = ('[0:a]asplit=3[a][b][c];'
          '[b]asetrate=16000,aresample=24000,atempo=1.5,volume=0.42,adelay=22[lo];'  # a deeper voice under the child's (a fifth down, same length)
          '[c]vibrato=f=7.5:d=0.35,asetrate=27000,aresample=24000,atempo=0.8889,volume=0.22,adelay=9[hi];'  # warbling, slightly higher copy
          f'[a][lo][hi]amix=inputs=3:normalize=0,acrusher=bits=10:mix=0.12,highpass=f=80,{trim},loudnorm=I=-17:TP=-1.5[o]')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', str(SR), '-b:a', '56k', f'{OUT}/{h}.mp3'], check=True)
    for f in os.listdir('/tmp'):
        if f.startswith(f'hun_{h}_'): os.remove('/tmp/' + f)
    log[h] = {'who': 'Hunter', 'text': text, 'said': say, 'heard': best[1], 'seed': best[2], 'seconds': round(best[3], 2)}
    print(h, text, '|', say, '->', best[1], '(%.1fs)' % best[3], flush=True)
json.dump(log, open(f'{OUT}/hunter.json', 'w'), indent=1)
