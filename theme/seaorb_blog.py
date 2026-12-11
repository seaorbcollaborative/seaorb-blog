"""The SeaOrb Blog's own Sphinx extension.

- Reads categories.yml and authors.yml (each made by the first post that
  needs it), gives ABlog the authors and the templates the categories in
  their order.
- Puts each post's `summary` (from its header) under its title, so ABlog's
  excerpt, the cards, lists and feed all show the summary.
- Warns about a category or author that is not listed; the build treats
  warnings as errors.
- After the build, writes /404.html, the page Cloudflare Pages serves for
  an address that does not exist (without it Pages serves the front page,
  status 200), and _headers, the response headers Pages serves, from
  theme/_headers: the Content-Security-Policy lists the hashes
  of the few inline scripts the pages hold. Refuses a built site holding
  server code or a cookie read or write.

tools/check.py checks the same headers before anything is built.
"""

from __future__ import annotations

import base64
import hashlib
import re
import shutil
from pathlib import Path

import yaml
from docutils import nodes
from sphinx import addnodes
from sphinx.application import Sphinx
from sphinx.transforms import SphinxTransform
from sphinx.util import logging

logger = logging.getLogger(__name__)


def _slugify(name: str) -> str:
    # The same slugs ABlog gives its category pages.
    from ablog.blog import slugify

    return slugify(name)


def _load(path: Path):
    # A missing file is an empty one: the first post that needs it adds it.
    return yaml.safe_load(path.read_text(encoding="utf-8")) if path.exists() else None


def load_categories(root: Path) -> list[dict]:
    data = _load(root / "categories.yml") or []
    out = []
    for item in data:
        out.append(
            {
                "name": str(item["name"]),
                "about": str(item.get("about", "")),
                "slug": _slugify(str(item["name"])),
            }
        )
    return out


def load_authors(root: Path) -> dict[str, dict]:
    data = _load(root / "authors.yml") or {}
    return {str(k): dict(v or {}) for k, v in data.items()}


def _field_map(document: nodes.document) -> tuple[nodes.docinfo | None, dict[str, str]]:
    docinfo = next(iter(document.findall(nodes.docinfo)), None)
    if docinfo is None:
        return None, {}
    fields = {}
    for field in docinfo.findall(nodes.field):
        fields[field.children[0].astext()] = field.children[1].astext()
    # docutils turns `author` and `date` into nodes of their own.
    for node, key in ((nodes.author, "author"), (nodes.date, "date")):
        found = next(iter(docinfo.findall(node)), None)
        if found is not None:
            fields[key] = found.astext()
    return docinfo, fields


class PostSummary(SphinxTransform):
    """Insert the header's summary under the title, before ABlog reads the post."""

    # ABlog's own front-matter transform runs at 800.
    default_priority = 790

    def apply(self) -> None:
        if self.env.docname not in self.config.matched_blog_posts:
            return
        _, fields = _field_map(self.document)
        summary = fields.get("summary", "").strip()
        section = next(iter(self.document.findall(nodes.section)), None)
        if section is None:
            logger.warning("a post needs a # title", location=self.env.docname)
            return
        if not summary:
            logger.warning("a post needs a summary in its header", location=self.env.docname)
            return
        para = nodes.paragraph(summary, summary, classes=["post-summary"])
        # Right after the title.
        title_index = next((i for i, c in enumerate(section.children) if isinstance(c, nodes.title)), -1)
        section.insert(title_index + 1, para)

        if self.env.docname.startswith("post-template"):
            return
        categories = {c["name"] for c in self.app.seaorb_categories}
        category = fields.get("category", "").strip()
        if category not in categories:
            logger.warning(f"category {category!r} is not in categories.yml", location=self.env.docname)
        for handle in (a.strip() for a in fields.get("author", "").split(",")):
            if handle not in self.app.seaorb_authors:
                logger.warning(f"author {handle!r} is not in authors.yml", location=self.env.docname)


class PostsInToctree(SphinxTransform):
    """Put every post in a hidden toctree on the front page.

    Sphinx numbers figures only in documents reached through a toctree, and
    ABlog makes posts orphans. The sidebar and lists come from ABlog, so this
    toctree is never shown.
    """

    default_priority = 780

    def apply(self) -> None:
        if self.env.docname != self.config.root_doc:
            return
        posts = sorted(d for d in self.config.matched_blog_posts if d in self.env.found_docs)
        if not posts:
            return
        toctree = addnodes.toctree()
        toctree["parent"] = self.env.docname
        toctree["entries"] = [(None, d) for d in posts]
        toctree["includefiles"] = posts
        toctree["hidden"] = True
        toctree["maxdepth"] = 1
        toctree["glob"] = False
        toctree["titlesonly"] = True
        toctree["caption"] = None
        toctree["numbered"] = 0
        toctree["includehidden"] = False
        self.document += nodes.compound("", toctree, classes=["toctree-wrapper"])


