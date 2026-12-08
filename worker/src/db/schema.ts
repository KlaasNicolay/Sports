import { BUILTIN_EXERCISES } from "./exercises";

/**
 * Het schema hoort bij de code: de Worker werkt de database zelf bij op het
 * eerste verzoek na een deploy. Zo is `wrangler deploy` de enige stap en kan
 * de D1-database automatisch worden aangemaakt.
 *
 * Voeg een wijziging toe als nieuw element achteraan; pas bestaande
 * migraties nooit aan.
 */
type Migration = { sql: string; params?: unknown[] }[];

const EPOCH = "2026-01-01T00:00:00.000Z";

/** Zet de ingebouwde oefeningen erin; wat er al staat blijft ongemoeid. */
function seedExercises(): Migration {
  return BUILTIN_EXERCISES.map((e) => ({
    sql: `INSERT OR IGNORE INTO exercises (id, owner_id, name, category, measure, created_at) VALUES (?, NULL, ?, ?, ?, ?)`,
    params: [e.id, e.name, e.category, e.measure, EPOCH],
  }));
}

const MIGRATIONS: Migration[] = [
  [
    `CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      default_visibility TEXT NOT NULL DEFAULT 'followers',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE INDEX auth_tokens_user ON auth_tokens(user_id)`,
    `CREATE TABLE exercises (
      id TEXT PRIMARY KEY,
      owner_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      measure TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX exercises_owner ON exercises(owner_id)`,
    `CREATE TABLE programs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX programs_user ON programs(user_id)`,
    `CREATE TABLE workouts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      program_id TEXT REFERENCES programs(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      blocks TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX workouts_user ON workouts(user_id)`,
    `CREATE TABLE sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      workout_id TEXT,
      name TEXT NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL,
      duration_sec INTEGER NOT NULL,
      avg_hr INTEGER,
      max_hr INTEGER,
      kcal INTEGER,
      source TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL,
      prs TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX sessions_user_started ON sessions(user_id, started_at DESC)`,
    `CREATE TABLE session_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL REFERENCES exercises(id),
      block_type TEXT NOT NULL,
      position INTEGER NOT NULL,
      set_index INTEGER NOT NULL,
      reps INTEGER,
      weight_kg REAL,
      time_sec INTEGER
    )`,
    `CREATE INDEX session_sets_session ON session_sets(session_id)`,
    `CREATE INDEX session_sets_user_exercise ON session_sets(user_id, exercise_id)`,
    `CREATE TABLE follows (
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, followee_id)
    )`,
    `CREATE INDEX follows_followee ON follows(followee_id)`,
    `CREATE TABLE kudos (
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (session_id, user_id)
    )`,
    `CREATE TABLE comments (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX comments_session ON comments(session_id, created_at)`,
  ].map((sql) => ({ sql })),

  seedExercises(),

  // Eenmalige herstellinks voor een vergeten wachtwoord (zie scripts/reset-link.mjs).
  [
    `CREATE TABLE password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE INDEX password_resets_user ON password_resets(user_id)`,
  ].map((sql) => ({ sql })),

  // Oefeningen die na de eerste versie zijn toegevoegd (o.a. de makkelijkere varianten voor de Coach).
  seedExercises(),

  // De Coach: een plan per gebruiker en de dagen van elke week. De trainingen
  // zelf staan als gewone trainingen in een programma (zie routes/coach.ts).
  [
    `CREATE TABLE coach_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      profile TEXT NOT NULL,
      state TEXT NOT NULL,
      week INTEGER NOT NULL,
      weeks INTEGER NOT NULL,
      program_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX coach_plans_user ON coach_plans(user_id, created_at)`,
    `CREATE TABLE coach_days (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL REFERENCES coach_plans(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      week INTEGER NOT NULL,
      day_index INTEGER NOT NULL,
      focus TEXT NOT NULL,
      workout_id TEXT NOT NULL,
      name TEXT NOT NULL,
      meta TEXT NOT NULL,
      options TEXT NOT NULL,
      session_id TEXT,
      rating TEXT,
      completed_at TEXT
    )`,
    `CREATE INDEX coach_days_plan ON coach_days(plan_id, week)`,
    `CREATE INDEX coach_days_workout ON coach_days(workout_id)`,
    `CREATE INDEX coach_days_session ON coach_days(session_id)`,
  ].map((sql) => ({ sql })),

  // Weekritme: elke Coach-dag heeft een soort sessie en een dag van de week (0 = maandag).
  [`ALTER TABLE coach_days ADD COLUMN weekday INTEGER`, `ALTER TABLE coach_days ADD COLUMN kind TEXT`].map((sql) => ({
    sql,
  })),

  // Animal movements, yoga-achtige bewegingen en handstand-oefeningen.
  seedExercises(),
];

async function currentVersion(db: D1Database): Promise<number> {
  const row = await db.prepare(`SELECT MAX(id) AS v FROM _migrations`).first<{ v: number | null }>();
  return row?.v ?? 0;
}

async function migrate(db: D1Database): Promise<void> {
  await db
    .prepare(`CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`)
    .run();
  let version = await currentVersion(db);
  while (version < MIGRATIONS.length) {
    const next = version + 1;
    const statements = MIGRATIONS[next - 1].map((s) => db.prepare(s.sql).bind(...(s.params ?? [])));
    statements.push(
      db.prepare(`INSERT INTO _migrations (id, applied_at) VALUES (?, ?)`).bind(next, new Date().toISOString()),
    );
    try {
      // Een batch is één transactie: een migratie wordt helemaal of niet toegepast.
      await db.batch(statements);
    } catch (err) {
      // Een andere isolate kan dezelfde migratie net hebben uitgevoerd.
      if ((await currentVersion(db)) < next) throw err;
    }
    version = await currentVersion(db);
  }
}

const ready = new WeakMap<D1Database, Promise<void>>();

export function ensureSchema(db: D1Database): Promise<void> {
  let p = ready.get(db);
  if (!p) {
    p = migrate(db).catch((err) => {
      ready.delete(db);
      throw err;
    });
    ready.set(db, p);
  }
  return p;
}
