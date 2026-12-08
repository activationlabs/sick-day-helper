import { ChevronLeft } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LogEntry } from '@/lib/types';
import { cn } from '@/lib/utils';

/* Colours validated with the dataviz palette checker (CVD-safe blue/orange, light + dark). */
const GLUCOSE = 'stroke-[#2563eb] dark:stroke-[#3b82f6]';
const GLUCOSE_FILL = 'fill-[#2563eb] dark:fill-[#3b82f6]';
const KETONE = 'stroke-[#ea580c]';
const KETONE_FILL = 'fill-[#ea580c]';

export interface TrendPoint {
  t: number; // ms
  glucose: number | null;
  ketones: number | null; // blood mmol/L only
  dose: number | null; // extra insulin given (u)
  now?: boolean;
}

/** Build the episode: checks in the last 24 h (oldest first), plus the current unsaved reading. */
export function episodePoints(log: LogEntry[], current?: Omit<TrendPoint, 't' | 'dose'>): TrendPoint[] {
  const since = Date.now() - HISTORY_MS;
  const pts: TrendPoint[] = log
    .filter((e) => new Date(e.time).getTime() >= since)
    .map((e) => ({
      t: new Date(e.time).getTime(),
      glucose: e.input.glucose > 0 ? e.input.glucose : null,
      ketones: e.input.ketones.kind === 'blood' ? e.input.ketones.value : null,
      dose: e.doseGiven,
    }))
    .reverse();
  if (current) pts.push({ ...current, t: Date.now(), dose: null, now: true });
  return pts;
}

/** True if there is at least one glucose or blood ketone value to draw. */
export const hasReadings = (pts: TrendPoint[]) => pts.some((p) => p.glucose !== null || p.ketones !== null);

/** "6 AM", "12 PM", "6 PM"; midnight shows the day ("Tue"). Ticks fall on local 6-hour marks. */
function tickLabel(t: number) {
  const d = new Date(t);
  if (d.getHours() === 0) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleTimeString(undefined, { hour: 'numeric' });
}

const hhmm = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const M = { l: 30, r: 34, t: 10, b: 22 }; // fixed y-axis gutters (left: scale, right: threshold labels)
const PAD = { l: 10, r: 28 }; // inside the scrolling plot, so end markers and dose labels aren't clipped
/** The visible width always shows 36 hours. Older checks scroll off to the left. */
export const WINDOW_MS = 36 * 3600_000;
/** How far back the chart reaches (a long illness can run for days). */
export const HISTORY_MS = 7 * 24 * 3600_000;

interface Scale {
  x: (i: number) => number; // x of check i
  xt: (t: number) => number; // x of a time
  ticks: number[]; // label times
  plotW: number; // full (scrollable) plot width
}

