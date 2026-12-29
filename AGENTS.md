# AGENTS.md

Guidelines for agents (and humans) who change Paraclet.

## The project

Paraclet watches a tmux session **read-only**, finds the commands, follows
the human's focus, asks an OpenAI-compatible model at the right moment, and
publishes advice and findings on its standard output and in a local web UI
(127.0.0.1:6660). Written in **Blood 0.0.25** (pre-alpha). The user
documentation lives in `docs/src/` (mdBook, published on GitHub Pages);
`docs/src/how-it-works.md` describes the architecture.

## Invariants you must never break

1. **Read-only.** No tmux command that changes state: no `send-keys`,
   `pipe-pane`, `kill-*`, `select-*`, `resize-*`, `set-*`. Every query goes
   through `Tmux.query`, which enforces the `READ_ONLY_COMMANDS` allowlist
   (`src/tmux/tmux.blood`). The only exception is the control client
   (`Tmux.control_command`, `attach-session -f ignore-size`). Never widen the
   allowlist to a command that writes. Nothing is ever written to a control
   client's input. One exception, off by default: the suggester (see 16).
2. **Redact before sending.** Any data coming from the terminals, the
   engagement file or paths goes through `Redactor.redact` before entering
   the context, then `mask_known` runs on the whole message.
3. **API key.** Never in the config file (`api_key` is refused), never on a
   process command line (curl reads it from stdin), never in a journal, a log
   or the web snapshot.
4. **Web UI.** No `innerHTML` with data (it comes from the audited targets),
   no outside resources (CSP `default-src 'none'`), `Host` header check,
   `X-Paraclet` header on every POST. The server reads snapshots and queues
   actions (analyze, verdict, note, severity, think, answer, scope review,
   note archived or restored) for the main loop; none of them reaches tmux. With a password (`-p`, `[web] password_env`),
   nothing but the login page answers without a session (`login_gate`),
   and only the password's SHA-256 is kept.
5. **What reaches the disk is redacted and private.** The engagement folder
   (`src/app/save.blood`) and the brain's vault (`src/app/brain.blood`) only
   hold redacted text, mode 600, written through a temporary file and a
   rename (or appended, for the journals). The model writes the vault only
   through the checked `brain` block: `paraclet.brain.safe_path` keeps paths
   inside it, nothing is deleted; a wrong note is archived (front matter
   `archived`), and an archived note is never written by the model again
   and never reaches its context.
6. **Background work never starves the analyses**, and its "something new?"
   marks (`learn_mark`, `introspect_mark`) only count knowledge, never a
   counter a thought moves on, or learning and introspection set each other
   off.
7. **Lookups only send the product, its vendor and its version.** The intel
   worker (`src/intel_net.blood`) never sends a host, an address or terminal
   content to securitycontext.com; `paraclet.intel.clean_name` and
   `clean_version` keep what goes out to plain names and versions.
8. **The model never overrides the human.** It closes only findings
   awaiting review, with a proof (`autoclose by AI`); once the human rules
   otherwise (`AI Misclassification`, `Finding.ai_locked`), no analysis,
   lookup or introspection changes that finding.
9. **No Blood TLS.** HTTP goes through curl: Blood's authors say its TLS stack
   is unaudited.
10. **Paraclet's own pane** (`$TMUX_PANE`) is never watched, otherwise its
   advice feeds back into new analyses.
11. **The brain's tools never act on their own.** `src/tools/` never
   writes and never touches tmux or a target. The tools that change
   something (`edit_note`, `append_note`, `archive_note`, `update_finding`,
   `merge_findings`, `ask_human`) only stage the change; the main loop
   applies it after the pass (`App.apply_staged`) with the checks of the
   brain block and of invariant 8 (`Store.ai_update`, `Store.ai_merge`).
   The file tools stay inside the engagement folder and `[tools] roots`
   (no `..`, no symbolic link), every web query or URL goes through
   `guard_query` / `guard_url` first, and `cve_lookup` through
   `parse_lookups`, so an address, a host of the engagement or a blocked
   term never leaves. The live analyses get no tools.
12. **Offline and read-only mean it.** `--offline` (`[llm] offline`) makes
   no model call, no lookup and no web call; `webview-only`
   (`Mode.View`) connects to no tmux, calls nothing, writes nothing, not
   even the folder's lock, and refuses every request that would change
   something (`read_only_refusal`). The e2e scenario checks both.
13. **A failed model call moves nothing forward.** A learning, an
   introspection or a catch-up that failed leaves its interval, its marks
   and the review cursor (`reviewed_ms`) where they were; a scope review
   that failed (or answered nothing readable) stays accepted and runs
   again.
14. **The history stays local, and Paraclet writes it, never the model.**
   `paraclet.save` is a git repository (`src/app/history.blood`): created
   private (`--shared=0600`, no template, `COMMIT_EDITMSG` made mode 600
   first), the runs' journals ignored, committed as Paraclet without the
   user's hooks or signing key. Never a remote, never a push, never a git
   command that talks to a network. `webview-only` never commits.
15. **A change of scope is the human's call.** A small edit of the
   engagement file never starts anything; a change of scope is proposed
   (`[scope] review = "ask"`), and the review only runs once accepted (or
   with `"auto"`, which the human chose). The scope is read in one place,
   `src/scope.blood`; the web UI draws from what it read.
