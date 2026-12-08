import { Hono } from "hono";
import { BLOCK_TYPES, type Block, type Program, type SetValues, type Workout } from "../../../shared/types";
import { requireUser } from "../auth";
import {
  bad,
  body,
  chunk,
  isId,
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
} from "../util";

interface ProgramRow {
  id: string;
  name: string;
  description: string;
  position: number;
  updated_at: string;
}

interface WorkoutRow {
  id: string;
  program_id: string | null;
  name: string;
  position: number;
  blocks: string;
  updated_at: string;
}

const toProgram = (r: ProgramRow): Program => ({
  id: r.id,
  name: r.name,
  description: r.description,
  position: r.position,
  updatedAt: r.updated_at,
});

const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id,
  programId: r.program_id,
  name: r.name,
  position: r.position,
  blocks: JSON.parse(r.blocks) as Block[],
  updatedAt: r.updated_at,
});

export function parseSetValues(v: unknown): SetValues {
  if (!v || typeof v !== "object") throw bad("Ongeldige set");
  const s = v as Record<string, unknown>;
  return {
    reps: optNum(s.reps, "Herhalingen", { min: 0, max: 10_000, integer: true }),
    weightKg: optNum(s.weightKg, "Gewicht", { min: 0, max: 1_000 }),
    timeSec: optNum(s.timeSec, "Tijd", { min: 0, max: 86_400, integer: true }),
  };
}

/** Controleert de blokken en geeft een opgeschoonde kopie terug. */
function parseBlocks(v: unknown): { blocks: Block[]; exerciseIds: string[] } {
  if (!Array.isArray(v)) throw bad("Blokken ontbreken");
  if (v.length > 20) throw bad("Een training heeft maximaal 20 blokken");
  const exerciseIds = new Set<string>();
  const blocks = v.map((b): Block => {
    if (!b || typeof b !== "object") throw bad("Ongeldig blok");
    const raw = b as Record<string, unknown>;
    const items = Array.isArray(raw.items) ? raw.items : [];
    if (items.length > 40) throw bad("Een blok heeft maximaal 40 oefeningen");
    return {
      id: isId(raw.id) ? raw.id : newId(),
      type: oneOf(raw.type, BLOCK_TYPES, "bloktype"),
      minutes: optNum(raw.minutes, "Minuten", { min: 1, max: 180, integer: true }),
      note: optStr(raw.note, "Notitie", 300),
      items: items.map((it) => {
        if (!it || typeof it !== "object") throw bad("Ongeldige oefening");
        const item = it as Record<string, unknown>;
        const exerciseId = reqId(item.exerciseId, "oefening");
        exerciseIds.add(exerciseId);
        const sets = Array.isArray(item.sets) ? item.sets : [];
        if (sets.length < 1 || sets.length > 30) throw bad("Een oefening heeft 1 tot 30 sets");
        return {
          id: isId(item.id) ? item.id : newId(),
          exerciseId,
          note: optStr(item.note, "Notitie", 300),
          sets: sets.map(parseSetValues),
        };
      }),
    };
  });
  return { blocks, exerciseIds: [...exerciseIds] };
}

/** Geeft de ids terug die niet bestaan of niet van deze gebruiker zijn. */
export async function unknownExercises(db: D1Database, userId: string, ids: string[]): Promise<string[]> {
  const known = new Set<string>();
  for (const part of chunk(ids, 90)) {
    const { results } = await db
      .prepare(
        `SELECT id FROM exercises WHERE id IN (${placeholders(part.length)}) AND (owner_id IS NULL OR owner_id = ?)`,
      )
      .bind(...part, userId)
      .all<{ id: string }>();
    for (const r of results) known.add(r.id);
  }
  return ids.filter((id) => !known.has(id));
}

async function ownProgram(db: D1Database, userId: string, programId: string | null) {
  if (programId === null) return;
  const row = await db.prepare(`SELECT 1 FROM programs WHERE id = ? AND user_id = ?`).bind(programId, userId).first();
  if (!row) throw notFound("Programma niet gevonden");
}

export const programRoutes = new Hono<AppEnv>();
for (const path of ["/programs", "/programs/*", "/workouts", "/workouts/*"]) programRoutes.use(path, requireUser);

