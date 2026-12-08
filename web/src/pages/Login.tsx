import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../api";
import { ErrorNote } from "../components/ui";

/** De schuine E van het icoon, als losse vorm. */
function EMark() {
  return (
    <svg viewBox="0 0 270 280" aria-hidden="true">
      <g transform="translate(49.4 0) skewX(-10)" fill="currentColor">
        <rect width="74" height="280" />
        <rect width="220" height="68" />
        <rect y="106" width="164" height="68" />
        <rect y="212" width="220" height="68" />
      </g>
    </svg>
  );
}

/** Naam, icoon en tagline naast het formulier; ook gebruikt op de herstelpagina. */
export function LoginHero() {
  return (
    <div className="login-hero">
      <span className="hero-ghost">
        <EMark />
      </span>
      <div className="hero-brand">
        <span className="hero-icon">
          <EMark />
        </span>
        <p className="hero-name">Exposure</p>
        <p className="hero-tag">De juiste prikkel. Elke week.</p>
      </div>
      {/* Een sessie in het klein: warming-up, skill, kracht. */}
      <div className="hero-bar" aria-hidden="true">
        <i data-block="warmup" style={{ flexGrow: 5 }} />
        <i data-block="skill" style={{ flexGrow: 15 }} />
        <i data-block="strength" style={{ flexGrow: 25 }} />
      </div>
    </div>
  );
}

export function Login() {
  const qc = useQueryClient();
  const navigate = useNavigate();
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
      // Een nieuw account begint bij de Coach: daar stel je je week in.
      if (mode === "register") navigate("/coach", { replace: true });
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
        <h1>{mode === "login" ? "Inloggen" : "Account maken"}</h1>
        <p className="lede">Jouw week, jouw blokken. De Coach vult ze in en past zich aan op hoe het gaat.</p>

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
