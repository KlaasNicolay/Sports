import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CATEGORIES, MEASURES, type Category, type Exercise, type Measure } from "../../../shared/types";
import { api } from "../api";
import { CATEGORY_LABEL, MEASURE_LABEL } from "../format";
import { ErrorNote, Icon, Loading, Sheet } from "./ui";

export function useExercises() {
  return useQuery({ queryKey: ["exercises"], queryFn: api.exercises, staleTime: 5 * 60_000 });
}

/** Zoekt oefeningen op naam of id, voor snelle weergave. */
export function useExerciseMap(): Map<string, Exercise> {
  const { data } = useExercises();
  return useMemo(() => new Map((data ?? []).map((e) => [e.id, e])), [data]);
}

type Filter = Category | "all" | "custom";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Alles" },
  { value: "barbell", label: "Barbell" },
  { value: "gymnastics", label: "Gymnastics" },
  { value: "bodyweight", label: "Bodyweight" },
  { value: "mobility", label: "Mobiliteit" },
  { value: "custom", label: "Eigen" },
];

/**
 * Kiezer voor oefeningen. Blijft open zodat je er meerdere achter elkaar
 * kunt toevoegen; een vinkje laat zien wat je net hebt toegevoegd.
 */
export function ExercisePicker({
  title,
  onPick,
  onClose,
}: {
  title: string;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const { data: exercises, isPending } = useExercises();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [added, setAdded] = useState<Record<string, number>>({});
  const [creating, setCreating] = useState(false);

  const q = query.trim().toLowerCase();
  const list = useMemo(
    () =>
      (exercises ?? []).filter((e) => {
        if (filter === "custom" ? !e.custom : filter !== "all" && e.category !== filter) return false;
        return !q || e.name.toLowerCase().includes(q);
      }),
    [exercises, filter, q],
  );

  const pick = (e: Exercise) => {
    onPick(e);
    setAdded((a) => ({ ...a, [e.id]: (a[e.id] ?? 0) + 1 }));
  };
  const total = Object.values(added).reduce((a, b) => a + b, 0);

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-block" onClick={onClose}>
          {total ? `Klaar · ${total} toegevoegd` : "Klaar"}
        </button>
      }
    >
      <div className="picker-search">
        <Icon name="search" size={18} />
        <input
          autoFocus
          type="search"
          placeholder="Zoek een oefening"
          aria-label="Zoek een oefening"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="chips" role="group" aria-label="Categorie">
        {FILTERS.map((f) => (
          <button key={f.value} className="chip" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {isPending ? (
        <Loading />
      ) : (
        <ul className="picker-list">
          {list.map((e) => (
            <li key={e.id}>
              <button className="picker-row" onClick={() => pick(e)}>
                <span className="picker-name">{e.name}</span>
                <span className="muted">{e.custom ? "Eigen" : CATEGORY_LABEL[e.category]}</span>
                <span className="picker-add" data-added={added[e.id] ? "" : undefined}>
                  {added[e.id] ? <Icon name="check" size={16} /> : <Icon name="plus" size={16} />}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {creating ? (
        <NewExercise
          initialName={query.trim()}
          onCancel={() => setCreating(false)}
          onCreated={(e) => {
            setCreating(false);
            setQuery("");
            pick(e);
          }}
        />
      ) : (
        <button className="btn btn-ghost btn-block" onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} />
          {q && !list.length ? `"${query.trim()}" toevoegen als eigen oefening` : "Eigen oefening toevoegen"}
        </button>
      )}
    </Sheet>
  );
}

function NewExercise({
  initialName,
  onCreated,
  onCancel,
}: {
  initialName: string;
  onCreated: (e: Exercise) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState<Category>("other");
  const [measure, setMeasure] = useState<Measure>("weight_reps");
  const create = useMutation({
    mutationFn: () => api.createExercise({ name, category, measure }),
    onSuccess: async (exercise) => {
      qc.setQueryData<Exercise[]>(["exercises"], (old) =>
        [...(old ?? []), exercise].sort((a, b) => a.name.localeCompare(b.name)),
      );
      onCreated(exercise);
    },
  });

  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        create.mutate();
      }}
    >
      <h3>Eigen oefening</h3>
      <label className="field">
        <span>Naam</span>
        <input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Categorie</span>
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Je logt</span>
          <select value={measure} onChange={(e) => setMeasure(e.target.value as Measure)}>
            {MEASURES.map((m) => (
              <option key={m} value={m}>
                {MEASURE_LABEL[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ErrorNote error={create.error} />
      <div className="row-end">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Annuleren
        </button>
        <button className="btn btn-primary" disabled={create.isPending || !name.trim()}>
          Toevoegen
        </button>
      </div>
    </form>
  );
}
