// Paraclet : interface de lecture des constats.
//
// Toutes les données viennent de /api/state et sont insérées avec textContent :
// la sortie des terminaux provient des cibles auditées et peut contenir du HTML
// hostile. Aucun innerHTML n'est utilisé avec des données.
"use strict";

const SEVERITIES = ["info", "faible", "moyenne", "haute", "critique"];
const PHASES = ["recon", "énum", "exploit", "post", "rapport"];
const POLL_MS = 1000;

const ui = {
  rev: 0,
  state: null,
  view: "constats",
  selected: null,
  filter: new Set(SEVERITIES),
  failures: 0,
};

// Construit un élément : h("li", { class: "x", onclick: f }, "texte", enfant…)
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const $ = (id) => document.getElementById(id);

function fill(el, ...nodes) {
  el.replaceChildren(...nodes.flat().filter(Boolean));
}

// Texte avec les `commandes` mises en valeur.
function withCode(text) {
  const parts = String(text).split("`");
  const out = [];
  parts.forEach((p, i) => {
    if (i % 2 === 1 && i + 1 < parts.length) out.push(h("code", null, p));
    else out.push((i % 2 === 1 ? "`" : "") + p);
  });
  return out;
}

// Conseil du modèle : rubriques en gras, ATTENTION mise en évidence.
function renderAdvice(text, streaming) {
  const pre = h("pre", { class: "advice" });
  const lines = String(text || "").split("\n");
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*)(CONTEXTE|HYPOTHÈSE|PROCHAINES ÉTAPES|ATTENTION)(\s*:?)(.*)$/);
    if (m) {
      const warn = m[2] === "ATTENTION";
      pre.append(m[1], h("span", { class: warn ? "label warn" : "label" }, m[2] + m[3]));
      const rest = h("span", { class: warn ? "warn" : null }, ...withCode(m[4]));
      pre.append(rest);
    } else {
      pre.append(...withCode(line));
    }
    if (i < lines.length - 1) pre.append("\n");
  });
  if (streaming) pre.append(h("span", { class: "cursor", "aria-hidden": "true" }, " "));
  return pre;
}

// Les étapes numérotées de la dernière analyse, pour l'encadré « Je propose ».
function proposals(advice) {
  const steps = [];
  let inSteps = false;
  for (const line of String(advice || "").split("\n")) {
    if (/^\s*PROCHAINES ÉTAPES/.test(line)) { inSteps = true; continue; }
    if (/^\s*(ATTENTION|CONTEXTE|HYPOTHÈSE)/.test(line)) inSteps = false;
    const m = line.match(/^\s*\d+[.)]\s*(.+)$/);
    if (inSteps && m) steps.push(m[1]);
  }
  return steps;
}

function pips(rank) {
  const box = h("span", { class: "pips", "aria-hidden": "true" });
  for (let i = 0; i < 5; i++) box.append(h("span", { class: i <= rank ? "pip on" : "pip" }));
  return box;
}

// --- vues -------------------------------------------------------------------

function renderFilters(s) {
  const counts = s.counts || [0, 0, 0, 0, 0];
  fill($("filters"), SEVERITIES.map((sev, i) =>
    h("button", {
      type: "button",
      class: "filter",
      "aria-pressed": ui.filter.has(sev) ? "true" : "false",
      onclick: () => {
        if (ui.filter.has(sev)) ui.filter.delete(sev); else ui.filter.add(sev);
        render();
      },
    }, `${sev} ${counts[i]}`)));
}

function renderFindings(s) {
  const list = (s.findings || [])
    .filter((f) => ui.filter.has(f.severity))
    .sort((a, b) => b.rank - a.rank || b.id - a.id);
  if (list.length === 0) {
    fill($("findings"), h("li", { class: "empty" }, (s.findings || []).length ? "Aucun constat pour ces gravités." : "Aucun constat pour l’instant. Paraclet observe."));
  } else {
    fill($("findings"), list.map((f) => h("li", null,
      h("button", {
        type: "button",
        class: "row",
        "aria-selected": ui.selected === f.id ? "true" : "false",
        onclick: () => { ui.selected = f.id; render(); },
      },
        h("span", null, pips(f.rank), h("span", { class: "sev-label" }, f.severity)),
        h("span", { class: "row-title" }, f.title, f.target ? h("span", { class: "row-target" }, f.target) : null),
        h("span", { class: "row-when" }, f.seen > 1 ? `${f.last} · ${f.seen}×` : f.last)))));
  }
  const f = (s.findings || []).find((x) => x.id === ui.selected) || list[0];
  if (!f) {
    fill($("finding-detail"), h("p", { class: "muted" }, "Le détail d’un constat s’affiche ici."));
    return;
  }
  ui.selected = f.id;
  fill($("finding-detail"),
    h("h3", null, f.title),
    h("dl", null,
      h("dt", null, "gravité"), h("dd", null, pips(f.rank), " ", f.severity),
      h("dt", null, "cible"), h("dd", null, f.target || "—"),
      h("dt", null, "terminal"), h("dd", null, `${f.pane} ${f.label || ""}`),
      h("dt", null, "vu"), h("dd", null, `${f.seen} fois, de ${f.first} à ${f.last}`)),
    f.evidence ? [h("p", { class: "muted" }, "Preuve"), h("pre", null, f.evidence)] : null,
    f.action ? [h("p", { class: "muted" }, "Que faire"), h("p", null, ...withCode(f.action))] : null);
}

