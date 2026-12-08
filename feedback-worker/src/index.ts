/**
 * Sick Day Helper feedback Worker. POST /feedback (JSON from the app) →
 *   1. kept in KV for 90 days (so nothing is lost if email fails), and
 *   2. emailed to the team via the send_email binding (note, context, screenshot inline + attached).
 * Rate limited per IP. Only the app's origins may call it from a browser.
 */
import { EmailMessage } from 'cloudflare:email';
import { buildMime, parseSubmission } from './mail';

interface Env {
  FEEDBACK: KVNamespace;
  EMAIL?: SendEmail;
  LIMIT?: RateLimit;
  FEEDBACK_TO: string; // team inbox (a verified destination address)
  FEEDBACK_FROM: string; // sender on the email-enabled subdomain
  ALLOWED_ORIGINS: string; // comma separated
}

const json = (body: unknown, status: number, cors: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? '';
    const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    const ok = allowed.includes(origin) || /^http:\/\/localhost:\d+$/.test(origin);
    const cors: HeadersInit = ok
      ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' }
      : {};
    const url = new URL(req.url);

    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors });
    if (url.pathname === '/health') return json({ ok: true, email: Boolean(env.EMAIL && env.FEEDBACK_TO) }, 200, cors);
    if (url.pathname !== '/feedback' || req.method !== 'POST') return json({ error: 'Not found' }, 404, cors);
    if (!ok) return json({ error: 'Origin not allowed' }, 403, cors);

    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
    if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) return json({ error: 'Too many requests' }, 429, cors);
    if (Number(req.headers.get('content-length') ?? 0) > 4_000_000) return json({ error: 'Too large' }, 413, cors);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Expected JSON' }, 400, cors);
    }
    const s = parseSubmission(body);
    if (typeof s === 'string') return json({ error: s }, 400, cors);

    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID().slice(0, 8)}`;
    const country = (req as Request & { cf?: { country?: string } }).cf?.country;
    if (country) s.context.country = country;

    let stored = false;
    try {
      await env.FEEDBACK.put(`feedback:${id}`, JSON.stringify({ id, ...s }), { expirationTtl: 90 * 24 * 3600 });
      stored = true;
    } catch (e) {
      console.error('kv put failed', e);
    }

    let emailed = false;
    if (env.EMAIL && env.FEEDBACK_TO) {
      try {
        const raw = buildMime(s, { from: env.FEEDBACK_FROM, to: env.FEEDBACK_TO, id });
        await env.EMAIL.send(new EmailMessage(env.FEEDBACK_FROM, env.FEEDBACK_TO, raw));
        emailed = true;
      } catch (e) {
        console.error('email failed', e);
      }
    }
    if (!stored && !emailed) return json({ error: 'Could not save feedback' }, 500, cors);
    return json({ ok: true, id, emailed }, 200, cors);
  },
} satisfies ExportedHandler<Env>;
