// Builds the publishable tarball into dist/npm. The release workflow uploads exactly this file.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'npm');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// prepack rebuilds the library, so the tarball always matches the sources
execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '--workspace=procedural-gems', '--pack-destination', out], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
