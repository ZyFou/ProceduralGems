// Builds packages/procedural-gems: ESM bundles with esbuild, declarations with tsc.
// Shader sources are stripped of comments and indentation on the way through.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages', 'procedural-gems');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const dist = join(pkgDir, 'dist');

export function minifyGLSL(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim())
    .filter(Boolean)
    .join('\n');
}

const glslPlugin = {
  name: 'glsl-minify',
  setup(b) {
    b.onLoad({ filter: /[\\/]shaders[\\/].*\.ts$/ }, async (args) => {
      const source = await readFile(args.path, 'utf8');
      const contents = source.replace(/\/\* glsl \*\/ `([\s\S]*?)`/g, (_, glsl) => '`\n' + minifyGLSL(glsl) + '\n`');
      return { contents, loader: 'ts' };
    });
  },
};

rmSync(dist, { recursive: true, force: true });

await build({
  absWorkingDir: pkgDir,
  entryPoints: ['src/index.ts', 'src/dom.ts', 'src/element.ts', 'src/export.ts', 'src/cave.ts'],
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  target: 'es2020',
  platform: 'browser',
  external: ['three', 'three/*'],
  chunkNames: 'chunks/[name]-[hash]',
  define: { __GEMS_VERSION__: JSON.stringify(pkg.version) },
  plugins: [glslPlugin],
  legalComments: 'none',
  logLevel: 'info',
});

const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.json', '--emitDeclarationOnly', '--declaration', '--outDir', 'dist'], { cwd: pkgDir, stdio: 'inherit' });

console.log(`procedural-gems@${pkg.version} built`);
