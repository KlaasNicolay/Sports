import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { UserListEntry } from "../../../shared/types";
import { api } from "../api";
import { Avatar, ErrorNote, Icon, PageHead } from "../components/ui";
import { FollowButton } from "./Profile";

function UserRow({ user }: { user: UserListEntry }) {
  return (
    <li className="user-row">
      <Link to={`/u/${user.handle}`} className="who">
        <Avatar name={user.name} />
        <span>
          <strong>{user.name}</strong>
          <small>@{user.handle}</small>
        </span>
      </Link>
      <FollowButton user={user} />
    </li>
  );
}

export function Friends() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  // Wacht tot het typen even stopt voordat we zoeken.
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const search = useQuery({
    queryKey: ["users", term],
    queryFn: () => api.searchUsers(term),
    enabled: term.length >= 2,
  });
  const friends = useQuery({ queryKey: ["friends"], queryFn: api.friends });

  return (
    <div className="page page-narrow">
      <PageHead title="Vrienden" back={() => navigate(-1)} />
      <div className="picker-search">
        <Icon name="search" size={18} />
        <input
          autoFocus
          type="search"
          placeholder="Zoek op naam of gebruikersnaam"
          aria-label="Zoek op naam of gebruikersnaam"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ErrorNote error={search.error ?? friends.error} />

      {term.length >= 2 && (
        <section>
          <header className="section-head">
            <h2>Gevonden</h2>
          </header>
          {search.data?.length === 0 && <p className="muted">Niemand gevonden voor "{term}".</p>}
          <ul className="user-list">{search.data?.map((u) => <UserRow key={u.id} user={u} />)}</ul>
        </section>
      )}

      <section>
        <header className="section-head">
          <h2>Volgend</h2>
        </header>
        {friends.data?.following.length === 0 && (
          <p className="muted">Je volgt nog niemand. Zoek hierboven op naam of gebruikersnaam.</p>
        )}
        <ul className="user-list">{friends.data?.following.map((u) => <UserRow key={u.id} user={u} />)}</ul>
      </section>

      <section>
        <header className="section-head">
          <h2>Volgers</h2>
        </header>
        {friends.data?.followers.length === 0 && <p className="muted">Nog niemand volgt jou.</p>}
        <ul className="user-list">{friends.data?.followers.map((u) => <UserRow key={u.id} user={u} />)}</ul>
      </section>
    </div>
  );
}
