import { Hono } from "hono";
import {
  BLOCK_TYPES,
  type Comment,
  type LoggedSet,
  type Measure,
  type SessionDetail,
  type User,
} from "../../../shared/types";
import { requireUser } from "../auth";
import { VISIBLE_TO_VIEWER, computePrs, loadSummaries } from "../sessions";
import {
  bad,
  body,
  chunk,
  isoDate,
  newId,
  notFound,
  now,
  oneOf,
  optNum,
  optStr,
  placeholders,
  reqId,
  str,
  type AppEnv,
  type Ctx,
} from "../util";
import { parseSetValues } from "./programs";

const PAGE = 20;
const MAX_SETS = 500;

function parseSets(v: unknown): LoggedSet[] {
  if (!Array.isArray(v)) throw bad("Sets ontbreken");
  if (v.length > MAX_SETS) throw bad(`Een training heeft maximaal ${MAX_SETS} sets`);
  return v.map((raw, i) => {
    if (!raw || typeof raw !== "object") throw bad("Ongeldige set");
    const s = raw as Record<string, unknown>;
    return {
      ...parseSetValues(s),
      exerciseId: reqId(s.exerciseId, "oefening"),
      blockType: oneOf(s.blockType, BLOCK_TYPES, "bloktype"),
      position: optNum(s.position, "positie", { min: 0, max: 1000, integer: true }) ?? 0,
      setIndex: optNum(s.setIndex, "setnummer", { min: 0, max: 1000, integer: true }) ?? i,
    };
  });
}

function health(data: Record<string, unknown>) {
  return {
    avgHr: optNum(data.avgHr, "Gemiddelde hartslag", { min: 20, max: 260, integer: true }),
    maxHr: optNum(data.maxHr, "Maximale hartslag", { min: 20, max: 260, integer: true }),
    kcal: optNum(data.kcal, "Calorieën", { min: 0, max: 20_000, integer: true }),
  };
}

function beforeCursor(c: Ctx): string {
  const before = c.req.query("before");
  return before ? isoDate(before, "before") : "9999-12-31T00:00:00.000Z";
}

/** Geeft de sessie terug als de kijker hem mag zien, anders een 404. */
async function visibleSession(c: Ctx, id: string) {
  const { summaries, items } = await loadSummaries(
    c.env.DB,
    c.get("user").id,
    `s.id = ?2 AND ${VISIBLE_TO_VIEWER}`,
    [id],
    1,
  );
  if (!summaries.length) throw notFound("Training niet gevonden");
  return { summary: summaries[0], items: items.get(id) ?? [] };
}

export const sessionRoutes = new Hono<AppEnv>();
for (const path of ["/sessions", "/sessions/*", "/feed", "/comments/*"]) sessionRoutes.use(path, requireUser);

sessionRoutes.get("/feed", async (c) => {
  const { summaries } = await loadSummaries(
    c.env.DB,
    c.get("user").id,
    `${VISIBLE_TO_VIEWER} AND s.started_at < ?2`,
    [beforeCursor(c)],
    PAGE,
  );
  return c.json({ sessions: summaries, hasMore: summaries.length === PAGE });
});

sessionRoutes.get("/sessions", async (c) => {
  const { summaries } = await loadSummaries(
    c.env.DB,
    c.get("user").id,
    `s.user_id = ?1 AND s.started_at < ?2`,
    [beforeCursor(c)],
    PAGE,
  );
  return c.json({ sessions: summaries, hasMore: summaries.length === PAGE });
});

