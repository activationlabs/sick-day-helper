import { Calculator, Plus } from 'lucide-react';
import { useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { analyticsEnabled, OPT_OUT_KEY, track } from '@/lib/analytics';
import { roundDown } from '@/lib/engine';
import { DEFAULT_PLAN, PUMP_MODELS, SOURCE } from '@/lib/guidelines';
import { HAS_AUTO_MODE } from '@/lib/pumps';
import type { PlanSettings, Profile } from '@/lib/types';
import { HelpTip } from './HelpTip';
import { InstallCard } from './InstallCard';
import { NumInput } from './NumInput';
import { Segmented } from './Segmented';

interface Props {
  profile: Profile;
  setProfile: (p: Profile) => void;
  plan: PlanSettings;
  setPlan: (p: PlanSettings) => void;
  onDone: () => void;
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const sum = (xs: string[]) => xs.map(num).filter((n) => n > 0).reduce((a, b) => a + b, 0);

function Field({ label, help, children }: { label: string; help?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-1">
        <Label>{label}</Label>
        {help && <HelpTip>{help}</HelpTip>}
      </div>
      {children}
    </div>
  );
}

export function Setup({ profile: p, setProfile, plan, setPlan, onDone }: Props) {
  const set = (patch: Partial<Profile>) => setProfile({ ...p, ...patch });
  const analyticsAvailable = Boolean(import.meta.env.VITE_POSTHOG_KEY);
  const [shareUsage, setShareUsage] = useState(analyticsEnabled);
  const toggleUsage = (on: boolean) => {
    if (!on) track('analytics_opt_out');
    try {
      if (on) localStorage.removeItem(OPT_OUT_KEY);
      else localStorage.setItem(OPT_OUT_KEY, 'true');
    } catch {
      /* storage blocked */
    }
    setShareUsage(on);
  };
  const save = () => {
    track('setup_saved', {
      method: p.method,
      pump_model: p.method === 'pump' ? p.pumpModel || 'unset' : null,
      auto_mode: p.method === 'pump' ? p.hybridClosedLoop : null,
      team_phone_set: Boolean(p.teamPhone),
      name_set: Boolean(p.childName),
      carer_email_set: Boolean(p.carerEmail.trim()),
      carer_phone_set: Boolean(p.carerPhone.trim()),
      plan_customised: JSON.stringify(plan) !== JSON.stringify(DEFAULT_PLAN),
    });
    onDone();
  };

  // TDD calculator
  const [days, setDays] = useState<string[]>(['', '', '']);
  const [basal, setBasal] = useState('');
  const [rapid, setRapid] = useState<string[]>(['', '', '']);
  const filledDays = days.map(num).filter((n) => n > 0);
  const suggested =
    p.method === 'pump'
      ? filledDays.length
        ? sum(days) / filledDays.length
        : null
      : num(basal) > 0 || sum(rapid) > 0
        ? (num(basal) || 0) + sum(rapid)
        : null;

  const pctRow = (label: string, key: keyof PlanSettings['dose']) => (
    <div className="grid grid-cols-[1fr_3.5rem_auto_3.5rem_auto] items-center gap-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <NumInput
        className="h-9 text-center"
        value={plan.dose[key][0]}
        onValue={(v) => setPlan({ ...plan, dose: { ...plan.dose, [key]: [Number(v), plan.dose[key][1]] } })}
      />
      <span>–</span>
      <NumInput
        className="h-9 text-center"
        value={plan.dose[key][1]}
        onValue={(v) => setPlan({ ...plan, dose: { ...plan.dose, [key]: [plan.dose[key][0], Number(v)] } })}
      />
      <span className="text-muted-foreground">%</span>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Insulin</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="How is insulin given?">
            <Segmented
              value={p.method}
              onChange={(method) => set({ method })}
              options={[
                { value: 'pump', label: 'Pump' },
                { value: 'mdi', label: 'Pens / injections' },
              ]}
            />
          </Field>
          {p.method === 'pump' && (
            <>
              <Field label="Pump">
                <Select value={p.pumpModel || undefined} onValueChange={(pumpModel) => set({ pumpModel })}>
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue placeholder="Select pump" />
                  </SelectTrigger>
                  <SelectContent>
                    {PUMP_MODELS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {HAS_AUTO_MODE.has(p.pumpModel) && (
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <Label htmlFor="hcl">Auto mode</Label>
                  <HelpTip>
                    Hybrid closed-loop (e.g. SmartGuard, Control-IQ, Omnipod 5 Automated).
                  </HelpTip>
                </div>
                <Switch id="hcl" checked={p.hybridClosedLoop} onCheckedChange={(v) => set({ hybridClosedLoop: v })} />
              </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-1">
            <CardTitle className="text-lg">Total daily dose</CardTitle>
            <HelpTip label="What is TDD?">
              <b>TDD</b> = all insulin in 24 hours: basal + every bolus or injection.
              <br />
              Sick day doses are a % of it, so set it up <b>before</b> getting sick.
            </HelpTip>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="relative">
            <NumInput
              className="h-14 pr-16 text-2xl font-semibold md:text-2xl"
              value={p.tdd ?? ''}
              onValue={(v) => set({ tdd: v === '' || v === '.' ? null : Number(v) })}
              placeholder="0"
              aria-label="Total daily dose in units"
            />
            <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted-foreground">
              units
            </span>
          </div>

          {p.tdd ? (
            <div className="grid grid-cols-4 gap-2 text-center">
              {[5, 10, 15, 20].map((pc) => (
                <div key={pc} className="rounded-lg bg-muted py-2">
                  <div className="text-xs text-muted-foreground">{pc}%</div>
                  <div className="font-semibold">{+roundDown((p.tdd! * pc) / 100, plan.roundTo).toFixed(2)} u</div>
                </div>
              ))}
            </div>
          ) : null}

          <Accordion type="single" collapsible>
            <AccordionItem value="calc" className="border-none">
              <AccordionTrigger className="py-1 text-sm hover:no-underline">
                <span className="flex items-center gap-2">
                  <Calculator className="size-4" /> Work it out
                </span>
              </AccordionTrigger>
              <AccordionContent className="grid gap-2 pt-2">
                {p.method === 'pump' ? (
                  <>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      Daily totals from pump history
                      <HelpTip>Open your pump or its app → History → “Daily totals” / “TDD”. Enter a few days.</HelpTip>
                    </p>
                    {days.map((d, i) => (
                      <NumInput
                        key={i}
                        className="h-10"
                        placeholder={`Day ${i + 1} (u)`}
                        value={d}
                        onValue={(v) => setDays(days.map((x, j) => (j === i ? v : x)))}
                      />
                    ))}
                    <Button variant="ghost" size="sm" className="justify-start" onClick={() => setDays([...days, ''])}>
                      <Plus /> Day
                    </Button>
                  </>
                ) : (
                  <>
                    <NumInput className="h-10" placeholder="Long-acting per day (u)" value={basal} onValue={setBasal} />
                    {rapid.map((r, i) => (
                      <NumInput
                        key={i}
                        className="h-10"
                        placeholder={`Rapid-acting dose ${i + 1} (u)`}
                        value={r}
                        onValue={(v) => setRapid(rapid.map((x, j) => (j === i ? v : x)))}
                      />
                    ))}
                    <Button variant="ghost" size="sm" className="justify-start" onClick={() => setRapid([...rapid, ''])}>
                      <Plus /> Dose
                    </Button>
                  </>
                )}
                {suggested !== null && (
                  <div className="flex items-center justify-between rounded-lg bg-muted p-2 pl-3">
                    <span>
                      ≈ <b>{Math.round(suggested * 10) / 10} u</b>
                    </span>
                    <Button size="sm" onClick={() => set({ tdd: Math.round(suggested * 10) / 10 })}>
                      Use
                    </Button>
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Diabetes team</CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            className="h-11"
            type="tel"
            value={p.teamPhone}
            onChange={(e) => set({ teamPhone: e.target.value })}
            placeholder="Phone (after-hours)"
          />
        </CardContent>
      </Card>

      <InstallCard />

      <div className="mt-2 px-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Optional</div>

      <Card>
        <CardContent>
          <div className="grid gap-4">
            <Field label="Patient name">
              <Input className="h-11" aria-label="Patient name" value={p.childName} onChange={(e) => set({ childName: e.target.value })} />
            </Field>
            <Field label="Carer mobile" help="Filled in automatically when you text the log.">
              <Input
                className="h-11"
                type="tel"
                inputMode="tel"
                aria-label="Carer mobile"
                placeholder="04xx xxx xxx"
                value={p.carerPhone}
                onChange={(e) => set({ carerPhone: e.target.value })}
              />
            </Field>
            <Field label="Carer email" help="Filled in automatically when you email the log.">
              <Input
                className="h-11"
                type="email"
                inputMode="email"
                autoComplete="email"
                aria-label="Carer email"
                placeholder="name@example.com"
                value={p.carerEmail}
                onChange={(e) => set({ carerEmail: e.target.value })}
              />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Accordion type="single" collapsible>
            <AccordionItem value="plan" className="border-none">
              <AccordionTrigger className="py-0 hover:no-underline">
                <span className="flex items-center gap-1">
                  Plan settings
                  <span className="text-xs font-normal text-muted-foreground">(diabetes team)</span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="grid gap-3 pt-4">
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  Defaults: ADEA / NDSS 2026
                  <HelpTip>
                    {SOURCE.name}. Written for adults. Only change these if the diabetes team says so.
                  </HelpTip>
                </p>
                <div className="text-sm font-medium">Extra insulin (% TDD)</div>
                {pctRow('Ket 0.6–1.5 · BG 8–13', 'smallKetones_8to13')}
                {pctRow('Ket 0.6–1.5 · BG >13', 'smallKetones_over13')}
                {pctRow('Ket >1.5 · BG 8–13', 'largeKetones_8to13')}
                {pctRow('Ket >1.5 · BG >13', 'largeKetones_over13')}
                <Field label="Max single dose (u)">
                  <NumInput
                    className="h-10"
                    value={plan.maxCorrectionUnits}
                    onValue={(v) => setPlan({ ...plan, maxCorrectionUnits: Number(v) })}
                  />
                </Field>
                <Field label="Round down to">
                  <Select value={String(plan.roundTo)} onValueChange={(v) => setPlan({ ...plan, roundTo: Number(v) })}>
                    <SelectTrigger className="h-10 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0.05">0.05 u (pump)</SelectItem>
                      <SelectItem value="0.1">0.1 u (pump)</SelectItem>
                      <SelectItem value="0.5">0.5 u (half-unit pen)</SelectItem>
                      <SelectItem value="1">1 u (pen)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Hospital if ketones ≥ (mmol/L)">
                  <NumInput
                    className="h-10"
                    value={plan.emergencyKetones}
                    onValue={(v) => setPlan({ ...plan, emergencyKetones: Number(v) })}
                  />
                </Field>
                <Button variant="outline" size="sm" onClick={() => setPlan(DEFAULT_PLAN)}>
                  Reset to defaults
                </Button>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </CardContent>
      </Card>

      {analyticsAvailable && (
        <Card>
          <CardContent className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <Label htmlFor="usage">Share anonymous usage data</Label>
              <HelpTip>
                Which screens and results are used, to improve the app. Names, phone numbers, notes and exact readings
                never leave this phone.
              </HelpTip>
            </div>
            <Switch id="usage" checked={shareUsage} onCheckedChange={toggleUsage} />
          </CardContent>
        </Card>
      )}

      <Button className="h-12 text-base" onClick={save} disabled={!p.tdd}>
        {p.tdd ? 'Save' : 'Enter TDD to continue'}
      </Button>
    </div>
  );
}
