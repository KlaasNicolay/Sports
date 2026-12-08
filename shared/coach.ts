// De Coach: vaste regels die een programma van acht weken samenstellen uit
// de blokken van Opbouw en dat elke week bijstellen op je feedback.
//
// Dit bestand rekent alleen; het weet niets van de database of het scherm.
// De Worker (worker/src/routes/coach.ts) bewaart de uitkomst als gewone
// trainingen, zodat ze ook op de Watch verschijnen.

import { e1rm } from "./calc";
import type {
  Block,
  BlockType,
  CoachDayOptions,
  CoachEquipment,
  CoachFocus,
  CoachGoal,
  CoachLevel,
  CoachProfile,
  CoachRating,
  SetValues,
  WorkoutItem,
} from "./types";

export const COACH_WEEKS = 8;

export type Pattern = "push" | "pull" | "legs" | "hinge" | "core";
type Unit = "reps" | "sec";

/** Eén trede op een ladder: een oefening met oplopende doelen. */
interface Rung {
  ex: string;
  steps: number[];
  unit?: Unit;
  /** Oefening per kant (links en rechts). */
  side?: boolean;
}

/** Een ladder van makkelijk naar moeilijk, eventueel alleen met bepaald materiaal. */
interface Ladder {
  needs?: CoachEquipment;
  rungs: Rung[];
  /** Waar je begint: [trede, stap] per niveau. */
  start: Record<CoachLevel, [number, number]>;
}

/** Per bewegingspatroon de ladders; de eerste waarvoor je het materiaal hebt telt. */
export const LADDERS: Record<Pattern, Ladder[]> = {
  push: [
    {
      rungs: [
        { ex: "bw-incline-push-up", steps: [8, 10, 12, 15] },
        { ex: "bw-knee-push-up", steps: [8, 10, 12, 15] },
        { ex: "bw-push-up", steps: [5, 6, 8, 10, 12, 15] },
        { ex: "bw-diamond-push-up", steps: [6, 8, 10, 12] },
        { ex: "bw-decline-push-up", steps: [8, 10, 12, 15] },
        { ex: "bw-pike-push-up", steps: [5, 6, 8, 10, 12] },
        { ex: "bw-archer-push-up", steps: [4, 5, 6, 8], side: true },
        { ex: "gy-strict-hspu", steps: [2, 3, 4, 5, 6, 8] },
      ],
      start: { beginner: [0, 0], intermediate: [2, 2], advanced: [4, 0] },
    },
  ],
  pull: [
    {
      needs: "bar",
      rungs: [
        { ex: "gy-dead-hang", steps: [15, 20, 30, 40], unit: "sec" },
        { ex: "gy-scapular-pull-up", steps: [5, 6, 8, 10] },
        { ex: "gy-negative-pull-up", steps: [3, 4, 5, 6] },
        { ex: "bw-chin-up", steps: [3, 4, 5, 6, 8] },
        { ex: "gy-strict-pull-up", steps: [3, 4, 5, 6, 8, 10] },
        { ex: "gy-chest-to-bar", steps: [4, 5, 6, 8, 10] },
      ],
      start: { beginner: [0, 1], intermediate: [3, 0], advanced: [4, 2] },
    },
    {
      rungs: [
        { ex: "bw-superman", steps: [10, 12, 15] },
        { ex: "bw-prone-y-raise", steps: [8, 10, 12, 15] },
        { ex: "bw-reverse-snow-angel", steps: [8, 10, 12, 15] },
      ],
      start: { beginner: [0, 0], intermediate: [1, 0], advanced: [2, 0] },
    },
  ],
  legs: [
    {
      rungs: [
        { ex: "bw-air-squat", steps: [10, 12, 15, 20] },
        { ex: "bw-split-squat", steps: [8, 10, 12], side: true },
        { ex: "bw-reverse-lunge", steps: [8, 10, 12], side: true },
        { ex: "bw-bulgarian-split-squat", steps: [6, 8, 10, 12], side: true },
        { ex: "bw-cossack-squat", steps: [6, 8, 10, 12], side: true },
        { ex: "gy-pistol-squat", steps: [2, 3, 4, 5, 6, 8], side: true },
      ],
      start: { beginner: [0, 0], intermediate: [2, 0], advanced: [3, 1] },
    },
  ],
  hinge: [
    {
      rungs: [
        { ex: "bw-glute-bridge", steps: [12, 15, 20] },
        { ex: "bw-single-leg-glute-bridge", steps: [8, 10, 12, 15], side: true },
        { ex: "bw-single-leg-rdl", steps: [8, 10, 12, 15], side: true },
      ],
      start: { beginner: [0, 0], intermediate: [1, 0], advanced: [2, 0] },
    },
  ],
  core: [
    {
      rungs: [
        { ex: "bw-plank", steps: [20, 30, 40, 50, 60], unit: "sec" },
        { ex: "bw-crunch", steps: [12, 15, 20] },
        { ex: "bw-sit-up", steps: [10, 12, 15, 20] },
        { ex: "bw-bicycle-crunch", steps: [16, 20, 24, 30] },
        { ex: "bw-leg-raise", steps: [8, 10, 12, 15] },
        { ex: "gy-hollow-hold", steps: [20, 30, 40], unit: "sec" },
        { ex: "bw-v-up", steps: [8, 10, 12, 15] },
      ],
      start: { beginner: [0, 0], intermediate: [2, 1], advanced: [4, 0] },
    },
  ],
};

