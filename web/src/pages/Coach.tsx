import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { COACH_WEEKS, FOCUS_LABEL, phaseLabel } from "../../../shared/coach";
import {
  COACH_DAYS,
  COACH_GOALS,
  COACH_LEVELS,
  COACH_MINUTES,
  COACH_RATINGS,
  type CoachDay,
  type CoachEquipment,
  type CoachPlan,
  type CoachProfile,
  type CoachRating,
  type Workout,
} from "../../../shared/types";
import { api } from "../api";
import { GOAL_TEXT, LEVEL_TEXT, RATING_LABEL, WEEK_LOAD, dayTitle, phaseNote, useCoach, useCoachMutation } from "../coach";
import { Confirm } from "../components/Confirm";
import { useExerciseMap } from "../components/ExercisePicker";
import { BlockTag, ErrorNote, Icon, Loading, PageHead, Sheet } from "../components/ui";
import { BLOCK_LABEL, setsText } from "../format";
import { itemCount } from "../workout";
import { Menu, usePrograms } from "./Programs";
import { Tile } from "./Progress";

const DEFAULT_PROFILE: CoachProfile = {
  goal: "general",
  level: "beginner",
  daysPerWeek: 3,
  minutes: 30,
  equipment: [],
};

export function Coach() {
  const { data: plan, isPending, error } = useCoach();
  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!plan) return <Start />;
  return plan.status === "done" ? <Done plan={plan} /> : <Week plan={plan} />;
}

/* --- Intake --------------------------------------------------------------- */

function Start() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const start = useCoachMutation(() => api.startCoach(profile));
  return (
    <div className="page page-narrow">
      <PageHead title="Coach" kicker="Programma op maat" back={() => navigate("/train")} />
      <p className="lede">
        Vijf vragen, en de Coach maakt een programma van {COACH_WEEKS} weken. Na elke training zeg je hoe zwaar het was;
        daar past de Coach de volgende week op aan.
      </p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          start.mutate(undefined);
        }}
      >
        <ProfileFields profile={profile} onChange={setProfile} withLevel />
        <ErrorNote error={start.error} />
        <button className="btn btn-volt btn-block coach-submit" disabled={start.isPending}>
          <Icon name="spark" size={18} /> {start.isPending ? "Programma maken…" : "Maak mijn programma"}
        </button>
      </form>
    </div>
  );
}

