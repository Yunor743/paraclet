# Web UI

`paraclet attach` serves a local UI at **`http://127.0.0.1:6660`**. If the
port is taken (by a second Paraclet, say), it uses the next free one; the
startup line gives the address.

## Layout

- **Banners**: when Paraclet runs `--offline`, or the model has not answered
  for a while, a banner above the views says so, since when and why.
  Everything is still recorded: the [catch-up](brain.md#the-catch-up)
  reviews it later. When you [change the scope](engagement.md#changing-it-while-paraclet-runs),
  another one says what changed and asks: **review the engagement**, or
  **keep it as it is**; it then follows the review and the reread.
- **Right column**: **I suggest** (the latest next steps, seen from every
  tab), **analyze now**, the **audit phase** as the model sees it, and the
  model, tmux and redaction status. Drag its left edge to make it wider
  or narrower (the views keep at least 760 px); drag it all the way right,
  or double-click the edge, and it folds into a thin rail (like a browser's side panel) with the name, a
  button to open it again, **[a]** and the GitHub link. The edge also works
  from the keyboard (arrows, Enter folds it). Width and fold are
  remembered; on a narrow window the column sits above the views instead.
  In the Brain tab, what the folded panel frees goes to the note you read,
  not to the graph.
- **Views**:
  - **Engagement**: the engagement on one circle (see [below](#engagement)).
  - **Findings**: two rows of filters, **severity** (critical to
    hypothesis) and **status** (to review, closed by AI, confirmed, false
    positives), each with an **all** button; details, verdict and notes.
  - **Advice**: every analysis and what it advised, newest first, the
    running one live. The advice is kept short; click **details** under one
    for its long version (what it saw, why each step, what to look for,
    what to try if it fails), written on the background worker meanwhile.
    **I suggest** links to it too.
  - **Brain**: notes, findings and runs as an Obsidian-like graph. Scroll to
    zoom, drag to pan or move a node, click to read; a note has an
    **archive** button, and the archived ones are listed apart, with why
    and a **restore** button. Names show by level of
    detail: the most linked nodes (and serious findings) keep theirs from
    afar, the others appear as you zoom in or bring the pointer near, and a
    name that would cover another waits. `/#brain:hosts/10.10.11.42`
    opens on a node. See [Brain and introspection](brain.md).
  - **Introspection**: the brain's state and the catch-up's progress,
    **think now**, the **questions** the AI asks you (answer or skip them
    there), every learning, introspection and catch-up with the tools it
    called and what it changed, the [vulnerability lookups](skills.md) with
    their CVEs, the tools that are on, and the skills in use.
  - **Miscellaneous**: five sub-tabs under one tab, the last one used
    opening again:
    - **Workspace**: what `paraclet.save` holds, as a tree: the brain's
      vault (its markdown notes, by folder), the skills in use (this
      engagement's, yours, the built-in ones) with their guides, the
      vulnerability lookups, the findings and the runs. Click a file to read
      it. It is built from what Paraclet holds: the server never reads a file
      for the browser.
    - **Terminals**: each pane, its running command, its last commands with
      exit code and output, and the detection mode (`osc133` or `regex`).
    - **Timeline**: where your focus went, and for how long.
    - **Engagement file**: the engagement file, the scope as Paraclet read it
      (in scope, out of scope, one machine, moved: check it reads what you
      meant), and the folder's history (how many commits, the last one).
    - **Logs**: what happened, newest first: verdicts, lookups, AI closes,
      questions, a line per analysis, warnings (out of scope...) in red.
- **Status bar**: sessions, the pane you are on, counts, model status.
- **star on github**, with GitHub's mark, under the name at the top of the
  right column, opens the project's repository in a new tab.

The tab bar (and the Miscellaneous sub-tabs) stays at the top while a view
scrolls.

Each view has an address (`/#findings`, `/#brain`, `/#workspace`...); `a` asks for an
analysis. Everything is built in, so it works offline.

## Engagement

<figure class="gravure wide">
  <img src="assets/mission.webp" alt="The Engagement tab: the mission Lantern in the centre with its phase ring, a node per target around it with fibers fanning out to its services (21/ftp, 8080/http, 445/smb...), one bar per finding tipped with a dot coloured by severity, the services named along an outer ring and the targets beyond it; curves cross the middle between linked targets. The panel on the right sums up the mission: scope, targets not explored yet, the most serious findings, what waits for a verdict.">
  <figcaption>Grouped by target: the hosts of the scope, explored or not, their services, their findings.</figcaption>
</figure>

- **The centre** is the mission (the first heading of the engagement file)
  with its phase ring, recon to report.
- **The ring** holds the **targets**, the hosts of the scope included, so
  those nobody looked at yet stand out, and out of scope ones are dashed
  in red. One machine is one target: names joined with `=` in the
  engagement file share a sector (`cap.htb · 10.129.12.218`), and what was
  found on an address the machine left (`old -> new`) goes with it. Switch to **kind** to group by recon, network services, web,
  vulnerabilities, credentials, Active Directory, privilege escalation,
  lateral movement and objectives; an empty kind stays dimmed, which shows
  what is left to cover.
- **Fibers** fan out from each target to its findings, and **strips** go
  outwards: the services of a target (`21/ftp`, `8080/http`, accounts), or
  the sub-kinds of a kind, named along the outer ring.
- **Bars** are findings, one each, longer the more serious, with a dot
  coloured by severity at the tip: hypotheses dashed, confirmed
  ones ringed, known exploited CVEs haloed. False positives are hidden
  unless you ask.
- **Lines through the middle** join what belongs together: a hypothesis and
  the findings it rests on, one CVE on two hosts, and, grouped by kind,
  findings on the same target, which shows the chains.

The map moves: it swings in when it opens, eases to its new shape when a
sector opens or a finding arrives, sparks run along the links, and the
targets holding a critical or known exploited finding pulse. Hovering a
target or a finding dims what is not linked to it. Scroll to zoom about the
pointer, drag to pan, double click the background to fit. Your system's
"reduce motion" setting turns the motion off.

Click a sector to open it full circle, a strip or a dot to read it in the
panel, the centre to come back; double click a dot to open the finding. With
nothing selected, the panel sums up the mission: the most serious findings,
what waits for your verdict, what the AI closed, the scope left untouched.

## Analyze now

The button (or `a`) asks for a **manual** analysis of the watched pane: no
minimum interval, no gate, but it waits for a call in progress. It **never**
runs anything in tmux.

## Verdicts, notes and severity

As in a SOC, rule each finding a **true** or **false positive**, with an
optional comment. False positives are hidden by default (their filter
brings them back), never printed again, and the model is told never to
report them again. Each finding has its own markdown **notes**. The model
reads verdicts and notes before every analysis.

A finding the AI closed during an introspection is tagged **autoclose by
AI**, shown with its proof under "closed by AI" until you rule on it. Rule
it otherwise and it becomes **AI Misclassification**: the AI no longer
touches it ([details](brain.md#findings-closed-by-the-ai)).

Severities go from **hypothesis** (a lead the model imagined) to info, low,
medium, high and critical. Set one from a finding's details and the model
leaves it alone.

## A read-only view

`paraclet webview-only --save DIR` serves this UI over a saved engagement
and does nothing else: it connects to no tmux and no model, makes no
lookup, writes nothing (not even the folder's lock, so it can look at a
folder a Paraclet is working on), and refuses every request that would
change something. The buttons that would are hidden, and a banner says
what you are looking at. The folder is read again every 5 seconds, so a
running Paraclet shows up live. Handy to review an engagement afterwards,
or to show it to someone without risking a change.

## API

| Method and path | Answer |
|---|---|
| `GET /api/state` | JSON snapshot: sessions, watched pane, findings, analyses, logs, terminals, timeline, engagement and its scope as read, a change of scope under way, the history, runs, brain state, thoughts, lookups, skills. |
| `GET /api/state?since=N` | `{"rev": N, "unchanged": true}` when nothing changed since revision `N`. |
| `GET /api/brain` | The brain's notes, links resolved; `?since=N` works the same way. |
| `POST /api/analyze` | Asks for an analysis. Requires `X-Paraclet: analyze`. Answers `202`. |
| `POST /api/think` | Asks for an introspection as soon as the model is free. |
| `POST /api/findings/ID/verdict` | Body `{"verdict": "true_positive" \| "false_positive" \| "", "comment": "..."}`. |
| `POST /api/findings/ID/notes` | Body `{"text": "markdown"}`. |
| `POST /api/findings/ID/severity` | Body `{"severity": "hypothesis" \| "info" \| ... \| "critical"}`. |
| `POST /api/questions/ID/answer` | Body `{"text": "..."}`: answers a question the AI asked. |
| `POST /api/scope` | Body `{"review": true \| false}`: after a change of scope, review the engagement, or keep the new scope as it is. |
| `POST /api/brain/archive` | Body `{"id": "hosts/10.10.11.42", "reason": "..."}`: archives a note. |
| `POST /api/brain/restore` | Body `{"id": "..."}`: brings an archived note back. |

Every `POST` requires an `X-Paraclet` header.

```console
$ curl -s http://127.0.0.1:6660/api/state | jq '.findings[] | {severity, title, target}'
$ curl -s -X POST -H 'X-Paraclet: analyze' http://127.0.0.1:6660/api/analyze
```

## A password

On a shared machine, any local user can reach the web UI. Give it a
password and it asks for it on a login page first:

```console
$ export PARACLET_WEB_PASSWORD='...'      # with [web] password_env = "PARACLET_WEB_PASSWORD"
$ paraclet -e engagement.md
$ paraclet -p '...' -e engagement.md      # the same, but the password shows in ps and in your history
```

`paraclet webview-only` takes the same `-p`. Without the right password,
pages lead to the login page and the API answers `401`; the login page, its
script, the stylesheet and the fonts are all that stays public. A wrong
password waits a second before the answer. The right one gives a session
cookie (32 random bytes, `HttpOnly`, `SameSite=Strict`); sessions live in
memory, so a restart asks again. Only a SHA-256 of the password is kept,
compared in constant time, and a login form sent from another site is
refused.

## Security

It listens on `127.0.0.1` by default and shows your terminals **in clear
text**: don't expose it.

- The `Host` header must name this machine (`127.0.0.1`, `localhost`,
  `[::1]` or `[web] bind`, right port): DNS rebinding gets a `421`.
- The `X-Paraclet` header can't be sent by another site without a CORS
  preflight, never granted (CSRF). No `POST` reaches tmux.
- Strict CSP (`default-src 'none'`, everything from Paraclet itself),
  `X-Frame-Options: DENY`, `nosniff`, `no-referrer`.
- All data, terminal output included, is inserted as text, never as HTML.
- One connection at a time; a slow one is cut after 3 s (request) or 5 s
  (response).

If none of the 20 ports tried is free, Paraclet carries on without the UI;
pick another with `--port` or `[web] port`.
