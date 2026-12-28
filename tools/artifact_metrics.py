"""Encode measured Jest line and branch coverage as bounded basis points."""

from __future__ import annotations

import json
from pathlib import Path


def metrics(path: Path) -> str:
    total = json.loads(path.read_text())["total"]
    values = []
    for field in ("lines", "branches"):
        measured, covered = total[field]["total"], total[field]["covered"]
        if not 0 <= covered <= measured:
            raise ValueError("invalid coverage totals")
        values.append(str(round(10000 * covered / measured)) if measured else "na")
    return "_".join(values)


if __name__ == "__main__":
    print(metrics(Path("coverage/coverage-summary.json")))
