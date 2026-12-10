// Builds CodePen-ready panels: codepen/index.html, codepen/style.css, codepen/script.js
// Three.js is loaded from a CDN via an import map instead of being bundled.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const res = await build({
  entryPoints: ['src/main.js'], bundle: true, minify: false, format: 'esm', target: 'es2020', write: false,
  external: ['three', 'three/addons/*'], legalComments: 'none',
});
const src = readFileSync('src/index.html', 'utf8');
const css = src.match(/<style>([\s\S]*?)<\/style>/)[1].trim();
const body = src.match(/<body>([\s\S]*?)<script>/)[1].trim();
const v = JSON.parse(readFileSync('node_modules/three/package.json', 'utf8')).version;
const importmap = `<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@${v}/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@${v}/examples/jsm/"
} }
</script>`;
mkdirSync('codepen', { recursive: true });
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>The House Remembers You</title>
<link rel="stylesheet" href="./style.css">
${importmap}
</head>
<body>
${body}
<script type="module" src="./script.js"></script>
</body>
</html>
`;
writeFileSync('codepen/index.html', page);
writeFileSync('codepen/style.css', css + '\n');
writeFileSync('codepen/script.js', `// The House Remembers You: this goes in script.js\n` + res.outputFiles[0].text);
for (const f of ['index.html', 'style.css', 'script.js']) console.log(f, (readFileSync('codepen/' + f).length / 1024).toFixed(0) + ' KB');
