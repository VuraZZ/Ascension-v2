# The bot worker — runs the Telegram bot + the 06:30 morning job.
# Hevy MCP runs over stdio via `npx hevy-mcp`; Apple Health MCP connects over HTTP.
FROM node:20-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable

WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile

# Warm hevy-mcp so the first morning job is fast.
RUN npx -y hevy-mcp --help 2>/dev/null || true

CMD ["pnpm", "--filter", "@meteor/bot", "start"]
