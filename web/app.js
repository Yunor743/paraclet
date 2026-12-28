// Paraclet: the web UI to browse findings.
//
// All data comes from /api/state and is inserted with textContent: terminal
// output comes from the audited targets and may hold hostile HTML. innerHTML
// is never used with data.
"use strict";

// From the least to the most serious: a hypothesis is a lead the model
// imagined, below anything actually seen.
const SEVERITIES = ["hypothesis", "info", "low", "medium", "high", "critical"];
const PHASES = ["recon", "enum", "exploit", "post", "report"];
const POLL_MS = 1000;

// A finding's status, from the pentester's verdict.
const STATUSES = [
  ["review", "to review"],
  ["confirmed", "confirmed"],
  ["dismissed", "false positives"],
];

const ui = {
  rev: 0,
  state: null,
  view: "findings",
  selected: null,
  filter: new Set(SEVERITIES),
  // False positives are out of the way until asked for.
  status: new Set(["review", "confirmed"]),
  // What the pentester is typing, per finding: kept across refreshes.
  drafts: {},
  detailKey: "",
  failures: 0,
};

function statusOf(f) {
  if (f.verdict === "false_positive") return "dismissed";
  if (f.verdict === "true_positive") return "confirmed";
  return "review";
}

// Builds an element: h("li", { class: "x", onclick: f }, "text", child...)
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

// Text with the `commands` highlighted.
function withCode(text) {
  const parts = String(text).split("`");
  const out = [];
  parts.forEach((p, i) => {
    if (i % 2 === 1 && i + 1 < parts.length) out.push(h("code", null, p));
    else out.push((i % 2 === 1 ? "`" : "") + p);
  });
  return out;
}

// The model's advice: section labels in bold, WARNING stands out.
function renderAdvice(text, streaming) {
  const pre = h("pre", { class: "advice" });
  const lines = String(text || "").split("\n");
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*)(CONTEXT|HYPOTHESIS|NEXT STEPS|WARNING)(\s*:?)(.*)$/);
    if (m) {
      const warn = m[2] === "WARNING";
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

// The numbered steps of the latest analysis, for the "I suggest" box.
function proposals(advice) {
  const steps = [];
  let inSteps = false;
  for (const line of String(advice || "").split("\n")) {
    if (/^\s*NEXT STEPS/.test(line)) { inSteps = true; continue; }
    if (/^\s*(WARNING|CONTEXT|HYPOTHESIS)/.test(line)) inSteps = false;
    const m = line.match(/^\s*\d+[.)]\s*(.+)$/);
    if (inSteps && m) steps.push(m[1]);
  }
  return steps;
}

// --- markdown, for the pentester's notes -------------------------------------
// A small subset (headings, lists, code, bold, italic, links), built as DOM
// nodes with text only: nothing is ever parsed as HTML.

function inline(text) {
  const out = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("`")) out.push(h("code", null, t.slice(1, -1)));
    else if (t.startsWith("**")) out.push(h("strong", null, t.slice(2, -2)));
    else if (t.startsWith("*")) out.push(h("em", null, t.slice(1, -1)));
    else out.push(h("a", { href: m[2], rel: "noopener noreferrer", target: "_blank" }, t.slice(1, t.indexOf("]"))));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function markdown(src) {
  const box = h("div", { class: "md" });
  const lines = String(src || "").split("\n");
  let list = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      box.append(h("pre", null, code.join("\n")));
      list = null;
      continue;
    }
    const head = line.match(/^(#{1,3})\s+(.*)$/);
    const item = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/);
    if (head) {
      box.append(h(`h${head[1].length + 3}`, null, ...inline(head[2])));
      list = null;
    } else if (item) {
      if (!list) { list = h(/^\s*\d/.test(line) ? "ol" : "ul"); box.append(list); }
      list.append(h("li", null, ...inline(item[1])));
    } else if (line.trim() === "") {
      list = null;
    } else {
      box.append(h("p", null, ...inline(line)));
      list = null;
    }
  }
  return box;
}

// --- writing back: verdicts and notes ------------------------------------------

