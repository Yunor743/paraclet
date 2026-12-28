# Installation

Paraclet a besoin, à l'exécution, de :

- **tmux 3.2 ou plus récent** (les clients de contrôle utilisent
  `attach-session -f ignore-size`) ;
- **curl**, qui transporte les requêtes vers le modèle ;
- un processeur **x86-64-v3** (Intel Haswell, AMD Zen ou plus récents) :
  c'est la cible par défaut du compilateur Blood ;
- un modèle accessible par une API compatible OpenAI (Ollama, llama.cpp, vLLM,
  OpenRouter…), sauf pour `paraclet state` et `paraclet prompt`.

## NixOS et Nix

Le dépôt est un flake. Pour un essai sans rien installer :

```console
$ nix run github:Yunor743/paraclet -- --help
$ nix run github:Yunor743/paraclet -- -e engagement.md
```

Le paquet est enveloppé avec tmux et curl dans son `PATH`. Pour l'installer
dans ton profil :

```console
$ nix profile install github:Yunor743/paraclet
```

Ou dans la configuration NixOS (ou Home Manager), en ajoutant le flake à tes
entrées :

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

Le build se fait entièrement hors ligne dans le bac à sable de Nix, tests
compris (voir [Développement](developpement.md)).

## Autres distributions Linux : binaire statique

Chaque version publie une archive contenant un **binaire statique** (musl), qui
ne dépend d'aucune bibliothèque du système :

```console
$ VERSION=0.1.0
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz
$ curl -LO https://github.com/Yunor743/paraclet/releases/download/v$VERSION/paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ sha256sum -c paraclet-$VERSION-x86_64-linux.tar.gz.sha256
$ tar -xzf paraclet-$VERSION-x86_64-linux.tar.gz
$ install -m 755 paraclet-$VERSION-x86_64-linux/paraclet ~/.local/bin/
```

Installe tmux et curl avec le gestionnaire de paquets de ta distribution
(`apt install tmux curl`, `dnf install tmux curl`, `pacman -S tmux curl`…).

L'archive contient aussi `config.example.toml`, `engagement.example.md` et la
licence des polices embarquées dans l'interface web.

Pour produire cette archive soi-même (depuis n'importe quelle machine avec Nix) :

```console
$ nix build github:Yunor743/paraclet#release
$ ls result/
paraclet-0.1.0-x86_64-linux.tar.gz  paraclet-0.1.0-x86_64-linux.tar.gz.sha256
```

## Depuis les sources

Avec Nix, le shell de développement fournit tout (toolchain Blood, Clang,
tmux, curl, socat, mdBook) :

```console
$ git clone https://github.com/Yunor743/paraclet
$ cd paraclet
$ nix develop
$ blood build -o paraclet
$ ./paraclet --version
```

Sans Nix, installe la toolchain Blood 0.0.25 (voir
[blood-lang.org](https://blood-lang.org)) et Clang 16 ou plus récent, puis
`blood pkg fetch && blood build -o paraclet`.

## Vérifier l'installation

```console
$ paraclet check
ok  paraclet 0.1.0 : aucun fichier de configuration, valeurs par défaut
ok  tmux 3.5
ok  serveur tmux (serveur par défaut) : 2 session(s) : audit, notes
ok  engagement : aucun fichier configuré : le modèle ne connaîtra pas le scope (option -e)
ok  redaction : active
ok  curl : curl 8.11.1 (x86_64-pc-linux-gnu) …
ok  modèle qwen2.5-coder:14b sur 127.0.0.1:11434 : API joignable
ok  interface web : http://127.0.0.1:6666 disponible
```

`check` n'envoie rien au modèle : il interroge seulement `GET /models`.
