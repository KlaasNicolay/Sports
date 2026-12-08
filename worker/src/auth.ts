import { getCookie } from "hono/cookie";
import type { MiddlewareHandler } from "hono";
import { HttpError, now, type AppEnv, type AuthUser } from "./util";

export const COOKIE = "opbouw_session";
export const TOKEN_TTL_DAYS = 90;

// Het maximum dat Workers voor PBKDF2 toestaat.
const PBKDF2_ITERATIONS = 100_000;

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function hashPassword(password: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return { hash: toHex(bits), salt: toHex(salt.buffer as ArrayBuffer) };
}

export async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  const candidate = await hashPassword(password, salt);
  // Vergelijk in constante tijd.
  let diff = candidate.hash.length ^ hash.length;
  for (let i = 0; i < candidate.hash.length; i++) diff |= candidate.hash.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return diff === 0;
}

/** Tokens staan alleen als SHA-256-hash in de database. */
export async function sha256(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

/** Maakt een token aan; in de database staat alleen de hash. */
export async function issueToken(db: D1Database, userId: string, label: string): Promise<string> {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);
  const expires = new Date(Date.now() + TOKEN_TTL_DAYS * 86_400_000).toISOString();
  await db
    .prepare(`INSERT INTO auth_tokens (token_hash, user_id, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(await sha256(token), userId, label, now(), expires)
    .run();
  return token;
}

export async function revokeToken(db: D1Database, token: string): Promise<void> {
  await db.prepare(`DELETE FROM auth_tokens WHERE token_hash = ?`).bind(await sha256(token)).run();
}

function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+([0-9a-f]{64})$/i.exec(header);
  return m ? m[1] : null;
}

export function requestToken(c: { req: { header: (name: string) => string | undefined } }, cookie?: string) {
  const fromHeader = bearer(c.req.header("Authorization"));
  if (fromHeader) return { token: fromHeader, viaCookie: false };
  if (cookie) return { token: cookie, viaCookie: true };
  return null;
}

/** Een Origin die geen geldige URL is (bv. "null" uit een sandbox) telt als andere site. */
function sameHost(origin: string, requestUrl: string): boolean {
  try {
    return new URL(origin).host === new URL(requestUrl).host;
  } catch {
    return false;
  }
}

/**
 * Inloggen kan op twee manieren: de webapp gebruikt een HttpOnly-cookie,
 * de iPhone- en Watch-app sturen een Bearer-token mee.
 */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const found = requestToken(c, getCookie(c, COOKIE));
  if (!found) throw new HttpError(401, "Niet ingelogd");

  // Een cookie wordt door de browser ook bij verzoeken vanaf andere sites
  // meegestuurd. Wijzigingen staan we daarom alleen toe vanaf de eigen site.
  if (found.viaCookie && c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    if (origin && !sameHost(origin, c.req.url)) {
      throw new HttpError(403, "Verzoek van een andere site geweigerd");
    }
  }

  const row = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.handle, u.email, u.default_visibility AS defaultVisibility
       FROM auth_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ? AND t.expires_at > ?`,
  )
    .bind(await sha256(found.token), now())
    .first<AuthUser>();
  if (!row) throw new HttpError(401, "Niet ingelogd");

  c.set("user", row);
  await next();
};
