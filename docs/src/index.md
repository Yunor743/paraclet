# Paraclet

<div class="giant" role="img" aria-label="Stippled engraving: a giant draped statue with a red halo rises behind a gothic cathedral, red threads running from its raised fist down to the lit windows"></div>

<p class="tagline">The one you call to your side.</p>

Paraclet stands behind you while you work on a pentest or a CTF. It watches
your tmux session **read-only**, follows what you are doing (the terminal you
are looking at, the commands that finish, what they print) and, at the right
moment, asks a language model what an experienced pentester would do next.

Its advice shows up in two places:

- **on its standard output**, in a pane next to yours: context, hypothesis,
  next steps with the exact commands, and things to watch out for;
- **in a local web UI** (`http://127.0.0.1:6660`), where findings, past
  analyses, terminals and your own path are easier to browse than in a
  terminal.

It never types anything for you. It can't: only read-only tmux commands are
allowed, and the code checks that before running anything.

## In one minute

```console
$ nix run github:Yunor743/paraclet -- -e engagement.md
paraclet 0.1.1: tmux 3.5 (default server), model qwen2.5-coder:14b on 127.0.0.1:11434, web UI at http://127.0.0.1:6660
paraclet: watching session audit ($0)

[14:02:13] paraclet · command_finished · %3 (audit:recon)
CONTEXT: nmap scan finished on 10.10.11.42.
HYPOTHESIS: vsftpd 3.0.3 may accept anonymous login.
NEXT STEPS:
1. Try anonymous login: `ftp anonymous@10.10.11.42`
WARNING: 10.10.12.7 is out of scope.

  + [medium] vsftpd 3.0.3 exposed · 10.10.11.42:21
```

## What it does

- It attaches to every tmux session through a **control client** (`tmux -C`)
  that never changes the size or the state of your windows.
- It **rebuilds the text** of each pane and **finds the commands** using the
  OSC 133 marks from your shell, or a prompt regex when there are none.
- It follows **your focus**: which pane you are looking at, and for how long.
- It **decides when to speak**: a command finished and the pane went quiet,
  you settled on a new pane, a notable pattern showed up (`[+]`, `password`,
  `flag{`...), or you asked for it from the web UI.
- It **masks secrets** (passwords, hashes, tokens, keys) before anything is
  sent to the model, using stable placeholders like `<SECRET_N>`.
- It **keeps the list of findings** reported by the model, without
  duplicates, each with its severity, target, evidence and suggested action.

## Where to go next

- [Philosophy](philosophy.md): why an AI that watches the pentester,
  instead of a pentester who watches an AI.
- [Installation](installation.md): Nix, static binary, from source.
- [Getting started](getting-started.md): first run, choosing a model,
  commands.
- [Security and privacy](security.md): what is sent to the model, and what
  never is.

Paraclet is written in [Blood](https://blood-lang.org), a language that is
still pre-alpha. See [Development](development.md).
