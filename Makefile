# InsideMarket: everyday commands. Run `make` (or `make help`) to list them.
# Nothing here reads or prints .env; serve.py and admin.py load it themselves.

PY   := .venv/bin/python
PORT := 8080
URL  := http://127.0.0.1:$(PORT)/
LOG  := $(HOME)/Library/Logs/insidemarket-serve.log

.DEFAULT_GOAL := help
.PHONY: help start stop restart status logs build deploy-page admin admin-password test test-learn setup data

help: ## List the commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-15s %s\n", $$1, $$2}'

start: ## Start the site in the background (keeps running after Terminal closes)
	@if lsof -ti tcp:$(PORT) -sTCP:LISTEN >/dev/null 2>&1; then \
	  echo "Something is already listening on port $(PORT) (PID $$(lsof -ti tcp:$(PORT) -sTCP:LISTEN | tr '\n' ' ')). Use 'make restart'."; exit 1; fi
	@nohup $(PY) -u serve.py > $(LOG) 2>&1 < /dev/null &
	@echo "Starting InsideMarket on $(URL) (loading the data takes about a minute). Log: $(LOG)"

stop: ## Stop the site (only serve.py on port 8080)
	@pids=$$(lsof -ti tcp:$(PORT) -sTCP:LISTEN 2>/dev/null); \
	if [ -z "$$pids" ]; then echo "Nothing is listening on port $(PORT)."; exit 0; fi; \
	for p in $$pids; do \
	  if ps -o command= -p $$p | grep -q 'serve\.py'; then kill $$p && echo "Stopped serve.py (PID $$p)."; \
	  else echo "PID $$p on port $(PORT) is not serve.py; leaving it alone."; fi; \
	done

restart: ## Stop, wait for the port to free up, start again
	@$(MAKE) --no-print-directory stop
	@for i in 1 2 3 4 5 6 7 8 9 10; do lsof -ti tcp:$(PORT) -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 1; done
	@$(MAKE) --no-print-directory start

status: ## Is the site up? PID, git HEAD, scheduled jobs
	@code=$$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 $(URL)); \
	if [ "$$code" = "200" ]; then echo "Site:      up ($(URL), HTTP 200)"; else echo "Site:      DOWN (HTTP $$code)"; fi
	@echo "PID:       $$(lsof -ti tcp:$(PORT) -sTCP:LISTEN 2>/dev/null | tr '\n' ' ')"
	@echo "Git HEAD:  $$(git log -1 --oneline) [$$(git branch --show-current)]"
	@echo "Scheduler (PID, last exit, job):"; launchctl list | grep insidemarket | sed 's/^/  /' || echo "  no insidemarket jobs loaded"

logs: ## Follow the site's log (Ctrl+C to stop)
	@tail -f $(LOG)

build: ## Rebuild the page (mockup/index.html) from mockup/src
	@$(PY) mockup/build.py

deploy-page: build restart ## Rebuild the page, then restart the site

admin: ## Open the lessons admin on http://127.0.0.1:8081
	@./admin.sh

admin-password: ## Set or change the admin password
	@./admin.sh --set-password

test: ## Run the full engine test suite
	@cd engine && ../$(PY) -m pytest -q

test-learn: ## Run only the lessons tests
	@cd engine && ../$(PY) -m pytest tests/learn -q

setup: ## Create .venv if missing and install the engine (+ pypdf)
	@[ -x $(PY) ] || python3 -m venv .venv
	@$(PY) -m pip install -q --upgrade pip
	@$(PY) -m pip install -q -e engine "pypdf>=5"
	@echo "Setup done."

# WARNING: a full data rebuild takes 20 to 40 minutes. The scheduled job
# insidemarket.full already does it at 19:30 on weekdays; you rarely need this.
data: ## Full data rebuild, then serve (20-40 min, in the foreground)
	@./run.sh
