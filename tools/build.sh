#!/bin/sh
# The site's build, as Cloudflare and CI run it: the checks, then Sphinx with
# every warning an error. The build also writes _headers (theme/seaorb_blog.py).
set -eu
cd "$(dirname "$0")/.."
python tools/check.py
rm -rf _build/html
python -m sphinx -b dirhtml -W --keep-going -q . _build/html