async function send(path, body) {
  try {
    const r = await fetch(path, {
      method: "POST",
      headers: { "X-Paraclet": "finding", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) setTimeout(refresh, 150);
    return r.ok;
  } catch (_) {
    return false;
  }
}

function draft(id) {
  if (!ui.drafts[id]) ui.drafts[id] = { note: "", comment: null };
  return ui.drafts[id];
}

// Five marks, one per level above hypothesis; a hypothesis has none filled.
function pips(rank) {
  const box = h("span", { class: rank === 0 ? "pips hypo" : "pips", "aria-hidden": "true" });
  for (let i = 0; i < 5; i++) box.append(h("span", { class: i < rank ? "pip on" : "pip" }));
  return box;
}

// --- views ------------------------------------------------------------------

function toggle(set, key) {
  if (set.has(key)) set.delete(key); else set.add(key);
  render();
}

function renderFilters(s) {
  const counts = s.counts || [0, 0, 0, 0, 0, 0];
  const byStatus = { review: 0, confirmed: 0, dismissed: 0 };
  for (const f of s.findings || []) byStatus[statusOf(f)] += 1;
  fill($("filters"),
    SEVERITIES.map((sev, i) => h("button", {
      type: "button",
      class: "filter",
      "aria-pressed": ui.filter.has(sev) ? "true" : "false",
      onclick: () => toggle(ui.filter, sev),
    }, `${sev} ${counts[i]}`)),
    h("span", { class: "filter-gap", "aria-hidden": "true" }),
    STATUSES.map(([key, label]) => h("button", {
      type: "button",
      class: "filter",
      "aria-pressed": ui.status.has(key) ? "true" : "false",
      onclick: () => toggle(ui.status, key),
    }, `${label} ${byStatus[key]}`)));
}

function renderFindings(s) {
  const list = (s.findings || [])
    .filter((f) => ui.filter.has(f.severity) && ui.status.has(statusOf(f)))
    .sort((a, b) => b.rank - a.rank || b.id - a.id);
  if (list.length === 0) {
    fill($("findings-list"), h("li", { class: "empty" }, (s.findings || []).length ? "No findings for these filters." : "No findings yet. Paraclet is watching."));
  } else {
    fill($("findings-list"), list.map((f) => h("li", { class: `finding ${statusOf(f)}` },
      h("button", {
        type: "button",
        class: "row",
        "aria-selected": ui.selected === f.id ? "true" : "false",
        onclick: () => { ui.selected = f.id; render(); },
      },
        h("span", null, pips(f.rank), h("span", { class: "sev-label" }, f.severity)),
        h("span", { class: "row-title" }, f.title,
          f.target ? h("span", { class: "row-target" }, f.target) : null),
        h("span", { class: "row-when" },
          statusOf(f) === "confirmed" ? h("span", { class: "verdict-tag" }, "confirmed") : null,
          statusOf(f) === "dismissed" ? h("span", { class: "verdict-tag" }, "false positive") : null,
          f.notes && f.notes.length ? h("span", { class: "verdict-tag" }, `${f.notes.length} note(s)`) : null,
          f.seen > 1 ? `${f.last} · ${f.seen}×` : f.last)))));
  }
  const f = (s.findings || []).find((x) => x.id === ui.selected) || list[0];
  if (!f) {
    ui.detailKey = "";
    fill($("finding-detail"), h("p", { class: "muted" }, "Pick a finding to see its details here."));
    return;
  }
  ui.selected = f.id;
  // Rebuilt only when the finding changes: what is being typed stays put.
  const key = JSON.stringify(f);
  if (key === ui.detailKey) return;
  ui.detailKey = key;
  renderDetail(f);
}

function renderDetail(f) {
  const d = draft(f.id);
  if (d.comment === null) d.comment = f.verdict_comment || "";
  const comment = h("textarea", {
    class: "field",
    rows: 2,
    placeholder: "Why? (optional)",
    "aria-label": "Comment on the verdict",
    oninput: (e) => { d.comment = e.target.value; },
  });
  comment.value = d.comment;
  const rule = (verdict) => () => {
    send(`/api/findings/${f.id}/verdict`, { verdict, comment: d.comment.trim() }).then((ok) => {
      if (ok) d.comment = null;
    });
  };
  const note = h("textarea", {
    class: "field",
    rows: 3,
    placeholder: "A note, in markdown. Ctrl+Enter to add it.",
    "aria-label": "New note",
    oninput: (e) => { d.note = e.target.value; },
    onkeydown: (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) addNote(); },
  });
  note.value = d.note;
  const addNote = () => {
    const text = d.note.trim();
    if (!text) return;
    send(`/api/findings/${f.id}/notes`, { text }).then((ok) => {
      if (ok) { d.note = ""; note.value = ""; }
    });
  };
  const status = statusOf(f);
  fill($("finding-detail"),
    h("h3", null, f.title),
    h("dl", null,
      h("dt", null, "severity"), h("dd", null,
        h("div", { class: "severity-pick", role: "group", "aria-label": "Set the severity" },
          SEVERITIES.map((sev) => h("button", {
            type: "button",
            class: "sev-choice",
            "aria-pressed": sev === f.severity ? "true" : "false",
            title: sev === f.severity && f.locked ? "set by you: the model no longer changes it" : `set to ${sev}`,
            onclick: () => { if (sev !== f.severity) send(`/api/findings/${f.id}/severity`, { severity: sev }); },
          }, sev))),
        f.locked ? h("span", { class: "muted small" }, "set by you") : null),
      h("dt", null, "target"), h("dd", null, f.target || "none"),
      h("dt", null, "terminal"), h("dd", null, `${f.label || f.pane}${f.run ? ` · run ${f.run}` : ""}`),
      h("dt", null, "seen"), h("dd", null, `${f.seen} time(s), from ${f.first} to ${f.last}`)),
    f.evidence ? [h("p", { class: "muted" }, "Evidence"), h("pre", null, f.evidence)] : null,
    f.action ? [h("p", { class: "muted" }, "What to do"), h("p", null, ...withCode(f.action))] : null,
    h("section", { class: "verdict" },
      h("p", { class: "muted" }, "Your verdict"),
      h("div", { class: "verdict-buttons" },
        h("button", { type: "button", class: "filter", "aria-pressed": status === "confirmed" ? "true" : "false", onclick: rule("true_positive") }, "true positive"),
        h("button", { type: "button", class: "filter", "aria-pressed": status === "dismissed" ? "true" : "false", onclick: rule("false_positive") }, "false positive"),
        status !== "review" ? h("button", { type: "button", class: "filter", onclick: rule("") }, "reopen") : null),
      comment,
      null),
    h("section", { class: "notes" },
      h("p", { class: "muted" }, `Notes${f.notes && f.notes.length ? ` (${f.notes.length})` : ""}`),
      (f.notes || []).length
        ? h("ol", { class: "note-list" }, f.notes.map((n) => h("li", { class: "note" }, h("time", null, n.at), markdown(n.text))))
        : h("p", { class: "muted small" }, "Paraclet reads your notes before each analysis."),
      note,
      h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: addNote }, "add note"))));
}

