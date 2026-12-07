import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { ExerciseStatRow } from "../../../shared/types";
import { api, type OverviewRow } from "../api";
import { BarChart, type BarDatum } from "../components/charts";
import { Empty, ErrorNote, Icon, Loading, PageHead, Segmented } from "../components/ui";
import { CATEGORY_LABEL, duration, kg, seconds, shortDate, volume, volumeAxis } from "../format";

type Period = "week" | "month";
type Metric = "sessions" | "duration" | "volume";

const PERIODS = 12;

interface Bucket {
  start: Date;
  sessions: number;
  durationSec: number;
  volumeKg: number;
  kcal: number;
  prs: number;
}

function periodStart(d: Date, period: Period): Date {
  if (period === "month") return new Date(d.getFullYear(), d.getMonth(), 1);
  // Weken beginnen op maandag.
  const day = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}

function shift(start: Date, period: Period, n: number): Date {
  return period === "month"
    ? new Date(start.getFullYear(), start.getMonth() + n, 1)
    : new Date(start.getFullYear(), start.getMonth(), start.getDate() + n * 7);
}

/** Verdeelt trainingen over de laatste twaalf weken of maanden, in lokale tijd. */
function bucketize(rows: OverviewRow[], period: Period): Bucket[] {
  const current = periodStart(new Date(), period);
  const buckets: Bucket[] = Array.from({ length: PERIODS }, (_, i) => ({
    start: shift(current, period, i - (PERIODS - 1)),
    sessions: 0,
    durationSec: 0,
    volumeKg: 0,
    kcal: 0,
    prs: 0,
  }));
  const index = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
  for (const row of rows) {
    const i = index.get(periodStart(new Date(row.startedAt), period).getTime());
    if (i === undefined) continue;
    const b = buckets[i];
    b.sessions++;
    b.durationSec += row.durationSec;
    b.volumeKg += row.volumeKg;
    b.kcal += row.kcal ?? 0;
    b.prs += row.prCount;
  }
  return buckets;
}

