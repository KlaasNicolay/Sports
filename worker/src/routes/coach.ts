import { Hono } from "hono";
import {
  BLOCK_MAX_MINUTES,
  COACH_WEEKS,
  GOAL_LABEL,
  LIFTS,
  TEMPLATE_BLOCKS,
  advance,
  buildDay,
  initialState,
  kindFromFocus,
  normalizeProfile,
  phaseLabel,
  type CoachDayMeta,
  type CoachState,
  type DayResult,
} from "../../../shared/coach";
import {
  COACH_EQUIPMENT,
  COACH_GOALS,
  COACH_KINDS,
  COACH_LEVELS,
  COACH_PATTERNS,
  COACH_RATINGS,
  COACH_SKILLS,
  type CoachDay,
  type CoachDayOptions,
  type CoachEquipment,
  type CoachFocus,
  type CoachKind,
  type CoachPlan,
  type CoachProfile,
  type CoachRating,
  type CoachSlot,
  type CoachTemplate,
  type CoachTemplates,
} from "../../../shared/types";
import { requireUser } from "../auth";
import { E1RM_SQL } from "../sessions";
import { HttpError, bad, body, chunk, isId, newId, notFound, now, oneOf, placeholders, reqId, type AppEnv } from "../util";

// De Coach bewaart zijn trainingen als gewone trainingen in een eigen
// programma. Zo werken bouwen, loggen en de Watch er vanzelf mee. In
// coach_days staat per dag wat de bedoeling was, zodat de Coach er na de week
// van kan leren. Het rekenwerk zit in shared/coach.ts.

interface PlanRow {
  id: string;
  user_id: string;
  status: "active" | "done" | "stopped";
  profile: string;
  state: string;
  week: number;
  weeks: number;
  program_id: string | null;
  created_at: string;
}

interface DayRow {
  id: string;
  week: number;
  day_index: number;
  /** 0 = maandag … 6 = zondag; leeg bij dagen van vóór het weekritme. */
  weekday: number | null;
  kind: CoachKind | null;
  focus: CoachFocus;
  workout_id: string;
  name: string;
  meta: string;
  options: string;
  session_id: string | null;
  rating: CoachRating | null;
  /** 1 als de training nog bestaat */
  has_workout: number;
}

const NO_OPTIONS: CoachDayOptions = { shorter: false, noEquipment: false, avoid: [] };

function parseEquipment(v: unknown): CoachEquipment[] {
  if (!Array.isArray(v)) throw bad("Ongeldige waarde voor materiaal");
  const chosen = v.map((e) => oneOf(e, COACH_EQUIPMENT, "materiaal"));
  return COACH_EQUIPMENT.filter((e) => chosen.includes(e));
}

/** Het weekritme: één tot zeven dagen, hooguit één sessie per dag. */
function parseRhythm(v: unknown): CoachSlot[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 7) throw bad("Kies één tot zeven trainingsdagen");
  const slots = v.map((raw): CoachSlot => {
    const slot = (raw ?? {}) as Record<string, unknown>;
    const weekday = slot.weekday;
    if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      throw bad("Ongeldige waarde voor dag");
    }
    return { weekday, kind: oneOf(slot.kind, COACH_KINDS, "soort sessie") };
  });
  if (new Set(slots.map((s) => s.weekday)).size !== slots.length) throw bad("Kies hooguit één sessie per dag");
  return slots.sort((a, b) => a.weekday - b.weekday);
}

/** Minuten per blok, in stappen van vijf. */
function parseTemplates(v: unknown): CoachTemplates {
  const raw = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const one = (key: keyof CoachTemplates): CoachTemplate => {
    const given = (raw[key] && typeof raw[key] === "object" ? raw[key] : {}) as Record<string, unknown>;
    const out: CoachTemplate = {};
    for (const type of TEMPLATE_BLOCKS[key]) {
      const minutes = given[type] ?? 0;
      if (typeof minutes !== "number" || minutes % 5 !== 0 || minutes < 0 || minutes > BLOCK_MAX_MINUTES[type]) {
        throw bad("Ongeldige waarde voor de sessie-opbouw");
      }
      out[type] = minutes;
    }
    if (Object.values(out).reduce((a, b) => a + (b ?? 0), 0) < 10) throw bad("Een sessie duurt minstens 10 minuten");
    return out;
  };
  return { strength: one("strength"), mobility: one("mobility"), conditioning: one("conditioning") };
}

