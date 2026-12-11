# The blog's everyday commands. Run `make setup` once after cloning.
PY ?= .venv/bin/python
PORT ?= 8800
AUTOBUILD = $(PY) -m sphinx_autobuild -b dirhtml . _build/preview --port $(PORT) \
	--watch theme --ignore "*/_build/*" --ignore "*/.venv/*" --ignore "*/.git/*"

.PHONY: help setup check build preview template post images clean

help:
	@echo "make setup               one-time: tools in .venv, the pre-push hook"
	@echo "make preview             the site with live reload, http://localhost:$(PORT)"
	@echo "make template            the same, with the template post included"
	@echo "make post SLUG=my-post   start posts/<year>/my-post/ from post-template/"
	@echo "make images POST=posts/2026/my-post SRC='draft/a.jpg draft/b.png'"
	@echo "make check               the checks the pre-push hook, CI and Cloudflare run"
	@echo "make build               the full build, as Cloudflare runs it"

setup:
	python3 -m venv .venv
	$(PY) -m pip install -q --require-hashes -r requirements.txt
	$(PY) -m pip install -q --require-hashes -r requirements-dev.txt
	git config core.hooksPath .githooks
	@echo "Set up. Commits must use your GitHub noreply email:"
	@echo "  git config user.email ID+login@users.noreply.github.com"

check:
	$(PY) tools/check.py

build:
	PATH="$(CURDIR)/.venv/bin:$$PATH" sh tools/build.sh

preview:
	$(AUTOBUILD)

template:
	SEAORB_BLOG_TEMPLATE=1 $(AUTOBUILD)

post:
	$(PY) tools/new_post.py $(SLUG)

images:
	$(PY) tools/make_images.py --out $(POST) $(SRC)

clean:
	rm -rf _build
