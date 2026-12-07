import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import type { Visibility } from "../../../shared/types";
import { api } from "../api";
import { useLogout, useMe } from "../auth";
import { ErrorNote, PageHead } from "../components/ui";

export function Settings() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useLogout();
  const [name, setName] = useState(me.name);
  const [handle, setHandle] = useState(me.handle);
  const [visibility, setVisibility] = useState<Visibility>(me.defaultVisibility);

  const save = useMutation({
    mutationFn: () => api.updateMe({ name, handle, defaultVisibility: visibility }),
    onSuccess: async (user) => {
      qc.setQueryData(["me"], user);
      await qc.invalidateQueries();
      navigate(`/u/${user.handle}`);
    },
  });

  return (
    <div className="page page-narrow">
      <PageHead title="Instellingen" back={() => navigate(-1)} />
      <form
        className="card form"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <label className="field">
          <span>Naam</span>
          <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Gebruikersnaam</span>
          <input
            required
            minLength={3}
            maxLength={20}
            pattern="[A-Za-z0-9_]+"
            autoCapitalize="none"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
          />
        </label>
        <label className="switch">
          <input
            type="checkbox"
            checked={visibility === "followers"}
            onChange={(e) => setVisibility(e.target.checked ? "followers" : "private")}
          />
          <span>
            <strong>Nieuwe trainingen delen met volgers</strong>
            <small>Je kunt dit per training nog aanpassen. Iedereen met een account kan je volgen.</small>
          </span>
        </label>
        <ErrorNote error={save.error} />
        <button className="btn btn-primary" disabled={save.isPending}>
          Opslaan
        </button>
      </form>

      <section className="card">
        <p className="muted">Ingelogd als {me.email}</p>
        <button className="btn" onClick={logout}>
          Uitloggen
        </button>
      </section>
    </div>
  );
}
