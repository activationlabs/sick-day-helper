import type { Severity } from './types';

/** Tailwind classes per severity level. */
export const SEV: Record<Severity, { label: string; card: string; text: string; soft: string; dot: string }> = {
  emergency: {
    label: 'Emergency',
    card: 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/50',
    text: 'text-red-700 dark:text-red-400',
    soft: 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200',
    dot: 'bg-red-500',
  },
  urgent: {
    label: 'Urgent',
    card: 'border-orange-300 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/50',
    text: 'text-orange-700 dark:text-orange-400',
    soft: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-200',
    dot: 'bg-orange-500',
  },
  action: {
    label: 'Action needed',
    card: 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/50',
    text: 'text-amber-700 dark:text-amber-400',
    soft: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
    dot: 'bg-amber-500',
  },
  monitor: {
    label: 'Keep watching',
    card: 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50',
    text: 'text-emerald-700 dark:text-emerald-400',
    soft: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
    dot: 'bg-emerald-500',
  },
};
