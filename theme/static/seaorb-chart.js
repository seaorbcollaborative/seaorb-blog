/* SeaOrb Blog: draws each {chart} (theme/seaorb_blog.py) as a chart the
   reader can point at.

   Our own script, with no outside code. It reads the numbers the build
   put in the figure (<div class="seaorb-chart-data" data-chart="...">),
   draws them as SVG and hides the figure's image, which stays for readers
   without scripts and for print. It sets no cookie, stores nothing and
   asks no server for anything. Text goes in with textContent only. */
(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DAY = 86400000;
  // One colour per group, in order (CHART_GROUPS_MAX in seaorb_blog.py).
  // Checked with the dataviz skill's validator on white: lightness, chroma,
  // colour-blind separation and contrast all pass.
  var COLOURS = ["#0b8a6e", "#e8662a", "#3a6fd0"];
  var INK = "#242d2b";
  var MUTED = "#4b5553";
  var HIT = 32;        // px: how near the pointer must be to a reading
  var HIT_LINE = 10;   // px: how near it must be to a line between readings
  var ON_DOT = 6;      // px: a reading this near wins over any line
  var NAME_GAP = 15;   // px: from one line's name to the next
  var SAME = 6;        // px: readings this near the one pointed at are listed with it
  var NAME_SHARE = 0.3; // of the width, at most, for the names at the lines' ends
  var DECIMALS_MAX = 20; // what toLocaleString takes everywhere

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

  function day(iso) {
    var p = iso.split("-");
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }

  function dateText(t) {
    var d = new Date(t);
    return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear();
  }

  function niceStep(span, ticks) {
    var raw = span / ticks;
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var r = raw / mag;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
  }

  // Decimals that show a step of this size, e.g. 0.05 needs 2.
  function decimalsFor(step) {
    return Math.max(0, -Math.floor(Math.log(step) / Math.LN10 + 1e-9));
  }

  // A chart that cannot be drawn well keeps its image instead.
  function NoFit(reason) { this.message = reason; }

  function Chart(figure, data) {
    var self = this;
    this.figure = figure;
    this.data = data;
    this.t0 = day(data.from);
    this.t1 = day(data.to);
    if (!(this.t1 > this.t0)) {
      this.t0 -= DAY;
      this.t1 += DAY;
    }
    var decimals = Math.min(DECIMALS_MAX, Math.max(0, data.decimals | 0));
    this.money = function (v) {
      return data.prefix + v.toLocaleString("en-US", {
        minimumFractionDigits: decimals, maximumFractionDigits: decimals
      });
    };

    // Every reading, each knowing its series, for pointing and the keys.
    this.series = data.series.map(function (s, i) {
      var colour = COLOURS[s.group] || MUTED;
      var line = s.line.map(function (r) {
        return { t: day(r[0]), v: r[1], source: data.lineLabel, note: r[2] || "", onLine: true };
      });
      var points = s.points.map(function (r) {
        return { t: day(r[0]), v: r[1], source: r[2], note: r[3] || "", onLine: false };
      });
      var all = line.concat(points).sort(function (a, b) { return a.t - b.t || (b.onLine - a.onLine); });
      var entry = { index: i, name: s.name, colour: colour, reference: s.reference,
                    line: line, points: points, all: all };
      all.forEach(function (r) { r.series = entry; });
      return entry;
    });
    this.readings = [];
    this.series.forEach(function (s) { self.readings = self.readings.concat(s.all); });
    // The value axis always shows 0, and both ends of the readings.
    this.max = 0;
    this.min = 0;
    this.readings.forEach(function (r) {
      self.max = Math.max(self.max, r.v);
      self.min = Math.min(self.min, r.v);
    });
    this.series.forEach(function (s) {
      if (s.reference) {
        self.max = Math.max(self.max, s.reference);
        self.min = Math.min(self.min, s.reference);
      }
    });

    var image = figure.querySelector("img");
    var alt = image ? image.getAttribute("alt") || "" : "";
    var root = tag("div", "seaorb-chart");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", alt);
    root.setAttribute("aria-roledescription", "chart");
    var help = tag("p", "seaorb-chart-sr", root,
                   "Use the left and right arrow keys to step through the readings, and up and down to change line.");
    help.id = "seaorb-chart-help-" + Chart.count;
    root.setAttribute("aria-describedby", help.id);
    Chart.count += 1;

    var key = tag("div", "seaorb-chart-key", root);
    this.keyEntry(key, "line", data.lineLabel);
    if (data.pointsLabel) this.keyEntry(key, "points", data.pointsLabel);
    var touch = window.matchMedia && window.matchMedia("(hover: none)").matches;
    tag("span", "seaorb-chart-hint", key, (touch ? "Tap" : "Point at") + " a line or dot to read its price");

    this.box = tag("div", "seaorb-chart-box", root);
    this.tip = tag("div", "seaorb-chart-tip", this.box);
    this.tip.hidden = true;
    this.live = tag("p", "seaorb-chart-sr", root);
    this.live.setAttribute("aria-live", "polite");
    this.root = root;
    this.current = null;

    var anchor = image && image.parentNode !== figure ? image.parentNode : image;
    figure.insertBefore(root, anchor || figure.firstChild);
    if (image) image.classList.add("seaorb-chart-fallback");

    // A chart hidden for now (a closed panel) is drawn once it has a width.
    if (root.clientWidth) this.render();
    figure.classList.add("seaorb-chart-live");
    this.dead = false;

    root.addEventListener("pointermove", function (e) { self.point(e); });
    root.addEventListener("pointerdown", function (e) { self.point(e); });
    root.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") self.select(null); });
    document.addEventListener("pointerdown", function (e) { if (!root.contains(e.target)) self.select(null); });
    root.addEventListener("keydown", function (e) { self.key(e); });
    root.addEventListener("blur", function () { self.select(null); });
    // Drawn again when its width changes. While hidden (printing, a closed
    // panel) it has none, and waits rather than fitting itself to nothing.
    var width = root.clientWidth;
    var redraw = function (always) {
      if (self.dead) return;
      var now = root.clientWidth;
      if (!now) { width = 0; return; }
      if (now === width && !always) return;
      width = now;
      try {
        self.render();
      } catch (err) {
        self.giveUp();
      }
    };
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(function () { redraw(false); });
      this.observer.observe(root);
    }
    // The labels were measured in whatever font was ready; measure again
    // in the page's own once it has loaded.
    if (document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(function () { redraw(true); });
    }
  }
  Chart.count = 0;

  // Back to the figure's image, for good.
  Chart.prototype.giveUp = function () {
    this.dead = true;
    if (this.observer) this.observer.disconnect();
    this.figure.classList.remove("seaorb-chart-live");
    if (this.root.parentNode) this.root.parentNode.removeChild(this.root);
  };

  Chart.prototype.keyEntry = function (key, kind, label) {
    var entry = tag("span", "seaorb-chart-key-entry", key);
    var icon = svg("svg", { width: 22, height: 12, "aria-hidden": "true" }, entry);
    if (kind === "line") {
      svg("path", { d: "M1 8 H9 V4 H21", fill: "none", stroke: MUTED, "stroke-width": 2 }, icon);
    } else {
      svg("circle", { cx: 11, cy: 6, r: 3, fill: "#fff", stroke: MUTED, "stroke-width": 1.25 }, icon);
    }
    tag("span", "", entry, label);
  };

  Chart.prototype.render = function () {
    var self = this, data = this.data;
    if (this.svg) this.box.removeChild(this.svg);
    var width = Math.max(260, this.box.clientWidth || this.root.clientWidth);
    var root = svg("svg", { width: width, height: 10, "aria-hidden": "true", focusable: "false" });
    this.box.insertBefore(root, this.tip);
    this.svg = root;

    function measure(text, className) {
      var node = svg("text", { "class": className || "" }, root);
      node.textContent = text;
      var w = node.getComputedTextLength();
      root.removeChild(node);
      return w;
    }

    var narrow = width < 440;
    var plotTop = 12;
    var bottom = 40;
    // Tall enough that one scale for every series still shows each one's steps.
    var plotH = Math.round(Math.min(420, Math.max(250, (width - 130) * 0.85)));
    var tickTarget = plotH >= 300 ? 7 : 4;
    if ((this.series.length - 1) * NAME_GAP > plotH - 8) throw new NoFit("too many lines to name");
    // Every reading zero: a scale from 0 to 1.
    var span = this.max - this.min || 1;
    var step = niceStep(span, tickTarget);
    if (!(isFinite(step) && step > 0)) throw new NoFit("no scale for these values");
    var half = step / 2;
    var yMax = this.max > 0 ? Math.ceil(this.max * 1.03 / half) * half : 0;
    var yMin = this.min < 0 ? Math.floor(this.min * 1.03 / half) * half : 0;
    if (!(yMax > yMin)) yMax = yMin + Math.max(step, span);
    // A count, not a loop over the values, so a tiny step cannot run away.
    var first = Math.ceil(yMin / step - 1e-9), last = Math.floor(yMax / step + 1e-9);
    if (!(last - first >= 0 && last - first <= 4 * tickTarget)) throw new NoFit("too many ticks");
    var ticks = [];
    for (var k = first; k <= last; k += 1) ticks.push(k * step);
    var tickDecimals = decimalsFor(step);
    if (tickDecimals > DECIMALS_MAX) throw new NoFit("values too small to label");
    var tickText = function (v) {
      return data.prefix + v.toLocaleString("en-US", {
        minimumFractionDigits: tickDecimals, maximumFractionDigits: tickDecimals
      });
    };
    var left = 8 + Math.max.apply(null, ticks.map(function (v) { return measure(tickText(v)); }));
    // Each line's name at its end, cut short if it would take too much room.
    var nameRoom = width * NAME_SHARE;
    this.series.forEach(function (s) {
      var name = s.name;
      if (measure(name, "seaorb-chart-name") > nameRoom) {
        // The longest start of the name that fits with an ellipsis, by halving.
        var lo = 1, hi = name.length - 1;
        while (lo < hi) {
          var mid = Math.ceil((lo + hi) / 2);
          if (measure(name.slice(0, mid) + "\u2026", "seaorb-chart-name") <= nameRoom) lo = mid;
          else hi = mid - 1;
        }
        name = name.slice(0, lo).replace(/\s+$/, "") + "\u2026";
      }
      s.label = name;
    });
    var right = 14 + Math.max.apply(null, this.series.map(function (s) {
      return measure(s.label, "seaorb-chart-name");
    }));
    var plotW = width - left - right;
    if (plotW < 120) throw new NoFit("too narrow");
    var height = plotTop + plotH + bottom;
    root.setAttribute("height", height);
    root.setAttribute("viewBox", "0 0 " + width + " " + height);

    var t0 = this.t0, t1 = this.t1;
    var x = function (t) { return left + (t - t0) / (t1 - t0) * plotW; };
    var y = function (v) { return plotTop + plotH - (v - yMin) / (yMax - yMin) * plotH; };
    this.x = x;
    this.y = y;
    this.plot = { left: left, top: plotTop, width: plotW, height: plotH };

    // Grid and value axis.
    var grid = svg("g", {}, root);
    ticks.forEach(function (v) {
      svg("line", { x1: left, x2: left + plotW, y1: y(v), y2: y(v),
                    "class": Math.abs(v) < half / 2 ? "seaorb-chart-axis" : "seaorb-chart-grid" }, grid);
      var label = svg("text", { x: left - 8, y: y(v), dy: "0.32em", "text-anchor": "end" }, grid);
      label.textContent = tickText(Math.abs(v) < half / 2 ? 0 : v);
    });

    // Time axis: the first of every month, or of every 2, 3, 6 or 12 months
    // (or 2, 5, 10, 20, 50 or 100 years), the shortest that keeps to a few
    // labels with room between them, and each year once, on a row of its
    // own under its first month. Otherwise the span's first and last day.
    var start = new Date(t0);
    var year = start.getUTCFullYear(), month0 = start.getUTCMonth();
    if (start.getUTCDate() !== 1) month0 += 1;
    var months = [];
    for (var mo = month0; Date.UTC(year, mo, 1) <= t1; mo += 1) months.push(mo);
    var most = narrow ? 4 : 8;
    // Where each label and its year would go; null if any two would touch
    // or one would leave the chart.
    var place = function (entries) {
      var labels = [], lastYear = null, mRight = -Infinity, yRight = -Infinity;
      for (var i = 0; i < entries.length; i += 1) {
        var e = entries[i], tx = x(e.t), w = measure(e.text);
        var anchor = e.anchor || (tx - left < 12 ? "start" : "middle");
        var x0 = anchor === "start" ? tx : anchor === "end" ? tx - w : tx - w / 2;
        if (x0 < 0 || x0 + w > width || x0 < mRight + 6) return null;
        mRight = x0 + w;
        var thisYear = new Date(e.t).getUTCFullYear(), yearAt = null;
        if (thisYear !== lastYear) {
          var yw = measure(String(thisYear), "seaorb-chart-year");
          if (x0 + yw > width || x0 < yRight + 6) return null;
          yRight = x0 + yw;
          yearAt = x0;
          lastYear = thisYear;
        }
        labels.push({ tx: tx, text: e.text, anchor: anchor, year: thisYear, yearAt: yearAt });
      }
      return labels;
    };
    var placed = null;
    if (months.length >= 2) {
      [1, 2, 3, 6, 12, 24, 60, 120, 240, 600, 1200].some(function (n) {
        var entries = months.filter(function (mo) { return (year * 12 + mo) % n === 0; }).map(function (mo) {
          return { t: Date.UTC(year, mo, 1), text: MONTHS[((mo % 12) + 12) % 12] };
        });
        if (entries.length > most) return false;
        if (entries.length < 2) return true;
        placed = place(entries);
        return placed !== null;
      });
    }
    if (!placed) {
      var shortDate = function (t) { var d = new Date(t); return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()]; };
      var a = day(data.from), b = day(data.to);
      placed = place(a === b ? [{ t: a, text: shortDate(a), anchor: "middle" }]
                             : [{ t: a, text: shortDate(a), anchor: "start" }, { t: b, text: shortDate(b), anchor: "end" }]) || [];
    }
    placed.forEach(function (l) {
      svg("line", { x1: l.tx, x2: l.tx, y1: plotTop + plotH, y2: plotTop + plotH + 4, "class": "seaorb-chart-axis" }, grid);
      var label = svg("text", { x: l.tx, y: plotTop + plotH + 18, "text-anchor": l.anchor }, grid);
      label.textContent = l.text;
      if (l.yearAt !== null) {
        var yearLabel = svg("text", { x: l.yearAt, y: plotTop + plotH + 33, "class": "seaorb-chart-year" }, grid);
        yearLabel.textContent = l.year;
      }
    });

    // The reference line of the series pointed at, under the data.
    this.refLayer = svg("g", {}, root);

    // Lines: a step from each reading to the next, dotted across a gap
    // longer than data.gap days, where no reading says what happened.
    var gap = data.gap * DAY;
    var lines = svg("g", { fill: "none", "stroke-linejoin": "round" }, root);
    this.series.forEach(function (s) {
      var solid = "", dotted = "", run = 0;
      var px = function (r) { return x(r.t).toFixed(1); };
      var py = function (r) { return y(r.v).toFixed(1); };
      s.line.forEach(function (r, i) {
        var prev = s.line[i - 1];
        if (!prev || (gap && r.t - prev.t > gap)) {
          if (prev) {
            if (run === 1) svg("circle", { cx: px(prev), cy: py(prev), r: 2.25, fill: s.colour }, lines);
            dotted += "M" + px(prev) + " " + py(prev) + "H" + px(r) + "V" + py(r);
          }
          solid += "M" + px(r) + " " + py(r);
          run = 1;
        } else {
          solid += "H" + px(r) + "V" + py(r);
          run += 1;
        }
      });
      if (run === 1) {
        var last = s.line[s.line.length - 1];
        svg("circle", { cx: px(last), cy: py(last), r: 2.25, fill: s.colour }, lines);
      }
      if (dotted) svg("path", { d: dotted, stroke: s.colour, "stroke-width": 1.25, "stroke-dasharray": "1.5 3.5",
                                 "stroke-linecap": "round" }, lines);
      if (solid) svg("path", { d: solid, stroke: s.colour, "stroke-width": 2 }, lines);
    });

    // Every other source's readings: open dots.
    var dots = svg("g", { fill: "#fff", "stroke-width": 1.25 }, root);
    this.series.forEach(function (s) {
      s.points.forEach(function (r) {
        svg("circle", { cx: x(r.t), cy: y(r.v), r: 3, stroke: s.colour }, dots);
      });
    });

    // Each line named at its right end, nudged apart where names would touch.
    var ends = this.series.map(function (s) {
      var last = s.all.reduce(function (a, r) { return !a || r.t > a.t || (r.t === a.t && r.onLine) ? r : a; }, null);
      return { s: s, last: last, at: y(last.v) };
    }).sort(function (a, b) { return a.at - b.at; });
    var gapY = NAME_GAP;
    var topY = plotTop + 4, bottomY = plotTop + plotH - 4;
    ends.forEach(function (e, i) { e.y = Math.max(i ? ends[i - 1].y + gapY : topY, e.at); });
    for (var i = ends.length - 1; i >= 0; i -= 1) {
      var limit = i === ends.length - 1 ? bottomY : ends[i + 1].y - gapY;
      ends[i].y = Math.min(ends[i].y, limit);
    }
    var names = svg("g", {}, root);
    var nameX = left + plotW + 10;
    ends.forEach(function (e) {
      svg("path", { d: "M" + (x(e.last.t) + 4) + " " + e.at + "L" + (nameX - 3) + " " + e.y,
                    stroke: e.s.colour, "stroke-width": 1, fill: "none", opacity: 0.7 }, names);
      var label = svg("text", { x: nameX, y: e.y, dy: "0.32em", "class": "seaorb-chart-name" }, names);
      label.textContent = e.s.label;
    });
    this.order = ends.map(function (e) { return e.s; });

    // What is pointed at, on top.
    this.focusLayer = svg("g", {}, root);
    if (this.current) this.select(this.current);
  };

  Chart.prototype.nearest = function (px, py) {
    var best = null, bestD = HIT * HIT, x = this.x, y = this.y, gap = this.data.gap * DAY;
    this.readings.forEach(function (r) {
      var dx = x(r.t) - px, dy = y(r.v) - py, d = dx * dx + dy * dy;
      // Where readings share a spot, the one drawn on top: a dot (drawn over
      // the lines) before a line's reading, then the series drawn last.
      if (d < bestD || (d === bestD && best && (best.onLine || !r.onLine))) { best = r; bestD = d; }
    });
    // A dot under the pointer is what it means, whatever line it sits on.
    if (best && bestD <= ON_DOT * ON_DOT) return best;
    // Along a solid line, the reading whose value it holds: the flat part
    // after a reading is that reading's, the rise or fall at its end the next.
    // Last drawn first, so where lines overlap the one on top wins.
    this.series.slice().reverse().forEach(function (s) {
      s.line.forEach(function (r, i) {
        var next = s.line[i + 1];
        if (!next || (gap && next.t - r.t > gap)) return;
        var x0 = x(r.t), x1 = x(next.t), y0 = y(r.v), y1 = y(next.v), d;
        if (px >= x0 && px <= x1) {
          d = Math.abs(py - y0);
          if (d <= HIT_LINE && d * d < bestD) { best = r; bestD = d * d; }
        }
        if (py >= Math.min(y0, y1) && py <= Math.max(y0, y1)) {
          d = Math.abs(px - x1);
          if (d <= HIT_LINE && d * d < bestD) { best = next; bestD = d * d; }
        }
      });
    });
    return best;
  };

  Chart.prototype.point = function (e) {
    var box = this.svg.getBoundingClientRect();
    this.select(this.nearest(e.clientX - box.left, e.clientY - box.top));
  };

  Chart.prototype.select = function (r, announce) {
    this.current = r;
    var layer = this.focusLayer, refs = this.refLayer, tip = this.tip;
    while (layer.firstChild) layer.removeChild(layer.firstChild);
    while (refs.firstChild) refs.removeChild(refs.firstChild);
    if (!r) {
      tip.hidden = true;
      return;
    }
    var x = this.x, y = this.y, plot = this.plot, s = r.series, money = this.money;
    var px = x(r.t), py = y(r.v);

    svg("line", { x1: px, x2: px, y1: plot.top, y2: plot.top + plot.height, "class": "seaorb-chart-guide" }, layer);
    if (s.reference) {
      var ry = y(s.reference);
      svg("line", { x1: plot.left, x2: plot.left + plot.width, y1: ry, y2: ry,
                    stroke: s.colour, "stroke-width": 1.25, "stroke-dasharray": "5 4" }, refs);
      var ref = svg("text", { x: plot.left + 6, y: ry - 6, "class": "seaorb-chart-ref" }, refs);
      ref.textContent = "list " + money(s.reference);
    }
    svg("circle", { cx: px, cy: py, r: 5.5, fill: s.colour, stroke: "#fff", "stroke-width": 2 }, layer);

    // The readings drawn on the same spot as this one.
    var near = [r].concat(s.all.filter(function (q) {
      return q !== r && Math.abs(x(q.t) - px) <= SAME && Math.abs(y(q.v) - py) <= SAME;
    }));

    while (tip.firstChild) tip.removeChild(tip.firstChild);
    var head = tag("div", "seaorb-chart-tip-head", tip);
    var swatch = tag("span", "seaorb-chart-swatch", head);
    swatch.style.background = s.colour;
    tag("span", "", head, s.name);
    var shown = near.slice(0, 6);
    var spoken = [s.name];
    shown.forEach(function (q) {
      var row = tag("div", "seaorb-chart-tip-row", tip);
      var what = tag("span", "seaorb-chart-tip-what", row, q.source + ", " + dateText(q.t));
      if (q.note) tag("span", "seaorb-chart-tip-note", what, q.note);
      tag("span", "seaorb-chart-tip-price", row, money(q.v));
      spoken.push(q.source + ", " + dateText(q.t) + ": " + money(q.v) + (q.note ? ", " + q.note : ""));
    });
    if (near.length > shown.length) tag("div", "seaorb-chart-tip-more", tip, "and " + (near.length - shown.length) + " more");
    if (s.reference) {
      var off = Math.round((1 - r.v / s.reference) * 100);
      var text = "list " + money(s.reference) + (off > 0 ? ", " + off + "% below" : off < 0 ? ", above list" : ", at list");
      tag("div", "seaorb-chart-tip-ref", tip, text);
      spoken.push(text);
    }
    // Read out only what the keys chose, not every move of a mouse.
    if (announce) this.live.textContent = spoken.join(". ");

    tip.hidden = false;
    var boxW = this.box.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
    var left = px + 14 + tw > boxW ? px - 14 - tw : px + 14;
    var top = Math.min(Math.max(py - th / 2, 0), plot.top + plot.height - th);
    tip.style.left = Math.max(0, left) + "px";
    tip.style.top = Math.max(0, top) + "px";
  };

  Chart.prototype.key = function (e) {
    var r = this.current, order = this.order;
    var keys = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Home: 1, End: 1, Escape: 1 };
    if (!keys[e.key]) return;
    e.preventDefault();
    if (e.key === "Escape") return this.select(null);
    if (!r) return this.select(order[0].all[order[0].all.length - 1], true);
    var s = r.series, i = s.all.indexOf(r);
    if (e.key === "ArrowLeft") return this.select(s.all[Math.max(0, i - 1)], true);
    if (e.key === "ArrowRight") return this.select(s.all[Math.min(s.all.length - 1, i + 1)], true);
    if (e.key === "Home") return this.select(s.all[0], true);
    if (e.key === "End") return this.select(s.all[s.all.length - 1], true);
    var k = order.indexOf(s) + (e.key === "ArrowDown" ? 1 : -1);
    if (k < 0 || k >= order.length) return;
    var next = order[k].all.reduce(function (a, q) {
      return Math.abs(q.t - r.t) < Math.abs(a.t - r.t) ? q : a;
    });
    this.select(next, true);
  };

  function start() {
    var holders = document.querySelectorAll(".seaorb-chart-data");
    Array.prototype.forEach.call(holders, function (holder) {
      var figure = holder.closest("figure");
      if (!figure) return;
      try {
        // NoFit, or anything unexpected: either way the image stays.
        new Chart(figure, JSON.parse(holder.getAttribute("data-chart")));
      } catch (err) {
        // The image stays; the page is still whole.
        figure.classList.remove("seaorb-chart-live");
        var drawn = figure.querySelector(".seaorb-chart");
        if (drawn) drawn.parentNode.removeChild(drawn);
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
