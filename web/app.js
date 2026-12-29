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
  ["ai", "closed by AI"],
  ["confirmed", "confirmed"],
  ["dismissed", "false positives"],
];
const AI_AUTOCLOSED = "autoclose by AI";
const AI_MISCLASSIFIED = "AI Misclassification";

const ui = {
  rev: 0,
  state: null,
  view: "findings",
  selected: null,
  filter: new Set(SEVERITIES),
  // False positives are out of the way until asked for; the ones the AI
  // closed stay in sight until the pentester has looked at them.
  status: new Set(["review", "ai", "confirmed"]),
  // The advice opened to read their detailed version.
  openAdvice: new Set(),
  // What the pentester is typing, per finding: kept across refreshes.
  drafts: {},
  answers: {},
  questionsKey: "",
  detailKey: "",
  failures: 0,
};

function statusOf(f) {
  if (f.ai_tag === AI_AUTOCLOSED) return "ai";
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
// A small subset (headings, lists, code, bold, italic, links, [[wikilinks]]),
// built as DOM nodes with text only: nothing is ever parsed as HTML.

function inline(text) {
  const out = [];
  const re = /(\[\[[^\]\n]+\]\]|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("[[")) {
      const inside = t.slice(2, -2);
      const bar = inside.indexOf("|");
      const target = (bar >= 0 ? inside.slice(0, bar) : inside).trim();
      const label = bar >= 0 ? inside.slice(bar + 1).trim() : target;
      out.push(h("button", { type: "button", class: "wikilink", onclick: () => openLink(target) }, label));
    } else if (t.startsWith("`")) out.push(h("code", null, t.slice(1, -1)));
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
  const byStatus = { review: 0, ai: 0, confirmed: 0, dismissed: 0 };
  for (const f of s.findings || []) byStatus[statusOf(f)] += 1;
  // Two questions, two rows: how serious is it, and where does it stand.
  const all = (set, keys) => h("button", {
    type: "button",
    class: "filter filter-all",
    "aria-pressed": keys.every((k) => set.has(k)) ? "true" : "false",
    onclick: () => {
      if (keys.every((k) => set.has(k))) set.clear(); else for (const k of keys) set.add(k);
      render();
    },
  }, "all");
  fill($("filters"),
    h("div", { class: "filter-row", role: "group", "aria-labelledby": "filter-sev" },
      h("span", { class: "filter-label", id: "filter-sev" }, "severity"),
      all(ui.filter, SEVERITIES),
      SEVERITIES.slice().reverse().map((sev) => h("button", {
        type: "button",
        class: "filter",
        "aria-pressed": ui.filter.has(sev) ? "true" : "false",
        onclick: () => toggle(ui.filter, sev),
      }, h("span", { class: `sev-pip sev-${sev}`, "aria-hidden": "true" }), `${sev} `, h("span", { class: "count" }, String(counts[SEVERITIES.indexOf(sev)]))))),
    h("div", { class: "filter-row", role: "group", "aria-labelledby": "filter-status" },
      h("span", { class: "filter-label", id: "filter-status" }, "status"),
      all(ui.status, STATUSES.map(([key]) => key)),
      STATUSES.map(([key, label]) => h("button", {
        type: "button",
        class: `filter filter-status status-${key}`,
        "aria-pressed": ui.status.has(key) ? "true" : "false",
        onclick: () => toggle(ui.status, key),
      }, `${label} `, h("span", { class: "count" }, String(byStatus[key]))))));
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
          f.ai_tag ? h("span", { class: `verdict-tag ai-tag${f.ai_tag === AI_MISCLASSIFIED ? " overruled" : ""}` }, f.ai_tag) : null,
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
    placeholder: "A note, in markdown. [Ctrl+Enter] to add it.",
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
    f.ai_note ? h("div", { class: "ai-banner" },
      h("strong", null, "changed by the AI"),
      h("p", null, f.ai_note),
      h("p", { class: "muted small" }, "Set the severity yourself to keep it, or reopen the finding a duplicate was merged from.")) : null,
    f.ai_tag === AI_AUTOCLOSED ? h("div", { class: "ai-banner" },
      h("strong", null, AI_AUTOCLOSED),
      h("p", null, "Paraclet closed this finding as a false positive during an introspection, on this proof:"),
      h("blockquote", null, f.verdict_comment || "(no proof given)"),
      h("p", { class: "muted small" }, "Rule it a true positive or reopen it if the AI got it wrong: it is then tagged AI Misclassification and the AI no longer touches it.")) : null,
    f.ai_tag === AI_MISCLASSIFIED ? h("div", { class: "ai-banner overruled" },
      h("strong", null, AI_MISCLASSIFIED),
      h("p", null, "You overruled an autoclose by the AI. The AI no longer changes this finding.")) : null,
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
    fill($("analyses-list"), h("li", { class: "empty" }, "No advice yet."));
    return;
  }
  fill($("analyses-list"), list.map((a) => {
    const quiet = a.status === "skipped" || a.status === "unchanged";
    const body = a.status === "error"
      ? h("p", { class: "error" }, a.error)
      : a.status === "skipped"
        ? h("p", { class: "muted" }, `Gate: nothing significant${a.error ? ` (${a.error})` : ""}.`)
        : renderAdvice(a.advice, a.status === "streaming");
    const open = ui.openAdvice.has(a.id);
    const detailed = a.status === "done" && a.advice && !/^nothing new/i.test(a.advice.trim());
    return h("li", { class: `${quiet ? "analysis quiet" : "analysis"}${open ? " open" : ""}` },
      h("div", { class: "analysis-head" },
        h("strong", null, a.at),
        h("span", null, a.trigger + (a.merged > 1 ? ` (+${a.merged - 1})` : "")),
        h("span", null, `${a.pane} ${a.label || ""}`),
        h("span", null, a.status === "streaming" ? "running" : a.status === "dry-run" ? "dry run" : ""),
        a.findings && a.findings.length ? h("span", null, `${a.findings.length} finding(s)`) : null),
      body,
      detailed ? h("button", {
        type: "button",
        class: "detail-toggle",
        "aria-expanded": open ? "true" : "false",
        onclick: () => { if (open) ui.openAdvice.delete(a.id); else ui.openAdvice.add(a.id); renderAnalyses(ui.state); },
      }, open ? "▾ hide the details" : `▸ details${a.detail_status === "done" ? "" : a.detail_status === "writing" ? " (being written…)" : a.detail_status === "" ? " (queued)" : ""}`) : null,
      detailed && open ? h("div", { class: "advice-detail" }, detailView(a)) : null);
  }));
}

