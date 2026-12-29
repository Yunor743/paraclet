# Engagement file

Free text (Markdown works well) placed **at the top** of every message to the
model: your mission letter.

```console
$ paraclet -e engagement.md
```

or in the config:

```toml
[context]
engagement_path = "~/audits/lantern/engagement.md"
```

## What to put in it

- **The scope**, precisely: addresses, ranges, domains, and what is
  forbidden. The model is told to suggest nothing out of scope and to flag
  it under WARNING.
- **The goals**: flags, accounts, data to reach.
- **The constraints**: no denial of service, brute force limits, time
  windows, VPN address.
- **Your notes**: what you already saw or ruled out.

What Paraclet may send out is not set here: an `OPSEC:` line is read by the
model like the rest, and changes no setting. The level lives in the config,
`opsec = "strict"` ([OPSEC levels](opsec.md)).

Full example: [`engagement.example.md`](https://github.com/Yunor743/paraclet/blob/main/engagement.example.md).

```markdown
# Engagement: Lantern (Hack The Box)

## Scope
- Allowed: lantern.htb = portal.lantern.htb = 10.10.11.42 (one machine)
- Forbidden: everything else, especially 10.10.12.0/24 (other players)

## Goals
1. user.txt
2. root.txt
```

## How Paraclet reads the scope

The model reads the whole file as you wrote it. Paraclet also reads the
scope out of it, line by line, for the web UI's Engagement tab and to notice
when the scope changes:

- **Addresses and ranges** (`10.10.11.42`, `10.10.11.0/24`) count on every
  line; **domains** (`lantern.htb`) only on a line that looks like a list
  item or names a scope, a target, a host, a domain, a range or a network.
  A URL, `user@host` or `host:port` gives its host.
- A line that says **out of scope**, excluded, forbidden, do not
  touch/test/attack or off limits puts its hosts out of scope.
- A line about **your own side** (VPN, tun0, LHOST, my IP, attack box,
  listener) gives no target: `- VPN: tun0, 10.10.14.7` stays out of it.
- **`a = b`**: one machine with several names. `cap.htb = 10.129.12.218`
  makes one target in the Engagement tab, not two.
- **`old -> new`** (or `=>`, `→`): the machine changed address, like a Hack
  The Box machine that was reset. `10.129.12.180 -> 10.129.12.218`: the old
  address is no target any more, and what was found on it goes with the
  machine.

```markdown
## Scope
- Target: cap.htb = 10.129.12.218
- 10.129.12.180 -> 10.129.12.218 (the box was reset)
- Out of scope: 10.129.12.7
- VPN: tun0, 10.10.14.7
```

The web UI's Engagement file tab (Miscellaneous) shows the scope as Paraclet read
it, under the path of the file: check there that it reads what you meant.

## Changing it while Paraclet runs

The file is read again every two seconds; a change reaches the next trigger
and the web UI's logs. If it becomes unreadable, the previous content is kept
and the error reported once.

What happens next depends on what you changed:

- **A small edit** (a note, a constraint, prose around the same hosts):
  nothing more. The new text goes with the next passes.
- **A change of scope** (a target added, removed or excluded, a machine that
  changed address, names that turn out to be one machine): Paraclet waits
  until the file has stayed still for `[scope] settle_secs` (30 seconds: an
  editor saves several times), then the web UI asks whether to **review the
  engagement** with the new scope, or keep it as it is.

The review is a pass of the brain (see [The brain](brain.md#scope-review)):
the model rereads the findings and its notes against the new scope, moves
findings to the name their machine goes by now, archives the notes the
change made wrong (a "dead end" that was only one because of the old
scope), and decides whether the **whole recorded engagement** must be
reread: yes when the scope grew (what you did may hold work on the new
targets, set aside as out of scope at the time), no when only names or
addresses changed. If so, the catch-up rereads everything, from the start.
The folder's history (see [The engagement folder's history](security.md#the-engagement-folders-history))
gets a checkpoint before the review and after it.

`[scope] review = "auto"` starts the review without asking, `"off"` takes
the new scope as it is. An edit made while Paraclet was stopped is weighed
at the next start, the same way. A review waits for the model: offline, or
with the model down, it runs once the model answers.

## Size and secrets

The file takes about 18% of the message budget (more when other sections
leave room) and is cut in the middle when too long.

It is **redacted** like everything else: `password: Winter2024!` is sent
masked, though the local web UI's Engagement file tab shows it in clear.

## Without an engagement file

Paraclet still works, but the model doesn't know the scope ("no engagement
file: scope unknown, be careful"), and `paraclet check` reminds you.
