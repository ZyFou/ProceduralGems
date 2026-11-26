import { useEffect, useState } from 'react';
import { PACKAGE_VERSION, REPO_URL, api } from '@/lib/api';
import { href } from '@/lib/router';
import { cn } from '@/lib/utils';

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className={cn('size-[22px]', className)} aria-hidden>
      <path d="M8.5 4h7L20 9.5 12 20.5 4 9.5z" /><path d="M4 9.5h16" /><path d="M12 20.5l-3-11L12 4l3 5.5z" />
    </svg>
  );
}

export function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('size-4', className)} aria-hidden>
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
    </svg>
  );
}

const LINKS = [
  { page: 'docs', label: 'Docs', to: '/docs' },
  { page: 'playground', label: 'Playground', to: '/playground' },
  { page: 'cave', label: 'Cave', to: '/cave' },
  { page: 'examples', label: 'Examples', to: '/docs/examples' },
];

export function Nav({ page }: { page: string }) {
  const [version, setVersion] = useState(PACKAGE_VERSION);
  useEffect(() => { api.versions().then((v) => { if (v.latest) setVersion(v.latest); }).catch(() => { /* static fallback */ }); }, []);
  return (
    <header className="pointer-events-none fixed inset-x-0 top-4 z-40 flex justify-center px-3">
      <nav className="glass float-shadow pointer-events-auto flex h-12 max-w-full items-center gap-1 rounded-xl pr-1.5 pl-3.5" aria-label="Main">
        <a href={href('/')} className="mr-2 flex items-center gap-2.5 rounded-md" aria-label="procedural-gems home">
          <Mark />
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">procedural-gems</span>
        </a>
        <a href={href('/docs/changelog')} className="mr-1 hidden h-[22px] items-center rounded-full border border-line px-2 font-mono text-[11px] text-dim transition-colors hover:text-foreground md:inline-flex" title="Changelog">v{version}</a>
        <span className="mx-1 hidden h-5 w-px bg-line md:block" />
        {LINKS.map((l) => (
          <a key={l.page} href={href(l.to)} aria-current={page === l.page ? 'page' : undefined}
            className={cn('flex h-8 items-center rounded-md px-2.5 text-[13px] text-muted transition-colors hover:text-foreground', page === l.page && 'bg-fill text-foreground', l.page === 'examples' && 'hidden sm:flex')}>
            {l.label}
          </a>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-fill hover:text-foreground"><GithubIcon /></a>
      </nav>
    </header>
  );
}
