# Fonctionnement

## Vue d'ensemble

```text
                      ┌─────────────── processus paraclet ───────────────┐
 serveur tmux         │                                                  │
 ┌──────────────┐ %output, %window-…  ┌─────────────┐   événements       │
 │ session audit├────────────────────►│ collecteur  ├──────┐             │
 │ session notes├────────────────────►│ (tmux -C)   │      ▼             │
 └──────┬───────┘                     └─────────────┘ ┌──────────────┐   │
        │  list-panes, list-clients,                  │   boucle     │   │
        │  capture-pane (lecture seule)◄──────────────┤  principale  │   │
        │                                             │ panes, focus,│   │
        │                                             │ déclencheurs,│   │
        │                             ┌─────────────┐ │  contexte    │   │
        │        curl ◄───────────────┤ appels au   │◄┤              │   │
        │        (API OpenAI)         │ modèle      ├►│              │   │
        │                             └─────────────┘ └──┬────────┬──┘   │
        │                                                │stdout  │JSON  │
        │                                                ▼        ▼      │
        │                                         conseils   ┌────────┐  │
        │                                                    │ web    │◄─┼── navigateur
        │                                                    └────────┘  │  127.0.0.1:6666
                      └──────────────────────────────────────────────────┘
```

Trois tâches tournent en parallèle, sur des threads du système :

- le **collecteur** lit les clients de contrôle tmux ;
- le **travailleur LLM** exécute les appels au modèle, un à la fois ;
- le **serveur web** répond au navigateur.

La **boucle principale** reçoit leurs événements par des canaux, tient l'état
et décide de tout. Elle seule modifie l'état ; le serveur web ne lit qu'un
instantané JSON qu'elle lui prépare.

## Observer tmux

Pour chaque session observée, le collecteur lance un **client de contrôle** :

```console
tmux -u -C attach-session -t '$0' -f ignore-size
```

- `-C` : mode contrôle. tmux envoie des notifications texte (`%output %3 …`,
  `%window-add @2`, `%sessions-changed`…) au lieu de dessiner un écran.
- `ignore-size` : ce client ne compte pas dans le calcul de la taille des
  fenêtres. Ton affichage n'est jamais redimensionné.
- Rien n'est jamais écrit sur son entrée standard. Elle reste ouverte tant que
  le client vit ; sa fermeture le détache.

Les sorties arrivent échappées (`\015\012` pour `\r\n`) ; le collecteur les
décode et les transmet. Un client qui s'arrête est relancé avec un délai
croissant (0,5 s, 1 s, 2 s… jusqu'à 30 s). Les sessions sont relues à chaque
`%sessions-changed` et toutes les 15 s : une nouvelle session est observée
dans la seconde.

Les métadonnées viennent de commandes de **lecture** ponctuelles :
`list-sessions`, `list-panes -a`, `list-clients`, `capture-pane -p`.

Le pane où tourne Paraclet (`$TMUX_PANE`) n'est jamais observé : ses propres
conseils ne reviennent pas comme sortie à analyser. Quand tu le regardes pour
lire un conseil, le pane analysé reste celui d'avant.

## Reconstituer le texte

Le flux brut d'un pane contient des séquences de contrôle : couleurs,
déplacements de curseur, barres de progression réécrites par `\r`, écran
alternatif de vim ou htop. Paraclet le passe dans un **mini-terminal** qui
connaît la largeur du pane : les lignes qui dépassent sont repliées comme à
l'écran, un retour chariot ramène au début de la rangée courante, les
effacements et déplacements (`CSI K`, `C`, `D`, `A`, `B`, `G`, `P`, `@`, `X`)
sont appliqués. Chaque ligne terminée est archivée (5 000 par pane). Ce qui
s'affiche sur l'écran alternatif n'est pas archivé.

Au démarrage, l'historique récent de chaque pane (`capture-pane`, 2 000
lignes) amorce l'archive.

## Délimiter les commandes

Avec les [marques OSC 133](shell.md), une commande va de la marque `C` à la
marque `D` qui porte son code de sortie ; le texte de la commande vient de
`cmdline_url` ou du texte tapé après la marque `B`.

