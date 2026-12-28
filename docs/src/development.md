# Development

## Environment

```console
$ nix develop
paraclet: blood 0.0.25 (store vintage #e480e909)
```

The shell brings the Blood 0.0.25 toolchain (packaged from the official
archive, see `nix/blood.nix`), Clang 19, tmux, curl, socat, util-linux
(`script`), jq, mdBook and zig.

| Command | What it does |
|---|---|
| `blood check` | Types and ownership for the whole package. |
| `blood test --all-reaching` | Every test (around 80, some with real tmux and curl). |
| `blood lint` | Blood's lints. |
| `blood build -o paraclet` | Optimized binary. |
| `scripts/e2e.sh ./paraclet` | End-to-end scenario (see below). |
| `scripts/gen-assets.sh` | Embeds `web/` into `src/web/assets.blood`. |
| `mdbook serve docs` | This documentation, locally. |
| `nix build` | Full package, tests included, offline. |
| `nix build .#release` | Release archive (static binary). |
| `nix flake check` | Package, tests and up-to-date embedded files. |

## Layout

```text
src/
  main.blood            command line (attach, state, prompt, check)
  check.blood           diagnostics
  config.blood          TOML config
  util.blood            substrings, JSON, hashes
  tmux/protocol.blood   control mode protocol
  tmux/tmux.blood       read commands, allowlist
  tmux/collector.blood  control clients (parallel task)
  pane/tracker.blood    small terminal emulator, archive, OSC 133, regex fallback
  pane/meta.blood       pane metadata
  focus.blood           human client, timeline
  trigger.blood         trigger engine (injected clock)
  redact.blood          secret redaction
  context.blood         message sent to the model, budget, hash
  llm/                  prompts, curl client, SSE, retries, worker
  findings.blood        answer format, findings, severities, phases
  output.blood          terminal output
  web/server.blood      local HTTP server, routes, security
  web/assets.blood      embedded files (generated)
  app/                  state, main loop, JSON snapshot
web/                    UI: HTML, CSS, JS, fonts, engraving
tests/fixtures/         real tmux -C transcript, real SSE stream
scripts/                e2e, fake model, generation, Blood receipts
nix/                    Blood toolchain, package, release
docs/                   this documentation (mdBook)
```

Tests sit next to the code (`*_tests.blood`). Those that touch the system use
an isolated tmux server (socket in a temporary folder), local sockets and a
fake HTTP server started inside the test.

## End-to-end scenario

`scripts/e2e.sh` starts a real isolated tmux server, a simulated human client
(`script`, on a pty), the fake model (`scripts/mock-llm.sh`, socat) and
Paraclet, then checks: `check`, the streamed analysis and the finding on
standard output, the `/api/state` snapshot, the DNS rebinding and CSRF
protections, the manual analysis, that no secret ends up in the journal, a
clean stop on `SIGTERM`, `state` and `prompt`. Every process is tracked by
its PID and stopped at the end. `KEEP=1` keeps the work folder when
something fails.

```console
$ blood build -o paraclet && scripts/e2e.sh ./paraclet
```

The fake model is also handy to try the UI without a real model:

```console
$ scripts/mock-llm.sh 18080 &
$ paraclet -c <(printf '[llm]\nbase_url = "http://127.0.0.1:18080/v1"\nmodel = "mock"\n')
```

## The web UI

The files in `web/` are built into the binary: Blood has nothing like
`include_bytes`, so `scripts/gen-assets.sh` turns them into base64 constants
in `src/web/assets.blood`. **Run it again after every change in `web/`**;
`nix flake check` and CI fail when the generated file is out of date, and a
test compares each embedded file with its source.

The JavaScript never inserts data with `innerHTML`: terminal output comes
from the audited targets.

## Blood dependencies and the offline build

`package.blood` declares `regex` and `toml`, official Blood packages pinned
in `package.lock` (commit and blake3 hash). The Nix build has no network: it
rebuilds the package cache from the Blood sources at the toolchain tag (the
`blood-src` flake input), then copies in the **provenance receipts** Blood
requires (`nix/blood-receipts/`).

After a `blood pkg add` or `blood pkg update`:

```console
$ blood pkg lock
$ scripts/update-blood-receipts.sh   # needs the network
```

To move to another Blood version: `nix/blood.nix` (version and archive hash),
the `blood-src` flake input, `blood pkg update`, then the receipts.

## Release

`nix build .#release` builds `paraclet-<version>-x86_64-linux.tar.gz` and its
`.sha256`. The binary is **static** (musl): Blood compiles through `zig cc
-target x86_64-linux-musl`, with a small adapter that translates a few Clang
options. The build fails if the binary is not static.

Pushing a `vX.Y.Z` tag starts the release workflow, which attaches the
archive and its hash to the GitHub release. Keep the version in sync in
`package.blood`, `src/main.blood` (`VERSION` and the `version` attribute of
the command line) and `nix/package.nix`; the workflow checks all of them
before building.

## Continuous integration and the docs site

- `.github/workflows/ci.yml`: `nix flake check` (build, tests, embedded
  files), then the end-to-end scenario in the development shell.
- `.github/workflows/pages.yml`: builds this documentation and publishes it
  on GitHub Pages on every push to `main` that touches the docs.
- `.github/workflows/release.yml`: release archive on a `v*` tag.

GitHub Pages has to be turned on once by hand: in the repository settings,
**Settings > Pages > Source: GitHub Actions**. The workflow token can't do it
on its own; until then the `configure-pages` step fails and the site answers
404. After switching it on, run the "Documentation" workflow again (or push).

## Writing Blood

A few traps met while writing Paraclet:

- `s[a..b]` on a `str` is a **view**: to keep it, make a copy
  (`paraclet.util.sub`). Slicing through the middle of a UTF-8 character is a
  fatal error, so work on bytes (`std.bytes.Bytes`) when you handle bytes.
- `$name` interpolates inside strings: write `$$` for a dollar sign, or use
  a raw string `r"..."`.
- Resources (`IoChild`, `Fd`, tasks) are **linear**: every exit path has to
  consume them.
- `read_stdout_within` reports a timeout with a `TimedOut` error, not with 0.
- A task (`fork`) only captures shareable values; mutable state stays in the
  main loop and travels through channels.
- `blood guide <topic>` (offline) and `share/skill/` in the toolchain are the
  best references.
