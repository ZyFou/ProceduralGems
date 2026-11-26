// Packs every folder in examples/ into a downloadable zip for the site and writes a manifest with
// each example's description and main source file.
import { zipSync } from 'fflate';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const examples = join(root, 'examples');
const outZip = join(root, 'site', 'public', 'examples');
const outData = join(root, 'site', 'src', 'generated');
const SKIP = new Set(['node_modules', 'dist', '.vite', 'package-lock.json', 'example.json']);

function walk(dir, base = dir, files = []) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base, files);
    else files.push(relative(base, full).split(sep).join('/'));
  }
  return files;
}

mkdirSync(outZip, { recursive: true });
mkdirSync(outData, { recursive: true });

const manifest = [];
for (const id of readdirSync(examples).sort()) {
  const dir = join(examples, id), metaFile = join(dir, 'example.json');
  if (!statSync(dir).isDirectory() || !existsSync(metaFile)) continue;
  const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
  const files = walk(dir), tree = {};
  // a fixed timestamp keeps the archive byte-identical between builds
  for (const f of files) tree[`${id}/${f}`] = [new Uint8Array(readFileSync(join(dir, f))), { mtime: new Date('2026-01-01T00:00:00Z') }];
  const zip = zipSync(tree, { level: 9 });
  writeFileSync(join(outZip, `${id}.zip`), zip);
  manifest.push({
    id, order: meta.order ?? 99, title: meta.title, description: meta.description, stack: meta.stack ?? [], run: meta.run ?? ['npm install', 'npm run dev'],
    entry: meta.entry, lang: meta.lang ?? 'ts', source: readFileSync(join(dir, meta.entry), 'utf8').replace(/\r\n/g, '\n'), files, bytes: zip.length,
  });
  console.log(`${id}.zip`.padEnd(34), `${files.length} files`.padEnd(10), `${(zip.length / 1024).toFixed(1)} kB`);
}
manifest.sort((a, b) => a.order - b.order);
writeFileSync(join(outData, 'examples.json'), JSON.stringify(manifest, null, 2) + '\n');
