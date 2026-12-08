import { RED_FLAGS, THRESHOLDS } from './guidelines';
import { pumpGuide } from './pumps';
import type {
  Action,
  Assessment,
  CheckInput,
  DoseAdvice,
  FlowStep,
  GlucoseBand,
  KetoneBand,
  KetoneReading,
  PlanSettings,
  Profile,
} from './types';

export function ketoneBand(k: KetoneReading): KetoneBand {
  if (k.kind === 'none') return 'unknown';
  if (k.kind === 'urine') {
    if (k.level === 'negative' || k.level === 'trace') return 'none';
    if (k.level === 'small') return 'small';
    return 'large';
  }
  if (k.value < THRESHOLDS.ketonesPresent) return 'none';
  if (k.value <= THRESHOLDS.ketonesHigh) return 'small';
  return 'large';
}

export function glucoseBand(g: number): GlucoseBand {
  if (g < THRESHOLDS.hypo) return 'hypo';
  if (g <= THRESHOLDS.lowBandMax) return 'low';
  if (g <= THRESHOLDS.midBandMax) return 'mid';
  return 'high';
}

/** Round down to the nearest increment, so we never give more than the % suggests. */
export function roundDown(units: number, increment: number): number {
  if (increment <= 0) return units;
  return Math.floor(units / increment + 1e-9) * increment;
}

export function calcDose(tdd: number, pct: [number, number], plan: PlanSettings): DoseAdvice {
  const raw = pct.map((p) => roundDown((tdd * p) / 100, plan.roundTo));
  const capped = raw.some((u) => u > plan.maxCorrectionUnits);
  const [unitsMin, unitsMax] = raw.map((u) => Math.min(u, plan.maxCorrectionUnits));
  return { pctMin: pct[0], pctMax: pct[1], unitsMin, unitsMax, capped };
}

const KETONE_OPTIONS = [
  { id: 'none', label: 'Below 0.6 / neg–trace' },
  { id: 'small', label: '0.6–1.5 / small' },
  { id: 'large', label: 'Above 1.5 / mod–large' },
];
const GLUCOSE_OPTIONS = [
  { id: 'hypo', label: 'Below 4' },
  { id: 'low', label: '4–8' },
  { id: 'mid', label: '8.1–13' },
  { id: 'high', label: 'Above 13' },
];

// ---------- Reusable action cards ----------
const FLUIDS: Action = { icon: 'fluids', text: 'Small sips of fluid, often', detail: 'Aim for 125–250 mL every hour.' };
const KEEP_BASAL_PUMP: Action = { icon: 'insulin', text: 'Keep the pump running', detail: 'Basal insulin must never stop.' };
const KEEP_BASAL_MDI: Action = { icon: 'insulin', text: 'Keep giving long-acting insulin', detail: 'Never stop basal insulin.' };
const CALL_TEAM_NOW: Action = { icon: 'phone', text: 'Call your diabetes team now', detail: 'Ketones are above 1.5.' };
const HOSPITAL_RULE: Action = {
  icon: 'hospital',
  text: 'Hospital if not better after 2 extra doses',
  detail: 'Ketones still above 1.5 and glucose above 13, after 2 doses given 2 hours apart.',
};

