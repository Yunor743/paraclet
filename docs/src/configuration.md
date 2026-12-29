# Configuration

One TOML file: `$XDG_CONFIG_HOME/paraclet/config.toml` (or
`~/.config/paraclet/config.toml`), or `-c FILE`. Every key is optional, an
**unknown key is an error**, relative paths start from the file's folder
and `~` is your home.

`paraclet init` writes it with every key commented out next to its default
(the text of
[`config.example.toml`](https://github.com/Yunor743/paraclet/blob/main/config.example.toml));
it never replaces a file unless you add `--force`.

Command line options win over the file: `-e`, `-m`, `-t`, `-L`, `-S`,
`--port`, `--journal`. `-L` clears a `socket_path`, `-S` a `socket_name`.

## `opsec`

The one key outside a section, at the top of the file, before the first
`[section]`:

```toml
opsec = "standard"   # permissive, standard, strict, airgap
```

It moves the defaults of what may leave the machine (`permissive` turns
the web tools on, `airgap` the CVE lookups off), and `strict` and `airgap`
**refuse at startup** a setting that loosens past them: redaction off,
`webfetch`, `websearch` but through your SearXNG, the suggester with a
remote model, a web UI without a password, and for `airgap` a model that is
not local. Read from this file only, never from the engagement file. The
whole story is in [OPSEC levels](opsec.md).

## `[tmux]`

| Key | Default | Role |
|---|---|---|
| `socket_name` | `""` | Server to watch, like `tmux -L`. |
| `socket_path` | `""` | Server to watch, like `tmux -S` (wins over `socket_name`). |
| `sessions` | `[]` | Sessions to watch, by name or `$id`. Empty: all of them. |
| `initial_capture_lines` | `2000` | History loaded for each pane at startup (`capture-pane`). |
| `read_only_client` | `false` | Adds the `read-only` flag to the control clients (see below). |
| `reconnect_initial_ms` | `500` | First delay before restarting a control client that stopped. |
| `reconnect_max_ms` | `30000` | Longest delay (exponential backoff). |
| `reconcile_secs` | `15` | Periodic re-read of the sessions, as a safety net. |

**Why `read_only_client = false`?** When a control client is the only one
attached, tmux uses it for commands run from outside tmux, and with the
`read-only` flag your own `tmux send-keys ...` would fail. Paraclet
**never** writes to its control clients anyway (see [Security](security.md)).

## `[state]`

| Key | Default | Role |
|---|---|---|
| `scrollback_lines` | `5000` | Finished lines kept per pane. |
| `max_commands` | `50` | Detected commands kept per pane. |
| `command_output_lines` | `200` | Output lines kept per command (start and end). |
| `prompt_regex` | see below | Prompt regex used when there are no OSC 133 marks. Empty: no fallback. |
| `screen_capture` | `true` | Capture the screen of full-screen programs (vim, less, man...), which leave nothing in the scrollback. |
| `screen_capture_secs` | `3.0` | How often, while one runs; a capture is kept only when the screen changed. |
| `screen_programs` | editors and pagers | Which programs, by process name: vim, nvim, vi, nano, micro, emacs, helix, less, more, man, bat, git, journalctl... htop and top are left out on purpose. |

The default regex recognizes `user@host:path$ command`, `❯ command`,
`# command`... Its named group `cmd` captures the typed command:

```text
^(?:\S+@\S+?)?[^\s$#❯➜»]{0,40}[$#❯➜»]\s(?P<cmd>.*)$
```

## `[focus]`

| Key | Default | Role |
|---|---|---|
| `poll_secs` | `2.0` | How often `list-clients` is read again, on top of tmux notifications. |
| `timeline_entries` | `500` | Size of the timeline of your focus. |

## `[trigger]`

| Key | Default | Role |
|---|---|---|
| `on_command_finished` | `true` | Analyze when a command ends in the watched pane. |
| `idle_secs` | `4.0` | Quiet time needed after the command ends. |
| `on_focus_change` | `true` | Analyze a pane you just moved to. |
| `focus_stable_secs` | `3.0` | Time spent on the pane before analyzing it. |
| `notable_patterns` | see below | Regexes that trigger an analysis, in any pane. |
| `heartbeat_secs` | `120.0` | Periodic analysis if something happened. `0`: never. |
| `min_interval_secs` | `20.0` | Minimum time between two model calls. |

Default notable patterns:

```toml
notable_patterns = ['\[\+\]', '(?i)password', '(?i)login successful', 'Nmap done', 'flag\{']
```

## `[context]`

| Key | Default | Role |
|---|---|---|
| `engagement_path` | `""` | Engagement file, read again whenever it changes. |
| `token_budget` | `6000` | Rough size budget of the message (1 token is about 4 characters). |
| `timeline_minutes` | `15` | How far back the timeline sent to the model goes. |
| `history_size` | `5` | Previous analyses sent back to the model. |
| `recent_commands` | `5` | Last commands of the watched pane. |
| `other_pane_lines` | `6` | Lines shown for each other pane. |
| `max_other_panes` | `12` | Maximum number of other panes summarized. |
| `trail_commands` | `20` | Earlier commands of every terminal, one line each without output, beyond the recent ones of the watched pane: what you did before, there or elsewhere. `0`: none. |
| `recent_other_secs` | `120` | Commands the other terminals finished this recently (seconds) are shown with their output, next to the watched pane, up to `recent_commands` of them: a scan in one terminal and its use in another are one thread. `0`: none. |
| `screen_views` | `3` | Full-screen views (what vim, less... showed) given to the model, newest first. `0`: none. |

With a slow local model (long prefill, few tokens a second), every section
costs time: lower `token_budget`, and set `trail_commands`, `screen_views`,
`history_size` or `[brain] replay_chars` to `0` to drop what you can spare.

## `[redact]`

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Masks secrets before sending. `--no-redact` turns it off. |
| `patterns` | `[]` | Extra patterns (array of tables with `name` and `regex`). |

```toml
[[redact.patterns]]
name = "client"
regex = '(?i)\bacme[-_ ]?corp\b'
```

In a pattern, the named group `s` (or else group 1, or else the whole match)
is replaced with `<SECRET_N>`. See [Security](security.md) for the built-in
patterns.

## `[llm]`

| Key | Default | Role |
|---|---|---|
| `base_url` | `http://127.0.0.1:11434/v1` | Base URL of the API; `/chat/completions` is added to it. |
| `api_key_env` | `""` | **Name** of the environment variable that holds the key. |
| `model` | `qwen2.5-coder:14b` | Advisor model. |
| `gate_model` | `""` | Optional small, cheap "gate" model. |
| `stream` | `true` | Streamed answers (SSE), printed as they arrive. |
| `temperature` | `0.2` | Between 0 and 2. |
| `max_tokens` | `1200` | Longest answer. |
| `connect_timeout_secs` | `10` | Connection timeout. |
| `timeout_secs` | `120` | Longest silence allowed while the answer streams. |
| `max_retries` | `3` | Retries on 429, 5xx and network errors. |
| `retry_initial_ms` | `1000` | First delay, doubled on each retry; `Retry-After` is respected. |
| `system_prompt_path` | `""` | File that replaces the built-in system prompt. |
| `curl` | `curl` | curl binary to use. |
| `details` | `true` | Write a detailed version of each advice (why, what each command does, what to look for, what if it fails), on the background worker when it is free, shown when you open the advice in the web UI. The advice itself stays short. `false` saves the calls. |
| `details_max_tokens` | `2500` | Longest detailed version. |
| `offline` | `false` | Records only: no model call, no lookup, no web tool, nothing leaves the machine (`--offline`). |

Examples of `base_url`: Ollama `http://127.0.0.1:11434/v1`, llama.cpp
`http://127.0.0.1:8080/v1`, vLLM `http://127.0.0.1:8000/v1`, OpenRouter
`https://openrouter.ai/api/v1`.

**The gate.** With `gate_model`, every trigger except a manual one first asks
this small model whether anything is new (`{"significant": true|false}`);
the advisor is only called if so, or if the gate fails.

**The system prompt.** If you replace it, keep the answer format (the four
sections and the final ```` ```paraclet ```` block): it feeds the findings.

## `[web]`

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Web UI. `--no-web` turns it off. |
| `bind` | `127.0.0.1` | Listen address. Don't expose the UI to the network. |
| `port` | `6660` | First port tried; `--port` overrides it. If taken, the next free one (up to 20 tries, skipping 6665 to 6669, which browsers refuse). The startup line gives the address. |
| `password_env` | `""` | **Name** of the variable holding a password for the web UI, asked on a login page; `-p` does the same but shows in `ps`. See [Web UI](web-ui.md#a-password). |

## `[journal]`

| Key | Default | Role |
|---|---|---|
| `path` | `""` | JSON Lines journal. Empty: no journal. |

One line per analysis (trigger, pane, the **redacted** context sent, the
answer, the findings), including gate skips and dry runs, and per finding:
the audit trail of what Paraclet sent and received.

## `[brain]`

See [Brain and introspection](brain.md).

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Keep and read the vault (needs the engagement folder). |
| `mode` | `"idle"` | When learning and introspection run: `"idle"` (after `idle_minutes` without activity), `"scheduled"` (at their intervals anyway) or `"off"`. |
| `model` | `""` | Model for this background work. Empty: the `[llm]` model. |
| `parallel` | `true` | Next to the analyses. `false`: only when no analysis runs (kinder to a small local model). |
| `idle_minutes` | `5.0` | Inactivity (no command, no focus change) before `"idle"` work starts. |
| `learn_every_minutes` | `30.0` | Shortest time between two learnings, and only if something is new. |
| `introspect_every_minutes` | `60.0` | Same for introspections. |
| `max_load` | `0.0` | Skip while the 1-minute load per CPU is above this. `0`: never skip. |
| `replay_chars` | `12000` | How much of the session a learning rereads, in characters: focus changes, every command with the start and end of its output, full-screen views. The newest events are kept. `0`: the command lines only. |
| `max_tokens` | `8000` | Longest answer for this work. A model that reasons before answering (DeepSeek, o-series, R1...) can spend it all thinking: Paraclet then tries again with three times the room, up to 32000, and says so if that is still not enough. |

## `[skills]`

See [Skills and vulnerability intel](skills.md).

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Give the skills to the model. |
| `dir` | `""` | Your own skills (markdown files). Empty: `~/.config/paraclet/skills`. |
| `disabled` | `[]` | Names of skills to leave out, built-in or not. |

## `[intel]`

Vulnerability lookups, see [Skills and vulnerability intel](skills.md).

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Look up the software versions the model spots. `--no-intel` turns it off. |
| `base_url` | `https://api.securitycontext.com` | The API. |
| `api_key_env` | `""` | **Name** of the variable holding an optional key (higher rate limits). |
| `timeout_secs` | `20` | Longest wait for one request. |
| `max_per_hour` | `60` | Most lookups an hour; the others wait. |

## `[tools]`

Tools the learning and the introspection may call, see
[Brain and introspection](brain.md#tools). The live analyses never get any.

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Give the background passes their tools. |
| `max_steps` | `8` | Rounds of tool calls in one pass; then the model has to answer. |
| `max_result_chars` | `12000` | Longest tool result given back to the model. A long pass gets shorter ones. |
| `session_search` | `true` | Search every run's journal: commands with their output, analyses, full-screen views. |
| `read_note` | `true` | Read a note of the vault. |
| `read_finding` | `true` | Read a finding in full, with your verdicts and notes. |
| `skill` | `true` | Load a skill's guide when it is needed (the prompt then only lists the skills). |
| `backlinks` | `true` | What links to a note or a finding. |
| `edit_note`, `append_note` | `true` | Change a note in place, add to one (or create it). Applied when the pass ends. |
| `archive_note` | `true` | Archive a note that turned out wrong or obsolete: out of the model's context, kept for you to restore. |
| `update_finding` | `true` | Introspection and scope review: change a finding's severity, evidence, next step or target, with a reason shown on the finding. |
| `merge_findings` | `true` | Introspection and scope review: close a duplicate (still awaiting your review) into another finding. |
| `ask_human` | `true` | Ask you a question in the web UI; your answer goes to the next passes. At most three wait at once. |
| `cve_lookup` | `true` | Look up a version's CVEs and wait for the answer (`[intel]` must be on). |
| `context_chars` | `40000` | Characters of tool results kept in one pass; past it, the oldest results are dropped. |
| `read`, `glob`, `grep` | `true` | Read, find and search files in the engagement folder and `roots`. |
| `roots` | `[]` | More folders the file tools may read: your loot, your scans. |
| `subagent` | `true` | Hand a side question to a subagent with the same tools. |
| `subagent_max_steps` | `5` | Its rounds of tool calls. |
| `websearch` | `false` | Search the web. Off by default: a query goes to a third party ([why](brain.md#why-they-are-off-by-default)). On with `opsec = "permissive"`; only through `searxng` with `"strict"`; refused with `"airgap"`. |
| `webfetch` | `false` | Read a public web page. Off by default, like `websearch`. On with `opsec = "permissive"`; refused with `"strict"` and `"airgap"`. |
| `search_provider` | `"random"` | `random` (Exa or Parallel, whichever answers, no key needed), `exa`, `parallel` or `searxng`. |
| `searxng_url` | `""` | Your SearXNG instance, for `searxng`. |
| `search_api_key_env` | `""` | **Name** of the variable holding a key for `search_provider` (optional). |
| `blocked_terms` | `[]` | Words never sent out, like the client's name, on top of the engagement's hosts and addresses. |
| `web_timeout_secs` | `30` | Longest wait for one web request. |

## `[nested]`

A tmux or a screen nested inside a pane, see
[Shell marks](shell.md#a-shell-inside-a-tmux-inside-the-pane).

| Key | Default | Role |
|---|---|---|
| `enabled` | `false` | Read the commands of a nested shell from its screen. |
| `programs` | tmux, screen, docker, podman, ssh, sudo... | Processes of the outer pane that may host one. |
| `capture_secs` | `1.0` | How often such a screen is captured. |
| `settle_secs` | `4.0` | Quiet time after a change before the screen counts as settled (`screen_settled`). |
| `status_lines` | `1` | Bottom lines left out: the inner status bar. |
| `min_changed_lines` | `3` | Lines that must change for a settled screen to call the model. |

## `[catchup]`

What the model did not review when it happened is reread later, see
[Brain](brain.md#the-catch-up).

| Key | Default | Role |
|---|---|---|
| `enabled` | `true` | Catch up on its own when the model answers again. |
| `lag_minutes` | `60` | The last minutes are left to the learning. |
| `chunk_chars` | `16000` | Characters of recorded session per pass. |
| `output_lines` | `40` | Lines kept from each command's output (its start and its end). |
| `max_per_hour` | `30` | Most catch-up passes an hour. |

## `[scope]`

When the engagement file changes what is in scope, see
[Engagement file](engagement.md#changing-it-while-paraclet-runs).

| Key | Default | Role |
|---|---|---|
| `review` | `"ask"` | After a change of scope: `ask` (the web UI proposes a review of the engagement), `auto` (it starts on its own) or `off` (the new scope is taken as it is). A small edit never asks. |
| `settle_secs` | `30` | How long the file must stay still before its change is weighed. |

## `[save]`

The engagement folder's history, see
[Security](security.md#the-engagement-folders-history).

| Key | Default | Role |
|---|---|---|
| `git` | `true` | Keep `paraclet.save` as a local git repository, committed by Paraclet. Without git, one warning and no history. |
| `git_program` | `"git"` | The git program. |
| `commit_every_minutes` | `15.0` | At most one ordinary commit this often, and only when something new is known; checkpoints (before and after a scope review, at the start and at the end) come whatever the time. |

## `[suggester]`

Off by default. You stop in the middle of a command and press the key:
Paraclet shows the whole command it thinks you want in your tmux status
line; press the key again and it types the rest of it. Nothing runs until
you press Enter. It works whatever runs in the pane (your shell, ssh, a
reverse shell, evil-winrm), since tmux types the text as keys.

| Key | Default | Role |
|---|---|---|
| `enabled` | `false` | Bind the key and answer it. |
| `key` | `"M-s"` | The tmux key, as `bind-key` spells it. Paraclet refuses to take a key that is already bound. |
| `show_secs` | `15` | How long the suggestion stays in the status line, and can be typed. |
| `context_lines` | `60` | Lines of the pane sent with the line being typed. |
| `model` | `""` | Model for the suggestions (empty: `[llm] model`). A small fast one fits. |
| `max_tokens` | `200` | |
| `reasoning_effort` | `"low"` | How long a reasoning model may think before it answers: `"none"`, `"minimal"`, `"low"`, `"medium"`, `"high"`, or `""` to leave it to the server. Sent as `reasoning_effort` (`reasoning.effort` to OpenRouter). A server that refuses it gets the suggestions without it, and Paraclet says so once. |

The command of the last advice that starts your line comes at once, without
the model. Otherwise the model gets the engagement, what you did just before
in every terminal (`[context] recent_other_secs`), the last lines of the
pane and your line, **not redacted**: the suggestion can hold the password
it saw on the screen. A suggestion is withdrawn when you type on, move to
another pane, or after `show_secs`, so the second press never types a stale
one. It types only after the cursor (the cursor must be at the end of the
line); a suggestion that would change what you typed is only shown.
The whole story is in [Suggester](suggester.md).

