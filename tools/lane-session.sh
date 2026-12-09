#!/usr/bin/env bash
# Start a Claude Code session in an agent lane (ADR 0010).
#
#   tools/lane-session.sh <lane> <slug>
#
# 1. Checks that <lane> is active in lanes.toml, that the crinkl-bot token works, and
#    that the shared pre-commit hook belongs to the main checkout. Nothing is created
#    if a check fails.
# 2. Creates (or reuses) .claude/worktrees/<lane>-<slug> on branch <lane>/<slug>
#    from origin/main. A reused branch or worktree must not hold changes to owner-only
#    paths or extra git config from an earlier session.
# 3. Makes that worktree push over HTTPS with only the bot token, and commit as the bot
#    with its noreply address. The push URL, credential helpers, user.name and
#    user.email are set in the worktree's own config; empty helper entries
#    reset every inherited helper (osxkeychain included), so git can't fall back to
#    the owner's credentials. The main checkout's config is unchanged, apart from
#    turning on extensions.worktreeConfig.
# 4. Runs claude in the worktree with CRINKL_LANE and GH_TOKEN set and no MCP servers.
#
# The token comes from the owner's Keychain (service crinkl-bot-token) and is never
# printed or written to disk. The session can read GH_TOKEN; see ADR 0013.
set -euo pipefail

die() {
  echo "lane-session: $*" >&2
  exit 1
}

# An active venv or UV_* setting in the owner's shell would change which Python the
# checks below, and the session's lane guard hook, run on.
unset VIRTUAL_ENV CONDA_PREFIX
# Git identity, config or repository variables from the owner's shell would override the
# worktree's own config and paths below, for this script's git calls and the session.
unset GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL \
  GIT_CONFIG GIT_CONFIG_PARAMETERS GIT_CONFIG_COUNT GIT_CONFIG_GLOBAL GIT_CONFIG_SYSTEM \
  GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE GIT_OBJECT_DIRECTORY \
  GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE
while IFS= read -r var; do unset "$var"; done < <(compgen -e | grep '^UV_' || true)

