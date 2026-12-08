#!/usr/bin/env node
// Maakt een eenmalige herstellink voor iemand die het wachtwoord kwijt is.
//
//   npm run reset-link -- naam@voorbeeld.nl
//
// De link is een uur geldig en werkt één keer. Stuur hem zelf door: de app
// verstuurt (nog) geen mail. In de database staat alleen de hash van het
// token, net als bij inlogtokens (worker/src/auth.ts).
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

const DATABASE = "opbouw-db";
const VALID_MINUTES = 60;

const email = (process.argv[2] ?? "").trim().toLowerCase();
const base = (process.argv[3] ?? process.env.OPBOUW_URL ?? "https://opbouw.klaasnicolay.workers.dev").replace(/\/+$/, "");
// Streng genoeg om het adres veilig in de SQL hieronder te kunnen zetten.
if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
  console.error("Gebruik: npm run reset-link -- naam@voorbeeld.nl [https://adres-van-de-app]");
  process.exit(1);
}

// Eén verzoek vooraf, zodat de Worker de database zeker heeft bijgewerkt.
await fetch(`${base}/api/me`).catch(() => undefined);

const token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token).digest("hex");
const now = new Date();
const expires = new Date(now.getTime() + VALID_MINUTES * 60_000);
const sql =
  `INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) ` +
  `SELECT '${hash}', id, '${now.toISOString()}', '${expires.toISOString()}' FROM users WHERE email = '${email}'`;

let output;
try {
  output = execFileSync("npx", ["wrangler", "d1", "execute", DATABASE, "--remote", "--json", "--command", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
} catch {
  console.error("De database kon niet worden bijgewerkt. Ben je ingelogd bij Cloudflare (npx wrangler login)?");
  process.exit(1);
}

const changes = JSON.parse(output.slice(output.indexOf("[")))[0]?.meta?.changes ?? 0;
if (changes !== 1) {
  console.error(`Geen account gevonden met het e-mailadres ${email}.`);
  process.exit(1);
}

console.log(`Herstellink voor ${email} (${VALID_MINUTES} minuten geldig, werkt één keer):\n`);
console.log(`${base}/reset#${token}`);
