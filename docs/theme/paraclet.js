// Bords déchirés des titres h1, comme sur la planche « Dix noms » : chaque
// titre reçoit un tracé irrégulier, stable (dérivé de son texte), jamais tiré
// au hasard à chaque chargement.
(function () {
  "use strict";

  // Générateur pseudo-aléatoire déterministe (mulberry32) amorcé par le texte.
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

  // Même vocabulaire de déchirures que la planche : 0, 2, 3, 7 ou 12 %.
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
