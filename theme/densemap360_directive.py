"""Drop-in Sphinx directive `{densemap360}` for the SeaOrb Blog (theme/seaorb_blog.py).

Follows SeaOrb Blog's security and progressive-enhancement conventions ({view360},
{splat3d}, {pointcard}, {densemap}):
  - The figure's main image is the static print / no-script fallback.
  - `:meta:` names a small schema-validated shared metadata JSON (<= 512 KiB)
    embedded inline so the frame strip renders immediately without a round-trip.
  - `:frames:` lists 1 to 16 equirectangular frame images inside an inert
    `<template class="seaorb-dm360-frames">` so Sphinx copies them and no-script
    readers never download them.
  - `:data:` lists 1 to 16 per-frame prediction JSON files (<= 2 MiB each) as
    Sphinx `download_reference` links inside an inert
    `<template class="seaorb-dm360-data">`, fetched lazily on demand from the
    same origin so `index.html` stays tiny (~30 KiB instead of several MiB).
  - `seaorb-densemap360.js` and `seaorb-densemap360.css` are added only on pages
    holding a `{densemap360}` directive.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

from docutils import nodes
from docutils.parsers.rst import directives
from sphinx import addnodes
from sphinx.application import Sphinx
from sphinx.directives.patches import Figure
from sphinx.util import logging
from sphinx.util.i18n import get_image_filename_for_language

logger = logging.getLogger(__name__)

SAFE_JSON = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.json")
SAFE_IMG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)")
META_BYTES_MAX = 512 * 1024
FRAME_JSON_MAX = 2 * 1024 * 1024


class dm360_frames(nodes.General, nodes.Element):
    """Inert <template> holding frame <img> nodes for seaorb-densemap360.js."""


class dm360_data(nodes.General, nodes.Element):
    """Inert <template> holding download_reference links to per-frame JSON files."""


def _visit_dm360_frames(self, node) -> None:
    self.body.append('<template class="seaorb-dm360-frames">')


def _depart_dm360_frames(self, node) -> None:
    self.body.append("</template>\n")


def _visit_dm360_data(self, node) -> None:
    self.body.append('<template class="seaorb-dm360-data">')


def _depart_dm360_data(self, node) -> None:
    self.body.append("</template>\n")


def _skip_node(self, node) -> None:
    raise nodes.SkipNode


def _post_file(env, name: str) -> Path:
    path = Path(env.doc2path(env.docname)).parent / name
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"{name} is not a file in the post's folder")
    return path


def _validate_meta(raw: bytes, n_frames: int) -> dict:
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as err:
        raise ValueError(f"meta is not valid JSON ({err})") from None
    if not isinstance(data, dict) or data.get("v") != 1:
        raise ValueError("only version 1 densemap360 meta JSON is supported")
    req = {
        "v", "mask_hw", "conf_hw", "grid_hw", "vgrid_hw",
        "liv_c", "liv_f", "sub_c", "sub_f",
        "attr_labels", "attr_pal", "clus_pal", "concepts", "frames",
    }
    missing = req - set(data)
    if missing:
        raise ValueError(f"meta missing keys: {sorted(missing)}")
    if not isinstance(data["frames"], list) or len(data["frames"]) != n_frames:
        raise ValueError(f"meta frames length ({len(data.get('frames', []))}) != :frames: ({n_frames})")
    return data


def _validate_frame_json(raw: bytes, name: str) -> None:
    if len(raw) > FRAME_JSON_MAX:
        raise ValueError(f"{name} exceeds {FRAME_JSON_MAX // 1048576} MiB")
    try:
        obj = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as err:
        raise ValueError(f"{name} is not valid JSON ({err})") from None
    if not isinstance(obj, dict) or obj.get("v") != 1:
        raise ValueError(f"{name}: only version 1 frame JSON is supported")
    req = {"liv_c_256", "liv_f_256", "sub_c_256", "sub_f_256", "liv_i", "liv_p", "sub_i", "sub_p", "attr", "vl", "vw", "rl", "rw", "ov"}
    missing = req - set(obj)
    if missing:
        raise ValueError(f"{name} missing keys: {sorted(missing)}")


def make_densemap360_directive(chart_data_node_cls):
    class DenseMap360(Figure):
        option_spec = {
            **Figure.option_spec,
            "meta": directives.unchanged_required,
            "frames": directives.unchanged_required,
            "data": directives.unchanged_required,
        }

        def run(self) -> list[nodes.Node]:
            env = self.state.document.settings.env
            meta_name = self.options.pop("meta", "").strip()
            frame_names = self.options.pop("frames", "").split()
            data_names = self.options.pop("data", "").split()
            result = super().run()
            figure = next((n for n in result if isinstance(n, nodes.figure)), None)
            if figure is None:
                return result
            try:
                if not SAFE_JSON.fullmatch(meta_name):
                    raise ValueError(":meta: must name a .json file in the post's own folder")
                if not frame_names or len(frame_names) > 16:
                    raise ValueError(":frames: must list 1 to 16 image files in the post's folder")
                if len(data_names) != len(frame_names):
                    raise ValueError(f":data: count ({len(data_names)}) must match :frames: ({len(frame_names)})")

                for fn in frame_names:
                    if not SAFE_IMG.fullmatch(fn):
                        raise ValueError(f":frames: {fn!r} must be a PNG, JPEG or WebP in the post's folder")
                    _post_file(env, fn)
                    loc = get_image_filename_for_language(fn, env)
                    if loc != fn and os.path.lexists(Path(env.doc2path(env.docname)).parent / loc):
                        raise ValueError(f"{fn}: language-specific copy ({loc}) is not supported")

                for dn in data_names:
                    if not SAFE_JSON.fullmatch(dn):
                        raise ValueError(f":data: {dn!r} must be a .json file in the post's folder")
                    dpath = _post_file(env, dn)
                    env.note_dependency(str(dpath))
                    _validate_frame_json(dpath.read_bytes(), dn)

                mpath = _post_file(env, meta_name)
                env.note_dependency(str(mpath))
                mraw = mpath.read_bytes()
                if len(mraw) > META_BYTES_MAX:
                    raise ValueError(f"{meta_name} exceeds {META_BYTES_MAX // 1024} KiB")
                meta_payload = _validate_meta(mraw, len(frame_names))
            except (ValueError, OSError) as err:
                logger.warning(f"densemap360: {err}", location=(env.docname, self.lineno))
                return result

            figure["classes"].append("seaorb-densemap360-figure")
            at = next((i for i, c in enumerate(figure.children) if isinstance(c, nodes.caption)), len(figure))

            ftpl = dm360_frames()
            for fn in frame_names:
                ftpl += nodes.image(uri=fn, alt="")

            dtpl = dm360_data()
            for dn in data_names:
                dtpl += addnodes.download_reference(dn, dn, reftarget=dn, refdoc=env.docname, refexplicit=True)

            meta_node = chart_data_node_cls(
                kind="densemap360",
                payload=json.dumps(meta_payload, separators=(",", ":")),
            )
            figure.insert(at, meta_node)
            figure.insert(at, dtpl)
            figure.insert(at, ftpl)
            return result

    return DenseMap360


def register_densemap360(app: Sphinx, chart_data_node_cls) -> None:
    app.add_node(
        dm360_frames,
        html=(_visit_dm360_frames, _depart_dm360_frames),
        text=(_skip_node, None),
        latex=(_skip_node, None),
    )
    app.add_node(
        dm360_data,
        html=(_visit_dm360_data, _depart_dm360_data),
        text=(_skip_node, None),
        latex=(_skip_node, None),
    )
    app.add_directive("densemap360", make_densemap360_directive(chart_data_node_cls))

    def _add_dm360_css(app: Sphinx, pagename, templatename, context, doctree) -> None:
        if doctree is None:
            return
        if any(n.get("kind") == "densemap360" for n in doctree.findall(chart_data_node_cls)):
            app.add_css_file("seaorb-densemap360.css")

    app.connect("html-page-context", _add_dm360_css)
