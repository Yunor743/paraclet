# Limites connues

## Redaction

- Un secret **sans contexte** reconnaissable passe : `admin:Winter2024` seul
  sur une ligne, une clé dans un format que les motifs ne connaissent pas.
  Ajoute des motifs (`[[redact.patterns]]`) pour ce que tu sais sensible.
- Un secret **coupé en deux à l'affichage** (par exemple par un programme qui
  réécrit sa ligne) peut échapper aux motifs, sauf s'il a été reconnu entier
  ailleurs : la dernière passe masque alors toutes ses occurrences.
- Les valeurs de moins de 4 caractères ne sont masquées que là où un motif les
  trouve, pas partout.

## Détection des commandes

- Sans [marques OSC 133](shell.md), les commandes sont devinées par une regex
  de prompt : pas de code de sortie, et une sortie qui ressemble à un prompt
  trompe la détection.
- Les marques ne sont vues qu'à partir de la première commande exécutée après
  le démarrage de Paraclet. Avant, le pane est en mode `regex`.
- Les programmes plein écran (vim, less, htop) utilisent l'écran alternatif :
  leur contenu n'est pas archivé, seul l'écran visible (`capture-pane`) part
  au modèle quand ce pane est regardé.
- Les déplacements absolus du curseur (`CSI H` avec une ligne) ne sont pas
  suivis ligne par ligne : seule la colonne compte. C'est sans effet pour un
  shell, mais le texte archivé d'un programme qui dessine tout l'écran peut
  être approximatif.

## tmux

- tmux 3.2 ou plus récent est requis.
- `new-window` sans `-d` ne produit pas toujours de notification de changement
  de fenêtre ; la relecture périodique de `list-clients` (toutes les 2 s)
  rattrape ce cas.
- Une fenêtre liée à plusieurs sessions produit sa sortie sur chaque client de
  contrôle ; Paraclet ne la compte qu'une fois, pour la session qui possède le
  pane.
- Quand un client de contrôle de Paraclet est le seul client attaché, tmux le
  choisit pour les commandes lancées hors de tmux. C'est pourquoi le drapeau
  `read-only` n'est pas posé par défaut (voir
  [Configuration](configuration.md#tmux)).

## Modèle

- La qualité des conseils dépend du modèle. Un petit modèle local respecte mal
  le format ou invente des constats ; le prompt exige une preuve tirée des
  sorties, mais rien ne la vérifie.
- Si le modèle omet le bloc ```` ```paraclet ````, le conseil s'affiche mais
  aucun constat n'est enregistré.

## Plateformes

- Binaire et paquet Nix : **x86_64-linux** uniquement, processeur x86-64-v3
  (Haswell, Zen ou plus récent). Blood publie aussi une toolchain Linux arm64
  et macOS arm64, non testées ici.
- Blood est en **pré-alpha** : pas de compatibilité garantie entre ses
  versions. Paraclet épingle la toolchain 0.0.25.
