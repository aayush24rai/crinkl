"""Lane rules for agent sessions (ADR 0010), read from lanes.toml.

Standard library only. Used by:
- the lane guard hook (PreToolUse in .claude/settings.json): `lanes.py hook`
- the CI lane scope check, which runs the base branch's copy: `lanes.py check-diff`
- tools/lane-session.sh: `lanes.py launch-check <lane>`, `lanes.py reuse-check` and
  `lanes.py config-check`

Every error fails closed: the hook blocks, and CI fails.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tomllib
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from fnmatch import fnmatchcase
from pathlib import Path, PurePosixPath
from typing import TextIO

OWNER_LANE = "owner"
CONFIG_NAME = "lanes.toml"


class LaneError(Exception):
    """A config, input, or environment problem. Callers fail closed on it."""


@dataclass(frozen=True)
class Lane:
    active: bool
    allow: tuple[str, ...]


@dataclass(frozen=True)
class Config:
    owner: str
    bot: str
    owner_only: tuple[str, ...]
    lanes: Mapping[str, Lane]


def _str_list(value: object, where: str) -> tuple[str, ...]:
    if not isinstance(value, list) or not all(isinstance(v, str) and v for v in value):
        raise LaneError(f"{where} must be a list of non-empty strings")
    return tuple(value)


def load_config(path: Path) -> Config:
    try:
        data = tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise LaneError(f"cannot read {path}: {exc}") from exc
    accounts, lanes = data.get("accounts"), data.get("lanes")
    if not isinstance(accounts, dict) or not isinstance(lanes, dict) or not lanes:
        raise LaneError(f"{CONFIG_NAME} needs [accounts] and at least one [lanes.<name>] table")
    owner, bot = accounts.get("owner"), accounts.get("bot")
    if not isinstance(owner, str) or not owner or not isinstance(bot, str) or not bot:
        raise LaneError("[accounts] needs non-empty owner and bot")
    parsed: dict[str, Lane] = {}
    for name, lane in lanes.items():
        if name == OWNER_LANE:
            raise LaneError(f"the '{OWNER_LANE}' lane is implicit and can't be defined")
        if not isinstance(lane, dict) or not isinstance(lane.get("active"), bool):
            raise LaneError(f"[lanes.{name}] needs active = true or false")
        parsed[name] = Lane(lane["active"], _str_list(lane.get("allow"), f"lanes.{name}.allow"))
    return Config(owner, bot, _str_list(data.get("owner_only"), "owner_only"), parsed)


def glob_match(path: str, pattern: str) -> bool:
    """Match a repo-relative POSIX path against a glob.

    `**` matches any number of directories, including none. `*`, `?` and `[...]` match
    within one path segment.
    """
    return _match(path.split("/"), pattern.split("/"))


def _match(parts: Sequence[str], pats: Sequence[str]) -> bool:
    if not pats:
        return not parts
    if pats[0] == "**":
        return any(_match(parts[i:], pats[1:]) for i in range(len(parts) + 1))
    return bool(parts) and fnmatchcase(parts[0], pats[0]) and _match(parts[1:], pats[1:])


def normalize(relpath: str) -> str:
    path = PurePosixPath(relpath)
    if path.is_absolute() or not path.parts or ".." in path.parts:
        raise LaneError(f"'{relpath}' is not a plain repo-relative path")
    return path.as_posix()


def owner_only_match(config: Config, path: str) -> str | None:
    """Return the owner_only pattern `path` matches, ignoring case, or None.

    Case is ignored because on a case-insensitive disk (macOS), writing
    src/crinkl/claude.md overwrites src/crinkl/CLAUDE.md.
    """
    folded = path.casefold()
    return next((p for p in config.owner_only if glob_match(folded, p.casefold())), None)


def check_path(config: Config, lane: str, relpath: str) -> str | None:
    """Return why `lane` may not change `relpath`, or None if it may."""
    path = normalize(relpath)
    if lane == OWNER_LANE:
        return None
    if lane not in config.lanes:
        return f"unknown lane '{lane}'"
    pattern = owner_only_match(config, path)
    if pattern:
        return f"'{path}' is owner-only (matches '{pattern}')"
    if any(glob_match(path, pattern) for pattern in config.lanes[lane].allow):
        return None
    return f"'{path}' is outside the {lane} lane"


def check_diff(config: Config, author: str, head_ref: str, paths: Iterable[str]) -> list[str]:
    """Return the scope errors for a PR. Only the bot's PRs are held to a lane."""
    if author != config.bot:
        return []
    lane, _, slug = head_ref.partition("/")
    if not slug or lane not in config.lanes:
        return [f"bot branch '{head_ref}' must be named <lane>/<slug>, for a lane in {CONFIG_NAME}"]
    if not config.lanes[lane].active:
        return [f"lane '{lane}' is not active"]
    errors = []
    for path in paths:
        try:
            reason = check_path(config, lane, path)
        except LaneError as exc:
            reason = str(exc)
        if reason:
            errors.append(reason)
    return errors


