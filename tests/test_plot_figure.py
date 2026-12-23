"""The figure's artists. No image comparison."""

import copy

import matplotlib
import pytest

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from fakes import DOC, FakeBackend  # noqa: E402
from matplotlib.image import AxesImage  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

from fourfold.plot.palette import QUADRANTS  # noqa: E402
from fourfold.plot.plot import build_figure as _build_figure  # noqa: E402
from fourfold.plot.plot import plot_files  # noqa: E402
from fourfold.plot.results import PlotError  # noqa: E402
from fourfold.scoring import DocumentResult, score_document  # noqa: E402


def build_figure(results, labels=None, test="compass", runs=True):
    """Most tests look at the run cloud, so they draw it. The default is tested apart."""
    return _build_figure(results, labels, test, runs)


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


# the run cloud: range box, run dots, mean marker


def per_run(result, econ, soc, test="compass"):
    return edit(result, test=test, economic={"per_run": econ}, social={"per_run": soc})


def plain_box(fig):
    return [b for b in found(fig, "range-box") if isinstance(b, Rectangle)]


def fading_box(fig):
    return [b for b in found(fig, "range-box") if isinstance(b, AxesImage)]


def edges(fig):
    """Range edge lines as (orientation, position)."""
    out = []
    for line in found(fig, "range-edge"):
        xs, ys = list(line.get_xdata()), list(line.get_ydata())
        out.append(("v", xs[0]) if xs[0] == xs[1] else ("h", ys[0]))
    return out


def alpha_of(image):
    return np.asarray(image.get_array())[..., 3]


def test_no_dashed_lines_and_no_hollow_markers_anywhere():
    figures = [
        build_figure([make(runs=3)]),
        build_figure([flagged(make(runs=3))]),
        build_figure([edit(make(), economic=thin(1.0, 6.0, mean=3.0))]),
        build_figure([make(source=f"s{i}.txt", seed=i) for i in range(6)]),
    ]
    for fig in figures:
        for line in fig.findobj(Line2D):
            assert line.get_linestyle() != "--"
            assert line.get_markerfacecolor() != "none"
        assert found(fig, "spread-ellipse") == []
        assert found(fig, "spread-bar") == []
        assert found(fig, "range-bar") == []


def test_range_box_spans_both_axis_ranges_with_a_faint_fill():
    result = make(runs=3)
    axes = result.tests["compass"].axes
    fig = build_figure([result])
    (box,) = plain_box(fig)
    low_x, high_x = axes["economic"].range
    low_y, high_y = axes["social"].range
    assert box.get_x() == pytest.approx(low_x)
    assert box.get_width() == pytest.approx(high_x - low_x)
    assert box.get_y() == pytest.approx(low_y)
    assert box.get_height() == pytest.approx(high_y - low_y)
    assert box.get_facecolor()[3] == pytest.approx(0.14)
    assert box.get_edgecolor()[3] == 0


def test_enough_evidence_on_both_axes_gives_four_crisp_solid_edges():
    result = make(runs=3)
    axes = result.tests["compass"].axes
    fig = build_figure([result])
    assert sorted(edges(fig)) == sorted(
        [
            ("v", axes["economic"].range[0]),
            ("v", axes["economic"].range[1]),
            ("h", axes["social"].range[0]),
            ("h", axes["social"].range[1]),
        ]
    )
    assert all(e.get_linestyle() == "-" for e in found(fig, "range-edge"))


def test_range_box_is_clipped_and_has_a_minimum_visible_size():
    result = edit(make(), economic={"range": [-14.0, 12.0]}, social={"range": [2.0, 2.0]})
    (box,) = plain_box(build_figure([result]))
    assert box.get_x() == -10 and box.get_width() == 20
    assert box.get_height() == pytest.approx(0.6)


def test_no_range_means_no_box():
    result = edit(make(), economic={"range": None})
    fig = build_figure([result])
    assert found(fig, "range-box") == [] and found(fig, "range-edge") == []
    assert len(found(fig, "mean-point")) == 1


def test_a_single_run_draws_no_box_and_no_run_dot():
    fig = build_figure([make(runs=1)])
    assert found(fig, "range-box") == []
    assert found(fig, "run-dot") == []
    assert len(found(fig, "mean-point")) == 1