function renderAnalyses(s) {
  const list = (s.analyses || []).slice().reverse();
  if (list.length === 0) {
    fill($("analyses-list"), h("li", { class: "empty" }, "No analyses yet."));
    return;
  }
  fill($("analyses-list"), list.map((a) => {
    const quiet = a.status === "skipped" || a.status === "unchanged";
    const body = a.status === "error"
      ? h("p", { class: "error" }, a.error)
      : a.status === "skipped"
        ? h("p", { class: "muted" }, `Gate: nothing significant${a.error ? ` (${a.error})` : ""}.`)
        : renderAdvice(a.advice, a.status === "streaming");
    return h("li", { class: quiet ? "analysis quiet" : "analysis" },
      h("div", { class: "analysis-head" },
        h("strong", null, a.at),
        h("span", null, a.trigger + (a.merged > 1 ? ` (+${a.merged - 1})` : "")),
        h("span", null, `${a.pane} ${a.label || ""}`),
        h("span", null, a.status === "streaming" ? "running" : a.status === "dry-run" ? "dry run" : ""),
        a.findings && a.findings.length ? h("span", null, `${a.findings.length} finding(s)`) : null),
      body);
  }));
}

function renderPanes(s) {
  const panes = s.panes || [];
  if (panes.length === 0) {
    fill($("panes"), h("p", { class: "empty" }, "No terminal watched yet."));
    return;
  }
  fill($("panes"), panes.map((p) => h("article", { class: p.focused ? "pane focused" : "pane" },
    h("div", { class: "pane-head" },
      h("span", null, h("span", { class: "pane-id" }, p.id), " ", p.label),
      h("span", null,
        p.focused ? h("span", { class: "tag" }, "watched") : null, " ",
        h("span", { class: "tag", title: p.osc133 ? "commands marked by OSC 133" : "commands guessed with the prompt regex" }, p.osc133 ? "osc133" : "regex"),
        p.alternate ? [" ", h("span", { class: "tag" }, "alternate screen")] : null)),
    h("div", { class: "pane-sub" }, `${p.command} · ${p.path}`),
    p.running ? h("p", null, "running: ", h("code", null, p.running)) : null,
    (p.commands || []).length
      ? h("ol", { class: "cmds" }, p.commands.slice().reverse().map((c) => h("li", { class: "cmd" },
          h("div", { class: "cmd-line" },
            h("span", { class: "cmd-text" }, c.cmd || "(no command)"),
            h("span", { class: c.exit !== null && c.exit !== 0 ? "cmd-exit bad" : "cmd-exit" },
              `${c.at} · ${c.duration} · ${c.exit === null ? "exit ?" : `exit ${c.exit}`}`)),
          c.output ? h("details", null, h("summary", null, "output"), h("pre", { class: "pre" }, c.output)) : null)))
      : h("p", { class: "muted" }, "No command detected yet."))));
}

