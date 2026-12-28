# Paraclet

<p align="center">
  <img src="docs/src/assets/paraclet-shroud.png" alt="Red stamp on black: a holy shroud bearing a bleeding face, framed by a gothic arch, with the inscription S · PARACLETVS · ORA · PRO · NOBIS above the name Paraclet" width="440">
</p>

<p align="center"><em>The one you call to your side.</em></p>

Paraclet stands behind you during a pentest or a CTF. It watches your tmux
session **read-only**, follows what you are doing and, at the right moment,
asks a language model what an experienced pentester would do next. Its advice
and findings show up on its standard output and in a local web UI at
`http://127.0.0.1:6666`. It never types anything for you, and it masks
secrets before anything is sent to the model.

## Run it

With Nix:

```console
$ nix run github:Yunor743/paraclet -- -e engagement.md
```

Without Nix, grab the static binary from the
[latest release](https://github.com/Yunor743/paraclet/releases), then:

```console
$ ./paraclet check                  # tmux, curl, model: is everything ready?
$ ./paraclet -e engagement.md       # in a tmux pane, next to your work
```

You need tmux 3.2 or newer, curl and an OpenAI-compatible model. By default
that is Ollama running locally with `qwen2.5-coder:14b`.

## Documentation

Everything else lives at **<https://yunor743.github.io/paraclet/>**:
installation, configuration, shell marks, web UI, security and development.
The sources of the documentation are in [`docs/`](docs/src).
