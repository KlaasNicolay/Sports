import { e1rm } from "../../shared/calc";
import type {
  BlockType,
  Category,
  LoggedSet,
  Measure,
  Pr,
  SessionExerciseSummary,
  SessionItem,
  SessionSummary,
  SetValues,
  Source,
  Visibility,
} from "../../shared/types";
import { chunk, placeholders } from "./util";

/** Dezelfde formule als e1rm() in shared/calc.ts, voor gebruik in SQL. */
export const E1RM_SQL = `CASE WHEN ss.weight_kg > 0 AND ss.reps BETWEEN 1 AND 12
  THEN CASE WHEN ss.reps = 1 THEN ss.weight_kg ELSE ss.weight_kg * (1 + ss.reps / 30.0) END END`;

interface SessionRow {
  id: string;
  user_id: string;
  user_name: string;
  user_handle: string;
  workout_id: string | null;
  name: string;
  started_at: string;
  ended_at: string;
  duration_sec: number;
  avg_hr: number | null;
  max_hr: number | null;
  kcal: number | null;
  source: Source;
  notes: string;
  visibility: Visibility;
  prs: string;
  volume_kg: number;
  set_count: number;
  kudos_count: number;
  has_kudos: number;
  comment_count: number;
}

interface SetRow {
  session_id: string;
  position: number;
  exercise_id: string;
  name: string;
  measure: Measure;
  category: Category;
  block_type: BlockType;
  reps: number | null;
  weight_kg: number | null;
  time_sec: number | null;
}

/** Voorwaarde: de sessie is van de kijker zelf, of gedeeld door iemand die hij volgt. */
export const VISIBLE_TO_VIEWER = `(s.user_id = ?1 OR (s.visibility = 'followers'
  AND s.user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?1)))`;

/**
 * Haalt sessies op met tellingen voor de kijker. `where` gebruikt ?1 voor de
 * kijker en ?2, ?3, ... voor `params`.
 */
