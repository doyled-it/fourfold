from fourfold.plot.plot import plot_results


def test_plot_results_saves_png(tmp_path):
    out = tmp_path / "plot.png"
    plot_results([-8, 2, 5], [-7, 3, 1], ["a", "b", "c"], [3, -2, 1], str(out))
    assert out.read_bytes().startswith(b"\x89PNG")
