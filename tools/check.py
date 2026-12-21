#!/usr/bin/env python3
"""The blog's checks: what may go into this public repository.

    python tools/check.py                   check the working tree
    python tools/check.py --commits A..B    check each commit in a range, then B's tree

A push is publication, so the pre-push hook runs the second form on what is
about to be pushed, the Actions workflow runs it on every pull request, and
Cloudflare's build runs the first before it builds. It prints each problem
and exits 1 if there is any.

Standard library and PyYAML only. The patterns below are written so that this
file does not match them itself.
"""

from __future__ import annotations

import argparse
import re
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path, PurePosixPath

import yaml

ROOT = Path(__file__).resolve().parent.parent

MAX_BYTES = 5 * 1024 * 1024
MAX_WIDTH = 2400
SUMMARY_MAX = 300

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"}
# A CSV for {chart}, JSON for {scene3d}/{splat3d}/{pointcard}/{densemap}/{densemap360},
# and SOGS v1 .splatbin (<= 5 MiB) for {splat3d}/{scene3d}, each listed in SOURCES.md.
DATA_EXT = {".csv", ".json", ".splatbin"}
POST_EXT = IMAGE_EXT | DATA_EXT | {".md", ".bib"}
# The post authors copy; checked like a post, but its header names no real
# author or category.
TEMPLATE_DIR = "post-template"
SITE_EXT = {".md", ".yml", ".yaml", ".py", ".txt", ".in", ".html", ".css", ".js", ".svg", ".bib", ".sh"}
SITE_NAMES = {"Makefile", "LICENSE", "_headers", "CODEOWNERS", "pre-push", ".gitignore", ".gitattributes"}
TEXT_EXT = {".md", ".yml", ".yaml", ".py", ".txt", ".in", ".html", ".css", ".js", ".bib", ".sh", ".svg", ".csv", ".json"}

# Server code on the blog's host would receive SeaOrb's sign-in cookie.
SERVER_CODE = {"functions", "_worker.js", "_routes.json", "_redirects", "wrangler.toml", "wrangler.json", "wrangler.jsonc"}

FRONT_KEYS_REQUIRED = {"date", "author", "category", "summary"}
FRONT_KEYS_OPTIONAL = {"tags", "updated", "code", "data", "doi", "superseded_by"}
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
TAG = re.compile(r"^[a-z0-9]+(?:[ -][a-z0-9]+)*$")
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

NOREPLY = ("@users.noreply.github.com", "noreply@github.com", "noreply@anthropic.com")

# (what it is, pattern) for every text file.
TEXT_PATTERNS = [
    ("a private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE" r" KEY-----")),
    ("an AWS access key", re.compile(r"\bA[K]IA[0-9A-Z]{16}\b")),
    ("a GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})")),
    ("a SeaOrb app token", re.compile(r"\bsotk_[A-Za-z0-9_]{8,}")),
    ("a Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("an API key", re.compile(r"\b(?:sk|rk)-[A-Za-z0-9_-]{32,}")),
    ("a Google API key", re.compile(r"\bAI[z]a[0-9A-Za-z_-]{35}\b")),
    ("a home-directory or mount path", re.compile(r"(?<![\w.~-])/(?:home|Users|mnt|media|srv|root)/[\w.-]")),
    ("a private network address", re.compile(
        r"\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.\d{1,3}\.\d{1,3}\b")),
    ("a Tailscale host name", re.compile(r"\b[\w-]+\.ts\.net\b")),
    ("a private SeaOrb host", re.compile(r"\b(?:internal|sign)\.seaorb\.org\b")),
    ("a cookie read or write", re.compile(r"document\s*\.\s*cookie|set-c[o]okie", re.I)),
]
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
EMAIL_ALLOWED = NOREPLY + ("git@github.com",)

