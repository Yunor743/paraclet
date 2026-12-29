# Proof of what was done, at any time

A client asks: "did you scan 10.0.4.0/24 on Tuesday around 15:00? Our
production went down." Or the pentester needs to remember what they did on
a given day and hour, for the report or a dispute. Exegol answers part of
this with its shell logging (`exegol start -l`, asciinema and `script`) and
a prompt that shows the date, time and time zone.

Paraclet already records a lot: every command with its start and end to
the millisecond, its pane, its exit code and its output, in
`runs/NNN/events.jsonl`, redacted. What is missing is the faithful
recording, the evidence that the record was not edited, and a way to go
back in time.

## A faithful recording

Paraclet gets every pane's raw output from tmux (`%output` in control
mode). Write it as an asciinema file (`.cast`) per pane and per run,
replayable with `asciinema play` or in the web UI.

- **Redacted by default**, line by line, so a secret split across two
  `%output` chunks is still caught (redact once a line is complete, with a
  short delay for lines that never end).
- **The raw stream only as an explicit option** (`[record] raw = true`),
  since it holds the client's credentials; written mode 600, never in the
  git history.
- **Off by default** (`[record] casts`): it grows fast (a long nmap or a
  verbose tool).
- Full-screen programs (vim, less, htop) are part of the stream: asciinema
  replays them as they were.

## Tamper evidence

A record you can edit proves little. Make every edit visible:

- each journal line holds the hash of the previous one (a hash chain);
- `paraclet verify` walks the chain and reports a line changed, removed or
  inserted, and where;
- when a run closes, the head of the chain can be time-stamped (an RFC 3161
  time-stamping authority, or simply the hash given to the client), which
  proves the record existed at that time;
- the casts' hashes go in the chain too.

The engagement folder's git history already helps (every state of the
findings), but git history can be rewritten: the chain plus a time stamp
is the stronger proof.

## Going back in time

- **A Journal view** in the web UI: by day and hour, filtered by target,
  pane or user, every command with its output, and the recording
  replayable from that moment.
- **`paraclet export --from ... --to ... --target 10.10.11.42`** to Markdown
  or HTML: what was run against that host in that window, with times and
  outputs, ready to attach to an answer to the client.
- **The time zone** written in `run.json`, and every time shown with it:
  "15:02" means nothing to a client in another time zone; "15:02 UTC+1"
  does.

## What it must never do

- Record a password typed at a prompt that does not echo (tmux never sees
  it anyway: keep it that way, no key logging).
- Ship the raw stream anywhere: it stays on the attack box.

## Steps

1. The time zone in `run.json` and in every time shown.
2. The hash chain and `paraclet verify`.
3. The `.cast` recording, redacted.
4. The export.
5. The Journal view.

## Open questions

- Should the chain head be sent to a public time-stamping authority (a
  network call that leaks only a hash), or left to the human?
- How long to keep casts: per engagement, or with a size limit?
