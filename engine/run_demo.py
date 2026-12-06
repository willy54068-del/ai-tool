#!/usr/bin/env python3
"""一鍵示範：用虛構的「小綠盆 SproutPot」週報內容，套上 3 套通用母片各產生一份簡報。

用法：
    python engine/run_demo.py
"""
from pathlib import Path

from generate_report import main as generate

ROOT = Path(__file__).resolve().parent.parent

if __name__ == "__main__":
    report = ROOT / "demo/smart-planter/report.yaml"
    for master in ("tech-progress", "dual-column-data", "exec-one-pager"):
        generate(["--report", str(report), "--master", str(ROOT / f"masters/{master}.pptx"),
                  "--out", str(ROOT / f"output/demo__{master}.pptx")])
