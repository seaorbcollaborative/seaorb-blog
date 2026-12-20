"""Drop-in Sphinx directive `{densemap}` for the SeaOrb Blog (theme/seaorb_blog.py).

Follows the exact security and progressive-enhancement pattern of `{view360}`
and `{chart}`:
  - The figure's main image is the static print / no-script fallback.
  - `:data:` names a schema-validated JSON file in the post's own folder
    (<= 4 MiB), embedded in a hidden `data-densemap` attribute so the script
    fetches nothing from any server.
  - `:frames:` lists the bare frame images in the post's own folder, placed
    inside an inert `<template class="seaorb-densemap-frames">` so Sphinx
    copies them and no-script readers never download them.
  - `seaorb-densemap.js` and `seaorb-densemap.css` are added only on pages
    holding a `{densemap}` directive.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

from docutils import nodes
from docutils.parsers.rst import directives
from sphinx.application import Sphinx
from sphinx.directives.patches import Figure
from sphinx.util import logging
from sphinx.util.i18n import get_image_filename_for_language

logger = logging.getLogger(__name__)

DENSEMAP_JSON = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.json")
DENSEMAP_IMG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)")
DENSEMAP_BYTES_MAX = 4 * 1024 * 1024


class densemap_frames(nodes.General, nodes.Element):
    """Inert <template> holding frame <img> nodes for seaorb-densemap.js."""


def _visit_densemap_frames(self, node) -> None:
    self.body.append('<template class="seaorb-densemap-frames">')


def _depart_densemap_frames(self, node) -> None:
    self.body.append("</template>\n")


def _skip_node(self, node) -> None:
    raise nodes.SkipNode


def _post_file(env, name: str) -> Path:
    path = Path(env.doc2path(env.docname)).parent / name
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"{name} is not a file in the post's folder")
    return path


def _validate_densemap(raw: bytes, n_frames: int) -> dict:
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as err:
        raise ValueError(f"not valid JSON ({err})") from None
    if not isinstance(data, dict) or data.get("v") != 1:
        raise ValueError("only version 1 densemap JSON is supported")
    req = {
        "v", "grid", "vgrid", "models", "sf_names", "sp_names",
        "anat_names", "anat_pal", "sf_pal", "clus_pal", "inst_pal",
        "vis_names", "concepts", "frames",
    }
    missing = req - set(data)
    if missing:
        raise ValueError(f"missing keys: {sorted(missing)}")
    if not isinstance(data["frames"], list) or len(data["frames"]) != n_frames:
        raise ValueError(f"frames length ({len(data.get('frames', []))}) does not match :frames: ({n_frames})")
    if not (16 <= int(data["grid"]) <= 64 and 16 <= int(data["vgrid"]) <= 64):
        raise ValueError("grid and vgrid must be between 16 and 64")
    return data


def make_densemap_directive(chart_data_node_cls):
    class DenseMap(Figure):
        option_spec = {
            **Figure.option_spec,
            "data": directives.unchanged_required,
            "frames": directives.unchanged_required,
        }

        def run(self) -> list[nodes.Node]:
            env = self.state.document.settings.env
            data_name = self.options.pop("data", "").strip()
            frame_names = self.options.pop("frames", "").split()
            result = super().run()
            figure = next((n for n in result if isinstance(n, nodes.figure)), None)
            if figure is None:
                return result
            try:
                if not DENSEMAP_JSON.fullmatch(data_name):
                    raise ValueError(":data: must name a .json file in the post's own folder")
                if not frame_names or len(frame_names) > 16:
                    raise ValueError(":frames: must list 1 to 16 image files in the post's own folder")
                for fn in frame_names:
                    if not DENSEMAP_IMG.fullmatch(fn):
                        raise ValueError(f":frames: {fn!r} must be a PNG, JPEG or WebP in the post's folder")
                    _post_file(env, fn)
                    loc = get_image_filename_for_language(fn, env)
                    if loc != fn and os.path.lexists(Path(env.doc2path(env.docname)).parent / loc):
                        raise ValueError(f"{fn}: language-specific copy ({loc}) is not supported")
                path = _post_file(env, data_name)
                env.note_dependency(str(path))
                raw = path.read_bytes()
                if len(raw) > DENSEMAP_BYTES_MAX:
                    raise ValueError(f"{data_name} exceeds {DENSEMAP_BYTES_MAX // 1048576} MiB")
                payload = _validate_densemap(raw, len(frame_names))
            except (ValueError, OSError) as err:
                logger.warning(f"densemap: {err}", location=(env.docname, self.lineno))
                return result

            figure["classes"].append("seaorb-densemap-figure")
            at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))
            tpl = densemap_frames()
            for fn in frame_names:
                tpl += nodes.image(uri=fn, alt="")
            data_node = chart_data_node_cls(kind="densemap", payload=json.dumps(payload, separators=(",", ":")))
            figure.insert(at, data_node)
            figure.insert(at, tpl)
            return result

    return DenseMap


def register_densemap(app: Sphinx, chart_data_node_cls) -> None:
    app.add_node(
        densemap_frames,
        html=(_visit_densemap_frames, _depart_densemap_frames),
        text=(_skip_node, None),
        latex=(_skip_node, None),
    )
    app.add_directive("densemap", make_densemap_directive(chart_data_node_cls))

    def _add_densemap_css(app: Sphinx, pagename, templatename, context, doctree) -> None:
        if doctree is None:
            return
        if any(n.get("kind") == "densemap" for n in doctree.findall(chart_data_node_cls)):
            app.add_css_file("seaorb-densemap.css")

    app.connect("html-page-context", _add_densemap_css)
