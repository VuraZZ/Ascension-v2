# Meteor Health

A single-user personal HealthOS. The **Hermes** agent reads Apple Health and Hevy
data each morning, reasons over it with Claude, sends a Telegram brief, and powers
an ask-anything dashboard.

> Data sources: **Apple Health** via [`the-momentum/apple-health-mcp-server`](https://github.com/the-momentum/apple-health-mcp-server) (forked to `apple-health-mcp/`)
> and **Hevy** via [`chrisdoc/hevy-mcp`](https://github.com/chrisdoc/hevy-mcp).

## Layout

```
apps/web              Next.js 14 dashboard (today / trends / workouts / memory / review)
apps/bot              grammY Telegram bot + the 06:30 morning job
packages/agent        Hermes — runDailyReasoning, freshness gate, ask
packages/mcp-client   AppleHealthProvider + HevyProvider + HealthProvider interface
packages/db           Postgres schema + queries (Drizzle)
packages/shared       Types, voice rules, formatMetric, brief composer, ☾
infra                 docker-compose, Dockerfiles, Caddy
../apple-health-mcp   Forked apple-health-mcp-server (healthos-integration branch)
```

## How it runs

- **06:30 daily** the bot worker calls `runDailyReasoning`, which:
  - Reads today's HRV, RHR, sleep, steps, and active calories from Apple Health MCP
  - Reads the last 7 days of Hevy workouts
  - Loads 90-day historical context from Postgres
  - Asks Claude (`claude-sonnet-4-6`) for today's plan
  - Writes `daily_snapshots`, `plans`, `activities`, and proposed memories
  - Sends the Telegram brief
- The dashboard reads only from Postgres. Replies to the bot and the
  ask-anything input both route to the agent's `answerQuestion`.

## Setup

```bash
make deploy     # creates .env on first run — fill in keys, then re-run
                # builds images, starts the stack, applies the schema

make import     # import your Apple Health XML export into DuckDB
                # Export from iPhone: Health app → profile → Export All Health Data
                # Copy export.xml to the apple-health-data volume as raw.xml first
```

Then configure the Hevy API key in `.env` (`HEVY_API_KEY`).

## Keys needed

| Key | Where to get it |
|-----|----------------|
| `ANTHROPIC_API_KEY` | console.anthropic.com |
| `HEVY_API_KEY` | Hevy app → Settings → API (requires PRO) |
| `TELEGRAM_BOT_TOKEN` | @BotFather on Telegram |
| `TELEGRAM_CHAT_ID` | Your chat ID (send `/start` to your bot, check the API) |

## Verify

```bash
make verify           # check Apple Health + Hevy connections + sample metrics
make reason           # run the daily reasoning loop, print JSON (DATE=YYYY-MM-DD)
make brief            # run the full morning job now + send the Telegram brief
make logs / make ps   # tail logs / show container status
```

On Telegram: send `/brief` to the bot, or just message it a question.

The dashboard is served by Caddy at `PUBLIC_BASE_URL` (configure `infra/Caddyfile`),
or directly from the `web` container on port 3000.

## Local development (without Docker)

```bash
pnpm install
# Start postgres and apple-health-mcp locally, then:
pnpm db:migrate
pnpm verify:mcp -- 2026-05-22
pnpm --filter @meteor/web dev        # dashboard on :3000
pnpm --filter @meteor/bot start      # bot worker
```
