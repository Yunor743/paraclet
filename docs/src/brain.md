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

**Archived notes.** A note that turned out wrong or obsolete (a host note
for an address the machine left, a "dead end" that was only one because of
the old scope) would keep misleading every pass. The model archives it
instead, with the reason: the file stays where it is, with `archived` and
`archived_why` in its front matter, out of the model's context (the index,
the notes about your screen, the vault it rereads) and out of the Brain
graph. The model never writes it again; you can read it in the Brain tab,
and **restore** it, or archive a note yourself there.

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

| Tool | What it does | Passes |
|---|---|---|
| `session_search` | Searches every run's journal by words: the commands with their output, your analyses, what vim or less showed. An output from two hours ago, without carrying the whole session in the context. | both |
| `read_note` | Reads a note of the vault, or lists them. | both |
| `read_finding` | Reads a finding in full: evidence, next step, your verdict and notes. | both |
| `backlinks` | Lists the notes and findings that link to a note or a finding. | both |
| `edit_note` | Changes a note in place: a piece of text, found exactly once, replaced. Cheaper than rewriting the note. | both |
| `append_note` | Adds to a note, or creates it: `leads.md` grows this way. | both |
| `archive_note` | Archives a note that is wrong or obsolete, with the reason (see above). | both |
| `ask_human` | Asks you a question in the web UI (see below). | both |
| `cve_lookup` | Looks up a version's CVEs on securitycontext.com and waits for the answer. | both |
| `skill` | Loads a skill's guide when its situation comes up (the prompt then lists the skills instead of holding them all). | both |
| `read`, `glob`, `grep` | Reads, finds and searches the files of the engagement folder, and of the folders you list in `[tools] roots` (your loot, your scans). | both |
| `update_finding` | Changes a finding's severity, evidence, next step or target, with a reason. | introspection, scope review |
| `merge_findings` | Closes a duplicate into another finding. | introspection, scope review |
| `websearch` | Searches the web through a search provider. **Off by default.** | introspection |
| `webfetch` | Reads one public page, as text. **Off by default.** | introspection |
| `subagent` | Hands a side question to a fresh model with the read-only tools; it answers in a few paragraphs. | introspection |