# Only in posts: no raw HTML that runs, no directives that pull in files or
# load scripts, no images from other sites.
POST_PATTERNS = [
    ("raw HTML that can run or load something", re.compile(
        r"<\s*/?\s*(?:script|iframe|object|embed|style|form|input|button|link|meta|base|svg|math|video|audio|source)\b", re.I)),
    ("an on...= event attribute", re.compile(r"<[^>]*\son[a-z]+\s*=", re.I)),
    ("a javascript: link", re.compile(r"javascript\s*:", re.I)),
    ("a directive that pulls in files or raw output", re.compile(
        r"^[ \t]*(?:`{3,}|:{3,})\s*\{(?:raw|eval-rst|include|literalinclude|csv-table|math)\}", re.M)),
    ("an reStructuredText raw block", re.compile(r"^\s*\.\.\s+(?:raw|include)::", re.M)),
    ("math (not supported yet: it would load MathJax from a CDN)", re.compile(r"\{math\}|\$\$")),
    ("an image from another site", re.compile(
        r"!\[[^\]]*\]\(\s*<?https?:|^[ \t]*(?:`{3,}|:{3,})\s*\{(?:figure|image|chart|view360|scene3d|splat3d|pointcard|densemap|densemap360)\}\s+https?:", re.M | re.I)),
]

SVG_NS = "{http://www.w3.org/2000/svg}"
XLINK_HREF = "{http://www.w3.org/1999/xlink}href"
SVG_BANNED = {"script", "foreignObject", "iframe", "embed", "object", "animate", "animateMotion",
              "animateTransform", "animateColor", "set", "handler", "listener", "audio", "video"}


class Problems(list):
    def add(self, where: str, what: str) -> None:
        self.append(f"{where}: {what}")


# -- Where files come from: the working tree or a git commit -------------------

class WorkingTree:
    def __init__(self, root: Path):
        self.root = root

    def paths(self) -> list[str]:
        out = git("ls-files", "-z", "--cached", "--others", "--exclude-standard", cwd=self.root)
        return sorted(p for p in out.decode().split("\0") if p and (self.root / p).is_file())

    def read(self, path: str) -> bytes:
        return (self.root / path).read_bytes()

    def is_link(self, path: str) -> bool:
        return (self.root / path).is_symlink()


class GitTree:
    def __init__(self, root: Path, rev: str):
        self.root, self.rev = root, rev
        self._modes = {}
        out = git("ls-tree", "-r", "-z", rev, cwd=root).decode()
        for entry in filter(None, out.split("\0")):
            meta, path = entry.split("\t", 1)
            self._modes[path] = meta.split()[0]

    def paths(self) -> list[str]:
        return sorted(self._modes)

    def read(self, path: str) -> bytes:
        return git("cat-file", "blob", f"{self.rev}:{path}", cwd=self.root)

    def is_link(self, path: str) -> bool:
        return self._modes.get(path) == "120000"


def git(*args: str, cwd: Path = ROOT) -> bytes:
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True).stdout


# -- One file -----------------------------------------------------------------

def check_file(path: str, data: bytes, is_link: bool, problems: Problems) -> None:
    p = PurePosixPath(path)
    ext = p.suffix.lower()
    in_posts = p.parts[0] in ("posts", TEMPLATE_DIR)

    if is_link:
        problems.add(path, "a symbolic link; links are not allowed")
        return
    if p.parts[0] in SERVER_CODE or p.name in SERVER_CODE:
        problems.add(path, "server code or host configuration; the blog serves static files only")
    if len(data) > MAX_BYTES:
        problems.add(path, f"{len(data) / 1048576:.1f} MiB; files may be at most 5 MiB")

    if in_posts:
        if ext not in POST_EXT and p.name != "SOURCES.md":
            problems.add(path, f"a {ext or 'extensionless'} file in posts/; only .md, .bib, images, a chart's .csv and a scene3d's .json may go there")
    elif p.parts[0] == ".github" or p.parts[0] == ".claude" or p.parts[0] == ".githooks":
        if ext not in {".md", ".yml", ".yaml"} and p.name not in SITE_NAMES:
            problems.add(path, f"a {ext or 'extensionless'} file where only .md and .yml files belong")
    elif ext not in SITE_EXT and p.name not in SITE_NAMES and ext not in IMAGE_EXT:
        problems.add(path, f"a {ext or 'extensionless'} file type the repository does not take")

    if ext in IMAGE_EXT:
        for what in image_problems(ext, data, check_width=in_posts):
            problems.add(path, what)
    if ext == ".splatbin" and (len(data) < 16 or data[:4] != b"SOGS"):
        problems.add(path, "named .splatbin but does not start with a SOGS header")

    if ext in TEXT_EXT or p.name in SITE_NAMES:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            problems.add(path, "not UTF-8 text")
            return
        for what in text_problems(text, svg=ext == ".svg"):
            problems.add(path, what)
        if in_posts and ext == ".md":
            for what, pattern in POST_PATTERNS:
                for m in pattern.finditer(text):
                    problems.add(f"{path}:{text.count(chr(10), 0, m.start()) + 1}", what)


