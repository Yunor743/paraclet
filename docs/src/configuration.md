# Configuration

Un seul fichier TOML, cherché à `$XDG_CONFIG_HOME/paraclet/config.toml` (à
défaut `~/.config/paraclet/config.toml`), ou désigné par `-c`. Toutes les clés
sont optionnelles. Une **clé inconnue est une erreur** : une faute de frappe ne
passe pas inaperçue. Les chemins relatifs sont résolus depuis le dossier du
fichier, `~` vers le dossier personnel.

Le fichier [`config.example.toml`](https://github.com/Yunor743/paraclet/blob/main/config.example.toml)
du dépôt reprend toutes les clés avec leur valeur par défaut et un commentaire.

Les options de la ligne de commande l'emportent sur le fichier : `-e`, `-m`,
`-t`, `-L`, `-S`, `--port`, `--journal`.

## `[tmux]`

| Clé | Défaut | Rôle |
|---|---|---|
| `socket_name` | `""` | Serveur à observer, comme `tmux -L`. |
| `socket_path` | `""` | Serveur à observer, comme `tmux -S` (prioritaire). |
| `sessions` | `[]` | Sessions à observer, par nom ou `$id`. Vide : toutes. |
| `initial_capture_lines` | `2000` | Historique repris au démarrage pour chaque pane (`capture-pane`). |
| `read_only_client` | `false` | Ajoute le drapeau `read-only` aux clients de contrôle (voir plus bas). |
| `reconnect_initial_ms` | `500` | Premier délai avant de relancer un client de contrôle arrêté. |
| `reconnect_max_ms` | `30000` | Délai maximal (backoff exponentiel). |
| `reconcile_secs` | `15` | Relecture périodique des sessions, en filet de sécurité. |

**Pourquoi `read_only_client = false` ?** Quand un client de contrôle est le
seul client attaché, tmux le choisit comme « client courant » pour les
commandes lancées hors de tmux. Avec le drapeau `read-only`, tes propres
scripts (`tmux send-keys …`) échoueraient alors avec « client is read-only ».
Paraclet n'écrit de toute façon **jamais** sur ses clients de contrôle, et
n'exécute que des commandes de lecture (voir
[Sécurité](securite.md)).

## `[state]`

| Clé | Défaut | Rôle |
|---|---|---|
| `scrollback_lines` | `5000` | Lignes finalisées gardées par pane. |
| `max_commands` | `50` | Commandes détectées gardées par pane. |
| `command_output_lines` | `200` | Lignes de sortie gardées par commande (début et fin). |
| `prompt_regex` | voir ci-dessous | Regex de prompt du repli sans OSC 133. Vide : pas de repli. |

La regex par défaut reconnaît `user@hôte:chemin$ commande`, `❯ commande`,
`# commande`… Son groupe nommé `cmd` capture la commande tapée :

```text
^(?:\S+@\S+?)?[^\s$#❯➜»]{0,40}[$#❯➜»]\s(?P<cmd>.*)$
```

## `[focus]`

| Clé | Défaut | Rôle |
|---|---|---|
| `poll_secs` | `2.0` | Relecture de `list-clients`, en plus des notifications de tmux. |
| `timeline_entries` | `500` | Taille de la chronologie de ton focus. |

## `[trigger]`

| Clé | Défaut | Rôle |
|---|---|---|
| `on_command_finished` | `true` | Analyse à la fin d'une commande dans le pane regardé. |
| `idle_secs` | `4.0` | Silence requis après la fin de la commande. |
| `on_focus_change` | `true` | Analyse d'un pane nouvellement regardé. |
| `focus_stable_secs` | `3.0` | Temps passé sur le pane avant de l'analyser. |
| `notable_patterns` | voir ci-dessous | Regex qui déclenchent une analyse, dans n'importe quel pane. |
| `heartbeat_secs` | `120.0` | Analyse périodique s'il y a eu de l'activité. `0` : jamais. |
| `min_interval_secs` | `20.0` | Intervalle minimum entre deux appels au modèle. |

Motifs notables par défaut :

