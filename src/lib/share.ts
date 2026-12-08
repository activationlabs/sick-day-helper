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

/** How far back a shared log reaches (same as the trend chart). */
export const SHARE_MS = 7 * 24 * 3600_000;

const dayHeading = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const dayKey = (t: number) => new Date(t).toDateString();
const ketoneShort = (e: LogEntry) => {
  const k = e.input.ketones;
  return k.kind === 'blood' ? String(k.value) : k.kind === 'urine' ? `${k.level} (urine)` : null;
};
const t_ = (e: LogEntry) => new Date(e.time).getTime();

/** Checks to share, oldest first, so the pattern reads top to bottom. */
function episode(log: LogEntry[], now: number) {
  return log.filter((e) => t_(e) >= now - SHARE_MS).sort((a, b) => t_(a) - t_(b));
}

/** Totals over the shared checks. */
function summary(checks: LogEntry[]) {
  const gs = checks.map((e) => e.input.glucose).filter((g) => g > 0);
  const ks = checks.flatMap((e) => (e.input.ketones.kind === 'blood' ? [e.input.ketones.value] : []));
  const doses = checks.flatMap((e) => (e.doseGiven ? [e.doseGiven] : []));
  const total = Math.round(doses.reduce((a, b) => a + b, 0) * 10) / 10;
  return { gs, ks, doses, total };
}

/** "Tue 9:40 AM – 3:40 PM" or "Mon 9:40 AM – Tue 3:40 PM" */
function span(checks: LogEntry[]) {
  const a = t_(checks[0]);
  const b = t_(checks.at(-1)!);
  if (checks.length === 1) return when(checks[0].time);
  return `${when(checks[0].time)} – ${dayKey(a) === dayKey(b) ? clock(b) : when(checks.at(-1)!.time)}`;
}

function nextCheck(e: LogEntry, now: number) {
  const due = t_(e) + e.recheckMinutes * 60_000;
  return e.recheckMinutes && due > now - 6 * 3600_000 ? clock(due) : null;
}

/**
 * The full sick day record for email: a summary, then every check of the last 7 days (oldest first,
 * grouped by day), written so someone who has never seen the app can read the pattern.
 */
export function shareText(log: LogEntry[], profile: Profile, now = Date.now()): string {
  const name = profile.childName.trim() || 'Patient';
  const insulin =
    profile.method === 'pump'
      ? `insulin pump${profile.pumpModel ? ` (${profile.pumpModel})` : ''}${profile.hybridClosedLoop ? ', auto mode' : ''}`
      : 'insulin pens / injections';

  const checks = episode(log, now);
  const out = [`Sick day log: ${name}`, `Type 1 diabetes · ${insulin}`, ''];

  if (!checks.length) out.push('No checks in the last 7 days.');
  else {
    const latest = checks.at(-1)!;
    const { gs, ks, doses, total } = summary(checks);
    out.push('SUMMARY', `• ${checks.length} check${checks.length > 1 ? 's' : ''}: ${span(checks)}`);
    if (gs.length) out.push(`• Glucose: ${Math.min(...gs)} to ${Math.max(...gs)} mmol/L`);
    if (ks.length) out.push(`• Highest blood ketones: ${Math.max(...ks)} mmol/L`);
    out.push(`• Extra insulin given: ${doses.length ? `${total} units in ${doses.length} dose${doses.length > 1 ? 's' : ''}` : 'none'}`);
    out.push(`• Now: ${SEVERITY_WORD[latest.severity]} – ${latest.title}`);
    const next = nextCheck(latest, now);
    if (next) out.push(`• Next check due: ${next}`);

    out.push('', 'ALL CHECKS (oldest first)');
    let day = '';
    for (const e of checks) {
      if (dayKey(t_(e)) !== day) {
        day = dayKey(t_(e));
        out.push('', dayHeading(t_(e)));
      }
      out.push(
        `• ${clock(t_(e))}: glucose ${glucoseText(e)}, ketones ${ketoneText(e)}${e.doseGiven ? `, gave ${e.doseGiven} u` : ''}`,
        `  → ${SEVERITY_WORD[e.severity]}: ${e.title}`,
      );
      if (e.note) out.push(`  Note: ${e.note}`);
    }
  }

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

/**
 * The same record, compact for a text message: one line per check (oldest first), totals, and what's next.
 *
 *   Sick day log – Mia
 *   4 checks, Tue 9:40 AM – 3:40 PM
 *   9:40 AM  G 16 · K 0.9
 *   11:40 AM  G 18.5 · K 2.1 · +3u
 *   ...
 *   Extra insulin: 8.5u. Highest ketones 2.1.
 *   Now: Action needed – Ketones: give extra insulin. Next check 5:40 PM.
 *   G glucose, K ketones (mmol/L), +u extra insulin
 *   Sent from Sick Day Helper: https://…
 */
export function smsText(log: LogEntry[], profile: Profile, now = Date.now()): string {
  const name = profile.childName.trim() || 'Patient';
  const checks = episode(log, now);
  const out = [`Sick day log – ${name}`];
  if (!checks.length) out.push('No checks in the last 7 days.');
  else {
    out.push(`${checks.length} check${checks.length > 1 ? 's' : ''}, ${span(checks)}`);
    const multiDay = dayKey(t_(checks[0])) !== dayKey(t_(checks.at(-1)!));
    let day = '';
    for (const e of checks) {
      if (multiDay && dayKey(t_(e)) !== day) {
        day = dayKey(t_(e));
        const d = new Date(t_(e));
        out.push(`${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`);
      }
      const bits = [clock(t_(e))];
      const vals: string[] = [];
      if (e.input.glucose > 0) vals.push(`G ${e.input.glucose}`);
      const k = ketoneShort(e);
      if (k) vals.push(`K ${k}`);
      if (e.doseGiven) vals.push(`+${e.doseGiven}u`);
      const serious = e.severity === 'emergency' || e.severity === 'urgent';
      if (!vals.length) vals.push(serious ? `${SEVERITY_WORD[e.severity]} – ${e.title}` : e.title);
      else if (serious) vals.push(SEVERITY_WORD[e.severity]);
      out.push([...bits, vals.join(' · ')].join('  '));
    }
    const { ks, total } = summary(checks);
    const totals = [`Extra insulin: ${total ? `${total}u` : 'none'}.`];
    if (ks.length) totals.push(`Highest ketones ${Math.max(...ks)}.`);
    out.push(totals.join(' '));
    const latest = checks.at(-1)!;
    const next = nextCheck(latest, now);
    out.push(`Now: ${SEVERITY_WORD[latest.severity]} – ${latest.title}.${next ? ` Next check ${next}.` : ''}`);
    out.push('G glucose, K ketones (mmol/L), +u extra insulin');
  }
  if (profile.teamPhone) out.push(`Diabetes team: ${profile.teamPhone}`);
  out.push(`Sent from Sick Day Helper: ${APP_URL}`);
  return out.join('\n');
}

export const shareSubject = (profile: Profile) => `Sick day log: ${profile.childName.trim() || 'Patient'}`;

/** Opens the default mail app with subject and body filled in. */
export const mailtoHref = (to: string, subject: string, body: string) =>
  `mailto:${to
    .split(/[,;\s]+/)
    .filter(Boolean)
    .map(encodeURIComponent)
    .join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;

/** Opens the messages app with the body filled in ("?&body=" works on both iOS and Android). */
export const smsHref = (to: string, body: string) =>
  `sms:${to.replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(body)}`;
