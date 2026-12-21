"""The SeaOrb Blog's own Sphinx extension.

- Reads categories.yml and authors.yml (each made by the first post that
  needs it), gives ABlog the authors and the templates the categories in
  their order.
- Puts each post's `summary` (from its header) under its title, so ABlog's
  excerpt, the cards, lists and feed all show the summary, then takes it
  off the post's own page once ABlog has read it: the post opens with its
  own first paragraph.
- Warns about a category or author that is not listed; the build treats
  warnings as errors.
- Gives posts `{details}`: a part the reader opens, as a plain HTML
  <details> element (no script).
- Gives posts `{chart}`: a figure whose image is the chart as it prints,
  plus the numbers from a CSV file in the post's folder, which
  theme/static/seaorb-chart.js (our own script, loaded only on pages with a
  chart) draws as a chart the reader can point at. Without the script the
  reader sees the image.
- Gives posts `{view360}`: a figure whose image is the 360 frame and views
  as they print, plus the bare frame, which theme/static/seaorb-view360.js
  (loaded only on pages with one) turns into a viewer: the reader drags to
  look around, or clicks the frame to look there.
- Gives posts `{scene3d}`: a figure whose image is the diagram as it
  prints, plus a JSON file in the post's folder (layers of points and lines,
  and the steps that show, move and recolour them), checked here, which
  theme/static/seaorb-scene3d.js (loaded only on pages with one) draws as a
  3D diagram the reader steps through and turns.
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
import csv
import datetime as dt
import decimal
import hashlib
import html
import io
import json
import math
import os
import re
import shutil
from pathlib import Path

import yaml
from docutils import nodes
from docutils.parsers.rst import directives
from sphinx import addnodes
from sphinx.application import Sphinx
from sphinx.directives.patches import Figure
from sphinx.transforms import SphinxTransform
from sphinx.util import logging
from sphinx.util.docutils import SphinxDirective
from sphinx.util.i18n import get_image_filename_for_language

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


def _drop_page_summary(app: Sphinx, doctree: nodes.document) -> None:
    """Take the summary off the post's own page, once ABlog has copied it."""
    if app.env.docname not in app.config.matched_blog_posts:
        return
    for para in list(doctree.findall(nodes.paragraph)):
        if "post-summary" in para["classes"]:
            para.parent.remove(para)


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
        context["seaorb_reading_minutes"] = max(1, round(_reading_words(doctree) / 220))


# Back matter nobody reads through: left out of the reading time.
_NOT_READ = {"references", "changelog"}


def _reading_words(doctree) -> int:
    """Words a reader reads: the body, captions and tables, without the
    parts they open only if they want to ({details}), the references or the
    changelog. Only text nodes count: an image's astext() is its alt text,
    which a reader looking at the page never reads."""
    tree = doctree.deepcopy()
    drop = list(tree.findall(details))
    for section in tree.findall(nodes.section):
        title = section.next_node(nodes.title)
        if title is not None and title.astext().strip().lower() in _NOT_READ:
            drop.append(section)
    for node in drop:
        if node.parent is not None:
            node.parent.remove(node)
    return sum(len(text.astext().split()) for text in tree.findall(nodes.Text))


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


# -- A part the reader opens: {details} ---------------------------------------

class details(nodes.General, nodes.Element):
    """A part of a post shut until the reader opens it."""


class details_summary(nodes.General, nodes.TextElement):
    """The line the reader clicks to open it."""


def _visit_details(self, node) -> None:
    self.body.append(self.starttag(node, "details", CLASS="seaorb-details"))


def _depart_details(self, node) -> None:
    self.body.append("</details>\n")


def _visit_summary(self, node) -> None:
    self.body.append(self.starttag(node, "summary", ""))


def _depart_summary(self, node) -> None:
    self.body.append("</summary>\n")


def _skip(self, node) -> None:
    pass


class Details(SphinxDirective):
    """```{details} The line to click
    What it opens: text, figures, tables. No headings (use {rubric}).
    ```"""

    required_arguments = 1
    final_argument_whitespace = True
    has_content = True
    option_spec = {"name": directives.unchanged}

    def run(self) -> list[nodes.Node]:
        node = details()
        summary = details_summary()
        text, messages = self.state.inline_text(self.arguments[0], self.lineno)
        summary += text
        node += summary
        self.state.nested_parse(self.content, self.content_offset, node)
        self.add_name(node)
        return [node, *messages]


# -- A chart the reader can point at: {chart} ---------------------------------

class chart_data(nodes.General, nodes.Element):
    """The numbers behind a {chart}, for theme/static/seaorb-chart.js."""


def _visit_chart_data(self, node) -> None:
    # JSON in an attribute, so it is data, never a script: the
    # Content-Security-Policy and its script hashes are unchanged.
    kind = node.get("kind", "chart")
    self.body.append(f'<div class="seaorb-{kind}-data" hidden data-{kind}="'
                     + html.escape(node["payload"], quote=True) + '"></div>\n')
    raise nodes.SkipNode