def text_problems(text: str, svg: bool = False) -> list[str]:
    out = []
    for what, pattern in TEXT_PATTERNS:
        if svg and what == "a private network address":
            continue  # an SVG's path data is full of dotted numbers
        for m in pattern.finditer(text):
            out.append(f"line {text.count(chr(10), 0, m.start()) + 1}: {what}")
    for m in EMAIL.finditer(text):
        if not m.group(0).lower().endswith(EMAIL_ALLOWED):
            out.append(f"line {text.count(chr(10), 0, m.start()) + 1}: an email address")
    return out


# -- Images ---------------------------------------------------------------------

def image_problems(ext: str, data: bytes, check_width: bool) -> list[str]:
    try:
        if ext == ".svg":
            return svg_problems(data)
        if ext in (".jpg", ".jpeg"):
            width, meta = jpeg_info(data)
        elif ext == ".png":
            width, meta = png_info(data)
        elif ext == ".webp":
            width, meta = webp_info(data)
        else:
            width, meta = gif_info(data)
    except ValueError as exc:
        return [str(exc)]
    out = [f"carries {m}; run make images to strip it" for m in meta]
    if check_width and width > MAX_WIDTH:
        out.append(f"{width} px wide; images may be at most {MAX_WIDTH} px wide (make images resizes)")
    return out


def jpeg_info(data: bytes) -> tuple[int, list[str]]:
    if not data.startswith(b"\xff\xd8\xff"):
        raise ValueError("named .jpg but is not a JPEG")
    meta, width, i = [], 0, 2
    while i + 4 <= len(data):
        if data[i] != 0xFF:
            raise ValueError("a damaged JPEG")
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            i += 2
            continue
        if marker == 0xD9:
            break
        (length,) = struct.unpack(">H", data[i + 2:i + 4])
        body = data[i + 4:i + 2 + length]
        if marker == 0xE1 and body.startswith(b"Exif"):
            meta.append("EXIF metadata")
        elif marker == 0xE1 and b"ns.adobe.com/xap" in body[:64]:
            meta.append("XMP metadata")
        elif marker == 0xED:
            meta.append("IPTC metadata")
        elif marker == 0xFE:
            meta.append("a comment")
        elif marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            (width,) = struct.unpack(">H", body[3:5])
        if marker == 0xDA:
            break
        i += 2 + length
    return width, meta


def png_info(data: bytes) -> tuple[int, list[str]]:
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("named .png but is not a PNG")
    meta, width, i = [], 0, 8
    while i + 8 <= len(data):
        length, kind = struct.unpack(">I4s", data[i:i + 8])
        if kind == b"IHDR":
            (width,) = struct.unpack(">I", data[i + 8:i + 12])
        elif kind in (b"tEXt", b"iTXt", b"zTXt"):
            meta.append("text metadata")
        elif kind == b"eXIf":
            meta.append("EXIF metadata")
        elif kind == b"IEND":
            break
        i += 12 + length
    return width, sorted(set(meta))


