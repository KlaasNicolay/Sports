import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api } from "../api";
import { ErrorNote } from "../components/ui";
import { LoginHero } from "./Login";

/**
 * Nieuw wachtwoord kiezen met een herstellink: /reset#<token>. Het token staat
 * achter de # zodat het niet in serverlogs of verwijzingen terechtkomt.
 */
export function ResetPassword() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const token = useLocation().hash.replace(/^#/, "");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const mismatch = repeat.length > 0 && repeat !== password;

  const submit = useMutation({
    mutationFn: () => api.resetPassword({ token, password }),
    onSuccess: (user) => {
      // Je bent meteen ingelogd; gegevens van een eerdere gebruiker mogen niet blijven hangen.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      qc.setQueryData(["me"], user);
      navigate("/", { replace: true });
    },
  });

  return (
    <div className="login">
      <LoginHero />
      <form
        className="login-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!mismatch) submit.mutate();
        }}
      >
        <h1>Nieuw wachtwoord</h1>
        {token ? (
          <>
            <p className="lede">Kies een nieuw wachtwoord. Daarna ben je op al je apparaten uitgelogd, behalve hier.</p>
            <label className="field">
              <span>Nieuw wachtwoord</span>
              <input
                required
                type="password"
                minLength={8}
                maxLength={200}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <small>Minstens 8 tekens.</small>
            </label>
            <label className="field">
              <span>Herhaal het wachtwoord</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                aria-invalid={mismatch}
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
              {mismatch && <small>De wachtwoorden zijn niet gelijk.</small>}
            </label>
            <ErrorNote error={submit.error} />
            <button className="btn btn-primary btn-block" disabled={submit.isPending || mismatch}>
              Wachtwoord opslaan
            </button>
          </>
        ) : (
          <p className="lede">Deze link is niet compleet. Open de herstellink opnieuw of vraag een nieuwe aan.</p>
        )}
        <Link className="btn btn-ghost btn-block" to="/">
          Terug naar inloggen
        </Link>
      </form>
    </div>
  );
}
