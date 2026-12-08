import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  CoachPlan,
  ExerciseStats,
  ExerciseStatRow,
  LoggedSet,
  SessionDetail,
  SessionInput,
  SessionSummary,
  UserProfile,
  Workout,
} from "../../shared/types";
import type { CoachState } from "../../shared/coach";
import { getPlatformProxy } from "wrangler";
import app from "../src/index";

// Een lege, lokale D1-database volgens wrangler.jsonc; er wordt niets bewaard.
let platform: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: { DB: D1Database };

beforeAll(async () => {
  platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  env = { DB: platform.env.DB };
});

afterAll(() => platform.dispose());

/** Een client met een eigen cookie, zoals een browser. */
function client() {
  let cookie = "";
  return async <T = any>(method: string, path: string, json?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.fetch(
      new Request(`https://opbouw.test/api${path}`, {
        method,
        headers: {
          ...(json === undefined ? {} : { "Content-Type": "application/json" }),
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        },
        body: json === undefined ? undefined : JSON.stringify(json),
      }),
      env,
    );
    const set = res.headers.get("Set-Cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: (await res.json()) as T };
  };
}

async function register(handle: string) {
  const call = client();
  const res = await call("POST", "/auth/register", {
    email: `${handle}@example.com`,
    password: "geheim-wachtwoord",
    name: handle[0].toUpperCase() + handle.slice(1),
    handle,
  });
  expect(res.status).toBe(201);
  return { call, id: res.body.user.id as string };
}

function squat(weightKg: number, reps: number, setIndex = 0): LoggedSet {
  return { exerciseId: "bb-back-squat", blockType: "strength", position: 0, setIndex, reps, weightKg };
}

function session(day: string, sets: LoggedSet[], extra: Partial<SessionInput> = {}): SessionInput {
  return {
    name: "Kracht A",
    startedAt: `${day}T18:00:00.000Z`,
    endedAt: `${day}T19:00:00.000Z`,
    durationSec: 3600,
    source: "web",
    visibility: "followers",
    sets,
    ...extra,
  };
}

describe("inloggen", () => {
  it("weigert verzoeken zonder login", async () => {
    const res = await client()("GET", "/programs");
    expect(res.status).toBe(401);
  });

  it("registreert, logt in en uit", async () => {
    const { call } = await register("anna");
    expect((await call("GET", "/me")).body.user.handle).toBe("anna");

    const dubbel = await client()("POST", "/auth/register", {
      email: "anna@example.com",
      password: "geheim-wachtwoord",
      name: "Anna",
      handle: "anna2",
    });
    expect(dubbel.status).toBe(409);

    const fout = await client()("POST", "/auth/login", { email: "anna@example.com", password: "verkeerd" });
    expect(fout.status).toBe(401);

    const other = client();
    expect((await other("POST", "/auth/login", { email: "anna@example.com", password: "geheim-wachtwoord" })).status).toBe(200);
    expect((await other("POST", "/auth/logout")).status).toBe(200);
    expect((await other("GET", "/me")).status).toBe(401);
  });

  it("stelt met een eenmalige herstellink een nieuw wachtwoord in", async () => {
    const { call, id } = await register("herstel");
    const token = "ab".repeat(32);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const insert = (tokenHash: string, expires: string) =>
      env.DB.prepare(`INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)`)
        .bind(tokenHash, id, new Date().toISOString(), expires)
        .run();
    await insert(hash, new Date(Date.now() + 3_600_000).toISOString());

    const fresh = client();
    expect((await fresh("POST", "/auth/reset", { token: "cd".repeat(32), password: "nieuw-wachtwoord" })).status).toBe(400);
    expect((await fresh("POST", "/auth/reset", { token, password: "kort" })).status).toBe(400);

    const ok = await fresh("POST", "/auth/reset", { token, password: "nieuw-wachtwoord" });
    expect(ok.status).toBe(200);
    expect(ok.body.user.handle).toBe("herstel");
    // Meteen ingelogd op dit apparaat, uitgelogd op het oude.
    expect((await fresh("GET", "/me")).status).toBe(200);
    expect((await call("GET", "/me")).status).toBe(401);

    // De link werkt één keer en het oude wachtwoord niet meer.
    expect((await client()("POST", "/auth/reset", { token, password: "nog-een-wachtwoord" })).status).toBe(400);
    const login = (password: string) => client()("POST", "/auth/login", { email: "herstel@example.com", password });
    expect((await login("geheim-wachtwoord")).status).toBe(401);
    expect((await login("nieuw-wachtwoord")).status).toBe(200);

    // Een verlopen link wordt geweigerd.
    const oud = "ef".repeat(32);
    const oudDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(oud));
    await insert(
      [...new Uint8Array(oudDigest)].map((b) => b.toString(16).padStart(2, "0")).join(""),
      new Date(Date.now() - 1000).toISOString(),
    );
    expect((await client()("POST", "/auth/reset", { token: oud, password: "nieuw-wachtwoord" })).status).toBe(400);
  });

  it("weigert wijzigingen met een cookie vanaf een andere site", async () => {
    const { call } = await register("csrf");
    const res = await call("POST", "/programs", { name: "X" }, { Origin: "https://kwaad.example" });
    expect(res.status).toBe(403);
    expect((await call("POST", "/programs", { name: "X" }, { Origin: "null" })).status).toBe(403);
    const ok = await call("POST", "/programs", { name: "X" }, { Origin: "https://opbouw.test" });
    expect(ok.status).toBe(201);
  });

  it("geeft een apart token voor iPhone en Watch", async () => {
    const { call } = await register("watch");
    const { body } = await call("POST", "/auth/device-token", { label: "watch" });
    const res = await app.fetch(
      new Request("https://opbouw.test/api/me", { headers: { Authorization: `Bearer ${body.token}` } }),
      env,
    );
    expect(res.status).toBe(200);
  });
});