// The long version of an advice, written in the background.
function detailView(a) {
  if (a.detail_status === "done") return markdown(a.detail);
  if (a.detail_status === "writing") return h("p", { class: "muted" }, "Paraclet is writing the detailed version on its background worker. It shows here as soon as it is done.");
  if (a.detail_status === "error") return h("p", { class: "error" }, a.detail || "The detailed version could not be written.");
  if (a.detail_status === "old") return h("p", { class: "muted" }, "No detailed version: this advice is from an earlier session, or too old.");
  return h("p", { class: "muted" }, "Queued: the background worker writes it when it is free (learning and introspection come first). [llm] details = false turns this off.");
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

// --- brain: Paraclet's vault, as a graph ------------------------------------------
// Notes, findings and runs are nodes; [[links]], "found in this run" and
// "this hypothesis rests on" are edges. A small force layout on a canvas:
// nodes push each other away, edges pull like springs, everything drifts
// to the center. Drag a node, drag the background to pan, scroll to zoom.

const brain = { rev: -1, notes: [], loading: false };

async function loadBrain(rev) {
  if (brain.loading || rev === brain.rev) return;
  brain.loading = true;
  try {
    const r = await fetch(`/api/brain?since=${brain.rev < 0 ? 0 : brain.rev}`, { cache: "no-store" });
    if (r.ok) {
      const b = await r.json();
      if (!b.unchanged) { brain.notes = b.notes || []; }
      brain.rev = b.rev;
      graphData();
      render();
      // A link like #brain:hosts/10.10.11.42 opens on that node.
      if (ui.pendingLink) { const t = ui.pendingLink; ui.pendingLink = null; openLink(t); }
    }
  } catch (_) { /* tried again on the next change */ } finally {
    brain.loading = false;
  }
}

const graph = {
  nodes: [], edges: [], byId: new Map(),
  scale: 1, ox: 0, oy: 0, alpha: 0, frame: 0,
  hover: null, selected: null, drag: null, moved: false,
  canvas: null, ctx: null, w: 0, h: 0,
  // The view follows the layout until the pentester zooms or pans.
  auto: true,
};

function noteTarget(text) {
  const t = String(text).trim().toLowerCase();
  let m = t.match(/^(?:f|finding[- ])(\d+)$/);
  if (m) return `f:${m[1]}`;
  m = t.match(/^run[- ](\d+)$/);
  if (m) return `r:${m[1]}`;
  for (const n of brain.notes) if (n.id.toLowerCase() === t) return `n:${n.id}`;
  for (const n of brain.notes) {
    if (n.id.split("/").pop().toLowerCase() === t || n.title.toLowerCase() === t) return `n:${n.id}`;
  }
  return null;
}

// Rebuilds nodes and edges; nodes that were there keep their place.
function graphData() {
  const s = ui.state || {};
  const old = graph.byId;
  const nodes = [];
  const add = (id, type, label, extra) => {
    const prev = old.get(id);
    const a = Math.random() * Math.PI * 2;
    const r = 80 + Math.random() * 120;
    nodes.push(Object.assign({
      id, type, label,
      x: prev ? prev.x : Math.cos(a) * r, y: prev ? prev.y : Math.sin(a) * r,
      vx: 0, vy: 0, deg: 0,
    }, extra));
  };
  // Journal notes stay out of the graph (the Introspection tab shows them),
  // and so do archived ones (listed apart, see renderBrainDetail).
  for (const n of brain.notes) {
    if (n.kind !== "journal" && !n.archived) add(`n:${n.id}`, n.kind === "lesson" ? "lesson" : "note", n.title || n.id, { note: n });
  }
  for (const f of s.findings || []) add(`f:${f.id}`, f.severity === "hypothesis" ? "hypothesis" : "finding", f.title, { finding: f });
  for (const r of s.runs || []) add(`r:${r.id}`, "run", `run ${r.id}`, { run: r });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = [];
  const seen = new Set();
  const link = (a, b) => {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ a: byId.get(a), b: byId.get(b) });
    byId.get(a).deg += 1;
    byId.get(b).deg += 1;
  };
  for (const n of brain.notes) {
    for (const l of n.links || []) {
      const to = l.kind === "note" ? `n:${l.id}` : l.kind === "finding" ? `f:${l.id}` : l.kind === "run" ? `r:${l.id}` : null;
      link(`n:${n.id}`, to);
    }
  }
  for (const f of s.findings || []) {
    if (f.run) link(`f:${f.id}`, `r:${f.run}`);
    for (const l of f.links || []) link(`f:${f.id}`, noteTarget(l));
  }
  graph.nodes = nodes;
  graph.edges = edges;
  graph.byId = byId;
  graph.alpha = 1;
  wake();
}

function radius(n) {
  if (n.type === "run") return 7;
  if (n.type === "journal") return 3;
  if (n.type === "finding") return 4 + (n.finding ? n.finding.rank : 0);
  return 4 + Math.min(6, n.deg);
}

function step() {
  const ns = graph.nodes;
  const k = graph.alpha;
  for (let i = 0; i < ns.length; i++) {
    const a = ns[i];
    for (let j = i + 1; j < ns.length; j++) {
      const b = ns[j];
      let dx = a.x - b.x, dy = a.y - b.y;
      let d2 = dx * dx + dy * dy;
      if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
      if (d2 > 160000) continue;
      const f = 900 / d2;
      a.vx += dx * f * k; a.vy += dy * f * k;
      b.vx -= dx * f * k; b.vy -= dy * f * k;
    }
  }
  for (const e of graph.edges) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const f = (d - 70) * 0.02 * k;
    const fx = dx / d * f, fy = dy / d * f;
    e.a.vx += fx; e.a.vy += fy;
    e.b.vx -= fx; e.b.vy -= fy;
  }
  for (const n of ns) {
    n.vx -= n.x * 0.004 * k;
    n.vy -= n.y * 0.004 * k;
    if (graph.drag && graph.drag.node === n) { n.vx = 0; n.vy = 0; continue; }
    n.vx *= 0.82; n.vy *= 0.82;
    n.x += n.vx; n.y += n.vy;
  }
  graph.alpha *= 0.985;
}

