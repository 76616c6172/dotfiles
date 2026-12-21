# Portable workspace profile. Laptop secrets, desktop startup and PATH stay local.
HISTSIZE=20000
SAVEHIST=20000
HISTFILE="$HOME/.local/state/zsh/history"
mkdir -p "${HISTFILE:h}"

export EDITOR=nvim
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$HOME/go/bin:$HOME/.bun/bin:$PATH"
source "$HOME/.config/nox-shell-colors.zsh"

if [[ -r "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh" ]]; then
  source "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh"
fi
source "$HOME/.config/powerlevel10k/powerlevel10k.zsh-theme"
source "$HOME/.p10k.zsh"

set -o vi
setopt autopushd pushdtohome pushdignoredups pushdsilent pushdminus
DIRSTACKSIZE=8

autoload -U compinit
compinit
zstyle ':completion:*' menu select
zstyle ':completion:*' list-colors "${(s.:.)LS_COLORS}"
zstyle ':completion:*' matcher-list 'm:{a-zA-Z}={A-Za-z}' 'r:|[._-]=* r:|=*' 'l:|=* r:|=*'
source <(fzf --zsh)
source "$HOME/.config/fzf-tab/fzf-tab.plugin.zsh"
zstyle ':fzf-tab:complete:cd:*' fzf-preview 'eza -1 --color=always "$realpath"'
zstyle ':fzf-tab:*' fzf-flags --color="$color_opts"

eval "$(zoxide init zsh --no-cmd)"
z() { __zoxide_z "$@"; }
zd() {
  if (( $# == 0 )); then
    builtin cd ~
  elif [[ -d "$1" ]]; then
    builtin cd -- "$1"
  else
    z "$@"
  fi
}
_zoxide_fzf_widget() {
  local dir
  dir="$("$HOME/.zoxide_fzf_dir")" || return
  [[ -n "$dir" ]] || return
  BUFFER="builtin cd -- ${(q)dir}"
  zle accept-line
}
zle -N _zoxide_fzf_widget
bindkey '^P' _zoxide_fzf_widget

fzf-cd-widget() {
  local dir
  dir=$(fd --type d --hidden --exclude .git . "${1:-.}" | fzf +m) && builtin cd -- "$dir"
  zle reset-prompt
}
zle -N fzf-cd-widget
bindkey '^[d' fzf-cd-widget

tm() {
  if (( $# == 0 )); then tmux new-session -s "${PWD##*/}"; else tmux "$@"; fi
}
alias t=tm c=zd cl=claude icat=chafa
alias cat='bat --paging=never --style=plain --theme="base16"'
alias du=dust f=fd find=fd g=git grep=rg
alias l='eza -lh --group-directories-first --icons=auto'
alias ll='eza -lha --group-directories-first --icons=auto'
alias ls='eza -lh --group-directories-first --icons=auto'
alias tr='eza --tree -L2'
alias lg=lazygit top=btop vi=nvim
alias pm='pi --thinking minimal'
# The workspace's pbcopy bridges OSC 52 to the web terminal clipboard.
cpy() { bat --paging=never --style=plain --theme=base16 "$1" | pbcopy; }
