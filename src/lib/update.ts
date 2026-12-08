/**
 * Keeps an open app on the newest deploy. A home-screen app is often resumed rather than reloaded, so it can run
 * an old build for days. When the app comes back to the screen (and every 30 min), compare the build this page
 * runs with the one the site serves; if they differ, reload — straight away when nothing is being entered,
 * otherwise ask first (`onAsk`) so a half-entered check is never lost.
 */

/** The build a page runs, e.g. "assets/index-BulkAKkB.js". */
export const buildOf = (html: string) => html.match(/assets\/index-[\w-]+\.js/)?.[0] ?? null;

const busy = new Set<string>();
/** Mark (by key, e.g. "check", "feedback") that the user is in the middle of something a reload would throw away. */
export const setBusy = (key: string, b: boolean) => {
  if (b) busy.add(key);
  else busy.delete(key);
};

const RELOADED_FOR = 'sickday.reloaded-for';
const CACHE = 'sickday-v1';
const EVERY_MS = 30 * 60_000;

function currentBuild() {
  const s = document.querySelector('script[type="module"][src*="assets/index-"]');
  return s ? buildOf(s.getAttribute('src') ?? '') : null;
}

/** Drop old builds' scripts and styles from the offline cache (fonts are shared between builds). */
async function pruneOldAssets() {
  if (!('caches' in window)) return;
  const keep = new Set(
    [...document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[href]')].map(
      (el) => new URL(el.getAttribute('src') ?? el.getAttribute('href') ?? '', location.href).pathname,
    ),
  );
  const cache = await caches.open(CACHE);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (/\/assets\/index-[\w-]+\.(js|css)$/.test(path) && !keep.has(path)) await cache.delete(req);
  }
}

export function installUpdateCheck(onAsk: (reload: () => void) => void) {
  const current = currentBuild();
  if (!current) return () => {}; // dev server
  pruneOldAssets().catch(() => {});

  const check = async () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine) return;
    let latest: string | null = null;
    try {
      const res = await fetch(`./?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) latest = buildOf(await res.text());
    } catch {
      return;
    }
    if (!latest || latest === current) return;
    // Already reloaded once for this build but still got the old page (CDN catching up): don't loop.
    const session = (() => {
      try {
        return sessionStorage;
      } catch {
        return null; // storage blocked
      }
    })();
    if (!session || session.getItem(RELOADED_FOR) === latest) return; // without a record, never risk a loop
    const reload = () => {
      session.setItem(RELOADED_FOR, latest);
      location.reload();
    };
    if (busy.size) onAsk(reload);
    else reload();
  };

  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  const timer = setInterval(check, EVERY_MS);
  return () => {
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
    window.removeEventListener('focus', check);
    clearInterval(timer);
  };
}
