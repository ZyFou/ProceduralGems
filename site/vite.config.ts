import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const lib = (file: string) => fileURLToPath(new URL(`../packages/procedural-gems/src/${file}`, import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../packages/procedural-gems/package.json', import.meta.url), 'utf8')) as { version: string };
const site = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// The site imports the library straight from its source, so there is no build step between editing
// a shader and seeing it. Published consumers get the same code from dist/.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^procedural-gems$/, replacement: lib('index.ts') },
      { find: /^procedural-gems\/(dom|element|export|cave)$/, replacement: lib('$1.ts') },
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
    ],
  },
  // the export worker lazy-loads GLTFExporter, and code-splitting inside a worker needs ES modules
  worker: { format: 'es' },
  define: { __GEMS_VERSION__: JSON.stringify(pkg.version), __SITE_VERSION__: JSON.stringify(site.version) },
  server: { port: 6071, strictPort: true },
  preview: { port: 6071, strictPort: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
});