function parseIds(v: unknown, field: string): string[] {
  if (!Array.isArray(v) || v.length > 80 || !v.every(isId)) throw bad(`Ongeldige waarde voor ${field}`);
  return [...new Set(v)];
}

/** Leest een profiel; ontbrekende velden komen uit `base` (bij het aanpassen van een lopend plan). */
function parseProfile(data: Record<string, unknown>, base?: CoachProfile): CoachProfile {
  const pick = <K extends keyof CoachProfile>(key: K, parse: (v: unknown) => CoachProfile[K], fallback?: CoachProfile[K]) => {
    if (data[key] !== undefined) return parse(data[key]);
    if (base) return base[key];
    if (fallback !== undefined) return fallback;
    return parse(undefined);
  };
  const profile: CoachProfile = {
    goal: pick("goal", (v) => oneOf(v, COACH_GOALS, "doel")),
    // Het niveau telt alleen bij de start; daarna volgt de Coach wat je doet.
    level: base ? base.level : oneOf(data.level, COACH_LEVELS, "niveau"),
    equipment: pick("equipment", parseEquipment),
    rhythm: pick("rhythm", parseRhythm),
    templates: pick("templates", parseTemplates),
    skill: pick("skill", (v) => oneOf(v, COACH_SKILLS, "skill"), "auto"),
    focus: pick(
      "focus",
      (v) => {
        if (!Array.isArray(v) || v.length > 2) throw bad("Kies hooguit twee gebieden voor extra aandacht");
        return [...new Set(v.map((p) => oneOf(p, COACH_PATTERNS, "extra aandacht")))];
      },
      [],
    ),
    favorites: pick("favorites", (v) => parseIds(v, "favorieten"), []),
    excluded: pick("excluded", (v) => parseIds(v, "uitgesloten oefeningen"), []),
  };
  if (profile.rhythm.some((s) => s.kind === "barbell") && !profile.equipment.includes("barbell")) {
    throw bad("Voor een barbell-dag heb je een barbell nodig; vink die aan bij materiaal");
  }
  // Wat je niet wilt doen kan geen favoriet zijn.
  profile.favorites = profile.favorites.filter((id) => !profile.excluded.includes(id));
  return profile;
}

const profileOf = (plan: Pick<PlanRow, "profile">) => normalizeProfile(JSON.parse(plan.profile));
const optionsOf = (row: Pick<DayRow, "options">): CoachDayOptions => ({
  ...NO_OPTIONS,
  ...(JSON.parse(row.options) as Partial<CoachDayOptions>),
});
const kindOf = (row: DayRow, profile: CoachProfile): CoachKind => row.kind ?? kindFromFocus(row.focus, profile.equipment);

async function latestPlan(db: D1Database, userId: string): Promise<PlanRow | null> {
  const row = await db
    .prepare(`SELECT * FROM coach_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`)
    .bind(userId)
    .first<PlanRow>();
  return row && row.status !== "stopped" ? row : null;
}

async function activePlan(db: D1Database, userId: string): Promise<PlanRow> {
  const plan = await latestPlan(db, userId);
  if (!plan || plan.status !== "active") throw notFound("Je hebt geen lopend programma van de Coach");
  return plan;
}

