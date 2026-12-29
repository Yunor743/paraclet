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
  hypotheses it found and the findings it closed; beside them, the
  [vulnerability lookups](skills.md) and the skills in use.

See [Configuration](configuration.md#brain) for every setting.
