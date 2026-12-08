import { describe, expect, it } from "vitest";
import { BUILTIN_EXERCISES } from "../../worker/src/db/exercises";
import {
  COACH_WEEKS,
  DEFAULT_TEMPLATES,
  ENGINE,
  LADDERS,
  LIFTS,
  SKILLS,
  advance,
  blocksFor,
  buildDay,
  buildWeek,
  coachExerciseGroups,
  defaultProfile,
  focusOfWeek,
  initialState,
  kindsOf,
  moveLevel,
  normalizeProfile,
  sessionMinutes,
  type BuiltDay,
  type CoachState,
  type DayResult,
} from "../coach";
import {
  COACH_GOALS,
  COACH_LEVELS,
  COACH_SKILLS,
  type CoachEquipment,
  type CoachKind,
  type CoachProfile,
  type CoachRating,
  type CoachSlot,
  type CoachTemplates,
} from "../types";

const catalog = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
const EQUIPMENT: CoachEquipment[][] = [[], ["bar"], ["barbell"], ["bar", "barbell"]];
const BAR_ONLY = new Set(LADDERS.pull[0].rungs.map((r) => r.ex));

const week = (...kinds: CoachKind[]): CoachSlot[] => kinds.map((kind, weekday) => ({ weekday, kind }));
const RHYTHMS = (heavy: CoachKind): CoachSlot[][] => [
  week(heavy, "mobility", "bodyweight", heavy, "conditioning"),
  week(heavy),
  week(heavy, "bodyweight", heavy, "bodyweight"),
  week(heavy, "mobility", heavy, "conditioning", "bodyweight", heavy),
  week("conditioning", "mobility"),
];
const TEMPLATES: CoachTemplates[] = [
  DEFAULT_TEMPLATES,
  { strength: { strength: 10 }, mobility: { mobility: 10 }, conditioning: { conditioning: 10 } },
  {
    strength: { warmup: 10, skill: 30, strength: 60, finisher: 15 },
    mobility: { warmup: 5, mobility: 45, conditioning: 15 },
    conditioning: { warmup: 10, conditioning: 45, mobility: 10 },
  },
];

function profiles(): CoachProfile[] {
  const out: CoachProfile[] = [];
  for (const goal of COACH_GOALS)
    for (const level of COACH_LEVELS)
      for (const equipment of EQUIPMENT)
        for (const rhythm of RHYTHMS(equipment.includes("barbell") ? "barbell" : "bodyweight"))
          for (const templates of TEMPLATES)
            for (const skill of COACH_SKILLS)
              out.push({ ...defaultProfile(equipment), goal, level, rhythm, templates, skill });
  return out;
}

/** Drie keer kracht, twee keer korter: het ritme uit de intake, met een pull-up-bar. */
const base: CoachProfile = { ...defaultProfile(["bar"]), level: "intermediate" };
const lifter: CoachProfile = { ...defaultProfile(["bar", "barbell"]), level: "intermediate", goal: "strength" };

const itemsOf = (day: BuiltDay) => day.blocks.flatMap((b) => b.items);
const idsOf = (day: BuiltDay) => itemsOf(day).map((i) => i.exerciseId);
const block = (day: BuiltDay, type: string) => day.blocks.find((b) => b.type === type);

/** Doet alsof je een dag precies volgens plan hebt gelogd. */
function asPlanned(day: BuiltDay, rating: CoachRating | null, factor = 1): DayResult {
  return {
    meta: day.meta,
    rating,
    logged: day.blocks.flatMap((b) =>
      b.items.flatMap((it) =>
        it.sets.map((s) => ({
          exerciseId: it.exerciseId,
          reps: s.reps == null ? null : Math.floor(s.reps * factor),
          timeSec: s.timeSec == null ? null : Math.floor(s.timeSec * factor),
          weightKg: s.weightKg ?? (it.exerciseId.startsWith("bb-") ? 60 : null),
        })),
      ),
    ),
  };
}

