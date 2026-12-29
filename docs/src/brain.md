# Brain and introspection

Paraclet keeps its own notes on the engagement, like a pentester with an
Obsidian vault, and uses quiet moments to tidy them and to think the
engagement over.

<figure class="gravure wide">
  <img src="assets/brain-cycle.svg" alt="Diagram: your work (commands, analyses, findings, verdicts, notes) feeds the vault through learning, when you are idle. Each analysis reads the vault's index and the notes about your screen. Introspection rereads the vault and produces hypotheses, findings of severity hypothesis, which you judge; the next analyses and learnings take your verdicts into account.">
  <figcaption>The vault is read all the time, and written when you leave Paraclet a quiet moment.</figcaption>
</figure>

## The vault

`paraclet.save/brain/` holds markdown notes with a small front matter and
`[[wikilinks]]`: open the folder in Obsidian and it reads as a vault. The
folder is there from the start, empty until the first learning or
introspection writes a note (after `idle_minutes` of quiet, or **think now**
in the Introspection tab). The Workspace tab of the web UI shows it too.

```text
brain/
├── index.md              the map, kept up to date by Paraclet
├── hosts/10.10.11.42.md  one note per host, service, account...
├── lessons/…             what worked, what failed, what to try first
└── journal/…             one entry per learning or introspection
```

`[[F3]]` links to finding 3 and `[[run-2]]` to run 2. Every analysis gets
the index and the notes about what is on your screen, so the model keeps
what it learned even across tmux restarts.

Only the model writes the vault, through a JSON block that Paraclet checks:
paths stay inside the vault, files are markdown, text goes through the
same redaction as everything else, files are readable by you only, and
nothing is ever deleted.

## Learning and introspection

Two heavier jobs run on a second worker, so an analysis never waits behind
them. When it has nothing else to do, the same worker writes the detailed
version of the latest advice (`[llm] details`).

- **Learning** rereads what happened since last time (analyses, findings,
  your verdicts and notes, recaps of earlier runs) and the **session
  replayed** in order: where your focus went, every command with the start
  and end of its output, what vim or less showed. It updates the notes,
  their links and the lessons, and reports a finding the analyses missed
  (they only saw a moment each), with the line that proves it.
  `[brain] replay_chars` sets how much it rereads.
- **Introspection** rereads everything and looks for what was missed:
  chains of findings, leads never followed, what the goals still need. It
  proposes up to five attack paths, which become findings of severity
  **hypothesis**, linked to the notes and findings they rest on. You judge
  them like any finding: verdict, severity, notes.

They run when you have been inactive for a while (`[brain] mode = "idle"`,
the default), at their intervals whatever you do (`"scheduled"`), or when
you press **think now** in the Introspection tab. They wait after a failed
model call, and when the machine is loaded if you set `max_load` (useful
with a local model). `mode = "off"` turns them off; the vault is still read.

## Tools

While they work, learning and introspection may call **tools**, the way an
agent in opencode does (OpenAI-style function calling). The live analyses
never get any: a round trip to a tool would make the advice late, and small
local models are poor at it.

| Tool | What it gives |
|---|---|
| `session_search` | Every run's journal, searched by words: the commands with their output, your analyses, what vim or less showed. An output from two hours ago, without carrying the whole session in the context. |
| `read_note` | A note of the vault, or the list of them. |
| `read_finding` | A finding in full: evidence, next step, your verdict and notes. |
| `skill` | A skill's guide, loaded when its situation comes up (the prompt then lists the skills instead of holding them all). |
| `read`, `glob`, `grep` | Files of the engagement folder, and of the folders you list in `[tools] roots` (your loot, your scans). |
| `subagent` | A side question handed to a fresh model with the same tools. It answers in a few paragraphs. |
| `websearch` | The web, through a search provider. **Off by default.** |
| `webfetch` | One public page, as text. **Off by default.** |

Every tool is read-only and never touches a target or tmux, and each one
can be turned off in [`[tools]`](configuration.md#tools). A pass has
`max_steps` rounds of calls, then it must answer. A model or a server
without function calling gets the pass without tools.

**The file tools** stay inside their folders: a path with `..` or outside
them is refused, and a symbolic link is never followed (one could point at
`~/.ssh`). What they read is redacted before the model sees it, with
placeholders of their own (`<SECRET_T1>`).

**The web tools** do what opencode does. The default provider, `random`,
takes Exa or Parallel, which run free hosted search servers that need no
key. A session keeps the one that answers, and moves to the other one when
it is rate limited (it rests for `Retry-After`, or a minute) or fails (a
quarter of an hour). You can also pick one, give it a key
(`search_api_key_env`), or use your own SearXNG (`search_provider =
"searxng"`) so that nothing goes to a third party. `webfetch` reads the
page itself, follows no redirect, and turns HTML into text.

What would leave is checked first. A query or a URL is **refused, and never
sent**, when it holds an IP address, a secret's placeholder, a host or a
domain of the engagement file or of a finding's target, or one of your
`blocked_terms` (the client's name). `webfetch` also refuses addresses,
`localhost`, and internal or lab domains (`.local`, `.corp`, `.htb`...). The
model is told why, and searches for the product, the version or the CVE
instead.

Each call shows up under its pass in the Introspection tab ("4 tool
calls"), refusals included, and stays in the run's journal.

## Findings closed by the AI

During introspection the model may close a finding **still awaiting your
review** as a false positive, on its own, but only when the material proves
it (a later output that contradicts it, a patched version, a negative
check). The proof is mandatory and becomes the verdict comment; the finding
is tagged **`autoclose by AI`** and shown under "closed by AI" in the
Findings tab until you look at it.

Rule it a true positive, or reopen it, and the tag becomes **`AI
Misclassification`**: from then on the model no longer touches that finding,
neither to close it, nor to raise its severity or update its evidence. A
finding you already ruled on is never closed by the AI.

## In the web UI

- **Brain**: a graph of the notes, the findings and the runs. Scroll to
  zoom, drag to pan or move a node, hover to see its neighbours, click to
  read it with its links and backlinks. `#brain:hosts/10.10.11.42` opens on
  a node.
- **Introspection**: the brain's state, the think now button, and every
  learning and introspection with its summary, the notes it wrote, the
  hypotheses it found, the findings it closed and the tools it called;
  beside them, the [vulnerability lookups](skills.md), the tools that are on
  and the skills in use.

See [Configuration](configuration.md#brain) for every setting.
