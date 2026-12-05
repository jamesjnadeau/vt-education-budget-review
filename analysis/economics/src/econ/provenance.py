"""Provenance for committed derived products.

Writes ``provenance.yaml`` beside the outputs, in the shape of
``derived/school-municipality/provenance.yaml`` and valid against
``schemas/provenance-1.0.schema.json`` (``kind: derived``): the algorithm and its
version, every input pinned by sha256, the command that reran it, and the sha256
of each output. CI re-checks hashes; it never runs Python.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from .load import repo_root

PROVENANCE_ENTITY = "source/vt-budget-pipeline"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _ref(path: Path, root: Path) -> str:
    """Repo-relative POSIX path when the file is inside the repo, else the path as given."""
    try:
        return Path(path).resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return Path(path).as_posix()


def write(
    out_dir: Path,
    inputs: list[Path],
    algorithm: str,
    version: str,
    outputs: list[Path],
    *,
    command: str = "match",
    parameters: dict[str, Any] | None = None,
    note: str | None = None,
    root: Path | None = None,
    now: datetime | None = None,
) -> Path:
    """Write ``<out_dir>/provenance.yaml`` and return its path.

    ``inputs`` and ``outputs`` must exist: an input that cannot be hashed is not
    pinned, and the output could not be reproduced from it. Inputs are written
    sorted by path, so call order does not change the record. The first output
    fills the schema's single ``output_file`` / ``output_sha256``; when there is
    more than one, every output is also listed under ``outputs``.
    """
    if not outputs:
        raise ValueError("provenance needs at least one output")
    base = Path(root) if root is not None else repo_root()
    out_dir = Path(out_dir)

    pinned = sorted(
        ({"ref": _ref(p, base), "pinned_by": "sha256", "pin": sha256_file(p)} for p in map(Path, inputs)),
        key=lambda i: i["ref"],
    )
    hashed_outputs = [{"file": Path(p).name, "sha256": sha256_file(p)} for p in map(Path, outputs)]
    first = hashed_outputs[0]

    moment = now or datetime.now(timezone.utc)
    stamp = moment.strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"
    derivation: dict[str, Any] = {
        "algorithm": algorithm,
        "algorithm_version": version,
        "engine": None,
        "inputs": pinned,
        "parameters": parameters,
        "run_id": f"{stamp}/{first['sha256'][:6]}",
        "run_by": f"uv run econ {command}",
        "output_file": first["file"],
        "output_sha256": first["sha256"],
    }
    if len(hashed_outputs) > 1:
        derivation["outputs"] = hashed_outputs
    if note:
        derivation["note"] = note

    doc = {
        "schema_version": "1.0",
        "kind": "derived",
        "entity": PROVENANCE_ENTITY,
        "derivation": derivation,
    }
    path = out_dir / "provenance.yaml"
    path.write_text(yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=100), encoding="utf-8")
    return path
