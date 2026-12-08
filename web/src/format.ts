import type { BlockType, Category, Measure, Pr, SetValues } from "../../shared/types";

export const BLOCK_LABEL: Record<BlockType, string> = {
  warmup: "Warming-up",
  skill: "Skill",
  strength: "Kracht",
  finisher: "Finisher",
  mobility: "Mobiliteit",
  conditioning: "Conditie",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  gymnastics: "Gymnastics",
  bodyweight: "Bodyweight",
  barbell: "Barbell",
  mobility: "Mobiliteit",
  other: "Overig",
};

export const MEASURE_LABEL: Record<Measure, string> = {
  weight_reps: "Gewicht × herhalingen",
  reps: "Herhalingen",
  time: "Tijd",
};

const nf = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 0 });

export const num = (n: number) => nf.format(n);
export const kg = (n: number) => `${nf.format(n)} kg`;

/** Volume: onder een ton in kg, daarboven in ton. */
export function volume(kgTotal: number): string {
  if (kgTotal >= 10_000) return `${nf.format(kgTotal / 1000)} t`;
  return `${nf0.format(kgTotal)} kg`;
}

/** Aslabels voor volume: één eenheid voor de hele as, afhankelijk van de hoogste waarde. */
export function volumeAxis(maxKg: number): (v: number) => string {
  return maxKg >= 10_000 ? (v) => `${nf.format(v / 1000)} t` : (v) => `${nf0.format(v)} kg`;
}

export function duration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} u ${rest} min` : `${h} u`;
}

/** Stopwatch-notatie: 1:05 of 1:02:07. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function seconds(sec: number): string {
  if (sec < 60) return `${sec} s`;
  return clock(sec);
}

export function setText(measure: Measure, s: SetValues): string {
  if (measure === "time") return s.timeSec ? seconds(s.timeSec) : "–";
  if (measure === "reps") return s.reps ? `${s.reps}×` : "–";
  if (!s.reps) return "–";
  return s.weightKg ? `${s.reps} × ${kg(s.weightKg)}` : `${s.reps}×`;
}

/** Vat een rij sets samen: "5 × 5 × 80 kg" als ze gelijk zijn, anders "5/3/1 × 100 kg" of het aantal. */
export function setsText(measure: Measure, sets: SetValues[]): string {
  if (!sets.length) return "";
  const same = (pick: (s: SetValues) => number | null | undefined) => sets.every((s) => pick(s) === pick(sets[0]));
  const n = sets.length;
  if (measure === "time") {
    return same((s) => s.timeSec) ? `${n} × ${seconds(sets[0].timeSec ?? 0)}` : `${n} sets`;
  }
  const reps = same((s) => s.reps) ? String(sets[0].reps ?? 0) : sets.map((s) => s.reps ?? 0).join("/");
  const head = same((s) => s.reps) ? `${n} × ${reps}` : reps;
  if (measure === "reps") return head;
  if (same((s) => s.weightKg)) return sets[0].weightKg ? `${head} × ${kg(sets[0].weightKg)}` : head;
  const weights = sets.map((s) => s.weightKg ?? 0);
  return `${head} × ${num(Math.min(...weights))}–${kg(Math.max(...weights))}`;
}

export function prText(pr: Pr): string {
  switch (pr.kind) {
    case "weight":
      return `${pr.exerciseName} ${kg(pr.value)}`;
    case "e1rm":
      return `${pr.exerciseName} 1RM ≈ ${kg(pr.value)}`;
    case "reps":
      return `${pr.exerciseName} ${pr.value}×`;
    case "time":
      return `${pr.exerciseName} ${seconds(pr.value)}`;
  }
}

const dayFmt = new Intl.DateTimeFormat("nl-NL", { weekday: "short", day: "numeric", month: "short" });
const dayYearFmt = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("nl-NL", { hour: "2-digit", minute: "2-digit" });

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** "Vandaag 18:04", "Gisteren 07:30", "di 3 nov" of "3 nov 2025". */
export function when(iso: string): string {
  const d = new Date(iso);
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86_400_000);
  if (days === 0) return `Vandaag ${timeFmt.format(d)}`;
  if (days === 1) return `Gisteren ${timeFmt.format(d)}`;
  if (d.getFullYear() === new Date().getFullYear()) return dayFmt.format(d);
  return dayYearFmt.format(d);
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return d.getFullYear() === new Date().getFullYear()
    ? new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" }).format(d)
    : dayYearFmt.format(d);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Leest een invoerveld als getal; komma en punt mogen allebei. */
export function parseNum(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
