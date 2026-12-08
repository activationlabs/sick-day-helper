/** Pure helpers for the feedback Worker: validating a submission and building the email (MIME). Unit tested. */

export interface Submission {
  note: string;
  category: string | null;
  contact: string;
  screenshot: string | null; // data:image/jpeg;base64,…
  context: Record<string, unknown>;
}

const CATEGORY_LABEL: Record<string, string> = {
  bug: 'Something’s wrong',
  confusing: 'Confusing',
  idea: 'Idea',
  love: 'Love it',
};
const MAX_NOTE = 4000;
const MAX_SHOT = 3_000_000; // base64 chars (~2.2 MB image)
const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

/** Checks and tidies a submission; returns an error message instead when it isn't acceptable. */
export function parseSubmission(body: unknown): Submission | string {
  if (!body || typeof body !== 'object') return 'Expected JSON';
  const b = body as Record<string, unknown>;
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, MAX_NOTE) : '';
  const category = typeof b.category === 'string' && b.category in CATEGORY_LABEL ? b.category : null;
  if (!note && !category) return 'Empty feedback';
  const contact = typeof b.contact === 'string' && EMAIL_RE.test(b.contact.trim()) ? b.contact.trim().slice(0, 200) : '';
  let screenshot: string | null = null;
  if (typeof b.screenshot === 'string' && b.screenshot) {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.screenshot)) return 'Bad screenshot';
    if (b.screenshot.length > MAX_SHOT) return 'Screenshot too large';
    screenshot = b.screenshot;
  }
  const context: Record<string, unknown> = {};
  if (b.context && typeof b.context === 'object')
    for (const [k, v] of Object.entries(b.context as Record<string, unknown>).slice(0, 20))
      if (['string', 'number', 'boolean'].includes(typeof v)) context[k.slice(0, 40)] = typeof v === 'string' ? v.slice(0, 300) : v;
  return { note, category, contact, screenshot, context };
}

export const categoryLabel = (c: string | null) => (c ? CATEGORY_LABEL[c] ?? c : null);

export function subjectFor(s: Submission) {
  const first = s.note.split('\n')[0].slice(0, 60);
  const label = categoryLabel(s.category);
  return `Sick Day Helper feedback${label ? ` · ${label}` : ''}${first ? `: ${first}${s.note.length > first.length ? '…' : ''}` : ''}`;
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function textBody(s: Submission, id: string) {
  const lines = [
    categoryLabel(s.category) ? `Type: ${categoryLabel(s.category)}` : null,
    '',
    s.note || '(no note)',
    '',
    s.contact ? `Reply to: ${s.contact}` : 'No reply email given.',
    s.screenshot ? 'Screenshot attached.' : 'No screenshot.',
    '',
    '— Context —',
    ...Object.entries(s.context).map(([k, v]) => `${k}: ${v}`),
    `id: ${id}`,
  ];
  return lines.filter((l) => l !== null).join('\n');
}

export function htmlBody(s: Submission, id: string) {
  const rows = Object.entries(s.context)
    .map(([k, v]) => `<tr><td style="color:#6b7280;padding:2px 12px 2px 0">${esc(k)}</td><td>${esc(String(v))}</td></tr>`)
    .join('');
  const label = categoryLabel(s.category);
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#111;max-width:640px">
${label ? `<p><span style="background:#7c3aed;color:#fff;border-radius:999px;padding:3px 10px;font-size:13px">${esc(label)}</span></p>` : ''}
<p style="font-size:16px;white-space:pre-wrap">${s.note ? esc(s.note) : '<i>(no note)</i>'}</p>
<p>${s.contact ? `Reply to: <a href="mailto:${esc(s.contact)}">${esc(s.contact)}</a>` : 'No reply email given.'}</p>
${s.screenshot ? '<p><img src="cid:screenshot" alt="Screenshot" style="max-width:320px;border:1px solid #e5e7eb;border-radius:12px"></p>' : '<p style="color:#6b7280">No screenshot.</p>'}
<table style="font-size:12px;border-top:1px solid #e5e7eb;margin-top:16px;padding-top:8px">${rows}<tr><td style="color:#6b7280;padding-right:12px">id</td><td>${esc(id)}</td></tr></table>
</body></html>`;
}

/** RFC 2047 encoded-word for non-ASCII headers. */
const header = (t: string) => (/^[\x20-\x7e]*$/.test(t) ? t : `=?UTF-8?B?${b64(t)}?=`);
const b64 = (t: string) => btoa(String.fromCharCode(...new TextEncoder().encode(t)));
const wrap = (b: string) => b.replace(/.{1,76}/g, '$&\r\n').trimEnd();

/** A complete MIME message: text + HTML, with the screenshot inline (shown in the HTML) and attached. */
export function buildMime(s: Submission, o: { from: string; to: string; id: string; date?: Date }) {
  const related = `related-${o.id}`;
  const alt = `alt-${o.id}`;
  const domain = o.from.split('@')[1];
  const head = [
    `From: Sick Day Helper <${o.from}>`,
    `To: ${o.to}`,
    s.contact ? `Reply-To: ${s.contact}` : null,
    `Subject: ${header(subjectFor(s))}`,
    `Date: ${(o.date ?? new Date()).toUTCString()}`,
    `Message-ID: <${o.id}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${related}"`,
  ].filter(Boolean);
  const parts = [
    `--${related}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    `--${alt}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(b64(textBody(s, o.id))),
    `--${alt}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(b64(htmlBody(s, o.id))),
    `--${alt}--`,
  ];
  if (s.screenshot) {
    parts.push(
      `--${related}`,
      'Content-Type: image/jpeg; name="screenshot.jpg"',
      'Content-Transfer-Encoding: base64',
      'Content-ID: <screenshot>',
      'Content-Disposition: inline; filename="screenshot.jpg"',
      '',
      wrap(s.screenshot.split(',')[1]),
    );
  }
  parts.push(`--${related}--`, '');
  return [...head, '', ...parts].join('\r\n');
}