def _skip_node(self, node) -> None:
    raise nodes.SkipNode


class ChartError(ValueError):
    pass


def _doc_relative(env, name: str) -> Path:
    """Where Sphinx looks for an image the post names, links unresolved."""
    if name.startswith("/"):
        return Path(env.srcdir) / name.lstrip("/")
    return Path(env.doc2path(env.docname)).parent / name


def _post_file(env, name: str) -> Path:
    """The file `name` in the post's own folder, as written: not a link and
    a regular file. Sphinx's relfn2path resolves links, so it is not used."""
    path = Path(env.doc2path(env.docname)).parent / name
    if path.is_symlink() or not path.is_file():
        raise ChartError(f"{name} is not a file in the post's folder")
    return path


# What a row means, and the CSV column it comes from by default.
CHART_COLUMNS = ("date", "series", "group", "source", "value", "reference", "note")
CHART_REQUIRED = ("date", "series", "source", "value")
CHART_BYTES_MAX = 1024 * 1024
CHART_ROWS_MAX = 5000
CHART_TEXT_MAX = 80
# theme/static/seaorb-chart.js has one colour for each group, in this order.
CHART_GROUPS_MAX = 3
CHART_FILE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.csv")
# What the browser's number formatting takes.
CHART_DECIMALS_MAX = 20


def _chart_columns(spec: str) -> dict[str, str]:
    columns = {c: c for c in CHART_COLUMNS}
    for part in spec.split():
        key, sep, column = part.partition("=")
        if not sep or key not in columns or not column:
            raise ChartError(f":columns: takes key=column pairs with keys {', '.join(CHART_COLUMNS)}; "
                             f"{part!r} is not one")
        columns[key] = column
    return columns


def _chart_date(text: str, where: str) -> dt.date:
    try:
        return dt.date.fromisoformat(text.strip())
    except ValueError:
        raise ChartError(f"{where}: {text!r} is not a date like 2026-12-11") from None


def _chart_number(text: str, where: str) -> float:
    try:
        value = float(text)
        exact = decimal.Decimal(text.strip())
    except (ValueError, decimal.InvalidOperation):
        raise ChartError(f"{where}: {text!r} is not a number") from None
    # The float must hold the number exactly as written, or the chart would
    # show a value the CSV does not say (1e-400 as 0, 1.0000000000000003
    # as 1.0000000000000002).
    if not math.isfinite(value) or decimal.Decimal(repr(value)) != exact:
        raise ChartError(f"{where}: {text!r} is not a number a chart can show exactly")
    if _text_decimals(exact) > CHART_DECIMALS_MAX:
        raise ChartError(f"{where}: {text!r} has more than {CHART_DECIMALS_MAX} decimals; scale the values, "
                         f"e.g. to thousandths, and say so in the caption")
    return value


def _text_decimals(exact: decimal.Decimal) -> int:
    """Decimals a number as written needs, trailing zeros aside. From its
    digits, not normalize(), which rounds to the context's precision."""
    _sign, digits, exponent = exact.as_tuple()
    if not isinstance(exponent, int):
        return 0
    trailing = len(digits) - len("".join(map(str, digits)).rstrip("0"))
    if trailing == len(digits):
        return 0
    return max(0, -(exponent + trailing))


def _chart_text(text: str, where: str) -> str:
    text = " ".join(text.split())
    if len(text) > CHART_TEXT_MAX:
        raise ChartError(f"{where}: longer than {CHART_TEXT_MAX} characters")
    return text


def _chart_decimals(values: list[float]) -> int:
    """How many decimals every value is shown with: as many as the most
    precise value needs (0.003 needs 3). _chart_number has already refused
    a value written with more than CHART_DECIMALS_MAX."""
    most = 0
    for v in values:
        if v != int(v):
            most = max(most, _text_decimals(decimal.Decimal(repr(v))))
    return min(most, CHART_DECIMALS_MAX)


