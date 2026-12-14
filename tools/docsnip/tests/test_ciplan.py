"""`docsnip plan`: per-lane script selection and duration-balanced shards."""

from __future__ import annotations

import json

from docsnip import ciplan
from docsnip.scriptmeta import parse_script


def _script(repo, rel: str, table: str = ""):
    path = repo / "content" / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    (path.parent.parent / "index.md").write_text("---\ntitle: x\n---\n")
    path.write_text(
        "# /// script\n# dependencies = []\n"
        + (f"#\n# [tool.docs-factory]\n{table}" if table else "")
        + "# ///\n"
    )
    if "compose" in table:
        (path.parent / "compose.yaml").write_text("services: {}\n")
    return parse_script(path)


def _repo(tmp_path):
    return [
        _script(tmp_path, "delta/how-to/001-read/snippets/read.py"),
        _script(
            tmp_path,
            "delta/how-to/001-read/snippets/read_pyspark.py",
            '# lane = "spark"\n',
        ),
        _script(tmp_path, "delta/how-to/002-write/snippets/write.py"),
        _script(
            tmp_path,
            "unitycatalog/how-to/001-tables/snippets/tables.py",
            '# compose = "compose.yaml"\n',
        ),
    ]


def _selected(tmp_path, changed):
    return {m.path.name for m in ciplan.select(_repo(tmp_path), tmp_path, changed)}


def test_no_change_set_selects_everything(tmp_path) -> None:
    assert len(_selected(tmp_path, None)) == 4


def test_a_page_change_selects_that_pages_scripts(tmp_path) -> None:
    changed = ["content/delta/how-to/001-read/index.md"]
    assert _selected(tmp_path, changed) == {"read.py", "read_pyspark.py"}


def test_a_release_change_selects_its_project(tmp_path) -> None:
    changed = ["content/delta/release.yml"]
    assert _selected(tmp_path, changed) == {"read.py", "read_pyspark.py", "write.py"}


def test_an_envs_change_selects_service_scripts(tmp_path) -> None:
    assert _selected(tmp_path, ["envs/unitycatalog/compose.yaml"]) == {"tables.py"}


def test_a_harness_change_selects_everything(tmp_path) -> None:
    assert len(_selected(tmp_path, ["content/conftest.py"])) == 4


def test_an_unrelated_change_selects_nothing(tmp_path) -> None:
    assert _selected(tmp_path, ["site/src/main.tsx"]) == set()


def test_plan_lists_only_lanes_with_scripts(tmp_path) -> None:
    plan = ciplan.plan(
        _repo(tmp_path), tmp_path, ["content/delta/how-to/001-read/x.md"]
    )
    assert [(s["id"], s["lane"], s["shard"]) for s in plan] == [
        ("default-1", "default", "1/1"),
        ("spark-1", "spark", "1/1"),
    ]
    assert plan[0]["scripts"] == ["content/delta/how-to/001-read/snippets/read.py"]


def test_toolchain_flags_follow_the_lane_and_the_shards_runners(tmp_path) -> None:
    plan = {s["lane"]: s for s in ciplan.plan(_repo(tmp_path), tmp_path, None)}
    assert not plan["default"]["java"]
    assert plan["spark"]["java"]
    assert plan["services"]["java"]
    assert not any(plan["services"][k] for k in ("scala", "jbang", "rust"))


def test_a_jvm_lane_verifier_alone_gets_both_jvm_tools(tmp_path) -> None:
    verifier = _script(
        tmp_path,
        "unitycatalog/how-to/026-server/snippets/run_server_cli.py",
        '# lane = "jvm"\n# verifies = "run_server.sh"\n',
    )
    [shard] = ciplan.plan([verifier], tmp_path, None)
    assert shard["lane"] == "jvm"
    assert shard["java"] and shard["jbang"] and shard["scala"]


def test_shards_balance_by_duration() -> None:
    durations = {"a": 200, "b": 100, "c": 90, "d": 20}
    assert ciplan.shard(list(durations), durations, max_shards=2) == [
        ["a"],
        ["b", "c", "d"],
    ]


def test_shard_count_follows_total_duration_up_to_the_cap() -> None:
    paths = [f"s{i}" for i in range(10)]
    assert len(ciplan.shard(paths, {}, max_shards=8)) == 4  # 450s / 120s
    assert len(ciplan.shard(paths, {}, max_shards=2)) == 2
    assert ciplan.shard([], {}, max_shards=4) == []


def test_load_durations_folds_every_shard_file_under_a_dir(tmp_path) -> None:
    (tmp_path / "durations-services-1").mkdir()
    (tmp_path / "durations-services-1" / "durations.json").write_text(
        json.dumps({"a.py": 12.4})
    )
    (tmp_path / "durations-spark-1").mkdir()
    (tmp_path / "durations-spark-1" / "durations.json").write_text(
        json.dumps({"b.py": 20})
    )
    assert ciplan.load_durations(tmp_path) == {"a.py": 12.4, "b.py": 20}


def test_load_durations_is_empty_without_a_recorded_run(tmp_path) -> None:
    assert ciplan.load_durations(None) == {}
    assert ciplan.load_durations(tmp_path / "missing") == {}


def test_plan_packs_by_the_durations_it_is_given(tmp_path) -> None:
    scripts = [
        _script(
            tmp_path,
            f"unitycatalog/how-to/00{i}-x/snippets/s{i}.py",
            '# compose = "compose.yaml"\n',
        )
        for i in range(3)
    ]
    slow = "content/unitycatalog/how-to/000-x/snippets/s0.py"
    plan = ciplan.plan(scripts, tmp_path, None, {slow: 400})
    assert plan[0]["scripts"] == [slow]