describe("programma bouwen", () => {
  it("heeft ingebouwde oefeningen in drie categorieën en laat eigen oefeningen toe", async () => {
    const { call } = await register("bouwer");
    const { body } = await call("GET", "/exercises");
    const categories = new Set(body.exercises.map((e: { category: string }) => e.category));
    expect(categories).toEqual(new Set(["gymnastics", "bodyweight", "barbell"]));

    const made = await call("POST", "/exercises", { name: "Sled Push", category: "other", measure: "time" });
    expect(made.status).toBe(201);
    expect(made.body.exercise.custom).toBe(true);

    const anders = await register("buurman");
    const zijn = await anders.call("GET", "/exercises");
    expect(zijn.body.exercises.some((e: { name: string }) => e.name === "Sled Push")).toBe(false);
  });

  it("slaat een training met blokken op en weigert onbekende oefeningen", async () => {
    const { call } = await register("blokken");
    const program = (await call("POST", "/programs", { name: "Kracht 3×/week" })).body.program;
    const workout = {
      name: "Dag A",
      programId: program.id,
      blocks: [
        { type: "warmup", items: [{ exerciseId: "bw-air-squat", sets: [{ reps: 15 }, { reps: 15 }] }] },
        { type: "skill", items: [{ exerciseId: "gy-handstand-hold", sets: [{ timeSec: 30 }] }] },
        {
          type: "strength",
          items: [{ exerciseId: "bb-back-squat", sets: [{ reps: 5, weightKg: 80 }, { reps: 5, weightKg: 80 }] }],
        },
        { type: "finisher", note: "AMRAP 8 min", items: [{ exerciseId: "bw-burpee", sets: [{ reps: 10 }] }] },
      ],
    };
    const id = crypto.randomUUID();
    expect((await call("PUT", `/workouts/${id}`, workout)).status).toBe(201);
    expect((await call("PUT", `/workouts/${id}`, { ...workout, name: "Dag A2" })).status).toBe(200);

    const list = await call<{ workouts: Workout[] }>("GET", "/programs");
    expect(list.body.workouts).toHaveLength(1);
    expect(list.body.workouts[0].name).toBe("Dag A2");
    expect(list.body.workouts[0].blocks.map((b) => b.type)).toEqual(["warmup", "skill", "strength", "finisher"]);

    const fout = await call("PUT", `/workouts/${crypto.randomUUID()}`, {
      name: "Fout",
      blocks: [{ type: "strength", items: [{ exerciseId: "bestaat-niet", sets: [{ reps: 1 }] }] }],
    });
    expect(fout.status).toBe(400);

    const ander = await register("gluurder");
    expect((await ander.call("GET", `/workouts/${id}`)).status).toBe(404);
    expect((await ander.call("PUT", `/workouts/${id}`, workout)).status).toBe(404);
  });
});

