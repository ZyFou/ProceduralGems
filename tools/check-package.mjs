// Packs the library exactly as npm would publish it, installs the tarball into an empty project and
// imports every entry point from there. Catches what unit tests cannot: a missing file in "files",
// a wrong "exports" path, a declaration that was not emitted, an import that only resolves in the repo.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
// npm is a .cmd shim on Windows and needs a shell; node itself must not go through one (spaces in its path)
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', shell: cmd.endsWith('.cmd') });

const work = mkdtempSync(join(tmpdir(), 'gems-pack-'));
try {
  // the prepack build logs to stdout too, so take only the JSON array npm prints last
  const output = run(npm, ['pack', '--workspace=procedural-gems', '--pack-destination', work, '--json'], root);
  const packed = JSON.parse(output.match(/\[\s*\{[\s\S]*\}\s*\]\s*$/)?.[0] ?? 'null')?.[0];
  if (!packed) throw new Error('npm pack did not report what it packed');
  const files = packed.files.map((f) => f.path);
  const stray = files.filter((f) => !/^(dist\/|README\.md$|LICENSE$|package\.json$)/.test(f));
  if (stray.length) throw new Error(`Unexpected files in the tarball: ${stray.join(', ')}`);
  for (const entry of ['index', 'dom', 'element', 'export', 'cave']) {
    for (const ext of ['js', 'd.ts']) if (!files.includes(`dist/${entry}.${ext}`)) throw new Error(`dist/${entry}.${ext} is missing from the tarball`);
  }
  for (const f of ['README.md', 'LICENSE']) if (!files.includes(f)) throw new Error(`${f} is missing from the tarball`);

  const tgz = join(work, readdirSync(work).find((f) => f.endsWith('.tgz')));
  const three = JSON.parse(run(npm, ['pkg', 'get', 'devDependencies.three', '--workspace=procedural-gems'], root));
  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  run(npm, ['install', tgz, `three@${String(Object.values(three)[0] ?? three).replace(/^[^0-9]*/, '')}`, '--no-audit', '--no-fund', '--prefer-offline'], work);

  writeFileSync(join(work, 'smoke.mjs'), `
    import assert from 'node:assert/strict';
    import { Mesh } from 'three';
    import * as core from 'procedural-gems';
    import * as dom from 'procedural-gems/dom';
    import * as element from 'procedural-gems/element';
    import * as exporter from 'procedural-gems/export';
    import * as cave from 'procedural-gems/cave';
    import pkg from 'procedural-gems/package.json' with { type: 'json' };

    assert.equal(core.VERSION, pkg.version, 'VERSION is stamped at build time');
    const gem = new core.Gem({ species: 'amethyst', shape: 'brilliant', seed: 7 });
    assert.ok(gem instanceof Mesh, 'Gem uses the consumer copy of three');
    assert.equal(gem.solids[0].planes.length, 73);
    assert.ok(core.generateGem({ shape: 'cluster' }).vertexCount > 0);
    assert.ok(!core.GEM_FRAGMENT.includes('// '), 'shader comments are stripped from the build');
    for (const fn of ['mountGem', 'floatGems', 'isSupported']) assert.equal(typeof dom[fn], 'function', fn);
    assert.equal(dom.isSupported(), false, 'no WebGL in Node, and no crash');
    assert.equal(typeof element.defineGemElement, 'function');
    for (const fn of ['toGLB', 'toOBJ', 'toSTL', 'toPNG', 'toCode']) assert.equal(typeof exporter[fn], 'function', fn);
    assert.ok(exporter.toOBJ(gem).startsWith('# procedural-gems'));
    assert.equal(typeof cave.mountCave, 'function');
    assert.equal(cave.isCaveSupported(), false);
    assert.ok(Object.keys(cave.CAVE_PRESETS).length >= 10);
    console.log('every entry point imports and runs from the installed tarball');
  `);
  process.stdout.write(run(process.execPath, ['smoke.mjs'], work));
  for (const entry of ['index', 'dom', 'element', 'export', 'cave']) {
    if (!existsSync(join(work, 'node_modules', 'procedural-gems', 'dist', `${entry}.d.ts`))) throw new Error(`${entry}.d.ts was not installed`);
  }
  console.log(`${packed.filename}: ${files.length} files, ${(packed.size / 1024).toFixed(1)} kB packed, ${(packed.unpackedSize / 1024).toFixed(1)} kB unpacked`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