/** Barbell-oefeningen per patroon; wisselen elkaar af binnen de week. */
export const LIFTS: Record<Exclude<Pattern, "core">, string[]> = {
  legs: ["bb-back-squat", "bb-front-squat"],
  hinge: ["bb-deadlift", "bb-romanian-deadlift"],
  push: ["bb-bench-press", "bb-strict-press"],
  pull: ["bb-barbell-row"],
};

/** Conditie-oefeningen voor de finisher. `from` is het conditieniveau waarop ze meedoen. */
export const ENGINE: (Rung & { from: number })[] = [
  { ex: "bw-jumping-jack", from: 0, steps: [20, 25, 30, 40, 50] },
  { ex: "bw-high-knees", from: 0, steps: [20, 25, 30, 40, 45], unit: "sec" },
  { ex: "bw-mountain-climber", from: 0, steps: [16, 20, 24, 30, 40] },
  { ex: "bw-skater-jump", from: 1, steps: [12, 16, 20, 24, 30] },
  { ex: "bw-jump-squat", from: 2, steps: [8, 10, 12, 15, 20] },
  { ex: "bw-sprawl", from: 2, steps: [6, 8, 10, 12, 15] },
  { ex: "bw-jumping-lunge", from: 3, steps: [10, 12, 16, 20, 24] },
  { ex: "bw-burpee", from: 3, steps: [5, 6, 8, 10, 12, 15] },
  { ex: "bw-tuck-jump", from: 5, steps: [6, 8, 10, 12] },
];
const ENGINE_MAX = 9;
const ENGINE_START: Record<CoachLevel, number> = { beginner: 0, intermediate: 3, advanced: 5 };

type Dose = [ex: string, amount: number, unit?: Unit];

const JACKS: Dose = ["bw-jumping-jack", 30];
const KNEES: Dose = ["bw-high-knees", 30, "sec"];
const ARMS: Dose = ["bw-arm-circle", 30, "sec"];
const INCHWORM: Dose = ["bw-inchworm", 6];
const TAPS: Dose = ["bw-shoulder-tap", 12];
const ROTATION: Dose = ["bw-lunge-rotation", 8];
const SQUATS: Dose = ["bw-air-squat", 12];
const BRIDGE: Dose = ["bw-glute-bridge", 12];

// Meer dan nodig, zodat er genoeg overblijft als een oefening al elders in de training zit.
const WARMUPS: Record<CoachFocus, Dose[]> = {
  upper: [JACKS, ARMS, INCHWORM, TAPS, KNEES, ROTATION],
  lower: [KNEES, ROTATION, SQUATS, BRIDGE, JACKS, INCHWORM, ARMS, TAPS],
  full: [JACKS, INCHWORM, ROTATION, SQUATS, ARMS, KNEES, TAPS],
  conditioning: [JACKS, INCHWORM, ROTATION, SQUATS, ARMS, KNEES, TAPS],
};

/** Houdingen om te oefenen als er op de ladders geen volgende trede meer is. */
const HOLDS: Dose[] = [
  ["gy-hollow-hold", 20, "sec"],
  ["gy-arch-hold", 20, "sec"],
  ["gy-handstand-hold", 15, "sec"],
  ["gy-l-sit", 10, "sec"],
];
/** Deze houdingen vragen al wat kracht; pas vanaf de gewone push-up. */
const ADVANCED_HOLDS = new Set(["gy-handstand-hold", "gy-l-sit"]);

