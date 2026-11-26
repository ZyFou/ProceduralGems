// Still thumbnails. All of them share one off-screen WebGL context, rendered one per idle slot,
// so a gallery of thirty gems costs one context and never blocks scrolling.
import { useEffect, useRef, useState } from 'react';
import type { GemOptions } from 'procedural-gems';
import { createSnapshotter, type SnapshotOptions, type Snapshotter } from 'procedural-gems/export';
import { cn } from '@/lib/utils';

let snap: Snapshotter | null = null;
let failed = false;
let release = 0;
const queue: (() => void)[] = [];
let running = false;

function pump(): void {
  if (running) return;
  const job = queue.shift();
  if (!job) {
    // give the context back once the page has been quiet for a while
    clearTimeout(release);
    release = window.setTimeout(() => { snap?.dispose(); snap = null; }, 4000);
    return;
  }
  running = true;
  setTimeout(() => { try { job(); } finally { running = false; pump(); } }, 0);
}

function draw(options: SnapshotOptions, canvas: HTMLCanvasElement): boolean {
  if (failed) return false;
  try {
    clearTimeout(release);
    snap ??= createSnapshotter();
    snap.render(options, canvas);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

export interface GemThumbProps extends GemOptions {
  /** Rendered size in device pixels (square). */
  pixels?: number;
  rotation?: [number, number, number];
  fit?: number;
  className?: string;
  label?: string;
}

export function GemThumb({ pixels = 256, rotation, fit, className, label, ...options }: GemThumbProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const key = JSON.stringify([options, pixels, rotation, fit]);

  useEffect(() => {
    const canvas = ref.current!;
    let cancelled = false, queued = false;
    const job = () => { if (!cancelled && draw({ ...options, width: pixels, height: pixels, rotation, fit }, canvas)) setReady(true); };
    // only spend GPU time on thumbnails that are about to be seen
    const io = new IntersectionObserver((entries) => {
      if (queued || !entries.some((e) => e.isIntersecting)) return;
      queued = true;
      queue.push(job);
      pump();
    }, { rootMargin: '300px' });
    io.observe(canvas);
    return () => { cancelled = true; io.disconnect(); const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1); };
    // `key` captures every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <canvas ref={ref} width={pixels} height={pixels} role="img" aria-label={label ?? 'Rendered gem'} className={cn('size-full transition-opacity duration-500', ready ? 'opacity-100' : 'opacity-0', className)} />;
}
