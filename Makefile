# make build          dist/tome.html: the whole of Tome in one file
# make build RULES=tests/data/srd-5.2.1.jsonl   the same, with rules data in it
# make release        what a release publishes: tome.html with the SRD rules data that
#                     release-rules.json names (downloaded), and tome-no-rules.html
# make test           the JS unit tests (node), then the browser tests
# make test-js        the JS unit tests: the data loader, history, fuzzy matching
# make test-browser   the browser tests (Playwright); needs uv and Chromium.
#                     They open sheet files made from the built page with
#                     tests/data/srd-5.2.1.jsonl; nothing of yours is touched.
# make test-browser ARGS="-k history"   pass pytest arguments
# make ci-browser     the browser tests in Playwright's own Chromium, installed first
# make wiki           build/wiki: the GitHub wiki's pages, checking every link
# make lint           syntax-check the scripts, lint the tests (ruff, via uv), and run
#                     ESLint if npx is installed (CI always runs it)

.PHONY: build release test test-js test-browser ci-browser wiki lint

build:
	node scripts/build.js $(foreach f,$(RULES),--rules $(f))

release:
	node scripts/release.js

test-js:
	node --test tests/js/*.test.js

test-browser:
	uv run -q --no-project --with-requirements tests/browser/requirements.txt pytest tests/browser -q $(ARGS)

ci-browser: export TOME_CHROMIUM := playwright
ci-browser:
	uv run -q --no-project --with-requirements tests/browser/requirements.txt playwright install --with-deps chromium
	$(MAKE) test-browser

wiki:
	node scripts/wiki.js build/wiki

test: test-js test-browser

lint:
	for f in web/static/*.js scripts/*.js tests/js/*.js; do node --check "$$f" || exit 1; done
	uvx ruff@0.17.6 check tests/
	@if command -v npx >/dev/null; then npx --yes eslint@10.16.0 .; else echo "npx not found: ESLint runs in CI"; fi
