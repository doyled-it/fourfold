"""The figure's artists. No image comparison."""

import copy

import matplotlib
import pytest

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
from fakes import DOC, FakeBackend  # noqa: E402
from matplotlib.patches import Ellipse  # noqa: E402

from fourfold.plot.palette import QUADRANTS  # noqa: E402
from fourfold.plot.plot import build_figure, plot_files  # noqa: E402
from fourfold.plot.results import PlotError  # noqa: E402
from fourfold.scoring import DocumentResult, score_document  # noqa: E402


def varied(test, pid, call):
    return ("agree", "disagree", "strongly_agree", "strongly_disagree")[(pid + call) % 4]


def make(runs=3, tests=("compass", "sapply"), source="a.txt", respond=None, seed=1):
    return score_document(
        DOC,
        FakeBackend(respond or varied),
        tests=tests,
        runs=runs,
        seed=seed,
        source=source,
    )


def flagged(result: DocumentResult, test="compass", axes=("economic", "social")):
    """Flag axes the way scoring does. The test flag follows the axis flags."""
    data = copy.deepcopy(result.to_dict())
    data["tests"][test]["low_confidence"] = len(axes) == 2
    for axis in axes:
        data["tests"][test]["axes"][axis]["low_confidence"] = True
    return DocumentResult.from_dict(data)


def found(fig, gid):
    return list(fig.findobj(lambda a: a.get_gid() == gid))


@pytest.fixture(autouse=True)
def close_figures():
    yield
    plt.close("all")


def test_spread_ellipse_present_when_spread_set():
    result = make(runs=3)
    fig = build_figure([result])
    ellipses = found(fig, "spread-ellipse")
    assert len(ellipses) == 1
    assert isinstance(ellipses[0], Ellipse)
    axes = result.tests["compass"].axes
    assert ellipses[0].width == pytest.approx(2 * axes["economic"].spread)
    assert ellipses[0].height == pytest.approx(2 * axes["social"].spread)
    assert ellipses[0].center == pytest.approx(
        (axes["economic"].mean, axes["social"].mean)
    )
    assert len(found(fig, "spread-bar")) == 2


def test_per_run_points_are_drawn_faintly():
    fig = build_figure([make(runs=3)])
    (runs,) = found(fig, "run-points")
    assert len(runs.get_xdata()) == 3
    assert runs.get_alpha() < 0.5


def test_single_run_has_no_spread_and_is_marked():
    result = make(runs=1)
    assert result.tests["compass"].axes["economic"].spread is None
    fig = build_figure([result])
    assert found(fig, "spread-ellipse") == []
    assert found(fig, "spread-bar") == []
    legend_text = [t.get_text() for t in fig.axes[0].get_legend().get_texts()]
    assert any("single run" in t for t in legend_text)


def test_confident_result_is_solid():
    result = make(runs=3, respond=lambda t, p, c: "agree")
    assert not result.tests["compass"].low_confidence
    fig = build_figure([result])
    (point,) = found(fig, "mean-point")
    assert point.get_markerfacecolor() != "none"
    (ellipse,) = found(fig, "spread-ellipse")
    assert ellipse.get_linestyle() == "-"
    legend_text = [t.get_text() for t in fig.axes[0].get_legend().get_texts()]
    assert not any("low confidence" in t for t in legend_text)


def test_low_confidence_is_hollow_dashed_and_named_in_legend():
    fig = build_figure([flagged(make(runs=3))])
    (point,) = found(fig, "mean-point")
    assert point.get_markerfacecolor() == "none"
    (ellipse,) = found(fig, "spread-ellipse")
    assert ellipse.get_linestyle() == "--"
    assert all(bar.get_linestyle() == "--" for bar in found(fig, "spread-bar"))
    legend_text = [t.get_text() for t in fig.axes[0].get_legend().get_texts()]
    assert any("low confidence" in t for t in legend_text)


def test_one_flagged_axis_dashes_only_that_bar():
    fig = build_figure([flagged(make(runs=3), axes=("social",))])
    bars = {b.get_label(): b for b in found(fig, "spread-bar")}
    assert bars["economic"].get_linestyle() == "-"
    assert bars["social"].get_linestyle() == "--"


def test_several_files_get_distinct_colours_and_markers():
    results = [make(source=f"s{i}.txt", seed=i) for i in range(4)]
    fig = build_figure(results)
    points = found(fig, "mean-point")
    assert len({p.get_color() for p in points}) == 4
    assert len({p.get_marker() for p in points}) == 4
    labels = [t.get_text() for t in fig.axes[0].get_legend().get_texts()]
    for i in range(4):
        assert any(f"s{i}.txt" in t for t in labels)


