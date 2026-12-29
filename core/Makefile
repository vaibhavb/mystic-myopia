# Mystic Myopia: All experiences are final.
SHELL := /bin/bash
PORT ?= 8787
PI_NAME ?= Pi

.DEFAULT_GOAL := help
.PHONY: help install local-dev cf-prod test test-e2e typecheck build provision-local provision-prod revoke-prod agent-test agent-venv clean-local

help: ## List the targets
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | sed -E 's/:.*## /\t/' | column -t -s $$'\t'

node_modules: package.json
	npm install
	@touch node_modules

install: node_modules ## Install JS dependencies

local-dev: node_modules ## Run everything locally: local D1 + R2, mock printer, live rebuild at http://localhost:$(PORT)
	npx wrangler d1 migrations apply DB --local
	npx vite build
	@echo ""
	@echo "  Mystic Myopia → http://localhost:$(PORT)   (mock printer by default; no password yet)"
	@echo "  Pi agent testing:  make provision-local   then  see agent/README.md"
	@echo ""
	@trap 'kill 0' EXIT INT TERM; \
	  npx vite build --watch --logLevel warn & \
	  npx wrangler dev --port $(PORT) --ip 0.0.0.0 & \
	  wait

cf-prod: node_modules ## Deploy to Cloudflare with wrangler (creates D1 + R2 if missing, migrates, deploys)
	node scripts/cf-deploy.mjs

build: node_modules ## Production build of the frontend into dist/
	npx vite build

typecheck: node_modules ## TypeScript check
	npx tsc --noEmit

test: node_modules ## Unit tests (receipt layout, magic square, seed content)
	npx vitest run

test-e2e: ## Device-protocol test against a running local-dev. Needs TOKEN=... (see provision-local). Start the server with a 2s lease: npx wrangler dev --var LEASE_SECONDS:2
	BASE=http://localhost:$(PORT) node tests/device-e2e.mjs

provision-local: node_modules ## Create (or rotate) the local Pi device token. Prints it once.
	node scripts/provision-device.mjs --name "Local Pi"

provision-prod: node_modules ## Create (or rotate) the PRODUCTION Pi device token. Prints it once.
	node scripts/provision-device.mjs --remote --name "$(PI_NAME)"

revoke-prod: node_modules ## Revoke every production device token (the Pi stops working until re-provisioned)
	node scripts/provision-device.mjs --remote --revoke

agent-venv: ## Python venv with the agent's dependencies (for running its tests on your laptop)
	python3 -m venv agent/.venv
	agent/.venv/bin/pip install -q -e "agent[dev]"

agent-test: agent-venv ## Run the Pi agent's tests (no printer needed)
	cd agent && .venv/bin/python -m pytest -q

clean-local: ## Wipe the LOCAL database and storage (not production)
	rm -rf .wrangler/state dist