def _outdated(app: Sphinx, env, added, changed, removed) -> list[str]:
    # A post added or removed changes the front page's hidden toctree.
    posts = set(app.config.matched_blog_posts)
    return [app.config.root_doc] if posts & (set(added) | set(removed)) else []


def _config_inited(app: Sphinx, config) -> None:
    root = Path(app.confdir)
    app.seaorb_categories = load_categories(root)
    app.seaorb_authors = load_authors(root)
    config.blog_authors = {
        handle: (info.get("name", handle), info.get("url")) for handle, info in app.seaorb_authors.items()
    }
    if app.config.matched_blog_posts is None:
        app.config.matched_blog_posts = []


def _page_context(app: Sphinx, pagename, templatename, context, doctree) -> None:
    context["seaorb_categories"] = app.seaorb_categories
    meta = app.env.metadata.get(pagename, {})
    context["seaorb_updated"] = meta.get("updated")
    context["seaorb_facts"] = {k: meta[k] for k in ("code", "data", "doi") if meta.get(k)}
    context["seaorb_superseded_by"] = meta.get("superseded_by")
    if doctree is not None and pagename in app.config.matched_blog_posts:
        words = len(doctree.astext().split())
        context["seaorb_reading_minutes"] = max(1, round(words / 220))


def _drop_page_scripts(app: Sphinx, pagename, templatename, context, doctree) -> None:
    """Drop the theme's per-page inline script (the page's name, used only by
    its version switcher), so every page shares the same few inline scripts
    and the Content-Security-Policy can list their hashes."""
    files = context.get("script_files")
    if files:
        context["script_files"] = [
            s for s in files
            if not str(getattr(s, "attributes", {}).get("body", "")).startswith("DOCUMENTATION_OPTIONS.pagename")
        ]


INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S | re.I)
COOKIE = re.compile(r"document\s*\.\s*cookie")
SERVER_CODE = ("functions", "_worker.js", "_routes.json")
# Relative links in the not-found page, which is served at any depth.
RELATIVE_LINK = re.compile(r'\b(href|src|action|data-content_root)="(?:\.\./)+')
CANONICAL = re.compile(r'<link rel="canonical"[^>]*>\s*')


def _write_not_found(out: Path) -> None:
    # dirhtml writes the page as 404/index.html, one level down; Pages wants
    # it at the top, with links that work from any address.
    built = out / "404" / "index.html"
    if not built.exists():
        return
    html = RELATIVE_LINK.sub(lambda m: f'{m.group(1)}="/', built.read_text(encoding="utf-8"))
    html = CANONICAL.sub("", html)  # it names /404/, which is not kept
    (out / "404.html").write_text(html, encoding="utf-8")
    shutil.rmtree(out / "404")


def _write_headers(app: Sphinx, exc) -> None:
    if exc is not None or app.builder.format != "html":
        return
    # A refusal is a warning, which the real build (-W) turns into a failure,
    # and no _headers is written.
    out = Path(app.outdir)
    refused = [f"the built site holds {bad}; the blog serves static files only"
               for bad in SERVER_CODE if (out / bad).exists()]
    refused += [f"{page.relative_to(out)} reads or writes cookies"
                for page in [*out.rglob("*.js"), *out.rglob("*.html")]
                if COOKIE.search(page.read_text(encoding="utf-8", errors="replace"))]
    for what in refused:
        logger.warning(what)
    if refused:
        return
    _write_not_found(out)
    hashes = set()
    for page in out.rglob("*.html"):
        for body in INLINE_SCRIPT.findall(page.read_text(encoding="utf-8")):
            digest = hashlib.sha256(body.encode("utf-8")).digest()
            hashes.add("'sha256-" + base64.b64encode(digest).decode() + "'")
    template = (Path(app.confdir) / "theme" / "_headers").read_text(encoding="utf-8")
    (out / "_headers").write_text(template.replace("{SCRIPT_HASHES}", " ".join(sorted(hashes))), encoding="utf-8")
    logger.info(f"_headers written, {len(hashes)} inline script hash(es)")


def setup(app: Sphinx) -> dict:
    # After ABlog's own config-inited handler, which sets matched_blog_posts.
    app.connect("config-inited", _config_inited, priority=600)
    app.add_transform(PostSummary)
    app.add_transform(PostsInToctree)
    app.connect("env-get-outdated", _outdated)
    app.connect("html-page-context", _page_context)
    # After the theme's own handler, which adds the script (priority 500).
    app.connect("html-page-context", _drop_page_scripts, priority=900)
    app.connect("build-finished", _write_headers)
    return {"parallel_read_safe": True, "parallel_write_safe": True}
