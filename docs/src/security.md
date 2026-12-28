# Security and privacy

Paraclet watches pentest terminals: they hold credentials, hashes and client
data. It is built to **change nothing** and to **send the model only what it
needs, with secrets masked**.

## Read-only, enforced by the code

Paraclet **never** sends keys or commands that change the state of tmux: no
`send-keys`, no `pipe-pane`, no `kill-*`, no `select-*`, no `resize-*`.

- Every tmux command goes through an **allowlist** checked before it runs:
  `list-sessions`, `list-windows`, `list-panes`, `list-clients`,
  `capture-pane`, `display-message`, `show-options`, `show-window-options`.
  `capture-pane` and `display-message` are only accepted with `-p` (output
  to stdout, nothing written into tmux). An argument ending in `;` (which
  would chain a second command), the `-I` option of `display-message` (which
  writes into a pane) and `#(...)` in a format (which runs a shell) are
  refused.
- Control clients attach with `ignore-size`: they never resize your windows.
  Nothing is written to their input.
- The web UI has a single action: asking for an analysis. It cannot run
  anything.

The model suggests commands; you decide whether to type them.

Its answer is filtered before it reaches your terminal: control characters
(escape sequences) are removed. A booby-trapped target output that pushes the
model into printing, say, an OSC 52 sequence (writing to your clipboard)
cannot drive your terminal.

## What is sent to the model

On each call, and only then: the system prompt, and a message with the
engagement, the visible screen of the watched pane, its recent commands and
their output, your recent path, a few lines from the other panes, the
previous analyses and the known findings (details in
[How it works](how-it-works.md#building-the-context)).

- `paraclet prompt` prints **exactly** that message, without sending it.
- `--dry-run` prints it on every trigger, without sending anything.
- `--journal` keeps a (redacted) copy of it next to each answer.

With a local model (Ollama, llama.cpp, vLLM), nothing leaves your machine.

## Secret redaction

Before sending, every part of the message goes through a set of patterns.
Each distinct value becomes a **stable** placeholder for the whole session:
`<SECRET_1>`, `<SECRET_2>`... The model can still reason ("the same password
is reused on SSH") without ever seeing the value, and it is asked to reuse
the placeholders as they are in its commands.

Built-in patterns:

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

You can add your own (client name, internal domain names):

```toml
[[redact.patterns]]
name = "client"
regex = '(?i)\bacme[-_ ]?corp\b'
```

A last pass masks, anywhere in the message, any value already recognized
elsewhere: a password seen in a command is also masked in an output where no
pattern would have caught it. When a whole PEM key is masked, each of its
lines is remembered too, so a piece of it still on screen is masked as well.
Session, window and command names are redacted too, since a client name often
shows up there.

`--no-redact` turns all of this off (for a CTF with nothing at stake);
Paraclet says so at startup.

Redaction is a **best effort**, not a guarantee: a secret with no recognizable
context (a bare `admin:Winter2024`, a key in a format the patterns don't
know) can get through. For a sensitive engagement, prefer a local model and
check with `paraclet prompt`. See also [Known limitations](limitations.md).

## The API key

- Never in the config file: `api_key = ...` is refused at startup. Only the
  **name** of the environment variable goes there (`api_key_env`).
- Never on a process command line: curl gets its configuration (URL,
  headers, body) on its standard input, and `-q` keeps it from reading your
  `~/.curlrc`.
- Never in the journals or the web UI.

## The web UI

It listens on `127.0.0.1` and shows your terminals **in clear text**. Its
protections (a `Host` header check against DNS rebinding, a required header
against CSRF, a strict CSP, data inserted as text) are detailed in
[Web UI](web-ui.md#security). On a shared machine, any local user can reach
`127.0.0.1:6660`: turn it off (`--no-web`) if that is a problem.

## The journal

`--journal` writes, for each analysis, the **redacted** context that was sent
and the answer; for each finding, its details. Secrets are not in it in
clear text, but the journal holds audit data: keep it with the rest of your
engagement files.

## The engagement folder

`paraclet.save/` (see [Stopping and resuming](getting-started.md#stopping-and-resuming))
holds the findings, the analyses and the commands typed. Commands and their
output go through the same redaction as the context sent to the model before
they are written, so a secret typed in a terminal ends up there as
`<SECRET_1>`. Its files are readable by you only (mode 600); `engagement.json`
and `run.json` are written through a temporary file and a rename, and the
journals only grow, so a crash never leaves them half written. It still
holds audit data: don't commit it.

## Dependencies

- **tmux** and **curl**: well-proven system tools.
- **Blood** 0.0.25: a pre-alpha language. Paraclet uses neither its
  cryptography nor its TLS (unaudited according to its authors). The `regex`
  and `toml` packages are pinned by hash (`package.lock`) and checked again
  at build time.
