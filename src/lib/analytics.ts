/**
 * Anonymous usage analytics (PostHog capture API, no SDK, no autocapture, no session replay).
 *
 * Privacy rules, enforced by what callers pass in:
 *  - never send names, phone numbers, notes or exact readings;
 *  - readings go out only as bands (e.g. glucose "high", ketones "small");
 *  - one random device id, no cookies; the user can turn it off in Setup.
 *
 * Disabled unless VITE_POSTHOG_KEY is set at build time (so dev, tests and forks send nothing).
 */
const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';
const DEVICE_KEY = 'sickday.device.v1';
export const OPT_OUT_KEY = 'sickday.analytics-off.v1';

type Props = Record<string, unknown>;

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

let memoryId: string | null = null;
function deviceId() {
  const saved = read(DEVICE_KEY);
  if (saved) return saved;
  const id = memoryId ?? crypto.randomUUID();
  memoryId = id;
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    /* in-memory id for this visit */
  }
  return id;
}

export const analyticsEnabled = () => Boolean(KEY) && read(OPT_OUT_KEY) !== 'true';

export function track(event: string, props: Props = {}) {
  if (!analyticsEnabled()) return;
  const body = JSON.stringify({
    api_key: KEY,
    event,
    distinct_id: deviceId(),
    timestamp: new Date().toISOString(),
    properties: {
      ...props,
      $lib: 'sickday-web',
      $current_url: location.origin + location.pathname,
      $screen_width: window.innerWidth,
      standalone: matchMedia('(display-mode: standalone)').matches,
    },
  });
  fetch(`${HOST}/i/v0/e/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {
    /* offline or blocked: analytics must never affect the app */
  });
}

/* ---------------- error tracking ---------------- */

export interface Frame {
  function: string;
  filename: string;
  lineno: number;
  colno: number;
  platform: 'web:javascript';
  in_app: boolean;
}

/** Parse a V8 ("at fn (file:1:2)") or Firefox/Safari ("fn@file:1:2") stack into PostHog frames. */
export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split('\n')) {
    const m =
      line.match(/^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/) ?? line.match(/^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/);
    if (!m) continue;
    const filename = m[2];
    frames.push({
      function: m[1] || '?',
      filename,
      lineno: Number(m[3]),
      colno: Number(m[4]),
      platform: 'web:javascript',
      in_app: filename.startsWith(location.origin),
    });
  }
  return frames.reverse(); // PostHog wants the crashing frame last
}

let sentErrors = 0;

/** Report an error. Only the error type, message (trimmed) and code location are sent. */
export function captureError(error: unknown, extra: { handled: boolean; source: string; screen?: string }) {
  if (sentErrors >= 20) return; // don't flood on a crash loop
  sentErrors++;
  const err = error instanceof Error ? error : new Error(String(error));
  track('$exception', {
    $exception_level: 'error',
    $exception_list: [
      {
        type: err.name || 'Error',
        value: err.message.slice(0, 300),
        mechanism: { handled: extra.handled, synthetic: !(error instanceof Error) },
        stacktrace: { type: 'raw', frames: parseStack(err.stack) },
      },
    ],
    source: extra.source,
    screen: extra.screen,
  });
}

/** Catch errors React doesn't see: event handlers, timers, promises. */
export function installErrorTracking() {
  window.addEventListener('error', (e) => captureError(e.error ?? e.message, { handled: false, source: 'window.onerror' }));
  window.addEventListener('unhandledrejection', (e) =>
    captureError(e.reason, { handled: false, source: 'unhandledrejection' }),
  );
}