def webp_info(data: bytes) -> tuple[int, list[str]]:
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        raise ValueError("named .webp but is not a WebP")
    meta, width, i = [], 0, 12
    while i + 8 <= len(data):
        kind, length = data[i:i + 4], struct.unpack("<I", data[i + 4:i + 8])[0]
        body = data[i + 8:i + 8 + length]
        if kind == b"VP8X":
            width = 1 + int.from_bytes(body[4:7], "little")
        elif kind == b"VP8 " and not width:
            width = struct.unpack("<H", body[6:8])[0] & 0x3FFF
        elif kind == b"VP8L" and not width:
            width = 1 + (int.from_bytes(body[1:5], "little") & 0x3FFF)
        elif kind == b"EXIF":
            meta.append("EXIF metadata")
        elif kind == b"XMP ":
            meta.append("XMP metadata")
        i += 8 + length + (length & 1)
    return width, meta


def gif_info(data: bytes) -> tuple[int, list[str]]:
    if data[:6] not in (b"GIF87a", b"GIF89a"):
        raise ValueError("named .gif but is not a GIF")
    meta = ["XMP metadata"] if b"XMP DataXMP" in data else []
    return struct.unpack("<H", data[6:8])[0], meta


def svg_problems(data: bytes) -> list[str]:
    head = data[:4096].lower()
    if b"<!doctype" in head or b"<!entity" in data.lower():
        return ["an SVG with a DOCTYPE or entities"]
    try:
        root = ET.fromstring(data)
    except ET.ParseError as exc:
        return [f"an SVG that does not parse ({exc})"]
    if root.tag != SVG_NS + "svg":
        return ["not an SVG drawing"]
    out = set()
    for el in root.iter():
        name = el.tag.split("}")[-1]
        if name in SVG_BANNED:
            out.add(f"an SVG with <{name}>; only plain drawings may go in")
        for attr, value in el.attrib.items():
            local = attr.split("}")[-1]
            if local.lower().startswith("on"):
                out.add(f"an SVG with an {local} attribute")
            if (attr == XLINK_HREF or local == "href") and not value.strip().startswith("#"):
                out.add("an SVG linking outside itself")
            if "url(" in value.replace(" ", "") and not re.fullmatch(r".*url\(\s*#[\w-]+\s*\).*", value, re.S):
                out.add("an SVG loading an outside resource")
        if name == "style" and el.text and ("@import" in el.text or re.search(r"url\(\s*[^#\s)]", el.text)):
            out.add("an SVG style loading an outside resource")
    return sorted(out)


# -- Posts --------------------------------------------------------------------

FRONT = re.compile(r"\A---\n(.*?)\n---\n", re.S)
IMAGE_REF = re.compile(r"!\[([^\]]*)\]\(\s*<?([^)\s>]+)")
DIRECTIVE_REF = re.compile(r"^([ \t]*)(`{3,}|:{3,})\s*\{(figure|image|chart|view360|scene3d|splat3d|pointcard|densemap|densemap360)\}\s+(\S+)\s*$", re.M)


def load_yaml(source, path: str, problems: Problems):
    # categories.yml and authors.yml start missing: the first post that
    # needs one adds it.
    if path not in source.paths():
        return None
    try:
        return yaml.safe_load(source.read(path).decode("utf-8"))
    except (KeyError, FileNotFoundError, subprocess.CalledProcessError):
        problems.add(path, "missing")
    except yaml.YAMLError as exc:
        problems.add(path, f"not valid YAML ({exc})")
    return None


