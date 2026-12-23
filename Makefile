.PHONY: help check test format shell stop clean light-room light-room-stop

RUN = docker compose run --build --rm dev

help: ## List the targets
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /  -  /'

check: ## Run every check, in parallel, in the container
	$(RUN) npm run check

test: ## Run the unit tests
	$(RUN) npm test

format: ## Reformat code, JSON and YAML
	$(RUN) npm run format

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
	docker compose down --remove-orphans

clean: ## Also remove this project's volume, built images and reports
	docker compose down --remove-orphans --volumes --rmi local
	rm -rf coverage test-results

light-room: ## Build and serve the lighting speed test at http://localhost:5180
	docker compose up --build --detach --wait light-room

light-room-stop: ## Stop the lighting speed test
	docker compose down
