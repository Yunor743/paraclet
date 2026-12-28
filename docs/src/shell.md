# Shell marks (OSC 133)

**OSC 133** marks are invisible sequences a shell prints around its prompt
and around each command. Many terminals already use them (jumping between
commands, showing their status). For Paraclet, they mark out each command
with no guesswork:

| Mark | When | What Paraclet gets from it |
|---|---|---|
| `133;A` | prompt starts | the previous command is over |
| `133;B` | prompt ends | where the typed text starts |
| `133;C` | the command starts | where the output starts; `cmdline_url=` gives the exact command |
| `133;D;code` | the command is done | the **exit code** |

They go through tmux without being displayed: Paraclet reads them in the raw
output of each pane.

## zsh

At the end of `~/.zshrc` (after your prompt is set):

```zsh
# OSC 133 marks for Paraclet.
_paraclet_precmd() {
  local ret=$?
  print -n "\e]133;D;${ret}\a\e]133;A\a"
}
_paraclet_preexec() {
  # The exact command, encoded for cmdline_url.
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

`precmd` has to read `$?` before any other command runs. If you have other
`precmd` hooks, `_paraclet_precmd` must come first: `add-zsh-hook` appends it
at the end, so either put these lines before your other hooks, or add it with
`precmd_functions=(_paraclet_precmd $precmd_functions)`.

## bash

At the end of `~/.bashrc`:

```bash
# OSC 133 marks for Paraclet.
_paraclet_prompt() {
  local ret=$?
  printf '\e]133;D;%s\a\e]133;A\a' "$ret"
}
PROMPT_COMMAND="_paraclet_prompt${PROMPT_COMMAND:+;$PROMPT_COMMAND}"
PS1="${PS1}"'\[\e]133;B\a\]'
PS0=$'\e]133;C\a'
```

`_paraclet_prompt` goes **first** in `PROMPT_COMMAND` so it reads the exit
code before another command overwrites it. bash doesn't hand the command to
`PS0`, so Paraclet rebuilds it from the text typed after the B mark.

Both snippets were tested with zsh 5.9 and bash 5.3.

## Check that it works

In a pane, type a command or two, then:

```console
$ paraclet state --settle 3

%3 audit:recon [watched] · zsh · /home/op
   detection: osc133, 120 archived line(s)
   14:01:58 exit 2 · ls /nonexistent
   14:02:04 exit 0 · echo ok
```

`detection: osc133` means the marks are seen. `regex` means Paraclet is using
the prompt regex fallback (marks only show up after the first command run
since Paraclet started).

## Without marks

The fallback recognizes a prompt line with
[`prompt_regex`](configuration.md#state): the text after the prompt is the
command, and the output runs until the next prompt. It is less reliable (an
output line that looks like a prompt fools it) and the exit code is unknown.
If your prompt is unusual, adjust the regex or, better, turn on the marks.
