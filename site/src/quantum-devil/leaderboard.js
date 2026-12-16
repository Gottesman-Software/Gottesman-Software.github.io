// Client for the shared Quantum Devil leaderboard (the Worker in /leaderboard).
// An empty address switches the world board off; the game then keeps its per-device board only.
const DEPLOYED_URL = "https://quantum-devil-leaderboard.denlloydengineering.workers.dev";
export const LEADERBOARD_URL = (import.meta.env.VITE_QD_LEADERBOARD_URL ?? DEPLOYED_URL).replace(/\/$/, "");

async function call(path, body) {
  const response = await fetch(`${LEADERBOARD_URL}${path}`, {
    method: body ? "POST" : "GET",
    // Always read the board fresh, so a score just posted shows up straight away.
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The leaderboard could not be reached.");
  return data;
}

export const fetchTop = () => call("/top").then((data) => data.players ?? []);
export const postScore = (id, name, scores) => call("/score", { id, name, scores });
export const forgetPlayer = (id) => call("/forget", { id });
