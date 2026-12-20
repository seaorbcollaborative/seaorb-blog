/* SeaOrb Blog: pure WebGL2 Gaussian splat viewer (zero external libraries).
   Powers standalone {splat3d} figures AND the optional Gaussian splat step
   inside {scene3d} figures, sharing one cached SOGS v1 .splatbin fetch over
   same-origin ('self').

   Adapted from SeaOrb's 3D viewer (sogs.ts, sortCore.ts, splatShaders.ts).
   Uses core WebGL2 RGBA32F texelFetch + 16-bit counting sort back-to-front.
   Sets no cookie, stores nothing, inserts text via textContent only. */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var TEX_W = 1024;
  var BG_RGB = [0.9686, 0.9804, 0.9765]; // #f7faf9 (--seaorb-bg)
  var CACHE = {};

  // 6-class habitat palette matching Figure 1 Step 5 (What lives here):
  // 0: Kelp (#593200), 1: Seagrass (#329086), 2: Urchin (#9263b6),
  // 3: Other life / red algae (#d8b951), 4: Nothing living (#d2d2d2), 5: Unsure (#a3a3a3)
  var PALETTE = [
    [0.349, 0.196, 0.000], [0.196, 0.565, 0.525], [0.573, 0.388, 0.714], [0.847, 0.725, 0.318],
    [0.824, 0.824, 0.824], [0.639, 0.639, 0.639], [0.85, 0.73, 0.32], [0.96, 0.62, 0.04],
    [0.98, 0.57, 0.24], [0.22, 0.74, 0.97], [0.51, 0.55, 0.97], [0.92, 0.70, 0.03],
    [0.98, 0.80, 0.08], [0.99, 0.88, 0.28], [0.99, 0.94, 0.54], [0.28, 0.43, 0.67],
    [0.90, 0.76, 0.35], [0.47, 0.44, 0.42], [0.58, 0.64, 0.72], [0.64, 0.64, 0.64]
  ];
  var HABITAT_LEGEND = [
    ["Kelp", "#593200"], ["Seagrass", "#329086"], ["Other life (red algae)", "#d8b951"],
    ["Nothing living", "#d2d2d2"]
  ];

  function tag(name, className, parent, text) {
    var node = document.createElement(name);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function f16ToF32(h) {
    var s = (h & 0x8000) >> 15;
    var e = (h & 0x7c00) >> 10;
    var f = h & 0x03ff;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
  }

  function decodeSogs(buf) {
    var dv = new DataView(buf);
    var u8 = new Uint8Array(buf);
    if (buf.byteLength < 16 || u8[0] !== 83 || u8[1] !== 79 || u8[2] !== 71 || u8[3] !== 83) {
      throw new Error("Invalid SOGS splat file");
    }
    var n = dv.getUint32(8, true);
    var maxN = Math.floor((buf.byteLength - 16) / 30);
    if (n > maxN) n = maxN;
    var texH = Math.max(1, Math.ceil(n / TEX_W));
    var total = TEX_W * texH;

    var posArr = new Float32Array(total * 4);
    var covA = new Float32Array(total * 4);
    var covB = new Float32Array(total * 4);
    var photoArr = new Uint8Array(total * 4);
    var xyzFlat = new Float32Array(n * 3);

    for (var i = 0; i < n; i++) {
      var off = 16 + i * 30;
      var x = dv.getFloat32(off, true);
      var y = dv.getFloat32(off + 4, true);
      var z = dv.getFloat32(off + 8, true);
      var sx = f16ToF32(dv.getUint16(off + 12, true));
      var sy = f16ToF32(dv.getUint16(off + 14, true));
      var sz = f16ToF32(dv.getUint16(off + 16, true));
      var qw = dv.getInt8(off + 18) / 127;
      var qx = dv.getInt8(off + 19) / 127;
      var qy = dv.getInt8(off + 20) / 127;
      var qz = dv.getInt8(off + 21) / 127;
      var r = u8[off + 22], g = u8[off + 23], b = u8[off + 24], a = u8[off + 25];
      var lcls = u8[off + 26];
      if (lcls > 19) lcls = 19;

      if (!isFinite(x) || !isFinite(y) || !isFinite(z)) { x = 0; y = 0; z = 0; a = 0; }
      sx = (!isFinite(sx) || sx <= 0) ? 1e-4 : Math.min(12, Math.max(1e-4, sx));
      sy = (!isFinite(sy) || sy <= 0) ? 1e-4 : Math.min(12, Math.max(1e-4, sy));
      sz = (!isFinite(sz) || sz <= 0) ? 1e-4 : Math.min(12, Math.max(1e-4, sz));

      var ql = Math.hypot(qw, qx, qy, qz);
      if (!isFinite(ql) || ql < 1e-6) { qw = 1; qx = 0; qy = 0; qz = 0; }
      else { qw /= ql; qx /= ql; qy /= ql; qz /= ql; }

      var p4 = i * 4, p3 = i * 3;
      posArr[p4] = x; posArr[p4 + 1] = y; posArr[p4 + 2] = z; posArr[p4 + 3] = lcls;
      xyzFlat[p3] = x; xyzFlat[p3 + 1] = y; xyzFlat[p3 + 2] = z;
      photoArr[p4] = r; photoArr[p4 + 1] = g; photoArr[p4 + 2] = b; photoArr[p4 + 3] = a;

      var r00 = 1 - 2 * (qy * qy + qz * qz), r01 = 2 * (qx * qy - qw * qz), r02 = 2 * (qx * qz + qw * qy);
      var r10 = 2 * (qx * qy + qw * qz), r11 = 1 - 2 * (qx * qx + qz * qz), r12 = 2 * (qy * qz - qw * qx);
      var r20 = 2 * (qx * qz - qw * qy), r21 = 2 * (qy * qz + qw * qx), r22 = 1 - 2 * (qx * qx + qy * qy);

      var m00 = r00 * sx, m01 = r01 * sy, m02 = r02 * sz;
      var m10 = r10 * sx, m11 = r11 * sy, m12 = r12 * sz;
      var m20 = r20 * sx, m21 = r21 * sy, m22 = r22 * sz;

      covA[p4] = m00 * m00 + m01 * m01 + m02 * m02;
      covA[p4 + 1] = m00 * m10 + m01 * m11 + m02 * m12;
      covA[p4 + 2] = m00 * m20 + m01 * m21 + m02 * m22;
      covA[p4 + 3] = m10 * m10 + m11 * m11 + m12 * m12;
      covB[p4] = m10 * m20 + m11 * m21 + m12 * m22;
      covB[p4 + 1] = m20 * m20 + m21 * m21 + m22 * m22;
    }
    return { n: n, texW: TEX_W, texH: texH, posArr: posArr, covA: covA, covB: covB, photoArr: photoArr, xyzFlat: xyzFlat };
  }

  function loadSogs(url) {
    if (!CACHE[url]) {
      CACHE[url] = fetch(url, { credentials: "same-origin" }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.arrayBuffer();
      }).then(decodeSogs);
    }
    return CACHE[url];
  }

  function countingSort(xyz, n, vx, vy, vz, depths, keys, counts, orderOut) {
    var dMin = Infinity, dMax = -Infinity, i, o, d;
    for (i = 0; i < n; i++) {
      o = i * 3;
      d = vx * xyz[o] + vy * xyz[o + 1] + vz * xyz[o + 2];
      depths[i] = d;
      if (d < dMin) dMin = d;
      if (d > dMax) dMax = d;
    }
    if (!isFinite(dMin) || dMax - dMin < 1e-6) {
      for (i = 0; i < n; i++) orderOut[i] = i;
      return;
    }
    var inv = 65535 / (dMax - dMin);
    counts.fill(0);
    for (i = 0; i < n; i++) {
      var bin = ((depths[i] - dMin) * inv) | 0;
      if (bin < 0) bin = 0;
      else if (bin > 65535) bin = 65535;
      keys[i] = bin;
      counts[bin]++;
    }
    var acc = 0;
    for (var b = 0; b < 65536; b++) {
      var c = counts[b];
      counts[b] = acc;
      acc += c;
    }
    // Back-to-front: smallest dot(pos, viewBack) = farthest = drawn first
    for (i = 0; i < n; i++) orderOut[counts[keys[i]]++] = i;
  }

  var VS = "#version 300 es\n" +
    "precision highp float; precision highp int; precision highp sampler2D;\n" +
    "in vec2 aCorner; in int aSplatIdx;\n" +
    "uniform mat4 uView; uniform mat4 uProj;\n" +
    "uniform sampler2D uTexPos; uniform sampler2D uTexCovA; uniform sampler2D uTexCovB; uniform sampler2D uTexPhoto;\n" +
    "uniform vec2 uViewport; uniform float uSemBlend; uniform float uSplatScale; uniform vec3 uPalette[20];\n" +
    "out vec2 vLocal; out vec4 vRgba;\n" +
    "void main() {\n" +
    "  ivec2 tc = ivec2(aSplatIdx & 1023, aSplatIdx >> 10);\n" +
    "  vec4 posR = texelFetch(uTexPos, tc, 0);\n" +
    "  int lcls = clamp(int(posR.w + 0.5), 0, 19);\n" +
    "  vec4 pView = uView * vec4(posR.xyz, 1.0);\n" +
    "  float tz = -pView.z;\n" +
    "  if (tz < 0.06) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }\n" +
    "  vec4 pClip = uProj * pView;\n" +
    "  if (pClip.w <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }\n" +
    "  vec3 ndc = pClip.xyz / pClip.w;\n" +
    "  vec2 maxPad = vec2(320.0) / max(uViewport, vec2(1.0));\n" +
    "  if (abs(ndc.x) > 1.0 + maxPad.x || abs(ndc.y) > 1.0 + maxPad.y || ndc.z < -1.0 || ndc.z > 1.0) {\n" +
    "    gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return;\n" +
    "  }\n" +
    "  vec4 cA = texelFetch(uTexCovA, tc, 0);\n" +
    "  vec4 cB = texelFetch(uTexCovB, tc, 0);\n" +
    "  float s2 = uSplatScale * uSplatScale;\n" +
    "  mat3 Vrk = mat3(cA.x*s2, cA.y*s2, cA.z*s2, cA.y*s2, cA.w*s2, cB.x*s2, cA.z*s2, cB.x*s2, cB.y*s2);\n" +
    "  float fx = uProj[0][0] * 0.5 * uViewport.x;\n" +
    "  float fy = uProj[1][1] * 0.5 * uViewport.y;\n" +
    "  float tx = clamp(pView.x / tz, -1.3 / max(uProj[0][0], 0.1), 1.3 / max(uProj[0][0], 0.1));\n" +
    "  float ty = clamp(pView.y / tz, -1.3 / max(uProj[1][1], 0.1), 1.3 / max(uProj[1][1], 0.1));\n" +
    "  mat3 J = mat3(fx / tz, 0.0, 0.0, 0.0, fy / tz, 0.0, fx * tx / tz, fy * ty / tz, 0.0);\n" +
    "  mat3 T = J * mat3(uView);\n" +
    "  mat3 cov2 = T * Vrk * transpose(T);\n" +
    "  float a = cov2[0][0] + 0.35, b = cov2[0][1], c = cov2[1][1] + 0.35;\n" +
    "  float mid = 0.5 * (a + c);\n" +
    "  float disc = sqrt(max(0.01, (a - c) * (a - c) * 0.25 + b * b));\n" +
    "  float l1 = max(0.16, mid + disc), l2 = max(0.16, mid - disc);\n" +
    "  vec2 eig1 = (abs(b) < 1e-5 && a >= c) ? vec2(1.0, 0.0) : normalize(vec2(b, l1 - a));\n" +
    "  vec2 eig2 = vec2(-eig1.y, eig1.x);\n" +
    "  float r1 = min(2.75 * sqrt(l1), 180.0), r2 = min(2.75 * sqrt(l2), 180.0);\n" +
    "  vec2 offsetPx = aCorner.x * r1 * eig1 + aCorner.y * r2 * eig2;\n" +
    "  gl_Position = vec4(ndc.xy + offsetPx * (2.0 / max(uViewport, vec2(1.0))), ndc.z, 1.0);\n" +
    "  vLocal = aCorner;\n" +
    "  vec4 colP = texelFetch(uTexPhoto, tc, 0);\n" +
    "  float lum = dot(colP.rgb, vec3(0.30, 0.59, 0.11));\n" +
    "  vec3 semCol = uPalette[lcls] * clamp(lum * 1.45 + 0.35, 0.35, 1.25);\n" +
    "  float sw = (lcls == 19) ? 0.45 : 1.0;\n" +
    "  vRgba = vec4(mix(colP.rgb, semCol, uSemBlend * sw), colP.a);\n" +
    "}\n";

  var FS = "#version 300 es\n" +
    "precision highp float;\n" +
    "in vec2 vLocal; in vec4 vRgba; out vec4 fragColor;\n" +
    "void main() {\n" +
    "  float r2 = dot(vLocal, vLocal);\n" +
    "  if (r2 > 1.0) discard;\n" +
    "  float g = exp(-0.5 * r2 * 7.5625) * vRgba.a;\n" +
    "  if (g < 0.008) discard;\n" +
    "  fragColor = vec4(vRgba.rgb * g, g);\n" +
    "}\n";

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error("Shader error: " + gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function makeTex(gl, unit, internalFmt, w, h, fmt, type, data) {
    var tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, fmt, type, data);
    return tex;
  }

  // Matches seaorb-scene3d.js exact orbit camera (z-up)
  function buildCameraMatrices(eye, r, u, f, fovDeg, W, H) {
    var aspect = W / Math.max(H, 1);
    var fy = 1 / Math.tan(fovDeg * RAD * 0.5);
    var fx = fy / aspect;
    var near = 0.05, far = 250.0;
    // OpenGL camera looks along -z_cam, so z_cam = -f
    var bx = -f[0], by = -f[1], bz = -f[2];
    var tx = -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]);
    var ty = -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]);
    var tz = -(bx * eye[0] + by * eye[1] + bz * eye[2]);
    // Column-major mat4
    var view = new Float32Array([
      r[0], u[0], bx, 0,
      r[1], u[1], by, 0,
      r[2], u[2], bz, 0,
      tx,   ty,   tz, 1
    ]);
    var nf = 1 / (near - far);
    var proj = new Float32Array([
      fx, 0, 0, 0,
      0, fy, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
    return { view: view, proj: proj, viewBack: [bx, by, bz] };
  }

  function createRenderer(canvas, decoded) {
    var gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false });
    if (!gl) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("Link error: " + gl.getProgramInfoLog(prog));
    }
    gl.useProgram(prog);

    var texPos = makeTex(gl, 0, gl.RGBA32F, decoded.texW, decoded.texH, gl.RGBA, gl.FLOAT, decoded.posArr);
    var texCovA = makeTex(gl, 1, gl.RGBA32F, decoded.texW, decoded.texH, gl.RGBA, gl.FLOAT, decoded.covA);
    var texCovB = makeTex(gl, 2, gl.RGBA32F, decoded.texW, decoded.texH, gl.RGBA, gl.FLOAT, decoded.covB);
    var texPhoto = makeTex(gl, 3, gl.RGBA, decoded.texW, decoded.texH, gl.RGBA, gl.UNSIGNED_BYTE, decoded.photoArr);

    gl.uniform1i(gl.getUniformLocation(prog, "uTexPos"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uTexCovA"), 1);
    gl.uniform1i(gl.getUniformLocation(prog, "uTexCovB"), 2);
    gl.uniform1i(gl.getUniformLocation(prog, "uTexPhoto"), 3);

    var palFlat = new Float32Array(60);
    for (var p = 0; p < 20; p++) {
      palFlat[3 * p] = PALETTE[p][0]; palFlat[3 * p + 1] = PALETTE[p][1]; palFlat[3 * p + 2] = PALETTE[p][2];
    }
    gl.uniform3fv(gl.getUniformLocation(prog, "uPalette"), palFlat);

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var locCorner = gl.getAttribLocation(prog, "aCorner");
    gl.enableVertexAttribArray(locCorner);
    gl.vertexAttribPointer(locCorner, 2, gl.FLOAT, false, 0, 0);

    var idxBuf = gl.createBuffer();
    var order = new Int32Array(decoded.n);
    for (var i = 0; i < decoded.n; i++) order[i] = i;
    gl.bindBuffer(gl.ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, order, gl.DYNAMIC_DRAW);
    var locIdx = gl.getAttribLocation(prog, "aSplatIdx");
    gl.enableVertexAttribArray(locIdx);
    gl.vertexAttribIPointer(locIdx, 1, gl.INT, 0, 0);
    gl.vertexAttribDivisor(locIdx, 1);

    var uView = gl.getUniformLocation(prog, "uView");
    var uProj = gl.getUniformLocation(prog, "uProj");
    var uViewport = gl.getUniformLocation(prog, "uViewport");
    var uSemBlend = gl.getUniformLocation(prog, "uSemBlend");
    var uSplatScale = gl.getUniformLocation(prog, "uSplatScale");

    var depths = new Float32Array(decoded.n);
    var keys = new Uint16Array(decoded.n);
    var counts = new Uint32Array(65536);
    var lastDir = null;

    return {
      gl: gl,
      n: decoded.n,
      render: function (cam, fovDeg, semBlend, splatScale) {
        var W = canvas.width, H = canvas.height;
        if (!W || !H) return;
        var m = buildCameraMatrices(cam.eye, cam.r, cam.u, cam.f, fovDeg, W, H);
        var vb = m.viewBack;
        if (!lastDir || (vb[0] * lastDir[0] + vb[1] * lastDir[1] + vb[2] * lastDir[2]) < 0.99992) {
          countingSort(decoded.xyzFlat, decoded.n, vb[0], vb[1], vb[2], depths, keys, counts, order);
          gl.bindBuffer(gl.ARRAY_BUFFER, idxBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, order);
          lastDir = [vb[0], vb[1], vb[2]];
        }
        gl.viewport(0, 0, W, H);
        gl.clearColor(BG_RGB[0], BG_RGB[1], BG_RGB[2], 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        gl.useProgram(prog);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPos);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texCovA);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texCovB);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texPhoto);
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(uView, false, m.view);
        gl.uniformMatrix4fv(uProj, false, m.proj);
        gl.uniform2f(uViewport, W, H);
        gl.uniform1f(uSemBlend, semBlend || 0);
        gl.uniform1f(uSplatScale, splatScale || 1.0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, decoded.n);
      }
    };
  }

  function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function lerp(a, b, u) { return a + (b - a) * u; }
  function lerpYaw(a, b, u) { var d = ((b - a) % 360 + 540) % 360 - 180; return a + d * u; }

  function SplatViewer(figure, meta, splatUrl) {
    var self = this;
    this.meta = meta;
    this.fov = meta.fov || 45;
    this.aspect = meta.aspect || 0.62;
    this.semBlend = 0;
    this.showPath = true;
    this.zoom = 1.0;
    this.presetIdx = 0;
    this.renderer = null;
    this.anim = null;

    var p0 = meta.presets[0];
    this.target = p0.target.slice();
    this.dist = p0.dist;
    this.yaw = p0.yaw;
    this.pitch = p0.pitch;

    var image = figure.querySelector("img");
    var root = tag("div", "seaorb-splat3d");
    root.tabIndex = 0;
    root.setAttribute("role", "group");
    root.setAttribute("aria-roledescription", "3D Gaussian splat viewer");
    root.setAttribute("aria-label", image ? image.getAttribute("alt") || "" : "");

    var bar = tag("div", "seaorb-splat3d-bar", root);
    var presetsBox = tag("div", "seaorb-scene3d-steps", bar);
    this.presetButtons = meta.presets.map(function (p, i) {
      var b = tag("button", "", presetsBox, p.name);
      b.type = "button";
      b.setAttribute("aria-pressed", i === 0 ? "true" : "false");
      b.addEventListener("click", function () { self.goPreset(i, true); });
      return b;
    });

    var modes = tag("div", "seaorb-splat3d-modes", bar);
    this.btnMode = tag("button", "seaorb-splat3d-toggle", modes, "Habitat labels");
    this.btnMode.type = "button";
    this.btnMode.setAttribute("aria-pressed", "false");
    this.btnMode.addEventListener("click", function () {
      self.semBlend = self.semBlend > 0.1 ? 0 : 0.85;
      var on = self.semBlend > 0.1;
      self.btnMode.setAttribute("aria-pressed", on ? "true" : "false");
      if (self.legend) self.legend.hidden = !on;
      self.request();
    });
    this.btnPath = tag("button", "seaorb-splat3d-toggle", modes, "Dive path");
    this.btnPath.type = "button";
    this.btnPath.setAttribute("aria-pressed", "true");
    this.btnPath.addEventListener("click", function () {
      self.showPath = !self.showPath;
      self.btnPath.setAttribute("aria-pressed", self.showPath ? "true" : "false");
      self.request();
    });

    var stage = tag("div", "seaorb-scene3d-stage seaorb-splat3d-stage", root);
    this.glCanvas = tag("canvas", "seaorb-splat3d-gl", stage);
    this.hudCanvas = tag("canvas", "seaorb-splat3d-hud", stage);
    this.hudCtx = this.hudCanvas.getContext("2d");
    this.status = tag("div", "seaorb-splat3d-status", stage, "Loading 100,000 Gaussian splats…");

    var zoomHud = tag("div", "seaorb-scene3d-zoom", stage);
    var zIn = tag("button", "", zoomHud, "+");
    zIn.type = "button"; zIn.setAttribute("aria-label", "Zoom in");
    zIn.addEventListener("click", function () { self.setZoom(self.zoom * 0.78); });
    var zOut = tag("button", "", zoomHud, "−");
    zOut.type = "button"; zOut.setAttribute("aria-label", "Zoom out");
    zOut.addEventListener("click", function () { self.setZoom(self.zoom / 0.78); });
    var zRst = tag("button", "", zoomHud, "Reset");
    zRst.type = "button"; zRst.setAttribute("aria-label", "Reset view");
    zRst.addEventListener("click", function () { self.goPreset(self.presetIdx, true); });

    this.legend = tag("div", "seaorb-scene3d-legend", root);
    this.legend.hidden = true;
    HABITAT_LEGEND.forEach(function (e) {
      var item = tag("span", "seaorb-scene3d-key", self.legend);
      var swWrap = tag("span", "", item);
      tag("span", "seaorb-scene3d-swatch", swWrap).style.background = e[1];
      tag("span", "", item, e[0]);
    });
    this.note = tag("p", "seaorb-scene3d-note", root, p0.note || "");
    this.note.setAttribute("aria-live", "polite");
    tag("p", "seaorb-scene3d-hint", root,
        "Drag to orbit, scroll to zoom, or pick a viewpoint above. Toggle Habitat labels to colour the same splats by class.");

    this.root = root;
    this.stage = stage;
    var anchor = image && image.parentNode !== figure ? image.parentNode : image;
    figure.insertBefore(root, anchor || figure.firstChild);
    if (image) image.classList.add("seaorb-splat3d-fallback");
    figure.classList.add("seaorb-splat3d-live");

    // Drag to orbit + wheel zoom + two-finger pinch
    var drag = null, pointers = {}, pinchDist = 0;
    this.hudCanvas.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      self.hudCanvas.setPointerCapture(e.pointerId);
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        drag = null;
      } else {
        drag = { x: e.clientX, y: e.clientY, yaw: self.yaw, pitch: self.pitch };
      }
    });
    this.hudCanvas.addEventListener("pointermove", function (e) {
      if (pointers[e.pointerId]) pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pointers);
      if (ids.length === 2 && pinchDist > 0) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        var nd = Math.hypot(a.x - b.x, a.y - b.y);
        if (nd > 10) { self.setZoom(self.zoom * (pinchDist / nd)); pinchDist = nd; }
        return;
      }
      if (!drag) return;
      self.anim = null;
      self.yaw = drag.yaw - (e.clientX - drag.x) * 0.42;
      self.pitch = Math.max(4, Math.min(88, drag.pitch + (e.clientY - drag.y) * 0.34));
      self.request();
    });
    var endPtr = function (e) {
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinchDist = 0;
      drag = null;
    };
    this.hudCanvas.addEventListener("pointerup", endPtr);
    this.hudCanvas.addEventListener("pointercancel", endPtr);

    stage.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.anim = null;
      self.setZoom(self.zoom * Math.exp(e.deltaY * 0.0014));
    }, { passive: false });

    root.addEventListener("keydown", function (e) {
      if (e.target !== root) return;
      var s = e.shiftKey ? 15 : 5;
      if (e.key === "ArrowLeft") { e.preventDefault(); self.yaw += s; self.request(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); self.yaw -= s; self.request(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); self.pitch = Math.min(88, self.pitch + s); self.request(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); self.pitch = Math.max(4, self.pitch - s); self.request(); }
      else if (e.key === "+" || e.key === "=") { e.preventDefault(); self.setZoom(self.zoom * 0.82); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); self.setZoom(self.zoom / 0.82); }
      else if (e.key === "0") { e.preventDefault(); self.goPreset(self.presetIdx, true); }
    });

    this.layout();
    if (window.ResizeObserver) {
      var lastW = root.clientWidth;
      new ResizeObserver(function () {
        if (root.clientWidth !== lastW) { lastW = root.clientWidth; self.layout(); }
      }).observe(root);
    }

    loadSogs(splatUrl).then(function (decoded) {
      var r = createRenderer(self.glCanvas, decoded);
      if (!r) throw new Error("WebGL2 unavailable");
      self.renderer = r;
      self.status.hidden = true;
      self.request();
    }).catch(function () {
      // Graceful fallback to static print image
      figure.classList.remove("seaorb-splat3d-live");
      if (root.parentNode) root.parentNode.removeChild(root);
    });
  }

  SplatViewer.prototype.setZoom = function (z) {
    this.zoom = Math.max(0.22, Math.min(3.2, z));
    this.request();
  };

  SplatViewer.prototype.goPreset = function (i, animate) {
    var p = this.meta.presets[i];
    if (!p) return;
    this.presetIdx = i;
    this.presetButtons.forEach(function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); });
    this.note.textContent = p.note || "";
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || reduce) {
      this.target = p.target.slice(); this.dist = p.dist; this.yaw = p.yaw; this.pitch = p.pitch; this.zoom = 1.0;
      this.anim = null; this.request(); return;
    }
    this.anim = {
      start: performance.now(), dur: 650,
      t0: this.target.slice(), d0: this.dist * this.zoom, y0: this.yaw, p0: this.pitch,
      t1: p.target.slice(), d1: p.dist, y1: p.yaw, p1: p.pitch
    };
    this.zoom = 1.0;
    this.request();
  };

  SplatViewer.prototype.layout = function () {
    var cssW = this.stage.clientWidth;
    if (!cssW) return;
    var cssH = Math.round(cssW * this.aspect);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.round(cssW * this.dpr), ph = Math.round(cssH * this.dpr);
    this.glCanvas.width = pw; this.glCanvas.height = ph; this.glCanvas.style.height = cssH + "px";
    this.hudCanvas.width = pw; this.hudCanvas.height = ph; this.hudCanvas.style.height = cssH + "px";
    this.request();
  };

  SplatViewer.prototype.camera = function (now) {
    if (this.anim) {
      var u = Math.min(1, (now - this.anim.start) / this.anim.dur);
      var e = ease(u);
      this.target = [lerp(this.anim.t0[0], this.anim.t1[0], e), lerp(this.anim.t0[1], this.anim.t1[1], e),
                     lerp(this.anim.t0[2], this.anim.t1[2], e)];
      this.dist = lerp(this.anim.d0, this.anim.d1, e);
      this.yaw = lerpYaw(this.anim.y0, this.anim.y1, e);
      this.pitch = lerp(this.anim.p0, this.anim.p1, e);
      if (u >= 1) this.anim = null;
    }
    var cy = Math.cos(this.yaw * RAD), sy = Math.sin(this.yaw * RAD);
    var cp = Math.cos(this.pitch * RAD), sp = Math.sin(this.pitch * RAD);
    var d = this.dist * this.zoom, T = this.target;
    var eye = [T[0] + d * cp * sy, T[1] - d * cp * cy, T[2] + d * sp];
    var f = [(T[0] - eye[0]) / d, (T[1] - eye[1]) / d, (T[2] - eye[2]) / d];
    var rl = Math.sqrt(f[1] * f[1] + f[0] * f[0]) || 1;
    var r = [f[1] / rl, -f[0] / rl, 0];
    var u2 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    var W = this.glCanvas.width, H = this.glCanvas.height;
    return { eye: eye, f: f, r: r, u: u2, F: (H / 2) / Math.tan(this.fov * RAD / 2), cx: W / 2, cy: H / 2 };
  };

  SplatViewer.prototype.drawPath = function (cam) {
    var ctx = this.hudCtx, W = this.hudCanvas.width, H = this.hudCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!this.showPath || !this.meta.path || this.meta.path.length < 2) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    var pen = false, e = cam.eye, f = cam.f, r = cam.r, u = cam.u;
    for (var i = 0; i < this.meta.path.length; i++) {
      var pt = this.meta.path[i];
      var wx = pt[0] - e[0], wy = pt[1] - e[1], wz = pt[2] - e[2];
      var zc = wx * f[0] + wy * f[1] + wz * f[2];
      if (zc <= 0.08) { pen = false; continue; }
      var sx = cam.cx + cam.F * (wx * r[0] + wy * r[1] + wz * r[2]) / zc;
      var sy = cam.cy - cam.F * (wx * u[0] + wy * u[1] + wz * u[2]) / zc;
      if (pen) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      pen = true;
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 4.0 * this.dpr;
    ctx.stroke();
    ctx.strokeStyle = "rgba(4, 91, 76, 0.92)";
    ctx.lineWidth = 2.0 * this.dpr;
    ctx.stroke();
  };

  SplatViewer.prototype.request = function () {
    var self = this;
    if (this.raf) return;
    this.raf = requestAnimationFrame(function () {
      self.raf = null;
      var now = performance.now();
      var cam = self.camera(now);
      if (self.renderer) self.renderer.render(cam, self.fov, self.semBlend, self.meta.splat_scale || 1.0);
      self.drawPath(cam);
      if (self.anim) self.request();
    });
  };

  function start() {
    var holders = document.querySelectorAll(".seaorb-splat3d-data");
    Array.prototype.forEach.call(holders, function (holder) {
      var figure = holder.closest("figure");
      var tmpl = figure && figure.querySelector("template.seaorb-splat-asset");
      var link = tmpl && tmpl.content && tmpl.content.querySelector("a");
      if (!link || !link.getAttribute("href")) return;
      try {
        var meta = JSON.parse(holder.getAttribute("data-splat3d"));
        var url = new URL(link.getAttribute("href"), document.baseURI).href;
        new SplatViewer(figure, meta, url);
      } catch (err) {
        figure.classList.remove("seaorb-splat3d-live");
      }
    });
  }

  window.SeaOrbSplat = { loadSogs: loadSogs, createRenderer: createRenderer };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
