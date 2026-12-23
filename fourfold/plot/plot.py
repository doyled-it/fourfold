"""Draw fourfold result files on the compass as a run cloud.

Rules the picture follows:

* Each result has one large marker, the mean of its runs, and one small dot
  per run at that run's own scores. With three results or fewer the dots are
  numbered by run and joined to the mean by a thin spoke. With more results
  the dots are small and plain.
* The shaded box is the plausible range on each axis. A crisp solid edge means
  the evidence for that axis is enough. On an axis with thin evidence there is
  no edge and the fill fades out toward both ends. Nothing is dashed or
  hollow, so a reader never has to decode a line style.
* Thin evidence and low confidence are also said in words, in the legend and
  (for three results or fewer) in a short tag next to the box.
* One run has no range. Nothing is drawn for it beyond the mean, and the
  legend says so.
* With exactly one result the figure adds a small table of the run scores.
* A result with a direct placement score (schema 3 ``methods.direct``) gets a
  second marker: the same shape and colour with a cut-out centre, joined to
  the questionnaire marker by a thin solid line. Direct placement has one
  pooled score, so it draws a range box but never run dots.
"""

from __future__ import annotations

import math
import textwrap
from collections.abc import Sequence
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import to_rgb, to_rgba  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402
from matplotlib.legend import Legend  # noqa: E402
from matplotlib.legend_handler import HandlerTuple  # noqa: E402
from matplotlib.lines import Line2D  # noqa: E402
from matplotlib.patches import Rectangle  # noqa: E402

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
NOTE_CHARS = 24  # legend notes wrap here so they stay inside the page
MAIN_TESTS = ("compass", "sapply")
MAX_NUMBERED = 3  # results; with more, dots are small and plain
FILL_ALPHA, FILL_ALPHA_MANY = 0.14, 0.08
FADE = 0.35  # a thin axis reaches full fill this far (of its span) from each end
DOT_GAP = 1.0  # data units; numbered dots closer than this are pushed apart
TABLE_BOTTOM = 1.25  # inches
TABLE_SHIFT = 0.1  # the table sits this far left of the legend, to fit its width
_BAR_BG = "#f2f2f2"
_TAG = "#333333"

# Draw order, low to high.
Z_BOX, Z_EDGE, Z_SPOKE, Z_DOT, Z_NUMBER, Z_MEAN, Z_TAG = 2.2, 2.5, 3, 5, 5.5, 6, 6.5
Z_CUTOUT = Z_MEAN + 0.1
CUTOUT_RATIO = 0.4  # the direct marker's centre is this fraction of the marker size
_METHOD_GREY = "#555555"


def _frac(left: float, bottom: float, width: float, height: float) -> list[float]:
    return [left / FIG_W, bottom / FIG_H, width / FIG_W, height / FIG_H]


MIN_HALF_RANGE = 0.3


def _visible_range(axis: AxisResult) -> tuple[float, float]:
    """The axis range, at least 0.3 either side of the mean's span, inside the plot."""
    low, high = axis.range  # type: ignore[misc]
    if high - low < 2 * MIN_HALF_RANGE:
        mid = (low + high) / 2
        low, high = mid - MIN_HALF_RANGE, mid + MIN_HALF_RANGE
    return max(low, -LIMIT), min(high, LIMIT)


def has_point(result: DocumentResult, test: str) -> bool:
    """True when both plotted axes of ``test`` have a point to draw.

    An axis below the evidence floor keeps its mean but has no point."""
    t = result.tests.get(test)
    return t is not None and all(
        _axis_has_point(t.axes[a]) for a in ("economic", "social")
    )


def _axis_has_point(axis) -> bool:
    return axis.mean is not None and not axis.not_enough_evidence


def _hidden_axes(result: DocumentResult, test: str) -> list[str]:
    """The economic and social axes of ``test`` that have no point to draw."""
    t = result.tests[test]
    return [a for a in ("economic", "social") if not _axis_has_point(t.axes[a])]