function renderTimeline(s) {
  const t = (s.timeline || []).slice().reverse();
  if (t.length === 0) {
    fill($("timeline-list"), h("li", { class: "empty" }, "No human client seen yet."));
    return;
  }
  const max = Math.max(...t.map((x) => x.secs), 1);
  fill($("timeline-list"), t.map((x) => {
    // Width through the CSSOM: the CSP refuses style attributes.
    const bar = h("div", { class: "stay-bar" });
    bar.style.width = `${Math.max(2, Math.round(100 * x.secs / max))}%`;
    return h("li", { class: x.current ? "stay current" : "stay" },
      h("time", null, x.at),
      h("span", null, x.duration),
      h("span", null, `${x.pane} ${x.label} · ${x.command}`, bar));
  }));
}

function renderEngagement(s) {
  const e = s.engagement || {};
  $("engagement-path").textContent = e.path ? e.path : "No engagement file: the scope is unknown.";
  $("engagement-text").textContent = e.text || "";
}

function renderSide(s) {
  const busy = s.llm && s.llm.busy;
  const watch = $("watch");
  watch.textContent = s.dry_run ? "watching · dry run" : busy ? "watching · analysis running" : "watching";
  watch.classList.toggle("busy", Boolean(busy));

  fill($("log"), (s.log || []).slice(-8).map((l) => h("li", null,
    h("time", null, l.at.slice(0, 5)),
    h("span", { class: l.warn ? "say warn" : "say" }, ...withCode(l.text)))));

  // An analysis still streaming may not have reached its steps yet: keep
  // showing the previous ones until it does. A finished analysis without
  // steps really means there is nothing new.
  let last = null;
  let steps = [];
  for (const a of (s.analyses || []).slice().reverse()) {
    if (a.status !== "done" && a.status !== "streaming") continue;
    const found = proposals(a.advice);
    if (found.length || a.status === "done") {
      last = a;
      steps = found;
      break;
    }
  }
  fill($("propose-text"), steps.length
    ? h("ol", null, steps.map((x) => h("li", null, ...withCode(x))))
    : h("p", { class: "muted" }, last ? "Nothing new to suggest." : "Nothing yet. Watching."));
  $("analyze").disabled = Boolean(busy);

  const idx = typeof s.phase_index === "number" ? s.phase_index : -1;
  fill($("phases"), PHASES.map((p, i) => h("li", { class: i < idx ? "done" : i === idx ? "now" : null, "aria-current": i === idx ? "step" : null }, p)));

  fill($("meta"),
    h("dt", null, "model"), h("dd", null, s.model || "none"),
    h("dt", null, "tmux"), h("dd", null, s.server || "none"),
    h("dt", null, "redaction"), h("dd", null, s.redact ? `on · ${s.secrets} secret(s) masked` : "off"),
    h("dt", null, "since"), h("dd", null, s.started || "now"));

  const f = s.focus;
  $("status-left").textContent = `[${(s.sessions || []).join(" ") || "no session"}]${f ? ` ${f.pane} ${f.label}*` : ""}`;
  $("status-mid").textContent = `${(s.findings || []).length} finding(s) · ${(s.analyses || []).length} analysis(es)`;
  $("status-right").textContent = busy ? "analysis running" : s.dry_run ? "dry run: no model calls" : "watching";
}

function render() {
  const s = ui.state;
  if (!s) return;
  $("count-findings").textContent = (s.findings || []).length;
  $("count-analyses").textContent = (s.analyses || []).length;
  $("count-terminals").textContent = (s.panes || []).length;
  renderSide(s);
  if (ui.view === "findings") { renderFilters(s); renderFindings(s); }
  if (ui.view === "analyses") renderAnalyses(s);
  if (ui.view === "terminals") renderPanes(s);
  if (ui.view === "timeline") renderTimeline(s);
  if (ui.view === "engagement") renderEngagement(s);
}

function show(view) {
  ui.view = view;
  for (const b of document.querySelectorAll(".tab")) {
    if (b.dataset.view === view) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  for (const sec of document.querySelectorAll(".view")) sec.hidden = sec.id !== `view-${view}`;
  try { localStorage.setItem("paraclet.view", view); } catch (_) { /* storage not available */ }
  if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
  render();
}

// Fetches the state at once (after a verdict or a note), outside the poll.
async function refresh() {
  try {
    const r = await fetch(`/api/state?since=${ui.rev}`, { cache: "no-store" });
    if (!r.ok) return;
    const s = await r.json();
    if (!s.unchanged) { ui.state = s; ui.rev = s.rev; render(); }
  } catch (_) { /* the poll will try again */ }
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
    $("status-right").textContent = ui.failures > 2 ? "Paraclet is not responding" : "...";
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
  // The view asked for in the address (#analyses), or else the last one opened.
  let saved = location.hash.slice(1) || null;
  if (!saved) {
    try { saved = localStorage.getItem("paraclet.view"); } catch (_) { /* storage not available */ }
  }
  show(saved && document.getElementById(`view-${saved}`) ? saved : "findings");
  poll();
});
