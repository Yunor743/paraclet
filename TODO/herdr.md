# herdr: Paraclet as one more agent in the sidebar

[herdr](https://github.com/ogulcancelik/herdr) is a terminal workspace for
coding agents. Its sidebar shows, for each agent it runs, whether it is
working, blocked or done, so one person can follow several agents at a
glance.

## The idea

Show Paraclet there as one more agent, with a state that means something
for a pentest:

- **watching**: attached, nothing to say;
- **analysing**: a model call is running for a pane;
- **new finding**: a finding appeared since the human last looked, with its
  severity;
- **needs you**: a question from the brain, a scope review to accept, the
  model down.

The point is visibility: the human already looks at herdr's sidebar, and a
red "new finding: high" there is worth more than a line scrolling by on
Paraclet's standard output.

## How it could work

1. **Read herdr's socket API first.** If herdr lets an agent report its own
   state over a socket, Paraclet pushes its state there each time it
   changes (the same moments the web UI is republished). That is far more
   reliable than letting herdr guess from the screen.
2. **Fallback: screen detection.** If herdr only reads what an agent prints,
   Paraclet's standard output can carry a stable status line that herdr's
   detection recognises. Less precise, but no API needed.
3. **Off by default**, in a `[herdr]` section: the socket path, which states
   to report.

## Things to check

- When Paraclet itself runs inside herdr, it must still watch the tmux
  session it was started for, and never its own pane (invariant: the own
  pane never watched). herdr may run its agents in panes of its own: check
  how they show up in tmux, and that Paraclet's pane detection still finds
  the human's panes.
- What herdr does with the text an agent reports: if it shows it, it goes
  through the same redaction as everything else.

## What it must never do

- Read or act on anything through herdr: Paraclet only reports its state.
- Send herdr more than a state and a short label (no advice text, no pane
  content).

## Steps

1. Read herdr's sources for its socket or status protocol.
2. A small reporter in Paraclet, called where the web state is published.
3. A fake herdr socket in the end-to-end scenario.

## Open questions

- Does herdr have a notion of "blocked on the human"? It would fit the
  brain's questions and the scope review.