function renderAnalyses(s) {
  const list = (s.analyses || []).slice().reverse();
  if (list.length === 0) {
    fill($("analyses"), h("li", { class: "empty" }, "Aucune analyse pour l’instant."));
    return;
  }
  fill($("analyses"), list.map((a) => {
    const quiet = a.status === "skipped" || a.status === "unchanged";
    const body = a.status === "error"
      ? h("p", { class: "error" }, a.error)
      : a.status === "skipped"
        ? h("p", { class: "muted" }, `Portier : rien de significatif${a.error ? ` (${a.error})` : ""}.`)
        : renderAdvice(a.advice, a.status === "streaming");
    return h("li", { class: quiet ? "analysis quiet" : "analysis" },
      h("div", { class: "analysis-head" },
        h("strong", null, a.at),
        h("span", null, a.trigger + (a.merged > 1 ? ` (+${a.merged - 1})` : "")),
        h("span", null, `${a.pane} ${a.label || ""}`),
        h("span", null, a.status === "streaming" ? "en cours" : a.status === "dry-run" ? "à blanc" : ""),
        a.findings && a.findings.length ? h("span", null, `${a.findings.length} constat(s)`) : null),
      body);
  }));
}

function renderPanes(s) {
  const panes = s.panes || [];
  if (panes.length === 0) {
    fill($("panes"), h("p", { class: "empty" }, "Aucun terminal observé."));
    return;
  }
  fill($("panes"), panes.map((p) => h("article", { class: p.focused ? "pane focused" : "pane" },
    h("div", { class: "pane-head" },
      h("span", null, h("span", { class: "pane-id" }, p.id), " ", p.label),
      h("span", null,
        p.focused ? h("span", { class: "tag" }, "regardé") : null, " ",
        h("span", { class: "tag", title: p.osc133 ? "commandes délimitées par OSC 133" : "commandes devinées par la regex de prompt" }, p.osc133 ? "osc133" : "regex"),
        p.alternate ? [" ", h("span", { class: "tag" }, "écran alternatif")] : null)),
    h("div", { class: "pane-sub" }, `${p.command} — ${p.path}`),
    p.running ? h("p", null, "en cours : ", h("code", null, p.running)) : null,
    (p.commands || []).length
      ? h("ol", { class: "cmds" }, p.commands.slice().reverse().map((c) => h("li", { class: "cmd" },
          h("div", { class: "cmd-line" },
            h("span", { class: "cmd-text" }, c.cmd || "(sans commande)"),
            h("span", { class: c.exit !== null && c.exit !== 0 ? "cmd-exit bad" : "cmd-exit" },
              `${c.at} · ${c.duration} · ${c.exit === null ? "code ?" : `code ${c.exit}`}`)),
          c.output ? h("details", null, h("summary", null, "sortie"), h("pre", { class: "pre" }, c.output)) : null)))
      : h("p", { class: "muted" }, "Aucune commande détectée."))));
}

function renderTimeline(s) {
  const t = (s.timeline || []).slice().reverse();
  if (t.length === 0) {
    fill($("timeline"), h("li", { class: "empty" }, "Aucun client humain observé."));
    return;
  }
  const max = Math.max(...t.map((x) => x.secs), 1);
  fill($("timeline"), t.map((x) => {
    // Largeur par le CSSOM : la CSP refuse les attributs style.
    const bar = h("div", { class: "stay-bar" });
    bar.style.width = `${Math.max(2, Math.round(100 * x.secs / max))}%`;
    return h("li", { class: x.current ? "stay current" : "stay" },
      h("time", null, x.at),
      h("span", null, x.duration),
      h("span", null, `${x.pane} ${x.label} — ${x.command}`, bar));
  }));
}