function neighbors(n) {
  const set = new Set([n]);
  for (const e of graph.edges) {
    if (e.a === n) set.add(e.b);
    if (e.b === n) set.add(e.a);
  }
  return set;
}

const COLORS = {
  bone: "#e2d8c4", ash: "#9c9282", line: "#2c2523", strong: "#4a403b", blood: "#c81420", soot: "#090808",
};

function draw() {
  const c = graph.ctx;
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = COLORS.soot;
  c.fillRect(0, 0, graph.w, graph.h);
  c.setTransform(dpr * graph.scale, 0, 0, dpr * graph.scale, dpr * (graph.w / 2 + graph.ox), dpr * (graph.h / 2 + graph.oy));
  const focus = graph.hover || graph.selected;
  const near = focus ? neighbors(focus) : null;
  c.lineWidth = 1 / graph.scale;
  for (const e of graph.edges) {
    const lit = near && near.has(e.a) && near.has(e.b) && (e.a === focus || e.b === focus);
    c.strokeStyle = lit ? COLORS.bone : near ? "#1c1817" : COLORS.strong;
    c.beginPath(); c.moveTo(e.a.x, e.a.y); c.lineTo(e.b.x, e.b.y); c.stroke();
  }
  for (const n of graph.nodes) {
    const r = radius(n);
    const dim = near && !near.has(n);
    c.globalAlpha = dim ? 0.25 : 1;
    c.beginPath();
    if (n.type === "run") {
      c.rect(n.x - r, n.y - r, r * 2, r * 2);
      c.fillStyle = COLORS.soot; c.fill();
      c.strokeStyle = COLORS.ash; c.lineWidth = 1.5 / graph.scale; c.stroke();
    } else {
      c.arc(n.x, n.y, r, 0, Math.PI * 2);
      if (n.type === "hypothesis") {
        c.fillStyle = COLORS.soot; c.fill();
        c.setLineDash([2 / graph.scale, 2 / graph.scale]);
        c.strokeStyle = COLORS.blood; c.lineWidth = 1.5 / graph.scale; c.stroke();
        c.setLineDash([]);
      } else if (n.type === "finding") {
        const gone = n.finding && n.finding.verdict === "false_positive";
        c.fillStyle = gone ? COLORS.strong : COLORS.blood; c.fill();
      } else if (n.type === "lesson") {
        c.fillStyle = COLORS.soot; c.fill();
        c.strokeStyle = COLORS.bone; c.lineWidth = 1.5 / graph.scale; c.stroke();
      } else {
        c.fillStyle = n.type === "journal" ? COLORS.strong : COLORS.bone; c.fill();
      }
    }
    if (n === graph.selected) {
      c.beginPath(); c.arc(n.x, n.y, r + 4, 0, Math.PI * 2);
      c.strokeStyle = COLORS.bone; c.lineWidth = 1 / graph.scale; c.stroke();
    }
  }
  drawLabels(c, focus, near);
  c.globalAlpha = 1;
}

// How much a node matters for its name to show from afar: its links, a
// finding's severity, the vault's index; journal notes least.
function importance(n) {
  let imp = Math.min(n.deg, 8);
  if (n.type === "finding" && n.finding) imp += n.finding.rank;
  if (n.id === "index") imp += 6;
  if (n.type === "journal") imp -= 3;
  return imp;
}

// Level of detail for the names: each node shows its name past a zoom that
// depends on its importance (small graphs sooner), and near the pointer;
// both fade in. Placed most important first, a name that would cover
// another is left out. The focus and its neighbours always show theirs.
function drawLabels(c, focus, near) {
  const s = graph.scale;
  const crowd = graph.nodes.length < 25 ? 0.6 : graph.nodes.length < 60 ? 0.8 : 1;
  const p = graph.pointer;
  const items = [];
  for (const n of graph.nodes) {
    const pinned = n === focus || Boolean(near && near.has(n));
    const threshold = Math.min(1.6, Math.max(0.3, 1.6 - 0.22 * importance(n))) * crowd;
    let alpha = Math.min(1, Math.max(0, (s / threshold - 0.85) / 0.15));
    if (p) {
      const dist = Math.hypot(n.x - p.x, n.y - p.y) * s;
      alpha = Math.max(alpha, Math.min(1, Math.max(0, 1 - (dist - 50) / 90)));
    }
    if (pinned) alpha = 1;
    if (alpha < 0.05) continue;
    items.push({ n, alpha, pinned, imp: importance(n) });
  }
  items.sort((a, b) => (b.pinned - a.pinned) || (b.imp - a.imp));
  c.font = `${12 / s}px "IBM Plex Mono", monospace`;
  const placed = [];
  const pad = 3 / s;
  for (const it of items) {
    const n = it.n;
    const r = radius(n);
    const text = n.label.length > 36 ? `${n.label.slice(0, 35)}…` : n.label;
    const box = { x: n.x + r + 4 / s - pad, y: n.y - 8 / s - pad, w: c.measureText(text).width + pad * 2, h: 14 / s + pad * 2 };
    const covers = placed.some((q) => box.x < q.x + q.w && q.x < box.x + box.w && box.y < q.y + q.h && q.y < box.y + box.h);
    if (covers && !it.pinned) continue;
    placed.push(box);
    const dim = near && !near.has(n);
    c.globalAlpha = it.alpha * (dim ? 0.25 : 1);
    c.fillStyle = n === focus ? COLORS.bone : COLORS.ash;
    c.fillText(text, n.x + r + 4 / s, n.y + 4 / s);
  }
}

function wake() {
  if (graph.frame || !graph.canvas || ui.view !== "brain") return;
  const tick = () => {
    if (graph.alpha > 0.02 || graph.drag) step();
    draw();
    if (graph.auto) fit();
    graph.frame = (graph.alpha > 0.02 || graph.drag) && ui.view === "brain" ? requestAnimationFrame(tick) : 0;
  };
  graph.frame = requestAnimationFrame(tick);
}

function fit() {
  if (graph.nodes.length === 0 || graph.w === 0) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of graph.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  const w = Math.max(x1 - x0, 60), hh = Math.max(y1 - y0, 60);
  graph.scale = Math.min(3, Math.max(0.2, Math.min(graph.w / (w + 120), graph.h / (hh + 120))));
  graph.ox = -((x0 + x1) / 2) * graph.scale;
  graph.oy = -((y0 + y1) / 2) * graph.scale;
  draw();
}

