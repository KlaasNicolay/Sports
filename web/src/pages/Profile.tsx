import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import type { UserListEntry } from "../../../shared/types";
import { api } from "../api";
import { SessionCard } from "../components/SessionCard";
import { Avatar, Empty, ErrorNote, Icon, Loading } from "../components/ui";

export function FollowButton({ user }: { user: Pick<UserListEntry, "id" | "isFollowing"> }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => api.follow(user.id, !user.isFollowing),
    onSettled: () => qc.invalidateQueries(),
  });
  const following = toggle.isPending ? !user.isFollowing : user.isFollowing;
  return (
    <button
      className={following ? "btn" : "btn btn-primary"}
      aria-pressed={following}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate()}
    >
      {following ? "Volgend" : "Volgen"}
    </button>
  );
}

export function Profile() {
  const { handle = "" } = useParams();
  const { data, isPending, error } = useQuery({ queryKey: ["profile", handle], queryFn: () => api.profile(handle) });

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const { user } = data;
  return (
    <div className="page page-narrow">
      <header className="profile-head">
        <Avatar name={user.name} size={72} />
        <div className="profile-name">
          <h1>{user.name}</h1>
          <span className="muted">
            @{user.handle}
            {data.followsMe && " · Volgt jou"}
          </span>
        </div>
        {data.isMe ? (
          <Link className="btn" to="/settings">
            Instellingen
          </Link>
        ) : (
          <FollowButton user={{ id: user.id, isFollowing: data.isFollowing }} />
        )}
      </header>

      <dl className="stats profile-stats">
        <div>
          <dt>Trainingen</dt>
          <dd>{data.sessionCount}</dd>
        </div>
        <div>
          <dt>Volgers</dt>
          <dd>{data.followers}</dd>
        </div>
        <div>
          <dt>Volgend</dt>
          <dd>{data.following}</dd>
        </div>
      </dl>

      {data.isMe && (
        <Link className="btn btn-block" to="/friends">
          <Icon name="search" size={18} /> Vrienden zoeken en beheren
        </Link>
      )}

      {data.sessions.length === 0 ? (
        <Empty
          title={
            data.isMe ? "Nog geen trainingen" : data.isFollowing ? "Nog niets gedeeld" : `Volg ${user.name} om trainingen te zien`
          }
        >
          {data.isMe && (
            <Link className="btn btn-primary" to="/train">
              Start een training
            </Link>
          )}
        </Empty>
      ) : (
        <div className="feed">
          {data.sessions.map((s) => (
            <SessionCard key={s.id} session={s} />
          ))}
        </div>
      )}
    </div>
  );
}
