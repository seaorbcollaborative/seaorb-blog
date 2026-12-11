# Working on the SeaOrb Blog

This repository is public. Everything pushed (branches, pull requests,
reviews, history) is published at once and kept by forks and clones.

- To submit or format a post, use the `blog-submission` skill
  (`.claude/skills/blog-submission/SKILL.md`). It follows README.md.
- Never push content that has not been cleared, and never write anything into
  this repository that is not ready to be public: no drafts, personal data,
  keys, tokens, home-directory paths or private host names.
- Never commit with an email other than a GitHub noreply address.
- `make check` before every push; `make build` before asking for review.
- The site is static files only. Never add server code (`functions/`,
  `_worker.js`), anything that sets or reads cookies, scripts from other
  sites (the one exception: Cloudflare Web Analytics, which Cloudflare adds
  at its edge; the owner's decision of 2026-12-11), or raw HTML in posts.
- Changes to the site itself (`tools/`, `theme/`, `conf.py`, `.github/`,
  the requirements, the README's rules) and every new category need the
  owner's review (`.github/CODEOWNERS`).
- Never merge a pull request yourself; a core-team member does.
