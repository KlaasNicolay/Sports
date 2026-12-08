import { describe, expect, it } from "vitest";
import { BUILTIN_EXERCISES } from "../../worker/src/db/exercises";
import {
  COACH_WEEKS,
  ENGINE,
  LADDERS,
  LIFTS,
  advance,
  buildDay,
  buildWeek,
  initialState,
  moveLevel,
  splitFor,
  type BuiltDay,
  type CoachState,
  type DayResult,
} from "../coach";
import {
  COACH_DAYS,
  COACH_GOALS,
  COACH_LEVELS,
  COACH_MINUTES,
  type CoachEquipment,
  type CoachProfile,
  type CoachRating,
} from "../types";

const catalog = new Map(BUILTIN_EXERCISES.map((e) => [e.id, e]));
const EQUIPMENT: CoachEquipment[][] = [[], ["bar"], ["barbell"], ["bar", "barbell"]];

function profiles(): CoachProfile[] {
  const out: CoachProfile[] = [];
  for (const goal of COACH_GOALS)
    for (const level of COACH_LEVELS)
      for (const daysPerWeek of COACH_DAYS)
        for (const minutes of COACH_MINUTES)
          for (const equipment of EQUIPMENT) out.push({ goal, level, daysPerWeek, minutes, equipment });
  return out;
}

const base: CoachProfile = { goal: "general", level: "intermediate", daysPerWeek: 3, minutes: 30, equipment: ["bar"] };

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
      ...ENGINE,
    ];
    for (const rung of rungs) {
      const exercise = catalog.get(rung.ex);
      expect(exercise, rung.ex).toBeDefined();
      expect(exercise!.measure, rung.ex).toBe(rung.unit === "sec" ? "time" : "reps");
      expect([...rung.steps].sort((a, b) => a - b), rung.ex).toEqual(rung.steps);
    }
    for (const ex of Object.values(LIFTS).flat()) expect(catalog.get(ex)?.measure, ex).toBe("weight_reps");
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
      for (let week = 1; week <= COACH_WEEKS; week++) {
        const days = buildWeek(profile, state, week);
        expect(days).toHaveLength(profile.daysPerWeek);
        for (const day of days) {
          const label = `${JSON.stringify(profile)} week ${week} ${day.name}`;
          const items = day.blocks.flatMap((b) => b.items);
          expect(items.length, label).toBeGreaterThanOrEqual(4);
          // Geen oefening twee keer in dezelfde training.
          expect(new Set(items.map((i) => i.exerciseId)).size, label).toBe(items.length);
          for (const it of items) {
            const exercise = catalog.get(it.exerciseId);
            expect(exercise, `${label} ${it.exerciseId}`).toBeDefined();
            expect(it.sets.length, label).toBeGreaterThanOrEqual(1);
            for (const s of it.sets) {
              if (exercise!.measure === "time") expect(s.timeSec, label).toBeGreaterThan(0);
              else expect(s.reps, label).toBeGreaterThan(0);
            }
            if (exercise!.category === "barbell") expect(profile.equipment, label).toContain("barbell");
          }
          // Zonder pull-up-bar geen oefeningen aan de bar.
          if (!profile.equipment.includes("bar")) {
            const barOnly = new Set(LADDERS.pull[0].rungs.map((r) => r.ex));
            expect(items.filter((i) => barOnly.has(i.exerciseId)), label).toEqual([]);
          }
          expect(day.blocks[0].type, label).toBe("warmup");
          // De schatting blijft in de buurt van de gekozen duur.
          expect(day.meta.minutes, label).toBeLessThanOrEqual(profile.minutes + 15);
          expect(day.meta.minutes, label).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it("zet barbell-oefeningen voorop met een gewicht uit je logboek", () => {
    const profile: CoachProfile = { ...base, goal: "strength", equipment: ["bar", "barbell"] };
    const state = initialState(profile, { "bb-back-squat": 100 });
    const [day] = buildWeek(profile, state, 1);
    const strength = day.blocks.find((b) => b.type === "strength")!;
    expect(strength.items[0].exerciseId).toBe("bb-back-squat");
    // 95 kg geschat, 5 herhalingen op 85%: 67,5 kg.
    expect(strength.items[0].sets).toEqual([1, 2, 3].map(() => ({ reps: 5, weightKg: 67.5 })));
    // Voor een oefening zonder geschiedenis kies je zelf een gewicht.
    const second = buildWeek(profile, state, 1)[1].blocks.find((b) => b.type === "strength")!;
    expect(second.items[0].exerciseId).toBe("bb-deadlift");
    expect(second.items[0].sets[0]).toEqual({ reps: 5 });
    expect(second.items[0].note).toContain("Kies een gewicht");
  });

  it("maakt de herstelweek lichter en de testweek een test", () => {
    const state = initialState(base);
    const sets = (week: number) =>
      buildWeek(base, state, week)[0].blocks.reduce((n, b) => n + b.items.reduce((m, i) => m + i.sets.length, 0), 0);
    expect(sets(4)).toBeLessThan(sets(3));
    const test = buildWeek(base, state, COACH_WEEKS)[0];
    expect(test.meta.test).toBe(true);
    const main = test.blocks.find((b) => b.type === "strength")!.items[0];
    expect(main.sets).toHaveLength(1);
    expect(main.note).toContain("Test");
  });
});

