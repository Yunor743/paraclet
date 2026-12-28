# Marques de shell (OSC 133)

Les marques **OSC 133** sont des séquences invisibles qu'un shell émet autour
de son prompt et de chaque commande. Beaucoup de terminaux les utilisent déjà
(navigation entre commandes, statut). Pour Paraclet, elles délimitent chaque
commande sans ambiguïté :

| Marque | Moment | Ce que Paraclet en tire |
|---|---|---|
| `133;A` | début du prompt | fin de la commande précédente |
| `133;B` | fin du prompt | début du texte tapé |
| `133;C` | la commande démarre | début de la sortie ; `cmdline_url=` donne la commande exacte |
| `133;D;code` | la commande est finie | **code de sortie** |

Elles traversent tmux sans être affichées : Paraclet les lit dans le flux brut
de chaque pane.

## zsh

À la fin de `~/.zshrc` (après la définition de ton prompt) :

```zsh
# Marques OSC 133 pour Paraclet.
_paraclet_precmd() {
  local ret=$?
  print -n "\e]133;D;${ret}\a\e]133;A\a"
}
_paraclet_preexec() {
  # La commande exacte, encodée pour cmdline_url.
  local c=${1//\%/%25}
  c=${c//;/%3B}
  c=${c//$'\n'/%0A}
  c=${c//$'\a'/%07}
  c=${c//$'\e'/%1B}
  print -n "\e]133;C;cmdline_url=${c}\a"
}
autoload -Uz add-zsh-hook
add-zsh-hook precmd _paraclet_precmd
add-zsh-hook preexec _paraclet_preexec
PS1="${PS1}%{"$'\e]133;B\a'"%}"
```

`precmd` doit lire `$?` avant toute autre commande : si d'autres hooks
`precmd` existent, `_paraclet_precmd` doit être le premier (`add-zsh-hook`
l'ajoute à la fin ; place ces lignes avant les autres hooks, ou ajoute-le avec
`precmd_functions=(_paraclet_precmd $precmd_functions)`).

## bash

À la fin de `~/.bashrc` :

```bash
# Marques OSC 133 pour Paraclet.
_paraclet_prompt() {
  local ret=$?
  printf '\e]133;D;%s\a\e]133;A\a' "$ret"
}
PROMPT_COMMAND="_paraclet_prompt${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
PS1="${PS1}"'\[\e]133;B\a\]'
PS0=$'\e]133;C\a'
```

`_paraclet_prompt` est placée **en tête** de `PROMPT_COMMAND` pour lire le
code de sortie avant qu'une autre commande ne l'écrase. bash ne fournit pas la
commande à `PS0` : Paraclet la reconstitue depuis le texte tapé après la
marque B.

Ces deux extraits sont vérifiés avec zsh 5.9 et bash 5.3.

## Vérifier

Dans un pane, tape une ou deux commandes, puis :

```console
$ paraclet state --settle 3
%3 audit:recon [regardé] — zsh — /home/op
   détection : osc133, 120 ligne(s) archivée(s)
   14:01:58 code 2 — ls /nonexistent
   14:02:04 code 0 — echo ok
```

`détection : osc133` : les marques sont vues. `regex` : Paraclet utilise le
repli par regex de prompt (les marques n'apparaissent qu'après la première
commande lancée depuis le démarrage de Paraclet).

## Sans marques

Le repli reconnaît une ligne de prompt avec
[`prompt_regex`](configuration.md#state) : la ligne qui suit le prompt est la
commande, la sortie court jusqu'au prompt suivant. C'est moins fiable (une
sortie qui ressemble à un prompt trompe la détection) et le code de sortie est
inconnu. Si ton prompt est exotique, adapte la regex ou, mieux, active les
marques.