function toWorld(ev) {
  const r = graph.canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - r.left - graph.w / 2 - graph.ox) / graph.scale,
    y: (ev.clientY - r.top - graph.h / 2 - graph.oy) / graph.scale,
  };
}

function nodeAt(ev) {
  const p = toWorld(ev);
  let best = null, bestD = Infinity;
  for (const n of graph.nodes) {
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < radius(n) + 6 / graph.scale && d < bestD) { best = n; bestD = d; }
  }
  return best;
}

function resizeGraph() {
  const box = $("graph-box");
  if (!box || !graph.canvas) return;
  const dpr = window.devicePixelRatio || 1;
  graph.w = box.clientWidth;
  graph.h = Math.max(320, box.clientHeight);
  graph.canvas.width = Math.round(graph.w * dpr);
  graph.canvas.height = Math.round(graph.h * dpr);
  // Through the CSSOM: the CSP refuses style attributes.
  graph.canvas.style.width = `${graph.w}px`;
  graph.canvas.style.height = `${graph.h}px`;
  if (graph.auto) fit(); else draw();
}

function setupGraph() {
  const cv = $("graph");
  graph.canvas = cv;
  graph.ctx = cv.getContext("2d");
  new ResizeObserver(resizeGraph).observe($("graph-box"));
  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = cv.getBoundingClientRect();
    const mx = ev.clientX - r.left - graph.w / 2, my = ev.clientY - r.top - graph.h / 2;
    const k = Math.exp(-ev.deltaY * 0.0015);
    const scale = Math.min(6, Math.max(0.15, graph.scale * k));
    graph.ox = mx - (mx - graph.ox) * (scale / graph.scale);
    graph.oy = my - (my - graph.oy) * (scale / graph.scale);
    graph.scale = scale;
    graph.auto = false;
    draw();
  }, { passive: false });
  cv.addEventListener("pointerdown", (ev) => {
    cv.setPointerCapture(ev.pointerId);
    const n = nodeAt(ev);
    graph.moved = false;
    graph.drag = n ? { node: n } : { pan: true, x: ev.clientX, y: ev.clientY, ox: graph.ox, oy: graph.oy };
    if (n) { graph.alpha = Math.max(graph.alpha, 0.3); wake(); }
  });
  cv.addEventListener("pointermove", (ev) => {
    if (graph.drag && graph.drag.node) {
      const p = toWorld(ev);
      graph.drag.node.x = p.x; graph.drag.node.y = p.y;
      graph.moved = true;
      draw();
    } else if (graph.drag && graph.drag.pan) {
      graph.ox = graph.drag.ox + ev.clientX - graph.drag.x;
      graph.oy = graph.drag.oy + ev.clientY - graph.drag.y;
      graph.auto = false;
      if (Math.abs(ev.clientX - graph.drag.x) + Math.abs(ev.clientY - graph.drag.y) > 3) graph.moved = true;
      draw();
    } else {
      const n = nodeAt(ev);
      graph.pointer = toWorld(ev);
      if (n !== graph.hover) { graph.hover = n; cv.style.cursor = n ? "pointer" : "grab"; }
      draw();
    }
  });
  cv.addEventListener("pointerup", (ev) => {
    const d = graph.drag;
    graph.drag = null;
    if (!graph.moved) {
      const n = nodeAt(ev);
      graph.selected = n;
      renderBrainDetail();
      draw();
    }
    if (d && d.node) wake();
  });
  cv.addEventListener("pointerleave", () => { graph.hover = null; graph.pointer = null; draw(); });
  $("graph-fit").addEventListener("click", () => { graph.auto = true; fit(); });
}

// A [[link]] clicked anywhere: show it in the brain.
function openLink(target) {
  const id = noteTarget(target);
  if (id && id.startsWith("f:") && ui.view !== "brain") {
    ui.selected = Number(id.slice(2));
    show("findings");
    return;
  }
  if (ui.view !== "brain") show("brain");
  const n = id ? graph.byId.get(id) : null;
  graph.selected = n || null;
  if (n) {
    graph.auto = false;
    graph.ox = -n.x * graph.scale;
    graph.oy = -n.y * graph.scale;
  }
  renderBrainDetail();
  draw();
}

function nodeLinks(n) {
  const out = [], back = [];
  for (const e of graph.edges) {
    if (e.a === n) out.push(e.b);
    else if (e.b === n) back.push(e.a);
  }
  return [...out, ...back];
}

// An archived note, out of the graph: shown in the detail panel alone.
function archivedNode(id) {
  const n = brain.notes.find((x) => x.id === id);
  if (!n) return null;
  if (!n.archived) return graph.byId.get(`n:${id}`) || null;
  return { id: `a:${id}`, type: "note", label: n.title || n.id, note: n };
}

function openArchived(id) {
  if (ui.view !== "brain") show("brain");
  graph.selected = archivedNode(id);
  renderBrainDetail();
  draw();
}

// Archive a note (it leaves the model's context, kept here) or restore it.
function archiveControls(note) {
  if (ui.state && ui.state.read_only) return null;
  if (note.archived) {
    return h("div", { class: "verdict-buttons" },
      h("button", { type: "button", class: "filter", onclick: () => send("/api/brain/restore", { id: note.id }) }, "restore"));
  }
  const why = h("input", { class: "field", type: "text", placeholder: "why archive it (optional)", "aria-label": "Why archive this note" });
  return h("div", { class: "archive-row" }, why,
    h("button", { type: "button", class: "filter", onclick: () => send("/api/brain/archive", { id: note.id, reason: why.value.trim() }) }, "archive"));
}

