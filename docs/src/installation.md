# Installation

Paraclet needs **tmux 3.2+**, **curl**, an **x86-64-v3** CPU (Haswell, Zen
or newer) and, except for `state` and `prompt`, a model behind an
OpenAI-compatible API (Ollama, llama.cpp, vLLM, OpenRouter...).

## NixOS and Nix

The repository is a flake, packaged with tmux and curl in its `PATH`:

```console
$ nix run github:Yunor743/paraclet -- -e engagement.md
$ nix profile install github:Yunor743/paraclet
```

Or in a NixOS (or Home Manager) configuration:

```nix
{
  inputs.paraclet.url = "github:Yunor743/paraclet";

  outputs = { nixpkgs, paraclet, ... }: {
    nixosConfigurations.machine = nixpkgs.lib.nixosSystem {
      system = "x86_64-linux";
      modules = [
        ({ ... }: {
          environment.systemPackages = [ paraclet.packages.x86_64-linux.default ];
        })
      ];
    };
  };
}
```

The build runs offline in the Nix sandbox, tests included.

## Other distributions: static binary

Each release ships a static (musl) binary:

```console
$ VERSION=0.2.1
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ sha256sum -c paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ tar -xzf paraclet-$VERSION-x86_64-linux.tar.gz
$ install -m 755 paraclet-$VERSION-x86_64-linux/paraclet ~/.local/bin/
```

Install tmux and curl with your package manager. The archive also holds
`config.example.toml`, `engagement.example.md` and the fonts' license. To
build it yourself: `nix build github:Yunor743/paraclet#release`.

## From source

```console
$ git clone https://github.com/Yunor743/paraclet
$ cd paraclet
$ nix develop
$ blood build -o paraclet
```

The development shell brings the Blood toolchain, Clang, tmux, curl, socat
and mdBook. Without Nix: the Blood 0.0.25 toolchain
([blood-lang.org](https://blood-lang.org)), Clang 16+, then
`blood pkg fetch && blood build -o paraclet`.

## Check your setup

```console
$ paraclet check
ok  paraclet 0.2.1: no config file, using defaults
ok  tmux 3.5
ok  tmux server (default server): 2 session(s): audit, notes
ok  engagement: no file configured, the model won't know the scope (option -e)
ok  redaction: on
ok  curl: curl 8.11.1 (x86_64-pc-linux-gnu) ...
ok  model qwen2.5-coder:14b on 127.0.0.1:11434: API reachable
ok  web UI: http://127.0.0.1:6660 available
```

`check` sends nothing to the model: it only calls `GET /models`.
