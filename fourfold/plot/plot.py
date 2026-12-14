"""Draw fourfold result files on the compass, with the spread of the runs.

Rules the picture follows:

* A point is the mean over runs. The cross and ellipse are one standard
  deviation either side of it, on each axis.
* A result flagged low confidence (the test, or any axis of it) is drawn with a
  hollow marker and dashed spread, and the legend says so. It is never drawn
  like a measurement.
* One run has no spread. Nothing is drawn for it and the legend says so.
"""

from __future__ import annotations

import textwrap
from collections.abc import Sequence
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.patches import Ellipse, Rectangle  # noqa: E402

from fourfold.plot.palette import (  # noqa: E402
    POINT_COLOURS,
    POINT_MARKERS,
    QUADRANTS,
)
from fourfold.plot.results import PlotError, load_result  # noqa: E402
from fourfold.scoring.run import AxisResult, DocumentResult, TestResult  # noqa: E402

FIG_W, FIG_H, DPI = 8.0, 6.0, 150
LIMIT = 10
AXES_LEFT, AXES_BOTTOM, AXES_SIZE = 0.7, 1.2, 4.2  # inches
BAR_LEFT, BAR_WIDTH = 5.3, 0.4
LEGEND_LEFT_WITH_BAR, LEGEND_LEFT = 6.15, 5.45
LABEL_CHARS = 22
MAIN_TESTS = ("compass", "sapply")
_BAR_BG = "#f2f2f2"


def _frac(left: float, bottom: float, width: float, height: float) -> list[float]:
    return [left / FIG_W, bottom / FIG_H, width / FIG_W, height / FIG_H]


def _flagged(test: TestResult, axes: Sequence[AxisResult]) -> bool:
    return test.low_confidence or any(a.low_confidence for a in axes)


def _short(label: str) -> str:
    return label if len(label) <= LABEL_CHARS else label[: LABEL_CHARS - 3] + "..."


def _legend_text(label: str, runs: int, flagged: bool) -> str:
    notes = []
    if runs == 1:
        notes.append("single run")
    if flagged:
        notes.append("low confidence")
    # Notes go on a second line so a long name cannot push them off the page.
    return _short(label) + (f"\n({', '.join(notes)})" if notes else "")


def _caption(results: Sequence[DocumentResult], test: str, flagged: bool) -> str:
    name = results[0].tests[test].name
    models = sorted({r.model or "unknown model" for r in results})
    runs = sorted({r.runs for r in results})
    seeds = sorted({r.seed for r in results})
    run_text = (
        f"{runs[0]} run{'s' if runs[0] != 1 else ''}"
        if len(runs) == 1
        else f"{runs[0]} to {runs[-1]} runs"
    )
    seed_text = (
        f"seed {seeds[0]}" if len(seeds) == 1 else "seeds " + ", ".join(map(str, seeds))
    )
    parts = [
        f"fourfold, {name}.",
        f"Model: {'; '.join(models)}.",
        f"{run_text}, {seed_text}.",
        "Each point is the mean of the runs; the cross and ellipse show one "
        "standard deviation.",
    ]
    if any("sapply" in r.tests for r in results):
        parts.append("The side bar is the SapplyValues progressive axis.")
    if any(r.runs == 1 for r in results):
        parts.append("A single run has no spread.")
    if flagged:
        parts.append("Hollow markers with dashed spread are low confidence.")
    return " ".join(parts)


def _draw_quadrants(ax) -> None:
    boxes = {
        "auth_left": (-LIMIT, 0),
        "auth_right": (0, 0),
        "lib_left": (-LIMIT, -LIMIT),
        "lib_right": (0, -LIMIT),
    }
    for key, xy in boxes.items():
        rect = Rectangle(
            xy, LIMIT, LIMIT, facecolor=QUADRANTS[key], edgecolor="none", zorder=0
        )
        rect.set_gid("quadrant")
        ax.add_patch(rect)
    ax.axhline(0, color="black", linewidth=1, zorder=2)
    ax.axvline(0, color="black", linewidth=1, zorder=2)
    ax.grid(True, color="#808080", linewidth=0.4, alpha=0.6, zorder=1)
    ax.set_axisbelow(True)
    ax.set_xlim(-LIMIT, LIMIT)
    ax.set_ylim(-LIMIT, LIMIT)
    ticks = [-10, -5, 0, 5, 10]
    ax.set_xticks(ticks)
    ax.set_yticks(ticks)
    ax.tick_params(labelsize=7, length=3)
    ax.set_aspect("equal", adjustable="box")
    edge = {"ha": "center", "va": "center", "fontsize": 11, "textcoords": "offset points"}
    ax.annotate("Authority", (0.5, 1), (0, 10), xycoords="axes fraction", **edge)
    ax.annotate("Liberty", (0.5, 0), (0, -26), xycoords="axes fraction", **edge)
    ax.annotate("Left", (0, 0.5), (-34, 0), xycoords="axes fraction", rotation=90, **edge)
    ax.annotate(
        "Right", (1, 0.5), (14, 0), xycoords="axes fraction", rotation=270, **edge
    )


