import type {
  CoachPlan,
  CoachProfile,
  CoachRating,
  Comment,
  Exercise,
  ExerciseStatRow,
  ExerciseStats,
  Friends,
  Me,
  Program,
  SessionDetail,
  SessionInput,
  SessionSummary,
  UserListEntry,
  UserProfile,
  Workout,
} from "../../shared/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, json?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: json === undefined ? undefined : { "Content-Type": "application/json" },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(0, "Geen verbinding. Controleer je internet en probeer het opnieuw.");
  }
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? "Er ging iets mis. Probeer het opnieuw.");
  return data as T;
}

export interface OverviewRow {
  id: string;
  startedAt: string;
  durationSec: number;
  kcal: number | null;
  avgHr: number | null;
  volumeKg: number;
  setCount: number;
  prCount: number;
}

export interface SessionPage {
  sessions: SessionSummary[];
  hasMore: boolean;
}

const before = (cursor?: string) => (cursor ? `?before=${encodeURIComponent(cursor)}` : "");

export const api = {
  me: () => call<{ user: Me }>("GET", "/me").then((r) => r.user),
  register: (input: { email: string; password: string; name: string; handle: string }) =>
    call<{ user: Me }>("POST", "/auth/register", input).then((r) => r.user),
  login: (input: { email: string; password: string }) =>
    call<{ user: Me }>("POST", "/auth/login", input).then((r) => r.user),
  resetPassword: (input: { token: string; password: string }) =>
    call<{ user: Me }>("POST", "/auth/reset", input).then((r) => r.user),
  logout: () => call("POST", "/auth/logout"),
  updateMe: (input: Partial<Pick<Me, "name" | "handle" | "defaultVisibility">>) =>
    call<{ user: Me }>("PATCH", "/me", input).then((r) => r.user),
  deviceToken: (label: "ios" | "watch") =>
    call<{ token: string }>("POST", "/auth/device-token", { label }).then((r) => r.token),

  exercises: () => call<{ exercises: Exercise[] }>("GET", "/exercises").then((r) => r.exercises),
  createExercise: (input: Pick<Exercise, "name" | "category" | "measure">) =>
    call<{ exercise: Exercise }>("POST", "/exercises", input).then((r) => r.exercise),
  deleteExercise: (id: string) => call("DELETE", `/exercises/${id}`),

  programs: () => call<{ programs: Program[]; workouts: Workout[] }>("GET", "/programs"),
  createProgram: (name: string) =>
    call<{ program: Program }>("POST", "/programs", { name }).then((r) => r.program),
  updateProgram: (id: string, input: { name?: string; description?: string }) =>
    call<{ program: Program }>("PATCH", `/programs/${id}`, input).then((r) => r.program),
  deleteProgram: (id: string) => call("DELETE", `/programs/${id}`),
  saveWorkout: (id: string, input: Pick<Workout, "name" | "programId" | "blocks">) =>
    call<{ workout: Workout }>("PUT", `/workouts/${id}`, input).then((r) => r.workout),
  deleteWorkout: (id: string) => call("DELETE", `/workouts/${id}`),

  feed: (cursor?: string) => call<SessionPage>("GET", `/feed${before(cursor)}`),
  sessions: (cursor?: string) => call<SessionPage>("GET", `/sessions${before(cursor)}`),
  session: (id: string) => call<{ session: SessionDetail }>("GET", `/sessions/${id}`).then((r) => r.session),
  saveSession: (id: string, input: SessionInput) =>
    call<{ session: SessionSummary }>("PUT", `/sessions/${id}`, input).then((r) => r.session),
  patchSession: (
    id: string,
    input: Partial<Pick<SessionInput, "name" | "notes" | "visibility" | "avgHr" | "maxHr" | "kcal">>,
  ) => call<{ session: SessionSummary }>("PATCH", `/sessions/${id}`, input).then((r) => r.session),
  deleteSession: (id: string) => call("DELETE", `/sessions/${id}`),
  kudos: (id: string, on: boolean) => call(on ? "POST" : "DELETE", `/sessions/${id}/kudos`),
  comment: (id: string, body: string) =>
    call<{ comment: Comment }>("POST", `/sessions/${id}/comments`, { body }).then((r) => r.comment),
  deleteComment: (id: string) => call("DELETE", `/comments/${id}`),

  overview: (from: string) =>
    call<{ sessions: OverviewRow[] }>("GET", `/stats/overview?from=${encodeURIComponent(from)}`).then(
      (r) => r.sessions,
    ),
  exerciseStats: () => call<{ exercises: ExerciseStatRow[] }>("GET", "/stats/exercises").then((r) => r.exercises),
  exerciseDetail: (id: string) => call<ExerciseStats>("GET", `/stats/exercises/${id}`),

  searchUsers: (q: string) =>
    call<{ users: UserListEntry[] }>("GET", `/users?q=${encodeURIComponent(q)}`).then((r) => r.users),
  friends: () => call<Friends>("GET", "/friends"),
  profile: (handle: string) => call<UserProfile>("GET", `/users/${handle}`),
  follow: (id: string, on: boolean) => call(on ? "POST" : "DELETE", `/users/${id}/follow`),

  coach: () => call<{ plan: CoachPlan | null }>("GET", "/coach").then((r) => r.plan),
  startCoach: (input: CoachProfile & { carry?: boolean }) =>
    call<{ plan: CoachPlan }>("POST", "/coach", input).then((r) => r.plan),
  updateCoach: (input: Partial<CoachProfile>) => call<{ plan: CoachPlan }>("PATCH", "/coach", input).then((r) => r.plan),
  stopCoach: () => call("DELETE", "/coach"),
  coachNext: (week: number) => call<{ plan: CoachPlan }>("POST", "/coach/next", { week }).then((r) => r.plan),
  rateCoachDay: (id: string, rating: CoachRating) =>
    call<{ plan: CoachPlan }>("POST", `/coach/days/${id}/rating`, { rating }).then((r) => r.plan),
  moveCoachDay: (id: string, weekday: number) =>
    call<{ plan: CoachPlan }>("POST", `/coach/days/${id}/move`, { weekday }).then((r) => r.plan),
  adaptCoachDay: (id: string, input: { shorter?: boolean; noEquipment?: boolean; swap?: string; reset?: boolean }) =>
    call<{ plan: CoachPlan }>("POST", `/coach/days/${id}/adapt`, input).then((r) => r.plan),
};
