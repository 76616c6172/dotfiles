[[ ! -r ~/.secrets/env ]] || source ~/.secrets/env

HISTSIZE=20000
SAVEHIST=20000
HISTFILE=$HOME/.zsh_history

export EDITOR=nvim
export BUN_INSTALL="$HOME/.bun"
export GOBIN="$HOME/go/bin"
# Preserve Omarchy's session PATH, including its agent dispatchers and mise.
typeset -U path
path=("$HOME/.cargo/bin" "$HOME/.scripts" "$GOBIN" "$BUN_INSTALL/bin" $path "$HOME/.local/bin")
export CAPACITOR_ANDROID_STUDIO_PATH="/opt/android-studio/bin/studio.sh"
export ANDROID_HOME="$HOME/Android/Sdk"
export UV_HTTP_TIMEOUT="9000"
export TMPDIR="$HOME/.cache/dotvulpix-tmp"
mkdir -p "$TMPDIR"
chmod 700 "$TMPDIR"

# Oscura Dusk color scheme (matched to alacritty selection style)
color_opts='fg:#E6E6E6,bg:#131419,fg+:#E6E6E6,bg+:#232323,hl:#54C0A3,hl+:#5AD6AD,info:#868F97,border:#32333B,prompt:#E6E7A3,pointer:#4EBE96,marker:#4EBE96,spinner:#54C0A3,header:#46474F,gutter:#131419,scrollbar:#5C6974'
export FZF_DEFAULT_OPTS="--color=$color_opts"
export FZF_CTRL_R_OPTS="--with-nth=2.. --no-info"

# Match fd and other LS_COLORS-aware tools to the fzf palette.
export LS_COLORS='fi=38;2;230;230;230:di=38;2;84;192;163:ln=38;2;134;143;151:ex=38;2;230;231;163:or=38;2;78;190;150:mi=38;2;78;190;150:pi=38;2;230;231;163:so=38;2;92;105;116:bd=38;2;92;105;116:cd=38;2;92;105;116'

if [[ -r "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh" ]]; then
  source "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh"
fi

source "${${(%):-%x}:A:h}/powerlevel10k/powerlevel10k.zsh-theme"
source <(fzf --zsh --color="$color_opts")

eval "$(mise activate zsh)"

set -o vi

setopt autopushd
setopt pushdtohome
setopt pushdignoredups
setopt pushdsilent
setopt pushdminus
DIRSTACKSIZE=8

tm() {
  if [[ $# -eq 0 ]]; then
    # No arguments - create session named after current directory
    local session_name=${PWD##*/}
    tmux new-session -s "$session_name"
  else
    # Arguments provided - pass them to tmux
    tmux "$@"
  fi
}
alias t='tm'

tmux_sess() {
	BUFFER="$HOME/.scripts/tmux_session"
	zle accept-line
}
zle -N tmux_sess
bindkey '^o' tmux_sess

function ssage_widget() {
  local quoted_buffer
  quoted_buffer=${BUFFER//\"/\\\"}
  BUFFER="ssage \"$quoted_buffer\""
  zle accept-line
}
zle -N ssage_widget
bindkey '^ ' ssage_widget

fzf-cd-widget() {
  local dir
  dir=$(find ${1:-.} -type d -not -path '*/\.*' 2> /dev/null | fzf +m --color="$color_opts") && cd "$dir"
  zle reset-prompt
}
zle -N fzf-cd-widget
bindkey '^[d' fzf-cd-widget

 # Copy file contents to clipboard
 cpy() {
   bat --paging=never --style=plain --theme="base16" "$1" | wl-copy
 }

 # Copy with syntax highlighting preview
 cpy2() {
   bat "$1" | wl-copy
 }

 # Copy and confirm
 cpyc() {
   bat --paging=never --style=plain --theme="base16" "$1" | wl-copy && echo "✓ Copied $1 to clipboard"
 }

 # Paste clipboard to file
 pst() {
   wl-paste >> "$1"
 }

eval "$(zoxide init zsh --no-cmd)"
z() {
__zoxide_z "$@"
}
zd() {
if [[ $# -eq 0 ]]; then
builtin cd ~ && return
else
if [[ -d $1 ]]; then
builtin cd "$1"
else
z "$@" && printf " \U000F17A9 " && pwd || echo "Error: Directory not found"
fi
fi
}
alias c="zd"
alias grok="grok --yolo"

alias cl="claude"
alias icat="chafa"
alias cat='bat --paging=never --style=plain --theme="base16"'
alias du="dust"
alias e="edit"
alias f="fd"
alias find="fd"
alias g="git"
alias grep="rg"
alias gs="git s"
alias l='eza -lh --group-directories-first --icons=auto'
alias lg="lazygit"
alias ld="lazydocker"
alias ll='eza -lha --group-directories-first --icons=auto'
alias ls='eza -lh --group-directories-first --icons=auto'
alias top="btop"
alias tr='eza --tree -L2'
alias vi="nvim"
alias vp='vulpix-private'
alias pm='pi --thinking minimal'

autoload -U compinit; compinit
zstyle ':completion:*' menu select
zstyle ':completion:*' list-colors "${(s.:.)LS_COLORS}"
zstyle ':completion:*' matcher-list 'm:{a-zA-Z}={A-Za-z}' 'r:|[._-]=* r:|=*' 'l:|=* r:|=*' #new
zstyle ':fzf-tab:complete:cd:*' fzf-preview 'ls -1 --color=always $realpath'
zstyle ':fzf-tab:*' fzf-flags --color="$color_opts"

source ~/.config/fzf-tab/fzf-tab.plugin.zsh


# To customize prompt, run `p10k configure` or edit ~/.p10k.zsh.
[[ ! -f ~/.p10k.zsh ]] || source ~/.p10k.zsh

export EZA_COLORS="di=38;5;229:fi=38;5;251:ex=38;5;245:ln=38;5;243:*.md=38;5;246:*.rs=38;5;246:*.js=38;5;246:*.py=38;5;246:*.css=38;5;246:*.txt=38;5;251:*.html=38;5;246:*.json=38;5;246:uu=38;5;251:da=38;5;238:ur=38;5;251:uw=38;5;251:ux=38;5;251:gr=38;5;251:gw=38;5;251:gx=38;5;251:sn=38;5;243:sb=38;5;243"


# Add to zshrc (after zoxide init)
_zoxide_fzf_widget() {
  local picker="$HOME/.zoxide_fzf_dir"
  local dir

  [[ -x "$picker" ]] || return 0

  dir="$("$picker")" || return 0
  [[ -z "$dir" ]] && return 0

  # Use BUFFER + accept-line pattern (like tmux_session)
  # ${(q)dir} safely quotes the path for zsh
  BUFFER="builtin cd -- ${(q)dir}"
  zle accept-line
}

zle -N _zoxide_fzf_widget
bindkey '^P' _zoxide_fzf_widget

(( $+commands[try] )) && eval "$(try init ~/src/tries)"

export FLYCTL_INSTALL="$HOME/.fly"
export PATH="$FLYCTL_INSTALL/bin:$PATH"

export PI_XAI_X_SEARCH=false

export PATH="$HOME/.grok/bin:$PATH"
