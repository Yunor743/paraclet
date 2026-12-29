# Paraclet - darks arts for augmented hackers

<p align="center">
  <img src="docs/src/assets/paraclet-gargoyle.png" alt="Stippled engraving in bone on black: a weeping gargoyle, one red tear running down its stone face, in front of a red halo and rays" width="440">
</p>

Paraclet stands behind you during a pentest or a CTF. It watches your tmux
session **read-only**, follows what you are doing and, at the right moment,
asks a language model what an experienced pentester would do next. Its advice
and findings show up on its standard output and in a local web UI at
`http://127.0.0.1:6660`. It never types anything for you, and it masks
secrets before anything is sent to the model. The one exception is off by
default: the suggester, which completes the command you are typing when you
press M-s. One line of the config, `opsec = "strict"` (or `permissive`,
`airgap`), decides what may leave your machine, and refuses the settings
that would break it.

It also keeps its own notes on the engagement, an Obsidian-style vault, and
when you step away it rereads everything and proposes attack paths you may
have missed. You rule each finding a true or false positive, and it listens.
When it spots a software version, it looks up its CVEs on securitycontext.com
(known exploited first), and the Engagement tab maps targets, services and
findings around one circle. Change the scope in the engagement file while it
runs (a box that was reset, new targets), and it offers to review what it
built on the old one; its folder keeps a local git history of every state.

## Run it

With Nix:

```console
$ nix run github:Yunor743/paraclet -- init -c paraclet.toml
$ nvim paraclet.toml # configure paraclet
$ nvim engagement.md # specify the scope and rules of the pentest

$ nix run github:Yunor743/paraclet -- -c paraclet.toml -e engagement.md
```

Without Nix, grab the static binary from the
[latest release](https://github.com/Yunor743/paraclet/releases), then:

```console
$ ./paraclet init -c paraclet.toml
$ nvim paraclet.toml # configure paraclet
$ nvim engagement.md # specify the scope and rules of the pentest

$ ./paraclet -c paraclet.toml -e engagement.md
```

Progress is saved as you go in `./paraclet.save/`: stop Paraclet whenever you
like, even for a week, and start it again from the same folder: it remembers
the engagement. Everything is recorded even when the model does not answer,
or when you run `--offline` on site: the catch-up rereads it later and
catches what was missed (`paraclet catchup`), and `paraclet webview-only`
shows a saved engagement read only.

You need tmux 3.2 or newer, curl and an OpenAI-compatible model. By default
that is Ollama running locally with `qwen2.5-coder:14b`. The models we
recommend are `mistral-5-nano`, `mistral-5-flash`,
`deepseek-v4.1-flash-1214` and `muse-glimmer-1.5`.

## Documentation

Everything else lives at **<https://yunor743.github.io/paraclet/>**:
installation, configuration, shell marks, web UI, the brain, security and
development.
The sources of the documentation are in [`docs/`](docs/src).
A presentation is in [`slides/`](slides/slides.md), also as a [PDF](slides/paraclet.pdf).

[Vibecoded in blood 🩸](https://blood-lang.org/)