def _direct_axes(result: DocumentResult, test: str):
    """The direct economic and social axes of ``test``, or None when either
    has no score (or the result has no direct block)."""
    direct = result.methods.get("direct")
    t = None if direct is None else direct.tests.get(test)
    if t is None:
        return None
    econ, soc = t.axes.get("economic"), t.axes.get("social")
    if (
        econ is None
        or soc is None
        or not (_axis_has_point(econ) and _axis_has_point(soc))
    ):
        return None
    return econ, soc


def _has_direct_block(result: DocumentResult, test: str) -> bool:
    direct = result.methods.get("direct")
    return direct is not None and test in direct.tests


def _direct_point(ax, x, y, colour, marker, size):
    """The direct marker: the mean marker's shape and colour with a cut-out
    centre (a small background-coloured disc), so it never relies on colour."""
    point = _point(ax, x, y, colour, marker, size, "direct-point")
    (cutout,) = ax.plot(
        [x],
        [y],
        linestyle="none",
        marker="o",
        markersize=size * CUTOUT_RATIO,
        color="white",
        markerfacecolor="white",
        markeredgecolor="white",
        markeredgewidth=0,
        zorder=Z_CUTOUT,
    )
    cutout.set_gid("direct-cutout")
    return point


def _connector(ax, start, end, colour):
    (line,) = ax.plot(
        [start[0], end[0]],
        [start[1], end[1]],
        color=colour,
        linestyle="-",
        linewidth=1.2,
        zorder=Z_SPOKE,
    )
    line.set_gid("method-connector")
    return line


def _method_legend(fig, ax, below: Legend, left: float, missing: Sequence[str]) -> None:
    """Explain the two markers under the Source legend."""
    renderer = fig.canvas.get_renderer()
    top = below.get_window_extent(renderer).y0 / (FIG_H * DPI) - 0.025
    solid = Line2D([], [], linestyle="none", marker="o", markersize=7,
                   markerfacecolor=_METHOD_GREY, markeredgecolor="black")  # fmt: skip
    ring = Line2D([], [], linestyle="none", marker="o", markersize=7,
                  markerfacecolor=_METHOD_GREY, markeredgecolor="black")  # fmt: skip
    centre = Line2D([], [], linestyle="none", marker="o", markersize=2.8,
                    markerfacecolor="white", markeredgecolor="white")  # fmt: skip
    join = Line2D([], [], linestyle="-", linewidth=1.2, color=_METHOD_GREY)
    handles: list = [solid, (ring, centre), join]
    labels = [
        textwrap.fill(t, NOTE_CHARS)
        for t in (
            "solid: questionnaire",
            "cut-out centre: direct placement",
            "joins the two methods",
        )
    ]
    if missing:
        handles.append(Line2D([], [], linestyle="none", marker=""))
        labels.append(
            textwrap.fill("no direct score on an axis: " + ", ".join(missing), NOTE_CHARS)
        )
    legend = Legend(
        ax,
        handles,
        labels,
        title="Method",
        loc="upper left",
        bbox_to_anchor=(left / FIG_W, top),
        bbox_transform=fig.transFigure,
        fontsize=8,
        title_fontsize=9,
        frameon=False,
        borderaxespad=0,
        handler_map={tuple: HandlerTuple(ndivide=1, pad=0)},
    )
    legend.set_gid("method-legend")
    ax.add_artist(legend)


def _short(label: str) -> str:
    return label if len(label) <= LABEL_CHARS else label[: LABEL_CHARS - 3] + "..."


def _thin_names(test: TestResult, result: DocumentResult | None = None) -> list[str]:
    names = [n for n in ("economic", "social") if test.axes[n].thin]
    if result is not None and "sapply" in result.tests:
        progressive = result.tests["sapply"].axes.get("progressive")
        if progressive is not None and progressive.thin and _axis_has_point(progressive):
            names.append("progressive")
    return names