export async function loadSummaries(
  db: D1Database,
  viewerId: string,
  where: string,
  params: unknown[],
  limit: number,
): Promise<{ summaries: SessionSummary[]; items: Map<string, SessionItem[]> }> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.user_id, u.name AS user_name, u.handle AS user_handle, s.workout_id, s.name,
              s.started_at, s.ended_at, s.duration_sec, s.avg_hr, s.max_hr, s.kcal, s.source, s.notes,
              s.visibility, s.prs,
              (SELECT COALESCE(SUM(reps * weight_kg), 0) FROM session_sets WHERE session_id = s.id) AS volume_kg,
              (SELECT COUNT(*) FROM session_sets WHERE session_id = s.id) AS set_count,
              (SELECT COUNT(*) FROM kudos WHERE session_id = s.id) AS kudos_count,
              EXISTS (SELECT 1 FROM kudos WHERE session_id = s.id AND user_id = ?1) AS has_kudos,
              (SELECT COUNT(*) FROM comments WHERE session_id = s.id) AS comment_count
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE ${where}
        ORDER BY s.started_at DESC
        LIMIT ${Math.floor(limit)}`,
    )
    .bind(viewerId, ...params)
    .all<SessionRow>();

  const items = await loadItems(
    db,
    results.map((r) => r.id),
  );

  const summaries = results.map(
    (r): SessionSummary => ({
      id: r.id,
      user: { id: r.user_id, name: r.user_name, handle: r.user_handle },
      workoutId: r.workout_id,
      name: r.name,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      durationSec: r.duration_sec,
      avgHr: r.avg_hr,
      maxHr: r.max_hr,
      kcal: r.kcal,
      source: r.source,
      notes: r.notes,
      visibility: r.visibility,
      prs: JSON.parse(r.prs) as Pr[],
      volumeKg: Math.round(r.volume_kg),
      setCount: r.set_count,
      kudosCount: r.kudos_count,
      hasKudos: r.has_kudos === 1,
      commentCount: r.comment_count,
      exercises: (items.get(r.id) ?? []).map(summarize),
    }),
  );
  return { summaries, items };
}

async function loadItems(db: D1Database, sessionIds: string[]): Promise<Map<string, SessionItem[]>> {
  const bySession = new Map<string, SessionItem[]>();
  for (const part of chunk(sessionIds, 90)) {
    const { results } = await db
      .prepare(
        `SELECT ss.session_id, ss.position, ss.exercise_id, e.name, e.measure, e.category, ss.block_type,
                ss.reps, ss.weight_kg, ss.time_sec
           FROM session_sets ss JOIN exercises e ON e.id = ss.exercise_id
          WHERE ss.session_id IN (${placeholders(part.length)})
          ORDER BY ss.session_id, ss.position, ss.set_index`,
      )
      .bind(...part)
      .all<SetRow>();
    for (const row of results) {
      let list = bySession.get(row.session_id);
      if (!list) bySession.set(row.session_id, (list = []));
      let item = list[list.length - 1];
      if (!item || item.position !== row.position) {
        item = {
          exerciseId: row.exercise_id,
          name: row.name,
          category: row.category,
          measure: row.measure,
          blockType: row.block_type,
          position: row.position,
          sets: [],
        };
        list.push(item);
      }
      item.sets.push({ reps: row.reps, weightKg: row.weight_kg, timeSec: row.time_sec });
    }
  }
  return bySession;
}

/** De beste set van een oefening, afhankelijk van wat er gemeten wordt. */
export function bestSet(measure: Measure, sets: SetValues[]): SetValues {
  const score = (s: SetValues): number => {
    if (measure === "weight_reps") return (s.weightKg ?? 0) * 1000 + (s.reps ?? 0);
    if (measure === "reps") return s.reps ?? 0;
    return s.timeSec ?? 0;
  };
  return sets.reduce((best, s) => (score(s) > score(best) ? s : best), sets[0] ?? {});
}

function summarize(item: SessionItem): SessionExerciseSummary {
  return {
    exerciseId: item.exerciseId,
    name: item.name,
    measure: item.measure,
    sets: item.sets.length,
    best: bestSet(item.measure, item.sets),
  };
}

interface Best {
  weight: number;
  e1rm: number;
  reps: number;
  time: number;
}

/**
 * Vergelijkt de sets van een sessie met alles wat de gebruiker eerder deed.
 * De allereerste keer dat een oefening wordt gelogd telt niet als PR.
 */
export async function computePrs(
  db: D1Database,
  userId: string,
  sessionId: string,
  startedAt: string,
  sets: LoggedSet[],
  exercises: Map<string, { name: string; measure: Measure }>,
): Promise<Pr[]> {
  const current = new Map<string, Best>();
  for (const s of sets) {
    const b = current.get(s.exerciseId) ?? { weight: 0, e1rm: 0, reps: 0, time: 0 };
    b.weight = Math.max(b.weight, s.reps ? (s.weightKg ?? 0) : 0);
    b.e1rm = Math.max(b.e1rm, e1rm(s.weightKg, s.reps) ?? 0);
    b.reps = Math.max(b.reps, s.reps ?? 0);
    b.time = Math.max(b.time, s.timeSec ?? 0);
    current.set(s.exerciseId, b);
  }
  const ids = [...current.keys()];
  const previous = new Map<string, Best>();
  for (const part of chunk(ids, 90)) {
    const { results } = await db
      .prepare(
        `SELECT ss.exercise_id AS id,
                COALESCE(MAX(CASE WHEN ss.reps > 0 THEN ss.weight_kg END), 0) AS weight,
                COALESCE(MAX(${E1RM_SQL}), 0) AS e1rm,
                COALESCE(MAX(ss.reps), 0) AS reps,
                COALESCE(MAX(ss.time_sec), 0) AS time
           FROM session_sets ss JOIN sessions s ON s.id = ss.session_id
          WHERE ss.user_id = ? AND s.started_at < ? AND ss.session_id != ?
            AND ss.exercise_id IN (${placeholders(part.length)})
          GROUP BY ss.exercise_id`,
      )
      .bind(userId, startedAt, sessionId, ...part)
      .all<Best & { id: string }>();
    for (const r of results) previous.set(r.id, r);
  }

  const prs: Pr[] = [];
  for (const [exerciseId, now] of current) {
    const before = previous.get(exerciseId);
    const ex = exercises.get(exerciseId);
    if (!before || !ex) continue;
    const add = (kind: Pr["kind"], value: number, prev: number) =>
      prs.push({
        exerciseId,
        exerciseName: ex.name,
        kind,
        value: Math.round(value * 10) / 10,
        previous: Math.round(prev * 10) / 10,
      });
    if (ex.measure === "weight_reps") {
      if (now.weight > before.weight) add("weight", now.weight, before.weight);
      else if (now.e1rm > before.e1rm + 0.05) add("e1rm", now.e1rm, before.e1rm);
    } else if (ex.measure === "reps") {
      if (now.reps > before.reps) add("reps", now.reps, before.reps);
    } else if (now.time > before.time) {
      add("time", now.time, before.time);
    }
  }
  return prs;
}
