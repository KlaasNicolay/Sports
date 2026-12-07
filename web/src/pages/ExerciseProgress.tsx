import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { ExerciseHistoryEntry, Measure, PrRecord } from "../../../shared/types";
import { api } from "../api";
import { LineChart, type LinePoint } from "../components/charts";
import { ErrorNote, Loading, PageHead, Segmented } from "../components/ui";
import { CATEGORY_LABEL, kg, seconds, setsText, shortDate, volume, volumeAxis } from "../format";
import { Tile } from "./Progress";

interface Series {
  key: string;
  label: string;
  /** korte naam voor de schakelaar boven de grafiek */
  short: string;
  pick: (h: ExerciseHistoryEntry) => number | null;
  format: (v: number) => string;
}

const SERIES: Record<Measure, Series[]> = {
  weight_reps: [
    { key: "e1rm", label: "Geschatte 1RM", short: "1RM", pick: (h) => h.e1rmKg, format: kg },
    { key: "top", label: "Zwaarste set", short: "Zwaarste set", pick: (h) => h.topWeightKg, format: kg },
    { key: "volume", label: "Volume", short: "Volume", pick: (h) => h.volumeKg || null, format: volume },
  ],
  reps: [
    { key: "best", label: "Beste set", short: "Beste set", pick: (h) => h.bestReps, format: (v) => `${v}×` },
    { key: "total", label: "Totaal herhalingen", short: "Totaal", pick: (h) => h.totalReps || null, format: (v) => `${v} reps` },
  ],
  time: [{ key: "best", label: "Langste tijd", short: "Langste tijd", pick: (h) => h.bestTimeSec, format: seconds }],
};

/** Gemiddeld aantal keer per week over de laatste acht weken. */
function perWeek(history: ExerciseHistoryEntry[]): string {
  const since = Date.now() - 56 * 86_400_000;
  const recent = history.filter((h) => Date.parse(h.date) >= since).length;
  return (recent / 8).toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

export function ExerciseProgress() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, isPending, error } = useQuery({ queryKey: ["exercise", id], queryFn: () => api.exerciseDetail(id) });
  const [seriesKey, setSeriesKey] = useState<string | null>(null);

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const { exercise, history, prs } = data;
  const options = SERIES[exercise.measure];
  const series = options.find((s) => s.key === seriesKey) ?? options[0];
  const points: LinePoint[] = history.flatMap((h) => {
    const value = series.pick(h);
    return value == null
      ? []
      : [{ key: h.sessionId, date: h.date, value, title: `${shortDate(h.date)} · ${h.sessionName}` }];
  });
  const record = (r: PrRecord | null, format: (v: number) => string, extra = "") =>
    r ? { value: format(r.value) + extra, note: shortDate(r.date) } : { value: "–", note: undefined };

  return (
    <div className="page">
      <PageHead title={exercise.name} kicker={CATEGORY_LABEL[exercise.category]} back={() => navigate("/progress")} />

      <section className="tiles" aria-label="Persoonlijke records">
        {exercise.measure === "weight_reps" && (
          <>
            <Tile
              label="Zwaarste set"
              {...record(prs.weight, kg, prs.weight?.reps ? ` × ${prs.weight.reps}` : "")}
            />
            <Tile label="Geschatte 1RM" {...record(prs.e1rm, kg)} />
            <Tile label="Meeste volume" {...record(prs.volume, volume)} />
          </>
        )}
        {exercise.measure === "reps" && <Tile label="Meeste herhalingen" {...record(prs.reps, (v) => `${v}×`)} />}
        {exercise.measure === "time" && <Tile label="Langste tijd" {...record(prs.time, seconds)} />}
        <Tile
          label="Hoe vaak"
          value={`${history.length}×`}
          note={`${perWeek(history)}× per week, laatste 8 weken`}
        />
      </section>

      <section className="card">
        <header className="card-head">
          <h2>{series.label}</h2>
          {options.length > 1 && (
            <Segmented
              label="Wat de grafiek toont"
              value={series.key}
              onChange={setSeriesKey}
              options={options.map((o) => ({ value: o.key, label: o.short }))}
            />
          )}
        </header>
        {points.length ? (
          <LineChart
            points={points}
            format={series.format}
            axisFormat={series.key === "volume" ? volumeAxis(Math.max(...points.map((p) => p.value))) : series.format}
            label={`${series.label} voor ${exercise.name}`}
          />
        ) : (
          <p className="muted">Nog geen gegevens voor deze grafiek.</p>
        )}
      </section>

      <section>
        <header className="section-head">
          <h2>Geschiedenis</h2>
        </header>
        <table className="history">
          <thead>
            <tr>
              <th>Datum</th>
              <th>Sets</th>
              {exercise.measure === "weight_reps" && <th className="num-col">Volume</th>}
            </tr>
          </thead>
          <tbody>
            {history
              .slice()
              .reverse()
              .map((h) => (
                <tr key={h.sessionId}>
                  <td>
                    <Link to={`/s/${h.sessionId}`}>{shortDate(h.date)}</Link>
                  </td>
                  <td>{setsText(exercise.measure, h.sets)}</td>
                  {exercise.measure === "weight_reps" && <td className="num-col">{volume(h.volumeKg)}</td>}
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
