# Prise en main

## 1. Choisir un modèle

Paraclet parle à toute API compatible OpenAI (`/v1/chat/completions`). Par
défaut, il vise un serveur **Ollama local** avec `qwen2.5-coder:14b` :

```console
$ ollama pull qwen2.5-coder:14b
```

Pour un autre serveur ou un autre modèle, crée
`~/.config/paraclet/config.toml` :

```toml
[llm]
base_url = "https://openrouter.ai/api/v1"
api_key_env = "OPENROUTER_API_KEY"   # le NOM de la variable, jamais la clé
model = "anthropic/claude-sonnet-4.5"
```

puis exporte la clé dans ton shell : `export OPENROUTER_API_KEY=…`. Une clé
écrite en clair dans le fichier (`api_key = …`) est refusée au démarrage.

Toutes les options sont décrites dans [Configuration](configuration.md).

## 2. Écrire le fichier d'engagement

C'est ce qui donne au modèle le **scope**, les objectifs et tes notes. Sans lui,
Paraclet le signale et le modèle est invité à la prudence.

```console
$ cp engagement.example.md engagement.md
$ $EDITOR engagement.md
```

Voir [Fichier d'engagement](engagement.md).

## 3. Activer les marques de shell (conseillé)

Avec les marques OSC 133, Paraclet connaît **exactement** chaque commande et
son **code de sortie**. Sans elles, il devine les commandes avec une regex de
prompt, sans code de sortie. Deux à dix lignes dans `~/.zshrc` ou `~/.bashrc` :
voir [Marques de shell](shell.md).

## 4. Lancer Paraclet

Dans un pane ou une fenêtre tmux dédiée, à côté de ton travail :

```console
$ paraclet -e engagement.md
```

`paraclet` seul équivaut à `paraclet attach`. Il s'attache à toutes les
sessions du serveur tmux par défaut ; `-t audit` limite l'observation à une
session (répétable), `-L nom` ou `-S chemin` désignent un autre serveur.

Ouvre ensuite `http://127.0.0.1:6666` dans ton navigateur.

Arrête Paraclet avec `Ctrl-C` (ou `SIGTERM`) : ses clients de contrôle se
détachent proprement, rien ne change dans tes sessions.

## Les commandes

| Commande | Rôle |
|---|---|
| `paraclet attach` (défaut) | Observe, conseille sur la sortie standard, sert l'interface web. |
| `paraclet state` | Affiche l'état reconstruit de chaque pane, puis quitte. |
| `paraclet prompt` | Affiche le message exact qui serait envoyé au modèle pour le pane regardé, sans l'appeler. |
| `paraclet check` | Vérifie la configuration, tmux, curl, l'accès au modèle et le port web. |

Options communes :

| Option | Effet |
|---|---|
| `-c, --config FICHIER` | Fichier de configuration (défaut : `~/.config/paraclet/config.toml`). |
| `-e, --engagement FICHIER` | Fichier d'engagement. |
| `-m, --model MODÈLE` | Modèle à consulter. |
| `-t, --target SESSION` | Session à observer, par nom ou `$id` (répétable). |
| `-L, --socket-name NOM` | Serveur tmux par nom de socket, comme `tmux -L`. |
| `-S, --socket-path CHEMIN` | Serveur tmux par chemin de socket, comme `tmux -S`. |
| `--no-redact` | Désactive la redaction des secrets (CTF uniquement). |

Options de `attach` :

| Option | Effet |
|---|---|
| `--port PORT` | Port de l'interface web. |
| `--no-web` | Pas d'interface web. |
| `--dry-run` | Tout sauf l'appel au modèle : affiche le contexte qui serait envoyé. |
| `--journal FICHIER` | Journal JSON Lines des analyses et constats. |
| `--events` | Affiche les notifications brutes de tmux sur la sortie d'erreur. |

`state` et `prompt` acceptent `--settle SECONDES` (1,5 par défaut) : le temps
d'observer avant d'afficher.

## Lire la sortie

```text
[14:02:13] paraclet · command_finished · %3 (audit:recon)
CONTEXTE: scan nmap terminé sur 10.10.11.42.
HYPOTHÈSE: vsftpd 3.0.3 accepte peut-être la connexion anonyme.
PROCHAINES ÉTAPES:
1. Tester l'accès anonyme — `ftp anonymous@10.10.11.42`
ATTENTION: 10.10.12.7 n'est pas dans le scope.

  + [moyenne] vsftpd 3.0.3 exposé — 10.10.11.42:21
```

- L'en-tête donne l'heure, le **déclencheur** et le pane concerné.
- Le conseil suit toujours le même plan : CONTEXTE, HYPOTHÈSE, PROCHAINES
  ÉTAPES, ATTENTION. Si rien de nouveau ne mérite un conseil, le modèle répond
  « rien de neuf ».
- Les lignes `+` sont les **nouveaux constats**, les lignes `~` ceux qui
  reviennent (avec leur nombre d'apparitions).

Sur un terminal, l'en-tête, les constats et ATTENTION sont en rouge : dans la
charte de Paraclet, le rouge signale une seule chose, l'intervention de l'IA.
`NO_COLOR=1` désactive les couleurs.

Les messages de fonctionnement (sessions observées, erreurs) vont sur la
sortie d'erreur : `paraclet 2>/dev/null` ne garde que les conseils.

## Quand Paraclet parle-t-il ?

| Déclencheur | Condition |
|---|---|
| `command_finished` | Une commande se termine dans le pane regardé, puis 4 s sans sortie. |
| `focus_changed` | Tu restes 3 s sur un pane qui n'a pas encore été analysé. |
| `notable` | Un motif notable apparaît dans n'importe quel pane (`[+]`, `password`, `login successful`, `Nmap done`, `flag{`). |
| `heartbeat` | Toutes les 120 s, s'il y a eu de l'activité. |
| `manual` | Bouton « analyser maintenant » (ou touche `a`) dans l'interface web. |

Au plus un appel toutes les 20 s, un seul à la fois : les déclencheurs en
attente sont fusionnés. Si rien n'a changé depuis le dernier appel, l'appel est
sauté. Tout est réglable dans la section `[trigger]` de la configuration.

## Voir sans appeler

```console
$ paraclet prompt -e engagement.md      # le message exact, secrets masqués
$ paraclet attach --dry-run             # chaque déclenchement affiche son contexte
```