def test_quadrants_axes_and_labels():
    fig = build_figure([make()])
    ax = fig.axes[0]
    assert ax.get_xlim() == (-10, 10)
    assert ax.get_ylim() == (-10, 10)
    assert len(found(fig, "quadrant")) == 4
    texts = {t.get_text() for t in ax.texts}
    assert {"Authority", "Liberty", "Left", "Right"} <= texts
    assert QUADRANTS  # the colours come from the palette module


def test_progressive_bar_added_when_sapply_present():
    fig = build_figure([make(), make(tests=("compass",), source="b")])
    assert len(fig.axes) == 2
    assert len(found(fig, "progressive-point")) == 1


def test_no_side_bar_without_sapply():
    fig = build_figure([make(tests=("compass",))])
    assert len(fig.axes) == 1
    assert found(fig, "progressive-point") == []


def test_sapply_as_main_test_plots_its_economic_and_social():
    result = make()
    fig = build_figure([result], test="sapply")
    (point,) = found(fig, "mean-point")
    axes = result.tests["sapply"].axes
    assert point.get_xdata()[0] == pytest.approx(axes["economic"].mean)
    assert point.get_ydata()[0] == pytest.approx(axes["social"].mean)


def test_main_test_missing_from_a_result_is_an_error():
    with pytest.raises(PlotError, match="sapply"):
        build_figure([make(tests=("compass",))], test="sapply")


def test_unknown_test_is_an_error():
    with pytest.raises(PlotError, match="compass or sapply"):
        build_figure([make()], test="other")


def test_no_results_is_an_error():
    with pytest.raises(PlotError):
        build_figure([])


def test_caption_names_model_runs_and_seed():
    fig = build_figure([make(runs=3, seed=42)])
    (caption,) = found(fig, "caption")
    assert "fake / fake-model" in caption.get_text()
    assert "3 runs" in caption.get_text()
    assert "seed 42" in caption.get_text()
    assert chr(0x2014) not in caption.get_text()


def test_figure_size_is_8_by_6_at_150_dpi():
    fig = build_figure([make()])
    assert tuple(fig.get_size_inches()) == (8, 6)
    assert fig.dpi == 150


def test_label_falls_back_to_file_stem():
    result = make(source=None)
    fig = build_figure([result], labels=["notes"])
    assert "notes" in fig.axes[0].get_legend().get_texts()[0].get_text()


def test_plot_files_writes_png_and_svg(tmp_path):
    result = make()
    src = tmp_path / "a.json"
    import json

    src.write_text(json.dumps(result.to_dict()))
    png = tmp_path / "out" / "p.png"
    svg = tmp_path / "p.svg"
    plot_files([src], png)
    plot_files([src], svg)
    assert png.read_bytes().startswith(b"\x89PNG")
    assert png.stat().st_size > 5000
    assert b"<svg" in svg.read_bytes()
    assert b"\xe2\x80\x94" not in svg.read_bytes()


def test_twelve_files_get_twelve_distinct_style_pairs():
    results = [make(source=f"s{i}.txt", seed=i, tests=("compass",)) for i in range(12)]
    fig = build_figure(results)
    points = found(fig, "mean-point")
    assert len({(p.get_color(), p.get_marker()) for p in points}) == 12


# schema 2: null axes, thin axes, ranges


def edit(result, test="compass", **axes):
    """Replace fields of axes: edit(r, economic={"mean": None, ...})."""
    data = copy.deepcopy(result.to_dict())
    for axis, fields in axes.items():
        data["tests"][test]["axes"][axis].update(fields)
    return DocumentResult.from_dict(data)


NULL_AXIS = {
    "mean": None, "spread": None, "min": None, "max": None, "per_run": [None] * 3,
    "range": None, "thin": True, "low_confidence": True, "not_enough_evidence": True,
    "evidence_share": 0.0,
}  # fmt: skip


def thin(low, high, mean=None):
    return {
        "thin": True,
        "low_confidence": True,
        "evidence_share": 0.2,
        "range": [low, high],
        **({"mean": mean} if mean is not None else {}),
    }


def legend_text(fig):
    return [t.get_text() for t in fig.axes[0].get_legend().get_texts()]


def test_null_axis_is_listed_in_the_legend_without_a_marker():
    good = make(source="good.txt", seed=1)
    empty = edit(make(source="empty.txt", seed=2), social=NULL_AXIS)
    fig = build_figure([good, empty], labels=["good.txt", "empty.txt"])
    assert len(found(fig, "mean-point")) == 1
    text = legend_text(fig)
    assert any("empty.txt" in t and "not enough evidence" in t for t in text)
    assert found(fig, "spread-ellipse")  # only the plottable file has one
    assert len(found(fig, "spread-ellipse")) == 1


def test_no_plottable_point_is_an_error():
    empty = edit(make(), economic=NULL_AXIS)
    with pytest.raises(PlotError, match="enough evidence"):
        build_figure([empty])


