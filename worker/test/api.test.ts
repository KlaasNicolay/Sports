import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ExerciseStats,
  ExerciseStatRow,
  LoggedSet,
  SessionDetail,
  SessionInput,
  SessionSummary,
  UserProfile,
  Workout,
} from "../../shared/types";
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
