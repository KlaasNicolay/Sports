import type {
  Block,
  BlockType,
  Exercise,
  LoggedSet,
  Measure,
  SessionItem,
  SetValues,
  Workout,
  WorkoutItem,
} from "../../shared/types";

export const uid = () => crypto.randomUUID();

/** Startwaarden per blok, zodat een nieuwe oefening meteen bruikbaar is. */
const DEFAULTS: Record<BlockType, { sets: number; reps: number; timeSec: number }> = {
  warmup: { sets: 2, reps: 10, timeSec: 30 },
  skill: { sets: 4, reps: 3, timeSec: 20 },
  strength: { sets: 5, reps: 5, timeSec: 30 },
  finisher: { sets: 3, reps: 12, timeSec: 45 },
  mobility: { sets: 2, reps: 8, timeSec: 60 },
  conditioning: { sets: 3, reps: 12, timeSec: 45 },
};

export function defaultSet(type: BlockType, measure: Measure): SetValues {
  const d = DEFAULTS[type];
  return measure === "time" ? { timeSec: d.timeSec } : { reps: d.reps };
}

export function newItem(type: BlockType, exercise: Exercise): WorkoutItem {
  const set = defaultSet(type, exercise.measure);
  return {
    id: uid(),
    exerciseId: exercise.id,
    sets: Array.from({ length: DEFAULTS[type].sets }, () => ({ ...set })),
  };
}

export const newBlock = (type: BlockType): Block => ({ id: uid(), type, note: "", items: [] });

export function emptyWorkout(programId: string | null): Workout {
  return {
    id: uid(),
    programId,
    name: "",
    position: 0,
    updatedAt: "",
    blocks: [newBlock("warmup"), newBlock("skill"), newBlock("strength"), newBlock("finisher")],
  };
}

export const itemCount = (w: Workout) => w.blocks.reduce((n, b) => n + b.items.length, 0);

/** Zijn alle sets van een oefening gelijk? Dan volstaat de korte invoer "5 × 5 × 80 kg". */
export function uniform(sets: SetValues[]): boolean {
  return sets.every(
    (s) =>
      (s.reps ?? null) === (sets[0].reps ?? null) &&
      (s.weightKg ?? null) === (sets[0].weightKg ?? null) &&
      (s.timeSec ?? null) === (sets[0].timeSec ?? null),
  );
}

// --- Lopende training -------------------------------------------------------

export interface ActiveSet extends SetValues {
  done: boolean;
}

export interface ActiveItem {
  id: string;
  exerciseId: string;
  blockType: BlockType;
  note?: string;
  /** Uitleg en tijd van het blok waar de oefening uit komt; staan één keer boven het blok. */
  blockNote?: string;
  blockMinutes?: number | null;
  sets: ActiveSet[];
}

/** Een training die bezig is. Staat in localStorage tot hij is afgerond. */
export interface ActiveSession {
  id: string;
  workoutId: string | null;
  name: string;
  startedAt: string;
  items: ActiveItem[];
  /** De klok van een tijdblok: welk blok (op volgorde) en wanneer hij afloopt. */
  blockTimer?: { group: number; endsAt: string } | null;
}

const ACTIVE_KEY = "opbouw.active";

export function loadActive(): ActiveSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    return raw ? (JSON.parse(raw) as ActiveSession) : null;
  } catch {
    return null;
  }
}

export function storeActive(session: ActiveSession | null): void {
  if (session) localStorage.setItem(ACTIVE_KEY, JSON.stringify(session));
  else localStorage.removeItem(ACTIVE_KEY);
}

export function startSession(workout: Workout | null): ActiveSession {
  return {
    id: uid(),
    workoutId: workout?.id ?? null,
    name: workout?.name ?? "Vrije training",
    startedAt: new Date().toISOString(),
    items: (workout?.blocks ?? []).flatMap((b) =>
      b.items.map((it) => ({
        id: uid(),
        exerciseId: it.exerciseId,
        blockType: b.type,
        note: it.note || "",
        blockNote: b.note || "",
        blockMinutes: b.minutes ?? null,
        sets: it.sets.map((s) => ({ ...s, done: false })),
      })),
    ),
  };
}