Sans marques, une ligne qui correspond à la regex de prompt ouvre une commande
(le groupe `cmd`), et la commande se termine au prompt suivant, sans code de
sortie.

Chaque commande garde le début et la fin de sa sortie (200 lignes, tronquées au
milieu).

## Suivre ton focus

`list-clients` donne chaque client attaché et son pane actif. Les clients de
contrôle (dont ceux de Paraclet) sont écartés ; parmi les clients humains, le
plus récemment actif l'emporte. La lecture a lieu à chaque notification de
changement de fenêtre ou de pane, et toutes les 2 secondes. La chronologie de
tes séjours (pane, durée) alimente le contexte et la vue Parcours.

## Décider quand parler

Le moteur de déclenchement est une logique pure, testée avec une horloge
simulée. Par ordre de priorité :

1. **manual** : demande depuis l'interface ;
2. **notable** : un motif notable dans une ligne d'un pane ;
3. **command_finished** : fin de commande dans le pane regardé, puis
   `idle_secs` sans sortie ;
4. **focus_changed** : `focus_stable_secs` sur un pane pas encore analysé ;
5. **heartbeat** : `heartbeat_secs` depuis le dernier appel, s'il y a eu de
   l'activité.

Un seul appel à la fois et au plus un toutes les `min_interval_secs` (sauf
demande manuelle) : ce qui arrive entre-temps est **fusionné** dans l'appel
suivant (« +2 fusionnés »). Si l'empreinte du contexte n'a pas changé depuis
le dernier appel, l'appel est sauté.

## Construire le contexte

Le message envoyé au modèle comporte, dans cet ordre :

| Section | Part du budget |
|---|---|
| Déclencheur | (court) |
| 1. Engagement | 18 % |
| 2. Terminal regardé : écran visible, commande en cours, dernières commandes et leurs sorties | 40 % |
| 3. Parcours de l'humain sur les 15 dernières minutes | 8 % |
| 4. Autres terminaux : dernière commande et dernières lignes | 14 % |
| 5. Analyses précédentes (à ne pas répéter) | 12 % |
| 6. Constats déjà connus | 8 % |

Ce qu'une section n'utilise pas revient au terminal regardé, puis à
l'engagement, aux analyses, aux autres terminaux. Une section trop longue est
tronquée au milieu (40 % du début, 60 % de la fin). Le budget par défaut est
de 6 000 tokens (environ 24 000 caractères).

Toutes les sections passent par la [redaction](securite.md) avant d'être
assemblées.

## Le format de réponse

Le prompt système impose au modèle :

~~~~text
CONTEXTE: <une ligne>
HYPOTHÈSE: <ce que l'humain cherche à faire>
PROCHAINES ÉTAPES:
1. <action> — `<commande exacte>`
ATTENTION: <scope, risque, élément manqué>

```paraclet
{"phase": "énum", "constats": [{"titre": "…", "gravite": "moyenne", "cible": "10.10.11.42:21", "preuve": "…", "action": "…"}]}
```
~~~~

Le bloc ```` ```paraclet ```` n'est pas affiché : il alimente la liste des
constats et l'étape de l'audit. Les constats sont dédupliqués par titre et
cible (sans tenir compte de la casse) ; un constat qui revient garde sa
gravité la plus haute et sa preuve la plus récente.

## Parler au modèle

Le travailleur LLM lance `curl --config -` et lui écrit la requête (URL,
en-têtes, clé, corps JSON) sur son entrée standard : la clé n'apparaît jamais
dans la liste des processus. La réponse est lue au fil de l'eau (SSE) et
chaque fragment est transmis à la boucle principale, qui l'affiche ligne par
ligne. Les erreurs 429, 5xx et réseau sont retentées (backoff exponentiel,
`Retry-After` respecté), sauf si une partie de la réponse est déjà arrivée.

Pourquoi curl ? Les auteurs de Blood déclarent sa pile TLS non auditée, à ne
pas utiliser en production ; curl est éprouvé et présent partout.
