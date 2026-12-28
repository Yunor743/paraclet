# Interface web

Dès son lancement, `paraclet attach` sert une interface locale sur
**`http://127.0.0.1:6666`**. Elle montre la même chose que la sortie standard,
organisée pour être explorée : les constats triés par gravité, l'historique des
analyses, l'état de chaque terminal, ton parcours.

<figure class="gravure">
  <img src="assets/paraclet.png" alt="Gravure : deux figures encapuchonnées côte à côte partagent un même halo rouge ; la seconde a une fente rouge à la place du visage">
  <figcaption>L'humain et son paraclet, sous le même halo.</figcaption>
</figure>

## Disposition

- **À droite, Paraclet** : son nom sous le halo, son état (« veille »,
  « analyse en cours »), le **fil de veille** (une ligne par analyse, les
  alertes de scope en rouge), l'encadré **Je propose** avec les prochaines
  étapes de la dernière analyse, l'**étape de l'audit** (recon, énum, exploit,
  post, rapport) d'après le modèle, et le bouton **analyser maintenant**.
- **À gauche, cinq vues** :
  - **Constats** : la liste, filtrable par gravité, et le détail du constat
    choisi (cible, preuve, action, nombre d'apparitions).
  - **Analyses** : chaque consultation du modèle, la plus récente en haut, avec
    son déclencheur ; celle en cours se remplit en direct.
  - **Terminaux** : chaque pane observé, la commande en cours, les dernières
    commandes avec leur code de sortie et leur sortie dépliable, et le mode de
    détection (`osc133` ou `regex`).
  - **Parcours** : la chronologie de ton focus, pane par pane, avec la durée de
    chaque séjour.
  - **Engagement** : le fichier d'engagement tel que Paraclet le lit.
- **En bas, la barre d'état**, rouge comme celle de tmux : sessions observées,
  pane regardé, nombre de constats et d'analyses, état du modèle.

Chaque vue a son adresse (`/#constats`, `/#analyses`, `/#terminaux`,
`/#parcours`, `/#engagement`). La touche `a` demande une analyse.

L'interface interroge Paraclet chaque seconde ; elle n'a besoin d'aucune
ressource externe (polices et images sont embarquées dans le binaire) et
fonctionne donc hors ligne.

## Analyser maintenant

Le bouton (ou `a`) déclenche une analyse **manuelle** du pane regardé : elle
ignore l'intervalle minimum et le portier, mais attend la fin d'un appel déjà
en cours. Elle n'exécute **rien** dans tmux.

## API

| Méthode et chemin | Réponse |
|---|---|
| `GET /api/state` | Instantané JSON complet : sessions, pane regardé, constats, analyses, fil de veille, terminaux, parcours, engagement. |
| `GET /api/state?since=N` | `{"rev": N, "unchanged": true}` si rien n'a changé depuis la révision `N`. |
| `POST /api/analyze` | Demande une analyse. Exige l'en-tête `X-Paraclet: analyze`. Réponse `202`. |

```console
$ curl -s http://127.0.0.1:6666/api/state | jq '.findings[] | {severity, title, target}'
$ curl -s -X POST -H 'X-Paraclet: analyze' http://127.0.0.1:6666/api/analyze
```

## Sécurité

L'interface écoute sur `127.0.0.1` uniquement, par défaut. Elle affiche les
terminaux **en clair** (ce sont les tiens) : ne l'expose pas au réseau.

- L'en-tête `Host` doit désigner la machine locale (`127.0.0.1`, `localhost`,
  `[::1]`, ou l'adresse `[web] bind`, avec le bon port) : une page piégée qui ferait pointer un nom de
  domaine vers `127.0.0.1` (DNS rebinding) reçoit `421`.
- `POST /api/analyze` exige un en-tête personnalisé, qu'un site tiers ne peut
  pas envoyer sans pré-vol CORS, jamais accordé.
- Politique CSP stricte (`default-src 'none'`, scripts, styles, polices et
  images servis par Paraclet uniquement), `X-Frame-Options: DENY`,
  `nosniff`, `no-referrer`.
- Toutes les données (sorties de terminaux comprises, qui viennent des cibles
  auditées) sont insérées comme texte, jamais comme HTML.
- Le serveur traite une connexion à la fois : une connexion lente ou
  malformée est coupée après 3 s (requête) ou 5 s (réponse), et ne retarde
  les autres que de ce délai.

Si le port est déjà pris, Paraclet le signale et continue sans interface ;
change-le avec `--port` ou `[web] port`.
