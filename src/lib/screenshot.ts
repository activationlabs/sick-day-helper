/**
 * A picture of what the user sees right now, for feedback. The page is drawn from the DOM (browsers don't let
 * a web page take a real screenshot), then fixed / sticky bars (header, tab bar) are drawn on top where they
 * sit on screen, since a DOM snapshot would put them at the top / bottom of the whole page instead.
 * The feedback UI itself (`data-no-screenshot`) is left out. Loaded on demand: the library isn't in the main bundle.
 */
export async function captureScreen(scale = Math.min(devicePixelRatio || 1, 2)): Promise<string | null> {
  try {
    const { domToCanvas } = await import('modern-screenshot');
    const root = document.getElementById('root');
    if (!root) return null;
    const w = innerWidth;
    const h = innerHeight;
    const y = scrollY;
    const bg = getComputedStyle(document.body).backgroundColor;
    const skip = (n: Node) => !(n instanceof HTMLElement && n.dataset.noScreenshot !== undefined);
    const pinned = [...root.querySelectorAll<HTMLElement>('*')].filter((el) => {
      const p = getComputedStyle(el).position;
      if (p !== 'fixed' && p !== 'sticky') return false;
      if (el.closest('[data-no-screenshot]')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < h;
    });
    // Keep the bars' space in the page snapshot (a sticky header takes room) but don't draw them there.
    pinned.forEach((el) => el.setAttribute('data-ss-pinned', ''));
    const page = await domToCanvas(root, {
      scale,
      backgroundColor: bg,
      filter: skip,
      onCloneNode: (clone) => {
        if (clone instanceof HTMLElement)
          clone.querySelectorAll<HTMLElement>('[data-ss-pinned]').forEach((el) => (el.style.visibility = 'hidden'));
      },
    }).finally(() => pinned.forEach((el) => el.removeAttribute('data-ss-pinned')));
    const out = document.createElement('canvas');
    out.width = Math.round(w * scale);
    out.height = Math.round(h * scale);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, out.width, out.height);
    const top = root.getBoundingClientRect().top + y; // page offset of #root
    ctx.drawImage(page, 0, (y - top) * scale, out.width, out.height, 0, 0, out.width, out.height);

    for (const el of pinned) {
      const r = el.getBoundingClientRect();
      const bar = await domToCanvas(el, { scale, filter: skip });
      ctx.fillStyle = bg; // translucent bars (backdrop blur) get a solid backing
      ctx.fillRect(r.left * scale, r.top * scale, r.width * scale, r.height * scale);
      ctx.drawImage(bar, r.left * scale, r.top * scale, r.width * scale, r.height * scale);
    }
    return out.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}