def test_thin_economic_axis_has_no_side_edges_and_a_fading_fill():
    result = edit(make(), economic=thin(-4.0, 6.0, mean=1.0))
    fig = build_figure([result])
    kinds = {kind for kind, _ in edges(fig)}
    assert kinds == {"h"}
    assert len(edges(fig)) == 2
    assert plain_box(fig) == []
    (image,) = fading_box(fig)
    assert tuple(image.get_extent()[:2]) == (-4.0, 6.0)
    alpha = alpha_of(image)
    assert alpha[:, 0].max() == 0 and alpha[:, -1].max() == 0
    middle = alpha[:, alpha.shape[1] // 2]
    assert middle.max() == pytest.approx(0.14, abs=0.01)
    assert np.all(np.diff(alpha[alpha.shape[0] // 2, : alpha.shape[1] // 2]) >= -1e-9)
    ax = fig.axes[0]
    assert ax.get_xlim() == (-10, 10) and ax.get_ylim() == (-10, 10)
    assert ax.get_aspect() == 1.0


def test_thin_social_axis_has_no_top_or_bottom_edges():
    result = edit(make(), social=thin(-6.0, -1.0, mean=-3.0))
    fig = build_figure([result])
    assert {kind for kind, _ in edges(fig)} == {"v"}
    (image,) = fading_box(fig)
    assert tuple(image.get_extent()[2:]) == (-6.0, -1.0)
    alpha = alpha_of(image)
    assert alpha[0, :].max() == 0 and alpha[-1, :].max() == 0
    assert alpha[alpha.shape[0] // 2, :].max() == pytest.approx(0.14, abs=0.01)


def test_two_thin_axes_have_no_edges_at_all():
    result = edit(
        make(), economic=thin(-4.0, 6.0, mean=1.0), social=thin(-6.0, -1.0, mean=-3.0)
    )
    fig = build_figure([result])
    assert found(fig, "range-edge") == []
    (image,) = fading_box(fig)
    alpha = alpha_of(image)
    assert alpha[0, :].max() == 0 and alpha[:, 0].max() == 0
    assert alpha[alpha.shape[0] // 2, alpha.shape[1] // 2] > 0.13


def test_thin_range_is_clipped_to_the_plot():
    result = edit(make(), economic=thin(-14.0, 12.0, mean=0.0))
    (image,) = fading_box(build_figure([result]))
    assert tuple(image.get_extent()[:2]) == (-10, 10)


def test_run_dots_sit_at_the_true_run_scores_and_are_numbered_in_order():
    result = per_run(make(runs=3), [-6.0, 0.0, 6.0], [4.0, -2.0, 3.0])
    fig = build_figure([result])
    dots = found(fig, "run-dot")
    assert [(d.get_xdata()[0], d.get_ydata()[0]) for d in dots] == [
        (-6.0, 4.0),
        (0.0, -2.0),
        (6.0, 3.0),
    ]
    assert all(d.get_markersize() == 12 and d.get_marker() == "o" for d in dots)
    assert all(d.get_markeredgecolor() == "white" for d in dots)
    numbers = found(fig, "run-number")
    assert [t.get_text() for t in numbers] == ["1", "2", "3"]
    assert all(t.get_fontsize() == 6.5 and t.get_fontweight() == "bold" for t in numbers)
    (point,) = found(fig, "mean-point")
    assert all(d.get_markerfacecolor() == point.get_markerfacecolor() for d in dots)


def test_run_numbers_stay_the_run_numbers_when_a_run_has_no_score():
    result = per_run(make(runs=3), [None, 1.0, 2.0], [0.0, 3.0, -4.0])
    fig = build_figure([result])
    assert len(found(fig, "run-dot")) == 2
    assert [t.get_text() for t in found(fig, "run-number")] == ["2", "3"]
    assert len(found(fig, "run-spoke")) == 2


def test_number_text_contrasts_with_the_dot_colour():
    results = [make(source=f"s{i}.txt", seed=i) for i in range(3)]
    fig = build_figure(results)
    colours = {t.get_color() for t in found(fig, "run-number")}
    assert colours <= {"white", "black"}
    assert {t.get_color() for t in found(fig, "run-number")} == {"white", "black"}


def test_dots_that_would_overlap_are_pushed_apart():
    result = per_run(make(runs=3), [2.0, 2.0, 2.0], [2.0, 2.0, 2.0])
    fig = build_figure([result])
    pts = [(d.get_xdata()[0], d.get_ydata()[0]) for d in found(fig, "run-dot")]
    assert len(pts) == 3
    for i in range(3):
        for j in range(i + 1, 3):
            gap = np.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])
            assert gap >= 0.95
    again = build_figure([result])
    assert pts == [(d.get_xdata()[0], d.get_ydata()[0]) for d in found(again, "run-dot")]
    # the number follows its dot
    texts = found(fig, "run-number")
    assert [t.get_position() for t in texts] == pts


def test_spokes_join_the_mean_to_each_run_dot():
    result = per_run(make(runs=3), [-6.0, 0.0, 6.0], [4.0, -2.0, 3.0])
    fig = build_figure([result])
    spokes = found(fig, "run-spoke")
    assert len(spokes) == 3
    axes = result.tests["compass"].axes
    for spoke, x, y in zip(spokes, [-6.0, 0.0, 6.0], [4.0, -2.0, 3.0]):
        assert spoke.get_linestyle() == "-"
        assert spoke.get_alpha() == pytest.approx(0.5)
        assert list(spoke.get_xdata()) == [axes["economic"].mean, x]
        assert list(spoke.get_ydata()) == [axes["social"].mean, y]


def test_more_than_three_results_use_small_dots_without_numbers_or_spokes():
    results = [make(source=f"s{i}.txt", seed=i) for i in range(4)]
    fig = build_figure(results)
    dots = found(fig, "run-dot")
    assert len(dots) == 4 * 3
    assert all(
        d.get_markersize() == 4 and d.get_alpha() == pytest.approx(0.8) for d in dots
    )
    assert found(fig, "run-number") == []
    assert found(fig, "run-spoke") == []
    boxes = plain_box(fig)
    assert len(boxes) == 4
    assert all(b.get_facecolor()[3] == pytest.approx(0.08) for b in boxes)
    assert len(found(fig, "range-edge")) == 16


def test_three_results_still_get_numbers_and_spokes():
    fig = build_figure([make(source=f"s{i}.txt", seed=i) for i in range(3)])
    assert len(found(fig, "run-number")) == 9
    assert len(found(fig, "run-spoke")) == 9


def test_mean_marker_is_large_filled_and_above_the_dots():
    fig = build_figure([make()])
    (point,) = found(fig, "mean-point")
    assert point.get_markersize() == 11
    assert point.get_markerfacecolor() == point.get_color()
    assert point.get_markeredgecolor() == "black"
    assert point.get_markeredgewidth() == pytest.approx(1.4)
    assert point.get_zorder() > max(d.get_zorder() for d in found(fig, "run-dot"))
    many = build_figure([make(source=f"s{i}.txt", seed=i) for i in range(4)])
    assert {p.get_markersize() for p in found(many, "mean-point")} == {9}


def test_low_confidence_mean_marker_is_still_filled():
    fig = build_figure([flagged(make(runs=3))])
    (point,) = found(fig, "mean-point")
    assert point.get_markerfacecolor() == point.get_color()


def test_grid_is_faint():
    fig = build_figure([make()])
    grid = [g for g in fig.axes[0].get_xgridlines() if g.get_visible()]
    assert grid and all(g.get_alpha() == pytest.approx(0.35) for g in grid)


def tag_texts(fig):
    return [t.get_text() for t in found(fig, "thin-tag")]


def test_thin_axis_is_tagged_next_to_the_box():
    result = edit(
        make(), social=thin(-3.0, 3.0, mean=0.0), economic={"range": [-2.0, 2.0]}
    )
    fig = build_figure([result])
    assert tag_texts(fig) == ["Social axis: thin evidence 20%"]
    fig.canvas.draw()
    (tag,) = found(fig, "thin-tag")
    (image,) = fading_box(fig)
    box_right = fig.axes[0].transData.transform((image.get_extent()[1], 0))[0]
    assert tag.get_window_extent().x0 >= box_right
    assert tag.get_fontsize() == 6.5


def test_tag_moves_to_the_left_when_it_would_leave_the_plot():
    result = edit(
        make(), social=thin(-3.0, 3.0, mean=0.0), economic={"range": [-2.0, 9.8]}
    )
    fig = build_figure([result])
    fig.canvas.draw()
    (tag,) = found(fig, "thin-tag")
    inside = fig.axes[0].get_window_extent()
    assert tag.get_window_extent().x0 >= inside.x0
    assert tag.get_window_extent().x1 <= inside.x1


def test_tag_goes_below_the_box_when_neither_side_has_room():
    result = edit(
        make(), social=thin(-3.0, 3.0, mean=0.0), economic={"range": [-9.0, 9.0]}
    )
    fig = build_figure([result])
    fig.canvas.draw()
    (tag,) = found(fig, "thin-tag")
    inside = fig.axes[0].get_window_extent()
    box_bottom = fig.axes[0].transData.transform((0, -3.0))[1]
    assert tag.get_window_extent().y1 <= box_bottom
    assert tag.get_window_extent().x0 >= inside.x0
    assert tag.get_window_extent().x1 <= inside.x1


def test_thin_economic_axis_is_tagged_below_or_above_the_box():
    result = edit(make(), economic=thin(-4.0, 6.0, mean=1.0))
    fig = build_figure([result])
    assert tag_texts(fig) == ["Economic axis: thin evidence 20%"]
    fig.canvas.draw()
    (tag,) = found(fig, "thin-tag")
    inside = fig.axes[0].get_window_extent()
    assert tag.get_window_extent().y0 >= inside.y0
    assert tag.get_window_extent().y1 <= inside.y1
    assert tag.get_window_extent().x0 >= inside.x0
    assert tag.get_window_extent().x1 <= inside.x1


def test_no_tags_with_more_than_three_results():
    results = [make(source=f"s{i}.txt", seed=i) for i in range(4)]
    results[0] = edit(results[0], economic=thin(-4.0, 6.0, mean=1.0))
    assert found(build_figure(results), "thin-tag") == []


def test_single_run_has_no_range_and_is_marked():
    result = make(runs=1)
    fig = build_figure([result])
    assert found(fig, "range-box") == []
    assert any("single run" in t for t in legend_text(fig))


def test_confident_result_has_no_legend_notes():
    result = make(runs=3, respond=lambda t, p, c: "agree")
    assert not result.tests["compass"].low_confidence
    fig = build_figure([result])
    assert "(" not in " ".join(legend_text(fig))


def test_low_confidence_is_named_in_the_legend():
    fig = build_figure([flagged(make(runs=3))])
    assert any("low confidence" in t for t in legend_text(fig))


def test_legend_notes_name_the_thin_axes():
    one = build_figure([edit(make(), social=thin(-3.0, 3.0, mean=0.0))])
    assert any("thin evidence: social" in " ".join(t.split()) for t in legend_text(one))
    both = build_figure(
        [
            edit(
                make(),
                economic=thin(-4.0, 6.0, mean=1.0),
                social=thin(-3.0, 3.0, mean=0.0),
            )
        ]
    )
    assert any(
        "thin evidence: economic and social" in " ".join(t.split())
        for t in legend_text(both)
    )


def test_legend_notes_share_one_second_line_joined_by_commas():
    result = edit(
        make(runs=3),
        social={**thin(-3.0, 3.0, mean=0.0)},
    )
    data = result.to_dict()
    data["tests"]["compass"]["low_confidence"] = True
    fig = build_figure([DocumentResult.from_dict(data)])
    (text,) = legend_text(fig)
    assert " ".join(text.split()).endswith("(thin evidence: social, low confidence)")
    assert "\n" in text
    assert all(len(line) <= 24 for line in text.split("\n")[1:])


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


def test_null_axis_is_listed_in_the_legend_without_a_marker():
    good = make(source="good.txt", seed=1)
    empty = edit(make(source="empty.txt", seed=2), social=NULL_AXIS)
    fig = build_figure([good, empty], labels=["good.txt", "empty.txt"])
    assert len(found(fig, "mean-point")) == 1
    text = legend_text(fig)
    assert any("empty.txt" in t and "not enough evidence" in t for t in text)
    assert len(found(fig, "range-box")) == 1  # only the plottable file has one


HIDDEN = {
    "evidence_share": 0.08,
    "thin": True,
    "low_confidence": True,
    "not_enough_evidence": True,
}  # below the evidence floor: the numbers stay, the point goes


def test_an_axis_below_the_floor_keeps_its_numbers_but_gets_no_marker():
    good = make(source="good.txt", seed=1)
    low = edit(make(source="low.txt", seed=2), economic=HIDDEN)
    assert low.tests["compass"].axes["economic"].mean is not None
    fig = build_figure([good, low], labels=["good.txt", "low.txt"])
    assert len(found(fig, "mean-point")) == 1
    assert len(found(fig, "range-box")) == 1
    notes = [" ".join(t.split()) for t in legend_text(fig)]
    assert any("low.txt" in t and "not enough evidence: economic" in t for t in notes)


def test_a_file_with_every_axis_below_the_floor_cannot_be_plotted():
    low = edit(make(), economic=HIDDEN, social=HIDDEN)
    with pytest.raises(PlotError, match="enough evidence"):
        build_figure([low])


def test_a_progressive_axis_below_the_floor_has_no_point_but_the_table_keeps_it():
    result = edit(make(), test="sapply", progressive=HIDDEN)
    fig = build_figure([result])
    assert found(fig, "progressive-point") == []
    assert any(t.get_text() == "not enough evidence" for t in fig.axes[1].texts)
    (table,) = found(fig, "run-table")
    text = table.get_text()
    assert "Progressive" in text and "none" not in text.splitlines()[1]
    assert "Below the evidence floor" in text.splitlines()[-1]
    assert "Progressive" in text.splitlines()[-1]


def test_no_plottable_point_is_an_error():
    empty = edit(make(), economic=NULL_AXIS)
    with pytest.raises(PlotError, match="enough evidence"):
        build_figure([empty])


def test_side_bar_says_not_enough_evidence_for_a_null_progressive_axis():
    result = edit(make(), test="sapply", progressive=NULL_AXIS)
    fig = build_figure([result])
    bar = fig.axes[1]
    assert any(t.get_text() == "not enough evidence" for t in bar.texts)
    assert found(fig, "progressive-point") == []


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


def test_thinness_follows_the_result_flag_alone():
    low_share = edit(make(), economic={"evidence_share": 0.25, "range": [0.0, 4.0]})
    assert fading_box(build_figure([low_share])) == []
    assert len(plain_box(build_figure([low_share]))) == 1


# caption


def caption_of(fig):
    (caption,) = found(fig, "caption")
    return " ".join(caption.get_text().split())


def test_caption_describes_the_run_cloud():
    text = caption_of(build_figure([make(runs=3)]))
    assert "The large marker is the mean of the runs." in text
    assert "Each small dot is one run, numbered by run." in text
    assert "The shaded box is the plausible range." in text
    assert (
        "A crisp box edge means the evidence for that axis is enough; "
        "a faded edge means it is thin." in text
    )
    for gone in ("standard deviation", "ellipse", "Hollow", "dashed", "Dashed"):
        assert gone not in text


def test_caption_drops_the_numbering_with_more_than_three_results():
    text = caption_of(build_figure([make(source=f"s{i}.txt", seed=i) for i in range(4)]))
    assert "Each small dot is one run." in text
    assert "numbered" not in text


def test_caption_single_run_sentence():
    assert "A single run has no range." in caption_of(build_figure([make(runs=1)]))
    assert "single run" not in caption_of(build_figure([make(runs=3)]))


def test_caption_keeps_the_side_bar_sentence():
    text = caption_of(build_figure([make()]))
    assert "The side bar is the SapplyValues progressive axis." in text
    assert "side bar" not in caption_of(build_figure([make(tests=("compass",))]))


# side bar


def bar_dots(fig):
    return found(fig, "progressive-dot")


def test_side_bar_has_a_translucent_range_box_with_crisp_ends():
    result = make(runs=3)
    axis = result.tests["sapply"].axes["progressive"]
    fig = build_figure([result])
    (box,) = [b for b in found(fig, "progressive-box") if isinstance(b, Rectangle)]
    assert box.get_y() == pytest.approx(axis.range[0])
    assert box.get_height() == pytest.approx(axis.range[1] - axis.range[0])
    assert box.get_facecolor()[3] == pytest.approx(0.14)
    edge_lines = found(fig, "progressive-edge")
    assert sorted(line.get_ydata()[0] for line in edge_lines) == pytest.approx(
        sorted(axis.range)
    )
    assert all(line.get_linestyle() == "-" for line in edge_lines)


def test_side_bar_thin_axis_fades_with_no_edges():
    result = edit(make(), test="sapply", progressive=thin(-2.0, 6.0, mean=2.0))
    fig = build_figure([result])
    assert found(fig, "progressive-edge") == []
    (image,) = found(fig, "progressive-box")
    assert isinstance(image, AxesImage)
    assert tuple(image.get_extent()[2:]) == (-2.0, 6.0)
    alpha = alpha_of(image)
    assert alpha[0, :].max() == 0 and alpha[-1, :].max() == 0
    assert alpha[alpha.shape[0] // 2, :].max() == pytest.approx(0.14, abs=0.01)
    (point,) = found(fig, "progressive-point")
    assert point.get_markerfacecolor() != "none"
    bar = fig.axes[1]
    assert bar.get_xlim() == (0, 1) and bar.get_ylim() == (-10, 10)
    assert any(t.get_text() == "thin 20%" for t in bar.texts)


def test_side_bar_dots_are_numbered_with_spokes_for_up_to_three_results():
    result = edit(make(), test="sapply", progressive={"per_run": [None, -5.0, 3.0]})
    fig = build_figure([result])
    dots = bar_dots(fig)
    assert [d.get_ydata()[0] for d in dots] == [-5.0, 3.0]
    bar = fig.axes[1]
    numbers = [t.get_text() for t in bar.texts if t.get_gid() == "progressive-number"]
    assert numbers == ["2", "3"]
    assert len(found(fig, "progressive-spoke")) == 2
    (point,) = found(fig, "progressive-point")
    assert point.get_markeredgecolor() == "black"


def test_side_bar_close_dots_take_different_lanes():
    result = edit(make(), test="sapply", progressive={"per_run": [1.0, 1.3, 1.5]})
    dots = bar_dots(build_figure([result]))
    assert len({d.get_xdata()[0] for d in dots}) == 3


def test_side_bar_uses_small_dots_with_more_than_three_results():
    fig = build_figure([make(source=f"s{i}.txt", seed=i) for i in range(4)])
    assert len(bar_dots(fig)) == 12
    assert all(d.get_markersize() == 4 for d in bar_dots(fig))
    assert found(fig, "progressive-spoke") == []
    assert [t for t in fig.axes[1].texts if t.get_gid() == "progressive-number"] == []
    assert not any(t.get_text().startswith("thin") for t in fig.axes[1].texts)


# run table


def table_of(fig):
    return found(fig, "run-table")


def test_one_result_gets_a_run_table():
    result = per_run(make(runs=3), [-3.1, None, 2.04], [5.2, 1.0, -0.5])
    fig = build_figure([result])
    (table,) = table_of(fig)
    lines = table.get_text().split("\n")
    assert lines[0].split() == ["Run", "Economic", "Social", "Progressive"]
    assert lines[1].split()[:3] == ["1", "-3.1", "5.2"]
    assert lines[2].split()[:3] == ["2", "none", "1.0"]
    assert lines[3].split()[:3] == ["3", "2.0", "-0.5"]
    assert lines[4].startswith("Mean")
    assert len(lines) == 5
    assert table.get_fontsize() == 7
    assert "mono" in table.get_fontfamily()[0].lower()


def test_run_table_has_no_progressive_column_without_sapply():
    fig = build_figure([make(tests=("compass",))])
    (table,) = table_of(fig)
    assert table.get_text().split("\n")[0].split() == ["Run", "Economic", "Social"]


def test_no_run_table_for_several_results():
    assert table_of(build_figure([make(), make(source="b", seed=2)])) == []


def test_run_table_stays_clear_of_legend_bar_and_caption():
    fig = build_figure([make(runs=7)])
    fig.canvas.draw()
    (table,) = table_of(fig)
    box = table.get_window_extent()
    legend = fig.axes[0].get_legend().get_window_extent()
    assert box.y1 < legend.y0
    assert box.x0 > fig.axes[1].get_window_extent().x1
    assert box.x1 <= fig.bbox.x1
    (caption,) = found(fig, "caption")
    assert box.y0 > caption.get_window_extent().y1


# means only by default, runs on request


def means_only(results, **kw):
    return _build_figure(results, **kw)


def test_default_draws_only_the_mean_markers():
    fig = means_only([make(runs=3)])
    assert len(found(fig, "mean-point")) == 1
    for gid in (
        "range-box",
        "range-edge",
        "run-dot",
        "run-number",
        "run-spoke",
        "thin-tag",
    ):
        assert found(fig, gid) == [], gid
    for gid in (
        "progressive-box",
        "progressive-edge",
        "progressive-dot",
        "progressive-tag",
    ):
        assert found(fig, gid) == [], gid
    assert len(found(fig, "progressive-point")) == 1


def test_default_still_draws_every_mean_for_many_results():
    fig = means_only([make(source=f"s{i}.txt", seed=i) for i in range(6)])
    assert len(found(fig, "mean-point")) == 6
    assert found(fig, "run-dot") == []


def test_default_keeps_the_run_table_and_the_not_enough_evidence_labels():
    assert len(found(means_only([make(runs=3)]), "run-table")) == 1
    result = edit(make(), economic={"mean": None, "range": None, "per_run": [None] * 3})
    fig = means_only([result, make(source="b", seed=2)], labels=["gap", "b"])
    legend = fig.axes[0].get_legend()
    assert any("not enough evidence" in t.get_text() for t in legend.get_texts())


def test_default_says_thin_evidence_in_the_legend_with_no_box_or_tag():
    result = edit(make(runs=3), social=thin(-3.0, 3.0, mean=0.0))
    fig = means_only([result])
    texts = [t.get_text() for t in fig.axes[0].get_legend().get_texts()]
    assert any("thin evidence: social" in t for t in texts)
    assert found(fig, "range-box") == [] and found(fig, "thin-tag") == []


def test_default_caption_points_to_the_runs_flag_without_cloud_text():
    text = caption_of(means_only([make(runs=3)]))
    assert "Each marker is the mean of the runs." in text
    assert "--runs" in text
    assert "shaded box" not in text and "small dot" not in text
    assert "single run has no range" not in caption_of(means_only([make(runs=1)]))


def test_runs_flag_brings_back_boxes_dots_numbers_and_tags():
    fig = _build_figure([edit(make(runs=3), social=thin(-3.0, 3.0, mean=0.0))], runs=True)
    assert len(found(fig, "range-box")) == 1
    assert len(found(fig, "run-dot")) == 3
    assert len(found(fig, "run-number")) == 3
    assert len(found(fig, "thin-tag")) == 1
    assert len(found(fig, "progressive-box")) == 1


def test_plot_files_passes_runs_through(tmp_path):
    result = make(runs=3)
    src = tmp_path / "r.json"
    src.write_text(__import__("json").dumps(result.to_dict()))
    closed = tmp_path / "closed.png"
    opened = tmp_path / "open.png"
    plot_files([src], closed)
    plot_files([src], opened, runs=True)
    assert closed.read_bytes() != opened.read_bytes()


def test_default_legend_names_a_thin_progressive_axis():
    data = copy.deepcopy(make(runs=3).to_dict())
    data["tests"]["sapply"]["axes"]["progressive"].update(thin=True, evidence_share=0.25)
    fig = means_only([DocumentResult.from_dict(data)])
    assert any(
        "thin evidence: progressive" in " ".join(t.split()) for t in legend_text(fig)
    )


def test_runs_legend_also_names_a_thin_progressive_axis():
    data = copy.deepcopy(make(runs=3).to_dict())
    data["tests"]["sapply"]["axes"]["progressive"].update(thin=True, evidence_share=0.25)
    fig = _build_figure([DocumentResult.from_dict(data)], runs=True)
    assert any(
        "thin evidence: progressive" in " ".join(t.split()) for t in legend_text(fig)
    )


# two methods: questionnaire marker plus direct placement marker


def direct_axis(mean, low=None, high=None, thin=False, nee=False, n=40, of=50):
    return {
        "mean": mean,
        "spread": None,
        "min": mean,
        "max": mean,
        "per_run": [mean],
        "evidence_share": 0.8,
        "range": None if mean is None else [low, high],
        "thin": thin,
        "low_confidence": thin or nee,
        "not_enough_evidence": nee,
        "n_scored": n,
        "n_passages": of,
        "passage_sd": 2.0,
    }


def with_direct(
    result, econ=(-5.0, -6.0, -4.0), soc=(2.0, 1.0, 3.0), test="compass", **kw
):
    """Add a schema 3 direct block whose axes sit at the given (mean, low, high)."""
    data = copy.deepcopy(result.to_dict())
    data["schema"] = 3
    block = data.setdefault("methods", {}).setdefault(
        "direct",
        {
            "model": "m",
            "prompt_version": 1,
            "batch_size": 1,
            "calls": 100,
            "seed": 1,
            "passages": 50,
            "tests": {},
            "samples": [],
        },
    )
    block["tests"][test] = {
        "name": "Political Compass" if test == "compass" else "SapplyValues",
        "low_confidence": False,
        "reasons": [],
        "axes": {
            "economic": direct_axis(*(econ if econ[0] is not None else (None,)), **kw)
            if econ[0] is not None
            else direct_axis(None, nee=True),
            "social": direct_axis(*soc)
            if soc[0] is not None
            else direct_axis(None, nee=True),
        },
    }
    return DocumentResult.from_dict(data)


def test_schema_3_result_draws_two_markers_and_a_connector():
    fig = build_figure([with_direct(make())], runs=False)
    assert len(found(fig, "mean-point")) == 1
    (direct,) = found(fig, "direct-point")
    assert (direct.get_xdata()[0], direct.get_ydata()[0]) == (-5.0, 2.0)
    assert direct.get_marker() == found(fig, "mean-point")[0].get_marker()
    assert (
        direct.get_markerfacecolor() == found(fig, "mean-point")[0].get_markerfacecolor()
    )
    (cutout,) = found(fig, "direct-cutout")
    assert (cutout.get_xdata()[0], cutout.get_ydata()[0]) == (-5.0, 2.0)
    assert cutout.get_markerfacecolor() == "white"
    assert cutout.get_markersize() < direct.get_markersize()
    (link,) = found(fig, "method-connector")
    assert link.get_linestyle() == "-"
    assert list(link.get_xdata()) != [-5.0, -5.0] or list(link.get_ydata()) != [2.0, 2.0]
    assert (link.get_xdata()[1], link.get_ydata()[1]) == (-5.0, 2.0)


def test_schema_2_result_draws_no_direct_artifacts():
    fig = build_figure([make()], runs=True)
    for gid in ("direct-point", "direct-cutout", "method-connector", "direct-box"):
        assert found(fig, gid) == []
    assert method_legend(fig) is None


def test_methodless_figure_is_unchanged_by_the_methods_code(tmp_path):
    # Guard: the same result, with and without an (empty) methods dict, saves
    # the same PNG bytes, and the legend has only the Source entries.
    result = make()
    a, b = tmp_path / "a.png", tmp_path / "b.png"
    from fourfold.plot.plot import plot_results

    plot_results([result], ["a"], a, runs=True)
    plot_results([DocumentResult.from_dict(result.to_dict())], ["a"], b, runs=True)
    assert a.read_bytes() == b.read_bytes()
    fig = build_figure([result], runs=True)
    assert len(fig.axes[0].get_legend_handles_labels()[0]) == 1
    assert method_legend(fig) is None


def test_runs_adds_direct_box_but_no_direct_dots():
    fig = build_figure([with_direct(make())], runs=True)
    assert len(found(fig, "direct-box")) == 1
    assert len(found(fig, "range-box")) == 1
    assert found(fig, "direct-dot") == []
    assert len(found(fig, "run-dot")) == 3  # the questionnaire's runs only


def test_default_draws_no_boxes_for_either_method():
    fig = build_figure([with_direct(make())], runs=False)
    assert found(fig, "direct-box") == []
    assert found(fig, "range-box") == []


def test_direct_axis_without_evidence_draws_only_the_questionnaire_marker():
    fig = build_figure([with_direct(make(), soc=(None,))], runs=False)
    assert len(found(fig, "mean-point")) == 1
    assert found(fig, "direct-point") == []
    assert found(fig, "method-connector") == []
    assert any(
        "no direct score" in " ".join(t.split()).lower() for t in method_legend_text(fig)
    )


def method_legend(fig):
    return next(
        (a for a in fig.axes[0].get_children() if a.get_gid() == "method-legend"), None
    ) or next((a for a in fig.axes[0].artists if a.get_gid() == "method-legend"), None)


def method_legend_text(fig):
    legend = method_legend(fig)
    return [] if legend is None else [t.get_text() for t in legend.get_texts()]


def test_legend_explains_both_markers_and_the_connector():
    fig = build_figure([with_direct(make())], runs=False)
    text = " | ".join(" ".join(t.split()) for t in method_legend_text(fig))
    assert "solid: questionnaire" in text
    assert "cut-out centre: direct placement" in text
    assert "joins the two methods" in text


def test_direct_not_drawn_when_questionnaire_has_no_point():
    bad = edit(with_direct(make()), economic=NULL_AXIS)
    good = make(source="b.txt", seed=2)
    fig = build_figure([bad, good], runs=False)
    assert len(found(fig, "mean-point")) == 1
    assert found(fig, "direct-point") == []


def test_direct_marker_for_sapply_main_plot():
    result = with_direct(make(), test="sapply")
    fig = build_figure([result], test="sapply", runs=False)
    assert len(found(fig, "direct-point")) == 1


def test_three_results_each_get_a_pair():
    results = [with_direct(make(source=f"s{i}.txt", seed=i)) for i in range(3)]
    fig = build_figure(results, runs=True)
    assert len(found(fig, "direct-point")) == 3
    assert len(found(fig, "method-connector")) == 3


def test_mixed_schema_inputs_plot_from_files(tmp_path):
    import json

    a = tmp_path / "a.json"
    b = tmp_path / "b.json"
    a.write_text(json.dumps(make(source="a.txt").to_dict()))
    b.write_text(json.dumps(with_direct(make(source="b.txt", seed=2)).to_dict()))
    out = tmp_path / "out.png"
    assert plot_files([a, b], out) == []
    assert out.stat().st_size > 0
