# Meteor Health — deploy shortcuts.
#   make deploy   first-time setup: build, start, migrate
#   make import   import Apple Health XML into DuckDB (run after export from iPhone)
#   make verify   check Apple Health + Hevy MCP connections + sample metrics
#   make brief    run the full morning job now
#   make logs / make ps / make down

COMPOSE := docker compose -f infra/docker-compose.yml
DATE    ?= $(shell date +%F)

.PHONY: deploy env up build migrate import verify reason brief logs ps restart down

## First-time deploy: env check -> build+start -> migrate.
deploy: env build up migrate
	@echo ""
	@echo "Stack is up. Next: run 'make import' to import your Apple Health export."

## Create .env from the template if it is missing.
env:
	@if [ ! -f .env ]; then \
		cp .env.example .env; \
		echo "Created .env from .env.example — fill in your keys, then re-run."; \
		exit 1; \
	fi

build:
	$(COMPOSE) build

up:
	$(COMPOSE) up -d

## Apply the database schema.
migrate:
	$(COMPOSE) exec bot pnpm db:migrate

## Import Apple Health XML into DuckDB.
## Export from iPhone: Health app → your profile → Export All Health Data → share to server.
## Copy the export.xml to the apple-health-data volume as raw.xml, then run this.
import:
	$(COMPOSE) exec apple-health-mcp uv run python scripts/duckdb_importer.py

## Check Apple Health + Hevy MCP connections and print sample metrics.
verify:
	$(COMPOSE) exec bot pnpm verify:mcp -- $(DATE)

## Run the daily reasoning loop once and print JSON. Override with DATE=YYYY-MM-DD.
reason:
	$(COMPOSE) exec bot pnpm reason -- $(DATE)

## Run the full morning job now: reasoning + Telegram brief.
brief:
	$(COMPOSE) exec bot pnpm --filter @meteor/bot brief

logs:
	$(COMPOSE) logs -f --tail=100

ps:
	$(COMPOSE) ps

restart:
	$(COMPOSE) restart

down:
	$(COMPOSE) down
