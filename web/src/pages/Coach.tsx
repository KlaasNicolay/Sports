import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  BLOCK_MAX_MINUTES,
  COACH_WEEKS,
  FOCUS_LABEL,
  KIND_LABEL,
  PATTERN_LABEL,
  TEMPLATE_BLOCKS,
  WEEKDAYS,
  coachExerciseGroups,
  defaultProfile,
  isStrength,
  phaseLabel,
} from "../../../shared/coach";
import {
  COACH_GOALS,
  COACH_KINDS,
  COACH_LEVELS,
  COACH_PATTERNS,
  COACH_RATINGS,
  COACH_SKILLS,
  type BlockType,
  type CoachDay,
  type CoachEquipment,
  type CoachKind,
  type CoachPattern,
  type CoachPlan,
  type CoachProfile,
  type CoachRating,
  type CoachTemplates,
  type Workout,
} from "../../../shared/types";
import { api } from "../api";
import {
  GOAL_TEXT,
  KIND_BLOCK,
  KIND_NOTE,
  KIND_SHORT,
  LEVEL_TEXT,
  RATING_LABEL,
  SKILL_TEXT,
  TEMPLATE_TEXT,
  WEEKDAY_SHORT,
  WEEK_LOAD,
  dayLabel,
  phaseNote,
  todayWeekday,
  useCoach,
  useCoachMutation,
} from "../coach";
import { Confirm } from "../components/Confirm";
import { useExerciseMap } from "../components/ExercisePicker";
import { BlockTag, ErrorNote, Icon, Loading, PageHead, Sheet } from "../components/ui";
import { BLOCK_LABEL, setsText } from "../format";
import { itemCount } from "../workout";
import { Menu, usePrograms } from "./Programs";
import { Tile } from "./Progress";

const TEMPLATE_KEYS: (keyof CoachTemplates)[] = ["strength", "mobility", "conditioning"];
const templateOf = (kind: CoachKind): keyof CoachTemplates => (isStrength(kind) ? "strength" : (kind as "mobility" | "conditioning"));
const templateTotal = (profile: CoachProfile, key: keyof CoachTemplates) =>
  TEMPLATE_BLOCKS[key].reduce((sum, type) => sum + (profile.templates[key][type] ?? 0), 0);

/** Kan de Coach hier een week van maken? Zo niet: waarom niet. */
function profileProblem(profile: CoachProfile): string | null {
  if (!profile.rhythm.length) return "Kies minstens één trainingsdag in je week.";
  return null;
}

export function Coach() {
  const { data: plan, isPending, error } = useCoach();
  const [params] = useSearchParams();
  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  // /coach?nieuw: opnieuw beginnen, ook als er al een programma loopt.
  if (!plan || params.has("nieuw")) return <Onboarding previous={plan} />;
  return plan.status === "done" ? <Done plan={plan} /> : <Week plan={plan} />;
}

/* --- Starten: stap voor stap ---------------------------------------------- */

type StepId = "welkom" | "doel" | "materiaal" | "week" | "sessie" | "voorkeuren" | "klaar";

const STEP_TITLE: Record<StepId, string> = {
  welkom: "Welkom",
  doel: "Doel en niveau",
  materiaal: "Materiaal",
  week: "Jouw week",
  sessie: "Je sessies",
  voorkeuren: "Voorkeuren",
  klaar: "Klaar om te starten",
};

/**
 * De start van de Coach, één onderwerp per scherm. Voor een nieuwe gebruiker
 * begint hij met een welkom; wie opnieuw begint, start met de eigen instellingen.
 */