function renderBrainDetail() {
  const n = graph.selected;
  const box = $("brain-detail");
  if (!n) {
    const archived = brain.notes.filter((x) => x.archived);
    fill(box,
      h("h3", null, "Paraclet's brain"),
      h("p", { class: "muted" }, brain.notes.length
        ? "Its notes on this engagement, with the findings and runs they link to. Click a node to read it; scroll to zoom, drag to move."
        : "No notes yet. Paraclet writes them when it learns, in the background (see the Introspection tab)."),
      h("p", { class: "muted small" }, "The vault is in paraclet.save/brain/: open it in Obsidian if you like."),
      archived.length ? [h("p", { class: "muted" }, `Archived (${archived.length}): out of the model's context, kept for you`),
        h("ul", { class: "related" }, archived.map((x) => h("li", null,
          h("button", { type: "button", class: "wikilink", onclick: () => openArchived(x.id) }, x.title || x.id),
          h("span", { class: "muted small" }, ` ${x.archived}`))))] : null);
    return;
  }
  const related = nodeLinks(n);
  const list = related.length
    ? h("ul", { class: "related" }, related.map((m) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { graph.selected = m; renderBrainDetail(); draw(); } }, m.label),
        h("span", { class: "muted small" }, ` ${m.type}`))))
    : h("p", { class: "muted small" }, "No links.");
  if (n.note) {
    const note = n.note;
    fill(box,
      h("h3", null, note.title),
      h("p", { class: "muted small" }, `${note.kind}${note.tags.length ? ` · ${note.tags.join(", ")}` : ""}${note.updated ? ` · ${note.updated}` : ""} · ${note.id}.md`),
      note.archived ? h("p", { class: "archived-note" }, `Archived ${note.archived}: ${note.archived_why || "no reason given"}. The model no longer reads it.`) : null,
      markdown(note.body),
      archiveControls(note),
      h("p", { class: "muted" }, "Links"), list);
  } else if (n.finding) {
    const f = n.finding;
    fill(box,
      h("h3", null, f.title),
      h("p", null, pips(f.rank), " ", f.severity, f.verdict ? ` · ${f.verdict.replace("_", " ")}` : ""),
      f.target ? h("p", { class: "muted small" }, f.target) : null,
      f.evidence ? markdown(f.evidence) : null,
      f.action ? [h("p", { class: "muted" }, f.severity === "hypothesis" ? "Steps" : "What to do"), markdown(f.action)] : null,
      h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => { ui.selected = f.id; show("findings"); } }, "open in findings")),
      h("p", { class: "muted" }, "Links"), list);
  } else if (n.run) {
    const r = n.run;
    fill(box,
      h("h3", null, `Run ${r.id}${r.current ? " (now)" : ""}`),
      h("p", { class: "muted small" }, `${r.started}${r.ended ? ` to ${r.ended}` : ""}`),
      r.recap ? markdown(r.recap) : h("p", { class: "muted" }, "No recap yet."),
      h("p", { class: "muted" }, "Links"), list);
  }
}

function renderBrain(s) {
  const archived = brain.notes.filter((n) => n.archived).length;
  $("graph-count").textContent = `${brain.notes.filter((n) => n.kind !== "journal" && !n.archived).length} note(s)${archived ? ` (${archived} archived)` : ""} · ${(s.findings || []).length} finding(s) · ${(s.runs || []).length} run(s)`;
  if (graph.selected) graph.selected = graph.selected.id.startsWith("a:") ? archivedNode(graph.selected.note.id) : graph.byId.get(graph.selected.id) || null;
  renderBrainDetail();
  resizeGraph();
  wake();
}

// --- introspection: what Paraclet thought about, in the background -----------------

const KIND_NAMES = { learn: "learning", introspect: "introspection", catchup: "catch-up", review: "scope review" };

function renderIntrospection(s) {
  const b = s.brain || {};
  const idle = b.idle_secs >= 60 ? `${Math.floor(b.idle_secs / 60)} min` : `${b.idle_secs || 0} s`;
  $("brain-status").textContent = !b.on
    ? "The brain is off (no engagement folder, or [brain] enabled = false)."
    : [
      b.thinking ? `thinking (${KIND_NAMES[b.thinking] || b.thinking})…` : "resting",
      `mode ${b.mode}${b.mode === "idle" ? ` (after ${b.idle_minutes} min idle; idle for ${idle})` : ""}`,
      `${b.notes} note(s)`,
      b.last_learn ? `last learning ${b.last_learn}` : "never learned yet",
      b.last_introspect ? `last introspection ${b.last_introspect}` : "never thought it over yet",
      s.catchup && s.catchup.on && s.catchup.behind ? `catch-up: reviewed up to ${s.catchup.reviewed || "the start"}${s.catchup.pending ? `, ${s.catchup.pending} event(s) left` : ""}` : null,
    ].filter(Boolean).join(" · ");
  $("think").disabled = !b.on || Boolean(b.thinking) || s.dry_run;
  renderIntel(s);
  renderQuestions(s);
  const list = (s.thoughts || []).slice().reverse();
  if (list.length === 0) {
    fill($("thoughts-list"), h("li", { class: "empty" }, "Nothing yet. Paraclet learns and thinks when you leave it a quiet moment, or when you ask."));
    return;
  }
  const byId = new Map((s.findings || []).map((f) => [f.id, f]));
  fill($("thoughts-list"), list.map((t) => h("li", { class: `thought ${t.status}` },
    h("div", { class: "analysis-head" },
      h("strong", null, KIND_NAMES[t.kind] || t.kind),
      h("span", null, t.at),
      h("span", null, t.reason === "asked" ? "asked by you" : t.reason === "idle" ? "while you were idle" : t.reason === "scope" ? "the scope changed" : t.reason === "behind" ? "what nobody reviewed" : "scheduled"),
      h("span", null, t.status === "thinking" ? "thinking…" : t.status === "nothing" ? "nothing new" : t.status === "error" ? "failed" : ""),
      t.run ? h("span", null, `run ${t.run}`) : null),
    t.summary ? markdown(t.summary) : null,
    t.error ? h("p", { class: "error" }, t.error) : null,
    (t.updated || []).length ? [h("p", { class: "muted" }, "Findings updated"),
      h("ul", { class: "related" }, t.updated.map((id) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = id; show("findings"); } }, (byId.get(id) || { title: `finding ${id}` }).title))))] : null,
    (t.merged || []).length ? [h("p", { class: "muted" }, "Merged as duplicates (autoclose by AI)"),
      h("ul", { class: "related" }, t.merged.map((id) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = id; ui.status.add("ai"); show("findings"); } }, (byId.get(id) || { title: `finding ${id}` }).title))))] : null,
    (t.asked || []).length ? h("p", { class: "muted small" }, `${t.asked.length} question(s) for you, above`) : null,
    (t.tools || []).length ? h("details", { class: "tool-trace" },
      h("summary", null, `${t.tools.length} tool call${t.tools.length > 1 ? "s" : ""}`),
      h("ol", null, t.tools.map((line) => h("li", { class: /refused/.test(line) ? "refused" : null }, line)))) : null,
    (t.hypotheses || []).length ? [h("p", { class: "muted" }, "Hypotheses"),
      h("ul", { class: "related" }, t.hypotheses.map((id) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = id; show("findings"); } }, (byId.get(id) || { title: `finding ${id}` }).title))))] : null,
    (t.caught || []).length ? [h("p", { class: "muted" }, "Missed by the analyses, caught in the replay"),
      h("ul", { class: "related" }, t.caught.map((id) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = id; show("findings"); } }, (byId.get(id) || { title: `finding ${id}` }).title))))] : null,
    (t.closed || []).length ? [h("p", { class: "muted" }, "Closed as false positives (autoclose by AI)"),
      h("ul", { class: "related" }, t.closed.map((id) => h("li", null,
        h("button", { type: "button", class: "wikilink", onclick: () => { ui.selected = id; ui.status.add("ai"); show("findings"); } }, (byId.get(id) || { title: `finding ${id}` }).title))))] : null,
    (t.archived || []).length ? [h("p", { class: "muted" }, "Notes archived"),
      h("p", { class: "note-links" }, t.archived.map((n) => h("button", { type: "button", class: "wikilink", onclick: () => openArchived(n) }, n)))] : null,
    (t.notes || []).length ? [h("p", { class: "muted" }, "Notes written"),
      h("p", { class: "note-links" }, t.notes.filter((n) => !n.startsWith("journal/")).map((n) => h("button", { type: "button", class: "wikilink", onclick: () => openLink(n) }, n)))] : null)));
}

