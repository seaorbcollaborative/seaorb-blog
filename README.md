# SeaOrb Blog

Field notes and technical reports from SeaOrb, built from this repository
with [Sphinx](https://www.sphinx-doc.org/), [MyST Markdown](https://myst-parser.readthedocs.io/)
and [ABlog](https://ablog.readthedocs.io/) on the
[PyData Sphinx Theme](https://pydata-sphinx-theme.readthedocs.io/).

**This repository is public. Everything pushed to it is published.** Write
and clear a post outside git first: [CONTRIBUTING.md](CONTRIBUTING.md).

## Run it locally

```sh
make setup      # once: Python tools in .venv, and the pre-push hook
make preview    # http://localhost:8800, rebuilt as you edit
make template   # the same, with the template post shown
make build      # the full build, as Cloudflare runs it
```

## What is where

| Path | What |
| --- | --- |
| `posts/<year>/<slug>/` | one post: `index.md`, its figures, `SOURCES.md`, `refs.bib` (none yet) |
| `post-template/` | the post to copy (`make post SLUG=...`); never published |
| `categories.yml` | the categories, in sidebar order; empty until the first post |
| `authors.yml` | authors, by GitHub login; each adds themselves with their first post |
| `index.md` | the front page: the list of posts |
| `conf.py`, `theme/` | the site's configuration, templates, styles and extension |
| `tools/` | the checks, the build, `make images` and `make post` |
| `_headers` | the response headers Cloudflare Pages serves |
| `.github/` | the checks workflow, pull request template, code owners |
| `.claude/skills/blog-submission/` | the Claude Code skill for submitting a post |

## How a post gets published

A pull request to `main`, checked and approved by another core-team member,
then merged. Cloudflare Pages builds `main` and serves it. The site is
static files only: no server code and no cookies, since SeaOrb's sign-in
cookie reaches every `seaorb.org` host.

## Licences

The code is under the [MIT licence](LICENSE). The posts' text and figures are
under [CC BY 4.0](LICENSE-content.md) unless marked. The SeaOrb name and logo
are not licensed.
