"""The figure's artists. No image comparison."""

import copy

import matplotlib
import pytest

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
from fakes import FakeBackend  # noqa: E402
from matplotlib.patches import Ellipse  # noqa: E402

from fourfold.plot.palette import QUADRANTS  # noqa: E402
from fourfold.plot.plot import build_figure, plot_files  # noqa: E402
from fourfold.plot.results import PlotError  # noqa: E402
from fourfold.scoring import DocumentResult, score_document  # noqa: E402


def varied(test, pid, call):
    return ("agree", "disagree", "strongly_agree", "strongly_disagree")[(pid + call) % 4]


def make(runs=3, tests=("compass", "sapply"), source="a.txt", respond=None, seed=1):
    return score_document(
        "doc",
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