// Questions the background work asked you (ask_human). Rebuilt only when
// they change, so an answer being typed stays put.
function renderQuestions(s) {
  const qs = s.questions || [];
  const key = JSON.stringify(qs);
  if (key === ui.questionsKey) return;
  ui.questionsKey = key;
  const open = qs.filter((q) => !q.answered);
  const done = qs.filter((q) => q.answered).slice(0, 5);
  $("questions").hidden = qs.length === 0;
  $("count-questions").textContent = open.length ? `· ${open.length} waiting` : "";
  fill($("questions-list"), [
    ...open.map((q) => {
      const box = h("textarea", { class: "field", rows: 2, placeholder: "Your answer. [Ctrl+Enter] to send it.", "aria-label": `Answer to: ${q.text}` });
      box.value = ui.answers[q.id] || "";
      const answer = (text) => send(`/api/questions/${q.id}/answer`, { text }).then((ok) => { if (ok) delete ui.answers[q.id]; });
      box.oninput = (e) => { ui.answers[q.id] = e.target.value; };
      box.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && box.value.trim()) answer(box.value.trim()); };
      return h("li", { class: "question open" },
        h("p", null, h("strong", null, q.text)),
        q.why ? h("p", { class: "muted small" }, q.why) : null,
        box,
        h("div", { class: "verdict-buttons" },
          h("button", { type: "button", class: "act", onclick: () => { if (box.value.trim()) answer(box.value.trim()); } }, "answer"),
          h("button", { type: "button", class: "filter", onclick: () => answer("I do not know, or I would rather not say.") }, "skip")));
    }),
    ...done.map((q) => h("li", { class: "question answered" },
      h("p", null, q.text),
      h("p", { class: "muted small" }, `you: ${q.answer}`))),
  ]);
}

// Vulnerability lookups the model asked for, and the skills it was given.
function renderIntel(s) {
  const intel = s.intel || { on: false, lookups: [] };
  const looks = intel.lookups || [];
  fill($("intel-list"), looks.length
    ? looks.map((l) => {
      const d = l.data || {};
      return h("li", { class: `lookup ${d.status}` },
        h("div", { class: "analysis-head" },
          h("strong", null, l.label),
          l.target ? h("span", null, l.target) : null,
          d.matched ? h("span", null, d.matched) : null,
          h("span", null, d.status === "pending" ? "pending…" : d.status === "not_found" ? "unknown" : d.status === "error" ? "failed" : `${d.total} CVE(s)`)),
        d.status === "done" ? h("p", { class: "small" }, `${d.critical} critical · ${d.kev} known exploited${d.version_known ? "" : " · version matched by range only"}`) : null,
        d.status === "error" ? h("p", { class: "error small" }, d.error) : null,
        d.status === "not_found" && (d.candidates || []).length ? h("p", { class: "muted small" }, `close names: ${d.candidates.join(", ")}`) : null,
        (d.hits || []).length ? h("ul", { class: "cves" }, d.hits.map((c) => h("li", { class: c.kev ? "kev" : null },
          c.kev ? h("span", { class: "verdict-tag kev-tag" }, "CISA KEV") : null,
          h("span", { class: "cve-id" }, c.cve),
          ` ${c.severity} ${(c.cvss10 / 10).toFixed(1)}`,
          c.exploit ? " · exploit" : "",
          c.nuclei ? ` · nuclei ${c.nuclei}` : "",
          c.name ? h("span", { class: "muted" }, ` ${c.name}`) : null))) : null);
    })
    : h("li", { class: "empty" }, intel.on
      ? "No lookup yet. When the model spots a software and its version, it asks securitycontext.com for its CVEs."
      : "Lookups are off ([intel] enabled = false, --no-intel or a dry run)."));
  const skills = s.skills || [];
  fill($("skills-list"), skills.length
    ? skills.map((k) => h("li", null, h("strong", null, k.name), h("span", { class: "muted" }, ` ${k.source === "built-in" ? "built-in" : k.source}`), h("p", { class: "small" }, `When: ${k.description}`)))
    : h("li", { class: "empty" }, "No skill in use."));
  const tools = (s.tools && s.tools.list) || [];
  fill($("tools-list"), tools.length
    ? tools.map((t) => h("li", { class: t.on ? "on" : "off" },
      h("span", { class: "tool-name" }, t.name),
      h("span", { class: "muted" }, !t.on ? " off" : t.name === "websearch" ? ` on, ${s.tools.provider}` : " on")))
    : h("li", { class: "empty" }, "No tool."));
}

async function think() {
  const b = $("think");
  b.disabled = true;
  try {
    const r = await fetch("/api/think", { method: "POST", headers: { "X-Paraclet": "think" } });
    if (r.ok) setTimeout(refresh, 150); else b.disabled = false;
  } catch (_) {
    b.disabled = false;
  }
}

