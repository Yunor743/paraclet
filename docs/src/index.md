# Paraclet

<div class="giant" role="img" aria-label="Stippled engraving: a giant draped statue with a red halo rises behind a gothic cathedral, red threads running from its raised fist down to the lit windows"></div>

<p class="tagline">The one you call to your side.</p>

Paraclet stands behind you during a pentest or a CTF. It watches your tmux
session **read-only**, follows what you do and, at the right moment, asks a
language model what an experienced pentester would do next. Its advice shows
up **on its standard output** and **in a local web UI**
(`http://127.0.0.1:6660`).

It never types anything for you, and it can't: only read-only tmux commands
are allowed, checked by the code.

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

- Attaches to every tmux session through a **control client** (`tmux -C`)
  that never resizes or changes your windows.
- **Finds the commands** in each pane, from your shell's OSC 133 marks or a
  prompt regex, and follows **your focus**.
- **Speaks when it matters**: a command finished, you settled on a pane, a
  notable pattern showed up (`[+]`, `password`, `flag{`...), or you asked.
- **Masks secrets** before anything reaches the model (`<SECRET_N>`).
- **Keeps the findings**, without duplicates, with your verdicts and notes.
- **Keeps a brain**: its own notes, which it learns from and thinks over
  when you leave it a quiet moment.

## Where to go next

- [Philosophy](philosophy.md): why an AI that watches the pentester,
  instead of a pentester who watches an AI.
- [Installation](installation.md): Nix, static binary, from source.
- [Getting started](getting-started.md): first run, choosing a model,
  commands.
- [Brain and introspection](brain.md): Paraclet's notes, learning and hypotheses.
- [Skills and vulnerability intel](skills.md): guides for the model, CVE
  lookups with CISA KEV.
- [Security and privacy](security.md): what is sent to the model, and what
  never is.

Paraclet is written in [Blood](https://blood-lang.org), a language that is
still pre-alpha. See [Development](development.md).