def chart_payload(text: str, options: dict) -> dict:
    """The numbers a {chart} draws, from its CSV text and the directive's
    options. Raises ChartError for anything it cannot use."""
    columns = _chart_columns(options.get("columns", ""))
    reader = csv.DictReader(io.StringIO(text))
    header = reader.fieldnames or []
    missing = [columns[k] for k in CHART_REQUIRED if columns[k] not in header]
    if missing:
        raise ChartError(f"the CSV has no column {', '.join(missing)}")
    has = {k: columns[k] in header for k in CHART_COLUMNS}
    start = _chart_date(options["from"], ":from:") if options.get("from") else None
    end = _chart_date(options["to"], ":to:") if options.get("to") else None
    line = options.get("line", "")

    series: dict[str, dict] = {}
    groups: list[str] = []
    dates = []
    for n, row in enumerate(reader, start=2):
        if n > CHART_ROWS_MAX + 1:
            raise ChartError(f"more than {CHART_ROWS_MAX} rows")
        where = f"line {n}"
        date = _chart_date(row[columns["date"]] or "", where)
        if (start and date < start) or (end and date > end):
            continue
        name = _chart_text(row[columns["series"]] or "", where)
        source = _chart_text(row[columns["source"]] or "", where)
        if not name or not source:
            raise ChartError(f"{where}: a row needs a {columns['series']} and a {columns['source']}")
        value = _chart_number(row[columns["value"]] or "", where)
        group = _chart_text(row[columns["group"]] or "", where) if has["group"] else ""
        note = _chart_text(row[columns["note"]] or "", where) if has["note"] else ""
        if group not in groups:
            groups.append(group)
        entry = series.setdefault(name, {"name": name, "group": groups.index(group),
                                         "reference": None, "line": [], "points": []})
        if entry["group"] != groups.index(group):
            raise ChartError(f"{where}: {name!r} is in two groups")
        if has["reference"] and (row[columns["reference"]] or "").strip():
            entry["reference"] = max(entry["reference"] or 0.0, _chart_number(row[columns["reference"]], where))
        reading = [date.isoformat(), value]
        if source == line:
            entry["line"].append(reading + ([note] if note else []))
        else:
            entry["points"].append(reading + [source] + ([note] if note else []))
        dates.append(date)

    if not series:
        raise ChartError("no rows to draw")
    if len(groups) > CHART_GROUPS_MAX:
        raise ChartError(f"{len(groups)} groups; a chart has colours for {CHART_GROUPS_MAX}")
    if line and not any(s["line"] for s in series.values()):
        raise ChartError(f"no rows from {line!r}, the :line: source")
    values = [r[1] for s in series.values() for r in s["line"] + s["points"]]
    values += [s["reference"] for s in series.values() if s["reference"] is not None]
    for s in series.values():
        s["line"].sort()
        s["points"].sort()
    return {
        "v": 1,
        "from": (start or min(dates)).isoformat(),
        "to": (end or max(dates)).isoformat(),
        "gap": options.get("gap", 0),
        "prefix": options.get("prefix", ""),
        "decimals": _chart_decimals(values),
        "line": line,
        "lineLabel": options.get("line-label", line),
        "pointsLabel": options.get("points-label", ""),
        "series": list(series.values()),
    }


CHART_OPTIONS = {
    "data": directives.unchanged_required,
    "columns": directives.unchanged,
    "line": directives.unchanged,
    "line-label": directives.unchanged,
    "points-label": directives.unchanged,
    "prefix": directives.unchanged,
    "from": directives.unchanged,
    "to": directives.unchanged,
    "gap": directives.nonnegative_int,
}


class Chart(Figure):
    """A figure the reader can point at.

    :::{chart} chart.png
    :data: numbers.csv
    :alt: What the chart shows.
    :name: fig-chart
    :line: the source drawn as a line (each other source is drawn as dots)
    :line-label: what the key calls the line
    :points-label: what the key calls the dots
    :prefix: put before each value, e.g. $
    :from: 2025-04-01
    :to: 2026-12-31
    :gap: days without a reading over which the line is dotted (0: never)
    :columns: date=date series=item group=camera source=store value=price
    The caption.
    :::

    The image is the chart as it prints, and what a reader without scripts
    sees. The CSV must be a file in the post's own folder. Each row is one
    reading: a date, the series it belongs to (a line, named at its end), the
    source that gave it, and the value; optionally the series' group (its
    colour), a reference value (a dashed line while the reader points at
    the series) and a note shown with the reading.
    """

    option_spec = {**Figure.option_spec, **CHART_OPTIONS}

    def run(self) -> list[nodes.Node]:
        env = self.state.document.settings.env
        chart = {k: self.options.pop(k) for k in CHART_OPTIONS if k in self.options}
        result = super().run()
        figure = next((n for n in result if isinstance(n, nodes.figure)), None)
        if figure is None:
            return result
        try:
            payload = self._payload(env, chart)
        except ChartError as err:
            logger.warning(f"chart: {err}", location=(env.docname, self.lineno))
            return result
        figure["classes"].append("seaorb-chart-figure")
        at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
        figure.insert(at, chart_data(payload=json.dumps(payload, ensure_ascii=False, separators=(",", ":"))))
        return result

    def _payload(self, env, chart: dict) -> dict:
        name = chart.get("data", "")
        if not CHART_FILE.fullmatch(name):
            raise ChartError(":data: must name a .csv file in the post's own folder")
        path = _post_file(env, name)
        if path.stat().st_size > CHART_BYTES_MAX:
            raise ChartError(f"{name} is larger than {CHART_BYTES_MAX // 1024} KiB")
        env.note_dependency(str(path))
        return chart_payload(path.read_text(encoding="utf-8"), chart)


# -- A 360 frame the reader can look around in: {view360} ----------------------

class view360_frame(nodes.General, nodes.Element):
    """The bare 360 frame of a {view360}: its image inside a <template>,
    which is inert, for theme/static/seaorb-view360.js to load."""


def _visit_view360_frame(self, node) -> None:
    self.body.append('<template class="seaorb-view360-erp">')


def _depart_view360_frame(self, node) -> None:
    self.body.append("</template>\n")


