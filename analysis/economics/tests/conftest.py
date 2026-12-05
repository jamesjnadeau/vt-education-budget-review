from pathlib import Path

import pytest

FIXTURE_ROOT = Path(__file__).parent / "fixtures" / "repo"


@pytest.fixture
def root() -> Path:
    """A tiny repo-shaped tree: warehouse/, registry/ laid out like the real one."""
    return FIXTURE_ROOT
