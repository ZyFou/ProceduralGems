// Measures what each entry point costs a consumer: bundled with its shared chunks, minified, three.js
// left external. Writes site/src/generated/size.json and fails when an entry outgrows its budget.
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages', 'procedural-gems');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));

// gzip budgets in bytes
const ENTRIES = [
  { name: 'procedural-gems', file: 'index.js', budget: 21_000, note: 'Gem, GemGeometry, GemMaterial, species, generator' },
  { name: 'procedural-gems/dom', file: 'dom.js', budget: 24_000, note: 'mountGem, floatGems (includes the core)' },
  { name: 'procedural-gems/element', file: 'element.js', budget: 25_000, note: '<procedural-gem> (includes dom and core)' },
  { name: 'procedural-gems/export', file: 'export.js', budget: 23_000, note: 'GLB, OBJ, STL, PNG, code (includes the core)' },
  { name: 'procedural-gems/cave', file: 'cave.js', budget: 52_000, note: 'The WebGPU crystal cave (standalone, no three.js)' },
];

if (!existsSync(join(pkgDir, 'dist', 'index.js'))) throw new Error('Build the library first: npm run build:lib');

const entries = [];
for (const e of ENTRIES) {
  const result = await build({
    absWorkingDir: pkgDir, entryPoints: [join('dist', e.file)], bundle: true, minify: true, format: 'esm', target: 'es2020',
    external: ['three', 'three/*'], write: false, logLevel: 'silent', legalComments: 'none',
  });
  const code = result.outputFiles[0].contents;
  entries.push({ name: e.name, note: e.note, min: code.length, gzip: gzipSync(code, { level: 9 }).length, budget: e.budget });
}

const out = join(root, 'site', 'src', 'generated');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'size.json'), JSON.stringify({ version: pkg.version, entries }, null, 2) + '\n');

const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' kB';
console.log(`procedural-gems@${pkg.version}\n`);
for (const e of entries) console.log(`${e.name.padEnd(26)} min ${kb(e.min)}   gzip ${kb(e.gzip)}   budget ${kb(e.budget)}${e.gzip > e.budget ? '   OVER' : ''}`);
const over = entries.filter((e) => e.gzip > e.budget);
if (over.length) {
  console.error(`\n${over.map((e) => e.name).join(', ')} exceed the size budget. Trim the code or raise the budget in tools/size-report.mjs on purpose.`);
  process.exit(1);
}
