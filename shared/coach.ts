// De Coach: vaste regels die een programma van acht weken samenstellen uit
// de blokken van Opbouw en dat elke week bijstellen op je feedback.
//
// Jij bepaalt het skelet: je weekritme (welke soort sessie op welke dag) en
// de tijdblokken van een sessie. De Coach vult de blokken met oefeningen die
// bij je niveau, materiaal en voorkeuren passen.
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
  CoachKind,
  CoachLevel,
  CoachPattern,
  CoachProfile,
  CoachRating,
  CoachSkill,
  CoachSlot,
  CoachTemplate,
  CoachTemplates,
  SetValues,
  WorkoutItem,
} from "./types";

export const COACH_WEEKS = 8;

export type Pattern = CoachPattern;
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
  { ex: "bw-bear-crawl", from: 1, steps: [20, 30, 40, 45, 60], unit: "sec" },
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

// --- Skills ---------------------------------------------------------------------

/** Een skill om aan te werken: een eigen ladder, een voorbereiding en ondersteunende oefeningen. */
interface SkillTrack {
  label: string;
  /** Eén set vooraf, bv. polsen losmaken. */
  prep?: Dose;
  ladder: Ladder;
  support: Dose[];
}

export const SKILLS: Record<Exclude<CoachSkill, "auto">, SkillTrack> = {
  handstand: {
    label: "Handstand",
    prep: ["mo-wrist-warm-up", 60, "sec"],
    ladder: {
      rungs: [
        { ex: "gy-pike-handstand-hold", steps: [15, 20, 30, 40], unit: "sec" },
        { ex: "gy-wall-walk", steps: [2, 3, 4, 5] },
        { ex: "gy-chest-to-wall-handstand", steps: [15, 20, 30, 40, 60], unit: "sec" },
        { ex: "gy-wall-handstand-shoulder-tap", steps: [6, 8, 10, 12, 16] },
        { ex: "gy-handstand-kick-up", steps: [5, 6, 8, 10] },
        { ex: "gy-freestanding-handstand", steps: [5, 10, 15, 20, 30, 45, 60], unit: "sec" },
        { ex: "gy-handstand-walk", steps: [10, 15, 20, 30], unit: "sec" },
      ],
      start: { beginner: [0, 0], intermediate: [2, 0], advanced: [4, 0] },
    },
    support: [
      ["gy-hollow-hold", 20, "sec"],
      ["bw-pike-push-up", 5],
      ["mo-puppy-pose", 45, "sec"],
    ],
  },
  lsit: {
    label: "L-sit",
    prep: ["mo-wrist-warm-up", 60, "sec"],
    ladder: {
      rungs: [
        { ex: "gy-tuck-sit", steps: [10, 15, 20, 30], unit: "sec" },
        { ex: "gy-one-leg-l-sit", steps: [8, 10, 15, 20], unit: "sec", side: true },
        { ex: "gy-l-sit", steps: [5, 10, 15, 20, 30], unit: "sec" },
      ],
      start: { beginner: [0, 0], intermediate: [0, 2], advanced: [2, 0] },
    },
    support: [
      ["gy-seated-leg-lift", 8],
      ["gy-hollow-hold", 20, "sec"],
      ["mo-forward-fold", 45, "sec"],
    ],
  },
};

export const SKILL_LABEL: Record<CoachSkill, string> = {
  handstand: SKILLS.handstand.label,
  lsit: SKILLS.lsit.label,
  auto: "Coach kiest",
};

/** Houdingen om te oefenen als je geen eigen skill kiest en de ladders geen volgende trede hebben. */
const HOLDS: Dose[] = [
  ["gy-hollow-hold", 20, "sec"],
  ["gy-arch-hold", 20, "sec"],
  ["gy-handstand-hold", 15, "sec"],
  ["gy-l-sit", 10, "sec"],
];
/** Deze houdingen vragen al wat kracht; pas vanaf de gewone push-up. */
const ADVANCED_HOLDS = new Set(["gy-handstand-hold", "gy-l-sit"]);

// --- Warming-up-flow en mobiliteit ------------------------------------------------

/**
 * Bewegingen voor de warming-up: animal movements en kruipen, afgewisseld met
 * yoga-achtige bewegingen. `hard` slaan we over voor beginners.
 */
const FLOW: { ex: string; tag: "animal" | "yoga"; hard?: boolean }[] = [
  { ex: "mo-cat-cow", tag: "yoga" },
  { ex: "bw-bear-crawl", tag: "animal" },
  { ex: "mo-downward-dog", tag: "yoga" },
  { ex: "mo-crab-walk", tag: "animal" },
  { ex: "mo-worlds-greatest-stretch", tag: "yoga" },
  { ex: "mo-ape-walk", tag: "animal" },
  { ex: "mo-sun-salutation", tag: "yoga" },
  { ex: "mo-frog-jump", tag: "animal" },
  { ex: "mo-deep-squat-hold", tag: "yoga" },
  { ex: "mo-duck-walk", tag: "animal" },
  { ex: "mo-thread-the-needle", tag: "yoga" },
  { ex: "mo-thoracic-bridge", tag: "animal" },
  { ex: "mo-cobra", tag: "yoga" },
  { ex: "mo-lizard-crawl", tag: "animal", hard: true },
  { ex: "mo-scorpion-stretch", tag: "yoga", hard: true },
];
const FLOW_SECONDS = 45;