def _legend_text(
    label: str,
    runs: int,
    thin_axes: Sequence[str] = (),
    low_confidence: bool = False,
    no_point: Sequence[str] = (),
) -> str:
    notes = []
    if no_point:
        notes.append("not enough evidence: " + " and ".join(no_point))
    else:
        if runs == 1:
            notes.append("single run")
        if thin_axes:
            notes.append("thin evidence: " + " and ".join(thin_axes))
        if low_confidence:
            notes.append("low confidence")
    # Notes go on a second line so a long name cannot push them off the page.
    return _short(label) + (
        "\n" + textwrap.fill(f"({', '.join(notes)})", NOTE_CHARS) if notes else ""
    )


def _caption(
    results: Sequence[DocumentResult], test: str, numbered: bool, runs_shown: bool
) -> str:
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
    if runs_shown:
        reading = (
            "The large marker is the mean of the runs. Each small dot is one run"
            + (", numbered by run" if numbered else "")
            + ". The shaded box is the plausible range. A crisp box edge means the "
            "evidence for that axis is enough; a faded edge means it is thin."
        )
    else:
        reading = (
            "Each marker is the mean of the runs. Add --runs to draw every run "
            "and its range. Thin evidence is noted in the legend."
        )
    parts = [
        f"fourfold, {name}.",
        f"Model: {'; '.join(models)}.",
        f"{run_text}, {seed_text}.",
        reading,
    ]
    if any(_direct_axes(r, test) for r in results):
        parts.append(
            "A marker with a cut-out centre is direct placement, joined to the "
            "solid questionnaire marker of the same result."
            + (
                " Direct placement has one pooled score, so it has no run dots."
                if runs_shown
                else ""
            )
        )
    if any("sapply" in r.tests for r in results):
        parts.append("The side bar is the SapplyValues progressive axis.")
    if runs_shown and any(r.runs == 1 for r in results):
        parts.append("A single run has no range.")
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
    ax.grid(True, color="#808080", linewidth=0.4, alpha=0.35, zorder=1)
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


def _point(ax, x, y, colour, marker, size, gid, label=None):
    """The mean marker: always filled in the result colour, with a black edge."""
    (line,) = ax.plot(
        [x],
        [y],
        linestyle="none",
        marker=marker,
        markersize=size,
        color=colour,
        markerfacecolor=colour,
        markeredgecolor="black",
        markeredgewidth=1.4,
        zorder=Z_MEAN,
        label=label,
    )
    line.set_gid(gid)
    return line


def _text_colour(colour: str) -> str:
    """Black or white, whichever reads better on ``colour`` (WCAG contrast)."""
    lin = [
        c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        for c in to_rgb(colour)
    ]
    lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    return "black" if (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) else "white"


def _profile(n: int, thin: bool) -> np.ndarray:
    """Fill strength along one axis: flat, or fading to zero at both ends."""
    if not thin:
        return np.ones(n)
    t = np.linspace(0, 1, n)
    return np.minimum(1.0, np.minimum(t, 1 - t) / FADE)


def _draw_box(
    ax,
    xs: tuple[float, float],
    ys: tuple[float, float],
    colour: str,
    alpha: float,
    thin_x: bool,
    thin_y: bool,
    gid: str,
    edge_gid: str,
    edge_x: bool = True,
) -> None:
    """A translucent range box. An axis with enough evidence gets crisp solid
    edges; a thin axis gets none and its fill fades out toward both ends.

    ``edge_x`` False leaves out the side edges (the side bar has no sides).
    """
    x0, x1 = xs
    y0, y1 = ys
    if thin_x or thin_y:
        n = 96
        image = np.zeros((n, n, 4))
        image[..., :3] = to_rgb(colour)
        image[..., 3] = alpha * np.outer(_profile(n, thin_y), _profile(n, thin_x))
        artist = ax.imshow(
            image,
            extent=(x0, x1, y0, y1),
            origin="lower",
            aspect="auto",
            interpolation="bilinear",
            zorder=Z_BOX,
        )
    else:
        artist = Rectangle(
            (x0, y0),
            x1 - x0,
            y1 - y0,
            facecolor=to_rgba(colour, alpha),
            edgecolor="none",
            zorder=Z_BOX,
        )
        ax.add_patch(artist)
    artist.set_gid(gid)
    edges = []
    if edge_x and not thin_x:
        edges += [([x, x], [y0, y1]) for x in (x0, x1)]
    if not thin_y:
        edges += [([x0, x1], [y, y]) for y in (y0, y1)]
    for xdata, ydata in edges:
        (edge,) = ax.plot(
            xdata, ydata, color=colour, linestyle="-", linewidth=1.4, zorder=Z_EDGE
        )
        edge.set_gid(edge_gid)