VIEW_IMAGE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)")
VIEW_NAME = re.compile(r"[a-z0-9]{1,12}")


def view360_payload(options: dict) -> dict:
    """The views a {view360} offers, from its options. Raises ChartError."""
    views = []
    for part in options.get("views", "").split():
        name, sep, angles = part.partition("=")
        yaw, sep2, pitch = angles.partition(",")
        if not (sep and sep2 and VIEW_NAME.fullmatch(name)):
            raise ChartError(f":views: takes name=yaw,pitch in degrees, e.g. b=-60,-8; {part!r} is not one")
        try:
            yaw_d, pitch_d = float(yaw), float(pitch)
        except ValueError:
            raise ChartError(f":views: {part!r}: yaw and pitch must be numbers") from None
        if not (-180 <= yaw_d <= 180 and -89 <= pitch_d <= 89):
            raise ChartError(f":views: {part!r}: yaw runs -180 to 180 and pitch -89 to 89")
        if name in {v["name"] for v in views}:
            raise ChartError(f":views: {name!r} is named twice")
        views.append({"name": name, "yaw": yaw_d, "pitch": pitch_d})
    start = options.get("start", views[0]["name"] if views else "")
    if start and start not in {v["name"] for v in views}:
        raise ChartError(f":start: {start!r} is not one of the :views:")
    fov = options.get("fov", 90)
    if not 30 <= fov <= 120:
        raise ChartError(":fov: runs from 30 to 120 degrees")
    skipped = []
    if options.get("skipped"):
        known = {v["name"] for v in views}
        for nm in options["skipped"].split():
            if nm not in known:
                raise ChartError(f":skipped: {nm!r} is not one of the :views:")
            skipped.append(nm)
    out = {"v": 1, "fov": fov, "aspect": 0.75, "views": views, "start": start}
    if skipped:
        out["skipped"] = skipped
    return out


class View360(Figure):
    """A 360 frame the reader can look around in.

    :::{view360} figure.png
    :erp: frame.webp
    :views: b=-60,-8 c=0,-43.6
    :skipped: upleft up
    :start: c
    :fov: 90
    :alt: What the figure shows.
    :name: fig-frame
    The caption.
    :::
    """

    option_spec = {**Figure.option_spec, "erp": directives.unchanged_required, "views": directives.unchanged,
                   "skipped": directives.unchanged, "start": directives.unchanged, "fov": directives.positive_int}

    def run(self) -> list[nodes.Node]:
        env = self.state.document.settings.env
        view = {k: self.options.pop(k) for k in ("erp", "views", "skipped", "start", "fov") if k in self.options}
        result = super().run()
        figure = next((n for n in result if isinstance(n, nodes.figure)), None)
        if figure is None:
            return result
        try:
            name = view.get("erp", "")
            if not VIEW_IMAGE.fullmatch(name):
                raise ChartError(":erp: must name a PNG, JPEG or WebP image in the post's own folder")
            _post_file(env, name)
            # Sphinx would serve a language-specific copy (erp-scene.en.webp)
            # in its place, unchecked: the frame must be the one named.
            localized = get_image_filename_for_language(name, env)
            if localized != name and os.path.lexists(_doc_relative(env, localized)):
                raise ChartError(f"{name}: a language-specific copy ({localized}) is not supported")
            payload = view360_payload(view)
        except ChartError as err:
            logger.warning(f"view360: {err}", location=(env.docname, self.lineno))
            return result
        figure["classes"].append("seaorb-view360-figure")
        at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
        # Shown by no one: the viewer reads its address. Inside a <template>,
        # so a reader without the script never downloads it.
        frame = view360_frame()
        frame += nodes.image(uri=name, alt="")
        data = chart_data(kind="view360", payload=json.dumps(payload, separators=(",", ":")))
        figure.insert(at, data)
        figure.insert(at, frame)
        return result


# -- A 3D diagram the reader steps through and turns: {scene3d} ---------------

SCENE_FILE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.json")
SCENE_ID = re.compile(r"[a-z0-9]{1,16}")
SCENE_SET = re.compile(r"[a-z]{1,12}")
SCENE_HEX = re.compile(r"#[0-9a-f]{6}")
SCENE_BYTES_MAX = 2 * 1024 * 1024
SCENE_POINTS_MAX = 200_000
SCENE_LAYERS_MAX = 64
SCENE_STEPS_MAX = 12
SCENE_KINDS = ("points", "path", "segments", "links")


def _scene_number(v, where: str, lo: float, hi: float) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not lo <= v <= hi:
        raise ChartError(f"{where} must be a number from {lo} to {hi}")
    return float(v)


def _scene_text(v, where: str, most: int) -> str:
    if not isinstance(v, str) or len(v) > most or any(ord(c) < 32 for c in v):
        raise ChartError(f"{where} must be one line of text, at most {most} characters")
    return v


def _scene_bytes(v, where: str) -> bytes:
    if not isinstance(v, str):
        raise ChartError(f"{where} must be base64 text")
    try:
        return base64.b64decode(v, validate=True)
    except (ValueError, TypeError):
        raise ChartError(f"{where} is not valid base64") from None