export function assess(input: CheckInput, profile: Profile, plan: PlanSettings): Assessment {
  const kb = ketoneBand(input.ketones);
  const gb = glucoseBand(input.glucose);
  const pump = profile.method === 'pump';
  const keepBasal = pump ? KEEP_BASAL_PUMP : KEEP_BASAL_MDI;
  const guide = pumpGuide(profile); // auto-mode pump steps (NDSS Appendix 3), or null
  const warnings: string[] = [];
  const flow: FlowStep[] = [];

  const hasFlags = input.redFlags.length > 0;
  flow.push({
    id: 'flags',
    question: 'Any danger signs?',
    options: [
      { id: 'no', label: 'No' },
      { id: 'yes', label: 'Yes' },
    ],
    chosen: hasFlags ? 'yes' : 'no',
  });

  // Drowsiness or abnormal breathing can mean severe DKA: ambulance. Other urgent signs: go to ED now.
  const callAmbulance = input.redFlags.includes('drowsyConfused') || input.redFlags.includes('deepBreathing');
  const emergency = (summary: string, extra: Action[] = []): Assessment => ({
    severity: 'emergency',
    title: callAmbulance ? 'Call 000 now' : 'Go to hospital emergency now',
    summary,
    actions: [
      ...(callAmbulance
        ? ([{ icon: 'ambulance', text: 'Call 000 now', detail: 'Ask for an ambulance.' }] as Action[])
        : ([
            { icon: 'hospital', text: 'Go to hospital emergency now', detail: 'Your nearest emergency department.' },
            { icon: 'phone', text: 'Call your diabetes team on the way', detail: 'They can advise the hospital.' },
            { icon: 'ambulance', text: 'Call 000 if things get worse', detail: 'Drowsy, confused, or breathing changes.' },
          ] as Action[])),
      ...extra,
      { icon: 'bag', text: 'Bring insulin, meter, ketone strips, pump/pens' },
      { icon: 'insulin', text: 'Keep giving basal insulin', detail: 'Never stop insulin.' },
    ],
    dose: null,
    recheckMinutes: 0,
    ketoneBand: kb,
    glucoseBand: gb,
    flow,
    warnings,
  });

  if (hasFlags) {
    const labels = RED_FLAGS.filter((f) => input.redFlags.includes(f.id)).map((f) => f.short);
    return emergency(labels.length ? `Danger sign: ${labels.join(', ')}.` : 'Danger signs reported.');
  }

  if (input.ketones.kind === 'blood' && input.ketones.value >= plan.emergencyKetones) {
    flow.push({ id: 'ketones', question: 'Ketones?', options: KETONE_OPTIONS, chosen: 'large' });
    return emergency(`Blood ketones ${input.ketones.value} mmol/L: very high, can mean DKA.`);
  }

  // Unwell but ketones not tested: tell them to test.
  if (kb === 'unknown') {
    flow.push({
      id: 'ketones',
      question: 'Ketones?',
      options: [...KETONE_OPTIONS, { id: 'unknown', label: 'Not tested' }],
      chosen: 'unknown',
    });
    return {
      severity: 'action',
      title: 'Check ketones now',
      summary: 'You need a ketone result to know what to do.',
      actions: [
        { icon: 'blood', text: 'Do a blood ketone check now', detail: 'Blood strips are more accurate than urine.' },
        { icon: 'back', text: 'Then come back and enter the result' },
        keepBasal,
        FLUIDS,
      ],
      dose: null,
      recheckMinutes: 0,
      ketoneBand: kb,
      glucoseBand: gb,
      flow,
      warnings,
    };
  }

  flow.push({ id: 'ketones', question: 'Ketones (mmol/L or urine)?', options: KETONE_OPTIONS, chosen: kb });
  flow.push({ id: 'glucose', question: 'Glucose (mmol/L)?', options: GLUCOSE_OPTIONS, chosen: gb });

  const hypoCarbs = guide ? guide.hypoCarbs : '15 g';

  // ---------- HYPO (any ketone level) ----------
  if (gb === 'hypo') {
    if (input.hypoTreatmentsGiven >= 2) {
      flow.push({
        id: 'hypoRepeat',
        question: 'Still low after 2 hypo treatments?',
        options: [
          { id: 'no', label: 'No' },
          { id: 'yes', label: 'Yes' },
        ],
        chosen: 'yes',
      });
      return emergency('Glucose still below 4 after two hypo treatments.', [
        { icon: 'sos', text: 'Drowsy or can’t swallow? Give glucagon', detail: 'If you have it, then call 000.' },
      ]);
    }
    return {
      severity: kb === 'none' ? 'action' : 'urgent',
      title: 'Treat the hypo first',
      summary:
        kb === 'none'
          ? `Glucose ${input.glucose} is low.`
          : `Glucose ${input.glucose} is low with ketones (from not eating). No extra insulin.`,
      actions: [
        { icon: 'sugar', text: `Give ${hypoCarbs} of fast sugar`, detail: 'Juice, jellybeans or glucose gel.' },
        { icon: 'timer', text: 'Recheck in 15 minutes', detail: 'Repeat the sugar until glucose is above 4.' },
        {
          icon: 'vomit',
          text: 'Vomiting and can’t keep sugar down?',
          detail: 'Call your diabetes team now. They may advise glucagon.',
        },
        ...(kb !== 'none'
          ? ([
              { icon: 'blood', text: 'Recheck ketones in 2 hours' },
              { icon: 'phone', text: 'Call your diabetes team for advice' },
            ] as Action[])
          : []),
        ...(guide && kb === 'none' ? [guide.stayingLow] : []),
        { icon: 'insulin', text: 'Don’t stop basal insulin', detail: 'If lows keep happening, ask your team about reducing it.' },
      ],
      dose: null,
      recheckMinutes: 15,
      ketoneBand: kb,
      glucoseBand: gb,
      flow,
      warnings,
    };
  }

  // ---------- NO KETONES ----------
  if (kb === 'none') {
    const actions: Action[] = pump
      ? [
          KEEP_BASAL_PUMP,
          { icon: 'food', text: 'Bolus for food and drinks as usual', detail: 'Use the usual carb ratio.' },
          {
            icon: 'basal',
            text: 'Correct highs with the bolus calculator',
            detail: 'Every 2 hours if needed, even if not eating.',
          },
          { icon: 'clock', text: 'Check glucose every 2 h, ketones every 4 h' },
        ]
      : [
          KEEP_BASAL_MDI,
          { icon: 'food', text: 'Use the usual carb ratio for food and drinks' },
          { icon: 'basal', text: 'Correct highs as usual', detail: 'Every 4 hours, even if not eating.' },
          { icon: 'clock', text: 'Check glucose and ketones every 4 hours' },
        ];
    if (gb === 'high') {
      actions.push(
        guide ? guide.highNoKetones : { icon: 'eye', text: 'Still above 13 after 2–4 hours?', detail: 'Check ketones more often.' },
      );
    }
    actions.push(FLUIDS, { icon: 'food', text: 'Keep eating and drinking if possible' });
    return {
      severity: 'monitor',
      title: 'No ketones: keep watching',
      summary: `Glucose ${input.glucose}, ketones below 0.6. No extra insulin needed now.`,
      actions,
      dose: null,
      recheckMinutes: pump ? 120 : 240,
      ketoneBand: kb,
      glucoseBand: gb,
      flow,
      warnings,
    };
  }

  // ---------- KETONES PRESENT ----------
  // Escalation: ketones above 1.5 and glucose above 13 after two correction doses 2 hours apart.
  if (input.extraDosesGiven >= 2) {
    flow.push({
      id: 'repeat',
      question: '2 extra doses already given?',
      options: [
        { id: 'no', label: 'No' },
        { id: 'yes', label: 'Yes' },
      ],
      chosen: 'yes',
    });
    if (kb === 'large' && gb === 'high') {
      return emergency('Ketones still above 1.5 and glucose above 13 after two extra doses.');
    }
    warnings.push('Two extra doses already given. If glucose keeps rising or ketones aren’t falling, get urgent help.');
  }

  // Low glucose (4–8) with ketones: starvation ketones → carbs + usual insulin.
  if (gb === 'low') {
    return {
      severity: kb === 'large' ? 'urgent' : 'action',
      title: 'Ketones with lower glucose: give carbs',
      summary: `Glucose ${input.glucose} with ketones. The body needs carbs and insulin together to clear ketones.`,
      actions: [
        { icon: 'juice', text: 'Give 15–20 g of carbs', detail: 'Food or sweet drinks. Bolus with the usual carb ratio.' },
        keepBasal,
        { icon: 'clock', text: 'Check glucose and ketones every 2 hours' },
        ...(kb === 'large' ? [CALL_TEAM_NOW] : []),
        FLUIDS,
      ],
      dose: null,
      recheckMinutes: 120,
      ketoneBand: kb,
      glucoseBand: gb,
      flow,
      warnings,
    };
  }

  // Glucose above 8 with ketones: give extra % of TDD.
  const pct =
    kb === 'small'
      ? gb === 'mid'
        ? plan.dose.smallKetones_8to13
        : plan.dose.smallKetones_over13
      : gb === 'mid'
        ? plan.dose.largeKetones_8to13
        : plan.dose.largeKetones_over13;

  const dose = profile.tdd && profile.tdd > 0 ? calcDose(profile.tdd, pct, plan) : null;
  if (!dose) warnings.push('Enter your child’s total daily dose (TDD) in Setup so the app can work out units.');
  if (dose?.capped) {
    warnings.push(`Limited to ${plan.maxCorrectionUnits} units, the maximum single dose unless your team says otherwise.`);
  }

  const units = dose
    ? `${fmt(dose.unitsMin)}${dose.unitsMin === dose.unitsMax ? '' : `–${fmt(dose.unitsMax)}`} units`
    : `${pct[0]}–${pct[1]}% of TDD`;
  const pctText = `${pct[0]}–${pct[1]}% of TDD`;

  const tempBasal = (t: string) => (guide?.tempBasalPath ? `${t} (${guide.tempBasalPath})` : t);
  const basalIncrease = pump
    ? kb === 'small'
      ? gb === 'high'
        ? 'Raise basal 20–30% (temp basal 120–130%)'
        : null
      : gb === 'high'
        ? 'Raise basal 30–50% (temp basal 130–150%)'
        : 'Raise basal 10–20% (temp basal 110–120%)'
    : gb === 'high'
      ? kb === 'small'
        ? 'Raise long-acting insulin by 10%'
        : 'Raise long-acting insulin by 20%'
      : null;

  const actions: Action[] = pump
    ? [
        { icon: 'insulin', text: `Give ${units} by pen`, detail: 'Not the pump: it may be the problem.' },
        { icon: 'change', text: pump && profile.pumpModel.startsWith('Omnipod') ? 'Change the pod' : 'Change infusion set and insulin cartridge' },
        ...(guide ? [guide.ketones(kb)] : []), // NDSS order: pen dose, change set, then turn off the automation
        { icon: 'clock', text: 'Check glucose and ketones every 2 hours' },
        {
          icon: 'repeat',
          text: 'Ketones still high? Repeat every 2 hours',
          detail: `Give ${pctText} through the pump, entering the units yourself.`,
        },
        basalIncrease
          ? { icon: 'basal', text: 'Glucose still high?', detail: `${tempBasal(basalIncrease)} until ketones are below 0.6.` }
          : KEEP_BASAL_PUMP,
        { icon: 'food', text: 'Bolus for food and drinks as usual' },
        ...(guide ? [guide.backOn(kb)] : []),
        FLUIDS,
      ]
    : [
        { icon: 'insulin', text: `Give ${units} of rapid-acting insulin now`, detail: pctText },
        { icon: 'repeat', text: 'Repeat every 2 hours', detail: 'Until ketones are below 0.6.' },
        { icon: 'clock', text: 'Check glucose and ketones every 2 hours' },
        basalIncrease
          ? { icon: 'basal', text: 'Glucose still high?', detail: `${basalIncrease} until ketones are below 0.6.` }
          : KEEP_BASAL_MDI,
        { icon: 'food', text: 'Use the usual carb ratio for food and drinks' },
        FLUIDS,
      ];

  if (kb === 'large') actions.push(CALL_TEAM_NOW);
  actions.push(HOSPITAL_RULE);

  return {
    severity: kb === 'large' ? 'urgent' : 'action',
    title: 'Ketones: give extra insulin',
    summary: `Glucose ${input.glucose} with ${kb === 'large' ? 'high' : 'moderate'} ketones.`,
    actions,
    dose,
    recheckMinutes: 120,
    ketoneBand: kb,
    glucoseBand: gb,
    flow,
    warnings,
  };
}

const fmt = (n: number) => +n.toFixed(2);
