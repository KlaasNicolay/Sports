// Types die de Worker (API) en de webapp delen. De Swift-modellen in
// apple/OpbouwKit volgen dezelfde vorm.

export type Category = "gymnastics" | "bodyweight" | "barbell" | "mobility" | "other";
export type Measure = "weight_reps" | "reps" | "time";
export type BlockType = "warmup" | "skill" | "strength" | "finisher" | "mobility" | "conditioning";
export type Visibility = "private" | "followers";
export type Source = "web" | "ios" | "watch";

export const CATEGORIES: Category[] = ["gymnastics", "bodyweight", "barbell", "mobility", "other"];
export const MEASURES: Measure[] = ["weight_reps", "reps", "time"];
export const BLOCK_TYPES: BlockType[] = ["warmup", "skill", "strength", "finisher", "mobility", "conditioning"];

export interface User {
  id: string;
  name: string;
  handle: string;
}

export interface Me extends User {
  email: string;
  defaultVisibility: Visibility;
}

export interface Exercise {
  id: string;
  name: string;
  category: Category;
  measure: Measure;
  /** true voor oefeningen die de gebruiker zelf heeft toegevoegd */
  custom: boolean;
}

/** Eén set: doel (in een training) of resultaat (in een gelogde sessie). */
export interface SetValues {
  reps?: number | null;
  weightKg?: number | null;
  timeSec?: number | null;
}

export interface WorkoutItem {
  id: string;
  exerciseId: string;
  sets: SetValues[];
  note?: string;
}

export interface Block {
  id: string;
  type: BlockType;
  /** Tijdblok: hoeveel minuten je voor dit blok uittrekt. Leeg = geen tijdslimiet. */
  minutes?: number | null;
  note?: string;
  items: WorkoutItem[];
}

export interface Workout {
  id: string;
  programId: string | null;
  name: string;
  position: number;
  blocks: Block[];
  updatedAt: string;
}

export interface Program {
  id: string;
  name: string;
  description: string;
  position: number;
  updatedAt: string;
}

export type PrKind = "weight" | "e1rm" | "reps" | "time";

export interface Pr {
  exerciseId: string;
  exerciseName: string;
  kind: PrKind;
  value: number;
  previous: number;
}

export interface LoggedSet extends SetValues {
  exerciseId: string;
  blockType: BlockType;
  /** volgorde van de oefening binnen de training */
  position: number;
  setIndex: number;
}

/** Wat een client opstuurt om een training op te slaan (PUT /api/sessions/:id). */
export interface SessionInput {
  workoutId?: string | null;
  name: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  avgHr?: number | null;
  maxHr?: number | null;
  kcal?: number | null;
  source: Source;
  notes?: string;
  visibility: Visibility;
  sets: LoggedSet[];
}

export interface SessionExerciseSummary {
  exerciseId: string;
  name: string;
  measure: Measure;
  sets: number;
  /** beste set, bv. "5 × 100 kg" */
  best: SetValues;
}

export interface SessionSummary {
  id: string;
  user: User;
  workoutId: string | null;
  name: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  avgHr: number | null;
  maxHr: number | null;
  kcal: number | null;
  source: Source;
  notes: string;
  visibility: Visibility;
  prs: Pr[];
  volumeKg: number;
  setCount: number;
  kudosCount: number;
  hasKudos: boolean;
  commentCount: number;
  exercises: SessionExerciseSummary[];
}

export interface SessionItem {
  exerciseId: string;
  name: string;
  category: Category;
  measure: Measure;
  blockType: BlockType;
  position: number;
  sets: SetValues[];
}

export interface Comment {
  id: string;
  user: User;
  body: string;
  createdAt: string;
}

export interface SessionDetail extends SessionSummary {
  items: SessionItem[];
  comments: Comment[];
  kudos: User[];
}

export interface ExerciseStatRow {
  exercise: Exercise;
  sessions: number;
  lastAt: string;
  maxWeightKg: number | null;
  e1rmKg: number | null;
  maxReps: number | null;
  maxTimeSec: number | null;
}

export interface ExerciseHistoryEntry {
  sessionId: string;
  sessionName: string;
  date: string;
  sets: SetValues[];
  volumeKg: number;
  topWeightKg: number | null;
  e1rmKg: number | null;
  totalReps: number;
  bestReps: number | null;
  bestTimeSec: number | null;
}

export interface PrRecord {
  value: number;
  date: string;
  sessionId: string;
  /** bij een gewichts-PR: het aantal herhalingen van die set */
  reps?: number | null;
}

export interface ExerciseStats {
  exercise: Exercise;
  history: ExerciseHistoryEntry[];
  prs: {
    weight: PrRecord | null;
    e1rm: PrRecord | null;
    reps: PrRecord | null;
    time: PrRecord | null;
    volume: PrRecord | null;
  };
}

