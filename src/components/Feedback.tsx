import { Bug, Heart, HelpCircle, ImageOff, Lightbulb, Loader2, MessageSquareHeart, Send, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics';
import { CATEGORIES, FEEDBACK_URL, sendFeedback, type Category } from '@/lib/feedback';
import { captureScreen } from '@/lib/screenshot';
import { setBusy } from '@/lib/update';
import { cn } from '@/lib/utils';

const ICONS: Record<Category, typeof Bug> = { bug: Bug, confusing: HelpCircle, idea: Lightbulb, love: Heart };
const TAB_Y_KEY = 'sickday.feedback-tab.v1';
const TAB_H = 92;

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null; // storage blocked: still works, just doesn't remember
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

type Phase = 'closed' | 'capturing' | 'open' | 'sending' | 'sent' | 'closing';

const lengthBand = (n: number) => (n === 0 ? '0' : n < 50 ? '<50' : n < 200 ? '<200' : '200+');

/**
 * Always-there "Feedback" bookmark on the right edge. Tap: the screen is captured (shutter flash), the shot
 * shrinks into a sheet where the user adds a note, then it's sent to the team. Drag the bookmark up or down
 * to move it out of the way.
 */
export function Feedback({ screen }: { screen: string }) {
  return FEEDBACK_URL ? <FeedbackBookmark screen={screen} /> : null;
}

function FeedbackBookmark({ screen }: { screen: string }) {
  const [phase, setPhase] = useState<Phase>('closed');
  const [shot, setShot] = useState<string | null>(null);
  const [keepShot, setKeepShot] = useState(true);
  const [note, setNote] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [contact, setContact] = useState('');
  const [error, setError] = useState(false);
  const [done, setDone] = useState(false);
  const [preview, setPreview] = useState(false);
  const [flash, setFlash] = useState(false);
  const [fly, setFly] = useState<'start' | 'go' | null>(null);
  const [flyTo, setFlyTo] = useState<DOMRect | null>(null);
  const thumbRef = useRef<HTMLButtonElement>(null);

  // bookmark position (fraction of the screen height), draggable
  const [tabY, setTabY] = useState(() => {
    const v = Number(store.get(TAB_Y_KEY));
    return v > 0 && v < 1 ? v : 0.62;
  });
  const drag = useRef<{ y0: number; t0: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hello, setHello] = useState(() => !store.get(TAB_Y_KEY + '.seen'));

  const open = phase !== 'closed';
  useEffect(() => {
    setBusy('feedback', open && phase !== 'sent');
    return () => setBusy('feedback', false);
  }, [open, phase]);

  // one gentle "I'm here" peek on first use
  useEffect(() => {
    if (!hello) return;
    const t = setTimeout(() => {
      setHello(false);
      store.set(TAB_Y_KEY + '.seen', '1');
    }, 4200);
    return () => clearTimeout(t);
  }, [hello]);

  const start = useCallback(async () => {
    if (phase !== 'closed') return;
    setPhase('capturing');
    track('feedback_opened', { screen });
    setFlash(true);
    navigator.vibrate?.(8);
    const img = await captureScreen();
    setShot(img);
    setKeepShot(Boolean(img));
    setError(false);
    setDone(false);
    setFly(img ? 'start' : null);
    setPhase('open');
  }, [phase, screen]);

  // The captured image flies from full screen into the thumbnail once the sheet has slid up.
  const onSheetIn = (e: React.AnimationEvent) => {
    if (e.target !== e.currentTarget || fly !== 'start' || !thumbRef.current) return; // chips animate too
    setFlyTo(thumbRef.current.getBoundingClientRect());
    requestAnimationFrame(() => setFly('go'));
  };

  // Never leave the shot mid-air if an animation/transition event is missed (busy device, reduced motion).
  useEffect(() => {
    if (!fly) return;
    const t = setTimeout(() => setFly(null), fly === 'start' ? 1200 : 800);
    return () => clearTimeout(t);
  }, [fly]);

  const close = useCallback(() => {
    if (phase === 'closed' || phase === 'closing') return;
    setPreview(false);
    setPhase('closing');
    setTimeout(() => {
      setPhase('closed');
      setFly(null);
      setFlyTo(null);
    }, 260);
  }, [phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (preview ? setPreview(false) : close());
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, preview, close]);

  const canSend = (note.trim() !== '' || category !== null) && phase === 'open';

  const send = async () => {
    if (!canSend) return;
    setPhase('sending');
    setError(false);
    try {
      await sendFeedback({ note, category, contact, screenshot: keepShot ? shot : null, screen });
      track('feedback_sent', { category, has_screenshot: keepShot && Boolean(shot), note_length: lengthBand(note.trim().length), has_contact: contact.trim() !== '' });
      setDone(true);
      setPhase('sent');
      setNote('');
      setCategory(null);
      setTimeout(() => {
        setPhase((p) => (p === 'sent' ? 'closing' : p));
        setTimeout(() => {
          setPhase((p) => (p === 'closing' ? 'closed' : p));
          setShot(null);
          setFly(null);
          setFlyTo(null);
        }, 260);
      }, 2200);
    } catch {
      setPhase('open');
      setError(true);
    }
  };

  // ---- bookmark drag ----
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { y0: e.clientY, t0: tabY, moved: false };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    setDragging(true);
    const min = 90 / innerHeight;
    const max = (innerHeight - 110 - TAB_H) / innerHeight;
    setTabY(Math.min(max, Math.max(min, d.t0 + dy / innerHeight)));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d?.moved) store.set(TAB_Y_KEY, String(tabY));
    else start();
  };

  const flyStyle = (): CSSProperties => {
    if (fly === 'go' && flyTo) {
      const s = flyTo.width / innerWidth;
      return {
        transform: `translate(${flyTo.left}px, ${flyTo.top}px) scale(${s}) rotate(-3deg)`,
        borderRadius: 12 / s,
        transition: 'transform 520ms cubic-bezier(.2,.9,.25,1.05), border-radius 520ms ease',
      };
    }
    return { transform: 'translate(0,0) scale(0.92)', borderRadius: 28, transition: 'transform 260ms cubic-bezier(.2,.9,.3,1), border-radius 260ms' };
  };

  return (
    <div data-no-screenshot>
      {/* the bookmark */}
      <button
        type="button"
        aria-label="Send feedback"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => ((drag.current = null), setDragging(false))}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), start())}
        style={{ top: `${tabY * 100}%`, height: TAB_H, touchAction: 'none' }}
        className={cn(
          'feedback-tab fixed right-0 z-30 flex w-9 flex-col items-center justify-center gap-1.5 bg-violet-600 pl-1 text-white shadow-lg shadow-violet-900/25 outline-none focus-visible:ring-3 focus-visible:ring-violet-300 dark:bg-violet-500',
          open ? 'translate-x-full opacity-0' : 'translate-x-1.5 hover:translate-x-0 active:translate-x-0',
          dragging ? 'scale-105 cursor-grabbing transition-none' : 'transition-[translate,opacity,scale] duration-300 ease-out',
          hello && !open && 'feedback-tab-hello',
        )}
      >
        <MessageSquareHeart className="size-4 shrink-0" />
        <span className="text-[11px] font-semibold tracking-wide [writing-mode:vertical-rl] rotate-180">Feedback</span>
      </button>

      {/* shutter flash */}
      {flash && <div className="feedback-flash pointer-events-none fixed inset-0 z-[60] bg-white" onAnimationEnd={() => setFlash(false)} />}

      {open && (
        <>
          <div
            className={cn(
              'fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]',
              phase === 'closing' ? 'animate-out fade-out duration-200 fill-mode-forwards' : 'animate-in fade-in duration-300',
            )}
            onClick={close}
          />

          {/* the screenshot flying into the sheet */}
          {shot && fly && (
            <img
              src={shot}
              alt=""
              aria-hidden
              className="pointer-events-none fixed top-0 left-0 z-[55] w-screen origin-top-left shadow-2xl ring-1 ring-black/10"
              style={flyStyle()}
              onTransitionEnd={(e) => e.propertyName === 'transform' && fly === 'go' && setFly(null)}
            />
          )}

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Send feedback"
            onAnimationEnd={onSheetIn}
            className={cn(
              'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88svh] max-w-xl flex-col rounded-t-3xl bg-background shadow-2xl',
              phase === 'closing' ? 'feedback-sheet-out' : 'feedback-sheet-in',
            )}
          >
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="h-1.5 w-10 rounded-full bg-muted-foreground/25" />
            </div>

            {done ? (
              <Thanks />
            ) : (
              <div className="grid gap-4 overflow-y-auto px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Send feedback</h2>
                    <p className="text-sm text-muted-foreground">What’s working, what isn’t? We read every message.</p>
                  </div>
                  <Button variant="ghost" size="icon" aria-label="Close" className="-mt-1 -mr-2 rounded-full" onClick={close}>
                    <X />
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2" role="group" aria-label="Type of feedback">
                  {CATEGORIES.map(({ id, label }, i) => {
                    const Icon = ICONS[id];
                    const on = category === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setCategory(on ? null : id)}
                        style={{ animationDelay: `${120 + i * 45}ms` }}
                        className={cn(
                          'feedback-chip flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-all duration-200 active:scale-95',
                          on
                            ? 'border-violet-600 bg-violet-600 text-white shadow-md shadow-violet-600/25 dark:border-violet-500 dark:bg-violet-500'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        <Icon className={cn('size-4 transition-transform duration-300', on && 'scale-110', on && id === 'love' && 'fill-current')} />
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-3">
                  <textarea
                    aria-label="Your feedback"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Tell us what happened or what you’d like…"
                    rows={4}
                    maxLength={4000}
                    className="min-h-28 flex-1 resize-none rounded-xl border border-input bg-transparent px-3 py-2.5 text-base outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-violet-500 focus-visible:ring-3 focus-visible:ring-violet-500/20"
                  />
                  {shot && (
                    <div className="relative w-[4.5rem] shrink-0 self-start pt-1">
                      <button
                        ref={thumbRef}
                        type="button"
                        aria-label={keepShot ? 'View screenshot' : 'Add the screenshot back'}
                        onClick={() => (keepShot ? setPreview(true) : setKeepShot(true))}
                        className={cn(
                          'block w-full -rotate-3 overflow-hidden rounded-xl bg-muted shadow-md ring-1 ring-black/10 transition-[scale,rotate,filter] duration-300',
                          fly ? 'opacity-0' : 'feedback-thumb-land',
                          !keepShot && 'scale-90 rotate-0 opacity-40 grayscale transition-[scale,rotate,filter,opacity]',
                        )}
                        style={{ aspectRatio: `${innerWidth} / ${innerHeight}` }}
                      >
                        <img src={shot} alt="Screenshot of the app" className="size-full object-cover object-top" />
                        {!keepShot && (
                          <span className="absolute inset-0 grid place-items-center">
                            <ImageOff className="size-5 text-foreground" />
                          </span>
                        )}
                      </button>
                      {keepShot && !fly && (
                        <button
                          type="button"
                          aria-label="Remove screenshot"
                          onClick={() => setKeepShot(false)}
                          className="feedback-pop absolute -top-1 -right-2 grid size-6 place-items-center rounded-full bg-foreground text-background shadow ring-2 ring-background transition-transform active:scale-90"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {shot && (
                  <p className="-mt-2 text-xs text-muted-foreground">
                    {keepShot
                      ? 'The screenshot shows this screen, which may include names and readings. Tap × to leave it out.'
                      : 'Screenshot left out. Tap it to add it back.'}
                  </p>
                )}

                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  aria-label="Email for a reply (optional)"
                  placeholder="Email, if you’d like a reply (optional)"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  className="h-11 rounded-xl border border-input bg-transparent px-3 text-base outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-violet-500 focus-visible:ring-3 focus-visible:ring-violet-500/20"
                />

                {error && (
                  <p role="alert" className="feedback-shake rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    Couldn’t send. Check your connection and try again.
                  </p>
                )}

                <Button
                  className="h-12 rounded-xl bg-violet-600 text-base text-white hover:bg-violet-700 dark:bg-violet-500 dark:hover:bg-violet-600"
                  disabled={!canSend}
                  onClick={send}
                >
                  {phase === 'sending' ? (
                    <>
                      <Loader2 className="animate-spin" /> Sending…
                    </>
                  ) : (
                    <>
                      <Send className="feedback-send-icon" /> Send
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>

          {preview && shot && (
            <div
              className="fixed inset-0 z-[70] grid place-items-center bg-black/80 p-6 animate-in fade-in duration-200"
              onClick={() => setPreview(false)}
            >
              <img src={shot} alt="Screenshot of the app, full size" className="max-h-full max-w-full rounded-2xl shadow-2xl animate-in zoom-in-90 duration-300" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Animated check mark and a thank-you, shown after sending. */
function Thanks() {
  return (
    <div className="grid place-items-center gap-3 px-6 pt-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] text-center" role="status">
      <div className="relative">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Heart
            key={i}
            className="feedback-heart absolute top-1/2 left-1/2 size-4 fill-violet-400 text-violet-400"
            style={{ '--a': `${i * 60 - 90}deg`, animationDelay: `${380 + i * 30}ms` } as CSSProperties}
          />
        ))}
        <svg viewBox="0 0 52 52" className="size-16">
          <circle cx="26" cy="26" r="24" className="feedback-check-circle fill-violet-600 dark:fill-violet-500" />
          <path d="M15 27l7 7 15-16" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="feedback-check-mark" />
        </svg>
      </div>
      <div className="feedback-rise text-lg font-semibold">Thanks for the feedback!</div>
      <div className="feedback-rise text-sm text-muted-foreground [animation-delay:120ms]">It’s on its way to the team.</div>
    </div>
  );
}