async function weekDays(db: D1Database, plan: PlanRow): Promise<DayRow[]> {
  const { results } = await db
    .prepare(
      `SELECT d.id, d.week, d.day_index, d.weekday, d.kind, d.focus, d.workout_id, d.name, d.meta, d.options, d.session_id, d.rating,
              EXISTS (SELECT 1 FROM workouts w WHERE w.id = d.workout_id) AS has_workout
         FROM coach_days d WHERE d.plan_id = ? AND d.week = ? ORDER BY d.day_index`,
    )
    .bind(plan.id, plan.week)
    .all<DayRow>();
  return results;
}

/** Geschatte 1RM per barbell-oefening uit de laatste vier maanden van het logboek. */
async function knownLifts(db: D1Database, userId: string): Promise<Record<string, number>> {
  const ids = Object.values(LIFTS).flat();
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT ss.exercise_id AS id, MAX(${E1RM_SQL}) AS max
         FROM session_sets ss JOIN sessions s ON s.id = ss.session_id
        WHERE ss.user_id = ? AND s.started_at > ? AND ss.exercise_id IN (${placeholders(ids.length)})
        GROUP BY ss.exercise_id`,
    )
    .bind(userId, since, ...ids)
    .all<{ id: string; max: number | null }>();
  return Object.fromEntries(results.filter((r) => r.max).map((r) => [r.id, r.max as number]));
}

const programName = (profile: CoachProfile) => `Coach · ${GOAL_LABEL[profile.goal]}`;
const programNote = (week: number) => `Week ${week} van ${COACH_WEEKS} · ${phaseLabel(week)}`;

interface DaySlot {
  /** Bestaande dag die opnieuw wordt samengesteld, of null voor een nieuwe. */
  row: DayRow | null;
  dayIndex: number;
  /** De plek van deze dag in `weekKinds`. */
  position: number;
  weekday: number;
  options: CoachDayOptions;
}

/**
 * Stelt dagen samen en geeft de statements om ze op te slaan. `weekKinds` is
 * het soort sessie van alle dagen van de week, in vaste volgorde (die van
 * `day_index`); verschuiven binnen de week verandert die volgorde niet.
 */
function dayStatements(
  db: D1Database,
  plan: Pick<PlanRow, "id" | "user_id" | "program_id">,
  profile: CoachProfile,
  state: CoachState,
  week: number,
  weekKinds: CoachKind[],
  slots: DaySlot[],
): D1PreparedStatement[] {
  const ts = now();
  const statements: D1PreparedStatement[] = [];
  for (const slot of slots) {
    const built = buildDay({ profile, state, week, dayIndex: slot.position, weekKinds, options: slot.options });
    const workoutId = slot.row?.workout_id ?? newId();
    const blocks = JSON.stringify(built.blocks);
    statements.push(
      // De training kan door de gebruiker zijn weggegooid; dan komt hij hiermee terug.
      db
        .prepare(
          `INSERT INTO workouts (id, user_id, program_id, name, position, blocks, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, blocks = excluded.blocks, updated_at = excluded.updated_at`,
        )
        .bind(workoutId, plan.user_id, plan.program_id, built.name, slot.dayIndex, blocks, ts, ts),
    );
    if (slot.row) {
      statements.push(
        db
          .prepare(`UPDATE coach_days SET focus = ?, kind = ?, weekday = ?, name = ?, meta = ?, options = ? WHERE id = ?`)
          .bind(
            built.focus, built.kind, slot.weekday, built.name,
            JSON.stringify(built.meta), JSON.stringify(slot.options), slot.row.id,
          ),
      );
    } else {
      statements.push(
        db
          .prepare(
            `INSERT INTO coach_days (id, plan_id, user_id, week, day_index, weekday, kind, focus, workout_id, name, meta, options)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            newId(), plan.id, plan.user_id, week, slot.dayIndex, slot.weekday, built.kind, built.focus, workoutId,
            built.name, JSON.stringify(built.meta), JSON.stringify(slot.options),
          ),
      );
    }
  }
  return statements;
}