sessionRoutes.get("/sessions/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const { summary, items } = await visibleSession(c, id);
  const [comments, kudos] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT cm.id, cm.body, cm.created_at, u.id AS user_id, u.name, u.handle
         FROM comments cm JOIN users u ON u.id = cm.user_id
        WHERE cm.session_id = ? ORDER BY cm.created_at`,
    ).bind(id),
    c.env.DB.prepare(
      `SELECT u.id, u.name, u.handle FROM kudos k JOIN users u ON u.id = k.user_id
        WHERE k.session_id = ? ORDER BY k.created_at`,
    ).bind(id),
  ]);
  const detail: SessionDetail = {
    ...summary,
    items,
    comments: (
      comments.results as { id: string; body: string; created_at: string; user_id: string; name: string; handle: string }[]
    ).map(
      (r): Comment => ({
        id: r.id,
        body: r.body,
        createdAt: r.created_at,
        user: { id: r.user_id, name: r.name, handle: r.handle },
      }),
    ),
    kudos: kudos.results as User[],
  };
  return c.json({ session: detail });
});

/**
 * Slaat een gelogde training op. De client kiest het id, zodat de Watch een
 * mislukte upload later zonder dubbelingen opnieuw kan sturen.
 */
sessionRoutes.put("/sessions/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user");
  const data = await body(c);

  const name = str(data.name, "Naam", { max: 80 });
  const startedAt = isoDate(data.startedAt, "starttijd");
  const endedAt = isoDate(data.endedAt, "eindtijd");
  if (endedAt < startedAt) throw bad("De eindtijd ligt voor de starttijd");
  const durationSec =
    optNum(data.durationSec, "Duur", { min: 0, max: 86_400, integer: true }) ??
    Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000);
  const source = oneOf(data.source, ["web", "ios", "watch"] as const, "bron");
  const visibility = oneOf(data.visibility ?? me.defaultVisibility, ["private", "followers"] as const, "zichtbaarheid");
  const notes = optStr(data.notes, "Notitie", 1000);
  const workoutId = data.workoutId === null || data.workoutId === undefined ? null : reqId(data.workoutId, "training");
  const { avgHr, maxHr, kcal } = health(data);
  const sets = parseSets(data.sets);

  const existing = await c.env.DB.prepare(`SELECT user_id, created_at FROM sessions WHERE id = ?`)
    .bind(id)
    .first<{ user_id: string; created_at: string }>();
  if (existing && existing.user_id !== me.id) throw notFound("Training niet gevonden");

  const exerciseIds = [...new Set(sets.map((s) => s.exerciseId))];
  const exercises = new Map<string, { name: string; measure: Measure }>();
  for (const part of chunk(exerciseIds, 90)) {
    const { results } = await c.env.DB.prepare(
      `SELECT id, name, measure FROM exercises
        WHERE id IN (${placeholders(part.length)}) AND (owner_id IS NULL OR owner_id = ?)`,
    )
      .bind(...part, me.id)
      .all<{ id: string; name: string; measure: Measure }>();
    for (const r of results) exercises.set(r.id, r);
  }
  if (exercises.size !== exerciseIds.length) throw bad("Deze training bevat een oefening die niet (meer) bestaat");

  const prs = await computePrs(c.env.DB, me.id, id, startedAt, sets, exercises);
  const ts = now();
  const db = c.env.DB;
  const statements = [
    db
      .prepare(
        `INSERT INTO sessions (id, user_id, workout_id, name, started_at, ended_at, duration_sec, avg_hr, max_hr,
                               kcal, source, notes, visibility, prs, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           workout_id = excluded.workout_id, name = excluded.name, started_at = excluded.started_at,
           ended_at = excluded.ended_at, duration_sec = excluded.duration_sec, avg_hr = excluded.avg_hr,
           max_hr = excluded.max_hr, kcal = excluded.kcal, source = excluded.source, notes = excluded.notes,
           visibility = excluded.visibility, prs = excluded.prs, updated_at = excluded.updated_at`,
      )
      .bind(
        id, me.id, workoutId, name, startedAt, endedAt, durationSec, avgHr, maxHr,
        kcal, source, notes, visibility, JSON.stringify(prs), existing?.created_at ?? ts, ts,
      ),
    db.prepare(`DELETE FROM session_sets WHERE session_id = ?`).bind(id),
    // Negen parameters per set; met tien sets per statement blijven we onder de D1-limiet van 100.
    ...chunk(sets, 10).map((part) =>
      db
        .prepare(
          `INSERT INTO session_sets (session_id, user_id, exercise_id, block_type, position, set_index, reps, weight_kg, time_sec)
           VALUES ${part.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
        )
        .bind(
          ...part.flatMap((s) => [
            id, me.id, s.exerciseId, s.blockType, s.position, s.setIndex,
            s.reps ?? null, s.weightKg ?? null, s.timeSec ?? null,
          ]),
        ),
    ),
  ];
  // Hoort de training bij een dag van de Coach, dan is die dag hiermee gedaan (ook vanaf de Watch).
  if (workoutId) {
    statements.push(
      db
        .prepare(
          `UPDATE coach_days SET session_id = ?, completed_at = ?
            WHERE workout_id = ? AND user_id = ? AND session_id IS NULL`,
        )
        .bind(id, ts, workoutId, me.id),
    );
  }
  await db.batch(statements);

  const { summary } = await visibleSession(c, id);
  return c.json({ session: summary }, existing ? 200 : 201);
});

