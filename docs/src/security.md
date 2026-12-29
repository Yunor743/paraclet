# Security and privacy

Pentest terminals hold credentials, hashes and client data. Paraclet
**changes nothing** and **sends the model only what it needs, secrets
masked**. The [suggester](suggester.md), off by default, is the one
exception to both: see [below](#the-suggester).

How much may leave depends on the engagement: one line at the top of the
config, `opsec = "strict"` (or `permissive`, `standard`, `airgap`), sets the
settings below and refuses at startup any that would loosen past it. See
[OPSEC levels](opsec.md); the startup banner says what leaves the machine.

## Read-only, enforced by the code

Paraclet never sends tmux anything that changes its state (`send-keys`,
`pipe-pane`, `kill-*`, `select-*`, `resize-*`...).

- Every tmux command is checked against an **allowlist**: `list-sessions`,
  `list-windows`, `list-panes`, `list-clients`, `capture-pane`,
  `display-message`, `show-options`, `show-window-options`. `capture-pane`
  and `display-message` need `-p`. Refused: an argument ending in `;` (a
  chained command), `display-message -I` (writes into a pane), `#(...)` in a
  format (runs a shell).
- Control clients attach with `ignore-size` and nothing is written to them.
- The web UI's actions (analyze, think, verdicts, notes, severity) never
  reach tmux.

The model suggests; you decide what to type. Its answer is stripped of
control characters, so a booby-trapped output that makes it print, say, an
OSC 52 sequence (clipboard write) cannot drive your terminal.

## The suggester

`[suggester]` is **off by default**. Once you turn it on, Paraclet binds one
key in your tmux and types into a pane, on your key only:

- It types the rest of the command you asked for, through tmux's own
  `paste-buffer`, on your second press. Never a line break: nothing runs
  until you press Enter.
- Its tmux commands (`bind-key`, `set-buffer`, `set-option`,
  `display-message -c`) are built in one file and nowhere else; the
  allowlist above still guards everything else. The status line text is
  escaped, so a suggestion can never run a format or a shell command.
- A key you already bound is left alone. The key is unbound at the end.
- What it sends the model is **not redacted**: the last lines of the pane
  go as they are, so a suggestion can hold the password it saw. Use a
  local model for it (`[suggester] model`) when that matters.
- Suggestions are never written to the engagement folder or a journal.

## What is sent to the model

Only on a call: the system prompt, then the engagement, the watched pane's
screen, recent commands and output, what the other terminals ran in the last
two minutes with its output, your recent path, the earlier commands of
every terminal (one line each), a few lines from other panes, what
full-screen programs (vim, less) last showed, previous analyses, findings with your verdicts and notes, and the
brain's notes and the answers to vulnerability lookups
([details](how-it-works.md#building-the-context)).

- `paraclet prompt` prints **exactly** that message, without sending it.
- `--dry-run` prints it on every trigger, sending nothing.
- `--journal` keeps a redacted copy next to each answer.
- `paraclet webview-only` only reads the folder and serves the web UI on
  your machine: no model, no lookup, nothing written.
- `--offline` (or `[llm] offline`) sends nothing at all: no model call, no
  lookup, no web tool, even when a network shows up. Everything is recorded,
  and `paraclet catchup` reviews it once you are allowed to send it.

With a local model (Ollama, llama.cpp, vLLM), nothing leaves your machine.

A file you open in vim or less is captured while it is on screen, and goes
through redaction like the rest. Turn it off with `[state] screen_capture =
false`, or keep it from the model with `[context] screen_views = 0`.

## Secret redaction

Each distinct secret becomes a placeholder **stable** for the session
(`<SECRET_1>`, `<SECRET_2>`...): the model can still see that a password is
reused, never its value.

| Pattern | Masked example |
|---|---|
| PEM private keys, even cut off by the screen | `-----BEGIN OPENSSH PRIVATE KEY----- ...` |
| AWS keys | `AKIA...`, `aws_secret_access_key = ...` |
| GitHub tokens, `sk-...`, Slack `xox...` | `ghp_...`, `github_pat_...` |
| JWT | `eyJ....eyJ.....` |
| `Authorization: Bearer` / `Basic` | `Bearer abcdef...` |
| NetNTLMv1/v2, LM:NT pairs | `bob::CORP:...`, `aad3...:31d6...` |
| Pass-the-hash | `-H 31d6...`, `-hashes :31d6...` |
| Unix hashes | `$6$salt$...` |
| Credentials in a URL | `ftp://user:password@host` |
| impacket targets | `corp.local/admin:Secret123@10.0.0.5` |
| nxc / crackmapexec output | `CORP\admin:Winter2024!` |
| smbclient | `-U alice%Passw0rd` |
| Password options | `--password x`, `-p 'x'` (with a user, never a port list) |
| Assignments | `PASS=...`, `DB_PASSWORD="..."`, `api_key: ...`, `token=...` |

Add your own (client name, internal domains):

```toml
[[redact.patterns]]
name = "client"
regex = '(?i)\bacme[-_ ]?corp\b'
```

A last pass masks any value already recognized wherever it appears, and
remembers each line of a masked PEM key. Session, window and command names
are redacted too. `--no-redact` turns it all off (CTF only); Paraclet says so
at startup.

It is a **best effort**: a secret with no recognizable context (a bare
`admin:Winter2024`, an unknown key format) can get through. For a sensitive
engagement, use a local model and check with `paraclet prompt`
([limitations](limitations.md)).

## The API key

- Never in the config file: `api_key = ...` is refused; only the variable's
  **name** goes there (`api_key_env`).
- Never on a command line: curl reads URL, headers and body on its standard
  input, and `-q` ignores your `~/.curlrc`.
- Never in the journals or the web UI.

## The web UI

It listens on `127.0.0.1` and shows your terminals **in clear text**; its
protections are in [Web UI](web-ui.md#security). On a shared machine any
local user can reach it: give it a password ([`[web] password_env`](web-ui.md#a-password),
or `-p`), or `--no-web`.

## The journal and the engagement folder

`--journal` and `paraclet.save/` ([Stopping and resuming](getting-started.md#stopping-and-resuming))
hold redacted data only: commands and outputs are redacted before they are
written. Files are mode 600; `engagement.json` and `run.json` are replaced
through a temporary file and a rename, and the journals only grow, so a
crash never leaves them half written. It is still audit data: don't commit
it to a repository of yours.

## The engagement folder's history

`paraclet.save` is a **local** git repository of its own (`[save] git`,
on by default), so every state of the findings and of the vault can be read
back (`git -C paraclet.save log -p`) and restored by hand (stop Paraclet,
`git checkout <commit> -- brain engagement.json`, start it again).

- **Paraclet commits, never the model**, as `Paraclet <paraclet@localhost>`,
  without your hooks or your signing key: when something new is known (a
  finding, a verdict, a note, an answer, the scope), at most every
  `commit_every_minutes`, and a checkpoint before and after a heavy change
  (a scope review, a full reread), at the start and at the end.
- **Private**: created with `--shared=0600` and no template, so what git
  writes is mode 600 (folders 700), the commit message file included.
- **The runs' journals stay out** (`.gitignore`): they only grow and hold
  the raw session; the history keeps what Paraclet knows.
- **No remote, never pushed.** Paraclet never adds one and never runs a
  command that talks to a network.
- `paraclet webview-only` writes nothing, so it never commits.

What it holds was redacted before it reached the disk, like everything
else. But a history keeps what a later change removes: an archived or
rewritten note is still in the commits before it. If a secret ever slipped
through, delete the folder's `.git` (the history goes, the engagement stays)
or set `git = false`.

## The brain

The vault in `paraclet.save/brain/` ([Brain and introspection](brain.md)) is
written **only by the model**, through a block Paraclet checks: paths stay
inside the vault, markdown only, nothing deleted (a wrong note is archived,
with why, and you restore it). Its text is redacted and
its files are mode 600. Learning and introspection send the engagement, the
findings, your verdicts and notes, earlier recaps and the vault, redacted,
and no terminal content beyond what analyses send (commands and exit codes,
no screens).

## Vulnerability lookups

When the model spots a software version, Paraclet asks securitycontext.com
for its CVEs ([Skills](skills.md)). The request holds **the product, its
vendor and the version, nothing else**: no host, no address, no terminal
content (the end-to-end test checks it). The key, if you set one, goes
through curl's standard input. `--no-intel` keeps every lookup on your side.

## The tools of the brain

Learning and introspection may call tools ([Brain](brain.md#tools)). They
never touch a target or tmux. The ones that change something (a note, a
finding, a question to you) only stage it: Paraclet applies it after the
pass, with the checks of the brain block, and never on a finding you ruled
on or took back from the AI. `cve_lookup` sends a product, its vendor and a
version, like every lookup. The file tools only read
the engagement folder and the folders of `[tools] roots`, refuse `..`, and
never follow a symbolic link; what they read is redacted like the terminals.

The web tools are **off by default**. When you turn them on, every query
and every URL is checked before it leaves: one holding an IP address, a
secret's placeholder, a host or domain of the engagement, a finding's
target or one of `blocked_terms` is refused and never sent (the end-to-end
test checks it), and `webfetch` never reads an address, `localhost` or an
internal domain. A search engine keeps its queries: if the engagement says
nothing may leave, keep `websearch` off or point it at your own SearXNG
([why they are off by default](brain.md#why-they-are-off-by-default)).
Every call is listed under its pass in the Introspection tab and in the
run's journal.

## Findings closed by the AI

During introspection the model may close a finding still awaiting your
review as a false positive, only with a proof, which becomes the verdict
comment, and tagged `autoclose by AI`. It never touches a finding you ruled
on. Rule it otherwise and it becomes `AI Misclassification`: from then on no
analysis, lookup or introspection changes it.

## Dependencies

- **tmux** and **curl**: well-proven system tools.
- **Blood** 0.0.25: pre-alpha. Paraclet uses neither its cryptography nor its
  TLS (unaudited according to its authors). The `regex` and `toml` packages
  are pinned by hash (`package.lock`) and checked at build time.