/** Een hele nieuwe week volgens het weekritme. */
function newWeekStatements(
  db: D1Database,
  plan: Pick<PlanRow, "id" | "user_id" | "program_id">,
  profile: CoachProfile,
  state: CoachState,
  week: number,
): D1PreparedStatement[] {
  const slots = profile.rhythm.map((slot, i) => ({
    row: null,
    dayIndex: i,
    position: i,
    weekday: slot.weekday,
    options: NO_OPTIONS,
  }));
  return dayStatements(db, plan, profile, state, week, profile.rhythm.map((s) => s.kind), slots);
}

/** De dag van de week waarop een dag gepland staat; oude dagen volgen het ritme. */
const weekdayOf = (row: DayRow, index: number, profile: CoachProfile) =>
  row.weekday ?? profile.rhythm[index]?.weekday ?? Math.min(index, 6);

/** Een bestaande dag als slot om opnieuw samen te stellen. `days` staat op volgorde van `day_index`. */
const slotOf = (row: DayRow, days: DayRow[], profile: CoachProfile, options = optionsOf(row)): DaySlot => ({
  row,
  dayIndex: row.day_index,
  position: days.indexOf(row),
  weekday: weekdayOf(row, days.indexOf(row), profile),
  options,
});

function toDay(row: DayRow, index: number, profile: CoachProfile): CoachDay {
  const meta = JSON.parse(row.meta) as CoachDayMeta;
  return {
    id: row.id,
    dayIndex: row.day_index,
    weekday: weekdayOf(row, index, profile),
    kind: kindOf(row, profile),
    focus: row.focus,
    workoutId: row.workout_id,
    name: row.name,
    minutes: meta.minutes,
    blocks: meta.blocks ?? [],
    test: meta.test,
    options: optionsOf(row),
    sessionId: row.session_id,
    rating: row.rating,
  };
}

/** Het plan zoals de app het toont, of null als er geen is. */
async function planResponse(db: D1Database, userId: string): Promise<CoachPlan | null> {
  const plan = await latestPlan(db, userId);
  if (!plan) return null;
  const profile = profileOf(plan);

  let days: DayRow[] = [];
  if (plan.status === "active") {
    const program = await db.prepare(`SELECT 1 FROM programs WHERE id = ?`).bind(plan.program_id).first();
    if (!program) {
      // Het Coach-programma is bij Programma's verwijderd: dan stopt het plan.
      await db.prepare(`UPDATE coach_plans SET status = 'stopped', updated_at = ? WHERE id = ?`).bind(now(), plan.id).run();
      return null;
    }
    days = await weekDays(db, plan);
    // Een losse training die is weggegooid terwijl de dag nog open staat, zetten we terug.
    const missing = days.filter((d) => !d.has_workout && !d.session_id);
    if (missing.length) {
      const weekKinds = days.map((d) => kindOf(d, profile));
      const slots = missing.map((row) => slotOf(row, days, profile));
      await db.batch(
        dayStatements(db, plan, profile, JSON.parse(plan.state) as CoachState, plan.week, weekKinds, slots),
      );
      days = await weekDays(db, plan);
    }
  }

  const done = await db
    .prepare(`SELECT COUNT(*) AS n FROM coach_days WHERE plan_id = ? AND session_id IS NOT NULL`)
    .bind(plan.id)
    .first<{ n: number }>();
  return {
    id: plan.id,
    status: plan.status === "done" ? "done" : "active",
    profile,
    week: plan.week,
    weeks: plan.weeks,
    programId: plan.program_id ?? "",
    startedAt: plan.created_at,
    // Op volgorde van de week; `day_index` breekt gelijke dagen.
    days: days.map((row, i) => toDay(row, i, profile)).sort((a, b) => a.weekday - b.weekday || a.dayIndex - b.dayIndex),
    sessionsDone: done?.n ?? 0,
  };
}

/** Een open dag van de huidige week van het lopende plan. */
async function openDay(db: D1Database, userId: string, dayId: string) {
  const plan = await activePlan(db, userId);
  const days = await weekDays(db, plan);
  const row = days.find((d) => d.id === dayId);
  if (!row) throw notFound("Deze dag hoort niet bij de huidige week");
  return { plan, days, row };
}

