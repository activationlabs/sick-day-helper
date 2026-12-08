import type { PlanSettings, Profile, RedFlag } from './types';

/**
 * Source: ADEA "My diabetes sick day action plan – Type 1 diabetes"
 * (insulin pump therapy 000844-NDSS and multiple daily injections 000846-NDSS),
 * Version 2.1.1, January 2026, published via the NDSS.
 * https://www.ndss.com.au/about-diabetes/resources/find-a-resource/sick-day-management-for-health-professionals/
 *
 * NOTE: these plans are written for adults. Paediatric teams may use different
 * percentages. That is why every number below can be changed in "Plan settings".
 */
export const SOURCE = {
  name: 'ADEA / NDSS Sick Day Action Plan – Type 1 diabetes (v2.1.1, Jan 2026)',
  url: 'https://www.ndss.com.au/about-diabetes/resources/find-a-resource/sick-day-management-for-health-professionals/',
};

export const THRESHOLDS = {
  hypo: 4.0, // below → hypoglycaemia
  lowBandMax: 8.0, // 4.1–8.0
  midBandMax: 13.0, // 8.1–13.0, above → high
  ketonesPresent: 0.6, // blood mmol/L
  ketonesHigh: 1.5, // "above 1.5 mmol/L"
} as const;

export const DEFAULT_PLAN: PlanSettings = {
  dose: {
    smallKetones_8to13: [5, 10],
    smallKetones_over13: [10, 15],
    largeKetones_8to13: [10, 15],
    largeKetones_over13: [15, 20],
  },
  maxCorrectionUnits: 15,
  roundTo: 0.5,
  emergencyKetones: 3.0,
};

export const DEFAULT_PROFILE: Profile = {
  childName: '',
  method: 'pump',
  hybridClosedLoop: false,
  tdd: null,
  teamName: '',
  teamPhone: '',
  pumpModel: '',
  carerEmail: '',
  carerPhone: '',
};

export const RED_FLAGS: { id: RedFlag; icon: string; short: string; hint?: string }[] = [
  { id: 'persistentVomiting', icon: '🤮', short: 'Vomiting won’t stop', hint: '> 4 hours, or red / green vomit' },
  { id: 'cantKeepFluids', icon: '🚱', short: 'Can’t keep fluids down' },
  { id: 'drowsyConfused', icon: '😴', short: 'Drowsy or confused', hint: 'Hard to wake' },
  { id: 'deepBreathing', icon: '🫁', short: 'Strange breathing', hint: 'Deep, fast or unusual' },
  { id: 'stomachPain', icon: '😣', short: 'Stomach pain' },
  { id: 'severeDehydration', icon: '🥵', short: 'Very dehydrated', hint: 'Dizzy, dry mouth, little urine' },
  { id: 'cantManage', icon: '🆘', short: 'I can’t cope / I’m worried' },
];

export const PUMP_MODELS = [
  'Medtronic MiniMed 780G',
  'Tandem t:slim X2',
  'Tandem Mobi',
  'Omnipod 5',
  'Omnipod DASH',
  'Ypsomed mylife YpsoPump',
  'Other',
];


/**
 * Demo: "Call 000" shows a notice instead of dialling. On by default; a build with
 * VITE_DEMO_MODE=false makes the button a real tel:000 link (the phone still asks before calling).
 */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== 'false';

/** Public address, included in shared logs so a carer can open the guide. */
export const APP_URL = 'https://sickday-beta.activationlabs.au';