function ProfileFields({
  profile,
  onChange,
  withLevel,
}: {
  profile: CoachProfile;
  onChange: (p: CoachProfile) => void;
  withLevel?: boolean;
}) {
  const has = (e: CoachEquipment) => profile.equipment.includes(e);
  const toggle = (e: CoachEquipment) =>
    onChange({ ...profile, equipment: has(e) ? profile.equipment.filter((x) => x !== e) : [...profile.equipment, e] });
  return (
    <>
      <fieldset className="coach-q">
        <legend>Wat is je doel?</legend>
        <div className="coach-options">
          {COACH_GOALS.map((g) => (
            <Option
              key={g}
              name="goal"
              checked={profile.goal === g}
              onChange={() => onChange({ ...profile, goal: g })}
              {...GOAL_TEXT[g]}
            />
          ))}
        </div>
      </fieldset>

      {withLevel && (
        <fieldset className="coach-q">
          <legend>Waar sta je nu?</legend>
          <div className="coach-options">
            {COACH_LEVELS.map((l) => (
              <Option
                key={l}
                name="level"
                checked={profile.level === l}
                onChange={() => onChange({ ...profile, level: l })}
                {...LEVEL_TEXT[l]}
              />
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="coach-q">
        <legend>Hoe vaak per week?</legend>
        <div className="coach-steps">
          {COACH_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={profile.daysPerWeek === d}
              onClick={() => onChange({ ...profile, daysPerWeek: d })}
            >
              <strong>{d}</strong>
              <small>dagen</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="coach-q">
        <legend>Hoe lang per training?</legend>
        <div className="coach-steps">
          {COACH_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={profile.minutes === m}
              onClick={() => onChange({ ...profile, minutes: m })}
            >
              <strong>{m}</strong>
              <small>min</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="coach-q">
        <legend>Wat heb je bij de hand?</legend>
        <label className="switch">
          <input type="checkbox" checked={has("bar")} onChange={() => toggle("bar")} />
          <span>
            <strong>Pull-up-bar</strong>
            <small>Voor pull-ups, hangen en knee raises</small>
          </span>
        </label>
        <label className="switch">
          <input type="checkbox" checked={has("barbell")} onChange={() => toggle("barbell")} />
          <span>
            <strong>Barbell met schijven</strong>
            <small>Voor squat, deadlift, bench en press</small>
          </span>
        </label>
        <p className="hint">Niets aangevinkt? Dan traint de Coach je alleen met je lichaamsgewicht.</p>
      </fieldset>
    </>
  );
}

function Option({
  name,
  label,
  note,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  note: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="coach-option">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      <span>
        <strong>{label}</strong>
        <small>{note}</small>
      </span>
    </label>
  );
}

/* --- De lopende week ------------------------------------------------------ */

function Week({ plan }: { plan: CoachPlan }) {
  const navigate = useNavigate();
  const { data: programs } = usePrograms();
  const [editing, setEditing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [closing, setClosing] = useState(false);

  const next = useCoachMutation(() => api.coachNext(plan.week));
  const stop = useCoachMutation(async () => {
    await api.stopCoach();
    return null;
  });

  const open = plan.days.filter((d) => !d.sessionId).length;
  const unrated = plan.days.filter((d) => d.sessionId && !d.rating).length;
  const last = plan.week >= plan.weeks;
  const closeLabel = last ? "Programma afronden" : `Door naar week ${plan.week + 1}`;

  return (
    <div className="page">
      <PageHead
        title={`Week ${plan.week}`}
        kicker={`Coach · ${GOAL_TEXT[plan.profile.goal].label}`}
        back={() => navigate("/train")}
        actions={
          <Menu label="Opties voor de Coach">
            <button onClick={() => setEditing(true)}>
              <Icon name="edit" size={18} /> Instellingen aanpassen
            </button>
            <button className="danger" onClick={() => setStopping(true)}>
              <Icon name="stop" size={18} /> Coach stoppen
            </button>
          </Menu>
        }
      />

      <section className="coach-phase" aria-label="Het programma">
        <ol className="coach-stairs">
          {WEEK_LOAD.slice(0, plan.weeks).map((load, i) => {
            const week = i + 1;
            const state = week < plan.week ? "done" : week === plan.week ? "now" : "next";
            return (
              <li key={week} data-state={state} aria-current={state === "now" ? "step" : undefined}>
                <i style={{ height: Math.round(load * 0.72) }} />
                <span>
                  <span className="sr-only">Week </span>
                  {week}
                  <span className="sr-only">: {phaseLabel(week)}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <div>
          <h2>{phaseLabel(plan.week)}</h2>
          <p className="muted">{phaseNote(plan.week)}</p>
        </div>
      </section>

      <div className="coach-days">
        {plan.days.map((day) => (
          <DayCard
            key={day.id}
            day={day}
            plan={plan}
            workout={programs?.workouts.find((w) => w.id === day.workoutId)}
          />
        ))}
      </div>

      <section className="coach-close">
        <div>
          <h2>{open ? `Nog ${open} ${open === 1 ? "training" : "trainingen"} deze week` : "Week klaar"}</h2>
          <p className="muted">
            {unrated
              ? "Zeg bij elke gedane training hoe zwaar het was. Daar rekent de Coach mee."
              : last
                ? "Rond af en kijk wat je in acht weken hebt opgebouwd."
                : "De Coach kijkt naar wat je deed en hoe zwaar het was, en maakt daarmee de volgende week."}
          </p>
        </div>
        <button
          className={open ? "btn" : "btn btn-primary"}
          disabled={next.isPending}
          onClick={() => (open ? setClosing(true) : next.mutate(undefined))}
        >
          {closeLabel}
        </button>
        <ErrorNote error={next.error} />
      </section>

      {editing && <EditSettings plan={plan} onClose={() => setEditing(false)} />}
      {closing && (
        <Confirm
          title={`${closeLabel}?`}
          message={`Je hebt nog ${open} ${open === 1 ? "training" : "trainingen"} open. Die vervallen als je nu doorgaat; de Coach rekent alleen met wat je hebt gedaan.`}
          confirmLabel={closeLabel}
          tone="primary"
          busy={next.isPending}
          error={next.error}
          onConfirm={() => next.mutate(undefined, { onSuccess: () => setClosing(false) })}
          onCancel={() => setClosing(false)}
        />
      )}
      {stopping && (
        <Confirm
          title="Coach stoppen?"
          message="De trainingen van de Coach verdwijnen uit je programma's. Wat je al gelogd hebt blijft bewaard."
          confirmLabel="Stoppen"
          busy={stop.isPending}
          error={stop.error}
          onConfirm={() => stop.mutate(undefined)}
          onCancel={() => setStopping(false)}
        />
      )}
    </div>
  );
}

function DayCard({ day, plan, workout }: { day: CoachDay; plan: CoachPlan; workout?: Workout }) {
  const exercises = useExerciseMap();
  const adapt = useCoachMutation((input: Parameters<typeof api.adaptCoachDay>[1]) => api.adaptCoachDay(day.id, input));
  const rate = useCoachMutation((rating: CoachRating) => api.rateCoachDay(day.id, rating));
  const done = day.sessionId !== null;
  const blocks = workout?.blocks.filter((b) => b.items.length) ?? [];
  const adapted = day.options.shorter || day.options.noEquipment || day.options.avoid.length > 0;

  return (
    <article className="coach-day" data-done={done ? "" : undefined}>
      <header className="coach-day-head">
        <div>
          <span className="kicker">{dayTitle(day)}</span>
          <h3>{FOCUS_LABEL[day.focus]}</h3>
        </div>
        {done ? (
          <span className="coach-status" data-done="">
            <Icon name="check" size={16} /> Gedaan
          </span>
        ) : (
          <span className="coach-status">
            <Icon name="clock" size={16} /> ± {day.minutes} min
          </span>
        )}
      </header>

      {done ? (
        <div className="coach-rate">
          <span className="kicker">Hoe zwaar was het?</span>
          <RatingButtons value={day.rating} onChange={(r) => rate.mutate(r)} disabled={rate.isPending} />
          <ErrorNote error={rate.error} />
          <Link className="coach-link" to={`/s/${day.sessionId}`}>
            Bekijk je training
          </Link>
        </div>
      ) : (
        <>
          {day.test && <p className="coach-test">Testdag: één set per oefening, zoveel als je kunt.</p>}
          <ul className="block-bars" aria-label="Blokken">
            {blocks.map((b) => (
              <li key={b.id} data-block={b.type} style={{ flexGrow: b.items.length }}>
                <span>{BLOCK_LABEL[b.type]}</span>
              </li>
            ))}
          </ul>

          <details className="coach-items">
            <summary>
              <span>{workout ? `${itemCount(workout)} oefeningen` : "Oefeningen"}</span>
              <Icon name="down" size={18} />
            </summary>
            {blocks.map((b) => (
              <section key={b.id} data-block={b.type}>
                <BlockTag type={b.type} />
                <ul>
                  {b.items.map((item) => {
                    const exercise = exercises.get(item.exerciseId);
                    return (
                      <li key={item.id}>
                        <span>
                          <strong>{exercise?.name ?? "Oefening"}</strong>
                          <small>
                            {exercise ? setsText(exercise.measure, item.sets) : ""}
                            {item.note ? ` · ${item.note}` : ""}
                          </small>
                        </span>
                        <button
                          className="icon-btn"
                          aria-label={`Wissel ${exercise?.name ?? "oefening"} voor een andere`}
                          title="Andere oefening"
                          disabled={adapt.isPending}
                          onClick={() => adapt.mutate({ swap: item.exerciseId })}
                        >
                          <Icon name="swap" size={18} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </details>

          <div className="chips" role="group" aria-label="Training aanpassen">
            <button
              className="chip"
              aria-pressed={day.options.shorter}
              disabled={adapt.isPending}
              onClick={() => adapt.mutate({ shorter: !day.options.shorter })}
            >
              Korter
            </button>
            {plan.profile.equipment.length > 0 && (
              <button
                className="chip"
                aria-pressed={day.options.noEquipment}
                disabled={adapt.isPending}
                onClick={() => adapt.mutate({ noEquipment: !day.options.noEquipment })}
              >
                Zonder materiaal
              </button>
            )}
            {adapted && (
              <button className="chip chip-plain" disabled={adapt.isPending} onClick={() => adapt.mutate({ reset: true })}>
                Herstel
              </button>
            )}
          </div>
          <ErrorNote error={adapt.error} />

          <div className="coach-day-actions">
            <Link
              className="btn btn-volt"
              to={`/train?start=${day.workoutId}`}
              aria-disabled={adapt.isPending || !workout}
              onClick={(e) => {
                if (adapt.isPending || !workout) e.preventDefault();
              }}
            >
              <Icon name="play" size={16} filled /> Start
            </Link>
            <Link className="btn btn-ghost" to={`/workouts/${day.workoutId}`}>
              <Icon name="edit" size={16} /> Bewerk
            </Link>
          </div>
        </>
      )}
    </article>
  );
}

export function RatingButtons({
  value,
  onChange,
  disabled,
}: {
  value: CoachRating | null;
  onChange: (r: CoachRating) => void;
  disabled?: boolean;
}) {
  return (
    <div className="coach-rating" role="group" aria-label="Hoe zwaar was het?">
      {COACH_RATINGS.map((r) => (
        <button key={r} type="button" data-rating={r} aria-pressed={value === r} disabled={disabled} onClick={() => onChange(r)}>
          {RATING_LABEL[r]}
        </button>
      ))}
    </div>
  );
}

function EditSettings({ plan, onClose }: { plan: CoachPlan; onClose: () => void }) {
  const [profile, setProfile] = useState(plan.profile);
  const save = useCoachMutation(() =>
    api.updateCoach({
      goal: profile.goal,
      daysPerWeek: profile.daysPerWeek,
      minutes: profile.minutes,
      equipment: profile.equipment,
    }),
  );
  return (
    <Sheet
      title="Instellingen"
      onClose={onClose}
      footer={
        <button
          className="btn btn-primary btn-block"
          disabled={save.isPending}
          onClick={() => save.mutate(undefined, { onSuccess: onClose })}
        >
          Opslaan
        </button>
      }
    >
      <div className="form">
        <p className="muted">De trainingen die je deze week nog niet hebt gedaan, maakt de Coach opnieuw.</p>
        <ProfileFields profile={profile} onChange={setProfile} />
        <ErrorNote error={save.error} />
      </div>
    </Sheet>
  );
}

/* --- Afgerond ------------------------------------------------------------- */

function Done({ plan }: { plan: CoachPlan }) {
  const navigate = useNavigate();
  const again = useCoachMutation(() => api.startCoach({ ...plan.profile, carry: true }));
  const close = useCoachMutation(async () => {
    await api.stopCoach();
    return null;
  });
  const busy = again.isPending || close.isPending;
  return (
    <div className="page page-narrow">
      <PageHead title="Gedaan" kicker={`Coach · ${GOAL_TEXT[plan.profile.goal].label}`} back={() => navigate("/train")} />
      <p className="lede">
        {plan.weeks} weken zitten erop. Bij Voortgang zie je per oefening wat je hebt opgebouwd.
      </p>
      <div className="tiles">
        <Tile label="Trainingen" value={String(plan.sessionsDone)} note="met de Coach" />
        <Tile label="Weken" value={String(plan.weeks)} />
      </div>
      <div className="form">
        <button className="btn btn-volt btn-block" disabled={busy} onClick={() => again.mutate(undefined)}>
          <Icon name="spark" size={18} /> Nog {COACH_WEEKS} weken, verder waar ik ben
        </button>
        <button className="btn btn-block" disabled={busy} onClick={() => close.mutate(undefined)}>
          Opnieuw instellen
        </button>
        <Link className="btn btn-ghost btn-block" to="/progress">
          Naar Voortgang
        </Link>
        <ErrorNote error={again.error ?? close.error} />
      </div>
    </div>
  );
}
