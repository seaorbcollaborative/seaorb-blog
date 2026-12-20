/* SeaOrb Blog: interactive single-frame 360 full-model inspector for
   {pointcard} (theme/seaorb_blog.py).

   Renders one gravity-levelled 360 frame in an interactive rectilinear
   viewport with a fine-class whole-scene semantic segmentation overlay
   (toggle + opacity slider + Living / Bottom layer switcher). Readers can
   drag the orange inspection crosshair (or click anywhere) to inspect real
   single-frame fine probabilities, ecological attributes, mask signals, and
   live per-pixel 1024-d language embeddings (point note, surroundings, and
   diagnostic cues), plus whole-scene 360 descriptions.
   Pure static client-side canvas, zero external libs, zero cookies,
   text inserted via textContent only. */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var INV_2PI = 1 / (2 * Math.PI);
  var INV_PI = 1 / Math.PI;

  function tag(name, className, parent, text) {
    var node = document.createElement(name);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function decodeB64(str) {
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function decodeB64U16(str) {
    var u8 = decodeB64(str);
    return new Uint16Array(u8.buffer, u8.byteOffset, u8.byteLength >> 1);
  }

  function decodeB64I8(str) {
    var u8 = decodeB64(str);
    return new Int8Array(u8.buffer, u8.byteOffset, u8.byteLength);
  }

  function wrapYaw(y) {
    return ((y + 180) % 360 + 360) % 360 - 180;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function basis(yaw, pitch) {
    var cp = Math.cos(pitch * RAD);
    var f = [cp * Math.sin(yaw * RAD), Math.sin(pitch * RAD), cp * Math.cos(yaw * RAD)];
    var n = Math.hypot(f[2], f[0]) || 1;
    var r = [f[2] / n, 0, -f[0] / n];
    var u = [f[1] * r[2], f[2] * r[0] - f[0] * r[2], -f[1] * r[0]];
    return { f: f, r: r, u: u };
  }

  function dirFromAngles(yaw, pitch) {
    var cp = Math.cos(pitch * RAD);
    return [cp * Math.sin(yaw * RAD), Math.sin(pitch * RAD), cp * Math.cos(yaw * RAD)];
  }

  function anglesFromDir(dx, dy, dz) {
    var len = Math.hypot(dx, dy, dz) || 1;
    return [
      wrapYaw(Math.atan2(dx, dz) / RAD),
      clamp(Math.asin(clamp(dy / len, -1, 1)) / RAD, -89.5, 89.5)
    ];
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = reject;
      im.src = url;
    });
  }

  function imagePixels(im) {
    var c = document.createElement("canvas");
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    var ctx = c.getContext("2d");
    ctx.drawImage(im, 0, 0);
    return { w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data };
  }

  function fmtDeg(v) {
    return (v >= 0 ? "+" : "−") + Math.abs(Math.round(v)) + "°";
  }

  function niceSlug(s) {
    return String(s || "—").replace(/-/g, " ").replace(/_/g, " ");
  }

  function Inspector(figure, data, urls, imgs) {
    var self = this;
    this.data = data;
    this.erp = imagePixels(imgs[0]);
    this.segLiv = imagePixels(imgs[1]);
    this.segSub = imagePixels(imgs[2]);

    this.gw = data.grid_w;
    this.gh = data.grid_h;
    this.topk = data.topk || 3;
    this.decL = decodeB64(data.dec_l);
    this.topLi = decodeB64(data.top_l_i);
    this.topLp = decodeB64(data.top_l_p);
    this.decS = decodeB64(data.dec_s);
    this.topSi = decodeB64(data.top_s_i);
    this.topSp = decodeB64(data.top_s_p);
    this.pw = decodeB64(data.pw);
    this.pd = decodeB64(data.pd);

    // Full multi-head per-point aux outputs & live retrieved language embeddings (32x64 grid)
    this.aux = null;
    if (data.aux) {
      var a = data.aux;
      this.aux = {
        gw: a.gw,
        gh: a.gh,
        labels: a.labels,
        pool: a.pool,
        ray_surface: decodeB64(a.ray_surface),
        living_growth_form: decodeB64(a.living_growth_form),
        living_kind: decodeB64(a.living_kind),
        substrate_visibility: decodeB64(a.substrate_visibility),
        substrate_material: decodeB64(a.substrate_material),
        growth26_presence: decodeB64(a.growth26_presence),
        covered: decodeB64(a.covered),
        living_conf: decodeB64(a.living_conf),
        substrate_conf: decodeB64(a.substrate_conf),
        note_id: decodeB64U16(a.note_id),
        note_cos: decodeB64(a.note_cos),
        surr_id: decodeB64U16(a.surr_id),
        ld_id: decodeB64U16(a.ld_id),
        sd_id: decodeB64U16(a.sd_id),
        emb_fp16: decodeB64I8(a.emb_fp16)
      };
    }

    var p0 = data.presets[0];
    this.yaw = p0.view[0];
    this.pitch = p0.view[1];
    this.fov = data.fov || 82;
    this.tyaw = p0.target[0];
    this.tpitch = p0.target[1];
    this.layer = "liv";
    this.overlayOn = true;
    this.opacity = 0.52;
    this.lastOpacity = 0.52;
    this.dragMode = null;
    this.pinScreen = [0.5, 0.5, true];

    var image = figure.querySelector("img");
    var root = tag("div", "seaorb-pointcard seaorb-pointcard-v2");
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "interactive single-frame 360 full-model inspector");
    root.setAttribute("aria-label", image ? image.getAttribute("alt") || "" : "");

    // Top control bar
    var controls = tag("div", "seaorb-pc-bar", root);
    var segCtrl = tag("div", "seaorb-pc-ctrl-group", controls);
    this.ovBtn = tag("button", "seaorb-pc-btn is-active", segCtrl, "Segmentation: On");
    this.ovBtn.type = "button";
    this.ovBtn.setAttribute("aria-pressed", "true");
    this.ovBtn.addEventListener("click", function () {
      self.overlayOn = !self.overlayOn;
      if (self.overlayOn && self.opacity <= 0.02) {
        self.opacity = self.lastOpacity || 0.52;
        self.slider.value = String(Math.round(self.opacity * 100));
      }
      self.syncOverlayUi();
      self.render();
    });

    var slWrap = tag("label", "seaorb-pc-slider-wrap", segCtrl);
    tag("span", "seaorb-pc-slider-lbl", slWrap, "Opacity");
    this.slider = tag("input", "seaorb-pc-slider", slWrap);
    this.slider.type = "range";
    this.slider.min = "0";
    this.slider.max = "100";
    this.slider.value = String(Math.round(this.opacity * 100));
    this.slider.setAttribute("aria-label", "Segmentation overlay opacity");
    this.opVal = tag("span", "seaorb-pc-slider-val", slWrap, Math.round(this.opacity * 100) + "%");
    this.slider.addEventListener("input", function () {
      var pct = Number(self.slider.value);
      self.opacity = pct / 100;
      if (pct > 0) {
        self.overlayOn = true;
        self.lastOpacity = self.opacity;
      } else {
        self.overlayOn = false;
      }
      self.syncOverlayUi();
      self.render();
    });

    var layerGrp = tag("div", "seaorb-pc-seg-group", controls);
    this.btnLiv = tag("button", "seaorb-pc-pill is-active", layerGrp, "Living (fine)");
    this.btnLiv.type = "button";
    this.btnLiv.setAttribute("aria-pressed", "true");
    this.btnSub = tag("button", "seaorb-pc-pill", layerGrp, "Bottom (fine)");
    this.btnSub.type = "button";
    this.btnSub.setAttribute("aria-pressed", "false");
    this.btnLiv.addEventListener("click", function () { self.setLayer("liv"); });
    this.btnSub.addEventListener("click", function () { self.setLayer("sub"); });

    // Quick-jump chips on this SAME frame
    var jumpBar = tag("div", "seaorb-pc-jumps", root);
    tag("span", "seaorb-pc-jumps-lbl", jumpBar, "Jump on this frame:");
    this.jumpBtns = data.presets.map(function (pr, i) {
      var b = tag("button", "seaorb-pc-jump" + (i === 0 ? " is-active" : ""), jumpBar);
      b.type = "button";
      var dot = tag("span", "seaorb-pointcard-dot", b);
      dot.style.background = pr.color;
      tag("span", "", b, pr.label);
      b.addEventListener("click", function () { self.applyPreset(i); });
      return b;
    });

    // Main 2-column grid
    var body = tag("div", "seaorb-pc-grid", root);

    // Left column: interactive 360 viewport + fine-class legend + whole-scene 360 outputs
    var left = tag("div", "seaorb-pc-left", body);
    var stage = tag("div", "seaorb-pc-stage", left);
    this.canvas = tag("canvas", "seaorb-pc-canvas", stage);
    this.canvas.width = 520;
    this.canvas.height = 390;
    this.ctx = this.canvas.getContext("2d");
    this.imgBuf = this.ctx.createImageData(this.canvas.width, this.canvas.height);

    var zhud = tag("div", "seaorb-pc-zoom", stage);
    var zIn = tag("button", "", zhud, "+");
    zIn.type = "button"; zIn.title = "Zoom in"; zIn.setAttribute("aria-label", "Zoom in");
    var zOut = tag("button", "", zhud, "−");
    zOut.type = "button"; zOut.title = "Zoom out"; zOut.setAttribute("aria-label", "Zoom out");
    var zRst = tag("button", "", zhud, "Reset");
    zRst.type = "button"; zRst.title = "Reset view";
    zIn.addEventListener("click", function () { self.fov = clamp(self.fov - 12, 42, 108); self.render(); });
    zOut.addEventListener("click", function () { self.fov = clamp(self.fov + 12, 42, 108); self.render(); });
    zRst.addEventListener("click", function () { self.applyPreset(0); });

    this.legendEl = tag("div", "seaorb-pc-legend", left);

    // Whole-scene 360 frame-level outputs (overview, people, activity, clarity, bottom, growth)
    if (data.scene) {
      var sc = data.scene;
      var scBox = tag("details", "seaorb-pc-scene", left);
      scBox.open = true;
      var scSum = tag("summary", "seaorb-pc-scene-head", scBox, "Whole-scene 360° outputs (frame-level heads)");
      void scSum;
      var chips = tag("div", "seaorb-pc-scene-chips", scBox);
      tag("span", "seaorb-pc-chip", chips, "Viewpoint: " + niceSlug(sc.viewpoint));
      tag("span", "seaorb-pc-chip", chips, "Visibility: ~" + sc.clarity_m + " m");
      tag("span", "seaorb-pc-chip", chips, "Divers: " + sc.people_count);
      if (sc.activity) tag("span", "seaorb-pc-chip is-hi", chips, "Activity: " + sc.activity);

      var dl = tag("div", "seaorb-pc-scene-list", scBox);
      [
        ["Overview", sc.overview],
        ["People", sc.people],
        ["Bottom", sc.bottom],
        ["Growth", sc.growth],
        ["Water", sc.water]
      ].forEach(function (pair) {
        if (!pair[1]) return;
        var row = tag("div", "seaorb-pc-scene-row", dl);
        tag("span", "seaorb-pc-scene-k", row, pair[0] + ": ");
        tag("span", "seaorb-pc-scene-v", row, pair[1]);
      });
    }

    // Right column: live per-point outputs (probs + ecological attrs + live dynamic language embeddings)
    var right = tag("div", "seaorb-pc-right", body);
    this.kicker = tag("div", "seaorb-pointcard-kicker", right);
    var titleWrap = tag("div", "seaorb-pc-title-wrap", right);
    this.titleSwatch = tag("span", "seaorb-pc-title-sw", titleWrap);
    this.title = tag("h4", "seaorb-pointcard-title", titleWrap);

    this.livCol = tag("div", "seaorb-pc-barblock", right);
    this.subCol = tag("div", "seaorb-pc-barblock", right);

    // 6-cell per-point ecological attributes + mask signals grid
    this.attrGrid = tag("div", "seaorb-pc-attrgrid", right);

    // Live per-pixel 1024-d language embeddings card with 16-bin vector fingerprint sparkline
    var langBox = tag("div", "seaorb-pointcard-lang seaorb-pc-embbox", right);
    var langTop = tag("div", "seaorb-pc-emb-top", langBox);
    this.langHead = tag("div", "seaorb-pointcard-lang-head", langTop, "Point language embedding (1024-d vector)");
    this.sparkEl = tag("div", "seaorb-pc-spark", langTop);
    this.sparkBars = [];
    for (var sb = 0; sb < 16; sb += 1) {
      this.sparkBars.push(tag("span", "seaorb-pc-spark-bar", this.sparkEl));
    }
    this.langQuote = tag("blockquote", "seaorb-pointcard-lang-text", langBox);
    this.langMeta = tag("div", "seaorb-pc-emb-sub", langBox);

    tag("p", "seaorb-scene3d-hint", root,
        "Drag the orange crosshair (or click anywhere) to watch fine probabilities, ecological attributes, and 1024-d language embeddings update live. Drag the background to look around all 360°, scroll to zoom, and slide opacity to inspect the fine-class mask.");

    this.bindPointer();
    this.renderLegend();
    this.syncOverlayUi();
    this.render();
    this.updateInspector();

    var anchor = image && image.parentNode !== figure ? image.parentNode : image;
    figure.insertBefore(root, anchor || figure.firstChild);
    if (image) image.classList.add("seaorb-pointcard-fallback");
    figure.classList.add("seaorb-pointcard-live");
  }

  Inspector.prototype.syncOverlayUi = function () {
    var pct = this.overlayOn ? Math.round(this.opacity * 100) : 0;
    this.ovBtn.textContent = this.overlayOn ? "Segmentation: On" : "Segmentation: Off";
    this.ovBtn.classList.toggle("is-active", this.overlayOn);
    this.ovBtn.setAttribute("aria-pressed", this.overlayOn ? "true" : "false");
    this.opVal.textContent = pct + "%";
  };

  Inspector.prototype.setLayer = function (layer) {
    this.layer = layer;
    this.btnLiv.classList.toggle("is-active", layer === "liv");
    this.btnLiv.setAttribute("aria-pressed", layer === "liv" ? "true" : "false");
    this.btnSub.classList.toggle("is-active", layer === "sub");
    this.btnSub.setAttribute("aria-pressed", layer === "sub" ? "true" : "false");
    if (!this.overlayOn) {
      this.overlayOn = true;
      if (this.opacity < 0.05) {
        this.opacity = this.lastOpacity || 0.52;
        this.slider.value = String(Math.round(this.opacity * 100));
      }
      this.syncOverlayUi();
    }
    this.renderLegend();
    this.render();
    this.updateInspector();
  };

  Inspector.prototype.applyPreset = function (i) {
    var pr = this.data.presets[i];
    if (!pr) return;
    this.yaw = pr.view[0];
    this.pitch = pr.view[1];
    this.fov = this.data.fov || 82;
    this.tyaw = pr.target[0];
    this.tpitch = pr.target[1];
    this.jumpBtns.forEach(function (b, k) { b.classList.toggle("is-active", k === i); });
    this.render();
    this.updateInspector();
  };

  Inspector.prototype.renderLegend = function () {
    while (this.legendEl.firstChild) this.legendEl.removeChild(this.legendEl.firstChild);
    var items = this.layer === "liv" ? this.data.legend_liv : this.data.legend_sub;
    var el = this.legendEl;
    this.legendChips = [];
    items.forEach(function (pair) {
      var chip = tag("span", "seaorb-pc-leg-item", el);
      chip.dataset.lbl = pair[0].toLowerCase();
      var sw = tag("span", "seaorb-pc-leg-sw", chip);
      sw.style.background = pair[1];
      tag("span", "", chip, pair[0]);
      el.appendChild(chip);
    });
    this.legendChips = Array.prototype.slice.call(el.children);
  };

  Inspector.prototype.unproject = function (nx, ny) {
    var b = basis(this.yaw, this.pitch);
    var t = Math.tan(this.fov * 0.5 * RAD);
    var ta = t * (this.canvas.height / this.canvas.width);
    var X = (nx * 2 - 1) * t;
    var Y = (1 - ny * 2) * ta;
    return anglesFromDir(
      b.f[0] + X * b.r[0] + Y * b.u[0],
      b.f[1] + X * b.r[1] + Y * b.u[1],
      b.f[2] + X * b.r[2] + Y * b.u[2]
    );
  };

  Inspector.prototype.projectTarget = function () {
    var b = basis(this.yaw, this.pitch);
    var d = dirFromAngles(this.tyaw, this.tpitch);
    var dz = d[0] * b.f[0] + d[1] * b.f[1] + d[2] * b.f[2];
    if (dz <= 0.08) return [0.5, 0.5, false];
    var dx = (d[0] * b.r[0] + d[1] * b.r[1] + d[2] * b.r[2]) / dz;
    var dy = (d[0] * b.u[0] + d[1] * b.u[1] + d[2] * b.u[2]) / dz;
    var t = Math.tan(this.fov * 0.5 * RAD);
    var ta = t * (this.canvas.height / this.canvas.width);
    var nx = (dx / t + 1) * 0.5;
    var ny = (1 - dy / ta) * 0.5;
    var vis = nx >= -0.05 && nx <= 1.05 && ny >= -0.05 && ny <= 1.05;
    return [nx, ny, vis];
  };

  Inspector.prototype.bindPointer = function () {
    var self = this;
    var cv = this.canvas;
    var sx0 = 0, sy0 = 0, yaw0 = 0, pitch0 = 0, moved = false;

    function normPos(ev) {
      var r = cv.getBoundingClientRect();
      return [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1), r];
    }

    function nearPin(ev) {
      var p = normPos(ev);
      if (!self.pinScreen[2]) return false;
      var px = (p[0] - self.pinScreen[0]) * p[2].width;
      var py = (p[1] - self.pinScreen[1]) * p[2].height;
      return Math.hypot(px, py) <= 28;
    }

    cv.addEventListener("pointerdown", function (ev) {
      ev.preventDefault();
      cv.setPointerCapture(ev.pointerId);
      sx0 = ev.clientX; sy0 = ev.clientY;
      yaw0 = self.yaw; pitch0 = self.pitch;
      moved = false;
      if (nearPin(ev)) {
        self.dragMode = "pin";
        cv.style.cursor = "crosshair";
      } else {
        self.dragMode = "pan";
        cv.style.cursor = "grabbing";
      }
    });

    cv.addEventListener("pointermove", function (ev) {
      if (!self.dragMode) {
        cv.style.cursor = nearPin(ev) ? "crosshair" : "grab";
        return;
      }
      var dx = ev.clientX - sx0, dy = ev.clientY - sy0;
      if (Math.hypot(dx, dy) > 4) moved = true;
      var p = normPos(ev);
      if (self.dragMode === "pin") {
        var ang = self.unproject(p[0], p[1]);
        self.tyaw = ang[0]; self.tpitch = ang[1];
        self.clearPresetActive();
        self.render();
        self.updateInspector();
      } else if (self.dragMode === "pan" && moved) {
        var degPerPx = self.fov / Math.max(p[2].width, 200);
        self.yaw = wrapYaw(yaw0 - dx * degPerPx);
        self.pitch = clamp(pitch0 + dy * degPerPx, -84, 84);
        self.render();
      }
    });

    function endDrag(ev) {
      if (!self.dragMode) return;
      if (!moved) {
        var p = normPos(ev);
        var ang = self.unproject(p[0], p[1]);
        self.tyaw = ang[0]; self.tpitch = ang[1];
        self.clearPresetActive();
        self.render();
        self.updateInspector();
      }
      self.dragMode = null;
      cv.style.cursor = nearPin(ev) ? "crosshair" : "grab";
    }
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);

    cv.addEventListener("wheel", function (ev) {
      ev.preventDefault();
      self.fov = clamp(self.fov + (ev.deltaY > 0 ? 6 : -6), 42, 108);
      self.render();
    }, { passive: false });
  };

  Inspector.prototype.clearPresetActive = function () {
    this.jumpBtns.forEach(function (b) { b.classList.remove("is-active"); });
  };

  Inspector.prototype.render = function () {
    var w = this.canvas.width, h = this.canvas.height;
    var dst = this.imgBuf.data;
    var erp = this.erp.data, ew = this.erp.w, eh = this.erp.h;
    var maskObj = this.layer === "liv" ? this.segLiv : this.segSub;
    var mdata = maskObj.data, mw = maskObj.w, mh = maskObj.h;
    var op = this.overlayOn ? this.opacity : 0;

    var b = basis(this.yaw, this.pitch);
    var fx = b.f[0], fy = b.f[1], fz = b.f[2];
    var rx = b.r[0], ry = b.r[1], rz = b.r[2];
    var ux = b.u[0], uy = b.u[1], uz = b.u[2];
    var t = Math.tan(this.fov * 0.5 * RAD);
    var ta = t * (h / w);

    var di = 0;
    for (var py = 0; py < h; py += 1) {
      var Y = (1 - (py + 0.5) * 2 / h) * ta;
      var bx = fx + Y * ux, by = fy + Y * uy, bz = fz + Y * uz;
      for (var px = 0; px < w; px += 1) {
        var X = ((px + 0.5) * 2 / w - 1) * t;
        var dx = bx + X * rx, dy = by + X * ry, dz = bz + X * rz;
        var invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        var u = Math.atan2(dx, dz) * INV_2PI + 0.5;
        if (u >= 1) u -= 1;
        else if (u < 0) u += 1;
        var v = 0.5 - Math.asin(clamp(dy * invLen, -1, 1)) * INV_PI;
        if (v < 0) v = 0;
        else if (v >= 1) v = 0.999999;

        var ex = (u * ew) | 0;
        var ey = (v * eh) | 0;
        var ei = (ey * ew + ex) << 2;
        var r = erp[ei], g = erp[ei + 1], bl = erp[ei + 2];

        if (op > 0.004) {
          var mx = (u * mw) | 0;
          var my = (v * mh) | 0;
          var mi = (my * mw + mx) << 2;
          var a = (mdata[mi + 3] / 255) * op;
          var ia = 1 - a;
          r = r * ia + mdata[mi] * a;
          g = g * ia + mdata[mi + 1] * a;
          bl = bl * ia + mdata[mi + 2] * a;
        }
        dst[di] = r; dst[di + 1] = g; dst[di + 2] = bl; dst[di + 3] = 255;
        di += 4;
      }
    }
    this.ctx.putImageData(this.imgBuf, 0, 0);

    var proj = this.projectTarget();
    this.pinScreen = proj;
    if (proj[2]) {
      var cx = proj[0] * w, cy = proj[1] * h;
      var ctx = this.ctx;
      ctx.save();
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(0,0,0,0.45)"; ctx.lineWidth = 5.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "#e4572e"; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = "#e4572e"; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.2;
      [[-25, 0, -17, 0], [17, 0, 25, 0], [0, -25, 0, -17], [0, 17, 0, 25]].forEach(function (tk) {
        ctx.beginPath(); ctx.moveTo(cx + tk[0], cy + tk[1]); ctx.lineTo(cx + tk[2], cy + tk[3]); ctx.stroke();
      });
      ctx.restore();
    }
  };

  Inspector.prototype.renderBars = function (box, heading, items) {
    while (box.firstChild) box.removeChild(box.firstChild);
    tag("div", "seaorb-pointcard-barhead", box, heading);
    items.forEach(function (it) {
      var row = tag("div", "seaorb-pointcard-barrow", box);
      var top = tag("div", "seaorb-pointcard-barlbl", row);
      var leftSpan = tag("span", "seaorb-pc-barname", top);
      var sw = tag("span", "seaorb-pc-bar-dot", leftSpan);
      sw.style.background = it.color;
      tag("span", "", leftSpan, it.name);
      tag("span", "seaorb-pointcard-barpct", top, Math.round(it.prob * 100) + "%");
      var track = tag("div", "seaorb-pointcard-track", row);
      var fill = tag("div", "seaorb-pointcard-fill", track);
      fill.style.width = Math.max(2, it.prob * 100).toFixed(1) + "%";
      fill.style.background = it.color;
    });
  };

  Inspector.prototype.updateInspector = function () {
    var u = ((this.tyaw / 360) + 0.5) % 1;
    if (u < 0) u += 1;
    var v = clamp(0.5 - this.tpitch / 180, 0, 0.9999);
    var gx = Math.min(this.gw - 1, Math.floor(u * this.gw));
    var gy = Math.min(this.gh - 1, Math.floor(v * this.gh));
    var cell = gy * this.gw + gx;

    var lv = this.data.liv_vocab;
    var sv = this.data.sub_vocab;
    var dl = lv[this.decL[cell]];
    var ds = sv[this.decS[cell]];
    var pw = this.pw[cell] / 255;
    var pd = this.pd[cell] / 255;

    this.kicker.textContent = "SINGLE-FRAME MODEL OUTPUTS · " + this.data.timestamp +
      " · yaw " + fmtDeg(this.tyaw) + ", pitch " + fmtDeg(this.tpitch);

    var activeCol = this.layer === "sub" ? ds[1] : (dl[2] === 1 && pw >= 0.45 ? "#2b7fb3" : dl[1]);
    this.titleSwatch.style.background = activeCol;

    if (pd >= 0.16) {
      this.title.textContent = dl[0] + " (masked diver / gear)";
    } else if (pw >= 0.45) {
      this.title.textContent = ds[0] + " (masked open water)";
    } else if (dl[2] === 1) {
      this.title.textContent = "Bare " + ds[0].toLowerCase();
    } else {
      this.title.textContent = dl[0] + " on " + ds[0];
    }

    // Highlight matching legend chip
    var activeName = (this.layer === "sub" ? ds[0] : (dl[2] === 1 ? (pw >= 0.45 ? "open water" : "bare bottom") : dl[0])).toLowerCase();
    (this.legendChips || []).forEach(function (ch) {
      var lbl = ch.dataset.lbl || "";
      ch.classList.toggle("is-hi", lbl === activeName || activeName.indexOf(lbl) === 0 || lbl.indexOf(activeName) === 0);
    });

    var livItems = [], subItems = [];
    var K = this.topk;
    for (var k = 0; k < K; k += 1) {
      var li = this.topLi[cell * K + k], lp = this.topLp[cell * K + k] / 255;
      if (lp > 0.008) livItems.push({ name: lv[li][0], color: lv[li][1], prob: lp });
      var si = this.topSi[cell * K + k], sp = this.topSp[cell * K + k] / 255;
      if (sp > 0.008) subItems.push({ name: sv[si][0], color: sv[si][1], prob: sp });
    }
    this.renderBars(this.livCol, "Fine living probabilities (single frame)", livItems);
    this.renderBars(this.subCol, "Fine bottom probabilities (single frame)", subItems);

    // Full multi-head per-point ecological attributes + live dynamic 1024-d language embeddings
    while (this.attrGrid.firstChild) this.attrGrid.removeChild(this.attrGrid.firstChild);
    var grid = this.attrGrid;
    function addCell(kTxt, vTxt, sTxt, masked) {
      var c = tag("div", "seaorb-pointcard-cell" + (masked ? " is-masked" : ""), grid);
      tag("div", "seaorb-pointcard-ck", c, kTxt);
      tag("div", "seaorb-pointcard-cv", c, vTxt);
      if (sTxt) tag("div", "seaorb-pointcard-cs", c, sTxt);
    }

    if (this.aux) {
      var ax = Math.min(this.aux.gw - 1, Math.floor(u * this.aux.gw));
      var ay = Math.min(this.aux.gh - 1, Math.floor(v * this.aux.gh));
      var ac = ay * this.aux.gw + ax;
      var al = this.aux.labels;
      var surf = niceSlug(al.ray_surface[this.aux.ray_surface[ac]]);
      var form = niceSlug(al.living_growth_form[this.aux.living_growth_form[ac]]);
      var lkind = niceSlug(al.living_kind[this.aux.living_kind[ac]]);
      var svis = niceSlug(al.substrate_visibility[this.aux.substrate_visibility[ac]]);
      var smat = niceSlug(al.substrate_material[this.aux.substrate_material[ac]]);
      var covPct = Math.round(this.aux.covered[ac] / 255 * 100);
      var lconf = Math.round(this.aux.living_conf[ac] / 255 * 100);

      addCell("Ray surface", surf, "growth form: " + form, false);
      addCell("Living kind", lkind, "model conf: " + lconf + "%", false);
      addCell("Bottom visibility", svis, "material: " + smat, false);
      addCell("Veiling cover", covPct + "%", "living cover over bottom", false);
      addCell("Water mask", Math.round(pw * 100) + "%", pw >= 0.45 ? "masked (≥ 45%)" : "kept", pw >= 0.45);
      addCell("Diver mask", Math.round(pd * 100) + "%", pd >= 0.16 ? "masked (≥ 16%)" : "kept", pd >= 0.16);

      // Update 16-bin embedding sparkline live!
      var fpOff = ac * 16;
      for (var bi = 0; bi < 16; bi += 1) {
        var val = this.aux.emb_fp16[fpOff + bi] / 127; // [-1, 1]
        var pctH = Math.round(14 + Math.abs(val) * 86);
        var bar = this.sparkBars[bi];
        bar.style.height = pctH + "%";
        bar.style.background = val >= 0 ? "#045b4c" : "#c77d1a";
      }

      var noteTxt = this.aux.pool[this.aux.note_id[ac]] || "";
      var noteCos = (this.aux.note_cos[ac] / 255).toFixed(2);
      var surrTxt = this.aux.pool[this.aux.surr_id[ac]] || "";
      var ldTxt = this.aux.pool[this.aux.ld_id[ac]] || "";
      var sdTxt = this.aux.pool[this.aux.sd_id[ac]] || "";

      this.langHead.textContent = "Point language embedding (cos " + noteCos + " · 1024-d)";
      this.langQuote.textContent = noteTxt ? ("“" + noteTxt + "”") : "—";

      while (this.langMeta.firstChild) this.langMeta.removeChild(this.langMeta.firstChild);
      if (surrTxt) {
        var r1 = tag("div", "seaorb-pc-emb-line", this.langMeta);
        tag("strong", "", r1, "Surroundings: ");
        tag("span", "", r1, surrTxt);
      }
      if (ldTxt) {
        var r2 = tag("div", "seaorb-pc-emb-line", this.langMeta);
        tag("strong", "", r2, "Living cue: ");
        tag("span", "", r2, ldTxt);
      }
      if (sdTxt) {
        var r3 = tag("div", "seaorb-pc-emb-line", this.langMeta);
        tag("strong", "", r3, "Bottom cue: ");
        tag("span", "", r3, sdTxt);
      }
    }
  };

  function start() {
    var holders = document.querySelectorAll(".seaorb-pointcard-data");
    Array.prototype.forEach.call(holders, function (holder) {
      var figure = holder.closest("figure");
      var tmpl = figure && figure.querySelector("template.seaorb-pointcard-crops");
      if (!tmpl || !tmpl.content) return;
      var urls = {};
      Array.prototype.forEach.call(tmpl.content.querySelectorAll("img"), function (im) {
        var key = im.getAttribute("alt") || "";
        var src = im.getAttribute("src");
        if (key && src) urls[key] = new URL(src, document.baseURI).href;
      });
      try {
        var data = JSON.parse(holder.getAttribute("data-pointcard"));
        if (data.mode !== "erp-seg") return;
        var need = [urls[data.erp], urls[data.seg_liv], urls[data.seg_sub]];
        if (!need[0] || !need[1] || !need[2]) return;
        Promise.all(need.map(loadImage)).then(function (imgs) {
          new Inspector(figure, data, urls, imgs);
        }).catch(function () {
          figure.classList.remove("seaorb-pointcard-live");
        });
      } catch (err) {
        figure.classList.remove("seaorb-pointcard-live");
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