No tool touches a target or tmux, and each one can be turned off in
[`[tools]`](configuration.md#tools). A pass has `max_steps` rounds of calls,
then it must answer. Past `context_chars` characters of tool results, the
oldest results are dropped (the model may call again). A model or a server
without function calling gets the pass without tools.

**Changes wait for the end of the pass.** `edit_note`, `append_note`,
`archive_note`, `update_finding`, `merge_findings` and `ask_human` write nothing while the
pass runs: they stage their change, and Paraclet applies it once the pass is
done, with the same checks as the brain block (notes stay inside the vault
and are redacted, nothing is deleted). A pass that fails applies nothing. A
`read_note` after an `edit_note` reads the note as the pass will leave it.

**The findings stay yours.** `update_finding` and `merge_findings` never
touch a finding you took back from the AI (`AI Misclassification`) or ruled
a false positive, and never the severity you set. `merge_findings` only
merges away a finding still awaiting your review: it is closed as a
duplicate, tagged `autoclose by AI`, and the finding it went into gets its
sightings, notes and evidence. Each change shows on the finding ("changed
by the AI", with the reason) and under its pass; reopen a duplicate if the
AI got it wrong.

**Questions.** When a doubt blocks it (is this host in scope, may it try
that), the AI asks with `ask_human`. The question shows up at the top of the
Introspection tab and on the standard output; answer it there (or skip it).
Your answer goes to the next learnings and introspections, which treat it
like your notes. At most three questions wait at once, and a question is
never asked twice. They are kept in `engagement.json`.

**`leads.md`** is a note the learning keeps: a checklist of the small leads
still open, too light for a hypothesis (a check never run, credentials never
tried elsewhere). It ticks them as the session shows them done. You can
read and edit it like any note.

**The file tools** stay inside their folders: a path with `..` or outside
them is refused, and a symbolic link is never followed (one could point at
`~/.ssh`). What they read is redacted before the model sees it, with
placeholders of their own (`<SECRET_T1>`).

**`cve_lookup`** sends what the lookups of the analyses send, nothing more:
a product, its vendor and a version, cleaned the same way. A lookup already
known is answered without asking again, and a pass makes four at most.
Their answers show in the lookups list and become findings like the others.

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

### Why they are off by default

Everywhere else, nothing leaves your machine but the model call and the
CVE lookups, which send a product and a version. The web tools are the
exception, so they wait for you to turn them on:

- **A search goes to a third party.** Exa, Parallel or another engine
  receives the query and may keep it, log it, tie it to your address.
  Whatever the model searches for leaves with it.
- **Many engagements forbid it.** A pentest contract often says that nothing
  about the client may leave your machine, or that only named services may
  see it. Paraclet cannot read your contract: you decide.
- **The checks are a best effort.** They refuse what can be recognized: an
  address, a host or a domain of the engagement, a secret, a word of
  `blocked_terms`. A query can still give the client away without naming
  it: a rare product with its exact version and a line of business, an
  internal application's name you never listed. That is enough, for whoever
  reads the logs, to tell who is being tested.

So:

- **A lab, a CTF, Hack The Box:** turn them on (`websearch = true`,
  `webfetch = true`), nothing is at stake.
- **A real client:** read the contract first. If searching is allowed but
  third parties are not, use your own SearXNG (`search_provider =
  "searxng"`), and put the client's names in `blocked_terms`. If nothing
  may leave, keep them off: the brain still works, with the file tools and
  the CVE lookups.

They only serve the learning and the introspection, never the live advice:
turning them off costs you nothing while you work.

The [OPSEC level](opsec.md) does this for you: `opsec = "permissive"` turns
them both on, `"strict"` refuses `webfetch` and allows `websearch` only
through `searxng`, and `"airgap"` refuses both.

Each call shows up under its pass in the Introspection tab ("4 tool
calls"), refusals included, and stays in the run's journal.

## The catch-up

Everything Paraclet sees is recorded in the engagement folder, whether the
model answers or not: every command with its output, what vim or less
showed, where your focus went. So a model that was down, misconfigured
(wrong provider, a missing key), overloaded, or a session run `--offline`
loses nothing: the catch-up rereads what nobody reviewed and catches the
findings that were missed.

**How it knows what was reviewed.** `engagement.json` keeps a cursor: the
session up to that time was reviewed. A learning moves it when its replay
held everything since the last one. When it did not (the model failed, you
were offline, or the session was too busy for `replay_chars`), the cursor
stays, and the journals keep the rest. A pass that fails counts for
nothing: it comes back once the model answers, and its part still waits.

**How it rereads.** A catch-up pass takes the next part of the journals
after the cursor, oldest first, at most `[catchup] chunk_chars` characters,
every command with the start and the end of its output
(`output_lines`). The model rereads it as if it had stood behind you: it
reports each finding the part shows, with the line that proves it (labelled
"catch-up" in the Findings tab), writes its notes and adds the small leads
to `leads.md`. Then the cursor moves past that part. The advice you would
have read live is not written again: three days later it is of no use.

**When.** On its own, on the background worker, as soon as the model
answers and there is something older than `lag_minutes` (the last hour is
left to the learning), at most `max_per_hour` passes an hour, before the
learning and the introspection. The Introspection tab shows where it is
("catch-up: reviewed up to Tue 14:02, 230 event(s) left").

Or by hand, without tmux and from any machine that has the folder:

```console
$ paraclet catchup --save paraclet.save
paraclet: catch-up pass 1, from 2026-12-21 09:12 (1840 event(s) left)
...
paraclet: catch-up: 52 pass(es), 6 new finding(s), reviewed up to 2026-12-28 18:40
```

It stops when nothing is left, or after `--max N` passes. `--from-start`
rereads everything ever recorded. If the model fails, it stops and says so:
nothing is lost, run it again later.

**On site, without the model.** `paraclet --offline` (or `[llm] offline =
true`) records everything and calls nothing: no model, no lookup, no web
tool, nothing leaves the machine, even if a network shows up. The web UI and
the standard output say so. Back with a model, start Paraclet normally, or
run `paraclet catchup`.

**When the model stops answering.** After ten minutes of failed calls, the
standard output warns you (then every hour), and a banner at the top of the
web UI says since when and why. It goes away on its own when the model
answers again, and the catch-up starts.

A week of work is a few thousand commands: hundreds of passes, which take
time and tokens. A command's output is recorded up to `[state]
command_output_lines` lines (200): raise it before an engagement if you
want the catch-up to see longer outputs.

## Scope review

When you change the scope in the [engagement file](engagement.md#changing-it-while-paraclet-runs)
(a target added or excluded, a machine that changed address, two names of
one machine) and accept the review the web UI proposes, a **scope review**
runs before any other pass of the brain. The model gets the scope before
and after, as Paraclet read it, what changed, every finding and the whole
vault, and the tools of an introspection. It:

- moves the findings on an address the machine left, or on another of its
  names, to the name it goes by now (`update_finding` with a target, or
  `retarget` in its block), with the reason;
- fixes the notes the change made wrong, and archives those that no longer
  hold;
- leaves a finding on a target now out of scope as it is, says so, and
  suggests nothing against it;
- decides whether the whole recorded engagement must be reread with the new
  scope (`replay`): yes when the scope grew or it cannot tell, no when only
  names or addresses changed. When it does not say, Paraclet rereads if the
  scope grew.

If so, the catch-up's cursor goes back to the start and the catch-up
rereads everything recorded, oldest first, with the new scope (the log says
when it is done). The folder's history gets a checkpoint before the review,
after it, and once the reread is over. A review that fails, or an answer
that can't be read, changes nothing and comes back once the model answers.
The rules of the findings hold: it never closes one, never touches one you
took back, never one you ruled a false positive.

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
- **Brain**, beside the graph: the archived notes, each one readable with
  the reason it was archived and a **restore** button; a live note has an
  **archive** button.
- **Introspection**: the brain's state, the think now button, and every
  learning, introspection, catch-up and scope review with its summary, the
  notes it wrote or archived, the hypotheses it found, the findings it
  closed, updated or merged, and the tools it called; above them, the questions waiting for your answer;
  beside them, the [vulnerability lookups](skills.md), the tools that are
  on and the skills in use.
- **Findings**: a finding the AI changed says so ("changed by the AI"),
  with its reason.

See [Configuration](configuration.md#brain) for every setting.
