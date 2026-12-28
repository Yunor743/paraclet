# Known limitations

## Redaction

- A secret with **no recognizable context** gets through: `admin:Winter2024`
  alone on a line, a key in a format the patterns don't know. Add patterns
  (`[[redact.patterns]]`) for whatever you know is sensitive.
- A secret **split in two on screen** (by a program that redraws its line,
  for example) can slip past the patterns, unless it was recognized in one
  piece somewhere else: the last pass then masks every occurrence.
- Values shorter than 4 characters are only masked where a pattern finds
  them, not everywhere.

## Finding commands

- Without [OSC 133 marks](shell.md), commands are guessed from a prompt
  regex: no exit code, and an output line that looks like a prompt fools the
  detection.
- Marks are only seen from the first command run after Paraclet started.
  Until then the pane is in `regex` mode.
- Full screen programs (vim, less, htop) use the alternate screen: what they
  draw is not archived, and only the visible screen (`capture-pane`) is sent
  to the model when that pane is watched.
- Absolute cursor moves (`CSI H` with a row) are not tracked row by row: only
  the column counts. That makes no difference for a shell, but the archived
  text of a program that draws the whole screen can be rough.

## tmux

- tmux 3.2 or newer is required.
- `new-window` without `-d` doesn't always send a window change
  notification; reading `list-clients` again (every 2 s) catches up.
- A window linked to several sessions shows its output on every control
  client; Paraclet only counts it once, for the session that owns the pane.
- When one of Paraclet's control clients is the only client attached, tmux
  picks it for commands run from outside tmux. That is why the `read-only`
  flag is off by default (see [Configuration](configuration.md#tmux)).

## Model

- The advice is only as good as the model. A small local model may not stick
  to the format, or may make up findings; the prompt asks for evidence taken
  from the output, but nothing checks it.
- If the model leaves out the ```` ```paraclet ```` block, the advice is still
  printed but no finding is recorded.

## Platforms

- Binary and Nix package: **x86_64-linux** only, with an x86-64-v3 CPU
  (Haswell, Zen or newer). Blood also ships Linux arm64 and macOS arm64
  toolchains, which are not tested here.
- Blood is **pre-alpha**: there is no compatibility promise between its
  versions. Paraclet pins the 0.0.25 toolchain.
