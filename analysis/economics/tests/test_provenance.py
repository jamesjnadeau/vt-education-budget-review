import hashlib
from pathlib import Path

import yaml

from econ import provenance


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def test_write_pins_inputs_and_hashes_outputs(tmp_path, root):
    inp1 = root / "warehouse" / "census" / "decennial-town.yaml"
    inp2 = root / "registry" / "school-closures.yaml"
    out_dir = tmp_path / "derived" / "economics"
    out_dir.mkdir(parents=True)
    out = out_dir / "comparisons.yaml"
    out.write_text("schema_version: '1.0'\n")

    provenance.write(out_dir, [inp1, inp2], "economics/comparison-towns", "1.0.0", [out],
                     command="match", root=root, parameters={"k": 5})

    doc = yaml.safe_load((out_dir / "provenance.yaml").read_text())
    assert doc["schema_version"] == "1.0" and doc["kind"] == "derived"
    assert doc["entity"] == "source/vt-budget-pipeline"
    d = doc["derivation"]
    assert d["algorithm"] == "economics/comparison-towns" and d["algorithm_version"] == "1.0.0"
    assert d["run_by"] == "uv run econ match"
    assert d["parameters"] == {"k": 5}
    refs = {i["ref"]: i for i in d["inputs"]}
    assert set(refs) == {"warehouse/census/decennial-town.yaml", "registry/school-closures.yaml"}
    for path, ref in ((inp1, "warehouse/census/decennial-town.yaml"), (inp2, "registry/school-closures.yaml")):
        assert refs[ref]["pinned_by"] == "sha256" and refs[ref]["pin"] == sha(path)
    assert d["output_file"] == "comparisons.yaml" and d["output_sha256"] == sha(out)
    assert d["run_id"].endswith("/" + sha(out)[:6])
    assert "outputs" not in d  # a single output needs no list


def test_several_outputs_are_each_hashed(tmp_path, root):
    out_dir = tmp_path
    a, b = out_dir / "comparisons.yaml", out_dir / "series.yaml"
    a.write_text("a: 1\n")
    b.write_text("b: 2\n")
    provenance.write(out_dir, [root / "registry" / "school-closures.yaml"], "x/y", "1.0.0", [a, b],
                     command="series", root=root)
    d = yaml.safe_load((out_dir / "provenance.yaml").read_text())["derivation"]
    assert d["output_file"] == "comparisons.yaml" and d["output_sha256"] == sha(a)
    assert d["outputs"] == [{"file": "comparisons.yaml", "sha256": sha(a)},
                            {"file": "series.yaml", "sha256": sha(b)}]


def test_inputs_are_sorted_so_the_record_does_not_depend_on_call_order(tmp_path, root):
    a = tmp_path / "o.yaml"
    a.write_text("x: 1\n")
    i1 = root / "warehouse" / "census" / "decennial-town.yaml"
    i2 = root / "registry" / "school-closures.yaml"
    provenance.write(tmp_path, [i1, i2], "x/y", "1.0.0", [a], command="match", root=root)
    first = yaml.safe_load((tmp_path / "provenance.yaml").read_text())["derivation"]["inputs"]
    provenance.write(tmp_path, [i2, i1], "x/y", "1.0.0", [a], command="match", root=root)
    second = yaml.safe_load((tmp_path / "provenance.yaml").read_text())["derivation"]["inputs"]
    assert first == second


def test_missing_input_is_an_error_not_a_blank_pin(tmp_path, root):
    import pytest
    a = tmp_path / "o.yaml"
    a.write_text("x: 1\n")
    with pytest.raises(FileNotFoundError):
        provenance.write(tmp_path, [root / "nope.yaml"], "x/y", "1.0.0", [a], command="match", root=root)