export const FOCUS_LABEL: Record<CoachFocus, string> = {
  full: "Hele lichaam",
  upper: "Bovenlichaam",
  lower: "Onderlichaam",
  conditioning: "Conditie",
};

export const GOAL_LABEL: Record<CoachGoal, string> = {
  strength: "Sterker worden",
  general: "Allround fit",
  condition: "Conditie opbouwen",
};

/** De fasen van het programma, per week. Eerst volume, dan zwaarte. */
const PHASES = ["Instap", "Opbouw", "Opbouw", "Herstel", "Intensiteit", "Intensiteit", "Intensiteit", "Testweek"];
export const phaseLabel = (week: number) => PHASES[Math.min(Math.max(week, 1), COACH_WEEKS) - 1];

// Extra sets per week voor [de eerste krachtoefening, de overige], en extra rondes in de finisher.
const SET_DELTA: [number, number][] = [[0, 0], [0, 0], [1, 1], [-1, -1], [1, 0], [1, 0], [1, 1], [0, 0]];
const ROUND_DELTA = [0, 0, 1, -1, 0, 1, 1, 0];

// Sets × herhalingen voor de barbell per week, en hoe zwaar ten opzichte van wat je voor dat aantal kunt.
const LIFT_SCHEME: Record<"strength" | "other", [number, number][]> = {
  strength: [[3, 5], [4, 5], [5, 5], [3, 5], [4, 4], [5, 3], [5, 3], [3, 3]],
  other: [[3, 8], [3, 10], [4, 8], [3, 8], [4, 6], [4, 6], [5, 5], [3, 5]],
};
const LIFT_EFFORT = [0.85, 0.88, 0.9, 0.8, 0.92, 0.95, 0.97, 1];

const SPLITS: Record<CoachGoal, Record<number, CoachFocus[]>> = {
  strength: {
    2: ["full", "full"],
    3: ["full", "full", "full"],
    4: ["upper", "lower", "upper", "lower"],
    5: ["upper", "lower", "full", "upper", "lower"],
  },
  general: {
    2: ["full", "full"],
    3: ["full", "conditioning", "full"],
    4: ["upper", "lower", "conditioning", "full"],
    5: ["upper", "lower", "conditioning", "full", "conditioning"],
  },
  condition: {
    2: ["full", "conditioning"],
    3: ["conditioning", "full", "conditioning"],
    4: ["conditioning", "full", "conditioning", "full"],
    5: ["conditioning", "full", "conditioning", "full", "conditioning"],
  },
};

/** Welke dagen een week heeft, in volgorde. */
export const splitFor = (profile: CoachProfile): CoachFocus[] => SPLITS[profile.goal][profile.daysPerWeek];

const FULL_ORDERS: Pattern[][] = [
  ["legs", "push", "pull", "hinge", "core"],
  ["hinge", "pull", "push", "legs", "core"],
  ["legs", "pull", "push", "core", "hinge"],
];

/** De patronen van een dag, in volgorde van belang. Een patroon dat twee keer voorkomt krijgt een lichtere variant. */
function patternsFor(focus: CoachFocus, sameFocusBefore: number): Pattern[] {
  if (focus === "full") return FULL_ORDERS[sameFocusBefore % FULL_ORDERS.length];
  if (focus === "upper") return ["push", "pull", "push", "pull", "core"];
  if (focus === "lower") return ["legs", "hinge", "legs", "core", "hinge"];
  return ["legs", "push", "core"];
}

// --- Stand van de sporter -----------------------------------------------------

export interface Level {
  ex: string;
  step: number;
}

/** Wat de Coach over je bijhoudt en na elke week bijstelt. */
export interface CoachState {
  levels: Record<Pattern, Level>;
  /** Conditieniveau, 0 tot en met 9. */
  engine: number;
  /** Geschatte 1RM per barbell-oefening, in kg. */
  lifts: Record<string, number>;
}

const PATTERNS: Pattern[] = ["push", "pull", "legs", "hinge", "core"];

function ladderFor(pattern: Pattern, equipment: CoachEquipment[]): Ladder {
  return LADDERS[pattern].find((l) => !l.needs || equipment.includes(l.needs))!;
}

function ladderOf(pattern: Pattern, ex: string): Ladder | undefined {
  return LADDERS[pattern].find((l) => l.rungs.some((r) => r.ex === ex));
}

