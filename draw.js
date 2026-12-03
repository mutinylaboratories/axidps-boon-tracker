// Boon Tracker's drawing on a 2D canvas: each boon's icon, its countdown, stack count, sweep and
// warning. Loaded in a page it sets `boonDraw`.
(function (root) {
  "use strict";

  const rgba = (r, g, b, a) => `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;

  // The icon's outline: a square with a peaked top, at (x, y) with side s, inset by a fraction.
  function shield(x, y, s, inset) {
    const lo = inset, hi = 1 - inset, shoulder = 0.28 + inset * 0.4;
    return [[x + s * 0.5, y + s * lo], [x + s * hi, y + s * shoulder], [x + s * hi, y + s * hi],
      [x + s * lo, y + s * hi], [x + s * lo, y + s * shoulder]];
  }

  function path(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function fillPoly(ctx, pts, col) { path(ctx, pts); ctx.fillStyle = col; ctx.fill(); }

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
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, px * 0.12);
    ctx.strokeStyle = rgba(0, 0, 0, alpha);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = col;
    ctx.fillText(text, x, y);
    ctx.textBaseline = "alphabetic";
  }

  // Where the parts go: the icon's side, the whole overlay, the icon's corner, the countdown's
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

  // One boon at one moment. `image` is the boon's loaded game icon, or null. Only the game icon
  // is drawn: a boon whose icon hasn't loaded yet draws nothing at all (no stand-in); `false`
  // says so.
  function drawBoon(ctx, lay, cfg, boonId, s, timeS, image, model) {
    const size = lay.size, x = lay.icon[0], y = lay.icon[1];
    const red = !s.active && cfg.down === "red";
    const alpha = cfg.opacity * (s.active || red ? 1 : 0.35);
    if (!image) return false;
    ctx.globalAlpha = alpha;
    ctx.drawImage(image, x, y, size, size);
    ctx.globalAlpha = 1;
    if (!s.active) {
      // Dimmed: darkened to about 59% (a tint of 150/255). Red: tinted red and outlined in red,
      // steady (the warning's outline pulses). Either way on the icon's own pixels only.
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = red ? rgba(225, 30, 20, 0.5) : rgba(0, 0, 0, 0.41);
      ctx.fillRect(x, y, size, size);
      ctx.globalCompositeOperation = "source-over";
      if (red) {
        path(ctx, shield(x, y, size, 0.02));
        ctx.strokeStyle = rgba(255, 45, 30, cfg.opacity);
        ctx.lineWidth = Math.max(2, size * 0.05);
        ctx.lineJoin = "round";
        ctx.stroke();
      }
      return true;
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

    if (cfg.uptime && s.uptime_ms > 0) {
      const px = Math.max(9, size * 0.2);
      const t = String(Math.floor(s.uptime_ms / 1000));
      const us = measureNumber(ctx, cfg, px, t);
      drawNumber(ctx, cfg, px, x + size * 0.05, y + size * 0.97 - us[1], rgba(180, 230, 255, cfg.opacity), cfg.opacity, t);
    }

    if (cfg.stacks && s.stacks > 1) {
      const px = Math.max(9, size * 0.24);
      const t = String(s.stacks);
      const ss = measureNumber(ctx, cfg, px, t);
      drawNumber(ctx, cfg, px, x + size * 0.95 - ss[0], y + size * 0.97 - ss[1], rgba(255, 255, 255, cfg.opacity), cfg.opacity, t);
    }
    return true;
  }

  const api = {layout, drawBoon, warning, shield};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.boonDraw = api;
})(typeof window !== "undefined" ? window : globalThis);
