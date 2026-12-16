// Shared leaderboard for Quantum Devil.
//
//   GET  /top     -> { players: [{ name, score, cleared }] }   best 50
//   POST /score   { id, name, scores: [points for circuit 1, 2, ...] } -> { rank, score, cleared }
//   POST /forget  { id } -> { removed }
//
// What is stored: a nickname, a total score, the number of circuits cleared, the time of the
// last update, and a random id chosen by the player's browser. No IP address, email or
// account. Scores are computed in the browser, so the checks below keep entries plausible;
// they cannot prove a run was really played.

const CIRCUITS = 50;
const TOP = 50;
const MAX_ROWS = 5000;
const NAME_PATTERN = /^[\p{L}\p{N} _.\-]{1,14}$/u;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Highest score circuit i (from 0) can honestly give, with room to spare.
const ceiling = (i) => 1000 + 20 * i;

// Checked against the name with spaces, digits-as-letters and punctuation folded away.
const BLOCKED = [
  "fuck", "shit", "cunt", "bitch", "nigg", "fagg", "rape", "nazi", "hitler", "whore", "slut",
  "penis", "vagina", "porn", "dick", "cock", "pussy", "retard", "kike", "spic", "chink",
];

// Best-effort limit on posts per address, held in memory only (nothing is written anywhere,
// and it resets whenever the Worker restarts).
const WINDOW_MS = 60_000;
const POSTS_PER_WINDOW = 12;
const recent = new Map();

function limited(request) {
  const key = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const now = Date.now();
  if (recent.size > 5000) recent.clear();
  const entry = recent.get(key);
  if (!entry || now - entry.start > WINDOW_MS) {
    recent.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > POSTS_PER_WINDOW;
}

function cleanName(raw) {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (!NAME_PATTERN.test(name)) return null;
  const folded = name
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" })[c])
    .replace(/[^\p{L}]/gu, "");
  if (BLOCKED.some((word) => folded.includes(word))) return null;
  return name;
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((item) => item.trim());
  return origin && allowed.includes(origin) ? origin : null;
}

function reply(body, status, origin, extra = {}) {
  const headers = { "Content-Type": "application/json; charset=utf-8", Vary: "Origin", ...extra };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 2000) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

async function top(env, origin) {
  const { results } = await env.DB.prepare(
    "SELECT name, score, cleared FROM players ORDER BY score DESC, updated_at ASC LIMIT ?",
  )
    .bind(TOP)
    .all();
  return reply({ players: results }, 200, origin, { "Cache-Control": "public, max-age=15" });
}

async function postScore(request, env, origin) {
  const body = await readJson(request);
  if (!body) return reply({ error: "Bad request." }, 400, origin);
  if (typeof body.id !== "string" || !ID_PATTERN.test(body.id)) {
    return reply({ error: "Bad request." }, 400, origin);
  }
  const name = cleanName(body.name);
  if (!name) {
    return reply({ error: "That name cannot be used. Try letters and numbers, up to 14." }, 422, origin);
  }
  // scores[i] is the best score for circuit i; the tour is played in order, so the list has
  // no gaps.
  const scores = body.scores;
  if (!Array.isArray(scores) || scores.length < 1 || scores.length > CIRCUITS) {
    return reply({ error: "Bad request." }, 400, origin);
  }
  let total = 0;
  for (let i = 0; i < scores.length; i += 1) {
    const points = scores[i];
    if (!Number.isInteger(points) || points < 1 || points > ceiling(i)) {
      return reply({ error: "Those scores do not look right." }, 422, origin);
    }
    total += points;
  }

  const existing = await env.DB.prepare("SELECT score FROM players WHERE id = ?").bind(body.id).first();
  if (!existing) {
    const { count } = await env.DB.prepare("SELECT COUNT(*) AS count FROM players").first();
    if (count >= MAX_ROWS) {
      // Make room by dropping the lowest entry, unless the newcomer would be it.
      const lowest = await env.DB.prepare(
        "SELECT id, score FROM players ORDER BY score ASC, updated_at DESC LIMIT 1",
      ).first();
      if (lowest.score >= total) return reply({ error: "The board is full." }, 409, origin);
      await env.DB.prepare("DELETE FROM players WHERE id = ?").bind(lowest.id).run();
    }
  }
  await env.DB.prepare(
    `INSERT INTO players (id, name, score, cleared, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (id) DO UPDATE SET name = ?2, score = ?3, cleared = ?4, updated_at = ?5`,
  )
    .bind(body.id, name, total, scores.length, new Date().toISOString())
    .run();
  const { ahead } = await env.DB.prepare("SELECT COUNT(*) AS ahead FROM players WHERE score > ?")
    .bind(total)
    .first();
  return reply({ rank: ahead + 1, score: total, cleared: scores.length, name }, 200, origin);
}

async function forget(request, env, origin) {
  const body = await readJson(request);
  if (!body || typeof body.id !== "string" || !ID_PATTERN.test(body.id)) {
    return reply({ error: "Bad request." }, 400, origin);
  }
  const result = await env.DB.prepare("DELETE FROM players WHERE id = ?").bind(body.id).run();
  return reply({ removed: result.meta.changes > 0 }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = allowedOrigin(request, env);
    const { pathname } = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (!origin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin",
        },
      });
    }

    try {
      if (request.method === "GET" && pathname === "/top") return await top(env, origin);
      if (request.method === "POST" && (pathname === "/score" || pathname === "/forget")) {
        // Browsers always send Origin on these requests; anything else is not the game.
        if (!origin) return reply({ error: "Not allowed." }, 403, null);
        if (limited(request)) return reply({ error: "Too many posts. Try again in a minute." }, 429, origin);
        return pathname === "/score" ? await postScore(request, env, origin) : await forget(request, env, origin);
      }
      return reply({ error: "Not found." }, 404, origin);
    } catch {
      return reply({ error: "The leaderboard is having trouble. Try again later." }, 500, origin);
    }
  },
};
