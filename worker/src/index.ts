import { Hono } from "hono";
import { ensureSchema } from "./db/schema";
import { authRoutes } from "./routes/auth";
import { coachRoutes } from "./routes/coach";
import { exerciseRoutes } from "./routes/exercises";
import { programRoutes } from "./routes/programs";
import { sessionRoutes } from "./routes/sessions";
import { socialRoutes } from "./routes/social";
import { statsRoutes } from "./routes/stats";
import { HttpError, type AppEnv } from "./util";

const api = new Hono<AppEnv>().basePath("/api");

api.use("*", async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
  // Antwoorden zijn persoonlijk en mogen nergens in een cache blijven hangen.
  c.header("Cache-Control", "no-store");
});

api.route("/", authRoutes);
api.route("/", exerciseRoutes);
api.route("/", programRoutes);
api.route("/", sessionRoutes);
api.route("/", statsRoutes);
api.route("/", socialRoutes);
api.route("/", coachRoutes);

api.notFound((c) => c.json({ error: "Niet gevonden" }, 404));

api.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Er ging iets mis. Probeer het opnieuw." }, 500);
});

export default api;
