# Getting started

## 1. Pick a model

Any OpenAI-compatible API works (`/v1/chat/completions`). By default
Paraclet expects a **local Ollama server** running `qwen2.5-coder:14b`:

```console
$ ollama pull qwen2.5-coder:14b
```

For another model, `paraclet init` writes a config file with every key
commented out, then set `[llm]`:

```toml
[llm]
base_url = "https://openrouter.ai/api/v1"
api_key_env = "OPENROUTER_API_KEY"   # the NAME of the variable, never the key
model = "anthropic/claude-sonnet-4.5"
```

and `export OPENROUTER_API_KEY=...`. A plain text `api_key = ...` is refused.
An `HTTP 401` ("No cookie auth credentials found" on OpenRouter) means no
key reached the API: `api_key_env` is missing, or the variable isn't exported
where Paraclet starts (a tmux pane opened before the `export` lacks it).
`paraclet check` tells which. All options: [Configuration](configuration.md).

## 2. Write the engagement file

It gives the model the **scope**, your goals and notes (without it, the model
is told to be careful). See [Engagement file](engagement.md).

```console
$ cp engagement.example.md engagement.md && $EDITOR engagement.md
```

## 3. Turn on the shell marks (recommended)

With OSC 133 marks Paraclet knows **each command and its exit code**; without
them it guesses commands from a prompt regex. See [Shell marks](shell.md).

## 4. Start Paraclet

In a tmux pane of its own, next to your work:

```console
$ paraclet -e engagement.md
```

`paraclet` alone means `paraclet attach`: every session of the default tmux
server (`-t audit` for one, repeatable; `-L name` or `-S path` for another
server). Then open `http://127.0.0.1:6660`, or the address on the startup
line if that port was taken. `Ctrl-C` (or `SIGTERM`) detaches cleanly.
Paraclet never watches its own pane (`$TMUX_PANE`).

## Commands

| Command | What it does |
|---|---|
| `paraclet attach` (default) | Watches, advises on standard output, serves the web UI. |
| `paraclet state` | Prints the rebuilt state of every pane, then exits. |
| `paraclet prompt` | Prints the exact message the model would get, without calling it. |
| `paraclet check` | Checks the config, tmux, curl, model access and the web port. |
| `paraclet catchup` | Reviews what was recorded and never reviewed (the model was down or Paraclet offline), without tmux; `--save DIR`, `--from-start`, `--max N`. See [Brain](brain.md#the-catch-up). |
| `paraclet webview-only` | Serves the web UI over a saved engagement, read only: no tmux, no model, no network but the local web server, nothing written, every change refused. `--save DIR`, `--port PORT`. |
| `paraclet init` | Writes `~/.config/paraclet/config.toml` with every key and its default; `--force` overwrites, `-c FILE` writes elsewhere. |

`paraclet --help` lists commands and `attach` options; `paraclet <command>
--help` shows one command.

| Common option | Effect |
|---|---|
| `-c, --config FILE` | Config file (default: `~/.config/paraclet/config.toml`). |
| `-e, --engagement FILE` | Engagement file. |
| `-m, --model MODEL` | Model to ask. |
| `-t, --target SESSION` | Session to watch, by name or `$id` (repeatable). |
| `-L, --socket-name NAME` | tmux server by socket name, like `tmux -L`. |
| `-S, --socket-path PATH` | tmux server by socket path, like `tmux -S`. |
| `--no-redact` | Turns off secret redaction (CTF only). |

| Option of `attach` | Effect |
|---|---|
| `--port PORT` | Port of the web UI. |
| `--no-web` | No web UI. |
| `--dry-run` | Everything but the model call: prints the context instead. |
| `--journal FILE` | JSON Lines journal of analyses and findings. |
| `--save DIR` | Engagement folder (default: `./paraclet.save`), saved as you go and resumed. |
| `--no-save` | Neither save nor resume. |
| `--no-intel` | No vulnerability lookups on securitycontext.com ([Skills](skills.md)). |
| `--offline` | Records only: no model call, no lookup, nothing leaves the machine. The catch-up reviews it later. |
| `-p, --password PASSWORD` | A password for the web UI, asked on a login page. It shows in `ps`: prefer `[web] password_env`. Also on `webview-only`. |
| `--events` | Prints raw tmux notifications on standard error. |

`state` and `prompt` take `--settle SECONDS` (1.5 by default).

## Stopping and resuming

The engagement's memory lives in `paraclet.save/`, in the folder you start
from, written as you go: stop any time, even by a crash, and nothing is lost.

```text
paraclet.save/
├── engagement.json        what is known: findings, phase, scope reviewed
├── brain/                 Paraclet's own notes (a vault)
├── .git/                  its history, committed by Paraclet, never pushed
└── runs/
    ├── 001/                one run per tmux server
    │   ├── run.json        when, which server, recap
    │   └── events.jsonl    commands, analyses, focus, logs
    └── 002/
```

- **Same tmux server** (only Paraclet restarted): the run goes on, panes get
  their commands back.
- **New tmux server** (a reboot, a week later): the next run opens; the
  previous one is summed up and the recap goes with every analysis.

Findings, analyses and the brain ([Brain and introspection](brain.md)) come
back either way.

```console
$ paraclet -e engagement.md
paraclet: paraclet.save: run 2 starts (tmux was restarted), 4 finding(s), 17 analysis(es) so far
```

One folder per engagement (`--save DIR`, or `--no-save`). One Paraclet per
folder at a time, and a folder it can't read is never overwritten. The
folder is also a local git repository: `git -C paraclet.save log -p` shows
how the findings and the notes changed (see
[Security](security.md#the-engagement-folders-history)).

Nothing depends on the model to be recorded: if it is down, misconfigured or
unreachable for a week, or if you ran `--offline` on site, every command and
its output is still in the folder, and the [catch-up](brain.md#the-catch-up)
rereads it once the model answers.

## Reading the output

```text
[14:02:13] paraclet · command_finished · %3 (audit:recon)
CONTEXT: nmap scan finished on 10.10.11.42.
HYPOTHESIS: vsftpd 3.0.3 may accept anonymous login.
NEXT STEPS:
1. Try anonymous login: `ftp anonymous@10.10.11.42`
WARNING: 10.10.12.7 is out of scope.

  + [medium] vsftpd 3.0.3 exposed · 10.10.11.42:21
```

The header gives the time, the **trigger** and the pane; the advice always
has CONTEXT, HYPOTHESIS, NEXT STEPS, WARNING (or just "nothing new"). `+`
marks a **new finding**, `~` a known one that got more serious. Red means the
AI is stepping in (`NO_COLOR=1` turns colors off). Operational messages go to
standard error: `paraclet 2>/dev/null` keeps only the advice.

## When does Paraclet speak?

| Trigger | Condition |
|---|---|
| `command_finished` | A command ends in the watched pane, then 4 s without output. |
| `focus_changed` | You stay 3 s on a pane not analyzed yet. |
| `notable` | A notable pattern in any pane (`[+]`, `password`, `login successful`, `Nmap done`, `flag{`). |
| `heartbeat` | Every 120 s, if something happened. |
| `manual` | "analyze now" (or `a`) in the web UI. |

At most one call every 20 s, one at a time; triggers meanwhile are merged,
and a call is skipped when nothing changed. Tune it in `[trigger]`.

## Look without calling

```console
$ paraclet prompt -e engagement.md      # the exact message, secrets masked
$ paraclet attach --dry-run             # every trigger prints its context
```
