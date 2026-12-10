import json, re, subprocess, sys, os, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro('kokoro-v1.0.onnx', 'voices-v1.0.bin')  # model files: github.com/thewh1teagle/kokoro-onnx releases (model-files-v1.0)
# usage: node tools/vo-lines.mjs lines.json && python3 tools/vo-gen.py sounds/vo
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
L = json.load(open('lines.json'))
def fnv(s):
    h = 0x811c9dc5
    for b in s.encode('utf-8'): h = ((h ^ b) * 0x01000193) & 0xffffffff
    return '%08x' % h
# role: (voice, speed, semitones up, creepy double)
ROLE = {'Mom': ('af_heart', 0.9, 0, False), 'Dad': ('am_michael', 0.92, 0, False),
        'You': ('af_sky', 0.84, 3.5, False), 'Below': ('af_sky', 0.8, 5, False),
        'Ellis': ('af_sky', 0.72, 5, True), '???': ('af_sky', 0.72, 5, True), 'Phone': ('af_sky', 0.75, 5, True), 'Hunter': ('af_sky', 0.78, 5, True)}
done = {}
for l in L:
    key = l.get('key', l['text'])
    if l['text'].strip('.') == '': continue
    parts = l['text'].split('{name}')
    for i, p in enumerate(parts):
        txt = p.strip().strip(',').strip()
        txt = re.sub(r'^[.\s]+', '', txt) if i > 0 else txt
        if not re.search('[A-Za-z]', txt): continue
        h = fnv(key + ('#%d' % i if len(parts) > 1 else ''))
        if h in done: continue
        v, sp, semi, creepy = ROLE[l['who']]
        a, sr = k.create(txt, voice=v, speed=sp, lang='en-us')
        tmp = f'/tmp/raw_{h}.wav'; sf.write(tmp, a, sr)
        r = 2 ** (semi / 12)
        af = f'asetrate={int(sr*r)},aresample=24000' if semi else 'aresample=24000'
        if creepy:  # a second voice an octave under it, quiet, a moment late
            fc = f"[0:a]{af},asplit[a][b];[b]asetrate=12000,aresample=24000,volume=0.22,adelay=25[lo];[a][lo]amix=inputs=2:normalize=0,highpass=f=90,silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-18:TP=-2[o]"
        else:
            fc = f"[0:a]{af},highpass=f=80,silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-18:TP=-2[o]"
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', '24000', '-b:a', '48k', f'{OUT}/{h}.mp3'], check=True)
        os.remove(tmp); done[h] = {'who': l['who'], 'text': txt}
        print(h, l['who'], '|', txt, flush=True)
json.dump(done, open(f'{OUT}/index.json', 'w'), indent=1)
