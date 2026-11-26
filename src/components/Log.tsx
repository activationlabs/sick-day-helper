import { BellRing, ClipboardList, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { cn } from '@/lib/utils';
import { episodePoints, TrendCharts } from './TrendChart';

const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

function ketoneText(e: LogEntry) {
  const k = e.input.ketones;
  return k.kind === 'blood' ? `${k.value}` : k.kind === 'urine' ? `urine ${k.level}` : '—';
}

function summaryText(log: LogEntry[], profile: Profile) {
  return [
    `Sick day log${profile.childName ? ` – ${profile.childName}` : ''}`,
    `${profile.method === 'pump' ? `Pump${profile.pumpModel ? ` (${profile.pumpModel})` : ''}` : 'Injections'} · TDD ${profile.tdd ?? '?'} u`,
    '',
    ...log
      .slice()
      .reverse()
      .map(
        (e) =>
          `${time(e.time)}: BG ${e.input.glucose || '—'}, ketones ${ketoneText(e)} → ${e.title}` +
          (e.doseGiven ? ` · gave ${e.doseGiven} u` : '') +
          (e.note ? ` · ${e.note}` : ''),
      ),
  ].join('\n');
}

export function NextCheck({ log }: { log: LogEntry[] }) {
  const [now, setNow] = useState(() => Date.now());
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
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-xl border px-4 py-3',
        overdue
          ? 'border-orange-300 bg-orange-50 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200'
          : 'bg-card',
      )}
    >
      <BellRing className={cn('size-5', overdue ? 'text-orange-600' : 'text-violet-600')} />
      <div className="flex-1">
        {overdue ? (
          <b>Check due now</b>
        ) : (
          <>
            Next check in <b>{mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`}</b>
          </>
        )}
      </div>
      <span className="text-sm text-muted-foreground">
        {new Date(due).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
      </span>
    </div>
  );
}

export function Log({ log, setLog, profile }: { log: LogEntry[]; setLog: (l: LogEntry[]) => void; profile: Profile }) {
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const trend = episodePoints(log);

  const share = async () => {
    const text = summaryText(log, profile);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Sick day log', text });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await navigator.clipboard.writeText(text);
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
      <NextCheck log={log} />
      {trend.length > 1 && (
        <Card>
          <CardContent>
            <TrendCharts pts={trend} />
          </CardContent>
        </Card>
      )}
      <Button className="h-12 text-base" onClick={share}>
        <Share2 /> {copied ? 'Copied' : 'Share with team / carer'}
      </Button>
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
