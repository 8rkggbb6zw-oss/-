# Sound credits

Every sound in this folder is a real recording that is free to use. Each one was cut, re-pitched where noted, faded and loudness-normalised into a small mono MP3 for the game.

## CC0 (public domain dedication)

- **Footsteps on wood, carpet, concrete and grass** (`step_*`): from *Impact Sounds* by Kenney (kenney.nl), CC0.
- **The telephone ringing** (`ring_0`, `ring_1`): "Old Rotary Phone Ringing - Western Electric Bell" by mycompasstv, https://freesound.org/people/mycompasstv/sounds/456433/, CC0. A 1950s Western Electric 500 telephone; two of its rings, with the hiss reduced.

## Public domain: pdsounds.org recordings, via Wikimedia Commons

| Game file | Source recording on Wikimedia Commons |
|---|---|
| `thunder_0`, `thunder_2` | Rain and thunder (1).ogg |
| `thunder_1` | Thunder and rain on a v.ogg |
| `thunder_3` | Rain on a veranda and t.ogg |
| `night_0` | Country night noise.ogg |
| `creak_0` | Creaky wooden casket.ogg (pitched down) |
| `creak_1`–`creak_3` | Creaky wooden swivel chair.ogg (pitched down) |
| `creak_4`–`creak_8` | Assorted creaking noises of office chair.ogg (pitched down) |
| `door_open_0` | Squeaky door.ogg |
| `door_open_1` | Door handle creaking.ogg (pitched down) |
| `door_close_0` | Closing an old door.ogg |
| `door_close_1`, `door_close_2` | Springlocked cellar door.ogg |
| `thud_0`, `thud_1` | Knocking on wood or door.ogg |
| `thud_2` | Clonk debris falling off table.ogg |
| `thud_3`, `thud_4` | Hitting wooden pole.ogg |
| `click_0` | Clickick switch.ogg |
| `click_1`, `click_2` | Dipswitch on off.ogg |
| `clasp_0`, `clasp_1` | Rusty metal door clasp.ogg |
| `tin_0` | Metal box springs open.ogg |
| `clink_0` | Metal drop thump.ogg |
| `glass_0` | Binging glass.ogg |
| `drawer_0`, `drawer_1` | Wooden desk drawer.ogg |
| `page_0` | Turning a page.ogg |
| `bell_0`, `bell_1` | Old school bell 2.ogg (the telephone's bell if its own recording cannot load) |
| `tine_0`, `tine_1` | Lullaby wound up clock guten abend gute nacht.ogg (single music box notes, re-pitched in game) |
| `clock_0` | Clock ticking.ogg |
| `breath_0` | Heavy breathing 3.ogg |
| `giggle_0`–`giggle_2` | Laughter.ogg (pitched down) |
| `giggle_3`–`giggle_5` | Elf laughter.ogg (pitched down) |

## Voices (sounds/vo/)
The spoken lines were generated with the Kokoro-82M text-to-speech model (Apache License 2.0,
https://github.com/hexgrad/kokoro), run through kokoro-onnx (MIT), then pitch-shifted, layered and
levelled with ffmpeg. Lines and their speakers are listed in sounds/vo/index.json; tools/vo-lines.mjs
lists the game's lines.
Most lines were then re-voiced with emotion using Chatterbox TTS (Resemble AI, MIT License,
https://github.com/resemble-ai/chatterbox), cloning each character from their Kokoro voice; the direction for
each line (emotion, pacing) is in tools/vo-emote.py and the results in sounds/vo/emotion.json. Every take was
checked against its script with a speech recogniser (faster-whisper).
The children's lines (you as a child, and Ellis in all his forms) were re-voiced as real children with
tools/vo-kids.py (results in sounds/vo/kids.json): Chatterbox cloned the voices of two CC0 (public domain)
recordings of young children talking, from Freesound:
- "Little Toddler talking (24/48)" by neilraouf, https://freesound.org/people/neilraouf/sounds/467856/ (you)
- "3 years-old boy plays on kitchen" by softwalls, https://freesound.org/people/softwalls/sounds/384661/ (Ellis)
- "Child's laugh 1" by medyk3D, https://freesound.org/people/medyk3D/sounds/616088/ (CC0): the real child's laugh the thing that hunts you gives (its last part turned demonic like its lines)
- "Sad soft song girl" by AlucardsBride, https://freesound.org/people/AlucardsBride/sounds/179651/ (CC0): the wordless song the thing that hunts you sings (its first three phrases, raised a little to sound younger and slightly warped all through)
The thing that hunts you uses the same cloned child voice (tools/vo-hunter.py, results in sounds/vo/hunter.json):
each line said once, softly and sing-song, raised to sound like a smaller child, then turned into
something else: the sweet little voice is kept untouched for most of each line, then on the last word or syllable it turns demonic: its pitch and throat sink together (a WORLD vocoder resynthesis, pyworld, MIT licence), a second voice an octave below grows under it, drifting out of tune, and it rattles and roughens; its pitch bends unevenly, its throat keeps changing shape and a metallic ring runs through it. Everything between the words is gated to silence. The background hiss and small clicks of each take are removed (ffmpeg afftdn, adeclick), any
breath the model left after the words is cut, each clip is trimmed tight to the voice, and all are levelled
to the same loudness. Every finished clip
was checked to be understood word for word.


## Rain (rain_in_0, rain_out_0), from Freesound, CC0 (public domain)
| file | recording |
|---|---|
| `rain_in_0` | "Silencyo_CC_Rain on Window_Reverberant room_Medium Perspective" by Silencyo, https://freesound.org/people/Silencyo/sounds/81819/ |
| `rain_out_0` | "Silencyo_RAIN_NIGHT_Village_Drips_Courtyard" by Silencyo, https://freesound.org/people/Silencyo/sounds/81731/ |

Low hum filtered out, made into seamless loops (equal-power crossfade) and levelled with ffmpeg.
