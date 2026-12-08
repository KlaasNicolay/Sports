import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { phaseLabel } from "../../shared/coach";
import type { CoachDay, CoachGoal, CoachLevel, CoachPlan, CoachRating } from "../../shared/types";
import { api } from "./api";

export function useCoach() {
  return useQuery({ queryKey: ["coach"], queryFn: api.coach });
}

/**
 * Een wijziging aan het plan. De Coach past daarbij trainingen aan, dus de
 * lijst met programma's wordt opnieuw opgehaald voordat de knop weer vrijkomt.
 */
export function useCoachMutation<T>(fn: (input: T) => Promise<CoachPlan | null>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (plan) => {
      qc.setQueryData(["coach"], plan);
      await qc.invalidateQueries({ queryKey: ["programs"] });
    },
  });
}

export const GOAL_TEXT: Record<CoachGoal, { label: string; note: string }> = {
  strength: { label: "Sterker worden", note: "Zwaardere varianten, minder herhalingen, meer rust" },
  general: { label: "Allround fit", note: "Kracht en conditie in balans" },
  condition: { label: "Conditie opbouwen", note: "Meer rondes en tempo, kracht op onderhoud" },
};

export const LEVEL_TEXT: Record<CoachLevel, { label: string; note: string }> = {
  beginner: { label: "Beginner", note: "Ik begin net, of weer opnieuw" },
  intermediate: { label: "Gemiddeld", note: "Push-ups en squats gaan goed" },
  advanced: { label: "Gevorderd", note: "Pull-ups en dips zijn geen probleem" },
};

export const RATING_LABEL: Record<CoachRating, string> = {
  easy: "Te licht",
  good: "Goed",
  hard: "Te zwaar",
};

/** Wat de Coach in elke fase van je vraagt. */
const PHASE_NOTE: Record<string, string> = {
  Instap: "Rustig beginnen. Jij leert de oefeningen, de Coach leert jou kennen.",
  Opbouw: "Elke week iets meer werk: extra sets en herhalingen.",
  Herstel: "Bewust een lichtere week, zodat je sterker terugkomt.",
  Intensiteit: "Zwaardere varianten en minder herhalingen per set.",
  Testweek: "Laat zien wat je hebt opgebouwd: één set, alles geven.",
};

export const phaseNote = (week: number) => PHASE_NOTE[phaseLabel(week)] ?? "";

/**
 * Relatieve zwaarte per week, voor de trap bovenaan de Coach. Volgt het
 * schema: opbouwen, een herstelweek, intensiteit en dan testen.
 */
export const WEEK_LOAD = [45, 60, 75, 50, 80, 90, 100, 65];

export const dayTitle = (day: CoachDay) => `Dag ${day.dayIndex + 1}`;

export const nextOpenDay = (plan: CoachPlan) => plan.days.find((d) => !d.sessionId) ?? null;
