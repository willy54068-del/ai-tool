#!/usr/bin/env python3
"""依方案打包成 ZIP：先跑去敏化檢查，通過才輸出到 dist/。

用法：
    python tools/package_release.py starter
    python tools/package_release.py pro
"""
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STARTER = ["README.md", "templates", "prompts", "masters", "docs/SANITIZE.md",
           "demo/smart-planter/notes", "demo/smart-planter/expected"]
PRO = STARTER + ["CLAUDE.md", ".claude", "config.yaml", "requirements.txt", "engine", "docs", "demo",
                 "workspace/sanitize.example.yaml", "workspace/notes/.gitkeep", "workspace/data/.gitkeep",
                 "workspace/masters/.gitkeep", ".gitignore"]
TIERS = {"starter": STARTER, "pro": PRO}


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in TIERS:
        sys.exit("用法：python tools/package_release.py [starter|pro]")
    tier = sys.argv[1]
    subprocess.run([sys.executable, str(ROOT / "tools/check_desensitized.py")], check=True)
    files = set()
    for entry in TIERS[tier]:
        p = ROOT / entry
        files |= {f for f in p.rglob("*") if f.is_file()} if p.is_dir() else {p}
    files = sorted(f for f in files if "__pycache__" not in f.parts
                   and (tier == "pro" or not f.name.endswith(".map.yaml")))
    out = ROOT / "dist" / f"weeklydeck-{tier}.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, Path(f"weeklydeck-{tier}") / f.relative_to(ROOT))
    print(f"✔ {out}（{len(files)} 個檔案）")


if __name__ == "__main__":
    main()
