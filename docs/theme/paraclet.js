// Torn edges for h1 titles, like on the "Ten names" board: each title gets
// an uneven outline that is stable (derived from its text), never redrawn at
// random on each load.
(function () {
  "use strict";

  // Deterministic pseudo-random generator (mulberry32) seeded by the text.
  function seeded(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function () {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Same set of tears as the board: 0, 2, 3, 7 or 12 %.
  const TEARS = [0, 2, 3, 7, 12];

  function tornPolygon(text) {
    const rnd = seeded(text);
    const pick = () => TEARS[Math.floor(rnd() * TEARS.length)];
    const steps = 22;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      pts.push(`${(100 * i / steps).toFixed(1)}% ${pick().toFixed(1)}%`);
    }
    for (const y of [20, 40, 60, 80]) pts.push(`${(99 + rnd()).toFixed(1)}% ${y}.0%`);
    for (let i = steps; i >= 0; i--) {
      pts.push(`${(100 * i / steps).toFixed(1)}% ${(100 - pick()).toFixed(1)}%`);
    }
    for (const y of [80, 60, 40, 20]) pts.push(`${(rnd() * 1.2).toFixed(1)}% ${y}.0%`);
    return `polygon(${pts.join(",")})`;
  }

  function tear() {
    for (const h1 of document.querySelectorAll(".content h1")) {
      h1.style.clipPath = tornPolygon(h1.textContent.trim());
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tear);
  } else {
    tear();
  }
})();