describe("voortgang", () => {
  it("logt trainingen, herkent PR's en rekent statistieken per oefening uit", async () => {
    const { call } = await register("sterk");

    const eerste = crypto.randomUUID();
    const a = await call<{ session: SessionSummary }>(
      "PUT",
      `/sessions/${eerste}`,
      session("2026-11-02", [squat(80, 5), squat(80, 5, 1), squat(80, 5, 2)], { avgHr: 128, maxHr: 161, kcal: 410 }),
    );
    expect(a.status).toBe(201);
    // De eerste keer telt niet als PR.
    expect(a.body.session.prs).toEqual([]);
    expect(a.body.session.volumeKg).toBe(1200);
    expect(a.body.session.avgHr).toBe(128);

    const b = await call<{ session: SessionSummary }>(
      "PUT",
      `/sessions/${crypto.randomUUID()}`,
      session("2026-11-09", [squat(85, 5), squat(85, 3, 1)]),
    );
    expect(b.body.session.prs).toMatchObject([{ exerciseId: "bb-back-squat", kind: "weight", value: 85, previous: 80 }]);

    // Zelfde gewicht, meer herhalingen: een hogere geschatte 1RM.
    const c = await call<{ session: SessionSummary }>(
      "PUT",
      `/sessions/${crypto.randomUUID()}`,
      session("2026-11-16", [squat(85, 8)]),
    );
    expect(c.body.session.prs).toMatchObject([{ kind: "e1rm" }]);

    // Opnieuw opsturen (zoals de Watch na een mislukte upload) geeft geen dubbele sets.
    const again = await call<{ session: SessionSummary }>(
      "PUT",
      `/sessions/${eerste}`,
      session("2026-11-02", [squat(80, 5), squat(80, 5, 1), squat(80, 5, 2)]),
    );
    expect(again.status).toBe(200);
    expect(again.body.session.setCount).toBe(3);

    const stats = await call<ExerciseStats>("GET", "/stats/exercises/bb-back-squat");
    expect(stats.body.history).toHaveLength(3);
    expect(stats.body.history.map((h) => h.volumeKg)).toEqual([1200, 680, 680]);
    expect(stats.body.prs.weight).toMatchObject({ value: 85, reps: 5, date: "2026-11-09T18:00:00.000Z" });
    expect(stats.body.prs.e1rm?.value).toBeCloseTo(107.7, 1);
    expect(stats.body.prs.volume?.value).toBe(1200);

    const list = await call<{ exercises: ExerciseStatRow[] }>("GET", "/stats/exercises");
    expect(list.body.exercises).toHaveLength(1);
    expect(list.body.exercises[0]).toMatchObject({ sessions: 3, maxWeightKg: 85 });

    const overview = await call("GET", "/stats/overview?from=2026-11-05T00:00:00.000Z");
    expect(overview.body.sessions).toHaveLength(2);
    expect(overview.body.sessions[0]).toMatchObject({ durationSec: 3600, volumeKg: 680, prCount: 1 });
  });

  it("laat hartslag en calorieën achteraf aanvullen", async () => {
    const { call } = await register("health");
    const id = crypto.randomUUID();
    await call("PUT", `/sessions/${id}`, session("2026-11-03", [squat(60, 5)]));
    const res = await call<{ session: SessionSummary }>("PATCH", `/sessions/${id}`, { avgHr: 131, maxHr: 170, kcal: 388 });
    expect(res.body.session).toMatchObject({ avgHr: 131, maxHr: 170, kcal: 388 });
  });
});

