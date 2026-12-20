/* SeaOrb Blog: turns each {view360} (theme/seaorb_blog.py) into a 360
   viewer: the flat 360 frame, with the part an ordinary camera would see
   outlined on it, and that ordinary view, rendered here from the frame.
   The reader drags in the view to look around, or clicks the frame to look
   there.

   Our own script, with no outside code. It loads the frame the build
   linked in the figure (inside template.seaorb-view360-erp, inert, so
   only this script fetches it) and reads the views it lists
   (<div class="seaorb-view360-data" data-view360="...">), and hides the
   figure's image, which stays for readers without scripts and for print.
   It sets no cookie, stores nothing and asks no server for anything but
   that one image. Text goes in with textContent only.

   The frame's longitude runs -180 to 180 across and its latitude 90 at the
   top; longitude 0 looks along +z, 90 along +x, and y is up. A view's right
   is up x forward, so what is right of a thing in the frame is right of it
   in the view, as in a camera's own frame. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var RAD = Math.PI / 180;
  var INV_2PI = 1 / (2 * Math.PI);
  var INV_PI = 1 / Math.PI;
  var ACCENT = "#045b4c";

  function svg(name, attrs, parent) {
    var node = document.createElementNS(SVG_NS, name);
    for (var key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function tag(name, className, parent, text) {
    var node = document.createElement(name);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function degrees(v) { return (v < 0 ? "–" : "") + Math.abs(v) + "°"; }

  function wrap(yaw) { return ((yaw + 180) % 360 + 360) % 360 - 180; }

  // Forward, right and up of a view looking at (yaw, pitch), in degrees.
  function basis(yaw, pitch) {
    var cp = Math.cos(pitch * RAD);
    var f = [cp * Math.sin(yaw * RAD), Math.sin(pitch * RAD), cp * Math.cos(yaw * RAD)];
    var n = Math.sqrt(f[2] * f[2] + f[0] * f[0]) || 1;
    var r = [f[2] / n, 0, -f[0] / n];                       // up x forward
    var u = [f[1] * r[2], f[2] * r[0] - f[0] * r[2], -f[1] * r[0]];   // forward x right
    return { f: f, r: r, u: u };
  }

  // Outline SVG path of a perspective camera of (fov, aspect) aimed at (yaw, pitch).
  function outlinePath(yaw, pitch, fov, aspect) {
    var b = basis(yaw, pitch);
    var t = Math.tan(fov / 2 * RAD), ta = t * aspect;
    var n = 24, edge = [], i;
    for (i = 0; i < n; i += 1) edge.push([-1 + 2 * i / n, 1]);
    for (i = 0; i < n; i += 1) edge.push([1, 1 - 2 * i / n]);
    for (i = 0; i < n; i += 1) edge.push([1 - 2 * i / n, -1]);
    for (i = 0; i <= n; i += 1) edge.push([-1, -1 + 2 * i / n]);
    var pts = edge.map(function (s) {
      var X = s[0] * t, Y = s[1] * ta;
      var d = [b.f[0] + X * b.r[0] + Y * b.u[0], b.f[1] + X * b.r[1] + Y * b.u[1], b.f[2] + X * b.r[2] + Y * b.u[2]];
      var len = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
      return [Math.atan2(d[0], d[2]) / RAD, Math.asin(d[1] / len) / RAD];
    });
    var path = "M" + pts[0][0].toFixed(2) + " " + (-pts[0][1]).toFixed(2);
    for (i = 1; i < pts.length; i += 1) {
      var a = pts[i - 1], c = pts[i];
      if (Math.abs(c[0] - a[0]) > 180) {
        var side = a[0] > 0 ? 180 : -180;
        var cx = c[0] + (side > 0 ? 360 : -360);
        var k = (side - a[0]) / (cx - a[0]);
        var y = -(a[1] + k * (c[1] - a[1]));
        path += "L" + side + " " + y.toFixed(2) + "M" + (-side) + " " + y.toFixed(2);
      }
      path += "L" + c[0].toFixed(2) + " " + (-c[1]).toFixed(2);
    }
    return path;
  }

  function Viewer(figure, data, frame) {
    var self = this;
    this.data = data;
    this.fov = data.fov;
    this.aspect = data.aspect;
    var start = data.views.filter(function (v) { return v.name === data.start; })[0] || { yaw: 0, pitch: 0 };
    this.yaw = start.yaw;
    this.pitch = start.pitch;

    // The frame's pixels.
    var w = frame.naturalWidth, h = frame.naturalHeight;
    var scratch = document.createElement("canvas");
    scratch.width = w;
    scratch.height = h;
    var sctx = scratch.getContext("2d");
    sctx.drawImage(frame, 0, 0);
    this.pixels = sctx.getImageData(0, 0, w, h).data;
    this.ew = w;
    this.eh = h;

    var image = figure.querySelector("img");
    var root = tag("div", "seaorb-view360");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "360 viewer");
    root.setAttribute("aria-label", image ? image.getAttribute("alt") || "" : "");
    var help = tag("p", "seaorb-chart-sr", root,
                   "Use the arrow keys to look around; the buttons below jump to the views the caption names.");
    help.id = "seaorb-view360-help-" + Viewer.count;
    Viewer.count += 1;
    root.setAttribute("aria-describedby", help.id);

    // (a) The flat frame, its grid and the outline of the view.
    var wrapBox = tag("div", "seaorb-view360-frame-wrap", root);
    var flat = tag("div", "seaorb-view360-frame", wrapBox);
    var shown = tag("img", "", flat);
    shown.alt = "";
    shown.src = frame.src;
    var overlay = svg("svg", { viewBox: "-180 -90 360 180", preserveAspectRatio: "none", "aria-hidden": "true" }, flat);
    var grid = svg("g", { stroke: "rgba(8, 20, 26, 0.32)", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }, overlay);
    for (var lat = -60; lat <= 60; lat += 30) {
      svg("line", { x1: -180, x2: 180, y1: -lat, y2: -lat, "vector-effect": "non-scaling-stroke" }, grid);
    }
    for (var lon = -150; lon <= 150; lon += 30) {
      svg("line", { x1: lon, x2: lon, y1: -90, y2: 90, "vector-effect": "non-scaling-stroke" }, grid);
    }
    // Draw all preset rig view footprints simultaneously so the dragged viewport sits in context.
    var skippedSet = {};
    (data.skipped || []).forEach(function (nm) { skippedSet[nm] = true; });
    if (data.views && data.views.length > 1) {
      var presetsG = svg("g", { class: "seaorb-view360-presets" }, overlay);
      data.views.forEach(function (v) {
        var isSkip = !!skippedSet[v.name];
        var attrs = {
          d: outlinePath(v.yaw, v.pitch, data.fov, 1.0),
          fill: "none",
          stroke: isSkip ? "rgba(235, 242, 240, 0.72)" : "rgba(224, 152, 36, 0.88)",
          "stroke-width": isSkip ? 1.5 : 1.8,
          "stroke-linejoin": "round",
          "vector-effect": "non-scaling-stroke"
        };
        if (isSkip) attrs["stroke-dasharray"] = "5 3";
        svg("path", attrs, presetsG);
        var lbl = tag("span", "seaorb-view360-vtag" + (isSkip ? " is-skipped" : ""), flat, v.name);
        var lx = 50 + v.yaw / 3.6;
        if (v.yaw === 180) lx = 96;
        else if (v.yaw === -180) lx = 4;
        var ly = 50 - v.pitch / 1.8;
        if (v.pitch >= 85) ly = 6;
        else if (v.pitch <= -85) ly = 94;
        lbl.style.left = lx.toFixed(1) + "%";
        lbl.style.top = ly.toFixed(1) + "%";
      });
    }
    this.outlineHalo = svg("path", { fill: "none", stroke: "rgba(255, 255, 255, 0.92)", "stroke-width": 4.4,
                                     "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }, overlay);
    this.outline = svg("path", { fill: "none", stroke: ACCENT, "stroke-width": 2.4, "stroke-linejoin": "round",
                                 "vector-effect": "non-scaling-stroke" }, overlay);
    this.dot = tag("span", "seaorb-view360-dot", flat);
    tag("span", "seaorb-view360-letter", flat, "a");
    [90, 45, 0, -45, -90].forEach(function (v) {
      var t = tag("span", "seaorb-view360-tick seaorb-view360-lat", flat, degrees(v));
      t.style.top = (50 - v / 1.8) + "%";
    });
    // The end labels sit inside the frame's ends, clear of the latitudes.
    [-180, -90, 0, 90, 180].forEach(function (v) {
      var t = tag("span", "seaorb-view360-tick seaorb-view360-lon", flat, degrees(v));
      if (v === -180) t.style.left = "0";
      else if (v === 180) t.style.right = "0";
      else t.style.left = (50 + v / 3.6) + "%";
      if (Math.abs(v) === 180) t.style.transform = "none";
    });

    // The ordinary view.
    var viewBox = tag("div", "seaorb-view360-view", root);
    this.canvas = tag("canvas", "", viewBox);
    this.canvas.setAttribute("aria-hidden", "true");
    this.ctx = this.canvas.getContext("2d");
    this.letter = tag("span", "seaorb-view360-letter", viewBox, "");

    // The views the caption names, where the reader is looking, and how.
    var controls = tag("div", "seaorb-view360-controls", root);
    this.buttons = data.views.map(function (v) {
      var isSkip = !!skippedSet[v.name];
      var b = tag("button", isSkip ? "is-skipped" : "", controls, isSkip ? (v.name + " (skipped)") : v.name);
      b.type = "button";
      b.addEventListener("click", function () { self.go(v.yaw, v.pitch, true); });
      return { view: v, button: b };
    });
    this.readout = tag("span", "seaorb-view360-readout", controls);
    var touch = window.matchMedia && window.matchMedia("(hover: none)").matches;
    tag("span", "seaorb-view360-hint", controls,
        touch ? "Tap the flat frame, or swipe the view sideways, to look around"
              : "Drag the view, or click the flat frame, to look around");
    this.live = tag("p", "seaorb-chart-sr", root);
    this.live.setAttribute("aria-live", "polite");

    this.root = root;
    this.flat = flat;
    var anchor = image && image.parentNode !== figure ? image.parentNode : image;
    figure.insertBefore(root, anchor || figure.firstChild);
    if (image) image.classList.add("seaorb-view360-fallback");
    figure.classList.add("seaorb-view360-live");

    // Dragging the view: what is under the pointer follows it.
    var drag = null;
    this.canvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY };
      self.canvas.setPointerCapture(e.pointerId);
      self.stop();
    });
    this.canvas.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var k = self.fov / self.canvas.clientWidth;
      self.go(self.yaw - (e.clientX - drag.x) * k, self.pitch + (e.clientY - drag.y) * k, false, true);
      drag = { x: e.clientX, y: e.clientY };
    });
    var end = function () { if (drag) { drag = null; self.draw(true); } };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);

    // Pressing on the flat frame: look there. A mouse aims at once; a
    // finger only on a tap or a sideways slide, so that a swipe up or down
    // over the frame still scrolls the page and moves nothing.
    var press = null;
    var aim = function (e) {
      var box = flat.getBoundingClientRect();
      var x = Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1);
      var y = Math.min(Math.max((e.clientY - box.top) / box.height, 0), 1);
      self.go(x * 360 - 180, 90 - y * 180, false, true);
    };
    flat.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      press = { x: e.clientX, y: e.clientY, aiming: e.pointerType === "mouse" };
      flat.setPointerCapture(e.pointerId);
      self.stop();
      if (press.aiming) aim(e);
    });
    flat.addEventListener("pointermove", function (e) {
      if (!press) return;
      if (!press.aiming && Math.abs(e.clientX - press.x) > 6) press.aiming = true;
      if (press.aiming) aim(e);
    });
    flat.addEventListener("pointerup", function (e) {
      if (!press) return;
      var tap = !press.aiming && Math.abs(e.clientX - press.x) < 10 && Math.abs(e.clientY - press.y) < 10;
      press = null;
      if (tap) aim(e);
      self.draw(true);
    });
    flat.addEventListener("pointercancel", function () {
      if (press && press.aiming) self.draw(true);
      press = null;
    });

    root.addEventListener("keydown", function (e) {
      var step = e.shiftKey ? 15 : 5;
      var moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      var m = moves[e.key];
      if (!m) return;
      e.preventDefault();
      // Roughly while a key is held, sharp once it is let go.
      self.go(self.yaw + m[0], self.pitch + m[1], false, true);
      self.settle();
      self.live.textContent = self.readout.textContent;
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
  }
  Viewer.count = 0;

  Viewer.prototype.layout = function () {
    var cssW = this.canvas.clientWidth;
    if (!cssW) return;
    var cssH = Math.round(cssW * this.aspect);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.height = cssH + "px";
    this.update();
    this.draw(true);
  };

  // Look at (yaw, pitch): animated when asked, roughly while dragging.
  Viewer.prototype.go = function (yaw, pitch, animate, rough) {
    var self = this;
    pitch = Math.max(-89, Math.min(89, pitch));
    this.stop();
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (animate && !reduce) {
      var y0 = this.yaw, p0 = this.pitch, dy = wrap(yaw - y0), dp = pitch - p0, t0 = null;
      var step = function (t) {
        if (t0 === null) t0 = t;
        var k = Math.min(1, (t - t0) / 350);
        var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        self.yaw = wrap(y0 + dy * e);
        self.pitch = p0 + dp * e;
        self.update();
        if (k < 1) {
          self.draw(false);
          self.frameId = requestAnimationFrame(step);
        } else {
          self.frameId = null;
          self.draw(true);
          self.live.textContent = self.readout.textContent;
        }
      };
      this.frameId = requestAnimationFrame(step);
      return;
    }
    this.yaw = wrap(yaw);
    this.pitch = pitch;
    this.update();
    this.draw(!rough);
  };

  Viewer.prototype.settle = function () {
    var self = this;
    clearTimeout(this.settling);
    this.settling = setTimeout(function () { self.draw(true); }, 150);
  };

  Viewer.prototype.stop = function () {
    if (this.frameId) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  };

  // The outline, the dot, the letter, the buttons and the words.
  Viewer.prototype.update = function () {
    var yaw = this.yaw, pitch = this.pitch;
    var path = outlinePath(yaw, pitch, this.fov, this.aspect);
    if (this.outlineHalo) this.outlineHalo.setAttribute("d", path);
    this.outline.setAttribute("d", path);
    this.dot.style.left = (50 + yaw / 3.6) + "%";
    this.dot.style.top = (50 - pitch / 1.8) + "%";

    var here = null;
    this.buttons.forEach(function (x) {
      var on = Math.abs(wrap(x.view.yaw - yaw)) < 0.5 && Math.abs(x.view.pitch - pitch) < 0.5;
      x.button.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) here = x.view.name;
    });
    this.letter.textContent = here || "";
    this.letter.hidden = !here;

    var h = Math.round(Math.abs(yaw)), v = Math.round(Math.abs(pitch));
    var across = h === 0 ? "ahead" : h === 180 ? "behind" : h + "° " + (yaw < 0 ? "left" : "right");
    var up = v === 0 ? "level" : v + "° " + (pitch < 0 ? "down" : "up");
    this.readout.textContent = "Looking " + across + ", " + up;
  };

  // Render the view from the frame: every pixel's ray, then the frame's
  // pixel it lands on (blended from four when fine, the nearest when rough,
  // at a quarter of the pixels).
  Viewer.prototype.draw = function (fine) {
    var W = this.canvas.width, H = this.canvas.height;
    if (!W || !H) return;
    var scale = fine ? 1 : 0.5 / this.dpr;
    var w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    if (!this.buffer || this.buffer.width !== w || this.buffer.height !== h) {
      this.buffer = this.ctx.createImageData(w, h);
    }
    var out = this.buffer.data, src = this.pixels, ew = this.ew, eh = this.eh;
    var b = basis(this.yaw, this.pitch), f = b.f, r = b.r, u = b.u;
    var t = Math.tan(this.fov / 2 * RAD), ta = t * h / w;
    var o = 0;
    for (var j = 0; j < h; j += 1) {
      var Y = (1 - (j + 0.5) * 2 / h) * ta;
      var bx = f[0] + Y * u[0], by = f[1] + Y * u[1], bz = f[2] + Y * u[2];
      for (var i = 0; i < w; i += 1) {
        var X = ((i + 0.5) * 2 / w - 1) * t;
        var dx = bx + X * r[0], dy = by, dz = bz + X * r[2];
        var lon = Math.atan2(dx, dz);
        var lat = Math.asin(dy / Math.sqrt(dx * dx + dy * dy + dz * dz));
        var sx = (lon * INV_2PI + 0.5) * ew - 0.5, sy = (0.5 - lat * INV_PI) * eh - 0.5;
        if (fine) {
          var x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
          var x1 = x0 + 1, y1 = y0 + 1;
          if (x0 < 0) x0 += ew;
          if (x1 >= ew) x1 -= ew;
          if (y0 < 0) y0 = 0;
          if (y1 >= eh) y1 = eh - 1;
          var p00 = (y0 * ew + x0) * 4, p01 = (y0 * ew + x1) * 4, p10 = (y1 * ew + x0) * 4, p11 = (y1 * ew + x1) * 4;
          var w00 = (1 - fx) * (1 - fy), w01 = fx * (1 - fy), w10 = (1 - fx) * fy, w11 = fx * fy;
          out[o] = src[p00] * w00 + src[p01] * w01 + src[p10] * w10 + src[p11] * w11;
          out[o + 1] = src[p00 + 1] * w00 + src[p01 + 1] * w01 + src[p10 + 1] * w10 + src[p11 + 1] * w11;
          out[o + 2] = src[p00 + 2] * w00 + src[p01 + 2] * w01 + src[p10 + 2] * w10 + src[p11 + 2] * w11;
        } else {
          var nx = Math.round(sx), ny = Math.round(sy);
          if (nx < 0) nx += ew;
          if (nx >= ew) nx -= ew;
          if (ny < 0) ny = 0;
          if (ny >= eh) ny = eh - 1;
          var p = (ny * ew + nx) * 4;
          out[o] = src[p];
          out[o + 1] = src[p + 1];
          out[o + 2] = src[p + 2];
        }
        out[o + 3] = 255;
        o += 4;
      }
    }
    if (w === W && h === H) {
      this.ctx.putImageData(this.buffer, 0, 0);
    } else {
      if (!this.small) this.small = document.createElement("canvas");
      this.small.width = w;
      this.small.height = h;
      this.small.getContext("2d").putImageData(this.buffer, 0, 0);
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.drawImage(this.small, 0, 0, W, H);
    }
  };

  function start() {
    var holders = document.querySelectorAll(".seaorb-view360-data");
    Array.prototype.forEach.call(holders, function (holder) {
      var figure = holder.closest("figure");
      var template = figure && figure.querySelector("template.seaorb-view360-erp");
      var link = template && template.content && template.content.querySelector("img");
      if (!link || !link.getAttribute("src")) return;
      var data;
      try {
        data = JSON.parse(holder.getAttribute("data-view360"));
      } catch (err) {
        return;
      }
      // Only once the frame has loaded does anything change on the page.
      var frame = new Image();
      frame.decoding = "async";
      frame.onload = function () {
        try {
          new Viewer(figure, data, frame);
        } catch (err) {
          figure.classList.remove("seaorb-view360-live");
          var drawn = figure.querySelector(".seaorb-view360");
          if (drawn) drawn.parentNode.removeChild(drawn);
        }
      };
      frame.src = new URL(link.getAttribute("src"), document.baseURI).href;
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
