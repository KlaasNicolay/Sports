import { Hono } from "hono";
import { e1rm } from "../../../shared/calc";
import type {
  ExerciseHistoryEntry,
  ExerciseStatRow,
  ExerciseStats,
  PrRecord,
  SetValues,
} from "../../../shared/types";
import { requireUser } from "../auth";
import { E1RM_SQL } from "../sessions";
import { isoDate, notFound, reqId, type AppEnv } from "../util";
import { toExercise, type ExerciseRow } from "./exercises";

export const statsRoutes = new Hono<AppEnv>();
statsRoutes.use("/stats/*", requireUser);

/**
 * Eén regel per training. De client verdeelt ze zelf over weken en maanden,
 * zodat de indeling de tijdzone van de gebruiker volgt.
 */
statsRoutes.get("/stats/overview", async (c) => {
  const from = c.req.query("from");
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.started_at AS startedAt, s.duration_sec AS durationSec, s.kcal, s.avg_hr AS avgHr,
            (SELECT COALESCE(SUM(reps * weight_kg), 0) FROM session_sets WHERE session_id = s.id) AS volumeKg,
            (SELECT COUNT(*) FROM session_sets WHERE session_id = s.id) AS setCount,
            json_array_length(s.prs) AS prCount
       FROM sessions s
      WHERE s.user_id = ? AND s.started_at >= ?
      ORDER BY s.started_at`,
  )
    .bind(c.get("user").id, from ? isoDate(from, "from") : "0000")
    .all();
  return c.json({ sessions: results });
});

statsRoutes.get("/stats/exercises", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT e.id, e.owner_id, e.name, e.category, e.measure,
            COUNT(DISTINCT ss.session_id) AS sessions,
            MAX(s.started_at) AS last_at,
            MAX(CASE WHEN ss.reps > 0 THEN ss.weight_kg END) AS max_weight,
            MAX(${E1RM_SQL}) AS e1rm,
            MAX(ss.reps) AS max_reps,
            MAX(ss.time_sec) AS max_time
       FROM session_sets ss
       JOIN sessions s ON s.id = ss.session_id
       JOIN exercises e ON e.id = ss.exercise_id
      WHERE ss.user_id = ?
      GROUP BY e.id
      ORDER BY last_at DESC`,
  )
    .bind(c.get("user").id)
    .all<
      ExerciseRow & {
        sessions: number;
        last_at: string;
        max_weight: number | null;
        e1rm: number | null;
        max_reps: number | null;
        max_time: number | null;
      }
    >();
  const rows = results.map(
    (r): ExerciseStatRow => ({
      exercise: toExercise(r),
      sessions: r.sessions,
      lastAt: r.last_at,
      maxWeightKg: r.max_weight || null,
      e1rmKg: r.e1rm ? Math.round(r.e1rm * 10) / 10 : null,
      maxReps: r.max_reps || null,
      maxTimeSec: r.max_time || null,
    }),
  );
  return c.json({ exercises: rows });
});

statsRoutes.get("/stats/exercises/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const exercise = await c.env.DB.prepare(
    `SELECT id, owner_id, name, category, measure FROM exercises WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)`,
  )
    .bind(id, me)
    .first<ExerciseRow>();
  if (!exercise) throw notFound("Oefening niet gevonden");

  const { results } = await c.env.DB.prepare(
    `SELECT ss.session_id, s.name AS session_name, s.started_at, ss.reps, ss.weight_kg, ss.time_sec
       FROM session_sets ss JOIN sessions s ON s.id = ss.session_id
      WHERE ss.user_id = ? AND ss.exercise_id = ?
      ORDER BY s.started_at, ss.position, ss.set_index`,
  )
    .bind(me, id)
    .all<{
      session_id: string;
      session_name: string;
      started_at: string;
      reps: number | null;
      weight_kg: number | null;
      time_sec: number | null;
    }>();

  const history: ExerciseHistoryEntry[] = [];
  const prs: ExerciseStats["prs"] = { weight: null, e1rm: null, reps: null, time: null, volume: null };
  // Een record telt vanaf de eerste keer dat de waarde gehaald is.
  const beat = (key: keyof ExerciseStats["prs"], value: number, entry: ExerciseHistoryEntry, reps?: number | null) => {
    if (value > 0 && value > (prs[key]?.value ?? 0)) {
      const record: PrRecord = { value: Math.round(value * 10) / 10, date: entry.date, sessionId: entry.sessionId };
      if (reps !== undefined) record.reps = reps;
      prs[key] = record;
    }
  };

  for (const row of results) {
    let entry = history[history.length - 1];
    if (!entry || entry.sessionId !== row.session_id) {
      entry = {
        sessionId: row.session_id,
        sessionName: row.session_name,
        date: row.started_at,
        sets: [],
        volumeKg: 0,
        topWeightKg: null,
        e1rmKg: null,
        totalReps: 0,
        bestReps: null,
        bestTimeSec: null,
      };
      history.push(entry);
    }
    const set: SetValues = { reps: row.reps, weightKg: row.weight_kg, timeSec: row.time_sec };
    entry.sets.push(set);
    entry.volumeKg += (row.reps ?? 0) * (row.weight_kg ?? 0);
    entry.totalReps += row.reps ?? 0;
    if (row.reps && row.weight_kg && row.weight_kg > (entry.topWeightKg ?? 0)) entry.topWeightKg = row.weight_kg;
    const est = e1rm(row.weight_kg, row.reps);
    if (est && est > (entry.e1rmKg ?? 0)) entry.e1rmKg = Math.round(est * 10) / 10;
    if (row.reps && row.reps > (entry.bestReps ?? 0)) entry.bestReps = row.reps;
    if (row.time_sec && row.time_sec > (entry.bestTimeSec ?? 0)) entry.bestTimeSec = row.time_sec;

    if (row.reps && row.weight_kg) beat("weight", row.weight_kg, entry, row.reps);
    if (est) beat("e1rm", est, entry);
    if (row.reps) beat("reps", row.reps, entry);
    if (row.time_sec) beat("time", row.time_sec, entry);
  }
  for (const entry of history) {
    entry.volumeKg = Math.round(entry.volumeKg);
    beat("volume", entry.volumeKg, entry);
  }

  const stats: ExerciseStats = { exercise: toExercise(exercise), history, prs };
  return c.json(stats);
});
