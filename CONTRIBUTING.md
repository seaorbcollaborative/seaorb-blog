# Contributing to the SeaOrb Blog

This repository is public, and so is everything pushed to it: branches, pull
requests, reviews and history, kept by every fork and clone. So a post is
written and cleared **outside git**, and enters the repository only once it
is ready to be seen.

Posts come from SeaOrb's core team. Anyone may open an issue or propose a
small fix by pull request; a maintainer approves its checks before they run.

## The steps

1. **Draft outside git.** Write the text and gather the figures in a
   private shared document, never in this repository.
2. **Clear the content.** Another core-team member reads the draft against
   the content rules below and the report checklist. The owner also clears
   the first three posts, and any post that shows people, draws on
   contributors' footage, covers a partner's site, or reports model training
   details or unpublished results.
3. **Build it locally.** `make post SLUG=my-post` starts
   `posts/<year>/my-post/` from the template in `post-template/`. `make images` resizes the
   figures and strips their metadata. `make preview` shows the site at
   <http://localhost:8800> with live reload.
4. **Push and open a pull request.** The pre-push hook runs the checks first.
   From here the post is public on GitHub.
5. **Checks run** on the pull request; any failure blocks the merge.
6. **Review.** The second reader confirms the pull request matches the
   cleared draft and reads the built page.
7. **Merge.** The post is live within minutes. Later fixes take the same
   steps and add a line to the post's changelog.

If you use Claude Code, the `blog-submission` skill in this repository walks
through steps 3 to 4 and checks the format.

## Content rules

- Nothing from admin-only or restricted sites.
- No marine mammals in images.
- Every person in an image identified and cleared first, with consent that
  covers a public repository.
- No stills from contributors' footage: SeaOrb's upload terms allow them on
  its websites and social accounts only, and promise removal on request,
  which git cannot give.
- No contributor's name, email, notes or exact location without their OK.
- No personal email addresses, keys, tokens, home-directory paths or private
  host names (the checks refuse the ones they can recognise).
- Every image's source and licence listed in the post's `SOURCES.md`.

## Report checklist

- Each number with its unit, its uncertainty and where it comes from.
- A validation after each method: how you know it worked.
- What failed, and what you would do differently.
- Data and code linked at a tagged release or a DOI where they exist.

## The format

A post is one folder, `posts/<year>/<slug>/`, holding `index.md`, its
figures, `SOURCES.md` and, if it cites anything, `refs.bib`. The folder's
name is lowercase words joined by hyphens; the post's address follows from it
and never changes.

The header at the top of `index.md`:

| Field | Required | What |
| --- | --- | --- |
| `date` | yes | `YYYY-MM-DD`, in the folder's year |
| `author` | yes | GitHub logins from `authors.yml`, separated by commas |
| `category` | yes | exactly one, spelled as in `categories.yml`; the first post in a new category adds it there, in the same pull request |
| `summary` | yes | one line, 20 to 300 characters; shown under the title, in lists and in the feed |
| `tags` | no | lowercase words, separated by commas |
| `updated` | no | `YYYY-MM-DD` of the last real change; add a changelog line too |
| `code`, `data`, `doi` | no | links shown in the post's facts box |
| `superseded_by` | no | the newer post, as `posts/<year>/<slug>/index` |

Then exactly one `# Title`, in sentence case. The template's sections are
the default: what we did, what we found, what did not work, data and code,
references, changelog.

Figures use the `{figure}` directive with `:alt:` text, a `:name:` and a
caption; refer to them with `` {numref}`name` ``. Images are files in the
post's own folder (JPEG, PNG, WebP, GIF or SVG, at most 2400 px wide and
5 MiB, no metadata). Cite with `` {cite:p}`key` `` from the post's `refs.bib`.

Not allowed in posts: raw HTML that runs or loads anything, `{raw}`,
`{include}` or `{math}` blocks (no math yet), images from other sites,
video, PDF, CSV, notebooks or archives.

## Setting up

```sh
git clone https://github.com/seaorbcollaborative/seaorb-blog.git
cd seaorb-blog
make setup
git config user.email "ID+login@users.noreply.github.com"
```

Your noreply address is under GitHub's Settings → Emails; tick "Keep my email
addresses private" there too, so merges made on the website use it. The
checks refuse commits with any other address, since commits are public.

Never push a branch you have not checked: `make check` runs the same checks
as the hook, CI and Cloudflare. If something private is pushed by mistake,
tell the owner at once; deleting the branch is not enough.