def _git(cwd: Path, *args: str) -> str:
    result = subprocess.run(  # noqa: S603 - fixed git argv, no shell
        ["git", *args],  # noqa: S607 - git from PATH, as every other repo tool
        cwd=cwd,
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise LaneError(f"git {' '.join(args)} failed in {cwd}")
    return result.stdout.strip()


def hook_decision(payload: Mapping[str, object], env: Mapping[str, str]) -> str | None:
    """Return why the lane guard blocks this tool call, or None to allow it."""
    tool_input = payload.get("tool_input")
    if not isinstance(tool_input, dict):
        raise LaneError("hook input has no tool_input")
    target = tool_input.get("file_path") or tool_input.get("notebook_path")
    if not isinstance(target, str) or not target:
        raise LaneError("hook input has no file path")
    cwd = payload.get("cwd")
    start = env.get("CLAUDE_PROJECT_DIR") or cwd
    if not isinstance(start, str) or not start:
        raise LaneError("no project directory")
    root = Path(os.path.realpath(_git(Path(start), "rev-parse", "--show-toplevel")))

    lane = env.get("CRINKL_LANE", "")
    if not lane:
        git_dir = _git(root, "rev-parse", "--path-format=absolute", "--git-dir")
        common_dir = _git(root, "rev-parse", "--path-format=absolute", "--git-common-dir")
        if os.path.realpath(git_dir) != os.path.realpath(common_dir):
            return (
                "CRINKL_LANE is not set in this worktree. "
                "Start lane sessions with tools/lane-session.sh"
            )
        lane = OWNER_LANE
    if lane == OWNER_LANE:
        return None

    base = cwd if isinstance(cwd, str) and cwd else start
    resolved = Path(os.path.realpath(Path(base, target)))
    try:
        rel = resolved.relative_to(root)
    except ValueError:
        return f"'{resolved}' is outside this session's worktree ({root})"
    return check_path(load_config(root / CONFIG_NAME), lane, rel.as_posix())


def _run_hook(stdin: TextIO, env: Mapping[str, str]) -> int:
    try:
        payload = json.load(stdin)
        if not isinstance(payload, dict):
            raise LaneError("hook input is not a JSON object")
        reason = hook_decision(payload, env)
    except Exception as exc:  # any failure must block, never allow
        reason = f"lane guard error, failing closed: {exc}"
    if reason is None:
        return 0
    print(
        f"Blocked by the lane guard (ADR 0010): {reason}. "
        "Stop and tell the owner what you needed. Don't work around this.",
        file=sys.stderr,
    )
    return 2


def _run_check_diff(config_path: Path, author: str, head_ref: str, stdin: TextIO) -> int:
    try:
        config = load_config(config_path)
    except LaneError as exc:
        print(f"::error::{exc}")
        return 1
    if author == config.owner:
        print("::notice::PR by the owner: no lane applies. CODEOWNERS review does.")
    elif author != config.bot:
        print(f"::notice::PR by {author}, not the bot: no lane applies. Owner review does.")
    paths = [line for line in stdin.read().splitlines() if line]
    errors = check_diff(config, author, head_ref, paths)
    for error in errors:
        print(f"::error::{error}")
    if author == config.bot and not errors:
        print(f"Lane scope OK: {len(paths)} path(s) on {head_ref}.")
    return 1 if errors else 0


def _run_reuse_check(config_path: Path, stdin: TextIO) -> int:
    """Fail if any NUL-separated path on stdin is owner-only."""
    config = load_config(config_path)
    hits = []
    for path in sorted({p for p in stdin.read().split("\0") if p}):
        pattern = owner_only_match(config, path)
        if pattern:
            hits.append(f"{path} (matches '{pattern}')")
    for hit in hits:
        print(f"changed or untracked owner-only path: {hit}", file=sys.stderr)
    return 1 if hits else 0


# The only keys a lane worktree's own git config (config.worktree) may hold: the ones
# tools/lane-session.sh writes on every run (bot push URL, credential helpers, identity).
WORKTREE_CONFIG_KEYS = frozenset(
    {
        "remote.origin.pushurl",
        "credential.helper",
        "credential.https://github.com.helper",
        "user.name",
        "user.email",
    }
)


def _run_config_check(config_path: Path, stdin: TextIO) -> int:
    """Fail if `git config --null --name-only --list` output on stdin has any other key."""
    load_config(config_path)  # fail closed on a broken lanes.toml, like the other checks
    # NUL-separated: a subsection may hold any other control character, so splitting
    # on line breaks could cut one bad key into allowed ones.
    extra = sorted({k for k in stdin.read().split("\0") if k and k not in WORKTREE_CONFIG_KEYS})
    for key in extra:
        print(f"unexpected git config key: {key!r}", file=sys.stderr)
    return 1 if extra else 0


def _run_launch_check(config_path: Path, lane: str) -> int:
    config = load_config(config_path)
    if lane not in config.lanes or not config.lanes[lane].active:
        print(f"'{lane}' is not an active lane in {CONFIG_NAME}", file=sys.stderr)
        return 1
    print(config.bot)
    return 0


def main(
    argv: Sequence[str] | None = None,
    stdin: TextIO = sys.stdin,
    env: Mapping[str, str] = os.environ,
) -> int:
    parser = argparse.ArgumentParser(description="Lane rules for agent sessions (ADR 0010).")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("hook", help="PreToolUse lane guard: JSON on stdin, exit 2 blocks")
    diff = sub.add_parser("check-diff", help="CI lane scope check: changed paths on stdin")
    diff.add_argument("--config", type=Path, required=True)
    diff.add_argument("--author", required=True)
    diff.add_argument("--head-ref", required=True)
    launch = sub.add_parser("launch-check", help="print the bot login if LANE is active")
    launch.add_argument("--config", type=Path, required=True)
    launch.add_argument("lane")
    reuse = sub.add_parser("reuse-check", help="fail if any NUL-separated path is owner-only")
    reuse.add_argument("--config", type=Path, required=True)
    cfg = sub.add_parser("config-check", help="fail on a git config key the launcher didn't write")
    cfg.add_argument("--config", type=Path, required=True)
    args = parser.parse_args(argv)

    if args.command == "hook":
        return _run_hook(stdin, env)
    if args.command == "check-diff":
        return _run_check_diff(args.config, args.author, args.head_ref, stdin)
    try:
        if args.command == "reuse-check":
            return _run_reuse_check(args.config, stdin)
        if args.command == "config-check":
            return _run_config_check(args.config, stdin)
        return _run_launch_check(args.config, args.lane)
    except LaneError as exc:
        print(exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
