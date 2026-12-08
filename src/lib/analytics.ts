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

type Props = Record<string, string | number | boolean | null | undefined>;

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
