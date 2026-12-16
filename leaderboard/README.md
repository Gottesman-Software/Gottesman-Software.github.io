# Quantum Devil leaderboard

A Cloudflare Worker with a D1 database behind the "World board" in the Quantum Devil game.

## What it stores

One row per player who chose to post: nickname, total score, circuits cleared, time of the last
update, and a random ID made in the player's browser. No IP address, email or account.

## API

- `GET /top` returns the best 50 players.
- `POST /score` with `{ id, name, scores }` adds or updates a player. `scores` is the list of
  best scores for circuits 1, 2, 3... in order.
- `POST /forget` with `{ id }` removes a player's row.

Posts are accepted only from the origins in `ALLOWED_ORIGINS` (see `wrangler.toml`).
Scores are computed in the browser, so the checks keep entries plausible but cannot prove a run
was played.

## Run locally

```bash
npm install
npm run migrate:local
npm run dev
```

Local extra origins go in `.dev.vars` (not committed), for example
`ALLOWED_ORIGINS=https://gottesman-software.github.io,http://127.0.0.1:4174`.

To point a local build of the site at it:

```bash
VITE_QD_LEADERBOARD_URL=http://127.0.0.1:8799 npm run build:public-api
```

## Deploy

```bash
npx wrangler login
npx wrangler d1 create quantum-devil-leaderboard
```

Put the printed `database_id` in `wrangler.toml`, then:

```bash
npm run migrate:remote
npm run deploy
```

Put the Worker address in `DEPLOYED_URL` in `site/src/quantum-devil/leaderboard.js`.

## Moderation

Remove an entry by name:

```bash
npx wrangler d1 execute quantum-devil-leaderboard --remote --command "DELETE FROM players WHERE name = 'the name'"
```
