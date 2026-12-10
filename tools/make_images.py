#!/usr/bin/env python3
"""Prepare images for a post: strip metadata, resize, convert.

    python tools/make_images.py --out posts/2026/my-post DRAFT/photo.jpg DRAFT/plot.png ...

Photos (JPEG, WebP, TIFF, HEIC if Pillow reads it) become WebP at most 2400 px
wide. PNGs stay PNG (plots and diagrams keep their sharp edges), resized the
same way. Every output is written without EXIF, XMP or text metadata; the
camera's rotation is applied first. SVGs are copied as they are, and
tools/check.py checks them. Output names are lowercase with hyphens.
Originals stay where they are, outside the repository.
"""

import argparse
import re
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageOps

MAX_WIDTH = 2400


def clean_name(path: Path, suffix: str) -> str:
    stem = re.sub(r"[^a-z0-9]+", "-", path.stem.lower()).strip("-") or "image"
    return stem + suffix


def convert(src: Path, out_dir: Path) -> Path:
    if src.suffix.lower() == ".svg":
        dest = out_dir / clean_name(src, ".svg")
        shutil.copyfile(src, dest)
        return dest
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        if im.width > MAX_WIDTH:
            im = im.resize((MAX_WIDTH, round(im.height * MAX_WIDTH / im.width)), Image.LANCZOS)
        if src.suffix.lower() == ".png":
            dest = out_dir / clean_name(src, ".png")
            clean = im.copy()
            # Keep only the transparency; drop text, EXIF, XMP and the rest.
            clean.info = {k: v for k, v in im.info.items() if k == "transparency"}
            clean.save(dest, "PNG", optimize=True)
        else:
            dest = out_dir / clean_name(src, ".webp")
            im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
            im.info = {}
            im.save(dest, "WEBP", quality=82, method=6)
    return dest


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", required=True, type=Path, help="the post's folder")
    parser.add_argument("images", nargs="+", type=Path)
    args = parser.parse_args(argv)
    args.out.mkdir(parents=True, exist_ok=True)
    for src in args.images:
        dest = convert(src, args.out)
        print(f"{dest}  {dest.stat().st_size / 1024:.0f} KiB")
    print("Now list each image in the post's SOURCES.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
