# Known limitations

## Redaction

- A secret with **no recognizable context** gets through (`admin:Winter2024`
  alone, an unknown key format): add `[[redact.patterns]]` for it.
- A secret **split in two on screen** can slip past, unless it was seen whole
  elsewhere.
- Values shorter than 4 characters are only masked where a pattern finds them.

## Finding commands

- Without [OSC 133 marks](shell.md), commands come from a prompt regex: no
  exit code, and an output line that looks like a prompt fools it.
- Marks are only seen from the first command after Paraclet started.
- Full screen programs leave nothing in the scrollback. Editors and pagers
  (`[state] screen_programs`) have their screen captured every few seconds:
  what you scroll past faster than that, or a file opened and closed within
  a capture, is missed. htop and the like are not captured.
- An analysis sees the last 5 commands of the watched pane in full, those
  the other terminals finished in the last 2 minutes in full too (5 at
  most, outputs cut to 3000 characters), and the 20 before them, of every
  terminal, as one line each without output. The
  learning rereads the outputs afterwards (`[brain] replay_chars`).
- Absolute cursor moves only count by column: fine for a shell, rough for a
  full screen program.
- A tmux or a screen nested inside a pane (in a container, over ssh) hides
  its commands: turn on [`[nested]`](shell.md#a-shell-inside-a-tmux-inside-the-pane)
  to read them from its screen, without exit codes.

## tmux

- tmux 3.2 or newer is required.
- `new-window` without `-d` may not notify a window change; `list-clients`,
  read every 2 s, catches up.
- A window linked to several sessions counts once, for the session owning
  the pane.
- A lone Paraclet control client gets picked by tmux for commands run from
  outside tmux, hence `read-only` off by default ([Configuration](configuration.md#tmux)).

## Model

- The advice is only as good as the model: a small one may break the format
  or make up findings, and nothing checks the evidence.
- Without the ```` ```paraclet ```` block, no finding is recorded.

## Brain

- **Hypotheses are guesses**, hence their severity: check them.
- Learning and introspection cost **extra model calls**: `[brain] mode =
  "off"` stops them, `idle` waits for you to be inactive, `scheduled` runs
  anyway, `max_load` holds them back on a busy machine.
- The vault grows with the engagement and is only as good as the model.
- The **catch-up** rereads a long absence in many passes: a week of work
  is hundreds of them, which take time and tokens. A command's output is
  kept up to `[state] command_output_lines` lines, so the catch-up never
  sees the rest of a longer one.
- A **question** to you waits for your answer in the web UI: the passes in
  between go on without it, and at most three wait at once.
- The **scope** is read from plain text, line by line: an address in a
  sentence counts as a target, a domain only on a line that lists targets.
  Two names of one machine stay two targets until you join them with `=`,
  and a new address only replaces the old one with `old -> new`. The
  Engagement file tab shows what was read.
- A **scope review** after a big change, and the reread of the whole
  engagement it may call for, cost model calls like a long catch-up.
- The folder's **history** keeps every state: a note archived or rewritten
  is still in the commits before it.

## OPSEC levels

- A local model is recognized by its address only (`localhost` or a private
  IP in `base_url`): a name is refused under `airgap` even when it is local,
  and what a local box forwards to is out of sight.
- A level caps Paraclet's own traffic, not your tools.

## Suggester

- It only adds at the cursor, and the cursor must be at the end of the
  line: a suggestion that would change what you typed is only shown.
- One suggestion waits at a time, for all your tmux clients.
- Some terminals and window managers keep a key for themselves (Alt+Tab,
  for one): if nothing shows in the status line, pick another `key`.
- A full-screen program (vim, less) gets no suggestion.

## Skills and lookups

- A skill is advice in the prompt: a small model may ignore it.
- A CVE matched on a version is **not a confirmed vulnerability**: banners
  lie and distributions backport fixes. Paraclet says how to confirm, and a
  range-only match is a hypothesis.
- securitycontext.com is a third-party service: its data may lag or miss a
  product under an unusual name (the closest names are shown to the model).
- An AI close rests on the model's reading of the proof: the closes stay in
  sight in the Findings tab until you look at them.

## Platforms

- **x86_64-linux** only, x86-64-v3 CPU (Haswell, Zen or newer). Blood's arm64
  and macOS toolchains are untested here.
- Blood is **pre-alpha**, with no compatibility promise; Paraclet pins 0.0.25.
