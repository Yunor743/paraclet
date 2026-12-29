# Skills and vulnerability intel

A skill is a short guide the model gets with its instructions, for one
situation it may meet. When the situation comes up, it follows the guide.

## Skills

Each skill is a markdown file with a small front matter:

```markdown
---
name: smb-null-session
description: An SMB service shows up.
---

Try a null session before anything else: `nxc smb HOST -u '' -p ''`.
...
```

`description` says **when** the skill applies; the body says **what to do**.
Paraclet adds every skill to the system prompt of the analyses and of
introspection (`paraclet prompt` shows them).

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