function Onboarding({ previous }: { previous: CoachPlan | null }) {
  const navigate = useNavigate();
  const steps: StepId[] = previous
    ? ["doel", "materiaal", "week", "sessie", "voorkeuren", "klaar"]
    : ["welkom", "doel", "materiaal", "week", "sessie", "voorkeuren", "klaar"];
  const [index, setIndex] = useState(0);
  const [profile, setProfile] = useState(() => previous?.profile ?? defaultProfile());
  // Verder op wat je hebt opgebouwd, of je niveau opnieuw inschatten.
  const [carry, setCarry] = useState(previous !== null);
  const start = useCoachMutation(() => api.startCoach({ ...profile, carry }));
  const step = steps[index];
  const replacing = previous?.status === "active";

  useEffect(() => {
    // Met accolades: scrollTo geeft in nieuwe browsers een belofte terug, en die mag een effect niet teruggeven.
    window.scrollTo(0, 0);
  }, [index]);

  const leave = () => navigate(previous ? "/coach" : "/train", { replace: true });
  const back = () => (index === 0 ? leave() : setIndex(index - 1));
  const next = () => setIndex(Math.min(index + 1, steps.length - 1));
  const problem = step === "week" ? profileProblem(profile) : null;
  const numbered: StepId[] = steps.filter((s) => s !== "welkom");
  const position = numbered.indexOf(step);

  return (
    <div className="page page-narrow wizard">
      <PageHead
        title={step === "welkom" ? "Exposure" : STEP_TITLE[step]}
        kicker={step === "welkom" ? "Welkom" : `Coach · stap ${position + 1} van ${numbered.length}`}
        back={back}
      />
      {step !== "welkom" && (
        <ol className="wizard-steps" aria-hidden="true">
          {numbered.map((s, i) => (
            <li key={s} data-state={i < position ? "done" : i === position ? "now" : undefined} />
          ))}
        </ol>
      )}

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (step !== "klaar") return problem ? undefined : next();
          start.mutate(undefined, { onSuccess: () => navigate("/coach", { replace: true }) });
        }}
      >
        {step === "welkom" && (
          <>
            <p className="lede">
              Train op jouw ritme. Jij bepaalt de week en de tijd per blok; de Coach kiest de oefeningen en bouwt elke
              week een stapje verder.
            </p>
            <ol className="wizard-points">
              <li>
                <strong>Jij bepaalt je week</strong>
                <span>Per dag: kracht, mobiliteit, conditie of rust.</span>
              </li>
              <li>
                <strong>Elk blok zijn eigen tijd</strong>
                <span>Warming-up, skill, kracht. Jij zegt hoeveel minuten.</span>
              </li>
              <li>
                <strong>De Coach leert van je</strong>
                <span>Na elke training zeg je hoe zwaar het was. Daar bouwt de volgende week op.</span>
              </li>
            </ol>
            <p className="hint">Instellen kost een paar minuten. Alles kun je later nog aanpassen.</p>
          </>
        )}

        {step === "doel" && (
          <>
            <GoalField profile={profile} onChange={setProfile} />
            <fieldset className="coach-q">
              <legend>Waar sta je nu?</legend>
              <div className="coach-options">
                {previous && (
                  <Option
                    name="level"
                    label="Verder waar ik ben"
                    note="De Coach houdt vast wat je hebt opgebouwd"
                    checked={carry}
                    onChange={() => setCarry(true)}
                  />
                )}
                {COACH_LEVELS.map((l) => (
                  <Option
                    key={l}
                    name="level"
                    checked={!carry && profile.level === l}
                    onChange={() => {
                      setCarry(false);
                      setProfile({ ...profile, level: l });
                    }}
                    {...LEVEL_TEXT[l]}
                  />
                ))}
              </div>
            </fieldset>
          </>
        )}

        {step === "materiaal" && <EquipmentField profile={profile} onChange={setProfile} />}
        {step === "week" && <RhythmField profile={profile} onChange={setProfile} />}
        {step === "sessie" && (
          <>
            <TemplatesField profile={profile} onChange={setProfile} />
            <SkillField profile={profile} onChange={setProfile} />
          </>
        )}
        {step === "voorkeuren" && (
          <>
            <p className="lede">Niet verplicht. Sla dit over als je de Coach wilt laten kiezen.</p>
            <FocusField profile={profile} onChange={setProfile} />
            <ExercisePrefs profile={profile} onChange={setProfile} />
          </>
        )}
        {step === "klaar" && <Summary profile={profile} replacing={replacing} />}

        {problem && <p className="hint">{problem}</p>}
        <ErrorNote error={start.error} />
        <div className="wizard-foot">
          {step === "klaar" ? (
            <button className="btn btn-volt btn-block coach-submit" disabled={start.isPending}>
              <Icon name="spark" size={18} /> {start.isPending ? "Programma maken…" : "Maak mijn programma"}
            </button>
          ) : (
            <button className="btn btn-primary btn-block coach-submit" disabled={!!problem}>
              {step === "welkom" ? "Aan de slag" : "Volgende"}
            </button>
          )}
          {step === "welkom" ? (
            <Link className="btn btn-ghost btn-block" to="/programs">
              Liever zelf een training bouwen
            </Link>
          ) : (
            <button type="button" className="btn btn-ghost btn-block" onClick={back}>
              {index === 0 ? "Annuleren" : "Terug"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Het laatste scherm: wat de Coach gaat maken. */
function Summary({ profile, replacing }: { profile: CoachProfile; replacing: boolean }) {
  const used = TEMPLATE_KEYS.filter((key) => profile.rhythm.some((s) => templateOf(s.kind) === key));
  return (
    <>
      <p className="lede">
        Zo ziet je week eruit. De Coach maakt hier {COACH_WEEKS} weken van en stelt elke week bij op hoe het ging.
      </p>
      <section className="coach-weekbox">
        <WeekStrip
          cells={WEEKDAYS.map((_, weekday) => profile.rhythm.filter((s) => s.weekday === weekday))}
          label="Je weekritme"
        />
      </section>
      <dl className="summary">
        <div>
          <dt>Doel</dt>
          <dd>{GOAL_TEXT[profile.goal].label}</dd>
        </div>
        {used.map((key) => (
          <div key={key}>
            <dt>{TEMPLATE_TEXT[key].label}</dt>
            <dd>
              {templateTotal(profile, key)} min
              <small>
                {TEMPLATE_BLOCKS[key]
                  .filter((type) => (profile.templates[key][type] ?? 0) > 0)
                  .map((type) => `${BLOCK_LABEL[type].toLowerCase()} ${profile.templates[key][type]}`)
                  .join(" · ")}
              </small>
            </dd>
          </div>
        ))}
        {used.includes("strength") && (profile.templates.strength.skill ?? 0) > 0 && (
          <div>
            <dt>Skill</dt>
            <dd>{SKILL_TEXT[profile.skill].label}</dd>
          </div>
        )}
        {profile.focus.length > 0 && (
          <div>
            <dt>Extra aandacht</dt>
            <dd>{profile.focus.map((p) => PATTERN_LABEL[p]).join(", ")}</dd>
          </div>
        )}
        {(profile.favorites.length > 0 || profile.excluded.length > 0) && (
          <div>
            <dt>Oefeningen</dt>
            <dd>
              {[
                profile.favorites.length && plural(profile.favorites.length, "favoriet", "favorieten"),
                profile.excluded.length && `${profile.excluded.length} niet doen`,
              ]
                .filter(Boolean)
                .join(", ")}
            </dd>
          </div>
        )}
      </dl>
      {replacing && (
        <p className="hint">
          Je huidige programma van de Coach wordt vervangen en begint weer bij week 1. Wat je gelogd hebt blijft bewaard.
        </p>
      )}
    </>
  );
}

/* --- De vragen ------------------------------------------------------------ */

interface FieldProps {
  profile: CoachProfile;
  onChange: (p: CoachProfile) => void;
}

function GoalField({ profile, onChange }: FieldProps) {
  return (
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
  );
}

function EquipmentField({ profile, onChange }: FieldProps) {
  const has = (e: CoachEquipment) => profile.equipment.includes(e);
  const toggle = (e: CoachEquipment) => {
    if (!has(e)) return onChange({ ...profile, equipment: [...profile.equipment, e] });
    onChange({
      ...profile,
      equipment: profile.equipment.filter((x) => x !== e),
      // Zonder barbell worden de barbelldagen bodyweightdagen.
      rhythm:
        e === "barbell"
          ? profile.rhythm.map((s) => (s.kind === "barbell" ? { ...s, kind: "bodyweight" as const } : s))
          : profile.rhythm,
    });
  };
  return (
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
      <p className="hint">Niets aangevinkt? Dan traint de Coach je met je eigen lichaamsgewicht.</p>
    </fieldset>
  );
}

function SkillField({ profile, onChange }: FieldProps) {
  const skillMinutes = profile.templates.strength.skill ?? 0;
  if (!profile.rhythm.some((s) => isStrength(s.kind))) return null;
  return (
    <fieldset className="coach-q">
      <legend>Welke skill?</legend>
      <div className="coach-options">
        {COACH_SKILLS.map((k) => (
          <Option
            key={k}
            name="skill"
            checked={profile.skill === k}
            onChange={() => onChange({ ...profile, skill: k })}
            {...SKILL_TEXT[k]}
          />
        ))}
      </div>
      {skillMinutes === 0 && (
        <p className="hint">Je krachttraining heeft nu geen skillblok. Geef het hierboven minuten om te oefenen.</p>
      )}
    </fieldset>
  );
}

function FocusField({ profile, onChange }: FieldProps) {
  const toggle = (p: CoachPattern) =>
    onChange({
      ...profile,
      focus: profile.focus.includes(p) ? profile.focus.filter((x) => x !== p) : [...profile.focus, p].slice(0, 2),
    });
  return (
    <fieldset className="coach-q">
      <legend>Extra aandacht</legend>
      <p className="hint">Kies er hooguit twee. Die krijgen een extra set en gaan voor als de tijd krap is.</p>
      <div className="chips">
        {COACH_PATTERNS.map((p) => (
          <button
            key={p}
            type="button"
            className="chip"
            aria-pressed={profile.focus.includes(p)}
            disabled={!profile.focus.includes(p) && profile.focus.length >= 2}
            onClick={() => toggle(p)}
          >
            {PATTERN_LABEL[p]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Alle vragen onder elkaar, voor Instellingen. Het niveau hoort alleen bij de start. */
function ProfileFields({ profile, onChange }: FieldProps) {
  return (
    <>
      <GoalField profile={profile} onChange={onChange} />
      <EquipmentField profile={profile} onChange={onChange} />
      <RhythmField profile={profile} onChange={onChange} />
      <TemplatesField profile={profile} onChange={onChange} />
      <SkillField profile={profile} onChange={onChange} />
      <FocusField profile={profile} onChange={onChange} />
      <ExercisePrefs profile={profile} onChange={onChange} />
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

/* --- Weekritme ------------------------------------------------------------ */

interface StripCell {
  kind: CoachKind;
  done?: boolean;
}

/**
 * De week als zeven kolommen, maandag tot zondag. Elke sessie is een staande
 * tegel in de kleur van zijn blok; een lege kolom is een rustdag.
 */
function WeekStrip({
  cells,
  selected,
  onSelect,
  today,
  label,
}: {
  cells: StripCell[][];
  selected?: number;
  onSelect?: (weekday: number) => void;
  today?: number;
  label: string;
}) {
  return (
    <ol className="week-strip" aria-label={label}>
      {WEEKDAYS.map((name, weekday) => {
        const list = cells[weekday] ?? [];
        const text = list.length ? list.map((c) => KIND_LABEL[c.kind] + (c.done ? ", gedaan" : "")).join(" en ") : "rust";
        const inner = (
          <>
            <span className="week-strip-day" aria-hidden="true">
              {WEEKDAY_SHORT[weekday]}
            </span>
            <span className="sr-only">
              {name}: {text}
            </span>
            <span className="week-tiles" aria-hidden="true">
              {list.length ? (
                list.map((c, i) => (
                  <span key={i} className="week-tile" data-block={KIND_BLOCK[c.kind]} data-done={c.done ? "" : undefined}>
                    <span>{KIND_SHORT[c.kind]}</span>
                  </span>
                ))
              ) : (
                <span className="week-tile" data-rest="">
                  <span>Rust</span>
                </span>
              )}
            </span>
          </>
        );
        return (
          <li key={weekday} data-today={today === weekday ? "" : undefined}>
            {onSelect ? (
              <button type="button" aria-pressed={selected === weekday} onClick={() => onSelect(weekday)}>
                {inner}
              </button>
            ) : (
              <div>{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function RhythmField({ profile, onChange }: { profile: CoachProfile; onChange: (p: CoachProfile) => void }) {
  const [selected, setSelected] = useState(() => profile.rhythm[0]?.weekday ?? 0);
  const cells: StripCell[][] = WEEKDAYS.map((_, weekday) => profile.rhythm.filter((s) => s.weekday === weekday));
  const current = profile.rhythm.find((s) => s.weekday === selected)?.kind ?? null;

  const setKind = (kind: CoachKind | null) => {
    const rest = profile.rhythm.filter((s) => s.weekday !== selected);
    onChange({
      ...profile,
      rhythm: kind ? [...rest, { weekday: selected, kind }].sort((a, b) => a.weekday - b.weekday) : rest,
      // Een barbelldag kan niet zonder barbell.
      equipment:
        kind === "barbell" && !profile.equipment.includes("barbell") ? [...profile.equipment, "barbell"] : profile.equipment,
    });
  };

  const strength = profile.rhythm.filter((s) => isStrength(s.kind)).length;
  const mobility = profile.rhythm.filter((s) => s.kind === "mobility").length;
  const conditioning = profile.rhythm.filter((s) => s.kind === "conditioning").length;
  const parts = [strength && `${strength}× kracht`, mobility && `${mobility}× mobiliteit`, conditioning && `${conditioning}× conditie`];

  return (
    <fieldset className="coach-q">
      <legend>Jouw week</legend>
      <p className="hint">Tik een dag aan en kies wat je dan doet. Schuiven kan later altijd nog, per week.</p>
      <WeekStrip cells={cells} selected={selected} onSelect={setSelected} label="Je weekritme" />
      <div className="rhythm-pick">
        <strong>{WEEKDAYS[selected]}</strong>
        <div className="chips" role="group" aria-label={`Wat doe je op ${WEEKDAYS[selected].toLowerCase()}?`}>
          <button type="button" className="chip" aria-pressed={current === null} onClick={() => setKind(null)}>
            Rust
          </button>
          {COACH_KINDS.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={current === k} onClick={() => setKind(k)}>
              {KIND_SHORT[k]}
            </button>
          ))}
        </div>
        <small className="muted">{current ? KIND_NOTE[current] : "Een rustdag. Herstel hoort bij de training."}</small>
      </div>
      <p className="rhythm-sum">
        <strong>{plural(profile.rhythm.length, "training", "trainingen")} per week</strong>
        {profile.rhythm.length > 0 && <span className="muted"> · {parts.filter(Boolean).join(", ")}</span>}
      </p>
    </fieldset>
  );
}

/* --- Tijdblokken ---------------------------------------------------------- */

function TemplatesField({ profile, onChange }: { profile: CoachProfile; onChange: (p: CoachProfile) => void }) {
  const used = TEMPLATE_KEYS.filter((key) => profile.rhythm.some((s) => templateOf(s.kind) === key));
  if (!used.length) return null;

  const setMinutes = (key: keyof CoachTemplates, type: BlockType, minutes: number) =>
    onChange({
      ...profile,
      templates: { ...profile.templates, [key]: { ...profile.templates[key], [type]: minutes } },
    });

  return (
    <fieldset className="coach-q">
      <legend>Hoe ziet een sessie eruit?</legend>
      <p className="hint">Elk blok krijgt zijn eigen tijd, in stappen van vijf minuten. Op nul doet een blok niet mee.</p>
      {used.map((key) => {
        const total = templateTotal(profile, key);
        return (
          <section key={key} className="template">
            <header>
              <span>
                <strong>{TEMPLATE_TEXT[key].label}</strong>
                <small>{TEMPLATE_TEXT[key].note}</small>
              </span>
              <span className="template-total">
                <strong>{total}</strong> min
              </span>
            </header>
            <ul className="block-bars block-bars-tall" aria-hidden="true">
              {TEMPLATE_BLOCKS[key]
                .filter((type) => (profile.templates[key][type] ?? 0) > 0)
                .map((type) => (
                  <li key={type} data-block={type} style={{ flexGrow: profile.templates[key][type] ?? 0 }} />
                ))}
            </ul>
            {TEMPLATE_BLOCKS[key].map((type) => {
              const minutes = profile.templates[key][type] ?? 0;
              return (
                <div key={type} className="template-row" data-block={type}>
                  <BlockTag type={type} />
                  <Stepper
                    label={`${BLOCK_LABEL[type]} in ${TEMPLATE_TEXT[key].label.toLowerCase()}`}
                    value={minutes}
                    max={BLOCK_MAX_MINUTES[type]}
                    // Een sessie duurt minstens tien minuten.
                    min={total - minutes >= 10 ? 0 : 10 - (total - minutes)}
                    onChange={(m) => setMinutes(key, type, m)}
                  />
                </div>
              );
            })}
          </section>
        );
      })}
    </fieldset>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label="Vijf minuten minder" disabled={value - 5 < min} onClick={() => onChange(value - 5)}>
        −
      </button>
      <output aria-live="polite">{value ? `${value} min` : "uit"}</output>
      <button type="button" aria-label="Vijf minuten meer" disabled={value + 5 > max} onClick={() => onChange(value + 5)}>
        +
      </button>
    </div>
  );
}

/* --- Favorieten en uitsluitingen ------------------------------------------ */

function ExercisePrefs({ profile, onChange }: { profile: CoachProfile; onChange: (p: CoachProfile) => void }) {
  const exercises = useExerciseMap();
  const groups = coachExerciseGroups().filter((g) => g.label !== "Barbell" || profile.equipment.includes("barbell"));
  const fav = new Set(profile.favorites);
  const out = new Set(profile.excluded);

  const set = (id: string, to: "favorite" | "excluded") => {
    const favorites = profile.favorites.filter((x) => x !== id);
    const excluded = profile.excluded.filter((x) => x !== id);
    if (to === "favorite" && !fav.has(id)) favorites.push(id);
    if (to === "excluded" && !out.has(id)) excluded.push(id);
    onChange({ ...profile, favorites, excluded });
  };

  return (
    <fieldset className="coach-q">
      <legend>Jouw oefeningen</legend>
      <p className="hint">
        Een hartje: die wil je vaker zien. Een streep erdoor: die slaat de Coach over, bijvoorbeeld bij een blessure.
      </p>
      <div className="prefs">
        {groups.map((g) => {
          const marked = g.ids.filter((id) => fav.has(id) || out.has(id)).length;
          return (
            <details key={g.label}>
              <summary>
                <span>{g.label}</span>
                <span className="muted">{marked ? `${marked} gekozen` : `${g.ids.length}`}</span>
                <Icon name="down" size={18} />
              </summary>
              <ul>
                {g.ids.map((id) => {
                  const name = exercises.get(id)?.name ?? "…";
                  return (
                    <li key={id} data-state={fav.has(id) ? "favorite" : out.has(id) ? "excluded" : undefined}>
                      <span>{name}</span>
                      <button
                        type="button"
                        className="icon-btn pref-fav"
                        aria-label={`${name} is een favoriet`}
                        aria-pressed={fav.has(id)}
                        onClick={() => set(id, "favorite")}
                      >
                        <Icon name="heart" size={18} filled={fav.has(id)} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn pref-out"
                        aria-label={`${name} niet doen`}
                        aria-pressed={out.has(id)}
                        onClick={() => set(id, "excluded")}
                      >
                        <Icon name="ban" size={18} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
    </fieldset>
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
            <button onClick={() => navigate("/coach?nieuw")}>
              <Icon name="spark" size={18} /> Opnieuw beginnen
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

      <section className="coach-weekbox" aria-label="Deze week">
        <WeekStrip
          cells={WEEKDAYS.map((_, weekday) =>
            plan.days.filter((d) => d.weekday === weekday).map((d) => ({ kind: d.kind, done: d.sessionId !== null })),
          )}
          today={todayWeekday()}
          label="Je trainingen deze week"
        />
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

      <p className="coach-restart">
        Past dit programma niet meer?{" "}
        <Link className="link" to="/coach?nieuw">
          Begin opnieuw
        </Link>
      </p>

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
  const [moving, setMoving] = useState(false);
  const adapt = useCoachMutation((input: Parameters<typeof api.adaptCoachDay>[1]) => api.adaptCoachDay(day.id, input));
  const rate = useCoachMutation((rating: CoachRating) => api.rateCoachDay(day.id, rating));
  const done = day.sessionId !== null;
  const blocks = workout?.blocks.filter((b) => b.items.length) ?? [];
  const adapted = day.options.shorter || day.options.noEquipment || day.options.avoid.length > 0;
  const today = day.weekday === todayWeekday();
  // Plannen van vóór de tijdblokken kennen geen minuten per blok; dan telt het aantal oefeningen.
  const bars = day.blocks.length
    ? day.blocks.map((b) => ({ type: b.type, grow: b.minutes, minutes: b.minutes as number | null }))
    : blocks.map((b) => ({ type: b.type, grow: b.items.length, minutes: null }));

  return (
    <article className="coach-day" data-done={done ? "" : undefined} data-today={today && !done ? "" : undefined}>
      <header className="coach-day-head">
        <div>
          <span className="kicker">
            {dayLabel(day)}
            {day.focus === "upper" || day.focus === "lower" ? ` · ${FOCUS_LABEL[day.focus]}` : ""}
          </span>
          <h3>{KIND_LABEL[day.kind]}</h3>
        </div>
        {done ? (
          <span className="coach-status" data-done="">
            <Icon name="check" size={16} /> Gedaan
          </span>
        ) : (
          <span className="coach-status">
            <Icon name="clock" size={16} /> {day.minutes} min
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
          <div className="coach-blocks">
            <ul className="block-bars block-bars-tall" aria-hidden="true">
              {bars.map((b) => (
                <li key={b.type} data-block={b.type} style={{ flexGrow: b.grow }} />
              ))}
            </ul>
            <ul className="block-legend" aria-label="Blokken">
              {bars.map((b) => (
                <li key={b.type} data-block={b.type}>
                  <BlockTag type={b.type} />
                  {b.minutes !== null && <span>{b.minutes} min</span>}
                </li>
              ))}
            </ul>
          </div>

          <details className="coach-items">
            <summary>
              <span>{workout ? `${itemCount(workout)} oefeningen` : "Oefeningen"}</span>
              <Icon name="down" size={18} />
            </summary>
            {blocks.map((b) => (
              <section key={b.id} data-block={b.type}>
                <BlockTag type={b.type} />
                {b.note && <p className="muted coach-block-note">{b.note}</p>}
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
            <button className="chip" onClick={() => setMoving(true)}>
              <Icon name="calendar" size={14} /> Verplaats
            </button>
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
              className={today ? "btn btn-volt" : "btn btn-primary"}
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
          {moving && <MoveSheet day={day} plan={plan} onClose={() => setMoving(false)} />}
        </>
      )}
    </article>
  );
}

/** Schuif een training naar een andere dag van deze week. Je vaste ritme blijft zoals het is. */
function MoveSheet({ day, plan, onClose }: { day: CoachDay; plan: CoachPlan; onClose: () => void }) {
  const move = useCoachMutation((weekday: number) => api.moveCoachDay(day.id, weekday));
  const today = todayWeekday();
  return (
    <Sheet title={`${KIND_LABEL[day.kind]} verplaatsen`} onClose={onClose}>
      <div className="form">
        <p className="muted">Alleen voor deze week. Je vaste ritme pas je aan bij Instellingen.</p>
        <ul className="move-list">
          {WEEKDAYS.map((name, weekday) => {
            const others = plan.days.filter((d) => d.id !== day.id && d.weekday === weekday);
            const here = weekday === day.weekday;
            return (
              <li key={weekday}>
                <button
                  aria-current={here ? "true" : undefined}
                  disabled={here || move.isPending}
                  onClick={() => move.mutate(weekday, { onSuccess: onClose })}
                >
                  <span>
                    <strong>{name}</strong>
                    {weekday === today && <em>vandaag</em>}
                  </span>
                  <small>
                    {here
                      ? "Staat hier nu"
                      : others.length
                        ? `Ook: ${others.map((d) => KIND_SHORT[d.kind]).join(", ")}`
                        : "Vrij"}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
        <ErrorNote error={move.error} />
      </div>
    </Sheet>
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
  const save = useCoachMutation(() => {
    // Het niveau hoort bij de start; daarna leert de Coach het zelf.
    const { level: _level, ...rest } = profile;
    return api.updateCoach(rest);
  });
  const problem = profileProblem(profile);
  return (
    <Sheet
      title="Instellingen"
      onClose={onClose}
      footer={
        <button
          className="btn btn-primary btn-block"
          disabled={save.isPending || !!problem}
          onClick={() => save.mutate(undefined, { onSuccess: onClose })}
        >
          Opslaan
        </button>
      }
    >
      <div className="form">
        <p className="muted">De trainingen die je deze week nog niet hebt gedaan, maakt de Coach opnieuw.</p>
        <ProfileFields profile={profile} onChange={setProfile} />
        {problem && <p className="hint">{problem}</p>}
        <ErrorNote error={save.error} />
      </div>
    </Sheet>
  );
}

/* --- Afgerond ------------------------------------------------------------- */

function Done({ plan }: { plan: CoachPlan }) {
  const navigate = useNavigate();
  const again = useCoachMutation(() => api.startCoach({ ...plan.profile, carry: true }));
  const busy = again.isPending;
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
        <Link className="btn btn-block" to="/coach?nieuw" aria-disabled={busy}>
          Opnieuw instellen
        </Link>
        <Link className="btn btn-ghost btn-block" to="/progress">
          Naar Voortgang
        </Link>
        <ErrorNote error={again.error} />
      </div>
    </div>
  );
}
