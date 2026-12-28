# Charte graphique

Paraclet suit une direction artistique de **gravure liturgique** : des
figures encapuchonnées, des halos, des cœurs percés, gravés en traits, sur un
fond de suie. Le nom vient du grec *paraklêtos*, « celui qu'on appelle à ses
côtés ».

<figure class="gravure">
  <img src="assets/portail.png" alt="Détail de gravure : un œil rouge au-dessus d'un portail, une silhouette encapuchonnée et une clé">
  <figcaption>Un seul symbole par image, centré, frontal.</figcaption>
</figure>

## Couleurs

| Nom | Valeur | Usage |
|---|---|---|
| Suie | `#090808` | Fond. |
| Os | `#E2D8C4` | Texte, traits. |
| Sang | `#C81420` | L'intervention de l'IA. |
| Caillot | `#600C12` | Sang éteint (bouton désactivé, recherche). |

Nuances de travail : cendre `#9C9282` (texte secondaire), traits `#2C2523` et
`#4A403B`, alerte `#FF5A5F` (hors scope), texte sur sang `#FFF4EA`.

## Typographie

- **Jacquard 24**, gothique en pixels : le nom et les grands titres, **jamais
  sous 40 px**.
- **IBM Plex Mono** : tout le reste, terminal, documentation, interface.

Les titres de cette documentation reprennent la planche « Dix noms » : le
titre en Jacquard 24 sur un bandeau de sang aux bords arrachés, chaque titre
avec son propre tracé.

## Règles

- **Le rouge signale une seule chose : l'IA intervient.** En-têtes d'analyse,
  constats, encadré « Je propose », alertes ATTENTION, barre d'état. Les
  sorties de tes commandes, même en échec, restent en os et cendre.
- **L'ombre se fait en traits, jamais en dégradé** : halos concentriques,
  hachures.
- **Un seul symbole par image, centré, frontal.**

Les polices sont sous [SIL Open Font
License](https://github.com/Yunor743/paraclet/blob/main/web/fonts/OFL.txt) et
embarquées : ni l'interface ni cette documentation ne chargent de ressource
externe.