16. **The suggester is the one exception to 1 and 2, and only on the
   human's key.** `[suggester]` is off by default. When on, Paraclet binds
   one key and types into a pane only the rest of a command the human asked
   for, through tmux's own `paste-buffer` on their second press, never a
   line break: nothing runs until they press Enter. Its tmux commands are
   built in `src/tmux/suggester.blood` and nowhere else, the status line
   text is escaped (`#` doubled), and the key is unbound at the end. What it
   sends the model is not redacted (the suggestion may hold a password seen
   on the screen); its suggestions are never written to the engagement
   folder. Nothing else may use these commands.
17. **The opsec level caps, it never overrides.** `opsec` (top of the
   config, `src/opsec.blood`) moves the defaults of what the config does
   not write; under `strict` and `airgap`, a setting or an option that
   loosens past the level is an error at startup with its reason, never a
   value silently replaced. It is read from the config only, never from the
   engagement file. A new setting that sends something out must be added
   to its checks and to `leaves()`.

## Commands

Everything happens inside `nix develop` (Blood toolchain, Clang, tmux, curl,
socat, mdBook, zig).

```console
blood check                    # types and ownership
blood test --all-reaching      # every test
blood lint                     # no warning allowed (justified advice is commented)
blood build -o paraclet
scripts/e2e.sh ./paraclet      # full scenario: isolated tmux, fake model, web UI
nix flake check                # offline package + tests + embedded files up to date
nix build .#release            # archive with the static binary
mdbook serve docs              # documentation
slidev slides/slides.md        # presentation
scripts/build-slides.sh        # slides/dist and slides/paraclet.pdf (committed)
```

Before you call a change done: `blood test --all-reaching`, `blood lint`,
`scripts/e2e.sh` if visible behavior changes, `nix flake check` if the
dependencies, the flake or `web/` change.

## Working rules

- **Language**: English for everything a human reads (messages, output, web
  UI, documentation, comments, commit messages). Write it plainly and
  naturally, and don't use the em dash or en dash.
- **`web/`, `skills/` or `config.example.toml` changed means `scripts/gen-assets.sh`**,
  then commit `src/web/assets.blood` and `src/template.blood` together with
  the source (`paraclet init` writes the embedded example).
- **Blood dependencies changed means** `blood pkg lock` then
  `scripts/update-blood-receipts.sh` (needs the network), otherwise the
  offline Nix build fails.
- **Version**: `package.blood`, `src/main.blood` (`VERSION` and the `version`
  attribute of the command line) and `nix/package.nix` stay in sync. The
  release workflow checks them.
- **Documentation**: every option, config key or visible behavior you add or
  change goes into `docs/src/` (and into `config.example.toml` for a key).
- **Keep everything in step, and check it regularly**: `AGENTS.md`,
  `README.md`, the documentation (`docs/src/`) and the slides
  (`slides/slides.md`) must always match the project as it is. After a
  change, and every few changes anyway, reread them for what it made wrong
  or left out: a command, an option, a feature, a number, an invariant. A
  feature nobody can learn about, or a doc that describes what is gone, is
  a bug.
- **Slides** (`slides/`, Slidev, in the dev shell): the same art direction
  as the web UI and the docs (`docs/src/art-direction.md`), red only for the
  AI stepping in. Fonts and engravings are symbolic links to `web/` and
  `docs/src/`, never copies. After a change in `slides/`, run
  `scripts/build-slides.sh` and commit `slides/dist` and `slides/paraclet.pdf`
  with it.
- **Tests next to the code** (`foo_tests.blood`). Pure logic is tested
  without the system (injected clock in `trigger.blood`, pure functions in
  `context.blood`, `findings.blood`, `brain.blood`, `app/save.blood`,
  `web/server.blood`). `scripts/mock-llm.sh` also answers the learning and
  introspection prompts, so `scripts/e2e.sh` covers the brain end to end.

## Tests that touch the system

- **Never the user's tmux server.** Tests create their own server with `-S`
  in a temporary folder (`std.test.TempDir`) and kill it at the end. Scripts
  use `mktemp -d`.
- **Never an endless input** (`/dev/zero`, `yes`) into a pty or a client: a
  simulated human client reads from a pipe that stays open with no data
  (`sleep ... > fifo`).
- **Never `pkill -f pattern`**: the pattern shows up in the command line of
  the shell running it. Track PIDs and kill them explicitly.
- The Nix sandbox runs in the C locale, with no pty: tmux `-F` formats use the
  printable separator `|=|` (tmux replaces tabs with `_` in the C locale) and
  queries pass `-u`.

## Writing Blood

- `s[a..b]` is a view: use `paraclet.util.sub` for a copy. Slicing through
  the middle of a UTF-8 character is fatal, so work on `std.bytes.Bytes` when
  you handle bytes.
- `$name` interpolates in a string: `$$` for a dollar sign, or `r"..."`.
- Linear resources (`IoChild`, `Fd`, `fork` tasks): consumed on every path,
  errors included (`try`, then handle the result).
- `read_stdout_within` fails with `TimedOut` when the delay runs out.
- Mutable state lives in the main loop; tasks talk through channels and read
  shareable values.
- Offline references: `blood guide <topic>`, `blood show --docs <symbol>`,
  and `share/skill/` in the toolchain.

## Art direction

Soot `#090808`, Bone `#E2D8C4`, Blood `#C81420`, Clot `#600C12`. Jacquard 24
for the name in the web UI (never below 40 px), stretched Playfair capitals
for the documentation titles, IBM Plex Mono for everything else. **Red means one thing only: the AI is stepping in.**
Shadows are drawn with lines, never gradients. Details:
`docs/src/art-direction.md`.
