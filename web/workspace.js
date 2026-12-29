// Paraclet: the Workspace view, what Paraclet keeps for this engagement.
//
// The tree of paraclet.save as Paraclet holds it: the brain's vault (its
// markdown notes), the skills it was given (built-in, yours, this
// engagement's), the vulnerability lookups, the findings and the runs.
// Built from /api/state and /api/brain only: the server never reads a file
// for the browser. Loaded after app.js, whose helpers it uses.
"use strict";

const workspace = { open: new Set(["brain", "skills"]), selected: "", key: "" };

// The tree: folders hold entries, a file has something to show.
function workspaceTree(s) {
  const save = s.save || "paraclet.save";
  const notes = brain.notes || [];
  const folder = (id, name, children, hint) => ({ id, name, children, hint });
  const file = (id, name, render, meta) => ({ id, name, render, meta });

  // brain/: the notes by folder, as in the vault.
  const vault = folder("brain", "brain", [], "Paraclet's notes, an Obsidian vault");
  const dirs = new Map([["", vault]]);
  const dirOf = (path) => {
    if (dirs.has(path)) return dirs.get(path);
    const cut = path.lastIndexOf("/");
    const parent = dirOf(cut < 0 ? "" : path.slice(0, cut));
    const d = folder(`brain/${path}`, path.slice(cut + 1), []);
    parent.children.push(d);
    dirs.set(path, d);
    return d;
  };
  for (const n of notes.slice().sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))) {
    const cut = n.id.lastIndexOf("/");
    dirOf(cut < 0 ? "" : n.id.slice(0, cut)).children.push(
      file(`brain/${n.id}.md`, `${n.id.slice(cut + 1)}.md`, () => noteView(n), n.updated));
  }

  // skills/: what the model is told to do in given situations.
  const skills = s.skills || [];
  const here = `${save}/skills/`;
  const group = (id, name, list, hint) => folder(id, name, list.map((k) => file(`${id}/${k.name}.md`, `${k.name}.md`, () => skillView(k, s), k.source === "built-in" ? "built-in" : "")), hint);
  const skillsDir = folder("skills", "skills", [
    group("skills/engagement", "this engagement", skills.filter((k) => k.source.startsWith(here)), `${here} (replaces the others)`),
    group("skills/yours", "yours", skills.filter((k) => k.source !== "built-in" && !k.source.startsWith(here)), s.skills_dir || "~/.config/paraclet/skills"),
    group("skills/built-in", "built in", skills.filter((k) => k.source === "built-in"), "embedded in Paraclet"),
  ], "guides given to the model");

  const runs = folder("runs", "runs", (s.runs || []).map((r) =>
    file(`runs/${String(r.id).padStart(3, "0")}`, `${String(r.id).padStart(3, "0")}${r.current ? " (now)" : ""}`, () => runView(r), r.started)), "one per tmux server lifetime");

  return folder("root", save.split("/").pop() || "paraclet.save", [
    vault,
    skillsDir,
    file("intel.json", "intel.json", () => intelView(s), `${((s.intel || {}).lookups || []).length} lookup(s)`),
    file("engagement.json", "engagement.json", () => engagementView(s), `${(s.findings || []).length} finding(s)`),
    runs,
  ], save);
}

function noteView(n) {
  return [
    h("p", { class: "muted small" }, `brain/${n.id}.md · ${n.kind}${n.tags.length ? ` · ${n.tags.join(", ")}` : ""}${n.updated ? ` · ${n.updated}` : ""}`),
    h("h3", null, n.title || n.id),
    markdown(n.body),
    h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => openLink(n.id) }, "show in the brain graph")),
  ];
}

function skillView(k, s) {
  const where = k.source === "built-in"
    ? "Built into Paraclet. To change it, write a skill of the same name in your skills folder or in this engagement's."
    : k.source;
  return [
    h("p", { class: "muted small" }, where),
    h("h3", null, k.name),
    h("p", null, h("strong", null, "When: "), k.description),
    markdown(k.body || ""),
    (s.skills_dir || s.save) ? h("p", { class: "muted small" }, `Your skills: ${s.skills_dir || "~/.config/paraclet/skills"}. This engagement's: ${s.save || "paraclet.save"}/skills/ (they win). One markdown file each, with name and description in a front matter.`) : null,
  ];
}

function runView(r) {
  return [
    h("p", { class: "muted small" }, `runs/${String(r.id).padStart(3, "0")}/ · ${r.started}${r.ended ? ` to ${r.ended}` : ""}`),
    h("h3", null, `Run ${r.id}${r.current ? " (now)" : ""}`),
    r.recap ? markdown(r.recap) : h("p", { class: "muted" }, "No recap yet: it is written when the run ends."),
  ];
}