def _scene_keys(d, where: str, required: set, optional: set) -> None:
    if not isinstance(d, dict):
        raise ChartError(f"{where} must be an object")
    missing, unknown = required - d.keys(), d.keys() - required - optional
    if missing or unknown:
        raise ChartError(f"{where}: missing {sorted(missing)}, unknown {sorted(unknown)}")


def scene3d_payload(raw: bytes) -> dict:
    """A {scene3d} diagram, checked field by field and written out again
    with only the fields the script reads. Raises ChartError."""
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as err:
        raise ChartError(f"not JSON: {err}") from None
    _scene_keys(data, "the diagram", {"v", "up", "fov", "aspect", "q", "layers", "steps"}, {"unit"})
    if data["v"] != 1 or data["up"] != "z":
        raise ChartError("only version 1, z up, is supported")
    out = {"v": 1, "fov": _scene_number(data["fov"], "fov", 15, 90),
           "aspect": _scene_number(data["aspect"], "aspect", 0.3, 1.5),
           "q": _scene_number(data["q"], "q", 1e-6, 1.0), "layers": [], "steps": []}
    layers = data["layers"]
    if not isinstance(layers, list) or not 1 <= len(layers) <= SCENE_LAYERS_MAX:
        raise ChartError(f"layers: 1 to {SCENE_LAYERS_MAX} of them")
    counts, sets, total = {}, {}, 0
    for i, L in enumerate(layers):
        where = f"layer {i + 1}"
        if not isinstance(L, dict) or L.get("kind") not in SCENE_KINDS:
            raise ChartError(f"{where}: kind must be one of {', '.join(SCENE_KINDS)}")
        kind = L["kind"]
        need = {"id", "kind"} | ({"a", "b", "pairs"} if kind == "links" else {"xyz"})
        extra = {"points": {"size", "colours"}, "path": {"colour", "width"},
                 "segments": {"colour", "width", "weights"}, "links": {"colour", "width"}}[kind]
        _scene_keys(L, where, need | ({"colours"} if kind == "points" else set()), extra)
        if not isinstance(L["id"], str) or not SCENE_ID.fullmatch(L["id"]) or L["id"] in counts:
            raise ChartError(f"{where}: id must be 1-16 lowercase letters or digits, used once")
        o = {"id": L["id"], "kind": kind}
        where = f"layer {L['id']}"
        if kind != "links":
            xyz = _scene_bytes(L["xyz"], f"{where} xyz")
            if len(xyz) == 0 or len(xyz) % 6:
                raise ChartError(f"{where} xyz must hold whole int16 x, y, z triples")
            n = len(xyz) // 6
            total += n
            counts[L["id"]] = n
            o["xyz"] = base64.b64encode(xyz).decode("ascii")
        if kind == "points":
            o["size"] = _scene_number(L.get("size", 2), f"{where} size", 1, 12)
            cs = L["colours"]
            if not isinstance(cs, dict) or not 1 <= len(cs) <= 4:
                raise ChartError(f"{where} colours: 1 to 4 named colour sets")
            o["colours"] = {}
            for name, c in cs.items():
                if not SCENE_SET.fullmatch(name):
                    raise ChartError(f"{where}: colour set name {name!r} must be 1-12 lowercase letters")
                if isinstance(c, dict) and "rgb" in c:
                    _scene_keys(c, f"{where} {name}", {"rgb"}, set())
                    rgb = _scene_bytes(c["rgb"], f"{where} {name} rgb")
                    if len(rgb) != 3 * n:
                        raise ChartError(f"{where} {name}: rgb must hold 3 bytes per point")
                    o["colours"][name] = {"rgb": c["rgb"]}
                else:
                    _scene_keys(c, f"{where} {name}", {"idx", "palette"}, set())
                    idx = _scene_bytes(c["idx"], f"{where} {name} idx")
                    pal = c["palette"]
                    if (not isinstance(pal, list) or not 1 <= len(pal) <= 16
                            or not all(isinstance(h, str) and SCENE_HEX.fullmatch(h) for h in pal)):
                        raise ChartError(f"{where} {name}: palette must be 1 to 16 colours like #045b4c")
                    if len(idx) != n or (idx and max(idx) >= len(pal)):
                        raise ChartError(f"{where} {name}: idx must hold one palette index per point")
                    o["colours"][name] = {"idx": c["idx"], "palette": pal}
            sets[L["id"]] = set(o["colours"])
        else:
            colour = L.get("colour", "#242d2b")
            if not isinstance(colour, str) or not SCENE_HEX.fullmatch(colour):
                raise ChartError(f"{where} colour must be like #045b4c")
            o["colour"] = colour
            o["width"] = _scene_number(L.get("width", 1), f"{where} width", 0.5, 8)
        if kind == "segments":
            if counts[L["id"]] % 2:
                raise ChartError(f"{where}: segments need two points each")
            if "weights" in L:
                w = L["weights"]
                if not isinstance(w, list) or len(w) != counts[L["id"]] // 2:
                    raise ChartError(f"{where}: one weight per segment")
                o["weights"] = [_scene_number(v, f"{where} weight", 0, 1) for v in w]
        if kind == "links":
            for end in ("a", "b"):
                if L[end] not in sets:
                    raise ChartError(f"{where}: {end} must name an earlier points layer")
            pairs = L["pairs"]
            if (not isinstance(pairs, list) or not pairs or len(pairs) % 2
                    or not all(isinstance(v, int) and not isinstance(v, bool) for v in pairs)):
                raise ChartError(f"{where}: pairs must be point numbers, two by two")
            if not all(0 <= pairs[k] < counts[L["a"] if k % 2 == 0 else L["b"]] for k in range(len(pairs))):
                raise ChartError(f"{where}: a pair names a point its layer does not have")
            o.update(a=L["a"], b=L["b"], pairs=pairs)
            counts[L["id"]] = 0
        out["layers"].append(o)
    if total > SCENE_POINTS_MAX:
        raise ChartError(f"{total} points; at most {SCENE_POINTS_MAX}")
    steps = data["steps"]
    if not isinstance(steps, list) or not 1 <= len(steps) <= SCENE_STEPS_MAX:
        raise ChartError(f"steps: 1 to {SCENE_STEPS_MAX} of them")
    for i, st in enumerate(steps):
        where = f"step {i + 1}"
        _scene_keys(st, where, {"name", "view", "show"}, {"note", "legend", "splat"})
        o = {"name": _scene_text(st["name"], f"{where} name", 40),
             "note": _scene_text(st.get("note", ""), f"{where} note", 500)}
        if "splat" in st:
            if not isinstance(st["splat"], bool):
                raise ChartError(f"{where} splat must be true or false")
            o["splat"] = st["splat"]
        v = st["view"]
        _scene_keys(v, f"{where} view", {"target", "dist", "yaw", "pitch"}, set())
        if not isinstance(v["target"], list) or len(v["target"]) != 3:
            raise ChartError(f"{where} view target must be x, y, z")
        o["view"] = {"target": [_scene_number(x, f"{where} view target", -1e4, 1e4) for x in v["target"]],
                     "dist": _scene_number(v["dist"], f"{where} view dist", 1e-3, 1e5),
                     "yaw": _scene_number(v["yaw"], f"{where} view yaw", -180, 180),
                     "pitch": _scene_number(v["pitch"], f"{where} view pitch", 5, 88)}
        legend = st.get("legend", [])
        if not isinstance(legend, list) or len(legend) > 8:
            raise ChartError(f"{where} legend: at most 8 entries")
        o["legend"] = []
        for e in legend:
            if (not isinstance(e, list) or len(e) != 2 or not isinstance(e[1], str)
                    or not SCENE_HEX.fullmatch(e[1])):
                raise ChartError(f"{where} legend: each entry is [text, #rrggbb]")
            o["legend"].append([_scene_text(e[0], f"{where} legend", 40), e[1]])
        show = st["show"]
        if not isinstance(show, dict):
            raise ChartError(f"{where} show must be an object")
        o["show"] = {}
        for lid, how in show.items():
            if lid not in counts:
                raise ChartError(f"{where} shows {lid!r}, which is not a layer")
            _scene_keys(how, f"{where} {lid}", set(), {"alpha", "t", "colour", "delay", "tip"})
            h = {}
            if "alpha" in how:
                h["alpha"] = _scene_number(how["alpha"], f"{where} {lid} alpha", 0, 1)
            if "t" in how:
                T = how["t"]
                _scene_keys(T, f"{where} {lid} t", {"s", "yaw", "t"}, set())
                if not isinstance(T["t"], list) or len(T["t"]) != 3:
                    raise ChartError(f"{where} {lid}: t.t must be x, y, z")
                h["t"] = {"s": _scene_number(T["s"], f"{where} {lid} s", 1e-3, 1e3),
                          "yaw": _scene_number(T["yaw"], f"{where} {lid} yaw", -360, 360),
                          "t": [_scene_number(x, f"{where} {lid} t", -1e4, 1e4) for x in T["t"]]}
            if "colour" in how:
                if how["colour"] not in sets.get(lid, set()):
                    raise ChartError(f"{where} {lid}: colour must name one of the layer's colour sets")
                h["colour"] = how["colour"]
            if "delay" in how:
                h["delay"] = _scene_number(how["delay"], f"{where} {lid} delay", 0, 5000)
            if "tip" in how:
                h["tip"] = _scene_text(how["tip"], f"{where} {lid} tip", 240)
            o["show"][lid] = h
        out["steps"].append(o)
    return out


