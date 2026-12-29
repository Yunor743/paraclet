---
theme: none
title: Paraclet
info: Dark arts for augmented hackers. A pentest advisor that watches your tmux, read-only.
author: Paraclet
colorSchema: dark
canvasWidth: 1280
aspectRatio: 16/9
transition: none
routerMode: hash
highlighter: shiki
drawings:
  enabled: false
fonts:
  sans: IBM Plex Mono
  mono: IBM Plex Mono
  provider: none
favicon: /favicon.svg
layout: cover
---

<div class="name">Paraclet</div>

## Dark arts for augmented hackers

<p>A pentest advisor that watches your tmux, read-only.</p>
<p>It types only when you ask. It never touches a target.</p>

---
layout: section
number: I
---

# The question

AI is changing offensive security. Does a human pentester still have a future?

---

# What supervising an agent feels like

Give an autonomous agent a target, and your job becomes making sure it does nothing stupid.

- it stops to ask, and you click **approve** so it moves on;
- it reports at length, and you read all of it: one line may be the clue it missed, or an action on production you never agreed to;
- meanwhile, you wait.

> The work you love, understanding a system and finding its crack, has moved to the machine. What is left is reading and pressing a button.

---
layout: symbol
image: /img/roles.svg
alt: "Left, the agent acts and you approve. Right, you act and Paraclet watches."
caption: "Left, the agent acts. Right, you act, Paraclet watches."
---

# Turn the roles around

Agents miss things, like we do. So what if the **human** were the one supervised, by an AI?

One drives, the other watches, thinks ahead and points at what the driver missed.

Developers call it pair programming. Here it is <span class="ai">pair pentesting</span>: the **augmented pentester**.

---
layout: section
number: II
---

# What it does

Watch, wait for the right moment, speak briefly, remember everything.

---

# In one minute

<pre class="term"><span class="t-prompt">$</span> <span class="t-cmd">nix run</span> <span class="t-arg">github:Yunor743/paraclet</span> <span class="t-flag">--</span> <span class="t-cmd">init</span> <span class="t-flag">-c</span> <span class="t-arg">paraclet.toml</span>
<span class="t-prompt">$</span> <span class="t-cmd">nvim</span> <span class="t-arg">engagement.md</span> <span class="t-comment"># the scope and rules of the pentest</span>
<span class="t-prompt">$</span> <span class="t-cmd">nix run</span> <span class="t-arg">github:Yunor743/paraclet</span> <span class="t-flag">--</span> <span class="t-flag">-c</span> <span class="t-arg">paraclet.toml</span> <span class="t-flag">-e</span> <span class="t-arg">engagement.md</span>
<span class="t-info">paraclet 0.2.2: tmux 3.5 (default server), model qwen2.5-coder:14b on 127.0.0.1:11434, web UI at http://127.0.0.1:6660</span>

<span class="t-head">[14:02:13] paraclet · command_finished · %3 (audit:recon)</span>
<span class="t-label">CONTEXT:</span> nmap scan finished on 10.10.11.42.
<span class="t-label">HYPOTHESIS:</span> vsftpd 3.0.3 may accept anonymous login.
<span class="t-label">NEXT STEPS:</span>
1. Try anonymous login: <span class="t-code">ftp anonymous@10.10.11.42</span>
<span class="t-warn">WARNING:</span> 10.10.12.7 is out of scope.

  <span class="t-find">+</span> <span class="t-sev">[medium]</span> vsftpd 3.0.3 exposed <span class="t-info">· 10.10.11.42:21</span></pre>

<p class="muted small">Your commands stay in bone and grey. Red is only what Paraclet says.</p>

---

# Watching tmux, read-only

