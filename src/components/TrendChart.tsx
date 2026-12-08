import { useEffect, useRef, useState } from 'react';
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
  const since = Date.now() - 24 * 3600_000;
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

const M = { l: 30, r: 34, t: 10, b: 22 };

function Panel({
  title,
  unit,
  pts,
  value,
  domain,
  lines,
  stroke,
  fill,
  x,
  width,
  showDoses,
  active,
  setActive,
}: {
  title: string;
  unit: string;
  pts: TrendPoint[];
  value: (p: TrendPoint) => number | null;
  domain: [number, number];
  lines: { v: number; label: string }[];
  stroke: string;
  fill: string;
  x: (t: number) => number;
  width: number;
  showDoses?: boolean;
  active: number | null;
  setActive: (i: number | null) => void;
}) {
  const H = showDoses ? 150 : 130;
  const plotB = H - M.b - (showDoses ? 18 : 0);
  const y = (v: number) => plotB - ((v - domain[0]) / (domain[1] - domain[0])) * (plotB - M.t);
  const series = pts.map((p, i) => ({ i, p, v: value(p) })).filter((d) => d.v !== null) as {
    i: number;
    p: TrendPoint;
    v: number;
  }[];
  const path = series.map((d, k) => `${k ? 'L' : 'M'}${x(d.p.t).toFixed(1)},${y(d.v).toFixed(1)}`).join('');
  const last = series.at(-1);
  const act = active !== null ? series.find((d) => d.i === active) : undefined;

  // nearest point by x for tap / hover
  const pick = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    let best: number | null = null;
    let bd = Infinity;
    for (const d of series) {
      const dist = Math.abs(x(d.p.t) - px);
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
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`${title} over time`}
        className="block touch-none overflow-visible select-none"
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
      >
        {/* threshold lines */}
        {lines.map((l) => (
          <g key={l.v}>
            <line
              x1={M.l}
              x2={width - M.r}
              y1={y(l.v)}
              y2={y(l.v)}
              className="stroke-muted-foreground/40"
              strokeDasharray="4 4"
            />
            <text x={width - M.r + 6} y={y(l.v) + 4} className="fill-muted-foreground text-[11px]">
              {l.label}
            </text>
          </g>
        ))}
        {/* baseline + y extremes */}
        <line x1={M.l} x2={width - M.r} y1={plotB} y2={plotB} className="stroke-border" />
        <text x={M.l - 6} y={plotB + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
          {domain[0]}
        </text>
        <text x={M.l - 6} y={M.t + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
          {domain[1]}
        </text>

        {/* crosshair */}
        {act && <line x1={x(act.p.t)} x2={x(act.p.t)} y1={M.t} y2={plotB} className="stroke-foreground/30" />}

        {/* line + points */}
        {series.length > 1 && <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" className={stroke} />}
        {series.map((d) => (
          <circle
            key={d.i}
            cx={x(d.p.t)}
            cy={y(d.v)}
            r={d.p.now ? 6 : 4}
            strokeWidth={2}
            className={cn(fill, 'stroke-card')}
          />
        ))}
        {last?.p.now && (
          <circle cx={x(last.p.t)} cy={y(last.v)} r={10} fill="none" strokeWidth={1.5} className={cn(stroke, 'opacity-40')} />
        )}

        {/* extra insulin doses */}
        {showDoses &&
          pts.map(
            (p, i) =>
              p.dose && (
                <g key={`d${i}`}>
                  <path
                    d={`M${x(p.t) - 5},${plotB + 16} L${x(p.t) + 5},${plotB + 16} L${x(p.t)},${plotB + 8} Z`}
                    className="fill-violet-600 dark:fill-violet-400"
                  />
                  <text
                    x={x(p.t) + 8}
                    y={plotB + 16}
                    className="fill-muted-foreground text-[11px]"
                  >
                    {p.dose}u
                  </text>
                </g>
              ),
          )}

        {/* x labels: first and last time */}
        {pts.length > 0 && (
          <>
            {pts.length > 1 && x(pts.at(-1)!.t) - x(pts[0].t) > 80 && (
              <text x={x(pts[0].t)} y={H - 4} textAnchor="start" className="fill-muted-foreground text-[11px]">
                {hhmm(pts[0].t)}
              </text>
            )}
            {(
              <text x={x(pts.at(-1)!.t)} y={H - 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {pts.at(-1)!.now ? 'Now' : hhmm(pts.at(-1)!.t)}
              </text>
            )}
          </>
        )}
      </svg>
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

/** Glucose and ketones over the episode: two small charts sharing one time axis (never a dual axis). */
export function TrendCharts({ pts }: { pts: TrendPoint[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const t1 = pts.at(-1)?.t ?? 1;
  const span = Math.max(t1 - (pts[0]?.t ?? 0), 30 * 60_000);
  const t0 = t1 - span; // a single (or very recent) check sits at the right edge, where "now" is
  const pad = 10; // keep end markers inside
  const x = (t: number) => M.l + pad + ((t - t0) / span) * (w - M.l - M.r - pad * 2);

  const gMax = Math.max(20, ...pts.map((p) => p.glucose ?? 0)) ;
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
        x={x}
        width={w}
        showDoses
        active={active}
        setActive={setActive}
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
          x={x}
          width={w}
          active={active}
          setActive={setActive}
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