function renderEngagement(s) {
  const e = s.engagement || {};
  $("engagement-path").textContent = e.path ? e.path : "Aucun fichier d’engagement : le scope est inconnu.";
  $("engagement").textContent = e.text || "";
}

function renderSide(s) {
  const busy = s.llm && s.llm.busy;
  const watch = $("watch");
  watch.textContent = s.dry_run ? "veille · à blanc" : busy ? "veille · analyse en cours" : "veille";
  watch.classList.toggle("busy", Boolean(busy));

  fill($("log"), (s.log || []).slice(-8).map((l) => h("li", null,
    h("time", null, l.at.slice(0, 5)),
    h("span", { class: l.warn ? "say warn" : "say" }, ...withCode(l.text)))));

  const last = (s.analyses || []).slice().reverse().find((a) => a.status === "done" || a.status === "streaming");
  const steps = last ? proposals(last.advice) : [];
  fill($("propose-text"), steps.length
    ? h("ol", null, steps.map((x) => h("li", null, ...withCode(x))))
    : h("p", { class: "muted" }, last ? "Rien de neuf à proposer." : "Rien pour l’instant. J’observe."));
  $("analyze").disabled = Boolean(busy);

  const idx = typeof s.phase_index === "number" ? s.phase_index : -1;
  fill($("phases"), PHASES.map((p, i) => h("li", { class: i < idx ? "done" : i === idx ? "now" : null, "aria-current": i === idx ? "step" : null }, p)));

  fill($("meta"),
    h("dt", null, "modèle"), h("dd", null, s.model || "—"),
    h("dt", null, "tmux"), h("dd", null, s.server || "—"),
    h("dt", null, "redaction"), h("dd", null, s.redact ? `active · ${s.secrets} secret(s) masqué(s)` : "désactivée"),
    h("dt", null, "depuis"), h("dd", null, s.started || "—"));

  const f = s.focus;
  $("status-left").textContent = `[${(s.sessions || []).join(" ") || "aucune session"}]${f ? ` ${f.pane} ${f.label}*` : ""}`;
  $("status-mid").textContent = `${(s.findings || []).length} constat(s) · ${(s.analyses || []).length} analyse(s)`;
  $("status-right").textContent = busy ? "analyse en cours" : s.dry_run ? "à blanc : aucun appel au modèle" : "en veille";
}

function render() {
  const s = ui.state;
  if (!s) return;
  $("count-constats").textContent = (s.findings || []).length;
  $("count-analyses").textContent = (s.analyses || []).length;
  $("count-terminaux").textContent = (s.panes || []).length;
  renderSide(s);
  if (ui.view === "constats") { renderFilters(s); renderFindings(s); }
  if (ui.view === "analyses") renderAnalyses(s);
  if (ui.view === "terminaux") renderPanes(s);
  if (ui.view === "parcours") renderTimeline(s);
  if (ui.view === "engagement") renderEngagement(s);
}

function show(view) {
  ui.view = view;
  for (const b of document.querySelectorAll(".tab")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  for (const sec of document.querySelectorAll(".view")) sec.hidden = sec.id !== `view-${view}`;
  try { localStorage.setItem("paraclet.view", view); } catch (_) { /* stockage indisponible */ }
  if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
  render();
}

async function poll() {
  try {
    const r = await fetch(`/api/state?since=${ui.rev}`, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const s = await r.json();
    ui.failures = 0;
    if (!s.unchanged) {
      ui.state = s;
      ui.rev = s.rev;
      render();
    }
  } catch (e) {
    ui.failures += 1;
    $("status-right").textContent = ui.failures > 2 ? "Paraclet ne répond plus" : "…";
  } finally {
    setTimeout(poll, ui.failures > 2 ? POLL_MS * 3 : POLL_MS);
  }
}

async function analyze() {
  const b = $("analyze");
  b.disabled = true;
  try {
    const r = await fetch("/api/analyze", { method: "POST", headers: { "X-Paraclet": "analyze" } });
    if (!r.ok) b.disabled = false;
  } catch (_) {
    b.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  for (const b of document.querySelectorAll(".tab")) b.addEventListener("click", () => show(b.dataset.view));
  $("analyze").addEventListener("click", analyze);
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea")) return;
    if (e.key === "a" && !e.ctrlKey && !e.metaKey && !e.altKey) analyze();
  });
  // Vue demandée par l'adresse (#analyses), sinon la dernière vue ouverte.
  let saved = location.hash.slice(1) || null;
  if (!saved) {
    try { saved = localStorage.getItem("paraclet.view"); } catch (_) { /* stockage indisponible */ }
  }
  show(saved && document.getElementById(`view-${saved}`) ? saved : "constats");
  poll();
});
