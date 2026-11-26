import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { track } from '@/lib/api';
import { cn } from '@/lib/utils';

type Lang = 'ts' | 'html' | 'bash' | 'json' | 'glsl' | 'text';

const KEYWORDS = /^(import|from|export|const|let|var|function|return|new|await|async|if|else|for|of|in|class|extends|type|interface|true|false|null|undefined|uniform|varying|void|float|vec[234]|mat[34]|int|bool|struct|npm|npx|pnpm|yarn|bun|git|gh|cd)$/;

// Gem-toned syntax colors: amethyst keywords, emerald strings, topaz numbers, sapphire calls.
const COLOR = {
  comment: 'text-zinc-500 italic',
  keyword: 'text-violet-400',
  string: 'text-emerald-300',
  number: 'text-amber-300',
  call: 'text-sky-300',
  type: 'text-teal-300',
  property: 'text-blue-200',
  tag: 'text-rose-300',
};

// One pass over the source: each match is colored by the group that caught it.
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)|(`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(<\/?[a-zA-Z][\w-]*|\/?>)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$-]*)/g;

const REST = TOKEN.source.slice(TOKEN.source.indexOf('|(`'));
const BASH_TOKEN = new RegExp(String.raw`((?:^|(?<=\s))#[^\n]*)` + REST, 'gm');

export function highlight(code: string, lang: Lang): ReactNode[] {
  if (lang === 'text') return [code];
  const out: ReactNode[] = [];
  let last = 0, key = 0;
  const push = (text: string, cls?: string) => out.push(cls ? <span key={key++} className={cls}>{text}</span> : text);
  for (const m of code.matchAll(lang === 'bash' ? BASH_TOKEN : TOKEN)) {
    const i = m.index!;
    if (i > last) push(code.slice(last, i));
    const text = code.slice(i, i + m[0].length);
    const rest = code.slice(i + m[0].length);
    if (m[1]) push(text, COLOR.comment);
    else if (m[2]) push(text, COLOR.string);
    else if (m[3]) push(text, lang === 'html' ? COLOR.tag : undefined);
    else if (m[4]) push(text, COLOR.number);
    else if (KEYWORDS.test(text)) push(text, COLOR.keyword);
    else if (/^[A-Z]/.test(text)) push(text, COLOR.type);
    else if (m[5]) push(text, COLOR.call);
    // object keys in scripts, attribute names in markup
    else if ((lang === 'html' ? /^=["'{]/ : /^\??:/).test(rest)) push(text, COLOR.property);
    else push(text);
    last = i + m[0].length;
  }
  if (last < code.length) push(code.slice(last));
  return out;
}

export function CopyButton({ text, event, className, label }: { text: string; event?: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      if (event) track(event);
      setTimeout(() => setDone(false), 1600);
    } catch { /* clipboard refused: leave the button as it is */ }
  };
  return (
    <button type="button" onClick={copy} aria-label={label ?? 'Copy to clipboard'} title={done ? 'Copied' : label ?? 'Copy'}
      className={cn('inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-dim transition-colors hover:bg-fill hover:text-foreground', className)}>
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export function CodeBlock({ code, lang = 'ts', title, className, event }: { code: string; lang?: Lang; title?: string; className?: string; event?: string }) {
  const text = code.replace(/^\n+|\s+$/g, '');
  return (
    <div className={cn('glass group relative overflow-hidden rounded-xl', className)}>
      {title ? (
        <div className="flex h-9 items-center justify-between border-b border-line pr-1 pl-3.5">
          <span className="font-mono text-[11.5px] text-dim">{title}</span>
          <CopyButton text={text} event={event} />
        </div>
      ) : (
        <CopyButton text={text} event={event} className="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" />
      )}
      <pre className="overflow-x-auto px-3.5 py-3 font-mono text-[12.5px] leading-[1.7] text-zinc-300"><code>{highlight(text, lang)}</code></pre>
    </div>
  );
}

export function InlineCode({ children }: { children: ReactNode }) {
  return <code className="rounded-[5px] border border-line bg-fill px-1.5 py-px font-mono text-[0.88em] text-zinc-200">{children}</code>;
}
