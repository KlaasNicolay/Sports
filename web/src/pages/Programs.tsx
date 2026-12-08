import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Program, Workout } from "../../../shared/types";
import { api } from "../api";
import { useCoach } from "../coach";
import { CoachCard } from "../components/CoachCard";
import { Confirm } from "../components/Confirm";
import { Empty, ErrorNote, Icon, Loading, PageHead, Sheet } from "../components/ui";
import { BLOCK_LABEL } from "../format";
import { itemCount, sampleProgram, uid } from "../workout";

export function usePrograms() {
  return useQuery({ queryKey: ["programs"], queryFn: api.programs });
}

export function Programs() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, isPending, error } = usePrograms();
  const { data: coach } = useCoach();
  const [naming, setNaming] = useState<{ program: Program | null } | null>(null);
  const [removing, setRemoving] = useState<{ kind: "program"; item: Program } | { kind: "workout"; item: Workout } | null>(
    null,
  );
  const refresh = () => qc.invalidateQueries({ queryKey: ["programs"] });

  const sample = useMutation({
    mutationFn: async () => {
      const s = sampleProgram();
      const program = await api.createProgram(s.name);
      for (const w of s.workouts) await api.saveWorkout(uid(), { ...w, programId: program.id });
    },
    onSettled: refresh,
  });
  const duplicate = useMutation({
    mutationFn: (w: Workout) =>
      api.saveWorkout(uid(), { name: `${w.name} (kopie)`, programId: w.programId, blocks: w.blocks }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      removing!.kind === "program" ? api.deleteProgram(removing!.item.id) : api.deleteWorkout(removing!.item.id),
    onSuccess: () => setRemoving(null),
    // Het programma van de Coach weggooien stopt ook de Coach.
    onSettled: () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["coach"] })]),
  });

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const loose = data.workouts.filter((w) => !w.programId);
  const isEmpty = !data.programs.length && !loose.length;

  return (
    <div className="page">
      <PageHead
        title="Programma's"
        actions={
          <button className="btn btn-primary" onClick={() => setNaming({ program: null })}>
            <Icon name="plus" size={18} /> Programma
          </button>
        }
      />

      {/* Met een lopend plan staat de Coach hieronder al als programma. */}
      {coach?.status !== "active" && <CoachCard />}

      {isEmpty && (
        <Empty title="Nog geen programma">
          <p>
            Een programma is een reeks trainingen. Elke training bouw je op uit blokken: warming-up, skill, kracht en
            finisher.
          </p>
          <div className="row-center">
            <button className="btn btn-primary" onClick={() => sample.mutate()} disabled={sample.isPending}>
              Begin met een voorbeeld
            </button>
            <button className="btn" onClick={() => navigate("/workouts/new")}>
              Losse training bouwen
            </button>
          </div>
          <ErrorNote error={sample.error} />
        </Empty>
      )}

      {data.programs.map((p) => {
        const workouts = data.workouts.filter((w) => w.programId === p.id);
        const byCoach = coach?.status === "active" && coach.programId === p.id;
        return (
          <section key={p.id} className="program">
            <header className="section-head">
              <div>
                <h2>{p.name}</h2>
                {byCoach && (
                  <Link className="coach-link" to="/coach">
                    {p.description || "Gemaakt door de Coach"} · naar de Coach
                  </Link>
                )}
              </div>
              <Menu label={`Opties voor ${p.name}`}>
                <button onClick={() => setNaming({ program: p })}>
                  <Icon name="edit" size={18} /> Naam wijzigen
                </button>
                <button className="danger" onClick={() => setRemoving({ kind: "program", item: p })}>
                  <Icon name="trash" size={18} /> Verwijderen
                </button>
              </Menu>
            </header>
            <div className="workout-grid">
              {workouts.map((w) => (
                <WorkoutCard
                  key={w.id}
                  workout={w}
                  onDuplicate={() => duplicate.mutate(w)}
                  onRemove={() => setRemoving({ kind: "workout", item: w })}
                />
              ))}
              <Link className="workout-add" to={`/workouts/new?program=${p.id}`}>
                <Icon name="plus" /> Training toevoegen
              </Link>
            </div>
          </section>
        );
      })}

      {!isEmpty && (
        <section className="program">
          <header className="section-head">
            <h2>Losse trainingen</h2>
          </header>
          <div className="workout-grid">
            {loose.map((w) => (
              <WorkoutCard
                key={w.id}
                workout={w}
                onDuplicate={() => duplicate.mutate(w)}
                onRemove={() => setRemoving({ kind: "workout", item: w })}
              />
            ))}
            <Link className="workout-add" to="/workouts/new">
              <Icon name="plus" /> Training toevoegen
            </Link>
          </div>
        </section>
      )}

      {naming && <ProgramName program={naming.program} onClose={() => setNaming(null)} />}
      {removing && (
        <Confirm
          title={removing.kind === "program" ? "Programma verwijderen?" : "Training verwijderen?"}
          message={
            removing.kind === "program"
              ? `"${removing.item.name}" en alle trainingen erin verdwijnen. Wat je al gelogd hebt blijft bewaard.`
              : `"${removing.item.name}" verdwijnt uit je programma. Wat je al gelogd hebt blijft bewaard.`
          }
          confirmLabel="Verwijderen"
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function WorkoutCard({
  workout,
  onDuplicate,
  onRemove,
}: {
  workout: Workout;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const blocks = workout.blocks.filter((b) => b.items.length);
  return (
    <article className="workout-card">
      <Link to={`/workouts/${workout.id}`} className="workout-card-main">
        <h3>{workout.name}</h3>
        <ul className="block-bars" aria-label="Blokken">
          {blocks.map((b) => (
            <li key={b.id} data-block={b.type} style={{ flexGrow: b.items.length }}>
              <span>{BLOCK_LABEL[b.type]}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          {itemCount(workout)} oefeningen · {blocks.length} blokken
        </p>
      </Link>
      <div className="workout-card-actions">
        <Link className="btn btn-volt" to={`/train?start=${workout.id}`}>
          <Icon name="play" size={16} filled /> Start
        </Link>
        <Menu label={`Opties voor ${workout.name}`}>
          <Link to={`/workouts/${workout.id}`}>
            <Icon name="edit" size={18} /> Bewerken
          </Link>
          <button onClick={onDuplicate}>
            <Icon name="copy" size={18} /> Dupliceren
          </button>
          <button className="danger" onClick={onRemove}>
            <Icon name="trash" size={18} /> Verwijderen
          </button>
        </Menu>
      </div>
    </article>
  );
}

/** Klein uitklapmenu; sluit zodra je een optie kiest. */
export function Menu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details
      className="menu"
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest(".menu-items")) e.currentTarget.removeAttribute("open");
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.removeAttribute("open");
      }}
    >
      <summary className="icon-btn" aria-label={label}>
        <Icon name="more" />
      </summary>
      <div className="menu-items">{children}</div>
    </details>
  );
}

function ProgramName({ program, onClose }: { program: Program | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(program?.name ?? "");
  const save = useMutation({
    mutationFn: () => (program ? api.updateProgram(program.id, { name }) : api.createProgram(name)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["programs"] });
      onClose();
    },
  });
  return (
    <Sheet title={program ? "Naam wijzigen" : "Nieuw programma"} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <label className="field">
          <span>Naam</span>
          <input
            autoFocus
            required
            maxLength={80}
            placeholder="bv. Kracht 3× per week"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <ErrorNote error={save.error} />
        <button className="btn btn-primary btn-block" disabled={save.isPending || !name.trim()}>
          {program ? "Opslaan" : "Programma aanmaken"}
        </button>
      </form>
    </Sheet>
  );
}
