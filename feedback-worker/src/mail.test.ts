import { describe, expect, it } from 'vitest';
import { buildMime, parseSubmission, subjectFor, type Submission } from './mail';

const shot = 'data:image/jpeg;base64,' + 'A'.repeat(200);
const ok = { note: '  The ketone box was hard to find\nsecond line ', category: 'confusing', contact: ' mum@example.com ', screenshot: shot, context: { screen: 'check', build: 'index-abc', nested: { x: 1 } } };

describe('parseSubmission', () => {
  it('tidies a good submission and drops what it does not expect', () => {
    const s = parseSubmission(ok) as Submission;
    expect(s.note).toBe('The ketone box was hard to find\nsecond line');
    expect(s.category).toBe('confusing');
    expect(s.contact).toBe('mum@example.com');
    expect(s.screenshot).toBe(shot);
    expect(s.context).toEqual({ screen: 'check', build: 'index-abc' });
  });

  it('rejects empty, bad screenshots; ignores an invalid reply address or unknown category', () => {
    expect(parseSubmission({ note: '  ' })).toBe('Empty feedback');
    expect(parseSubmission(null)).toBe('Expected JSON');
    expect(parseSubmission({ ...ok, screenshot: 'data:text/html;base64,PGI+' })).toBe('Bad screenshot');
    expect(parseSubmission({ ...ok, screenshot: 'data:image/jpeg;base64,' + 'A'.repeat(3_100_000) })).toBe('Screenshot too large');
    const s = parseSubmission({ ...ok, contact: 'not an email\r\nBcc: x@y.z', category: 'spam' }) as Submission;
    expect(s.contact).toBe('');
    expect(s.category).toBeNull();
    expect((parseSubmission({ category: 'love' }) as Submission).note).toBe('');
  });
});

describe('email', () => {
  const s = parseSubmission(ok) as Submission;
  it('subject names the type and the first line of the note', () => {
    expect(subjectFor(s)).toBe('Sick Day Helper feedback · Confusing: The ketone box was hard to find…');
    expect(subjectFor(parseSubmission({ category: 'love' }) as Submission)).toBe('Sick Day Helper feedback · Love it');
  });

  it('builds a MIME message with text, HTML and the screenshot, reply-to the parent', () => {
    const raw = buildMime(s, { from: 'noreply@feedback.example.com', to: 'team@example.com', id: 'abc123', date: new Date('2026-12-09T00:00:00Z') });
    expect(raw).toContain('From: Sick Day Helper <noreply@feedback.example.com>\r\n');
    expect(raw).toContain('To: team@example.com\r\n');
    expect(raw).toContain('Reply-To: mum@example.com\r\n');
    expect(raw).toContain('Message-ID: <abc123@feedback.example.com>\r\n');
    expect(raw).toMatch(/Subject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\r\n/); // "·" and "…" are encoded
    expect(raw).toContain('Content-Type: text/plain; charset=UTF-8');
    expect(raw).toContain('Content-Type: text/html; charset=UTF-8');
    expect(raw).toContain('Content-ID: <screenshot>');
    expect(raw.split('\r\n').every((l) => l.length <= 998)).toBe(true);
    const html = raw.split('Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0];
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(html.replace(/\r\n/g, '')), (c) => c.charCodeAt(0)));
    expect(decoded).toContain('The ketone box was hard to find');
    expect(decoded).toContain('cid:screenshot');
  });

  it('escapes HTML in the note', () => {
    const raw = buildMime(parseSubmission({ note: '<script>x</script>' }) as Submission, { from: 'a@b.c', to: 't@b.c', id: 'i' });
    const html = raw.split('Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0];
    const decoded = atob(html.replace(/\r\n/g, ''));
    expect(decoded).toContain('&lt;script&gt;');
    expect(decoded).not.toContain('<script>');
    expect(raw).not.toContain('Reply-To');
    expect(raw).not.toContain('Content-ID');
  });
});
