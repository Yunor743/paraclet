# TODO

Ideas for Paraclet, one line each; the details, the design and the open
questions are in [`TODO/`](TODO), one file per idea. Every integration stays
optional and off by default, Paraclet keeps working on its own, and it stays
read-only: an integration may read context or show what Paraclet says,
never act on a target.

## Integrations

- [herdr](TODO/herdr.md): show Paraclet in herdr's sidebar as one more
  agent, with its state (watching, analysing, new finding, needs you).
- [HTTP proxies](TODO/http-proxies.md): read the proxy's traffic and issues
  through one HTTP source, with Paraclet's own allowlist; Burp first, then a
  HAR import, then Caido; ZAP and Open Suite on demand.
- [BloodHound CE](TODO/bloodhound.md): attack paths from what was just
  obtained, through the CE API and Paraclet's own fixed queries, never
  Cypher from the model.
- [Files the tools write](TODO/tool-files.md): potfiles, `nmap -oX`,
  `certipy find -json` and others, read from disk with no network.
- [Reporting tools](TODO/reporting-tools.md): export the confirmed findings
  with their proof to Markdown, then SysReptor, Ghostwriter or PwnDoc, on
  demand.
- [C2 sessions](TODO/c2-sessions.md), later: open sessions of Sliver, Havoc
  or Metasploit as owned machines, read only.

## Active Directory

- [AD redaction](TODO/ad-redaction.md), first: Kerberos hashes, tickets,
  lone NT hashes, AES keys, passwords in `description` attributes.
- [A ledger of what was obtained](TODO/ledger.md): accounts, hashes,
  tickets, shells and machines owned, each with its proof, filled from the
  terminal; the base for BloodHound, the report and the map.

## Features

- [Sensei mode](TODO/sensei-mode.md): `-w <writeup>`, Paraclet knows the
  solution and trains the human with a ladder of hints, without leaking it.
- [Variants](TODO/variants.md): forensic (DFIR) and OSINT profiles on the
  same engine; flake apps and release archives per variant.
- [Proof of what was done](TODO/proof-of-work.md): asciinema recordings, a
  hash chain with `paraclet verify`, a Journal view and exports by time and
  target.
- [Ideas from Session View](TODO/session-view.md): commands filed by host,
  user and entry point, a badge when the user changes, findings tied to
  their command.