describe("ladders", () => {
  it("gebruiken alleen bestaande oefeningen met de juiste meting", () => {
    const rungs = [
      ...Object.values(LADDERS).flatMap((ladders) => ladders.flatMap((l) => l.rungs)),
      ...Object.values(SKILLS).flatMap((s) => s.ladder.rungs),
      ...ENGINE,
    ];
    for (const rung of rungs) {
      const exercise = catalog.get(rung.ex);
      expect(exercise, rung.ex).toBeDefined();
      expect(exercise!.measure, rung.ex).toBe(rung.unit === "sec" ? "time" : "reps");
      expect([...rung.steps].sort((a, b) => a - b), rung.ex).toEqual(rung.steps);
    }
    for (const ex of Object.values(LIFTS).flat()) expect(catalog.get(ex)?.measure, ex).toBe("weight_reps");
    // Alles waar de Coach uit kiest bestaat, en staat maar in één groep.
    const all = coachExerciseGroups().flatMap((g) => g.ids);
    for (const id of all) expect(catalog.has(id), id).toBe(true);
    expect(new Set(all).size).toBe(all.length);
  });

  it("schuiven over treden heen en blijven aan de uiteinden staan", () => {
    expect(moveLevel("push", { ex: "bw-push-up", step: 5 }, 1)).toEqual({ ex: "bw-diamond-push-up", step: 0 });
    expect(moveLevel("push", { ex: "bw-push-up", step: 0 }, -1)).toEqual({ ex: "bw-knee-push-up", step: 3 });
    expect(moveLevel("push", { ex: "bw-incline-push-up", step: 0 }, -3)).toEqual({ ex: "bw-incline-push-up", step: 0 });
    expect(moveLevel("push", { ex: "gy-strict-hspu", step: 4 }, 9)).toEqual({ ex: "gy-strict-hspu", step: 5 });
  });
});

