import type React from 'react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CopyButton } from '@/components/code';
import { cn } from '@/lib/utils';
import { SITE_VERSION } from '@/lib/api';

const MANAGERS = { npm: 'npm install procedural-gems three', pnpm: 'pnpm add procedural-gems three', yarn: 'yarn add procedural-gems three', bun: 'bun add procedural-gems three' } as const;

export function InstallCommand({ className }: { className?: string }) {
  const [pm, setPm] = useState<keyof typeof MANAGERS>(() => {
    try { const s = localStorage.getItem('pm'); return s && s in MANAGERS ? (s as keyof typeof MANAGERS) : 'npm'; } catch { return 'npm'; }
  });
  const pick = (k: keyof typeof MANAGERS) => { setPm(k); try { localStorage.setItem('pm', k); } catch { /* private mode */ } };
  return (
    <div className={cn('glass w-full max-w-[440px] rounded-xl', className)}>
      <div className="flex items-center gap-0.5 border-b border-line px-1.5 py-1.5" role="tablist" aria-label="Package manager">
        {(Object.keys(MANAGERS) as (keyof typeof MANAGERS)[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={pm === k} onClick={() => pick(k)}
            className={cn('h-6 cursor-pointer rounded-md px-2 font-mono text-[11.5px] text-dim transition-colors hover:text-foreground', pm === k && 'bg-fill-strong text-foreground')}>{k}</button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 py-1.5 pr-1.5 pl-3.5">
        <code className="overflow-x-auto font-mono text-[13px] whitespace-nowrap text-zinc-200"><span className="text-dim select-none">$ </span>{MANAGERS[pm]}</code>
        <CopyButton text={MANAGERS[pm]} event="copy_install" label="Copy install command" />
      </div>
    </div>
  );
}

// clockwise ring around the 7x7 grid, corners removed
const RING = [[0, 2], [0, 3], [0, 4], [1, 5], [2, 6], [3, 6], [4, 6], [5, 5], [6, 4], [6, 3], [6, 2], [5, 1], [4, 0], [3, 0], [2, 0], [1, 1]];
const RING_INDEX = new Map(RING.map(([r, c], i) => [r * 7 + c, i]));

/** LED dot-matrix spinner. Decorative: put the status text next to it. */
export function MatrixSpinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('matrix', className)} style={{ '--s': `${size}px` } as React.CSSProperties} aria-hidden>
      {Array.from({ length: 49 }, (_, k) => {
        const r = Math.floor(k / 7), c = k % 7, ring = RING_INDEX.get(k);
        if ((r === 0 || r === 6) && (c === 0 || c === 6)) return <i key={k} className="x" />;
        return ring === undefined ? <i key={k} /> : <i key={k} className="r" style={{ '--i': ring } as React.CSSProperties} />;
      })}
    </span>
  );
}

/** Fade a block in the first time it scrolls into view. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { el.classList.add('in'); io.disconnect(); } }, { rootMargin: '-8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={cn('reveal', className)} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>{children}</div>;
}

export function SectionHead({ eyebrow, title, children, className }: { eyebrow: string; title: string; children?: ReactNode; className?: string }) {
  return (
    <Reveal className={cn('max-w-[640px]', className)}>
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-3 text-[clamp(26px,3.6vw,40px)] leading-[1.08] font-semibold">{title}</h2>
      {children ? <p className="mt-4 text-[15px] leading-relaxed text-muted">{children}</p> : null}
    </Reveal>
  );
}

export function Footer() {
  return (
    <footer className="relative z-10 border-t border-line">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-3 px-5 py-8 text-[12.5px] text-dim sm:flex-row sm:items-center sm:justify-between">
        <span>procedural-gems is MIT licensed. Built by ZyFou. <span className="font-mono">Site v{SITE_VERSION}</span></span>
        <nav className="flex gap-5" aria-label="Footer">
          <a className="hover:text-foreground" href="#/docs">Docs</a>
          <a className="hover:text-foreground" href="#/playground">Playground</a>
          <a className="hover:text-foreground" href="#/cave">Cave</a>
          <a className="hover:text-foreground" href="#/docs/changelog">Changelog</a>
          <a className="hover:text-foreground" href="#/admin">Admin</a>
        </nav>
      </div>
    </footer>
  );
}