<div class="cards two">
<div class="card">
<h2>A control client</h2>
<p><code>tmux -C</code> on every session: every pane's output, as it comes. It never resizes or changes a window, and an allowlist of read commands is enforced by the code.</p>
</div>
<div class="card">
<h2>Commands found</h2>
<p>Your shell's OSC 133 marks, or a prompt regex. Full-screen programs (vim, less) are captured; a tmux nested in a container is read from its screen.</p>
</div>
<div class="card">
<h2>Your focus followed</h2>
<p>The pane you are on, and for how long: the timeline of where your attention went.</p>
</div>
<div class="card">
<h2>Its own pane ignored</h2>
<p>Paraclet never watches itself, so its advice never feeds new analyses.</p>
</div>
</div>

---

# Speaking at the right moment

| Trigger | When |
|---|---|
| `notable` | a pattern shows up anywhere: `[+]`, `password`, `flag{` |
| `command_finished` | a command ends, then a few quiet seconds |
| `screen_settled` | a nested shell's screen changed, then stayed still |
| `focus_changed` | you settled on a pane not analyzed yet |
| `heartbeat` | every two minutes, if something happened |
| `manual` | you pressed **[a]** |

One call at a time; what comes meanwhile is merged. The context hash unchanged? Nothing is sent.

---

# What the model gets, and never gets

<div class="cards two">
<div class="card">
<h2>A budgeted context</h2>
<p>The engagement, the watched screen, recent commands and output, the trail of every terminal, full-screen views, earlier advice, known findings with your verdicts, the brain's notes, the CVE lookups.</p>
</div>
<div class="card">
<h2>Secrets masked first</h2>
<p>Keys, hashes, tokens, passwords become <code>&lt;SECRET_N&gt;</code>, stable for the whole run, before anything leaves. <code>paraclet prompt</code> shows exactly what would be sent.</p>
</div>
</div>

<p class="muted small">Any OpenAI-compatible API: Ollama on your machine, or a provider. With a local model, nothing leaves.</p>

---

# One line for OPSEC

`opsec = "strict"` at the top of the config.

- **permissive**: a lab, a CTF. The web tools on.
- **standard**: the defaults.
- **strict**: a real client. Redaction forced, no webfetch, searches only through your SearXNG, a password on the web UI.
- **airgap**: nothing leaves but to a local model.

A setting that loosens past the level is refused at startup, with its reason, never silently replaced. The banner says what leaves the machine.

---

# Findings that stay yours

- Every analysis may report findings: a fact about a **target**, with the output line that proves it. Your own workstation is never one.
- You rule each one a **true** or **false positive**, add notes, set its severity: the next analyses read them.
- The introspection may close a finding as a false positive, <span class="ai">only with a proof</span>. It is tagged `autoclose by AI` until you look at it.
- Reopen it, and it becomes `AI Misclassification`: from then on, the AI never touches that finding again.

---
layout: symbol
image: /img/mission.webp
alt: The Engagement tab, targets and findings around one circle.
caption: "The Engagement tab: targets, services and findings around one circle."
---

# The web UI

On `127.0.0.1:6660`, built in, nothing loaded from outside.

- **Findings**, by severity and status, with verdicts and notes.
- **Advice**, short; its detailed version written in the background.
- **Brain**, the notes as a graph.
- **Introspection**, what it thought about, and its questions to you.
- A password if you want one, a read-only view of any saved engagement.

---

# The suggester

Off by default. Stop in the middle of a command and press **M-s**: the whole command shows in your tmux status line. Press again and Paraclet types the rest.

- Any pane: your shell, ssh, a reverse shell, evil-winrm.
- Nothing runs until you press Enter.
- Withdrawn as soon as you type on, change pane, or wait too long.
- The one exception to read-only and redaction, on your key only.

---
layout: section
number: III
---

# The brain

Paraclet keeps its own notes on the engagement, and thinks them over when you leave it a quiet moment.

---
layout: symbol
image: /img/brain-cycle.svg
alt: "Your work feeds the vault through learning; introspection rereads it and proposes hypotheses you judge."
---

# Learn, then think

**Learning** rereads the session replayed in order and tidies an Obsidian-style vault: hosts, services, accounts, techniques, lessons, `leads.md`. It catches the findings the live analyses missed.

**Introspection** rereads everything and looks for what was missed: chains, leads never followed, credentials never tried elsewhere. Its attack paths become <span class="ai">hypotheses</span> you judge.

