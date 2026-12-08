import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { ErrorNote } from "../components/ui";

/** De gestapelde blokken naast het formulier; ook gebruikt op de herstelpagina. */
export function LoginHero() {
  return (
    <div className="login-hero" aria-hidden="true">
      <div className="stack">
        <span data-block="finisher">Finisher</span>
        <span data-block="strength">Kracht</span>
        <span data-block="skill">Skill</span>
        <span data-block="warmup">Warming-up</span>
      </div>
    </div>
  );
}

export function Login() {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ name: "", handle: "", email: "", password: "" });
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = useMutation({
    mutationFn: () =>
      mode === "login" ? api.login({ email: form.email, password: form.password }) : api.register(form),
    onSuccess: (user) => {
      // Gegevens van een eerdere gebruiker mogen niet blijven hangen.
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      qc.setQueryData(["me"], user);
    },
  });

  return (
    <div className="login">
      <LoginHero />
      <form
        className="login-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <h1>Exposure</h1>
        <p className="lede">Bouw je training blok voor blok. Log elke set. Zie wat het oplevert.</p>

        {mode === "register" && (
          <>
            <label className="field">
              <span>Naam</span>
              <input required maxLength={60} autoComplete="name" value={form.name} onChange={set("name")} />
            </label>
            <label className="field">
              <span>Gebruikersnaam</span>
              <input
                required
                minLength={3}
                maxLength={20}
                pattern="[A-Za-z0-9_]+"
                title="Letters, cijfers en _"
                autoComplete="username"
                autoCapitalize="none"
                value={form.handle}
                onChange={set("handle")}
              />
              <small>Hiermee vinden vrienden je. Letters, cijfers en _.</small>
            </label>
          </>
        )}
        <label className="field">
          <span>E-mailadres</span>
          <input required type="email" autoComplete="email" value={form.email} onChange={set("email")} />
        </label>
        <label className="field">
          <span>Wachtwoord</span>
          <input
            required
            type="password"
            minLength={mode === "register" ? 8 : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            value={form.password}
            onChange={set("password")}
          />
          {mode === "register" && <small>Minstens 8 tekens.</small>}
        </label>

        <ErrorNote error={submit.error} />
        <button className="btn btn-primary btn-block" disabled={submit.isPending}>
          {mode === "login" ? "Inloggen" : "Account aanmaken"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          onClick={() => {
            submit.reset();
            setMode(mode === "login" ? "register" : "login");
          }}
        >
          {mode === "login" ? "Nog geen account? Maak er een aan" : "Ik heb al een account"}
        </button>
        {mode === "login" && (
          <p className="login-help">Wachtwoord vergeten? Vraag de beheerder van Exposure om een herstellink.</p>
        )}
      </form>
    </div>
  );
}
