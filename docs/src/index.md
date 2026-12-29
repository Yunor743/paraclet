# Paraclet

<div class="giant" role="img" aria-label="Stippled engraving: a giant draped statue with a red halo rises behind a gothic cathedral, red threads running from its raised fist down to the lit windows"></div>

<p class="tagline">The one you call to your side.</p>

Paraclet stands behind you during a pentest or a CTF. It watches your tmux
session **read-only**, follows what you do and, at the right moment, asks a
language model what an experienced pentester would do next. Its advice shows
up **on its standard output** and **in a local web UI**
(`http://127.0.0.1:6660`).

It never types anything for you, and it can't: only read-only tmux commands
are allowed, checked by the code. The one exception is yours to turn on: the
[suggester](suggester.md) completes the command you are typing, on your key.

Paraclet is made for pentesters. Variants for other trades of security are
planned: **forensic** (DFIR) and **OSINT**, on the same engine with their own
prompts, skills and rules.

## In one minute

<pre class="term" aria-label="A terminal: install, configure, then Paraclet watching and advising"><span class="t-prompt">$</span> <span class="t-cmd">nix run</span> <span class="t-arg">github:Yunor743/paraclet</span> <span class="t-flag">--</span> <span class="t-cmd">init</span> <span class="t-flag">-c</span> <span class="t-arg">paraclet.toml</span>
<span class="t-prompt">$</span> <span class="t-cmd">nvim</span> <span class="t-arg">paraclet.toml</span> <span class="t-comment"># configure paraclet</span>
<span class="t-prompt">$</span> <span class="t-cmd">nvim</span> <span class="t-arg">engagement.md</span> <span class="t-comment"># specify the scope and rules of the pentest</span>

<span class="t-prompt">$</span> <span class="t-cmd">nix run</span> <span class="t-arg">github:Yunor743/paraclet</span> <span class="t-flag">--</span> <span class="t-flag">-c</span> <span class="t-arg">paraclet.toml</span> <span class="t-flag">-e</span> <span class="t-arg">engagement.md</span>
<span class="t-info">paraclet 0.2.1: tmux 3.5 (default server), model qwen2.5-coder:14b on 127.0.0.1:11434, web UI at <span class="t-url">http://127.0.0.1:6660</span></span>
<span class="t-info">paraclet: watching session audit ($0)</span>

<span class="t-head">[14:02:13] paraclet · command_finished · %3 (audit:recon)</span>
<span class="t-label">CONTEXT:</span> nmap scan finished on 10.10.11.42.
<span class="t-label">HYPOTHESIS:</span> vsftpd 3.0.3 may accept anonymous login.
<span class="t-label">NEXT STEPS:</span>
1. Try anonymous login: <span class="t-code">ftp anonymous@10.10.11.42</span>
<span class="t-warn">WARNING:</span> 10.10.12.7 is out of scope.

  <span class="t-find">+</span> <span class="t-sev">[medium]</span> vsftpd 3.0.3 exposed <span class="t-info">· 10.10.11.42:21</span></pre>

## What it does

- Attaches to every tmux session through a **control client** (`tmux -C`)
  that never resizes or changes your windows.
- **Finds the commands** in each pane, from your shell's OSC 133 marks or a
  prompt regex, even in a tmux nested inside a pane (`[nested]`), and
  follows **your focus**.
- **Speaks when it matters**: a command finished, you settled on a pane, a
  notable pattern showed up (`[+]`, `password`, `flag{`...), or you asked.
- **Masks secrets** before anything reaches the model (`<SECRET_N>`).
- **Keeps the findings**, without duplicates, with your verdicts and notes.
- **Keeps a brain**: its own notes, which it learns from and thinks over
  when you leave it a quiet moment, with tools to search the session, edit
  its notes, and ask you a question.
- **Records everything**, model or not: a model down for a week, or a
  session run `--offline` on site, is reread later by the catch-up, and the
  findings it held are caught.
- **Shows a saved engagement** read only (`paraclet webview-only`).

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
