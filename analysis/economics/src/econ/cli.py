"""`uv run econ <command>`."""

from __future__ import annotations

import sys


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    print("usage: uv run econ match", file=sys.stderr)
    return 2 if args else 0
