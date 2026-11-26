// Loose types for the generated engine. The public, documented types live in ../cave.ts.
/* eslint-disable @typescript-eslint/no-explicit-any */
export const SPECIES: Record<string, { name: string; ior: number; disp: number }>;
export const ROCKS: Record<string, { name: string }>;
export const WATER_TINTS: Record<string, { name: string }>;
export const QUALITY: Record<string, { name: string; meshRes: number; shadow: number; bounces: number; dispersion: boolean; layers: number; shaftSteps: number; dpr: number }>;
export const DEFAULTS: Record<string, any>;
export const PRESETS: Record<string, { name: string; p: Record<string, any> }>;
export const POST_KEYS: Set<string>;
export const REGEN_KEYS: Set<string>;
export const GEN_SRC: string;
export const WORKER_MAIN: string;
export class Renderer {
  constructor(canvas: HTMLCanvasElement, onError?: (message: string) => void);
  dev: { destroy(): void };
  w: number;
  h: number;
  staticDirty: boolean;
  init(): Promise<void>;
  setShadowSize(size: number): void;
  setGeometry(g: any): void;
  resize(w: number, h: number): void;
  render(P: any, cam: any, gen: any, time: number, q: any): void;
  capture(P: any, cam: any, gen: any, time: number, q: any): Promise<{ data: Uint8ClampedArray; w: number; h: number }>;
}
export function buildCave(P: any): any;
export function generate(P: any, cache?: any): any;
export const v3: Record<string, (...args: any[]) => any>;
export function clamp(x: number, a: number, b: number): number;
export function lerp(a: number, b: number, t: number): number;
export function rad(deg: number): number;
