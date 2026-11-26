// shadcn-pattern primitives on Radix, restyled for the glass panels.
import { Dialog as DialogPrimitive, Select as SelectPrimitive, Slider as SliderPrimitive, Switch as SwitchPrimitive, Tabs as TabsPrimitive } from 'radix-ui';
import { Check, ChevronDown, X } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn('inline-flex items-center gap-0.5 rounded-[10px] bg-fill p-[3px]', className)} {...props} />;
}

export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 text-[12.5px] font-medium text-dim transition-colors hover:text-foreground data-[state=active]:bg-white/92 data-[state=active]:text-[#0a0a0b] [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

export function Slider({ className, ...props }: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root className={cn('relative flex h-4 w-full cursor-pointer touch-none items-center select-none', className)} {...props}>
      <SliderPrimitive.Track className="relative h-1 grow overflow-hidden rounded-full bg-fill-strong">
        <SliderPrimitive.Range className="absolute h-full bg-zinc-100" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block size-3.5 rounded-full border-[1.5px] border-zinc-100 bg-[#0a0a0b] shadow-[0_1px_4px_rgba(0,0,0,0.6)] transition-transform hover:scale-115" />
    </SliderPrimitive.Root>
  );
}

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root className={cn('relative h-5 w-9 shrink-0 cursor-pointer rounded-full bg-fill-strong transition-colors data-[state=checked]:bg-zinc-100', className)} {...props}>
      <SwitchPrimitive.Thumb className="block size-3.5 translate-x-[3px] rounded-full bg-zinc-200 transition-transform data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-[#0a0a0b]" />
    </SwitchPrimitive.Root>
  );
}

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  id?: string;
  'aria-label'?: string;
}

export function Select({ value, onValueChange, options, className, id, ...rest }: SelectProps) {
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={rest['aria-label']}
        className={cn('flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-line bg-fill pr-2 pl-2.5 text-left text-[13px] hover:border-line-strong', className)}
      >
        <span className="truncate"><SelectPrimitive.Value /></span>
        <SelectPrimitive.Icon><ChevronDown className="size-4 text-dim" /></SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content position="popper" sideOffset={4} className="glass-solid z-50 max-h-72 min-w-(--radix-select-trigger-width) overflow-hidden rounded-[10px]">
          <SelectPrimitive.Viewport className="p-1">
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                className="flex h-[30px] cursor-pointer items-center justify-between gap-3 rounded-sm px-2 text-[13px] outline-none data-[highlighted]:bg-fill-strong"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator><Check className="size-3.5" /></SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({ className, children, title, description, ...props }: React.ComponentProps<typeof DialogPrimitive.Content> & { title: string; description?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        className={cn('glass-solid fixed top-1/2 left-1/2 z-50 flex max-h-[86vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-xl p-5 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95', className)}
        {...props}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogPrimitive.Title className="text-[15px] font-semibold">{title}</DialogPrimitive.Title>
            {description ? <DialogPrimitive.Description className="mt-0.5 text-[13px] text-muted">{description}</DialogPrimitive.Description> : null}
          </div>
          <DialogPrimitive.Close className="cursor-pointer rounded-md p-1 text-dim hover:bg-fill hover:text-foreground" aria-label="Close"><X className="size-4" /></DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn('h-8 w-full min-w-0 rounded-md border border-line bg-fill px-2.5 text-[13px] placeholder:text-dim hover:border-line-strong', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn('min-h-24 w-full rounded-md border border-line bg-fill px-2.5 py-2 font-mono text-[12.5px] leading-relaxed placeholder:text-dim hover:border-line-strong', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function Badge({ className, tone = 'default', ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: 'default' | 'solid' | 'dim' }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1.5 rounded-full border px-2 font-mono text-[11px] tabular whitespace-nowrap',
        tone === 'solid' ? 'border-transparent bg-foreground text-[#0a0a0b]' : tone === 'dim' ? 'border-line text-dim' : 'border-line bg-fill text-muted',
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('glass rounded-xl', className)} {...props} />;
}