type Area = "hips" | "spine" | "shoulders" | "legs";
/** Oefeningen voor het mobiliteitsblok, per gebied. */
const MOBILITY: { ex: string; area: Area; side?: boolean }[] = [
  { ex: "mo-90-90-hip-switch", area: "hips" },
  { ex: "mo-cat-cow", area: "spine" },
  { ex: "mo-shoulder-cars", area: "shoulders" },
  { ex: "mo-forward-fold", area: "legs" },
  { ex: "mo-low-lunge", area: "hips", side: true },
  { ex: "mo-thread-the-needle", area: "spine", side: true },
  { ex: "mo-puppy-pose", area: "shoulders" },
  { ex: "mo-worlds-greatest-stretch", area: "legs", side: true },
  { ex: "mo-pigeon-pose", area: "hips", side: true },
  { ex: "mo-cobra", area: "spine" },
  { ex: "mo-downward-dog", area: "shoulders" },
  { ex: "mo-deep-squat-hold", area: "hips" },
  { ex: "mo-childs-pose", area: "spine" },
  { ex: "mo-couch-stretch", area: "hips", side: true },
  { ex: "mo-hip-cars", area: "hips", side: true },
  { ex: "mo-scorpion-stretch", area: "spine" },
];
const AREA_ORDER: Area[] = ["hips", "spine", "shoulders", "legs", "hips", "spine", "shoulders", "hips"];

// --- Labels ---------------------------------------------------------------------

export const FOCUS_LABEL: Record<CoachFocus, string> = {
  full: "Hele lichaam",
  upper: "Bovenlichaam",
  lower: "Onderlichaam",
  conditioning: "Conditie",
};

export const KIND_LABEL: Record<CoachKind, string> = {
  barbell: "Kracht · Barbell",
  bodyweight: "Kracht · Bodyweight",
  mobility: "Mobiliteit",
  conditioning: "Conditie",
};

export const GOAL_LABEL: Record<CoachGoal, string> = {
  strength: "Sterker worden",
  general: "Allround fit",
  condition: "Conditie opbouwen",
};

export const PATTERN_LABEL: Record<Pattern, string> = {
  push: "Borst, schouders en triceps",
  pull: "Rug en biceps",
  legs: "Benen",
  hinge: "Billen en hamstrings",
  core: "Buik en romp",
};

/** De fasen van het programma, per week. Eerst volume, dan zwaarte. */
const PHASES = ["Instap", "Opbouw", "Opbouw", "Herstel", "Intensiteit", "Intensiteit", "Intensiteit", "Testweek"];
export const phaseLabel = (week: number) => PHASES[Math.min(Math.max(week, 1), COACH_WEEKS) - 1];

// Extra sets per week voor [de eerste krachtoefening, de overige], en extra rondes in een circuit.
const SET_DELTA: [number, number][] = [[0, 0], [0, 0], [1, 1], [-1, -1], [1, 0], [1, 0], [1, 1], [0, 0]];
const ROUND_DELTA = [0, 0, 1, -1, 0, 1, 1, 0];

// Sets × herhalingen voor de barbell per week, en hoe zwaar ten opzichte van wat je voor dat aantal kunt.
const LIFT_SCHEME: Record<"strength" | "other", [number, number][]> = {
  strength: [[3, 5], [4, 5], [5, 5], [3, 5], [4, 4], [5, 3], [5, 3], [3, 3]],
  other: [[3, 8], [3, 10], [4, 8], [3, 8], [4, 6], [4, 6], [5, 5], [3, 5]],
};
const LIFT_EFFORT = [0.85, 0.88, 0.9, 0.8, 0.92, 0.95, 0.97, 1];

// --- Profiel: weekritme en sessie-opbouw ----------------------------------------------

export const WEEKDAYS = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

/** In welke volgorde de blokken in een sessie staan. */
export const BLOCK_ORDER: BlockType[] = ["warmup", "skill", "strength", "conditioning", "finisher", "mobility"];

/** Welke blokken je per soort sessie instelt, met de grenzen in minuten. */
export const TEMPLATE_BLOCKS: Record<keyof CoachTemplates, BlockType[]> = {
  strength: ["warmup", "skill", "strength", "finisher"],
  mobility: ["warmup", "mobility", "conditioning"],
  conditioning: ["warmup", "conditioning", "mobility"],
};
export const BLOCK_MAX_MINUTES: Record<BlockType, number> = {
  warmup: 15,
  skill: 30,
  strength: 60,
  finisher: 20,
  mobility: 45,
  conditioning: 45,
};

export const DEFAULT_TEMPLATES: CoachTemplates = {
  strength: { warmup: 5, skill: 15, strength: 25, finisher: 0 },
  mobility: { warmup: 5, mobility: 20, conditioning: 0 },
  conditioning: { warmup: 5, conditioning: 20, mobility: 0 },
};

export const isStrength = (kind: CoachKind) => kind === "barbell" || kind === "bodyweight";
const templateKey = (kind: CoachKind): keyof CoachTemplates =>
  kind === "mobility" || kind === "conditioning" ? kind : "strength";

/** De tijdblokken van een soort sessie, in volgorde; blokken van 0 minuten doen niet mee. */
export function blocksFor(profile: CoachProfile, kind: CoachKind): { type: BlockType; minutes: number }[] {
  const template: CoachTemplate = profile.templates[templateKey(kind)];
  return BLOCK_ORDER.map((type) => ({ type, minutes: template[type] ?? 0 })).filter((b) => b.minutes > 0);
}

