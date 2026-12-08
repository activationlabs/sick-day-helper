import { glucoseBand, ketoneBand } from './engine';
import { APP_URL } from './guidelines';
import type { LogEntry, Profile } from './types';

const GLUCOSE_WORD = { hypo: 'LOW', low: 'in range', mid: 'above range', high: 'HIGH' } as const;
const SEVERITY_WORD = { emergency: 'EMERGENCY', urgent: 'URGENT', action: 'Action needed', monitor: 'Keep watching' } as const;
const KETONE_WORD = { none: 'normal', small: 'raised', large: 'HIGH', unknown: 'not tested' } as const;

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function glucoseText(e: LogEntry) {
  const g = e.input.glucose;
  return g > 0 ? `${g} mmol/L (${GLUCOSE_WORD[glucoseBand(g)]})` : 'not entered';
}

function ketoneText(e: LogEntry) {
  const k = e.input.ketones;
  const word = KETONE_WORD[ketoneBand(k)];
  if (k.kind === 'blood') return `${k.value} mmol/L blood (${word})`;
  if (k.kind === 'urine') return `${k.level} on urine strip (${word})`;
  return word;
}

/**
 * Plain-text update for a carer or the diabetes team, written so someone who has never
 * seen the app can read it in an SMS.
 */
export function shareText(log: LogEntry[], profile: Profile, now = Date.now()): string {
  const name = profile.childName.trim() || 'Patient';
  const insulin =
    profile.method === 'pump'
      ? `insulin pump${profile.pumpModel ? ` (${profile.pumpModel})` : ''}${profile.hybridClosedLoop ? ', auto mode' : ''}`
      : 'insulin pens / injections';

  const [latest, ...rest] = log; // newest first
  const out = [`Sick day update: ${name}`, `Type 1 diabetes · ${insulin}`, ''];

  if (latest) {
    const due = new Date(latest.time).getTime() + latest.recheckMinutes * 60_000;
    out.push(
      `LATEST CHECK (${when(latest.time)})`,
      `${SEVERITY_WORD[latest.severity]} – ${latest.title}`,
      `• Glucose: ${glucoseText(latest)}`,
      `• Ketones: ${ketoneText(latest)}`,
      `• Extra insulin given: ${latest.doseGiven ? `${latest.doseGiven} units` : 'none'}`,
    );
    if (latest.note) out.push(`• Note: ${latest.note}`);
    if (latest.recheckMinutes && due > now - 6 * 3600_000) out.push(`Next check due: ${clock(due)}`);
  }

  const earlier = rest.filter((e) => new Date(e.time).getTime() >= now - 24 * 3600_000);
  if (earlier.length) {
    out.push('', 'EARLIER (last 24 h)');
    for (const e of earlier) {
      out.push(
        `• ${when(e.time)}: glucose ${e.input.glucose || '?'}, ketones ${
          e.input.ketones.kind === 'blood' ? e.input.ketones.value : e.input.ketones.kind === 'urine' ? e.input.ketones.level : '?'
        }${e.doseGiven ? `, gave ${e.doseGiven} u` : ''} → ${e.title}`,
      );
    }
  }
  const older = rest.length - earlier.length;
  if (older > 0) out.push(`(${older} older check${older > 1 ? 's' : ''} not shown)`);

  out.push(
    '',
    'HOW TO READ THIS',
    'Glucose target 4–8 mmol/L. Under 4 is a hypo (low).',
    'Ketones under 0.6 are normal; over 1.5 is high.',
    'High ketones + glucose over 13 can become dangerous (DKA).',
  );
  if (profile.tdd) out.push(`Usual total daily insulin: ${profile.tdd} units.`);
  if (profile.teamPhone) out.push(`Diabetes team: ${profile.teamPhone}`);
  out.push('', `Sent from Sick Day Helper: ${APP_URL}`);
  return out.join('\n');
}

export const shareSubject = (profile: Profile) => `Sick day update: ${profile.childName.trim() || 'Patient'}`;

/** Opens the default mail app with subject and body filled in. */
export const mailtoHref = (subject: string, body: string) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;

/** Opens the messages app with the body filled in ("?&body=" works on both iOS and Android). */
export const smsHref = (body: string) => `sms:?&body=${encodeURIComponent(body)}`;