/**
 * Begin van een programma. `knownLifts` zijn de geschatte 1RM's uit je
 * logboek; daar gaan we iets onder zitten.
 */
export function initialState(profile: CoachProfile, knownLifts: Record<string, number> = {}): CoachState {
  const levels = {} as Record<Pattern, Level>;
  for (const p of PATTERNS) {
    const ladder = ladderFor(p, profile.equipment);
    const [rung, step] = ladder.start[profile.level];
    levels[p] = { ex: ladder.rungs[rung].ex, step };
  }
  const lifts: Record<string, number> = {};
  for (const [ex, max] of Object.entries(knownLifts)) if (max > 0) lifts[ex] = round1(max * 0.95);
  return { levels, engine: ENGINE_START[profile.level], lifts };
}

/** Waar een niveau op de ladder van dit moment uitkomt: [trede, stap]. */
function locate(pattern: Pattern, level: Level, equipment: CoachEquipment[]): { ladder: Ladder; rung: number; step: number } {
  const ladder = ladderFor(pattern, equipment);
  const rung = ladder.rungs.findIndex((r) => r.ex === level.ex);
  if (rung >= 0) return { ladder, rung, step: clamp(level.step, 0, ladder.rungs[rung].steps.length - 1) };
  // Het niveau hoort bij een andere ladder (bv. zonder pull-up-bar): neem een vergelijkbare plek.
  const other = ladderOf(pattern, level.ex);
  const at = other ? other.rungs.findIndex((r) => r.ex === level.ex) / Math.max(1, other.rungs.length - 1) : 0;
  return { ladder, rung: Math.round(at * (ladder.rungs.length - 1)), step: 0 };
}

/** Schuift een niveau een aantal stappen op zijn eigen ladder; boven- en onderaan blijft het staan. */
export function moveLevel(pattern: Pattern, level: Level, delta: number): Level {
  const ladder = ladderOf(pattern, level.ex);
  if (!ladder) return level;
  let rung = ladder.rungs.findIndex((r) => r.ex === level.ex);
  let step = clamp(level.step, 0, ladder.rungs[rung].steps.length - 1) + delta;
  while (step >= ladder.rungs[rung].steps.length) {
    if (rung === ladder.rungs.length - 1) {
      step = ladder.rungs[rung].steps.length - 1;
      break;
    }
    step -= ladder.rungs[rung].steps.length;
    rung++;
  }
  while (step < 0) {
    if (rung === 0) {
      step = 0;
      break;
    }
    rung--;
    step += ladder.rungs[rung].steps.length;
  }
  return { ex: ladder.rungs[rung].ex, step };
}

// --- Een dag samenstellen -----------------------------------------------------

/** Wat de Coach van een oefening bijhoudt om er na de week van te leren. */
export interface TrackedItem {
  ex: string;
  /** Het patroon (of de conditie) waar deze oefening voor telt. */
  track: Pattern | "engine";
  /** Het niveau waar deze oefening voor stond, zonder herstel- of testweek. */
  level?: Level;
  lift?: boolean;
  sets: number;
  target: number;
  unit: Unit;
}

export interface CoachDayMeta {
  minutes: number;
  test: boolean;
  items: TrackedItem[];
}

export interface BuiltDay {
  name: string;
  focus: CoachFocus;
  blocks: Block[];
  meta: CoachDayMeta;
}

export interface DayInput {
  profile: CoachProfile;
  state: CoachState;
  week: number;
  dayIndex: number;
  /** De focus van alle dagen van deze week, in volgorde. */
  weekFocus: CoachFocus[];
  options?: Partial<CoachDayOptions>;
}

const SECONDS_PER_SET: Record<BlockType, number> = { warmup: 45, skill: 75, strength: 105, finisher: 50 };
const LIFT_SECONDS_PER_SET = 180;

const TIERS = [20, 30, 45, 60] as const;
// Per sessieduur: [oefeningen warming-up, sets warming-up, krachtoefeningen, sets kracht, conditie-oefeningen, rondes]
const SHAPE: Record<number, [number, number, number, number, number, number]> = {
  20: [2, 1, 2, 3, 2, 2],
  30: [3, 1, 3, 3, 2, 3],
  45: [3, 2, 4, 3, 3, 3],
  60: [4, 2, 5, 4, 3, 4],
};

const uid = () => crypto.randomUUID();

function values(amount: number, unit: Unit, weightKg?: number): SetValues {
  if (unit === "sec") return { timeSec: amount };
  return weightKg === undefined ? { reps: amount } : { reps: amount, weightKg };
}

