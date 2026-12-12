---
name: blog-submission
description: Turn a cleared draft into a SeaOrb Blog post that meets the blog's format, check it, and open a pull request. Use when someone wants to submit, write up, format, add or check a post for the SeaOrb Blog, or turn notes, a report or a document into one. Not for changes to the site's theme or tools.
---

# Submit a post to the SeaOrb Blog

This repository is public. A push publishes at once, and forks and clones
keep what was pushed even after it is deleted. So this skill gets a post
right **before** anything is pushed, and stops whenever content is not
cleared. README.md is the source of truth; if it and this skill differ,
follow README.md and say so.

Work in this order. Do not skip a step to save time.

## 1. Confirm the content is cleared

Ask, and wait for answers, unless the person already said:

- Who else on the core team read and cleared the draft? Nobody yet means
  stop: offer to help edit the draft outside the repository instead.
- Is it one of the first three posts, or does it show people, draw on
  contributors' footage, cover a partner's site, or report model training
  details or unpublished results? Then the owner must have cleared it too.

Never put an uncleared draft in this repository, not even on a branch.

## 2. Read the draft against the content rules

Read the whole draft and every figure the person gives you. Stop and ask
about anything that breaks a rule; do not quietly fix content.

- Nothing from admin-only or restricted sites. Never write such a site's
  name anywhere, including in chat, the commit or the pull request.
- No marine mammals in images.
- Every person in an image identified and cleared, with consent covering a
  public repository.
- No stills from contributors' footage (results drawn from it are fine).
- No contributor's name, email, notes or exact location without their OK.
- No personal emails, keys, tokens, home-directory paths, private host names
  or IP addresses.
- Every image's source and licence known.

Then the report checklist, as suggestions to the author:

- each number with its unit, uncertainty and source;
- a validation after each method;
- what failed, and what they would do differently;
- data and code linked at a tagged release or DOI where they exist.

## 3. Set up, if needed

If `.venv/` is missing, run `make setup`. Check the commit email:
`git config user.email` must end in `@users.noreply.github.com`. If it does
not, ask the person for their noreply address (GitHub, Settings, Emails) and
set it with `git config user.email` in this repository. Never commit with
another address.

## 4. Make the post

1. Pick the slug with the person: lowercase words joined by hyphens, short,
   permanent (it is the address). `make post SLUG=<slug>` starts
   `posts/<year>/<slug>/index.md` from the template, dated today.
2. Fill in the header:
   - `date`: `YYYY-MM-DD`, the publication date, in the folder's year.
   - `author`: GitHub logins, comma-separated. A login missing from
     `authors.yml` is added in the same pull request (`login:` with `name:`
     and optional `url:` under it; create the file if it is missing), with
     the person's OK on how their name appears.
   - `category`: exactly one from `categories.yml`, spelled the same. If
     none fits, or the file is missing, add one in the same pull request (a
     line `- name: ...`), broad enough to hold later posts; a new category
     needs the owner's OK, and code owners make the owner review it.
   - `summary`: one line, 20 to 300 characters, saying what the post found
     or built.
   - optional: `tags` (lowercase), `updated`, `code`, `data`, `doi`,
     `superseded_by`.
3. Write the body from the draft:
   - exactly one `# Title`, sentence case, saying what the post shows;
   - the template's sections where they fit: what we did, what we found,
     what did not work, data and code, references, changelog;
   - keep the author's words and claims. Edit for clarity and format only.
     Never invent a number, a result, a citation or a link. Mark anything
     missing as a question to the author, not a guess.
4. Figures:
   - `make images POST=posts/<year>/<slug> SRC='<files>'` for photos and
     plots: it strips metadata and resizes. SVGs are copied as they are and
     must be plain drawings.
   - each in a `{figure}` block with `:alt:` (what it shows, for a reader who
     cannot see it), `:name:` and a caption; refer to it with
     `` {numref}`name` ``.
   - list every image in the post's `SOURCES.md`, a table
     `| File | Source | Licence | Cleared by |`; every image in the folder
     must be used.
5. References, if any: entries in the post's `refs.bib`, cited with
   `` {cite:p}`key` ``. Keys are unique across the blog: prefix them with the
   slug. Add a `## References` section before the changelog holding a
   `{bibliography}` block with `:filter: docname in docnames`.
6. Changelog: one line, `- YYYY-MM-DD: first published.` Delete the
   template's `%` note lines once their section is written.

Not allowed in a post: raw HTML that runs or loads anything, `{raw}`,
`{include}` and `{math}` blocks (no math yet: write equations in words or
as a figure), images from other sites, video, PDF, notebooks, archives, or a
CSV that is not a `{chart}`'s data (README.md "Charts a reader can point at").

## 5. Check and look at it

1. `make check`: fix every problem it prints.
2. `make build`: Sphinx treats every warning as an error; fix them.
3. `make preview` and give the person the address,
   <http://localhost:8800/posts/<year>/<slug>/>, to read the post as readers
   will see it. Wait for their OK.

## 6. Commit, push, open the pull request

Only after the person's OK in step 5:

1. A branch named `post/<slug>`; one commit, message `Post: <title>`.
2. `git push -u origin post/<slug>`. The pre-push hook runs the checks; if it
   stops the push, fix and retry. Never use `--no-verify`.
3. Open the pull request. Its description says who cleared the content,
   the owner's clearance if needed, and that `make check` and `make build`
   passed.
4. Ask another core-team member to review. Never merge it yourself.

## If something private was pushed

Stop. Tell the person to tell the owner at once. Do not try to fix it by
deleting the branch or force-pushing: the owner rewrites history, removes
the affected deployments and asks GitHub to purge cached views.
