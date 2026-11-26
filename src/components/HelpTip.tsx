import { CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/** Small "?" button. Tap to show an explanation (works on touch, unlike hover tooltips). */
export function HelpTip({ children, label = 'More info' }: { children: ReactNode; label?: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
        >
          <CircleHelp className="size-4.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" className="w-72 text-sm leading-relaxed">
        <div>{children}</div>
      </PopoverContent>
    </Popover>
  );
}