describe("sessie aanpassen", () => {
  const state = initialState({ ...base, equipment: ["bar", "barbell"] });
  const input = {
    profile: { ...base, equipment: ["bar", "barbell"] as CoachEquipment[] },
    state,
    week: 2,
    dayIndex: 0,
    weekFocus: splitFor(base),
  };

  it("maakt een training korter", () => {
    const normal = buildDay(input);
    const shorter = buildDay({ ...input, options: { shorter: true } });
    expect(shorter.meta.minutes).toBeLessThan(normal.meta.minutes);
  });

  it("laat materiaal weg", () => {
    const day = buildDay({ ...input, options: { noEquipment: true } });
    const barOnly = new Set(LADDERS.pull[0].rungs.map((r) => r.ex));
    for (const it of day.blocks.flatMap((b) => b.items)) {
      expect(catalog.get(it.exerciseId)!.category).not.toBe("barbell");
      expect(barOnly.has(it.exerciseId)).toBe(false);
    }
  });

  it("wisselt een oefening voor een alternatief", () => {
    const normal = buildDay(input);
    for (const original of normal.blocks.flatMap((b) => b.items)) {
      const swapped = buildDay({ ...input, options: { avoid: [original.exerciseId] } });
      const ids = swapped.blocks.flatMap((b) => b.items.map((i) => i.exerciseId));
      expect(ids, original.exerciseId).not.toContain(original.exerciseId);
      expect(ids.length, original.exerciseId).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("leren van een week", () => {
  const state = initialState(base);
  const week = buildWeek(base, state, 2);

  it("gaat vooruit als het goed ging en alles gehaald is", () => {
    const next = advance(state, week.map((d) => asPlanned(d, "good")));
    expect(next.levels.push).toEqual(moveLevel("push", state.levels.push, 1));
    expect(next.levels.legs).toEqual(moveLevel("legs", state.levels.legs, 1));
    expect(next.engine).toBe(state.engine + 1);
  });

  it("blijft staan als de sets niet gehaald zijn", () => {
    const next = advance(state, week.map((d) => asPlanned(d, "good", 0.5)));
    expect(next.levels).toEqual(state.levels);
    expect(next.engine).toBe(state.engine);
  });

  it("gaat sneller vooruit bij te licht en terug bij te zwaar", () => {
    const easy = advance(state, week.map((d) => asPlanned(d, "easy")));
    expect(easy.levels.push).toEqual(moveLevel("push", state.levels.push, 2));
    const hard = advance(state, week.map((d, i) => asPlanned(d, i === 0 ? "hard" : "good")));
    const hardPatterns = new Set(week[0].meta.items.map((t) => t.track));
    expect(hardPatterns.has("push")).toBe(true);
    expect(hard.levels.push).toEqual(moveLevel("push", state.levels.push, -1));
  });

  it("laat oefeningen die je niet deed buiten beschouwing", () => {
    const next = advance(state, week.map((d) => ({ meta: d.meta, rating: "easy" as const, logged: [] })));
    expect(next).toEqual(state);
  });

  it("stelt barbell-gewichten bij op wat je tilde", () => {
    const profile: CoachProfile = { ...base, goal: "strength", equipment: ["barbell"] };
    const start: CoachState = initialState(profile);
    expect(start.lifts).toEqual({});
    const days = buildWeek(profile, start, 1);
    const next = advance(start, days.map((d) => asPlanned(d, "good")));
    // 60 kg × 5 gelogd: geschat 70 kg, plus 2,5% omdat het goed ging.
    expect(next.lifts["bb-back-squat"]).toBeCloseTo(71.8, 1);
    const later = buildWeek(profile, next, 2)[0].blocks.find((b) => b.type === "strength")!.items[0];
    expect(later.sets[0].weightKg).toBeGreaterThan(40);
  });
});