const monthFmt = new Intl.DateTimeFormat("nl-NL", { month: "short" });
const monthLongFmt = new Intl.DateTimeFormat("nl-NL", { month: "long", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" });

const METRICS: Record<Metric, { label: string; pick: (b: Bucket) => number; format: (v: number) => string }> = {
  sessions: { label: "Trainingen", pick: (b) => b.sessions, format: (v) => String(Math.round(v)) },
  duration: { label: "Tijd", pick: (b) => b.durationSec / 3600, format: (v) => `${Math.round(v * 10) / 10} u` },
  volume: { label: "Volume", pick: (b) => b.volumeKg, format: volume },
};

function delta(now: number, before: number, format: (v: number) => string, previousLabel: string): string {
  if (now === before) return `Gelijk aan ${previousLabel}`;
  const diff = now - before;
  return `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))} t.o.v. ${previousLabel}`;
}

export function Progress() {
  const [period, setPeriod] = useState<Period>("week");
  const [metric, setMetric] = useState<Metric>("sessions");
  const [query, setQuery] = useState("");

  // Dertien maanden terug dekt zowel twaalf weken als twaalf maanden.
  const from = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth() - 12, 1).toISOString();
  }, []);
  const overview = useQuery({ queryKey: ["overview", from], queryFn: () => api.overview(from) });
  const exercises = useQuery({ queryKey: ["exercise-stats"], queryFn: api.exerciseStats });

  const buckets = useMemo(() => bucketize(overview.data ?? [], period), [overview.data, period]);
  const current = buckets[buckets.length - 1];
  const previous = buckets[buckets.length - 2];
  const previousLabel = period === "week" ? "vorige week" : "vorige maand";
  const m = METRICS[metric];

  const bars: BarDatum[] = buckets.map((b) => ({
    key: b.start.toISOString(),
    label: period === "week" ? dayFmt.format(b.start) : monthFmt.format(b.start),
    title: period === "week" ? `Week van ${dayFmt.format(b.start)}` : monthLongFmt.format(b.start),
    value: m.pick(b),
  }));

  const q = query.trim().toLowerCase();
  const list = (exercises.data ?? []).filter((e) => !q || e.exercise.name.toLowerCase().includes(q));

  if (overview.isPending || exercises.isPending) return <Loading />;
  if (overview.error || exercises.error) return <ErrorNote error={overview.error ?? exercises.error} />;

  if (!overview.data.length && !exercises.data.length) {
    return (
      <div className="page">
        <PageHead title="Voortgang" />
        <Empty title="Nog niets gelogd">
          <p>Na je eerste training zie je hier je weken, maanden en je vooruitgang per oefening.</p>
          <Link className="btn btn-primary" to="/train">
            Start een training
          </Link>
        </Empty>
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead
        title="Voortgang"
        actions={
          <Segmented
            label="Periode"
            value={period}
            onChange={setPeriod}
            options={[
              { value: "week", label: "Week" },
              { value: "month", label: "Maand" },
            ]}
          />
        }
      />

      <section className="tiles" aria-label={period === "week" ? "Deze week" : "Deze maand"}>
        <Tile
          label={period === "week" ? "Trainingen deze week" : "Trainingen deze maand"}
          value={String(current.sessions)}
          note={delta(current.sessions, previous.sessions, (v) => String(v), previousLabel)}
        />
        <Tile
          label="Tijd"
          value={duration(current.durationSec)}
          note={delta(current.durationSec, previous.durationSec, duration, previousLabel)}
        />
        <Tile
          label="Volume"
          value={volume(current.volumeKg)}
          note={delta(current.volumeKg, previous.volumeKg, volume, previousLabel)}
        />
        <Tile
          label="Calorieën"
          value={current.kcal ? `${current.kcal} kcal` : "–"}
          note={current.prs ? `${current.prs} ${current.prs === 1 ? "PR" : "PR's"} gehaald` : "Geen PR's"}
        />
      </section>

      <section className="card">
        <header className="card-head">
          <h2>{period === "week" ? "Laatste 12 weken" : "Laatste 12 maanden"}</h2>
          <Segmented
            label="Wat de grafiek toont"
            value={metric}
            onChange={setMetric}
            options={(Object.keys(METRICS) as Metric[]).map((k) => ({ value: k, label: METRICS[k].label }))}
          />
        </header>
        <BarChart
          data={bars}
          format={m.format}
          whole={metric === "sessions"}
          axisFormat={metric === "volume" ? volumeAxis(Math.max(...bars.map((b) => b.value))) : m.format}
          label={`${m.label} per ${period === "week" ? "week" : "maand"}`}
        />
      </section>

      <section>
        <header className="section-head">
          <h2>Per oefening</h2>
          <div className="picker-search picker-search-small">
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Zoek"
              aria-label="Zoek een oefening"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </header>
        <ul className="exercise-list">
          {list.map((row) => (
            <li key={row.exercise.id}>
              <Link to={`/progress/${row.exercise.id}`}>
                <span>
                  <strong>{row.exercise.name}</strong>
                  <small>
                    {CATEGORY_LABEL[row.exercise.category]} · {row.sessions}× gedaan · laatst {shortDate(row.lastAt)}
                  </small>
                </span>
                <span className="exercise-best">
                  <small>Beste</small>
                  <strong>{bestText(row)}</strong>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function bestText(row: ExerciseStatRow): string {
  if (row.exercise.measure === "weight_reps") return row.maxWeightKg ? kg(row.maxWeightKg) : "–";
  if (row.exercise.measure === "reps") return row.maxReps ? `${row.maxReps}×` : "–";
  return row.maxTimeSec ? seconds(row.maxTimeSec) : "–";
}

export function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <strong className="tile-value">{value}</strong>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}