export const sessionMinutes = (profile: CoachProfile, kind: CoachKind) =>
  blocksFor(profile, kind).reduce((sum, b) => sum + b.minutes, 0);

/** Een startpunt voor de intake: drie krachtsessies en twee kortere voor mobiliteit en conditie. */
export function defaultProfile(equipment: CoachEquipment[] = []): CoachProfile {
  const heavy: CoachKind = equipment.includes("barbell") ? "barbell" : "bodyweight";
  return {
    goal: "general",
    level: "beginner",
    equipment,
    rhythm: [
      { weekday: 0, kind: heavy },
      { weekday: 1, kind: "mobility" },
      { weekday: 2, kind: "bodyweight" },
      { weekday: 4, kind: heavy },
      { weekday: 5, kind: "conditioning" },
    ],
    templates: structuredClone(DEFAULT_TEMPLATES),
    skill: "auto",
    focus: [],
    favorites: [],
    excluded: [],
  };
}

// Plannen van vóór het weekritme kenden alleen "dagen per week" en "minuten per training".
const OLD_SPLITS: Record<CoachGoal, Record<number, CoachFocus[]>> = {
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
const OLD_WEEKDAYS: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] };
const OLD_MINUTES: Record<number, [warmup: number, skill: number, main: number, finisher: number]> = {
  20: [5, 0, 10, 5],
  30: [5, 5, 15, 5],
  45: [5, 10, 20, 10],
  60: [5, 10, 30, 15],
};

/** Het soort sessie van een dag uit een oud plan, afgeleid van de focus. */
export const kindFromFocus = (focus: CoachFocus, equipment: CoachEquipment[]): CoachKind =>
  focus === "conditioning" ? "conditioning" : equipment.includes("barbell") ? "barbell" : "bodyweight";

/** Leest een opgeslagen profiel en vult aan wat een ouder plan nog niet had. */
export function normalizeProfile(raw: unknown): CoachProfile {
  const p = (raw ?? {}) as Partial<CoachProfile> & { daysPerWeek?: number; minutes?: number };
  const base = defaultProfile(p.equipment ?? []);
  const goal = p.goal ?? base.goal;
  let rhythm = p.rhythm;
  let templates = p.templates;
  if (!rhythm) {
    const days = OLD_SPLITS[goal][p.daysPerWeek ?? 3] ?? OLD_SPLITS[goal][3];
    const weekdays = OLD_WEEKDAYS[days.length];
    rhythm = days.map((focus, i) => ({ weekday: weekdays[i], kind: kindFromFocus(focus, base.equipment) }));
  }
  if (!templates) {
    const [warmup, skill, main, finisher] = OLD_MINUTES[p.minutes ?? 30] ?? OLD_MINUTES[30];
    templates = {
      strength: { warmup, skill, strength: main, finisher },
      mobility: { ...DEFAULT_TEMPLATES.mobility },
      conditioning: { warmup, conditioning: main + skill + finisher, mobility: 0 },
    };
  }
  return {
    goal,
    level: p.level ?? base.level,
    equipment: base.equipment,
    rhythm,
    templates,
    skill: p.skill ?? "auto",
    focus: p.focus ?? [],
    favorites: p.favorites ?? [],
    excluded: p.excluded ?? [],
  };
}

/** Het weekritme als lijst van soorten sessies, in volgorde van de week. */
export const kindsOf = (rhythm: CoachSlot[]): CoachKind[] => rhythm.map((s) => s.kind);

const SPLIT_BY_COUNT: CoachFocus[][] = [
  ["upper", "lower", "upper", "lower"],
  ["upper", "lower", "full", "upper", "lower"],
  ["upper", "lower", "full", "upper", "lower", "full"],
  ["upper", "lower", "full", "upper", "lower", "full", "full"],
];

/**
 * De focus van elke dag. Tot en met drie krachtsessies train je steeds het
 * hele lichaam, zodat elk patroon minstens twee keer per week aan bod komt;
 * vanaf vier wissel je boven- en onderlichaam af.
 */
export function focusOfWeek(kinds: CoachKind[]): CoachFocus[] {
  const count = kinds.filter(isStrength).length;
  const split = count >= 4 ? SPLIT_BY_COUNT[Math.min(count, 7) - 4] : null;
  let n = 0;
  return kinds.map((kind) => {
    if (!isStrength(kind)) return kind === "conditioning" ? "conditioning" : "full";
    return split ? split[n++] : "full";
  });
}

const FULL_ORDERS: Pattern[][] = [
  ["legs", "push", "pull", "hinge", "core"],
  ["hinge", "pull", "push", "legs", "core"],
  ["legs", "pull", "push", "core", "hinge"],
];

/** De patronen van een krachtsessie, in volgorde. Een patroon dat twee keer voorkomt krijgt een lichtere variant. */
function patternsFor(focus: CoachFocus, sameFocusBefore: number): Pattern[] {
  if (focus === "upper") return ["push", "pull", "push", "pull", "core"];
  if (focus === "lower") return ["legs", "hinge", "legs", "core", "hinge"];
  return FULL_ORDERS[sameFocusBefore % FULL_ORDERS.length];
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
  /** Waar je staat op de ladder van elke skill waar je aan gewerkt hebt. */
  skills?: Partial<Record<Exclude<CoachSkill, "auto">, Level>>;
}

