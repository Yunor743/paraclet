# A ledger of what was obtained

During a pentest the human collects access: accounts, hashes, tickets,
shells on machines. Today Paraclet sees each of those moments in the
terminal but keeps no list of them. The findings say what is vulnerable,
not what is already owned.

## The idea

Paraclet keeps its own list of what was obtained, each entry with its
proof:

| What | Example | Proof |
|---|---|---|
| an account with its password | `CORP\svc_sql` | `nxc smb dc01 -u svc_sql -p ...` answering `[+]` |
| an account with a hash | `CORP\administrator` (NT) | the `secretsdump` line, the pane, the time |
| a ticket | TGT of `jdoe` | `getTGT.py` that worked, the `.ccache` path |
| a hash cracked | `jdoe` | the potfile line |
| admin on a machine | `ws01` | `(Pwn3d!)` in nxc's answer |
| a shell on a machine | `www-data@web01` | the prompt that changed (see session-view.md) |
| root or SYSTEM | `web01` | `uid=0(root)`, `nt authority\system` |

The secret itself stays masked: the ledger says *which* secret and where it
was seen, never its value.

## Why it is the base

- **Advice**: the model sees "you own svc_sql, jdoe's TGT and admin on
  ws01" instead of guessing it from scattered output. "You have a TGT for
  jdoe and never used it" is good advice.
- **BloodHound**: each new principal is the input of the path queries (see
  bloodhound.md).
- **The report**: what was compromised, when, how, in order: the attack
  narrative writes itself.
- **The Engagement tab**: an account that leads to a machine is a link on
  the map; owned machines can show as such.
- **Sensei mode**: what the learner obtained is the best measure of
  progress.

## How it fills

From the terminal, by Paraclet, with patterns it owns (like the triggers),
not by the model:

- nxc / crackmapexec: `[+] DOM\user:pass`, `[+] DOM\user:hash`,
  `(Pwn3d!)`;
- impacket: secretsdump sections, `getTGT.py` saving a ccache,
  `psexec.py`/`wmiexec.py` reaching a shell;
- evil-winrm reaching its prompt; ssh with a password that worked;
- hashcat and john: a potfile line (see tool-files.md);
- prompts that change user or host (see session-view.md).

The model may *propose* an entry it inferred (a brain tool that stages it,
like the other writes), and the human confirms. The human can add, edit
or remove an entry in the web UI: the ledger is theirs.

## Where it lives

- In the engagement folder (`ledger.json`), redacted, mode 600, in the git
  history like the findings.
- In the web UI: a "Ledger" view (accounts, machines, with their proof one
  click away), and owned machines on the Engagement map.
- In the analysis message: a short section "Obtained so far".

## What it must never do

- Hold a secret in clear. If the human wants to reuse a password, it is in
  their terminal, not in Paraclet.
- Act on an entry (try a password somewhere): Paraclet never touches a
  target.

## Steps

1. The data (`Obtained { kind, who, where, proof_cmd, pane, at_ms }`) and
   the patterns for nxc and impacket, with tests on real outputs.
2. The section in the analysis message.
3. The web UI view and the human's edits.
4. The brain tool that proposes an entry.

## Open questions

- Should an owned machine become a finding on its own ("admin on ws01"),
  with the command as evidence?
- Domain-joined accounts and local accounts of the same name on several
  machines: one entry or several?
