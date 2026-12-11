"""Sphinx configuration for the SeaOrb Blog.

The site is built from this folder: posts in posts/<year>/<slug>/index.md,
the categories in categories.yml, the authors in authors.yml, and the theme in
theme/. `make preview` builds it with live reload; tools/build.sh is the build
Cloudflare and CI run.

Set SEAORB_BLOG_TEMPLATE=1 to include post-template/ as a post, so the
template can be previewed. The published site never includes it.
"""

import os
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "theme"))

SHOW_TEMPLATE = os.environ.get("SEAORB_BLOG_TEMPLATE") == "1"
REPOSITORY = "https://github.com/seaorbcollaborative/seaorb-blog"

# -- Project -----------------------------------------------------------------

project = "SeaOrb Blog"
author = "SeaOrb"
copyright = "SeaOrb"
language = "en"

extensions = [
    "myst_parser",
    "ablog",
    "seaorb_blog",  # theme/seaorb_blog.py: summaries, categories, authors
]

root_doc = "index"
exclude_patterns = [
    "_build",
    ".venv",
    ".git",
    ".github",
    ".claude",
    ".githooks",
    "tools",
    "theme",
    "README.md",
    "CONTRIBUTING.md",
    "CLAUDE.md",
    "AGENTS.md",
    "LICENSE*",
    "**/SOURCES.md",
]
if not SHOW_TEMPLATE:
    exclude_patterns.append("post-template")

source_suffix = {".md": "markdown"}
numfig = True
numfig_format = {"figure": "Figure %s", "table": "Table %s", "code-block": "Listing %s"}

# Citations, from each post's own .bib file, if any post has one.
_bibfiles = sorted(
    p.relative_to(ROOT).as_posix()
    for p in [*ROOT.glob("posts/**/*.bib"), *(ROOT.glob("post-template/*.bib") if SHOW_TEMPLATE else [])]
)
if _bibfiles:
    extensions.append("sphinxcontrib.bibtex")
    bibtex_bibfiles = _bibfiles
    bibtex_default_style = "plain"
    bibtex_reference_style = "author_year"

# -- MyST --------------------------------------------------------------------

# No math yet: Sphinx would load MathJax from a CDN, which the site's
# Content-Security-Policy refuses. A local copy comes with the first post
# that needs it.
myst_enable_extensions = ["colon_fence", "deflist", "attrs_inline", "attrs_block"]
myst_heading_anchors = 3

# -- ABlog -------------------------------------------------------------------

blog_title = "SeaOrb Blog"
blog_baseurl = "https://blog.seaorb.org/"
blog_path = "archive"
blog_post_pattern = ["posts/[0-9][0-9][0-9][0-9]/*/index.md"]
if SHOW_TEMPLATE:
    blog_post_pattern.append("post-template/index.md")
post_date_format = "%d %B %Y"
post_date_format_short = "%d %b %Y"
post_auto_excerpt = 1
post_auto_image = 0
blog_feed_fulltext = False
blog_feed_length = 20
blog_feed_archives = False
fontawesome_included = True
# blog_authors is filled from authors.yml by seaorb_blog.

# -- HTML --------------------------------------------------------------------

html_theme = "pydata_sphinx_theme"
html_title = "SeaOrb Blog"
html_baseurl = "https://blog.seaorb.org/"
html_static_path = ["theme/static"]
templates_path = ["theme/templates"]
html_css_files = [
    # The same fonts, from the same address, as www.seaorb.org.
    "https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700;800"
    "&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..500"
    "&family=Roboto:wght@300;400;500;700&display=swap",
    "seaorb.css",
]
html_favicon = None
html_copy_source = False
html_show_sourcelink = False
html_show_sphinx = False
html_permalinks_icon = "#"

# The look follows www.seaorb.org's design (theme/static/seaorb.css says
# how): www's menu across the top, light only, no theme switcher. The feed
# and the source are in the footer.
html_theme_options = {
    "logo": {
        "image_light": "_static/seaorb-logo.svg",
        "image_dark": "_static/seaorb-logo.svg",
        "alt_text": "Sea Orb home",
        "link": "https://www.seaorb.org/",
    },
    "navbar_align": "right",
    "navbar_start": ["navbar-logo"],
    "navbar_center": ["seaorb/navbar-links.html"],
    "navbar_end": [],
    "navbar_persistent": [],
    "icon_links": [],
    "article_header_start": ["seaorb/post-header.html"],
    "article_header_end": [],
    "article_footer_items": ["seaorb/post-footer.html"],
    "secondary_sidebar_items": ["page-toc"],
    "show_prev_next": False,
    "show_toc_level": 2,
    "footer_start": ["seaorb/footer.html"],
    "footer_center": [],
    "footer_end": [],
    "search_bar_text": "Search posts",
    "pygments_light_style": "friendly",
    "pygments_dark_style": "friendly",
}

# The left sidebar lists posts by category; it stays out until
# categories.yml names one.
_categories = yaml.safe_load((ROOT / "categories.yml").read_text(encoding="utf-8")) or []
html_sidebars = {
    "**": ["seaorb/sidebar.html"] if _categories else [],
}

html_context = {
    "repository": REPOSITORY,
    "default_mode": "light",
}
