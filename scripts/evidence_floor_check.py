"""Anchor check from the built code: load each stored gallery result with
fourfold's own reader (floor applied on read) and print who is hidden.

Usage: uv run python anchor_check.py <examples dir>
Exit 1 if a pass/fail anchor loses a point on either axis.
"""

import json
import sys
from pathlib import Path

from fourfold.plot.results import load_result
from fourfold.scoring.point import has_point

ex = Path(sys.argv[1])
index = json.loads((ex / "index.json").read_text())["examples"]
bad = 0
print(f"{'id':32} {'expected':10} method  axis       share/passages  point")
for e in index:
    r = load_result(ex / e["file"])
    d = r.methods.get("direct")
    rows = []
    for key, t in r.tests.items():
        for axis, a in t.axes.items():
            rows.append(
                ("quest", f"{key}.{axis}", f"{a.evidence_share:.0%}", has_point(a))
            )
    if d:
        for key, t in d.tests.items():
            for axis, a in t.axes.items():
                rows.append(
                    (
                        "direct",
                        f"{key}.{axis}",
                        f"{a.n_scored}/{a.n_passages}",
                        has_point(a),
                    )
                )
    passfail = e.get("expected") not in (None, "not_enough_evidence")
    for m, ax, ev, hp in rows:
        mark = "ok" if hp else "HIDDEN"
        if passfail and not hp and ax in ("compass.economic", "compass.social"):
            mark = "HIDDEN  <-- ANCHOR LOST"
            bad += 1
        if not hp or passfail:
            print(
                f"{e['id']:32} {str(e.get('expected')):10} {m:6}  {ax:18} {ev:>10}  {mark}"
            )
print("anchors losing a compass axis:", bad)
sys.exit(1 if bad else 0)