def check_posts(source, problems: Problems) -> None:
    paths = source.paths()
    categories = {str(c["name"]) for c in (load_yaml(source, "categories.yml", problems) or [])}
    authors = set(load_yaml(source, "authors.yml", problems) or {})

    folders: dict[str, list[str]] = {}
    for path in paths:
        parts = PurePosixPath(path).parts
        if parts[0] == TEMPLATE_DIR:
            if len(parts) != 2:
                problems.add(path, f"no subfolders in {TEMPLATE_DIR}/")
                continue
            folders.setdefault(TEMPLATE_DIR, []).append(path)
            continue
        if parts[0] != "posts":
            continue
        if len(parts) == 2:
            problems.add(path, "a file directly in posts/; posts are folders posts/<year>/<slug>/")
            continue
        year = parts[1]
        if not re.fullmatch(r"\d{4}", year) or len(parts) != 4:
            problems.add(path, "not in a post folder posts/<year>/<slug>/ (no subfolders)")
            continue
        if not SLUG.match(parts[2]):
            problems.add(path, "a post folder's name must be lowercase words joined by hyphens")
        folders.setdefault(f"posts/{year}/{parts[2]}", []).append(path)

    slugs: dict[str, str] = {}
    for folder, files in sorted(folders.items()):
        template = folder == TEMPLATE_DIR
        index = f"{folder}/index.md"
        if index not in files:
            problems.add(folder, "a post folder needs index.md")
            continue
        slug = folder.rsplit("/", 1)[-1]
        if slug in slugs and not template:
            problems.add(folder, f"the same name as {slugs[slug]}; each post needs its own")
        slugs[slug] = folder
        text = source.read(index).decode("utf-8", "replace")
        check_header(index, text, folder, categories, authors, template, problems)
        check_images(folder, files, text, source, problems)


def check_header(index, text, folder, categories, authors, template, problems) -> None:
    m = FRONT.match(text)
    if not m:
        problems.add(index, "needs a header between --- lines at the top")
        return
    try:
        head = yaml.safe_load(m.group(1)) or {}
    except yaml.YAMLError as exc:
        problems.add(index, f"the header is not valid YAML ({exc})")
        return
    if not isinstance(head, dict):
        problems.add(index, "the header must be key: value lines")
        return
    for key in sorted(FRONT_KEYS_REQUIRED - set(head)):
        problems.add(index, f"the header needs {key}")
    for key in sorted(set(head) - FRONT_KEYS_REQUIRED - FRONT_KEYS_OPTIONAL):
        problems.add(index, f"the header has an unknown field {key!r}")

    when = head.get("date")
    if when is not None and not template:
        if not isinstance(when, date) and not ISO_DATE.match(str(when)):
            problems.add(index, f"date {when!r} is not a date written YYYY-MM-DD")
        elif str(when)[:4] != folder.split("/")[1]:
            problems.add(index, f"date {when} is not in the folder's year")
    if head.get("updated") is not None and not ISO_DATE.match(str(head["updated"])):
        problems.add(index, "updated must be YYYY-MM-DD")
    if "category" in head and not template and str(head["category"]) not in categories:
        problems.add(index, f"category {head['category']!r} is not in categories.yml (one category, spelled as there)")
    if "author" in head and not template:
        for handle in (a.strip() for a in str(head["author"]).split(",")):
            if handle not in authors:
                problems.add(index, f"author {handle!r} is not in authors.yml")
    summary = head.get("summary")
    if summary is not None:
        summary = str(summary)
        if "\n" in summary.strip() or len(summary) > SUMMARY_MAX or len(summary) < 20:
            problems.add(index, f"summary must be one line of 20 to {SUMMARY_MAX} characters")
    tags = head.get("tags")
    if tags is not None:
        items = tags if isinstance(tags, list) else str(tags).split(",")
        for tag in (str(t).strip() for t in items):
            if not TAG.match(tag):
                problems.add(index, f"tag {tag!r}: tags are lowercase words")
    for key in ("code", "data"):
        if head.get(key) and not str(head[key]).startswith("https://"):
            problems.add(index, f"{key} must be an https:// link")
    if head.get("doi") and not re.fullmatch(r"10\.\d{4,9}/\S+", str(head["doi"])):
        problems.add(index, "doi must look like 10.5281/zenodo.1234567")

    body = text[m.end():]
    titles = re.findall(r"^# \S", body, re.M)
    if len(titles) != 1:
        problems.add(index, "a post has exactly one # title")