SPLAT_FILE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.splatbin")
SPLAT_BYTES_MAX = 5 * 1024 * 1024


class splat_asset(nodes.General, nodes.Element):
    """Inert <template> holding a Sphinx download_reference to a .splatbin file."""


def _visit_splat_asset(self, node) -> None:
    self.body.append('<template class="seaorb-splat-asset">')


def _depart_splat_asset(self, node) -> None:
    self.body.append("</template>\n")


class pointcard_crops(nodes.General, nodes.Element):
    """Inert <template> holding Sphinx image nodes for a {pointcard}'s crops."""


def _visit_pointcard_crops(self, node) -> None:
    self.body.append('<template class="seaorb-pointcard-crops">')


def _depart_pointcard_crops(self, node) -> None:
    self.body.append("</template>\n")


def _validate_splatbin(env, name: str) -> Path:
    if not SPLAT_FILE.fullmatch(name):
        raise ChartError(":splat: must name a .splatbin file in the post's own folder")
    path = _post_file(env, name)
    env.note_dependency(str(path))
    raw = path.read_bytes()
    if len(raw) > SPLAT_BYTES_MAX:
        raise ChartError(f"{name} is over {SPLAT_BYTES_MAX // 1048576} MiB")
    if len(raw) < 16 or raw[:4] != b"SOGS":
        raise ChartError(f"{name} is not a valid SOGS .splatbin file")
    return path