function item(ex: string, sets: number, amount: number, unit: Unit, note?: string, weightKg?: number): WorkoutItem {
  const out: WorkoutItem = {
    id: uid(),
    exerciseId: ex,
    sets: Array.from({ length: sets }, () => values(amount, unit, weightKg)),
  };
  if (note) out.note = note;
  return out;
}

/**
 * De barbell-patronen van een dag: de eerste die ervoor in aanmerking komen.
 * Een barbell-oefening kost veel tijd, dus in een korte sessie past er één.
 */
function liftPatterns(focus: CoachFocus, sameFocusBefore: number, minutes: number): Pattern[] {
  if (focus === "conditioning") return [];
  const seen: Pattern[] = [];
  for (const p of patternsFor(focus, sameFocusBefore)) if (p !== "core" && !seen.includes(p)) seen.push(p);
  return seen.slice(0, minutes <= 30 ? 1 : 2);
}

const countBefore = (focus: CoachFocus[], index: number) =>
  focus.slice(0, index).filter((f) => f === focus[index]).length;

export function buildDay(input: DayInput): BuiltDay {
  const { profile, state, week, dayIndex, weekFocus } = input;
  const options: CoachDayOptions = { shorter: false, noEquipment: false, avoid: [], ...input.options };
  const avoid = new Set(options.avoid);
  const focus = weekFocus[dayIndex] ?? "full";
  const sameFocusBefore = countBefore(weekFocus, dayIndex);
  const equipment = options.noEquipment ? [] : profile.equipment;
  const w = clamp(week, 1, COACH_WEEKS) - 1;
  const test = week >= COACH_WEEKS;
  const deload = PHASES[w] === "Herstel";

  // Korter: een stap terug in sessieduur; op de kortste duur gaat er een set af.
  const tier = TIERS.indexOf(profile.minutes);
  const minutes = options.shorter ? TIERS[Math.max(0, tier - 1)] : profile.minutes;
  const trimmed = options.shorter && tier === 0;
  const [warmCount, warmSets, strengthCount, baseSets, engineCount, baseRounds] = SHAPE[minutes];
  const conditioning = focus === "conditioning";

  const tracked: TrackedItem[] = [];
  const used = new Set<string>();
  // Seconden per set van elke krachtoefening, om de duur te schatten en zo nodig in te korten.
  const cost = new Map<WorkoutItem, number>();
  const push = (list: WorkoutItem[], it: WorkoutItem, perSet: number) => {
    list.push(it);
    cost.set(it, perSet);
  };

  /** De oefening voor een patroon op het huidige niveau, of een alternatief als die vermeden wordt. */
  const pick = (pattern: Pattern, shift = 0): { rung: Rung; step: number; level: Level } | null => {
    const base = state.levels[pattern];
    const level = shift ? moveLevel(pattern, base, shift) : base;
    const at = locate(pattern, level, equipment);
    const free = (i: number) => {
      const r = at.ladder.rungs[i];
      return r && !avoid.has(r.ex) && !used.has(r.ex);
    };
    if (free(at.rung)) return { rung: at.ladder.rungs[at.rung], step: at.step, level: base };
    // Eerst een makkelijkere trede (met meer herhalingen), anders een moeilijkere.
    for (let i = at.rung - 1; i >= 0; i--) {
      if (free(i)) return { rung: at.ladder.rungs[i], step: at.ladder.rungs[i].steps.length - 1, level: base };
    }
    for (let i = at.rung + 1; i < at.ladder.rungs.length; i++) {
      if (free(i)) return { rung: at.ladder.rungs[i], step: 0, level: base };
    }
    return null;
  };

  // --- Kracht ---
  const strength: WorkoutItem[] = [];
  const patterns = patternsFor(focus, sameFocusBefore);
  const wanted = conditioning ? Math.ceil(strengthCount / 2) : strengthCount;
  const liftable = equipment.includes("barbell") ? liftPatterns(focus, sameFocusBefore, minutes) : [];
  const scheme = LIFT_SCHEME[profile.goal === "strength" ? "strength" : "other"][w];
  const seenPattern = new Map<Pattern, number>();
  const hadLift = new Set<Pattern>();

  // Een barbell-oefening telt voor twee: de sets duren langer.
  let slots = 0;
  for (const pattern of patterns) {
    if (slots >= wanted) break;
    const occurrence = seenPattern.get(pattern) ?? 0;
    seenPattern.set(pattern, occurrence + 1);
    const first = strength.length === 0;
    const delta = SET_DELTA[w][first ? 0 : 1];
    const sets = clamp(baseSets + delta - (trimmed ? 1 : 0), 2, 5);

    // Barbell: de eerste keer dat een patroon langskomt, als je het materiaal hebt.
    if (occurrence === 0 && pattern !== "core" && liftable.includes(pattern)) {
      const choices = LIFTS[pattern];
      // Wissel af binnen de week: tel de eerdere dagen waarop dit patroon een barbell-oefening kreeg.
      let earlier = 0;
      for (let d = 0; d < dayIndex; d++) {
        if (liftPatterns(weekFocus[d], countBefore(weekFocus, d), profile.minutes).includes(pattern)) earlier++;
      }
      const lift = [0, 1].map((i) => choices[(earlier + i) % choices.length]).find((ex) => !avoid.has(ex));
      if (lift) {
        const [liftSets, reps] = scheme;
        const n = clamp(liftSets - (trimmed ? 1 : 0), 2, minutes <= 20 ? 3 : minutes <= 30 ? 4 : 5);
        // Onder het gewicht van een lege stang heeft een voorstel geen zin.
        const max = state.lifts[lift] ?? 0;
        const suggested = roundDown((max / (1 + reps / 30)) * LIFT_EFFORT[w], 2.5);
        const weight = suggested >= 20 ? suggested : undefined;
        const note = test
          ? `Test: bouw op naar een zware set van ${reps}`
          : weight === undefined
            ? "Kies een gewicht waarmee je nog 2 herhalingen over hebt"
            : undefined;
        push(strength, item(lift, n, reps, "reps", note, weight), LIFT_SECONDS_PER_SET);
        tracked.push({ ex: lift, track: pattern, lift: true, sets: n, target: reps, unit: "reps" });
        used.add(lift);
        hadLift.add(pattern);
        slots += 2;
        continue;
      }
    }

    // Lichaamsgewicht: de eerste keer op je niveau, de tweede keer een trede lager met meer herhalingen.
    const main = occurrence === 0 || (occurrence === 1 && hadLift.has(pattern));
    let chosen: ReturnType<typeof pick>;
    if (main) {
      chosen = pick(pattern, deload ? -1 : 0);
    } else {
      const at = locate(pattern, state.levels[pattern], equipment);
      const lower = at.ladder.rungs[at.rung - 1];
      chosen =
        lower && !avoid.has(lower.ex) && !used.has(lower.ex)
          ? { rung: lower, step: lower.steps.length - 1, level: state.levels[pattern] }
          : null;
    }
    if (!chosen) continue;
    const unit = chosen.rung.unit ?? "reps";
    const target = chosen.rung.steps[chosen.step];
    const sideNote = chosen.rung.side ? "Per kant" : undefined;
    // Links en rechts apart duurt langer.
    const perSet = SECONDS_PER_SET.strength * (chosen.rung.side ? 1.5 : 1);
    if (main && test) {
      const note = unit === "sec" ? "Test: zo lang mogelijk" : "Test: zoveel mogelijk herhalingen";
      push(strength, item(chosen.rung.ex, 1, target, unit, sideNote ? `${note}, per kant` : note), perSet);
      tracked.push({ ex: chosen.rung.ex, track: pattern, level: chosen.level, sets: 1, target, unit });
    } else {
      push(strength, item(chosen.rung.ex, sets, target, unit, sideNote), perSet);
      if (main) tracked.push({ ex: chosen.rung.ex, track: pattern, level: chosen.level, sets, target, unit });
    }
    used.add(chosen.rung.ex);
    slots++;
  }

  // --- Skill: oefen de volgende trede van een ladder, of een houding ---
  const skill: WorkoutItem[] = [];
  if (minutes >= 30) {
    const sets = minutes >= 45 ? 4 : 3;
    const candidates = (["push", "pull", "legs"] as Pattern[]).filter((p) => patterns.includes(p));
    let dose: Dose | null = null;
    let side = false;
    for (let i = 0; i < candidates.length && !dose; i++) {
      const pattern = candidates[(i + dayIndex) % candidates.length];
      const at = locate(pattern, state.levels[pattern], equipment);
      const next = at.ladder.rungs[at.rung + 1];
      if (!next || avoid.has(next.ex) || used.has(next.ex)) continue;
      const unit = next.unit ?? "reps";
      dose = [next.ex, unit === "sec" ? Math.max(10, round5(next.steps[0] * 0.6)) : Math.max(2, Math.floor(next.steps[0] / 2)), unit];
      side = !!next.side;
    }
    if (!dose) {
      const strongEnough = locate("push", state.levels.push, equipment).rung >= 2;
      const holds = HOLDS.filter(([ex]) => !avoid.has(ex) && !used.has(ex) && (strongEnough || !ADVANCED_HOLDS.has(ex)));
      if (holds.length) dose = holds[(dayIndex + week) % holds.length];
    }
    if (dose) {
      const [ex, amount, unit = "reps"] = dose;
      const note = side ? "Rustig en strak, per kant" : "Rustig en strak; kwaliteit gaat voor";
      push(skill, item(ex, sets, amount, unit, note), SECONDS_PER_SET.skill);
      used.add(ex);
    }
  }

  // --- Finisher: een circuit op je conditieniveau, met buik als die nog niet aan bod kwam ---
  const finisher: WorkoutItem[] = [];
  const goalRounds = profile.goal === "strength" ? -1 : 0;
  const rounds = clamp(baseRounds + ROUND_DELTA[w] + goalRounds + (conditioning ? 1 : 0) - (trimmed ? 1 : 0), 2, 5);
  const engineLevel = clamp(state.engine - (deload ? 1 : 0), 0, ENGINE_MAX);
  const pool = ENGINE.filter((e) => e.from <= engineLevel && !avoid.has(e.ex) && !used.has(e.ex)).reverse();
  const count = Math.min(pool.length, engineCount + (conditioning ? 1 : 0));
  // Kies uit de zwaarste oefeningen die je aankunt en wissel per dag en week af.
  const window = pool.slice(0, Math.min(pool.length, count + 2));
  for (let i = 0; i < count; i++) {
    const e = window[(i + dayIndex + week) % window.length];
    const step = clamp(engineLevel - e.from, 0, e.steps.length - 1);
    const unit = e.unit ?? "reps";
    push(finisher, item(e.ex, rounds, e.steps[step], unit), SECONDS_PER_SET.finisher);
    tracked.push({ ex: e.ex, track: "engine", sets: rounds, target: e.steps[step], unit });
    used.add(e.ex);
  }
  if (!tracked.some((t) => t.track === "core")) {
    const core = pick("core", deload ? -1 : 0);
    if (core) {
      const unit = core.rung.unit ?? "reps";
      const target = core.rung.steps[core.step];
      push(finisher, item(core.rung.ex, rounds, target, unit), SECONDS_PER_SET.finisher);
      tracked.push({ ex: core.rung.ex, track: "core", level: core.level, sets: rounds, target, unit });
      used.add(core.rung.ex);
    }
  }

  // --- Warming-up: licht, en nooit een oefening die verderop al komt ---
  const warmup = WARMUPS[focus]
    .filter(([ex]) => !avoid.has(ex) && !used.has(ex))
    .slice(0, warmCount)
    .map(([ex, amount, unit = "reps"]) => item(ex, warmSets, amount, unit));
  for (const it of warmup) cost.set(it, SECONDS_PER_SET.warmup);

  // Loopt de training uit, dan gaat er een set af bij de krachtoefening met de meeste sets.
  const all = [...warmup, ...skill, ...strength, ...finisher];
  const total = () => all.reduce((sum, it) => sum + it.sets.length * (cost.get(it) ?? 0), 0);
  while (total() > (minutes + 5) * 60) {
    const longest = [...strength].reverse().reduce<WorkoutItem | null>(
      (best, it) => (it.sets.length > 2 && it.sets.length > (best?.sets.length ?? 0) ? it : best),
      null,
    );
    if (!longest) break;
    longest.sets.pop();
    const entry = tracked.find((t) => t.ex === longest.exerciseId);
    if (entry) entry.sets = longest.sets.length;
  }

  const blocks: Block[] = [];
  const add = (type: BlockType, items: WorkoutItem[], note = "") => {
    if (items.length) blocks.push({ id: uid(), type, note, items });
  };
  add("warmup", warmup);
  add("skill", skill);
  add("strength", strength);
  add("finisher", finisher, "Circuit: doe de oefeningen na elkaar en rust pas na een hele ronde.");

  return {
    name: `Week ${week} · Dag ${dayIndex + 1} · ${FOCUS_LABEL[focus]}`,
    focus,
    blocks,
    meta: { minutes: Math.max(10, round5(total() / 60)), test, items: tracked },
  };
}