def check_images(folder, files, text, source, problems) -> None:
    images = {PurePosixPath(f).name for f in files if PurePosixPath(f).suffix.lower() in IMAGE_EXT}
    data_files = {PurePosixPath(f).name for f in files if PurePosixPath(f).suffix.lower() in DATA_EXT}
    used, used_data = set(), set()
    for alt, target in IMAGE_REF.findall(text):
        used.add(target)
        if not alt.strip():
            problems.add(f"{folder}/index.md", f"image {target} needs alt text")
    lines = text.splitlines()
    for m in DIRECTIVE_REF.finditer(text):
        target = m.group(4)
        used.add(target)
        start = text.count("\n", 0, m.start()) + 1
        options = []
        for line in lines[start:start + 20]:
            if not line.strip().startswith(":"):
                break
            options.append(line.strip())
        if not any(o.startswith(":alt:") and len(o) > 6 for o in options):
            problems.add(f"{folder}/index.md", f"figure {target} needs :alt: text")
        if m.group(3) == "chart":
            data = [o.split(None, 1)[1] for o in options if o.startswith(":data:") and len(o.split()) == 2]
            if not data:
                problems.add(f"{folder}/index.md", f"chart {target} needs :data: naming a CSV in the post's folder")
            used_data.update(data)
        if m.group(3) == "scene3d":
            data = [o.split(None, 1)[1] for o in options if o.startswith(":data:") and len(o.split()) == 2]
            if not data or not all(d.endswith(".json") for d in data):
                problems.add(f"{folder}/index.md", f"scene3d {target} needs :data: naming a .json file in the post's folder")
            used_data.update(data)
            splat = [o.split(None, 1)[1] for o in options if o.startswith(":splat:") and len(o.split()) == 2]
            if splat and not all(s.endswith(".splatbin") for s in splat):
                problems.add(f"{folder}/index.md", f"scene3d {target}: :splat: must name a .splatbin file")
            used_data.update(splat)
        if m.group(3) == "splat3d":
            data = [o.split(None, 1)[1] for o in options if o.startswith(":data:") and len(o.split()) == 2]
            splat = [o.split(None, 1)[1] for o in options if o.startswith(":splat:") and len(o.split()) == 2]
            if not data or not all(d.endswith(".json") for d in data):
                problems.add(f"{folder}/index.md", f"splat3d {target} needs :data: naming a .json file")
            if not splat or not all(s.endswith(".splatbin") for s in splat):
                problems.add(f"{folder}/index.md", f"splat3d {target} needs :splat: naming a .splatbin file")
            used_data.update(data)
            used_data.update(splat)
        if m.group(3) == "pointcard":
            data = [o.split(None, 1)[1] for o in options if o.startswith(":data:") and len(o.split()) == 2]
            crops = [c for o in options if o.startswith(":crops:") for c in o.split()[1:]]
            if not data or not all(d.endswith(".json") for d in data):
                problems.add(f"{folder}/index.md", f"pointcard {target} needs :data: naming a .json file")
            if not crops:
                problems.add(f"{folder}/index.md", f"pointcard {target} needs :crops: listing crop images")
            used_data.update(data)
            used.update(crops)
        if m.group(3) == "view360":
            erp = [o.split(None, 1)[1] for o in options if o.startswith(":erp:") and len(o.split()) == 2]
            if not erp:
                problems.add(f"{folder}/index.md", f"view360 {target} needs :erp: naming the 360 frame in the post's folder")
            used.update(erp)
        if m.group(3) == "densemap":
            dm_data = [o.split(None, 1)[1] for o in options if o.startswith(":data:") and len(o.split()) == 2]
            if not dm_data or not all(d.endswith(".json") for d in dm_data):
                problems.add(f"{folder}/index.md", f"densemap {target} needs :data: naming a .json file in the post's folder")
            used_data.update(dm_data)
            dm_fr = [f for o in options if o.startswith(":frames:") for f in o.split()[1:]]
            if not dm_fr:
                problems.add(f"{folder}/index.md", f"densemap {target} needs :frames: listing images in the post's folder")
            used.update(dm_fr)
        if m.group(3) == "densemap360":
            dm_meta = [o.split(None, 1)[1] for o in options if o.startswith(":meta:") and len(o.split()) == 2]
            dm_data = [d for o in options if o.startswith(":data:") for d in o.split()[1:]]
            dm_fr = [f for o in options if o.startswith(":frames:") for f in o.split()[1:]]
            if not dm_meta or not all(d.endswith(".json") for d in dm_meta):
                problems.add(f"{folder}/index.md", f"densemap360 {target} needs :meta: naming a .json file in the post's folder")
            if not dm_data or not all(d.endswith(".json") for d in dm_data):
                problems.add(f"{folder}/index.md", f"densemap360 {target} needs :data: listing per-frame .json files")
            if not dm_fr or len(dm_fr) != len(dm_data):
                problems.add(f"{folder}/index.md", f"densemap360 {target} needs :frames: matching :data: count")
            used_data.update(dm_meta)
            used_data.update(dm_data)
            used.update(dm_fr)
    for target in sorted(used):
        if "/" in target or target not in images:
            problems.add(f"{folder}/index.md", f"image {target} must be a file in the post's own folder")
    for target in sorted(used_data):
        if "/" in target or target not in data_files:
            problems.add(f"{folder}/index.md", f"data file {target} must be a file in the post's own folder")
    for name in sorted((images - used) | (data_files - used_data)):
        problems.add(f"{folder}/{name}", "not used by the post; remove it")
    if images or data_files:
        sources_path = f"{folder}/SOURCES.md"
        if sources_path not in files:
            problems.add(folder, "needs SOURCES.md listing each image's and data file's source and licence")
        else:
            listed = source.read(sources_path).decode("utf-8", "replace")
            for name in sorted(images | data_files):
                if name not in listed:
                    problems.add(sources_path, f"does not list {name}")