export interface UserProfile {
  user: User;
  isMe: boolean;
  isFollowing: boolean;
  followsMe: boolean;
  followers: number;
  following: number;
  sessionCount: number;
  sessions: SessionSummary[];
}

export interface UserListEntry extends User {
  isFollowing: boolean;
}

export interface Friends {
  following: UserListEntry[];
  followers: UserListEntry[];
}

// --- Coach --------------------------------------------------------------------

export type CoachGoal = "strength" | "general" | "condition";
export type CoachLevel = "beginner" | "intermediate" | "advanced";
/** Materiaal dat je hebt: een pull-up-bar en/of een barbell met gewichten. */
export type CoachEquipment = "bar" | "barbell";
/** Het soort sessie op een dag in je weekritme. */
export type CoachKind = "barbell" | "bodyweight" | "mobility" | "conditioning";
/** Welk deel van het lichaam een krachtsessie traint. `conditioning` komt alleen nog in oude plannen voor. */
export type CoachFocus = "full" | "upper" | "lower" | "conditioning";
/** De skill waar je in het skillblok aan werkt; bij `auto` kiest de Coach. */
export type CoachSkill = "auto" | "handstand" | "lsit";
/** Bewegingspatronen; ook te kiezen als "extra aandacht". */
export type CoachPattern = "push" | "pull" | "legs" | "hinge" | "core";
export type CoachRating = "easy" | "good" | "hard";

export const COACH_GOALS: CoachGoal[] = ["strength", "general", "condition"];
export const COACH_LEVELS: CoachLevel[] = ["beginner", "intermediate", "advanced"];
export const COACH_EQUIPMENT: CoachEquipment[] = ["bar", "barbell"];
export const COACH_KINDS: CoachKind[] = ["barbell", "bodyweight", "mobility", "conditioning"];
export const COACH_SKILLS: CoachSkill[] = ["handstand", "lsit", "auto"];
export const COACH_PATTERNS: CoachPattern[] = ["push", "pull", "legs", "hinge", "core"];
export const COACH_RATINGS: CoachRating[] = ["easy", "good", "hard"];

/** Eén vaste trainingsdag in de week. `weekday`: 0 = maandag … 6 = zondag. */
export interface CoachSlot {
  weekday: number;
  kind: CoachKind;
}

/** Minuten per blok; 0 betekent dat het blok niet in de sessie zit. */
export type CoachTemplate = Partial<Record<BlockType, number>>;

/** De sessie-opbouw per soort sessie. Barbell en bodyweight delen de opbouw van een krachtsessie. */
export interface CoachTemplates {
  strength: CoachTemplate;
  mobility: CoachTemplate;
  conditioning: CoachTemplate;
}

/** Wat je de Coach vertelt: wie je bent, je weekritme, je sessie-opbouw en je voorkeuren. */
export interface CoachProfile {
  goal: CoachGoal;
  level: CoachLevel;
  equipment: CoachEquipment[];
  /** Je weekritme, gesorteerd op dag; hooguit één sessie per dag. */
  rhythm: CoachSlot[];
  templates: CoachTemplates;
  skill: CoachSkill;
  /** Patronen die extra aandacht krijgen (hooguit twee). */
  focus: CoachPattern[];
  /** Oefeningen die je graag doet; de Coach kiest ze waar dat kan. */
  favorites: string[];
  /** Oefeningen die je niet wilt of kunt doen; de Coach slaat ze altijd over. */
  excluded: string[];
}

/** Aanpassingen voor één dag ("Sessie aanpassen"). */
export interface CoachDayOptions {
  shorter: boolean;
  noEquipment: boolean;
  /** Oefeningen die je op deze dag niet wilt doen; de Coach kiest een alternatief. */
  avoid: string[];
}

export interface CoachDay {
  id: string;
  dayIndex: number;
  /** De dag waarop deze sessie gepland staat: 0 = maandag … 6 = zondag. Te verschuiven binnen de week. */
  weekday: number;
  kind: CoachKind;
  focus: CoachFocus;
  /** De training in het Coach-programma; staat ook gewoon bij Programma's. */
  workoutId: string;
  name: string;
  /** Geplande duur in minuten: de som van de tijdblokken. */
  minutes: number;
  /** De tijdblokken van deze sessie, in volgorde. */
  blocks: { type: BlockType; minutes: number }[];
  /** true in de testweek */
  test: boolean;
  options: CoachDayOptions;
  /** De gelogde training, zodra deze dag gedaan is. */
  sessionId: string | null;
  rating: CoachRating | null;
}

export interface CoachPlan {
  id: string;
  status: "active" | "done";
  profile: CoachProfile;
  week: number;
  weeks: number;
  programId: string;
  startedAt: string;
  /** De dagen van de huidige week, op volgorde van de week. */
  days: CoachDay[];
  /** Aantal trainingen dat je in dit programma hebt gedaan. */
  sessionsDone: number;
}