/** Alle dagen van een week. */
export function buildWeek(profile: CoachProfile, state: CoachState, week: number): BuiltDay[] {
  const weekFocus = splitFor(profile);
  return weekFocus.map((_, dayIndex) => buildDay({ profile, state, week, dayIndex, weekFocus }));
}

// --- Leren van een week -------------------------------------------------------

export interface LoggedValue {
  exerciseId: string;
  reps?: number | null;
  weightKg?: number | null;
  timeSec?: number | null;
}

/** Eén gedane dag: wat de bedoeling was, wat er gelogd is en hoe zwaar het voelde. */
export interface DayResult {
  meta: CoachDayMeta;
  rating: CoachRating | null;
  logged: LoggedValue[];
}

/**
 * Hoeveel stappen een oefening opschuift:
 * te zwaar → één terug; goed en alles gehaald → één vooruit; goed maar niet
 * alles gehaald → blijven staan; te licht → twee vooruit (één als je de sets
 * niet afmaakte). Een oefening die je niet gelogd hebt telt niet mee.
 */
function signal(tracked: TrackedItem, rating: CoachRating | null, logged: LoggedValue[]): number | null {
  const sets = logged.filter((l) => l.exerciseId === tracked.ex);
  if (!sets.length) return null;
  if (rating === "hard") return -1;
  const met = sets.filter((l) => ((tracked.unit === "sec" ? l.timeSec : l.reps) ?? 0) >= tracked.target).length;
  const completed = met >= tracked.sets;
  if (rating === "easy") return completed ? 2 : 1;
  return completed ? 1 : 0;
}

