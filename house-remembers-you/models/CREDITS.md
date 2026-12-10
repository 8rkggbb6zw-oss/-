# People credits

`people.bin` holds the game's people (a woman, a man, two children and a baby). It is baked by `tools/bake_people.py` from **MakeHuman / MPFB2** assets, all released under **CC0 1.0 (public domain)**:

- Base mesh, the Mixamo-style skeleton and its skin weights, and the young/old macro targets come from the MakeHuman data packaged in the `avatar-sources/anny` folder of [nirholas/three.ws](https://github.com/nirholas/three.ws).
- The child and baby macro targets come from [naver/anny](https://github.com/naver/anny) (`src/anny/data/mpfb2/targets/macrodetails`), which redistributes the MPFB2 targets.

The game generates its own skin, eye, hair, eyebrow and clothing detail in code, and lights it with baked ambient occlusion.
