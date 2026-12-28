# Paraclet

<figure class="gravure">
  <img src="assets/paraclet-icone.png" alt="Gravure : une figure encapuchonnée, un œil dans le vide de la capuche, un cœur rouge sur la poitrine, sept lances en couronne">
  <figcaption>Celui qu'on appelle à ses côtés.</figcaption>
</figure>

Paraclet se tient derrière toi pendant un pentest ou un CTF. Il observe ta
session tmux **en lecture seule**, comprend ce que tu fais (le terminal que tu
regardes, les commandes qui se terminent, ce qu'elles affichent) et, au bon
moment, demande à un modèle de langage ce qu'un pentester expérimenté ferait
ensuite.

Ses conseils arrivent de deux façons :

- **sur sa sortie standard**, dans un pane voisin : contexte, hypothèse,
  prochaines étapes avec les commandes exactes, points d'attention ;
- **dans une interface web locale** (`http://127.0.0.1:6666`), pour explorer
  les constats, les analyses successives, les terminaux et ton parcours plus
  confortablement qu'un terminal.

Il ne tape jamais rien à ta place. Il ne peut pas : seules des commandes tmux
de lecture sont autorisées, et le contrôle se fait dans le code, avant toute
exécution.

## En une minute

```console
$ nix run github:Yunor743/paraclet -- -e engagement.md
paraclet 0.1.0 : tmux 3.5 (serveur par défaut), modèle qwen2.5-coder:14b sur 127.0.0.1:11434, interface http://127.0.0.1:6666
paraclet: observe la session audit ($0)

[14:02:13] paraclet · command_finished · %3 (audit:recon)
CONTEXTE: scan nmap terminé sur 10.10.11.42.
HYPOTHÈSE: vsftpd 3.0.3 accepte peut-être la connexion anonyme.
PROCHAINES ÉTAPES:
1. Tester l'accès anonyme — `ftp anonymous@10.10.11.42`
ATTENTION: 10.10.12.7 n'est pas dans le scope.
  + [moyenne] vsftpd 3.0.3 exposé — 10.10.11.42:21
```

## Ce qu'il fait

- Il s'attache à chaque session tmux par un **client de contrôle** (`tmux -C`)
  qui ne modifie ni la taille ni l'état des fenêtres.
- Il **reconstitue le texte** de chaque pane et **délimite les commandes**
  grâce aux marques OSC 133 de ton shell, ou à défaut à une regex de prompt.
- Il suit **ton focus** : le pane que tu regardes, et depuis combien de temps.
- Il **décide quand parler** : fin de commande suivie d'un silence, focus
  stable sur un nouveau pane, motif notable (`[+]`, `password`, `flag{`…),
  ou demande explicite depuis l'interface.
- Il **masque les secrets** (mots de passe, hashes, jetons, clés) avant tout
  envoi au modèle, avec des placeholders stables `<SECRET_N>`.
- Il **tient la liste des constats** rapportés par le modèle, dédupliqués, avec
  leur gravité, leur cible, leur preuve et l'action proposée.

## Pour aller plus loin

- [Installation](installation.md) : Nix, binaire statique, sources.
- [Prise en main](prise-en-main.md) : premier lancement, modèle, commandes.
- [Sécurité et confidentialité](securite.md) : ce qui part au modèle, et ce
  qui n'y part jamais.

Paraclet est écrit en [Blood](https://blood-lang.org), un langage encore en
pré-alpha. Voir [Développement](developpement.md).
