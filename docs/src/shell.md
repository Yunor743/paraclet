# Shell marks (OSC 133)

**OSC 133** marks are invisible sequences your shell prints around the prompt
and each command. tmux passes them through, and Paraclet reads them to mark
out each command with no guesswork:

| Mark | When | What Paraclet gets from it |
|---|---|---|
| `133;A` | prompt starts | the previous command is over |
| `133;B` | prompt ends | where the typed text starts |
| `133;C` | the command starts | where the output starts; `cmdline_url=` gives the exact command |
| `133;D;code` | the command is done | the **exit code** |

## zsh

At the end of `~/.zshrc`, after your prompt is set:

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

`_paraclet_precmd` must run before your other `precmd` hooks to read `$?`:
put these lines first, or use `precmd_functions=(_paraclet_precmd $precmd_functions)`.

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

`_paraclet_prompt` comes **first** so it reads the exit code untouched. bash
doesn't give `PS0` the command, so Paraclet rebuilds it from what was typed
after the B mark. Both snippets were tested with zsh 5.9 and bash 5.3.

## Check that it works

Type a command or two in a pane, then:

```console
$ paraclet state --settle 3

%3 audit:recon [watched] · zsh · /home/op
   detection: osc133, 120 archived line(s)
   14:01:58 exit 2 · ls /nonexistent
   14:02:04 exit 0 · echo ok
```

`osc133`: the marks are seen. `regex`: the fallback is in use (marks only
show up from the first command after Paraclet started).

## Without marks

The fallback spots prompt lines with [`prompt_regex`](configuration.md#state):
the text after the prompt is the command, the output runs to the next
prompt. A prompt-like output line fools it and there is no exit code. Adjust
the regex for an unusual prompt, or better, turn on the marks.
