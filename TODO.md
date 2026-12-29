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

### Burp MCP

[Burp MCP](https://portswigger.net/burp/documentation/desktop/tools/burp-mcp)
lets an agent talk to Burp Suite. It is built into Burp Suite Professional;
an older open-source extension,
[PortSwigger/mcp-server](https://github.com/PortSwigger/mcp-server), does the
same through an extension and listens on `127.0.0.1:9876` by default.

- Read the proxy history and the issues Burp found, so analyses see the web
  side of the engagement and not just the terminal.
- Use read tools only: no request sent from Paraclet, no scan started.
- Mask secrets in what comes from Burp (cookies, tokens, Authorization
  headers) with the same redaction as the terminal, before anything reaches
  the model.
- Keep the engagement scope as the filter: ignore traffic to hosts out of
  scope.

## Ideas and potential features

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
