# Re-voices the children's lines (You, Ellis and his other names) as real children, by cloning
# CC0 recordings of young children talking (see sounds/CREDITS.md) with Chatterbox TTS (MIT).
# Each take is checked with Whisper and retaken with a new seed if a word is missing or added.
# usage: python3 tools/vo-kids.py <lines.json> <refdir: ref_you.wav, ref_ellis.wav> <outdir> [hash,hash: redo only these]
import json, re, subprocess, sys, os, difflib, torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel
LINES, REF, OUT = sys.argv[1:4]
src = open(os.path.join(os.path.dirname(__file__), 'vo-emote.py')).read()
D = eval(src[src.index('D = {') + 4:src.index('\n}\n') + 2])  # the emotion/pacing table
NUM = 'one two three four five six seven eight nine ten'.split()
for n in NUM: D[n] = (0.5, 0.3, n.capitalize() + '...')
D['la la la la'] = (0.55, 0.3, 'La la la la...')
D['ellis'] = (0.7, 0.35, 'Ellis?')
D['found you'] = (0.7, 0.3, 'Found... you.')  # said plainly it often came out as "I found you"
KIDS = {'You': 'you', 'Below': 'ellis', 'Ellis': 'ellis', '???': 'ellis', 'Phone': 'ellis', 'Hunter': 'ellis'}
GHOST = {'Ellis', '???', 'Phone', 'Hunter'}  # the dead brother: same child, with a faint dark undertone
fnv = lambda s: '%08x' % __import__('functools').reduce(lambda h, b: ((h ^ b) * 0x01000193) & 0xffffffff, s.encode(), 0x811c9dc5)
DIG = dict(zip('1 2 3 4 5 6 7 8 9 10'.split(), NUM))
norm = lambda s: [DIG.get(w, w) for w in re.sub(r'[^a-z0-9 ]', '', s.lower().replace('-', ' ').replace('good night', 'goodnight').replace('alice', 'ellis')).split()]
m = ChatterboxTTS.from_pretrained(device='cpu'); asr = WhisperModel('small.en', device='cpu', compute_type='int8')
L = json.load(open(LINES)); done = {}
ONLY = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None  # redo just these clips
KEEP = json.load(open(f'{OUT}/kids.json')) if ONLY and os.path.exists(f'{OUT}/kids.json') else {}
for l in L:
    if l['who'] not in KIDS: continue
    key = l.get('key', l['text']); parts = l['text'].split('{name}')
    for i, p in enumerate(parts):
        txt = p.strip().strip(',').strip()
        txt = re.sub(r'^[.\s]+', '', txt) if i > 0 else txt
        if not re.search('[A-Za-z]', txt): continue
        h = fnv(key + ('#%d' % i if len(parts) > 1 else ''))
        if h in done or (ONLY and h not in ONLY): continue
        ex, cfg, say = D.get(txt, D.get(txt + ',', (0.6, 0.35, None))); say = say or txt
        best = None
        for seed in (7, 11, 23, 42, 99) + ((5, 13, 31, 64, 77, 123, 256) if ONLY else ()):
            torch.manual_seed(seed)
            w = m.generate(say, audio_prompt_path=f"{REF}/ref_{KIDS[l['who']]}.wav", exaggeration=ex, cfg_weight=cfg, temperature=0.75)
            tmp = f'/tmp/kid_{h}_{seed}.wav'; ta.save(tmp, w, m.sr)
            heard = ' '.join(s.text for s in asr.transcribe(tmp, language='en')[0])
            score = difflib.SequenceMatcher(None, norm(say), norm(heard)).ratio()
            if not best or score > best[0]: best = (score, tmp, heard, seed)
            if score >= 0.99: break
        trim = 'silenceremove=start_periods=1:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_threshold=-48dB,areverse'
        if l['who'] in GHOST:
            fc = f"[0:a]aresample=24000,asplit[a][b];[b]asetrate=16000,aresample=24000,volume=0.1,adelay=20[lo];[a][lo]amix=inputs=2:normalize=0,highpass=f=90,{trim},loudnorm=I=-18:TP=-2[o]"
        else:
            fc = f"[0:a]aresample=24000,highpass=f=90,{trim},loudnorm=I=-18:TP=-2[o]"
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', best[1], '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', '24000', '-b:a', '48k', f'{OUT}/{h}.mp3'], check=True)
        for f in os.listdir('/tmp'):
            if f.startswith(f'kid_{h}_'): os.remove('/tmp/' + f)
        done[h] = {'who': l['who'], 'text': txt, 'said': say, 'heard': best[2].strip(), 'score': round(best[0], 2), 'seed': best[3]}
        print(h, l['who'], '%.2f' % best[0], '|', say, '->', best[2].strip(), flush=True)
KEEP.update(done); json.dump(KEEP, open(f'{OUT}/kids.json', 'w'), indent=1)
