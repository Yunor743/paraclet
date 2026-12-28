# Paraclet

<p align="center">
  <img src="docs/src/assets/paraclet.png" alt="Gravure : deux figures encapuchonnées côte à côte partagent un même halo rouge ; la seconde a une fente rouge à la place du visage" width="420">
</p>

<p align="center"><em>Celui qu'on appelle à ses côtés.</em></p>

Paraclet se tient derrière toi pendant un pentest ou un CTF. Il observe ta
session **tmux en lecture seule**, comprend ce que tu fais et, au bon moment,
demande à un modèle de langage ce qu'un pentester expérimenté ferait ensuite.
Ses conseils et ses constats s'affichent sur sa sortie standard et dans une
interface web locale, sur `http://127.0.0.1:6666`. Il ne tape jamais rien à ta
place, et il masque les secrets avant tout envoi au modèle.

## Lancer

Avec Nix :

```console
$ nix run github:Yunor743/paraclet -- -e engagement.md
```

Sans Nix, prends le binaire statique de la
[dernière release](https://github.com/Yunor743/paraclet/releases), puis :

```console
$ ./paraclet check                  # tmux, curl, modèle : tout est prêt ?
$ ./paraclet -e engagement.md       # dans un pane tmux, à côté de ton travail
```

Il faut tmux ≥ 3.2, curl et un modèle compatible OpenAI. Par défaut, c'est
Ollama en local avec `qwen2.5-coder:14b`.

## Documentation

Tout le reste est sur **<https://yunor743.github.io/paraclet/>** :
installation, configuration, marques de shell, interface web, sécurité et
développement. Les sources de la documentation sont dans [`docs/`](docs/src).
