# Re-voices the game's lines with emotion (Chatterbox TTS, MIT), cloning each character's voice
# from its Kokoro clips (ref_<who>.wav). usage: python3 tools/vo-emote.py <lines.json> <refdir> <outdir>
import json, re, subprocess, sys, os, torch, torchaudio as ta
from chatterbox.tts import ChatterboxTTS
LINES, REF, OUT = sys.argv[1:4]
def fnv(s):
    h = 0x811c9dc5
    for b in s.encode('utf-8'): h = ((h ^ b) * 0x01000193) & 0xffffffff
    return '%08x' % h
# how each line is played: (emotion 0.25 flat .. 1.3 overwhelmed, pacing: lower = slower and more deliberate, what is said)
D = {
 'Back against the wall. Heels on the floor.': (0.65, 0.45, 'Back against the wall! Heels on the floor.'),
 'Stand up straight,': (0.6, 0.45, None),
 'Look at that. Taller than last year.': (0.95, 0.4, 'Look at that! Taller than last year!'),
 'Now your turn.': (0.6, 0.45, None),
 "Oh, sweetheart. You've grown so much.": (0.85, 0.3, "Oh, sweetheart... You've grown so much."),
 'Happy birthday, kiddo!': (1.1, 0.4, None),
 'Make a wish,': (0.75, 0.4, None),
 'Go on. Both of you. Blow them out together.': (0.85, 0.4, 'Go on! Both of you! Blow them out together!'),
 'What did you wish for?': (0.75, 0.4, None),
 'That there was only one of us.': (0.35, 0.25, 'That there was only... one of us.'),
 'are you awake?': (0.45, 0.3, '...are you awake?'),
 'Go to sleep.': (0.75, 0.5, None),
 "Mom says when you're gone, I get your bed.": (0.65, 0.35, None),
 "I'm not going anywhere.": (0.95, 0.45, "I'm not going anywhere!"),
 "You will. She said she'd forget you. Like the others.": (0.5, 0.25, "You will. She said she'd forget you... Like the others."),
 'Pass me the sandpaper,': (0.5, 0.5, None),
 'The fine one.': (0.5, 0.5, None),
 'What are you making?': (0.65, 0.45, None),
 'Your mother wants the little room ready.': (0.4, 0.35, None),
 'Is there going to be a baby?': (1.0, 0.45, 'Is there going to be a baby?!'),
 'There already is.': (0.3, 0.25, 'There... already is.'),
 "Don't tell your mother you've seen him. She thinks only she can.": (0.55, 0.3, "Don't tell your mother you've seen him... She thinks only she can."),
 'Just the winter things, for now.': (0.45, 0.4, None),
 'But I still wear those.': (1.05, 0.45, 'But I still wear those!'),
 'Not for much longer, sweetheart.': (0.35, 0.3, None),
 'There. See? It fits him perfectly.': (0.95, 0.4, 'There! See? It fits him perfectly!'),
 'Higher? Higher!': (1.25, 0.45, 'Higher? Higher! Ha ha!'),
 'Mom, can I have a turn?': (0.8, 0.45, None),
 'Hold on tight, sweetheart!': (1.15, 0.45, None),
 'Mom?': (0.8, 0.35, 'Mom...?'),
 "go inside. It's getting cold.": (0.4, 0.4, None),
 "She doesn't hear you anymore.": (0.35, 0.25, "She doesn't hear you... anymore."),
 "You're in my house.": (0.55, 0.3, None),
 "She doesn't remember you. Why do you remember her?": (0.6, 0.3, None),
 "Let's play hide and seek. The key is in the music box.": (0.75, 0.35, "Let's play hide and seek! The key is in the music box."),
 'If I find you, I get to keep you.': (0.7, 0.25, 'If I find you... I get to keep you.'),
 'Shh. There you are. There you are.': (0.75, 0.3, 'Shh... There you are. There you are.'),
 'My sweet one. My real one.': (0.85, 0.3, 'My sweet one... My real one.'),
 'Go back to bed,': (0.3, 0.35, None),
 "We don't need you anymore.": (0.4, 0.3, None),
 'In you get.': (0.4, 0.45, None),
 'Big day tomorrow. Lots of new things.': (0.65, 0.45, 'Big day tomorrow! Lots of new things.'),
 'Goodnight,': (0.3, 0.4, None),
 'Sleep tight,': (0.4, 0.4, None),
 'Goodnight, Mom. Goodnight, Dad.': (0.85, 0.3, 'Goodnight, Mom... Goodnight, Dad.'),
 "It's my turn to remember you.": (0.6, 0.25, None),
 'Say it again.': (0.8, 0.3, 'Say it... again.'),
 'Ellis. My Ellis. Six pounds, two ounces.': (1.25, 0.3, 'Ellis... My Ellis... Six pounds, two ounces.'),
 'I counted your fingers four times so I would remember.': (1.2, 0.3, 'I counted your fingers four times... so I would remember.'),
 'I remember': (1.2, 0.3, None),
 "too. I'm so sorry.": (1.3, 0.3, "too... I'm so sorry."),
 'ready or not': (0.9, 0.35, 'Ready or not!'),
 'found you': (0.8, 0.3, 'Found you.'),
 'where are you': (0.8, 0.35, 'Where are you?'),
}
CREEPY = {'Ellis', '???', 'Phone', 'Hunter'}
m = ChatterboxTTS.from_pretrained(device='cpu')
L = json.load(open(LINES)); done = {}
for l in L:
    key = l.get('key', l['text'])
    parts = l['text'].split('{name}')
    for i, p in enumerate(parts):
        txt = p.strip().strip(',').strip() + (',' if p.strip().endswith(',') else '')
        txt = re.sub(r'^[.\s]+', '', txt) if i > 0 else txt
        if txt not in D: continue  # very short bits (numbers, "And") keep their first recording
        h = fnv(key + ('#%d' % i if len(parts) > 1 else ''))
        if h in done or os.path.exists(f'{OUT}/{h}.mp3'): continue
        ex, cfg, say = D[txt]; say = say or txt
        torch.manual_seed(7)
        w = m.generate(say, audio_prompt_path=f"{REF}/ref_{'Below' if l['who'] in CREEPY else l['who']}.wav", exaggeration=ex, cfg_weight=cfg, temperature=0.75)
        tmp = f'/tmp/emo_{h}.wav'; ta.save(tmp, w, m.sr)
        trim = 'silenceremove=start_periods=1:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_threshold=-48dB,areverse'
        if l['who'] in CREEPY:
            fc = f"[0:a]aresample=24000,asplit[a][b];[b]asetrate=12000,aresample=24000,volume=0.22,adelay=25[lo];[a][lo]amix=inputs=2:normalize=0,highpass=f=90,{trim},loudnorm=I=-18:TP=-2[o]"
        else:
            fc = f"[0:a]aresample=24000,highpass=f=80,{trim},loudnorm=I=-18:TP=-2[o]"
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-filter_complex', fc, '-map', '[o]', '-ac', '1', '-ar', '24000', '-b:a', '48k', f'{OUT}/{h}.mp3'], check=True)
        os.remove(tmp); done[h] = {'who': l['who'], 'text': txt, 'said': say, 'emotion': ex}
        print(h, l['who'], ex, '|', say, flush=True)
json.dump(done, open(f'{OUT}/emotion.json', 'w'), indent=1)
