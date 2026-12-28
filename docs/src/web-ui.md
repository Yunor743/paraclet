# Web UI

As soon as it starts, `paraclet attach` serves a local UI at
**`http://127.0.0.1:6666`**. It shows the same things as the standard
output, laid out for browsing: findings sorted by severity, the history of
analyses, the state of each terminal, and your own path through them.

<figure class="gravure">
  <img src="assets/paraclet.png" alt="Engraving: two hooded figures side by side share one red halo; the second one has a red slit where its face should be">
  <figcaption>The human and their paraclet, under the same halo.</figcaption>
</figure>

## Layout

- **On the right, Paraclet**: its name under the halo, its status
  ("watching", "analysis running"), the **feed** (one line per analysis,
  scope warnings in red), the **I suggest** box with the next steps from the
  latest analysis, the **audit phase** (recon, enum, exploit, post, report)
  as the model sees it, and the **analyze now** button.
- **On the left, five views**:
  - **Findings**: the list, filterable by severity, and the details of the
    selected finding (target, evidence, action, how often it was seen).
  - **Analyses**: every call to the model, newest first, with its trigger;
    the one in progress fills up live.
  - **Terminals**: every watched pane, the running command, the last
    commands with their exit code and an expandable output, and the
    detection mode (`osc133` or `regex`).
  - **Timeline**: where your focus went, pane by pane, with how long you
    stayed.
  - **Engagement**: the engagement file as Paraclet reads it.
- **At the bottom, the status bar**, red like tmux's: watched sessions, the
  pane you are looking at, how many findings and analyses, the model status.

Each view has its own address (`/#findings`, `/#analyses`, `/#terminals`,
`/#timeline`, `/#engagement`). The `a` key asks for an analysis.

The UI asks Paraclet for news every second. It needs no outside resources
(fonts and images are built into the binary), so it works offline.

## Analyze now

The button (or `a`) triggers a **manual** analysis of the watched pane. It
skips the minimum interval and the gate, but waits for a call already in
progress. It **never** runs anything in tmux.

## API

| Method and path | Answer |
|---|---|
| `GET /api/state` | Full JSON snapshot: sessions, watched pane, findings, analyses, feed, terminals, timeline, engagement. |
| `GET /api/state?since=N` | `{"rev": N, "unchanged": true}` when nothing changed since revision `N`. |
| `POST /api/analyze` | Asks for an analysis. Requires the header `X-Paraclet: analyze`. Answers `202`. |

```console
$ curl -s http://127.0.0.1:6666/api/state | jq '.findings[] | {severity, title, target}'
$ curl -s -X POST -H 'X-Paraclet: analyze' http://127.0.0.1:6666/api/analyze
```

## Security

The UI listens on `127.0.0.1` only, by default. It shows your terminals **in
clear text** (they are yours): don't expose it to the network.

- The `Host` header must point to this machine (`127.0.0.1`, `localhost`,
  `[::1]`, or the `[web] bind` address, with the right port). A malicious
  page that makes a domain name resolve to `127.0.0.1` (DNS rebinding) gets
  a `421`.
- `POST /api/analyze` requires a custom header, which another site cannot
  send without a CORS preflight, and that preflight is never granted.
- Strict CSP (`default-src 'none'`; scripts, styles, fonts and images only
  from Paraclet itself), `X-Frame-Options: DENY`, `nosniff`, `no-referrer`.
- All data, including terminal output that comes from the audited targets,
  is inserted as text, never as HTML.
- The server handles one connection at a time: a slow or malformed
  connection is cut after 3 s (request) or 5 s (response), and only holds
  the others back for that long.

If the port is taken, Paraclet says so and carries on without the UI; pick
another one with `--port` or `[web] port`.