/** Eén keer te zwaar weegt het zwaarst; anders het gemiddelde van de dagen. */
function combine(signals: number[]): number {
  if (!signals.length) return 0;
  if (signals.includes(-1)) return -1;
  return Math.round(signals.reduce((a, b) => a + b, 0) / signals.length);
}

/** De stand na een week: niveaus, conditie en barbell-gewichten bijgesteld op wat je deed. */
export function advance(state: CoachState, results: DayResult[]): CoachState {
  const byTrack = new Map<Pattern | "engine", number[]>();
  const byLift = new Map<string, { signals: number[]; best: number }>();

  for (const day of results) {
    for (const tracked of day.meta.items) {
      const s = signal(tracked, day.rating, day.logged);
      if (s === null) continue;
      if (tracked.lift) {
        const entry = byLift.get(tracked.ex) ?? { signals: [], best: 0 };
        entry.signals.push(s);
        for (const l of day.logged) {
          if (l.exerciseId !== tracked.ex || !l.weightKg || !l.reps) continue;
          entry.best = Math.max(entry.best, e1rm(l.weightKg, l.reps) ?? 0);
        }
        byLift.set(tracked.ex, entry);
        continue;
      }
      if (tracked.track !== "engine") {
        // Alleen als de oefening op dezelfde ladder zit als je niveau; een dag zonder materiaal zegt daar niets over.
        const current = state.levels[tracked.track];
        const sameLadder = ladderOf(tracked.track, current.ex)?.rungs.some((r) => r.ex === tracked.ex);
        if (!sameLadder) continue;
      }
      byTrack.set(tracked.track, [...(byTrack.get(tracked.track) ?? []), s]);
    }
  }

  const levels = { ...state.levels };
  for (const p of PATTERNS) levels[p] = moveLevel(p, state.levels[p], combine(byTrack.get(p) ?? []));

  const lifts = { ...state.lifts };
  for (const [ex, { signals, best }] of byLift) {
    // Wat je deze week tilde telt als ondergrens; daarna schuift het mee met je feedback.
    const base = Math.max(lifts[ex] ?? 0, best);
    if (!base) continue;
    const factor = { [-1]: 0.95, 0: 1, 1: 1.025, 2: 1.05 }[combine(signals)] ?? 1;
    lifts[ex] = round1(base * factor);
  }

  return { levels, engine: clamp(state.engine + combine(byTrack.get("engine") ?? []), 0, ENGINE_MAX), lifts };
}

// --- Hulpjes ------------------------------------------------------------------

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
const round5 = (n: number) => Math.round(n / 5) * 5;
const round1 = (n: number) => Math.round(n * 10) / 10;
const roundDown = (n: number, to: number) => Math.floor(n / to) * to;