def _splat_template_node(env, name: str) -> splat_asset:
    tmpl = splat_asset()
    ref = addnodes.download_reference(name, name, reftarget=name, refdoc=env.docname, refexplicit=True)
    tmpl += ref
    return tmpl


class Scene3D(Figure):
    """A 3D diagram the reader steps through, turns and zooms.

    :::{scene3d} figure.png
    :data: diagram.json
    :splat: optional-tile.splatbin
    :alt: What the figure shows.
    :name: fig-diagram
    The caption.
    :::
    """

    option_spec = {**Figure.option_spec, "data": directives.unchanged_required, "splat": directives.unchanged}

    def run(self) -> list[nodes.Node]:
        env = self.state.document.settings.env
        name = self.options.pop("data", "")
        splat_name = self.options.pop("splat", "")
        result = super().run()
        figure = next((n for n in result if isinstance(n, nodes.figure)), None)
        if figure is None:
            return result
        try:
            if not SCENE_FILE.fullmatch(name):
                raise ChartError(":data: must name a .json file in the post's own folder")
            path = _post_file(env, name)
            env.note_dependency(str(path))
            raw = path.read_bytes()
            if len(raw) > SCENE_BYTES_MAX:
                raise ChartError(f"{name} is over {SCENE_BYTES_MAX // 1048576} MiB")
            payload = scene3d_payload(raw)
            if splat_name:
                _validate_splatbin(env, splat_name)
        except (ChartError, OSError) as err:
            logger.warning(f"scene3d: {err}", location=(env.docname, self.lineno))
            return result
        figure["classes"].append("seaorb-scene3d-figure")
        at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
        figure.insert(at, chart_data(kind="scene3d", payload=json.dumps(payload, separators=(",", ":"))))
        if splat_name:
            figure.insert(at + 1, _splat_template_node(env, splat_name))
        return result


class Splat3D(Figure):
    """An interactive WebGL2 3D Gaussian splat figure.

    :::{splat3d} fallback.webp
    :splat: tile.splatbin
    :data: tile.json
    :alt: What the figure shows.
    :name: fig-splat
    The caption.
    :::
    """

    option_spec = {**Figure.option_spec, "splat": directives.unchanged_required, "data": directives.unchanged_required}

    def run(self) -> list[nodes.Node]:
        env = self.state.document.settings.env
        splat_name = self.options.pop("splat", "")
        data_name = self.options.pop("data", "")
        result = super().run()
        figure = next((n for n in result if isinstance(n, nodes.figure)), None)
        if figure is None:
            return result
        try:
            _validate_splatbin(env, splat_name)
            if not SCENE_FILE.fullmatch(data_name):
                raise ChartError(":data: must name a .json file in the post's own folder")
            dpath = _post_file(env, data_name)
            env.note_dependency(str(dpath))
            raw = dpath.read_bytes()
            if len(raw) > 512 * 1024:
                raise ChartError(f"{data_name} is over 512 KiB")
            meta = json.loads(raw.decode("utf-8"))
            if not isinstance(meta, dict) or not isinstance(meta.get("presets"), list) or not meta["presets"]:
                raise ChartError(f"{data_name} must be a JSON object with a non-empty presets list")
        except (ChartError, OSError, UnicodeDecodeError, json.JSONDecodeError) as err:
            logger.warning(f"splat3d: {err}", location=(env.docname, self.lineno))
            return result
        figure["classes"].append("seaorb-splat3d-figure")
        at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
        figure.insert(at, chart_data(kind="splat3d", payload=json.dumps(meta, separators=(",", ":"))))
        figure.insert(at + 1, _splat_template_node(env, splat_name))
        return result