def _style(index: int) -> tuple[str, str]:
    # Shift the marker each time the colours wrap, so pairs stay distinct.
    marker = (index + index // len(POINT_COLOURS)) % len(POINT_MARKERS)
    return POINT_COLOURS[index % len(POINT_COLOURS)], POINT_MARKERS[marker]


def _point(ax, x, y, colour, marker, flagged, size, gid, zorder, label=None):
    (line,) = ax.plot(
        [x],
        [y],
        linestyle="none",
        marker=marker,
        markersize=size,
        color=colour,
        markerfacecolor="none" if flagged else colour,
        markeredgecolor=colour if flagged else "black",
        markeredgewidth=2.0 if flagged else 0.8,
        zorder=zorder,
        label=label,
    )
    line.set_gid(gid)
    return line


def _draw_spread(ax, test: TestResult, colour: str) -> None:
    econ, soc = test.axes["economic"], test.axes["social"]
    if econ.spread is None or soc.spread is None:
        return
    dash = "--" if _flagged(test, (econ, soc)) else "-"
    ellipse = Ellipse(
        (econ.mean, soc.mean),
        2 * econ.spread,
        2 * soc.spread,
        fill=False,
        edgecolor=colour,
        linestyle=dash,
        linewidth=1.6,
        zorder=3,
    )
    ellipse.set_gid("spread-ellipse")
    ax.add_patch(ellipse)
    for name, axis, horizontal in (("economic", econ, True), ("social", soc, False)):
        # The test flag alone (too few runs) dashes both bars. Otherwise the
        # axis flag decides, so one shaky axis stands out from a steady one.
        axis_flags = (econ.low_confidence, soc.low_confidence)
        dashed = axis.low_confidence or (test.low_confidence and not any(axis_flags))
        style = "--" if dashed else "-"
        if horizontal:
            xs = [econ.mean - econ.spread, econ.mean + econ.spread]
            ys = [soc.mean, soc.mean]
        else:
            xs = [econ.mean, econ.mean]
            ys = [soc.mean - soc.spread, soc.mean + soc.spread]
        (bar,) = ax.plot(xs, ys, color=colour, linestyle=style, linewidth=1.6, zorder=3)
        bar.set_gid("spread-bar")
        bar.set_label(name)


def _draw_progressive(fig, results, tests_ok, styles) -> None:
    ax = fig.add_axes(_frac(BAR_LEFT, AXES_BOTTOM, BAR_WIDTH, AXES_SIZE))
    ax.set_facecolor(_BAR_BG)
    ax.set_xlim(0, 1)
    ax.set_ylim(-LIMIT, LIMIT)
    ax.set_xticks([])
    ax.yaxis.tick_right()
    ax.set_yticks([-10, -5, 0, 5, 10])
    ax.tick_params(labelsize=7, length=3)
    ax.axhline(0, color="black", linewidth=1)
    edge = {"ha": "center", "fontsize": 9, "textcoords": "offset points"}
    ax.annotate(
        "Progressive", (0.5, 1), (0, 4), xycoords="axes fraction", va="bottom", **edge
    )
    ax.annotate(
        "Conservative", (0.5, 0), (0, -4), xycoords="axes fraction", va="top", **edge
    )
    drawn = [i for i in tests_ok if "sapply" in results[i].tests]
    for slot, i in enumerate(drawn, start=1):
        test = results[i].tests["sapply"]
        axis = test.axes.get("progressive")
        if axis is None:
            continue
        colour, marker = styles[i]
        x = slot / (len(drawn) + 1)
        flagged = _flagged(test, [axis])
        if axis.spread is not None:
            (bar,) = ax.plot(
                [x, x],
                [axis.mean - axis.spread, axis.mean + axis.spread],
                color=colour,
                linestyle="--" if flagged else "-",
                linewidth=1.6,
            )
            bar.set_gid("progressive-bar")
        _point(ax, x, axis.mean, colour, marker, flagged, 8, "progressive-point", 5)


def build_figure(
    results: Sequence[DocumentResult],
    labels: Sequence[str] | None = None,
    test: str = "compass",
) -> Figure:
    """Build the figure. ``test`` picks the questionnaire for the main plot."""
    if test not in MAIN_TESTS:
        raise PlotError(f"--test must be compass or sapply, not {test!r}.")
    if not results:
        raise PlotError("Give at least one result file to plot.")
    names = (
        list(labels)
        if labels
        else [r.source or f"result {i + 1}" for i, r in enumerate(results)]
    )
    for name, result in zip(names, results):
        if test not in result.tests:
            raise PlotError(
                f"{name} has no {test} result. Score it with --tests {test}, "
                "or choose another --test."
            )
    fig = plt.figure(figsize=(FIG_W, FIG_H), dpi=DPI, facecolor="white")
    ax = fig.add_axes(_frac(AXES_LEFT, AXES_BOTTOM, AXES_SIZE, AXES_SIZE))
    _draw_quadrants(ax)

    styles = [_style(i) for i in range(len(results))]
    any_flagged = False
    for i, (result, name) in enumerate(zip(results, names)):
        t = result.tests[test]
        econ, soc = t.axes["economic"], t.axes["social"]
        colour, marker = styles[i]
        flagged = _flagged(t, (econ, soc))
        any_flagged = any_flagged or flagged
        if result.runs > 1:
            (runs,) = ax.plot(
                econ.per_run,
                soc.per_run,
                linestyle="none",
                marker=marker,
                markersize=4,
                color=colour,
                alpha=0.35,
                zorder=3,
            )
            runs.set_gid("run-points")
        _draw_spread(ax, t, colour)
        _point(
            ax,
            econ.mean,
            soc.mean,
            colour,
            marker,
            flagged,
            9,
            "mean-point",
            5,
            label=_legend_text(name, result.runs, flagged),
        )

    handles = [h for h in ax.get_lines() if h.get_gid() == "mean-point"]
    has_bar = any("sapply" in r.tests for r in results)
    legend_left = LEGEND_LEFT_WITH_BAR if has_bar else LEGEND_LEFT
    ax.legend(
        handles=handles,
        title="Source",
        loc="upper left",
        bbox_to_anchor=(legend_left / FIG_W, (AXES_BOTTOM + AXES_SIZE) / FIG_H),
        bbox_transform=fig.transFigure,
        fontsize=8,
        title_fontsize=9,
        frameon=False,
        borderaxespad=0,
    )
    if has_bar:
        _draw_progressive(fig, list(results), range(len(results)), styles)

    caption = fig.text(
        0.02,
        0.02,
        textwrap.fill(_caption(results, test, any_flagged), 118),
        fontsize=7.5,
        va="bottom",
        ha="left",
        color="#222222",
    )
    caption.set_gid("caption")
    return fig


def save_figure(fig: Figure, output: str | Path) -> None:
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    caption = next(t for t in fig.texts if t.get_gid() == "caption").get_text()
    description = " ".join(caption.split())
    metadata = {"Description": description}
    if output.suffix.lower() == ".svg":
        metadata = {"Title": "fourfold plot", "Description": description}
    fig.savefig(output, dpi=DPI, metadata=metadata)


def plot_results(
    results: Sequence[DocumentResult],
    labels: Sequence[str],
    output: str | Path,
    test: str = "compass",
) -> None:
    """Draw ``results`` (one point each) and write the image to ``output``."""
    fig = build_figure(results, labels, test)
    try:
        save_figure(fig, output)
    except OSError as exc:
        raise PlotError(f"Cannot write {output}: {exc.__class__.__name__}.") from exc
    finally:
        plt.close(fig)


def plot_files(
    paths: Sequence[str | Path], output: str | Path, test: str = "compass"
) -> None:
    """Read result files and write one plot. Each file is one labelled point."""
    results = [load_result(p) for p in paths]
    labels = [r.source or Path(p).stem for r, p in zip(results, paths)]
    plot_results(results, labels, output, test)