// Logs: what happened, newest first (verdicts, lookups, AI closes,
// questions, warnings in red, a line per analysis).
function renderLogs(s) {
  const lines = (s.log || []).filter((l) => String(l.text || "").trim()).slice().reverse();
  fill($("log"), lines.length
    ? lines.map((l) => h("li", null,
      h("time", null, l.at),
      h("span", { class: l.warn ? "say warn" : "say" }, ...withCode(l.text))))
    : h("li", { class: "empty" }, h("span", { class: "muted" }, "Nothing yet.")));
}

function renderEngagement(s) {
  const e = s.engagement || {};
  $("engagement-path").textContent = e.path ? e.path : "No engagement file: the scope is unknown.";
  $("engagement-text").textContent = e.text || "";
  // The scope as Paraclet reads it: what the Engagement view and a change of
  // scope go by. Check here that it reads what you meant.
  const sc = s.scope || {};
  const rows = [];
  const line = (label, value) => rows.push(h("dt", null, label), h("dd", null, value));
  if ((sc.inside || []).length) line("in scope", sc.inside.join(", "));
  if ((sc.outside || []).length) line("out of scope", sc.outside.join(", "));
  for (const g of sc.aliases || []) line("one machine", g.join(" = "));
  for (const m of sc.moved || []) line("moved", `${m[0]} → ${m[1]}`);
  fill($("scope-read"), rows.length
    ? h("dl", { class: "meta scope-meta" }, rows)
    : h("p", { class: "muted small" }, "No host, domain or range read in it."));
  const hi = s.history || {};
  $("history-line").textContent = hi.on
    ? `History: ${hi.commits} commit(s)${hi.last ? `, the last on ${hi.last}` : ""}. git -C ${s.save} log -p shows what changed.`
    : "";
}

// A change of scope: weighed once the file stays still, then proposed for a
// review (you decide), reviewed by the model, and maybe reread whole.
function renderScope(s) {
  const r = s.scope_review || {};
  const grew = r.kind === "extend" || r.kind === "mixed";
  let text = "";
  let ask = false;
  if (r.state === "settling") text = `The scope changed: ${r.summary}. Paraclet weighs it once the file stays still (${r.settle_secs} s).`;
  else if (r.state === "proposed") {
    text = `The scope changed: ${r.summary}. Review the engagement with it? Findings go to the right target and notes it made wrong are archived${grew ? "; the scope grew, so everything recorded is likely to be reread" : ""}.`;
    ask = !s.read_only;
  } else if (r.state === "accepted") text = `Scope review: waiting for the model (${r.summary}).`;
  else if (r.state === "reviewing") text = `Scope review under way: ${r.summary}.`;
  else if (r.replaying) text = "After the scope review, the catch-up rereads everything recorded with the new scope.";
  const key = JSON.stringify([text, ask]);
  if (key === ui.scopeKey) return;
  ui.scopeKey = key;
  const box = $("scope-banner");
  box.hidden = !text;
  fill(box, text ? h("p", null, text) : null, ask ? h("div", { class: "verdict-buttons" },
    h("button", { type: "button", class: "act", onclick: () => send("/api/scope", { review: true }) }, "review the engagement"),
    h("button", { type: "button", class: "filter", onclick: () => send("/api/scope", { review: false }) }, "keep it as it is")) : null);
}

function renderSide(s) {
  const busy = s.llm && s.llm.busy;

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
    ? [h("ol", null, steps.map((x) => h("li", null, ...withCode(x)))),
      last && last.status === "done" ? h("button", { type: "button", class: "wikilink details-link", onclick: () => { ui.openAdvice.add(last.id); show("analyses"); } }, last.detail_status === "done" ? "details ›" : "details (being written) ›") : null]
    : h("p", { class: "muted" }, last ? "Nothing new to suggest." : "Nothing yet. Watching."));
  $("analyze").disabled = Boolean(busy);
  $("rail-analyze").disabled = Boolean(busy) || Boolean(s.read_only);

  const idx = typeof s.phase_index === "number" ? s.phase_index : -1;
  fill($("phases"), PHASES.map((p, i) => h("li", { class: i < idx ? "done" : i === idx ? "now" : null, "aria-current": i === idx ? "step" : null }, p)));

  fill($("meta"),
    h("dt", null, "model"), h("dd", null, s.model || "none"),
    h("dt", null, "tmux"), h("dd", null, s.server || "none"),
    h("dt", null, "redaction"), h("dd", null, s.redact ? `on · ${s.secrets} secret(s) masked` : "off"),
    h("dt", null, "since"), h("dd", null, s.started || "now"));

  const f = s.focus;
  $("status-left").textContent = `[${(s.sessions || []).join(" ") || "no session"}]${f ? ` ${f.pane} ${f.label}*` : ""}`;
  $("status-mid").textContent = `${(s.findings || []).length} finding(s) · ${(s.analyses || []).length} advice`;
  $("status-right").textContent = (s.read_only ? "read-only view" : busy ? "analysis running" : s.offline ? "offline: recording only" : s.dry_run ? "dry run: no model calls" : "watching") + (s.opsec ? ` · opsec ${s.opsec}` : "");
  renderHealth(s);
  renderScope(s);
}

// The banner: Paraclet records but nobody reviews (offline, or the model
// does not answer). Nothing is lost: the catch-up rereads it later.
function renderHealth(s) {
  const hl = s.health || {};
  const span = (secs) => secs >= 3600 ? `${Math.floor(secs / 3600)} h ${Math.floor((secs % 3600) / 60)} min` : `${Math.max(1, Math.floor(secs / 60))} min`;
  let text = "";
  if (s.read_only) {
    text = `Read-only view of ${s.save}: nothing is watched, asked or written here.`;
  } else if (s.offline) {
    text = "Offline: Paraclet records everything and calls no model. Start it without --offline, or run paraclet catchup, and what was recorded gets reviewed.";
  } else if (hl.down_secs >= 60) {
    text = `The model has not answered for ${span(hl.down_secs)} (since ${hl.since}): ${hl.error || "no answer"}. Everything is recorded: the catch-up reviews it once the model answers again.`;
  }
  $("health-banner").hidden = !text;
  $("health-banner").textContent = text;
  document.body.classList.toggle("read-only", Boolean(s.read_only));
}

