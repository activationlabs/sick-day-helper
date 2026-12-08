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

const log = [
  entry(0, 15.2, { kind: 'blood', value: 1.2 }, { doseGiven: 2.5, note: 'Vomited once' }),
  entry(2, 17.8, { kind: 'urine', level: 'moderate' }, { doseGiven: 3 }),
  entry(4, 18.5, { kind: 'blood', value: 2.1 }, { doseGiven: 3, severity: 'urgent', title: 'Call the diabetes team now' }),
  entry(30, 9, { kind: 'none' }, { severity: 'monitor', title: 'Keep checking' }),
  entry(24 * 8, 7, { kind: 'none' }), // older than 7 days: left out
];

describe('shareText', () => {
  it('sends the whole record, oldest first, readable without the app', () => {
    const t = shareText(log, profile, now);
    expect(t.split('\n')[0]).toBe('Sick day log: Mia');
    expect(t).toContain('insulin pens / injections');
    expect(t).toContain('• 4 checks: ');
    expect(t).toContain('• Glucose: 9 to 18.5 mmol/L');
    expect(t).toContain('• Highest blood ketones: 2.1 mmol/L');
    expect(t).toContain('• Extra insulin given: 8.5 units in 3 doses');
    expect(t).toContain('• Now: Action needed – Ketones: give extra insulin');
    expect(t).toContain('• Next check due:');
    const list = t.slice(t.indexOf('ALL CHECKS'));
    // oldest first
    expect(list.indexOf('glucose 9 mmol/L')).toBeLessThan(list.indexOf('glucose 18.5'));
    expect(list.indexOf('glucose 18.5')).toBeLessThan(list.indexOf('glucose 15.2'));
    expect(list).toContain('glucose 17.8 mmol/L (HIGH), ketones moderate on urine strip (HIGH), gave 3 u');
    expect(list).toContain('→ URGENT: Call the diabetes team now');
    expect(list).toContain('Note: Vomited once');
    expect(t).not.toContain('glucose 7 mmol/L');
    expect(t).toContain('HOW TO READ THIS');
    expect(t).toContain('Usual total daily insulin: 30 units.');
    expect(t).toContain('Diabetes team: 1300 000 000');
    expect(t).toContain('Sent from Sick Day Helper: https://sickday-beta.activationlabs.au');
  });

  it('falls back to "Patient" without a name and handles hypo / untested', () => {
    const t = shareText([entry(0, 3.2, { kind: 'none' }, { title: 'Treat the hypo' })], { ...profile, childName: ' ' }, now);
    expect(t).toContain('Sick day log: Patient');
    expect(t).toContain('glucose 3.2 mmol/L (LOW), ketones not tested');
    expect(t).toContain('• Extra insulin given: none');
  });
});

describe('smsText', () => {
  it('one line per check, oldest first, with totals and where it came from', () => {
    const lines = smsText(log, profile, now).split('\n');
    expect(lines[0]).toBe('Sick day log – Mia');
    expect(lines[1]).toMatch(/^4 checks, /);
    expect(lines[2]).toMatch(/^Mon \d/); // spans two days → day headings
    expect(lines[3]).toMatch(/[AP]M  G 9$/);
    expect(lines[4]).toMatch(/^Tue \d/);
    expect(lines[5]).toMatch(/[AP]M  G 18\.5 · K 2\.1 · \+3u · URGENT$/);
    expect(lines[6]).toMatch(/[AP]M  G 17\.8 · K moderate \(urine\) · \+3u$/);
    expect(lines[7]).toMatch(/[AP]M  G 15\.2 · K 1\.2 · \+2\.5u$/);
    expect(lines[8]).toBe('Extra insulin: 8.5u. Highest ketones 2.1.');
    expect(lines[9]).toMatch(/^Now: Action needed – Ketones: give extra insulin\. Next check .+\.$/);
    expect(lines[10]).toBe('G glucose, K ketones (mmol/L), +u extra insulin');
    expect(lines[11]).toBe('Diabetes team: 1300 000 000');
    expect(lines[12]).toBe('Sent from Sick Day Helper: https://sickday-beta.activationlabs.au');
  });

  it('same day: no day headings; nothing measured → the advice instead', () => {
    const t = smsText(
      [entry(0, 0, { kind: 'none' }, { title: 'Go to hospital emergency now', severity: 'emergency', recheckMinutes: 0 })],
      { ...profile, teamPhone: '' },
      now,
    );
    const lines = t.split('\n');
    expect(lines[1]).toMatch(/^1 check, /);
    expect(lines[2]).toMatch(/[AP]M  EMERGENCY – Go to hospital emergency now$/);
    expect(lines[3]).toBe('Extra insulin: none.');
    expect(lines[4]).toBe('Now: EMERGENCY – Go to hospital emergency now.');
  });
});

describe('mailtoHref', () => {
  it('fills the recipient only when there is one', () => {
    expect(mailtoHref('', 'S', 'B')).toBe('mailto:?subject=S&body=B');
    expect(mailtoHref(' nan@example.com ', 'S', 'a\nb')).toBe('mailto:nan%40example.com?subject=S&body=a%0D%0Ab');
    expect(mailtoHref('a@x.com, b@y.com', 'S', 'B')).toBe('mailto:a%40x.com,b%40y.com?subject=S&body=B');
  });
});