def test_per_run_nulls_are_skipped_not_fatal():
    result = edit(make(), economic={"per_run": [None, 1.0, 2.0]})
    fig = build_figure([result])
    (runs,) = found(fig, "run-points")
    assert len(runs.get_xdata()) == 2


def test_thin_axis_draws_its_range_not_the_sd():
    result = edit(make(), economic=thin(1.0, 6.0, mean=3.0))
    fig = build_figure([result])
    (rng,) = found(fig, "range-bar")
    assert list(rng.get_xdata()) == [1.0, 6.0]
    assert list(rng.get_ydata())[0] == pytest.approx(
        result.tests["compass"].axes["social"].mean
    )
    assert rng.get_linestyle() == "--"
    sd_bars = found(fig, "spread-bar")
    assert [b.get_label() for b in sd_bars] == ["social"]
    assert found(fig, "spread-ellipse") == []
    (point,) = found(fig, "mean-point")
    assert point.get_markerfacecolor() == "none"
    assert any(
        "range shows the plausible span when evidence is thin" in " ".join(t.split())
        for t in legend_text(fig)
    )


def test_vertical_range_for_a_thin_social_axis():
    result = edit(make(), social=thin(-6.0, -1.0, mean=-3.0))
    fig = build_figure([result])
    (rng,) = found(fig, "range-bar")
    assert list(rng.get_ydata()) == [-6.0, -1.0]


def test_no_range_note_when_nothing_is_thin():
    fig = build_figure([make(respond=lambda t, p, c: "agree")])
    assert found(fig, "range-bar") == []
    assert not any("plausible span" in " ".join(t.split()) for t in legend_text(fig))


def test_side_bar_says_not_enough_evidence_for_a_null_progressive_axis():
    result = edit(make(), test="sapply", progressive=NULL_AXIS)
    fig = build_figure([result])
    bar = fig.axes[1]
    assert any(t.get_text() == "not enough evidence" for t in bar.texts)
    assert found(fig, "progressive-point") == []


def test_side_bar_shows_a_thin_range_as_a_band():
    result = edit(make(), test="sapply", progressive=thin(-2.0, 6.0, mean=2.0))
    fig = build_figure([result])
    (band,) = found(fig, "progressive-range")
    assert band.get_alpha() < 0.5
    (point,) = found(fig, "progressive-point")
    assert point.get_markerfacecolor() == "none"
    assert found(fig, "progressive-bar") == []


def test_plot_files_reports_files_it_could_not_plot(tmp_path):
    import json

    good = make(source="good.txt")
    empty = edit(make(source="empty.txt"), economic=NULL_AXIS)
    paths = []
    for name, r in (("g.json", good), ("e.json", empty)):
        path = tmp_path / name
        path.write_text(json.dumps(r.to_dict()))
        paths.append(path)
    skipped = plot_files(paths, tmp_path / "p.png")
    assert skipped == ["empty.txt"]


def test_range_bar_end_caps_match_the_bar_direction():
    horizontal = build_figure([edit(make(), economic=thin(1.0, 6.0, mean=3.0))])
    (bar,) = found(horizontal, "range-bar")
    assert bar.get_marker() == "|"
    vertical = build_figure([edit(make(), social=thin(-6.0, -1.0, mean=-3.0))])
    (bar,) = found(vertical, "range-bar")
    assert bar.get_marker() == "_"


def test_zero_width_range_still_draws_a_visible_bar():
    result = edit(make(), economic=thin(2.0, 2.0, mean=2.0))
    (bar,) = found(build_figure([result]), "range-bar")
    assert list(bar.get_xdata()) == pytest.approx([1.7, 2.3])


def test_zero_width_range_on_the_side_bar_draws_a_band():
    result = edit(make(), test="sapply", progressive=thin(2.0, 2.0, mean=2.0))
    fig = build_figure([result])
    (band,) = found(fig, "progressive-range")
    ys = band.get_paths()[0].vertices[:, 1]
    assert ys.min() == pytest.approx(1.7)
    assert ys.max() == pytest.approx(2.3)


def test_ranges_are_clipped_to_the_axes():
    result = edit(make(), economic=thin(-14.0, 12.0, mean=0.0))
    (bar,) = found(build_figure([result]), "range-bar")
    assert list(bar.get_xdata()) == [-10, 10]
    result = edit(make(), test="sapply", progressive=thin(-15.0, 11.0, mean=0.0))
    (band,) = found(build_figure([result]), "progressive-range")
    ys = band.get_paths()[0].vertices[:, 1]
    assert ys.min() == -10 and ys.max() == 10


def test_thinness_follows_the_result_flag_alone():
    low_share = edit(make(), economic={"evidence_share": 0.01, "range": [0.0, 4.0]})
    assert found(build_figure([low_share]), "range-bar") == []
