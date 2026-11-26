import {
  Ambulance,
  Backpack,
  Candy,
  Clock,
  CupSoda,
  Droplet,
  Droplets,
  Eye,
  Frown,
  Hospital,
  Phone,
  RefreshCw,
  Repeat,
  Siren,
  Syringe,
  Timer,
  TrendingUp,
  Undo2,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ActionIcon as Key } from '@/lib/types';

const ICONS: Record<Key, { Icon: LucideIcon; tone: string }> = {
  insulin: { Icon: Syringe, tone: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  repeat: { Icon: Repeat, tone: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  basal: { Icon: TrendingUp, tone: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300' },
  change: { Icon: RefreshCw, tone: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' },
  clock: { Icon: Clock, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
  timer: { Icon: Timer, tone: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300' },
  blood: { Icon: Droplet, tone: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300' },
  fluids: { Icon: Droplets, tone: 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' },
  food: { Icon: Utensils, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  sugar: { Icon: Candy, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  juice: { Icon: CupSoda, tone: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' },
  phone: { Icon: Phone, tone: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  hospital: { Icon: Hospital, tone: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  ambulance: { Icon: Ambulance, tone: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  sos: { Icon: Siren, tone: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300' },
  vomit: { Icon: Frown, tone: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300' },
  bag: { Icon: Backpack, tone: 'bg-muted text-muted-foreground' },
  eye: { Icon: Eye, tone: 'bg-muted text-muted-foreground' },
  back: { Icon: Undo2, tone: 'bg-muted text-muted-foreground' },
};

export function ActionIcon({ icon, className }: { icon: Key; className?: string }) {
  const { Icon, tone } = ICONS[icon];
  return (
    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', tone, className)}>
      <Icon className="size-5" />
    </span>
  );
}
