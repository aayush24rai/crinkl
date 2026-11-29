#!/usr/bin/env bash
# Start a Claude Code session in an agent lane (ADR 0010).
#
#   tools/lane-session.sh <lane> <slug>
#
# 1. Checks that <lane> is active in lanes.toml and that the crinkl-bot token works.
#    Nothing is created if either check fails.
# 2. Creates (or reuses) .claude/worktrees/<lane>-<slug> on branch <lane>/<slug>
#    from origin/main.
# 3. Makes that worktree push over HTTPS with only the bot token. The push URL and
#    credential helpers are set in the worktree's own config; empty helper entries
#    reset every inherited helper (osxkeychain included), so git can't fall back to
#    the owner's credentials. The main checkout's config is unchanged, apart from
#    turning on extensions.worktreeConfig.
# 4. Runs claude in the worktree with CRINKL_LANE and GH_TOKEN set.
#
# The token comes from the owner's Keychain (service crinkl-bot-token) and is never
# printed or written to disk. The session can read GH_TOKEN; see ADR 0013.
set -euo pipefail

die() {
  echo "lane-session: $*" >&2
  exit 1
}

[ $# -eq 2 ] || die "usage: tools/lane-session.sh <lane> <slug>"
lane=$1
slug=$2
[[ $slug =~ ^[a-z0-9][a-z0-9-]*$ ]] || die "slug must be lowercase letters, digits and hyphens"

common=$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)
main=$(dirname "$common")
push_url=https://github.com/aayush24rai/crinkl.git
helper='!f() { test "$1" = get || exit 0; echo username=x-access-token; echo "password=${GH_TOKEN:?}"; }; f'

bot=$(uv run --no-project --python 3.12 python -I "$main/tools/lanes.py" launch-check \
  --config "$main/lanes.toml" "$lane") || die "'$lane' is not an active lane"

token=$(security find-generic-password -s crinkl-bot-token -w 2>/dev/null) ||
  die "no Keychain item 'crinkl-bot-token' (see docs/tasks/2026-11-28-phase-0-3-agent-infrastructure.md)"
[ -n "$token" ] || die "Keychain item 'crinkl-bot-token' is empty"
login=$(GH_TOKEN=$token gh api user -q .login 2>/dev/null) || die "GitHub rejected the bot token"
[ "$login" = "$bot" ] || die "the token belongs to '$login', not '$bot'"

wt="$main/.claude/worktrees/$lane-$slug"
branch="$lane/$slug"
hook_python=$(sed -n 's/^INSTALL_PYTHON=//p' "$common/hooks/pre-commit" 2>/dev/null || true)
[ -x "$hook_python" ] ||
  die "the shared pre-commit hook is missing or stale; run 'uv run pre-commit install' in $main"
git -C "$main" fetch --quiet origin main
reused=1
if [ -d "$wt" ]; then
  # $wt sits inside the main checkout, so git would walk up to it if $wt
  # isn't a registered worktree. Check the top level before the branch.
  [ "$(git -C "$wt" rev-parse --show-toplevel)" = "$(cd "$wt" && pwd -P)" ] ||
    die "$wt exists but is not a git worktree; remove it and retry"
  [ "$(git -C "$wt" rev-parse --abbrev-ref HEAD)" = "$branch" ] || die "$wt is not on $branch"
elif git -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
  git -C "$main" worktree add --quiet "$wt" "$branch"
else
  git -C "$main" worktree add --quiet "$wt" -b "$branch" origin/main
  reused=0
fi

# A reused branch or worktree may hold changes from an earlier session to the
# files that configure this one (hooks, settings, the guard). Refuse to start on it.
if [ "$reused" = 1 ]; then
  git -C "$wt" diff --quiet origin/main -- .claude tools lanes.toml uv.lock \
    ':(glob)**/pyproject.toml' ':(glob)**/CLAUDE.md' ||
    die "owner-only files in $wt differ from origin/main; review them in an owner session"
  [ -z "$(git -C "$wt" status --porcelain --ignored -- .claude)" ] &&
    [ -z "$(git -C "$wt" status --porcelain -- tools lanes.toml \
      ':(glob)**/CLAUDE.local.md' ':(glob)**/.mcp.json' ':(glob)**/.claude/**')" ] ||
    die "untracked files that configure the session exist in $wt; review them in an owner session"
fi

git -C "$main" config extensions.worktreeConfig true
git -C "$wt" config --worktree remote.origin.pushurl "$push_url"
# Rewrite the helper list from scratch on every run. Order matters: both resets
# must come before the bot helper, or a later reset would drop it.
git -C "$wt" config --worktree --unset-all credential.helper || true
git -C "$wt" config --worktree --unset-all credential.https://github.com.helper || true
git -C "$wt" config --worktree credential.helper ''
git -C "$wt" config --worktree credential.https://github.com.helper ''
git -C "$wt" config --worktree --add credential.https://github.com.helper "$helper"
# A url.*.insteadOf rule anywhere in git config could rewrite the push URL to SSH,
# which would push with the owner's key.
[ "$(git -C "$wt" remote get-url --push origin)" = "$push_url" ] ||
  die "the push URL is rewritten by git config (url.*.insteadOf?); refusing to start"

cd "$wt"
# No `pre-commit install` here: it would repoint the shared .git/hooks/pre-commit
# at this worktree's .venv, which breaks the owner's commits once it's deleted.
uv sync --locked --quiet

export CRINKL_LANE=$lane GH_TOKEN=$token GIT_TERMINAL_PROMPT=0
# No MCP servers: the owner's user-level servers (e.g. computer use) would
# bypass both the hook and the Bash permission rules.
exec claude --strict-mcp-config --mcp-config '{"mcpServers":{}}'
