# AGENTS.md

Consignes pour les agents (et les humains) qui modifient Paraclet.

## Le projet

Paraclet observe une session tmux **en lecture seule**, détecte les commandes,
suit le focus de l'humain, consulte un modèle compatible OpenAI au bon moment
et publie conseils et constats sur sa sortie standard et dans une interface
web locale (127.0.0.1:6666). Écrit en **Blood 0.0.25** (pré-alpha). La
documentation utilisateur est dans `docs/src/` (mdBook, publiée sur GitHub
Pages) ; `docs/src/fonctionnement.md` décrit l'architecture.

## Invariants à ne jamais casser

1. **Lecture seule.** Aucune commande tmux qui modifie l'état : pas de
   `send-keys`, `pipe-pane`, `kill-*`, `select-*`, `resize-*`, `set-*`.
   Toute requête passe par `Tmux.query`, qui applique la liste blanche
   `READ_ONLY_COMMANDS` (`src/tmux/tmux.blood`). Seule exception : le client
   de contrôle (`Tmux.control_command`, `attach-session -f ignore-size`). N'élargis pas cette liste à
   une commande qui écrit. Rien n'est jamais écrit sur l'entrée d'un client de
   contrôle.
2. **Redaction avant envoi.** Toute donnée issue des terminaux, de
   l'engagement ou des chemins passe par `Redactor.redact` avant d'entrer
   dans le contexte, puis `mask_known` sur le message complet.
3. **Clé API.** Jamais dans le fichier de configuration (`api_key` est
   refusée), jamais sur la ligne de commande d'un processus (curl la reçoit
   sur stdin), jamais dans un journal, un log ou l'instantané web.
4. **Interface web.** Pas d'`innerHTML` avec des données (elles viennent des
   cibles auditées), pas de ressource externe (CSP `default-src 'none'`),
   contrôle de `Host`, en-tête `X-Paraclet` sur le POST. Le serveur ne fait
   que lire un instantané et compter des demandes d'analyse.
5. **Pas de TLS Blood.** Le transport HTTP passe par curl : la pile TLS de
   Blood est déclarée non auditée par ses auteurs.

## Commandes

Tout se fait dans `nix develop` (toolchain Blood, Clang, tmux, curl, socat,
mdBook, zig).

```console
blood check                    # typage et ownership
blood test --all-reaching      # tous les tests
blood lint                     # aucun avertissement toléré (les conseils justifiés sont commentés)
blood build -o paraclet
scripts/e2e.sh ./paraclet      # scénario complet : tmux isolé, faux modèle, interface
nix flake check                # paquet hors ligne + tests + fichiers embarqués à jour
nix build .#release            # archive avec binaire statique
mdbook serve docs              # documentation
```

Avant de conclure un changement : `blood test --all-reaching`, `blood lint`,
`scripts/e2e.sh` si le comportement observable change, `nix flake check` si
les dépendances, le flake ou `web/` changent.

## Règles de travail

- **Langue** : français pour tout ce que lit un humain (messages, sortie,
  interface, documentation, commentaires, messages de commit). Identifiants de
  code et noms de tests en anglais.
- **`web/` modifié ⇒ `scripts/gen-assets.sh`**, puis commit de
  `src/web/assets.blood` avec la source.
- **Dépendances Blood modifiées ⇒** `blood pkg lock` puis
  `scripts/update-blood-receipts.sh` (réseau requis), sinon le build Nix hors
  ligne échoue.
- **Version** : `package.blood`, `src/main.blood` (`VERSION` et l'attribut
  `version` de la ligne de commande) et `nix/package.nix` restent alignés.
- **Documentation** : toute option, clé de configuration ou comportement
  visible ajouté ou modifié est reporté dans `docs/src/` (et dans
  `config.example.toml` pour une clé).
- **Tests à côté du code** (`foo_tests.blood`). Logique pure testée sans
  système (horloge injectée dans `trigger.blood`, fonctions pures dans
  `context.blood`, `findings.blood`, `web/server.blood`).

## Tests qui touchent au système

- **Jamais le serveur tmux de l'utilisateur.** Les tests créent leur serveur
  avec `-S` dans un dossier temporaire (`std.test.TempDir`) et le tuent à la
  fin. Les scripts utilisent `mktemp -d`.
- **Jamais d'entrée infinie** (`/dev/zero`, `yes`) vers un pty ou un client :
  un client humain simulé lit un tube gardé ouvert sans données
  (`sleep … > fifo`).
- **Jamais de `pkill -f motif`** : le motif apparaît dans la ligne de commande
  du shell qui l'exécute. Suivre les PID et les tuer explicitement.
- Le bac à sable de Nix est en locale C, sans pty : les formats `-F` de tmux
  utilisent le séparateur imprimable `|=|` (tmux remplace les tabulations par
  `_` en locale C) et les requêtes passent `-u`.

## Écrire du Blood

- `s[a..b]` est une vue : `paraclet.util.sub` pour une copie. Couper au
  milieu d'un caractère UTF-8 est fatal : travailler sur `std.bytes.Bytes`
  pour manipuler des octets.
- `$nom` interpole dans une chaîne : `$$` pour un dollar, ou `r"…"`.
- Ressources linéaires (`IoChild`, `Fd`, tâches `fork`) : consommées sur
  chaque chemin, y compris les erreurs (`try` puis traitement).
- `read_stdout_within` échoue avec `TimedOut` à l'expiration du délai.
- État mutable dans la boucle principale ; les tâches communiquent par
  canaux et lisent des valeurs partageables.
- Références hors ligne : `blood guide <sujet>`, `blood show --docs <symbole>`,
  et `share/skill/` dans la toolchain.

## Charte graphique

Suie `#090808`, Os `#E2D8C4`, Sang `#C81420`, Caillot `#600C12`. Jacquard 24
pour le nom et les grands titres (jamais sous 40 px), IBM Plex Mono pour tout
le reste. **Le rouge signale une seule chose : l'IA intervient.** L'ombre se
fait en traits, jamais en dégradé. Détails : `docs/src/charte.md`.
