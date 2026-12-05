"""`uv run econ <command>`."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="econ", description="Economics section analysis.")
    sub = parser.add_subparsers(dest="command", required=True)

    m = sub.add_parser("match", help="propose comparison towns -> derived/economics/comparisons.yaml")
    m.add_argument("--root", type=Path, default=None, help="repo root (default: this repo)")
    m.add_argument("--out", type=Path, default=None, help="output directory (default: <root>/derived/economics)")
    m.add_argument("--check", action="store_true", help="recompute and compare; write nothing, exit 1 if different")

    args = parser.parse_args(sys.argv[1:] if argv is None else argv)

    if args.command == "match":
        from . import match

        try:
            code = match.run(args.root, args.out, check=args.check)
        except match.InsufficientComparisons as err:
            print(f"econ match: {err}", file=sys.stderr)
            return 1
        if args.check and code:
            print("econ match --check: derived/economics/comparisons.yaml is out of date; rerun `uv run econ match`.",
                  file=sys.stderr)
        elif not args.check:
            print("wrote derived/economics/comparisons.yaml and provenance.yaml")
        return code
    return 2
