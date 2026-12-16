# Re-voices the thing that hunts you as a creepy child: Ellis's cloned child voice (see vo-kids.py), each line said
# once, softly, slowly and sing-song, then slowed a touch (a little deeper and draggier). One voice, dry: no layers,
# no repeats, no echo. Each finished clip must be understood word for word (checked with Whisper).
# Raw takes are cached in <refdir>/raw_hunter so the sound can be reworked without regenerating.
# usage: python3 tools/vo-hunter.py <refdir with ref_ellis.wav> <outdir> [line,line]
import json, re, subprocess, sys, os, functools, numpy as np, soundfile as sf, torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
REF, OUT = sys.argv[1:3]
ONLY = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
# line: (emotion, pacing, what it says). High emotion and low pacing make it unstable on purpose.
D = {
 'one': (0.5, 0.3, 'One...'), 'two': (0.5, 0.3, 'Two...'), 'three': (0.5, 0.3, 'Three...'), 'four': (0.5, 0.3, 'Four...'),
 'five': (0.5, 0.3, 'Five...'), 'six': (0.5, 0.3, 'Six...'), 'seven': (0.5, 0.3, 'Seven...'), 'eight': (0.5, 0.3, 'Eight...'),
 'nine': (0.5, 0.3, 'Nine...'), 'ten': (0.6, 0.3, 'Ten.'),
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
SLOW = 0.9  # played 10% slower: a little deeper and draggier, with no processing artefacts
def creepy(raw, out):
    trim = 'silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', f'aresample={SR},asetrate={SR}*{SLOW},aresample={SR},highpass=f=80,lowpass=f=7500,{trim},loudnorm=I=-17:TP=-1.5',
                    '-ac', '1', '-ar', str(SR), '-b:a', '56k', out], check=True)
def heard_in(f): return ' '.join(s.text for s in asr.transcribe(f, language='en')[0]).strip()
def tighten(f):
    """end the clip at the first real silence after its last word begins: the model sometimes leaves a breathy
    hiss trailing after a gap, which sounds like an echo. A drawn-out word keeps its full length."""
    ws = [w for seg in asr.transcribe(f, language='en', word_timestamps=True)[0] for w in seg.words]
    if not ws: return
    x = load(f); fr = SR // 100; e = np.array([np.sqrt((x[i:i + fr] ** 2).mean()) + 1e-9 for i in range(0, len(x) - fr, fr)])
    db = 20 * np.log10(e / e.max()); quiet = db < -30
    i = int(ws[-1].start * 100)
    while i < len(db) - 35 and not quiet[i:i + 35].all(): i += 1  # 0.35 s of silence (a stop like the t in "eight" is shorter)
    end = i / 100 + 0.08 if i < len(db) - 35 else len(x) / SR
    j = int((ws[-1].end + 0.35) * 100)  # or: what follows the last word is only quiet breath and hiss
    if j < len(db) - 30 and db[j:].max() < -16 and j / 100 < end: end = j / 100
    if end >= len(x) / SR - 0.02: return
    tmp = f + '.t.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-af', f'atrim=0:{end:.2f},afade=t=out:st={max(0, end - 0.08):.2f}:d=0.08', '-b:a', '56k', tmp], check=True)
    os.replace(tmp, f)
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
            tmp = f'{RAW}/{h}_{seed}.wav'; ta.save(tmp, w, m.sr); creepy(tmp, dst)
            heard = heard_in(dst); dur = w.shape[-1] / m.sr / SLOW
            ok = has_in_order(need, words(heard), words(say))
            if ok and dur < (2.0 if text in NUM else 5.0): best = (tmp, heard, seed, dur); break  # a number must not run into the next
            if not best and ok: best = (tmp, heard, seed, dur)
        if not best: best = (tmp, heard, seed, dur); print('!! no take had all the words:', text, '->', heard)
        os.replace(best[0], raw); best = (raw,) + best[1:]; creepy(raw, dst)
        for f in os.listdir(RAW):
            if f.startswith(h + '_'): os.remove(f'{RAW}/{f}')
    tighten(dst)
    log[h] = {'who': 'Hunter', 'text': text, 'said': say, 'emotion': ex, 'heard': best[1], 'seed': best[2], 'seconds': round(best[3], 2)}
    print(h, text, '|', say, '->', best[1], '(%.1fs)' % best[3], flush=True)
json.dump(log, open(f'{OUT}/hunter.json', 'w'), indent=1)
