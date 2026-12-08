import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { BlockType, CoachRating, Exercise, Measure, SessionInput, Visibility } from "../../../shared/types";
import { api } from "../api";
import { useMe } from "../auth";
import { useCoach } from "../coach";
import { CoachCard } from "../components/CoachCard";
import { Confirm } from "../components/Confirm";
import { ExercisePicker, useExerciseMap } from "../components/ExercisePicker";
import { Empty, ErrorNote, Icon, Loading, NumInput, PageHead, Sheet } from "../components/ui";
import { BLOCK_LABEL, clock, kg, seconds } from "../format";
import { nativeInfo, postNative } from "../native";
import {
  defaultSet,
  itemCount,
  loadActive,
  loggedSets,
  startSession,
  storeActive,
  uid,
  type ActiveItem,
  type ActiveSession,
  type ActiveSet,
} from "../workout";
import { RatingButtons } from "./Coach";
import { usePrograms } from "./Programs";
import { SetFields } from "./WorkoutEditor";

export function Train() {
  const [params, setParams] = useSearchParams();
  const { data, isPending, error } = usePrograms();
  const { data: coach } = useCoach();
  const [active, setActiveState] = useState<ActiveSession | null>(loadActive);
  const setActive = (next: ActiveSession | null) => {
    storeActive(next);
    setActiveState(next);
  };

  // /train?start=<id> start die training meteen, tenzij er al een bezig is.
  const startId = params.get("start");
  useEffect(() => {
    if (!startId || !data) return;
    const workout = data.workouts.find((w) => w.id === startId);
    if (workout && !loadActive()) setActive(startSession(workout));
    setParams({}, { replace: true });
  }, [startId, data, setParams]);

  if (active) return <Logger session={active} onChange={setActive} />;
  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  // De trainingen van de Coach start je vanaf zijn eigen kaart.
  const coachProgram = coach?.status === "active" ? coach.programId : null;
  const withItems = data.workouts.filter((w) => itemCount(w) > 0 && w.programId !== coachProgram);
  return (
    <div className="page">
      <PageHead title="Train" />
      <CoachCard />
      <button className="start-free" onClick={() => setActive(startSession(null))}>
        <span>
          <strong>Vrije training</strong>
          <small>Begin leeg en voeg oefeningen toe terwijl je traint</small>
        </span>
        <Icon name="play" filled />
      </button>

      {withItems.length === 0 && !coachProgram && (
        <Empty title="Nog geen trainingen">
          <p>Bouw een training bij Programma's. Daarna start je hem hier, of op je Watch.</p>
        </Empty>
      )}
      {data.programs
        .map((p) => ({ name: p.name, workouts: withItems.filter((w) => w.programId === p.id) }))
        .concat({ name: "Losse trainingen", workouts: withItems.filter((w) => !w.programId) })
        .filter((g) => g.workouts.length)
        .map((group) => (
          <section key={group.name}>
            <header className="section-head">
              <h2>{group.name}</h2>
            </header>
            <ul className="start-list">
              {group.workouts.map((w) => (
                <li key={w.id}>
                  <button onClick={() => setActive(startSession(w))}>
                    <span>
                      <strong>{w.name}</strong>
                      <small>{itemCount(w)} oefeningen</small>
                    </span>
                    <Icon name="play" filled />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

function useElapsed(startedAt: string): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
}

function Logger({ session, onChange }: { session: ActiveSession; onChange: (s: ActiveSession | null) => void }) {
  const exercises = useExerciseMap();
  const elapsed = useElapsed(session.startedAt);
  const [picking, setPicking] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const { data: stats } = useQuery({ queryKey: ["exercise-stats"], queryFn: api.exerciseStats, staleTime: 60_000 });
  const best = useMemo(() => new Map((stats ?? []).map((s) => [s.exercise.id, s])), [stats]);

  const updateItem = (id: string, fn: (it: ActiveItem) => ActiveItem) =>
    onChange({ ...session, items: session.items.map((it) => (it.id === id ? fn(it) : it)) });

  const done = session.items.reduce((n, it) => n + it.sets.filter((s) => s.done).length, 0);
  const total = session.items.reduce((n, it) => n + it.sets.length, 0);

  // Groepeer opeenvolgende oefeningen uit hetzelfde blok onder één kop.
  const groups: { type: BlockType; note: string; minutes: number | null; items: ActiveItem[] }[] = [];
  for (const item of session.items) {
    const last = groups[groups.length - 1];
    if (last && last.type === item.blockType) last.items.push(item);
    else {
      groups.push({ type: item.blockType, note: item.blockNote ?? "", minutes: item.blockMinutes ?? null, items: [item] });
    }
  }

  // De klok van een tijdblok. De logger tekent elke seconde opnieuw, dus de resterende tijd loopt vanzelf mee.
  const timer = session.blockTimer ?? null;
  const remaining = timer ? Math.ceil((Date.parse(timer.endsAt) - Date.now()) / 1000) : 0;
  const timeUp = timer !== null && remaining <= 0;
  useEffect(() => {
    if (timeUp) navigator.vibrate?.([200, 100, 200]);
  }, [timeUp]);
  const toggleTimer = (group: number, minutes: number) =>
    onChange({
      ...session,
      blockTimer:
        timer?.group === group ? null : { group, endsAt: new Date(Date.now() + minutes * 60_000).toISOString() },
    });

  return (
    <div className="page logger">
      <header className="logger-bar">
        <div>
          <span className="kicker">{session.name}</span>
          <span className="logger-clock" role="timer" aria-label="Verstreken tijd">
            {clock(elapsed)}
          </span>
        </div>
        <div className="logger-progress" aria-label={`${done} van ${total} sets gedaan`}>
          <strong>{done}</strong>
          <span>/ {total} sets</span>
        </div>
        <button className="btn btn-volt" onClick={() => setFinishing(true)}>
          Afronden
        </button>
      </header>

      {groups.map((group, gi) => (
        <section key={gi} className="block" data-block={group.type}>
          <header className="block-head">
            <h2>{BLOCK_LABEL[group.type]}</h2>
            {group.minutes ? (
              <button
                className="block-time"
                aria-pressed={timer?.group === gi}
                aria-label={
                  timer?.group === gi
                    ? `Klok van ${BLOCK_LABEL[group.type]} stoppen`
                    : `Klok van ${group.minutes} minuten starten voor ${BLOCK_LABEL[group.type]}`
                }
                data-up={timer?.group === gi && timeUp ? "" : undefined}
                onClick={() => toggleTimer(gi, group.minutes ?? 0)}
              >
                <Icon name="clock" size={14} />
                {timer?.group === gi ? (timeUp ? "Tijd!" : clock(remaining)) : `${group.minutes} min`}
              </button>
            ) : null}
            {group.note && <p className="block-about">{group.note}</p>}
          </header>
          {group.items.map((item) => {
            const exercise = exercises.get(item.exerciseId);
            const measure: Measure = exercise?.measure ?? "reps";
            const record = best.get(item.exerciseId);
            return (
              <div key={item.id} className="item">
                <div className="item-head">
                  <strong>{exercise?.name ?? "Oefening"}</strong>
                  {record && <span className="muted">{recordText(measure, record)}</span>}
                </div>
                {item.note && <p className="muted item-note">{item.note}</p>}
                <ol className="set-list set-list-log">
                  {item.sets.map((s, i) => (
                    <SetRow
                      key={i}
                      index={i}
                      set={s}
                      measure={measure}
                      name={exercise?.name ?? "Oefening"}
                      onChange={(patch) => updateItem(item.id, (it) => ({ ...it, sets: applyToSet(it.sets, i, patch) }))}
                    />
                  ))}
                  <li className="set-list-foot">
                    <button
                      className="link"
                      onClick={() =>
                        updateItem(item.id, (it) => ({
                          ...it,
                          sets: [
                            ...it.sets,
                            { ...(it.sets[it.sets.length - 1] ?? defaultSet(it.blockType, measure)), done: false },
                          ],
                        }))
                      }
                    >
                      + Set
                    </button>
                    {item.sets.length > 1 && (
                      <button
                        className="link"
                        onClick={() => updateItem(item.id, (it) => ({ ...it, sets: it.sets.slice(0, -1) }))}
                      >
                        − Set
                      </button>
                    )}
                  </li>
                </ol>
              </div>
            );
          })}
        </section>
      ))}

      <div className="logger-foot">
        <button className="btn" onClick={() => setPicking(true)}>
          <Icon name="plus" size={18} /> Oefening toevoegen
        </button>
        <button className="btn btn-ghost" onClick={() => setDiscarding(true)}>
          Training weggooien
        </button>
      </div>

      {picking && (
        <ExercisePicker
          title="Oefening toevoegen"
          onClose={() => setPicking(false)}
          onPick={(exercise: Exercise) => {
            // Nieuwe oefeningen komen in het blok waar je mee bezig bent.
            const blockType = session.items[session.items.length - 1]?.blockType ?? "strength";
            const set: ActiveSet = { ...defaultSet(blockType, exercise.measure), done: false };
            const item: ActiveItem = {
              id: uid(),
              exerciseId: exercise.id,
              blockType,
              sets: [set, { ...set }, { ...set }],
            };
            onChange({ ...session, items: [...session.items, item] });
          }}
        />
      )}
      {finishing && <Finish session={session} elapsed={elapsed} onClose={() => setFinishing(false)} onSaved={() => onChange(null)} />}
      {discarding && (
        <Confirm
          title="Training weggooien?"
          message="Alles wat je in deze training hebt afgevinkt gaat verloren."
          confirmLabel="Weggooien"
          onConfirm={() => onChange(null)}
          onCancel={() => setDiscarding(false)}
        />
      )}
    </div>
  );
}

/**
 * Past een set aan. Een nieuw gewicht, aantal of tijd nemen we over in de
 * volgende sets die nog niet gedaan zijn en dezelfde waarde hadden: zo hoef
 * je een zwaardere werkset maar één keer in te vullen.
 */
function applyToSet(sets: ActiveSet[], index: number, patch: Partial<ActiveSet>): ActiveSet[] {
  const before = sets[index];
  const fields = (["reps", "weightKg", "timeSec"] as const).filter((k) => k in patch && !("done" in patch));
  return sets.map((set, i) => {
    if (i === index) return { ...set, ...patch };
    if (i < index || set.done) return set;
    const next = { ...set };
    for (const k of fields) if ((set[k] ?? null) === (before[k] ?? null)) next[k] = patch[k];
    return next;
  });
}

function recordText(
  measure: Measure,
  r: { maxWeightKg: number | null; maxReps: number | null; maxTimeSec: number | null },
): string {
  if (measure === "weight_reps") return r.maxWeightKg ? `Beste ${kg(r.maxWeightKg)}` : "";
  if (measure === "reps") return r.maxReps ? `Beste ${r.maxReps}×` : "";
  return r.maxTimeSec ? `Beste ${seconds(r.maxTimeSec)}` : "";
}

function SetRow({
  index,
  set,
  measure,
  name,
  onChange,
}: {
  index: number;
  set: ActiveSet;
  measure: Measure;
  name: string;
  onChange: (patch: Partial<ActiveSet>) => void;
}) {
  // Stopwatch voor oefeningen op tijd: starten, stoppen, en de set is gelogd.
  const [timerStart, setTimerStart] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (timerStart === null) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [timerStart]);
  const running = timerStart !== null;
  const runningSec = running ? Math.floor((Date.now() - timerStart) / 1000) : 0;
  void tick;

  return (
    <li data-done={set.done ? "" : undefined}>
      <span className="set-no">{index + 1}</span>
      {running ? (
        <span className="set-timer" role="timer">
          {clock(runningSec)}
        </span>
      ) : (
        <SetFields measure={measure} set={set} onChange={onChange} name={`${name} set ${index + 1}`} />
      )}
      {measure === "time" && !set.done && (
        <button
          className="icon-btn"
          aria-label={running ? "Stopwatch stoppen" : "Stopwatch starten"}
          onClick={() => {
            if (running) {
              onChange({ timeSec: Math.max(1, runningSec), done: true });
              setTimerStart(null);
            } else {
              setTimerStart(Date.now());
            }
          }}
        >
          <Icon name={running ? "stop" : "clock"} size={18} filled={running} />
        </button>
      )}
      <button
        className="check"
        aria-pressed={set.done}
        aria-label={`${name} set ${index + 1} ${set.done ? "gedaan" : "afvinken"}`}
        disabled={running}
        onClick={() => onChange({ done: !set.done })}
      >
        <Icon name="check" size={20} />
      </button>
    </li>
  );
}

function Finish({
  session,
  elapsed,
  onClose,
  onSaved,
}: {
  session: ActiveSession;
  elapsed: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const inApp = nativeInfo() !== null;
  const sets = useMemo(() => loggedSets(session), [session]);
  const [name, setName] = useState(session.name);
  const [minutes, setMinutes] = useState<number | null>(Math.max(1, Math.round(elapsed / 60)));
  const [avgHr, setAvgHr] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [visibility, setVisibility] = useState<Visibility>(me.defaultVisibility);
  // Is dit een training van de Coach, dan vragen we meteen hoe zwaar hij was.
  const { data: coach } = useCoach();
  const coachDay =
    coach?.status === "active" ? coach.days.find((d) => d.workoutId === session.workoutId && !d.sessionId) : undefined;
  const [rating, setRating] = useState<CoachRating | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const durationSec = (minutes ?? Math.round(elapsed / 60)) * 60;
      const endedAt = new Date(Date.parse(session.startedAt) + Math.max(durationSec, 1) * 1000).toISOString();
      const input: SessionInput = {
        workoutId: session.workoutId,
        name: name.trim() || session.name,
        startedAt: session.startedAt,
        endedAt,
        durationSec,
        avgHr,
        kcal,
        source: inApp ? "ios" : "web",
        notes,
        visibility,
        sets,
      };
      return api.saveSession(session.id, input);
    },
    onSuccess: async (saved) => {
      // In de iPhone-app vult de native kant hartslag en calorieën aan uit Apple Health.
      postNative({ type: "sessionSaved", id: saved.id, startedAt: saved.startedAt, endedAt: saved.endedAt });
      // Mislukt dit, dan kan het alsnog bij de Coach; de training zelf staat er al.
      if (coachDay && rating) await api.rateCoachDay(coachDay.id, rating).catch(() => undefined);
      onSaved();
      await qc.invalidateQueries();
      navigate(`/s/${saved.id}`);
    },
  });

  return (
    <Sheet
      title="Training afronden"
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-block" disabled={save.isPending} onClick={() => save.mutate()}>
          Opslaan
        </button>
      }
    >
      <div className="form">
        <p className="muted">
          {sets.length
            ? `${sets.length} afgevinkte sets worden opgeslagen.`
            : "Je hebt geen sets afgevinkt; alleen de tijd wordt opgeslagen."}
        </p>
        {coachDay && (
          <div className="field">
            <span>Hoe zwaar was het? De Coach past de volgende week erop aan.</span>
            <RatingButtons value={rating} onChange={setRating} />
          </div>
        )}
        <label className="field">
          <span>Naam</span>
          <input maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field-row field-row-3">
          <label className="field">
            <span>Duur</span>
            <NumInput label="Duur in minuten" value={minutes} onChange={setMinutes} unit="min" />
          </label>
          <label className="field">
            <span>Gem. hartslag</span>
            <NumInput label="Gemiddelde hartslag" value={avgHr} onChange={setAvgHr} unit="bpm" />
          </label>
          <label className="field">
            <span>Calorieën</span>
            <NumInput label="Calorieën" value={kcal} onChange={setKcal} unit="kcal" />
          </label>
        </div>
        <p className="hint">
          <Icon name="watch" size={16} />
          {inApp
            ? "Laat hartslag en calorieën leeg: ze worden na het opslaan aangevuld uit Apple Health."
            : "Train je met de Watch-app, dan komen hartslag en calorieën vanzelf uit Apple Health."}
        </p>
        <label className="field">
          <span>Notitie</span>
          <textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={visibility === "followers"}
            onChange={(e) => setVisibility(e.target.checked ? "followers" : "private")}
          />
          <span>
            <strong>Delen met volgers</strong>
            <small>{visibility === "followers" ? "Zichtbaar in de feed van wie jou volgt" : "Alleen jij ziet deze training"}</small>
          </span>
        </label>
        <ErrorNote error={save.error} />
      </div>
    </Sheet>
  );
}
