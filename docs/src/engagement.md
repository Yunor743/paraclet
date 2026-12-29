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

Full example: [`engagement.example.md`](https://github.com/Yunor743/paraclet/blob/main/engagement.example.md).

```markdown
# Engagement: Lantern (Hack The Box)

## Scope
- Allowed: 10.10.11.42 (`lantern.htb`, `portal.lantern.htb`)
- Forbidden: everything else, especially 10.10.12.0/24 (other players)

## Goals
1. user.txt
2. root.txt
```

## Live reload and size

The file is read again every two seconds; a change reaches the next trigger
and the web UI's logs. If it becomes unreadable, the previous content is kept
and the error reported once. It takes about 18% of the message budget (more
when other sections leave room) and is cut in the middle when too long.

It is **redacted** like everything else: `password: Winter2024!` is sent
masked, though the local web UI's Engagement tab shows it in clear.

## Without an engagement file

Paraclet still works, but the model doesn't know the scope ("no engagement
file: scope unknown, be careful"), and `paraclet check` reminds you.
