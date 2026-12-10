#!/usr/bin/env python3
"""Finish a build: write _build/html/_headers with the Content-Security-Policy.

Sphinx and the theme put a few small scripts inline in each page. The policy
allows exactly those, by their SHA-256 hashes, and nothing else inline. The
headers file in the repository root is the template; {SCRIPT_HASHES} in it is
replaced. Also refuses a built site holding server code or a cookie write.
"""

import base64
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INLINE_SCRIPT = re.compile(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", re.S | re.I)


def main(out: Path) -> int:
    hashes = set()
    for page in out.rglob("*.html"):
        for body in INLINE_SCRIPT.findall(page.read_text(encoding="utf-8")):
            digest = hashlib.sha256(body.encode("utf-8")).digest()
            hashes.add("'sha256-" + base64.b64encode(digest).decode() + "'")
    for bad in ("functions", "_worker.js", "_routes.json"):
        if (out / bad).exists():
            print(f"refusing: the built site holds {bad}", file=sys.stderr)
            return 1
    for page in list(out.rglob("*.js")) + list(out.rglob("*.html")):
        text = page.read_text(encoding="utf-8", errors="replace")
        if re.search(r"document\s*\.\s*cookie", text):
            print(f"refusing: {page.relative_to(out)} reads or writes cookies", file=sys.stderr)
            return 1
    template = (ROOT / "_headers").read_text(encoding="utf-8")
    (out / "_headers").write_text(template.replace("{SCRIPT_HASHES}", " ".join(sorted(hashes))), encoding="utf-8")
    print(f"_headers written, {len(hashes)} inline script hash(es)")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1] if len(sys.argv) > 1 else "_build/html")))