describe("vrienden", () => {
  it("toont gedeelde trainingen alleen aan volgers, met kudos en reacties", async () => {
    const piet = await register("piet");
    const kees = await register("kees");

    const gedeeld = crypto.randomUUID();
    const prive = crypto.randomUUID();
    await piet.call("PUT", `/sessions/${gedeeld}`, session("2026-11-10", [squat(100, 3)]));
    await piet.call("PUT", `/sessions/${prive}`, session("2026-11-11", [squat(100, 3)], { visibility: "private" }));

    // Zolang Kees Piet niet volgt, ziet hij niets.
    expect((await kees.call("GET", "/feed")).body.sessions).toHaveLength(0);
    expect((await kees.call("GET", `/sessions/${gedeeld}`)).status).toBe(404);
    expect((await kees.call("POST", `/sessions/${gedeeld}/kudos`)).status).toBe(404);

    const found = await kees.call("GET", "/users?q=pie");
    expect(found.body.users).toMatchObject([{ handle: "piet", isFollowing: false }]);
    expect((await kees.call("POST", `/users/${piet.id}/follow`)).status).toBe(200);

    const feed = await kees.call<{ sessions: SessionSummary[] }>("GET", "/feed");
    expect(feed.body.sessions.map((s) => s.id)).toEqual([gedeeld]);
    expect((await kees.call("GET", `/sessions/${prive}`)).status).toBe(404);

    await kees.call("POST", `/sessions/${gedeeld}/kudos`);
    await kees.call("POST", `/sessions/${gedeeld}/kudos`);
    const comment = await kees.call("POST", `/sessions/${gedeeld}/comments`, { body: "Sterk gedaan!" });
    expect(comment.status).toBe(201);

    const detail = await piet.call<{ session: SessionDetail }>("GET", `/sessions/${gedeeld}`);
    expect(detail.body.session.kudosCount).toBe(1);
    expect(detail.body.session.kudos).toMatchObject([{ handle: "kees" }]);
    expect(detail.body.session.comments).toMatchObject([{ body: "Sterk gedaan!", user: { handle: "kees" } }]);
    expect(detail.body.session.items[0]).toMatchObject({ name: "Back Squat", sets: [{ reps: 3, weightKg: 100 }] });

    const profile = await kees.call<UserProfile>("GET", "/users/piet");
    expect(profile.body).toMatchObject({ isFollowing: true, followers: 1, sessionCount: 1 });

    const friends = await piet.call("GET", "/friends");
    expect(friends.body.followers).toMatchObject([{ handle: "kees", isFollowing: false }]);

    // Piet mag de reactie onder zijn eigen training weghalen.
    expect((await piet.call("DELETE", `/comments/${comment.body.comment.id}`)).status).toBe(200);

    await kees.call("DELETE", `/users/${piet.id}/follow`);
    expect((await kees.call("GET", "/feed")).body.sessions).toHaveLength(0);
  });
});

