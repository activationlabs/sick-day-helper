import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/** Loads Code.gs with stand-ins for the Apps Script services it uses. */
function load(props: Record<string, string> = { FEEDBACK_TO: 'team@example.com' }) {
  const sent: { to: string; subject: string; text: string; opts: Record<string, unknown> }[] = [];
  const rows: unknown[][] = [];
  const cache = new Map<string, string>();
  const blob = (bytes: unknown, type: string, name: string) => ({ bytes, type, name, copyBlob: () => blob(bytes, type, name), setName: (n: string) => blob(bytes, type, n) });
  const g = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t: string) => ({ setMimeType: () => ({ getContent: () => t }) }) },
    MailApp: { sendEmail: vi.fn((to, subject, text, opts) => sent.push({ to, subject, text, opts })) },
    Utilities: { getUuid: () => '12345678-abcd', base64Decode: (b: string) => Buffer.from(b, 'base64'), newBlob: blob },
    CacheService: { getScriptCache: () => ({ get: (k: string) => cache.get(k) ?? null, put: (k: string, v: string) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    SpreadsheetApp: { openById: () => ({ getSheets: () => [{ getLastRow: () => rows.length, appendRow: (r: unknown[]) => rows.push(r) }] }) },
    console: { log: () => {}, error: () => {} },
  };
  const src = readFileSync(new URL('./Code.gs', import.meta.url), 'utf8');
  const api = new Function(...Object.keys(g), `${src}; return { doPost, doGet };`)(...Object.values(g)) as {
    doPost: (e: unknown) => { getContent: () => string };
    doGet: () => { getContent: () => string };
  };
  const post = (body: unknown) => JSON.parse(api.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  return { post, get: () => JSON.parse(api.doGet().getContent()), sent, rows };
}

const shot = 'data:image/jpeg;base64,' + Buffer.from('fake jpeg').toString('base64');

describe('feedback Apps Script', () => {
  it('emails a note with the screenshot inline, replying to the parent', () => {
    const { post, sent } = load();
    const res = post({ note: 'Chart looks wrong\nmore detail', category: 'bug', contact: 'parent@example.com', screenshot: shot, context: { screen: 'log', build: 'index-abc' } });
    expect(res.ok).toBe(true);
    expect(sent).toHaveLength(1);
    const m = sent[0];
    expect(m.to).toBe('team@example.com');
    expect(m.subject).toBe('Sick Day Helper feedback · Something’s wrong: Chart looks wrong…');
    expect(m.opts.replyTo).toBe('parent@example.com');
    expect(m.opts.htmlBody).toContain('cid:screenshot');
    expect((m.opts.inlineImages as { screenshot: { type: string } }).screenshot.type).toBe('image/jpeg');
    expect(m.text).toContain('screen: log');
  });

  it('escapes HTML in the note', () => {
    const { post, sent } = load();
    post({ note: '<script>x</script>' });
    expect(sent[0].opts.htmlBody).toContain('&lt;script&gt;');
    expect(sent[0].opts.htmlBody).not.toContain('<script>');
  });

  it('rejects empty, malformed and oversized input without sending', () => {
    const { post, sent } = load();
    expect(post('not json').error).toBe('Expected JSON');
    expect(post({ note: '  ' }).error).toBe('Empty feedback');
    expect(post({ note: 'x', screenshot: 'data:text/html;base64,AAAA' }).error).toBe('Bad screenshot');
    expect(post({ note: 'x', screenshot: 'data:image/jpeg;base64,' + 'A'.repeat(3_000_001) }).error).toBe('Screenshot too large');
    expect(sent).toHaveLength(0);
  });

  it('drops a bad reply address instead of using it', () => {
    const { post, sent } = load();
    post({ note: 'hi', contact: 'not an email' });
    expect(sent[0].opts.replyTo).toBeUndefined();
  });

  it('fails clearly when the inbox is not set', () => {
    const { post, get } = load({});
    expect(post({ note: 'hi' }).error).toBe('FEEDBACK_TO is not set');
    expect(get()).toEqual({ ok: true, email: false });
  });

  it('caps sending per hour', () => {
    const { post, sent } = load();
    for (let i = 0; i < 60; i++) expect(post({ note: `n${i}` }).ok).toBe(true);
    expect(post({ note: 'one too many' }).error).toBe('Too many requests');
    expect(sent).toHaveLength(60);
  });

  it('logs to the sheet when SHEET_ID is set, with formulas kept as text', () => {
    const { post, rows } = load({ FEEDBACK_TO: 'team@example.com', SHEET_ID: 'sheet1' });
    post({ note: '=HYPERLINK("http://x")', category: 'idea' });
    expect(rows[0][0]).toBe('Received');
    expect(rows[1][1]).toBe('Idea');
    expect(rows[1][2]).toBe('\'=HYPERLINK("http://x")');
  });
});
