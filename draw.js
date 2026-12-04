// How Boon Tracker shows a boon: its icon as a page image (axidps's own SVG), and over it, on a
// 2D canvas, its countdown, stack count, sweep and outlines. axidps's browser shows an SVG as an
// image but draws nothing from one on a canvas, so the icon can't be part of the canvas.
// Loaded in a page it sets `boonDraw`.
(function (root) {
  "use strict";

  const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;

  // axidps's boon icons (axidps.buffIcon) are 934 × 1019 pictures of one shape: a house, its peak
  // at the top centre and its roof meeting the sides 21% of the way down, filling the picture.
  const ICON_ASPECT = 934 / 1019;

  // Where the icon goes in its square of side s at (x, y): [x, y, width, height], as tall as the
  // square and centred across it.
  function iconBox(x, y, s) {
    const w = s * ICON_ASPECT;
    return [x + (s - w) / 2, y, w, s];
  }

  // The icon's outline, inset by a fraction of its size.
  function shield(x, y, s, inset) {
    const [bx, by, bw, bh] = iconBox(x, y, s);
    const l = bx + bw * (0.009 + inset), r = bx + bw * (0.991 - inset);
    const top = by + bh * (0.008 + inset), shoulder = by + bh * (0.209 + inset * 0.4), bottom = by + bh * (0.991 - inset);
    return [[bx + bw / 2, top], [r, shoulder], [r, bottom], [l, bottom], [l, shoulder]];
  }

  function path(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function fillPoly(ctx, pts, col) { path(ctx, pts); ctx.fillStyle = col; ctx.fill(); }

  // The icon's page image: its opacity and a CSS filter. A boon that is down and dimmed is
  // see-through and darkened to about 59%; down and red, it is drawn as it is and drawBoon tints
  // it red.
  function iconLook(cfg, s) {
    if (s.active || cfg.down === "red") return {opacity: cfg.opacity, filter: ""};
    return {opacity: cfg.opacity * 0.35, filter: "brightness(0.59)"};
  }

  // A dashed outline where the icon would be: the place a hidden boon leaves, in the pictures.
  function dashedShield(ctx, lay) {
    path(ctx, shield(lay.icon[0], lay.icon[1], lay.size, 0.02));
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(160,170,185,0.6)";
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- Numbers: the theme's font, bold, with a dark outline ----
  // `~` (a boon with no end) is drawn as an infinity sign instead: two rings, outlined the same.
  const ringsSize = px => { const h = px * 0.72; return [h * 1.1, h * 1.15]; };

  function rings(ctx, x0, y0, px, col, grow) {
    const h = px * 0.72, t = h * 0.15;
    const r = h * 0.21, mx = x0 + t * 0.5 + h * 0.475, my = y0 + t * 0.5 + h * 0.5;
    ctx.strokeStyle = col;
    ctx.lineWidth = t * 0.8 + grow * 2;
    for (const dx of [-r * 1.05, r * 1.05]) {
      ctx.beginPath(); ctx.arc(mx + dx, my, r, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // A number's size at `px`.
  function measureNumber(ctx, cfg, px, text) {
    if (text === "~") return ringsSize(px);
    ctx.font = `700 ${px}px ${cfg.font}`;
    return [ctx.measureText(text).width, px];
  }

  function drawNumber(ctx, cfg, px, x, y, col, alpha, text) {
    if (text === "~") {
      rings(ctx, x, y, px, rgba(0, 0, 0, alpha), Math.max(1.5, px * 0.72 * 0.09));
      rings(ctx, x, y, px, col, 0);
      return;
    }
    ctx.font = `700 ${px}px ${cfg.font}`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left"; // (x, y) is the number's top left, whatever the canvas was left with
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, px * 0.12);
    ctx.strokeStyle = rgba(0, 0, 0, alpha);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = col;
    ctx.fillText(text, x, y);
    ctx.textBaseline = "alphabetic";
  }

  // Where the parts go: the icon's square, the whole overlay, the icon's corner, the countdown's
  // size and the gap between them.
  function layout(ctx, cfg) {
    const size = cfg.size;
    const textPx = Math.max(10, size * 0.42 * cfg.textScale);
    const gap = Math.max(2, size * 0.04);
    // Room for the widest countdown, so the overlay does not change size every tick.
    const box = measureNumber(ctx, cfg, textPx, "00.0");
    if (cfg.textPos === "below") {
      const w = Math.max(size, box[0]);
      return {size, total: [w, size + gap + box[1]], icon: [(w - size) / 2, 0], textPx, gap};
    }
    if (cfg.textPos === "right") {
      const h = Math.max(size, box[1]);
      return {size, total: [size + gap + box[0], h], icon: [0, (h - size) / 2], textPx, gap};
    }
    return {size, total: [size, size], icon: [0, 0], textPx, gap};
  }

  const warning = (cfg, s) => s.active && !s.permanent && cfg.warnSeconds > 0 && s.remaining_ms < cfg.warnSeconds * 1000;

  // One boon at one moment, over its icon: the caller puts the icon's page image at iconBox,
  // looking as iconLook says. `fill`: a colour to draw the icon's shape in instead, for a boon
  // with no icon (axidps before 1.1.5, or an icon that didn't load).
  function drawBoon(ctx, lay, cfg, s, timeS, model, fill) {
    const size = lay.size, x = lay.icon[0], y = lay.icon[1];
    const red = !s.active && cfg.down === "red";
    if (fill) {
      const look = iconLook(cfg, s);
      ctx.globalAlpha = look.opacity;
      fillPoly(ctx, shield(x, y, size, 0), fill);
      if (look.filter) fillPoly(ctx, shield(x, y, size, 0), rgba(0, 0, 0, 0.41));
      ctx.globalAlpha = 1;
    }
    if (!s.active) {
      if (red) {
        // Tinted red (the icon fills its outline, so the tint covers the icon and nothing else)
        // and outlined in red, steady (the warning's outline pulses).
        fillPoly(ctx, shield(x, y, size, 0), rgba(225, 30, 20, 0.5 * cfg.opacity));
        path(ctx, shield(x, y, size, 0.02));
        ctx.strokeStyle = rgba(255, 45, 30, cfg.opacity);
        ctx.lineWidth = Math.max(2, size * 0.05);
        ctx.lineJoin = "round";
        ctx.stroke();
      }
      return;
    }

    if (cfg.sweep && !s.permanent && s.peak_ms > 0) {
      const frac = Math.max(0, Math.min(1, s.remaining_ms / s.peak_ms));
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, size, size * (1 - frac));
      ctx.clip();
      fillPoly(ctx, shield(x, y, size, 0.02), rgba(0, 0, 0, 0.55 * cfg.opacity));
      ctx.restore();
    }

    const warn = warning(cfg, s);
    if (warn) {
      const pulse = 0.55 + 0.45 * Math.sin(timeS * 12);
      path(ctx, shield(x, y, size, 0.02));
      ctx.strokeStyle = rgba(255, 60, 40, pulse * cfg.opacity);
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.lineJoin = "round";
      ctx.stroke();
    }

    const text = model.countdownText(s, cfg.decimals);
    const ts = measureNumber(ctx, cfg, lay.textPx, text);
    let at;
    if (cfg.textPos === "below") at = [(lay.total[0] - ts[0]) / 2, y + size + lay.gap];
    else if (cfg.textPos === "right") at = [x + size + lay.gap, (lay.total[1] - ts[1]) / 2];
    else at = [x + (size - ts[0]) / 2, y + size * 0.56 - ts[1] / 2];
    const col = warn ? rgba(255, 90, 70, cfg.opacity) : rgba(255, 255, 255, cfg.opacity);
    drawNumber(ctx, cfg, lay.textPx, at[0], at[1], col, cfg.opacity, text);

    // The corner numbers sit inside the icon itself, which is a little narrower than its square.
    const [bx, , bw] = iconBox(x, y, size);
    if (cfg.uptime && s.uptime_ms > 0) {
      const px = Math.max(9, size * 0.2);
      const t = String(Math.floor(s.uptime_ms / 1000));
      const us = measureNumber(ctx, cfg, px, t);
      drawNumber(ctx, cfg, px, bx + bw * 0.06, y + size * 0.97 - us[1], rgba(180, 230, 255, cfg.opacity), cfg.opacity, t);
    }

    if (cfg.stacks && s.stacks > 1) {
      const px = Math.max(9, size * 0.24);
      const t = String(s.stacks);
      const ss = measureNumber(ctx, cfg, px, t);
      drawNumber(ctx, cfg, px, bx + bw * 0.94 - ss[0], y + size * 0.97 - ss[1], rgba(255, 255, 255, cfg.opacity), cfg.opacity, t);
    }
  }

  // The icons of one canvas, as page images in `host` under `canvas`. show(items) puts one image
  // per item, {src, x, y, w, h, opacity, filter} with x to h as CSS lengths, and hides the rest;
  // it changes only what differs from last time. `failed(src)` is told of an icon that doesn't
  // load.
  function iconLayer(host, canvas, failed = () => {}) {
    const imgs = [];
    const was = [];
    function show(items) {
      items.forEach((it, i) => {
        let img = imgs[i];
        if (!img) {
          img = document.createElement("img");
          img.alt = "";
          img.draggable = false;
          img.style.cssText = "position: absolute; pointer-events: none; user-select: none;";
          img.addEventListener("error", () => failed(img.getAttribute("src")));
          host.insertBefore(img, canvas);
          imgs[i] = img;
        }
        const w = was[i] || {};
        if (w.src !== it.src) img.setAttribute("src", it.src);
        if (w.x !== it.x) img.style.left = it.x;
        if (w.y !== it.y) img.style.top = it.y;
        if (w.w !== it.w) img.style.width = it.w;
        if (w.h !== it.h) img.style.height = it.h;
        if (w.opacity !== it.opacity) img.style.opacity = String(it.opacity);
        if (w.filter !== it.filter) img.style.filter = it.filter || "none";
        if (w.hidden !== false) img.style.display = "block";
        was[i] = {...it, hidden: false};
      });
      for (let i = items.length; i < imgs.length; i++) {
        if (!was[i] || was[i].hidden !== true) { imgs[i].style.display = "none"; was[i] = {hidden: true}; }
      }
    }
    return {show};
  }

  const api = {layout, drawBoon, warning, shield, iconBox, iconLook, dashedShield, iconLayer, ICON_ASPECT};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonDraw = api;
})(typeof window !== "undefined" ? window : globalThis);