describe("coach", () => {
  const profile = { goal: "general", level: "intermediate", daysPerWeek: 3, minutes: 30, equipment: ["bar"] };
  type Call = ReturnType<typeof client>;

  const workoutsOf = async (call: Call) => (await call<{ workouts: Workout[] }>("GET", "/programs")).body.workouts;
  const exercisesOf = (w: Workout) => w.blocks.flatMap((b) => b.items.map((i) => i.exerciseId));

  /** Logt een Coach-training precies zoals hij is voorgeschreven. */
  async function logDay(call: Call, workout: Workout, day: string) {
    const sets: LoggedSet[] = workout.blocks.flatMap((b) =>
      b.items.flatMap((item, position) =>
        item.sets.map((set, setIndex) => ({ exerciseId: item.exerciseId, blockType: b.type, position, setIndex, ...set })),
      ),
    );
    const id = crypto.randomUUID();
    const res = await call("PUT", `/sessions/${id}`, session(day, sets, { name: workout.name, workoutId: workout.id }));
    expect(res.status).toBe(201);
    return id;
  }

  const stateOf = async (planId: string) =>
    JSON.parse(
      (await env.DB.prepare(`SELECT state FROM coach_plans WHERE id = ?`).bind(planId).first<{ state: string }>())!.state,
    ) as CoachState;

  it("bouwt een programma uit de intake en past een dag aan", async () => {
    const { call } = await register("coachstart");
    expect((await call("GET", "/coach")).body.plan).toBeNull();
    expect((await call("POST", "/coach", { ...profile, daysPerWeek: 9 })).status).toBe(400);
    expect((await call("POST", "/coach", { ...profile, equipment: ["kettlebell"] })).status).toBe(400);

    const made = await call<{ plan: CoachPlan }>("POST", "/coach", profile);
    expect(made.status).toBe(201);
    const plan = made.body.plan;
    expect(plan).toMatchObject({ status: "active", week: 1, weeks: 8, sessionsDone: 0 });
    expect(plan.days).toHaveLength(3);

    // De trainingen zijn gewone trainingen in een eigen programma.
    const list = await call<{ programs: { id: string; name: string }[]; workouts: Workout[] }>("GET", "/programs");
    expect(list.body.programs[0]).toMatchObject({ id: plan.programId, name: "Coach · Allround fit" });
    expect(list.body.workouts.map((w) => w.id).sort()).toEqual(plan.days.map((d) => d.workoutId).sort());
    const before = list.body.workouts.find((w) => w.id === plan.days[0].workoutId)!;
    expect(before.blocks.map((b) => b.type)).toEqual(["warmup", "skill", "strength", "finisher"]);

    // Korter: minder tijd. Wisselen: die oefening komt niet meer voor.
    const korter = await call<{ plan: CoachPlan }>("POST", `/coach/days/${plan.days[0].id}/adapt`, { shorter: true });
    expect(korter.body.plan.days[0].minutes).toBeLessThan(plan.days[0].minutes);
    expect(korter.body.plan.days[0].options.shorter).toBe(true);
    const swap = before.blocks.find((b) => b.type === "strength")!.items[0].exerciseId;
    const gewisseld = await call<{ plan: CoachPlan }>("POST", `/coach/days/${plan.days[0].id}/adapt`, { swap });
    expect(gewisseld.body.plan.days[0].options.avoid).toEqual([swap]);
    const after = (await workoutsOf(call)).find((w) => w.id === plan.days[0].workoutId)!;
    expect(exercisesOf(after)).not.toContain(swap);

    // Zonder materiaal: geen oefeningen aan de stang.
    await call("POST", `/coach/days/${plan.days[0].id}/adapt`, { reset: true, noEquipment: true });
    const zonder = (await workoutsOf(call)).find((w) => w.id === plan.days[0].workoutId)!;
    expect(exercisesOf(zonder).some((e) => e.includes("pull-up") || e.includes("chin-up"))).toBe(false);

    // Een weggegooide training komt terug zolang de dag open staat.
    expect((await call("DELETE", `/workouts/${plan.days[1].workoutId}`)).status).toBe(200);
    await call("GET", "/coach");
    expect((await workoutsOf(call)).map((w) => w.id)).toContain(plan.days[1].workoutId);

    const ander = await register("coachgluurder");
    expect((await ander.call("POST", `/coach/days/${plan.days[0].id}/adapt`, { shorter: true })).status).toBe(404);
  });

  it("leert van feedback en schuift door naar de volgende week", async () => {
    const { call } = await register("coachweek");
    const plan = (await call<{ plan: CoachPlan }>("POST", "/coach", profile)).body.plan;
    const start = await stateOf(plan.id);
    const workouts = await workoutsOf(call);
    const [een, twee] = plan.days;

    expect((await call("POST", `/coach/days/${een.id}/rating`, { rating: "easy" })).status).toBe(400);
    const sessie = await logDay(call, workouts.find((w) => w.id === een.workoutId)!, "2026-12-01");
    let nu = (await call<{ plan: CoachPlan }>("GET", "/coach")).body.plan;
    expect(nu.days[0].sessionId).toBe(sessie);
    expect(nu.sessionsDone).toBe(1);
    expect((await call("POST", `/coach/days/${een.id}/adapt`, { shorter: true })).status).toBe(400);
    expect((await call("POST", `/coach/days/${een.id}/rating`, { rating: "zwaar" })).status).toBe(400);
    nu = (await call<{ plan: CoachPlan }>("POST", `/coach/days/${een.id}/rating`, { rating: "easy" })).body.plan;
    expect(nu.days[0].rating).toBe("easy");

    // Een verwijderde sessie zet de dag weer open.
    const weg = await logDay(call, workouts.find((w) => w.id === twee.workoutId)!, "2026-12-03");
    expect((await call("DELETE", `/sessions/${weg}`)).status).toBe(200);
    nu = (await call<{ plan: CoachPlan }>("GET", "/coach")).body.plan;
    expect(nu.days[1].sessionId).toBeNull();
    expect(nu.sessionsDone).toBe(1);

    expect((await call("POST", "/coach/next", { week: 2 })).status).toBe(409);
    const volgende = await call<{ plan: CoachPlan }>("POST", "/coach/next", { week: 1 });
    expect(volgende.body.plan.week).toBe(2);
    expect(volgende.body.plan.days).toHaveLength(3);
    expect(volgende.body.plan.days.every((d) => !d.sessionId)).toBe(true);
    // Twee keer tikken slaat geen week over.
    expect((await call("POST", "/coach/next", { week: 1 })).status).toBe(409);

    // Oude trainingen zijn weg, de sessie staat nog in het logboek.
    const ids = (await workoutsOf(call)).map((w) => w.id);
    expect(ids.sort()).toEqual(volgende.body.plan.days.map((d) => d.workoutId).sort());
    expect((await call("GET", `/sessions/${sessie}`)).status).toBe(200);

    // "Te licht" met alles gehaald: de Coach is omhoog gegaan.
    const verder = await stateOf(plan.id);
    const omhoog = (["push", "pull", "legs", "hinge", "core"] as const).filter(
      (p) => verder.levels[p].ex > start.levels[p].ex || verder.levels[p].step > start.levels[p].step,
    );
    expect(omhoog.length).toBeGreaterThan(0);
    expect(verder.engine).toBeGreaterThan(start.engine);
  });

  it("past instellingen aan, rondt af na acht weken en stopt", async () => {
    const { call } = await register("coacheind");
    let plan = (await call<{ plan: CoachPlan }>("POST", "/coach", profile)).body.plan;
    const eerste = (await workoutsOf(call)).find((w) => w.id === plan.days[0].workoutId)!;
    await logDay(call, eerste, "2026-12-01");

    // Meer dagen en langer: de gedane dag blijft, de rest wordt opnieuw gemaakt.
    plan = (await call<{ plan: CoachPlan }>("PATCH", "/coach", { daysPerWeek: 4, minutes: 45, equipment: [] })).body.plan;
    expect(plan.profile).toMatchObject({ daysPerWeek: 4, minutes: 45, equipment: [], level: "intermediate" });
    expect(plan.days).toHaveLength(4);
    expect(plan.days[0].sessionId).not.toBeNull();
    expect(plan.days[1].minutes).toBeGreaterThan(30);
    expect(await workoutsOf(call)).toHaveLength(4);
    plan = (await call<{ plan: CoachPlan }>("PATCH", "/coach", { daysPerWeek: 2 })).body.plan;
    expect(plan.days).toHaveLength(2);
    expect(await workoutsOf(call)).toHaveLength(2);
    expect((await call("PATCH", "/coach", { minutes: 17 })).status).toBe(400);

    for (let week = 1; week <= 7; week++) {
      plan = (await call<{ plan: CoachPlan }>("POST", "/coach/next", { week })).body.plan;
      expect(plan).toMatchObject({ status: "active", week: week + 1 });
    }
    expect(plan.days.every((d) => d.test)).toBe(true);
    plan = (await call<{ plan: CoachPlan }>("POST", "/coach/next", { week: 8 })).body.plan;
    expect(plan).toMatchObject({ status: "done", days: [] });
    expect((await call<{ programs: unknown[] }>("GET", "/programs")).body.programs).toHaveLength(0);
    expect((await call("POST", "/coach/next", { week: 8 })).status).toBe(404);

    // Een vervolg neemt de stand over.
    const stand = await stateOf(plan.id);
    const vervolg = (await call<{ plan: CoachPlan }>("POST", "/coach", { ...profile, level: "beginner", carry: true })).body.plan;
    expect(vervolg).toMatchObject({ status: "active", week: 1 });
    expect(await stateOf(vervolg.id)).toEqual(stand);

    // Een tweede start vervangt het lopende programma.
    const nieuw = (await call<{ plan: CoachPlan }>("POST", "/coach", profile)).body.plan;
    expect((await call<{ programs: { id: string }[] }>("GET", "/programs")).body.programs.map((p) => p.id)).toEqual([
      nieuw.programId,
    ]);

    // Het programma weggooien bij Programma's stopt de Coach ook.
    expect((await call("DELETE", `/programs/${nieuw.programId}`)).status).toBe(200);
    expect((await call("GET", "/coach")).body.plan).toBeNull();

    await call("POST", "/coach", profile);
    expect((await call("DELETE", "/coach")).status).toBe(200);
    expect((await call("GET", "/coach")).body.plan).toBeNull();
    expect((await call<{ workouts: unknown[] }>("GET", "/programs")).body.workouts).toHaveLength(0);
    expect((await call("DELETE", "/coach")).status).toBe(404);
  });
});
