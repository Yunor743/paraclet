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
        │                             ┌─────────────┐ │ triggers,    │   │
        │        curl ◄───────────────┤ analyses    │◄┤ context,     │   │
        │        (OpenAI API)         │             ├►│ brain        │   │
        │                             └─────────────┘ │              │   │
        │                             ┌─────────────┐ │              │   │
        │        curl ◄───────────────┤ background  │◄┤              │   │
        │                             │ (brain)     ├►│              │   │
        │                             └─────────────┘ └──┬────────┬──┘   │
        │                                                │stdout  │JSON  │
        │                                                ▼        ▼      │
        │                                          advice    ┌────────┐  │
        │                                                    │  web   │◄─┼── browser
        │                                                    └────────┘  │  127.0.0.1:6660
                      └──────────────────────────────────────────────────┘
```

Five tasks run on their own threads: the **collector** (tmux control
clients), the **analysis worker** (one model call at a time), the
**background worker** (the brain's learning and introspection, so analyses
never wait behind them), the **intel worker** (vulnerability lookups on
securitycontext.com, see [Skills](skills.md)) and the **web server**. The **main loop** gets their
events through channels, holds the state and makes every decision; the web
server only reads the JSON snapshot it prepares.

## Watching tmux

Each watched session gets a **control client**:

```console
tmux -u -C attach-session -t '$0' -f ignore-size
```

`-C` makes tmux send text notifications (`%output %3 ...`, `%window-add @2`,
`%sessions-changed`...) instead of a screen; `ignore-size` keeps your windows
from being resized. Nothing is ever written to its standard input. Output is
decoded (`\015\012` is `\r\n`); a client that stops is restarted after a
growing delay (0.5 s up to 30 s); sessions are reread on every
`%sessions-changed` and every 15 s.

Metadata comes from **read** commands only: `list-sessions`, `list-panes
-a`, `list-clients`, `capture-pane -p`. Paraclet's own pane (`$TMUX_PANE`) is
never watched; while you read advice there, the analyzed pane stays the one
you were on.

## Rebuilding the text

A **small terminal emulator** that knows the pane width replays the raw
output: lines wrap as on screen, `\r` returns to the start of the row,
erasing and cursor moves (`CSI K`, `C`, `D`, `A`, `B`, `G`, `P`, `@`, `X`)
apply, progress bars collapse. Finished lines are archived (5,000 per pane),
except what the alternate screen (vim, htop) draws. At startup,
`capture-pane` (2,000 lines) seeds the archive.

Every pane is watched all the time, the one you look at or not: tmux pushes
what each pane prints as it prints it, so text that scrolls away fast, or
runs in a window you are not on, is not lost.

**Full-screen programs** (vim, less, man...) draw on the alternate screen,
which leaves nothing in the scrollback. While a pane is on it and runs one
of `[state] screen_programs`, Paraclet captures its screen every
`screen_capture_secs`, keeps it when it changed, and writes the last one to
the run's journal when the program exits: a file you opened in vim and
closed again is still known.

## Finding the commands

With [OSC 133 marks](shell.md), a command runs from the `C` mark to the `D`
mark carrying its exit code; its text comes from `cmdline_url` or what was
typed after `B`. Without marks, a line matching the prompt regex opens a
command (`cmd` group) that ends at the next prompt, with no exit code. Each
command keeps the start and end of its output (200 lines).

## Following your focus

`list-clients` gives each attached client and its active pane. Control
clients are left out; among human clients the most recently active wins. It
is read on every window or pane change and every 2 s. Where you stayed feeds
the context and the Timeline view.

## Deciding when to speak

The trigger engine is pure logic, tested with a simulated clock. By priority:
**manual** (web UI), **notable** (a pattern in any pane),
**command_finished** (then `idle_secs` without output), **screen_settled**
(a nested shell's screen changed then stayed still, with `[nested]` on),
**focus_changed** (`focus_stable_secs` on a pane not analyzed yet), **heartbeat**
(`heartbeat_secs` since the last call, if something happened).

One call at a time, at most one every `min_interval_secs` (manual excepted):
what comes in meanwhile is **merged** ("+2 merged"), and a call whose context
hash didn't change is skipped. Nothing queues up: the next call is built from
the state at the moment it leaves, so it never works on a backlog. Typing
without pause delays `command_finished` (it waits for `idle_secs` of quiet),
not the heartbeat.

## Building the context

| Section | Share of the budget |
|---|---|
| Trigger | (short) |
| 1. Engagement | 18% |
| 2. Terminal the human is watching: screen, running command, recent commands and output; then what the other terminals finished in the last 2 minutes, outputs included | 40% |
| 3. What the human did over the last 15 minutes, and the earlier commands of every terminal | 8% (13% with them) |
| 4. Other terminals: last command and last lines | 14% |
| 5. Previous analyses (not to be repeated) | 12% |
| 6. Known findings, with your verdicts and notes | 8% |
| 7. Earlier runs (only after a tmux restart) | 10% |
| 8. The brain: vault index and the notes about what is on screen | 10% |
| 9. Vulnerability intel: the lookups asked for and their CVEs | 8% |
| 10. Full-screen views: what vim, less... showed, gone from the scrollback | 10% |

The system prompt also carries the [skills](skills.md) for this context:
the ones without triggers, and those whose triggers the context mentions.

Shares are taken among the sections present; unused room goes to the watched
terminal first, then the engagement, analyses, earlier runs, brain and other
terminals. A section too long is cut in the middle (40% from the start, 60%
from the end). Default budget: 6,000 tokens. Everything is
[redacted](security.md) first.

## The answer format

~~~~text
CONTEXT: <one line>
HYPOTHESIS: <what the human is after>
NEXT STEPS:
1. <action>: `<exact command>`
WARNING: <scope, risk, something missed>

```paraclet
{"phase": "enum", "findings": [{"title": "...", "severity": "medium", "target": "10.10.11.42:21", "evidence": "...", "action": "..."}], "lookups": [{"product": "vsftpd", "version": "3.0.3"}]}
```
~~~~

The ```` ```paraclet ```` block is not printed: it feeds the findings and the
audit phase. Findings are deduplicated by title and target (case
insensitive) and keep their highest severity and latest evidence. Severities
run from `hypothesis` (a lead imagined by introspection) through `info`,
`low`, `medium`, `high`, `critical`. Each finding carries your verdict (true
or false positive, with a comment) and notes: a false positive is never
reported again, and a severity you set is locked against the model.
Introspection may close a finding awaiting review, with a proof, tagged
`autoclose by AI`; overruled, it becomes `AI Misclassification` and the
model no longer touches it ([Brain](brain.md#findings-closed-by-the-ai)).

## Talking to the model

The workers run `curl -q --config -` and pass the request (URL, headers,
key, body) on standard input, so the key never appears in the process list.
Analyses stream (SSE) and print line by line. 429, 5xx and network errors are
retried (exponential backoff, `Retry-After` respected) unless part of the
answer already arrived. Why curl: Blood's TLS stack is unaudited by its
authors' own account; curl is battle-tested.

Learning and introspection run with tools: the request carries their
`tools`, the model answers with `tool_calls`, the background worker runs
them and sends the results back as `tool` messages, until the model
answers or its `max_steps` rounds are spent (the last round asks for an
answer with `tool_choice: "none"`). The worker has no access to the main
loop's state, so each job carries its toolbox: the config, the findings,
the skills, the words never to send out and the secrets already masked.
Each call comes back to the main loop as one line, kept with the thought.

The tools that change something (a note, a finding, a question to you) do
not write from the worker: each one sends its change back as a staged line,
and when the pass is done the main loop applies them in order, then the
brain block, with the same checks. A pass that fails applies none of them.
Past `[tools] context_chars` characters of results, the oldest ones are
replaced with a short line, so a long pass keeps fitting in the model's
context.

Recording never waits for the model: commands, views and focus changes go to
the run's journal as they happen. `engagement.json` keeps how far the
session was reviewed; a learning that replayed everything since the last
one moves it, and the catch-up rereads the journals past it, oldest first,
when the model answers again (see [Brain](brain.md#the-catch-up)). A model
call that fails moves nothing forward.
