# Sécurité et confidentialité

Paraclet regarde des terminaux d'audit : ils contiennent des identifiants, des
hashes, des données clients. Il est conçu pour **ne rien modifier** et pour
**n'envoyer au modèle que ce qui est nécessaire, secrets masqués**.

## Lecture seule, garantie par le code

Paraclet n'envoie **jamais** de touches ni de commandes qui modifient l'état
de tmux : pas de `send-keys`, pas de `pipe-pane`, pas de `kill-*`, pas de
`select-*`, pas de `resize-*`.

- Toute commande tmux passe par une **liste blanche** vérifiée avant
  l'exécution : `list-sessions`, `list-windows`, `list-panes`, `list-clients`,
  `capture-pane`, `display-message`, `show-options`, `show-window-options`.
  `capture-pane` et `display-message` ne sont acceptées qu'avec `-p` (sortie
  sur stdout, rien n'est écrit dans tmux). Un argument qui se termine par `;`
  (il enchaînerait une seconde commande), l'option `-I` de `display-message`
  (qui écrit dans un pane) et `#(…)` dans un format (qui lance un shell) sont
  refusés.
- Les clients de contrôle s'attachent avec `ignore-size` : ils ne
  redimensionnent pas tes fenêtres. Rien n'est écrit sur leur entrée.
- L'interface web n'a qu'une action : demander une analyse. Elle ne peut rien
  exécuter.

Le modèle propose des commandes ; c'est toi qui décides de les taper.

Sa réponse est filtrée avant d'atteindre ton terminal : les caractères de
contrôle (séquences d'échappement) sont retirés. Une sortie de cible piégée
qui pousserait le modèle à émettre, par exemple, une séquence OSC 52 (écriture
dans le presse-papiers) ne pilote donc pas ton terminal.

## Ce qui part au modèle

À chaque appel, et seulement à ce moment : le prompt système, et un message
qui contient l'engagement, l'écran visible du pane regardé, ses dernières
commandes et leurs sorties, ton parcours récent, quelques lignes des autres
panes, les analyses précédentes et les constats connus (détail dans
[Fonctionnement](fonctionnement.md#construire-le-contexte)).

- `paraclet prompt` affiche **exactement** ce message, sans l'envoyer.
- `--dry-run` l'affiche à chaque déclenchement, sans rien envoyer.
- `--journal` en garde une copie (redactée) avec chaque réponse.

Avec un modèle local (Ollama, llama.cpp, vLLM), rien ne quitte la machine.

## Redaction des secrets

Avant l'envoi, chaque partie du message passe par une série de motifs. Chaque
valeur distincte devient un placeholder **stable** pour toute la session :
`<SECRET_1>`, `<SECRET_2>`… Le modèle peut ainsi raisonner (« le même mot de
passe est réutilisé sur SSH ») sans voir la valeur, et il lui est demandé de
réutiliser ces placeholders tels quels dans ses commandes.

Motifs intégrés :

| Motif | Exemple masqué |
|---|---|
| Clés privées PEM | `-----BEGIN OPENSSH PRIVATE KEY----- …` |
| Clés AWS | `AKIA…`, `aws_secret_access_key = …` |
| Jetons GitHub, `sk-…`, Slack `xox…` | `ghp_…`, `github_pat_…` |
| JWT | `eyJ….eyJ….…` |
| `Authorization: Bearer` / `Basic` | `Bearer abcdef…` |
| NetNTLMv1/v2, paires LM:NT | `bob::CORP:…`, `aad3…:31d6…` |
| Pass-the-hash | `-H 31d6…`, `-hashes :31d6…` |
| Hashes Unix | `$6$salt$…` |
| Identifiants dans une URL | `ftp://user:motdepasse@hôte` |
| Cibles impacket | `corp.local/admin:Secret123@10.0.0.5` |
| Sortie nxc / crackmapexec | `CORP\admin:Winter2024!` |
| smbclient | `-U alice%Passw0rd` |
| Options de mot de passe | `--password x`, `-p 'x'` (avec un utilisateur, jamais une liste de ports) |
| Affectations | `PASS=…`, `DB_PASSWORD="…"`, `api_key: …`, `token=…` |

Tu peux ajouter les tiens (nom du client, noms de domaine internes) :

```toml
[[redact.patterns]]
name = "client"
regex = '(?i)\bacme[-_ ]?corp\b'
```

Une dernière passe masque, partout dans le message, toute valeur déjà
reconnue ailleurs : un mot de passe vu dans une commande est aussi masqué dans
une sortie où aucun motif ne l'aurait repéré.

`--no-redact` désactive tout (pour un CTF sans enjeu) ; Paraclet l'annonce au
démarrage.

La redaction est une **défense au mieux**, pas une garantie : un secret sans
contexte reconnaissable (`admin:Winter2024` nu, une clé dans un format
inconnu) peut passer. Pour un audit sensible, préfère un modèle local et
vérifie avec `paraclet prompt`. Voir aussi [Limites](limites.md).

## La clé API

- Jamais dans le fichier de configuration : `api_key = …` est refusé au
  démarrage. Seul le **nom** de la variable d'environnement y figure
  (`api_key_env`).
- Jamais sur la ligne de commande d'un processus : curl reçoit sa
  configuration (URL, en-têtes, corps) sur son entrée standard.
- Jamais dans les journaux ni dans l'interface.

## L'interface web

Elle écoute sur `127.0.0.1` et montre les terminaux **en clair**. Ses
protections (contrôle de l'en-tête `Host` contre le DNS rebinding, en-tête
obligatoire contre le CSRF, CSP stricte, données insérées comme texte) sont
détaillées dans [Interface web](interface.md#sécurité). Sur une machine
partagée, tout utilisateur local peut joindre `127.0.0.1:6666` : désactive-la
(`--no-web`) si c'est un problème.

## Le journal

`--journal` écrit, pour chaque analyse, le contexte **redacté** envoyé et la
réponse ; pour chaque constat, son détail. Les secrets n'y figurent pas en
clair, mais le journal contient des données d'audit : range-le avec le reste
du dossier de mission.

## Dépendances

- **tmux** et **curl** : outils système éprouvés.
- **Blood** 0.0.25 : langage pré-alpha. Paraclet n'utilise ni sa cryptographie
  ni son TLS (non audités selon ses auteurs). Les paquets `regex` et `toml`
  sont verrouillés par empreinte (`package.lock`) et revérifiés au build.
