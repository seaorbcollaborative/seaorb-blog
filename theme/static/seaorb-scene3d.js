/* SeaOrb Blog: turns each {scene3d} (theme/seaorb_blog.py) into a 3D
   diagram the reader steps through and turns: points and lines in layers,
   and steps that show, move, fade and recolour them, animated from one step
   to the next. The reader drags to turn the model, uses the step buttons,
   and points at (or taps) the points a step describes for a line of text.

   Our own script, with no outside code. It reads the diagram from the
   figure (<div class="seaorb-scene3d-data" data-scene3d="...">, checked by
   the build) and hides the figure's image, which stays for readers without
   scripts and for print. It sets no cookie, stores nothing and asks no
   server for anything. Text goes in with textContent only.

   Coordinates are z-up. A layer's points are little-endian int16 triples,
   times the diagram's q. A step places a layer with s, yaw (degrees about
   +z) and t: p' = s * Rz(yaw) p + t. */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var BG = [247, 250, 249];          // --seaorb-bg
  var DURATION = 900;                // ms, one layer's move

  function tag(name, className, parent, text) {
    var node = document.createElement(name);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function bytes(text) {
    var bin = atob(text), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function hex(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }

  function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  function lerp(a, b, u) { return a + (b - a) * u; }

  // The shortest way round from yaw a to yaw b, in degrees.
  function lerpYaw(a, b, u) { var d = ((b - a) % 360 + 540) % 360 - 180; return a + d * u; }

  var IDENTITY = { s: 1, yaw: 0, t: [0, 0, 0] };

  function decodeLayer(L, q) {
    var out = { id: L.id, kind: L.kind, size: L.size || 2, width: L.width || 1,
                colour: L.colour ? hex(L.colour) : null, weights: L.weights || null };
    if (L.xyz) {
      var raw = bytes(L.xyz), view = new DataView(raw.buffer), n = raw.length / 2;
      var P = new Float32Array(n);
      for (var i = 0; i < n; i++) P[i] = view.getInt16(2 * i, true) * q;
      out.P = P;
      out.n = n / 3;
    }
    if (L.colours) {
      out.sets = {};
      Object.keys(L.colours).forEach(function (name) {
        var c = L.colours[name], rgb;
        if (c.rgb) {
          rgb = bytes(c.rgb);
        } else {
          var idx = bytes(c.idx), pal = c.palette.map(hex);
          rgb = new Uint8Array(idx.length * 3);
          for (var i = 0; i < idx.length; i++) {
            var p = pal[idx[i]];
            rgb[3 * i] = p[0]; rgb[3 * i + 1] = p[1]; rgb[3 * i + 2] = p[2];
          }
        }
        out.sets[name] = rgb;
      });
      out.firstSet = Object.keys(L.colours)[0];
    }
    if (L.kind === "links") { out.a = L.a; out.b = L.b; out.pairs = L.pairs; }
    return out;
  }

  // What a step asks of a layer: shown or not, where, how strongly, in which colours.
  function wanted(step, layer, before) {
    var s = step.show[layer.id];
    if (!s) {
      return { alpha: 0, T: before ? before.T : IDENTITY, colour: before ? before.colour : layer.firstSet,
               delay: 0, tip: null };
    }
    return { alpha: s.alpha === undefined ? 1 : s.alpha, T: s.t || IDENTITY,
             colour: s.colour || (before && layer.sets && layer.sets[before.colour] ? before.colour : layer.firstSet),
             delay: s.delay || 0, tip: s.tip || null };
  }

  function Scene(figure, data) {
    var self = this;
    this.data = data;
    this.q = data.q;
    this.layers = data.layers.map(function (L) { return decodeLayer(L, data.q); });
    this.byId = {};
    this.layers.forEach(function (L) { self.byId[L.id] = L; });
    this.fov = data.fov;
    this.aspect = data.aspect;
    this.stepIndex = 0;
    this.orbited = false;
    this.zoom = 1.0;
    this.zoomAnim = null;
    this.splatRenderer = null;
    this.splatLoading = false;
    var splatTmpl = figure.querySelector("template.seaorb-splat-asset");
    var splatLink = splatTmpl && splatTmpl.content && splatTmpl.content.querySelector("a");
    this.splatUrl = splatLink && splatLink.getAttribute("href")
      ? new URL(splatLink.getAttribute("href"), document.baseURI).href : null;

    var image = figure.querySelector("img");
    var root = tag("div", "seaorb-scene3d");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "3D diagram");
    root.setAttribute("aria-label", image ? image.getAttribute("alt") || "" : "");
    var help = tag("p", "seaorb-chart-sr", root,
                   "Use the step buttons to go through the diagram, arrow keys to turn it, and plus or minus to zoom.");
    help.id = "seaorb-scene3d-help-" + Scene.count;
    Scene.count += 1;
    root.setAttribute("aria-describedby", help.id);

    var controls = tag("div", "seaorb-scene3d-steps", root);
    this.buttons = data.steps.map(function (step, i) {
      var b = tag("button", "", controls, (i + 1) + ". " + step.name);
      b.type = "button";
      b.addEventListener("click", function () { self.go(i, true); });
      return b;
    });

    var stage = tag("div", "seaorb-scene3d-stage", root);
    this.stage = stage;
    if (this.splatUrl) {
      this.glCanvas = tag("canvas", "seaorb-scene3d-splat", stage);
      this.glCanvas.setAttribute("aria-hidden", "true");
      this.glCanvas.hidden = true;
    }
    this.canvas = tag("canvas", "", stage);
    this.canvas.setAttribute("aria-hidden", "true");
    this.ctx = this.canvas.getContext("2d");
    this.tip = tag("div", "seaorb-scene3d-tip", stage);
    this.tip.hidden = true;
    this.splatStatus = tag("div", "seaorb-splat3d-status", stage, "Loading 100,000 Gaussian splats…");
    this.splatStatus.hidden = true;

    var zoomHud = tag("div", "seaorb-scene3d-zoom", stage);
    var zIn = tag("button", "", zoomHud, "+");
    zIn.type = "button"; zIn.setAttribute("aria-label", "Zoom in");
    zIn.addEventListener("click", function () { self.setZoom(self.zoom * 0.78); });
    var zOut = tag("button", "", zoomHud, "−");
    zOut.type = "button"; zOut.setAttribute("aria-label", "Zoom out");
    zOut.addEventListener("click", function () { self.setZoom(self.zoom / 0.78); });
    var zRst = tag("button", "", zoomHud, "Reset");
    zRst.type = "button"; zRst.setAttribute("aria-label", "Reset camera");
    zRst.addEventListener("click", function () {
      self.orbited = false;
      self.zoom = 1.0;
      self.zoomAnim = null;
      self.go(self.stepIndex, true);
    });

    this.legend = tag("div", "seaorb-scene3d-legend", root);
    this.note = tag("p", "seaorb-scene3d-note", root);
    this.note.setAttribute("aria-live", "polite");
    var touch = window.matchMedia && window.matchMedia("(hover: none)").matches;
    tag("p", "seaorb-scene3d-hint", root,
        touch ? "Swipe sideways to turn, pinch to zoom, and tap a point for its details."
              : "Drag to turn, scroll to zoom on any step, and point at keyframes for their details.");

    this.root = root;
    var anchor = image && image.parentNode !== figure ? image.parentNode : image;
    figure.insertBefore(root, anchor || figure.firstChild);
    if (image) image.classList.add("seaorb-scene3d-fallback");
    figure.classList.add("seaorb-scene3d-live");

    // Where each layer is, and the camera.
    var first = data.steps[0];
    this.state = {};
    this.layers.forEach(function (L) {
      var w = wanted(first, L, null);
      self.state[L.id] = { from: w, to: w, start: 0 };
    });
    this.view = { from: first.view, to: first.view, start: 0 };
    this.yaw = first.view.yaw;
    this.pitch = first.view.pitch;
    this.orbit = null;

    // Turning + zooming: drag to turn, scroll wheel or pinch to zoom.
    var drag = null, moved = false, pointers = {}, pinchDist = 0;
    this.canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      self.canvas.setPointerCapture(e.pointerId);
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        drag = null;
      } else {
        drag = { x: e.clientX, y: e.clientY, yaw: self.yaw, pitch: self.pitch };
        moved = false;
      }
    });
    this.canvas.addEventListener("pointermove", function (e) {
      if (pointers[e.pointerId]) pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2 && pinchDist > 0) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var nd = Math.hypot(a.x - b.x, a.y - b.y);
        if (nd > 10) { self.setZoom(self.zoom * (pinchDist / nd)); pinchDist = nd; }
        return;
      }
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        if (!moved) return;
        self.orbited = true;
        self.orbit = null;
        self.yaw = drag.yaw - dx * 0.4;
        self.pitch = Math.max(5, Math.min(88, drag.pitch + dy * 0.3));
        self.hideTip();
        self.request();
      } else if (e.pointerType === "mouse") {
        self.pointAt(e);
      }
    });
    var end = function (e) {
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinchDist = 0;
      if (drag && !moved) self.pointAt(e);
      drag = null;
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", function (e) {
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinchDist = 0;
      drag = null;
    });
    this.canvas.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") self.hideTip(); });

    stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.zoomAnim = null;
      self.setZoom(self.zoom * Math.exp(e.deltaY * 0.0014));
      self.hideTip();
    }, { passive: false });

    root.addEventListener("keydown", function (e) {
      if (e.target !== root) return;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); self.setZoom(self.zoom * 0.82); return; }
      if (e.key === "-" || e.key === "_") { e.preventDefault(); self.setZoom(self.zoom / 0.82); return; }
      if (e.key === "0") { e.preventDefault(); self.orbited = false; self.zoom = 1.0; self.go(self.stepIndex, true); return; }
      var step = e.shiftKey ? 15 : 5;
      var moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      var m = moves[e.key];
      if (!m) return;
      e.preventDefault();
      self.orbited = true;
      self.orbit = null;
      self.yaw += m[0];
      self.pitch = Math.max(5, Math.min(88, self.pitch + m[1]));
      self.request();
    });

    this.layout();
    if (window.ResizeObserver) {
      var width = root.clientWidth;
      new ResizeObserver(function () {
        if (root.clientWidth !== width) {
          width = root.clientWidth;
          self.layout();
        }
      }).observe(root);
    }
    this.go(0, false);
  }
  Scene.count = 0;

  Scene.prototype.setZoom = function (z) {
    this.zoom = Math.max(0.18, Math.min(3.5, z));
    this.request();
  };

  Scene.prototype.ensureSplat = function () {
    var self = this;
    if (this.splatRenderer || this.splatLoading || !this.splatUrl || !this.glCanvas || !window.SeaOrbSplat) return;
    this.splatLoading = true;
    this.splatStatus.hidden = false;
    window.SeaOrbSplat.loadSogs(this.splatUrl).then(function (decoded) {
      self.splatRenderer = window.SeaOrbSplat.createRenderer(self.glCanvas, decoded);
      self.splatLoading = false;
      self.splatStatus.hidden = true;
      self.request();
    }).catch(function () {
      self.splatLoading = false;
      self.splatStatus.hidden = true;
      self.splatRenderer = null;
    });
  };

  Scene.prototype.layout = function () {
    var cssW = this.canvas.clientWidth;
    if (!cssW) return;
    var cssH = Math.round(cssW * this.aspect);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.height = cssH + "px";
    if (this.glCanvas) {
      this.glCanvas.width = this.canvas.width;
      this.glCanvas.height = this.canvas.height;
      this.glCanvas.style.height = cssH + "px";
    }
    this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
    this.pix = new Uint32Array(this.image.data.buffer);
    this.zbuf = new Float32Array(this.canvas.width * this.canvas.height);
    // Points a little smaller on a narrow screen.
    this.pointScale = this.dpr * Math.max(0.6, Math.min(1.2, cssW / 700));
    this.request();
  };

  // Go to step i: every layer moves from where it is now to where the step
  // wants it. Asking for the step already shown plays its move again.
  Scene.prototype.go = function (i, animate) {
    var self = this, now = performance.now();
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var again = i === this.stepIndex && animate && i > 0;
    var step = this.data.steps[i];
    var before = again ? this.data.steps[i - 1] : null;
    this.layers.forEach(function (L) {
      var cur = before ? wanted(before, L, null) : self.current(L.id, now);
      var to = wanted(step, L, cur);
      // A layer that was hidden appears where the step puts it.
      if (cur.alpha <= 0.02) cur = { alpha: 0, T: to.T, colour: to.colour };
      self.state[L.id] = { from: cur, to: to, start: now, instant: !animate || reduce };
    });
    var v0 = again ? before.view : this.currentView(now);
    this.view = { from: v0, to: step.view, start: now, instant: !animate || reduce };
    this.zoomAnim = { from: this.zoom, to: 1.0, start: now, instant: !animate || reduce };
    if (!this.orbited) {
      this.orbit = { yaw0: this.yaw, pitch0: this.pitch, yaw1: step.view.yaw, pitch1: step.view.pitch,
                     start: now, instant: !animate || reduce };
    }
    this.stepIndex = i;
    if (step.splat) this.ensureSplat();
    this.buttons.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
    this.note.textContent = step.note || "";
    this.drawLegend(step.legend || []);
    this.hideTip();
    this.request();
  };

  Scene.prototype.drawLegend = function (entries) {
    var box = this.legend;
    while (box.firstChild) box.removeChild(box.firstChild);
    var item = null;
    entries.forEach(function (e) {
      if (!e[0] && item) {
        tag("span", "seaorb-scene3d-swatch", item.swatches).style.background = e[1];
        return;
      }
      item = tag("span", "seaorb-scene3d-key", box);
      item.swatches = tag("span", "", item);
      tag("span", "seaorb-scene3d-swatch", item.swatches).style.background = e[1];
      tag("span", "", item, e[0]);
    });
  };

  function progress(st, now) {
    if (st.instant) return 1;
    var u = (now - st.start - (st.to.delay || 0)) / DURATION;
    return ease(Math.max(0, Math.min(1, u)));
  }

  // A layer's state now: alpha, place and colour mix.
  Scene.prototype.current = function (id, now) {
    var st = this.state[id], u = progress(st, now), a = st.from, b = st.to;
    return {
      alpha: lerp(a.alpha, b.alpha, u),
      T: { s: lerp(a.T.s, b.T.s, u), yaw: lerpYaw(a.T.yaw, b.T.yaw, u),
           t: [lerp(a.T.t[0], b.T.t[0], u), lerp(a.T.t[1], b.T.t[1], u), lerp(a.T.t[2], b.T.t[2], u)] },
      colour: b.colour, colourFrom: a.colour, mix: u, delay: 0, tip: u >= 1 ? b.tip : null
    };
  };

  Scene.prototype.currentView = function (now) {
    var v = this.view, u = v.instant ? 1 : ease(Math.max(0, Math.min(1, (now - v.start) / DURATION)));
    return { target: [lerp(v.from.target[0], v.to.target[0], u), lerp(v.from.target[1], v.to.target[1], u),
                      lerp(v.from.target[2], v.to.target[2], u)],
             dist: lerp(v.from.dist, v.to.dist, u), yaw: v.to.yaw, pitch: v.to.pitch };
  };

  Scene.prototype.busy = function (now) {
    var self = this, busy = false;
    this.layers.forEach(function (L) {
      var st = self.state[L.id];
      if (!st.instant && now - st.start < (st.to.delay || 0) + DURATION) busy = true;
    });
    if (!this.view.instant && now - this.view.start < DURATION) busy = true;
    if (this.zoomAnim && !this.zoomAnim.instant && now - this.zoomAnim.start < DURATION) busy = true;
    if (this.orbit && !this.orbit.instant && now - this.orbit.start < DURATION) busy = true;
    return busy;
  };

  Scene.prototype.request = function () {
    var self = this;
    if (this.frame) return;
    this.frame = requestAnimationFrame(function () {
      self.frame = null;
      var now = performance.now();
      self.draw(now);
      if (self.busy(now)) self.request();
    });
  };

  // The camera: an orbit about the view's target, z up.
  Scene.prototype.camera = function (now) {
    var v = this.currentView(now);
    if (this.zoomAnim) {
      var za = this.zoomAnim, zu = za.instant ? 1 : ease(Math.max(0, Math.min(1, (now - za.start) / DURATION)));
      this.zoom = lerp(za.from, za.to, zu);
      if (zu >= 1) this.zoomAnim = null;
    }
    if (this.orbit) {
      var o = this.orbit, u = o.instant ? 1 : ease(Math.max(0, Math.min(1, (now - o.start) / DURATION)));
      this.yaw = lerpYaw(o.yaw0, o.yaw1, u);
      this.pitch = lerp(o.pitch0, o.pitch1, u);
    }
    var cy = Math.cos(this.yaw * RAD), sy = Math.sin(this.yaw * RAD);
    var cp = Math.cos(this.pitch * RAD), sp = Math.sin(this.pitch * RAD);
    var T = v.target, d = v.dist * this.zoom;
    var eye = [T[0] + d * cp * sy, T[1] - d * cp * cy, T[2] + d * sp];
    var f = [(T[0] - eye[0]) / d, (T[1] - eye[1]) / d, (T[2] - eye[2]) / d];
    var rl = Math.sqrt(f[1] * f[1] + f[0] * f[0]) || 1;
    var r = [f[1] / rl, -f[0] / rl, 0];                                  // f x z
    var u2 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    var H = this.canvas.height, W = this.canvas.width;
    return { eye: eye, f: f, r: r, u: u2, F: (H / 2) / Math.tan(this.fov * RAD / 2), cx: W / 2, cy: H / 2 };
  };

  // A layer's points placed by T and projected: x, y on the canvas, z depth.
  Scene.prototype.project = function (L, T, cam) {
    var n = L.n, P = L.P, out = new Float32Array(3 * n);
    var c = Math.cos(T.yaw * RAD) * T.s, s = Math.sin(T.yaw * RAD) * T.s;
    var e = cam.eye, f = cam.f, r = cam.r, u = cam.u;
    for (var i = 0; i < n; i++) {
      var x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
      var wx = c * x - s * y + T.t[0] - e[0], wy = s * x + c * y + T.t[1] - e[1], wz = T.s * z + T.t[2] - e[2];
      var zc = wx * f[0] + wy * f[1] + wz * f[2];
      out[3 * i + 2] = zc;
      if (zc <= 0.05) { out[3 * i] = -1e9; continue; }
      out[3 * i] = cam.cx + cam.F * (wx * r[0] + wy * r[1] + wz * r[2]) / zc;
      out[3 * i + 1] = cam.cy - cam.F * (wx * u[0] + wy * u[1] + wz * u[2]) / zc;
    }
    return out;
  };

  Scene.prototype.draw = function (now) {
    var self = this, W = this.canvas.width, H = this.canvas.height;
    if (!W || !H) return;
    var cam = this.camera(now);
    var step = this.data.steps[this.stepIndex];
    var splatLive = !!(step && step.splat && this.splatRenderer && this.glCanvas);
    if (this.glCanvas) this.glCanvas.hidden = !splatLive;
    if (this.splatStatus) this.splatStatus.hidden = !(step && step.splat && this.splatLoading);

    var ctx = this.ctx;
    var placed = {}, lines = [];
    this.tips = [];
    if (splatLive) {
      this.splatRenderer.render(cam, this.fov, 0.0, 1.0);
      ctx.clearRect(0, 0, W, H);
      this.layers.forEach(function (L) {
        var cur = self.current(L.id, now);
        if (cur.alpha <= 0.02) return;
        if (L.kind !== "points") lines.push({ L: L, cur: cur });
      });
    } else {
      var pix = this.pix, zbuf = this.zbuf;
      var bg = (255 << 24) | (BG[2] << 16) | (BG[1] << 8) | BG[0];
      pix.fill(bg);
      zbuf.fill(Infinity);
      this.layers.forEach(function (L) {
        var cur = self.current(L.id, now);
        if (L.kind === "points") placed[L.id] = { xy: self.project(L, cur.T, cam), cur: cur };
        if (cur.alpha <= 0.02) return;
        if (L.kind !== "points") { lines.push({ L: L, cur: cur }); return; }
        var xy = placed[L.id].xy, a = cur.alpha, m = cur.mix;
        var A = L.sets[cur.colourFrom] || L.sets[cur.colour], B = L.sets[cur.colour];
        var size = Math.max(1, Math.round(L.size * self.pointScale)), h0 = size >> 1;
        for (var i = 0; i < L.n; i++) {
          var x = Math.round(xy[3 * i]) - h0, y = Math.round(xy[3 * i + 1]) - h0, z = xy[3 * i + 2];
          if (x < -size || x >= W || y < -size || y >= H) continue;
          var cr = lerp(A[3 * i], B[3 * i], m), cg = lerp(A[3 * i + 1], B[3 * i + 1], m),
              cb = lerp(A[3 * i + 2], B[3 * i + 2], m);
          cr = BG[0] + (cr - BG[0]) * a; cg = BG[1] + (cg - BG[1]) * a; cb = BG[2] + (cb - BG[2]) * a;
          var col = (255 << 24) | ((cb | 0) << 16) | ((cg | 0) << 8) | (cr | 0);
          for (var dy = 0; dy < size; dy++) {
            var yy = y + dy;
            if (yy < 0 || yy >= H) continue;
            var row = yy * W;
            for (var dx = 0; dx < size; dx++) {
              var xx = x + dx;
              if (xx < 0 || xx >= W) continue;
              var k = row + xx;
              if (z < zbuf[k]) { zbuf[k] = z; pix[k] = col; }
            }
          }
        }
        if (cur.tip) self.tips.push({ xy: xy, n: L.n, text: cur.tip });
      });
      ctx.putImageData(this.image, 0, 0);
    }
    ctx.lineCap = "round";
    lines.forEach(function (item) {
      var L = item.L, a = item.cur.alpha, rgb = L.colour || [36, 45, 43];
      var style = function (w) { return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + (a * w).toFixed(3) + ")"; };
      if (L.kind === "path" || L.kind === "segments") {
        var xy = self.project(L, item.cur.T, cam);
        if (L.kind === "path") {
          ctx.strokeStyle = style(0.8);
          ctx.lineWidth = L.width * self.dpr;
          ctx.beginPath();
          var pen = false;
          for (var i = 0; i < L.n; i++) {
            if (xy[3 * i] < -1e8) { pen = false; continue; }
            if (pen) ctx.lineTo(xy[3 * i], xy[3 * i + 1]); else ctx.moveTo(xy[3 * i], xy[3 * i + 1]);
            pen = true;
          }
          ctx.stroke();
        } else {
          for (var j = 0; j + 1 < L.n; j += 2) {
            if (xy[3 * j] < -1e8 || xy[3 * j + 3] < -1e8) continue;
            var w = L.weights ? L.weights[j / 2] : 1;
            ctx.strokeStyle = style(0.15 + 0.85 * w);
            ctx.lineWidth = Math.max(0.6, L.width * self.dpr * (0.3 + 0.7 * w));
            ctx.beginPath();
            ctx.moveTo(xy[3 * j], xy[3 * j + 1]);
            ctx.lineTo(xy[3 * j + 3], xy[3 * j + 4]);
            ctx.stroke();
          }
        }
      } else if (L.kind === "links") {
        var pa = placed[L.a], pb = placed[L.b];
        if (!pa || !pb) return;
        a = Math.min(a, pa.cur.alpha, pb.cur.alpha);
        if (a <= 0.02) return;
        ctx.strokeStyle = style(0.6);
        ctx.lineWidth = Math.max(0.6, L.width * self.dpr * 0.7);
        ctx.beginPath();
        for (var p = 0; p + 1 < L.pairs.length; p += 2) {
          var i0 = L.pairs[p], i1 = L.pairs[p + 1];
          if (pa.xy[3 * i0] < -1e8 || pb.xy[3 * i1] < -1e8) continue;
          ctx.moveTo(pa.xy[3 * i0], pa.xy[3 * i0 + 1]);
          ctx.lineTo(pb.xy[3 * i1], pb.xy[3 * i1 + 1]);
        }
        ctx.stroke();
      }
    });
  };

  // The text of the tipped point nearest the pointer, if one is close.
  Scene.prototype.pointAt = function (e) {
    if (!this.tips || !this.tips.length) { this.hideTip(); return; }
    var box = this.canvas.getBoundingClientRect();
    var px = (e.clientX - box.left) * this.dpr, py = (e.clientY - box.top) * this.dpr;
    var best = null, bestD = Math.pow(14 * this.dpr, 2);
    this.tips.forEach(function (t) {
      for (var i = 0; i < t.n; i++) {
        var dx = t.xy[3 * i] - px, dy = t.xy[3 * i + 1] - py, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = t; }
      }
    });
    if (!best) { this.hideTip(); return; }
    this.tip.textContent = best.text;
    this.tip.hidden = false;
    var x = e.clientX - box.left, y = e.clientY - box.top;
    var w = this.tip.offsetWidth, h = this.tip.offsetHeight;
    this.tip.style.left = Math.max(4, Math.min(box.width - w - 4, x + 14)) + "px";
    this.tip.style.top = (y - h - 12 < 4 ? y + 18 : y - h - 12) + "px";
  };

  Scene.prototype.hideTip = function () { this.tip.hidden = true; };

  function start() {
    var holders = document.querySelectorAll(".seaorb-scene3d-data");
    Array.prototype.forEach.call(holders, function (holder) {
      var figure = holder.closest("figure");
      if (!figure) return;
      try {
        new Scene(figure, JSON.parse(holder.getAttribute("data-scene3d")));
      } catch (err) {
        figure.classList.remove("seaorb-scene3d-live");
        var drawn = figure.querySelector(".seaorb-scene3d");
        if (drawn) drawn.parentNode.removeChild(drawn);
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
