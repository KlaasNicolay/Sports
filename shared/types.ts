// Types die de Worker (API) en de webapp delen. De Swift-modellen in
// apple/OpbouwKit volgen dezelfde vorm.

export type Category = "gymnastics" | "bodyweight" | "barbell" | "other";
export type Measure = "weight_reps" | "reps" | "time";
export type BlockType = "warmup" | "skill" | "strength" | "finisher";
export type Visibility = "private" | "followers";
export type Source = "web" | "ios" | "watch";

export const CATEGORIES: Category[] = ["gymnastics", "bodyweight", "barbell", "other"];
export const MEASURES: Measure[] = ["weight_reps", "reps", "time"];
export const BLOCK_TYPES: BlockType[] = ["warmup", "skill", "strength", "finisher"];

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
