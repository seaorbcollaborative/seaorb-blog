#!/bin/sh
# The site's build, as Cloudflare and CI run it: the checks, then Sphinx with
# every warning an error, then the headers file with the page scripts' hashes.
set -eu
cd "$(dirname "$0")/.."
python tools/check.py
rm -rf _build/html
python -m sphinx -b dirhtml -W --keep-going -q . _build/html
python tools/finish_build.py _build/html
