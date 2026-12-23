.PHONY: help light-room light-room-stop

help: ## List the targets
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /  -  /'

light-room: ## Build and serve the lighting speed test at http://localhost:5180
	docker compose up --build --detach --wait light-room

light-room-stop: ## Stop the lighting speed test
	docker compose down
