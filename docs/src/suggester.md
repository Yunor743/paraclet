# Suggester

You stop in the middle of a command, not sure of a flag or tired of typing a
long path. Press **M-s** (Alt+s): Paraclet shows the whole command it thinks
you want in your tmux status line. Press **M-s** again and it types the rest
of it for you. Nothing runs until you press Enter.

```
u@lab$ nmap -sC
──────────────────────────────────────────────────────────────────────────
paraclet > nmap -sC -sV -p- --min-rate 2000 -oA full 10.10.11.42   [M-s: type it]
```

It works whatever runs in the pane: your shell, ssh, a reverse shell,
evil-winrm, a database client. tmux types the text as keys, so the program
on the other side only sees you typing. No ghost text is drawn in the pane
for the same reason: a remote shell would not know what to do with it.

## Turning it on

It is off by default. In your config:

```toml
[suggester]
enabled = true
key = "M-s"        # as tmux bind-key spells it
show_secs = 15     # how long a suggestion can be typed
context_lines = 60 # lines of the pane sent with your line
model = ""         # empty: [llm] model; a small fast one fits
max_tokens = 200
reasoning_effort = "low"
```

Paraclet binds the key when it starts, in tmux's root table, and unbinds it
when it stops. A key you already bound in your tmux is left alone: Paraclet
says so at startup, and the suggester stays off until you choose another
one. Every key is in [Configuration](configuration.md#suggester).

Pick a key your terminal passes on to tmux. Some terminals and window
managers keep keys for themselves (Alt+Tab, for one). If pressing the key
shows nothing at all in the status line, not even `paraclet > ...`, that is
the reason: choose another key.

## Where the suggestion comes from

- **The last advice first.** When a command of one of the last analyses
  starts what you typed, it comes at once, without asking the model.
- **Otherwise the model.** It gets the engagement, the last lines of the
  pane, the last advice and your line, and answers with one command. It runs
  on a worker of its own, so it never waits behind an analysis. The status
  line shows `paraclet > ...` meanwhile.
- **What you did elsewhere counts.** The model also gets your earlier
  commands in every terminal, and what the other terminals finished in the
  last two minutes with its output (`[context] recent_other_secs`). Type
  `ssh ` after finding a user and a password in another pane, and it
  completes with them.

## Reasoning effort

A model that reasons thinks before it answers, and you are waiting with
your hands on the keyboard. A one-line completion gains little from long
thinking, so the suggester asks for `reasoning_effort = "low"`: an answer in
a second or two instead of ten. Raise it if the suggestions miss, or set
`"none"` for the fastest. A model that does not reason ignores it.

Paraclet sends it as `reasoning_effort` (OpenAI, Ollama, vLLM), and as
`reasoning.effort` to OpenRouter. A server that refuses the field gets the
suggestions without it: Paraclet says so once and stops sending it. `""`
never sends it.

If the model's command does not continue what you typed (it would change
it), it is only shown, with *type it yourself*: Paraclet never erases what
you typed.

## What stops it

A suggestion is withdrawn, so the second press asks again instead of typing
it, when:

- you type something else on the line;
- you move to another pane;
- `show_secs` have passed.

The second press never types a stale suggestion, or into the wrong pane. The
status line also tells you when there is nothing to suggest: a pane Paraclet
does not watch, a full-screen program, the cursor not at the end of the
line, `--offline` or `--dry-run` with no advice that fits.

## An exception, on your key only

Everywhere else Paraclet is read-only and masks secrets. The suggester is
the one exception to both, and only when you turn it on:

- It **types into a pane**, the rest of the command you asked for, on your
  second press. Never a line break.
- What it sends the model is **not redacted**. The password on the screen is
  sent as it is, so the suggestion can use it. If that is a problem for the
  engagement, give the suggester a local model (`model`), or leave it off.
- Suggestions are never written to the engagement folder or a journal.

With `opsec = "strict"`, the suggester only starts when the model is local
(`[llm] base_url` on your machine or your network): the screen it sends is
not redacted. See [OPSEC levels](opsec.md).

The details are in [Security and privacy](security.md#the-suggester), and
what it cannot do yet in [Known limitations](limitations.md#suggester).
