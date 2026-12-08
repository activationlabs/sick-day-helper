/**
 * Sends user feedback (a note, optional category, optional screenshot, optional reply email) to the feedback
 * Worker (`feedback-worker/`), which emails it to the team. Nothing is sent until the user taps Send.
 */
/** The feedback Worker's address (repo variable FEEDBACK_URL). Unset: the Feedback bookmark is hidden. "demo": shown, sending is simulated (demo artifact). */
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

export async function sendFeedback(f: Feedback, timeoutMs = 20_000): Promise<void> {
  if (FEEDBACK_URL === 'demo') return new Promise((r) => setTimeout(r, 900)); // demo artifact: pretend
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${FEEDBACK_URL}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    if (!res.ok) throw new Error(`Feedback failed: ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}
