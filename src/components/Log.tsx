import { BellRing, CalendarPlus, Check, ClipboardList, Copy, Mail, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SEV } from '@/lib/severity';
import type { LogEntry, Profile } from '@/lib/types';
import { track } from '@/lib/analytics';
import { downloadIcs, googleCalendarHref, reminderFor } from '@/lib/reminder';
import { gmailHref, isIOS, mailtoHref, shareSubject, shareText } from '@/lib/share';
import { cn } from '@/lib/utils';
import { episodePoints, hasReadings, TrendCharts } from './TrendChart';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

function ketoneText(e: LogEntry) {
  const k = e.input.ketones;
  return k.kind === 'blood' ? `${k.value}` : k.kind === 'urine' ? `urine ${k.level}` : '—';
}

export function NextCheck({ log, name = '' }: { log: LogEntry[]; name?: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [added, setAdded] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const last = log[0];
  if (!last || !last.recheckMinutes) return null;
  const due = new Date(last.time).getTime() + last.recheckMinutes * 60_000;
  if (now - due > 6 * 3600_000) return null; // stale episode
  const mins = Math.round((due - now) / 60_000);
  const overdue = mins <= 0;
  const reminder = reminderFor(due, name);
  const at = new Date(due).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-xl border px-4 py-3',
        overdue
          ? 'border-orange-300 bg-orange-50 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200'
          : 'bg-card',
      )}
    >
      <BellRing className={cn('size-5 shrink-0', overdue ? 'text-orange-600' : 'text-violet-600')} />
      <div className="min-w-0 flex-1 leading-tight">
        {overdue ? (
          <b>Check due now</b>
        ) : (
          <>
            Next check in{' '}
            <b className="whitespace-nowrap">
              {mins >= 60 ? `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}` : `${mins} min`}
            </b>
          </>
        )}
        <div className="text-sm text-muted-foreground">at {at}</div>
      </div>
      {!overdue && (
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 shrink-0">
              {added ? <Check /> : <CalendarPlus />} {added ? 'Added' : 'Remind me'}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60">
            <div className="grid gap-2">
              <div className="text-xs text-muted-foreground">Add a calendar alarm for {at}</div>
              <Button
                onClick={() => {
                  downloadIcs(reminder);
                  track('reminder_added', { via: 'ics' });
                  setAdded(true);
                }}
              >
                <CalendarPlus /> Phone calendar
              </Button>
              <Button variant="outline" asChild>
                <a
                  href={googleCalendarHref(reminder)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    track('reminder_added', { via: 'google' });
                    setAdded(true);
                  }}
                >
                  Google Calendar
                </a>
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** Plain envelope "M" mark, drawn in the button's text colour (no Google logo). */
function GmailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 7l10 7 10-7" />
      <path d="M2 19V9M22 19V9" />
    </svg>
  );
}

export function Log({ log, setLog, profile }: { log: LogEntry[]; setLog: (l: LogEntry[]) => void; profile: Profile }) {
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const trend = episodePoints(log);

  const text = shareText(log, profile);
  const subject = shareSubject(profile);
  const canShare = typeof navigator.share === 'function';
  const ios = isIOS();

  const share = async () => {
    if (canShare) {
      try {
        await navigator.share({ title: subject, text });
        track('log_shared', { via: 'share_sheet', entries: log.length });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await navigator.clipboard.writeText(text);
    track('log_shared', { via: 'clipboard', entries: log.length });
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!log.length) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
          <ClipboardList className="size-10" />
          <div className="font-medium text-foreground">No checks yet</div>
          <div className="text-sm">Saved checks show up here.</div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <NextCheck log={log} name={profile.childName} />
      {hasReadings(trend) && (
        <Card>
          <CardContent>
            <TrendCharts pts={trend} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="grid gap-2">
          <div className="text-sm font-medium">Send sick day log</div>
          <div className="grid grid-cols-3 gap-2">
            <Button asChild className="h-12">
              <a
                href={gmailHref(profile.carerEmail, subject, text, ios)}
                target={ios ? undefined : '_blank'}
                rel="noreferrer"
                onClick={() => track('log_shared', { via: 'gmail', entries: log.length })}
              >
                <GmailIcon /> Gmail
              </a>
            </Button>
            <Button asChild variant="outline" className="h-12">
              <a href={mailtoHref(profile.carerEmail, subject, text)} onClick={() => track('log_shared', { via: 'email', entries: log.length })}>
                <Mail /> Mail app
              </a>
            </Button>
            <Button variant="outline" className="h-12" onClick={share}>
              {copied ? (
                'Copied'
              ) : canShare ? (
                <>
                  <Share2 /> More
                </>
              ) : (
                <>
                  <Copy /> Copy
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      {log.map((e) => {
        const sev = SEV[e.severity];
        return (
          <Card key={e.id} className="relative overflow-hidden">
            <span className={cn('absolute inset-y-0 left-0 w-1.5', sev.dot)} />
            <CardContent className="grid gap-2 pl-5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{time(e.time)}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete entry"
                  className="text-muted-foreground"
                  onClick={() => setLog(log.filter((x) => x.id !== e.id))}
                >
                  <Trash2 />
                </Button>
              </div>
              <span className={cn('w-fit rounded-full border px-2 py-0.5 text-xs font-medium', sev.soft)}>
                {e.title}
              </span>
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Glucose" value={e.input.glucose || '—'} />
                <Stat label="Ketones" value={ketoneText(e)} />
                <Stat label="Gave" value={e.doseGiven ? `${e.doseGiven} u` : '—'} />
              </div>
              {e.note && <div className="text-sm text-muted-foreground">{e.note}</div>}
            </CardContent>
          </Card>
        );
      })}
      <Button variant="ghost" className="text-muted-foreground" onClick={() => setConfirmClear(true)}>
        Clear log
      </Button>

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent className="max-w-xs sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Clear the whole log?</DialogTitle>
            <DialogDescription>This can’t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setLog([]);
                setConfirmClear(false);
              }}
            >
              Clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg bg-muted/60 py-1.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}
