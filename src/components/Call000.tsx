import { Construction, Phone } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { track } from '@/lib/analytics';
import { DEMO_MODE } from '@/lib/guidelines';
import { cn } from '@/lib/utils';

/** "Call 000" button. In the prototype it does not dial: it opens a "demo only" dialog. */
export function Call000({ className, size }: { className?: string; size?: ComponentProps<typeof Button>['size'] }) {
  const [open, setOpen] = useState(false);
  const cls = cn('bg-red-600 text-white hover:bg-red-700 shadow-sm', className);

  if (!DEMO_MODE) {
    return (
      <Button asChild size={size} className={cls}>
        <a href="tel:000" onClick={() => track('call_000_tapped')}>
          <Phone /> Call 000
        </a>
      </Button>
    );
  }

  return (
    <>
      <Button size={size} className={cls} onClick={() => {
          track('call_000_tapped', { demo: true });
          setOpen(true);
        }}
      >
        <Phone /> Call 000
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xs text-center sm:max-w-sm" showCloseButton={false}>
          <DialogHeader className="items-center text-center">
            <div className="mb-1 flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Construction className="size-6" />
            </div>
            <DialogTitle>Demo only</DialogTitle>
            <DialogDescription>
              In the live app this button calls 000 straight away. This demo doesn’t make calls. In a real emergency,
              dial 000.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button className="w-full" onClick={() => setOpen(false)}>
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
