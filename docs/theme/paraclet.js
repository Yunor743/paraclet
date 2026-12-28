// Page dressing for the documentation:
// - tall titles: h1, h2 and the name in the top bar are stretched upward;
//   the stretch is a transform, so the heading box is sized to match it;
// - sections: each h2 and what follows it, up to the next h2, become a band
//   under a separator; what comes before the first h2 is the lede;
// - the first page (and Philosophy) carry an engraving behind their lede.
(function () {
  "use strict";

  const TALL = ".content h1, .content h2, .menu-title";

  function wrapTall() {
    for (const h of document.querySelectorAll(TALL)) {
      if (h.querySelector(":scope > .tall-in")) continue;
      const inner = document.createElement("span");
      inner.className = "tall-in";
      while (h.firstChild) inner.append(h.firstChild);
      h.append(inner);
      h.classList.add("tall");
    }
  }

  // A word longer than the column shrinks its title instead of breaking.
  // Then the box takes the stretched height: getBoundingClientRect includes
  // the transform.
  function sizeTall() {
    for (const h of document.querySelectorAll(".content .tall")) {
      const inner = h.querySelector(":scope > .tall-in");
      if (!inner) continue;
      h.style.fontSize = "";
      h.style.height = "";
      if (h.scrollWidth > h.clientWidth + 1) {
        const size = parseFloat(getComputedStyle(h).fontSize);
        h.style.fontSize = `${Math.floor(size * h.clientWidth / h.scrollWidth)}px`;
      }
      h.style.height = `${Math.ceil(inner.getBoundingClientRect().height)}px`;
    }
  }

  function bands() {
    const main = document.querySelector(".content main");
    if (!main || main.querySelector(".band")) return;
    let lede = null;
    let band = null;
    for (const el of Array.from(main.children)) {
      if (el.tagName === "H2") {
        band = document.createElement("section");
        band.className = "band";
        main.insertBefore(band, el);
        band.append(el);
      } else if (band) {
        band.append(el);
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

  function dress() {
    wrapTall();
    bands();
    sizeTall();
    window.addEventListener("resize", sizeTall);
    if (document.fonts) document.fonts.ready.then(sizeTall);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", dress);
  } else {
    dress();
  }
})();