function intelView(s) {
  const looks = (s.intel || {}).lookups || [];
  return [
    h("p", { class: "muted small" }, "intel.json · answers from securitycontext.com, kept 7 days"),
    h("h3", null, "Vulnerability lookups"),
    looks.length
      ? h("ul", { class: "related" }, looks.map((l) => h("li", null, h("strong", null, l.label), h("span", { class: "muted small" }, ` ${l.summary}`))))
      : h("p", { class: "muted" }, "None yet. The model asks for one when it sees a piece of software and its version."),
    h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => show("introspection") }, "details in Introspection")),
  ];
}

function engagementView(s) {
  const all = s.findings || [];
  const by = (st) => all.filter((f) => statusOf(f) === st).length;
  return [
    h("p", { class: "muted small" }, "engagement.json · findings, verdicts and notes, private (0600)"),
    h("h3", null, "Findings"),
    h("dl", null,
      h("dt", null, "to review"), h("dd", null, String(by("review"))),
      h("dt", null, "closed by AI"), h("dd", null, String(by("ai"))),
      h("dt", null, "confirmed"), h("dd", null, String(by("confirmed"))),
      h("dt", null, "false positives"), h("dd", null, String(by("dismissed")))),
    h("div", { class: "actions" }, h("button", { type: "button", class: "filter", onclick: () => show("findings") }, "open the findings")),
  ];
}

function countFiles(node) {
  if (!node.children) return 1;
  return node.children.reduce((a, c) => a + countFiles(c), 0);
}

function findNode(node, id) {
  if (node.id === id) return node;
  for (const c of node.children || []) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

function treeItem(node, depth) {
  const pad = { style: `padding-left: ${depth * 16}px` };
  if (node.children) {
    const open = depth === 0 || workspace.open.has(node.id);
    return h("li", null,
      h("button", {
        type: "button",
        class: "tree-row tree-dir",
        "aria-expanded": open ? "true" : "false",
        ...pad,
        onclick: () => { if (depth === 0) return; if (open) workspace.open.delete(node.id); else workspace.open.add(node.id); renderWorkspace(ui.state); },
      }, h("span", { class: "tree-mark", "aria-hidden": "true" }, open ? "▾" : "▸"), `${node.name}/`,
        h("span", { class: "muted small" }, ` ${countFiles(node)}`),
        node.hint ? h("span", { class: "tree-hint" }, node.hint) : null),
      open ? h("ul", { class: "tree" }, node.children.length
        ? node.children.map((c) => treeItem(c, depth + 1))
        : [h("li", { class: "muted small", style: `padding-left: ${(depth + 1) * 16 + 18}px` }, "empty")]) : null);
  }
  return h("li", null,
    h("button", {
      type: "button",
      class: workspace.selected === node.id ? "tree-row tree-file selected" : "tree-row tree-file",
      ...pad,
      onclick: () => { workspace.selected = node.id; renderWorkspace(ui.state); },
    }, h("span", { class: "tree-mark", "aria-hidden": "true" }, " "), node.name, node.meta ? h("span", { class: "tree-hint" }, node.meta) : null));
}

function renderWorkspace(s) {
  if (!s) return;
  const root = workspaceTree(s);
  fill($("workspace-tree"), h("ul", { class: "tree" }, treeItem(root, 0)));
  const sel = workspace.selected ? findNode(root, workspace.selected) : null;
  fill($("workspace-file"), ...(sel && sel.render ? sel.render() : [
    h("h3", null, "Workspace"),
    h("p", { class: "muted" }, `Everything Paraclet keeps for this engagement, in ${s.save || "paraclet.save (none: nothing is saved)"}.`),
    h("ul", { class: "related" },
      h("li", null, h("strong", null, "brain/"), " its notes: hosts, services, lessons, and a journal of what it learned. Plain markdown, open it in Obsidian if you like."),
      h("li", null, h("strong", null, "skills/"), " guides for given situations. Drop a markdown file in paraclet.save/skills/ to give this engagement its own; it is read at start."),
      h("li", null, h("strong", null, "intel.json"), " the vulnerability lookups."),
      h("li", null, h("strong", null, "engagement.json"), " findings, verdicts and notes."),
      h("li", null, h("strong", null, "runs/"), " one folder per tmux server lifetime, with its journal.")),
    h("p", { class: "muted small" }, "Read only: Paraclet writes these files, and reads your own notes in brain/ at start."),
  ]));
}
