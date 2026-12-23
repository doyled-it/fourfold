"""Re-derive the stored gallery results under the current evidence floor.

No scoring and no network. Each result file is read through the same code the CLI
and the site use (``DocumentResult.from_dict``), which hides an axis below the
floor, and written back. Only derived fields move: ``not_enough_evidence``,
``low_confidence`` and the reasons. The means, runs, ranges and quotes stay. The
quadrant in ``index.json`` becomes null for an axis with no point.

    uv run python scripts/gallery/rederive.py [web/public/examples]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fourfold.scoring.run import DocumentResult

DEFAULT_DIR = Path(__file__).parents[2] / "web" / "public" / "examples"


def rederive(out: Path) -> list[str]:
    """Rewrite every result file in ``out``; return the names that changed."""
    changed = []
    for path in sorted(out.glob("*.json")):
        if path.name == "index.json":
            continue
        old = path.read_text()
        data = DocumentResult.from_dict(json.loads(old)).to_dict()
        if data != json.loads(old):
            path.write_text(json.dumps(data, indent=2) + "\n")
            changed.append(path.name)
    index = out / "index.json"
    if index.exists():
        doc = json.loads(index.read_text())
        for row in doc["examples"]:
            axes = json.loads((out / row["file"]).read_text())["tests"]["compass"]["axes"]
            for key in ("economic", "social"):
                row["quadrant"][key] = (
                    None if axes[key]["not_enough_evidence"] else axes[key]["mean"]
                )
        if doc != json.loads(index.read_text()):
            index.write_text(json.dumps(doc, indent=2) + "\n")
            changed.append(index.name)
    return changed


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    out = Path(args[0]) if args else DEFAULT_DIR
    for name in rederive(out):
        print(f"rewrote {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
