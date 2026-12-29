# Export to reporting tools

At the end of an engagement the findings go into a report, usually written
in a dedicated tool. Paraclet holds the findings with the human's
verdicts, notes, severities and the commands that prove them: copying
that by hand is lost time.

## The idea

Export the findings the human confirmed to SysReptor, Ghostwriter or
PwnDoc, with their evidence:

- title, severity, target;
- the human's verdict comment and notes;
- the proof: the command and its output (redacted), when it was run;
- the CVE and its references when the finding came from a lookup;
- the attack narrative from the ledger (what was obtained, in order).

## How

- A Markdown or JSON export first (`paraclet export --findings`), usable
  with any tool and in a report written by hand. That alone covers most of
  the need.
- Then a direct push to one tool's API, on demand: SysReptor (REST, an API
  token, popular and open source) is a good first.
- Only findings ruled **true positive** by default; false positives never.

## What it must never do

- Push anything without the human asking: an export is a button or a
  command, never automatic.
- Write anywhere else than the human's own tool. This writes, but to their
  tool, never to a target, so the invariants hold.
- Send a secret: what is exported was redacted before the disk.

## Open questions

- The report language: findings are in English; a report for a French
  client may need a translation pass (the model could do it, on demand).
- Severity scales differ (CVSS in SysReptor, custom in others): map
  Paraclet's severities, or let the human set CVSS per finding first?
