// Page dressing for the documentation:
// - torn edges for h1 titles, like on the "Ten names" board, stable per title;
// - an SVG "ink" filter that gives red marks the ragged edge of a stamp;
// - sections regrouped like on blood-lang.org: each h2 goes into a left rail,
//   its content on the right;
// - external links get an arrow;
// - bold highlights that wrap over several lines are flagged.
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

  // The ink filter: a little turbulence displaces the edges of red shapes.
  function addInkFilter() {
    if (document.getElementById("paraclet-ink")) return;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.setAttribute("aria-hidden", "true");
    svg.style.position = "absolute";
    svg.innerHTML =
      '<filter id="paraclet-ink" x="-5%" y="-20%" width="110%" height="140%">' +
      '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="noise"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="noise" scale="2.6" xChannelSelector="R" yChannelSelector="G"/>' +
      "</filter>";
    document.body.prepend(svg);
  }

  function tear() {
    for (const h1 of document.querySelectorAll(".content h1")) {
      h1.style.clipPath = tornPolygon(h1.textContent.trim());
    }
  }

  // Each h2 and everything after it, up to the next h2, becomes a band:
  // the title in the rail, the content in the body. What comes before the
  // first h2 is the lede.
  function bands() {
    const main = document.querySelector(".content main");
    if (!main || main.querySelector(".band")) return;
    const children = Array.from(main.children);
    let lede = null;
    let body = null;
    for (const el of children) {
      if (el.tagName === "H2") {
        const band = document.createElement("section");
        band.className = "band";
        const rail = document.createElement("div");
        rail.className = "band-rail";
        body = document.createElement("div");
        body.className = "band-body";
        main.insertBefore(band, el);
        rail.append(el);
        band.append(rail, body);
      } else if (body) {
        body.append(el);
      } else if (el.classList.contains("giant")) {
        main.classList.add("has-giant");
      } else if (el.tagName !== "H1" && !el.classList.contains("gravure")) {
        if (!lede) {
          lede = document.createElement("div");
          lede.className = "lede";
          main.insertBefore(lede, el);
        }
        lede.append(el);
      }
    }
  }

  function externalLinks() {
    for (const a of document.querySelectorAll(".content main a[href]")) {
      if (/^https?:\/\//.test(a.getAttribute("href")) && !a.querySelector("img")) {
        a.classList.add("external");
      }
    }
  }

  // A pseudo-element covers the bounding box, which is wrong for a
  // highlight spread over several lines: those get a plain background.
  function markMultiline() {
    for (const s of document.querySelectorAll(".content main strong")) {
      s.classList.toggle("multi", s.getClientRects().length > 1);
    }
  }

  function dress() {
    addInkFilter();
    tear();
    bands();
    externalLinks();
    markMultiline();
    window.addEventListener("resize", markMultiline);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", dress);
  } else {
    dress();
  }
})();