/** Alleen afgevinkte sets tellen mee in de opgeslagen training. */
export function loggedSets(session: ActiveSession): LoggedSet[] {
  const out: LoggedSet[] = [];
  let position = 0;
  for (const item of session.items) {
    const done = item.sets.filter((s) => s.done);
    if (!done.length) continue;
    done.forEach((s, setIndex) =>
      out.push({
        exerciseId: item.exerciseId,
        blockType: item.blockType,
        position,
        setIndex,
        reps: s.reps ?? null,
        weightKg: s.weightKg ?? null,
        timeSec: s.timeSec ?? null,
      }),
    );
    position++;
  }
  return out;
}

/** Maakt van een gelogde training (van jezelf of een vriend) een nieuwe training om te bewaren. */
export function blocksFromSession(items: SessionItem[], exerciseId: (item: SessionItem) => string): Block[] {
  const blocks: Block[] = [];
  for (const item of items) {
    let block = blocks[blocks.length - 1];
    if (!block || block.type !== item.blockType) blocks.push((block = newBlock(item.blockType)));
    block.items.push({
      id: uid(),
      exerciseId: exerciseId(item),
      sets: item.sets.map((s) => ({ reps: s.reps, weightKg: s.weightKg, timeSec: s.timeSec })),
    });
  }
  return blocks;
}

// --- Voorbeeldprogramma -----------------------------------------------------

type Row = [exerciseId: string, sets: number, values: SetValues];

function block(type: BlockType, rows: Row[], note = ""): Block {
  return {
    id: uid(),
    type,
    note,
    items: rows.map(([exerciseId, n, values]) => ({
      id: uid(),
      exerciseId,
      sets: Array.from({ length: n }, () => ({ ...values })),
    })),
  };
}

/** Een compleet programma van drie dagen, als startpunt om aan te passen. */
export function sampleProgram(): { name: string; workouts: Pick<Workout, "name" | "blocks">[] } {
  return {
    name: "Kracht & skill · 3 dagen",
    workouts: [
      {
        name: "Dag A · Squat & pull",
        blocks: [
          block("warmup", [
            ["bw-air-squat", 2, { reps: 15 }],
            ["gy-dead-hang", 2, { timeSec: 30 }],
          ]),
          block("skill", [["gy-strict-pull-up", 5, { reps: 3 }]]),
          block("strength", [
            ["bb-back-squat", 5, { reps: 5, weightKg: 60 }],
            ["bb-barbell-row", 4, { reps: 8, weightKg: 40 }],
          ]),
          block("finisher", [
            ["bw-burpee", 3, { reps: 12 }],
            ["bw-plank", 3, { timeSec: 45 }],
          ]),
        ],
      },
      {
        name: "Dag B · Press & handstand",
        blocks: [
          block("warmup", [
            ["bw-push-up", 2, { reps: 10 }],
            ["gy-hollow-hold", 2, { timeSec: 30 }],
          ]),
          block("skill", [["gy-handstand-hold", 5, { timeSec: 20 }]]),
          block("strength", [
            ["bb-strict-press", 5, { reps: 5, weightKg: 35 }],
            ["bb-bench-press", 4, { reps: 6, weightKg: 50 }],
          ]),
          block("finisher", [
            ["gy-ring-row", 3, { reps: 12 }],
            ["bw-sit-up", 3, { reps: 20 }],
          ]),
        ],
      },
      {
        name: "Dag C · Deadlift & olympisch",
        blocks: [
          block("warmup", [
            ["bw-lunge", 2, { reps: 12 }],
            ["bw-glute-bridge", 2, { reps: 15 }],
          ]),
          block("skill", [["bb-power-clean", 5, { reps: 2, weightKg: 40 }]]),
          block("strength", [
            ["bb-deadlift", 5, { reps: 3, weightKg: 80 }],
            ["bb-front-squat", 3, { reps: 5, weightKg: 50 }],
          ]),
          block("finisher", [
            ["gy-toes-to-bar", 3, { reps: 8 }],
            ["bw-double-under", 3, { reps: 30 }],
          ]),
        ],
      },
    ],
  };
}
