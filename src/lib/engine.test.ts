import { describe, expect, it } from 'vitest';
import { assess, calcDose, glucoseBand, ketoneBand, roundDown } from './engine';
import { DEFAULT_PLAN, DEFAULT_PROFILE } from './guidelines';
import type { CheckInput, Profile } from './types';

const pump: Profile = { ...DEFAULT_PROFILE, method: 'pump', tdd: 30 };
const mdi: Profile = { ...DEFAULT_PROFILE, method: 'mdi', tdd: 30 };
const txt = (a: { actions: { text: string; detail?: string }[] }) =>
  a.actions.map((x) => `${x.text} ${x.detail ?? ''}`).join(' ');

const base: CheckInput = {
  glucose: 10,
  ketones: { kind: 'blood', value: 0.2 },
  redFlags: [],
  extraDosesGiven: 0,
  hypoTreatmentsGiven: 0,
};

describe('bands', () => {
  it('ketones match ADEA ranges', () => {
    expect(ketoneBand({ kind: 'blood', value: 0.5 })).toBe('none');
    expect(ketoneBand({ kind: 'blood', value: 0.6 })).toBe('small');
    expect(ketoneBand({ kind: 'blood', value: 1.5 })).toBe('small');
    expect(ketoneBand({ kind: 'blood', value: 1.6 })).toBe('large');
    expect(ketoneBand({ kind: 'urine', level: 'trace' })).toBe('none');
    expect(ketoneBand({ kind: 'urine', level: 'small' })).toBe('small');
    expect(ketoneBand({ kind: 'urine', level: 'moderate' })).toBe('large');
    expect(ketoneBand({ kind: 'none' })).toBe('unknown');
  });
  it('glucose match ADEA ranges', () => {
    expect(glucoseBand(3.9)).toBe('hypo');
    expect(glucoseBand(4.0)).toBe('low');
    expect(glucoseBand(8.0)).toBe('low');
    expect(glucoseBand(8.1)).toBe('mid');
    expect(glucoseBand(13.0)).toBe('mid');
    expect(glucoseBand(13.1)).toBe('high');
  });
});

describe('dose', () => {
  it('rounds down to increment', () => {
    expect(roundDown(1.9, 0.5)).toBe(1.5);
    expect(roundDown(3, 0.5)).toBe(3);
    expect(roundDown(2.7, 1)).toBe(2);
  });
  it('5–10% of TDD 30 = 1.5–3 u', () => {
    expect(calcDose(30, [5, 10], DEFAULT_PLAN)).toMatchObject({ unitsMin: 1.5, unitsMax: 3, capped: false });
  });
  it('caps at 15 u', () => {
    expect(calcDose(100, [15, 20], DEFAULT_PLAN)).toMatchObject({ unitsMin: 15, unitsMax: 15, capped: true });
  });
});

