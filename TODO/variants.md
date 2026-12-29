# Variants: forensic (DFIR) and OSINT

Paraclet is made for pentesters. The same project could serve other trades
of security: forensic analysts (DFIR) and OSINT investigators. The docs and
the slides already say these variants are planned.

## One engine, profiles, not forks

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

A profile is: the system prompts, the built-in skills, the phases, the
shape of a finding (its fields, its scale), extra redaction patterns,
the web UI's main view, the triggers' notable patterns and a few
invariants. Everything else is shared: watching tmux, the triggers, the
brain, the catch-up, the git history, the web UI, the security.

## Forensic (DFIR)

It fits well:

- the work happens in a terminal: volatility on a memory image, plaso and
  `psort` for a supertimeline, grep and jq through logs, tshark on a pcap,
  sleuthkit on a disk image, Zimmerman's tools through wine or on Windows;
- the advice changes nature: "this process has no parent and listens on
  4444: dump its memory", "the logon at 03:12 comes from a host you have
  not looked at", "you looked at the Security log but not Sysmon";
- findings are IOCs (hashes, IPs, domains, paths, registry keys) and
  timeline events; the Engagement view becomes a timeline;
- the chain of custody is answered by what exists or is planned: the git
  history of the engagement folder, and the proof of what was done with
  its hash chain (proof-of-work.md).

Its own invariants:

- **never modify evidence**: advice never suggests writing to an evidence
  image or mounting it read-write; a warning when a command would;
- **hash lookups leak**: a hash sent to a public service can tell the
  attacker they were found. Off by default, local sources first.

## OSINT

It fits badly as long as Paraclet only sees tmux:

- most OSINT happens in a browser; without a browser source (the HAR
  import or a proxy, see http-proxies.md) Paraclet would see a small part;
- it handles **personal data** about real people, in the vault and sent to
  the model: redaction (names, addresses, phone numbers, photos' metadata)
  and a local model become central, with GDPR in the background;
- its central invariant, stay passive, is hard to check from a terminal: a
  "follow" or a visit to a profile while logged in happens in the browser.

So OSINT comes last, after the HTTP source.

## Binaries and the flake

- Flake apps `pentest`, `forensic` and `osint`, `pentest` the default:
  the same package with a different default profile.
- Releases, two ways:
  - one binary with `--profile forensic`, and symlinks `paraclet-forensic`,
    `paraclet-osint` in the archive (the profile read from the name it was
    called by, like busybox);
  - or a build matrix in CI for three independent archives
    (`paraclet-forensic-<version>-x86_64-linux.tar.gz`...): three times the
    build and the tests.
- Keep `paraclet-<version>-x86_64-linux.tar.gz` for pentest: renaming it
  `paraclet-pentest-...` would break the install links already out. Only
  add the new ones.
- Each profile needs its own end-to-end scenario with fake tool output
  (a fake volatility, a fake plaso): that is the real maintenance cost,
  more than the build.

## Order

1. Make the engine take a profile, with nothing changed for pentest: the
   prompts, the phases, the shape of a finding and the main view become
   data.
2. The forensic profile.
3. OSINT, once there is a browser source.

## Open questions

- One documentation with a section per profile, or a site per variant?
- Does a finding's severity mean anything in DFIR, or is it a confidence
  and a stage of the kill chain?
