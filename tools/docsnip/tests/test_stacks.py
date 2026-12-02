"""`docsnip stack`: the one docs environment up on a machine."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from docsnip import stacks


def _compose_ls(monkeypatch: pytest.MonkeyPatch, entries: list[dict]) -> None:
    def fake_run(cmd, **kwargs):
        assert cmd[:3] == ["docker", "compose", "ls"]
        return subprocess.CompletedProcess(
            cmd, 0, stdout=json.dumps(entries), stderr=""
        )

    monkeypatch.setattr(stacks.subprocess, "run", fake_run)


def test_running_keeps_only_docs_environments(monkeypatch: pytest.MonkeyPatch):
    _compose_ls(
        monkeypatch,
        [
            {
                "Name": "uc-docs",
                "Status": "running(1)",
                "ConfigFiles": "/a/docs-factory/envs/unitycatalog/compose.yaml",
            },
            {
                "Name": "server",
                "Status": "running(1)",
                "ConfigFiles": "/a/docs-factory/server/docker-compose.yml",
            },
        ],
    )
    [stack] = stacks.running()
    assert stack.project == "uc-docs"
    assert stack.env == "unitycatalog"
    assert stack.compose == Path("/a/docs-factory/envs/unitycatalog/compose.yaml")


def test_running_is_empty_without_docker(monkeypatch: pytest.MonkeyPatch):
    def no_docker(cmd, **kwargs):
        raise FileNotFoundError("docker")

    monkeypatch.setattr(stacks.subprocess, "run", no_docker)
    assert stacks.running() == []


def test_busy_message_names_the_stack_and_the_way_out():
    stack = stacks.Stack("uc-docs", "running(1)", Path("/b/envs/uc-aws/compose.yaml"))
    message = stacks.busy_message([stack])
    assert "uc-aws" in message
    assert "/b/envs/uc-aws/compose.yaml" in message
    assert "just env-down" in message


def test_up_refuses_an_unknown_environment(tmp_path: Path):
    (tmp_path / "envs" / "uc").mkdir(parents=True)
    (tmp_path / "envs" / "uc" / "compose.yaml").write_text("services: {}\n")
    with pytest.raises(SystemExit, match="one of: uc"):
        stacks.up(tmp_path, "nope")


def test_compose_supplies_a_fixed_minted_secret_unless_set(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    env_dir = tmp_path / "uc-mlflow"
    env_dir.mkdir()
    (env_dir / "plan.json").write_text(
        json.dumps({"secrets": [{"name": "KEK", "required": True, "minted": True}]})
    )
    seen: list[dict] = []

    def fake_run(cmd, **kwargs):
        seen.append(kwargs["env"])
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr(stacks.subprocess, "run", fake_run)
    monkeypatch.delenv("KEK", raising=False)
    stacks.compose_up(env_dir / "compose.yaml")
    monkeypatch.setenv("KEK", "mine")
    stacks.compose_up(env_dir / "compose.yaml")
    assert [env["KEK"] for env in seen] == ["docs-factory-uc-mlflow", "mine"]
