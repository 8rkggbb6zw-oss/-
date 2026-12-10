// Builds codepen/copy.html: a page showing each CodePen panel's code with a Copy button.
import { readFileSync, writeFileSync } from 'node:fs';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const files = [
  ['html', 'index.html', 'index.html', 'Paste into the file called index.html'],
  ['css', 'style.css', 'style.css', 'Paste into the file called style.css'],
  ['js', 'script.js', 'script.js', 'Paste into the file called script.js'],
].map(([id, label, f, hint]) => { const t = readFileSync('codepen/' + f, 'utf8'); return { id, label, hint, t, kb: (t.length / 1024).toFixed(0), lines: t.split('\n').length }; });

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>The House Remembers You: CodePen code</title>
<meta name="claude:search" content="A copy page holding the full source code of a browser horror game, split into the HTML, CSS and JavaScript panels used on CodePen. Each panel has a Copy button, with short setup steps above. Dark, quiet styling to match the game.">
<style>
/* VOICE quiet, practical, a little eerie
   IDEA a dark hallway with three doors, each one a code panel
   PICTURE the three code panels themselves, each with a large Copy button
   COLOUR night #0d0c0b, paper #e9e1d1, candle accent #d9a441; same palette in both themes
   TYPE Georgia for headings, system mono for code
   LAYOUT steps then three stacked panels */
:root{color-scheme:dark;--bg:#0d0c0b;--panel:#171513;--line:#2c2823;--ink:#e9e1d1;--dim:#a39886;--acc:#d9a441}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-x:clip}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px);max-width:1100px;margin:0 auto}
h1{font:normal clamp(30px,4vw,44px)/1.05 Georgia,serif;margin:0 0 .35em;text-wrap:balance}
.sub{color:var(--dim);margin:0 0 1.6em;max-width:62ch}
ol{margin:0 0 2em;padding-left:1.3em;color:var(--ink);max-width:70ch}
ol li{margin:.35em 0}
ol b{color:var(--acc);font-weight:600}
.copyall{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 28px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;margin:0 0 22px;overflow:hidden}
header{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:14px 16px;border-bottom:1px solid var(--line)}
header h2{font:normal 24px/1.1 Georgia,serif;margin:0}
header .meta{color:var(--dim);font-size:14px;flex:1 1 200px}
button{font:600 16px system-ui,sans-serif;min-height:44px;padding:0 20px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:#1a1408;cursor:pointer}
button.ghost{background:transparent;color:var(--ink);border-color:var(--line)}
button:hover{filter:brightness(1.08)}
button:focus-visible,textarea:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button.done{background:#3d6b45;border-color:#3d6b45;color:#fff}
textarea{display:block;width:100%;height:280px;margin:0;padding:14px 16px;border:0;resize:vertical;background:#0a0908;color:#d8d0c0;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre;overflow:auto;tab-size:2}
.note{color:var(--dim);font-size:14px;max-width:70ch}
code{background:#221f1b;padding:1px 6px;border-radius:4px;font-size:14px}
@media(max-width:600px){header .meta{flex-basis:100%}textarea{height:220px}}
</style>
</head>
<body>
<div class="band">
  <h1>The House Remembers You: code for CodePen</h1>
  <p class="sub">The whole game in three files, for CodePen's file-based editor (the one with file tabs and a "Preview: /" bar). Each file's code goes into the file with exactly the same name.</p>
  <ol>
    <li>Your Pen needs three files named exactly <b>index.html</b>, <b>style.css</b> and <b>script.js</b>. Rename or add files so the names match.</li>
    <li>Click into <b>index.html</b>, select everything (Ctrl+A, or ⌘A on a Mac) and delete it. Press <b>Copy index.html</b> below and paste.</li>
    <li>Do the same for <b>style.css</b> and <b>script.js</b>. Check the tab name before pasting: the long code goes in <b>script.js</b>, not style.css.</li>
    <li>index.html is a complete page: it starts with the doctype and links style.css and script.js itself.</li>
    <li>Refresh the preview, click Enter, and put headphones on.</li>
  </ol>
${files.map(f => `  <section aria-labelledby="h-${f.id}">
    <header>
      <h2 id="h-${f.id}">${f.label}</h2>
      <span class="meta">${f.hint} · ${f.lines.toLocaleString('en')} lines · ${f.kb} KB</span>
      <button class="ghost" data-sel="${f.id}">Select all</button>
      <button data-copy="${f.id}">Copy ${f.label}</button>
    </header>
    <textarea id="${f.id}" readonly spellcheck="false" aria-label="${f.label} code">${esc(f.t)}</textarea>
  </section>`).join('\n')}
  <p class="note">If the title screen shows with no styling, or nothing happens when you press Enter, check each file: style.css should start with <code>html,body{</code>, and script.js with <code>// The House Remembers You</code>. If a Copy button doesn't work in your browser, press Select all and then Ctrl+C (⌘C on a Mac).</p>
</div>
<script>
{
  const flash = (b, ok) => { const t = b.textContent; b.textContent = ok ? 'Copied' : 'Press Ctrl+C'; b.classList.toggle('done', ok); setTimeout(() => { b.textContent = t; b.classList.remove('done'); }, 1800); };
  const selectAll = ta => { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); };
  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sel) { selectAll(document.getElementById(b.dataset.sel)); return; }
    const ta = document.getElementById(b.dataset.copy); if (!ta) return;
    try { await navigator.clipboard.writeText(ta.value); flash(b, true); }
    catch { selectAll(ta); let ok = false; try { ok = document.execCommand('copy'); } catch {} flash(b, ok); }
  });
}
</script>
</body>
</html>
`;
writeFileSync('codepen/copy.html', page);
console.log('codepen/copy.html', (page.length / 1024).toFixed(0) + ' KB');
