# TODO

## Optional integrations

Goal: make Paraclet visible in the tools people already use, so its advice
shows up where they look. Every integration stays optional and off by
default. Paraclet keeps working on its own, and it stays read-only: an
integration may read context or show what Paraclet says, never act on a
target.

### herdr

[herdr](https://github.com/ogulcancelik/herdr) is a terminal workspace for
coding agents: it shows in a sidebar which agent is working, blocked or
done.

- Let Paraclet show up there as one more agent, with its state: watching,
  analysis running, new finding.
- Look at herdr's socket API to see whether Paraclet can report that state
  itself instead of relying on screen detection.
- Check that Paraclet can still watch the tmux session it was started for
  when it runs inside herdr.

### HTTP proxies

What Paraclet needs from a proxy is narrow, and the same for all of them:
the traffic and the issues the proxy found, so analyses see the web side of
the engagement and not just the terminal. So the first connector is built
on one **HTTP source**, and each proxy is only an adapter to it:

- an exchange: host, method, path, status, headers, a cut of the response,
  when, and the proxy's tool it came through (proxy, repeater, scanner);
- an issue: title, severity, URL, evidence.

Everything else is written once, for every proxy:

- **Read only.** Paraclet keeps its own allowlist of the tools or API calls
  each connector may use, by name, and refuses the rest, whatever the
  server offers and even when the server has a read-only mode of its own
  (the same idea as the tmux allowlist). No request sent from Paraclet, no
  scan started, no setting changed. A new invariant in AGENTS.md: a
  connector only reads, through its allowlist.
- **Redaction.** Secrets are masked like the terminal's before anything
  reaches the model or the disk: cookies, Authorization and other
  credential headers, and the bodies too (JWTs and session tokens pass
  there).
- **Scope.** The engagement scope is the filter: traffic to hosts out of
  scope is ignored.
- **Volume.** A proxy history holds thousands of requests: group them by
  endpoint and keep what is new or stands out (a new host, 5xx errors,
  redirects to a login, reflected parameters), with bodies cut.
- **Tests.** A fake server per adapter in the end-to-end scenario.

MCP is not always the right way in: it is made for agents that act, with
dozens of tools. Where a proxy has a stable API of its own, reading it is
simpler and easier to test; MCP is worth it where it is the official way.

Order: Burp first, then the HAR import, then Caido; ZAP and Open Suite only
when someone asks.

#### Burp MCP

[Burp MCP](https://portswigger.net/burp/documentation/desktop/tools/burp-mcp)
lets an agent talk to Burp Suite. It is built into Burp Suite Professional;
an older open-source extension,
[PortSwigger/mcp-server](https://github.com/PortSwigger/mcp-server), does the
same through an extension and listens on `127.0.0.1:9876` by default
(Streamable HTTP at `/mcp`, legacy SSE at the root; no token).

- Read the proxy history and the issues Burp found.
- The extension asks in Burp for approval before reading the proxy history:
  reading it on a schedule needs its auto-approval, to document.
- Its tools are not listed in its README: read
  `src/main/kotlin/net/portswigger/mcp/tools/Tools.kt` to build the
  allowlist. Some send requests, and the config-editing ones sit behind a
  checkbox of their own.

#### HAR import

Burp, ZAP, Caido, mitmproxy and the browsers' developer tools all export HAR
files. Watching a folder of exports works with all of them, offline, with
no token and no API to follow: less live than a connector, but a cheap
fallback and a good format for the tests.

#### Caido

[Caido](https://caido.io/) is much used in bug bounty and CTFs.

- No official MCP server found (`caido/mcp-server` answers 404). A
  community one, [c0tton-fluff/caido-mcp-server](https://github.com/c0tton-fluff/caido-mcp-server)
  (Go, MIT, stdio), has a server-side `--read-only` mode and masks
  credential headers by default; it exposes 86 tools, many of which act
  (sending requests, races on raw sockets, tamper rules).
- Its access token expires after about seven days: tiresome over a long
  engagement.
- Probably better: read Caido's own GraphQL API, which that server wraps,
  rather than depend on a third-party project.
- Move it before Burp if the users are mostly on Hack The Box and bug
  bounty rather than client engagements.

#### ZAP

No official ZAP MCP server found, and none is needed: ZAP has a stable REST
API with a key. Mostly used for automated scans in CI, little as an
interactive proxy: only on demand.

#### Open Suite

[Open Suite](https://github.com/open-web-security/open-suite) is a Burp-like
suite in Java (AGPL-3.0, ZAP's scanner inside) with a built-in MCP ("Agents":
a token per agent, a pause switch, a record of the calls). Its tools and how
active the project stays are not known yet: watch it, don't integrate it
now.

### Active Directory

BloodHound fits Paraclet better than a proxy: it holds an analysis already
made (the attack paths in the domain), not traffic, and reading it touches
no target. Paraclet knows from the terminal what was just obtained;
together they give "you just got `svc_sql`: here is its shortest path to
Domain Admins".

Order: AD redaction, the ledger of what was obtained, BloodHound CE, then
the files the human already writes. The first two help on every AD box with
nothing to install; BloodHound moves up if most engagements are AD.

#### AD redaction, first

What already passes through the terminal, before any integration. The
redactor already masks NTLM pairs, NetNTLMv1/v2 and `-hashes`; add:

- Kerberos hashes: `$krb5tgs$`, `$krb5asrep$`, `$krb5pa$`;
- tickets in base64 (`.kirbi`, `.ccache` as Rubeus or impacket print them);
- a lone NT hash where the context says it is one (secretsdump lines,
  `nxc --ntds`, `-H` already done);
- the `description` and `info` attributes of AD objects, where passwords
  are often written in clear.

#### A ledger of what was obtained

Paraclet's own list of compromised accounts, hashes, tickets and machines,
each with its proof (the command, the pane, the time), filled from the
terminal: `nxc` answering `[+] DOM\user:pass` or `(Pwn3d!)`, `secretsdump`
output, a `getTGT` that worked, a hash cracked. No integration needed. It
feeds the BloodHound queries, the report and the Engagement tab (an account
that leads to a machine). Kept in the engagement folder, redacted like the
rest: the ledger says which secret, the secret stays masked.

#### BloodHound CE

[BloodHound CE](https://github.com/SpecterOps/BloodHound) listens on
`127.0.0.1:8080` by default; its REST API runs Cypher
(`POST /api/v2/graphs/cypher`) and lists attack path findings (to verify).
Auth: a JWT that expires after 8 hours, or a token id and key that do not
expire, every request signed with HMAC-SHA256 (method and URI, the date cut
to the hour, the body). The API does not restrict Cypher to reads.

- **Not through an MCP server.** [MorDavid/BloodHound-MCP-AI](https://github.com/MorDavid/BloodHound-MCP-AI)
  talks to Neo4j (legacy BloodHound) and
  [mwnickerson/bloodhound_mcp](https://github.com/mwnickerson/bloodhound_mcp)
  to the CE API, but both run any Cypher, writes included, and the second
  also uploads files and creates nodes. Paraclet calls the API itself.
- **No Cypher from the model.** Paraclet's own fixed queries, with
  parameters (a principal, a domain): shortest path from X to tier zero,
  what X controls directly, kerberoastable and AS-REP roastable accounts,
  delegations, vulnerable ADCS templates (ESC1 to ESC8). MorDavid's fixed
  queries are a good start. Nothing is checked for being read-only: only
  ours are sent. A token with a read-only role is recommended on top.
- **Triggered by the terminal**: when a new principal falls (see the
  ledger), its queries run and the answer goes with the next analysis. A
  brain tool, `bloodhound_paths(from)`, limited to the same queries.
- **Owned stays in Paraclet.** Marking a node owned in BloodHound is a
  write, and the human's call: Paraclet keeps it in its ledger and may
  suggest marking it.
- **Signing**: check whether Blood's standard library has HMAC-SHA256;
  otherwise `openssl` as a subprocess, like curl and git.
- **Confidentiality**: an AD export is the client's whole directory. Off by
  default, a clear warning when the model is not local, and only the paths
  and the names that matter are sent, never a dump.

#### Files the human already writes

No network, no token: read what the tools leave on disk.

- the hashcat or john potfile: a hash cracked, what to do with it (and the
  ledger);
- `nmap -oX`: exact services, better than reading the screen;
- `certipy find` JSON: ADCS weaknesses without BloodHound;
- a SharpHound or bloodhound-python zip gives plain facts without
  BloodHound running, but not the paths: computing the graph in Blood would
  redo what BloodHound does.

### Reporting tools

Export the findings, with verdicts and proof, to SysReptor, Ghostwriter or
PwnDoc. It writes, but to the human's own tool, never to a target, and
only when the human asks.

### C2 sessions, later

Read the open sessions of Sliver, Havoc or the Metasploit database: an open
session is a compromised machine, for the ledger. Useful, but a mistake
there costs a lot: read only, and later.

## Ideas and potential features

### Variants: forensic (DFIR) and OSINT

Paraclet is made for pentesters; the same project could serve other trades
of security. The docs and the slides already say the variants are planned.

#### One engine, profiles, not forks

What changes from one trade to another is mostly data, not code:

| | Pentest | Forensic (DFIR) | OSINT |
|---|---|---|---|
| Phases | recon, enum, exploit, post, report | identification, collection, examination, analysis, report | planning, collection, processing, analysis, dissemination |
| A finding | a vulnerability, with a severity | an IOC, a timeline event, an artifact | an entity, a link between entities, a source, with a confidence |
| Engagement file | scope, targets, what is forbidden | the case: evidence items, mandate, chain of custody | the subject, the legal and ethical limits |
| Central invariant | never touch a target out of scope | **never modify evidence** | **stay passive**: never interact with the subject |
| Lookups | CVEs by product and version | hash reputation (careful: sending a hash to VirusTotal can tip off the attacker) | almost none: every request leaves a trace |
| Map view | targets, services, findings | a **timeline** (supertimeline) | an **entity graph** |
| Built-in skills | nmap, nxc, web... | volatility, plaso, Zimmerman's tools, sleuthkit, tshark | sherlock, theHarvester, DNS and WHOIS... |

A profile is: the prompts, the skills, the phases, the shape of a finding,
extra redaction patterns, the web UI's main view and a few invariants.
Everything else is shared: watching tmux, triggers, the brain, the
catch-up, the git history, the web UI, the security.

#### Order

1. Make the engine take a profile, with nothing changed for pentest: the
   prompts, the phases and the shape of a finding become data.
2. Forensic first: it fits well. The work happens in a terminal
   (volatility, grep through logs, tshark, plaso), and the git history and
   the proof of what was done (hash chain included, see below) answer the
   chain of custody directly.
3. OSINT last, once there is a browser source (the HAR import or a proxy,
   see the HTTP proxies): most OSINT happens in a browser, and Paraclet
   would see little of it through tmux. It also handles **personal data**
   about real people, in the vault and sent to the model: redaction and a
   local model become central, with GDPR in the background.

#### Binaries and the flake

- Flake apps `pentest`, `forensic` and `osint` (`pentest` the default):
  the same package with a different default profile.
- Releases: either one binary with `--profile forensic` and symlinks
  `paraclet-forensic`, `paraclet-osint` (the profile read from the name it
  was called by), or a build matrix in CI for three independent archives
  (three times the build and the tests).
- Keep `paraclet-<version>-x86_64-linux.tar.gz` for pentest: renaming it
  `paraclet-pentest-...` would break the install links already out. Only
  add `paraclet-forensic-...` and `paraclet-osint-...`.
- Each profile needs its own end-to-end scenario with fake tool output:
  that is the real maintenance cost, more than the build.

### Sensei mode: learning with a writeup

`paraclet -w <file or URL>` (`--writeup`): Paraclet has the full solution
of a challenge, a retired Hack The Box machine for instance, and keeps it
to itself. Its goal is no longer to say what it would do but to train the
human: get them unstuck before frustration sets in, with hints that grow
only as needed, so they build a sound methodology, good reflexes and
critical thinking.

#### The real problem: leaks

A prompt that holds the writeup and says "don't reveal it" will not hold,
least of all with a small local model. And the surfaces are many: the
advice (NEXT STEPS alone is a spoiler), findings, the brain's notes in the
Brain tab, introspection, the Engagement tab's map (services not found
yet), the catch-up. The only real guarantee is containment: a model
cannot reveal what it never saw.

- **A preparation pass at the start** reads the writeup once and turns it
  into a path, saved in the engagement folder. Per stage (recon, foothold,
  user, privesc, root): the goal, the signs that it is reached (a port
  found, a credential, a file read, a command), a ladder of hints, and the
  known rabbit holes when the writeup names them.
- **At run time the coach sees only the current stage** and the hints
  already unlocked; the rest of the writeup never enters an advice prompt.
- **The brain, introspection and the catch-up never see the writeup**:
  they stay true to what the human actually found, so notes, findings and
  the map spoil nothing by construction.
- **A spoiler filter on the way out**, as a safety net: the sensitive
  items of later stages (passwords, paths, CVE names, vhosts) are known
  locally; an answer that holds one is cut or asked again.
- **Progress seen without the model**: Paraclet keeps local fingerprints
  of the writeup's items (a hash of the user's password, say); when one
  shows up in the terminal, before redaction, the stage is reached.
  Reliable and free.

#### Which kind of stuck

| Situation | Signal | Answer |
|---|---|---|
| Idle | nothing for N minutes | a question of method |
| Looping | the same command, the same errors | "what changes between your tries?" |
| Rabbit hole | time spent far from the expected stage | a gentle reframe, without saying where to go |
| Almost there | the right area, no click yet | a higher hint |
| Moving on | a stage reached | silence, or a short confirmation |

The focus timeline, commands with exit codes and the triggers already
give these signals.

#### The hint ladder

Per stage:

0. Silence: it watches. A good coach is quiet by default.
1. A question of method: "what haven't you enumerated yet?" Good on any
   machine: the reflex to build.
2. A direction: "the service on 8080 deserves a closer look".
3. A concept: "that version has a known kind of flaw around templates".
4. A technique or a tool: "look at SSTI, try `{{7*7}}`".
5. The step itself, as a last resort, always explained: why it works, how
   it could have been found.

Hints are pulled rather than pushed: an "I'm stuck" button in the web UI
(or a key) climbs one rung; on its own, Paraclet only offers rung 1 after
real stuckness, with a configurable patience. The answer format changes
too: CONTEXT, HYPOTHESIS and NEXT STEPS give the answer away; in sensei
mode it is an observation, a question, and the unlocked hint if any.

#### The writeup is one path, not the only one

Many machines have several paths, and unintended ones. If the human takes
another sound way, Paraclet does not drag them back: the coach tells "off
the writeup but plausible" from "rabbit hole", and asks rather than
corrects when unsure. Writeups can also be wrong or dated, or the machine's
address differs (the change of scope handles it).

#### Levelling up beyond one machine

- **A debrief** after each stage or at the end: what was well done, what
  was skipped (no full port scan, no UDP, no vhost enumeration), time in
  rabbit holes, hints used, then the writeup at last shown in full, with
  the other possible paths.
- **A learner profile across engagements**: the recurring weak spots
  ("always forgets vhosts", "never reads the JavaScript"), so the coach
  insists on them earlier on the next machine. The lessons vault exists;
  the memory across engagements is missing. Local, probably outside the
  engagement folder.

#### Reading the writeup

- Markdown, text, HTML (turned into text): directly.
- PDF: `pdftotext` (poppler) as a subprocess, one more dependency in the
  flake. Scanned PDFs without text are out of scope (no OCR).
- A URL: one GET through curl, refused with `--offline`. The URL is not a
  target, so the invariants hold.
- The writeup's screenshots (often commands) are lost: to document.
- Redaction would mask the machine's passwords before the preparation
  pass, which needs them to build the signs. For that pass only, they are
  a solution, not a client's secret: a clear rule is needed, and a local
  model is the natural fit.

#### Not to forget

- Hack The Box forbids writeups of **active** machines: the mode is for
  retired machines, one's own labs and finished CTFs. Say it in the docs,
  maybe at start.
- The mode stays explicit (`-w`), never turned on by itself.
- Cost: one preparation pass and a few coach passes, less than the normal
  mode since the coach is mostly silent.

#### First steps

1. The preparation pass: stages, signs, hint ladder.
2. A coach that only sees the current stage, a brain that never sees the
   writeup.
3. Hints on demand, plus a rung-1 nudge on real stuckness.
4. Progress detected locally, and the spoiler filter.
5. The debrief.

Then the learner profile.

Open questions:

- Hints pulled or pushed by default? Leaning to pulled, with only a nudge
  of method when stuck.
- The learner profile: per engagement or global to the person?
- May the learner see the prepared path without its hints ("stage 2/4:
  foothold")? Motivating, but already a light spoiler: it tells how many
  stages are left.

### Proof of what was done, at any time

Like Exegol's shell logging (`exegol start -l`, asciinema and `script`) and
its prompt that shows the date, time and time zone: when a client asks
whether we did X on their network, or to remember what we did on a given
day and hour, show it. Every command already has its start and end, to the
millisecond, in `runs/NNN/events.jsonl`; what is missing:

- **A faithful recording**: Paraclet gets every pane's raw output from
  tmux (`%output`); write it as an asciinema file (`.cast`) per pane and per
  run, replayable with `asciinema play`. Redacted by default (line by line,
  so a secret cut in two is still caught); the raw stream only as an
  explicit option (`[record] raw = true`), since it holds the client's
  credentials. Off by default (`[record] casts`).
- **Tamper evidence**: each journal line holds the hash of the previous
  one, and `paraclet verify` reports a line changed, removed or inserted;
  the head of the chain can be time-stamped when a run closes.
- **Going back in time**: a Journal view in the web UI, by day and hour,
  filtered by target, with the recording replayable; `paraclet export
  --from ... --to ... --target 10.10.11.42` to Markdown or HTML, to attach
  to an answer to the client.
- **The time zone** written in run.json, and every time shown with it.

### Ideas from Elastic Defend's Session View

[Session View](https://www.elastic.co/docs/solutions/security/investigate/session-view)
shows a Linux session as a process tree built from eBPF telemetry. Paraclet
only sees what the tmux terminals show (no eBPF or auditd agent: that would
need root on the attack box), but several of its ideas fit a pentest:

- **A tree by entry point, host and user.** When `ssh user@10.10.11.42`,
  `evil-winrm`, `docker exec` or a reverse shell (`nc -lvnp`) takes over a
  pane and the prompt turns into `www-data@target:~$`, the next commands run
  on that target, as that user. Read it from the prompt and file each
  command under host / user / entry point: "what I did on 10.10.11.42, as
  whom, and how I got in". For the report, and for the proof of what was
  done (above).
- **A badge when the user changes.** `$` turning into `#`, a `sudo -i` or a
  `su` that worked, `uid=0(root)` in an output: often the key moment of a
  pentest. Mark the command, maybe turn it into a finding ("root on X") with
  the command as its evidence.
- **Findings tied to the command that produced them**, not only to the
  analysis: one click shows the output holding the evidence, and the
  command carries a badge in the timeline.
- **Replay with previous / next command**, the progress bar marking the
  commands that printed something (with the asciinema recording above).
- **Noise hidden by default** (`cd`, `ls`, `clear`, typos), with a switch to
  show everything.
- **A search that highlights and unfolds** in the Journal view.

Their limits worth copying: output capped per process (512 KB by default,
`linux.advanced.tty_io.max_kilobytes_per_process`), and passwords typed at a
prompt never captured.