export const coachRoutes = new Hono<AppEnv>();
coachRoutes.use("/coach", requireUser);
coachRoutes.use("/coach/*", requireUser);

coachRoutes.get("/coach", async (c) => c.json({ plan: await planResponse(c.env.DB, c.get("user").id) }));

/** Start een programma. Een lopend programma stopt; met `carry` neemt het nieuwe je stand over. */
coachRoutes.post("/coach", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const data = await body(c);
  const profile = parseProfile(data);

  const previous = await db
    .prepare(`SELECT * FROM coach_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1`)
    .bind(me)
    .first<PlanRow>();
  const state =
    data.carry === true && previous
      ? (JSON.parse(previous.state) as CoachState)
      : initialState(profile, await knownLifts(db, me));

  const ts = now();
  const first = await db
    .prepare(`SELECT COALESCE(MIN(position), 1) - 1 AS p FROM programs WHERE user_id = ?`)
    .bind(me)
    .first<{ p: number }>();
  const plan = { id: newId(), user_id: me, program_id: newId() };

  const statements: D1PreparedStatement[] = [];
  if (previous?.status === "active") {
    statements.push(
      db.prepare(`UPDATE coach_plans SET status = 'stopped', updated_at = ? WHERE id = ?`).bind(ts, previous.id),
      db.prepare(`DELETE FROM programs WHERE id = ? AND user_id = ?`).bind(previous.program_id, me),
    );
  }
  statements.push(
    // Bovenaan bij Programma's.
    db
      .prepare(
        `INSERT INTO programs (id, user_id, name, description, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(plan.program_id, me, programName(profile), programNote(1), first?.p ?? 0, ts, ts),
    db
      .prepare(
        `INSERT INTO coach_plans (id, user_id, status, profile, state, week, weeks, program_id, created_at, updated_at)
         VALUES (?, ?, 'active', ?, ?, 1, ?, ?, ?, ?)`,
      )
      .bind(plan.id, me, JSON.stringify(profile), JSON.stringify(state), COACH_WEEKS, plan.program_id, ts, ts),
    ...newWeekStatements(db, plan, profile, state, 1),
  );
  await db.batch(statements);
  return c.json({ plan: await planResponse(db, me) }, 201);
});

/**
 * Past het profiel aan: doel, materiaal, weekritme, sessie-opbouw of
 * voorkeuren. De open dagen van deze week worden opnieuw samengesteld; wat je
 * al gedaan hebt blijft staan.
 */
coachRoutes.patch("/coach", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const plan = await activePlan(db, me);
  const before = profileOf(plan);
  const profile = parseProfile(await body(c), before);
  const state = JSON.parse(plan.state) as CoachState;
  const days = await weekDays(db, plan);
  const ts = now();

  const keep: { row: DayRow; weekday: number }[] = [];
  const drop: DayRow[] = [];
  const added: CoachSlot[] = [];
  const open = days.filter((d) => !d.session_id);
  if (JSON.stringify(profile.rhythm) === JSON.stringify(before.rhythm)) {
    // Zelfde ritme: de dagen blijven waar ze staan, ook als je ze deze week verschoven hebt.
    for (const row of open) keep.push({ row, weekday: weekdayOf(row, days.indexOf(row), before) });
  } else {
    // Nieuw ritme: koppel elke dag aan een plek met dezelfde soort sessie, liefst op dezelfde dag.
    const free = [...profile.rhythm];
    const take = (row: DayRow): CoachSlot | undefined => {
      const kind = kindOf(row, before);
      const weekday = weekdayOf(row, days.indexOf(row), before);
      let at = free.findIndex((s) => s.kind === kind && s.weekday === weekday);
      if (at < 0) at = free.findIndex((s) => s.kind === kind);
      return at < 0 ? undefined : free.splice(at, 1)[0];
    };
    for (const row of days.filter((d) => d.session_id)) take(row);
    for (const row of open) {
      const slot = take(row);
      if (slot) keep.push({ row, weekday: slot.weekday });
      else drop.push(row);
    }
    added.push(...free);
  }

  // De vaste volgorde van de week: wat blijft, gevolgd door de nieuwe dagen.
  let nextIndex = Math.max(-1, ...days.map((d) => d.day_index)) + 1;
  const order: { row: DayRow | null; dayIndex: number; kind: CoachKind; weekday: number }[] = [
    ...days
      .filter((d) => !drop.includes(d))
      .map((row) => ({
        row,
        dayIndex: row.day_index,
        kind: kindOf(row, before),
        weekday: keep.find((k) => k.row === row)?.weekday ?? weekdayOf(row, days.indexOf(row), before),
      })),
    ...added.map((slot) => ({ row: null, dayIndex: nextIndex++, kind: slot.kind, weekday: slot.weekday })),
  ];
  const slots: DaySlot[] = order
    .map((o, position) => ({
      row: o.row,
      dayIndex: o.dayIndex,
      position,
      weekday: o.weekday,
      options: o.row ? optionsOf(o.row) : NO_OPTIONS,
    }))
    .filter((slot) => !slot.row?.session_id);

  const statements: D1PreparedStatement[] = [
    db.prepare(`UPDATE coach_plans SET profile = ?, updated_at = ? WHERE id = ?`).bind(JSON.stringify(profile), ts, plan.id),
    db.prepare(`UPDATE programs SET name = ?, updated_at = ? WHERE id = ?`).bind(programName(profile), ts, plan.program_id),
  ];
  for (const row of drop) {
    statements.push(
      db.prepare(`DELETE FROM workouts WHERE id = ? AND user_id = ?`).bind(row.workout_id, me),
      db.prepare(`DELETE FROM coach_days WHERE id = ?`).bind(row.id),
    );
  }
  statements.push(...dayStatements(db, plan, profile, state, plan.week, order.map((o) => o.kind), slots));
  await db.batch(statements);
  return c.json({ plan: await planResponse(db, me) });
});

/** Stopt het programma. De trainingen van de Coach verdwijnen; je logboek blijft. */
coachRoutes.delete("/coach", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const plan = await latestPlan(db, me);
  if (!plan) throw notFound("Je hebt geen programma van de Coach");
  await db.batch([
    db.prepare(`UPDATE coach_plans SET status = 'stopped', updated_at = ? WHERE id = ?`).bind(now(), plan.id),
    db.prepare(`DELETE FROM programs WHERE id = ? AND user_id = ?`).bind(plan.program_id, me),
  ]);
  return c.json({ ok: true });
});

/** Hoe zwaar een gedane training was. Dit stuurt de volgende week. */
coachRoutes.post("/coach/days/:id/rating", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const { row } = await openDay(db, me, reqId(c.req.param("id"), "id"));
  if (!row.session_id) throw bad("Deze training is nog niet gedaan");
  const rating = oneOf((await body(c)).rating, COACH_RATINGS, "beoordeling");
  await db.prepare(`UPDATE coach_days SET rating = ? WHERE id = ?`).bind(rating, row.id).run();
  return c.json({ plan: await planResponse(db, me) });
});

/** Sessie aanpassen: korter, zonder materiaal, of een oefening wisselen. */
coachRoutes.post("/coach/days/:id/adapt", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const { plan, days, row } = await openDay(db, me, reqId(c.req.param("id"), "id"));
  if (row.session_id) throw bad("Deze training is al gedaan");
  const data = await body(c);

  const options = optionsOf(row);
  if (data.reset === true) Object.assign(options, NO_OPTIONS);
  if (typeof data.shorter === "boolean") options.shorter = data.shorter;
  if (typeof data.noEquipment === "boolean") options.noEquipment = data.noEquipment;
  if (data.swap !== undefined) {
    if (!isId(data.swap)) throw bad("Ongeldige waarde voor oefening");
    options.avoid = [...new Set([...options.avoid, data.swap])].slice(-30);
  }

  const profile = profileOf(plan);
  await db.batch(
    dayStatements(
      db, plan, profile, JSON.parse(plan.state) as CoachState, plan.week,
      days.map((d) => kindOf(d, profile)), [slotOf(row, days, profile, options)],
    ),
  );
  return c.json({ plan: await planResponse(db, me) });
});

/** Verschuift een open training naar een andere dag van deze week. Je ritme blijft zoals het is. */
coachRoutes.post("/coach/days/:id/move", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const { row } = await openDay(db, me, reqId(c.req.param("id"), "id"));
  if (row.session_id) throw bad("Deze training is al gedaan");
  const weekday = (await body(c)).weekday;
  if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw bad("Ongeldige waarde voor dag");
  }
  await db.prepare(`UPDATE coach_days SET weekday = ? WHERE id = ?`).bind(weekday, row.id).run();
  return c.json({ plan: await planResponse(db, me) });
});

/**
 * Sluit de week af: de Coach leert van wat je deed en stelt de volgende week
 * samen. Na de laatste week is het programma afgerond.
 */
coachRoutes.post("/coach/next", async (c) => {
  const db = c.env.DB;
  const me = c.get("user").id;
  const plan = await activePlan(db, me);
  // De app stuurt mee welke week hij afsluit, zodat twee keer tikken geen week overslaat.
  if ((await body(c)).week !== plan.week) throw new HttpError(409, "Deze week is al afgesloten");

  const profile = profileOf(plan);
  const done = (await weekDays(db, plan)).filter((d) => d.session_id);
  const logged = new Map<string, DayResult["logged"]>();
  for (const part of chunk(done.map((d) => d.session_id as string), 90)) {
    const { results } = await db
      .prepare(
        `SELECT session_id, exercise_id, reps, weight_kg, time_sec FROM session_sets
          WHERE user_id = ? AND session_id IN (${placeholders(part.length)})`,
      )
      .bind(me, ...part)
      .all<{ session_id: string; exercise_id: string; reps: number | null; weight_kg: number | null; time_sec: number | null }>();
    for (const r of results) {
      const list = logged.get(r.session_id) ?? [];
      list.push({ exerciseId: r.exercise_id, reps: r.reps, weightKg: r.weight_kg, timeSec: r.time_sec });
      logged.set(r.session_id, list);
    }
  }
  const state = advance(
    JSON.parse(plan.state) as CoachState,
    done.map((d) => ({
      meta: JSON.parse(d.meta) as CoachDayMeta,
      rating: d.rating,
      logged: logged.get(d.session_id as string) ?? [],
    })),
  );

  const ts = now();
  if (plan.week >= plan.weeks) {
    await db.batch([
      db
        .prepare(`UPDATE coach_plans SET status = 'done', state = ?, updated_at = ? WHERE id = ?`)
        .bind(JSON.stringify(state), ts, plan.id),
      db.prepare(`DELETE FROM programs WHERE id = ? AND user_id = ?`).bind(plan.program_id, me),
    ]);
  } else {
    const week = plan.week + 1;
    await db.batch([
      db
        .prepare(`UPDATE coach_plans SET week = ?, state = ?, updated_at = ? WHERE id = ?`)
        .bind(week, JSON.stringify(state), ts, plan.id),
      // De trainingen van de afgelopen week maken plaats; wat je gelogd hebt blijft in je logboek.
      db.prepare(`DELETE FROM workouts WHERE program_id = ? AND user_id = ?`).bind(plan.program_id, me),
      db.prepare(`UPDATE programs SET description = ?, updated_at = ? WHERE id = ?`).bind(programNote(week), ts, plan.program_id),
      ...newWeekStatements(db, plan, profile, state, week),
    ]);
  }
  return c.json({ plan: await planResponse(db, me) });
});
