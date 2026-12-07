import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, type SessionPage } from "../api";
import { SessionCard } from "../components/SessionCard";
import { Empty, ErrorNote, Icon, Loading, PageHead } from "../components/ui";

/** Lijst met trainingen die per twintig wordt bijgeladen. */
export function useSessionPages(key: string, fetchPage: (cursor?: string) => Promise<SessionPage>) {
  return useInfiniteQuery({
    queryKey: [key],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.hasMore ? last.sessions[last.sessions.length - 1]?.startedAt : undefined,
  });
}

export function Feed() {
  const feed = useSessionPages("feed", api.feed);
  const sessions = feed.data?.pages.flatMap((p) => p.sessions) ?? [];

  return (
    <div className="page page-narrow">
      <PageHead
        title="Feed"
        actions={
          <Link className="btn" to="/friends">
            <Icon name="search" size={18} /> Vrienden
          </Link>
        }
      />
      {feed.isPending && <Loading />}
      <ErrorNote error={feed.error} />
      {feed.isSuccess && sessions.length === 0 && (
        <Empty title="Het is hier nog stil">
          <p>Hier komen je eigen trainingen en die van de mensen die je volgt.</p>
          <div className="row-center">
            <Link className="btn btn-primary" to="/train">
              Start een training
            </Link>
            <Link className="btn" to="/friends">
              Vrienden zoeken
            </Link>
          </div>
        </Empty>
      )}
      <div className="feed">
        {sessions.map((s) => (
          <SessionCard key={s.id} session={s} />
        ))}
      </div>
      {feed.hasNextPage && (
        <button className="btn btn-block" onClick={() => feed.fetchNextPage()} disabled={feed.isFetchingNextPage}>
          Meer laden
        </button>
      )}
    </div>
  );
}