describe('assess', () => {
  it('drowsy / breathing → emergency, call 000', () => {
    const a = assess({ ...base, redFlags: ['drowsyConfused'] }, pump, DEFAULT_PLAN);
    expect(a).toMatchObject({ severity: 'emergency', title: 'Call 000 now' });
  });
  it('other danger signs → emergency, go to ED and call team', () => {
    const a = assess({ ...base, redFlags: ['stomachPain'] }, pump, DEFAULT_PLAN);
    expect(a).toMatchObject({ severity: 'emergency', title: 'Go to hospital emergency now' });
    expect(txt(a)).toMatch(/diabetes team/);
  });
  it('danger signs with none picked → emergency, go to ED', () => {
    const a = assess({ ...base, redFlags: ['unspecified'] }, pump, DEFAULT_PLAN);
    expect(a).toMatchObject({ severity: 'emergency', title: 'Go to hospital emergency now', summary: 'Danger signs reported.' });
  });
  it('no danger signs + normal numbers → not emergency', () => {
    expect(assess(base, pump, DEFAULT_PLAN).severity).not.toBe('emergency');
  });
  it('blood ketones ≥ 3 → emergency', () => {
    expect(assess({ ...base, ketones: { kind: 'blood', value: 3.2 } }, pump, DEFAULT_PLAN).severity).toBe('emergency');
  });
  it('ketones not tested → test', () => {
    expect(assess({ ...base, ketones: { kind: 'none' } }, pump, DEFAULT_PLAN).title).toMatch(/Check ketones/);
  });
  it('no ketones → monitor, pump 2h / MDI 4h recheck', () => {
    expect(assess(base, pump, DEFAULT_PLAN)).toMatchObject({ severity: 'monitor', recheckMinutes: 120, dose: null });
    expect(assess(base, mdi, DEFAULT_PLAN).recheckMinutes).toBe(240);
  });
  it('small ketones, glucose 8.1–13 → 5–10%', () => {
    const a = assess({ ...base, ketones: { kind: 'blood', value: 1.0 } }, pump, DEFAULT_PLAN);
    expect(a.dose).toMatchObject({ pctMin: 5, pctMax: 10, unitsMin: 1.5, unitsMax: 3 });
    expect(txt(a)).toMatch(/by pen/);
  });
  it('small ketones, glucose >13 → 10–15%', () => {
    const a = assess({ ...base, glucose: 18, ketones: { kind: 'blood', value: 1.0 } }, mdi, DEFAULT_PLAN);
    expect(a.dose).toMatchObject({ pctMin: 10, pctMax: 15, unitsMin: 3, unitsMax: 4.5 });
  });
  it('large ketones, glucose >13 → 15–20%, urgent', () => {
    const a = assess({ ...base, glucose: 18, ketones: { kind: 'blood', value: 2.0 } }, pump, DEFAULT_PLAN);
    expect(a).toMatchObject({ severity: 'urgent' });
    expect(a.dose).toMatchObject({ pctMin: 15, pctMax: 20, unitsMin: 4.5, unitsMax: 6 });
  });
  it('large ketones + high glucose after 2 extra doses → emergency', () => {
    const a = assess(
      { ...base, glucose: 18, ketones: { kind: 'blood', value: 2.0 }, extraDosesGiven: 2 },
      pump,
      DEFAULT_PLAN,
    );
    expect(a.severity).toBe('emergency');
  });
  it('ketones with glucose 4–8 → carbs, no % dose', () => {
    const a = assess({ ...base, glucose: 6, ketones: { kind: 'blood', value: 1.0 } }, pump, DEFAULT_PLAN);
    expect(a.dose).toBeNull();
    expect(a.title).toMatch(/carbs/);
  });
  it('hypo → treat, 15 min recheck; auto mode uses NDSS carb amounts', () => {
    const a = assess({ ...base, glucose: 3.2 }, { ...pump, hybridClosedLoop: true }, DEFAULT_PLAN);
    expect(a.recheckMinutes).toBe(15);
    expect(a.actions[0].text).toMatch(/8–10 g/);
    const ypso = assess({ ...base, glucose: 3.2 }, { ...pump, hybridClosedLoop: true, pumpModel: 'Ypsomed mylife YpsoPump' }, DEFAULT_PLAN);
    expect(ypso.actions[0].text).toMatch(/5–10 g/);
    expect(assess({ ...base, glucose: 3.2 }, pump, DEFAULT_PLAN).actions[0].text).toMatch(/15 g/);
  });

  describe('pump-specific steps in auto mode (NDSS Appendix 3)', () => {
    const k = (v: number, g = 15) => ({ ...base, glucose: g, ketones: { kind: 'blood' as const, value: v } });
    const hcl = (pumpModel: string) => ({ ...pump, hybridClosedLoop: true, pumpModel });

    it('Omnipod 5: switch to Manual Mode, temp basal menu, back to Automated Mode', () => {
      const t = txt(assess(k(1.0), hcl('Omnipod 5'), DEFAULT_PLAN));
      expect(t).toContain('Switch to Manual Mode');
      expect(t).toContain('Menu > Temp Basal');
      expect(t).toContain('Back to Automated Mode when ketones are below 0.6');
      expect(t).toContain('Change the pod');
      const order = assess(k(1.0), hcl('Omnipod 5'), DEFAULT_PLAN).actions.map((a) => a.text);
      expect(order.indexOf('Switch to Manual Mode')).toBe(order.indexOf('Change the pod') + 1);
    });
    it('780G: turn off SmartGuard', () => {
      const t = txt(assess(k(2.0), hcl('Medtronic MiniMed 780G'), DEFAULT_PLAN));
      expect(t).toContain('Turn off SmartGuard');
      expect(t).toContain('Home Screen > Insulin > Basal > Temp Basal');
    });
    it('t:slim X2: sick day profile or Control-IQ off', () => {
      expect(txt(assess(k(1.0), hcl('Tandem t:slim X2'), DEFAULT_PLAN))).toContain('sick day profile or turn off Control-IQ');
    });
    it('Ypsopump: Boost for small ketones, Auto Mode off for large', () => {
      expect(txt(assess(k(1.0), hcl('Ypsomed mylife YpsoPump'), DEFAULT_PLAN))).toContain('Turn on Boost');
      const large = txt(assess(k(2.0), hcl('Ypsomed mylife YpsoPump'), DEFAULT_PLAN));
      expect(large).toContain('Turn off Auto Mode');
      expect(large).toContain('below 1.5');
    });
    it('no ketones but high: pump-specific “above 13 for 2+ hours” step', () => {
      expect(txt(assess(k(0.2), hcl('Omnipod 5'), DEFAULT_PLAN))).toContain('switch to Manual Mode and set temp basal 130–150%');
    });
    it('staying low: pump-specific step', () => {
      expect(txt(assess(k(0.2, 3.5), hcl('Medtronic MiniMed 780G'), DEFAULT_PLAN))).toContain('Temp Target');
    });
    it('not in auto mode: no auto-mode steps', () => {
      expect(txt(assess(k(1.0), { ...pump, pumpModel: 'Omnipod 5' }, DEFAULT_PLAN))).not.toContain('Manual Mode');
    });
  });
  it('still hypo after 2 treatments → emergency', () => {
    expect(assess({ ...base, glucose: 3.2, hypoTreatmentsGiven: 2 }, pump, DEFAULT_PLAN).severity).toBe('emergency');
  });
  it('no TDD → percentage only + warning', () => {
    const a = assess({ ...base, ketones: { kind: 'blood', value: 1.0 } }, { ...pump, tdd: null }, DEFAULT_PLAN);
    expect(a.dose).toBeNull();
    expect(a.warnings.join(' ')).toMatch(/TDD/);
  });
});

describe('cleanNumber', async () => {
  const { cleanNumber } = await import('../components/NumInput');
  it('strips minus signs and junk', () => {
    expect(cleanNumber('-5')).toBe('5');
    expect(cleanNumber('1e3')).toBe('13');
    expect(cleanNumber('1.2.3')).toBe('1.23');
    expect(cleanNumber('-0.6')).toBe('0.6');
  });
});
