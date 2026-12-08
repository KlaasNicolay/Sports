import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KIND_LABEL, WEEKDAYS, phaseLabel } from "../../shared/coach";
import type {
  BlockType,
  CoachDay,
  CoachGoal,
  CoachKind,
  CoachLevel,
  CoachPlan,
  CoachRating,
  CoachSkill,
  CoachTemplates,
} from "../../shared/types";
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

/** Maandag is 0, net als in het weekritme. */
export const todayWeekday = () => (new Date().getDay() + 6) % 7;

export const WEEKDAY_SHORT = WEEKDAYS.map((d) => d.slice(0, 2));

/** "Vandaag" of de naam van de weekdag. */
export const dayLabel = (day: CoachDay) => (day.weekday === todayWeekday() ? "Vandaag" : WEEKDAYS[day.weekday]);

export const dayTitle = (day: CoachDay) => `${dayLabel(day)} · ${KIND_LABEL[day.kind]}`;

/** Korte naam voor in de weekstrook, waar elke dag maar een smalle kolom heeft. */
export const KIND_SHORT: Record<CoachKind, string> = {
  barbell: "Barbell",
  bodyweight: "Bodyweight",
  mobility: "Mobiliteit",
  conditioning: "Conditie",
};

/** De kleur van een soort sessie: die van het blok waar hij om draait. */
export const KIND_BLOCK: Record<CoachKind, BlockType> = {
  barbell: "strength",
  bodyweight: "strength",
  mobility: "mobility",
  conditioning: "conditioning",
};

export const KIND_NOTE: Record<CoachKind, string> = {
  barbell: "Squat, deadlift, bench en press, aangevuld met bodyweight",
  bodyweight: "Kracht met je eigen lichaam: duwen, trekken, benen, romp",
  mobility: "Rustige sessie voor heupen, rug en schouders",
  conditioning: "Circuit op tempo, kort en pittig",
};

export const TEMPLATE_TEXT: Record<keyof CoachTemplates, { label: string; note: string }> = {
  strength: { label: "Krachttraining", note: "Voor je barbell- en bodyweightdagen" },
  mobility: { label: "Mobiliteit", note: "De rustige sessie" },
  conditioning: { label: "Conditie", note: "De korte, pittige sessie" },
};

export const SKILL_TEXT: Record<CoachSkill, { label: string; note: string }> = {
  handstand: { label: "Handstand", note: "Van pike hold via de muur naar vrijstaand" },
  lsit: { label: "L-sit", note: "Van tuck sit naar gestrekte benen" },
  auto: { label: "Coach kiest", note: "De volgende stap van je sterkste oefening, plus een hold" },
};

/**
 * De training die nu aan de beurt is: die van vandaag, anders de eerstvolgende
 * deze week, anders wat er nog openstaat.
 */
export function nextOpenDay(plan: CoachPlan): CoachDay | null {
  const open = plan.days.filter((d) => !d.sessionId);
  const today = todayWeekday();
  return open.find((d) => d.weekday === today) ?? open.find((d) => d.weekday > today) ?? open[0] ?? null;
}
