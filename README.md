# Paraclet

<p align="center">
  <img src="docs/src/assets/paraclet-gargoyle.png" alt="Stippled engraving in bone on black: a weeping gargoyle, one red tear running down its stone face, in front of a red halo and rays" width="440">
</p>

Paraclet stands behind you during a pentest or a CTF. It watches your tmux
session **read-only**, follows what you are doing and, at the right moment,
asks a language model what an experienced pentester would do next. Its advice
and findings show up on its standard output and in a local web UI at
`http://127.0.0.1:6660`. It never types anything for you, and it masks
secrets before anything is sent to the model.

It also keeps its own notes on the engagement, an Obsidian-style vault, and
when you step away it rereads everything and proposes attack paths you may
have missed. You rule each finding a true or false positive, and it listens.
When it spots a software version, it looks up its CVEs on securitycontext.com
(known exploited first), and the Mission tab maps targets, services and
findings around one circle.

## Run it

With Nix, in one minute:

```console
$ nix run github:Yunor743/paraclet -- init -c paraclet.toml
$ nvim paraclet.toml # configure paraclet
$ nvim engagement.md # specify the scope and rules of the pentest

$ nix run github:Yunor743/paraclet -- -c paraclet.toml -e engagement.md
paraclet 0.1.1: tmux 3.5 (default server), model qwen2.5-coder:14b on 127.0.0.1:11434, web UI at http://127.0.0.1:6660
paraclet: watching session audit ($0)

[14:02:13] paraclet · command_finished · %3 (audit:recon)
CONTEXT: nmap scan finished on 10.10.11.42.
HYPOTHESIS: vsftpd 3.0.3 may accept anonymous login.
NEXT STEPS:
1. Try anonymous login: ftp anonymous@10.10.11.42
WARNING: 10.10.12.7 is out of scope.

  + [medium] vsftpd 3.0.3 exposed · 10.10.11.42:21
```

Without Nix, grab the static binary from the
[latest release](https://github.com/Yunor743/paraclet/releases), then:

```console
$ ./paraclet init                   # optional: writes ~/.config/paraclet/config.toml
$ ./paraclet check                  # tmux, curl, model: is everything ready?
$ ./paraclet -e engagement.md       # in a tmux pane, next to your work
```

Progress is saved as you go in `./paraclet.save/`: stop Paraclet whenever you
like, even for a week, and start it again from the same folder: it remembers
the engagement.

You need tmux 3.2 or newer, curl and an OpenAI-compatible model. By default
that is Ollama running locally with `qwen2.5-coder:14b`.

## Documentation

Everything else lives at **<https://yunor743.github.io/paraclet/>**:
installation, configuration, shell marks, web UI, the brain, security and
development.
The sources of the documentation are in [`docs/`](docs/src).
