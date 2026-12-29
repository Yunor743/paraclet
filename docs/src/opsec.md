# OPSEC levels

What may leave your machine depends on the engagement. A Hack The Box
machine at night and a bank's internal network do not call for the same
care, and a dozen settings decide it: redaction, the web tools, the CVE
lookups, the suggester, the model's address, the web UI's password. One
line at the top of the config sets them all:

```toml
opsec = "strict"   # permissive, standard, strict, airgap

[tmux]
...
```

It goes **before the first `[section]`**: TOML would read it as part of the
section above it otherwise, and Paraclet refuses it there.

## The four levels

| | `permissive` | `standard` | `strict` | `airgap` |
|---|---|---|---|---|
| For | a lab, a CTF | the defaults | a real client | nothing may leave |
| Redaction | on, may be turned off | on, may be turned off | **forced on** | **forced on** |
| `websearch` | **on** | off | only through your SearXNG | refused |
| `webfetch` | **on** | off | refused | refused |
| CVE lookups | on | on | on | **off** (refused unless local) |
| Suggester (unredacted) | allowed | allowed | only with a local model | allowed (the model is local) |
| Model (`[llm] base_url`) | anywhere | anywhere | anywhere | **local only** |
| Web UI password | optional | optional | **required** | **required** |

`standard` is the default, and changes nothing: Paraclet behaves as it did
before levels existed.

- **`permissive`** turns on what a lab does not need to hide: `websearch`
  and `webfetch`. Nothing else changes: redaction stays on unless you turn
  it off.
- **`strict`** is for a real client. Secrets are always masked, nothing
  reads pages on third-party sites, searches only go through your own
  SearXNG, the suggester only runs with a model on your machine or your
  network (it sends the screen unredacted), and the web UI, which shows your
  terminals in clear, needs a password. The CVE lookups stay: they send a
  product, its vendor and a version, nothing else
  ([details](skills.md)).
- **`airgap`** is `strict`, and nothing leaves but to a local model: the
  model on this machine or the local network, no CVE lookups, no web tools
  at all.

A **local** address is `localhost`, `::1`, or a loopback or private IPv4
address (`127.x`, `10.x`, `172.16.x` to `172.31.x`, `192.168.x`), written
as such in the URL. A name such as `ollama.lan` does not count: it could
resolve anywhere.

## Defaults, then a cap

A level does two things:

1. **It moves the defaults** of the settings your config does not write.
   `permissive` turns the web tools on, `airgap` turns the CVE lookups off.
   What you write wins: `opsec = "permissive"` with `webfetch = false`
   keeps `webfetch` off.
2. **It caps** (`strict` and `airgap` only). A setting that loosens past
   the level is **an error at startup**, with its reason, never silently
   replaced:

```console
$ paraclet -c paraclet.toml
paraclet: [tools] webfetch is above opsec "strict": it reads pages on third-party sites (or lower opsec)
```

Tightening is always allowed: `intel.enabled = false` under `standard`, or
`websearch = false` under `permissive`.

Why refuse rather than override? If the level quietly replaced your
setting, you would believe a tool runs when it does not. If your setting
quietly won, an old config could break the level without anyone seeing
it. An error tells you both what and why, and what runs is what the config
says.

The command line is capped too: `--no-redact` is refused under `strict` and
`airgap`, and so is a web UI without a password (give one with `[web]
password_env` or `-p`, or run with `--no-web`). `--no-intel`, `--no-web` and
`--offline` only tighten, so they always work.

## The config only

The level is read from the config, and from nowhere else. An `OPSEC:` line
in the engagement file is just text for the model: it changes no setting.
The config is the file you control on your machine; the engagement file
travels, gets copied from a template, is edited during the work. What may
leave the machine stays in your hands.

Keep one config per kind of work if you switch often:

```console
$ paraclet -c ~/.config/paraclet/htb.toml      # opsec = "permissive"
$ paraclet -c ~/.config/paraclet/client.toml   # opsec = "strict"
```

## Seeing what leaves

The startup banner says it, from the config as it runs:

```console
paraclet 0.2.2: tmux 3.8 (default server), model deepseek/deepseek-v4.1-flash-1214 on openrouter.ai, web UI at http://127.0.0.1:6660 (password protected)
paraclet: opsec strict: leaves the machine: the model calls to openrouter.ai, CVE lookups to api.securitycontext.com
```

```console
paraclet: opsec airgap: nothing leaves the machine
```

`paraclet check` prints the same line, and the web UI shows the level in its
status bar. With `--offline`, nothing leaves whatever the level.

## Which one?

- **Hack The Box, a CTF, your own lab:** `permissive`. Nothing is at stake,
  and the web tools help the brain.
- **A real client, with a contract that lets you use a hosted model:**
  `strict`. Read the contract on searches: if third parties are forbidden,
  keep `websearch` off or point it at your own SearXNG, and put the client's
  names in `[tools] blocked_terms`.
- **A contract that forbids anything leaving, or a closed network:**
  `airgap`, with Ollama, llama.cpp or vLLM on your machine or a box of
  yours on the network.
- **Unsure:** `strict`. It refuses what is doubtful and tells you why.

`airgap` is not `--offline`. `--offline` calls no model at all: everything
is recorded, and `paraclet catchup` reviews it later. `airgap` keeps the
live advice, from a local model.

## What it does not do

- It checks addresses, not where a name resolves, nor what a local box does
  next: an Ollama on `192.168.1.20` that forwards to a cloud API is your
  business.
- Redaction stays a best effort at every level ([limitations](limitations.md)):
  `strict` makes sure it is on, not that it catches everything.
- It knows Paraclet's own traffic only. Your tools, your browser, your VPN
  are outside its view.
