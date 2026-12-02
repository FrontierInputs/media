/* Frontier Inputs — Reel kit v0.3
 * One classic script, no imports, no network. A storyboard (data) goes in, frames come out.
 * Rule of the kit: the words hold still while they are read; the picture never stops.
 */
(function (root) {
  'use strict';

  var W = 1080, H = 1920, FPS = 30;
  // Instagram's safe area for text: out of the top 14%, the bottom 35%, 6% each side (80px used at the sides).
  var SAFE = { l: 80, r: 1000, t: 269, b: 1248 };
  var FONT = '"Space Grotesk", system-ui, sans-serif';
  var C = { paper: '#f2f3ef', ink: '#12161c', muted: '#4e565f', main: '#e06428', neutral: '#5b636c', white: '#ffffff' };

  /* ---------- Video type scale (px on a 1080 x 1920 frame) ---------- */
  var TYPE = {
    hook:      { max: 160, min: 104, lh: 1.04, w: 700, tr: -0.03 },
    second:    { size: 72, lh: 1.14, w: 700, tr: -0.02 },
    statement: { max: 104, min: 80, lh: 1.08, w: 700, tr: -0.03 },
    support:   { size: 56, lh: 1.22, w: 500, tr: -0.01 },
    figure:    { size: 132, w: 700, tr: -0.04 },
    chart:     { size: 44, w: 500, tr: 0 },
    value:     { size: 64, w: 700, tr: -0.02 },
    pill:      { size: 52, lh: 1.2, w: 700, tr: -0.02 },
    label:     { size: 30, w: 700, tr: 0.08 },
    source:    { size: 28, lh: 1.36, w: 500, tr: 0 }
  };

  /* ---------- Motion timing (seconds unless noted) ---------- */
  var MOTION = {
    wordsIn: 7 / 30,      // a line rises into place
    stagger: 3 / 30,      // between lines of one block
    wordsOut: 4 / 30,     // a line leaves
    pillIn: 8 / 30,       // a pill pops
    race: 0.80,           // a bar runs from zero to scale
    wipeFrames: 10,       // scene change: 6 frames before the cut, 4 after
    wipeLead: 6,
    flow: 230,            // px a second: the dashes inside every lane
    worldDrift: 20        // px a second: the big route map behind the bottom of the frame
  };

  /* ---------- Grounds: one palette per background ---------- */
  var GROUND = {
    paper: {
      bg: C.paper, fg: C.ink, soft: C.muted,
      lane:    { fill: C.main,    flow: '#f6c4a6', ring: C.ink, on: C.ink },
      lane2:   { fill: C.ink,     flow: '#7d8792', ring: null, on: C.paper },
      neutral: { fill: C.neutral, flow: '#a9b0b7', ring: C.ink, on: C.white },
      pill: { bg: C.main, fg: C.ink }, pill2: { bg: C.ink, fg: C.paper },
      world: '#e4e7e0', worldFlow: '#d5d9d1', wipe: C.main
    },
    ink: {
      bg: C.ink, fg: C.paper, soft: '#aab0b7',
      lane:    { fill: C.main,    flow: '#f6c4a6', ring: C.ink, on: C.ink },
      lane2:   { fill: C.paper,   flow: '#a3a8a1', ring: C.ink, on: C.ink },
      neutral: { fill: '#7b838c', flow: '#b9bfc5', ring: C.ink, on: C.ink },
      pill: { bg: C.main, fg: C.ink }, pill2: { bg: C.paper, fg: C.ink },
      world: '#1a2029', worldFlow: '#262d38', wipe: C.main
    },
    main: {
      bg: C.main, fg: C.ink, soft: C.ink,
      lane:    { fill: C.ink,     flow: '#8a939e', ring: null, on: C.paper },
      lane2:   { fill: C.paper,   flow: '#a3a8a1', ring: C.ink, on: C.ink },
      neutral: { fill: '#8a3f1a', flow: '#c06a3c', ring: C.ink, on: C.paper },
      pill: { bg: C.ink, fg: C.paper }, pill2: { bg: C.paper, fg: C.ink },
      world: '#d55c23', worldFlow: '#c5521d', wipe: C.ink
    }
  };

  /* ---------- Small helpers ---------- */
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function outCubic(p) { p = clamp(p); return 1 - Math.pow(1 - p, 3); }
  function outQuint(p) { p = clamp(p); return 1 - Math.pow(1 - p, 5); }
  function outExpo(p) { p = clamp(p); return p >= 1 ? 1 : 1 - Math.pow(2, -10 * p); }
  function inCubic(p) { p = clamp(p); return p * p * p; }
  function inOutCubic(p) { p = clamp(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function outBack(p) { p = clamp(p); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); }

  function font(ctx, size, w, tr) {
    ctx.font = w + ' ' + size + 'px ' + FONT;
    ctx.letterSpacing = ((tr || 0) * size).toFixed(2) + 'px';
    ctx.fontKerning = 'normal';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }
  function widthOf(ctx, s, size, w, tr) { font(ctx, size, w, tr); return ctx.measureText(s).width - (tr || 0) * size; }
  function fit(ctx, lines, spec, maxW) {
    var size = spec.max;
    for (; size > spec.min; size -= 2) {
      var ok = true;
      for (var i = 0; i < lines.length; i++) {
        if (widthOf(ctx, lines[i].s, size, spec.w, spec.tr) + (lines[i].pad ? size * 0.48 : 0) > maxW) { ok = false; break; }
      }
      if (ok) break;
    }
    return size;
  }
  function wrap(ctx, text, size, w, tr, maxW) {
    var words = text.split(' '), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + ' ' + words[i] : words[i];
      if (widthOf(ctx, t, size, w, tr) > maxW && cur) { lines.push(cur); cur = words[i]; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  /* A line of words. p: 0..1 coming in (rises from behind a mask). q: 0..1 going out (leaves upward). */
  function textLine(ctx, s, x, base, size, w, tr, color, p, q) {
    if (p <= 0 || q >= 1) return;
    ctx.save();
    var dy = 0;
    if (p < 1 || q > 0) {
      ctx.beginPath(); ctx.rect(0, base - size * 1.0, W, size * 1.32); ctx.clip();
      dy = (1 - outQuint(p)) * size * 1.1 - inCubic(q || 0) * size * 1.1;
    }
    font(ctx, size, w, tr); ctx.fillStyle = color; ctx.fillText(s, x, base + dy);
    ctx.restore();
  }

  /* A pill: a rounded box with words in it. Pops in from its left edge; never fades. */
  function pillBox(ctx, lines, size, spec) {
    var wmax = 0;
    for (var i = 0; i < lines.length; i++) wmax = Math.max(wmax, widthOf(ctx, lines[i], size, spec.w, spec.tr));
    var padX = size * 0.24, lh = size * (spec.lh || 1.2), padY = size * 0.14;
    return { w: wmax + padX * 2, h: lines.length * lh + padY * 2, padX: padX, padY: padY, lh: lh };
  }
  function pill(ctx, lines, x, y, size, spec, colors, p, q) {
    if (p <= 0 || (q || 0) >= 1) return null;
    var b = pillBox(ctx, lines, size, spec);
    var s = p >= 1 ? 1 : 0.5 + 0.5 * outBack(p);
    if (q > 0) s = 1 - inCubic(q);
    ctx.save();
    ctx.translate(x, y + b.h / 2); ctx.scale(s, s); ctx.translate(-x, -(y + b.h / 2));
    ctx.fillStyle = colors.bg; ctx.beginPath(); ctx.roundRect(x, y, b.w, b.h, Math.min(27, b.h / 2)); ctx.fill();
    font(ctx, size, spec.w, spec.tr); ctx.fillStyle = colors.fg;
    for (var i = 0; i < lines.length; i++) ctx.fillText(lines[i], x + b.padX, y + b.padY + i * b.lh + b.lh / 2 + size * 0.35);
    ctx.restore();
    return b;
  }

  /* ---------- Paths and lanes (a lane is a route line in motion) ---------- */
  function Path() { this.pts = []; }
  Path.prototype.line = function (x1, y1, x2, y2) {
    var d = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.ceil(d / 5));
    for (var i = (this.pts.length ? 1 : 0); i <= n; i++) this.pts.push([x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n]);
    return this;
  };
  Path.prototype.arc = function (cx, cy, r, a0, a1) {
    var d = Math.abs(a1 - a0) * r, n = Math.max(2, Math.ceil(d / 5));
    for (var i = (this.pts.length ? 1 : 0); i <= n; i++) { var a = a0 + (a1 - a0) * i / n; this.pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return this;
  };
  Path.prototype.done = function () {
    var c = [0];
    for (var i = 1; i < this.pts.length; i++) c.push(c[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.cum = c; this.length = c[c.length - 1]; return this;
  };
  Path.prototype.at = function (len) {
    var c = this.cum, p = this.pts;
    if (len <= 0) return { x: p[0][0], y: p[0][1], i: 0 };
    if (len >= this.length) return { x: p[p.length - 1][0], y: p[p.length - 1][1], i: p.length - 1 };
    var lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (c[m] <= len) lo = m; else hi = m; }
    var f = (len - c[lo]) / (c[hi] - c[lo]);
    return { x: p[lo][0] + (p[hi][0] - p[lo][0]) * f, y: p[lo][1] + (p[hi][1] - p[lo][1]) * f, i: lo };
  };
  function tracePart(ctx, P, a, b) {
    if (b <= a) return false;
    var A = P.at(a), B = P.at(b);
    ctx.beginPath(); ctx.moveTo(A.x, A.y);
    for (var i = A.i + 1; i <= B.i; i++) ctx.lineTo(P.pts[i][0], P.pts[i][1]);
    ctx.lineTo(B.x, B.y);
    return true;
  }
  /* Draw a lane along a path up to `len`. Dashes inside it keep flowing toward its head. */
  function lane(ctx, P, len, o) {
    if (len <= 0) return null;
    var w = o.w, st = o.style;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = o.flatStart ? 'butt' : 'round';
    if (o.flatStart) {
      // flat at zero, round at the head: the tip sits exactly at `len`, so length is true to scale
      var body = Math.max(0, len - w / 2);
      if (tracePart(ctx, P, 0, body)) { ctx.strokeStyle = st.fill; ctx.lineWidth = w; ctx.stroke(); }
      var hc = P.at(body); ctx.fillStyle = st.fill; ctx.beginPath(); ctx.arc(hc.x, hc.y, w / 2, 0, Math.PI * 2); ctx.fill();
    } else if (tracePart(ctx, P, 0, len)) { ctx.strokeStyle = st.fill; ctx.lineWidth = w; ctx.stroke(); }
    var headPull = o.flatStart ? w * 0.5 : 0;
    var flowEnd = len - headPull - (o.dot === false ? 0 : w * 0.55);
    if (o.flow !== false && flowEnd > 20 && tracePart(ctx, P, 6, flowEnd)) {
      var dash = o.dash || [Math.round(w * 0.34), Math.round(w * 0.62)];
      ctx.setLineDash(dash); ctx.lineDashOffset = -((o.t * (o.speed || MOTION.flow)) % (dash[0] + dash[1]));
      ctx.lineCap = 'round'; ctx.strokeStyle = st.flow; ctx.lineWidth = Math.max(7, w * 0.16); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    var head = P.at(len - headPull);
    if (o.dot !== false) {
      var r = w * 0.27 * (o.dotScale || 1);
      if (st.ring) { ctx.fillStyle = st.ring; ctx.beginPath(); ctx.arc(head.x, head.y, r + w * 0.085, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(head.x, head.y, r, 0, Math.PI * 2); ctx.fill();
    }
    return head;
  }
  /* A stop: white inside, ink outline. Pops on arrival. */
  function stop(ctx, x, y, d, p) {
    if (p <= 0) return;
    var s = p >= 1 ? 1 : outBack(p);
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, d / 2 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(x, y, (d / 2 - d * 0.167) * s, 0, Math.PI * 2); ctx.fill();
  }

  /* ---------- The world: a big route map drifting behind the bottom of the frame ---------- */
  var WORLD = null, WORLD_W = 2400;
  function buildWorld() {
    var R = 170;
    WORLD = [
      new Path().line(-300, 1700, 560, 1700).arc(560, 1700 + R, R, -Math.PI / 2, 0).line(560 + R, 1700 + R, 560 + R, 2100).done(),
      new Path().line(1300, 2100, 1300, 2010).arc(1300 + R, 2010, R, Math.PI, Math.PI * 1.5).line(1300 + R, 1840, 2700, 1840).done()
    ];
  }
  function world(ctx, G, tg) {
    if (!WORLD) buildWorld();
    var off = -((tg * MOTION.worldDrift) % WORLD_W);
    for (var k = 0; k < 2; k++) {
      ctx.save(); ctx.translate(off + k * WORLD_W, 0);
      for (var i = 0; i < WORLD.length; i++) {
        lane(ctx, WORLD[i], WORLD[i].length, { w: 120, style: { fill: G.world, flow: G.worldFlow, ring: null }, t: tg, speed: 90, dot: false, dash: [42, 78] });
      }
      ctx.restore();
    }
  }

  /* ---------- The spine: the page's bottom route line, running through the whole Reel ----------
   * It races in on frame one, flows for the whole Reel, carries the stop that shows how far along
   * the Reel is, and ends at that stop in the last scene. It is why no frame is ever fully still. */
  var SPINE = { y: 1440, w: 112, stop: 136, x0: 104, x1: 976 };
  function spine(ctx, G, K, sc, tl, tg, pass) {
    var last = K.scenes[K.scenes.length - 1], total = K.frames / FPS, w = SPINE.w;
    var px = SPINE.x0 + (SPINE.x1 - SPINE.x0) * clamp(tg / (total - 0.6));
    var xEnd = W + w * 1.5, racing = tg < 1.05;
    if (racing) xEnd = -w + outCubic((tg + 0.15) / 1.2) * (W + w * 2.5);
    if (sc === last) { var r = inOutCubic((tl - 0.3) / 1.2); xEnd = xEnd + (px - xEnd) * r; }
    var P = new Path().line(-w, SPINE.y, Math.max(xEnd, -w + 1), SPINE.y).done();
    if (pass === 'line') { lane(ctx, P, P.length, { w: w, style: G.lane, t: tg, speed: sc.spineSpeed || MOTION.flow, dot: racing, dash: [40, 72] }); return; }
    var d = SPINE.stop;
    if (G === GROUND.main) { ctx.fillStyle = C.main; ctx.beginPath(); ctx.arc(px, SPINE.y, d / 2 + 8, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(px, SPINE.y, d / 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.white; ctx.beginPath(); ctx.arc(px, SPINE.y, d / 2 - 22, 0, Math.PI * 2); ctx.fill();
  }

  /* ---------- Header: wordmark and series ---------- */
  function header(ctx, G, K) {
    font(ctx, TYPE.label.size, TYPE.label.w, TYPE.label.tr);
    ctx.fillStyle = G.fg; ctx.fillText('FRONTIER INPUTS', SAFE.l, 318);
    var s = (K.story.series || 'FOLLOW THE MONEY').toUpperCase();
    ctx.fillStyle = G.soft; ctx.fillText(s, SAFE.r - widthOf(ctx, s, TYPE.label.size, TYPE.label.w, TYPE.label.tr), 318);
  }

  /* ---------- Words: blocks laid out once per scene, then revealed on the beat ---------- */
  var WORDS_TOP = 396;
  function sourceTop(sc) { return sc.source ? 1236 - (sc.sourceLines.length - 1) * TYPE.source.size * TYPE.source.lh - TYPE.source.size : SAFE.b; }
  function layoutWords(ctx, sc) {
    var maxW = SAFE.r - SAFE.l, hookL = [], stL = [];
    (sc.words || []).forEach(function (b) {
      if (b.kind === 'hook') b.lines.forEach(function (s) { hookL.push({ s: s }); });
      if (b.kind === 'hookpill') hookL.push({ s: b.text, pad: true });
      if (b.kind === 'statement') b.lines.forEach(function (s) { stL.push({ s: s }); });
    });
    var hookSize = hookL.length ? fit(ctx, hookL, TYPE.hook, maxW) : 0;
    var stSize = stL.length ? fit(ctx, stL, TYPE.statement, maxW) : 0;
    var limit = (sc.sourceUnder ? SAFE.b - 420 : sourceTop(sc) - 30) - (sc.reserve || 0), out, bottom, guard = 0;
    for (;;) {
      var y = WORDS_TOP; out = []; bottom = y;
      (sc.words || []).forEach(function (b) {
        if (b.restart) y = WORDS_TOP;
        var o = { b: b, y: y, rows: [], h: 0, gap: 20 };
        function rows(lines, size, sp) {
          var lh = size * sp.lh;
          lines.forEach(function (s, k) { o.rows.push({ s: s, base: o.y + k * lh + lh / 2 + size * 0.35, size: size, w: sp.w, tr: sp.tr }); });
          o.h = lines.length * lh;
        }
        if (b.kind === 'hook') { rows(b.lines, hookSize, TYPE.hook); o.gap = 10; }
        else if (b.kind === 'hookpill') { o.size = hookSize; o.y = y + 6; o.h = pillBox(ctx, [b.text], hookSize, { w: 700, tr: TYPE.hook.tr, lh: 1.0 }).h; o.gap = 16; }
        else if (b.kind === 'second') { o.y = y + 20; rows(b.lines, TYPE.second.size, TYPE.second); o.gap = 20; }
        else if (b.kind === 'statement') { rows(b.lines, stSize, TYPE.statement); o.gap = 22; }
        else if (b.kind === 'support') { rows(b.lines, TYPE.support.size, TYPE.support); o.gap = 22; }
        else if (b.kind === 'label') { o.rows.push({ s: b.text.toUpperCase(), base: y + 30, size: TYPE.label.size, w: TYPE.label.w, tr: TYPE.label.tr }); o.h = 40; o.gap = 14; }
        else if (b.kind === 'figure') { o.size = TYPE.figure.size; o.h = pillBox(ctx, [b.text], TYPE.figure.size, { w: 700, tr: TYPE.figure.tr, lh: 1.0 }).h; o.gap = 26; }
        out.push(o); y = o.y + o.h + o.gap; bottom = Math.max(bottom, y - o.gap);
      });
      if (bottom <= limit || ++guard > 40) break;
      if (hookSize > TYPE.hook.min) hookSize -= 4; else if (stSize > TYPE.statement.min) stSize -= 4; else break;
    }
    return { blocks: out, bottom: bottom, hookSize: hookSize, stSize: stSize, fits: bottom <= limit };
  }
  function words(ctx, G, tl, sc) {
    var L = sc.layout, beat = sc.beat;
    L.blocks.forEach(function (o) {
      var b = o.b, t0 = (b.at || 0) * beat, tOut = (b.out == null) ? null : b.out * beat - MOTION.wordsOut - 0.02;
      var q = tOut == null ? 0 : clamp((tl - tOut) / MOTION.wordsOut);
      if (b.kind === 'hookpill' || b.kind === 'figure') {
        var p = b.instant ? 1 : clamp((tl - t0) / MOTION.pillIn);
        var spec = { w: 700, tr: b.kind === 'figure' ? TYPE.figure.tr : TYPE.hook.tr, lh: 1.0 };
        pill(ctx, [b.text], SAFE.l, o.y, o.size, spec, G[b.tone === 2 ? 'pill2' : 'pill'], p, q);
        return;
      }
      o.rows.forEach(function (r, k) {
        var p = b.instant ? 1 : clamp((tl - t0 - k * MOTION.stagger) / MOTION.wordsIn);
        textLine(ctx, r.s, SAFE.l, r.base, r.size, r.w, r.tr, G.fg, p, q);
      });
    });
  }
  function source(ctx, G, tl, sc) {
    if (!sc.source || tl < 0) return;
    var sp = TYPE.source, lines = sc.sourceLines, lh = sp.size * sp.lh;
    font(ctx, sp.size, sp.w, sp.tr); ctx.fillStyle = G.soft;
    for (var i = 0; i < lines.length; i++) ctx.fillText(lines[i], sc.sourceX || SAFE.l, sc.sourceUnder ? sc.layout.bottom + 50 + i * lh : 1236 - (lines.length - 1 - i) * lh);
  }

  /* ---------- Pictures: each one can carry a whole Reel ---------- */
  var PICTURES = {};

  /* RACE — lanes drawn to scale from one zero line. Comparisons, growth, the gap between two things. */
  PICTURES.race = function (ctx, G, tl, tg, spec, sc) {
    var x0 = SAFE.l, full = spec.length || 700, max = spec.max, beat = sc.beat, n = spec.lanes.length;
    var top = sc.layout.bottom + 18, bottom = sourceTop(sc) - 24;
    var res = spec.result ? pillBox(ctx, spec.result.lines, TYPE.pill.size, TYPE.pill) : null;
    var rowH = Math.min(236, (bottom - top - (res ? res.h + 22 : 0)) / n);
    var th = Math.max(60, Math.min(104, rowH - 58 - 40));
    spec.lanes.forEach(function (L, i) {
      var t = L.landed ? 99 : tl - (L.at || 0) * beat;
      var labelBase = top + i * rowH + 40, y = top + i * rowH + 58 + th / 2;
      if (t > -0.001) textLine(ctx, L.label, x0, labelBase, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, G.fg, L.landed ? 1 : clamp(t / MOTION.wordsIn), 0);
      if (t < 0) return;
      var p = L.landed ? 1 : outExpo(t / MOTION.race);
      var tip = x0 + full * L.value / max;
      var vw = widthOf(ctx, L.valueLabel, TYPE.value.size, TYPE.value.w, TYPE.value.tr);
      if (L.ghostTo && p > 0.98) {
        // the track this lane has not covered: open dashes out to the other lane's mark
        var gx0 = tip + 22 + (tip + 22 + vw > SAFE.r ? 0 : vw + 20), gx1 = x0 + full * L.ghostTo / max;
        var gp = L.landed ? 1 : outCubic((t - MOTION.race) / 0.5);
        ctx.save(); ctx.strokeStyle = G.soft; ctx.lineWidth = 6; ctx.lineCap = 'round';
        ctx.setLineDash([16, 18]); ctx.lineDashOffset = -((tg * 70) % 34);
        ctx.beginPath(); ctx.moveTo(gx0, y); ctx.lineTo(gx0 + (gx1 - gx0) * gp, y); ctx.stroke();
        ctx.setLineDash([]);
        if (gp >= 1) { ctx.beginPath(); ctx.moveTo(gx1, y - th * 0.42); ctx.lineTo(gx1, y + th * 0.42); ctx.stroke(); }
        ctx.restore();
      }
      var zp = L.landed ? 1 : outCubic((t + 0.05) / 0.2);
      ctx.strokeStyle = G.fg; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0 - 3, y - (th / 2 + 9) * zp); ctx.lineTo(x0 - 3, y + (th / 2 + 9) * zp); ctx.stroke();
      var st = G[L.color || 'lane'], len = p * full * L.value / max;
      var pulse = L.pulse ? 1 + 0.12 * Math.sin(tg * Math.PI * 2 / 1.2) : 1;
      // where the value goes: after the tip when there is room, else inside the lane at its head
      var inside = tip + 22 + vw > SAFE.r, vx = inside ? tip - th * 1.08 - vw : tip + 22;
      if (full * L.value / max < th * 1.15) bar(ctx, x0, y, Math.max(6, len), th, st, tg, false);     // a lane shorter than it is tall: a plain bar, still to scale
      else if (inside) {
        // keep the flowing marks clear of the words inside the lane
        ctx.save(); ctx.beginPath(); ctx.rect(x0 - 10, y - th, Math.max(0, vx - 24 - (x0 - 10)), th * 2); ctx.clip();
        var Pi = new Path().line(x0, y, x0 + full + 10, y).done(); lane(ctx, Pi, Math.max(th * 0.5, len), { w: th, style: st, t: tg, flatStart: true, dot: false });
        ctx.restore();
        ctx.save(); ctx.beginPath(); ctx.rect(Math.max(x0, vx - 24), y - th, W, th * 2); ctx.clip();
        var Pj = new Path().line(x0, y, x0 + full + 10, y).done(); lane(ctx, Pj, Math.max(th * 0.5, len), { w: th, style: st, t: tg, flatStart: true, dotScale: pulse, flow: false });
        ctx.restore();
      } else {
        var P = new Path().line(x0, y, x0 + full + 10, y).done();
        lane(ctx, P, Math.max(th * 0.5, len), { w: th, style: st, t: tg, flatStart: true, dotScale: pulse });
      }
      // a figure lands whole: the value appears only once the bar has reached scale
      var pv = L.landed ? 1 : clamp((t - MOTION.race * 0.82) / MOTION.wordsIn);
      textLine(ctx, L.valueLabel, vx, y + TYPE.value.size * 0.35, TYPE.value.size, TYPE.value.w, TYPE.value.tr, inside ? st.on : G.fg, pv, 0);
    });
    if (spec.result) {
      var pr = clamp((tl - spec.result.at * beat) / MOTION.pillIn);
      pill(ctx, spec.result.lines, x0, top + n * rowH + 6, TYPE.pill.size, TYPE.pill, G[spec.result.tone === 2 ? 'pill2' : 'pill'], pr, 0);
    }
  };

  /* STOPS — one line travels down through named stops and joins the spine. Timelines, lists, who pays whom. */
  PICTURES.stops = function (ctx, G, tl, tg, spec, sc) {
    var beat = sc.beat, w = spec.w || 48, xs = 132, R = 84, n = spec.stops.length;
    var yt = sc.layout.bottom + 46, first = yt + R + 92, lastMax = sourceTop(sc) - 96;
    var gap = n > 1 ? Math.min(228, (lastMax - first) / (n - 1)) : 0, ys = [];
    spec.stops.forEach(function (s, i) { ys.push(first + i * gap); });
    var P = new Path().line(-60, yt, xs - R, yt).arc(xs - R, yt + R, R, -Math.PI / 2, 0).line(xs, yt + R, xs, SPINE.y).done();
    var pre = (xs - R + 60) + Math.PI / 2 * R, lens = ys.map(function (y) { return pre + (y - (yt + R)); });
    // the line reaches each stop on its beat, slows, then moves on until it joins the spine
    var keys = [[-0.2, 0]];
    spec.stops.forEach(function (s, i) { keys.push([s.at * beat, lens[i]]); });
    keys.push([keys[keys.length - 1][0] + 1.2, P.length]);
    var len = tl < keys[0][0] ? 0 : P.length;
    for (var k = 1; k < keys.length; k++) {
      if (tl <= keys[k][0]) {
        var a = keys[k - 1], b = keys[k], p = clamp((tl - a[0]) / (b[0] - a[0]));
        len = a[1] + (b[1] - a[1]) * (k === keys.length - 1 ? inOutCubic(p) : outCubic(p)); break;
      }
    }
    lane(ctx, P, len, { w: w, style: G.lane, t: tg, dot: len > 0 && len < P.length - 6 });
    spec.stops.forEach(function (s, i) {
      var t = tl - s.at * beat, y = ys[i];
      stop(ctx, xs, y, 88, clamp((t + 0.03) / 0.2));
      if (t < 0) return;
      var tx = xs + 78;
      textLine(ctx, s.label.toUpperCase(), tx, y - 46, TYPE.label.size, TYPE.label.w, TYPE.label.tr, G.fg, clamp(t / MOTION.wordsIn), 0);
      pill(ctx, [s.pill], tx, y - 28, TYPE.pill.size, TYPE.pill, G.pill, clamp((t - 0.1) / MOTION.pillIn), 0);
    });
  };

  /* FEEDS — named lines come in from the side and drop into the spine. Who else is on this line. */
  PICTURES.feeds = function (ctx, G, tl, tg, spec, sc) {
    var beat = sc.beat, R = 84, w = spec.w || 56, n = spec.lines.length, K = sc.K;
    var srcH = sc.source ? sc.sourceLines.length * TYPE.source.size * TYPE.source.lh + 30 : 0;
    var top = sc.layout.bottom + srcH + 150, rowH = n > 1 ? Math.min(190, (SAFE.b - 30 - top) / (n - 1)) : 0;
    // the lines drop on the side of the frame the Reel's own stop is not on during this scene
    var mid = SPINE.x0 + (SPINE.x1 - SPINE.x0) * clamp(((sc.f0 + sc.f1) / 2 / FPS) / (K.frames / FPS - 0.6));
    var right = mid < W / 2;
    (spec.lines || []).forEach(function (L, i) {
      var t = tl - L.at * beat; if (t < 0) return;
      var y = top + i * rowH, x = right ? 930 - i * 170 : 270 + (n - 1 - i) * 170;   // each line turns left of the one above it
      var P = new Path().line(-60, y, x - R, y).arc(x - R, y + R, R, -Math.PI / 2, 0).line(x, y + R, x, SPINE.y).done();
      var len = outCubic(t / 1.1) * P.length;
      lane(ctx, P, len, { w: w, style: G[L.color || 'lane'], t: tg, dot: len < P.length - 4 });
      if (len >= P.length - 4) stop(ctx, x, SPINE.y, 76, clamp((t - 1.1) / 0.2));
      textLine(ctx, L.label.toUpperCase(), SAFE.l, y - w / 2 - 20, TYPE.label.size, TYPE.label.w, TYPE.label.tr, G.fg, clamp((t - 0.15) / MOTION.wordsIn), 0);
    });
  };

  /* A flat-ended bar with the same flowing marks as a lane. For pieces that are cut from a whole. */
  function bar(ctx, x, y, len, th, st, tg, flowOn) {
    if (len <= 1) return;
    ctx.fillStyle = st.fill; ctx.beginPath(); ctx.roundRect(x, y - th / 2, len, th, Math.min(12, len / 2)); ctx.fill();
    if (flowOn === false || len < 60) return;
    ctx.save(); ctx.beginPath(); ctx.rect(x + 10, y - th / 2, len - 20, th); ctx.clip();
    var dash = [Math.round(th * 0.34), Math.round(th * 0.62)];
    ctx.setLineDash(dash); ctx.lineDashOffset = -((tg * MOTION.flow) % (dash[0] + dash[1]));
    ctx.lineCap = 'round'; ctx.strokeStyle = st.flow; ctx.lineWidth = Math.max(7, th * 0.16);
    ctx.beginPath(); ctx.moveTo(x - 200, y); ctx.lineTo(x + len + 200, y); ctx.stroke();
    ctx.restore();
  }

  /* SPLIT — one bar, drawn to scale, and the share of it that moves away. Share shifts, who takes what. */
  PICTURES.split = function (ctx, G, tl, tg, spec, sc) {
    var beat = sc.beat, x0 = SAFE.l, full = spec.length || 840, th = spec.thickness || 100;
    var top = sc.layout.bottom + 24, labelBase = top + 40, y = top + 60 + th / 2, drop = th + 104;
    var t = tl - (spec.at || 0) * beat, ts = tl - spec.splitAt * beat;
    if (t < 0) return;
    var whole = G[spec.total.color || 'lane2'], moved = G[spec.moved.color || 'lane'];
    textLine(ctx, spec.total.label, x0, labelBase, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, G.fg, clamp(t / MOTION.wordsIn), 0);
    var p = outExpo(t / MOTION.race), cut = x0 + full * (1 - spec.moved.share);
    // the whole lands whole: its value appears once the bar has reached scale
    var vw = widthOf(ctx, spec.total.valueLabel, TYPE.chart.size, 700, 0);
    textLine(ctx, spec.total.valueLabel, x0 + full - vw, labelBase, TYPE.chart.size, 700, 0, G.fg, clamp((t - MOTION.race * 0.82) / MOTION.wordsIn), 0);
    if (ts < 0) { bar(ctx, x0, y, p * full, th, whole, tg); return; }
    var q = outCubic(ts / 0.7);
    bar(ctx, x0, y, cut - x0 - 6 * q, th, whole, tg);
    // where the moved share was: an open outline
    ctx.save(); ctx.strokeStyle = G.soft; ctx.lineWidth = 5; ctx.setLineDash([14, 14]); ctx.lineDashOffset = -((tg * 40) % 28);
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.roundRect(cut + 6, y - th / 2 + 3, x0 + full - cut - 9, th - 6, 12); if (q > 0.5) ctx.stroke(); ctx.restore();
    bar(ctx, cut + 6 * q, y + drop * q, x0 + full - cut - 6 * q, th, moved, tg);
    textLine(ctx, spec.stay.label, x0, y + th / 2 + 52, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, G.fg, clamp((ts - 0.35) / MOTION.wordsIn), 0);
    var mw = widthOf(ctx, spec.moved.label, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr);
    textLine(ctx, spec.moved.label, Math.min(cut + 6, SAFE.r - mw), y + drop + th / 2 + 52, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, G.fg, clamp((ts - 0.6) / MOTION.wordsIn), 0);
    if (spec.moved.pill) {
      var b = pillBox(ctx, [spec.moved.pill], TYPE.pill.size, TYPE.pill);
      pill(ctx, [spec.moved.pill], x0, y + drop - b.h / 2, TYPE.pill.size, TYPE.pill, G.pill, clamp((ts - 0.75) / MOTION.pillIn), 0);
    }
  };

  /* FILL — a field of equal units that fills one by one. Counts: days, racks, deals. */
  PICTURES.fill = function (ctx, G, tl, tg, spec, sc) {
    var beat = sc.beat, n = spec.count, cols = spec.cols, rows = Math.ceil(n / cols), x0 = SAFE.l, wAll = SAFE.r - SAFE.l;
    var res = spec.result ? pillBox(ctx, spec.result.lines, TYPE.pill.size, TYPE.pill) : null;
    var top = sc.layout.bottom + 24 + (spec.label ? 56 : 0), bottom = sourceTop(sc) - 24 - (res ? res.h + 22 : 0);
    var gap = 12, uw = (wAll - (cols - 1) * gap) / cols, rg = 16, uh = Math.min(132, (bottom - top - (rows - 1) * rg) / rows);
    var t = tl - (spec.at || 0) * beat, dur = (spec.dur || 4) * beat;
    if (t < 0) return;
    if (spec.label) textLine(ctx, spec.label, x0, top - 18, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, G.fg, clamp(t / MOTION.wordsIn), 0);
    var st = G[spec.color || 'lane'], wave = (tg * 14) % (cols + 16);
    for (var i = 0; i < n; i++) {
      var pu = clamp((t - i / n * dur) / 0.14); if (pu <= 0) break;
      var c = i % cols, r = Math.floor(i / cols), h = uh * (pu >= 1 ? 1 : outBack(pu));
      var lit = Math.abs(c - (wave - 8 + r * 1.5)) < 1.1 && t > dur;       // once full, a light keeps running across the field
      ctx.fillStyle = lit ? st.flow : st.fill;
      ctx.beginPath(); ctx.roundRect(x0 + c * (uw + gap), top + r * (uh + rg) + (uh - h), uw, h, Math.min(8, uw / 2)); ctx.fill();
    }
    if (res) pill(ctx, spec.result.lines, x0, top + rows * (uh + rg) + 6, TYPE.pill.size, TYPE.pill, G[spec.result.tone === 2 ? 'pill2' : 'pill'], clamp((tl - spec.result.at * beat) / MOTION.pillIn), 0);
  };

  /* FLOW — units ride a line past a gate at a steady beat. Rates: one every so often. */
  PICTURES.flow = function (ctx, G, tl, tg, spec, sc) {
    var beat = sc.beat, w = spec.w || 100, y = spec.y || Math.min(sourceTop(sc) - 30 - 44 - w / 2, sc.layout.bottom + 190);
    var t = tl - (spec.at || 0) * beat, first = sc.i === 0;
    if (t < 0 && !first) return;
    var P = new Path().line(-w, y, W + w * 2, y).done();
    var len = first ? P.length : outCubic(t / 0.9) * P.length, headX = -w + len;
    lane(ctx, P, len, { w: w, style: G[spec.color || 'lane2'], t: tg, dot: false, flow: false });
    var period = (spec.every || 1) * beat, v = spec.speed || 330, gate = spec.gateX || 790;
    // the gate the units pass
    ctx.strokeStyle = G.fg; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(gate, y - w / 2 - 44); ctx.lineTo(gate, y - w / 2 - 8); ctx.moveTo(gate, y + w / 2 + 8); ctx.lineTo(gate, y + w / 2 + 44); ctx.stroke();
    var k0 = Math.floor((tl - (W + 200 - gate) / v) / period), k1 = Math.ceil((tl + (gate + 200) / v) / period);
    for (var k = k0; k <= k1; k++) {
      var x = gate + (tl - k * period) * v;
      if (x < -80 || x > W + 80 || x > headX) continue;
      var since = tl - k * period;                                         // seconds since this unit passed the gate
      stop(ctx, x, y, w * 0.86, 1);
      if (since >= 0 && since < 0.3) {                                     // a ring opens at the gate as each unit passes
        ctx.strokeStyle = G.fg; ctx.lineWidth = 6 * (1 - since / 0.3); ctx.beginPath(); ctx.arc(gate, y, w * 0.5 + since * 220, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (spec.label) textLine(ctx, spec.label.toUpperCase(), SAFE.l, y - w / 2 - 62, TYPE.label.size, TYPE.label.w, TYPE.label.tr, G.fg, first ? 1 : clamp((t - 0.2) / MOTION.wordsIn), 0);
  };

  /* ---------- Scenes, wipes, frames ---------- */
  function compile(story, ctx) {
    var beat = 60 / (story.bpm || 100), f = 0;
    var scenes = story.scenes.map(function (s, i) {
      var n = Math.round(s.beats * beat * FPS);
      var sc = {}; for (var k in s) sc[k] = s[k];
      sc.i = i; sc.f0 = f; sc.f1 = f + n; sc.dur = n / FPS; sc.beat = beat; f += n;
      if (i === 0) (sc.words || []).forEach(function (b) { if (!b.at) b.instant = true; });
      if (sc.picture && sc.picture.type === 'stops') sc.sourceX = 210;
      if (sc.picture && sc.picture.type === 'feeds') sc.sourceUnder = true;
      if (sc.picture && sc.picture.type === 'flow') sc.reserve = 330;   // room the picture needs under the words
      if (sc.source) sc.sourceLines = wrap(ctx, sc.source, TYPE.source.size, TYPE.source.w, TYPE.source.tr, SAFE.r - (sc.sourceX || SAFE.l));
      sc.layout = layoutWords(ctx, sc);
      return sc;
    });
    var K = { story: story, scenes: scenes, frames: f, beat: beat };
    scenes.forEach(function (sc) { sc.K = K; });
    return K;
  }
  function drawScene(ctx, K, sc, f) {
    var tl = (f - sc.f0) / FPS, tg = f / FPS, G = GROUND[sc.ground || 'paper'];
    ctx.fillStyle = G.bg; ctx.fillRect(0, 0, W, H);
    world(ctx, G, tg);
    spine(ctx, G, K, sc, tl, tg, 'line');
    if (sc.picture && PICTURES[sc.picture.type]) PICTURES[sc.picture.type](ctx, G, tl, tg, sc.picture, sc);
    spine(ctx, G, K, sc, tl, tg, 'stop');
    words(ctx, G, tl, sc);
    source(ctx, G, tl, sc);
    header(ctx, G, K);
  }
  function wipeEdge(p) { return -260 + inOutCubic(p) * (W + 520); }
  function frame(ctx, K, f) {
    var S = K.scenes, i = 0;
    while (i < S.length - 1 && f >= S[i + 1].f0) i++;
    var from = null, to = null, k = 0;
    if (i < S.length - 1 && f >= S[i + 1].f0 - MOTION.wipeLead) { from = S[i]; to = S[i + 1]; k = f - (to.f0 - MOTION.wipeLead); }
    else if (i > 0 && f < S[i].f0 + (MOTION.wipeFrames - MOTION.wipeLead)) { from = S[i - 1]; to = S[i]; k = f - (to.f0 - MOTION.wipeLead); }
    if (!to) { drawScene(ctx, K, S[i], f); return; }
    var p = (k + 1) / MOTION.wipeFrames, ex = wipeEdge(p), skew = 120;
    drawScene(ctx, K, from, f);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-400, 0); ctx.lineTo(ex + skew, 0); ctx.lineTo(ex - skew, H); ctx.lineTo(-400, H); ctx.closePath(); ctx.clip();
    drawScene(ctx, K, to, f);
    ctx.restore();
    // the leading edge: one band of the incoming scene's line colour pushes the old scene out
    var bw = 64; ctx.fillStyle = GROUND[to.ground || 'paper'].wipe;
    ctx.beginPath(); ctx.moveTo(ex + skew, 0); ctx.lineTo(ex + skew + bw, 0); ctx.lineTo(ex - skew + bw, H); ctx.lineTo(ex - skew, H); ctx.closePath(); ctx.fill();
  }

  /* Every landing in the picture is a cue for the sound, taken from the same timings. */
  function cues(K) {
    var out = [];
    K.scenes.forEach(function (sc, i) {
      var t0 = sc.f0 / FPS, beat = sc.beat;
      if (i > 0) out.push({ t: t0, type: 'wipe', ground: sc.ground });
      (sc.words || []).forEach(function (b) {
        var type = (b.kind === 'hook' || b.kind === 'hookpill') ? (i === 0 && !b.at ? 'open' : 'take') : (b.kind === 'figure') ? 'figure' : (b.kind === 'label') ? null : 'line';
        if (type) out.push({ t: t0 + (b.at || 0) * beat, type: type });
      });
      var pic = sc.picture || {};
      if (pic.type === 'race') {
        pic.lanes.forEach(function (L) { if (!L.landed) { out.push({ t: t0 + L.at * beat, type: 'go' }); out.push({ t: t0 + L.at * beat + MOTION.race * 0.82, type: 'land', size: L.value / pic.max }); } });
        if (pic.result) out.push({ t: t0 + pic.result.at * beat, type: 'pill' });
      }
      if (pic.type === 'stops') pic.stops.forEach(function (s) { out.push({ t: t0 + s.at * beat, type: 'stop' }); });
      if (pic.type === 'split') { out.push({ t: t0 + (pic.at || 0) * beat, type: 'go' }); out.push({ t: t0 + (pic.at || 0) * beat + MOTION.race * 0.82, type: 'land', size: 1 }); out.push({ t: t0 + pic.splitAt * beat, type: 'figure' }); if (pic.moved.pill) out.push({ t: t0 + pic.splitAt * beat + 0.75, type: 'pill' }); }
      if (pic.type === 'fill') { out.push({ t: t0 + (pic.at || 0) * beat, type: 'go' }); out.push({ t: t0 + ((pic.at || 0) + (pic.dur || 4)) * beat, type: 'land', size: 1 }); if (pic.result) out.push({ t: t0 + pic.result.at * beat, type: 'pill' }); }
      if (pic.type === 'feeds') pic.lines.forEach(function (L) { out.push({ t: t0 + L.at * beat, type: 'go' }); out.push({ t: t0 + L.at * beat + 1.1, type: 'stop' }); });
    });
    // one sound per moment: merge cues that fall within a twentieth of a second, keeping the strongest
    var rank = { open: 9, take: 8, figure: 7, pill: 6, land: 5, stop: 4, wipe: 3, line: 2, go: 1 };
    out.sort(function (a, b) { return a.t - b.t || rank[b.type] - rank[a.type]; });
    var merged = [];
    out.forEach(function (c) {
      var last = merged[merged.length - 1];
      if (last && Math.abs(c.t - last.t) < 0.05 && c.type !== 'wipe' && last.type !== 'wipe') { if (rank[c.type] > rank[last.type]) merged[merged.length - 1] = c; }
      else merged.push(c);
    });
    return merged.map(function (c) { c.t = Math.round(c.t * 1000) / 1000; return c; });
  }

  /* Facts a checker needs, measured from the storyboard itself. */
  function stats(K) {
    var wordsN = 0;
    function count(s) { return String(s).trim().split(/\s+/).filter(Boolean).length; }
    var per = K.scenes.map(function (sc) {
      var n = 0;
      (sc.words || []).forEach(function (b) { if (b.lines) b.lines.forEach(function (l) { n += count(l); }); if (b.text) n += count(b.text); });
      var pic = sc.picture || {};
      (pic.lanes || []).forEach(function (L) { if (L.label) n += count(L.label); if (L.valueLabel) n += count(L.valueLabel); });
      (pic.lines || []).forEach(function (L) { if (L.label) n += count(L.label); });
      if (pic.type === 'split') n += count(pic.total.label) + count(pic.total.valueLabel) + count(pic.stay.label) + count(pic.moved.label) + (pic.moved.pill ? count(pic.moved.pill) : 0);
      if (pic.label) n += count(pic.label);
      (pic.stops || []).forEach(function (s) { n += count(s.label) + count(s.pill); });
      if (pic.result) pic.result.lines.forEach(function (l) { n += count(l); });
      wordsN += n;
      return { id: sc.id, seconds: sc.dur, words: n, perSecond: Math.round(n / sc.dur * 10) / 10, hookSize: sc.layout.hookSize, statementSize: sc.layout.stSize, wordsBottom: Math.round(sc.layout.bottom), sourceTop: Math.round(sourceTop(sc)), fits: sc.layout.fits };
    });
    return { seconds: K.frames / FPS, frames: K.frames, words: wordsN, wordsPerSecond: Math.round(wordsN / (K.frames / FPS) * 100) / 100, scenes: per };
  }


  /* Every word the Reel shows, scene by scene, exactly as drawn. The check reads this instead of frames. */
  function words_(K) {
    return K.scenes.map(function (sc) {
      var out = [];
      (sc.words || []).forEach(function (b) {
        if (b.kind === 'label') out.push(b.text.toUpperCase());
        else if (b.text) out.push(b.text);
        else (b.lines || []).forEach(function (l) { out.push(l); });
      });
      var p = sc.picture || {};
      if (p.type === 'race') { p.lanes.forEach(function (L) { out.push(L.label); out.push(L.valueLabel); }); if (p.result) p.result.lines.forEach(function (l) { out.push(l); }); }
      if (p.type === 'stops') p.stops.forEach(function (s) { out.push(s.label.toUpperCase()); out.push(s.pill); });
      if (p.type === 'feeds') p.lines.forEach(function (L) { out.push(L.label.toUpperCase()); });
      if (p.type === 'split') { out.push(p.total.label); out.push(p.total.valueLabel); out.push(p.stay.label); out.push(p.moved.label); if (p.moved.pill) out.push(p.moved.pill); }
      if (p.type === 'fill') { if (p.label) out.push(p.label); if (p.result) p.result.lines.forEach(function (l) { out.push(l); }); }
      if (p.type === 'flow' && p.label) out.push(p.label.toUpperCase());
      if (sc.source) out.push(sc.sourceLines.join(' '));
      return { id: sc.id, start: sc.f0 / FPS, settled: Math.round((sc.f1 - 8) / FPS * 100) / 100, lines: out };
    });
  }

  /* What will not fit, said plainly, before anything is rendered. */
  function problems(K, ctx) {
    var out = [], maxW = SAFE.r - SAFE.l;
    function wide(sc, what, s, size, w, tr, room) {
      var over = widthOf(ctx, s, size, w, tr) - (room || maxW);
      if (over > 2) out.push('scene "' + sc.id + '": ' + what + ' "' + s + '" is ' + Math.ceil(over) + 'px too wide. Shorten it or break it into two lines.');
    }
    K.scenes.forEach(function (sc) {
      var L = sc.layout;
      if (!L.fits) out.push('scene "' + sc.id + '": the words do not fit above the ' + (sc.reserve ? 'picture' : 'source line') + '. Cut a line, or move a statement into its own scene.');
      L.blocks.forEach(function (o) {
        var b = o.b;
        if (b.kind === 'hookpill' || b.kind === 'figure') wide(sc, 'the pill', b.text, o.size, 700, b.kind === 'figure' ? TYPE.figure.tr : TYPE.hook.tr, maxW - o.size * 0.48);
        o.rows.forEach(function (r) { wide(sc, 'the line', r.s, r.size, r.w, r.tr); });
      });
      var p = sc.picture || {}, pillRoom = maxW - TYPE.pill.size * 0.48;
      if (p.type === 'race') {
        var full = p.length || 700, n = p.lanes.length;
        var res = p.result ? pillBox(ctx, p.result.lines, TYPE.pill.size, TYPE.pill) : null;
        var rowH = (sourceTop(sc) - 24 - (L.bottom + 18) - (res ? res.h + 22 : 0)) / n;
        if (rowH < 150) out.push('scene "' + sc.id + '": ' + n + ' lanes and their labels do not fit under these words. Use fewer lanes, a shorter statement, or a second scene.');
        p.lanes.forEach(function (La) {
          wide(sc, 'the lane label', La.label, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr);
          var tip = SAFE.l + full * La.value / p.max;
          var thP = Math.max(60, Math.min(104, rowH - 58 - 40));
          wide(sc, 'the value', La.valueLabel, TYPE.value.size, TYPE.value.w, TYPE.value.tr, Math.max(SAFE.r - tip - 22, full * La.value / p.max - thP * 1.08 - 30));
        });
        if (p.result) p.result.lines.forEach(function (l) { wide(sc, 'the result pill line', l, TYPE.pill.size, TYPE.pill.w, TYPE.pill.tr, pillRoom); });
      }
      if (p.type === 'stops') {
        var first = L.bottom + 46 + 84 + 92, gap = p.stops.length > 1 ? (sourceTop(sc) - 96 - first) / (p.stops.length - 1) : 999;
        if (gap < 150) out.push('scene "' + sc.id + '": ' + p.stops.length + ' stops do not fit under these words. Use fewer stops or a shorter statement.');
        p.stops.forEach(function (s) { wide(sc, 'the stop pill', s.pill, TYPE.pill.size, TYPE.pill.w, TYPE.pill.tr, SAFE.r - 210 - TYPE.pill.size * 0.48); });
      }
      if (p.type === 'split') {
        var cut = SAFE.l + (p.length || 840) * (1 - p.moved.share);
        wide(sc, 'the label', p.moved.label, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr);
        wide(sc, 'the label', p.stay.label, TYPE.chart.size, TYPE.chart.w, TYPE.chart.tr, cut - SAFE.l - 20);
        if (p.moved.pill) wide(sc, 'the pill', p.moved.pill, TYPE.pill.size, TYPE.pill.w, TYPE.pill.tr, cut - SAFE.l - 30 - TYPE.pill.size * 0.48);
        var y2 = L.bottom + 24 + 60 + 100 + 104 + 100 + 60;
        if (y2 > sourceTop(sc) - 10) out.push('scene "' + sc.id + '": the split does not fit under these words. Shorten the statement to two lines or fewer.');
      }
      if (p.type === 'fill') {
        var rows = Math.ceil(p.count / p.cols), resF = p.result ? pillBox(ctx, p.result.lines, TYPE.pill.size, TYPE.pill) : null;
        var uh = (sourceTop(sc) - 24 - (resF ? resF.h + 22 : 0) - (L.bottom + 24 + (p.label ? 56 : 0)) - (rows - 1) * 16) / rows;
        if (uh < 44) out.push('scene "' + sc.id + '": the field of ' + p.count + ' units does not fit. Use more columns or a shorter statement.');
        if (p.result) p.result.lines.forEach(function (l) { wide(sc, 'the result pill line', l, TYPE.pill.size, TYPE.pill.w, TYPE.pill.tr, pillRoom); });
      }
      if (p.type === 'feeds' && p.lines.length > 3) out.push('scene "' + sc.id + '": feeds takes three lines at most.');
    });
    return out;
  }

  root.FrontierInputs = root.FrontierInputs || {};
  root.FrontierInputs.reel = {
    W: W, H: H, FPS: FPS, SAFE: SAFE, TYPE: TYPE, MOTION: MOTION, GROUND: GROUND, SPINE: SPINE, PICTURES: PICTURES,
    compile: compile, frame: frame, cues: cues, stats: stats, words: words_, problems: problems,
    tools: { Path: Path, lane: lane, stop: stop, pill: pill, pillBox: pillBox, textLine: textLine, widthOf: widthOf, font: font, sourceTop: sourceTop, clamp: clamp, outCubic: outCubic, outExpo: outExpo, outBack: outBack, inOutCubic: inOutCubic }
  };
})(typeof window !== 'undefined' ? window : this);
