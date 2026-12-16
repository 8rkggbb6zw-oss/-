// Lists every spoken line in the game (who, text template) for voice generation.
import fs from 'fs';
const src = fs.readFileSync(new URL('../src/story.js', import.meta.url), 'utf8');
const re = /(?:this|g|this\.g)\.line\(\s*('(?:[^'\\]|\\.)*'|`[^`]*`|g\.name)\s*,\s*('(?:[^'\\]|\\.)*'|`[^`]*`)/g;
const out = []; let m;
const un = s => s.startsWith("'") ? s.slice(1, -1).replace(/\\'/g, "'") : s.slice(1, -1);
while ((m = re.exec(src))) {
  const who = m[1] === 'g.name' ? 'You' : un(m[1]), text = un(m[2]);
  if (text.includes('${')) continue; // spoken with the player's own name only: left to the synth
  out.push({ who: who || 'Ellis', text });
}
// the hunter, out in the dark
for (const t of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'ready or not', 'found you', 'where are you', 'la la la la', 'hee hee', 'ellis']) out.push({ who: t === 'ellis' ? 'You' : 'Hunter', text: t, key: (t === 'ellis' ? 'You:' : 'H:') + t });
fs.writeFileSync(process.argv[2] || '/dev/stdout', JSON.stringify(out, null, 1));