programRoutes.get("/programs", async (c) => {
  const me = c.get("user").id;
  const [programs, workouts] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT id, name, description, position, updated_at FROM programs WHERE user_id = ? ORDER BY position, created_at`,
    ).bind(me),
    c.env.DB.prepare(
      `SELECT id, program_id, name, position, blocks, updated_at FROM workouts WHERE user_id = ? ORDER BY position, created_at`,
    ).bind(me),
  ]);
  return c.json({
    programs: (programs.results as ProgramRow[]).map(toProgram),
    workouts: (workouts.results as WorkoutRow[]).map(toWorkout),
  });
});

programRoutes.post("/programs", async (c) => {
  const me = c.get("user").id;
  const data = await body(c);
  const ts = now();
  const next = await c.env.DB.prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS p FROM programs WHERE user_id = ?`)
    .bind(me)
    .first<{ p: number }>();
  const row: ProgramRow = {
    id: newId(),
    name: str(data.name, "Naam", { max: 80 }),
    description: optStr(data.description, "Omschrijving", 500),
    position: next?.p ?? 0,
    updated_at: ts,
  };
  await c.env.DB.prepare(
    `INSERT INTO programs (id, user_id, name, description, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(row.id, me, row.name, row.description, row.position, ts, ts)
    .run();
  return c.json({ program: toProgram(row) }, 201);
});

programRoutes.patch("/programs/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const current = await c.env.DB.prepare(
    `SELECT id, name, description, position, updated_at FROM programs WHERE id = ? AND user_id = ?`,
  )
    .bind(id, me)
    .first<ProgramRow>();
  if (!current) throw notFound("Programma niet gevonden");
  const data = await body(c);
  const row: ProgramRow = {
    ...current,
    name: data.name === undefined ? current.name : str(data.name, "Naam", { max: 80 }),
    description:
      data.description === undefined ? current.description : optStr(data.description, "Omschrijving", 500),
    updated_at: now(),
  };
  await c.env.DB.prepare(`UPDATE programs SET name = ?, description = ?, updated_at = ? WHERE id = ?`)
    .bind(row.name, row.description, row.updated_at, id)
    .run();
  return c.json({ program: toProgram(row) });
});

programRoutes.delete("/programs/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  // De trainingen in het programma verdwijnen mee (ON DELETE CASCADE);
  // gelogde sessies blijven staan.
  const res = await c.env.DB.prepare(`DELETE FROM programs WHERE id = ? AND user_id = ?`)
    .bind(id, c.get("user").id)
    .run();
  if (!res.meta.changes) throw notFound("Programma niet gevonden");
  return c.json({ ok: true });
});

programRoutes.get("/workouts/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const row = await c.env.DB.prepare(
    `SELECT id, program_id, name, position, blocks, updated_at FROM workouts WHERE id = ? AND user_id = ?`,
  )
    .bind(id, c.get("user").id)
    .first<WorkoutRow>();
  if (!row) throw notFound("Training niet gevonden");
  return c.json({ workout: toWorkout(row) });
});

/** Aanmaken en bijwerken in één: de client kiest het id, opnieuw sturen is veilig. */
programRoutes.put("/workouts/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  const data = await body(c);
  const name = str(data.name, "Naam", { max: 80 });
  const programId = data.programId === null || data.programId === undefined ? null : reqId(data.programId, "programma");
  const { blocks, exerciseIds } = parseBlocks(data.blocks);

  await ownProgram(c.env.DB, me, programId);
  const unknown = await unknownExercises(c.env.DB, me, exerciseIds);
  if (unknown.length) throw bad("Deze training bevat een oefening die niet (meer) bestaat");

  const existing = await c.env.DB.prepare(`SELECT user_id, position FROM workouts WHERE id = ?`)
    .bind(id)
    .first<{ user_id: string; position: number }>();
  if (existing && existing.user_id !== me) throw notFound("Training niet gevonden");

  const ts = now();
  let position = existing?.position ?? 0;
  if (existing) {
    await c.env.DB.prepare(`UPDATE workouts SET program_id = ?, name = ?, blocks = ?, updated_at = ? WHERE id = ?`)
      .bind(programId, name, JSON.stringify(blocks), ts, id)
      .run();
  } else {
    const next = await c.env.DB.prepare(
      `SELECT COALESCE(MAX(position), -1) + 1 AS p FROM workouts WHERE user_id = ? AND program_id IS ?`,
    )
      .bind(me, programId)
      .first<{ p: number }>();
    position = next?.p ?? 0;
    await c.env.DB.prepare(
      `INSERT INTO workouts (id, user_id, program_id, name, position, blocks, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(id, me, programId, name, position, JSON.stringify(blocks), ts, ts)
      .run();
  }
  const workout: Workout = { id, programId, name, position, blocks, updatedAt: ts };
  return c.json({ workout }, existing ? 200 : 201);
});

programRoutes.delete("/workouts/:id", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const res = await c.env.DB.prepare(`DELETE FROM workouts WHERE id = ? AND user_id = ?`)
    .bind(id, c.get("user").id)
    .run();
  if (!res.meta.changes) throw notFound("Training niet gevonden");
  return c.json({ ok: true });
});
