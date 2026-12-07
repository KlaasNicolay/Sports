import { Hono } from "hono";
import type { Friends, UserListEntry, UserProfile } from "../../../shared/types";
import { requireUser } from "../auth";
import { VISIBLE_TO_VIEWER, loadSummaries } from "../sessions";
import { bad, notFound, now, reqId, type AppEnv } from "../util";

interface UserRow {
  id: string;
  name: string;
  handle: string;
  is_following: number;
}

const toEntry = (r: UserRow): UserListEntry => ({
  id: r.id,
  name: r.name,
  handle: r.handle,
  isFollowing: r.is_following === 1,
});

const IS_FOLLOWING = `EXISTS (SELECT 1 FROM follows WHERE follower_id = ?1 AND followee_id = u.id) AS is_following`;

export const socialRoutes = new Hono<AppEnv>();
for (const path of ["/users", "/users/*", "/friends"]) socialRoutes.use(path, requireUser);

socialRoutes.get("/users", async (c) => {
  const q = (c.req.query("q") ?? "").trim().replace(/^@/, "");
  if (q.length < 2) return c.json({ users: [] });
  // % en _ hebben in LIKE een betekenis; die halen we uit de zoekterm.
  const like = q.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.handle, ${IS_FOLLOWING}
       FROM users u
      WHERE u.id != ?1 AND (u.handle LIKE ?2 ESCAPE '\\' OR u.name LIKE ?3 ESCAPE '\\')
      ORDER BY u.handle LIMIT 20`,
  )
    .bind(c.get("user").id, `${like}%`, `%${like}%`)
    .all<UserRow>();
  return c.json({ users: results.map(toEntry) });
});

socialRoutes.get("/friends", async (c) => {
  const me = c.get("user").id;
  const [following, followers] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT u.id, u.name, u.handle, 1 AS is_following
         FROM follows f JOIN users u ON u.id = f.followee_id
        WHERE f.follower_id = ?1 ORDER BY u.name COLLATE NOCASE`,
    ).bind(me),
    c.env.DB.prepare(
      `SELECT u.id, u.name, u.handle, ${IS_FOLLOWING}
         FROM follows f JOIN users u ON u.id = f.follower_id
        WHERE f.followee_id = ?1 ORDER BY u.name COLLATE NOCASE`,
    ).bind(me),
  ]);
  const friends: Friends = {
    following: (following.results as UserRow[]).map(toEntry),
    followers: (followers.results as UserRow[]).map(toEntry),
  };
  return c.json(friends);
});

socialRoutes.get("/users/:handle", async (c) => {
  const me = c.get("user").id;
  const handle = c.req.param("handle");
  if (!/^[A-Za-z0-9_]{3,20}$/.test(handle)) throw notFound("Gebruiker niet gevonden");
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.handle, ${IS_FOLLOWING},
            EXISTS (SELECT 1 FROM follows WHERE follower_id = u.id AND followee_id = ?1) AS follows_me,
            (SELECT COUNT(*) FROM follows WHERE followee_id = u.id) AS followers,
            (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) AS following
       FROM users u WHERE u.handle = ?2`,
  )
    .bind(me, handle)
    .first<UserRow & { follows_me: number; followers: number; following: number }>();
  if (!row) throw notFound("Gebruiker niet gevonden");

  // Dezelfde regel als in de feed: alleen eigen of met volgers gedeelde trainingen.
  const visible = `s.user_id = ?2 AND ${VISIBLE_TO_VIEWER}`;
  const [{ summaries }, count] = await Promise.all([
    loadSummaries(c.env.DB, me, visible, [row.id], 20),
    c.env.DB.prepare(`SELECT COUNT(*) AS n FROM sessions s WHERE ${visible}`).bind(me, row.id).first<{ n: number }>(),
  ]);
  const profile: UserProfile = {
    user: { id: row.id, name: row.name, handle: row.handle },
    isMe: row.id === me,
    isFollowing: row.is_following === 1,
    followsMe: row.follows_me === 1,
    followers: row.followers,
    following: row.following,
    sessionCount: count?.n ?? 0,
    sessions: summaries,
  };
  return c.json(profile);
});

socialRoutes.post("/users/:id/follow", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  const me = c.get("user").id;
  if (id === me) throw bad("Je kunt jezelf niet volgen");
  const exists = await c.env.DB.prepare(`SELECT 1 FROM users WHERE id = ?`).bind(id).first();
  if (!exists) throw notFound("Gebruiker niet gevonden");
  await c.env.DB.prepare(`INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)`)
    .bind(me, id, now())
    .run();
  return c.json({ ok: true });
});

socialRoutes.delete("/users/:id/follow", async (c) => {
  const id = reqId(c.req.param("id"), "id");
  await c.env.DB.prepare(`DELETE FROM follows WHERE follower_id = ? AND followee_id = ?`)
    .bind(c.get("user").id, id)
    .run();
  return c.json({ ok: true });
});