/** Losse velden bijwerken, bv. hartslag en calorieën die de iPhone uit Apple Health haalt. */
sessionRoutes.patch("/sessions/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const data = await body(c);
  const fields: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => {
    fields.push(`${column} = ?`);
    values.push(value);
  };
  if (data.name !== undefined) set("name", str(data.name, "Naam", { max: 80 }));
  if (data.notes !== undefined) set("notes", optStr(data.notes, "Notitie", 1000));
  if (data.visibility !== undefined) {
    set("visibility", oneOf(data.visibility, ["private", "followers"] as const, "zichtbaarheid"));
  }
  const h = health(data);
  if (data.avgHr !== undefined) set("avg_hr", h.avgHr);
  if (data.maxHr !== undefined) set("max_hr", h.maxHr);
  if (data.kcal !== undefined) set("kcal", h.kcal);
  if (!fields.length) throw bad("Niets om bij te werken");
  set("updated_at", now());

  const res = await c.env.DB.prepare(`UPDATE sessions SET ${fields.join(", ")} WHERE id = ? AND user_id = ?`)
    .bind(...values, id, me)
    .run();
  if (!res.meta.changes) throw notFound("Training niet gevonden");
  const { summary } = await visibleSession(c, id);
  return c.json({ session: summary });
});

sessionRoutes.delete("/sessions/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).bind(id, me),
    // Was dit een training van de Coach, dan staat die dag weer open.
    c.env.DB.prepare(
      `UPDATE coach_days SET session_id = NULL, rating = NULL, completed_at = NULL WHERE session_id = ? AND user_id = ?`,
    ).bind(id, me),
  ]);
  if (!res.meta.changes) throw notFound("Training niet gevonden");
  return c.json({ ok: true });
});

sessionRoutes.post("/sessions/:id/kudos", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  await visibleSession(c, id);
  await c.env.DB.prepare(`INSERT OR IGNORE INTO kudos (session_id, user_id, created_at) VALUES (?, ?, ?)`)
    .bind(id, c.get("user").id, now())
    .run();
  return c.json({ ok: true });
});

sessionRoutes.delete("/sessions/:id/kudos", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  await c.env.DB.prepare(`DELETE FROM kudos WHERE session_id = ? AND user_id = ?`)
    .bind(id, c.get("user").id)
    .run();
  return c.json({ ok: true });
});

sessionRoutes.post("/sessions/:id/comments", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user");
  await visibleSession(c, id);
  const data = await body(c);
  const comment: Comment = {
    id: newId(),
    body: str(data.body, "Reactie", { max: 1000 }),
    createdAt: now(),
    user: { id: me.id, name: me.name, handle: me.handle },
  };
  await c.env.DB.prepare(`INSERT INTO comments (id, session_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(comment.id, id, me.id, comment.body, comment.createdAt)
    .run();
  return c.json({ comment }, 201);
});

/** Je mag je eigen reactie weghalen, en elke reactie onder je eigen training. */
sessionRoutes.delete("/comments/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const res = await c.env.DB.prepare(
    `DELETE FROM comments WHERE id = ?1
        AND (user_id = ?2 OR session_id IN (SELECT id FROM sessions WHERE user_id = ?2))`,
  )
    .bind(id, me)
    .run();
  if (!res.meta.changes) throw notFound("Reactie niet gevonden");
  return c.json({ ok: true });
});
