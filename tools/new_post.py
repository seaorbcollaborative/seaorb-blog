#!/usr/bin/env python3
"""Start a post: copy posts/_template/ to posts/<year>/<slug>/.

    python tools/new_post.py my-post-name

Run it only once the post's content is cleared: anything pushed is public.
"""

import re
import shutil
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main(argv):
    if len(argv) != 1 or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", argv[0]):
        print("usage: new_post.py lowercase-words-with-hyphens", file=sys.stderr)
        return 2
    today = date.today()
    dest = ROOT / "posts" / str(today.year) / argv[0]
    if dest.exists():
        print(f"{dest.relative_to(ROOT)} already exists", file=sys.stderr)
        return 1
    shutil.copytree(ROOT / "posts" / "_template", dest)
    index = dest / "index.md"
    text = index.read_text(encoding="utf-8")
    text = re.sub(r"^date: .*$", f"date: {today.isoformat()}", text, count=1, flags=re.M)
    text = re.sub(r"^- \d{4}-\d{2}-\d{2}: first published\.$", f"- {today.isoformat()}: first published.", text, flags=re.M)
    index.write_text(text, encoding="utf-8")
    print(f"Started {dest.relative_to(ROOT)}/. Replace the template's text, figure, refs.bib and SOURCES.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
