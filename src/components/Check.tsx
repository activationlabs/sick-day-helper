import { ArrowLeft, CircleCheck, Clock, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { track } from '@/lib/analytics';
import { assess } from '@/lib/engine';
import { RED_FLAGS } from '@/lib/guidelines';
import { SEV } from '@/lib/severity';
import type { CheckInput, KetoneReading, LogEntry, PlanSettings, Profile, RedFlag, UrineKetone } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ActionIcon } from './ActionIcon';
import { Call000 } from './Call000';
import { Flowchart } from './Flowchart';
import { HelpTip } from './HelpTip';
import { NumInput } from './NumInput';
import { Segmented } from './Segmented';
import { setBusy } from '@/lib/update';
import { episodePoints, hasReadings, TrendCharts } from './TrendChart';

interface Props {
  profile: Profile;
  plan: PlanSettings;
  log: LogEntry[];
  onSave: (e: LogEntry) => void;
  onEditSetup: () => void;
}

type KMode = 'blood' | 'urine' | 'none';
const URINE: UrineKetone[] = ['negative', 'trace', 'small', 'moderate', 'large'];
const URINE_LABEL: Record<UrineKetone, string> = {
  negative: 'Neg',
  trace: 'Trace',
  small: 'Small',
  moderate: 'Mod',
  large: 'Large',
};

/** Extra doses already given in this episode: entries in the last 5 h where a dose was recorded. */
function recentDoses(log: LogEntry[]): number {
  const cutoff = Date.now() - 5 * 3600_000;
  return log.filter((e) => new Date(e.time).getTime() > cutoff && (e.doseGiven ?? 0) > 0).length;
}

const fmtUnits = (n: number) => +n.toFixed(2);
const COUNT_OPTS = [
  { value: '0', label: '0' },
  { value: '1', label: '1' },
  { value: '2', label: '2+' },
];

function BigNumber({
  value,
  onValue,
  unit,
  placeholder,
  autoFocus,
  label,
}: {
  value: string;
  onValue: (v: string) => void;
  unit: string;
  placeholder: string;
  autoFocus?: boolean;
  label: string;
}) {
  return (
    <div className="relative">
      <NumInput
        className="h-14 pr-20 text-2xl font-semibold md:text-2xl"
        value={value}
        onValue={onValue}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={label}
      />
      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm text-muted-foreground">
        {unit}
      </span>
    </div>
  );
}