def _repel(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Push dots closer than DOT_GAP apart. Deterministic: same input, same output."""
    pts = [list(p) for p in points]
    keep = LIMIT - 0.5
    for _ in range(30):
        moved = False
        for i in range(len(pts)):
            for j in range(i + 1, len(pts)):
                dx, dy = pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]
                dist = math.hypot(dx, dy)
                if dist >= DOT_GAP:
                    continue
                ux, uy = (dx / dist, dy / dist) if dist > 1e-9 else (1.0, 0.0)
                push = (DOT_GAP - dist) / 2
                pts[i][0] -= push * ux
                pts[i][1] -= push * uy
                pts[j][0] += push * ux
                pts[j][1] += push * uy
                moved = True
        for p in pts:
            p[0] = max(-keep, min(keep, p[0]))
            p[1] = max(-keep, min(keep, p[1]))
        if not moved:
            break
    return [(p[0], p[1]) for p in pts]


def _run_pairs(
    result: DocumentResult, test: TestResult
) -> list[tuple[int, float, float]]:
    """(run number, economic, social) for each run with both scores."""
    econ, soc = test.axes["economic"], test.axes["social"]
    if result.runs < 2:
        return []
    return [
        (n, x, y)
        for n, (x, y) in enumerate(zip(econ.per_run, soc.per_run), start=1)
        if x is not None and y is not None
    ]


def _number_dot(ax, x, y, colour, number, gids, size, fontsize):
    (dot,) = ax.plot(
        [x],
        [y],
        linestyle="none",
        marker="o",
        markersize=size,
        color=colour,
        markerfacecolor=colour,
        markeredgecolor="white",
        markeredgewidth=0.8,
        zorder=Z_DOT,
    )
    dot.set_gid(gids[0])
    text = ax.text(
        x,
        y,
        str(number),
        ha="center",
        va="center",
        fontsize=fontsize,
        fontweight="bold",
        color=_text_colour(colour),
        zorder=Z_NUMBER,
    )
    text.set_gid(gids[1])


def _small_dot(ax, x, y, colour, gid):
    (dot,) = ax.plot(
        [x],
        [y],
        linestyle="none",
        marker="o",
        markersize=4,
        color=colour,
        alpha=0.8,
        zorder=Z_DOT,
    )
    dot.set_gid(gid)


def _spoke(ax, start, end, colour, gid):
    (line,) = ax.plot(
        [start[0], end[0]],
        [start[1], end[1]],
        color=colour,
        linestyle="-",
        linewidth=0.9,
        alpha=0.5,
        zorder=Z_SPOKE,
    )
    line.set_gid(gid)


def _lock(ax, xlim, ylim, equal: bool) -> None:
    """Put the limits and aspect back after imshow has had its say."""
    ax.set_xlim(*xlim)
    ax.set_ylim(*ylim)
    if equal:
        ax.set_aspect("equal", adjustable="box")


def _draw_tag(fig, ax, text, box, side) -> None:
    """A small note next to a result's box, kept inside the plot."""
    renderer = fig.canvas.get_renderer()
    x0, x1, y0, y1 = box
    tag = ax.text(0, 0, text, fontsize=6.5, color=_TAG, zorder=Z_TAG)
    tag.set_gid("thin-tag")
    inverse = ax.transData.inverted()
    (wx0, wy0), (wx1, wy1) = inverse.transform(
        [(b.x0, b.y0) for b in [tag.get_window_extent(renderer)]]
        + [(b.x1, b.y1) for b in [tag.get_window_extent(renderer)]]
    )
    width, height = wx1 - wx0, wy1 - wy0
    pad, room = 0.25, LIMIT - 0.1
    xc = max(-room + width / 2, min(room - width / 2, (x0 + x1) / 2))
    yc = max(-room + height / 2, min(room - height / 2, (y0 + y1) / 2))
    # The preferred side first, then the others. Each fits wholly inside the plot.
    right = (x1 + pad, yc, "left", "center") if x1 + pad + width <= room else None
    left = (x0 - pad, yc, "right", "center") if x0 - pad - width >= -room else None
    below = (xc, y0 - pad, "center", "top") if y0 - pad - height >= -room else None
    above = (xc, y1 + pad, "center", "bottom") if y1 + pad + height <= room else None
    order = (
        (right, left, below, above) if side == "right" else (below, above, right, left)
    )
    x, y, ha, va = next((o for o in order if o), (xc, yc, "center", "center"))
    tag.set_position((x, y))
    tag.set(ha=ha, va=va)


def _format(value: float | None) -> str:
    return "none" if value is None else f"{round(value, 1) + 0.0:.1f}"


def _run_table(result: DocumentResult, test: TestResult) -> str | None:
    """Run scores for the one plotted result, in a fixed-width block."""
    progressive = test.axes.get("progressive")
    if progressive is None and "sapply" in result.tests:
        progressive = result.tests["sapply"].axes.get("progressive")
    columns = [test.axes["economic"], test.axes["social"]]
    heads = ["Economic", "Social"]
    widths = [8, 6]
    if progressive is not None:
        columns.append(progressive)
        heads.append("Progressive")
        widths.append(11)

    def row(first: str, cells: list[str]) -> str:
        return f"{first:<4}" + " ".join(c.rjust(w) for c, w in zip(cells, widths))

    lines = [row("Run", heads)]
    for n in range(result.runs):
        lines.append(
            row(
                str(n + 1),
                [_format(c.per_run[n] if n < len(c.per_run) else None) for c in columns],
            )
        )
    lines.append(row("Mean", [_format(c.mean) for c in columns]))
    hidden = [
        h for h, c in zip(heads, columns) if c.mean is not None and not _axis_has_point(c)
    ]
    if hidden:
        lines.append("Below the evidence floor, not plotted: " + ", ".join(hidden))
    return "\n".join(lines)


def _draw_progressive(
    fig, results, styles, numbered: bool, runs_shown: bool = True
) -> None:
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
    drawn = [i for i, r in enumerate(results) if "sapply" in r.tests]
    spread = 0.25 / len(drawn) if numbered else 0.04
    lanes = (0.0, -spread, spread)
    for slot, i in enumerate(drawn, start=1):
        result = results[i]
        test = result.tests["sapply"]
        axis = test.axes.get("progressive")
        if axis is None:
            continue
        colour, marker = styles[i]
        x = slot / (len(drawn) + 1)
        if not _axis_has_point(axis):
            ax.text(
                x,
                0.5,
                "not enough evidence",
                transform=ax.transAxes,
                rotation=90,
                ha="center",
                va="center",
                fontsize=6.5,
                color="#777777",
            )
            continue
        if runs_shown and result.runs > 1 and axis.range is not None:
            low, high = _visible_range(axis)
            _draw_box(
                ax,
                (x - 0.09, x + 0.09),
                (low, high),
                colour,
                FILL_ALPHA if numbered else FILL_ALPHA_MANY,
                False,
                axis.thin,
                "progressive-box",
                "progressive-edge",
                edge_x=False,
            )
            if axis.thin and numbered:
                tag = ax.text(
                    -0.06,
                    (low + high) / 2,
                    f"thin {round(axis.evidence_share * 100)}%",
                    transform=ax.get_yaxis_transform(),
                    rotation=90,
                    ha="right",
                    va="center",
                    fontsize=6.5,
                    color=_TAG,
                    zorder=Z_TAG,
                )
                tag.set_gid("progressive-tag")
        runs = (
            [(n, y) for n, y in enumerate(axis.per_run, start=1) if y is not None]
            if runs_shown and result.runs > 1
            else []
        )
        lane_of: dict[int, float] = {}
        previous, lane = None, 0
        for n, y in sorted(runs, key=lambda r: r[1]):
            lane = (lane + 1) % 3 if previous is not None and y - previous < 1.0 else 0
            lane_of[n] = lanes[lane]
            previous = y
        for n, y in runs:
            dx = x + lane_of[n]
            if numbered:
                _spoke(ax, (x, axis.mean), (dx, y), colour, "progressive-spoke")
                _number_dot(
                    ax,
                    dx,
                    y,
                    colour,
                    n,
                    ("progressive-dot", "progressive-number"),
                    size=8,
                    fontsize=5,
                )
            else:
                _small_dot(ax, dx, y, colour, "progressive-dot")
        _point(
            ax,
            x,
            axis.mean,
            colour,
            marker,
            9 if numbered or not runs_shown else 7,
            "progressive-point",
        )
    _lock(ax, (0, 1), (-LIMIT, LIMIT), equal=False)


def build_figure(
    results: Sequence[DocumentResult],
    labels: Sequence[str] | None = None,
    test: str = "compass",
    runs: bool = False,
) -> Figure:
    """Build the figure. ``test`` picks the questionnaire for the main plot.

    By default each result is its mean marker alone. ``runs`` also draws the
    range box, the numbered run dots and the thin-evidence tags.
    """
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
    if not any(has_point(r, test) for r in results):
        raise PlotError(
            "No result has enough evidence to plot: every file has an axis with "
            "no score. See the reasons in each result file."
        )
    fig = plt.figure(figsize=(FIG_W, FIG_H), dpi=DPI, facecolor="white")
    ax = fig.add_axes(_frac(AXES_LEFT, AXES_BOTTOM, AXES_SIZE, AXES_SIZE))
    _draw_quadrants(ax)

    styles = [_style(i) for i in range(len(results))]
    plotted = [i for i, r in enumerate(results) if has_point(r, test)]
    numbered = runs and len(plotted) <= MAX_NUMBERED
    alpha = FILL_ALPHA if numbered else FILL_ALPHA_MANY
    handles: list = []
    marks: list = []  # (colour, mean, [(run number, x, y)]) for the dots
    tags: list = []
    drawn_direct = False
    no_direct: list[str] = []
    for i, (result, name) in enumerate(zip(results, names)):
        t = result.tests[test]
        econ, soc = t.axes["economic"], t.axes["social"]
        colour, marker = styles[i]
        if not has_point(result, test):
            handles.append(
                Line2D(
                    [],
                    [],
                    linestyle="none",
                    marker="",
                    label=_legend_text(
                        name, result.runs, no_point=_hidden_axes(result, test)
                    ),
                )
            )
            continue
        if runs and result.runs > 1 and econ.range is not None and soc.range is not None:
            xs, ys = _visible_range(econ), _visible_range(soc)
            _draw_box(
                ax, xs, ys, colour, alpha, econ.thin, soc.thin, "range-box", "range-edge"
            )
            for axis, name_, side in (
                (econ, "Economic", "below"),
                (soc, "Social", "right"),
            ):
                if axis.thin and numbered:
                    text = (
                        f"{name_} axis: thin evidence {round(axis.evidence_share * 100)}%"
                    )
                    tags.append((text, (*xs, *ys), side))
        if runs:
            marks.append((colour, (econ.mean, soc.mean), _run_pairs(result, t)))
        size = 11 if numbered or not runs else 9
        direct = _direct_axes(result, test)
        if direct is not None:
            d_econ, d_soc = direct
            drawn_direct = True
            _connector(ax, (econ.mean, soc.mean), (d_econ.mean, d_soc.mean), colour)
            _direct_point(ax, d_econ.mean, d_soc.mean, colour, marker, size)
            if runs and d_econ.range is not None and d_soc.range is not None:
                dxs, dys = _visible_range(d_econ), _visible_range(d_soc)
                _draw_box(
                    ax, dxs, dys, colour, alpha, d_econ.thin, d_soc.thin,
                    "direct-box", "direct-edge",
                )  # fmt: skip
                if numbered:
                    tags.append(
                        (
                            f"Direct: {d_soc.n_scored} of {d_soc.n_passages} passages",
                            (*dxs, *dys),
                            "right",
                        )
                    )
        elif _has_direct_block(result, test):
            no_direct.append(_short(name))
        handles.append(
            _point(
                ax,
                econ.mean,
                soc.mean,
                colour,
                marker,
                size,
                "mean-point",
                label=_legend_text(
                    name, result.runs, _thin_names(t, result), t.low_confidence
                ),
            )
        )
    shown = [(c, mean, p) for c, mean, pairs in marks for p in pairs]
    if numbered:
        spots = _repel([(x, y) for _, _, (_, x, y) in shown])
        for (colour, mean, (n, _, _)), spot in zip(shown, spots):
            _spoke(ax, mean, spot, colour, "run-spoke")
            _number_dot(
                ax, *spot, colour, n, ("run-dot", "run-number"), size=12, fontsize=6.5
            )
    else:
        for colour, _, (_, x, y) in shown:
            _small_dot(ax, x, y, colour, "run-dot")
    _lock(ax, (-LIMIT, LIMIT), (-LIMIT, LIMIT), equal=True)
    for text, box, side in tags:
        _draw_tag(fig, ax, text, box, side)

    has_bar = any("sapply" in r.tests for r in results)
    legend_left = LEGEND_LEFT_WITH_BAR if has_bar else LEGEND_LEFT
    source_legend = ax.legend(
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
    if drawn_direct or no_direct:
        ax.add_artist(source_legend)
        _method_legend(fig, ax, source_legend, legend_left, no_direct)
    if has_bar:
        _draw_progressive(fig, list(results), styles, numbered, runs)

    if len(results) == 1 and has_point(results[0], test):
        table = _run_table(results[0], results[0].tests[test])
        if table:
            block = fig.text(
                (legend_left - TABLE_SHIFT) / FIG_W,
                TABLE_BOTTOM / FIG_H,
                table,
                family="monospace",
                fontsize=7,
                va="bottom",
                ha="left",
                color="#222222",
            )
            block.set_gid("run-table")

    caption = fig.text(
        0.02,
        0.02,
        textwrap.fill(_caption(results, test, numbered, runs), 118),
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
    runs: bool = False,
) -> list[str]:
    """Draw ``results`` (one point each) and write the image to ``output``.

    ``runs`` adds each result's range box and numbered run dots.

    Returns the labels of results that had no point to draw (an axis with no
    score). They are still listed in the legend.
    """
    fig = build_figure(results, labels, test, runs)
    try:
        save_figure(fig, output)
    except OSError as exc:
        raise PlotError(f"Cannot write {output}: {exc.__class__.__name__}.") from exc
    finally:
        plt.close(fig)
    return [name for name, r in zip(labels, results) if not has_point(r, test)]


def plot_files(
    paths: Sequence[str | Path],
    output: str | Path,
    test: str = "compass",
    runs: bool = False,
) -> list[str]:
    """Read result files and write one plot. Each file is one labelled point.

    Returns the labels of files that could not be drawn.
    """
    results = [load_result(p) for p in paths]
    labels = [r.source or Path(p).stem for r, p in zip(results, paths)]
    return plot_results(results, labels, output, test, runs)
