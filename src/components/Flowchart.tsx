import { ChevronDown } from 'lucide-react';
import { SEV } from '@/lib/severity';
import type { Assessment } from '@/lib/types';
import { cn } from '@/lib/utils';

const Arrow = () => <ChevronDown className="mx-auto my-1 size-4 text-muted-foreground" aria-hidden />;

/** Vertical decision flow: every question shows all options, the chosen path is highlighted. */
export function Flowchart({ a }: { a: Assessment }) {
  const sev = SEV[a.severity];
  return (
    <div className="flex flex-col" aria-label="Decision flowchart">
      <div className="mx-auto rounded-full border px-4 py-1.5 text-sm font-medium">Start</div>
      {a.flow.map((step) => (
        <div key={step.id}>
          <Arrow />
          <div className="rounded-xl border border-dashed p-3">
            <div className="mb-2 text-center text-sm font-semibold">{step.question}</div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {step.options.map((o) => {
                const chosen = o.id === step.chosen;
                return (
                  <span
                    key={o.id}
                    aria-current={chosen ? 'step' : undefined}
                    className={cn(
                      'rounded-md border px-2 py-1 text-xs',
                      chosen ? cn('font-semibold', sev.soft) : 'text-muted-foreground/60',
                    )}
                  >
                    {o.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      ))}
      <Arrow />
      <div className={cn('rounded-xl border-2 p-3 text-center text-sm font-semibold', sev.soft)}>{a.title}</div>
    </div>
  );
}