[ $# -eq 2 ] || die "usage: tools/lane-session.sh <lane> <slug>"
lane=$1
slug=$2
[[ $slug =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "slug must be lowercase letters, digits and hyphens"

common=$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)
main=$(dirname "$common")
push_url=https://github.com/aayush24rai/crinkl.git
helper='!f() { test "$1" = get || exit 0; echo username=x-access-token; echo "password=${GH_TOKEN:?}"; }; f'

# Same interpreter choice as the hook in .claude/settings.json.
lanes() {
  (cd / && uv run --no-project --no-config --offline --managed-python --no-cache \
    --python 3.12 python -I "$main/tools/lanes.py" "$@" --config "$main/lanes.toml")
}

bot=$(lanes launch-check "$lane") || die "'$lane' is not an active lane"

token=$(security find-generic-password -s crinkl-bot-token -w 2>/dev/null) ||
  die "no Keychain item 'crinkl-bot-token' (see docs/tasks/2026-11-28-phase-0-3-agent-infrastructure.md)"
[ -n "$token" ] || die "Keychain item 'crinkl-bot-token' is empty"
whoami=$(GH_TOKEN=$token gh api user -q '"\(.login) \(.id)"' 2>/dev/null) || die "GitHub rejected the bot token"
login=${whoami% *}
bot_id=${whoami##* }
[ "$login" = "$bot" ] || die "the token belongs to '$login', not '$bot'"
[[ $bot_id =~ ^[0-9]+$ ]] || die "GitHub returned no numeric id for '$bot'"

# Any worktree can repoint the shared hook at its own .venv with `pre-commit install`.
hook_python=$(sed -n 's/^INSTALL_PYTHON=//p' "$common/hooks/pre-commit" 2>/dev/null || true)
[ "$hook_python" = "$main/.venv/bin/python" ] ||
  die "the shared pre-commit hook doesn't use $main/.venv; run 'uv run pre-commit install' in $main"

# Instruction files above the worktree are loaded by every lane session.
for f in "$main/CLAUDE.local.md" "$main/.claude/CLAUDE.md" "$main/.claude/CLAUDE.local.md" \
  "$main/.claude/worktrees/CLAUDE.md" "$main/.claude/worktrees/CLAUDE.local.md"; do
  [ ! -e "$f" ] || die "$f would be loaded by the lane session; remove it or review it first"
done

wt="$main/.claude/worktrees/$lane-$slug"
branch="$lane/$slug"
git -C "$main" fetch --quiet origin main
git -C "$main" config extensions.worktreeConfig true

reused=1
if [ -d "$wt" ]; then
  # $wt sits inside the main checkout, so git would walk up to it if $wt
  # isn't a registered worktree. Check the top level before the branch.
  [ "$(git -C "$wt" rev-parse --show-toplevel)" = "$(cd "$wt" && pwd -P)" ] ||
    die "$wt exists but is not a git worktree; remove it and retry"
elif git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
  git -C "$main" worktree add --quiet "$wt" "$branch"
else
  git -C "$main" worktree add --quiet "$wt" -b "$branch" origin/main
  reused=0
fi

# Git in the worktree, with no fsmonitor command or hooks from planted config.
g() { git -c core.fsmonitor=false -c core.hooksPath=/dev/null -C "$wt" "$@"; }

[ "$(g rev-parse --path-format=absolute --git-common-dir)" = "$common" ] ||
  die "$wt/.git doesn't point at this repository"
[ "$(g rev-parse --abbrev-ref HEAD)" = "$branch" ] || die "$wt is not on $branch"

if [ "$reused" = 1 ]; then
  # The worktree's own config may only hold the keys this script writes.
  cfg="$(g rev-parse --path-format=absolute --git-dir)/config.worktree"
  if [ -e "$cfg" ]; then
    git config --file "$cfg" --null --name-only --list | lanes config-check ||
      die "unexpected git config in $cfg; review it in an owner session"
  fi
  # Every path changed on the branch (committed or not) or untracked (ignored or not)
  # goes through the same case-insensitive owner_only matcher as the hook.
  base=$(g merge-base origin/main HEAD)
  { g diff -z --name-only --no-renames "$base"
    g ls-files -z --others -- ':(exclude).venv' ':(exclude).ruff_cache' \
      ':(exclude).mypy_cache' ':(exclude).pytest_cache' ':(exclude,glob)**/__pycache__/**'
  } | lanes reuse-check ||
    die "$wt has changed or untracked owner-only files; review them in an owner session"
fi

g config --worktree --replace-all remote.origin.pushurl "$push_url"
# Commits are the bot's too, with its noreply address (worktree config beats global).
g config --worktree --replace-all user.name "$bot"
g config --worktree --replace-all user.email "$bot_id+$bot@users.noreply.github.com"
# author.* and committer.* (in any config file) beat user.*, so check what git will use.
want="$bot <$bot_id+$bot@users.noreply.github.com>"
for var in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
  ident=$(g var "$var") || die "git can't work out $var in $wt"
  ident=${ident% * *} # drop the timestamp and time zone
  [ "$ident" = "$want" ] || die "$var in $wt is '$ident', not '$want' (author.* or committer.* config?)"
done
# Rewrite the helper list from scratch on every run. Order matters: both resets
# must come before the bot helper, or a later reset would drop it.
g config --worktree --unset-all credential.helper || true
g config --worktree --unset-all credential.https://github.com.helper || true
g config --worktree credential.helper ''
g config --worktree credential.https://github.com.helper ''
g config --worktree --add credential.https://github.com.helper "$helper"

# git push sends to every push URL, after any url.*.insteadOf rewrite, and to the
# remote picked by these keys. All of it must end at the bot's HTTPS URL.
[ "$(g remote get-url --push --all origin)" = "$push_url" ] ||
  die "origin has another or rewritten push URL (url.*.insteadOf?); refusing to start"
for key in remote.pushDefault "branch.$branch.pushRemote" "branch.$branch.remote"; do
  value=$(g config --get "$key" || true)
  [ -z "$value" ] || [ "$value" = origin ] || die "$key is '$value', not origin"
done

cd "$wt"
# No `pre-commit install` here: it would repoint the shared .git/hooks/pre-commit
# at this worktree's .venv.
uv sync --locked --quiet

export CRINKL_LANE=$lane GH_TOKEN=$token GIT_TERMINAL_PROMPT=0
# No MCP servers: the owner's user-level servers (e.g. computer use) and claude.ai
# connectors would bypass both the hook and the Bash permission rules. Step 11g
# checks this with /mcp.
export ENABLE_CLAUDEAI_MCP_SERVERS=false
exec claude --strict-mcp-config --mcp-config '{"mcpServers":{}}'
