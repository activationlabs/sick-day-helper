import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from './guidelines';
import { mailtoHref, shareText, smsText } from './share';
import type { LogEntry, Profile } from './types';

const now = new Date('2026-12-08T15:00:00').getTime();
const entry = (hAgo: number, glucose: number, k: LogEntry['input']['ketones'], over: Partial<LogEntry> = {}): LogEntry => ({
  id: String(hAgo),
  time: new Date(now - hAgo * 3600_000).toISOString(),
  input: { glucose, ketones: k, redFlags: [], extraDosesGiven: 0, hypoTreatmentsGiven: 0 },
  severity: 'action',
  title: 'Ketones: give extra insulin',
  dose: null,
  doseGiven: null,
  note: '',
  recheckMinutes: 120,
  ...over,
});
const profile: Profile = { ...DEFAULT_PROFILE, childName: 'Mia', method: 'mdi', tdd: 30, teamPhone: '1300 000 000' };

describe('shareText', () => {
  it('reads on its own for someone who has never used the app', () => {
    const t = shareText(
      [
        entry(0, 15.2, { kind: 'blood', value: 1.8 }, { doseGiven: 4.5, note: 'Vomited once' }),
        entry(2, 18, { kind: 'urine', level: 'moderate' }, { doseGiven: 3 }),
        entry(30, 9, { kind: 'none' }),
      ],
      profile,
      now,
    );
    expect(t.split('\n')[0]).toBe('Sick day update: Mia');
    expect(t).toContain('insulin pens / injections');
    expect(t).toContain('Action needed – Ketones: give extra insulin');
    expect(t).toContain('Glucose: 15.2 mmol/L (HIGH)');
    expect(t).toContain('Ketones: 1.8 mmol/L blood (HIGH)');
    expect(t).toContain('Extra insulin given: 4.5 units');
    expect(t).toContain('Note: Vomited once');
    expect(t).toContain('Next check due:');
    expect(t).toContain('glucose 18, ketones moderate, gave 3 u');
    expect(t).toContain('(1 older check not shown)');
    expect(t).toContain('HOW TO READ THIS');
    expect(t).toContain('Usual total daily insulin: 30 units.');
    expect(t).toContain('Diabetes team: 1300 000 000');
  });

  it('falls back to "Patient" without a name and handles hypo / untested', () => {
    const t = shareText([entry(0, 3.2, { kind: 'none' }, { title: 'Treat the hypo' })], { ...profile, childName: ' ' }, now);
    expect(t).toContain('Sick day update: Patient');
    expect(t).toContain('Glucose: 3.2 mmol/L (LOW)');
    expect(t).toContain('Ketones: not tested');
    expect(t).not.toContain('EARLIER');
  });
});

describe('smsText', () => {
  it('is one short message: latest check plus change since the last one', () => {
    const t = smsText(
      [
        entry(0, 15.2, { kind: 'blood', value: 1.2 }, { doseGiven: 2.5, severity: 'urgent' }),
        entry(2, 17.8, { kind: 'blood', value: 1.8 }, { doseGiven: 3 }),
      ],
      profile,
      now,
    );
    expect(t).toMatch(/^Mia .+ – URGENT: Ketones: give extra insulin\. /);
    expect(t).toContain('Glucose 15.2 (high, was 17.8), ketones 1.2 (raised, was 1.8).');
    expect(t).toContain('Gave 2.5 u.');
    expect(t).toContain('Next check');
    expect(t).not.toContain('\n');
    expect(t.length).toBeLessThan(200);
  });

  it('skips what was not measured', () => {
    const t = smsText([entry(0, 0, { kind: 'none' }, { title: 'Go to hospital emergency now', severity: 'emergency', recheckMinutes: 0 })], profile, now);
    expect(t).toMatch(/– EMERGENCY: Go to hospital emergency now\.$/);
  });
});

describe('mailtoHref', () => {
  it('fills the recipient only when there is one', () => {
    expect(mailtoHref('', 'S', 'B')).toBe('mailto:?subject=S&body=B');
    expect(mailtoHref(' nan@example.com ', 'S', 'a\nb')).toBe('mailto:nan%40example.com?subject=S&body=a%0D%0Ab');
    expect(mailtoHref('a@x.com, b@y.com', 'S', 'B')).toBe('mailto:a%40x.com,b%40y.com?subject=S&body=B');
  });
});
