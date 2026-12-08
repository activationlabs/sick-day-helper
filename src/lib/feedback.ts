/**
 * Sends user feedback (a note, optional category, optional screenshot, optional reply email) to the team's
 * receiver, which emails it on: a Google Apps Script web app (`feedback-apps-script/`) or the Cloudflare Worker
 * (`feedback-worker/`). Nothing is sent until the user taps Send.
 */
/** The receiver's address (repo variable FEEDBACK_URL). Unset: the Feedback tab is hidden. "demo": shown, sending is simulated (demo artifact). */
export const FEEDBACK_URL = ((import.meta.env.VITE_FEEDBACK_URL as string | undefined) ?? '').replace(/\/$/, '');

export const CATEGORIES = [
  { id: 'bug', label: 'Something’s wrong' },
  { id: 'confusing', label: 'Confusing' },
  { id: 'idea', label: 'Idea' },
  { id: 'love', label: 'Love it' },
] as const;
export type Category = (typeof CATEGORIES)[number]['id'];

export interface Feedback {
  note: string;
  category: Category | null;
  contact: string;
  screenshot: string | null; // JPEG data URL
  screen: string; // which tab the user was on
}

/** The running build, e.g. "index-BulkAKkB" (matches the deploy). */
export const buildId = () =>
  document.querySelector('script[type="module"][src*="assets/index-"]')?.getAttribute('src')?.match(/index-[\w-]+/)?.[0] ?? 'dev';

/** Apps Script web apps take the POST at their ".../exec" address; the Worker at "/feedback". */
export const feedbackEndpoint = (url: string) => (/\/exec$/.test(url) ? url : `${url}/feedback`);

export async function sendFeedback(f: Feedback, timeoutMs = 20_000): Promise<void> {
  if (FEEDBACK_URL === 'demo') return new Promise((r) => setTimeout(r, 900)); // demo artifact: pretend
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // text/plain keeps it a "simple" CORS request: no preflight, which Apps Script can't answer. Body is JSON.
    const res = await fetch(feedbackEndpoint(FEEDBACK_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      signal: ctrl.signal,
      body: JSON.stringify({
        note: f.note.trim(),
        category: f.category,
        contact: f.contact.trim(),
        screenshot: f.screenshot,
        context: {
          screen: f.screen,
          build: buildId(),
          userAgent: navigator.userAgent,
          viewport: `${innerWidth}×${innerHeight}@${devicePixelRatio}`,
          theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
          installed: matchMedia('(display-mode: standalone)').matches,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          sentAt: new Date().toISOString(),
        },
      }),
    });
    // Apps Script answers 200 even when the script fails (with an HTML page), so trust only {"ok":true}.
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    if (!res.ok || data?.ok !== true) throw new Error(`Feedback failed: ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}