# -- Commits ------------------------------------------------------------------

def check_commits(spec: list[str], problems: Problems) -> str:
    """Check every commit rev-list gives for spec; return the tip to check whole."""
    revs = git("rev-list", "--reverse", *spec).decode().split()
    for rev in revs:
        short = rev[:10]
        emails = git("show", "-s", "--format=%ae%n%ce", rev).decode().split()
        for email in emails:
            if not email.lower().endswith(NOREPLY):
                problems.add(f"commit {short}", "an author or committer email that is not a GitHub noreply address "
                             "(commits are public: set user.email to your ID+login@users.noreply.github.com)")
                break
        out = git("diff-tree", "-r", "--no-commit-id", "--root", "-z", "--diff-filter=AMRCT",
                  "--name-only", rev).decode()
        modes = GitTree(ROOT, rev)
        for path in filter(None, out.split("\0")):
            check_file(path, modes.read(path), modes.is_link(path), problems)
    tips = [s.split("..")[-1] for s in spec if not s.startswith("-")]
    return tips[0] if tips else "HEAD"


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--commits", help="a revision range, as git rev-list takes it, e.g. origin/main..HEAD")
    args = parser.parse_args(argv)

    problems = Problems()
    if args.commits:
        tip = check_commits(args.commits.split(), problems)
        source = GitTree(ROOT, tip)
    else:
        source = WorkingTree(ROOT)
    for path in source.paths():
        check_file(path, source.read(path), source.is_link(path), problems)
    check_posts(source, problems)

    seen = set()
    for line in problems:
        if line not in seen:
            seen.add(line)
            print(line)
    if problems:
        print(f"\n{len(seen)} problem(s). Nothing may be pushed or merged until they are fixed.", file=sys.stderr)
        return 1
    print("checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