describe("een week samenstellen", () => {
  it("geeft voor elk profiel en elke week geldige trainingen", () => {
    for (const profile of profiles()) {
      const state = initialState(profile, { "bb-back-squat": 100 });
      for (let w = 1; w <= COACH_WEEKS; w++) {
        const days = buildWeek(profile, state, w);
        expect(days).toHaveLength(profile.rhythm.length);
        days.forEach((day, i) => {
          const label = `${JSON.stringify(profile)} week ${w} ${day.name}`;
          const kind = profile.rhythm[i].kind;
          const items = itemsOf(day);
          expect(day.kind, label).toBe(kind);
          expect(items.length, label).toBeGreaterThanOrEqual(1);
          // Geen oefening twee keer in dezelfde training.
          expect(new Set(items.map((it) => it.exerciseId)).size, label).toBe(items.length);
          for (const it of items) {
            const exercise = catalog.get(it.exerciseId);
            expect(exercise, `${label} ${it.exerciseId}`).toBeDefined();
            expect(it.sets.length, label).toBeGreaterThanOrEqual(1);
            for (const s of it.sets) {
              if (exercise!.measure === "time") expect(s.timeSec, label).toBeGreaterThan(0);
              else expect(s.reps, label).toBeGreaterThan(0);
            }
            // De barbell komt alleen op een barbell-dag.
            if (exercise!.category === "barbell") expect(kind, label).toBe("barbell");
            // Zonder pull-up-bar geen oefeningen aan de bar.
            if (!profile.equipment.includes("bar")) expect(BAR_ONLY.has(it.exerciseId), label).toBe(false);
          }
          // De blokken volgen de ingestelde tijdblokken, in volgorde en met hun minuten.
          const planned = blocksFor(profile, kind);
          expect(day.blocks.length, label).toBeGreaterThanOrEqual(1);
          let at = -1;
          for (const b of day.blocks) {
            const index = planned.findIndex((p) => p.type === b.type);
            expect(index, `${label} ${b.type}`).toBeGreaterThan(at);
            expect(b.minutes, `${label} ${b.type}`).toBe(planned[index].minutes);
            at = index;
          }
          expect(day.meta.minutes, label).toBeLessThanOrEqual(sessionMinutes(profile, kind));
          expect(day.meta.blocks, label).toEqual(day.blocks.map((b) => ({ type: b.type, minutes: b.minutes })));
          // Het krachtblok past in zijn tijd (105 s per set, 180 s met de barbell).
          const strength = block(day, "strength");
          if (strength && w < COACH_WEEKS) {
            const seconds = strength.items.reduce(
              (sum, it) => sum + it.sets.length * (catalog.get(it.exerciseId)!.category === "barbell" ? 180 : 105),
              0,
            );
            expect(seconds, label).toBeLessThanOrEqual(strength.minutes! * 60);
          }
        });
      }
    }
  });

  it("vult het weekritme: kracht met skill, en kortere dagen voor mobiliteit en conditie", () => {
    const profile: CoachProfile = { ...lifter, skill: "handstand" };
    const days = buildWeek(profile, initialState(profile), 1);
    expect(days.map((d) => d.name)).toEqual([
      "Week 1 · Kracht · Barbell 1",
      "Week 1 · Mobiliteit",
      "Week 1 · Kracht · Bodyweight",
      "Week 1 · Kracht · Barbell 2",
      "Week 1 · Conditie",
    ]);
    const [monday, tuesday, wednesday, , saturday] = days;
    expect(monday.blocks.map((b) => [b.type, b.minutes])).toEqual([["warmup", 5], ["skill", 15], ["strength", 25]]);
    expect(monday.meta.minutes).toBe(45);
    expect(tuesday.blocks.map((b) => [b.type, b.minutes])).toEqual([["warmup", 5], ["mobility", 20]]);
    expect(saturday.blocks.map((b) => [b.type, b.minutes])).toEqual([["warmup", 5], ["conditioning", 20]]);
    // Barbell op de barbell-dag, lichaamsgewicht op de andere.
    const categories = (day: BuiltDay) => block(day, "strength")!.items.map((it) => catalog.get(it.exerciseId)!.category);
    expect(categories(monday)).toContain("barbell");
    expect(categories(wednesday)).not.toContain("barbell");
    // Het skillblok werkt aan de handstand, met een voorbereiding voor de polsen.
    const skill = block(monday, "skill")!.items.map((it) => it.exerciseId);
    expect(skill[0]).toBe("mo-wrist-warm-up");
    expect(skill.some((ex) => SKILLS.handstand.ladder.rungs.some((r) => r.ex === ex))).toBe(true);
    expect(monday.meta.items.find((t) => t.track === "skill")).toMatchObject({ skill: "handstand", ex: "gy-chest-to-wall-handstand" });
  });

  it("maakt van de warming-up een flow van animal movements en yoga-achtige bewegingen", () => {
    const groups = coachExerciseGroups();
    const flow = new Set(groups.find((g) => g.label === "Warming-up")!.ids);
    const animal = new Set(["bw-bear-crawl", "mo-crab-walk", "mo-ape-walk", "mo-frog-jump", "mo-duck-walk", "mo-thoracic-bridge", "mo-lizard-crawl"]);
    const seen = new Set<string>();
    for (let w = 1; w <= COACH_WEEKS; w++) {
      for (const day of buildWeek(base, initialState(base), w)) {
        const warmup = block(day, "warmup")!;
        expect(warmup.minutes).toBe(5);
        expect(warmup.note).toContain("Flow");
        expect(warmup.items).toHaveLength(5);
        const ids = warmup.items.map((it) => it.exerciseId);
        for (const it of warmup.items) {
          expect(flow.has(it.exerciseId), it.exerciseId).toBe(true);
          expect(it.sets).toEqual([{ timeSec: 45 }]);
          seen.add(it.exerciseId);
        }
        expect(ids.filter((ex) => animal.has(ex)).length).toBeGreaterThanOrEqual(2);
        expect(ids.filter((ex) => !animal.has(ex)).length).toBeGreaterThanOrEqual(2);
      }
    }
    // Door de weken heen komt er veel voorbij, niet steeds hetzelfde rijtje.
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it("wisselt boven- en onderlichaam af vanaf vier krachtsessies", () => {
    expect(focusOfWeek(kindsOf(base.rhythm))).toEqual(["full", "full", "full", "full", "conditioning"]);
    expect(focusOfWeek(["barbell", "mobility", "bodyweight", "barbell", "bodyweight"])).toEqual([
      "upper", "full", "lower", "upper", "lower",
    ]);
  });

  it("zet barbell-oefeningen voorop met een gewicht uit je logboek", () => {
    const state = initialState(lifter, { "bb-back-squat": 100 });
    const days = buildWeek(lifter, state, 1);
    const first = block(days[0], "strength")!;
    expect(first.items[0].exerciseId).toBe("bb-back-squat");
    // 95 kg geschat, 5 herhalingen op 85%: 67,5 kg.
    expect(first.items[0].sets).toEqual([1, 2, 3].map(() => ({ reps: 5, weightKg: 67.5 })));
    // De tweede barbell-dag vult aan: heupen en trekken. Zonder geschiedenis kies je zelf een gewicht.
    const second = block(days[3], "strength")!;
    expect(second.items.slice(0, 2).map((it) => it.exerciseId)).toEqual(["bb-deadlift", "bb-barbell-row"]);
    expect(second.items[0].sets[0]).toEqual({ reps: 5 });
    expect(second.items[0].note).toContain("Kies een gewicht");
    // De week erna wisselen de varianten.
    expect(block(buildWeek(lifter, state, 2)[0], "strength")!.items[0].exerciseId).toBe("bb-front-squat");
  });

  it("maakt de herstelweek lichter en de testweek een test", () => {
    const state = initialState(base);
    const sets = (w: number) => itemsOf(buildWeek(base, state, w)[0]).reduce((n, it) => n + it.sets.length, 0);
    expect(sets(4)).toBeLessThan(sets(3));
    const test = buildWeek(base, state, COACH_WEEKS)[0];
    expect(test.meta.test).toBe(true);
    const main = block(test, "strength")!.items[0];
    expect(main.sets).toHaveLength(1);
    expect(main.note).toContain("Test");
  });

  it("leest een plan van vóór het weekritme", () => {
    const old = normalizeProfile({ goal: "general", level: "beginner", daysPerWeek: 4, minutes: 45, equipment: ["bar", "barbell"] });
    expect(old.rhythm).toEqual([
      { weekday: 0, kind: "barbell" },
      { weekday: 1, kind: "barbell" },
      { weekday: 3, kind: "conditioning" },
      { weekday: 4, kind: "barbell" },
    ]);
    expect(old.templates.strength).toEqual({ warmup: 5, skill: 10, strength: 20, finisher: 10 });
    expect(old).toMatchObject({ skill: "auto", focus: [], favorites: [], excluded: [] });
    expect(buildWeek(old, initialState(old), 2)).toHaveLength(4);
    // Een nieuw profiel blijft zoals het is.
    expect(normalizeProfile(base)).toEqual(base);
  });
});

describe("voorkeuren", () => {
  it("slaat uitgesloten oefeningen altijd over", () => {
    const excluded = ["bw-push-up", "bb-back-squat", "bw-burpee", "bw-bear-crawl", "mo-cat-cow", "gy-chest-to-wall-handstand"];
    const profile: CoachProfile = { ...lifter, skill: "handstand", excluded };
    let state = initialState(profile);
    for (let w = 1; w <= COACH_WEEKS; w++) {
      const days = buildWeek(profile, state, w);
      for (const day of days) for (const ex of excluded) expect(idsOf(day), `${day.name} ${ex}`).not.toContain(ex);
      state = advance(state, days.map((d) => asPlanned(d, "good")));
    }
  });

  it("kiest favorieten waar dat kan", () => {
    const favorites = ["bb-front-squat", "mo-frog-jump", "bw-knee-push-up", "bw-mountain-climber"];
    const profile: CoachProfile = { ...lifter, favorites };
    const days = buildWeek(profile, initialState(profile), 1);
    // De favoriete barbell-variant in plaats van de standaard.
    expect(block(days[0], "strength")!.items[0].exerciseId).toBe("bb-front-squat");
    // De favoriete beweging zit in elke warming-up.
    for (const day of days) expect(block(day, "warmup")!.items.map((it) => it.exerciseId)).toContain("mo-frog-jump");
    // Een favoriet vlak onder je niveau gaat voor de oefening op je niveau.
    expect(idsOf(days[2])).toContain("bw-knee-push-up");
    expect(idsOf(days[2])).not.toContain("bw-push-up");
    expect(idsOf(days[4])).toContain("bw-mountain-climber");
  });

  it("geeft extra aandacht meer sets", () => {
    const sets = (profile: CoachProfile, ex: string) =>
      itemsOf(buildWeek(profile, initialState(profile), 1)[0]).find((it) => it.exerciseId === ex)!.sets.length;
    const plain = sets(base, "bw-push-up");
    expect(sets({ ...base, focus: ["push"] }, "bw-push-up")).toBe(plain + 1);
    // Met weinig tijd gaat het patroon met extra aandacht voor.
    const short: CoachProfile = { ...base, templates: { ...base.templates, strength: { strength: 10 } }, focus: ["core"] };
    const tracks = buildWeek(short, initialState(short), 1)[0].meta.items.map((t) => t.track);
    expect(tracks).toContain("core");
  });
});

describe("sessie aanpassen", () => {
  const profile: CoachProfile = { ...lifter, templates: { ...lifter.templates, strength: { warmup: 5, skill: 15, strength: 25, finisher: 10 } } };
  const input = { profile, state: initialState(profile), week: 2, dayIndex: 0, weekKinds: kindsOf(profile.rhythm) };

  it("maakt een training korter", () => {
    const normal = buildDay(input);
    const shorter = buildDay({ ...input, options: { shorter: true } });
    expect(normal.meta.minutes).toBe(55);
    expect(shorter.blocks.map((b) => [b.type, b.minutes])).toEqual([["warmup", 5], ["skill", 10], ["strength", 15]]);
    expect(shorter.meta.minutes).toBe(30);
    expect(itemsOf(shorter).length).toBeLessThan(itemsOf(normal).length);
  });

  it("laat materiaal weg", () => {
    const day = buildDay({ ...input, options: { noEquipment: true } });
    for (const it of itemsOf(day)) {
      expect(catalog.get(it.exerciseId)!.category).not.toBe("barbell");
      expect(BAR_ONLY.has(it.exerciseId)).toBe(false);
    }
  });

  it("wisselt een oefening voor een alternatief", () => {
    for (let dayIndex = 0; dayIndex < profile.rhythm.length; dayIndex++) {
      const normal = buildDay({ ...input, dayIndex });
      for (const original of itemsOf(normal)) {
        const swapped = buildDay({ ...input, dayIndex, options: { avoid: [original.exerciseId] } });
        expect(idsOf(swapped), original.exerciseId).not.toContain(original.exerciseId);
        expect(idsOf(swapped).length, original.exerciseId).toBeGreaterThanOrEqual(idsOf(normal).length - 1);
      }
    }
  });
});

describe("leren van een week", () => {
  const profile: CoachProfile = { ...base, skill: "handstand" };
  const state = initialState(profile);
  const days = buildWeek(profile, state, 2);

  it("gaat vooruit als het goed ging en alles gehaald is", () => {
    const next = advance(state, days.map((d) => asPlanned(d, "good")));
    expect(next.levels.push).toEqual(moveLevel("push", state.levels.push, 1));
    expect(next.levels.legs).toEqual(moveLevel("legs", state.levels.legs, 1));
    expect(next.engine).toBe(state.engine + 1);
    // Ook de skill klimt: van 15 naar 20 seconden tegen de muur.
    expect(next.skills?.handstand).toEqual({ ex: "gy-chest-to-wall-handstand", step: 1 });
    const later = buildWeek(profile, next, 3)[0].meta.items.find((t) => t.track === "skill")!;
    expect(later).toMatchObject({ ex: "gy-chest-to-wall-handstand", target: 20 });
  });

  it("blijft staan als de sets niet gehaald zijn", () => {
    const next = advance(state, days.map((d) => asPlanned(d, "good", 0.5)));
    expect(next.levels).toEqual(state.levels);
    expect(next.engine).toBe(state.engine);
    expect(next.skills?.handstand).toEqual({ ex: "gy-chest-to-wall-handstand", step: 0 });
  });

  it("gaat sneller vooruit bij te licht en terug bij te zwaar", () => {
    const easy = advance(state, days.map((d) => asPlanned(d, "easy")));
    expect(easy.levels.push).toEqual(moveLevel("push", state.levels.push, 2));
    const hard = advance(state, days.map((d, i) => asPlanned(d, i === 0 ? "hard" : "good")));
    expect(new Set(days[0].meta.items.map((t) => t.track)).has("push")).toBe(true);
    expect(hard.levels.push).toEqual(moveLevel("push", state.levels.push, -1));
  });

  it("laat oefeningen die je niet deed buiten beschouwing", () => {
    const next = advance(state, days.map((d) => ({ meta: d.meta, rating: "easy" as const, logged: [] })));
    expect(next).toEqual(state);
  });

  it("stelt barbell-gewichten bij op wat je tilde", () => {
    const start: CoachState = initialState(lifter);
    expect(start.lifts).toEqual({});
    const next = advance(start, buildWeek(lifter, start, 1).map((d) => asPlanned(d, "good")));
    // 60 kg × 5 gelogd: geschat 70 kg, plus 2,5% omdat het goed ging.
    expect(next.lifts["bb-back-squat"]).toBeCloseTo(71.8, 1);
    // Twee weken later staat de back squat weer op het programma, nu met een gewicht.
    const later = block(buildWeek(lifter, next, 3)[0], "strength")!.items[0];
    expect(later.exerciseId).toBe("bb-back-squat");
    expect(later.sets[0].weightKg).toBeGreaterThan(40);
  });
});