function Panel({
  title,
  unit,
  pts,
  value,
  domain,
  lines,
  stroke,
  fill,
  scale,
  viewW,
  showDoses,
  active,
  setActive,
  register,
  moreLeft,
}: {
  title: string;
  unit: string;
  pts: TrendPoint[];
  value: (p: TrendPoint) => number | null;
  domain: [number, number];
  lines: { v: number; label: string }[];
  stroke: string;
  fill: string;
  scale: Scale;
  viewW: number;
  showDoses?: boolean;
  active: number | null;
  setActive: (i: number | null) => void;
  register: (el: HTMLDivElement | null) => void;
  moreLeft: boolean;
}) {
  const { x, plotW } = scale;
  const H = showDoses ? 150 : 130;
  const plotB = H - M.b - (showDoses ? 18 : 0);
  const y = (v: number) => plotB - ((v - domain[0]) / (domain[1] - domain[0])) * (plotB - M.t);
  const series = pts.map((p, i) => ({ i, p, v: value(p) })).filter((d) => d.v !== null) as {
    i: number;
    p: TrendPoint;
    v: number;
  }[];
  const path = series.map((d, k) => `${k ? 'L' : 'M'}${x(d.i).toFixed(1)},${y(d.v).toFixed(1)}`).join('');
  const last = series.at(-1);
  const act = active !== null ? series.find((d) => d.i === active) : undefined;

  // Dose labels: newest first, skipping any that would run into one already placed (the marker still shows).
  const doseLabelled = new Set<number>();
  let placedX = Infinity;
  for (let i = pts.length - 1; i >= 0; i--) {
    if (pts[i].dose && placedX - x(i) >= 34) {
      doseLabelled.add(i);
      placedX = x(i);
    }
  }

  // nearest point by x for tap / hover
  const pick = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    let best: number | null = null;
    let bd = Infinity;
    for (const d of series) {
      const dist = Math.abs(x(d.i) - px);
      if (dist < bd) {
        bd = dist;
        best = d.i;
      }
    }
    setActive(bd < 40 ? best : null);
  };

  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium">
          {title} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
        </span>
        {last && (
          <span className="tabular-nums">
            <span className="text-xs text-muted-foreground">{last.p.now ? 'Now ' : 'Last '}</span>
            <b>{last.v}</b>
          </span>
        )}
      </figcaption>
      <div className="relative" style={{ height: H }}>
        {/* scrolling plot: time runs left to right, opens scrolled to the newest */}
        <div
          ref={register}
          data-chart-scroll
          className="absolute inset-y-0 overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:thin]"
          style={{ left: M.l, width: Math.max(viewW - M.l - M.r, 0) }}
        >
          <svg
            width={plotW}
            height={H}
            role="img"
            aria-label={`${title} over time`}
            className="block touch-pan-x select-none"
            onPointerMove={(e) => e.pointerType === 'mouse' && pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          >
            {lines.map((l) => (
              <line
                key={l.v}
                x1={0}
                x2={plotW}
                y1={y(l.v)}
                y2={y(l.v)}
                className="stroke-muted-foreground/40"
                strokeDasharray="4 4"
              />
            ))}
            <line x1={0} x2={plotW} y1={plotB} y2={plotB} className="stroke-border" />

            {act && <line x1={x(act.i)} x2={x(act.i)} y1={M.t} y2={plotB} className="stroke-foreground/30" />}

            {series.length > 1 && (
              <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" className={stroke} />
            )}
            {series.map((d) => (
              <circle
                key={d.i}
                cx={x(d.i)}
                cy={y(d.v)}
                r={d.p.now ? 6 : 4}
                strokeWidth={2}
                className={cn(fill, 'stroke-card')}
              />
            ))}
            {last?.p.now && (
              <circle
                cx={x(last.i)}
                cy={y(last.v)}
                r={10}
                fill="none"
                strokeWidth={1.5}
                className={cn(stroke, 'opacity-40')}
              />
            )}

            {showDoses &&
              pts.map(
                (p, i) =>
                  p.dose && (
                    <g key={`d${i}`}>
                      <path
                        d={`M${x(i) - 5},${plotB + 16} L${x(i) + 5},${plotB + 16} L${x(i)},${plotB + 8} Z`}
                        className="fill-violet-600 dark:fill-violet-400"
                      />
                      {doseLabelled.has(i) && <text
                        x={x(i) > plotW - 36 ? x(i) - 8 : x(i) + 8}
                        y={plotB + 16}
                        textAnchor={x(i) > plotW - 36 ? 'end' : 'start'}
                        className="fill-muted-foreground text-[11px]"
                      >
                        {p.dose}u
                      </text>}
                    </g>
                  ),
              )}

            {scale.ticks.map((t) => {
              const px = scale.xt(t);
              return (
                <g key={t}>
                  <line x1={px} x2={px} y1={plotB} y2={plotB + 4} className="stroke-border" />
                  <text x={px} y={H - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                    {tickLabel(t)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* earlier checks are off to the left: fade + arrow */}
        {moreLeft && (
          <div
            className="pointer-events-none absolute inset-y-0 flex w-8 items-center bg-gradient-to-r from-card to-transparent"
            style={{ left: M.l }}
            aria-hidden
          >
            <ChevronLeft className="size-4 text-muted-foreground" />
          </div>
        )}
        {/* fixed y axis (left) and threshold labels (right) stay put while the plot scrolls */}
        <svg className="pointer-events-none absolute top-0 left-0" width={M.l} height={H} aria-hidden>
          <text x={M.l - 6} y={plotB + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
            {domain[0]}
          </text>
          <text x={M.l - 6} y={M.t + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
            {domain[1]}
          </text>
        </svg>
        <svg className="pointer-events-none absolute top-0 right-0" width={M.r} height={H} aria-hidden>
          {lines.map((l) => (
            <text key={l.v} x={6} y={y(l.v) + 4} className="fill-muted-foreground text-[11px]">
              {l.label}
            </text>
          ))}
        </svg>
      </div>
      {/* tooltip */}
      <div className="h-5 text-xs text-muted-foreground tabular-nums" aria-live="polite">
        {act && (
          <>
            {act.p.now ? 'Now' : hhmm(act.p.t)} · <b className="text-foreground">{act.v}</b> {unit}
            {act.p.dose ? ` · gave ${act.p.dose} u` : ''}
          </>
        )}
      </div>
    </figure>
  );
}

/**
 * Glucose and ketones over the episode: two small charts sharing one time axis (never a dual axis).
 * Time runs left to right from the first check; the visible width is always 36 hours. When the checks
 * span more than that the plot scrolls sideways, opened at the right end so the newest is in view.
 * Both charts scroll together.
 */
export function TrendCharts({ pts }: { pts: TrendPoint[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const scrollers = useRef<Set<HTMLDivElement>>(new Set());
  const [moreLeft, setMoreLeft] = useState(false);

  const viewPlot = Math.max(w - M.l - M.r, 1);
  const pxPerMs = Math.max(viewPlot - PAD.l - PAD.r, 1) / WINDOW_MS;
  const t0 = pts[0]?.t ?? 0;
  const tEnd = pts.at(-1)?.t ?? 0;
  const xt = (t: number) => PAD.l + (t - t0) * pxPerMs;
  const plotW = Math.max(xt(tEnd) + PAD.r, viewPlot);
  const ticks: number[] = [];
  const tMax = tEnd + 3600_000; // no labels over the empty future
  // local 6-hour marks (midnight, 6 AM, noon, 6 PM), stepping by the clock so daylight saving is right
  const d = new Date(t0);
  d.setMinutes(0, 0, 0);
  d.setHours(Math.ceil((d.getHours() + (t0 > d.getTime() ? 1 : 0)) / 6) * 6);
  for (; d.getTime() <= tMax; d.setHours(d.getHours() + 6)) {
    const px = xt(d.getTime());
    if (px > 14 && px < plotW - 14) ticks.push(d.getTime());
  }
  const scale: Scale = { x: (i) => xt(pts[i].t), xt, ticks, plotW };

  // Open at the newest data (right end) whenever the data or width changes.
  const lastT = pts.at(-1)?.t;
  useLayoutEffect(() => {
    for (const el of scrollers.current) el.scrollLeft = el.scrollWidth;
    const first = scrollers.current.values().next().value;
    setMoreLeft(!!first && first.scrollLeft > 2);
  }, [lastT, pts.length, w]);

  const register = (el: HTMLDivElement | null) => {
    if (!el) return;
    if (scrollers.current.has(el)) return;
    scrollers.current.add(el);
    el.addEventListener('scroll', () => {
      for (const other of scrollers.current) if (other !== el && other.scrollLeft !== el.scrollLeft) other.scrollLeft = el.scrollLeft;
      setMoreLeft(el.scrollLeft > 2);
    });
  };

  const gMax = Math.max(20, ...pts.map((p) => p.glucose ?? 0));
  const kMax = Math.max(2, ...pts.map((p) => p.ketones ?? 0));
  const hasKetones = pts.some((p) => p.ketones !== null);

  return (
    <div ref={ref} className="grid gap-2">
      <Panel
        title="Glucose"
        unit="mmol/L"
        pts={pts}
        value={(p) => p.glucose}
        domain={[0, Math.ceil(gMax / 5) * 5]}
        lines={[
          { v: 4, label: '4' },
          { v: 13, label: '13' },
        ]}
        stroke={GLUCOSE}
        fill={GLUCOSE_FILL}
        scale={scale}
        viewW={w}
        showDoses
        active={active}
        setActive={setActive}
        register={register}
        moreLeft={moreLeft}
      />
      {hasKetones && (
        <Panel
          title="Blood ketones"
          unit="mmol/L"
          pts={pts}
          value={(p) => p.ketones}
          domain={[0, Math.ceil(kMax)]}
          lines={[
            { v: 0.6, label: '0.6' },
            { v: 1.5, label: '1.5' },
          ]}
          stroke={KETONE}
          fill={KETONE_FILL}
          scale={scale}
          viewW={w}
          active={active}
          setActive={setActive}
          register={register}
          moreLeft={moreLeft}
        />
      )}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <svg width="10" height="8" aria-hidden>
          <path d="M0,8 L10,8 L5,0 Z" className="fill-violet-600 dark:fill-violet-400" />
        </svg>
        Extra insulin given · dashed lines = plan thresholds
      </div>
    </div>
  );
}