Both run on their own worker: an analysis never waits behind them.

---

# Tools for the brain, never for the live advice

| For | Tools |
|---|---|
| Memory | `session_search` `read_note` `read_finding` `backlinks` |
| The vault | `edit_note` `append_note` `archive_note` |
| Findings | `update_finding` `merge_findings`, with a reason you read |
| You | `ask_human`: a question in the web UI, answered for the next passes |
| Intel | `cve_lookup`, `skill`, `read` `glob` `grep` |
| The web | `websearch` `webfetch`, off by default |

A change waits for the end of the pass and goes through the same checks. A query or a URL naming a target is <span class="ai">refused before it leaves</span>.

---
layout: two-cols
---

# Nothing is lost

Everything is recorded, model or not: every command and its output, what vim showed, where your focus went.

The model was down for a week, misconfigured, or you ran `--offline` on site? The **catch-up** rereads what nobody reviewed, oldest first, and catches the findings it held.

Every state of the findings and the notes is in the folder's own git history, committed by Paraclet, never pushed.

::right::

<pre class="term" style="margin-top: 104px"><span class="t-prompt">$</span> <span class="t-cmd">paraclet</span> <span class="t-flag">--offline</span> <span class="t-flag">-e</span> <span class="t-arg">engagement.md</span>
<span class="t-comment"># on site: recorded, nothing leaves</span>

<span class="t-prompt">$</span> <span class="t-cmd">paraclet catchup</span> <span class="t-flag">--save</span> <span class="t-arg">paraclet.save</span>
<span class="t-info">paraclet: catch-up: 52 pass(es),</span>
<span class="t-info">  6 new finding(s), reviewed up to</span>
<span class="t-info">  2026-12-28 18:40</span>

<span class="t-prompt">$</span> <span class="t-cmd">paraclet webview-only</span> <span class="t-flag">--save</span> <span class="t-arg">paraclet.save</span>
<span class="t-comment"># read only: no tmux, no model, nothing written</span></pre>

---
layout: two-cols
---

# When the scope moves

The box was reset, two names turn out to be one machine, new targets come in: say it in the engagement file.

A small edit changes nothing. A change of scope is proposed; once you agree, a **scope review** moves the findings to the right machine, archives the notes it made wrong, and rereads the whole engagement if the scope grew.

::right::

<pre class="term" style="margin-top: 104px"><span class="t-comment">## Scope</span>
- Target: cap.htb = 10.129.12.218
- 10.129.12.180 -> 10.129.12.218
- Out of scope: 10.129.12.7
- VPN: tun0, 10.10.14.7

<span class="t-head">The scope changed: 10.129.12.180 moved</span>
<span class="t-head">to 10.129.12.218. Review the engagement?</span></pre>

---
layout: section
number: IV
---

# Rules it never breaks

Written in the code, checked by the tests.

---

# Invariants

<div class="cards three">
<div class="card"><h2>Read-only</h2><p>No tmux command that writes, nothing typed unless you press the suggester's key, nothing sent to a target.</p></div>
<div class="card"><h2>Redacted</h2><p>Secrets masked before the model, and in everything written to disk, mode 600.</p></div>
<div class="card"><h2>Keys out of sight</h2><p>Never in the config, never on a command line: curl reads them from its standard input.</p></div>
<div class="card"><h2>Lookups that leak nothing</h2><p>A product, a vendor, a version. Never a host or an address.</p></div>
<div class="card ai"><h2>The human decides</h2><p>The AI closes nothing you ruled on, and never again what you took back.</p></div>
<div class="card"><h2>Offline means it</h2><p><code>--offline</code> calls nothing; <code>webview-only</code> writes nothing, not even its lock.</p></div>
</div>

---
layout: end
---

<div class="name">Paraclet</div>

<p>Made for pentesters. Forensic and OSINT variants to come.</p>
<p>github.com/Yunor743/paraclet</p>
<p>yunor743.github.io/paraclet</p>
