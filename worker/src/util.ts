import type { Context } from "hono";
import type { User } from "../../shared/types";

export type Env = { DB: D1Database; ASSETS: Fetcher };
export type Vars = { user: AuthUser };
export type AppEnv = { Bindings: Env; Variables: Vars };
export type Ctx = Context<AppEnv>;

export interface AuthUser extends User {
  email: string;
  defaultVisibility: "private" | "followers";
}

/** Fout met een HTTP-status en een melding die de gebruiker mag zien. */
export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413,
    message: string,
  ) {
    super(message);
  }
}

export const bad = (message: string) => new HttpError(400, message);
export const notFound = (message = "Niet gevonden") => new HttpError(404, message);

export const now = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function isId(v: unknown): v is string {
  return typeof v === "string" && ID_RE.test(v);
}

export function reqId(v: unknown, field: string): string {
  if (!isId(v)) throw bad(`Ongeldige waarde voor ${field}`);
  return v;
}

export function str(v: unknown, field: string, opts: { min?: number; max: number }): string {
  if (typeof v !== "string") throw bad(`${field} ontbreekt`);
  const s = v.trim();
  if (s.length < (opts.min ?? 1)) throw bad(`${field} is te kort`);
  if (s.length > opts.max) throw bad(`${field} is te lang`);
  return s;
}

export function optStr(v: unknown, field: string, max: number): string {
  if (v === undefined || v === null) return "";
  return str(v, field, { min: 0, max });
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], field: string): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) throw bad(`Ongeldige waarde voor ${field}`);
  return v as T;
}

/** Getal binnen grenzen, of null als het veld leeg is. */
export function optNum(
  v: unknown,
  field: string,
  opts: { min: number; max: number; integer?: boolean },
): number | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v)) throw bad(`${field} moet een getal zijn`);
  if (v < opts.min || v > opts.max) throw bad(`${field} valt buiten het bereik`);
  return opts.integer ? Math.round(v) : v;
}

export function isoDate(v: unknown, field: string): string {
  if (typeof v !== "string") throw bad(`${field} ontbreekt`);
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) throw bad(`${field} is geen geldige datum`);
  return new Date(ms).toISOString();
}

export async function body(c: Ctx): Promise<Record<string, unknown>> {
  let data: unknown;
  try {
    data = await c.req.json();
  } catch {
    throw bad("Ongeldige JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw bad("Ongeldige JSON");
  return data as Record<string, unknown>;
}

/** `?, ?, ?` voor een IN-lijst. D1 staat maximaal 100 parameters per query toe. */
export function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(", ");
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
