"""Result file parsing and the palette pin."""

import json
from pathlib import Path

import pytest
from fakes import DOC, FakeBackend

from fourfold.plot.palette import ALPHA, BACKGROUND, QUADRANTS, SOURCE
from fourfold.plot.results import PlotError, load_result
from fourfold.scoring import score_document

ROOT = Path(__file__).parent.parent
PALETTE = json.loads((ROOT / "assets" / "brand" / "palette.json").read_text())


def write(tmp_path, obj, name="r.json"):
    path = tmp_path / name
    path.write_text(obj if isinstance(obj, str) else json.dumps(obj))
    return path


@pytest.fixture
def result_dict():
    return score_document(
        DOC, FakeBackend(), tests=("compass",), runs=2, seed=3, source="a.txt"
    ).to_dict()


def test_palette_matches_brand_json():
    assert PALETTE["alpha"] == ALPHA
    assert PALETTE["background"] == BACKGROUND
    assert PALETTE["source"] == SOURCE
    assert PALETTE["quadrants"] == QUADRANTS


def test_loads_a_result(tmp_path, result_dict):
    loaded = load_result(write(tmp_path, result_dict))
    assert loaded.source == "a.txt"
    assert loaded.runs == 2
    assert loaded.tests["compass"].axes["economic"].per_run


def test_rejects_unknown_schema(tmp_path, result_dict):
    result_dict["schema"] = 9
    with pytest.raises(PlotError, match="schema 9"):
        load_result(write(tmp_path, result_dict))


def test_rejects_old_collection_format(tmp_path):
    old = {"collection": "x", "economic": 1, "social": 2, "progressive": 3, "answers": {}}
    with pytest.raises(PlotError, match="not a fourfold result"):
        load_result(write(tmp_path, old))


@pytest.mark.parametrize("body", ["[1, 2]", "not json", '"text"', "{}"])
def test_rejects_non_result_json(tmp_path, body):
    with pytest.raises(PlotError):
        load_result(write(tmp_path, body))


def test_rejects_truncated_result(tmp_path, result_dict):
    del result_dict["tests"]["compass"]["axes"]
    with pytest.raises(PlotError, match="malformed"):
        load_result(write(tmp_path, result_dict))


def test_missing_file(tmp_path):
    with pytest.raises(PlotError, match="Cannot read"):
        load_result(tmp_path / "nope.json")


def test_rejects_result_with_no_tests(tmp_path, result_dict):
    result_dict["tests"] = {}
    with pytest.raises(PlotError, match="no test"):
        load_result(write(tmp_path, result_dict))


@pytest.mark.parametrize("test, drop", [("compass", "social"), ("sapply", "progressive")])
def test_rejects_test_missing_required_axes(tmp_path, test, drop):
    data = score_document(DOC, FakeBackend(), runs=2, seed=1).to_dict()
    del data["tests"][test]["axes"][drop]
    with pytest.raises(PlotError, match=drop):
        load_result(write(tmp_path, data))


def test_rejects_test_with_empty_axes(tmp_path, result_dict):
    result_dict["tests"]["compass"]["axes"] = {}
    with pytest.raises(PlotError, match="economic"):
        load_result(write(tmp_path, result_dict))


def test_rejects_schema_1_and_says_to_rescore(tmp_path, result_dict):
    result_dict["schema"] = 1
    with pytest.raises(PlotError, match="schema 1.*fourfold score"):
        load_result(write(tmp_path, result_dict))


def test_loads_a_result_where_every_axis_is_null(tmp_path):
    result = score_document(
        DOC, FakeBackend(lambda t, p, c: "not_stated"), runs=2, seed=1
    )
    loaded = load_result(write(tmp_path, result.to_dict()))
    axis = loaded.tests["compass"].axes["economic"]
    assert axis.mean is None and axis.range is None
    assert axis.per_run == [None, None]


def test_loads_a_schema_3_result_with_a_methods_block(tmp_path, result_dict):
    result_dict["schema"] = 3
    result_dict["methods"] = {}
    assert load_result(write(tmp_path, result_dict)).source == "a.txt"
