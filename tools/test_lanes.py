"""Tests for tools/lanes.py: lane rules, the lane guard hook, and the CI lane scope check."""

from __future__ import annotations

import io
import json
import re
import shutil
import subprocess
from contextlib import redirect_stderr
from pathlib import Path

import lanes
import pytest

REPO = Path(__file__).resolve().parents[1]
CONFIG_FILE = REPO / "lanes.toml"

# A lane can write tests/lanes.py. Make sure that's not what got imported.
if Path(lanes.__file__).resolve() != REPO / "tools" / "lanes.py":
    raise ImportError(f"imported lanes from {lanes.__file__}, not tools/lanes.py")


@pytest.fixture(scope="module")
def config() -> lanes.Config:
    return lanes.load_config(CONFIG_FILE)


def _git(cwd: Path, *args: str) -> None:
    subprocess.run(  # noqa: S603 - fixed git argv in a temp repo
        ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", *args],  # noqa: S607
        cwd=cwd,
        check=True,
        capture_output=True,
    )


@pytest.fixture
def inactive_config_file(tmp_path: Path) -> Path:
    """A minimal config with one inactive lane, so tests don't depend on lanes.toml."""
    path = tmp_path / "lanes.toml"
    path.write_text(
        'owner_only = []\n[accounts]\nowner = "o"\nbot = "crinkl-bot"\n'
        '[lanes.later]\nactive = false\nallow = ["later/**"]\n'
    )
    return path


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    """A throwaway main checkout with the real lanes.toml and one commit."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q")
    shutil.copy(CONFIG_FILE, main / "lanes.toml")
    _git(main, "add", "lanes.toml")
    _git(main, "commit", "-q", "-m", "init")
    return main


@pytest.fixture
def worktree(repo: Path) -> Path:
    wt = repo.parent / "wt"
    _git(repo, "worktree", "add", "-q", str(wt), "-b", "library/test")
    return wt


def run_hook(root: Path, target: Path | str, lane: str | None) -> tuple[int, str]:
    payload = {"cwd": str(root), "tool_name": "Write", "tool_input": {"file_path": str(target)}}
    env = {"CLAUDE_PROJECT_DIR": str(root)}
    if lane is not None:
        env["CRINKL_LANE"] = lane
    return run_hook_raw(json.dumps(payload), env)


def run_hook_raw(stdin: str, env: dict[str, str]) -> tuple[int, str]:
    err = io.StringIO()
    with redirect_stderr(err):
        code = lanes.main(["hook"], stdin=io.StringIO(stdin), env=env)
    return code, err.getvalue()


# --- globs and config -------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "pattern", "expected"),
    [
        ("src/crinkl/a.py", "src/crinkl/**", True),
        ("src/crinkl/deep/er/a.py", "src/crinkl/**", True),
        ("src/crinklx/a.py", "src/crinkl/**", False),
        ("CLAUDE.md", "**/CLAUDE.md", True),
        ("src/crinkl/CLAUDE.md", "**/CLAUDE.md", True),
        ("src/crinkl/NOTCLAUDE.md", "**/CLAUDE.md", False),
        ("lanes.toml", "lanes.toml", True),
        ("docs/lanes.toml", "lanes.toml", False),
        ("a/b.py", "*.py", False),
        ("b.py", "*.py", True),
    ],
)
def test_glob_match(path: str, pattern: str, expected: bool) -> None:
    assert lanes.glob_match(path, pattern) is expected


def test_real_config_loads(config: lanes.Config) -> None:
    assert config.bot == "crinkl-bot"
    assert config.owner == "aayush24rai"
    assert {"library", "eval", "api", "web", "reviewer"} <= set(config.lanes)
    assert config.lanes["api"].active
    assert config.lanes["web"].active


@pytest.mark.parametrize(
    "text",
    [
        "owner_only = [\n",  # malformed TOML
        'owner_only = []\n[lanes.library]\nactive = true\nallow = ["src/**"]\n',  # no accounts
        'owner_only = []\n[accounts]\nowner = "o"\nbot = "b"\n'
        '[lanes.owner]\nactive = true\nallow = ["**"]\n',  # redefines owner
        'owner_only = []\n[accounts]\nowner = "o"\nbot = "b"\n'
        '[lanes.library]\nactive = "yes"\nallow = []\n',  # active not a bool
    ],
)
def test_bad_config_raises(tmp_path: Path, text: str) -> None:
    path = tmp_path / "lanes.toml"
    path.write_text(text)
    with pytest.raises(lanes.LaneError):
        lanes.load_config(path)


def test_missing_config_raises(tmp_path: Path) -> None:
    with pytest.raises(lanes.LaneError):
        lanes.load_config(tmp_path / "lanes.toml")


# --- check_path ---------------------------------------------------------------


@pytest.mark.parametrize(
    ("lane", "path"),
    [
        ("library", "src/crinkl/matching.py"),
        ("library", "tests/test_matching.py"),
        ("library", "docs/tasks/2026-12-01-x.md"),
        ("eval", "evals/data/synthetic/r1.png"),
        ("eval", "docs/tasks/2026-12-01-x.md"),
        ("web", "web/src/App.tsx"),
        ("web", "web/index.html"),
        ("api", "supabase/migrations/20261201000000_init.sql"),
        ("api", "supabase/tests/rls_test.sql"),
        ("owner", ".github/workflows/ci.yml"),
    ],
)
def test_allowed(config: lanes.Config, lane: str, path: str) -> None:
    assert lanes.check_path(config, lane, path) is None


@pytest.mark.parametrize(
    ("lane", "path", "fragment"),
    [
        ("library", "evals/data/x.txt", "outside the library lane"),
        ("library", "api/main.py", "outside the library lane"),
        ("eval", "src/crinkl/matching.py", "outside the eval lane"),
        ("library", "src/crinkl/CLAUDE.md", "owner-only"),
        ("library", "src/crinkl/claude.md", "owner-only"),  # case-insensitive disk
        ("library", "tools/test_lanes.py", "owner-only"),
        ("library", ".github/workflows/ci.yml", "owner-only"),
        ("library", "lanes.toml", "owner-only"),
        ("library", "tools/lanes.py", "owner-only"),
        ("library", "pyproject.toml", "owner-only"),
        ("eval", "evals/.gitleaksignore", "owner-only"),
        ("eval", "evals/pyproject.toml", "owner-only"),
        ("library", "src/crinkl/.claude/skills/x/SKILL.md", "owner-only"),
        ("library", "src/crinkl/ruff.toml", "owner-only"),
        ("library", "tests/.ruff.toml", "owner-only"),
        ("library", "tests/uv.toml", "owner-only"),
        ("library", "tests/.gitattributes", "owner-only"),
        ("library", "src/crinkl/.gitignore", "owner-only"),
        ("library", "src/crinkl/.mcp.json", "owner-only"),
        ("web", "web/package.json", "owner-only"),
        ("web", "web/package-lock.json", "owner-only"),
        ("web", "web/.npmrc", "owner-only"),
        ("web", "web/pnpm-lock.yaml", "owner-only"),
        ("web", "web/yarn.lock", "owner-only"),
        ("web", "web/bun.lockb", "owner-only"),
        ("web", "web/bun.lock", "owner-only"),
        ("api", "supabase/package.json", "owner-only"),
        ("web", "web/npm-shrinkwrap.json", "owner-only"),
        ("web", "web/.pnpmfile.cjs", "owner-only"),
        ("web", "web/.yarnrc.yml", "owner-only"),
        ("web", "web/.yarnrc", "owner-only"),
        ("web", "web/bunfig.toml", "owner-only"),
        ("web", "web/vite.config.ts", "owner-only"),
        ("web", "web/vitest.config.mts", "owner-only"),
        ("web", "web/playwright.config.ts", "owner-only"),
        ("web", "web/eslint.config.js", "owner-only"),
        ("web", "web/postcss.config.cjs", "owner-only"),
        ("web", "web/tailwind.config.ts", "owner-only"),
        ("web", "web/functions/api/x.ts", "owner-only"),
        ("web", "web/public/_headers", "owner-only"),
        ("web", "web/public/_redirects", "owner-only"),
        ("web", "web/wrangler.toml", "owner-only"),
        ("library", "workers/keep-alive/worker.mjs", "owner-only"),
        ("eval", "workers/keep-alive/worker.mjs", "owner-only"),
        ("api", "workers/keep-alive/worker.mjs", "owner-only"),
        ("web", "workers/keep-alive/worker.test.mjs", "owner-only"),
        ("web", "Workers/keep-alive/worker.mjs", "owner-only"),  # case-insensitive disk
        ("api", "supabase/config.toml", "owner-only"),
        ("api", "supabase/functions/x/index.ts", "owner-only"),
        ("api", "supabase/seed.sql", "owner-only"),
        ("api", "docs/tasks/2026-11-29-pilot-contracts.md", "owner-only"),
        ("web", "docs/tasks/2026-11-29-pilot-contracts.md", "owner-only"),
        ("api", "supabase/.temp/project-ref", "outside the api lane"),
        ("api", "supabase/x.sql", "outside the api lane"),
        ("web", "supabase/migrations/x.sql", "outside the web lane"),
        ("api", "web/src/App.tsx", "outside the api lane"),
        ("api", "api/main.py", "outside the api lane"),
        ("api", "src/crinkl/x.py", "outside the api lane"),
        ("reviewer", "src/crinkl/x.py", "outside the reviewer lane"),
        ("nosuch", "src/crinkl/x.py", "unknown lane"),
    ],
)
def test_denied(config: lanes.Config, lane: str, path: str, fragment: str) -> None:
    reason = lanes.check_path(config, lane, path)
    assert reason is not None
    assert fragment in reason


@pytest.mark.parametrize("path", ["src/crinkl/../../evals/x", "/etc/passwd", "", "."])
def test_unsafe_paths_raise(config: lanes.Config, path: str) -> None:
    with pytest.raises(lanes.LaneError):
        lanes.check_path(config, "library", path)


# --- check_diff (CI) ------------------------------------------------------------


def test_owner_pr_is_not_held_to_a_lane(config: lanes.Config) -> None:
    assert lanes.check_diff(config, "aayush24rai", "anything", [".github/workflows/ci.yml"]) == []


def test_outside_contributor_is_not_held_to_a_lane(config: lanes.Config) -> None:
    assert lanes.check_diff(config, "someone", "patch-1", ["src/crinkl/x.py"]) == []


def test_bot_pr_inside_lane_passes(config: lanes.Config) -> None:
    paths = ["src/crinkl/x.py", "tests/test_x.py"]
    assert lanes.check_diff(config, "crinkl-bot", "library/x", paths) == []


@pytest.mark.parametrize("head_ref", ["x", "library", "library/", "owner/x", "nosuch/x"])
def test_bot_branch_needs_lane_prefix(config: lanes.Config, head_ref: str) -> None:
    errors = lanes.check_diff(config, "crinkl-bot", head_ref, ["src/crinkl/x.py"])
    assert len(errors) == 1
    assert "<lane>/<slug>" in errors[0]


def test_bot_inactive_lane_fails(inactive_config_file: Path) -> None:
    config = lanes.load_config(inactive_config_file)
    assert lanes.check_diff(config, "crinkl-bot", "later/x", ["later/a.py"]) == [
        "lane 'later' is not active"
    ]


def test_bot_pr_lists_every_bad_path(config: lanes.Config) -> None:
    paths = ["src/crinkl/x.py", "evals/data/x.txt", "lanes.toml", "src/crinkl/../../evals/y"]
    errors = lanes.check_diff(config, "crinkl-bot", "library/x", paths)
    assert len(errors) == 3
    assert "evals/data/x.txt" in errors[0]
    assert "owner-only" in errors[1]
    assert "not a plain repo-relative path" in errors[2]


def test_check_diff_cli(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    argv = ["check-diff", "--config", str(CONFIG_FILE), "--author", "crinkl-bot"]
    assert lanes.main([*argv, "--head-ref", "library/x"], stdin=io.StringIO("evals/x\n")) == 1
    assert "::error::'evals/x' is outside the library lane" in capsys.readouterr().out
    assert lanes.main([*argv, "--head-ref", "library/x"], stdin=io.StringIO("src/crinkl/a\n")) == 0
    bad = tmp_path / "lanes.toml"
    bad.write_text("not toml [")
    bad_argv = ["check-diff", "--config", str(bad), "--author", "x", "--head-ref", "y"]
    assert lanes.main(bad_argv, stdin=io.StringIO("")) == 1


def test_codeowners_matches_owner_only(config: lanes.Config) -> None:
    lines = (REPO / ".github" / "CODEOWNERS").read_text(encoding="utf-8").splitlines()
    rules = [line.split() for line in lines if line.strip() and not line.startswith("#")]
    patterns = [rule[0] for rule in rules]
    assert len(patterns) == len(set(patterns))
    assert set(patterns) == set(config.owner_only)
    assert all(rule[1:] == [f"@{config.owner}"] for rule in rules)


def test_launch_check(capsys: pytest.CaptureFixture[str], inactive_config_file: Path) -> None:
    assert lanes.main(["launch-check", "--config", str(CONFIG_FILE), "library"]) == 0
    assert capsys.readouterr().out.strip() == "crinkl-bot"
    assert lanes.main(["launch-check", "--config", str(CONFIG_FILE), "web"]) == 0
    assert lanes.main(["launch-check", "--config", str(inactive_config_file), "later"]) == 1
    assert lanes.main(["launch-check", "--config", str(CONFIG_FILE), "owner"]) == 1


# --- hook --------------------------------------------------------------------


def test_hook_allows_path_in_lane(worktree: Path) -> None:
    assert run_hook(worktree, worktree / "src/crinkl/x.py", "library") == (0, "")


def test_hook_blocks_path_outside_lane(worktree: Path) -> None:
    code, err = run_hook(worktree, worktree / "evals/data/x.txt", "library")
    assert code == 2
    assert "outside the library lane" in err
    assert "Don't work around this" in err


def test_hook_blocks_owner_only_inside_lane(worktree: Path) -> None:
    code, err = run_hook(worktree, worktree / "src/crinkl/CLAUDE.md", "library")
    assert code == 2
    assert "owner-only" in err


def test_hook_blocks_traversal(worktree: Path) -> None:
    code, err = run_hook(worktree, f"{worktree}/src/crinkl/../../evals/x", "library")
    assert code == 2
    assert "'evals/x' is outside the library lane" in err


def test_hook_blocks_symlink_out_of_lane(worktree: Path) -> None:
    (worktree / "src/crinkl").mkdir(parents=True)
    (worktree / "evals").mkdir()
    (worktree / "src/crinkl/link").symlink_to(worktree / "evals")
    code, err = run_hook(worktree, worktree / "src/crinkl/link/x.txt", "library")
    assert code == 2
    assert "'evals/x.txt' is outside the library lane" in err


def test_hook_blocks_symlink_out_of_session_root(repo: Path, worktree: Path) -> None:
    (worktree / "src/crinkl").mkdir(parents=True)
    (worktree / "src/crinkl/link").symlink_to(repo)
    code, err = run_hook(worktree, worktree / "src/crinkl/link/src/crinkl/x.py", "library")
    assert code == 2
    assert "outside this session's worktree" in err


def test_hook_blocks_outside_session_root(repo: Path, worktree: Path) -> None:
    code, err = run_hook(worktree, repo / "src/crinkl/x.py", "library")
    assert code == 2
    assert "outside this session's worktree" in err
    code, _ = run_hook(worktree, Path.home() / ".claude/settings.json", "library")
    assert code == 2


def test_hook_unset_lane_in_main_checkout_is_owner(repo: Path) -> None:
    assert run_hook(repo, repo / ".github/workflows/ci.yml", None) == (0, "")


def test_hook_unset_lane_in_worktree_blocks(worktree: Path) -> None:
    code, err = run_hook(worktree, worktree / "src/crinkl/x.py", None)
    assert code == 2
    assert "CRINKL_LANE is not set" in err


def test_hook_unknown_lane_blocks(worktree: Path) -> None:
    code, err = run_hook(worktree, worktree / "src/crinkl/x.py", "nosuch")
    assert code == 2
    assert "unknown lane" in err


def test_hook_missing_config_fails_closed(worktree: Path) -> None:
    (worktree / "lanes.toml").unlink()
    code, err = run_hook(worktree, worktree / "src/crinkl/x.py", "library")
    assert code == 2
    assert "failing closed" in err


@pytest.mark.parametrize(
    "stdin", ["not json", "[]", '{"cwd": "/tmp"}', '{"tool_input": {"command": "ls"}}']
)
def test_hook_bad_input_fails_closed(worktree: Path, stdin: str) -> None:
    code, err = run_hook_raw(stdin, {"CLAUDE_PROJECT_DIR": str(worktree), "CRINKL_LANE": "library"})
    assert code == 2
    assert "failing closed" in err


def test_hook_reads_notebook_path(worktree: Path) -> None:
    payload = {
        "cwd": str(worktree),
        "tool_input": {"notebook_path": str(worktree / "evals/n.ipynb")},
    }
    env = {"CLAUDE_PROJECT_DIR": str(worktree), "CRINKL_LANE": "library"}
    code, _ = run_hook_raw(json.dumps(payload), env)
    assert code == 2


# --- reuse-check (launcher) ---------------------------------------------------------


@pytest.mark.parametrize(
    "paths",
    [
        ".CLAUDE/settings.local.json",  # case variant of .claude/ on macOS
        "CLAUDE.local.md",
        "src/crinkl/.claude/skills/x/SKILL.md",
        ".python-version",
        "docs/decisions/0099-fake.md",
        "src/crinkl/a.py\0tools/lanes.py",
    ],
)
def test_reuse_check_flags_owner_only(paths: str, capsys: pytest.CaptureFixture[str]) -> None:
    argv = ["reuse-check", "--config", str(CONFIG_FILE)]
    assert lanes.main(argv, stdin=io.StringIO(paths + "\0")) == 1
    assert "owner-only path" in capsys.readouterr().err


def test_reuse_check_passes_lane_files() -> None:
    paths = "src/crinkl/a.py\0tests/test_a.py\0docs/tasks/x.md\0"
    argv = ["reuse-check", "--config", str(CONFIG_FILE)]
    assert lanes.main(argv, stdin=io.StringIO(paths)) == 0
    assert lanes.main(argv, stdin=io.StringIO("")) == 0


# --- config-check and the bot identity (launcher) -------------------------------------

LAUNCHER = REPO / "tools" / "lane-session.sh"


def test_config_check_passes_the_keys_the_launcher_writes() -> None:
    keys = [
        "remote.origin.pushurl",
        "credential.helper",
        "credential.https://github.com.helper",
        "credential.https://github.com.helper",
        "user.name",
        "user.email",
    ]
    argv = ["config-check", "--config", str(CONFIG_FILE)]
    assert lanes.main(argv, stdin=io.StringIO("\0".join(keys) + "\0")) == 0
    assert lanes.main(argv, stdin=io.StringIO("user.name\0user.email\0")) == 0
    assert lanes.main(argv, stdin=io.StringIO("")) == 0


@pytest.mark.parametrize(
    "key",
    [
        "user.signingkey",
        "commit.gpgsign",
        "core.hookspath",
        "url.x.insteadof",
        "include.path",
        "author.email",
        "committer.name",
        "remote.origin.url",
        "credential.https://evil.example.helper",
        "credential.https://github.com.helperx",
        "user.name\ruser.email",  # a line break inside a subsection is one key, not two
    ],
)
def test_config_check_flags_any_other_key(key: str, capsys: pytest.CaptureFixture[str]) -> None:
    argv = ["config-check", "--config", str(CONFIG_FILE)]
    assert lanes.main(argv, stdin=io.StringIO(f"user.name\0{key}\0")) == 1
    assert f"unexpected git config key: {key!r}" in capsys.readouterr().err


def test_launcher_sets_and_checks_the_bot_identity() -> None:
    text = LAUNCHER.read_text()
    assert 'g config --worktree --replace-all user.name "$bot"' in text
    email = '"$bot_id+$bot@users.noreply.github.com"'
    assert f"g config --worktree --replace-all user.email {email}" in text
    assert "--null --name-only --list | lanes config-check ||" in text
    assert "for var in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do" in text
    assert 'ident=$(g var "$var")' in text


def test_launcher_clears_git_variables_before_any_git_call() -> None:
    code = [ln for ln in LAUNCHER.read_text().splitlines() if not ln.lstrip().startswith("#")]
    first_git = next(i for i, ln in enumerate(code) if re.search(r"(^|[\s$(])git\s", ln))
    unset_at = next(i for i, ln in enumerate(code) if ln.startswith("unset GIT_AUTHOR_NAME"))
    assert unset_at < first_git
    unset = ""
    for ln in code[unset_at:]:
        unset += ln.rstrip("\\")
        if not ln.endswith("\\"):
            break
    names = set(unset.split()[1:])
    expected = {"GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"}
    expected |= {"GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_DIR"}
    expected |= {"GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE"}
    assert expected <= names, expected - names


def _git_env(cwd: Path, home: Path, *args: str) -> str:
    """Git with a fake HOME and no system config or identity variables."""
    env = {"HOME": str(home), "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin"}
    env |= {"GIT_CONFIG_NOSYSTEM": "1", "XDG_CONFIG_HOME": str(home / ".config")}
    result = subprocess.run(  # noqa: S603 - fixed git argv in a temp repo
        ["git", *args],  # noqa: S607
        cwd=cwd,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def test_worktree_identity_beats_the_global_one(tmp_path: Path) -> None:
    home = tmp_path / "home"
    home.mkdir()
    (home / ".gitconfig").write_text(
        "[user]\n\tname = Owner\n\temail = owner@example.invalid\n[commit]\n\tgpgsign = false\n"
    )
    main, wt = tmp_path / "main", tmp_path / "wt"
    main.mkdir()
    _git_env(main, home, "init", "-q", "-b", "main")
    _git_env(main, home, "commit", "-q", "--allow-empty", "-m", "owner")
    _git_env(main, home, "config", "extensions.worktreeConfig", "true")
    _git_env(main, home, "worktree", "add", "-q", "-b", "web/x", str(wt))
    _git_env(wt, home, "config", "--worktree", "--replace-all", "user.name", "crinkl-bot")
    email = "362503437+crinkl-bot@users.noreply.github.com"
    _git_env(wt, home, "config", "--worktree", "--replace-all", "user.email", email)
    _git_env(wt, home, "commit", "-q", "--allow-empty", "-m", "lane")

    fmt = "--format=%an <%ae>|%cn <%ce>"
    bot = f"crinkl-bot <{email}>"
    assert _git_env(wt, home, "log", "-1", fmt) == f"{bot}|{bot}"
    owner = "Owner <owner@example.invalid>"
    assert _git_env(main, home, "log", "-1", fmt, "main") == f"{owner}|{owner}"
    # The global file and the main checkout's own config are untouched.
    assert "crinkl-bot" not in (home / ".gitconfig").read_text()
    assert "crinkl-bot" not in (main / ".git" / "config").read_text()
    keys = _git_env(wt, home, "config", "--worktree", "--null", "--name-only", "--list")
    argv = ["config-check", "--config", str(CONFIG_FILE)]
    assert lanes.main(argv, stdin=io.StringIO(keys)) == 0

    # Why the launcher checks `git var`: author.* in any config file beats user.*.
    with (home / ".gitconfig").open("a") as f:
        f.write("[author]\n\temail = owner@example.invalid\n")
    assert _git_env(wt, home, "var", "GIT_AUTHOR_IDENT").startswith(
        "crinkl-bot <owner@example.invalid> "
    )