const PATTERNS: Pattern[] = ["push", "pull", "legs", "hinge", "core"];

function ladderFor(pattern: Pattern, equipment: CoachEquipment[]): Ladder {
  return LADDERS[pattern].find((l) => !l.needs || equipment.includes(l.needs))!;
}

function ladderOf(pattern: Pattern, ex: string): Ladder | undefined {
  return LADDERS[pattern].find((l) => l.rungs.some((r) => r.ex === ex));
}

const startOn = (ladder: Ladder, level: CoachLevel): Level => {
  const [rung, step] = ladder.start[level];
  return { ex: ladder.rungs[rung].ex, step };
};

/**
 * Begin van een programma. `knownLifts` zijn de geschatte 1RM's uit je
 * logboek; daar gaan we iets onder zitten.
 */
export function initialState(profile: CoachProfile, knownLifts: Record<string, number> = {}): CoachState {
  const levels = {} as Record<Pattern, Level>;
  for (const p of PATTERNS) levels[p] = startOn(ladderFor(p, profile.equipment), profile.level);
  const lifts: Record<string, number> = {};
  for (const [ex, max] of Object.entries(knownLifts)) if (max > 0) lifts[ex] = round1(max * 0.95);
  return { levels, engine: ENGINE_START[profile.level], lifts, skills: {} };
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

/** Schuift een niveau een aantal stappen op een ladder; boven- en onderaan blijft het staan. */
function moveOnLadder(ladder: Ladder, level: Level, delta: number): Level {
  let rung = ladder.rungs.findIndex((r) => r.ex === level.ex);
  if (rung < 0) return level;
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

/** Schuift het niveau van een patroon op zijn eigen ladder. */
export function moveLevel(pattern: Pattern, level: Level, delta: number): Level {
  const ladder = ladderOf(pattern, level.ex);
  return ladder ? moveOnLadder(ladder, level, delta) : level;
}

// --- Een dag samenstellen -----------------------------------------------------

/** Wat de Coach van een oefening bijhoudt om er na de week van te leren. */
export interface TrackedItem {
  ex: string;
  /** Het patroon, de conditie of de skill waar deze oefening voor telt. */
  track: Pattern | "engine" | "skill";
  /** Bij `track: "skill"`: welke skill. */
  skill?: Exclude<CoachSkill, "auto">;
  /** Het niveau waar deze oefening voor stond, zonder herstel- of testweek. */
  level?: Level;
  lift?: boolean;
  sets: number;
  target: number;
  unit: Unit;
}

export interface CoachDayMeta {
  /** Geplande duur: de som van de tijdblokken. */
  minutes: number;
  test: boolean;
  items: TrackedItem[];
  /** De tijdblokken van de sessie. Ontbreekt bij plannen van vóór het weekritme. */
  blocks?: { type: BlockType; minutes: number }[];
}

export interface BuiltDay {
  name: string;
  kind: CoachKind;
  focus: CoachFocus;
  blocks: Block[];
  meta: CoachDayMeta;
}

export interface DayInput {
  profile: CoachProfile;
  state: CoachState;
  week: number;
  /** De plek van deze dag in de week. */
  dayIndex: number;
  /** Het soort sessie van alle dagen van deze week, in volgorde. */
  weekKinds: CoachKind[];
  options?: Partial<CoachDayOptions>;
}

// Seconden per set, inclusief rust en wisselen.
const SET_SECONDS = { skill: 75, strength: 105, lift: 180, circuit: 50, mobility: 70 };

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

/** Hoeveel barbell-oefeningen in een krachtblok passen: de sets duren lang. */
const maxLifts = (minutes: number) => (minutes <= 15 ? 1 : minutes < 40 ? 2 : 3);

/** De patronen die op een barbell-dag een barbell-oefening krijgen. */
function liftPatterns(focus: CoachFocus, sameFocusBefore: number, minutes: number): Pattern[] {
  const seen: Pattern[] = [];
  for (const p of patternsFor(focus, sameFocusBefore)) if (p !== "core" && !seen.includes(p)) seen.push(p);
  return seen.slice(0, maxLifts(minutes));
}

const countBefore = <T>(list: T[], index: number) => list.slice(0, index).filter((f) => f === list[index]).length;

/** "Korter": de warming-up blijft, de rest krimpt naar ruwweg twee derde en de finisher vervalt. */
function shorten(blocks: { type: BlockType; minutes: number }[]): { type: BlockType; minutes: number }[] {
  const hasMain = blocks.some((b) => b.type === "strength" || b.type === "conditioning");
  return blocks
    .filter((b) => !(b.type === "finisher" && hasMain))
    .map((b) => (b.type === "warmup" ? b : { ...b, minutes: Math.max(5, round5(b.minutes * 0.6)) }));
}

export function buildDay(input: DayInput): BuiltDay {
  const { profile, state, week, dayIndex, weekKinds } = input;
  const options: CoachDayOptions = { shorter: false, noEquipment: false, avoid: [], ...input.options };
  const avoid = new Set([...options.avoid, ...profile.excluded]);
  const liked = new Set(profile.favorites);
  const kind = weekKinds[dayIndex] ?? "bodyweight";
  const weekFocus = focusOfWeek(weekKinds);
  const focus = weekFocus[dayIndex] ?? "full";
  // Barbell- en bodyweight-dagen wisselen elk hun eigen volgorde van patronen af, zodat ze elkaar
  // aanvullen: wat op de ene dag de barbell krijgt, staat op de andere dag niet weer vooraan.
  const orderAt = (d: number) =>
    weekKinds.slice(0, d).filter((k, i) => k === weekKinds[d] && weekFocus[i] === weekFocus[d]).length +
    (weekKinds[d] === "bodyweight" ? 2 : 0);
  const sameFocusBefore = orderAt(dayIndex);
  const equipment = options.noEquipment ? [] : profile.equipment;
  const w = clamp(week, 1, COACH_WEEKS) - 1;
  const test = week >= COACH_WEEKS;
  const deload = PHASES[w] === "Herstel";
  // Wisselt per dag en per week welke oefeningen uit een lijst aan de beurt zijn.
  const turn = dayIndex * 2 + week;

  const planned = blocksFor(profile, kind);
  const timeBlocks = options.shorter ? shorten(planned) : planned;
  const minutesOf = (type: BlockType) => timeBlocks.find((b) => b.type === type)?.minutes ?? 0;

  const tracked: TrackedItem[] = [];
  const used = new Set<string>();
  const free = (ex: string) => !avoid.has(ex) && !used.has(ex);

  /** Favorieten eerst, de rest om de beurt. */
  const rotate = <T extends { ex: string }>(list: T[]): T[] => {
    const open = list.filter((e) => free(e.ex));
    const rest = open.filter((e) => !liked.has(e.ex));
    const start = rest.length ? turn % rest.length : 0;
    return [...open.filter((e) => liked.has(e.ex)), ...rest.slice(start), ...rest.slice(0, start)];
  };

  /** De oefening op een ladder voor dit niveau, of een alternatief als die vermeden wordt. */
  const onLadder = (ladder: Ladder, rung: number, step: number): { rung: Rung; step: number } | null => {
    const ok = (i: number) => ladder.rungs[i] && free(ladder.rungs[i].ex);
    const low = (i: number) => ({ rung: ladder.rungs[i], step: ladder.rungs[i].steps.length - 1 });
    const high = (i: number) => ({ rung: ladder.rungs[i], step: 0 });
    // Een favoriet vlak onder of boven je niveau gaat voor.
    if (!(ok(rung) && liked.has(ladder.rungs[rung].ex))) {
      if (ok(rung - 1) && liked.has(ladder.rungs[rung - 1].ex)) return low(rung - 1);
      if (ok(rung + 1) && liked.has(ladder.rungs[rung + 1].ex)) return high(rung + 1);
    }
    if (ok(rung)) return { rung: ladder.rungs[rung], step };
    // Eerst een makkelijkere trede (met meer herhalingen), anders een moeilijkere.
    for (let i = rung - 1; i >= 0; i--) if (ok(i)) return low(i);
    for (let i = rung + 1; i < ladder.rungs.length; i++) if (ok(i)) return high(i);
    return null;
  };

  const pick = (pattern: Pattern, shift = 0): { rung: Rung; step: number; level: Level } | null => {
    const base = state.levels[pattern];
    const at = locate(pattern, shift ? moveLevel(pattern, base, shift) : base, equipment);
    const found = onLadder(at.ladder, at.rung, at.step);
    return found && { ...found, level: base };
  };

  // --- Kracht: vul het tijdblok, het belangrijkste eerst ---
  const strength: WorkoutItem[] = [];
  const strengthMinutes = minutesOf("strength");
  if (strengthMinutes > 0) {
    const patterns = patternsFor(focus, sameFocusBefore);
    const fullMinutes = planned.find((b) => b.type === "strength")?.minutes ?? strengthMinutes;
    const barbell = kind === "barbell" && equipment.includes("barbell");
    const liftable = barbell ? liftPatterns(focus, sameFocusBefore, strengthMinutes) : [];
    const scheme = LIFT_SCHEME[profile.goal === "strength" ? "strength" : "other"][w];
    const hadLift = new Set<Pattern>();
    const chosen: { position: number; item: WorkoutItem }[] = [];
    let seconds = strengthMinutes * 60;

    // Patronen met extra aandacht gaan voor als de tijd krap is; de volgorde in de training blijft gelijk.
    const positions = patterns.map((pattern, position) => ({
      pattern,
      position,
      occurrence: patterns.slice(0, position).filter((p) => p === pattern).length,
    }));
    const wanted = (p: Pattern) => profile.focus.includes(p);
    const queue = [...positions.filter((p) => wanted(p.pattern)), ...positions.filter((p) => !wanted(p.pattern))];

    for (const { pattern, position, occurrence } of queue) {
      if (seconds < 2 * SET_SECONDS.strength) break;
      const bonus = wanted(pattern) && occurrence === 0 && !deload ? 1 : 0;

      // Barbell: de eerste keer dat een patroon langskomt.
      if (occurrence === 0 && pattern !== "core" && liftable.includes(pattern) && seconds >= 2 * SET_SECONDS.lift) {
        const choices = LIFTS[pattern];
        // Wissel af: binnen de week (tel de eerdere barbell-dagen met dit patroon) en van week tot week.
        let earlier = week - 1;
        for (let d = 0; d < dayIndex; d++) {
          if (weekKinds[d] === "barbell" && liftPatterns(weekFocus[d], orderAt(d), fullMinutes).includes(pattern)) earlier++;
        }
        const order = choices.map((_, i) => choices[(earlier + i) % choices.length]).filter((ex) => !avoid.has(ex));
        const lift = order.find((ex) => liked.has(ex)) ?? order[0];
        if (lift) {
          const [liftSets, reps] = scheme;
          const n = Math.min(clamp(liftSets + bonus, 2, 5), Math.floor(seconds / SET_SECONDS.lift));
          // Onder het gewicht van een lege stang heeft een voorstel geen zin.
          const max = state.lifts[lift] ?? 0;
          const suggested = roundDown((max / (1 + reps / 30)) * LIFT_EFFORT[w], 2.5);
          const weight = suggested >= 20 ? suggested : undefined;
          const note = test
            ? `Test: bouw op naar een zware set van ${reps}`
            : weight === undefined
              ? "Kies een gewicht waarmee je nog 2 herhalingen over hebt"
              : undefined;
          chosen.push({ position, item: item(lift, n, reps, "reps", note, weight) });
          tracked.push({ ex: lift, track: pattern, lift: true, sets: n, target: reps, unit: "reps" });
          used.add(lift);
          hadLift.add(pattern);
          seconds -= n * SET_SECONDS.lift;
          continue;
        }
      }

      // Lichaamsgewicht: de eerste keer op je niveau, de tweede keer een trede lager met meer herhalingen.
      const main = occurrence === 0 || (occurrence === 1 && hadLift.has(pattern));
      let found: ReturnType<typeof pick>;
      if (main) {
        found = pick(pattern, deload ? -1 : 0);
      } else {
        const at = locate(pattern, state.levels[pattern], equipment);
        const lower = at.ladder.rungs[at.rung - 1];
        found = lower && free(lower.ex) ? { rung: lower, step: lower.steps.length - 1, level: state.levels[pattern] } : null;
      }
      if (!found) continue;
      const unit = found.rung.unit ?? "reps";
      const target = found.rung.steps[found.step];
      // Links en rechts apart duurt langer.
      const perSet = SET_SECONDS.strength * (found.rung.side ? 1.5 : 1);
      if (seconds < 2 * perSet) continue;
      const delta = SET_DELTA[w][chosen.length === 0 ? 0 : 1];
      const sets = main && test ? 1 : Math.min(clamp(3 + delta + bonus, 2, 5), Math.floor(seconds / perSet));
      let note = found.rung.side ? "Per kant" : undefined;
      if (main && test) {
        note = unit === "sec" ? "Test: zo lang mogelijk" : "Test: zoveel mogelijk herhalingen";
        if (found.rung.side) note += ", per kant";
      }
      chosen.push({ position, item: item(found.rung.ex, sets, target, unit, note) });
      if (main) tracked.push({ ex: found.rung.ex, track: pattern, level: found.level, sets, target, unit });
      used.add(found.rung.ex);
      seconds -= sets * perSet;
    }
    strength.push(...chosen.sort((a, b) => a.position - b.position).map((c) => c.item));
  }

  // --- Skill: werk aan je eigen skill, of oefen de volgende trede van een ladder ---
  const skill: WorkoutItem[] = [];
  const skillMinutes = minutesOf("skill");
  if (skillMinutes > 0) {
    const budget = Math.max(2, Math.floor((skillMinutes * 60) / SET_SECONDS.skill));
    if (profile.skill !== "auto") {
      const track = SKILLS[profile.skill];
      const base = state.skills?.[profile.skill] ?? startOn(track.ladder, profile.level);
      const level = deload ? moveOnLadder(track.ladder, base, -1) : base;
      const rung = Math.max(0, track.ladder.rungs.findIndex((r) => r.ex === level.ex));
      const main = onLadder(track.ladder, rung, clamp(level.step, 0, track.ladder.rungs[rung].steps.length - 1));
      if (main) {
        used.add(main.rung.ex);
        const roomy = budget > 4;
        let left = budget;
        if (roomy && track.prep && free(track.prep[0])) {
          const [ex, amount, unit = "reps"] = track.prep;
          skill.push(item(ex, 1, amount, unit, "Voorbereiding"));
          used.add(ex);
          left--;
        }
        // De trede eronder als opbouw naar het echte werk.
        const below = track.ladder.rungs[track.ladder.rungs.indexOf(main.rung) - 1];
        if (roomy && !test && below && free(below.ex)) {
          const n = clamp(Math.round(budget * 0.25), 2, 3);
          const note = below.side ? "Opbouw, per kant" : "Opbouw";
          // Licht: de laagste stap, om erin te komen.
          skill.push(item(below.ex, n, below.steps[0], below.unit ?? "reps", note));
          used.add(below.ex);
          left -= n;
        }
        const unit = main.rung.unit ?? "reps";
        const target = main.rung.steps[main.step];
        const sets = test ? 1 : clamp(Math.round(budget * 0.45), 2, Math.min(6, left));
        const note = test
          ? unit === "sec"
            ? "Test: zo lang mogelijk"
            : "Test: zoveel mogelijk herhalingen"
          : "Rustig en strak; kwaliteit gaat voor";
        skill.push(item(main.rung.ex, sets, target, unit, main.rung.side ? `${note}, per kant` : note));
        tracked.push({ ex: main.rung.ex, track: "skill", skill: profile.skill, level: base, sets, target, unit });
        left -= sets;
        // Wat er over is gaat naar een ondersteunende oefening.
        const support = rotate(track.support.map(([ex, amount, unit]) => ({ ex, amount, unit })))[0];
        if (support && left >= 2) {
          skill.push(item(support.ex, Math.min(3, left), support.amount, support.unit ?? "reps", "Ondersteunend"));
          used.add(support.ex);
        }
      }
    } else {
      const patterns = patternsFor(focus, sameFocusBefore);
      const candidates = (["push", "pull", "legs"] as Pattern[]).filter((p) => patterns.includes(p));
      const sets = clamp(Math.round(budget * 0.5), 2, 5);
      for (let i = 0; i < candidates.length && !skill.length; i++) {
        const pattern = candidates[(i + dayIndex) % candidates.length];
        const at = locate(pattern, state.levels[pattern], equipment);
        const next = at.ladder.rungs[at.rung + 1];
        if (!next || !free(next.ex)) continue;
        const unit = next.unit ?? "reps";
        const amount = unit === "sec" ? Math.max(10, round5(next.steps[0] * 0.6)) : Math.max(2, Math.floor(next.steps[0] / 2));
        const note = next.side ? "Rustig en strak, per kant" : "Rustig en strak; kwaliteit gaat voor";
        skill.push(item(next.ex, sets, amount, unit, note));
        used.add(next.ex);
      }
      // Daarnaast (of in plaats daarvan) een houding.
      const left = budget - (skill.length ? sets : 0);
      if (left >= 2) {
        const strongEnough = locate("push", state.levels.push, equipment).rung >= 2;
        const holds = HOLDS.filter(([ex]) => free(ex) && (strongEnough || !ADVANCED_HOLDS.has(ex)));
        if (holds.length) {
          const [ex, amount, unit = "reps"] = holds[(dayIndex + week) % holds.length];
          skill.push(item(ex, clamp(left, 2, 4), amount, unit, "Rustig en strak; kwaliteit gaat voor"));
          used.add(ex);
        }
      }
    }
  }

  // --- Circuits: conditie als hoofdblok, of een korte finisher na de kracht ---
  const engineLevel = clamp(state.engine - (deload ? 1 : 0), 0, ENGINE_MAX);
  const circuit = (minutes: number, main: boolean): WorkoutItem[] => {
    if (minutes <= 0) return [];
    const goalRounds = main ? (profile.goal === "condition" ? 1 : 0) : profile.goal === "strength" ? -1 : 0;
    const rounds = clamp(Math.round(minutes / (main ? 4 : 3)) + ROUND_DELTA[w] + goalRounds, main ? 3 : 2, main ? 6 : 5);
    const count = clamp(Math.round((minutes * 60) / SET_SECONDS.circuit / rounds), main ? 3 : 2, main ? 5 : 4);
    const out: WorkoutItem[] = [];
    // Buik hoort erbij als die in deze sessie nog niet aan bod kwam.
    const withCore = !tracked.some((t) => t.track === "core");
    // Kies uit de zwaarste oefeningen die je aankunt en wissel per dag en week af.
    const pool = ENGINE.filter((e) => e.from <= engineLevel).reverse();
    const engineCount = Math.max(1, count - (withCore ? 1 : 0));
    for (const e of rotate(pool.slice(0, engineCount + 2)).slice(0, engineCount)) {
      const step = clamp(engineLevel - e.from, 0, e.steps.length - 1);
      const unit = e.unit ?? "reps";
      out.push(item(e.ex, rounds, e.steps[step], unit));
      tracked.push({ ex: e.ex, track: "engine", sets: rounds, target: e.steps[step], unit });
      used.add(e.ex);
    }
    if (withCore) {
      const core = pick("core", deload ? -1 : 0);
      if (core) {
        const unit = core.rung.unit ?? "reps";
        const target = core.rung.steps[core.step];
        out.push(item(core.rung.ex, rounds, target, unit));
        tracked.push({ ex: core.rung.ex, track: "core", level: core.level, sets: rounds, target, unit });
        used.add(core.rung.ex);
      }
    }
    return out;
  };
  const conditioning = circuit(minutesOf("conditioning"), true);
  const finisher = circuit(minutesOf("finisher"), false);

  // --- Mobiliteit: om de beurt heupen, rug, schouders en benen ---
  const mobility: WorkoutItem[] = [];
  const mobilityMinutes = minutesOf("mobility");
  if (mobilityMinutes > 0) {
    const rounds = mobilityMinutes >= 20 ? 2 : 1;
    const count = clamp(Math.round((mobilityMinutes * 60) / SET_SECONDS.mobility / rounds), 3, 8);
    for (let i = 0; i < count; i++) {
      const next = rotate(MOBILITY.filter((m) => m.area === AREA_ORDER[i]))[0] ?? rotate(MOBILITY)[0];
      if (!next) break;
      mobility.push(item(next.ex, rounds, next.side ? 45 : 60, "sec", next.side ? "Per kant" : undefined));
      used.add(next.ex);
    }
  }

  // --- Warming-up: een vrije flow van animal movements en yoga-achtige bewegingen ---
  const warmup: WorkoutItem[] = [];
  const warmupMinutes = minutesOf("warmup");
  if (warmupMinutes > 0) {
    const count = clamp(warmupMinutes, 3, 6);
    const rounds = Math.max(1, Math.round(warmupMinutes / count));
    const moves = FLOW.filter((m) => !(m.hard && profile.level === "beginner"));
    const yoga = rotate(moves.filter((m) => m.tag === "yoga"));
    const animal = rotate(moves.filter((m) => m.tag === "animal"));
    const yogaWanted = Math.ceil(count * 0.4);
    let y = 0;
    for (let i = 0; i < count; i++) {
      // Begin rustig met een yoga-achtige beweging en wissel daarna af; de meeste zijn animal movements.
      const calm = i % 2 === 0 && y < yogaWanted;
      const next = (calm ? yoga.shift() : animal.shift()) ?? yoga.shift() ?? animal.shift();
      if (!next) break;
      if (next.tag === "yoga") y++;
      warmup.push(item(next.ex, rounds, FLOW_SECONDS, "sec"));
      used.add(next.ex);
    }
  }

  const NOTES: Partial<Record<BlockType, string>> = {
    warmup: "Flow: beweeg vrij door deze bewegingen, zonder vaste volgorde of rust. Zie ze als suggestie; afvinken hoeft niet.",
    conditioning: "Circuit: doe de oefeningen na elkaar en rust pas na een hele ronde.",
    finisher: "Circuit: doe de oefeningen na elkaar en rust pas na een hele ronde.",
    mobility: "Adem rustig door en blijf uit de pijn.",
  };
  const items: Record<BlockType, WorkoutItem[]> = { warmup, skill, strength, conditioning, finisher, mobility };
  const blocks: Block[] = [];
  for (const { type, minutes } of timeBlocks) {
    if (items[type].length) blocks.push({ id: uid(), type, minutes, note: NOTES[type] ?? "", items: items[type] });
  }
  const metaBlocks = blocks.map((b) => ({ type: b.type, minutes: b.minutes ?? 0 }));

  // "Kracht · Barbell 2" als dezelfde soort sessie vaker in de week voorkomt.
  const repeats = weekKinds.filter((k) => k === kind).length > 1;
  const label = KIND_LABEL[kind] + (repeats ? ` ${countBefore(weekKinds, dayIndex) + 1}` : "");

  return {
    name: `Week ${week} · ${label}`,
    kind,
    focus,
    blocks,
    meta: { minutes: metaBlocks.reduce((sum, b) => sum + b.minutes, 0), test, items: tracked, blocks: metaBlocks },
  };
}

/** Alle dagen van een week, in de volgorde van het weekritme. */
export function buildWeek(profile: CoachProfile, state: CoachState, week: number): BuiltDay[] {
  const weekKinds = kindsOf(profile.rhythm);
  return weekKinds.map((_, dayIndex) => buildDay({ profile, state, week, dayIndex, weekKinds }));
}

/** De oefeningen waar de Coach uit kiest, gegroepeerd; voor "favoriet" en "niet doen". */
export function coachExerciseGroups(): { label: string; ids: string[] }[] {
  const ladder = (p: Pattern) => LADDERS[p].flatMap((l) => l.rungs.map((r) => r.ex));
  const skills = Object.values(SKILLS).flatMap((s) => [...s.ladder.rungs.map((r) => r.ex), ...s.support.map(([ex]) => ex)]);
  const groups = [
    { label: "Barbell", ids: Object.values(LIFTS).flat() },
    { label: "Duwen", ids: ladder("push") },
    { label: "Trekken", ids: ladder("pull") },
    { label: "Benen", ids: ladder("legs") },
    { label: "Billen en hamstrings", ids: ladder("hinge") },
    { label: "Buik en romp", ids: ladder("core") },
    { label: "Skill", ids: [...skills, ...HOLDS.map(([ex]) => ex)] },
    { label: "Warming-up", ids: FLOW.map((m) => m.ex) },
    { label: "Mobiliteit", ids: MOBILITY.map((m) => m.ex) },
    { label: "Conditie", ids: ENGINE.map((e) => e.ex) },
  ];
  // Elke oefening één keer, in de eerste groep waar hij voorkomt.
  const seen = new Set<string>();
  return groups.map((g) => ({
    label: g.label,
    ids: g.ids.filter((id) => (seen.has(id) ? false : (seen.add(id), true))),
  }));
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

/** De stand na een week: niveaus, conditie, skills en barbell-gewichten bijgesteld op wat je deed. */
export function advance(state: CoachState, results: DayResult[]): CoachState {
  const byTrack = new Map<Pattern | "engine", number[]>();
  const byLift = new Map<string, { signals: number[]; best: number }>();
  const bySkill = new Map<Exclude<CoachSkill, "auto">, { signals: number[]; level: Level }>();

  for (const day of results) {
    for (const tracked of day.meta.items) {
      const s = signal(tracked, day.rating, day.logged);
      if (s === null) continue;
      if (tracked.track === "skill") {
        if (!tracked.skill || !tracked.level) continue;
        const entry = bySkill.get(tracked.skill) ?? { signals: [], level: tracked.level };
        entry.signals.push(s);
        bySkill.set(tracked.skill, entry);
        continue;
      }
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

  const skills = { ...state.skills };
  for (const [id, { signals, level }] of bySkill) {
    skills[id] = moveOnLadder(SKILLS[id].ladder, skills[id] ?? level, combine(signals));
  }

  return { levels, engine: clamp(state.engine + combine(byTrack.get("engine") ?? []), 0, ENGINE_MAX), lifts, skills };
}

// --- Hulpjes ------------------------------------------------------------------

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
const round5 = (n: number) => Math.round(n / 5) * 5;
const round1 = (n: number) => Math.round(n * 10) / 10;
const roundDown = (n: number, to: number) => Math.floor(n / to) * to;
