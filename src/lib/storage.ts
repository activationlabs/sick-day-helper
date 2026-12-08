import { useEffect, useState } from 'react';

/** Personal and health data stay on this device (localStorage). Only anonymous usage events leave it (see analytics.ts). */
export function useStored<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const parsed = JSON.parse(raw);
      // Merge objects so newly added fields get defaults.
      if (initial && typeof initial === 'object' && !Array.isArray(initial)) return { ...initial, ...parsed };
      return parsed as T;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable (private mode / sandboxed frame): keep working in memory */
    }
  }, [key, value]);
  return [value, setValue];
}

export const KEYS = {
  profile: 'sickday.profile.v1',
  plan: 'sickday.plan.v1',
  log: 'sickday.log.v1',
  accepted: 'sickday.accepted.v2', // v2: consent text mentions anonymous usage data
};
