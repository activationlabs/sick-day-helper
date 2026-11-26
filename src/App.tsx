import { ClipboardList, HeartPulse, Phone, Settings, Stethoscope } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Call000 } from './components/Call000';
import { Check } from './components/Check';
import { HelpTip } from './components/HelpTip';
import { Log, NextCheck } from './components/Log';
import { Setup } from './components/Setup';
import { DEFAULT_PLAN, DEFAULT_PROFILE, SOURCE } from './lib/guidelines';
import { KEYS, useStored } from './lib/storage';
import type { LogEntry, PlanSettings, Profile } from './lib/types';
import { cn } from './lib/utils';

type Tab = 'check' | 'log' | 'setup';

const TABS = [
  { id: 'check', Icon: Stethoscope, label: 'Check' },
  { id: 'log', Icon: ClipboardList, label: 'Log' },
  { id: 'setup', Icon: Settings, label: 'Setup' },
] as const;

export default function App() {
  const [accepted, setAccepted] = useStored<boolean>(KEYS.accepted, false);
  const [profile, setProfile] = useStored<Profile>(KEYS.profile, DEFAULT_PROFILE);
  const [plan, setPlan] = useStored<PlanSettings>(KEYS.plan, DEFAULT_PLAN);
  const [log, setLog] = useStored<LogEntry[]>(KEYS.log, []);
  const [tab, setTab] = useState<Tab>(profile.tdd ? 'check' : 'setup');
  const [checkKey, setCheckKey] = useState(0);

  // Start every tab at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  if (!accepted) {
    return (
      <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center p-4">
        <Card>
          <CardContent className="grid gap-5 py-2">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950">
              <HeartPulse className="size-6" />
            </div>
            <div className="grid gap-1">
              <h1 className="text-2xl font-semibold">Sick Day Helper</h1>
              <p className="text-muted-foreground">Step-by-step help when a child with type 1 diabetes is unwell.</p>
            </div>
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <b>A guide, not medical advice.</b> Follow your diabetes team’s plan. Worried? Call your team or 000.
            </div>
            <Button className="h-12 text-base" onClick={() => setAccepted(true)}>
              I understand
            </Button>
            <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              Data stays on this phone
              <HelpTip>Nothing is sent anywhere. Based on the {SOURCE.name}.</HelpTip>
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="sticky top-0 z-20 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <HeartPulse className="size-5 shrink-0 text-red-600" />
            <span className="truncate font-semibold">{profile.childName || 'Sick Day Helper'}</span>
          </div>
          {profile.teamPhone && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="lg" className="rounded-full">
                  <Phone /> Team
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-60">
                <div className="grid gap-2">
                  <div className="text-xs text-muted-foreground">Diabetes team</div>
                  <div className="text-lg font-semibold tabular-nums">{profile.teamPhone}</div>
                  <Button asChild size="lg">
                    <a href={`tel:${profile.teamPhone.replace(/\s/g, '')}`}>
                      <Phone /> Call
                    </a>
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          )}
          <Call000 size="lg" className="rounded-full" />
        </div>
      </header>

      <main className="mx-auto flex max-w-xl flex-col gap-3 px-4 pt-4 pb-28">
        {tab === 'check' && (
          <>
            <NextCheck log={log} />
            <Check
              key={checkKey}
              profile={profile}
              plan={plan}
              log={log}
              onEditSetup={() => setTab('setup')}
              onSave={(e) => {
                setLog((l) => [e, ...l]);
                setCheckKey((k) => k + 1);
                setTab('log');
              }}
            />
          </>
        )}
        {tab === 'log' && <Log log={log} setLog={setLog} profile={profile} />}
        {tab === 'setup' && (
          <Setup profile={profile} setProfile={setProfile} plan={plan} setPlan={setPlan} onDone={() => setTab('check')} />
        )}
        <p className="mt-4 flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
          Guide only · ADEA / NDSS 2026
          <HelpTip>
            Always follow your diabetes team’s advice. Based on the{' '}
            <a className="underline" href={SOURCE.url} target="_blank" rel="noreferrer">
              {SOURCE.name}
            </a>
            .
          </HelpTip>
        </p>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {TABS.map(({ id, Icon, label }) => {
            const on = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={on ? 'page' : undefined}
                onClick={() => {
                  if (id === 'check' && tab === 'check') setCheckKey((k) => k + 1);
                  setTab(id);
                }}
                className={cn(
                  'flex flex-col items-center gap-1 py-2.5 text-xs font-medium transition-colors',
                  on ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <span className={cn('rounded-full px-4 py-1 transition-colors', on && 'bg-muted')}>
                  <Icon className="size-5" />
                </span>
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
