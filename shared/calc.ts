import type { SetValues } from "./types";

/**
 * Geschatte 1RM volgens Epley. Alleen zinvol tot ongeveer 12 herhalingen;
 * daarboven geven we null terug zodat lange sets de grafiek niet vertekenen.
 * De SQL in worker/src/routes/stats.ts gebruikt dezelfde formule.
 */
export function e1rm(weightKg: number | null | undefined, reps: number | null | undefined): number | null {
  if (!weightKg || !reps || weightKg <= 0 || reps < 1 || reps > 12) return null;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export function setVolume(s: SetValues): number {
  return (s.reps ?? 0) * (s.weightKg ?? 0);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
