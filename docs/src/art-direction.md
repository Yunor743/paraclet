# Art direction

Paraclet follows a **liturgical engraving** look: hooded figures, halos,
pierced hearts, all drawn in lines on a soot black background. The name comes
from the Greek *paraklêtos*, "the one you call to your side".

<figure class="gravure">
  <img src="assets/portail.png" alt="Engraving detail: a red eye above a doorway, a hooded silhouette and a key">
  <figcaption>One symbol per image, centered, facing you.</figcaption>
</figure>

## Colors

| Name | Value | Use |
|---|---|---|
| Soot | `#090808` | Background. |
| Bone | `#E2D8C4` | Text, lines. |
| Blood | `#C81420` | The AI stepping in. |
| Clot | `#600C12` | Dimmed blood (disabled button, search). |

Working shades: ash `#9C9282` (secondary text), lines `#2C2523` and
`#4A403B`, alert `#FF5A5F` (out of scope), text on blood `#FFF4EA`.

## Typography

- **Jacquard 24**, a pixel blackletter: the name and the big titles, **never
  below 40 px**.
- **IBM Plex Mono**: everything else, terminal, documentation, UI.

The titles of this documentation follow the "Ten names" board: the title in
Jacquard 24 on a band of blood with torn edges, each title with its own tear.

The page layout borrows from the [Blood website](https://blood-lang.org/):
section titles sit in a quiet left rail with their content on the right,
words in bold are inked red like a marker, rules are hatched and the
background has a fine paper grain.

## Rules

- **Red means one thing only: the AI is stepping in.** Analysis headers,
  findings, the "I suggest" box, WARNING lines, the status bar. The output of
  your own commands, even when they fail, stays in bone and ash.
- **Shadows are drawn with lines, never with gradients**: concentric halos,
  hatching.
- **One symbol per image, centered, facing you.**

The fonts are under the [SIL Open Font
License](https://github.com/Yunor743/paraclet/blob/main/web/fonts/OFL.txt)
and built in: neither the UI nor this documentation loads anything from the
outside.