class PointCard(Figure):
    """An interactive single-point habitat record inspector.

    :::{pointcard} point-card.webp
    :data: point-card.json
    :crops: point-kelp.webp point-eelgrass.webp point-algae.webp
    :alt: What the figure shows.
    :name: fig-point-card
    The caption.
    :::
    """

    option_spec = {**Figure.option_spec, "data": directives.unchanged_required, "crops": directives.unchanged_required}

    def run(self) -> list[nodes.Node]:
        env = self.state.document.settings.env
        data_name = self.options.pop("data", "")
        crops_opt = self.options.pop("crops", "")
        result = super().run()
        figure = next((n for n in result if isinstance(n, nodes.figure)), None)
        if figure is None:
            return result
        try:
            if not SCENE_FILE.fullmatch(data_name):
                raise ChartError(":data: must name a .json file in the post's own folder")
            dpath = _post_file(env, data_name)
            env.note_dependency(str(dpath))
            raw = dpath.read_bytes()
            if len(raw) > 1024 * 1024:
                raise ChartError(f"{data_name} is over 1 MiB")
            meta = json.loads(raw.decode("utf-8"))
            is_v1 = isinstance(meta, dict) and isinstance(meta.get("points"), list) and bool(meta["points"])
            is_v2 = (isinstance(meta, dict) and meta.get("mode") == "erp-seg"
                     and isinstance(meta.get("grid_w"), int) and isinstance(meta.get("grid_h"), int))
            if not (is_v1 or is_v2):
                raise ChartError(f"{data_name} must hold a non-empty points list or an erp-seg grid")
            crops = crops_opt.split()
            if not crops:
                raise ChartError(":crops: must list one or more image files in the post's own folder")
            for cname in crops:
                if not VIEW_IMAGE.fullmatch(cname):
                    raise ChartError(f":crops: {cname!r} must be a PNG, JPEG or WebP image")
                _post_file(env, cname)
        except (ChartError, OSError, UnicodeDecodeError, json.JSONDecodeError) as err:
            logger.warning(f"pointcard: {err}", location=(env.docname, self.lineno))
            return result
        figure["classes"].append("seaorb-pointcard-figure")
        at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
        tmpl = pointcard_crops()
        for cname in crops:
            tmpl += nodes.image(uri=cname, alt=cname)
        figure.insert(at, chart_data(kind="pointcard", payload=json.dumps(meta, separators=(",", ":"))))
        figure.insert(at + 1, tmpl)
        return result


def _chart_script(app: Sphinx, pagename, templatename, context, doctree) -> None:
    # Only pages with a chart or a viewer load its script. Load splat3d before
    # scene3d so window.SeaOrbSplat is ready when a scene3d step uses :splat:.
    if doctree is None:
        return
    kinds = {n.get("kind", "chart") for n in doctree.findall(chart_data)}
    if any(True for _ in doctree.findall(splat_asset)):
        kinds.add("splat3d")
    for kind in sorted(kinds, key=lambda k: (0 if k == "splat3d" else 1, k)):
        app.add_js_file(f"seaorb-{kind}.js", loading_method="defer")


def setup(app: Sphinx) -> dict:
    app.add_node(chart_data, html=(_visit_chart_data, None), text=(_skip_node, None),
                 latex=(_skip_node, None))
    app.add_directive("chart", Chart)
    app.add_directive("view360", View360)
    app.add_directive("scene3d", Scene3D)
    app.add_directive("splat3d", Splat3D)
    app.add_directive("pointcard", PointCard)
    from densemap_directive import register_densemap
    register_densemap(app, chart_data)
    from densemap360_directive import register_densemap360
    register_densemap360(app, chart_data)
    app.add_node(view360_frame, html=(_visit_view360_frame, _depart_view360_frame),
                 text=(_skip_node, None), latex=(_skip_node, None))
    app.add_node(splat_asset, html=(_visit_splat_asset, _depart_splat_asset),
                 text=(_skip_node, None), latex=(_skip_node, None))
    app.add_node(pointcard_crops, html=(_visit_pointcard_crops, _depart_pointcard_crops),
                 text=(_skip_node, None), latex=(_skip_node, None))
    app.connect("html-page-context", _chart_script)
    app.add_node(details, html=(_visit_details, _depart_details), text=(_skip, _skip), latex=(_skip, _skip))
    app.add_node(details_summary, html=(_visit_summary, _depart_summary), text=(_skip, _skip),
                 latex=(_skip, _skip))
    app.add_directive("details", Details)
    # After ABlog's own config-inited handler, which sets matched_blog_posts.
    app.connect("config-inited", _config_inited, priority=600)
    app.add_transform(PostSummary)
    # ABlog reads each post's excerpt at doctree-read's default priority, 500.
    app.connect("doctree-read", _drop_page_summary, priority=600)
    app.add_transform(PostsInToctree)
    app.connect("env-get-outdated", _outdated)
    app.connect("html-page-context", _page_context)
    # After the theme's own handler, which adds the script (priority 500).
    app.connect("html-page-context", _drop_page_scripts, priority=900)
    app.connect("build-finished", _write_headers)
    # Raised whenever the nodes this extension leaves in a document change, so
    # an incremental build reads every post again (6: {densemap360} interactive
    # 360-degree pixel maps).
    return {"env_version": 6, "parallel_read_safe": True, "parallel_write_safe": True}
