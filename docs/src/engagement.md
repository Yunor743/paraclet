# Engagement file

The engagement file is free text (Markdown works well) that Paraclet puts
**at the top** of every message sent to the model. Think of it as your
mission letter: what you are allowed to touch, what you are looking for,
and what you have already figured out.

```console
$ paraclet -e engagement.md
```

or once and for all in the config:

```toml
[context]
engagement_path = "~/audits/lantern/engagement.md"
```

## What to put in it

- **The scope**, as precisely as you can: addresses, ranges, domain names,
  and what is explicitly forbidden. The system prompt asks the model to never
  suggest anything out of scope and to flag it under WARNING.
- **The goals**: flags, accounts, data to reach.
- **The constraints**: no denial of service, brute force limits, time
  windows, VPN address.
- **Your notes**: what you already saw or ruled out, so it is not suggested
  to you again.

A full example ships with the repository:
[`engagement.example.md`](https://github.com/Yunor743/paraclet/blob/main/engagement.example.md).

```markdown
# Engagement: Lantern (Hack The Box)

## Scope
- Allowed: 10.10.11.42 (`lantern.htb`, `portal.lantern.htb`)
- Forbidden: everything else, especially 10.10.12.0/24 (other players)

## Goals
1. user.txt
2. root.txt
```

## Live reload

Paraclet reads the file again every two seconds. A change is picked up by the
next trigger and shows up in the feed of the web UI. If the file becomes
unreadable, the previous content is kept and the error is reported once.

## Size and redaction

The file counts toward the message budget (about 18% by default, more when
the other sections leave room). A file that is too long gets cut in the
middle.

It goes through **redaction** like everything else: a password written in
your notes (`password: Winter2024!`) is sent masked. It stays readable in
plain text in the Engagement tab of the local web UI.

## Without an engagement file

Paraclet still works, but the model doesn't know the scope: the section is
replaced with "no engagement file: scope unknown, be careful".
`paraclet check` reminds you about it.
