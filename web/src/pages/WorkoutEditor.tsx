import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
  BLOCK_TYPES,
  type Block,
  type BlockType,
  type Exercise,
  type Measure,
  type SetValues,
  type Workout,
  type WorkoutItem,
} from "../../../shared/types";
import { api } from "../api";
import { ExercisePicker, useExerciseMap } from "../components/ExercisePicker";
import { ErrorNote, Icon, Loading, NumInput } from "../components/ui";
import { BLOCK_LABEL, setsText } from "../format";
import { defaultSet, emptyWorkout, newBlock, newItem, uniform } from "../workout";
import { usePrograms } from "./Programs";

export function WorkoutEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data, isPending, error } = usePrograms();

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const existing = id === "new" ? null : data.workouts.find((w) => w.id === id);
  if (id !== "new" && !existing) return <ErrorNote error={new Error("Deze training bestaat niet (meer).")} />;
  const program = params.get("program");
  const initial =
    existing ?? emptyWorkout(program && data.programs.some((p) => p.id === program) ? program : null);

  // De key zorgt dat het formulier opnieuw begint als je naar een andere training gaat.
  return <Editor key={initial.id} initial={initial} isNew={!existing} />;
}

function Editor({ initial, isNew }: { initial: Workout; isNew: boolean }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: programData } = usePrograms();
  const exercises = useExerciseMap();
  const [workout, setWorkout] = useState(initial);
  const [pickFor, setPickFor] = useState<string | null>(null);

  const setBlocks = (fn: (blocks: Block[]) => Block[]) => setWorkout((w) => ({ ...w, blocks: fn(w.blocks) }));
  const updateBlock = (blockId: string, fn: (b: Block) => Block) =>
    setBlocks((blocks) => blocks.map((b) => (b.id === blockId ? fn(b) : b)));
  const updateItem = (blockId: string, itemId: string, fn: (it: WorkoutItem) => WorkoutItem) =>
    updateBlock(blockId, (b) => ({ ...b, items: b.items.map((it) => (it.id === itemId ? fn(it) : it)) }));

  const filled = workout.blocks.filter((b) => b.items.length);
  const save = useMutation({
    // Lege blokken slaan we niet op; ze zijn alleen een hulp bij het bouwen.
    mutationFn: () =>
      api.saveWorkout(workout.id, { name: workout.name.trim(), programId: workout.programId, blocks: filled }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["programs"] });
      navigate("/programs");
    },
  });
  const canSave = workout.name.trim().length > 0 && filled.length > 0 && !save.isPending;
  const pickBlock = workout.blocks.find((b) => b.id === pickFor);

  return (
    <div className="page editor">
      <header className="editor-bar">
        <button className="icon-btn" onClick={() => navigate("/programs")} aria-label="Terug naar programma's">
          <Icon name="back" />
        </button>
        <input
          className="editor-name"
          placeholder="Naam van de training"
          aria-label="Naam van de training"
          maxLength={80}
          autoFocus={isNew}
          value={workout.name}
          onChange={(e) => setWorkout((w) => ({ ...w, name: e.target.value }))}
        />
        <button className="btn btn-primary" disabled={!canSave} onClick={() => save.mutate()}>
          Opslaan
        </button>
      </header>
      <ErrorNote error={save.error} />

      {programData && programData.programs.length > 0 && (
        <label className="field field-inline">
          <span>Programma</span>
          <select
            value={workout.programId ?? ""}
            onChange={(e) => setWorkout((w) => ({ ...w, programId: e.target.value || null }))}
          >
            <option value="">Losse training</option>
            {programData.programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {workout.blocks.map((block, index) => (
        <section key={block.id} className="block" data-block={block.type}>
          <header className="block-head">
            <h2>{BLOCK_LABEL[block.type]}</h2>
            <input
              className="block-note"
              placeholder={block.type === "finisher" ? "bv. AMRAP 8 min" : "Notitie (optioneel)"}
              aria-label={`Notitie bij ${BLOCK_LABEL[block.type]}`}
              maxLength={300}
              value={block.note ?? ""}
              onChange={(e) => updateBlock(block.id, (b) => ({ ...b, note: e.target.value }))}
            />
            <div className="block-tools">
              <label className="block-minutes">
                <input
                  inputMode="numeric"
                  placeholder="–"
                  aria-label={`Minuten voor ${BLOCK_LABEL[block.type]}`}
                  value={block.minutes ?? ""}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    updateBlock(block.id, (b) => ({ ...b, minutes: Number.isFinite(n) && n > 0 ? Math.min(n, 180) : null }));
                  }}
                />
                min
              </label>
              <button
                className="icon-btn"
                aria-label="Blok omhoog"
                disabled={index === 0}
                onClick={() => setBlocks((bs) => move(bs, index, -1))}
              >
                <Icon name="up" size={18} />
              </button>
              <button
                className="icon-btn"
                aria-label="Blok omlaag"
                disabled={index === workout.blocks.length - 1}
                onClick={() => setBlocks((bs) => move(bs, index, 1))}
              >
                <Icon name="down" size={18} />
              </button>
              <button
                className="icon-btn"
                aria-label="Blok verwijderen"
                onClick={() => setBlocks((bs) => bs.filter((b) => b.id !== block.id))}
              >
                <Icon name="x" size={18} />
              </button>
            </div>
          </header>

          {block.items.map((item, i) => {
            const exercise = exercises.get(item.exerciseId);
            return (
              <ItemRow
                key={item.id}
                item={item}
                name={exercise?.name ?? "Onbekende oefening"}
                measure={exercise?.measure ?? "reps"}
                blockType={block.type}
                onChange={(fn) => updateItem(block.id, item.id, fn)}
                onRemove={() => updateBlock(block.id, (b) => ({ ...b, items: b.items.filter((x) => x.id !== item.id) }))}
                onMove={(dir) => updateBlock(block.id, (b) => ({ ...b, items: move(b.items, i, dir) }))}
                isFirst={i === 0}
                isLast={i === block.items.length - 1}
              />
            );
          })}

          <button className="btn btn-add" onClick={() => setPickFor(block.id)}>
            <Icon name="plus" size={18} /> Oefening
          </button>
        </section>
      ))}

      <div className="add-blocks">
        <span className="muted">Blok toevoegen</span>
        <div className="chips">
          {BLOCK_TYPES.map((type) => (
            <button
              key={type}
              className="chip chip-block"
              data-block={type}
              onClick={() => setBlocks((bs) => [...bs, newBlock(type)])}
            >
              <Icon name="plus" size={14} /> {BLOCK_LABEL[type]}
            </button>
          ))}
        </div>
      </div>

      {pickBlock && (
        <ExercisePicker
          title={`Oefening voor ${BLOCK_LABEL[pickBlock.type].toLowerCase()}`}
          onClose={() => setPickFor(null)}
          onPick={(exercise: Exercise) =>
            updateBlock(pickBlock.id, (b) => ({ ...b, items: [...b.items, newItem(b.type, exercise)] }))
          }
        />
      )}
    </div>
  );
}

