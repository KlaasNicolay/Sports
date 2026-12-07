import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Me, Visibility } from "../../../shared/types";
import {
  COOKIE,
  TOKEN_TTL_DAYS,
  hashPassword,
  issueToken,
  requestToken,
  requireUser,
  revokeToken,
  verifyPassword,
} from "../auth";
import { HttpError, bad, body, newId, now, oneOf, str, type AppEnv, type AuthUser, type Ctx } from "../util";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HANDLE_RE = /^[a-z0-9_]{3,20}$/;

function toMe(u: AuthUser): Me {
  return { id: u.id, name: u.name, handle: u.handle, email: u.email, defaultVisibility: u.defaultVisibility };
}

function setSessionCookie(c: Ctx, token: string) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    // Lokaal ontwikkelen gaat over http; daar zou een Secure-cookie niet aankomen.
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: TOKEN_TTL_DAYS * 86_400,
  });
}

function parseHandle(v: unknown): string {
  const handle = str(v, "Gebruikersnaam", { max: 20 }).toLowerCase();
  if (!HANDLE_RE.test(handle)) {
    throw bad("Gebruikersnaam: 3 tot 20 tekens, alleen letters, cijfers en _");
  }
  return handle;
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/auth/register", async (c) => {
  const data = await body(c);
  const email = str(data.email, "E-mailadres", { max: 200 }).toLowerCase();
  if (!EMAIL_RE.test(email)) throw bad("Vul een geldig e-mailadres in");
  const name = str(data.name, "Naam", { max: 60 });
  const handle = parseHandle(data.handle);
  const password = typeof data.password === "string" ? data.password : "";
  if (password.length < 8) throw bad("Kies een wachtwoord van minstens 8 tekens");
  if (password.length > 200) throw bad("Wachtwoord is te lang");

  const taken = await c.env.DB.prepare(`SELECT email, handle FROM users WHERE email = ? OR handle = ?`)
    .bind(email, handle)
    .first<{ email: string; handle: string }>();
  if (taken) {
    throw new HttpError(
      409,
      taken.email.toLowerCase() === email
        ? "Er bestaat al een account met dit e-mailadres"
        : "Deze gebruikersnaam is al bezet",
    );
  }

  const { hash, salt } = await hashPassword(password);
  const user: AuthUser = { id: newId(), name, handle, email, defaultVisibility: "followers" };
  await c.env.DB.prepare(
    `INSERT INTO users (id, email, handle, name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(user.id, email, handle, name, hash, salt, now())
    .run();

  const token = await issueToken(c.env.DB, user.id, "web");
  setSessionCookie(c, token);
  return c.json({ user: toMe(user) }, 201);
});

authRoutes.post("/auth/login", async (c) => {
  const data = await body(c);
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const password = typeof data.password === "string" ? data.password : "";
  const row = await c.env.DB.prepare(
    `SELECT id, name, handle, email, default_visibility AS defaultVisibility,
            password_hash AS hash, password_salt AS salt
       FROM users WHERE email = ?`,
  )
    .bind(email)
    .first<AuthUser & { hash: string; salt: string }>();

  // Ook bij een onbekend adres hashen we, zodat de responstijd niets verraadt.
  const ok = row
    ? await verifyPassword(password, row.hash, row.salt)
    : (await hashPassword(password), false);
  if (!row || !ok) throw new HttpError(401, "E-mailadres of wachtwoord klopt niet");

  const token = await issueToken(c.env.DB, row.id, "web");
  setSessionCookie(c, token);
  return c.json({ user: toMe(row) });
});

authRoutes.post("/auth/logout", async (c) => {
  const found = requestToken(c, getCookie(c, COOKIE));
  if (found) await revokeToken(c.env.DB, found.token);
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});

/**
 * Geeft een apart token voor de iPhone- of Watch-app. De webapp in de
 * iPhone-app vraagt dit op en geeft het door aan de native kant, zodat het
 * cookie zelf nooit door JavaScript gelezen hoeft te worden.
 */
authRoutes.post("/auth/device-token", requireUser, async (c) => {
  const data = await body(c);
  const label = oneOf(data.label, ["ios", "watch"] as const, "label");
  const token = await issueToken(c.env.DB, c.get("user").id, label);
  return c.json({ token }, 201);
});

authRoutes.get("/me", requireUser, (c) => c.json({ user: toMe(c.get("user")) }));

authRoutes.patch("/me", requireUser, async (c) => {
  const me = c.get("user");
  const data = await body(c);
  const name = data.name === undefined ? me.name : str(data.name, "Naam", { max: 60 });
  const handle = data.handle === undefined ? me.handle : parseHandle(data.handle);
  const defaultVisibility: Visibility =
    data.defaultVisibility === undefined
      ? me.defaultVisibility
      : oneOf(data.defaultVisibility, ["private", "followers"] as const, "zichtbaarheid");

  if (handle !== me.handle) {
    const taken = await c.env.DB.prepare(`SELECT 1 FROM users WHERE handle = ? AND id != ?`)
      .bind(handle, me.id)
      .first();
    if (taken) throw new HttpError(409, "Deze gebruikersnaam is al bezet");
  }
  await c.env.DB.prepare(`UPDATE users SET name = ?, handle = ?, default_visibility = ? WHERE id = ?`)
    .bind(name, handle, defaultVisibility, me.id)
    .run();
  return c.json({ user: toMe({ ...me, name, handle, defaultVisibility }) });
});
