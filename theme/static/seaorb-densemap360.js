/* SeaOrb Blog: turns each {densemap360} (densemap360_directive.py) into an
   interactive 360-degree 66-head ecological segmentation & semantic explorer.

   Features:
   - Dual projection toggle: 2:1 Equirectangular Panorama (ERP) <-> Interactive
     360-degree Rectilinear Camera (drag to pan/tilt, zoom FOV, clickable FOV
     minimap, live ray hover/pin inspection).
   - 10 aligned dense layers from a single ocean-mind 5 ViT-L (66-head) pass:
     Living (coarse / fine), Substrate (coarse / fine), Calibrated confidence,
     Ecological attributes (Ray surface, Living kind, Substrate material,
     Visibility), Semantic color, live client-side Region clusters,
     Similarity map, and Concept search + click-to-highlight descriptions.
   - Lazy same-origin per-frame JSON fetching via Sphinx download_reference
     links inside <template class="seaorb-dm360-data">, keeping page HTML tiny.
   - Zero outside libraries, zero cookies, zero external requests, textContent
     only, accessible <button> legend chips and keyboard-navigable controls. */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var INV_2PI = 1 / (2 * Math.PI);
  var INV_PI = 1 / Math.PI;

  var HABITAT_LAYERS = [
    ["liv_f", "Living (fine)"],
    ["liv_c", "Living (coarse)"],
    ["sub_f", "Substrate (fine)"],
    ["sub_c", "Substrate (coarse)"],
    ["conf", "Confidence"]
  ];
  var SEM_LAYERS = [
    ["attr", "Attributes"],
    ["semrgb", "Semantic color"],
    ["rclus", "Region clusters"],
    ["sim", "Similarity map"],
    ["ov", "Concept search"]
  ];
  var ATTR_MODES = [
    ["ray_surface", "Ray surface"],
    ["living_kind", "Living kind"],
    ["substrate_material", "Material"],
    ["substrate_visibility", "Visibility"]
  ];

  // Perceptual confidence LUT (purple -> crimson -> amber -> emerald)
  var CONF_LUT = (function () {
    var stops = [
      [0.00, 46, 22, 86],
      [0.32, 198, 56, 84],
      [0.64, 236, 176, 54],
      [0.86, 62, 214, 152],
      [1.00, 126, 248, 212]
    ];
    var lut = new Uint8Array(256 * 3);
    for (var i = 0; i < 256; i++) {
      var t = i / 255, s0 = stops[0], s1 = stops[stops.length - 1];
      for (var j = 0; j < stops.length - 1; j++) {
        if (t >= stops[j][0] && t <= stops[j + 1][0]) { s0 = stops[j]; s1 = stops[j + 1]; break; }
      }
      var u = s1[0] > s0[0] ? (t - s0[0]) / (s1[0] - s0[0]) : 0;
      lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * u);
      lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * u);
      lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * u);
    }
    return lut;
  })();

  function el(tagName, className, parent, text) {
    var n = document.createElement(tagName);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    if (parent) parent.appendChild(n);
    return n;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function wrapYaw(y) { return ((y + 180) % 360 + 360) % 360 - 180; }
  function fmtDeg(v) { return (v >= 0 ? "+" : "\u2212") + Math.abs(Math.round(v)) + "\u00B0"; }
  function rgbCss(c) { return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"; }
  function capFirst(s) {
    var t = String(s || "").trim();
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
  }

  function b64U8(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function b64I8(b64) { var u = b64U8(b64); return new Int8Array(u.buffer, u.byteOffset, u.byteLength); }
  function b64U16(b64) { var u = b64U8(b64); return new Uint16Array(u.buffer, u.byteOffset, u.byteLength >> 1); }

  function rleDecodeU8(b64, expectedLen) {
    var raw = b64U8(b64), out = new Uint8Array(expectedLen), p = 0;
    for (var i = 0; i + 1 < raw.length; i += 2) {
      var cnt = raw[i], val = raw[i + 1];
      for (var k = 0; k < cnt && p < expectedLen; k++) out[p++] = val;
    }
    return out;
  }

  function unpackVec(pack) {
    var d = pack.d;
    var pi = b64I8(pack.p), pf = new Float32Array(pi.length);
    for (var i = 0; i < pi.length; i++) pf[i] = pi[i] * pack.ps;
    var li = b64I8(pack.l), lf = new Float32Array(li.length);
    for (var j = 0; j < li.length; j++) lf[j] = li[j] * pack.ls;
    return { dim: d, pix: pf, lut: lf };
  }

  // Bilinear upsampling of a rectangular scalar grid (srcH x srcW -> dstH x dstW)
  function bilinearRect(src, srcH, srcW, dstH, dstW) {
    var out = new Float32Array(dstH * dstW);
    var syScale = srcH / dstH, sxScale = srcW / dstW;
    for (var y = 0; y < dstH; y++) {
      var sy = (y + 0.5) * syScale - 0.5;
      var y0 = clamp(Math.floor(sy), 0, srcH - 1), y1 = Math.min(srcH - 1, y0 + 1);
      var wy = clamp(sy - y0, 0, 1);
      var r0 = y0 * srcW, r1 = y1 * srcW, dRow = y * dstW;
      for (var x = 0; x < dstW; x++) {
        var sx = (x + 0.5) * sxScale - 0.5;
        var x0 = Math.floor(sx), wx = sx - x0;
        // Wrap horizontally across the 360-degree seam!
        var ix0 = ((x0 % srcW) + srcW) % srcW;
        var ix1 = (ix0 + 1) % srcW;
        var a = src[r0 + ix0] * (1 - wx) + src[r0 + ix1] * wx;
        var b = src[r1 + ix0] * (1 - wx) + src[r1 + ix1] * wx;
        out[dRow + x] = a * (1 - wy) + b * wy;
      }
    }
    return out;
  }

  function heatColor(v) {
    var s = clamp(v / 255.0, 0, 1);
    return [
      clamp(Math.round(255 * Math.pow(s, 0.72)), 0, 255),
      clamp(Math.round(255 * Math.pow(Math.max(0, (s - 0.22) / 0.78), 1.25)), 0, 255),
      clamp(Math.round(255 * (0.45 * Math.sin(s * Math.PI) + 0.14 * (1 - s))), 0, 255)
    ];
  }

  function basis(yaw, pitch) {
    var cp = Math.cos(pitch * RAD);
    var f = [cp * Math.sin(yaw * RAD), Math.sin(pitch * RAD), cp * Math.cos(yaw * RAD)];
    var n = Math.hypot(f[2], f[0]) || 1;
    var r = [f[2] / n, 0, -f[0] / n];
    var u = [f[1] * r[2], f[2] * r[0] - f[0] * r[2], -f[1] * r[0]];
    return { f: f, r: r, u: u };
  }

  function erpUvFromDir(dx, dy, dz) {
    var len = Math.hypot(dx, dy, dz) || 1;
    var theta = Math.atan2(dx, dz);
    var phi = Math.asin(clamp(dy / len, -1, 1));
    var xn = theta * INV_2PI + 0.5;
    if (xn < 0) xn += 1;
    if (xn >= 1) xn -= 1;
    var yn = clamp(0.5 - phi * INV_PI, 0, 0.9999);
    return { xn: xn, yn: yn };
  }

  function dirFromErp(xn, yn) {
    var theta = (xn - 0.5) * 2 * Math.PI;
    var phi = (0.5 - yn) * Math.PI;
    var cp = Math.cos(phi);
    return [cp * Math.sin(theta), Math.sin(phi), cp * Math.cos(theta)];
  }

  function disambiguateVocab(voc) {
    if (!voc || !voc.names || !voc.parent) return;
    var counts = {};
    voc.names.forEach(function (nm) { counts[nm] = (counts[nm] || 0) + 1; });
    var partRe = /^(?:Blade|Stipe|Holdfast|Pneumatocyst|Float|Frond|Canopy|Turf)/i;
    voc.displayNames = voc.names.map(function (nm, idx) {
      if (counts[nm] <= 1) return nm;
      var cur = voc.parent[idx], guard = 0, ctx = "", fallback = "";
      while (cur >= 0 && cur < voc.names.length && guard < 8) {
        var anm = voc.names[cur];
        if (anm !== nm && anm !== "Living / Diver Related" && anm !== "Non-living / Substrate") {
          var clean = anm.replace(/\s*\([^)]*\)/g, "");
          if (partRe.test(clean) && clean !== "Canopy-Forming Kelp") { ctx = clean; break; }
          if (!fallback && counts[anm] <= 1) fallback = clean;
        }
        cur = voc.parent[cur];
        guard++;
      }
      var tag = ctx || fallback;
      return tag ? (nm + " \u2014 " + tag) : nm;
    });
  }

  function DenseViewer360(figure, meta, frameSrcs, dataUrls) {
    var self = this;
    this.figure = figure;
    this.meta = meta;
    disambiguateVocab(meta.liv_f);
    disambiguateVocab(meta.liv_c);
    disambiguateVocab(meta.sub_f);
    disambiguateVocab(meta.sub_c);
    this.MH = meta.mask_hw[0]; this.MW = meta.mask_hw[1];
    this.CH = meta.conf_hw[0]; this.CW = meta.conf_hw[1];
    this.GH = meta.grid_hw[0]; this.GW = meta.grid_hw[1];
    this.VGH = meta.vgrid_hw[0]; this.VGW = meta.vgrid_hw[1];
    this.frameSrcs = frameSrcs;
    this.dataUrls = dataUrls;

    this.slot = 0;
    this.viewMode = "erp";       // "erp" | "cam360"
    this.layer = "liv_f";
    this.confTarget = "liv";     // "liv" | "sub"
    this.attrMode = "ray_surface";
    this.space = "l";            // "l" (note) | "w" (surround_note)
    this.kClus = 6;
    this.ovIdx = 0;
    this.opacity = 62;
    this.outlines = true;
    this.hideWater = true;
    this.showMinimap = true;

    this.yaw = 0;
    this.pitch = -10;
    this.fov = 85;
    this.dragState = null;

    this.pinned = null;
    this.hoverPt = null;
    this.isoId = null;
    this.isoPin = null;
    this.customPhrase = null;
    this.lastSim = null;
    this.lastClus = null;

    this.clusCache = {};
    this.frameCache = {};
    this.imgPxCache = {};
    this.dec = null;
    this.erpPx = null;
    this.ovBuf = null;           // {w, h, data: Uint8ClampedArray} active overlay RGBA buffer
    this.loadSeq = 0;

    var fallbackImg = figure.querySelector("img");
    if (fallbackImg) fallbackImg.classList.add("seaorb-dm360-fallback");

    var root = el("div", "seaorb-dm360");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "interactive 360-degree pixel map");
    root.setAttribute("aria-label", fallbackImg ? (fallbackImg.getAttribute("alt") || "Interactive 360-degree habitat map") : "Interactive 360-degree habitat map");

    // 1. 10-frame thumbnail strip (5x2 on desktop)
    var thumbs = el("div", "seaorb-dm360-thumbs", root);
    this.thumbBtns = meta.frames.map(function (fr, idx) {
      var b = el("button", "seaorb-dm360-thumb", thumbs);
      b.type = "button";
      b.setAttribute("aria-pressed", idx === 0 ? "true" : "false");
      b.title = fr.title;
      var im = el("img", "", b);
      im.src = frameSrcs[idx] || "";
      im.alt = fr.short;
      el("span", "", b, fr.short);
      b.addEventListener("click", function () { self.selectSlot(idx); });
      return b;
    });

    // 2. Projection toggle + model badge
    var headBar = el("div", "seaorb-dm360-headbar", root);
    var seg = el("div", "seaorb-dm360-seg", headBar);
    this.viewBtns = {};
    [["erp", "2:1 Panorama (ERP)"], ["cam360", "360\u00B0 Camera"]].forEach(function (pair) {
      var b = el("button", "seaorb-dm360-seg-btn", seg, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.viewMode ? "true" : "false");
      b.addEventListener("click", function () { self.setViewMode(pair[0]); });
      self.viewBtns[pair[0]] = b;
    });

    var badge = el("span", "seaorb-dm360-badge", headBar);
    el("span", "seaorb-dm360-badge-dot", badge);
    el("span", "", badge, meta.model_label || "ocean-mind 5 ViT-L (66-head)");

    // 3. Clean 2-row grouped layer bar
    var layersWrap = el("div", "seaorb-dm360-layers", root);
    this.layerBtns = {};
    [
      ["Habitat", HABITAT_LAYERS],
      ["Semantics", SEM_LAYERS]
    ].forEach(function (rowDef) {
      var row = el("div", "seaorb-dm360-lrow", layersWrap);
      el("span", "seaorb-dm360-label", row, rowDef[0]);
      var grp = el("div", "seaorb-dm360-group", row);
      rowDef[1].forEach(function (pair) {
        var b = el("button", "seaorb-dm360-btn", grp, pair[1]);
        b.type = "button";
        b.setAttribute("aria-pressed", pair[0] === self.layer ? "true" : "false");
        b.addEventListener("click", function () { self.setLayer(pair[0]); });
        self.layerBtns[pair[0]] = b;
      });
    });

    // 4. Contextual sub-controls row
    var sub = el("div", "seaorb-dm360-sub", root);

    // Mask options (Living / Substrate)
    this.maskWrap = el("div", "seaorb-dm360-group", sub);
    var lblOut = el("label", "seaorb-dm360-chk", this.maskWrap);
    var chkOut = el("input", "", lblOut);
    chkOut.type = "checkbox"; chkOut.checked = true;
    el("span", "", lblOut, "Outlines");
    chkOut.addEventListener("change", function () { self.outlines = chkOut.checked; self.renderOverlay(); });

    this.waterLbl = el("label", "seaorb-dm360-chk", this.maskWrap);
    var chkWat = el("input", "", this.waterLbl);
    chkWat.type = "checkbox"; chkWat.checked = true;
    el("span", "", this.waterLbl, "Hide open water");
    chkWat.addEventListener("change", function () { self.hideWater = chkWat.checked; self.renderOverlay(); });

    // Confidence target
    this.confWrap = el("div", "seaorb-dm360-group", sub);
    this.confWrap.style.display = "none";
    this.confBtns = {};
    [["liv", "Living certainty"], ["sub", "Substrate certainty"]].forEach(function (pair) {
      var b = el("button", "seaorb-dm360-btn", self.confWrap, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.confTarget ? "true" : "false");
      b.addEventListener("click", function () {
        self.confTarget = pair[0];
        Object.keys(self.confBtns).forEach(function (k) {
          self.confBtns[k].setAttribute("aria-pressed", k === self.confTarget ? "true" : "false");
        });
        self.renderOverlay();
      });
      self.confBtns[pair[0]] = b;
    });

    // Attribute sub-layer switcher
    this.attrWrap = el("div", "seaorb-dm360-group", sub);
    this.attrWrap.style.display = "none";
    this.attrBtns = {};
    ATTR_MODES.forEach(function (pair) {
      var b = el("button", "seaorb-dm360-btn", self.attrWrap, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.attrMode ? "true" : "false");
      b.addEventListener("click", function () {
        self.attrMode = pair[0];
        self.isoId = null; self.isoPin = null;
        Object.keys(self.attrBtns).forEach(function (k) {
          self.attrBtns[k].setAttribute("aria-pressed", k === self.attrMode ? "true" : "false");
        });
        self.renderOverlay();
      });
      self.attrBtns[pair[0]] = b;
    });

    // Semantic embedding space switcher (note vs surround_note)
    this.spaceWrap = el("div", "seaorb-dm360-group", sub);
    this.spaceWrap.style.display = "none";
    this.spaceBtns = {};
    [["l", "At point (note)"], ["w", "Surroundings"]].forEach(function (pair) {
      var b = el("button", "seaorb-dm360-btn", self.spaceWrap, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.space ? "true" : "false");
      b.addEventListener("click", function () {
        self.space = pair[0];
        self.isoId = null; self.isoPin = null;
        Object.keys(self.spaceBtns).forEach(function (k) {
          self.spaceBtns[k].setAttribute("aria-pressed", k === self.space ? "true" : "false");
        });
        if (self.layer === "rclus") self.ensureClusters();
        else if (self.layer === "sim") {
          var pt = self.pinned || self.hoverPt || self.defaultPt();
          self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
          self.renderOverlay();
        } else self.renderOverlay();
      });
      self.spaceBtns[pair[0]] = b;
    });

    // Cluster count
    this.clusWrap = el("div", "seaorb-dm360-group", sub);
    this.clusWrap.style.display = "none";
    el("span", "seaorb-dm360-label", this.clusWrap, "Groups");
    this.kBtns = {};
    [4, 6, 8].forEach(function (kv) {
      var b = el("button", "seaorb-dm360-btn", self.clusWrap, String(kv));
      b.type = "button";
      b.setAttribute("aria-pressed", kv === self.kClus ? "true" : "false");
      b.addEventListener("click", function () {
        self.kClus = kv;
        self.isoId = null; self.isoPin = null;
        Object.keys(self.kBtns).forEach(function (k) {
          self.kBtns[k].setAttribute("aria-pressed", Number(k) === self.kClus ? "true" : "false");
        });
        self.ensureClusters();
      });
      self.kBtns[kv] = b;
    });

    // Accessible Concept search dropdown
    this.ovWrap = el("div", "seaorb-dm360-group", sub);
    this.ovWrap.style.display = "none";
    this.dd = el("div", "seaorb-dm360-dd", this.ovWrap);
    this.ddBtn = el("button", "seaorb-dm360-dd-btn", this.dd);
    this.ddBtn.type = "button";
    this.ddBtn.setAttribute("aria-haspopup", "listbox");
    this.ddBtn.setAttribute("aria-expanded", "false");
    this.ddLbl = el("span", "seaorb-dm360-dd-lbl", this.ddBtn, meta.concepts[0] || "");
    el("span", "", this.ddBtn, "\u25BE");
    this.ddMenu = el("div", "seaorb-dm360-dd-menu", this.dd);
    this.ddMenu.setAttribute("role", "listbox");
    this.ovItems = meta.concepts.map(function (q, idx) {
      var it = el("button", "seaorb-dm360-dd-item", self.ddMenu);
      it.type = "button";
      it.setAttribute("role", "option");
      it.setAttribute("aria-selected", idx === 0 ? "true" : "false");
      el("span", "", it, q);
      var pk = el("span", "seaorb-dm360-dd-peak", it, "");
      it._peakEl = pk;
      it.addEventListener("click", function (ev) {
        ev.stopPropagation();
        self.selectConcept(idx);
      });
      return it;
    });
    this.ddBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var open = self.dd.classList.toggle("open");
      self.ddBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    this.dd.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        ev.stopPropagation();
        var dir = ev.key === "ArrowDown" ? 1 : -1;
        var next = (self.ovIdx + dir + self.meta.concepts.length) % self.meta.concepts.length;
        self.selectConcept(next);
      } else if (ev.key === "Escape") {
        self.closeDropdown();
        self.ddBtn.focus();
      }
    });
    document.addEventListener("click", function () { self.closeDropdown(); });

    this.btnClearPhrase = el("button", "seaorb-dm360-btn", this.ovWrap, "Clear phrase");
    this.btnClearPhrase.type = "button";
    this.btnClearPhrase.style.display = "none";
    this.btnClearPhrase.addEventListener("click", function () {
      self.customPhrase = null;
      self.btnClearPhrase.style.display = "none";
      self.ddLbl.textContent = self.meta.concepts[self.ovIdx] || "";
      self.renderOverlay();
    });

    // Opacity slider
    var opLbl = el("label", "seaorb-dm360-range", sub);
    el("span", "", opLbl, "Opacity");
    this.opRange = el("input", "", opLbl);
    this.opRange.type = "range"; this.opRange.min = "0"; this.opRange.max = "100"; this.opRange.value = String(this.opacity);
    this.opNum = el("span", "seaorb-dm360-num", opLbl, this.opacity + "%");
    this.opRange.addEventListener("input", function () {
      self.opacity = Number(self.opRange.value);
      self.opNum.textContent = self.opacity + "%";
      self.renderOverlay();
    });

    // 4b. 360 Camera controls strip (visible in cam360 mode)
    this.camBar = el("div", "seaorb-dm360-cambBar", root);
    this.camBar.hidden = true;
    var fovGrp = el("div", "seaorb-dm360-group", this.camBar);
    el("span", "seaorb-dm360-label", fovGrp, "Lens");
    this.fovBtns = {};
    [[60, "60\u00B0 Tele"], [85, "85\u00B0 Standard"], [105, "105\u00B0 Wide"]].forEach(function (pair) {
      var b = el("button", "seaorb-dm360-btn", fovGrp, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.fov ? "true" : "false");
      b.addEventListener("click", function () {
        self.fov = pair[0];
        Object.keys(self.fovBtns).forEach(function (k) {
          self.fovBtns[k].setAttribute("aria-pressed", Number(k) === self.fov ? "true" : "false");
        });
        self.renderCam();
      });
      self.fovBtns[pair[0]] = b;
    });

    var btnFocus = el("button", "seaorb-dm360-btn", this.camBar, "Focus highlight");
    btnFocus.type = "button";
    btnFocus.addEventListener("click", function () {
      var fr = self.meta.frames[self.slot];
      self.yaw = fr.default_view[0];
      self.pitch = fr.default_view[1];
      self.renderCam();
    });

    var lblMini = el("label", "seaorb-dm360-chk", this.camBar);
    var chkMini = el("input", "", lblMini);
    chkMini.type = "checkbox"; chkMini.checked = true;
    el("span", "", lblMini, "Minimap");
    chkMini.addEventListener("change", function () {
      self.showMinimap = chkMini.checked;
      self.minimapWrap.hidden = !self.showMinimap;
      if (self.showMinimap) self.renderMinimap();
    });
    this.camAnglesEl = el("span", "seaorb-dm360-angles", this.camBar, "Yaw 0\u00B0 \u00B7 Pitch 0\u00B0");

    // 5. Stage (ERP stage + 360 Camera stage)
    var stageWrap = el("div", "seaorb-dm360-stage-wrap", root);
    this.loadingEl = el("div", "seaorb-dm360-loading", stageWrap, "Loading 66-head maps\u2026");

    this.erpStage = el("div", "seaorb-dm360-stage", stageWrap);
    this.mainImg = el("img", "", this.erpStage);
    this.mainImg.alt = meta.frames[0].title;
    this.ovCanvas = el("canvas", "", this.erpStage);
    this.hitCanvas = el("canvas", "seaorb-dm360-hit", this.erpStage);

    this.camStage = el("div", "seaorb-dm360-camstage", stageWrap);
    this.camStage.hidden = true;
    this.camCanvas = el("canvas", "seaorb-dm360-camcanvas", this.camStage);
    this.camCanvas.width = 560;
    this.camCanvas.height = 350;
    this.camHintEl = el("div", "seaorb-dm360-camhint", this.camStage, "Drag to look around \u00B7 Click to pin ray");
    this.minimapWrap = el("div", "seaorb-dm360-minimap", this.camStage);
    this.minimapWrap.title = "Click to aim the 360\u00B0 camera";
    this.minimapCanvas = el("canvas", "", this.minimapWrap);
    this.minimapCanvas.width = 160;
    this.minimapCanvas.height = 80;

    // 6. Legend
    this.legendEl = el("div", "seaorb-dm360-legend", root);

    // 7. Two-column readout cards
    var readout = el("div", "seaorb-dm360-readout", root);

    var leftCard = el("div", "seaorb-dm360-card", readout);
    var leftHead = el("div", "seaorb-dm360-card-title", leftCard);
    this.posTitle = el("span", "", leftHead, "Point readout");
    this.pinBadge = el("span", "seaorb-dm360-pin", leftHead, "Pinned");
    this.pinBadge.hidden = true;

    el("div", "seaorb-dm360-subhead", leftCard, "Living cover (calibrated taxonomy)");
    this.livCrumb = el("div", "seaorb-dm360-crumb", leftCard, "\u2014");
    this.livBars = el("div", "", leftCard);

    el("div", "seaorb-dm360-subhead", leftCard, "Underlying substrate & structure");
    this.subCrumb = el("div", "seaorb-dm360-crumb", leftCard, "\u2014");
    this.subBars = el("div", "", leftCard);

    el("div", "seaorb-dm360-subhead", leftCard, "Point ecological attributes");
    this.attrRow = el("div", "seaorb-dm360-attrs", leftCard);

    var rightCard = el("div", "seaorb-dm360-card", readout);
    var rightHead = el("div", "seaorb-dm360-card-title", rightCard);
    el("span", "", rightHead, "Semantic descriptions");
    el("span", "seaorb-dm360-card-hint", rightHead, "Click to highlight");

    el("div", "seaorb-dm360-subhead", rightCard, "At point");
    this.retLocalEl = el("div", "", rightCard);
    el("div", "seaorb-dm360-subhead", rightCard, "Surrounding context");
    this.retWholeEl = el("div", "", rightCard);
    el("div", "seaorb-dm360-subhead", rightCard, "Diagnostic cues");
    this.diagEl = el("div", "", rightCard);
    this.metaEl = el("div", "seaorb-dm360-meta", rightCard);

    el("p", "seaorb-dm360-hint", root,
       "Point over the panorama (or switch to 360\u00B0 Camera and drag to look around) to inspect all 66 model outputs at any ray; click to pin (Esc clears).");

    this.bindEvents(root);

    var caption = figure.querySelector("figcaption");
    if (caption) figure.insertBefore(root, caption);
    else figure.appendChild(root);
    figure.classList.add("seaorb-dm360-live");

    this.selectSlot(0);
  }

  DenseViewer360.prototype.closeDropdown = function () {
    this.dd.classList.remove("open");
    this.ddBtn.setAttribute("aria-expanded", "false");
  };

  DenseViewer360.prototype.selectConcept = function (idx) {
    this.ovIdx = idx;
    this.customPhrase = null;
    this.btnClearPhrase.style.display = "none";
    this.ddLbl.textContent = this.meta.concepts[idx] || "";
    this.ovItems.forEach(function (n, j) { n.setAttribute("aria-selected", j === idx ? "true" : "false"); });
    this.closeDropdown();
    this.renderOverlay();
  };

  DenseViewer360.prototype.defaultPt = function () {
    var fr = this.meta.frames[this.slot];
    var dp = fr.default_pt || [0.5, 0.55];
    return { xn: dp[0], yn: dp[1] };
  };

  DenseViewer360.prototype.bindEvents = function (root) {
    var self = this;

    this.mainImg.addEventListener("load", function () {
      self.cacheErpPixels(self.slot, self.mainImg);
      self.drawHit(self.pinned || self.hoverPt);
      if (self.viewMode === "cam360") self.renderCam();
    });
    window.addEventListener("resize", function () {
      if (self.viewMode === "erp") self.drawHit(self.pinned || self.hoverPt);
    });

    function erpPtFromEvent(ev) {
      var r = self.hitCanvas.getBoundingClientRect();
      return {
        xn: clamp((ev.clientX - r.left) / Math.max(r.width, 1), 0, 0.9999),
        yn: clamp((ev.clientY - r.top) / Math.max(r.height, 1), 0, 0.9999)
      };
    }

    this.hitCanvas.addEventListener("mousemove", function (ev) {
      if (!self.dec) return;
      var pt = erpPtFromEvent(ev);
      self.hoverPt = pt;
      if (self.pinned) {
        if (self.layer === "sim" && self.lastSim) self.updateSimLegend(pt);
        return;
      }
      self.inspect(pt);
      self.drawHit(pt);
      if (self.layer === "sim") {
        self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
        self.renderOverlay();
      }
    });

    this.hitCanvas.addEventListener("click", function (ev) {
      if (!self.dec) return;
      var pt = erpPtFromEvent(ev);
      if (self.pinned && Math.abs(self.pinned.xn - pt.xn) < 0.015 && Math.abs(self.pinned.yn - pt.yn) < 0.025) {
        self.pinned = null;
        self.pinBadge.hidden = true;
      } else {
        self.pinned = pt;
        self.pinBadge.hidden = false;
        self.inspect(pt);
        if (self.layer === "sim") {
          self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
          self.renderOverlay();
        }
      }
      self.drawHit(self.pinned || pt);
    });

    // 360 Camera pointer drag / hover / click-to-pin
    this.camCanvas.addEventListener("pointerdown", function (ev) {
      if (!self.dec) return;
      self.camCanvas.setPointerCapture(ev.pointerId);
      self.camCanvas.classList.add("dragging");
      self.dragState = {
        id: ev.pointerId,
        sx: ev.clientX, sy: ev.clientY,
        yaw0: self.yaw, pitch0: self.pitch,
        moved: false
      };
    });

    this.camCanvas.addEventListener("pointermove", function (ev) {
      if (!self.dec) return;
      if (self.dragState && self.dragState.id === ev.pointerId) {
        var dx = ev.clientX - self.dragState.sx;
        var dy = ev.clientY - self.dragState.sy;
        if (Math.hypot(dx, dy) > 4) self.dragState.moved = true;
        var r = self.camCanvas.getBoundingClientRect();
        var degPerPx = self.fov / Math.max(r.height, 1);
        self.yaw = wrapYaw(self.dragState.yaw0 - dx * degPerPx);
        self.pitch = clamp(self.dragState.pitch0 + dy * degPerPx, -82, 82);
        self.renderCam();
        return;
      }
      var pt = self.camClientToErp(ev.clientX, ev.clientY);
      if (!pt) return;
      self.hoverPt = pt;
      if (self.pinned) {
        if (self.layer === "sim" && self.lastSim) self.updateSimLegend(pt);
        return;
      }
      self.inspect(pt);
      if (self.layer === "sim") {
        self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
        self.renderOverlay();
      } else {
        self.renderCam();
      }
    });

    function finishDrag(ev) {
      if (!self.dragState || self.dragState.id !== ev.pointerId) return;
      var wasMoved = self.dragState.moved;
      self.dragState = null;
      self.camCanvas.classList.remove("dragging");
      try { self.camCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (!wasMoved && self.dec) {
        var pt = self.camClientToErp(ev.clientX, ev.clientY);
        if (!pt) return;
        if (self.pinned && Math.abs(self.pinned.xn - pt.xn) < 0.018 && Math.abs(self.pinned.yn - pt.yn) < 0.028) {
          self.pinned = null;
          self.pinBadge.hidden = true;
        } else {
          self.pinned = pt;
          self.pinBadge.hidden = false;
          self.inspect(pt);
          if (self.layer === "sim") {
            self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
            self.renderOverlay();
            return;
          }
        }
        self.renderCam();
      }
    }
    this.camCanvas.addEventListener("pointerup", finishDrag);
    this.camCanvas.addEventListener("pointercancel", finishDrag);

    this.camCanvas.addEventListener("wheel", function (ev) {
      if (self.viewMode !== "cam360") return;
      ev.preventDefault();
      self.fov = clamp(self.fov + (ev.deltaY > 0 ? 5 : -5), 50, 115);
      Object.keys(self.fovBtns).forEach(function (k) {
        self.fovBtns[k].setAttribute("aria-pressed", Math.abs(Number(k) - self.fov) <= 4 ? "true" : "false");
      });
      self.renderCam();
    }, { passive: false });

    // Clickable minimap to jump 360 camera aim
    this.minimapCanvas.addEventListener("click", function (ev) {
      var r = self.minimapCanvas.getBoundingClientRect();
      var xn = clamp((ev.clientX - r.left) / Math.max(r.width, 1), 0, 1);
      var yn = clamp((ev.clientY - r.top) / Math.max(r.height, 1), 0, 1);
      self.yaw = wrapYaw((xn - 0.5) * 360);
      self.pitch = clamp((0.5 - yn) * 180, -82, 82);
      self.renderCam();
    });

    // Keyboard support: Escape clears pin/isolation/dropdown; Arrows steer 360 camera
    root.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        self.closeDropdown();
        self.pinned = null; self.pinBadge.hidden = true;
        self.isoId = null; self.isoPin = null;
        self.renderOverlay();
        if (self.viewMode === "erp") self.drawHit(self.hoverPt);
        else self.renderCam();
      } else if (self.viewMode === "cam360" && (ev.key === "ArrowLeft" || ev.key === "ArrowRight" || ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
        ev.preventDefault();
        if (ev.key === "ArrowLeft") self.yaw = wrapYaw(self.yaw - 10);
        if (ev.key === "ArrowRight") self.yaw = wrapYaw(self.yaw + 10);
        if (ev.key === "ArrowUp") self.pitch = clamp(self.pitch + 8, -82, 82);
        if (ev.key === "ArrowDown") self.pitch = clamp(self.pitch - 8, -82, 82);
        self.renderCam();
      }
    });
  };

  DenseViewer360.prototype.cacheErpPixels = function (slot, img) {
    if (!img.naturalWidth || !img.naturalHeight) return;
    if (this.imgPxCache[slot]) {
      if (this.slot === slot) this.erpPx = this.imgPxCache[slot];
      return;
    }
    var c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    var px = { w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data };
    this.imgPxCache[slot] = px;
    if (this.slot === slot) this.erpPx = px;
  };

  DenseViewer360.prototype.camClientToErp = function (clientX, clientY) {
    var r = this.camCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var nx = ((clientX - r.left) / r.width) * 2 - 1;
    var ny = 1 - ((clientY - r.top) / r.height) * 2;
    var aspect = this.camCanvas.width / this.camCanvas.height;
    var t = Math.tan(this.fov * 0.5 * RAD);
    var b = basis(this.yaw, this.pitch);
    var X = nx * t * aspect, Y = ny * t;
    return erpUvFromDir(
      b.f[0] + X * b.r[0] + Y * b.u[0],
      b.f[1] + X * b.r[1] + Y * b.u[1],
      b.f[2] + X * b.r[2] + Y * b.u[2]
    );
  };

  DenseViewer360.prototype.erpToCamCanvas = function (xn, yn) {
    var d = dirFromErp(xn, yn);
    var b = basis(this.yaw, this.pitch);
    var z = d[0] * b.f[0] + d[1] * b.f[1] + d[2] * b.f[2];
    if (z <= 0.05) return null;
    var x = (d[0] * b.r[0] + d[1] * b.r[1] + d[2] * b.r[2]) / z;
    var y = (d[0] * b.u[0] + d[1] * b.u[1] + d[2] * b.u[2]) / z;
    var aspect = this.camCanvas.width / this.camCanvas.height;
    var t = Math.tan(this.fov * 0.5 * RAD);
    var u = 0.5 + x / (2 * t * aspect);
    var v = 0.5 - y / (2 * t);
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    return [u * this.camCanvas.width, v * this.camCanvas.height];
  };

  DenseViewer360.prototype.setViewMode = function (mode) {
    var self = this;
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    Object.keys(this.viewBtns).forEach(function (k) {
      self.viewBtns[k].setAttribute("aria-pressed", k === mode ? "true" : "false");
    });
    var isCam = mode === "cam360";
    this.erpStage.hidden = isCam;
    this.camStage.hidden = !isCam;
    this.camBar.hidden = !isCam;
    if (isCam) {
      if (!this.erpPx && this.mainImg.complete && this.mainImg.naturalWidth) {
        this.cacheErpPixels(this.slot, this.mainImg);
      }
      this.renderCam();
    } else {
      this.drawHit(this.pinned || this.hoverPt);
    }
  };

  DenseViewer360.prototype.selectSlot = function (idx) {
    var self = this;
    this.slot = idx;
    this.pinned = null; this.pinBadge.hidden = true;
    this.hoverPt = null;
    this.isoId = null; this.isoPin = null;
    this.customPhrase = null; this.btnClearPhrase.style.display = "none";
    this.clusCache = {}; this.lastClus = null; this.lastSim = null;

    this.thumbBtns.forEach(function (b, j) { b.setAttribute("aria-pressed", j === idx ? "true" : "false"); });
    var fr = this.meta.frames[idx];
    this.yaw = fr.default_view[0];
    this.pitch = fr.default_view[1];
    this.erpPx = this.imgPxCache[idx] || null;
    this.mainImg.src = this.frameSrcs[idx] || "";
    this.mainImg.alt = fr.title;

    if (this.frameCache[idx]) {
      this.loadingEl.hidden = true;
      this.activateDecoded(this.frameCache[idx]);
      return;
    }

    var seq = ++this.loadSeq;
    this.loadingEl.textContent = "Loading " + fr.short + " (66 heads)\u2026";
    this.loadingEl.hidden = false;
    fetch(this.dataUrls[idx], { credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (raw) {
        var dec = self.decodeFrame(raw);
        self.frameCache[idx] = dec;
        if (seq !== self.loadSeq) return;
        self.loadingEl.hidden = true;
        self.activateDecoded(dec);
      })
      .catch(function (err) {
        if (seq !== self.loadSeq) return;
        self.loadingEl.textContent = "Could not load frame data (" + err.message + ").";
      });
  };

  DenseViewer360.prototype.decodeFrame = function (raw) {
    var MN = this.MH * this.MW;
    var attr = {};
    Object.keys(raw.attr || {}).forEach(function (k) { attr[k] = b64U8(raw.attr[k]); });
    return {
      raw: raw,
      liv_c: rleDecodeU8(raw.liv_c_256, MN),
      liv_f: rleDecodeU8(raw.liv_f_256, MN),
      sub_c: rleDecodeU8(raw.sub_c_256, MN),
      sub_f: rleDecodeU8(raw.sub_f_256, MN),
      ow: rleDecodeU8(raw.ow_256, MN),
      liv_conf: b64U8(raw.liv_conf),
      sub_conf: b64U8(raw.sub_conf),
      liv_i: b64U8(raw.liv_i), liv_p: b64U8(raw.liv_p), liv_dec: b64U8(raw.liv_dec),
      sub_i: b64U8(raw.sub_i), sub_p: b64U8(raw.sub_p), sub_dec: b64U8(raw.sub_dec),
      attr: attr,
      gf_names: raw.gf_names || [],
      gf_i: b64U8(raw.gf_i),
      srgb: { l: b64U8(raw.srgb_l), w: b64U8(raw.srgb_w) },
      vec: { l: unpackVec(raw.vl), w: unpackVec(raw.vw) },
      rl: { t: raw.rl.t, i: b64U16(raw.rl.i), s: b64U8(raw.rl.s) },
      rw: { t: raw.rw.t, i: b64U16(raw.rw.i), s: b64U8(raw.rw.s) },
      rd_l: { t: raw.rd_l.t, i: b64U16(raw.rd_l.i) },
      rd_s: { t: raw.rd_s.t, i: b64U16(raw.rd_s.i) },
      ov: raw.ov.map(b64U8),
      ov_peaks: raw.ov_peaks || [],
      scene: raw.scene || {}
    };
  };

  DenseViewer360.prototype.activateDecoded = function (dec) {
    this.dec = dec;
    // Update concept peak match hints in dropdown
    var peaks = dec.ov_peaks || [];
    this.ovItems.forEach(function (it, idx) {
      if (it._peakEl) {
        it._peakEl.textContent = peaks[idx] !== undefined ? (Math.round(peaks[idx] * 100) + "%") : "";
      }
    });

    // Render whole-scene summary
    var sc = dec.scene || {};
    var fr = dec.raw;
    clear(this.metaEl);
    if (sc.overview) {
      el("div", "seaorb-dm360-meta-ov", this.metaEl, capFirst(sc.overview));
    }
    var bits = [];
    if (sc.viewpoint) bits.push("Viewpoint: " + sc.viewpoint + " (" + Math.round((sc.viewpoint_p || 0) * 100) + "%)");
    if (sc.clarity !== null && sc.clarity !== undefined) bits.push("Clarity index: " + sc.clarity);
    if (sc.living_pct !== undefined) bits.push("Benthic / organism cover: " + sc.living_pct + "%");
    if (bits.length) el("div", "", this.metaEl, bits.join(" \u00B7 "));

    var kinds = sc.kinds || {};
    var tagBits = [];
    [["scene_bottom_kinds", "Bottom"], ["scene_growth_kinds", "Growth"], ["scene_animal_kinds", "Animals"], ["scene_structure_kinds", "Structures"]].forEach(function (pair) {
      var list = kinds[pair[0]] || [];
      if (list.length) tagBits.push(pair[1] + ": " + list.slice(0, 3).map(function (x) { return x[0]; }).join(", "));
    });
    if (tagBits.length) el("div", "", this.metaEl, tagBits.join(" \u00B7 "));
    el("div", "", this.metaEl, fr.title + " \u2014 " + fr.licence + " \u00B7 " + fr.credit);

    var defPt = this.defaultPt();
    if (this.layer === "rclus") this.ensureClusters();
    else if (this.layer === "sim") {
      this.lastSim = this.computeSim(defPt.xn, defPt.yn, this.space);
      this.renderOverlay();
    } else {
      this.renderOverlay();
    }
    this.inspect(this.pinned || defPt);
    this.drawHit(this.pinned || this.hoverPt);
    if (this.viewMode === "cam360") this.renderCam();
  };

  DenseViewer360.prototype.setLayer = function (mode) {
    var self = this;
    this.layer = mode;
    this.isoId = null; this.isoPin = null;
    Object.keys(this.layerBtns).forEach(function (k) {
      self.layerBtns[k].setAttribute("aria-pressed", k === mode ? "true" : "false");
    });

    var isMask = (mode === "liv_f" || mode === "liv_c" || mode === "sub_f" || mode === "sub_c");
    var isLiv = (mode === "liv_f" || mode === "liv_c");
    var isSem = (mode === "semrgb" || mode === "rclus" || mode === "sim");

    this.maskWrap.style.display = isMask ? "inline-flex" : "none";
    this.waterLbl.style.display = isLiv ? "inline-flex" : "none";
    this.confWrap.style.display = mode === "conf" ? "inline-flex" : "none";
    this.attrWrap.style.display = mode === "attr" ? "inline-flex" : "none";
    this.spaceWrap.style.display = isSem ? "inline-flex" : "none";
    this.clusWrap.style.display = mode === "rclus" ? "inline-flex" : "none";
    this.ovWrap.style.display = mode === "ov" ? "inline-flex" : "none";

    if (!this.dec) return;
    if (mode === "rclus") this.ensureClusters();
    else if (mode === "sim") {
      var pt = this.pinned || this.hoverPt || this.defaultPt();
      this.lastSim = this.computeSim(pt.xn, pt.yn, this.space);
      this.renderOverlay();
    } else {
      this.renderOverlay();
    }
  };

  DenseViewer360.prototype.computeSim = function (xn, yn, sp) {
    var VGH = this.VGH, VGW = this.VGW, N = VGH * VGW;
    var vx = clamp(Math.floor(xn * VGW), 0, VGW - 1), vy = clamp(Math.floor(yn * VGH), 0, VGH - 1);
    var e = this.dec.vec[sp], D = e.dim, pix = e.pix, offQ = (vy * VGW + vx) * D;
    var nq = 0, d;
    for (d = 0; d < D; d++) nq += pix[offQ + d] * pix[offQ + d];
    nq = Math.sqrt(Math.max(nq, 1e-8));
    var sims = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var o = i * D, dot = 0, np = 0;
      for (d = 0; d < D; d++) { var v = pix[o + d]; dot += v * pix[offQ + d]; np += v * v; }
      sims[i] = dot / (Math.sqrt(Math.max(np, 1e-8)) * nq);
    }
    var sorted = Float32Array.from(sims).sort();
    var lo = sorted[Math.floor(N * 0.03)], hi = sorted[N - 1], span = Math.max(hi - lo, 1e-4);
    var u8 = new Uint8Array(N), rawU8 = new Uint8Array(N);
    for (var j = 0; j < N; j++) {
      u8[j] = clamp(Math.round((sims[j] - lo) / span * 255), 0, 255);
      rawU8[j] = clamp(Math.round((sims[j] + 1.0) * 0.5 * 255), 0, 255);
    }
    return { space: sp, u8: u8, rawU8: rawU8 };
  };

  DenseViewer360.prototype.computePhraseMap = function (sp, lidx, phraseText) {
    var VGH = this.VGH, VGW = this.VGW, N = VGH * VGW;
    var e = this.dec.vec[sp], D = e.dim, pix = e.pix, lut = e.lut, offQ = lidx * D;
    var nq = 0, d;
    for (d = 0; d < D; d++) nq += lut[offQ + d] * lut[offQ + d];
    nq = Math.sqrt(Math.max(nq, 1e-8));
    var sims = new Float32Array(N);
    for (var i = 0; i < N; i++) {
      var o = i * D, dot = 0, np = 0;
      for (d = 0; d < D; d++) { var v = pix[o + d]; dot += v * lut[offQ + d]; np += v * v; }
      sims[i] = dot / (Math.sqrt(Math.max(np, 1e-8)) * nq);
    }
    var sorted = Float32Array.from(sims).sort();
    var lo = Math.max(0.05, Math.min(sorted[Math.floor(N * 0.08)], 0.16));
    var hi = Math.max(sorted[Math.floor(N * 0.99)], 0.34), span = Math.max(hi - lo, 1e-4);
    var u8 = new Uint8Array(N);
    for (var j = 0; j < N; j++) u8[j] = clamp(Math.round((sims[j] - lo) / span * 255), 0, 255);
    return { space: sp, phrase: phraseText, u8: u8, peak: sorted[Math.floor(N * 0.99)] };
  };

  DenseViewer360.prototype.ensureClusters = function () {
    var key = this.space + ":" + this.kClus;
    if (!this.clusCache[key]) this.clusCache[key] = this.computeClusters(this.space, this.kClus);
    this.lastClus = this.clusCache[key];
    this.renderOverlay();
  };

  DenseViewer360.prototype.computeClusters = function (sp, K) {
    var VGH = this.VGH, VGW = this.VGW, N = VGH * VGW;
    var e = this.dec.vec[sp], D = e.dim;
    var X = new Float32Array(N * D), mean = new Float32Array(D);
    var i, d, c;
    for (i = 0; i < N; i++) {
      var o = i * D, ns = 0;
      for (d = 0; d < D; d++) ns += e.pix[o + d] * e.pix[o + d];
      var inv = 1.0 / Math.sqrt(Math.max(ns, 1e-8));
      for (d = 0; d < D; d++) { var v = e.pix[o + d] * inv; X[o + d] = v; mean[d] += v; }
    }
    var mn = 0; for (d = 0; d < D; d++) mn += mean[d] * mean[d];
    mn = Math.sqrt(Math.max(mn, 1e-8)); for (d = 0; d < D; d++) mean[d] /= mn;

    var seed0 = 0, minDot = 1e9;
    for (i = 0; i < N; i++) {
      var dot = 0; for (d = 0; d < D; d++) dot += X[i * D + d] * mean[d];
      if (dot < minDot) { minDot = dot; seed0 = i; }
    }
    var seeds = [seed0], maxSim = new Float32Array(N);
    for (i = 0; i < N; i++) {
      var dt = 0; for (d = 0; d < D; d++) dt += X[i * D + d] * X[seed0 * D + d];
      maxSim[i] = dt;
    }
    for (var s = 1; s < K; s++) {
      var nxt = 0, low = 1e9;
      for (i = 0; i < N; i++) if (maxSim[i] < low) { low = maxSim[i]; nxt = i; }
      seeds.push(nxt);
      for (i = 0; i < N; i++) {
        var dt2 = 0; for (d = 0; d < D; d++) dt2 += X[i * D + d] * X[nxt * D + d];
        if (dt2 > maxSim[i]) maxSim[i] = dt2;
      }
    }
    var C = new Float32Array(K * D);
    for (c = 0; c < K; c++) for (d = 0; d < D; d++) C[c * D + d] = X[seeds[c] * D + d];
    var labels = new Uint8Array(N), counts = new Int32Array(K), sums = new Float32Array(K * D);
    for (var it = 0; it < 14; it++) {
      var changed = 0; counts.fill(0); sums.fill(0);
      for (i = 0; i < N; i++) {
        var oi = i * D, bestC = 0, bestS = -1e9;
        for (c = 0; c < K; c++) {
          var ds = 0; for (d = 0; d < D; d++) ds += X[oi + d] * C[c * D + d];
          if (ds > bestS) { bestS = ds; bestC = c; }
        }
        if (labels[i] !== bestC) { labels[i] = bestC; changed++; }
        counts[bestC]++;
        for (d = 0; d < D; d++) sums[bestC * D + d] += X[oi + d];
      }
      if (changed === 0 && it > 0) break;
      for (c = 0; c < K; c++) {
        if (counts[c] > 0) {
          var co = c * D, ns2 = 0;
          for (d = 0; d < D; d++) ns2 += sums[co + d] * sums[co + d];
          var inv2 = 1.0 / Math.sqrt(Math.max(ns2, 1e-8));
          for (d = 0; d < D; d++) C[co + d] = sums[co + d] * inv2;
        }
      }
    }
    var order = []; for (c = 0; c < K; c++) order.push(c);
    order.sort(function (a, b) { return counts[b] - counts[a]; });

    // Cosine-upsample to 256 x 512 before argmax for smooth spherical boundaries
    var OH = this.MH, OW = this.MW, ON = OH * OW;
    var bestV = new Float32Array(ON); bestV.fill(-1e9);
    var lbls = new Uint8Array(ON), simK = new Float32Array(N);
    for (var nc = 0; nc < K; nc++) {
      var oc = order[nc];
      if (counts[oc] === 0) continue;
      var co3 = oc * D;
      for (i = 0; i < N; i++) {
        var oi3 = i * D, dot3 = 0;
        for (d = 0; d < D; d++) dot3 += X[oi3 + d] * C[co3 + d];
        simK[i] = dot3;
      }
      var up = bilinearRect(simK, VGH, VGW, OH, OW);
      for (var p = 0; p < ON; p++) {
        if (up[p] > bestV[p]) { bestV[p] = up[p]; lbls[p] = nc; }
      }
    }

    var lutTxt = sp === "l" ? this.dec.rl.t : this.dec.rw.t;
    var lutF = e.lut, nLut = lutTxt.length, pal = this.meta.clus_pal;
    var clusters = [];
    for (var nc2 = 0; nc2 < K; nc2++) {
      var oc2 = order[nc2], cnt = counts[oc2];
      if (cnt === 0) continue;
      var co2 = oc2 * D, bestP = 0, bestPS = -1e9;
      for (var q = 0; q < nLut; q++) {
        var po = q * D, dp = 0, np2 = 0;
        for (d = 0; d < D; d++) { dp += lutF[po + d] * C[co2 + d]; np2 += lutF[po + d] * lutF[po + d]; }
        var sim = dp / Math.sqrt(Math.max(np2, 1e-8));
        if (sim > bestPS) { bestPS = sim; bestP = q; }
      }
      clusters.push({
        id: nc2,
        pct: Math.round(1000 * cnt / N) / 10,
        phrase: lutTxt[bestP] || "habitat region",
        color: pal[nc2 % pal.length]
      });
    }
    return { space: sp, k: K, h: OH, w: OW, labels: lbls, clusters: clusters };
  };

  DenseViewer360.prototype.updateSimLegend = function (pt) {
    clear(this.legendEl);
    var hd = el("div", "seaorb-dm360-legend-head", this.legendEl,
                "Similarity map (" + (this.space === "l" ? "at-point note" : "surrounding context") + ")");
    var msg = this.pinned ? "Pinned anchor; brighter areas match more closely across the 360\u00B0 dive." : "Brighter areas match the pointer ray across the 360\u00B0 dive.";
    if (this.pinned && pt && this.lastSim) {
      var vx = clamp(Math.floor(pt.xn * this.VGW), 0, this.VGW - 1);
      var vy = clamp(Math.floor(pt.yn * this.VGH), 0, this.VGH - 1);
      var sc = Math.max(0, Math.round(((this.lastSim.rawU8[vy * this.VGW + vx] / 255.0) * 2.0 - 1.0) * 100));
      msg += " Anchor-to-pointer match: " + sc + "%.";
    }
    el("span", "seaorb-dm360-legend-note", hd, msg);
  };

  DenseViewer360.prototype.commitOverlay = function (imgD) {
    this.ovCanvas.width = imgD.width;
    this.ovCanvas.height = imgD.height;
    this.ovCanvas.getContext("2d").putImageData(imgD, 0, 0);
    this.ovBuf = { w: imgD.width, h: imgD.height, data: imgD.data };
    if (this.viewMode === "cam360") this.renderCam();
  };

  DenseViewer360.prototype.addIsoChips = function (leg, title, note, items) {
    var self = this;
    clear(leg);
    var hd = el("div", "seaorb-dm360-legend-head", leg, title);
    if (note) el("span", "seaorb-dm360-legend-note", hd, note);
    var chips = el("div", "seaorb-dm360-chips", leg);
    items.forEach(function (it) {
      var ch = el("button", "seaorb-dm360-chip interactive", chips);
      ch.type = "button";
      ch.setAttribute("aria-pressed", self.isoPin === it.id ? "true" : "false");
      if (it.title) ch.title = it.title;
      var sw = el("span", "seaorb-dm360-swatch", ch);
      sw.style.backgroundColor = rgbCss(it.color);
      el("span", "", ch, it.label);
      ch.addEventListener("mouseenter", function () { self.isoId = it.id; self.renderOverlay(); });
      ch.addEventListener("mouseleave", function () { self.isoId = null; self.renderOverlay(); });
      ch.addEventListener("click", function () {
        self.isoPin = (self.isoPin === it.id) ? null : it.id;
        self.renderOverlay();
      });
    });
  };

  DenseViewer360.prototype.renderOverlay = function () {
    if (!this.dec) return;
    var mode = this.layer, MH = this.MH, MW = this.MW, MN = MH * MW;
    var alpha = Math.round(this.opacity * 2.55);
    var cv = this.ovCanvas, leg = this.legendEl;
    var iso = this.isoId !== null ? this.isoId : this.isoPin;

    // 1. Living / Substrate 256x512 smooth categorical masks
    if (mode === "liv_f" || mode === "liv_c" || mode === "sub_f" || mode === "sub_c") {
      var arr = this.dec[mode];
      var voc = this.meta[mode];
      var pal = voc.pal, names = voc.displayNames || voc.names;
      var isLiv = (mode === "liv_f" || mode === "liv_c");
      var hideW = isLiv && this.hideWater, ow = this.dec.ow, outl = this.outlines;
      cv.width = MW; cv.height = MH;
      var ctx = cv.getContext("2d"), imgD = ctx.createImageData(MW, MH), buf = imgD.data;
      var counts = new Int32Array(names.length), tot = 0;

      for (var y = 0; y < MH; y++) {
        var row = y * MW;
        for (var x = 0; x < MW; x++) {
          var i = row + x;
          if (hideW && ow[i]) continue;
          var cid = arr[i];
          counts[cid]++; tot++;
          var isEdge = outl && (
            (arr[row + ((x + 1) % MW)] !== cid) ||
            (y + 1 < MH && arr[i + MW] !== cid)
          );
          var o = i * 4;
          if (isEdge) {
            buf[o] = 10; buf[o + 1] = 18; buf[o + 2] = 22;
            buf[o + 3] = Math.min(255, alpha + 75);
          } else {
            var col = pal[cid] || [160, 160, 160];
            buf[o] = col[0]; buf[o + 1] = col[1]; buf[o + 2] = col[2];
            buf[o + 3] = (iso === null || iso === cid) ? alpha : Math.round(alpha * 0.12);
          }
        }
      }
      this.commitOverlay(imgD);

      var order = [];
      for (var c = 0; c < names.length; c++) if (counts[c] > 0) order.push(c);
      order.sort(function (a, b) { return counts[b] - counts[a]; });
      var topItems = order.slice(0, 14).map(function (c) {
        var pct = tot > 0 ? Math.round(1000 * counts[c] / tot) / 10 : 0;
        return { id: c, color: pal[c], label: names[c] + " " + pct + "%" };
      });
      var titles = {
        liv_f: "Living cover \u2014 fine taxonomy (127 classes)",
        liv_c: "Living cover \u2014 coarse groups (30 classes)",
        sub_f: "Underlying substrate \u2014 fine taxonomy (57 classes)",
        sub_c: "Underlying substrate \u2014 coarse groups (25 classes)"
      };
      this.addIsoChips(leg, titles[mode], "Hover a class to spotlight; click to lock.", topItems);
      return;
    }

    // 2. Ecological attributes (32x64 -> crisp nearest/upsampled 256x512 with outlines)
    if (mode === "attr") {
      var aKey = this.attrMode;
      var aArr = this.dec.attr[aKey];
      var aNames = this.meta.attr_labels[aKey] || [];
      var aPal = this.meta.attr_pal[aKey] || this.meta.clus_pal;
      var VGH = this.VGH, VGW = this.VGW;
      cv.width = MW; cv.height = MH;
      var ctxA = cv.getContext("2d"), imgDA = ctxA.createImageData(MW, MH), bufA = imgDA.data;
      var cntA = new Int32Array(aNames.length);
      var lbl256 = new Uint8Array(MN);
      for (var ya = 0; ya < MH; ya++) {
        var vy = Math.min(VGH - 1, Math.floor(ya * VGH / MH));
        var rA = ya * MW, vrA = vy * VGW;
        for (var xa = 0; xa < MW; xa++) {
          var vx = Math.min(VGW - 1, Math.floor(xa * VGW / MW));
          var av = aArr[vrA + vx];
          lbl256[rA + xa] = av;
          if (av < cntA.length) cntA[av]++;
        }
      }
      for (var y2 = 0; y2 < MH; y2++) {
        var r2 = y2 * MW;
        for (var x2 = 0; x2 < MW; x2++) {
          var i2 = r2 + x2, av2 = lbl256[i2];
          var edgeA = (lbl256[r2 + ((x2 + 1) % MW)] !== av2) || (y2 + 1 < MH && lbl256[i2 + MW] !== av2);
          var o2 = i2 * 4;
          if (edgeA) {
            bufA[o2] = 10; bufA[o2 + 1] = 18; bufA[o2 + 2] = 22; bufA[o2 + 3] = Math.min(255, alpha + 60);
          } else {
            var ca = aPal[av2 % aPal.length];
            bufA[o2] = ca[0]; bufA[o2 + 1] = ca[1]; bufA[o2 + 2] = ca[2];
            bufA[o2 + 3] = (iso === null || iso === av2) ? alpha : Math.round(alpha * 0.14);
          }
        }
      }
      this.commitOverlay(imgDA);
      var ordA = [];
      for (var ia = 0; ia < aNames.length; ia++) if (cntA[ia] > 0) ordA.push(ia);
      ordA.sort(function (a, b) { return cntA[b] - cntA[a]; });
      var itemsA = ordA.map(function (ia) {
        return { id: ia, color: aPal[ia % aPal.length], label: capFirst(aNames[ia]) + " " + Math.round(1000 * cntA[ia] / MN) / 10 + "%" };
      });
      this.addIsoChips(leg, "Ecological attribute \u2014 " + capFirst(aKey.replace(/_/g, " ")), "Hover to isolate; click to lock.", itemsA);
      return;
    }

    // 3. Live Region Clusters (256x512)
    if (mode === "rclus") {
      if (!this.lastClus) this.ensureClusters();
      var cl = this.lastClus, lbls = cl.labels;
      cv.width = MW; cv.height = MH;
      var ctxC = cv.getContext("2d"), imgDC = ctxC.createImageData(MW, MH), bufC = imgDC.data;
      var colMap = {};
      cl.clusters.forEach(function (c) { colMap[c.id] = c.color; });
      for (var yc = 0; yc < MH; yc++) {
        var rc = yc * MW;
        for (var xc = 0; xc < MW; xc++) {
          var ic = rc + xc, cidC = lbls[ic];
          var edgeC = (lbls[rc + ((xc + 1) % MW)] !== cidC) || (yc + 1 < MH && lbls[ic + MW] !== cidC);
          var oc = ic * 4;
          if (edgeC) {
            bufC[oc] = 10; bufC[oc + 1] = 18; bufC[oc + 2] = 22; bufC[oc + 3] = Math.min(255, alpha + 75);
          } else {
            var cc = colMap[cidC] || [160, 160, 160];
            bufC[oc] = cc[0]; bufC[oc + 1] = cc[1]; bufC[oc + 2] = cc[2];
            bufC[oc + 3] = (iso === null || iso === cidC) ? alpha : Math.round(alpha * 0.14);
          }
        }
      }
      this.commitOverlay(imgDC);
      var clItems = cl.clusters.map(function (c) {
        var txt = c.phrase.length > 42 ? c.phrase.slice(0, 40) + "\u2026" : c.phrase;
        return { id: c.id, color: c.color, label: c.pct + "% " + txt, title: c.phrase };
      });
      this.addIsoChips(leg, "Region clusters (" + cl.k + " groups from semantic fields)", "Hover a group to isolate; click to lock.", clItems);
      return;
    }

    // 4. Semantic Color RGB (smoothly upsampled 32x64 -> 192x384)
    var UH = 192, UW = 384, UN = UH * UW;
    if (mode === "semrgb") {
      var srcRgb = this.dec.srgb[this.space];
      var nSrc = this.VGH * this.VGW;
      var chR = new Float32Array(nSrc), chG = new Float32Array(nSrc), chB = new Float32Array(nSrc);
      for (var k = 0; k < nSrc; k++) {
        chR[k] = srcRgb[k * 3]; chG[k] = srcRgb[k * 3 + 1]; chB[k] = srcRgb[k * 3 + 2];
      }
      var uR = bilinearRect(chR, this.VGH, this.VGW, UH, UW);
      var uG = bilinearRect(chG, this.VGH, this.VGW, UH, UW);
      var uB = bilinearRect(chB, this.VGH, this.VGW, UH, UW);
      cv.width = UW; cv.height = UH;
      var ctxS = cv.getContext("2d"), imgDS = ctxS.createImageData(UW, UH), bufS = imgDS.data;
      for (var j = 0; j < UN; j++) {
        bufS[j * 4] = clamp(Math.round(uR[j]), 0, 255);
        bufS[j * 4 + 1] = clamp(Math.round(uG[j]), 0, 255);
        bufS[j * 4 + 2] = clamp(Math.round(uB[j]), 0, 255);
        bufS[j * 4 + 3] = alpha;
      }
      this.commitOverlay(imgDS);
      clear(leg);
      var hS = el("div", "seaorb-dm360-legend-head", leg,
                  "Semantic color (" + (this.space === "l" ? "at-point note" : "surrounding context") + ")");
      el("span", "seaorb-dm360-legend-note", hS, "Continuous color projection of predicted ecological descriptions; matching habitats share hues.");
      return;
    }

    // 5. Continuous scalar maps smoothly upsampled to 192x384 BEFORE colormap lookup
    clear(leg);
    cv.width = UW; cv.height = UH;
    var ctxH = cv.getContext("2d"), imgDH = ctxH.createImageData(UW, UH), bufH = imgDH.data;
    var srcArr = null, sH = this.VGH, sW = this.VGW, useConf = false;
    if (mode === "conf") {
      srcArr = this.confTarget === "liv" ? this.dec.liv_conf : this.dec.sub_conf;
      sH = this.CH; sW = this.CW; useConf = true;
      var hC = el("div", "seaorb-dm360-legend-head", leg,
                  (this.confTarget === "liv" ? "Living" : "Substrate") + " calibrated certainty");
      el("span", "seaorb-dm360-legend-note", hC, "Emerald = high certainty; amber = moderate; dark purple/crimson = uncertain or blurry boundary.");
    } else if (mode === "ov") {
      srcArr = this.customPhrase ? this.customPhrase.u8 : this.dec.ov[this.ovIdx];
      var peakVal = this.customPhrase ? this.customPhrase.peak : (this.dec.ov_peaks[this.ovIdx] || 0);
      var qTxt = this.customPhrase ? this.customPhrase.phrase : this.meta.concepts[this.ovIdx];
      var hO = el("div", "seaorb-dm360-legend-head", leg, this.customPhrase ? "Highlighted description" : "Concept search");
      el("span", "seaorb-dm360-legend-note", hO, "\"" + qTxt + "\" (peak cosine match: " + Math.round(Math.max(0, peakVal) * 100) + "%).");
    } else if (mode === "sim") {
      srcArr = this.lastSim ? this.lastSim.u8 : null;
      this.updateSimLegend(this.hoverPt);
    }
    if (srcArr) {
      var upH = bilinearRect(srcArr, sH, sW, UH, UW);
      for (var ih = 0; ih < UN; ih++) {
        var vi = clamp(Math.round(upH[ih]), 0, 255);
        if (useConf) {
          bufH[ih * 4] = CONF_LUT[vi * 3];
          bufH[ih * 4 + 1] = CONF_LUT[vi * 3 + 1];
          bufH[ih * 4 + 2] = CONF_LUT[vi * 3 + 2];
        } else {
          var hc = heatColor(vi);
          bufH[ih * 4] = hc[0]; bufH[ih * 4 + 1] = hc[1]; bufH[ih * 4 + 2] = hc[2];
        }
        bufH[ih * 4 + 3] = alpha;
      }
    }
    this.commitOverlay(imgDH);
  };

  DenseViewer360.prototype.drawHit = function (pt) {
    var cv = this.hitCanvas, im = this.mainImg;
    var w = im.clientWidth || 560, h = im.clientHeight || 280;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    if (!pt) return;
    var cx = pt.xn * w, cy = pt.yn * h;
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = this.pinned ? "#045b4c" : "#1b1d1f"; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 5.5, cy); ctx.moveTo(cx + 5.5, cy); ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 5.5); ctx.moveTo(cx, cy + 5.5); ctx.lineTo(cx, cy + 12);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 5.5, 0, Math.PI * 2); ctx.stroke();
  };

  // Real-time 360 rectilinear camera projection of RGB panorama + live active overlay
  DenseViewer360.prototype.renderCam = function () {
    if (this.viewMode !== "cam360") return;
    this.camAnglesEl.textContent = "Yaw " + fmtDeg(this.yaw) + " \u00B7 Pitch " + fmtDeg(this.pitch) + " \u00B7 FOV " + Math.round(this.fov) + "\u00B0";
    var erp = this.erpPx;
    if (!erp) return;

    var cv = this.camCanvas, W = cv.width, H = cv.height;
    var ctx = cv.getContext("2d");
    if (!this.camImgD || this.camImgD.width !== W || this.camImgD.height !== H) {
      this.camImgD = ctx.createImageData(W, H);
    }
    var imgD = this.camImgD, out = imgD.data;
    var ew = erp.w, eh = erp.h, ep = erp.data;
    var ov = this.ovBuf, ow = ov ? ov.w : 0, oh = ov ? ov.h : 0, od = ov ? ov.data : null;

    var b = basis(this.yaw, this.pitch);
    var fx = b.f[0], fy = b.f[1], fz = b.f[2];
    var rx = b.r[0], ry = b.r[1], rz = b.r[2];
    var ux = b.u[0], uy = b.u[1], uz = b.u[2];
    var t = Math.tan(this.fov * 0.5 * RAD), aspect = W / H;
    var sxStep = (2 * t * aspect) / W, syStep = (2 * t) / H;

    for (var y = 0; y < H; y++) {
      var Y = t - (y + 0.5) * syStep;
      var rowDx = fx + Y * ux, rowDy = fy + Y * uy, rowDz = fz + Y * uz;
      var rowOff = y * W;
      for (var x = 0; x < W; x++) {
        var X = -t * aspect + (x + 0.5) * sxStep;
        var dx = rowDx + X * rx, dy = rowDy + X * ry, dz = rowDz + X * rz;
        var invL = 1.0 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
        var uNorm = Math.atan2(dx, dz) * INV_2PI + 0.5;
        if (uNorm < 0) uNorm += 1;
        if (uNorm >= 1) uNorm -= 1;
        var vNorm = 0.5 - Math.asin(clamp(dy * invL, -1, 1)) * INV_PI;
        if (vNorm < 0) vNorm = 0;
        if (vNorm > 0.9999) vNorm = 0.9999;

        var ex = (uNorm * ew) | 0; if (ex >= ew) ex = ew - 1;
        var ey = (vNorm * eh) | 0; if (ey >= eh) ey = eh - 1;
        var ei = (ey * ew + ex) * 4;
        var r = ep[ei], g = ep[ei + 1], bl = ep[ei + 2];

        if (od) {
          var ox = (uNorm * ow) | 0; if (ox >= ow) ox = ow - 1;
          var oy = (vNorm * oh) | 0; if (oy >= oh) oy = oh - 1;
          var oi = (oy * ow + ox) * 4;
          var oa = od[oi + 3];
          if (oa > 0) {
            var a = oa / 255.0, ia = 1.0 - a;
            r = (r * ia + od[oi] * a) | 0;
            g = (g * ia + od[oi + 1] * a) | 0;
            bl = (bl * ia + od[oi + 2] * a) | 0;
          }
        }
        var dst = (rowOff + x) * 4;
        out[dst] = r; out[dst + 1] = g; out[dst + 2] = bl; out[dst + 3] = 255;
      }
    }
    ctx.putImageData(imgD, 0, 0);

    // Draw crosshair for pinned or hovered ray if inside camera view
    var pt = this.pinned || this.hoverPt;
    if (pt) {
      var xy = this.erpToCamCanvas(pt.xn, pt.yn);
      if (xy) {
        var cx = xy[0], cy = xy[1];
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = this.pinned ? "#045b4c" : "#1b1d1f"; ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy); ctx.lineTo(cx - 6, cy); ctx.moveTo(cx + 6, cy); ctx.lineTo(cx + 13, cy);
        ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy - 6); ctx.moveTo(cx, cy + 6); ctx.lineTo(cx, cy + 13);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (this.showMinimap) this.renderMinimap();
  };

  DenseViewer360.prototype.renderMinimap = function () {
    var cv = this.minimapCanvas, W = cv.width, H = cv.height;
    var ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, W, H);
    if (this.mainImg.complete && this.mainImg.naturalWidth) {
      ctx.drawImage(this.mainImg, 0, 0, W, H);
    }
    if (this.ovCanvas.width && this.ovCanvas.height) {
      ctx.globalAlpha = 0.72;
      ctx.drawImage(this.ovCanvas, 0, 0, W, H);
      ctx.globalAlpha = 1.0;
    }

    // Draw projected 360 camera frustum outline onto minimap
    var b = basis(this.yaw, this.pitch);
    var t = Math.tan(this.fov * 0.5 * RAD), ta = t * (this.camCanvas.width / this.camCanvas.height);
    var edge = [], n = 16, i;
    for (i = 0; i < n; i++) edge.push([-1 + 2 * i / n, 1]);
    for (i = 0; i < n; i++) edge.push([1, 1 - 2 * i / n]);
    for (i = 0; i < n; i++) edge.push([1 - 2 * i / n, -1]);
    for (i = 0; i <= n; i++) edge.push([-1, -1 + 2 * i / n]);
    var pts = edge.map(function (s) {
      var X = s[0] * ta, Y = s[1] * t;
      var uv = erpUvFromDir(
        b.f[0] + X * b.r[0] + Y * b.u[0],
        b.f[1] + X * b.r[1] + Y * b.u[1],
        b.f[2] + X * b.r[2] + Y * b.u[2]
      );
      return [uv.xn * W, uv.yn * H];
    });
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (i = 1; i < pts.length; i++) {
      if (Math.abs(pts[i][0] - pts[i - 1][0]) > W * 0.45) ctx.moveTo(pts[i][0], pts[i][1]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();

    var pt = this.pinned || this.hoverPt;
    if (pt) {
      ctx.fillStyle = this.pinned ? "#045b4c" : "#ffffff";
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(pt.xn * W, pt.yn * H, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  };

  function buildBreadcrumb(voc, idx) {
    var names = voc.names, parent = voc.parent;
    var chain = [], cur = idx, guard = 0;
    while (cur >= 0 && cur < names.length && guard < 12) {
      chain.push(names[cur]);
      cur = parent[cur];
      guard++;
    }
    chain.reverse();
    // Skip generic root if deeper nodes exist
    if (chain.length > 1) chain.shift();
    return chain.join(" \u203A ");
  }

  function appendBar(parent, label, prob, rgb) {
    var row = el("div", "seaorb-dm360-bar-row", parent);
    var lbl = el("div", "seaorb-dm360-bar-lbl", row);
    var sw = el("span", "seaorb-dm360-swatch", lbl);
    sw.style.backgroundColor = rgb ? rgbCss(rgb) : "#045b4c";
    el("span", "", lbl, label);
    el("span", "seaorb-dm360-bar-pct", row, Math.round(prob * 100) + "%");
    var track = el("div", "seaorb-dm360-bar-track", row);
    var fill = el("div", "seaorb-dm360-bar-fill", track);
    fill.style.width = Math.min(100, Math.round(prob * 100)) + "%";
    fill.style.backgroundColor = rgb ? rgbCss(rgb) : "#045b4c";
  }

  DenseViewer360.prototype.inspect = function (pt) {
    if (!this.dec) return;
    var self = this;
    var gx = clamp(Math.floor(pt.xn * this.GW), 0, this.GW - 1);
    var gy = clamp(Math.floor(pt.yn * this.GH), 0, this.GH - 1);
    var gi = gy * this.GW + gx;

    var vx = clamp(Math.floor(pt.xn * this.VGW), 0, this.VGW - 1);
    var vy = clamp(Math.floor(pt.yn * this.VGH), 0, this.VGH - 1);
    var vi = vy * this.VGW + vx;

    var lon = (pt.xn - 0.5) * 360, lat = (0.5 - pt.yn) * 180;
    this.posTitle.textContent = "Ray (" + fmtDeg(lon) + ", " + fmtDeg(lat) + ")";

    // Living breadcrumb + Top-3 fine bars
    var lf = this.meta.liv_f, lfNames = lf.displayNames || lf.names;
    var decL = this.dec.liv_dec[gi];
    this.livCrumb.textContent = buildBreadcrumb(lf, decL);
    this.livCrumb.style.borderLeftColor = rgbCss(lf.pal[decL] || [4, 91, 76]);
    clear(this.livBars);
    for (var k = 0; k < 3; k++) {
      var lid = this.dec.liv_i[gi * 3 + k], lp = this.dec.liv_p[gi * 3 + k] / 255.0;
      if (k === 0 || lp >= 0.03) appendBar(this.livBars, lfNames[lid], lp, lf.pal[lid]);
    }

    // Substrate breadcrumb + Top-3 fine bars
    var sf = this.meta.sub_f, sfNames = sf.displayNames || sf.names;
    var decS = this.dec.sub_dec[gi];
    this.subCrumb.textContent = buildBreadcrumb(sf, decS);
    this.subCrumb.style.borderLeftColor = rgbCss(sf.pal[decS] || [4, 91, 76]);
    clear(this.subBars);
    for (var s = 0; s < 3; s++) {
      var sid = this.dec.sub_i[gi * 3 + s], sp = this.dec.sub_p[gi * 3 + s] / 255.0;
      if (s === 0 || sp >= 0.03) appendBar(this.subBars, sfNames[sid], sp, sf.pal[sid]);
    }

    // Ecological point attributes
    clear(this.attrRow);
    var a = this.dec.attr, al = this.meta.attr_labels;
    var rs = al.ray_surface[a.ray_surface[vi]] || "";
    var lk = al.living_kind[a.living_kind[vi]] || "";
    var sm = al.substrate_material[a.substrate_material[vi]] || "";
    var sv = al.substrate_visibility[a.substrate_visibility[vi]] || "";
    var gf = this.dec.gf_names[this.dec.gf_i[vi]] || "";
    var gp = al.growth26_presence[a.growth26_presence[vi]] || "";
    var lconf = Math.round((a.living_conf[vi] || 0) / 2.55);
    var sconf = Math.round((a.substrate_conf[vi] || 0) / 2.55);
    var cov = Math.round((a.covered[vi] || 0) / 2.55);

    if (rs) el("span", "seaorb-dm360-attr hi", this.attrRow, "Surface: " + rs);
    if (lk && lk !== "none") el("span", "seaorb-dm360-attr hi", this.attrRow, "Kind: " + lk);
    if (gf && gf !== "none" && gf !== "unknown" && gf !== "not applicable" && gf !== "<other>") {
      el("span", "seaorb-dm360-attr", this.attrRow, "Form: " + gf);
    }
    if (sm) el("span", "seaorb-dm360-attr", this.attrRow, "Material: " + sm);
    if (sv) el("span", "seaorb-dm360-attr", this.attrRow, "Substrate: " + sv);
    if (gp === "present" || gp === "possible") el("span", "seaorb-dm360-attr hi", this.attrRow, "Epibiotic growth: " + gp);
    if (cov >= 45) el("span", "seaorb-dm360-attr", this.attrRow, "Covered: " + cov + "%");
    el("span", "seaorb-dm360-attr", this.attrRow, "Living conf: " + lconf + "%");
    el("span", "seaorb-dm360-attr", this.attrRow, "Sub conf: " + sconf + "%");

    // Clickable semantic descriptions
    function fillPhrases(box, spKey, ret) {
      clear(box);
      for (var r = 0; r < 2; r++) {
        (function () {
          var lidx = ret.i[vi * 2 + r], txt = ret.t[lidx] || "";
          if (!txt) return;
          var sc = Math.max(0, Math.round(((ret.s[vi * 2 + r] / 255.0) * 2.0 - 1.0) * 100));
          var btn = el("button", "seaorb-dm360-phrase", box);
          btn.type = "button";
          btn.title = "Highlight matching regions across this 360\u00B0 dive";
          el("span", "", btn, txt);
          el("span", "seaorb-dm360-phrase-sim", btn, sc + "%");
          btn.addEventListener("click", function () {
            self.customPhrase = self.computePhraseMap(spKey, lidx, txt);
            self.btnClearPhrase.style.display = "";
            self.ddLbl.textContent = "Custom: " + (txt.length > 26 ? txt.slice(0, 24) + "\u2026" : txt);
            if (self.layer !== "ov") self.setLayer("ov");
            else self.renderOverlay();
          });
        })();
      }
    }
    fillPhrases(this.retLocalEl, "l", this.dec.rl);
    fillPhrases(this.retWholeEl, "w", this.dec.rw);

    // Diagnostic cues
    clear(this.diagEl);
    var ldTxt = this.dec.rd_l.t[this.dec.rd_l.i[vi]] || "";
    var sdTxt = this.dec.rd_s.t[this.dec.rd_s.i[vi]] || "";
    if (ldTxt) {
      var d1 = el("div", "seaorb-dm360-diag", this.diagEl);
      el("strong", "", d1, "Living cue: ");
      el("span", "", d1, ldTxt);
    }
    if (sdTxt) {
      var d2 = el("div", "seaorb-dm360-diag", this.diagEl);
      el("strong", "", d2, "Substrate cue: ");
      el("span", "", d2, sdTxt);
    }
  };

  function boot() {
    var figs = document.querySelectorAll("figure.seaorb-densemap360-figure");
    for (var i = 0; i < figs.length; i++) {
      var fig = figs[i];
      var metaNode = fig.querySelector(".seaorb-densemap360-data");
      var ftpl = fig.querySelector("template.seaorb-dm360-frames");
      var dtpl = fig.querySelector("template.seaorb-dm360-data");
      if (!metaNode || !ftpl || !dtpl) continue;
      var meta;
      try { meta = JSON.parse(metaNode.getAttribute("data-densemap360") || "{}"); } catch (e) { continue; }
      var imgs = ftpl.content.querySelectorAll("img");
      var links = dtpl.content.querySelectorAll("a[href]");
      var srcs = [], urls = [];
      for (var j = 0; j < imgs.length; j++) srcs.push(imgs[j].getAttribute("src"));
      for (var k = 0; k < links.length; k++) urls.push(links[k].getAttribute("href"));
      if (!meta.frames || !meta.frames.length || srcs.length !== meta.frames.length || urls.length !== meta.frames.length) continue;
      new DenseViewer360(fig, meta, srcs, urls);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
