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
