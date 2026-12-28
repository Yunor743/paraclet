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
| `--save DIR` | Engagement folder (default: `./paraclet.save`): progress is saved there as you go, and picked up at the next start. |
| `--no-save` | Neither save the session nor resume one. |
| `--events` | Prints raw tmux notifications on standard error. |

`state` and `prompt` accept `--settle SECONDS` (1.5 by default): how long to
watch before printing.

## Stopping and resuming

Paraclet keeps the memory of the engagement in `paraclet.save/`, in the
folder you start it from, and writes it as you go: stop it whenever you like
(`Ctrl-C`, closing the pane, even a crash) and nothing is lost.

```text
paraclet.save/
├── engagement.json        what is known: findings, phase
└── runs/
    ├── 001/                one run per tmux server
    │   ├── run.json        when, which server, recap
    │   └── events.jsonl    commands, analyses, focus, feed
    └── 002/
```

- **Same tmux server** (you only restarted Paraclet): the run goes on, each
  pane gets its commands back.
- **New tmux server** (a reboot, a week later, a different layout): the next
  run opens. The earlier one is summed up, by the model when it can, and
  that recap is sent with every analysis, so the model remembers what was
  tried even though the terminals are new.

Findings and past analyses come back in both cases.

```console
$ cd ~/htb/lantern
$ paraclet -e engagement.md
paraclet: paraclet.save: run 2 starts (tmux was restarted), 4 finding(s), 17 analysis(es) so far
```

One folder per engagement. `--save DIR` picks another one, `--no-save` turns
it off. Only one Paraclet at a time can use a folder, and a folder Paraclet
can't read is never overwritten.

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
