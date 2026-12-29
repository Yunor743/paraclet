# Skills and vulnerability intel

A skill is a short guide the model gets with its instructions, for one
situation it may meet. When the situation comes up, it follows the guide.

## Skills

Each skill is a markdown file with a small front matter:

```markdown
---
name: smb-null-session
description: An SMB service shows up.
triggers: smb, 445, nxc, smbclient
---

Try a null session before anything else: `nxc smb HOST -u '' -p ''`.
...
```

`description` says **when** the skill applies; the body says **what to do**.

**Live analyses** have no tool to load a guide, so the guides go in their
system prompt, and every guide costs tokens on every call. `triggers` keeps
that in check: a skill with triggers only joins a live analysis whose
context mentions one of them, as a whole word, in any case (`445` matches
`port 445`, not `14455`). A skill without triggers is always there. Keep
triggers to what really signals the situation.

**Learning and introspection** get only each skill's name and situation, and
load a guide when they need it with their `skill` tool, triggers or not
(see [Brain](brain.md#tools)). `paraclet prompt` shows what a live analysis
would get now.

`passes` keeps a skill to some passes: `live` (the analyses), `learn`
(learning and catch-up), `introspect`. `passes: introspect` makes a guide
for the introspection only; without `passes`, a skill is for all of them.

- **Built-in skills** live in [`skills/`](https://github.com/Yunor743/paraclet/tree/main/skills)
  in the repository and are embedded in the binary.
- **Your own** go in `~/.config/paraclet/skills/` (or `[skills] dir`). A file
  with the name of a built-in skill replaces it; a file without a
  description is skipped with a warning.
- **This engagement's own** go in `paraclet.save/skills/` (created with a
  README that shows the format, and is not itself a skill), read when
  Paraclet starts. They replace yours and the built-in ones of the same
  name: the rules of one client, the quirks of one network.
- `[skills] disabled = ["vulnerability-lookup"]` leaves skills out, and
  `enabled = false` turns them all off.

The Workspace tab of the [web UI](web-ui.md) shows every skill in use, with
its guide and where it comes from; the Introspection tab lists them too.

## Methodology lookup

For the introspection only (`passes: introspect`): that is where attack
paths are planned, and where the web tools are. It points the model at the
reference methodologies first, the one that fits the target:

- **OWASP WSTG** for a web application or an API, by test id (`WSTG-ATHN-03`);
- **HackTricks** for a network service, a host, privilege escalation;
- **PayloadsAllTheThings** for payloads and filter bypasses;
- **The Hacker Recipes** for Active Directory, Kerberos, NTLM, ADCS.

With the web tools on (`[tools] webfetch`, `websearch`, off by default), the
introspection reads the relevant page first, and searches the web more
broadly only when none of them covers the case. Either way, its hypotheses
cite the exact section (`WSTG-ATHN-04`, "HackTricks: pentesting-snmp") so
you can open it.

## The first skill: vulnerability lookup

When the model knows a piece of software and its version (a banner,
`nmap -sV`, a `--version`, an HTTP header, a lockfile), it asks for a lookup
in its data block:

```json
"lookups": [{"product": "vsftpd", "vendor": "", "version": "2.3.4", "target": "10.10.11.42:21"}]
```

Paraclet asks [securitycontext.com](https://securitycontext.com), a free API
by ProjectDiscovery, for the CVEs of that version, on a worker of its own:

- **Known exploited (CISA KEV) and critical CVEs become findings**, with
  CVSS, EPSS, public exploits and the nuclei template to confirm them. A
  version only matched through ranges gives a `hypothesis`, not a finding of
  that severity.
- Every answer goes back to the model as section 9 of the context: it reads
  KEV first, then critical, then high with an exploit, and says how to
  confirm before exploiting (a version match is not proof: backports,
  modules, settings).
- Answers are kept in `paraclet.save/intel.json`, so a lookup is not asked
  twice (again after 7 days). The Introspection tab lists them.

**Only the product, its vendor and the version leave your machine**, never a
host, an address or anything from your terminals. The anonymous API allows
60 requests a minute; Paraclet stays under it and under `[intel]
max_per_hour`. `--no-intel` or `[intel] enabled = false` turns lookups off,
and a dry run never makes them. See [Configuration](configuration.md#intel).
