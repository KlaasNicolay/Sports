import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import type { SessionDetail, SessionItem } from "../../../shared/types";
import { api } from "../api";
import { useMe } from "../auth";
import { Confirm } from "../components/Confirm";
import { useExercises } from "../components/ExercisePicker";
import { SessionStats, useKudos } from "../components/SessionCard";
import { Avatar, ErrorNote, Icon, Loading, PageHead, PrBadges } from "../components/ui";
import { BLOCK_LABEL, setText, when } from "../format";
import { blocksFromSession, uid } from "../workout";
import { Menu } from "./Programs";

export function SessionPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: session, isPending, error } = useQuery({ queryKey: ["session", id], queryFn: () => api.session(id) });

  if (isPending) return <Loading />;
  if (error) {
    return (
      <div className="page page-narrow">
        <PageHead title="Training" back={() => navigate(-1)} />
        <ErrorNote error={error} />
      </div>
    );
  }
  return <Detail session={session} />;
}

function Detail({ session }: { session: SessionDetail }) {
  const me = useMe();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const mine = session.user.id === me.id;
  const [removing, setRemoving] = useState(false);
  const kudos = useKudos(session);

  const remove = useMutation({
    mutationFn: () => api.deleteSession(session.id),
    onSuccess: async () => {
      await qc.invalidateQueries();
      navigate("/", { replace: true });
    },
  });
  const share = useMutation({
    mutationFn: () =>
      api.patchSession(session.id, { visibility: session.visibility === "followers" ? "private" : "followers" }),
    onSettled: () => qc.invalidateQueries(),
  });

  // Opeenvolgende oefeningen uit hetzelfde blok staan onder één kop.
  const groups: { type: SessionItem["blockType"]; items: SessionItem[] }[] = [];
  for (const item of session.items) {
    const last = groups[groups.length - 1];
    if (last && last.type === item.blockType) last.items.push(item);
    else groups.push({ type: item.blockType, items: [item] });
  }

  return (
    <div className="page page-narrow">
      <PageHead
        title={session.name}
        back={() => navigate(-1)}
        actions={
          mine && (
            <Menu label="Opties voor deze training">
              <button onClick={() => share.mutate()}>
                <Icon name={session.visibility === "followers" ? "lock" : "user"} size={18} />
                {session.visibility === "followers" ? "Alleen voor mij" : "Delen met volgers"}
              </button>
              <button className="danger" onClick={() => setRemoving(true)}>
                <Icon name="trash" size={18} /> Verwijderen
              </button>
            </Menu>
          )
        }
      />

      <Link to={`/u/${session.user.handle}`} className="who">
        <Avatar name={session.user.name} />
        <span>
          <strong>{session.user.name}</strong>
          <small>
            {when(session.startedAt)}
            {session.source === "watch" && " · Apple Watch"}
            {session.visibility === "private" && " · Alleen jij"}
          </small>
        </span>
      </Link>

      <section className="card">
        <SessionStats session={session} />
        <PrBadges prs={session.prs} />
        {session.notes && <p className="session-notes">{session.notes}</p>}
      </section>

      {groups.map((g, i) => (
        <section key={i} className="block" data-block={g.type}>
          <header className="block-head">
            <h2>{BLOCK_LABEL[g.type]}</h2>
          </header>
          {g.items.map((item) => (
            <div key={item.position} className="item">
              <div className="item-head">
                <strong>{item.name}</strong>
                {mine && (
                  <Link className="link" to={`/progress/${item.exerciseId}`}>
                    Voortgang
                  </Link>
                )}
              </div>
              <ol className="done-sets">
                {item.sets.map((s, n) => (
                  <li key={n}>{setText(item.measure, s)}</li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      ))}

      {session.items.length > 0 && <SaveAsWorkout session={session} />}

      <section className="card" id="reacties">
        <div className="session-actions">
          <button
            className="action"
            aria-pressed={session.hasKudos}
            aria-label={session.hasKudos ? "Kudos intrekken" : "Kudos geven"}
            onClick={() => kudos.mutate()}
            disabled={kudos.isPending}
          >
            <Icon name="heart" size={18} filled={session.hasKudos} />
            {session.kudosCount > 0 ? session.kudosCount : ""} Kudos
          </button>
          {session.kudos.length > 0 && (
            <span className="muted kudos-names">{session.kudos.map((u) => u.name).join(", ")}</span>
          )}
        </div>
        <Comments session={session} />
      </section>

      {removing && (
        <Confirm
          title="Training verwijderen?"
          message="De training, de kudos en de reacties verdwijnen. Dit kun je niet terugdraaien."
          confirmLabel="Verwijderen"
          busy={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setRemoving(false)}
        />
      )}
    </div>
  );
}

function Comments({ session }: { session: SessionDetail }) {
  const me = useMe();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const refresh = () => qc.invalidateQueries();
  const add = useMutation({
    mutationFn: () => api.comment(session.id, text.trim()),
    onSuccess: () => setText(""),
    onSettled: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => api.deleteComment(id), onSettled: refresh });

  return (
    <div className="comments">
      {session.comments.length > 0 && (
        <ul>
          {session.comments.map((c) => (
            <li key={c.id}>
              <Avatar name={c.user.name} size={28} />
              <div>
                <p>
                  <Link to={`/u/${c.user.handle}`}>
                    <strong>{c.user.name}</strong>
                  </Link>{" "}
                  <small className="muted">{when(c.createdAt)}</small>
                </p>
                <p>{c.body}</p>
              </div>
              {(c.user.id === me.id || session.user.id === me.id) && (
                <button className="icon-btn" aria-label="Reactie verwijderen" onClick={() => remove.mutate(c.id)}>
                  <Icon name="x" size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className="comment-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) add.mutate();
        }}
      >
        <input
          placeholder="Schrijf een reactie"
          aria-label="Schrijf een reactie"
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" disabled={add.isPending || !text.trim()}>
          Plaatsen
        </button>
      </form>
      <ErrorNote error={add.error ?? remove.error} />
    </div>
  );
}

/** Bewaart een gelogde training (ook die van een vriend) als eigen training om later te doen. */
function SaveAsWorkout({ session }: { session: SessionDetail }) {
  const qc = useQueryClient();
  const { data: exercises } = useExercises();
  const save = useMutation({
    mutationFn: async () => {
      const own = new Map((exercises ?? []).map((e) => [e.id, e]));
      // Eigen oefeningen van een ander bestaan niet in jouw lijst; die maken we eerst aan.
      const created = new Map<string, string>();
      for (const item of session.items) {
        if (own.has(item.exerciseId) || created.has(item.exerciseId)) continue;
        const sameName = (exercises ?? []).find(
          (e) => e.custom && e.name.toLowerCase() === item.name.toLowerCase() && e.measure === item.measure,
        );
        const exercise =
          sameName ?? (await api.createExercise({ name: item.name, category: item.category, measure: item.measure }));
        created.set(item.exerciseId, exercise.id);
      }
      return api.saveWorkout(uid(), {
        name: session.name,
        programId: null,
        blocks: blocksFromSession(session.items, (item) => created.get(item.exerciseId) ?? item.exerciseId),
      });
    },
    onSuccess: () => qc.invalidateQueries(),
  });

  if (save.isSuccess) {
    return (
      <p className="hint">
        <Icon name="check" size={16} /> Bewaard bij je losse trainingen.{" "}
        <Link className="link" to={`/workouts/${save.data.id}`}>
          Bekijken
        </Link>
      </p>
    );
  }
  return (
    <>
      <button className="btn btn-block" onClick={() => save.mutate()} disabled={save.isPending || !exercises}>
        <Icon name="copy" size={18} /> Bewaar als training
      </button>
      <ErrorNote error={save.error} />
    </>
  );
}
