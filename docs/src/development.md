# Development

## Environment

```console
$ nix develop
paraclet: blood 0.0.25 (store vintage #e480e909)
```

Blood 0.0.25 (from the official archive, `nix/blood.nix`), Clang 19, tmux,
curl, socat, util-linux (`script`), jq, mdBook and zig.

| Command | What it does |
|---|---|
| `blood check` | Types and ownership for the whole package. |
| `blood test --all-reaching` | Every test (about 100, some with real tmux and curl). |
| `blood lint` | Blood's lints. |
| `blood build -o paraclet` | Optimized binary. |
| `scripts/e2e.sh ./paraclet` | End-to-end scenario (below). |
| `scripts/gen-assets.sh` | Embeds `web/` and `config.example.toml` into the binary. |
| `mdbook serve docs` | This documentation, locally. |
| `nix build` | Full package, tests included, offline. |
| `nix build .#release` | Release archive (static binary). |
| `nix flake check` | Package, tests and up-to-date embedded files. |

## Layout

```text
src/
  main.blood            command line (attach, state, prompt, check, catchup,
                        webview-only, init)
  check.blood           diagnostics
  config.blood          TOML config
  opsec.blood           the opsec level: defaults, cap, what leaves
  util.blood            substrings, JSON, hashes
  tmux/protocol.blood   control mode protocol
  tmux/tmux.blood       read commands, allowlist
  tmux/collector.blood  control clients (parallel task)
  tmux/suggester.blood  the suggester's tmux commands, the only ones that
                        write (off by default)
  pane/tracker.blood    small terminal emulator, archive, OSC 133, regex fallback
  pane/meta.blood       pane metadata
  focus.blood           human client, timeline
  trigger.blood         trigger engine (injected clock)
  redact.blood          secret redaction
  context.blood         message sent to the model, budget, hash
  llm/                  prompts, curl client, SSE, retries, worker
  findings.blood        answer format, findings, severities, verdicts, phases
  brain.blood           the vault: notes, links, safe paths, archives, the
                        model's block
  scope.blood           the scope read from the engagement file: in, out,
                        one machine's names, moved addresses, what changed
  skills.blood          skills: parsing, merging, triggers and passes, the
                        system prompt section
  intel.blood           vulnerability lookups: cleaning, API answers, findings
  intel_net.blood       the intel worker (curl GETs, rate limit)
  output.blood          terminal output
  web/server.blood      local HTTP server, routes, security
  web/assets.blood      embedded web/ (generated)
  template.blood        embedded config.example.toml and skills/ (generated)
  app/                  state, main loop, JSON snapshot
  app/save.blood        engagement folder: engagement.json, runs, journals
  app/brain.blood       brain scheduler, learning, introspection, AI closes
  app/intel.blood       lookups: queue, hourly limit, findings, intel.json
  app/staged.blood      what the brain's tools staged, applied after the pass;
                        questions to the human
  app/screens.blood     full-screen views (vim, less) captured
  app/nested.blood      shells nested on the alternate screen ([nested])
  app/catchup.blood     the catch-up, model health, paraclet catchup
  app/scope.blood       a change of scope: weighed, proposed, reviewed, reread
  app/history.blood     the engagement folder's history (local git commits)
  app/suggester.blood   the suggester: a key, a suggestion, a second press
                        types it
  app/view.blood        paraclet webview-only, read only
  tools/                the brain's tools: memory, vault and findings writes,
                        files, web (search, fetch, guards), the tool loop
skills/                 built-in skills (markdown)
web/                    UI: HTML, CSS, JS, fonts, engraving
tests/fixtures/         real tmux -C transcript, real SSE stream
scripts/                e2e, fake model, generation, Blood receipts
nix/                    Blood toolchain, package, release
docs/                   this documentation (mdBook)
slides/                 the presentation (Slidev)
```

Tests sit next to the code (`*_tests.blood`, the vault in
`brain_tests.blood`). System tests use an isolated tmux server (socket in a
temporary folder), local sockets and a fake HTTP server.

## End-to-end scenario

