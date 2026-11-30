// Joins the split design screens into viewable HTML with the exact styles.
// Run from the project root: npm run design:preview (set up in C01).
// Needs dev deps: tailwindcss@3 postcss @tailwindcss/forms
// @tailwindcss/container-queries @fontsource/figtree material-symbols
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const postcss = require('postcss');
const tailwind = require('tailwindcss');
const src = path.join(root, 'docs/design/screens');
const out = path.join(root, 'design-preview');
const config = (await import(pathToFileURL(
  path.join(root, 'docs/design/tailwind.config.js')))).default;

const fontLinks = [
  ...[400, 500, 600, 700].map((w) => `@fontsource/figtree/${w}.css`),
  'material-symbols/outlined.css',
].map((id) => `<link rel="stylesheet" href="${
  pathToFileURL(require.resolve(id))}">`).join('');

const parts = fs.readdirSync(src).filter((f) => f.endsWith('.html'));
const names = [...new Set(parts.map((f) => f.split('.')[0]))];
fs.mkdirSync(out, { recursive: true });

for (const name of names) {
  const list = parts.filter((f) => f.startsWith(`${name}.`))
    .map((f) => ({ f, m: f.match(/\.(\d+)of(\d+)\.html$/) }))
    .sort((a, b) => a.m[1] - b.m[1]);
  if (list.length !== Number(list[0].m[2])) {
    throw new Error(`Missing a part of ${name}`);
  }
  const html = list.map(({ f }) =>
    fs.readFileSync(path.join(src, f), 'utf8')).join('');
  const result = await postcss([tailwind({
    ...config,
    content: [{ raw: html, extension: 'html' }],
    plugins: [
      require('@tailwindcss/forms'),
      require('@tailwindcss/container-queries'),
    ],
  })]).process('@tailwind base;@tailwind components;@tailwind utilities;',
    { from: undefined });
  fs.writeFileSync(path.join(out, `${name}.html`), html.replace(
    '</head>', () => `${fontLinks}<style>${result.css}</style></head>`));
  console.log(`design-preview/${name}.html`);
}
