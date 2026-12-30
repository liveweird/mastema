# `make dev` and `make light-room` share port 5180, so each stops the other first.
# The dev server's container has a fixed name, so that it can be found and stopped. A second
# checkout shares that name along with the port, so starting there replaces the first server.
.PHONY: help dev build check test e2e format shell stop clean light-room light-room-stop

RUN = docker compose run --build --rm dev

help: ## List the targets
	@grep -hE '^[a-z0-9-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /  -  /'

dev: ## Run the game at http://localhost:5180
	docker compose rm --stop --force light-room
	docker rm --force mastema-dev
	docker compose run --build --rm --service-ports --name mastema-dev dev npm run dev

build: ## Build the game into apps/game/dist
	$(RUN) npm run build

check: ## Run every check, in parallel but for the timing, in the container
	$(RUN) npm run check

# The version goes as it stands into the container, never into the line of a shell: a tag's name
# is untrusted text.
.PHONY: release
release: ## Pack reports/release/mastema-<version>.zip, e.g. VERSION=v0.1.0-alpha.2; publishes nothing
	docker compose run --build --rm --env VITE_MASTEMA_VERSION="$$VERSION" dev npm run release

.PHONY: check-no-browser
check-no-browser: ## Run every check but the browser tests and the thousand dungeons
	$(RUN) npm run check-no-browser

.PHONY: check-parts
check-parts: ## Run the checks of check-no-browser but the tests of the whole game
	$(RUN) npm run check-parts

.PHONY: check-whole
check-whole: ## Run the tests of the whole game, those in tests/
	$(RUN) npm run check:whole

.PHONY: check-dungeons
check-dungeons: ## Look for the ways through a thousand dungeons
	$(RUN) npm run check:dungeons

test: ## Run the unit tests
	$(RUN) npm test

e2e: ## Build the game and run the browser tests, or some: make e2e ARGS=e2e/duel.spec.ts
	$(RUN) npm run check:e2e -- $(ARGS)

# One picture at a time, so that no other is redrawn by accident.
.PHONY: e2e-update
e2e-update: ## Redraw one reference screenshot, e.g. SPEC=duel; say why in the pull request
	@test -n "$(SPEC)" || { echo 'Name the picture: make e2e-update SPEC=duel, torch-room, torch, bay, catacomb or atmosphere'; exit 1; }
	$(RUN) sh -c 'npm run build && playwright test $(SPEC).spec --update-snapshots=all'

.PHONY: gallery
gallery: ## Draw every named shot into reports/gallery/
	$(RUN) npm run gallery

.PHONY: ui-pictures
ui-pictures: ## Take the pictures of the interface again, into docs/design/ui/
	$(RUN) npm run ui-pictures -- $(ARGS)

.PHONY: difficulty
difficulty: ## Measure every kind of fight, 2,000 each: the bot must win 80 % to 90 % of the duels
	$(RUN) npm run --silent difficulty -- $(ARGS)

.PHONY: fights-update
fights-update: ## Record the kept fights and hashes again, after the rules version went up
	docker compose run --build --rm --env DUEL=$(DUEL) dev npm run --silent fights-update

format: ## Reformat code, JSON and YAML
	$(RUN) npm run format

.PHONY: assets
assets: ## Fetch the asset sources and build assets/ from them
	$(RUN) node tools/assets/build.mjs

.PHONY: templates
templates: ## Write content/templates/ from tools/templates/
	$(RUN) node tools/templates/build.mjs

.PHONY: contracts
contracts: ## Regenerate the types from the schemas
	$(RUN) npm run contracts

# Skips the entrypoint, which would run `npm ci` first and fail while the lock file is behind.
.PHONY: install
install: ## Update the lock file; add a package with: make install ARGS="-DE name@1.2.3"
	docker compose run --build --rm --entrypoint npm dev install $(ARGS)

shell: ## Open a shell in the container
	$(RUN) bash

stop: ## Stop this project's containers
	docker rm --force mastema-dev
	docker compose down --remove-orphans

clean: ## Also remove this project's volume, built images and reports
	docker rm --force mastema-dev
	docker compose down --remove-orphans --volumes --rmi local
	rm -rf coverage reports test-results apps/game/dist

light-room: ## Build and serve the lighting speed test at http://localhost:5180
	docker rm --force mastema-dev
	docker compose up --build --detach --wait light-room

light-room-stop: ## Stop the lighting speed test
	docker compose down
