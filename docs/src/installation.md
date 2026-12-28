# Installation

At runtime, Paraclet needs:

- **tmux 3.2 or newer** (control clients use `attach-session -f ignore-size`);
- **curl**, which carries the requests to the model;
- an **x86-64-v3** CPU (Intel Haswell, AMD Zen or newer), the default target
  of the Blood compiler;
- a model reachable through an OpenAI-compatible API (Ollama, llama.cpp,
  vLLM, OpenRouter...), except for `paraclet state` and `paraclet prompt`.

## NixOS and Nix

The repository is a flake. To try it without installing anything:

```console
$ nix run github:Yunor743/paraclet -- --help
$ nix run github:Yunor743/paraclet -- -e engagement.md
```

The package is wrapped with tmux and curl in its `PATH`. To install it in
your profile:

```console
$ nix profile install github:Yunor743/paraclet
```

Or in your NixOS (or Home Manager) configuration, by adding the flake to your
inputs:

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

The build runs fully offline in the Nix sandbox, tests included (see
[Development](development.md)).

## Other Linux distributions: static binary

Each release ships an archive with a **static binary** (musl) that does not
depend on any system library:

```console
$ VERSION=0.1.1
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ sha256sum -c paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ tar -xzf paraclet-$VERSION-x86_64-linux.tar.gz
$ install -m 755 paraclet-$VERSION-x86_64-linux/paraclet ~/.local/bin/
```

Install tmux and curl with your distribution's package manager
(`apt install tmux curl`, `dnf install tmux curl`, `pacman -S tmux curl`...).

The archive also contains `config.example.toml`, `engagement.example.md` and
the license of the fonts embedded in the web UI.

To build this archive yourself (from any machine with Nix):

```console
$ nix build github:Yunor743/paraclet#release
$ ls result/
paraclet-0.1.1-x86_64-linux.tar.gz  paraclet-0.1.1-x86_64-linux.tar.gz.sha256
```

## From source

With Nix, the development shell brings everything (Blood toolchain, Clang,
tmux, curl, socat, mdBook):

```console
$ git clone https://github.com/Yunor743/paraclet
$ cd paraclet
$ nix develop
$ blood build -o paraclet
$ ./paraclet --version
```

Without Nix, install the Blood 0.0.25 toolchain (see
[blood-lang.org](https://blood-lang.org)) and Clang 16 or newer, then run
`blood pkg fetch && blood build -o paraclet`.

## Check your setup

```console
$ paraclet check
ok  paraclet 0.1.1: no config file, using defaults
ok  tmux 3.5
ok  tmux server (default server): 2 session(s): audit, notes
ok  engagement: no file configured, the model won't know the scope (option -e)
ok  redaction: on
ok  curl: curl 8.11.1 (x86_64-pc-linux-gnu) ...
ok  model qwen2.5-coder:14b on 127.0.0.1:11434: API reachable
ok  web UI: http://127.0.0.1:6660 available
```

`check` sends nothing to the model: it only calls `GET /models`.
