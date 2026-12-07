import { Hono } from "hono";
import { CATEGORIES, MEASURES, type Category, type Exercise, type Measure } from "../../../shared/types";
import { requireUser } from "../auth";
import { body, newId, notFound, now, oneOf, reqId, str, type AppEnv } from "../util";

export interface ExerciseRow {
  id: string;
  owner_id: string | null;
  name: string;
  category: Category;
  measure: Measure;
}

export function toExercise(r: ExerciseRow): Exercise {
  return { id: r.id, name: r.name, category: r.category, measure: r.measure, custom: r.owner_id !== null };
}

export const exerciseRoutes = new Hono<AppEnv>();
exerciseRoutes.use("/exercises/*", requireUser);
exerciseRoutes.use("/exercises", requireUser);

exerciseRoutes.get("/exercises", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT id, owner_id, name, category, measure FROM exercises
      WHERE (owner_id IS NULL OR owner_id = ?) AND archived = 0
      ORDER BY name COLLATE NOCASE`,
  )
    .bind(c.get("user").id)
    .all<ExerciseRow>();
  return c.json({ exercises: results.map(toExercise) });
});

exerciseRoutes.post("/exercises", async (c) => {
  const data = await body(c);
  const row: ExerciseRow = {
    id: newId(),
    owner_id: c.get("user").id,
    name: str(data.name, "Naam", { max: 60 }),
    category: oneOf(data.category, CATEGORIES, "categorie"),
    measure: oneOf(data.measure, MEASURES, "meting"),
  };
  await c.env.DB.prepare(
    `INSERT INTO exercises (id, owner_id, name, category, measure, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(row.id, row.owner_id, row.name, row.category, row.measure, now())
    .run();
  return c.json({ exercise: toExercise(row) }, 201);
});

exerciseRoutes.patch("/exercises/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const current = await c.env.DB.prepare(
    `SELECT id, owner_id, name, category, measure FROM exercises WHERE id = ? AND owner_id = ?`,
  )
    .bind(id, me)
    .first<ExerciseRow>();
  if (!current) throw notFound("Oefening niet gevonden");

  const data = await body(c);
  const name = data.name === undefined ? current.name : str(data.name, "Naam", { max: 60 });
  const category = data.category === undefined ? current.category : oneOf(data.category, CATEGORIES, "categorie");
  // De meting ligt vast: eerder gelogde sets zouden anders niet meer kloppen.
  await c.env.DB.prepare(`UPDATE exercises SET name = ?, category = ? WHERE id = ?`).bind(name, category, id).run();
  return c.json({ exercise: toExercise({ ...current, name, category }) });
});

exerciseRoutes.delete("/exercises/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  // Archiveren in plaats van verwijderen: gelogde trainingen blijven de naam tonen.
  const res = await c.env.DB.prepare(`UPDATE exercises SET archived = 1 WHERE id = ? AND owner_id = ?`)
    .bind(id, c.get("user").id)
    .run();
  if (!res.meta.changes) throw notFound("Oefening niet gevonden");
  return c.json({ ok: true });
});
