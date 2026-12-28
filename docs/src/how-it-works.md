# How it works

## Overview

```text
                      ┌─────────────── paraclet process ─────────────────┐
 tmux server          │                                                  │
 ┌──────────────┐ %output, %window-...┌─────────────┐   events           │
 │ session audit├────────────────────►│ collector   ├──────┐             │
 │ session notes├────────────────────►│ (tmux -C)   │      ▼             │
 └──────┬───────┘                     └─────────────┘ ┌──────────────┐   │
        │  list-panes, list-clients,                  │     main     │   │
        │  capture-pane (read-only) ◄─────────────────┤     loop     │   │
        │                                             │ panes, focus,│   │
        │                                             │ triggers,    │   │
        │                             ┌─────────────┐ │ context      │   │
        │        curl ◄───────────────┤ model calls │◄┤              │   │
        │        (OpenAI API)         │             ├►│              │   │
        │                             └─────────────┘ └──┬────────┬──┘   │
        │                                                │stdout  │JSON  │
        │                                                ▼        ▼      │
        │                                          advice    ┌────────┐  │
        │                                                    │  web   │◄─┼── browser
        │                                                    └────────┘  │  127.0.0.1:6660
                      └──────────────────────────────────────────────────┘
```

Three tasks run in parallel, on operating system threads:

- the **collector** reads the tmux control clients;
- the **LLM worker** runs the model calls, one at a time;
- the **web server** answers the browser.

The **main loop** receives their events through channels, holds the state
and makes every decision. It is the only one that changes the state; the web
server only reads a JSON snapshot the loop prepares for it.

## Watching tmux

For each watched session, the collector starts a **control client**:

```console
tmux -u -C attach-session -t '$0' -f ignore-size
```

- `-C`: control mode. tmux sends text notifications (`%output %3 ...`,
  `%window-add @2`, `%sessions-changed`...) instead of drawing a screen.
- `ignore-size`: this client doesn't count when tmux works out the size of
  the windows, so your display is never resized.
- Nothing is ever written to its standard input. It stays open as long as the
  client lives; closing it detaches the client.

Output arrives escaped (`\015\012` for `\r\n`); the collector decodes it and
passes it on. A client that stops is restarted after a growing delay (0.5 s,
1 s, 2 s... up to 30 s). Sessions are read again on every
`%sessions-changed` and every 15 s, so a new session is watched within a
second.

Metadata comes from one-off **read** commands: `list-sessions`,
`list-panes -a`, `list-clients`, `capture-pane -p`.

The pane Paraclet runs in (`$TMUX_PANE`) is never watched, so its own advice
doesn't come back as output to analyze. When you look at it to read some
advice, the analyzed pane stays the one you were on before.

## Rebuilding the text

The raw output of a pane is full of control sequences: colors, cursor moves,
progress bars redrawn with `\r`, the alternate screen of vim or htop.
Paraclet runs it through a **small terminal emulator** that knows the width
of the pane: long lines wrap as they do on screen, a carriage return goes back
to the start of the current row, and erasing and cursor moves (`CSI K`, `C`,
`D`, `A`, `B`, `G`, `P`, `@`, `X`) are applied. Each finished line is
archived (5,000 per pane). What is drawn on the alternate screen is not
archived.

At startup, the recent history of each pane (`capture-pane`, 2,000 lines)
seeds the archive.

## Finding the commands

With [OSC 133 marks](shell.md), a command runs from the `C` mark to the `D`
mark that carries its exit code; the command text comes from `cmdline_url`
or from what was typed after the `B` mark.

Without marks, a line that matches the prompt regex opens a command (the
`cmd` group), and the command ends at the next prompt, with no exit code.

Each command keeps the start and the end of its output (200 lines, cut in
the middle).

## Following your focus

`list-clients` lists every attached client and its active pane. Control
clients (Paraclet's included) are left out; among the human clients, the most
recently active one wins. It is read on every window or pane change
notification, and every 2 seconds. The timeline of where you stayed (pane,
duration) feeds the context and the Timeline view.

## Deciding when to speak

The trigger engine is pure logic, tested with a simulated clock. In order of
priority:

1. **manual**: a request from the web UI;
2. **notable**: a notable pattern in a line of any pane;
3. **command_finished**: a command ended in the watched pane, then
   `idle_secs` without output;
4. **focus_changed**: `focus_stable_secs` on a pane not analyzed yet;
5. **heartbeat**: `heartbeat_secs` since the last call, if something
   happened.

Only one call at a time, and at most one every `min_interval_secs` (except
for manual requests): whatever comes in meanwhile is **merged** into the next
call ("+2 merged"). If the hash of the context hasn't changed since the last
call, the call is skipped.

## Building the context

The message sent to the model holds, in this order:

| Section | Share of the budget |
|---|---|
| Trigger | (short) |
| 1. Engagement | 18% |
| 2. Terminal the human is watching: visible screen, running command, recent commands and their output | 40% |
| 3. What the human did over the last 15 minutes | 8% |
| 4. Other terminals: last command and last lines | 14% |
| 5. Previous analyses (not to be repeated) | 12% |
| 6. Known findings | 8% |

Whatever a section doesn't use goes to the watched terminal first, then to
the engagement, the previous analyses and the other terminals. A section
that is too long is cut in the middle (40% from the start, 60% from the end).
The default budget is 6,000 tokens (about 24,000 characters).

Every section goes through [redaction](security.md) before being put
together.

## The answer format

The system prompt asks the model for:

~~~~text
CONTEXT: <one line>
HYPOTHESIS: <what the human is after>
NEXT STEPS:
1. <action>: `<exact command>`
WARNING: <scope, risk, something missed>

```paraclet
{"phase": "enum", "findings": [{"title": "...", "severity": "medium", "target": "10.10.11.42:21", "evidence": "...", "action": "..."}]}
```
~~~~

The ```` ```paraclet ```` block is not printed: it feeds the list of findings
and the audit phase. Findings are deduplicated by title and target (case
insensitive); a finding that comes back keeps its highest severity and its
most recent evidence.

## Talking to the model

The LLM worker runs `curl -q --config -` and writes the request (URL,
headers, key, JSON body) to its standard input, so the key never shows up in
the process list. The answer is read as it streams (SSE) and each piece is
handed to the main loop, which prints it line by line. 429, 5xx and network
errors are retried (exponential backoff, `Retry-After` respected), unless
part of the answer has already arrived.

Why curl? Blood's authors say its TLS stack is unaudited and not meant for
production; curl is battle-tested and available everywhere.
