# Ideas from Elastic Defend's Session View

[Session View](https://www.elastic.co/docs/solutions/security/investigate/session-view)
shows a Linux session as a process tree built from eBPF telemetry: who ran
what, from which entry point, as which user, with the output replayable.
Paraclet only sees what the tmux terminals show (no eBPF or auditd agent:
that would need root on the attack box, and would see the attack box, not
the targets), but several of its ideas fit a pentest well.

## A tree by entry point, host and user

When `ssh user@10.10.11.42`, `evil-winrm`, `docker exec`, `psexec.py` or a
reverse shell (`nc -lvnp 4444` catching a connection) takes over a pane,
and the prompt turns into `www-data@target:~$` or `PS C:\Users\svc>`, the
next commands run **on that target, as that user**. Paraclet can read it:

- the command that opened the session (ssh, evil-winrm, nc...) gives the
  entry point and often the host;
- the new prompt gives the user and the host (`user@host`, `PS C:\...`,
  `C:\Windows\system32>`), and the nested-shell detection already knows
  when a shell takes over the screen;
- the session ends when the outer prompt comes back.

Each command is then filed under host / user / entry point: "what I did on
10.10.11.42, as whom, and how I got in". For the report, for the ledger
(a shell is something obtained, see ledger.md), and for the proof of what
was done (proof-of-work.md). The model also stops confusing commands run
on the attack box with commands run on the target.

## A badge when the user changes

`$` turning into `#`, a `sudo -i` or a `su` that worked, `uid=0(root)` or
`nt authority\system` in an output: often the key moment of a pentest.
Mark the command, add it to the ledger, maybe turn it into a finding ("root
on web01") with the command as its evidence, for the human to confirm.

## Findings tied to the command that produced them

Today a finding is tied to the analysis that raised it. Tie it to the
command too: one click shows the output holding the evidence, and the
command carries a badge in the timeline. The report gets its proof for
free.

## Replay with previous / next command

With the asciinema recording (proof-of-work.md): jump from command to
command, the progress bar marking the commands that printed something, and
the ones that raised a finding.

## Noise hidden by default

`cd`, `ls`, `clear`, `pwd`, typos (exit code 127): hidden in the timeline
and the journal by default, with a switch to show everything. The model
already gets a budget; this is for the human's eyes.

## A search that highlights and unfolds

In the Journal view: search the commands and their outputs, highlight the
matches, unfold the commands around them.

## Their limits worth copying

- Output capped per process (512 KB by default,
  `linux.advanced.tty_io.max_kilobytes_per_process`): a `cat` of a huge
  file should not fill the journal. Paraclet caps already; check the caps
  are per command and visible ("output cut at ...").
- Passwords typed at a prompt never captured: tmux does not see what is
  not echoed, keep it that way.

## Order

1. Reading the session from the prompt (host, user, entry point): it
   improves the advice at once.
2. The badge when the user changes, and the ledger entry.
3. Findings tied to their command.
4. The rest with the Journal view.