export function Check({ profile, plan, log, onSave, onEditSetup }: Props) {
  const [step, setStep] = useState<'flags' | 'numbers' | 'result'>('flags');
  const [flags, setFlags] = useState<RedFlag[]>([]);
  const [flagsOpen, setFlagsOpen] = useState(false);
  const [glucose, setGlucose] = useState('');
  const [kMode, setKMode] = useState<KMode>('blood');
  const [kBlood, setKBlood] = useState('');
  const [kUrine, setKUrine] = useState<UrineKetone>('negative');
  const [extraDoses, setExtraDoses] = useState(() => Math.min(recentDoses(log), 2));
  const [hypoTx, setHypoTx] = useState(0);
  const [doseGiven, setDoseGiven] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // Something entered and not saved yet: an app update must ask before reloading.
  const entering = step !== 'flags' || flags.length > 0 || glucose !== '' || kBlood !== '' || doseGiven !== '' || note !== '';
  useEffect(() => {
    setBusy('check', entering);
    return () => setBusy('check', false);
  }, [entering]);

  const ketones: KetoneReading =
    kMode === 'blood'
      ? kBlood === ''
        ? { kind: 'none' } // not entered (e.g. danger-sign path skips the numbers)
        : { kind: 'blood', value: Number(kBlood) }
      : kMode === 'urine'
        ? { kind: 'urine', level: kUrine }
        : { kind: 'none' };

  const input: CheckInput = {
    glucose: Number(glucose),
    ketones,
    redFlags: flags,
    extraDosesGiven: extraDoses,
    hypoTreatmentsGiven: hypoTx,
  };

  const a = assess(input, profile, plan);
  const g = Number(glucose);
  const numbersValid =
    glucose !== '' && g > 0 && g < 40 && (kMode !== 'blood' || (kBlood !== '' && Number(kBlood) >= 0 && Number(kBlood) < 15));

  // Anonymous: bands and outcome only, never the readings themselves.
  const resultProps = {
    severity: a.severity,
    result: a.title,
    glucose_band: a.glucoseBand,
    ketone_band: a.ketoneBand,
    ketone_test: ketones.kind,
    danger_signs: flags.join(',') || 'none',
    extra_doses_before: extraDoses,
    hypo_treatments_before: hypoTx,
    method: profile.method,
    pump_model: profile.method === 'pump' ? profile.pumpModel || 'unset' : null,
    auto_mode: profile.method === 'pump' ? profile.hybridClosedLoop : null,
    dose_suggested: a.dose !== null,
  };
  useEffect(() => {
    if (step === 'result') track('check_result', resultProps);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit to the result
  }, [step]);

  const goBackFromResult = () => {
    if (flags.length) {
      setFlags((f) => f.filter((x) => x !== 'unspecified'));
      setStep('flags');
    } else {
      setStep('numbers');
    }
  };

  const save = () => {
    track('check_saved', { ...resultProps, dose_given: doseGiven !== '' && Number(doseGiven) > 0, has_note: note !== '' });
    onSave({
      id: crypto.randomUUID(),
      time: new Date().toISOString(),
      input,
      severity: a.severity,
      title: a.title,
      dose: a.dose,
      doseGiven: doseGiven === '' ? null : Number(doseGiven),
      note,
      recheckMinutes: a.recheckMinutes,
    });
  };

  const usingBar = (
    <div className="flex items-center justify-between px-1 text-sm text-muted-foreground">
      <span>
        <span className="font-medium text-foreground">
          {profile.method === 'pump' ? profile.pumpModel || 'Pump' : 'Pens'}
        </span>{' '}
        · TDD <span className="font-medium text-foreground">{profile.tdd ?? '—'} u</span>
      </span>
      <Button variant="link" size="sm" className="h-auto p-0" onClick={onEditSetup}>
        Change
      </Button>
    </div>
  );

  // ---------- STEP: danger signs ----------
  if (step === 'flags') {
    return (
      <div className="flex flex-col gap-3">
        {usingBar}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-1">
              <CardTitle className="text-xl">{flagsOpen ? 'Which ones?' : 'Any danger signs?'}</CardTitle>
              <HelpTip>
                These need urgent medical help. A cold, fever or feeling sick on its own is <b>not</b> a danger sign:
                tap <b>No</b>.
              </HelpTip>
            </div>
            {flagsOpen && <p className="text-sm text-muted-foreground">Tap all that apply, or skip.</p>}
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2">
              {RED_FLAGS.map((f) => {
                const on = flags.includes(f.id);
                const inner = (
                  <>
                    <span className="text-2xl leading-none" aria-hidden>
                      {f.icon}
                    </span>
                    <span className="text-sm leading-tight font-medium">{f.short}</span>
                  </>
                );
                const base = 'flex min-h-16 items-center gap-2.5 rounded-xl border p-3 text-left';
                return flagsOpen ? (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFlags(on ? flags.filter((x) => x !== f.id) : [...flags, f.id])}
                    className={cn(
                      base,
                      'relative transition-colors',
                      on ? 'border-red-400 bg-red-50 ring-2 ring-red-400/40 dark:bg-red-950/50' : 'hover:bg-muted',
                    )}
                  >
                    {inner}
                    {on && <CircleCheck className="absolute top-1.5 right-1.5 size-4 text-red-600" aria-hidden />}
                  </button>
                ) : (
                  <div key={f.id} className={cn(base, 'border-transparent bg-muted/60')}>
                    {inner}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {!flagsOpen ? (
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="outline"
              className="h-14 border-red-300 text-base text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-800 dark:text-red-400"
              onClick={() => setFlagsOpen(true)}
            >
              <TriangleAlert /> Yes
            </Button>
            <Button className="h-14 text-base" onClick={() => setStep('numbers')}>
              No
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <Button
              variant="outline"
              className="h-14 px-5"
              aria-label="Back"
              onClick={() => {
                setFlags([]);
                setFlagsOpen(false);
              }}
            >
              <ArrowLeft />
            </Button>
            <Button
              className="h-14 bg-red-600 text-base text-white hover:bg-red-700"
              onClick={() => {
                // Never block in an emergency: no pick still means "danger signs present".
                if (!flags.length) setFlags(['unspecified']);
                setStep('result');
              }}
            >
              What to do
            </Button>
          </div>
        )}
      </div>
    );
  }

  // ---------- STEP: numbers ----------
  if (step === 'numbers') {
    return (
      <div className="flex flex-col gap-3">
        {usingBar}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-1">
              <CardTitle className="text-lg">Glucose</CardTitle>
              <HelpTip>Using a CGM? Confirm with a finger prick before acting on a high or low.</HelpTip>
            </div>
          </CardHeader>
          <CardContent>
            <BigNumber value={glucose} onValue={setGlucose} unit="mmol/L" placeholder="0.0" autoFocus label="Glucose" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-1">
              <CardTitle className="text-lg">Ketones</CardTitle>
              <HelpTip>Blood ketone strips are more accurate than urine strips.</HelpTip>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Segmented
              value={kMode}
              onChange={setKMode}
              options={[
                { value: 'blood', label: 'Blood' },
                { value: 'urine', label: 'Urine' },
                { value: 'none', label: 'Not tested' },
              ]}
            />
            {kMode === 'blood' && (
              <BigNumber value={kBlood} onValue={setKBlood} unit="mmol/L" placeholder="0.0" label="Blood ketones" />
            )}
            {kMode === 'urine' && (
              <Segmented
                value={kUrine}
                onChange={setKUrine}
                options={URINE.map((u) => ({ value: u, label: URINE_LABEL[u] }))}
              />
            )}
          </CardContent>
        </Card>

        {numbersValid && g < 4 && (
          <Card>
            <CardContent className="grid gap-2">
              <Label>Hypo treatments already given</Label>
              <Segmented value={String(hypoTx)} onChange={(v) => setHypoTx(Number(v))} options={COUNT_OPTS} />
            </CardContent>
          </Card>
        )}

        {numbersValid && g >= 4 && a.ketoneBand !== 'none' && a.ketoneBand !== 'unknown' && (
          <Card>
            <CardContent className="grid gap-2">
              <div className="flex items-center gap-1">
                <Label>Extra doses already given</Label>
                <HelpTip>Sick day doses given about 2 hours apart, in the last 4–5 hours.</HelpTip>
              </div>
              <Segmented value={String(extraDoses)} onChange={(v) => setExtraDoses(Number(v))} options={COUNT_OPTS} />
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-[auto_1fr] gap-3">
          <Button variant="outline" className="h-14 px-5" aria-label="Back" onClick={() => setStep('flags')}>
            <ArrowLeft />
          </Button>
          <Button className="h-14 text-base" disabled={!numbersValid} onClick={() => setStep('result')}>
            What to do
          </Button>
        </div>
      </div>
    );
  }

  // ---------- STEP: result ----------
  const sev = SEV[a.severity];
  const trend = episodePoints(
    log,
    input.glucose > 0
      ? { glucose: input.glucose, ketones: input.ketones.kind === 'blood' ? input.ketones.value : null }
      : undefined,
  );
  return (
    <div className="flex flex-col gap-3">
      <Card className={cn('ring-0 border-2', sev.card)}>
        <CardContent className="grid gap-1">
          <div className={cn('flex items-center gap-2 text-xs font-bold tracking-wider uppercase', sev.text)}>
            <span className={cn('size-2 rounded-full', sev.dot)} />
            {sev.label}
          </div>
          <h2 className="text-xl leading-tight font-semibold">{a.title}</h2>
          <p className="text-muted-foreground">{a.summary}</p>
          {a.severity === 'emergency' && <Call000 className="mt-3 h-12 w-full text-base" />}
        </CardContent>
      </Card>

      {a.dose && (
        <Card className="text-center">
          <CardContent>
            <div className="text-sm text-muted-foreground">Extra insulin now</div>
            <div className="my-1 text-5xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
              {a.dose.unitsMin === a.dose.unitsMax
                ? fmtUnits(a.dose.unitsMin)
                : `${fmtUnits(a.dose.unitsMin)}–${fmtUnits(a.dose.unitsMax)}`}
              <span className="ml-1.5 text-lg font-medium text-muted-foreground">units</span>
            </div>
            <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
              {a.dose.pctMin}–{a.dose.pctMax}% of {profile.tdd} u
              {profile.method === 'pump' ? ' · by pen' : ' · rapid-acting'}
              <HelpTip>
                {a.dose.pctMin}–{a.dose.pctMax}% of the total daily dose ({profile.tdd} u), rounded down to {plan.roundTo}{' '}
                u.
                {profile.method === 'pump' &&
                  ' Give the first extra dose by pen or syringe, because the pump or site may be the problem.'}
              </HelpTip>
            </div>
          </CardContent>
        </Card>
      )}

      {a.warnings.map((w) => (
        <Alert key={w} className="border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <TriangleAlert />
          <AlertDescription className="text-inherit">{w}</AlertDescription>
        </Alert>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">What to do</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          {a.actions.map((x, i) => (
            <div
              key={x.text}
              className={cn(
                'flex items-center gap-3 rounded-xl p-2.5',
                i === 0 ? cn('border-2', sev.soft) : 'bg-muted/50',
              )}
            >
              <ActionIcon icon={x.icon} />
              <div className="grid gap-0.5">
                <div className="leading-snug font-medium">{x.text}</div>
                {x.detail && <div className="text-xs leading-snug text-muted-foreground">{x.detail}</div>}
              </div>
            </div>
          ))}
          {a.recheckMinutes > 0 && (
            <div className="mt-1 flex items-center gap-2 rounded-xl bg-violet-50 p-3 text-violet-900 dark:bg-violet-950/50 dark:text-violet-200">
              <Clock className="size-4" />
              Check again in{' '}
              <b>{a.recheckMinutes >= 60 ? `${a.recheckMinutes / 60} hours` : `${a.recheckMinutes} min`}</b>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Save to log</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          {a.dose && (
            <div className="grid gap-1.5">
              <Label>Extra insulin given (u)</Label>
              <div className="grid grid-cols-[1fr_auto_auto] gap-2">
                <NumInput
                  className="h-11"
                  value={doseGiven}
                  onValue={setDoseGiven}
                  placeholder="0"
                  aria-label="Extra insulin given"
                />
                {[...new Set([a.dose.unitsMin, a.dose.unitsMax])].map((u) => (
                  <Button
                    key={u}
                    variant={Number(doseGiven) === u ? 'default' : 'outline'}
                    className="h-11 min-w-14"
                    onClick={() => setDoseGiven(String(u))}
                  >
                    {u} u
                  </Button>
                ))}
              </div>
            </div>
          )}
          <Input
            className="h-11"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (optional)"
          />
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <Button variant="outline" className="h-12 px-5" aria-label="Back" onClick={goBackFromResult}>
              <ArrowLeft />
            </Button>
            <Button className="h-12 text-base" onClick={save}>
              Save
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-1">
            <CardTitle className="text-lg">Trend</CardTitle>
            <HelpTip>Checks from the last 7 days plus this one. The chart shows 3 hours at a time: swipe for earlier. Tap a point to see its value.</HelpTip>
          </div>
        </CardHeader>
        <CardContent>
          {hasReadings(trend) ? (
            <>
              <TrendCharts pts={trend} />
              {trend.length === 1 && (
                <p className="mt-2 text-sm text-muted-foreground">Save each check to build the trend.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Save each check to see glucose and ketones over time.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">On the plan</CardTitle>
        </CardHeader>
        <CardContent>
          <Flowchart a={a} />
        </CardContent>
      </Card>

    </div>
  );
}