`scripts/e2e.sh` runs a real isolated tmux server, a simulated human
(`script` on a pty), the fake model (`scripts/mock-llm.sh`, which also
answers the brain's prompts) and Paraclet. It covers `check`, streamed
analyses and findings, `/api/state`, DNS rebinding and CSRF protections, the
manual analysis, secrets kept out of the journal and the engagement folder,
`SIGTERM`, resuming, verdicts and notes, the brain (vault, hypotheses, think
now), the brain's tools (session search, vault edits, finding updates and
merges, a question answered, CVE lookups, web calls at targets refused),
full-screen views, a tmux nested in a pane, an `--offline` session and its
catch-up (by `paraclet catchup`, then on its own), `webview-only` (nothing
written, every change refused), a tmux restart (new run, recap), `state` and
`prompt`. It also checks that every script the web UI serves parses. Processes are
tracked by PID; `KEEP=1` keeps the work folder.

```console
$ blood build -o paraclet && scripts/e2e.sh ./paraclet
$ scripts/mock-llm.sh 18080 &       # try the UI without a real model
$ paraclet -c <(printf '[llm]\nbase_url = "http://127.0.0.1:18080/v1"\nmodel = "mock"\n')
```

## The web UI

Blood has no `include_bytes`: `scripts/gen-assets.sh` turns `web/` into
base64 constants (`src/web/assets.blood`), and `config.example.toml` and
`skills/` into `src/template.blood`. The Engagement tab's map lives in
`web/mission.js`, beside `web/app.js`. **Rerun it after changing them**; `nix flake check`
and CI fail on a stale file. The JavaScript never inserts data with
`innerHTML`: terminal output comes from the audited targets.

## Blood dependencies and the offline build

`regex` and `toml` are pinned in `package.lock` (commit and blake3 hash). The
Nix build has no network: it rebuilds the package cache from the Blood
sources (the `blood-src` flake input) and adds the **provenance receipts** in
`nix/blood-receipts/`. After `blood pkg add` or `update`:

```console
$ blood pkg lock
$ scripts/update-blood-receipts.sh   # needs the network
```

Another Blood version: `nix/blood.nix` (version, archive hash), the
`blood-src` input, `blood pkg update`, then the receipts.

## Release

`nix build .#release` builds `paraclet-<version>-x86_64-linux.tar.gz` and its
`.sha256`, with a **static** musl binary (Blood compiles through `zig cc
-target x86_64-linux-musl` and a small adapter; the build fails if the binary
isn't static). Every push to `main` runs the release workflow: it reads the
version in `package.blood`, checks it is the same in `src/main.blood`
(`VERSION` and the command line's `version`) and `nix/package.nix`, builds,
sets the tag `vX.Y.Z` on that commit (moving it if it exists) and attaches
both files to its GitHub release, created the first time. Nobody tags by
hand: to release a new version, change it in those files and push. A
`vX.Y.Z` tag pushed by hand runs it too.

## Continuous integration and the docs site

- `ci.yml`: `nix flake check`, then the end-to-end scenario.
- `pages.yml`: builds and publishes these docs on pushes to `main`.
- `release.yml`: release archive and tag on every push to `main`.

GitHub Pages must be turned on once by hand (**Settings > Pages > Source:
GitHub Actions**); until then `configure-pages` fails and the site answers
404. Then rerun the "Documentation" workflow.

## Writing Blood

- `s[a..b]` on a `str` is a **view**: copy it (`paraclet.util.sub`) to keep
  it. Slicing inside a UTF-8 character is fatal: handle bytes as
  `std.bytes.Bytes`.
- `$name` interpolates in strings: `$$` for a dollar, or `r"..."`.
- Resources (`IoChild`, `Fd`, tasks, file locks) are **linear**: every exit
  path must consume them.
- `read_stdout_within` reports a timeout as a `TimedOut` error, not 0.
- A task (`fork`) captures only shareable values; mutable state stays in the
  main loop and travels through channels.
- A `priv` method is private to its file, a `priv` function to its namespace.
- References: `blood guide <topic>` (offline) and `share/skill/` in the
  toolchain.

## The presentation

`slides/` holds a presentation of Paraclet made with
[Slidev](https://sli.dev), in the dev shell:

```console
$ slidev slides/slides.md                    # present, with live reload
$ scripts/build-slides.sh                     # slides/dist and slides/paraclet.pdf
```

`slides/dist` (a static site with relative paths, it opens from any folder
behind a web server) and `slides/paraclet.pdf` are committed: run
`scripts/build-slides.sh` again after any change in `slides/`. The PDF is
made of screenshots at twice the resolution, so its text is not
selectable.

It follows the [art direction](art-direction.md): its own theme in
`slides/styles/` and `slides/layouts/` (cover, section, one symbol per
image, two columns, end), the project's fonts and engravings linked from
`web/` and `docs/src/`, and a code theme with no red. Keep it in step with
the project, like this documentation.
