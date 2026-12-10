# The House Remembers You

A first-person psychological horror game that runs in the browser.

Twenty-three years later, you walk through your childhood home one last time before it sells.
Touching certain objects pulls you into memories: your mother measuring your height, a birthday,
whispers from the bottom bunk. Each memory has someone in it who shouldn't be there.

## Play

Open `dist/index.html` in a desktop browser (Chrome, Edge or Firefox). Play with headphones, in the dark.

WASD to move · Mouse to look around · E to interact · F to toggle flashlight · Shift to run · Esc to pause

## Build

```
npm install
npm run build   # writes dist/index.html, a single self-contained file
```

## How it's made

Everything is generated in code. There are no image, model or audio files.

- `src/textures.js`: procedural PBR materials (wood floors, aged wallpaper, plaster, tile, rugs, fabric)
- `src/house.js`: the floor plan, walls, doors, windows and furniture
- `src/details.js`: set dressing (curtains, lights, dishes, cobwebs, footprints, mail...)
- `src/volumetrics.js`: flashlight beam and moonlight shafts
- `src/figures.js`: the memory figures
- `src/audio.js`: synthesized rain, thunder, creaks, music box, voices
- `src/story.js`: the memories, scares and ending
- `src/main.js`: renderer, post-processing (ambient occlusion, bloom, grading), player controls