function render() {
  const s = ui.state;
  if (!s) return;
  $("count-findings").textContent = (s.findings || []).length;
  $("count-analyses").textContent = (s.analyses || []).length;
  $("count-terminals").textContent = (s.panes || []).length;
  $("count-brain").textContent = s.brain ? s.brain.notes : 0;
  $("count-thoughts").textContent = (s.thoughts || []).length;
  renderSide(s);
  // The notes come apart, only when they changed; the graph is rebuilt only
  // when what it shows changed, so it does not jump on every refresh.
  if (s.brain && s.brain.rev !== brain.rev) loadBrain(s.brain.rev);
  const key = JSON.stringify([(s.findings || []).map((f) => [f.id, f.severity, f.verdict, f.links, f.run]), (s.runs || []).map((r) => [r.id, r.recap.length])]);
  if (key !== ui.graphKey) { ui.graphKey = key; graphData(); }
  if (ui.view === "mission") renderMission(s);
  if (ui.view === "findings") { renderFilters(s); renderFindings(s); }
  if (ui.view === "analyses") renderAnalyses(s);
  if (ui.view === "brain") renderBrain(s);
  if (ui.view === "introspection") renderIntrospection(s);
  if (ui.view === "workspace") renderWorkspace(s);
  if (ui.view === "terminals") renderPanes(s);
  if (ui.view === "timeline") renderTimeline(s);
  if (ui.view === "engagement") renderEngagement(s);
  if (ui.view === "logs") renderLogs(s);
}

// The views grouped under the Miscellaneous tab, as sub-tabs.
const MISC = ["workspace", "terminals", "timeline", "engagement", "logs"];

function show(view) {
  // The tab itself opens the sub-tab last used there.
  if (view === "misc") {
    let last = null;
    try { last = localStorage.getItem("paraclet.misc"); } catch (_) { /* storage not available */ }
    view = MISC.includes(last) ? last : MISC[0];
  }
  ui.view = view;
  const inMisc = MISC.includes(view);
  for (const b of document.querySelectorAll(".tab")) {
    if (b.dataset.view === view || (inMisc && b.dataset.view === "misc")) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  $("subtabs").hidden = !inMisc;
  for (const b of document.querySelectorAll(".subtab")) {
    const on = b.dataset.view === view;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  if (inMisc) {
    try { localStorage.setItem("paraclet.misc", view); } catch (_) { /* storage not available */ }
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
    // A password is set and this session is gone (Paraclet restarted).
    if (r.status === 401) { location.href = "/login"; return; }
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

// The side panel: its left edge drags it wider or narrower; dragged all the
// way right it folds into a rail (like a browser's side panel), which opens
// it again. Width and fold are remembered.
const SIDE_MIN = 340;
const SIDE_FOLD = 190;
const MAIN_MIN = 760;

function sideClamp(w) {
  return Math.round(Math.max(SIDE_MIN, Math.min(w, window.innerWidth - MAIN_MIN)));
}

function applySide(save) {
  const shell = document.querySelector(".shell");
  shell.style.setProperty("--side-w", `${sideClamp(ui.sideW)}px`);
  shell.classList.toggle("side-folded", ui.sideFolded);
  $("resizer").setAttribute("aria-valuenow", String(ui.sideFolded ? 0 : sideClamp(ui.sideW)));
  if (save) {
    try { localStorage.setItem("paraclet.side", JSON.stringify({ w: ui.sideW, folded: ui.sideFolded })); } catch (_) { /* storage not available */ }
  }
}

function setupSide() {
  ui.sideW = 440;
  ui.sideFolded = false;
  try {
    const saved = JSON.parse(localStorage.getItem("paraclet.side") || "null");
    if (saved && Number.isFinite(saved.w)) { ui.sideW = saved.w; ui.sideFolded = Boolean(saved.folded); }
  } catch (_) { /* storage not available */ }
  applySide(false);
  const r = $("resizer");
  r.setAttribute("aria-valuemin", String(SIDE_MIN));
  let dragging = false;
  let startW = ui.sideW;
  r.addEventListener("pointerdown", (e) => {
    dragging = true;
    startW = ui.sideW;
    try { r.setPointerCapture(e.pointerId); } catch (_) { /* no capture: the moves still come */ }
    r.classList.add("dragging");
    document.body.classList.add("resizing");
    e.preventDefault();
  });
  r.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const w = window.innerWidth - e.clientX;
    ui.sideFolded = w < SIDE_FOLD;
    if (!ui.sideFolded) ui.sideW = sideClamp(w);
    applySide(false);
  });
  const stop = (e) => {
    if (!dragging) return;
    dragging = false;
    try { r.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    r.classList.remove("dragging");
    document.body.classList.remove("resizing");
    // Folded: it opens again at the width it had before the drag.
    if (ui.sideFolded) ui.sideW = startW;
    applySide(true);
  };
  r.addEventListener("pointerup", stop);
  r.addEventListener("pointercancel", stop);
  r.addEventListener("dblclick", () => { ui.sideFolded = !ui.sideFolded; applySide(true); });
  r.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { ui.sideFolded = false; ui.sideW = sideClamp(ui.sideW + 24); }
    else if (e.key === "ArrowRight") { if (ui.sideW - 24 < SIDE_MIN) ui.sideFolded = true; else ui.sideW = sideClamp(ui.sideW - 24); }
    else if (e.key === "Enter" || e.key === " ") ui.sideFolded = !ui.sideFolded;
    else return;
    e.preventDefault();
    applySide(true);
  });
  $("rail-open").addEventListener("click", () => { ui.sideFolded = false; applySide(true); });
  $("rail-analyze").addEventListener("click", analyze);
  window.addEventListener("resize", () => applySide(false));
}

document.addEventListener("DOMContentLoaded", () => {
  setupSide();
  for (const b of document.querySelectorAll(".tab, .subtab")) b.addEventListener("click", () => show(b.dataset.view));
  $("analyze").addEventListener("click", analyze);
  $("think").addEventListener("click", think);
  setupGraph();
  setupMission();
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea")) return;
    if (e.key === "a" && !e.ctrlKey && !e.metaKey && !e.altKey) analyze();
  });
  // The view asked for in the address (#analyses), or else the last one opened.
  let saved = decodeURIComponent(location.hash.slice(1)) || null;
  if (saved && saved.startsWith("brain:")) { ui.pendingLink = saved.slice(6); saved = "brain"; }
  if (!saved) {
    try { saved = localStorage.getItem("paraclet.view"); } catch (_) { /* storage not available */ }
  }
  show(saved && (saved === "misc" || document.getElementById(`view-${saved}`)) ? saved : "findings");
  poll();
});