```toml
notable_patterns = ['\[\+\]', '(?i)password', '(?i)login successful', 'Nmap done', 'flag\{']
```

## `[context]`

| Clé | Défaut | Rôle |
|---|---|---|
| `engagement_path` | `""` | Fichier d'engagement, relu à chaque modification. |
| `token_budget` | `6000` | Budget approximatif du message (1 token ≈ 4 caractères). |
| `timeline_minutes` | `15` | Profondeur de la chronologie envoyée. |
| `history_size` | `5` | Analyses précédentes renvoyées au modèle. |
| `recent_commands` | `5` | Dernières commandes du pane regardé. |
| `other_pane_lines` | `6` | Lignes montrées pour chaque autre pane. |
| `max_other_panes` | `12` | Nombre maximal d'autres panes résumés. |

## `[redact]`

| Clé | Défaut | Rôle |
|---|---|---|
| `enabled` | `true` | Redaction des secrets avant envoi. `--no-redact` la coupe. |
| `patterns` | `[]` | Motifs supplémentaires (tableau de tables `name`, `regex`). |

```toml
[[redact.patterns]]
name = "nom_du_client"
regex = '(?i)\bacme[-_ ]?corp\b'
```

Dans un motif, le groupe nommé `s` (sinon le groupe 1, sinon tout le motif)
est remplacé par `<SECRET_N>`. Voir [Sécurité](securite.md) pour les motifs
intégrés.

## `[llm]`

| Clé | Défaut | Rôle |
|---|---|---|
| `base_url` | `http://127.0.0.1:11434/v1` | URL de base de l'API ; `/chat/completions` y est ajouté. |
| `api_key_env` | `""` | **Nom** de la variable d'environnement qui contient la clé. |
| `model` | `qwen2.5-coder:14b` | Modèle conseiller. |
| `gate_model` | `""` | Modèle « portier » optionnel, petit et peu cher. |
| `stream` | `true` | Réponses en flux (SSE), affichées au fil de l'eau. |
| `temperature` | `0.2` | Entre 0 et 2. |
| `max_tokens` | `1200` | Longueur maximale d'une réponse. |
| `connect_timeout_secs` | `10` | Délai de connexion. |
| `timeout_secs` | `120` | Inactivité maximale pendant la réponse. |
| `max_retries` | `3` | Nouvelles tentatives sur 429, 5xx et erreurs réseau. |
| `retry_initial_ms` | `1000` | Premier délai, doublé à chaque tentative ; `Retry-After` respecté. |
| `system_prompt_path` | `""` | Fichier qui remplace le prompt système intégré. |
| `curl` | `curl` | Binaire curl à utiliser. |

Exemples de `base_url` : Ollama `http://127.0.0.1:11434/v1`, llama.cpp
`http://127.0.0.1:8080/v1`, vLLM `http://127.0.0.1:8000/v1`, OpenRouter
`https://openrouter.ai/api/v1`.

**Le portier.** Avec `gate_model`, chaque déclenchement (sauf une demande
manuelle) passe d'abord par ce petit modèle, qui répond
`{"significant": true|false}`. Le conseiller n'est appelé que si l'état
contient du nouveau. Si le portier échoue, le conseiller est appelé quand même.

**Le prompt système.** Si tu le remplaces, garde le format de sortie (les
quatre rubriques et le bloc ```` ```paraclet ```` final) : c'est lui qui
alimente les constats.

## `[web]`

| Clé | Défaut | Rôle |
|---|---|---|
| `enabled` | `true` | Interface web. `--no-web` la coupe. |
| `bind` | `127.0.0.1` | Adresse d'écoute. N'expose pas l'interface au réseau. |
| `port` | `6666` | Port. `--port` le remplace. |

## `[journal]`

| Clé | Défaut | Rôle |
|---|---|---|
| `path` | `""` | Journal JSON Lines. Vide : aucun journal. |

Chaque ligne est un objet `{"type": "analysis", …}` (déclencheur, pane,
contexte **redacté** envoyé, réponse, constats) ou `{"type": "finding", …}`.
C'est la trace d'audit de ce que Paraclet a envoyé et reçu.
