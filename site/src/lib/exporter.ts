import type { GemOptions } from 'procedural-gems';
import type { MeshKind, MeshRequest, MeshResponse } from './export.worker';

let worker: Worker | null = null;
let next = 0;
const pending = new Map<number, { resolve: (d: ArrayBuffer | string) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<MeshResponse>) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if ('error' in data) p.reject(new Error(data.error));
    else p.resolve(data.data);
  };
  worker.onerror = (e) => {
    // a crashed worker fails everything in flight; the next export starts a fresh one
    for (const p of pending.values()) p.reject(new Error(e.message || 'The export worker failed'));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Build a GLB, OBJ or STL file in a Web Worker. Falls back to the main thread where workers are unavailable. */
export async function buildMesh(kind: MeshKind, options: GemOptions, name: string): Promise<ArrayBuffer | string> {
  let w: Worker;
  try {
    w = getWorker();
  } catch {
    const { toGLB, toOBJ, toSTL } = await import('procedural-gems/export');
    return kind === 'glb' ? toGLB(options, name) : kind === 'obj' ? toOBJ(options, name) : toSTL(options);
  }
  const id = ++next;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, kind, options, name } satisfies MeshRequest);
  });
}

/** Resolve after the browser has painted, so a loader shown just before heavy main-thread work is visible. */
export const afterPaint = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
