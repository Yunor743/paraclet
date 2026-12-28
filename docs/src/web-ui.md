# Web UI

`paraclet attach` serves a local UI at **`http://127.0.0.1:6660`**. If the
port is taken (by a second Paraclet, say), it uses the next free one; the
startup line gives the address.

## Layout

- **Right column**: status, the **feed** (one line per analysis, scope
  warnings in red), **I suggest** (the latest next steps), the **audit
  phase** as the model sees it, and **analyze now**.
- **Views**:
  - **Findings**: filter by severity and status; details, verdict and notes.
  - **Analyses**: every model call, newest first, the running one live.
  - **Brain**: notes, findings and runs as an Obsidian-like graph. Scroll to
    zoom, drag to pan or move a node, click to read. `/#brain:hosts/10.10.11.42`
    opens on a node. See [Brain and introspection](brain.md).
  - **Introspection**: the brain's state, **think now**, and every learning
    and introspection.
  - **Terminals**: each pane, its running command, its last commands with
    exit code and output, and the detection mode (`osc133` or `regex`).
  - **Timeline**: where your focus went, and for how long.
  - **Engagement**: the engagement file as Paraclet reads it.
- **Status bar**: sessions, the pane you are on, counts, model status.

Each view has an address (`/#findings`, `/#brain`...); `a` asks for an
analysis. Everything is built in, so it works offline.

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

Severities go from **hypothesis** (a lead the model imagined) to info, low,
medium, high and critical. Set one from a finding's details and the model
leaves it alone.

## API

| Method and path | Answer |
|---|---|
| `GET /api/state` | JSON snapshot: sessions, watched pane, findings, analyses, feed, terminals, timeline, engagement, runs, brain state, thoughts. |
| `GET /api/state?since=N` | `{"rev": N, "unchanged": true}` when nothing changed since revision `N`. |
| `GET /api/brain` | The brain's notes, links resolved; `?since=N` works the same way. |
| `POST /api/analyze` | Asks for an analysis. Requires `X-Paraclet: analyze`. Answers `202`. |
| `POST /api/think` | Asks for an introspection as soon as the model is free. |
| `POST /api/findings/ID/verdict` | Body `{"verdict": "true_positive" \| "false_positive" \| "", "comment": "..."}`. |
| `POST /api/findings/ID/notes` | Body `{"text": "markdown"}`. |
| `POST /api/findings/ID/severity` | Body `{"severity": "hypothesis" \| "info" \| ... \| "critical"}`. |

Every `POST` requires an `X-Paraclet` header.

```console
$ curl -s http://127.0.0.1:6660/api/state | jq '.findings[] | {severity, title, target}'
$ curl -s -X POST -H 'X-Paraclet: analyze' http://127.0.0.1:6660/api/analyze
```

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
