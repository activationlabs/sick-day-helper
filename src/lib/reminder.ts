import { APP_URL } from './guidelines';

/** 20261208T154000Z */
const utc = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Escape text for an iCalendar property. */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);

export interface Reminder {
  due: number; // ms
  title: string;
  details: string;
}

export function reminderFor(due: number, name: string): Reminder {
  return {
    due,
    title: name.trim() ? `Check ${name.trim()}’s glucose & ketones` : 'Check glucose & ketones',
    details: `Then enter the results in Sick Day Helper to see what to do next: ${APP_URL}`,
  };
}

/** An .ics event at the due time with an alarm, for Apple / Outlook / Samsung calendars. */
export function icsText(r: Reminder, now = Date.now()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sick Day Helper//EN',
    'BEGIN:VEVENT',
    `UID:${r.due}-${Math.random().toString(36).slice(2)}@sickday`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(r.due)}`,
    `DTEND:${utc(r.due + 10 * 60_000)}`,
    `SUMMARY:${esc(r.title)}`,
    `DESCRIPTION:${esc(r.details)}`,
    `URL:${APP_URL}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(r.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export const googleCalendarHref = (r: Reminder) =>
  'https://calendar.google.com/calendar/render?action=TEMPLATE' +
  `&text=${encodeURIComponent(r.title)}` +
  `&dates=${utc(r.due)}/${utc(r.due + 10 * 60_000)}` +
  `&details=${encodeURIComponent(r.details)}`;

/** Download the .ics (on a phone this opens the "Add to calendar" sheet). */
export function downloadIcs(r: Reminder) {
  const url = URL.createObjectURL(new Blob([icsText(r)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sick-day-check.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
