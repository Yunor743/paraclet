# Développement

## Environnement

```console
$ nix develop
paraclet : blood 0.0.25 (store vintage #e480e909)
```

Le shell fournit la toolchain Blood 0.0.25 (empaquetée depuis l'archive
officielle, voir `nix/blood.nix`), Clang 19, tmux, curl, socat, util-linux
(`script`), jq, mdBook et zig.

| Commande | Rôle |
|---|---|
| `blood check` | Typage et ownership de tout le paquet. |
| `blood test --all-reaching` | Tous les tests (environ 80, dont tmux et curl réels). |
| `blood lint` | Lints de Blood. |
| `blood build -o paraclet` | Binaire optimisé. |
| `scripts/e2e.sh ./paraclet` | Scénario de bout en bout (voir plus bas). |
| `scripts/gen-assets.sh` | Embarque `web/` dans `src/web/assets.blood`. |
| `mdbook serve docs` | Cette documentation, en local. |
| `nix build` | Paquet complet, tests compris, hors ligne. |
| `nix build .#release` | Archive de release (binaire statique). |
| `nix flake check` | Paquet, tests et fichiers embarqués à jour. |

## Organisation

```text
src/
  main.blood            ligne de commande (attach, state, prompt, check)
  check.blood           diagnostic
  config.blood          configuration TOML
  util.blood            sous-chaînes, JSON, empreintes
  tmux/protocol.blood   protocole du control mode
  tmux/tmux.blood       requêtes de lecture, liste blanche
  tmux/collector.blood  clients de contrôle (tâche parallèle)
  pane/tracker.blood    mini-terminal, archive, OSC 133, repli regex
  pane/meta.blood       métadonnées des panes
  focus.blood           client humain, chronologie
  trigger.blood         moteur de déclenchement (horloge injectée)
  redact.blood          redaction des secrets
  context.blood         message envoyé au modèle, budget, empreinte
  llm/                  prompts, client curl, SSE, reprises, travailleur
  findings.blood        format de réponse, constats, gravités, phases
  output.blood          sortie terminal
  web/server.blood      serveur HTTP local, routes, sécurité
  web/assets.blood      fichiers embarqués (généré)
  app/                  état, boucle principale, instantané JSON
web/                    interface : HTML, CSS, JS, polices, gravure
tests/fixtures/         transcription réelle de tmux -C, flux SSE réel
scripts/                e2e, faux modèle, génération, reçus Blood
nix/                    toolchain Blood, paquet, release
docs/                   cette documentation (mdBook)
```

Les tests sont à côté du code (`*_tests.blood`). Ceux qui touchent au système
utilisent un serveur tmux isolé (socket dans un dossier temporaire), des
sockets locales et un faux serveur HTTP lancé dans le test.

## Scénario de bout en bout

`scripts/e2e.sh` lance un vrai serveur tmux isolé, un client humain simulé
(`script`, sur un pty), le faux modèle (`scripts/mock-llm.sh`, socat) et
Paraclet, puis vérifie : `check`, l'analyse streamée et le constat sur la
sortie standard, l'instantané `/api/state`, les protections DNS rebinding et
CSRF, l'analyse manuelle, l'absence de secret dans le journal, l'arrêt propre
sur `SIGTERM`, `state` et `prompt`. Chaque processus est suivi par son PID et
arrêté à la fin. `KEEP=1` garde le dossier de travail en cas d'échec.

```console
$ blood build -o paraclet && scripts/e2e.sh ./paraclet
```

Le faux modèle sert aussi à essayer l'interface sans vrai modèle :

```console
$ scripts/mock-llm.sh 18080 &
$ paraclet -c <(printf '[llm]\nbase_url = "http://127.0.0.1:18080/v1"\nmodel = "mock"\n')
```

## L'interface web

Les fichiers de `web/` sont embarqués dans le binaire : Blood n'a pas
d'équivalent à `include_bytes`, `scripts/gen-assets.sh` les convertit en
constantes base64 dans `src/web/assets.blood`. **Relance-le après chaque
modification de `web/`** ; `nix flake check` et la CI échouent si le fichier
généré n'est pas à jour, et un test compare chaque fichier embarqué à sa
source.

Le JavaScript n'insère jamais de données avec `innerHTML` : les sorties de
terminaux viennent des cibles auditées.

## Dépendances Blood et build hors ligne

`package.blood` déclare `regex` et `toml`, paquets officiels de Blood,
verrouillés dans `package.lock` (commit et empreinte blake3). Le build Nix
n'a pas accès au réseau : il reconstruit le cache de paquets à partir des
sources de Blood au tag de la toolchain (entrée `blood-src` du flake), puis y
copie les **reçus de provenance** que Blood exige (`nix/blood-receipts/`).

Après un `blood pkg add` ou `blood pkg update` :

```console
$ blood pkg lock
$ scripts/update-blood-receipts.sh   # réseau requis
```

Pour changer de version de Blood : `nix/blood.nix` (version et empreinte de
l'archive), l'entrée `blood-src` du flake, `blood pkg update`, puis les reçus.

## Release

`nix build .#release` produit `paraclet-<version>-x86_64-linux.tar.gz` et son
`.sha256`. Le binaire est **statique** (musl) : Blood compile via `zig cc
-target x86_64-linux-musl`, avec un petit adaptateur qui traduit quelques
options de Clang. Le build échoue si le binaire n'est pas statique.

Pousser une étiquette `vX.Y.Z` déclenche le workflow de release, qui attache
l'archive et son empreinte à la release GitHub. Pense à aligner la version
dans `package.blood`, `src/main.blood` (`VERSION` et l'attribut `version` de
la ligne de commande) et `nix/package.nix`.

## Intégration continue

- `.github/workflows/ci.yml` : `nix flake check` (build, tests, fichiers
  embarqués), puis le scénario de bout en bout dans le shell de développement.
- `.github/workflows/pages.yml` : construit cette documentation et la publie
  sur GitHub Pages à chaque poussée sur `main`.
- `.github/workflows/release.yml` : archive de release sur étiquette `v*`.

## Écrire du Blood

Quelques pièges rencontrés en écrivant Paraclet :

- `s[a..b]` sur une `str` est une **vue** : pour la garder, en faire une copie
  (`paraclet.util.sub`). Un découpage qui coupe un caractère UTF-8 est une
  erreur fatale : travailler sur les octets (`std.bytes.Bytes`) quand on
  manipule des octets.
- `$nom` interpole dans les chaînes : écrire `$$` pour un dollar, ou une
  chaîne brute `r"…"`.
- Les ressources (`IoChild`, `Fd`, tâches) sont **linéaires** : chaque chemin
  de sortie doit les consommer.
- `read_stdout_within` signale l'expiration du délai par une erreur
  `TimedOut`, pas par 0.
- Une tâche (`fork`) ne capture que des valeurs partageables ; l'état mutable
  reste dans la boucle principale et circule par canaux.
- `blood guide <sujet>` (hors ligne) et `share/skill/` dans la toolchain sont
  les meilleures références.
