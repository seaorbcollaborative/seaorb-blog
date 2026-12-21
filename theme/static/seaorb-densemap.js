/* SeaOrb Blog: turns each {densemap} (theme/seaorb_blog.py) into an interactive
   pixel-level viewer with smooth 256x256 upsampled probability boundaries for
   individual instances, regional anatomy, species and scene segmentation,
   region clusters, optional continuous depth / 3D surface normals / interactive
   clay relighting, semantic color maps, similarity search and concept
   highlighting.

   Our own script, with no outside code. It reads the validated data from the
   figure (<div class="seaorb-densemap-data" data-densemap="...">) and frame
   addresses from <template class="seaorb-densemap-frames">, and hides the
   figure's static fallback image (which stays for print and no-script readers).
   It sets no cookie, stores nothing, fetches nothing and inserts text with
   textContent only. */
(function () {
  "use strict";

  var DEFAULT_LAYERS = [
    ["anat", "Fish anatomy"],
    ["inst", "Fish instances"],
    ["sf21", "Species and scene"],
    ["depth3d", "Depth 3D"],
    ["normals", "3D normals"],
    ["relight", "Clay relight"],
    ["semrgb", "Semantic color"],
    ["rclus", "Region clusters"],
    ["sim", "Similarity map"],
    ["ov", "Concept search"],
    ["fish", "Fish mask"],
    ["bnd", "Edges"]
  ];

  var DEFAULT_LABELS = {
    entity_cap: "Fish",
    entity_low: "fish",
    entity_plural: "fish",
    mask_toggle: "Mask to fish",
    anat_head: "Fish anatomy",
    inst_head: "Individual fish instances",
    scene_head: "Species and scene",
    species_head: "Salmonid species",
    fg_head: "Dedicated fish silhouette mask",
    fg_note: "Dark purple = background; bright yellow = fish foreground probability.",
    bnd_head: "Object edges",
    bnd_note: "Brighter = stronger semantic boundary.",
    whole_label: "Whole object",
    hint: "Move the pointer over the image to inspect any pixel (or steer the virtual light in Clay relight); click to pin a point (Esc clears)."
  };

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

  function fmtName(s) {
    return String(s).replace(/Trout_Char/g, "Trout / Char").replace(/_/g, " ");
  }

  function b64U8(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function b64I8(b64) { return new Int8Array(b64U8(b64).buffer); }
  function b64U16(b64) { return new Uint16Array(b64U8(b64).buffer); }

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
    var lf = null;
    if (pack.l) {
      var li = b64I8(pack.l);
      lf = new Float32Array(li.length);
      for (var j = 0; j < li.length; j++) lf[j] = li[j] * pack.ls;
    }
    return { dim: d, pix: pf, lut: lf };
  }

  // Smooth bilinear upsampling of a square scalar grid (srcN x srcN -> dstN x dstN)
  function bilinearScalar(src, srcN, dstN) {
    var out = new Float32Array(dstN * dstN);
    var scale = srcN / dstN;
    for (var y = 0; y < dstN; y++) {
      var sy = (y + 0.5) * scale - 0.5;
      var y0 = Math.max(0, Math.min(srcN - 1, Math.floor(sy)));
      var y1 = Math.min(srcN - 1, y0 + 1);
      var wy = Math.max(0, Math.min(1, sy - y0));
      var r0 = y0 * srcN, r1 = y1 * srcN, dstRow = y * dstN;
      for (var x = 0; x < dstN; x++) {
        var sx = (x + 0.5) * scale - 0.5;
        var x0 = Math.max(0, Math.min(srcN - 1, Math.floor(sx)));
        var x1 = Math.min(srcN - 1, x0 + 1);
        var wx = Math.max(0, Math.min(1, sx - x0));
        var a = src[r0 + x0] * (1 - wx) + src[r0 + x1] * wx;
        var b = src[r1 + x0] * (1 - wx) + src[r1 + x1] * wx;
        out[dstRow + x] = a * (1 - wy) + b * wy;
      }
    }
    return out;
  }

  function heatColor(v) {
    var s = v / 255.0;
    return [
      Math.min(255, Math.max(0, Math.round(255 * Math.pow(s, 0.72)))),
      Math.min(255, Math.max(0, Math.round(255 * Math.pow(Math.max(0, (s - 0.22) / 0.78), 1.25)))),
      Math.min(255, Math.max(0, Math.round(255 * (0.45 * Math.sin(s * Math.PI) + 0.14 * (1 - s)))))
    ];
  }

  function turboNearWarm(v) {
    var x = Math.min(1.0, Math.max(0.0, 1.0 - v / 255.0));
    var r = 0.13572138 + x * (4.61539260 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943))));
    var g = 0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604))));
    var b = 0.10667330 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))));
    return [
      Math.min(255, Math.max(0, Math.round(r * 255))),
      Math.min(255, Math.max(0, Math.round(g * 255))),
      Math.min(255, Math.max(0, Math.round(b * 255)))
    ];
  }

  function rgbCss(c) {
    return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  }

  function DenseViewer(figure, data, frameSrcs) {
    var self = this;
    this.figure = figure;
    this.data = data;
    this.labels = Object.assign({}, DEFAULT_LABELS, data.labels || {});
    this.layers = (data.layers && data.layers.length) ? data.layers : DEFAULT_LAYERS;
    this.spPal = (data.sp_pal && data.sp_pal.length) ? data.sp_pal : data.sf_pal;
    this.G = data.grid;
    this.VG = data.vgrid;
    this.frameSrcs = frameSrcs;
    this.slot = 0;
    this.modelKey = data.models[0][0];

    var sampleRaw = data.frames[0] && data.frames[0].models ? data.frames[0].models[this.modelKey] : null;
    this.hasGeo = Boolean(sampleRaw && sampleRaw.dep_n && sampleRaw.nrm);
    this.hasVis = Boolean(sampleRaw && sampleRaw.vis && data.vis_names && data.vis_names.length);
    this.hasPhrases = Boolean(sampleRaw && sampleRaw.rl && sampleRaw.rw);

    this.layer = this.layers[0][0];
    this.space = "l";
    this.kClus = 6;
    this.ovIdx = 0;
    this.opacity = this.hasGeo ? 64 : 66;
    this.maskEntity = true;
    this.outlines = true;
    this.instOutlines = true;
    this.instCenters = true;
    this.lightCursor = true;
    this.lightDir = [0.45, 0.45, 0.77];
    this.pinned = null;
    this.hoverPt = null;
    this.isoAnat = null;
    this.isoAnatPin = null;
    this.isoInst = null;
    this.isoInstPin = null;
    this.isoClus = null;
    this.isoClusPin = null;
    this.customPhrase = null;
    this.lastSim = null;
    this.lastClus = null;
    this.clusCache = {};
    this.decCache = {};
    this.dec = null;

    var fallbackImg = figure.querySelector("img");
    if (fallbackImg) fallbackImg.classList.add("seaorb-densemap-fallback");

    var root = el("div", "seaorb-densemap");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "interactive pixel map");
    root.setAttribute("aria-label", fallbackImg ? (fallbackImg.getAttribute("alt") || "Interactive pixel map") : "Interactive pixel map");

    // 1. Frame thumbnails strip
    var thumbs = el("div", "seaorb-dm-thumbs", root);
    this.thumbBtns = data.frames.map(function (fr, idx) {
      var b = el("button", "seaorb-dm-thumb", thumbs);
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

    // 2. Layer + Model bar
    var topBar = el("div", "seaorb-dm-bar", root);
    el("span", "seaorb-dm-label", topBar, "Layer");
    var layerGrp = el("div", "seaorb-dm-group", topBar);
    this.layerBtns = {};
    this.layers.forEach(function (pair) {
      var b = el("button", "seaorb-dm-btn", layerGrp, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.layer ? "true" : "false");
      b.addEventListener("click", function () { self.setLayer(pair[0]); });
      self.layerBtns[pair[0]] = b;
    });

    el("span", "seaorb-dm-spacer", topBar);
    el("span", "seaorb-dm-label", topBar, "Model");
    var modGrp = el("div", "seaorb-dm-group", topBar);
    this.modelBtns = {};
    data.models.forEach(function (pair) {
      var b = el("button", "seaorb-dm-btn", modGrp, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.modelKey ? "true" : "false");
      b.addEventListener("click", function () {
        if (self.modelKey === pair[0]) return;
        self.modelKey = pair[0];
        Object.keys(self.modelBtns).forEach(function (k) {
          self.modelBtns[k].setAttribute("aria-pressed", k === self.modelKey ? "true" : "false");
        });
        self.loadActive();
      });
      self.modelBtns[pair[0]] = b;
    });

    // 3. Contextual sub-controls row
    var sub = el("div", "seaorb-dm-sub", root);

    // Anatomy / Species mask controls
    this.anatWrap = el("div", "seaorb-dm-group", sub);
    var lblMask = el("label", "seaorb-dm-chk", this.anatWrap);
    var chkMask = el("input", "", lblMask);
    chkMask.type = "checkbox"; chkMask.checked = true;
    el("span", "", lblMask, this.labels.mask_toggle);
    chkMask.addEventListener("change", function () { self.maskEntity = chkMask.checked; self.renderOverlay(); });

    var lblOutA = el("label", "seaorb-dm-chk", this.anatWrap);
    var chkOutA = el("input", "", lblOutA);
    chkOutA.type = "checkbox"; chkOutA.checked = true;
    el("span", "", lblOutA, "Outlines");
    chkOutA.addEventListener("change", function () { self.outlines = chkOutA.checked; self.renderOverlay(); });

    // Instance controls
    this.instWrap = el("div", "seaorb-dm-group", sub);
    this.instWrap.style.display = "none";
    var lblInstOut = el("label", "seaorb-dm-chk", this.instWrap);
    var chkInstOut = el("input", "", lblInstOut);
    chkInstOut.type = "checkbox"; chkInstOut.checked = true;
    el("span", "", lblInstOut, "Outlines");
    chkInstOut.addEventListener("change", function () { self.instOutlines = chkInstOut.checked; self.renderOverlay(); });

    var lblInstCtr = el("label", "seaorb-dm-chk", this.instWrap);
    var chkInstCtr = el("input", "", lblInstCtr);
    chkInstCtr.type = "checkbox"; chkInstCtr.checked = true;
    el("span", "", lblInstCtr, "Centers");
    chkInstCtr.addEventListener("change", function () { self.instCenters = chkInstCtr.checked; self.drawHit(self.pinned || self.hoverPt); });

    // Optional Clay relight controls (only when 3D geometry is present)
    this.relightWrap = null;
    if (this.hasGeo) {
      this.relightWrap = el("div", "seaorb-dm-group", sub);
      this.relightWrap.style.display = "none";
      var lblFollow = el("label", "seaorb-dm-chk", this.relightWrap);
      var chkFollow = el("input", "", lblFollow);
      chkFollow.type = "checkbox"; chkFollow.checked = true;
      el("span", "", lblFollow, "Light follows pointer");
      chkFollow.addEventListener("change", function () { self.lightCursor = chkFollow.checked; });

      var azLbl = el("label", "seaorb-dm-range-inline", this.relightWrap);
      el("span", "", azLbl, "Azimuth");
      var azRange = el("input", "", azLbl);
      azRange.type = "range"; azRange.min = "-180"; azRange.max = "180"; azRange.value = "45";
      var azNum = el("span", "seaorb-dm-num", azLbl, "45\u00B0");
      azRange.addEventListener("input", function () {
        var deg = Number(azRange.value);
        azNum.textContent = deg + "\u00B0";
        var rad = deg * Math.PI / 180.0;
        self.lightCursor = false;
        chkFollow.checked = false;
        var lx = Math.cos(rad) * 0.72, ly = Math.sin(rad) * 0.72, lz = 0.70;
        var n = Math.hypot(lx, ly, lz);
        self.lightDir = [lx / n, ly / n, lz / n];
        if (self.layer === "relight") self.renderOverlay();
      });
    }

    // Semantic view controls (Local detail vs Whole object/animal)
    this.spaceWrap = el("div", "seaorb-dm-group", sub);
    this.spaceWrap.style.display = "none";
    el("span", "seaorb-dm-label", this.spaceWrap, "View");
    this.spaceBtns = {};
    [["l", "Local detail"], ["w", this.labels.whole_label]].forEach(function (pair) {
      var b = el("button", "seaorb-dm-btn", self.spaceWrap, pair[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", pair[0] === self.space ? "true" : "false");
      b.addEventListener("click", function () {
        self.space = pair[0];
        Object.keys(self.spaceBtns).forEach(function (k) {
          self.spaceBtns[k].setAttribute("aria-pressed", k === self.space ? "true" : "false");
        });
        self.isoClus = null; self.isoClusPin = null;
        if (self.layer === "rclus") self.ensureClusters();
        else if (self.layer === "sim") {
          var pt = self.pinned || self.hoverPt || { xn: 0.5, yn: 0.5 };
          self.lastSim = self.computeSim(pt.xn, pt.yn, self.space);
          self.renderOverlay();
        } else {
          self.renderOverlay();
        }
      });
      self.spaceBtns[pair[0]] = b;
    });

    // Cluster count controls
    this.clusWrap = el("div", "seaorb-dm-group", sub);
    this.clusWrap.style.display = "none";
    el("span", "seaorb-dm-label", this.clusWrap, "Groups");
    this.kBtns = {};
    [4, 6, 8].forEach(function (kv) {
      var b = el("button", "seaorb-dm-btn", self.clusWrap, String(kv));
      b.type = "button";
      b.setAttribute("aria-pressed", kv === self.kClus ? "true" : "false");
      b.addEventListener("click", function () {
        self.kClus = kv;
        Object.keys(self.kBtns).forEach(function (k) {
          self.kBtns[k].setAttribute("aria-pressed", Number(k) === self.kClus ? "true" : "false");
        });
        self.isoClus = null; self.isoClusPin = null;
        self.ensureClusters();
      });
      self.kBtns[kv] = b;
    });

    // Concept search custom dropdown (no native <select>)
    this.ovWrap = el("div", "seaorb-dm-group", sub);
    this.ovWrap.style.display = "none";
    el("span", "seaorb-dm-label", this.ovWrap, "Concept");
    var dd = el("div", "seaorb-dm-dd", this.ovWrap);
    var ddBtn = el("button", "seaorb-dm-dd-btn", dd);
    ddBtn.type = "button";
    var ddLbl = el("span", "seaorb-dm-dd-lbl", ddBtn, data.concepts[0] || "");
    el("span", "", ddBtn, "\u25BE");
    var ddMenu = el("div", "seaorb-dm-dd-menu", dd);
    this.ovItems = data.concepts.map(function (q, idx) {
      var it = el("div", "seaorb-dm-dd-item", ddMenu, q);
      it.setAttribute("aria-selected", idx === 0 ? "true" : "false");
      it.addEventListener("click", function (ev) {
        ev.stopPropagation();
        self.ovIdx = idx;
        self.customPhrase = null;
        if (self.btnClearPhrase) self.btnClearPhrase.style.display = "none";
        ddLbl.textContent = q;
        self.ovItems.forEach(function (n, j) { n.setAttribute("aria-selected", j === idx ? "true" : "false"); });
        dd.classList.remove("open");
        self.renderOverlay();
      });
      return it;
    });
    ddBtn.addEventListener("click", function (ev) { ev.stopPropagation(); dd.classList.toggle("open"); });
    document.addEventListener("click", function () { dd.classList.remove("open"); });

    this.btnClearPhrase = null;
    if (this.hasPhrases) {
      this.btnClearPhrase = el("button", "seaorb-dm-btn", this.ovWrap, "Clear phrase");
      this.btnClearPhrase.type = "button";
      this.btnClearPhrase.style.display = "none";
      this.btnClearPhrase.addEventListener("click", function () {
        self.customPhrase = null;
        self.btnClearPhrase.style.display = "none";
        self.renderOverlay();
      });
    }

    // Opacity slider
    var opLbl = el("label", "seaorb-dm-range", sub);
    el("span", "", opLbl, "Opacity");
    this.opRange = el("input", "", opLbl);
    this.opRange.type = "range"; this.opRange.min = "0"; this.opRange.max = "100"; this.opRange.value = String(this.opacity);
    this.opNum = el("span", "seaorb-dm-num", opLbl, this.opacity + "%");
    this.opRange.addEventListener("input", function () {
      self.opacity = Number(self.opRange.value);
      self.opNum.textContent = self.opacity + "%";
      self.renderOverlay();
    });

    // 4. Image + overlay + hit canvases
    var stageWrap = el("div", "seaorb-dm-stage-wrap", root);
    var stage = el("div", "seaorb-dm-stage", stageWrap);
    this.mainImg = el("img", "", stage);
    this.mainImg.alt = data.frames[0].title;
    this.ovCanvas = el("canvas", "", stage);
    this.hitCanvas = el("canvas", "seaorb-dm-hit", stage);

    // 5. Legend
    this.legendEl = el("div", "seaorb-dm-legend", root);

    // 6. Two-column readout cards
    var readout = el("div", "seaorb-dm-readout", root);

    var leftCard = el("div", "seaorb-dm-card", readout);
    var leftHead = el("div", "seaorb-dm-card-title", leftCard);
    this.posTitle = el("span", "", leftHead, "Point readout");
    this.pinBadge = el("span", "seaorb-dm-pin", leftHead, "Pinned");
    this.pinBadge.hidden = true;
    this.anatSubhead = el("div", "seaorb-dm-subhead", leftCard, this.labels.anat_head);
    this.anatBars = el("div", "", leftCard);
    el("div", "seaorb-dm-subhead", leftCard, this.labels.scene_head);
    this.sfBars = el("div", "", leftCard);

    var rightCard = el("div", "seaorb-dm-card", readout);
    var rightHead = el("div", "seaorb-dm-card-title", rightCard);
    this.spEmpty = null;
    this.retLocalEl = null;
    this.retWholeEl = null;

    if (this.hasPhrases) {
      this.spWrap = el("div", "", leftCard);
      el("div", "seaorb-dm-subhead", this.spWrap, this.labels.species_head);
      this.spBars = el("div", "", this.spWrap);
      this.attrRow = el("div", "seaorb-dm-attrs", leftCard);

      el("span", "", rightHead, "Semantic descriptions");
      el("span", "seaorb-dm-card-hint", rightHead, "Click to highlight");
      el("div", "seaorb-dm-subhead", rightCard, "At cursor");
      this.retLocalEl = el("div", "", rightCard);
      el("div", "seaorb-dm-subhead", rightCard, this.labels.whole_label);
      this.retWholeEl = el("div", "", rightCard);
      this.metaEl = el("div", "seaorb-dm-meta", rightCard);
    } else {
      this.attrRow = el("div", "seaorb-dm-attrs", leftCard);

      el("span", "", rightHead, this.labels.species_head + " & frame");
      this.spWrap = el("div", "", rightCard);
      el("div", "seaorb-dm-subhead", this.spWrap, "At cursor");
      this.spBars = el("div", "", this.spWrap);
      this.spEmpty = el("div", "seaorb-dm-meta", rightCard,
                        "Move pointer over a " + this.labels.entity_low + " pixel to inspect species probabilities.");
      this.spEmpty.style.borderTop = "none";
      this.spEmpty.style.marginTop = "0";
      this.spEmpty.style.paddingTop = "0";
      this.metaEl = el("div", "seaorb-dm-meta", rightCard);
    }

    el("p", "seaorb-dm-hint", root, this.labels.hint);

    this.mainImg.addEventListener("load", function () { self.drawHit(self.pinned || self.hoverPt); });
    window.addEventListener("resize", function () { self.drawHit(self.pinned || self.hoverPt); });

    function pointFromEvent(ev) {
      var r = self.hitCanvas.getBoundingClientRect();
      var xn = Math.min(0.9999, Math.max(0.0, (ev.clientX - r.left) / Math.max(r.width, 1)));
      var yn = Math.min(0.9999, Math.max(0.0, (ev.clientY - r.top) / Math.max(r.height, 1)));
      return { xn: xn, yn: yn, gx: Math.min(self.G - 1, Math.floor(xn * self.G)), gy: Math.min(self.G - 1, Math.floor(yn * self.G)) };
    }

    this.hitCanvas.addEventListener("mousemove", function (ev) {
      if (!self.dec) return;
      var pt = pointFromEvent(ev);
      self.hoverPt = pt;
      if (self.hasGeo && self.layer === "relight" && self.lightCursor) {
        var lx = (pt.xn - 0.5) * 1.8, ly = -(pt.yn - 0.5) * 1.8, lz = 0.85;
        var n = Math.hypot(lx, ly, lz);
        self.lightDir = [lx / n, ly / n, lz / n];
        self.renderOverlay();
      }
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
      var pt = pointFromEvent(ev);
      if (self.pinned && Math.abs(self.pinned.gx - pt.gx) <= 1 && Math.abs(self.pinned.gy - pt.gy) <= 1) {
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

    root.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        self.pinned = null; self.pinBadge.hidden = true;
        self.isoAnat = null; self.isoAnatPin = null;
        self.isoInst = null; self.isoInstPin = null;
        self.isoClus = null; self.isoClusPin = null;
        self.drawHit(self.hoverPt);
        if (self.layer === "anat" || self.layer === "inst" || self.layer === "rclus") self.renderOverlay();
      }
    });

    var caption = figure.querySelector("figcaption");
    if (caption) figure.insertBefore(root, caption);
    else figure.appendChild(root);
    figure.classList.add("seaorb-densemap-live");

    this.selectSlot(0);
  }

  DenseViewer.prototype.selectSlot = function (idx) {
    this.slot = idx;
    this.pinned = null; this.pinBadge.hidden = true;
    this.isoAnat = null; this.isoAnatPin = null;
    this.isoInst = null; this.isoInstPin = null;
    this.isoClus = null; this.isoClusPin = null;
    this.customPhrase = null;
    if (this.btnClearPhrase) this.btnClearPhrase.style.display = "none";
    this.thumbBtns.forEach(function (b, j) { b.setAttribute("aria-pressed", j === idx ? "true" : "false"); });
    var fr = this.data.frames[idx];
    this.mainImg.src = this.frameSrcs[idx] || "";
    this.mainImg.alt = fr.title;
    this.loadActive();
  };

  DenseViewer.prototype.decodeModel = function (slot, mkey) {
    var ck = slot + ":" + mkey;
    if (this.decCache[ck]) return this.decCache[ck];
    var raw = this.data.frames[slot].models[mkey];
    var N256 = 256 * 256;
    var fgRaw = raw.fg || raw.fish;
    var dec = {
      raw: raw,
      sf_i: b64U8(raw.sf_i), sf_p: b64U8(raw.sf_p),
      sp_i: b64U8(raw.sp_i), sp_p: b64U8(raw.sp_p),
      fg: b64U8(fgRaw),
      inst: b64U8(raw.inst),
      ctrs: raw.ctrs || [],
      an_i: b64U8(raw.an_i), an_p: b64U8(raw.an_p),
      an_256: raw.an_256 ? rleDecodeU8(raw.an_256, N256) : null,
      fg_256: raw.fg_256 ? rleDecodeU8(raw.fg_256, N256) : null,
      in_256: raw.in_256 ? rleDecodeU8(raw.in_256, N256) : null,
      sf_256: raw.sf_256 ? rleDecodeU8(raw.sf_256, N256) : null,
      sp_256: raw.sp_256 ? rleDecodeU8(raw.sp_256, N256) : null,
      bnd: b64U8(raw.bnd),
      dep_n: raw.dep_n ? b64U8(raw.dep_n) : null,
      nrm: raw.nrm ? b64U8(raw.nrm) : null,
      vis: raw.vis ? b64U8(raw.vis) : null,
      srgb: { l: b64U8(raw.srgb_l), w: b64U8(raw.srgb_w) },
      rl: raw.rl ? { t: raw.rl.t, i: b64U16(raw.rl.i), s: b64U8(raw.rl.s) } : null,
      rw: raw.rw ? { t: raw.rw.t, i: b64U16(raw.rw.i), s: b64U8(raw.rw.s) } : null,
      vec: { l: unpackVec(raw.vl), w: unpackVec(raw.vw) },
      ov: raw.ov.map(b64U8),
      nrmUp: null
    };
    this.decCache[ck] = dec;
    return dec;
  };

  DenseViewer.prototype.getSmoothNormals = function () {
    if (this.dec.nrmUp) return this.dec.nrmUp;
    var G = this.G, M = 192, N = M * M, nrm = this.dec.nrm;
    var rx = new Float32Array(G * G), ry = new Float32Array(G * G), rz = new Float32Array(G * G);
    for (var i = 0; i < G * G; i++) {
      rx[i] = nrm[i * 3] / 127.5 - 1.0;
      ry[i] = nrm[i * 3 + 1] / 127.5 - 1.0;
      rz[i] = nrm[i * 3 + 2] / 127.5 - 1.0;
    }
    var ux = bilinearScalar(rx, G, M), uy = bilinearScalar(ry, G, M), uz = bilinearScalar(rz, G, M);
    for (var j = 0; j < N; j++) {
      var ln = Math.hypot(ux[j], uy[j], uz[j]) || 1.0;
      ux[j] /= ln; uy[j] /= ln; uz[j] /= ln;
    }
    this.dec.nrmUp = { N: M, nx: ux, ny: uy, nz: uz };
    return this.dec.nrmUp;
  };

  DenseViewer.prototype.loadActive = function () {
    this.clusCache = {};
    this.lastClus = null;
    this.lastSim = null;
    this.customPhrase = null;
    if (this.btnClearPhrase) this.btnClearPhrase.style.display = "none";
    this.dec = this.decodeModel(this.slot, this.modelKey);
    var fr = this.data.frames[this.slot];
    var r = this.dec.raw;
    var nEnt = (this.dec.ctrs || []).length;
    var pctVal = r.fg_pct !== undefined ? r.fg_pct : r.fish_pct;
    var entUnit = nEnt === 1 ? (this.labels.entity_low + " instance") : (this.labels.entity_low + " instances");
    var medTail = r.med ? (", " + r.med + ".") : ".";
    var spStr = r.sp_sum.length
      ? r.sp_sum.map(function (x) { return fmtName(x[0]) + " " + Math.round(x[1] * 100) + "%"; }).join(" \u00B7 ")
      : "none prominent";
    clear(this.metaEl);
    el("div", "", this.metaEl, fr.title + " \u2014 " + nEnt + " " + entUnit + ", " + pctVal + "% coverage" + medTail);
    el("div", "", this.metaEl, "Frame species: " + spStr + ".");
    el("div", "", this.metaEl, "Photo: " + fr.licence + " \u00B7 " + fr.credit);

    if (this.layer === "rclus") this.ensureClusters();
    else if (this.layer === "sim") {
      this.lastSim = this.computeSim(0.5, 0.5, this.space);
      this.renderOverlay();
    } else {
      this.renderOverlay();
    }
    var initPt = { xn: 0.5, yn: 0.5, gx: Math.floor(this.G / 2), gy: Math.floor(this.G / 2) };
    if (!this.hasPhrases && this.dec.ctrs && this.dec.ctrs.length) {
      var cx0 = this.dec.ctrs[0][1], cy0 = this.dec.ctrs[0][2];
      initPt = { xn: cx0, yn: cy0, gx: Math.min(this.G - 1, Math.floor(cx0 * this.G)), gy: Math.min(this.G - 1, Math.floor(cy0 * this.G)) };
    }
    this.inspect(this.pinned || initPt);
    this.drawHit(this.pinned || this.hoverPt);
  };

  DenseViewer.prototype.setOpacityUI = function (val) {
    this.opacity = val;
    this.opRange.value = String(val);
    this.opNum.textContent = val + "%";
  };

  DenseViewer.prototype.setLayer = function (mode) {
    var self = this;
    this.layer = mode;
    this.isoAnat = null; this.isoAnatPin = null;
    this.isoInst = null; this.isoInstPin = null;
    this.isoClus = null; this.isoClusPin = null;
    Object.keys(this.layerBtns).forEach(function (k) {
      self.layerBtns[k].setAttribute("aria-pressed", k === mode ? "true" : "false");
    });

    if ((mode === "depth3d" || mode === "normals" || mode === "relight") && this.opacity < 84) {
      this.setOpacityUI(90);
    } else if ((mode === "anat" || mode === "inst" || mode === "sf21" || mode === "spmap") && this.opacity > 78) {
      this.setOpacityUI(this.hasGeo ? 64 : 66);
    }

    var isSem = (mode === "semrgb" || mode === "rclus" || mode === "sim");
    this.anatWrap.style.display = (mode === "anat" || mode === "spmap") ? "inline-flex" : "none";
    this.instWrap.style.display = mode === "inst" ? "inline-flex" : "none";
    if (this.relightWrap) this.relightWrap.style.display = mode === "relight" ? "inline-flex" : "none";
    this.spaceWrap.style.display = isSem ? "inline-flex" : "none";
    this.clusWrap.style.display = mode === "rclus" ? "inline-flex" : "none";
    this.ovWrap.style.display = mode === "ov" ? "inline-flex" : "none";

    if (mode === "rclus") this.ensureClusters();
    else if (mode === "sim") {
      var pt = this.pinned || this.hoverPt || { xn: 0.5, yn: 0.5 };
      this.lastSim = this.computeSim(pt.xn, pt.yn, this.space);
      this.renderOverlay();
    } else {
      this.renderOverlay();
    }
    this.drawHit(this.pinned || this.hoverPt);
    if (this.pinned || this.hoverPt) this.inspect(this.pinned || this.hoverPt);
  };

  DenseViewer.prototype.computeSim = function (xn, yn, sp) {
    var VG = this.VG, N = VG * VG;
    var vx = Math.min(VG - 1, Math.floor(xn * VG)), vy = Math.min(VG - 1, Math.floor(yn * VG));
    var e = this.dec.vec[sp], D = e.dim, pix = e.pix, offQ = (vy * VG + vx) * D;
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
    var lo = sorted[Math.floor(N * 0.02)], hi = sorted[N - 1], span = Math.max(hi - lo, 1e-4);
    var u8 = new Uint8Array(N), rawU8 = new Uint8Array(N);
    for (var j = 0; j < N; j++) {
      u8[j] = Math.max(0, Math.min(255, Math.round((sims[j] - lo) / span * 255)));
      rawU8[j] = Math.max(0, Math.min(255, Math.round((sims[j] + 1.0) * 0.5 * 255)));
    }
    return { space: sp, u8: u8, rawU8: rawU8 };
  };

  DenseViewer.prototype.computePhraseMap = function (sp, lidx, phraseText) {
    var VG = this.VG, N = VG * VG;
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
    var lo = sorted[Math.floor(N * 0.02)], hi = sorted[Math.floor(N * 0.99)], span = Math.max(hi - lo, 1e-4);
    var u8 = new Uint8Array(N);
    for (var j = 0; j < N; j++) u8[j] = Math.max(0, Math.min(255, Math.round((sims[j] - lo) / span * 255)));
    return { space: sp, phrase: phraseText, u8: u8 };
  };

  DenseViewer.prototype.ensureClusters = function () {
    var key = this.space + ":" + this.kClus;
    if (!this.clusCache[key]) this.clusCache[key] = this.computeClusters(this.space, this.kClus);
    this.lastClus = this.clusCache[key];
    this.renderOverlay();
  };

  DenseViewer.prototype.computeClusters = function (sp, K) {
    var VG = this.VG, N = VG * VG;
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

    for (var it = 0; it < 15; it++) {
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

    var OUTN = 256, OUTN2 = OUTN * OUTN;
    var bestVal256 = new Float32Array(OUTN2);
    bestVal256.fill(-1e9);
    var labels256 = new Uint8Array(OUTN2);
    var simK = new Float32Array(N);
    for (var nc = 0; nc < K; nc++) {
      var oc = order[nc];
      if (counts[oc] === 0) continue;
      var co3 = oc * D;
      for (i = 0; i < N; i++) {
        var oi3 = i * D, dot3 = 0;
        for (d = 0; d < D; d++) dot3 += X[oi3 + d] * C[co3 + d];
        simK[i] = dot3;
      }
      var up = bilinearScalar(simK, VG, OUTN);
      for (var p = 0; p < OUTN2; p++) {
        if (up[p] > bestVal256[p]) { bestVal256[p] = up[p]; labels256[p] = nc; }
      }
    }

    var pal = this.data.clus_pal;
    var retObj = sp === "l" ? this.dec.rl : this.dec.rw;
    var lutTxt = (this.hasPhrases && retObj && retObj.t && e.lut) ? retObj.t : null;
    var clusters = [];
    for (var nc2 = 0; nc2 < K; nc2++) {
      var oc2 = order[nc2], cnt = counts[oc2];
      if (cnt === 0) continue;
      var entry = {
        id: nc2,
        pct: Math.round(1000 * cnt / N) / 10,
        label: "Region " + (nc2 + 1),
        color: pal[nc2 % pal.length]
      };
      if (lutTxt) {
        var co2 = oc2 * D, bestP = 0, bestPS = -1e9, lutF = e.lut, nLut = lutTxt.length;
        for (var q = 0; q < nLut; q++) {
          var po = q * D, dp = 0, np2 = 0;
          for (d = 0; d < D; d++) { dp += lutF[po + d] * C[co2 + d]; np2 += lutF[po + d] * lutF[po + d]; }
          var sim = dp / Math.sqrt(Math.max(np2, 1e-8));
          if (sim > bestPS) { bestPS = sim; bestP = q; }
        }
        entry.phrase = lutTxt[bestP] || "region";
      }
      clusters.push(entry);
    }
    return { space: sp, k: K, size: OUTN, labels: labels256, clusters: clusters };
  };

  DenseViewer.prototype.updateSimLegend = function (pt) {
    clear(this.legendEl);
    var hd = el("div", "seaorb-dm-legend-head", this.legendEl,
                "Similarity map (" + (this.space === "l" ? "local detail" : this.labels.whole_label.toLowerCase()) + ")");
    var msg = this.pinned ? "Pinned anchor; brighter pixels match more closely." : "Brighter pixels match the pointer more closely.";
    if (this.pinned && pt && this.lastSim) {
      var VG = this.VG;
      var vx = Math.min(VG - 1, Math.floor(pt.xn * VG)), vy = Math.min(VG - 1, Math.floor(pt.yn * VG));
      var sc = Math.max(0, Math.round(((this.lastSim.rawU8[vy * VG + vx] / 255.0) * 2.0 - 1.0) * 100));
      msg += " Anchor-to-pointer match: " + sc + "%.";
    }
    el("span", "seaorb-dm-legend-note", hd, msg);
  };

  DenseViewer.prototype.renderOverlay = function () {
    if (!this.dec) return;
    var self = this, mode = this.layer, G = this.G, VG = this.VG;
    var alpha = Math.round(this.opacity * 2.55);
    var cv = this.ovCanvas, leg = this.legendEl;

    // 1. Smooth 256x256 Individual Instances
    if (mode === "inst") {
      var N0 = this.dec.in_256 ? 256 : G;
      var instArr = this.dec.in_256 || this.dec.inst;
      cv.width = N0; cv.height = N0;
      var ctx0 = cv.getContext("2d"), imgD0 = ctx0.createImageData(N0, N0), buf0 = imgD0.data;
      var pal0 = this.data.inst_pal, outl0 = this.instOutlines;
      var isoI = this.isoInst !== null ? this.isoInst : this.isoInstPin;
      for (var y0 = 0; y0 < N0; y0++) {
        var r0 = y0 * N0;
        for (var x0 = 0; x0 < N0; x0++) {
          var idx0 = r0 + x0, iid = instArr[idx0];
          if (iid === 0) continue;
          var isEdge0 = outl0 && (
            (x0 + 1 < N0 && instArr[idx0 + 1] !== iid) ||
            (x0 > 0 && instArr[idx0 - 1] !== iid) ||
            (y0 + 1 < N0 && instArr[idx0 + N0] !== iid) ||
            (y0 > 0 && instArr[idx0 - N0] !== iid)
          );
          var o0 = idx0 * 4;
          if (isEdge0) {
            buf0[o0]=10; buf0[o0+1]=16; buf0[o0+2]=22; buf0[o0+3]=Math.min(255, alpha + 95);
          } else {
            var col0 = pal0[(iid - 1) % pal0.length];
            var a0 = (isoI === null || isoI === iid) ? alpha : Math.round(alpha * 0.14);
            buf0[o0]=col0[0]; buf0[o0+1]=col0[1]; buf0[o0+2]=col0[2]; buf0[o0+3]=a0;
          }
        }
      }
      ctx0.putImageData(imgD0, 0, 0);
      clear(leg);
      var ctrs = this.dec.ctrs || [];
      var hd0 = el("div", "seaorb-dm-legend-head", leg,
                   this.labels.inst_head + " (" + ctrs.length + " detected)");
      el("span", "seaorb-dm-legend-note", hd0,
         ctrs.length ? ("Hover a " + this.labels.entity_low + " chip to spotlight; click to lock.")
                     : ("No " + this.labels.entity_low + " instances detected in this frame."));
      if (ctrs.length) {
        var chips0 = el("div", "seaorb-dm-chips", leg);
        ctrs.slice(0, 14).forEach(function (c) {
          var cid = c[0], area = c[3], spTxt = c.length > 4 && c[4] ? (" \u00B7 " + c[4]) : "";
          var ch = el("span", "seaorb-dm-chip interactive" + (self.isoInstPin === cid ? " locked" : ""), chips0);
          var sw = el("span", "seaorb-dm-swatch", ch); sw.style.backgroundColor = rgbCss(pal0[(cid - 1) % pal0.length]);
          el("span", "", ch, self.labels.entity_cap + " #" + cid + " (" + area + "%" + spTxt + ")");
          ch.addEventListener("mouseenter", function () { self.isoInst = cid; self.renderOverlay(); self.drawHit(self.pinned || self.hoverPt); });
          ch.addEventListener("mouseleave", function () { self.isoInst = null; self.renderOverlay(); self.drawHit(self.pinned || self.hoverPt); });
          ch.addEventListener("click", function () { self.isoInstPin = (self.isoInstPin === cid) ? null : cid; self.renderOverlay(); self.drawHit(self.pinned || self.hoverPt); });
        });
        if (ctrs.length > 14) el("span", "seaorb-dm-chip", chips0, "+" + (ctrs.length - 14) + " more");
      }
      return;
    }

    // 2. Smooth 256x256 Anatomy OR Species Map (masked to foreground silhouette)
    if (mode === "anat" || mode === "spmap") {
      var isSp = (mode === "spmap");
      var src256 = isSp ? this.dec.sp_256 : this.dec.an_256;
      var use256 = Boolean(src256 && this.dec.fg_256);
      var Na = use256 ? 256 : G, nPix = Na * Na;
      cv.width = Na; cv.height = Na;
      var ctx = cv.getContext("2d"), imgD = ctx.createImageData(Na, Na), buf = imgD.data;
      var pal = isSp ? this.spPal : this.data.anat_pal;
      var names = isSp ? this.data.sp_names : this.data.anat_names;
      var mEnt = this.maskEntity, outl = this.outlines;
      var iso = isSp ? null : (this.isoAnat !== null ? this.isoAnat : this.isoAnatPin);
      var counts = new Array(names.length).fill(0), fgTot = 0;
      var cellId = new Int8Array(nPix);
      var fgArr = use256 ? this.dec.fg_256 : this.dec.fg;

      for (var k = 0; k < nPix; k++) {
        var gateVal = use256 ? fgArr[k] : Math.round(Math.min(1.0, Math.max(0.0, (fgArr[k] / 255.0 - 0.30) / 0.25)) * 255);
        if (mEnt && gateVal === 0) {
          cellId[k] = -1;
        } else {
          var idK = use256 ? src256[k] : (isSp ? this.dec.sp_i[k * 3] : this.dec.an_i[k * 2]);
          cellId[k] = idK;
          if (!mEnt || gateVal >= 96) { counts[idK]++; fgTot++; }
        }
      }
      for (var y = 0; y < Na; y++) {
        var row = y * Na;
        for (var x = 0; x < Na; x++) {
          var idx = row + x, id = cellId[idx];
          if (id < 0) continue;
          var gate = mEnt ? (use256 ? (fgArr[idx] / 255.0) : Math.min(1.0, Math.max(0.0, (fgArr[idx] / 255.0 - 0.30) / 0.25))) : 1.0;
          var isEdge = outl && (
            (x + 1 < Na && cellId[idx + 1] !== id) ||
            (y + 1 < Na && cellId[idx + Na] !== id)
          );
          var o = idx * 4;
          if (isEdge) {
            buf[o]=10; buf[o+1]=16; buf[o+2]=22; buf[o+3]=Math.min(255, Math.round((alpha + 90) * gate));
          } else {
            var col = pal[id] || [180, 180, 180], baseA = Math.round(alpha * gate);
            var aCell = (iso === null || iso === id) ? baseA : Math.round(baseA * 0.14);
            buf[o]=col[0]; buf[o+1]=col[1]; buf[o+2]=col[2]; buf[o+3]=aCell;
          }
        }
      }
      ctx.putImageData(imgD, 0, 0);
      clear(leg);
      if (isSp) {
        var hdSp = el("div", "seaorb-dm-legend-head", leg, this.labels.species_head + " (per-pixel map)");
        el("span", "seaorb-dm-legend-note", hdSp, "Species probability varies spatially across fin, flank and splash edges.");
        var chipsSp = el("div", "seaorb-dm-chips", leg);
        names.forEach(function (nm, sid2) {
          if (counts[sid2] === 0) return;
          var pct = fgTot > 0 ? Math.round(100 * counts[sid2] / fgTot) : 0;
          if (pct === 0 && counts[sid2] < 8) return;
          var ch = el("span", "seaorb-dm-chip", chipsSp);
          var sw = el("span", "seaorb-dm-swatch", ch); sw.style.backgroundColor = rgbCss(pal[sid2]);
          el("span", "", ch, fmtName(nm) + " " + pct + "%");
        });
      } else {
        var hd = el("div", "seaorb-dm-legend-head", leg, this.labels.anat_head + " (" + names.length + " regions)");
        el("span", "seaorb-dm-legend-note", hd, "Hover a part to spotlight; click to lock.");
        var chips = el("div", "seaorb-dm-chips", leg);
        names.forEach(function (nm, aid2) {
          var ch = el("span", "seaorb-dm-chip interactive" + (self.isoAnatPin === aid2 ? " locked" : "") + (counts[aid2] === 0 ? " dim" : ""), chips);
          var sw = el("span", "seaorb-dm-swatch", ch); sw.style.backgroundColor = rgbCss(pal[aid2]);
          var pct = fgTot > 0 ? Math.round(100 * counts[aid2] / fgTot) : 0;
          el("span", "", ch, nm + " " + pct + "%");
          ch.addEventListener("mouseenter", function () { self.isoAnat = aid2; self.renderOverlay(); });
          ch.addEventListener("mouseleave", function () { self.isoAnat = null; self.renderOverlay(); });
          ch.addEventListener("click", function () { self.isoAnatPin = (self.isoAnatPin === aid2) ? null : aid2; self.renderOverlay(); });
        });
      }
      return;
    }

    // 3. Smooth 256x256 Species / Scene Segmentation
    if (mode === "sf21") {
      var Ns = this.dec.sf_256 ? 256 : G;
      var sfArr = this.dec.sf_256;
      var sfPal = this.data.sf_pal;
      cv.width = Ns; cv.height = Ns;
      var ctxS = cv.getContext("2d"), imgDS = ctxS.createImageData(Ns, Ns), bufS = imgDS.data;
      var present = {};
      for (var ys = 0; ys < Ns; ys++) {
        var rs = ys * Ns;
        for (var xs = 0; xs < Ns; xs++) {
          var is = rs + xs;
          var cls = sfArr ? sfArr[is] : this.dec.sf_i[is * 2];
          present[cls] = true;
          var isEdgeS = sfArr && (
            (xs + 1 < Ns && sfArr[is + 1] !== cls) ||
            (ys + 1 < Ns && sfArr[is + Ns] !== cls)
          );
          var os = is * 4;
          if (isEdgeS) {
            bufS[os]=12; bufS[os+1]=20; bufS[os+2]=26; bufS[os+3]=Math.min(255, alpha + 55);
          } else {
            var cs = sfPal[cls];
            bufS[os]=cs[0]; bufS[os+1]=cs[1]; bufS[os+2]=cs[2]; bufS[os+3]=alpha;
          }
        }
      }
      ctxS.putImageData(imgDS, 0, 0);
      clear(leg);
      el("div", "seaorb-dm-legend-head", leg, this.labels.scene_head + " classes present in this frame");
      var chips3 = el("div", "seaorb-dm-chips", leg);
      this.data.sf_names.forEach(function (nm, ci) {
        if (!present[ci]) return;
        var ch = el("span", "seaorb-dm-chip", chips3);
        var sw = el("span", "seaorb-dm-swatch", ch); sw.style.backgroundColor = rgbCss(sfPal[ci]);
        el("span", "", ch, fmtName(nm));
      });
      return;
    }

    // 4. Smooth 256x256 Semantic Region Clusters
    if (mode === "rclus") {
      if (!this.lastClus) this.ensureClusters();
      var Nc = this.lastClus.size, lbls = this.lastClus.labels;
      cv.width = Nc; cv.height = Nc;
      var ctx2 = cv.getContext("2d"), imgD2 = ctx2.createImageData(Nc, Nc), buf2 = imgD2.data;
      var isoC = this.isoClus !== null ? this.isoClus : this.isoClusPin;
      var colMap = {}; this.lastClus.clusters.forEach(function (c) { colMap[c.id] = c.color; });
      for (var yc = 0; yc < Nc; yc++) {
        var rc = yc * Nc;
        for (var xc = 0; xc < Nc; xc++) {
          var ic = rc + xc, cid = lbls[ic];
          var isEdgeC = (xc + 1 < Nc && lbls[ic + 1] !== cid) || (yc + 1 < Nc && lbls[ic + Nc] !== cid);
          var o2 = ic * 4;
          if (isEdgeC) {
            buf2[o2]=10; buf2[o2+1]=16; buf2[o2+2]=22; buf2[o2+3]=Math.min(255, alpha + 80);
          } else {
            var c2 = colMap[cid] || [160, 160, 160];
            var a2 = (isoC === null || isoC === cid) ? alpha : Math.round(alpha * 0.14);
            buf2[o2]=c2[0]; buf2[o2+1]=c2[1]; buf2[o2+2]=c2[2]; buf2[o2+3]=a2;
          }
        }
      }
      ctx2.putImageData(imgD2, 0, 0);
      clear(leg);
      var hd2 = el("div", "seaorb-dm-legend-head", leg, "Region clusters (" + this.lastClus.k + " groups)");
      el("span", "seaorb-dm-legend-note", hd2, "Hover a group to isolate; click to lock.");
      var chips2 = el("div", "seaorb-dm-chips", leg);
      this.lastClus.clusters.forEach(function (cl) {
        var ch = el("span", "seaorb-dm-chip interactive" + (self.isoClusPin === cl.id ? " locked" : ""), chips2);
        var sw = el("span", "seaorb-dm-swatch", ch); sw.style.backgroundColor = rgbCss(cl.color);
        if (cl.phrase) {
          ch.title = cl.phrase;
          var txt = cl.phrase.length > 36 ? cl.phrase.slice(0, 34) + "\u2026" : cl.phrase;
          el("span", "", ch, cl.pct + "% " + txt);
        } else {
          el("span", "", ch, cl.label + " (" + cl.pct + "%)");
        }
        ch.addEventListener("mouseenter", function () { self.isoClus = cl.id; self.renderOverlay(); });
        ch.addEventListener("mouseleave", function () { self.isoClus = null; self.renderOverlay(); });
        ch.addEventListener("click", function () { self.isoClusPin = (self.isoClusPin === cl.id) ? null : cl.id; self.renderOverlay(); });
      });
      return;
    }

    // 5. Optional 3D Clay Relight & Normals + Semantic Color RGB
    clear(leg);
    if (mode === "relight" && this.dec.nrm) {
      var sn = this.getSmoothNormals(), Mr = sn.N, Nr = Mr * Mr;
      cv.width = Mr; cv.height = Mr;
      var ctxR = cv.getContext("2d"), imgDR = ctxR.createImageData(Mr, Mr), bufR = imgDR.data;
      var lx = this.lightDir[0], ly = this.lightDir[1], lz = this.lightDir[2];
      var hx = lx, hy = ly, hz = lz + 1.0, hn = Math.hypot(hx, hy, hz) || 1.0;
      var hxn = hx / hn, hyn = hy / hn, hzn = hz / hn;
      for (var ir = 0; ir < Nr; ir++) {
        var diff = Math.max(0.0, sn.nx[ir] * lx + sn.ny[ir] * ly + sn.nz[ir] * lz);
        var spec = Math.pow(Math.max(0.0, sn.nx[ir] * hxn + sn.ny[ir] * hyn + sn.nz[ir] * hzn), 16.0) * 0.28;
        var shade = Math.min(1.0, 0.16 + 0.80 * diff + spec);
        bufR[ir*4]=Math.round(shade * 238); bufR[ir*4+1]=Math.round(shade * 233); bufR[ir*4+2]=Math.round(shade * 225); bufR[ir*4+3]=alpha;
      }
      ctxR.putImageData(imgDR, 0, 0);
      var hR = el("div", "seaorb-dm-legend-head", leg, "Interactive 3D clay relighting");
      el("span", "seaorb-dm-legend-note", hR, "Shaded live from predicted 3D normals; light dir (" + lx.toFixed(2) + ", " + ly.toFixed(2) + ", " + lz.toFixed(2) + ").");
      return;
    }

    if (mode === "normals" && this.dec.nrm) {
      var snN = this.getSmoothNormals(), Mn = snN.N, Nn = Mn * Mn;
      cv.width = Mn; cv.height = Mn;
      var ctxN = cv.getContext("2d"), imgDN = ctxN.createImageData(Mn, Mn), bufN = imgDN.data;
      for (var inr = 0; inr < Nn; inr++) {
        bufN[inr*4]   = Math.min(255, Math.max(0, Math.round((snN.nx[inr] * 0.5 + 0.5) * 255)));
        bufN[inr*4+1] = Math.min(255, Math.max(0, Math.round((snN.ny[inr] * 0.5 + 0.5) * 255)));
        bufN[inr*4+2] = Math.min(255, Math.max(0, Math.round((snN.nz[inr] * 0.5 + 0.5) * 255)));
        bufN[inr*4+3] = alpha;
      }
      ctxN.putImageData(imgDN, 0, 0);
      var hN = el("div", "seaorb-dm-legend-head", leg, "Camera-space 3D surface normals");
      el("span", "seaorb-dm-legend-note", hN, "R = +X right, G = +Y up, B = +Z toward camera; hover any pixel to read its unit normal.");
      return;
    }

    if (mode === "semrgb") {
      cv.width = G; cv.height = G;
      var ctxC = cv.getContext("2d"), imgDC = ctxC.createImageData(G, G), bufC = imgDC.data;
      var srcRgb = this.dec.srgb[this.space];
      for (var ic2 = 0; ic2 < G * G; ic2++) {
        bufC[ic2*4]=srcRgb[ic2*3]; bufC[ic2*4+1]=srcRgb[ic2*3+1]; bufC[ic2*4+2]=srcRgb[ic2*3+2]; bufC[ic2*4+3]=alpha;
      }
      ctxC.putImageData(imgDC, 0, 0);
      var hS = el("div", "seaorb-dm-legend-head", leg, "Semantic color (" + (this.space === "l" ? "local detail" : this.labels.whole_label.toLowerCase()) + ")");
      el("span", "seaorb-dm-legend-note", hS, "Similar semantic structures share hues; transitions mark region boundaries.");
      return;
    }

    // 6. Scalar heatmaps smoothly interpolated to 192x192 BEFORE colormap lookup
    var Mh = 192, Nh = Mh * Mh;
    cv.width = Mh; cv.height = Mh;
    var ctxH = cv.getContext("2d"), imgDH = ctxH.createImageData(Mh, Mh), bufH = imgDH.data;
    var srcArr = null, srcN = G, useTurbo = false;
    if (mode === "depth3d" && this.dec.dep_n) {
      srcArr = this.dec.dep_n; srcN = G; useTurbo = true;
      var hD = el("div", "seaorb-dm-legend-head", leg, "Continuous relative depth");
      el("span", "seaorb-dm-legend-note", hD, "Warm red/yellow = nearer camera; green = midground; cool blue = farther away (relative per frame).");
    } else if (mode === "fg" || mode === "fish" || mode === "bnd") {
      var isFg = (mode === "fg" || mode === "fish");
      srcArr = isFg ? this.dec.fg : this.dec.bnd; srcN = G;
      var hF = el("div", "seaorb-dm-legend-head", leg, isFg ? this.labels.fg_head : this.labels.bnd_head);
      el("span", "seaorb-dm-legend-note", hF, isFg ? this.labels.fg_note : this.labels.bnd_note);
    } else if (mode === "ov") {
      srcArr = this.customPhrase ? this.customPhrase.u8 : this.dec.ov[this.ovIdx]; srcN = VG;
      var hO = el("div", "seaorb-dm-legend-head", leg, this.customPhrase ? "Highlighted description" : "Concept search");
      el("span", "seaorb-dm-legend-note", hO, "\"" + (this.customPhrase ? this.customPhrase.phrase : this.data.concepts[this.ovIdx]) + "\"");
    } else if (mode === "sim") {
      srcArr = this.lastSim ? this.lastSim.u8 : null; srcN = VG;
      this.updateSimLegend(this.hoverPt);
    }
    if (srcArr) {
      var upH = bilinearScalar(srcArr, srcN, Mh);
      for (var ih = 0; ih < Nh; ih++) {
        var chCol = useTurbo ? turboNearWarm(upH[ih]) : heatColor(upH[ih]);
        bufH[ih*4]=chCol[0]; bufH[ih*4+1]=chCol[1]; bufH[ih*4+2]=chCol[2]; bufH[ih*4+3]=alpha;
      }
    }
    ctxH.putImageData(imgDH, 0, 0);
  };

  DenseViewer.prototype.drawHit = function (pt) {
    var cv = this.hitCanvas, im = this.mainImg;
    var w = im.clientWidth || 512, h = im.clientHeight || 340;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    var ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    if (this.layer === "inst" && this.dec && this.instCenters) {
      var iso = this.isoInst !== null ? this.isoInst : this.isoInstPin;
      var pal = this.data.inst_pal;
      (this.dec.ctrs || []).forEach(function (c) {
        var cid = c[0], cx0 = c[1] * w, cy0 = c[2] * h;
        if (iso !== null && iso !== cid) return;
        ctx.beginPath(); ctx.arc(cx0, cy0, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = rgbCss(pal[(cid - 1) % pal.length]); ctx.fill();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = "rgba(8,20,26,0.82)"; ctx.fillRect(cx0 + 7, cy0 - 8, 22, 14);
        ctx.fillStyle = "#ffffff"; ctx.font = "bold 10px sans-serif";
        ctx.fillText("#" + cid, cx0 + 9, cy0 + 2);
      });
    }

    if (!pt) return;
    var cx = pt.xn * w, cy = pt.yn * h;
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = this.pinned ? "#045b4c" : "#1b1d1f"; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy); ctx.lineTo(cx - 5, cy); ctx.moveTo(cx + 5, cy); ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy - 5); ctx.moveTo(cx, cy + 5); ctx.lineTo(cx, cy + 12);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.stroke();
  };

  function appendBar(parent, label, prob, rgb) {
    var row = el("div", "seaorb-dm-bar-row", parent);
    var lbl = el("div", "seaorb-dm-bar-lbl", row);
    var sw = el("span", "seaorb-dm-swatch", lbl);
    sw.style.backgroundColor = rgb ? rgbCss(rgb) : "#045b4c";
    el("span", "", lbl, label);
    el("span", "seaorb-dm-bar-pct", row, Math.round(prob * 100) + "%");
    var track = el("div", "seaorb-dm-bar-track", row);
    var fill = el("div", "seaorb-dm-bar-fill", track);
    fill.style.width = Math.min(100, Math.round(prob * 100)) + "%";
    fill.style.backgroundColor = rgb ? rgbCss(rgb) : "#045b4c";
  }

  DenseViewer.prototype.inspect = function (pt) {
    if (!this.dec) return;
    var self = this, G = this.G, VG = this.VG;
    var i = pt.gy * G + pt.gx;
    var vi = Math.min(VG - 1, Math.floor(pt.yn * VG)) * VG + Math.min(VG - 1, Math.floor(pt.xn * VG));
    this.posTitle.textContent = "Point (" + Math.round(pt.xn * 100) + "%, " + Math.round(pt.yn * 100) + "%)";

    var fgP = this.dec.fg[i] / 255.0;
    clear(this.anatBars);
    if (fgP >= 0.12 || this.layer === "anat") {
      this.anatSubhead.style.display = "";
      this.anatBars.style.display = "";
      for (var k = 0; k < 2; k++) {
        var aid = this.dec.an_i[i * 2 + k];
        appendBar(this.anatBars, this.data.anat_names[aid], this.dec.an_p[i * 2 + k] / 255.0, this.data.anat_pal[aid]);
      }
    } else {
      this.anatSubhead.style.display = "none";
      this.anatBars.style.display = "none";
    }

    clear(this.sfBars);
    for (var s = 0; s < 2; s++) {
      var sid = this.dec.sf_i[i * 2 + s];
      appendBar(this.sfBars, fmtName(this.data.sf_names[sid]), this.dec.sf_p[i * 2 + s] / 255.0, this.data.sf_pal[sid]);
    }

    clear(this.spBars);
    if (fgP >= 0.12 || this.layer === "spmap") {
      this.spWrap.style.display = "";
      if (this.spEmpty) this.spEmpty.style.display = "none";
      for (var j = 0; j < 3; j++) {
        var spid = this.dec.sp_i[i * 3 + j];
        var spp = this.dec.sp_p[i * 3 + j] / 255.0;
        if (spp >= 0.03) appendBar(this.spBars, fmtName(this.data.sp_names[spid]), spp, this.spPal[spid]);
      }
    } else {
      this.spWrap.style.display = "none";
      if (this.spEmpty) this.spEmpty.style.display = "";
    }

    clear(this.attrRow);
    var i256 = Math.min(255, Math.floor(pt.yn * 256)) * 256 + Math.min(255, Math.floor(pt.xn * 256));
    var iid = this.dec.in_256 ? this.dec.in_256[i256] : this.dec.inst[i], nTot = (this.dec.ctrs || []).length;
    el("span", "seaorb-dm-attr" + (iid > 0 ? " hi" : ""), this.attrRow,
       iid > 0 ? (this.labels.entity_cap + " #" + iid + " / " + nTot)
               : (this.labels.entity_cap + " mask: " + Math.round(fgP * 100) + "%"));
    if (this.hasGeo && this.dec.dep_n && this.dec.nrm) {
      el("span", "seaorb-dm-attr", this.attrRow, "Rel. depth: " + (this.dec.dep_n[i] / 255.0).toFixed(2));
      var nr = this.dec.nrm[i * 3], ng = this.dec.nrm[i * 3 + 1], nb = this.dec.nrm[i * 3 + 2];
      var nx = (nr / 127.5 - 1.0).toFixed(2), ny = (ng / 127.5 - 1.0).toFixed(2), nz = (nb / 127.5 - 1.0).toFixed(2);
      var nChip = el("span", "seaorb-dm-attr", this.attrRow);
      var nSw = el("span", "seaorb-dm-swatch", nChip); nSw.style.backgroundColor = "rgb(" + nr + "," + ng + "," + nb + ")";
      el("span", "", nChip, "n=(" + nx + "," + ny + "," + nz + ")");
    } else {
      el("span", "seaorb-dm-attr", this.attrRow, "Edge: " + Math.round(this.dec.bnd[i] / 2.55) + "%");
    }
    if (this.hasVis && this.dec.vis) {
      var vm = this.dec.vis[i];
      this.data.vis_names.forEach(function (vn, b) {
        if ((vm >> b) & 1) el("span", "seaorb-dm-attr hi", self.attrRow, fmtName(vn));
      });
    }

    if (this.hasPhrases && this.retLocalEl && this.retWholeEl && this.dec.rl && this.dec.rw) {
      var fillPhrases = function (box, sp, ret) {
        clear(box);
        for (var r = 0; r < 2; r++) {
          (function () {
            var lidx = ret.i[vi * 2 + r], txt = ret.t[lidx] || "";
            var sc = Math.max(0, Math.round(((ret.s[vi * 2 + r] / 255.0) * 2.0 - 1.0) * 100));
            var btn = el("button", "seaorb-dm-phrase", box);
            btn.type = "button";
            btn.title = "Highlight matching areas in this frame";
            el("span", "", btn, txt);
            el("span", "seaorb-dm-phrase-sim", btn, sc + "%");
            btn.addEventListener("click", function () {
              self.customPhrase = self.computePhraseMap(sp, lidx, txt);
              if (self.btnClearPhrase) self.btnClearPhrase.style.display = "";
              if (self.layer !== "ov") self.setLayer("ov");
              else self.renderOverlay();
            });
          })();
        }
      };
      fillPhrases(this.retLocalEl, "l", this.dec.rl);
      fillPhrases(this.retWholeEl, "w", this.dec.rw);
    }
  };

  function boot() {
    var figs = document.querySelectorAll("figure.seaorb-densemap-figure");
    for (var i = 0; i < figs.length; i++) {
      var fig = figs[i];
      var dataNode = fig.querySelector(".seaorb-densemap-data");
      var tpl = fig.querySelector("template.seaorb-densemap-frames");
      if (!dataNode || !tpl) continue;
      var payload;
      try { payload = JSON.parse(dataNode.getAttribute("data-densemap") || "{}"); } catch (e) { continue; }
      var imgs = tpl.content.querySelectorAll("img");
      var srcs = [];
      for (var j = 0; j < imgs.length; j++) srcs.push(imgs[j].getAttribute("src"));
      if (!payload.frames || !payload.frames.length || srcs.length !== payload.frames.length) continue;
      new DenseViewer(fig, payload, srcs);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
