# The blog's everyday commands. Run `make setup` once after cloning.
PY ?= .venv/bin/python
PORT ?= 8800
YEAR := $(shell date +%Y)
TODAY := $(shell date +%Y-%m-%d)

.PHONY: help setup check build preview post images lock clean

help:
	@echo "make setup               one-time: tools in .venv, the pre-push hook"
	@echo "make preview             the site with live reload, http://localhost:$(PORT)"
	@echo "make post SLUG=my-post   start posts/$(YEAR)/my-post/ from post-template/"
	@echo "make images POST=posts/$(YEAR)/my-post SRC='draft/a.jpg draft/b.png'"
	@echo "make check               the checks the pre-push hook, CI and Cloudflare run"
	@echo "make build               the full build, as Cloudflare runs it"
	@echo "make lock BEFORE=YYYY-MM-DD   regenerate the pinned requirements (owner)"

setup:
	python3 -m venv .venv
	$(PY) -m pip install -q --require-hashes -r requirements.txt
	$(PY) -m pip install -q --require-hashes -r tools/requirements-dev.txt
	git config core.hooksPath .githooks
	@echo "Set up. Commits must use your GitHub noreply email:"
	@echo "  git config user.email ID+login@users.noreply.github.com"

check:
	$(PY) tools/check.py

build:
	PATH="$(CURDIR)/.venv/bin:$$PATH" sh tools/build.sh

preview:
	$(PY) -m sphinx_autobuild -b dirhtml . _build/preview --port $(PORT) \
		--watch theme --ignore "*/_build/*" --ignore "*/.venv/*" --ignore "*/.git/*"

post:
	@echo "$(SLUG)" | grep -Eq '^[a-z0-9]+(-[a-z0-9]+)*$$' || { echo "usage: make post SLUG=lowercase-words-with-hyphens"; exit 2; }
	@test ! -e posts/$(YEAR)/$(SLUG) || { echo "posts/$(YEAR)/$(SLUG) already exists"; exit 1; }
	@mkdir -p posts/$(YEAR)/$(SLUG)
	@sed -e 's/YYYY-MM-DD/$(TODAY)/' post-template/index.md > posts/$(YEAR)/$(SLUG)/index.md
	@echo "Started posts/$(YEAR)/$(SLUG)/index.md"

images:
	$(PY) tools/make_images.py --out $(POST) $(SRC)

# The pinned build tools, with hashes. BEFORE skips releases newer than that
# date (a week ago, at least): new releases wait a week.
lock:
	@test -n "$(BEFORE)" || { echo "usage: make lock BEFORE=YYYY-MM-DD"; exit 2; }
	printf '%s\n' sphinx myst-parser ablog pydata-sphinx-theme sphinxcontrib-bibtex pyyaml \
		| uv pip compile - --generate-hashes --python-version 3.13 --exclude-newer $(BEFORE) -o requirements.txt
	printf '%s\n' pillow sphinx-autobuild \
		| uv pip compile - -c requirements.txt --generate-hashes --python-version 3.13 --exclude-newer $(BEFORE) -o tools/requirements-dev.txt

clean:
	rm -rf _build
