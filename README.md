# SeaOrb Blog

Field notes and technical reports from SeaOrb, for blog.seaorb.org. Built
with [Sphinx](https://www.sphinx-doc.org/), [MyST Markdown](https://myst-parser.readthedocs.io/)
and [ABlog](https://ablog.readthedocs.io/) on the
[PyData Sphinx Theme](https://pydata-sphinx-theme.readthedocs.io/).

**This repository is public: everything pushed to it is published**,
branches, pull requests and history included, and forks and clones keep it.
So a post is written and cleared outside git, and comes in only when it is
ready to be seen.

## Set up

```sh
git clone https://github.com/seaorbcollaborative/seaorb-blog.git
cd seaorb-blog
make setup
git config user.email "ID+login@users.noreply.github.com"
```

Your noreply address is under GitHub's Settings → Emails; tick "Keep my email
addresses private" there too. The checks refuse commits with any other
address. Then:

```sh
make preview    # the site at http://localhost:8800, rebuilt as you edit
make check      # the checks the pre-push hook, CI and Cloudflare run
make build      # the full build, as Cloudflare runs it
```

## Writing a post

1. **Draft outside git**, in a private shared document.
2. **Clear it.** Another core-team member reads the draft against the rules
   below. The owner also clears the first three posts, and any post that
   shows people, draws on contributors' footage, covers a partner's site, or
   reports model training details or unpublished results.
3. **Build it.** `make post SLUG=my-post` starts `posts/<year>/my-post/`.
   `make images POST=posts/<year>/my-post SRC='draft/a.jpg'` resizes figures
   and strips their metadata. `make preview` shows it.
4. **Open a pull request.** The pre-push hook runs the checks first.
5. **Review and merge.** Another core-team member checks the pull request
   against the cleared draft and reads the built page, then merges. The post
   is live within minutes. Later fixes go the same way and add a changelog
   line.

With Claude Code, the `blog-submission` skill does steps 3 and 4.

### Rules

- Nothing from admin-only or restricted sites.
- No marine mammals in images.
- Every person in an image identified and cleared, with consent that covers
  a public repository.
- No stills from contributors' footage: SeaOrb's upload terms allow them on
  its websites and social accounts only, and promise removal on request,
  which git cannot give.
- No contributor's name, email, notes or exact location without their OK.
- No personal emails, keys, tokens, home-directory paths or private host
  names (the checks refuse the ones they recognise).
- Each number with its unit, its uncertainty and where it comes from; after
  each method, how you checked it; what failed; data and code at a tagged
  release or a DOI where they exist.

### The format

A post is one folder, `posts/<year>/<slug>/`: `index.md`, its images, and
`SOURCES.md` if it has images, `refs.bib` if it cites anything. The slug is
lowercase words joined by hyphens; it is the post's address and never
changes. The header at the top of `index.md`:

| Field | Required | What |
| --- | --- | --- |
| `date` | yes | `YYYY-MM-DD`, in the folder's year |
| `author` | yes | GitHub logins from `authors.yml`, separated by commas |
| `category` | yes | exactly one, as spelled in `categories.yml` |
| `summary` | yes | one line, 20 to 300 characters; shown in the lists of posts and in the feed, not on the post's own page |
| `tags` | no | lowercase words, separated by commas |
| `updated` | no | `YYYY-MM-DD` of the last real change, with a changelog line |
| `code`, `data`, `doi` | no | links shown in the post's facts box |
| `superseded_by` | no | the newer post, as `posts/<year>/<slug>/index` |

Then exactly one `# Title`, in sentence case.

- **Authors and categories** are added by the first post that needs them, in
  the same pull request. Neither file exists until then. `authors.yml`:
  `your-github-login:` with `name:` (and optional `url:`) under it.
  `categories.yml`: one line `- name: Field methods` per category, in
  sidebar order; a new category needs the owner's review.
- **Figures**: an image file in the post's folder (JPEG, PNG, WebP, GIF or
  SVG, at most 2400 px wide and 5 MiB, no metadata) in a `{figure}` block
  with `:alt:` text, a `:name:` and a caption; refer to it with
  `` {numref}`name` ``. `SOURCES.md` is a table listing each image:
  `| File | Source | Licence | Cleared by |`.
- **A part to open**: a `{details}` block holds a deeper dive a reader can
  skip, closed until they click its line (`` ```{details} The line to click``).
  Inside it, text, figures and tables, but no headings: use `{rubric}`.
- **Charts a reader can point at**: a `{chart}` block is a figure whose image
  is the chart as it prints, plus `:data:`, a CSV file in the post's folder
  (one reading a row: date, series, source, value). The site's own script
  draws it from those numbers; readers without scripts see the image. The
  other options are listed in `theme/seaorb_blog.py`. `SOURCES.md` lists the
  CSV too.
- **A 360 frame a reader can look around in**: a `{view360}` block is a
  figure whose image is the figure as it prints, plus `:erp:`, the bare
  equirectangular frame in the post's folder, and `:views:`, the views the
  caption names (`b=-60,-8`: yaw and pitch in degrees). The site's own script
  shows the frame with the part a 90° camera would see outlined, and that
  view, which the reader drags or aims by clicking the frame. Readers without
  scripts see the image. `SOURCES.md` lists the frame too.
- **A 3D diagram a reader can turn**: a `{scene3d}` block is a figure whose
  image is the diagram as it prints, plus `:data:`, a JSON file in the post's
  folder holding its points, lines and steps (and an optional `:splat:`
  `.splatbin` tile). The site's own script draws it, with a button for each
  step, and the reader drags to turn and scrolls to zoom. Readers without
  scripts see the image. `SOURCES.md` lists the data files too.
- **A 3D Gaussian splat a reader can orbit**: a `{splat3d}` block pairs a
  print fallback image with `:data:` (presets JSON) and `:splat:` (a SOGS v1
  `.splatbin` file, at most 5 MiB). `seaorb-splat3d.js` renders it in WebGL2
  with photo and habitat-label views; readers without WebGL2 or scripts see
  the image. `SOURCES.md` lists both files.
- **A 360 full-model point inspector**: a `{pointcard}` block pairs a print
  fallback image with `:data:` (JSON) and `:crops:` (360 image and overlay
  masks). `seaorb-pointcard.js` lets readers drag a crosshair across the
  360 frame to inspect live class probabilities, ecological attributes and
  language descriptions. `SOURCES.md` lists the JSON and images.
- **Dense pixel maps a reader can inspect**: a `{densemap}` block is a figure
  whose image is the static fallback as it prints, plus `:data:`, a validated
  JSON file in the post's folder, and `:frames:`, the space-separated frame
  images in the post's folder. The site's own script (`theme/static/seaorb-densemap.js`)
  renders smooth interactive overlays and per-pixel readouts entirely client-side
  without fetching external assets or setting cookies. Readers without scripts
  see the fallback image. `SOURCES.md` lists the JSON and every frame.
- **360° dense pixel maps a reader can look around in**: a `{densemap360}` block
  pairs a static fallback image with `:meta:` (a small shared metadata JSON),
  `:frames:` (space-separated equirectangular panoramas in the post's folder),
  and `:data:` (matching per-frame prediction JSON files fetched lazily from
  the same origin). `theme/static/seaorb-densemap360.js` renders both a 2:1
  equirectangular panorama view and an interactive 360° rectilinear camera view
  with aligned overlays and per-ray readouts, without external assets or
  cookies. Readers without scripts see the fallback image. `SOURCES.md` lists
  every JSON file and frame.
- **Citations**: entries in the post's `refs.bib`, keys starting with the
  slug, cited with `` {cite:p}`key` ``, and a `## References` section holding
  a `{bibliography}` block with `:filter: docname in docnames`.
- **Not allowed**: raw HTML that runs or loads anything, `{raw}`, `{include}`
  or `{math}` blocks (no math yet), images from other sites, video, PDF,
  notebooks, archives, or data files that do not belong to a `{chart}`,
  `{scene3d}`, `{splat3d}`, `{pointcard}`, `{densemap}` or `{densemap360}` block.

If something private is pushed by mistake, tell the owner at once; deleting
the branch is not enough.

## How it is built and served

Cloudflare Pages builds `main` and serves the result as static files at
blog.seaorb.org: no server code and no cookies, since SeaOrb's sign-in
cookie reaches every `seaorb.org` host. Visits are counted by Cloudflare Web
Analytics, which Cloudflare adds to every `seaorb.org` page; the security
policy in `theme/_headers` lets in that one outside script. The Pages project's build settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `python -m pip install --require-hashes -r requirements.txt && sh tools/build.sh` |
| Build output directory | `_build/html` |
| Python | 3.13, the build image's default |

The build writes `404.html`, which Pages serves for any address that does
not exist, and `_headers`. The look follows www.seaorb.org's
stylesheet (`theme/static/seaorb.css`); `theme/_headers` holds the response
headers. Changes to the site itself need the owner's review (`.github/CODEOWNERS`).

## Licences

The code, code excerpts in posts included, is under the [MIT licence](LICENSE).
The posts' text and figures are under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) unless a post or
its `SOURCES.md` marks an item otherwise: credit "SeaOrb" and link to the
post. The SeaOrb name and logo are not licensed. By contributing you license
your contribution on the same terms.