function move<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const to = index + dir;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

function ItemRow({
  item,
  name,
  measure,
  blockType,
  onChange,
  onRemove,
  onMove,
  isFirst,
  isLast,
}: {
  item: WorkoutItem;
  name: string;
  measure: Measure;
  blockType: BlockType;
  onChange: (fn: (it: WorkoutItem) => WorkoutItem) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  isFirst: boolean;
  isLast: boolean;
}) {
  // Zolang alle sets gelijk zijn volstaat één regel; anders tonen we elke set apart.
  const [perSet, setPerSet] = useState(!uniform(item.sets));
  const first = item.sets[0];

  const setAll = (patch: SetValues) => onChange((it) => ({ ...it, sets: it.sets.map((s) => ({ ...s, ...patch })) }));
  const setCount = (n: number | null) => {
    const count = Math.min(30, Math.max(1, n ?? 1));
    onChange((it) => {
      const last = it.sets[it.sets.length - 1] ?? defaultSet(blockType, measure);
      const sets = it.sets.slice(0, count);
      while (sets.length < count) sets.push({ ...last });
      return { ...it, sets };
    });
  };
  const setOne = (index: number, patch: SetValues) =>
    onChange((it) => ({ ...it, sets: it.sets.map((s, i) => (i === index ? { ...s, ...patch } : s)) }));

  return (
    <div className="item">
      <div className="item-head">
        <strong>{name}</strong>
        <div className="item-tools">
          <button className="icon-btn" aria-label={`${name} omhoog`} disabled={isFirst} onClick={() => onMove(-1)}>
            <Icon name="up" size={16} />
          </button>
          <button className="icon-btn" aria-label={`${name} omlaag`} disabled={isLast} onClick={() => onMove(1)}>
            <Icon name="down" size={16} />
          </button>
          <button className="icon-btn" aria-label={`${name} verwijderen`} onClick={onRemove}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>

      {perSet ? (
        <ol className="set-list">
          {item.sets.map((s, i) => (
            <li key={i}>
              <span className="set-no">{i + 1}</span>
              <SetFields measure={measure} set={s} onChange={(patch) => setOne(i, patch)} name={`${name} set ${i + 1}`} />
              <button
                className="icon-btn"
                aria-label={`Set ${i + 1} verwijderen`}
                disabled={item.sets.length === 1}
                onClick={() => onChange((it) => ({ ...it, sets: it.sets.filter((_, x) => x !== i) }))}
              >
                <Icon name="x" size={16} />
              </button>
            </li>
          ))}
          <li className="set-list-foot">
            <button className="link" onClick={() => setCount(item.sets.length + 1)}>
              + Set
            </button>
            {uniform(item.sets) && (
              <button className="link" onClick={() => setPerSet(false)}>
                Alle sets gelijk
              </button>
            )}
          </li>
        </ol>
      ) : (
        <div className="quick">
          <NumInput label={`${name}: aantal sets`} value={item.sets.length} onChange={setCount} unit="sets" />
          <span className="times">×</span>
          <SetFields measure={measure} set={first} onChange={setAll} name={name} />
          <button className="link" onClick={() => setPerSet(true)} title="Per set andere waarden">
            Per set
          </button>
        </div>
      )}
      {perSet && <p className="item-summary muted">{setsText(measure, item.sets)}</p>}
    </div>
  );
}

export function SetFields({
  measure,
  set,
  onChange,
  name,
}: {
  measure: Measure;
  set: SetValues;
  onChange: (patch: SetValues) => void;
  name: string;
}) {
  if (measure === "time") {
    return (
      <NumInput label={`${name}: seconden`} value={set.timeSec} onChange={(v) => onChange({ timeSec: v })} unit="sec" />
    );
  }
  return (
    <>
      <NumInput label={`${name}: herhalingen`} value={set.reps} onChange={(v) => onChange({ reps: v })} unit="reps" />
      {measure === "weight_reps" && (
        <>
          <span className="times">×</span>
          <NumInput
            label={`${name}: gewicht in kg`}
            value={set.weightKg}
            onChange={(v) => onChange({ weightKg: v })}
            decimal
            unit="kg"
          />
        </>
      )}
    </>
  );
}
