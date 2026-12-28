# Getting started

## 1. Pick a model

Paraclet talks to any OpenAI-compatible API (`/v1/chat/completions`). Out of
the box it expects a **local Ollama server** running `qwen2.5-coder:14b`:

```console
$ ollama pull qwen2.5-coder:14b
```

For another server or model, write a config file first:

```console
$ paraclet init
paraclet: wrote /home/you/.config/paraclet/config.toml
```

It lists every key, commented out with its default. Then set the `[llm]`
section, for example:

```toml
[llm]
base_url = "https://openrouter.ai/api/v1"
api_key_env = "OPENROUTER_API_KEY"   # the NAME of the variable, never the key
model = "anthropic/claude-sonnet-4.5"
```

then export the key in your shell: `export OPENROUTER_API_KEY=...`. A key
written in plain text in the file (`api_key = ...`) is refused at startup.

An `HTTP 401` from the API (OpenRouter says "No cookie auth credentials
found") means no key reached it. Either `api_key_env` is missing, or the
variable isn't exported in the shell that starts Paraclet. A tmux pane
opened before your `export` doesn't have it. `paraclet check` shows which
of the two it is.

Every option is described in [Configuration](configuration.md).

## 2. Write the engagement file

This is what gives the model the **scope**, your goals and your notes.
Without it, Paraclet tells you so and the model is asked to be careful.

```console
$ cp engagement.example.md engagement.md
$ $EDITOR engagement.md
```

See [Engagement file](engagement.md).

## 3. Turn on the shell marks (recommended)

With OSC 133 marks, Paraclet knows **exactly** each command and its **exit
code**. Without them, it guesses commands from a prompt regex and has no exit
code. It takes a few lines in `~/.zshrc` or `~/.bashrc`: see
[Shell marks](shell.md).

## 4. Start Paraclet

In a tmux pane or window of its own, next to your work:

```console
$ paraclet -e engagement.md
```

`paraclet` alone is the same as `paraclet attach`. It attaches to every
session on the default tmux server; `-t audit` limits it to one session (you
can repeat it), and `-L name` or `-S path` point it to another server.

Then open `http://127.0.0.1:6660` in your browser, or the address on the
startup line if that port was taken.

Stop Paraclet with `Ctrl-C` (or `SIGTERM`): its control clients detach
cleanly and nothing changes in your sessions.

Paraclet never watches its own pane (`$TMUX_PANE`), so its advice does not
feed back into the next analysis.

## Commands

| Command | What it does |
|---|---|
| `paraclet attach` (default) | Watches, gives advice on standard output, serves the web UI. |
| `paraclet state` | Prints the rebuilt state of every pane, then exits. |
| `paraclet prompt` | Prints the exact message that would be sent to the model for the watched pane, without calling it. |
| `paraclet check` | Checks the config, tmux, curl, model access and the web port. |
| `paraclet init` | Writes `~/.config/paraclet/config.toml` with every key and its default. Never overwrites an existing file unless you add `--force`; `-c FILE` writes somewhere else. |

`paraclet --help` lists the commands and the options of `attach`;
`paraclet <command> --help` shows the options of one command.

Common options:

| Option | Effect |
|---|---|
| `-c, --config FILE` | Config file (default: `~/.config/paraclet/config.toml`). |
| `-e, --engagement FILE` | Engagement file. |
| `-m, --model MODEL` | Model to ask. |
| `-t, --target SESSION` | Session to watch, by name or `$id` (repeatable). |
| `-L, --socket-name NAME` | tmux server by socket name, like `tmux -L`. |
| `-S, --socket-path PATH` | tmux server by socket path, like `tmux -S`. |
| `--no-redact` | Turns off secret redaction (CTF only). |

Options of `attach`:

| Option | Effect |
|---|---|
| `--port PORT` | Port of the web UI. |
| `--no-web` | No web UI. |
| `--dry-run` | Everything except the model call: prints the context that would be sent. |
| `--journal FILE` | JSON Lines journal of analyses and findings. |
| `--save FILE` | Session file (default: `./paraclet.save`): progress is saved there as you go, and resumed if the file already exists. |
| `--no-save` | Neither save the session nor resume one. |
| `--events` | Prints raw tmux notifications on standard error. |

`state` and `prompt` accept `--settle SECONDS` (1.5 by default): how long to
watch before printing.

## Stopping and resuming

Paraclet saves its progress in `paraclet.save`, in the folder you start it
from: findings, analyses, the feed, the audit phase, where your focus went,
and the commands of each pane. It writes the file as you go, so you can stop
it at any time (`Ctrl-C`, closing the pane, even a crash) and lose at most
the last second.

Start it again from the same folder and it **picks the session up**: it
prints the findings it already had, the web UI shows the past analyses, and
the model gets the same history as before, so it doesn't start from a blank
page. Panes that still exist get their command history back.

```console
$ cd ~/htb/lantern
$ paraclet -e engagement.md
paraclet: resuming the session saved in paraclet.save: 4 finding(s), 17 analysis(es), started at 14:02:13
```

One folder per engagement keeps sessions apart. `--save FILE` picks another
file, `--no-save` turns it off. A file Paraclet can't read is never
overwritten: it stops and tells you to move it away.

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

- The header shows the time, the **trigger** and the pane it is about.
- The advice always follows the same outline: CONTEXT, HYPOTHESIS, NEXT
  STEPS, WARNING. When nothing new deserves advice, the model just answers
  "nothing new".
- Lines starting with `+` are **new findings**; lines starting with `~` are
  findings seen again, with how many times.

On a terminal, the header, the findings and WARNING are red: in Paraclet's
art direction, red means one thing only, the AI is stepping in.
`NO_COLOR=1` turns colors off.

Operational messages (watched sessions, errors) go to standard error:
`paraclet 2>/dev/null` keeps only the advice.

## When does Paraclet speak?

| Trigger | Condition |
|---|---|
| `command_finished` | A command ends in the watched pane, then 4 s without output. |
| `focus_changed` | You stay 3 s on a pane that has not been analyzed yet. |
| `notable` | A notable pattern shows up in any pane (`[+]`, `password`, `login successful`, `Nmap done`, `flag{`). |
| `heartbeat` | Every 120 s, if something happened. |
| `manual` | The "analyze now" button (or the `a` key) in the web UI. |

At most one call every 20 s, and only one at a time: triggers that pile up
meanwhile are merged. If nothing changed since the last call, the call is
skipped. All of this can be tuned in the `[trigger]` section of the config.

## Look without calling

```console
$ paraclet prompt -e engagement.md      # the exact message, secrets masked
$ paraclet attach --dry-run             # every trigger prints its context
```
