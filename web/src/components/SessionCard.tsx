import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { SessionSummary } from "../../../shared/types";
import { api } from "../api";
import { duration, setText, volume, when } from "../format";
import { Avatar, Icon, PrBadges } from "./ui";

/** Duur, volume, hartslag en calorieën op één rij. Lege waarden laten we weg. */
export function SessionStats({ session }: { session: SessionSummary }) {
  return (
    <dl className="stats">
      <div>
        <dt>Tijd</dt>
        <dd>{duration(session.durationSec)}</dd>
      </div>
      {session.volumeKg > 0 && (
        <div>
          <dt>Volume</dt>
          <dd>{volume(session.volumeKg)}</dd>
        </div>
      )}
      {session.setCount > 0 && (
        <div>
          <dt>Sets</dt>
          <dd>{session.setCount}</dd>
        </div>
      )}
      {session.avgHr != null && (
        <div>
          <dt>Hartslag</dt>
          <dd>
            {session.avgHr} <small>bpm</small>
          </dd>
        </div>
      )}
      {session.kcal != null && (
        <div>
          <dt>Calorieën</dt>
          <dd>
            {session.kcal} <small>kcal</small>
          </dd>
        </div>
      )}
    </dl>
  );
}

export function useKudos(session: SessionSummary) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.kudos(session.id, !session.hasKudos),
    onSettled: () => qc.invalidateQueries(),
  });
}

export function SessionCard({ session }: { session: SessionSummary }) {
  const kudos = useKudos(session);
  // Toon de nieuwe stand meteen; de server bevestigt daarna.
  const liked = kudos.isPending ? !session.hasKudos : session.hasKudos;
  const count = session.kudosCount + (liked === session.hasKudos ? 0 : liked ? 1 : -1);
  const shown = session.exercises.slice(0, 4);

  return (
    <article className="session-card">
      <header className="session-who">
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
      </header>

      <Link to={`/s/${session.id}`} className="session-body">
        <h3>{session.name}</h3>
        <SessionStats session={session} />
        <PrBadges prs={session.prs} />
        {shown.length > 0 && (
          <ul className="session-exercises">
            {shown.map((e, i) => (
              <li key={i}>
                <span>{e.name}</span>
                <span className="muted">
                  {e.sets} {e.sets === 1 ? "set" : "sets"} · beste {setText(e.measure, e.best)}
                </span>
              </li>
            ))}
            {session.exercises.length > shown.length && (
              <li className="muted">+ {session.exercises.length - shown.length} meer</li>
            )}
          </ul>
        )}
        {session.notes && <p className="session-notes">{session.notes}</p>}
      </Link>

      <footer className="session-actions">
        <button
          className="action"
          aria-pressed={liked}
          aria-label={liked ? "Kudos intrekken" : "Kudos geven"}
          onClick={() => kudos.mutate()}
          disabled={kudos.isPending}
        >
          <Icon name="heart" size={18} filled={liked} />
          {count > 0 ? count : ""} Kudos
        </button>
        <Link className="action" to={`/s/${session.id}#reacties`}>
          <Icon name="comment" size={18} />
          {session.commentCount > 0 ? session.commentCount : ""} {session.commentCount === 1 ? "Reactie" : "Reacties"}
        </Link>
      </footer>
    </article>
  );
}
