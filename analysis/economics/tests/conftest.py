from pathlib import Path

import pytest

FIXTURE_ROOT = Path(__file__).parent / "fixtures" / "repo"


@pytest.fixture
def root() -> Path:
    """A tiny repo-shaped tree: warehouse/, registry/ laid out like the real one."""
    return FIXTURE_ROOT


@pytest.fixture(autouse=True)
def no_real_decisions(tmp_path_factory, monkeypatch):
    """The matcher reads the user's real overrides by default. Tests build their own synthetic
    towns, so point them at an empty decisions file unless a test passes its own."""
    from econ import decisions

    empty = tmp_path_factory.mktemp("decisions") / "town-decisions.yaml"
    empty.write_text('schema_version: "1.0"\ndecisions: []\n', encoding="utf-8")
    monkeypatch.setattr(decisions, "DECISIONS_FILE", empty)
