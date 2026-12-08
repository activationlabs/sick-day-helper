export type DeliveryMethod = 'pump' | 'mdi';

export type UrineKetone = 'negative' | 'trace' | 'small' | 'moderate' | 'large';

export type KetoneReading =
  | { kind: 'blood'; value: number } // mmol/L
  | { kind: 'urine'; level: UrineKetone }
  | { kind: 'none' }; // not tested

/** Danger signs. Any one of these means "get urgent medical help". */
export type RedFlag =
  | 'persistentVomiting'
  | 'cantKeepFluids'
  | 'drowsyConfused'
  | 'deepBreathing'
  | 'stomachPain'
  | 'severeDehydration'
  | 'cantManage'
  /** Parent said “yes, danger signs” but didn’t pick which. */
  | 'unspecified';

export interface Profile {
  childName: string;
  method: DeliveryMethod;
  /** Hybrid closed loop pump users may need less carbohydrate for a hypo (~5–10 g). */
  hybridClosedLoop: boolean;
  /** Usual total daily dose of insulin in units. */
  tdd: number | null;
  teamName: string;
  teamPhone: string;
  /** Pump model is informational for now (future: model-specific instructions). */
  pumpModel: string;
  /** Optional: filled in as the recipient when sending the log by email. */
  carerEmail: string;
  /** Optional: filled in as the recipient when sending the log by SMS. */
  carerPhone: string;
}

/** Numbers the diabetes team can tailor. Defaults are the ADEA/NDSS 2026 action plan. */
export interface PlanSettings {
  /** % of TDD ranges, [min, max]. */
  dose: {
    smallKetones_8to13: [number, number];
    smallKetones_over13: [number, number];
    largeKetones_8to13: [number, number];
    largeKetones_over13: [number, number];
  };
  /** Maximum single correction dose (units) unless personalised advice given. */
  maxCorrectionUnits: number;
  /** Round doses down to this increment (units). 0.5 for half-unit pens/pumps, 1 for whole-unit pens. */
  roundTo: number;
  /** Extra safety threshold: blood ketones at/above this → go to hospital now. Not in the ADEA plan table. */
  emergencyKetones: number;
}

export interface CheckInput {
  glucose: number; // mmol/L
  ketones: KetoneReading;
  redFlags: RedFlag[];
  /** Extra (supplemental) insulin doses already given for this episode, 2 hours apart. */
  extraDosesGiven: number;
  /** Hypo treatments already given in a row for this low. */
  hypoTreatmentsGiven: number;
}

export type KetoneBand = 'none' | 'small' | 'large' | 'unknown';
export type GlucoseBand = 'hypo' | 'low' | 'mid' | 'high';
export type Severity = 'emergency' | 'urgent' | 'action' | 'monitor';

export interface DoseAdvice {
  pctMin: number;
  pctMax: number;
  unitsMin: number;
  unitsMax: number;
  capped: boolean;
}

export interface FlowStep {
  id: string;
  question: string;
  options: { id: string; label: string }[];
  chosen: string;
}

/** One step in “What to do”: an icon, a short headline, optional small detail. */
export type ActionIcon =
  | 'ambulance'
  | 'back'
  | 'bag'
  | 'basal'
  | 'blood'
  | 'change'
  | 'clock'
  | 'eye'
  | 'fluids'
  | 'food'
  | 'hospital'
  | 'insulin'
  | 'juice'
  | 'phone'
  | 'repeat'
  | 'sos'
  | 'sugar'
  | 'timer'
  | 'vomit';

export interface Action {
  icon: ActionIcon;
  text: string;
  detail?: string;
}

export interface Assessment {
  severity: Severity;
  title: string;
  summary: string;
  actions: Action[];
  dose: DoseAdvice | null;
  /** Minutes until the next glucose/ketone check. */
  recheckMinutes: number;
  ketoneBand: KetoneBand;
  glucoseBand: GlucoseBand;
  flow: FlowStep[];
  warnings: string[];
}

export interface LogEntry {
  id: string;
  time: string; // ISO
  input: CheckInput;
  severity: Severity;
  title: string;
  dose: DoseAdvice | null;
  doseGiven: number | null;
  note: string;
  recheckMinutes: number;
}
