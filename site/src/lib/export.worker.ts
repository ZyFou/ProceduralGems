// Builds mesh files off the main thread, so the viewer and the loader keep animating while a big
// cluster is meshed and serialised.
import type { GemOptions } from 'procedural-gems';
import { toGLB, toOBJ, toSTL } from 'procedural-gems/export';

export type MeshKind = 'glb' | 'obj' | 'stl';
export interface MeshRequest { id: number; kind: MeshKind; options: GemOptions; name: string }
export type MeshResponse = { id: number; data: ArrayBuffer | string } | { id: number; error: string };

const ctx = self as unknown as { postMessage(m: MeshResponse, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<MeshRequest>) => void) | null };

ctx.onmessage = async ({ data: { id, kind, options, name } }) => {
  try {
    const data = kind === 'glb' ? await toGLB(options, name) : kind === 'obj' ? toOBJ(options, name) : toSTL(options);
    ctx.postMessage({ id, data }, typeof data === 'string' ? [] : [data]);
  } catch (e) {
    ctx.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
