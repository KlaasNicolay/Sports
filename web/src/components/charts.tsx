import { useEffect, useRef, useState } from "react";

function niceStep(rough: number): number {
  if (rough <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow;
}

/** Ronde grenzen en tussenstappen voor de y-as, zodat de aslabels hele getallen zijn. */
function niceScale(min: number, max: number, whole = false): { lo: number; hi: number; ticks: number[] } {
  if (max <= min) max = min + 1;
  const step = whole ? Math.max(1, niceStep((max - min) / 3)) : niceStep((max - min) / 3);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

export interface BarDatum {
  key: string;
  /** korte aslabel, bv. "3 nov" of "nov" */
  label: string;
  /** volledige omschrijving voor de tooltip, bv. "Week van 3 nov" */
  title: string;
  value: number;
}

/**
 * Staafgrafiek voor één reeks over tijd. De laatste staaf (de lopende week
 * of maand) is de accentkleur; eerdere perioden zijn rustiger.
 */
export function BarChart({
  data,
  format,
  axisFormat = format,
  whole,
  label,
}: {
  data: BarDatum[];
  format: (v: number) => string;
  /** Korte notatie voor de aslabels; één eenheid voor de hele as. */
  axisFormat?: (v: number) => string;
  /** De waarden zijn aantallen: gebruik alleen hele getallen op de as. */
  whole?: boolean;
  label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const { hi: top, ticks } = niceScale(0, Math.max(...data.map((d) => d.value), 0), whole);
  const shown = hover ?? data.length - 1;
  // Bij veel staven tonen we niet elk aslabel, anders lopen ze in elkaar.
  const every = data.length > 8 ? 2 : 1;

  return (
    <figure className="chart" aria-label={label}>
      <div className="chart-plot">
        <div className="chart-grid" aria-hidden="true">
          {ticks
            .slice()
            .reverse()
            .map((t) => (
              <div key={t} className="chart-gridline">
                <span>{axisFormat(t)}</span>
              </div>
            ))}
        </div>
        <div className="bars" onMouseLeave={() => setHover(null)}>
          {data.map((d, i) => (
            <button
              key={d.key}
              type="button"
              className="bar-slot"
              data-current={i === data.length - 1 ? "" : undefined}
              data-active={i === shown ? "" : undefined}
              aria-label={`${d.title}: ${format(d.value)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              {i === shown && (
                <span className="bar-tip" role="status">
                  <strong>{format(d.value)}</strong>
                  <span>{d.title}</span>
                </span>
              )}
              <span className="bar" style={{ height: `${(d.value / top) * 100}%` }} />
            </button>
          ))}
        </div>
      </div>
      <div className="chart-x" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.key}>{(data.length - 1 - i) % every === 0 ? d.label : ""}</span>
        ))}
      </div>
    </figure>
  );
}

export interface LinePoint {
  key: string;
  date: string;
  value: number;
  /** tekst voor de tooltip, bv. "3 nov · Kracht A" */
  title: string;
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Lijngrafiek voor het verloop van één waarde, met een punt per training. */
export function LineChart({
  points,
  format,
  axisFormat = format,
  label,
}: {
  points: LinePoint[];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  label: string;
}) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const height = 200;
  const pad = { top: 28, right: 20, bottom: 26, left: 52 };

  const values = points.map((p) => p.value);
  const times = points.map((p) => Date.parse(p.date));
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  // Een beetje ruimte boven en onder, zodat de lijn niet tegen de rand ligt.
  const span = maxV - minV || Math.max(1, maxV * 0.1);
  const { lo, hi, ticks } = niceScale(Math.max(0, minV - span * 0.15), maxV + span * 0.15);
  const t0 = times[0];
  const t1 = times[times.length - 1];

  const innerW = Math.max(0, width - pad.left - pad.right);
  const innerH = height - pad.top - pad.bottom;
  const x = (t: number) => pad.left + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
  const y = (v: number) => pad.top + innerH - ((v - lo) / (hi - lo)) * innerH;
  const coords = points.map((p, i) => ({ x: x(times[i]), y: y(p.value) }));
  const path = coords.map((c, i) => `${i ? "L" : "M"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const active = hover ?? points.length - 1;
  const dayFmt = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" });

  const nearest = (clientX: number, rect: DOMRect) => {
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < coords.length; i++) {
      if (Math.abs(coords[i].x - px) < Math.abs(coords[best].x - px)) best = i;
    }
    setHover(best);
  };

  return (
    <figure className="chart" aria-label={label}>
      <div ref={ref} className="line-wrap" style={{ height }}>
        {width > 0 && points.length > 0 && (
          <>
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={`${label}. Laatste waarde ${format(points[points.length - 1].value)}.`}
              onPointerMove={(e) => nearest(e.clientX, e.currentTarget.getBoundingClientRect())}
              onPointerDown={(e) => nearest(e.clientX, e.currentTarget.getBoundingClientRect())}
              onPointerLeave={() => setHover(null)}
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line className="grid" x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} />
                  <text className="tick" x={pad.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle">
                    {axisFormat(t)}
                  </text>
                </g>
              ))}
              <text className="tick" x={pad.left} y={height - 6} textAnchor="start">
                {dayFmt.format(t0)}
              </text>
              {t1 !== t0 && (
                <text className="tick" x={width - pad.right} y={height - 6} textAnchor="end">
                  {dayFmt.format(t1)}
                </text>
              )}
              {coords.length > 1 && (
                <>
                  <path
                    className="area"
                    d={`${path} L${coords[coords.length - 1].x},${pad.top + innerH} L${coords[0].x},${pad.top + innerH} Z`}
                  />
                  <path className="line" d={path} />
                </>
              )}
              {hover !== null && (
                <line className="crosshair" x1={coords[hover].x} x2={coords[hover].x} y1={pad.top} y2={pad.top + innerH} />
              )}
              {coords.map((c, i) => (
                <circle key={points[i].key} className="dot" data-active={i === active ? "" : undefined} cx={c.x} cy={c.y} r={i === active ? 5 : 4} />
              ))}
            </svg>
            <div
              className="line-tip"
              role="status"
              style={{
                left: Math.min(Math.max(coords[active].x, 70), width - 70),
                top: Math.max(coords[active].y - 14, 0),
              }}
            >
              <strong>{format(points[active].value)}</strong>
              <span>{points[active].title}</span>
            </div>
          </>
        )}
      </div>
    </figure>
  );
}
