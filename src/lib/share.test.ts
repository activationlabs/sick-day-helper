import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from './guidelines';
import { gmailHref, isIOS, mailtoHref, shareText } from './share';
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

describe('gmailHref', () => {
  it('opens the Gmail app on iOS and Gmail on the web elsewhere, with everything filled in', () => {
    expect(gmailHref('nan@example.com', 'Sick day log: Mia', 'a\nb', true)).toBe(
      'googlegmail:///co?to=nan%40example.com&subject=Sick%20day%20log%3A%20Mia&body=a%0Ab',
    );
    expect(gmailHref('', 'S', 'B')).toBe('https://mail.google.com/mail/?view=cm&fs=1&to=&su=S&body=B');
    expect(gmailHref('a@x.com; b@y.com', 'S', 'B')).toContain('to=a%40x.com%2Cb%40y.com');
  });

  it('detects iPhone and iPad', () => {
    expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true); // iPadOS
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIOS('Mozilla/5.0 (Linux; Android 15)', 5)).toBe(false);
  });
});

describe('mailtoHref', () => {
  it('fills the recipient only when there is one', () => {
    expect(mailtoHref('', 'S', 'B')).toBe('mailto:?subject=S&body=B');
    expect(mailtoHref(' nan@example.com ', 'S', 'a\nb')).toBe('mailto:nan%40example.com?subject=S&body=a%0D%0Ab');
    expect(mailtoHref('a@x.com, b@y.com', 'S', 'B')).toBe('mailto:a%40x.com,b%40y.com?subject=S&body=B');
  });
});
